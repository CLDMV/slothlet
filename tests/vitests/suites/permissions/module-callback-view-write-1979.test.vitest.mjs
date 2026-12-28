/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-callback-view-write-1979.test.vitest.mjs
 *	@Date: 2026-12-21T19:27:24-08:00 (1797910044)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:39:43-08:00 (1798058383)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code a module supplies and the host runs — a leaf callback the host calls inside the host's
 * `run.self`, a closure the module handed out, one nested in data it returned, its own leaf function handed out
 * as it is — writes through the view or api it is handed as that module: held to the module's rules, so a rule
 * denying it writes refuses the write (`PERMISSION_DENIED`) and nothing lands, and a rule granting them lets it
 * through, with the value read back through the view the write was made through. Reads through the same view
 * follow the read rules. The host's own callback writing through its own view, or through `api`
 * inside its run, is never refused; a `run.self` a module opens is that module's own, held to its rules, inside
 * a host-opened run included. Two modules in one instance write each by their own rules, whoever wrote first,
 * inside runs and out, and with two runs open at once; a callback that picks up after awaits writes as its own
 * module. A view the host keeps from its run is not a module's way in once the run has ended. With the
 * permission system off nothing is checked and every write lands.
 *
 * Fixture (written at run time): `api/math.mjs`; `datamod/obj.mjs` mounted under `data` (member `obj`); `guest/`
 * mounted under `guest`, which hands out its leaf callback, a closure, a closure nested in returned data, and its
 * own file-level leaf function; `ga/` and `gb/` mounted under `ga` and `gb`, two more modules in the same
 * instance whose callbacks write and read back through the view or api they are handed.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-callback-view-write-1979");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "datamod");
const GUEST = path.join(ROOT, "guest");
const GA = path.join(ROOT, "ga");
const GB = path.join(ROOT, "gb");

const D = "PERMISSION_DENIED";
const N = "LOOSE_SET_NOT_OWNED";

/**
 * Write a fixture file.
 * @param {string} file - Path under ROOT.
 * @param {string[]} lines - Its lines.
 * @returns {void}
 */
