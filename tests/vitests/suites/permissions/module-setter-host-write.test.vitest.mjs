/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-setter-host-write.test.vitest.mjs
 *	@Date: 2026-12-23T19:00:00-08:00 (1798081200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T19:00:00-08:00 (1798081200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module's setter writes follows the module's rules when the host writes the setter, at every depth of runs.
 *
 * @description
 * Fixture (written at run time): the module `data` exports an object with a setter that writes the object's own member, one
 * that writes through a function of the same file, a class instance whose prototype holds such a setter, and an array with
 * one of its own, plus a plain object `free` with no setter. The host writes each setter on the plain api, in a `run.self`,
 * in a `run.self` nested in another and in a partial scope. The class instance's and the array's setters run with the module's
 * own object as `this` outside a full run, so what they change there is no api write: they are written on the plain api and in
 * a partial scope, under the rule sets that do not cover the module.
 *
 * Expected answers come from `docs/PERMISSIONS.md` ("a getter or setter of an object a module exports runs as that module"
 * and "Host code (no module executing) is never subject to write rules"): the host's assignment is not refused, but what the
 * setter's body writes to the api is the module's write, so a write rule that covers the module refuses it with
 * `PERMISSION_DENIED` and the value is unchanged. A rule that denies only another caller, or no rule, leaves the write alone and it lands. The host's
 * own writes of members that have no setter are accepted under the same deny, in and outside runs.
 * @module tests/vitests/suites/permissions/module-setter-host-write
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-setter-host-write");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const OTHER = path.join(ROOT, "other");

const DATA_MJS = `import { self } from "@cldmv/slothlet/runtime";
let seen = 0;
export function peek() {
	return seen;
}
export function writeFromModule(value) {
	Object.getOwnPropertyDescriptor(self.data.obj, "own").set.call(self.data.obj, value);
}
function writeIt(node, key, value) {
	node[key] = value;
}
export const obj = {
	store: 1,
	hstore: 1,
	set own(value) {
		this.store = value;
	},
	set helper(value) {
		writeIt(this, "hstore", value);
	},
	set outside(value) {
		seen = value;
	},
	set internal(value) {
		this.____slothletInternal = value;
	},
	get touch() {
		this.store = 2;
		return 1;
	}
};
class Holder {
	store = 1;
	set q(value) {
		this.store = value;
	}
}
export const inst = new Holder();
export const arr = Object.defineProperty([1], "own", {
	set(value) {
		this.store = value;
	},
	enumerable: true,
	configurable: true
});
arr.store = 1;
export const free = { v: 1, gone: 1 };
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, DATA, OTHER]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(DATA, "data.mjs"), DATA_MJS);
	writeFileSync(path.join(OTHER, "other.mjs"), "export function ping() {\n\treturn 1;\n}\n");
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * What a write gave, or the code it threw.
 * @param {function(): *} fn - The write.
 * @returns {string} `"ok"`, or the code of what it threw.
 */
function codeOf(fn) {
	try {
		fn();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

/** The setters of a plain object, which write the api node: the title, the write, and what the setter changes. */
const NODE_SHAPES = [
	["a setter of a plain object", (view, v) => (view.data.obj.own = v), (view) => view.data.obj.store],
	["a setter that writes through a function of its own module", (view, v) => (view.data.obj.helper = v), (view) => view.data.obj.hstore]
];

/** The setters that change the module's own object outside a full run, in the same form. */
const OBJECT_SHAPES = [
	["a setter on a class prototype", (view, v) => (view.data.inst.q = v), (view) => view.data.inst.store],
	["a setter of an array", (view, v) => (view.data.arr.own = v), (view) => view.data.arr.store]
];

/** The rule sets: whether the setter's write is refused. */
const RULE_SETS = [
	["a write deny for every caller", [{ caller: "**", target: "data.**:write", effect: "deny" }], true],
	["a write deny for the module's own callers", [{ caller: "data.**", target: "data.**:write", effect: "deny" }], true],
	["a write deny for another caller only", [{ caller: "other.**", target: "data.**:write", effect: "deny" }], false],
	["no rule", [], false]
];

describe.each([
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
])("the host writes a module's setter %s/%s/%s", (runtime, mode, attribution) => {
	describe.each(RULE_SETS)("under %s", (_title, rules, refused) => {
		let api;
		let next = 10;

		beforeAll(async () => {
			api = await slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules, caller: { attribution } }
			});
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("other", OTHER);
			await api.other.ping();
			await api.data.obj;
			await api.data.inst;
			await api.data.arr;
			await api.data.free;
			await api.data.peek;
		});
		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		const PLACES = [
			["on the plain api", (write) => write(api)],
			["in a run.self", (write) => api.slothlet.context.run.self({}, (view) => write(view))],
			[
				"in a run.self nested in another",
				(write) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => write(view)))
			],
			["in a partial scope", (write) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn: (view) => write(view ?? api) })]
		];

		describe.each(PLACES)("%s", (_where, from) => {
			const outsideRuns = _where === "on the plain api" || _where === "in a partial scope";
			const shapes = !refused && outsideRuns ? [...NODE_SHAPES, ...OBJECT_SHAPES] : NODE_SHAPES;

			it.each(shapes)(`${refused ? "refuses" : "lands"} %s`, async (_name, write, read) => {
				const value = next++;
				const seen = await from((view) => {
					const before = read(view);
					return { before, code: codeOf(() => write(view, value)), held: read(view) };
				});
				expect(seen).toEqual({ before: seen.before, code: refused ? "PERMISSION_DENIED" : "ok", held: refused ? seen.before : value });
			});
		});

		describe.each(PLACES)("%s", (_where, from) => {
			it.each([
				["on the node", (view, v) => (view.data.obj.outside = v)],
				["through an object inheriting from the node", (view, v) => (Object.create(view.data.obj).outside = v)]
			])("accepts a setter whose body writes no api member, written %s", async (_name, write) => {
				const value = next++;
				const code = await from((view) => codeOf(() => write(view, value)));
				expect({ code, seen: api.data.peek() }).toEqual({ code: "ok", seen: value });
			});

			it("refuses a setter body's write of slothlet's own keys", async () => {
				const code = await from((view) => codeOf(() => (view.data.obj.internal = {})));
				expect(code).toBe("PERMISSION_DENIED");
			});
		});

		if (refused) {
			describe.each(PLACES)("%s", (_where, from) => {
				it("refuses a write through the setter the node's description reports, from the host and from the module", async () => {
					const seen = await from((view) => {
						const set = Object.getOwnPropertyDescriptor(view.data.obj, "own").set;
						const before = view.data.obj.store;
						return {
							before,
							host: codeOf(() => set.call(view.data.obj, 3)),
							module: codeOf(() => view.data.writeFromModule(4)),
							held: view.data.obj.store
						};
					});
					expect(seen).toEqual({ before: seen.before, host: "PERMISSION_DENIED", module: "PERMISSION_DENIED", held: seen.before });
				});

				it("refuses the write a getter makes when the host reads it", async () => {
					const seen = await from((view) => {
						const before = view.data.obj.store;
						return { before, code: codeOf(() => void view.data.obj.touch), held: view.data.obj.store };
					});
					expect(seen).toEqual({ before: seen.before, code: "PERMISSION_DENIED", held: seen.before });
				});

				it("reports a denial for the refused write of a setter's body", async () => {
					const denied = [];
					const listener = (event) => denied.push(event.target);
					api.slothlet.lifecycle.on("permission:denied", listener);
					try {
						await from((view) => codeOf(() => (view.data.obj.own = 3)));
					} finally {
						api.slothlet.lifecycle.off("permission:denied", listener);
					}
					expect(denied.length).toBeGreaterThan(0);
				});

				it("accepts the host's own writes of members that have no setter", async () => {
					const seen = await from((view) => {
						const sym = Symbol("added");
						const free = view.data.free;
						return {
							data: codeOf(() => (free.v = 5)),
							symbol: codeOf(() => (free[sym] = 6)),
							added: codeOf(() => (free.fresh = 7)),
							removed: codeOf(() => delete free.gone),
							defined: codeOf(() => Object.defineProperty(free, "defined", { value: 8, enumerable: true, configurable: true })),
							held: [free.v, free[sym], free.fresh, free.gone, free.defined]
						};
					});
					expect(seen).toEqual({ data: "ok", symbol: "ok", added: "ok", removed: "ok", defined: "ok", held: [5, 6, 7, undefined, 8] });
				});
			});
		}
	});
});
