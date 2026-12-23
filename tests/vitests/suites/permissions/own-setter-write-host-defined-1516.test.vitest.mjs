/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-host-defined-1516.test.vitest.mjs
 *	@Date: 2026-12-23T11:48:23-08:00 (1798055303)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:48:51-08:00 (1798055331)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write a setter makes that the host defined or reached, and the question of who started a setter's write (#1516).
 *
 * @description
 * Fixture `tmp/own-setter-write-host-defined-1516`:
 * - `data/data.mjs` holds a node `obj` with a data member `store` and a setter `own` that writes `this.store`. The host
 *   defines a setter `h` on the node that writes `this.store` too. A rule denies every write under `data.**`.
 * - A setter the host defined, with only the host's own code on the stack, writes as the host does: on the plain api, in a
 *   run the host opened, through an object that inherits from the node, and on a node the host made at the api root, under
 *   `policy: "deny"` as well.
 * - A setter that is a bound built-in of a module's (`Reflect.set` bound to a node another module mounted beneath the
 *   setter's own) leaves no frame of the module's. Written by the module, by another module or by the host, it does not
 *   reach that node, under a deny on the setter's own path, under a deny on the mounted path, and under `policy: "deny"`.
 * - Asking who started a setter's write never refuses it: a function evaluated under a module's file name, while two
 *   instances hold that file, writes the setter's node as any module code does, with no rule in the way.
 *
 * @module tests/vitests/suites/permissions/own-setter-write-host-defined-1516
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-host-defined-1516");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const CFG = path.join(ROOT, "cfg");
const PLUG = path.join(ROOT, "plug");
const GUEST = path.join(ROOT, "guest");
const OTH = path.join(ROOT, "oth");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, DATA, CFG, PLUG, GUEST, OTH]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(
		path.join(DATA, "data.mjs"),
		"export const obj = { store: 1, set own(v) { this.store = v; } };\nexport function ping() {\n\treturn 1;\n}\n"
	);
	writeFileSync(
		path.join(CFG, "cfg.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";
export const obj = { store: 1 };
export function arm() {
	Object.defineProperty(obj, "bound", { set: Reflect.set.bind(Reflect, self.cfg.obj.plug.st, "val"), configurable: true, enumerable: true });
	return 1;
}
export function viaModule(v) {
	self.cfg.obj.bound = v;
}
`
	);
	writeFileSync(path.join(PLUG, "st.mjs"), "export const val = 0;\n");
	writeFileSync(
		path.join(GUEST, "guest.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";
export function ping() {
	return 1;
}
export function viaGuest(v) {
	self.cfg.obj.bound = v;
}
`
	);
	writeFileSync(path.join(OTH, "oth.cjs"), "function mk() {\n\treturn 1;\n}\nmodule.exports = { mk };\n");
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * What a check gave, or the code of what it threw.
 * @param {function(): *} fn - The check.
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

const DENY_DATA = [{ caller: "**", target: "data.**:write", effect: "deny" }];

const CONFIGS = [
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
];

describe.each(CONFIGS)("a setter the host defined %s/%s/%s", (runtime, mode, attribution) => {
	let api;
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Build an instance with the given rules and policy, and mount the data module.
	 * @param {Array<object>} rules - The permission rules.
	 * @param {"allow"|"deny"} [policy="allow"] - The default.
	 * @returns {Promise<object>} The instance.
	 */
	async function make(rules, policy = "allow") {
		api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", policy, rules, caller: { attribution } } });
		await api.slothlet.api.add("data", DATA);
		await api.data.obj;
		return api;
	}

	/**
	 * Define the setter `h` on the data node, as the host's own code.
	 * @returns {void}
	 */
	function defineH() {
		Object.defineProperty(api.data.obj, "h", {
			set(v) {
				this.store = v;
			},
			configurable: true
		});
	}

	const PLACES = [
		["plain", (write) => write(api)],
		["run", (write) => api.slothlet.context.run.self({}, (view) => write(view))],
		["nested", (write) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => write(view)))]
	];

	describe.each(PLACES)("%s", (_where, from) => {
		it("writes the node it is defined on as the host does", async () => {
			await make(DENY_DATA);
			defineH();
			const seen = await from((view) => ({ code: codeOf(() => (view.data.obj.h = 5)), store: view.data.obj.store }));
			expect(seen).toEqual({ code: "ok", store: 5 });
		});

		it("written through an object that inherits from the node, lands on that object", async () => {
			await make(DENY_DATA);
			defineH();
			const seen = await from((view) => {
				const heir = Object.create(view.data.obj);
				const code = codeOf(() => (heir.h = 6));
				return { code, heir: heir.store, node: view.data.obj.store };
			});
			expect(seen).toEqual({ code: "ok", heir: 6, node: 1 });
		});
	});

	describe.each(PLACES.filter(([where]) => where !== "nested"))("%s", (_where, from) => {
		it("on a node the host made at the api root, under policy deny, writes that node", async () => {
			await make([], "deny");
			api.hmb = {
				store: 1,
				set own(v) {
					this.store = v;
				}
			};
			const seen = await from((view) => {
				const direct = codeOf(() => (view.hmb.own = 5));
				const afterDirect = view.hmb.store;
				const described = codeOf(() => Object.getOwnPropertyDescriptor(view.hmb, "own").set.call(view.hmb, 7));
				return { direct, afterDirect, described, store: view.hmb.store };
			});
			expect(seen).toEqual({ direct: "ok", afterDirect: 5, described: "ok", store: 7 });
		});
	});
});