function write(file, lines) {
	writeFileSync(path.join(ROOT, file), lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(DATA, { recursive: true });
	mkdirSync(GUEST, { recursive: true });
	mkdirSync(GA, { recursive: true });
	mkdirSync(GB, { recursive: true });
	write("api/math.mjs", ["export function add(a, b) {", "\treturn a + b;", "}"]);
	write("datamod/obj.mjs", ["export const obj = { x: 0 };"]);
	write("guest/guest.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"const tryIt = (f) => { try { return f(); } catch (e) { return 'ERR:' + (e.code || e.constructor.name); } };",
		"// The issue's shape: a leaf callback the host calls with the view its run.self holds.",
		"export function cb(view) {",
		"\treturn tryIt(() => { view.data.obj.x = 1; return view.data.obj.x; });",
		"}",
		"// A write of the module's own, through its own self (the control a deny is read against).",
		"export function writeOwn() {",
		"\treturn tryIt(() => { self.data.obj.x = 2; return 'wrote'; });",
		"}",
		"// A closure the module hands out as it is.",
		"export function makeCb() {",
		"\treturn (view) => tryIt(() => { view.data.obj.x = 4; return view.data.obj.x; });",
		"}",
		"// A closure nested in data the module returned (nothing wraps it, under either attribution).",
		"export function makeNestedCb() {",
		"\treturn { cb: (view) => tryIt(() => { view.data.obj.x = 7; return view.data.obj.x; }) };",
		"}",
		"// The same, writing a member the node does not hold yet.",
		"export function makeNestedNewCb() {",
		"\treturn { cb: (view) => tryIt(() => { view.data.obj.fresh = 7; return 'wrote'; }) };",
		"}",
		"// A leaf callback that removes a member through the view it is handed.",
		"export function removeCb(view) {",
		"\treturn tryIt(() => { delete view.data.obj.x; return 'wrote'; });",
		"}",
		"// That leaf's function handed out as it is.",
		"export function makeRemoveRef() {",
		"\treturn removeCb;",
		"}",
		"// The module's own leaf function, handed out as it is (file-level code, outside every export).",
		"export function makeLeafRef() {",
		"\treturn leafWriter;",
		"}",
		"function leafWriter(view) {",
		"\treturn tryIt(() => { view.data.obj.x = 8; return view.data.obj.x; });",
		"}",
		"// A read through the view the module is handed (reads follow the read rules).",
		"export function readCb(view) {",
		"\treturn tryIt(() => view.data.obj.x);",
		"}",
		"// That read, handed out as a closure.",
		"export function makeReadCb() {",
		"\treturn (view) => tryIt(() => view.data.obj.x);",
		"}",
		"// A run.self the module opens itself, writing data through the view it is handed there.",
		"export function openSelfWrite() {",
		"\treturn self.slothlet.context.run.self({}, (view) => tryIt(() => { view.data.obj.x = 5; return view.data.obj.x; }));",
		"}",
		"// A run.self the module opens inside a run the host opened, writing through its own view there.",
		"export function openSelfInside(view) {",
		"\treturn self.slothlet.context.run.self({}, (own) => tryIt(() => { own.data.obj.x = 9; return own.data.obj.x; }));",
		"}",
		""
	]);
	// A second and a third module in one instance, for the rows where one module's write must not
	// decide how the other's is checked: each hands out code nothing wraps — a closure nested in
	// data, and its own file-level function — which writes its own value and reads it back through
	// the view or api it is handed.
	const moduleLines = (value) => [
		"const tryIt = (f) => { try { return f(); } catch (e) { return 'ERR:' + (e.code || e.constructor.name); } };",
		"// A closure nested in data the module returns (nothing wraps it, under either attribution).",
		"export function makeNestedCb() {",
		"\treturn { cb: (view) => tryIt(() => { view.data.obj.x = " + value + "; return view.data.obj.x; }) };",
		"}",
		"// An async one that picks up after awaits, nested in data as well.",
		"export function makeNestedAcb() {",
		"\treturn { cb: async (view) => { await null; await new Promise((r) => setImmediate(r)); return tryIt(() => { view.data.obj.x = " +
			value +
			"; return view.data.obj.x; }); } };",
		"}",
		"// The module's own file-level function, handed out as it is.",
		"export function makeLeafRef() {",
		"\treturn leafWriter;",
		"}",
		"function leafWriter(view) {",
		"\treturn tryIt(() => { view.data.obj.x = " + value + "; return view.data.obj.x; });",
		"}",
		""
	];
	write("ga/ga.mjs", moduleLines(1));
	write("gb/gb.mjs", moduleLines(2));
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * The outcome `fn` gives, or the code it throws with.
 * @param {Function} fn - The call.
 * @returns {Promise<*>} The outcome.
 */
async function codeOf(fn) {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error);
	}
}

const COMBOS = [
	["async", "eager", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "precise"],
	["async", "lazy", "fast"],
	["live", "eager", "precise"],
	["live", "eager", "fast"],
	["live", "lazy", "precise"],
	["live", "lazy", "fast"]
];

