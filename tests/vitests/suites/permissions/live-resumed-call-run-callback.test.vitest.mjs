/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/live-resumed-call-run-callback.test.vitest.mjs
 *	@Date: 2026-12-19T11:51:54-08:00 (1797709914)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:52:50-08:00 (1797821570)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1639 — a run a resumed call's plain same-file call opens is seeded with the resumed call, not with
 * the export whose code the frames place; and the run is held to everything the waiting call was held to, while code
 * in it is held to its definer as well.
 *
 * @description
 * A leaf of `r.mjs` (`slow`) is still pending when a second leaf of the same file (`relay`) picks up after its own
 * `await` and makes a plain same-file call to a third export (`third`), which opens the run whose callback (code of
 * `r.mjs` too) calls `self.a.l5()` and `self.b.other()`. On the async runtime the run is seeded with the opening
 * flow's call, `r.relay`, whose code opened it. On the live runtime the opening code is held to a tie over the file's
 * waiting calls (#756), and the run was seeded with the leaf the frames place for the opening code — `r.third`, the
 * export whose code opens the run, not the waiting call that resumed (#1639). A deny on `r.third` then refused the
 * callback's calls on the live runtime where the async runtime allowed them, and a deny on `r.relay` missed them: the
 * disagreement fails closed one way and permissive the other. The run is now seeded with the waiting call the frames
 * place — the resumed job's own leaf frame, `r.relay` — with its own ceiling (the call's own, held to the flow's
 * starter and the callers the frames place further out) and, where the call was handed code, its record; where zero
 * or several of the waiting calls are placed, or the frames tell nothing of the running instance's, the tie answers
 * as it did.
 *
 * The tie for `handoff` holds one waiting call that answers as the placed leaf: the call's own job resumes inside
 * `q.hand`, whose call has already returned, and the frames place `r.handoff` for it — one call, whose ceiling comes
 * with the callers the frames place further out. Several waiting calls answer as the placed leaf only when several
 * calls of one leaf wait at once: rows below start two and three `r.handoff` calls, one handed a function and the
 * others plain, and the seed is then held to every one of them — their ceilings and the calls that handed code down
 * to them combine, with a plain record of the combined ceiling standing for them all — while one of them ends while
 * another still waits.
 *
 * A resumed call that was handed a function keeps its record in the seed, and the run store reads that record back
 * with the seed's ceiling, not instead of it: the record is kept so the store reads one identity, and the ceiling
 * holds the run to the starter and callers the waiting call was held to — a deny on `q.hand` refuses the callback's
 * calls on the live runtime as the async runtime does, also for a function of another module's handed out through a
 * global or returned. Answering from the record alone would lose the ceiling.
 *
 * A run that another module's function opens (under `fast`, `q.opener`'s function, handed out through a global) is
 * still seeded with the resumed call: a deny on a call that only waits does not reach it, on either runtime, while
 * the code that opens the run and the code inside it answer as their definer, so a deny on `q.opener` refuses.
 *
 * The rows run in eager and lazy, on both runtimes, with the run opened through `context.run` (full isolation), a
 * `partial` scope and a `full` scope; the async rows are the controls, and the deny rows are where the live runtime
 * differed from the async one. Rows that pin what a run opened from a timer, an event listener, a promise
 * callback, a nested run and a leaf calling back into the host do while calls are tied close the file.
 *
 * @module tests/vitests/suites/permissions/live-resumed-call-run-callback
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, "../../../../api_tests/api_test_1639_resumed_call_run_callback");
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

const open = async ({ mode, runtime }, rules = [], extra = {}) => {
	api = await slothlet({ base: DIR, silent: true, mode, runtime, permissions: { policy: "allow", rules: [ALLOW, ...rules], ...extra } });
	// The targets are loaded by the host first: the call that loads a lazy target answers for its own caller (#1628),
	// so the load's attribution is kept out of the rows.
	await api.a.l5();
	await api.b.other();
	await api.q.hand(() => 0);
	return api;
};

// The rows that hand `q`'s code out need its leaves loaded first, and `q.make` parks its function on `globalThis`.
const openMore = async ({ mode, runtime }, rules = [], extra = {}) => {
	await open({ mode, runtime }, rules, extra);
	await api.q.make();
	await api.q.opener();
	return api;
};

const CASES = [
	{ leaf: "relay", rule: "none", rules: [], other: 42 },
	{ leaf: "relay", rule: "deny r.third > b.other", rules: [{ caller: "r.third", target: "b.other", effect: "deny" }], other: 42 },
	{ leaf: "relay", rule: "deny r.relay > b.other", rules: [{ caller: "r.relay", target: "b.other", effect: "deny" }], other: D },
	{ leaf: "relay", rule: "deny r.slow > b.other", rules: [{ caller: "r.slow", target: "b.other", effect: "deny" }], other: 42 },
	{ leaf: "handoff", rule: "none", rules: [], other: 42 },
	{ leaf: "handoff", rule: "deny q.hand > b.other", rules: [{ caller: "q.hand", target: "b.other", effect: "deny" }], other: D }
];

