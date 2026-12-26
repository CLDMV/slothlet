/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/processors/typescript.mjs
 *	@Date: 2026-02-14T14:39:47-08:00 (1771108787)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T04:30:47-08:00 (1795869047)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview TypeScript file transformation using esbuild (fast mode)
 * @module @cldmv/slothlet/processors/typescript
 * @internal
 */

// NO static imports of esbuild/typescript - only dynamic imports when needed
import * as nodeFs from "fs";
import * as nodePath from "path";
import * as nodeFsPromises from "node:fs/promises";
import * as nodeCrypto from "node:crypto";
import * as nodeOs from "node:os";
import * as nodeUrl from "node:url";
import { SlothletError } from "#errors";
import {
	ArrayMethods,
	BufferMethods,
	Buffers,
	concatLists,
	Dates,
	encodeURIComponent,
	filterList,
	FunctionMethods,
	JSON,
	listPush,
	Map,
	mapEntries,
	mapFrom,
	mapList,
	MapMethods,
	NativeProcess,
	Number,
	Objects,
	Processes,
	promiseAllSettled,
	Reflect,
	RegExp,
	regExpMatch,
	RegExpMethods,
	regExpReplace,
	regExpSearch,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
	StringMethods,
	Uint8Array,
	URLMethods
} from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// Node's built-ins, as slothlet loaded: frozen copies of their members (see helpers/platform), so code that replaces one
// on Node's module object later does not run here.
const fs = Objects.freeze({ ...nodeFs });
const path = Objects.freeze({ ...nodePath });
const { writeFile, mkdir, readdir, rm } = nodeFsPromises;
const { createHash } = nodeCrypto;
const { tmpdir } = nodeOs;
const { pathToFileURL } = nodeUrl;
// The methods of the hash objects `createHash` makes, from one made now.
const HASH_PROTOTYPE = Objects.getPrototypeOf(createHash("sha256"));
const HASH_UPDATE = HASH_PROTOTYPE.update;
const HASH_DIGEST = HASH_PROTOTYPE.digest;

let esbuildInstance = null;
let typescriptInstance = null;

/**
 * Lazy-load esbuild to avoid requiring installation when not using TypeScript
 * @returns {Promise<object>} esbuild module
 * @throws {SlothletError} TYPESCRIPT_ESBUILD_NOT_INSTALLED if esbuild is not installed
 * @private
 */
async function getEsbuild() {
	if (!esbuildInstance) {
		try {
			esbuildInstance = await import("esbuild");
			// unreachable via tests: esbuild is a devDependency always present during testing.
			// The catch only fires in end-user environments where esbuild is not installed.
			/* v8 ignore start */
		} catch (error) {
			throw new SlothletError("TYPESCRIPT_ESBUILD_NOT_INSTALLED", { mode: "fast" }, { cause: error });
		}
		/* v8 ignore stop */
	}
	return esbuildInstance;
}

/**
 * Resolve the object within a `typescript` module namespace that actually exposes the compiler
 * API strict mode needs (`createProgram`, `ScriptTarget`).
 *
 * Node's dynamic `import()` of the CJS `typescript` package can surface the compiler API two
 * ways: hoisted onto the namespace itself (TypeScript 6.x — every named export is also a
 * top-level property) or only under a `default` wrapper. TypeScript 7's current npm release
 * exposes NEITHER shape — its compiler API lives under unstable/ import paths pending a stable
 * surface promised for 7.1 — so both checks fail here and this returns `null`.
 * @param {object} ts - The awaited `import("typescript")` namespace.
 * @returns {object|null} The object exposing the compiler API, or `null` when neither shape does.
 * @private
 */
function resolveStrictCompilerApi(ts) {
	if (ts && typeof ts.createProgram === "function" && ts.ScriptTarget) return ts;
	if (ts?.default && typeof ts.default.createProgram === "function" && ts.default.ScriptTarget) return ts.default;
	return null;
}

/**
 * Lazy-load the TypeScript compiler API needed by strict mode (and by strict-mode diagnostic
 * formatting), to avoid requiring installation when not using strict mode.
 *
 * Beyond the "package not installed" case, this also guards against a `typescript` package that
 * installs successfully but does not expose the compiler API strict mode needs — true of
 * TypeScript 7's current npm release (see {@link resolveStrictCompilerApi}). Both loader.mjs's
 * direct diagnostic-formatting use and {@link transformTypeScriptStrict} route through this one
 * function so the capability is checked in exactly one place.
 * @returns {Promise<object>} The TypeScript compiler API object (`createProgram`, `ScriptTarget`, etc.)
 * @throws {SlothletError} TYPESCRIPT_TSC_NOT_INSTALLED if typescript is not installed
 * @throws {SlothletError} TYPESCRIPT_STRICT_REQUIRES_TS6 if the installed typescript package does
 *   not expose the compiler API (e.g. TypeScript 7 before its 7.1 stable API)
 * @public
 */
export async function getTypeScript() {
	if (!typescriptInstance) {
		let ts;
		try {
			ts = await import("typescript");
			// unreachable via tests: typescript is a devDependency always present during testing.
			// The catch only fires in end-user environments where typescript is not installed.
			/* v8 ignore start */
		} catch (error) {
			throw new SlothletError("TYPESCRIPT_TSC_NOT_INSTALLED", { mode: "strict" }, { cause: error });
		}
		/* v8 ignore stop */
		const api = resolveStrictCompilerApi(ts);
		if (!api) {
			throw new SlothletError("TYPESCRIPT_STRICT_REQUIRES_TS6", { version: ts?.version ?? ts?.default?.version ?? "unknown" });
		}
		typescriptInstance = api;
	}
	return typescriptInstance;
}

/**
 * Transform TypeScript code to JavaScript using esbuild
 * @param {string} filePath - Path to the TypeScript file
 * @param {object} [options={}] - esbuild transform options
 * @param {string} [options.target] - ECMAScript target version (default: "es2020")
 * @param {string} [options.format] - Module format (default: "esm")
 * @param {boolean} [options.sourcemap] - Append an inline source map whose `sources` names the
 *   absolute path of `filePath`, so the cached output maps back to the `.ts` source (default: false)
 * @returns {Promise<string>} Transformed JavaScript code
 * @throws {SlothletError} If transformation fails
 * @public
 */
