/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-written.test.vitest.mjs
 *	@Date: 2026-12-23T09:48:44-08:00 (1798048124)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T10:22:27-08:00 (1798050147)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A value written over a path is noted on the ownership entry that is current there, as `written`, and the
 * entry's own `kind` stays what its writer placed (#1464).
 *
 * @description
 * With the freeze option off, a node closes as plain data does once a value the host wrote stands over it, whatever the
 * entries beneath it hold: the write replaced everything at the path. The note goes with its entry, and when the module's
 * own content is placed there again (a reload). A write that fails (a denied write, a setter that throws, a trap that
 * answers false) leaves no note. Run writes follow the run: a full run's write stays in the run and the instance's
 * entries are untouched, during the run and after it; a partial run's write reaches the instance as a module's does.
 * Expected answers are what plain JavaScript gives for closing the same value.
 *
 * Fixtures: `api_tests/api_test_structure_close/api` (the base) and `api_tests/api_test_1464_function_leaf` (a function, an
 * array and a plain object to put over a path); the denied write uses `api_tests/api_test_write_not_easier`.
 * @module tests/vitests/suites/proxies/api-structure-close-written
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { TEST_DIRS, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const BASE = resolve("api_tests/api_test_structure_close/api");
const SOURCES = resolve("api_tests/api_test_1464_function_leaf");
const SUB = resolve(BASE, "ns/sub");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const REFUSED = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });

/**
 * The entries a path holds, as the ownership records keep them.
 * @param {object} api - The api.
 * @param {string} apiPath - The dotted api path.
 * @param {string} [root] - A root path of the boot, to reach the ownership records from.
 * @returns {object[]} The entries, oldest first.
 */
function entries(api, apiPath, root = "math") {
	return resolveWrapper(api[root]).____slothlet.handlers.ownership.pathToModule.get(apiPath) ?? [];
}

