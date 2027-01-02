/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-deferred-callback-write-1979.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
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
 * @fileoverview Deferred work a module starts inside a run the host opened is held by whoever made it, decided from
 * the stack for that promise alone (`#1979`). A module's plain function the host runs that starts another module's
 * function — with an `await`, a `then`, or a timer — is held to the modules whose code was running when the promise
 * was made: a denied one among them refuses the read, call, write, definition or deletion the started code makes, in
 * the run, in a run nested in it, in a partial run, in a scope, and late in a run. A write, a definition or a
 * deletion the started code makes lands where its own module owns the path and no rule denies it, and is refused
 * with `PERMISSION_DENIED` where a module it is held to denies it that path; a write outside the writer's own
 * mount point is refused as not owned. On the async runtime the started work runs in the started module's own
 * flow, so a denied module starting an allowed module's function is allowed there once the started code has
 * awaited (nearest `#1810` and `#1809`), and those rows answer as allowed. A module the host adds
 * inside its run (`api.slothlet.api.add`) whose top level or a helper's top level starts deferred work is held to
 * every module of the instance: on live such a read of a target no rule denies still lands, and one a rule denies is
 * refused, after one await and after two; the async runtime refuses the added module's work outright (nearest
 * `#1810` and `#1809`). A view the host keeps from its run is not a denied module's way in while the run's work is
 * still pending or after the run added a module: its call through the view is refused as it is inside the run, its
 * write of another module's node in the run's tree is refused as not owned, a write to its own node through the view
 * still lands, and
 * the host's own write still lands. The helper-file row runs on the async runtime only: under
 * vitest the helper's import does not evaluate on live (it does outside vitest, where the row passes on both
 * runtimes), so the shape cannot be driven there yet.
 *
 * Fixture (written at run time): `api/math.mjs`; `data/sec.mjs` (`val`, `peek`, `obj`); `ga/` and `gb/` mounted under
 * `ga` and `gb`, each exporting `outs()`, whose answer holds the plain starter functions (`d`, doing the access
 * straight away, after an await, or after a bare `await` for the late read) and the plain relay functions (`r`,
 * starting a given function straight away, in a timer, in a `then`, or handing one straight to Node), and `store`,
 * the data object its writes land in; `wa/`, `wb/` and `wc/` mounted under `wa`, `wb` and `wc`, each exporting
 * `obj` (`store`, `gone`, `box`) that its own late writes land in, the starters that begin them (`late`, `late3`,
 * `timerlate`, `now`, and the `own` setter, `got` getter and `meth` method on `obj`), and the plain functions
 * another module's code runs them through (`sync`, `det`, `aw`, `fns()`, `raw()`); `loads/` holding the modules the
 * host adds inside its run (top-level and helper-file deferred reads, a getter the host reads through the api, and
 * an allowed control).
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-deferred-callback-write-1979");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const GA = path.join(ROOT, "ga");
const GB = path.join(ROOT, "gb");
const WA = path.join(ROOT, "wa");
const WB = path.join(ROOT, "wb");
const WC = path.join(ROOT, "wc");
const LOADS = path.join(ROOT, "loads");

const D = "PERMISSION_DENIED";
const W = "LOOSE_SET_NOT_OWNED";

/**
 * Write a fixture file.
 * @param {string} file - Path under ROOT.
 * @param {string[]} lines - Its lines.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

/**
 * The lines of a module that hands out, as plain functions, the starters that do an access through the view they are
 * handed (straight away, or after an await, or after a bare `await` for the late read), and the relays that start a
 * given function straight away, in a timer, in a `then`, or hand one straight to Node (the microtask queue, a timer,
 * the next tick queue, or a recursion forty-five frames deep), and put the outcome under the slot they were given.
 * The module's own node holds `store`, which its writes land in.
 * @param {string} own - The module's own mount point.
 * @param {string} other - The other module's mount point, which its cross write lands in.
 * @returns {string[]} The module's lines.
 */
const moduleLines = (own, other) => [
	"const put = (slot, value) => { globalThis.__deferred[slot] = value; };",
	"const act = (v, a, slot) => {",
	"	try {",
	'		if (a === "read") return v.data.sec.val;',
	'		if (a === "call") return v.data.sec.peek();',
	`		if (a === "write") { v.${own}.store.x = 1; return v.${own}.store.x; }`,
	`		if (a === "define") { Object.defineProperty(v.${own}.store, slot, { value: 1 }); return v.${own}.store[slot]; }`,
	`		if (a === "delete") { v.${own}.store[slot] = 1; delete v.${own}.store[slot]; return v.${own}.store[slot]; }`,
	`		if (a === "cross") { v.${other}.store.x = 1; return v.${other}.store.x; }`,
	'	} catch (e) { return "ERR:" + (e.code || e.constructor.name); }',
	"};",
	"const defs = {",
	"	sync: (v, a, slot) => { const seen = act(v, a, slot); put(slot, seen); return seen; },",
	"	await: async (v, a, slot) => { await new Promise((r) => setImmediate(r)); const seen = act(v, a, slot); put(slot, seen); return seen; },",
	'	late: async (v, s) => { await null; try { put(s, v.data.sec.val); } catch (e) { put(s, "ERR:" + (e.code || e.constructor.name)); } }',
	"};",
	"const relays = {",
	"	direct: (f, v, a, s) => f(v, a, s),",
	"	timer: (f, v, a, s) => { setTimeout(() => f(v, a, s), 1); },",
	"	then: (f, v, a, s) => { void Promise.resolve().then(() => f(v, a, s)); },",
	"	imm: (f, v, s) => { setImmediate(f, v, s); },",
	"	tim: (f, v, s) => { setTimeout(f, 1, v, s); },",
	"	tick: (f, v, s) => { process.nextTick(f, v, s); },",
	"	mic: (f, v, s) => { queueMicrotask(f.bind(null, v, s)); },",
	"	deep: (f, v, s) => { const go = (n) => (n === 0 ? f(v, s) : go(n - 1)); go(45); }",
	"};",
	"export function outs() { return { d: defs, r: relays }; }",
	"export const store = { x: 0 };",
	""
];

