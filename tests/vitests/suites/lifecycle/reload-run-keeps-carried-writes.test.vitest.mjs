/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-run-keeps-carried-writes.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:44-08:00 (1798581104)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A reload in a run keeps the run tree's own writes (#1136).
 *
 * @description
 * Inside a run, the host writes a member, deletes another and deletes a nested one through `api`, then reloads a path
 * of the base module. That reload rebuilds the run's tree, and the tree keeps all three: what code in the run changed,
 * and what was carried in from the instance when the tree was made. The instance's own tree is untouched by the reload,
 * so it holds the same three after the run. Eager and lazy, async and live, full and partial isolation. The lazy writes
 * are made while the module has not loaded yet, so they go through stand-ins first. Each case is compared against a
 * plain object after the same writes (`lib/values.mjs`).
 *
 * Fixture: `api_tests/api_test_run_host_writes_before_tree`.
 * @module tests/vitests/suites/lifecycle/reload-run-keeps-carried-writes
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeValues } from "../../../../api_tests/api_test_run_host_writes_before_tree/lib/values.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const BASE = path.join(FIXTURES, "api_test_run_host_writes_before_tree", "api");

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["full", "partial"].map((isolation) => ({ mode, runtime, isolation, name: `${mode} / ${runtime} / ${isolation}` }))
	)
);

/**
 * The three members, as a reader sees them: the one written, the one deleted and the nested one deleted.
 * @param {object} target - The api or the plain object.
 * @returns {Array<*>} What was read.
 */
const read = (target) => [target.data.cfg.n, target.data.cfg.m, "a" in target.data.cfg.nested];

/**
 * What a plain object of the same shape reads after the same three writes.
 * @returns {Array<*>} What was read.
 */
function plainRead() {
	const plain = { data: makeValues() };
	plain.data.cfg.n = 2;
	delete plain.data.cfg.m;
	delete plain.data.cfg.nested.a;
	return read(plain);
}

describe.each(configs)("a reload in a run keeps the run tree's own writes > $name", ({ mode, runtime, isolation }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the fixture, the `data` module left to lazy loads.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
		await api.writer.warm();
		return api;
	}

	it("keeps the member the run wrote, the one it deleted and the nested one it deleted, and leaves the instance as it was", async () => {
		await load();
		const expected = plainRead();
		const seen = await api.slothlet.context.run({}, async () => {
			api.data.cfg.n = 2;
			delete api.data.cfg.m;
			delete api.data.cfg.nested.a;
			const first = read(api);
			await api.slothlet.api.reload("other");
			await api.data.ready();
			return [first, read(api)];
		});
		expect(seen).toEqual([expected, expected]);
		expect(read(api)).toEqual(expected);
	});

	if (mode !== "lazy") return;

	/**
	 * A definition the host makes through a stand-in for a module that has not loaded yet is kept by the reload the same
	 * way, once the module has loaded.
	 * @returns {Promise<void>}
	 */
	it("keeps a definition made through a stand-in before the node had loaded", async () => {
		await load();
		const seen = await api.slothlet.context.run({}, async () => {
			Object.defineProperty(api.data.cfg, "d", { value: 3, writable: true, enumerable: true, configurable: true });
			const first = api.data.cfg.d;
			await api.slothlet.api.reload("other");
			await api.data.ready();
			return [first, api.data.cfg.d];
		});
		expect(seen).toEqual([3, 3]);
		expect(api.data.cfg.d).toBe(3);
	});
});
