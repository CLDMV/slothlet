/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/delete-accessor-write-check.test.vitest.mjs
 *	@Date: 2026-12-12T15:46:49-08:00 (1797119209)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:46:49-08:00 (1797119209)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Deleting a getter or setter is decided before it is deleted: a refused deletion leaves the member where it
 * was, on the instance and in a run (#1391).
 *
 * @description
 * Fixture `api_test_write_checks`: mount `m` holds an object a file exports by default (`def`), one it exports by name
 * (`named.obj`) and one inside its default export (`holder.obj`). Each has a data member `d`, a getter and setter pair `sx`
 * and a setter alone `so`; the setters write `store`. Mount `g` is a guest module. `m.act` is another file of the mount that
 * owns the objects; `g.act` is the guest, with or without a write grant.
 *
 * Expected answers come from `docs/PERMISSIONS.md`, "Write Permissions": removing a getter or setter takes the right to call
 * the object that holds it, as writing the setter does, so a deny with no suffix, `:call`, `:access` or `:full` on that
 * object refuses it, by `delete` and by `Reflect.deleteProperty`, with the member still in place afterwards. The data member
 * `d` is the reference: it is refused by the same denies where the deny covers what the object holds (an object a file
 * exports by name, or holds in its default export) and, for `:call`, not at all. A module without a write grant owns nothing
 * of the mount that holds the objects (`LOOSE_SET_NOT_OWNED`), whatever the rule says.
 *
 * The flows: none, a full run and a partial run the host opens, a run the module opens itself, and a full run that has a tree
 * of its own (the host wrote to the api in it).
 * @module tests/vitests/suites/permissions/delete-accessor-write-check
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_write_checks");

const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const SHAPES = [
	{ name: "a file's default export", path: ["m", "def"], covered: false },
	{ name: "an object exported by name", path: ["m", "named", "obj"], covered: true },
	{ name: "an object inside a default export", path: ["m", "holder", "obj"], covered: true }
];
const MEMBERS = ["d", "sx", "so"];
const ROUTES = ["delete", "reflectDelete"];
const SUFFIXES = ["", ":call", ":access", ":full"];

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

describe.each(matrix)("deleting a getter or setter > $mode / $runtime", ({ mode, runtime }) => {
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
	 * Delete every member of every shape through every route in a flow, and list what differs from `expected`.
	 * @param {object} api - The api.
	 * @param {object} who - A caller of `WHO`.
	 * @param {function(object, string): string} expected - The answer wanted for a member of a shape.
	 * @param {function(object, object, Array): Promise<string>} flow - The flow.
	 * @returns {Promise<string[]>} A line for each answer that differs.
	 */
	const differences = async (api, who, expected, flow) => {
		const out = [];
		for (const shape of SHAPES) {
			for (const route of ROUTES) {
				for (const member of MEMBERS) {
					const got = JSON.parse(await flow(api, who, [shape.path.slice(), member, route]));
					const want = expected(shape, member);
					const label = `${shape.name} / ${member} / ${route}`;
					if (got.code !== want) out.push(`${label}: got ${got.code}, want ${want}`);
					const after = got.after;
					const kept =
						member === "d"
							? after?.hasD === true
							: after?.sx === true && after?.so === true && (after?.store === 1 || after?.store === "unreadable");
					if (want !== "ok" && !kept) out.push(`${label}: refused but the object holds ${JSON.stringify(after)}`);
				}
			}
		}
		return out;
	};

	/**
	 * What the instance holds once the flows are over: a refused deletion left every getter and setter in place.
	 * @param {object} api - The api.
	 * @returns {Promise<string[]>} A line for each object changed.
	 */
	const changed = async (api) => {
		const out = [];
		for (const shape of SHAPES) {
			const node = await shapeNode(api, shape);
			if (!("sx" in node) || !("so" in node)) out.push(`${shape.path.join(".")}: a getter or setter is gone`);
			else if (node.sx !== 1) out.push(`${shape.path.join(".")}: the getter answers ${node.sx}`);
		}
		return out;
	};

	describe.each(Object.entries(WHO))("%s", (whoName, who) => {
		const wanted = (suffix) => (shape, member) => {
			if (who.guest) return NOT_OWNED;
			if (member !== "d") return DENIED;
			return shape.covered && suffix !== ":call" ? DENIED : "ok";
		};

		describe.each(SUFFIXES)("a deny %j on the object holding the member", (suffix) => {
			let api;
			beforeAll(async () => {
				const rules = [
					...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
					...SHAPES.map(({ path }) => ({ caller: who.caller, target: path.join(".") + suffix, effect: "deny" }))
				];
				api = await boot(rules);
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				expect((await differences(api, who, wanted(suffix), FLOWS[flowName])).join("\n")).toBe("");
			});

			it("leaves the getters and setters on the instance", async () => {
				expect((await changed(api)).join("\n")).toBe("");
			});
		});

		describe("policy deny, with the caller let through and a deny on the object", () => {
			let api;
			beforeAll(async () => {
				const rules = [
					{ caller: who.caller, target: "slothlet.**", effect: "allow" },
					{ caller: who.caller, target: "m.**", effect: "allow" },
					...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
					...SHAPES.map(({ path }) => ({ caller: who.caller, target: path.join("."), effect: "deny" }))
				];
				api = await boot(rules, "deny");
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				expect((await differences(api, who, wanted(""), FLOWS[flowName])).join("\n")).toBe("");
			});

			it("leaves the getters and setters on the instance", async () => {
				expect((await changed(api)).join("\n")).toBe("");
			});
		});

		// An allow on a member beneath the deny lifts the deny for that member's own path: the data member is writable, but a
		// getter or setter still takes the right to call the object that holds it.
		describe("an allow on each member beneath the deny of the object", () => {
			let api;
			beforeAll(async () => {
				const rules = [
					...(who.grant ? [{ caller: who.caller, target: "m.**:write", effect: "allow" }] : []),
					...SHAPES.map(({ path }) => ({ caller: who.caller, target: path.join("."), effect: "deny" })),
					...SHAPES.flatMap(({ path }) => MEMBERS.map((member) => ({ caller: who.caller, target: [...path, member].join("."), effect: "allow" })))
				];
				api = await boot(rules);
			});
			afterAll(async () => {
				await api?.shutdown?.();
			});

			it.each(Object.keys(FLOWS))("%s", async (flowName) => {
				const want = (shape, member) => (who.guest ? NOT_OWNED : member === "d" ? "ok" : DENIED);
				expect((await differences(api, who, want, FLOWS[flowName])).join("\n")).toBe("");
			});

			it("leaves the getters and setters on the instance", async () => {
				expect((await changed(api)).join("\n")).toBe("");
			});
		});
	});

	// The host is not held to the rules written for modules: it removes a getter and its object loses it.
	describe("the host", () => {
		it.each(SHAPES)("removes a getter of $name", async (shape) => {
			const api = await boot([{ caller: "m.act.**", target: shape.path.join("."), effect: "deny" }]);
			try {
				const node = await shapeNode(api, shape);
				expect(delete node.sx).toBe(true);
				expect("sx" in node).toBe(false);
			} finally {
				await api.shutdown();
			}
		});
	});
});
