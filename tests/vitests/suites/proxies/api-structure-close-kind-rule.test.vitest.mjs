/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-kind-rule.test.vitest.mjs
 *	@Date: 2026-12-23T09:37:03-08:00 (1798047423)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T09:48:41-08:00 (1798048121)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a path holds, structure or data, is recorded once, on the entry of the writer that placed it, and a
 * closing of the node is judged by the entries of its path (#1464).
 *
 * @description
 * With the freeze option off, closing a node that holds api structure (a folder, a function or class a module exports)
 * is refused, and closing plain data the api holds is not. The answers: a replaced path takes the kind of what replaced
 * it, and removing the replacement brings back the kind underneath; merged content is structure when any of it is; a
 * value the host writes over a member is data of that value; a path with no entry (a member of an assigned array, a
 * static of an assigned function, a node held after its module was removed, a member a run creates) is plain data.
 * Every expected answer is what plain JavaScript gives for the same closing of the same kind of value. Eager and lazy;
 * async and live.
 *
 * Fixtures: `api_tests/api_test_structure_close/api` (the base: `math` and `ns` folders, `cfg` a plain object, `named` a
 * function with a named export) and `api_tests/api_test_1464_function_leaf` (the replacers: `fn.mjs` a function,
 * `arr.mjs` an array, `data.mjs` a plain object).
 * @module tests/vitests/suites/proxies/api-structure-close-kind-rule
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_structure_close/api");
const SOURCES = resolve("api_tests/api_test_1464_function_leaf");
const SUB = resolve(BASE, "ns/sub");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const REFUSED = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });
const OVERRIDE = { api: { collision: { override: true } } };

