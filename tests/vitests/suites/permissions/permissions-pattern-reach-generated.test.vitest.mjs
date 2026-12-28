/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-pattern-reach-generated.test.vitest.mjs
 *	@Date: 2026-12-27T23:38:19-08:00 (1798443499)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T23:43:52-08:00 (1798443832)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect } from "vitest";
import { compilePattern, compileReach, expandBraces } from "#helpers/pattern-matcher";

/**
 * Whether every segment of a dot-separated pattern or path is whole: no leading, trailing or doubled dot.
 * @param {string} text - The pattern or path.
 * @returns {boolean} Whether it is whole.
 */
const whole = (text) => text.split(".").every((segment) => segment !== "");

/**
 * Every string up to `length` characters over an alphabet, shortest first.
 * @param {string[]} alphabet - The characters to draw from.
 * @param {number} length - The longest string to build.
 * @returns {string[]} The strings.
 */
const words = (alphabet, length) => {
	let rows = [""];
	const out = [];
	for (let at = 0; at < length; at++) {
		rows = rows.flatMap((row) => alphabet.map((character) => row + character));
		out.push(...rows);
	}
	return out;
};

const TOKENS = ["a", "b", ".", "*", "**", "?", "!(a)", "{a,b}"];
// Paths of up to three characters, and for each the continuations of up to four more: what sits strictly beneath.
const PATHS = words(["a", "b", "."], 3).filter(whole);
const TAILS = words(["a", "b", "c", "."], 4).filter(whole);
const BELOW = PATHS.map((path) => TAILS.map((tail) => `${path}.${tail}`));

// Every pattern of up to four elements over the grammar's tokens, whole-pattern negations over the ones that are
// not one already, brace-wrapped negations over every seventh, and the shapes the design table names by hand.
let PATTERNS = [
	...new Set(
		words(
			TOKENS.map((_, at) => String.fromCharCode(65 + at)),
			4
		).map((word) => [...word].map((character) => TOKENS[character.charCodeAt(0) - 65]).join(""))
	)
].filter(whole);
PATTERNS.push(...PATTERNS.filter((pattern) => !pattern.startsWith("!")).map((pattern) => `!${pattern}`));
PATTERNS.push(...PATTERNS.filter((_, at) => at % 7 === 0).map((pattern) => `{!${pattern.replaceAll(/[{},]/g, "")},zz}`));
PATTERNS.push(
	"!(a.b)",
	"a.!(a.b)",
	"a.!(a.b).b",
	"!(a.b).**",
	"a.!(a.).b",
	"a.!(a|b)",
	"a.!(b|).**",
	"a.!()",
	"a\\.b",
	"a[b].a",
	"a.{b",
	"a}.b",
	"a.{b,}",
	"a.{b,{a,c}?}",
	"!!a.b",
	"a.b.",
	"a..b",
	"**.",
	"a.**.",
	"**.**"
);

/**
 * Whether a pattern's needless "may" is one of the forms the design names: a pattern negated whole or wrapped in a
 * brace negation errs toward may by construction, an exclusion whose alternatives hold a dot asks its guard across
 * segments, and an unclosed `{` is the literal it is — each may over-answer without ever answering no.
 * @param {string} pattern - The pattern.
 * @returns {boolean} Whether a needless may of its kind is accepted.
 */