describe.each(MODES)("Permissions > a run a resumed call's plain same-file call opens > $name", (m) => {
	describe.each(PLACES)("%s", (place) => {
		it.each(CASES)("$leaf, $rule: the callback's calls answer as the call that resumed", async ({ leaf, rules, other }) => {
			await openMore(m, rules);
			// `slow` is started first and not awaited: it is still pending while the run's callback makes its calls.
			const pending = api.r.slow();
			const answer = await api.r[leaf](place);
			expect(await pending).toBe(1);
			expect(answer).toEqual([42, other]);
		});
	});
});

const DENY = (caller, target) => [{ caller, target, effect: "deny" }];

describe.each(MODES)("Permissions > a run a resumed call that was handed code opens > $name", (m) => {
	describe.each(PLACES)("%s", (place) => {
		it.each([
			{ source: "host", rule: "none", rules: [], other: 42 },
			{ source: "host", rule: "deny q.hand > b.other", rules: DENY("q.hand", "b.other"), other: D },
			{ source: "host", rule: "deny r.handoff > b.other", rules: DENY("r.handoff", "b.other"), other: D },
			{ source: "module", rule: "none", rules: [], other: 42 },
			{ source: "module", rule: "deny q.hand > b.other", rules: DENY("q.hand", "b.other"), other: D },
			{ source: "module", rule: "deny r.handoff > b.other", rules: DENY("r.handoff", "b.other"), other: D }
		])("handed a function from the $source, $rule: the run is held to the call's starter and callers", async ({ source, rules, other }) => {
			await openMore(m, rules);
			const pending = api.r.slow();
			// The extra function marks the call as handed code; `handoff` never runs it.
			const answer = await api.r.handoff(place, source === "host" ? () => 0 : api.a.l5);
			expect(await pending).toBe(1);
			expect(answer).toEqual([42, other]);
		});
	});
});

describe.each(MODES)("Permissions > a run a resumed call opens holds code in it to its definer > $name", (m) => {
	const cases = [
		{ rule: "none", rules: [], other: 42 },
		{ rule: "deny q.make > b.other", rules: DENY("q.make", "b.other"), other: D },
		{ rule: "deny r.x > b.other", rules: DENY("r.x", "b.other"), other: D }
	];
	describe.each(PLACES)("%s", (place) => {
		it.each(cases.map((c) => ({ ...c, route: "global" })))(
			"`q.make`'s function read from the global, $rule: the callback answers as its definer",
			async ({ rules, other }) => {
				await openMore(m, rules);
				const pending = api.r.slow();
				const answer = await api.r.x("make", place, "global");
				expect(await pending).toBe(1);
				expect(answer).toEqual([42, other]);
			}
		);
	});
	it.each(cases)("`q.make`'s function returned, $rule: the callback answers as its definer (fast)", async ({ rules, other }) => {
		await openMore(m, rules, { caller: { attribution: "fast" } });
		const pending = api.r.slow();
		const answer = await api.r.x("make", "partial", "return");
		expect(await pending).toBe(1);
		expect(answer).toEqual([42, other]);
	});
});

describe.each(MODES)("Permissions > several calls of one leaf waiting at once > $name", (m) => {
	it.each([
		{ shape: "two waiting, plain first", counts: ["plain", "handed"], rule: "none", rules: [], others: [42, 42] },
		{
			shape: "two waiting, plain first",
			counts: ["plain", "handed"],
			rule: "deny q.hand > b.other",
			rules: DENY("q.hand", "b.other"),
			others: [D, D]
		},
		{
			shape: "two waiting, plain first",
			counts: ["plain", "handed"],
			rule: "deny r.handoff > b.other",
			rules: DENY("r.handoff", "b.other"),
			others: [D, D]
		},
		{ shape: "two waiting, handed first", counts: ["handed", "plain"], rule: "none", rules: [], others: [42, 42] },
		{
			shape: "two waiting, handed first",
			counts: ["handed", "plain"],
			rule: "deny q.hand > b.other",
			rules: DENY("q.hand", "b.other"),
			others: [D, D]
		},
		{
			shape: "two waiting, handed first",
			counts: ["handed", "plain"],
			rule: "deny r.handoff > b.other",
			rules: DENY("r.handoff", "b.other"),
			others: [D, D]
		},
		{ shape: "three waiting, plain first", counts: ["plain", "handed", "plain"], rule: "none", rules: [], others: [42, 42, 42] },
		{
			shape: "three waiting, plain first",
			counts: ["plain", "handed", "plain"],
			rule: "deny q.hand > b.other",
			rules: DENY("q.hand", "b.other"),
			others: [D, D, D]
		},
		{
			shape: "three waiting, plain first",
			counts: ["plain", "handed", "plain"],
			rule: "deny r.handoff > b.other",
			rules: DENY("r.handoff", "b.other"),
			others: [D, D, D]
		},
		{ shape: "three waiting, handed first", counts: ["handed", "plain", "plain"], rule: "none", rules: [], others: [42, 42, 42] },
		{
			shape: "three waiting, handed first",
			counts: ["handed", "plain", "plain"],
			rule: "deny q.hand > b.other",
			rules: DENY("q.hand", "b.other"),
			others: [D, D, D]
		},
		{
			shape: "three waiting, handed first",
			counts: ["handed", "plain", "plain"],
			rule: "deny r.handoff > b.other",
			rules: DENY("r.handoff", "b.other"),
			others: [D, D, D]
		}
	])("$shape, $rule: the run is held to every one of them", async ({ counts, rules, others }) => {
		await openMore(m, rules);
		const pending = api.r.slow();
		// The calls start in the given order; each job resumes after its own `await null`, one ending while another
		// still waits, and each opens the run for itself.
		const calls = counts.map((kind) => api.r.handoff("partial", kind === "handed" ? () => 0 : undefined));
		const answers = [];
		for (const call of calls) answers.push(await call);
		expect(await pending).toBe(1);
		expect(answers).toEqual(others.map((other) => [42, other]));
	});
});

