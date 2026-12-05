/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/patches/patch-declaration.test.vitest.mjs
 *	@Date: 2026-11-30T21:14:45-08:00 (1796102085)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:50:32-08:00 (1796104232)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The patch declaration every file under `src/lib/patches/` exports: `definePatch` checks each field,
 * refuses fields it doesn't know, and hands back a frozen object whose functions are not the ones it was given.
 */

import { describe, it, expect } from "vitest";
import { definePatch } from "#helpers/patch-declaration";

/**
 * A declaration that passes, with `over` laid on top.
 * @param {object} [over] - Fields to change.
 * @returns {object} The fields.
 */
function fields(over = {}) {
	return {
		name: "sample-patch",
		order: 10,
		runtimes: "every",
		hosts: "every",
		keys: [["globalThis", "sample"]],
		install() {},
		uninstall() {},
		...over
	};
}

describe("Patches > declaration", () => {
	it("hands back a frozen declaration with the fields it was given", () => {
		const declaration = definePatch(fields());
		expect(Object.isFrozen(declaration)).toBe(true);
		expect(declaration.name).toBe("sample-patch");
		expect(declaration.order).toBe(10);
		expect(declaration.runtimes).toBe("every");
		expect(declaration.hosts).toBe("every");
		expect(Object.isFrozen(declaration.keys)).toBe(true);
		expect(Object.isFrozen(declaration.keys[0])).toBe(true);
		expect(declaration.keys).toEqual([["globalThis", "sample"]]);
	});

	it("hands out stand-ins for its functions, never the functions given", () => {
		const install = () => {};
		const uninstall = () => {};
		const pending = () => 0;
		const declaration = definePatch(fields({ install, uninstall, pending }));
		expect(typeof declaration.install).toBe("function");
		expect(declaration.install).not.toBe(install);
		expect(declaration.uninstall).not.toBe(uninstall);
		expect(declaration.pending).not.toBe(pending);
	});

	it("leaves the optional functions out when they are not given", () => {
		const declaration = definePatch(fields());
		for (const key of ["pending", "release", "hold", "drop"]) expect(Object.hasOwn(declaration, key)).toBe(false);
	});

	it.each([
		["name missing", { name: undefined }],
		["name not kebab-case", { name: "Sample_Patch" }],
		["order not an integer", { order: 1.5 }],
		["order missing", { order: undefined }],
		["runtimes unknown", { runtimes: "sometimes" }],
		["hosts unknown", { hosts: "deno" }],
		["keys not an array", { keys: "globalThis.sample" }],
		["a key not a pair", { keys: [["globalThis"]] }],
		["a key part not a string", { keys: [["globalThis", 1]] }],
		["install missing", { install: undefined }],
		["uninstall not a function", { uninstall: {} }],
		["pending not a function", { pending: 0 }],
		["release not a function", { release: "x" }],
		["hold not a function", { hold: true }],
		["drop not a function", { drop: [] }],
		["a field it does not know", { option: "x" }]
	])("refuses a declaration with %s", (_label, over) => {
		const given = fields(over);
		for (const key of Object.keys(over)) if (over[key] === undefined) delete given[key];
		expect(() => definePatch(given)).toThrow();
	});

	it("refuses something that is not an object", () => {
		expect(() => definePatch(null)).toThrow();
		expect(() => definePatch("event-target")).toThrow();
	});

	it("is not changed by later writes to the object it was given", () => {
		const given = fields();
		const declaration = definePatch(given);
		given.name = "other";
		given.keys.push(["globalThis", "other"]);
		expect(declaration.name).toBe("sample-patch");
		expect(declaration.keys).toEqual([["globalThis", "sample"]]);
	});
});