const needlessAllowed = (pattern) =>
	(pattern.startsWith("!") && !pattern.startsWith("!(")) ||
	pattern.startsWith("{!") ||
	/!\([^()]*\./.test(pattern) ||
	// A pattern whose last segment is empty (`a.b.`): the member beneath may be the one an empty name brings, so the
	// text may stop after the last literal dot.
	pattern.endsWith(".") ||
	expandBraces(pattern).some((alternative) => /\{(?![^{}]*\})/.test(alternative));

describe("a pattern's reach answers from the same parse as its matcher (#2379)", () => {
	it("the matcher's answers are the reach's own for every pattern and path", () => {
		const differs = [];
		for (const pattern of PATTERNS) {
			const matcher = compilePattern(pattern);
			const reach = compileReach(pattern);
			for (const path of PATHS) {
				if (matcher(path) !== reach.matches(path)) differs.push(`${pattern} @ ${path}`);
				if (differs.length >= 5) break;
			}
			if (differs.length >= 5) break;
		}
		expect(differs).toEqual([]);
	});

	it("the reach never answers no where the matcher matches something beneath", () => {
		const falseNo = [];
		for (let at = 0; at < PATTERNS.length; at++) {
			const matcher = compilePattern(PATTERNS[at]);
			const reach = compileReach(PATTERNS[at]);
			for (let path = 0; path < PATHS.length; path++) {
				if (BELOW[path].some(matcher) && !reach.beneath(PATHS[path])) falseNo.push(`${PATTERNS[at]} @ ${PATHS[path]}`);
				if (falseNo.length >= 5) break;
			}
			if (falseNo.length >= 5) break;
		}
		expect(falseNo).toEqual([]);
	});

	it("the reach's covers never answers yes where a continuation is missed", () => {
		const overcover = [];
		for (let at = 0; at < PATTERNS.length; at++) {
			const matcher = compilePattern(PATTERNS[at]);
			const reach = compileReach(PATTERNS[at]);
			for (let path = 0; path < PATHS.length; path++) {
				if (reach.covers(PATHS[path]) && !BELOW[path].every(matcher)) overcover.push(`${PATTERNS[at]} @ ${PATHS[path]}`);
				if (overcover.length >= 5) break;
			}
			if (overcover.length >= 5) break;
		}
		expect(overcover).toEqual([]);
	});

	it("a needless may comes only from the forms the design names", () => {
		const needless = [];
		for (let at = 0; at < PATTERNS.length; at++) {
			const matcher = compilePattern(PATTERNS[at]);
			const reach = compileReach(PATTERNS[at]);
			for (let path = 0; path < PATHS.length; path++) {
				if (!BELOW[path].some(matcher) && reach.beneath(PATHS[path]) && !needlessAllowed(PATTERNS[at]))
					needless.push(`${PATTERNS[at]} @ ${PATHS[path]}`);
				if (needless.length >= 5) break;
			}
			if (needless.length >= 5) break;
		}
		expect(needless).toEqual([]);
	});

	it("the elements answer as the design's table reads them", () => {
		// [pattern, path, beneath, covers] — `beneath` is the strictly-beneath answer, `covers` the everything-beneath
		// one; null leaves the answer unasked. P is `ns.deep` where the table names one.
		const rows = [
			["ns.deep", "ns.deep", false, null],
			["ns.deeper", "ns.deep", false, null],
			["ns.deep.x", "ns.deep", true, null],
			["ns.d*", "ns.deep", false, null],
			["ns.d*.x", "ns.deep", true, null],
			["ns.deep.*", "ns.deep", true, null],
			["ns.deep.x*", "ns.deep", true, null],
			["ns?deep.x", "ns", true, null],
			["ns.deep?x", "ns.deep", true, null],
			["ns.deep?", "ns.deep", false, null],
			["ns.deep?.x", "ns.deep", false, null],
			["ns.deep.?", "ns.deep", true, null],
			["ns.**", "ns.deep", true, true],
			["ns.**.x", "ns.deep", true, null],
			["ns.deep.**", "ns.deep", true, null],
			["ns.x**", "ns.deep", false, null],
			["ns.deep**", "ns.deep", true, null],
			["ns.dee**r", "ns.deep", true, null],
			["ns.deeper**", "ns.deep", false, null],
			["ns.deeper**.x", "ns.deep", false, null],
			["ns.deep.x**", "ns.deep", true, null],
			["ns.!(deep)", "ns.deep", false, null],
			["ns.!(zz)", "ns.deep", false, null],
			["ns.!(zz).x", "ns.deep", true, null],
			["ns.!(zz)?x", "ns.deep", true, null],
			["ns.!(deep)?x", "ns.deep", false, null],
			["ns.deep.!(a)", "ns.deep", true, null],
			["!(ns).deep.x", "ns", false, null],
			["a.!(a.b)", "a", true, null],
			["ns.{deep,zz}?x", "ns.deep", true, null],
			["!ns.**", "ns.deep", false, null],
			["!{slothlet,ns}.**", "ns.deep", false, null],
			["!ns.deep", "ns.deep", true, null],
			["!ns.other", "ns.deep", true, null],
			["{!ns.leaf,zz}", "ns.deep", true, null],
			["**", "a.b", true, true],
			["a.**", "a", true, true],
			["ns.d**", "ns.deep", true, true],
			// `**.` — a dot after the star-star: the last segment does not end in `**`, so nothing is covered (B3).
			["a.**.", "a", true, false],
			["**.", "a.b", true, false],
			["a.**.b", "a", true, false],
			// An unclosed `{` is the literal it is: the reach reads it, not a may for every path (B4).
			["a.{b", "a", true, null],
			["a.{b", "zzz", false, null],
			// `{}` expands to nothing: the empty segment contributes the dot and nothing else, so the answer is no (B5).
			["a.{}", "a", false, null],
			["ns.{}", "ns", false, null]
		];
		for (const [pattern, path, beneath, covers] of rows) {
			const reach = compileReach(pattern);
			expect(reach.beneath(path), `${pattern} beneath ${path}`).toBe(beneath);
			if (covers !== null) expect(reach.covers(path), `${pattern} covers ${path}`).toBe(covers);
		}
	});
});
