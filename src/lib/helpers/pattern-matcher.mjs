/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/pattern-matcher.mjs
 *	@Date: 2026-04-14T07:17:33-07:00 (1776176253)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:31-08:00 (1798825351)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared glob pattern compilation for API path matching.
 * Used by HookManager, PermissionManager, and any component that needs
 * glob-to-regex compilation for dot-separated API paths.
 *
 * @module @cldmv/slothlet/helpers/pattern-matcher
 * @internal
 * @package
 *
 * @description
 * Compiles glob patterns (*, **, ?, {a,b}, !negation, !(a|b) scoped exclusion) into matcher
 * functions that test against dot-separated API paths.
 *
 * @example
 * import { compilePattern, expandBraces } from "#helpers/pattern-matcher";
 * const matcher = compilePattern("payments.**");
 * matcher("payments.charge");         // true
 * matcher("payments.stripe.webhook"); // true
 * matcher("admin.manage");            // false
 */

import { SlothletError } from "#errors";
import {
	appendList,
	ArrayMethods,
	Map,
	MapMethods,
	Number,
	copyList,
	filterList,
	listPush,
	mapList,
	RegExp,
	RegExpMethods,
	SetMethods,
	regExpReplace,
	splitText,
	StringMethods
} from "#helpers/intrinsics";
import { UNSAFE_PATH_SEGMENTS } from "#helpers/segments";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * Compile a glob pattern into a matcher function.
 * Supports: * (any chars except .), ** (any number of segments, none included, when it is a whole segment: `payments.**`
 * matches `payments` itself, `**.charge` matches `charge`, `a.**.b` matches `a.b`; any chars including . inside a segment),
 * ? (single char),
 * {a,b} brace expansion, !pattern whole-pattern negation, and !(a|b) scoped exclusion —
 * a per-segment complement matching any single segment except the listed literal alternatives
 * (e.g. `admin.!(initialize)` matches `admin.start` but not `admin.initialize`).
 *
 * @param {string} pattern - Glob pattern
 * @param {object} [options={}] - Options
 * @param {Function} [options.onMaxDepth] - Called when brace expansion exceeds max depth.
 *   Should throw an error. If not provided, a SlothletError("BRACE_EXPANSION_MAX_DEPTH") is thrown.
 * @returns {function} Matcher function that takes a path and returns boolean
 * @example
 * const matcher = compilePattern("payments.**");
 * matcher("payments.charge"); // true
 * matcher("admin.users");     // false
 *
 * @example
 * compilePattern("payments.**")("payments"); // true
 */
export function compilePattern(pattern, options = {}) {
	// Handle whole-pattern negation (leading "!"), but NOT the scoped "!(...)" exclusion extglob,
	// which is a per-segment operator handled below.
	const isNegation = StringMethods.startsWith(pattern, "!") && !StringMethods.startsWith(pattern, "!(");
	if (isNegation) {
		pattern = StringMethods.slice(pattern, 1);
		const matcher = compilePattern(pattern, options);
		return (path) => !matcher(path);
	}

	// Expand brace patterns {a,b,c}
	const expanded = expandBraces(pattern, 0, 10, options);
	if (expanded.length > 1) {
		// Multiple patterns - match if ANY match
		const matchers = mapList(expanded, (p) => compilePattern(p, options));
		return (path) => ArrayMethods.some(matchers, (m) => m(path));
	}

	// Single pattern - convert to regex
	pattern = expanded[0];

	const atoms = parsePatternAtoms(pattern);
	const regex = new RegExp(
		`^${ArrayMethods.join(
			mapList(atoms.atoms, (atom) => atomSource(atom, "(?:\\.|$)")),
			""
		)}$`
	);

	return (path) => RegExpMethods.exec(regex, path) !== null;
}

/**
 * One piece of a parsed pattern's row.
 *
 * - `src`: the piece's own regex, when it is not an exclusion group.
 * - `group`: the exclusion's escaped literal alternatives (`!(a|b)`); `end` closes its guard.
 * - `open`: the piece can take the dot that follows the path in a reach ask.
 * - `dot`: the piece is a path's dot, or a whole-segment `**` whose own form carries it.
 * - `rest`: only a `**` piece has it: the regex a longer path needs from here on.
 *
 * @typedef {{src?: string, group?: string[], open?: boolean, dot?: boolean, rest?: string}} PatternAtom
 * @private
 */

