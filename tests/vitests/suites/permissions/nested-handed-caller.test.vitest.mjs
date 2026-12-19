/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/nested-handed-caller.test.vitest.mjs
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
 * @fileoverview #1646 — code a module hands to a call inside a run opened by code it was itself handed is told as the module that wrote it.
 *
 * @description
 * x hands a callback to the runner; that callback calls y, which hands its own callback to the runner inside the run. Each
 * callback is told as the module that wrote it, so a deny on y reaches y's callback in every place, and a deny on the runner
 * does not.
 *
 * @module tests/vitests/suites/permissions/nested-handed-caller
 */
import { describe, expect, it, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, "../../../../api_tests/api_test_1646_nested_handed_caller");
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
	// A lazy call that loads a leaf answers for its own caller (#1628), so the host loads each leaf first.
	await api.a.l5();
	await api.b.other();
	await api.r.both("outside");
	await api.e.argCall(async () => 1, "outside");
	await api.d(async () => 1, "outside");
	await api.d.argSlow(async () => api.g.open(), "outside");
	await api.x.nest("outside");
	await api.x.nestE("outside");
	await api.x.nestD("outside");
	return api;
};

const deny = (caller, target) => ({ caller, target, effect: "deny" });

// The runner in the shape each fixture holds it in: a named export of its own file, one re-exported from a file outside the api
// tree, and the default export of a module that has a named one too.
const SHAPES = [
	{ shape: "named export", nest: "nest", hand: "hand" },
	{ shape: "re-exported from outside the api tree", nest: "nestE", hand: "handE" },
	{ shape: "default export", nest: "nestD", hand: "handD" }
];

describe.each(MODES)("Permissions > nested handed callbacks > $name", (m) => {
	describe.each(PLACES)("%s", (place) => {
		describe.each(SHAPES)("runner: $shape", ({ nest, hand }) => {
			it("allow-all answers every call", async () => {
				await open(m);
				expect(await api.x[nest](place)).toEqual([42, [42, 42]]);
				expect(await api.y[hand](place)).toEqual([42, 42]);
			});

			it("a deny on y.** -> b.** refuses y's callback, nested or not", async () => {
				await open(m, [deny("y.**", "b.**")]);
				expect(await api.x[nest](place)).toEqual([42, [42, D]]);
				expect(await api.y[hand](place)).toEqual([42, D]);
			});

			it("a deny on the runner's module -> b.** holds the callback to the runner it was handed to, nested or not", async () => {
				await open(m, [deny("r.**", "b.**"), deny("e.**", "b.**"), deny("d.**", "b.**")]);
				expect(await api.x[nest](place)).toEqual([42, [42, D]]);
				expect(await api.y[hand](place)).toEqual([42, D]);
			});

			it("a deny on x.** -> y.** refuses x's callback and nothing else", async () => {
				await open(m, [deny("x.**", "y.**")]);
				expect(await api.x[nest](place)).toEqual([42, D]);
				expect(await api.y[hand](place)).toEqual([42, 42]);
			});

			it("a deny on x.** -> b.** refuses neither callback (x's callback calls y)", async () => {
				await open(m, [deny("x.**", "b.**")]);
				expect(await api.x[nest](place)).toEqual([42, [42, 42]]);
			});
		});
	});
});
