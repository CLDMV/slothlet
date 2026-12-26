/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-variable-reads.test.vitest.mjs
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
 * @fileoverview A call in a run that changes a member through the module's own variable: the runs that read it
 * afterwards read the change, whichever run made the call (#2287).
 * @description
 * `acc.count = 9` in the module's code, called inside a run, reaches the instance and every full run that reads it
 * afterwards, the run that made the call and a run open beside it included. A change made through `self` stays in the
 * run that made it, and a change made by a call outside every run is not read by the runs open when it was made. The
 * plain twin is the module's own object read after the call.
 *
 * Not covered here: a run with its own tree (#1804), the call that first loads a lazy file, and a run that reads after
 * an outside call used the file in the same window.
 *
 * Fixture: `api_tests/api_test_2287_own_variable`.
 * @module tests/vitests/suites/run/run-own-variable-reads
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CONFIGS, makeRig, newGate } from "../../setup/run-own-variable.mjs";

const BASE = path.resolve("api_tests/api_test_2287_own_variable/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

describe.each(CONFIGS)(
	"a change through a module's own variable made by a call in a run ($mode, $runtime, permissions $permissions)",
	(config) => {
		let rig;
		/** The three ways a run reads the count: through its view, through the module's own `self`, through another module's `self`. */
		const READERS = {
			view: (v) => (v ?? rig.api).data.acc.count,
			"own self": (v) => (v ?? rig.api).data.mine(),
			"other self": (v) => (v ?? rig.api).reader.count()
		};

		beforeEach(async () => {
			rig = await makeRig(BASE, config);
			await rig.api.data.noop();
			await rig.api.other.noop();
			await rig.api.reader.count();
			void rig.api.data.acc.count;
			void rig.api.data.counter.size;
		});
		afterEach(async () => {
			await rig.close();
		});

		/**
		 * What each run reads, by reader.
		 * @param {object} runs - The runs by name.
		 * @returns {Promise<object>} The answers by "run reader".
		 */
		async function readAll(runs) {
			const seen = {};
			for (const [runName, run] of Object.entries(runs)) {
				for (const [readerName, read] of Object.entries(READERS)) seen[`${runName} ${readerName}`] = await run.do(read);
			}
			seen.instance = rig.api.data.acc.count;
			return seen;
		}

		/**
		 * The answers when every reader reads the same value.
		 * @param {string[]} runNames - The runs read.
		 * @param {number} value - The value every reader reads.
		 * @returns {object} The expected answers.
		 */
		function all(runNames, value) {
			const expected = { instance: value };
			for (const runName of runNames) for (const readerName of Object.keys(READERS)) expected[`${runName} ${readerName}`] = value;
			return expected;
		}

		it("is read by the run that made the call, a run open beside it, a partial run, a later run and the instance", async () => {
			const A = await rig.open();
			const B = await rig.open();
			const P = await rig.open("partial");
			await A.do((v) => v.data.ch("count"));
			const C = await rig.open();
			expect(await readAll({ A, B, P, C })).toEqual(all(["A", "B", "P", "C"], 9));
		});

		it("is read by a run that read the member before the call, as the plain twin reads it", async () => {
			const A = await rig.open();
			const B = await rig.open();
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 1));
			await A.do((v) => v.data.ch("count"));
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("is read when the call is made through the host's api in the run", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do(() => rig.api.data.ch("count"));
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("is read by a run open beside a nested run whose call made it, and by the run that holds the nested one", async () => {
			const A = await rig.open();
			const B = await rig.open();
			let inner;
			await A.do(() =>
				rig.api.slothlet.context.run.self({}, async (w) => {
					await w.data.ch("count");
					inner = w.data.acc.count;
				})
			);
			expect(inner).toBe(9);
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("is read by a nested run opened after the call in the run that holds it", async () => {
			const A = await rig.open();
			const B = await rig.open();
			let inner;
			await A.do(async (v) => {
				await v.data.ch("count");
				await rig.api.slothlet.context.run.self({}, (w) => {
					inner = w.data.acc.count;
				});
			});
			expect(inner).toBe(9);
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("is read when the call is made in a partial run", async () => {
			const A = await rig.open();
			const B = await rig.open();
			const P = await rig.open("partial");
			await P.do(() => rig.api.data.ch("count"));
			expect(await readAll({ A, B, P })).toEqual(all(["A", "B", "P"], 9));
		});

		it("is read when the change is made after an await in the call", async () => {
			const A = await rig.open();
			const B = await rig.open();
			const go = newGate();
			const call = A.do((v) => v.data.later("count"));
			go();
			await call;
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("is read after an await that follows the call", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do(async (v) => {
				await v.data.ch("count");
				await null;
			});
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("is read by the caller of a call that returns the member, and by the run open beside it", async () => {
			const A = await rig.open();
			const B = await rig.open();
			const returned = await A.do((v) => v.data.give("count"));
			expect(returned).toBe(9);
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("is read by a run that reads after an outside call into another file", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => rig.api.other.noop());
			await A.do((v) => v.data.ch("count"));
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("is read by a run that reads after an outside call into the file made after the call", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.ch("count"));
			await rig.lane.out(() => rig.api.data.noop());
			expect(await readAll({ A, B })).toEqual(all(["A", "B"], 9));
		});

		it("stays at the value the call made when an outside write changes it afterwards", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.ch("count"));
			await rig.lane.out(() => {
				rig.api.data.acc.count = 7;
			});
			const seen = await readAll({ A, B });
			expect(seen).toEqual({ ...all(["A", "B"], 9), instance: 7 });
		});

		it("does not read another member an outside call changes after the call", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.ch("count"));
			await rig.lane.out(() => rig.api.data.ch("nested"));
			expect(await A.do((v) => v.data.acc.nested)).toBe(1);
			expect(await B.do((v) => v.data.acc.nested)).toBe(1);
			expect(await A.do((v) => v.data.acc.count)).toBe(9);
			expect(rig.api.data.acc.nested).toBe(7);
		});

		it("is not made visible to another run when the change is made through self: it stays in the run", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.write());
			expect(await A.do((v) => v.data.acc.count)).toBe(9);
			expect(await B.do((v) => v.data.acc.count)).toBe(1);
			expect(rig.api.data.acc.count).toBe(1);
		});

		it("is read when a method of a class with a #private field changes a public member", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.counter.inc());
			const size = (v) => (v ?? rig.api).data.counter.size;
			expect([await A.do(size), await B.do(size), size(null)]).toEqual([9, 9, 9]);
		});

		it.fails("is read by a run that already has a tree of its own when the call is made (#1804)", async () => {
			const A = await rig.open();
			await A.do(async (v) => {
				await rig.api.slothlet.api.add("extra", EXTRA);
				await v.data.ch("count");
			});
			expect(await A.do((v) => v.data.acc.count)).toBe(9);
		});

		it("keeps the start for a change an outside call makes, in every run open", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => rig.api.data.ch("count"));
			expect(await readAll({ A, B })).toEqual({ ...all(["A", "B"], 1), instance: 9 });
		});

		it("keeps the start for a change an outside write makes, in every run open", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => {
				rig.api.data.acc.count = 7;
			});
			expect(await readAll({ A, B })).toEqual({ ...all(["A", "B"], 1), instance: 7 });
		});

		it("keeps the start for an outside change after a run's call that changed nothing", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.noop());
			await rig.lane.out(() => rig.api.data.ch("count"));
			expect(await readAll({ A, B })).toEqual({ ...all(["A", "B"], 1), instance: 9 });
		});
	}
);
