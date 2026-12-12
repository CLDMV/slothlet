/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/write-parent-accessors.test.vitest.mjs
 *	@Date: 2026-12-12T15:47:40-08:00 (1797119260)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:47:40-08:00 (1797119260)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Replacing, redefining or deleting an object is held to the rules on every member it holds, accessors
 * included, and for an instance of a class its data members and the accessors its class holds.
 *
 * @description
 * Fixture `api_test_write_checks`: mount `m` holds an object a file exports by default (`def`), one it exports by name
 * (`named.obj`), one inside its default export (`holder.obj`), an array with named members (`arr.list`), a function with
 * members (`fn`) and an instance of a class that holds its accessors on the prototype, by default (`inst`) and by name
 * (`ninst.obj`). Each has a data member `d`, a getter and setter pair `sx` and a setter alone `so`; the setters write `store`.
 * Mount `g` is a guest module. `m.act` is another file of the mount that owns the objects; `g.act` is the guest, with or
 * without a write grant.
 *
 * Expected answers come from `docs/PERMISSIONS.md`, "Write Permissions": a write over an object takes over every member it
 * holds, so it is held to the read of each, as reading it is decided. A deny with no suffix, `:read`, `:access` or `:full` on
 * a member's path refuses it, whether the member holds data or is a getter or a setter, and a `:call` or `:write` deny leaves
 * it alone. A module without a write grant owns nothing of the mount that holds the objects (`LOOSE_SET_NOT_OWNED`), whatever
 * the rule says. A refused write changes nothing: not the object in the flow it ran in, and not the instance.
 *
 * The writes: `m.x.obj = {…}`, `Object.defineProperty` and `delete` of the object, and the same for what holds it (`m.x`)
 * where the object is a level down. The flows: none, a full run and a partial run the host opens, a run the module opens
 * itself, and a full run that has a tree of its own (the host wrote to the api in it).
 * @module tests/vitests/suites/permissions/write-parent-accessors
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_write_checks");

const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const SHAPES = [
	{ name: "a file's default export", path: ["m", "def"] },
	{ name: "an object exported by name", path: ["m", "named", "obj"] },
	{ name: "an object inside a default export", path: ["m", "holder", "obj"] },
	{ name: "an array", path: ["m", "arr", "list"] },
	{ name: "a function with members", path: ["m", "fn"] },
	{ name: "a class instance, default export", path: ["m", "inst"] },
	{ name: "a class instance, exported by name", path: ["m", "ninst", "obj"] }
];
const MEMBERS = ["d", "sx", "so"];
const PARENT_ROUTES = ["replace", "defineParent", "deleteParent"];
const GRAND_ROUTES = ["replaceGrand", "defineGrand", "deleteGrand"];
// The denies that take the read of the member away, and the ones that leave writing its parent alone.
const REFUSING = ["", ":read", ":access", ":full"];
const LEAVING = [":call", ":write"];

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

/**
 * Every write to try on a shape: the object itself, and what holds it where that is not the mount.
 * @param {{path: string[]}} shape - The shape.
 * @returns {string[]} The routes.
 */
const routesOf = (shape) => (shape.path.length > 2 ? [...PARENT_ROUTES, ...GRAND_ROUTES] : PARENT_ROUTES);

