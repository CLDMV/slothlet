/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-borrow-routing.test.vitest.mjs
 *	@Date: 2026-12-09T09:29:06-08:00 (1796837346)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T22:04:25-08:00 (1797055465)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Routing of a run's readers through its own view of a borrowed top-level key (#936, stage 1a).
 * @description
 * A run that has a tree of its own can hold the instance's nodes at some top-level keys instead of copies of them (the
 * work behind the internal switch of `helpers/tree-borrow`; nothing makes a run borrow by itself yet, so each row sets
 * the borrow up through `borrowKeys`). A borrowed key has to answer exactly as a key the run owns does today. Every
 * scenario therefore runs twice on a fresh instance: once with the switch off, where the run's full copy owns every key
 * (the expected answer), and once with the switch on and the keys borrowed. The two answers, and what the instance holds
 * after the run, must be equal.
 *
 * Eager and lazy, async and live. Rows where the owned run itself throws (Object.freeze of a captured lazy node, which
 * the stale forward cannot answer today) assert the eager answer instead.
 *
 * Fixture: `api_tests/api_test_936_borrow` (the base), its `extra` folder is what the run mounts to get a tree.
 * @module tests/vitests/suites/run/run-borrow-routing
 */

import path from "node:path";
import { types } from "node:util";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { borrowKeys, setTreeBorrow } from "#helpers/tree-borrow";
import { treeBorrowCounts } from "#helpers/flow-stores";

globalThis.__isProxy = (value) => types.isProxy(value);

const FIXTURE = path.resolve("api_tests", "api_test_936_borrow");
const BASE = path.join(FIXTURE, "api");
const EXTRA = path.join(FIXTURE, "extra");
const BORROW = ["data", "calls", "store"];

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

const safeCounts = (api) => {
	try {
		return treeBorrowCounts(api);
	} catch (error) {
		return "THROW:" + error?.name;
	}
};

const safe = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return "THROW:" + (error?.code ?? error?.name) + ":" + String(error?.message).slice(0, 80);
	}
};

/**
 * Run one scenario on a fresh instance. `owned` leaves the switch off: the run's copy holds every key. `borrow` turns the
 * switch on and makes the run's root hold the instance's nodes at BORROW after the run's own add.
 * @param {{mode: string, runtime: string}} cfg - The configuration.
 * @param {"owned"|"borrow"} variant - Which of the two.
 * @param {object} sc - The scenario: `inRun`, `outside`, `after`.
 * @returns {Promise<{out: *, post: *, counts: object, during: object}>} What the run answered and the instance held after.
 */
async function scenario(cfg, variant, sc) {
	let result = null;
	const before = setTreeBorrow(variant === "borrow");
	const api = await slothlet({ base: BASE, mode: cfg.mode, runtime: cfg.runtime, silent: true });
	try {
		await api.calls.capture();
		await api.calls.captureMore();
		if (sc.round4 === true) await api.calls.captureRound4();
		let started;
		const startedP = new Promise((resolve) => (started = resolve));
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		let during = null;
		const runP = api.slothlet.context.run.self({}, async (view) => {
			await api.slothlet.api.add("extra", EXTRA);
			if (variant === "borrow") borrowKeys(view, BORROW);
			during = treeBorrowCounts(api);
			started();
			await gate;
			const ev = (src) => safe(() => api.calls.evalCold(src));
			return safe(async () => {
				const got = await sc.inRun({ api, view, ev, variant });
				try {
					return JSON.parse(JSON.stringify(got ?? null));
				} catch (error) {
					return "UNSERIALIZABLE:" + error?.code;
				}
			});
		});
		await startedP;
		if (sc.outside) await sc.outside(api);
		release();
		const out = await runP;
		const post = sc.after ? await safe(() => sc.after(api)) : null;
		const counts = await settled(api);
		result = { out, post, during, counts, afterShutdown: null };
		return result;
	} finally {
		await api.shutdown();
		if (result !== null) result.afterShutdown = safeCounts(api);
		setTreeBorrow(before);
	}
}

// A run's copy is let go once the run's work has settled, on a later idle macrotask; wait for the borrower count to reach
// `borrowers` (none by default), bounded, instead of guessing a delay.
const settled = async (api, borrowers = 0) => {
	for (let attempt = 0; attempt < 100 && treeBorrowCounts(api).borrowers !== borrowers; attempt++)
		await new Promise((resolve) => setTimeout(resolve, 10));
	return treeBorrowCounts(api);
};

const LAZY_FREEZE = { lazyFreeze: true };

