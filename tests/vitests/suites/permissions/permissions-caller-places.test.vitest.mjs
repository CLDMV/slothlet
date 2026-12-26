/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-caller-places.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:24:58-08:00 (1797816298)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1509 — a caller-rule answer must not depend on where the code runs.
 *
 * @description
 * The same chain of calls through one file's leaves — reaching the target through `self`, one hop through a
 * file-private function — is driven in five places: outside a run, in `run()`, in a partial-isolation scope, in a
 * full-isolation scope, and in a nested run. Each deny target gets one answer everywhere: the one the rules give for
 * the leaf that actually makes the call.
 *
 * - A deny on the chain hop BEFORE the leaf that reaches the target (`m.l4`) allows the target call in every place:
 *   the leaf that makes it is `m.l5`. Inside `run()` and a full scope the run's own view of the node the call is made
 *   through is slothlet's stand-in for that node, not caller-supplied code, so the call is checked against `m.l5` there
 *   just as it is outside and in a partial scope.
 * - A deny on the leaf that actually makes the target call (`m.l5`) refuses it in every place, as does a deny on the
 *   module's leaves (`m.**`).
 * - A single leaf reaching the target through `self` (`m.direct`) is refused on its own deny in every place, and a
 *   leaf that opens a run of its own (`m.runInside`) is refused on its own deny around the target.
 * - A chain the first leaf hands into a run it opens (`m.chainRun`) answers like the host-driven chain: allowed under
 *   the `m.l4` deny, refused under the `m.l5` and `m.**` denies, in every place, the first (loading) call included.
 * - A namespace only the caller's run wrote (`m.chainNs` writes `self.extra` and hands the run's view of it on as
 *   caller code) is slothlet's own stand-in as well: allowed under the `m.l4` deny, refused under the `m.l5` deny, in
 *   every place. The synthetic run-written case — the handed view's real is undefined, because only the run that wrote
 *   it holds the namespace — is pinned in the full and nested places; under partial isolation a write through `self`
 *   reaches the instance and persists after the run by design (CONTEXT-PROPAGATION.md), so there — and outside — the
 *   handed view is a real node's view. Each place opens its own instance, so the drives stay state-independent.
 * - A callback a run-written namespace holds answers by the callback's own path when `g` calls it back, not by `g`'s:
 *   `m.nsObjCb` writes `self.xa` around a callback and hands that callback to `g`, and `m.inRunNs` does the same
 *   inside a run of its own, writing `self.xr`. Under a deny on `g`'s leaves the target call answers 42 in every
 *   place, and under a deny on the namespace's path (`xa.**`, `xr.**`) it is refused in every place.
 *
 * Fixture `api_test_1509_caller_places` (`m` chain module, `t` target, `g` callback holder). Rules: a broad
 * `** -> **` allow with one deny on top; default policy allow. Expected values come from the rule as the issue
 * decides it (the leaf that actually makes the call) and from PERMISSIONS.md.
 *
 * @module tests/vitests/suites/permissions/permissions-caller-places
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, "../../../../api_tests/api_test_1509_caller_places");
const DENIED = "PERMISSION_DENIED";

const BASE_RULES = [{ caller: "**", target: "**", effect: "allow" }];
const DENY = (caller, target = "t.**") => [...BASE_RULES, { caller, target, effect: "deny" }];

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

/**
 * Run the chain in one place, reporting a refusal by its code.
 * @param {object} api - The instance.
 * @param {string} leaf - The api path of the leaf that drives the shape, without the module.
 * @param {string} place - `outside`, `run`, `partial`, `full` or `nested`.
 * @returns {Promise<*>} What the shape returned, or the code of what it threw.
 */
const drive = async (api, leaf, place) => {
	const call = () => api.m[leaf]();
	const wrapped =
		place === "outside"
			? call
			: place === "run"
				? () => api.slothlet.context.run({}, call)
				: place === "nested"
					? () => api.slothlet.context.run({}, () => api.slothlet.context.run({}, call))
					: () => api.slothlet.context.scope({ context: {}, fn: call, isolation: place });
	try {
		return await wrapped();
	} catch (e) {
		return e?.code ?? String(e?.message ?? e);
	}
};

