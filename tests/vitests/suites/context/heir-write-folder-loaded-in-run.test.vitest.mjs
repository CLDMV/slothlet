/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/heir-write-folder-loaded-in-run.test.vitest.mjs
 *	@Date: 2026-12-12T20:16:05-08:00 (1797135365)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T20:16:05-08:00 (1797135365)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write through an object inheriting from a folder a full run loaded lands on the heir, as on a plain
 * object (#1398).
 * @description
 * The folder `o` holds a value member (`alpha`), a function member (`beta`) and a folder member (`deep`). A run that
 * loads the folder — the awaited read of the issue's shape, or any change the instance makes while the run is open —
 * snapshots the node, and the snapshot held every member the node takes a write for as read-only data, so a write made
 * through an object inheriting from the run's view of the folder was refused with a `TypeError`. The rows make the
 * issue's write, and the same write through `Reflect.set`, in a run whose folder was loaded before it, in one nested in
 * another and in one with a tree of its own, with the folder awaited first, and a member the node holds read-only keeps
 * refusing in the same run. Every expected value is what the same code answers on a plain object with the folder's
 * members. Eager and lazy; async and live.
 * @module tests/vitests/suites/context/heir-write-folder-loaded-in-run
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { heirWrite, makeFolder, makeHeld } from "../../../../api_tests/api_test_heir_write_child/lib/folders.mjs";

const BASE = resolve("api_tests/api_test_heir_write_child/api");
const EXTRA = resolve("api_tests/api_test_heir_write_child/api/extra.mjs");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Build the instance, with the folder loaded when the rows need it before the run.
 * @param {object} config - The mode and the runtime.
 * @param {object} [options] - `loaded: false` leaves the folder unloaded (lazy).
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, { loaded = true } = {}) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	instances.push(api);
	if (loaded) {
		await api.o;
		await api.o.alpha;
	}
	return api;
}

/**
 * Run `fn` in a full-isolation run, handing it the run's view (`self`).
 * @param {object} api - The api.
 * @param {function(object): *} fn - The code.
 * @returns {Promise<*>} What it answered.
 */
const inFull = (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn });

/**
 * The issue's write, on the folder the run reads: the folder awaited first, then a heir of it written.
 * @param {object} folder - The folder, as the run reads it.
 * @returns {Promise<Array<*>>} What the write answered: whether the heir holds the member, what it and the folder's
 *   member answer, and what the folder's function member answers.
 */
async function issueWrite(folder) {
	await folder;
	await folder.alpha;
	const heir = Object.create(folder);
	heir.alpha = 42;
	return [Object.hasOwn(heir, "alpha"), heir.alpha, folder.alpha, folder.beta()];
}

/**
 * The twin's answer to {@link issueWrite}.
 * @returns {Promise<Array<*>>} What the same code answers on a plain object.
 */
const issueExpected = () => issueWrite(makeFolder());