const SCENARIOS = {
	// MF1: a write then a method through the run's view, through api, through a captured reference; no loop.
	"MF1 self write then method": { inRun: ({ ev }) => ev("(self.data.obj.x = 1, self.data.obj.method())"), after: (api) => api.data.obj.x },
	"MF1 api write then method": { inRun: ({ api }) => ((api.data.obj.x = 2), api.data.obj.method()), after: (api) => api.data.obj.x },
	"MF1 captured write then method": {
		inRun: ({ ev }) => ev("(cap.obj.x = 3, [cap.obj.method(), self.data.obj.x])"),
		after: (api) => api.data.obj.x
	},
	"MF1 view call of a leaf": { inRun: async ({ view }) => [await view.calls.ping(5), await view.calls.getSelfN()] },
	// MF2: closing a borrowed node through a captured reference, through `this` and through self.
	"MF2 captured preventExtensions": {
		inRun: ({ ev }) =>
			ev(
				"(Object.preventExtensions(cap.obj2), [Object.isExtensible(cap.obj2), Object.isExtensible(self.data.obj2), (cap.obj2.z = 1, 'z' in self.data.obj2)])"
			),
		after: (api) => [Object.isExtensible(api.data.obj2), "z" in api.data.obj2]
	},
	"MF2 captured freeze": {
		...LAZY_FREEZE,
		inRun: ({ ev }) => ev("(Object.freeze(cap.obj2), [Object.isFrozen(cap.obj2), Object.isFrozen(self.data.obj2)])"),
		after: (api) => [Object.isFrozen(api.data.obj2), Object.isExtensible(api.data.obj2)]
	},
	"MF2 this freeze via captured": {
		...LAZY_FREEZE,
		inRun: ({ ev }) => ev("[cap.obj.freezeSelf(), Object.isFrozen(self.data.obj)]"),
		after: (api) => Object.isFrozen(api.data.obj)
	},
	"MF2 self freeze": {
		inRun: ({ ev }) => ev("(Object.freeze(self.data.obj2), [Object.isFrozen(self.data.obj2)])"),
		after: (api) => Object.isFrozen(api.data.obj2)
	},
	"MF2 captured close then write": {
		inRun: ({ ev }) =>
			ev(
				"(Object.preventExtensions(cap.obj2), cap.obj2.y = 2, [self.data.obj2.y, Object.isExtensible(self.data.obj2), (self.data.obj2.w = 3, self.data.obj2.w)])"
			),
		after: (api) => [Object.isExtensible(api.data.obj2), "y" in api.data.obj2, "w" in api.data.obj2]
	},
	"MF2 captured freeze then self write": {
		...LAZY_FREEZE,
		inRun: ({ ev }) => ev("(Object.freeze(cap.obj2), (self.data.obj2.a = 5, self.data.obj2.a))"),
		after: (api) => api.data.obj2.a
	},
	// MF3: the host's writes on a borrowed key reach the instance and the run.
	"MF3 A host write, module reads": {
		inRun: async ({ api }) => {
			api.data.cfg.n = 7;
			return [await api.calls.getSelfN(), api.data.cfg.n];
		},
		after: (api) => api.data.cfg.n
	},
	"MF3 B module write, host write, host read": {
		inRun: async ({ api }) => {
			await api.calls.setSelfN(5);
			api.data.cfg.n = 7;
			return [api.data.cfg.n, await api.calls.getSelfN()];
		},
		after: (api) => api.data.cfg.n
	},
	"MF3 C host front o.x": {
		inRun: async ({ api, ev }) => {
			const o = api.data.obj;
			o.x = 11;
			return [o.x, await ev("self.data.obj.x")];
		},
		after: (api) => api.data.obj.x
	},
	"MF3 D module write, host reads": {
		inRun: async ({ api }) => {
			await api.calls.setSelfN(5);
			return api.data.cfg.n;
		},
		after: (api) => api.data.cfg.n
	},
	// MF4: a built-in data node captured before the run, written by method inside it.
	"MF4 captured store.set": {
		inRun: ({ ev }) => ev("(cap.store.set('k', 2), [cap.store.get('k'), self.store.get('k'), self.store.size])"),
		after: (api) => [api.store.has("k"), api.store.size]
	},
	"MF4 store identity": {
		inRun: ({ ev }) => ev("[globalThis.__isProxy(cap.store), cap.store instanceof Map, globalThis.__isProxy(self.store)]")
	},
	// MF5: seven readers answer the start values after the instance changed outside the run.
	"MF5 readers after outside change": {
		outside: (api) => {
			api.data.obj.x = 9;
			api.data.cfg.n = 9;
		},
		inRun: async ({ api, ev }) => [
			await ev("self.data.obj.x"),
			await ev("cap.obj.x"),
			await ev("cap.obj.method()"),
			await ev("cap.data.cfg.n"),
			api.data.obj.x,
			api.data.obj.method(),
			await api.calls.getSelfN()
		],
		after: (api) => [api.data.obj.x, api.data.cfg.n]
	},
	// The one-shot call pass: a captured reference written inside a leaf the run calls through self stays in the run.
	"PASS captured write inside a leaf": {
		inRun: ({ ev }) => ev("[self.calls.writeCaptured(4), self.data.obj.x]"),
		after: (api) => api.data.obj.x
	}
};

// Rows R13-R22: each write shape from module code (self), from host code (api) and from the held view.
const SHAPES = {
	R13: ["assignment", "(T.cfg.n = 3, T.cfg.n)"],
	R14: [
		"defineProperty",
		"(Object.defineProperty(T.cfg, 'd', { value: 1, configurable: true, enumerable: true, writable: true }), [T.cfg.d, 'd' in T.cfg])"
	],
	R15: ["delete", "(delete T.cfg.n, ['n' in T.cfg, T.cfg.n])"],
	R16: ["setPrototypeOf", "(Object.setPrototypeOf(T.cfg, { inherited: 1 }), [T.cfg.inherited, Object.getPrototypeOf(T.cfg).inherited])"],
	R17a: ["preventExtensions", "(Object.preventExtensions(T.obj2), [Object.isExtensible(T.obj2), (T.obj2.q = 1, 'q' in T.obj2)])"],
	R17b: ["seal", "(Object.seal(T.obj2), [Object.isSealed(T.obj2), (T.obj2.a = 2, T.obj2.a), (delete T.obj2.a, T.obj2.a)])"],
	R17c: ["freeze", "(Object.freeze(T.obj2), [Object.isFrozen(T.obj2), (T.obj2.a = 2, T.obj2.a)])"],
	R18a: ["array element write", "(T.list[0] = 9, [T.list[0], T.list.length])"],
	R18b: ["array push", "(T.list.push(4), [T.list.length, T.list[3]])"],
	R20: ["this write in a method", "[T.obj.bump(), T.obj.x]"],
	R22: ["read-your-write", "(T.cfg.n = 2, T.cfg.n)"]
};
const SOURCES = {
	self: (body) => ({ inRun: ({ ev }) => ev(body.replaceAll("T.", "self.data.")) }),
	api: (body) => ({
		inRun: ({ api }) => new Function("T", `return ${body.replaceAll("T.", "T.")}`)(api.data)
	}),
	view: (body) => ({
		inRun: ({ view }) => new Function("T", `return ${body}`)(view.data)
	})
};
for (const [row, [label, body]] of Object.entries(SHAPES)) {
	for (const [source, make] of Object.entries(SOURCES)) {
		SCENARIOS[`${row} ${label} from ${source}`] = {
			...make(body),
			...(row === "R17c" ? LAZY_FREEZE : {}),
			after: (api) =>
				JSON.parse(
					JSON.stringify({
						cfg: api.data.cfg,
						list: [...api.data.list],
						frozen: Object.isFrozen(api.data.obj2),
						sealed: Object.isSealed(api.data.obj2),
						ext: Object.isExtensible(api.data.obj2),
						x: api.data.obj.x,
						proto: api.data.cfg.inherited ?? null,
						d: api.data.cfg.d ?? null
					})
				)
		};
	}
}
// R19: a write through a reference captured before the run.
SCENARIOS["R19 captured write"] = {
	inRun: ({ ev }) => ev("(cap.obj.x = 6, [cap.obj.x, self.data.obj.x])"),
	after: (api) => api.data.obj.x
};

