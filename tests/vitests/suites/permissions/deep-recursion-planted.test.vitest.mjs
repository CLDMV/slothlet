/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/deep-recursion-planted.test.vitest.mjs
 *	@Date: 2026-12-24T04:03:14-08:00 (1798113794)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T04:16:22-08:00 (1798114582)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Another module's raw closure run inside a reader call answers its own deny, never the reader's
 * (#2051): alone, before and after the reader's own comparison, across an `await` of the reader's, and of the
 * node handed in. The rows run the config only where the answer can differ by it: the hand-off in every row
 * makes the attribution dim meaningful, so both values run; the load's own flow is over before the read, so one
 * mode carries them; and the runtime dim stays.
 *
 * @module tests/vitests/suites/permissions/deep-recursion-planted
 */
import { describe, it, expect, vi } from "vitest";

// Every row here runs Node's own deep code to the stack's end, and CI runs about four to five times slower than
// a pod, so the config's 30 s test limit cut real rows off on CI. The limit here is twice the worst row's pod
// time at that ratio, capped at 120 s, and nothing else in the suite pays it.
vi.setConfig({ testTimeout: 120000 });

import { build, withAttributions, DENIED, PLANTED_RULES } from "./deep-recursion-helpers.mjs";

describe.each(
	withAttributions([
		{ mode: "eager", runtime: "async" },
		{ mode: "eager", runtime: "live" }
	])
)(
	"another module's raw closure run inside a reader call answers its own deny, never the reader's — $mode / $runtime / $attribution",
	(config) => {
		it("the planted comparison answers the deny alone", async () => {
			const api = await build(config, PLANTED_RULES);
			const names = await api.other.planted.PLANTED;
			try {
				await api.other.planted.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.compare)).toBe(false);
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted comparison of the node handed in answers the deny alone", async () => {
			const api = await build(config, PLANTED_RULES);
			const names = await api.other.planted.PLANTED;
			try {
				await api.other.planted.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOneArg(names.compareNode, await api.reader.deep.readNode())).toBe(false);
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted print answers the deny alone", async () => {
			const api = await build(config, PLANTED_RULES);
			const names = await api.other.planted.PLANTED;
			try {
				await api.other.planted.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.print)).toBe(false);
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted hand walk is refused by the deny alone", async () => {
			const api = await build(config, PLANTED_RULES);
			const names = await api.other.planted.PLANTED;
			try {
				await api.other.planted.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOne(names.walk)).toBe(DENIED);
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the reader's own comparison before the planted read does not reach it", async () => {
			const api = await build(config, PLANTED_RULES);
			const names = await api.other.planted.PLANTED;
			try {
				await api.other.planted.plant();
				await api.deep.ping();
				expect(await api.reader.deep.ownCompareThenPlantedOne(names.compare)).toEqual([true, false]);
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the planted read before the reader's own comparison does not reach it", async () => {
			const api = await build(config, PLANTED_RULES);
			const names = await api.other.planted.PLANTED;
			try {
				await api.other.planted.plant();
				await api.deep.ping();
				expect(await api.reader.deep.plantedOneThenOwnCompare(names.compare)).toEqual([false, true]);
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});

		it("the reader's own comparison before an await does not reach the planted read after it", async () => {
			const api = await build(config, PLANTED_RULES);
			const names = await api.other.planted.PLANTED;
			try {
				await api.other.planted.plant();
				await api.deep.ping();
				expect(await api.reader.deep.compareAwaitThenPlantedOne(names.compare)).toEqual([true, false]);
			} finally {
				await api.other.planted.uproot();
				await api.slothlet.shutdown();
			}
		});
	}
);
