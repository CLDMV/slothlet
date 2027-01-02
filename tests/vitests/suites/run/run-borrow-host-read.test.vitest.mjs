/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-borrow-host-read.test.vitest.mjs
 *	@Date: 2026-12-30T11:20:00-08:00 (1798658400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:10-08:00 (1798825630)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host reads a key a run borrows through the node, not through what stands for it (#936).
 *
 * @description
 * With the tree-borrow switch on and the run's tree holding the instance's node at a borrowed top-level key, the
 * host reads the borrowed data through `api` with the permission system on. The read of the borrowed key is decided
 * through its holder node, as any read of a member is: the gate decides it, and the read answers what the data
 * holds. Before the holder walk is borrow-aware, the walk hands the gate's check a holder that is not a node (the
 * lender's plain value, which no tree of the run's holds a wrapper for), and every gated host read of the built-in
 * members of the borrowed key throws `TypeError: Cannot read properties of undefined (reading 'handlers')` — the
 * view's read and the module's own read answer as they always have.
 *
 * The module's own push to its array through the module's own reference stays visible in the borrowing run and to
 * the host, in eager mode: nothing the module does is lost behind the borrow. In lazy mode the read still settles
 * with the snapshot's version of the borrowed data (what the run's handout held when the value was first seen), not
 * the lender's live one — the second borrowed-key stage bug of #936, which this suite does not yet cover.
 *
 * Fixture: `api_tests/api_test_936_borrow_host`, whose data module holds a `Map`, an array, and the module's own
 * reference to both. Eager and lazy, under the async and live runtimes, always with a `permissions` option passed
 * (`{}`, the default policy) — the holder check only runs when read gating is on. The push row runs in eager mode,
 * where the settled read answers the live array.
 * @module tests/vitests/suites/run/run-borrow-host-read
 */

import path from "node:path";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { borrowKeys, setTreeBorrow } from "#helpers/tree-borrow";

const FIXTURE = path.resolve("api_tests", "api_test_936_borrow_host");
const BASE = path.join(FIXTURE, "api");
const EXTRA = path.join(FIXTURE, "extra");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

/**
 * A fresh instance with the permission system on (the default policy, no rules).
 * @param {{mode: string, runtime: string}} cfg - The instance's mode and runtime.
 * @returns {Promise<object>} The api.
 */
function fresh(cfg) {
	return slothlet({ base: BASE, mode: cfg.mode, runtime: cfg.runtime, silent: true, permissions: {} });
}

/**
 * What one read answered, as its value or the error's name and message head.
 * @param {function(): Promise<*>} read - The read.
 * @returns {Promise<string>} What it answered.
 */
async function answered(read) {
	try {
		return String(await read());
	} catch (error) {
		return `THROW:${error?.name}:${String(error?.message).slice(0, 60)}`;
	}
}

/**
 * The Map's members as one reader sees them: each read its own outcome.
 * @param {function(): Promise<object>} getMap - The reader's read of the Map.
 * @returns {Promise<{getA: string, hasB: string, size: string}>} What each read answered.
 */
async function mapReads(getMap) {
	return {
		getA: await answered(() => getMap().then((map) => map.get("a"))),
		hasB: await answered(() => getMap().then((map) => String(map.has("b")))),
		size: await answered(() => getMap().then((map) => String(map.size)))
	};
}

describe.each(CONFIGS)("a host read of a borrowed key's members is decided through its holder node (#936) — $mode/$runtime", (cfg) => {
	it("the host reads the borrowed Map as the Map does, with a permissions option passed", async () => {
		const before = setTreeBorrow(true);
		const api = await fresh(cfg);
		try {
			const out = await api.slothlet.context.run.self({}, async (view) => {
				await api.slothlet.api.add("extra", EXTRA);
				borrowKeys(view, ["data"]);
				return {
					host: await mapReads(() => Promise.resolve(api.data).then((data) => data.map)),
					view: await mapReads(() => Promise.resolve(view.data).then((data) => data.map)),
					moduleOwn: await mapReads(() => Promise.resolve(api.data.ownMap()))
				};
			});
			expect(out.host).toEqual({ getA: "1", hasB: "true", size: "2" });
			expect(out.view).toEqual({ getA: "1", hasB: "true", size: "2" });
			expect(out.moduleOwn).toEqual({ getA: "1", hasB: "true", size: "2" });
		} finally {
			await api.slothlet.shutdown();
			setTreeBorrow(before);
		}
	});
});

/**
 * The eager configurations, where a settled read answers the live array.
 * @type {Array<{mode: string, runtime: string}>}
 */
const EAGER_CONFIGS = CONFIGS.filter((cfg) => cfg.mode === "eager");

describe.each(EAGER_CONFIGS)("a module's own change to a borrowed key's data stays visible — $mode/$runtime (#936)", (cfg) => {
	it("a push the module makes to its own array stays visible in the run and to the host", async () => {
		const before = setTreeBorrow(true);
		const api = await fresh(cfg);
		try {
			const out = await api.slothlet.context.run.self({}, async (view) => {
				await api.slothlet.api.add("extra", EXTRA);
				borrowKeys(view, ["data"]);
				const pushed = await api.data.pushOne(99);
				const listAs = async (get) => {
					const list = await get();
					return { length: list.length, last: list[list.length - 1] };
				};
				return {
					pushed,
					inRun: await listAs(() => view.data.list),
					host: await listAs(() => api.data.list),
					moduleLength: await answered(() => api.data.ownListLength())
				};
			});
			expect(out.pushed).toBe(4);
			expect(out.inRun).toEqual({ length: 4, last: 99 });
			expect(out.host).toEqual({ length: 4, last: 99 });
			expect(out.moduleLength).toBe("4");
		} finally {
			await api.slothlet.shutdown();
			setTreeBorrow(before);
		}
	});
});