describe.each(matrix)("replacing an object > $mode / $runtime", ({ mode, runtime }) => {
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
	 * Try every write on every shape in a flow, and list what differs from `expected`.
	 * @param {object} api - The api.
	 * @param {object} who - A caller of `WHO`.
	 * @param {string} want - The answer wanted for every write.
	 * @param {function(object, object, Array): Promise<string>} flow - The flow.
	 * @param {string[]} [routes] - Only these routes.
	 * @returns {Promise<string[]>} A line for each answer that differs.
	 */
	const refused = async (api, who, want, flow, routes = null) => {
		const out = [];
		for (const shape of SHAPES) {
			for (const route of routes ?? routesOf(shape)) {
				if (!routesOf(shape).includes(route)) continue;
				const got = JSON.parse(await flow(api, who, [shape.path.slice(), "", route]));
				const label = `${shape.name} / ${route}`;
				if (got.code !== want) out.push(`${label}: got ${got.code}, want ${want}`);
				const after = got.after;
				if (!(after && after.replaced === false && after.hasD === true && after.sx === true && after.so === true))
					out.push(`${label}: refused but the object holds ${JSON.stringify(after)}`);
			}
		}
		return out;
	};

	/**
	 * What the instance holds once the flows are over: a refused write left every object as it was.
	 * @param {object} api - The api.
	 * @returns {Promise<string[]>} A line for each object changed.
	 */
	const changed = async (api) => {
		const out = [];
		for (const shape of SHAPES) {
			const node = await shapeNode(api, shape);
			if (node.z !== undefined || node.d !== 1 || node.store !== 1 || !("sx" in node) || !("so" in node))
				out.push(`${shape.path.join(".")}: changed`);
		}
		return out;
	};

	describe.each(["owner", "guest with a write grant"])("%s", (whoName) => {
		const who = WHO[whoName];
		describe.each(REFUSING)("a deny %j on one member's path of each object", (suffix) => {
			describe.each(MEMBERS)("on the member %s", (member) => {
				let api;
				beforeAll(async () => {
					const rules = [
						...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
						...SHAPES.map(({ path }) => ({ caller: who.caller, target: [...path, member].join(".") + suffix, effect: "deny" }))
					];
					api = await boot(rules);
				});
				afterAll(async () => {
					await api?.shutdown?.();
				});

				it.each(Object.keys(FLOWS))("%s", async (flowName) => {
					expect((await refused(api, who, DENIED, FLOWS[flowName])).join("\n")).toBe("");
				});

				it("leaves every object as it was on the instance", async () => {
					expect((await changed(api)).join("\n")).toBe("");
				});
			});
		});

		// The deny names the member and the policy denies the rest: a more specific rule decides, as it does without the policy.
		describe("policy deny, with the caller let through and a deny on the setter of each object", () => {
			let api;
			beforeAll(async () => {
				const rules = [
					{ caller: who.caller, target: "slothlet.**", effect: "allow" },
					{ caller: who.caller, target: "m.**", effect: "allow" },
					...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
					...SHAPES.map(({ path }) => ({ caller: who.caller, target: [...path, "sx"].join("."), effect: "deny" }))
				];
				api = await boot(rules, "deny");
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				expect((await refused(api, who, DENIED, FLOWS[flowName])).join("\n")).toBe("");
			});
		});

		// What is allowed stays allowed: a deny that leaves the read of the member alone leaves writing its parent alone. Each
		// write replaces the object, so each is made on an instance of its own.
		describe.each(LEAVING)("a deny %j on each member's path of each object", (suffix) => {
			describe.each(Object.keys(FLOWS))("%s", (flowName) => {
				it.each([...PARENT_ROUTES, ...GRAND_ROUTES])("%s", async (route) => {
					const rules = [
						...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
						...SHAPES.flatMap(({ path }) => MEMBERS.map((member) => ({ caller: who.caller, target: [...path, member].join(".") + suffix, effect: "deny" })))
					];
					const api = await boot(rules);
					try {
						const out = [];
						for (const shape of SHAPES) {
							if (!routesOf(shape).includes(route)) continue;
							const got = JSON.parse(await FLOWS[flowName](api, who, [shape.path.slice(), "", route]));
							const gone = route.endsWith("Grand") || route === "deleteParent";
							if (got.code !== "ok") out.push(`${shape.name}: got ${got.code}, want ok`);
							else if (gone ? got.after !== "gone" : got.after?.replaced !== true) out.push(`${shape.name}: allowed but the object holds ${JSON.stringify(got.after)}`);
						}
						expect(out.join("\n")).toBe("");
					} finally {
						await api.shutdown();
					}
				});
			});
		});
	});

	describe("guest without a write grant", () => {
		const who = WHO["guest without a write grant"];
		describe.each([...REFUSING, ...LEAVING])("a deny %j on each member's path of each object", (suffix) => {
			let api;
			beforeAll(async () => {
				const rules = SHAPES.flatMap(({ path }) => MEMBERS.map((member) => ({ caller: who.caller, target: [...path, member].join(".") + suffix, effect: "deny" })));
				api = await boot(rules);
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				expect((await refused(api, who, NOT_OWNED, FLOWS[flowName])).join("\n")).toBe("");
			});

			it("leaves every object as it was on the instance", async () => {
				expect((await changed(api)).join("\n")).toBe("");
			});
		});
	});

	describe("the host", () => {
		it("replaces an object whatever the rules say", async () => {
			const rules = SHAPES.flatMap(({ path }) => MEMBERS.map((member) => ({ caller: "m.act.**", target: [...path, member].join("."), effect: "deny" })));
			const api = await boot(rules);
			try {
				api.m.def = { z: 1 };
				expect(api.m.def.z).toBe(1);
			} finally {
				await api.shutdown();
			}
		});
	});
});