describe.each(CONFIGS)("the kind of a path is the one its writers recorded ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	const load = async (options = {}) => (api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options }));
	const replace = (path, source, id) => api.slothlet.api.add(path, resolve(SOURCES, source), { id, collision: { mode: "replace" } });

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	describe("a replace", () => {
		it.each([
			["a function over a plain object", "cfg", "fn.mjs"],
			["a function over a folder", "ns", "fn.mjs"],
			["a folder over a plain object", "cfg", "ns"]
		])("%s is api structure: refused, and the node stays open", async (_label, path, source) => {
			await load(OVERRIDE);
			if (source === "ns") await api.slothlet.api.add(path, resolve(BASE, "ns"), { id: "r", collision: { mode: "replace" } });
			else await replace(path, source, "r");
			expect(() => Object.freeze(api[path])).toThrow(REFUSED);
			expect(Object.isExtensible(api[path])).toBe(true);
		});

		it("a plain object over a folder is data: the node closes as a plain object does, and holds only the object's members", async () => {
			await load(OVERRIDE);
			await replace("ns", "data.mjs", "r");
			expect(api.ns.one).toBeUndefined();
			expect(typeof api.ns.handler).toBe("function");
			Object.freeze(api.ns);
			expect(Object.isFrozen(api.ns)).toBe(true);
		});

		it("an array over a folder is data", async () => {
			await load(OVERRIDE);
			await replace("ns", "arr.mjs", "r");
			Object.freeze(api.ns);
			expect(Object.isFrozen(api.ns)).toBe(true);
		});

		it.each([
			["a function", "fn.mjs", "cfg", "data", true],
			["a plain object", "data.mjs", "ns", "structure", true],
			// The member read after an array's removal is #2355; the closing answer is still checked.
			["an array", "arr.mjs", "ns", "structure", false]
		])("the remove of %s brings back the kind underneath", async (_label, source, path, underneath, readsMember) => {
			await load(OVERRIDE);
			await replace(path, source, "r");
			expect(await api.slothlet.api.remove("r")).toBe(true);
			if (underneath === "data") {
				Object.freeze(api[path]);
				expect(Object.isFrozen(api[path])).toBe(true);
				expect(api[path].a).toBe(1);
			} else {
				expect(() => Object.freeze(api[path])).toThrow(REFUSED);
				expect(Object.isExtensible(api[path])).toBe(true);
				if (readsMember) expect(api[path].one.first()).toBe("first");
			}
		});

		it("a replace without api.collision.override is a merge, and is judged as one", async () => {
			await load();
			await replace("ns", "data.mjs", "r");
			expect(api.ns.one.first()).toBe("first");
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});
	});

	describe("a merge", () => {
		it.each([
			["a plain object", "data.mjs"],
			["a function", "fn.mjs"],
			["an array", "arr.mjs"]
		])("%s merged onto a folder leaves it structure, and a member can still be mounted below it", async (_label, source) => {
			await load();
			await api.slothlet.api.add("ns", resolve(SOURCES, source), { id: "m" });
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
			expect(Object.isExtensible(api.ns)).toBe(true);
			await api.slothlet.api.add("ns.late", SUB, { id: "late" });
			expect(api.ns.late).toBeDefined();
		});

		it("a plain object merged onto a plain object is data", async () => {
			await load();
			await api.slothlet.api.add("cfg", resolve(SOURCES, "data.mjs"), { id: "m" });
			Object.freeze(api.cfg);
			expect(Object.isFrozen(api.cfg)).toBe(true);
		});

		it("a folder merged onto a plain object is structure", async () => {
			await load();
			await api.slothlet.api.add("cfg", resolve(BASE, "ns"), { id: "m" });
			expect(() => Object.freeze(api.cfg)).toThrow(REFUSED);
		});

		it("a function both of two merged modules supplied is still structure after the first one is removed", async () => {
			await load();
			await api.slothlet.api.add("m", resolve(BASE, "ns"), { id: "first" });
			await api.slothlet.api.add("m", resolve(BASE, "ns"), { id: "second", collision: { mode: "merge" } });
			expect(await api.slothlet.api.remove("first")).toBe(true);
			expect(await api.m.one.first()).toBe("first");
			expect(() => Object.freeze(api.m.one.first)).toThrow(REFUSED);
			expect(Object.isExtensible(api.m.one.first)).toBe(true);
			expect(() => Object.freeze(api.m.one)).toThrow(REFUSED);
		});

		it("the remove of a merged module leaves the kind of the entries that remain", async () => {
			await load();
			await api.slothlet.api.add("cfg", resolve(BASE, "ns"), { id: "m" });
			expect(await api.slothlet.api.remove("m")).toBe(true);
			Object.freeze(api.cfg);
			expect(Object.isFrozen(api.cfg)).toBe(true);
		});
	});

	describe("a value the host writes over a member", () => {
		it.each([
			["a folder", "ns", { h: 1 }],
			["a folder", "ns", [1]],
			["a function", "named", { h: 1 }],
			["a function", "named", [1]],
			["a plain object", "cfg", [1]]
		])(
			"over %s (%s) is data of that value: a fixed definition and a freeze close it as they close a plain value",
			async (_label, path, value) => {
				await load();
				api[path] = value;
				Object.defineProperty(api[path], "fixed", { value: 1 });
				expect(Object.getOwnPropertyDescriptor(api[path], "fixed")).toMatchObject({ value: 1, configurable: false });
				Object.freeze(api[path]);
				expect(Object.isFrozen(api[path])).toBe(true);
			}
		);

		it("a new member below a folder is data", async () => {
			await load();
			api.ns.neu = { h: 1 };
			Object.freeze(api.ns.neu);
			expect(Object.isFrozen(api.ns.neu)).toBe(true);
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		});

		it("a node a folder holds is still structure after a sibling is overwritten", async () => {
			await load();
			api.ns.neu = { h: 1 };
			expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
			expect(() => Object.freeze(api.math)).toThrow(REFUSED);
		});
	});

	describe("a path with no entry holds plain data", () => {
		it("a member of an assigned array, and a static of an assigned function", async () => {
			await load();
			api.list = [{ x: 1 }];
			api.tool = Object.assign(function tool() {}, { statics: { a: 1 } });
			Object.freeze(api.list[0]);
			Object.freeze(api.tool.statics);
			expect([Object.isFrozen(api.list[0]), Object.isFrozen(api.tool.statics)]).toEqual([true, true]);
		});

		it("a node held after its module was removed", async () => {
			await load();
			await api.slothlet.api.add("extra", SUB, { id: "gone" });
			const held = api.extra;
			expect(await api.slothlet.api.remove("gone")).toBe(true);
			Object.freeze(held);
			expect(Object.isFrozen(held)).toBe(true);
		});

		it("a member a full-isolation run creates", async () => {
			await load();
			const frozen = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: (view) => {
					view.cfg.neu = { z: 1 };
					Object.freeze(view.cfg.neu);
					return Object.isFrozen(view.cfg.neu);
				}
			});
			expect(frozen).toBe(true);
		});

		it("a member a partial-isolation run creates, and a value it writes over a folder", async () => {
			await load();
			const seen = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				self: true,
				fn: (view) => {
					view.ns.neu = { z: 1 };
					Object.freeze(view.ns.neu);
					view.math = { h: 1 };
					Object.freeze(view.math);
					return [Object.isFrozen(view.ns.neu), Object.isFrozen(view.math)];
				}
			});
			expect(seen).toEqual([true, true]);
		});
	});
});

describe.each(["eager", "lazy"])("a refused close of an unloaded leaf (%s)", (mode) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it("the node that has not loaded is structure: refused at once, and the folder stays open", async () => {
		api = await slothlet({ base: BASE, mode, silent: true });
		expect(() => Object.freeze(api.ns)).toThrow(REFUSED);
		expect(Object.isExtensible(await api.ns)).toBe(true);
	});
});
