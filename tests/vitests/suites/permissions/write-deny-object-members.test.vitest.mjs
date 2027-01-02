/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/write-deny-object-members.test.vitest.mjs
 *	@Date: 2026-12-12T15:48:36-08:00 (1797119316)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:48:36-08:00 (1797119316)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `:write` deny naming an object covers the writes to the members it holds, as a deny with no suffix, `:full`
 * and `.**:write` do.
 *
 * @description
 * Fixture `api_test_write_checks`: mount `m` holds an object a file exports by name (`named.obj`), one inside a file's default
 * export (`holder.obj`), an array with named members (`arr.list`) and an instance of a class exported by name (`ninst.obj`):
 * objects a module's data holds. It also holds a file's default export that is an object (`def`), a function with members
 * (`fn`) and an instance of a class that is a file's default export (`inst`): nodes of the api, which a deny on their exact path
 * does not extend over. Each has a data member `d`, a getter and setter pair `sx` and a setter alone `so`; the setters write
 * `store`. Mount `g` is a guest module. `m.act` is another file of the mount that owns the objects; `g.act` is the guest,
 * with or without a write grant.
 *
 * Expected answers come from `docs/PERMISSIONS.md`, "Write Permissions": a deny naming an object member of a module's data
 * covers writes beneath it, by assignment, `Reflect.set`, `Object.defineProperty` and `delete`, for a member that is there, a
 * getter or setter, and a member that is not there yet. A write rule decides before ownership does, so a module without a write
 * grant is refused with `PERMISSION_DENIED` where the rule covers the write and with `LOOSE_SET_NOT_OWNED` where it does not. A
 * refused write changes nothing: not the object in the flow it ran in, and not the instance.
 *
 * The flows: none, a full run and a partial run the host opens, a run the module opens itself, and a full run that has a tree
 * of its own (the host wrote to the api in it).
 * @module tests/vitests/suites/permissions/write-deny-object-members
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_write_checks");

const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const SHAPES = [
	{ name: "an object exported by name", path: ["m", "named", "obj"], covered: true },
	{ name: "an object inside a default export", path: ["m", "holder", "obj"], covered: true },
	{ name: "an array", path: ["m", "arr", "list"], covered: true },
	{ name: "a class instance, exported by name", path: ["m", "ninst", "obj"], covered: true },
	{ name: "a file's default export", path: ["m", "def"], covered: false },
	{ name: "a function with members", path: ["m", "fn"], covered: false },
	{ name: "a class instance, default export", path: ["m", "inst"], covered: false }
];
// Each member with the routes it is written by; a member that is not there yet cannot be deleted.
const WRITES = [
	...["d", "sx", "so"].flatMap((member) => ["assign", "reflect", "define", "delete"].map((route) => ({ member, route }))),
	...["assign", "reflect", "define"].map((route) => ({ member: "fresh", route }))
];

const WHO = {
	owner: { caller: "m.act.**", leaf: (api) => api.m.act, grant: false },
	"guest with a write grant": { caller: "g.act.**", leaf: (api) => api.g.act, grant: true },
	"guest without a write grant": { caller: "g.act.**", leaf: (api) => api.g.act, grant: false, guest: true }
};

const FLOWS = {
	none: (api, who, args) => who.leaf(api).act(...args),
	"a full run the host opens": (api, who, args) =>
		api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => who.leaf(api).act(...args) }),
	"a partial run the host opens": (api, who, args) =>
		api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => who.leaf(api).act(...args) }),
	"a run the module opens itself": (api, who, args) => who.leaf(api).inRun(...args),
	"a full run with a tree of its own": (api, who, args) =>
		api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: () => {
				api.none.marker = "run";
				return who.leaf(api).act(...args);
			}
		})
};

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const path = (shape, member = null) => (member === null ? shape.path.join(".") : [...shape.path, member].join("."));

