/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/helpers/instance-imports.mjs
 *	@Date: 2026-09-28T20:32:55-07:00 (1790652775)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:03:25-07:00 (1792339405)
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
 * sees who calls it. When another file of the instance imports a leaf's file — however it names it — the resolve
 * hook serves it a shim of that file instead ({@link registerLeafFiles} tells the hook which files are leaves):
 * the shim reads the module instance the api runs and hands out every export through the instance's gate (see
 * `handlers/leaf-imports.mjs`). Helper files outside the api tree stay real imports. Under vite the same shims are
 * served by the plugin hooks below, which decide at runtime; a browser has no hook at all.
 *
 * Nothing a module can read from the process-wide state reaches a leaf's own value: the leaf registry, loaded
 * namespaces, CommonJS copies and nonces are module-private; each shim claims its gate once with a single-use
 * handle; the entry points generated code calls are fixed; and the hook paths call built-ins captured when this
 * module loaded (see `primordials.mjs`).
 */

import { commonJSExportNames } from "./cjs-export-names.mjs";
import { moduleExportNames } from "./esm-export-names.mjs";
import { SlothletError } from "@cldmv/slothlet/errors";
import {
	ArrayPrototypeJoin,
	ArrayPrototypePush,
	ObjectKeys,
	JSONStringify,
	MapPrototypeDelete,
	MapPrototypeForEach,
	ObjectHasOwn,
	MapPrototypeGet,
	MapPrototypeGetSize,
	MapPrototypeHas,
	MapPrototypeSet,
	ObjectDefineProperty,
	ObjectFreeze,
	SafeMap,
	SafeSet,
	SafeURLSearchParams,
	SetPrototypeAdd,
	SetPrototypeDelete,
	SetPrototypeForEach,
	SetPrototypeGetSize,
	StringPrototypeEndsWith,
	StringPrototypeIndexOf,
	StringPrototypeSlice,
	StringPrototypeStartsWith,
	SetPrototypeHas,
	URLPrototypeGetHref,
	SafeURL,
	URLSearchParamsPrototypeDelete,
	URLSearchParamsPrototypeGet,
	URLSearchParamsPrototypeHas,
	URLSearchParamsPrototypeSet,
	URLSearchParamsPrototypeToString,
	decodeURIComponentSafe
} from "./primordials.mjs";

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
 * The query parameter carrying the random mark of the copy the api imports a leaf from (#626). Never carried to a
 * leaf's own imports, so no module can build the URL of the api's copy from its own.
 * @type {string}
 * @internal
 */
export const LEAF_COPY_PARAM = "slothlet_leaf";

/**
 * The marker a parent's URL/id must carry for its imports to be rewritten.
 * @type {string}
 * @private
 */
const MARKER = "slothlet_instance=";

/**
 * Flag marking the Node hooks as registered by this copy of slothlet (#626). Each copy registers its own: a copy
 * keeps its leaf registry private, so its hooks are the only ones that can act on its instances.
 * @type {symbol}
 * @private
 */
const INSTALLED = Symbol("@cldmv/slothlet.instanceImportHooks");

/**
 * Where this copy records that its hooks are registered.
 * @type {object}
 * @private
 */
const OWN_REGISTRY = {};

/**
 * Node builtins this module's hook paths call, captured when it loads so a module of an instance cannot replace
 * them under the hooks (#626). Null outside Node (a browser bundle, a vite config evaluated elsewhere).
 * @type {{fileURLToPath: Function, pathToFileURL: Function, realpath: Function, readFileSync: Function, createRequire: Function, randomUUID: Function}|null}
 * @private
 */
const NODE = (() => {
	const builtin = globalThis.process?.getBuiltinModule;
	if (typeof builtin !== "function") return null;
	const url = builtin("node:url");
	const fs = builtin("node:fs");
	return {
		fileURLToPath: url.fileURLToPath,
		pathToFileURL: url.pathToFileURL,
		realpath: fs.realpathSync.native,
		readFileSync: fs.readFileSync,
		createRequire: builtin("node:module").createRequire,
		randomUUID: builtin("node:crypto").randomUUID
	};
})();

/**
 * The leaf files of each instance this copy registered (#626), with what its shims are built from. Module-private:
 * nothing here is reachable from the process-wide state a module can read.
 * @type {Map<string, LeafRegistry>}
 * @private
 */
const LEAF_REGISTRIES = new SafeMap();

/**
 * Single-use handles of the shims this copy served (#626): each generated shim names its own, and claims its gate
 * with it once, as it evaluates. Random, never listed anywhere a module can read, and gone once claimed.
 * @type {Map<string, {instanceID: string, leaf: string, importer: string, filePath: string, commonJS: boolean}>}
 * @private
 */
const SHIM_TOKENS = new SafeMap();

/**
 * The shim URL behind each virtual `require()` id (#626): the id itself is random, so `require.cache` lists nothing
 * that names an importer or a nonce.
 * @type {Map<string, string>}
 * @private
 */
const REQUIRE_TARGETS = new SafeMap();

/**
 * `data:` and `blob:` modules a file of an instance imported (#626), with the instance and the file: such a module
 * carries no instance tag of its own, and its imports answer as the file's.
 * @type {Map<string, {instanceID: string, importer: string}>}
 * @private
 */
const DATA_PARENTS = new SafeMap();


/**
 * The global key this copy's shims claim their gate through (#626): one per copy, its function fixed (not
 * writable, not configurable), so no module can stand in for it — and useless without a handle a shim names.
 * @type {symbol|null}
 * @private
 */
const CLAIM_KEY = NODE ? Symbol.for(`@cldmv/slothlet.claimShim.${NODE.randomUUID()}`) : null;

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
const VIRTUAL_PREFIXES = ObjectFreeze([ESM_PREFIX, FACADE_PREFIX, LEAF_REQUIRE_PREFIX]);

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
 * @property {(specifier: string, importer: string) => string} [leafImport] - Routes a vite module's dynamic
 *   `import()` specifier through the leaf check (#626).
 * @property {(instanceID: string, leaf: string, importer: string, fallback: string) => object} [leafShim] - A vite
 *   shim's runtime decision (#626). The function entries are fixed (not writable, not configurable); no leaf's own
 *   value, nonce or registry is reachable from this state.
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
 * @property {() => string|null} callerFile - The file of the module whose call of the instance runs now, or null.
 * @property {(url: string) => Promise<object>} load - The api's own import of a leaf's copy (vite's runner under
 *   vite), for a vite shim served before the api loaded the leaf.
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
		state = { scopes: new Map(), active: null };
		ObjectDefineProperty(globalThis, STATE, { value: state, enumerable: false, configurable: false, writable: false });
	}
	/**
	 * Define one entry point generated modules call, fixed so no module can replace it (#626): a module of an
	 * instance can read this state, and an entry it could swap would be handed what the generated code passes.
	 * @param {string} name - The entry.
	 * @param {Function} fn - Its function.
	 */
	const fixed = (name, fn) => {
		if (!ObjectHasOwn(state, name))
			ObjectDefineProperty(state, name, { value: fn, enumerable: true, configurable: false, writable: false });
	};
	fixed("requireESM", requireESM);
	// A CommonJS helper an instance's ES module wrapper runs, from the instance's private copy (#534). A leaf is
	// never served here: its shim reaches the copy the api runs through its own single-use handle (#626).
	fixed("requireCJS", (filePath, instanceID) => {
		if (isLeafAnywhere(filePath))
			throw new SlothletError("LEAF_IMPORT_UNLOADABLE", { leaf: realSlashPath(filePath), importer: "requireCJS" }, null);
		return requireInInstance(filePath, instanceID);
	});
	fixed("recordImports", (instanceID, parent, children) => {
		for (let i = 0; i < children.length; i++) recordImport(instanceID, parent, children[i]);
	});
	// A vite module's dynamic import() specifier (#626): the shim id of a leaf of the importer's instance, else the
	// specifier unchanged.
	fixed("leafImport", (specifier, importer) => viteLeafImportSpecifier(specifier, importer));
	// A vite shim's runtime decision (#626): the leaf's own module and its gate when the file is a leaf of the
	// instance, otherwise the file's ordinary per-instance copy with nothing gated.
	fixed("leafShim", (instanceID, leaf, importer) => viteLeafShim(instanceID, leaf, importer));
	if (CLAIM_KEY !== null && !ObjectHasOwn(globalThis, CLAIM_KEY)) {
		ObjectDefineProperty(globalThis, CLAIM_KEY, { value: claimShim, enumerable: false, configurable: false, writable: false });
	}
	return state;
}