describe.each(COMBOS)(
	"a module's code the host runs writes as that module — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		/**
		 * Make an instance with `data` and `guest` mounted and the given write rules.
		 * @param {Array<object>} [rules=[]] - The rules.
		 * @returns {Promise<object>} The instance.
		 */
		async function makeApi(rules = []) {
			return slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: { mode: "on", policy: "allow", caller: { attribution }, rules }
			});
		}

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		let api;

		it("a leaf callback the host calls in its run.self is refused under a deny on the module's writes", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => api.guest.cb(v)));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});

		it("a closure the module handed out writes through the host's view as that module", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const closure = await codeOf(() => api.guest.makeCb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => closure(v)));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});

		it("a closure nested in data the module returned writes through the host's view as that module", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const nested = await codeOf(() => api.guest.makeNestedCb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => nested.cb(v)));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});

		it("the module's own leaf function handed out and called by the host writes as that module", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const leafRef = await codeOf(() => api.guest.makeLeafRef());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => leafRef(v)));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});

		it("the handed-out closure called with the plain api outside a run is refused and lands nothing", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const closure = await codeOf(() => api.guest.makeCb());
			const seen = await codeOf(() => closure(api));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});

		it("the nested closure called with the plain api outside a run is refused and lands nothing", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const nested = await codeOf(() => api.guest.makeNestedCb());
			const seen = await codeOf(() => nested.cb(api));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});

		it("the handed-out closure called with api inside the host's run is refused and lands nothing", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const closure = await codeOf(() => api.guest.makeCb());
			const seen = await codeOf(() => api.slothlet.context.run({}, () => closure(api)));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});

		it("a new member through the view is refused like a write is", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			const nested = await codeOf(() => api.guest.makeNestedNewCb());
			const seen = await codeOf(() => nested.cb(api));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.fresh).toBeUndefined();
		});

		it("a member removed through the view is refused like a write is", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 3;
			const removeRef = await codeOf(() => api.guest.makeRemoveRef());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => removeRef(v)));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(3);
		});

		it("a read through the view by the handed closure follows the read rules", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 3;
			const readClosure = await codeOf(() => api.guest.makeReadCb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => readClosure(v)));
			expect(seen).toBe(3);
		});

		it("a write rule granting the module's writes lets the handed closure write", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "allow" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const closure = await codeOf(() => api.guest.makeCb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => closure(v)));
			expect(seen).toBe(4);
		});

		it("a write rule granting the module's writes lets the nested closure write", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "allow" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const nested = await codeOf(() => api.guest.makeNestedCb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => nested.cb(v)));
			expect(seen).toBe(7);
		});

		it("a write rule granting the module's writes lets its leaf callback write through the view", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "allow" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => api.guest.cb(v)));
			expect(seen).toBe(1);
		});

		it("the host's own callback writing through its own view is not refused", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const seen = await codeOf(() =>
				api.slothlet.context.run.self({}, (v) => {
					v.data.obj.x = 6;
					return v.data.obj.x;
				})
			);
			expect(seen).toBe(6);
		});

		it("the host writing through api inside its run reaches the instance and is not refused", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const seen = await codeOf(() =>
				api.slothlet.context.run({ isolation: "partial" }, () => {
					api.data.obj.x = 6;
					return "wrote";
				})
			);
			expect(seen).toBe("wrote");
			expect(api.data.obj.x).toBe(6);
		});

		it("a run.self the module opens is held to that module's rules", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const seen = await codeOf(() => api.guest.openSelfWrite());
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});

		it("a run.self a module opens inside the host's run is held to that module's rules", async () => {
			api = await makeApi([{ caller: "guest.**", target: "data.**:write", effect: "deny" }]);
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => api.guest.openSelfInside(v)));
			expect(seen).toBe("ERR:" + D);
			expect(api.data.obj.x).toBe(0);
		});
	}
);

describe.each(COMBOS)(
	"with no write rule at all, a module's handed-out code writes only where it owns — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		/**
		 * Make an instance with `data` and `guest` mounted and no rules.
		 * @returns {Promise<object>} The instance.
		 */
		async function makeApi() {
			return slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: { mode: "on", policy: "allow", caller: { attribution } }
			});
		}

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		let api;

		it("the nested closure's write outside the module's tree is not owned", async () => {
			api = await makeApi();
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const nested = await codeOf(() => api.guest.makeNestedCb());
			const seen = await codeOf(() => nested.cb(api));
			expect(seen).toBe("ERR:" + N);
			expect(api.data.obj.x).toBe(0);
		});

		it("the handed-out closure's write outside the module's tree is not owned", async () => {
			api = await makeApi();
			await api.slothlet.api.add("data", DATA);
			await api.slothlet.api.add("guest", GUEST);
			api.data.obj.x = 0;
			const closure = await codeOf(() => api.guest.makeCb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => closure(v)));
			expect(seen).toBe("ERR:" + N);
			expect(api.data.obj.x).toBe(0);
		});
	}
);

