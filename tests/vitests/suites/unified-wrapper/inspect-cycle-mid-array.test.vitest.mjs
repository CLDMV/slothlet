/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/inspect-cycle-mid-array.test.vitest.mjs
 *	@Date: 2026-12-21T15:37:26-08:00 (1797896246)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T20:12:35-08:00 (1797999155)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A cycle through an array element inspects like plain JS (#1845).
 *
 * An array element that leads back to its node is a plain copy of that node, so the render prints
 * the node one more time where plain JS prints `[Circular *n]`:
 *
 * - an array holding itself (`a.push(a)`) expands a level per read where the plain twin prints
 *   `<ref *1> [ 1, [Circular *1] ]`;
 * - a cycle through an array element (`r.kids = [r]`) prints the parent one more time;
 * - an array element pointing to an ancestor of its node (`sub.kids = [kid]`) does the same.
 *
 * The rows cover the array root, a nested array root, an array holding itself and the root, an
 * array of arrays holding the root, the array element and the ancestor element, eager/lazy ×
 * async/live at depths 0–10, `Infinity` and `null`, plus `showHidden`, with permissions off and
 * on, with a deny rule on an element or on the array (a deny the host read is not refused by), and
 * inside `api.slothlet.context.run()`. A cycle through a mid-level node, back-links mixed
 * together, sparse arrays and arrays with extra own keys print as the plain twin does without the
 * collapse, and stay pinned to it.
 *
 * The Map, Set and typed-array entry shapes the issue names are tracked in #2026: a Map, a typed
 * array with an own key pointing back and two Maps that hold each other with no node link are
 * pinned to the text they print now — the literals below and, for the two-Map shape, the plain
 * twin, which they match at every depth.
 *
 * A node whose print is cut off by its depth holds nothing of the node it came from once that node
 * is replaced, and a sub-node kept after the node above it is replaced — a member node or a member
 * array, one or three levels up — holds nothing of what was replaced.
 * @module tests/vitests/suites/unified-wrapper/inspect-cycle-mid-array
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import v8 from "node:v8";
import vm from "node:vm";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const rawSetImmediate = globalThis.setImmediate;
const rawSetTimeout = globalThis.setTimeout;

/**
 * Let the work queued now run, then collect garbage several times.
 * @returns {Promise<void>}
 */
async function collect() {
	v8.setFlagsFromString("--expose-gc");
	const gc = globalThis.gc ?? vm.runInNewContext("gc");
	for (let round = 0; round < 8; round++) {
		for (let step = 0; step < 3; step++) await new Promise((resolve) => rawSetImmediate(resolve));
		gc();
		await new Promise((resolve) => rawSetTimeout(resolve, 10));
	}
}

const DEPTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, Infinity, null];

const depthKey = (depth) => String(depth);

function buildArrayRoot() {
	const a = [1];
	a.push(a);
	return a;
}

function buildArrayElement() {
	const r = { v: 1 };
	r.kids = [r];
	return r;
}

function buildNestedArrayRoot() {
	const r = { n: { list: [1] } };
	r.n.list.push(r.n.list);
	return r;
}

function buildArrayHoldingSelfAndRoot() {
	const r = { v: 1, list: [1] };
	r.list.push(r.list, r);
	return r;
}

function buildArrayOfArraysRoot() {
	const r = { v: 1 };
	r.rows = [[r], [r]];
	return r;
}

function buildArrayRootOfArrays() {
	const a = [];
	a.push([a], [a, 1]);
	return a;
}

function buildMidNode() {
	const r = { kid: { sub: {} } };
	r.kid.sub.up = r.kid;
	return r;
}

function buildMixed() {
	const r = { kid: {} };
	r.kid.me = r.kid;
	r.kid.up = r;
	r.self = r;
	return r;
}

function buildMapMid() {
	const a = { b: {} };
	a.b.m = new Map();
	a.b.m.set("up", a.b);
	return a;
}

