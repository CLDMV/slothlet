/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-node.test.vitest.mjs
 *	@Date: 2026-12-23T13:57:37-08:00 (1798063057)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T16:03:56-08:00 (1798070636)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closing is judged by the node being closed, not by the path it was reached on (#1464).
 *
 * @description
 * What a node holds decides what closing it means. A value the api was handed is data, with everything in it; a path
 * slothlet makes for a mount is structure; a node with a mount below it can't be closed until the mount is removed; an
 * alias is judged by the node it stands for; and a closing made in a run is judged the same way as one made outside.
 * "Closes" means the node ends up closed the way plain JavaScript closes it; "refused" means API_STRUCTURE_CLOSE_REFUSED,
 * the node left open, and a module can still be added below it.
 *
 * Fixtures: `api_tests/api_test_structure_close/api` (the base, with the folder `ns`), `api_tests/api_test_1464_function_leaf`
 * and `api_tests/api_test_1464_node` (a folder of primitives, and a module that writes to the api).
 * @module tests/vitests/suites/proxies/api-structure-close-node
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_structure_close/api");
const SOURCES = resolve("api_tests/api_test_1464_function_leaf");
const FIXTURES = resolve("api_tests/api_test_1464_node");
const SUB = resolve(BASE, "ns/sub");
const PRIM = resolve(FIXTURES, "prim");
const WRITER = resolve(FIXTURES, "w");
const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((perm) => ({ mode, runtime, perm })))
);
// Permissions on, with the checks running. The rows of the on-mode legs are R1 to R6.
// The writer module `w` may write anywhere (a module is otherwise refused a write outside its own subtree); any other module may not.
const PERMISSIONS_ON = {
	permissions: { mode: "on", policy: "allow", rules: [{ caller: "w.**", target: "**:write", effect: "allow" }] }
};
const CLOSED = "closed";
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";
const OVERRIDE = { api: { collision: { override: true } } };

const CLOSE = {
	freeze: (node) => Object.freeze(node),
	seal: (node) => Object.seal(node),
	preventExtensions: (node) => Object.preventExtensions(node),
	define: (node) => Object.defineProperty(node, "fixedMember", { value: 1, configurable: false })
};
const ALL = Object.keys(CLOSE);
const SHORT = ["freeze", "define"];

/**
 * Close a node and say what came of it.
 * @param {string} closing - The closing.
 * @param {object|Function} node - The node.
 * @returns {string} "closed", or the error code.
 */
function attempt(closing, node) {
	try {
		CLOSE[closing](node);
		return CLOSED;
	} catch (error) {
		return error.code ?? error.name;
	}
}

/**
 * The node at a path of keys.
 * @param {object|Function} view - The api or a run's view of it.
 * @param {string} path - Dotted path.
 * @returns {object|Function} The node.
 */
function at(view, path) {
	return path.split(".").reduce((node, key) => node[key], view);
}

/**
 * The node at a path of keys, awaiting each folder on the way: a lazy folder is read once it has loaded.
 * @param {object|Function} view - The api or a run's view of it.
 * @param {string} path - Dotted path.
 * @returns {Promise<object|Function>} The node.
 */
async function atLoaded(view, path) {
	let node = view;
	for (const key of path.split(".")) {
		await node[key];
		node = node[key];
	}
	return node;
}

let counter = 0;
let held;

/**
 * Run a body in a run of the given kind, or directly.
 * @param {object} api - The api.
 * @param {string|null} run - "full", "partial" or null.
 * @param {Function} body - Receives the view and returns the answer.
 * @returns {Promise<*>} What the body answered.
 */
async function within(api, run, body) {
	if (run === null) return body(api);
	let out;
	await api.slothlet.context.scope({
		context: {},
		isolation: run,
		self: true,
		fn: async (view) => {
			out = await body(view);
		}
	});
	return out;
}

const S = Symbol("member");

/**
 * Rows: what a node is, and whether it closes. `target` names the node closed; `path` is where a module is added below when
 * the closing is refused.
 */
