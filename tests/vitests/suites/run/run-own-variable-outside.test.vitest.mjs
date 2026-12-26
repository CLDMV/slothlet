/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-variable-outside.test.vitest.mjs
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
 * @fileoverview What a change made from outside every run does to the runs open when it is made by a module's setter or
 * getter, by a write into an object inside a class instance, or by a reload or remove that follows a call in a run (#2287).
 * @description
 * The runs read their start. A setter or getter the host runs from outside every run, a write by the host or by another
 * module into an object a class instance holds, are changes made outside every run, so the runs open read 1 where the
 * instance reads the new value, also when no run has called the file. A reload or remove of a file after a run's call
 * changed a member through the module's own variable leaves the runs reading what the call made: a plain member, an
 * array element and a class instance's member read 9.
 *
 * Fixture: `api_tests/api_test_2287_own_variable`.
 * @module tests/vitests/suites/run/run-own-variable-outside
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { CONFIGS, makeRig } from "../../setup/run-own-variable.mjs";

const BASE = path.resolve("api_tests/api_test_2287_own_variable/api");

const count = (v) => v.data.acc.count;
const inner = (v) => v.data.box.inner.a;

const MEMBERS = [
	{ name: "a plain member", read: count },
	{ name: "an array element", read: (v) => v.data.list[0].a },
	{ name: "a class instance's member", read: (v) => v.data.box.size }
];

describe.each(CONFIGS)(
	"a change made from outside every run, a reload or a remove ($mode, $runtime, permissions $permissions)",
	(config) => {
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

		describe.each([
			{ name: "a setter", out: () => (rig.api.data.knob.lvl = 7), instance: 7 },
			{ name: "a getter", out: () => rig.api.data.knob.hit, instance: 5 }
		])("$name the host runs", (accessor) => {
			it.each([true, false])("is not read by the runs open (a run has called the file: %s)", async (called) => {
				const A = await rig.open();
				const B = await rig.open();
				if (called) await A.do((v) => v.data.noop());
				await rig.lane.out(accessor.out);
				expect(await readAll(count, A, B)).toEqual([1, 1, accessor.instance]);
			});
		});

		describe.each([
			{ name: "the host writes", out: () => (rig.api.data.box.inner.a = 7) },
			{ name: "another module writes", out: () => rig.api.other.boxInner() }
		])("$name into an object a class instance holds", (write) => {
			it.each([
				{ called: true, readFirst: true },
				{ called: true, readFirst: false },
				{ called: false, readFirst: true },
				{ called: false, readFirst: false }
			])("is not read by the runs open (a run has called the file: $called, read before the runs opened: $readFirst)", async (how) => {
				if (how.readFirst) void inner(rig.api);
				const A = await rig.open();
				const B = await rig.open();
				if (how.called) await A.do((v) => v.data.noop());
				await rig.lane.out(write.out);
				expect(await readAll(inner, A, B)).toEqual([1, 1, 7]);
			});
		});

		describe.each([
			{ name: "a reload of the file", out: () => rig.api.slothlet.api.reload("data") },
			{ name: "a remove of the file", out: () => rig.api.slothlet.api.remove("data") }
		])("$name after a call in a run changed it through the module's own variables", (change) => {
			describe.each(MEMBERS)("$name", (member) => {
				it.each([true, false])("leaves the runs reading what the call made (read before the runs opened: %s)", async (readFirst) => {
					if (readFirst) void member.read(rig.api);
					const A = await rig.open();
					const B = await rig.open();
					await A.do((v) => v.data.ch("nine"));
					await rig.lane.out(change.out);
					expect([await A.do(member.read), await B.do(member.read)]).toEqual([9, 9]);
				});
			});
		});
	}
);
