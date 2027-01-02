/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-handed-host-function-1979.test.vitest.mjs
 *	@Date: 2026-12-25T20:49:03-08:00 (1798260543)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T20:55:37-08:00 (1798260937)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A host function a module hands on, in a run the host opened, runs as far as that module may when it
 * comes back (`#1979`): docs/PERMISSIONS.md, "Overlapping calls", point 2, "a host function a module's code calls, hands
 * a timer or a promise, or fires with its own `emit()` runs as far as that module may". What Node calls back later has
 * only Node's frames below it, so the host's own function on the stack does not prove that the host started it: the job
 * running says who did, and where it says nothing the work is held to every module ("A flow no call waits for", "Where
 * the stack does not show who started it … it is held to every module"). The host function starts an allowed module's
 * function, whose read, call and write after its `await` are what each row asks.
 *
 * Fixture (written at run time): `data/sec.mjs` (`val`, `peek`); `gb/`, whose plain `late` does the access after an
 * `await`, and whose leaf `own` writes its own node late; `ga/`, denied `data.sec` and `gb.store`, handing a function on
 * in every way of its `kit`, as a plain function and from its leaf `hand`; `gc/`, a module that hands nothing on.
 */
import path from "node:path";
import { AsyncResource } from "node:async_hooks";
import { EventEmitter } from "node:events";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-handed-host-function-1979");
const D = "ERR:PERMISSION_DENIED";
const REFUSED = { read: D, call: D, write: D };
// Work held to every module — nothing names the module whose flow it is (a `then` the leaf hands the host's function
// to, whose callback Node runs with no frame of the leaf's below it) — reads and calls through the view as no module's
// and is refused, and its write is refused as not owned rather than by a rule (docs/PERMISSIONS.md, "Write
// Permissions"). A callback pinned to `ga` that calls `gb`'s function is `gb`'s write, held to `ga`'s rules beside it,
// which refuse it.
const NOT_OWNED = { read: D, call: D, write: "ERR:LOOSE_SET_NOT_OWNED" };
const LANDS = { read: 5, call: 5, write: "wrote" };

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

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	globalThis.__handed = {};
	write("api/math.mjs", ["export function add(a, b) { return a + b; }"]);
	write("data/sec.mjs", ["export const val = 5;", "export function peek() { return 5; }"]);
	write("gb/gb.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"const act = (v, a) => {",
		'	if (a === "read") return v.data.sec.val;',
		'	if (a === "call") return v.data.sec.peek();',
		"	v.gb.store.x = 1;",
		'	return "wrote";',
		"};",
		"const tell = (slot, f) => { try { globalThis.__handed[slot] = f(); } catch (e) { globalThis.__handed[slot] = 'ERR:' + (e.code ?? e); } };",
		"const late = async (v, a, slot) => { await null; tell(slot, () => act(v, a)); };",
		"export function outs() { return { d: { late } }; }",
		"export const store = { x: 0 };",
		"export function own(slot) { void (async () => { await null; tell(slot, () => { self.gb.store.x = 2; return self.gb.store.x; }); })(); }"
	]);
	write("gc/gc.mjs", ["export function idle() { return 1; }"]);
	write("ga/ga.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { EventEmitter } from "node:events";',
		'import { stat } from "node:fs";',
		'import { setTimeout as sleep } from "node:timers/promises";',
		"const kit = {",
		"	call: (h) => { h(); },",
		"	timeout: (h) => { setTimeout(h, 1); },",
		"	immediate: (h) => { setImmediate(h); },",
		"	interval: (h) => { globalThis.__handedInterval = setInterval(h, 1); },",
		"	microtask: (h) => { queueMicrotask(h); },",
		"	tick: (h) => { process.nextTick(h); },",
		"	then: (h) => { void Promise.resolve().then(h); },",
		"	await: async (h) => { await null; h(); },",
		"	sleep: async (h) => { await sleep(1); h(); },",
		'	emit: (h) => { const e = new EventEmitter(); e.on("x", h); e.emit("x"); },',
		'	emitTimer: (h) => { const e = new EventEmitter(); e.on("x", h); setTimeout(() => { e.emit("x"); }, 1); },',
		'	emitNode: (h) => { const e = new EventEmitter(); e.on("x", h); setTimeout(e.emit.bind(e), 1, "x"); },',
		'	onHost: (h, em) => { em.on("x", h); },',
		'	stat: (h) => { stat(".", h); },',
		'	resource: (h) => { new AsyncResource("g").runInAsyncScope(h); },',
		'	resourceBind: (h) => { setTimeout(new AsyncResource("g").bind(h), 1); },',
		'	resourceTimer: (h) => { const r = new AsyncResource("g"); setTimeout(r.runInAsyncScope.bind(r), 1, h); },',
		'	resourceGive: () => new AsyncResource("g"),',
		"	deep: (h) => { h(); }",
		"};",
		"export function outs() { return { kit }; }",
		"export function hand(way, h) { kit[way](h); }"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis.__handed;
	delete globalThis.__handedInterval;
});

