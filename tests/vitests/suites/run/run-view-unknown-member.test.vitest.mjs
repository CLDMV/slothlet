/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-unknown-member.test.vitest.mjs
 *	@Date: 2026-12-10T16:24:15-08:00 (1796948655)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T17:07:47-08:00 (1796951267)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An unknown member of a node of a run's tree reads as `undefined`, as plain JavaScript answers
 * (#1256 round 7).
 *
 * @description
 * A node of the tree a full-isolation run's copy built that is not stale, gone or removed answers as itself, so a
 * member nothing queued and nothing holds reads `undefined` through the run's view, while the run is open and after
 * the node loads, as plain JavaScript answers for a missing member — not a restart-resolution error. The same reads
 * through a partial-isolation run's view (the shared self) answer `undefined` too, before and after the node loads.
 * `in` stays false either way, and the reads change nothing on the instance.
 *
 * Fixture: `api_tests/api_test_lazy_unloaded_write` (`holder/deep` is the unloaded node), and
 * `api_test_run_write_copies_extra` as the module the run mounts.
 *
 * @module tests/vitests/suites/run/run-view-unknown-member
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_lazy_unloaded_write");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("an unknown member of a node of a run's tree reads as undefined ($mode, $runtime)", ({ runtime }) => {
	/** @type {object|null} The instance under test. */
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with the holder mounted.
	 * @param {"eager"|"lazy"} instanceMode - The instance's mode.
	 * @returns {Promise<object>} The api.
	 */
	async function load(instanceMode) {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode: instanceMode, runtime, silent: true, scope: { isolation: "full" } });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		return api;
	}

	it("reads an unknown member of the run's own node as undefined, through the full-isolation run's view", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				// The run's tree of its own (the copy build): the reads answer from it.
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				// Nothing queued, nothing holds the member: plain JavaScript answers undefined.
				const before = view.holder.deep.rr;
				const inBefore = "rr" in view.holder.deep;
				// The run's node loads while the run is open (the read asked for it); the member is still
				// nothing the node holds, so the answer does not change.
				await new Promise((resolve) => setTimeout(resolve, 0));
				const after = view.holder.deep.rr;
				const inAfter = "rr" in view.holder.deep;
				return { before, inBefore, after, inAfter };
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "rr" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({
			inside: { before: undefined, inBefore: false, after: undefined, inAfter: false },
			after: false
		});
	});

	it("reads an unknown member as undefined through a partial-isolation run's view, before and after the node loads", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				self: true,
				fn: async (view) => {
					const before = view.holder.deep.rr;
					const inBefore = "rr" in view.holder.deep;
					// The node loads while the run is open (the read asked for it); the shared self reads the
					// instance's tree, where the member is held by nothing either.
					await new Promise((resolve) => setTimeout(resolve, 0));
					const after = view.holder.deep.rr;
					const inAfter = "rr" in view.holder.deep;
					return { before, inBefore, after, inAfter };
				}
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "rr" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({
			inside: { before: undefined, inBefore: false, after: undefined, inAfter: false },
			after: false
		});
	});
});
