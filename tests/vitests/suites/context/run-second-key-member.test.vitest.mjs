/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-second-key-member.test.vitest.mjs
 *	@Date: 2026-12-27T20:00:00-08:00 (1798430400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:00:00-08:00 (1798430400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member of a function or a class held at a second key is a key like the one that holds it: it is read,
 * written, described, listed, closed and called by the rules on its path at the key, as outside a run.
 *
 * Fixtures: `api_tests/api_test_run_key_member`.
 * @module tests/vitests/suites/context/run-second-key-member
 */

import path from "node:path";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_key_member");
const PD = "!PERMISSION_DENIED";

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

// Where the key is stored and the module works on it. The first is the twin every row compares with.
const WHERE = {
	outside: (api, store, make) => (store(api), make(api)),
	"in a run": (api, store, make) => api.slothlet.context.run.self({}, async (v) => (store(v), await make(v))),
	"in a nested run": (api, store, make) =>
		api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, async (v) => (store(v), await make(v))))
};

// What a row's `outside` holds when outside a run answers something else, or is not the twin of the row.
const NOT_A_TWIN = Symbol("not a twin");

const boot = async (config, denied, extra = {}) => {
	const permissions =
		denied === null
			? {}
			: {
					permissions: {
						mode: "on",
						policy: "allow",
						rules: [
							{ caller: "caller.**", target: "**:write", effect: "allow" },
							{ caller: "other.**", target: "**:write", effect: "allow" },
							...denied.map((target) => ({ caller: "caller.**", target, effect: "deny" }))
						]
					}
				};
	const api = await slothlet({
		base: path.join(ROOT, "api"),
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...permissions,
		...extra
	});
	await api.data.ready();
	return api;
};

const each = (denied) => denied.map((targets) => [targets === null ? "permissions off" : targets.join() || "no rule", targets]);