export async function transformTypeScript(filePath, options = {}) {
	const esbuild = await getEsbuild(); // Lazy load - only when actually needed
	const code = fs.readFileSync(filePath, "utf8");
	const { sourcemap, ...rest } = options;

	const result = await esbuild.transform(code, {
		loader: "ts",
		format: "esm",
		target: "es2020",
		...rest,
		// The transpiled output is loaded from a cache file, not from `filePath`, so the map is
		// inlined (a separate `result.map` would be discarded) and names the source by its
		// absolute path so it resolves from the cache directory.
		...(sourcemap && { sourcemap: "inline", sourcefile: path.resolve(filePath) })
	});

	return result.code;
}

/**
 * Create a data URL for dynamic import with cache busting
 * @param {string} code - JavaScript code to encode
 * @returns {string} Data URL suitable for dynamic import
 * @public
 */
export function createDataUrl(code) {
	// Use proper JavaScript MIME type
	const encoded = encodeURIComponent(code);
	const timestamp = Dates.now();
	return `data:text/javascript;charset=utf-8,${encoded}#t=${timestamp}`;
}

/**
 * Walk up from a file or directory until a package.json is found.
 * Node's ESM resolver anchors bare-specifier resolution at the importer's URL
 * and walks parent directories looking for node_modules; the package root is
 * the natural anchor for that walk.
 *
 * `startPath` is resolved to an absolute path first, so the return value is
 * always absolute even when the caller passes a relative path — downstream
 * code (`pathToFileURL`, cache writes) must not depend on the process cwd.
 * @param {string} startPath - File or directory to walk up from (relative or absolute)
 * @returns {string|null} Absolute path to the package root, or null if none found
 * @private
 */
function findPackageRoot(startPath) {
	let dir;
	try {
		const resolved = path.resolve(startPath);
		dir = fs.statSync(resolved).isFile() ? path.dirname(resolved) : resolved;
	} catch {
		return null;
	}
	while (true) {
		if (fs.existsSync(path.join(dir, "package.json"))) return dir;
		const parent = path.dirname(dir);
		if (parent === dir) return null;
		dir = parent;
	}
}

/**
 * Probe whether a PID identifies a live process.
 *
 * Sends signal 0 — a no-op probe that does NOT kill anything. Only `ESRCH`
 * ("no such process") is treated as definitively dead. Every other outcome —
 * `EPERM` (process exists, we lack permission to signal it) and any other
 * unexpected error code — is treated as alive. This is deliberately
 * fail-safe: the caller (`sweepStaleSlothletCache`) deletes cache dirs whose
 * owner is dead, so when the liveness of a PID is uncertain we must err
 * toward "alive" and keep the dir rather than risk deleting a live
 * instance's cache.
 * @param {number} pid
 * @returns {boolean} `false` only when the process is confirmed gone (ESRCH).
 * @private
 */
function isProcessAlive(pid) {
	try {
		Processes.kill(pid, 0);
		return true;
	} catch (err) {
		// Fail-safe: only a confirmed ESRCH means dead; anything else → alive.
		return err.code !== "ESRCH";
	}
}

const sweepPromises = new Map();

/** Per-process memo for {@link getSecureFallbackRoot}. @type {string|undefined} @private */
let secureFallbackRoot;

/**
 * Number of cache writes that have chosen the fallback root but not yet created their cache
 * directory inside it. {@link releaseSecureFallbackRoot} never removes the root while this is
 * non-zero: deleting it in that window would let the writer's recursive `mkdir` recreate the path
 * with default permissions instead of the `0o700` `mkdtemp` guarantees (#465).
 * @type {number}
 * @private
 */
let pendingFallbackWrites = 0;

/** Memo for the once-per-process {@link sweepStaleFallbackRoots} run. @type {Promise<void>|null} @private */
let fallbackSweepPromise = null;

/**
 * Current fallback root name: `slothlet-<pid>-XXXXXX`. The PID lets a later process tell a
 * dead owner's root from a live one; `mkdtemp`'s random suffix keeps the path unpredictable.
 * @type {RegExp}
 * @private
 */
const FALLBACK_ROOT_NAME = /^slothlet-(\d+)-[A-Za-z0-9]{6}$/;

/**
 * Pre-PID fallback root name (`slothlet-XXXXXX`), created before #465. No owner is recorded, so
 * such a root is swept only under the age and live-cache guards in {@link sweepStaleFallbackRoots}.
 * @type {RegExp}
 * @private
 */
const LEGACY_FALLBACK_ROOT_NAME = /^slothlet-[A-Za-z0-9]{6}$/;

