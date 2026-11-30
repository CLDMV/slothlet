/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runner/subset-matcher-regex.test.vitest.mjs
 *	@Date: 2026-11-30T05:53:26-08:00 (1796046806)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T06:01:09-08:00 (1796047269)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview No test passes a RegExp as a property value to a subset matcher.
 * @description
 * Vitest's `toMatchObject` (5.1.1, 5.1.2) treats a RegExp property value as matching anything, so
 * `expect(error).toMatchObject({ message: /x/ })` checks nothing. A pattern goes in `expect.stringMatching(/x/)` or a
 * separate `.toMatch(/x/)`. This scans every test file and fails on a RegExp written as a property value (or array
 * element) inside `toMatchObject`, `toHaveBeenCalledWith`, `expect.objectContaining` or `expect.arrayContaining`.
 * @module tests/vitests/suites/runner/subset-matcher-regex
 */

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "acorn";

const ROOT = resolve("tests");

/** The matchers whose object arguments are checked as a subset. */
const SUBSET_MATCHERS = new Set(["toMatchObject", "toHaveBeenCalledWith", "toHaveBeenLastCalledWith", "toHaveBeenNthCalledWith"]);
const CONTAINERS = new Set(["objectContaining", "arrayContaining"]);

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
 * Whether a node is a RegExp: a literal or `new RegExp(...)`.
 * @param {object|null} node - An expression.
 * @returns {boolean} True for one.
 */
const isRegExp = (node) =>
	node != null &&
	((node.type === "Literal" && node.regex !== undefined) || (node.type === "NewExpression" && node.callee.name === "RegExp"));

/**
 * The lines in `source` where a RegExp is a property value or array element of a subset matcher's argument.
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
		} else if (node.type === "CallExpression" && CONTAINERS.has(calleeName(node))) {
			for (const argument of node.arguments) inspect(argument);
		}
	};
	const walk = (node) => {
		if (!node || typeof node.type !== "string") return;
		if (node.type === "CallExpression") {
			const name = calleeName(node);
			// A pattern inside `expect.stringMatching(...)` is the safe form.
			if (name === "stringMatching") return;
			if (SUBSET_MATCHERS.has(name) || CONTAINERS.has(name)) for (const argument of node.arguments) inspect(argument);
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
			"expect(fn).toHaveBeenCalledWith(expect.objectContaining({ id: /z/ }));",
			"expect(a).toMatchObject({ list: [/w/] });",
			"expect(a).toMatchObject({ message: expect.stringMatching(/ok/) });",
			"expect(a.message).toMatch(/ok/);"
		].join("\n");
		expect(regexSubsetValues(source)).toEqual([1, 4, 6, 7]);
	});

	it("no test file has one", () => {
		const found = [];
		for (const file of testFiles(ROOT)) {
			for (const line of regexSubsetValues(readFileSync(file, "utf8"))) found.push(`${relative(ROOT, file)}:${line}`);
		}
		expect(found).toEqual([]);
	});
});
