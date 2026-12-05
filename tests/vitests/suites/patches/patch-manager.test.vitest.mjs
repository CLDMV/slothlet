/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/patches/patch-manager.test.vitest.mjs
 *	@Date: 2026-11-30T21:14:45-08:00 (1796102085)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:50:33-08:00 (1796104233)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The patch manager over declarations made for the test: when each patch goes on and off as holders come
 * and go, in what order, which holders a runtime or host leaves out, what a lifecycle token keeps, and when a patch that
 * still has something handed out is finished with.
 *
 * @description
 * Each declaration records what the manager asks of it in one shared log, so order across declarations is asserted
 * from what happened, not from the order values.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { definePatch } from "#helpers/patch-declaration";
import { createPatchManager } from "#helpers/patch-system";

/** @type {string[]} */
let log;

/**
 * A declaration that logs every call the manager makes to it.
 * @param {string} name - Its name.
 * @param {number} order - Its order.
 * @param {object} [over] - Fields to add or change.
 * @returns {object} The declaration.
 */
function logged(name, order, over = {}) {
	return definePatch({
		name,
		order,
		runtimes: "every",
		hosts: "every",
		keys: [],
		install: () => log.push(`install ${name}`),
		uninstall: () => log.push(`uninstall ${name}`),
		...over
	});
}

const INSTANCE = { label: "instance" };

beforeEach(() => {
	log = [];
});