const PLACES = ["outside", "run", "partial", "full", "nested"];

let api = null;
afterEach(async () => {
	await api?.shutdown();
	api = null;
});

/**
 * An instance of the fixture with one deny on top of the broad allow.
 * @param {object} options - `mode`, `runtime` and the deny's `caller` and `target`.
 * @returns {Promise<object>} The api.
 */
const open = async ({ mode, runtime, caller, target }) => {
	api = await slothlet({ base: DIR, silent: true, mode, runtime, permissions: { policy: "allow", rules: DENY(caller, target) } });
	return api;
};

describe.each(MODES)("Permissions > caller places > $name (#1509)", ({ mode, runtime }) => {
	it("a deny on the hop before the leaf that reaches the target allows it in every place", async () => {
		await open({ mode, runtime, caller: "m.l4" });
		for (const place of PLACES) expect(await drive(api, "l1", place), place).toBe(42);
	});

	it("a deny on the leaf that reaches the target refuses it in every place", async () => {
		await open({ mode, runtime, caller: "m.l5" });
		for (const place of PLACES) expect(await drive(api, "l1", place), place).toBe(DENIED);
	});

	it("a deny on the module's leaves refuses the target call in every place", async () => {
		await open({ mode, runtime, caller: "m.**" });
		for (const place of PLACES) expect(await drive(api, "l1", place), place).toBe(DENIED);
	});

	it("a chain handed into a run the leaf opened answers like the host-driven chain", async () => {
		await open({ mode, runtime, caller: "m.l4" });
		for (const place of PLACES) expect(await drive(api, "chainRun", place), place).toBe(42);
		await open({ mode, runtime, caller: "m.l5" });
		for (const place of PLACES) expect(await drive(api, "chainRun", place), place).toBe(DENIED);
		await open({ mode, runtime, caller: "m.**" });
		for (const place of PLACES) expect(await drive(api, "chainRun", place), place).toBe(DENIED);
	});

	it("a run-written namespace's view handed down the chain counts as no more than the node", async () => {
		for (const place of PLACES) {
			await open({ mode, runtime, caller: "m.l4" });
			expect(await drive(api, "chainNs", place), place).toBe(42);
			await api.shutdown();
			api = null;
		}
		for (const place of PLACES) {
			await open({ mode, runtime, caller: "m.l5" });
			expect(await drive(api, "chainNs", place), place).toBe(DENIED);
			await api.shutdown();
			api = null;
		}
	});

	it("a callback a run-written namespace holds answers by its own path when g calls it back", async () => {
		for (const place of PLACES) {
			await open({ mode, runtime, caller: "g.**" });
			expect(await drive(api, "nsObjCb", place), place).toBe(42);
			await api.shutdown();
			api = null;
		}
		for (const place of PLACES) {
			await open({ mode, runtime, caller: "xa.**" });
			expect(await drive(api, "nsObjCb", place), place).toBe(DENIED);
			await api.shutdown();
			api = null;
		}
	});

	it("a callback a namespace a run the leaf opened wrote answers by its own path when g calls it back", async () => {
		for (const place of PLACES) {
			await open({ mode, runtime, caller: "g.**" });
			expect(await drive(api, "inRunNs", place), place).toBe(42);
			await api.shutdown();
			api = null;
		}
		for (const place of PLACES) {
			await open({ mode, runtime, caller: "xr.**" });
			expect(await drive(api, "inRunNs", place), place).toBe(DENIED);
			await api.shutdown();
			api = null;
		}
	});

	it("a single leaf is refused on its own deny in every place", async () => {
		await open({ mode, runtime, caller: "m.direct" });
		for (const place of PLACES) expect(await drive(api, "direct", place), place).toBe(DENIED);
	});

	it("a leaf that opens a run of its own is refused on its own deny around the target in every place", async () => {
		await open({ mode, runtime, caller: "m.runInside" });
		for (const place of PLACES) expect(await drive(api, "runInside", place), place).toBe(DENIED);
	});
});
