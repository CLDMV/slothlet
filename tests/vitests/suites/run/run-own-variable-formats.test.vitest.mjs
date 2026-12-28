/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-variable-formats.test.vitest.mjs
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
 * @fileoverview A change a module makes through its own variable in a run, for a CommonJS file and a TypeScript file
 * (#2287).
 * @description
 * The main rows of `run-own-variable-reads` and `run-own-variable-objects`, with the module written as a CommonJS file
 * (`module.exports = { acc, … }`) and as a TypeScript file: the call in the run changes a member or swaps an object, and
 * every full run open, a later run and the instance read it; an outside change made after the run's call is not read by
 * the runs open, and one made before any call in the run is not read either.
 *
 * Fixtures: `api_tests/api_test_2287_own_variable_cjs`, `api_tests/api_test_2287_own_variable_ts`.
 * @module tests/vitests/suites/run/run-own-variable-formats
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CONFIGS, makeRig } from "../../setup/run-own-variable.mjs";

const FORMATS = [
	{ format: "CommonJS", base: path.resolve("api_tests/api_test_2287_own_variable_cjs/api"), extra: {} },
	{ format: "TypeScript", base: path.resolve("api_tests/api_test_2287_own_variable_ts/api"), extra: { typescript: true } }
];

describe.each(FORMATS.flatMap((form) => CONFIGS.map((config) => ({ ...form, ...config }))))(
	"a change through a module's own variable made by a call in a run, a $format file ($mode, $runtime, permissions $permissions)",
	(config) => {
		let rig;

		beforeEach(async () => {
			rig = await makeRig(config.base, config, config.extra);
			await rig.api.data.noop();
			void rig.api.data.acc.count;
			void rig.api.data.acc.rep.a;
		});
		afterEach(async () => {
			await rig.close();
		});

		it("is read by the run that made the call, a run open beside it, a later run and the instance", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.ch("count"));
			const C = await rig.open();
			const count = (v) => v.data.acc.count;
			expect([await A.do(count), await B.do(count), await C.do(count), count(rig.api)]).toEqual([9, 9, 9, 9]);
		});

		it("keeps the start for a change an outside call makes, in every run open", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => rig.api.data.ch("count"));
			const count = (v) => v.data.acc.count;
			expect([await A.do(count), await B.do(count), count(rig.api)]).toEqual([1, 1, 9]);
		});

		it("keeps what the run's call put in place when an outside call changes it", async () => {
			const A = await rig.open();
			const B = await rig.open();
			await A.do((v) => v.data.ch("rep"));
			await rig.lane.out(() => rig.api.data.ch("rep7"));
			const rep = (v) => v.data.acc.rep.a;
			expect([await A.do(rep), await B.do(rep), rep(rig.api)]).toEqual([9, 9, 7]);
		});

		it("keeps the value an object had at the start when an outside call replaced it before the runs opened", async () => {
			await rig.api.data.ch("rep");
			const A = await rig.open();
			const B = await rig.open();
			await rig.lane.out(() => rig.api.data.ch("rep7"));
			const rep = (v) => v.data.acc.rep.a;
			expect([await A.do(rep), await B.do(rep), rep(rig.api)]).toEqual([9, 9, 7]);
		});

		it("is read by a partial run open before the call", async () => {
			const A = await rig.open();
			const P = await rig.open("partial");
			await A.do((v) => v.data.ch("count"));
			expect(await P.do(() => rig.api.data.acc.count)).toBe(9);
		});
	}
);