describe("Patches > manager > install and uninstall", () => {
	it("installs nothing before the first holder", () => {
		const manager = createPatchManager([logged("one", 1)]);
		expect(log).toEqual([]);
		expect(manager.status().one.installed).toBe(false);
	});

	it("installs once for two holders and uninstalls with the last", () => {
		const manager = createPatchManager([logged("one", 1)]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		manager.hold("b", { runtime: "async", instance: INSTANCE });
		expect(log).toEqual(["install one"]);
		expect(manager.status().one).toMatchObject({ installed: true, holders: 2 });
		manager.release("a");
		expect(log).toEqual(["install one"]);
		manager.release("b");
		expect(log).toEqual(["install one", "uninstall one"]);
		expect(manager.status().one.installed).toBe(false);
	});

	it("installs in ascending order and uninstalls in reverse, whatever order the list has", () => {
		const manager = createPatchManager([logged("late", 30), logged("early", 10), logged("middle", 20)]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		manager.release("a");
		expect(log).toEqual(["install early", "install middle", "install late", "uninstall late", "uninstall middle", "uninstall early"]);
	});

	it("does nothing for a holder it does not know, or one released twice", () => {
		const manager = createPatchManager([logged("one", 1)]);
		manager.release("nobody");
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		manager.release("a");
		manager.release("a");
		expect(log).toEqual(["install one", "uninstall one"]);
	});

	it("does not install again for a holder that holds already", () => {
		const manager = createPatchManager([logged("one", 1)]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		manager.release("a");
		expect(log).toEqual(["install one", "uninstall one"]);
	});

	it("refuses two declarations with one name or one order", () => {
		expect(() => createPatchManager([logged("one", 1), logged("one", 2)])).toThrow();
		expect(() => createPatchManager([logged("one", 1), logged("two", 1)])).toThrow();
	});

	it("refuses something that did not come from definePatch", () => {
		expect(() =>
			createPatchManager([{ name: "x", order: 1, runtimes: "every", hosts: "every", keys: [], install() {}, uninstall() {} }])
		).toThrow();
	});
});

describe("Patches > manager > runtimes and hosts", () => {
	it("holds a live-only patch for live holders and an async-only one for the others", () => {
		const manager = createPatchManager([
			logged("both", 1),
			logged("live-only", 2, { runtimes: "live" }),
			logged("async-only", 3, { runtimes: "async" })
		]);
		manager.hold("l", { runtime: "live", instance: INSTANCE });
		expect(log).toEqual(["install both", "install live-only"]);
		manager.hold("s", { runtime: "async", instance: INSTANCE });
		expect(log).toEqual(["install both", "install live-only", "install async-only"]);
		manager.release("l");
		expect(log).toEqual(["install both", "install live-only", "install async-only", "uninstall live-only"]);
		manager.release("s");
		expect(log.slice(4)).toEqual(["uninstall async-only", "uninstall both"]);
	});

	it("never holds a patch for a host it is not declared for", () => {
		const other = typeof process !== "undefined" && process.versions?.node ? "browser" : "node";
		const manager = createPatchManager([logged("here", 1), logged("elsewhere", 2, { hosts: other })]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		manager.release("a");
		expect(log).toEqual(["install here", "uninstall here"]);
		expect(manager.status().elsewhere).toMatchObject({ installed: false, holders: 0 });
	});
});

describe("Patches > manager > per-holder registration", () => {
	it("calls hold for every holder after the install and drop before the uninstall", () => {
		const manager = createPatchManager([
			logged("one", 1, {
				hold: (holder, instance) => log.push(`hold ${holder} ${instance === null ? "null" : instance.label}`),
				drop: (holder) => log.push(`drop ${holder}`)
			})
		]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		manager.hold("b", { runtime: "async", instance: INSTANCE });
		manager.release("a");
		manager.release("b");
		expect(log).toEqual(["install one", "hold a instance", "hold b instance", "drop a", "drop b", "uninstall one"]);
	});

	it("registers a new holder before the old one goes, so the patch stays installed across the switch", () => {
		const manager = createPatchManager([
			logged("one", 1, { hold: (holder) => log.push(`hold ${holder}`), drop: (holder) => log.push(`drop ${holder}`) })
		]);
		manager.hold("old", { runtime: "async", instance: INSTANCE });
		manager.hold("new", { runtime: "async", instance: INSTANCE });
		manager.release("old");
		expect(log).toEqual(["install one", "hold old", "hold new", "drop old"]);
		expect(manager.status().one.installed).toBe(true);
	});
});

describe("Patches > manager > lifecycle tokens", () => {
	it("keeps what a holder holds through a token, with no instance, until the token goes", () => {
		const manager = createPatchManager([
			logged("both", 1, { hold: (holder, instance) => log.push(`hold ${holder} ${instance === null ? "null" : instance.label}`) }),
			logged("live-only", 2, { runtimes: "live" })
		]);
		manager.hold("old", { runtime: "async", instance: INSTANCE });
		manager.retain("restart:old", "old");
		manager.release("old");
		expect(log).toEqual(["install both", "hold old instance", "hold restart:old null"]);
		manager.hold("new", { runtime: "async", instance: INSTANCE });
		manager.release("restart:old");
		expect(log).toEqual(["install both", "hold old instance", "hold restart:old null", "hold new instance"]);
		manager.release("new");
		expect(log.at(-1)).toBe("uninstall both");
	});

	it("gives a token of a holder that holds nothing nothing to hold", () => {
		const manager = createPatchManager([logged("one", 1)]);
		manager.retain("restart:none", "none");
		manager.release("restart:none");
		expect(log).toEqual([]);
	});
});

describe("Patches > manager > something still handed out", () => {
	/**
	 * A declaration that hands out things only it can undo, counted in `out`.
	 * @returns {{declaration: object, out: {count: number}, context: {current: object|null}}} It and its counters.
	 */
	function lingering() {
		const out = { count: 0 };
		const context = { current: null };
		const declaration = logged("lingers", 1, {
			install: (ctx) => {
				context.current = ctx;
				log.push("install lingers");
			},
			uninstall: (ctx) => {
				context.current = ctx;
				log.push("uninstall lingers");
			},
			pending: () => out.count,
			release: () => log.push("release lingers")
		});
		return { declaration, out, context };
	}

	it("runs release right after the uninstall when nothing is out", () => {
		const { declaration } = lingering();
		const manager = createPatchManager([declaration]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		manager.release("a");
		expect(log).toEqual(["install lingers", "uninstall lingers", "release lingers"]);
	});

	it("waits for settled before release when something is out, and runs it once", () => {
		const { declaration, out, context } = lingering();
		const manager = createPatchManager([declaration]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		out.count = 2;
		manager.release("a");
		expect(log).toEqual(["install lingers", "uninstall lingers"]);
		expect(manager.status().lingers.lingering).toBe(true);
		out.count = 0;
		context.current.settled();
		context.current.settled();
		expect(log).toEqual(["install lingers", "uninstall lingers", "release lingers"]);
		expect(manager.status().lingers.lingering).toBe(false);
	});

	it("skips release when a holder came back before the patch settled", () => {
		const { declaration, out, context } = lingering();
		const manager = createPatchManager([declaration]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		out.count = 1;
		manager.release("a");
		manager.hold("b", { runtime: "async", instance: INSTANCE });
		out.count = 0;
		context.current.settled();
		expect(log).toEqual(["install lingers", "uninstall lingers", "install lingers"]);
	});

	it("hands install and uninstall a frozen context", () => {
		const { declaration, context } = lingering();
		const manager = createPatchManager([declaration]);
		manager.hold("a", { runtime: "async", instance: INSTANCE });
		expect(Object.isFrozen(context.current)).toBe(true);
		expect(typeof context.current.settled).toBe("function");
		manager.release("a");
	});
});

describe("Patches > manager > failures", () => {
	it("keeps going when one install throws, and the others still come off with the last holder", () => {
		const manager = createPatchManager([
			logged("first", 1),
			logged("throws", 2, {
				install: () => {
					log.push("install throws");
					throw new Error("install failed");
				}
			}),
			logged("third", 3)
		]);
		expect(() => manager.hold("a", { runtime: "async", instance: INSTANCE })).toThrow("install failed");
		expect(log).toEqual(["install first", "install throws", "install third"]);
		manager.release("a");
		expect(log.slice(3)).toEqual(["uninstall third", "uninstall throws", "uninstall first"]);
	});
});