/**
 * Parse one brace alternative of a pattern into its row of pieces: a literal character, the dot between
 * segments, `*`, `?`, a whole-segment or in-segment `**`, and an exclusion group. Both joins — the matcher's
 * and the reach's — read this one row (see {@link compileReach}).
 *
 * Scoped exclusion extglob `!(a|b)`: match any single `.`-delimited segment that is NOT one of the listed
 * literal alternatives — a per-segment complement, unlike the whole-pattern `!`. The alternatives are treated
 * as literals (their regex specials are escaped); globs inside `!(...)` are not supported. `!()` (no
 * alternatives) excludes nothing.
 *
 * A `**` that is a whole segment stands for any number of segments, none included, and takes the `.` beside
 * it with it (#726). A run of them (`a.**.**`) says the same as one, so it is read as one.
 *
 * @param {string} pattern - One brace alternative, negation stripped.
 * @returns {{atoms: PatternAtom[], dotted: boolean, globstarEnd: boolean}} The row; whether an exclusion
 *   holds a dot; whether the pattern's last segment ends in `**`.
 * @private
 */
function parsePatternAtoms(pattern) {
	const groups = [];
	let dotted = false;
	const substituted = regExpReplace(/!\(([^()]*)\)/g, pattern, (_match, body) => {
		const alts = mapList(
			filterList(splitText(body, "|"), (alt) => alt.length > 0),
			(alt) => regExpReplace(/[.+^$()|[\]\\*?{}]/g, alt, "\\$&")
		);
		if (ArrayMethods.some(alts, (alt) => StringMethods.includes(alt, "."))) dotted = true;
		listPush(groups, alts);
		return `__EXTGLOB_${groups.length - 1}__`;
	});

	const segments = [];
	for (let ofIndex = 0, ofList = splitText(substituted, "."); ofIndex < ofList.length; ofIndex++) {
		const segment = ofList[ofIndex];
		if (segment === "**" && segments[segments.length - 1] === "**") continue;
		listPush(segments, segment);
	}

	const atoms = [];
	for (let index = 0; index < segments.length; index++) {
		const segment = segments[index];
		const first = index === 0;
		const last = index === segments.length - 1;
		if (segment === "**") {
			if (first && last) listPush(atoms, { src: ".*", rest: ".*" });
			else if (first) listPush(atoms, { src: "(?:.*\\.)?", rest: ".*" });
			else if (last) listPush(atoms, { src: "(?:\\..*)?", rest: "\\..*", dot: true });
			else listPush(atoms, { src: "\\.(?:.*\\.)?", rest: "\\..*", dot: true });
			continue;
		}
		// The `.` before this segment, unless a `**` before it already took it. An empty segment (a `{}` the
		// expansion collapsed) contributes the dot and nothing else.
		if (!first && segments[index - 1] !== "**") listPush(atoms, { src: "\\.", open: true, dot: true });
		const scanner = new RegExp("\\*\\*|\\*|\\?|__EXTGLOB_\\d+__|[\\s\\S]", "g");
		for (let hit = RegExpMethods.exec(scanner, segment); hit !== null; hit = RegExpMethods.exec(scanner, segment)) {
			const token = hit[0];
			if (token === "**") listPush(atoms, { src: ".*", rest: ".*" });
			else if (token === "*") listPush(atoms, { src: "[^.]*" });
			else if (token === "?") listPush(atoms, { src: ".", open: true });
			else if (token.length > 10) listPush(atoms, { group: groups[Number(StringMethods.slice(token, 10, -2))] });
			else listPush(atoms, { src: regExpReplace(/[+^$()|[\]\\]/g, token, "\\$&") });
		}
	}
	return { atoms, dotted, globstarEnd: StringMethods.endsWith(segments[segments.length - 1] ?? "", "**") };
}

/**
 * The regex of one parsed piece. `end` closes an exclusion group's guard: the path's dot or end for the
 * matcher, the dot alone for a reach ask — the end of the asked text is not the end of the path.
 * @param {PatternAtom} atom - The piece.
 * @param {string} end - The guard's tail.
 * @returns {string} The regex.
 * @private
 */
function atomSource(atom, end) {
	if (atom.src !== undefined) return atom.src;
	if (atom.group !== undefined && atom.group.length > 0) return `(?!(?:${ArrayMethods.join(atom.group, "|")})${end})[^.]+`;
	// `!()` (no alternatives) excludes nothing → any single segment matches.
	return "[^.]+";
}

/**
 * The compiled reach of a pattern, kept per pattern: one parse (see {@link parsePatternAtoms}), two answers.
 * @type {Map<string, {matches: function(string): boolean, beneath: function(string): boolean, covers: function(string): boolean}>}
 * @private
 */
const PATTERN_REACHES = new Map();

