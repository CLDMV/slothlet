/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/processors/type-runtime-assignments.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T07:18:56-08:00 (1796570336)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The members a module assigns onto its exported objects at runtime (#975)
 * @module @cldmv/slothlet/processors/type-runtime-assignments
 * @internal
 *
 * @description
 * A module can add a member to one of its exported objects after the object literal that declares it
 * (`export const settings = { a: 1 }; settings.b = 2;`). The member is reachable through the export at
 * runtime, so it gets an export path below the export's own — but it is not part of the export's
 * declared type: TypeScript does not expand a `const` object binding with later property assignments, so
 * `typeof import("<leaf>")["settings"]` does not describe `b`, and the type generator must not treat the
 * member as covered by that reference.
 *
 * This is a light scan of the source text, not a parser, like the JSDoc scan behind
 * {@link module:@cldmv/slothlet/processors/type-docs}: it skips strings, template literals, comments and
 * regular expression literals, records the file's exported object bindings (`export const settings = {`,
 * `const settings = {` re-exported through `export { settings }` or `export default settings`), and
 * records every `settings.b = …` / `settings["b"] = …` assignment onto them, wherever in the file it
 * appears. CommonJS leaves are not scanned: TypeScript does expand `module.exports` with the members its
 * source assigns, so a member a CommonJS module gives its export in its source IS part of the declared
 * type. The same holds for a binding declared with a type annotation (`.ts` leaves), whose declared type
 * is final, and for a function binding, whose later members are expandos TypeScript itself types.
 *
 * The scan is best effort. An assignment through a computed key other than a string literal
 * (`settings[key] = …`), through `Object.assign`, or from another module is not recorded, and a nested
 * assignment (`settings.extra.deep = 3`) is not traced to the member it mutates; such members keep the
 * plain export-path coverage.
 */