/** A pre-PID root younger than this is left alone. @type {number} @private */
const LEGACY_FALLBACK_MIN_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Lazily create a per-process secure root for the no-package-root fallback.
 *
 * Writing the transform cache directly into the shared, world-readable
 * `os.tmpdir()` is an insecure-temporary-file risk (CWE-377): the path is
 * predictable and the directory is accessible to other users. `fs.mkdtempSync`
 * instead atomically creates an unpredictable, owner-only (`0o700`) directory —
 * the zero-dependency Node built-in equivalent of the `tmp` package. Memoized so
 * every fallback cache in this process shares one stable root, preserving the
 * cross-call cache reuse the project-local `.slothlet-cache/` path already has.
 *
 * The name carries the owning PID (`slothlet-<pid>-XXXXXX`) so a root left behind by a process
 * that died without shutting down can be recognised and swept (#465).
 *
 * @returns {string} Absolute path to the private per-process temp root.
 * @private
 */
function getSecureFallbackRoot() {
	return (secureFallbackRoot ??= fs.mkdtempSync(path.join(tmpdir(), `slothlet-${NativeProcess.pid}-`)));
}

/**
 * Whether the current user owns a filesystem entry. Always true where POSIX ownership is not
 * available (Windows keeps a per-user temp directory).
 * @param {fs.Stats} stats - `lstat` result.
 * @returns {boolean} True when owned by this process's user.
 * @private
 */
function ownedByCurrentUser(stats) {
	return typeof Processes.getuid !== "function" || stats.uid === Processes.getuid();
}

/**
 * Remove fallback roots in the system temp directory that no live process can still be using
 * (#465). Runs once per process, on its first use of the fallback.
 *
 * - `slothlet-<pid>-XXXXXX`: removed when owned by this user and the PID is dead.
 * - `slothlet-XXXXXX` (pre-PID format): removed only when owned by this user, older than a day,
 *   and holding no `<pid>-…` cache directory whose PID is still alive.
 *
 * Symlinks and anything not owned by this user are never touched. Failures are swallowed —
 * cleanup is opportunistic, not load-bearing.
 *
 * @returns {Promise<void>}
 * @public
 */
async function sweepStaleFallbackRoots() {
	let entries;
	try {
		entries = await readdir(tmpdir(), { withFileTypes: true });
	} catch {
		return;
	}
	const now = Dates.now();
	await promiseAllSettled(
		mapList(entries, async (entry) => {
			if (!entry.isDirectory()) return; // Dirent never reports a symlink as a directory
			const fullPath = path.join(tmpdir(), entry.name);
			if (fullPath === secureFallbackRoot) return;
			const owned = RegExpMethods.exec(FALLBACK_ROOT_NAME, entry.name);
			const legacy = !owned && RegExpMethods.exec(LEGACY_FALLBACK_ROOT_NAME, entry.name) !== null;
			if (!owned && !legacy) return;
			const stats = fs.lstatSync(fullPath);
			if (!stats.isDirectory() || !ownedByCurrentUser(stats)) return;
			if (owned) {
				const pid = Number(owned[1]);
				if (pid === NativeProcess.pid || isProcessAlive(pid)) return;
			} else {
				if (now - stats.mtimeMs < LEGACY_FALLBACK_MIN_AGE_MS) return;
				let caches = [];
				try {
					caches = fs.readdirSync(path.join(fullPath, ".slothlet-cache"));
				} catch {
					// No cache directory at all — nothing inside can be in use.
				}
				const inUse = ArrayMethods.some(caches, (name) => {
					const match = RegExpMethods.exec(/^(\d+)-/, name);
					return match !== null && isProcessAlive(Number(match[1]));
				});
				if (inUse) return;
			}
			await rm(fullPath, { recursive: true, force: true });
		})
	);
}

/**
 * Remove this process's fallback root once no instance still has a cache directory inside it
 * (#465). Called from `shutdown()` after the instance removed its own cache directory; a later
 * fallback use creates a fresh root. A root still holding another instance's cache, or with a
 * cache write in flight, is kept.
 *
 * @returns {Promise<boolean>} True when the root was removed.
 * @public
 */
async function releaseSecureFallbackRoot() {
	const root = secureFallbackRoot;
	if (!root || pendingFallbackWrites > 0) return false;
	let remaining = [];
	try {
		remaining = await readdir(path.join(root, ".slothlet-cache"));
	} catch {
		// The cache directory is gone (or was never created) — nothing inside can be in use.
	}
	if (remaining.length > 0 || pendingFallbackWrites > 0 || secureFallbackRoot !== root) return false;
	secureFallbackRoot = undefined;
	MapMethods.delete(sweepPromises, root);
	await rm(root, { recursive: true, force: true });
	return true;
}

/**
 * Best-effort sweep of orphaned cache dirs left behind by processes that exited
 * without running `shutdown()` (SIGKILL, OOM, crash, forgotten shutdown call).
 * Cache dir names are prefixed with the owning PID so we can detect dead owners
 * passively via `process.kill(pid, 0)`. Memoized per project root per process.
 *
 * Failures are swallowed — cleanup is opportunistic, not load-bearing.
 * Unrecognized dir names (no `<pid>-` prefix) are left alone.
 * @param {string} projectRoot - Project root that owns the `.slothlet-cache/` directory
 * @returns {Promise<void>}
 * @private
 */
function sweepStaleSlothletCache(projectRoot) {
	if (MapMethods.has(sweepPromises, projectRoot)) return MapMethods.get(sweepPromises, projectRoot);
	const promise = (async () => {
		const cacheRoot = path.join(projectRoot, ".slothlet-cache");
		let entries;
		try {
			entries = await readdir(cacheRoot, { withFileTypes: true });
		} catch {
			return;
		}
		const currentPid = NativeProcess.pid;
		await promiseAllSettled(
			mapList(entries, async (entry) => {
				if (!entry.isDirectory()) return;
				const match = regExpMatch(/^(\d+)-/, entry.name);
				if (!match) return;
				const pid = Number(match[1]);
				if (pid === currentPid || isProcessAlive(pid)) return;
				await rm(path.join(cacheRoot, entry.name), { recursive: true, force: true });
			})
		);
	})();
	MapMethods.set(sweepPromises, projectRoot, promise);
	return promise;
}

/**
 * Matches a `.ts` / `.mts` (TypeScript source) file path.
 * @constant
 * @private
 */
const TS_SOURCE_EXT = /\.m?ts$/;

/**
 * Resolve the on-disk file a relative specifier targets and classify it as a
 * TypeScript source or not.
 *
 * Besides the literal path, this probes the TypeScript source-extension
 * convention: a specifier may name a `.mjs` / `.js` file (or omit the
 * extension) while the file on disk is the corresponding `.mts` / `.ts`
 * source. Whichever form exists wins.
 * @param {string} absoluteTarget - Absolute path the specifier resolves to, as written
 * @returns {{ path: string, isTS: boolean }} The resolved file and whether it is a `.ts`/`.mts` source
 * @private
 */
export function resolveModuleFile(absoluteTarget) {
	const isFile = (candidate) => {
		try {
			return fs.statSync(candidate).isFile();
		} catch {
			return false;
		}
	};
	if (isFile(absoluteTarget)) {
		return { path: absoluteTarget, isTS: RegExpMethods.exec(TS_SOURCE_EXT, absoluteTarget) !== null };
	}
	// Literal target missing — probe the TS source extension for the importer's
	// declared output extension (`./x.mjs` → `x.mts`, `./x.js` → `x.ts`) and the
	// extensionless form.
	const ext = path.extname(absoluteTarget);
	const base = ext ? StringMethods.slice(absoluteTarget, 0, -ext.length) : absoluteTarget;
	const candidates = ext === ".mjs" ? [".mts"] : ext === ".js" ? [".ts"] : ext === "" ? [".mts", ".ts"] : [];
	for (let ofIndex = 0, ofList = candidates; ofIndex < ofList.length; ofIndex++) {
		const candidate = ofList[ofIndex];
		if (isFile(base + candidate)) {
			return { path: base + candidate, isTS: true };
		}
	}
	// Nothing on disk — leave the specifier at its source location so Node
	// surfaces the real resolution error.
	return { path: absoluteTarget, isTS: false };
}

/**
 * Keywords after which a `/` begins a regular-expression literal rather than
 * the division operator. Other keywords and plain identifiers are values, so a
 * `/` following them is division. Consulted by {@link maskStringsAndComments}.
 * @constant
 * @private
 */
const REGEX_PRECEDING_KEYWORDS = setFrom([
	"return",
	"typeof",
	"instanceof",
	"in",
	"of",
	"new",
	"delete",
	"void",
	"throw",
	"else",
	"yield",
	"await",
	"case",
	"do"
]);

/**
 * Whether `ch` can appear within a JavaScript identifier — ASCII letters,
 * digits, `_`, `$`, and (coarsely) any non-ASCII character, so unicode
 * identifiers are not mistaken for punctuation. Used by
 * {@link maskStringsAndComments} to scan identifier/keyword runs.
 * @param {string} ch - A single character.
 * @returns {boolean} `true` if `ch` is an identifier character.
 * @private
 */
function isIdentifierChar(ch) {
	const cc = StringMethods.charCodeAt(ch, 0);
	return (
		(cc >= 0x61 && cc <= 0x7a) || // a-z
		(cc >= 0x41 && cc <= 0x5a) || // A-Z
		(cc >= 0x30 && cc <= 0x39) || // 0-9
		ch === "_" ||
		ch === "$" ||
		cc > 0x7f // non-ASCII — treat unicode identifier characters as identifiers
	);
}

/**
 * Mark every character index that falls inside a string literal, template
 * literal, comment, or regular-expression literal, so the specifier rewrite can
 * skip `import`/`from` text that is not actually part of an import statement
 * (e.g. `const s = "import('./x')"`).
 *
 * Template literals are masked whole — opening backtick to closing backtick,
 * including any `${…}` interpolations — so a relative dynamic `import()` inside
 * a template interpolation is left un-rewritten rather than risk a false
 * rewrite; nested template literals are not deeply parsed.
 *
 * Regex literals are masked whole as well: their bodies can contain text shaped
 * like a line- or block-comment delimiter (`/\/\//`), and without regex
 * awareness the scanner would mis-read that as a comment and mask the rest of
 * the line — silently suppressing a real `import()` later on the same line. A
 * `/` is read as a regex when the previous significant token expects an
 * expression (start of input, an operator, `(`/`{`/`}`/`,`/`;`/`:`, or a
 * {@link REGEX_PRECEDING_KEYWORDS} keyword) and as division otherwise. The one
 * imperfect case is a `/` directly after the `)` of an `if`/`for`/`while`
 * header — treated as division — an accepted limit of this lightweight scan.
 * @param {string} code - JavaScript source to scan
 * @returns {Uint8Array} `1` at indices inside a string/template/comment/regex, `0` elsewhere
 * @private
 */
export function maskStringsAndComments(code) {
	const n = code.length;
	const mask = new Uint8Array(n);
	// Whether a `/` at the current position would open a regex literal (true)
	// or be the division operator (false). Starts true: at the start of input a
	// `/` opens a regex (or a comment).
	let regexAllowed = true;
	let i = 0;
	while (i < n) {
		const c = code[i];
		const c2 = code[i + 1];
		if (c === "/" && c2 === "/") {
			// Line comment — to end of line. Leaves `regexAllowed` unchanged.
			while (i < n && code[i] !== "\n") mask[i++] = 1;
		} else if (c === "/" && c2 === "*") {
			// Block comment — to the closing `*/` (or end of input if unterminated).
			mask[i++] = 1;
			mask[i++] = 1;
			while (i < n && !(code[i] === "*" && code[i + 1] === "/")) mask[i++] = 1;
			if (i < n) {
				mask[i++] = 1;
				mask[i++] = 1;
			}
		} else if (c === "/" && regexAllowed) {
			// Regex literal — masked whole so `//`/`*/`-shaped text in its body is
			// not mis-scanned as a comment. Runs to the first unescaped `/` outside
			// a `[…]` character class. A regex cannot span a line, so a newline
			// also ends the scan (a guard against a mis-classified `/`).
			mask[i++] = 1;
			let inClass = false;
			while (i < n && code[i] !== "\n") {
				const ch = code[i];
				if (ch === "\\" && i + 1 < n) {
					mask[i++] = 1;
					mask[i++] = 1;
					continue;
				}
				if (ch === "[") inClass = true;
				else if (ch === "]") inClass = false;
				mask[i++] = 1;
				if (ch === "/" && !inClass) break;
			}
			regexAllowed = false; // a regex literal is a value
		} else if (c === '"' || c === "'" || c === "`") {
			// String / template literal — to the matching unescaped quote.
			mask[i++] = 1;
			while (i < n && code[i] !== c) {
				if (code[i] === "\\" && i + 1 < n) mask[i++] = 1;
				mask[i++] = 1;
			}
			if (i < n) mask[i++] = 1;
			regexAllowed = false; // a string literal is a value
		} else if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v") {
			// Whitespace is insignificant — leave `regexAllowed` unchanged.
			i++;
		} else if (isIdentifierChar(c) && !(c >= "0" && c <= "9")) {
			// Identifier / keyword run. A `/` after most words is division; after
			// a REGEX_PRECEDING_KEYWORDS keyword it opens a regex. The run is sliced
			// out once (not built char-by-char) to stay linear in the word length.
			const start = i;
			while (i < n && isIdentifierChar(code[i])) i++;
			regexAllowed = SetMethods.has(REGEX_PRECEDING_KEYWORDS, StringMethods.slice(code, start, i));
		} else {
			// Punctuator or numeric literal. `)`, `]` and digits are values (a `/`
			// after them is division); every other punctuator — operators, `(`,
			// `{`, `}`, `,`, `;`, `:` … — expects an expression next, so a `/`
			// after it opens a regex.
			regexAllowed = c !== ")" && c !== "]" && !(c >= "0" && c <= "9");
			i++;
		}
	}
	return mask;
}

