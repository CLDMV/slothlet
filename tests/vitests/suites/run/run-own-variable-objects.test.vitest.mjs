/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-variable-objects.test.vitest.mjs
 *	@Date: 2026-12-23T12:30:00-08:00 (1798057800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:30:00-08:00 (1798057800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object a module put in place through its own variable in a run keeps what the call put there for
 * every run open, when a call outside every run changes it afterwards (#2287).
 * @description
 * The run's call puts `{ a: 9 }` in place of `acc.rep`, then a call outside every run changes it to 7. The run's start
 * held 1, the run's call made 9, and the outside change comes after both, so the runs open read 9 and the instance
 * reads 7. The same for an object added, swapped deeper, inside an array, a `Map` or a class instance, swapped by a
 * helper in the file or in another file, in a nested run, after an `await` and in a timer; and for an object replaced
 * by an outside call before the run opened, whose start value the run keeps. The plain twin is the module's own object
 * read at the moment the run's call returned.
 *
 * Not covered here: a change made by code in another file than the one called (the call saves only the file it calls),
 * an outside call already running when the run opened, and the call that first loads a lazy file.
 *
 * Fixture: `api_tests/api_test_2287_own_variable`.
 * @module tests/vitests/suites/run/run-own-variable-objects
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CONFIGS, makeRig, newGate, G } from "../../setup/run-own-variable.mjs";

const BASE = path.resolve("api_tests/api_test_2287_own_variable/api");

const rep = (v) => v.data.acc.rep.a;
const added = (v) => v.data.acc.nw.a;
const deeper = (v) => v.data.acc.inner.deep.obj.a;
const big = (v) => v.data.acc.big.a.b.c;
const inList = (v) => v.data.list[0].a;
const arr = (v) => JSON.stringify([...v.data.acc.arr]);
const inMap = (v) => v.data.acc.m.get("k");
const entry = (v) => v.data.map.get("o").x;
const instance = (v) => v.data.acc.box.size;
const inInstance = (v) => v.data.box.inner.a;

/**
 * Cases: the run's call, the outside call, the read; what the runs open read and what the instance reads. `before`
 * is a change an outside call makes before the runs open.
 */
const CASES = [
	{ name: "an object swapped for a new one", run: "rep", outside: "rep7", read: rep, runs: 9, instance: 7 },
	{ name: "an object added under a new key", run: "add", outside: "add7", read: added, runs: 9, instance: 7 },
	{ name: "an object swapped three levels down", run: "deep", outside: "deep7", read: deeper, runs: 9, instance: 7 },
	{ name: "an object swapped, then changed three levels inside", run: "big", outside: "big7", read: big, runs: 9, instance: 7 },
	{ name: "an object in an exported array", run: "el", outside: "el7", read: inList, runs: 9, instance: 7 },
	{ name: "a whole array swapped", run: "arr", outside: "arr7", read: arr, runs: "[9]", instance: "[9,7]" },
	{ name: "a whole Map swapped", run: "m", outside: "m7", read: inMap, runs: 9, instance: 7 },
	{ name: "an object in a Map", run: "entry", outside: "entry7", read: entry, runs: 9, instance: 7 },
	{ name: "a class instance swapped", run: "inst", outside: "inst7", read: instance, runs: 9, instance: 7 },
	{ name: "an object in a class instance", run: "im", outside: "im7", read: inInstance, runs: 9, instance: 7 },
	{ name: "an object swapped by a helper the file calls", run: "helper", outside: "rep7", read: rep, runs: 9, instance: 7 },
	{ name: "an object swapped, then replaced by an outside call", run: "rep", outside: "repSwap7", read: rep, runs: 9, instance: 7 }
];

describe.each(CONFIGS)(
	"an object put in place through a module's own variable in a run ($mode, $runtime, permissions $permissions)",
	(config) => {
		let rig;

		beforeEach(async () => {
			rig = await makeRig(BASE, config);
			await rig.api.data.noop();
			await rig.api.other.noop();
			const api = rig.api;
			void [rep(api), deeper(api), inList(api), inInstance(api), instance(api), big(api), api.data.acc.arr[0]];
		});
		afterEach(async () => {
			await rig.close();
		});

		/**
		 * What the runs and the instance read.
		 * @param {Function} read - The reader.
		 * @param {object[]} runs - The runs.
		 * @returns {Promise<object>} The answers.
		 */
		async function readAll(read, runs) {
			const seen = {};
			for (let index = 0; index < runs.length; index++) seen[`run ${index}`] = await runs[index].do(read);
			seen.instance = read(rig.api);
			return seen;
		}

		/**
		 * The expected answers.
		 * @param {number} count - How many runs.
		 * @param {*} inRun - What each run reads.
		 * @param {*} onInstance - What the instance reads.
		 * @returns {object} The answers.
		 */
		function expected(count, inRun, onInstance) {
			const result = {};
			for (let index = 0; index < count; index++) result[`run ${index}`] = inRun;
			result.instance = onInstance;
			return result;
		}

		describe.each(CASES)("$name", (shape) => {
			it("keeps what the run's call put in place when an outside call changes it", async () => {
				const A = await rig.open();
				const B = await rig.open();
				await A.do((v) => v.data.ch(shape.run));
				await rig.lane.out(() => rig.api.data.ch(shape.outside));
				expect(await readAll(shape.read, [A, B])).toEqual(expected(2, shape.runs, shape.instance));
			});
		});

		it("keeps what the run's call put in place when the call is made in a nested run", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do(() => rig.api.slothlet.context.run.self({}, (w) => w.data.ch("rep")));
			await rig.lane.out(() => rig.api.data.ch("rep7"));
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 9, 7));
		});

		it("keeps it for a nested run that reads while the outside call changes it", async () => {
			const A = await rig.open();
			const B = await rig.open();
			let inner;
			await A.do(() =>
				rig.api.slothlet.context.run.self({}, async (w) => {
					await w.data.ch("rep");
					await rig.lane.out(() => rig.api.data.ch("rep7"));
					inner = rep(w);
				})
			);
			expect(inner).toBe(9);
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 9, 7));
		});

		it("keeps it when the call swaps the object after an await", async () => {
			const A = await rig.open();
			const B = await rig.open();
			const go = newGate();
			const call = A.do((v) => v.data.later("rep"));
			go();
			await call;
			await rig.lane.out(() => rig.api.data.ch("rep7"));
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 9, 7));
		});

		it("keeps it when a timer the run's call started swaps the object", async () => {
			const A = await rig.open();
			const B = await rig.open();
			const fired = new Promise((resolve) => (G.fired = resolve));
			await A.do((v) => v.data.timer("rep"));
			await fired;
			await rig.lane.out(() => rig.api.data.ch("rep7"));
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 9, 7));
		});

		it("keeps it when another file swaps the object through a helper and an outside call changes it through the data file", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.other.swap());
			await rig.lane.out(() => rig.api.data.ch("rep7"));
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 9, 7));
		});

		it("keeps the value an object had at the start when an outside call replaced it before the runs opened", async () => {
			await rig.api.data.ch("rep");
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => rig.api.data.ch("rep7"));
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 9, 7));
		});

		it("keeps the value an array element had at the start when an outside call replaced it before the runs opened", async () => {
			await rig.api.data.ch("el");
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => rig.api.data.ch("el7"));
			expect(await readAll(inList, [A, B])).toEqual(expected(2, 9, 7));
		});

		it("keeps the value a class instance's member had at the start when an outside call replaced it before the runs opened", async () => {
			await rig.api.data.ch("im");
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => rig.api.data.ch("im7"));
			expect(await readAll(inInstance, [A, B])).toEqual(expected(2, 9, 7));
		});

		it("keeps the start for an object an outside call swaps, in every run open", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => rig.api.data.ch("rep"));
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 1, 9));
		});

		it("keeps the start for a member inside an object an outside write changes, in every run open", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => {
				rig.api.data.acc.rep.a = 7;
			});
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 1, 7));
		});

		it("keeps what the run's call put in place when an outside write changes a member inside it", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.ch("rep"));
			await rig.lane.out(() => {
				rig.api.data.acc.rep.a = 7;
			});
			expect(await readAll(rep, [A, B])).toEqual(expected(2, 9, 7));
		});
	}
);
