/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/helpers/esm-export-names.mjs
 *	@Date: 2026-10-17T21:30:16-07:00 (1792297816)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:18:13-07:00 (1792304293)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Static detection of an ES module's export names and how each is declared (#626).
 * @module @cldmv/slothlet/helpers/esm-export-names
 * @internal
 *
 * @description
 * A leaf imported by another file of its instance is served a shim that re-exports the leaf and replaces the
 * exports that hold functions (see `instance-imports.mjs`). A module's export names are fixed when it links, so
 * the shim has to declare them before the leaf has run — the leaf may not even be loadable synchronously (a
 * top-level `await` anywhere in its graph, slothlet's own runtime included). They are read from the source, the
 * way `cjs-export-names.mjs` reads a CommonJS file's, with the same comment/string/regex handling.
 *
 * Each name is classified by how its binding can change:
 *
 * - `"fixed"` — `function`, `class`, `const`, `export default`, an imported binding re-exported, a re-export
 *   from another module (`export { x } from`, `export * as ns from`): the shim may replace it with a gated copy.
 * - `"callable"` — `let` / `var` initialised with a function or class: replaced too, at the cost of its live
 *   binding should the leaf reassign it.
 * - `"live"` — any other `let` / `var`: data, re-exported as the leaf's own live binding.
 *
 * `export * from "x"` contributes the names `x` exports (followed into the file, recursively), with their kinds.
 * The scan errs towards more names: an extra name only adds an `undefined` export to the shim.
 */

import { decodeStringBody, skipBalanced, skipString, stripComments } from "./cjs-export-names.mjs";

/**
 * Statement keywords that end an expression a newline precedes (automatic semicolon insertion, approximated).
 * @type {Set<string>}
 * @private
 */
const STATEMENT_WORDS = new Set([
	"export",
	"import",
	"const",
	"let",
	"var",
	"function",
	"class",
	"if",
	"for",
	"while",
	"do",
	"return",
	"throw",
	"try",
	"switch",
	"async"
]);

/**
 * An identifier at `start`, or null.
 * @param {string} src - Comment-free source.
 * @param {number} start - Index.
 * @returns {string|null} The identifier.
 * @private
 */
function wordAt(src, start) {
	const m = /^[A-Za-z_$\u0080-￿][\w$\u0080-￿]*/.exec(src.slice(start, start + 256));
	return m ? m[0] : null;
}

/**
 * Index of the next non-whitespace character at or after `i`.
 * @param {string} src - Source.
 * @param {number} i - Index.
 * @returns {number} The index.
 * @private
 */
function skipSpace(src, i) {
	while (i < src.length && /\s/.test(src[i])) i++;
	return i;
}

/**
 * A module export name at `i` — an identifier or a string literal — and the index after it.
 * @param {string} src - Comment-free source.
 * @param {number} i - Index.
 * @returns {{name: string, end: number}|null} The name.
 * @private
 */
function exportNameAt(src, i) {
	if (src[i] === "'" || src[i] === '"') {
		const end = skipString(src, i);
		return { name: decodeStringBody(src.slice(i + 1, end - 1)), end };
	}
	const word = wordAt(src, i);
	return word ? { name: word, end: i + word.length } : null;
}

/**
 * The specifier of a `from "x"` clause at `i`, and the index after it.
 * @param {string} src - Comment-free source.
 * @param {number} i - Index.
 * @returns {{specifier: string, end: number}|null} The clause.
 * @private
 */
function fromClauseAt(src, i) {
	i = skipSpace(src, i);
	if (wordAt(src, i) !== "from") return null;
	i = skipSpace(src, i + 4);
	if (src[i] !== "'" && src[i] !== '"') return null;
	const end = skipString(src, i);
	return { specifier: decodeStringBody(src.slice(i + 1, end - 1)), end };
}

/**
 * Whether an initializer at `i` is a function or class expression.
 * @param {string} src - Comment-free source.
 * @param {number} i - Index of the initializer.
 * @returns {boolean} True for `function`, `async function`, `class`, or an arrow function.
 * @private
 */
function isCallableInitializer(src, i) {
	let word = wordAt(src, i);
	if (word === "async") {
		i = skipSpace(src, i + 5);
		word = wordAt(src, i);
		if (
			word !== "function" &&
			word !== null &&
			src[skipSpace(src, i + word.length)] === "=" &&
			src[skipSpace(src, i + word.length) + 1] === ">"
		)
			return true;
	}
	if (word === "function" || word === "class") return true;
	if (src[i] === "(") {
		const end = skipSpace(src, skipBalanced(src, i));
		return src[end] === "=" && src[end + 1] === ">";
	}
	if (word !== null) {
		const end = skipSpace(src, i + word.length);
		return src[end] === "=" && src[end + 1] === ">";
	}
	return false;
}

/**
 * Index just past an initializer expression starting at `i`: the next `,` or `;` outside any bracket, or a line
 * break followed by a statement keyword or a closing brace.
 * @param {string} src - Comment-free source.
 * @param {number} i - Index.
 * @returns {number} The index of the terminating character.
 * @private
 */
function skipExpression(src, i) {
	while (i < src.length) {
		const ch = src[i];
		if (ch === "," || ch === ";" || ch === "}" || ch === ")" || ch === "]") return i;
		if (ch === "\n") {
			const next = skipSpace(src, i);
			const word = wordAt(src, next);
			if (next >= src.length || src[next] === "}" || (word !== null && STATEMENT_WORDS.has(word))) return i;
			i = next;
			continue;
		}
		if (ch === "(" || ch === "[" || ch === "{" || ch === "'" || ch === '"' || ch === "`") i = skipBalanced(src, i);
		else i++;
	}
	return i;
}

/**
 * The binding names of a destructuring pattern: the identifiers not followed by `:` (a key) — generous, since
 * a default value's identifiers count too.
 * @param {string} pattern - The pattern text, brackets included.
 * @returns {string[]} The names.
 * @private
 */
function patternNames(pattern) {
	const names = [];
	const re = /(?<![\w$.\u0080-￿])([A-Za-z_$\u0080-￿][\w$\u0080-￿]*)\s*(?=[,}\]=]|$)/g;
	for (const m of pattern.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, " ").matchAll(re)) names.push(m[1]);
	return names;
}

