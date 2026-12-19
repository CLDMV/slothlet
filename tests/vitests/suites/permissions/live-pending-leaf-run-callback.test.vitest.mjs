/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/live-pending-leaf-run-callback.test.vitest.mjs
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
 * @fileoverview #1639 — while one leaf of a file is pending, a run callback another leaf of the same file opened is
 * told as the pending leaf.
 *
 * @description
 * A leaf of `r.mjs` (`slow`) is still pending when a second leaf of the same file (`sameFile`) opens a run whose
 * callback (code of `r.mjs` too) calls `self.a.l5()` and `self.b.other()`. The callback's calls answer as the leaf that
 * opened the run does, as they do on the async runtime, whose store carries the opening flow. On the live runtime the
 * run is seeded with the pending leaf: the opening code picked up again after its own `await`, the stack cannot name
 * which of the file's waiting calls it belongs to, so it is held to them (#756), and the run takes the first of them —
 * `r.slow`. A deny on `r.slow` for `b.other` is then applied to calls `r.slow` does not make, and the deny that should
 * refuse them, `r.sameFile`'s, reaches them only through the tie — the callback is told as `r.slow` either way. The rows
 * run in eager and lazy, on both runtimes, with the run opened through `context.run` (full isolation), a `partial`
 * scope and a `full` scope; the async rows are the controls, and the deny on the pending leaf is the red-first row: it
 * fails on the live runtime before the fix and passes with it, with the async answers unchanged.
 *
 * The same rows run with the run opened through a helper — a file no leaf is built from, one `r.mjs` imports, whose
 * function opens the run for the leaf whose code called it. The helper's code runs for that leaf (#726), so the callback
 * answers as `r.viaHelper` there too, as it does on the async runtime (`deny r.viaHelper → b.other` refuses on both).
 * Without the helper walk the frames tell nothing of the file's on the live runtime, the tie answers with its first
 * candidate again, and the callback is told as `r.slow`: the deny on the pending leaf then refuses calls it does not
 * make (red before the fix). The deny on `r.viaHelper` reaches the callback only through the tie's ceiling before the
 * fix — it passes there too, as the first shape's `deny r.sameFile` rows do, fail-closed for the wrong reason.
 *
 * The issue's first bullet — the observed live-allow of the callback's call under `deny r.sameFile → b.other` — is not
 * reproducible on the base this suite lands on: that deny reaches the callback's call through the tie, so the live
 * runtime refuses it there already (fail-closed). Those rows pass on the base too; only the `deny r.slow → b.other`
 * rows were red before the fix.
 *
 * @module tests/vitests/suites/permissions/live-pending-leaf-run-callback
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, "../../../../api_tests/api_test_1639_pending_leaf_run_callback");
// The helper sits outside the api base: a file inside it would be built a leaf of its own, and the rows below need a
// file no leaf is built from, one `r.mjs` imports.
const DIR_HELPER = path.resolve(HERE, "../../../../api_tests/api_test_1639_helper_run_callback/api");
const D = "PERMISSION_DENIED";
const ALLOW = { caller: "**", target: "**", effect: "allow" };

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });
const PLACES = ["run", "partial", "full"];

let api = null;
afterEach(async () => {
	await api?.shutdown();
	api = null;
});

const open = async ({ mode, runtime }, rules = [], base = DIR) => {
	api = await slothlet({ base, silent: true, mode, runtime, permissions: { policy: "allow", rules: [ALLOW, ...rules] } });
	// The targets are loaded by the host first: the call that loads a lazy target answers for its own caller (#1628),
	// so the load's attribution is kept out of the rows.
	await api.a.l5();
	await api.b.other();
	return api;
};

const CASES = [
	{ rule: "none", rules: [], other: 42 },
	{ rule: "deny r.sameFile > b.other", rules: [{ caller: "r.sameFile", target: "b.other", effect: "deny" }], other: D },
	{ rule: "deny r.slow > b.other", rules: [{ caller: "r.slow", target: "b.other", effect: "deny" }], other: 42 }
];

// The helper-opened run's callback is told as the leaf whose code called the helper (`r.viaHelper`), never as one of
// the file's other waiting leaves: the deny on `r.sameFile` must not reach it, and the deny on `r.viaHelper` must.
const HELPER_CASES = [
	{ rule: "none", rules: [], other: 42 },
	{ rule: "deny r.sameFile > b.other", rules: [{ caller: "r.sameFile", target: "b.other", effect: "deny" }], other: 42 },
	{ rule: "deny r.slow > b.other", rules: [{ caller: "r.slow", target: "b.other", effect: "deny" }], other: 42 },
	{ rule: "deny r.viaHelper > b.other", rules: [{ caller: "r.viaHelper", target: "b.other", effect: "deny" }], other: D }
];

describe.each(MODES)("Permissions > a run callback beside a pending leaf of its file > $name", (m) => {
	describe.each(PLACES)("%s", (place) => {
		it.each(CASES)("$rule: the callback's calls answer as the leaf that opened the run", async ({ rules, other }) => {
			await open(m, rules);
			// `slow` is started first and not awaited: it is still pending while the run's callback makes its calls.
			const pending = api.r.slow();
			const answer = await api.r.sameFile(place);
			expect(await pending).toBe(1);
			expect(answer).toEqual([42, other]);
		});
	});
});

describe.each(MODES)("Permissions > a run a helper opens for a leaf beside a pending leaf of its file > $name", (m) => {
	describe.each(PLACES)("%s", (place) => {
		it.each(HELPER_CASES)("$rule: the callback's calls answer as the leaf whose code called the helper", async ({ rules, other }) => {
			await open(m, rules, DIR_HELPER);
			// `slow` is started first and not awaited: it is still pending while the run's callback makes its calls.
			const pending = api.r.slow();
			const answer = await api.r.viaHelper(place);
			expect(await pending).toBe(1);
			expect(answer).toEqual([42, other]);
		});
	});
});