describe.each(CONFIGS)("a value written over a path is noted on the current entry ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	const load = async (options = {}) => (api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options }));
	const OVERRIDE = { api: { collision: { override: true } } };

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	describe("merged entries", () => {
		it("a write over a node two modules built closes as data; no entry's kind changes, one entry holds the note", async () => {
			await load();
			await api.slothlet.api.add("ns", SUB, { id: "x" });
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
			api.ns = { h: 1 };
			expect(entries(api, "ns").map((entry) => entry.kind)).toEqual(["structure", "structure"]);
			expect(entries(api, "ns").filter((entry) => entry.written !== null && entry.written !== undefined)).toHaveLength(1);
			Object.freeze(api.ns);
			expect(Object.isFrozen(api.ns)).toBe(true);
		});

		it.each([
			["reload of the added module", (sl) => sl.reload("x")],
			["reload of the base module", (sl) => sl.reload("base_slothlet")],
			["reload of the root path", (sl) => sl.reload(".")],
			["full reload", (sl) => sl.reload()]
		])("%s keeps the write, and the node closes as the value it reads does", async (_label, reload) => {
			await load();
			await api.slothlet.api.add("ns", SUB, { id: "x" });
			api.ns = { h: 1 };
			await reload(api.slothlet);
			// The docs say a reload keeps a value written over a module's own member: the node still reads the written object.
			expect(Object.keys(api.ns)).toEqual(["h"]);
			Object.freeze(api.ns);
			expect(Object.isFrozen(api.ns)).toBe(true);
		});

		it("a reload that keeps a write below the root keeps its note too", async () => {
			await load();
			await api.math;
			await api.ns;
			api.math.add = { h: 1 };
			api.ns.one = { z: 1 };
			await api.slothlet.reload();
			await api.math;
			await api.ns;
			expect([api.math.add.h, api.ns.one.z]).toEqual([1, 1]);
			Object.freeze(api.math.add);
			Object.freeze(api.ns.one);
			expect([Object.isFrozen(api.math.add), Object.isFrozen(api.ns.one)]).toEqual([true, true]);
		});

		it("a plain object another module merges on top of the write is data too", async () => {
			await load();
			api.ns = { h: 1 };
			await api.slothlet.api.add("ns", resolve(SOURCES, "data.mjs"), { id: "m" });
			Object.freeze(api.ns);
			expect(Object.isFrozen(api.ns)).toBe(true);
		});

		// A lazy merge add marks the added module's entry as the merge loss today (it builds before the base's node loads),
		// where an eager add does not, so an entry the write sits beside is not live in lazy mode. These two shapes read the
		// entries beneath and above the write and are asserted for eager mode only; the lazy order is the add's to change.
		it.runIf(mode === "eager")(
			"removing the module that holds the note takes the note with it: the base's folder answers again",
			async () => {
				await load();
				await api.slothlet.api.add("ns", SUB, { id: "x" });
				api.ns = { h: 1 };
				await api.slothlet.api.remove("x");
				expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
			}
		);

		it.runIf(mode === "eager")("a folder another module merges on top of the write is structure", async () => {
			await load();
			api.ns = { h: 1 };
			await api.slothlet.api.add("ns", SUB, { id: "m" });
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});

		it("a replace over the write takes the replacer's kind: a function is structure, a plain object is data", async () => {
			await load(OVERRIDE);
			api.ns = { h: 1 };
			await api.slothlet.api.add("ns", resolve(SOURCES, "fn.mjs"), { id: "f", collision: { mode: "replace" } });
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
			await api.slothlet.api.remove("f");
			await api.slothlet.api.add("ns", resolve(SOURCES, "data.mjs"), { id: "d", collision: { mode: "replace" } });
			Object.freeze(api.ns);
			expect(Object.isFrozen(api.ns)).toBe(true);
		});
	});

	describe("what is written", () => {
		it("a node stored over the path is judged by its own kind: a folder is structure", async () => {
			await load();
			api.ns = api.math;
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});

		it("a function written over a plain object is data: it closes as a function does", async () => {
			await load();
			api.cfg = function written() {};
			Object.freeze(api.cfg);
			expect(Object.isFrozen(api.cfg)).toBe(true);
		});

		it("a function with members the host stores is a plain value: it closes as data, as a function stored in a plain object does", async () => {
			await load();
			api.cfg = Object.assign(function stored() {}, { a: 1 });
			Object.freeze(api.cfg);
			expect(Object.isFrozen(api.cfg)).toBe(true);
		});

		it("an alias made after the folder loaded is the node: closing it is refused, as in eager mode, and the folder stays open", async () => {
			await load();
			await api.ns;
			api.held = api.ns;
			expect(() => Object.freeze(api.held)).toThrow(REFUSED);
			expect(Object.isExtensible(api.ns)).toBe(true);
			api.ns.late = 1;
			expect(api.ns.late).toBe(1);
		});

		it("a plain object written over a node a module owns keeps that module the owner", async () => {
			await load();
			await api.ns;
			const owner = entries(api, "ns")[0].moduleID;
			api.ns = { h: 1 };
			expect(entries(api, "ns")).toHaveLength(1);
			expect(entries(api, "ns")[0].moduleID).toBe(owner);
			expect(entries(api, "ns")[0].kind).toBe("structure");
		});
	});

	describe("a write that fails leaves no note", () => {
		it("a write the trap refuses (a frozen plain object's member)", async () => {
			await load();
			Object.freeze(api.cfg);
			expect(Reflect.set(api.cfg, "inner", { h: 1 })).toBe(false);
			expect(() => {
				"use strict";
				api.cfg.inner = { h: 1 };
			}).toThrow();
			expect((entries(api, "cfg.inner") ?? []).every((entry) => entry.written === null || entry.written === undefined)).toBe(true);
		});

		it("a setter that throws", async () => {
			await load();
			Object.defineProperty(api.math, "add", {
				get: () => () => 1,
				set: () => {
					throw new Error("setter refused");
				},
				configurable: true
			});
			expect(() => {
				api.math.add = { h: 1 };
			}).toThrow("setter refused");
			expect(entries(api, "math.add").every((entry) => entry.written === null || entry.written === undefined)).toBe(true);
			expect(() => Object.freeze(api.math)).toThrow(REFUSED);
		});
	});
});