/**
 * Read a `const` / `let` / `var` declaration list.
 * @param {string} src - Comment-free source.
 * @param {number} i - Index after the keyword.
 * @returns {{entries: Array<{name: string, callable: boolean}>, end: number}} The declared names.
 * @private
 */
function readDeclarators(src, i) {
	const entries = [];
	for (;;) {
		i = skipSpace(src, i);
		if (src[i] === "{" || src[i] === "[") {
			const end = skipBalanced(src, i);
			for (const name of patternNames(src.slice(i, end))) entries.push({ name, callable: false });
			i = end;
		} else {
			const word = wordAt(src, i);
			if (word === null) return { entries, end: i };
			i += word.length;
			const at = skipSpace(src, i);
			entries.push({ name: word, callable: src[at] === "=" && src[at + 1] !== "=" && isCallableInitializer(src, skipSpace(src, at + 1)) });
		}
		i = skipSpace(src, i);
		if (src[i] === "=" && src[i + 1] !== "=") i = skipExpression(src, skipSpace(src, i + 1));
		if (src[i] !== ",") return { entries, end: i };
		i++;
	}
}

/**
 * Scan ES module source for its exports.
 * @param {string} source - The module source.
 * @returns {{names: Map<string, "fixed"|"callable"|"live">, stars: string[]}} Each export name with its kind,
 *   and the specifiers of its `export * from` statements.
 * @internal
 * @example
 * scanModuleExports("export let n = 0; export function f() {}").names; // Map { "n" => "live", "f" => "fixed" }
 */