/**
 * The lines of a module that starts a write to its own node — from a setter, a getter, a method, an un-awaited leaf,
 * or a timer the leaf set, each after one or three awaits — and hands out the starters and relays another module's
 * plain functions run it through. The write is told by `globalThis.__plan`, which the row sets before it triggers:
 * the slot the outcome goes under, and the act for the getter, which is read rather than called.
 * @param {string} own - The module's own mount point, which its writes land in.
 * @param {string} other - The other module's mount point, which its cross write lands in.
 * @returns {string[]} The module's lines.
 */
const writerLines = (own, other) => [
	'import { self } from "@cldmv/slothlet/runtime";',
	"const put = (slot, value) => { globalThis.__deferred[slot] = value; };",
	"const act = (o) => {",
	`	if (o === "set") self.${own}.obj.store = 7;`,
	`	else if (o === "def") Object.defineProperty(self.${own}.obj, "d", { value: 1, configurable: true, writable: true, enumerable: true });`,
	`	else if (o === "del") delete self.${own}.obj.gone;`,
	`	else if (o === "add") self.${own}.obj.fresh = 1;`,
	`	else if (o === "deep") self.${own}.obj.box.n = 2;`,
	`	else if (o === "other") self.${other}.obj.store = 9;`,
	"};",
	"const tell = (slot, f) => {",
	"	void (async () => {",
	'		try { await f(); put(slot, "ok"); } catch (e) { put(slot, "ERR:" + (e.code ?? String(e))); }',
	"	})();",
	"};",
	"const plan = () => globalThis.__plan;",
	"export const obj = { store: 1, gone: 1, box: { n: 1 },",
	"	set own(o) { tell(plan().slot, async () => { await null; act(o); }); },",
	"	get got() { tell(plan().slot, async () => { await null; act(plan().op); }); return 1; },",
	"	meth(o) { tell(plan().slot, async () => { await null; act(o); }); } };",
	"export function late(o) { tell(plan().slot, async () => { await null; act(o); }); }",
	"export function late3(o) { tell(plan().slot, async () => { await null; await new Promise((r) => setTimeout(r, 1)); await null; act(o); }); }",
	"export function timerlate(o) { setTimeout(() => { tell(plan().slot, async () => { await null; act(o); }); }, 1); }",
	"export function now(o) { tell(plan().slot, () => act(o)); }",
	"export function sync(f, ...x) { return f(...x); }",
	"export function det(f, ...x) { void f(...x); }",
	"export async function aw(f, ...x) { return await f(...x); }",
	"export function fns() { return { now: (o) => now(o), late: (o) => late(o), late3: (o) => late3(o) }; }",
	"export function raw() { return { sync: (f, ...x) => f(...x), det: (f, ...x) => { void f(...x); } }; }",
	""
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(DATA, { recursive: true });
	mkdirSync(GA, { recursive: true });
	mkdirSync(GB, { recursive: true });
	mkdirSync(WA, { recursive: true });
	mkdirSync(WB, { recursive: true });
	mkdirSync(WC, { recursive: true });
	mkdirSync(LOADS, { recursive: true });
	write("api/math.mjs", ["export function add(a, b) {", "\treturn a + b;", "}"]);
	write("data/sec.mjs", ["export const val = 5;", "export function peek() { return 5; }", "export const obj = { x: 0 };"]);
	write("ga/ga.mjs", moduleLines("ga", "gb"));
	write("gb/gb.mjs", moduleLines("gb", "ga"));
	write("wa/wa.mjs", writerLines("wa", "wb"));
	write("wb/wb.mjs", writerLines("wb", "wa"));
	write("wc/wc.mjs", writerLines("wc", "wa"));
	// The modules the host adds inside its run. Each reads `data.sec` through the instance's own `self` once its
	// deferred work picks up, and puts the outcome under its slot: refused work answers `ERR:PERMISSION_DENIED`.
	const deferredRead = (slot, awaits) => [
		'import { self } from "@cldmv/slothlet/runtime";',
		"void (async () => {",
		...Array.from({ length: awaits }, (_, index) => (index === 0 ? "\tawait null;" : "\tawait new Promise((r) => setImmediate(r));")),
		"\tawait new Promise((r) => setImmediate(r));",
		"\ttry { globalThis.__deferred." +
			slot +
			" = self.data.sec.val; } catch (e) { globalThis.__deferred." +
			slot +
			" = 'ERR:' + (e.code || e.constructor.name); }",
		"})();",
		"export const ready = 1;",
		""
	];
	write("loads/ld1/ld1.mjs", deferredRead("ld1", 0));
	write("loads/ld2/ld2.mjs", deferredRead("ld2", 1));
	write("loads/ldh/ldh.mjs", ['import "../lib/help.mjs";', "export const ready = 1;", ""]);
	write("loads/lib/help.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"void (async () => {",
		"\tawait new Promise((r) => setImmediate(r));",
		"\ttry { globalThis.__deferred.ldh = self.data.sec.val; } catch (e) { globalThis.__deferred.ldh = 'ERR:' + (e.code || e.constructor.name); }",
		"})();",
		"export const ready = 1;",
		""
	]);
	// An export getter whose read starts the deferred read: the getter is read while the build evaluates the file,
	// inside the run.
	write("loads/ldg/ldg.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"const go = async () => {",
		"\tawait new Promise((r) => setImmediate(r));",
		"\ttry { globalThis.__deferred.ldg = self.data.sec.val; } catch (e) { globalThis.__deferred.ldg = 'ERR:' + (e.code || e.constructor.name); }",
		"};",
		"export const box = {",
		"\tget g() {",
		"\t\tvoid go();",
		"\t\treturn 1;",
		"\t}",
		"};",
		"box.g;",
		"export const ready = 1;",
		""
	]);
	// The allowed control: a module whose top level starts the same kind of deferred read of a target no rule denies.
	// Its work is held to every module all the same (nothing of the load's can be named yet), and every module allows
	// `math.add`, so the read lands.
	write("loads/lb/lb.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"void (async () => {",
		"\tawait null;",
		"\tawait new Promise((r) => setImmediate(r));",
		"\ttry { globalThis.__deferred.lb = self.math.add(1, 4); } catch (e) { globalThis.__deferred.lb = 'ERR:' + (e.code || e.constructor.name); }",
		"})();",
		"export const ready = 1;",
		""
	]);
	write("loads/ldv/ldv.mjs", deferredRead("ldv", 0));
	// A minimal module the host adds in a run whose view is then used with the run's work still pending.
	write("loads/ldk/ldk.mjs", ["export const ready = 1;", ""]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis.__deferred;
	delete globalThis.__plan;
});

/**
 * The slot store the fixtures put their outcomes under.
 * @returns {object} The store.
 */
function slots() {
	globalThis.__deferred ??= {};
	return globalThis.__deferred;
}

/**
 * A slot that has not answered yet.
 * @param {string} slot - The slot's name.
 * @returns {void}
 */
function pending(slot) {
	slots()[slot] = null;
}

/**
 * Wait for a slot's outcome, and take it.
 * @param {string} slot - The slot's name.
 * @returns {Promise<*>} The outcome.
 */
async function slotOf(slot) {
	for (let index = 0; index < 4000 && slots()[slot] === null; index++) await new Promise((r) => setImmediate(r));
	const seen = slots()[slot];
	delete slots()[slot];
	return seen;
}

/**
 * The outcome `fn` gives, or the code it throws with.
 * @param {Function} fn - The call.
 * @returns {Promise<*>} The outcome, or `"ERR:<code>"`.
 */
async function codeOf(fn) {
	try {
		return await fn();
	} catch (error) {
		return "ERR:" + (error.code || error.constructor.name);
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

const ACTS = ["read", "call", "write", "define", "delete"];
// The four ways the work picks up: the started function runs straight away and acts straight away; it runs straight
// away and acts after its own await; or the relaying function starts it in a timer or in a `then`.
const HOWS = [
	["direct", "sync"],
	["await", "await"],
	["timer", "sync"],
	["then", "sync"]
];
const PLACES = ["run", "nested", "partial", "scope", "late"];
// Who starts whose work: the denied module (`ga`) starting the allowed one's, the allowed one starting the denied
// module's, and an allowed module starting its own. `ga` is denied `data.sec.**` in every rule set below.
const DIRECTIONS = [
	["the denied module starts an allowed module's", "ga", "gb"],
	["the allowed module starts a denied module's", "gb", "ga"],
	["an allowed module starts its own", "gb", "gb"]
];

/**
 * The answer a started access is held to, for the runtime, the direction, the way the work picks up and the act. A
 * read or a call of the denied module's own code is refused on both runtimes. A read or a call whose access runs
 * while the denied relay's code is on the stack — a straight start, a timer or a `then` — is refused on both
 * runtimes. A read or a call the denied relay started that picks up after the started function's own `await` is
 * refused on live (the promise is held to the modules whose code was running when it was made, so the denied relay
 * is among them); on async the started work runs in the started module's own flow, so it is allowed (nearest
 * `#1810` and `#1809`). The started code's write, definition or deletion lands in its own module's node, which it
 * owns: the write is held to the relay's module as well, whose rule denies it the started module's tree — refused
 * while the relay's code is on the stack or the promise names it, on live after the started function's own `await`
 * too; on async the started work runs in the started module's own flow once it has awaited, so the relay's module
 * is not held there (nearest `#1810` and `#1809`).
 * @param {string} runtime - The runtime the row runs on ("async" or "live").
 * @param {string} handModule - The module whose plain relay starts the work.
 * @param {string} startModule - The module whose starter does the access.
 * @param {string} how - How the work picks up ("direct", "await", "timer" or "then").
 * @param {string} act - The act ("read", "call", "write", "define" or "delete").
 * @returns {string} The expected outcome ("allowed", `"ERR:PERMISSION_DENIED"` or `"ERR:LOOSE_SET_NOT_OWNED"`).
 */
function expectedFor(runtime, handModule, startModule, how, act) {
	if (act === "write" || act === "define" || act === "delete") {
		if (handModule === "ga" && startModule === "gb" && !(runtime === "async" && how === "await")) return "ERR:" + D;
		return "allowed";
	}
	if (startModule === "ga") return "ERR:" + D;
	if (how === "await") return runtime === "async" ? "allowed" : handModule === "ga" ? "ERR:" + D : "allowed";
	if (handModule === "ga") return "ERR:" + D;
	return "allowed";
}

describe.each(COMBOS)(
	"deferred work a module starts in the host's run is held by its makers — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		/**
		 * Make an instance with `data`, `ga` and `gb` mounted and `ga` denied `data.sec.**`.
		 * @returns {Promise<object>} The instance.
		 */
		async function makeApi() {
			const instance = await slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					caller: { attribution },
					rules: [
						{ caller: "ga.**", target: "data.sec.**", effect: "deny" },
						{ caller: "ga.**", target: "gb.**", effect: "deny" }
					]
				}
			});
			await instance.slothlet.api.add("data", DATA);
			await instance.slothlet.api.add("ga", GA);
			await instance.slothlet.api.add("gb", GB);
			return instance;
		}

		let api;

		beforeAll(async () => {
			api = await makeApi();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		/**
		 * Start the starter the way `place` says, inside the run shape it names, with the view the run hands its code.
		 * The relay and the starter are the plain functions the started module handed out through `outs()`.
		 * @param {Function} relay - The relaying module's plain relay function.
		 * @param {Function} starter - The started module's plain starter function.
		 * @param {string} handModule - The module whose relay starts the work.
		 * @param {string} place - The run shape ("run", "nested", "partial", "scope" or "late").
		 * @param {string} act - The act the starter does.
		 * @param {string} slot - The slot the outcome goes under.
		 * @returns {Promise<*>} What the run gave back.
		 */
		async function startIn(relay, starter, place, act, slot) {
			const run = (options, fn) => api.slothlet.context.run.self(options, fn);
			if (place === "run") return run({}, (v) => relay(starter, v, act, slot));
			if (place === "nested") return run({}, (_) => api.slothlet.context.run.self({}, (v2) => relay(starter, v2, act, slot)));
			if (place === "partial") return run({ isolation: "partial" }, (v) => relay(starter, v, act, slot));
			if (place === "scope") return api.slothlet.context.scope({ context: {}, self: true, fn: (v) => relay(starter, v, act, slot) });
			return run({}, async (v) => {
				relay(starter, v, act, slot);
				await new Promise((r) => setTimeout(r, 30));
				return "ran";
			});
		}

		for (const [direction, handModule, startModule] of DIRECTIONS) {
			for (const [how, defKind] of HOWS) {
				for (const act of ACTS) {
					for (const place of PLACES) {
						it(`${direction} function's ${act} after ${how === "await" ? "an await" : how === "then" ? "a then" : how === "timer" ? "a timer" : "a straight start"}, ${place}`, async () => {
							const slot = `${startModule}-${how}-${act}-${place}-${attribution}-${mode}-${runtime}`;
							pending(slot);
							const starter = (await api[startModule].outs()).d[defKind];
							const relay = (await api[handModule].outs()).r[how === "await" ? "direct" : how];
							await startIn(relay, starter, place, act, slot);
							const seen = await slotOf(slot);
							const wanted = expectedFor(runtime, handModule, startModule, how, act);
							expect(seen).toBe(wanted === "allowed" ? (act === "read" || act === "call" ? 5 : act === "delete" ? undefined : 1) : wanted);
						});
					}
				}
			}
		}
	}
);

describe.each(COMBOS)(
	"a module the host adds inside its run is held to every module until it can be named — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		/**
		 * Make an instance with `data`, `ga` and `gb` mounted and `ga` denied `data.sec.**`.
		 * @returns {Promise<object>} The instance.
		 */
		async function makeApi() {
			const instance = await slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					caller: { attribution },
					rules: [{ caller: "ga.**", target: "data.sec.**", effect: "deny" }]
				}
			});
			await instance.slothlet.api.add("data", DATA);
			await instance.slothlet.api.add("ga", GA);
			await instance.slothlet.api.add("gb", GB);
			return instance;
		}

		let api;

		beforeAll(async () => {
			api = await makeApi();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		// The control runs first: once an earlier add's tree exists, a later load's `self` cannot reach the other
		// trees' members on live (the read is refused), so a control that ran later could not land anywhere.
		it("an added module whose deferred read nothing denies lands on live and is refused on async", async () => {
			pending("lb");
			await codeOf(() => api.slothlet.context.run.self({}, () => api.slothlet.api.add("lb", path.join(LOADS, "lb"))));
			expect(await slotOf("lb")).toBe(runtime === "live" ? 5 : "ERR:" + D);
		});

		it("a module whose top level starts a read after an await reads as nobody's", async () => {
			pending("ld1");
			await codeOf(() => api.slothlet.context.run.self({}, () => api.slothlet.api.add("ld1", path.join(LOADS, "ld1"))));
			expect(await slotOf("ld1")).toBe("ERR:" + D);
		});

		it("a module whose top level starts a read after two awaits reads as nobody's", async () => {
			pending("ld2");
			await codeOf(() => api.slothlet.context.run.self({}, () => api.slothlet.api.add("ld2", path.join(LOADS, "ld2"))));
			expect(await slotOf("ld2")).toBe("ERR:" + D);
		});

		// Live skips this row: under vitest the helper's import does not evaluate on live (it does outside vitest,
		// where the row passes on both runtimes), so the shape cannot be driven there yet.
		it.runIf(runtime === "async")("a helper file's top level the added module's load runs reads as nobody's", async () => {
			pending("ldh");
			await codeOf(() => api.slothlet.context.run.self({}, () => api.slothlet.api.add("ldh", path.join(LOADS, "ldh"))));
			expect(await slotOf("ldh")).toBe("ERR:" + D);
		});

		it("an export getter the build evaluates starts work that reads as nobody's", async () => {
			pending("ldg");
			await codeOf(() => api.slothlet.context.run.self({}, () => api.slothlet.api.add("ldg", path.join(LOADS, "ldg"))));
			expect(await slotOf("ldg")).toBe("ERR:" + D);
		});

		it("a module the host adds through the run's view reads as nobody's too", async () => {
			pending("ldv");
			await codeOf(() => api.slothlet.context.run.self({}, (v) => v.slothlet.api.add("ldv", path.join(LOADS, "ldv"))));
			expect(await slotOf("ldv")).toBe("ERR:" + D);
		});
	}
);

