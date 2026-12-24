/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/structure-close-helpers.test.vitest.mjs
 *	@Date: 2026-12-12T13:22:32-08:00 (1797110552)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T04:39:12-08:00 (1797856752)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The helpers that decide whether a closing is refused: the holder of the creation option, the two
 * refusals, the test for a definition that fixes a member, and the kind a node or a registered value has — the stamp a
 * closing of api structure is judged by (#1464).
 * @module tests/vitests/suites/helpers/structure-close-helpers
 */

import { describe, it, expect } from "vitest";
import {
	allowStructureClose,
	closeKindIsStructure,
	closeKindOfInternal,
	closeKindOfValue,
	isFixedDefinition,
	refuseNamespaceClose,
	refuseStructureClose,
	refusesStructureClose
} from "#helpers/structure-close";
import { copyForComposition, holdMember } from "#helpers/composition";

const CODE = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });

/**
 * The internal record a stand-in wrapper holds, for the kind to read directly.
 * @param {object} internal - Fields of `____slothletInternal`.
 * @returns {object} The internal.
 */
const internalOf = (internal = {}) => ({
	mode: "eager",
	state: { materialized: true },
	filePath: "a.mjs",
	impl: null,
	exportPath: null,
	...internal
});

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

	it("on a closed holder, a member it has was judged with the closing; a new one is still a fixed definition", () => {
		const closed = Object.preventExtensions({ old: 1 });
		expect(isFixedDefinition(closed, "old", { configurable: false })).toBe(false);
		expect(isFixedDefinition(closed, "fresh", { value: 1 })).toBe(true);
	});
});

/**
 * The kind the stand-in wrapper's record holds.
 * @param {object} internal - Fields of `____slothletInternal`.
 * @returns {"structure"|"data"|null} The kind; null for a lazy node that has not loaded.
 */
const kindOf = (internal) => closeKindOfInternal(internalOf(internal));

describe("closeKindOfInternal", () => {
	it("no record is structure, and a node that has not loaded has no kind until its own load sets it", () => {
		expect(closeKindOfInternal(null)).toBe("structure");
		expect(closeKindOfInternal(undefined)).toBe("structure");
		expect(kindOf({ mode: "lazy", state: { materialized: false }, impl: {} })).toBeNull();
		expect(kindOf({ mode: "lazy", state: { materialized: true }, impl: {} })).toBe("structure");
	});

	it.each([
		["the entry names", { memberNames: new Set(["one"]) }],
		["the scanned subfolders", { entryFolders: new Map() }],
		["a self-named file beside the entries", { selfFile: true }],
		["a file the folder composes as its own module", { soleEntry: "solo" }]
	])("a folder known by %s is structure, whatever it holds", (_label, folder) => {
		expect(kindOf({ impl: { a: 1 }, ...folder })).toBe("structure");
	});

	it("a member below an export's own path is data, whatever it is", () => {
		expect(kindOf({ impl: () => 1, exportPath: ["default", "run"] })).toBe("data");
		expect(kindOf({ impl: { a: 1 }, exportPath: ["cfg", "a"] })).toBe("data");
	});

	it.each([
		["nothing yet", { impl: null }, "structure"],
		["`undefined`", { impl: undefined }, "structure"],
		["a lone default export a module exported", { impl: () => 1, exportPath: ["default"] }, "structure"],
		["a named export of a class a module exported", { impl: class Thing {}, exportPath: ["Thing"] }, "structure"],
		["a function the api was handed, with no export of its own", { impl: () => 1 }, "data"],
		["an array a module exported", { impl: [1] }, "data"],
		["a plain object a file stands behind (a namespace, a default object)", { impl: { a: 1 } }, "structure"],
		["a named export a file holds an object as", { impl: { a: 1 }, exportPath: ["shelf"] }, "data"],
		["an object assigned to the api, built from no file", { impl: { a: 1 }, filePath: null }, "data"],
		["the module's own object the node was built beside, adding nothing", { impl: { a: 1 }, moduleObject: { a: 1 } }, "data"],
		["a Map", { impl: new Map() }, "data"],
		["an instance of a class", { impl: new (class Thing {})() }, "data"],
		["a number", { impl: 1 }, "data"]
	])("a loaded node holding %s: %s", (_label, internal, kind) => {
		expect(kindOf(internal)).toBe(kind);
	});

	it("a function a module exported is structure by its own export path, and a lazy one by the file its load composed", () => {
		expect(kindOf({ impl: () => 1, exportPath: ["default"] })).toBe("structure");
		expect(kindOf({ impl: () => 1, exportPath: ["run"] })).toBe("structure");
		expect(kindOf({ impl: () => 1, exportPath: null })).toBe("data");
		expect(kindOf({ impl: () => 1, exportPath: null, mode: "lazy" })).toBe("structure");
	});

	it("a node members were composed onto is structure, unless what was composed over is an array", () => {
		const overObject = copyForComposition({ a: 1 }, { addsMembers: true });
		holdMember(overObject, "extra", 2);
		expect(kindOf({ impl: overObject })).toBe("structure");
		const overArray = copyForComposition([1], { addsMembers: true });
		holdMember(overArray, "extra", 2);
		expect(kindOf({ impl: overArray })).toBe("data");
	});
});

describe("closeKindOfValue", () => {
	it("nothing registered yet is structure", () => {
		expect(closeKindOfValue(null, null)).toBe("structure");
		expect(closeKindOfValue(undefined, null)).toBe("structure");
	});

	it("a member below an export's own path is data, whatever it is", () => {
		expect(closeKindOfValue(() => 1, ["cfg", "run"])).toBe("data");
		expect(closeKindOfValue({ a: 1 }, ["cfg", "a"])).toBe("data");
	});

	it.each([
		["a lone default export", ["default"], "structure"],
		["a named export of the function itself", ["run"], "structure"],
		["a function with no export of its own", null, "data"]
	])("a function registered as %s: %s", (_label, exportPath, kind) => {
		expect(closeKindOfValue(() => 1, exportPath)).toBe(kind);
	});

	it.each([
		["an array", [1], null, "data"],
		["a plain object", { a: 1 }, null, "data"],
		["a Map", new Map(), null, "data"]
	])("%s registered raw is data", (_label, value, exportPath, kind) => {
		expect(closeKindOfValue(value, exportPath)).toBe(kind);
	});

	it("a composition layer is judged by what it layers over", () => {
		const overFunction = copyForComposition(() => 1, { addsMembers: true });
		holdMember(overFunction, "extra", 2);
		expect(closeKindOfValue(overFunction, null)).toBe("structure");
		const overArray = copyForComposition([1], { addsMembers: true });
		holdMember(overArray, "extra", 2);
		expect(closeKindOfValue(overArray, null)).toBe("data");
	});
});

describe("closeKindIsStructure", () => {
	const instance = (answer) => ({ handlers: { ownership: { nodeIsStructure: (wrapper) => answer.has(wrapper) } } });

	it("answers as the ownership records answer for the node", () => {
		const math = {};
		const slothlet = instance(new Set([math]));
		expect([closeKindIsStructure(slothlet, math), closeKindIsStructure(slothlet, {})]).toEqual([true, false]);
	});

	it("an instance with no ownership records fails closed", () => {
		expect(closeKindIsStructure({ handlers: {} }, {})).toBe(true);
	});
});