export function scanModuleExports(source) {
	const src = stripComments(String(source).replace(/^#!.*/, ""));
	const names = new Map();
	const stars = [];
	// Top-level declarations by name, for `export { local }`; what is not listed is fixed (a function, class,
	// const or import).
	const locals = new Map();
	const localExports = [];
	let depth = 0;
	let i = 0;
	while (i < src.length) {
		const ch = src[i];
		if (ch === "'" || ch === '"' || ch === "`") {
			i = skipBalanced(src, i);
			continue;
		}
		if (ch === "{" || ch === "(" || ch === "[") {
			depth++;
			i++;
			continue;
		}
		if (ch === "}" || ch === ")" || ch === "]") {
			depth--;
			i++;
			continue;
		}
		const word = depth === 0 && !/[\w$.\u0080-￿]/.test(src[i - 1] ?? "") ? wordAt(src, i) : null;
		if (word === null) {
			i++;
			continue;
		}
		i += word.length;
		if (word === "let" || word === "var") {
			const { entries, end } = readDeclarators(src, i);
			for (const entry of entries) locals.set(entry.name, entry.callable ? "callable" : "live");
			i = end;
			continue;
		}
		if (word !== "export") continue;
		let j = skipSpace(src, i);
		const next = wordAt(src, j);
		if (next === "default") {
			names.set("default", "fixed");
			i = j + 7;
		} else if (next === "async" || next === "function" || next === "class") {
			if (next === "async") j = skipSpace(src, j + 5);
			j = skipSpace(src, j + (wordAt(src, j) ?? "").length);
			if (src[j] === "*") j = skipSpace(src, j + 1);
			const name = wordAt(src, j);
			if (name) names.set(name, "fixed");
			i = j;
		} else if (next === "const" || next === "let" || next === "var") {
			const { entries, end } = readDeclarators(src, j + next.length);
			for (const entry of entries) {
				const kind = next === "const" ? "fixed" : entry.callable ? "callable" : "live";
				names.set(entry.name, kind);
				if (next !== "const") locals.set(entry.name, kind);
			}
			i = end;
		} else if (src[j] === "{") {
			const close = skipBalanced(src, j);
			const specifiers = [];
			let k = skipSpace(src, j + 1);
			while (k < close - 1) {
				const local = exportNameAt(src, k);
				if (!local) break;
				k = skipSpace(src, local.end);
				let exported = local.name;
				if (wordAt(src, k) === "as") {
					const alias = exportNameAt(src, skipSpace(src, k + 2));
					if (!alias) break;
					exported = alias.name;
					k = skipSpace(src, alias.end);
				}
				specifiers.push({ local: local.name, exported });
				if (src[k] === ",") k = skipSpace(src, k + 1);
				else break;
			}
			const from = fromClauseAt(src, close);
			for (const { local, exported } of specifiers) {
				if (from) names.set(exported, "fixed");
				else localExports.push({ local, exported });
			}
			i = from ? from.end : close;
		} else if (src[j] === "*") {
			j = skipSpace(src, j + 1);
			if (wordAt(src, j) === "as") {
				const alias = exportNameAt(src, skipSpace(src, j + 2));
				if (alias) {
					names.set(alias.name, "fixed");
					j = alias.end;
				}
			} else {
				const from = fromClauseAt(src, j);
				if (from) {
					stars.push(from.specifier);
					j = from.end;
				}
			}
			i = j;
		}
	}
	for (const { local, exported } of localExports) names.set(exported, locals.get(local) ?? "fixed");
	return { names, stars };
}

/**
 * The exports an importer sees for an ES module: the scan of the file plus, recursively, what each
 * `export * from` re-exports (never its `default`). A name the module declares itself wins over a star's.
 * @param {string} filePath - Absolute path of the module.
 * @param {string} source - Its source text.
 * @param {object} io - File access.
 * @param {(file: string) => string} io.readFile - Read a file as UTF-8.
 * @param {(specifier: string, fromFile: string) => string} io.resolve - Resolve a specifier from a file to an
 *   absolute path (throws when it cannot).
 * @returns {Map<string, "fixed"|"callable"|"live">} Export names and kinds.
 * @internal
 * @example
 * moduleExportNames("/app/api/math.mjs", source, { readFile, resolve }); // Map { "add" => "fixed" }
 */
export function moduleExportNames(filePath, source, io) {
	const result = new Map();
	const visited = new Set([filePath]);
	const queue = [[filePath, source, true]];
	while (queue.length) {
		const [file, text, own] = queue.shift();
		const scan = scanModuleExports(text);
		for (const [name, kind] of scan.names) {
			if (!own && name === "default") continue;
			if (!result.has(name)) result.set(name, kind);
		}
		for (const spec of scan.stars) {
			try {
				const target = io.resolve(spec, file);
				if (visited.has(target) || !/\.(?:m?js)$/.test(target)) continue;
				visited.add(target);
				queue.push([target, io.readFile(target), false]);
			} catch {
				// An unresolvable or unreadable re-export contributes no names; its functions pass through ungated.
			}
		}
	}
	return result;
}