const ALLOW_GA_DENY_GB = [
	{ caller: "ga.**", target: "data.**:write", effect: "allow" },
	{ caller: "gb.**", target: "data.**:write", effect: "deny" }
];
const DENY_GA_ALLOW_GB = [
	{ caller: "ga.**", target: "data.**:write", effect: "deny" },
	{ caller: "gb.**", target: "data.**:write", effect: "allow" }
];

describe.each(COMBOS)(
	"two modules' callbacks the host runs write each by its own rules — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		/**
		 * Make an instance with `data`, `ga` and `gb` mounted and the given write rules.
		 * @param {Array<object>} rules - The write rules.
		 * @returns {Promise<object>} The instance.
		 */
		async function makeApi(rules) {
			const instance = await slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: { mode: "on", policy: "allow", caller: { attribution }, rules }
			});
			await instance.slothlet.api.add("data", DATA);
			await instance.slothlet.api.add("ga", GA);
			await instance.slothlet.api.add("gb", GB);
			instance.data.obj.x = 0;
			return instance;
		}

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		let api;

		/**
		 * The value a module's write lands as, from the module that wrote it.
		 * @param {string} of - The module ("ga" or "gb").
		 * @returns {number} The value its callback writes.
		 */
		const writes = (of) => (of === "ga" ? 1 : 2);

		const TWO_MODULE_CONFIGS = [
			["in the host's run, ga writing first", "ga", "gb", ALLOW_GA_DENY_GB, "run"],
			["in the host's run, gb writing first", "gb", "ga", ALLOW_GA_DENY_GB, "run"],
			["in the host's run, ga writing first with ga denied", "ga", "gb", DENY_GA_ALLOW_GB, "run"],
			["in the host's run, gb writing first with ga denied", "gb", "ga", DENY_GA_ALLOW_GB, "run"],
			["with the plain api, ga writing first", "ga", "gb", ALLOW_GA_DENY_GB, "plain"],
			["with the plain api, gb writing first", "gb", "ga", ALLOW_GA_DENY_GB, "plain"],
			["with the plain api, ga writing first with ga denied", "ga", "gb", DENY_GA_ALLOW_GB, "plain"],
			["with the plain api, gb writing first with ga denied", "gb", "ga", DENY_GA_ALLOW_GB, "plain"]
		];

		it.each(TWO_MODULE_CONFIGS)("%s, each write is held to its own module's rules", async (_name, first, second, rules, place) => {
			api = await makeApi(rules);
			const allowed = rules === ALLOW_GA_DENY_GB ? "ga" : "gb";
			const firstNested = await codeOf(() => api[first].makeNestedCb());
			const secondNested = await codeOf(() => api[second].makeNestedCb());
			const seen = { first: null, second: null };
			if (place === "run") {
				await codeOf(() =>
					api.slothlet.context.run.self({}, (v) => {
						seen.first = firstNested.cb(v);
						seen.second = secondNested.cb(v);
						return "ran";
					})
				);
			} else {
				seen.first = await codeOf(() => firstNested.cb(api));
				seen.second = await codeOf(() => secondNested.cb(api));
			}
			expect(seen.first).toBe(first === allowed ? writes(first) : "ERR:" + D);
			expect(seen.second).toBe(second === allowed ? writes(second) : "ERR:" + D);
			if (place === "plain") expect(api.data.obj.x).toBe(writes(allowed));
		});

		it("two runs at once, one writing per module, are each held to their module's rules", async () => {
			api = await makeApi(ALLOW_GA_DENY_GB);
			const gaAcb = await codeOf(() => api.ga.makeNestedAcb());
			const gbAcb = await codeOf(() => api.gb.makeNestedAcb());
			const both = await Promise.all([
				api.slothlet.context.run.self({}, (v) => gaAcb.cb(v)),
				api.slothlet.context.run.self({}, (v) => gbAcb.cb(v))
			]);
			expect(both[0]).toBe(1);
			expect(both[1]).toBe("ERR:" + D);
		});

		it("two runs at once, one writing per module, with ga denied", async () => {
			api = await makeApi(DENY_GA_ALLOW_GB);
			const gaAcb = await codeOf(() => api.ga.makeNestedAcb());
			const gbAcb = await codeOf(() => api.gb.makeNestedAcb());
			const both = await Promise.all([
				api.slothlet.context.run.self({}, (v) => gaAcb.cb(v)),
				api.slothlet.context.run.self({}, (v) => gbAcb.cb(v))
			]);
			expect(both[0]).toBe("ERR:" + D);
			expect(both[1]).toBe(2);
		});

		it("a callback that picks up after awaits writes through the run's view as its module", async () => {
			api = await makeApi(ALLOW_GA_DENY_GB);
			const gaAcb = await codeOf(() => api.ga.makeNestedAcb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => gaAcb.cb(v)));
			expect(seen).toBe(1);
		});

		it("a callback that picks up after awaits is refused when its module's writes are denied", async () => {
			api = await makeApi(DENY_GA_ALLOW_GB);
			const gaAcb = await codeOf(() => api.ga.makeNestedAcb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => gaAcb.cb(v)));
			expect(seen).toBe("ERR:" + D);
		});

		it("a callback that picks up after awaits writes as its module when that module is allowed", async () => {
			api = await makeApi(DENY_GA_ALLOW_GB);
			const gbAcb = await codeOf(() => api.gb.makeNestedAcb());
			const seen = await codeOf(() => api.slothlet.context.run.self({}, (v) => gbAcb.cb(v)));
			expect(seen).toBe(2);
		});

		// On the async runtime a kept view runs the function as the host: its own fix, not this one.
		it.runIf(runtime === "live")("a view the host keeps from its run refuses a denied module's write after the run ended", async () => {
			api = await makeApi(ALLOW_GA_DENY_GB);
			const gbNested = await codeOf(() => api.gb.makeNestedCb());
			let kept = null;
			await codeOf(() =>
				api.slothlet.context.run.self({}, (v) => {
					kept = v;
					return "ran";
				})
			);
			const seen = await codeOf(() => gbNested.cb(kept));
			expect(seen).toBe("ERR:" + D);
		});

		it("a view the host keeps from its run still writes for a module whose writes are allowed", async () => {
			api = await makeApi(ALLOW_GA_DENY_GB);
			const gaNested = await codeOf(() => api.ga.makeNestedCb());
			let kept = null;
			await codeOf(() =>
				api.slothlet.context.run.self({}, (v) => {
					kept = v;
					return "ran";
				})
			);
			const seen = await codeOf(() => gaNested.cb(kept));
			expect(seen).toBe(1);
		});
	}
);

