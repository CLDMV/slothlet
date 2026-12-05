/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runner/subset-matcher-regex.test.vitest.mjs
 *	@Date: 2026-11-30T05:53:26-08:00 (1796046806)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T08:06:43-08:00 (1796054803)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview No test passes a RegExp to `toMatchObject`.
 * @description
 * Vitest's `toMatchObject` (5.1.1, 5.1.2) treats a RegExp as matching anything: as a property value
 * (`{ message: /x/ }`), as an array element (`{ list: [/x/] }`, `[/x/]`), as the whole expected value, and whether
 * written as a literal, `new RegExp(…)` or `RegExp(…)`. Such an assertion checks nothing. A pattern goes in
 * `expect.stringMatching(/x/)` or a separate `.toMatch(/x/)`. `expect.objectContaining` and `expect.arrayContaining`
 * compare a RegExp correctly, so a pattern inside one is not flagged. This scans every test file.
 * @module tests/vitests/suites/runner/subset-matcher-regex
 */

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "acorn";

const ROOT = resolve("tests");

/** The matcher that reads a RegExp anywhere in its expected value as a match for anything. */
const VACUOUS_MATCHER = "toMatchObject";

/**
 * Every test source file under `dir`.
 * @param {string} dir - Folder.
 * @returns {string[]} Absolute paths.
 */
function testFiles(dir) {
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name !== "node_modules") out.push(...testFiles(path));
		} else if (/\.test\.(vitest\.)?m?js$/.test(entry.name)) out.push(path);
	}
	return out;
}

/**
 * The name a call is made by: `x.name(...)` or `name(...)`.
 * @param {object} node - A CallExpression.
 * @returns {string|undefined} The name.
 */
const calleeName = (node) => (node.callee.type === "MemberExpression" ? node.callee.property?.name : node.callee.name);

/**
 * Whether a node is a RegExp: a literal, `new RegExp(...)` or `RegExp(...)`.
 * @param {object|null} node - An expression.
 * @returns {boolean} True for one.
 */
const isRegExp = (node) =>
	node != null &&
	((node.type === "Literal" && node.regex !== undefined) ||
		((node.type === "NewExpression" || node.type === "CallExpression") &&
			node.callee.type === "Identifier" &&
			node.callee.name === "RegExp"));

/**
 * The lines in `source` where a RegExp is `toMatchObject`'s expected value, or a property value or array element in it
 * outside an asymmetric matcher (`expect.objectContaining(…)` and the like, which compare it correctly).
 * @param {string} source - Module source.
 * @returns {number[]} One-based line numbers.
 */
function regexSubsetValues(source) {
	const lines = [];
	const inspect = (node) => {
		if (!node) return;
		if (node.type === "ObjectExpression") {
			for (const property of node.properties) {
				if (property.type !== "Property") continue;
				if (isRegExp(property.value)) lines.push(property.value.loc.start.line);
				else inspect(property.value);
			}
		} else if (node.type === "ArrayExpression") {
			for (const element of node.elements) {
				if (isRegExp(element)) lines.push(element.loc.start.line);
				else inspect(element);
			}
		}
	};
	const walk = (node) => {
		if (!node || typeof node.type !== "string") return;
		if (node.type === "CallExpression") {
			const name = calleeName(node);
			if (name === VACUOUS_MATCHER) {
				for (const argument of node.arguments) {
					if (isRegExp(argument)) lines.push(argument.loc.start.line);
					else inspect(argument);
				}
			}
		}
		for (const key of Object.keys(node)) {
			if (key === "loc") continue;
			const value = node[key];
			if (Array.isArray(value)) value.forEach(walk);
			else if (value && typeof value.type === "string") walk(value);
		}
	};
	walk(parse(source, { ecmaVersion: "latest", sourceType: "module", locations: true, allowHashBang: true }));
	return [...new Set(lines)];
}

describe("subset matchers take no RegExp property values", () => {
	it("the scan finds the forms that check nothing, and leaves the safe ones", () => {
		const source = [
			"expect(a).toMatchObject({ message: /x/ });",
			"await expect(p).rejects.toMatchObject({",
			"\tcode: 'E',",
			"\tmessage: new RegExp('y')",
			"});",
			"expect(a).toMatchObject({ list: [/w/] });",
			"expect(a).toMatchObject([/v/]);",
			"expect(a).toMatchObject({ name: RegExp('u') });",
			"expect(a).toMatchObject(/t/);",
			"expect(a).toMatchObject({ nested: { deep: /s/ } });",
			"expect(a).toMatchObject({ message: expect.stringMatching(/ok/) });",
			"expect(a).toMatchObject({ inner: expect.objectContaining({ id: /ok/ }) });",
			"expect(a).toMatchObject({ list: expect.arrayContaining([/ok/]) });",
			"expect(fn).toHaveBeenCalledWith(expect.objectContaining({ id: /ok/ }));",
			"expect(a).toEqual({ pattern: /ok/ });",
			"expect(a.message).toMatch(/ok/);"
		].join("\n");
		expect(regexSubsetValues(source)).toEqual([1, 4, 6, 7, 8, 9, 10]);
	});

	it("no test file has one", () => {
		const found = [];
		for (const file of testFiles(ROOT)) {
			for (const line of regexSubsetValues(readFileSync(file, "utf8"))) found.push(`${relative(ROOT, file)}:${line}`);
		}
		expect(found).toEqual([]);
	});
});
