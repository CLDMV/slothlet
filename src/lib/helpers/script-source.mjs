/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/script-source.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T16:10:33-08:00 (1798243833)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What frame placement reads from a script's source: line starts, where async functions start, and where
 * each function's text sits and is declared. Internal: not reachable from any export of the package.
 * @module @cldmv/slothlet/helpers/script-source
 * @internal
 */

import {
	listPush,
	Map,
	MapMethods,
	Math,
	RegExp,
	RegExpMethods,
	regExpReplace,
	Set,
	SetMethods,
	setToArray,
	setValues,
	splitText,
	matchAllOf,
	StringMethods
} from "#helpers/intrinsics";

/**
 * The most places one function's text is looked for.
 * @type {number}
 * @private
 */
const PLACES = 64;

/**
 * A text with its line starts.
 * @param {string} text - The text.
 * @returns {{text: string, starts: number[], names: null}} The source.
 * @internal
 */
export function asSource(text) {
	const starts = [0];
	for (let i = StringMethods.indexOf(text, "\n"); i !== -1; i = StringMethods.indexOf(text, "\n", i + 1)) listPush(starts, i + 1);
	return { text, starts, names: null };
}

/**
 * An identifier as a pattern piece.
 * @type {string}
 * @private
 */
const IDENTIFIER = "[A-Za-z_$][\\w$]*";

/**
 * The names each export of a source is declared under in it, besides its own: the local a list names
 * (`export { t as a }`, a minifier's `export{t as a}`), the identifier `export default` or `module.exports =` is
 * given, the one `exports.a =` is assigned, and the ones a `module.exports = { a: t }` literal lists. Read from the
 * text by pattern, once per source; it only ever helps pick between places that hold the same function text.
 * @param {{text: string, names: Map<string, Set<string>>|null}} source - The source.
 * @returns {Map<string, Set<string>>} Export name to local names.
 * @private
 */
