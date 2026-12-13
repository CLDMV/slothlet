/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-structures/own-proxy-writes.test.vitest.mjs
 *	@Date: 2026-12-13T18:35:00-08:00
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T18:35:00-08:00
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writes through a node over a module's own Proxy (#1394 rows, failing first).
 *
 * @description
 * Every row runs one operation through the api node and the same operation on a fresh plain-JS twin of the module's
 * Proxy, and expects the same three answers: the operation's result, what the module's own object holds afterwards,
 * and which traps ran. A node over a module's Proxy must hand its writes, definitions, deletions and prototype sets
 * to the Proxy, whose traps decide; today they are stored on the node instead, so the routed rows are red.
 *
 * Guard rows are the rows that already answer as the rule says (frozen targets, a named export beside a default,
 * array elements, a class instance's set, a module refused the write): they stay green through the fix.
 */

import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "api_tests/api_test_own_proxy_write");
const BASE = path.join(ROOT, "api");
const LIB = new URL("../../../../api_tests/api_test_own_proxy_write/lib.mjs", import.meta.url).href;

const libm = await import(LIB);

/** The four mode/runtime configs, without permissions. */
const SETUPS = [
	{ name: "async_eager", mode: "eager", runtime: "async" },
	{ name: "live_eager", mode: "eager", runtime: "live" },
	{ name: "async_lazy", mode: "lazy", runtime: "async" },
	{ name: "live_lazy", mode: "lazy", runtime: "live" }
];

/** One operation: what it returns, beside what the module's object holds and which traps ran. */
const answer = (id, run) => {
	globalThis.PXCALLS.length = 0;
	let out;
	try {
		out = run();
	} catch (error) {
		out = `throws ${error.code ?? error.name}`;
	}
	return `${typeof out === "string" ? out : JSON.stringify(out)} / ${JSON.stringify(globalThis.PXT?.[id] ?? null)} / ${globalThis.PXCALLS.join(",") || "-"}`;
};

/** The shared object operations, beside the seal, freeze and trap-failure ones. */
const OBJECT_OPS = [
	["set", (o) => ((o.n = 5), o.n)],
	["new key", (o) => ((o.x = 5), o.x)],
	["setter", (o) => ((o.put = 5), o.v)],
	["define", (o) => (Object.defineProperty(o, "n", { value: 6, writable: true, enumerable: true, configurable: true }), o.n)],
	["delete", (o) => (delete o.n, "n" in o)],
	["set prototype", (o) => (Object.setPrototypeOf(o, { p: 1 }), o.p)],
	["seal, then write", (o) => (Object.seal(o), (o.n = 9), o.n)],
	[
		"freeze, then write",
		(o) => {
			Object.freeze(o);
			o.n = 9;
			return o.n;
		}
	]
];

/** The array operations. */
const ARRAY_OPS = [
	["element", (o) => ((o[0] = 5), o[0])],
	["push", (o) => (o.push(5), o.length)],
	["length", (o) => ((o.length = 0), o.length)],
	["own key", (o) => ((o.x = 5), o.x)],
	["delete element", (o) => (delete o[0], 0 in o)]
];

