/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close.test.vitest.mjs
 *	@Date: 2026-12-11T21:02:41-08:00 (1797051761)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T01:25:58-08:00 (1797672358)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api's structure stays open: closing it, or defining a member of it non-configurable, throws
 * `API_STRUCTURE_CLOSE_REFUSED` in eager and lazy mode alike, before or after a folder loads, through `api`, a hook
 * handler's `api` and a run's view, and leaves the structure as it was (#1259, #1264, #1265, #1266, #1290). Data and
 * functions still close as plain JS closes them.
 * @module tests/vitests/suites/proxies/api-structure-close
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close/api");
const EXTRA = resolve("api_tests/api_test_structure_close/api/ns");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const CLOSINGS = [
	["Object.freeze", Object.freeze],
	["Object.seal", Object.seal],
	["Object.preventExtensions", Object.preventExtensions],
	["Reflect.preventExtensions", Reflect.preventExtensions]
];
const REFUSED = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });
const FIXED = { value: 1, writable: false, enumerable: true, configurable: false };

/**
 * What a change answers: its result, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {*} The answer.
 */
const answer = (change) => {
	try {
		return change();
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

describe.each(CONFIGS)("closing api structure ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	const load = async (options = {}) => (api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, ...options }));

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	describe("the root", () => {
		it.each(CLOSINGS)("%s is refused and leaves the root open", async (_name, close) => {
			await load();
			expect(() => close(api)).toThrow(REFUSED);
			expect([Object.isExtensible(api), Object.isSealed(api), Object.isFrozen(api)]).toEqual([true, false, false]);
			api.mine = 1;
			expect(api.mine).toBe(1);
			expect(delete api.mine).toBe(true);
		});

		it("a module's hook handler reads a folder after the host tried to freeze the api (#1265)", async () => {
			await load({ hook: true });
			await api.hookreg.register();
			expect(() => Object.freeze(api)).toThrow(REFUSED);
			expect(await api.math.add(1, 2)).toBe(3);
			expect(await api.hookreg.hookSummary()).toBe("read ok");
		});

		it("a module's hook handler cannot close the api it is handed", async () => {
			await load({ hook: true });
			await api.hookreg.registerClosing();
			expect(await api.math.add(1, 2)).toBe(3);
			expect(await api.hookreg.hookCloseResult()).not.toBe("closed");
			expect(await api.hookreg.hookCloseResult()).toMatch(/^[A-Z_]+$/);
			expect(Object.isExtensible(api)).toBe(true);
		});

		it("a non-configurable definition is refused inside a run as outside one (#1265)", async () => {
			await load();
			expect(() => Object.defineProperty(api, "fixed", FIXED)).toThrow(REFUSED);
			const seen = await api.slothlet.context.run({}, () => answer(() => Object.defineProperty(api, "fixed", FIXED)));
			expect(seen).toBe("API_STRUCTURE_CLOSE_REFUSED");
			expect("fixed" in api).toBe(false);
		});
	});

	describe("a run's view", () => {
		const ownTree = () => api.slothlet.api.add("extra", EXTRA, { id: "extra" });

		it.each([
			["before the run has a tree of its own", false],
			["once the run has a tree of its own", true]
		])("closing the view of the root is refused %s", async (_name, forked) => {
			await load();
			for (const [, close] of CLOSINGS) {
				const seen = await api.slothlet.context.scope({
					context: {},
					isolation: "full",
					self: true,
					fn: async (view) => {
						if (forked) await ownTree();
						const closed = answer(() => close(view));
						view.mine = 1;
						return [closed, Object.isExtensible(view), view.mine];
					}
				});
				expect(seen).toEqual(["API_STRUCTURE_CLOSE_REFUSED", true, 1]);
			}
			expect(Object.isExtensible(api)).toBe(true);
			expect("mine" in api).toBe(false);
		});

		it.each([
			["the root", (view) => view],
			["a folder", (view) => view.math]
		])("a non-configurable definition on the view of %s is refused, and the run keeps nothing (#1265)", async (_name, at) => {
			await load();
			await api.math.add(1, 2);
			const seen = await api.slothlet.context.run.self({}, (view) => [
				answer(() => Object.defineProperty(at(view), "fixed", FIXED)),
				answer(() => Object.defineProperty(at(view), "fixed", { value: 1 })),
				"fixed" in at(view),
				Object.keys(at(view)).includes("fixed")
			]);
			expect(seen).toEqual(["API_STRUCTURE_CLOSE_REFUSED", "API_STRUCTURE_CLOSE_REFUSED", false, false]);
			const later = await api.slothlet.context.run.self({}, (view) => "fixed" in at(view));
			expect(later).toBe(false);
			expect("fixed" in at(api)).toBe(false);
		});

		it.each([
			["the root", (view) => view],
			["a folder", (view) => view.math]
		])(
			"redefining a member the run wrote on %s, with `configurable` left out, is not refused and keeps the member configurable",
			async (_name, at) => {
				await load();
				await api.math.add(1, 2);
				const steps = (target) => {
					target.mine = 1;
					Object.defineProperty(target, "mine", { value: 2 });
					return Object.getOwnPropertyDescriptor(target, "mine");
				};
				const seen = await api.slothlet.context.run.self({}, (view) => answer(() => steps(at(view))));
				expect([seen.value, seen.configurable]).toEqual([2, true]);
				expect("mine" in at(api)).toBe(false);
			}
		);

		it("lists its keys after the host tried to define a non-configurable member on the api root", async () => {
			await load();
			const seen = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: async (view) => {
					await ownTree();
					const defined = answer(() => Object.defineProperty(api, "rtag", { value: 2 }));
					return [defined, Object.keys(view).includes("rtag"), Object.keys(view).includes("extra"), "rtag" in view];
				}
			});
			expect(seen).toEqual(["API_STRUCTURE_CLOSE_REFUSED", false, true, false]);
			expect("rtag" in api).toBe(false);
		});
	});

	describe("a folder", () => {
		it.each(CLOSINGS)("%s is refused before and after the folder loads (#1259)", async (_name, close) => {
			await load();
			expect(() => close(api.ns)).toThrow(REFUSED);
			await api.ns.one.first();
			expect(() => close(api.ns)).toThrow(REFUSED);
			expect([Object.isExtensible(api.ns), Object.isSealed(api.ns), Object.isFrozen(api.ns)]).toEqual([true, false, false]);
			expect(await api.ns.one.first()).toBe("first");
		});

		it.each(CLOSINGS)("%s of a nested folder not used yet is refused once its parent has loaded", async (_name, close) => {
			await load();
			await api.ns.one.first();
			expect(() => close(api.ns.sub)).toThrow(REFUSED);
			expect(Object.isExtensible(api.ns.sub)).toBe(true);
			expect(await api.ns.sub.two.third()).toBe("third");
			expect(() => close(api.ns.sub)).toThrow(REFUSED);
		});

		it("a reference held from before the load lists the folder after a refused closing, and takes a delete (#1259)", async () => {
			await load();
			const held = api.ns;
			for (const [, close] of CLOSINGS) expect(() => close(held)).toThrow(REFUSED);
			await api.ns.one.first();
			expect(Object.keys(held).sort()).toEqual(["one", "sub"]);
			expect(Reflect.ownKeys(held)).not.toContain("length");
			held.mine = 1;
			expect(delete held.mine).toBe(true);
			expect("mine" in held).toBe(false);
		});

		it.each(["length", "name"])(
			"a non-configurable definition of `%s` before the load is refused, and reads go on (#1264)",
			async (name) => {
				await load();
				const read = api.ns[name];
				expect(() => Reflect.defineProperty(api.ns, name, { configurable: false })).toThrow(REFUSED);
				await api.ns.one.first();
				expect(api.ns[name]).toBe(read);
				expect(Reflect.ownKeys(api.ns)).not.toContain(name);
			}
		);

		it("a delete after a refused non-configurable definition leaves the folder readable (#1264)", async () => {
			await load();
			await api.ns.one.first();
			expect(() => Object.defineProperty(api.ns, "neu", FIXED)).toThrow(REFUSED);
			expect(Reflect.deleteProperty(api.ns, "neu")).toBe(true);
			expect("neu" in api.ns).toBe(false);
			expect(Reflect.ownKeys(api.ns)).not.toContain("neu");
		});

		it.each([
			["only `configurable: false`", { configurable: false }],
			["a value and `configurable: false`", { value: 1, configurable: false }],
			["a value alone, which makes a new member non-configurable", { value: 1 }],
			["an accessor and `configurable: false`", { get: () => 1, configurable: false }]
		])("a definition with %s is refused (#1266)", async (_name, descriptor) => {
			await load();
			await api.ns.one.first();
			expect(() => Object.defineProperty(api.ns, "neu", descriptor)).toThrow(REFUSED);
			expect(Object.getOwnPropertyDescriptor(api.ns, "neu")).toBeUndefined();
		});

		it("a read-only member keeps its attributes when a seal is refused (#1266)", async () => {
			await load();
			await api.ns.one.first();
			const descriptor = { value: 1, writable: false, enumerable: true, configurable: true };
			Object.defineProperty(api.ns, "neu", descriptor);
			expect(() => Object.seal(api.ns)).toThrow(REFUSED);
			expect(Object.getOwnPropertyDescriptor(api.ns, "neu")).toEqual(descriptor);
		});

		it("a refused non-configurable definition leaves nothing for a reload to bring back (#1290)", async () => {
			await load();
			await api.ns.one.first();
			expect(() => Object.defineProperty(api.ns, "m", FIXED)).toThrow(REFUSED);
			api.ns.m = 1;
			expect(() => Object.defineProperty(api.ns, "m", { configurable: false })).toThrow(REFUSED);
			Object.defineProperty(api.ns, "m", { enumerable: false });
			const before = Object.getOwnPropertyDescriptor(api.ns, "m");
			expect(before).toEqual({ value: 1, writable: true, enumerable: false, configurable: true });
			await api.slothlet.reload();
			await api.ns.one.first();
			const after = Object.getOwnPropertyDescriptor(api.ns, "m");
			expect(after === undefined || after.configurable).toBe(true);
		});
	});

	it("data and functions still close, as plain JS closes them", async () => {
		await load();
		await api.ns.one.first();
		await api.math.add(1, 2);
		await api.cfg;
		for (const target of [api.cfg, api.math.add]) {
			Object.freeze(target);
			expect([Object.isFrozen(target), Reflect.set(target, "neu", 1)]).toEqual([true, false]);
		}
		expect(Object.isFrozen(api.cfg.inner)).toBe(false);
		expect([api.cfg.a, await api.math.add(1, 2)]).toEqual([1, 3]);
	});

	it.each([
		["a class that is a file's only export", "account"],
		["a folder that holds a function default and another file", "callable"],
		["a file with a default function and a named export", "named"]
	])("%s: closing it is refused", async (_label, name) => {
		for (const [, close] of CLOSINGS.slice(0, 3)) {
			await load();
			await api[name];
			expect(() => close(api[name])).toThrow(REFUSED);
			expect(Object.isExtensible(api[name])).toBe(true);
			await api.slothlet.shutdown();
			api = null;
		}
	});

	it.each(CLOSINGS.slice(0, 3))(
		"a folder holding only a function: closing it is refused in eager, taken by the stand-in in lazy",
		async (_name, close) => {
			await load();
			await api.solo;
			if (mode === "lazy") {
				// The node is api structure, but in lazy mode the read hands the stand-in the load re-pointed, and a closing
				// through it closes the stand-in (#653), not the node: the node stays open and callable.
				expect(() => close(api.solo)).not.toThrow();
				expect(Object.isExtensible(api.solo)).toBe(false);
				expect(await api.solo()).toBe("solo");
			} else {
				expect(() => close(api.solo)).toThrow(REFUSED);
				expect(Object.isExtensible(api.solo)).toBe(true);
			}
			await api.slothlet.shutdown();
			api = null;
		}
	);

	it("a frozen exported object reads the same after a reload in lazy mode as in eager mode (#1290)", async () => {
		const seen = {};
		for (const eagerOrLazy of ["eager", "lazy"]) {
			const own = await slothlet({ base: FIXTURE, mode: eagerOrLazy, runtime, silent: true });
			await own.cfg;
			Object.freeze(own.cfg);
			const before = [Object.isFrozen(own.cfg), Object.getOwnPropertyDescriptor(own.cfg, "a")];
			await own.slothlet.reload();
			await own.cfg;
			seen[eagerOrLazy] = { before, after: [Object.isFrozen(own.cfg), Object.getOwnPropertyDescriptor(own.cfg, "a")] };
			await own.slothlet.shutdown();
		}
		expect(seen.lazy).toEqual(seen.eager);
		expect(seen.eager.before[0]).toBe(true);
	});
});
