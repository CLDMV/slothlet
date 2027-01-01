/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/data-view-function-keys.test.vitest.mjs
 *	@Date: 2026-12-01T09:07:28-08:00 (1796144848)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:40-08:00 (1798825420)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A function a module's `Map`, `Set`, `WeakMap` or `WeakSet` holds as a key, a member or a value, read
 * by another module through `self`: looking it up finds its entry and a value read back is the same function, through
 * the member path (`map.has(key)`) and as a brand call (`Map.prototype.has.call(map, key)`), as on the plain values.
 *
 * @description
 * A reader with no write rule on the owner's path holds a read-only view of each collection. Only the argument a
 * member calls back (`forEach`'s callback) is handed on wrapped; a function passed as a key is looked up as passed.
 * Eager and lazy, async and live, permissions off and on, outside a run and inside one.
 *
 * Fixture: `api_tests/api_test_data_view_function_keys` (`lib/probes.mjs` holds the values and the probes).
 * @module tests/vitests/suites/builtins/data-view-function-keys
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, probe } from "../../../../api_tests/api_test_data_view_function_keys/lib/probes.mjs";

const FIXTURE = path.resolve("api_tests/api_test_data_view_function_keys");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			["permissions on", { permissions: { policy: "allow" } }]
		].map(([label, options]) => ({ mode, runtime, label, options }))
	)
);

/** The same probes on the plain values. */
const TWIN = (() => {
	const values = makeValues();
	return probe(() => values);
})();

describe("the plain twin", () => {
	it("finds a function key and reads a function value back as stored", () => {
		expect(TWIN.mapBrandHas).toEqual({ value: true });
		expect(TWIN.mapMemberValueSame).toEqual({ value: true });
		expect(TWIN.setBrandHas).toEqual({ value: true });
		expect(TWIN.weakMapMemberHas).toEqual({ value: true });
		expect(TWIN.weakSetBrandHas).toEqual({ value: true });
	});
});

describe.each(CONFIGS)("function keys and values read through self ($mode, $runtime, $label)", ({ mode, runtime, options }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the root module and mount the owner and the reader.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, ...options });
		for (const name of ["owner", "reader"]) await api.slothlet.api.add(name, path.join(FIXTURE, name), { id: name });
		return api;
	}

	it("outside a run: each probe answers as on the plain values", async () => {
		await load();
		expect(await api.reader.viaSelf()).toEqual(TWIN);
	});

	it("inside a run: each probe answers as on the plain values", async () => {
		await load();
		expect(await api.slothlet.context.run({}, () => api.reader.viaSelf())).toEqual(TWIN);
	});
});
