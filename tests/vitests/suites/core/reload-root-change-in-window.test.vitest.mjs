/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-root-change-in-window.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00+00:00 (1797552000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:42:37-08:00 (1797662557)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A change made at the api root while a full reload builds is kept, as RELOAD.md promises (#1410).
 *
 * @description
 * `api.slothlet.reload()` keeps what was written at runtime, and a change made while the reload builds is made to
 * the instance and taken by the new copy at the swap (RELOAD.md, "Full reload"). The rows here hold the reload while
 * it builds — on the entered/release gate the fixture's `m` leaf waits on — and make the change from the host through
 * `api` (a new key, a delete, a symbol, an accessor, a read-only define) and from module code through `self` (a
 * member written and one deleted, by a timer armed before the reload, so its callback runs outside the build's
 * flow), then check what the swap keeps. A member module code created mid-build keeps its creator's ownership, and
 * so does one a module mounted with `api.add()` created mid-build.
 *
 * @module tests/vitests/suites/core/reload-root-change-in-window
 */

import path from "node:path";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_1410_reload_root_change");
const EXTRA = path.join(BASE, "extra", "mount.mjs");
const HOLD = Symbol.for("slothlet.test.reload-root-change.hold");
const SYMBOL_KEY = Symbol("slothlet.test.reload-root-change.symbol");

afterAll(() => {
	delete globalThis[HOLD];
});

/**
 * A promise with its resolve function.
 * @returns {{promise: Promise<*>, release: Function}} The gate.
 */
function gate() {
	let release;
	const promise = new Promise((resolve) => {
		release = resolve;
	});
	return { promise, release };
}

/**
 * Start a reload and hold it while it loads the fixture's `m` leaf, so the new copy is half built. `m` is read first,
 * so the replaced node is loaded in lazy mode too.
 * @param {object} api - The instance's api.
 * @returns {Promise<{reloading: Promise<*>, release: Function}>} The reload under way and the function that lets it go on.
 */
async function holdReload(api) {
	await api.m.value();
	const entered = gate();
	const held = gate();
	globalThis[HOLD] = { entered: entered.release, promise: held.promise };
	const reloading = api.slothlet.reload();
	// Let the reload go on if an assertion fails, so shutdown does not wait on it forever.
	reloading.catch(() => {});
	await entered.promise;
	return {
		reloading,
		release() {
			delete globalThis[HOLD];
			held.release();
		}
	};
}

/**
 * Who owns an api path, as the diagnostics report it.
 * @param {object} api - The instance's api.
 * @param {string} apiPath - The path.
 * @returns {string[]} The owners.
 */
function ownersOf(api, apiPath) {
	return [...(api.slothlet.diag.owner.get(apiPath) ?? [])];
}

describe.each([
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
])("a change made at the api root while a reload builds — %s mode, %s runtime", (mode, runtime) => {
	/**
	 * Make an instance on the fixture.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		return slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			diagnostics: true,
			api: {
				mutations: {
					reload: true
				}
			}
		});
	}

	it("keeps a member the host wrote before the reload", async () => {
		const api = await make();
		try {
			api.before = 5;

			await api.slothlet.reload();

			expect(api.before).toBe(5);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("keeps a member the host writes while the reload builds", async () => {
		const api = await make();
		try {
			const reloading = api.slothlet.reload();
			api.during = 5;

			await reloading;

			expect(api.during).toBe(5);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("keeps a member the host writes while the reload is held mid-build", async () => {
		const api = await make();
		let hold = null;
		try {
			hold = await holdReload(api);
			api.later = 6;
			expect(api.later).toBe(6);

			hold.release();
			await hold.reloading;

			expect(api.later).toBe(6);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("keeps a member the host deletes while the reload is held mid-build deleted", async () => {
		const api = await make();
		let hold = null;
		try {
			api.gone = 5;
			hold = await holdReload(api);
			delete api.gone;
			expect(api.gone).toBeUndefined();

			hold.release();
			await hold.reloading;

			expect(api.gone).toBeUndefined();
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("keeps a member the host writes at a symbol key while the reload is held mid-build", async () => {
		const api = await make();
		let hold = null;
		try {
			hold = await holdReload(api);
			api[SYMBOL_KEY] = 7;
			expect(api[SYMBOL_KEY]).toBe(7);

			hold.release();
			await hold.reloading;

			expect(api[SYMBOL_KEY]).toBe(7);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("keeps an accessor the host defines while the reload is held mid-build", async () => {
		const api = await make();
		let hold = null;
		try {
			hold = await holdReload(api);
			Object.defineProperty(api, "accessed", { get: () => 3, enumerable: true, configurable: true });
			expect(api.accessed).toBe(3);

			hold.release();
			await hold.reloading;

			expect(api.accessed).toBe(3);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("keeps a read-only member the host defines while the reload is held mid-build", async () => {
		const api = await make();
		let hold = null;
		try {
			hold = await holdReload(api);
			Object.defineProperty(api, "fixed", { value: 5, writable: false, configurable: true });
			expect(api.fixed).toBe(5);

			hold.release();
			await hold.reloading;

			expect(api.fixed).toBe(5);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("keeps a member module code writes through self while the reload is held mid-build", async () => {
		const api = await make();
		let hold = null;
		try {
			const written = gate();
			const done = gate();
			await api.t.arm({ promise: written.promise, done: done.release });
			hold = await holdReload(api);
			written.release();
			await done.promise;
			expect(api.duringSelf).toBe(9);

			hold.release();
			await hold.reloading;

			expect(api.duringSelf).toBe(9);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("keeps a member module code deletes through self while the reload is held mid-build deleted", async () => {
		const api = await make();
		let hold = null;
		try {
			api.goneSelf = 1;
			const deleted = gate();
			const done = gate();
			await api.t.armDelete({ promise: deleted.promise, done: done.release });
			hold = await holdReload(api);
			deleted.release();
			await done.promise;
			expect(api.goneSelf).toBeUndefined();

			hold.release();
			await hold.reloading;

			expect(api.goneSelf).toBeUndefined();
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("keeps a member module code created mid-build owned by its creator", async () => {
		const api = await make();
		let hold = null;
		try {
			const written = gate();
			const done = gate();
			await api.t.arm({ promise: written.promise, done: done.release });
			hold = await holdReload(api);
			written.release();
			await done.promise;
			const created = ownersOf(api, "duringSelf");
			expect(created).not.toEqual([]);

			hold.release();
			await hold.reloading;

			expect(api.duringSelf).toBe(9);
			expect(ownersOf(api, "duringSelf")).toEqual(created);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});

	it("keeps a member a module mounted with api.add() created mid-build owned by its creator", async () => {
		const api = await make();
		let hold = null;
		try {
			await api.slothlet.api.add("extra", EXTRA, { id: "EXTRA" });
			hold = await holdReload(api);
			await api.extra.make();
			expect(api.extra.made).toBe(1);
			const created = ownersOf(api, "extra.made");
			expect(created).not.toEqual([]);

			hold.release();
			await hold.reloading;

			// The mount comes back at the swap, and the member its module created mid-build — after the capture the
			// build starts with — keeps its creator as its owner. The member itself went with the subtree the replayed
			// mount built, as what the replaced tree's nodes held does.
			expect(await api.extra.mount()).toBe("extra");
			expect(ownersOf(api, "extra.made")).toEqual(created);
		} finally {
			hold?.release();
			await hold?.reloading.catch(() => {});
			await api.slothlet.shutdown();
		}
	});
});
