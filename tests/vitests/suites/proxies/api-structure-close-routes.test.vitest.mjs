/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-routes.test.vitest.mjs
 *	@Date: 2026-12-12T05:40:24-08:00 (1797082824)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T19:28:57-08:00 (1797650937)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every route that closes the api or fixes a member of it, from the host and from module code, through
 * `api`, `self`, a hook handler's `api` and `slothlet.diag.api()`, kept and used inside a call, from a timer and where no
 * call runs: closings and fixed definitions are refused with the coded error, a definition that leaves an existing member
 * configurable still works, and the api stays open.
 * @module tests/vitests/suites/proxies/api-structure-close-routes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_routes/api");
const ADDON = resolve("api_tests/api_test_structure_close_routes/addon");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const PERMISSIONS = [
	["off", undefined],
	["on", { mode: "on", policy: "allow", rules: [] }]
];
const FIXED = { value: 1, writable: false, enumerable: true, configurable: false };
const CLOSINGS = ["freeze", "seal", "preventExtensions", "reflectPreventExtensions"];
const FIXED_DEFINITIONS = [
	"defineNoConfigurable",
	"defineFixed",
	"definePropertiesNoConfigurable",
	"definePropertiesFixed",
	"reflectDefineNoConfigurable",
	"reflectDefineFixed"
];
const EXISTING_DEFINITIONS = ["defineExisting", "definePropertiesExisting", "reflectDefineExisting"];
// What closing `self` itself answers outside any call, with the permission system off: the engine refuses the change
// (a closing trap answered false, so the call throws its `TypeError`, and `Reflect.preventExtensions` answers false).
const OUTSIDE_CLOSE_ANSWERS = {
	freeze: /^TypeError/,
	seal: /^TypeError/,
	preventExtensions: /^TypeError/
};
const HOST_ROUTES = {
	freeze: (target) => Object.freeze(target),
	seal: (target) => Object.seal(target),
	preventExtensions: (target) => Object.preventExtensions(target),
	reflectPreventExtensions: (target) => Reflect.preventExtensions(target),
	defineNoConfigurable: (target) => Object.defineProperty(target, "fresh", { value: 1 }),
	defineFixed: (target) => Object.defineProperty(target, "fresh", FIXED),
	definePropertiesNoConfigurable: (target) => Object.defineProperties(target, { fresh: { value: 1 } }),
	definePropertiesFixed: (target) => Object.defineProperties(target, { fresh: FIXED }),
	reflectDefineNoConfigurable: (target) => Reflect.defineProperty(target, "fresh", { value: 1 }),
	reflectDefineFixed: (target) => Reflect.defineProperty(target, "fresh", FIXED),
	defineExisting: (target) => Object.defineProperty(target, "vault", { enumerable: true }) === target,
	definePropertiesExisting: (target) => Object.defineProperties(target, { vault: { enumerable: true } }) === target,
	reflectDefineExisting: (target) => Reflect.defineProperty(target, "vault", { enumerable: true })
};

/**
 * What a change answers: its result, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {*} The answer.
 */
