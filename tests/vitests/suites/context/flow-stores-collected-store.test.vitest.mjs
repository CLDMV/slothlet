/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/flow-stores-collected-store.test.vitest.mjs
 *	@Date: 2026-11-29T23:09:52-08:00 (1796022592)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:19:24-08:00 (1796023164)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload moving an instance's stores when one of them was collected and its finalizer has not run yet.
 *
 * @description
 * A store that outlived its run's copy is recorded weakly. Collected, it is dropped from the record by a finalizer, which
 * runs some time later; a reload in between meets its empty reference, drops it there, and still moves the stores that
 * are alive.
 * @module tests/vitests/suites/context/flow-stores-collected-store
 */

import vm from "node:vm";
import v8 from "node:v8";
import { describe, it, expect } from "vitest";
import { trackFlowStore, reparentFlowStores } from "#helpers/flow-stores";

const rawSetImmediate = globalThis.setImmediate;

describe("Context > flow stores > a collected store met by a reload", () => {
	it("skips the collected store and still moves the live one", async () => {
		v8.setFlagsFromString("--expose-gc");
		const gc = globalThis.gc ?? vm.runInNewContext("gc");
		const instance = {};
		const live = { parentInstanceID: "old" };
		trackFlowStore(instance, live);
		let collected = false;
		const watch = new FinalizationRegistry(() => {
			collected = true;
		});
		(() => {
			const dead = { parentInstanceID: "old" };
			trackFlowStore(instance, dead);
			watch.register(dead, null);
		})();
		// Let the job that made the weak reference end, so its target is no longer kept for it.
		await new Promise((resolve) => rawSetImmediate(resolve));
		// Right after a collection, before any finalizer has had a turn.
		gc();
		reparentFlowStores(instance, ["old"], "new");
		expect(live.parentInstanceID).toBe("new");
		for (let round = 0; round < 10 && !collected; round++) {
			await new Promise((resolve) => rawSetImmediate(resolve));
			gc();
		}
		expect(collected).toBe(true);
		// A second reload finds only the live store.
		reparentFlowStores(instance, ["new"], "newer");
		expect(live.parentInstanceID).toBe("newer");
	});
});