describe.each(matrix)("a :write deny naming an object > $mode / $runtime", ({ mode, runtime }) => {
	/**
	 * Boot the fixture under `rules` and `policy`, with every object loaded.
	 * @param {Array<object>} rules - The rules.
	 * @param {string} policy - `allow` or `deny`.
	 * @returns {Promise<object>} The api.
	 */
	const boot = async (rules, policy = "allow") => {
		const api = await slothlet({ base: FIXTURE + "/none", mode, runtime, silent: true, permissions: { mode: "on", policy, rules } });
		await api.slothlet.api.add("m", FIXTURE + "/mod", { id: "m" });
		await api.slothlet.api.add("g", FIXTURE + "/guest", { id: "g" });
		await api.none;
		for (const shape of SHAPES) await shapeNode(api, shape);
		await api.m.act.act;
		await api.g.act.act;
		return api;
	};

	/**
	 * The node of a shape, every member loaded.
	 * @param {object} api - The api.
	 * @param {{path: string[]}} shape - The shape.
	 * @returns {Promise<object>} The node.
	 */
	const shapeNode = async (api, shape) => {
		let node = api;
		for (const key of shape.path) node = await node[key];
		await node.store;
		return node;
	};

	/**
	 * Make every write on every shape in a flow, and list what differs from `expected`.
	 * @param {object} api - The api.
	 * @param {object} who - A caller of `WHO`.
	 * @param {function(object, string): string} expected - The answer wanted for a member of a shape.
	 * @param {function(object, object, Array): Promise<string>} flow - The flow.
	 * @returns {Promise<string[]>} A line for each answer that differs.
	 */
	const differences = async (api, who, expected, flow) => {
		const out = [];
		for (const shape of SHAPES) {
			for (const { member, route } of WRITES) {
				const got = JSON.parse(await flow(api, who, [shape.path.slice(), member, route]));
				const want = expected(shape, member);
				const label = `${shape.name} / ${member} / ${route}`;
				if (got.code !== want) out.push(`${label}: got ${got.code}, want ${want}`);
				if (want === "ok" || got.code !== want) continue;
				const after = got.after;
				const kept =
					member === "d"
						? after?.d === 1 && after?.hasD === true
						: member === "fresh"
							? after?.hasFresh === false
							: after?.sx === true && after?.so === true && after?.store === 1;
				if (!kept) out.push(`${label}: refused but the object holds ${JSON.stringify(after)}`);
			}
		}
		return out;
	};

	/**
	 * What the instance holds once the flows are over: a refused write left every object it covers as it was.
	 * @param {object} api - The api.
	 * @param {function(object): boolean} [only] - Which shapes to look at.
	 * @returns {Promise<string[]>} A line for each object changed.
	 */
	const changed = async (api, only = (shape) => shape.covered) => {
		const out = [];
		for (const shape of SHAPES.filter(only)) {
			const node = await shapeNode(api, shape);
			if (node.d !== 1 || node.store !== 1 || !("sx" in node) || !("so" in node) || "fresh" in node) out.push(`${path(shape)}: changed`);
		}
		return out;
	};

	describe.each(Object.entries(WHO))("%s", (whoName, who) => {
		const rulesFor = (...rules) => [...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []), ...rules];
		const deny = (shape, member = null, suffix = ":write") => ({ caller: who.caller, target: path(shape, member) + suffix, effect: "deny" });
		const open = [
			{ caller: who.caller, target: "slothlet.**", effect: "allow" },
			{ caller: who.caller, target: "m.**", effect: "allow" }
		];

		/**
		 * @param {object} shape - The shape.
		 * @param {string} member - The member.
		 * @returns {string} What a write to it answers where the deny on the object is the only rule.
		 */
		const underObject = (shape, member) => (shape.covered ? DENIED : who.guest ? NOT_OWNED : "ok");

		describe.each([
			["a deny on each object", "allow", () => rulesFor(...SHAPES.map((shape) => deny(shape))), underObject],
			[
				"policy deny, with the caller let through and a deny on each object",
				"deny",
				() => [...open, ...rulesFor(...SHAPES.map((shape) => deny(shape)))],
				underObject
			],
			[
				"a deny on each object and an allow on its data member",
				"allow",
				() => rulesFor(...SHAPES.map((shape) => deny(shape)), ...SHAPES.map((shape) => ({ ...deny(shape, "d"), effect: "allow" }))),
				(shape, member) => (member === "d" ? "ok" : underObject(shape, member))
			],
			[
				"a deny on the data member alone",
				"allow",
				() => rulesFor(...SHAPES.map((shape) => deny(shape, "d"))),
				(shape, member) => (member === "d" ? DENIED : who.guest ? NOT_OWNED : "ok")
			]
		])("%s", (title, policy, rules, expected) => {
			let api;
			beforeAll(async () => {
				api = await boot(rules(), policy);
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				expect((await differences(api, who, expected, FLOWS[flowName])).join("\n")).toBe("");
			});

			if (title === "a deny on the data member alone") return;
			it("leaves the objects the deny covers as they were on the instance", async () => {
				expect((await changed(api, (shape) => shape.covered && !title.includes("allow on its data member"))).join("\n")).toBe("");
			});
		});
	});

	describe("the host", () => {
		it.each(SHAPES)("writes a member of $name whatever the rules say", async (shape) => {
			const api = await boot(SHAPES.map((each) => ({ caller: "m.act.**", target: path(each) + ":write", effect: "deny" })));
			try {
				const node = await shapeNode(api, shape);
				node.d = 5;
				expect(node.d).toBe(5);
				node.fresh = 1;
				expect(node.fresh).toBe(1);
			} finally {
				await api.shutdown();
			}
		});
	});
});