// [leaf, what the module does, the answer in a run, the answer outside when it differs]
const ROWS = [
	{
		name: "a change to a member",
		denied: [["x.**:write"], ["x.sub.**:write"]],
		rows: [
			["fn", "write", PD],
			["fn", "define", PD],
			["fn", "delete", PD],
			["fn", "add", PD]
		]
	},
	{
		name: "a change to a member with no rule on it",
		denied: [[], ["y:call"]],
		rows: [
			["fn", "write", "made"],
			["fn", "add", "made"]
		]
	},
	{
		name: "a member read through",
		denied: [["x.**:call"], ["x.sub:call"]],
		rows: [
			["fn", "write and read", PD],
			["fn", "String", PD],
			["fn", "bind", PD],
			["listed", "push", PD],
			["fn", "sub.n", PD],
			["fn", "sub()", PD],
			["fn", "handed call", PD],
			["fn", "handed object", PD],
			["fn", "handed y", 2],
			["fn", "y()", PD],
			["fn", "freeze, sub()", PD],
			["fn", "freeze sub", PD],
			["fn", "described", PD, 2],
			["fn", "described kept", PD, 2],
			["fn", "await sub", "function"]
		]
	},
	{
		name: "a call of the key",
		denied: [["x:call"]],
		rows: [
			["fn", "described", PD, 2],
			["fn", "freeze, sub()", PD],
			["fn", "y()", 2],
			["fn", "got()", 7],
			["Klass", "Inner", "inner"],
			["Klass", "Inner instanceof", true],
			["Klass", "extends Inner", "inner"],
			["Klass", "described static", "undefined"],
			["own", "me()", 1],
			["box", "json", PD]
		]
	},
	{
		name: "a member read under a rule on a third key",
		denied: [["y:call"]],
		rows: [
			["fn", "y read", PD],
			["fn", "y.deep()", PD]
		]
	},
	{
		name: "a call of the key and below",
		denied: [["x.**:call"], ["x:call", "x.**:call"]],
		rows: [
			["box", "json", PD],
			["arr", "json", PD],
			["arr", "el()", PD],
			["own", "me()", PD, 1],
			["fn", "y()", PD]
		]
	},
	{
		name: "a box under a rule on the key alone",
		denied: [["x"]],
		rows: [
			["box", "json", PD],
			["fn", "described", PD, 2]
		]
	},
	{
		name: "a member read at the key, under the key's own rule only",
		denied: [["x.sub:call"]],
		rows: [
			["fn", "y read", 1, NOT_A_TWIN],
			["fn", "y.deep()", 3, NOT_A_TWIN],
			["fn", "handed key", 2],
			["fn", "inspect sub name", "[Function: sub]", "[Function: sub] { top: [Setter] }"]
		]
	},
	{
		name: "what a member holds, under a read deny",
		denied: [["x.**:read"]],
		rows: [
			["fn", "spread", false],
			["fn", "u", "undefined"],
			["fn", "sub.u", "undefined"],
			["fn", "sub.top", "undefined"],
			["box", "u", "undefined"],
			["fn", "names", ["sub", "bound sub", [true, true, true, false]]],
			["fn", "inspect", false],
			["fn", "inspect sub", false],
			["fn", "handed read", PD],
			["own", "me.n", PD, 1]
		]
	},
	{
		name: "a member of a function that holds itself",
		denied: [["x.me:call"]],
		rows: [["own", "me()", PD, NOT_A_TWIN]]
	},
	{
		name: "a getter's function",
		denied: [["x.got:call"]],
		rows: [["fn", "got.n", PD]]
	},
	{
		name: "a member of an array element",
		denied: [["x.2:call"]],
		rows: [["arr", "el.n", 1]]
	},
	{
		name: "a frozen function",
		denied: [["x.sub:call"], ["x.**:call"]],
		rows: [["still", "sub()", PD, NOT_A_TWIN]]
	},
	{
		name: "a frozen function under a read deny",
		denied: [["x.**:read"]],
		rows: [
			["still", "keys", PD, NOT_A_TWIN],
			["still", "frozen", PD, NOT_A_TWIN]
		]
	},
	{
		name: "a frozen class",
		denied: [null, []],
		rows: [
			["Still", "new instanceof", true],
			["Klass", "freeze, new instanceof", true]
		]
	},
	{
		name: "a member written through a third key",
		denied: [["x.sub.**:write"]],
		rows: [
			["fn", "y write", [7, 7, 7]],
			["fn", "direct write", PD]
		]
	},
	{
		name: "a member stored under a third key, with no rule on it",
		denied: [null, []],
		rows: [
			["fn", "y write", [7, 7, 7], NOT_A_TWIN],
			["fn", "identity", [true, true, false], NOT_A_TWIN]
		]
	},
	{
		name: "a member the module redefined",
		denied: [["x:call"], ["x.sub:call"], ["x.**:call"], []],
		rows: [
			["fn", "redefine sub()", 8],
			["fn", "redefine, handed", 8],
			["fn", "redefine sub.n", 1],
			["fn", "assign sub()", 8]
		]
	},
	{
		name: "a function the module put at a member",
		denied: [["x:call"], []],
		rows: [["fn", "redefine own function", 8]]
	},
	{
		name: "a function the module put at a member, under its path",
		denied: [["x.sub:call"], ["x.**:call"]],
		rows: [["fn", "redefine own function", PD]]
	},
	{
		name: "a value fixed at the key",
		denied: [null],
		rows: [["fn", "fix ob", 1]]
	},
	{
		name: "a member fixed at the key",
		denied: [null, []],
		rows: [["fn", "fix sub", 2]]
	},
	{
		name: "a member fixed at the key with a new value",
		denied: [[]],
		rows: [["fn", "fix sub anew", "!PERMISSION_MEMBER_FIXED_OBJECT"]]
	}
];

