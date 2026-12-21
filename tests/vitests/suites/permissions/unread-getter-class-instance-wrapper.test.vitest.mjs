/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/unread-getter-class-instance-wrapper.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T12:35:56-08:00 (1797885356)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A denied module calling a function slothlet cannot name runs the unread getter that answers a class
 * instance, and the accessor beneath the instance decides the call, whichever way the instance reaches the check: raw,
 * through a hand-out, or inside the context wrapper the async runtime puts on it under `"fast"` attribution (#1606).
 * Each row runs under both attributions, both runtimes and both modes, beside a control whose rule names nothing the
 * call touches.
 *
 * @description
 * Fixture `api_test_unread_getter`: `ns.inst` answers a class instance whose `code` accessor answers the holder's
 * function; `ns.outer` answers a plain object whose `inner` getter does; `user` is the module the rows deny.
 *
 * @module tests/vitests/suites/permissions/unread-getter-class-instance-wrapper
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_unread_getter");
const DENIED = "PERMISSION_DENIED";
const KEY = Symbol.for("slothlet.test.unreadGetter");
globalThis[KEY] ??= { runs: {}, throwing: {}, flip: true, promise: null, fail: null, stashed: null };
const state = () => globalThis[KEY];

/** The rows: the member the rule denies, and the getters' run counts that follow. */
const SHAPES = [
	["the accessor of a class instance a getter answers", "ns.inst.code", { inst: 1, code: 1 }],
	["a getter beneath a getter, both answering plain objects", "ns.outer.inner", { outer: 1, inner: 1 }]
];

describe.each(["precise", "fast"])("a class instance a getter answers > %s attribution", (attribution) => {
	describe.each(["async", "live"])("%s runtime", (runtime) => {
		describe.each(["eager", "lazy"])("%s mode", (mode) => {
			let api;

			afterEach(async () => {
				if (api) await api.shutdown();
				api = null;
				const held = state();
				held.runs = {};
				held.throwing = {};
				held.flip = true;
				held.promise = null;
				held.fail = null;
				held.stashed = null;
			});

			/**
			 * Load the fixture with one deny rule, composing the getters' mount and the denied module.
			 * @param {string} target - What the rule denies.
			 * @returns {Promise<void>} Resolves when both mounts are composed.
			 */
			async function load(target) {
				state().runs = {};
				state().flip = true;
				api = await slothlet({
					mode,
					runtime,
					hook: { enabled: false },
					base: path.join(FIXTURE, "base"),
					silent: true,
					permissions: { mode: "on", policy: "allow", caller: { attribution }, rules: [{ caller: "user.**", target, effect: "deny" }] }
				});
				await api.slothlet.api.add("ns", path.join(FIXTURE, "ns"), { id: "ns" });
				await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
			}

			it.each(SHAPES)("%s: the call is refused and each getter ran once", async (_shape, target, counts) => {
				await load(target);
				await api.user.take("kept", "ns", "hand");
				expect(await api.user.call("kept")).toBe(DENIED);
				for (const [member, count] of Object.entries(counts)) expect(state().runs[member] ?? 0).toBe(count);
			});

			it("a rule that names nothing the call touches leaves the call allowed", async () => {
				await load("ns.nothing.here");
				await api.user.take("kept", "ns", "hand");
				expect(await api.user.call("kept")).toBe("ran");
			});
		});
	});
});
