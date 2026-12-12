/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-self-mutate.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T03:58:37-08:00 (1796212717)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A front a host keeps reads what its module's own code left at its place, when that code mutates the
 * module's own exported object (#981, the #757 residue).
 * @description
 * A file whose default export is a plain object is fronted by its node as a copy of it, and the module may change its
 * own object in its own code (`state.m = new Map(...)` inside one of its methods) — slothlet sees the change when the
 * node is next read, not when it is made. A front the host keeps over the node's member cached what it stood for by
 * the structure version, which is bumped only when the node is read: calling the module's method reads the node
 * before the method mutates the object, so nothing read it after, and the front answered the member as it was before
 * the call. The front's epoch is bumped when such a call returns, and when an async one settles, so the front
 * answers what the module's call left there.
 *
 * The plain twin is reading the path itself, which answers the member as the module's call left it.
 *
 * Fixture: `api_tests/api_test_run_front_selfmut`, and `api_test_run_write_copies_extra` as the module the run
 * mounts.
 * @module tests/vitests/suites/run/run-host-front-self-mutate
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_front_selfmut/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["full", "partial"].map((isolation) => ({ mode, runtime, isolation })))
);

/**
 * The plain twin: the module's own object, read through the path after each of its calls.
 * @returns {object} What the steps answered.
 */
function twinOf() {
	const state = {
		m: new Map([["orig", 1]]),
		swap() {
			state.m = new Map([["swapped", 1]]);
			return true;
		}
	};
	const read = () => [...state.m.keys()];
	const before = read();
	state.swap();
	return { before, after: read() };
}

describe.each(CONFIGS)(
	"a front over a member of a module's own object, whose code mutates it ($mode, $runtime, $isolation isolation)",
	({ mode, runtime, isolation }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Load the fixture, with its files loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
			opened.push(api);
			return api;
		}

		let mounts = 0;
		/**
		 * Run `fn` after the host mounts a module, so the run has a tree of its own.
		 * @param {object} api - The api.
		 * @param {function(): *} fn - What runs after the mount.
		 * @returns {Promise<*>} What `fn` answered.
		 */
		function inOwnTree(api, fn) {
			return api.slothlet.context.run({}, async () => {
				const id = "extra" + mounts++;
				await api.slothlet.api.add(id, EXTRA, { id });
				return fn();
			});
		}

		it("answers what the module's synchronous call left there", async () => {
			const api = await load();
			const twin = twinOf();
			const kept = await inOwnTree(api, () => {
				const front = api.selfmut.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(twin.before);
			api.selfmut.swap();
			expect([...kept.keys()]).toEqual(twin.after);
			expect([...api.selfmut.m.keys()]).toEqual(twin.after);
		});

		it("answers what the module's asynchronous call left there once it settles", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.selfmut.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["orig"]);
			await api.selfmut.swapAsync();
			expect([...kept.keys()]).toEqual(["swappedAsync"]);
			expect([...api.selfmut.m.keys()]).toEqual(["swappedAsync"]);
		});

		it("a front kept inside the run answers the call's own change too", async () => {
			const api = await load();
			const seen = await inOwnTree(api, () => {
				const front = api.selfmut.m;
				front.has("x");
				api.selfmut.swap();
				return [...front.keys()];
			});
			// The call read the node first, so the front's answer inside the run is its own run's copy of the member as
			// it was read; the instance's node answers the swap.
			expect(seen).toEqual(["orig"]);
			expect([...api.selfmut.m.keys()]).toEqual(["swapped"]);
		});

		// A mutation no call on a node of the module's own path settles — a sibling call through the file's exported
		// object, a timer the file started, a function the file returned — reaches a front that was read before it, as
		// the uncached walk answers it: the front's place is checked against the tree on every access.
		it("answers what a sibling call through an ESM file's exported object left there", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.esm.state.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["orig"]);
			api.esm.swap();
			expect([...kept.keys()]).toEqual(["swapped"]);
			expect([...api.esm.state.m.keys()]).toEqual(["swapped"]);
		});

		it("answers what a timer in an ESM file left in its exported object once it ran", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.esm.state.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["orig"]);
			api.esm.swapAsyncLater();
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect([...kept.keys()]).toEqual(["later"]);
			expect([...api.esm.state.m.keys()]).toEqual(["later"]);
		});

		it("answers what a timer in the module's own object left there once it ran", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.sm.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["orig"]);
			api.sm.later(5);
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect([...kept.keys()]).toEqual(["timer"]);
			expect([...api.sm.m.keys()]).toEqual(["timer"]);
		});

		it("answers what a function the module returned left in its own object when the host calls it", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.sm.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["orig"]);
			const made = api.sm.maker();
			made();
			expect([...kept.keys()]).toEqual(["made"]);
			expect([...api.sm.m.keys()]).toEqual(["made"]);
		});

		// A member set to null is a real value, not one the check could not read: the front answers it gone, as a
		// fresh read of the path does, and answers the member set back as the new one.
		it("answers a member the module's own object set to null as the path reads it", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.esm2.state.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["orig"]);
			api.esm2.laterNull();
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect(kept.size).toBe(0);
			expect(api.esm2.state.m).toBe(null);
			api.esm2.laterBack();
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect([...kept.keys()]).toEqual(["back"]);
			expect([...api.esm2.state.m.keys()]).toEqual(["back"]);
		});

		// A path whose intermediate member was set to null is gone: the front answers nothing there, as a fresh read
		// of the path does.
		it("answers a path whose intermediate member was set to null as gone", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.esm2.state.inner.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["in"]);
			api.esm2.laterInnerNull();
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect(kept.size).toBe(0);
			expect(api.esm2.state.inner?.m).toBe(undefined);
		});

		// The module's own `Proxy` on the path is one the check cannot resolve: the front is re-resolved in full on
		// every access, so it answers what the Proxy holds now, and keeps answering it.
		it("answers a member behind the module's own Proxy as the Proxy holds it now", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.px.state.m;
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["orig"]);
			api.px.later();
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect([...kept.keys()]).toEqual(["px"]);
			expect([...api.px.state.m.keys()]).toEqual(["px"]);
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect([...kept.keys()]).toEqual(["px"]);
			expect([...api.px.state.m.keys()]).toEqual(["px"]);
		});

		// The module's own array on the path: the front reads the member off the array, not off the node's wrapper, so
		// it answers what the array holds at the index now, and keeps answering it.
		it("answers a member of the module's own array as the array holds it now", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.lst.list[0];
				front.has("x");
				return front;
			});
			expect([...kept.keys()]).toEqual(["l0"]);
			api.lst.later();
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect([...kept.keys()]).toEqual(["l1"]);
			expect([...api.lst.list[0].keys()]).toEqual(["l1"]);
			await new Promise((resolve) => setTimeout(resolve, 40));
			expect([...kept.keys()]).toEqual(["l1"]);
			expect([...api.lst.list[0].keys()]).toEqual(["l1"]);
		});
	}
);