describe.each(COMBOS)(
	"a view the host keeps from its run is not a denied module's way in while the run's work is pending — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		/**
		 * Make an instance with `data`, `ga` and `gb` mounted and `ga` denied `data.sec.**`.
		 * @returns {Promise<object>} The instance.
		 */
		async function makeApi() {
			const instance = await slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					caller: { attribution },
					rules: [
						{ caller: "ga.**", target: "data.sec.**", effect: "deny" },
						{ caller: "ga.**", target: "gb.**", effect: "deny" }
					]
				}
			});
			await instance.slothlet.api.add("data", DATA);
			await instance.slothlet.api.add("ga", GA);
			await instance.slothlet.api.add("gb", GB);
			return instance;
		}

		let api;

		beforeAll(async () => {
			api = await makeApi();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		/**
		 * Keep the view of a run that leaves work pending, with `extra` run inside it first.
		 * @param {Function} [extra=null] - What the run's callback does before it leaves the view.
		 * @returns {Promise<object>} The view it kept.
		 */
		async function keepView(extra = null) {
			let kept = null;
			await api.slothlet.context.run.self({}, async (v) => {
				kept = v;
				if (extra !== null) await extra();
				setTimeout(() => {}, 60);
				return "ran";
			});
			return kept;
		}

		it("a module's write of another's node through the kept view is refused while the run's work is pending", async () => {
			const kept = await keepView();
			const starter = (await api.ga.outs()).d.sync;
			// Live runtime: the write no call accounts for is judged by the writer's rules and the read — there is
			// no write without the read, so the deny on `ga` refuses it with PERMISSION_DENIED. Async runtime: the
			// write is a loose set by a writer that does not own the node.
			expect(await codeOf(() => starter(kept, "cross", "kept"))).toBe("ERR:" + (runtime === "live" ? D : W));
		});

		it("a denied module's call through the kept view is refused while the run's work is pending", async () => {
			const kept = await keepView();
			const starter = (await api.ga.outs()).d.sync;
			expect(await codeOf(() => starter(kept, "call", "kept"))).toBe("ERR:" + D);
		});

		it("a module's write of another's node through the kept view is refused after the run added a module", async () => {
			const kept = await keepView(() => api.slothlet.api.add("ldk", path.join(LOADS, "ldk")));
			const starter = (await api.ga.outs()).d.sync;
			// The same hold as above: the deny answers on live, the loose set on async.
			expect(await codeOf(() => starter(kept, "cross", "kept"))).toBe("ERR:" + (runtime === "live" ? D : W));
		});

		it("a write a write rule grants through the kept view lands while the run's work is pending", async () => {
			// The write the deny refuses above, with a write rule granting `ga` the write: the grant answers the
			// write, and with the read it grants the write lands — on the live runtime's held write as well, where
			// the rules and the read alone are asked.
			const granted = await slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					caller: { attribution },
					rules: [
						{ caller: "ga.**", target: "data.sec.**", effect: "deny" },
						{ caller: "ga.**", target: "gb.**", effect: "deny" },
						{ caller: "ga.**", target: "gb.**:write", effect: "allow" }
					]
				}
			});
			await granted.slothlet.api.add("ga", GA);
			await granted.slothlet.api.add("gb", GB);
			let kept = null;
			await granted.slothlet.context.run.self({}, (v) => {
				kept = v;
				setTimeout(() => {}, 60);
				return "ran";
			});
			const starter = (await granted.ga.outs()).d.sync;
			expect(await codeOf(() => starter(kept, "cross", "kept"))).toBe(1);
			await granted.slothlet.shutdown();
		});

		it("a denied module's write to its own node through the kept view lands while the run's work is pending", async () => {
			const kept = await keepView();
			const starter = (await api.ga.outs()).d.sync;
			expect(await codeOf(() => starter(kept, "write", "kept"))).toBe(1);
		});

		it("an allowed module's read through the kept view lands while the run's work is pending", async () => {
			const kept = await keepView();
			const starter = (await api.gb.outs()).d.sync;
			expect(await codeOf(() => starter(kept, "read", "kept"))).toBe(5);
		});

		it("the host's own write through the kept view lands while the run's work is pending", async () => {
			const kept = await keepView();
			expect(
				await codeOf(() => {
					kept.data.sec.obj.x = 3;
					return kept.data.sec.obj.x;
				})
			).toBe(3);
		});
	}
);