function buildTypedOwnKey() {
	const r = { t: new Uint8Array(1) };
	r.t.up = r;
	return r;
}

function buildTwoMapsNoNodeLink() {
	const a = { m1: new Map(), m2: new Map() };
	a.m1.set("o", a.m2);
	a.m2.set("o", a.m1);
	return a;
}

function buildArrayElementAncestor() {
	const r = { kid: { sub: {} } };
	r.kid.sub.kids = [r.kid];
	return r;
}

function buildSparse() {
	const a = [1];
	a[3] = 1;
	return a;
}

function buildSparseCycle() {
	const a = [1];
	a[3] = 1;
	a[10] = a;
	return a;
}

function buildArrayOwnKeys() {
	const a = [1, 2];
	a.extra = 5;
	return a;
}

function buildArrayOwnKeysCycle() {
	const a = [1, 2];
	a.extra = 5;
	a.up = a;
	return a;
}

// The exact text these shapes print, the same in every config these suites run: a Map a member holds
// and a typed array with an own key pointing back print their back-link as a copy of the node (#2026
// tracks their fix).
const NEXT_MAP_MID = {
	"0": "{ b: [Object] }",
	"1": "{ b: { m: [Map] } }",
	"2": "{ b: { m: Map(1) { 'up' => [Object] } } }",
	"3": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"4": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"5": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"6": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"7": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"8": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"9": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"10": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"Infinity": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}",
	"null": "{\n  b: { m: <ref *1> Map(1) { 'up' => { m: [Circular *1] } } }\n}"
};

const NEXT_TYPED_OWN_KEY = {
	"0": "{ t: [Uint8Array] }",
	"1": "{ t: Uint8Array(1) [ 0, up: [Object] ] }",
	"2": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"3": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"4": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"5": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"6": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"7": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"8": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"9": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"10": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"Infinity": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }",
	"null": "{ t: <ref *1> Uint8Array(1) [ 0, up: { t: [Circular *1] } ] }"
};

