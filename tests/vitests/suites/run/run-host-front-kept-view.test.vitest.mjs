/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-kept-view.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:58:55-08:00 (1796201935)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a `run.self()` view the host keeps past its run answers once the instance has changed its tree
 * (#981).
 * @description
 * A run with no tree of its own starts on the instance's tree, and the view the host keeps from it reads the root as
 * the run started on it: a member the instance replaced, added or deleted since reads as it was then, through the
 * root's saved version. The snapshot drops the tree it held once it is closed, so the version must still be read from
 * the tree the run started on — the one the run's copy record kept — not from the instance's tree now: after a full
 * `reload()` the instance's tree is a rebuilt one, and reading it would answer what the reload built rather than what
 * the run read.
 *
 * A second run stays open the whole time, as the versions are kept only while a run that reads them is. Under partial
 * isolation the view is the shared `self` and reads the instance as it stands, so the pin is full isolation.
 *
 * Fixture: `api_tests/api_test_run_front_kept_view`.
 * @module tests/vitests/suites/run/run-host-front-kept-view
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_front_kept_view/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a run.self() view the host keeps past its run ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];
	/**
	 * The run opened to keep the versions, released when its test is done.
	 * @type {function(): void|null}
	 */
	let releaseOpenRun = null;

	afterEach(async () => {
		if (releaseOpenRun !== null) releaseOpenRun();
		releaseOpenRun = null;
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture, and open the run that stays open. The root member the view reads is one the host wrote, so
	 * the run starts on a root that holds it.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation: "full" } });
		opened.push(api);
		api.topA = 1;
		let release;
		api.slothlet.context.run({}, () => new Promise((resolve) => (release = resolve)));
		releaseOpenRun = release;
		return api;
	}

	it("reads the tree as the run started on it, also after the instance replaced it", async () => {
		const api = await load();
		let view;
		await api.slothlet.context.run.self({}, (kept) => {
			view = kept;
			expect(kept.topA).toBe(1);
			expect("topB" in kept).toBe(false);
		});
		await new Promise((resolve) => setTimeout(resolve, 30));
		api.topA = 2;
		api.topB = 3;
		// The instance's writes since the run started do not reach the view.
		expect(view.topA).toBe(1);
		expect("topB" in view).toBe(false);
		// A full reload replaces the instance's tree. The view still answers the tree as its run started on it.
		await api.slothlet.reload();
		api.topA = 4;
		api.topB = 5;
		expect(view.topA).toBe(1);
		expect("topB" in view).toBe(false);
	});
});
