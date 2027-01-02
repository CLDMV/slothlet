/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-getter-answer.test.vitest.mjs
 *	@Date: 2026-12-19T19:18:44-08:00 (1797736724)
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
 * @fileoverview What a getter of a class instance node answers is held to the getter's path, in a run and outside one,
 * as the same value stored there as data is.
 *
 * The node is the self-named instance `ns/ns.mjs`: `g` is a getter on its class's prototype and `gv` one on the instance
 * itself, both answering a function, `go` a prototype getter answering an object that holds it, and `gswap()` replaces
 * the function they answer. The `user` module reads the getter and calls what it answers: in one go (`ns.g()`), after
 * taking it (`const f = ns.g; f()`), or by handing it to another module (`relay`) that calls it. It does so outside a
 * run, in a partial run it opens, in a full run it opens, in a full run the host opens, and in its own full run inside
 * the host's, with the function replaced before the run starts, inside it, or not at all.
 *
 * Under rules that deny `user` the call of `ns.g` and `ns.gv` (and of `ns.go` and below), every one of those calls is
 * refused: what the getter answers is a node at the getter's path, whose call is checked when made, wherever it is read.
 * Under rules that deny something else, and with no rules, each call answers what a plain-JS twin answers: the function
 * the getter answers when it is read, the replaced one once `gswap()` has run. Eager and lazy; async and live.
 *
 * The instance's own members are listed in the order the instance lists them (`fn`, `gv`, `n`, `o`, `u`), to the host
 * and to a module alike, with rules and without; the getter `gv` is left out of a module's listing where its call is
 * denied, as a getter always is.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_instance_member_getter_answer/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const deny = (target) => ({ caller: "user.**", target, effect: "deny" });

/**
 * The rules the rows run: none, a deny of something else, and the call of every getter's path denied.
 * @type {Object<string, object[]|null>}
 */
const RULES = {
	none: null,
	"another path denied": [deny("nothing.here")],
	"the getters' calls denied": [
		deny("ns.g:call"),
		deny("ns.g.**:call"),
		deny("ns.gv:call"),
		deny("ns.gv.**:call"),
		deny("ns.go:call"),
		deny("ns.go.**:call")
	]
};

/**
 * Where the module reads the getter: outside a run, or in a run of a kind, opened by the module, the host or both. Each
 * calls the `user` leaf named for the place (`plain`, `run` or `partial`) from the pair of leaves given.
 * @type {Array<[string, function(object, Object<string, string>, Array<*>): Promise<string>]>}
 */
const PLACES = [
	["outside a run", (api, leaves, args) => api.user[leaves.plain](...args)],
	["in a partial run the module opens", (api, leaves, args) => api.user[leaves.partial](...args)],
	["in a full run the module opens", (api, leaves, args) => api.user[leaves.run](...args)],
	[
		"in a full run the host opens",
		(api, leaves, args) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user[leaves.plain](...args) })
	],
	[
		"in a full run the module opens inside a full run the host opens",
		(api, leaves, args) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user[leaves.run](...args) })
	]
];

/** The `user` leaves that call what a getter answers, by place. @type {Object<string, string>} */
const CALL = { plain: "call", run: "callInRun", partial: "callInPartialRun" };

/** The `user` leaves that call a member of what a getter answers, by place. @type {Object<string, string>} */
const CALL_AT = { plain: "callAt", run: "callAtInRun", partial: "callAtInPartialRun" };

/** When the function the getters answer is replaced. @type {string[]} */
const SWAPS = ["never", "before the run starts", "inside the run"];

/** How the module calls what the getter answers. @type {string[]} */
const ROUTES = ["direct", "taken", "handed"];

/**
 * What a plain-JS twin of the instance answers for the call: the replaced function once `gswap()` has run.
 * @param {string} key - "g" or "gv".
 * @param {string} swap - A member of {@link SWAPS}.
 * @returns {string} The answer.
 */
function twinAnswer(key, swap) {
	let current = () => "g";
	const twin = {
		get g() {
			return current;
		},
		get gv() {
			return current;
		},
		gswap() {
			current = () => "g2";
		}
	};
	if (swap !== "never") twin.gswap();
	return twin[key]();
}

describe.each(CONFIGS)("what a getter of an instance node answers ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(Object.keys(RULES))("rules: %s", (rules) => {
		let api;
		beforeAll(async () => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(RULES[rules] === null ? {} : { permissions: { mode: "on", policy: "allow", rules: RULES[rules] } })
			});
		});
		afterAll(async () => {
			await api?.shutdown().catch(() => {});
		});

		const cases = ["g", "gv"].flatMap((key) =>
			PLACES.flatMap(([where]) => SWAPS.flatMap((swap) => ROUTES.map((route) => [key, where, swap, route])))
		);

		it.each(cases)("ns.%s read %s, replaced %s, called %s", async (key, where, swap, route) => {
			const [, at] = PLACES.find(([name]) => name === where);
			await api.ns.greset();
			if (swap === "before the run starts") await api.ns.gswap();
			const answer = await at(api, CALL, [key, route, swap === "inside the run"]);
			if (rules === "the getters' calls denied") expect(answer).toBe("PERMISSION_DENIED");
			else expect(answer).toBe(twinAnswer(key, swap));
		});

		it.each(PLACES.map(([where]) => where))("a function held by the object ns.go answers, called %s", async (where) => {
			const [, at] = PLACES.find(([name]) => name === where);
			await api.ns.greset();
			const answer = await at(api, CALL_AT, ["ns", "go", "call"]);
			expect(answer).toBe(rules === "the getters' calls denied" ? "PERMISSION_DENIED" : "g");
		});

		it("lists the instance's own members in the order the instance lists them, to the host and to a module", async () => {
			const { default: raw } = await import("../../../../api_tests/api_test_instance_member_getter_answer/api/ns/ns.mjs");
			const order = Object.keys(raw);
			expect(order).toEqual(["fn", "gv", "n", "o", "u"]);
			expect(Object.keys(await api.ns)).toEqual(order);
			// A getter is listed only to a module that may call its path (docs/PERMISSIONS.md): `gv` is left out where its call is denied.
			expect(await api.user.keys("ns")).toEqual(rules === "the getters' calls denied" ? ["fn", "n", "o", "u"] : order);
		});
	});
});