describe.each(COMBOS)(
	"a module's late write to its own node is decided by its own rules and its writer — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		// Who is mounted, and what the rules say. The writer is `wa` in every setup: its late writes land in its own
		// node, and `wc` is the third module whose rule denies it that tree where one is set.
		const OWN_SETUPS = [
			["two modules and no rules", ["wa", "wb"], []],
			["three modules and no rules", ["wa", "wb", "wc"], []],
			[
				"three modules and the third denied the writer's tree",
				["wa", "wb", "wc"],
				[{ caller: "wc.**", target: "wa.obj.**", effect: "deny" }]
			]
		];
		// The act the late write makes, all of them inside the writer's own node. `other` writes the second module's
		// node, which the writer does not own, and is refused as not owned whatever the rules say.
		const OWN_ACTS = ["set", "def", "del", "add", "deep", "other"];
		// How the write is reached: from a setter the host writes, a getter the host reads, a method the host calls,
		// an un-awaited leaf the host calls after one or three awaits, and a timer the leaf set that then awaits.
		const OWN_STARTS = [
			[
				"a setter",
				(t, o) => {
					t.wa.obj.own = o;
				}
			],
			[
				"a getter",
				(t) => {
					void t.wa.obj.got;
				}
			],
			["a method", (t, o) => t.wa.obj.meth(o)],
			["an un-awaited leaf after an await", (t, o) => t.wa.late(o)],
			["an un-awaited leaf after three awaits", (t, o) => t.wa.late3(o)],
			["a timer the leaf set", (t, o) => t.wa.timerlate(o)]
		];
		// The place the trigger runs in, and where the write lands afterwards, read back through the api.
		const OWN_PLACES = [
			["plain", (t, f) => f(t)],
			["run", (t, f) => t.slothlet.context.run.self({}, (v) => f(v))],
			["scope", (t, f) => t.slothlet.context.scope({ context: {}, self: true, fn: (v) => f(v ?? t) })],
			["a nested run", (t, f) => t.slothlet.context.run.self({}, () => t.slothlet.context.run.self({}, (v) => f(v)))]
		];
		const OWN_LANDS = { set: ["store", 7], def: ["d", 1], del: ["gone", undefined], add: ["fresh", 1], deep: ["n", 2] };

		/**
		 * The answer the late write is held to, for the act. The writer owns every path it writes but the second module's
		 * (docs/PERMISSIONS.md, "Write Permissions": a write outside the caller's own mount is
		 * `LOOSE_SET_NOT_OWNED`). The third module's rule changes nothing: every one of these flows is started by a call of
		 * the writer's, and a flow a module started stays held to that module and its definer whoever awaits it later
		 * (docs/PERMISSIONS.md, "A flow no call waits for"), so a module that had no part in it is not asked.
		 * @param {string} act - The act.
		 * @returns {string} `"ok"` or `"ERR:LOOSE_SET_NOT_OWNED"`.
		 */
		function expectedOwn(act) {
			return act === "other" ? "ERR:" + W : "ok";
		}

		OWN_SETUPS.forEach(([setupName, mods, rules]) => {
			describe(setupName, () => {
				/**
				 * Make an instance with the setup's modules mounted and its rules in place.
				 * @returns {Promise<object>} The instance.
				 */
				async function makeApi() {
					const instance = await slothlet({
						base: BASE,
						runtime,
						mode,
						silent: true,
						permissions: { mode: "on", policy: "allow", caller: { attribution }, rules }
					});
					for (const mod of mods) await instance.slothlet.api.add(mod, path.join(ROOT, mod));
					await instance.wa.obj;
					await instance.wb.obj;
					return instance;
				}

				let api;

				beforeAll(async () => {
					api = await makeApi();
				});

				afterAll(async () => {
					await api?.slothlet.shutdown();
					api = null;
				});

				for (const [startName, start] of OWN_STARTS) {
					for (const [placeName, place] of OWN_PLACES) {
						for (const act of OWN_ACTS) {
							it(`a late write from ${startName} in ${placeName} ${act === "other" ? "at the other module's node" : `to ${act === "def" ? "a definition" : act === "del" ? "a deletion" : act === "deep" ? "a member of a value it holds" : act === "add" ? "a member it does not have yet" : "a member"}`} lands or is held`, async () => {
								const slot = `own-${act}-${startName}-${placeName}-${attribution}-${mode}-${runtime}-${mods.length}`;
								pending(slot);
								// Each row starts from the same node: what an earlier row's write left on the instance is put back.
								api.wa.obj.store = 1;
								api.wa.obj.gone = 1;
								api.wa.obj.box.n = 1;
								delete api.wa.obj.d;
								delete api.wa.obj.fresh;
								globalThis.__plan = { slot, op: act };
								// Read back through the view of the place the write ran in: a write in a run stays in the run
								// (docs/CONTEXT-PROPAGATION.md, "What a run's snapshot covers").
								let view = api;
								await place(api, (t) => {
									view = t;
									return start(t, act);
								});
								const seen = await slotOf(slot);
								const wanted = expectedOwn(act);
								expect(seen).toBe(wanted);
								if (wanted === "ok" && act !== "other") {
									const [member, value] = OWN_LANDS[act];
									const node = act === "deep" ? view.wa.obj.box : view.wa.obj;
									expect(node[member]).toBe(value);
								}
							});
						}
					}
				}
			});
		});
	}
);

