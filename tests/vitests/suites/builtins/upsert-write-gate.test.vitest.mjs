/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/upsert-write-gate.test.vitest.mjs
 *	@Date: 2026-12-01T09:08:36-08:00 (1796144916)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:44-08:00 (1798581044)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview `getOrInsert` and `getOrInsertComputed` on another module's `Map` or `WeakMap`, and on the framework
 * namespace's, are writes: refused exactly where `set` is refused, with the same error, through the member path
 * (`map.getOrInsert(k, v)`) and as a brand call (`Map.prototype.getOrInsert.call(map, k, v)`), for a key the collection
 * lacks and for one it already holds. A refused call inserts nothing and never runs its callback. Where `set` goes
 * through, both answer as on the plain values.
 *
 * @description
 * Callers: the host on the node, a writer with a write rule for the owner's subtree, and a reader with none, through
 * `self`; the reader on the namespace's `reference` values through `self.slothlet` and through the namespace the host
 * hands over. Eager and lazy, async and live, permissions off and on.
 *
 * A key the collection already holds is still a write: `set` with the value the key already has is refused too, and
 * the language's `getOrInsert` may insert, so whether the call is a write is never decided by what the collection
 * holds when it runs.
 *
 * The upsert members are newer than some Node versions in the test matrix: on a Node without them on both `Map` and
 * `WeakMap`, every test here is skipped (`UPSERT` in the fixture).
 *
 * Fixture: `api_tests/api_test_upsert_write_gate` (`lib/upserts.mjs` holds the values and the steps).
 * @module tests/vitests/suites/builtins/upsert-write-gate
 */

import path from "node:path";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { UPSERT, initialState, makeValues, run } from "../../../../api_tests/api_test_upsert_write_gate/lib/upserts.mjs";

const FIXTURE = path.resolve("api_tests/api_test_upsert_write_gate");

const RULES = [
	{ caller: "writer.**", target: "owner.**:write", effect: "allow" },
	{ caller: "writer.**", target: "owner:write", effect: "allow" },
	{ caller: "reader.**", target: "slothlet.diag.**", effect: "allow" }
];

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}, false],
			["permissions on", { permissions: { policy: "allow", rules: RULES } }, true]
		].map(([label, options, on]) => ({ mode, runtime, label, options, on }))
	)
);

/** The same steps on plain values. */
const TWIN = UPSERT ? run(() => makeValues()) : null;

/**
 * The steps that call an upsert member.
 * @param {object} steps - The steps' outcomes.
 * @returns {string[]} Their names.
 */
const upsertSteps = (steps) => Object.keys(steps).filter((name) => name.includes("getOrInsert"));

/**
 * Check what a caller saw against `set` on the same route: refused with the same error and nothing changed where `set`
 * is refused, the plain values' answers where it goes through.
 * @param {object} seen - What `run` reported.
 * @param {boolean} refused - Whether the caller may not write the values.
 * @returns {void}
 */
function checkAgainstSet(seen, refused) {
	const setOutcome = seen.steps["map member set"];
	if (!refused) {
		expect(seen).toEqual(TWIN);
		return;
	}
	expect(setOutcome.error, "set is refused on this route").toBeTruthy();
	expect(seen.steps["map brand set"]).toEqual(setOutcome);
	expect(seen.steps["weak map member set"]).toEqual(setOutcome);
	for (const name of upsertSteps(seen.steps)) expect(seen.steps[name], name).toEqual(setOutcome);
	expect(seen.calls, "a refused getOrInsertComputed never runs its callback").toBe(0);
	expect(seen.state).toEqual(initialState());
}

describe.skipIf(!UPSERT)("upsert members are writes", () => {
	it("the plain twin inserts a missing key and leaves a present one as it is", () => {
		expect(TWIN.steps["map brand getOrInsert, missing key"]).toEqual({ value: 2 });
		expect(TWIN.steps["map brand getOrInsertComputed, missing key"]).toEqual({ value: "brandComputed!" });
		expect(TWIN.steps["map brand getOrInsert, present key"]).toEqual({ value: 1 });
		expect(TWIN.state.mapKeys).toEqual(["k", "weakKey", "viaSet", "viaBrandSet", "member", "brand", "memberComputed", "brandComputed"]);
		expect(TWIN.state.weakMapHas).toEqual({ set: true, member: true, brand: true, memberComputed: true, brandComputed: true });
	});

	describe.each(CONFIGS)("$mode, $runtime, $label", ({ mode, runtime, options, on }) => {
		let api;
		let reference;

		beforeAll(async () => {
			reference = makeValues();
			api = await slothlet({
				base: path.join(FIXTURE, "base"),
				mode,
				runtime,
				silent: true,
				diagnostics: true,
				reference,
				...options
			});
			for (const name of ["owner", "reader", "writer"]) await api.slothlet.api.add(name, path.join(FIXTURE, name), { id: name });
		});

		afterAll(async () => {
			api = await shutdownTestApi(api);
		});

		it("the host on the node: as on the plain values", async () => {
			await api.owner.reset();
			checkAgainstSet(
				run(() => ({ map: api.owner.map, weakMap: api.owner.weakMap })),
				false
			);
		});

		it("the writer through self: as on the plain values", async () => {
			await api.owner.reset();
			checkAgainstSet(await api.writer.viaSelf(), false);
		});

		it("the reader through self: refused exactly where set is", async () => {
			await api.owner.reset();
			checkAgainstSet(await api.reader.viaSelf(), on);
		});

		it("the reader on the namespace's values through self.slothlet: refused as set is", async () => {
			const seen = await api.reader.viaNamespace();
			checkAgainstSet(seen, true);
			expect([...reference.map.keys()]).toEqual(["k", "weakKey"]);
		});

		it("the reader on the namespace's values the host hands over: refused as set is", async () => {
			const seen = await api.reader.viaHanded(api.slothlet.diag.reference);
			checkAgainstSet(seen, true);
			expect([...reference.map.keys()]).toEqual(["k", "weakKey"]);
		});
	});
});
