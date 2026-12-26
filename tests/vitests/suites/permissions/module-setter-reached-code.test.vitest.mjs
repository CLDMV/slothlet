/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-setter-reached-code.test.vitest.mjs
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
 * @fileoverview What a module's setter reaches is held to the module's rules, whoever's code it is and whenever it runs.
 *
 * @description
 * Fixture (written at run time): the module `data` exports an object whose setters call a function of another file of the
 * module, of another module and of the host, chain through a getter or setter, write themselves again, hand the node to a
 * built-in another module gave, write in a `run.self` or `run()` the setter opens, write after an `await`-like boundary (a
 * microtask, a timer), write a node another module mounted beneath theirs, and call a second instance.
 *
 * Expected answers come from `docs/PERMISSIONS.md`: the setter's body runs as its module, and code it is handed runs under
 * both its supplier and the module, so under a write deny on the module each write is refused and the value is unchanged.
 * A write after the setter returned is still the module's: refused under the deny, accepted with no rule.
 * @module tests/vitests/suites/permissions/module-setter-reached-code
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-setter-reached-code");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const OTHER = path.join(ROOT, "other");
const PLUG = path.join(ROOT, "plug");
const CFG = path.join(ROOT, "cfg");
const LIB = path.join(ROOT, "lib");

const DATA_MJS = `import { self } from "@cldmv/slothlet/runtime";
import { registry } from "../lib/registry.mjs";
function note(write) {
	try {
		write();
		globalThis.__reached.push("ok");
	} catch (error) {
		globalThis.__reached.push(error?.code ?? String(error));
	}
}
export const obj = {
	store: 1,
	gone: 1,
	map: new Map([["a", 1]]),
	set: new Set([1]),
	date: new Date(0),
	bytes: new Uint8Array(2),
	list: [1],
	set unit(v) { registry.get("unit")(this, v); },
	set other(v) { globalThis.__otherPut(this, v); },
	set hosted(v) { globalThis.__hostPut(this, v); },
	set viaGetter(_v) { void this.g; },
	get g() { this.store = 99; return 1; },
	set chain(v) { this.link = v; },
	set link(v) { this.store = v; },
	set again(v) { if (v > 0) this.again = v - 1; else this.store = 77; },
	set viaTool(v) { self.other.tool()(this, { store: v }); },
	set viaProbe(_v) { self.other.probe.read; },
	set viaCall(v) { self.data.writeStore(v); },
	set inRun(v) { self.slothlet.context.run.self({}, (view) => { note(() => { view.data.obj.store = v; }); }); },
	set inScope(v) { self.slothlet.context.run({ k: 1 }, () => { note(() => { self.data.obj.store = v; }); }); },
	set later(v) { Promise.resolve().then(() => note(() => { this.store = v; })); },
	set timed(v) { setTimeout(() => note(() => { this.store = v; }), 5); },
	set beneath(v) { this.plug.val = v; },
	set deeper(v) { this.plug.nest.val = v; }
};
export function writeStore(value) {
	self.data.obj.store = value;
}
`;
const UNITS_MJS = `import { registry } from "../lib/registry.mjs";
export function unit(node, value) { node.store = value; }
registry.set("unit", unit);
`;
const OTHER_MJS = `import { self } from "@cldmv/slothlet/runtime";
globalThis.__otherPut = (node, value) => { node.store = value; };
export function tool() {
	return Object.assign.bind(Object);
}
export const probe = {
	get read() {
		self.data.writeStore(42);
		return 1;
	}
};
`;
const CFG_MJS = `import { self } from "@cldmv/slothlet/runtime";
export const obj = {
	store: 1,
	set across(value) {
		globalThis.__second.cfg.writeStore(value);
	}
};
export function writeStore(value) {
	self.cfg.obj.store = value;
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, DATA, OTHER, PLUG, CFG, LIB]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(LIB, "registry.mjs"), "export const registry = new Map();\n");
	writeFileSync(path.join(DATA, "data.mjs"), DATA_MJS);
	writeFileSync(path.join(DATA, "units.mjs"), UNITS_MJS);
	writeFileSync(path.join(OTHER, "other.mjs"), OTHER_MJS);
	writeFileSync(path.join(PLUG, "plug.mjs"), "export const val = 0;\nexport const nest = { val: 0 };\n");
	writeFileSync(path.join(CFG, "cfg.mjs"), CFG_MJS);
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

/** Wait long enough for the microtask and the timer a setter started. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const DENY = [{ caller: "**", target: "data.**:write", effect: "deny" }];

/** The setters whose own assignment throws what their body was refused. */
const THROWING = ["unit", "other", "hosted", "viaGetter", "chain", "again", "viaTool", "viaProbe", "viaCall"];

/** The changes a host function the setter calls makes to the node. */
const CHANGES = [
	["a data member", (node) => (node.store = 5)],
	["a defined member", (node) => Object.defineProperty(node, "added", { value: 1, configurable: true })],
	["a deleted member", (node) => delete node.gone],
	["an array", (node) => node.list.push(2)]
];
const BUILT_INS = [
	["a Map", (node) => node.map.set("b", 2)],
	["a Set", (node) => node.set.add(2)],
	["a Date", (node) => node.date.setTime(5)],
	["a typed array", (node) => (node.bytes[0] = 5)]
];
const DEPTHS = [0, 8, 60];

describe.each([
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
])("what a module's setter reaches %s/%s/%s", (runtime, mode, attribution) => {
	/**
	 * Make an instance under rules, with every module mounted and loaded.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<object>} The api.
	 */
	async function make(rules) {
		const api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules, caller: { attribution } }
		});
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("other", OTHER);
		await api.slothlet.api.add("data.obj.plug", PLUG);
		await api.data.obj;
		await api.data.writeStore;
		await api.other.tool;
		await api.other.probe;
		await api.data.obj.plug.val;
		return api;
	}

	describe("under a write deny", () => {
		let api;
		beforeAll(async () => {
			api = await make(DENY);
		});
		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis.__hostPut;
			delete globalThis.__otherPut;
			delete globalThis.__reached;
		});

		const PLACES = [
			["on the plain api", (write) => write(api)],
			["in a run.self", (write) => api.slothlet.context.run.self({}, (view) => write(view))],
			[
				"in a run.self nested in another",
				(write) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => write(view)))
			]
		];

		describe.each(PLACES)("%s", (_where, from) => {
			it.each(THROWING)("refuses the write reached through the setter %s", async (setter) => {
				globalThis.__hostPut = (node, value) => {
					node.store = value;
				};
				const seen = await from((view) => ({ code: codeOf(() => (view.data.obj[setter] = 1)), held: view.data.obj.store }));
				expect(seen).toEqual({ code: "PERMISSION_DENIED", held: 1 });
			});

			it.each(["inRun", "inScope", "later", "timed"])("refuses the write the setter %s makes", async (setter) => {
				globalThis.__reached = [];
				const seen = await from(async (view) => {
					view.data.obj[setter] = 7;
					await settle();
					return { reached: globalThis.__reached, held: view.data.obj.store };
				});
				expect(seen).toEqual({ reached: ["PERMISSION_DENIED"], held: 1 });
			});

			it.each([
				["beneath", (obj) => obj.plug.val],
				["deeper", (obj) => obj.plug.nest.val]
			])("refuses the write of a module mounted beneath the setter's node (%s)", async (setter, read) => {
				const seen = await from((view) => ({ code: codeOf(() => (view.data.obj[setter] = 4)), held: read(view.data.obj) }));
				expect(seen).toEqual({ code: "PERMISSION_DENIED", held: 0 });
			});
		});

		/**
		 * Have the setter call a host function that recurses to a depth and then changes the node.
		 * @param {function(object): void} change - The change.
		 * @param {function(function(object): *): *} enter - Calls a function from inside a context.
		 * @returns {Promise<string[]>} The code each depth's write gave.
		 */
		async function sweep(change, enter) {
			const codes = [];
			for (const depth of DEPTHS) {
				await enter((view) => {
					const target = view ?? api;
					const act = (left) => (left > 0 ? act(left - 1) : change(target.data.obj));
					globalThis.__hostPut = () => act(depth);
					codes.push(codeOf(() => (target.data.obj.hosted = 1)));
				});
			}
			return codes;
		}

		const RUNS = [
			["in a run.self", (fn) => api.slothlet.context.run.self({}, fn)],
			["in a run.self nested in another", (fn) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, fn))]
		];
		const OUTSIDE = [
			["on the plain api", (fn) => fn(api)],
			["in a partial scope", (fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn })]
		];

		describe.each(RUNS)("a host function the setter calls, %s", (_where, enter) => {
			it.each([...CHANGES, ...BUILT_INS])("is refused a change to %s at every depth", async (_kind, change) => {
				expect(await sweep(change, enter)).toEqual(DEPTHS.map(() => "PERMISSION_DENIED"));
			});
		});

		describe.each(OUTSIDE)("a host function the setter calls, %s", (_where, enter) => {
			it.each(CHANGES)("is refused a change to %s at every depth", async (_kind, change) => {
				expect(await sweep(change, enter)).toEqual(DEPTHS.map(() => "PERMISSION_DENIED"));
			});
		});
	});

	it("accepts the write a setter makes after it returned, with no rule", async () => {
		const api = await make([]);
		try {
			for (const setter of ["later", "timed"]) {
				globalThis.__reached = [];
				api.data.obj[setter] = 6;
				await settle();
				expect({ reached: globalThis.__reached, held: api.data.obj.store }).toEqual({ reached: ["ok"], held: 6 });
			}
		} finally {
			delete globalThis.__reached;
			await api.slothlet.shutdown();
		}
	});

	it("holds a second instance's rules when a setter of the first calls into it", async () => {
		const options = (rules) => ({
			base: CFG,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules, caller: { attribution } }
		});
		const second = await slothlet(options([{ caller: "**", target: "cfg.**:write", effect: "deny" }]));
		const first = await slothlet(options([]));
		try {
			globalThis.__second = second;
			await first.cfg.obj;
			await second.cfg.obj;
			await second.cfg.writeStore;
			expect(codeOf(() => (first.cfg.obj.across = 3))).toBe("PERMISSION_DENIED");
			expect(second.cfg.obj.store).toBe(1);
		} finally {
			delete globalThis.__second;
			await first.slothlet.shutdown();
			await second.slothlet.shutdown();
		}
	});
});