export function exportLocals(source) {
	if (source.names) return source.names;
	const names = new Map();
	const add = (exported, local) => {
		if (!exported || !local) return;
		let held = MapMethods.get(names, exported);
		if (!held) MapMethods.set(names, exported, (held = new Set()));
		SetMethods.add(held, local);
	};
	const { text } = source;
	const entry = new RegExp(`^\\s*(${IDENTIFIER})(?:\\s+as\\s+(${IDENTIFIER}|"[^"]*"|'[^']*'))?\\s*$`);
	for (let ofIndex = 0, ofList = matchAllOf(text, /export\s*\{([^}]*)\}/g); ofIndex < ofList.length; ofIndex++) {
		const list = ofList[ofIndex];
		for (let ofIndex = 0, ofList = splitText(list[1], ","); ofIndex < ofList.length; ofIndex++) {
			const part = ofList[ofIndex];
			const named = RegExpMethods.exec(entry, part);
			if (named) add(regExpReplace(/^["']|["']$/g, named[2] ?? named[1], ""), named[1]);
		}
	}
	for (
		let ofIndex = 0, ofList = matchAllOf(text, new RegExp(`export\\s+default\\s+(${IDENTIFIER})\\s*(?:;|$)`, "gm"));
		ofIndex < ofList.length;
		ofIndex++
	) {
		const given = ofList[ofIndex];
		add("default", given[1]);
	}
	for (
		let ofIndex = 0, ofList = matchAllOf(text, new RegExp(`module\\.exports\\s*=\\s*(${IDENTIFIER})\\s*(?:;|$)`, "gm"));
		ofIndex < ofList.length;
		ofIndex++
	) {
		const given = ofList[ofIndex];
		add("default", given[1]);
	}
	for (
		let ofIndex = 0,
			ofList = matchAllOf(text, new RegExp(`(?:module\\.)?exports\\.(${IDENTIFIER})\\s*=\\s*(${IDENTIFIER})\\s*(?:;|$)`, "gm"));
		ofIndex < ofList.length;
		ofIndex++
	) {
		const given = ofList[ofIndex];
		add(given[1], given[2]);
	}
	const pair = new RegExp(`^\\s*(${IDENTIFIER})(?:\\s*:\\s*(${IDENTIFIER}))?\\s*$`);
	for (let ofIndex = 0, ofList = matchAllOf(text, /module\.exports\s*=\s*\{([^{}]*)\}/g); ofIndex < ofList.length; ofIndex++) {
		const literal = ofList[ofIndex];
		for (let ofIndex = 0, ofList = splitText(literal[1], ","); ofIndex < ofList.length; ofIndex++) {
			const part = ofList[ofIndex];
			const named = RegExpMethods.exec(pair, part);
			if (named) add(named[1], named[2] ?? named[1]);
		}
	}
	source.names = names;
	return names;
}

/**
 * What precedes a function in a source, as far as its declaration reads: less any parentheses it is wrapped in.
 * @param {string} text - The source's text.
 * @param {number} at - Where the function's text starts.
 * @returns {string} The text before it, its end.
 * @private
 */
function textBefore(text, at) {
	return StringMethods.slice(regExpReplace(/[\s(]+$/, StringMethods.slice(text, Math.max(0, at - 160), at), ""), -96);
}

/**
 * Whether a place a source holds a function's text is where one of some names is declared: assigned or given as a
 * property (`export const a =`, `exports.a =`, `a:`), named by the text itself (`function a(`, `class a`, a method
 * `a(`), or, for a default export, what `export default` or `module.exports =` is given.
 * @param {string} before - What precedes the place (see {@link placesIn}).
 * @param {string} own - The function's text.
 * @param {Set<string>} names - The names it may be declared under.
 * @returns {boolean} True when it is.
 * @internal
 */
export function declaredBy(before, own, names) {
	for (const name of setValues(names)) {
		if (name === "default" && RegExpMethods.exec(/(?:export\s+default|module\.exports\s*=)$/, before) !== null) return true;
		// The name is matched as text: every character a pattern reads otherwise is escaped.
		const escaped = regExpReplace(/[\\^$.*+?()[\]{}|]/g, name, "\\$&");
		if (RegExpMethods.exec(new RegExp(`(?:^|[^\\w$])${escaped}\\s*[=:]$`), before) !== null) return true;
		if (RegExpMethods.exec(new RegExp(`^(?:async\\s+)?function\\s*\\*?\\s*${escaped}(?![\\w$])`), own) !== null) return true;
		if (RegExpMethods.exec(new RegExp(`^class\\s+${escaped}(?![\\w$])`), own) !== null) return true;
		if (RegExpMethods.exec(new RegExp(`^(?:static\\s+)?(?:async\\s+)?(?:get\\s+|set\\s+)?\\*?\\s*${escaped}\\s*\\(`), own) !== null)
			return true;
	}
	return false;
}

/**
 * The offset a line starts at.
 * @param {object} source - The source.
 * @param {number} line - The line, from 1.
 * @returns {number|undefined} The offset, or undefined past the last line.
 * @internal
 */
export function lineStart(source, line) {
	return source.starts[line - 1];
}

/**
 * The length of a source's text.
 * @param {object} source - The source.
 * @returns {number} The length.
 * @internal
 */
export function sourceLength(source) {
	return source.text.length;
}

/**
 * Whether an async function's text starts at an offset.
 * @param {object} source - The source.
 * @param {number} offset - The offset.
 * @returns {boolean} True when it does.
 * @internal
 */
export function asyncAt(source, offset) {
	return RegExpMethods.exec(/^async[\s(*]/, StringMethods.slice(source.text, offset, offset + 15)) !== null;
}

/**
 * The names a source declares an export under: the export's own and the locals a list or assignment gives it.
 * @param {object} source - The source.
 * @param {string} exported - The export's name.
 * @returns {Set<string>} The names.
 * @internal
 */
export function declaredNames(source, exported) {
	const names = new Set();
	SetMethods.add(names, exported);
	const locals = setToArray(MapMethods.get(exportLocals(source), exported) ?? new Set());
	for (let index = 0; index < locals.length; index++) SetMethods.add(names, locals[index]);
	return names;
}

/**
 * The places a source holds a function's text, each with what precedes it.
 * @param {object} source - The source.
 * @param {string} own - The function's text.
 * @returns {ReadonlyArray<{at: number, before: string}>} The places, first first.
 * @internal
 */
export function placesIn(source, own) {
	const places = [];
	for (
		let at = StringMethods.indexOf(source.text, own);
		at !== -1 && places.length < PLACES;
		at = StringMethods.indexOf(source.text, own, at + 1)
	)
		listPush(places, { at, before: textBefore(source.text, at) });
	return places;
}