describe.each(CONFIGS)("a write through an object inheriting from a folder a run loaded ($mode, $runtime)", (config) => {
	it("plain JS takes the write on the heir and leaves the folder as it was", async () => {
		expect(await issueExpected()).toEqual([true, 42, 5, "beta"]);
	});

	it("the folder awaited first: the write lands on the heir", async () => {
		const api = await boot(config, { loaded: false });
		expect(await inFull(api, (view) => issueWrite(view.o))).toEqual(await issueExpected());
		expect(await api.o.alpha).toBe(5);
	});

	it("a member read before the write answers the same", async () => {
		const api = await boot(config, { loaded: false });
		const got = await inFull(api, async (view) => {
			await view.o;
			await view.o.alpha;
			const heir = Object.create(view.o);
			const described = Reflect.getOwnPropertyDescriptor(view.o, "alpha");
			heir.alpha = 42;
			return [described?.writable, Object.hasOwn(heir, "alpha"), heir.alpha, view.o.alpha];
		});
		expect(got[0]).toBe(true);
		expect(got.slice(1)).toEqual([true, 42, 5]);
		expect(await api.o.alpha).toBe(5);
	});

	it.each([
		["the value member", "alpha"],
		["the function member", "beta"],
		["the folder member", "deep"]
	])("a write at each kind of member lands on the heir: %s", async (_, prop) => {
		const api = await boot(config, { loaded: false });
		const got = await inFull(api, async (view) => {
			await view.o;
			await view.o[prop];
			const heir = Object.create(view.o);
			heir[prop] = prop === "deep" ? { gamma: 1 } : prop === "alpha" ? 42 : 5;
			return [
				Object.hasOwn(heir, prop),
				heir[prop],
				prop === "beta" ? view.o.beta() : view.o[prop],
				prop === "beta" ? undefined : Object.hasOwn(view.o, prop)
			];
		});
		const twin = (() => {
			const folder = makeFolder();
			const heir = Object.create(folder);
			heir[prop] = prop === "deep" ? { gamma: 1 } : prop === "alpha" ? 42 : 5;
			return [
				Object.hasOwn(heir, prop),
				heir[prop],
				prop === "beta" ? folder.beta() : folder[prop],
				prop === "beta" ? undefined : Object.hasOwn(folder, prop)
			];
		})();
		expect(got).toEqual(twin);
		expect(await api.o.alpha).toBe(5);
	});

	it("Reflect.set on the heir takes the write", async () => {
		const api = await boot(config, { loaded: false });
		const got = await inFull(api, async (view) => {
			await view.o;
			await view.o.alpha;
			const heir = Object.create(view.o);
			const made = Reflect.set(heir, "alpha", 42);
			return [made, Object.hasOwn(heir, "alpha"), heir.alpha, view.o.alpha];
		});
		expect(got).toEqual([true, true, 42, 5]);
		expect(await api.o.alpha).toBe(5);
	});

	it("a write through the run's view at the member still answers as the node does", async () => {
		const api = await boot(config, { loaded: false });
		const got = await inFull(api, async (view) => {
			await view.o;
			view.o.alpha = 9;
			return view.o.alpha;
		});
		expect(got).toBe(9);
		expect(await api.o.alpha).toBe(5);
	});

	it("a change the instance makes while the run is open: the write still lands on the heir", async () => {
		const api = await boot(config, { loaded: false });
		const got = await inFull(api, async (view) => {
			await view.o;
			api.o.extra = 1;
			return issueWrite(view.o);
		});
		expect(got).toEqual(await issueExpected());
		expect(await api.o.alpha).toBe(5);
	});

	it("a run with a tree of its own: the write lands on the heir", async () => {
		const api = await boot(config, { loaded: false });
		const got = await inFull(api, async (view) => {
			await api.slothlet.api.add("made", EXTRA);
			await view.o;
			await view.o.alpha;
			return issueWrite(view.o);
		});
		expect(got).toEqual(await issueExpected());
		expect(await api.o.alpha).toBe(5);
	});

	it("a run nested in the one that loaded the folder: the write lands on the heir", async () => {
		const api = await boot(config, { loaded: false });
		const got = await inFull(api, async (view) => {
			await view.o;
			await view.o.alpha;
			return api.slothlet.context.scope({ context: {}, isolation: "partial", self: true, fn: (inner) => issueWrite(inner.o) });
		});
		expect(got).toEqual(await issueExpected());
		expect(await api.o.alpha).toBe(5);
	});

	it("a member the node holds read-only keeps refusing, and a member it takes a write for lands on the heir, in the same run", async () => {
		const api = await boot(config);
		// The host fixes the member read-only on the loaded folder before the run; the folder the run reads holds both kinds.
		Object.defineProperty(api.o, "locked", { value: 2, writable: false, enumerable: true, configurable: true });
		const got = await inFull(api, async (view) => {
			await view.o;
			await view.o.alpha;
			const heir = Object.create(view.o);
			let locked = "taken";
			try {
				heir.locked = 5;
			} catch (error) {
				locked = error.constructor.name;
			}
			heir.alpha = 42;
			return [locked, Object.hasOwn(heir, "locked"), view.o.locked, Object.hasOwn(heir, "alpha"), heir.alpha, view.o.alpha];
		});
		const twin = (() => {
			const folder = makeFolder();
			Object.defineProperty(folder, "locked", { value: 2, writable: false, enumerable: true, configurable: true });
			const heir = Object.create(folder);
			let locked = "taken";
			try {
				heir.locked = 5;
			} catch (error) {
				locked = error.constructor.name;
			}
			heir.alpha = 42;
			return [locked, Object.hasOwn(heir, "locked"), folder.locked, Object.hasOwn(heir, "alpha"), heir.alpha, folder.alpha];
		})();
		expect(got).toEqual(twin);
		expect(await api.o.alpha).toBe(5);
	});

	it("a node whose member is read-only in what it holds refuses the heir's write, as the twin does", async () => {
		const api = await boot(config);
		const got = await inFull(api, async (view) => {
			await view.fixed;
			await view.fixed.held;
			return heirWrite(view.fixed.held, "locked");
		});
		expect(got).toEqual(heirWrite(makeHeld(), "locked"));
		expect(got[0]).toBe("TypeError");
	});
});
