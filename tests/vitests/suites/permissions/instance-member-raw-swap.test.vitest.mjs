/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-raw-swap.test.vitest.mjs
 *	@Date: 2026-12-19T17:26:30-08:00 (1797729990)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:33:31-08:00 (1797737611)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A code member of a class instance that the instance replaces on itself, through the module's own
 * variable, answers what the rules promise by each route that hands it out, in a run and outside one.
 *
 * @description
 * The node is the self-named instance `ns/ns.mjs`, whose `rswap()` replaces its `fn` field on the instance itself, never
 * through the api. The `user` module calls `self.ns.rswap()`, then takes `fn` by a read, by
 * `Object.getOwnPropertyDescriptor(...).value` or by a spread, and calls it, with `fn` read first or not.
 *
 * What the call answers with no rules: in a full run (the module's, the host's, or the module's inside the host's) the
 * run reads the instance as of its start, and nothing the instance changes after the start reaches it (see
 * docs/CONTEXT-PROPAGATION.md, "A run reads a snapshot of the instance"), so `fn` is the function the instance held then;
 * outside a run `fn` is the function the instance holds now, as a plain-JS twin of the instance answers. With the call of
 * `ns.fn` denied, the call is refused either way: the function the run reads from its start is handed out as a node of
 * it, checked when called, as the one the instance holds now is. Eager and lazy; async and live.
 *
 * One instance used for several full runs reads, in each, the instance as of that run's start: with the members put
 * back outside the runs before each, the second and third runs read `fn` (and the member held under a symbol) as the
 * first does, whether it is called in one go, taken from a description or a spread, or handed to another module.
 * @module tests/vitests/suites/permissions/instance-member-raw-swap
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_instance_member_raw_swap/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const ROUTES = ["read", "descriptor", "spread"];

const deny = (target) => ({ caller: "user.**", target, effect: "deny" });

/**
 * The rules the rows run: none, and the call of `ns.fn` (and of `ns.hoc.fn`) denied.
 * @type {Record<string, Array<object>|null>}
 */
const RULES = {
	none: null,
	"call denied": [deny("ns.fn:call"), deny("ns.fn.**:call"), deny("ns.hoc.fn:call")]
};

/**
 * Where the module takes `fn`, each with whether that place reads the instance as of a run's start.
 * @type {Array<[string, boolean, function(object, string, boolean): Promise<*>]>}
 */
const CONTEXTS = [
	["in a full run the module opens", true, (api, route, readFirst) => api.user.swapThenCallInRun(route, readFirst)],
	[
		"in a full run the host opens",
		true,
		(api, route, readFirst) =>
			api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.swapThenCall(route, readFirst) })
	],
	[
		"in a full run the module opens inside a full run the host opens",
		true,
		(api, route, readFirst) =>
			api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.swapThenCallInRun(route, readFirst) })
	],
	["outside a run", false, (api, route, readFirst) => api.user.swapThenCall(route, readFirst)]
];

/**
 * What a plain-JS twin of the instance answers outside a run: the function the instance holds after `rswap()`.
 * @param {string} route - The route.
 * @returns {string} What the call answers.
 */
function twinAnswer(route) {
	let instance;
	class R {
		fn = function () {
			return "fn";
		};
		rswap() {
			instance.fn = function () {
				return "fn2";
			};
		}
	}
	instance = new R();
	instance.rswap();
	const taken =
		route === "read" ? instance.fn : route === "descriptor" ? Object.getOwnPropertyDescriptor(instance, "fn").value : { ...instance }.fn;
	return taken();
}

const instances = [];

afterEach(async () => {
	while (instances.length)
		await instances
			.pop()
			.shutdown()
			.catch(() => {});
});

describe.each(CONFIGS)("a code member the instance replaces on itself ($mode, $runtime)", ({ mode, runtime }) => {
	const cases = Object.keys(RULES).flatMap((rules) =>
		CONTEXTS.flatMap(([where]) => ROUTES.flatMap((route) => [false, true].map((readFirst) => [rules, where, route, readFirst])))
	);

	it.each(cases)("rules %s, %s, by %s, read first %s", async (rules, where, route, readFirst) => {
		const [, inRun, take] = CONTEXTS.find(([name]) => name === where);
		const api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			...(RULES[rules] === null ? {} : { permissions: { mode: "on", policy: "allow", rules: RULES[rules] } })
		});
		instances.push(api);
		const answer = await take(api, route, readFirst);
		if (RULES[rules] !== null) expect(answer).toBe("PERMISSION_DENIED");
		else expect(answer).toBe(inRun ? "fn" : twinAnswer(route));
	});
});

/**
 * The routes the repeated-run rows call the member by: a read and a call in one, a description, a spread, and handing it
 * to another module (`relay`) that calls it.
 * @type {string[]}
 */
const CALL_ROUTES = ["direct", "descriptor", "spread", "handed"];

describe.each(CONFIGS)("a full run on an instance earlier runs used reads it from its own start ($mode, $runtime)", ({ mode, runtime }) => {
	const cases = Object.keys(RULES).flatMap((rules) => ["fn", "sym"].flatMap((which) => CALL_ROUTES.map((route) => [rules, which, route])));

	it.each(cases)(
		"rules %s, %s by %s: the first, second and third run each read the member put back before it",
		async (rules, which, route) => {
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(RULES[rules] === null ? {} : { permissions: { mode: "on", policy: "allow", rules: RULES[rules] } })
			});
			instances.push(api);
			const answers = [];
			for (let run = 0; run < 3; run++) {
				// Outside any run the instance gets its members back, then the run replaces them on the instance and calls one.
				await api.ns.rreset();
				answers.push(await api.user.swapThenCallMemberInRun(which, route));
			}
			// The symbol-keyed member is no path a rule names: it answers as with no rules.
			const expected = RULES[rules] !== null && which === "fn" ? "PERMISSION_DENIED" : which;
			expect(answers).toEqual([expected, expected, expected]);
		}
	);
});
