/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-table-member.test.vitest.mjs
 *	@Date: 2026-12-19T16:44:36-08:00 (1797727476)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:14:09-08:00 (1797729249)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — the listener table of an emitter a module reads as a member of a node (a getter of a plain
 * object default answers it): a module the rules refuse calling the leaf that registered a listener is handed that
 * listener as a stand-in every use of which is refused, and its body never runs, however the table was read
 * (`listeners` or `rawListeners`, an `on` or a `once` listener). Its own listener comes back as itself, and a module
 * the rules allow gets the listeners themselves. Eager and lazy mode, async and live runtime, permission system on.
 *
 * @module tests/vitests/suites/permissions/permissions-emitter-table-member
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const BASE = resolve("api_tests/api_test_emitter_table_member/api");
const DENY_REGISTER = [{ caller: "caller.**", target: "callee.reg.register", effect: "deny" }];
const MATRIX = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["live", "async"]) MATRIX.push({ mode, runtime });
const SHAPES = ["listeners", "rawListeners", "onceListeners", "onceRawListeners"];

describe.each(MATRIX)("Permissions > an emitter's listener table read as a member of a node (#700) > $mode / $runtime", (settings) => {
	let api;

	afterEach(async () => {
		await api?.callee.reg.clear();
		await api?.slothlet.shutdown();
		api = undefined;
	});

	/**
	 * Boot the fixture and register the callee's listeners.
	 * @param {object[]} rules - The permission rules.
	 * @returns {Promise<void>}
	 */
	const boot = async (rules) => {
		api = await slothlet({
			base: BASE,
			mode: settings.mode,
			runtime: settings.runtime,
			silent: true,
			permissions: { policy: "allow", rules }
		});
		await api.callee.reg.register();
	};

	/** How many times the callee's listeners have run. */
	const runs = () => globalThis.__s700MemberRuns ?? 0;

	it.each(SHAPES)("a module refused the registering leaf is handed a listener that refuses every use: %s", async (shape) => {
		await boot(DENY_REGISTER);
		const before = runs();
		const answer = await withSuppressedSlothletErrorOutput(() => api.caller.probe.table(shape));
		expect(answer).toEqual({ length: 1, kind: "function", result: { refused: "PERMISSION_DENIED" } });
		expect(runs()).toBe(before);
	});

	it("a module refused the registering leaf gets its own listener as itself", async () => {
		await boot(DENY_REGISTER);
		expect(await api.caller.probe.table("own")).toEqual({ found: true, result: "own" });
	});

	it.each(SHAPES)("a module the rules allow gets the listeners themselves: %s", async (shape) => {
		await boot([]);
		const before = runs();
		const answer = await api.caller.probe.table(shape);
		expect(answer).toEqual({ length: 1, kind: "function", result: shape.startsWith("once") ? "member-once" : "member" });
		expect(runs()).toBe(before + 1);
	});
});
