/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/older-copy-release.test.vitest.mjs
 *	@Date: 2026-11-30T21:21:14-08:00 (1796102474)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:04:12-08:00 (1796123052)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A published 3.x copy of slothlet keeps working next to the current copy's brand wrappers, in either
 * load order, while they are installed and after the current copy's instances shut down.
 *
 * @description
 * Contract assumptions (no registry contract was published when this was written; names from design v4, B1/B7):
 * the registry is `globalThis[Symbol.for("cldmv.slothlet.builtins")]` and `status()` returns `{ installed, … }`.
 *
 * The 3.x copy is the published `@cldmv/slothlet@3.24.0`, installed as the `slothlet-v3` npm alias and copied into a
 * scratch directory's `node_modules/@cldmv/slothlet`, with the fixture beside it (so the fixture's runtime import is
 * that copy's, as in an app with 3.x installed). Each row runs in a
 * child process (`api_test_builtin_brand_copies/lib/older-release.child.mjs`): the 3.x instance's node read
 * (`api.owner.map.get`), a reader walking a map the owner hands out (`forEach` on a crossing), and a reader call inside
 * `api.slothlet.context.run()` are checked at each phase against the owner's file imported as a plain module. The
 * natives are a snapshot of every brand host's descriptors taken before either copy loads (design R1).
 * @module tests/vitests/suites/builtins/older-copy-release
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { makeOlderCopy, runChildren, COPIES_FIXTURE } from "../../setup/slothlet-copies.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["older-first", "current-first"].map((order) => ({ mode, runtime, order, name: `${mode} / ${runtime} / ${order}` }))
	)
);

let older;
const results = new Map();

beforeAll(async () => {
	older = await makeOlderCopy("brand-older");
	const outcomes = await runChildren(
		CONFIGS.map(({ mode, runtime, order }) => [
			"older-release.child.mjs",
			{ older: older.entry, fixtureOlder: older.fixture, fixtureA: COPIES_FIXTURE, mode, runtime, order }
		]),
		4
	);
	CONFIGS.forEach((config, i) => results.set(config.name, outcomes[i]));
}, 600000);

afterAll(() => older?.dispose());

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

/**
 * The 3.x instance answered as plain JavaScript at a phase.
 * @param {object} phase - The phase's answers.
 * @param {object} plain - The plain answers.
 * @returns {void}
 */
function expectPlain(phase, plain) {
	expect(phase.get).toEqual({ value: plain.get });
	expect(phase.forEach).toEqual({ value: plain.forEach });
	expect(phase.run).toEqual({ value: { value: plain.get } });
}

describe.each(CONFIGS)("a published 3.x copy next to the brand wrappers > $name", ({ name, order }) => {
	it("mounts the 3.x reader, whose file imports the 3.x runtime", () => {
		expect(resultOf(name).readerError).toBeNull();
	});

	it.runIf(order === "older-first")("answers as plain JavaScript before the current copy loads", () => {
		const { phases, plain } = resultOf(name);
		expectPlain(phases.alone, plain);
		expect(phases.alone.state.changed).toEqual([]);
	});

	it("answers as plain JavaScript while the wrappers are installed", () => {
		const { phases, plain } = resultOf(name);
		expect(phases.installed.state.installed).toBe(true);
		expect(phases.installed.state.mapGetNative).toBe(false);
		expectPlain(phases.installed, plain);
	});

	it("answers as plain JavaScript after the current copy's instances shut down", () => {
		const { phases, plain } = resultOf(name);
		expect(phases.afterCurrent.state.installed).toBe(false);
		expect(phases.afterCurrent.state.mapGetNative).toBe(true);
		expectPlain(phases.afterCurrent, plain);
	});

	it("answers as plain JavaScript through a second install cycle and after it", () => {
		const { phases, plain } = resultOf(name);
		expect(phases.secondCycle.state.installed).toBe(true);
		expectPlain(phases.secondCycle, plain);
		expect(phases.afterSecondCycle.state.installed).toBe(false);
		expectPlain(phases.afterSecondCycle, plain);
	});

	it("leaves every brand host as the snapshot once both copies are down", () => {
		const { phases } = resultOf(name);
		expect(phases.end.state.changed).toEqual([]);
	});
});
