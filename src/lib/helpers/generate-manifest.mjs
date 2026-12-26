/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/generate-manifest.mjs
 *	@Date: 2026-05-28T00:00:00-07:00 (1779951600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T23:06:08-08:00 (1796799968)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Build-time helpers that generate slothlet's browser assets from a directory.
 *
 * @description
 * Consumers reach these through `@cldmv/slothlet/files` (`files.assets`, `files.generate`, `files.importmap`,
 * `files.specifiers.*`); this file is package-private (`#helpers/generate-manifest`).
 *
 * Two entry points, both **Node.js-only build-time utilities** (they use `node:fs` / module
 * resolution and run in your build step, a Vite/Webpack plugin, or an Electron main process):
 *
 * - `generateBrowserAssets(apiDir, { base })` — **the recommended one-call entry.**
 *   Returns `{ manifest, importmap }`: the API-directory manifest **and** the importmap covering
 *   both slothlet's own modules (see #123) and the exact `exports` subpaths of the third-party
 *   packages the registered API leaves import (see #297), so browser consumers never hand-roll it.
 * - `generateManifest(dir)` — the lower-level primitive that returns just the API manifest
 *   (the `{ files, directories }` tree passed to `slothlet({ loader: { files, resolve } })`).
 *
 * Why two artifacts: slothlet loads **API leaves** at runtime, so their location is deferred to
 * the `loader.resolve` callback (the manifest holds relative paths). slothlet's **own**
 * static imports are resolved by the browser *before slothlet runs*, so they must live in the
 * page's `<script type="importmap">` — which is what `importmap` provides.
 *
 * Manifest shape:
 * ```json
 * {
 *   "files": [
 *     { "path": "math.mjs", "name": "math", "full": "math.mjs" }
 *   ],
 *   "directories": [
 *     {
 *       "name": "utils",
 *       "path": "utils",
 *       "children": {
 *         "files": [{ "path": "utils/format.mjs", "name": "format", "full": "format.mjs" }],
 *         "directories": []
 *       }
 *     }
 *   ]
 * }
 * ```
 *
 * @example
 * // build.mjs — run this at build time in Node.js
 * import { generateManifest } from "#helpers/generate-manifest";
 * import { writeFileSync } from "node:fs";
 *
 * const manifest = await generateManifest("./src/api");
 * writeFileSync("./public/api-manifest.json", JSON.stringify(manifest, null, 2));
 *
 * @example
 * // app.js — use the manifest at runtime in the browser
 * import manifest from "./public/api-manifest.json" assert { type: "json" };
 * import { slothlet } from "@cldmv/slothlet";
 * import { createManifestResolver } from "#helpers/manifest-resolver";
 *
 * const api = await slothlet({
 *   loader: { files: manifest, resolve: createManifestResolver(new URL("./api/", import.meta.url)) }
 * });
 *
 * @see {@link module:@cldmv/slothlet/helpers/manifest-resolver} for the browser-safe resolver factory
 * @module @cldmv/slothlet/helpers/generate-manifest
 * @public
 */

import * as nodeFsPromises from "node:fs/promises";
import * as nodePath from "node:path";
import * as nodeUrl from "node:url";
import { SlothletError } from "#errors";
import {
	ArrayMethods,
	Arrays,
	concatLists,
	filterList,
	JSON,
	listPush,
	Map,
	mapEntries,
	MapMethods,
	Objects,
	promiseAll,
	Reflect,
	RegExpMethods,
	regExpReplace,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
	splitText,
	String,
	StringMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// Node's built-ins, as slothlet loaded: frozen copies of their members (see helpers/platform), so code that replaces one
// on Node's module object later does not run here.
const fs = Objects.freeze({ ...nodeFsPromises });
const path = Objects.freeze({ ...nodePath });
const posix = Objects.freeze({ ...nodePath.posix });
const { fileURLToPath, pathToFileURL } = nodeUrl;

/**
 * Matches any quoted `@cldmv/slothlet[/sub]` specifier — static imports, dynamic imports, and
 * the string-literal lists used by browser component init. Used to discover which of slothlet's
 * own modules the browser must be able to resolve.
 * @type {RegExp}
 */
const SLOTHLET_SPEC_RE = /["'](@cldmv\/slothlet(?:\/[^"']+)?)["']/g;

/**
 * Matches the quoted package-private specifier (`#slothlet`, `#errors`, `#helpers/config`, …) of a static or dynamic
 * import in slothlet's own source. The `imports` loop below enumerates only the wildcard `imports` keys; an exact key
 * reaches the importmap by being imported. Used by the source-scan backstop.
 * @type {RegExp}
 */
const OWN_IMPORT_SPEC_RE = /(?:\bfrom\s*|\bimport\s*\(\s*)["'](#[\w@./-]+)["']/g;

/**
 * Matches the quoted specifier of any static/dynamic import or re-export — `from "x"`, `import "x"`,
 * and `import("x")`. Used by the general graph collector to discover which packages a consumer's
 * registered API leaves pull in, so their `exports` subpaths can be resolved for the browser. (#297)
 * @type {RegExp}
 */
const IMPORT_SPEC_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g;
// A dynamic `import(`, and one whose argument is a string literal (#1233): every dynamic import must be a literal, or
// the module's importers are unknown.
const DYNAMIC_IMPORT_RE = /\bimport\s*\(/g;
const LITERAL_DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*["']/g;
// The extensions and folder forms a specifier without an extension may resolve to, checked in order.
const SPECIFIER_SUFFIXES = ["", ".mjs", ".js", ".cjs", "/index.mjs", "/index.js"];

/**
 * Default browser-served base for the `@cldmv/slothlet` package: the conventional location when
 * slothlet is installed as a dependency and node_modules is served at the web root. Override for
 * a CDN, an Electron custom protocol, or a copied/vendored path. (The repo's own browser smoke
 * test passes `"/"` instead, because there slothlet *is* the workspace served at root.)
 * @type {string}
 */
const DEFAULT_SLOTHLET_BASE = "/node_modules/@cldmv/slothlet/";

/**
 * The specifiers of slothlet's any script of the page may import: the package's main entry, the runtime a module's
 * files import `self`, `context` and `instanceID` from, and `@cldmv/slothlet/files` for the resolver a page hands
 * slothlet. Every other
 * specifier of slothlet's maps only for slothlet's own files (see {@link generateImportMap}).
 * @type {Set<string>}
 */
const PAGE_SPECIFIERS = setFrom([
	"@cldmv/slothlet",
	"@cldmv/slothlet/runtime",
	"@cldmv/slothlet/runtime/async",
	"@cldmv/slothlet/runtime/live",
	"@cldmv/slothlet/files"
]);

/**
 * Extensions treated as loadable API modules.
 * @type {Set<string>}
 */
const LOADABLE_EXTENSIONS = setFrom([".mjs", ".cjs", ".js", ".ts", ".mts", ".cts"]);

/**
 * Prefixes that mark a file as internal/non-API (slothlet convention).
 * @type {string[]}
 */
const SKIP_PREFIXES = ["__", "."];

/**
 * Check whether a filename should be included as an API file based on its
 * extension. The caller (`scanDir`) is responsible for SKIP_PREFIXES filtering
 * before invoking this — duplicating the prefix check here would be dead code.
 *
 * @param {string} filename - Bare filename including extension.
 * @returns {boolean} True if the file should be included.
 *
 * @example
 * isApiFile("math.mjs");    // true
 * isApiFile("README.md");   // false
 */
function isApiFile(filename) {
	const ext = path.extname(filename);
	return SetMethods.has(LOADABLE_EXTENSIONS, ext);
}

/**
 * Build a file entry object for the manifest.
 *
 * @param {string} relativePath - Path relative to the root dir (e.g. `"utils/format.mjs"`).
 * @returns {{ path: string, name: string, full: string }} File entry.
 *
 * @example
 * makeFileEntry("utils/format.mjs");
 * // { path: "utils/format.mjs", name: "format", full: "format.mjs" }
 */
function makeFileEntry(relativePath) {
	const full = path.basename(relativePath);
	const name = path.basename(relativePath, path.extname(relativePath));
	return { path: relativePath, name, full };
}

/**
 * Recursively scan a directory and return the manifest node for it.
 *
 * @param {string} absDir - Absolute path of the directory to scan.
 * @param {string} rootDir - Absolute path of the manifest root (used to compute relative paths).
 * @returns {Promise<{ files: Array, directories: Array }>} Manifest node.
 *
 * @example
 * const node = await scanDir("/project/src/api", "/project/src/api");
 */
async function scanDir(absDir, rootDir) {
	let entries;
	try {
		entries = await fs.readdir(absDir, { withFileTypes: true });
	} catch {
		return { files: [], directories: [] };
	}

	const files = [];
	const directories = [];

	for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
		const entry = ofList[ofIndex];
		if (ArrayMethods.some(SKIP_PREFIXES, (p) => StringMethods.startsWith(entry.name, p))) continue;

		if (entry.isFile()) {
			if (isApiFile(entry.name)) {
				const absPath = path.join(absDir, entry.name);
				const rel = regExpReplace(/\\/g, path.relative(rootDir, absPath), "/");
				listPush(files, makeFileEntry(rel));
			}
		} else if (entry.isDirectory()) {
			const absSubDir = path.join(absDir, entry.name);
			const relDir = regExpReplace(/\\/g, path.relative(rootDir, absSubDir), "/");
			const children = await scanDir(absSubDir, rootDir);
			// Only include directories that contain at least one loadable file (directly or nested)
			if (children.files.length > 0 || children.directories.length > 0) {
				listPush(directories, {
					name: entry.name,
					path: relDir,
					children
				});
			}
		}
	}

	return { files, directories };
}

/**
 * Generate a slothlet browser manifest by scanning a directory at build time.
 *
 * This is the primary entry point for producing the `manifest` object required by
 * `slothlet({ loader: { files, resolve } })`. Call this once during your build
 * step and embed the result in your browser bundle.
 *
 * @param {string} dir - Absolute or relative path to the API root directory.
 * @returns {Promise<{ files: Array<{path:string,name:string,full:string}>, directories: Array }>}
 *   Manifest object ready to pass to `slothlet()`.
 *
 * @throws {SlothletError} `FILES_FOLDER_INVALID` if `dir` is not a non-empty string.
 * @throws {SlothletError} `FILES_FOLDER_UNREADABLE` if `dir` cannot be read (missing path, permission denied); the underlying reason is surfaced in the message.
 * @throws {SlothletError} `FILES_NOT_A_FOLDER` if `dir` exists but is not a directory.
 *
 * @example
 * // Build script — produces a manifest and writes it to disk
 * import { generateManifest } from "#helpers/generate-manifest";
 * import { writeFileSync } from "node:fs";
 *
 * const manifest = await generateManifest("./src/api");
 * writeFileSync("./dist/api-manifest.json", JSON.stringify(manifest, null, 2));
 *
 * @example
 * // Vite plugin — inline manifest into the browser bundle
 * import { generateManifest } from "#helpers/generate-manifest";
 *
 * export function slothletManifestPlugin(apiDir) {
 *   return {
 *     name: "slothlet-manifest",
 *     async buildStart() {
 *       const manifest = await generateManifest(apiDir);
 *       this.emitFile({
 *         type: "asset",
 *         fileName: "slothlet-manifest.json",
 *         source: JSON.stringify(manifest)
 *       });
 *     }
 *   };
 * }
 */
async function generateManifest(dir) {
	if (!dir || typeof dir !== "string") {
		// An empty string passes `typeof === "string"` (a non-empty string wouldn't reach this throw),
		// so reporting the type alone hides the real fault; surface it as "<empty>". typeof likewise
		// reports "object" for both null and arrays, so distinguish those explicitly for an actionable
		// message — matching the syntheticName validation (#136 review).
		const received = typeof dir === "string" ? "<empty>" : dir === null ? "null" : Arrays.isArray(dir) ? "array" : typeof dir;
		throw new SlothletError("FILES_FOLDER_INVALID", { received });
	}

	const absDir = path.resolve(dir);

	// Verify it exists and is a directory before scanning
	let stat;
	try {
		stat = await fs.stat(absDir);
	} catch (err) {
		// Surface the underlying fs failure (ENOENT/EACCES/…) via {reason}: it is the key diagnostic.
		throw new SlothletError("FILES_FOLDER_UNREADABLE", { folder: absDir, reason: err.message });
	}

	if (!stat.isDirectory()) {
		throw new SlothletError("FILES_NOT_A_FOLDER", { folder: absDir });
	}

	const manifest = await scanDir(absDir, absDir);
	await annotateManifestImports(absDir, manifest);
	return manifest;
}

/**
 * Read each api file of a manifest and record, on its entry, what it imports (#1233): each relative import whose
 * specifier is a string literal and names a file of the tree, as that file's path, and — when the file carries a
 * dynamic `import()` whose argument is not a string literal, or a relative specifier that names no file of the tree —
 * that the module it belongs to has importers nothing can name. A browser has no resolve hook to record the imports
 * itself, so the manifest tells the loader what to feed the instance's import graph with.
 * @param {string} rootDir - Absolute path of the manifest root.
 * @param {{files: Array, directories: Array}} manifest - The manifest, whose entries the scan fills.
 * @returns {Promise<void>}
 * @private
 *
 * @example
 * await annotateManifestImports("/project/src/api", manifest);
 * manifest.files[0].imports; // ["utils/format.mjs"]
 */
async function annotateManifestImports(rootDir, manifest) {
	const files = new Set();
	const entries = [];
	const walk = (node) => {
		for (let i = 0, filesList = node.files ?? []; i < filesList.length; i++) {
			const file = filesList[i];
			SetMethods.add(files, file.path);
			listPush(entries, file);
		}
		for (let i = 0, dirs = node.directories ?? []; i < dirs.length; i++) walk(dirs[i].children ?? dirs[i]);
	};
	walk(manifest);
	for (let i = 0; i < entries.length; i++) await recordFileImports(rootDir, entries[i], files);
}

/**
 * Read one api file and record on its manifest entry what it imports (see {@link annotateManifestImports}).
 * @param {string} rootDir - Absolute path of the manifest root.
 * @param {{path: string}} entry - The file's manifest entry, whose `imports` the scan fills.
 * @param {Set<string>} files - The paths of every file of the tree.
 * @returns {Promise<void>}
 * @private
 */
async function recordFileImports(rootDir, entry, files) {
	let source;
	try {
		source = await fs.readFile(path.join(rootDir, entry.path), "utf8");
	} catch {
		// A file the scan cannot read says nothing about what it imports: its importers are unknown (#1233).
		entry.unknownImports = true;
		entry.imports = [];
		return;
	}
	// The scan reads code, not prose: a comment that mentions an import (a doc's `import()` example) is none, and
	// counting it would leave the module's importers unknown though its imports are all literal (#1233). Strings
	// stay: a specifier lives in one, and an import-shaped piece of text inside one can only add an edge, never
	// drop one.
	source = stripComments(source);
	const imports = setFrom([]);
	IMPORT_SPEC_RE.lastIndex = 0;
	for (let match = RegExpMethods.exec(IMPORT_SPEC_RE, source); match !== null; match = RegExpMethods.exec(IMPORT_SPEC_RE, source)) {
		const resolved = resolveTreeSpecifier(entry.path, match[1], files);
		if (resolved !== null) SetMethods.add(imports, resolved);
		else if (isTreeSpecifier(match[1])) entry.unknownImports = true;
	}
	// A dynamic import whose argument is not a string literal names nothing a scan can resolve (#1233): every
	// `import(` must be one a literal matched, or the module's importers are unknown.
	const dynamicImports = countMatches(DYNAMIC_IMPORT_RE, source);
	if (dynamicImports > countMatches(LITERAL_DYNAMIC_IMPORT_RE, source)) entry.unknownImports = true;
	entry.imports = setToArray(imports);
}

/**
 * A source with its comments blanked, its strings and template literals kept whole (see
 * {@link recordFileImports}). A `//` or `/*` inside a string or a template is text, and an escaped quote inside a
 * string closes nothing. Regex literals are read as code: one holding the two characters `//` or `/*` in a row is
 * read as a comment's start — a file that carries one would have its importers unknown rather than an import
 * missed, which is the safe side of the mistake.
 * @param {string} source - The file's source.
 * @returns {string} The source, its comments blanked.
 * @private
 */
function stripComments(source) {
	let out = "";
	let i = 0;
	while (i < source.length) {
		const ch = source[i];
		const next = source[i + 1];
		if (ch === "/" && next === "/") {
			while (i < source.length && source[i] !== "\n") i++;
			continue;
		}
		if (ch === "/" && next === "*") {
			i += 2;
			while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
			i += 2;
			out += " ";
			continue;
		}
		if (ch === "'" || ch === '"' || ch === "`") {
			const quote = ch;
			out += ch;
			i++;
			while (i < source.length) {
				if (source[i] === "\\") {
					out += source[i] + (source[i + 1] ?? "");
					i += 2;
					continue;
				}
				out += source[i];
				i++;
				if (source[i - 1] === quote) break;
			}
			continue;
		}
		out += ch;
		i++;
	}
	return out;
}

/**
 * The specifiers a scan resolves against the tree: relative ones (`./x`, `../x`) and root-relative ones (`/x`). A
 * package's or another bare specifier names no file of the tree and neither resolves nor makes the importers unknown.
 * @param {string} specifier - The specifier as written.
 * @returns {boolean} True when the specifier is one of the tree's.
 * @private
 */
function isTreeSpecifier(specifier) {
	return (
		StringMethods.startsWith(specifier, "./") || StringMethods.startsWith(specifier, "../") || StringMethods.startsWith(specifier, "/")
	);
}

/**
 * Resolve one of the tree's specifiers to the file of the tree it names (see {@link isTreeSpecifier}). A relative
 * path that escapes the tree (`../../x`) names no file the loader loads and neither resolves nor makes the importers
 * unknown.
 * @param {string} fromPath - The importing file's path, relative to the manifest root.
 * @param {string} specifier - The specifier as written.
 * @param {Set<string>} files - The paths of every file of the tree.
 * @returns {string|null} The file's path relative to the manifest root, or null when it names none.
 * @private
 */
function resolveTreeSpecifier(fromPath, specifier, files) {
	if (!isTreeSpecifier(specifier)) return null;
	const base = StringMethods.startsWith(specifier, "/") ? "" : posix.dirname(fromPath);
	const joined = posix.normalize(posix.join(base, specifier));
	if (StringMethods.startsWith(joined, "../")) return null;
	for (let i = 0; i < SPECIFIER_SUFFIXES.length; i++) {
		const candidate = `${joined}${SPECIFIER_SUFFIXES[i]}`;
		if (SetMethods.has(files, candidate)) return candidate;
	}
	return null;
}

/**
 * How many times a pattern's matches a text carries.
 * @param {RegExp} pattern - The pattern, global.
 * @param {string} text - The text.
 * @returns {number} The match count.
 * @private
 */
function countMatches(pattern, text) {
	let count = 0;
	pattern.lastIndex = 0;
	for (let match = RegExpMethods.exec(pattern, text); match !== null; match = RegExpMethods.exec(pattern, text)) count++;
	return count;
}

/**
 * Resolve the slothlet package root from this module's own location.
 *
 * `generate-manifest.mjs` always sits at `<root>/{src|dist}/lib/helpers/generate-manifest.mjs`,
 * so the package root is exactly three directories up regardless of the dev (`src`) or published
 * (`dist`) layout. (`@cldmv/slothlet/package.json` is not exported, so it can't be resolved.)
 *
 * @returns {string} Absolute path to the slothlet package root.
 */
function slothletPackageRoot() {
	return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
}

/**
 * Collect the full set of `@cldmv/slothlet[/sub]` specifiers the browser importmap must cover.
 *
 * Three sources, unioned so the map mirrors slothlet's public export surface: (1) declared flat entry points from package.json `exports` — so
 * every flat (non-wildcard) public module specifier a consumer can import resolves via the importmap, including public aggregators that
 * slothlet's own internals never import directly (notably the bare `@cldmv/slothlet/runtime`, whose
 * `/runtime/async` + `/runtime/live` variants are the only ones internally referenced); (2) a per-file
 * enumeration of every wildcard `exports` and `imports` directory (`#helpers/*`, `#handlers/*`, …) so EVERY
 * such subpath gets an entry by construction — not just the modules slothlet itself imports, so a browser can
 * never hit a wildcard endpoint the map lacks; and (3) a recursive source scan as a backstop for any
 * imported specifier the first two miss, which is how the exact `imports` keys (`#slothlet`, `#errors`, …) get in. i18n locales are handled separately — they are dynamic-template imports the
 * static scan can't see, and are enumerated separately from the languages directory. Inclusion here is about
 * specifier resolution, not runtime compatibility — some public exports (e.g. `typegen`) are
 * Node-only and won't execute in a browser even though their specifier resolves. JSON exports (the
 * module-manifest schema) are tooling-only and excluded too — they aren't browser module imports. (#137)
 *
 * @param {string} root - The slothlet package root (holds package.json and the shipped source).
 * @returns {Promise<Set<string>>} The set of bare specifiers, always including `@cldmv/slothlet` and
 *   its flat (non-wildcard) public exports.
 */
async function collectSlothletSpecifiers(root) {
	const specifiers = setFrom(["@cldmv/slothlet"]);

	// Seed slothlet's declared public entry points from package.json `exports`, so the importmap
	// always resolves every flat (non-wildcard) public module specifier — including public aggregators like the
	// bare `@cldmv/slothlet/runtime` that internals never import directly, which the source scan below
	// would otherwise miss (or pick up only fragilely from a doc comment that minification strips).
	const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
	for (let ofIndex = 0, ofList = Objects.keys(pkg.exports); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		// Skip wildcard patterns here (every file under them is enumerated per-file just below) and
		// non-module entries (the exported JSON schema is tooling-only, not a browser module import); i18n locales are enumerated separately.
		if (StringMethods.includes(key, "*") || StringMethods.endsWith(key, ".json")) continue;
		SetMethods.add(specifiers, key === "." ? "@cldmv/slothlet" : `@cldmv/slothlet${StringMethods.slice(key, 1)}`);
	}

	// Enumerate every wildcard module-export directory so EVERY exported subpath gets an importmap
	// entry by construction — guaranteeing a browser can resolve any wildcard endpoint, even modules
	// slothlet's own source never imports. (i18n locales are enumerated in generateImportMap; the
	// JSON schema export isn't a browser module.)
	for (let ofIndex = 0, ofList = Objects.entries(pkg.exports); ofIndex < ofList.length; ofIndex++) {
		const ofEntry = ofList[ofIndex],
			key = ofEntry[0],
			value = ofEntry[1];
		if (!StringMethods.includes(key, "*") || StringMethods.startsWith(key, "./i18n/language/")) continue;
		const specPrefix = splitText(`@cldmv/slothlet${StringMethods.slice(key, 1)}`, "*")[0]; // bare-specifier prefix for this namespace (text before the wildcard)
		// Every "*.mjs" filesystem target this export declares (dev `src/` + published `dist/`).
		const targets = [];
		(function collectTargets(v) {
			if (typeof v === "string") {
				if (StringMethods.includes(v, "*") && StringMethods.endsWith(v, ".mjs")) listPush(targets, v);
			} else if (v && typeof v === "object") {
				for (let ofIndex = 0, ofList = Objects.values(v); ofIndex < ofList.length; ofIndex++) {
					const child = ofList[ofIndex];
					collectTargets(child);
				}
			}
		})(value);
		for (let ofIndex = 0, ofList = targets; ofIndex < ofList.length; ofIndex++) {
			const tmpl = ofList[ofIndex];
			const star = StringMethods.indexOf(tmpl, "*");
			const dirRel = StringMethods.slice(tmpl, 0, star);
			const suffix = StringMethods.slice(tmpl, star + 1);
			let files;
			try {
				files = await fs.readdir(path.join(root, dirRel), { recursive: true });
			} catch {
				continue; // target dir absent in this layout (e.g. src/ missing in a published install)
			}
			for (let ofIndex = 0, ofList = files; ofIndex < ofList.length; ofIndex++) {
				const f = ofList[ofIndex];
				const norm = regExpReplace(/\\/g, String(f), "/");
				if (StringMethods.endsWith(norm, suffix)) SetMethods.add(specifiers, specPrefix + StringMethods.slice(norm, 0, -suffix.length));
			}
		}
	}

	// Enumerate the package `imports` field the same way. Internal-only modules (`#handlers/*`,
	// `#factories/*`) are no longer public exports, but slothlet's own browser code still imports
	// them by their `#`-prefixed specifier — which the page's importmap must resolve. Browsers accept
	// `#`-prefixed importmap keys, so the literal `#handlers/<name>` string becomes the map key.
	for (let ofIndex = 0, ofList = Objects.entries(pkg.imports ?? {}); ofIndex < ofList.length; ofIndex++) {
		const ofEntry = ofList[ofIndex],
			key = ofEntry[0],
			value = ofEntry[1];
		if (!StringMethods.includes(key, "*")) continue;
		const specPrefix = splitText(key, "*")[0]; // e.g. "#handlers/" — the literal importmap-key prefix
		const targets = [];
		(function collectTargets(v) {
			if (typeof v === "string") {
				if (StringMethods.includes(v, "*") && StringMethods.endsWith(v, ".mjs")) listPush(targets, v);
			} else if (v && typeof v === "object") {
				for (let ofIndex = 0, ofList = Objects.values(v); ofIndex < ofList.length; ofIndex++) {
					const child = ofList[ofIndex];
					collectTargets(child);
				}
			}
		})(value);
		for (let ofIndex = 0, ofList = targets; ofIndex < ofList.length; ofIndex++) {
			const tmpl = ofList[ofIndex];
			const star = StringMethods.indexOf(tmpl, "*");
			const dirRel = StringMethods.slice(tmpl, 0, star);
			const suffix = StringMethods.slice(tmpl, star + 1);
			let files;
			try {
				files = await fs.readdir(path.join(root, dirRel), { recursive: true });
			} catch {
				continue; // target dir absent in this layout (e.g. src/ missing in a published install)
			}
			for (let ofIndex = 0, ofList = files; ofIndex < ofList.length; ofIndex++) {
				const f = ofList[ofIndex];
				const norm = regExpReplace(/\\/g, String(f), "/");
				if (StringMethods.endsWith(norm, suffix)) SetMethods.add(specifiers, specPrefix + StringMethods.slice(norm, 0, -suffix.length));
			}
		}
	}

	// Backstop: scan slothlet's shipped source for any imported `@cldmv/slothlet` specifier the
	// export-driven steps above didn't add (defense-in-depth for an unusual export shape).
	const SKIP_DIRS = setFrom(["node_modules", "types", "coverage", "tmp", "tests", "api_tests", ".git", "docs"]);
	async function scan(dir) {
		// Fail loud: slothlet's own package files are always present/readable, so an fs error here
		// means a corrupted install — surfacing it beats emitting a silently incomplete importmap.
		const entries = await fs.readdir(dir, { withFileTypes: true });
		for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
			const e = ofList[ofIndex];
			if (e.isDirectory()) {
				if (!SetMethods.has(SKIP_DIRS, e.name) && !StringMethods.startsWith(e.name, ".")) await scan(path.join(dir, e.name));
			} else if (RegExpMethods.exec(/\.(mjs|cjs|js)$/, e.name) !== null) {
				const src = await fs.readFile(path.join(dir, e.name), "utf8");
				let m;
				SLOTHLET_SPEC_RE.lastIndex = 0;
				while ((m = RegExpMethods.exec(SLOTHLET_SPEC_RE, src))) {
					const spec = m[1];
					// Ignore doc-comment fragments — only add resolvable subpaths (no glob/placeholder/
					// trailing-slash/empty segment), so the scan can't inject junk or trigger DEP0155.
					if (StringMethods.startsWith(spec, "@cldmv/slothlet/i18n/language/")) continue;
					if (RegExpMethods.exec(/[*<>]|\.\.\.|\/$/, spec) !== null || ArrayMethods.some(splitText(spec, "/"), (s) => s === "")) continue;
					SetMethods.add(specifiers, spec);
				}
				OWN_IMPORT_SPEC_RE.lastIndex = 0;
				while ((m = RegExpMethods.exec(OWN_IMPORT_SPEC_RE, src))) SetMethods.add(specifiers, m[1]);
			}
		}
	}
	await scan(root);
	return specifiers;
}

/**
 * Where a browser loads one of slothlet's `#`-specifiers that has a file of its own for the `browser` condition
 * (`#helpers/platform`, #1034): that file, from the same tree (`src/` under `slothlet-dev`, `dist/` otherwise) Node
 * resolved the specifier to. `import.meta.resolve` here runs under Node's conditions, which pick the Node file.
 * Every other specifier is where Node resolved it.
 * @param {object} pkg - Slothlet's package.json.
 * @param {string} spec - The specifier.
 * @param {string} root - Slothlet's package root.
 * @param {string} resolved - Where Node resolved it (a `file:` URL).
 * @returns {string} The `file:` URL a browser loads.
 * @private
 */
function browserTarget(pkg, spec, root, resolved) {
	const entry = pkg.imports?.[spec];
	if (entry === null || typeof entry !== "object") return resolved;
	const relative = regExpReplace(/\\/g, path.relative(root, fileURLToPath(resolved)), "/");
	const branch = StringMethods.startsWith(relative, "src/") && entry["slothlet-dev"] ? entry["slothlet-dev"] : entry;
	return typeof branch.browser === "string" ? pathToFileURL(path.join(root, branch.browser)).href : resolved;
}

/**
 * Generate the browser importmap for slothlet's OWN modules.
 *
 * In a browser, slothlet's internal imports (`@cldmv/slothlet`, `#helpers/*`, …)
 * are static and resolved by the page's importmap **before slothlet runs** — they cannot route
 * through `loader.resolve` (which only governs API-leaf loads). This produces that
 * importmap from slothlet's public export surface so consumers never hand-roll it.
 *
 * Each specifier is resolved via `import.meta.resolve`, which automatically picks the dev
 * (`slothlet-dev` → `src/`) or published (`default` → `dist/`) files based on the conditions of
 * the build process — then rebased onto `base` (where the package is served).
 *
 * Slothlet's own files are slothlet's: `imports` maps only what any script of the page may import (the main entry,
 * the runtime and the manifest resolver), and every other specifier of slothlet's is mapped under `scopes`, for
 * slothlet's own files alone (its code folders and entry files under `base`). An api file, or any other
 * script, importing one of them by its specifier fails to resolve it. Inline the whole object, `scopes` included.
 *
 * @param {string} [base="/node_modules/@cldmv/slothlet/"] - URL/path prefix where the
 *   `@cldmv/slothlet` package is served in the browser. Defaults to the conventional node_modules
 *   location; override with a CDN URL, an Electron protocol path, or `"/"` when the package is
 *   served at the web root.
 * @returns {Promise<{ imports: Object<string,string>, scopes: Object<string, Object<string,string>> }>} An importmap
 *   object ready to inline as `<script type="importmap">`.
 */
async function generateImportMap(base = DEFAULT_SLOTHLET_BASE) {
	const served = StringMethods.endsWith(String(base), "/") ? String(base) : `${base}/`;
	const root = slothletPackageRoot();
	const imports = {};
	// Slothlet's own specifiers, for its own files (see PAGE_SPECIFIERS).
	const own = {};
	// Where slothlet's own files are served: a code folder (`src/`, `dist/`) or an entry file, per mapped file.
	const ownFiles = new Set();
	const place = (spec, rel) => {
		(SetMethods.has(PAGE_SPECIFIERS, spec) ? imports : own)[spec] = served + rel;
		SetMethods.add(
			ownFiles,
			StringMethods.includes(rel, "/") ? `${served}${StringMethods.slice(rel, 0, StringMethods.indexOf(rel, "/") + 1)}` : served + rel
		);
	};

	const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
	for (const spec of setValues(await collectSlothletSpecifiers(root))) {
		let resolved;
		try {
			resolved = browserTarget(pkg, spec, root, import.meta.resolve(spec));
			// An export can resolve at spec level while its target file is absent from the install
			// (#209 — `./devcheck` pointed at a file the `files` whitelist didn't ship). Verify the
			// target exists so a generated importmap never carries a URL that 404s by construction.
			await fs.access(fileURLToPath(resolved));
		} catch {
			// A scanned token that isn't actually a resolvable subpath (e.g. a docs/comment
			// fragment), or a declared export whose target file doesn't exist in this layout —
			// skip it rather than fail the whole importmap (or emit a dead entry).
			continue;
		}
		const rel = regExpReplace(/\\/g, path.relative(root, fileURLToPath(resolved)), "/");
		place(spec, rel);
	}

	// i18n locales arrive via dynamic import("@cldmv/slothlet/i18n/language/<lang>.json") — a
	// template the static scan can't see — so enumerate every shipped locale explicitly.
	try {
		const sampleDir = path.dirname(fileURLToPath(import.meta.resolve("@cldmv/slothlet/i18n/language/en-us.json")));
		for (
			let ofIndex = 0, ofList = filterList(await fs.readdir(sampleDir), (n) => StringMethods.endsWith(n, ".json"));
			ofIndex < ofList.length;
			ofIndex++
		) {
			const f = ofList[ofIndex];
			const rel = regExpReplace(/\\/g, path.relative(root, path.join(sampleDir, f)), "/");
			place(`@cldmv/slothlet/i18n/language/${f}`, rel);
		}
	} catch {
		// No locales resolvable (unexpected) — importmap is still valid without them.
	}

	// The optional @cldmv/slothlet-i18n pack ships the non-base locales. When it's installed, enumerate
	// its locale dir too so a browser resolves `@cldmv/slothlet-i18n/language/<lang>.json`; it's served
	// from a sibling package location derived from `base`.
	try {
		const packRoot = path.dirname(fileURLToPath(import.meta.resolve("@cldmv/slothlet-i18n/package.json")));
		// Swap the final `@cldmv/slothlet` segment for the pack, preserving any `@version` suffix so a
		// versioned CDN base (e.g. .../@cldmv/slothlet@3/) maps to .../@cldmv/slothlet-i18n@3/ not the slothlet base.
		const packBase = regExpReplace(/@cldmv\/slothlet(@[^/]+)?\/$/, served, "@cldmv/slothlet-i18n$1/");
		// Only enumerate pack locales when the swap actually fired — i.e. `base` ended with the
		// `@cldmv/slothlet` segment. For a custom base served elsewhere (e.g. at "/") the replace is a
		// no-op and packBase would point back into the slothlet base; emit nothing rather than wrong
		// entries (the consumer can supply a pack base explicitly).
		if (packBase !== served) {
			for (
				let ofIndex = 0, ofList = filterList(await fs.readdir(path.join(packRoot, "languages")), (n) => StringMethods.endsWith(n, ".json"));
				ofIndex < ofList.length;
				ofIndex++
			) {
				const f = ofList[ofIndex];
				imports[`@cldmv/slothlet-i18n/language/${f}`] = `${packBase}languages/${f}`;
			}
		}
	} catch {
		// Pack not installed — its locale entries are simply absent (core stays English-only).
	}

	const scopes = {};
	for (let ofIndex = 0, ofList = ArrayMethods.sort(setToArray(ownFiles)); ofIndex < ofList.length; ofIndex++) {
		const prefix = ofList[ofIndex];
		scopes[prefix] = { ...own };
	}
	return { imports, scopes };
}

/**
 * File extensions a browser importmap can point at — ES module JavaScript only. `.cjs` (CommonJS),
 * `.json`, `.node`, `.wasm`, and type stubs are excluded: they either can't load as an ESM import in
 * the browser or aren't module imports at all.
 * @param {string} rel - A target path (relative or bare filename).
 * @returns {boolean} True if `rel` names a browser-loadable ES module.
 */
function isBrowserModuleTarget(rel) {
	return RegExpMethods.exec(/\.(mjs|js)$/, rel) !== null;
}

/**
 * Extract the bare package name from an import specifier.
 *
 * `"@scope/pkg/sub/x" → "@scope/pkg"`, `"pkg/sub" → "pkg"`, `"pkg" → "pkg"`. Returns `null` for
 * anything that isn't a bare package specifier — relative (`./`, `../`), absolute (`/`), package-
 * internal (`#imports`), or protocol-qualified (`node:`, `data:`, `http:`) — since none of those
 * resolve to a package whose `exports` we'd expand.
 *
 * @param {string} spec - The specifier as written in source.
 * @returns {string|null} The package name, or `null` if `spec` is not a bare package specifier.
 */
function packageNameOf(spec) {
	if (!spec || RegExpMethods.exec(/^[./#]/, spec) !== null || StringMethods.includes(spec, ":")) return null;
	const parts = splitText(spec, "/");
	if (StringMethods.startsWith(spec, "@")) return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
	return parts[0];
}

/**
 * Pick the browser-appropriate target from an `exports`/`imports` value, resolving condition objects.
 *
 * Prefers `browser` → `import` → `module` → `default`, and deliberately ignores `node`/`require`
 * conditions: the importmap is for the browser, and a CommonJS (`require`) target can't load as an
 * ESM import there. Recurses through nested condition objects and array fallbacks (Node's ordered
 * fallback form), returning the first browser-loadable string it finds.
 *
 * @param {string|object|Array|null} value - An `exports`/`imports` entry value.
 * @returns {string|null} A relative target string (e.g. `"./src/lib/errors.mjs"`), or `null`.
 */
function pickBrowserTarget(value) {
	if (value == null) return null;
	if (typeof value === "string") return value;
	if (Arrays.isArray(value)) {
		for (let ofIndex = 0, ofList = value; ofIndex < ofList.length; ofIndex++) {
			const v = ofList[ofIndex];
			const t = pickBrowserTarget(v);
			if (t) return t;
		}
		return null;
	}
	if (typeof value === "object") {
		for (let ofIndex = 0, ofList = ["browser", "import", "module", "default"]; ofIndex < ofList.length; ofIndex++) {
			const cond = ofList[ofIndex];
			if (Objects.hasOwn(value, cond)) {
				const t = pickBrowserTarget(value[cond]);
				if (t) return t;
			}
		}
	}
	return null;
}

/**
 * Collect the exact importmap subpath keys for ANY package from its `package.json` `exports`.
 *
 * The package-agnostic counterpart to {@link collectSlothletSpecifiers}: given a package's root
 * directory, read its `exports` map and return the bare specifier → relative-target pairs a browser
 * importmap needs. Import maps do plain prefix substitution and never consult a package's `exports`,
 * so a subpath the `exports` map *redirects* (`@scope/pkg/errors` → `./src/lib/errors.mjs`) 404s
 * unless the importmap carries that exact key. This produces those keys.
 *
 * Handles the same shapes the self-collector does, generalized: the package root (`.`), flat
 * (non-wildcard) subpaths, wildcard directories (`./x/*` → every module file under the declared
 * target dir), conditional `exports` (via {@link pickBrowserTarget} — browser/import/default, never
 * node/require), and the string-exports and conditions-only (`.` sugar) forms. Only ES-module
 * targets are emitted (see {@link isBrowserModuleTarget}); a package with no `exports` (or an
 * unreadable `package.json`) yields an empty map — the prefix map already covers those.
 *
 * The returned targets are the paths the `exports` map itself declares, so the caller rebases them
 * onto wherever the package is served — no `import.meta.resolve` (which resolves from slothlet's own
 * scope, not the consumer's) is involved.
 *
 * @param {string} packageRoot - Absolute path to the package's root (the dir holding its package.json).
 * @returns {Promise<Map<string,string>>} Map of bare specifier → target path relative to `packageRoot`.
 * @public
 */
async function collectPackageSpecifiers(packageRoot) {
	const out = new Map();
	let pkg;
	try {
		pkg = JSON.parse(await fs.readFile(path.join(packageRoot, "package.json"), "utf8"));
	} catch {
		return out; // no readable package.json → nothing to expand
	}
	const name = pkg.name;
	if (!name || !pkg.exports) return out;

	// Normalize `exports` to subpath-keyed entries. A bare string, or a conditions-only object (no
	// "." keys, e.g. `{ import, require }`), is sugar for the package root (".").
	const field = pkg.exports;
	let entries;
	if (typeof field === "string") entries = [[".", field]];
	else entries = ArrayMethods.some(Objects.keys(field), (k) => StringMethods.startsWith(k, ".")) ? Objects.entries(field) : [[".", field]];

	for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
		const ofEntry = ofList[ofIndex],
			key = ofEntry[0],
			value = ofEntry[1];
		if (!StringMethods.startsWith(key, ".")) continue; // only subpath keys (conditions inside are handled by pickBrowserTarget)
		if (StringMethods.includes(key, "*")) {
			const tmpl = pickBrowserTarget(value);
			// Only enumerate wildcard templates that end in a module extension (the common `./x/*.mjs`
			// shape) — that keeps the suffix non-empty for the slice below and skips non-module targets.
			if (!tmpl || !StringMethods.includes(tmpl, "*")) continue;
			const star = StringMethods.indexOf(tmpl, "*");
			const suffix = StringMethods.slice(tmpl, star + 1);
			if (!isBrowserModuleTarget(suffix)) continue;
			const specPrefix = splitText(key === "./*" ? `${name}/` : `${name}${StringMethods.slice(key, 1)}`, "*")[0];
			const dirRel = regExpReplace(/^\.\//, StringMethods.slice(tmpl, 0, star), "");
			let files;
			try {
				files = await fs.readdir(path.join(packageRoot, dirRel), { recursive: true });
			} catch {
				continue; // declared wildcard dir absent in this layout — skip
			}
			for (let ofIndex = 0, ofList = files; ofIndex < ofList.length; ofIndex++) {
				const f = ofList[ofIndex];
				const norm = regExpReplace(/\\/g, String(f), "/");
				if (StringMethods.endsWith(norm, suffix))
					MapMethods.set(out, specPrefix + StringMethods.slice(norm, 0, -suffix.length), dirRel + norm);
			}
		} else {
			const tmpl = pickBrowserTarget(value);
			if (!tmpl || !isBrowserModuleTarget(tmpl)) continue;
			MapMethods.set(out, key === "." ? name : `${name}${StringMethods.slice(key, 1)}`, regExpReplace(/^\.\//, tmpl, ""));
		}
	}
	return out;
}

/**
 * Resolve a package's root directory by the Node `node_modules` lookup, starting from `fromDir`.
 *
 * Ascends from `fromDir` checking `<dir>/node_modules/<name>/package.json` at each level — the
 * standard resolution a browser build's consumer tree follows — and returns the first match. Purely
 * filesystem-based (no `import.meta.resolve`), so it resolves the *consumer's* packages rather than
 * slothlet's own dependency scope.
 *
 * @param {string} name - Bare package name (e.g. `"@scope/pkg"`).
 * @param {string} fromDir - Absolute directory to begin the ascent from (the consumer's API dir).
 * @returns {Promise<string|null>} Absolute package root, or `null` if not found in any ancestor.
 */
async function resolvePackageRoot(name, fromDir) {
	let dir = path.resolve(fromDir);
	for (;;) {
		const candidate = Reflect.apply(path.join, path, concatLists([dir, "node_modules"], splitText(name, "/")));
		try {
			if ((await fs.stat(path.join(candidate, "package.json"))).isFile()) return candidate;
		} catch {
			/* not here — keep ascending */
		}
		const parent = path.dirname(dir);
		if (parent === dir) return null;
		dir = parent;
	}
}

/**
 * Scan a consumer's registered API directory for the bare package specifiers its leaves import.
 *
 * Recursively reads every module file under `apiDir` (skipping `node_modules` and dot/`__` entries)
 * and collects the specifier of every static/dynamic import and re-export. This is how the general
 * collector discovers *which* third-party packages are in the browser module graph — the registered
 * API leaves are exactly the code the browser will load and whose imports it must resolve.
 *
 * @param {string} apiDir - Absolute path to the consumer's API root directory.
 * @returns {Promise<Set<string>>} The set of specifiers as written in source.
 */
async function scanApiDirSpecifiers(apiDir) {
	const specs = new Set();
	async function walk(dir) {
		let entries;
		try {
			entries = await fs.readdir(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
			const e = ofList[ofIndex];
			if (ArrayMethods.some(SKIP_PREFIXES, (p) => StringMethods.startsWith(e.name, p))) continue;
			const abs = path.join(dir, e.name);
			if (e.isDirectory()) {
				if (e.name !== "node_modules") await walk(abs);
			} else if (RegExpMethods.exec(/\.(mjs|cjs|js|mts|cts|ts)$/, e.name) !== null) {
				const src = await fs.readFile(abs, "utf8");
				let m;
				IMPORT_SPEC_RE.lastIndex = 0;
				while ((m = RegExpMethods.exec(IMPORT_SPEC_RE, src))) SetMethods.add(specs, m[1]);
			}
		}
	}
	await walk(path.resolve(apiDir));
	return specs;
}

/**
 * Build the importmap entries for every third-party package in the consumer's API module graph.
 *
 * Discovers the packages the registered API leaves import ({@link scanApiDirSpecifiers}), resolves
 * each from the consumer tree ({@link resolvePackageRoot}), expands its `exports`
 * ({@link collectPackageSpecifiers}), and rebases the targets onto where that package is served
 * (`packagesBase` + package name). Slothlet's own specifiers are skipped here — they're covered by
 * the focused collector under `base`. Every entry is verified to exist on disk so a generated
 * importmap never carries a URL that 404s by construction. Packages that don't resolve from the
 * consumer tree, or expose no `exports`, are left to the page's prefix map. (#297)
 *
 * @param {string} apiDir - Absolute or relative path to the consumer's API root directory.
 * @param {string} packagesBase - URL/path prefix where sibling packages are served (ends with `/`).
 * @returns {Promise<Object<string,string>>} Bare specifier → served URL for each resolvable subpath.
 */
async function collectGraphImports(apiDir, packagesBase) {
	const imports = {};
	const absApiDir = path.resolve(apiDir);
	const names = new Set();
	for (const spec of setValues(await scanApiDirSpecifiers(absApiDir))) {
		const name = packageNameOf(spec);
		// slothlet's own surface is emitted by generateImportMap under base — don't double-map it.
		if (!name || name === "@cldmv/slothlet") continue;
		SetMethods.add(names, name);
	}
	for (const name of setValues(names)) {
		const root = await resolvePackageRoot(name, absApiDir);
		if (!root) continue; // not resolvable from the consumer tree — leave to the prefix map
		const pkgBase = `${packagesBase}${name}/`;
		for (const ofEntry of mapEntries(await collectPackageSpecifiers(root))) {
			const spec = ofEntry[0],
				relTarget = ofEntry[1];
			try {
				await fs.access(path.join(root, relTarget));
			} catch {
				continue; // declared target missing on disk — never emit a dead entry
			}
			imports[spec] = pkgBase + relTarget;
		}
	}
	return imports;
}

/**
 * Derive where sibling packages are served from `base`.
 *
 * Sibling packages sit next to `@cldmv/slothlet` under a shared root — a `node_modules` root served
 * at the web root, or a CDN root (`https://cdn/@cldmv/slothlet@3/` → `https://cdn/`). Strip the
 * trailing `@cldmv/slothlet[@version]/` segment to get that root. When `base` isn't the
 * standard package layout (e.g. slothlet served at `"/"`), fall back to the conventional
 * `"/node_modules/"` root.
 *
 * @param {string} base - The normalized (trailing-slash) `base`.
 * @returns {string} The served base for sibling packages (ends with `/`).
 */
function derivePackagesBase(base) {
	const stripped = regExpReplace(/@cldmv\/slothlet(@[^/]+)?\/$/, base, "");
	return stripped !== base ? stripped : "/node_modules/";
}

/**
 * Generate everything the browser needs to run slothlet, in one build-time call.
 *
 * Returns both halves of a browser-mode setup:
 * - `manifest` — the API-directory listing passed to `slothlet({ loader: { files } })` (replaces the
 *   filesystem `readdir` slothlet uses in Node).
 * - `importmap` — the `<script type="importmap">` content that lets the browser resolve slothlet's
 *   own module graph AND the third-party packages the registered API leaves import.
 *
 * Run this in your build step (or, for Electron, in the main process) and send both to the
 * renderer: inline `importmap` into the page's importmap script tag, and pass `manifest` (plus a
 * `loader.resolve` for your API base) to `slothlet()`.
 *
 * The importmap covers two surfaces. First, slothlet's own modules (rebased onto `base`).
 * Second — and this is what the registered API leaves need — the **exact `exports` subpaths** of the
 * other packages in the browser graph: the generator scans the `apiDir` leaves for the packages they
 * import, reads each package's `package.json` `exports`, and emits the redirected subpath keys a
 * plain prefix map can't produce (`@scope/ext/errors` → `…/@scope/ext/src/lib/errors.mjs`). Without
 * these, a subpath the `exports` map redirects resolves to a literal URL and 404s in the browser, so
 * consumers previously hand-maintained allowlists. Those sibling packages are served next to
 * `@cldmv/slothlet` under a base **derived** from `base` (its node_modules/CDN parent). (#297)
 *
 * @param {string} apiDir - Absolute or relative path to the API root directory.
 * @param {object} [options] - Options.
 * @param {string} [options.base="/node_modules/@cldmv/slothlet/"] - URL/path prefix where
 *   the `@cldmv/slothlet` package is served in the browser. Defaults to the conventional
 *   node_modules location (slothlet installed as a dependency, node_modules served at the web
 *   root). Override with a CDN URL, an Electron protocol path, or `"/"` when the package is served
 *   at the web root.
 * @returns {Promise<{ manifest: { files: Array, directories: Array }, importmap: { imports: Object<string,string>, scopes: Object<string, Object<string,string>> } }>}
 *   The API manifest and slothlet's own browser importmap (see {@link generateImportMap} for its `scopes`).
 *
 * @throws {SlothletError} `FILES_BASE_INVALID` if `options.base` is provided but is not a string.
 *
 * @example
 * // Build step — slothlet installed in node_modules (default base), ship both to the renderer.
 * import { generateBrowserAssets } from "#helpers/generate-manifest";
 * const { manifest, importmap } = await generateBrowserAssets("./src/api");
 * // → inline importmap: `<script type="importmap">${JSON.stringify(importmap)}</script>`
 * // → pass manifest to slothlet({ loader: { files, resolve } })
 *
 * @example
 * // Override the base for a CDN (or "/" when the package is served at the web root).
 * const { manifest, importmap } = await generateBrowserAssets("./src/api", {
 *   base: "https://cdn.example.com/@cldmv/slothlet@3/"
 * });
 */
async function generateBrowserAssets(apiDir, options = {}) {
	const { base = DEFAULT_SLOTHLET_BASE } = options;
	if (typeof base !== "string") {
		throw new SlothletError("FILES_BASE_INVALID", { received: typeof base });
	}
	// Sibling packages sit next to @cldmv/slothlet under a shared served root, derived from base.
	const prefix = StringMethods.endsWith(base, "/") ? base : `${base}/`;
	const packagesBase = derivePackagesBase(prefix);
	const unpacked1 = await promiseAll([generateManifest(apiDir), generateImportMap(base), collectGraphImports(apiDir, packagesBase)]),
		manifest = unpacked1[0],
		importmap = unpacked1[1],
		graphImports = unpacked1[2];
	// Merge the consumer graph's third-party subpath keys under the slothlet map. Slothlet's own
	// entries win on any collision (the graph collector already skips `@cldmv/slothlet`, so there are none).
	importmap.imports = { ...graphImports, ...importmap.imports };
	return { manifest, importmap };
}

export { generateManifest, generateBrowserAssets, generateImportMap, collectSlothletSpecifiers, collectPackageSpecifiers };