/** The ways the host itself hands a function on, or runs it. */
const hostKit = {
	call: (h) => h(),
	timeout: (h) => {
		setTimeout(h, 1);
	},
	immediate: (h) => {
		setImmediate(h);
	},
	microtask: (h) => {
		queueMicrotask(h);
	},
	then: (h) => {
		void Promise.resolve().then(h);
	},
	await: async (h) => {
		await null;
		h();
	}
};

// How `ga`'s code hands the host's function on, from a plain function of its and from its leaf.
const WAYS = [
	...["call", "timeout", "immediate", "interval", "microtask", "tick", "then", "await", "sleep", "stat"],
	...["emit", "emitTimer", "emitNode", "resource", "resourceBind", "resourceTimer"]
];
/**
 * What the work gets that a host function `ga`'s leaf handed on starts. A `then` the leaf hands the function to has no
 * frame of the leaf's below the callback when it runs, so nothing names the leaf's module and the work is held to every
 * module (the write then is refused as not owned, docs/PERMISSIONS.md, "Write Permissions"). A way that runs the
 * function from the leaf's own resumed code (`await`, `sleep`) has the leaf's frame on the stack, so the work is the
 * leaf's module's, and its rules refuse every act.
 * @param {string} way - How the leaf handed it on.
 * @param {string} start - "call" or "then".
 * @returns {object} The outcomes.
 */
function leafAnswer(way, start) {
	if (way === "await" || way === "sleep") return REFUSED;
	return start === "then" && way !== "resourceBind" && way !== "resourceTimer" ? NOT_OWNED : REFUSED;
}

// Two steps in a row: what `ga` hands on is a host function that hands the next one on itself.
const STEPS = [
	["timeout", "timeout"],
	["timeout", "then"],
	["then", "timeout"],
	["await", "microtask"],
	["immediate", "await"]
];
// The host's own hand, with no module in it. The stack or the job's record shows the host's start of the first four; a
// timer's, an immediate's and the microtask queue's callback has neither, and is held to every module.
const OWN = [
	["call", LANDS],
	["then", LANDS],
	["await", LANDS],
	["then>await", LANDS],
	["timeout", REFUSED],
	["immediate", REFUSED],
	["microtask", REFUSED],
	["then>timeout", REFUSED]
];
const PLACES = {
	run: (C, fn) => C.run.self({}, (v) => void fn(v)),
	scope: (C, fn) => C.scope({ context: {}, self: true, fn: (v) => void fn(v) }),
	"a nested run": (C, fn) => C.run.self({}, () => C.run.self({}, (v) => void fn(v)))
};