describe.each(CONFIGS)("a member of what a second key holds ($mode, $runtime)", (config) => {
	describe.each(ROWS)("$name", ({ denied, rows }) => {
		describe.each(each(denied))("with %s denied", (_name, targets) => {
			it.each(rows)("answers %s, %s", async (leaf, op, answer, outside = answer) => {
				for (const [where, at] of Object.entries(WHERE)) {
					if (where === "outside" && outside === NOT_A_TWIN) continue;
					const api = await boot(config, targets);
					const got = await at(
						api,
						(v) => void (v.x = v.data[leaf]),
						(v) => v.caller.op(op)
					);
					expect(got, where).toStrictEqual(where === "outside" ? outside : answer);
					await api.slothlet.shutdown();
				}
			});
		});
	});

	// `Reflect.ownKeys` of a member, the keys of a member handed to another module and of the module's own read, and a
	// description of one, as outside a run.
	describe.each(each([["x.**:call"], ["x.**:read"], ["x.sub.**:read"], ["x.sub.top:read"]]))("with %s denied", (_name, targets) => {
		it.each(["own keys", "keys sub", "handed keys"])("answers %s as outside a run", async (op) => {
			const got = [];
			for (const at of Object.values(WHERE)) {
				const api = await boot(config, targets);
				got.push(
					await at(
						api,
						(v) => void (v.x = v.data.fn),
						(v) => v.caller.op(op)
					)
				);
				await api.slothlet.shutdown();
			}
			expect(got[1]).toStrictEqual(got[0]);
			expect(got[2]).toStrictEqual(got[0]);
			if (op === "handed keys" && targets[0] !== "x.**:call") expect(got[0]).toBe(true);
		});
	});

	// The key closed once the run holds it, then the node's own path read, and the reverse.
	describe.each(each([[], ["x.sub:call"], ["x.**:read"]]))("closing the key with %s denied", (_name, targets) => {
		it.each([
			["freeze", Object.freeze],
			["seal", Object.seal]
		])("%s of the key leaves the node's own path as it was", async (_close, close) => {
			const api = await boot(config, targets);
			const got = await api.slothlet.context.run.self({}, async (v) => {
				v.x = v.data.fn;
				close(v.x);
				return [v.data.fn.sub(), v.data.fn.sub.n, Object.keys(v.data.fn).includes("sub")];
			});
			expect(got).toStrictEqual([2, 1, true]);
			await api.slothlet.shutdown();
		});

		it.each([
			["freeze", Object.freeze],
			["seal", Object.seal]
		])("%s of the node's own path leaves the key's rules in place", async (_close, close) => {
			const api = await boot(config, targets);
			const got = await api.slothlet.context.run.self({}, async (v) => {
				v.x = v.data.fn;
				close(v.data.fn);
				return v.caller.op("sub()");
			});
			expect(got).toBe(targets[0] === "x.sub:call" ? PD : 2);
			await api.slothlet.shutdown();
		});
	});

	// A run nested in a run closes the key it stored after a mount.
	describe.each([1, 2])("closing the key %i runs deep after a mount", (levels) => {
		const deep = (api, work) => {
			const open = (left) => api.slothlet.context.run.self({}, left === 0 ? work : () => open(left - 1));
			return open(levels);
		};

		it.each([
			["freeze", Object.freeze, false],
			["seal", Object.seal, false],
			["preventExtensions", Object.preventExtensions, false],
			["setPrototypeOf", (value) => Object.setPrototypeOf(value, Object.create(Function.prototype)), true]
		])("%s is made, before the key is stored or after", async (_name, close, extensible) => {
			for (const when of ["before", "after"]) {
				const api = await boot(config, []);
				const got = await deep(api, async (v) => {
					if (when === "before") await v.slothlet.api.add("zz", path.join(ROOT, "mounted"));
					v.x = v.data.fn;
					if (when === "after") await v.slothlet.api.add("zz", path.join(ROOT, "mounted"));
					close(v.x);
					return [Object.isExtensible(v.x), v.x(), v.x.sub(), v.data.fn.sub()];
				});
				expect(got, when).toStrictEqual([extensible, 1, 2, 2]);
				expect(Object.isExtensible(api.data.fn)).toBe(true);
				await api.slothlet.shutdown();
			}
		});

		it("a partial run nested in the run freezes it too", async () => {
			const api = await boot(config, []);
			const got = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: () => {
					api.x = api.data.fn;
					Object.freeze(api.x);
					return api.x.sub();
				}
			});
			expect(got).toBe(2);
			await api.slothlet.shutdown();
		});
	});

	// A file that has not loaded, held at the key and never awaited.
	it.runIf(config.mode === "lazy")("refuses a member of an unloaded file that was never awaited", async () => {
		const api = await boot(config, ["x.sub:call"]);
		const got = await api.slothlet.context.run.self({}, async (v) => {
			v.x = v.z.deep.g;
			return v.caller.op("sub()");
		});
		expect(got).toBe(PD);
		await api.slothlet.shutdown();
	});

	// Hooks on the key's path run as hooks on the node's own path do.
	describe.each([
		["permissions off", null],
		["no rule", []]
	])("hooks with %s", (_name, targets) => {
		const HOOKS = [
			["before", "x.sum:before", undefined],
			["after", "x.sum:after", ({ result }) => result * 2],
			["always", "x.sum:always", undefined],
			["around", "x.sum:around", ({ next, args }) => next([args[0] + 100, args[1]]) + 1],
			["before with other arguments", "x.sum:before", () => [10, 20]],
			["all paths", "**:before", undefined]
		];

		it.each(HOOKS)("%s runs as outside a run", async (_type, type, handler) => {
			const got = [];
			for (const at of Object.values(WHERE)) {
				const api = await boot(config, targets, { hook: true });
				const seen = [];
				api.slothlet.hook.on(
					type,
					(context) => {
						if (/^(x|data\.fn)\./.test(context.path)) seen.push(context.path);
						return handler?.(context);
					},
					{ id: "h" }
				);
				const result = await at(
					api,
					(v) => void (v.x = v.data.fn),
					(v) => v.caller.op("sum()")
				);
				got.push([result, seen]);
				await api.slothlet.shutdown();
			}
			expect(got[1]).toStrictEqual(got[0]);
			expect(got[2]).toStrictEqual(got[0]);
		});
	});
});
