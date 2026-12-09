/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-borrow-routing.test.vitest.mjs
 *	@Date: 2026-12-09T09:29:06-08:00 (1796837346)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T13:24:28-08:00 (1796851468)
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
				const got = await sc.inRun({ api, view, ev });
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

// A run's copy is let go once the run's work has settled; wait for it, bounded.
const settled = async (api) => {
	for (let attempt = 0; attempt < 100 && treeBorrowCounts(api).borrowers !== 0; attempt++)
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

const answers = new Map();
const knownRows = new Set();
async function expectedFor(cfg, name, sc) {
	const owned = await scenario(cfg, "owned", sc);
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
	// The known differences are exactly the freezes of a captured lazy node, which throw in an owned run today.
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
						refused = error.message;
					}
				});
				expect(refused).toBe("tree borrowing is off");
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
				await new Promise((resolve) => setTimeout(resolve, 50));
				states.push(treeBorrowCounts(api));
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
