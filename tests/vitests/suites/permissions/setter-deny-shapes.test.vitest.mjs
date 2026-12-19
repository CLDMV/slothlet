/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/setter-deny-shapes.test.vitest.mjs
 *	@Date: 2026-12-12T07:25:01-08:00 (1797089101)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T07:25:01-08:00 (1797089101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write to a setter is decided by the rules of its path as a write to a data member is, on every shape of
 * object and in every kind of run (#1361).
 *
 * @description
 * Fixture `api_test_setter_deny_shapes`: mount `m` holds an object a file exports by default (`def`), one it exports by
 * name (`named.obj`), one inside its default export (`holder.obj`), and an instance of a class that holds its accessors on
 * the prototype, by default (`inst`) and by name (`ninst.obj`). Each object has a data member `d`, a getter and setter pair
 * `sx` and a setter alone `so`; the setters write `store`. Mount `g` is a guest module. `m.act` is another file of the
 * mount that owns the objects; `g.act` is the guest, with or without a write grant.
 *
 * Expected answers come from `docs/PERMISSIONS.md`, "Write Permissions": a write is refused with `PERMISSION_DENIED` by a
 * deny with no suffix, `:read`, `:access`, `:write` or `:full` on the member's path, and a `:call` deny leaves it alone; a
 * module without a write grant is held to ownership first (`LOOSE_SET_NOT_OWNED`) unless the deny is itself a write rule
 * (`:write`, `:full`). The data member `d` answers the same for each rule, so every row also checks the setters against it.
 * A refused write changes nothing: not the object in the flow it ran in, and not the instance. Every flow boots its own api,
 * so no flow sees what another wrote or deleted.
 *
 * The flows: none, a full run opened by the host, a partial run opened by the host, and a run the module opens itself
 * (`self.slothlet.context.run.self`).
 * @module tests/vitests/suites/permissions/setter-deny-shapes
 */

import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_setter_deny_shapes");

const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const SHAPES = [
	{ name: "a file's default export", path: ["m", "def"], instance: false },
	{ name: "an object exported by name", path: ["m", "named", "obj"], instance: false },
	{ name: "an object inside a default export", path: ["m", "holder", "obj"], instance: false },
	{ name: "a class instance, default export", path: ["m", "inst"], instance: true },
	{ name: "a class instance, exported by name", path: ["m", "ninst", "obj"], instance: true }
];
const MEMBERS = ["d", "sx", "so"];
const ROUTES = ["assign", "reflect", "define", "delete"];
const SUFFIXES = ["", ":read", ":write", ":call", ":access", ":full"];

// A setter answers as the data member beside it does, for every caller: a write to it is decided by the rules of its own path
// (docs/PERMISSIONS.md, "Write Permissions").
const WHO = {
	owner: { caller: "m.act.**", leaf: (api) => api.m.act, grant: false, table: owned() },
	"guest with a write grant": { caller: "g.act.**", leaf: (api) => api.g.act, grant: true, table: owned() },
	"guest without a write grant": {
		caller: "g.act.**",
		leaf: (api) => api.g.act,
		grant: false,
		table: { "": NOT_OWNED, ":read": NOT_OWNED, ":write": DENIED, ":call": NOT_OWNED, ":access": NOT_OWNED, ":full": DENIED }
	}
};

/**
 * What a module that may write answers for each suffix of a deny on the member's path.
 * @returns {Record<string, string>} Suffix to answer.
 */
function owned() {
	return { "": DENIED, ":read": DENIED, ":write": DENIED, ":call": "ok", ":access": DENIED, ":full": DENIED };
}

const FLOWS = {
	none: (api, who, args) => who.leaf(api).act(...args),
	"a full run the host opens": (api, who, args) =>
		api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => who.leaf(api).act(...args) }),
	"a partial run the host opens": (api, who, args) =>
		api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => who.leaf(api).act(...args) }),
	"a run the module opens itself": (api, who, args) => who.leaf(api).inRun(...args)
};

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * Every member of every shape, as a list of `{ shape, member, path }`.
 * @returns {Array<{shape: object, member: string, path: string}>} The targets.
 */
const targets = () => SHAPES.flatMap((shape) => MEMBERS.map((member) => ({ shape, member, path: [...shape.path, member].join(".") })));

/**
 * The routes a member can be written by: an inherited accessor is not the instance's own to delete.
 * @param {{shape: object, member: string}} target - The target.
 * @returns {string[]} Routes.
 */
const routesOf = ({ shape, member }) => (shape.instance && member !== "d" ? ROUTES.filter((route) => route !== "delete") : ROUTES);