// R44: code a view trap runs (a getter, a setter, a module's own Proxy) writes through a node captured before the run: the
// write stays in the run, the instance is untouched.
const NONCONFIG = "{ value: 57, configurable: false, writable: true, enumerable: true }";
Object.assign(SCENARIOS, {
	"R44 getter through self": {
		inRun: ({ ev }) => ev("[self.data.acc.leak, cap.obj2.lk, self.data.obj2.lk]"),
		after: (api) => api.data.obj2.lk ?? null
	},
	"R44 getter through a captured reference": {
		inRun: ({ ev }) => ev("[cap.data.acc.leak, cap.obj2.lk, self.data.obj2.lk]"),
		after: (api) => api.data.obj2.lk ?? null
	},
	"R44 getter through the host api": {
		inRun: async ({ api, ev }) => [api.data.acc.leak, await ev("self.data.obj2.lk"), api.data.obj2.lk ?? null],
		after: (api) => api.data.obj2.lk ?? null
	},
	"R44 setter": {
		inRun: ({ ev }) => ev("(self.data.acc.put = 5, [self.data.obj2.lk2, cap.obj2.lk2])"),
		after: (api) => api.data.obj2.lk2 ?? null
	},
	"R44 setter through the host api": {
		inRun: async ({ api, ev }) => ((api.data.acc.put = 6), [await ev("self.data.obj2.lk2"), api.data.obj2.lk2 ?? null]),
		after: (api) => api.data.obj2.lk2 ?? null
	},
	"R44 module Proxy": {
		inRun: ({ ev }) => ev("[self.data.prox.p, self.data.obj2.lk3, cap.obj2.lk3]"),
		after: (api) => api.data.obj2.lk3 ?? null
	},
	// R45: a host write through a built-in's method on a borrowed key reaches the instance, as it does on an owned key.
	"R45 host Map.set": {
		inRun: async ({ api, ev }) => (
			api.data.map.set("h", 1),
			[api.data.map.get("h"), await ev("self.data.map.get('h')"), await ev("cap.data.map.get('h')")]
		),
		after: (api) => [api.data.map.get("h") ?? null, api.data.map.size]
	},
	"R45 host store.set through a held front": {
		inRun: async ({ api, ev }) => {
			const held = api.store;
			held.set("hs", 2);
			return [held.get("hs"), api.store.get("hs"), await ev("self.store.get('hs')"), await ev("cap.store.get('hs')")];
		},
		after: (api) => [api.store.get("hs") ?? null, api.store.size]
	},
	"R45 host Date.setTime": {
		inRun: async ({ api, ev }) => (api.data.date.setTime(5000), [api.data.date.getTime(), await ev("self.data.date.getTime()")]),
		after: (api) => api.data.date.getTime()
	},
	"R45 proxy identity of a host built-in": {
		inRun: ({ api }) => [globalThis.__isProxy(api.data.map), api.data.map instanceof Map]
	},
	// Symbol-keyed members of a borrowed node.
	"SYM toPrimitive through self": { inRun: ({ ev }) => ev("[String(self.data.conv), `${self.data.conv}`]") },
	"SYM iterator through self": { inRun: ({ ev }) => ev("[...self.data.iter]") },
	"SYM member read": { inRun: ({ ev }) => ev("typeof self.data.conv[Symbol.toPrimitive]") },
	"SYM through a captured reference": { inRun: ({ ev }) => ev("[String(cap.data.conv), [...cap.data.iter]]") },
	"SYM through the host api": { inRun: ({ api }) => [String(api.data.conv), [...api.data.iter]] },
	"SYM own keys": { inRun: ({ ev }) => ev("Reflect.ownKeys(self.data.iter).map(String)") },
	// A non-configurable define through a view: the view's own target has to hold it for the proxy invariant.
	"DP host define non-configurable": {
		inRun: ({ api }) => (
			Object.defineProperty(api.data.obj, "x", { value: 57, configurable: false, writable: true, enumerable: true }),
			[api.data.obj.x, Object.getOwnPropertyDescriptor(api.data.obj, "x").configurable]
		),
		after: (api) => api.data.obj.x
	},
	"DP module handed the host's node": {
		inRun: ({ api }) => api.calls.defineOn(api.data.obj),
		after: (api) => api.data.obj.x
	},
	"DP self define non-configurable": {
		inRun: ({ ev }) =>
			ev(
				`(Object.defineProperty(self.data.obj, 'x', ${NONCONFIG}), [self.data.obj.x, Object.getOwnPropertyDescriptor(self.data.obj, 'x').configurable])`
			),
		after: (api) => api.data.obj.x
	},
	// The same define on a key the run owns (the run's own add): it threw before the view's target held the member.
	"DP self define non-configurable on an owned key": {
		expected: [57, false],
		inRun: ({ ev }) =>
			ev(
				`(Object.defineProperty(self.extra.obj, 'x', ${NONCONFIG}), [self.extra.obj.x, Object.getOwnPropertyDescriptor(self.extra.obj, 'x').configurable])`
			)
	},
	// The registry: a reload or a restart inside the run, then the counts at run end and at shutdown.
	"REG reload in the run": {
		inRun: async ({ api, ev }) => (await api.slothlet.reload(), [await ev("self.data.obj.x").catch(() => null), api.data.obj.x]),
		after: (api) => api.data.obj.x
	},
	"REG restart in the run": {
		inRun: async ({ api }) => {
			api.data.obj.x = 3;
			await api.slothlet.restart();
			return api.data.obj.x;
		},
		after: (api) => api.data.obj.x
	},
	"REG module write then restart": {
		inRun: async ({ api }) => {
			await api.calls.setSelfN(4);
			await api.slothlet.restart();
			return [api.data.cfg.n, await api.calls.getSelfN()];
		},
		after: (api) => api.data.cfg.n
	},
	"REG nested run reads and writes": {
		inRun: async ({ api, view }) =>
			api.slothlet.context.run.self({}, async (inner) => {
				inner.data.cfg.n = 8;
				return [inner.data.cfg.n, view.data.cfg.n];
			}),
		after: (api) => api.data.cfg.n
	},
	"REG nested run restart": {
		inRun: async ({ api }) =>
			api.slothlet.context.run.self({}, async (inner) => {
				inner.data.obj.x = 2;
				await api.slothlet.restart();
				return typeof api.data;
			}),
		after: (api) => api.data.obj.x
	}
});

// R46: the host's write through a borrowed key runs a module's setter, and a module Proxy's set and defineProperty traps, once.
Object.assign(SCENARIOS, {
	"R46 host setter runs once": {
		inRun: async ({ api, ev }) => (
			(api.data.acc2.put2 = 7),
			[await ev("self.data.cfg.cnt"), await api.calls.getNoted(), api.data.cfg.cnt ?? null, await ev("cap.data.cfg.cnt")]
		),
		after: async (api) => [api.data.cfg.cnt ?? null, await api.calls.getNoted()]
	},
	"R46 self setter runs once": {
		inRun: async ({ api, ev }) => (
			await ev("(self.data.acc2.put2 = 7, 1)"),
			[await ev("self.data.cfg.cnt"), await api.calls.getNoted(), api.data.cfg.cnt ?? null]
		),
		after: async (api) => [api.data.cfg.cnt ?? null, await api.calls.getNoted()]
	},
	"R46 host Proxy set": {
		inRun: async ({ api, ev }) => (
			(api.data.prox2.k = 3),
			[api.data.prox2.k, await ev("self.data.prox2.k"), await ev("self.data.cfg.ps ?? null"), api.data.cfg.ps ?? null]
		),
		after: (api) => [api.data.cfg.ps ?? null, api.data.prox2.k ?? null]
	},
	"R46 host Proxy defineProperty": {
		inRun: async ({ api, ev }) => (
			Object.defineProperty(api.data.prox2, "d", { value: 3, configurable: true, enumerable: true, writable: true }),
			[api.data.prox2.d, await ev("self.data.prox2.d"), await ev("self.data.cfg.pd ?? null"), api.data.cfg.pd ?? null]
		),
		after: (api) => [api.data.cfg.pd ?? null, api.data.prox2.d ?? null]
	},
	"R46 self Proxy set": {
		inRun: async ({ api, ev }) => [
			await ev("(self.data.prox2.k = 3, [self.data.prox2.k, self.data.cfg.ps ?? null])"),
			api.data.cfg.ps ?? null
		],
		after: (api) => [api.data.cfg.ps ?? null, api.data.prox2.k ?? null]
	}
});