/**
 * A (possibly empty) run of whitespace and/or comments — every inter-token gap
 * JavaScript permits. Inlined into the specifier-rewrite patterns below so a
 * comment sitting between `from`/`import` and the module string does not defeat
 * the match and leave a relative specifier unrewritten (it would then resolve
 * against the cache directory and fail at runtime with `Cannot find module`).
 *
 * This gap is real on transformed output, not hypothetical: tsc preserves
 * comments by default, and esbuild deliberately keeps magic comments inside
 * `import()` calls (e.g. a `webpackIgnore` annotation before the specifier).
 *
 * The block-comment alternative uses a lazy body so it stops at the first
 * closing delimiter; the line-comment alternative runs to — but not past — its
 * newline, which the leading `\s` of the next iteration then consumes. The
 * three alternatives never begin on the same character, so the outer `*`
 * has no ambiguity to backtrack over.
 * @constant
 * @private
 */
const TOKEN_GAP = "(?:\\s|/\\*[\\s\\S]*?\\*/|//[^\\n]*)*";

/**
 * `import … from "./x"` / `export … from "./x"` / `export * from "./x"` —
 * a relative specifier in a static import/export declaration. Group 1 is the
 * statement text up to and including the `from` token gap, group 2 the quote,
 * group 3 the specifier.
 * @constant
 * @private
 */
