/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/structure-close-helpers.test.vitest.mjs
 *	@Date: 2026-12-12T13:22:32-08:00 (1797110552)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T20:47:51-08:00 (1797223671)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The helpers that decide whether a closing is refused: the holder of the creation option, the two refusals, the
 * test for a definition that fixes a member, and the test for whether a node is api structure or data.
 * @module tests/vitests/suites/helpers/structure-close-helpers
 */

import { describe, it, expect } from "vitest";
import {
	allowStructureClose,
	isFixedDefinition,
	isStructureWrapper,
	refuseNamespaceClose,
	refuseStructureClose,
	refusesStructureClose
} from "#helpers/structure-close";
import { copyForComposition, holdMember } from "#helpers/composition";

const CODE = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });
const none = () => null;

/**
 * A stand-in for a node's wrapper with the fields the test reads.
 * @param {object} internal - Fields of `____slothletInternal`.
 * @param {object} [own] - Members of the wrapper itself.
 * @returns {object} The wrapper.
 */
const wrapperOf = (internal, own = {}) => ({ ...own, ____slothletInternal: { mode: "eager", state: {}, filePath: "a.mjs", ...internal } });

describe("the holder of the option", () => {
	it("an instance refuses closing its structure until it is allowed, and only that instance", () => {
		const allowed = {};
		const other = {};
		expect([refusesStructureClose(allowed), refusesStructureClose(other)]).toEqual([true, true]);
		allowStructureClose(allowed);
		expect([refusesStructureClose(allowed), refusesStructureClose(other)]).toEqual([false, true]);
	});

	it("refuseStructureClose throws for an instance that is not allowed and returns for one that is", () => {
		const instance = {};
		expect(() => refuseStructureClose(instance, "Closing x", "a.b")).toThrow(CODE);
		allowStructureClose(instance);
		expect(refuseStructureClose(instance, "Closing x", "a.b")).toBeUndefined();
	});

	it("refuseNamespaceClose throws whatever is allowed, and names the path as given", () => {
		const instance = {};
		allowStructureClose(instance);
		expect(() => refuseNamespaceClose("Closing the framework namespace", ["slothlet", "api"])).toThrow(CODE);
		expect(() => refuseNamespaceClose("Closing the framework namespace", "slothlet.api")).toThrow(CODE);
		for (const path of ["", undefined, null, []]) expect(() => refuseNamespaceClose("Closing the root", path)).toThrow(CODE);
	});
});

describe("isFixedDefinition", () => {
	const holder = { old: 1 };
	it.each([
		["`configurable: false`", "old", { configurable: false }, true],
		["`configurable: false` on a new member", "fresh", { value: 1, configurable: false }, true],
		["`configurable: true`", "fresh", { value: 1, configurable: true }, false],
		["no `configurable` on a member that exists", "old", { value: 2 }, false],
		["no `configurable` on a new member, which the language makes non-configurable", "fresh", { value: 2 }, true]
	])("%s", (_label, prop, descriptor, fixes) => {
		expect(isFixedDefinition(holder, prop, descriptor)).toBe(fixes);
	});
});

