/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/typed-array-callbacks.test.vitest.mjs
 *	@Date: 2026-12-01T10:40:18-08:00 (1796150418)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:44-08:00 (1798825424)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A typed-array member that calls back (`forEach`, `reduce`, `map`), called by another module on the
 * owner's typed array read through `self`, hands its callback the array as the caller holds it, through the member path
 * and as a brand call, as on the plain values.
 *
 * @description
 * The typed-array family lists the argument each such member calls back (`callbacks` in `patches/builtins/typed-array`),
 * and a `Uint8Array` or `Float32Array` finds it through the `%TypedArray%` entry its own kind falls back to. With the
 * permission system on, the reader holds a read-only view; a callback handed the owner's array itself would give the
 * reader the array the view keeps from it. Eager and lazy, async and live, permissions off and on, outside a run and
 * inside one.
 *
 * Fixture: `api_tests/api_test_typed_array_callbacks` (`lib/probes.mjs` holds the values and the probes).
 * @module tests/vitests/suites/builtins/typed-array-callbacks
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, probe } from "../../../../api_tests/api_test_typed_array_callbacks/lib/probes.mjs";

const FIXTURE = path.resolve("api_tests/api_test_typed_array_callbacks");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			["permissions on", { permissions: { policy: "allow" } }]
		].map(([label, options]) => ({ mode, runtime, label, options }))
	)
);

/** The same probes on the plain values. */
const TWIN = probe(makeValues());

describe("the plain twin", () => {
	it("hands each callback the values, the indexes and the array the caller holds", () => {
		expect(TWIN.u8MemberForEach).toEqual({
			value: {
				result: undefined,
				seen: [
					[3, 0, true],
					[1, 1, true],
					[2, 2, true]
				]
			}
		});
		expect(TWIN.u8BrandReduce).toEqual({
			value: {
				result: 6,
				seen: [
					[3, 0, true],
					[1, 1, true],
					[2, 2, true]
				]
			}
		});
		expect(TWIN.f32BrandMap).toEqual({
			value: {
				result: [1, 3],
				seen: [
					[0.5, 0, true],
					[1.5, 1, true]
				]
			}
		});
	});
});

describe.each(CONFIGS)("typed-array callbacks through self ($mode, $runtime, $label)", ({ mode, runtime, options }) => {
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

	it("outside a run: each callback is handed what the plain values hand it", async () => {
		await load();
		expect(await api.reader.viaSelf()).toEqual(TWIN);
	});

	it("inside a run: each callback is handed what the plain values hand it", async () => {
		await load();
		expect(await api.slothlet.context.run({}, () => api.reader.viaSelf())).toEqual(TWIN);
	});
});
