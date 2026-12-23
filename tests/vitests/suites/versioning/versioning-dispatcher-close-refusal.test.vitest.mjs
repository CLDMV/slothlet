/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/versioning/versioning-dispatcher-close-refusal.test.vitest.mjs
 *	@Date: 2026-12-13T13:06:44-08:00 (1797196004)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T13:26:42-08:00 (1797197202)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Closing a version dispatcher answers the structure's own refusal by default, and the engine's TypeError
 * with the freeze option on.
 * @description
 * A version dispatcher answers for every version registered at its path, so it lists the union of their members and
 * stays open to new ones: it can't hold the invariants a closed object must keep, and closing it is refused in both
 * modes (#1071). By default the refusal is the structure's own (`API_STRUCTURE_CLOSE_REFUSED`, naming the dispatcher's
 * path, from `Object.preventExtensions`, `Object.seal`, `Object.freeze` and `Reflect.preventExtensions` alike). With the
 * creation option `api.mutations.freeze` on, closing api structure is allowed and the dispatcher's refusal is the
 * engine's own TypeError for `Object.preventExtensions` (`Reflect.preventExtensions` answers `false`), as on next
 * without the refusal. The dispatcher keeps working afterwards either way: its keys, descriptors, definitions and reads
 * answer as before.
 * @module tests/vitests/suites/versioning/versioning-dispatcher-close-refusal
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_VERSIONED;
const REFUSED = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });
const CLOSINGS = [
	["Object.preventExtensions", Object.preventExtensions],
	["Object.seal", Object.seal],
	["Object.freeze", Object.freeze]
];

/**
 * An api with `auth` registered as v1 (the default) and v2, with or without the freeze option.
 * @param {object} config - The matrix config.
 * @param {boolean} freeze - Whether the instance is created with `api.mutations.freeze` on.
 * @returns {Promise<object>} The api.
 */
async function makeApi(config, freeze) {
	const api = await slothlet({
		...config,
		base: `${BASE}/callers`,
		...(freeze ? { api: { mutations: { freeze: true } } } : {})
	});
	await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1", default: true } });
	await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "v2" } });
	return api;
}

/**
 * What the dispatcher answers after a refused closing, so the rows hold it as it was.
 * @param {object} api - The api.
 * @returns {Promise<object>} The keys, one descriptor and a definition round-trip.
 */
async function shape(api) {
	const keys = Object.keys(api.auth);
	const descriptor = Object.getOwnPropertyDescriptor(api.auth, keys[0]);
	const defined = Reflect.defineProperty(api.auth, "added", { value: 1, configurable: true, writable: true, enumerable: true });
	const read = api.auth.added;
	return { keys, descriptor: descriptor !== undefined, defined, read, extensible: Reflect.isExtensible(api.auth) };
}

describe.each(getMatrixConfigs())("Versioning > the dispatcher's closing refusal > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	describe("the freeze option off (default)", () => {
		it.each(CLOSINGS)("%s throws the structure's refusal, naming the dispatcher's path", async (_name, close) => {
			api = await makeApi(config, false);
			expect(() => close(api.auth)).toThrow(REFUSED);
			try {
				close(api.auth);
			} catch (error) {
				expect(error.message).toContain("auth");
			}
			expect(await shape(api)).toEqual({ keys: expect.any(Array), descriptor: true, defined: true, read: 1, extensible: true });
		});

		it("Reflect.preventExtensions throws the refusal too", async () => {
			api = await makeApi(config, false);
			expect(() => Reflect.preventExtensions(api.auth)).toThrow(REFUSED);
			expect(await shape(api)).toEqual({ keys: expect.any(Array), descriptor: true, defined: true, read: 1, extensible: true });
		});
	});

	describe("the freeze option on", () => {
		it.each(CLOSINGS)("%s is refused with the engine's TypeError, as on next", async (_name, close) => {
			api = await makeApi(config, true);
			expect(() => close(api.auth)).toThrow(TypeError);
			expect(await shape(api)).toEqual({ keys: expect.any(Array), descriptor: true, defined: true, read: 1, extensible: true });
		});

		it("Reflect.preventExtensions answers false, as on next", async () => {
			api = await makeApi(config, true);
			expect(Reflect.preventExtensions(api.auth)).toBe(false);
			expect(await shape(api)).toEqual({ keys: expect.any(Array), descriptor: true, defined: true, read: 1, extensible: true });
		});
	});
});
