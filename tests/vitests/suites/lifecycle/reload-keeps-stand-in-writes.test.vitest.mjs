/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-keeps-stand-in-writes.test.vitest.mjs
 *	@Date: 2026-12-04T14:00:00-08:00 (1796421600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:10-08:00 (1798825510)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview What a reload keeps when the tree changed after the last reload (#1136): the writes a stand-in makes
 * on an unloaded lazy node, kept across reloads of the node's module and of other paths.
 *
 * @description
 * A method called through a stand-in runs on the node at the path, so the writes it makes are kept: a set after a
 * queued deletion lands as the plain object's own final state, pushes and pops through the stand-in are kept by
 * reloads of the node's own module path and of another path of its module, including inside runs, and a later write
 * or deletion wins over what an earlier reload kept, with no load of the node between the reloads.
 *
 * Fixture: `api_tests/api_test_run_host_writes_before_tree`, with `other` as another folder of the same root module,
 * and `api_test_run_write_copies_extra` as the module a run mounts. The cases leave the `data` module unloaded, as a
 * read of it through the api then loads it.
 * @module tests/vitests/suites/lifecycle/reload-keeps-stand-in-writes
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const BASE = path.join(FIXTURES, "api_test_run_host_writes_before_tree", "api");
const EXTRA = path.join(FIXTURES, "api_test_run_write_copies_extra", "api");

const lazyConfigs = ["eager", "lazy"]
	.flatMap((mode) =>
		["async", "live"].flatMap((runtime) =>
			["full", "partial"].map((isolation) => ({ mode, runtime, isolation, name: `${mode} / ${runtime} / ${isolation}` }))
		)
	)
	.filter(({ mode }) => mode === "lazy");

/**
 * A definition with the attributes an assignment gives, through `Object.defineProperty`.
 * @param {object} target - The object to define on.
 * @param {string} key - The member.
 * @param {*} value - The value.
 * @returns {void}
 */
const define = (target, key, value) => Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });

describe.each(lazyConfigs)("a reload keeps what a stand-in wrote > $name", ({ mode, runtime, isolation }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the fixture with the `data` module left unloaded, so a write through the api queues on it.
	 * @returns {Promise<object>} The api.
	 */
	async function loadUnwarmed() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
		return api;
	}

	/**
	 * Load what a lazy run's tree has not loaded yet, so a read after it reads the module's values.
	 * @returns {Promise<void>}
	 */
	async function loaded() {
		await api.data.ready();
	}

	it("a set after a queued deletion of the member lands", async () => {
		await loadUnwarmed();
		delete api.data.cfg;
		api.data.cfg = 5;
		await loaded();
		expect(api.data.cfg).toBe(5);
	});

	it("a push through a stand-in is kept by a reload of its module's own path", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("data");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push through a stand-in is kept by a reload of another path of its module", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push through a stand-in is kept when the node loaded between the push and the reload", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await loaded();
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push through a stand-in is kept by a second reload", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("other");
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("pushes through a stand-in over two reloads leave no hole", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("other");
		api.data.list.push(4);
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3, 4]);
		expect(api.data.list.length).toBe(4);
	});

	it("a pop through a stand-in is kept by a reload", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("other");
		api.data.list.pop();
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2]);
	});

	it("a set made after a call through the same stand-in lands after the call", async () => {
		await loadUnwarmed();
		api.data.list.pop();
		api.data.list[2] = 9;
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, undefined, 9]);
	});

	it("a deletion made after a call through the same stand-in lands after the call", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		delete api.data.list[2];
		await api.slothlet.api.reload(".");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2]);
	});

	it("a deletion made after a call through a stand-in is kept by a reload of another path, which leaves the node as it is", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		delete api.data.list[2];
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, undefined]);
	});

	it("a definition made after a call through the same stand-in lands after the call", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		define(api.data.list, 2, 9);
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 9]);
	});

	it("a push through a stand-in in a run is kept by a reload, and the instance reads it after", async () => {
		await loadUnwarmed();
		await api.slothlet.context.run({}, async () => {
			api.data.list.push(3);
			await api.slothlet.api.reload("other");
			await loaded();
			expect([...api.data.list]).toEqual([1, 2, 3]);
		});
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push through a stand-in in a run with a tree of its own is kept by a reload", async () => {
		await loadUnwarmed();
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.list.push(3);
			await api.slothlet.api.reload("other");
			await loaded();
			expect([...api.data.list]).toEqual([1, 2, 3]);
		});
		await loaded();
	});

	it("a later change wins over an earlier reload's kept one, with no load between the reloads", async () => {
		await loadUnwarmed();
		api.data.cfg.n = 2;
		await api.slothlet.api.reload("other");
		api.data.cfg.n = 7;
		await api.slothlet.api.reload("other");
		await loaded();
		expect(api.data.cfg.n).toBe(7);
	});

	it("a later deletion wins over an earlier reload's kept one, with no load between the reloads", async () => {
		await loadUnwarmed();
		define(api.data.cfg, "e", 3);
		await api.slothlet.api.reload("other");
		delete api.data.cfg.e;
		await api.slothlet.api.reload("other");
		await loaded();
		expect("e" in api.data.cfg).toBe(false);
	});
});
