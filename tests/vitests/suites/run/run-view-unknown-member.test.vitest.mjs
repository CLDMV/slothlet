/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-unknown-member.test.vitest.mjs
 *	@Date: 2026-12-10T16:24:15-08:00 (1796948655)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T18:11:34-08:00 (1796955094)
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
 * member nothing queued and nothing holds never reads as a restart-resolution error. Before the node has loaded the
 * read answers another waiting proxy, as any unknown-member read of an unmaterialised waiting proxy does (see
 * lazy-waiting-proxy), which is what lets the read await the load; once the node has loaded the read answers
 * `undefined`, as plain JavaScript answers for a missing member — through the full-isolation run's view (the run's
 * own tree) and through a partial-isolation run's view (the shared self) alike. `in` stays false either way, and
 * nothing the reads made reaches the instance.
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

	it("reads an unknown member of the run's own node as undefined once the node has loaded, through the full-isolation run's view", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				// The run's tree of its own (the copy build): the reads answer from it.
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				// Before the node loads, the run's own stand-in answers another waiting proxy, as any
				// unknown-member read of an unmaterialised waiting proxy does (see lazy-waiting-proxy)
				// — it is what lets the read await the load. It is never the member itself, and it is
				// never a restart-resolution error.
				const before = view.holder.deep.rr;
				const inBefore = "rr" in view.holder.deep;
				// The run's node loads while the run is open; the shared answer is then the plain-JavaScript
				// one: the member is nothing the node holds, so it reads undefined.
				await view.holder.deep;
				const after = view.holder.deep.rr;
				const inAfter = "rr" in view.holder.deep;
				return { beforeFunction: typeof before === "function", inBefore, after, inAfter };
			});
			reports[mode] = { inside };
			await api.slothlet.shutdown();
			api = null;
		}
		// Eager has no unmaterialised node to read through; lazy answers the waiting proxy before the load.
		// Both read undefined after it.
		expect(reports.eager.inside).toMatchObject({ beforeFunction: false, inBefore: false, after: undefined, inAfter: false });
		expect(reports.lazy.inside).toMatchObject({ beforeFunction: true, inBefore: false, after: undefined, inAfter: false });
	});

	it("reads an unknown member as undefined once the node has loaded, through a partial-isolation run's view", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				self: true,
				fn: async (view) => {
					// Before the node loads, the shared self's read of an unknown member answers another
					// waiting proxy, as any read of an unmaterialised waiting proxy does (see
					// lazy-waiting-proxy: an arbitrary unknown prop returns another waiting proxy) — it is
					// what lets the read await the load. It is never the member itself.
					const before = view.holder.deep.rr;
					const inBefore = "rr" in view.holder.deep;
					// The node loads while the run is open; the shared self then reads the instance's tree,
					// where the member is held by nothing: plain JavaScript answers undefined.
					await view.holder.deep;
					const after = view.holder.deep.rr;
					const inAfter = "rr" in view.holder.deep;
					return { beforeFunction: typeof before === "function", inBefore, after, inAfter };
				}
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "rr" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		// Eager has no unmaterialised node to read through; lazy answers the waiting proxy before the load.
		// Both read undefined after it.
		expect(reports.eager.inside).toMatchObject({ beforeFunction: false, inBefore: false, after: undefined, inAfter: false });
		expect(reports.lazy.inside).toMatchObject({ beforeFunction: true, inBefore: false, after: undefined, inAfter: false });
		expect(reports.eager.after).toBe(false);
		expect(reports.lazy.after).toBe(false);
	});
});