const CASES = [
	// R1 with permissions on: a write the module may not make leaves the folder as it was.
	{
		name: "R1 a write a module may not make leaves the folder refused",
		only: "on",
		setup: async (v, api) => {
			await api.slothlet.api.add("x", WRITER, { id: "x1" });
			await expect(async () => api.x.w.put("ns", { h: 1 })).rejects.toMatchObject({ code: "LOOSE_SET_NOT_OWNED" });
			await api.ns;
			expect(api.ns.h).toBeUndefined();
		},
		target: "ns",
		path: "ns",
		want: REFUSED,
		closings: SHORT
	},

	// R1: the members of a value written over a folder, and of a value written below it, are data with it.
	{
		name: "R1 a member of a value written over a folder",
		setup: (v) => (v.ns = { sub: { two: { a: 1 } }, one: { b: 1 } }),
		target: "ns.sub",
		want: CLOSED,
		closings: ALL
	},
	{
		name: "R1 another member of the written value",
		setup: (v) => (v.ns = { sub: { two: { a: 1 } }, one: { b: 1 } }),
		target: "ns.one",
		want: CLOSED,
		closings: ALL
	},
	{
		name: "R1 a member two levels down",
		setup: (v) => (v.ns = { sub: { two: { a: 1 } }, one: { b: 1 } }),
		target: "ns.sub.two",
		want: CLOSED,
		closings: ALL
	},
	{
		name: "R1 a value written over a member of the folder, and its member",
		setup: (v) => (v.ns.sub = { two: { a: 1 } }),
		target: "ns.sub.two",
		want: CLOSED,
		closings: ALL
	},
	{
		name: "R1 a new member written below the folder, and its member",
		setup: (v) => (v.ns.neu = { h: { i: 1 } }),
		target: "ns.neu.h",
		want: CLOSED,
		closings: ALL
	},
	{ name: "R1 the new member itself", setup: (v) => (v.ns.neu = { h: { i: 1 } }), target: "ns.neu", want: CLOSED, closings: ALL },
	{
		name: "R1 a member of a value written after the folder was deleted",
		setup: (v) => {
			v.ns = { sub: { two: { a: 1 } } };
			delete v.ns;
			v.ns = { sub: { two: { a: 2 } }, one: { b: 1 } };
		},
		target: "ns.sub",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R1 a member of a value a module wrote, closed by the host",
		setup: async (v, api) => {
			await api.slothlet.api.add("w", WRITER, { id: "w1" });
			// The module's write takes the folder and every member it holds over, and each member's own access is
			// asked (#2379): a member that has not loaded waits for the load to answer, so the row loads the folder
			// and its members first, as eager has them. What the row judges — the kind of the written value's
			// member — is the write's, not the load timing's.
			await api.ns;
			await api.ns.one;
			await api.ns.sub;
			await api.w.put("ns", { sub: { two: { a: 1 } }, one: { b: 1 } });
		},
		target: "ns.sub",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R1 a member of a value a module wrote, closed by that module",
		setup: async (v, api) => {
			await api.slothlet.api.add("w", WRITER, { id: "w2" });
			// Loaded first, as the host-closed row above: the write takes the folder and every member it holds
			// over (#2379), and an unloaded member's answer waits for the load.
			await api.ns;
			await api.ns.one;
			await api.ns.sub;
			await api.w.put("ns", { sub: { two: { a: 1 } } });
		},
		run: (api) => api.w.freezeAt("ns", "sub"),
		want: CLOSED,
		closings: ["freeze"]
	},
	{
		name: "R1 a member of a value written in a partial run",
		run: "partial",
		setup: (v) => (v.ns = { sub: { two: { a: 1 } } }),
		target: "ns.sub",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R1 a member of a value written by the host and closed later in a run",
		setup: (v, api) => (api.ns = { sub: { two: { a: 1 } } }),
		runClose: "full",
		target: "ns.sub",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R1 a value deleted and still referenced closes",
		setup: (v, api) => {
			api.held = { x: { y: 1 } };
			held = api.held;
			delete api.held;
			// A delete retires the node and takes its members with it (#1795): a read of the reference's member answers
			// undefined, and the node the reference names — judged by the handed record it keeps — is what is left to close.
			expect(held.x).toBeUndefined();
		},
		target: () => held,
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R1 a member of a value written, after reload(id) of the base",
		setup: async (v, api) => {
			api.ns = { sub: { two: { a: 1 } } };
			await api.slothlet.reload("base_slothlet");
		},
		target: "ns.sub",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R1 a member of a value written, after a full reload",
		setup: async (v, api) => {
			api.ns = { sub: { two: { a: 1 } } };
			await api.slothlet.reload();
		},
		target: "ns.sub",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R1 a member of a value written, after a full reload with an add in the history",
		setup: async (v, api) => {
			await api.slothlet.api.add("extra", resolve(SOURCES, "obj.mjs"), { id: "ex" });
			api.ns = { sub: { two: { a: 1 } } };
			await api.slothlet.reload();
		},
		target: "ns.sub",
		want: CLOSED,
		closings: SHORT
	},

	// R2: a value a full run writes below a folder closes in the run, and the instance is unchanged.
	{
		name: "R2 a new member below the folder in a full run",
		run: "full",
		setup: (v) => (v.ns.neu = { h: 1 }),
		target: "ns.neu",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R2 over the leaf in a full run",
		run: "full",
		setup: (v) => (v.ns.one = { h: 1 }),
		target: "ns.one",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R2 a nested member in a full run",
		run: "full",
		setup: (v) => (v.ns.neu = { h: { i: 1 } }),
		target: "ns.neu.h",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R2 a nested member in a partial run",
		run: "partial",
		setup: (v) => (v.ns.neu = { h: { i: 1 } }),
		target: "ns.neu.h",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R2 below the function folder in a full run",
		run: "full",
		setup: (v) => (v.solo.neu = { h: 1 }),
		target: "solo.neu",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R2 an array in a full run",
		run: "full",
		setup: (v) => (v.ns.arr = [1, { a: 1 }]),
		target: "ns.arr",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R2 a write made before the run gets its own tree",
		pre: (api) => (api.ns.early = { h: { i: 1 } }),
		run: "full",
		target: "ns.early.h",
		want: CLOSED,
		closings: SHORT
	},

	// R4 guards: what was mounted after the write, and what was not.
	{
		name: "R4 an object merged on a write closes",
		setup: async (v, api) => {
			api.ns = { h: 1 };
			await api.slothlet.api.add("ns", resolve(SOURCES, "data.mjs"), { id: "m" });
		},
		target: "ns",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R4 a write over a merge closes",
		setup: async (v, api) => {
			await api.slothlet.api.add("ns", resolve(SOURCES, "data.mjs"), { id: "m2" });
			api.ns = { h: 1 };
		},
		target: "ns",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R4 a folder holding only primitives merged on a written value is refused",
		setup: async (v, api) => {
			api.ns = { h: 1 };
			await api.slothlet.api.add("ns", PRIM, { id: "pm" });
		},
		target: "ns",
		path: "ns",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R4 a folder holding only primitives merged on a child of a written value is refused",
		setup: async (v, api) => {
			api.ns = { sub: { a: 1 } };
			await api.slothlet.api.add("ns.sub", PRIM, { id: "pc" });
		},
		target: "ns.sub",
		path: "ns.sub",
		want: REFUSED,
		closings: SHORT
	},

	// R5: symbol and dotted keys.
	{ name: "R5 a symbol key of a folder", setup: (v) => (v.ns[S] = { h: { i: 1 } }), target: (v) => v.ns[S], want: CLOSED, closings: ALL },
	{
		name: "R5 a member of a symbol key of a folder",
		setup: (v) => (v.ns[S] = { h: { i: 1 } }),
		target: (v) => v.ns[S].h,
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R5 a symbol key of an object default",
		setup: (v) => (v.cfg[S] = { h: 1 }),
		target: (v) => v.cfg[S],
		want: CLOSED,
		closings: ALL
	},
	{
		name: "R5 a symbol key of a folder in a full run",
		run: "full",
		setup: (v) => (v.ns[S] = { h: 1 }),
		target: (v) => v.ns[S],
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R5 a symbol key of a folder in a partial run",
		run: "partial",
		setup: (v) => (v.ns[S] = { h: 1 }),
		target: (v) => v.ns[S],
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R5 a symbol key written by a module",
		setup: async (v, api) => {
			await api.slothlet.api.add("w", WRITER, { id: "w3" });
			// Loaded first, as the R1 module rows: the write is judged at the folder it lands on (#2379), and an
			// unloaded member's answer waits for the load.
			await api.ns;
			await api.ns.one;
			await api.ns.sub;
			await api.w.putBelow("ns", S, { h: 1 });
		},
		target: (v) => v.ns[S],
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R5 a key with a dot closes itself",
		setup: (v) => (v["ns.sub"] = { h: 1 }),
		target: (v) => v["ns.sub"],
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R5 a key with a dot leaves the real folder refused",
		setup: (v) => (v["ns.sub"] = { h: 1 }),
		target: "ns.sub",
		path: "ns.sub",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R5 a key with a dot below a folder leaves the real folder refused",
		setup: (v) => (v.ns["sub.two"] = { h: 1 }),
		target: "ns.sub",
		path: "ns.sub",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R5 a key with a dot below a folder closes itself",
		setup: (v) => (v.ns["sub.two"] = { h: 1 }),
		target: (v) => v.ns["sub.two"],
		want: CLOSED,
		closings: SHORT
	},

	// R6: inline adds.
	{
		name: "R6 an inline add: the added value is structure",
		setup: (v, api) => api.slothlet.api.add("syn", { f() {}, b: { c: 1 }, l: [1], n: { d: { e: 1 } } }, { id: "syn1" }),
		target: "syn",
		path: "syn",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R6 an inline add: its function is structure",
		setup: (v, api) => api.slothlet.api.add("syn", { f() {}, b: { c: 1 }, l: [1], n: { d: { e: 1 } } }, { id: "syn2" }),
		target: "syn.f",
		path: "syn.f",
		want: REFUSED,
		closings: SHORT
	},
	...["b", "l", "n", "n.d"].map((key) => ({
		name: `R6 an inline add: a plain member ${key} is data`,
		setup: (v, api) => api.slothlet.api.add("syn", { f() {}, b: { c: 1 }, l: [1], n: { d: { e: 1 } } }, { id: `syn3${key}` }),
		target: `syn.${key}`,
		want: CLOSED,
		closings: SHORT
	})),
	{
		name: "R6 an inline add: an object holding a function is data",
		setup: (v, api) => api.slothlet.api.add("syn", { o: { fn() {} } }, { id: "syn4" }),
		target: "syn.o",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R6 an inline add: a plain member is data again after a reload",
		setup: async (v, api) => {
			await api.slothlet.api.add("syn", { f() {}, b: { c: 1 } }, { id: "syn5" });
			await api.slothlet.reload("syn5");
		},
		target: "syn.b",
		want: CLOSED,
		closings: SHORT
	},

	// R7: structure slothlet makes on the way to a mount.
	{
		name: "R7 a parent made for a mount",
		setup: (v, api) => api.slothlet.api.add("p.q.r", SUB, { id: "pq1" }),
		target: "p",
		path: "p",
		want: REFUSED,
		closings: ALL
	},
	{
		name: "R7 a nested parent made for a mount",
		setup: (v, api) => api.slothlet.api.add("p.q.r", SUB, { id: "pq2" }),
		target: "p.q",
		path: "p.q",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R7 a version parent",
		setup: (v, api) => api.slothlet.api.add("v1.x", SUB, { id: "v11" }),
		target: "v1",
		path: "v1",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R7 a parent in a full run",
		run: "full",
		pre: (api) => api.slothlet.api.add("p.q.r", SUB, { id: "pq3" }),
		target: "p",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R7 two modules below a parent, the one that made it removed first",
		setup: async (v, api) => {
			await api.slothlet.api.add("p.a", SUB, { id: "pa" });
			await api.slothlet.api.add("p.b", SUB, { id: "pb" });
			await api.slothlet.api.remove("pa");
		},
		target: "p",
		path: "p",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R7 a parent left empty after its last remove, still in the api, is refused",
		setup: async (v, api) => {
			await api.slothlet.api.add("p.a", SUB, { id: "pe" });
			await api.slothlet.api.remove("pe");
			if (api.p === undefined) await api.slothlet.api.add("p.a", SUB, { id: "pe2" });
		},
		target: "p",
		path: "p",
		want: REFUSED,
		closings: SHORT
	},

	// R8: a mount below.
	{
		name: "R8 a mount below an object default",
		setup: (v, api) => api.slothlet.api.add("cfg.sub", SUB, { id: "cs1" }),
		target: "cfg",
		path: "cfg",
		want: REFUSED,
		closings: ALL
	},
	{
		name: "R8 a mount deeper below an object default",
		setup: (v, api) => api.slothlet.api.add("cfg.inner.sub", SUB, { id: "cs2" }),
		target: "cfg",
		path: "cfg",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R8 a mount below a host object",
		setup: async (v, api) => {
			api.host = { a: 1 };
			await api.slothlet.api.add("host.sub", SUB, { id: "cs3" });
		},
		target: "host",
		path: "host",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R8 a mount below an overwritten folder",
		setup: async (v, api) => {
			api.ns = { h: 1 };
			await api.slothlet.api.add("ns.extra", SUB, { id: "cs4" });
		},
		target: "ns",
		path: "ns",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R8 after the mount is removed the node closes again",
		setup: async (v, api) => {
			await api.slothlet.api.add("cfg.sub", SUB, { id: "cs5" });
			await api.slothlet.api.remove("cs5");
		},
		target: "cfg",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R8 a getter beside the mount is not run by the closing",
		setup: async (v, api) => {
			api.host2 = {
				get trap() {
					globalThis.__node1464_getter = (globalThis.__node1464_getter ?? 0) + 1;
					return 1;
				}
			};
			await api.slothlet.api.add("host2.sub", SUB, { id: "cs6" });
			globalThis.__node1464_getter = 0;
		},
		target: "host2",
		path: "host2",
		want: REFUSED,
		closings: ["freeze"],
		after: () => expect(globalThis.__node1464_getter).toBe(0)
	},

	// R9: aliases.
	{
		name: "R9 an alias of a folder the original was overwritten over",
		setup: (v, api) => {
			api.al = api.ns;
			api.ns = { h: 1 };
		},
		target: "al",
		path: "al",
		want: REFUSED,
		closings: SHORT
	},
	{ name: "R9 an alias in a full run: self.al", run: "full", setup: (v) => (v.al = v.ns), target: "al", want: REFUSED, closings: SHORT },
	{
		name: "R9 an alias of a node below another path in a full run",
		run: "full",
		setup: (v) => (v.other = { al: v.ns }),
		target: "other.al",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R9 an alias of data in a full run closes",
		run: "full",
		setup: (v) => (v.box = { al: v.cfg }),
		target: "box.al",
		want: CLOSED,
		closings: SHORT
	},

	// R10: a failed add rolls back.
	{
		name: "R10 a failed add over a folder leaves it refused",
		setup: async (v, api) => {
			await api.slothlet.api.add("ns", resolve(SOURCES, "obj.mjs"), { id: "rb1", collision: { mode: "error" } }).catch(() => {});
		},
		target: "ns",
		path: "ns",
		want: REFUSED,
		closings: SHORT
	},
	{
		name: "R10 a failed add over a data node leaves it closing",
		setup: async (v, api) => {
			await api.slothlet.api.add("cfg", resolve(SOURCES, "fn.mjs"), { id: "rb2", collision: { mode: "error" } }).catch(() => {});
		},
		target: "cfg",
		want: CLOSED,
		closings: SHORT
	},
	{
		name: "R10 a failed add over a written value leaves it closing",
		setup: async (v, api) => {
			api.ns = { h: 1 };
			await api.slothlet.api.add("ns", resolve(SOURCES, "fn.mjs"), { id: "rb3", collision: { mode: "error" } }).catch(() => {});
		},
		target: "ns",
		want: CLOSED,
		closings: SHORT
	},

	// The two shapes the written-value suite asserts for eager mode only: the answer follows what is live afterwards.
	{
		name: "R4 live: removing the module a write sat above answers by what is live",
		setup: async (v, api) => {
			await api.slothlet.api.add("ns", SUB, { id: "lv1" });
			api.ns = { h: 1 };
			await api.slothlet.api.remove("lv1");
			await api.ns;
			// The write stays where it was made.
			expect(api.ns.h).toBe(1);
		},
		want: REFUSED,
		target: "ns",
		path: "ns",
		closings: SHORT
	},
	{
		name: "R4 live: a folder merged on a write answers by what is live",
		setup: async (v, api) => {
			api.ns = { h: 1 };
			await api.slothlet.api.add("ns", SUB, { id: "lv2" });
			await api.ns;
		},
		want: (v, api) => (api.ns.h === 1 && api.ns.two === undefined && api.ns.sub === undefined ? CLOSED : REFUSED),
		target: "ns",
		path: "ns",
		closings: SHORT
	}
];
describe.each(CONFIGS)("a closing is judged by the node ($mode, $runtime, permissions $perm)", ({ mode, runtime, perm }) => {
	let api;
	const load = async () =>
		(api = await slothlet({ base: BASE, mode, runtime, silent: true, ...OVERRIDE, ...(perm === "on" ? PERMISSIONS_ON : {}) }));

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	const cases = perm === "on" ? CASES.filter((c) => /^R[1-6] /.test(c.name)) : CASES.filter((c) => c.only !== "on");
	const rows = cases.flatMap((c) => c.closings.map((closing) => [c.name, closing, c]));

	it.each(rows)("%s (%s)", async (_name, closing, c) => {
		await load();
		await c.pre?.(api);
		const levels = typeof c.run === "string" ? c.run : null;
		const closeLevel = c.runClose ?? null;
		let want = c.want;
		const out = await within(api, levels, async (view) => {
			await c.setup?.(view, api);
			if (typeof want === "function") want = await want(view, api);
			if (c.run !== undefined && typeof c.run === "function") return c.run(api);
			// The closing is made through the view the row names: the run's own view unless it names another run.
			const close = async (closer) => {
				const node = typeof c.target === "function" ? c.target(closer) : await atLoaded(closer, c.target);
				// What was written is there to be read back before the closing is judged.
				expect(node).not.toBeUndefined();
				return attempt(closing, node);
			};
			return closeLevel === null ? close(view) : within(api, closeLevel, close);
		});
		expect(out).toBe(want);
		if (c.after) c.after();
		if (want === REFUSED && c.path && levels === null) {
			const node = at(api, c.path);
			expect(Object.isExtensible(node)).toBe(true);
			await api.slothlet.api.add(`${c.path}.nn${counter++}`, SUB, { id: `nn${counter}` });
		}
		if (levels === "full" && c.pre === undefined) {
			// What a full run writes stays in the run: the instance is as it was.
			await api.ns;
			expect(api.ns.neu).toBeUndefined();
			expect(Object.keys(api.ns)).toEqual(["one", "sub"]);
		}
	});

	// R3: a module put over a write and then removed. What the removal brings back is what the entries below say: the base's own
	// content, which is structure again; and a new write closes as data.
	const TARGETS = [
		{ key: "ns", source: SUB, kind: "folder" },
		{ key: "solo", source: resolve(SOURCES, "fn.mjs"), kind: "function" }
	];
	describe.runIf(perm === "off")("R3 remove after a write", () => {
		it.each(
			TARGETS.flatMap((t) =>
				["replace", "merge"].flatMap((collision) => ["whole module", "one path"].map((removal) => [t.kind, collision, removal, t]))
			)
		)("%s, add with %s, remove the %s: refused, an add below works, a new write closes", async (_kind, collision, removal, t) => {
			await load();
			const id = `r3${counter++}`;
			api[t.key] = { h: 1 };
			await api.slothlet.api.add(t.key, t.source, { id, collision: { mode: collision } });
			if (removal === "whole module") await api.slothlet.api.remove(id);
			else await api.slothlet.api.remove(id, t.key);
			await api[t.key];
			expect(attempt("freeze", api[t.key])).toBe(REFUSED);
			expect(Object.isExtensible(api[t.key])).toBe(true);
			await api.slothlet.api.add(`${t.key}.nn`, SUB, { id: `${id}n` });
			api[t.key] = { g: 1 };
			expect(attempt("freeze", api[t.key])).toBe(CLOSED);
			expect(Object.isFrozen(api[t.key])).toBe(true);
		});
	});
});
