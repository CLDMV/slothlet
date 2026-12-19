/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-cross-instance.test.vitest.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T18:18:12-08:00 (1796177892)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A front of one instance stored by a host write of another (#981).
 * @description
 * Instances A and B each run with a tree of their own. A front read through A's `api` in A's run stands for A's
 * instance object at its path — outside A's run too. When B's host stores that front (a `Map.set` argument, a
 * property assigned at another path), the write must reach B's instance as the same write with a plain value would:
 * B's instance stores what the front stands for, A's instance object. It must never be dropped, which it was: the
 * write landed in B's run alone. A front whose object A no longer holds stands for none of A's, so B stores the
 * front itself, like any foreign object. A front of the instance's own, kept from an earlier run, keeps storing the
 * instance's object.
 *
 * Every case is compared with the same steps on plain values across two holders, eager and lazy, async and live,
 * full and partial isolation.
 *
 * Fixture: `api_tests/api_test_run_host_front_values`, and `api_test_run_write_copies_extra` as the module the runs
 * mount.
 * @module tests/vitests/suites/run/run-host-front-cross-instance
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_host_front_values/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["full", "partial"].map((isolation) => ({ mode, runtime, isolation })))
);

/**
 * The plain twin's holders, with B's steps made on B's holder and A's front read from A's.
 * @returns {{a: object, b: object}} The holders.
 */
function makeTwins() {
	return {
		a: { map: new Map([["a", 1]]), set: new Set(["s"]) },
		b: { map: new Map([["a", 1]]), set: new Set(["s"]) }
	};
}

describe.each(CONFIGS)(
	"a front of another instance stored by a host write ($mode, $runtime, $isolation isolation)",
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
			await api.data.mapKeys();
			await api.writer.keys();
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

		it("a front of instance A stored by B's host write reaches B's instance", async () => {
			const a = await load();
			const b = await load();
			const frontA = await inOwnTree(a, () => a.data.set);
			const inside = await inOwnTree(b, () => {
				b.data.map.set("fromA", frontA);
				b.data.other = frontA;
				return { has: b.data.map.has("fromA"), other: "other" in b.data };
			});
			const twin = makeTwins();
			twin.b.map.set("fromA", twin.a.set);
			twin.b.other = twin.a.set;
			const twinInside = { has: twin.b.map.has("fromA"), other: "other" in twin.b };
			expect(inside).toEqual(twinInside);
			// After the runs, B's instance holds what the front stands for: A's instance object at its path.
			expect(b.data.map.has("fromA")).toBe(twin.b.map.has("fromA"));
			expect(b.data.map.get("fromA")).toBe(a.data.set);
			expect(b.data.other).toBe(a.data.set);
			// The instance's own Set is untouched, as the twin's is.
			expect([...a.data.set]).toEqual([...twin.a.set]);
		});

		it("a front of instance A whose object A no longer holds is stored as itself", async () => {
			const a = await load();
			const b = await load();
			// A `Map` only A's run holds: the front stands for none of A's instance objects.
			const frontA = await inOwnTree(a, async () => {
				await a.writer.writeFresh("m");
				return a.data.fresh;
			});
			const inside = await inOwnTree(b, () => {
				b.data.map.set("fromA", frontA);
				return { has: b.data.map.has("fromA") };
			});
			expect(inside).toEqual({ has: true });
			// The write is never dropped: B's instance holds the front, like any foreign object.
			expect(b.data.map.has("fromA")).toBe(true);
			expect(b.data.map.get("fromA")).toBe(frontA);
		});

		it("a front of the instance's own, kept from an earlier run, stores the instance's object", async () => {
			const a = await load();
			const kept = await inOwnTree(a, () => a.data.set);
			const inside = await inOwnTree(a, () => {
				a.data.map.set("k", kept);
				a.data.other2 = kept;
				return { has: a.data.map.has("k"), other: "other2" in a.data };
			});
			const twin = makeTwins();
			twin.a.map.set("k", twin.a.set);
			twin.a.other2 = twin.a.set;
			expect(inside).toEqual({ has: twin.a.map.has("k"), other: "other2" in twin.a });
			expect(a.data.map.get("k")).toBe(a.data.set);
			expect(a.data.other2).toBe(a.data.set);
		});
	}
);