import * as nodeFs from "fs";
import {
	ArrayMethods,
	Map,
	MapMethods,
	Objects,
	RegExpMethods,
	Set,
	SetMethods,
	setFrom,
	copyList,
	mapEntries,
	setValues,
	splitText,
	StringMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// Node's built-ins, as slothlet loaded: frozen copies of their members (see helpers/platform), so code that replaces one
// on Node's module object later does not run here.
const fs = Objects.freeze({ ...nodeFs });

/**
 * An identifier.
 * @type {RegExp}
 * @private
 */
const WORD = /[\w$]+/y;

/**
 * The start of an `Object.freeze({ … })` initializer.
 * @type {RegExp}
 * @private
 */
const OBJECT_FREEZE = /Object\s*\.\s*freeze\s*\(\s*\{/y;

/**
 * Words after `export default` that start a declaration, not a binding name.
 * @type {Set<string>}
 * @private
 */
const DECLARATION_WORDS = setFrom(["async", "abstract", "function", "class"]);

/**
 * Binding keywords an `export` can declare.
 * @type {Set<string>}
 * @private
 */
const BINDING_KEYWORDS = setFrom(["const", "let", "var"]);

/**
 * Words after which a `/` starts a regular expression literal rather than a division.
 * @type {Set<string>}
 * @private
 */
const REGEX_KEYWORDS = setFrom([
	"return",
	"typeof",
	"instanceof",
	"in",
	"of",
	"new",
	"delete",
	"void",
	"throw",
	"case",
	"do",
	"else",
	"yield",
	"await"
]);

/**
 * `export default name;` — the default export is a file-level binding declared elsewhere.
 * @type {RegExp}
 * @private
 */
const DEFAULT_ALIAS = /(?:export\s+default)\s+([\w$]+)\s*(?:;|\r?\n|$)/g;

/**
 * `export { a, b as c }` lists.
 * @type {RegExp}
 * @private
 */
const EXPORT_LIST = /export\s*\{([^}]*)\}/g;

/**
 * One name of an `export { … }` list: `name` or `name as alias`.
 * @type {RegExp}
 * @private
 */
const EXPORT_ITEM = /^\s*([\w$]+)(?:\s+as\s+([\w$]+))?\s*$/;

/**
 * Whether the character at `position` (the one after a member name) writes to the member: `=` itself or
 * one of the compound assignment operators — `+=`, `-=`, `*=`, `/=`, `%=`, `**=`, `&=`, `|=`, `^=`,
 * `<<=`, `>>=`, `>>>=`, `&&=`, `||=`, `??=` — but not a comparison (`==`, `===`) or the `=>` of an arrow
 * function.
 * @param {string} text - Source text.
 * @param {number} position - Index of the candidate character.
 * @returns {boolean} True when the member is assigned.
 * @private
 */
function writesAt(text, position) {
	const char = text[position];
	const next = text[position + 1];
	const after = text[position + 2];
	const third = text[position + 3];
	if (char === "=") return next !== "=" && next !== ">";
	// One operator character followed by `=` (`+=`, `&=`, `^=`, …), or doubled first (`**=`, `&&=`, `||=`,
	// `??=` — `?` has no single-character form). `!` starts no assignment, so `!=` / `!==` stay
	// comparisons; `<` / `=`-after is `<=`, and the shift forms are handled below.
	if (next === "=") return char !== "?" && char !== "!" && char !== "<" && char !== ">";
	if (char === "*" || char === "&" || char === "|" || char === "?") return next === char && after === "=";
	// A shift, single (`<<=` / `>>=`) or unsigned-triple (`>>>=`).
	if ((char === "<" || char === ">") && next === char) return after === "=" || (after === char && third === "=");
	return false;
}

/**
 * Scan a module's source for the members its code assigns onto its exported object bindings.
 * @param {string} text - Source text of the module.
 * @returns {Map<string, Set<string>>} Dotted export path → the member keys assigned onto it at runtime.
 * @private
 */
function scanSource(text) {
	// Binding name → whether its declaration initializes an object literal (only those can gain members
	// the declared type does not describe; a function's later members are expandos TypeScript itself
	// types, and an annotated declaration's type is final).
	const objects = new Set();
	// Binding name → member keys assigned onto it anywhere in the file.
	const assigned = new Map();
	// Dotted export path → the binding names exported under it (`export { settings as conf }`,
	// `export default settings`).
	const exported = new Map();

	const addExported = (exportPath, name) => {
		let names = MapMethods.get(exported, exportPath);
		if (!names) {
			names = new Set();
			MapMethods.set(exported, exportPath, names);
		}
		SetMethods.add(names, name);
	};

	const record = (name, member) => {
		let keys = MapMethods.get(assigned, name);
		if (!keys) {
			keys = new Set();
			MapMethods.set(assigned, name, keys);
		}
		SetMethods.add(keys, member);
	};

	// Bindings exported by name through an `export { … }` list or `export default name` are found with
	// plain passes over the raw text, the way the JSDoc scan finds its aliases; a match inside a string
	// or comment can only add an alias for a binding that also has one for real.
	DEFAULT_ALIAS.lastIndex = 0;
	for (let match = RegExpMethods.exec(DEFAULT_ALIAS, text); match; match = RegExpMethods.exec(DEFAULT_ALIAS, text)) {
		if (!SetMethods.has(DECLARATION_WORDS, match[1])) addExported("default", match[1]);
	}
	EXPORT_LIST.lastIndex = 0;
	for (let match = RegExpMethods.exec(EXPORT_LIST, text); match; match = RegExpMethods.exec(EXPORT_LIST, text)) {
		const names = splitText(match[1], ",");
		for (let index = 0; index < names.length; index++) {
			const parts = RegExpMethods.exec(EXPORT_ITEM, names[index]);
			if (parts) addExported(parts[2] ?? parts[1], parts[1]);
		}
	}

	let lastToken = "";
	let position = 0;
	const state = { record, addExported, objects };
	while (position < text.length) {
		const char = text[position];
		const next = text[position + 1];
		if (char === "/" && next === "*") {
			const end = StringMethods.indexOf(text, "*/", position + 2);
			position = end === -1 ? text.length : end + 2;
			continue;
		}
		if (char === "/" && next === "/") {
			const end = StringMethods.indexOf(text, "\n", position);
			position = end === -1 ? text.length : end;
			continue;
		}
		if (char === '"' || char === "'") {
			position++;
			while (position < text.length && text[position] !== char && text[position] !== "\n") {
				position += text[position] === "\\" ? 2 : 1;
			}
			position++;
			lastToken = char;
			continue;
		}
		if (char === "`") {
			position = skipTemplate(text, position + 1, state);
			lastToken = "`";
			continue;
		}
		if (char === "/" && startsRegex(lastToken)) {
			position = skipRegex(text, position + 1);
			lastToken = "/";
			continue;
		}
		const word = matchWord(text, position);
		if (word) {
			const end = position + word[0].length;
			readCode(text, end, word[0], state);
			lastToken = word[0];
			position = end;
			continue;
		}
		if (RegExpMethods.exec(/\s/, char) === null) lastToken = char;
		position++;
	}

	// The assignments may come before the declaration and the export statement, so the two are combined
	// only once the whole file is read.
	const result = new Map();
	for (const entry of mapEntries(exported)) {
		const exportPath = entry[0];
		for (const name of setValues(entry[1])) {
			if (!SetMethods.has(objects, name)) continue;
			const keys = MapMethods.get(assigned, name);
			if (!keys) continue;
			let members = MapMethods.get(result, exportPath);
			if (!members) {
				members = new Set();
				MapMethods.set(result, exportPath, members);
			}
			for (const key of setValues(keys)) SetMethods.add(members, key);
		}
	}
	return result;
}

/**
 * Read the code a word starts: an `export` or binding declaration, or a member assignment onto the
 * word. Used by the file walk and by the walk inside a template literal's interpolation, where the
 * code is code like any other.
 * @param {string} text - Source text.
 * @param {number} position - Index right after the word.
 * @param {string} word - The word.
 * @param {{record: function(string, string): void, addExported: function(string, string): void, objects: Set<string>}} state -
 *   The scan's records.
 * @returns {void}
 * @private
 */
function readCode(text, position, word, state) {
	if (word === "export") readExport(text, skipSpace(text, position), state.addExported, state.objects);
	else if (SetMethods.has(BINDING_KEYWORDS, word)) readBinding(text, skipSpace(text, position), state.objects);
	else readAssignment(text, position, word, state.record);
}

/**
 * Whether the declaration's initializer at `at` starts an object literal, possibly wrapped in
 * `Object.freeze(…)`.
 * @param {string} text - Source text.
 * @param {number} at - Index of the initializer's first character.
 * @returns {boolean} True for an object literal.
 * @private
 */
function startsObjectLiteral(text, at) {
	if (text[at] === "{") return true;
	OBJECT_FREEZE.lastIndex = at;
	return RegExpMethods.exec(OBJECT_FREEZE, text) !== null;
}

/**
 * Read an `export` whose keyword ends at `position`. A binding declaration (`export const settings = { … }`)
 * records the binding and whether it initializes an object literal; every other form is left to the raw
 * passes over the export lists and the default alias.
 * @param {string} text - Source text.
 * @param {number} position - Index of the first character after `export`.
 * @param {function(string, string): void} addExported - Records a binding under a dotted export path.
 * @param {Set<string>} objects - Binding names that initialize an object literal (filled in).
 * @returns {void}
 * @private
 */
function readExport(text, position, addExported, objects) {
	const keyword = matchWord(text, position);
	if (!keyword) return;
	if (!SetMethods.has(BINDING_KEYWORDS, keyword[0])) return;
	const at = skipSpace(text, position + keyword[0].length);
	const name = matchWord(text, at);
	if (!name) return;
	const after = skipSpace(text, at + name[0].length);
	// No type annotation: an annotated export's declared type is final, so nothing here qualifies.
	if (text[after] !== "=") return;
	const initializer = skipSpace(text, after + 1);
	if (startsObjectLiteral(text, initializer)) SetMethods.add(objects, name[0]);
	addExported(name[0], name[0]);
}

/**
 * Read a binding declaration whose keyword ends at `position` (`const settings = { … }`): when it
 * initializes an object literal, the binding is one whose later member assignments are runtime ones.
 * A binding an `export` declares is read the same way by {@link readExport}; a bare `const` reaches its
 * export through an `export { … }` list or `export default`, which the raw passes record.
 * @param {string} text - Source text.
 * @param {number} position - Index of the first character after the keyword.
 * @param {Set<string>} objects - Binding names that initialize an object literal (filled in).
 * @returns {void}
 * @private
 */
function readBinding(text, position, objects) {
	const name = matchWord(text, position);
	if (!name) return;
	const after = skipSpace(text, position + name[0].length);
	// No type annotation: an annotated binding's declared type is final, so nothing here qualifies.
	if (text[after] !== "=") return;
	const initializer = skipSpace(text, after + 1);
	if (startsObjectLiteral(text, initializer)) SetMethods.add(objects, name[0]);
}

/**
 * Read a member assignment that starts at `position` (right after a word): `name.member = …`,
 * `name["member"] = …`, or the bracket form with a single- or double-quoted key. Records nothing when
 * the word is not followed by one.
 * @param {string} text - Source text.
 * @param {number} position - Index right after the word.
 * @param {string} name - The word (the candidate binding name).
 * @param {function(string, string): void} record - Records a member assigned onto a binding.
 * @returns {void}
 * @private
 */
function readAssignment(text, position, name, record) {
	let at = skipSpace(text, position);
	let member;
	if (text[at] === ".") {
		at = skipSpace(text, at + 1);
		const key = matchWord(text, at);
		if (!key) return;
		member = key[0];
		at += key[0].length;
	} else if (text[at] === "[") {
		at = skipSpace(text, at + 1);
		const quote = text[at];
		if (quote !== '"' && quote !== "'") return;
		let content = "";
		at++;
		while (at < text.length && text[at] !== quote && text[at] !== "\n") {
			if (text[at] === "\\") {
				content += text[at + 1];
				at += 2;
				continue;
			}
			content += text[at];
			at++;
		}
		at = skipSpace(text, at + 1);
		if (text[at] !== "]") return;
		member = content;
		at++;
	} else {
		return;
	}
	if (writesAt(text, skipSpace(text, at))) record(name, member);
}

/**
 * Skip a template literal's text, scanning inside every `${ … }` interpolation — the code there is
 * code like any other.
 * @param {string} text - Source text.
 * @param {number} position - Index right after the opening backtick (or after an interpolation's `}`).
 * @param {{record: function(string, string): void, addExported: function(string, string): void, objects: Set<string>}} state -
 *   The scan's records.
 * @returns {number} The position after the closing backtick, or `text.length`.
 * @private
 */
function skipTemplate(text, position, state) {
	while (position < text.length) {
		const char = text[position];
		if (char === "\\") {
			position += 2;
			continue;
		}
		if (char === "`") return position + 1;
		if (char === "$" && text[position + 1] === "{") {
			position = scanBraces(text, position + 2, state);
			continue;
		}
		position++;
	}
	return position;
}

/**
 * Walk an interpolation's `${ … }` body like the file walk does — reading words for declarations and
 * assignments — so its braces pair correctly across strings, templates, comments and regular
 * expression literals inside.
 * @param {string} text - Source text.
 * @param {number} position - Index right after the opening `${`.
 * @param {{record: function(string, string): void, addExported: function(string, string): void, objects: Set<string>}} state -
 *   The scan's records.
 * @returns {number} The position after the matching `}`, or `text.length`.
 * @private
 */
function scanBraces(text, position, state) {
	let depth = 1;
	let lastToken = "{";
	while (position < text.length && depth > 0) {
		const char = text[position];
		const next = text[position + 1];
		if (char === "/" && next === "*") {
			const end = StringMethods.indexOf(text, "*/", position + 2);
			position = end === -1 ? text.length : end + 2;
			continue;
		}
		if (char === "/" && next === "/") {
			const end = StringMethods.indexOf(text, "\n", position);
			position = end === -1 ? text.length : end;
			continue;
		}
		if (char === '"' || char === "'") {
			position++;
			while (position < text.length && text[position] !== char && text[position] !== "\n") {
				position += text[position] === "\\" ? 2 : 1;
			}
			position++;
			lastToken = char;
			continue;
		}
		if (char === "`") {
			position = skipTemplate(text, position + 1, state);
			lastToken = "`";
			continue;
		}
		if (char === "/" && startsRegex(lastToken)) {
			position = skipRegex(text, position + 1);
			lastToken = "/";
			continue;
		}
		const word = matchWord(text, position);
		if (word) {
			readCode(text, position + word[0].length, word[0], state);
			position += word[0].length;
			lastToken = word[0];
			continue;
		}
		if (char === "{") depth++;
		else if (char === "}") depth--;
		if (RegExpMethods.exec(/\s/, char) === null) lastToken = char;
		position++;
	}
	return position;
}

/**
 * Skip a regular expression literal's body and flags.
 * @param {string} text - Source text.
 * @param {number} position - Index right after the opening `/`.
 * @returns {number} The position after the literal, or `text.length`.
 * @private
 */
function skipRegex(text, position) {
	let inClass = false;
	while (position < text.length && text[position] !== "\n") {
		const inner = text[position];
		if (inner === "\\") {
			position += 2;
			continue;
		}
		if (inner === "[") inClass = true;
		else if (inner === "]") inClass = false;
		else if (inner === "/" && !inClass) break;
		position++;
	}
	position++;
	while (position < text.length && RegExpMethods.exec(/[a-z]/, text[position]) !== null) position++;
	return position;
}

/**
 * Whether a `/` at this point starts a regular expression literal, judged from the last significant
 * source token (the same judgement the JSDoc scan makes).
 * @param {string} lastToken - The previous significant character, or word when it ended in one.
 * @returns {boolean} True for a regex literal.
 * @private
 */
function startsRegex(lastToken) {
	if (lastToken === "") return true;
	if (RegExpMethods.exec(/^[\w$]+$/, lastToken) !== null) return SetMethods.has(REGEX_KEYWORDS, lastToken);
	return lastToken !== ")" && lastToken !== "]";
}

/**
 * Read the identifier at `position`, if one starts there.
 * @param {string} text - Source text.
 * @param {number} position - Index to read from.
 * @returns {Array<string>|null} The match, or `null`.
 * @private
 */
function matchWord(text, position) {
	WORD.lastIndex = position;
	return RegExpMethods.exec(WORD, text);
}

/**
 * Index of the next non-whitespace character at or after `position`.
 * @param {string} text - Source text.
 * @param {number} position - Start index.
 * @returns {number} The index (`text.length` when none).
 * @private
 */
function skipSpace(text, position) {
	while (position < text.length && RegExpMethods.exec(/\s/, text[position]) !== null) position++;
	return position;
}

/**
 * Whether the last segment of `origin`'s export path is a member its module assigned onto the export at
 * runtime, which the export's declared type therefore does not describe (#975).
 * @param {{filePath: (string|null), exportPath: (string[]|null)}|null} origin - The member's module origin.
 * @param {Map<string, Map<string, Set<string>>|null>} cache - Per-generation scan cache (filePath → scan, or
 *   `null` when the file could not be read).
 * @param {{isCommonJSModule: function(string): boolean}|null} ownership - The instance's ownership records, for
 *   the CommonJS check.
 * @returns {boolean} True when the member is a runtime assignment.
 * @public
 *
 * @description
 * CommonJS leaves are never runtime-assigned in this sense: TypeScript expands `module.exports` with
 * every member its source assigns, so such a member IS part of the declared type and stays covered by
 * the export's reference.
 *
 * @example
 * isRuntimeAssigned({ filePath: "/abs/api/conf.mjs", exportPath: ["settings", "b"] }, new Map(), ownership); // true
 */
export function isRuntimeAssigned(origin, cache, ownership) {
	if (!origin?.filePath || !origin.exportPath?.length || ownership?.isCommonJSModule(origin.filePath)) return false;
	const parentPath = copyList(origin.exportPath, 0, origin.exportPath.length - 1);
	if (parentPath.length === 0) return false;
	let scanned = MapMethods.get(cache, origin.filePath);
	if (scanned === undefined) {
		try {
			scanned = scanSource(fs.readFileSync(origin.filePath, "utf8"));
		} catch {
			// A module whose file is gone or unreadable by the time types are generated: its members keep
			// the plain export-path coverage.
			scanned = null;
		}
		MapMethods.set(cache, origin.filePath, scanned);
	}
	const keys = scanned && MapMethods.get(scanned, ArrayMethods.join(parentPath, "."));
	return keys ? SetMethods.has(keys, origin.exportPath[origin.exportPath.length - 1]) : false;
}