describe("with the permission system off, nothing is checked and every write lands", () => {
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	let api;

	/**
	 * Make an instance with the permission system off.
	 * @param {string} runtime - The runtime.
	 * @param {string} mode - The mode.
	 * @returns {Promise<object>} The instance.
	 */
	async function makeApi(runtime, mode) {
		return slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "disabled" } });
	}

	it("the handed-out closure writes through the plain api", async () => {
		api = await makeApi("async", "eager");
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("guest", GUEST);
		api.data.obj.x = 0;
		const closure = await codeOf(() => api.guest.makeCb());
		const seen = await codeOf(() => closure(api));
		expect(seen).toBe(4);
		expect(api.data.obj.x).toBe(4);
	});

	it("the nested closure writes through the plain api", async () => {
		api = await makeApi("live", "lazy");
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("guest", GUEST);
		api.data.obj.x = 0;
		const nested = await codeOf(() => api.guest.makeNestedCb());
		const seen = await codeOf(() => nested.cb(api));
		expect(seen).toBe(7);
		expect(api.data.obj.x).toBe(7);
	});

	it("the leaf callback writes through the view the host's run.self hands it", async () => {
		api = await makeApi("async", "eager");
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("guest", GUEST);
		api.data.obj.x = 0;
		const seen = await codeOf(() => api.slothlet.context.run.self({ isolation: "partial" }, (v) => api.guest.cb(v)));
		expect(seen).toBe(1);
	});
});