const STATIC_FROM_RE = new RegExp(`^([ \\t]*(?:import|export)\\b[^"'\`;]*?\\bfrom${TOKEN_GAP})(["'])(\\.\\.?/[^"']*)\\2`, "gm");

/**
 * Bare side-effect import: `import "./x"` (no binding clause, no `from`).
 * Group 1 is `import` plus the token gap, group 2 the quote, group 3 the
 * specifier.
 * @constant
 * @private
 */
const BARE_IMPORT_RE = new RegExp(`^([ \\t]*import${TOKEN_GAP})(["'])(\\.\\.?/[^"']*)\\2`, "gm");

/**
 * Dynamic `import("./x")` with a static string literal — may appear anywhere.
 * Group 1 spans the gap, `(`, and gap up to the quote; group 2 the quote;
 * group 3 the specifier; group 4 the trailing gap and `)`.
 * @constant
 * @private
 */
const DYNAMIC_IMPORT_RE = new RegExp(`(?<![.\\w$])import(${TOKEN_GAP}\\(${TOKEN_GAP})(["'])(\\.\\.?/[^"']*)\\2(${TOKEN_GAP}\\))`, "g");

/**
 * Rewrite relative `import`/`export` specifiers in transformed TS output.
 *
 * Transformed TS modules are written to (and imported from) a cache file under
 * `.slothlet-cache/…`, which is not co-located with the original source.
 * esbuild and tsc transform the code but never rewrite specifiers, so a
 * relative specifier (`./sibling.mjs`, `../shared/util.mjs`) left as-is would
 * resolve against the cache directory and fail with `Cannot find module`.
 *
 * Each relative specifier is resolved against the original source directory
 * and handed to `resolve`, which returns its replacement. The default `resolve`
 * emits an absolute `file://` URL at the source location — correct for plain
 * `.mjs`/`.cjs`/`.js` targets. {@link writeTransformedToCache} passes a `resolve`
 * that additionally points relative `.ts`/`.mts` targets at their transpiled
 * cache files. Bare specifiers (`@cldmv/slothlet/runtime`, npm packages) and
 * absolute URLs are never touched.
 *
 * Matches inside a string literal or comment are skipped via
 * {@link maskStringsAndComments}, so import-shaped text in string data or
 * comments is never mutated.
 *
 * Covered statement forms: static `import`/`export … from` declarations
 * (including multi-line binding lists and `export *`), bare side-effect
 * `import "…"`, and dynamic `import("…")` with a static string literal.
 * Whitespace and comments between the tokens of these forms — including
 * between `from`/`import` and the module string — are tolerated.
 * @param {string} code - Transformed JavaScript (ESM) code
 * @param {string} sourcePath - Absolute path to the original .ts/.mts source
 * @param {(absoluteTarget: string, suffix: string, specifier: string) => string} [resolve]
 *   - Maps a relative specifier to its replacement. Receives the absolute path the
 *   specifier resolves to, any `?query`/`#hash` suffix, and the original specifier
 *   text. Defaults to an absolute `file://` URL anchored at the source directory.
 * @returns {string} Code with relative specifiers rewritten
 * @private
 */
