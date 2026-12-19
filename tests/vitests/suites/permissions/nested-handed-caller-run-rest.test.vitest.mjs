/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/nested-handed-caller-run-rest.test.vitest.mjs
 *	@Date: 2026-12-19T07:10:26-08:00 (1797693026)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T07:38:50-08:00 (1797694730)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1646 with #1455: code handed to a runner that picks up after an `await` inside a run the runner opened is
 * the runner's call's, held to the runner, and not the definer answer given to code no call accounts for.
 *
 * @description
 * x hands a callback to the runner, which opens a run and waits on a call that is still pending. The callback picks up
 * after an `await` with none of the calls' frames on the stack. The run rests as the runner's call, which was handed the
 * callback, so the callback is held to the runner: a deny on the runner reaches it, and a callback it hands further down
 * is still told as the module that wrote it.
 *
 * @module tests/vitests/suites/permissions/nested-handed-caller-run-rest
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

// The runner in each shape the fixtures hold it in, with the module a deny on the runner names.
const SHAPES = [
	{ shape: "named export", nest: "nest", runner: "r.**" },
	{ shape: "re-exported from outside the api tree", nest: "nestE", runner: "e.**" },
	{ shape: "default export", nest: "nestD", runner: "d.**" }
];

describe.each(MODES)("Permissions > callback picking up in the runner's run > $name", (m) => {
	describe.each(PLACES)("%s", (place) => {
		describe.each(SHAPES)("runner: $shape", ({ nest, runner }) => {
			it("a deny on the runner's module -> y.** refuses x's callback calling y", async () => {
				await open(m, [deny(runner, "y.**")]);
				expect(await api.x[nest](place)).toEqual([42, D]);
			});

			it("a deny on the runner's module -> y.** with x.** -> b.** denied too: x's callback is still refused y", async () => {
				await open(m, [deny(runner, "y.**"), deny("x.**", "b.**")]);
				expect(await api.x[nest](place)).toEqual([42, D]);
			});
		});
	});
});
