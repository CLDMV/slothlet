/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/builtin-forms-labels.test.vitest.mjs
 *	@Date: 2026-11-30T00:09:47-08:00 (1796026187)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T00:15:32-08:00 (1796026532)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview builtin-forms: the form codeLabel gives each kind of function, beside util.inspect's, and which
 * descriptors isLanguageNameDescriptor takes as the language's own.
 * @module tests/vitests/suites/helpers/builtin-forms-labels
 */

import util from "node:util";
import { describe, it, expect } from "vitest";
import { codeLabel, isLanguageNameDescriptor } from "#helpers/builtin-forms";

describe("builtin-forms > codeLabel", () => {
	it("labels generator and async generator functions as util.inspect does", () => {
		function* gen() {}
		async function* agen() {}
		expect(codeLabel(gen)).toBe(util.inspect(gen));
		expect(codeLabel(agen)).toBe(util.inspect(agen));
	});

	it("labels a class with no named parent as util.inspect does", () => {
		class Plain {}
		const Anonymous = function () {};
		Object.defineProperty(Anonymous, "name", { value: "" });
		class OfAnonymous extends Anonymous {}
		expect(codeLabel(Plain)).toBe(util.inspect(Plain));
		expect(codeLabel(OfAnonymous)).toBe(util.inspect(OfAnonymous));
	});

	it("names the parent of a class only from its own data name, never a Proxy's", () => {
		const Parent = new Proxy(class Named {}, {});
		class Child extends Parent {}
		expect(codeLabel(Child)).toBe("[class Child]");
	});

	it("reads no name a getter would give", () => {
		const fn = function () {};
		Object.defineProperty(fn, "name", { get: () => "fromGetter" });
		expect(codeLabel(fn)).toBe("[Function (anonymous)]");
	});
});

describe("builtin-forms > isLanguageNameDescriptor", () => {
	it("takes only a non-writable, non-enumerable data name or length of the right type", () => {
		const fn = function add(_, ___second) {};
		expect(isLanguageNameDescriptor("name", Reflect.getOwnPropertyDescriptor(fn, "name"))).toBe(true);
		expect(isLanguageNameDescriptor("length", Reflect.getOwnPropertyDescriptor(fn, "length"))).toBe(true);
		expect(isLanguageNameDescriptor("name", undefined)).toBe(false);
		expect(isLanguageNameDescriptor("name", { get: () => "x", enumerable: false, configurable: true })).toBe(false);
		expect(isLanguageNameDescriptor("name", { value: "x", writable: true, enumerable: false, configurable: true })).toBe(false);
		expect(isLanguageNameDescriptor("name", { value: "x", writable: false, enumerable: true, configurable: true })).toBe(false);
		expect(isLanguageNameDescriptor("name", { value: 1, writable: false, enumerable: false, configurable: true })).toBe(false);
		expect(isLanguageNameDescriptor("other", { value: "x", writable: false, enumerable: false, configurable: true })).toBe(false);
	});
});