export function rewriteRelativeSpecifiers(code, sourcePath, resolve) {
	const sourceDir = path.dirname(sourcePath);
	const resolveSpecifier = resolve ?? ((absoluteTarget, suffix) => URLMethods.href(pathToFileURL(absoluteTarget)) + suffix);
	/**
	 * Map one relative specifier to its replacement, splitting off any
	 * `?query`/`#hash` suffix first (only the path portion is resolved).
	 * @param {string} specifier - The relative specifier (`./…` or `../…`)
	 * @returns {string} The replacement specifier
	 */
	const handle = (specifier) => {
		const suffixIdx = regExpSearch(/[?#]/, specifier);
		const pathPart = suffixIdx === -1 ? specifier : StringMethods.slice(specifier, 0, suffixIdx);
		const suffix = suffixIdx === -1 ? "" : StringMethods.slice(specifier, suffixIdx);
		return resolveSpecifier(path.resolve(sourceDir, pathPart), suffix, specifier);
	};
	/**
	 * Apply one specifier-rewrite regex, skipping any match whose start index
	 * lands inside a string literal or comment. The mask is rebuilt per call
	 * because a prior pass may have lengthened the text.
	 * @param {string} text - Current code
	 * @param {RegExp} regex - Specifier-matching pattern
	 * @param {(...groups: string[]) => string} replacer - Builds the replacement for a real match
	 * @returns {string} `text` with non-string, non-comment matches rewritten
	 */
	const rewriteWith = (text, regex, replacer) => {
		const mask = maskStringsAndComments(text);
		return regExpReplace(regex, text, (...args) => {
			// String.prototype.replace passes (match, ...groups, offset, string);
			// with no named groups, the offset is the second-to-last argument.
			const offset = args[args.length - 2];
			return mask[offset] ? args[0] : Reflect.apply(replacer, undefined, args);
		});
	};
	let out = code;
	// `import … from "./x"` / `export … from "./x"` / `export * from "./x"`.
	out = rewriteWith(out, STATIC_FROM_RE, (_m, pre, q, spec) => `${pre}${q}${handle(spec)}${q}`);
	// Bare side-effect import: `import "./x"` (no binding clause, no `from`).
	out = rewriteWith(out, BARE_IMPORT_RE, (_m, pre, q, spec) => `${pre}${q}${handle(spec)}${q}`);
	// Dynamic `import("./x")` with a static string literal — may appear anywhere.
	out = rewriteWith(out, DYNAMIC_IMPORT_RE, (_m, pre, q, spec, post) => `import${pre}${q}${handle(spec)}${q}${post}`);
	return out;
}

/**
 * Write transformed TS output — and the transitive graph of `.ts`/`.mts` files
 * it relatively imports — to content-hashed cache files inside the project,
 * returning the entry module's `file://` URL.
 *
 * The cache file is not co-located with the source, so every relative specifier
 * is rewritten by {@link rewriteRelativeSpecifiers}:
 *
 * - **Bare specifiers** (`@cldmv/slothlet/runtime`, npm packages) resolve
 *   normally — the cache lives inside the project tree, so Node walks up to
 *   `node_modules` as usual. They are left untouched.
 * - **Relative imports of plain `.mjs`/`.cjs`/`.js` files** are rewritten to an
 *   absolute `file://` URL at the original source location.
 * - **Relative imports of other `.ts`/`.mts` files** are followed: when a
 *   `transform` callback is supplied, each dependency is transpiled and cached
 *   too, and the importing specifier is rewritten to the dependency's cache
 *   file. Import cycles are handled. Without `transform`, a relative `.ts`/`.mts`
 *   target is left at its source path (and will not load).
 *
 * Each cache file is named by a hash over the absolute source paths and
 * transpiled code of its whole relative-`.ts`/`.mts` closure, so editing any
 * file in the graph produces fresh URLs for every importer — a reload never
 * serves stale linked output.
 *
 * Cache lives at `<projectRoot>/.slothlet-cache/<pid>-<hash of instanceID>/<hash>.mjs` —
 * deliberately OUTSIDE `node_modules/` because Node's `READ_PACKAGE_SCOPE` halts
 * at a `node_modules` segment and would otherwise break self-reference resolution
 * (needed when slothlet runs inside its own repo / monorepo workspace, where no
 * `node_modules/@cldmv/slothlet` exists). The `<pid>-` prefix lets the startup
 * sweep detect orphaned dirs (owner PID gone) without touching live ones.
 * @param {string} originalPath - Path to the original .ts/.mts source (relative or absolute; normalized internally)
 * @param {string} code - Transformed JavaScript code for `originalPath`
 * @param {string} instanceID - Slothlet instance ID (used as cache namespace)
 * @param {(filePath: string) => Promise<string>} [transform] - Transpiles a `.ts`/`.mts`
 *   file to JavaScript; enables following relative `.ts`/`.mts` imports.
 * @param {(from: string, to: string) => void} [checkEdge] - Asked for each relative import of the graph, by the
 *   importing file's and the imported file's paths; throws to refuse it (a leaf file, see the loader).
 * @returns {Promise<{url: string, cacheDir: string}>} Entry file URL and the cache directory for this instance
 * @public
 */
export async function writeTransformedToCache(originalPath, code, instanceID, transform, checkEdge) {
	// Normalize to an absolute path up front. The hash below must use the SAME
	// absolute form: hashing a relative `originalPath` would make the cache key —
	// and the resulting file:// URL and Node's module identity — depend on
	// process.cwd(), aliasing the same source to two distinct module instances.
	const absolutePath = path.resolve(originalPath);
	const packageRoot = findPackageRoot(absolutePath);
	const usesFallback = packageRoot === null;
	// Claim the fallback root synchronously, before the first await, so releaseSecureFallbackRoot()
	// cannot remove it between here and the cache directory's creation (#465).
	if (usesFallback) pendingFallbackWrites++;
	try {
		const projectRoot = packageRoot ?? getSecureFallbackRoot();
		if (usesFallback) await (fallbackSweepPromise ??= sweepStaleFallbackRoots());
		await sweepStaleSlothletCache(projectRoot);
		const cacheDir = path.join(projectRoot, ".slothlet-cache", `${NativeProcess.pid}-${cacheDirKey(instanceID)}`);
		await mkdir(cacheDir, { recursive: true });
		return await writeTransformedGraph(absolutePath, code, cacheDir, transform, checkEdge);
	} finally {
		if (usesFallback) pendingFallbackWrites--;
	}
}

/**
 * The part of an instance's cache folder name after the PID: a hash of the instance ID, so the name stays the same
 * length however long the ID is.
 * @param {string} instanceID - Slothlet instance ID.
 * @returns {string} 24 hex characters.
 * @private
 */
function cacheDirKey(instanceID) {
	const hash = createHash("sha256");
	Reflect.apply(HASH_UPDATE, hash, [`${instanceID}`]);
	return StringMethods.slice(Reflect.apply(HASH_DIGEST, hash, ["hex"]), 0, 24);
}

/**
 * Transpile, rewrite, and write the relative-`.ts`/`.mts` graph rooted at `absolutePath` into
 * `cacheDir` (the body of {@link writeTransformedToCache}, split out so the fallback-root claim
 * wraps it).
 * @param {string} absolutePath - Absolute path of the entry `.ts`/`.mts` source.
 * @param {string} code - Transformed JavaScript for `absolutePath`.
 * @param {string} cacheDir - Existing cache directory for this instance.
 * @param {(filePath: string) => Promise<string>} [transform] - Transpiles a `.ts`/`.mts` file.
 * @param {(from: string, to: string) => void} [checkEdge] - Asked for each relative import of the graph.
 * @returns {Promise<{url: string, cacheDir: string}>} Entry file URL and the cache directory.
 * @private
 */
async function writeTransformedGraph(absolutePath, code, cacheDir, transform, checkEdge) {
	// Phase 1 — transpile the transitive graph of relative `.ts`/`.mts` imports.
	// `transformed` maps each absolute TS source path to its transpiled (pre-rewrite)
	// code; `deps` records the relative-`.ts`/`.mts` edges used for closure hashing.
	const transformed = mapFrom([[absolutePath, code]]);
	const deps = new Map();
	if (transform) {
		const pending = [absolutePath];
		while (pending.length > 0) {
			const file = ArrayMethods.pop(pending);
			const fileDeps = new Set();
			MapMethods.set(deps, file, fileDeps);
			// Discovery pass: collect relative `.ts`/`.mts` targets without rewriting.
			rewriteRelativeSpecifiers(MapMethods.get(transformed, file), file, (absoluteTarget, _suffix, specifier) => {
				const resolved = resolveModuleFile(absoluteTarget);
				if (checkEdge) checkEdge(file, resolved.path);
				if (resolved.isTS) SetMethods.add(fileDeps, resolved.path);
				return specifier;
			});
			for (const dep of setValues(fileDeps)) {
				if (!MapMethods.has(transformed, dep)) {
					MapMethods.set(transformed, dep, await transform(dep));
					listPush(pending, dep);
				}
			}
		}
	}

	// Phase 2 — name each cache file by a hash over its whole relative-`.ts`/`.mts`
	// closure, so editing any file in the graph changes every importer's URL.
	const closureCache = new Map();
	/**
	 * Transitive closure of relative-`.ts`/`.mts` dependencies for `file`,
	 * including `file` itself.
	 * @param {string} file - Absolute TS source path
	 * @returns {Set<string>} Every TS source reachable from `file` (incl. `file`)
	 */
	const closureOf = (file) => {
		if (MapMethods.has(closureCache, file)) return MapMethods.get(closureCache, file);
		const seen = new Set();
		const walk = (node) => {
			if (SetMethods.has(seen, node)) return;
			SetMethods.add(seen, node);
			for (const next of setValues(MapMethods.get(deps, node))) walk(next);
		};
		walk(file);
		MapMethods.set(closureCache, file, seen);
		return seen;
	};
	/**
	 * Cache file name for `file` — a content hash over its closure. Files that
	 * share a closure (e.g. an import cycle) still get distinct names.
	 * @param {string} file - Absolute TS source path
	 * @returns {string} The `<hash>.mjs` cache file name
	 */
	const cacheName = (file) => {
		const hash = createHash("sha256");
		const update = (part) => Reflect.apply(HASH_UPDATE, hash, [part]);
		// The NUL separators prevent path/code boundary collisions.
		for (let ofIndex = 0, ofList = ArrayMethods.sort(setToArray(closureOf(file))); ofIndex < ofList.length; ofIndex++) {
			const member = ofList[ofIndex];
			update(member);
			update("\0");
			update(MapMethods.get(transformed, member));
			update("\0");
		}
		update("entry\0");
		update(file);
		return `${StringMethods.slice(Reflect.apply(HASH_DIGEST, hash, ["hex"]), 0, 16)}.mjs`;
	};

	// Phase 3 — rewrite each file's specifiers and write it to its cache file (the caller already
	// created cacheDir).
	for (const ofEntry of mapEntries(transformed)) {
		const file = ofEntry[0],
			fileCode = ofEntry[1];
		const rewritten = rewriteRelativeSpecifiers(fileCode, file, (absoluteTarget, suffix) => {
			const resolved = resolveModuleFile(absoluteTarget);
			// A relative `.ts`/`.mts` import that was followed → its cache file;
			// anything else → an absolute `file://` URL at the RESOLVED on-disk path.
			// `resolved.path` (not `absoluteTarget`) is used so the TS source-extension
			// remap is honored: a specifier written `./dep.js` whose source is `dep.ts`
			// points at `dep.ts`, not a non-existent `dep.js`. For plain `.mjs`/`.cjs`/
			// `.js` targets `resolveModuleFile` leaves `resolved.path === absoluteTarget`,
			// so this is identical for them.
			if (resolved.isTS && MapMethods.has(transformed, resolved.path)) {
				return URLMethods.href(pathToFileURL(path.join(cacheDir, cacheName(resolved.path)))) + suffix;
			}
			return URLMethods.href(pathToFileURL(resolved.path)) + suffix;
		});
		const cachePath = path.join(cacheDir, cacheName(file));
		// Atomic create-exclusive: cacheName() is a content hash, so an existing
		// cachePath already holds byte-identical content. `wx` (O_CREAT|O_EXCL)
		// writes exactly once and no-ops on EEXIST, closing the existsSync→write
		// TOCTOU window (CWE-367) without a separate existence check.
		try {
			await writeFile(cachePath, rewritten, { encoding: "utf8", flag: "wx" });
		} catch (err) {
			if (err.code !== "EEXIST") throw err;
		}
	}
	return { url: URLMethods.href(pathToFileURL(path.join(cacheDir, cacheName(absolutePath)))), cacheDir };
}

/**
 * Transform TypeScript code to JavaScript using tsc with type checking
 * @param {string} filePath - Path to the TypeScript file
 * @param {object} [options={}] - TypeScript compiler options
 * @param {string} [options.target] - ECMAScript target version (default: "ES2020")
 * @param {string} [options.module] - Module format (default: "ESNext")
 * @param {boolean} [options.strict] - Enable strict type checking (default: true)
 * @param {boolean} [options.skipTypeCheck] - Skip type checking and only transform (default: false)
 * @param {string} [options.typeDefinitionPath] - Path to .d.ts file for type checking
 * @param {boolean} [options.sourcemap] - Append an inline source map whose `sources` names the
 *   absolute path of `filePath` (default: false)
 * @param {object} [options.compilerOptions] - Extra compiler options in tsconfig.json form
 *   (`{ noUnusedLocals: true, module: "commonjs" }`), applied over the options above. Relative
 *   paths resolve against the current working directory.
 * @returns {Promise<{code: string, diagnostics: object[]}>} Transformed code and type diagnostics
 * @throws {SlothletError} INVALID_CONFIG when `options.compilerOptions` holds an unknown option or an invalid value
 * @throws {SlothletError} If transformation fails
 * @public
 */
export async function transformTypeScriptStrict(filePath, options = {}) {
	const ts = await getTypeScript(); // Lazy load - only when actually needed
	const code = fs.readFileSync(filePath, "utf8");

	// Map target string to ScriptTarget enum
	const targetMap = {
		es3: ts.ScriptTarget.ES3,
		es5: ts.ScriptTarget.ES5,
		es6: ts.ScriptTarget.ES2015,
		es2015: ts.ScriptTarget.ES2015,
		es2016: ts.ScriptTarget.ES2016,
		es2017: ts.ScriptTarget.ES2017,
		es2018: ts.ScriptTarget.ES2018,
		es2019: ts.ScriptTarget.ES2019,
		es2020: ts.ScriptTarget.ES2020,
		es2021: ts.ScriptTarget.ES2021,
		es2022: ts.ScriptTarget.ES2022,
		esnext: ts.ScriptTarget.ESNext,
		latest: ts.ScriptTarget.Latest
	};

	// Map module string to ModuleKind enum
	const moduleMap = {
		none: ts.ModuleKind.None,
		commonjs: ts.ModuleKind.CommonJS,
		amd: ts.ModuleKind.AMD,
		system: ts.ModuleKind.System,
		umd: ts.ModuleKind.UMD,
		es6: ts.ModuleKind.ES2015,
		es2015: ts.ModuleKind.ES2015,
		es2020: ts.ModuleKind.ES2020,
		es2022: ts.ModuleKind.ES2022,
		esnext: ts.ModuleKind.ESNext,
		node16: ts.ModuleKind.Node16,
		nodenext: ts.ModuleKind.NodeNext
	};

	const targetKey = StringMethods.toLowerCase(options.target || "es2020");
	const moduleKey = StringMethods.toLowerCase(options.module || "esnext");

	const compilerOptions = {
		target: targetMap[targetKey] || ts.ScriptTarget.ES2020,
		module: moduleMap[moduleKey] || ts.ModuleKind.ESNext,
		strict: options.strict !== false,
		esModuleInterop: true,
		skipLibCheck: true,
		noEmit: false, // We need emit for transformation
		...(options.typeDefinitionPath && {
			typeRoots: [path.dirname(options.typeDefinitionPath)],
			types: [path.basename(options.typeDefinitionPath, ".d.ts")]
		}),
		...convertCompilerOptions(ts, options.compilerOptions)
	};

	// Perform type checking using Program API if not skipped
	let diagnostics = [];
	if (!options.skipTypeCheck) {
		// Create a temporary in-memory compiler host
		const host = ts.createCompilerHost(compilerOptions);

		// Override readFile to provide our code
		const originalReadFile = host.readFile;
		host.readFile = (fileName) => {
			if (fileName === filePath) {
				return code;
			}
			return FunctionMethods.call(originalReadFile, host, fileName);
		};

		// Create program with single file
		const program = ts.createProgram([filePath], compilerOptions, host);

		// Get all diagnostics (semantic + syntactic)
		const allDiagnostics = concatLists(program.getSemanticDiagnostics(), program.getSyntacticDiagnostics());

		// Filter to only this file's diagnostics
		diagnostics = filterList(allDiagnostics, (d) => d.file && d.file.fileName === filePath);
	}

	// Transform using transpileModule (fast, doesn't require full type checking)
	const result = ts.transpileModule(code, {
		compilerOptions: options.sourcemap
			? { ...compilerOptions, sourceMap: false, inlineSourceMap: true, inlineSources: true }
			: compilerOptions,
		fileName: filePath
	});

	return {
		code: options.sourcemap ? withAbsoluteMapSource(result.outputText, path.resolve(filePath)) : result.outputText,
		diagnostics
	};
}

/**
 * Convert user-supplied compiler options from tsconfig.json form (string enum values such as
 * `module: "commonjs"`) to the form the compiler API takes.
 * @param {object} ts - TypeScript module instance
 * @param {object|null|undefined} compilerOptions - Options in tsconfig.json form
 * @returns {object} Converted options (empty when none were given)
 * @throws {SlothletError} INVALID_CONFIG when an option is unknown or has an invalid value
 * @private
 */
function convertCompilerOptions(ts, compilerOptions) {
	if (!compilerOptions) return {};
	const { options, errors } = ts.convertCompilerOptionsFromJson(compilerOptions, Processes.cwd());
	if (errors.length > 0) {
		throw new SlothletError("INVALID_CONFIG", {
			option: "typescript.compiler",
			value: ArrayMethods.join(
				mapList(errors, (error) => ts.flattenDiagnosticMessageText(error.messageText, " ")),
				" "
			),
			expected: "valid tsconfig.json compilerOptions"
		});
	}
	return options;
}

/**
 * Point the inline source map tsc appended to `code` at the source's absolute path. tsc names the
 * source relative to the output file, which does not resolve from the cache directory the output
 * is loaded from.
 * @param {string} code - tsc output ending in an inline `sourceMappingURL` comment
 * @param {string} absolutePath - Absolute path of the `.ts` source
 * @returns {string} `code` with the map's `sources` replaced by `[absolutePath]`
 * @private
 */
function withAbsoluteMapSource(code, absolutePath) {
	const marker = "//# sourceMappingURL=data:application/json;base64,";
	const index = StringMethods.lastIndexOf(code, marker);
	const map = JSON.parse(
		BufferMethods.toString(Buffers.from(StringMethods.trim(StringMethods.slice(code, index + marker.length)), "base64"), "utf8")
	);
	map.sources = [absolutePath];
	delete map.sourceRoot;
	return StringMethods.slice(code, 0, index) + marker + BufferMethods.toString(Buffers.from(JSON.stringify(map), "utf8"), "base64");
}

/**
 * Format TypeScript diagnostics into readable error messages
 * @param {object[]} diagnostics - TypeScript diagnostic objects
 * @param {object} ts - TypeScript module instance
 * @returns {string[]} Array of formatted error messages
 * @public
 */
export function formatDiagnostics(diagnostics, ts) {
	return mapList(diagnostics, (diagnostic) => {
		const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
		if (diagnostic.file && diagnostic.start !== undefined) {
			const { line, character } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
			const fileName = diagnostic.file.fileName;
			return `${fileName}:${line + 1}:${character + 1} - ${message}`;
		}
		return message;
	});
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["slothlet"])) throw ownBindingsRefusal("lib/processors/typescript", import.meta.url);
	return { releaseSecureFallbackRoot };
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}). A `var` with no initializer, so a
 * file can take them before this file's top level has run (a cycle of slothlet's own files), and that run does not reset
 * what was taken.
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