/**
 * Claim the gate of a shim this copy served (#626), once: the handle is deleted as it is used.
 * @param {string} token - The handle the shim names.
 * @returns {{gate: Function, commonJS: (() => *)|null}} The gate, and for a CommonJS leaf the `module.exports` the
 *   api runs.
 * @throws {SlothletError} LEAF_IMPORT_UNLOADABLE for a handle that is unknown or already used.
 * @private
 */
function claimShim(token) {
	const claim = MapPrototypeGet(SHIM_TOKENS, token);
	if (claim === undefined) throw new SlothletError("LEAF_IMPORT_UNLOADABLE", { leaf: "?", importer: "?" }, null);
	MapPrototypeDelete(SHIM_TOKENS, token);
	const registry = MapPrototypeGet(LEAF_REGISTRIES, claim.instanceID);
	// The instance shut down (or reloaded under a new ID) between the shim's load and its evaluation.
	if (!registry) throw new SlothletError("CONTEXT_NOT_FOUND", { instanceID: claim.instanceID, availableInstances: "" });
	return {
		gate: registry.gate(claim.leaf, claim.importer),
		commonJS: claim.commonJS ? () => leafCommonJS(claim.instanceID, claim.filePath) : null
	};
}

/**
 * Whether any instance this copy registered has a file as a leaf (#626).
 * @param {string} file - The file.
 * @returns {boolean} True for a leaf.
 * @private
 */
function isLeafAnywhere(file) {
	const leaf = realSlashPath(file);
	let found = false;
	MapPrototypeForEach(LEAF_REGISTRIES, (registry) => {
		if (MapPrototypeHas(registry.files, leaf)) found = true;
	});
	return found;
}

/**
 * Import the copy of a leaf the api runs through the api's own loader, marked as loading meanwhile.
 * @param {LeafRegistry} registry - The instance's leaves.
 * @param {string} url - The copy's URL.
 * @returns {Promise<object>} Its namespace.
 * @private
 */
async function loadLeafCopy(registry, url) {
	SetPrototypeAdd(registry.loading, url);
	try {
		const namespace = await registry.load(url);
		MapPrototypeSet(registry.namespaces, url, namespace);
		return namespace;
	} finally {
		SetPrototypeDelete(registry.loading, url);
	}
}

/**
 * The names an ES module file exports, read from its source without running it.
 * @param {string} filePath - The file.
 * @returns {Set<string>} The names.
 * @private
 */
function leafExportNames(filePath) {
	const names = new SafeSet();
	const scanned = moduleExportNames(filePath, NODE.readFileSync(filePath, "utf8"), {
		readFile: (file) => NODE.readFileSync(file, "utf8"),
		resolve: (specifier, fromFile) => NODE.createRequire(fromFile).resolve(specifier)
	});
	MapPrototypeForEach(scanned, (_kind, name) => SetPrototypeAdd(names, name));
	return names;
}

/**
 * Mark a copy of a leaf as being loaded by the api, or done (#626): a vite shim of it served meanwhile does not wait
 * for it, which in an import cycle would wait for itself.
 * @param {string} instanceID - The instance.
 * @param {string} url - The copy's URL.
 * @param {boolean} loading - Whether the load starts (true) or ended (false).
 * @returns {void}
 * @internal
 * @example
 * markLeafLoading("abc", "file:///app/api/a.mjs?slothlet_instance=abc", true);
 */
export function markLeafLoading(instanceID, url, loading) {
	const registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	if (!registry || !MapPrototypeHas(registry.files, realSlashPath(url))) return;
	if (loading) SetPrototypeAdd(registry.loading, url);
	else SetPrototypeDelete(registry.loading, url);
}

