/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/instance-cycle-load.test.vitest.mjs
 *	@Date: 2026-12-12T02:39:49-08:00 (1797071989)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:43:33-08:00 (1797072213)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An exported class instance whose members cycle back to it loads as a plain object's cycle does (#1375).
 * @description
 * In eager mode a base folder whose module exports a class instance that refers back to itself — directly, through
 * a child of the instance, or as one of two instances referring to each other — never finished loading, where a
 * plain object with the same cycle loads in under 0.2 s. Every row asks the same three questions through the cycle
 * (does following it land on the member itself, does a member read carry, does a write through it reach the
 * member) of the instance fixture and of the plain object that holds the same cycle, in a child process under a
 * hard timeout — a composition that never finishes kills its child and fails its row, not the run — and requires
 * the instance's answers to be the plain object's.
 *
 * @module tests/vitests/suites/core/instance-cycle-load
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import { runLoadProbe } from "../../setup/load-probe.mjs";

const SELF_CYCLE = resolve("api_tests/api_test_instance_self_cycle");
const CHILD_CYCLE = resolve("api_tests/api_test_instance_child_cycle");
const MUTUAL_CYCLE = resolve("api_tests/api_test_instance_mutual_cycle");
const PLAIN_CYCLE = resolve("api_tests/api_test_plain_object_cycle");
const SELF_CYCLE_FILE = resolve("api_tests/api_test_instance_self_cycle/box.mjs");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(matrix)("an instance cycle loads as a plain object's cycle does — $mode, $runtime", ({ mode, runtime }) => {
	/** The questions asked through each cycle, and the plain object that holds the same one. */
	const shapes = [
		{
			name: "an exported instance that refers back to itself",
			instance: { base: SELF_CYCLE, member: "box", chain: ["parent"] },
			plainMember: "plain"
		},
		{
			name: "a child of the instance that refers back to it",
			instance: { base: CHILD_CYCLE, member: "box", chain: ["child", "back"] },
			plainMember: "holder"
		},
		{
			name: "two instances that refer to each other",
			instance: { base: MUTUAL_CYCLE, member: "left", chain: ["other", "other"] },
			plainMember: "left"
		}
	];

	for (const { name, instance, plainMember } of shapes) {
		it(`${name} loads and answers as a plain object's cycle does`, async () => {
			const spec = { mode, runtime, leaf: "s", leafValue: "S", writeKey: "extra", writeValue: 1 };
			const plain = await runLoadProbe({ ...spec, base: PLAIN_CYCLE, member: plainMember, chain: instance.chain });
			const got = await runLoadProbe({ ...spec, ...instance });
			// The load finishes — the child answers instead of being killed — and the answers through the cycle are
			// the plain object's (#1375).
			expect(got.timedOut).toBe(false);
			expect(plain.timedOut).toBe(false);
			expect(got.answer).toEqual(plain.answer);
		});
	}

	it("the same instance added with api.add loads and answers as a plain object's cycle does", async () => {
		const spec = { mode, runtime, leaf: "s", leafValue: "S", writeKey: "extra", writeValue: 1 };
		const plain = await runLoadProbe({ ...spec, base: PLAIN_CYCLE, member: "plain", chain: ["parent"] });
		const added = await runLoadProbe({
			...spec,
			base: PLAIN_CYCLE,
			addName: "box",
			addPath: SELF_CYCLE_FILE,
			member: "box",
			chain: ["parent"]
		});
		expect(added.timedOut).toBe(false);
		expect(plain.timedOut).toBe(false);
		expect(added.answer).toEqual(plain.answer);
	});

	it("the plain object's own cycle keeps answering itself", async () => {
		const plain = await runLoadProbe({
			base: PLAIN_CYCLE,
			mode,
			runtime,
			member: "plain",
			chain: ["parent"],
			leaf: "s",
			leafValue: "S",
			writeKey: "extra",
			writeValue: 1
		});
		expect(plain.timedOut).toBe(false);
		expect(plain.answer).toEqual({ identity: true, read: true, write: true });
	});
});