/**
 * Compile a pattern's reach: can the pattern match a path, something strictly beneath it, or everything
 * beneath it? Beside {@link compilePattern}, from the same parse — one place answers "can a rule reach this
 * path or anything beneath it" (#2379).
 *
 * - `matches(path)`: the matcher's own answer for the path.
 * - `beneath(path)`: can the pattern match something strictly beneath `path`? In doubt yes. The text asked is
 *   the path plus a dot, so the pattern must be able to take that dot and still have something left for the
 *   member beneath: after a dot or a `?` the asked text may stop (unless the piece is the row's last, or the
 *   next piece is a dot — only a path with an empty name would match), and everything from the first `**` on
 *   is free.
 * - `covers(path)`: does the pattern match everything beneath `path`? In doubt no: its last segment ends in
 *   `**`, no exclusion holds a dot, and what stands before the `**` plus its run matches the path's text.
 *
 * `{a,b}`: any alternative. `!pattern` whole: the negation matches what its pattern does not, so its reach is
 * the pattern's turned around — beneath what its pattern covers, covers what its pattern reaches beneath. An
 * unclosed `{` is the literal it is in the matcher; an alternative the expansion collapsed (`{}`) leaves an
 * empty segment, which contributes nothing.
 *
 * @param {string} pattern - Glob pattern.
 * @returns {{matches: function(string): boolean, beneath: function(string): boolean, covers: function(string): boolean}} The reach.
 * @example
 * compileReach("ns.deep").beneath("ns.deep");        // false — the pattern ends at the path
 * compileReach("ns.deep.x").beneath("ns.deep");      // true — a member beneath may be named `x`
 * compileReach("ns.deep?x").beneath("ns.deep");      // true — the `?` takes the dot after the path
 * compileReach("ns.**").covers("ns.deep");           // true
 */
export function compileReach(pattern) {
	let reach = MapMethods.get(PATTERN_REACHES, pattern);
	if (!reach) MapMethods.set(PATTERN_REACHES, pattern, (reach = compileReachOf(pattern)));
	return reach;
}

/**
 * Build one pattern's reach, uncached (see {@link compileReach}).
 * @param {string} pattern - Glob pattern.
 * @returns {{matches: function(string): boolean, beneath: function(string): boolean, covers: function(string): boolean}} The reach.
 * @private
 */
function compileReachOf(pattern) {
	// Whole-pattern negation, but not the scoped `!(...)` exclusion, which the parse handles per segment.
	if (StringMethods.startsWith(pattern, "!") && !StringMethods.startsWith(pattern, "!(")) {
		const inner = compileReachOf(StringMethods.slice(pattern, 1));
		return { matches: (path) => !inner.matches(path), beneath: (path) => !inner.covers(path), covers: (path) => !inner.beneath(path) };
	}
	const expanded = expandBraces(pattern);
	if (expanded.length > 1) {
		const list = mapList(expanded, (alternative) => compileReachOf(alternative));
		return {
			matches: (path) => ArrayMethods.some(list, (reach) => reach.matches(path)),
			beneath: (path) => ArrayMethods.some(list, (reach) => reach.beneath(path)),
			covers: (path) => ArrayMethods.some(list, (reach) => reach.covers(path))
		};
	}

	const { atoms, dotted, globstarEnd } = parsePatternAtoms(expanded[0]);
	const matcher = new RegExp(
		`^${ArrayMethods.join(
			mapList(atoms, (atom) => atomSource(atom, "(?:\\.|$)")),
			""
		)}$`
	);
	const matches = (path) => RegExpMethods.exec(matcher, path) !== null;

	// The reach: from the first `**` on anything goes, so only the pieces before it join, and the `**`'s own
	// run is what a longer path needs. Without a `**` the run is an always-failing look: the asked text can
	// only pass through a stop arm — after a piece that can take the dot, with a piece left that is not a dot
	// itself, the member beneath being what that piece names.
	const star = ArrayMethods.findIndex(atoms, (atom) => atom.rest !== undefined);
	let tail = star < 0 ? "(?!)" : atoms[star].rest;
	for (let index = (star < 0 ? atoms.length : star) - 1; index >= 0; index--) {
		const atom = atoms[index];
		const stop = atom.open === true && atoms[index + 1] !== undefined && atoms[index + 1].dot !== true;
		tail = `${atomSource(atom, "\\.")}${stop ? `(?:$|${tail})` : tail}`;
	}
	const reach = new RegExp(`^(?:$|${tail})$`);
	const into = (path) => (path === "" ? "" : `${path}.`);
	const beneath = (path) => RegExpMethods.exec(reach, into(path)) !== null;

	// covers: only a `**` that ends the pattern's last segment takes every path beneath; an exclusion holding
	// a dot leaves holes, so it never covers.
	const end = atoms[atoms.length - 1];
	const cover =
		end !== undefined && end.rest !== undefined && globstarEnd && !dotted
			? new RegExp(
					`^${ArrayMethods.join(
						mapList(copyList(atoms, 0, atoms.length - 1), (atom) => atomSource(atom, "(?:\\.|$)")),
						""
					)}${end.rest}$`
				)
			: null;
	const covers = (path) => cover !== null && RegExpMethods.exec(cover, into(path)) !== null;

	return { matches, beneath, covers };
}

