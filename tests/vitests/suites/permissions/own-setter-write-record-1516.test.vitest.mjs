/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-record-1516.test.vitest.mjs
 *	@Date: 2026-12-23T04:11:33-08:00 (1798027893)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:48:52-08:00 (1798055332)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write the host's setter makes on its own node is the host's write, in the one call record and store
 * the body runs in (#1516).
 *
 * @description
 * Fixture `tmp/own-setter-write-record-1516`: `data/data.mjs` holds the setters and the module's own helpers, and a
 * guest module whose raw function the setters reach through a global. The rule denies every write under `data.**`.
 *
 * The mark sits on the setter body's own call record, in a WeakMap private to the rules layer, and dies when the
 * synchronous part returns, on a throw too. A write is the host's only when the code making it executes in that record
 * and store, the frames between it and the setter call's entry are code of the setter's own module, and the path is at
 * or under the setter's node. So:
 *
 * - the host's write on the plain api, in a run it opened, and in a run nested inside one, is accepted;
 * - a write in another accessor run, another getter or setter of the node, the setter written again or run again
 *   through its description, a leaf or method of the module the setter calls, host or other-module code the setter
 *   calls, a write after the synchronous part (an `await`, a microtask, a timer), a write inside a `run()` or
 *   `scope()` the body opens, and a write on a node another module owns, stays the module's and is refused;
 * - a host write of the node's own members a rule would refuse — a symbol key, a new key, `delete`,
 *   `defineProperty` — is accepted;
 * - a getter the host reads that writes its own node stays refused: it is a read, not the host's write.
 *
 * Every shape runs on the plain api, in a host `run.self`, and in a run nested inside one, on every mode, runtime and
 * `caller.attribution` value.
 *
 * @module tests/vitests/suites/permissions/own-setter-write-record-1516
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-record-1516");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const GUEST = path.join(ROOT, "guest");

const DATA_MJS = `import { self } from "@cldmv/slothlet/runtime";
import util from "node:util";
function note(fn) { try { fn(); globalThis.__res.push("ok"); } catch (e) { globalThis.__res.push(e?.code ?? String(e)); } }
function localWrite(node, v) { node.store = v; }
function chain(n, node, v) { if (n <= 0) { node.store = v; return; } chain(n - 1, node, v); }
const deprecatedWrite = util.deprecate((node, val) => { node.store = val; }, "d1516");
export const obj = {
	store: 1,
	set own(v) { this.store = v; },
	set nothing(_v) {},
	set viaGet(_v) { void this.g; },
	get g() { this.store = 99; return 1; },
	get touch() { this.store = 2; return 1; },
	set a(v) { this.b = v; },
	set b(v) { this.store = v; },
	set rec(v) { if (v > 0) this.rec = v - 1; else this.store = 77; },
	set recDesc(v) { if (v > 0) Object.getOwnPropertyDescriptor(this, "recDesc").set.call(this, v - 1); else this.store = 77; },
	set recDescSelf(v) { if (v > 0) Object.getOwnPropertyDescriptor(self.data.obj, "recDescSelf").set.call(self.data.obj, v - 1); else self.data.obj.store = 78; },
	set viaHost(v) { globalThis.__hostFn(v); },
	set viaHostDeep(v) { globalThis.__hostDeep(v, 40); },
	set viaLocal(v) { localWrite(this, v); },
	set viaChain(v) { chain(40, this, v); },
	set viaDep(v) { deprecatedWrite(this, v); },
	set viaEval(v) { const write = eval("(node, val) => { node.store = val; }"); write(this, v); },
	set viaOther(v) { globalThis.__guestFn(this, v); },
	set viaModRun(v) { self.slothlet.context.run.self({}, (view) => { note(() => { view.data.obj.store = v; }); }); },
	set viaModRunSync(v) { return self.slothlet.context.run.self({}, (view) => { note(() => { view.data.obj.store = v; }); }); },
	set viaModRunSelf(v) { self.slothlet.context.run.self({}, () => { note(() => { self.data.obj.store = v; }); }); },
	set viaModScope(v) { self.slothlet.context.run({ k: 1 }, () => { note(() => { self.data.obj.store = v; }); }); },
	set viaModView(v) { globalThis.__modView = null; self.slothlet.context.run.self({}, (view) => { globalThis.__modView = view; }); },
	set later(v) { Promise.resolve().then(() => note(() => { this.store = v; })); },
	set laterTimer(v) { setTimeout(() => note(() => { this.store = v; }), 5); },
	set throws(v) { this.store = v; throw new Error("boom"); }
};
export function callDesc(v) { Object.getOwnPropertyDescriptor(self.data.obj, "own").set.call(self.data.obj, v); }
export function writeStore(v) { self.data.obj.store = v; }
class Box { constructor() { this.store = 1; } set put(v) { this.store = v; } }
export const inst = new Box();
`;
const GUEST_MJS = `globalThis.__guestFn = function (node, v) { node.store = v; };
export function ping() { return 1; }
export function callIt(fn, v) { return fn(v); }
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, DATA, GUEST]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(DATA, "data.mjs"), DATA_MJS);
	writeFileSync(path.join(GUEST, "guest.mjs"), GUEST_MJS);
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const DENY = [{ caller: "**", target: "data.**:write", effect: "deny" }];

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

/**
 * The shapes and the answer for each: the setter to write, the value, what the write itself gives, what the
 * node's store holds after, and what the module's own note recorded, when the shape writes through one.
 *
 * @type {Array<[string, number, string, number, (string|undefined)]>}
 */
const SHAPES = [
	// The host's own write, on the plain api and in runs it opened.
	["own", 5, "ok", 5],
	// The setter's own helper of its module's files, direct and 40 frames deep: the body's own code.
	["viaLocal", 14, "ok", 14],
	["viaChain", 16, "ok", 16],
	// Refused: a getter or setter the write runs, the recursion through the node, and through the descriptor —
	// the handoff is used up by the body's own run.
	["viaGet", 1, "PERMISSION_DENIED", 1],
	["a", 5, "PERMISSION_DENIED", 1],
	["rec", 1, "PERMISSION_DENIED", 1],
	["recDesc", 1, "PERMISSION_DENIED", 1],
	["recDescSelf", 1, "PERMISSION_DENIED", 1],
	// Refused: host code and other-module code the body calls, however far down.
	["viaHost", 9, "PERMISSION_DENIED", 1],
	["viaHostDeep", 9, "PERMISSION_DENIED", 1],
	["viaOther", 15, "PERMISSION_DENIED", 1],
	// Refused: a write made through a script of Node's own, and through code compiled by someone else — the eval'd
	// write is a loose set no one can be named for.
	["viaDep", 17, "PERMISSION_DENIED", 1],
	["viaEval", 18, "LOOSE_SET_UNATTRIBUTED", 1],
	// Refused: a run or scope the body opens is the module's, whatever it writes through.
	["viaModRun", 21, "ok", 1, "PERMISSION_DENIED"],
	["viaModRunSync", 21, "ok", 1, "PERMISSION_DENIED"],
	["viaModRunSelf", 22, "ok", 1, "PERMISSION_DENIED"],
	["viaModScope", 23, "ok", 1, "PERMISSION_DENIED"],
	// Refused: after the synchronous part returns, in a microtask or a timer.
	["later", 31, "ok", 1, "PERMISSION_DENIED"],
	["laterTimer", 36, "ok", 1, "PERMISSION_DENIED"]
];

/**
 * The shapes whose write is accepted, and what each gives: a write that goes through reports no denial. Each is a
 * function of the view the host writes through, and the code its own write answers.
 *
 * @type {Array<[string, function(object): string, string]>}
 */
const ACCEPTED = [
	["own", (view) => codeOf(() => (view.data.obj.own = 5)), "ok"],
	["viaLocal", (view) => codeOf(() => (view.data.obj.viaLocal = 14)), "ok"],
	["viaChain", (view) => codeOf(() => (view.data.obj.viaChain = 16)), "ok"],
	["a setter that throws after its write", (view) => codeOf(() => (view.data.obj.throws = 35)), "boom"],
	["class prototype setter", (view) => codeOf(() => (view.data.inst.put = 7)), "ok"],
	["symbol key", (view) => codeOf(() => (view.data.obj[Symbol.for("own-setter-write-record-1516")] = 51)), "ok"],
	["new key", (view) => codeOf(() => (view.data.obj.fresh = 52)), "ok"],
	[
		"delete",
		(view) => {
			view.data.obj.fresh = 52;
			return codeOf(() => {
				delete view.data.obj.fresh;
			});
		},
		"ok"
	],
	[
		"defineProperty",
		(view) => codeOf(() => Object.defineProperty(view.data.obj, "defined", { value: 53, enumerable: true, configurable: true })),
		"ok"
	],
	["host descriptor call", (view) => codeOf(() => Object.getOwnPropertyDescriptor(view.data.obj, "own").set.call(view.data.obj, 32)), "ok"]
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
])("own setter write record %s/%s/%s", (runtime, mode, attribution) => {
	let api;
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis.__hostFn;
		delete globalThis.__hostDeep;
		delete globalThis.__modView;
		delete globalThis.__res;
	});

	/**
	 * Build the instance, mount the modules, and set the host's functions and the note list up.
	 * @returns {Promise<object>} The instance.
	 */
	async function make() {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY, caller: { attribution } }
		});
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("guest", GUEST);
		await api.data.obj;
		await api.guest.ping();
		globalThis.__res = [];
		globalThis.__hostFn = (v) => {
			api.data.obj.store = v;
		};
		globalThis.__hostDeep = function deep(v, n) {
			if (n <= 0) {
				api.data.obj.store = v;
				return;
			}
			deep(v, n - 1);
		};
		return api;
	}

	it("cold first load: the host's setter write before the node loads is accepted", async () => {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY, caller: { attribution } }
		});
		await api.slothlet.api.add("data", DATA);
		globalThis.__res = [];
		const code = codeOf(() => (api.data.obj.own = 41));
		await api.data.obj;
		await new Promise((resolve) => setTimeout(resolve, 5));
		const recCode = codeOf(() => (api.data.obj.recDesc = 1));
		expect({ code, store: api.data.obj.store, recCode }).toEqual({ code: "ok", store: 41, recCode: "PERMISSION_DENIED" });
	});

	it("cold first load: the accepted write reports no permission:denied", async () => {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY, caller: { attribution } }
		});
		await api.slothlet.api.add("data", DATA);
		const denied = [];
		api.slothlet.lifecycle.on("permission:denied", (event) => denied.push(event.target));
		const code = codeOf(() => (api.data.obj.own = 41));
		await api.data.obj;
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect({ code, denied }).toEqual({ code: "ok", denied: [] });
	});

	const PLACES = [
		["plain", (write) => write(api)],
		["run", (write) => api.slothlet.context.run.self({}, (view) => write(view))],
		["nested", (write) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => write(view)))]
	];

	describe.each(PLACES)("%s", (_where, from) => {
		it.each(SHAPES)("%s", async (shape, value, code, store, inner) => {
			await make();
			const seen = await from(async (view) => {
				const answer = codeOf(() => (view.data.obj[shape] = value));
				await new Promise((resolve) => setTimeout(resolve, 5));
				return { code: answer, store: view.data.obj.store, inner: globalThis.__res[0] };
			});
			expect(seen).toEqual({ code, store, inner });
		});

		it.each(ACCEPTED)("an accepted %s reports no permission:denied", async (_shape, write, code) => {
			await make();
			const denied = [];
			api.slothlet.lifecycle.on("permission:denied", (event) => denied.push(event.target));
			const seen = await from(async (view) => {
				const answer = write(view);
				await new Promise((resolve) => setTimeout(resolve, 5));
				return answer;
			});
			expect({ code: seen, denied }).toEqual({ code, denied: [] });
		});

		it("a refused write reports a permission:denied", async () => {
			await make();
			const denied = [];
			api.slothlet.lifecycle.on("permission:denied", (event) => denied.push(event.target));
			const seen = await from((view) => codeOf(() => view.data.writeStore(36)));
			expect({ code: seen, reported: denied.length > 0 }).toEqual({ code: "PERMISSION_DENIED", reported: true });
		});

		it("a getter the host reads that writes its own node is refused, as a read", async () => {
			await make();
			const seen = await from((view) => ({ code: codeOf(() => void view.data.obj.touch), store: view.data.obj.store }));
			expect(seen).toEqual({ code: "PERMISSION_DENIED", store: 1 });
		});

		it("class prototype setter", async () => {
			await make();
			const seen = await from((view) => ({ code: codeOf(() => (view.data.inst.put = 7)), store: view.data.inst.store }));
			expect(seen).toEqual({ code: "ok", store: 7 });
		});

		it("host writes of the node's own members a rule would refuse are accepted", async () => {
			await make();
			const seen = await from((view) => ({
				symbol: codeOf(() => (view.data.obj[Symbol.for("own-setter-write-record-1516")] = 51)),
				newKey: codeOf(() => (view.data.obj.fresh = 52)),
				del: codeOf(() => {
					delete view.data.obj.fresh;
				}),
				defined: codeOf(() => Object.defineProperty(view.data.obj, "defined", { value: 53, enumerable: true, configurable: true }))
			}));
			expect(seen).toEqual({ symbol: "ok", newKey: "ok", del: "ok", defined: "ok" });
		});

		it("later write refused; host descriptor call accepted; module descriptor call refused; host wrapper handed to a module refused; throw then module write refused", async () => {
			await make();
			const seen = await from(async (view) => {
				const later = codeOf(() => (view.data.obj.later = 31));
				await new Promise((resolve) => setTimeout(resolve, 5));
				const laterInner = globalThis.__res[0];
				const set = Object.getOwnPropertyDescriptor(view.data.obj, "own").set;
				const hostDesc = codeOf(() => set.call(view.data.obj, 32));
				const s1 = view.data.obj.store;
				const modDesc = codeOf(() => view.data.callDesc(33));
				const s2 = view.data.obj.store;
				const handed = codeOf(() => view.guest.callIt((v) => set.call(view.data.obj, v), 34));
				const s3 = view.data.obj.store;
				const thrown = codeOf(() => (view.data.obj.throws = 35));
				const after = codeOf(() => view.data.writeStore(36));
				return { later, laterInner, hostDesc, s1, modDesc, s2, handed, s3, thrown, after, s4: view.data.obj.store };
			});
			expect(seen).toEqual({
				later: "ok",
				laterInner: "PERMISSION_DENIED",
				hostDesc: "ok",
				s1: 32,
				modDesc: "PERMISSION_DENIED",
				s2: 32,
				handed: "PERMISSION_DENIED",
				s3: 32,
				thrown: "boom",
				after: "PERMISSION_DENIED",
				s4: 35
			});
		});

		it("a run the body opens, whose view the host's code writes through after it returned", async () => {
			await make();
			const seen = await from(async (view) => {
				const opened = codeOf(() => (view.data.obj.viaModView = 44));
				await new Promise((resolve) => setTimeout(resolve, 5));
				const through = codeOf(() => (globalThis.__modView.data.obj.store = 45));
				return { opened, through, store: view.data.obj.store };
			});
			// From the plain api the module's run is over and nothing is active: the write through its kept view says so.
			// Inside a run the host opened, the write lands: the host's own run is what is active there.
			expect(seen).toEqual(
				_where === "plain" ? { opened: "ok", through: "CONTEXT_NOT_ACTIVE_SELF", store: 1 } : { opened: "ok", through: "ok", store: 45 }
			);
		});
	});
});