describe.each(CONFIGS)("util.inspect of a cycle through a mid-level node or an array (#1845) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	it("an array holding itself prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.a = buildArrayRoot();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.a, { depth })).toBe(util.inspect(buildArrayRoot(), { depth }));
		}
	});

	it("an array holding itself prints as the plain twin does with showHidden", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.a = buildArrayRoot();
		expect(util.inspect(api.a, { showHidden: true, depth: null })).toBe(util.inspect(buildArrayRoot(), { showHidden: true, depth: null }));
	});

	it("a cycle through an array element prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.r = buildArrayElement();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.r, { depth })).toBe(util.inspect(buildArrayElement(), { depth }));
		}
	});

	it("a cycle through an array element prints as the plain twin does with showHidden", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.r = buildArrayElement();
		expect(util.inspect(api.r, { showHidden: true, depth: null })).toBe(
			util.inspect(buildArrayElement(), { showHidden: true, depth: null })
		);
	});

	it("a cycle through a mid-level node prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.d = buildMidNode();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.d, { depth })).toBe(util.inspect(buildMidNode(), { depth }));
		}
	});

	it("back-links mixed together print as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.x = buildMixed();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.x, { depth })).toBe(util.inspect(buildMixed(), { depth }));
		}
	});

	it("a cycle through an array element prints as the plain twin does at every depth with permissions on", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true, permissions: { mode: "on" } });
		api.r = buildArrayElement();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.r, { depth })).toBe(util.inspect(buildArrayElement(), { depth }));
		}
	});

	it("back-links mixed together print as the plain twin does at every depth inside a run", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.x = buildMixed();
		const outs = [];
		await api.slothlet.context.run({}, () => {
			for (const depth of DEPTHS) outs.push(util.inspect(api.x, { depth }));
		});
		expect(outs).toEqual(DEPTHS.map((depth) => util.inspect(buildMixed(), { depth })));
	});

	it("back-links mixed together print as the plain twin does at every depth inside a run with permissions on", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true, permissions: { mode: "on" } });
		api.x = buildMixed();
		const outs = [];
		await api.slothlet.context.run({}, () => {
			for (const depth of DEPTHS) outs.push(util.inspect(api.x, { depth }));
		});
		expect(outs).toEqual(DEPTHS.map((depth) => util.inspect(buildMixed(), { depth })));
	});

	it("a Map the member holds prints as the literal pinned for it at every depth", async () => {
		// The Map and Set entry shapes are tracked in #2026: pinned to the exact text printed now,
		// the same in every config.
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.m = buildMapMid();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.m, { depth })).toBe(NEXT_MAP_MID[depthKey(depth)]);
		}
	});

	it("a typed array with an own key pointing back prints as the literal pinned for it at every depth", async () => {
		// The typed-array shapes are tracked in #2026: pinned to the exact text printed now, the
		// same in every config.
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.t = buildTypedOwnKey();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.t, { depth })).toBe(NEXT_TYPED_OWN_KEY[depthKey(depth)]);
		}
	});

	it("two Maps that hold each other with no node link print as the plain twin does at every depth", async () => {
		// This shape prints as the plain twin does at every depth: no copy is built where nothing
		// points at a node, so the identity between the two Maps survives.
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.m = buildTwoMapsNoNodeLink();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.m, { depth })).toBe(util.inspect(buildTwoMapsNoNodeLink(), { depth }));
		}
	});

	it("an array element pointing to an ancestor prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.r = buildArrayElementAncestor();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.r, { depth })).toBe(util.inspect(buildArrayElementAncestor(), { depth }));
		}
	});

	it("a sparse array prints as the plain twin does at every depth", async () => {
		// A sparse array with no cycle prints as the plain twin does without any collapse.
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.a = buildSparse();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.a, { depth })).toBe(util.inspect(buildSparse(), { depth }));
		}
	});

	it("a sparse array holding itself prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.a = buildSparseCycle();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.a, { depth })).toBe(util.inspect(buildSparseCycle(), { depth }));
		}
	});

	it("an array with extra own keys prints as the plain twin does at every depth", async () => {
		// An array with extra own keys and no cycle prints as the plain twin does without any collapse.
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.a = buildArrayOwnKeys();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.a, { depth })).toBe(util.inspect(buildArrayOwnKeys(), { depth }));
		}
	});

	it("an array with extra own keys holding itself prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.a = buildArrayOwnKeysCycle();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.a, { depth })).toBe(util.inspect(buildArrayOwnKeysCycle(), { depth }));
		}
	});

	it("a nested array holding itself prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.n = buildNestedArrayRoot();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.n, { depth })).toBe(util.inspect(buildNestedArrayRoot(), { depth }));
		}
	});

	it("an array holding itself and the root prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.h = buildArrayHoldingSelfAndRoot();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.h, { depth })).toBe(util.inspect(buildArrayHoldingSelfAndRoot(), { depth }));
		}
	});

	it("an array of arrays holding the root prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.o = buildArrayOfArraysRoot();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.o, { depth })).toBe(util.inspect(buildArrayOfArraysRoot(), { depth }));
		}
	});

	it("an array root of arrays that hold it prints as the plain twin does at every depth", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		api.z = buildArrayRootOfArrays();
		for (const depth of DEPTHS) {
			expect(util.inspect(api.z, { depth })).toBe(util.inspect(buildArrayRootOfArrays(), { depth }));
		}
	});

	it("a cycle through an array element prints as the plain twin does at every depth under a deny on an element the host read is not refused by", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true, permissions: { policy: "allow" } });
		api.r = buildArrayElement();
		api.slothlet.permissions.rules.add({ caller: "**", target: "r.kids.0.**", effect: "deny" });
		for (const depth of DEPTHS) {
			expect(util.inspect(api.r, { depth })).toBe(util.inspect(buildArrayElement(), { depth }));
		}
	});

	it("a cycle through an array element prints as the plain twin does at every depth under a deny on the array the host read is not refused by", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true, permissions: { policy: "allow" } });
		api.r = buildArrayElement();
		api.slothlet.permissions.rules.add({ caller: "**", target: "r.kids.**", effect: "deny" });
		for (const depth of DEPTHS) {
			expect(util.inspect(api.r, { depth })).toBe(util.inspect(buildArrayElement(), { depth }));
		}
	});

	it("an array holding itself prints as the plain twin does at every depth under a deny on its element the host read is not refused by", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true, permissions: { policy: "allow" } });
		api.a = buildArrayRoot();
		api.slothlet.permissions.rules.add({ caller: "**", target: "a.1.**", effect: "deny" });
		for (const depth of DEPTHS) {
			expect(util.inspect(api.a, { depth })).toBe(util.inspect(buildArrayRoot(), { depth }));
		}
	});

	it("a node whose print was cut off by its depth holds nothing of its parent once the parent is replaced", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const held = {};
		const put = () => {
			const parent = { q: { k: 1 }, list: [] };
			parent.list.push(parent);
			held.parent = new WeakRef(parent);
			api.c7 = parent;
		};
		put();
		const q = api.c7.q;
		util.inspect(api.c7, { depth: 0 });
		util.inspect(api.c7, { depth: 1 });
		api.c7 = { other: 1 };
		await collect();
		expect(held.parent.deref()).toBeUndefined();
		expect(q.k).toBeDefined();
	});

	it("a sub-node kept after its parent is replaced holds nothing of the parent, object parent one level up", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const held = {};
		const put = () => {
			const parent = { q: { k: { z: 1 } } };
			held.parent = new WeakRef(parent);
			api.c8 = parent;
		};
		put();
		const q = api.c8.q;
		util.inspect(q, { depth: null });
		api.c8 = { other: 1 };
		await collect();
		expect(held.parent.deref()).toBeUndefined();
		expect(q.k.z).toBe(1);
	});

	it("a sub-node kept after its ancestors are replaced holds nothing of them, object ancestors three levels up", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const held = {};
		const put = () => {
			const kept = { k: { z: 1 } };
			const root = { a: { b: { kept } } };
			held.root = new WeakRef(root);
			held.b = new WeakRef(root.a.b);
			api.c9 = root;
		};
		put();
		const kept = api.c9.a.b.kept;
		util.inspect(kept, { depth: null });
		api.c9 = { other: 1 };
		await collect();
		expect(held.root.deref()).toBeUndefined();
		expect(held.b.deref()).toBeUndefined();
		expect(kept.k.z).toBe(1);
	});

	it("a sub-node kept after its parent is replaced holds nothing of the parent, array member one level up", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const held = {};
		const put = () => {
			const parent = { list: [{ k: { z: 1 } }] };
			held.parent = new WeakRef(parent);
			api.cA = parent;
		};
		put();
		const kept = api.cA.list;
		util.inspect(kept, { depth: null });
		api.cA = { other: 1 };
		await collect();
		expect(held.parent.deref()).toBeUndefined();
		expect(kept[0].k.z).toBe(1);
	});

	it("a sub-node kept after its ancestors are replaced holds nothing of them, array member three levels up", async () => {
		api = await slothlet({ base: TEST_DIRS.API_TEST, mode, runtime, silent: true });
		const held = {};
		const put = () => {
			const root = { a: { b: { list: [{ k: { z: 1 } }] } } };
			held.root = new WeakRef(root);
			held.b = new WeakRef(root.a.b);
			api.cB = root;
		};
		put();
		const kept = api.cB.a.b.list;
		util.inspect(kept, { depth: null });
		api.cB = { other: 1 };
		await collect();
		expect(held.root.deref()).toBeUndefined();
		expect(held.b.deref()).toBeUndefined();
		expect(kept[0].k.z).toBe(1);
	});
});