const answer = async (change) => {
	try {
		return await change();
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

describe.each(CONFIGS)("closing the api by every route ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(PERMISSIONS)("permissions %s", (_label, permissions) => {
		let api;

		const load = async (options = {}) =>
			(api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				hook: { enabled: true },
				diagnostics: true,
				...(permissions ? { permissions } : {}),
				...options
			}));

		const stillOpen = () => {
			expect([Object.isExtensible(api), Object.isSealed(api), Object.isFrozen(api)]).toEqual([true, false, false]);
			expect(["fresh", "mine"].filter((key) => key in api)).toEqual([]);
		};

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		describe.each([
			["api", () => api],
			["slothlet.diag.api()", () => api.slothlet.diag.api()]
		])("the host, through %s", (_name, target) => {
			it.each([...CLOSINGS, ...FIXED_DEFINITIONS])("%s is refused", async (route) => {
				await load();
				expect(await answer(() => HOST_ROUTES[route](target()))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				stillOpen();
			});

			it.each(EXISTING_DEFINITIONS)("%s on an existing member leaves it configurable", async (route) => {
				await load();
				expect(await answer(() => HOST_ROUTES[route](target()))).toBe(true);
				expect(Object.getOwnPropertyDescriptor(api, "vault").configurable).toBe(true);
				stillOpen();
			});
		});

		describe.each(["self", "diag", "hook"])("module code, through %s", (source) => {
			const keep = async () => {
				await api.keeper.keep(source);
				if (source === "hook") await api.vault.item.read();
			};

			it.each(CLOSINGS)("%s is refused inside a call", async (route) => {
				await load();
				await keep();
				expect(await answer(() => api.keeper.use(source, route))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				stillOpen();
			});

			it.each(FIXED_DEFINITIONS)("%s is refused inside a call", async (route) => {
				await load();
				await keep();
				expect(await answer(() => api.keeper.use(source, route))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				stillOpen();
			});

			it.each(EXISTING_DEFINITIONS)("%s on an existing member works and leaves it configurable", async (route) => {
				await load();
				await keep();
				expect(await answer(() => api.keeper.use(source, route))).toBe(true);
				expect(Object.getOwnPropertyDescriptor(api, "vault").configurable).toBe(true);
				stillOpen();
			});

			it.each([...CLOSINGS, ...FIXED_DEFINITIONS])("%s from a timer is refused", async (route) => {
				await load();
				await keep();
				expect(await api.keeper.later(source, route)).toMatch(/^[A-Z_]+$/);
				stillOpen();
			});

			it.each([...CLOSINGS, ...FIXED_DEFINITIONS])("%s from a function the host calls, outside any call, closes nothing", async (route) => {
				await load();
				await keep();
				const outside = await api.keeper.handle(source, route);
				const seen = await answer(() => outside());
				// With the permission system on, a function a module leaves for the host is that module's whoever calls it, so
				// `self` is still active there and the closing meets the api's refusal. With it off, no call runs where the host
				// calls the function: no instance is known there, so a definition is refused with CONTEXT_NOT_ACTIVE_SELF, and a
				// closing of `self` itself is refused by the engine (the trap answers false).
				if (source === "self") {
					if (permissions) expect(seen).toBe("API_STRUCTURE_CLOSE_REFUSED");
					else if (route === "reflectPreventExtensions") expect(seen).toBe(false);
					else if (route in OUTSIDE_CLOSE_ANSWERS) expect(seen).toMatch(OUTSIDE_CLOSE_ANSWERS[route]);
					else expect(seen).toBe("CONTEXT_NOT_ACTIVE_SELF");
				} else expect(seen).toMatch(/^[A-Z_]+$/);
				stillOpen();
			});

			it("a reference kept before the host tried to close the api reads, calls, writes and describes as before", async () => {
				await load();
				await keep();
				expect(await answer(() => Object.freeze(api))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(await answer(() => Object.defineProperty(api, "fresh", FIXED))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(await api.keeper.use(source, "read")).toBe("v");
				expect(await api.keeper.use(source, "write")).toBe(true);
				expect(await api.keeper.use(source, "descriptor")).toMatch(/^(object|function)$/);
				stillOpen();
			});

			it("a reference kept after the host tried to close the api reads, calls, writes and describes the same", async () => {
				await load();
				expect(await answer(() => Object.freeze(api))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(await answer(() => Object.seal(api))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(await answer(() => Object.preventExtensions(api))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(await answer(() => Object.defineProperty(api, "fresh", FIXED))).toBe("API_STRUCTURE_CLOSE_REFUSED");
				await keep();
				expect(await api.keeper.use(source, "read")).toBe("v");
				expect(await api.keeper.use(source, "write")).toBe(true);
				expect(await api.keeper.use(source, "descriptor")).toMatch(/^(object|function)$/);
				stillOpen();
			});
		});

		describe("a module mounted with api.add, which owns only its own folder", () => {
			it.each(["freeze", "define"])("%s of the whole api is refused with the ownership code, and nothing changes", async (op) => {
				await load();
				await api.slothlet.api.add("addon", ADDON);
				const seen = await answer(() => api.addon.guest.change(op));
				// Ownership is only held to with the permission system on; the structure stays open either way.
				expect(seen).toBe(permissions ? "LOOSE_SET_NOT_OWNED" : "API_STRUCTURE_CLOSE_REFUSED");
				stillOpen();
			});
		});
	});
});