describe.each([
	["eager", "precise"],
	["eager", "fast"],
	["lazy", "precise"],
	["lazy", "fast"]
])("a host function that comes back later in the host's run, live runtime, %s mode, %s attribution", (mode, attribution) => {
	const apis = {};
	let slots = 0;

	/**
	 * Make an instance, with one module denied what the rows read, call and write.
	 * @param {string|null} denied - The module, or null for no rule.
	 * @param {object} [more={}] - More of the permissions config.
	 * @returns {Promise<object>} The instance.
	 */
	async function makeApi(denied, more = {}) {
		const rules =
			denied === null ? [] : ["data.sec.**", "gb.store.**"].map((target) => ({ caller: `${denied}.**`, target, effect: "deny" }));
		const instance = await slothlet({
			base: path.join(ROOT, "api"),
			runtime: "live",
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", caller: { attribution }, rules, ...more }
		});
		for (const name of ["data", "ga", "gb", "gc"]) await instance.slothlet.api.add(name, path.join(ROOT, name));
		await instance.gb.store;
		return instance;
	}

	beforeAll(async () => {
		apis.ga = await makeApi("ga");
		apis.none = await makeApi(null);
		apis.owner = await makeApi(null, { policy: "deny", owner: true });
	});

	afterAll(async () => {
		for (const api of Object.values(apis)) await api.slothlet.shutdown();
	});

	/**
	 * Wait for a slot's outcome.
	 * @param {string} slot - The slot.
	 * @returns {Promise<*>} The outcome, or "never" when nothing came back.
	 */
	async function slotOf(slot) {
		const until = Date.now() + 5000;
		while (!(slot in globalThis.__handed) && Date.now() < until) await new Promise((resolve) => setImmediate(resolve));
		return slot in globalThis.__handed ? globalThis.__handed[slot] : "never";
	}

	/**
	 * Hand a host function on in a place, once for each act, and collect what `gb`'s function that it starts gets.
	 * @param {object} api - The instance.
	 * @param {string} place - The place.
	 * @param {function(Function, object, object): *} hand - Hands the function it is given on; also given the place's view
	 *   and `ga`'s plain functions.
	 * @param {string} [start="call"] - Whether the host function calls `gb`'s function or hands it to a `then`.
	 * @param {boolean} [opens=false] - Whether the host function opens a run of its own to start it in.
	 * @returns {Promise<{read: *, call: *, write: *}>} The outcomes.
	 */
	async function outcomes(api, place, hand, start = "call", opens = false) {
		const seen = {};
		const { kit } = await api.ga.outs();
		const { late } = (await api.gb.outs()).d;
		for (const act of ["read", "call", "write"]) {
			const slot = `${mode}-${attribution}-${slots++}`;
			await PLACES[place](api.slothlet.context, (view) => {
				let ran = false;
				const begin = (v) => {
					if (start === "call") void late(v, act, slot);
					else void Promise.resolve().then(late.bind(null, v, act, slot));
				};
				const handed = () => {
					clearInterval(globalThis.__handedInterval);
					if (ran) return;
					ran = true;
					if (opens) void api.slothlet.context.run.self({}, (v) => void begin(v));
					else begin(view);
				};
				hand(handed, view, kit);
			});
			seen[act] = await slotOf(slot);
		}
		return seen;
	}

	for (const place of Object.keys(PLACES)) {
		for (const start of ["call", "then"]) {
			const how = start === "call" ? "starts a function" : "hands a function to a then";
			for (const way of WAYS) {
				it(`handed on by a denied module's plain function (${way}) it ${how} as far as that module may, in ${place}`, async () => {
					expect(await outcomes(apis.ga, place, (h, view, kit) => kit[way](h), start)).toEqual(REFUSED);
				});
				it(`handed on by a denied module's leaf (${way}) it ${how} as far as that module may, in ${place}`, async () => {
					expect(await outcomes(apis.ga, place, (h, view) => void view.ga.hand(way, h), start)).toEqual(leafAnswer(way, start));
				});
			}
			for (const [first, second] of STEPS) {
				it(`handed on twice (${first}, then the host's ${second}) it ${how} as far as the denied module may, in ${place}`, async () => {
					expect(await outcomes(apis.ga, place, (h, view, kit) => kit[first](() => void hostKit[second](h)), start)).toEqual(REFUSED);
				});
			}
			for (const [ways, wanted] of OWN) {
				it(`run or handed on by the host itself (${ways}) it ${how} ${wanted === LANDS ? "as the host" : "held to every module"}, in ${place}`, async () => {
					const [first, second] = ways.split(">");
					const hand = (h) => void hostKit[first](second === undefined ? h : () => void hostKit[second](h));
					expect(await outcomes(apis.ga, place, hand, start)).toEqual(wanted);
				});
			}
			it(`registered by a denied module on the host's emitter it ${how} as the host where the host emits, in ${place}`, async () => {
				const hand = (h, view, kit) => {
					const emitter = new EventEmitter();
					kit.onHost(h, emitter);
					emitter.emit("x");
				};
				expect(await outcomes(apis.ga, place, hand, start)).toEqual(LANDS);
			});
			it(`entered by the host in a denied module's resource it ${how} as the host, in ${place}`, async () => {
				const hand = (h, view, kit) => void AsyncResource.prototype.runInAsyncScope.call(kit.resourceGive(), h);
				expect(await outcomes(apis.ga, place, hand, start)).toEqual(LANDS);
			});
		}
		for (const way of ["timeout", "immediate", "microtask"]) {
			it(`a run it opens there after a denied module handed it on (${way}) is not the host's, in ${place}`, async () => {
				expect(await outcomes(apis.ga, place, (h, view, kit) => kit[way](h), "call", true)).toEqual(REFUSED);
			});
		}
		it(`a denied module more than thirty-two frames further out is still asked, in ${place}`, async () => {
			const deep = (depth, h) => (depth === 0 ? h() : deep(depth - 1, h));
			expect(await outcomes(apis.ga, place, (h, view, kit) => kit.deep(() => deep(45, h)))).toEqual(REFUSED);
		});
		it(`with nothing denied it lands however it came back, in ${place}`, async () => {
			for (const way of WAYS) expect(await outcomes(apis.none, place, (h, view, kit) => kit[way](h)), way).toEqual(LANDS);
		});
		it(`a module's late write to its own node lands under a default deny with the owner grant, in ${place}`, async () => {
			const slot = `${mode}-${attribution}-${slots++}`;
			await PLACES[place](apis.owner.slothlet.context, (view) => void view.gb.own(slot));
			expect(await slotOf(slot)).toBe(2);
		});
	}
});