// O4: a host read and a host write made inside a run nested in the one that borrows.
Object.assign(SCENARIOS, {
	"O4 nested write, host and view reads": {
		inRun: ({ api, view }) =>
			api.slothlet.context.run.self({}, async (inner) => {
				inner.data.cfg.n = 8;
				return [inner.data.cfg.n, api.data.cfg.n, view.data.cfg.n];
			}),
		after: (api) => api.data.cfg.n
	},
	"O4 nested host write": {
		inRun: ({ api, view }) =>
			api.slothlet.context.run.self({}, async (inner) => {
				api.data.cfg.n = 4;
				return [inner.data.cfg.n, api.data.cfg.n, view.data.cfg.n, await api.calls.getSelfN()];
			}),
		after: (api) => api.data.cfg.n
	},
	"O4 nested host write, then the nested run writes": {
		inRun: ({ api, view }) =>
			api.slothlet.context.run.self({}, async (inner) => {
				api.data.cfg.n = 4;
				inner.data.cfg.n = 8;
				return [inner.data.cfg.n, api.data.cfg.n, view.data.cfg.n];
			}),
		after: (api) => api.data.cfg.n
	},
	"O4 nested host write on an object and a built-in": {
		inRun: ({ api, view }) =>
			api.slothlet.context.run.self({}, async (inner) => {
				api.data.obj.x = 6;
				api.data.map.set("n", 1);
				return [inner.data.obj.x, api.data.obj.x, view.data.obj.x, api.data.map.get("n"), view.data.map.get("n")];
			}),
		after: (api) => [api.data.obj.x, api.data.map.get("n") ?? null]
	},
	"O4 nested host setter": {
		inRun: ({ api, view }) =>
			api.slothlet.context.run.self({}, async () => {
				api.data.acc2.put2 = 1;
				return [api.data.cfg.cnt ?? null, view.data.cfg.cnt ?? null, await api.calls.getNoted()];
			}),
		after: async (api) => [api.data.cfg.cnt ?? null, await api.calls.getNoted()]
	}
});

// O5: a getter the host defined on the api root calls a module function that writes a captured node. It is defined in the run,
// so it runs when the run reads it: the write stays in the run, for every reader.
const ROOT_GETTER = (api) => Object.defineProperty(api, "rg", { get: () => api.calls.writeRoot(), configurable: true, enumerable: true });
Object.assign(SCENARIOS, {
	"O5 root getter through self": {
		inRun: ({ api, ev }) => (ROOT_GETTER(api), ev("[self.rg, self.data.obj2.rg ?? null, cap.obj2.rg ?? null]")),
		after: (api) => api.data.obj2.rg ?? null
	},
	"O5 root getter through the view": {
		inRun: ({ api, view }) => (ROOT_GETTER(api), [view.rg, view.data.obj2.rg ?? null]),
		after: (api) => api.data.obj2.rg ?? null
	},
	"O5 root getter through the host": {
		inRun: async ({ api, ev }) => (ROOT_GETTER(api), [api.rg, await ev("self.data.obj2.rg ?? null"), api.data.obj2.rg ?? null]),
		after: (api) => api.data.obj2.rg ?? null
	},
	"O5 root getter read by each reader": {
		inRun: async ({ api, ev, view }) => (ROOT_GETTER(api), [view.rg, api.rg, await ev("self.rg"), await ev("self.data.obj2.rg ?? null")]),
		after: (api) => api.data.obj2.rg ?? null
	},
	"O5 root getter deleted in the run": {
		inRun: async ({ api, ev, view }) => (
			ROOT_GETTER(api),
			[view.rg, delete api.rg, view.rg ?? null, await ev("self.rg ?? null"), await ev("self.data.obj2.rg ?? null")]
		),
		after: (api) => [api.rg ?? null, api.data.obj2.rg ?? null]
	}
});