/**
 * The vite shim of a leaf of an instance this copy registered (#626): the names the leaf exports and a reader that
 * answers each, gated for this importer. The module the api runs is imported here, by the api's own loader, and
 * never named to the shim. Claimed once per importer and copy of the leaf. Null when the file is no leaf of the
 * instance here.
 * @param {string} instanceID - The instance.
 * @param {string} leaf - The file.
 * @param {string} importer - The importing file.
 * @returns {Promise<{names: string[], read: (name: string) => *}|null>} The shim's exports.
 * @throws {SlothletError} LEAF_IMPORT_CLAIMED when this importer's shim of this copy was claimed already.
 * @private
 */
async function viteLeafShim(instanceID, leaf, importer) {
	const file = realSlashPath(leaf);
	const from = realSlashPath(importer);
	const registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	// No leaf: the shim imports the file's own copy itself. A helper is no secret.
	if (!registry || file === from || !MapPrototypeHas(registry.files, file)) return null;
	const url = MapPrototypeGet(registry.files, file);
	// Claimed once per importer and copy of the leaf the api runs (a reload makes a new copy): a second claim —
	// the shim's own, after something else claimed it first — is refused.
	const claim = `${file}\0${url}\0${from}`;
	if (SetPrototypeHas(registry.claims, claim)) {
		throw new SlothletError("LEAF_IMPORT_CLAIMED", { leaf: file, importer: from }, null, { validationError: true });
	}
	SetPrototypeAdd(registry.claims, claim);
	if (isCommonJSFile(file)) {
		const gate = registry.gate(file, from);
		const exports = gate(["default"], leafCommonJS(instanceID, file));
		const names = ["default", "module.exports"];
		if (exports !== null && (typeof exports === "object" || typeof exports === "function")) {
			const keys = ObjectKeys(exports);
			for (let i = 0; i < keys.length; i++) if (keys[i] !== "default") ArrayPrototypePush(names, keys[i]);
		}
		return ObjectFreeze({ names, read: (name) => (name === "default" || name === "module.exports" ? exports : exports[name]) });
	}
	// The module the api runs, imported by the api's own loader — never handed to the shim, which receives only
	// gated values. One still loading (an import cycle back through it) is not waited for: its exports are read
	// once it has run, as a cycle's bindings are.
	// Loaded before the gate is made: making it can start the api's own load of the leaf (a lazy api), which this
	// import then shares rather than mistakes for a cycle.
	let namespace = MapPrototypeGet(registry.namespaces, url);
	if (namespace === undefined && !SetPrototypeHas(registry.loading, url)) namespace = await loadLeafCopy(registry, url);
	const gate = registry.gate(file, from);
	if (namespace !== undefined) return ObjectFreeze({ names: ObjectKeys(namespace), read: (name) => gate([name], namespace[name]) });
	const names = [];
	const scanned = leafExportNames(NODE.fileURLToPath(StringPrototypeSlice(url, 0, StringPrototypeIndexOf(url, "?"))));
	SetPrototypeForEach(scanned, (name) => {
		if (name !== "module.exports") ArrayPrototypePush(names, name);
	});
	return ObjectFreeze({
		names,
		read: (name) => {
			const loaded = MapPrototypeGet(registry.namespaces, url);
			if (loaded === undefined) {
				throw new SlothletError("LEAF_IMPORT_UNRESOLVED", { leaf: file, importer: from, exportPath: name }, null, {
					validationError: true
				});
			}
			return gate([name], loaded[name]);
		}
	});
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
		(StringPrototypeStartsWith(specifier, "./") ||
			StringPrototypeStartsWith(specifier, "../") ||
			StringPrototypeStartsWith(specifier, "/") ||
			StringPrototypeStartsWith(specifier, "file:"))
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
	const isURL = StringPrototypeStartsWith(p, "file:");
	// A `#` ends a URL's path; in a filesystem path or a vite id it is part of the file name.
	let cut = StringPrototypeIndexOf(p, "?");
	if (isURL) {
		const hash = StringPrototypeIndexOf(p, "#");
		if (hash !== -1 && (cut === -1 || hash < cut)) cut = hash;
	}
	if (cut !== -1) p = StringPrototypeSlice(p, 0, cut);
	if (isURL) {
		// file://host/path → /path (no regular expression or replace: their lookups can be redirected).
		let rest = StringPrototypeSlice(p, 5);
		if (StringPrototypeStartsWith(rest, "//")) {
			const slash = StringPrototypeIndexOf(rest, "/", 2);
			rest = slash === -1 ? "" : StringPrototypeSlice(rest, slash);
		}
		p = decodeURIComponentSafe(rest);
	}
	let out = "";
	let from = 0;
	for (let at = StringPrototypeIndexOf(p, "\\"); at !== -1; at = StringPrototypeIndexOf(p, "\\", from)) {
		out += `${StringPrototypeSlice(p, from, at)}/`;
		from = at + 1;
	}
	return out + StringPrototypeSlice(p, from);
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
	return new SafeURLSearchParams(typeof ref === "string" ? (splitQuery(ref)[1] ?? "") : "");
}

/**
 * One query parameter of a URL or id, read with the captured built-ins (#626).
 * @param {string} ref - URL or id.
 * @param {string} name - The parameter.
 * @returns {string|null} Its value, or null.
 * @private
 */
function queryParam(ref, name) {
	return URLSearchParamsPrototypeGet(queryParams(ref), name);
}

/**
 * Split a URL/id into its part before `?` and its query (without `?` and without any `#hash`).
 * @param {string} ref - URL or id.
 * @returns {string[]} `[base, query]`; `query` is undefined when there is none.
 * @private
 */
