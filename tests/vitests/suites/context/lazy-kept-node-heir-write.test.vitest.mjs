/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/lazy-kept-node-heir-write.test.vitest.mjs
 *	@Date: 2026-12-12T01:30:00-08:00 (1797067800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:00:00-08:00 (1797073200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write through an object inheriting from a node a module kept stays with that object in a run with full
 * isolation, as with a plain object. The instance, the outer run and a sibling run hold nothing of it; a data member
 * becomes the heir's own, and a setter runs with the heir as `this`. The file's load state is read right before each write,
 * with the write through a reference taken before any run (a single run and a nested one) or inside the run, and after the file has loaded; an eager tree is the reference. (The
 * setter written in the same tick as the capture, with the file not yet loaded, is in `lazy-kept-node-heir-setter`.)
 *
 * @description
 * Fixture `api_test_kept_node_heir_write`: `f/sub.mjs` exports an object with a data member `v` and a setter `sn` that stores
 * its value under `sv`; `keeper` keeps `self.f.sub`, writes through `Object.create(kept)` and reports which of `n`, `sn`
 * and `sv` the heir holds as its own. Eager and lazy; async and live; permissions off and on.
 * @module tests/vitests/suites/context/lazy-kept-node-heir-write
 */

import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_kept_node_heir_write/api");

/**
 * Boot the fixture.
 * @param {string} mode - `eager` or `lazy`.
 * @param {string} runtime - `async` or `live`.
 * @param {string} perm - `off` or `on`.
 * @returns {Promise<object>} The api.
 */
const boot = (mode, runtime, perm) =>
	slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(perm === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
	});

/**
 * Write through an heir of the kept node in a run nested in another run, while a sibling run is open, and read what each
 * of the instance, the outer run and the sibling run holds afterwards.
 * @param {object} api - The api.
 * @param {function(): Promise<object>} write - Makes the write inside the nested run and answers its result.
 * @returns {Promise<{result: object, instance: Array<*>, outer: Array<*>, sibling: Array<*>}>} The outcome.
 */
async function writeInRun(api, write, nested = true) {
	const reads = async () => [
		await api.keeper.held("n"),
		await api.keeper.held("sv"),
		await api.keeper.viaSelf("n"),
		await api.keeper.viaSelf("sv")
	];
	let release;
	let opened;
	const hold = new Promise((resolveHold) => (release = resolveHold));
	const isOpen = new Promise((resolveOpen) => (opened = resolveOpen));
	const sibling = api.slothlet.context.run({}, async () => {
		opened();
		await hold;
		return reads();
	});
	await isOpen;
	const inner = await api.slothlet.context.run({}, async () => {
		const result = nested ? await api.slothlet.context.run({}, write) : await write();
		return { result, outer: await reads() };
	});
	release();
	return {
		result: inner.result,
		instance: [api.f.sub.n, api.f.sub.sv, undefined, undefined],
		outer: inner.outer,
		sibling: await sibling
	};
}

const NOTHING = [undefined, undefined, undefined, undefined];

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((perm) => ({ mode, runtime, perm })))
);

describe.each(matrix)("a write through an heir of a kept node > $mode / $runtime / permissions $perm", ({ mode, runtime, perm }) => {
	let api;

	beforeEach(() => {
		delete globalThis.__keptNodeLoaded;
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	// An eager tree has loaded every file before the first call; a lazy one has not loaded this file at the capture.
	const sameTick = (key, value) => async () => {
		const done = await api.keeper.keepAndHeirWrite(key, value);
		return done;
	};
	const afterLoad = (key, value) => async () => {
		const loadedBefore = await api.keeper.loaded();
		return { loadedBefore, ...(await api.keeper.heirWrite(key, value)) };
	};

	describe.each([
		{ key: "n", value: 8, kind: "a data member" },
		{ key: "sn", value: 5, kind: "a setter" }
	])("$kind", ({ key, value }) => {
		describe("written through a reference taken inside the run", () => {
			it("loads nothing the write needs, as the file's load state before it says", async () => {
				api = await boot(mode, runtime, perm);
				const out = await writeInRun(api, sameTick(key, value));
				expect(out.result.loadedBefore).toBe(mode === "eager");
			});

			it("leaves the instance, the outer run and a sibling run unchanged", async () => {
				api = await boot(mode, runtime, perm);
				const out = await writeInRun(api, sameTick(key, value));
				expect(out.instance).toEqual(NOTHING);
				expect(out.outer).toEqual(NOTHING);
				expect(out.sibling).toEqual(NOTHING);
			});

			if (key === "n" || mode === "eager") {
				it("makes the heir hold the member as its own", async () => {
					api = await boot(mode, runtime, perm);
					const out = await writeInRun(api, sameTick(key, value));
					expect(out.result.own).toEqual(key === "n" ? ["n"] : ["sv"]);
				});
			}
		});

		describe.each([
			{ where: "a single run", nested: false },
			{ where: "a run nested in another", nested: true }
		])("written through a reference taken before any run, in $where", ({ nested }) => {
			/** Keep the node outside every run, then open the run and write at once. */
			const early = async () => {
				api = await boot(mode, runtime, perm);
				await api.keeper.keep();
				return writeInRun(api, async () => api.keeper.heirWriteChecked(key, value), nested);
			};

			it("writes before the file has loaded, in a lazy tree", async () => {
				const out = await early();
				expect(out.result.loadedBefore).toBe(mode === "eager");
			});

			it("leaves the instance, the outer run and a sibling run unchanged", async () => {
				const out = await early();
				expect(out.instance).toEqual(NOTHING);
				expect(out.outer).toEqual(NOTHING);
				expect(out.sibling).toEqual(NOTHING);
			});

			if (key === "n") {
				it("makes the heir hold the member as its own", async () => {
					const out = await early();
					expect(out.result.own).toEqual(["n"]);
				});
			}
		});

		describe("written after the file has loaded", () => {
			it("had loaded the file before the write", async () => {
				api = await boot(mode, runtime, perm);
				await api.keeper.keep();
				expect(await api.f.sub.v).toBe(1);
				const out = await writeInRun(api, afterLoad(key, value));
				expect(out.result.loadedBefore).toBe(true);
			});

			it("leaves the instance, the outer run and a sibling run unchanged", async () => {
				api = await boot(mode, runtime, perm);
				await api.keeper.keep();
				expect(await api.f.sub.v).toBe(1);
				const out = await writeInRun(api, afterLoad(key, value));
				expect(out.instance).toEqual(NOTHING);
				expect(out.outer).toEqual(NOTHING);
				expect(out.sibling).toEqual(NOTHING);
			});

			it("makes the heir hold the member as its own (a setter runs on the heir and leaves no own `sn`)", async () => {
				api = await boot(mode, runtime, perm);
				await api.keeper.keep();
				expect(await api.f.sub.v).toBe(1);
				const out = await writeInRun(api, afterLoad(key, value));
				expect(out.result.own).toEqual(key === "n" ? ["n"] : ["sv"]);
			});
		});
	});
});
