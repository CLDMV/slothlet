/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-keeps-later-changes-lazy-async-partial.test.vitest.mjs
 *	@Date: 2026-12-05T00:05:35-08:00 (1796457935)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:42-08:00 (1798581102)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview What a reload keeps when the tree changed after the last reload (#1136): a module's own write in a
 * run is kept by the run's reload with another run open, over and over. This file runs the lazy / async part of the
 * config matrix; its siblings cover the other mode / runtime / isolation triples, so every config runs once.
 *
 * @description
 * Writes made through unloaded lazy nodes land before the reload that rebuilds them: a method called through a
 * stand-in runs on the node at the path, so the writes it makes are kept, and the reloads of one run do not lose
 * what another open run's tree holds.
 *
 * Fixture: `api_tests/api_test_run_host_writes_before_tree`, with `other` as another folder of the same root module,
 * and `api_test_run_write_copies_extra` as the module each run mounts.
 * @module tests/vitests/suites/lifecycle/reload-keeps-later-changes-lazy-async-partial
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const BASE = path.join(FIXTURES, "api_test_run_host_writes_before_tree", "api");
const EXTRA = path.join(FIXTURES, "api_test_run_write_copies_extra", "api");

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["full", "partial"].map((isolation) => ({ mode, runtime, isolation, name: `${mode} / ${runtime} / ${isolation}` }))
	)
);

describe.each(configs.filter(({ mode, runtime, isolation }) => mode === "lazy" && runtime === "async" && isolation === "partial"))(
	"a reload keeps the tree's later changes > $name",
	({ mode, runtime, isolation }) => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		/**
		 * Load the fixture, the `data` module left to lazy loads where the mode does.
		 * @param {object} [extra] - Extra options for the instance.
		 * @returns {Promise<object>} The api.
		 */
		async function load(extra = {}) {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation }, ...extra });
			await api.writer.warm();
			return api;
		}

		/**
		 * Load what a lazy run's tree has not loaded yet, so a read after it reads the module's values.
		 * @returns {Promise<void>}
		 */
		async function loaded() {
			await api.data.ready();
		}

		it("a module's own write in a run is kept by the run's reload with another run open, over and over", { timeout: 300_000 }, async () => {
			await load();
			let lost = 0;
			for (let round = 0; round < 20; round++) {
				const [own, quiet] = await Promise.all([
					api.slothlet.context.run({}, async () => {
						await api.slothlet.api.add(`extra${round}`, EXTRA, { id: `extra${round}` });
						await api.writer.setN(2);
						await new Promise((resolve) => setTimeout(resolve, 2));
						await api.slothlet.api.reload("other");
						await loaded();
						return [await api.writer.n(), api.data.cfg.n];
					}),
					api.slothlet.context.run({}, async () => {
						await api.slothlet.api.add(`quiet${round}`, EXTRA, { id: `quiet${round}` });
						await new Promise((resolve) => setTimeout(resolve, 12));
						return api.writer.n();
					})
				]);
				if (own[0] !== 2 || own[1] !== 2) lost++;
				expect(quiet).toBe(1);
			}
			expect(lost).toBe(0);
		});
	}
);