// R3: the review's third round (#936): what a run holds as its own, the host's Proxy, and nested runs. Each row also has the
// answers the run reads and what the instance holds after the run compared with an owned run, in the four configurations.
const nested = (api, fn) => api.slothlet.context.run.self({}, fn);
Object.assign(SCENARIOS, {
	// rows 1 and 1b: a getter the run holds (defined by the host, or by self) writes a node a module captured; it stays in the run
	"R3-1 folder getter defined by the host": {
		inRun: async ({ api, ev, view }) => (
			Object.defineProperty(api.data, "fg", { get: () => api.calls.writeRoot(), configurable: true, enumerable: true }),
			[
				await view.data.fg,
				await api.data.fg,
				await ev("self.data.fg"),
				await ev("self.data.obj2.rg ?? null"),
				await ev("cap.obj2.rg ?? null"),
				api.data.obj2.rg ?? null
			]
		),
		after: (api) => [api.data.obj2.rg ?? null, "fg" in api.data]
	},
	"R3-1b folder getter defined by self, writes a captured node": {
		inRun: async ({ api, ev }) => [
			await ev(
				"(Object.defineProperty(self.data, 'fg2', { get() { cap.obj2.f2 = (cap.obj2.f2 ?? 0) + 1; return cap.obj2.f2 }, configurable: true }), [self.data.fg2, cap.data.fg2, self.data.obj2.f2])"
			),
			api.data.fg2 ?? null,
			api.data.obj2.f2 ?? null
		],
		after: (api) => [api.data.obj2.f2 ?? null, "fg2" in api.data]
	},
	// rows 2, 3, 5: the Proxy the host is handed for a module's own
	"R3-2 the host's Proxy is one object": {
		inRun: async ({ api }) => [
			api.data.prox2 === api.data.prox2,
			api.data.prox3 === api.data.prox3,
			typeof api.data.prox2,
			globalThis.__isProxy(api.data.prox2)
		]
	},
	"R3-3 the host's Proxy handed to module code": {
		inRun: async ({ api, ev }) => [
			await api.calls.sameAsSelf(api.data.prox2, "prox2"),
			await api.calls.writeVia(api.data.prox2, "k", 9),
			api.data.prox2.k ?? null,
			await ev("self.data.prox2.k ?? null"),
			await ev("self.data.cfg.ps ?? null"),
			api.data.cfg.ps ?? null
		],
		after: (api) => [api.data.cfg.ps ?? null, api.data.prox2.k ?? null]
	},
	"R3-5 Reflect.set with another receiver on a module Proxy": {
		inRun: async ({ api, ev }) => {
			const receiver = {};
			return [
				Reflect.set(api.data.prox3, "q", 4, receiver),
				receiver.q ?? null,
				api.data.prox3.q ?? null,
				await ev("self.data.prox3.q ?? null")
			];
		},
		after: (api) => api.data.prox3.q ?? null
	},
	// row 4: the trap runs once, and the run reads what it wrote through a node the module captured
	"R3-4 host write through a module Proxy over a node": {
		inRun: async ({ api, ev }) => (
			(api.data.prox5.pz = 3),
			[
				api.data.prox5.pz ?? null,
				await ev("self.data.obj2.pz ?? null"),
				await ev("cap.obj2.pz ?? null"),
				api.data.obj2.pz ?? null,
				await api.calls.getBumps()
			]
		),
		after: async (api) => [api.data.obj2.pz ?? null, await api.calls.getBumps()]
	},
	"R3-4b host write through a module Proxy that counts in a node": {
		inRun: async ({ api, ev }) => {
			api.data.prox2.k = 4;
			return [api.data.prox2.k ?? null, api.data.cfg.ps ?? null, await ev("self.data.cfg.ps ?? null")];
		},
		after: (api) => [api.data.cfg.ps ?? null, api.data.prox2.k ?? null]
	},
	// row 6: a run opened in the borrowing one forks its own tree, and the host writes there or in a run opened under it
	"R3-6 middle run forks its own tree": {
		inRun: ({ api, view }) =>
			nested(api, async (inner2) => {
				await api.slothlet.api.add("extra2", EXTRA);
				return nested(api, async (inner3) => {
					api.data.cfg.n = 5;
					inner3.data.obj.x = 6;
					return [
						api.data.cfg.n,
						inner3.data.cfg.n,
						inner2.data.cfg.n,
						view.data.cfg.n,
						inner3.data.obj.x,
						inner2.data.obj.x,
						view.data.obj.x,
						await api.calls.getSelfN()
					];
				});
			}),
		after: (api) => [api.data.cfg.n, api.data.obj.x]
	},
	"R3-6b the host writes in the middle run that forked": {
		inRun: ({ api, view }) =>
			nested(api, async (inner2) => {
				await api.slothlet.api.add("extra2", EXTRA);
				api.data.cfg.n = 5;
				api.data.acc2.put2 = 1;
				return [
					api.data.cfg.n,
					inner2.data.cfg.n,
					view.data.cfg.n,
					await api.calls.getSelfN(),
					api.data.cfg.cnt ?? null,
					await api.calls.getNoted()
				];
			}),
		after: async (api) => [api.data.cfg.n, api.data.cfg.cnt ?? null, await api.calls.getNoted()]
	},
	// row 7: a nested run borrows the key its parent borrows; the setter runs once and the parent sees the writes
	"R3-7 nested run borrows the key the parent borrows": {
		inRun: ({ api, view, variant }) =>
			nested(api, async (inner) => {
				await api.slothlet.api.add("extra2", EXTRA);
				if (variant === "borrow") borrowKeys(inner, ["data"]);
				inner.data.cfg.n = 5;
				api.data.obj.x = 6;
				api.data.acc2.put2 = 1;
				return [
					inner.data.cfg.n,
					view.data.cfg.n,
					api.data.cfg.n,
					inner.data.obj.x,
					view.data.obj.x,
					api.data.obj.x,
					await api.calls.getSelfN(),
					api.data.cfg.cnt ?? null,
					await api.calls.getNoted()
				];
			}),
		after: async (api) => [api.data.cfg.n, api.data.obj.x, api.data.cfg.cnt ?? null, await api.calls.getNoted()]
	},
	// row 8: three runs deep, the host's setter and Proxy
	"R3-8 three runs deep, the host's setter and Proxy": {
		inRun: ({ api, view }) =>
			nested(api, () =>
				nested(api, async (inner3) => {
					api.data.acc2.put2 = 1;
					api.data.prox2.k = 4;
					return [
						inner3.data.cfg.cnt ?? null,
						view.data.cfg.cnt ?? null,
						await api.calls.getNoted(),
						api.data.cfg.ps ?? null,
						view.data.prox2.k ?? null
					];
				})
			),
		after: async (api) => [api.data.cfg.cnt ?? null, await api.calls.getNoted(), api.data.cfg.ps ?? null, api.data.prox2.k ?? null]
	},
	// row 9: a read-only member the run fixed answers a plain read, and refuses a write as an object does
	"R3-9 fixed read-only member: write, then read": {
		inRun: ({ ev }) =>
			ev(
				"(() => { 'use strict'; Object.defineProperty(self.data.obj2, 'nc', { value: 1, configurable: false, writable: false, enumerable: true }); let w; try { self.data.obj2.nc = 2; w = 'wrote' } catch (e) { w = e.name } return [self.data.obj2.nc, w, Object.getOwnPropertyDescriptor(self.data.obj2, 'nc').writable, cap.obj2.nc ?? null] })()"
			),
		after: (api) => api.data.obj2.nc ?? null,
		expected: [1, "TypeError", false, 1]
	}
});

