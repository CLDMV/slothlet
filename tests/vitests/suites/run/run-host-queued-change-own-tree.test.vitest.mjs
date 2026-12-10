/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-queued-change-own-tree.test.vitest.mjs
 *	@Date: 2026-12-10T01:45:00-08:00 (1796895900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T01:45:00-08:00 (1796895900)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition or a write a full-isolation run's own view makes on a lazy node that has not loaded yet
 * stays in the run (#1256 round 6).
 *
 * @description
 * Inside `context.run.self()`, after the run has a tree of its own (`view.slothlet.api.add()`), the run's view defines a
 * member on `holder.deep` — a node the run reads but does not own, which has not loaded — and writes another. The node's
 * traps queue the changes for its load; the queue is the run's own record's to keep, as any change the run's view makes
 * is, so the instance holds neither once the run has closed, and the run's reads answer them while it is open. Eager and
 * lazy, async and live.
 *
 * Fixture: `api_tests/api_test_lazy_unloaded_write` (`holder/deep` is the unloaded node), and
 * `api_test_run_write_copies_extra` as the module the run mounts.
 *
 * @module tests/vitests/suites/run/run-host-queued-change-own-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_lazy_unloaded_write");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a queued change a full-isolation run's view makes stays in the run ($mode, $runtime)", ({ runtime }) => {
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

	it("keeps a definition the run's view makes on the unloaded node out of the instance", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				const made = (() => {
					try {
						Object.defineProperty(view.holder.deep, "rr", { value: 1, writable: true, enumerable: true, configurable: true });
						return "done";
					} catch (error) {
						return error?.code ?? error?.name ?? String(error);
					}
				})();
				return { made, read: view.holder.deep.rr };
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "rr" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({ inside: { made: "done", read: 1 }, after: false });
	});

	it("keeps a write the run's view makes on the unloaded node out of the instance", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				const made = (() => {
					try {
						view.holder.deep.rr2 = 2;
						return "done";
					} catch (error) {
						return error?.code ?? error?.name ?? String(error);
					}
				})();
				return { made, read: view.holder.deep.rr2 };
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "rr2" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({ inside: { made: "done", read: 2 }, after: false });
	});

	it("keeps a definition the run's view makes out of the instance once the run's node has loaded", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				const made = (() => {
					try {
						Object.defineProperty(view.holder.deep, "rr", { value: 1, writable: true, enumerable: true, configurable: true });
						return "done";
					} catch (error) {
						return error?.code ?? error?.name ?? String(error);
					}
				})();
				// The run's node loads while the run is open (the read asked for it), and the queued change
				// replays onto the run's own node: it stays the run's, whatever the load timing is (#1256).
				await new Promise((resolve) => setTimeout(resolve, 0));
				return { made, read: view.holder.deep.rr };
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "rr" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({ inside: { made: "done", read: 1 }, after: false });
	});

	it("carries a change the host queues on the unloaded node while a run is open to the instance and the run", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
				// The host's change through `api` while the run is open: it reaches the instance, and is made in
				// the run's tree too, so the host reads what it changed in the run as well (see hostChange).
				const made = (() => {
					try {
						api.holder.deep.hh = 9;
						return "done";
					} catch (error) {
						return error?.code ?? error?.name ?? String(error);
					}
				})();
				await new Promise((resolve) => setTimeout(resolve, 0));
				return { made, read: view.holder.deep.hh };
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "hh" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({ inside: { made: "done", read: 9 }, after: true });
	});
});