function splitQuery(ref) {
	const q = StringPrototypeIndexOf(ref, "?");
	if (q === -1) return [ref];
	const hash = StringPrototypeIndexOf(ref, "#", q);
	return hash === -1
		? [StringPrototypeSlice(ref, 0, q), StringPrototypeSlice(ref, q + 1)]
		: [StringPrototypeSlice(ref, 0, q) + StringPrototypeSlice(ref, hash), StringPrototypeSlice(ref, q + 1, hash)];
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
	const registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	if (registry && SetPrototypeGetSize(registry.requireIds) !== 0) {
		// The instance's required leaf shims leave require.cache with it, so no later require() is answered with one.
		const cache = NODE.createRequire(import.meta.url).cache;
		SetPrototypeForEach(registry.requireIds, (id) => {
			delete cache[id];
			MapPrototypeDelete(REQUIRE_TARGETS, id);
		});
	}
	// Handles of the instance's shims never claimed (a shim that failed to evaluate) go with it too.
	MapPrototypeForEach(SHIM_TOKENS, (claim, token) => {
		if (claim.instanceID === instanceID) MapPrototypeDelete(SHIM_TOKENS, token);
	});
	MapPrototypeDelete(LEAF_REGISTRIES, instanceID);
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
const SLOTHLET_PARAMS = Object.freeze([
	"slothlet_instance",
	"module",
	"_reload",
	IMPORTER_PARAM,
	SHIM_PARAM,
	SHARED_PARAM,
	REQUIRE_PARAM,
	LEAF_COPY_PARAM
]);

/**
 * Real paths of the files looked up, by forward-slash path, so a symbolic link and the file it names are one
 * leaf (#626).
 * @type {Map<string, string>}
 * @private
 */
const REAL_PATHS = new SafeMap();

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
	if (StringPrototypeStartsWith(p, "/@fs/")) p = StringPrototypeSlice(p, 4);
	let real = MapPrototypeGet(REAL_PATHS, p);
	if (real === undefined) {
		try {
			real = toSlashPath(NODE.realpath(p));
		} catch {
			// Not a file on disk (a virtual id, a sentinel), or no filesystem here: it names only itself.
			real = p;
		}
		MapPrototypeSet(REAL_PATHS, p, real);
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
 *   imports it from (`file:` URL with the instance's `slothlet_instance`/`module`/`_reload` query and the copy's
 *   random `slothlet_leaf` mark).
 * @param {{gate: Function, fail: Function, callerFile?: Function, load?: Function}} handlers - See {@link LeafRegistry}.
 * @returns {void}
 * @internal
 * @example
 * registerLeafFiles("inst-a", [["/app/api/math.mjs", "file:///app/api/math.mjs?slothlet_instance=inst-a&module=base"]], handlers);
 */
export function registerLeafFiles(instanceID, files, handlers) {
	sharedState();
	let registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	if (!registry) {
		registry = {
			files: new SafeMap(),
			namespaces: new SafeMap(),
			commonJS: new SafeMap(),
			requireIds: new SafeSet(),
			nonce: NODE.randomUUID(),
			claims: new SafeSet(),
			loading: new SafeSet(),
			gate: handlers.gate,
			fail: handlers.fail,
			callerFile: handlers.callerFile ?? (() => null),
			load: handlers.load ?? ((url) => import(/* @vite-ignore */ url))
		};
		MapPrototypeSet(LEAF_REGISTRIES, instanceID, registry);
	}
	for (let i = 0; i < files.length; i++) MapPrototypeSet(registry.files, realSlashPath(files[i][0]), files[i][1]);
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
	const registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	if (registry && namespace !== null && typeof namespace === "object") MapPrototypeSet(registry.namespaces, url, namespace);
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
	const registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	const key = realSlashPath(filePath);
	const known = MapPrototypeGet(registry.commonJS, key);
	if (known) return known.exports;
	const exports = requireInInstance(filePath, instanceID, { fresh: true });
	MapPrototypeSet(registry.commonJS, key, { exports, adopted: false });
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
	const registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	if (!registry) return load();
	const key = realSlashPath(filePath);
	const known = MapPrototypeGet(registry.commonJS, key);
	if (!fresh && known && !known.adopted) {
		known.adopted = true;
		return known.exports;
	}
	const exports = load();
	MapPrototypeSet(registry.commonJS, key, { exports, adopted: true });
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
	const registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	return registry !== undefined && MapPrototypeHas(registry.files, realSlashPath(file));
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
 * The leaf an import from one instance file names (#626), decided from the importer — never from the query the
 * import itself carries: the importer's instance, the imported file's real path and the importer's. Null when
 * the importer carries no instance, the file is no leaf of that instance, or the file is the importer itself
 * (which covers a shim's import of the leaf it stands for).
 * @param {string} parentURL - The importer's URL.
 * @param {string|undefined} url - The resolved child URL.
 * @param {string|null} [instanceID] - The instance, when known otherwise (a require inside its scope).
 * @param {string|null} [importerPath] - The importing file, when the parent is no file of its own (a `data:`
 *   module, code running in a call).
 * @returns {{instanceID: string, leaf: string, importer: string, registry: LeafRegistry}|null} The leaf import.
 * @private
 */
function leafImport(parentURL, url, instanceID = null, importerPath = null) {
	if (MapPrototypeGetSize(LEAF_REGISTRIES) === 0 || typeof url !== "string" || !StringPrototypeStartsWith(url, "file:")) return null;
	if (typeof parentURL !== "string" && importerPath === null) return null;
	const id = instanceID ?? queryParam(parentURL, "slothlet_instance");
	const registry = id === null ? undefined : MapPrototypeGet(LEAF_REGISTRIES, id);
	if (!registry) return null;
	const leaf = realSlashPath(url);
	if (!MapPrototypeHas(registry.files, leaf)) return null;
	const importer = importerPath ?? realSlashPath(parentURL);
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
	const query = new SafeURLSearchParams();
	URLSearchParamsPrototypeSet(query, "slothlet_instance", info.instanceID);
	URLSearchParamsPrototypeSet(query, IMPORTER_PARAM, info.importer);
	URLSearchParamsPrototypeSet(query, SHIM_PARAM, info.registry.nonce);
	return `${URLPrototypeGetHref(NODE.pathToFileURL(info.leaf))}?${URLSearchParamsPrototypeToString(query)}`;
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
	// A random id: require.cache keys the module by it, and it names neither the importer nor the nonce.
	const url = `${LEAF_REQUIRE_PREFIX}${NODE.randomUUID()}`;
	MapPrototypeSet(REQUIRE_TARGETS, url, leafShimURL(info));
	SetPrototypeAdd(info.registry.requireIds, url);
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
	const params = new SafeURLSearchParams(query);
	const instanceID = URLSearchParamsPrototypeGet(params, "slothlet_instance");
	const importer = URLSearchParamsPrototypeGet(params, IMPORTER_PARAM);
	const leaf = realSlashPath(base);
	const registry = MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	const filePath = NODE.fileURLToPath(base);
	const commonJS = result?.format === "commonjs";
	// The shim's single-use handle: what it claims its gate with, once, as it evaluates.
	const token = NODE.randomUUID();
	MapPrototypeSet(SHIM_TOKENS, token, { instanceID, leaf, importer, filePath, commonJS });
	const claim = `const { gate: g, commonJS } = globalThis[Symbol.for(${JSONStringify(CLAIM_KEY.description)})](${JSONStringify(token)});`;
	if (commonJS) return { format: "module", shortCircuit: true, source: commonJSWrapperSource(filePath, instanceID, result.source, claim) };
	const real = MapPrototypeGet(registry.files, leaf);
	const names = new SafeSet();
	const namespace = MapPrototypeGet(registry.namespaces, real);
	if (namespace) {
		const keys = ObjectKeys(namespace);
		for (let i = 0; i < keys.length; i++) SetPrototypeAdd(names, keys[i]);
	}
	try {
		const text =
			result?.source == null
				? NODE.readFileSync(filePath, "utf8")
				: typeof result.source === "string"
					? result.source
					: new TextDecoder().decode(result.source);
		const scanned = moduleExportNames(filePath, text, {
			readFile: (file) => NODE.readFileSync(file, "utf8"),
			resolve: (specifier, fromFile) => NODE.createRequire(fromFile).resolve(specifier)
		});
		MapPrototypeForEach(scanned, (_kind, name) => SetPrototypeAdd(names, name));
	} catch (error) {
		// Without the module's own names there is nothing to build the shim from; refuse rather than serve the leaf.
		if (!namespace) registry.fail(leaf, importer, error);
	}
	const lines = [`import * as real from ${JSONStringify(real)};`, claim];
	// Each export is a binding the shim fills from the leaf. The leaf runs before the shim, except in an import
	// cycle back through the importer, where a binding is still uninitialized: it is then filled as soon as the
	// leaf has run.
	const fills = [];
	let n = 0;
	SetPrototypeForEach(names, (name) => {
		if (name === "module.exports") return;
		ArrayPrototypePush(lines, `let n${n};`, `export { n${n} as ${JSONStringify(name)} };`);
		ArrayPrototypePush(fills, `\t\tn${n} = g(${JSONStringify([name])}, real[${JSONStringify(name)}]);`);
		n++;
	});
	ArrayPrototypePush(lines, "const fill = () => {", "\ttry {");
	for (let i = 0; i < fills.length; i++) ArrayPrototypePush(lines, fills[i]);
	ArrayPrototypePush(
		lines,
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
		"}",
		""
	);
	let source = "";
	for (let i = 0; i < lines.length; i++) source += `${lines[i]}\n`;
	return { format: "module", shortCircuit: true, source };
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
	// A leaf is never served to a require() of its file: that is its shim's job (#626).
	if (typeof url !== "string" || isLeafAnywhere(url))
		throw new SlothletError("LEAF_IMPORT_UNLOADABLE", { leaf: String(url), importer: "requireESM" }, null);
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
	if (
		typeof url !== "string" ||
		!StringPrototypeStartsWith(url, "file:") ||
		StringPrototypeIndexOf(url, "?") !== -1 ||
		StringPrototypeEndsWith(url, ".cjs") ||
		StringPrototypeEndsWith(url, ".json") ||
		StringPrototypeEndsWith(url, ".node")
	)
		return result;
	if (!isFileSpecifier(specifier) || !hasCondition(context?.conditions, "require")) return result;
	const parent = context.parentURL;
	if (typeof parent !== "string" || !isInstanceScopedFile(parent, active.anchor) || !isInstanceScopedFile(url, parent)) return result;
	// A leaf required by another file of the instance is served its shim (#626).
	const leaf = leafImport(parent, url, active.instanceID);
	if (leaf) return leafRequireResult(leaf);
	const query = new SafeURLSearchParams();
	URLSearchParamsPrototypeSet(query, "slothlet_instance", active.instanceID);
	URLSearchParamsPrototypeSet(query, REQUIRE_PARAM, "1");
	return { ...result, url: `${url}?${URLSearchParamsPrototypeToString(query)}` };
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
	if (typeof url !== "string" || !StringPrototypeStartsWith(url, "file:") || StringPrototypeIndexOf(url, "?") !== -1) return null;
	if (!isFileSpecifier(specifier) || !hasCondition(context?.conditions, "require")) return null;
	const parent = context.parentURL;
	if (typeof parent !== "string" || !isInstanceScopedFile(parent, active.anchor)) return null;
	if (!StringPrototypeEndsWith(url, ".cjs")) return null;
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
	const url = result?.url;
	const parent = context?.parentURL;
	if (
		MapPrototypeGetSize(LEAF_REGISTRIES) === 0 ||
		typeof url !== "string" ||
		!StringPrototypeStartsWith(url, "file:") ||
		typeof parent !== "string"
	) {
		return null;
	}
	if (!hasCondition(context?.conditions, "require")) return null;
	const parentPath = realSlashPath(parent);
	const childPath = realSlashPath(url);
	// A file resolving itself (how slothlet loads a CommonJS file) is no import of another leaf.
	if (childPath === parentPath) return null;
	const candidates = [];
	MapPrototypeForEach(LEAF_REGISTRIES, (registry, instanceID) => {
		if (!MapPrototypeHas(registry.files, childPath)) return;
		let own = MapPrototypeHas(registry.files, parentPath);
		const files = instanceCommonJSFiles(instanceID);
		for (let i = 0; !own && i < files.length; i++) own = realSlashPath(files[i]) === parentPath;
		if (own) ArrayPrototypePush(candidates, instanceID);
	});
	if (candidates.length === 0) return null;
	let chosen = candidates.length === 1 ? candidates[0] : null;
	if (chosen === null) {
		const running = [];
		for (let i = 0; i < candidates.length; i++) {
			if (MapPrototypeGet(LEAF_REGISTRIES, candidates[i]).callerFile() !== null) ArrayPrototypePush(running, candidates[i]);
		}
		if (running.length === 1) chosen = running[0];
	}
	if (chosen === null) {
		throw new SlothletError("LEAF_IMPORT_AMBIGUOUS", { leaf: childPath, importer: parentPath, count: candidates.length }, null, {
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
export function commonJSWrapperSource(filePath, instanceID, source, claim = null) {
	const readFile = NODE ? NODE.readFileSync : nodeBuiltin("node:fs").readFileSync;
	const createRequire = NODE ? NODE.createRequire : nodeBuiltin("node:module").createRequire;
	const text = source == null ? readFile(filePath, "utf8") : typeof source === "string" ? source : new TextDecoder().decode(source);
	const names = new Set(
		commonJSExportNames(filePath, text, {
			readFile: (file) => readFile(file, "utf8"),
			resolve: (specifier, fromFile) => createRequire(fromFile).resolve(specifier)
		})
	);
	// Like Node, a module that has already run contributes the keys it actually exports.
	const leafCopy =
		MapPrototypeGet(LEAF_REGISTRIES, instanceID)?.commonJS &&
		MapPrototypeGet(MapPrototypeGet(LEAF_REGISTRIES, instanceID).commonJS, realSlashPath(filePath));
	const loaded = leafCopy ? { loaded: true, exports: leafCopy.exports } : globalThis[STATE]?.scopes.get(instanceID)?.get(filePath);
	if (loaded?.loaded && loaded.exports !== null && (typeof loaded.exports === "object" || typeof loaded.exports === "function")) {
		for (const key of Object.keys(loaded.exports)) if (key !== "default" && key.isWellFormed()) names.add(key);
	}
	names.delete("module.exports");
	// A leaf's shim (#626) reads every export through the gated module.exports of the copy the api runs, claimed
	// with its single-use handle; a helper's wrapper runs the instance's private copy (#534).
	const lines = claim
		? [claim, 'const m = g(["default"], commonJS());']
		: [
				`const m = globalThis[Symbol.for(${JSON.stringify(STATE.description)})].requireCJS(${JSON.stringify(filePath)}, ${JSON.stringify(instanceID)});`
			];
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
	if (StringPrototypeStartsWith(url, ESM_PREFIX)) {
		const target = JSONStringify(StringPrototypeSlice(url, ESM_PREFIX.length));
		return { format: "module", shortCircuit: true, source: `import * as ns from ${target};\nexport { ns as "module.exports" };\n` };
	}
	if (StringPrototypeStartsWith(url, LEAF_REQUIRE_PREFIX)) {
		// What require() of the shim returns, as Node's own require() would shape it.
		const shim = MapPrototypeGet(REQUIRE_TARGETS, url);
		if (shim === undefined) return nextLoad(url, context);
		const target = JSONStringify(shim);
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
	if (StringPrototypeStartsWith(url, FACADE_PREFIX)) {
		const target = JSONStringify(StringPrototypeSlice(url, FACADE_PREFIX.length));
		return {
			format: "module",
			shortCircuit: true,
			source: `export * from ${target};\nexport { default } from ${target};\nexport const __esModule = true;\n`
		};
	}
	const result = nextLoad(url, context);
	if (!StringPrototypeStartsWith(url, "file:")) return result;
	const [base, query = ""] = splitQuery(url);
	const params = new SafeURLSearchParams(query);
	// A leaf imported by another file of the instance (#626): served as its shim only under the nonce of the
	// instance it names, which only the resolve hook writes.
	if (URLSearchParamsPrototypeHas(params, IMPORTER_PARAM)) {
		const registry = MapPrototypeGet(LEAF_REGISTRIES, URLSearchParamsPrototypeGet(params, "slothlet_instance"));
		if (registry && URLSearchParamsPrototypeGet(params, SHIM_PARAM) === registry.nonce) return leafShimSource(url, result);
	}
	if (URLSearchParamsPrototypeHas(params, REQUIRE_PARAM)) {
		// require() of a file in an instance scope: an ES module is served the instance's copy;
		// anything else is CommonJS (or JSON/addon) and already served by the scope's private cache.
		if (result?.format !== "module") return result;
		URLSearchParamsPrototypeDelete(params, REQUIRE_PARAM);
		const target = JSONStringify(`${base}?${URLSearchParamsPrototypeToString(params)}`);
		return {
			format: "commonjs",
			shortCircuit: true,
			source: `module.exports = globalThis[Symbol.for(${JSONStringify(STATE.description)})].requireESM(${target});\n`
		};
	}
	const instanceID = URLSearchParamsPrototypeGet(params, "slothlet_instance");
	if (result?.format !== "commonjs" || instanceID === null) return result;
	return {
		format: "module",
		shortCircuit: true,
		source: commonJSWrapperSource(NODE.fileURLToPath(base), instanceID, result.source)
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
	const parentInstance = typeof parentURL === "string" ? queryParam(parentURL, "slothlet_instance") : null;
	if (parentInstance !== null) {
		// Another file of the instance importing a leaf — by any specifier, with any query — is served the
		// leaf's shim (#626). Decided from the importer: what the import names is never honored.
		// A data: or blob: module this file makes answers as this file (#626).
		const childURL = result?.url;
		if (typeof childURL === "string" && (StringPrototypeStartsWith(childURL, "data:") || StringPrototypeStartsWith(childURL, "blob:"))) {
			MapPrototypeSet(DATA_PARENTS, childURL, { instanceID: parentInstance, importer: realSlashPath(parentURL) });
		}
		const leaf = leafImport(parentURL, result?.url);
		if (leaf) {
			recordImport(leaf.instanceID, parentURL, leaf.leaf);
			// A require() (createRequire() in a module of the instance) gets a virtual id, never a URL naming the
			// leaf's file, which require.cache would keep the shim under for every later require of the file.
			if (hasCondition(context?.conditions, "require")) return leafRequireResult(leaf);
			return { ...result, url: leafShimURL(leaf), format: undefined };
		}
		// A parent tagged with an instance that has no such leaf — a released instance, or code the engine
		// attributes to the first module that compiled it (a Function-made import()) — answers as the module running.
		if (!MapPrototypeHas(LEAF_REGISTRIES, parentInstance)) {
			const running = untaggedLeafImport(context, result);
			if (running) return running;
		}
		const url = pinToInstance(propagateInstanceQuery(specifier, parentURL, result?.url), parentURL, parentInstance);
		// The child is the instance's own copy: an edge of its import graph.
		if (typeof url === "string" && queryParam(url, "slothlet_instance") !== null) recordImport(parentInstance, parentURL, url);
		return url === result?.url ? result : { ...result, url };
	}
	// A parent with no instance tag: a data: module a file of an instance made, or code with no module of its own
	// (Function-made, a vm script) running inside an instance's call. Its imports of leaves answer as that file.
	const untagged = untaggedLeafImport(context, result);
	if (untagged) return untagged;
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
	if (
		typeof parentURL === "string" &&
		StringPrototypeStartsWith(parentURL, "file:") &&
		typeof url === "string" &&
		StringPrototypeStartsWith(url, "file:")
	) {
		if (isFileSpecifier(specifier) && isInstanceScopedFile(url, parentURL)) recordImport(active.instanceID, parentURL, url);
	}
	return markScopedRequire(specifier, context, result, active);
}

/**
 * The leaf an import names when its parent carries no instance tag (#626): a `data:`/`blob:` module a file of an
 * instance made (it answers as that file), or — for any other parent that is not slothlet's own code — code
 * running inside a call of an instance (it answers as the module running). Null when neither applies.
 * @param {object} context - Node's resolve context.
 * @param {ResolveResult} result - The next hook's result.
 * @returns {ResolveResult|null} The shim's resolution, or null.
 * @private
 */
function untaggedLeafImport(context, result) {
	const url = result?.url;
	const parentOwner = typeof context?.parentURL === "string" ? MapPrototypeGet(DATA_PARENTS, context.parentURL) : undefined;
	if (parentOwner && typeof url === "string" && (StringPrototypeStartsWith(url, "data:") || StringPrototypeStartsWith(url, "blob:"))) {
		// A data: module a data: module makes answers as the same file.
		MapPrototypeSet(DATA_PARENTS, url, parentOwner);
	}
	if (MapPrototypeGetSize(LEAF_REGISTRIES) === 0 || typeof url !== "string" || !StringPrototypeStartsWith(url, "file:")) return null;
	const parentURL = context?.parentURL;
	const requires = hasCondition(context?.conditions, "require");
	const serve = (leaf) => {
		if (!leaf) return null;
		return requires ? leafRequireResult(leaf) : { ...result, url: leafShimURL(leaf), format: undefined };
	};
	if (typeof parentURL === "string" && (StringPrototypeStartsWith(parentURL, "data:") || StringPrototypeStartsWith(parentURL, "blob:"))) {
		const owner = MapPrototypeGet(DATA_PARENTS, parentURL);
		if (owner) return serve(leafImport(null, url, owner.instanceID, owner.importer));
	}
	// Slothlet's own code (the loader importing a leaf, a require it makes) is not the instance's.
	if (typeof parentURL === "string") {
		const parentPath = toSlashPath(parentURL);
		for (let i = 0; i < OWN_PREFIXES.length; i++) {
			const own = OWN_PREFIXES[i];
			if (parentPath === own || (StringPrototypeEndsWith(own, "/") && StringPrototypeStartsWith(parentPath, own))) return null;
		}
		// A file importing or requiring itself (how slothlet loads a CommonJS file) is no import of another leaf.
		if (realSlashPath(parentURL) === realSlashPath(url)) return null;
	}
	const leafPath = realSlashPath(url);
	const callers = [];
	MapPrototypeForEach(LEAF_REGISTRIES, (registry, instanceID) => {
		if (!MapPrototypeHas(registry.files, leafPath)) return;
		const caller = registry.callerFile();
		if (caller !== null) ArrayPrototypePush(callers, { instanceID, caller });
	});
	if (callers.length === 0) return null;
	if (callers.length > 1) {
		throw new SlothletError("LEAF_IMPORT_AMBIGUOUS", { leaf: leafPath, importer: String(parentURL), count: callers.length }, null, {
			validationError: true
		});
	}
	return serve(leafImport(null, url, callers[0].instanceID, callers[0].caller));
}

/**
 * Hold an instance file's import to the importer's own instance (#626): a child naming another instance — a
 * helper import pinned to it with `?slothlet_instance=` — is given the importer's instance instead, so no module
 * of one instance reaches another's copies. A file the importer itself is (a shim's import of its leaf) is left as
 * it is.
 * @param {string|undefined} url - The resolved child URL or id.
 * @param {string} parentURL - The importer's URL or id.
 * @param {string} instanceID - The importer's instance.
 * @returns {string|undefined} The child, held to the importer's instance.
 * @private
 */
function pinToInstance(url, parentURL, instanceID) {
	if (typeof url !== "string") return url;
	const own = queryParam(url, "slothlet_instance");
	if (own === null || own === instanceID) return url;
	const [base, query = ""] = splitQuery(url);
	const params = new SafeURLSearchParams(query);
	URLSearchParamsPrototypeSet(params, "slothlet_instance", instanceID);
	return `${base}?${URLSearchParamsPrototypeToString(params)}`;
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
export function installInstanceImportHooks(nodeModule, registry = OWN_REGISTRY) {
	if (registry[INSTALLED]) return true;
	if (typeof nodeModule?.registerHooks === "function") {
		sharedState();
		const isVirtual = (ref) => {
			for (let i = 0; i < VIRTUAL_PREFIXES.length; i++) if (StringPrototypeStartsWith(ref, VIRTUAL_PREFIXES[i])) return true;
			return false;
		};
		nodeModule.registerHooks({
			resolve: (specifier, context, nextResolve) => {
				// The virtual modules behind require(esm) (#534, #626) resolve to themselves — for slothlet's own
				// code. A module of an instance naming one would reach a leaf past its shim, so it is not resolved.
				if (isVirtual(specifier)) {
					const parent = context?.parentURL;
					if (typeof parent === "string" && queryParam(parent, "slothlet_instance") !== null && !isVirtual(parent)) {
						return applyToResult(specifier, context, nextResolve(specifier, context));
					}
					return { url: specifier, format: "module", shortCircuit: true };
				}
				return applyToResult(specifier, context, nextResolve(specifier, context));
			},
			// Only instance-marked URLs are touched; every other load passes straight through. The text check is a
			// cheap filter on the hottest path; loadInstanceModule parses the parameters it acts on.
			load: (url, context, nextLoad) =>
				StringPrototypeIndexOf(url, MARKER) !== -1 || StringPrototypeStartsWith(url, LEAF_REQUIRE_PREFIX)
					? loadInstanceModule(url, context, nextLoad)
					: nextLoad(url, context)
		});
	} else {
		return false;
	}
	ObjectDefineProperty(registry, INSTALLED, { value: true, enumerable: false });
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
	const params = new SafeURLSearchParams(query);
	const instanceID = URLSearchParamsPrototypeGet(params, "slothlet_instance");
	const importer = URLSearchParamsPrototypeGet(params, IMPORTER_PARAM);
	const shared = URLSearchParamsPrototypeHas(params, SHARED_PARAM);
	for (let i = 0; i < SLOTHLET_PARAMS.length; i++) URLSearchParamsPrototypeDelete(params, SLOTHLET_PARAMS[i]);
	// What the import would have resolved to had the file been no leaf: the instance's copy, or the shared one.
	if (!shared) URLSearchParamsPrototypeSet(params, "slothlet_instance", instanceID);
	const leaf = realSlashPath(base);
	const rest = URLSearchParamsPrototypeToString(params);
	// The fallback in the form vite resolved the import to (a path id), so it names the same module.
	const fallback = `${leaf}${rest ? `?${rest}` : ""}`;
	const args = `${JSONStringify(instanceID)}, ${JSONStringify(leaf)}, ${JSONStringify(importer)}, ${JSONStringify(fallback)}`;
	return ArrayPrototypeJoin(
		[
			`const shim = await globalThis[Symbol.for(${JSONStringify(STATE.description)})].leafShim(${args});`,
			"const define = (name, read) => Object.defineProperty(__vite_ssr_exports__, name, { enumerable: true, configurable: true, get: read });",
			"if (shim !== null) for (const name of shim.names) define(name, () => shim.read(name));",
			"else {",
			"\t// No leaf of the instance: the file's own copy, passed through.",
			`\tconst real = await __vite_ssr_dynamic_import__(${JSONStringify(fallback)});`,
			"\tfor (const name of Object.keys(real)) define(name, () => real[name]);",
			"}",
			""
		],
		"\n"
	);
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
 * Whether a specifier is a Windows absolute path (`C:\\…` or `C:/…`), read character by character.
 * @param {string} specifier - The specifier.
 * @returns {boolean} True for a drive path.
 * @private
 */
function isWindowsAbsolute(specifier) {
	const drive = specifier.length > 2 ? specifier[0] : "";
	const letter = (drive >= "A" && drive <= "Z") || (drive >= "a" && drive <= "z");
	return letter && specifier[1] === ":" && (specifier[2] === "/" || specifier[2] === "\\");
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
	if (typeof specifier !== "string" || typeof importer !== "string" || NODE === null) return specifier;
	const instanceID = queryParam(importer, "slothlet_instance");
	const registry = instanceID === null ? undefined : MapPrototypeGet(LEAF_REGISTRIES, instanceID);
	if (!registry) return specifier;
	const importerPath = realSlashPath(splitQuery(importer)[0]);
	let url;
	try {
		if (StringPrototypeStartsWith(specifier, "file:")) url = specifier;
		else if (StringPrototypeStartsWith(specifier, "/") || isWindowsAbsolute(specifier)) {
			url = URLPrototypeGetHref(NODE.pathToFileURL(splitQuery(specifier)[0]));
		} else if (StringPrototypeStartsWith(specifier, "./") || StringPrototypeStartsWith(specifier, "../")) {
			url = URLPrototypeGetHref(new SafeURL(specifier, NODE.pathToFileURL(importerPath)));
		} else return specifier;
	} catch {
		return specifier;
	}
	const leaf = realSlashPath(url);
	if (leaf === importerPath || !MapPrototypeHas(registry.files, leaf)) return specifier;
	const query = new SafeURLSearchParams();
	URLSearchParamsPrototypeSet(query, "slothlet_instance", instanceID);
	URLSearchParamsPrototypeSet(query, IMPORTER_PARAM, importerPath);
	return `${leaf}?${URLSearchParamsPrototypeToString(query)}`;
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
		 * Serve server (SSR) environments only (#626): the shims are server-side module code — they read
		 * `__vite_ssr_exports__` — and a browser build has no loader hooks to pair them with.
		 * @param {{config?: {consumer?: string}}} environment - The vite environment.
		 * @returns {boolean} True for a server environment.
		 */
		applyToEnvironment(environment) {
			return environment?.config?.consumer === "server";
		},
		/**
		 * Resolve a relative/`file:` import of a slothlet leaf with the leaf's instance query.
		 * @param {string} source - The specifier as written.
		 * @param {string|undefined} importer - The importing module's id.
		 * @param {object} [options] - Vite resolve options.
		 * @returns {Promise<object|null>} The resolution, or null to defer to other resolvers.
		 */
		async resolveId(source, importer, options) {
			// A client (browser) resolution under a vite older than per-environment plugins (#626).
			if (options?.ssr === false) return null;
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
			const id = subpath
				? resolved.id
				: pinToInstance(propagateInstanceQuery(source, importer, resolved.id), importer, queryParam(importer, "slothlet_instance"));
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
			 * @param {{ssr?: boolean}} [options] - Vite transform options.
			 * @returns {Promise<object|null>} The code with the registration appended, or null.
			 */
			async handler(code, id, options) {
				if (typeof id !== "string" || options?.ssr === false) return null;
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
		 * @param {{ssr?: boolean}} [options] - Vite load options.
		 * @returns {object|null} The wrapper code, or null to defer to vite's own loading.
		 */
		load(id, options) {
			if (typeof id !== "string" || options?.ssr === false) return null;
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