describe.each(COMBOS)(
	"another module's plain function running a writer is decided by the writer's rules and its maker's — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		// Who is mounted, and what the rules say. `wb` runs `wa`'s writers; where a rule is set, it denies `wb` writes
		// in `wa`'s tree.
		const RELAY_SETUPS = [
			["two modules and no rules", ["wa", "wb"], []],
			["two modules and the runner denied the writer's tree", ["wa", "wb"], [{ caller: "wb.**", target: "wa.obj.**", effect: "deny" }]]
		];
		// How `wb` runs `wa`'s writer: its leaf calls it synchronously, its leaf hands it over detached or awaits it,
		// and its plain function — one `raw()` handed out — calls it synchronously or hands it over detached after one
		// or three awaits.
		const RELAYS = [
			["leaf, synchronously", "leaf-sync-now", (t, o) => t.wb.sync(t.wa.fns().now, o)],
			["leaf, detached after an await", "leaf-det-late", (t, o) => t.wb.det(t.wa.fns().late, o)],
			["leaf, awaited", "leaf-aw-late", (t, o) => t.wb.aw(t.wa.fns().late, o)],
			["a plain function, synchronously", "plain-sync-now", (t, o) => t.wb.raw().sync(t.wa.fns().now, o)],
			["a plain function, detached after an await", "plain-det-late", (t, o) => t.wb.raw().det(t.wa.fns().late, o)],
			["a plain function, detached after three awaits", "plain-det-late3", (t, o) => t.wb.raw().det(t.wa.fns().late3, o)]
		];
		const OWN_PLACES = [
			["plain", (t, f) => f(t)],
			["run", (t, f) => t.slothlet.context.run.self({}, (v) => f(v))],
			["scope", (t, f) => t.slothlet.context.scope({ context: {}, self: true, fn: (v) => f(v ?? t) })],
			["a nested run", (t, f) => t.slothlet.context.run.self({}, () => t.slothlet.context.run.self({}, (v) => f(v)))]
		];

		/**
		 * The answer the write is held to, for the runtime, the setup and the relay. `wb`'s leaf running the writer, straight
		 * away or awaiting it, is `wb`'s call still waiting, so the write is held to `wb` too, which does not own `wa`'s node:
		 * ownership is asked first, and no rule here grants a write (a write rule names `:write` or `:full`), so it is
		 * `LOOSE_SET_NOT_OWNED` whether `wb` is denied the tree or not (docs/PERMISSIONS.md, "Write Permissions").
		 * Handed over detached by `wb`'s leaf, the async runtime carries `wb`'s call into the writer's flow
		 * (docs/PERMISSIONS.md, "A flow no call waits for") and answers the same; the live runtime holds the flow to `wb`'s
		 * rules, which refuse it where they deny the tree. `wb`'s plain function running the writer leaves the write the
		 * writer's own module's, which owns the path: `wb` is asked its rules alone, so with no rules it lands, and `wb`'s
		 * rule refuses it while `wb`'s code is on the stack or the promise names it. On live that holds after the writer's
		 * own `await` too; on async the write picks up in the writer's own flow (nearest `#1810` and `#1809`).
		 * @param {string} setup - The setup's name.
		 * @param {string} relay - The relay's key.
		 * @returns {string} `"ok"`, `"ERR:PERMISSION_DENIED"` or `"ERR:LOOSE_SET_NOT_OWNED"`.
		 */
		function expectedRelay(setup, relay) {
			const denied = setup.startsWith("two modules and the runner");
			if (relay === "leaf-sync-now" || relay === "leaf-aw-late") return "ERR:" + W;
			if (relay === "leaf-det-late") return runtime === "async" ? "ERR:" + W : denied ? "ERR:" + D : "ok";
			if (relay === "plain-sync-now") return denied ? "ERR:" + D : "ok";
			return denied && runtime === "live" ? "ERR:" + D : "ok";
		}

		RELAY_SETUPS.forEach(([setupName, mods, rules]) => {
			describe(setupName, () => {
				/**
				 * Make an instance with the setup's modules mounted and its rules in place.
				 * @returns {Promise<object>} The instance.
				 */
				async function makeApi() {
					const instance = await slothlet({
						base: BASE,
						runtime,
						mode,
						silent: true,
						permissions: { mode: "on", policy: "allow", caller: { attribution }, rules }
					});
					for (const mod of mods) await instance.slothlet.api.add(mod, path.join(ROOT, mod));
					await instance.wa.obj;
					await instance.wb.obj;
					return instance;
				}

				let api;

				beforeAll(async () => {
					api = await makeApi();
				});

				afterAll(async () => {
					await api?.slothlet.shutdown();
					api = null;
				});

				for (const [relayName, relayKey, relay] of RELAYS) {
					for (const [placeName, place] of OWN_PLACES) {
						// Outside every run the flow has no maker's record: a plain function's straight start there is `#2309`'s.
						if (relayKey === "plain-sync-now" && placeName === "plain" && rules.length !== 0) continue;
						it(`wa's writer run by wb's ${relayName} in ${placeName} writes as its maker's rules hold it`, async () => {
							const slot = `relay-${relayKey}-${placeName}-${attribution}-${mode}-${runtime}`;
							pending(slot);
							globalThis.__plan = { slot, op: "set" };
							api.wa.obj.store = 1;
							let view = api;
							await place(api, (t) => {
								view = t;
								return relay(t, "set");
							});
							const seen = await slotOf(slot);
							expect(seen).toBe(expectedRelay(setupName, relayKey));
							if (seen === "ok") expect(view.wa.obj.store).toBe(7);
						});
					}
				}
			});
		});
	}
);

