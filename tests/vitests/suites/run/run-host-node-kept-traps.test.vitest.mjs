/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-node-kept-traps.test.vitest.mjs
 *	@Date: 2026-12-03T00:00:00-08:00 (1796284800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T02:31:14-08:00 (1798021874)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a node the host keeps past its run answers once the copy is torn (#1141).
 * @description
 * A node read inside a run that has its own tree (`api.data.list`) and kept after the run ends stands for the
 * instance's object at its path for every trap: `get` and `has` answer it already, and `getOwnPropertyDescriptor` and
 * `ownKeys` answer it too, a closed node following the object's later changes as far as the proxy invariants allow — the
 * keys it held when it closed, their descriptors as the object holds them now. The plain-JS answer for the node is what
 * the instance's node at its path answers, and the closed one is held to what it can still take.
 *
 * The run gets its tree of its own with an `api.slothlet.api.add()` of a small folder. Eager and lazy, async and
 * live, under full isolation.
 *
 * Fixture: `api_tests/api_test_run_kept_traps` (`data.list` is the node kept).
 * @module tests/vitests/suites/run/run-host-node-kept-traps
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_kept_traps/api");
const EXTRA = path.resolve("api_tests/api_test_run_kept_traps/extra");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a node the host keeps past its run ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation: "full" } });
		opened.push(api);
		await api.data.list[0];
		return api;
	}

	/**
	 * Read `api.data.list` in a run that has a tree of its own, close it when the scenario says, and end the run, so the
	 * node is kept past its torn copy.
	 * @param {object} api - The api.
	 * @param {boolean} closed - Whether the node is closed in the run.
	 * @returns {Promise<object>} The kept node.
	 */
	async function keep(api, closed) {
		let kept;
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.api.add("extra", EXTRA);
			kept = api.data.list;
			if (closed) Object.preventExtensions(kept);
		});
		await new Promise((resolve) => setTimeout(resolve, 30));
		return kept;
	}

	it("a closed node answers descriptors from the instance's object, as far as the invariants allow", async () => {
		const api = await load();
		const kept = await keep(api, true);
		expect(Object.isExtensible(kept)).toBe(false);
		// The instance's array since the run: the first element written.
		api.data.list[0] = 42;
		expect(kept[0]).toBe(42);
		expect("0" in kept).toBe(true);
		expect("2" in kept).toBe(false);
		// The descriptor of a member the closed node holds answers what the object holds now.
		expect(Object.getOwnPropertyDescriptor(kept, "0")?.value).toBe(42);
		expect(Object.getOwnPropertyDescriptor(kept, "1")?.value).toBe(2);
		// An array's `length` is not pinned: it answers the object's.
		expect(Object.getOwnPropertyDescriptor(kept, "length")?.value).toBe(2);
		expect(kept.length).toBe(2);
		// The keys are the closed node's own, as far as the invariants hold them to what it held when it closed, with
		// the members the object holds now among them.
		expect(Reflect.ownKeys(kept).map(String)).toEqual(Reflect.ownKeys(api.data.list).map(String));
	});

	it("a closed node answers descriptors from the instance's object while another run is open", async () => {
		const api = await load();
		const kept = await keep(api, true);
		// The instance's array since the run: the first element written, the array cut to it.
		api.data.list[0] = 42;
		api.data.list.length = 1;
		// A second run, with a tree of its own, open while the host reads the node it kept.
		let ready;
		let release;
		const hold = new Promise((resolve) => {
			release = resolve;
		});
		const running = new Promise((resolve) => {
			ready = resolve;
		});
		const second = api.slothlet.context.run({}, async () => {
			await api.slothlet.api.add("extra", EXTRA);
			ready();
			await hold;
		});
		await running;
		expect(Object.isExtensible(kept)).toBe(false);
		// The descriptors and the keys answer the instance's object, the run beside it notwithstanding.
		expect(Object.getOwnPropertyDescriptor(kept, "0")?.value).toBe(42);
		expect(Object.getOwnPropertyDescriptor(kept, "length")?.value).toBe(1);
		expect(Reflect.ownKeys(kept).map(String)).toEqual(Reflect.ownKeys(api.data.list).map(String));
		expect(kept[0]).toBe(42);
		expect(kept[1]).toBe(undefined);
		expect("1" in kept).toBe(false);
		release();
		await second;
	});

	it("an open node answers descriptors and keys from the instance's object", async () => {
		const api = await load();
		const kept = await keep(api, false);
		// The instance's array since the run: a member added.
		api.data.list.push(3);
		expect(Object.isExtensible(kept)).toBe(true);
		expect(kept.length).toBe(3);
		expect(kept[2]).toBe(3);
		expect("2" in kept).toBe(true);
		// `length` is answered from the object, as reading it is.
		expect(Object.getOwnPropertyDescriptor(kept, "length")?.value).toBe(3);
		expect(Object.getOwnPropertyDescriptor(kept, "2")?.value).toBe(3);
		expect(Object.getOwnPropertyDescriptor(kept, "1")?.value).toBe(2);
		expect(Reflect.ownKeys(kept).map(String)).toEqual(Reflect.ownKeys(api.data.list).map(String));
	});
});
