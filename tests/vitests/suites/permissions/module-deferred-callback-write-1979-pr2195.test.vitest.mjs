/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-deferred-callback-write-1979.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T10:22:17-08:00 (1798050137)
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
 * deletion a module makes outside its own mount point is refused as not owned whatever the rules say, so those rows
 * answer `ERR:LOOSE_SET_NOT_OWNED` on both runtimes. On the async runtime the started work runs in the started
 * module's own flow, so a denied module starting an allowed module's function is a gap already on next (nearest
 * `#1810` and `#1809`), not one this fix opens or closes, and those rows answer as allowed. A module the host adds
 * inside its run (`api.slothlet.api.add`) whose top level or a helper's top level starts deferred work is held to
 * every module of the instance: on live such a read of a target no rule denies still lands, and one a rule denies is
 * refused, after one await and after two; the async runtime refuses the added module's work outright (a gap next
 * shares). A view the host keeps from its run is not a denied module's way in while the run's work is still pending
 * or after the run added a module: its call through the view is refused as it is inside the run, its write is refused
 * as not owned, and the host's own write still lands. The helper-file row runs on the async runtime only: under
 * vitest the helper's import does not evaluate on live (it does outside vitest, where the row passes on both
 * runtimes), so the shape cannot be driven there yet.
 *
 * Fixture (written at run time): `api/math.mjs`; `data/sec.mjs` (`val`, `peek`, `obj`); `ga/` and `gb/` mounted under
 * `ga` and `gb`, each exporting `outs()`, whose answer holds the plain starter functions (`d`, doing the access
 * straight away or after an await) and the plain relay functions (`r`, starting a given function straight away, in a
 * timer, or in a `then`); `loads/` holding the modules the host adds inside its run (top-level and helper-file
 * deferred reads, a getter the host reads through the api, and an allowed control).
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
 * handed (straight away, or after an await), and the relays that start a given function straight away, in a timer, or
 * in a `then`, and put the outcome under the slot they were given.
 * @returns {string[]} The module's lines.
 */
const moduleLines = () => [
	"const put = (slot, value) => { globalThis.__deferred[slot] = value; };",
	"const act = (v, a, slot) => {",
	"	try {",
	'		if (a === "read") return v.data.sec.val;',
	'		if (a === "call") return v.data.sec.peek();',
	'		if (a === "write") { v.data.sec.obj.x = 1; return v.data.sec.obj.x; }',
	'		if (a === "define") { v.data.sec.obj[slot] = 1; return v.data.sec.obj[slot]; }',
	'		if (a === "delete") { delete v.data.sec.obj[slot]; return v.data.sec.obj[slot]; }',
	'	} catch (e) { return "ERR:" + (e.code || e.constructor.name); }',
	"};",
	"const defs = {",
	"	sync: (v, a, slot) => { const seen = act(v, a, slot); put(slot, seen); return seen; },",
	"	await: async (v, a, slot) => { await new Promise((r) => setImmediate(r)); const seen = act(v, a, slot); put(slot, seen); return seen; }",
	"};",
	"const relays = {",
	"	direct: (f, v, a, s) => f(v, a, s),",
	"	timer: (f, v, a, s) => { setTimeout(() => f(v, a, s), 1); },",
	"	then: (f, v, a, s) => { void Promise.resolve().then(() => f(v, a, s)); }",
	"};",
	"export function outs() { return { d: defs, r: relays }; }",
	""
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(DATA, { recursive: true });
	mkdirSync(GA, { recursive: true });
	mkdirSync(GB, { recursive: true });
	mkdirSync(LOADS, { recursive: true });
	write("api/math.mjs", ["export function add(a, b) {", "\treturn a + b;", "}"]);
	write("data/sec.mjs", ["export const val = 5;", "export function peek() { return 5; }", "export const obj = { x: 0 };"]);
	write("ga/ga.mjs", moduleLines());
	write("gb/gb.mjs", moduleLines());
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
	// An export getter whose read starts the deferred read. The host cannot reach a module the run added (its tree
	// is the run's own), so the getter is read while the build evaluates the file, inside the run.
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
 * module's write, definition or deletion outside its own mount point is refused as not owned whatever the rules say,
 * on both runtimes. A read or a call of the denied module's own code is refused on both runtimes. A read or a call
 * whose access runs while the denied relay's code is on the stack — a straight start, a timer or a `then` — is
 * refused on both runtimes. A read or a call the denied relay started that picks up after the started function's own
 * `await` is refused on live (the promise is held to the modules whose code was running when it was made, so the
 * denied relay is among them); on async the started work runs in the started module's own flow, so it is allowed —
 * a gap already on next, nearest `#1810` and `#1809`.
 * @param {string} runtime - The runtime the row runs on ("async" or "live").
 * @param {string} handModule - The module whose plain relay starts the work.
 * @param {string} startModule - The module whose starter does the access.
 * @param {string} how - How the work picks up ("direct", "await", "timer" or "then").
 * @param {string} act - The act ("read", "call", "write", "define" or "delete").
 * @returns {string} The expected outcome ("allowed", `"ERR:PERMISSION_DENIED"` or `"ERR:LOOSE_SET_NOT_OWNED"`).
 */
function expectedFor(runtime, handModule, startModule, how, act) {
	if (act === "write" || act === "define" || act === "delete") return "ERR:" + W;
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
							if (act === "delete") api.data.sec.obj[slot] = 1;
							const starter = (await api[startModule].outs()).d[defKind];
							const relay = (await api[handModule].outs()).r[how === "await" ? "direct" : how];
							await startIn(relay, starter, place, act, slot);
							const seen = await slotOf(slot);
							const wanted = expectedFor(runtime, handModule, startModule, how, act);
							expect(seen).toBe(wanted === "allowed" ? (act === "read" || act === "call" ? 5 : undefined) : wanted);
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

		it("a denied module's write through the kept view is refused as not owned while the run's work is pending", async () => {
			const kept = await keepView();
			const starter = (await api.ga.outs()).d.sync;
			expect(await codeOf(() => starter(kept, "write", "kept"))).toBe("ERR:" + W);
		});

		it("a denied module's call through the kept view is refused while the run's work is pending", async () => {
			const kept = await keepView();
			const starter = (await api.ga.outs()).d.sync;
			expect(await codeOf(() => starter(kept, "call", "kept"))).toBe("ERR:" + D);
		});

		it("a denied module's write through the kept view is refused after the run added a module", async () => {
			const kept = await keepView(() => api.slothlet.api.add("ldk", path.join(LOADS, "ldk")));
			const starter = (await api.ga.outs()).d.sync;
			expect(await codeOf(() => starter(kept, "write", "kept"))).toBe("ERR:" + W);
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