describe.each(CONFIGS)("a module's setter that is a bound built-in %s/%s/%s", (runtime, mode, attribution) => {
	let api;
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	// A write rule that denies the writer the path gives PERMISSION_DENIED; with none that matches, ownership decides
	// (LOOSE_SET_NOT_OWNED), and `policy: "deny"` alone is no rule. The other module does not own `cfg.obj` either, so its
	// write to the setter's own node is refused by ownership before the setter runs.
	const DENIED = { module: "PERMISSION_DENIED", other: "PERMISSION_DENIED", host: "PERMISSION_DENIED", val: 0 };
	const SETUPS = [
		["a deny on the setter's own path", [{ caller: "**", target: "cfg.**:write", effect: "deny" }], "allow", DENIED],
		[
			"a deny on the mounted path",
			[{ caller: "**", target: "cfg.obj.plug.**:write", effect: "deny" }],
			"allow",
			{ module: "PERMISSION_DENIED", other: "LOOSE_SET_NOT_OWNED", host: "PERMISSION_DENIED", val: 0 }
		],
		["policy deny", [], "deny", { module: "LOOSE_SET_NOT_OWNED", other: "LOOSE_SET_NOT_OWNED", host: "LOOSE_SET_NOT_OWNED", val: 0 }]
	];

	it.each(SETUPS)("does not reach a node another module mounted beneath its own, under %s", async (_name, rules, policy, expected) => {
		api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", policy, rules, caller: { attribution } } });
		await api.slothlet.api.add("cfg", CFG);
		await api.cfg.obj;
		await api.slothlet.api.add("cfg.obj.plug", PLUG);
		await api.cfg.obj.plug.st;
		await api.slothlet.api.add("guest", GUEST);
		await api.guest.ping();
		await api.cfg.arm();
		const seen = {
			module: codeOf(() => api.cfg.viaModule(5)),
			other: codeOf(() => api.guest.viaGuest(5)),
			host: codeOf(() => (api.cfg.obj.bound = 5)),
			val: api.cfg.obj.plug.st.val
		};
		expect(seen).toEqual(expected);
	});
});

describe.each([
	["async", "eager"],
	["async", "lazy"]
])("asking who started a setter's write %s/%s", (runtime, mode) => {
	it("refuses nothing: a function evaluated under a module's file name, with two instances holding the file, writes as module code does", async () => {
		/**
		 * Build one instance of the api, with the data module and the file the function is evaluated under.
		 * @returns {Promise<object>} The instance.
		 */
		const build = async () => {
			const instance = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
			await instance.slothlet.api.add("data", DATA);
			await instance.slothlet.api.add("oth", OTH);
			await instance.data.ping();
			await instance.oth.mk();
			return instance;
		};
		const a = await build();
		const b = await build();
		try {
			const write = vm.runInThisContext("(function (node, v) { node.own = v; })", { filename: path.join(OTH, "oth.cjs") });
			const outside = codeOf(() => write(a.data.obj, 5));
			const storeOutside = a.data.obj.store;
			const inside = await a.slothlet.context.run.self({}, (view) => ({
				code: codeOf(() => write(view.data.obj, 6)),
				store: view.data.obj.store
			}));
			expect({ outside, storeOutside, inside }).toEqual({ outside: "ok", storeOutside: 5, inside: { code: "ok", store: 6 } });
		} finally {
			await a.slothlet.shutdown();
			await b.slothlet.shutdown();
		}
	});
});
