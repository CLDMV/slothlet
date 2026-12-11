/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-unloaded-folder-details.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T00:00:00-08:00 (1796889600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The listing details an unloaded lazy folder still got wrong beside the eager one (#1260).
 *
 * @description
 * A `prototype` written or defined on the folder before it loads lists after the folder's members, as
 * eager lists it — not first among the function's own, which the folder only stands in as. A member a
 * queued removal took off is not listed and not described, the folder's own `length` and `name`
 * included, and a `then` the reader wrote onto the node reads as they wrote it. A write or a removal
 * made through one stand-in for a member answers through a fresh one, and a member defined twice
 * lists where the writes put it. Each row is the eager listing for the same steps, compared unsorted
 * where the order is the point.
 * @module tests/vitests/suites/lazy/lazy-unloaded-folder-details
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
 * Builds an api, runs the steps on it, and answers what a reader of the node sees.
 * @param {object} options - The build and the steps.
 * @param {string} options.mode - The mode to build in.
 * @param {string} options.runtime - The runtime to build with.
 * @param {(api: object) => void|Promise<void>} steps - The writes, definitions and removals to make.
 * @param {(api: object) => object} read - What to read off the api after the steps.
 * @returns {Promise<object>} What the read answered.
 */
async function readAfter({ mode, runtime, steps, read }) {
	api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
	await steps(api);
	const answer = await read(api);
	await api.shutdown();
	api = null;
	return answer;
}

describe.each(matrix)("the unloaded folder's listing details match eager ($mode, $runtime)", ({ mode, runtime }) => {
	it("a prototype written before the load lists after the folder's members, as eager lists it", async () => {
		const steps = (fresh) => {
			fresh.ns.prototype = 5;
		};
		const read = (fresh) => ({ keys: Object.keys(fresh.ns), value: fresh.ns.prototype });
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer.keys[lazyAnswer.keys.length - 1]).toBe("prototype");
		expect(lazyAnswer.keys).toEqual(eagerAnswer.keys);
	});

	it("a prototype defined before the load lists after the folder's members too", async () => {
		const steps = (fresh) => {
			Object.defineProperty(fresh.ns, "prototype", { value: 5 });
		};
		const read = (fresh) => ({ ownKeys: Reflect.ownKeys(fresh.ns).map(String) });
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer.ownKeys[lazyAnswer.ownKeys.length - 1]).toBe("prototype");
		expect(lazyAnswer.ownKeys).toEqual(eagerAnswer.ownKeys);
	});

	it("a length a queued removal came before a definition of lists last, as eager lists it", async () => {
		const steps = (fresh) => {
			delete fresh.ns.length;
			Object.defineProperty(fresh.ns, "length", { value: 5, enumerable: false });
		};
		const read = (fresh) => ({ ownKeys: Reflect.ownKeys(fresh.ns).map(String), value: fresh.ns.length });
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer.ownKeys[lazyAnswer.ownKeys.length - 1]).toBe("length");
		expect(lazyAnswer.ownKeys).toEqual(eagerAnswer.ownKeys);
	});

	it("a member a queued removal took off is not listed, the folder's own length and name included", async () => {
		const steps = (fresh) => {
			delete fresh.ns.name;
			delete fresh.ns.length;
		};
		const read = (fresh) => ({
			ownKeys: Reflect.ownKeys(fresh.ns).map(String),
			nameIn: "name" in fresh.ns,
			lengthIn: "length" in fresh.ns
		});
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer.ownKeys).toEqual(eagerAnswer.ownKeys);
		expect(lazyAnswer.ownKeys).not.toContain("name");
		expect(lazyAnswer.ownKeys).not.toContain("length");
		expect(lazyAnswer.nameIn).toBe(false);
		expect(lazyAnswer.lengthIn).toBe(false);
	});

	it("a member a queued removal took off is not described", async () => {
		const steps = (fresh) => {
			delete fresh.ns.name;
		};
		const read = (fresh) => ({ described: Object.getOwnPropertyDescriptor(fresh.ns, "name") ?? null });
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer.described).toEqual(eagerAnswer.described);
		expect(lazyAnswer.described).toBeNull();
	});

	it("a then the reader wrote onto the node reads as they wrote it", async () => {
		const steps = (fresh) => {
			fresh.ns.then = 5;
		};
		const read = (fresh) => ({ then: fresh.ns.then });
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer.then).toBe(5);
		expect(lazyAnswer.then).toBe(eagerAnswer.then);
	});

	it("a write or a removal through one stand-in answers through a fresh one", async () => {
		const steps = (fresh) => {
			const standIn = fresh.ns.inner;
			standIn.alpha = 5;
			delete standIn.zeta;
		};
		const read = (fresh) => ({ alpha: fresh.ns.inner.alpha, zeta: fresh.ns.inner.zeta });
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer.alpha).toBe(5);
		expect(lazyAnswer.alpha).toBe(eagerAnswer.alpha);
		expect(lazyAnswer.zeta).toBe(eagerAnswer.zeta);
	});

	it("a member defined twice lists where the writes put it, as eager lists it", async () => {
		const steps = (fresh) => {
			const node = fresh.ns;
			Object.defineProperty(node, "n", { value: 0, enumerable: true });
			Object.defineProperty(node, "n", { value: node.n });
		};
		const read = (fresh) => ({
			keys: Object.keys(fresh.ns),
			forIn: (() => {
				const list = [];
				for (const key in fresh.ns) list.push(key);
				return list;
			})(),
			n: fresh.ns.n
		});
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer.keys[lazyAnswer.keys.length - 1]).toBe("n");
		expect(lazyAnswer.keys).toEqual(eagerAnswer.keys);
		expect(lazyAnswer.forIn).toEqual(eagerAnswer.forIn);
		expect(lazyAnswer.n).toBe(eagerAnswer.n);
	});
});
