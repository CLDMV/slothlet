/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-variable-reload.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:13:36-08:00 (1798406016)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload beside an open run: what the run reads of a module's own variable after the tree it read was
 * replaced (#2287).
 * @description
 * A change the module made through its own variable before the run opened, or one the run's own call made, is what
 * the run reads after a full `reload()` and a `reload({ instance: "keep" })` — the replaced tree keeps answering, so
 * a change the run's own call makes once the reload has run is read too. Under `keep` the old and new tree share the
 * module's object: an outside call and a host write after the reload still leave the run on what it started on, the
 * way a change made outside after a run opened always does. A `reload("data")` keeps the run on what it read, as it
 * does without the run.
 *
 * Fixture: `api_tests/api_test_2287_own_variable` (the shared rig; `data.ch("count")` changes `acc.count` to 9,
 * `data.ch("nested")` changes `acc.nested` to 7, `data.knob.lvl = n` changes `acc.count` to `n`).
 * @module tests/vitests/suites/run/run-own-variable-reload
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CONFIGS, makeRig } from "../../setup/run-own-variable.mjs";

const BASE = path.resolve("api_tests/api_test_2287_own_variable/api");

const count = (v) => v.data.acc.count;
const nested = (v) => v.data.acc.nested;

describe.each(CONFIGS)("a reload beside an open run ($mode, $runtime, permissions $permissions)", (config) => {
	let rig;

	beforeEach(async () => {
		rig = await makeRig(BASE, config);
		await rig.api.data.noop();
	});
	afterEach(async () => {
		await rig.close();
	});

	/**
	 * Reload the instance the way the row names.
	 * @param {object} api - The instance.
	 * @param {string} how - "full", "keep" or "path".
	 * @returns {Promise<*>} What the reload returned.
	 */
	async function reload(api, how) {
		if (how === "full") return api.slothlet.reload();
		if (how === "keep") return api.slothlet.reload({ instance: "keep" });
		return api.slothlet.api.reload("data");
	}

	/**
	 * The change made before the run opens, from outside every run.
	 * @returns {Promise<void>} Settles once the change has run.
	 */
	async function changedBefore() {
		await rig.lane.out(() => rig.api.data.ch("count"));
	}

	it.each(["full", "keep", "path"])(
		"a value changed before the run, the run used the file: the %s reload leaves the run what the module had",
		async (how) => {
			await changedBefore();
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.noop());
			await reload(rig.api, how);
			expect([await A.do(count), await B.do(count)]).toEqual([9, 9]);
		}
	);

	it.each(["full", "keep", "path"])(
		"a value changed before the run, the run did nothing: the %s reload leaves the run what the module had",
		async (how) => {
			await changedBefore();
			const A = await rig.open();
			const B = await rig.open();
			await reload(rig.api, how);
			expect([await A.do(count), await B.do(count)]).toEqual([9, 9]);
		}
	);

	it.each(["full", "keep"])(
		"a value changed before the run, the run read it: the %s reload leaves the run what the module had",
		async (how) => {
			await changedBefore();
			const A = await rig.open();
			await A.do((v) => v.reader.count());
			await reload(rig.api, how);
			expect(await A.do(count)).toBe(9);
		}
	);

	it.each(["full", "keep", "path"])("a change the run's own call made before the %s reload is what the run reads after it", async (how) => {
		const A = await rig.open();
		const B = await rig.open();
		await A.do((v) => v.data.ch("count"));
		await reload(rig.api, how);
		expect([await A.do(count), await B.do(count)]).toEqual([9, 9]);
	});

	it.each(["full", "keep"])("a change the run's own call makes once the %s reload has run is what the run reads", async (how) => {
		await changedBefore();
		const A = await rig.open();
		await reload(rig.api, how);
		await A.do((v) => (v.data.knob.lvl = 8));
		expect(await A.do(count)).toBe(8);
	});

	it("an outside call once the keep reload has run leaves the run what it started on", async () => {
		await changedBefore();
		const A = await rig.open();
		const B = await rig.open();
		await reload(rig.api, "keep");
		await rig.lane.out(() => rig.api.data.ch("nested"));
		expect([await A.do(count), await A.do(nested), await B.do(count), await B.do(nested)]).toEqual([9, 1, 9, 1]);
	});

	it("a host write once the keep reload has run leaves the run what it started on", async () => {
		const A = await rig.open();
		await reload(rig.api, "keep");
		await rig.lane.out(() => (rig.api.data.acc.count = 6));
		expect(await A.do(count)).toBe(1);
	});
});
