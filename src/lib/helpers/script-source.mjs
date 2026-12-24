/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/script-source.mjs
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
 * @fileoverview What frame placement reads from a script's source: line starts, where async functions start, and where
 * each function's text sits and is declared. A source is asked through these whether its text is at hand or only the
 * table made from it (see {@link makeScriptTable}), so both answer alike. Internal: not reachable from any export of the
 * package.
 * @module @cldmv/slothlet/helpers/script-source
 * @internal
 */

import {
	ArrayBuffers,
	copyList,
	mapEntries,
	functionSource,
	JSON,
	listPush,
	Map,
	MapMethods,
	Math,
	Objects,
	Reflect,
	RegExp,
	RegExpMethods,
	regExpReplace,
	Set,
	SetMethods,
	setToArray,
	setValues,
	splitText,
	matchAllOf,
	StringMethods,
	Uint32Array,
	WeakSet,
	WeakSetMethods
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
 * @returns {{text: string, starts: number[], names: null, table: null}} The source.
 * @internal
 */
export function asSource(text) {
	const starts = [0];
	for (let i = StringMethods.indexOf(text, "\n"); i !== -1; i = StringMethods.indexOf(text, "\n", i + 1)) listPush(starts, i + 1);
	return { text, starts, names: null, table: null };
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
	return source.table !== null ? source.table.start(line) : source.starts[line - 1];
}

/**
 * The length of a source's text.
 * @param {object} source - The source.
 * @returns {number} The length.
 * @internal
 */
export function sourceLength(source) {
	return source.table !== null ? source.table.length : source.text.length;
}

/**
 * Whether an async function's text starts at an offset.
 * @param {object} source - The source.
 * @param {number} offset - The offset.
 * @returns {boolean} True when it does.
 * @internal
 */
export function asyncAt(source, offset) {
	if (source.table !== null) return source.table.asyncAt(offset);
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
	const locals =
		source.table !== null ? source.table.locals(exported) : setToArray(MapMethods.get(exportLocals(source), exported) ?? new Set());
	for (let index = 0; index < locals.length; index++) SetMethods.add(names, locals[index]);
	return names;
}

/**
 * The places a source holds a function's text, each with what precedes it. A table answers for the functions the
 * version's exports held; for any other it has none, as a text that does not hold the function has none.
 * @param {object} source - The source.
 * @param {string} own - The function's text.
 * @returns {ReadonlyArray<{at: number, before: string}>} The places, first first.
 * @internal
 */
export function placesIn(source, own) {
	if (source.table !== null) return source.table.places(own);
	const places = [];
	for (
		let at = StringMethods.indexOf(source.text, own);
		at !== -1 && places.length < PLACES;
		at = StringMethods.indexOf(source.text, own, at + 1)
	)
		listPush(places, { at, before: textBefore(source.text, at) });
	return places;
}

/**
 * Whether a source can define a `runInAsyncScope` or a `bind` of its own: such a member of an `AsyncResource` subclass
 * is told by looking for its text in the script (see frame placement's scope overrides), which a table cannot do, so a
 * version that may hold one keeps its text. Loose on purpose: any mention counts except a `.bind(` call.
 * @param {string} text - The source.
 * @returns {boolean} True when it may.
 * @internal
 */
export function mayOverrideScope(text) {
	return RegExpMethods.exec(/runInAsyncScope|(?<!\.)\bbind\b|\bbind\b(?!\s*\()/, text) !== null;
}

/**
 * The texts of the functions a module's exports hold: the export itself and every function reached through the own
 * properties and prototypes of what it exports. Properties are read by descriptor, so no getter runs.
 * @param {*} exports - The exports.
 * @param {(value: object) => boolean} isProxy - Whether a value is a Proxy, which is not looked into.
 * @returns {Array<string>} The texts, each once, in the order the members are listed.
 * @private
 */
function functionTexts(exports, isProxy) {
	const texts = new Set();
	const seen = new WeakSet();
	const queue = [exports];
	for (let next = 0; next < queue.length && next < 100000; next++) {
		const value = queue[next];
		if (value === null || (typeof value !== "object" && typeof value !== "function")) continue;
		if (WeakSetMethods.has(seen, value) || isProxy(value)) continue;
		WeakSetMethods.add(seen, value);
		try {
			if (typeof value === "function") {
				const own = functionSource(value);
				if (!StringMethods.endsWith(own, "{ [native code] }")) SetMethods.add(texts, own);
			}
			// A typed array's elements hold no function, and there may be millions.
			if (ArrayBuffers.isView(value)) continue;
			const keys = Reflect.ownKeys(value);
			for (let index = 0; index < keys.length; index++) {
				const own = Objects.getOwnPropertyDescriptor(value, keys[index]);
				if (own === undefined) continue;
				if ("value" in own) listPush(queue, own.value);
				else listPush(queue, own.get, own.set);
			}
			const proto = Reflect.getPrototypeOf(value);
			if (proto !== null && Reflect.getPrototypeOf(proto) !== null && proto !== Reflect.getPrototypeOf(functionTexts))
				listPush(queue, proto);
		} catch {
			// A value that cannot be looked into adds nothing.
		}
	}
	return setToArray(texts);
}

/**
 * How long a start of a function's text the scan of {@link allPlaces} looks for.
 * @type {number}
 * @private
 */
const SEED = 24;

/**
 * Where a source holds each of many functions' texts. A few are searched one by one. Past that, the source is read once
 * with a rolling hash of the first {@link SEED} characters, so the time does not grow with the number of functions times
 * the length of the source. A text shorter than the seed is searched on its own.
 * @param {string} text - The source.
 * @param {Array<string>} functions - The texts, each once.
 * @returns {Map<string, number[]>} Each text's places, first first, at most {@link PLACES}.
 * @private
 */
function allPlaces(text, functions) {
	const found = new Map();
	const search = (own) => {
		const places = [];
		for (let at = StringMethods.indexOf(text, own); at !== -1 && places.length < PLACES; at = StringMethods.indexOf(text, own, at + 1))
			listPush(places, at);
		MapMethods.set(found, own, places);
	};
	const seeds = new Map();
	for (let index = 0; index < functions.length; index++) {
		const own = functions[index];
		if (functions.length <= 400 || own.length < SEED) {
			search(own);
			continue;
		}
		let hash = 0;
		for (let at = 0; at < SEED; at++) hash = (Math.imul(hash, 31) + StringMethods.charCodeAt(own, at)) | 0;
		let held = MapMethods.get(seeds, hash);
		if (held === undefined) MapMethods.set(seeds, hash, (held = []));
		listPush(held, own);
		MapMethods.set(found, own, []);
	}
	if (MapMethods.size(seeds) === 0) return found;
	let out = 1;
	for (let at = 0; at < SEED; at++) out = Math.imul(out, 31);
	let hash = 0;
	for (let at = 0; at < text.length; at++) {
		hash = (Math.imul(hash, 31) + StringMethods.charCodeAt(text, at)) | 0;
		if (at < SEED - 1) continue;
		if (at >= SEED) hash = (hash - Math.imul(out, StringMethods.charCodeAt(text, at - SEED))) | 0;
		const held = MapMethods.get(seeds, hash);
		if (held === undefined) continue;
		const start = at - SEED + 1;
		for (let index = 0; index < held.length; index++) {
			const places = MapMethods.get(found, held[index]);
			if (places.length < PLACES && StringMethods.startsWith(text, held[index], start)) listPush(places, start);
		}
	}
	return found;
}

/**
 * A string of its own. A piece cut from a string keeps the whole of that string in memory with it, so what a table holds
 * of a text is copied out, and the text is let go with it.
 * @param {string} piece - The piece.
 * @returns {string} The same characters, holding nothing else.
 * @private
 */
function ownCopy(piece) {
	return JSON.parse(JSON.stringify(piece));
}

/**
 * The table a source is read by once its text is let go: its length, its line starts, where async functions start, the
 * names its exports are declared under, and the places of each function the version's exports held, by the hash of the
 * function's text. It holds none of the text but the few characters before each place.
 * @param {string} text - The source.
 * @param {*} exports - What the version of the module exported.
 * @param {{hash: (text: string) => string, isProxy: (value: object) => boolean}} host - The hash and the Proxy test.
 * @returns {object} The table: `length`, `start(line)`, `asyncAt(offset)`, `locals(exported)` and `places(own)`.
 * @internal
 */
export function makeScriptTable(text, exports, { hash, isProxy }) {
	const source = asSource(text);
	const starts = new Uint32Array(source.starts.length);
	for (let index = 0; index < source.starts.length; index++) starts[index] = source.starts[index];
	const asyncStarts = new Set();
	const asyncs = matchAllOf(text, /async(?=[\s(*])/g);
	for (let index = 0; index < asyncs.length; index++) SetMethods.add(asyncStarts, asyncs[index].index);
	const locals = new Map();
	for (const entry of mapEntries(exportLocals(source))) {
		const held = setToArray(entry[1]);
		for (let index = 0; index < held.length; index++) held[index] = ownCopy(held[index]);
		MapMethods.set(locals, ownCopy(entry[0]), held);
	}
	const places = new Map();
	for (const entry of mapEntries(allPlaces(text, functionTexts(exports, isProxy)))) {
		const own = entry[0];
		const at = entry[1];
		if (!at.length) continue;
		const held = [];
		for (let index = 0; index < at.length; index++)
			listPush(held, Objects.freeze({ at: at[index], before: ownCopy(textBefore(text, at[index])) }));
		MapMethods.set(places, hash(own), Objects.freeze(held));
	}
	const { length } = text;
	const none = Objects.freeze([]);
	// Closures over the table, so what the shared object hands out can change nothing in it.
	return Objects.freeze({
		length,
		start: (line) => (line >= 1 && line <= starts.length ? starts[line - 1] : undefined),
		asyncAt: (offset) => SetMethods.has(asyncStarts, offset),
		locals: (exported) => copyList(MapMethods.get(locals, exported) ?? none),
		places: (own) => MapMethods.get(places, hash(own)) ?? none
	});
}