/** The subjects: where the Proxy sits on the api, how a fresh twin of it is made, and its operations. */
const SUBJECTS = [
	{ id: "def", at: "m.def", twin: () => libm.logged("t", libm.obj()), ops: OBJECT_OPS },
	{ id: "px", at: "k.named.px", twin: () => libm.logged("t", libm.obj()), ops: OBJECT_OPS },
	{
		id: "mix",
		at: "m.mix",
		twin: () => libm.logged("t", libm.obj()),
		ops: [
			...OBJECT_OPS,
			[
				"named export beside the default stays the node's",
				(node) => {
					node.extra = 5;
					return [node.extra, globalThis.PXCALLS.join(",") || "-", JSON.stringify(globalThis.PXT.mix)];
				},
				'[5,"-",{"n":0,"_v":0,"v":0}]'
			]
		]
	},
	{ id: "arr", at: "k.arr.arr", twin: () => libm.logged("t", [0, 1]), ops: ARRAY_OPS },
	{
		id: "box",
		at: "k.box.box",
		twin: () => libm.logged("t", new libm.Box()),
		ops: [
			["set", (o) => ((o.n = 5), o.n)],
			["define", (o) => (Object.defineProperty(o, "n", { value: 6, writable: true, enumerable: true, configurable: true }), o.n)]
		]
	},
	{ id: "twice", at: "k.twice.twice", twin: () => new Proxy(libm.logged("t", libm.obj()), {}), ops: OBJECT_OPS },
	{
		id: "refuse",
		at: "k.no.refuse",
		twin: () => {
			const no = (n) => () => {
				globalThis.PXCALLS.push(n);
				return false;
			};
			return libm.logged("t", libm.obj(), {
				set: no("set"),
				defineProperty: no("defineProperty"),
				deleteProperty: no("deleteProperty"),
				setPrototypeOf: no("setPrototypeOf")
			});
		},
		ops: [
			["set", (o) => ((o.n = 5), o.n)],
			["define", (o) => (Object.defineProperty(o, "n", { value: 6, writable: true, enumerable: true, configurable: true }), o.n)],
			["delete", (o) => (delete o.n, "n" in o)],
			["set prototype", (o) => (Object.setPrototypeOf(o, { p: 1 }), o.p)]
		]
	},
	{
		id: "boom",
		at: "k.boom.boom",
		twin: () =>
			libm.logged("t", libm.obj(), {
				set: () => {
					throw new RangeError("from the trap");
				}
			}),
		ops: [["set", (o) => ((o.n = 5), o.n)]]
	},
	{
		id: "gone",
		at: "k.gone.gone",
		twin: null,
		ops: [
			[
				"set on a revoked Proxy throws and changes nothing",
				(node) => {
					// The fixture holds the revoker: without it the Proxy is live and the write would go through.
					globalThis.PXR?.();
					try {
						node.n = 5;
					} catch (error) {
						return `throws ${error.code ?? error.name} / ${JSON.stringify(globalThis.PXT.gone ?? null)} / ${globalThis.PXCALLS.join(",") || "-"}`;
					}
					return `accepted / ${JSON.stringify(globalThis.PXT.gone ?? null)} / ${globalThis.PXCALLS.join(",") || "-"}`;
				},
				"throws TypeError / null / -"
			]
		]
	}
];

/** Reach a node by its dotted path, awaiting each hop so a lazy folder is loaded first (the caller's job). */
const at = async (api, p) => {
	let o = api;
	for (const k of p.split(".")) {
		await o[k];
		o = o[k];
	}
	return o;
};

/** One api build for a row, shut down at the end with the root shutdown (the drain waits on nothing then). */
async function withApi(config, permissions, run) {
	const api = await slothlet({
		base: BASE,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(permissions ? { permissions } : {})
	});
	try {
		return await run(api);
	} finally {
		await api.shutdown();
	}
}

describe("writes through a node over a module's own Proxy reach the Proxy's traps (#1394)", () => {
	describe.each(SETUPS)("$name", (config) => {
		it.each(SUBJECTS.flatMap((subject) => subject.ops.map((entry) => [subject.id, entry[0], entry])))(
			"%s: %s",
			{ timeout: 60000 },
			async (subjectId, label, entry) => {
				const subject = SUBJECTS.find((s) => s.id === subjectId);
				const [, op] = entry;
				await withApi(config, undefined, async (api) => {
					const node = await at(api, subject.at);
					const got = answer(subject.id, () => op(node, api));
					globalThis.PXCALLS.length = 0;
					const want = entry[2] ?? answer("t", () => op(subject.twin(), null));
					expect(got).toBe(want);
				});
			}
		);
	});

	it("a module that may not write the path is refused before any trap, with the permission system on", async () => {
		const denied = { mode: "on", policy: "allow", rules: [{ caller: "use.u.**", target: "k.named.px.**", effect: "deny" }] };
		await withApi(SETUPS[0], denied, async (api) => {
			await api.use.u;
			const got = answer("px", () => api.use.u.set("k.named.px", "n", 5));
			expect(got).toMatch(/^throws /);
			expect(got).not.toMatch(/,set|set,/);
			expect(JSON.stringify(globalThis.PXT.px)).toBe(JSON.stringify({ n: 0, _v: 0, v: 0 }));
		});
	});

	it("the host writes the same members with the permission system on, and the traps decide", async () => {
		await withApi(SETUPS[0], { mode: "on", policy: "allow", rules: [] }, async (api) => {
			const node = await at(api, "m.def");
			const [, op] = OBJECT_OPS.find(([l]) => l === "set");
			const got = answer("def", () => op(node, api));
			const want = answer("t", () => op(libm.logged("t", libm.obj()), null));
			expect(got).toBe(want);
		});
	});
});