// R4: the fourth review round (#936): what a run nested in the borrowing one changes stays in it; a node setter and a Proxy's
// traps run once on the instance; a nested run sees what the run it was opened in writes through its view. Each row reads
// what the parent holds after the nested run ended as well as inside it.
const withExtra = async (api, inner, variant, keys = ["data"]) => {
	await api.slothlet.api.add("extra2", EXTRA);
	if (variant === "borrow") borrowKeys(inner, keys);
};
Object.assign(SCENARIOS, {
	"R4-1 a nested run's write stays in it": {
		inRun: async ({ api, view, ev, variant }) => {
			const inside = await nested(api, async (inner) => {
				await withExtra(api, inner, variant);
				inner.data.obj.x = 11;
				return [inner.data.obj.x, view.data.obj.x];
			});
			return [inside, view.data.obj.x, await ev("self.data.obj.x"), api.data.obj.x];
		},
		after: (api) => api.data.obj.x
	},
	"R4-1b sibling nested runs": {
		inRun: async ({ api, view, variant }) => {
			const writes = [
				(inner) => (inner.data.obj.x = 11),
				(inner) => (inner.data.cfg.n = 12),
				(inner) => (inner.data.obj2.q = 13),
				(inner) => (inner.data.cfg.m = 14)
			];
			const inside = [];
			for (const write of writes)
				inside.push(
					await nested(api, async (inner) => {
						await withExtra(api, inner, variant);
						write(inner);
						return [inner.data.obj.x, inner.data.cfg.n, inner.data.obj2.q ?? null, inner.data.cfg.m ?? null];
					})
				);
			return [inside, view.data.obj.x, view.data.cfg.n, view.data.obj2.q ?? null, view.data.cfg.m ?? null, api.data.cfg.n];
		},
		after: (api) => [api.data.obj.x, api.data.cfg.n, api.data.obj2.q ?? null, api.data.cfg.m ?? null]
	},
	"R4-1c a nested run's write, then the parent restarts": {
		inRun: async ({ api, view, variant }) => {
			const first = await nested(api, async (inner) => {
				await withExtra(api, inner, variant);
				inner.data.obj.x = 51;
				return [inner.data.obj.x, inner.data.cfg.n];
			});
			await api.slothlet.restart();
			view.data.obj.x = 52;
			api.data.cfg.n = 53;
			const second = await nested(api, async (inner) => {
				await withExtra(api, inner, variant);
				return [inner.data.obj.x, inner.data.cfg.n];
			});
			return [first, second, view.data.obj.x, view.data.cfg.n];
		},
		after: (api) => [api.data.obj.x, api.data.cfg.n]
	},
	"R4-1d three runs deep, a write through a node a getter returns": {
		// Guard, lazy mode only: marks the scenario so expectedFor reports a throwing outer read of the lent node (see the branch in expectedFor).
		lazyOuterLent: true,
		inRun: async ({ api, view, variant }) => {
			const deep = await nested(api, async (inner2) => {
				await withExtra(api, inner2, variant);
				return nested(api, async (inner3) => {
					await api.slothlet.api.add("extra3", EXTRA);
					if (variant === "borrow") borrowKeys(inner3, ["data"]);
					inner3.data.lent.node.z = 19;
					return [inner3.data.lent.node.z, inner3.data.obj2.z ?? null, inner2.data.obj2.z ?? null];
				});
			});
			// The outer read of the lent node is read on its own, so a throw there is reported as that read's answer.
			let outer;
			try {
				outer = view.data.lent.node.z ?? null;
			} catch (error) {
				outer = "THROW:" + error?.name;
			}
			return [deep, view.data.obj2.z ?? null, outer, api.data.obj2.z ?? null];
		},
		after: (api) => api.data.obj2.z ?? null
	},
	"R4-2 a node setter behind a module Proxy's trap runs once": {
		round4: true,
		inRun: async ({ api, view, ev }) => {
			api.data.proxA.k = 66;
			return [
				api.data.cfg.cnt ?? null,
				view.data.cfg.cnt ?? null,
				await ev("self.data.cfg.cnt ?? null"),
				await api.calls.getNoted(),
				api.data.proxA.k ?? null
			];
		},
		after: async (api) => [api.data.cfg.cnt ?? null, await api.calls.getNoted()]
	},
	"R4-3 a Proxy's trap writing through self stays in the run": {
		round4: true,
		inRun: async ({ api, view, ev }) => {
			api.data.proxV.k = 68;
			return [api.data.cfg.sv ?? null, view.data.cfg.sv ?? null, await ev("self.data.cfg.sv ?? null"), await ev("cap.data.cfg.sv ?? null")];
		},
		after: (api) => api.data.cfg.sv ?? null
	},
	"R4-4 a write through the parent's view inside a nested run": {
		inRun: async ({ api, view, variant }) =>
			nested(api, async (inner) => {
				await withExtra(api, inner, variant);
				view.data.obj.x = 55;
				return [inner.data.obj.x, view.data.obj.x, api.data.obj.x];
			}),
		after: (api) => api.data.obj.x
	},
	"R4-4b parent writes after a restart inside a nested run": {
		inRun: async ({ api, view, variant }) =>
			nested(api, async (inner) => {
				await withExtra(api, inner, variant);
				view.data.obj.x = 51;
				await api.slothlet.restart();
				view.data.obj.x = 54;
				view.data.cfg.n = 55;
				return [inner.data.obj.x, inner.data.cfg.n, view.data.obj.x, view.data.cfg.n];
			}),
		after: (api) => [api.data.obj.x, api.data.cfg.n]
	}
});

const answers = new Map();
const knownRows = new Set();
async function expectedFor(cfg, name, sc) {
	const owned = await scenario(cfg, "owned", sc);
	// This branch is a guard, for lazy mode only. A lazy owned run's read of a node a getter returns, through the outer view after
	// three runs deep, threw (the node answered undefined) until #1311 fixed #1273; the borrowed run answered as an eager one does.
	// If that read throws again, the row lands on knownRows, and afterAll then fails because the row is not on its list.
	// Without the guard, a throw in both the owned and the borrowed run would compare equal and pass.
	// Only that read is checked here: the nested values are still compared against the lazy owned run's.
	if (cfg.mode === "lazy" && sc.lazyOuterLent === true && Array.isArray(owned.out) && String(owned.out[2]).startsWith("THROW:")) {
		const key = `eager/${cfg.runtime}/${name}`;
		if (!answers.has(key)) answers.set(key, await scenario({ ...cfg, mode: "eager" }, "owned", sc));
		knownRows.add(`${cfg.mode}/${cfg.runtime} ${name}`);
		const out = [...owned.out];
		out[2] = answers.get(key).out[2];
		return { ...owned, out };
	}
	if (cfg.mode === "lazy" && sc.lazyFreeze === true && typeof owned.out === "string" && owned.out.startsWith("THROW:")) {
		// Known difference: today's stale forward of a lazy node cannot answer a freeze; the borrowed run answers as eager does.
		const key = `eager/${cfg.runtime}/${name}`;
		if (!answers.has(key)) answers.set(key, await scenario({ ...cfg, mode: "eager" }, "owned", sc));
		knownRows.add(`${cfg.mode}/${cfg.runtime} ${name}`);
		return { ...answers.get(key), known: true };
	}
	return owned;
}

describe("a run's readers answer a borrowed key as an owned one (#936, stage 1a)", () => {
	// The known differences are the freezes of a captured lazy node, which throw in an owned run today.
	afterAll(() => {
		expect([...knownRows].sort()).toEqual(
			["lazy/async", "lazy/live"]
				.flatMap((config) =>
					["MF2 captured freeze", "MF2 captured freeze then self write", "MF2 this freeze via captured"].map((name) => `${config} ${name}`)
				)
				.sort()
		);
	});

	for (const cfg of CONFIGS) {
		for (const [name, sc] of Object.entries(SCENARIOS)) {
			it(`${cfg.mode}/${cfg.runtime}: ${name}`, async () => {
				const owned = await expectedFor(cfg, name, sc);
				const borrowed = await scenario(cfg, "borrow", sc);
				expect(borrowed.out).toEqual(owned.out);
				// Where today's owned run throws, the instance's own state after a captured closing is not asserted: only the
				// run's answers are (the known difference, see expectedFor).
				if (owned.known !== true) expect(borrowed.post).toEqual(owned.post);
				// Rows with a stated answer (what plain JS does) hold for both variants.
				if ("expected" in sc) {
					expect(owned.out).toEqual(sc.expected);
					expect(borrowed.out).toEqual(sc.expected);
				}
				// the borrow was really in place while the run answered, and is gone with the run
				expect(borrowed.during).toEqual({ borrowers: 1, lenders: 1 });
				expect(borrowed.counts).toEqual({ borrowers: 0, lenders: 0 });
				expect(borrowed.afterShutdown).toEqual({ borrowers: 0, lenders: 0 });
			}, 60000);
		}
	}
});

