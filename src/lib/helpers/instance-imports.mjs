/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/helpers/instance-imports.mjs
 *	@Date: 2026-09-28T20:32:55-07:00 (1790652775)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T01:00:45-07:00 (1792310445)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Carry a leaf's per-instance import query onto the relative helpers it imports (#518).
 * @module @cldmv/slothlet/helpers/instance-imports
 *
 * @description
 * The loader imports every leaf with a per-instance query
 * (`?slothlet_instance=<id>[&module=<moduleID>][&_reload=<timestamp>]`), so each instance — and each
 * reload — evaluates its own copy of the leaf. A module the leaf IMPORTS is resolved by the host,
 * which knows nothing about that query: a relative helper would be one module shared by every
 * instance and every reload, and module-level state in it would leak between instances.
 *
 * This module closes that gap for everything reachable through relative or `file:` specifiers,
 * at any depth:
 *
 * - **Native Node** — {@link installInstanceImportHooks} registers a process-wide, in-thread resolve
 *   hook (`module.registerHooks()`, Node >= 22.15 — slothlet's engines floor) that copies the
 *   importing module's instance parameter onto the child. Registered once per process; a no-op
 *   for every import whose parent carries no slothlet query.
 * - **Vite / vitest** — {@link slothletInstanceImports} is the same rule as a vite `resolveId`
 *   plugin, for leaves loaded through a consumer's `import` hook into a vite module graph (where
 *   Node's resolve hooks never run).
 *
 * A helper is ONE copy per instance. Only `slothlet_instance` is copied: not the leaf's `module`
 * (mount) parameter, so the base leaves and every `api.slothlet.api.add` mount share the copy; and
 * not the leaf's `_reload` stamp, so a partial reload (`api.slothlet.api.reload(…)`) re-imports the
 * reloaded leaves against the instance's existing helper copy — helper state survives it. A full
 * reload (`api.slothlet.reload()`) rotates the instance ID, which is what gives helpers a fresh
 * copy; edits to helper code therefore need a full reload.
 *
 * What stays shared: bare specifiers (`node_modules` packages, `node:` builtins, subpath `#imports`,
 * `@cldmv/slothlet` and its runtime), any file inside a `node_modules` package other than the
 * importer's own, and slothlet's own source files — the live-binding runtime must remain one
 * module per process.
 *
 * Crossing module systems (#534). Node caches CommonJS by file path, so a query on a CommonJS URL is
 * ignored, and `require(esm)` loads an ES module under its plain file URL. Two more hooks close that:
 *
 * - **ESM → CommonJS** — a `load` hook turns an instance-marked CommonJS URL into a small ES module
 *   wrapper that runs the file through the instance's private CommonJS cache
 *   ({@link requireInInstance}, the same cache a `.cjs` leaf's own requires use). Its export names come
 *   from a static scan of the source (see `cjs-export-names.mjs`), as Node's own are.
 * - **CommonJS → ESM** — while {@link requireInInstance} runs its synchronous require, the scope is
 *   active: a relative `require()` from a file of that scope resolving to an ES module is marked, and
 *   the `load` hook answers it with a CommonJS stub that returns the ES module imported under the
 *   instance query — the same module record an ESM leaf of the instance imports.
 *
 * Importing a leaf (#626). A file of the api tree is a leaf, reached through `self`, where the permission gate
 * sees who calls it. When another file of the instance imports a leaf's file, the resolve hook serves it a shim
 * of that file instead ({@link registerLeafFiles} tells the hook which files are leaves): the shim re-exports
 * the module instance the api runs, so its state and live bindings stay shared, and replaces each exported
 * function — and each object holding functions — with one that calls the leaf through the api as the importing
 * file. Helper files outside the api tree stay real imports. Node only: a vite module graph and the browser have
 * no hook that knows which files are leaves.
 */

import { commonJSExportNames } from "./cjs-export-names.mjs";
import { moduleExportNames } from "./esm-export-names.mjs";
import { SlothletError } from "@cldmv/slothlet/errors";

/**
 * Query parameters copied from a leaf onto its helpers: the instance only. The leaf's `module`
 * (mount) and `_reload` (partial-reload stamp) parameters are deliberately NOT copied — a helper is
 * one copy per instance, shared by every mount and kept across partial reloads; a full reload
 * rotates the instance ID and so yields a fresh copy.
 * @type {ReadonlyArray<string>}
 * @internal
 */
export const INSTANCE_QUERY_KEYS = Object.freeze(["slothlet_instance"]);

/**
 * The marker a parent's URL/id must carry for its imports to be rewritten.
 * @type {string}
 * @private
 */
const MARKER = "slothlet_instance=";

/**
 * Global flag marking the Node resolve hook as registered, shared across slothlet copies.
 * @type {symbol}
 * @private
 */
const INSTALLED = Symbol.for("@cldmv/slothlet.instanceImportHooks");

/**
 * Query parameter marking a URL that a `require()` resolved inside an active instance scope (#534).
 * @type {string}
 * @private
 */
const REQUIRE_PARAM = "slothlet_require";

/**
 * Virtual-module prefix: `slothlet-esm:<url>` is an ES module whose `"module.exports"` export is the
 * namespace of `<url>`, so a synchronous `require()` of it returns that namespace (#534).
 * @type {string}
 * @private
 */
const ESM_PREFIX = "slothlet-esm:";

/**
 * Virtual-module prefix: `slothlet-esm-facade:<url>` re-exports `<url>` plus `__esModule: true`, the
 * shape Node's `require(esm)` returns for an ES module with a default export (#534).
 * @type {string}
 * @private
 */
const FACADE_PREFIX = "slothlet-esm-facade:";

/**
 * Virtual-module prefix: `slothlet-leaf-require:<url>` is an ES module whose `"module.exports"` export is what
 * Node's own `require()` returns for the leaf shim at `<url>` — the gated `module.exports` of a CommonJS leaf,
 * the gated namespace of an ES module one (#626). A virtual id that names the instance and the importer, never
 * the leaf's own file URL: `require()` caches by file name, and a shim cached under the leaf's file would be
 * served to every later `require()` of it.
 * @type {string}
 * @private
 */
const LEAF_REQUIRE_PREFIX = "slothlet-leaf-require:";

/**
 * The virtual-module prefixes the hooks answer; a module of an instance may not name one itself (#626).
 * @type {ReadonlyArray<string>}
 * @private
 */
const VIRTUAL_PREFIXES = Object.freeze([ESM_PREFIX, FACADE_PREFIX, LEAF_REQUIRE_PREFIX]);

/**
 * Global key of the process-wide state shared by every slothlet copy in the process (#534).
 * @type {symbol}
 * @private
 */
const STATE = Symbol.for("@cldmv/slothlet.instanceImportState");

/**
 * Process-wide instance-import state.
 * @typedef {object} InstanceImportState
 * @property {Map<string, Map<string, object>>} scopes - Per instance ID: the private CommonJS module
 *   copies of that instance, by filename.
 * @property {{ instanceID: string, anchor: string }|null} active - The scope a synchronous
 *   {@link requireInInstance} is running in (`anchor` is the file it required), else null.
 * @property {(filePath: string, instanceID: string) => *} requireCJS - Entry point of the ESM wrapper
 *   generated for a CommonJS helper.
 * @property {(url: string) => *} requireESM - Entry point of the CommonJS stub generated for a
 *   `require()` of an ES module.
 * @property {Map<string, Map<string, Set<string>>>} [graphs] - Per instance ID: for each file of the
 *   instance's import graph, the files that import it (forward-slash paths). Created on first use, so a
 *   state object made by an older slothlet copy gains it too.
 * @property {Map<string, Set<string>>} [leaves] - Per instance ID: the CommonJS leaves it loaded, which its
 *   private cache does not keep (each load evaluates the leaf anew). Created on first use.
 * @property {(instanceID: string, parent: string, children: string[]) => void} [recordImports] - Records a
 *   module's imports; called by the registration the vite plugin appends to each instance module.
 * @property {Map<string, LeafRegistry>} [leafFiles] - Per instance ID: its leaf files and the gate a shim of
 *   one calls (#626). Created on first use.
 * @property {(instanceID: string, leaf: string, importer: string) => Function} [leafGate] - Entry point of a
 *   leaf shim: the gate for one leaf file as one importer sees it (#626).
 * @internal
 */

/**
 * The leaf files of one instance (#626).
 * @typedef {object} LeafRegistry
 * @property {Map<string, string>} files - The URL the api imports each leaf from, by forward-slash path.
 * @property {Map<string, object>} namespaces - The namespace the api loaded from each such URL, once it has.
 * @property {(leaf: string, importer: string) => Function} gate - Returns the function a shim passes each
 *   export through: `(exportPath, value) => gatedValue`.
 * @property {(leaf: string, importer: string, error: *) => never} fail - Throws the error a leaf that
 *   cannot be shimmed is refused with.
 * @internal
 */

/**
 * The process-wide state, created on first use. Shared through the global object so a leaf loaded by
 * one slothlet copy and a hook registered by another agree on the same per-instance caches.
 * @returns {InstanceImportState} The state.
 * @private
 */
function sharedState() {
	let state = globalThis[STATE];
	if (state === undefined) {
		state = { scopes: new Map(), active: null, requireESM };
		Object.defineProperty(globalThis, STATE, { value: state, enumerable: false, configurable: true });
	}
	// A CommonJS file an instance's ES module wrapper runs: a leaf is the copy the api runs (#626), anything else
	// the instance's private copy (#534).
	state.requireCJS ??= (filePath, instanceID) =>
		isLeafFile(instanceID, filePath) ? leafCommonJS(instanceID, filePath) : requireInInstance(filePath, instanceID);
	state.recordImports ??= (instanceID, parent, children) => {
		for (const child of children) recordImport(instanceID, parent, child);
	};
	// A vite shim's runtime decision (#626): the leaf's own module and its gate when the file is a leaf of the
	// instance, otherwise the file's ordinary per-instance copy with nothing gated.
	state.leafShim ??= (instanceID, leaf, importer, fallback) => {
		const registry = globalThis[STATE].leafFiles?.get(instanceID);
		const real = realSlashPath(leaf) === realSlashPath(importer) ? undefined : registry?.files.get(realSlashPath(leaf));
		if (real === undefined) return { url: fallback, gate: passThrough };
		return { url: real, gate: registry.gate(realSlashPath(leaf), realSlashPath(importer)) };
	};
	// A vite module's dynamic import() specifier (#626): the shim id of a leaf of the importer's instance, else
	// the specifier unchanged.
	state.leafImport ??= (specifier, importer) => viteLeafImportSpecifier(specifier, importer);
	state.leafGate ??= (instanceID, leaf, importer) => {
		const registry = globalThis[STATE].leafFiles?.get(instanceID);
		// The instance shut down (or reloaded under a new ID) between the shim's load and its evaluation.
		if (!registry) {
			throw new SlothletError("CONTEXT_NOT_FOUND", {
				instanceID,
				availableInstances: [...(globalThis[STATE].leafFiles?.keys() ?? [])].join(", ")
			});
		}
		return registry.gate(leaf, importer);
	};
	return state;
}

/**
 * The gate of a file that is not a leaf: every export passes through as it is.
 * @param {string[]} _exportPath - Unused.
 * @param {*} value - The export.
 * @returns {*} The export.
 * @private
 */
function passThrough(_exportPath, value) {
	return value;
}

/**
 * A Node builtin, read through `process.getBuiltinModule()` so this module has no static `node:`
 * import (it is also loaded by browser bundles and by vite configs).
 * @param {string} id - The builtin's id (`"node:module"`, …).
 * @returns {object} The builtin module.
 * @private
 */
function nodeBuiltin(id) {
	return globalThis.process.getBuiltinModule(id);
}

/**
 * Slothlet's own files, as forward-slash paths: the `lib/` tree (`src/lib/` or `dist/lib/`) and the
 * package's two entry files. Imports resolving here are never duplicated per instance.
 * @type {string[]}
 * @private
 */
const OWN_PREFIXES = [
	new URL("../", import.meta.url),
	new URL("../../../index.mjs", import.meta.url),
	new URL("../../../index.cjs", import.meta.url)
]
	.filter((u) => u.protocol === "file:")
	.map((u) => toSlashPath(u.href));

/**
 * Whether a specifier names a file relative to (or absolute from) its importer, as opposed to a
 * bare package/builtin/subpath-import specifier.
 * @param {string} specifier - The import/require specifier as written.
 * @returns {boolean} True for `./`, `../`, `/` and `file:` specifiers.
 * @internal
 * @example
 * isFileSpecifier("../lib/state.mjs"); // true
 * isFileSpecifier("@cldmv/slothlet/runtime"); // false
 */
export function isFileSpecifier(specifier) {
	return (
		typeof specifier === "string" &&
		(specifier.startsWith("./") || specifier.startsWith("../") || specifier.startsWith("/") || specifier.startsWith("file:"))
	);
}

/**
 * Normalize a `file:` URL, filesystem path or vite id to a forward-slash path without query/hash.
 * @param {string} ref - A `file:` URL, an absolute path (either separator), or a vite id.
 * @returns {string} The forward-slash path.
 * @private
 */
function toSlashPath(ref) {
	let p = ref;
	// A `#` ends a URL's path; in a filesystem path or a vite id it is part of the file name.
	const cut = p.startsWith("file:") ? p.search(/[?#]/) : p.indexOf("?");
	if (cut !== -1) p = p.slice(0, cut);
	if (p.startsWith("file:")) {
		p = decodeURIComponent(p.replace(/^file:\/\/[^/]*/, ""));
	}
	return p.replace(/\\/g, "/");
}

/**
 * The `node_modules` package directory a path lives in (`…/node_modules/pkg` or
 * `…/node_modules/@scope/pkg`), or null when the path is outside every `node_modules`.
 * @param {string} slashPath - A forward-slash path.
 * @returns {string|null} The package directory, or null.
 * @private
 */
function nodeModulesPackage(slashPath) {
	const idx = slashPath.lastIndexOf("/node_modules/");
	if (idx === -1) return null;
	const rest = slashPath.slice(idx + "/node_modules/".length).split("/");
	const depth = rest[0]?.startsWith("@") ? 2 : 1;
	return slashPath.slice(0, idx) + "/node_modules/" + rest.slice(0, depth).join("/");
}

/**
 * Whether a module resolved at `child` (imported from `parent`) belongs to the importing leaf's
 * per-instance graph. Slothlet's own files are always shared. A file inside a `node_modules`
 * package is per instance only when the importer lives in that same package — a slothlet plugin
 * installed as a dependency keeps its own helpers per instance, while a relative path that
 * reaches into some other package does not duplicate that package.
 * @param {string} child - Resolved child (`file:` URL, path or vite id).
 * @param {string} parent - The importer (`file:` URL, path or vite id).
 * @returns {boolean} True when the child should carry the parent's instance query.
 * @internal
 * @example
 * isInstanceScopedFile("/app/lib/state.mjs", "/app/api/tally.mjs"); // true
 * isInstanceScopedFile("/app/node_modules/x/index.js", "/app/api/tally.mjs"); // false
 */
export function isInstanceScopedFile(child, parent) {
	const childPath = toSlashPath(child);
	if (OWN_PREFIXES.some((own) => childPath === own || (own.endsWith("/") && childPath.startsWith(own)))) return false;
	const childPkg = nodeModulesPackage(childPath);
	return childPkg === null || childPkg === nodeModulesPackage(toSlashPath(parent));
}

/**
 * Copy the slothlet instance query from `parent` onto `child` when the import belongs to the
 * leaf's per-instance graph; otherwise return `child` unchanged. Works on `file:` URLs (Node) and
 * on vite ids (absolute paths with an optional query) alike.
 * @param {string} specifier - The specifier as written in the importer.
 * @param {string|undefined} parent - The importer's URL or id.
 * @param {string} child - The resolved child URL or id.
 * @returns {string} `child`, with the instance query appended when it applies.
 * @internal
 * @example
 * propagateInstanceQuery("../lib/state.mjs", "file:///app/api/tally.mjs?slothlet_instance=a", "file:///app/lib/state.mjs");
 * // → "file:///app/lib/state.mjs?slothlet_instance=a"
 */
export function propagateInstanceQuery(specifier, parent, child) {
	if (typeof parent !== "string" || !queryParams(parent).has("slothlet_instance")) return child;
	if (typeof child !== "string" || !isFileSpecifier(specifier)) return child;
	if (!(child.startsWith("file:") || child.startsWith("/") || /^[A-Za-z]:[\\/]/.test(child))) return child;
	const [childBase, childQuery = ""] = splitQuery(child);
	const childParams = new URLSearchParams(childQuery);
	const parentParams = queryParams(parent);
	// Already an instance copy (a leaf's own URL never reaches here: a leaf import is the leaf's shim, #626).
	if (childParams.has("slothlet_instance")) return child;
	if (!isInstanceScopedFile(childBase, parent)) return child;
	for (const key of INSTANCE_QUERY_KEYS) {
		if (parentParams.has(key)) childParams.set(key, parentParams.get(key));
	}
	const hashIdx = childBase.indexOf("#");
	const base = hashIdx === -1 ? childBase : childBase.slice(0, hashIdx);
	const hash = hashIdx === -1 ? "" : childBase.slice(hashIdx);
	return `${base}?${childParams.toString()}${hash}`;
}

/**
 * The query parameters of a URL or vite id, parsed (values decoded); empty when it has no query. Every
 * reading of slothlet's own parameters (`slothlet_instance`, `slothlet_importer`, …) goes through this rather
 * than matching text, so another parameter of the same id, or one whose name merely ends the same way, is
 * never taken for one of them.
 * @param {string} ref - URL or id.
 * @returns {URLSearchParams} Its parameters.
 * @internal
 * @example
 * queryParams("/app/a.mjs?v=1&slothlet_instance=abc").get("slothlet_instance"); // "abc"
 */
export function queryParams(ref) {
	return new URLSearchParams(typeof ref === "string" ? (splitQuery(ref)[1] ?? "") : "");
}

/**
 * Split a URL/id into its part before `?` and its query (without `?` and without any `#hash`).
 * @param {string} ref - URL or id.
 * @returns {string[]} `[base, query]`; `query` is undefined when there is none.
 * @private
 */
function splitQuery(ref) {
	const q = ref.indexOf("?");
	if (q === -1) return [ref];
	const hash = ref.indexOf("#", q);
	return hash === -1 ? [ref.slice(0, q), ref.slice(q + 1)] : [ref.slice(0, q) + ref.slice(hash), ref.slice(q + 1, hash)];
}

/**
 * Run a CommonJS file through an instance's private CommonJS cache (#518, #534) and return its
 * `module.exports`.
 *
 * Node's `require.cache` is keyed on the file path alone, so the instance-scoped files the require
 * reaches (see {@link isInstanceScopedFile} — the file itself and its relative helpers, never
 * `node_modules` packages or slothlet's own files) are kept in a private cache per instance ID and
 * swapped into `require.cache` only for the duration of this synchronous require: global entries for
 * those files are set aside and restored afterwards, so neither the host's copies nor another
 * instance's copies are ever served, and `require.cache` does not grow. The cache is shared by every
 * leaf and mount of the instance and kept across partial reloads; a full reload rotates the instance
 * ID and so starts a fresh one ({@link releaseInstanceScope} drops the old one).
 *
 * While the require runs, the scope is active: a relative `require()` of an ES module from a file of
 * the scope is served the instance's copy of that module (the resolve and load hooks of
 * {@link installInstanceImportHooks}).
 * @param {string} filePath - Absolute path of the CommonJS file.
 * @param {string} instanceID - The instance whose copies are served.
 * @param {object} [options] - Options.
 * @param {boolean} [options.fresh=false] - Evaluate the file itself anew instead of serving (and
 *   keeping) the instance's copy of it — how a leaf is loaded, so a partial reload re-runs it.
 * @returns {*} The file's `module.exports`.
 * @internal
 * @example
 * const exports = requireInInstance("/app/api/counter.cjs", "inst-a", { fresh: true });
 */
export function requireInInstance(filePath, instanceID, { fresh = false } = {}) {
	const requireFn = nodeBuiltin("node:module").createRequire(filePath);
	const resolved = requireFn.resolve(filePath);
	const cache = requireFn.cache;
	const state = sharedState();
	const outer = state.active;
	// Already inside this instance's scope (a helper reached during its require): the cache is swapped in.
	if (!fresh && outer !== null && outer.instanceID === instanceID) return requireFn(resolved);

	let scope = state.scopes.get(instanceID);
	if (!scope) {
		scope = new Map();
		state.scopes.set(instanceID, scope);
	}
	const owned = (file) => file === resolved || isInstanceScopedFile(file, resolved);
	const keep = (file) => !(fresh && file === resolved);

	// Set aside every global entry the require must not share, then serve this instance's copies.
	const setAside = new Map();
	for (const file of Object.keys(cache)) {
		if (owned(file)) {
			setAside.set(file, cache[file]);
			delete cache[file];
		}
	}
	const served = [];
	for (const [file, mod] of scope) {
		if (!keep(file)) continue;
		if (cache[file] !== undefined) setAside.set(file, cache[file]);
		cache[file] = mod;
		served.push(file);
	}

	if (fresh) {
		// A leaf is not kept in the scope (it is evaluated anew each load), but its frames are the instance's code.
		state.leaves ??= new Map();
		if (!state.leaves.has(instanceID)) state.leaves.set(instanceID, new Set());
		state.leaves.get(instanceID).add(resolved);
	}
	state.active = { instanceID, anchor: resolved };
	try {
		return requireFn(resolved);
	} finally {
		state.active = outer;
		// Collect this instance's (possibly new) copies, then put the global cache back.
		for (const file of [...Object.keys(cache).filter(owned), ...served]) {
			if (!(file in cache)) continue;
			if (keep(file)) scope.set(file, cache[file]);
			delete cache[file];
		}
		for (const [file, mod] of setAside) cache[file] = mod;
	}
}

/**
 * Record that one file of an instance imports or requires another.
 * @param {string} instanceID - The instance.
 * @param {string} parent - The importing file's URL or path.
 * @param {string} child - The imported file's URL or path.
 * @returns {void}
 * @private
 */
function recordImport(instanceID, parent, child) {
	const state = sharedState();
	state.graphs ??= new Map();
	let graph = state.graphs.get(instanceID);
	if (!graph) {
		graph = new Map();
		state.graphs.set(instanceID, graph);
	}
	const childPath = toSlashPath(child);
	let parents = graph.get(childPath);
	if (!parents) {
		parents = new Set();
		graph.set(childPath, parents);
	}
	const before = parents.size;
	parents.add(toSlashPath(parent));
	// Counted on the graph, so a reader can tell it changed without walking it.
	if (parents.size !== before) graph.edges = (graph.edges ?? 0) + 1;
}

/**
 * The import graph of an instance's own code: for each file a leaf of the instance reached through an
 * import or require that carries the instance (#601 review), the files that import it. The live runtime
 * walks it upwards to tell which leaves a stack frame's code belongs to.
 * @param {string} instanceID - The instance ID.
 * @returns {Map<string, Set<string>>|null} Importers by imported file (forward-slash paths), or null.
 * @internal
 * @example
 * instanceImporters("inst-a")?.get("/app/lib/state.mjs"); // Set { "/app/api/tally.mjs" }
 */
export function instanceImporters(instanceID) {
	return globalThis[STATE]?.graphs?.get(instanceID) ?? null;
}

/**
 * The files of an instance's CommonJS code (#534): its CommonJS leaves and the helpers they required.
 * They run under their plain path, with no import query, so the live runtime looks a stack frame up
 * here to tell the instance's code from the host's (#601 review).
 * @param {string} instanceID - The instance ID.
 * @returns {string[]} Absolute paths, as Node's require cache keys them.
 * @internal
 * @example
 * instanceCommonJSFiles("inst-a"); // ["/app/lib/state.cjs"]
 */
export function instanceCommonJSFiles(instanceID) {
	const scope = globalThis[STATE]?.scopes.get(instanceID);
	const leaves = globalThis[STATE]?.leaves?.get(instanceID);
	return [...(scope ? scope.keys() : []), ...(leaves ?? [])];
}

/**
 * What a reader can key what it derived from {@link instanceCommonJSFiles} on (#601 review): an object
 * the instance's CommonJS state lives in, dropped by {@link releaseInstanceScope}, and how many files
 * the instance has. Files are only ever added while the instance lives, so an equal count means the same
 * files.
 * @param {string} instanceID - The instance ID.
 * @returns {{key: object, count: number}|null} The key and file count, or null when it has none.
 * @internal
 * @example
 * instanceCommonJSVersion("inst-a"); // { key: Set {…}, count: 3 }
 */
export function instanceCommonJSVersion(instanceID) {
	const scope = globalThis[STATE]?.scopes.get(instanceID);
	const leaves = globalThis[STATE]?.leaves?.get(instanceID);
	const key = leaves ?? scope;
	return key ? { key, count: (scope?.size ?? 0) + (leaves?.size ?? 0) } : null;
}

/**
 * Drop an instance's private CommonJS copies (#534): on shutdown, and for the old instance ID on a
 * full reload. Its ES module copies stay in Node's module cache (which has no eviction) but are no
 * longer reachable from a live instance.
 * @param {string|null|undefined} instanceID - The instance ID.
 * @returns {void}
 * @internal
 * @example
 * releaseInstanceScope(oldInstanceID);
 */
export function releaseInstanceScope(instanceID) {
	if (instanceID == null) return;
	globalThis[STATE]?.scopes.delete(instanceID);
	globalThis[STATE]?.graphs?.delete(instanceID);
	globalThis[STATE]?.leaves?.delete(instanceID);
	const registry = globalThis[STATE]?.leafFiles?.get(instanceID);
	if (registry?.requireIds.size) {
		// The instance's required leaf shims leave require.cache with it, so no later require() is answered with one.
		const cache = nodeBuiltin("node:module").createRequire(import.meta.url).cache;
		for (const id of registry.requireIds) delete cache[id];
	}
	globalThis[STATE]?.leafFiles?.delete(instanceID);
}

/**
 * Query parameter naming the file that imports a leaf (#626): a URL carrying it is the shim of that leaf
 * served to that importer.
 * @type {string}
 * @private
 */
const IMPORTER_PARAM = "slothlet_importer";

/**
 * Query parameter carrying an instance's shim nonce (#626): a URL with an importer parameter is served as a
 * shim only when it also carries the nonce of the instance it names, which only the resolve hook writes.
 * @type {string}
 * @private
 */
const SHIM_PARAM = "slothlet_shim";

/**
 * Query parameter of a vite shim id whose fallback — the module served when the file is no leaf — is the
 * file's shared copy rather than the instance's (#626): a `#imports` target, or a file in another package.
 * @type {string}
 * @private
 */
const SHARED_PARAM = "slothlet_shared";

/**
 * The query parameters slothlet itself writes; none of them is ever taken from what an import names.
 * @type {ReadonlyArray<string>}
 * @private
 */
const SLOTHLET_PARAMS = Object.freeze(["slothlet_instance", "module", "_reload", IMPORTER_PARAM, SHIM_PARAM, SHARED_PARAM, REQUIRE_PARAM]);

/**
 * Real paths of the files looked up, by forward-slash path, so a symbolic link and the file it names are one
 * leaf (#626).
 * @type {Map<string, string>}
 * @private
 */
const REAL_PATHS = new Map();

/**
 * A file's real path (symbolic links resolved), forward-slash, without query or hash. A path that does not
 * exist on disk is returned as it is.
 * @param {string} ref - A `file:` URL, path or vite id (a vite `/@fs/` prefix is dropped).
 * @returns {string} The real path.
 * @internal
 * @example
 * realSlashPath("file:///link/api/math.mjs?slothlet_instance=a"); // "/real/api/math.mjs"
 */
export function realSlashPath(ref) {
	let p = toSlashPath(ref);
	if (p.startsWith("/@fs/")) p = p.slice(4);
	let real = REAL_PATHS.get(p);
	if (real === undefined) {
		try {
			real = toSlashPath(nodeBuiltin("node:fs").realpathSync.native(p));
		} catch {
			// Not a file on disk (a virtual id, a sentinel): it names only itself.
			real = p;
		}
		REAL_PATHS.set(p, real);
	}
	return real;
}

/**
 * Tell the hooks which files of an instance are leaves (#626), so another file of the instance importing one
 * is served its shim. Called for each scan of a directory the api is built from — the base and each
 * `api.slothlet.api.add()` mount — before any of its files load; a later scan of the same file (a second
 * mount, a partial reload) replaces its URL. Files are keyed by their real path.
 * @param {string} instanceID - The instance.
 * @param {Iterable<[string, string]>} files - `[filePath, url]`: each leaf's absolute path and the URL the api
 *   imports it from (`file:` URL with the instance's `slothlet_instance`/`module`/`_reload` query).
 * @param {{gate: Function, fail: Function, running?: Function}} handlers - See {@link LeafRegistry}.
 * @returns {void}
 * @internal
 * @example
 * registerLeafFiles("inst-a", [["/app/api/math.mjs", "file:///app/api/math.mjs?slothlet_instance=inst-a&module=base"]], handlers);
 */
export function registerLeafFiles(instanceID, files, handlers) {
	const state = sharedState();
	state.leafFiles ??= new Map();
	let registry = state.leafFiles.get(instanceID);
	if (!registry) {
		registry = {
			files: new Map(),
			namespaces: new Map(),
			commonJS: new Map(),
			requireIds: new Set(),
			nonce: nodeBuiltin("node:crypto").randomUUID(),
			gate: handlers.gate,
			fail: handlers.fail,
			running: handlers.running ?? (() => false)
		};
		state.leafFiles.set(instanceID, registry);
	}
	for (const [filePath, url] of files) registry.files.set(realSlashPath(filePath), url);
}

/**
 * Record the namespace the api loaded a leaf's URL as (#626), so a shim of the leaf served afterwards takes its
 * export names from the module itself as well as from a scan of its source.
 * @param {string} instanceID - The instance.
 * @param {string} url - The URL the leaf was imported from.
 * @param {object} namespace - Its module namespace.
 * @returns {void}
 * @internal
 * @example
 * recordLeafNamespace("inst-a", url, await import(url));
 */
export function recordLeafNamespace(instanceID, url, namespace) {
	const registry = globalThis[STATE]?.leafFiles?.get(instanceID);
	if (registry && namespace !== null && typeof namespace === "object") registry.namespaces.set(url, namespace);
}

/**
 * The `module.exports` of a CommonJS leaf as the instance runs it (#626): the copy the api loaded, or — imported
 * before the api reached it — a copy evaluated now and handed to the api when it does, so the leaf runs once.
 * @param {string} instanceID - The instance.
 * @param {string} filePath - The leaf's absolute path.
 * @returns {*} Its `module.exports`.
 * @private
 */
function leafCommonJS(instanceID, filePath) {
	const registry = globalThis[STATE].leafFiles.get(instanceID);
	const key = realSlashPath(filePath);
	const known = registry.commonJS.get(key);
	if (known) return known.exports;
	const exports = requireInInstance(filePath, instanceID, { fresh: true });
	registry.commonJS.set(key, { exports, adopted: false });
	return exports;
}

/**
 * The api's side of {@link leafCommonJS} (#626): a CommonJS leaf a shim evaluated before the api loaded it is
 * taken over by the api's first load of it rather than evaluated again; any other load is recorded as the copy
 * shims read from.
 * @param {string} instanceID - The instance.
 * @param {string} filePath - The leaf's absolute path.
 * @param {() => *} load - Evaluates the leaf anew and returns its `module.exports`.
 * @param {boolean} [fresh=false] - A reload: always evaluate anew.
 * @returns {*} The `module.exports` the api uses.
 * @internal
 * @example
 * const exports = adoptLeafCommonJS(id, file, () => requireInInstance(file, id, { fresh: true }), false);
 */
export function adoptLeafCommonJS(instanceID, filePath, load, fresh = false) {
	const registry = globalThis[STATE]?.leafFiles?.get(instanceID);
	if (!registry) return load();
	const key = realSlashPath(filePath);
	const known = registry.commonJS.get(key);
	if (!fresh && known && !known.adopted) {
		known.adopted = true;
		return known.exports;
	}
	const exports = load();
	registry.commonJS.set(key, { exports, adopted: true });
	return exports;
}

/**
 * Whether an instance has a file as a leaf (#626).
 * @param {string} instanceID - The instance.
 * @param {string} file - The file (`file:` URL or path).
 * @returns {boolean} True for a leaf.
 * @internal
 * @example
 * isLeafFile("inst-a", "/app/api/math.mjs"); // true
 */
export function isLeafFile(instanceID, file) {
	return globalThis[STATE]?.leafFiles?.get(instanceID)?.files.has(realSlashPath(file)) === true;
}

/**
 * Whether a value an importer takes from a leaf is gated by the leaf's shim (#626): any function or object.
 * Only primitives — which can hold no code — pass as they are.
 * @param {*} value - The exported value.
 * @returns {boolean} True when the shim replaces it.
 * @internal
 * @example
 * isGatedLeafExport({ n: 1 }); // true
 * isGatedLeafExport(42); // false
 */
export function isGatedLeafExport(value) {
	return typeof value === "function" || (value !== null && typeof value === "object");
}

/**
 * Whether a function is supplied by the engine rather than written in JavaScript source (#626).
 * @param {Function} fn - The function.
 * @returns {boolean} True for a native function.
 * @internal
 * @example
 * isEngineFunction(Map.prototype.get); // true
 */
export function isEngineFunction(fn) {
	try {
		return /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(fn));
	} catch {
		// A revoked Proxy, or not a function: nothing of a module's to call through.
		return true;
	}
}

/**
 * The leaf an import from one instance file names (#626), decided from the importer — never from the query the
 * import itself carries: the importer's instance, the imported file's real path and the importer's. Null when
 * the importer carries no instance, the file is no leaf of that instance, or the file is the importer itself
 * (which covers a shim's import of the leaf it stands for).
 * @param {string} parentURL - The importer's URL.
 * @param {string|undefined} url - The resolved child URL.
 * @param {string|null} [instanceID] - The instance, when known otherwise (a require inside its scope).
 * @returns {{instanceID: string, leaf: string, importer: string, registry: LeafRegistry}|null} The leaf import.
 * @private
 */
function leafImport(parentURL, url, instanceID = null) {
	const leafFiles = globalThis[STATE]?.leafFiles;
	if (!leafFiles?.size || typeof url !== "string" || !url.startsWith("file:") || typeof parentURL !== "string") return null;
	const id = instanceID ?? queryParams(parentURL).get("slothlet_instance");
	const registry = id === null ? undefined : leafFiles.get(id);
	if (!registry) return null;
	const leaf = realSlashPath(url);
	if (!registry.files.has(leaf)) return null;
	const importer = realSlashPath(parentURL);
	if (importer === leaf) return null;
	return { instanceID: id, leaf, importer, registry };
}

/**
 * The URL of the shim one importer is served for a leaf (#626): the leaf's real file with the instance, the
 * importer and the instance's shim nonce, and nothing the import itself named.
 * @param {{instanceID: string, leaf: string, importer: string, registry: LeafRegistry}} info - The leaf import.
 * @returns {string} The shim URL.
 * @private
 */
function leafShimURL(info) {
	const query = new URLSearchParams({ slothlet_instance: info.instanceID });
	query.set(IMPORTER_PARAM, info.importer);
	query.set(SHIM_PARAM, info.registry.nonce);
	return `${nodeBuiltin("node:url").pathToFileURL(info.leaf).href}?${query}`;
}

/**
 * The resolution of a `require()` of a leaf (#626): the virtual id that loads the leaf's shim, recorded on the
 * instance so it leaves `require.cache` with the instance — Node remembers a parent's resolution of a request
 * for as long as the module it resolved to stays cached.
 * @param {{instanceID: string, leaf: string, importer: string, registry: LeafRegistry}} info - The leaf import.
 * @returns {ResolveResult} The resolution.
 * @private
 */
function leafRequireResult(info) {
	// Encoded, so the id names no file: require.cache keys a resolution by the file a URL names.
	const url = `${LEAF_REQUIRE_PREFIX}${encodeURIComponent(leafShimURL(info))}`;
	info.registry.requireIds.add(url);
	return { url, format: "module", shortCircuit: true };
}

/**
 * Source of the shim a leaf is served to one importer under Node (#626).
 *
 * An ES module leaf's shim imports the URL the api imports the leaf from — the module record the api runs — and
 * exports one binding per export name, each the instance's gate applied to the leaf's value: nothing is
 * re-exported raw. The names are the leaf's namespace keys when the api has loaded it, together with a scan of
 * its source (see `esm-export-names.mjs`), since a leaf imported first cannot be run here (a top-level `await`
 * anywhere in its graph rules out a synchronous load). A name the scan misses is not exported at all, so
 * importing it fails rather than reaching a raw function. The bindings are refilled — re-read and re-gated —
 * after every call the gate runs into the leaf. A CommonJS leaf is the {@link commonJSWrapperSource} wrapper over
 * the module the api runs, passed through the gate.
 * @param {string} url - The shim URL.
 * @param {object} result - The next load hook's result for it (format and source of the leaf's file).
 * @returns {object} The load result.
 * @private
 */
function leafShimSource(url, result) {
	const [base, query = ""] = splitQuery(url);
	const params = new URLSearchParams(query);
	const instanceID = params.get("slothlet_instance");
	const importer = params.get(IMPORTER_PARAM);
	const leaf = realSlashPath(base);
	const registry = globalThis[STATE].leafFiles.get(instanceID);
	const stateKey = `globalThis[Symbol.for(${JSON.stringify(STATE.description)})]`;
	const gate = `const g = ${stateKey}.leafGate(${JSON.stringify(instanceID)}, ${JSON.stringify(leaf)}, ${JSON.stringify(importer)});`;
	const filePath = nodeBuiltin("node:url").fileURLToPath(base);
	if (result?.format === "commonjs") {
		return { format: "module", shortCircuit: true, source: commonJSWrapperSource(filePath, instanceID, result.source, gate) };
	}
	const real = registry.files.get(leaf);
	const names = new Set();
	const namespace = registry.namespaces.get(real);
	if (namespace) for (const name of Object.keys(namespace)) names.add(name);
	const fs = nodeBuiltin("node:fs");
	const { createRequire } = nodeBuiltin("node:module");
	try {
		const text =
			result?.source == null
				? fs.readFileSync(filePath, "utf8")
				: typeof result.source === "string"
					? result.source
					: new TextDecoder().decode(result.source);
		for (const name of moduleExportNames(filePath, text, {
			readFile: (file) => fs.readFileSync(file, "utf8"),
			resolve: (specifier, fromFile) => createRequire(fromFile).resolve(specifier)
		}).keys())
			names.add(name);
	} catch (error) {
		// Without the module's own names there is nothing to build the shim from; refuse rather than serve the leaf.
		if (!namespace) registry.fail(leaf, importer, error);
	}
	names.delete("module.exports");
	const target = JSON.stringify(real);
	const lines = [`import * as real from ${target};`, gate];
	// Each export is a binding the shim fills from the leaf. The leaf runs before the shim, except in an import
	// cycle back through the importer, where a binding is still uninitialized: it is then filled as soon as the
	// leaf has run.
	const fills = [];
	[...names].forEach((name, n) => {
		lines.push(`let n${n};`, `export { n${n} as ${JSON.stringify(name)} };`);
		fills.push(`n${n} = g(${JSON.stringify([name])}, real[${JSON.stringify(name)}]);`);
	});
	lines.push(
		"const fill = () => {",
		"\ttry {",
		...fills.map((line) => `\t\t${line}`),
		"\t\treturn true;",
		"\t} catch {",
		"\t\treturn false;",
		"\t}",
		"};",
		"g.track(fill);",
		"if (!fill()) {",
		"\tlet tries = 0;",
		"\tconst retry = () => {",
		"\t\tif (!fill() && ++tries < 1000) (tries < 20 ? queueMicrotask : setTimeout)(retry);",
		"\t};",
		"\tqueueMicrotask(retry);",
		"}"
	);
	return { format: "module", shortCircuit: true, source: lines.join("\n") + "\n" };
}

/**
 * `require()` an ES module under its instance URL: return what Node's own `require(esm)` returns —
 * the namespace, its `"module.exports"` export when it has one, or for a module with a default export
 * (and no `__esModule` export) the namespace with `__esModule: true` added. The namespace is the one
 * an `import` of the same instance URL yields, so ESM and CommonJS importers of the instance share
 * one copy.
 * @param {string} url - The ES module's `file:` URL carrying the instance query.
 * @returns {*} The value `require()` returns.
 * @private
 */
function requireESM(url) {
	const namespace = requireNamespace(url);
	if ("module.exports" in namespace) return namespace["module.exports"];
	if (!("default" in namespace) || "__esModule" in namespace) return namespace;
	return requireVirtual(FACADE_PREFIX + url);
}

/**
 * The namespace of an ES module, loaded (and evaluated, when it has not run yet) synchronously: the module
 * record an `import` of the same URL yields.
 * @param {string} url - The module's URL.
 * @returns {object} Its namespace.
 * @private
 */
function requireNamespace(url) {
	return requireVirtual(ESM_PREFIX + url);
}

/**
 * Synchronously load one virtual module, without leaving it in `require.cache`.
 * @param {string} id - The virtual module id.
 * @returns {*} Its `require()` value.
 * @private
 */
function requireVirtual(id) {
	const requireFn = nodeBuiltin("node:module").createRequire(import.meta.url);
	try {
		return requireFn(id);
	} finally {
		delete requireFn.cache[id];
	}
}

/**
 * Whether a resolve/load context's conditions include `name` (an array on the import path; a Set on
 * Node 22's require path).
 * @param {Iterable<string>|undefined} conditions - The context's conditions.
 * @param {string} name - The condition.
 * @returns {boolean} True when present.
 * @private
 */
function hasCondition(conditions, name) {
	if (conditions == null) return false;
	return typeof conditions.has === "function" ? conditions.has(name) : Array.prototype.includes.call(conditions, name);
}

/**
 * Mark a `require()` resolution made inside an active instance scope (#534): a relative require from
 * a file of the scope that resolves to a possible ES module gets the instance query plus
 * {@link REQUIRE_PARAM}, so the load hook can serve it the instance's copy. CommonJS targets are
 * already served by the scope's private cache and are left alone.
 * @param {string} specifier - The specifier as written.
 * @param {object} context - Node's resolve context.
 * @param {ResolveResult} result - The next hook's result.
 * @param {{ instanceID: string, anchor: string }} active - The active scope.
 * @returns {ResolveResult} `result`, marked when the rule applies.
 * @private
 */
function markScopedRequire(specifier, context, result, active) {
	const url = result?.url;
	if (typeof url !== "string" || !url.startsWith("file:") || url.includes("?") || /\.(?:cjs|json|node)$/.test(url)) return result;
	if (!isFileSpecifier(specifier) || !hasCondition(context?.conditions, "require")) return result;
	const parent = context.parentURL;
	if (typeof parent !== "string" || !isInstanceScopedFile(parent, active.anchor) || !isInstanceScopedFile(url, parent)) return result;
	// A leaf required by another file of the instance is served its shim (#626).
	const leaf = leafImport(parent, url, active.instanceID);
	if (leaf) return leafRequireResult(leaf);
	const query = new URLSearchParams({ slothlet_instance: active.instanceID });
	query.set(REQUIRE_PARAM, "1");
	return { ...result, url: `${url}?${query}` };
}

/**
 * Serve a `require()` of a `.cjs` leaf made inside an instance scope its shim (#626). A CommonJS file is
 * otherwise served from the scope's private cache, which hands out the leaf's real `module.exports`; the shim
 * is an ES module whose `"module.exports"` export is the gated `module.exports`, which is what `require()`
 * of it returns.
 * @param {string} specifier - The specifier as written.
 * @param {object} context - Node's resolve context.
 * @param {ResolveResult} result - The next hook's result.
 * @param {{ instanceID: string, anchor: string }} active - The active scope.
 * @returns {ResolveResult|null} The shim's resolution, or null when the rule does not apply.
 * @private
 */
function scopedLeafRequire(specifier, context, result, active) {
	const url = result?.url;
	if (typeof url !== "string" || !url.startsWith("file:") || url.includes("?")) return null;
	if (!isFileSpecifier(specifier) || !hasCondition(context?.conditions, "require")) return null;
	const parent = context.parentURL;
	if (typeof parent !== "string" || !isInstanceScopedFile(parent, active.anchor)) return null;
	if (!url.endsWith(".cjs")) return null;
	const leaf = leafImport(parent, url, active.instanceID);
	return leaf ? leafRequireResult(leaf) : null;
}

/**
 * Serve a `require()` of a leaf made outside an instance scope — a `createRequire()` in an ES module leaf, or a
 * CommonJS leaf requiring at call time — its shim (#626). Such a require names no instance: its parent is a
 * plain file path. The instance is the one the parent is a file of; when several instances share the file, the
 * one with a call running decides, and a require no single instance can claim is refused.
 * @param {object} context - Node's resolve context.
 * @param {ResolveResult} result - The next hook's result.
 * @returns {ResolveResult|null} The shim's resolution, or null when the child is no leaf of the parent's instance.
 * @private
 */
function unscopedLeafRequire(context, result) {
	const leafFiles = globalThis[STATE]?.leafFiles;
	const url = result?.url;
	const parent = context?.parentURL;
	if (!leafFiles?.size || typeof url !== "string" || !url.startsWith("file:") || typeof parent !== "string") return null;
	if (!hasCondition(context?.conditions, "require")) return null;
	const parentPath = realSlashPath(parent);
	// A file resolving itself (how slothlet loads a CommonJS file) is no import of another leaf.
	if (realSlashPath(url) === parentPath) return null;
	const candidates = [];
	for (const [instanceID, registry] of leafFiles) {
		if (!registry.files.has(realSlashPath(url))) continue;
		const own = registry.files.has(parentPath) || instanceCommonJSFiles(instanceID).some((file) => realSlashPath(file) === parentPath);
		if (own) candidates.push(instanceID);
	}
	if (candidates.length === 0) return null;
	const running = candidates.filter((instanceID) => leafFiles.get(instanceID).running());
	const chosen = candidates.length === 1 ? candidates[0] : running.length === 1 ? running[0] : null;
	if (chosen === null) {
		throw new SlothletError("LEAF_IMPORT_AMBIGUOUS", { leaf: realSlashPath(url), importer: parentPath, count: candidates.length }, null, {
			validationError: true
		});
	}
	const leaf = leafImport(parent, url, chosen);
	return leaf ? leafRequireResult(leaf) : null;
}

/**
 * Source of the ES module that stands in for a CommonJS helper imported by an instance (#534): it
 * runs the file through the instance's private CommonJS cache and exports what Node's own
 * ESM-to-CommonJS import exports — `default` (`module.exports`), `"module.exports"`, and the named
 * exports found by a static scan of the source, read from `module.exports` once it has run.
 * @param {string} filePath - Absolute path of the CommonJS file.
 * @param {string} instanceID - The instance ID.
 * @param {string|null|undefined|Uint8Array} source - Its source, when the loader already read it.
 * @param {string|null} [gate=null] - For a leaf's shim (#626): a statement declaring `g`, the gate its
 *   `module.exports` and each named export is passed through.
 * @returns {string} The wrapper's ES module source.
 * @internal
 * @example
 * commonJSWrapperSource("/app/lib/state.cjs", "inst-a", null);
 */
export function commonJSWrapperSource(filePath, instanceID, source, gate = null) {
	const fs = nodeBuiltin("node:fs");
	const { createRequire } = nodeBuiltin("node:module");
	const text = source == null ? fs.readFileSync(filePath, "utf8") : typeof source === "string" ? source : new TextDecoder().decode(source);
	const names = new Set(
		commonJSExportNames(filePath, text, {
			readFile: (file) => fs.readFileSync(file, "utf8"),
			resolve: (specifier, fromFile) => createRequire(fromFile).resolve(specifier)
		})
	);
	// Like Node, a module that has already run contributes the keys it actually exports.
	const leafCopy = globalThis[STATE]?.leafFiles?.get(instanceID)?.commonJS.get(realSlashPath(filePath));
	const loaded = leafCopy ? { loaded: true, exports: leafCopy.exports } : globalThis[STATE]?.scopes.get(instanceID)?.get(filePath);
	if (loaded?.loaded && loaded.exports !== null && (typeof loaded.exports === "object" || typeof loaded.exports === "function")) {
		for (const key of Object.keys(loaded.exports)) if (key !== "default" && key.isWellFormed()) names.add(key);
	}
	names.delete("module.exports");
	const required = `globalThis[Symbol.for(${JSON.stringify(STATE.description)})].requireCJS(${JSON.stringify(filePath)}, ${JSON.stringify(instanceID)})`;
	// A leaf's shim reads every export through the gated module.exports, so each function comes out gated.
	const lines = gate ? [gate, `const m = g(["default"], ${required});`] : [`const m = ${required};`];
	lines.push("export default m;", 'export { m as "module.exports" };');
	let n = 0;
	for (const name of names) {
		lines.push(`const n${n} = m == null ? undefined : m[${JSON.stringify(name)}];`, `export { n${n} as ${JSON.stringify(name)} };`);
		n++;
	}
	return lines.join("\n") + "\n";
}

/**
 * Load-hook body for a URL carrying the instance marker (#534).
 * @param {string} url - The module URL.
 * @param {object} context - Node's load context.
 * @param {Function} nextLoad - Node's next load function.
 * @returns {object} The load result.
 * @private
 */
function loadInstanceModule(url, context, nextLoad) {
	if (url.startsWith(ESM_PREFIX)) {
		const target = JSON.stringify(url.slice(ESM_PREFIX.length));
		return { format: "module", shortCircuit: true, source: `import * as ns from ${target};\nexport { ns as "module.exports" };\n` };
	}
	if (url.startsWith(LEAF_REQUIRE_PREFIX)) {
		// What require() of the shim returns, as Node's own require() would shape it.
		const target = JSON.stringify(decodeURIComponent(url.slice(LEAF_REQUIRE_PREFIX.length)));
		return {
			format: "module",
			shortCircuit: true,
			source: [
				`import * as ns from ${target};`,
				"let out = ns;",
				'if ("module.exports" in ns) out = ns["module.exports"];',
				'else if ("default" in ns && !("__esModule" in ns)) {',
				"\tout = {};",
				"\tfor (const key of Object.keys(ns)) Object.defineProperty(out, key, { enumerable: true, get: () => ns[key] });",
				'\tObject.defineProperty(out, "__esModule", { value: true });',
				"}",
				'export { out as "module.exports" };',
				""
			].join("\n")
		};
	}
	if (url.startsWith(FACADE_PREFIX)) {
		const target = JSON.stringify(url.slice(FACADE_PREFIX.length));
		return {
			format: "module",
			shortCircuit: true,
			source: `export * from ${target};\nexport { default } from ${target};\nexport const __esModule = true;\n`
		};
	}
	const result = nextLoad(url, context);
	if (!url.startsWith("file:")) return result;
	const [base, query = ""] = splitQuery(url);
	const params = new URLSearchParams(query);
	// A leaf imported by another file of the instance (#626): served as its shim only under the nonce of the
	// instance it names, which only the resolve hook writes.
	if (params.has(IMPORTER_PARAM)) {
		const registry = globalThis[STATE]?.leafFiles?.get(params.get("slothlet_instance"));
		if (registry && params.get(SHIM_PARAM) === registry.nonce) return leafShimSource(url, result);
	}
	if (params.has(REQUIRE_PARAM)) {
		// require() of a file in an instance scope: an ES module is served the instance's copy;
		// anything else is CommonJS (or JSON/addon) and already served by the scope's private cache.
		if (result?.format !== "module") return result;
		params.delete(REQUIRE_PARAM);
		const target = JSON.stringify(`${base}?${params}`);
		return {
			format: "commonjs",
			shortCircuit: true,
			source: `module.exports = globalThis[Symbol.for(${JSON.stringify(STATE.description)})].requireESM(${target});\n`
		};
	}
	const instanceID = params.get("slothlet_instance");
	if (result?.format !== "commonjs" || instanceID === null) return result;
	return {
		format: "module",
		shortCircuit: true,
		source: commonJSWrapperSource(nodeBuiltin("node:url").fileURLToPath(base), instanceID, result.source)
	};
}

/**
 * Resolve-result shape shared by Node's resolve hooks.
 * @typedef {object} ResolveResult
 * @property {string} url - The resolved module URL.
 * @property {string} [format] - The module format hint.
 * @property {boolean} [shortCircuit] - Whether the chain was short-circuited.
 * @internal
 */

/**
 * Node's next-in-chain resolve function.
 * @callback NextResolve
 * @param {string} specifier - The specifier to resolve.
 * @param {object} [context] - The resolve context.
 * @returns {ResolveResult|Promise<ResolveResult>} The resolution.
 * @internal
 */

/**
 * Apply the propagation rule to one resolution result.
 * @param {string} specifier - The specifier as written.
 * @param {object} context - Node's resolve context (`parentURL`).
 * @param {ResolveResult} result - The next hook's result.
 * @returns {ResolveResult} `result`, with its url carrying the instance query when it applies.
 * @private
 */
function applyToResult(specifier, context, result) {
	const parentURL = context?.parentURL;
	if (typeof parentURL === "string" && parentURL.includes(MARKER) && queryParams(parentURL).has("slothlet_instance")) {
		// Another file of the instance importing a leaf — by any specifier, with any query — is served the
		// leaf's shim (#626). Decided from the importer: what the import names is never honored.
		const leaf = leafImport(parentURL, result?.url);
		if (leaf) {
			recordImport(leaf.instanceID, parentURL, leaf.leaf);
			// A require() (createRequire() in a module of the instance) gets the virtual id, never a URL naming the
			// leaf's file, which require.cache would keep the shim under for every later require of the file.
			if (hasCondition(context?.conditions, "require")) return leafRequireResult(leaf);
			return { ...result, url: leafShimURL(leaf), format: undefined };
		}
		const url = propagateInstanceQuery(specifier, parentURL, result?.url);
		// The child is the instance's own copy: an edge of its import graph.
		if (typeof url === "string" && queryParams(url).has("slothlet_instance")) {
			const instanceID = queryParams(parentURL).get("slothlet_instance");
			if (instanceID) recordImport(instanceID, parentURL, url);
		}
		return url === result?.url ? result : { ...result, url };
	}
	const active = globalThis[STATE]?.active;
	if (!active) return unscopedLeafRequire(context, result) ?? result;
	const leafRequire = scopedLeafRequire(specifier, context, result, active);
	if (leafRequire) {
		recordImport(active.instanceID, parentURL, result.url);
		return leafRequire;
	}
	// A require inside an instance's CommonJS scope (see requireInInstance): its relative files are the
	// instance's copies, so the require is an edge of the instance's graph.
	const url = result?.url;
	if (typeof parentURL === "string" && parentURL.startsWith("file:") && typeof url === "string" && url.startsWith("file:")) {
		if (isFileSpecifier(specifier) && isInstanceScopedFile(url, parentURL)) recordImport(active.instanceID, parentURL, url);
	}
	return markScopedRequire(specifier, context, result, active);
}

/**
 * Register the resolve and load hooks with Node, once per process (idempotent across slothlet copies).
 * The resolve hook copies a leaf's instance query onto its relative imports and marks relative
 * `require()`s made inside an instance scope; the load hook serves the cross-module-system cases
 * (#534) and passes every unmarked URL straight through.
 * Uses the synchronous in-thread `module.registerHooks()` (Node >= 22.15 / 23.5, slothlet's engines
 * floor). The off-thread `module.register()` is deliberately not used: it adds a cross-thread round
 * trip to every import in the process and reorders module evaluation enough to break leaves that
 * start a fire-and-forget runtime import. A host without `registerHooks()` is left untouched.
 * @param {object} nodeModule - The `node:module` namespace.
 * @param {object} [registry=globalThis] - Where the process-wide "registered" flag lives; the global
 *   object in production, so every slothlet copy in the process sees one registration.
 * @returns {boolean} True when a hook is (now or already) registered.
 * @internal
 * @example
 * installInstanceImportHooks(await import("node:module"));
 */
export function installInstanceImportHooks(nodeModule, registry = globalThis) {
	if (registry[INSTALLED]) return true;
	if (typeof nodeModule?.registerHooks === "function") {
		sharedState();
		nodeModule.registerHooks({
			resolve: (specifier, context, nextResolve) => {
				// The virtual modules behind require(esm) (#534, #626) resolve to themselves — for slothlet's own
				// code. A module of an instance naming one would reach a leaf past its shim, so it is not resolved.
				if (VIRTUAL_PREFIXES.some((prefix) => specifier.startsWith(prefix))) {
					const parent = context?.parentURL;
					if (
						typeof parent === "string" &&
						queryParams(parent).has("slothlet_instance") &&
						!VIRTUAL_PREFIXES.some((prefix) => parent.startsWith(prefix))
					) {
						return applyToResult(specifier, context, nextResolve(specifier, context));
					}
					return { url: specifier, format: "module", shortCircuit: true };
				}
				return applyToResult(specifier, context, nextResolve(specifier, context));
			},
			// Only instance-marked URLs are touched; every other load passes straight through. The text check is a
			// cheap filter on the hottest path; loadInstanceModule parses the parameters it acts on.
			load: (url, context, nextLoad) =>
				url.includes(MARKER) || url.startsWith(LEAF_REQUIRE_PREFIX) ? loadInstanceModule(url, context, nextLoad) : nextLoad(url, context)
		});
	} else {
		return false;
	}
	Object.defineProperty(registry, INSTALLED, { value: true, enumerable: false });
	return true;
}

/**
 * Whether Node loads a file as CommonJS, decided the way Node decides it: `.cjs` always; `.js` by the
 * nearest `package.json` `type` (the first one found ends the walk), and with no `type` by syntax
 * detection (the source compiles as a CommonJS function body). Used by the vite plugin, which sees
 * file ids rather than Node's resolved formats.
 * @param {string} filePath - Absolute file path.
 * @returns {boolean} True when the file is CommonJS.
 * @internal
 * @example
 * isCommonJSFile("/app/lib/state.cjs"); // true
 */
export function isCommonJSFile(filePath) {
	if (filePath.endsWith(".cjs")) return true;
	if (!filePath.endsWith(".js")) return false;
	const fs = nodeBuiltin("node:fs");
	const path = nodeBuiltin("node:path");
	for (let dir = path.dirname(filePath); ; dir = path.dirname(dir)) {
		const manifest = path.join(dir, "package.json");
		if (fs.existsSync(manifest)) {
			let type;
			try {
				type = JSON.parse(fs.readFileSync(manifest, "utf8"))?.type;
			} catch {
				// Malformed package.json: leave the file to the host's own loader, which reports it.
				return false;
			}
			if (type === "module" || type === "commonjs") return type === "commonjs";
			break;
		}
		if (path.dirname(dir) === dir || path.basename(dir) === "node_modules") break;
	}
	try {
		const source = fs.readFileSync(filePath, "utf8").replace(/^#!.*/, "");
		nodeBuiltin("node:vm").compileFunction(source, ["exports", "require", "module", "__filename", "__dirname"]);
		return true;
	} catch {
		return false;
	}
}

/**
 * Source of the shim the vite plugin serves for an import of an instance file by another file of the instance
 * (#626). The plugin runs in vite's server, which cannot tell a leaf from a helper — the instance that knows
 * lives in the process running the modules — so the shim decides there, when it runs: a leaf is imported from
 * the URL the api runs it from and its exports go through the instance's gate; any other file is imported as
 * the per-instance copy the import would otherwise have resolved to, and its exports pass through unchanged.
 *
 * A vite module reads another's exports as properties of an exports object at the moment of use rather than as
 * bindings fixed at link time, so the shim defines one getter per export of the module it imported: the names
 * are exactly the module's, every binding stays live, and a reassigned function is gated as it is read.
 * @param {string} id - The shim id (the child's id plus the importer parameter).
 * @returns {string} The shim's code.
 * @internal
 * @example
 * viteLeafShimSource("/app/api/db/query.mjs?slothlet_instance=a&slothlet_importer=%2Fapp%2Fapi%2Freport.mjs");
 */
export function viteLeafShimSource(id) {
	const [base, query = ""] = splitQuery(id);
	const params = new URLSearchParams(query);
	const instanceID = params.get("slothlet_instance");
	const importer = params.get(IMPORTER_PARAM);
	const shared = params.has(SHARED_PARAM);
	for (const key of SLOTHLET_PARAMS) params.delete(key);
	// What the import would have resolved to had the file been no leaf: the instance's copy, or the shared one.
	if (!shared) params.set("slothlet_instance", instanceID);
	const leaf = realSlashPath(base);
	const rest = params.toString();
	// The fallback in the form vite resolved the import to (a path id), so it names the same module.
	const fallback = `${leaf}${rest ? `?${rest}` : ""}`;
	const args = [instanceID, leaf, importer, fallback].map((value) => JSON.stringify(value)).join(", ");
	return [
		`const shim = globalThis[Symbol.for(${JSON.stringify(STATE.description)})].leafShim(${args});`,
		"const real = await __vite_ssr_dynamic_import__(shim.url);",
		"for (const name of Object.keys(real)) {",
		"\tObject.defineProperty(__vite_ssr_exports__, name, { enumerable: true, configurable: true, get: () => shim.gate([name], real[name]) });",
		"}",
		""
	].join("\n");
}

/**
 * Whether a vite id names a script file vite may run as a module.
 * @type {RegExp}
 * @private
 */
const SCRIPT_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/;

/**
 * The shim id the vite plugin resolves an import to (#626), or null. Every import of a script file by a module
 * that carries an instance is shimmed — the plugin runs in vite's server, which cannot tell a leaf from a
 * helper, so the shim decides at runtime. Decided from the importer: the child's own slothlet parameters are
 * dropped and the importer's instance applies. Not shimmed: a file importing itself, and a shim's import of the
 * module it stands for (an importer carrying the importer parameter whose file is the child).
 * @param {string} importer - The importer's id.
 * @param {string} id - The resolved child id.
 * @param {boolean} [shared=false] - The child's fallback is its shared copy, not the instance's.
 * @returns {string|null} The shim id.
 * @internal
 * @example
 * viteShimId("/app/api/report.mjs?slothlet_instance=a", "/app/api/db/query.mjs");
 */
export function viteShimId(importer, id, shared = false) {
	if (typeof id !== "string" || typeof importer !== "string") return null;
	const importerParams = queryParams(importer);
	const instanceID = importerParams.get("slothlet_instance");
	if (instanceID === null) return null;
	const [rawBase, query = ""] = splitQuery(id);
	let base = rawBase.startsWith("/@fs/") ? rawBase.slice(4) : rawBase;
	if (!SCRIPT_FILE.test(base)) {
		// A trailing `#fragment` an import carried: the file is the part before it.
		const hash = base.lastIndexOf("#");
		if (hash === -1 || !SCRIPT_FILE.test(base.slice(0, hash))) return null;
		base = base.slice(0, hash);
	}
	const child = realSlashPath(base);
	if (child === realSlashPath(splitQuery(importer)[0])) return null;
	const params = new URLSearchParams(query);
	for (const key of SLOTHLET_PARAMS) params.delete(key);
	params.set("slothlet_instance", instanceID);
	params.set(IMPORTER_PARAM, realSlashPath(splitQuery(importer)[0]));
	if (shared) params.set(SHARED_PARAM, "1");
	return `${child}?${params}`;
}

/**
 * The specifier a vite module's dynamic `import()` is given (#626): for a relative, absolute or `file:`
 * specifier naming a leaf of the importer's instance, the shim id this importer is served for it; anything else
 * unchanged. Runs in the process running the module, where the instance's leaves are known.
 * @param {*} specifier - What the module passed to `import()`.
 * @param {string} importer - The module's vite id.
 * @returns {*} The specifier to import.
 * @internal
 * @example
 * viteLeafImportSpecifier("../db/query.mjs?module=x", "/app/api/report.mjs?slothlet_instance=a");
 */
export function viteLeafImportSpecifier(specifier, importer) {
	if (typeof specifier !== "string" || typeof importer !== "string") return specifier;
	const instanceID = queryParams(importer).get("slothlet_instance");
	const registry = instanceID === null ? undefined : globalThis[STATE]?.leafFiles?.get(instanceID);
	if (!registry) return specifier;
	const { pathToFileURL } = nodeBuiltin("node:url");
	const importerPath = realSlashPath(splitQuery(importer)[0]);
	let url;
	try {
		if (specifier.startsWith("file:")) url = specifier;
		else if (specifier.startsWith("/") || /^[A-Za-z]:[\\/]/.test(specifier)) url = pathToFileURL(specifier.split("?")[0]).href;
		else if (specifier.startsWith("./") || specifier.startsWith("../")) url = new URL(specifier, pathToFileURL(importerPath)).href;
		else return specifier;
	} catch {
		return specifier;
	}
	const leaf = realSlashPath(url);
	if (leaf === importerPath || !registry.files.has(leaf)) return specifier;
	const query = new URLSearchParams({ slothlet_instance: instanceID });
	query.set(IMPORTER_PARAM, importerPath);
	return `${leaf}?${query}`;
}

/**
 * The hooks of slothlet's vite plugin (#518, #534, #626): the per-instance helper rule and the leaf shims
 * inside a vite module graph — for leaves loaded through vite (under vitest, or a consumer's `import` hook),
 * where Node's loader hooks never see a leaf's imports. The plugin itself ships as `@cldmv/slothlet-vite`;
 * {@link slothletInstanceImports} is the deprecated in-core alias. Both are these hooks under a name.
 *
 * - `resolveId` copies the importer's instance query onto a relative or `file:` import, and serves an import
 *   of an instance script file by another file of the instance the leaf shim ({@link viteLeafShimSource}).
 * - `transform` records each instance module's imports in the process that runs it.
 * - `load` serves the leaf shims, and loads a CommonJS helper imported under an instance id (#534) as the same
 *   ES module wrapper the Node load hook generates, so the file runs through the instance's private CommonJS
 *   cache in the process running the modules.
 * @returns {{resolveId: Function, transform: object, load: Function}} The hooks, to spread into a vite plugin.
 * @internal
 * @example
 * const plugin = { name: "slothlet-vite", enforce: "pre", ...instanceImportsPluginHooks() };
 */
export function instanceImportsPluginHooks() {
	return {
		/**
		 * Resolve a relative/`file:` import of a slothlet leaf with the leaf's instance query.
		 * @param {string} source - The specifier as written.
		 * @param {string|undefined} importer - The importing module's id.
		 * @param {object} [options] - Vite resolve options.
		 * @returns {Promise<object|null>} The resolution, or null to defer to other resolvers.
		 */
		async resolveId(source, importer, options) {
			if (typeof importer !== "string" || !queryParams(importer).has("slothlet_instance")) return null;
			const subpath = typeof source === "string" && source.startsWith("#");
			if (!isFileSpecifier(source) && !subpath) return null;
			const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
			if (!resolved || resolved.external) return resolved;
			// A shim's import of the module it stands for is exactly what the shim names: the leaf's own URL, or the
			// file's copy its import would have resolved to (shared, for a `#imports` target).
			if (queryParams(importer).has(IMPORTER_PARAM) && realSlashPath(resolved.id) === realSlashPath(splitQuery(importer)[0]))
				return resolved;
			// A relative import reaching into another package stays that package's shared module, as before.
			if (!subpath && !isInstanceScopedFile(resolved.id, importer)) return resolved;
			const id = subpath ? resolved.id : propagateInstanceQuery(source, importer, resolved.id);
			// Another file of the instance importing a script file is served the shim that gates it if it turns
			// out to be a leaf (#626); its fallback is what the import resolves to otherwise. A shim's own import of
			// the module it stands for is never shimmed again.
			const shim = viteShimId(importer, id, !queryParams(id).has("slothlet_instance"));
			if (shim) return { ...resolved, id: shim };
			return id === resolved.id ? resolved : { ...resolved, id };
		},
		/**
		 * Record an instance module's imports where the module runs. A vite module graph is resolved in the
		 * server, not in the process that evaluates the modules, so each instance ES module gets one statement
		 * appended that records the files it imports into that process's instance graph (see
		 * {@link instanceImporters}). Appended, so no line of the module moves.
		 */
		transform: {
			order: "post",
			/**
			 * @param {string} code - The module's code, already compiled to JavaScript.
			 * @param {string} id - The module id.
			 * @returns {Promise<object|null>} The code with the registration appended, or null.
			 */
			async handler(code, id) {
				if (typeof id !== "string") return null;
				const params = queryParams(id);
				const instanceID = params.get("slothlet_instance");
				if (instanceID === null || params.has(IMPORTER_PARAM)) return null;
				const [base] = splitQuery(id);
				if (isCommonJSFile(base)) return null;
				let ast;
				try {
					ast = this.parse(code);
				} catch {
					// Code this parser cannot read is left as it is; its imports go unrecorded.
					return null;
				}
				// Static imports and re-exports, and dynamic import() calls with a literal specifier anywhere in the module.
				const specifiers = new Set();
				// Every dynamic import()'s specifier expression, to route through the leaf check (#626).
				const dynamicSources = [];
				const visit = (node) => {
					if (!node || typeof node !== "object") return;
					if (Array.isArray(node)) {
						for (const child of node) visit(child);
						return;
					}
					if (typeof node.type !== "string") return;
					const isImport = /^(?:ImportDeclaration|ExportNamedDeclaration|ExportAllDeclaration|ImportExpression)$/.test(node.type);
					const source = isImport ? node.source?.value : undefined;
					if (typeof source === "string" && isFileSpecifier(source)) specifiers.add(source);
					if (node.type === "ImportExpression" && node.source && typeof node.source.start === "number") dynamicSources.push(node.source);
					for (const key of Object.keys(node)) if (key !== "type") visit(node[key]);
				};
				visit(ast.body);
				const children = [];
				for (const specifier of specifiers) {
					const resolved = await this.resolve(specifier, id);
					// A shim whose fallback is a shared file (a `#imports` target) stands for no file of the instance.
					const params = resolved && !resolved.external ? queryParams(resolved.id) : null;
					if (params?.has("slothlet_instance") && !params.has(SHARED_PARAM)) children.push(resolved.id);
				}
				if (!children.length && !dynamicSources.length) return null;
				const stateKey = `globalThis[Symbol.for(${JSON.stringify(STATE.description)})]`;
				// A dynamic import() names its module only when it runs, past the resolve this plugin sees with the
				// importer: its specifier is routed through the leaf check in the process running the module, which
				// turns a leaf of the instance into its shim id. Rewritten in place, from the end, so no line moves.
				let out = code;
				for (const source of dynamicSources.sort((a, b) => b.start - a.start)) {
					const expression = out.slice(source.start, source.end);
					out = `${out.slice(0, source.start)}((s) => ${stateKey}?.leafImport?.(s, ${JSON.stringify(id)}) ?? s)(${expression})${out.slice(source.end)}`;
				}
				if (children.length) {
					out += `\n;${stateKey}?.recordImports?.(${JSON.stringify(instanceID)}, ${JSON.stringify(id)}, ${JSON.stringify(children)});\n`;
				}
				return { code: out, map: null };
			}
		},
		/**
		 * Load a CommonJS helper carrying an instance query as its per-instance ES module wrapper.
		 * @param {string} id - The module id.
		 * @returns {object|null} The wrapper code, or null to defer to vite's own loading.
		 */
		load(id) {
			if (typeof id !== "string") return null;
			const params = queryParams(id);
			const instanceID = params.get("slothlet_instance");
			if (instanceID === null) return null;
			if (params.has(IMPORTER_PARAM)) return { code: viteLeafShimSource(id), map: null };
			const [base] = splitQuery(id);
			if (!isCommonJSFile(base)) return null;
			return { code: commonJSWrapperSource(base, instanceID, null) };
		}
	};
}

/**
 * Vite plugin applying slothlet's instance rules inside a vite module graph — the same hooks as the
 * `@cldmv/slothlet-vite` plugin ({@link instanceImportsPluginHooks}).
 * @deprecated Install `@cldmv/slothlet-vite` and use its default export instead; this alias stays for
 *   compatibility.
 * @returns {object} A vite plugin (`name`, `enforce`, `resolveId`, `transform`, `load`).
 * @public
 * @example
 * // vitest.config.mjs
 * import { slothletInstanceImports } from "@cldmv/slothlet/helpers/instance-imports";
 * export default defineConfig({ plugins: [slothletInstanceImports()] });
 */
export function slothletInstanceImports() {
	return { name: "slothlet-instance-imports", enforce: "pre", ...instanceImportsPluginHooks() };
}