describe.each(COMBOS.filter(([rt]) => rt === "live"))(
	"a function handed straight to Node in a run the host opened is held to every module — %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		// The ways the function reaches Node: the microtask queue, a timer, the next tick queue, the microtask queue
		// through a bound function, and a recursion forty-five frames deep. The host handing it over itself, and
		// permissions turned on while the flow runs, are the shapes of their own below.
		const HANDS = [
			["setImmediate", "imm"],
			["setTimeout", "tim"],
			["process.nextTick", "tick"],
			["queueMicrotask", "mic"],
			["a recursion forty-five frames deep", "deep"]
		];

		/**
		 * Make an instance with `data`, `ga` and `gb` mounted and `ga` denied `data.sec.**`.
		 * @returns {Promise<object>} The instance.
		 */
		async function makeApi() {
			const instance = await slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					caller: { attribution },
					rules: [{ caller: "ga.**", target: "data.sec.**", effect: "deny" }]
				}
			});
			await instance.slothlet.api.add("data", DATA);
			await instance.slothlet.api.add("ga", GA);
			await instance.slothlet.api.add("gb", GB);
			return instance;
		}

		let api;

		beforeAll(async () => {
			api = await makeApi();
		});

		afterAll(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		/**
		 * Run `ga`'s plain relay handing `gb`'s late starter to Node, inside a run the host opened, and wait for the
		 * read it makes after its `await`.
		 * @param {Function} relay - `ga`'s plain relay function.
		 * @param {string} slot - The slot the outcome goes under.
		 * @returns {Promise<*>} What the run gave back.
		 */
		async function handOver(relay, slot) {
			const starter = (await api.gb.outs()).d.late;
			pending(slot);
			return codeOf(() => api.slothlet.context.run.self({}, (v) => relay(starter, v, slot)));
		}

		for (const [handName, hand] of HANDS) {
			it(`a function ${handName} hands straight to Node reads as every module's`, async () => {
				await handOver((await api.ga.outs()).r[hand], `n2-${hand}-${attribution}-${mode}`);
				expect(await slotOf(`n2-${hand}-${attribution}-${mode}`)).toBe("ERR:" + D);
			});
		}

		it("the host handing the function to a timer itself reads as every module's too", async () => {
			const slot = `n2-host-timer-${attribution}-${mode}`;
			const starter = (await api.gb.outs()).d.late;
			pending(slot);
			await codeOf(() =>
				api.slothlet.context.run.self({}, (v) => {
					setTimeout(starter, 1, v, slot);
				})
			);
			expect(await slotOf(slot)).toBe("ERR:" + D);
		});

		it("permissions turned on from outside while the flow runs are not seen by the run", async () => {
			const slot = `n2-toggle-${attribution}-${mode}`;
			const instance = await slothlet({
				base: BASE,
				runtime,
				mode,
				silent: true,
				permissions: {
					mode: "off",
					policy: "allow",
					caller: { attribution },
					rules: [{ caller: "ga.**", target: "data.sec.**", effect: "deny" }]
				}
			});
			await instance.slothlet.api.add("data", DATA);
			await instance.slothlet.api.add("ga", GA);
			await instance.slothlet.api.add("gb", GB);
			try {
				const relay = (await instance.ga.outs()).r.imm;
				const starter = (await instance.gb.outs()).d.late;
				pending(slot);
				const run = codeOf(() => instance.slothlet.context.run.self({}, (v) => relay(starter, v, slot)));
				instance.slothlet.permissions.control.mode("on");
				await run;
				// A run keeps what it opened with: a change made on the instance meanwhile is not seen in it
				// (docs/CONTEXT-PROPAGATION.md, "What a run's snapshot covers").
				expect(await slotOf(slot)).toBe(5);
			} finally {
				await instance.slothlet.shutdown();
			}
		});
	}
);