describe("with the internal switch off nothing borrows, and answers are next's (#936, stage 1a)", () => {
	for (const cfg of CONFIGS) {
		it(`${cfg.mode}/${cfg.runtime}: the seam refuses, no set holds a borrowed key, and the switch on with nothing borrowed answers the same`, async () => {
			const sc = SCENARIOS["MF3 B module write, host write, host read"];
			const off = await scenario(cfg, "owned", sc);
			expect(off.during).toEqual({ borrowers: 0, lenders: 0 });
			expect(off.counts).toEqual({ borrowers: 0, lenders: 0 });
			// the seam is refused while the switch is off
			const api = await slothlet({ base: BASE, mode: cfg.mode, runtime: cfg.runtime, silent: true });
			try {
				let refused = null;
				await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("extra", EXTRA);
					try {
						borrowKeys(view, BORROW);
					} catch (error) {
						refused = error.code;
					}
				});
				expect(refused).toBe("INTERNAL_TREE_BORROW_OFF");
			} finally {
				await api.shutdown();
			}
			// the switch on, nothing borrowed: the run's full copy answers as with it off
			const before = setTreeBorrow(true);
			try {
				const onNothing = await (async () => {
					const a = await slothlet({ base: BASE, mode: cfg.mode, runtime: cfg.runtime, silent: true });
					try {
						return await a.slothlet.context.run.self({}, async () => {
							await a.slothlet.api.add("extra", EXTRA);
							await a.calls.setSelfN(5);
							a.data.cfg.n = 7;
							return [a.data.cfg.n, await a.calls.getSelfN(), treeBorrowCounts(a)];
						});
					} finally {
						await a.shutdown();
					}
				})();
				expect(onNothing).toEqual([...off.out, { borrowers: 0, lenders: 0 }]);
			} finally {
				setTreeBorrow(before);
			}
		}, 60000);
	}
});

describe("the registry of borrowed keys (#936, stage 1a)", () => {
	for (const cfg of CONFIGS) {
		it(`${cfg.mode}/${cfg.runtime}: two runs borrowing from the instance share one lender, and each lets go with its run`, async () => {
			const before = setTreeBorrow(true);
			const api = await slothlet({ base: BASE, mode: cfg.mode, runtime: cfg.runtime, silent: true });
			try {
				const states = [];
				let releaseFirst;
				const holdFirst = new Promise((resolve) => (releaseFirst = resolve));
				let firstReady;
				const firstUp = new Promise((resolve) => (firstReady = resolve));
				const first = api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("extra", EXTRA);
					borrowKeys(view, ["data"]);
					firstReady();
					await holdFirst;
					return view.data.cfg.n;
				});
				await firstUp;
				await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("extra", EXTRA);
					borrowKeys(view, ["data", "calls"]);
					states.push(treeBorrowCounts(api));
					await view.calls.setSelfN(3);
				});
				// The second run's copy goes on an idle macrotask after its work settled: wait for the registry to show it let go.
				states.push(await settled(api, 1));
				releaseFirst();
				expect(await first).toBe(1);
				states.push(await settled(api));
				expect(states).toEqual([
					{ borrowers: 2, lenders: 1 },
					{ borrowers: 1, lenders: 1 },
					{ borrowers: 0, lenders: 0 }
				]);
			} finally {
				await api.shutdown();
				setTreeBorrow(before);
			}
		}, 60000);
	}
});

/**
 * The states a run's own answers are checked in: the switch off or on, the run with no tree of its own yet or with one, and
 * with its keys borrowed.
 * @type {Array<{label: string, on: boolean, tree: boolean, borrow: boolean}>}
 */
const STATES = [
	{ label: "switch off, no tree yet", on: false, tree: false, borrow: false },
	{ label: "switch off, own tree", on: false, tree: true, borrow: false },
	{ label: "switch on, no tree yet", on: true, tree: false, borrow: false },
	{ label: "switch on, keys borrowed", on: true, tree: true, borrow: true }
];

/**
 * Run `body` in a run of a fresh instance, in one of the {@link STATES}, and read what the instance holds after.
 * @param {{mode: string, runtime: string}} cfg - The configuration.
 * @param {object} state - One of the states.
 * @param {function(object): *} body - The run's code: `{ api, view, ev }`.
 * @param {function(object): *} [after] - What to read of the instance after the run.
 * @returns {Promise<{out: *, post: *}>} The answers.
 */
async function inState(cfg, state, body, after) {
	const before = setTreeBorrow(state.on);
	const api = await slothlet({ base: BASE, mode: cfg.mode, runtime: cfg.runtime, silent: true });
	try {
		await api.calls.capture();
		const out = await api.slothlet.context.run.self({}, async (view) => {
			if (state.tree) await api.slothlet.api.add("extra", EXTRA);
			if (state.borrow) borrowKeys(view, BORROW);
			const ev = (src) => safe(() => api.calls.evalCold(src));
			return safe(async () => JSON.parse(JSON.stringify((await body({ api, view, ev })) ?? null)));
		});
		return { out, post: after ? await safe(() => after(api)) : null };
	} finally {
		await api.shutdown();
		setTreeBorrow(before);
	}
}

const FIXED_WRITABLE = "{ value: 57, configurable: false, writable: true, enumerable: true }";
const FIXED_READ_ONLY = "{ value: 57, configurable: false, writable: false, enumerable: true }";

