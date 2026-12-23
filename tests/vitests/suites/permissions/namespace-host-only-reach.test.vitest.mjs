/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/namespace-host-only-reach.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Who gets `slothlet.diag` (#2034): host code with no module's code behind it, and nobody else.
 *
 * @description
 * A module's own call, and every function a module wrote that the host or a timer runs later, outside any call of the
 * module's, reads `slothlet.diag` as `undefined` and is refused a `diag` the host passed it (`SLOTHLET_NAMESPACE_HOST_ONLY`):
 * methods, getters, iterators, `toString`, `toJSON` and inspect hooks of what the module returned, a `then`, a getter on an
 * error it threw, a Proxy trap, generators, functions left on `globalThis` or on an object of the host's, a listener on the
 * host's emitter, a function compiled from text, a function that reads through a helper the host lent (also from deep in
 * the stack, and through a helper file of the module's), and a function the module wrapped with `pin`. Host code a module
 * calls (a callback, a callback wrapped with `pin` or `bind`, a hook handler on a call a module makes, a function in
 * `reference`) reads `undefined` there, and the same functions read `diag` when the host calls them. Eager and lazy, async
 * and live, permissions on (precise and fast), off and disabled.
 *
 * @module tests/vitests/suites/permissions/namespace-host-only-reach
 */

import path from "node:path";
import util from "node:util";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_namespace_host_only_reach");

/** What every read of `slothlet.diag` gives module code: nothing on the namespace, a refusal on a `diag` it was handed. */
const REFUSED = {
	self: "undefined",
	api: "undefined",
	ns: "undefined",
	diag: "SLOTHLET_NAMESPACE_HOST_ONLY",
	inspect: "SLOTHLET_NAMESPACE_HOST_ONLY"
};

const CELLS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const [permissions, attribution] of [
			["on", "precise"],
			["on", "fast"],
			["off", "precise"],
			["disabled", "precise"]
		])
			CELLS.push({
				name: `${mode} ${runtime} permissions ${permissions}${permissions === "on" ? ` ${attribution}` : ""}`,
				mode,
				runtime,
				permissions,
				attribution
			});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe.each(CELLS)("Namespace host-only reach > $name", ({ mode, runtime, permissions, attribution }) => {
	let api;
	let reference;
	let reach;
	const readHere = () => api.slothlet.diag?.reference?.x;

	beforeAll(async () => {
		reference = { x: "RX", fromReference: () => api.slothlet.diag?.reference?.x };
		api = await slothlet({
			base: path.join(DIR, "base"),
			mode,
			runtime,
			silent: true,
			diagnostics: true,
			hook: true,
			reference,
			permissions: {
				mode: permissions,
				policy: "allow",
				caller: { attribution },
				rules: [{ caller: "reach.**", target: "capability:code", effect: "allow" }]
			}
		});
		reach = api.reach;
		await reach.keep({ api, ns: api.slothlet, diag: api.slothlet.diag, inspect: api.slothlet.diag.inspect });
		await reach.out();
	});

	afterAll(async () => {
		delete globalThis.__hostOnlyReach;
		if (api) await api.shutdown();
	});

	it("gives the host all of diag, in the same places the module is refused", async () => {
		expect(readHere()).toBe("RX");
		expect(api.slothlet.diag.reference).toBe(reference);
		expect(typeof api.slothlet.diag.inspect().instance).toBe("string");
		expect(Object.keys(api.slothlet)).toContain("diag");
		expect(await api.slothlet.context.run({ a: 1 }, async () => (await sleep(1), readHere()))).toBe("RX");
		expect(await new Promise((resolve) => setTimeout(() => resolve(readHere()), 1))).toBe("RX");
		const waiting = reach.awaited();
		await sleep(1);
		expect(readHere()).toBe("RX");
		await waiting;
	});

	it("refuses module code in its own call, after an await, and in the flows it opens", async () => {
		expect(await reach.direct()).toEqual(REFUSED);
		expect(await reach.awaited()).toEqual(REFUSED);
		expect(await reach.inOwnFlows()).toEqual({ run: REFUSED, nested: REFUSED, scope: REFUSED, view: { own: "undefined" } });
	});

	it.each(["timer", "micro", "immediate", "async"])(
		"refuses code the module starts and that runs after its call returned (%s)",
		async (how) => {
			await reach.later(how);
			await sleep(10);
			expect(await reach.out()).toEqual(REFUSED);
		}
	);

	it("refuses the members of an object the module returned when the host uses them", async () => {
		const given = await reach.giveObject();
		expect(given.fn()).toEqual(REFUSED);
		expect(given.g).toEqual(REFUSED);
		JSON.stringify(given);
		expect(await reach.out()).toEqual(REFUSED);
		`${given}`;
		expect(await reach.out()).toEqual(REFUSED);
		expect([...given][0]).toEqual(REFUSED);
		util.inspect(given);
		expect(await reach.out()).toEqual(REFUSED);
	});

	it("refuses a function the module returned, one compiled from text, and an instance's method and getter", async () => {
		expect((await reach.giveFunction())()).toEqual(REFUSED);
		expect((await reach.giveCompiled())()).toEqual(REFUSED);
		const instance = await reach.giveInstance();
		expect(instance.peek()).toEqual(REFUSED);
		expect(instance.g).toEqual(REFUSED);
		expect(new reach.Reader().peek()).toEqual(REFUSED);
	});

	it("refuses a Proxy trap, a then, an error's getter and function, and generators", async () => {
		expect((await reach.giveProxy()).go).toEqual(REFUSED);
		expect(await (await reach.giveThenable()).fn).toEqual(REFUSED);
		let caught;
		try {
			await reach.giveError();
		} catch (error) {
			caught = error;
		}
		expect(caught.info).toEqual(REFUSED);
		let rejected;
		try {
			await reach.rejectLater();
		} catch (error) {
			rejected = error;
		}
		expect(rejected.look()).toEqual(REFUSED);
		expect([...reach.generate()][0]).toEqual(REFUSED);
		let first;
		for await (const value of reach.generateAsync()) {
			first = value;
			break;
		}
		expect(first).toEqual(REFUSED);
	});

	it("refuses a function the module left on globalThis, called directly, from a timer and in the host's run", async () => {
		await reach.plantGlobal();
		expect(globalThis.__hostOnlyReach()).toEqual(REFUSED);
		expect(await new Promise((resolve) => setTimeout(() => resolve(globalThis.__hostOnlyReach()), 1))).toEqual(REFUSED);
		expect(await api.slothlet.context.run({ a: 1 }, () => globalThis.__hostOnlyReach())).toEqual(REFUSED);
	});

	it("refuses what the module left on an object of the host's and a listener on its emitter", async () => {
		const target = {};
		const emitter = new EventEmitter();
		await reach.plantOn(target, emitter);
		expect(target.fn()).toEqual(REFUSED);
		expect(target.list[0]()).toEqual(REFUSED);
		expect(target.g).toEqual(REFUSED);
		emitter.emit("go");
		expect(await reach.out()).toEqual(REFUSED);
	});

	it("refuses a function of the module's that reads through a helper the host lent, also from deep in the stack", async () => {
		const helper = {
			get: (object, route) => route.split(".").reduce((value, key) => value?.[key], object),
			deep: (count, fn) => (count === 0 ? fn() : helper.deep(count - 1, fn))
		};
		const read = await reach.giveThroughHelper(helper);
		expect(read()).toEqual({ direct: "undefined", deep: "undefined", viaFile: "undefined" });
		expect((await reach.giveThroughBuiltin())()).toEqual({ bound: "undefined", call: "undefined" });
	});

	it("refuses a function the module wrapped with pin, when the host calls it", async () => {
		expect((await reach.givePinned())()).toEqual(REFUSED);
	});

	it("gives a host callback diag where the host calls it, and not where a module does", async () => {
		expect(readHere()).toBe("RX");
		expect(await reach.callCallback(readHere)).toBeUndefined();
		expect(await reach.callCallbackLater(readHere)).toBeUndefined();
		expect(await reach.callCallback(api.slothlet.pin(readHere))).toBeUndefined();
		expect(await reach.callCallback(api.slothlet.bind(readHere))).toBeUndefined();
		expect(readHere()).toBe("RX");
	});

	it("gives a function in reference diag where the host calls it, and not where a module does", async () => {
		expect(api.fromReference()).toBe("RX");
		expect(reference.fromReference()).toBe("RX");
		expect(await reach.callReference()).toBeUndefined();
	});

	it("gives a host hook diag on a call the host makes, and not on a call a module makes; refuses a module's own hook", async () => {
		const seen = [];
		api.slothlet.hook.on("other.ping:before", () => seen.push(readHere()), { id: "host-reach-hook" });
		try {
			await api.other.ping();
			expect(seen).toEqual(["RX"]);
			seen.length = 0;
			await reach.callOther();
			expect(seen).toEqual([undefined]);
		} finally {
			api.slothlet.hook.off?.("host-reach-hook");
		}
		await reach.registerHook();
		try {
			await api.other.ping();
			expect(await reach.out()).toEqual(REFUSED);
		} finally {
			api.slothlet.hook.off?.("reach-module-hook");
		}
	});
});