describe.each(matrix)("a write to a setter, as to a data member > $mode / $runtime", ({ mode, runtime }) => {
	/**
	 * Boot the fixture under `rules` and `policy`, with every member loaded.
	 * @param {Array<object>} rules - The rules.
	 * @param {string} policy - `allow` or `deny`.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (rules, policy) => {
		const api = await slothlet({ base: FIXTURE + "/none", mode, runtime, silent: true, permissions: { mode: "on", policy, rules } });
		await api.slothlet.api.add("m", FIXTURE + "/mod", { id: "m" });
		await api.slothlet.api.add("g", FIXTURE + "/guest", { id: "g" });
		for (const { shape, member } of targets()) {
			let node = api;
			for (const key of shape.path) node = await node[key];
			await node[member === "d" ? "d" : "store"];
		}
		await api.m.act.act;
		await api.g.act.act;
		return api;
	};

	/**
	 * Run every member of every shape through every route in a flow, and answer what differs from `expected`.
	 * @param {object} api - The api.
	 * @param {object} who - A caller of `WHO`.
	 * @param {function(object, string, string): (string|null)} expected - The answer wanted for a member of a shape written by a
	 *   route, null to only compare the setters with the data member.
	 * @param {function(object, object, string[]): Promise<string>} flow - The flow.
	 * @param {{routes?: string[], compare?: boolean, skipHeld?: function(object, string): boolean, only?: function(object, string, string): boolean}} [options] -
	 *   The routes to write by, whether the setters are also compared with the data member, the members whose value is not read
	 *   back after an allowed write, and the writes to run (every one by default).
	 * @returns {Promise<string[]>} A line for each answer that differs.
	 */
	const differences = async (
		api,
		who,
		expected,
		flow,
		{ routes = ROUTES, compare = true, skipHeld = () => false, only = () => true } = {}
	) => {
		const out = [];
		for (const shape of SHAPES) {
			for (const route of routes) {
				const seen = {};
				for (const member of MEMBERS) {
					if (!routesOf({ shape, member }).includes(route) || !only(shape, member, route)) continue;
					const got = JSON.parse(await flow(api, who, [shape.path.slice(), member, route]));
					seen[member] = got;
					const want = expected(shape, member, route);
					if (want !== null && got.code !== want) out.push(`${shape.name} / ${member} / ${route}: got ${got.code}, want ${want}`);
					if (want !== null && want !== "ok" && got.after !== 1 && got.after !== "unreadable")
						out.push(`${shape.name} / ${member} / ${route}: refused but holds ${got.after}`);
					if (
						want === "ok" &&
						!skipHeld(shape, member) &&
						(route === "assign" || route === "reflect") &&
						got.after !== 5 &&
						got.after !== "unreadable"
					)
						out.push(`${shape.name} / ${member} / ${route}: allowed but holds ${got.after}`);
				}
				for (const member of MEMBERS) {
					if (!compare || !seen[member] || !seen.d || member === "d") continue;
					if (seen[member].code !== seen.d.code)
						out.push(`${shape.name} / ${member} / ${route}: ${seen[member].code}, the data member answers ${seen.d.code}`);
				}
			}
		}
		return out;
	};

	/**
	 * What the instance holds once a flow is over: a refused write left every object as it was.
	 * @param {object} api - The api.
	 * @returns {Promise<string[]>} A line for each object changed.
	 */
	const changed = async (api) => {
		const out = [];
		for (const { shape, member } of targets()) {
			let node = api;
			for (const key of shape.path) node = await node[key];
			const held = await node[member === "d" ? "d" : "store"];
			if (held !== 1) out.push(`${shape.path.join(".")}.${member}: holds ${held}`);
		}
		return out;
	};

	/**
	 * Boot a fresh api, run one flow on it, and answer the differences.
	 * @param {{rules: Array<object>, policy: string}} setup - What to boot with.
	 * @param {object} who - A caller of `WHO`.
	 * @param {function(object, string, string): (string|null)} expected - See `differences`.
	 * @param {string} flowName - A key of `FLOWS`.
	 * @param {{routes?: string[], compare?: boolean, only?: function(object, string, string): boolean, untouched?: boolean}} [options] -
	 *   `untouched` also checks the instance holds what it did before the flow.
	 * @returns {Promise<string>} The differences, one a line.
	 */
	const inFlow = async ({ rules, policy }, who, expected, flowName, { untouched = false, ...options } = {}) => {
		const api = await boot(rules, policy);
		try {
			// An instance's inherited setter write does not show in the member it writes in a full run, or one the module opens (#1445),
			// so the value read back is not held there; the answer of the write still is.
			const skipHeld = (shape, member) =>
				shape.instance && member !== "d" && flowName !== "none" && flowName !== "a partial run the host opens";
			const found = await differences(api, who, expected, FLOWS[flowName], { skipHeld, ...options });
			if (untouched) found.push(...(await changed(api)));
			return found.join("\n");
		} finally {
			await api.shutdown?.();
		}
	};

	describe.each(Object.entries(WHO))("%s", (whoName, who) => {
		const grant = who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : [];

		describe.each(SUFFIXES)("a deny %j on the member's path", (suffix) => {
			const rules = [...grant, ...targets().map(({ path }) => ({ caller: who.caller, target: path + suffix, effect: "deny" }))];
			// A refused write changes nothing on the instance; where the data member is allowed the write lands, so there is nothing to compare.
			const refused = who.table[suffix] !== "ok";

			it.each(Object.keys(FLOWS))("%s", { timeout: 60000 }, async (flowName) => {
				const expected = () => who.table[suffix];
				expect(await inFlow({ rules, policy: "allow" }, who, expected, flowName, { untouched: refused })).toBe("");
			});
		});

		// No rule names the member: the module's own standing decides, as it does for the data member. A module in its own mount
		// without a write grant owns nothing of the mount that holds the objects.
		describe("no rule naming the member", () => {
			const ungranted = whoName === "guest without a write grant";

			it.each(Object.keys(FLOWS))("%s", { timeout: 60000 }, async (flowName) => {
				const expected = () => (ungranted ? NOT_OWNED : "ok");
				expect(await inFlow({ rules: grant, policy: "allow" }, who, expected, flowName, { untouched: ungranted })).toBe("");
			});
		});

		// A deny on the object itself: the setter is refused, as writing it needs the right to call the object that holds it. A
		// data member beneath a file's default export stays writable, as the deny on the exact path of a file does not cover what
		// is beneath it; an object a file exports is data of the module, and a deny naming it covers what it holds.
		describe("a deny on the object holding the member", () => {
			const rules = [...grant, ...SHAPES.map(({ path }) => ({ caller: who.caller, target: path.join("."), effect: "deny" }))];

			(whoName === "guest without a write grant" ? it.skip : it).each(Object.keys(FLOWS))("%s", { timeout: 60000 }, async (flowName) => {
				const expected = (shape, member) => (member === "d" && shape.path.length === 2 ? "ok" : DENIED);
				const options = { routes: ["assign", "reflect"], compare: false };
				expect(await inFlow({ rules, policy: "allow" }, who, expected, flowName, options)).toBe("");
			});
		});

		// The rules give the caller no call of the holding object (only a grant's `m.**:write` lets it read it), so a setter is held to
		// that call as well as to the rules of its own path (docs/PERMISSIONS.md line ~316, "Write Permissions"):
		// - assigning or Reflect.set-ing a setter is refused (`PERMISSION_DENIED`), whatever the rules say of the member's path;
		// - defining or deleting a member of a plain object answers as the data member beside it does;
		// - defining a member on a class instance shadows an inherited one, so it is held to the read of the holder: refused under a
		//   deny of the object's members, allowed to the module whose `m.**:write` grant reads it under policy deny.
		// A module without a write grant is held to ownership first, as for the data member.
		describe.each([
			["an allow on the member beneath a deny of the object's members", "allow"],
			["policy deny with an allow on each member", "deny"],
			["policy deny with no rule on the members", "deny"]
		])("%s", (title, policy) => {
			const open = [
				{ caller: who.caller, target: "slothlet.**", effect: "allow" },
				{ caller: who.caller, target: who.caller.replace(".**", "") + ".**", effect: "allow" }
			];
			const rules = [
				...grant,
				...(policy === "deny" ? open : []),
				...(title.startsWith("an allow")
					? SHAPES.map(({ path }) => ({ caller: who.caller, target: path.join(".") + ".**", effect: "deny" }))
					: []),
				...(title.startsWith("an allow") || title.endsWith("each member")
					? targets().map(({ path }) => ({ caller: who.caller, target: path, effect: "allow" }))
					: [])
			];

			// What the data member answers: no write without its read, so the owner of a policy deny with no rule on the member
			// cannot write it, and the grant's `m.**:write` reads it for the guest.
			const dataAnswer =
				whoName === "guest without a write grant"
					? NOT_OWNED
					: whoName === "owner" && title.startsWith("policy deny with no rule")
						? DENIED
						: "ok";
			const holderRead = who.grant && !title.startsWith("an allow") ? "ok" : DENIED;
			const expected = (shape, member, route) => {
				if (member === "d" || whoName === "guest without a write grant") return dataAnswer;
				if (route === "assign" || route === "reflect") return DENIED;
				if (route === "define" && shape.instance) return holderRead;
				return dataAnswer;
			};
			// An instance's setter assigned in a full run, or one the module opens, runs no setter: the run's copy takes an own data
			// property and the write is answered ok (#1445). Plain JavaScript refuses it as it does outside a run.
			const assignsSetter = (shape, member, route) => shape.instance && member !== "d" && (route === "assign" || route === "reflect");
			const held1445 = (flowName) =>
				who.grant && !title.startsWith("an allow") && flowName !== "none" && flowName !== "a partial run the host opens";

			describe.each(Object.keys(FLOWS))("%s", (flowName) => {
				it("every write but a class instance's setter assigned", { timeout: 60000 }, async () => {
					const only = (shape, member, route) => !assignsSetter(shape, member, route);
					expect(await inFlow({ rules, policy }, who, expected, flowName, { only, compare: false })).toBe("");
				});

				// #1445: the setter does not run in a full run or run.self, so the write is answered ok.
				(held1445(flowName) ? it.fails : it)("a class instance's setter assigned", { timeout: 60000 }, async () => {
					expect(await inFlow({ rules, policy }, who, expected, flowName, { only: assignsSetter, compare: false })).toBe("");
				});
			});
		});
	});
});
