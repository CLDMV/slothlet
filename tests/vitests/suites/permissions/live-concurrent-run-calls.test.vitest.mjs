/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/live-concurrent-run-calls.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00-08:00 (1797580800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1633 — several calls made at once from one place are each answered by the rules, none by the one before.
 *
 * @description
 * Under an allow-all policy every call in a group of calls started together (in a run, a nested run, a partial or a full
 * scope, or outside any run) answers as it does on the async runtime. A deny on the runner leaf for one target refuses
 * only that call, and a deny on a leaf the call goes through refuses only the call that goes through it.
 *
 * @module tests/vitests/suites/permissions/live-concurrent-run-calls
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, "../../../../api_tests/api_test_1633_concurrent_run_calls");
const D = "PERMISSION_DENIED";
const ALLOW = { caller: "**", target: "**", effect: "allow" };

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });
const PLACES = ["outside", "run", "partial", "full"];

let api = null;
afterEach(async () => {
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime }, rules = []) => {
	api = await slothlet({ base: DIR, silent: true, mode, runtime, permissions: { policy: "allow", rules: [ALLOW, ...rules] } });
	return api;
};

const SHAPES = [
	{ shape: "both", plain: [42, 42], deny: { caller: "r.both", target: "a.l5" }, denied: [D, 42] },
	{ shape: "syncAfter", plain: [42, 42], deny: { caller: "r.syncAfter", target: "b.other" }, denied: [42, D] },
	{ shape: "three", plain: [42, 42, 42], deny: { caller: "r.three", target: "b.other" }, denied: [42, D, 42] },
	{ shape: "nested", plain: [42, 42], deny: { caller: "r.nested", target: "a.l5" }, denied: [D, 42] },
	{ shape: "chain", plain: [42, 42], deny: { caller: "a.chain", target: "t.**" }, denied: [D, 42] }
];

describe.each(MODES)("Permissions > concurrent calls in one place > $name", (m) => {
	describe.each(PLACES)("%s", (place) => {
		it.each(SHAPES)("$shape: allow-all answers every call", async ({ shape, plain }) => {
			await open(m);
			expect(await api.r[shape](place)).toEqual(plain);
		});

		it.each(SHAPES)("$shape: a deny refuses only its own call", async ({ shape, deny, denied }) => {
			await open(m, [{ ...deny, effect: "deny" }]);
			// The target is loaded by the host first: the call that loads a lazy target answers for its own caller (#1628), not what this file pins.
			if (shape === "chain") await api.t.get();
			expect(await api.r[shape](place)).toEqual(denied);
		});

		it("both: the issue's shape with no argument runs in a run", async () => {
			await open(m);
			expect(await api.r.both()).toEqual([42, 42]);
		});
	});

	describe.each(PLACES)("handed callback > %s", (place) => {
		// The leaf a lazy call loads answers for its own caller (#1628), so the host loads each one first.
		const load = async () => {
			await api.a.l5();
			await api.a.slow();
			await api.b.other();
			await api.r.both("outside");
		};
		const CALLS = [
			{ shape: "passAsync", pending: "a.l5", runner: "r.argCall" },
			{ shape: "passSync", pending: "a.l5", runner: "r.argCall" },
			{ shape: "slowAsync", pending: "a.slow", runner: "r.argSlow" },
			{ shape: "slowSync", pending: "a.slow", runner: "r.argSlow" }
		];

		it.each(CALLS)("$shape: allow-all answers both calls", async ({ shape }) => {
			await open(m);
			await load();
			expect(await api.x[shape](place)).toEqual([42, 42]);
		});

		it.each(CALLS)("$shape: a deny on x.** refuses the handed callback's call and not the runner's", async ({ shape }) => {
			await open(m, [
				{ caller: "x.**", target: "**", effect: "deny" },
				{ caller: "x.**", target: "r.**", effect: "allow" }
			]);
			await load();
			expect(await api.x[shape](place)).toEqual([42, D]);
		});

		it.each(CALLS)(
			"$shape: a deny on the runner for its own call leaves the handed callback's call",
			async ({ shape, pending, runner }) => {
				await open(m, [{ caller: runner, target: pending, effect: "deny" }]);
				await load();
				expect(await api.x[shape](place)).toEqual([D, 42]);
			}
		);
	});

	it("both: a second pass after the first still answers every call", async () => {
		await open(m);
		expect(await api.r.both("run")).toEqual([42, 42]);
		expect(await api.r.both("run")).toEqual([42, 42]);
	});
});
