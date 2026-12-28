/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-variable-limits.test.vitest.mjs
 *	@Date: 2026-12-23T18:45:00-08:00 (1798080300)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T18:45:00-08:00 (1798080300)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The limits docs/CONTEXT-PROPAGATION.md names for a change made through a module's own variable, as the
 * instance answers them today (#2287).
 * @description
 * A change slothlet can't see coming counts by when the run reads it, like the module's own variable: a function a
 * module handed out earlier that the host calls later, a handler of the host's hook that changes module state, a
 * listener of the module fired from outside, an outside call into one file that changes an object another file exports,
 * and a call already running when the run opened (also when the run has already read the value) reach the runs that read
 * afterwards. A call from outside every run that used the file first is read as it found it, and the first call that
 * loads a lazy file saves the file as it loads.
 *
 * Fixture: `api_tests/api_test_2287_own_variable`.
 * @module tests/vitests/suites/run/run-own-variable-limits
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CONFIGS, makeRig, newGate, G } from "../../setup/run-own-variable.mjs";

const BASE = path.resolve("api_tests/api_test_2287_own_variable/api");

const count = (v) => v.data.acc.count;
const rep = (v) => v.data.acc.rep.a;
const late = (v) => v.late.acc.count;

describe.each(CONFIGS)("the limits of a change through a module's own variable ($mode, $runtime, permissions $permissions)", (config) => {
	let rig;

	beforeEach(async () => {
		rig = await makeRig(BASE, config);
		await rig.api.data.noop();
		await rig.api.other.noop();
	});
	afterEach(async () => {
		await rig.close();
	});

	/**
	 * What two runs and the instance read.
	 * @param {Function} read - The reader.
	 * @param {object} A - A run.
	 * @param {object} B - Another run.
	 * @returns {Promise<Array<*>>} What A, B and the instance read.
	 */
	async function readAll(read, A, B) {
		return [await A.do(read), await B.do(read), read(rig.api)];
	}

	it("a call from outside every run that used the file first: the runs read the file as that call found it", async () => {
		const A = await rig.open();
		const B = await rig.open();
		await rig.lane.out(() => rig.api.data.noop());
		await A.do((v) => v.data.ch("count"));
		expect(await readAll(count, A, B)).toEqual([1, 1, 9]);
	});

	it("an outside call into one file that changes an object another file exports reaches the runs that read it afterwards", async () => {
		const A = await rig.open();
		const B = await rig.open();
		await A.do((v) => v.data.ch("rep"));
		await rig.lane.out(() => rig.api.other.mut());
		expect(await readAll(rep, A, B)).toEqual([7, 7, 7]);
	});

	it.each([true, false])(
		"a call already running when the run opened reaches the run that reads afterwards (the run read the value first: %s)",
		async (readFirst) => {
			const go = newGate();
			const entered = new Promise((resolve) => (G.entered = resolve));
			const call = rig.lane.out(() => rig.api.data.later("count"));
			await entered;
			const A = await rig.open();
			const B = await rig.open();
			if (readFirst) expect([await A.do(count), await B.do(count)]).toEqual([1, 1]);
			go();
			await call;
			expect(await readAll(count, A, B)).toEqual([9, 9, 9]);
		}
	);

	it("a function the module handed out earlier, called by the host later, reaches the runs that read it afterwards", async () => {
		const bump = await rig.api.data.bump();
		const A = await rig.open();
		const B = await rig.open();
		await rig.lane.out(() => bump());
		expect(await readAll(count, A, B)).toEqual([7, 7, 7]);
	});

	it.runIf(config.runtime === "live")(
		"a listener of the module, fired from outside, reaches the runs that read it afterwards",
		async () => {
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => G.bus.emit("poke"));
			expect(await readAll(count, A, B)).toEqual([7, 7, 7]);
		}
	);

	it("a file called once before the runs open is read as the call in a run changed it", async () => {
		await rig.api.late.noop();
		const A = await rig.open();
		const B = await rig.open();
		await A.do((v) => v.late.ch());
		expect(await readAll(late, A, B)).toEqual([9, 9, 9]);
	});
});

describe.each(CONFIGS)("a hook handler of the host that changes module state ($mode, $runtime, permissions $permissions)", (config) => {
	let rig;

	beforeEach(async () => {
		rig = await makeRig(BASE, config, { hook: true });
		await rig.api.data.noop();
		await rig.api.other.noop();
	});
	afterEach(async () => {
		await rig.close();
	});

	it("reaches the runs that read it afterwards", async () => {
		const A = await rig.open();
		const B = await rig.open();
		rig.api.slothlet.hook.on("other.noop:before", () => {
			G.acc.count = 7;
		});
		await rig.lane.out(() => rig.api.other.noop());
		expect([await A.do(count), await B.do(count), count(rig.api)]).toEqual([7, 7, 7]);
	});
});

describe.each(CONFIGS.filter((config) => config.mode === "lazy"))(
	"the call that first loads a file ($mode, $runtime, permissions $permissions)",
	(config) => {
		let rig;

		beforeEach(async () => {
			rig = await makeRig(BASE, config);
		});
		afterEach(async () => {
			await rig.close();
		});

		it("is not read by the runs open when it changes a member through the module's own variable", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.late.ch());
			expect([await A.do(late), await B.do(late), late(rig.api)]).toEqual([1, 1, 9]);
		});
	}
);
