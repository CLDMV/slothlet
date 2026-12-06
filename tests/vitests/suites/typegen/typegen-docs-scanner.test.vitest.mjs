/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/typegen/typegen-docs-scanner.test.vitest.mjs
 *	@Date: 2026-11-30T04:35:05-08:00 (1796042105)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T04:48:25-08:00 (1796042905)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The JSDoc scanner behind typegen's `docs` option, read straight from source text.
 *
 * `docLinesFor` scans a leaf's file once and finds the JSDoc for an export path. These cases cover the source shapes
 * it has to read past or into: regular expressions next to division, template and string escapes, comments that never
 * close, braces that never opened, quoted and nested object members, CommonJS exports, local bindings reached through
 * an export list or a default alias, and files that cannot be read.
 */
import { describe, it, expect, afterAll } from "vitest";
import { writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { docLinesFor, formatDocLines } from "#processors/type-docs";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const root = await makeTestTmpDir("typegen-docs-scanner");
let fileCount = 0;

afterAll(async () => {
	await rm(root, { recursive: true, force: true });
});

/**
 * Write `source` to a fresh file and read the docs of each export path from it.
 * @param {string} source - The file's text.
 * @param {...string[]} exportPaths - Export paths to look up.
 * @returns {Promise<Array<string[]|null>>} The doc lines of each path, in order.
 */
async function docsOf(source, ...exportPaths) {
	const filePath = path.join(root, `leaf-${fileCount++}.mjs`);
	await writeFile(filePath, source);
	const cache = new Map();
	return exportPaths.map((exportPath) => docLinesFor({ filePath, exportPath }, cache));
}

describe("type-docs scanner", () => {
	it("documents export default of a value, an anonymous default function, and an exported class", async () => {
		expect(await docsOf("/** The answer. */\nexport default 42;\n", ["default"])).toEqual([["The answer."]]);
		expect(await docsOf("/** Anonymous. */\nexport default function () {}\n", ["default"])).toEqual([["Anonymous."]]);
		expect(await docsOf("/** A shape. */\nexport class Shape {}\n", ["Shape"])).toEqual([["A shape."]]);
	});

	it("documents CommonJS exports.name, as a function and as an object literal", async () => {
		const source = "/** Says hi. */\nexports.hi = function () {};\nexports.tools = {\n\t/** Sharpens. */\n\tsharpen() {}\n};\n";
		expect(await docsOf(source, ["default", "hi"], ["default", "tools", "sharpen"])).toEqual([["Says hi."], ["Sharpens."]]);
	});

	it("finds a local class and a local const through an export list, with and without `as`", async () => {
		const source = "/** Local class. */\nclass Box {}\n/** Local value. */\nconst size = 3;\nexport { Box, size as dims };\n";
		expect(await docsOf(source, ["Box"], ["dims"])).toEqual([["Local class."], ["Local value."]]);
	});

	it("follows `export default name;` to the binding, and reads `export default function` split across lines", async () => {
		expect(await docsOf("/** Greets. */\nfunction greet() {}\nexport default greet;\n", ["default"])).toEqual([["Greets."]]);
		expect(await docsOf("/** Two lines. */\nexport default function\nnamed() {}\n", ["default"])).toEqual([["Two lines."]]);
	});

	it("keeps the first doc when a path is documented twice", async () => {
		const source = "/** First. */\nexport function twice() {}\n/** Second. */\nexport function twice() {}\n";
		expect(await docsOf(source, ["twice"])).toEqual([["First."]]);
	});

	it("tells a regular expression from division, so braces inside a regex never open or close a block", async () => {
		const source = '/x{/.test("a");\nconst half = 4 / 2;\nconst r = typeof /}/;\n/** After regexes. */\nexport function after() {}\n';
		expect(await docsOf(source, ["after"])).toEqual([["After regexes."]]);
	});

	it("reads past template escapes, string escapes, plain block comments and a stray closing brace", async () => {
		const source = [
			"const s = `a\\`b ${1}`;",
			'const q = "say \\"hi\\"";',
			"/* not docs */",
			"}",
			"/** After all of it. */",
			"export function done() {}",
			""
		].join("\n");
		expect(await docsOf(source, ["done"])).toEqual([["After all of it."]]);
	});

	it("ends cleanly on a block comment or a line comment that runs to the end of the file", async () => {
		expect(await docsOf("/** Open. */\nexport function open() {}\n/* never closed", ["open"])).toEqual([["Open."]]);
		expect(await docsOf("/** Line. */\nexport function line() {}\n// no newline", ["line"])).toEqual([["Line."]]);
	});

	it("documents quoted and nested object members, and skips a doc on a spread", async () => {
		const source = [
			"export const conf = {",
			"\t/** Spread. */",
			"\t...base,",
			"\t/** Double. */",
			'\t"dq": 1,',
			"\t/** Single. */",
			"\t'sq': 2,",
			"\tinner: {",
			"\t\t/** Deep. */",
			"\t\tleaf: 3",
			"\t},",
			'\t"qd": {',
			"\t\t/** Deep double. */",
			"\t\tx: 1",
			"\t},",
			"\t'qs': {",
			"\t\t/** Deep single. */",
			"\t\ty: 1",
			"\t}",
			"};",
			""
		].join("\n");
		expect(
			await docsOf(
				source,
				["conf", "dq"],
				["conf", "sq"],
				["conf", "inner", "leaf"],
				["conf", "qd", "x"],
				["conf", "qs", "y"],
				["conf", "base"]
			)
		).toEqual([["Double."], ["Single."], ["Deep."], ["Deep double."], ["Deep single."], null]);
	});

	it("does not carry a doc written inside a function body or a template expression", async () => {
		const source = "export function outer() {\n\t/** Inner note. */\n\tconst x = 1;\n}\nconst t = `${/** In template. */ 1}`;\n";
		expect(await docsOf(source, ["x"], ["t"])).toEqual([null, null]);
	});

	it("keeps a tag that has no text, and the whole text of a tag whose type never closes", () => {
		expect(formatDocLines("\n * Old.\n * @deprecated\n ")).toEqual(["Old.", "@deprecated"]);
		expect(formatDocLines("\n * @param {Array<string name - Unclosed.\n ")).toEqual(["@param {Array<string name - Unclosed."]);
	});

	it("answers null with no origin, an empty export path, or a file it cannot read", () => {
		const cache = new Map();
		expect(docLinesFor(null, cache)).toBe(null);
		expect(docLinesFor({ filePath: path.join(root, "x.mjs"), exportPath: [] }, cache)).toBe(null);
		const missing = { filePath: path.join(root, "missing.mjs"), exportPath: ["a"] };
		expect(docLinesFor(missing, cache)).toBe(null);
		expect(cache.get(missing.filePath)).toBe(null);
		expect(docLinesFor(missing, cache)).toBe(null);
	});
});