/**
 * Whether a file may take this file's bindings: it is one of those listed, and has not taken them yet. Reads no import
 * and no built-in a module can replace, so it answers the same before this file's imports are ready and after.
 * @param {string} consumer - The file asking.
 * @param {string[]} consumers - The files that take them.
 * @returns {boolean} True, once, for each file listed.
 * @private
 */
function mayTakeInternals(consumer, consumers) {
	if (internalsTaken === undefined) internalsTaken = { __proto__: null };
	let listed = false;
	for (let i = 0; i < consumers.length; i++) if (consumers[i] === consumer) listed = true;
	if (!listed || typeof consumer !== "string") return false;
	// Taken already: only a second evaluation of that very file, at its own top level, takes them again.
	if (internalsTaken[consumer] === true) return isOwnTopLevelOf(consumer);
	internalsTaken[consumer] = true;
	return true;
}

// The exports below answer slothlet's own files and the host only (see `guardInternal` in `helpers/instance-imports`).
/** @type {typeof sweepStaleFallbackRoots} */
const guarded_sweepStaleFallbackRoots = guardInternal(sweepStaleFallbackRoots, "sweepStaleFallbackRoots", import.meta.url);
/** @type {typeof releaseSecureFallbackRoot} */
const guarded_releaseSecureFallbackRoot = guardInternal(releaseSecureFallbackRoot, "releaseSecureFallbackRoot", import.meta.url);
export { guarded_sweepStaleFallbackRoots as sweepStaleFallbackRoots, guarded_releaseSecureFallbackRoot as releaseSecureFallbackRoot };
