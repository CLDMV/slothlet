/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-write-order-after-load.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T19:30:32-08:00 (1797046232)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The loaded folder lists the writes made before it where plain JS puts them (#1257).
 *
 * @description
 * A write onto an unloaded lazy folder lands on the wrapper at once, ahead of every member the load
 * brings, so the loaded listing put it first. Plain JS puts a write over a member at the member's own
 * place, and after every member once a deletion came before the write; the load re-places the writes
 * made before it to match, so the loaded listing is the eager listing for the same steps — compared
 * unsorted, where the order is the point. A member the folder does not export lists after the
 * folder's members, as #1249 leaves it before the load, a write through a stand-in held before the
 * load lists as one through the node, a nested folder re-places its own writes when it loads, and a
 * reload keeps a write made after a load where it stands.
 * @module tests/vitests/suites/lazy/lazy-write-order-after-load
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_lazy_folder_order");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * Builds an api, runs the steps on it, and answers the loaded listing of a node's path.
 * @param {object} options - The build and the steps.
 * @param {string} options.mode - The mode to build in.
 * @param {string} options.runtime - The runtime to build with.
 * @param {(api: object) => void|Promise<void>} steps - The writes and removals to make, before the
 *   load where the caller makes them.
 * @param {string} path - The dotted path whose loaded listing is answered.
 * @param {boolean} [load] - Whether to await the node before listing.
 * @returns {Promise<string[]>} The listing.
 */
async function listingAfter({ mode, runtime, steps, path, load = true }) {
	api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
	await steps(api);
	let node = api;
	for (const key of path.split(".")) node = node[key];
	if (load) await node;
	const keys = Object.keys(node);
	await api.shutdown();
	api = null;
	return keys;
}

describe.each(matrix)("the loaded folder lists pre-load writes where plain JS puts them ($mode, $runtime)", ({ mode, runtime }) => {
	it("a member deleted and written again lists after the folder's members, as eager lists it", async () => {
		const steps = (fresh) => {
			delete fresh.ns.alpha;
			fresh.ns.alpha = 5;
		};
		const lazyKeys = await listingAfter({ mode, runtime, steps, path: "ns" });
		const eagerKeys = await listingAfter({ mode: "eager", runtime, steps, path: "ns" });
		expect(lazyKeys).toEqual(eagerKeys);
		expect(lazyKeys[lazyKeys.length - 1]).toBe("alpha");
	});

	it("a write without a deletion keeps the member's own place, as eager lists it", async () => {
		const steps = (fresh) => {
			fresh.ns.alpha = 7;
		};
		const lazyKeys = await listingAfter({ mode, runtime, steps, path: "ns" });
		const eagerKeys = await listingAfter({ mode: "eager", runtime, steps, path: "ns" });
		expect(lazyKeys).toEqual(eagerKeys);
		expect(lazyKeys.indexOf("alpha")).toBe(eagerKeys.indexOf("alpha"));
	});

	it("a member the folder does not export lists after the folder's members", async () => {
		const steps = (fresh) => {
			fresh.ns.bravo = 5;
		};
		const lazyKeys = await listingAfter({ mode, runtime, steps, path: "ns" });
		const eagerKeys = await listingAfter({ mode: "eager", runtime, steps, path: "ns" });
		expect(lazyKeys).toEqual(eagerKeys);
		expect(lazyKeys[lazyKeys.length - 1]).toBe("bravo");
	});

	it("a write through a stand-in held before the load lists as one through the node", async () => {
		let held;
		const steps = (fresh) => {
			held = fresh.ns;
			delete held.alpha;
			held.alpha = 5;
		};
		const lazyKeys = await listingAfter({ mode, runtime, steps, path: "ns" });
		const eagerKeys = await listingAfter({ mode: "eager", runtime, steps, path: "ns" });
		expect(lazyKeys).toEqual(eagerKeys);
	});

	it("a nested folder re-places its own writes when it loads", async () => {
		const steps = (fresh) => {
			delete fresh.ns.sub.a;
			fresh.ns.sub.a = 3;
		};
		const lazyKeys = await listingAfter({ mode, runtime, steps, path: "ns.sub" });
		const eagerKeys = await listingAfter({ mode: "eager", runtime, steps, path: "ns.sub" });
		expect(lazyKeys).toEqual(eagerKeys);
	});

	it("a new member written, then a member deleted and written again, lists both last in the order made, as eager lists it", async () => {
		const steps = (fresh) => {
			fresh.ns.bravo = 1;
			delete fresh.ns.alpha;
			fresh.ns.alpha = 5;
		};
		const lazyKeys = await listingAfter({ mode, runtime, steps, path: "ns" });
		const eagerKeys = await listingAfter({ mode: "eager", runtime, steps, path: "ns" });
		expect(lazyKeys).toEqual(eagerKeys);
		// Plain JS: `bravo` is added last, then `alpha` is removed and added again after it.
		expect(lazyKeys.slice(-2)).toEqual(["bravo", "alpha"]);
	});

	it("a write made after the load keeps its place, and a reload keeps it there", async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
		await api.ns;
		api.ns.alpha = 9;
		const before = Object.keys(api.ns);
		await api.slothlet.api.reload();
		const after = Object.keys(api.ns);
		expect(after).toEqual(before);
		expect(api.ns.alpha).toBe(9);
		await api.shutdown();
		api = null;
	});

	/**
	 * Builds an api, runs the steps on it, loads the node, reloads, and answers the node's listing after the
	 * reload, as eager keeps the writes where they stood (#707).
	 * @param {object} options - The build and the steps.
	 * @param {string} options.mode - The mode to build in.
	 * @param {(api: object) => void|Promise<void>} options.steps - The writes and removals to make.
	 * @param {string} options.path - The dotted path whose listing is answered.
	 * @returns {Promise<string[]>} The listing after the reload.
	 */
	async function listingAfterReload({ mode: buildMode, steps, path }) {
		api = await slothlet({ base: FIXTURE, mode: buildMode, runtime, silent: true });
		await steps(api);
		const nodeAt = async () => {
			let node = api;
			for (const key of path.split(".")) {
				node = node[key];
				await node;
			}
			return node;
		};
		await nodeAt();
		await api.slothlet.api.reload();
		const keys = Object.keys(await nodeAt());
		await api.shutdown();
		api = null;
		return keys;
	}

	it("a member deleted and written again before the load keeps its place across a reload", async () => {
		const steps = (fresh) => {
			delete fresh.ns.alpha;
			fresh.ns.alpha = 5;
		};
		const lazyKeys = await listingAfterReload({ mode, steps, path: "ns" });
		const eagerKeys = await listingAfterReload({ mode: "eager", steps, path: "ns" });
		expect(lazyKeys).toEqual(eagerKeys);
		expect(lazyKeys[lazyKeys.length - 1]).toBe("alpha");
	});

	it("a member deleted and written again after the load keeps its place across a reload", async () => {
		const steps = async (fresh) => {
			await fresh.ns;
			delete fresh.ns.alpha;
			fresh.ns.alpha = 5;
			fresh.ns.bravo = 1;
		};
		const lazyKeys = await listingAfterReload({ mode, steps, path: "ns" });
		const eagerKeys = await listingAfterReload({ mode: "eager", steps, path: "ns" });
		expect(lazyKeys).toEqual(eagerKeys);
		expect(lazyKeys.slice(-2)).toEqual(["alpha", "bravo"]);
	});

	it("a new member written, then a member deleted and written again, after the load keep their order across a reload", async () => {
		const steps = async (fresh) => {
			await fresh.ns;
			fresh.ns.bravo = 1;
			delete fresh.ns.alpha;
			fresh.ns.alpha = 5;
		};
		const lazyKeys = await listingAfterReload({ mode, steps, path: "ns" });
		const eagerKeys = await listingAfterReload({ mode: "eager", steps, path: "ns" });
		expect(lazyKeys).toEqual(eagerKeys);
		// Plain JS: `bravo` is added last, then `alpha` is removed and added again after it.
		expect(lazyKeys.slice(-2)).toEqual(["bravo", "alpha"]);
	});

	it("a nested folder's writes keep their place across a reload", async () => {
		const steps = (fresh) => {
			delete fresh.ns.sub.a;
			fresh.ns.sub.a = 3;
		};
		const lazyKeys = await listingAfterReload({ mode, steps, path: "ns.sub" });
		const eagerKeys = await listingAfterReload({ mode: "eager", steps, path: "ns.sub" });
		expect(lazyKeys).toEqual(eagerKeys);
		expect(lazyKeys[lazyKeys.length - 1]).toBe("a");
	});
});
