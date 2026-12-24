/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/script-source-table.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A script's table answers what its text answers.
 * @module tests/vitests/suites/helpers/script-source-table
 */

import { createHash } from "node:crypto";
import module from "node:module";
import util from "node:util";
import v8 from "node:v8";
import vm from "node:vm";
import { describe, it, expect } from "vitest";
import {
	asSource,
	asyncAt,
	declaredNames,
	lineStart,
	makeScriptTable,
	mayOverrideScope,
	placesIn,
	sourceLength
} from "#helpers/script-source";

const HOST = { hash: (text) => createHash("sha256").update(text).digest("hex"), isProxy: util.types.isProxy };

/**
 * A CommonJS text's exports.
 * @param {string} text - The text.
 * @returns {object} What it exports.
 */
function evaluate(text) {
	const mod = { exports: {} };
	new Function("exports", "module", text)(mod.exports, mod);
	return mod.exports;
}

/**
 * Every function the exports hold, with the key it was found under, read by descriptor.
 * @param {*} root - The exports.
 * @returns {Array<{key: string, own: string}>} The functions.
 */
function functionsOf(root) {
	const found = [];
	const seen = new Set();
	const visit = (value, key) => {
		if (value === null || (typeof value !== "object" && typeof value !== "function") || seen.has(value)) return;
		seen.add(value);
		if (typeof value === "function") {
			const own = Function.prototype.toString.call(value);
			if (!own.endsWith("{ [native code] }")) found.push({ key, own });
		}
		for (const [name, property] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
			visit(property.value, name);
			visit(property.get, name);
			visit(property.set, name);
		}
		const proto = Object.getPrototypeOf(value);
		if (proto !== null && proto !== Object.prototype && proto !== Function.prototype) visit(proto, key);
	};
	visit(root, "default");
	return found;
}

const many = Array.from({ length: 450 }, (_, i) => `exports.f${i} = function f${i}() {\n\treturn "the answer of ${i}";\n};\n`).join("");

const FIXTURES = [
	["nested members", "exports.a = { b: { c: () => 1, d: async (x) => x } };\nexports.e = function e() {\n\treturn () => 2;\n};\n"],
	["getters and setters", "module.exports = {\n\tget a() {\n\t\treturn 1;\n\t},\n\tset a(value) {},\n\tasync b() {}\n};\n"],
	[
		"class methods",
		"class Held {\n\tstatic make() {\n\t\treturn new Held();\n\t}\n\tasync run() {}\n\t*steps() {}\n}\nexports.Held = Held;\nexports.held = new Held();\n"
	],
	["duplicates", "exports.x = () => 1;\nexports.y = () => 1;\nexports.z = { x: () => 1 };\n"],
	["minified on one line", "const t=()=>1,u=async()=>2;exports.a=t,exports.b=u,module.exports.c={d(){return async function(){}}}"],
	["an object of names", "const one = () => 1;\nfunction two() {}\nmodule.exports = { one, three: two };\n"],
	["many functions", `${many}exports.twin = () => "the same text twice over";\nexports.other = () => "the same text twice over";\n`]
];

if (typeof module.stripTypeScriptTypes === "function")
	FIXTURES.push([
		"TypeScript",
		module.stripTypeScriptTypes(
			"interface Shape {\n\tsize: number;\n}\nexports.a = async function a<T>(value: T): Promise<T> {\n\treturn value;\n};\nexports.b = (shape: Shape): number => shape.size;\n"
		)
	]);

describe("a script's table", () => {
	it.each(FIXTURES)("answers as the text does: %s", (_name, text) => {
		const exports = evaluate(text);
		const source = asSource(text);
		const table = { table: makeScriptTable(text, exports, HOST), names: null };
		const functions = functionsOf(exports);
		expect(functions.length).toBeGreaterThan(0);

		expect(sourceLength(table)).toBe(sourceLength(source));
		for (let line = 1; line <= source.starts.length + 1; line++) expect(lineStart(table, line)).toBe(lineStart(source, line));
		const asyncs = (from) => Array.from({ length: text.length }, (_, at) => at).filter((at) => asyncAt(from, at));
		expect(asyncs(table)).toEqual(asyncs(source));
		for (const { key, own } of functions) {
			expect({ key, places: placesIn(table, own) }).toEqual({ key, places: placesIn(source, own) });
			expect([...declaredNames(table, key)]).toEqual([...declaredNames(source, key)]);
		}
	});

	it("holds no place for a text its exports did not hold", () => {
		const text = "const hidden = () => 'hidden';\nexports.a = () => hidden();\n";
		const table = { table: makeScriptTable(text, evaluate(text), HOST), names: null };
		expect(placesIn(table, "() => 'hidden'")).toEqual([]);
	});

	it("holds none of the text it was made from", () => {
		v8.setFlagsFromString("--expose-gc");
		const gc = vm.runInNewContext("gc");
		const used = () => {
			for (let i = 0; i < 4; i++) gc();
			return process.memoryUsage().heapUsed;
		};
		const exports = evaluate(
			"const aLocalWithALongName = () => 'the answer';\nmodule.exports = { anExportWithALongName: aLocalWithALongName };\n"
		);
		// The declaration's surroundings and the names an export list gives are what a table keeps of a text.
		const textOf = (i) =>
			`// ${i} ${"x".repeat(1_000_000)}\nconst aLocalWithALongName = () => 'the answer';\nmodule.exports = { anExportWithALongName: aLocalWithALongName };\n`;
		const tables = [];
		const before = used();
		for (let i = 0; i < 40; i++) tables.push(makeScriptTable(textOf(i), exports, HOST));
		const kept = used() - before;
		expect(tables[0].places("() => 'the answer'")).toHaveLength(1);
		expect(tables[0].locals("anExportWithALongName")).toEqual(["aLocalWithALongName"]);
		// 40 texts of 1 MB are 40 MB; the tables of them are a few kilobytes each.
		expect(kept).toBeLessThan(10_000_000);
	});

	it.each([
		["runInAsyncScope(fn) {}", true],
		["R.prototype.bind = function () {};", true],
		['class R { ["bind"](fn) {} }', true],
		["class R { bind (fn) { return fn; } }", true],
		["class R {\n\tbind = (fn) => fn;\n}", true],
		['Object.defineProperty(R.prototype, "bind", { value });', true],
		["const b = fn.bind(null);", false],
		["const binding = 1;", false]
	])("tells whether %s can define an override", (text, expected) => {
		expect(mayOverrideScope(text)).toBe(expected);
	});
});
