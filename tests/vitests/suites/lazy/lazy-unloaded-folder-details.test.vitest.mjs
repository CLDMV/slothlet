/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-unloaded-folder-details.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:16:52-08:00 (1797052612)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The listing details an unloaded lazy folder still got wrong beside the eager one (#1260).
 *
 * @description
 * A `then` the reader wrote that is no function reads as written, not as the node's load. A `length` or
 * `name` the reader deleted is neither listed nor described, the ones the folder only stands in with
 * included. A `prototype` written or defined lists after the folder's members. Each row's expected answer
 * is eager's for the same steps, or the plain-JS one, read before the folder loads.
 * @module tests/vitests/suites/lazy/lazy-unloaded-folder-details
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_lazy_folder_order");
const SELF_FILE_FIXTURE = resolve("api_tests/api_test_lazy_folder_self_file");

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
 * @param {string} [options.base] - The fixture to build.
 * @param {(api: object) => void|Promise<void>} steps - The writes, definitions and removals to make.
 * @param {(api: object) => object} read - What to read off the api after the steps.
 * @returns {Promise<object>} What the read answered.
 */
async function readAfter({ mode, runtime, base = FIXTURE, steps, read }) {
	api = await slothlet({ base, mode, runtime, silent: true });
	await steps(api);
	const answer = await read(api);
	await api.shutdown();
	api = null;
	return answer;
}

/** What {@link nameAndLength} answers for a node that holds neither. */
const GONE = { name: null, length: null, own: [], listed: [] };

/**
 * What a node answers about its `name` and `length`.
 * @param {object} node - The node.
 * @returns {object} Each one's description, and which are its own and which it lists.
 */
function nameAndLength(node) {
	return {
		name: Object.getOwnPropertyDescriptor(node, "name") ?? null,
		length: Object.getOwnPropertyDescriptor(node, "length") ?? null,
		own: ["name", "length"].filter((key) => Object.hasOwn(node, key)),
		listed: Reflect.ownKeys(node).filter((key) => key === "name" || key === "length")
	};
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

	it("a name or length the folder only stands in with is gone once deleted, listed and described", async () => {
		// `ns.inner` scans a `name` but no `length`, and loads as the namespace of its files.
		for (const parentLoaded of [false, true]) {
			const steps = async (fresh) => {
				if (parentLoaded) await fresh.ns;
				delete fresh.ns.inner.name;
				delete fresh.ns.inner.length;
			};
			const read = (fresh) => nameAndLength(fresh.ns.inner);
			const lazyAnswer = await readAfter({ mode, runtime, steps, read });
			const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
			expect(lazyAnswer).toEqual(eagerAnswer);
			expect(lazyAnswer).toEqual(GONE);
		}
	});

	// A node that lists as a function until it loads: the plain-JS answer for a function whose own were deleted.
	it.runIf(mode === "lazy").each([
		["a file", FIXTURE, "ad", false],
		["a folder with a self-named file", SELF_FILE_FIXTURE, "w", false],
		["a loaded folder's own subfolder", SELF_FILE_FIXTURE, "w", true]
	])("a name or length deleted from %s still to load is gone, listed and described", async (___name, base, key, parentLoaded) => {
		const steps = async (fresh) => {
			if (parentLoaded) await fresh.ns;
			delete fresh.ns[key].name;
			delete fresh.ns[key].length;
			expect(fresh.slothlet.node(fresh.ns[key]).materialized).toBe(false);
		};
		expect(await readAfter({ mode, runtime, base, steps, read: (fresh) => nameAndLength(fresh.ns[key]) })).toEqual(GONE);
	});

	it.each([
		["the node", (fresh) => fresh.ns],
		["a stand-in", (fresh) => fresh.ns.inner]
	])("a then written onto %s that is no function reads as written, before the load and after", async (___name, nodeOf) => {
		for (const value of [5, null, undefined, "x"]) {
			const steps = (fresh) => {
				nodeOf(fresh).then = value;
			};
			const read = async (fresh) => {
				const before = nodeOf(fresh).then;
				await nodeOf(fresh).zeta();
				return { before, after: nodeOf(fresh).then };
			};
			const lazyAnswer = await readAfter({ mode, runtime, steps, read });
			const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
			expect(lazyAnswer).toEqual(eagerAnswer);
			expect(lazyAnswer).toEqual({ before: value, after: value });
		}
	});

	it.each([
		["the node", (fresh) => fresh.ns],
		["a stand-in", (fresh) => fresh.ns.inner]
	])("a then holding data on %s reads as the data, and an await answers the node", async (___name, nodeOf) => {
		const steps = (fresh) => {
			nodeOf(fresh).then = { kind: "schema" };
		};
		const read = async (fresh) => {
			const held = nodeOf(fresh).then;
			const awaited = await nodeOf(fresh);
			return { type: typeof held, kind: held.kind, called: await awaited.zeta() };
		};
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer).toEqual(eagerAnswer);
		expect(lazyAnswer).toEqual({ type: "object", kind: "schema", called: 1 });
	});

	it.each([
		["the node", (fresh) => fresh.ns],
		["a stand-in", (fresh) => fresh.ns.inner]
	])("a then written onto %s and deleted again leaves an await loading the node", async (___name, nodeOf) => {
		const steps = (fresh) => {
			nodeOf(fresh).then = 5;
			delete nodeOf(fresh).then;
		};
		const read = async (fresh) => {
			const stale = nodeOf(fresh).then === 5;
			const awaited = await nodeOf(fresh);
			return { stale, listed: Reflect.ownKeys(awaited).includes("then"), after: awaited.then };
		};
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer).toEqual(eagerAnswer);
		expect(lazyAnswer).toEqual({ stale: false, listed: false, after: undefined });
	});

	it("a member defined fixed before the load is kept by it after a refused removal", async () => {
		const steps = async (fresh) => {
			Object.defineProperty(fresh.ns, "n", { value: 3, enumerable: true });
			expect(() => {
				delete fresh.ns.n;
			}).toThrow(TypeError);
			// The load may report the refused removal; the member it leaves is what counts here.
			await Promise.resolve(fresh.ns.zeta()).catch(() => {});
		};
		const read = (fresh) => ({ value: fresh.ns.n, has: "n" in fresh.ns, listed: Object.keys(fresh.ns).includes("n") });
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer).toEqual(eagerAnswer);
		expect(lazyAnswer).toEqual({ value: 3, has: true, listed: true });
	});

	it("a member hidden before the load through a stand-in still reads as the member", async () => {
		const steps = (fresh) => {
			Object.defineProperty(fresh.ns.inner, "alpha", { enumerable: false });
		};
		const read = async (fresh) => ({ type: typeof fresh.ns.inner.alpha, called: await fresh.ns.inner.alpha() });
		const lazyAnswer = await readAfter({ mode, runtime, steps, read });
		const eagerAnswer = await readAfter({ mode: "eager", runtime, steps, read });
		expect(lazyAnswer).toEqual(eagerAnswer);
		expect(lazyAnswer).toEqual({ type: "function", called: 1 });
	});
});