describe("what a run's own definitions and generators answer as plain JS does, switch off and on (#936)", () => {
	for (const cfg of CONFIGS) {
		for (const state of STATES) {
			const at = `${cfg.mode}/${cfg.runtime} (${state.label})`;
			// A generator's value is handed to a run as a call's result is: a write to it stays in the run.
			if (!state.tree) {
				it(`${at}: an object a generator yields is the run's own, as one a call returns`, async () => {
					const { out, post } = await inState(
						cfg,
						state,
						({ ev }) =>
							ev(
								"(() => { let seen; for (const o of self.data.gen2.objs()) { o.v = 2; seen = o.v } return [seen, self.data.gen2.peek()] })()"
							),
						(api) => api.data.gen2.peek()
					);
					expect(post).toBe(0);
					// A lazy node answers a generator method of an object it holds as no function before the run has a tree (existing).
					if (cfg.mode === "eager") expect(out).toEqual([2, 0]);
				}, 60000);
				it(`${at}: an object a generator yields through the run's view stays in the run`, async () => {
					const { out, post } = await inState(
						cfg,
						state,
						({ view }) => {
							let seen;
							for (const o of view.data.gen2.objs()) {
								o.v = 3;
								seen = o.v;
							}
							return [seen, view.data.gen2.peek()];
						},
						(api) => api.data.gen2.peek()
					);
					expect(post).toBe(0);
					if (cfg.mode === "eager") expect(out).toEqual([3, 0]);
				}, 60000);
			}
			it(`${at}: a member fixed read-only refuses a write and a definition, and reads as defined`, async () => {
				const { out, post } = await inState(
					cfg,
					state,
					({ ev }) =>
						ev(
							`(() => { Object.defineProperty(self.data.obj, 'x', ${FIXED_READ_ONLY}); let r = Reflect.set(self.data.obj, 'x', 61); let d = Reflect.defineProperty(self.data.obj, 'x', { value: 62 }); return [r, d, self.data.obj.x, Object.getOwnPropertyDescriptor(self.data.obj, 'x').value, Object.isFrozen(self.data.obj)] })()`
						),
					(api) => api.data.obj.x
				);
				expect(out).toEqual([false, false, 57, 57, false]);
				expect(post).toBe(0);
			}, 60000);
			it(`${at}: a member fixed read-only reads as defined through the run's view`, async () => {
				const { out } = await inState(cfg, state, ({ view }) => {
					Object.defineProperty(view.data.obj2, "nc", { value: 1, configurable: false, writable: false, enumerable: true });
					return [view.data.obj2.nc, Reflect.set(view.data.obj2, "nc", 2), view.data.obj2.nc];
				});
				expect(out).toEqual([1, false, 1]);
			}, 60000);
			it(`${at}: a member fixed writable takes the write`, async () => {
				const { out, post } = await inState(
					cfg,
					state,
					({ ev }) =>
						ev(
							`(Object.defineProperty(self.data.obj, 'x', ${FIXED_WRITABLE}), self.data.obj.x = 60, [self.data.obj.x, Object.getOwnPropertyDescriptor(self.data.obj, 'x').value])`
						),
					(api) => api.data.obj.x
				);
				expect(out).toEqual([60, 60]);
				expect(post).toBe(0);
			}, 60000);
			// A fixed accessor refuses another definition and keeps the getter it has (a run that owns its tree answers the
			// definition of a fixed accessor with an error, as the instance's own nodes do).
			if (!state.tree || state.borrow) {
				it(`${at}: a refused redefinition of a fixed accessor leaves the getter as it was`, async () => {
					const { out, post } = await inState(
						cfg,
						state,
						({ view }) => {
							const named = (fn) => {
								try {
									return fn();
								} catch (error) {
									return "THROW:" + error.name;
								}
							};
							return [
								named(() => (Object.defineProperty(view.data.obj, "ax", { get: () => 8, configurable: false }), view.data.obj.ax)),
								named(() => (Object.defineProperty(view.data.obj, "ax", { get: () => 9 }), "redefined")),
								named(() => view.data.obj.ax)
							];
						},
						(api) => api.data.obj.ax ?? null
					);
					expect(out).toEqual([8, "THROW:TypeError", 8]);
					expect(post ?? null).toBeNull();
				}, 60000);
			}
		}
	}
});

/**
 * Run `body` on a fresh instance with a run that borrows (or owns, with the switch off) its keys, as many times as the body asks.
 * @param {{mode: string, runtime: string}} cfg - The configuration.
 * @param {"owned"|"borrow"} variant - Which of the two.
 * @param {function(object): Promise<*>} body - Gets `{ api, enter }`; `enter(fn)` opens a run with a tree of its own (keys borrowed).
 * @returns {Promise<*>} What the body answered.
 */
async function acrossRuns(cfg, variant, body) {
	const before = setTreeBorrow(variant === "borrow");
	const api = await slothlet({ base: BASE, mode: cfg.mode, runtime: cfg.runtime, silent: true });
	try {
		await api.calls.capture();
		await api.calls.captureMore();
		const enter = (fn) =>
			api.slothlet.context.run.self({}, async (view) => {
				await api.slothlet.api.add("extra", EXTRA);
				if (variant === "borrow") borrowKeys(view, BORROW);
				return safe(() => fn(view));
			});
		return JSON.parse(JSON.stringify(await safe(() => body({ api, enter }))));
	} finally {
		await api.shutdown();
		setTreeBorrow(before);
	}
}

describe("the host's Proxy of a module's own is one object across runs, and routes by the run active when it is used (#936, round 4)", () => {
	for (const cfg of CONFIGS) {
		const at = `${cfg.mode}/${cfg.runtime}`;
		it(`${at}: a Proxy kept from one run is the one the next run is handed, and its writes count once each`, async () => {
			const body = async ({ api, enter }) => {
				let h;
				const first = await enter(() => {
					h = api.data.prox2;
					h.k = 1;
					return [api.data.cfg.ps ?? null, typeof h];
				});
				const second = await enter(() => {
					const h2 = api.data.prox2;
					const same = h2 === h;
					h.k = 2;
					const afterOld = api.data.cfg.ps ?? null;
					h2.k = 3;
					return [same, afterOld, api.data.cfg.ps ?? null];
				});
				return [first, second, api.data.cfg.ps ?? null];
			};
			const owned = await acrossRuns(cfg, "owned", body);
			expect(await acrossRuns(cfg, "borrow", body)).toEqual(owned);
			expect(owned[1][0]).toBe(true);
		}, 60000);
		it(`${at}: a Proxy kept across a restart in the run, written after it`, async () => {
			const body = async ({ api, enter }) => {
				let h;
				const out = await enter(async () => {
					h = api.data.prox2;
					h.k = 1;
					const early = api.data.cfg.ps ?? null;
					await api.slothlet.restart();
					await api.calls.capture();
					await api.calls.captureMore();
					const before = api.data.cfg.ps ?? null;
					h.k = 5;
					return [early, before, api.data.cfg.ps ?? null];
				});
				return [out, api.data.cfg.ps ?? null];
			};
			const owned = await acrossRuns(cfg, "owned", body);
			expect(await acrossRuns(cfg, "borrow", body)).toEqual(owned);
		}, 60000);
		it(`${at}: a Proxy the host keeps after its run ended answers as it does with the run's keys owned`, async () => {
			const body = async ({ api, enter }) => {
				let h;
				await enter(() => {
					h = api.data.prox2;
					h.k = 1;
				});
				await new Promise((resolve) => setTimeout(resolve, 50));
				h.k = 2;
				return [api.data.cfg.ps ?? null, h.k ?? null];
			};
			const owned = await acrossRuns(cfg, "owned", body);
			expect(await acrossRuns(cfg, "borrow", body)).toEqual(owned);
		}, 60000);
	}
});
