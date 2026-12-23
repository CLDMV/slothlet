/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-option.test.vitest.mjs
 *	@Date: 2026-12-12T13:21:59-08:00 (1797110519)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T22:48:54-08:00 (1797835734)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The creation option `api.mutations.freeze`: off unless it is exactly `true`, any other non-boolean value is refused
 * with `INVALID_CONFIG`, it is read once when the instance is created and held for the instance alone (two instances, an instance a
 * module creates, versioned mounts, `reload()`, a failed reload, `restart()`, a changed options object, module code looking for a
 * way in), and `Object.freeze(api)` goes through with it on while `api.slothlet` closes as on any object either way.
 * @module tests/vitests/suites/proxies/api-structure-close-option
 */

import { describe, it, expect, afterEach } from "vitest";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_option");
const EXTRA = resolve(FIXTURE, "extra");
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
const answerOf = (change) => {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

/** What closing the node of a file with several exports answers: the sample closing every row uses. */
const closeNamed = (api) => answerOf(() => Object.preventExtensions(api.pair));

describe.each(CONFIGS)("api.mutations.freeze ($mode, $runtime)", ({ mode, runtime }) => {
	const instances = [];
	const copies = [];

	afterEach(async () => {
		while (instances.length) await instances.pop()?.slothlet?.shutdown?.();
		while (copies.length) rmSync(copies.pop(), { recursive: true, force: true });
		delete globalThis.__structureCloseFail;
	});

	/**
	 * A copy of the fixture's api of the row's own, since closing a node of a file closes the module's own object, which a second
	 * build of the same file shares.
	 * @returns {string} The folder.
	 */
	const ownBase = () => {
		mkdirSync("tmp", { recursive: true });
		const base = mkdtempSync(resolve("tmp", "structure-close-option-"));
		cpSync(resolve(FIXTURE, "api"), base, { recursive: true });
		copies.push(base);
		return base;
	};

	/**
	 * Create an instance of the row's mode and runtime.
	 * @param {object} [options] - Options over the defaults.
	 * @param {string} [base] - The folder.
	 * @returns {Promise<object>} The api.
	 */
	const make = async (options = {}, base = ownBase()) => {
		const api = await slothlet({ base, mode, runtime, silent: true, diagnostics: true, ...options });
		instances.push(api);
		return api;
	};

	describe("the value", () => {
		it.each([
			["true", { api: { mutations: { freeze: true } } }, true],
			["false", { api: { mutations: { freeze: false } } }, false],
			["missing", { api: { mutations: {} } }, false],
			["`undefined`", { api: { mutations: { freeze: undefined } } }, false],
			["`null`", { api: { mutations: { freeze: null } } }, false],
			["no api option", {}, false],
			["`mutations: true`", { api: { mutations: true } }, false],
			['`mutations: "all"`', { api: { mutations: "all" } }, false],
			["`mutations: null`", { api: { mutations: null } }, false],
			["other mutations keys only", { api: { mutations: { add: false, reload: false } } }, false]
		])("%s is %s", async (_label, options, on) => {
			const api = await make(options);
			expect(closeNamed(api)).toBe(on ? "ok" : REFUSED);
			expect(api.slothlet.diag.inspect().config.api.mutations.freeze).toBe(on);
		});

		it.each([
			['"true"', "true"],
			["1", 1],
			["0", 0],
			["{}", {}],
			["[]", []],
			['""', ""],
			['"yes"', "yes"]
		])("%s is refused with INVALID_CONFIG, never on and never silently off", async (_label, value) => {
			await expect(slothlet({ base: ownBase(), mode, runtime, silent: true, api: { mutations: { freeze: value } } })).rejects.toMatchObject(
				{
					code: "INVALID_CONFIG"
				}
			);
		});
	});

	describe("on: the instance closes its structure", () => {
		it("Object.freeze(api) and Object.freeze(api.slothlet) go through completely", async () => {
			const api = await make({ api: { mutations: { freeze: true } } });
			// The framework's namespace closes as on any object: the host's own change goes through (its freezing is
			// another item's, #1430). The api root and its nodes are what this option closes.
			expect(() => Object.freeze(api.slothlet)).not.toThrow();
			expect(() => Object.freeze(api)).not.toThrow();
			expect([Object.isFrozen(api), Object.isSealed(api), Object.isExtensible(api)]).toEqual([true, true, false]);
			expect(Object.isFrozen(api.slothlet)).toBe(true);
			expect(await api.math.add(1, 2)).toBe(3);
		});

		it("a folder, a file with several exports and a callable folder close", async () => {
			const api = await make({ api: { mutations: { freeze: true } } });
			for (const path of ["ns", "pair", "mixed", "callable"]) {
				await api[path];
				expect(answerOf(() => Object.freeze(api[path]))).toBe("ok");
				expect(Object.isFrozen(api[path])).toBe(true);
			}
		});

		it("a module closes a folder through self", async () => {
			const api = await make({ api: { mutations: { freeze: true } } });
			expect(await api.leaves.closer.close("pair", "preventExtensions")).toBe("ok");
			expect(Object.isExtensible(api.pair)).toBe(false);
		});
	});

	describe("off: the api's structure stays open, the namespace closes as on any object", () => {
		it("Object.freeze(api) is refused, and Object.freeze(api.slothlet) goes through", async () => {
			const api = await make();
			expect(() => Object.freeze(api)).toThrow(expect.objectContaining({ code: REFUSED }));
			expect(() => Object.freeze(api.slothlet)).not.toThrow();
			// The root's closing is refused, so the root stays extensible; the namespace froze as on any object.
			expect([Object.isExtensible(api), Object.isFrozen(api.slothlet)]).toEqual([true, true]);
		});

		it("data closes either way; a function leaf is refused with the option off (#1464)", async () => {
			for (const freeze of [false, true]) {
				const api = await make({ api: { mutations: { freeze } } });
				await api.cfg;
				// The node is loaded first: an unloaded stand-in queues the closing for its load, where the ruling is
				// judged; the loaded leaf answers at the call (#1464).
				await api.math;
				Object.freeze(api.cfg);
				expect(Object.isFrozen(api.cfg)).toBe(true);
				if (freeze) {
					// With the option on the instance closes its structure, the function leaf included.
					Object.freeze(api.math.add);
					expect(Object.isFrozen(api.math.add)).toBe(true);
				} else {
					// The function a module exports is api structure: its closing is refused with the option off (#1464).
					expect(() => Object.freeze(api.math.add)).toThrow(REFUSED);
					expect(Object.isFrozen(api.math.add)).toBe(false);
				}
			}
		});
	});

	describe("who holds the answer", () => {
		it("two instances in one process keep their own settings", async () => {
			const on = await make({ api: { mutations: { freeze: true } } });
			const off = await make();
			expect([closeNamed(on), closeNamed(off)]).toEqual(["ok", REFUSED]);
			// The namespace closes as on any object whichever setting holds; the api root's closing is what the setting decides.
			expect([answerOf(() => Object.freeze(on.slothlet)), answerOf(() => Object.freeze(off.slothlet))]).toEqual(["ok", "ok"]);
		});

		it.each([
			["an instance with the option off, made by a module of one with it on", true, false],
			["an instance with the option on, made by a module of one with it off", false, true]
		])("%s, answers by its own setting and changes nothing around it", async (_label, outerOn, innerOn) => {
			const api = await make({ api: { mutations: { freeze: outerOn } } });
			const innerBase = ownBase();
			expect(await api.leaves.maker.make(innerBase, innerOn)).toBe(innerOn ? "closed" : REFUSED);
			expect(closeNamed(api)).toBe(outerOn ? "ok" : REFUSED);
		});

		it("a module that creates an instance with an invalid value gets INVALID_CONFIG and the outer instance is as before", async () => {
			const api = await make();
			await expect(api.leaves.maker.make(ownBase(), "true")).rejects.toMatchObject({ code: "INVALID_CONFIG" });
			expect(closeNamed(api)).toBe(REFUSED);
		});

		it.each([
			["on", true],
			["off", false]
		])(
			"versioned mounts: api.v1.auth closes with the option %s, and the dispatcher api.auth does not close either way",
			async (_label, on) => {
				const api = await make({ api: { mutations: { freeze: on } } });
				await api.slothlet.api.add("auth", resolve(FIXTURE, "ver/v1/auth"), { version: { tag: "v1", default: true } });
				await api.slothlet.api.add("auth", resolve(FIXTURE, "ver/v2/auth"), { version: { tag: "v2" } });
				expect(answerOf(() => Object.preventExtensions(api.v1.auth))).toBe(on ? "ok" : REFUSED);
				// The dispatcher refuses closing in both cases, as the version manager's own traps do (the engine's TypeError).
				expect(answerOf(() => Object.preventExtensions(api.auth))).not.toBe("ok");
				expect(Object.isExtensible(api.auth)).toBe(true);
				expect(await api.auth.login.signIn()).toBe("v1");
			}
		);

		it.each([
			["on", true],
			["off", false]
		])("holds across reload(), a failed reload and restart() with the option %s", async (_label, on) => {
			const api = await make({ api: { mutations: { freeze: on } } });
			const expected = on ? "ok" : REFUSED;
			await api.slothlet.api.add("flaky", EXTRA, { id: "flaky" });
			await api.slothlet.reload();
			expect(closeNamed(api)).toBe(expected);
			globalThis.__structureCloseFail = true;
			await expect(api.slothlet.reload()).rejects.toThrow("the load fails on purpose");
			delete globalThis.__structureCloseFail;
			expect(closeNamed(api)).toBe(expected);
			await api.slothlet.api.remove("flaky");
			await api.slothlet.reload();
			await api.slothlet.restart();
			expect(closeNamed(api)).toBe(expected);
			expect(await api.math.add(1, 2)).toBe(3);
		});

		it.each([
			["on, then changed to off", true, false],
			["off, then changed to on", false, true]
		])("the options object changed after the call (nested too), %s, changes nothing", async (_label, start, later) => {
			const options = { base: ownBase(), mode, runtime, silent: true, diagnostics: true, api: { mutations: { freeze: start } } };
			const api = await slothlet(options);
			instances.push(api);
			options.api.mutations.freeze = later;
			options.api = { mutations: { freeze: later } };
			expect(closeNamed(api)).toBe(start ? "ok" : REFUSED);
			await api.slothlet.reload();
			expect(closeNamed(api)).toBe(start ? "ok" : REFUSED);
			await api.slothlet.restart();
			expect(closeNamed(api)).toBe(start ? "ok" : REFUSED);
		});
	});

	describe("module code cannot turn it on", () => {
		it("through self", async () => {
			const api = await make();
			const tried = await api.leaves.probe.huntSelf();
			expect(tried.closed).toBe(REFUSED);
			expect(closeNamed(api)).toBe(REFUSED);
		});

		it("through the api a hook handler is handed", async () => {
			const api = await make({ hook: true });
			await api.leaves.probe.registerHook();
			await api.math.add(1, 2);
			const found = await api.leaves.probe.hookFound();
			expect(found.closed).toBe(REFUSED);
			expect(closeNamed(api)).toBe(REFUSED);
		});

		it("through the config the instance reports to the host", async () => {
			const api = await make();
			const config = api.slothlet.diag.inspect().config;
			try {
				config.api.mutations.freeze = true;
			} catch {
				// A frozen copy refuses the write: also no way in.
			}
			expect(closeNamed(api)).toBe(REFUSED);
			expect(api.slothlet.diag.inspect().config.api.mutations.freeze).toBe(false);
		});
	});
});
