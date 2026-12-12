/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/namespace-brand-values.test.vitest.mjs
 *	@Date: 2026-12-01T08:13:19-08:00 (1796141599)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:07:37-08:00 (1797052057)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A brand call on a framework-namespace member that is a built-in data object takes a key the member
 * holds as the member holds it, and hands the caller a copy it makes as the caller's own: a function key handed back by
 * the member's own iteration finds its entry, and a `Set` from `union`, or a typed array from `slice` or `map`, can be
 * changed by the caller as in plain JavaScript. What shares the member's memory (`subarray`) stays held to the
 * namespace's write rules.
 *
 * @description
 * The host puts a `Map` with a function key, a `Set` and a `Uint8Array` in its `reference` object
 * (`slothlet.diag.reference`). A module reaches them through `self.slothlet` and through the namespace the host hands it
 * as an argument, with a rule that lets it read `slothlet.diag`. Each probe runs as a brand call and through the member
 * path, and is compared with the same probe on the plain values (the twin).
 *
 * Fixture: `api_tests/api_test_namespace_brand_values` (`lib/probes.mjs` holds the probes).
 * @module tests/vitests/suites/builtins/namespace-brand-values
 */

import path from "node:path";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, probe } from "../../../../api_tests/api_test_namespace_brand_values/lib/probes.mjs";

const BASE = path.resolve("api_tests/api_test_namespace_brand_values/api");

/** The same probes on plain values. */
const TWIN = probe(makeValues());

// A change under api.slothlet is refused as a namespace write, whichever route reached it.
const REFUSED = { error: "SLOTHLET_NAMESPACE_READ_ONLY" };

/** The probes whose answers match the plain values'. */
const SAME_AS_PLAIN = [
	"brandKeyFound",
	"memberKeyFound",
	"forEachKeyFound",
	"brandUnionCopy",
	"memberUnionCopy",
	"brandSliceCopy",
	"memberSliceCopy",
	"brandMapCopy"
];

/**
 * The outcomes of the probes that match the plain values'.
 * @param {Record<string, object>} out - Every probe's outcome.
 * @returns {Record<string, object>} Those probes' outcomes.
 */
const pick = (out) => Object.fromEntries(SAME_AS_PLAIN.map((name) => [name, out[name]]));

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe("the plain twin", () => {
	it("finds a key the map hands back and changes the copies it makes", () => {
		expect(TWIN.brandKeyFound).toEqual({ value: [true, "k"] });
		expect(TWIN.forEachKeyFound).toEqual({ value: true });
		expect(TWIN.brandUnionCopy).toEqual({ value: [1, 2, 7, 9] });
		expect(TWIN.brandSliceCopy).toEqual({ value: [0, 5, 5] });
		expect(TWIN.brandMapCopy).toEqual({ value: [0, 4, 6] });
	});
});

describe.each(CONFIGS)("builtins > namespace brand values ($mode, $runtime)", ({ mode, runtime }) => {
	/**
	 * Load an instance whose reference holds the values, run both probes as the module, and shut down.
	 * @returns {Promise<{self: object, handed: object, values: object}>} What the module saw, and the host's values after.
	 */
	async function run() {
		const values = makeValues();
		const api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			diagnostics: true,
			reference: values,
			permissions: { mode: "on", rules: [{ caller: "reader.**", target: "slothlet.diag.**", effect: "allow" }] }
		});
		try {
			const viaSelf = await api.reader.viaSelf();
			const viaHanded = await api.reader.viaHanded(api.slothlet.diag.reference);
			return { self: viaSelf, handed: viaHanded, values };
		} finally {
			await api.shutdown();
		}
	}

	it("a key the member hands back finds its entry, and the copies a call makes are the caller's own", async () => {
		const { self, handed, values } = await run();
		expect({ self: pick(self), handed: pick(handed) }, "as on the plain values").toEqual({ self: pick(TWIN), handed: pick(TWIN) });
		for (const [route, out] of [
			["self", self],
			["handed", handed]
		]) {
			// The brand call answers as the member path does (B4.3).
			expect(out.brandKeyFound, `${route}: brand and member key lookups`).toEqual(out.memberKeyFound);
			expect(out.brandUnionCopy, `${route}: brand and member union`).toEqual(out.memberUnionCopy);
			expect(out.brandSliceCopy, `${route}: brand and member slice`).toEqual(out.memberSliceCopy);
			// What shares the member's memory stays the namespace's.
			expect(out.brandSubarrayWrite, `${route}: a write through subarray`).toEqual(REFUSED);
			expect(out.memberSubarrayWrite, `${route}: a write through subarray`).toEqual(REFUSED);
		}
		expect([...values.bytes]).toEqual([1, 2, 3]);
		expect([...values.bag]).toEqual([1, 2]);
		expect(values.store.size).toBe(2);
	});
});