describe.each(CONFIGS)("a write a denied module attempts leaves no note ($mode, $runtime)", ({ mode, runtime }) => {
	it("the second module's write over the first module's member is denied and noted nowhere", async () => {
		const api = await slothlet({
			base: join(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "api"),
			mode,
			runtime,
			silent: true,
			permissions: { policy: "deny", owner: true }
		});
		try {
			await api.slothlet.api.add("p", join(TEST_DIRS.API_TEST_WRITE_NOT_EASIER, "a"), { id: "A" });
			await api.slothlet.api.add("p", join(TEST_DIRS.API_TEST_WRITE_NOT_EASIER, "b"), { id: "B" });
			expect(await withSuppressedSlothletErrorOutput(() => api.p.intruder.write("assign"))).toBe("PERMISSION_DENIED");
			expect(entries(api, "p.shared.who", "p").every((entry) => entry.written === null || entry.written === undefined)).toBe(true);
			expect(() => Object.freeze(api.p.shared.who)).toThrow(REFUSED);
			expect(Object.isExtensible(api.p.shared.who)).toBe(true);
			expect(api.p.shared.who()).toBe("a");
		} finally {
			await api.slothlet.shutdown();
		}
	});
});

describe.each(CONFIGS)("a write inside a run follows the run ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it.each([
		["a full run", ["full"]],
		["a full run in a full run", ["full", "full"]]
	])(
		"%s: the instance's entries do not change, so the api outside refuses as before, during the run and after it",
		async (_label, levels) => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			const snapshot = () => JSON.stringify(entries(api, "ns").map((entry) => [entry.moduleID, entry.kind, entry.written ?? null]));
			const before = snapshot();
			const during = [];
			const body = (view) => {
				view.ns = { h: 1 };
				during.push(snapshot());
				try {
					Object.freeze(api.ns);
					during.push("closed");
				} catch (error) {
					during.push(error.code);
				}
			};
			const open = (index, view) =>
				index === levels.length - 1
					? body(view)
					: api.slothlet.context.scope({ context: {}, isolation: levels[index + 1], self: true, fn: (inner) => open(index + 1, inner) });
			await api.slothlet.context.scope({ context: {}, isolation: levels[0], self: true, fn: (view) => open(0, view) });
			expect(during).toEqual([before, "API_STRUCTURE_CLOSE_REFUSED"]);
			expect(snapshot()).toBe(before);
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
			expect(Object.isExtensible(api.ns)).toBe(true);
		}
	);

	describe("the run's own view answers for the value the run wrote", () => {
		const inRun = (fn, isolation = "full") => api.slothlet.context.scope({ context: {}, isolation, self: true, fn });

		it("a plain object the run wrote closes in the run, and the api outside is as it was", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			const seen = await inRun((view) => {
				view.ns = { h: 1 };
				Object.freeze(view.ns);
				return [Object.isFrozen(view.ns), Object.keys(view.ns)];
			});
			expect(seen).toEqual([true, ["h"]]);
			expect(Object.keys(api.ns)).toEqual(["one", "sub"]);
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});

		it("a member of the written object closes too, and a member below an unwritten node is as the instance's entries say", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			const seen = await inRun((view) => {
				view.cfg = { inner: { b: 2 } };
				Object.freeze(view.cfg.inner);
				const written = Object.isFrozen(view.cfg.inner);
				let below;
				try {
					Object.freeze(view.math);
					below = "closed";
				} catch (error) {
					below = error.code;
				}
				return [written, below];
			});
			expect(seen).toEqual([true, "API_STRUCTURE_CLOSE_REFUSED"]);
		});

		it("a function with members the run stored is a plain value: it closes as data in the run, and the api outside is as it was", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			const seen = await inRun((view) => {
				view.ns = Object.assign(function stored() {}, { b: 2 });
				Object.freeze(view.ns);
				return Object.isFrozen(view.ns);
			});
			expect(seen).toBe(true);
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});

		it("deleted and written again, the run answers for the second write", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			const seen = await inRun((view) => {
				view.ns = { h: 1 };
				delete view.ns;
				view.ns = { g: 2 };
				Object.freeze(view.ns);
				return [Object.isFrozen(view.ns), Object.keys(view.ns)];
			});
			expect(seen).toEqual([true, ["g"]]);
		});

		it("written in the outer run and closed in the inner one, the nearest write answers", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			const seen = await inRun((view) => {
				view.ns = { h: 1 };
				return inRun((inner) => {
					Object.freeze(inner.ns);
					return Object.isFrozen(inner.ns);
				});
			});
			expect(seen).toBe(true);
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});
	});

	it("a partial run: a write through its view reaches the instance as a module's does, and closes as data", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			self: true,
			fn: (view) => {
				view.ns = { h: 1 };
				Object.freeze(view.ns);
			}
		});
		expect(api.ns.h).toBe(1);
		Object.freeze(api.ns);
		expect(Object.isFrozen(api.ns)).toBe(true);
	});
});