describe.each(MODES)("Permissions > a run a tie-held call opens from another module's function (fast) > $name", (m) => {
	it.each([
		{ rule: "none", rules: [], other: 42 },
		// The run is seeded with the resumed call, not with the opening code's definer, so a deny on a call that only
		// waits does not reach it; the code that opens the run and the code inside it still answer as their definer.
		{ rule: "deny r.slow > b.other", rules: DENY("r.slow", "b.other"), other: 42 },
		{ rule: "deny q.opener > b.other", rules: DENY("q.opener", "b.other"), other: D }
	])(
		"`q.opener`'s function opens the run, $rule: the run answers as the resumed call, the code as its definer",
		async ({ rules, other }) => {
			await openMore(m, rules, { caller: { attribution: "fast" } });
			const pending = api.r.slow();
			const answer = await api.r.x("opener", "partial", "global");
			expect(await pending).toBe(1);
			expect(answer).toEqual([42, other]);
		}
	);
});

describe.each(MODES)("Permissions > runs opened around a tie > $name", (m) => {
	it.each([
		{ opener: "timed", label: "timer", rule: "none", rules: [], other: 42 },
		{ opener: "timed", label: "timer", rule: "deny r.hold > b.other", rules: DENY("r.hold", "b.other"), other: 42 },
		{ opener: "timed", label: "timer", rule: "deny r.timed > b.other", rules: DENY("r.timed", "b.other"), other: D },
		{ opener: "listened", label: "listener", rule: "none", rules: [], other: 42 },
		{ opener: "listened", label: "listener", rule: "deny r.hold > b.other", rules: DENY("r.hold", "b.other"), other: 42 },
		{ opener: "listened", label: "listener", rule: "deny r.listened > b.other", rules: DENY("r.listened", "b.other"), other: D }
	])("opened from a $label while calls are tied: $rule", async ({ opener, rules, other }) => {
		await openMore(m, rules);
		// Two calls of one leaf wait for the whole row: the tie is held while the opener's callback runs, and they
		// settle on their own after it.
		const holds = [api.r.hold(), api.r.hold()];
		const answer = await api.r[opener]("partial");
		expect(await Promise.all(holds)).toEqual([1, 1]);
		expect(answer).toEqual([42, other]);
	});
	it.each([
		{ rule: "none", rules: [], other: 42 },
		{ rule: "deny r.slow > b.other", rules: DENY("r.slow", "b.other"), other: 42 },
		{ rule: "deny r.thenOpen > b.other", rules: DENY("r.thenOpen", "b.other"), other: D }
	])(
		"opened from a promise callback of the resumed call, $rule: the callback answers as the call that resumed",
		async ({ rules, other }) => {
			await openMore(m, rules);
			const pending = api.r.slow();
			const answer = await api.r.thenOpen("partial");
			expect(await pending).toBe(1);
			expect(answer).toEqual([42, other]);
		}
	);
	it.each([
		{ rule: "none", rules: [], other: 42 },
		{ rule: "deny q.hand > b.other", rules: DENY("q.hand", "b.other"), other: D },
		{ rule: "deny r.nested > b.other", rules: DENY("r.nested", "b.other"), other: D }
	])("nested runs opened by the resumed call, $rule: the ceiling carries into the inner run", async ({ rules, other }) => {
		await openMore(m, rules);
		const pending = api.r.slow();
		const answer = await api.r.nested("partial");
		expect(await pending).toBe(1);
		expect(answer).toEqual([42, other]);
	});
	it.each([
		{ rule: "none", rules: [], other: 42 },
		// The host's function is code handed to the call: it runs as the host under the call's ceiling (#597), so a
		// deny on the call refuses what it does, on both runtimes.
		{ rule: "deny r.callbackHost > b.other", rules: DENY("r.callbackHost", "b.other"), other: D }
	])("a leaf calling back into the host, $rule: the host's code runs under the call's ceiling", async ({ rules, other }) => {
		await openMore(m, rules);
		const pending = api.r.slow();
		const answer = await api.r.callbackHost("partial", () => api.b.other());
		expect(await pending).toBe(1);
		expect(answer).toEqual([42, other]);
	});
});
