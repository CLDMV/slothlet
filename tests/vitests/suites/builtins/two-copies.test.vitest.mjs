/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/two-copies.test.vitest.mjs
 *	@Date: 2026-11-30T21:21:10-08:00 (1796102470)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:39:03-08:00 (1796103543)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Two current copies of slothlet in one process share one set of brand wrappers: data nodes of either
 * copy answer brand calls, across copies too, a reader in either copy is refused as its own member call is, and every
 * native is back once both copies' instances are gone.
 *
 * @description
 * Contract assumptions (no registry contract was published when this was written; names from design v4, B1/B7):
 * the registry is `globalThis[Symbol.for("cldmv.slothlet.builtins")]`, `status()` returns `{ installed, unavailable,
 * cycle }`; the copy imported first creates the registry and its wrappers.
 *
 * Each row runs in a child process (`api_test_builtin_brand_copies/lib/two-copies.child.mjs`): copy A is this
 * package, copy B a copy of it in a scratch directory with its own fixture. Both copies mount the same fixture
 * (owner with a `Map`, a `Uint8Array` and a `Date`; a reader with no write rule) with permissions on, `precise` or
 * `fast` attribution. Expected values come from the owner's file imported as a plain module in the child; the natives
 * are a snapshot of every brand host's descriptors taken before either copy loads.
 * @module tests/vitests/suites/builtins/two-copies
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { makeCurrentCopy, runChildren, COPIES_FIXTURE } from "../../setup/slothlet-copies.mjs";

const ORDERS = [
	{ load: "AB", teardown: "AB" },
	{ load: "AB", teardown: "BA" },
	{ load: "BA", teardown: "AB" },
	{ load: "BA", teardown: "BA" }
];
const BASE = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);
// Every config once, the load/teardown orders spread over them, and every order once more on eager / async / precise.
const CONFIGS = [
	...BASE.map((config, i) => ({ ...config, ...ORDERS[i % ORDERS.length] })),
	...ORDERS.slice(1).map((order) => ({ mode: "eager", runtime: "async", attribution: "precise", ...order }))
].map((config) => ({
	...config,
	name: `${config.mode} / ${config.runtime} / ${config.attribution} / load ${config.load} / teardown ${config.teardown}`
}));

let copy;
const results = new Map();

beforeAll(async () => {
	copy = await makeCurrentCopy("brand-two-copies");
	const outcomes = await runChildren(
		CONFIGS.map((config) => [
			"two-copies.child.mjs",
			{
				copyB: copy.entry,
				fixtureA: COPIES_FIXTURE,
				fixtureB: copy.fixture,
				mode: config.mode,
				runtime: config.runtime,
				attribution: config.attribution,
				load: config.load,
				teardown: config.teardown
			}
		]),
		4
	);
	CONFIGS.forEach((config, i) => results.set(config.name, outcomes[i]));
}, 600000);

afterAll(() => copy?.dispose());

/**
 * The child's result for a config, or a failure that shows its output.
 * @param {string} name - The config's name.
 * @returns {object} The result.
 */
function resultOf(name) {
	const outcome = results.get(name);
	if (!outcome?.result) throw new Error(`child produced no result (status ${outcome?.status}):\n${outcome?.stderr?.slice(-4000)}`);
	return outcome.result;
}

describe.each(CONFIGS)("two current copies share the brand wrappers > $name", ({ name, teardown }) => {
	it("installs the wrappers once both copies are up", () => {
		const { installed } = resultOf(name);
		expect(installed.installed).toBe(true);
		expect(installed.mapGetNative).toBe(false);
	});

	it.each(["A", "B"])("mounts copy %s's reader, whose file imports that copy's runtime", (which) => {
		expect(resultOf(name).readerErrors[which]).toBeNull();
	});

	it.each(["A", "B"])("answers brand calls on copy %s's data nodes as plain JavaScript", (which) => {
		const { host, plain } = resultOf(name);
		expect(host[which].get).toEqual({ value: plain.get });
		expect(host[which].size).toEqual({ value: plain.peek.size });
		expect(host[which].at).toEqual({ value: plain.at });
		expect(host[which].time).toEqual({ value: plain.time });
	});

	it("answers a brand call made in one copy's file on the other copy's node", () => {
		const { across, plain } = resultOf(name);
		expect(across.aReadsB).toEqual({ value: plain.get });
		expect(across.bReadsA).toEqual({ value: plain.get });
	});

	it.each(["A", "B"])("refuses copy %s's reader a brand write as its own member write is refused", (which) => {
		const { reader, plain, readerErrors } = resultOf(name);
		expect(readerErrors[which]).toBeNull();
		expect(reader[which].own.error).toBeTruthy();
		expect(reader[which].brand).toEqual(reader[which].own);
		expect(reader[which].peek).toEqual(plain.peek);
	});

	it.each(["A", "B"])("answers copy %s's reader a brand read as plain JavaScript", (which) => {
		const { reader, plain, readerErrors } = resultOf(name);
		expect(readerErrors[which]).toBeNull();
		expect(reader[which].get).toEqual({ value: plain.get });
	});

	it(`keeps the wrappers until the last copy's instance shuts down (teardown ${teardown}), then every native is back`, () => {
		const { steps } = resultOf(name);
		expect(steps).toHaveLength(2);
		expect(steps[0].installed).toBe(true);
		expect(steps[0].mapGetNative).toBe(false);
		expect(steps[1].installed).toBe(false);
		expect(steps[1].mapGetNative).toBe(true);
		expect(steps[1].changed).toEqual([]);
	});
});