/**
 * The first segment of a path pattern that no api path can hold (`__proto__`, `constructor`, `prototype`), if any.
 * Braces are expanded and a leading whole-pattern `!` is read past, so `{a,constructor}.x` and `!*.prototype` are
 * found; globs (`*`, `**`, `?`) and the exclusion form `!(a|b)` never name one. `toString`, `valueOf` and the like are
 * ordinary api names and pass.
 * @param {string} pattern - Glob path pattern.
 * @returns {{ segment: string, index: number }|null} The offending segment and its index, or null when the pattern names none.
 * @example
 * unsafeSegmentOf("db.constructor"); // { segment: "constructor", index: 1 }
 * unsafeSegmentOf("db.toString"); // null
 * @package
 */
export function unsafeSegmentOf(pattern) {
	if (typeof pattern !== "string") return null;
	const body =
		StringMethods.startsWith(pattern, "!") && !StringMethods.startsWith(pattern, "!(") ? StringMethods.slice(pattern, 1) : pattern;
	for (let ofIndex = 0, ofList = expandBraces(body); ofIndex < ofList.length; ofIndex++) {
		for (let segIndex = 0, segList = splitText(ofList[ofIndex], "."); segIndex < segList.length; segIndex++) {
			if (SetMethods.has(UNSAFE_PATH_SEGMENTS, segList[segIndex])) return { segment: segList[segIndex], index: segIndex };
		}
	}
	return null;
}

/**
 * Expand brace patterns {a,b,c} into multiple patterns.
 * Supports nested braces with configurable depth limit.
 *
 * @param {string} pattern - Pattern with braces to expand
 * @param {number} [depth=0] - Current recursion depth
 * @param {number} [maxDepth=10] - Maximum nesting depth
 * @param {object} [options={}] - Options
 * @param {Function} [options.onMaxDepth] - Called when max depth exceeded. Should throw.
 * @returns {string[]} Array of expanded patterns
 * @example
 * expandBraces("{a,b}.path"); // ["a.path", "b.path"]
 */
export function expandBraces(pattern, depth = 0, maxDepth = 10, options = {}) {
	// Check depth limit (>=depth allows 0-9, i.e. 10 levels)
	if (depth >= maxDepth) {
		if (options.onMaxDepth) {
			options.onMaxDepth(maxDepth);
		}
		// Fallback throw: only reached when onMaxDepth is not supplied.
		throw new SlothletError("BRACE_EXPANSION_MAX_DEPTH", { depth: maxDepth });
	}

	// Find first brace group
	const braceStart = StringMethods.indexOf(pattern, "{");
	if (braceStart === -1) {
		return [pattern]; // No braces to expand
	}

	// Find matching closing brace
	let braceEnd = -1;
	let depthCount = 1;
	for (let i = braceStart + 1; i < pattern.length; i++) {
		if (pattern[i] === "{") depthCount++;
		if (pattern[i] === "}") {
			depthCount--;
			if (depthCount === 0) {
				braceEnd = i;
				break;
			}
		}
	}

	if (braceEnd === -1) {
		return [pattern]; // Unmatched brace - treat as literal
	}

	// Extract parts
	const prefix = StringMethods.slice(pattern, 0, braceStart);
	const braceContent = StringMethods.slice(pattern, braceStart + 1, braceEnd);
	const suffix = StringMethods.slice(pattern, braceEnd + 1);

	// Split on commas (but not nested ones)
	const alternatives = splitBraceAlternatives(braceContent);

	// Generate expanded patterns
	const expanded = [];
	for (let ofIndex = 0, ofList = alternatives; ofIndex < ofList.length; ofIndex++) {
		const alt = ofList[ofIndex];
		const combined = prefix + alt + suffix;
		// Recursively expand nested braces
		const recursiveExpanded = expandBraces(combined, depth + 1, maxDepth, options);
		appendList(expanded, recursiveExpanded);
	}

	return expanded;
}

/**
 * Split brace alternatives on commas, respecting nested braces.
 *
 * @param {string} content - Content inside braces
 * @returns {string[]} Array of alternatives
 * @example
 * splitBraceAlternatives("a,b,c"); // ["a", "b", "c"]
 */
export function splitBraceAlternatives(content) {
	const alternatives = [];
	let current = "";
	let depth = 0;

	for (let i = 0; i < content.length; i++) {
		const char = content[i];

		if (char === "{") {
			depth++;
			current += char;
		} else if (char === "}") {
			depth--;
			current += char;
		} else if (char === "," && depth === 0) {
			listPush(alternatives, current);
			current = "";
		} else {
			current += char;
		}
	}

	if (current) {
		listPush(alternatives, current);
	}

	return alternatives;
}