describe("isStructureWrapper", () => {
	const isStructure = (wrapper, ...rest) => isStructureWrapper(wrapper, none, ...rest);

	it("a lazy node that has not loaded is structure", () => {
		expect(isStructure(wrapperOf({ mode: "lazy", state: { materialized: false }, impl: {} }))).toBe(true);
		expect(isStructure(wrapperOf({ mode: "lazy", state: undefined, impl: {} }))).toBe(true);
	});

	it("a lazy node that has loaded is judged by what it holds", () => {
		expect(isStructure(wrapperOf({ mode: "lazy", state: { materialized: true }, impl: {} }))).toBe(true);
		expect(isStructure(wrapperOf({ mode: "lazy", state: { materialized: true }, impl: 3 }))).toBe(false);
	});

	it.each([
		["nothing", null, true],
		["`undefined`", undefined, true],
		["a number", 1, false],
		["a string", "s", false],
		["an array", [1], false],
		["a plain object", { a: 1 }, true],
		["an object without a prototype", Object.create(null), true],
		["an instance of a class", new (class Thing {})(), false],
		["a proxy", new Proxy({}, {}), false]
	])("a node holding %s: structure is %s", (_label, impl, structure) => {
		expect(isStructure(wrapperOf({ impl }))).toBe(structure);
	});

	it("a value assigned to the api (no file) is data", () => {
		expect(isStructure(wrapperOf({ impl: {}, filePath: null }))).toBe(false);
		expect(isStructure(wrapperOf({ impl: {}, filePath: undefined }))).toBe(false);
	});

	it("a data member node is data, and so is a module's own object", () => {
		expect(isStructure(wrapperOf({ impl: {} }), () => true)).toBe(false);
		expect(isStructure(wrapperOf({ impl: {} }), () => false)).toBe(true);
		expect(isStructureWrapper(wrapperOf({ impl: {} }), () => ({}))).toBe(false);
	});

	describe("a function", () => {
		const fn = () => 1;

		it("a function alone is data", () => {
			expect(isStructure(wrapperOf({ impl: fn }))).toBe(false);
			expect(isStructure(wrapperOf({ impl: fn }), undefined, () => null)).toBe(false);
		});

		it("a composition layer holding members is structure, an empty one is data", () => {
			const empty = copyForComposition(fn, { addsMembers: true });
			expect(isStructure(wrapperOf({ impl: empty }))).toBe(false);
			const held = copyForComposition(fn, { addsMembers: true });
			holdMember(held, "member", 1);
			expect(isStructure(wrapperOf({ impl: held }))).toBe(true);
		});

		it("a function node holding a member that is not its own export is structure", () => {
			const child = (exportPath) => ({ ____slothletInternal: { exportPath, filePath: "a.mjs" } });
			// The wrapper holds its own internal record under a key too; only the members the test makes resolve.
			const resolve = (value) => (value !== null && typeof value === "object" && "____slothletInternal" in value ? value : null);
			const withMember = (value, extra = {}) => wrapperOf({ impl: fn }, { member: value, ...extra });
			expect(isStructure(withMember(child(["default", "x"])), undefined, resolve)).toBe(false);
			expect(isStructure(withMember(child(["other"])), undefined, resolve)).toBe(true);
			expect(isStructure(withMember(child(["default"])), undefined, resolve)).toBe(true);
			expect(isStructure(withMember(child(undefined)), undefined, resolve)).toBe(true);
			expect(isStructure(withMember(5), undefined, resolve)).toBe(false);
			expect(isStructure(withMember(undefined), undefined, () => undefined)).toBe(false);
		});

		it("symbol keys, accessors and members that throw are skipped", () => {
			const resolve = (value) => (value?.marker ? { ____slothletInternal: { exportPath: ["other"] } } : null);
			const symbol = wrapperOf({ impl: fn }, { [Symbol("s")]: { marker: true } });
			expect(isStructure(symbol, undefined, resolve)).toBe(false);
			const accessor = wrapperOf({ impl: fn });
			Object.defineProperty(accessor, "getter", { get: () => ({ marker: true }), enumerable: true });
			expect(isStructure(accessor, undefined, resolve)).toBe(false);
			const throwingKeys = new Proxy(wrapperOf({ impl: fn }), {
				ownKeys() {
					throw new Error("no keys");
				}
			});
			expect(isStructure(throwingKeys, undefined, resolve)).toBe(false);
			const throwingDescriptor = new Proxy(wrapperOf({ impl: fn }, { member: { marker: true } }), {
				getOwnPropertyDescriptor(target, key) {
					if (key === "member") throw new Error("no descriptor");
					return Reflect.getOwnPropertyDescriptor(target, key);
				}
			});
			expect(isStructure(throwingDescriptor, undefined, resolve)).toBe(false);
			const vanishing = new Proxy(wrapperOf({ impl: fn }, { member: { marker: true } }), {
				ownKeys: (target) => [...Reflect.ownKeys(target), "ghost"]
			});
			expect(isStructure(vanishing, undefined, () => null)).toBe(false);
		});
	});
});
