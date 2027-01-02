/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/frame-placement.mjs
 *	@Date: 2026-10-17T00:00:00-07:00 (1792220400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T09:11:43-08:00 (1798218703)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Placing stack frames on the module calls they belong to, shared by both context managers.
 *
 * @description
 * The live context manager tells overlapping calls apart by the frames on the stack, and both managers
 * use the same placement to find who supplied the code that is running when a leaf runs code it was handed
 * (#597). A frame is placed by its location, never by its function name alone: a suspended call's own file,
 * an instance's tagged or CommonJS code reached through its import graph, or a module's root folder.
 *
 * @module @cldmv/slothlet/handlers/frame-placement
 * @internal
 */
import { segmentsOf } from "#helpers/segments";
import { checkFrameworkScript, frameworkHashList, frameworkSourceTransformed } from "#helpers/framework-hashes";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import { fromQueryTag } from "#helpers/query-tag";
import { DEFAULT_SEARCH_DEPTH, DEFAULT_SEARCH_PROPERTIES } from "#helpers/defaults";
import { AsyncResource, isNode, util } from "#helpers/platform";
import {
	rememberNewest,
	LOADED_BY_SPECIFIER,
	VITE_HOST_SCRIPTS,
	VITE_LOADED_BY,
	internals as instanceImportsInternals
} from "#helpers/instance-imports";
import { ceilingMembers, combineCeilings, identityCeilings, internals as trustedRootInternals } from "#handlers/trusted-root";
import {
	appendList,
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	decodeURIComponent,
	Error,
	filterList,
	FinalizationRegistry,
	FinalizationRegistryMethods,
	functionSource,
	generatorSteps,
	JSON,
	listPush,
	listSplice,
	listSteps,
	Map,
	mapEntries,
	mapEntriesToArray,
	mapKeys,
	mapKeysToArray,
	mapList,
	MapMethods,
	matchAllOf,
	Math,
	Objects,
	Processes,
	PrototypeFunctions,
	Reflect,
	RegExp,
	RegExpMethods,
	regExpReplace,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
	splitText,
	String,
	StringMethods,
	Symbol,
	Symbols,
	TextDecoder,
	URL,
	URLMethods,
	URLSearchParams,
	URLSearchParamsMethods,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { asSource, asyncAt, declaredBy, declaredNames, lineStart, placesIn, sourceLength } from "#helpers/script-source";
import { GENERATION_DONE, GENERATION_EPOCH, GENERATION_RECORD } from "#helpers/flow-stores";
import { SlothletError } from "#errors";
import { hasEngineStack, readSitesFrom, readStack, stackBudget, stackSites, unreadError } from "#helpers/stack-read";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal, SCRIPTS_PER_KEY } from "#helpers/instance-imports";
import { scopeOverrideTexts } from "#helpers/async-resource-context";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source stands the
// pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { registryFile } = builtinsJoinInternals("lib/handlers/frame-placement");
const {
	instanceCommonJSFiles,
	instanceCommonJSVersion,
	instanceCopyCount,
	instanceCopyExports,
	instanceImporters,
	instanceLadderImporters,
	importersUnknownModules,
	loadedScriptLookup,
	loadedScriptText,
	packageImporters,
	scriptKeyInstance,
	setScriptKey,
	setCallerCheck
} = instanceImportsInternals("lib/handlers/frame-placement");
const trustedRootOwn = trustedRootInternals("lib/handlers/frame-placement");

/**
 * The `Error` constructor as it was at module load, before any leaf could run.
 *
 * Caller identity is read off a stack, so a leaf that can influence how stacks are produced can
 * influence who it appears to be. Capturing the constructor here means a later reassignment of the
 * global `Error` cannot redirect the capture.
 * @type {ErrorConstructor}
 * @private
 */
const PristineError = Error;

/**
 * The Node built-ins the attribution path reads, captured at module load like {@link PristineError} (#714): the `fs`
 * and `crypto` functions (taken off their module objects, which code can reassign), the methods of the hash objects
 * `createHash` returns, `TextDecoder`, `JSON.parse`, the `Map` and `Set` iterators and `URLSearchParams`. Attribution
 * calls them through these references, so what replaces `process.getBuiltinModule`, a function on `fs` or `crypto`,
 * `Map.prototype.forEach`, `URLSearchParams` or the like after slothlet loads does not change what a frame is
 * attributed as.
 * @private
 */
const NODE_FS = isNode ? Processes.getBuiltinModule("node:fs") : null;
const NODE_CRYPTO = isNode ? Processes.getBuiltinModule("node:crypto") : null;
const FS_READ_FILE = NODE_FS?.readFileSync;
const FS_STAT = NODE_FS?.statSync;
const FS_EXISTS = NODE_FS?.existsSync;
const FS_REALPATH = NODE_FS?.realpathSync;
const CRYPTO_CREATE_HASH = NODE_CRYPTO?.createHash;
const HASH_PROTOTYPE = NODE_CRYPTO ? Objects.getPrototypeOf(Reflect.apply(CRYPTO_CREATE_HASH, NODE_CRYPTO, ["sha256"])) : null;
const HASH_UPDATE = HASH_PROTOTYPE?.update;
const HASH_DIGEST = HASH_PROTOTYPE?.digest;
const CapturedTextDecoder = TextDecoder;
const TEXT_DECODE = PrototypeFunctions.TextDecoder.decode;
const JSON_PARSE = JSON.parse;
const MAP_FOREACH = PrototypeFunctions.Map.forEach;
const SET_FOREACH = PrototypeFunctions.Set.forEach;
const CapturedURLSearchParams = URLSearchParams;
const CapturedURLSearchParamsGet = PrototypeFunctions.URLSearchParams.get;

/**
 * Call one of the captured `fs` functions.
 * @param {Function} fn - The captured function.
 * @param {...unknown} args - Its arguments.
 * @returns {unknown} What it returns.
 * @private
 */
function nodeFs(fn, ...args) {
	return Reflect.apply(fn, NODE_FS, args);
}

/**
 * The SHA-256 of some data, hex-encoded, through the captured `crypto` functions.
 * @param {string|Uint8Array} data - The data.
 * @param {string} [encoding] - The string's encoding.
 * @returns {string} The hash.
 * @private
 */
function sha256(data, encoding) {
	const hash = Reflect.apply(CRYPTO_CREATE_HASH, NODE_CRYPTO, ["sha256"]);
	Reflect.apply(HASH_UPDATE, hash, encoding === undefined ? [data] : [data, encoding]);
	return Reflect.apply(HASH_DIGEST, hash, ["hex"]);
}

/**
 * Every value of a `Map` through the captured iterator, an empty array when it is not a genuine `Map`.
 * @param {unknown} map - A candidate map.
 * @returns {Array<unknown>} The values.
 * @private
 */
function mapValues(map) {
	const values = [];
	try {
		Reflect.apply(MAP_FOREACH, map, [(value) => listPush(values, value)]);
	} catch {
		return [];
	}
	return values;
}

/**
 * Every member of a `Set` through the captured iterator, an empty array when it is not a genuine `Set`.
 * @param {unknown} set - A candidate set.
 * @returns {Array<unknown>} The members.
 * @private
 */
function setMembers(set) {
	const members = [];
	try {
		Reflect.apply(SET_FOREACH, set, [(member) => listPush(members, member)]);
	} catch {
		return [];
	}
	return members;
}

/**
 * One query parameter of a URL/id through a genuine `URLSearchParams`, null when absent.
 * @param {string} query - The query string (no leading `?`).
 * @param {string} name - The parameter name.
 * @returns {string|null} The value, or null.
 * @private
 */
function queryParam(query, name) {
	try {
		return Reflect.apply(CapturedURLSearchParamsGet, new CapturedURLSearchParams(query), [name]);
	} catch {
		return null;
	}
}

/**
 * Escape a literal for embedding in a RegExp.
 *
 * Function names reach the matcher from api paths, which are sanitised identifiers — but the
 * escape keeps a surprising name from being read as pattern syntax rather than text.
 *
 * @param {string} literal - Text to match literally.
 * @returns {string} Escaped source.
 * @private
 */
const escapeForRegExp = (literal) => regExpReplace(/[.*+?^${}()|[\]\\]/g, literal, "\\$&");

/**
 * Reduce a source location — a filesystem path or a URL — to a form two spellings of the same file
 * compare equal in.
 *
 * A stack frame names a module by URL (`file:///…/x.mjs?slothlet_instance=…`, percent-encoded),
 * while a wrapper records its file and a module its root folder as whatever the loader was handed —
 * usually a plain path. The scheme, query, hash and percent-encoding are dropped from a URL,
 * separators are made forward slashes, and a trailing slash is removed, so a root compares as a
 * prefix of the files inside it.
 *
 * @param {string} value - A path or URL.
 * @returns {string} The comparable form.
 * @internal
 *
 * @example
 * toComparablePath("file:///srv/app/api/x.mjs?slothlet_instance=a"); // "/srv/app/api/x.mjs"
 * toComparablePath("C:\\app\\api\\"); // "C:/app/api"
 */
export function toComparablePath(value) {
	// Some loaders (vitest's module runner among them) report a module by bare path with the loader's
	// cache-busting query still attached, so a query is dropped from a plain path as well.
	let text = regExpReplace(/\\/g, String(value), "/");
	if (RegExpMethods.exec(/^[a-z][a-z0-9+.-]*:\/\//i, text) !== null) {
		text = regExpReplace(/[?#].*$/, text, "");
		try {
			text = decodeURIComponent(text);
		} catch {
			// A malformed escape cannot name a real file differently than it is spelled; compare it raw.
		}
		text = regExpReplace(/^file:\/\//i, text, "");
		// `file:///C:/x` → `C:/x`, the spelling a Windows path takes once its separators are normalised.
		if (RegExpMethods.exec(/^\/[a-z]:\//i, text) !== null) text = StringMethods.slice(text, 1);
	} else {
		text = regExpReplace(/\?.*$/, text, "");
	}
	return regExpReplace(/\/+$/, text, "");
}

/**
 * The locations a suspended call's module was imported from, in the comparable form a stack frame's
 * location is reduced to (#601): a browser resolver's URL, or a TypeScript leaf's compiled copy.
 *
 * @param {object|null} wrapper - The wrapper being called.
 * @param {string|null} filePath - Its file.
 * @returns {Set<string>|null} Comparable locations, or null when none were recorded.
 * @private
 */
function runtime_importedLocations(wrapper, filePath) {
	if (!filePath) return null;
	const recorded = wrapper?.____slothlet?.processors?.loader?.importedLocationsFor?.(filePath, wrapper?.____slothletInternal?.moduleID);
	if (!recorded?.size) return null;
	return setFrom(mapList(setToArray(recorded), toComparablePath));
}

/**
 * Real paths already resolved, by the path they were asked for.
 * @type {Map<string, string|null>}
 * @private
 */
const REAL_PATHS = new Map();

/**
 * The comparable form of a file's real path, when it differs from the path given (#601 review).
 *
 * Node reports a module in a stack frame by its real path, symlinks resolved, while slothlet records
 * the path it scanned. A base reached through a symlink (a package in a pnpm `node_modules`, a linked
 * workspace) therefore names every one of its files differently in a frame. Resolved once per path;
 * outside Node, or for a path that does not resolve, there is nothing to add.
 *
 * @param {string|null} filePath - A scanned path.
 * @returns {string|null} The real path's comparable form, or null when it is the same or unknown.
 * @private
 */
function runtime_realComparablePath(filePath) {
	if (!filePath) return null;
	let real = MapMethods.get(REAL_PATHS, filePath);
	if (real === undefined) {
		real = null;
		try {
			const resolved = FS_REALPATH ? nodeFs(FS_REALPATH, filePath) : null;
			if (resolved && toComparablePath(resolved) !== toComparablePath(filePath)) real = toComparablePath(resolved);
		} catch {
			// A path that does not resolve (a synthetic or browser path) has no other spelling.
		}
		MapMethods.set(REAL_PATHS, filePath, real);
	}
	return real;
}

/**
 * The names a suspended call's entry function can appear under in a stack frame.
 * @param {string} apiPath - The call's api path.
 * @param {object|null} currentWrapper - The wrapper entered.
 * @returns {string[]} Its api key, and the function's own name when that is another.
 * @private
 */
function runtime_entryNames(apiPath, currentWrapper) {
	const names = setFrom([StringMethods.slice(apiPath, StringMethods.lastIndexOf(apiPath, ".") + 1)]);
	const impl = currentWrapper?.____slothletInternal?.impl;
	// A stand-in's own name is not read off it (#2370): it answers the read by a gated walk of the node it stands
	// for, whose gate names the frame again, and the two answer each other until the stack runs out. The frame goes
	// by the name its api path gives it. Every other function answers its own, a Proxy included: a function default
	// with named exports is composed behind one, and its frame is on the stack under the function's name.
	if (typeof impl === "function" && !isStandIn(impl) && typeof impl.name === "string" && impl.name && impl.name !== "anonymous")
		SetMethods.add(names, impl.name);
	return filterList(setToArray(names), Boolean);
}

/**
 * An instance's import graph in comparable form: for each file of the instance's own code, the files that
 * import it. Rebuilt only when the instance's graph has grown since it was last read.
 * @param {string} family - The instance ID.
 * @returns {Map<string, Set<string>>} Importers by imported file.
 * @private
 */
function runtime_importGraph(family) {
	return runtime_importGraphEntry(family).graph;
}

/**
 * An instance's comparable import graph and the set of every file in it, rebuilt only when the instance's
 * graph has gained an edge since it was last read.
 * @param {string} family - The instance ID.
 * @returns {{edges: number, graph: Map<string, Set<string>>, files: Set<string>}} The graph and its files.
 * @private
 */
function runtime_importGraphEntry(family) {
	const source = instanceImporters(family);
	if (!source) return EMPTY_GRAPH;
	const edges = source.edges ?? 0;
	const cached = WeakMapMethods.get(IMPORT_GRAPHS, source);
	if (cached && cached.edges === edges) return cached;
	const graph = new Map();
	const files = new Set();
	// The graph is a view another copy of slothlet may have made: its walk is a generator, stepped with the functions
	// taken at load; each entry is a fresh [file, importers array] pair.
	for (const entry of generatorSteps(source[Symbol.iterator]())) {
		const location = toComparablePath(entry[0]);
		const importers = entry[1];
		if (!MapMethods.has(graph, location)) MapMethods.set(graph, location, new Set());
		SetMethods.add(files, location);
		for (let i = 0; i < importers.length; i++) {
			const from = toComparablePath(importers[i]);
			SetMethods.add(MapMethods.get(graph, location), from);
			SetMethods.add(files, from);
		}
	}
	const entry = { edges, graph, files };
	WeakMapMethods.set(IMPORT_GRAPHS, source, entry);
	return entry;
}

/**
 * An instance's comparable import graph with the ladder edges merged in (see {@link instanceLadderImporters}): the
 * graph the load walk reads, whose helper edges the load walk needs and nothing else does (#1175). Rebuilt only when
 * either graph has grown since it was last read.
 * @param {string} family - The instance ID.
 * @returns {{edges: number, graph: Map<string, Set<string>>, files: Set<string>}} The graph and its files.
 * @private
 */
function runtime_ladderGraphEntry(family) {
	const source = instanceImporters(family);
	const ladder = instanceLadderImporters(family);
	if (!ladder) return runtime_importGraphEntry(family);
	if (!source) return runtime_importGraphEntryFrom(ladder);
	const edges = (source.edges ?? 0) + (ladder.edges ?? 0);
	const cached = WeakMapMethods.get(LADDER_GRAPHS, ladder);
	if (cached && cached.edges === edges) return cached;
	const merged = runtime_importGraphEntryFrom(source, runtime_importGraphEntryFrom(ladder));
	const entry = { edges, graph: merged.graph, files: merged.files };
	WeakMapMethods.set(LADDER_GRAPHS, ladder, entry);
	return entry;
}

/**
 * A comparable graph from a source view, optionally grown by another's edges.
 * @param {object} source - The view to read.
 * @param {{graph: Map<string, Set<string>>, files: Set<string>}|null} [grown=null] - The graph to grow, or null to
 *   start a fresh one.
 * @returns {{edges: number, graph: Map<string, Set<string>>, files: Set<string>}} The graph and its files.
 * @private
 */
function runtime_importGraphEntryFrom(source, grown = null) {
	const graph = grown ? grown.graph : new Map();
	const files = grown ? grown.files : new Set();
	let edges = grown ? 0 : 0;
	for (const entry of generatorSteps(source[Symbol.iterator]())) {
		const location = toComparablePath(entry[0]);
		const importers = entry[1];
		if (!MapMethods.has(graph, location)) MapMethods.set(graph, location, new Set());
		SetMethods.add(files, location);
		for (let i = 0; i < importers.length; i++) {
			const from = toComparablePath(importers[i]);
			SetMethods.add(MapMethods.get(graph, location), from);
			SetMethods.add(files, from);
		}
	}
	return { edges, graph, files };
}

/**
 * Comparable ladder graphs by the ladder graph they were built from.
 * @type {WeakMap<object, {edges: number, graph: Map<string, Set<string>>, files: Set<string>}>}
 * @private
 */
const LADDER_GRAPHS = new WeakMap();

/**
 * The ladder edges of an instance's import graph, merged with the graph itself, as the load walk reads them (#1175).
 * @param {string} family - The instance ID.
 * @returns {Map<string, Set<string>>} Importers by imported file.
 * @private
 */
function runtime_ladderGraph(family) {
	return runtime_ladderGraphEntry(family).graph;
}

/**
 * Comparable import graphs by the instance graph they were built from.
 * @type {WeakMap<Map<string, Set<string>>, {edges: number, graph: Map<string, Set<string>>, files: Set<string>}>}
 * @private
 */
const IMPORT_GRAPHS = new WeakMap();

/**
 * The graph of an instance with no recorded imports.
 * @type {{edges: number, graph: Map<string, Set<string>>, files: Set<string>}}
 * @private
 */
const EMPTY_GRAPH = { edges: 0, graph: new Map(), files: new Set() };
// The empty importer set, for a file the graph has no entry for (nothing imports it).
const EMPTY_IMPORTERS = new Set();

/**
 * Each api cache's module roots, with the cache version they were built at.
 * @type {WeakMap<object, {version: number, roots: Array<{moduleID: string, root: string}>}>}
 * @private
 */
const MODULE_ROOTS = new WeakMap();

/**
 * One instance's module roots, longest first, rebuilt only when its cached modules change.
 * @param {object} cacheManager - The instance's api cache manager.
 * @returns {Array<{moduleID: string, root: string}>} Module roots.
 * @private
 */
function runtime_moduleRoots(cacheManager) {
	const cached = WeakMapMethods.get(MODULE_ROOTS, cacheManager);
	if (cached && cached.version === cacheManager.version) return cached.roots;
	const roots = [];
	for (let ofIndex = 0, ofList = cacheManager.getAllModuleIDs(); ofIndex < ofList.length; ofIndex++) {
		const moduleID = ofList[ofIndex];
		const { folderPath } = cacheManager.get(moduleID);
		// No base directory (`base: null`) and in-memory modules have no folder to own files by.
		if (typeof folderPath !== "string" || StringMethods.startsWith(folderPath, "synthetic:")) continue;
		listPush(roots, { moduleID, root: toComparablePath(folderPath) });
		// A root reached through a symlink: frames name its files by their real path.
		const realRoot = runtime_realComparablePath(folderPath);
		if (realRoot) listPush(roots, { moduleID, root: realRoot });
	}
	// An empty root (a module mounted from `/`) would own every absolute path; it owns nothing.
	const sorted = ArrayMethods.sort(
		filterList(roots, ({ root }) => root),
		(a, b) => b.root.length - a.root.length
	);
	WeakMapMethods.set(MODULE_ROOTS, cacheManager, { version: cacheManager.version, roots: sorted });
	return sorted;
}

/**
 * Comparable locations of each instance's CommonJS files, by the object its CommonJS state lives in, so an
 * entry goes once the instance is released; with the file count they were built at.
 * @type {WeakMap<object, {count: number, locations: Set<string>}>}
 * @private
 */
const COMMONJS_LOCATIONS = new WeakMap();

/**
 * The comparable locations of an instance's CommonJS files — each by its path and its real path — rebuilt
 * only when the instance has more of them.
 * @param {string} family - The instance ID.
 * @returns {Set<string>} Comparable locations.
 * @private
 */
function runtime_commonJSLocations(family) {
	const version = instanceCommonJSVersion(family);
	if (!version) return NO_LOCATIONS;
	const cached = WeakMapMethods.get(COMMONJS_LOCATIONS, version.key);
	if (cached && cached.count === version.count) return cached.locations;
	const locations = new Set();
	for (let i = 0, commonJSFiles = instanceCommonJSFiles(family); i < commonJSFiles.length; i++) {
		const file = commonJSFiles[i];
		SetMethods.add(locations, toComparablePath(file));
		const real = runtime_realComparablePath(file);
		if (real) SetMethods.add(locations, real);
	}
	WeakMapMethods.set(COMMONJS_LOCATIONS, version.key, { count: version.count, locations });
	return locations;
}

/**
 * The locations of an instance with no CommonJS files.
 * @type {Set<string>}
 * @private
 */
const NO_LOCATIONS = new Set();

/**
 * Comparable forms of a loader's imported locations, by the list they were built from.
 * @type {WeakMap<Array<string>, Set<string>>}
 * @private
 */
const LOADED_LOCATIONS = new WeakMap();

/**
 * The comparable locations a loader imported its leaves from, rebuilt only when it recorded another.
 * @param {object} loader - An instance's loader.
 * @returns {Set<string>} Comparable locations.
 * @private
 */
function runtime_loadedLocations(loader) {
	const list = loader.importedLocations?.() ?? [];
	let set = WeakMapMethods.get(LOADED_LOCATIONS, list);
	if (!set) {
		set = setFrom(mapList(list, toComparablePath));
		WeakMapMethods.set(LOADED_LOCATIONS, list, set);
	}
	return set;
}

/**
 * Whether a stack frame's function text names a suspended call's entry function. Only the text before
 * the location is searched, so a name inside the path cannot match by accident.
 * @param {string} head - The frame's text before its location.
 * @param {{fnNames?: string[], fnName?: string}} entry - A suspended call.
 * @returns {boolean} True when the frame is that function.
 * @private
 */
export function runtime_namesEntry(head, entry) {
	if (!head) return false;
	// Compiled on first use and kept on the entry: one pattern for all its names, not one per frame read.
	if (entry.namePattern === undefined) {
		const names = entry.fnNames ?? (entry.fnName ? [entry.fnName] : []);
		entry.namePattern = names.length
			? new RegExp(`(?:^|[\\s.])(?:${ArrayMethods.join(mapList(names, escapeForRegExp), "|")})(?=\\s|$|\\[)`)
			: null;
	}
	return entry.namePattern !== null && RegExpMethods.exec(entry.namePattern, StringMethods.trim(head) + " ") !== null;
}

/**
 * The instance whose import tag a stack line carries: every file slothlet imports for an instance — a
 * leaf, and each helper it imports — is loaded under `?slothlet_instance=<id>`, and host code never is.
 * @param {string} line - One stack line.
 * @returns {string|null} The instance ID, or null.
 * @private
 */
function runtime_frameInstanceTag(line) {
	return RegExpMethods.exec(/[?&]slothlet_instance=([^&#:)\s]+)/, line)?.[1] ?? null;
}

/**
 * The reload stamp the file a stack line runs was imported under (`&_reload=`, see `Loader`), or null.
 * @param {string} line - One stack line.
 * @returns {string|null} The stamp.
 * @private
 */
function runtime_frameReloadStamp(line) {
	return RegExpMethods.exec(/[?&]_reload=([^&#:)\s]+)/, line)?.[1] ?? null;
}

/**
 * The mount whose copy of a leaf a stack line runs: each `api.slothlet.api.add()` mount imports its own copy
 * of a leaf under `&module=<moduleID>` (helpers stay one copy per instance, so they carry none).
 * @param {string} line - One stack line.
 * @returns {string|null} The mount's moduleID, or null.
 * @private
 */
function runtime_frameModuleTag(line) {
	// The loader writes the moduleID encoded (the Node loader with encodeURIComponent, the browser one through
	// URLSearchParams, which writes a space as `+`), so the raw tag holds none of the characters that end it here.
	const raw = RegExpMethods.exec(/[?&]module=([^&#:)\s]+)/, line)?.[1];
	if (!raw) return null;
	const spaced = regExpReplace(/\+/g, raw, " ");
	let tag;
	try {
		tag = decodeURIComponent(spaced);
	} catch {
		// A malformed escape cannot name a moduleID other than as spelled.
		return spaced;
	}
	// The URL holds the tag escaped once more (#1042): the tag itself names the moduleID.
	return fromQueryTag(tag);
}

/**
 * The api file a helper copy's stack line says it was loaded for, and that file's mount: with `helpers: "module"` an
 * instance loads each helper once per importing api file, under `&slothlet_for=<api file>` (and `&slothlet_mount=`
 * for a mounted folder's file), so the copy's frames name the one api file whose code they are. Null for a helper
 * loaded once per instance, which carries none.
 * @param {string} line - One stack line.
 * @returns {{path: string, mount: string|null}|null} The api file in comparable form and its mount, or null.
 * @private
 */
function runtime_frameImporterTag(line) {
	const tag = RegExpMethods.exec(/[?&]slothlet_for=([^&#:)\s]+)/, line)?.[1];
	if (!tag) return null;
	const decode = (value) => {
		const spaced = regExpReplace(/\+/g, value, " ");
		try {
			return decodeURIComponent(spaced);
		} catch {
			// A malformed escape cannot name a file other than as spelled.
			return spaced;
		}
	};
	const mount = RegExpMethods.exec(/[?&]slothlet_mount=([^&#:)\s]+)/, line)?.[1];
	// Both are written escaped once more than their tags (#1042, #1043).
	return { path: toComparablePath(fromQueryTag(decode(tag))), mount: mount ? fromQueryTag(decode(mount)) : null };
}

/**
 * Read the current call stack as frames, innermost first: each frame's function text, its location in
 * comparable form, and the raw text to look for an instance's import tag in.
 *
 * On V8 (Node, Chromium) the engine hands over structured call sites, which skips formatting and
 * re-parsing every frame as text: the capture runs on every identity read while a call is suspended, so
 * that cost is paid per api call and per promise reaction. Elsewhere the formatted trace is parsed.
 *
 * The frame budget is set for this capture only: the caller's frame sits below slothlet's own wrapper
 * frames, and the default of 10 can cut it off in a deep chain. The trace reports whether the budget cut it
 * short, so a reader that found nothing can look deeper. The formatter is slothlet's own, set for this
 * capture by {@link readStack}, which also holds the global `Error` and the frame budget as plain values for
 * the read: a formatter, an accessor or another `Error` a leaf installed could otherwise blank or forge the
 * frames this resolver matches on, and a caller that cannot be attributed would be let through as though it
 * were the host. Everything is put back immediately, so a legitimate consumer's formatter is unaffected.
 * When the read cannot be held that way (a setting fixed in place) the access is refused.
 *
 * @param {number} limit - The most frames to capture.
 * @returns {Iterable<{head: string, path: string, line: string, async: boolean, evaluated: boolean, hash: string|null, key: string|null, enter: "leaf"|"call"|null, gap: boolean}> & {truncated: boolean, trailingGap: boolean}} The frames.
 * @throws {SlothletError} PERMISSION_DENIED when the stack cannot be read with slothlet's own formatter.
 * @private
 */
function runtime_captureFrames(limit) {
	const read = readStack(runtime_structuredFrames, { limit });
	// The global `Error` or its stack settings were changed so that slothlet's own formatter could not be the one that
	// ran: the frames are not the engine's, and what they would have decided is refused.
	if (read === null) throw new SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("self") });
	if (read.value?.structured) return read.value;
	// An engine without V8's call-site hook formats the trace as text, which is parsed instead.
	return textFrames(String(read.text ?? ""), limit);
}

/**
 * Frames from a stack formatted as text (an engine without V8's call-site hook: Firefox, Safari), innermost first.
 *
 * Code compiled from a string is marked `evaluated`, whichever engine wrote the line, so it is never taken for the
 * code of the file that compiled it:
 *
 * - V8: `at f (eval at g (file.js:3:9), <anonymous>:1:1)`.
 * - SpiderMonkey (Firefox): the location names the file and line the code was compiled at, then what compiled it:
 *   `f@file.js line 3 > eval:1:1`, `anonymous@file.js line 3 > Function:1:1`, nested `… line 3 > eval line 1 > eval:1:1`.
 *   Any location with a ` line N > ` step is taken as compiled code.
 * - JavaScriptCore (Safari): eval and `Function` code has no location at all: `eval code@`, `anonymous@`. A line whose
 *   location is empty is taken as compiled code, whatever its function name says, as a function name is not to be
 *   trusted (see {@link parseStackFrame}).
 *
 * A built-in's frame (`map@[native code]`) has no location and is passed over.
 *
 * @param {string} text - The stack.
 * @param {number} limit - The frame budget the stack was captured with.
 * @returns {Array<{head: string, path: string, line: string, async: boolean, evaluated: boolean, hash: null, key: null, enter: "leaf"|"call"|null, gap: boolean}> & {truncated: boolean, trailingGap: boolean}} The frames.
 * @internal
 * @example
 * textFrames("@http://host/api/run.mjs line 3 > eval:1:1\nrun@http://host/api/run.mjs:3:9", 10);
 * // [{ path: "http://host/api/run.mjs line 3 > eval", evaluated: true, … }, { path: "http://host/api/run.mjs", evaluated: false, … }]
 */
export function textFrames(text, limit) {
	const frames = [];
	for (let ofIndex = 0, ofList = splitText(String(text), "\n"); ofIndex < ofList.length; ofIndex++) {
		const line = ofList[ofIndex];
		const trimmed = StringMethods.trim(line);
		if (StringMethods.endsWith(trimmed, "@[native code]")) continue;
		// JavaScriptCore's compiled code: a frame with no location.
		const unlocated = !StringMethods.startsWith(trimmed, "at ") && StringMethods.endsWith(trimmed, "@");
		// A bare `@` with neither name nor location is a native frame the engine shows for construction work of
		// its own (WebKit writes the construction of a derived `Function` subclass so, #690): it runs on behalf of
		// the frame further out, like any built-in, and carries nothing a definer can be told from.
		const frame =
			unlocated && StringMethods.trim(StringMethods.slice(trimmed, 0, -1)) === ""
				? null
				: unlocated
					? { head: StringMethods.slice(trimmed, 0, -1), path: "" }
					: parseStackFrame(line);
		if (frame) {
			// SpiderMonkey marks an async frame with an `Async*` prefix (a call resumed after an await) or an
			// `async*` one (an async function's own frame) where V8 writes `at async`. The marker is taken off
			// the head, so the entry-name match reads the name alone: V8's head keeps `at async `, which its
			// match tolerates, and a head of `Async*name` would not match the name it carries.
			const marked = RegExpMethods.exec(/^(?:at async |Async\*|async\*)/, trimmed) !== null;
			const head = marked ? regExpReplace(/^(?:at async |Async\*|async\*)/, frame.head, "") : frame.head;
			listPush(frames, {
				...frame,
				head,
				line,
				async: marked,
				evaluated: unlocated || RegExpMethods.exec(/\beval at\b/, line) !== null || RegExpMethods.exec(/ line \d+ > /, line) !== null,
				hash: null,
				key: null,
				enter: runtime_entryKind(head),
				gap: false
			});
		}
	}
	frames.truncated = frames.length >= limit;
	frames.trailingGap = false;
	return frames;
}

/**
 * V8's `prepareStackTrace` hook for {@link runtime_captureFrames}: the call sites as frames, without
 * formatting them.
 * @param {Error} _error - The error being captured.
 * @param {Array<object>} callSites - V8 call sites, innermost first.
 * @returns {{structured: true, truncated: boolean, trailingGap: boolean}} The frames, iterable innermost first.
 * @private
 */
function runtime_structuredFrames(_error, callSites) {
	// Converted as the resolver walks them, innermost first: it usually stops within the first few.
	return runtime_structuredCapture(callSites, stackBudget());
}

/**
 * The call sites as a capture read to a budget: the frames, iterable innermost first, with the truncated
 * flag and the trailing gap the capture carries at that budget. The full capture reads to the budget it
 * was taken with; {@link runtime_captureBudget} reads the same sites again at a smaller one.
 * @param {Array<object>} callSites - V8 call sites, innermost first, as the engine captured them.
 * @param {number} budget - The frame budget the capture was taken with.
 * @returns {{structured: true, truncated: boolean, trailingGap: boolean, callSites: Array<object>, seen: number}} The frames, iterable innermost first.
 * @private
 */
function runtime_structuredCapture(callSites, budget) {
	const held = { frames: [], source: null };
	return {
		// Each walk steps its generator with the functions taken at load (see helpers/intrinsics `generatorSteps`).
		[Symbol.iterator]: () => generatorSteps(runtime_siteFrames(callSites, false, 0, budget)),
		// The same frames, in the same order, with slothlet's own described only by where they are and what they enter:
		// for a reader that passes over slothlet's own frames by those two alone.
		lean: () => generatorSteps(runtime_siteFrames(callSites, true, 0, budget)),
		// The lean frames, converted once for every walk of the capture (see runtime_walkOf).
		kept: () => generatorSteps(runtime_keptFrames(held, callSites, budget)),
		// The same frames after the one at an index, converted only from there (see runtime_framesAfter).
		after: (index) => generatorSteps(runtime_siteFrames(callSites, false, index + 1, budget)),
		structured: true,
		// The sites the capture holds, for a reader that reads them again at a smaller budget, and how many
		// there are (the engine stopped at the budget or at the stack's end, whichever came first; a capture
		// read again at a smaller budget holds the smaller count).
		callSites,
		seen: Math.min(callSites.length, budget),
		truncated: callSites.length >= budget,
		// Whether the outermost frame read is a builtin's, which has no location: what began the job is the
		// engine's own.
		trailingGap: callSites.length > 0 && runtime_isBuiltinSite(callSites[Math.min(callSites.length, budget) - 1])
	};
}

/**
 * The lean frames of a capture, each converted the first time a walk reaches it and handed to every later walk: what
 * one stack says is asked more than once (whose code runs, then who started it).
 * @param {{frames: Array<object>, source: object|null}} held - The frames converted so far, and what converts the rest.
 * @param {Array<object>} callSites - V8 call sites, innermost first.
 * @param {number} budget - The frame budget the capture was taken with.
 * @returns {Generator<object>} The frames.
 * @private
 */
function* runtime_keptFrames(held, callSites, budget) {
	held.source ??= generatorSteps(runtime_siteFrames(callSites, true, 0, budget));
	for (let index = 0; ; index++) {
		if (index === held.frames.length) {
			const step = held.source.next();
			if (step.done) return;
			listPush(held.frames, step.value);
		}
		yield held.frames[index];
	}
}

/**
 * A walk of frames for a reader that passes over slothlet's own by where they are and what they enter: a capture's
 * frames converted once for all such walks, or an array's.
 * @param {Iterable<object>} frames - A capture, or an array of frames.
 * @returns {Iterable<object>} The frames.
 * @private
 */
function runtime_walkOf(frames) {
	return !Arrays.isArray(frames) && typeof frames.kept === "function" ? frames.kept() : framesOf(frames);
}

/**
 * A capture read again at a smaller frame budget: the same sites, stopped at the budget, with the
 * truncated flag and the trailing gap a capture taken at that budget would carry. The budget counts
 * every site the engine walked, as a capture's own does, so a trace cut off at the smaller budget is
 * exactly the trace a fresh capture at it would hold. Structured captures only: the text path's frames
 * are parsed from text that drops a builtin's and an unparseable line (and an engine without the
 * call-site hook may ignore the stack limit), so a view of its deeper capture is not the capture a
 * fresh one at the smaller budget holds — its reads capture their own at each budget.
 * @param {{structured: true, callSites: Array<object>, seen: number}} capture - The capture, as
 *   {@link runtime_captureFrames} returned it on the structured path.
 * @param {number} budget - The frame budget to read to.
 * @returns {Iterable<{head: string, path: string, line: string, async: boolean, evaluated: boolean, hash: string|null, key: string|null, enter: "leaf"|"call"|null, gap: boolean}> & {structured: true, truncated: boolean, trailingGap: boolean, callSites: Array<object>, seen: number}} The frames, iterable innermost first, at the budget.
 * @internal
 * @example
 * const full = runtime_captureFrames(50);
 * runtime_captureBudget(full, 25); // the first 25 sites, truncated when the stack went past 25
 */
function runtime_captureBudget(capture, budget) {
	return runtime_structuredCapture(capture.callSites, budget);
}

/**
 * V8 call sites as frames, innermost first, each converted as it is reached.
 * @param {Array<object>} callSites - V8 call sites, innermost first.
 * @param {boolean} lean - Describe a frame of slothlet's own — one the file's own code runs in — by its `path` and
 *   `enter` alone; code compiled under a file name of slothlet's, eval'd code naming one included, is described in
 *   full (#1756).
 * @param {number} [skip=0] - How many of the first frames to pass over unconverted: the frames from there are the same
 *   frames, with the same `gap`, as a walk from the start yields at those places.
 * @param {number} [stop=Infinity] - The site to stop at: sites from there on are not read, so the walk holds the
 *   sites a capture taken at that budget would (see {@link runtime_captureBudget}).
 * @returns {Generator<object>} The frames.
 * @private
 */
function* runtime_siteFrames(callSites, lean, skip = 0, stop = Infinity) {
	// Whether a frame with no location (a builtin's) was passed over since the last one yielded.
	let gap = false;
	for (let ofIndex = 0, ofList = callSites; ofIndex < ofList.length && ofIndex < stop; ofIndex++) {
		const site = ofList[ofIndex];
		// An eval'd frame names the file it was evaluated from in its origin, as the formatted text does.
		const sourceURL = site.getScriptNameOrSourceURL?.() ?? null;
		const fileName = site.getFileName?.() ?? null;
		const location = sourceURL ?? fileName;
		// A registry wrapper's frame stands for the built-in member it wraps: passed over as a builtin's is (MF-1). So does
		// a frame of slothlet's own wrapper over a built-in member (see runtime_standsForBuiltin). Only a frame of code
		// loaded from that file is one: a `//# sourceURL` names whatever the evaluating code chose (see runtime_loadedPath).
		const builtinWrapper = runtime_wrapsBuiltin(site);
		// The function slothlet's wrapper enters a resource's scope with calls the entered callback straight from Node's
		// own method, where Node's method alone calls it: it is left out with no gap, so the frames read as Node's would.
		if (builtinWrapper && runtime_entersScopeOnly(site)) continue;
		if (skip > 0) {
			// A frame the walk would yield, passed over: whether a site has a location (or an eval origin) alone says that.
			if (!builtinWrapper && (location || (site.isEval?.() && String(site.getEvalOrigin?.() ?? "")))) {
				skip--;
				gap = false;
			} else gap = true;
			continue;
		}
		if (builtinWrapper) {
			gap = true;
			continue;
		}
		// Only code loaded from a file of slothlet's own is slothlet's: evaluated code naming one in a `//# sourceURL`
		// is read as evaluated code below, and so is code compiled under a file name of slothlet's (#1756).
		const evaluated = Boolean(site.isEval?.());
		if (lean && location && fileName !== null && (sourceURL === null || sourceURL === fileName) && !evaluated) {
			const described = runtime_comparableLocation(location);
			if (isFrameworkPath(described.path) && !runtime_compiledUnder(site, described.path)) {
				// A frame of slothlet's own is one the file's own code runs in (#1756): code compiled under a file
				// name of slothlet's runs in a script of its own, and is read below as the evaluated code it is.
				const hash = site.getScriptHash?.() ?? null;
				if (hash === null || !runtime_frameworkScriptForeign({ path: described.path, hash, key: described.key })) {
					yield { path: described.path, enter: runtime_entryKind(site.getFunctionName?.() ?? site.getMethodName?.() ?? "") };
					gap = false;
					continue;
				}
			}
		}
		const origin = evaluated ? String(site.getEvalOrigin?.() ?? "") : "";
		if (!location && !origin) {
			gap = true;
			continue;
		}
		const typeName = site.isToplevel?.() ? null : site.getTypeName?.();
		const name = site.getFunctionName?.() ?? site.getMethodName?.() ?? "";
		const head = `at ${site.isAsync?.() ? "async " : ""}${typeName && name ? `${typeName}.` : ""}${name}`;
		const described = runtime_comparableLocation(location ?? origin);
		const hash = evaluated ? null : (site.getScriptHash?.() ?? null);
		yield {
			head,
			// The function's own name, as the head gives it.
			name,
			path: described.path,
			location: location ?? origin,
			line: `${head} (${location ?? ""}) ${origin}`,
			async: Boolean(site.isAsync?.()),
			// Evaluated code, or code naming a source it was not loaded from (a `//# sourceURL`): its location
			// is whatever the evaluating code chose, so it cannot attribute anything to anyone (#597). So is code
			// compiled under the name of the file whose wrappers stand for a built-in member (see
			// runtime_compiledUnder), and code compiled under a file name of slothlet's own: its script is not one
			// the file's own code runs in (#1756).
			evaluated:
				evaluated ||
				(sourceURL !== null && fileName !== null && sourceURL !== fileName) ||
				runtime_compiledUnder(site, described.path) ||
				(isFrameworkPath(described.path) && runtime_frameworkScriptForeign({ path: described.path, hash, key: described.key })),
			// The script the frame runs in — the SHA-256 of the source it was compiled from, on every Node slothlet
			// supports: code compiled under another module's location runs in a script of its own, with its
			// own hash (#597).
			hash,
			key: described.key,
			enter: runtime_entryKind(name),
			gap,
			// Where in its file the frame runs: the leaf whose source range holds it is its definer (#726).
			lineNumber: site.getLineNumber?.() ?? null,
			columnNumber: site.getColumnNumber?.() ?? null,
			// Where the function the frame runs in starts: the start of a leaf's own function when the frame is that
			// function itself, not one nested in it.
			enclosingLine: site.getEnclosingLineNumber?.() ?? null,
			enclosingColumn: site.getEnclosingColumnNumber?.() ?? null
		};
		gap = false;
	}
}

/**
 * Whether a V8 call site is a builtin's (`Reflect.get`, a bound function's target): it has no location and was not
 * evaluated, or it is a brand-patch registry wrapper's, which stands for the built-in it wraps.
 * @param {object} site - A V8 call site.
 * @returns {boolean} True for a builtin's.
 * @private
 */
function runtime_isBuiltinSite(site) {
	const location = site.getScriptNameOrSourceURL?.() ?? site.getFileName?.();
	if (location) return runtime_wrapsBuiltin(site);
	return !site.isEval?.();
}

/**
 * Whether a raw call site at a file of slothlet's own runs in a script that file's own code is known not to run in
 * (#1756): code compiled under the file's name.
 * @param {object} site - A V8 call site.
 * @param {string} path - The comparable path of the file it names.
 * @returns {boolean} True when it is code compiled under that name.
 * @private
 */
function runtime_siteForeign(site, path) {
	const hash = site.getScriptHash?.() ?? null;
	if (hash === null) return false;
	return runtime_frameworkScriptForeign({ path, hash, key: runtime_comparableLocation(site.getFileName()).key });
}

/**
 * The comparable path of the file a V8 call site's code was loaded from: its file name, when the site is no evaluated
 * code and names no other source (a `//# sourceURL`, which names whatever the evaluating code chose). Null otherwise.
 * @param {object} site - A V8 call site.
 * @returns {string|null} The path, or null.
 * @private
 */
function runtime_loadedPath(site) {
	if (site.isEval?.()) return null;
	const fileName = site.getFileName?.() ?? null;
	if (typeof fileName !== "string" || fileName === "") return null;
	const sourceURL = site.getScriptNameOrSourceURL?.() ?? null;
	if (sourceURL !== null && sourceURL !== fileName) return null;
	return runtime_comparableLocation(fileName).path;
}

/**
 * Whether a V8 call site is a frame of a wrapper that stands for the built-in member it wraps: a brand-patch registry
 * wrapper's (see {@link runtime_registryScript}), or slothlet's own wrapper over a built-in member (see
 * {@link runtime_standsForBuiltin}). Told by the file the frame's code was loaded from (see {@link runtime_loadedPath}).
 * @param {object} site - A V8 call site.
 * @returns {boolean} True for such a frame.
 * @private
 */
function runtime_wrapsBuiltin(site) {
	const path = runtime_loadedPath(site);
	return path !== null && (runtime_registryScript(site, path) || runtime_standsForBuiltin(site, path));
}

/**
 * Whether a V8 call site is a frame of the brand-patch registry's wrapper, standing for the built-in member it wraps
 * (#981, MF-1): the frame is at the registry's file, and — where the pinned comparison stands (#1756) — its script is
 * one the registry file's own code runs in. Code compiled under the registry's name runs in a script of its own, and
 * is read as a frame of slothlet's own is, never as a built-in's.
 * @param {object} site - A V8 call site.
 * @param {string} path - The comparable path of the file the site's code was loaded from.
 * @returns {boolean} True for a registry wrapper's frame.
 * @private
 */
function runtime_registryScript(site, path) {
	if (!isRegistryPath(path)) return false;
	// Where the comparison is stood down — under the runner's own compiles (#714), or under a loader that transformed
	// the source of slothlet's own — the path alone decides, as it did before the pinned comparison (#1756).
	if (RUNNER_MODULES || frameworkSourceTransformed()) return true;
	const pinned = MapMethods.get(FRAMEWORK_SOURCE_HASHES, path);
	// No pinned source to compare with (a browser build's empty list): the path decides, as it did (#1756).
	if (pinned === undefined) return true;
	const hash = site.getScriptHash?.() ?? null;
	return hash !== null && SetMethods.has(pinned, hash);
}

/**
 * The file slothlet's own wrappers over a built-in member are in, below slothlet's own folder, with the names V8 gives
 * their frames: the async runtime's `AsyncResource.prototype.runInAsyncScope()` wrapper, which answers `name` as Node's
 * own method does, and the function it enters the scope with (see `wrapScopeEntry` in `handlers/context-async`).
 * @type {{file: string, names: string[]}}
 * @private
 */
const AS_BUILTIN = Objects.freeze({
	__proto__: null,
	file: "/lib/handlers/context-async.mjs",
	names: Objects.freeze(["runInAsyncScope", "slothlet_asBuiltin_enteredScope"])
});

/**
 * The comparable path of the file {@link AS_BUILTIN} names, in this copy's own folder: made at its first use, once
 * {@link FRAMEWORK_DIR} (declared further down this file) is there. `undefined` until then.
 * @type {string|undefined}
 * @private
 */
let asBuiltinPath;

/**
 * The script the file {@link AS_BUILTIN} names was loaded as (its V8 script hash), read from that file's own frame as
 * it takes this file's bindings while it loads (see {@link internals}), which it does once, before any other code can
 * reach it. Null until then, and where the engine reports no script hash: no frame is then passed over as the
 * wrapper's.
 * @type {string|null}
 * @private
 */
let asBuiltinScript = null;

/**
 * Learn the script the file {@link AS_BUILTIN} names was loaded as (see {@link asBuiltinScript}), from the frame of
 * that file that is taking this file's bindings now.
 * @returns {void}
 * @private
 */
function runtime_learnAsBuiltinScript() {
	const read = readStack(stackSites, { limit: 4, skip: runtime_learnAsBuiltinScript });
	const sites = read !== null && "value" in read ? read.value : null;
	if (!Arrays.isArray(sites)) return;
	const file = FRAMEWORK_DIR + AS_BUILTIN.file;
	for (let index = 0; index < sites.length; index++) {
		if (runtime_loadedPath(sites[index]) !== file) continue;
		const hash = sites[index].getScriptHash?.();
		if (typeof hash === "string" && hash !== "") asBuiltinScript = hash;
		return;
	}
}

/**
 * Whether a V8 call site runs code compiled under the name of the file {@link AS_BUILTIN} names, not loaded from it
 * (`vm.runInThisContext` with that `filename`, say): a script other than the one that file was loaded as (see
 * {@link asBuiltinScript}). Its location is whatever the compiling code chose, so it is read as evaluated code.
 * @param {object} site - A V8 call site.
 * @param {string} path - The comparable path of the site's location.
 * @returns {boolean} True for such a frame; false where the file's script is not known.
 * @private
 */
function runtime_compiledUnder(site, path) {
	if (asBuiltinScript === null) return false;
	if (asBuiltinPath === undefined) asBuiltinPath = FRAMEWORK_DIR + AS_BUILTIN.file;
	if (path !== asBuiltinPath) return false;
	const hash = site.getScriptHash?.();
	return typeof hash === "string" && hash !== asBuiltinScript;
}

/**
 * Whether a V8 call site is a frame of slothlet's own wrapper over a built-in member: a function of the file
 * {@link AS_BUILTIN} names, under one of its names. It runs for the built-in it wraps and acts for no one more than
 * that built-in does, so its frame is passed over as a built-in's is: the frames around it read as they would around
 * the built-in alone.
 * @param {object} site - A V8 call site.
 * @param {string} path - The comparable path of the file the site's code was loaded from.
 * @returns {boolean} True for such a frame.
 * @private
 */
function runtime_standsForBuiltin(site, path) {
	if (asBuiltinPath === undefined) asBuiltinPath = FRAMEWORK_DIR + AS_BUILTIN.file;
	if (path !== asBuiltinPath) return false;
	// Only the script that file was loaded as: code compiled under its name (`vm.runInThisContext` with that
	// `filename`, say) runs in a script of its own.
	if (asBuiltinScript === null || site.getScriptHash?.() !== asBuiltinScript) return false;
	const name = site.getFunctionName?.();
	if (typeof name !== "string") return false;
	for (let index = 0; index < AS_BUILTIN.names.length; index++) if (AS_BUILTIN.names[index] === name) return true;
	return false;
}

/**
 * Whether a V8 call site that stands for a built-in member (see {@link runtime_standsForBuiltin}) is the function
 * slothlet's wrapper enters a resource's scope with (see `wrapScopeEntry` in `handlers/context-async`): it stands for
 * nothing of Node's, as Node's own method calls the entered callback with no frame between them.
 * @param {object} site - A V8 call site the caller found to stand for a built-in member.
 * @returns {boolean} True for such a frame.
 * @private
 */
function runtime_entersScopeOnly(site) {
	return site.getFunctionName?.() === AS_BUILTIN.names[1] && runtime_loadedPath(site) === asBuiltinPath;
}

/**
 * Comparable forms of frame locations already seen, with the key their script hashes are kept under. A stack names a
 * bounded set of code locations, read on every capture; the cap only guards a process that evaluates an unbounded
 * number of distinct sources.
 * @type {Map<string, {path: string, key: string}>}
 * @private
 */
const COMPARABLE_LOCATIONS = new Map();

/**
 * {@link toComparablePath} for a frame location, remembered, with its script key (see {@link runtime_scriptKey}).
 * @param {string} location - A frame's location.
 * @returns {{path: string, key: string}} Its comparable form and script key.
 * @private
 */
function runtime_comparableLocation(location) {
	let described = MapMethods.get(COMPARABLE_LOCATIONS, location);
	if (described === undefined) {
		const path = toComparablePath(location);
		described = { path, key: runtime_scriptKey(path, location) };
		if (MapMethods.size(COMPARABLE_LOCATIONS) >= 4096) MapMethods.clear(COMPARABLE_LOCATIONS);
		MapMethods.set(COMPARABLE_LOCATIONS, location, described);
	}
	return described;
}

/**
 * The key a location's script hashes are kept under: everything frame placement reads from a location — its
 * comparable path, and the instance and mount tags — and nothing else, so two spellings that place a frame the same
 * way share one key (#597).
 * @param {string} path - The location's comparable form.
 * @param {string} location - The location as the frame names it.
 * @returns {string} The key.
 * @private
 */
function runtime_scriptKey(path, location) {
	return `${path}\u0000${runtime_frameInstanceTag(location) ?? ""}\u0000${runtime_frameModuleTag(location) ?? ""}`;
}

/**
 * What changes where code is placed, counted: every change to the files a leaf was built from, to who owns an instance, to
 * the scripts known for a file, and to the instances alive. What {@link runtime_siteClass} remembers is dropped when it
 * moves (see {@link placementStamp}).
 * @type {number}
 * @private
 */
let placementEpoch = 0;

/**
 * The scripts each location's code was learned to run in, by script key (#597): from the frame a leaf's own function
 * runs in when slothlet enters it. The loader's record of the sources files were loaded from is read beside it (see
 * {@link runtime_knowsScript}). The newest few are kept per key, and an instance's keys go when it shuts down.
 * @type {Map<string, Array<string>>}
 * @private
 */
const SCRIPT_HASHES = new Map();

// The loader keeps what it records under the key a frame's location is read under.
setScriptKey((url) => runtime_comparableLocation(url).key);

// The wrapper the vite plugin generates for a CommonJS helper calls into slothlet from the module vitest's or vite's
// runner evaluates for the helper: the call is taken on that module's own location (see requireCJSFromRunner).
setCallerCheck((entry) => runtime_registeredScript(entry, true)?.location ?? null);

/**
 * Add a script hash to a location's.
 * @param {string} key - The location's script key.
 * @param {string} hash - The hash.
 * @returns {void}
 * @private
 */
function runtime_rememberScript(key, hash) {
	placementEpoch++;
	let hashes = MapMethods.get(SCRIPT_HASHES, key);
	if (!hashes) MapMethods.set(SCRIPT_HASHES, key, (hashes = []));
	rememberNewest(hashes, hash);
}

/**
 * The scripts a location's code is known to run in — learned, or recorded by the loader — as whether any is known
 * and whether a given one is.
 * @param {string} key - The location's script key.
 * @param {string} [hash] - A script's hash.
 * @returns {{known: boolean, has: boolean}} The answer.
 * @private
 */
function runtime_knowsScript(key, hash) {
	const learned = MapMethods.get(SCRIPT_HASHES, key);
	const loaded = loadedScriptLookup(key, hash);
	return {
		known: Boolean(learned?.length) || loaded.known,
		has: (hash !== undefined && Boolean(learned == null ? undefined : ArrayMethods.includes(learned, hash))) || loaded.has
	};
}

/**
 * How many frames the walk out of a frame in no leaf's range has visited since slothlet loaded, over the frames of its file.
 * @type {number}
 * @private
 */
let walkSteps = 0;

/**
 * The frames that walk has visited so far: the cost of telling code outside every export of a file from the leaf that
 * called it, which grows with the depth of such code and is what a test of the walk compares.
 * @returns {number} The count.
 * @internal
 * @example
 * const before = frameWalkCount();
 * api.leaf();
 * frameWalkCount() - before; // the frames the call's walk visited
 */
export function frameWalkCount() {
	return walkSteps;
}

/**
 * How many instances the classes of code at a site are kept for (see {@link runtime_siteClass}): an instance that has shut
 * down keeps none.
 * @returns {number} The count.
 * @internal
 * @example
 * siteClassInstances(); // 1 while one instance runs
 */
export function siteClassInstances() {
	return MapMethods.size(SITE_CLASSES);
}

/**
 * How many locations have scripts learned (see {@link SCRIPT_HASHES}).
 * @returns {number} The count.
 * @internal
 * @example
 * learnedScriptCount(); // 8
 */
export function learnedScriptCount() {
	return MapMethods.size(SCRIPT_HASHES);
}

/**
 * The CommonJS files of instances that have shut down (#597), in comparable form. A CommonJS file runs under its plain
 * path, with no instance's tag, so code a gone instance made there — a function it handed out, a timer it set — is
 * told from a live call's only by the path: while no live instance loads the file, a frame there is accounted for by
 * no call, rather than read as whichever call is waiting.
 * @type {Set<string>}
 * @private
 */
const RETIRED_COMMONJS = new Set();

/**
 * Forget the scripts learned for an instance's own copies of its files, when it shuts down (#597), and remember its
 * CommonJS files as a gone instance's (see {@link RETIRED_COMMONJS}). Called before the instance's scope is released.
 * @param {string} instanceID - The instance.
 * @returns {void}
 * @internal
 * @example
 * forgetInstanceScripts(instanceID);
 */
function forgetInstanceScripts(instanceID) {
	placementEpoch++;
	if (instanceID == null) return;
	for (const key of mapKeys(SCRIPT_HASHES)) if (scriptKeyInstance(key) === String(instanceID)) MapMethods.delete(SCRIPT_HASHES, key);
	MapMethods.delete(SITE_CLASSES, instanceID);
	MapMethods.delete(SITE_CLASSES, String(instanceID));
	for (const location of setValues(runtime_commonJSLocations(instanceID))) SetMethods.add(RETIRED_COMMONJS, location);
}

/**
 * Whether a frame runs in a script other than every one its location's code was seen to run in: code compiled under
 * that location by someone else (`vm.runInThisContext`, `new vm.Script`, `vm.compileFunction`, `Module#_compile`),
 * which can name any file it likes (#597). A location with no script known, or an engine that reports no hash, says
 * nothing either way.
 * @param {{hash: string|null, key: string|null}} frame - A frame.
 * @returns {boolean} True when the frame cannot be the location's own code.
 * @internal
 */
export function isForeignScript(frame) {
	if (!frame.hash || !frame.key) return false;
	const { known, has } = runtime_knowsScript(frame.key, frame.hash);
	return known && !has;
}

/**
 * The SHA-256 of each file's source as it is on disk, by comparable path, with the modification time it was read at
 * (#597). A file is read once; it is read again only when a frame's script differs from it and the file has changed
 * since — or, for one that could not be read, has appeared or changed since.
 * @type {Map<string, {mtimeMs: number, hashes: Set<string>}>}
 * @private
 */
const FILE_SOURCE_HASHES = new Map();

/**
 * The SHA-256 hashes a file's source as it is on disk can be compiled under. V8 hashes the text it compiles, which
 * the loaders decode from the file as UTF-8 — a byte that is not UTF-8 becomes U+FFFD — without a byte-order mark;
 * the hash of the bytes themselves (with and without a byte-order mark) is accepted as well.
 * @param {string} path - A comparable path.
 * @returns {{mtimeMs: number, hashes: Set<string>}} The hashes, none when the file cannot be read, with the
 *   modification time read (-1 when the file cannot be found).
 * @private
 */
function runtime_readFileSourceHashes(path) {
	let mtimeMs = -1;
	try {
		mtimeMs = nodeFs(FS_STAT, path).mtimeMs;
		const source = nodeFs(FS_READ_FILE, path);
		const text = Reflect.apply(TEXT_DECODE, new CapturedTextDecoder(), [source]);
		const hashes = setFrom([sha256(source), sha256(text)]);
		if (source[0] === 0xef && source[1] === 0xbb && source[2] === 0xbf) SetMethods.add(hashes, sha256(source.subarray(3)));
		return { mtimeMs, hashes };
	} catch {
		// A file that is not there (a name code was compiled under), or cannot be read, runs nothing of its own — until
		// it is there, or changes: its modification time is checked again then.
		return { mtimeMs, hashes: new Set() };
	}
}

/**
 * Whether a frame placed by its plain path alone runs that file's own source (#597): the script it runs in is one
 * its location's own code was seen to run in, or hashes as the file on disk does. Code compiled by someone under a
 * file name in a module's folder (`vm.compileFunction`, `Module#_compile`) names a file that is not there, or one
 * whose source is not the code. Outside Node, or on an engine that reports no script hash, there is nothing to
 * compare and the frame is taken as placed.
 * @param {{path: string, hash: string|null, key: string|null}} frame - A frame.
 * @returns {boolean} True when the frame runs the file's own source.
 * @private
 */
function runtime_runsFileSource(frame) {
	if (!isNode || !frame.hash) return true;
	// The scripts the loader recorded, a CommonJS file's among them, and those learned are its own code's (#597).
	if (frame.key && runtime_knowsScript(frame.key, frame.hash).has) return true;
	// Under vitest, the script its runner compiles a file's code into, as recorded before slothlet loaded (#714): only a
	// record that existed then is taken (see RUNNER_SNAPSHOT); one added later is not read.
	if (
		MapMethods.get(RUNNER_SNAPSHOT.scripts, frame.path) == null
			? undefined
			: SetMethods.has(MapMethods.get(RUNNER_SNAPSHOT.scripts, frame.path), frame.hash)
	)
		return true;
	let known = MapMethods.get(FILE_SOURCE_HASHES, frame.path);
	if (known === undefined) {
		known = runtime_readFileSourceHashes(frame.path);
		if (MapMethods.size(FILE_SOURCE_HASHES) >= 4096) MapMethods.clear(FILE_SOURCE_HASHES);
		MapMethods.set(FILE_SOURCE_HASHES, frame.path, known);
	}
	if (SetMethods.has(known.hashes, frame.hash)) return true;
	// The file may have changed since it was read (an edit before a reload): it is read again only then.
	let mtimeMs;
	try {
		mtimeMs = nodeFs(FS_STAT, frame.path).mtimeMs;
	} catch {
		return false;
	}
	if (mtimeMs === known.mtimeMs) return false;
	const fresh = runtime_readFileSourceHashes(frame.path);
	MapMethods.set(FILE_SOURCE_HASHES, frame.path, fresh);
	return SetMethods.has(fresh.hashes, frame.hash);
}

/**
 * Whether a frame at a file of slothlet's own runs in a script that file's own code is known not to run in (#1756):
 * code compiled under a file name of slothlet's (`vm.runInThisContext`, `new vm.Script`) runs in a script of its
 * own, and is read as the evaluated code it is — its location is whatever the evaluating code chose (#597) — never
 * as a frame of slothlet's own. The scripts a location's code runs in are the ones the loader recorded and those
 * learned (see {@link runtime_knowsScript}), and, under vitest, the compiles of the file its runner had made when
 * slothlet loaded (#714, see {@link RUNNER_SNAPSHOT}); under plain Node the hashes the build wrote of the files of slothlet's
 * own (see {@link FRAMEWORK_SOURCE_HASHES}) decide, and nothing read later does (#1756). A frame with
 * no script hash, and a file nothing records — under vitest one the runner compiled after slothlet loaded, whose
 * code the file on disk does not hold (#714) — cannot be told, and is taken as slothlet's own by its path, as
 * before.
 * @param {{path: string, hash: string|null, key: string|null}} frame - A frame.
 * @returns {boolean} True when the frame cannot be slothlet's own code.
 * @private
 */
function runtime_frameworkScriptForeign(frame) {
	if (!frame.hash || !frame.key) return false;
	const { known, has } = runtime_knowsScript(frame.key, frame.hash);
	if (known) return !has;
	// The runner's compiles of the file are the file's own code; a script of its that is none of them is someone
	// else's, compiled under its name. (A compile the runner made after the snapshot is not read: one record added
	// later is data any code in the process can add, as #714 reads them.)
	const compiled = MapMethods.get(RUNNER_SNAPSHOT.scripts, frame.path);
	if (compiled !== undefined) return !SetMethods.has(compiled, frame.hash);
	// Under vitest the file's own source is not what runs — the runner compiles the transform, which the file on
	// disk does not hold — so nothing pinned decides either, and a file the runner has no record of loading before
	// slothlet loaded is taken as slothlet's own by its path, as before (#714).
	if (RUNNER_MODULES) return false;
	// A loader that transformed the source of slothlet's own on its way in runs every file's code in a script no
	// pinned source hashes to, and the pinned comparison would read every frame of slothlet's own as evaluated code:
	// the frames are taken by their path then, as under vitest's runner (#1756).
	if (frameworkSourceTransformed()) return false;
	// The hashes the build wrote decide, and nothing read later does (#1756): a file changed, moved away or written over
	// afterwards puts nothing in the way, and code compiled under the file's name from what the disk holds is foreign.
	// The package ships no `.cjs` file under its own folder, so a `.cjs` name there is no file of slothlet's either. A
	// file the list holds nothing for — one added after the build, or no file of slothlet's — is foreign too: it fails
	// closed, under Node. In a browser the list is empty and no frame carries a script hash, so nothing reaches here.
	const pinned = MapMethods.get(FRAMEWORK_SOURCE_HASHES, frame.path);
	if (pinned !== undefined) return !SetMethods.has(pinned, frame.hash);
	return isNode;
}

/**
 * Whether a frame the frame placer placed by its plain path alone (a module's folder, a CommonJS file) does not run
 * that file's own source (#597, #691): code compiled under a file name in a module's folder that is not there, or
 * whose source is something else. Such code is no module's, wherever it is read.
 * @param {{path: string, hash: string|null, key: string|null}} frame - A frame.
 * @param {{unverified?: boolean}|null} placement - What the placer answered for it.
 * @returns {boolean} True when the frame cannot be the code its placement names.
 * @internal
 */
export function isUnverifiedCode(frame, placement) {
	return Boolean(placement?.unverified) && !runtime_runsFileSource(frame) && !runtime_runsRunnerTransform(frame);
}

/**
 * The script keys that frames of one capture run under in two different scripts, among locations with no script
 * known: one of them is not the location's own code, and which cannot be told (#597).
 * @param {Array<object>} frames - Frames.
 * @returns {Set<string>|null} The keys, or null when there are none.
 * @private
 */
function runtime_conflictingScripts(frames) {
	let seen = null;
	let conflicts = null;
	for (let ofIndex = 0, ofList = frames; ofIndex < ofList.length; ofIndex++) {
		const frame = ofList[ofIndex];
		if (!frame.hash || !frame.key || runtime_knowsScript(frame.key).known) continue;
		seen ??= new Map();
		const hash = MapMethods.get(seen, frame.key);
		if (hash === undefined) MapMethods.set(seen, frame.key, frame.hash);
		else if (hash !== frame.hash) SetMethods.add((conflicts ??= new Set()), frame.key);
	}
	return conflicts;
}

/**
 * Leaves being entered by slothlet right now, innermost last, each with whether its function is one whose frame can
 * be learned from: the frame directly inside {@link slothlet_enterLeaf}'s is that function's own (#597).
 * @type {Array<{wrapper: object, learnable: boolean}>}
 * @private
 */
const ENTERING = [];

/**
 * Whether a function's own frame is the code it was written as: not a builtin, nor a bound function (whose frame is
 * its target's), nor a Proxy. Decided once per function from `Function.prototype.toString`, which runs no user code.
 * @type {WeakMap<Function, boolean>}
 * @private
 */
const LEARNABLE = new WeakMap();

/**
 * Whether a frame inside {@link slothlet_enterLeaf} running `fn` is `fn`'s own.
 * @param {Function} fn - A leaf's function.
 * @returns {boolean} True when its frame can be learned from.
 * @private
 */
function runtime_isLearnable(fn) {
	let learnable = WeakMapMethods.get(LEARNABLE, fn);
	if (learnable === undefined) {
		try {
			learnable = !util.types.isProxy(fn) && !(RegExpMethods.exec(/\{\s*\[native code\]\s*\}\s*$/, functionSource(fn)) !== null);
		} catch {
			learnable = false;
		}
		WeakMapMethods.set(LEARNABLE, fn, learnable);
	}
	return learnable;
}

/**
 * Which of slothlet's entry functions a frame's function is: `"leaf"` for {@link slothlet_enterLeaf}, `"call"` for
 * {@link slothlet_enterCall}, null otherwise. A frame with one of these names outside slothlet's own files is not
 * one: callers check the path too.
 * @param {string} name - The frame's function name or head.
 * @returns {"leaf"|"call"|null} The kind.
 * @private
 */
function runtime_entryKind(name) {
	if (!name || !StringMethods.includes(name, "slothlet_enter")) return null;
	if (RegExpMethods.exec(/\bslothlet_enterLeaf\b/, name) !== null) return "leaf";
	if (RegExpMethods.exec(/\bslothlet_enterCall\b/, name) !== null) return "call";
	return null;
}

/**
 * Enter a module call's function: every call a context manager runs under a module's identity goes through here,
 * so the frames of the call's own code end at a frame of this function's (#597). A leaf's own function is entered
 * through {@link slothlet_enterLeaf}, which also lets its script be learned.
 * @param {object} wrapper - The call's wrapper.
 * @param {Function} fn - The function to run.
 * @param {*} thisArg - Its receiver.
 * @param {ArrayLike<*>} args - Its arguments.
 * @returns {*} What it returned.
 * @internal
 */
function enterCall(wrapper, fn, thisArg, args) {
	const impl = wrapper.____slothletInternal?.impl;
	if (fn === impl || fn === runtime_ownDefault(impl)) return slothlet_enterLeaf(wrapper, fn, thisArg, args);
	return slothlet_enterCall(fn, thisArg, args);
}

/**
 * An implementation's own `default`, read without running any code of the module's: only a data property of an
 * object that is not a Proxy (whose traps are the module's code, #597), never a getter's.
 * @param {*} impl - A wrapper's implementation.
 * @returns {*} Its `default`, or undefined.
 * @private
 */
function runtime_ownDefault(impl) {
	if (!impl || typeof impl !== "object" || util.types.isProxy(impl)) return undefined;
	try {
		const descriptor = Objects.getOwnPropertyDescriptor(impl, "default");
		return descriptor && "value" in descriptor ? descriptor.value : undefined;
	} catch {
		// A module namespace whose `default` binding is not initialised yet has none to compare against.
		return undefined;
	}
}

/**
 * Run a leaf's own function, recording it as being entered (see {@link ENTERING}).
 * @param {object} wrapper - The leaf's wrapper.
 * @param {Function} fn - Its function.
 * @param {*} thisArg - Its receiver.
 * @param {ArrayLike<*>} args - Its arguments.
 * @returns {*} What it returned.
 * @private
 */
function slothlet_enterLeaf(wrapper, fn, thisArg, args) {
	listPush(ENTERING, { wrapper, learnable: runtime_isLearnable(fn) });
	try {
		return Reflect.apply(fn, thisArg, args);
	} finally {
		ArrayMethods.pop(ENTERING);
	}
}

/**
 * Run any other function a context manager runs under a module's identity (a pinned callback, a hook handler).
 * @param {Function} fn - The function.
 * @param {*} thisArg - Its receiver.
 * @param {ArrayLike<*>} args - Its arguments.
 * @returns {*} What it returned.
 * @private
 */
function slothlet_enterCall(fn, thisArg, args) {
	return Reflect.apply(fn, thisArg, args);
}

/**
 * The flows framework work runs in as the host (see {@link runAsHostWork}), each with the instance it is for: the store
 * of the flow, which only the context manager makes and no module code can reach.
 * @type {WeakMap<object, object>}
 * @private
 */
const HOST_WORK_STORES = new WeakMap();

/**
 * This file, in comparable form: where the frame of {@link slothlet_hostWork} runs.
 * @type {string}
 * @private
 */
const OWN_FILE = toComparablePath(URLMethods.href(new URL(import.meta.url)));

/**
 * Run framework work an instance does as the host (a reload's build, a restart's load, a run's copy) in the flow the
 * context manager opened for it: the flow's store is marked as that work's, and the work runs inside a frame of
 * {@link slothlet_hostWork}. Whose code makes a change while no call runs is read from the stack (see
 * {@link runtime_codeWritersOnStack}); in that flow, the frames past that one are the code that asked for the work, a
 * module's own function awaiting `self.slothlet.reload()` among them, and the work is not theirs. Code running inside the
 * work, nearer the stack's top, is still read as whoever's it is.
 * @param {object} slothlet - The instance.
 * @param {object|undefined} store - The flow's store, as the context manager reads it inside the flow.
 * @param {Function} fn - The work.
 * @returns {Promise<unknown>} Whatever `fn` resolves to.
 * @internal
 */
function runAsHostWork(slothlet, store, fn) {
	if (store && typeof store === "object") WeakMapMethods.set(HOST_WORK_STORES, store, slothlet);
	return slothlet_hostWork(fn);
}

/**
 * The frame framework work an instance does as the host runs inside ({@link runAsHostWork}): awaited, so it stays on
 * the stack (as an async frame) for as long as the work runs.
 * @param {Function} fn - The work.
 * @returns {Promise<unknown>} Whatever `fn` resolves to.
 * @private
 */
async function slothlet_hostWork(fn) {
	return await fn();
}

/**
 * Whether a frame is the one framework work runs inside ({@link slothlet_hostWork}): a frame of that function, in this
 * file, running this file's own source. A frame that only names the function, in code compiled by someone, is not.
 * @param {{head?: string, path: string, evaluated?: boolean, hash: string|null, key: string|null}} frame - A frame.
 * @returns {boolean} True when it is.
 * @private
 */
function runtime_isHostWorkFrame(frame) {
	if (frame.path !== OWN_FILE || frame.evaluated || !frame.head) return false;
	if (RegExpMethods.exec(/\bslothlet_hostWork$/, frame.head) === null) return false;
	return !isForeignScript(frame) && (runtime_runsFileSource(frame) || runtime_runsRunnerTransform(frame));
}

/**
 * Learn the scripts of the leaves whose entry frames a capture holds (#597): the frame directly inside a
 * {@link slothlet_enterLeaf} frame is the entered leaf's own function, so the script it runs in is that location's —
 * when the location is the leaf's own module's and nothing (a builtin) ran in between.
 * @param {Array<object>} frames - Frames, innermost first.
 * @returns {void}
 * @private
 */
function runtime_learnEntered(frames) {
	let depth = 0;
	for (let index = 0; index < frames.length; index++) {
		const frame = frames[index];
		// Code compiled under a file name of slothlet's own is read as the evaluated code it is, and learns nothing
		// (#1756): the script it was compiled from is no file of slothlet's own.
		if (frame.enter !== "leaf" || !isFrameworkPath(frame.path) || frame.evaluated) continue;
		const entering = ENTERING[ENTERING.length - 1 - depth++];
		const own = frames[index - 1];
		if (!entering?.learnable || frame.gap || !own?.hash || !own.key || isFrameworkPath(own.path)) continue;
		if (runtime_isOwnModuleLocation(entering.wrapper, own.path)) runtime_rememberScript(own.key, own.hash);
	}
}

/**
 * Whether a location is a file of a leaf's own module: its own file, or one under its module's folder.
 * @param {object} wrapper - The leaf's wrapper.
 * @param {string} path - The location's comparable form.
 * @returns {boolean} True when it is.
 * @private
 */
function runtime_isOwnModuleLocation(wrapper, path) {
	const description = describeCall(wrapper);
	if (
		path === description.comparablePath ||
		(description.comparablePath && StringMethods.endsWith(path, "/" + description.comparablePath)) ||
		path === description.realComparablePath ||
		(description.locations == null ? undefined : SetMethods.has(description.locations, path))
	) {
		return true;
	}
	const cache = wrapper.____slothlet?.handlers?.apiCacheManager;
	if (!cache) return false;
	return ArrayMethods.some(
		runtime_moduleRoots(cache),
		({ moduleID, root }) => moduleID === description.moduleID && StringMethods.startsWith(path, root + "/")
	);
}

/**
 * Split one stack-trace line into the text naming the function and the location it runs at.
 *
 * Attribution must be decided by the location alone. The function name is printed first and is not
 * trustworthy — a computed method key (`{ ["/path/to/other/module.mjs"]() {} }`) puts arbitrary text,
 * including another module's path, into it. So the location is taken from where each engine puts
 * it, never searched for anywhere in the line:
 *
 * - V8: `at name (location)` — the last balanced parenthesis group — or `at [async ]location`.
 * - SpiderMonkey / JavaScriptCore: `name@location` — after the last `@` that starts a URL or path.
 *
 * The trailing `:line:column` is removed and the location reduced with {@link toComparablePath}.
 *
 * @param {string} line - One line of `Error#stack`.
 * @returns {{head: string, path: string}|null} The text before the location and the location's
 *   comparable path, or null for a line that is not a frame (the message line, an unbalanced one).
 * @internal
 *
 * @example
 * parseStackFrame("    at run (file:///srv/app/api/run.mjs?q=1:4:9)"); // { head: "at run ", path: "/srv/app/api/run.mjs" }
 * parseStackFrame("run@http://host/api/run.mjs:4:9"); // { head: "run", path: "http://host/api/run.mjs" }
 */
export function parseStackFrame(line) {
	const text = StringMethods.trim(String(line));
	let head = "";
	let location;
	if (StringMethods.startsWith(text, "at ")) {
		if (StringMethods.endsWith(text, ")")) {
			// Walk back from the closing parenthesis to its partner, so a location containing
			// parentheses of its own (`C:/Program Files (x86)/…`) stays whole.
			let depth = 0;
			let open = -1;
			for (let index = text.length - 1; index >= 0; index--) {
				if (text[index] === ")") depth++;
				else if (text[index] === "(" && --depth === 0) {
					open = index;
					break;
				}
			}
			if (open < 0) return null;
			head = StringMethods.slice(text, 0, open);
			location = StringMethods.slice(text, open + 1, -1);
		} else {
			location = regExpReplace(/^at (?:async )?/, text, "");
		}
	} else {
		let at = -1;
		for (let ofIndex = 0, ofList = matchAllOf(text, /@(?=[a-z][a-z0-9+.-]*:|\/)/gi); ofIndex < ofList.length; ofIndex++) {
			const match = ofList[ofIndex];
			at = match.index;
		}
		if (at < 0) return null;
		head = StringMethods.slice(text, 0, at);
		location = StringMethods.slice(text, at + 1);
	}
	return { head, path: toComparablePath(regExpReplace(/:\d+(?::\d+)?$/, location, "")) };
}

/**
 * Directory holding slothlet's own sources (`src/` or `dist/`).
 *
 * The frames at the top of every capture are the framework's — the gate, the wrapper, this
 * resolver. They are never attributed to a module by folder, even when a module's root folder
 * happens to contain slothlet's install (a base of `./` with slothlet in `node_modules`).
 * @type {string}
 * @private
 */
export const FRAMEWORK_DIR = toComparablePath(URLMethods.href(new URL("../../", import.meta.url)));

/**
 * What the path of every frame of slothlet's own code starts with.
 * @type {string}
 * @private
 */
const FRAMEWORK_PREFIX = FRAMEWORK_DIR + "/";

/**
 * Whether a frame's path is slothlet's own code: this copy's sources. A frame of the brand-patch registry's file is
 * not one: it stands for the built-in member it wraps (see {@link isRegistryPath}).
 * @param {string} path - The frame's comparable path.
 * @returns {boolean} True for a framework frame.
 * @internal
 */
export function isFrameworkPath(path) {
	return StringMethods.startsWith(path, FRAMEWORK_PREFIX) && !isRegistryPath(path);
}

/**
 * What a registry's `file` must end with: the registry is always slothlet's own `lib/helpers/builtins-registry.mjs`.
 * @type {string}
 * @private
 */
const REGISTRY_SUFFIX = "/lib/helpers/builtins-registry.mjs";

/**
 * The comparable path a registry's `file` names, when it is a file frames may be read as built-in frames from: this
 * copy's own registry file, or another copy's, inside a package whose `package.json` names `@cldmv/slothlet` (#981,
 * SF-7). A registry found on the global is trusted for its answers (R8), but never to make an arbitrary file's frames
 * invisible: any other `file` gives null, and that copy's wrapper frames then read as the file they are in.
 * @param {*} file - The registry's `file` (a URL or path).
 * @returns {string|null} Its comparable path, or null.
 * @private
 */
function runtime_acceptedRegistryPath(file) {
	if (typeof file !== "string" || file === "") return null;
	const path = toComparablePath(file);
	if (path === FRAMEWORK_DIR + REGISTRY_SUFFIX) return path;
	if (!isNode || !StringMethods.endsWith(path, REGISTRY_SUFFIX)) return null;
	const root = runtime_packageRootOf(path);
	return root !== null && runtime_packageName(root) === "@cldmv/slothlet" ? path : null;
}

/**
 * The registry file's comparable path as {@link runtime_acceptedRegistryPath} accepts it: decided at its first use
 * (the package lookups it needs are declared further down this file), then kept. `undefined` until then.
 * @type {string|null|undefined}
 * @private
 */
let registryPath;

/**
 * Whether a frame's path is the brand-patch registry's file (#981, MF-1): a wrapper's frame stands for the built-in it
 * wraps, which has no location, so a walk treats it as it treats a builtin's (passed over, marking a gap). Never a
 * framework frame, or an engine-only chain a module queues through a wrapper would read as slothlet's own work.
 * @param {string} path - The frame's comparable path.
 * @returns {boolean} True for a registry frame.
 * @internal
 */
export function isRegistryPath(path) {
	if (registryPath === undefined) registryPath = runtime_acceptedRegistryPath(registryFile);
	return registryPath !== null && path === registryPath;
}

/**
 * Descriptions of a call's wrapper, by wrapper: what a frame is compared against. Kept with the
 * implementation and file they were built for, so a reload that swaps either rebuilds it.
 * @type {WeakMap<object, {impl: *, filePath: string|null, description: object}>}
 * @private
 */
const DESCRIPTIONS = new WeakMap();

/**
 * How a call's wrapper is recognised in a stack frame: its file in comparable form (and its real path
 * when a symlink makes that differ), the locations its module was imported from, its mount and api path,
 * and the names its function goes by. Built once per wrapper and implementation.
 *
 * @param {object} wrapper - A genuine UnifiedWrapper.
 * @returns {{filePath: string|null, comparablePath: string, realComparablePath: string|null, locations: Set<string>|null, moduleID: string|null, apiPath: string, fnName: string, fnNames: string[]}} The description.
 * @internal
 */
function describeCall(wrapper) {
	// A live wrapper always carries its internals, file and api path; the fallbacks describe a partial one
	// (a direct caller's stand-in) as having no file. The hints cover only the `??` fallbacks.
	const internal = wrapper?.____slothletInternal;
	const impl = internal?.impl;
	const filePath = /* v8 ignore next */ internal?.filePath ?? null;
	const apiPath = /* v8 ignore next */ internal?.apiPath ?? "";
	const cached = WeakMapMethods.get(DESCRIPTIONS, wrapper);
	if (cached && cached.impl === impl && cached.filePath === filePath) return cached.description;
	// A lazy folder's node keeps the folder as its own path while its code runs from the file it was written in
	// (see registerLeafFile): a frame in that file is the node's own code, and places on its calls, as eager
	// mode's file match places a frame in the node's file (#1282, #1480).
	const sourceFile = WeakMapMethods.get(LEAF_SOURCE_FILES, wrapper);
	let locations = runtime_importedLocations(wrapper, filePath);
	if (sourceFile !== undefined) {
		locations ??= new Set();
		SetMethods.add(locations, toComparablePath(sourceFile));
		// The file's other spelling when a symlink makes it differ: a frame names the file the loader resolved, as
		// registerLeafFile records both spellings for the file's readers (#1480).
		const realSourceFile = runtime_realComparablePath(sourceFile);
		if (realSourceFile) SetMethods.add(locations, realSourceFile);
	}
	const description = {
		filePath,
		// The same file as a stack frame spells it, compared by the resolver (relative to the manifest root
		// in browser mode).
		comparablePath: toComparablePath(filePath),
		// The file's real path when a symlink makes it differ, as a Node stack frame names it.
		realComparablePath: runtime_realComparablePath(filePath),
		// The URL this mount's copy of the file was imported from, which need not end in its path (a browser
		// resolver's `blob:` / `data:` URL, a TypeScript leaf's compiled copy), and the file a lazy folder's
		// node was written in when that is another file.
		locations,
		// Owning module, so a frame in any file of that module can be attributed to this call.
		/* v8 ignore next */
		moduleID: internal?.moduleID ?? null,
		apiPath,
		// Leaf segment of the api path — the function name as it appears in a stack frame.
		fnName:
			typeof apiPath === "string"
				? StringMethods.slice(apiPath, StringMethods.lastIndexOf(apiPath, ".") + 1)
				: copyList(apiPath, StringMethods.lastIndexOf(apiPath, ".") + 1),
		// The names the function goes by on a stack: its api key, and its own name when that differs.
		fnNames: runtime_entryNames(apiPath, wrapper)
	};
	WeakMapMethods.set(DESCRIPTIONS, wrapper, { impl, filePath, description });
	return description;
}

/**
 * The module root folders of some instances' api caches, longest first.
 *
 * Taken from each instance's module cache — the folder every `base`/`api.add()` module was loaded from —
 * so a frame in any file of a module's folder can be attributed to that module, not only a frame in the
 * exact file its call entered through. Synthetic (in-memory) modules have no folder and contribute
 * nothing. Longest first so a module mounted from inside another module's folder owns its own files.
 *
 * @param {Array<object>} caches - The api caches of the calls being placed, each once.
 * @returns {Array<{moduleID: string, root: string}>} Module roots, longest first.
 * @private
 */
function runtime_moduleRootsOf(caches) {
	// One instance's roots are kept between reads as they are; several instances' are merged, deepest first.
	if (caches.length === 1) return runtime_moduleRoots(caches[0]);
	const roots = [];
	for (let i = 0; i < caches.length; i++) appendList(roots, runtime_moduleRoots(caches[i]));
	return ArrayMethods.sort(roots, (a, b) => b.root.length - a.root.length);
}

/**
 * Candidate indexes by the list of calls they were built for.
 * @type {WeakMap<ArrayLike<object>, object>}
 * @private
 */
const CANDIDATE_INDEXES = new WeakMap();

/**
 * A new empty list with no prototype, for lists of slothlet's own entries kept inside slothlet's own code: an element is
 * written to it as `list[list.length] = value` without any check, as nothing a module puts on `Array.prototype` or
 * `Object.prototype` is on its chain. Read by index and length only (it has no iterator).
 * @returns {Array<object>} The list.
 * @internal
 */
export function bareList() {
	return Objects.setPrototypeOf([], null);
}

/**
 * The entries of a list for which `keep` answers true, in a {@link bareList}; the list itself when it keeps all of them.
 * @param {ArrayLike<object>} list - The entries, only read.
 * @param {function(object): boolean} keep - The test.
 * @returns {ArrayLike<object>} The entries kept.
 * @private
 */
function keepAll(list, keep) {
	let at = 0;
	while (at < list.length && keep(list[at])) at++;
	if (at === list.length) return list;
	const kept = bareList();
	for (let i = 0; i < at; i++) kept[i] = list[i];
	for (let i = at + 1; i < list.length; i++) if (keep(list[i])) kept[kept.length] = list[i];
	return kept;
}

/**
 * Add an entry to the bare list kept under a key.
 * @param {Map<unknown, Array<object>>} map - The index.
 * @param {unknown} key - The key.
 * @param {object} entry - The entry.
 * @returns {Array<object>} The list.
 * @private
 */
function fileUnder(map, key, entry) {
	let list = MapMethods.get(map, key);
	if (!list) MapMethods.set(map, key, (list = bareList()));
	list[list.length] = entry;
	return list;
}

/**
 * What placing a frame among a list of calls needs from the calls alone, built once per list and kept with it.
 *
 * The calls are looked up by their files instead of each being compared to each frame: by comparable path (a relative
 * one as a whole-segment suffix of a location), by real path and by imported location, and by module. What a call's
 * file and a frame's tags select is kept too, by location and tags, so a list read again places the same frames by a
 * lookup. Only what the calls themselves describe is kept here: what an instance has loaded, which grows, is read
 * when a frame is placed. The lists it answers are slothlet's own and shared between reads, so they are only read.
 *
 * @param {ArrayLike<object>} candidates - The calls, each with a file. The list is not changed afterwards.
 * @returns {object} The index.
 * @private
 */
function runtime_candidateIndex(candidates) {
	let index = WeakMapMethods.get(CANDIDATE_INDEXES, candidates);
	if (index) return index;
	// Comparable paths that are strings, matched equal and as a suffix; any other only as the suffix its text makes.
	const byComparable = new Map();
	const bySuffixOnly = new Map();
	const byLocation = new Map();
	const byModule = new Map();
	const families = new Set();
	const caches = new Set();
	const loaders = new Set();
	const wrappers = new Set();
	// The lists the last entry was filed under: an entry of the same call of the same instance (overlapping calls of
	// one function) is filed under the same ones.
	let last = null;
	let lastLists = bareList();
	for (let i = 0; i < candidates.length; i++) {
		const entry = candidates[i];
		if (
			last !== null &&
			entry.currentWrapper === last.currentWrapper &&
			entry.family === last.family &&
			entry.comparablePath === last.comparablePath &&
			entry.realComparablePath === last.realComparablePath &&
			entry.locations === last.locations &&
			entry.moduleID === last.moduleID
		) {
			for (let j = 0; j < lastLists.length; j++) lastLists[j][lastLists[j].length] = entry;
			continue;
		}
		last = entry;
		lastLists = bareList();
		// An entry is filed once per list, even under keys that coincide (a real path also recorded as a location).
		const file = (map, key) => {
			const list = MapMethods.get(map, key);
			if (list && list[list.length - 1] === entry) return;
			lastLists[lastLists.length] = fileUnder(map, key, entry);
		};
		const comparable = entry.comparablePath;
		if (typeof comparable === "string") file(byComparable, comparable);
		else file(bySuffixOnly, `${comparable}`);
		if (entry.realComparablePath != null) file(byLocation, entry.realComparablePath);
		if (entry.locations != null) SetMethods.forEach(entry.locations, (location) => file(byLocation, location));
		file(byModule, entry.moduleID);
		if (frameFamilyOf(entry)) SetMethods.add(families, frameFamilyOf(entry));
		// The calls of one function share its wrapper: its instance's cache and loader are read once.
		const wrapper = entry.currentWrapper;
		if (SetMethods.has(wrappers, wrapper)) continue;
		SetMethods.add(wrappers, wrapper);
		// Every candidate is a live wrapper, which always reaches its instance's cache and loader; the chains guard a
		// partially-built wrapper handed in by a direct caller.
		const cache = wrapper?.____slothlet?.handlers?.apiCacheManager;
		/* v8 ignore else */
		if (cache) SetMethods.add(caches, cache);
		const loader = wrapper?.____slothlet?.processors?.loader;
		/* v8 ignore else */
		if (loader) SetMethods.add(loaders, loader);
	}

	// Entries of several lists, once each, in the order of the candidates.
	let order = null;
	const merged = (lists) => {
		if (order === null) {
			order = new Map();
			for (let i = 0; i < candidates.length; i++) if (!MapMethods.has(order, candidates[i])) MapMethods.set(order, candidates[i], i);
		}
		const seen = new Set();
		const list = bareList();
		for (let i = 0; i < lists.length; i++)
			for (let j = 0; j < lists[i].length; j++) {
				const entry = lists[i][j];
				if (SetMethods.has(seen, entry)) continue;
				SetMethods.add(seen, entry);
				list[list.length] = entry;
			}
		if (list.length > 1) ArrayMethods.sort(list, (a, b) => MapMethods.get(order, a) - MapMethods.get(order, b));
		return list;
	};

	// The calls a location is the file of. A browser-mode wrapper records its file relative to the manifest root, so a
	// relative path matches as a whole-segment suffix of a location; an absolute one must be equal. A file reached
	// through a symlink is matched by its real path too, as Node reports it.
	const atLocation = new Map();
	const entriesAt = (location) => {
		let found = MapMethods.get(atLocation, location);
		if (found) return found;
		const lists = bareList();
		const take = (list) => {
			if (list) lists[lists.length] = list;
		};
		take(MapMethods.get(byComparable, location));
		take(MapMethods.get(byLocation, location));
		for (let at = StringMethods.indexOf(location, "/"); at !== -1; at = StringMethods.indexOf(location, "/", at + 1)) {
			const suffix = StringMethods.slice(location, at + 1);
			take(MapMethods.get(byComparable, suffix));
			take(MapMethods.get(bySuffixOnly, suffix));
		}
		found = lists.length === 0 ? bareList() : lists.length === 1 ? lists[0] : merged(lists);
		MapMethods.set(atLocation, location, found);
		return found;
	};

	// The calls a frame in a call's own file is placed among, by its location and the instance and mount tags it carries.
	const inFile = new Map();
	const fileMatches = (location, frameInstance, frameModule) => {
		const key = `${location}\u0000${frameInstance ?? ""}\u0000${frameModule ?? ""}`;
		let found = MapMethods.get(inFile, key);
		if (found) return found;
		// A browser frame carries no instance or mount tag of its own: WebKit prints a stack location without
		// its query (#1233), so the `?slothlet_instance=…` the import carried is gone before any tag is read.
		// The location the frame names is then one the loader recorded for the import (#601) whose importers
		// nothing names — the placement holds an untagged frame there to that before it is placed by its file
		// (see place, #1233) — so the frame is the module's own and every call at that location is among its
		// candidates. In Node an untagged frame at a module's file is another copy of it, a package's or the
		// host's own import, and stays refused.
		const untaggedBrowserFrame = !isNode && !frameInstance && !frameModule;
		found = keepAll(
			entriesAt(location),
			(entry) =>
				(!frameInstance || !frameFamilyOf(entry) || frameFamilyOf(entry) === frameInstance) &&
				(frameModule ? entry.moduleID === frameModule : !frameInstance || !entry.moduleID || untaggedBrowserFrame)
		);
		MapMethods.set(inFile, key, found);
		return found;
	};

	index = {
		merged,
		entriesAt,
		fileMatches,
		families,
		caches: setToArray(caches),
		loaders: setToArray(loaders),
		ofModule: (moduleID) => MapMethods.get(byModule, moduleID) ?? bareList()
	};
	WeakMapMethods.set(CANDIDATE_INDEXES, candidates, index);
	return index;
}

/**
 * Build the frame placer for a set of calls.
 *
 * A frame is placed by its location (never by its function name alone, see {@link parseStackFrame}):
 *
 * - **a call's file** — the file it entered through, or a URL the browser loader imported that file from
 *   (a resolver's `blob:` / `data:` URL need not end in the manifest path);
 * - **instance code** — a frame carrying an instance's import tag, or in one of its CommonJS copies, is that
 *   instance's code, and belongs to the calls of that instance whose leaves import its file (the import
 *   graph the instance's resolve hook records). Instance code that none of the calls imports is an orphan:
 *   some module is running that none of them accounts for;
 * - **a module's folder** — an untagged frame (a browser leaf's own imports carry no tag) in a module's root
 *   folder belongs to that module's calls (#512); the deepest root wins, so a module mounted inside
 *   another's folder owns its files.
 *
 * What the calls alone decide is indexed once per list (see runtime_candidateIndex): a caller placing frames among the
 * same calls again passes the same list, unchanged, and places them by lookups. The `matches` lists placements answer
 * can be shared between placements, so they are only read.
 *
 * @param {Array<{currentWrapper: object, family: string|null, comparablePath: string, realComparablePath: string|null, locations: Set<string>|null, moduleID: string|null}>} candidates - The calls, each with a file.
 * @returns {{place: function(object): ({matches: Array<object>, byFile: boolean, byModule?: boolean}|null), families: Set<string>}}
 *   `place` answers a frame's placement — `{ matches }` (possibly none: an orphan), or null when the frame is
 *   no instance's code and in no module's folder; `byFile` marks a frame in a call's own file, whose
 *   function name may pin one of several. `families` are the instances the calls belong to.
 * @internal
 */
function createFramePlacer(candidates) {
	const index = runtime_candidateIndex(candidates);
	const { families, entriesAt } = index;
	const roots = runtime_moduleRootsOf(index.caches);

	// The CommonJS helpers each instance's leaves required run under their plain path, untagged; a frame
	// in one of them is that instance's code all the same. Node loads a CommonJS file once, so several
	// instances built from one folder share it: a path maps to every instance that required it.
	const commonJSFamiliesAt = (location) => {
		let found;
		for (const family of setValues(families)) {
			if (SetMethods.has(runtime_commonJSLocations(family), location)) SetMethods.add((found ??= new Set()), family);
		}
		return found;
	};

	// The files that import a file of an instance, transitively, and the file itself.
	const importersOf = (family, location) => {
		const graph = runtime_importGraph(family);
		const seen = setFrom([location]);
		const queue = [location];
		while (queue.length) {
			for (const importer of setValues(MapMethods.get(graph, ArrayMethods.pop(queue)))) {
				if (!SetMethods.has(seen, importer)) {
					SetMethods.add(seen, importer);
					listPush(queue, importer);
				}
			}
		}
		return seen;
	};

	// Whether a plain import of a file of the instance is known (#1233): the instance's import graph has an importer
	// for it — a browser has no resolve hook, so the graph is fed the manifest scan's record of what each file imports
	// (see the Loader) — or the module owning its leaves met an import nothing could resolve, or says nothing about
	// what it imports. Either way a plain import of the file may exist: an engine that prints a stack location
	// without its query (#1233) shows the leaf's own frame and a sibling's plain-import copy at the same place, so an
	// untagged frame there is not placed on the module's own calls.
	const plainImportKnown = (families, path) => {
		for (const family of setValues(families)) {
			if (importersOf(family, path).size > 1) return true;
			const unknown = importersUnknownModules(family);
			if (unknown) {
				const entries = entriesAt(path);
				for (let i = 0; i < entries.length; i++) {
					if (SetMethods.has(unknown, entries[i].moduleID ?? "")) return true;
				}
			}
		}
		return false;
	};

	// The files the candidates' instances loaded under their tag: every leaf, and every file of their import
	// graphs. The sets are cached across reads and rebuilt only when their instance loads more.
	let tagged = null;
	const isInstanceFile = (location) => {
		if (!tagged)
			tagged = concatLists(
				mapList(index.loaders, runtime_loadedLocations),
				mapList(setToArray(families), (family) => runtime_importGraphEntry(family).files)
			);
		return ArrayMethods.some(tagged, (set) => SetMethods.has(set, location));
	};

	// A lazy folder holding one file is indexed at the folder, not the file: its callable node (the file's default export) is
	// a call of the chain no file matches, though the file's code runs in it (#1646). A call at the file's folder whose
	// path every matched leaf's starts with is that module's node, and stands among the calls the file's frame is placed on.
	const withFileModule = (matches, location) => {
		const slash = StringMethods.lastIndexOf(location, "/");
		if (slash <= 0) return matches;
		const folder = entriesAt(StringMethods.slice(location, 0, slash));
		if (!folder.length) return matches;
		const paths = mapList(matches, (match) => String(match.currentWrapper.____slothletInternal.apiPath ?? ""));
		const modules = keepAll(folder, (entry) => {
			if (ArrayMethods.includes(matches, entry) || frameFamilyOf(entry) !== frameFamilyOf(matches[0])) return false;
			const path = String(entry.currentWrapper.____slothletInternal.apiPath ?? "");
			return path !== "" && ArrayMethods.every(paths, (other) => StringMethods.startsWith(other, path + "."));
		});
		return modules.length ? index.merged([matches, modules]) : matches;
	};

	const place = (frame) => {
		// A CommonJS leaf's file carries no tags: the scope its script names stands for them (see runtime_scriptScopeOf), so
		// code of a copy a reload or restart replaced is told from the current copy's as an ES module's is.
		const scope = runtime_frameInstanceTag(frame.line) ? null : runtime_scopeOf(frame, false);
		const frameInstance = runtime_frameInstanceTag(frame.line) ?? scope?.instance ?? null;
		// In Node slothlet loads every ES module of an instance under its tag, and knows its CommonJS files: an
		// untagged frame at a module's file is another copy of it — a package's or the host's own import — so
		// it is code no call accounts for, not that module's.
		// A file the instance never loads under its tag (a helper reached through `#imports` or a package
		// self-reference, which are shared on purpose) is placed by its folder below.
		if (isNode && !frameInstance && !commonJSFamiliesAt(frame.path) && isInstanceFile(frame.path)) return { matches: [], byFile: false };
		// Two mounts of one folder share the file but not the copy: the frame's mount tag picks its call. A frame carrying
		// the instance's tag but no mount's runs in the copy a raw `import` of the leaf's file loads (#597) — a module of
		// its own, which the call did not enter — so it is placed by who imports it, as any other file is.
		const frameModule = runtime_frameModuleTag(frame.line) ?? scope?.mount ?? null;
		// A leaf's file an api file imported itself is no leaf's: it is placed as a helper file of the module is.
		// A browser engine that prints a stack location without its query (#1233) leaves an untagged frame at a
		// location one of the waiting calls was imported from. The frame is placed by its file — the leaf's own
		// frame and a sibling's plain-import copy of the file name the same location there, and the call waiting at
		// that location is what the frame runs in — only while nothing plainly imports the file: a file the import
		// graph has an importer for, or one of a module whose importers are unknown, keeps the copy concluded, and
		// the refusal that follows it.
		const untaggedAtRecordedLocation =
			!isNode && !frameInstance && !frameModule && index.entriesAt(frame.path).length > 0 && !plainImportKnown(families, frame.path);
		const copy = !untaggedAtRecordedLocation && runtime_leafFileCopyOf(frame) !== null;
		const byFile = copy ? bareList() : index.fileMatches(frame.path, frameInstance, frameModule);
		if (byFile.length) return { matches: withFileModule(byFile, frame.path), byFile: true };
		const commonJSFamilies = frameInstance ? null : commonJSFamiliesAt(frame.path);
		const frameFamilies = frameInstance ? setFrom([frameInstance]) : commonJSFamilies;
		if (frameFamilies) {
			// A helper copy loaded for one api file (`helpers: "module"`) names it: only that file's calls can be running it.
			const loadedFor = frameInstance ? runtime_helperCopyOf(frameInstance, frame) : null;
			let owners;
			if (loadedFor)
				owners = keepAll(
					entriesAt(loadedFor.path),
					(entry) =>
						SetMethods.has(frameFamilies, frameFamilyOf(entry)) &&
						// A leaf's own copy names its mount: only that mount's calls can be running it.
						(!frameModule || entry.moduleID === frameModule) &&
						(!loadedFor.mount || entry.moduleID === loadedFor.mount)
				);
			else {
				// The calls of the frame's instances whose files import it.
				const lists = bareList();
				for (const family of setValues(frameFamilies)) {
					if (!SetMethods.has(families, family)) continue;
					for (const importer of setValues(importersOf(family, frame.path))) {
						const list = keepAll(
							entriesAt(importer),
							(entry) => frameFamilyOf(entry) === family && (!frameModule || entry.moduleID === frameModule)
						);
						if (list.length) lists[lists.length] = list;
					}
				}
				owners = lists.length === 0 ? bareList() : lists.length === 1 ? lists[0] : index.merged(lists);
			}
			// A CommonJS file runs under its plain path, which code compiled by someone can name too (#597).
			return { matches: owners, byFile: false, unverified: Boolean(commonJSFamilies) };
		}
		// A helper vitest's runner loaded for a leaf (slothlet itself run by the runner, so Node's loader never saw the
		// import): the leaves its record names as importers, directly or through other such helpers (#714).
		if (!frameInstance) {
			const importers = runtime_runnerTaggedImporters(frame.path);
			if (importers.length) {
				const lists = bareList();
				for (let i = 0; i < importers.length; i++) {
					const importer = importers[i];
					const list = keepAll(
						entriesAt(importer.location),
						(entry) => importer.family === frameFamilyOf(entry) && (!importer.mount || importer.mount === entry.moduleID)
					);
					if (list.length) lists[lists.length] = list;
				}
				if (lists.length) return { matches: lists.length === 1 ? lists[0] : index.merged(lists), byFile: false, unverified: true };
			}
		}
		// A CommonJS file only a gone instance loaded: its code is accounted for by no live call.
		if (isNode && !frameInstance && SetMethods.has(RETIRED_COMMONJS, frame.path)) return { matches: [], byFile: false };
		const owner = ArrayMethods.find(roots, ({ root }) => StringMethods.startsWith(frame.path, root + "/"));
		if (owner)
			return {
				matches: index.ofModule(owner.moduleID),
				byFile: false,
				byModule: true,
				unverified: true
			};
		return null;
	};

	return { place, families };
}

/**
 * The calls of lists grouped by the names their entry function goes by, and the answers already given for a frame's
 * text, by the list.
 * @type {WeakMap<ArrayLike<object>, {groups: Array<{names: *, entry: object, list: Array<object>}>, byHead: Map<string, ArrayLike<object>>}>}
 * @private
 */
const NAMED_AMONG = new WeakMap();

/**
 * The calls of a list whose entry function a stack frame's text names (see {@link runtime_namesEntry}).
 *
 * Calls of one function go by the same names, so the list is grouped by them once and each group's names are tested
 * once; a list read again (a placement's matches, a caller's candidates) answers for the same frame text by a lookup.
 * The list is only read, and the answer may be the list itself or shared, so it is only read too.
 *
 * @param {ArrayLike<{fnNames?: string[], fnName?: string}>} list - The calls. The list is not changed afterwards.
 * @param {string} head - The frame's text before its location.
 * @returns {ArrayLike<object>} The calls the frame names, in the list's order.
 * @internal
 */
export function runtime_namedAmong(list, head) {
	if (!head) return bareList();
	let known = WeakMapMethods.get(NAMED_AMONG, list);
	if (!known) {
		// Entries of one wrapper share its names list; an entry with no list goes by its single name.
		const byNames = new Map();
		const groups = bareList();
		for (let i = 0; i < list.length; i++) {
			const entry = list[i];
			const names = entry.fnNames ?? entry.fnName;
			let group = MapMethods.get(byNames, names);
			if (!group) {
				MapMethods.set(byNames, names, (group = { names, entry, list: bareList() }));
				groups[groups.length] = group;
			}
			group.list[group.list.length] = entry;
		}
		WeakMapMethods.set(NAMED_AMONG, list, (known = { groups, byHead: new Map() }));
	}
	let named = MapMethods.get(known.byHead, head);
	if (named) return named;
	const { groups } = known;
	let hit = null;
	let hits = 0;
	const verdicts = new Map();
	for (let i = 0; i < groups.length; i++) {
		const verdict = runtime_namesEntry(head, groups[i].entry);
		MapMethods.set(verdicts, groups[i].names, verdict);
		if (verdict) {
			hits++;
			hit = groups[i];
		}
	}
	if (hits === 0) named = bareList();
	else if (hits === groups.length) named = list;
	else if (hits === 1) named = hit.list;
	else named = keepAll(list, (entry) => MapMethods.get(verdicts, entry.fnNames ?? entry.fnName));
	MapMethods.set(known.byHead, head, named);
	return named;
}

/**
 * Whether a frame is one the microtask runner puts below a resumed function: a resumed function has
 * nothing of its own below it. Node also drains the microtask queue between the callbacks of one timer list and of
 * the immediate queue, so a function resumed there has the timers' own frames (`listOnTimeout`, `processTimers`,
 * `processImmediate`) below the runner's. While async hooks are enabled (with `AsyncContextFrame` off by any
 * `AsyncLocalStorage` in use, slothlet's own included; in any case by `async_hooks.createHook()`), Node calls those queues through
 * `callbackTrampoline` as well, which is one more of Node's own frames below them. That frame counts only when its
 * script hashes as Node's own.
 * @param {{path: string, head: string, hash?: string|null}} frame - A frame.
 * @returns {boolean} True for a runner frame.
 * @internal
 */
export function isRunnerFrame(frame) {
	return (
		StringMethods.startsWith(frame.path, "node:internal/process/task_queues") ||
		frame.path === "node:internal/timers" ||
		RegExpMethods.exec(/\b(?:processTicksAndRejections|runMicrotasks)\b/, frame.head) !== null ||
		(frame.path === "node:internal/async_hooks" &&
			RegExpMethods.exec(/\bcallbackTrampoline\b/, frame.head) !== null &&
			runtime_isNodeScript(frame))
	);
}

/**
 * The comparable spellings of a folder being built (#597): its comparable form with `.` and `..` segments collapsed, as a
 * frame names the files inside it, and its real path when it is reached through a symlink.
 * @param {*} root - The folder as the build was given it.
 * @returns {Array<string>} Its spellings; none for an empty or non-string folder, or one naming the filesystem root.
 * @private
 */
function runtime_rootSpellings(root) {
	if (typeof root !== "string" || !root) return [];
	const comparable = toComparablePath(root);
	const absolute = StringMethods.startsWith(comparable, "/");
	const segments = [];
	for (let ofIndex = 0, ofList = splitText(comparable, "/"); ofIndex < ofList.length; ofIndex++) {
		const segment = ofList[ofIndex];
		if (segment === "" || segment === ".") continue;
		if (segment === "..") {
			if (segments.length && segments[segments.length - 1] !== "..") ArrayMethods.pop(segments);
			else if (!absolute) listPush(segments, segment);
			continue;
		}
		listPush(segments, segment);
	}
	const collapsed = (absolute ? "/" : "") + ArrayMethods.join(segments, "/");
	const spellings = [];
	// An empty root (or `/`) would own every absolute path; it owns nothing.
	if (collapsed && collapsed !== "/") listPush(spellings, collapsed);
	const real = runtime_realComparablePath(root);
	if (real && real !== collapsed) listPush(spellings, real);
	return spellings;
}

/**
 * Whether the current stack holds code of an instance's own (#597): a frame carrying the instance's import tag, in one
 * of its CommonJS files, at a location its loader imported or its import graph names, or under one of its modules'
 * folders or a folder being built for it. A stack with none of these is the host's.
 *
 * Read in full: a stack deeper than the first capture reads is captured again with no frame limit, so only a frame
 * of the instance's own makes it so.
 *
 * @param {Array<{family: string, slothlet: object|null, roots: Array<string>}>} sources - The instances, each with the
 *   absolute folders being built for it.
 * @returns {boolean} True when a frame is code of one of them.
 * @internal
 */
function stackHoldsInstanceCode(sources) {
	const families = setFrom(mapList(sources, ({ family }) => family));
	const locations = [];
	const roots = [];
	for (let ofIndex = 0, ofList = sources; ofIndex < ofList.length; ofIndex++) {
		const { family, slothlet, roots: building } = ofList[ofIndex];
		listPush(locations, runtime_commonJSLocations(family), runtime_importGraphEntry(family).files);
		const loader = slothlet?.processors?.loader;
		if (loader) listPush(locations, runtime_loadedLocations(loader));
		const cache = slothlet?.handlers?.apiCacheManager;
		if (cache)
			for (let ofIndex = 0, ofList = runtime_moduleRoots(cache); ofIndex < ofList.length; ofIndex++) {
				const { root } = ofList[ofIndex];
				listPush(roots, root);
			}
		for (let ofIndex = 0, ofList = building; ofIndex < ofList.length; ofIndex++) {
			const root = ofList[ofIndex];
			appendList(roots, runtime_rootSpellings(root));
		}
	}
	const holds = (frames) => {
		for (const frame of framesOf(frames)) {
			if (isFrameworkPath(frame.path) && !frame.evaluated) continue;
			const tag = runtime_frameInstanceTag(frame.line);
			if (tag && SetMethods.has(families, tag)) return true;
			if (ArrayMethods.some(locations, (set) => SetMethods.has(set, frame.path))) return true;
			if (ArrayMethods.some(roots, (root) => StringMethods.startsWith(frame.path, root + "/"))) return true;
		}
		return false;
	};
	const frames = runtime_captureFrames(200);
	if (holds(frames)) return true;
	// Cut off before its end: read the whole stack, so a deep stack of the host's own is still the host's.
	return frames.truncated ? holds(runtime_captureFrames(Infinity)) : false;
}

/**
 * Whether a value handed to a call can carry code of the caller's: a non-null object or function that is
 * not one of slothlet's own api nodes. Decided from `typeof` and slothlet's registries alone — reading a
 * property or a prototype would run the caller's own traps and getters.
 *
 * Set by the wrapper module, which owns the registry of api-node proxies; until then only genuine
 * wrappers are recognised.
 * @type {function(*): boolean}
 * @private
 */
let isApiValue = () => false;

/**
 * Whether a value is a stand-in a lazy node handed out for a member it has not loaded. Set by the wrapper module,
 * whose answer it is; until then no value is one.
 * @type {function(*): boolean}
 * @private
 */
let isStandIn = () => false;

/** Whether {@link setApiValueCheck} has run. @type {boolean} */
let apiValueCheckSet = false;

/**
 * Register the test that recognises slothlet's own api values (node proxies, per-reader views), which carry
 * no code of a caller's.
 * @param {function(*): boolean} check - The test.
 * @param {function(*): boolean} [harborsCode] - Whether such a value holds a caller's code all the same.
 * @param {function(*): boolean} [standIn] - Whether a value is a lazy node's stand-in.
 * @returns {void}
 * @internal
 */
function setApiValueCheck(check, harborsCode = null, standIn = null) {
	// Set once, by the wrapper as it loads: a second set is refused, so code that sets it first makes slothlet's load fail.
	if (apiValueCheckSet) throw ownBindingsRefusal("lib/handlers/frame-placement", import.meta.url);
	apiValueCheckSet = true;
	isApiValue = check;
	if (harborsCode) apiValueHarborsCode = harborsCode;
	if (standIn) isStandIn = standIn;
}

/**
 * What a module's call returned, as its caller receives it (#597): code the module made, set up to run as that
 * module whoever runs it. Set by the wrapper module; until then a value is returned as it is.
 * @type {function(object, *, boolean, (object|null), (object|null), (WeakSet<object>|null)): *}
 * @private
 */
let resultAttributor = (_wrapper, value) => value;

/** Whether {@link setResultAttributor} has run. @type {boolean} */
let resultAttributorSet = false;

/**
 * Register how a module call's result is attributed to the module (see {@link attributeResult}).
 * @param {function(object, *, boolean): *} attributor - Takes the call's wrapper, its result, and whether the host made
 *   the call; returns what the caller gets.
 * @returns {void}
 * @internal
 */
function setResultAttributor(attributor) {
	// Set once, by the wrapper as it loads: a second set is refused, so code that sets it first makes slothlet's load fail.
	if (resultAttributorSet) throw ownBindingsRefusal("lib/handlers/frame-placement", import.meta.url);
	resultAttributorSet = true;
	resultAttributor = attributor;
}

/**
 * What a module call's result is handed back as: code the module made — a function, a Proxy, a generator, an object
 * holding code — runs as that module whoever runs it, with no ceiling from them (#597).
 * @param {object} wrapper - The call's wrapper.
 * @param {*} value - What the call returned.
 * @param {boolean} [callerIsHost=false] - Whether the host made the call, so is the one receiving what it returned.
 * @param {object|null} [caller=null] - The wrapper of the module that made the call, when one did.
 * @param {object|null} [receiver=null] - The call whose own code receives the value (see {@link ownReceiver}).
 * @param {WeakSet<object>|null} [held=null] - The code the caller handed the call (see {@link callerHeldCode}): what of
 *   it comes back is the caller's value as it handed it.
 * @returns {*} What the caller gets.
 * @internal
 */
function attributeResult(wrapper, value, callerIsHost = false, caller = null, receiver = null, held = null) {
	return resultAttributor(wrapper, value, callerIsHost, caller, receiver, held);
}

/**
 * The call whose own code receives what a call returns, when that call was handed code (see
 * {@link supplierChainCeiling}): the parent call, when the code that made the call is the parent leaf's own (its
 * identity, as resolved for the call, is the parent's wrapper under the parent's own ceiling). Null when the parent was
 * handed no code, when code the parent was handed made the call, when that cannot be told (`provenance` off, an
 * identity left unresolved), or when the parent is not known. A stand-in made for what such a call returns is recorded
 * as handed to that call alone, until slothlet sees it handed anywhere else (see `runtime_originOf`).
 * @param {{wrapper?: object, flagged?: boolean, ceiling?: object|null}|null|undefined} parent - The call that made the
 *   call.
 * @param {{currentWrapper?: object|null, ceiling?: object|ReadonlyArray<object>|null, unresolved?: boolean}|null|undefined} identity -
 *   The identity the call was made with.
 * @returns {object|null} The parent's record, or null.
 * @internal
 */
function ownReceiver(parent, identity) {
	if (!parent?.flagged || !identity || identity.unresolved || !parent.wrapper) return null;
	if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, parent.wrapper)) return null;
	// With `provenance` off no frames are read, so code the parent was handed is not told from the parent's own.
	if (parent.wrapper.____slothlet?.config?.permissions?.caller?.provenance === false) return null;
	if (identity.currentWrapper !== parent.wrapper || (identity.ceiling ?? null) !== (parent.ceiling ?? null)) return null;
	return parent;
}

/**
 * Whether a value a module's call returned to the host is a prototype of a module's class, which the host gets as the
 * object itself (#667). Set by the wrapper module.
 * @type {function(object, *): boolean}
 * @private
 */
let hostPrototypeCheck = () => false;

/** Whether {@link setHostPrototypeCheck} has run. @type {boolean} */
let hostPrototypeCheckSet = false;

/**
 * Register how a prototype of a module's class handed to the host is recognised (see {@link isHostPrototype}).
 * @param {function(object, *): boolean} check - Takes the call's wrapper and its result; true for such a prototype.
 * @returns {void}
 * @internal
 */
function setHostPrototypeCheck(check) {
	// Set once, by the wrapper as it loads: a second set is refused, so code that sets it first makes slothlet's load fail.
	if (hostPrototypeCheckSet) throw ownBindingsRefusal("lib/handlers/frame-placement", import.meta.url);
	hostPrototypeCheckSet = true;
	hostPrototypeCheck = check;
}

/**
 * Whether a value a module's call returned is a prototype of a module's class (or a view of one), which the host gets
 * as the object itself under either runtime and with the permission system on or off (#667, #726).
 * @param {object} wrapper - The call's wrapper.
 * @param {*} value - What the call returned.
 * @returns {boolean} True for such a prototype.
 * @internal
 */
export function isHostPrototype(wrapper, value) {
	return hostPrototypeCheck(wrapper, value);
}

/**
 * Whether a value is a stand-in slothlet hands a module's code out as (#597). Set by the wrapper module.
 * @type {function(*): boolean}
 * @private
 */
let handedOutCheck = () => false;

/** Whether {@link setHandedOutCheck} has run. @type {boolean} */
let handedOutCheckSet = false;

/**
 * Register how a stand-in is recognised (see {@link isHandedOut}).
 * @param {function(*): boolean} check - True for a stand-in.
 * @returns {void}
 * @internal
 */
function setHandedOutCheck(check) {
	// Set once, by the wrapper as it loads: a second set is refused, so code that sets it first makes slothlet's load fail.
	if (handedOutCheckSet) throw ownBindingsRefusal("lib/handlers/frame-placement", import.meta.url);
	handedOutCheckSet = true;
	handedOutCheck = check;
}

/**
 * Whether a value is a stand-in slothlet hands a module's code out as (#597), already set up to run as its module.
 * @param {*} value - The value.
 * @returns {boolean} True for a stand-in.
 * @internal
 */
export function isHandedOut(value) {
	return handedOutCheck(value);
}

/**
 * The caller's value behind a view a module is handed of it (#597), or the value itself. Set by the wrapper module.
 * @type {function(*): *}
 * @private
 */
let inboundOriginal = (value) => value;

/** Whether {@link setInboundOriginal} has run. @type {boolean} */
let inboundOriginalSet = false;

/**
 * The arguments of a call as its caller handed them, by the list the call's code receives, or null when not recorded
 * (#1026). Set by the wrapper module.
 * @type {function(*): (ArrayLike<*>|null)}
 * @private
 */
let handedArguments = () => null;

/**
 * Register how a call's arguments as its caller handed them are found (see {@link callerHeldCode}).
 * @param {function(*): (ArrayLike<*>|null)} find - The arguments as handed, or null.
 * @returns {void}
 * @internal
 */
function setHandedArguments(find) {
	handedArguments = find;
}

/**
 * Register how the caller's value behind a module's view of it is found (see {@link handedLeafFunctions}).
 * @param {function(*): *} unwrap - The value behind a view, or the value itself.
 * @returns {void}
 * @internal
 */
function setInboundOriginal(unwrap) {
	// Set once, by the wrapper as it loads: a second set is refused, so code that sets it first makes slothlet's load fail.
	if (inboundOriginalSet) throw ownBindingsRefusal("lib/handlers/frame-placement", import.meta.url);
	inboundOriginalSet = true;
	inboundOriginal = unwrap;
}

/**
 * Whether one of slothlet's own api values holds code that runs outside the call path that runs a module's code as
 * that module (#597): an accessor the node's impl holds that adoption did not put on the node, or a function under a
 * symbol (an iterator a spread runs, whose generator body resumes as whoever iterates). Handed to a call, such a
 * value counts as able to carry its holder's code. Set by the wrapper module alongside {@link isApiValue}.
 * @type {function(*): boolean}
 * @private
 */
let apiValueHarborsCode = () => false;

/**
 * How many levels of objects plain data may nest, the outermost counted, before it is treated as able to carry
 * code (#597): the instance's `permissions.search.depth`, or the default for an instance with no `permissions` config.
 * Read as a plain number on every call.
 * @param {object|null|undefined} slothlet - The instance.
 * @returns {number} The levels.
 * @private
 */
const searchDepth = (slothlet) => slothlet?.config?.permissions?.search?.depth ?? DEFAULT_SEARCH_DEPTH;

/**
 * How many own properties, all values of one call counted together, plain data may have before it is treated
 * as able to carry code (#597): the instance's `permissions.search.properties`, or the default. Bounds what
 * deciding costs for a large argument.
 * @param {object|null|undefined} slothlet - The instance.
 * @returns {number} The properties.
 * @private
 */
const searchProperties = (slothlet) => slothlet?.config?.permissions?.search?.properties ?? DEFAULT_SEARCH_PROPERTIES;

/**
 * Whether a value is plain data, which can run none of the caller's code when a leaf converts, reads or walks
 * it: a primitive, one of slothlet's own api values, or a frozen non-Proxy object whose prototype is
 * `Object.prototype`, `Array.prototype` or `null` and whose own properties are all data properties holding plain
 * data — within the instance's `permissions.search` ({@link searchDepth}, {@link searchProperties}).
 *
 * Frozen, because the decision is taken once, when the call is entered, and has to hold for as long as the call
 * runs: an object that can still be changed can be given a getter, a `toString` or a prototype — or have a
 * function put in it — by its caller while the leaf awaits, or by code the leaf itself calls back into, and the
 * leaf would then run that code with nothing marking the call (#597). A frozen object keeps its prototype and
 * every property as they were checked.
 *
 * Nothing of the caller's runs while deciding: a Proxy is recognised before anything is read from it, and an
 * ordinary object's frozenness, prototype, keys and property descriptors are read without running a getter. An
 * array's length is checked against the budget before its keys are listed, so a large one is not walked. Without a
 * way to recognise a Proxy (outside Node) no object is plain data.
 *
 * @param {*} value - The value.
 * @param {number} depth - Levels of objects still allowed, this one included.
 * @param {{remaining: number}} budget - Properties still allowed for the call.
 * @returns {boolean} True for plain data.
 * @private
 */
function runtime_isPlainData(value, depth, budget) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return true;
	if (WeakSetMethods.has(trustedRootOwn.genuineWrappers, value)) return true;
	if (isApiValue(value)) return !apiValueHarborsCode(value);
	if (typeof value === "function" || depth <= 0 || !isNode || util.types.isProxy(value)) return false;
	try {
		if (!Objects.isFrozen(value)) return false;
		const prototype = Objects.getPrototypeOf(value);
		if (prototype !== Objects.prototype && prototype !== Arrays.prototype && prototype !== null) return false;
		// A frozen array's `length` is an own data property: reading it runs nothing.
		if (prototype === Arrays.prototype && Arrays.isArray(value) && value.length > budget.remaining) return false;
		const keys = Reflect.ownKeys(value);
		budget.remaining -= keys.length;
		if (budget.remaining < 0) return false;
		for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
			if (!descriptor || !Objects.hasOwn(descriptor, "value") || !runtime_isPlainData(descriptor.value, depth - 1, budget)) return false;
		}
		return true;
	} catch {
		// An exotic object that refuses to be read (a module namespace with a binding not yet initialised) is not
		// plain data either.
		return false;
	}
}

/**
 * Whether one value can carry a caller's code into a call.
 * @param {*} raw - A receiver or an argument.
 * @param {{remaining: number}} budget - Properties still allowed for the call (see {@link runtime_isPlainData}).
 * @param {number} depth - Levels of objects allowed (see {@link searchDepth}).
 * @returns {boolean} True for an object or function that is neither slothlet's own nor plain data.
 * @private
 */
const carriesCode = (raw, budget, depth) => {
	// A module's view of a caller's value (an inbound or crossing view) stands for what the caller handed.
	const value = raw !== null && (typeof raw === "object" || typeof raw === "function") ? inboundOriginal(raw) : raw;
	return (
		value !== null &&
		(typeof value === "object" || typeof value === "function") &&
		!WeakSetMethods.has(trustedRootOwn.genuineWrappers, value) &&
		!runtime_isPlainData(value, depth, budget)
	);
};

/**
 * Whether a call is handed anything that can run its caller's code while it executes: a receiver or an
 * argument with a `toString`, a getter, a Proxy trap or a callback of the caller's (#597). Plain data does not
 * count (see {@link runtime_isPlainData}). Only such a call ever reads the stack to find who supplied the code
 * that is running.
 *
 * @param {*} thisArg - The call's receiver.
 * @param {ArrayLike<*>|null|undefined} args - The call's arguments.
 * @param {object|null} [slothlet=null] - The instance the call is made in, whose `permissions.search` bounds the search.
 * @returns {boolean} True when the call is to be checked for supplied code.
 * @internal
 */
export function carriesCallerCode(thisArg, args, slothlet = null) {
	const budget = { remaining: searchProperties(slothlet) };
	const depth = searchDepth(slothlet);
	if (carriesCode(thisArg, budget, depth)) return true;
	// The arguments are the trap's own array, never the caller's object, so reading them runs nothing.
	const count = args?.length ?? 0;
	for (let index = 0; index < count; index++) if (carriesCode(args[index], budget, depth)) return true;
	return false;
}

/**
 * The arguments of a call as its caller handed them, by the list the call's code receives (#1026), or null when none
 * was recorded. Read at call time, so it answers whoever registered the finder (see {@link callerHeldCode}).
 * @param {ArrayLike<*>|null} args - The list the call's code receives.
 * @returns {ArrayLike<*>|null} The arguments as handed, or null.
 * @internal
 */
function handedCallArguments(args) {
	return handedArguments(args);
}

/**
 * The api nodes whose own leaf functions a call is handed as values (#597): a receiver or an argument that is a leaf
 * function slothlet wraps — imported raw from its file instead of read from `self` — or one held in plain data the
 * call is handed, within the instance's `permissions.search` ({@link searchDepth}, {@link searchProperties}). A leaf
 * function nested deeper than that, or past the property budget, is not found. Each is gated for the caller as
 * though it had called it through `self`.
 *
 * Decided from `typeof`, a registry lookup and property descriptors, so nothing of the caller's runs: a Proxy is not
 * looked into, an accessor is not read, and a function hidden behind either (or bound, so it is another function)
 * is not recognised.
 *
 * @param {*} thisArg - The call's receiver.
 * @param {ArrayLike<*>|null|undefined} args - The call's arguments.
 * @param {object|null} [slothlet=null] - The instance whose modules' copies of its leaf files count as well (see
 *   {@link leafOfCopy}), and whose `permissions.search` bounds the search.
 * @param {Array<object>|null} [unresolved=null] - When given, the functions slothlet cannot name that the call is
 *   handed are pushed here, each with the module that handed it out (#1606): the unread getters of that module
 *   decide what the caller may do with it. Decided by the crossings the call is handed, so nothing of the caller's
 *   runs.
 * @returns {Array<object>|null} The wrappers, or null when there are none.
 * @internal
 */
function handedLeafFunctions(thisArg, args, slothlet = null, unresolved = null) {
	let found = null;
	const seenUnresolved = unresolved === null ? null : new Set();
	const budget = { remaining: searchProperties(slothlet) };
	const visit = (value, depth) => {
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return;
		// A module's view of a caller's value holds what the caller handed: that is what is looked into.
		value = inboundOriginal(value);
		if (typeof value === "function") {
			// A module's copy of a leaf's function (see leafOfCopy) is the leaf's function as well.
			const wrapper = trustedRootOwn.implWrapperOf(value, slothlet) ?? (slothlet === null ? null : leafOfCopy(slothlet, value));
			if (wrapper) {
				listPush((found ??= []), wrapper);
				return;
			}
			// A function slothlet cannot name (#1606): the unread getters of the module that handed it out decide what
			// the caller may do with it. The call's gate finds the handing module from what the value crossed out as.
			if (unresolved !== null && !SetMethods.has(seenUnresolved, value)) {
				SetMethods.add(seenUnresolved, value);
				listPush(unresolved, value);
			}
			return;
		}
		if (
			depth <= 0 ||
			budget.remaining <= 0 ||
			WeakSetMethods.has(trustedRootOwn.genuineWrappers, value) ||
			isApiValue(value) ||
			!isNode ||
			util.types.isProxy(value)
		)
			return;
		try {
			const prototype = Objects.getPrototypeOf(value);
			if (prototype !== Objects.prototype && prototype !== Arrays.prototype && prototype !== null) return;
			if (prototype === Arrays.prototype && Arrays.isArray(value) && value.length > budget.remaining) return;
			const keys = Reflect.ownKeys(value);
			budget.remaining -= keys.length;
			if (budget.remaining < 0) return;
			for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
				if (descriptor && Objects.hasOwn(descriptor, "value")) visit(descriptor.value, depth - 1);
			}
		} catch {
			// An exotic object that refuses to be read holds nothing that can be found without running its code.
		}
	};
	const depth = searchDepth(slothlet);
	visit(thisArg, depth);
	const count = args?.length ?? 0;
	for (let index = 0; index < count; index++) visit(args[index], depth);
	return found;
}

/**
 * The code a module's call into another leaf is handed, as its caller handed it (#1026): each argument that can carry
 * code, and the functions and code objects nested in plain data among them, within the instance's `permissions.search`
 * ({@link searchDepth}, {@link searchProperties}). What the callee returns of these is handed back to the caller as the
 * very value it handed in, as in plain JavaScript: the caller already holds it, so nothing is granted.
 *
 * Read from the arguments as the caller handed them, recorded before the class prototype guard and the hand-in turn
 * them into what the callee holds, and as the call starts, before the callee's code runs, so nothing the callee puts
 * into the caller's data counts. A list nothing recorded (made by a hook) gives nothing. A view the caller holds (a
 * Proxy) counts as itself and is not looked into, and an accessor is not read: decided from `typeof` and property
 * descriptors, so nothing of the caller's runs.
 *
 * @param {ArrayLike<*>|null|undefined} args - The arguments the call's code receives.
 * @param {object|null} [slothlet=null] - The instance whose `permissions.search` bounds the search.
 * @returns {WeakSet<object>|null} The values, or null when there are none.
 * @internal
 * @example
 * callerHeldCode([fn, { inner: { cb } }], slothlet); // holds fn and cb, when the caller handed that list
 */
export function callerHeldCode(args, slothlet = null) {
	const asHanded = handedArguments(args);
	if (asHanded === null) return null;
	let found = null;
	const budget = { remaining: searchProperties(slothlet) };
	const visit = (value, depth) => {
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return;
		if (WeakSetMethods.has(trustedRootOwn.genuineWrappers, value) || isApiValue(value)) return;
		if (typeof value === "function" || (isNode && util.types.isProxy(value))) {
			WeakSetMethods.add((found ??= new WeakSet()), value);
			return;
		}
		// Where a Proxy cannot be told from its target (a browser), plain data is not looked into.
		if (depth <= 0 || budget.remaining <= 0 || !isNode) return;
		try {
			const prototype = Objects.getPrototypeOf(value);
			if (prototype !== Objects.prototype && prototype !== Arrays.prototype && prototype !== null) {
				// An object some module's code made (a class instance) is code itself.
				WeakSetMethods.add((found ??= new WeakSet()), value);
				return;
			}
			if (prototype === Arrays.prototype && Arrays.isArray(value) && value.length > budget.remaining) return;
			const keys = Reflect.ownKeys(value);
			budget.remaining -= keys.length;
			if (budget.remaining < 0) return;
			for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
				const descriptor = Reflect.getOwnPropertyDescriptor(value, ofList[ofIndex]);
				if (descriptor && Objects.hasOwn(descriptor, "value")) visit(descriptor.value, depth - 1);
			}
		} catch {
			// An exotic object that refuses to be read holds nothing that can be found without running its code.
		}
	};
	const depth = searchDepth(slothlet);
	const count = asHanded.length ?? 0;
	for (let index = 0; index < count; index++) visit(asHanded[index], depth);
	return found;
}

/**
 * The most calls up a chain looked at for a supplier. Chains are as deep as module calls nest; this bounds
 * the walk for a pathological one.
 * @type {number}
 * @private
 */
const MAX_CHAIN = 64;

/**
 * The calls that handed code down to a call (#726): its parent when the call was handed anything that can carry code,
 * that call's parent when it was too, and so on up, each with the ceiling it already carried. Another module's code
 * running inside the call may be code those calls handed in, however it got there (bound, behind a getter or a Proxy,
 * nested in data, kept from an earlier call), so it runs under all of them: returning a closure to a module lends that
 * module nothing it can pass on. The one exception is a stand-in slothlet handed to the call's own code and has seen
 * handed nowhere else, run by that code (see {@link outerCallerCeiling}).
 * @param {{parent?: object|null, flagged?: boolean}|null|undefined} record - The call.
 * @returns {object|ReadonlyArray<object>|null} The suppliers as a ceiling, or null when the call was handed no code
 *   by a module.
 * @internal
 * @example
 * combineCeilings(leaf, supplierChainCeiling(record));
 */
function supplierChainCeiling(record) {
	const parts = [];
	for (let current = record, depth = 0; current?.flagged && current.parent && depth < MAX_CHAIN; current = current.parent, depth++) {
		if (current.parent.wrapper && WeakSetMethods.has(trustedRootOwn.genuineWrappers, current.parent.wrapper))
			listPush(parts, current.parent.wrapper);
		if (current.parent.ceiling) listPush(parts, current.parent.ceiling);
	}
	return parts.length ? Reflect.apply(combineCeilings, undefined, parts) : null;
}

/**
 * Who supplied the code that is running inside a call that was handed code (#597).
 *
 * A leaf converting, reading or calling a value its caller handed it runs the caller's code — a `toString`,
 * a getter, a Proxy trap, a callback — and that code is the caller's, not the leaf's. The call record is the
 * leaf's: `{ wrapper, parent, flagged }`, `parent` being the record of the call that made it.
 *
 * The first frame below slothlet's own decides, and it fails closed. The code is the leaf's own only when that
 * frame is placed on the leaf and on no other call of the chain. A frame placed on calls further up names the
 * nearest of them. Anything else — evaluated code (it names whatever source it likes), a frame no call can be
 * placed on, instance code none of them accounts for, or no frame at all — is taken to be the code of the call that made the leaf's.
 * A frame of a helper the leaf shares with another call (one both import) is the exception when it sits below the
 * leaf's own code: the leaf called the helper, so the frame is skipped and the walk goes on to the frames further out,
 * where any frame of another module still names that module. Whatever is
 * named runs with the leaf as its ceiling, so the answer can only narrow what the leaf may do, never widen it.
 *
 * A flagged call with a module above it is resolved as above. Any other call is read for another module's code
 * running inside it when it was entered by code no call accounts for (see runtime_unaccountedInside), or, while the
 * permission system's `provenance` is on, for the code doing the access (see runtime_foreignCodeRunning), so a
 * function a module passed by any route — a callback, a shared object, a global, a built-in it replaced — runs as no
 * module inside a call it was not handed to; otherwise it answers without reading the stack.
 *
 * The ceiling is the leaf the code is running inside. With `permissions.caller.ceiling: "chain"` it is cumulative instead: the
 * leaf, every call between it and the supplier (the supplier's code runs inside each of them), and every ceiling
 * those calls and the supplier's own call already carried, so a nested resolution cannot shed one an earlier
 * resolution imposed.
 *
 * @param {{wrapper: object, parent: object|null, flagged: boolean, ceiling?: object|null, unaccountedCaller?: boolean}|null|undefined} record - The running call.
 * @param {Iterable<object>|null} [capture=null] - A capture of the stack taken at this same point, inside slothlet's own
 *   code, by a caller that read it already: read first instead of a capture of its own (see
 *   runtime_foreignCodeRunning).
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|{unaccounted: true}|null} The supplier's wrapper and
 *   the ceiling it runs under when it is a call above the leaf, `{unaccounted: true}` for code no call accounts for,
 *   otherwise null (the leaf's own code is running).
 * @internal
 */
function resolveSupplier(record, capture = null) {
	// Code a file started while it loaded: its module is the caller, and the code doing the access is told by its frames.
	if (record?.topLevel)
		return WeakSetMethods.has(trustedRootOwn.genuineWrappers, record.wrapper) && runtime_guardsForeignCode(record)
			? runtime_topLevelRunning(record)
			: null;
	// Code a module handed out, run through the stand-in recording its definer: the stack names the definer wherever it
	// can, and the record stands only where it cannot (#726).
	if (record?.made && WeakSetMethods.has(trustedRootOwn.genuineWrappers, record.wrapper) && runtime_guardsForeignCode(record)) {
		const told = runtime_madeCodeDefiner(record);
		if (told !== undefined) return told;
	}
	if (!record?.flagged)
		return runtime_guardsForeignCode(record) && WeakSetMethods.has(trustedRootOwn.genuineWrappers, record.wrapper)
			? runtime_foreignCodeRunning(record, capture)
			: null;
	const leaf = record.wrapper;
	if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, leaf)) return null;
	if (!record.parent?.wrapper) {
		if (record.unaccountedCaller) return runtime_unaccountedInside(record);
		return runtime_guardsForeignCode(record) ? runtime_foreignCodeRunning(record, capture) : null;
	}
	const chain = [];
	const seen = setFrom([leaf]);
	// The call that made the leaf's: what an unattributable frame is taken to be.
	let fallback = null;
	const leafDescription = describeCall(leaf);
	// A leaf the host added as an object or a function has no file of its own (#717): it is its own entity, at its path,
	// whatever file its function was written in. No frame is placed on it; inside its call, only code its caller handed
	// in runs as the caller (see runtime_isFilelessLeafCode).
	const fileless = runtime_isHostObjectLeaf(leaf, leafDescription.filePath);
	if (!fileless && leafDescription.filePath)
		listPush(chain, { ...leafDescription, currentWrapper: leaf, family: runtime_builtUnder(leaf), distance: 0, record });
	let current = record.parent;
	for (let depth = 1; current && depth < MAX_CHAIN; depth++, current = current.parent) {
		const wrapper = current.wrapper;
		if (!wrapper || SetMethods.has(seen, wrapper) || !WeakSetMethods.has(trustedRootOwn.genuineWrappers, wrapper)) continue;
		SetMethods.add(seen, wrapper);
		fallback ??= { currentWrapper: wrapper, record: current };
		const description = describeCall(wrapper);
		// A call with no file (an in-memory module) has no frames of its own to be placed on.
		if (!description.filePath) continue;
		listPush(chain, {
			...description,
			currentWrapper: wrapper,
			family: runtime_builtUnder(wrapper),
			distance: chain.length,
			record: current
		});
	}
	// No call of a module's above it (only the host's): read as a call with no parent is, so another module's code
	// running inside it is still told by its frames (#726).
	if (!fallback) {
		if (record.unaccountedCaller) return runtime_unaccountedInside(record);
		return runtime_guardsForeignCode(record) ? runtime_foreignCodeRunning(record, capture) : null;
	}
	// Any other leaf with no file of its own (a node a module made): none of the code running inside it can be told to be
	// its own.
	if (!fileless && (!chain.length || chain[0].currentWrapper !== leaf)) return runtime_supplierAnswer(record, fallback);
	const { place } = createFramePlacer(chain);
	// Under provenance, instance code no call of the chain accounts for is its author's (see runtime_authorAnswer).
	const guards = runtime_guardsForeignCode(record);
	let authored = null;

	// The frames of the leaf's call, innermost first, up to where slothlet entered it (or, for a call that resumed after
	// an await, to the microtask runner or the flows awaiting it): frames past that are its caller's, not code running
	// inside it.
	const collect = (frames) => {
		const range = [];
		for (const frame of framesOf(frames)) {
			listPush(range, frame);
			if ((frame.enter && isFrameworkPath(frame.path) && !frame.evaluated) || frame.async || isRunnerFrame(frame))
				return { range, complete: true };
		}
		return { range, complete: !frames.truncated };
	};

	// Every frame of the call's own counts, not only the innermost: the leaf's function run from a closure its caller
	// handed it (`run(() => useSecret())`) has the caller's frame further out. The code is the leaf's own only when no
	// frame up to the entry is anyone else's.
	const decide = ({ range, complete }) => {
		runtime_learnEntered(range);
		const conflicts = runtime_conflictingScripts(range);
		let leafSeen = false;
		for (let index = 0; index < range.length; index++) {
			const frame = range[index];
			if (isFrameworkPath(frame.path) && !frame.evaluated) continue;
			if (frame.async || isRunnerFrame(frame)) break;
			// Code compiled by someone, under whatever location it chose: it cannot be anyone's own.
			if (frame.evaluated || isForeignScript(frame) || (conflicts == null ? undefined : SetMethods.has(conflicts, frame.key)))
				return fallback;
			const placement = place(frame);
			if (fileless) {
				// Inside a leaf with no file, code that is no module's (the host's, any package's, one a call up the chain
				// imports too) is the leaf's (#717). A file a module loaded is the caller's.
				if (!placement) {
					if (!runtime_isFilelessLeafCode(record, frame)) return fallback;
					leafSeen = true;
					continue;
				}
				// A module's code no call accounts for (an untagged copy of its file) is the caller's, even once the leaf's own
				// code ran inside it: the leaf's frames never stand for another module's (#717).
				if (!placement.matches.length) return fallback;
			}
			if (!placement || !placement.matches.length) {
				// A frame no call accounts for: the code running is unattributable — unless the leaf's own code is
				// already running inside it (a package the leaf called back into the leaf).
				if (leafSeen) continue;
				if (
					guards &&
					placement &&
					(authored = runtime_authorAnswer(
						record,
						frame,
						typeof range === "string" ? StringMethods.slice(range, index + 1) : copyList(range, index + 1)
					))
				)
					return AUTHORED;
				return fallback;
			}
			// Several calls of the chain entered through the frame's own file (a runner that handed code to another of its own
			// exports, which reached it again): the source says which export holds the frame, or its helper's caller, and
			// that call is the one the code runs in (#1646). Code in no export's range keeps every call.
			// A helper file the entry files import (a runner re-exported from outside the api tree) is read the same way: the
			// source of the helper holds each export's function, so the export that holds the frame is the call it runs in.
			const viaHelper = !placement.byFile && !placement.byModule && !placement.unverified && placement.matches.length > 1;
			const matches =
				(placement.byFile || viaHelper) && placement.matches.length > 1
					? runtime_narrowMatches(placement.matches, frame, range, index, viaHelper)
					: placement.matches;
			// Frames cut short before the export that holds the frame cannot say which call it runs in: read a longer capture.
			if (matches.length > 1 && (placement.byFile || viaHelper) && !complete) return undefined;
			// Placed by its plain path alone (a module's folder, a CommonJS file): it is that file's code only when it runs
			// the file's own source (#597).
			if (placement.unverified && !runtime_runsFileSource(frame) && !runtime_runsRunnerTransform(frame)) return fallback;
			// A helper both this call's file and another's import, running below the leaf's own code (its code called the
			// helper, as `attempt(() => ...)` does), is called by the leaf: it is no other call's code, and the frames further
			// out say who made the leaf's call.
			// Skipped, not placed: the leaf called this helper, so the frames further out decide.
			if (leafSeen && viaHelper && ArrayMethods.some(matches, (match) => match.currentWrapper === leaf)) continue;
			if (matches.length === 1 && matches[0].currentWrapper === leaf) {
				// Code of the leaf's file written inside another export (a closure a sibling leaf made), with no frame of the
				// leaf's own code between: it may be what the caller handed in, so it runs as its definer under the leaf and
				// the calls that handed code down (#726).
				if (
					guards &&
					placement.byFile &&
					!leafSeen &&
					(authored = runtime_siblingAuthor(
						record,
						frame,
						typeof range === "string" ? StringMethods.slice(range, index + 1) : copyList(range, index + 1)
					))
				)
					return AUTHORED;
				leafSeen = true;
				continue;
			}
			let nearest = null;
			for (let ofIndex = 0, ofList = matches; ofIndex < ofList.length; ofIndex++) {
				const match = ofList[ofIndex];
				if (match.currentWrapper !== leaf && (!nearest || match.distance < nearest.distance)) nearest = match;
			}
			return nearest ?? fallback;
		}
		if (leafSeen) return complete ? leaf : undefined;
		return complete ? fallback : undefined;
	};

	// The frames that decide sit near the top of the stack, so the capture starts small and is widened only when it was
	// cut short before reaching the leaf's entry.
	let answer = decide(collect(runtime_captureFrames(16)));
	if (answer === undefined) {
		const deeper = collect(runtime_captureFrames(80));
		answer = decide(deeper);
		// Still cut short: the leaf's own frames, as far as they were read, decide.
		if (answer === undefined) answer = ArrayMethods.some(deeper.range, (frame) => !isFrameworkPath(frame.path)) ? leaf : fallback;
	}
	if (answer === AUTHORED) return authored;
	return answer === leaf ? null : runtime_supplierAnswer(record, answer);
}

/**
 * The leaves whose code is on the synchronous stack further out than a frame (#726): each frame of a file an
 * instance's leaves were built from, read as its definer (the nearest leaf frame of its file, or the file's module).
 * They are the callers of the code at that frame when no call slothlet entered says who is: all of them have to be
 * allowed. The walk ends where the synchronous stack does (the microtask runner, a timer, an awaiting flow) or at a
 * call slothlet entered. Frames that name no leaf's file (the host's, a package's, Node's, evaluated code) add none.
 * @param {Iterable<object>} frames - The capture, innermost first.
 * @param {number} index - The index of the frame the callers are further out than.
 * @param {object|null} [slothlet=null] - Read only this instance's leaves; every running instance's when null.
 * @param {boolean} [throughOwnEntry=false] - Pass over the entry slothlet made for the running flow itself, when it
 *   is the first thing further out: a flow the live runtime re-entered (what a file made at load, run from inside
 *   some call) has that entry between its code and the code that ran it, where the async runtime has none.
 * @returns {Array<object>} The callers' wrappers, none when there are none.
 * @private
 */
function runtime_outerCallers(frames, index, slothlet = null, throughOwnEntry = false) {
	const callers = new Set();
	let position = -1;
	// Whether anything but slothlet's own frames has been passed since the frame the walk started after.
	let passedCode = false;
	// The frames of one file that narrowing the frame before walked out over: each of them narrows to the leaf that walk stopped
	// at (its own walk is the rest of that one), so it adds no caller. The count is of those frames only: the frame the walk
	// stopped at is the last of them, and the frame after it is narrowed as any other.
	let skip = 0;
	for (const frame of framesOf(frames)) {
		position++;
		if (position <= index) continue;
		if (skip > 0 && !isFrameworkPath(frame.path)) {
			skip--;
			continue;
		}
		skip = 0;
		if (isFrameworkPath(frame.path) && !frame.evaluated) {
			if (frame.enter) {
				if (!throughOwnEntry || passedCode) break;
				throughOwnEntry = false;
			}
			continue;
		}
		passedCode = true;
		if (frame.async || isRunnerFrame(frame)) break;
		if (frame.evaluated || StringMethods.startsWith(frame.path, "node:") || isForeignScript(frame)) continue;
		// A leaf's file an api file loaded itself is no leaf's (see runtime_leavesAt).
		const leaves = slothlet
			? runtime_leavesAt(slothlet, frame)
			: runtime_leafFileCopyOf(frame)
				? []
				: runtime_leavesAtFrame(frame, null, false);
		if (!leaves?.length) continue;
		const report = { passed: 0 };
		const narrowed = runtime_narrowToLeaf(leaves, frame, runtime_framesAfter(frames, position), report);
		skip = report.passed;
		for (let ofIndex = 0, ofList = narrowed; ofIndex < ofList.length; ofIndex++) {
			const caller = ofList[ofIndex];
			SetMethods.add(callers, caller);
		}
	}
	return setToArray(callers);
}

/**
 * Whether a frame runs in an async function, told from the file's source: the function the frame runs in starts where
 * the frame's enclosing position names, and an `async` function's source begins with the keyword there. V8 marks no
 * frame of a resumed async function async, and a continuation past an `await` runs with none of Node's below it on the
 * stack, so the source is what says the frame is one (#762). A frame with no enclosing position is file-level code,
 * which is no async function's. One whose file is none of its leaves', or whose enclosing position reads no source —
 * the file is none the frame's, or the position is past its end — cannot be told, and is held to the load's module
 * beside its own rather than dropped from it: the access keeps what it was held to before (#762). The check can only
 * over-refuse: a method literally named `async` matches at its own `async() {` start, and a file whose source begins
 * with `async` and a separator matches its file-level frames there, so such code keeps the load's module beside its
 * own — never less. A decorator before the keyword would be read past, and the check would miss the async function (a
 * decorator token does not parse on stock Node today; whoever lands decorators then: the position may name the
 * decorator, and the text at it begins with `@`).
 * @param {object} frame - The frame.
 * @param {Array<object>} leaves - The leaves built from the frame's file.
 * @returns {boolean} Whether it is.
 * @private
 */
function runtime_frameIsAsync(frame, leaves) {
	// No enclosing position: file-level code, which is never the continuation an async function resumed.
	if (!frame.enclosingLine || !frame.enclosingColumn) return false;
	const filePath = ArrayMethods.find(
		leaves,
		(leaf) => leaf.____slothletInternal.filePath && toComparablePath(leaf.____slothletInternal.filePath) === frame.path
	)?.____slothletInternal.filePath;
	// The file the frame runs in is none of its leaves': no source can be read for it, and what ran is held to the
	// load's module beside its own, as the walk held it before (#762).
	if (filePath === undefined) return true;
	return runtime_frameIsAsyncFile(frame, filePath);
}

/**
 * Whether a frame runs in an async function of the file named, told from that file's source (#1175): the load walk
 * asks it of a helper file's frame, which no leaf's file stands for, and of a loading api file's, whose leaves do
 * not exist yet. The same source rule {@link runtime_frameIsAsync} reads at the leaves' file, read at the file given.
 * @param {object} frame - The frame.
 * @param {string} filePath - The file the frame runs in.
 * @returns {boolean} Whether it is.
 * @private
 */
function runtime_frameIsAsyncFile(frame, filePath) {
	const source = runtime_sourceOf(filePath, frame);
	if (!source) return true;
	const start = lineStart(source, frame.enclosingLine);
	// The position is past the source's last line: nothing can be read there, and the frame is held.
	if (start === undefined) return true;
	const offset = start + frame.enclosingColumn - 1;
	// The position is past the source's end: held, as above.
	if (offset < 0 || offset >= sourceLength(source)) return true;
	return asyncAt(source, offset);
}

/**
 * The frames of a capture further out than one that are code of the instance's api files, innermost first, each with
 * its position and the leaves built from its file: the job's chain, as the callers' walk reads it. Node's own frames, a
 * package's and the host's act for whoever called them, as inside a call; the walk ends where the synchronous stack
 * does, at a call slothlet entered, or at an awaiting flow.
 * @param {Iterable<object>} frames - The capture, innermost first.
 * @param {number} index - The index of the frame the walk starts after.
 * @param {object} slothlet - Read only this instance's leaves.
 * @returns {Array<{frame: object, position: number, leaves: Array<object>}>} The frames.
 * @private
 */
function runtime_topLevelChain(frames, index, slothlet) {
	const chain = [];
	let position = index;
	// Whether anything but slothlet's own frames has been passed since the frame the walk started after.
	let passedCode = false;
	// The entry slothlet made for the running flow itself is passed over once, as the callers' walk does.
	let throughOwnEntry = true;
	for (const frame of framesOf(runtime_framesAfter(frames, index))) {
		position++;
		if (isFrameworkPath(frame.path) && !frame.evaluated) {
			if (frame.enter) {
				if (!throughOwnEntry || passedCode) break;
				throughOwnEntry = false;
			}
			continue;
		}
		passedCode = true;
		if (frame.async || isRunnerFrame(frame)) break;
		if (frame.evaluated || StringMethods.startsWith(frame.path, "node:") || isForeignScript(frame)) continue;
		const leaves = runtime_leavesAt(slothlet, frame);
		if (!leaves.length) continue;
		listPush(chain, { frame, position, leaves });
	}
	return chain;
}

/**
 * Whether the job a load flow is asked about runs in an async function: the access's own frame when one is given, and
 * every api file's frame further out. A timer's callback can be an async function, and what it runs past its first
 * `await` is the continuation the engine began, with nothing on the stack to say so (see
 * {@link runtime_frameIsAsync}), so the functions themselves are told from their source (#762).
 * @param {Iterable<object>} frames - The capture, innermost first.
 * @param {number} index - The index of the frame the walk starts after.
 * @param {object} slothlet - Read only this instance's leaves.
 * @param {object|null} [own=null] - The frame the access runs in, when its own function counts too.
 * @param {Array<object>|null} [ownLeaves=null] - The leaves built from that frame's file, when they were read already.
 * @returns {boolean} True when one does.
 * @private
 */
function runtime_topLevelAsync(frames, index, slothlet, own = null, ownLeaves = null) {
	const links = runtime_topLevelChain(frames, index, slothlet);
	if (own !== null) listSplice(links, 0, 0, { frame: own, position: index, leaves: ownLeaves ?? runtime_leavesAt(slothlet, own) });
	for (let ofIndex = 0, ofList = links; ofIndex < ofList.length; ofIndex++)
		if (runtime_frameIsAsync(ofList[ofIndex].frame, ofList[ofIndex].leaves)) return true;
	return false;
}

/**
 * The api file whose own job ran the code a load flow is asked about, from the frames: the nearest frame further out
 * than the access that is file-level code of an api file of the instance — the timer, queue or continuation that file's
 * own top level started (#762). A leaf's frame is code that called the access, not the job's, so the walk reads past
 * it; Node's own frames, a package's and the host's act for whoever called them, as inside a call. The walk ends where
 * the synchronous stack does, at a call slothlet entered, at an awaiting flow, or at a frame that runs in an async
 * function, which is a continuation the engine began past an `await`, not the job's own beginning. Null when the frames
 * name none: the job is the flow's own, or nothing of anyone's on the stack says whose it is.
 * @param {Iterable<object>} frames - The capture, innermost first.
 * @param {number} index - The index of the frame the walk starts after.
 * @param {object} slothlet - Read only this instance's leaves.
 * @returns {object|null} The module, or null.
 * @private
 */
function runtime_topLevelRunner(frames, index, slothlet) {
	const links = runtime_topLevelChain(frames, index, slothlet);
	for (let ofIndex = 0, ofList = links; ofIndex < ofList.length; ofIndex++) {
		const { frame, position, leaves } = ofList[ofIndex];
		// A frame that runs in an async function is a continuation the engine began past an `await` (#762): the job it
		// runs is not the code further out's own, and the walk stops there, as it does at a marked async frame.
		if (runtime_frameIsAsync(frame, leaves)) return null;
		const definer = runtime_narrowToLeaf(leaves, frame, runtime_framesAfter(frames, position));
		// A file-level frame narrows to its file's module: the job's. A leaf's frame narrows to the leaf that called.
		const fileModule = runtime_fileModuleOf(leaves);
		if (definer.length === 1 && fileModule.length === 1 && definer[0] === fileModule[0]) return definer[0];
	}
	return null;
}

/**
 * Who is doing an access made from something a file started while it loaded (a timer, a listener, a queue): the file's
 * module is the caller, and the code nearest the access that is not slothlet's, Node's, a package's or the host's own
 * decides whose code it is: a package's code and the host's act for the code that called them, as inside a call, and
 * past 1024 frames of such code only the load's own file settles the access, anything else refused. Code outside
 * every export of the module's file and a
 * helper file it imports run as the module, and so do a package's and the host's when nothing else called them. Code
 * written inside an export (of this file or another module's) runs as that leaf, its definer, under the
 * module: both have to be allowed, so a closure another module made, or one of the file's own leaves, gains nothing
 * from being run by the module's timer, and lends the module nothing. The own top-level code of another api file of
 * the instance runs as that file's module alone: the file waited on a module with a top-level `await` this load
 * started, and was evaluated in this flow when the module was ready, but its code is its own (#762). Code that cannot
 * be placed is refused.
 * @param {{wrapper: object, ceiling?: object|null, file?: string, moduleID?: string|null}} record - The load's record.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|{unaccounted: true}|null} The definer and its
 *   ceiling, unaccounted code, or null when the module's own code is running.
 * @private
 */
function runtime_topLevelRunning(record) {
	const module = record.wrapper;
	const slothlet = module.____slothlet;
	const description = describeCall(module);
	// A lazy tree's module node has no file of its own: the load knows the file.
	const filePath = description.filePath ?? record.file ?? null;
	const entry = {
		...description,
		filePath,
		comparablePath: toComparablePath(filePath),
		realComparablePath: runtime_realComparablePath(filePath),
		locations: runtime_importedLocations(module, filePath),
		moduleID: description.moduleID ?? record.moduleID ?? null,
		currentWrapper: module,
		family: slothlet.instanceID,
		distance: 0,
		record
	};
	const { place } = createFramePlacer([entry]);
	// The nodes built from the module's file, read when a package's frame is met.
	let ownLeaves = null;
	// A helper file's own code running in the flow with no code of a leaf's file calling it (what the helper started when
	// it loaded): the module's, and, where other api files import the helper too, theirs as well. The helper is loaded
	// once, inside whichever load imported it first, so the flow carries that load's module alone; every module importing
	// the helper has to be allowed.
	const helperFlow = (helper) => {
		const others = filterList(runtime_helperModules(helper), (other) => other !== module);
		return others.length
			? { wrapper: module, ceiling: Reflect.apply(combineCeilings, undefined, concatLists([record.ceiling ?? null], others)) }
			: null;
	};
	// Whether the walk passed a frame that is neither slothlet's own nor Node's own verified script: the window did
	// not hold only slothlet's and Node's own frames. The far walk's reading is what the tail asks for.
	let sawPlain = false;
	const decide = (frames) => {
		let index = -1;
		// Whether the entry slothlet made for this flow itself was passed with no code of anyone's before it: the flow
		// was re-entered (the live runtime's pin) by code further out, which is then what is asked about.
		let passedOwnEntry = false;
		let passedCode = false;
		// The helper file the module imports that the innermost code runs in, while the walk looks for the code that
		// called it.
		let helper = null;
		sawPlain = false;
		for (const frame of framesOf(frames)) {
			index++;
			if (isFrameworkPath(frame.path) && !frame.evaluated) {
				if (frame.enter) {
					// The load-pinned job's own flow entry (#1175): a listener a load's helper registered runs in the
					// flow the pin made, so the first entry outward of its code is that flow's own, passed over once
					// even with the job's code below it — its caller is whoever fired it, read further out, as the
					// async runtime's store reads it.
					if (passedOwnEntry || (passedCode && !record?.loading)) return helper ? helperFlow(helper) : null;
					passedOwnEntry = true;
				}
				continue;
			}
			passedCode = true;
			if (frame.async || isRunnerFrame(frame)) return helper ? helperFlow(helper) : null;
			if (frame.evaluated || isForeignScript(frame)) return UNACCOUNTED_SUPPLIER;
			// Node's own code acts for whoever called it: the next frame out decides.
			if (StringMethods.startsWith(frame.path, "node:")) {
				if (runtime_isNodeScript(frame)) continue;
				return UNACCOUNTED_SUPPLIER;
			}
			sawPlain = true;
			const leaves = runtime_leavesAt(slothlet, frame);
			if (leaves.length) {
				if (!runtime_runsFileSource(frame) && !runtime_runsRunnerTransform(frame)) return UNACCOUNTED_SUPPLIER;
				// The helper's code was called by this file's: it runs for it only when the file imports the helper.
				if (helper && !runtime_importsHelper(helper, leaves)) return UNACCOUNTED_SUPPLIER;
				// The helper's code the access runs in was called by a leaf's code — its frame is below, "A helper
				// file's code" — and runs as that leaf's module, as the async runtime's store reads it (#1175). That sets
				// who the code runs AS; the callers further out still apply, as for any other call.
				let leafCalled = null;
				if (helper !== null && record?.loading) {
					const leafModule = runtime_fileModuleOf(leaves);
					if (leafModule.length === 1) leafCalled = leafModule[0];
				}
				const definers = runtime_narrowToLeaf(leaves, frame, runtime_framesAfter(frames, index));
				// Every leaf whose code is further out on the stack is a caller too: the code ran through them. So is every
				// module importing a helper whose own flow the code runs in.
				const callers = filterList(
					concatLists(runtime_outerCallers(frames, index, slothlet, true), runtime_outerHelperModules(frames, index, slothlet)),
					(caller) => caller !== module && caller !== definers[0] && caller !== leafCalled
				);
				if (definers.length === 1 && definers[0] === module && !callers.length) return null;
				// Another api file's own top-level code, placed on no leaf of its file: the file's module alone (#762). A file
				// that waits on a module with a top-level `await` is evaluated when the module is ready, in the flow of the
				// file that started loading it, so its top level can run in this flow with this module's store under it; the
				// code is still its own, and runs as its module as it does in its own load. The live runtime pins what such a
				// file starts to its own load, so holding this module too would refuse more than the live runtime does.
				if (definers.length === 1 && definers[0] !== module) {
					const fileModule = runtime_fileModuleOf(leaves);
					if (fileModule.length === 1 && definers[0] === fileModule[0] && !runtime_topLevelAsync(frames, index, slothlet, frame, leaves))
						return {
							wrapper: definers[0],
							ceiling: Reflect.apply(combineCeilings, undefined, concatLists([record.ceiling ?? null], callers))
						};
				}
				// The flow's module is the code's runner only when the frames name no other api file's top level as the job's:
				// a timer another api file started while it waited on a top-level-await module this load began runs what the
				// file put on it as that file's, and a file-level frame of its own on the stack says so (#762). A snapshot or
				// an async resource the flow's own load made carries the flow's store past leaf frames with none of the
				// flow's own on the stack, and there the flow's module is the runner, as the store says.
				const held = (() => {
					const runner = runtime_topLevelRunner(frames, index, slothlet);
					return runner === null || runner === module;
				})();
				return {
					wrapper: leafCalled ?? definers[0],
					ceiling: Reflect.apply(
						combineCeilings,
						undefined,
						concatLists([held ? module : null, record.ceiling ?? null], copyList(definers, 1), callers)
					)
				};
			}
			if (helper) {
				// Further out than the helper's code is the helper's own again, or code of no leaf's file (the host's, a
				// package's): no leaf's code called the helper.
				if (runtime_helperOwner(frame, slothlet)) continue;
				return helperFlow(helper);
			}
			const placement = filePath ? place(frame) : null;
			if (placement?.matches.length) {
				// A file the module imports that no leaf was built from: a helper, whose code runs for whoever called it.
				helper = runtime_helperOwner(frame, slothlet);
				if (helper) continue;
				return null;
			}
			// A package's code, or the host's, acts for the code that called it, as inside a call: the next frame out decides
			// (see runtime_foreignCodeRunning). A browser cannot tell such a frame from any other, and reads past it too.
			if (!placement) {
				// A package the file loads is the module's own, whichever of the file's nodes stands for the load (a lazy tree's
				// module node is the folder's, the file's leaves are the file's).
				ownLeaves ??= runtime_loadedFileLeaves(slothlet, record.file ?? filePath, entry.moduleID);
				const answer = isNode ? runtime_packageAnswer(record, frame, false, ownLeaves) : null;
				if (answer === null) continue;
				return answer;
			}
			// Code of the instance the module does not import. A helper file's own code is the code of the api files that
			// import it, under this flow's module too: a helper waiting on a module with a top-level await is evaluated when
			// that module is ready, in the flow of the file that started loading it, so the flow a helper's timer carries is
			// not always its importer's. (Slothlet's own runtime, which awaits too, is loaded before any api file.)
			return runtime_helperAnswer(record, frame) ?? UNACCOUNTED_SUPPLIER;
		}
		if (frames.truncated) return undefined;
		return helper ? helperFlow(helper) : null;
	};
	const answer = decide(runtime_captureFrames(48));
	if (answer !== undefined) return answer;
	// Cut off with the stack going on: read further out. Node's own code recursing between the file's frame and the
	// access (a deep comparison, say) can outgrow that window too, and when the far window holds only slothlet's and
	// Node's own frames the file's frame is found only on the whole stack, which is read then. When the far window held
	// code of someone's or of no one's (a package recursing past it, say), its own reading stands: nothing says whose
	// access it is, and the flow is the module's, so it is refused as the module's flow, not left for a node the module
	// read to settle as code no call accounts for.
	const far = decide(runtime_captureFrames(FAR_FRAMES));
	if (far !== undefined) return far;
	if (sawPlain) return REFUSED_SUPPLIER;
	const past = runtime_ownFramePast((frame) => filePath !== null && place(frame)?.matches.length > 0);
	const whole = past && decide(past);
	// The load's own file: a frame of it, which alone `place` matches — the file's own and its imported locations.
	// Code of another module's running inside the flow (a closure of its own planted on a global, run by the load's
	// timer) is met first and refuses, as the window's own reading would (#2051, #597). A helper's location matches
	// the same predicate, and the whole-stack decide then answers the helper's flow of every importer (helperFlow);
	// past the window the answer is kept to the load's file alone, since the load's flow is what is being asked about
	// and a helper's flow is wider than it.
	const own = past && (whole === null || (whole && !whole.unaccounted && describeCall(whole.wrapper).filePath === filePath));
	return own ? whole : REFUSED_SUPPLIER;
}

/**
 * The nodes built from the file a load is for (see {@link runtime_topLevelRunning}).
 * @param {object} slothlet - The instance.
 * @param {string|null} filePath - The file.
 * @param {string|null} moduleID - The mount it is loaded for.
 * @returns {Array<object>} The nodes, none without a file.
 * @private
 */
function runtime_loadedFileLeaves(slothlet, filePath, moduleID) {
	if (!filePath) return [];
	const leaves = runtime_leavesAtFile(slothlet, toComparablePath(filePath), null, moduleID || null);
	const real = runtime_realComparablePath(filePath);
	return real && real !== toComparablePath(filePath)
		? concatLists(leaves, runtime_leavesAtFile(slothlet, real, null, moduleID || null))
		: leaves;
}

/**
 * The modules importing the helper files whose own code is on the synchronous stack further out than a frame (#726):
 * code run from what a helper file started when it loaded (its queue, its timer) runs in a flow every module importing
 * the helper shares, so all of them are its callers. The walk ends where the synchronous stack does, or at a call
 * slothlet entered.
 * @param {Iterable<object>} frames - The capture, innermost first.
 * @param {number} index - The index of the frame the helpers are further out than.
 * @param {object} slothlet - The instance.
 * @returns {Array<object>} The modules' wrappers, none when no helper's code is further out.
 * @private
 */
function runtime_outerHelperModules(frames, index, slothlet) {
	const modules = new Set();
	const seen = new Set();
	let position = -1;
	let passedOwnEntry = false;
	let passedCode = false;
	for (const frame of framesOf(frames)) {
		position++;
		if (position <= index) continue;
		if (isFrameworkPath(frame.path) && !frame.evaluated) {
			if (frame.enter) {
				if (passedOwnEntry || passedCode) break;
				passedOwnEntry = true;
			}
			continue;
		}
		passedCode = true;
		if (frame.async || isRunnerFrame(frame)) break;
		if (frame.evaluated || StringMethods.startsWith(frame.path, "node:") || isForeignScript(frame) || SetMethods.has(seen, frame.path))
			continue;
		SetMethods.add(seen, frame.path);
		const helper = runtime_helperOwner(frame, slothlet);
		if (helper)
			for (let ofIndex = 0, ofList = runtime_helperModules(helper); ofIndex < ofList.length; ofIndex++) {
				const module = ofList[ofIndex];
				SetMethods.add(modules, module);
			}
	}
	return setToArray(modules);
}

/**
 * The definer of code a stand-in runs (#726), read from the stack: the innermost frame below slothlet's own, placed on
 * the leaf of its instance whose source range holds it, or on the file's module for code outside every export. That is
 * the definer wherever the frame names a file of the stand-in's instance; it runs under the stand-in's ceiling (whoever
 * runs it), never under the leaf the stand-in recorded, which is no caller of it. Where the frame names no such file
 * (evaluated code, a package's or the host's own, a frame past the stand-in's entry), the stack cannot tell, and the
 * stand-in's record is read as before.
 * @param {{wrapper: object, ceiling?: object|null}} record - The stand-in's call.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>|null}|null|undefined} The definer the stack names,
 *   null when it is the recorded one, or undefined when the stack cannot tell.
 * @private
 */
function runtime_madeCodeDefiner(record) {
	const recorded = record.wrapper;
	const frames = runtime_captureFrames(24);
	let index = -1;
	// Slothlet's own frames are passed over by their path, the script they run in, and what they enter, so they are read no further.
	for (const frame of framesOf(!Arrays.isArray(frames) && typeof frames.lean === "function" ? frames.lean() : frames)) {
		index++;
		if (isFrameworkPath(frame.path) && !frame.evaluated) {
			if (frame.enter) return undefined;
			continue;
		}
		if (frame.async || isRunnerFrame(frame) || frame.evaluated || isForeignScript(frame)) return undefined;
		// Node's own code reads values for whoever called it: the next frame out decides.
		if (StringMethods.startsWith(frame.path, "node:") && runtime_isNodeScript(frame)) continue;
		if (!runtime_runsFileSource(frame) && !runtime_runsRunnerTransform(frame)) return undefined;
		const leaves = runtime_leavesAt(recorded.____slothlet, frame);
		if (!leaves.length) return undefined;
		const definers = runtime_narrowToLeaf(leaves, frame, runtime_framesAfter(frames, index));
		if (ArrayMethods.includes(definers, recorded)) return null;
		return {
			wrapper: definers[0],
			ceiling: Reflect.apply(combineCeilings, undefined, concatLists([record.ceiling ?? null], copyList(definers, 1)))
		};
	}
	return undefined;
}

/**
 * The answer for code of a leaf's own file running inside its call that another export of the file wrote (#726): a
 * closure a sibling leaf returned, handed back in by the caller. Its definer is that sibling, under the leaf and the
 * calls that handed code down. Null when the code is the leaf's own: written inside its export, or outside every
 * export with the leaf's code (or none of the file's leaves) calling it.
 * @param {{wrapper: object, ceiling?: object|ReadonlyArray<object>|null}} record - The leaf's call.
 * @param {object} frame - The frame.
 * @param {Array<object>} outer - The frames further out, innermost first.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|null} The answer.
 * @private
 */
function runtime_siblingAuthor(record, frame, outer) {
	const leaf = record.wrapper;
	const leaves = runtime_leavesAt(leaf.____slothlet, frame);
	if (leaves.length < 2 || !ArrayMethods.includes(leaves, leaf)) return null;
	const source = runtime_sourceOf(leaf.____slothletInternal.filePath, frame);
	if (!source) return null;
	// The nearest frame of the file inside an export names the code's leaf; the leaf's own module node holds none.
	let holder = runtime_leafHolding(leaves, source, frame);
	for (let ofIndex = 0, ofList = holder ? [] : outer; ofIndex < ofList.length; ofIndex++) {
		const further = ofList[ofIndex];
		if (!runtime_sameFileFrame(further, frame)) break;
		if ((holder = runtime_leafHolding(leaves, source, further))) break;
	}
	if (!holder || holder === leaf) return null;
	// A leaf nested in the entered one (a member of a callable node) is the entered leaf's own code.
	const own = String(leaf.____slothletInternal.apiPath ?? "");
	if (StringMethods.startsWith(String(holder.____slothletInternal.apiPath ?? ""), own + ".")) return null;
	return { wrapper: holder, ceiling: combineCeilings(leaf, record.ceiling, supplierChainCeiling(record)) };
}

/**
 * Whether a leaf is one the host added as an object or a function (`api.slothlet.api.add(path, { fn() {…} })`), which
 * has no file of its own (#717): it was built under the `synthetic:` sentinel, and host code made the `api.add` that
 * mounted it. A leaf a module's own `api.add` mounted the same way, and a node a module assigned (no file at all), are
 * not.
 * @param {object} leaf - The leaf's wrapper.
 * @param {string|null|undefined} filePath - Its recorded file.
 * @returns {boolean} True when the host added it as an object.
 * @private
 */
function runtime_isHostObjectLeaf(leaf, filePath) {
	if (typeof filePath !== "string" || !StringMethods.startsWith(filePath, "synthetic:")) return false;
	const internal = leaf.____slothletInternal;
	const { ownership, apiManager } = leaf.____slothlet.handlers;
	// A synthetic leaf always carries the moduleID of the add that built it, and its instance its handlers; the guard
	// covers a partial wrapper handed in by a direct caller.
	/* v8 ignore if */
	if (!internal?.moduleID || !ownership || !apiManager) return false;
	// The deepest of its module's mounts that holds it, and the mounter recorded for it: null for host code, the module's
	// id for a module's own add.
	const segments = splitText(internal.apiPath, ".");
	const holds = (endpoint) => ArrayMethods.every(filterList(splitText(endpoint, "."), Boolean), (part, index) => segments[index] === part);
	const mount = ArrayMethods.sort(filterList(ownership.getModuleMounts(internal.moduleID), holds), (a, b) => b.length - a.length)[0];
	return mount !== undefined && MapMethods.get(apiManager.mountedBy, apiManager.mountKey(internal.moduleID, mount)) === null;
}

/**
 * Whether a frame no call can be placed on (the host's code, a package's), running inside a call of a leaf with no file,
 * is the leaf's own code (#717). The leaf is its own entity, so such code runs as the leaf: the host's helpers, and any
 * package's code, including a package a call up the chain imports too, or one its caller passed a function of in. A
 * frame is never placed on a leaf other than the one entered. A file no instance tags that a module's code loaded,
 * directly or through other such files (one reached through a package scope's `"imports"`, one a package's `import()`
 * loaded; see {@link runtime_packageImportingLeaves}), is that module's code, not the leaf's; a package's file is not
 * walked, so a package a module imports stays the leaf's code. Code that does not run its file's own
 * source (compiled under a name no file holds, or one holding another source), and a package whose loader is not known
 * (see {@link runtime_isUnownedPackage}), are no one's.
 * @param {{wrapper: object, parent: object|null}} record - The leaf's call.
 * @param {{path: string, line: string, hash: string|null, key: string|null}} frame - The frame.
 * @returns {boolean} True when it is the leaf's code, false when it is a module's or no one's.
 * @private
 */
function runtime_isFilelessLeafCode(record, frame) {
	const leaf = record.wrapper;
	if (runtime_isUnownedPackage(leaf, frame, true)) return false;
	if (
		!StringMethods.includes(frame.path, "/node_modules/") &&
		SetMethods.size(runtime_packageImportingLeaves(leaf.____slothlet, frame.path))
	)
		return false;
	return runtime_runsFileSource(frame) || runtime_runsOwnerTransform(leaf.____slothlet, frame) || runtime_runsHostLoadedTransform(frame);
}

/**
 * Whether a package file no module is recorded to have loaded has no known owner, and so is refused as anyone's code
 * (#597, #714): one with no loader recorded at all, outside the package that created the instance. Inside a leaf with
 * no file it is the host's (#717) — slothlet's loader records every import a module makes — except inside a vitest
 * worker, whose module runner can load a module's packages itself, so that a module's own package cannot be told from
 * the host's there.
 * @param {object} leaf - The wrapper of the leaf whose call it runs in.
 * @param {{path: string}} frame - The package code's frame.
 * @param {boolean} fileless - Whether the leaf is one the host added as an object (see {@link runtime_isHostObjectLeaf}).
 * @returns {boolean} True when it has no known owner.
 * @private
 */
function runtime_isUnownedPackage(leaf, frame, fileless) {
	if (!StringMethods.includes(frame.path, "/node_modules/") || isInstanceOwnerFile(leaf.____slothlet, frame.path)) return false;
	return fileless ? Boolean(RUNNER_MODULES) : !runtime_fileImporters(frame.path).length;
}

/**
 * The most package files walked up from one, looking for the modules that import it.
 * @type {number}
 * @private
 */
const PACKAGE_WALK = 256;

/**
 * The files that import a file no instance tags (#714): those slothlet's resolve hook recorded under Node, and, where
 * vitest's runner evaluated the file, the modules its record of the file names as importers. Under vitest the modules
 * of an instance and their helpers can be loaded by vitest's runner rather than Node's loader (slothlet in
 * `server.deps.inline`), so Node's hook sees none of those imports.
 * @param {string} path - The file, in comparable form.
 * @returns {Array<string>} The importers' URLs or module ids.
 * @private
 */
function runtime_fileImporters(path) {
	const importers = packageImporters(path);
	// Plus the importers vitest's runner recorded before slothlet loaded (see RUNNER_SNAPSHOT): a record added later is
	// not read (#714).
	// And those the vite plugin recorded as it resolved the imports (#714).
	return concatLists(importers, MapMethods.get(RUNNER_SNAPSHOT.importers, path) ?? [], VITE_LOADED_REGISTRY?.importersOf(path) ?? []);
}

/**
 * The instance copies vitest's runner records as importing a file no instance tags, directly or through other untagged
 * files (#714): each with its instance, its mount and its location.
 * @param {string} path - The file, in comparable form.
 * @returns {Array<{family: string, mount: string|null, location: string}>} The copies.
 * @private
 */
function runtime_runnerTaggedImporters(path) {
	// Only the records that existed before slothlet loaded are walked (see RUNNER_SNAPSHOT) (#714).
	if (!RUNNER_MODULES) return [];
	const found = [];
	const seen = setFrom([path]);
	const queue = [path];
	while (queue.length && SetMethods.size(seen) <= PACKAGE_WALK) {
		for (
			let ofIndex = 0, ofList = MapMethods.get(RUNNER_SNAPSHOT.importers, ArrayMethods.shift(queue)) ?? [];
			ofIndex < ofList.length;
			ofIndex++
		) {
			const id = ofList[ofIndex];
			if (typeof id !== "string") continue;
			const location = toComparablePath(id);
			const query = splitText(id, "?")[1] ?? "";
			const family = queryParam(query, "slothlet_instance");
			if (family) listPush(found, { family, mount: fromQueryTag(queryParam(query, "module")), location });
			else if (!SetMethods.has(seen, location)) {
				SetMethods.add(seen, location);
				listPush(queue, location);
			}
		}
	}
	return found;
}

/**
 * The leaves of an instance whose code loaded a file no instance tags, directly or through other such files and the
 * module's own helper files, as the resolve hook recorded it (#597).
 * @param {object} slothlet - The instance.
 * @param {string} path - The package file, in comparable form.
 * @returns {Set<object>} The leaves.
 * @private
 */
function runtime_packageImportingLeaves(slothlet, path) {
	const family = slothlet.instanceID;
	const leaves = new Set();
	const graph = runtime_importGraph(family);
	const commonJS = runtime_commonJSLocations(family);
	const seen = setFrom([path]);
	const queue = [path];
	// The instance's own files reached: each is a leaf's, or a helper of the leaves importing it.
	const reached = [];
	while (queue.length && SetMethods.size(seen) <= PACKAGE_WALK) {
		for (let ofIndex = 0, ofList = runtime_fileImporters(ArrayMethods.shift(queue)); ofIndex < ofList.length; ofIndex++) {
			const importer = ofList[ofIndex];
			const query = splitText(importer, "?")[1] ?? "";
			const location = toComparablePath(importer);
			const instance = queryParam(query, "slothlet_instance");
			// A module's copy of any instance names the module's file: an untagged file is loaded once per process, by
			// whichever instance came first, and is the same module's code for every instance built from that file.
			if (instance) {
				listPush(reached, { location, tagged: true, mount: fromQueryTag(queryParam(query, "module")) });
				continue;
			}
			// A file the instance runs under its plain path (a CommonJS leaf, or one of its helpers) carries no tag to match.
			if (
				SetMethods.has(commonJS, location) ||
				(WeakMapMethods.get(LEAF_FILES, slothlet) == null ? undefined : MapMethods.has(WeakMapMethods.get(LEAF_FILES, slothlet), location))
			) {
				listPush(reached, { location, tagged: false, mount: null });
				continue;
			}
			if (!SetMethods.has(seen, location)) {
				SetMethods.add(seen, location);
				listPush(queue, location);
			}
		}
	}
	for (let ofIndex = 0, ofList = reached; ofIndex < ofList.length; ofIndex++) {
		const { location, tagged, mount } = ofList[ofIndex];
		const files = setFrom([location]);
		const walk = [location];
		while (walk.length && SetMethods.size(files) <= PACKAGE_WALK) {
			const file = ArrayMethods.shift(walk);
			// The file reached is matched by the tags its import carried; a file run under its plain path carries none, and
			// is no copy of a leaf's (#691) for that alone. The api files further up are named by path in the graph, not by
			// a URL.
			const own = runtime_leavesAtFile(slothlet, file, tagged && file === location ? family : null, mount);
			if (own.length) {
				for (let ofIndex = 0, ofList = own; ofIndex < ofList.length; ofIndex++) {
					const leaf = ofList[ofIndex];
					SetMethods.add(leaves, leaf);
				}
				continue;
			}
			for (const importer of setValues(MapMethods.get(graph, file))) {
				if (!SetMethods.has(files, importer)) {
					SetMethods.add(files, importer);
					listPush(walk, importer);
				}
			}
		}
	}
	return leaves;
}

/**
 * The answer for the code of a file no instance tags — a package's, a file a module required by some path, the host's
 * own — running inside a call, under provenance (#597): the leaf's own when the leaf's code loaded the file, directly
 * or through other such files; otherwise the code of the leaves that did, under the call it runs inside (all of them
 * have to be allowed). A file no module loaded is the host's, and runs as the leaf, as before.
 * @param {{wrapper: object, ceiling?: object|ReadonlyArray<object>|null}} record - The call.
 * @param {{path: string, line: string}} frame - The package code's frame.
 * @param {boolean} fileless - Whether the leaf is one the host added as an object (see {@link runtime_isHostObjectLeaf}).
 * @param {Iterable<object>|null} [own=null] - Further wrappers whose loading the file counts as the call's own: a
 *   file's load, whose module node is not always one of the leaves its file was built from.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|{unaccounted: true}|null} The answer.
 * @private
 */
function runtime_packageAnswer(record, frame, fileless, own = null) {
	const leaf = record.wrapper;
	// A leaf with no file is its own entity: a package's code inside it is the leaf's, whoever else imports it, and a file
	// a module loaded is that module's (#717).
	if (fileless) return runtime_isFilelessLeafCode(record, frame) ? null : UNACCOUNTED_SUPPLIER;
	const importers = runtime_packageImportingLeaves(leaf.____slothlet, frame.path);
	// No module loaded it. A package file with no loader recorded at all (vite loaded the modules, or it was loaded
	// before slothlet) has no known owner and is refused, as a package can be anyone's code. Any other file is the host's
	// own only when the frame runs its own source: code compiled under a name no file holds, or holding another source
	// (`vm`, `Module#_compile`, a `data:` URL, a `vm.SourceTextModule` named after a file), is no one's.
	// The package that created the instance is the host's own, wherever it is installed (#714).
	if (!SetMethods.size(importers)) {
		if (runtime_isUnownedPackage(leaf, frame, false)) return UNACCOUNTED_SUPPLIER;
		return runtime_runsFileSource(frame) || runtime_runsOwnerTransform(leaf.____slothlet, frame) || runtime_runsHostLoadedTransform(frame)
			? null
			: UNACCOUNTED_SUPPLIER;
	}
	if (SetMethods.has(importers, leaf)) return null;
	for (let i = 0, members = ceilingMembers(record.ceiling); i < members.length; i++) if (SetMethods.has(importers, members[i])) return null;
	if (own) for (let i = 0; i < own.length; i++) if (SetMethods.has(importers, own[i])) return null;
	const importerList = setToArray(importers);
	const first = importerList[0];
	const rest = copyList(importerList, 1);
	return {
		wrapper: first,
		ceiling: Reflect.apply(combineCeilings, undefined, concatLists([leaf, record.ceiling, supplierChainCeiling(record)], rest))
	};
}

/**
 * The root folder of the package that created each instance (#714): the nearest folder holding a `package.json` above
 * the file whose code called `slothlet()`, in comparable form. Held weakly by instance, out of every module's reach.
 * @type {WeakMap<object, string>}
 * @private
 */
const OWNER_PACKAGES = new WeakMap();

/**
 * slothlet's own package entry files (`index.mjs`, and `index.cjs` that loads it), beside its source or build folder:
 * the `slothlet()` a host imports from the package calls the one {@link recordInstanceOwner} is read in.
 * @type {Set<string>}
 * @private
 */
const PACKAGE_ENTRIES = setFrom(
	mapList(
		["index.mjs", "index.cjs"],
		(file) => `${StringMethods.slice(FRAMEWORK_DIR, 0, StringMethods.lastIndexOf(FRAMEWORK_DIR, "/"))}/${file}`
	)
);

/**
 * The package root of each file asked about, in comparable form (null when no folder above it holds a `package.json`).
 * @type {Map<string, string|null>}
 * @private
 */
const PACKAGE_ROOTS = new Map();

/**
 * The root folder of the package a file belongs to: the nearest folder above it holding a `package.json`.
 * @param {string} path - The file, in comparable form.
 * @returns {string|null} The folder, in comparable form, or null when there is none.
 * @private
 */
function runtime_packageRootOf(path) {
	if (MapMethods.has(PACKAGE_ROOTS, path)) return MapMethods.get(PACKAGE_ROOTS, path);
	let root = null;
	for (
		let dir = StringMethods.slice(path, 0, StringMethods.lastIndexOf(path, "/"));
		dir;
		dir = StringMethods.slice(dir, 0, StringMethods.lastIndexOf(dir, "/"))
	) {
		if (nodeFs(FS_EXISTS, `${dir}/package.json`)) {
			root = dir;
			break;
		}
	}
	if (MapMethods.size(PACKAGE_ROOTS) >= 4096) MapMethods.clear(PACKAGE_ROOTS);
	MapMethods.set(PACKAGE_ROOTS, path, root);
	return root;
}

/**
 * Record which package created an instance (#714): the package of the innermost code on the stack that is neither
 * slothlet's nor Node's, read when `slothlet()` is called. A host installed as a package (rummage, under
 * `node_modules/@cldmv/rummage`) is loaded before slothlet, so slothlet's loader records no importer for its files; its
 * own files are the host's, and run inside a module's call as that call, as the host's files anywhere else do. Code
 * compiled under some location (`eval`, `vm`) names no package.
 * @param {object} slothlet - The new instance.
 * @returns {void}
 * @internal
 * @example
 * recordInstanceOwner(instance);
 */
function recordInstanceOwner(slothlet) {
	placementEpoch++;
	if (!isNode) return;
	for (const frame of framesOf(runtime_captureFrames(32))) {
		if (
			(isFrameworkPath(frame.path) && !frame.evaluated) ||
			StringMethods.startsWith(frame.path, "node:") ||
			SetMethods.has(PACKAGE_ENTRIES, frame.path)
		)
			continue;
		if (frame.evaluated) return;
		const root = runtime_packageRootOf(frame.path);
		if (root) WeakMapMethods.set(OWNER_PACKAGES, slothlet, root);
		return;
	}
}

/**
 * Whether a file belongs to the package that created an instance (see {@link recordInstanceOwner}): its own nearest
 * package root is that package's, so a package installed inside the owner's folder is not the owner's.
 * @param {object} slothlet - The instance.
 * @param {string} path - The file, in comparable form.
 * @returns {boolean} True when it does.
 * @internal
 * @example
 * isInstanceOwnerFile(instance, "/app/node_modules/host/lib/context.mjs"); // true when host created the instance
 */
function isInstanceOwnerFile(slothlet, path) {
	const owner = WeakMapMethods.get(OWNER_PACKAGES, slothlet);
	return owner !== undefined && runtime_packageRootOf(path) === owner;
}

/**
 * The `name` in the `package.json` of each package root asked about (null when it cannot be read).
 * @type {Map<string, string|null>}
 * @private
 */
const PACKAGE_NAMES = new Map();

/**
 * The `name` a package root's `package.json` gives.
 * @param {string} root - The package root, in comparable form.
 * @returns {string|null} The name, or null.
 * @private
 */
function runtime_packageName(root) {
	if (!MapMethods.has(PACKAGE_NAMES, root)) {
		let name = null;
		try {
			const parsed = JSON_PARSE(nodeFs(FS_READ_FILE, `${root}/package.json`, "utf8"));
			if (typeof parsed?.name === "string") name = parsed.name;
		} catch {
			// A manifest that cannot be read or parsed names no package.
		}
		MapMethods.set(PACKAGE_NAMES, root, name);
	}
	return MapMethods.get(PACKAGE_NAMES, root);
}

/**
 * The packages whose code evaluates the modules vite transformed: vitest's module runner and vite's own.
 * @type {Set<string>}
 * @private
 */
const VITE_RUNNERS = setFrom(["vitest", "vite"]);

/**
 * The `stack` getter V8 gives every error, to tell a genuine error's stack from one a script put on it.
 * @type {Function|undefined}
 * @private
 */
const PRISTINE_STACK_GET = Objects.getOwnPropertyDescriptor(new PristineError(), "stack")?.get;

/**
 * The frames slothlet itself read off a registration's error, so a stack anyone else produced is not taken for one.
 * @type {WeakSet<object>}
 * @private
 */
const READ_REGISTRATIONS = new WeakSet();

/**
 * The errors the registries captured themselves on being called by a registration (#714), from slothlet's own realm
 * (see `helpers/stack-read`), so the frames do not depend on the global `Error` and its stack settings: slothlet's own
 * frames sit on top, and the registering file's below them.
 * @type {WeakSet<object>}
 * @private
 */
const OWN_CAPTURES = new WeakSet();

/**
 * The frames of what registrations pushed before slothlet fixed the registry in place, read when it did (before any
 * module's code could run), by what was pushed.
 * @type {WeakMap<object, object|null>}
 * @private
 */
const EARLY_READS = new WeakMap();

/**
 * The frames of a registration's error, read with slothlet's own formatter, when its stack is still the engine's own
 * and unread; null otherwise.
 * @param {unknown} entry - What was pushed.
 * @returns {object|null} The frames (see {@link runtime_structuredFrames}), or null.
 * @private
 */
function runtime_registrationFrames(entry) {
	if (WeakMapMethods.has(EARLY_READS, entry)) return WeakMapMethods.get(EARLY_READS, entry);
	// An engine whose errors carry no `stack` getter cannot tell an unread stack from one a script wrote: nothing is taken.
	if (!PRISTINE_STACK_GET || !util.types.isNativeError(entry)) return null;
	if (!hasEngineStack(entry)) return null;
	const frames = readStack(
		(error, sites) => {
			const read = runtime_structuredFrames(error, sites);
			WeakSetMethods.add(READ_REGISTRATIONS, read);
			return read;
		},
		{ error: entry }
	)?.value;
	return WeakSetMethods.has(READ_REGISTRATIONS, frames) ? frames : null;
}

/**
 * The script a registration's error was created in, when the registration is genuine (#714): a native error whose
 * stack is still unread, created by a file's own top-level code — its first frame, compiled code with a script hash,
 * not code compiled from a string — that vitest's or vite's runner was evaluating: the next frame that is not Node's
 * own code is a file of the `vitest` or `vite` package running that file's own source. Code a module compiled with `vm` under a host file's name
 * and registered itself has its own frame, not the runner's, below it.
 * @param {unknown} entry - What was pushed.
 * @param {boolean} [called=false] - The error was created by slothlet's own code on being called, not by the file: the
 *   frames of slothlet's own at the top are passed over, and the file's is the first below them. Always so for an error
 *   a registry captured itself ({@link OWN_CAPTURES}).
 * @returns {{key: string, hash: string, location: string}|null} The script, with the location its frame names, or null.
 * @private
 */
function runtime_registeredScript(entry, called = false) {
	const frames = runtime_registrationFrames(entry);
	if (frames === null) return null;
	if (WeakSetMethods.has(OWN_CAPTURES, entry)) called = true;
	let own = null;
	let runner = null;
	for (const frame of framesOf(frames)) {
		if (!own) {
			if (called && isFrameworkPath(frame.path) && !frame.evaluated) continue;
			own = frame;
			continue;
		}
		// Node's own code between them (the microtask queue a module resumes in after its imports) is passed over.
		if (StringMethods.startsWith(frame.path, "node:") && !frame.evaluated && runtime_isNodeScript(frame)) continue;
		runner = frame;
		break;
	}
	if (!own?.hash || !own.key || own.evaluated || isFrameworkPath(own.path) || StringMethods.startsWith(own.path, "node:")) return null;
	if (!runner?.hash || runner.evaluated || StringMethods.startsWith(runner.path, "node:")) return null;
	const runnerRoot = runtime_packageRootOf(runner.path);
	if (!runnerRoot || !SetMethods.has(VITE_RUNNERS, runtime_packageName(runnerRoot)) || !runtime_runsFileSource(runner)) return null;
	return { key: own.key, hash: own.hash, location: own.location };
}

/**
 * The registrations of the host's own vite-transformed files (#714), kept on the global object under
 * {@link VITE_HOST_SCRIPTS}: the array a registration pushes onto, made by the first registration or by slothlet,
 * whichever runs first, and fixed in place by slothlet with a frozen `registered(key, hash)` reader. What was pushed
 * is read once, in order, and only what {@link runtime_registeredScript} accepts is kept; anything else is dropped.
 * @type {{registered: (key: string, hash: string) => boolean}|null}
 * @private
 */
const VITE_HOST_REGISTRY = isNode ? installViteHostRegistry(globalThis) : null;

/**
 * The frame budget of a registry's own capture: slothlet's frames, the registering file's and the runner's below it.
 * @type {number}
 * @private
 */
const REGISTRATION_FRAMES = 64;

/**
 * Fix the registry of {@link VITE_HOST_REGISTRY} on a global object (#714): take over what registrations already
 * pushed onto a plain array there, and put in its place, unchangeable, an array with a frozen `registered(key, hash)`
 * reader. A registry another copy of slothlet already fixed is used as it is.
 * @param {object} target - The global object.
 * @returns {{registered: (key: string, hash: string) => boolean}|null} The registry, or null when the one in place
 *   offers no reader.
 * @internal
 * @example
 * installViteHostRegistry(globalThis).registered(frame.key, frame.hash);
 */
function installViteHostRegistry(target) {
	const key = Symbols.for(VITE_HOST_SCRIPTS);
	const current = Objects.getOwnPropertyDescriptor(target, key);
	// Fixed by another copy of slothlet already: its reader answers for every copy.
	if (current && !current.configurable) return typeof current.value?.registered === "function" ? current.value : null;
	const queue = [];
	// What registrations pushed before slothlet loaded; a Proxy in its place is not read, as reading it would run its traps.
	// Their stacks are read now, before any module's code can change the global stack settings.
	if (Arrays.isArray(current?.value) && !util.types.isProxy(current.value)) {
		for (let i = 0; i < current.value.length; i++) {
			const entry = Objects.getOwnPropertyDescriptor(current.value, i)?.value;
			if (entry !== null && typeof entry === "object") WeakMapMethods.set(EARLY_READS, entry, runtime_registrationFrames(entry));
			listPush(queue, entry);
		}
	}
	/** @type {Map<string, Set<string>>} */
	const scripts = new Map();
	const registered = (scriptKey, hash) => {
		const pending = queue.length;
		for (let i = 0; i < pending; i++) {
			const script = runtime_registeredScript(Objects.getOwnPropertyDescriptor(queue, i)?.value);
			if (!script) continue;
			let hashes = MapMethods.get(scripts, script.key);
			if (!hashes) MapMethods.set(scripts, script.key, (hashes = new Set()));
			SetMethods.add(hashes, script.hash);
		}
		// What was read is dropped; anything pushed while reading stays for the next read.
		listSplice(queue, 0, pending);
		return (MapMethods.get(scripts, scriptKey) == null ? undefined : SetMethods.has(MapMethods.get(scripts, scriptKey), hash)) === true;
	};
	Objects.defineProperty(queue, "registered", {
		__proto__: null,
		value: Objects.freeze(registered),
		enumerable: false,
		writable: false,
		configurable: false
	});
	// A registration calls `push` on the registry from the file's own top-level code: what it hands over is not read, and
	// the registry captures the stack itself from slothlet's own realm, whatever the global stack settings hold.
	Objects.defineProperty(queue, "push", {
		__proto__: null,
		value: Objects.freeze(() => {
			const captured = unreadError(REGISTRATION_FRAMES);
			if (captured !== null) {
				WeakSetMethods.add(OWN_CAPTURES, captured);
				listPush(queue, captured);
			}
			return queue.length;
		}),
		enumerable: false,
		writable: false,
		configurable: false
	});
	Objects.defineProperty(target, key, { __proto__: null, value: queue, enumerable: false, writable: false, configurable: false });
	return queue;
}

/**
 * Whether a frame of a file vite transformed runs that file's own code, as the registration the vite plugin appended
 * to it recorded (#714): the frame's script is one vitest's or vite's runner evaluated for the file, and the file is
 * one of the package that created the instance. A registered file of any other package is not taken for the host's.
 * @param {object} slothlet - The instance.
 * @param {{path: string, hash: string|null, key: string|null}} frame - The frame.
 * @returns {boolean} True when it does.
 * @private
 */
function runtime_runsViteHostSource(slothlet, frame) {
	return isInstanceOwnerFile(slothlet, frame.path) && runtime_runsRunnerTransform(frame);
}

/**
 * Whether a frame runs the code vitest's or vite's runner evaluated for its file, as the registration the vite plugin
 * appended to the file recorded (#714), whatever package the file is of: under vite, what a frame hashing as its file
 * on disk is under Node's own loader. Code compiled under the file's name from any other source runs in a script of its
 * own and is not.
 * @param {{hash: string|null, key: string|null, evaluated?: boolean}} frame - The frame.
 * @returns {boolean} True when it does.
 * @private
 */
function runtime_runsRunnerTransform(frame) {
	if (!VITE_HOST_REGISTRY || !frame.hash || !frame.key || frame.evaluated) return false;
	return VITE_HOST_REGISTRY.registered(frame.key, frame.hash);
}

/**
 * The record of who loaded a file vite transformed that a registration holds, when it is genuine (#714): an `Error`
 * {@link runtime_registeredScript} accepts, created by the top-level code of the virtual module the vite plugin writes
 * for the file (its location names the file, under an id with a leading `\0` that no file on disk has), frozen, its
 * message the JSON of the importers' ids. The plugin writes that module's code from the imports it resolved, so no
 * file's code can make such a record, and none can change one once made.
 * @param {unknown} entry - What was pushed.
 * @returns {{path: string, importers: Array<string>}|null} The file, in comparable form, and its importers, or null.
 * @private
 */
function runtime_loadedRecord(entry) {
	if (!Objects.isFrozen(entry)) return null;
	const message = Objects.getOwnPropertyDescriptor(entry, "message");
	return typeof message?.value === "string" ? runtime_loadedFrom(runtime_registeredScript(entry), message.value) : null;
}

/**
 * The record of who loaded a file, from the script that made it and the JSON of the importers' ids it gave: the script
 * has to be the top-level code of the virtual module the vite plugin writes for the file (see {@link runtime_loadedRecord}).
 * @param {{location: string}|null} script - The script, as {@link runtime_registeredScript} gives it.
 * @param {string} json - The JSON of the importers' ids.
 * @returns {{path: string, importers: Array<string>}|null} The file, in comparable form, and its importers, or null.
 * @private
 */
function runtime_loadedFrom(script, json) {
	const prefix = `\0${LOADED_BY_SPECIFIER}`;
	if (typeof script?.location !== "string" || !StringMethods.startsWith(script.location, prefix)) return null;
	const loaded = queryParam(StringMethods.slice(script.location, prefix.length), "id");
	if (!loaded) return null;
	let importers;
	try {
		importers = JSON_PARSE(json);
	} catch {
		return null;
	}
	if (!Arrays.isArray(importers)) return null;
	return { path: toComparablePath(loaded), importers: filterList(importers, (id) => typeof id === "string") };
}

/**
 * Fix the registry of {@link VITE_LOADED_REGISTRY} on a global object (#714): read what records were already pushed
 * onto a plain array there, and put in its place, unchangeable, a frozen object whose `push` reads each record as it
 * comes and whose `importersOf(path)` gives the ids of the modules recorded as loading a file, or null when no record
 * of it was made. A registry another copy of slothlet already fixed is used as it is.
 * @param {object} target - The global object.
 * @returns {{importersOf: (path: string) => Array<string>|null}|null} The registry, or null when the one in place
 *   offers no reader.
 * @internal
 * @example
 * installViteLoadedRegistry(globalThis).importersOf("/app/exts/x/extension.mjs"); // [] when only the host loaded it
 */
function installViteLoadedRegistry(target) {
	const key = Symbols.for(VITE_LOADED_BY);
	const current = Objects.getOwnPropertyDescriptor(target, key);
	// Fixed by another copy of slothlet already: its reader answers for every copy.
	if (current && !current.configurable) return typeof current.value?.importersOf === "function" ? current.value : null;
	/** @type {Map<string, Set<string>>} */
	const records = new Map();
	let accepted = 0;
	const keep = (record) => {
		if (!record) return;
		accepted++;
		let importers = MapMethods.get(records, record.path);
		if (!importers) MapMethods.set(records, record.path, (importers = new Set()));
		for (let i = 0; i < record.importers.length; i++) SetMethods.add(importers, record.importers[i]);
	};
	// What records were pushed before slothlet loaded; a Proxy in its place is not read, as reading it would run its traps.
	if (Arrays.isArray(current?.value) && !util.types.isProxy(current.value)) {
		for (let i = 0; i < current.value.length; i++) keep(runtime_loadedRecord(Objects.getOwnPropertyDescriptor(current.value, i)?.value));
	}
	const registry = Objects.freeze({
		push: Objects.freeze((...entries) => {
			for (let i = 0; i < entries.length; i++) keep(runtime_loadedRecord(entries[i]));
			return 0;
		}),
		// The record a virtual module makes once slothlet fixed the registry: the JSON of the importers, with the stack
		// captured here from slothlet's own realm, whatever the global stack settings hold.
		record: Objects.freeze((json) => {
			if (typeof json !== "string") return;
			const captured = unreadError(REGISTRATION_FRAMES);
			if (captured === null) return;
			WeakSetMethods.add(OWN_CAPTURES, captured);
			keep(runtime_loadedFrom(runtime_registeredScript(captured), json));
		}),
		importersOf: Objects.freeze((path) => {
			const found = MapMethods.get(records, path);
			return found ? setMembers(found) : null;
		}),
		// How many records it accepted: the permission baseline's sign that the vite plugin is loaded.
		recorded: Objects.freeze(() => accepted)
	});
	Objects.defineProperty(target, key, { __proto__: null, value: registry, enumerable: false, writable: false, configurable: false });
	return registry;
}

/**
 * Whether a frame of a file no module loaded runs the file's own code as vite transformed it (#714): its script is the
 * one vitest's or vite's runner evaluated for the file, and the vite plugin recorded who loaded the file, so the
 * importers frame placement walks are those it resolved. A file whose loading went unrecorded is not.
 * @param {{path: string, hash: string|null, key: string|null, evaluated?: boolean}} frame - The frame.
 * @returns {boolean} True when it does.
 * @private
 */
function runtime_runsHostLoadedTransform(frame) {
	return runtime_runsRunnerTransform(frame) && VITE_LOADED_REGISTRY?.importersOf(frame.path) != null;
}

/**
 * vitest's record of the modules its runner evaluated in this process (`__vitest_worker__.evaluatedModules`), as it was
 * when slothlet loaded, or null outside vitest.
 * @type {{fileToModulesMap?: Map<string, Set<object>>, idToModuleMap?: Map<string, object>}|null}
 * @private
 */
const RUNNER_MODULES = isNode ? (globalThis.__vitest_worker__?.evaluatedModules ?? null) : null;

/**
 * The parameters vitest's module runner compiles each module it transformed as an async function of: vite's SSR
 * bindings, then (vitest 4, and vitest 5 unless `injectCjsGlobals` is off) the CommonJS globals. The script V8 runs for a
 * module is `'use strict';async (<parameters>)=>{{<vite's code>\n}}`.
 * @type {ReadonlyArray<string>}
 * @private
 */
const RUNNER_PARAMETERS = Objects.freeze(
	ArrayMethods.flatMap(
		[
			"__vite_ssr_exports__,__vite_ssr_import_meta__,__vite_ssr_import__,__vite_ssr_dynamic_import__,__vite_ssr_exportAll__,__vite_ssr_exportName__"
		],
		(ssr) => [ssr, `${ssr},__filename,__dirname,module,exports,require`]
	)
);

/**
 * vitest's record of the modules its runner had evaluated when this module loaded, read once then and never again
 * (#714). A record is data any code in the process can add, so only the records that already existed before any module
 * of an instance could run are taken: one added later is not read. For each file, the script hashes its code compiles to
 * under the runner, and the ids of the modules that import it.
 * @type {{scripts: Map<string, Set<string>>, importers: Map<string, Array<string>>}}
 * @private
 */
const RUNNER_SNAPSHOT = runtime_snapshotRunner();

/**
 * The SHA-256 hashes of the source of every file of slothlet's own, by comparable path (#1756): the list the build
 * wrote (see `#helpers/framework-hashes`), taken once when this file loads. It holds the raw bytes, the text decoded
 * as UTF-8 and the byte-order-mark-stripped form of each file, the set a script compiled from the file hashes to.
 * Nothing is read from the disk to make it, so a file changed, moved away or written over afterwards puts nothing in
 * the walk's way, and code compiled under the file's name from what the disk holds is read as the evaluated code it
 * is. A file the list holds nothing for — one added after the build — is no file of slothlet's own. The list is empty
 * in a browser build, where there is no script hash to compare with.
 * @type {Map<string, Set<string>>}
 * @private
 */
const FRAMEWORK_SOURCE_HASHES = runtime_frameworkHashes();

/**
 * The records of who loaded each file vite transformed (#714), kept on the global object under {@link VITE_LOADED_BY}:
 * read as each is pushed, so none waits where code could take it away, and only what {@link runtime_loadedRecord}
 * accepts is kept. Made after {@link RUNNER_SNAPSHOT}, which reading a record consults.
 * @type {{importersOf: (path: string) => Array<string>|null}|null}
 * @private
 */
const VITE_LOADED_REGISTRY = isNode ? installViteLoadedRegistry(globalThis) : null;

/**
 * Read {@link RUNNER_SNAPSHOT} from the runner's records as they stand now, through the methods captured at load.
 * @returns {{scripts: Map<string, Set<string>>, importers: Map<string, Array<string>>}} The snapshot.
 * @private
 */
function runtime_snapshotRunner() {
	const scripts = new Map();
	const importers = new Map();
	if (!RUNNER_MODULES || !NODE_CRYPTO) return { scripts, importers };
	for (let ofIndex = 0, ofList = mapValues(RUNNER_MODULES.idToModuleMap); ofIndex < ofList.length; ofIndex++) {
		const node = ofList[ofIndex];
		const file = typeof node?.file === "string" ? node.file : null;
		if (!file) continue;
		const path = toComparablePath(file);
		const code = node?.meta?.code;
		if (typeof code === "string") {
			let hashes = MapMethods.get(scripts, path);
			if (!hashes) MapMethods.set(scripts, path, (hashes = new Set()));
			for (let ofIndex = 0, ofList = RUNNER_PARAMETERS; ofIndex < ofList.length; ofIndex++) {
				const parameters = ofList[ofIndex];
				SetMethods.add(hashes, sha256(`'use strict';async (${parameters})=>{{${code}\n}}`));
			}
		}
		const ids = filterList(setMembers(node?.importers), (id) => typeof id === "string");
		if (ids.length) MapMethods.set(importers, path, concatLists(MapMethods.get(importers, path) ?? [], ids));
	}
	return { scripts, importers };
}

/**
 * Read the hashes {@link FRAMEWORK_SOURCE_HASHES} holds from the list the build wrote, keyed by comparable path.
 * @returns {Map<string, Set<string>>} The hashes, by comparable path.
 * @private
 */
function runtime_frameworkHashes() {
	const hashes = new Map();
	if (!isNode) return hashes;
	for (let ofIndex = 0, ofList = mapEntriesToArray(frameworkHashList()); ofIndex < ofList.length; ofIndex++) {
		MapMethods.set(hashes, `${FRAMEWORK_DIR}/${ofList[ofIndex][0]}`, setFrom(ofList[ofIndex][1]));
	}
	return hashes;
}

/**
 * Whether a frame of a file of the package that created the instance runs that file's own code as vite transformed it
 * (#714): its script is the one the `slothletInstanceImports()` plugin's registration recorded, or the one vitest's
 * runner compiles the code vite gave it for the file into. Code compiled under the file's name from any other source —
 * with `vm`, by a module — runs in a script of its own and is not.
 * @param {object} slothlet - The instance.
 * @param {{path: string, hash: string|null, key: string|null, evaluated?: boolean}} frame - The frame.
 * @returns {boolean} True when it does.
 * @private
 */
function runtime_runsOwnerTransform(slothlet, frame) {
	if (!frame.hash || frame.evaluated || !isInstanceOwnerFile(slothlet, frame.path)) return false;
	return runtime_runsViteHostSource(slothlet, frame);
}

/**
 * Whether the code at a frame runs inside a leaf's own exported function, entered as that function (#726): the frame,
 * or one of the frames of its file that called it, is the leaf's function itself, starting exactly where the leaf's
 * export is declared. A function written inside the export and run later (a closure it returned) has no such frame
 * under it: it starts somewhere else, and nothing of the leaf's is on the stack between it and whoever runs it.
 * Where the engine does not say where a frame's function starts, the answer is no. A generator function's body, an
 * async one's included, never runs when the function is called: the call only makes the generator, and the body runs
 * when whoever holds it steps it. So a frame of such a leaf's body is a step of a generator its call handed out, code
 * the leaf made run by the stepper, and the answer is no: the stepper is held to as well, as for a closure it returned.
 * @param {object} leaf - The leaf.
 * @param {{lineNumber?: number|null, columnNumber?: number|null, enclosingLine?: number|null, enclosingColumn?: number|null, path: string, line: string}} frame - The frame.
 * @param {Array<object>} outer - The frames further out, innermost first.
 * @returns {boolean} True when it was.
 * @private
 */
function runtime_enteredAsItself(leaf, frame, outer) {
	if (util.types.isGeneratorFunction(leaf.____slothletInternal?.impl)) return false;
	const filePath = leaf.____slothletInternal?.filePath;
	const source = filePath ? runtime_sourceOf(filePath, frame) : null;
	const range = source ? runtime_leafRange(leaf, source) : null;
	if (!range) return false;
	const starts = (candidate) =>
		Boolean(candidate.enclosingLine && candidate.enclosingColumn) &&
		(lineStart(source, candidate.enclosingLine) ?? Infinity) + candidate.enclosingColumn - 1 === range[0];
	if (starts(frame)) return true;
	for (let ofIndex = 0, ofList = outer; ofIndex < ofList.length; ofIndex++) {
		const candidate = ofList[ofIndex];
		if (!runtime_sameFileFrame(candidate, frame)) return false;
		if (starts(candidate)) return true;
	}
	return false;
}

/**
 * The answer for a leaf's own exported function that code entered as it is (handed out by a module, or imported by
 * another route), rather than through its api node (#726): it counts as a call of that node. Whoever runs it has to
 * be allowed to call the leaf, each of them, and the function then runs as the leaf, with the leaf's rights and no
 * one else's as its ceiling, as a call through the node does. A runner that may not call the leaf has the access
 * refused (see {@link REFUSED_SUPPLIER}).
 * @param {object} leaf - The leaf.
 * @param {Array<object|ReadonlyArray<object>|null|undefined>} running - The calls running it: wrappers and ceilings.
 * @returns {{wrapper: object, ceiling: null}|{unaccounted: true, refused: true}} The answer.
 * @private
 */
function runtime_leafCallAnswer(leaf, running) {
	const internal = leaf.____slothletInternal;
	const permissionManager = leaf.____slothlet?.handlers?.permissionManager;
	const target = String(internal.apiPath ?? "");
	const context = leaf.____slothlet?.contextManager?.tryGetContext?.()?.context ?? null;
	const runners = new Set();
	for (let ofIndex = 0, ofList = running; ofIndex < ofList.length; ofIndex++) {
		const part = ofList[ofIndex];
		for (let m = 0, members = ceilingMembers(part); m < members.length; m++)
			if (members[m] && members[m] !== leaf) SetMethods.add(runners, members[m]);
	}
	for (const runner of setValues(runners)) {
		if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, runner)) return REFUSED_SUPPLIER;
		const caller = String(runner.____slothletInternal.apiPath ?? "");
		const allowed = permissionManager?.enforceAccess?.(
			caller,
			target,
			runner.____slothletInternal.filePath ?? null,
			internal.filePath ?? null,
			context,
			null,
			{
				moduleCaller: true
			}
		);
		if (!allowed) return REFUSED_SUPPLIER;
	}
	return { wrapper: leaf, ceiling: null };
}

/**
 * What {@link resolveSupplier}'s chain walk answers when the code running is another leaf's, found by its file.
 * @type {symbol}
 * @private
 */
const AUTHORED = Symbol("authored");

/**
 * The answer for code of the instance running inside a call that no call of it accounts for (#597): the leaf its file
 * was built for, under the call it runs inside and whatever that call runs under — with several leaves built from the
 * file, all of them. A helper file's code, which no leaf was built from, is the code of the modules whose api files
 * import the helper (see {@link runtime_helperAnswer}). Null when neither names anyone, or the frame does not run the
 * file's own source.
 * @param {{wrapper: object, ceiling?: object|ReadonlyArray<object>|null}} record - The call the code runs inside.
 * @param {{path: string, line: string}} frame - The code's frame.
 * @param {Iterable<object>} [outer] - The frames further out, innermost first.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|null} The answer.
 * @private
 */
function runtime_authorAnswer(record, frame, outer = []) {
	// Only a file's own source is its author's: code compiled under its name by someone is no one's (#597). Under vite, the
	// code its runner evaluated for the file (#714).
	if (!runtime_runsFileSource(frame) && !runtime_runsRunnerTransform(frame)) return null;
	// Another copy of a file the instance loaded under its tag, which a package or the host imported itself: no leaf's
	// code, as frame placement reads it (see createFramePlacer).
	if (runtime_untaggedInstanceCopy(record.wrapper.____slothlet, frame)) return null;
	// The nearest leaf frame of the file, or the file's module when no frame of it is inside a leaf's range (#726).
	// Read as far as each reader goes, once: the readers stop at the first frame of another file.
	const further = Arrays.isArray(outer) ? outer : runtime_replayable(outer);
	const authors = runtime_narrowToLeaf(runtime_leavesAt(record.wrapper.____slothlet, frame), frame, further);
	// No leaf was built from the file: a helper file's own code is the code of the modules importing the helper.
	if (!authors.length) return runtime_helperAnswer(record, frame);
	// A leaf's own exported function, entered as it is: a call of that leaf's node by whoever runs it.
	if (authors.length === 1 && runtime_enteredAsItself(authors[0], frame, further))
		return runtime_leafCallAnswer(authors[0], [record.wrapper, record.ceiling, supplierChainCeiling(record)]);
	// Inside a call that was handed code, the calls that handed it down are held to as well (see supplierChainCeiling).
	return {
		wrapper: authors[0],
		ceiling: Reflect.apply(
			combineCeilings,
			undefined,
			concatLists([record.wrapper, record.ceiling, supplierChainCeiling(record)], copyList(authors, 1))
		)
	};
}

/**
 * The definer of code of the instance that no call on the stack accounts for, picking up in a job of its own (a then
 * getter the engine runs while it resolves a call's promise, #1455): the leaf its file was built for, or, for a helper
 * file's code, the modules whose api files import the helper — the author answer's definer, without the call it runs
 * inside (the job has no call of its own; the async runtime's ambient there names no module). Null when neither names
 * anyone, or the frame does not run the file's own source.
 * @param {{wrapper: object}} record - A call of the instance (any genuine wrapper of it, for the instance and nothing
 *   else).
 * @param {{path: string, line: string}} frame - The code's frame.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|null} The definer, with several authors among its
 *   ceiling.
 * @internal
 */
export function runtime_orphanDefiner(record, frame) {
	const slothlet = record?.wrapper?.____slothlet ?? null;
	if (!slothlet) return null;
	// Only a file's own source is its author's: code compiled under its name by someone is no one's (#597). Under vite,
	// the code its runner evaluated for the file (#714).
	if (!runtime_runsFileSource(frame) && !runtime_runsRunnerTransform(frame)) return null;
	// Another copy of a file the instance loaded under its tag, which a package or the host imported itself: no leaf's
	// code, as frame placement reads it (see createFramePlacer).
	if (runtime_untaggedInstanceCopy(slothlet, frame)) return null;
	const authors = runtime_narrowToLeaf(runtime_leavesAt(slothlet, frame), frame, []);
	// No leaf was built from the file: a helper file's own code is the code of the modules importing the helper.
	if (!authors.length) {
		const helper = runtime_helperOwner(frame, slothlet);
		if (!helper) return null;
		const modules = runtime_helperModules(helper);
		const first = modules[0];
		if (!first) return null;
		return { wrapper: first, ceiling: copyList(modules, 1) };
	}
	if (authors.length === 1) return { wrapper: authors[0], ceiling: null };
	return { wrapper: authors[0], ceiling: copyList(authors, 1) };
}

/**
 * Whether a frame runs in an untagged copy of a file an instance loaded under its tag. In Node slothlet loads every ES
 * module of an instance under its tag and knows its CommonJS files, so an untagged frame at such a file is another
 * copy of it, a package's or the host's own import: code no call accounts for, and no leaf's (see
 * {@link createFramePlacer}, which places such a frame on no call).
 * @param {object|null|undefined} slothlet - The instance.
 * @param {{path: string, line: string}} frame - The frame.
 * @returns {boolean} True when it is such a copy.
 * @private
 */
function runtime_untaggedInstanceCopy(slothlet, frame) {
	if (!isNode || !slothlet || typeof frame.line !== "string" || runtime_frameInstanceTag(frame.line)) return false;
	const leaves = runtime_leavesAtFile(slothlet, frame.path, null, null);
	if (!leaves.length) return false;
	for (let ofIndex = 0, ofList = leaves; ofIndex < ofList.length; ofIndex++) {
		if (SetMethods.has(runtime_commonJSLocations(runtime_builtUnder(ofList[ofIndex])), frame.path)) return false;
	}
	const loader = slothlet.processors?.loader;
	return Boolean(loader) && SetMethods.has(runtime_loadedLocations(loader), frame.path);
}

/**
 * Frames read from an iterable as they are first asked for, and replayed from there for every later walk.
 * @param {Iterable<object>} frames - The frames.
 * @returns {Iterable<object>} The same frames, in the same order, for any number of walks.
 * @private
 */
function runtime_replayable(frames) {
	const read = [];
	let source = null;
	let done = false;
	return {
		*[Symbol.iterator]() {
			for (let i = 0; ; i++) {
				if (i < read.length) {
					yield read[i];
					continue;
				}
				if (done) return;
				source ??= frames[Symbol.iterator]();
				const next = source.next();
				if (next.done) {
					done = true;
					return;
				}
				listPush(read, next.value);
				yield next.value;
			}
		}
	};
}

/**
 * Each source's text and line starts, made once (see {@link runtime_sourceOf}): by script key and hash for a source the
 * loader recorded, by file path for one read another way.
 * @type {Map<string, {text: string, starts: number[], names: Map<string, Set<string>>|null}|null>}
 * @private
 */
const FILE_SOURCES = new Map();

/**
 * The source of each body a CommonJS scope's records share (see {@link runtime_sourceOf}): one per text, however many
 * scripts name it.
 * @type {WeakMap<object, {text: string, starts: number[], names: Map<string, Set<string>>|null}>}
 * @private
 */
const BODY_SOURCES = new WeakMap();

/**
 * Each leaf's source range in a source, as `[start, end)` offsets, or null (see {@link runtime_leafRange}): the last
 * source it was asked for.
 * @type {WeakMap<object, {source: object, range: number[]|null}>}
 * @private
 */
const LEAF_RANGES = new WeakMap();

/**
 * The source of a body a CommonJS scope's records share (see SCOPE_SCRIPTS): read through to the body, which holds the
 * text while its version is the file's current one and the table made from it after, so nothing here keeps the text.
 * @param {{text: string|null, table: object|null}} body - The body.
 * @returns {object} The source.
 * @private
 */
function runtime_bodySource(body) {
	let starts = null;
	return {
		names: null,
		get text() {
			return body.text;
		},
		get starts() {
			return (starts ??= asSource(body.text).starts);
		}
	};
}

/**
 * The source a frame's code was compiled from, with its line starts: what the frame's line and column, and the text of
 * the functions written in it, are positions in.
 *
 * It is the text slothlet's load hook recorded when the engine was given the file (TypeScript with its types
 * stripped), found by the frame's script key and hash, so it is the source of exactly the script the frame runs in:
 * a file changed on disk since, or loaded again with other content, does not move anything. Where the hook recorded
 * nothing, under vite's module runner it is the code the runner was given for the file, and otherwise (a loader
 * slothlet's hook does not see, an engine that reports no script hash) the file as it is on disk now.
 * @param {string} filePath - The file.
 * @param {{key?: string|null, hash?: string|null}|null} [frame=null] - A frame of the file.
 * @returns {{text: string, starts: number[], names: Map<string, Set<string>>|null}|null} The source, or null when it
 *   cannot be read.
 * @private
 */
function runtime_sourceOf(filePath, frame = null) {
	if (frame?.key) {
		const scriptID = `${frame.key}\u0000${frame.hash ?? ""}`;
		const known = MapMethods.get(FILE_SOURCES, scriptID);
		if (known) return known;
		// A CommonJS scope's copy of a file keeps the text it ran in a body shared by every copy of the same content (see
		// SCOPE_SCRIPTS): its source is made once for that body, however many scripts, instances and mounts name it.
		const body = frame.hash ? loadedScriptLookup(frame.key, frame.hash).scope?.body : undefined;
		if (body !== undefined) {
			let source = WeakMapMethods.get(BODY_SOURCES, body);
			if (!source) WeakMapMethods.set(BODY_SOURCES, body, (source = runtime_bodySource(body)));
			if (MapMethods.size(FILE_SOURCES) >= 4096) MapMethods.clear(FILE_SOURCES);
			MapMethods.set(FILE_SOURCES, scriptID, source);
			return source;
		}
		const recorded = loadedScriptText(frame.key, frame.hash ?? null);
		if (typeof recorded === "string") {
			const source = asSource(recorded);
			if (MapMethods.size(FILE_SOURCES) >= 4096) MapMethods.clear(FILE_SOURCES);
			MapMethods.set(FILE_SOURCES, scriptID, source);
			return source;
		}
	}
	if (MapMethods.has(FILE_SOURCES, filePath)) return MapMethods.get(FILE_SOURCES, filePath);
	let source;
	try {
		// Under vite's module runner the file runs as the code vite transformed it into: its frames and its functions'
		// text are that code's, so the code is what ranges are read from (the runner's wrapper only prefixes line 1).
		let runnerCode = null;
		if (RUNNER_MODULES) {
			const comparable = toComparablePath(filePath);
			for (let ofIndex = 0, ofList = mapValues(RUNNER_MODULES.idToModuleMap); ofIndex < ofList.length; ofIndex++) {
				const node = ofList[ofIndex];
				if (typeof node?.file === "string" && typeof node?.meta?.code === "string" && toComparablePath(node.file) === comparable) {
					runnerCode = node.meta.code;
					break;
				}
			}
		}
		source = asSource(
			runnerCode ?? String(nodeFs(FS_READ_FILE, StringMethods.startsWith(filePath, "file:") ? new URL(filePath) : filePath, "utf8"))
		);
	} catch {
		// A file that cannot be read gives no ranges: its code is the file's module.
		source = null;
	}
	MapMethods.set(FILE_SOURCES, filePath, source);
	return source;
}

/**
 * The source range of a leaf's function in a source: where the leaf's export is declared in it (#726). The function's
 * own text says how long it is; its export's declaration says which place in the source holds it. A place counts when
 * the text sits where the export's name is declared: `export const a = …`, `export function a`, `export class a`,
 * `export default …`, the local a list names (`export { t as a }`), `exports.a = …`, or a member of an exported object
 * or `module.exports = { a }`. With no declaration recognised, the one place the source holds the text is taken. Null
 * for a leaf that is not a function, whose text the source does not hold (a bound or native function, one made at
 * runtime), or when more than one place qualifies: the file's module then stands for its code.
 * @param {object} leaf - A leaf wrapper.
 * @param {{text: string, starts: number[], names: Map<string, Set<string>>|null}} source - The source of the script
 *   its code runs in.
 * @returns {number[]|null} `[start, end)`.
 * @private
 */
function runtime_leafRange(leaf, source) {
	const held = WeakMapMethods.get(LEAF_RANGES, leaf);
	if (held && held.source === source) return held.range;
	let range = null;
	const impl = leaf.____slothletInternal?.impl;
	if (typeof impl === "function" || typeof leaf.text === "string") {
		try {
			const own = leaf.text ?? functionSource(impl);
			if (!StringMethods.endsWith(own, "{ [native code] }")) {
				const places = placesIn(source, own);
				if (places.length) {
					const exportPath = leaf.____slothletInternal.exportPath;
					const exported = Arrays.isArray(exportPath) && exportPath.length ? String(exportPath[exportPath.length - 1]) : null;
					const names = exported === null ? new Set() : declaredNames(source, exported);
					const declared = SetMethods.size(names) ? filterList(places, (place) => declaredBy(place.before, own, names)) : [];
					if (declared.length === 1) range = [declared[0].at, declared[0].at + own.length];
					else if (!declared.length && places.length === 1) range = [places[0].at, places[0].at + own.length];
				}
			}
		} catch {
			range = null;
		}
	}
	WeakMapMethods.set(LEAF_RANGES, leaf, { source, range });
	return range;
}

/**
 * How the node at an api path of an instance is found (see {@link setModuleNodeResolver}). Until the wrapper module
 * registers it, no node is found.
 * @type {function(object, string): (object|null)}
 * @private
 */
let moduleNodeResolver = () => null;

/** Whether {@link setModuleNodeResolver} has run. @type {boolean} */
let moduleNodeResolverSet = false;

/**
 * Register how the node at an api path is found: the file's module node of a lazy tree, built with no file of its own,
 * is looked up by its path (#726).
 * @param {function(object, string): (object|null)} resolver - Takes an instance and an api path; returns its node's
 *   wrapper, or null.
 * @returns {void}
 * @internal
 */
function setModuleNodeResolver(resolver) {
	// Set once, by the wrapper as it loads: a second set is refused, so code that sets it first makes slothlet's load fail.
	if (moduleNodeResolverSet) throw ownBindingsRefusal("lib/handlers/frame-placement", import.meta.url);
	moduleNodeResolverSet = true;
	moduleNodeResolver = resolver;
}

/**
 * The api path of the module a file's leaves were built from: each leaf's path less its path inside the file's
 * exports, when they all agree (#726). Null when they do not, or when it is the root. A member of the file's default
 * export (`module.exports` of a CommonJS file, or an ES module's default object) sits on the module's node, as the
 * named exports do, so its path inside the exports is its path inside the default export.
 * @param {Array<object>} leaves - The leaves of one file.
 * @returns {string|null} The module path.
 * @private
 */
function runtime_moduleRootPath(leaves) {
	let root = null;
	for (let ofIndex = 0, ofList = leaves; ofIndex < ofList.length; ofIndex++) {
		const leaf = ofList[ofIndex];
		const internal = leaf.____slothletInternal;
		const recorded = internal.exportPath;
		if (!Arrays.isArray(recorded)) continue;
		const exportPath = recorded[0] === "default" ? copyList(recorded, 1) : recorded;
		if (!exportPath.length) continue;
		const segments = splitText(String(internal.apiPath ?? ""), ".");
		if (segments.length <= exportPath.length) return null;
		const path = ArrayMethods.join(copyList(segments, 0, segments.length - exportPath.length), ".");
		if (root !== null && root !== path) return null;
		root = path;
	}
	return root;
}

/**
 * The leaf whose source range holds a frame of its file: the innermost such range. Null when no leaf's does.
 * @param {Array<object>} leaves - The leaves of the frame's file.
 * @param {{text: string, starts: number[]}} source - The file's source.
 * @param {{lineNumber?: number|null, columnNumber?: number|null}} frame - The frame.
 * @returns {object|null} The leaf.
 * @private
 */
function runtime_leafHolding(leaves, source, frame) {
	if (!frame?.lineNumber || !frame.columnNumber) return null;
	const offset = (lineStart(source, frame.lineNumber) ?? Infinity) + frame.columnNumber - 1;
	let best = null;
	let bestLength = Infinity;
	for (let ofIndex = 0, ofList = leaves; ofIndex < ofList.length; ofIndex++) {
		const leaf = ofList[ofIndex];
		const range = runtime_leafRange(leaf, source);
		if (range && range[0] <= offset && offset < range[1] && range[1] - range[0] < bestLength) {
			best = leaf;
			bestLength = range[1] - range[0];
		}
	}
	return best;
}

/**
 * Whether a frame runs code of the same file, instance and mount as another: a frame further out that does is still
 * that file's code calling it.
 * @param {{path: string, line: string, async?: boolean, evaluated?: boolean}} frame - The frame further out.
 * @param {{path: string, line: string}} inner - The frame it is compared with.
 * @returns {boolean} True when it does.
 * @private
 */
function runtime_sameFileFrame(frame, inner) {
	return (
		!frame.async &&
		!frame.evaluated &&
		frame.path === inner.path &&
		runtime_frameInstanceTag(frame.line) === runtime_frameInstanceTag(inner.line) &&
		runtime_frameModuleTag(frame.line) === runtime_frameModuleTag(inner.line)
	);
}

/**
 * The frames of a capture after the one at an index, read again from the capture as they are asked for.
 * @param {Iterable<object>} frames - The capture.
 * @param {number} index - The index of the frame they follow.
 * @returns {Iterable<object>} The frames further out.
 * @private
 */
function runtime_framesAfter(frames, index) {
	// A capture of call sites converts only the frames from there.
	// An array is read by index alone: nothing is looked up on Array.prototype.
	if (!Arrays.isArray(frames) && typeof frames.after === "function") return frames.after(index);
	return generatorSteps(runtime_framesFrom(frames, index));
}

/**
 * The frames of a walk after the one at an index (see {@link runtime_framesAfter}).
 * @param {Iterable<object>} frames - The frames.
 * @param {number} index - The index of the frame they follow.
 * @returns {Generator<object>} The frames further out.
 * @private
 */
function* runtime_framesFrom(frames, index) {
	let i = 0;
	for (const frame of framesOf(frames)) if (i++ > index) yield frame;
}

/**
 * A walk of frames that reads nothing module code can replace: an array's elements by the array iterator's `next`
 * taken at load, and a capture's (or {@link runtime_framesAfter}'s) through the walk it hands out, which steps its
 * generator with the functions taken at load.
 * @param {Iterable<object>} frames - An array of frames, a capture, or frames further out.
 * @returns {Iterable<object>} The frames.
 * @private
 */
function framesOf(frames) {
	if (Arrays.isArray(frames)) return listSteps(frames);
	return frames[Symbol.iterator]();
}

/**
 * The definer of code a frame runs in a file several leaves were built from (#726): the nearest leaf on the stack.
 * Walking out from the frame through the frames of the same file that called it, the first one inside a leaf's source
 * range names that leaf (the innermost such range): a helper outside every export, called from a leaf's code, runs as
 * that leaf. A frame of another file ends the walk. Only when no frame of the file is inside any leaf's range is the
 * code the module's: the file's own node, whose path every leaf's starts with. A lazy tree builds that node with no file
 * of its own, so it is found by its path, the leaves' paths less their paths inside the file's exports. With no such
 * node, every leaf comes back.
 * @param {Array<object>} leaves - The leaves of the frame's file.
 * @param {{path: string, line: string, lineNumber?: number|null, columnNumber?: number|null}} frame - The frame.
 * @param {Iterable<object>} [outer] - The frames further out, innermost first.
 * @param {{passed: number}|null} [report=null] - Told `passed`, how many of the frames further out the walk went over and
 *   that narrow to the answer it found: frames of the same copy of the file, up to and including the one it stopped at, and
 *   none when the frame is in a leaf's range or the walk found no leaf.
 * @returns {Array<object>} The one leaf, or every leaf.
 * @private
 */
function runtime_narrowToLeaf(leaves, frame, outer = [], report = null) {
	if (leaves.length < 2 || !frame?.lineNumber || !frame.columnNumber) return leaves;
	// The file the frame runs from: a lazy folder's node indexed at its only file has the folder as its own path.
	const filePath = (
		ArrayMethods.find(
			leaves,
			(leaf) => leaf.____slothletInternal.filePath && toComparablePath(leaf.____slothletInternal.filePath) === frame.path
		) ?? ArrayMethods.find(leaves, (leaf) => leaf.____slothletInternal.filePath)
	)?.____slothletInternal.filePath;
	const source = filePath ? runtime_sourceOf(filePath, frame) : null;
	if (!source) return leaves;
	const best = runtime_leafAround(leaves, source, frame, outer, report);
	if (best) return [best];
	return runtime_fileModuleOf(leaves);
}

/**
 * The nearest leaf whose function's range holds a frame of its file, or a frame of the same file that called it (see
 * {@link runtime_narrowToLeaf}).
 * @param {Array<object>} leaves - The leaves of the frame's file.
 * @param {{text: string, starts: number[]}} source - The file's source.
 * @param {object} frame - The frame.
 * @param {Iterable<object>} outer - The frames further out, innermost first.
 * @param {{passed: number}|null} [report=null] - As {@link runtime_narrowToLeaf} is told.
 * @returns {object|null} The leaf, or null when no frame of the file is inside any leaf's range.
 * @private
 */
function runtime_leafAround(leaves, source, frame, outer, report = null) {
	let best = runtime_leafHolding(leaves, source, frame);
	if (!best) {
		let visited = 0;
		let sameCopy = true;
		for (const further of framesOf(outer)) {
			walkSteps++;
			if (!runtime_sameFileFrame(further, frame)) break;
			// A frame of another copy of the file (one a restart replaced) is narrowed by that copy's own leaves.
			if (
				sameCopy &&
				(further.hash ?? null) === (frame.hash ?? null) &&
				runtime_frameReloadStamp(further.line) === runtime_frameReloadStamp(frame.line)
			)
				visited++;
			else sameCopy = false;
			if ((best = runtime_leafHolding(leaves, source, further))) break;
		}
		// With a leaf found, the frames up to it narrow to it; with none found, every frame the walk went over holds no leaf and
		// narrows to the file's module as this one does.
		if (report !== null) report.passed = visited;
	}
	return best;
}

/**
 * The leaf whose function a frame of a helper file runs (#1646): the helper's source holds the functions the entry files
 * re-export, so the innermost leaf whose function's text holds the frame, or whose text holds the frame of the helper's
 * code that called it, is the one. Every leaf when none does: code outside every export's function is nobody's here.
 * @param {Array<object>} leaves - The leaves the frame's file is placed on (the files that import it).
 * @param {{path: string, line: string, key?: string|null, hash?: string|null}} frame - The frame.
 * @param {Iterable<object>} outer - The frames further out, innermost first.
 * @returns {Array<object>} The one leaf, or every leaf.
 * @private
 */
function runtime_helperHolding(leaves, frame, outer) {
	if (!frame?.lineNumber || !frame.columnNumber) return leaves;
	const source = runtime_sourceOf(frame.path, frame);
	if (!source) return leaves;
	let best = runtime_leafHolding(leaves, source, frame);
	if (!best) {
		for (const further of framesOf(outer)) {
			if (!runtime_sameFileFrame(further, frame)) break;
			if ((best = runtime_leafHolding(leaves, source, further))) break;
		}
	}
	return best ? [best] : leaves;
}

/**
 * The call of a chain a frame of a file several of its calls entered through runs in (#1646): the calls' leaves are
 * narrowed by the source ranges of their exports, as the leaves of a file are for a frame outside the chain (see
 * {@link runtime_narrowToLeaf}). One leaf holding the frame, or the frame's helper's caller, is the one call it runs in;
 * code outside every export's range, or a file whose source cannot be read, leaves every call.
 * @param {Array<object>} matches - The chain's calls placed on the frame's file.
 * @param {object} frame - The frame.
 * @param {Iterable<object>|string} range - The frames of the call, innermost first.
 * @param {number} index - Where the frame is in the range.
 * @returns {Array<object>} The one call, or every call.
 * @private
 */
function runtime_narrowMatches(matches, frame, range, index, helper = false) {
	if (typeof range === "string") return matches;
	const wrappers = mapList(matches, (match) => match.currentWrapper);
	// Slothlet's own frames between the frame and the export that called it (a `run()` / `scope()` callback is entered
	// through them) are not another file's code: the walk looks past them.
	const outer = [];
	for (const further of framesOf(runtime_framesAfter(range, index))) {
		if (!isFrameworkPath(further.path) || further.evaluated) listPush(outer, further);
	}
	const narrowed = helper ? runtime_helperHolding(wrappers, frame, outer) : runtime_narrowToLeaf(wrappers, frame, outer);
	if (narrowed.length !== 1) return matches;
	const found = keepAll(matches, (match) => match.currentWrapper === narrowed[0]);
	return found.length === 1 ? found : matches;
}

/**
 * The module of a file several leaves were built from (#726): the file's own node, whose path every leaf's starts with.
 * A lazy tree builds that node with no file of its own, so it is found by its path, the leaves' paths less their paths
 * inside the file's exports. With no such node, every leaf comes back.
 * @param {Array<object>} leaves - The leaves of one file.
 * @returns {Array<object>} The module's node alone, or every leaf.
 * @private
 */
function runtime_fileModuleOf(leaves) {
	if (leaves.length < 2) return leaves;
	// Code outside every leaf's range is the module's: the file's module node, whose path every leaf's starts with.
	const paths = mapList(leaves, (leaf) => String(leaf.____slothletInternal.apiPath ?? ""));
	const module = ArrayMethods.find(leaves, (leaf, i) =>
		ArrayMethods.every(paths, (other) => other === paths[i] || StringMethods.startsWith(other, paths[i] + "."))
	);
	if (module) return [module];
	// A lazy tree's module node was built with no file: found by its path, the same node an eager tree builds for the file.
	const modulePath = runtime_moduleRootPath(leaves);
	if (modulePath === null || !ArrayMethods.every(paths, (path) => StringMethods.startsWith(path, modulePath + "."))) return leaves;
	// Leaves a restart replaced are not stood for by the rebuilt tree's node at their module's path: the code is theirs,
	// and has no standing (see runtime_taggedLeavesAtFile).
	if (leaves[0].____slothlet.handlers?.apiManager?.isRestartReplaced?.(leaves[0])) return leaves;
	const node = moduleNodeResolver(leaves[0].____slothlet, modulePath);
	const standing = node && WeakSetMethods.has(trustedRootOwn.genuineWrappers, node) && node.____slothlet === leaves[0].____slothlet;
	return standing && (!runtime_isGone(node) || !runtime_checksPermissions(node.____slothlet)) ? [node] : leaves;
}

/**
 * What a file's top level runs as (#726): made when slothlet loads the file, and read whenever something the file
 * started while it loaded (a timer, a listener, a queue, an async resource) runs later. The identity is the file's
 * module, the node code outside every export of the file runs as, found when it is asked for: the node does not exist
 * yet while the file loads, and a reload or a removal changes it afterwards. While it cannot be found (the file is
 * still loading, its node is gone, its instance has shut down) there is no identity, and the code is refused as code
 * no one accounts for.
 * @param {object} slothlet - The instance loading the file.
 * @param {string} filePath - The file.
 * @param {string|null|undefined} moduleID - The mount the file is loaded for.
 * @returns {{slothlet: object, filePath: string, moduleID: string|null, instanceID: function(): (string|null), wrapper: function(): (object|null), record: function(): (object|null)}} The load.
 * @internal
 * @example
 * const loading = createModuleLoad(slothlet, "/app/api/sync.mjs", null);
 * loading.wrapper(); // null while the file loads, then the node at `sync`
 */
function createModuleLoad(slothlet, filePath, moduleID, reload = null) {
	// The instance, weakly, until it shuts down (see releaseModuleLoads): the load outlives it wherever Node keeps the
	// file's module, which is for as long as the process runs, so the load lets go of it then, and an instance dropped
	// without shutting down is collected all the same.
	let owner = slothlet === null || slothlet === undefined ? null : new WeakRef(slothlet);
	const ownerNow = () => (owner === null ? null : (WeakRefMethods.deref(owner) ?? null));
	// The call record the load's code runs under: kept while the module stays the same node. Held weakly, pinned to the
	// node it stands for, so the load keeps no node (and through it no instance) alive.
	let recordRef = null;
	let pins = new WeakMap();
	// The load's own record (see GENERATION_RECORD): the work its generation's code makes counts toward it, and a
	// reload that replaces the load drains it — its closures and its store — once nothing of its generation holds on
	// (#1041). `done` starts true, so the first piece of work opens it and the last one ends it, the way a run's
	// record does; the end tells the instance through GENERATION_DONE, which drains.
	const record = {
		__proto__: null,
		generation: true,
		work: 0,
		done: true,
		torn: false,
		replaced: false,
		epoch: typeof slothlet?.[GENERATION_EPOCH] === "number" ? slothlet[GENERATION_EPOCH] : 0,
		moduleID: moduleID ?? null,
		owner: {
			__proto__: null,
			[GENERATION_DONE](generation) {
				const instance = ownerNow();
				if (instance !== null && typeof instance[GENERATION_DONE] === "function")
					Reflect.apply(instance[GENERATION_DONE], instance, [generation]);
			}
		}
	};
	const loading = {
		get slothlet() {
			return ownerNow();
		},
		set slothlet(value) {
			owner = value === null || value === undefined ? null : new WeakRef(value);
		},
		filePath,
		moduleID: moduleID ?? null,
		// The stamp this load's import was made under (a reload's), or null: tells two loads of one file apart.
		reload: reload === null || reload === undefined ? null : String(reload),
		// The context the instance runs in now: a reload moves it to a new ID once that ID's context is set up.
		instanceID() {
			const instance = ownerNow();
			const instances = instance?.contextManager?.instances;
			if (!instances?.has) return null;
			const current = instance.instanceID;
			return current && MapMethods.has(instances, current) ? current : null;
		},
		wrapper() {
			const instance = ownerNow();
			if (typeof filePath !== "string" || instance === null || !runtime_instanceRuns(instance)) return null;
			const leaves = runtime_leavesAtFile(instance, toComparablePath(filePath), null, moduleID || null);
			if (!leaves.length) return null;
			const narrowed = runtime_fileModuleOf(leaves);
			return narrowed.length === 1 ? narrowed[0] : null;
		},
		record() {
			const wrapper = loading.wrapper();
			if (!wrapper) return null;
			let record = recordRef === null ? undefined : WeakRefMethods.deref(recordRef);
			if (record?.wrapper !== wrapper) {
				record = { wrapper, parent: null, flagged: false, ceiling: null, topLevel: true, file: filePath, moduleID: moduleID ?? null };
				WeakMapMethods.set(pins, wrapper, record);
				recordRef = new WeakRef(record);
			}
			return record;
		}
	};
	Objects.defineProperty(loading, GENERATION_RECORD, {
		__proto__: null,
		value: record,
		enumerable: false,
		writable: false,
		configurable: false
	});
	// The load's release closures, by its record: a reload that replaces the load drains the record's bucket once
	// nothing of its generation holds on, and the shutdown drains every bucket (#1041).
	let loads = WeakMapMethods.get(MODULE_LOADS, slothlet);
	if (loads === undefined) {
		loads = new Map();
		WeakMapMethods.set(MODULE_LOADS, slothlet, loads);
	}
	let bucket = MapMethods.get(loads, record);
	if (bucket === undefined) MapMethods.set(loads, record, (bucket = new Set()));
	SetMethods.add(bucket, () => {
		owner = null;
		recordRef = null;
		pins = new WeakMap();
	});
	return loading;
}

/**
 * What lets each module load an instance made let go of it (see {@link createModuleLoad}), by instance.
 * @type {WeakMap<object, Set<Function>>}
 * @private
 */
const MODULE_LOADS = new WeakMap();

/**
 * Let every module load of an instance go of it as it shuts down (#1080). Node keeps a loaded ES module, and with it
 * the context its load ran in, for as long as the process runs: a load that kept the instance would keep it alive for
 * good. Code a load started has no standing once the instance has shut down, so the load answers for no one after.
 * What its leaves' functions of replaced copies were told by goes with them (see {@link REPLACED_LEAVES}).
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 */
function releaseModuleLoads(slothlet) {
	WeakMapMethods.delete(REPLACED_LEAVES, slothlet);
	const loads = WeakMapMethods.get(MODULE_LOADS, slothlet);
	if (loads === undefined) return;
	WeakMapMethods.delete(MODULE_LOADS, slothlet);
	for (let ofIndex = 0, ofList = mapValues(loads); ofIndex < ofList.length; ofIndex++) {
		const bucket = ofList[ofIndex];
		for (const release of setValues(bucket)) release();
	}
}

/**
 * Drain one load's generation (see {@link createModuleLoad}): its release closures go, so what the load kept of the
 * instance goes with them. A reload that replaced the load drains it once its record's count reaches zero — at the
 * reload's end, or through the record's own end when work was still running (#1041).
 * @param {object} slothlet - The instance.
 * @param {object} generation - The load's record.
 * @returns {void}
 * @internal
 *
 * @example
 * releaseModuleLoadsFor(slothlet, record);
 */
function releaseModuleLoadsFor(slothlet, generation) {
	const loads = WeakMapMethods.get(MODULE_LOADS, slothlet);
	if (loads === undefined) return;
	const bucket = MapMethods.get(loads, generation);
	if (bucket === undefined) return;
	MapMethods.delete(loads, generation);
	for (const release of setValues(bucket)) release();
}

/**
 * The load records an instance holds (see {@link createModuleLoad}): one per file the instance's loads loaded, each
 * carrying the mount it was loaded for, the work its generation still holds, and whether it was drained (#1041). The
 * records themselves, so the drain decision and the tests read and act on the ones the counting holds. Given the api
 * the instance returned (its `boundApi`), the instance it stands for answers instead: the proxy is what a host holds,
 * and it is the same proxy across a reload and a restart.
 * @param {object} slothlet - The instance, or the api the instance returned.
 * @returns {Array<object>} The records.
 * @internal
 *
 * @example
 * generationRecords(slothlet);
 */
export function generationRecords(slothlet) {
	const instance = WeakMapMethods.get(BOUND_API_INSTANCES, slothlet) ?? slothlet;
	const loads = WeakMapMethods.get(MODULE_LOADS, instance);
	if (loads === undefined) return [];
	return mapKeysToArray(loads);
}

/**
 * The api each instance returned, by the instance (see {@link generationRecords}): read the other way, from the api
 * `slothlet()` handed out, so a holder of the api can ask for the instance's records. The instance is what the map is
 * keyed by, and the api is the same proxy across a reload and a restart, so one registration lasts the api's life.
 * @type {WeakMap<object, object>}
 * @private
 */
const BOUND_API_INSTANCES = new WeakMap();

/**
 * Record which instance an api the host holds stands for (see {@link BOUND_API_INSTANCES}): read once, when the api
 * proxy is first made, which is the only time it is made for the instance (#1041).
 * @param {object} boundApi - The api proxy the instance returned.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 *
 * @example
 * recordInstanceBoundApi(this.boundApi, this);
 */
function recordInstanceBoundApi(boundApi, slothlet) {
	WeakMapMethods.set(BOUND_API_INSTANCES, boundApi, slothlet);
}

/**
 * Whether a pending load is of the file a frame's path names: the path the load was started with, that path's real
 * path, or a location the loader imported the file from. A browser's loader is handed the manifest's relative path and
 * imports the file from the URL its resolver gives, so a frame there names the URL and never the path the load holds.
 * @param {{slothlet: object, filePath: string, moduleID: string|null}} loading - The pending load.
 * @param {string} path - The frame's path, in comparable form.
 * @returns {"path"|"location"|false} "path" when the path the load was started with names the file, "location" when
 *   only a location the loader imported it from does, false when the load is of another file.
 * @private
 * @example
 * runtime_loadIsAtPath(loading, "http://app.test/api/y/item.mjs"); // "location" while `y/item.mjs` loads from that URL
 */
function runtime_loadIsAtPath(loading, path) {
	if (toComparablePath(loading.filePath) === path || runtime_realComparablePath(loading.filePath) === path) return "path";
	// Exactly this load's mount: a file another mount imported is not this load's module.
	const imported = loading.slothlet?.processors?.loader?.importedLocationsFor?.(loading.filePath, loading.moduleID, true);
	if (!imported?.size) return false;
	for (const location of setValues(imported)) if (toComparablePath(location) === path) return "location";
	return false;
}

/**
 * The load a stack's innermost code belongs to, among files being loaded (#726): the code registering something
 * while its file loads, for a runtime with no async store to carry the load (the live runtime). The innermost frame
 * that is neither slothlet's nor Node's decides: a frame in a loading file is that load's; a frame of another file of
 * a loading instance (a helper the file imports, evaluated as part of the load) is pinned by a ladder (#1175) —
 * every pending candidate a load of the one file (the same module either way) is that file's load; else the load
 * whose file's import reached the helper first, the first importer the graph recorded, is the load that evaluated it;
 * else one pending load alone reaches it through other files, and is it. `false` when nothing could be told — the
 * registration is refused, never guessed (#1175); null when it is not a loading file's code.
 * @param {Iterable<{slothlet: object, filePath: string, moduleID: string|null}>} loads - The loads pending.
 * @returns {object|false|null} The load, false, or null.
 * @internal
 * @example
 * const loading = loadOnStack(pending); // the load whose file's top level is registering a timer
 */
function loadOnStack(loads) {
	for (const frame of framesOf(runtime_captureFrames(32))) {
		if (isFrameworkPath(frame.path) && !frame.evaluated) {
			// A call slothlet entered is running: its code is the call's, not a load's.
			if (frame.enter) return null;
			continue;
		}
		if (StringMethods.startsWith(frame.path, "node:")) continue;
		if (frame.evaluated) return null;
		// Code inside a call's function — a resumed call after an `await` included, a promise continuation
		// scheduled while the file loaded — is not the file's top level evaluating as part of a pending load
		// (#1175): the load walk answers for the file's own top-level code alone, and a job's code is the job's,
		// for the existing call identity to decide, as it is on next.
		if (frame.async || (frame.enclosingLine && frame.enclosingColumn && runtime_frameIsAsyncFile(frame, frame.path))) return null;
		const tag = runtime_frameInstanceTag(frame.line);
		const mount = runtime_frameModuleTag(frame.line);
		const sameInstance = [];
		const atPath = [];
		let byPathOnly = true;
		for (const loading of setValues(loads)) {
			const family = loading.slothlet?.instanceID;
			if (tag && family !== tag) continue;
			const at = runtime_loadIsAtPath(loading, frame.path);
			if (at) {
				if (!mount || !loading.moduleID || loading.moduleID === mount) {
					listPush(atPath, loading);
					if (at === "location") byPathOnly = false;
				}
				continue;
			}
			if (tag) listPush(sameInstance, loading);
		}
		if (atPath.length) {
			// A frame with no instance tag (a `blob:` or `data:` URL the resolver gave) names a location of any instance:
			// it tells a load only when exactly one load is of it.
			if (tag || byPathOnly || atPath.length === 1) {
				if (atPath.length === 1) return atPath[0];
				// Several loads of one file pending across a reload: the one whose import carries the frame's stamp.
				const stamp = runtime_frameReloadStamp(frame.line);
				// A frame with no stamp is a first load's: it names a load no reload made when one is among them.
				const own = filterList(atPath, (loading) => (stamp === null ? loading.reload == null : loading.reload === stamp));
				return own.length ? own[0] : atPath[0];
			}
		}
		if (!sameInstance.length) return null;
		// A helper copy loaded for one api file (`helpers: "module"`) is evaluated by that file's load.
		const loadedFor = tag ? runtime_helperCopyOf(tag, frame) : null;
		if (loadedFor) {
			const own = filterList(
				sameInstance,
				(loading) =>
					(toComparablePath(loading.filePath) === loadedFor.path || runtime_realComparablePath(loading.filePath) === loadedFor.path) &&
					(!loadedFor.mount || !loading.moduleID || loading.moduleID === loadedFor.mount)
			);
			if (own.length) return own[0];
		}
		if (sameInstance.length === 1) return sameInstance[0];
		// Every pending candidate is a load of the one file, for the same mount: the same module either way, so the
		// file's load stands for the registration, whichever of them the engine is running (#1175).
		const first = sameInstance[0];
		let sameFile = true;
		for (let ofIndex = 0, ofList = sameInstance; ofIndex < ofList.length; ofIndex++) {
			const loading = ofList[ofIndex];
			if (
				toComparablePath(loading.filePath) === toComparablePath(first.filePath) &&
				(loading.moduleID ?? null) === (first.moduleID ?? null)
			)
				continue;
			sameFile = false;
			break;
		}
		if (sameFile) return first;
		// Several distinct files' loads are pending with the helper's. The load whose file's import reached the helper
		// first is the load that evaluated it — the helper's top level ran in that import's evaluation, and the graph
		// records an importer when its import resolves, so the first importer in the graph is that load, not a guess
		// among the pending ones (#1175).
		const graph = runtime_ladderGraph(tag);
		const importing = [];
		for (const importer of setValues(MapMethods.get(graph, frame.path) ?? EMPTY_IMPORTERS)) {
			const own = ArrayMethods.find(
				sameInstance,
				(loading) => toComparablePath(loading.filePath) === importer || runtime_realComparablePath(loading.filePath) === importer
			);
			if (own && !ArrayMethods.includes(importing, own)) listPush(importing, own);
		}
		if (importing.length) return importing[0];
		// No pending load's file imports the helper directly: it is reached, if at all, through other files. One pending
		// load alone reaches it, and is it; more than one, or none, cannot be told apart, and is refused (#1175).
		const seen = setFrom([frame.path]);
		const queue = [frame.path];
		while (queue.length && SetMethods.size(seen) <= PACKAGE_WALK) {
			for (const importer of setValues(MapMethods.get(graph, ArrayMethods.pop(queue)))) {
				if (SetMethods.has(seen, importer)) continue;
				SetMethods.add(seen, importer);
				listPush(queue, importer);
			}
		}
		const reached = filterList(sameInstance, (loading) => SetMethods.has(seen, toComparablePath(loading.filePath)));
		return reached.length === 1 ? reached[0] : false;
	}
	return null;
}

/**
 * The load pin (#2043): the pending load whose evaluation is making something now, for the async runtime's job
 * hook: the innermost frame at a pending load's own file, walking out past slothlet's, Node's and any other file's
 * frames (code the file's top level called), and stopping at a call slothlet entered (that call's own work) or at an
 * awaiting frame. Unlike {@link loadOnStack}, a frame inside a function counts: an async function
 * the file's top level started is still the file's evaluation until its first `await`. Only the file's own frames name
 * a load; a helper's code alone names none. Null when no pending load's file is on the stack.
 * @param {Iterable<{slothlet: object, filePath: string, moduleID: string|null, reload: string|null}>} loads - The loads pending.
 * @returns {object|null} The load, or null.
 * @internal
 */
function pendingLoadAtStack(loads) {
	for (const frame of framesOf(runtime_captureFrames(32))) {
		if (isFrameworkPath(frame.path)) {
			if (frame.enter) return null;
			continue;
		}
		// Node's own frames (the timer or promise being made, the job runner below a job) act for the code around them.
		if (StringMethods.startsWith(frame.path, "node:") || frame.evaluated) continue;
		if (frame.async) return null;
		const tag = runtime_frameInstanceTag(frame.line);
		const mount = runtime_frameModuleTag(frame.line);
		const atPath = [];
		for (const loading of setValues(loads)) {
			if (tag && loading.slothlet?.instanceID !== tag) continue;
			if (!runtime_loadIsAtPath(loading, frame.path)) continue;
			if (!mount || !loading.moduleID || loading.moduleID === mount) listPush(atPath, loading);
		}
		if (atPath.length === 1) return atPath[0];
		if (atPath.length > 1) {
			const stamp = runtime_frameReloadStamp(frame.line);
			const own = filterList(atPath, (loading) => (stamp === null ? loading.reload == null : loading.reload === stamp));
			if (own.length) return own[0];
			// The fallback for a frame whose several matching loads none carries the frame's reload stamp. The file at the
			// root and as a mounted copy never reach it in Node: the frame's module tag, the root's own included, leaves
			// one of them above. The set holds the loads in start order, so take the one that started most recently, the
			// load nested inside the others' evaluations, rather than the first entry.
			return atPath[atPath.length - 1];
		}
	}
	return null;
}

/**
 * Whether a node is gone from its tree: removed, or invalidated by a removal or a reload (#625).
 * @param {object} wrapper - The node's wrapper.
 * @returns {boolean} True when it is.
 * @private
 */
function runtime_isGone(wrapper) {
	const internal = wrapper.____slothletInternal;
	return Boolean(internal.invalid || internal.removed === true || internal.filePath === null);
}

/**
 * The instance ID the frames of a call's code carry, which a frame's tag is matched against: the ID the called node was
 * built under (see runtime_builtUnder) when the call says so, else the instance the call belongs to. They differ for a
 * call of a node a full reload is replacing, made while the reload builds its new copy or still in flight after it.
 * @param {{family?: string|null, builtUnder?: string|null}} entry - A call.
 * @returns {string|null|undefined} The ID.
 * @private
 */
function frameFamilyOf(entry) {
	return entry.builtUnder ?? entry.family;
}

/**
 * The instance ID a node was built under: the tag the code of its file carries in a stack frame, and the ID its
 * instance's import graph for that copy is kept under. A full reload gives the instance a new ID; the code of the copy
 * it replaced (a call still in flight, a timer it set) still carries the ID the instance had then.
 * @param {object} wrapper - A genuine wrapper.
 * @returns {string|null} The ID.
 * @private
 */
function runtime_builtUnder(wrapper) {
	return wrapper.____slothletInternal.builtUnder ?? wrapper.____slothlet.instanceID;
}

/**
 * Whether one of the calls of a flow ran a node built under an instance ID (see {@link runtime_builtUnder}).
 * @param {ReadonlyArray<object>} owners - The calls' wrappers.
 * @param {string} id - The ID.
 * @returns {boolean} True when one did.
 * @private
 */
function runtime_builtUnderAny(owners, id) {
	for (let i = 0; i < owners.length; i++) {
		if (WeakSetMethods.has(trustedRootOwn.genuineWrappers, owners[i]) && runtime_builtUnder(owners[i]) === id) return true;
	}
	return false;
}

/**
 * Whether an instance's permission system is on: only then does what a removed node or a shut-down instance made lose
 * its standing. With it off nothing is checked, and code runs as plain JavaScript (#726).
 * @param {object|null|undefined} slothlet - The instance.
 * @returns {boolean} True while it is on.
 * @private
 */
function runtime_checksPermissions(slothlet) {
	return slothlet?.handlers?.permissionManager?.isEnabled?.() === true;
}

/**
 * The ceiling code entered on its definer's behalf (a handed-out function, an instance method) runs under (#726): the
 * caller running it, read now — its executing module and that module's own ceiling — or none for the host. Entering
 * code as its definer never grants the definer's rights to whoever runs it: both have to allow every access.
 * @param {object} contextManager - The instance's context manager.
 * @param {string} instanceID - The instance.
 * @param {object|null} [slothlet=null] - The instance, to read the callers from the stack when no call names one.
 * @param {object|null} [origin=null] - For a stand-in, the call it was handed to alone, when slothlet has seen it handed
 *   nowhere else (see {@link ownReceiver}): run by that call's own code, it is code the call obtained itself, not code a
 *   call above handed in, so the calls that handed code down are not its ceiling.
 * @returns {object|ReadonlyArray<object>|null} The ceiling.
 * @throws {SlothletError} PERMISSION_DENIED when who is running the code cannot be told while the permission system is on.
 * @internal
 */
function outerCallerCeiling(contextManager, instanceID, slothlet = null, origin = null) {
	const identity = contextManager?.getCallerIdentity?.(instanceID);
	if (!identity?.currentWrapper) {
		// Who runs it cannot be told (several calls are waiting and the stack names more than one, or none): it is no
		// one's, and not the host's either, so the code is not run under its definer's rights alone.
		if (identity?.unresolved && slothlet && runtime_checksPermissions(slothlet)) {
			// The engine reading a member of a value a promise is resolved with (its `then`) is no code running it: with
			// only slothlet's and Node's own frames on the stack, nothing runs the code, and it stays its definer's.
			// A capture cut off inside those frames is read on to the job's start first: Node's own code recursing deep
			// (a deep comparison, say) can outgrow the window, and a frame of a module's beyond it is code running.
			const scan = (frames) => {
				for (const frame of framesOf(frames)) {
					if (!frame.evaluated && (isFrameworkPath(frame.path) || StringMethods.startsWith(frame.path, "node:"))) continue;
					return true;
				}
				return frames.truncated ? undefined : false;
			};
			const running = scan(runtime_captureFrames(FAR_FRAMES)) ?? scan(runtime_captureFrames(ALL_FRAMES));
			if (!running) return null;
			throw new SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("self") });
		}
		// No call says who runs it: the leaves whose code is on the stack do (a module running the code from a timer it
		// reached without slothlet's store or pin). Only read where the frames are (`provenance`), and never inside a
		// flow slothlet pinned to the host.
		if (identity?.unresolved || !slothlet || !runtime_guardsForeignCode({ wrapper: { ____slothlet: slothlet } })) return null;
		if (typeof contextManager.isAmbient === "function" && !contextManager.isAmbient(instanceID)) return null;
		const callers = runtime_outerCallers(runtime_captureFrames(32), -1, slothlet);
		return callers.length ? Reflect.apply(combineCeilings, undefined, callers) : null;
	}
	// Run inside a call that was handed code, it may be code the caller handed in: the calls that handed code down are
	// its ceiling too (see supplierChainCeiling). A stand-in handed to this call alone, run by the call's own code, is
	// not (ID-D6).
	const own = origin !== null && identity.record === origin && ownReceiver(origin, identity) === origin;
	return combineCeilings(identity.currentWrapper, identity.ceiling ?? null, own ? null : supplierChainCeiling(identity.record));
}

/**
 * Whether what a module hands out and is handed is set up as that module's code (#597, #726): only while the
 * permission system of the wrapper's instance is on and `permissions.caller.attribution` is `"precise"` (the default). Then a
 * value that is itself code (a function, a class, a class instance, a generator, a promise, a Proxy export) is a
 * stand-in recording the module as its definer; plain data passes as itself unsearched, and code nested in it is told
 * by its frames when it runs. With `"fast"`, or with the permission system not on (no `permissions` config,
 * `mode: "off"`, `enabled: false` or `mode: "disabled"`), nothing is wrapped and frames tell every definer.
 * @param {object|null|undefined} wrapper - A wrapper of the module.
 * @returns {boolean} True while code is handed out as stand-ins.
 * @internal
 */
export function handsOutAsModule(wrapper) {
	const slothlet = wrapper?.____slothlet;
	return slothlet?.config?.permissions?.caller?.attribution !== "fast" && slothlet?.handlers?.permissionManager?.isEnabled?.() === true;
}

/**
 * Whether a module call's result is passed through {@link attributeResult} (#726): while the permission system of the
 * wrapper's instance is on, under either `permissions.caller.attribution`. `"precise"` hands out code as stand-ins there;
 * `"fast"` hands back only a node's own Proxy export as the node's member.
 * @param {object|null|undefined} wrapper - A wrapper of the module.
 * @returns {boolean} True while results are attributed.
 * @internal
 */
export function attributesResults(wrapper) {
	return wrapper?.____slothlet?.handlers?.permissionManager?.isEnabled?.() === true;
}

/**
 * The live instances by ID, filled as leaves register their files: where code running while no call does is looked
 * for (see {@link frameDefiner}).
 * @type {Map<string, WeakRef<object>>}
 * @private
 */
const LIVE_INSTANCES = new Map();

/**
 * The ID of every instance this copy of slothlet has registered, kept after the instance shuts down, restarts or is
 * collected: a CommonJS script sealed for one of them names that instance. A script sealed for any other ID is another
 * copy of slothlet's, which this copy can say nothing about (see {@link runtime_scopeOf}).
 * @type {Set<string>}
 * @private
 */
const REGISTERED_INSTANCES = new Set();

/**
 * Whether an instance still has a context its code can run in: it is not shut down. A reload switches the instance to
 * its new ID only once that ID's context is set up.
 * @param {object} slothlet - The instance.
 * @returns {boolean} True while it runs.
 * @private
 */
function runtime_instanceRuns(slothlet) {
	const instances = slothlet?.contextManager?.instances;
	if (!instances?.has) return false;
	const current = slothlet.instanceID;
	return Boolean(current && MapMethods.has(instances, current));
}

/**
 * The leaves {@link runtime_leavesAtLocation} answers for a frame: by the tags its location carries, and, for a CommonJS
 * file's frame, which carries none, by the scope its script names (see {@link runtime_scopeOf}).
 * @param {{path: string, line: string, location?: string, hash?: string|null, key?: string|null, evaluated?: boolean}} frame - The frame.
 * @param {string|null} [running=null] - The instance whose flow is running, when one is.
 * @param {boolean} [withLocation=true] - Whether a frame carrying a mount's tag is held to the queries its loader imported the
 *   file under.
 * @returns {Array<object>|null} Leaves of one instance.
 * @private
 */
function runtime_leavesAtFrame(frame, running = null, withLocation = true) {
	const scope = runtime_scopeOf(frame, false);
	return runtime_leavesAtLocation(frame.path, frame.line, running, scope || !withLocation ? null : (frame.location ?? null), scope);
}

/**
 * The leaves whose file a location is, across the instances, narrowed by the instance and mount tags the location
 * carries. While an instance's permission system is on, a shut-down instance and a removed node are skipped: what they
 * made has no standing. With it off they are not: nothing is checked (#726). Null when
 * none match, or when leaves of more than one running instance do (a file two instances load without a tag telling them
 * apart). The copy an instance that has shut down left behind is read only when no running instance holds the file.
 * A file several running instances hold is the one's whose flow is running, when something says which that is.
 * @param {string} path - Comparable path.
 * @param {string} line - Raw text holding the location's tags.
 * @param {string|null} [running=null] - The instance whose flow is running, when one is.
 * @param {string|null} [location=null] - The location as the frame names it, query included: a frame carrying a mount's
 *   tag is held to the queries the instance's loader imported the file under.
 * @param {{instance: string, mount: string|null}|null} [scope=null] - The CommonJS scope the frame's script names (see
 *   {@link runtime_scopeOf}), which stands for the tags a CommonJS file's frame cannot carry.
 * @returns {Array<object>|null} Leaves of one instance.
 * @private
 */
function runtime_leavesAtLocation(path, line, running = null, location = null, scope = null) {
	const { tag, mount, anyGeneration } = runtime_frameCopy(line, scope);
	let found = null;
	let instance = null;
	// What an instance that has shut down left behind: read only when no running instance holds the file.
	let gone = null;
	let goneInstance = null;
	// Whether more than one running instance holds the file: only the one whose flow is running is then read.
	let several = false;
	for (const ofEntry of mapEntries(LIVE_INSTANCES)) {
		const id = ofEntry[0],
			reference = ofEntry[1];
		if (tag && id !== tag) continue;
		const slothlet = WeakRefMethods.deref(reference);
		if (!slothlet) {
			(MapMethods.delete(LIVE_INSTANCES, id), placementEpoch++);
			continue;
		}
		// What a shut-down instance made has no standing while its permission system was on; with it off the code is
		// still told apart, and runs as plain JavaScript, with no context to read `self` from (#726).
		const runs = runtime_instanceRuns(slothlet);
		if (!runs && runtime_checksPermissions(slothlet)) continue;
		const leaves = runtime_taggedLeavesAtFile(slothlet, path, tag, mount, location, runs, anyGeneration);
		if (!leaves.length) continue;
		if (!runs) {
			// A file no tag tells apart (a CommonJS file) that a running instance loads is that instance's: the copy an
			// instance that has shut down left behind does not stand beside it.
			if (goneInstance && goneInstance !== slothlet) gone = null;
			else gone = leaves;
			goneInstance ??= slothlet;
			continue;
		}
		// Leaves of a second running instance: the frame carries no tag to tell them apart. The instance whose flow is
		// running holds the code that is running; with nothing naming one, the code cannot be placed.
		if (instance && instance !== slothlet) {
			if (running === null) return null;
			several = true;
			if (id !== running) continue;
		}
		instance = slothlet;
		found = leaves;
	}
	if (several && instance.instanceID !== running) return null;
	return found ?? gone;
}

/**
 * The definer of the code doing an access while no call runs (the host running code a module handed out, #726): the
 * innermost frame below slothlet's own, placed on the leaf whose source range holds it, or on the file's module for
 * code outside every leaf's range. `null` when that frame is the host's (no running instance's file holds it);
 * `{ unplaced }` when it is code whose definer the frames cannot tell — evaluated or foreign-script code, or a file of
 * more than one instance — and `{ leaves }` when several leaves stand for it and none is the file's module (code
 * outside every export, in a tree where no node was built for the file itself).
 * With a definer come its `callers`: the leaves whose code is further out on the synchronous stack (see
 * runtime_outerCallers), which have to be allowed as well.
 * @param {string|null} [running=null] - The instance whose flow is running, when something names one (see the
 *   context managers' `runningInstanceID`): a file several running instances load untold apart is then that one's.
 * @param {Iterable<object>|null} [stack=null] - The stack, when already read (see {@link readNearStack}).
 * @returns {{wrapper: object, callers: Array<object>}|{leaves: Array<object>, callers: Array<object>}|{unplaced: true, shared?: true, foreign?: true}|null} The
 *   definer. `shared` marks code of a file more than one running instance holds, with nothing naming which; `foreign`
 *   code at an instance's file running in a script that is not the file's (see {@link isForeignScript}).
 * @internal
 */
function frameDefiner(running = null, stack = null) {
	const trace = { ranOut: false };
	const near = stack ?? runtime_captureFrames(24);
	const definer = runtime_holdDetachedJob(runtime_definerAt(near, running, trace), near);
	// A capture that ended before the walk could say (the module's frame lies past the frames of slothlet's own, as it does
	// under the run of a run) is read further: a stack read to the end says who the code is, and one cut off again stays as read.
	if (near.truncated && trace.ranOut) {
		const farTrace = { ranOut: false };
		const far = runtime_captureFrames(FAR_FRAMES);
		const further = runtime_holdDetachedJob(runtime_definerAt(far, running, farTrace), far);
		if (!far.truncated || !farTrace.ranOut) return further;
	}
	return definer;
}

/**
 * The waiting call of a tie that the frames place (#1639): among the tie's waiting calls, the one whose leaf a frame
 * of the resumed code's own file narrows to — the resumed job's own leaf frame, the call that picked up again and
 * runs the code that opens the scope. Read only for a scope the runtime holds the opening code to a tie over (#756),
 * to seed the scope with that call's identity rather than with the tie's first candidate, or with the code's definer,
 * which the frames place on the innermost frame of the code's file — a plain same-file call the resumed job makes can
 * be another export's, and the run would answer as that export instead of as the call that resumed (#1639). The walk
 * reads the job's synchronous part, outward from the access: every frame of the code's file that narrows to one leaf
 * of the instance's places the waiting call that leaf belongs to, if it is one of them. A helper file of the instance
 * (a file no leaf is built from, one a leaf's file imports) is walked past outward, to the first frame of a leaf's
 * file: its code runs for the leaf whose code called it, as in the definer walk. When no such frame is found, the api
 * files importing the helper stand for the code. Frames past the job's synchronous part — the `at async` frames of
 * the flows awaiting it — place nothing: they are not the code that resumed.
 *
 * Several of the tie's waiting calls can answer as the placed leaf (a leaf's code handed to another call runs as the
 * leaf inside it, beside the leaf's own waiting call): the seed is then held to every one of them, their ceilings and
 * the calls that handed code down to them combined, under a plain record of the combined ceiling — no one call's own
 * record, so it names no supplier of its own, while the code running inside the scope is still told apart by its
 * definer (#1639). Where exactly one answers, the seed is that call's, its record included.
 *
 * @param {ReadonlyArray<{wrapper: object, ceiling?: object|null, record?: object}>|null} calls - The tie's waiting
 *   calls, each as the identity it answers as: the leaf the call answers as, the ceiling it is held to, and the call
 *   record it runs under when it has one.
 * @param {string|null} [running=null] - The instance whose flow is running, when something names one (see the context
 *   managers' `runningInstanceID`).
 * @returns {{wrapper: object, ceiling: object|null, record: object|null, callers: Array<object>}|null} The waiting
 *   call the frames place — the resumed job's own — with the callers the frames place further out, at the frame that
 *   placed it (see runtime_outerCallers), which have to be allowed as well. Null when zero or several of the waiting
 *   calls are placed, or the frames tell nothing of the running instance's: the tie answers as it did.
 * @internal
 */
function runtime_resumedCall(calls, running = null) {
	if (!calls?.length) return null;
	const frames = runtime_captureFrames(24);
	let index = -1;
	// The helper file of an instance the opening code runs in, while the walk looks for the leaf whose code called it.
	let helper = null;
	// The waiting calls the frames have placed, and the callers read at the frame that placed each.
	const placed = [];
	const waitingAt = (wrapper) =>
		filterList(
			calls,
			(of) =>
				of.wrapper === wrapper ||
				(of.wrapper?.____slothlet === wrapper?.____slothlet &&
					of.wrapper?.____slothletInternal?.apiPath === wrapper?.____slothletInternal?.apiPath)
		);
	const place = (wrapper, callers) => {
		const waiting = waitingAt(wrapper);
		if (!waiting.length || ArrayMethods.some(placed, (of) => of.wrapper === waiting[0].wrapper)) return;
		let ceiling = waiting[0].ceiling ?? null;
		let record = waiting[0].record ?? null;
		// Several waiting calls answer as the placed leaf: the frames cannot say which of them picked up, and the
		// scope is held to every one of them — their ceilings and the calls that handed code down to them combine —
		// under a plain record of the combined ceiling. The record is no one call's own, so it names no supplier of
		// its own; it keeps the definer read for the code running inside the scope (#597): what another module handed
		// out — through a global or a return — is still told apart from the resumed call's own (#1639).
		if (waiting.length > 1) {
			const parts = [];
			for (let ofIndex = 0; ofIndex < waiting.length; ofIndex++) {
				const of = waiting[ofIndex];
				if (of.ceiling) listPush(parts, of.ceiling);
				const chain = supplierChainCeiling(of.record);
				if (chain) listPush(parts, chain);
			}
			ceiling = parts.length ? Reflect.apply(combineCeilings, undefined, parts) : null;
			record = { wrapper: waiting[0].wrapper, parent: null, flagged: false, ceiling };
		}
		listPush(placed, { wrapper: waiting[0].wrapper, ceiling, record, callers });
	};
	for (const frame of framesOf(frames)) {
		index++;
		if (isFrameworkPath(frame.path) && !frame.evaluated) continue;
		// The job's synchronous part only: the frames past it are the flows awaiting it, which are not the code that
		// resumed, and cannot place a waiting call's leaf.
		if (frame.async) break;
		if (frame.evaluated || isForeignScript(frame) || runtime_isUntaggedCopy(frame)) return null;
		const leaves = runtime_leavesAtFrame(frame, running);
		if (leaves === null) {
			// A helper file of an instance that is no api file (one a leaf's file imports): its code runs for the leaf
			// whose code called it, so the walk goes on outward to the first frame of a leaf's file (#1639).
			const owner = runtime_helperOwner(frame, helper?.slothlet ?? null);
			if (owner) {
				helper ??= owner;
				continue;
			}
			// The host's code, or a package's, called it: no leaf did. A helper still pending stands for the api files
			// importing it.
			const answer = helper ? runtime_leafOfHelper(helper) : null;
			if (answer) place(answer.wrapper, runtime_anyInstanceChecks() ? answer.callers : []);
			break;
		}
		if (helper) {
			// The leaf's file has to import the helper, or the helper is some other module's and cannot be placed.
			const imports = runtime_importsHelper(helper, leaves);
			if (!imports) {
				if (runtime_checksPermissions(helper.slothlet)) return null;
				place(leaves[0], []);
				break;
			}
		}
		const narrowed = runtime_narrowToLeaf(leaves, frame, runtime_framesAfter(frames, index));
		if (narrowed.length !== 1) continue;
		place(
			narrowed[0],
			runtime_anyInstanceChecks()
				? filterList(runtime_outerCallers(frames, index), (caller) => !ArrayMethods.includes(narrowed, caller))
				: []
		);
		// Several waiting calls placed: the frames cannot say which of them picked up, and the tie answers as it did.
		if (placed.length > 1) return null;
	}
	// The walk is done: exactly one waiting call placed, the scope seeds with it. None placed, the tie answers as it
	// did — a helper's importing api files were placed on the way out, at the frame that ended the walk.
	return placed.length === 1 ? placed[0] : null;
}

/**
 * The leaf whose code is making an async resource now (#1524): the innermost frame below slothlet's own and Node's, placed
 * on a leaf of the instance by its location. A resource is its maker file's, as everywhere a resource's code is told,
 * so a callback one module's leaf handed another module's call makes its resources as that leaf, whichever call runs
 * it. A helper's or a package's frame acts for its caller, so the walk goes on past it to the code that called it. Null
 * when the code making the resource is the host's or evaluated code, or when the frames say nothing.
 * @param {string} instanceID - The instance the resource is made in.
 * @returns {object|null} The leaf's wrapper, or null.
 * @internal
 */
function makingLeaf(instanceID) {
	const reference = MapMethods.get(LIVE_INSTANCES, instanceID);
	const slothlet = reference ? WeakRefMethods.deref(reference) : null;
	if (!slothlet) return null;
	for (const frame of framesOf(runtime_captureFrames(24))) {
		if ((isFrameworkPath(frame.path) && !frame.evaluated) || StringMethods.startsWith(frame.path, "node:")) continue;
		if (frame.evaluated || isForeignScript(frame) || runtime_leafFileCopyOf(frame) !== null) return null;
		const leaves = runtime_leavesAtFrame(frame, instanceID);
		if (leaves?.length) return leaves[0];
		// A helper's or a package's file acts for whoever called it, as everywhere code is told (see runningOutsideFlow):
		// the module file whose code called it is the maker.
		if (runtime_isInstanceFile(frame.path) || runtime_helperOwner(frame, null)) continue;
		if (
			(StringMethods.includes(frame.path, "/node_modules/") && !isInstanceOwnerFile(slothlet, frame.path)) ||
			SetMethods.size(runtime_packageImportingLeaves(slothlet, frame.path))
		)
			continue;
		// The host's code.
		return null;
	}
	return null;
}

/**
 * Each frame place {@link runtime_isScopeOverride} has told, by script and position, with what it answered and how
 * many overrides were noted then: a place told before more were noted is told again.
 * @type {Map<string, {count: number, answer: boolean}>}
 * @private
 */
const SCOPE_OVERRIDE_PLACES = new Map();

/**
 * Whether a module's frame runs an override of `runInAsyncScope()` or `bind()` that an `AsyncResource` of a subclass
 * resolves the name to (see `noteScopeOverrides` in `helpers/async-resource-context`), told by the frame's place in
 * its source, not by its name: the function the frame runs in starts where the text of such an override sits in the
 * source, and the frame runs inside that text. A function of the same name whose source sits elsewhere (a different
 * body, a method of a class that is no resource's) is not one. A function with exactly the same text, put on a host
 * object or written twice in the file, cannot be told from the override by the frame alone and is taken as one.
 * @param {object} frame - A frame of a module's code.
 * @returns {boolean} True for such an override's frame.
 * @private
 */
function runtime_isScopeOverride(frame) {
	const texts = scopeOverrideTexts(frame.name);
	if (texts === null || !SetMethods.size(texts)) return false;
	const { lineNumber, columnNumber, enclosingLine, enclosingColumn } = frame;
	if (!lineNumber || !columnNumber || !enclosingLine || !enclosingColumn) return false;
	const key = `${frame.key ?? frame.path}\u0000${frame.hash ?? ""}\u0000${lineNumber}:${columnNumber}:${enclosingLine}:${enclosingColumn}\u0000${frame.name}`;
	const count = SetMethods.size(texts);
	const source = runtime_sourceOf(frame.path, frame);
	const known = MapMethods.get(SCOPE_OVERRIDE_PLACES, key);
	if (known !== undefined && known.count === count) return known.answer;
	let answer = false;
	if (source) {
		const start = (lineStart(source, enclosingLine) ?? Infinity) + enclosingColumn - 1;
		const at = (lineStart(source, lineNumber) ?? Infinity) + columnNumber - 1;
		for (let ofIndex = 0, ofList = setToArray(texts); ofIndex < ofList.length && !answer; ofIndex++) {
			const text = ofList[ofIndex];
			// The function starts in the text's head (its name and parameters, before its body), and the frame runs in it.
			const head = StringMethods.indexOf(text, "{");
			for (
				let place = StringMethods.indexOf(source.text, text), seen = 0;
				place !== -1 && seen < 64;
				place = StringMethods.indexOf(source.text, text, place + 1), seen++
			) {
				if (start >= place && start <= place + (head === -1 ? 0 : head) && at >= place && at < place + text.length) {
					answer = true;
					break;
				}
			}
		}
	}
	if (MapMethods.size(SCOPE_OVERRIDE_PLACES) >= 4096) MapMethods.clear(SCOPE_OVERRIDE_PLACES);
	MapMethods.set(SCOPE_OVERRIDE_PLACES, key, { count, answer });
	return answer;
}

/**
 * Who started the code running now, for the instance (#1524): the host's code, when nothing of a module's called it.
 * The innermost frame below slothlet's own and Node's, past the frames of helpers and packages (which act for whoever
 * called them), is code no leaf and no file of the instance accounts for, and so is every frame further out in the same
 * synchronous stack, down to where the stack ends: a host function a module's code calls (directly, through `.call()`,
 * `.bind()` or `Reflect.apply()`, as a getter or a `Proxy` trap, or kept and called later) runs as far as that module
 * may (#717, #726), in a resource's scope as outside it. The one frame of a module's passed over is its subclass's
 * override of `runInAsyncScope()` or `bind()` that the host's own code called (a frame of the host's further out): the
 * host started that chain, so a host function the override runs or calls is the host's. Only a real override is one:
 * the function an `AsyncResource` of a subclass resolves the name to, told by its place in its source (see
 * {@link runtime_isScopeOverride}), never a function that only has the name.
 *
 * A helper's frame is passed over only while a frame of the host's is above it already, or a module's comes before one:
 * the helper's code then acts for its caller. The helper's own code the host's frame follows (no leaf's frame between
 * them, and no module's code further out) is answered as {@link runtime_definerAt} answers it, by the modules whose
 * files import the helper ({@link runtime_leafOfHelper}): this walk returns none for it, and the caller that asked for
 * the host's answer runs the definer's walk on the same frames (see `hostRunDefiner` in `unified-wrapper/rules`).
 * @param {string} instanceID - The instance.
 * @param {Iterable<object>|null} [stack=null] - The stack as read a moment before in the same step (see `stack` in
 *   {@link runningOutsideFlow}); read here when none is handed in.
 * @returns {true|{caller: object|null}} `true` for the host's own code. Otherwise `caller`: for host code a module's
 *   code called, the leaf whose code called it (null when no single leaf stands for that code), and null for a module's
 *   code, evaluated code, code inside a call slothlet entered, and when the frames say nothing or cannot be read in full.
 * @internal
 */
function hostCodeStart(instanceID, stack = null) {
	const none = { caller: null };
	const reference = MapMethods.get(LIVE_INSTANCES, instanceID);
	const slothlet = reference ? WeakRefMethods.deref(reference) : null;
	if (!slothlet) return none;
	let frames = stack;
	try {
		frames ??= runtime_captureFrames(NEAR_FRAMES);
	} catch {
		// The stack could not be read with slothlet's own formatter: the code is not taken for the host's.
		return none;
	}
	// Whether a frame of the host's own code was found, and whether a module's override frame waits for the host's frame
	// that called it (the override's leaf, should none come).
	let host = false;
	let override = null;
	// The helper whose frame was passed over before any frame of the host's was found (see runtime_actsForCaller). With
	// no module's code further out, that is the helper's own code the host runs, which frameDefiner answers by the
	// modules whose files import the helper — not the host's.
	let helper = null;
	// Once a module's code is found to have called the host's: the first frame further out that a single leaf stands
	// for names the leaf (code of the module's file outside every export, which several leaves share, says none).
	let calling = false;
	// The leaf a module's frame runs in: the one whose source range holds it, or the one whose code called it there (see
	// runtime_narrowToLeaf).
	const leafOf = (leaves, frame, index) =>
		leaves?.length > 1 ? runtime_narrowToLeaf(leaves, frame, runtime_framesAfter(frames, index)) : leaves;
	let index = -1;
	// Nearly always a few frames settle it: the walk stops at the first frame that does, and only one that reaches the end
	// of a capture cut off goes on in the stack read in full, from the frame after the last one read.
	let steps = runtime_walkOf(frames);
	for (;;) {
		for (const frame of framesOf(steps)) {
			index++;
			if (calling) {
				// A call slothlet entered ends the code that called the host's: a leaf further out is that call's caller, not
				// the code that called the host's.
				if (isFrameworkPath(frame.path) && !frame.evaluated) {
					if (frame.enter) return none;
					continue;
				}
				if (StringMethods.startsWith(frame.path, "node:")) continue;
				const leaves = leafOf(runtime_leavesAtFrame(frame, instanceID), frame, index);
				if (leaves?.length === 1) return { caller: leaves[0] };
				if (leaves?.length) continue;
				return none;
			}
			if (isFrameworkPath(frame.path) && !frame.evaluated) {
				// Code inside a call slothlet entered is that call's. Further out, a call slothlet entered for whoever runs the
				// code (a pinned resource's scope, say) says nothing of who that is: the frames below it do.
				if (frame.enter && !host) return none;
				continue;
			}
			if (StringMethods.startsWith(frame.path, "node:")) {
				// Code compiled under a `node:` name is no one's.
				if (!runtime_isNodeScript(frame)) return none;
				continue;
			}
			if (frame.evaluated || isForeignScript(frame) || runtime_leafFileCopyOf(frame) !== null) return none;
			// A frame of a file an instance loaded under its tag is a module's code, as a leaf's is.
			const tagged = runtime_frameInstanceTag(frame.line) !== null;
			const leaves = runtime_leavesAtFrame(frame, instanceID);
			if (tagged || leaves?.length) {
				if (!host) return none;
				// A module's code called the host's: the host's code runs as far as that code may. The module's override of a
				// resource's method is passed over when the host's own code called it.
				const narrowed = leafOf(leaves, frame, index);
				const caller = narrowed?.length === 1 ? narrowed[0] : null;
				if (override !== null) return override.caller !== null ? override : caller !== null ? { caller } : none;
				if (runtime_isScopeOverride(frame)) {
					override = { caller };
					continue;
				}
				if (caller !== null) return { caller };
				calling = true;
				continue;
			}
			if (runtime_actsForCaller(slothlet, frame)) {
				// A helper's frame is passed over as acting for its caller — but with no frame of the host's above it, it is
				// the helper's own code running, and the host's frame that follows is no answer to whose it is. It is
				// remembered for the end of the walk; a helper's frame above the host's frame acts for whoever called the
				// host's, as before.
				if (host) continue;
				helper ??= runtime_helperOwner(frame, null);
				continue;
			}
			// The host's code.
			host = true;
			override = null;
		}
		if (!frames.truncated) break;
		try {
			frames = runtime_captureFrames(Infinity);
		} catch {
			// Read a moment before, so it can only fail where the settings were changed between: not taken for the host's.
			return none;
		}
		if (frames.truncated) return none;
		steps = runtime_framesAfter(frames, index);
	}
	if (override !== null) return override;
	// The helper's own code the host's frame followed, with no module's code further out (a module's frame would have
	// been answered by the walk above): frameDefiner answers it by the modules whose files import the helper (see
	// runtime_leafOfHelper), and the caller of this read runs it on the same frames (see hostRunDefiner).
	if (host && helper !== null) return none;
	return host ? true : none;
}

/**
 * What the placement of a file's code depends on, beyond {@link placementEpoch}, as a number that only grows: the files
 * the instances' import graphs and CommonJS sets hold. The instances that run and check permissions are folded into
 * `bits`, which is compared as it is.
 * @type {{sum: number, bits: number}}
 * @private
 */
const PLACEMENT_STAMP = { sum: 0, bits: 0 };

/**
 * Read what the placement of code depends on now, into {@link PLACEMENT_STAMP}.
 * @returns {void}
 * @private
 */
function placementStamp() {
	let sum = placementEpoch;
	let bits = 1;
	for (let ofIndex = 0, ofList = mapValues(LIVE_INSTANCES); ofIndex < ofList.length; ofIndex++) {
		const slothlet = WeakRefMethods.deref(ofList[ofIndex]);
		if (!slothlet) {
			sum++;
			continue;
		}
		const id = slothlet.instanceID;
		sum += (instanceImporters(id)?.edges ?? 0) + (instanceLadderImporters(id)?.edges ?? 0) + (instanceCommonJSVersion(id)?.count ?? 0);
		bits = bits * 4 + (runtime_instanceRuns(slothlet) ? 1 : 0) + (runtime_checksPermissions(slothlet) ? 2 : 0);
	}
	PLACEMENT_STAMP.sum = sum;
	PLACEMENT_STAMP.bits = bits;
}

/**
 * What {@link runtime_siteClass} remembers: for each instance the stamp it was read at, and for each file the script it
 * was read for and the class of the code there.
 * @type {Map<string, {sum: number, bits: number, files: Map<string, {hash: string|null, kind: number}>}>}
 * @private
 */
const SITE_CLASSES = new Map();

/** The code at a site is passed over by the walk: slothlet's, Node's, a package's or a helper's own. @private */
const SITE_PASS = 0;
/** The code at a site is the host's own. @private */
const SITE_HOST = 1;
/** The code at a site is slothlet's, whose answer is the function's name. @private */
const SITE_FRAMEWORK = 2;
/** The code at a site is a module's, evaluated, foreign or of a file no one places: the full walk tells it. @private */
const SITE_TOLD = 3;

/**
 * How the walk of {@link hostCodeStart} treats the code at a V8 call site, told by its file and script alone, with no
 * frame converted for a file already placed: the code is passed over (slothlet's own frames that enter no call, Node's own
 * scripts, files of packages, which act for whoever called them), is the host's, or is one the full walk has to place (a
 * module's code, a helper's, evaluated code, foreign code, a frame that enters a call). What it answers for a file and
 * script is kept until something that places code changes (see {@link placementStamp}); only the host's and the passed
 * over are kept.
 * @param {object} site - A V8 call site.
 * @param {Map<string, {hash: string|null, kind: number}>} files - What is known for the instance.
 * @param {string} instanceID - The instance.
 * @param {object} slothlet - The instance.
 * @returns {number} {@link SITE_PASS}, {@link SITE_HOST} or {@link SITE_TOLD}.
 * @private
 */
function runtime_siteClass(site, files, instanceID, slothlet) {
	const fileName = site.getFileName?.();
	if (typeof fileName !== "string" || fileName === "") {
		// A site with no file is one the walk does not see (a built-in's), unless it names code the engine evaluated.
		return site.isEval?.() || (site.getScriptNameOrSourceURL?.() ?? null) !== null ? SITE_TOLD : SITE_PASS;
	}
	if (site.isEval?.() || site.getScriptNameOrSourceURL?.() !== fileName) return SITE_TOLD;
	const hash = site.getScriptHash?.() ?? null;
	let known = MapMethods.get(files, fileName);
	if (known === undefined || known.hash !== hash) {
		const kind = runtime_classOfFile(site, instanceID, slothlet);
		if (kind === SITE_TOLD) return SITE_TOLD;
		known = { hash, kind };
		MapMethods.set(files, fileName, known);
	}
	if (known.kind !== SITE_FRAMEWORK) return known.kind;
	// A frame of slothlet's own for a function that enters a call or that stands for a built-in member.
	const name = site.getFunctionName?.() ?? site.getMethodName?.() ?? "";
	return runtime_entryKind(name) !== null ? SITE_TOLD : SITE_PASS;
}

/**
 * The class of the code in a file, as the walk of {@link hostCodeStart} places a frame of it (see
 * {@link runtime_siteClass}): the frame is converted here, once, with the placement the full walk does.
 * @param {object} site - A V8 call site in the file.
 * @param {string} instanceID - The instance.
 * @param {object} slothlet - The instance.
 * @returns {number} {@link SITE_PASS}, {@link SITE_HOST}, {@link SITE_FRAMEWORK} or {@link SITE_TOLD}.
 * @private
 */
function runtime_classOfFile(site, instanceID, slothlet) {
	const frame = generatorSteps(runtime_siteFrames([site], false, 0, 1)).next().value;
	// A frame the walk does not see, or code compiled under another script's name.
	if (frame === undefined) return SITE_TOLD;
	if (isFrameworkPath(frame.path) && !frame.evaluated) return SITE_FRAMEWORK;
	if (StringMethods.startsWith(frame.path, "node:")) return runtime_isNodeScript(frame) ? SITE_PASS : SITE_TOLD;
	if (frame.evaluated || isForeignScript(frame) || runtime_leafFileCopyOf(frame) !== null) return SITE_TOLD;
	if (runtime_frameInstanceTag(frame.line) !== null) return SITE_TOLD;
	if (runtime_leavesAtFrame(frame, instanceID)?.length) return SITE_TOLD;
	// A helper's own code the host's frame may follow is answered as frameDefiner answers it (see hostCodeStart): the
	// walk of the frames has to place it, so the names walk gives it up rather than passing it over.
	if (runtime_helperOwner(frame, slothlet) !== null) return SITE_TOLD;
	return runtime_actsForCaller(slothlet, frame) ? SITE_PASS : SITE_HOST;
}

/**
 * What {@link runtime_siteClass} remembers for an instance, dropped when what places code has changed since it was kept
 * (call {@link placementStamp} first).
 * @param {string} instanceID - The instance.
 * @returns {Map<string, {hash: string|null, kind: number}>} The classes by file.
 * @private
 */
function runtime_siteMemo(instanceID) {
	let memo = MapMethods.get(SITE_CLASSES, instanceID);
	if (memo === undefined || memo.sum !== PLACEMENT_STAMP.sum || memo.bits !== PLACEMENT_STAMP.bits) {
		memo = { sum: PLACEMENT_STAMP.sum, bits: PLACEMENT_STAMP.bits, files: new Map() };
		MapMethods.set(SITE_CLASSES, instanceID, memo);
	}
	return memo.files;
}

/**
 * Whether the host's own code started the code running now, told by the scripts on the stack alone: the same answer as
 * `hostCodeStart(instanceID) === true`, read from the call sites below a function, with no frame converted for a file
 * already placed. A stack with a frame that has to be placed (a module's code, a helper's, evaluated or foreign code, a
 * frame that enters a call) says nothing here, and neither does one with no frame of the host's: the full walk answers
 * those.
 * @param {string} instanceID - The instance.
 * @param {Function} skip - The function asking, whose frame and the frames it called are left out of the read.
 * @returns {boolean} True when the host's code started it; false when the stack does not say so.
 * @internal
 */
function hostStartedByNames(instanceID, skip) {
	const reference = MapMethods.get(LIVE_INSTANCES, instanceID);
	const slothlet = reference ? WeakRefMethods.deref(reference) : null;
	if (!slothlet) return false;
	const sites = readSitesFrom(skip);
	if (sites === null) return false;
	placementStamp();
	const files = runtime_siteMemo(instanceID);
	let host = false;
	for (let index = 0; index < sites.length; index++) {
		const kind = runtime_siteClass(sites[index], files, instanceID, slothlet);
		if (kind === SITE_TOLD) return false;
		if (kind === SITE_HOST) host = true;
	}
	return host;
}

/**
 * The innermost frames of the stack, for readers that each ask something of the same moment: hand it to
 * {@link hostCodeStart} and {@link frameDefiner}, which read further themselves where it was cut off.
 * @returns {Iterable<object>} The capture.
 * @internal
 */
function readNearStack() {
	return runtime_captureFrames(NEAR_FRAMES);
}

/**
 * Whether the host's code is what called the module's code running now (#1524), in the same synchronous stack: a frame
 * of a module's, with the host's code further out and no call slothlet entered between them. A module's function the
 * host holds (on an object of its own) and calls is told by its frames even while other calls wait, as none of them
 * accounts for it.
 * @param {string} instanceID - The instance.
 * @returns {boolean} True when the host's code called it.
 * @internal
 */
function calledByHost(instanceID) {
	const reference = MapMethods.get(LIVE_INSTANCES, instanceID);
	const slothlet = reference ? WeakRefMethods.deref(reference) : null;
	if (!slothlet) return false;
	let module = false;
	for (const frame of framesOf(runtime_captureFrames(FAR_FRAMES))) {
		if (isFrameworkPath(frame.path) && !frame.evaluated) {
			if (frame.enter) return false;
			continue;
		}
		if (frame.async || isRunnerFrame(frame)) return false;
		if (StringMethods.startsWith(frame.path, "node:")) continue;
		if (frame.evaluated || isForeignScript(frame) || runtime_leafFileCopyOf(frame) !== null) return false;
		if (runtime_leavesAtFrame(frame, instanceID)?.length) {
			module = true;
			continue;
		}
		if (runtime_frameInstanceTag(frame.line) !== null || runtime_actsForCaller(slothlet, frame)) continue;
		if (module) return true;
	}
	return false;
}

/**
 * Whether a frame of no leaf's is a helper file's or a package's, whose code acts for whoever called it.
 * @param {object} slothlet - The instance.
 * @param {object} frame - The frame.
 * @returns {boolean} True when it is; false for the host's code.
 * @private
 */
function runtime_actsForCaller(slothlet, frame) {
	if (runtime_isInstanceFile(frame.path) || runtime_helperOwner(frame, null)) return true;
	return (
		(StringMethods.includes(frame.path, "/node_modules/") && !isInstanceOwnerFile(slothlet, frame.path)) ||
		SetMethods.size(runtime_packageImportingLeaves(slothlet, frame.path)) !== 0
	);
}

/**
 * Whether the code running now is the host's own (#1524): the host's code started it, and nothing of a module's called
 * it (see {@link hostCodeStart}). False for a module's code, evaluated code, code inside a call slothlet entered,
 * host code a module's code called, and when the frames say nothing or cannot be read in full.
 * @param {string} instanceID - The instance.
 * @param {Iterable<object>|null} [stack=null] - The stack, when already read (see {@link hostCodeStart}).
 * @returns {boolean} True for the host's code.
 * @internal
 */
function hostCodeRunning(instanceID, stack = null) {
	return hostCodeStart(instanceID, stack) === true;
}

/**
 * Whether the code running now is not the code of the flow it runs in: a module's code that entered, by itself, a flow
 * the host or another module's call opened. Node's async context hands any code holding an async resource of a flow (an
 * `AsyncResource`, a function `AsyncLocalStorage.snapshot()` or `bind()` made there, the context a timer or a resource
 * keeps under a symbol, copied onto a timer of its own) that flow's store, so the store alone does not say whose the code
 * is. The frames do.
 *
 * The frames are read from the access outward, up to where slothlet entered a call or the job began. The flow's own
 * code is the host's code or the code of a call of the flow (`owners`), with the helpers, packages and Node code they
 * run, which act for them. The code running is the flow's when the first code of anyone's found is the flow's, or when
 * code of the flow's is further out (it called the code running, as a call of the flow or the host calling a module's
 * function does). It is not when the first code found is a module's (or code no file accounts for) and nothing further
 * out is the flow's. Where an async resource put the flow in place (`runInAsyncScope`, which `bind()` and `snapshot()`
 * run through), the code that called it put it there: the flow's own code doing so keeps it, anyone else's does not, and
 * Node's own code beginning the job with it (a timer running a bound function) says nothing, so the code is held to the
 * frames inside alone.
 *
 * @param {string} instanceID - The instance the flow belongs to.
 * @param {ReadonlyArray<object>} owners - The calls of the flow: the call it names and the calls above it. Empty for a
 *   flow the host opened.
 * @returns {{outside: false, clean: boolean, found: boolean}|{outside: true, reader: object|null, begun: boolean, host?: true}|null} For
 *   the flow's code, whether every frame up to where the code's job began or slothlet entered a call is the flow's
 *   (`clean`), and whether a frame of the flow's own code was found (`found`; false when nothing but slothlet's and
 *   Node's code is on the stack, as when Node runs a job it was handed); otherwise the leaf the code is (null when no
 *   single leaf of the instance stands for it), and whether the flow was put in place by an async resource's scope that
 *   Node itself entered as it began the job (`begun`: a bound function Node was handed), which the frames cannot tell
 *   apart; `host` when the code is the host's where the host's code is not the flow's (see `hostOwns`). Null when the
 *   instance is not running.
 * @param {boolean} [making=false] - Whether the code is told as it makes an async resource (from an async hook's
 *   `init`): Node's own frames that make the resource (a timer's, an immediate's, a microtask's) sit above the code
 *   that asked for it, and are not where a job began.
 * @param {boolean} [hostOwns=true] - Whether the host's code is the flow's. False for the scope of a resource another
 *   module's call made inside a module's run: only the maker's code keeps it there (#1524), and the host's code is
 *   told as anyone else's, with no leaf to stand for it.
 * @param {Iterable<object>|null} [stack=null] - The stack, when already read (see {@link readNearStack}). The answer
 *   carries the one it read as `stack`, for a question asked right after (see {@link hostCodeStart}).
 * @internal
 */
function runningOutsideFlow(instanceID, owners, making = false, hostOwns = true, stack = null) {
	const reference = MapMethods.get(LIVE_INSTANCES, instanceID);
	const slothlet = reference ? WeakRefMethods.deref(reference) : null;
	if (!slothlet) return null;
	// The files of the flow's calls, read once a frame asks.
	let ownerFiles = null;
	const runtime_ownsPath = (path) => {
		if (ownerFiles === null) {
			ownerFiles = [];
			for (let i = 0; i < owners.length; i++) {
				const description = describeCall(owners[i]);
				if (description.comparablePath) listPush(ownerFiles, description.comparablePath);
				if (description.realComparablePath) listPush(ownerFiles, description.realComparablePath);
			}
		}
		return path !== null && ArrayMethods.includes(ownerFiles, path);
	};
	const ownsFile = (leaf) => {
		const description = describeCall(leaf);
		return runtime_ownsPath(description.comparablePath) || runtime_ownsPath(description.realComparablePath);
	};
	// Whether a frame runs a file of the flow's calls (true) or another module's (false); null when it is no leaf's.
	const runtime_flowsCode = (frame) => {
		// The copy of a call's own file the instance's loader imported: the call's code, as the frame placement below says.
		// A call's file carries the ID its node was built under, which a reload or restart since replaced for a call whose
		// flow outlives that copy (a snapshot it took): the copy the call ran is the call's code all the same.
		const tag = runtime_frameInstanceTag(frame.line);
		if (tag !== null && (tag === instanceID || runtime_builtUnderAny(owners, tag)) && runtime_ownsPath(frame.path)) return true;
		const leaves = runtime_leafFileCopyOf(frame) !== null ? null : runtime_leavesAtFrame(frame, instanceID);
		if (!leaves?.length) return null;
		for (let i = 0; i < leaves.length; i++) if (ArrayMethods.includes(owners, leaves[i]) || ownsFile(leaves[i])) return true;
		return false;
	};
	// What a frame is to the flow: "own" (the host's code or a call of the flow's), "foreign" (another module's code, or
	// code no file accounts for), or null (a package's or a helper's, which act for their caller).
	const kindOf = (frame) => {
		if (frame.evaluated || isForeignScript(frame)) return "foreign";
		const flows = runtime_flowsCode(frame);
		if (flows !== null) return flows ? "own" : "foreign";
		if (runtime_isInstanceFile(frame.path) || runtime_helperOwner(frame, null)) return null;
		// A package's file, or one a module of the instance loaded: it acts for whoever called it.
		if (
			(StringMethods.includes(frame.path, "/node_modules/") && !isInstanceOwnerFile(slothlet, frame.path)) ||
			SetMethods.size(runtime_packageImportingLeaves(slothlet, frame.path))
		)
			return null;
		// The host's code.
		return hostOwns ? "own" : "host";
	};
	// `own`: whether the code is the flow's (undefined when the frames read stop before saying). `clean`: whether every
	// frame read, up to where slothlet entered a call or the job began, is the flow's or acts for it.
	const decide = (frames) => {
		let own;
		let foreign = false;
		// Past a `runInAsyncScope`: the code that called it put the flow in place, and is looked for.
		let switched = false;
		// Whether the frames read reach where slothlet entered a call or the job began.
		let ended = false;
		let cut = false;
		// Making a resource: below the hook's own frames, Node's frames up to the first frame of anyone else's code
		// (slothlet's included) are the resource's making.
		let leading = making;
		let pastHook = false;
		// Whether the first code of anyone's that is not the flow's is the host's (only where the host's code is not the
		// flow's, see hostOwns).
		let host;
		for (const frame of framesOf(runtime_walkOf(frames))) {
			if (isFrameworkPath(frame.path) && !frame.evaluated) {
				if (pastHook) leading = false;
				if (frame.enter) {
					ended = true;
					break;
				}
				continue;
			}
			if (!StringMethods.startsWith(frame.path, "node:")) leading = false;
			pastHook = true;
			if (frame.async || (!leading && isRunnerFrame(frame))) {
				ended = true;
				break;
			}
			let kind = null;
			if (StringMethods.startsWith(frame.path, "node:")) {
				// Code compiled under a `node:` name is no one's.
				if (!runtime_isNodeScript(frame)) kind = "foreign";
				else if (frame.path === "node:async_hooks" && StringMethods.endsWith(frame.head ?? "", "runInAsyncScope")) {
					switched = true;
					if (own !== undefined) {
						cut = true;
						break;
					}
				}
			} else kind = kindOf(frame);
			if (kind === "host") {
				host ??= true;
				kind = "foreign";
			} else if (kind === "foreign") host ??= false;
			if (kind === "own") own ??= true;
			else if (kind === "foreign") {
				// Anyone else's code put the flow in place, or runs in it with nothing of the flow's calling it.
				if (own === undefined && switched) {
					own = false;
					cut = true;
					break;
				}
				foreign = true;
				if (own !== undefined) {
					cut = true;
					break;
				}
			}
		}
		if (!ended && !cut && !frames.truncated) ended = true;
		if (!ended && own === undefined && frames.truncated) return { own: undefined, clean: false, found: false };
		const found = own === true;
		// A scope nothing of anyone's put in place: Node began the job with it (a bound function it was handed).
		const begun = switched && own === undefined && !cut && ended;
		own ??= !foreign && !switched;
		return { own, clean: own && ended && !foreign && !switched, found, begun, host: host === true };
	};
	// The deciding frame is nearly always a few frames below slothlet's own: a short capture settles it, and the stack is
	// read further only when it does not. When the far window holds only slothlet's and Node's own frames, Node's own code
	// is recursing between the access and the code that began it (a deep comparison in a timer's callback, say): the whole
	// stack is read then, and only the code of a call of the flow's settles it (see runtime_ownFramePast), never the
	// host's. Cut off otherwise, the code is not taken for the flow's.
	const near = stack ?? runtime_captureFrames(NEAR_FRAMES);
	let answer = decide(near);
	if (answer.own === undefined) {
		const far = runtime_captureFrames(FAR_FRAMES);
		answer = decide(far);
		if (answer.own === undefined && runtime_windowHoldsOnlyOwn(far, FAR_FRAMES)) {
			const past = runtime_ownFramePast((frame) => runtime_flowsCode(frame) === true);
			if (past) answer = decide(past);
		}
	}
	if (answer.own === true) return { outside: false, clean: answer.clean, found: answer.found, stack: near };
	// The leaf the code running is, read as code run while no call runs is read.
	const trace = { ranOut: false };
	let definer = runtime_definerAt(near, instanceID, trace, false);
	// A capture that ended before the walk could say (the module's frame lies past the frames of slothlet's own, or what
	// places it does) is read further, as the frames above are: a stack read to the end says who the code is, and one
	// that is cut off again stays as read.
	if (near.truncated && trace.ranOut) {
		const farTrace = { ranOut: false };
		const far = runtime_captureFrames(FAR_FRAMES);
		const further = runtime_definerAt(far, instanceID, farTrace, false);
		if (!far.truncated || !farTrace.ranOut) definer = further;
	}
	// Making a resource: Node's frames that make it (which the walk takes for the job's start) lie inside the code making it.
	if (making && definer === null) {
		const maker = makingLeaf(instanceID);
		if (maker !== null) definer = { wrapper: maker };
	}
	const reader = definer?.wrapper?.____slothlet === slothlet ? definer.wrapper : null;
	// The host's code, where it is not the flow's (see hostOwns): told as the host, outside every flow.
	if (answer.host === true && definer === null)
		return { outside: true, reader: null, begun: answer.begun === true, host: true, stack: near };
	return { outside: true, reader, begun: answer.begun === true, stack: near };
}

/**
 * Node's own `AsyncResource.prototype.runInAsyncScope`, taken as slothlet loads, before any module's code runs: the
 * function whose frame {@link scopeEnteredByCode} looks for. A wrapper put on the prototype later (the live runtime's,
 * or a module's) still calls it to enter the scope. Null where the platform has no `node:async_hooks`.
 * @type {Function|null}
 * @private
 */
const RUN_IN_ASYNC_SCOPE = typeof AsyncResource?.prototype?.runInAsyncScope === "function" ? AsyncResource.prototype.runInAsyncScope : null;

/**
 * Whether the async resource running now was put in place by code, through `AsyncResource.prototype.runInAsyncScope()`
 * (which a resource's `bind()` runs through), rather than by Node as it began the resource's job. A promise or a
 * `process.nextTick()` job carries the async id `runInAsyncScope()` reads, so code holding one can run a function of its
 * own in that job's scope; Node itself never begins a promise's or a tick's job through `runInAsyncScope()`.
 *
 * Told without reading the frames: the capture skips every frame down to the innermost call of `runInAsyncScope()`
 * (`Error.captureStackTrace`'s second argument), and collects none when no such call is on the stack, so the engine
 * only walks the stack and formats at most one frame. A call with nothing of anyone's below it (a function bound to the
 * job that the engine calls by itself) collects none either; the caller tells that apart by another callback running
 * below the job (see `begunByNode` in `handlers/context-async`). A stack that cannot be read counts as entered by code.
 *
 * Used before the install-time probe has answered whether Node leaves the async hook out of promise jobs, and where it
 * finds that Node does not.
 * @returns {boolean} True when a call of `runInAsyncScope()` is on the stack, or the stack cannot say.
 * @internal
 */
function scopeEnteredByCode() {
	// Only the async runtime asks, which runs only where `node:async_hooks` (and so `runInAsyncScope`) exists.
	/* v8 ignore if */
	if (RUN_IN_ASYNC_SCOPE === null) return true;
	const read = readStack(runtime_siteCount, { limit: 1, skip: RUN_IN_ASYNC_SCOPE });
	// A read that cannot be trusted (the stack settings fixed in place where no realm of slothlet's own can be made) can
	// happen, and counts as entered by code; the suite cannot make a realm fail to be made.
	/* v8 ignore if */
	if (read === null) return true;
	return read.value !== 0;
}

/**
 * Whether every frame of the stack is the host's plain code: no frame is a file an instance built a leaf from or loaded as
 * its own (a tagged import, a CommonJS file), a package's file, or evaluated code. Told by the same walk that tells the
 * host's call (see {@link hostStartedByNames}), for every instance alive, from the scripts on the stack alone. False
 * whenever a frame cannot be told that way, where the full read decides.
 * @param {Function} skip - The function asking, whose frame and the frames it called are left out of the read.
 * @returns {boolean} True when nothing but the host's code (and slothlet's and Node's own) is on the stack.
 * @internal
 */
function onlyHostCode(skip) {
	const sites = readSitesFrom(skip);
	if (sites === null) return false;
	placementStamp();
	for (let ofIndex = 0, ofList = mapValues(LIVE_INSTANCES); ofIndex < ofList.length; ofIndex++) {
		const slothlet = WeakRefMethods.deref(ofList[ofIndex]);
		if (!slothlet) continue;
		const instanceID = slothlet.instanceID;
		const files = runtime_siteMemo(instanceID);
		for (let index = 0; index < sites.length; index++)
			if (runtime_siteClass(sites[index], files, instanceID, slothlet) === SITE_TOLD) return false;
	}
	return true;
}

/**
 * Whether the async resource being made now is the one Node makes for a `queueMicrotask()` callback: Node's own code
 * makes it, below the call that queued the callback. A type string says nothing, as any code can pass `"Microtask"` as
 * the type of a resource of its own, and code that runs in a `queueMicrotask()` or `process.nextTick()` callback has Node's
 * queue frames below it. So the walk goes from the inside: past slothlet's own frames and Node's `async_hooks`, the first
 * frame left decides, and it must be Node's own `queueMicrotask()` in its queue file.
 * @returns {boolean} True for Node's own microtask resource; false for any other, and where the stack cannot be read.
 * @internal
 */
function microtaskMadeByNode() {
	const read = readStack(stackSites, { limit: 16, skip: microtaskMadeByNode });
	const sites = read !== null && "value" in read ? read.value : null;
	if (!Arrays.isArray(sites)) return false;
	for (let index = 0; index < sites.length; index++) {
		const name = sites[index].getFileName?.();
		if (name === "node:internal/async_hooks" || name === "node:async_hooks") continue;
		const path = runtime_loadedPath(sites[index]);
		// A file of slothlet's own, whose script is the file's own code: code compiled under its name is no frame of it.
		if (path !== null && isFrameworkPath(path) && !runtime_siteForeign(sites[index], path)) continue;
		return name === "node:internal/process/task_queues" && sites[index].getFunctionName?.() === "queueMicrotask";
	}
	return false;
}

/**
 * V8's `prepareStackTrace` hook for {@link scopeEnteredByCode}: how many call sites were collected.
 * @param {Error} _error - The error being captured.
 * @param {Array<object>} callSites - V8 call sites.
 * @returns {number} Their count.
 * @private
 */
function runtime_siteCount(_error, callSites) {
	return callSites.length;
}

/**
 * The definer of the code doing an access while no call runs, read from frames already captured (see
 * {@link frameDefiner}).
 * @param {Iterable<object> & {truncated: boolean}} frames - The frames.
 * @param {string|null} running - The instance whose flow is running, when something names one.
 * @param {{ranOut: boolean}|null} [trace=null] - Told `ranOut` when the capture ended before the walk could say: it went
 *   past the last frame with nothing decided, or placing the code on its leaf needed frames past the last one.
 * @param {boolean} [withCallers=true] - Whether to work out the definer's `callers`, which a caller that reads only the definer's
 *   own leaf leaves out (the walk over the frames further out is the costly part).
 * @returns {{wrapper: object, callers: Array<object>}|{leaves: Array<object>, callers: Array<object>}|{unplaced: true, shared?: true}|null} The definer.
 * @private
 */
function runtime_definerAt(frames, running, trace = null, withCallers = true) {
	let index = -1;
	// The helper file of an instance the innermost code runs in, while the walk looks for the leaf that called it.
	let helper = null;
	for (const frame of framesOf(runtime_walkOf(frames))) {
		index++;
		if (isFrameworkPath(frame.path) && !frame.evaluated) continue;
		// A helper's code with no leaf's code calling it (the helper's function handed out as it is): the modules of the
		// files that import it stand for it, all of them.
		if (frame.async || isRunnerFrame(frame)) return helper ? (runtime_leafOfHelper(helper) ?? null) : null;
		// With no permission system on, nothing is refused: such code runs as plain JavaScript (#726).
		if (frame.evaluated) return runtime_anyInstanceChecks() ? { unplaced: true } : null;
		// Code at an instance's file running in a script slothlet does not recognise as the file's (code compiled under
		// its name, or a copy whose record is gone): it names a module's file, so it is no host's code either (#597).
		if (isForeignScript(frame)) return runtime_anyInstanceChecks() ? { unplaced: true, foreign: true } : null;
		// An untagged frame at an ES module file an instance loaded under its tag runs in another module of the file (a raw
		// `import` of it by a module, the host or a package), which slothlet loaded for no leaf: code no one accounts for,
		// as frame placement reads it inside a call (#691).
		if (runtime_isUntaggedCopy(frame)) return { unplaced: true };
		// A leaf's file an api file loaded itself runs as a helper file of that api file's, below.
		const copy = runtime_leafFileCopyOf(frame) !== null;
		const leaves = copy ? null : runtime_leavesAtFrame(frame, running);
		if (leaves === null) {
			if (!copy && runtime_isInstanceFile(frame.path)) return { unplaced: true, shared: true };
			// A helper file of an instance that is no api file (one a leaf imports): its code runs for the leaf whose code
			// called it, so the walk goes on outward to the first frame of a leaf's file.
			const owner = runtime_helperOwner(frame, helper?.slothlet ?? null);
			if (owner) {
				helper ??= owner;
				continue;
			}
			// A leaf's file an api file imported itself, in a browser, where nothing records which api file that was: it is
			// no one's code, and is refused rather than taken for the page's.
			if (copy && !isNode && !helper) return runtime_anyInstanceChecks() ? { unplaced: true } : null;
			// The host's code, or a package's, called it: no leaf did.
			return helper ? (runtime_leafOfHelper(helper) ?? null) : null;
		}
		if (helper) {
			// The leaf's file has to import the helper, or the helper is some other module's and cannot be placed.
			const imports = runtime_importsHelper(helper, leaves);
			if (!imports) return runtime_checksPermissions(helper.slothlet) ? { unplaced: true } : { wrapper: leaves[0], callers: [] };
		}
		const narrowed = runtime_narrowToLeaf(
			leaves,
			frame,
			trace === null ? runtime_framesAfter(frames, index) : runtime_watchEnd(runtime_framesAfter(frames, index), trace)
		);
		// The leaves whose code is further out on the stack ran this code: with no call to say who the caller is,
		// they are its callers, so a module running another's code from a timer of its own does not count as the host.
		const callers =
			withCallers && runtime_anyInstanceChecks()
				? filterList(runtime_outerCallers(frames, index), (caller) => !ArrayMethods.includes(narrowed, caller))
				: [];
		return narrowed.length === 1 ? { wrapper: narrowed[0], callers } : { leaves: narrowed, callers };
	}
	// The walk went past the last frame with nothing decided: a capture that ended says nothing of who the code is.
	if (trace !== null) trace.ranOut = true;
	return helper ? (runtime_leafOfHelper(helper) ?? null) : null;
}

/**
 * Frames as they are, told when a walk reads past the last of them (see {@link runtime_definerAt}): the frames of a walk
 * stepped with the functions taken at load, as {@link runtime_framesAfter} steps its own.
 * @param {Iterable<object>} frames - The frames.
 * @param {{ranOut: boolean}} trace - Set `ranOut` when the walk reaches the end.
 * @returns {Iterable<object>} The same frames.
 * @private
 */
function runtime_watchEnd(frames, trace) {
	return generatorSteps(runtime_framesWatched(frames, trace));
}

/**
 * The frames of a walk, then the mark that the walk reached their end (see {@link runtime_watchEnd}).
 * @param {Iterable<object>} frames - The frames.
 * @param {{ranOut: boolean}} trace - Set `ranOut` when the walk reaches the end.
 * @returns {Generator<object>} The frames.
 * @private
 */
function* runtime_framesWatched(frames, trace) {
	for (const frame of framesOf(frames)) yield frame;
	trace.ranOut = true;
}

/**
 * Whether the instance's loader imported a leaf's file under the query a frame's location carries (see
 * {@link runtime_leavesAtLocation}). A loader that keeps no such record (a stand-in) says yes.
 * @param {object} wrapper - The leaf.
 * @param {string} location - The frame's location.
 * @returns {boolean} True when it did.
 * @private
 */
function runtime_importedUnder(wrapper, location) {
	// The loader of the node's own tree: a run that rebuilt its copy imported the files under queries of its own.
	const slothlet = wrapper.____slothlet;
	const loader = typeof slothlet?._nodeLoader === "function" ? slothlet._nodeLoader(wrapper) : slothlet?.processors?.loader;
	if (typeof loader?.importedUnderQuery !== "function") return true;
	const at = StringMethods.indexOf(location, "?");
	if (at === -1) return false;
	const query = regExpReplace(/#.*$/, StringMethods.slice(location, at + 1), "");
	if (loader.importedUnderQuery(wrapper.____slothletInternal.filePath, query)) return true;
	// A lazy folder's node keeps the folder as its path while its function's code runs from the file it was written in.
	const sourceFile = WeakMapMethods.get(LEAF_SOURCE_FILES, wrapper);
	return sourceFile !== undefined && loader.importedUnderQuery(sourceFile, query);
}

/**
 * The load of an instance's file whose own code is running now, before any node stands for it: the file of the nearest
 * frame that is not slothlet's own or Node's, or the file an import is being resolved for, among the files the
 * instance's loader is loading (see `Loader#loadingFile`). Its top-level code runs as its module path (S4).
 * @param {object} slothlet - The instance.
 * @param {string|null} [importer=null] - The importing file's URL, for an import being resolved as the file links.
 * @returns {{path: string, moduleID: string|null, paths: ReadonlyArray<string>|null}|null} The load, or null.
 * @internal
 */
function runtime_loadingFileRunning(slothlet, importer = null) {
	const loader = slothlet?.processors?.loader;
	if (typeof loader?.loadingFile !== "function") return null;
	if (importer !== null) return loader.loadingFile(toComparablePath(importer), runtime_frameModuleTag(importer));
	for (const frame of framesOf(runtime_captureFrames(24))) {
		if ((isFrameworkPath(frame.path) && !frame.evaluated) || StringMethods.startsWith(frame.path, "node:")) continue;
		if (frame.evaluated || isForeignScript(frame)) return null;
		return runtime_frameLoad(slothlet, loader, frame);
	}
	return null;
}

/**
 * The load of an instance's file a frame's code is the top level of (see {@link runtime_loadingFileRunning}), or null.
 * Another instance's copy of a file is never this instance's load, whatever module id it carries.
 * @param {object} slothlet - The instance.
 * @param {object} loader - The instance's loader.
 * @param {{path: string, line: string, hash?: string|null, key?: string|null}} frame - The frame.
 * @param {boolean} [helperTopLevelOnly=false] - Count a helper file's frame only while it runs the helper's own top
 *   level (see {@link runtime_frameIsFileLevel}), not a function of the helper's.
 * @returns {{path: string, moduleID: string|null, paths: ReadonlyArray<string>|null}|null} The load, or null.
 * @private
 */
function runtime_frameLoad(slothlet, loader, frame, helperTopLevelOnly = false) {
	const tag = runtime_frameInstanceTag(frame.line);
	// Another instance's copy of the file, which may carry the same module id: never this instance's load.
	if (tag !== null && tag !== slothlet.instanceID) return null;
	const load = loader.loadingFile(frame.path, runtime_frameModuleTag(frame.line), frame.line);
	if (load !== null || tag === null) return load;
	// A helper's function, run by whoever called it, is not its file evaluating (see runtime_frameIsFileLevel).
	if (helperTopLevelOnly && runtime_frameIsFileLevel(frame) === false) return null;
	return runtime_loadingHelper(slothlet, frame.path);
}

/**
 * Whether a frame runs its file's own top-level code rather than a function of the file's: V8 names no function for
 * a module's top level, and puts its enclosing position at the start of the file, on its first line (column 1, or no
 * column where a module runner compiled the file inside a function of its own). Null when the frame carries no
 * enclosing position (a stack read as text), and it cannot be told.
 * @param {{head: string, enclosingLine?: number|null, enclosingColumn?: number|null}} frame - The frame.
 * @returns {boolean|null} Whether it does, or null.
 * @private
 */
function runtime_frameIsFileLevel(frame) {
	if (!frame.enclosingLine) return null;
	if (RegExpMethods.exec(/^at (?:async )?$/, frame.head) === null) return false;
	return frame.enclosingLine === 1 && (!frame.enclosingColumn || frame.enclosingColumn === 1);
}

/**
 * The load of an instance's file whose own top-level code makes the access running now (#1716): as
 * {@link runtime_loadingFileRunning} reads it, except that a package's code, a host file's or a helper file's between
 * that code and the access acts for the code that called it, as it does for code a file starts while it loads (see
 * {@link runtime_topLevelRunning}): the file's own code calling a package is the file's, and so is a package's code
 * resumed past an `await` the file's code is waiting on. The walk passes such frames however many there are. Code of a
 * leaf's file, or another instance's file, stops the walk, and so does a call slothlet entered (a leaf the host added, whose function may be a
 * package's): that code is not the file's top level. So does a leaf's own function, called as it is while a node stands
 * for the leaf (an earlier copy's, kept across a reload of its module): it is a call of that leaf. One of a copy a full
 * reload replaced is answered as the load with that leaf's path alone, since no node of the next copy need stand yet. A copy of a file loading now that this instance loaded before a
 * full reload (an earlier id of the instance's) is the file's code too: its load is answered, as a reload keeps the
 * instance and the replaced copy's code its definer's standing. A helper file's function is code acting for its caller;
 * only its own top level, as it first evaluates, runs as the files importing it. The load is marked `fileLevel` when the frame
 * found runs the file's own top-level code, which no call it was handed to is running, and carries the call that started
 * the flow the code runs in, where the runtime recorded one (`starter`).
 * @param {object} slothlet - The instance.
 * @returns {{path: string|null, moduleID: string|null, paths: ReadonlyArray<string>|null, fileLevel?: boolean, starter?: object|null}|null} The
 *   load, or null.
 * @internal
 */
function runtime_loadingFileCalling(slothlet) {
	const loader = slothlet?.processors?.loader;
	if (typeof loader?.loadingFile !== "function") return null;
	const decide = (frames) => {
		// The file whose replaced copy (an earlier id of the instance's) the walk passed.
		let replaced = null;
		// The leaf whose own function runs the access, when one that stands does: a call of that leaf however it was reached.
		let leaf = null;
		let index = -1;
		// Which flow the code runs in, and the load of this instance that started the flow.
		const flow = slothlet.contextManager?.loadFlow?.();
		const started = flow ? loader.loadOfRecord(flow.record) : null;
		const starter = flow?.starter ?? null;
		// Whether the walk passed code that only waits for the code running, any code but slothlet's, and slothlet's beneath it.
		let waited = false;
		let outside = false;
		let entered = false;
		for (const frame of framesOf(frames)) {
			index++;
			// Code past an async frame waits for the code running, and may not have started it: the host's own flow is the
			// host's though the file awaits its promise. Which flow this is, the runtime recorded; where it records none (a
			// browser), the file waiting is taken for its maker.
			if (frame.async && !waited) {
				waited = true;
				if (flow === null || (flow !== undefined && started === null)) return null;
			}
			if (isFrameworkPath(frame.path)) {
				// A call slothlet entered is running: the code above it is that call's, not the file's top level.
				if (frame.enter) return null;
				if (outside && !waited) entered = true;
				continue;
			}
			if (StringMethods.startsWith(frame.path, "node:")) continue;
			if (frame.evaluated || isForeignScript(frame)) return null;
			outside = true;
			const tag = runtime_frameInstanceTag(frame.line);
			if (tag !== null && tag !== slothlet.instanceID) {
				// Code of a copy a full reload replaced is the file's own only where the file's next load calls it.
				if (!runtime_sameRun(tag, slothlet.instanceID) || (replaced !== null && replaced !== frame.path)) return null;
				replaced = frame.path;
				leaf ??= runtime_standingLeafAt(slothlet, frame, frames, index) ?? runtime_replacedLeafAt(slothlet, frame, frames, index);
				continue;
			}
			const load = runtime_frameLoad(slothlet, loader, frame, true);
			if (load === null) {
				if (!runtime_frameActsForCaller(slothlet, frame)) return null;
				continue;
			}
			// Work another loading file started, which this one only awaits, is that file's.
			if (started !== null && load !== started && replaced === null && !runtime_importedBy(slothlet, load.path, started.path))
				return { ...started, entry: started, fileLevel: flow.asked, starter };
			if (replaced !== null && !runtime_isLoadsFile(slothlet, load, replaced)) return null;
			const fileLevel = runtime_frameIsFileLevel(frame) === true;
			if (!fileLevel) leaf ??= runtime_standingLeafAt(slothlet, frame, frames, index);
			if (leaf !== null && !ArrayMethods.includes(load.paths ?? [], String(leaf.____slothletInternal.apiPath ?? ""))) {
				// A leaf's own function of the copy a full reload replaced is a call of that leaf, whether or not a node stands
				// for it now (a lazy tree builds none until the file has loaded).
				if (replaced === null) return null;
				return { ...load, entry: load, paths: [String(leaf.____slothletInternal.apiPath ?? "")], fileLevel, starter };
			}
			// The file's own top level made the access: no call it was handed to is running it. Where it only waits for the code
			// running, a call the file made may have started that code: the calls the flow names count then, unless the flow
			// still names the one the load was asked for in.
			return { ...load, entry: load, fileLevel: fileLevel && (!waited || flow === undefined || flow.asked), starter };
		}
		if (frames.truncated) return undefined;
		// No code the stack shows tells whose the flow is (work started by a loading file that nothing awaits yet, a timer's
		// callback): it is the file's whose load started it, unless slothlet called the code itself.
		if (started === null || !outside || entered || replaced !== null) return null;
		return { ...started, entry: started, fileLevel: flow.asked, starter };
	};
	const near = decide(runtime_captureFrames(48));
	if (near !== undefined) return near;
	const far = decide(runtime_captureFrames(FAR_FRAMES));
	if (far !== undefined) return far;
	return decide(runtime_captureFrames(ALL_FRAMES)) ?? null;
}

/**
 * Whether a file is loaded as part of another's load, which imports it, directly or through other files (#742).
 * @param {object} slothlet - The instance.
 * @param {string} path - The file, in comparable form.
 * @param {string} importer - The other file.
 * @returns {boolean} True when it is.
 * @private
 */
function runtime_importedBy(slothlet, path, importer) {
	const graph = runtime_ladderGraph(slothlet.instanceID);
	const seen = setFrom([path]);
	const queue = [path];
	while (queue.length && SetMethods.size(seen) <= PACKAGE_WALK) {
		const importers = MapMethods.get(graph, ArrayMethods.pop(queue));
		if (importers === undefined) continue;
		for (const by of setValues(importers)) {
			if (by === importer) return true;
			if (SetMethods.has(seen, by)) continue;
			SetMethods.add(seen, by);
			listPush(queue, by);
		}
	}
	return false;
}

/**
 * The callers standing for the files an instance is loading, by load and by path (see {@link runtime_loadCallers}).
 * @type {WeakMap<object, Map<string, object>>}
 * @private
 */
const LOAD_CALLERS = new WeakMap();

/**
 * Who a loading file's top level runs as, one caller for each path it can run as: a caller with the path, the file and the
 * module of the load, before any node stands for the file, and the file's node from then on. It is one of slothlet's
 * callers, so a check takes it as it takes a node; its module is not gone while the file loads, though the module may not
 * be registered yet (see `ApiManager#isRemovedCaller`).
 * @param {object} slothlet - The instance.
 * @param {{path: string|null, moduleID: string|null, paths: ReadonlyArray<string>|null, entry?: object, importedBy?: Array<object>}} load - The load.
 * @returns {Array<object>} The callers, empty when the load's paths are not known.
 * @private
 */
function runtime_loadCallers(slothlet, load) {
	const found = [];
	if (load.importedBy !== undefined) {
		for (let i = 0; i < load.importedBy.length; i++) {
			const by = load.importedBy[i];
			const callers = WeakSetMethods.has(trustedRootOwn.genuineWrappers, by) ? [by] : runtime_loadCallers(slothlet, by);
			for (let c = 0; c < callers.length; c++) if (!ArrayMethods.includes(found, callers[c])) listPush(found, callers[c]);
		}
		return found;
	}
	const entry = load.entry ?? load;
	const paths = load.paths ?? [];
	let callers = WeakMapMethods.get(LOAD_CALLERS, entry);
	if (callers === undefined) WeakMapMethods.set(LOAD_CALLERS, entry, (callers = new Map()));
	for (let i = 0; i < paths.length; i++) {
		let caller = MapMethods.get(callers, paths[i]);
		if (caller === undefined) MapMethods.set(callers, paths[i], (caller = runtime_loadCaller(slothlet, entry, paths[i])));
		listPush(found, caller);
	}
	return found;
}

/**
 * One caller of a load (see {@link runtime_loadCallers}).
 * @param {object} slothlet - The instance.
 * @param {{path: string, moduleID: string|null}} entry - The load.
 * @param {string} apiPath - The path.
 * @returns {object} The caller.
 * @private
 */
function runtime_loadCaller(slothlet, entry, apiPath) {
	const own = Objects.freeze({
		__proto__: null,
		apiPath,
		filePath: entry.path,
		moduleID: entry.moduleID,
		incarnation: slothlet.handlers?.apiManager?.incarnationOf?.(entry.moduleID),
		loading: () => slothlet.processors?.loader?.runsLoad?.(entry) === true
	});
	let node = null;
	const standing = () => {
		if (node !== null || own.loading()) return node;
		const leaves = runtime_leavesAtFile(slothlet, entry.path, null, entry.moduleID || null);
		if (!leaves.length) return null;
		const at = moduleNodeResolver(slothlet, apiPath);
		if (at && WeakSetMethods.has(trustedRootOwn.genuineWrappers, at) && !runtime_isGone(at)) return (node = at);
		const module = runtime_fileModuleOf(leaves);
		if (module.length === 1) node = module[0];
		return node;
	};
	const caller = Objects.freeze({
		__proto__: null,
		____slothlet: slothlet,
		get ____slothletInternal() {
			return standing()?.____slothletInternal ?? own;
		},
		// What a handler the file registered while it loaded is handed, as its node hands it from then on.
		___ownArguments: (list) => standing()?.___ownArguments(list) ?? list,
		___ownInstances: (list) => standing()?.___ownInstances(list) ?? list
	});
	WeakSetMethods.add(trustedRootOwn.genuineWrappers, caller);
	return caller;
}

/**
 * Who is running while an instance loads a file, when it is that file's own top-level code (#1716): the load's callers, with
 * the calls the code runs inside as its ceiling, or no caller, unresolved, for a load whose paths are not known. Null when
 * no loading file's top level is running, which the instance's loader answers alone while it loads nothing.
 * @param {object|null|undefined} slothlet - The instance.
 * @param {function(): (object|undefined)} told - Who the flow names, asked only for a load's code.
 * @returns {{currentWrapper: object|null, ceiling?: object|ReadonlyArray<object>, unresolved?: boolean}|null} The identity.
 * @internal
 */
function runtime_loadingIdentity(slothlet, told) {
	if (slothlet?.processors?.loader?.isLoading?.() !== true) return null;
	const load = runtime_loadingFileCalling(slothlet);
	if (load === null) return null;
	const callers = runtime_loadCallers(slothlet, load);
	if (!callers.length) return { currentWrapper: null, unresolved: true };
	const others = copyList(callers, 1);
	// The file's own top-level code runs inside no call it was handed to, whatever caller the flow names for it. A node
	// built from the loading file itself (a reload's earlier node) stands for the file, and is left out.
	if (load.fileLevel !== true) {
		const flow = told();
		let inside = [];
		if (flow?.currentWrapper) inside = concatLists([flow.currentWrapper], identityCeilings(flow));
		else if (flow?.unaccounted && flow.inCallOf) inside = [flow.inCallOf];
		if (load.starter)
			inside = concatLists(
				inside,
				[load.starter.wrapper],
				identityCeilings({ currentWrapper: load.starter.wrapper, ceiling: load.starter.ceiling })
			);
		for (let i = 0; i < inside.length; i++) {
			const node = inside[i];
			if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, node)) continue;
			const { filePath, apiPath } = node.____slothletInternal;
			const nodePath = String(apiPath ?? "");
			if (filePath != null && toComparablePath(filePath) === load.path) continue;
			if (ArrayMethods.some(load.paths, (path) => nodePath === path || StringMethods.startsWith(nodePath, `${path}.`))) continue;
			listPush(others, node);
		}
	}
	return { currentWrapper: callers[0], ceiling: others.length ? Reflect.apply(combineCeilings, undefined, others) : undefined };
}

/**
 * The leaf whose own function a frame of a loading file runs, while a node stands for it (one a reload has not replaced
 * yet): placed as {@link runtime_definerAt} places code run while no call runs, by the source range that holds the frame
 * or a frame of the file that called it. Null for the file's code outside every leaf's function.
 * @param {object} slothlet - The instance.
 * @param {object} frame - The frame.
 * @param {Iterable<object>} frames - The capture the frame is of.
 * @param {number} index - The frame's index in it.
 * @returns {object|null} The leaf.
 * @private
 */
function runtime_standingLeafAt(slothlet, frame, frames, index) {
	const leaves = runtime_leavesAtFrame(frame, slothlet.instanceID);
	if (leaves === null) return null;
	const source = runtime_sourceOf(frame.path, frame);
	return source === null ? null : runtime_leafAround(leaves, source, frame, runtime_framesAfter(frames, index));
}

/**
 * Whether a frame's code acts for the code that called it (see {@link runtime_loadingFileCalling}): a helper file of the
 * instance's (one an api file imports, whose code runs for whoever called it), or a package's or a host file's (no
 * instance tags its file, and no running instance built a leaf from it).
 * @param {object} slothlet - The instance.
 * @param {{path: string, line: string}} frame - The frame.
 * @returns {boolean} True when it does.
 * @private
 */
function runtime_frameActsForCaller(slothlet, frame) {
	if (runtime_leavesAt(slothlet, frame).length) return false;
	if (runtime_helperOwner(frame, slothlet)) return true;
	return runtime_frameInstanceTag(frame.line) === null && !runtime_isInstanceFile(frame.path);
}

/**
 * A helper file of an instance's being evaluated for the first time, during the load of a file that imports it: the
 * paths of every api file importing it, directly or through other helpers, as the import record has them (#742). An
 * importing file still loading answers its load's paths (see `Loader#loadingFile`), one already built its module path.
 * Null when any importer cannot be named, or the helper has none.
 * @param {object} slothlet - The instance.
 * @param {string} helperPath - The helper's file, in comparable form.
 * @returns {{path: string, moduleID: null, paths: ReadonlyArray<string>}|null} The paths it runs as, or null.
 * @private
 */
function runtime_loadingHelper(slothlet, helperPath) {
	const graph = runtime_ladderGraph(slothlet.instanceID);
	const loader = slothlet.processors.loader;
	const paths = new Set();
	const seen = setFrom([helperPath]);
	const queue = [helperPath];
	let anyLoading = false;
	// Who the helper's top level runs as: each importing file's load, or its module's node once built.
	const importedBy = [];
	while (queue.length) {
		const importers = MapMethods.get(graph, ArrayMethods.pop(queue));
		if (!(importers == null ? undefined : SetMethods.size(importers))) return null;
		for (const importer of setValues(importers)) {
			if (SetMethods.has(seen, importer)) continue;
			SetMethods.add(seen, importer);
			const load = loader.loadingFile(importer);
			if (load) {
				if (!load.paths?.length) return null;
				anyLoading = true;
				listPush(importedBy, load);
				for (let index = 0; index < load.paths.length; index++) SetMethods.add(paths, load.paths[index]);
				continue;
			}
			const leaves = runtime_leavesAtFile(slothlet, importer, null, null);
			if (leaves.length) {
				const module = runtime_fileModuleOf(leaves);
				if (module.length !== 1) return null;
				SetMethods.add(paths, String(module[0].____slothletInternal.apiPath ?? ""));
				listPush(importedBy, module[0]);
				continue;
			}
			// Another helper: the files importing it stand for it in turn.
			if (SetMethods.size(seen) > PACKAGE_WALK) return null;
			listPush(queue, importer);
		}
	}
	// A helper evaluating for the first time is evaluated inside a load of a file importing it.
	return anyLoading && SetMethods.size(paths)
		? { path: helperPath, moduleID: null, paths: Objects.freeze(setToArray(paths)), importedBy }
		: null;
}

/**
 * Whether a frame carrying no instance tag runs at an ES module file a running instance with its permission system on
 * built leaves from (see {@link runtime_definerAt}). In Node, and under a vite runner, slothlet loads each such file
 * under the instance's tag; a CommonJS file runs under its plain path, and is told by its script instead.
 * @param {{path: string, line: string}} frame - A frame.
 * @returns {boolean} True for another module of the file.
 * @private
 */
function runtime_isUntaggedCopy(frame) {
	if (!isNode || runtime_frameInstanceTag(frame.line)) return false;
	// A CommonJS file's script names the scope that loaded it: it is told by that, never taken for a copy of an ES module's.
	if (runtime_scopeOf(frame, false) !== null) return false;
	for (let ofIndex = 0, ofList = mapValues(LIVE_INSTANCES); ofIndex < ofList.length; ofIndex++) {
		const reference = ofList[ofIndex];
		const slothlet = WeakRefMethods.deref(reference);
		if (!slothlet || !runtime_checksPermissions(slothlet) || !runtime_instanceRuns(slothlet)) continue;
		if (SetMethods.has(runtime_commonJSLocations(slothlet.instanceID), frame.path)) continue;
		if (ArrayMethods.some(runtime_leavesAtFile(slothlet, frame.path, null, null), (wrapper) => wrapper.____slothletInternal.moduleID))
			return true;
	}
	return false;
}

/**
 * Hold code that picked up after an `await` with no call of its own to the rules of every module of its instance, in a
 * runtime that cannot tell which call started it (the live runtime). A module's call can start an async function and
 * return without awaiting it: the async runtime's store carries that call into the function's flow, so its rules hold
 * the code however long it runs. The live runtime reads who is calling from the calls in flight, and once the call
 * that started the flow has returned no frame says which module that was. Unless the flow is the host's own (the host's
 * code is what awaits it), any module could have started it, so every one of them has to allow what the code does,
 * along with its definer: with nothing denied the code runs as before, and it is refused where one of them would be.
 * Code the host or a package calls synchronously, and a callback Node runs (a timer's, an event's), have their caller's
 * frames below and are left as they are.
 * @param {object|null} definer - The definer {@link runtime_definerAt} read.
 * @param {Iterable<object> & {truncated: boolean}} frames - The frames it read.
 * @returns {object|null} The definer, with every module of its instance among its callers when it is held to them.
 * @private
 */
function runtime_holdDetachedJob(definer, frames) {
	if (!definer?.callers) return definer;
	const slothlet = (definer.wrapper ?? definer.leaves[0]).____slothlet;
	// Only a runtime that says it cannot carry a call into a flow it started (the live runtime) needs it.
	if (slothlet?.contextManager?.carriesFlowCaller !== false || !runtime_checksPermissions(slothlet)) return definer;
	// A flow the host started itself (its own call into the api, awaited in its own code) stays the host's: the
	// hooks carry that past the awaits, where the stack cannot — a reaction that resumes with no awaiting frame
	// below it would otherwise read as one any module could have started (docs/PERMISSIONS.md, "A flow no call
	// waits for").
	if (slothlet.contextManager.runningFlowHostStarted?.() === true) return definer;
	// The module call that started the flow, where the runtime could record it (Node's promise hooks): it holds the
	// flow whoever awaits it, as the async runtime's store does.
	const starter = slothlet.contextManager.runningFlowStarter?.() ?? null;
	const started =
		starter && WeakSetMethods.has(trustedRootOwn.genuineWrappers, starter.wrapper) && starter.wrapper.____slothlet === slothlet
			? concatLists([starter.wrapper], ceilingMembers(starter.ceiling ?? null))
			: [];
	const letGo = runtime_jobLetGo(frames, slothlet);
	if (!letGo && !started.length) return definer;
	return {
		...definer,
		callers: setToArray(setFrom(concatLists(definer.callers, started, letGo ? runtime_instanceLeaves(slothlet) : [])))
	};
}

/**
 * Whether the job running is code of an instance's own that picked up after an `await` (or as a promise reaction) in a
 * flow that may be a module's: the outermost frame of its synchronous part is a module's or a helper file's, with
 * nothing below it but the engine's microtask runner (not slothlet's own code, which began a job it runs), and the
 * innermost flow awaiting it, if any, is no code of the host's own. A frame of the host's or a package's below it, or Node's own code that ran it (a timer, an emitter), says
 * it was called; the host's code awaiting it says the flow is the host's. Read further out when the frames read were
 * cut off first, and taken to be a module's flow when even that is cut off.
 * @param {Iterable<object> & {truncated: boolean}} frames - The frames.
 * @param {object} slothlet - The instance the code belongs to.
 * @returns {boolean} True when it may be a module's flow.
 * @private
 */
function runtime_jobLetGo(frames, slothlet) {
	// Whether a frame is code of the instance's own, or code no one can be named for.
	const instanceCode = (frame) =>
		frame.evaluated ||
		isForeignScript(frame) ||
		runtime_isInstanceFile(frame.path) ||
		runtime_leavesAtFrame(frame, null, false) !== null ||
		runtime_helperOwner(frame) !== null;
	const read = (list) => {
		// Whether the outermost frame of the synchronous part read so far is the instance's own code.
		let outermostOwn = false;
		let syncEnded = false;
		for (const frame of framesOf(list)) {
			if (!syncEnded) {
				// Slothlet's own code running the instance's (a trap it reads while it builds or settles something) began
				// the job: it is no flow a module let go of.
				if (isFrameworkPath(frame.path) && !frame.evaluated) {
					if (!frame.async) {
						outermostOwn = false;
						continue;
					}
				}
				if (frame.async || isRunnerFrame(frame)) {
					// A timer's callback is called by Node's timers; a resumed function and a reaction by the microtask runner.
					if (!outermostOwn || frame.path === "node:internal/timers") return false;
					syncEnded = true;
				} else {
					outermostOwn = !StringMethods.startsWith(frame.path, "node:") && instanceCode(frame);
					continue;
				}
			}
			// The flows awaiting it: the innermost one that is someone's code says whose flow this is.
			if (!frame.async || !frame.path || StringMethods.startsWith(frame.path, "node:") || (isFrameworkPath(frame.path) && !frame.evaluated))
				continue;
			if (instanceCode(frame)) return true;
			// A package a module loaded awaits it for that module; any other file's code is the host's.
			return SetMethods.size(runtime_packageImportingLeaves(slothlet, frame.path)) > 0;
		}
		return list.truncated ? undefined : syncEnded || outermostOwn;
	};
	return read(frames) ?? read(runtime_captureFrames(FAR_FRAMES)) ?? true;
}

/**
 * Every leaf of an instance its frames could name: the leaves built from its files and still in its tree.
 * @param {object} slothlet - The instance.
 * @returns {Array<object>} The leaves.
 * @private
 */
function runtime_instanceLeaves(slothlet) {
	const leaves = new Set();
	for (let ofIndex = 0, ofList = mapValues(WeakMapMethods.get(LEAF_FILES, slothlet)); ofIndex < ofList.length; ofIndex++) {
		const held = ofList[ofIndex];
		for (const reference of mapKeys(held.all)) {
			const wrapper = WeakRefMethods.deref(reference);
			if (wrapper && !runtime_isGone(wrapper)) SetMethods.add(leaves, wrapper);
		}
	}
	return setToArray(leaves);
}

/**
 * The api file a helper copy's frame was loaded for (see {@link runtime_frameImporterTag}), when the instance's own
 * record of imports bears it out: the copy's URL is text any code can write (an `import()` naming another api file),
 * so the name stands only when that api file imports the helper's file, directly or through other helpers, as the
 * resolve hook recorded it. Null for a frame that names none, or one the record does not bear out; the frame is then
 * read as a helper loaded once per instance is.
 * @param {string} family - The instance ID the frame carries.
 * @param {{path: string, line: string}} frame - The frame.
 * @returns {{path: string, mount: string|null}|null} The api file in comparable form and its mount, or null.
 * @private
 */
function runtime_helperCopyOf(family, frame) {
	const loadedFor = runtime_frameImporterTag(frame.line);
	if (!loadedFor || loadedFor.path === frame.path) return null;
	const graph = runtime_importGraph(family);
	const seen = setFrom([frame.path]);
	const queue = [frame.path];
	while (queue.length && SetMethods.size(seen) <= PACKAGE_WALK) {
		for (const importer of setValues(MapMethods.get(graph, ArrayMethods.pop(queue)))) {
			if (importer === loadedFor.path) return loadedFor;
			if (SetMethods.has(seen, importer)) continue;
			SetMethods.add(seen, importer);
			listPush(queue, importer);
		}
	}
	return null;
}

/**
 * The CommonJS scope a frame's script was loaded for: the instance ID, and the mount, whose copy of the file ran it. A
 * CommonJS file runs under its plain path, so its location names no copy; the scope's loader sealed each copy's source
 * with a value of its own, and the script's hash names it. Null for a frame carrying an instance tag, for a script no
 * scope loaded, and for a scope of another copy of slothlet's instance. A leaf's own load is answered when `helper` is
 * false, a helper file's load when it is true.
 * @param {{line: string, hash?: string|null, key?: string|null, evaluated?: boolean}} frame - A frame.
 * @param {boolean} helper - Whether the frame's script is a helper load rather than a leaf's own.
 * @returns {{instance: string, mount: string|null, helper: boolean}|null} The scope.
 * @private
 */
function runtime_scopeOf(frame, helper) {
	if (!isNode || frame.evaluated || !frame.hash || !frame.key || runtime_frameInstanceTag(frame.line)) return null;
	const scope = loadedScriptLookup(frame.key, frame.hash).scope;
	return scope && scope.helper === helper && SetMethods.has(REGISTERED_INSTANCES, scope.instance) ? scope : null;
}

/**
 * The running instance whose helper file a frame runs in: a file loaded under the instance's import tag, or one of its
 * CommonJS files, that no leaf was built from. Null for a CommonJS file more than one running instance loads.
 * @param {{path: string, line: string, evaluated?: boolean}} frame - The frame.
 * @param {object|null} [only=null] - Answer for this instance alone.
 * @returns {{slothlet: object, path: string, importer: {path: string, mount: string|null}|null}|null} The instance
 *   and the helper's file, with the api file the copy was loaded for when its frame names one, or null.
 * @private
 */
function runtime_helperOwner(frame, only = null) {
	if (frame.evaluated || StringMethods.startsWith(frame.path, "node:")) return null;
	const tag = runtime_frameInstanceTag(frame.line);
	// A CommonJS helper file's script names the scope whose copy it is; with none, the instances that load the file are all it could be.
	const scope = tag ? null : runtime_scopeOf(frame, true);
	let found = null;
	for (const ofEntry of mapEntries(LIVE_INSTANCES)) {
		const id = ofEntry[0],
			reference = ofEntry[1];
		const slothlet = WeakRefMethods.deref(reference);
		if (!slothlet || (only && slothlet !== only) || !runtime_instanceRuns(slothlet)) continue;
		if (tag ? id !== tag : scope ? id !== scope.instance : !SetMethods.has(runtime_commonJSLocations(id), frame.path)) continue;
		// A leaf's file is a helper only where an api file of the instance loaded it itself.
		if (runtime_leavesAtFile(slothlet, frame.path, null, null).length && runtime_leafFileCopyOf(frame) !== slothlet) continue;
		// A helper no instance's scope loaded, and no tag names, that more than one running instance loads is no one's here.
		if (found) return null;
		// A copy loaded for one api file (`helpers: "module"`) names it.
		found = { slothlet, path: frame.path, importer: tag ? runtime_helperCopyOf(id, frame) : null };
	}
	return found;
}

/**
 * The files of an instance that import a helper file, directly or through other helpers, as the instance's resolve
 * hook recorded them. For a copy of the helper loaded for one api file (`helpers: "module"`), that api file.
 * @param {{slothlet: object, path: string, importer?: {path: string, mount: string|null}|null}} helper - The helper.
 * @returns {Set<string>} The importing files, in comparable form, the helper's own included.
 * @private
 */
function runtime_helperImporters(helper) {
	// A copy loaded for one api file is that file's alone, whoever else imports the helper's file.
	if (helper.importer) return setFrom([helper.path, helper.importer.path]);
	const graph = runtime_importGraph(helper.slothlet.instanceID);
	const seen = setFrom([helper.path]);
	const queue = [helper.path];
	while (queue.length && SetMethods.size(seen) <= PACKAGE_WALK) {
		for (const importer of setValues(MapMethods.get(graph, ArrayMethods.pop(queue)))) {
			if (SetMethods.has(seen, importer)) continue;
			SetMethods.add(seen, importer);
			listPush(queue, importer);
		}
	}
	return seen;
}

/**
 * Whether the file some leaves were built from imports a helper file, directly or through other helpers. A helper
 * whose imports were not recorded (a loader slothlet's hook does not see) is taken as imported by the leaf whose code
 * called it.
 * @param {{slothlet: object, path: string}} helper - The helper.
 * @param {Array<object>} leaves - The leaves of the calling file.
 * @returns {boolean} True when it does.
 * @private
 */
function runtime_importsHelper(helper, leaves) {
	if (leaves[0]?.____slothlet !== helper.slothlet) return false;
	const importers = runtime_helperImporters(helper);
	if (SetMethods.size(importers) === 1) return true;
	const mount = helper.importer?.mount ?? null;
	return ArrayMethods.some(leaves, (leaf) => {
		const filePath = leaf.____slothletInternal.filePath;
		if (!filePath || (mount && leaf.____slothletInternal.moduleID !== mount)) return false;
		if (SetMethods.has(importers, toComparablePath(filePath)) || SetMethods.has(importers, runtime_realComparablePath(filePath)))
			return true;
		// A leaf run from another location (a TypeScript leaf's compiled copy) is named by it.
		for (const location of setValues(runtime_importedLocations(leaf, filePath))) if (SetMethods.has(importers, location)) return true;
		return false;
	});
}

/**
 * Whether a function a leaf hands out is written in a leaf's own file and in no helper file of its instance (#726), as
 * far as the sources the loader recorded say. Such a function is told by its frames when it runs, so one stand-in of it
 * serves every leaf of its module; any other (a helper file's own function, a bound or native function, one whose
 * source cannot be found) is handed out per leaf, each stand-in recording the leaf that handed it out. A class is one
 * value whoever hands it out. Decided from the function's text and the recorded sources alone: nothing of the function
 * runs.
 * @param {Function} fn - The function.
 * @param {Array<object>} leaves - The wrappers of the leaves that handed it out.
 * @returns {boolean} True when one stand-in serves every leaf.
 * @internal
 * @example
 * isLeafFileFunction(fn, [first, owner]); // false for a function written in a helper file
 */
function isLeafFileFunction(fn, leaves) {
	let own;
	try {
		own = functionSource(fn);
	} catch {
		return false;
	}
	if (RegExpMethods.exec(/^class(?![\w$])/, own) !== null) return true;
	if (RegExpMethods.exec(/\{\s*\[native code\]\s*\}\s*$/, own) !== null) return false;
	let inLeaf = false;
	for (let ofIndex = 0, ofList = leaves; ofIndex < ofList.length; ofIndex++) {
		const leaf = ofList[ofIndex];
		const internal = leaf?.____slothletInternal;
		const filePath = internal?.filePath;
		const slothlet = leaf?.____slothlet;
		if (typeof filePath !== "string" || !slothlet) continue;
		const texts = [];
		const locations = setFrom([toComparablePath(filePath), runtime_realComparablePath(filePath)]);
		for (const imported of setValues(runtime_importedLocations(leaf, filePath))) SetMethods.add(locations, imported);
		for (const location of setValues(locations)) {
			if (!location) continue;
			for (
				let ofIndex = 0,
					ofList = [`${location}\u0000${slothlet.instanceID ?? ""}\u0000${internal.moduleID ?? ""}`, `${location}\u0000\u0000`];
				ofIndex < ofList.length;
				ofIndex++
			) {
				const key = ofList[ofIndex];
				const text = loadedScriptText(key, null);
				if (typeof text === "string") listPush(texts, text);
			}
		}
		// Nothing recorded for the file (a loader slothlet's hook does not see): the file as it can be read.
		if (!texts.length && isNode && !StringMethods.startsWith(filePath, "synthetic:")) {
			const source = runtime_sourceOf(filePath);
			if (source) listPush(texts, source.text);
		}
		if (ArrayMethods.some(texts, (text) => StringMethods.includes(text, own))) {
			inLeaf = true;
			break;
		}
	}
	if (!inLeaf) return false;
	// The same text in a helper file of the instance: the function may be the helper's.
	for (let ofIndex = 0, ofList = leaves; ofIndex < ofList.length; ofIndex++) {
		const leaf = ofList[ofIndex];
		const slothlet = leaf.____slothlet;
		const family = slothlet?.instanceID;
		if (!family) continue;
		for (const file of setValues(runtime_importGraphEntry(family).files)) {
			if (RegExpMethods.exec(/\.(?:json|node|wasm)$/i, file) !== null || runtime_leavesAtFile(slothlet, file, null, null).length) continue;
			// As recorded when the helper loaded; where the hook recorded nothing, the file as it can be read. A helper
			// whose source cannot be found may hold the function.
			const text =
				loadedScriptText(`${file}\u0000${family}\u0000`, null) ??
				loadedScriptText(`${file}\u0000\u0000`, null) ??
				(isNode ? runtime_sourceOf(file)?.text : undefined);
			if (typeof text !== "string" || StringMethods.includes(text, own)) return false;
		}
	}
	return true;
}

/**
 * The modules of the api files that import a helper file, directly or through other helpers: for each such file, the
 * file's own node (see {@link runtime_fileModuleOf}), or every leaf built from it where no node was built for the file.
 * @param {{slothlet: object, path: string}} helper - The helper.
 * @returns {Array<object>} The modules' wrappers, none when no api file is recorded as importing it.
 * @private
 */
function runtime_helperModules(helper) {
	const modules = new Set();
	for (const file of setValues(runtime_helperImporters(helper))) {
		// The helper's own file stands for nothing: a leaf's file an api file loaded itself is held to that api file alone.
		if (file === helper.path) continue;
		const leaves = runtime_leavesAtFile(helper.slothlet, file, null, helper.importer?.mount ?? null);
		if (!leaves.length) continue;
		for (let ofIndex = 0, ofList = runtime_fileModuleOf(leaves); ofIndex < ofList.length; ofIndex++) {
			const module = ofList[ofIndex];
			SetMethods.add(modules, module);
		}
	}
	return setToArray(modules);
}

/**
 * The definer of a helper file's code that no leaf's code called (#726): a helper file has no leaf of its own, so only
 * the files importing it can stand for it. With one api file importing the helper, that file's module. With several,
 * nothing on the stack says which of them the code runs for, so it is held to every one of them: the first is the
 * definer and the others come as its `callers`, which have to be allowed as well. Undefined when no api file is
 * recorded as importing it. With the permission system off nothing is checked, and the first gives the code its context.
 * @param {{slothlet: object, path: string}} helper - The helper.
 * @returns {{wrapper: object, callers: Array<object>}|undefined} The definer.
 * @private
 */
function runtime_leafOfHelper(helper) {
	const unpacked1 = runtime_helperModules(helper),
		first = unpacked1[0],
		others = copyList(unpacked1, 1);
	if (!first) return undefined;
	return { wrapper: first, callers: runtime_checksPermissions(helper.slothlet) ? others : [] };
}

/**
 * The answer for a helper file's own code running inside a call whose leaf does not import the helper (#726): a
 * function of the helper's that reached the call by some route (handed out by a leaf that imports it, then handed in).
 * It is the code of the modules whose api files import the helper, all of them, under the call it runs inside, what
 * that call runs under and the calls that handed code down. Null when the frame is no helper file of the call's
 * instance, or no api file is recorded as importing it.
 * @param {{wrapper: object, ceiling?: object|ReadonlyArray<object>|null}} record - The call the code runs inside.
 * @param {{path: string, line: string}} frame - The code's frame.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|null} The answer.
 * @private
 */
function runtime_helperAnswer(record, frame) {
	const helper = runtime_helperOwner(frame, record.wrapper.____slothlet);
	if (!helper) return null;
	const unpacked2 = runtime_helperModules(helper),
		first = unpacked2[0],
		others = copyList(unpacked2, 1);
	if (!first) return null;
	return {
		wrapper: first,
		ceiling: Reflect.apply(combineCeilings, undefined, concatLists([record.wrapper, record.ceiling, supplierChainCeiling(record)], others))
	};
}

/**
 * Whether a file is one some running instance whose permission system is on built a leaf from.
 * @param {string} path - Comparable path.
 * @returns {boolean} True when one did.
 * @private
 */
function runtime_isInstanceFile(path) {
	for (let ofIndex = 0, ofList = mapValues(LIVE_INSTANCES); ofIndex < ofList.length; ofIndex++) {
		const reference = ofList[ofIndex];
		const slothlet = WeakRefMethods.deref(reference);
		if (
			slothlet &&
			runtime_checksPermissions(slothlet) &&
			runtime_instanceRuns(slothlet) &&
			runtime_leavesAtFile(slothlet, path, null, null).length
		)
			return true;
	}
	return false;
}

/**
 * Whether some running instance's permission system is on: only such an instance refuses code whose definer cannot be
 * told (#726).
 * @returns {boolean} True when one is.
 * @private
 */
function runtime_anyInstanceChecks() {
	for (let ofIndex = 0, ofList = mapValues(LIVE_INSTANCES); ofIndex < ofList.length; ofIndex++) {
		const reference = ofList[ofIndex];
		const slothlet = WeakRefMethods.deref(reference);
		if (slothlet && runtime_checksPermissions(slothlet) && runtime_instanceRuns(slothlet)) return true;
	}
	return false;
}

/**
 * Whether a call is read for another module's code running inside it whatever it was handed (#597): while the
 * permission system of its instance is on and its `provenance` is not turned off.
 * @param {{wrapper: object}|null|undefined} record - The call.
 * @returns {boolean} True when it is.
 * @private
 */
function runtime_guardsForeignCode(record) {
	const slothlet = record?.wrapper?.____slothlet;
	return Boolean(slothlet?.handlers?.permissionManager?.isEnabled?.() && slothlet.config?.permissions?.caller?.provenance !== false);
}

/**
 * Each instance's leaves by the file they were built from, in comparable form (and real path, when a symlink makes
 * it differ), held weakly: who wrote code running from a file, found from a frame (#597). A file's entry is
 * `{all, byModule, byWrapper}`: `all` holds every wrapper in registration order, each reference keyed by the moduleID its
 * wrapper was built under, and `byModule` holds the same references by that moduleID, so a query naming a mount
 * reads its module's set alone instead of scanning the file's every wrapper, and a dead reference dropped from
 * `all` reads its module from `all` itself instead of sweeping the buckets (#936). `byWrapper` holds each wrapper's reference, so
 * registering a wrapper the file already indexes is a lookup, not a scan.
 * @type {WeakMap<object, Map<string, {all: Map<WeakRef<object>, string|null>, byModule: Map<string|null, Set<WeakRef<object>>>, byWrapper: WeakMap<object, WeakRef<object>>}>>}
 * @private
 */
const LEAF_FILES = new WeakMap();

/**
 * The file a wrapper is indexed at when it is not the wrapper's own `filePath` (see {@link registerLeafFile}): a lazy
 * folder's node, whose function's code runs from the folder's file.
 * @type {WeakMap<object, string>}
 * @private
 */
const LEAF_SOURCE_FILES = new WeakMap();

/**
 * The references each wrapper holds in the {@link LEAF_FILES} index, by the location each one was indexed at. A
 * reload or a remove drops the wrappers it replaced out of the index at that point (see
 * {@link releaseLeafFileRefs}), and the references are found here without a sweep over the file entries (#1236).
 * @type {WeakMap<object, Map<string, WeakRef<object>>>}
 * @private
 */
const LEAF_FILE_REFERENCES = new WeakMap();

/**
 * The record a wrapper is registered with (see {@link registerLeafFileCollected}), which the finalizer prunes from: the
 * instance it belongs to, held weakly so a dying instance's index is not held for the callback, and the wrapper's
 * reference record in the index (see {@link LEAF_FILE_REFERENCES}).
 * @typedef {object} LeafFileCollectedHeld
 * @property {WeakRef<object>} instance - The instance the wrapper belongs to.
 * @property {Map<string, WeakRef<object>>} references - The wrapper's reference record.
 * @private
 */

/**
 * Prunes a collected wrapper's index references (see {@link LEAF_FILE_REFERENCES}): the fallback for a wrapper a
 * reload or a remove let go of on a path {@link releaseLeafFileRefs} does not cover — the GC frees the wrapper, and
 * the reference it still holds in a file entry goes with it, the way {@link pruneDeadLeafRefs} sweeps dead ones, but
 * without the sweep (#1236). The held record names the instance weakly, so a dying instance's index is not held for
 * the callback: nothing of it survives to prune.
 * @param {LeafFileCollectedHeld} held - The record the wrapper was registered with.
 * @returns {void}
 * @private
 */
function pruneCollectedLeafFileRef(held) {
	placementEpoch++;
	const slothlet = WeakRefMethods.deref(held.instance);
	if (!slothlet) return;
	const files = WeakMapMethods.get(LEAF_FILES, slothlet);
	if (!files) return;
	for (const ofEntry of mapEntries(held.references)) {
		const entry = MapMethods.get(files, ofEntry[0]);
		if (!entry) continue;
		dropDeadLeafRef(entry, ofEntry[1]);
		if (MapMethods.size(entry.all) === 0) MapMethods.delete(files, ofEntry[0]);
	}
}

/**
 * The finalizer of the file index (see {@link pruneCollectedLeafFileRef}), when the engine has one. A wrapper is
 * registered once for its indexing life (see {@link registerLeafFileCollected}) and unregistered when the tree
 * releases it (see {@link dropLeafFileReferences}), so the callback only fires for a wrapper the GC frees while some
 * path still had it indexed.
 * @type {FinalizationRegistry<LeafFileCollectedHeld>|null}
 * @private
 */
const LEAF_FILE_COLLECTED = typeof FinalizationRegistry === "function" ? new FinalizationRegistry(pruneCollectedLeafFileRef) : null;

/**
 * Registers a wrapper's file-index record with the finalizer (see {@link LEAF_FILE_COLLECTED}), once for the
 * wrapper's indexing life: the record map every registration writes into is the one the finalizer prunes from, so a
 * later location needs no registration of its own. The wrapper is the unregister token, so releasing it (see
 * {@link dropLeafFileReferences}) takes the registration out and the finalizer never fires for a wrapper the tree
 * released on purpose.
 * @param {object} wrapper - The wrapper registered.
 * @param {object} slothlet - The instance the wrapper belongs to.
 * @param {Map<string, WeakRef<object>>} recorded - The wrapper's reference record.
 * @returns {void}
 * @private
 *
 * @example
 * registerLeafFileCollected(wrapper, slothlet, recorded);
 */
function registerLeafFileCollected(wrapper, slothlet, recorded) {
	if (LEAF_FILE_COLLECTED === null) return;
	FinalizationRegistryMethods.register(LEAF_FILE_COLLECTED, wrapper, { instance: new WeakRef(slothlet), references: recorded }, wrapper);
}

/**
 * Index a wrapper by the file it was built from (see {@link LEAF_FILES}).
 * @param {object} wrapper - A genuine wrapper.
 * @param {string} [at] - The file to index it at, when it is not the wrapper's own `filePath`: a lazy folder whose only
 *   file is its function is built with the folder as its path, while the function's code runs from the file.
 * @returns {void}
 * @internal
 */
function registerLeafFile(wrapper, at = undefined) {
	placementEpoch++;
	const filePath = at ?? wrapper?.____slothletInternal?.filePath;
	const slothlet = wrapper?.____slothlet;
	if (!filePath || !slothlet || typeof WeakRef !== "function") return;
	if (
		slothlet.instanceID &&
		!(MapMethods.get(LIVE_INSTANCES, slothlet.instanceID) == null
			? undefined
			: WeakRefMethods.deref(MapMethods.get(LIVE_INSTANCES, slothlet.instanceID)))
	) {
		MapMethods.set(LIVE_INSTANCES, slothlet.instanceID, new WeakRef(slothlet));
		SetMethods.add(REGISTERED_INSTANCES, slothlet.instanceID);
		placementEpoch++;
	}
	let files = WeakMapMethods.get(LEAF_FILES, slothlet);
	if (!files) WeakMapMethods.set(LEAF_FILES, slothlet, (files = new Map()));
	if (at !== undefined) WeakMapMethods.set(LEAF_SOURCE_FILES, wrapper, at);
	const reference = new WeakRef(wrapper);
	// The file itself, and where its code actually runs from when that is another file: a TypeScript leaf runs from
	// the compiled copy slothlet wrote for it, so that copy's frames are the leaf's.
	const locations = setFrom([toComparablePath(filePath), runtime_realComparablePath(filePath)]);
	for (const imported of setValues(runtime_importedLocations(wrapper, filePath))) SetMethods.add(locations, imported);
	let paths = WeakMapMethods.get(LEAF_FILE_PATHS, slothlet);
	if (!paths) WeakMapMethods.set(LEAF_FILE_PATHS, slothlet, (paths = new Map()));
	const internal = wrapper.____slothletInternal;
	const record = { apiPath: String(internal.apiPath ?? ""), root: runtime_moduleRootPath([wrapper]), moduleID: internal.moduleID ?? null };
	for (const location of setValues(locations)) {
		if (!location) continue;
		let held = MapMethods.get(files, location);
		if (!held) MapMethods.set(files, location, (held = { all: new Map(), byModule: new Map(), byWrapper: new WeakMap() }));
		// A node indexed at its file already is not indexed twice (#1182): a lazy node registers when it materializes
		// at its file, after its construction built it file-less, and a second reference would hand the same leaf to
		// the file's readers twice.
		// The file entry's own wrapper-to-reference map answers it without a scan of every wrapper at the file (#936).
		const existing = WeakMapMethods.get(held.byWrapper, wrapper);
		const indexed = existing !== undefined;
		if (indexed) {
			// The reference the wrapper already holds at this location is the one a later release takes out
			// (see LEAF_FILE_REFERENCES): note it under this location, as a first registration here would.
			let known = WeakMapMethods.get(LEAF_FILE_REFERENCES, wrapper);
			if (!known) {
				WeakMapMethods.set(LEAF_FILE_REFERENCES, wrapper, (known = new Map()));
				registerLeafFileCollected(wrapper, slothlet, known);
			}
			MapMethods.set(known, location, existing);
		}
		if (indexed) continue;
		let recorded = WeakMapMethods.get(LEAF_FILE_REFERENCES, wrapper);
		if (!recorded) {
			WeakMapMethods.set(LEAF_FILE_REFERENCES, wrapper, (recorded = new Map()));
			registerLeafFileCollected(wrapper, slothlet, recorded);
		}
		MapMethods.set(recorded, location, reference);
		const moduleID = internal.moduleID ?? null;
		MapMethods.set(held.all, reference, moduleID);
		WeakMapMethods.set(held.byWrapper, wrapper, reference);
		// The module's own set: a query naming the mount reads it instead of scanning the file's every wrapper
		// (#936). The moduleID is fixed at the wrapper's build (see unified-wrapper's internal state), so the set
		// never goes stale, and the order within it is the file-wide set's order for that module. `all` keys each
		// reference by the same moduleID, so a dead reference dropped from `all` finds its bucket without a sweep.
		let bucket = MapMethods.get(held.byModule, moduleID);
		if (!bucket) MapMethods.set(held.byModule, moduleID, (bucket = new Set()));
		SetMethods.add(bucket, reference);
		let known = MapMethods.get(paths, location);
		if (!known) MapMethods.set(paths, location, (known = new Map()));
		MapMethods.set(known, record.apiPath + "\0" + (record.moduleID ?? ""), record);
	}
}

/**
 * Take a wrapper's references out of the {@link LEAF_FILES} index, wherever they were indexed (see
 * {@link LEAF_FILE_REFERENCES}). The module buckets go with them (see {@link dropDeadLeafRef}, which a live
 * reference leaves the same way a dead one goes), and a file entry left holding nothing goes with its last one.
 * @param {object} wrapper - The wrapper released.
 * @returns {void}
 * @internal
 *
 * @example
 * dropLeafFileReferences(replacedWrapper);
 */
function dropLeafFileReferences(wrapper) {
	placementEpoch++;
	const slothlet = wrapper?.____slothlet;
	if (!slothlet) return;
	const files = WeakMapMethods.get(LEAF_FILES, slothlet);
	const recorded = WeakMapMethods.get(LEAF_FILE_REFERENCES, wrapper);
	if (!files || !recorded) return;
	for (const ofEntry of mapEntries(recorded)) {
		const held = MapMethods.get(files, ofEntry[0]);
		if (!held) continue;
		dropDeadLeafRef(held, ofEntry[1]);
		if (MapMethods.size(held.all) === 0) MapMethods.delete(files, ofEntry[0]);
	}
	// The finalizer's registration goes with the release: the tree took the wrapper's references out itself, so the
	// fallback has nothing left to prune, and a later GC must not fire the callback for it (see
	// registerLeafFileCollected, whose token this unregister removes).
	if (LEAF_FILE_COLLECTED !== null) FinalizationRegistryMethods.unregister(LEAF_FILE_COLLECTED, wrapper);
	WeakMapMethods.delete(LEAF_FILE_REFERENCES, wrapper);
}

/**
 * Let go of a released wrapper's index references (see {@link dropLeafFileReferences}) while the permission system
 * is on. With it off, a removed node keeps answering as plain JavaScript does — `self` included — so its references
 * stay indexed by design (the keep-gone rule of {@link runtime_leavesAtFile}, #726); dropping them would take the
 * node's code out of where its frames are placed.
 * @param {object} wrapper - The wrapper released (a removed or replaced node).
 * @returns {void}
 * @internal
 *
 * @example
 * releaseLeafFileRefs(removedWrapper);
 */
function releaseLeafFileRefs(wrapper) {
	placementEpoch++;
	const slothlet = wrapper?.____slothlet;
	if (!slothlet || !runtime_checksPermissions(slothlet)) return;
	dropLeafFileReferences(wrapper);
}

/**
 * Each instance's api paths of the nodes built from each file, by the same locations {@link LEAF_FILES} indexes the nodes
 * at, kept as paths: the nodes go with the copy a reload or restart replaces, and in a lazy tree the copy the instance
 * has now builds the file's nodes only once something reaches them (see {@link runtime_replacedCopyLeaves}).
 * @type {WeakMap<object, Map<string, Map<string, {apiPath: string, root: string|null, moduleID: string|null}>>>}
 * @private
 */
const LEAF_FILE_PATHS = new WeakMap();

/**
 * The instance's nodes that stand now for code of a file's copy a reload or restart replaced (see
 * {@link runtime_taggedLeavesAtFile}): its nodes built from the same file, of the same mount, or, where a lazy tree has
 * not built them yet, the node at the api path one of them had, or at that file's module path.
 * @param {object} slothlet - The instance.
 * @param {string} path - The file, in comparable form.
 * @param {string|null} mount - The mount tag the code carries, or null.
 * @returns {Array<object>} The nodes.
 * @private
 */
function runtime_replacedCopyLeaves(slothlet, path, mount) {
	const current = slothlet.instanceID;
	const built = runtime_leavesAtFile(slothlet, path, current, mount);
	if (built.length) return built;
	const paths = WeakMapMethods.get(LEAF_FILE_PATHS, slothlet);
	const known = paths === undefined ? undefined : MapMethods.get(paths, path);
	if (!known) return [];
	const found = [];
	for (let ofIndex = 0, ofList = mapValues(known); ofIndex < ofList.length; ofIndex++) {
		const record = ofList[ofIndex];
		if ((record.moduleID ?? null) !== (mount ?? null)) continue;
		const candidates = [record.apiPath, record.root];
		for (let index = 0; index < candidates.length; index++) {
			const at = candidates[index];
			if (at === null) continue;
			const node = moduleNodeResolver(slothlet, at);
			if (
				!node ||
				!WeakSetMethods.has(trustedRootOwn.genuineWrappers, node) ||
				node.____slothlet !== slothlet ||
				runtime_isGone(node) ||
				runtime_builtUnder(node) !== current
			)
				continue;
			if (!ArrayMethods.includes(found, node)) listPush(found, node);
			break;
		}
	}
	return found;
}

/**
 * The live leaves of an instance a frame's code was written in: built from the frame's file, of the instance and mount
 * its import tags name when it carries them. Leaves no longer in the tree are passed over while the permission system
 * is on (see {@link runtime_leavesAtFile}).
 * @param {object} slothlet - The instance.
 * @param {{path: string, line: string}} frame - The frame.
 * @returns {Array<object>} The leaves.
 * @private
 */
function runtime_leavesAt(slothlet, frame) {
	// A leaf's file an api file loaded itself is a helper of that file's, and no leaf's.
	if (runtime_leafFileCopyOf(frame)) return [];
	const scope = runtime_frameInstanceTag(frame.line) ? null : runtime_scopeOf(frame, false);
	const { tag, mount, anyGeneration } = runtime_frameCopy(frame.line, scope);
	return runtime_leavesAtFile(slothlet, frame.path, tag, mount, false, anyGeneration);
}

/**
 * Which copy of a file a frame runs: by the tags its location carries, and, for a CommonJS file's frame, which carries
 * none, by the scope its script names, so code of a copy a reload or restart replaced is told from the current copy's as
 * an ES module's is.
 * @param {string} line - Raw text holding the location's tags.
 * @param {{instance: string, mount: string|null}|null} scope - The CommonJS scope the frame's script names (see
 *   {@link runtime_scopeOf}), or null.
 * @returns {{tag: string|null, mount: string|null, anyGeneration: boolean}} The instance and mount tags, and whether
 *   the instance tag is a scope's, whose nodes of any reload of the run answer for it.
 * @private
 */
function runtime_frameCopy(line, scope) {
	const lineTag = runtime_frameInstanceTag(line);
	return {
		tag: lineTag ?? scope?.instance ?? null,
		mount: runtime_frameModuleTag(line) ?? scope?.mount ?? null,
		anyGeneration: !lineTag && Boolean(scope)
	};
}

/**
 * What {@link runtime_leafFileCopyOf} answers for a CommonJS file's helper load that more than one running instance
 * holds a leaf of.
 * @type {object}
 * @private
 */
const UNTOLD_COPY = Objects.freeze({});

/**
 * The running instance whose api file loaded a leaf's file itself, when a frame runs in what that load evaluated: a
 * module of the file other than the one slothlet loaded the leaf from, which is a helper the api file imports, as any
 * other file it imports is (#691). An ES module's is told by its tags (the instance's, with none of the mounts the
 * instance's loader imported the file under); a CommonJS file's, which runs under its plain path, by its script, one
 * the instance's scope loaded as no leaf. The leaf's own load is never one. Null for any other frame.
 * @param {{path: string, line: string, location?: string, hash?: string|null, key?: string|null, evaluated?: boolean}} frame - A frame.
 * @returns {object|null} The instance, {@link UNTOLD_COPY} when more than one running instance could be it, or null.
 * @private
 */
function runtime_leafFileCopyOf(frame) {
	if (frame.evaluated || typeof frame.line !== "string") return null;
	if (Objects.hasOwn(frame, "leafFileCopy")) return frame.leafFileCopy;
	const found = isNode ? runtime_nodeLeafFileCopyOf(frame) : runtime_browserLeafFileCopyOf(frame);
	Objects.defineProperty(frame, "leafFileCopy", { __proto__: null, value: found, enumerable: false });
	return found;
}

/**
 * {@link runtime_leafFileCopyOf} in a browser, where no import is recorded and scripts carry no hash: a frame carrying
 * no instance tag at a leaf's file that the instance's loader imported only under its tags (an `http:`, `https:` or
 * `file:` URL always gets them). A sibling's relative import of the file resolves to its plain URL, a module of its own.
 * A leaf imported from a URL that carries no tag (a `blob:` or `data:` URL, an import-map name) runs under that URL,
 * which an import of the file by another name does not share, and is not told apart here.
 * @param {{path: string, line: string}} frame - A frame.
 * @returns {object|null} The instance, {@link UNTOLD_COPY} when more than one running instance could be it, or null.
 * @private
 */
function runtime_browserLeafFileCopyOf(frame) {
	if (runtime_frameInstanceTag(frame.line)) return null;
	let found = null;
	for (let ofIndex = 0, ofList = mapValues(LIVE_INSTANCES); ofIndex < ofList.length; ofIndex++) {
		const slothlet = WeakRefMethods.deref(ofList[ofIndex]);
		if (!slothlet || !runtime_instanceRuns(slothlet)) continue;
		const leaves = runtime_leavesAtFile(slothlet, frame.path, null, null);
		if (!leaves.length) continue;
		const tagged = ArrayMethods.every(leaves, (wrapper) => {
			const filePath = wrapper.____slothletInternal?.filePath;
			const urls = wrapper.____slothlet?.processors?.loader?.importedLocationsFor?.(filePath);
			return (
				urls != null &&
				SetMethods.size(urls) > 0 &&
				ArrayMethods.every(setToArray(urls), (url) => RegExpMethods.exec(/[?&]slothlet_instance=/, String(url)) !== null)
			);
		});
		if (!tagged) continue;
		if (found) return UNTOLD_COPY;
		found = slothlet;
	}
	return found;
}

/**
 * {@link runtime_leafFileCopyOf} under Node.
 * @param {{path: string, line: string, location?: string, hash?: string|null, key?: string|null}} frame - A frame.
 * @returns {object|null} The instance, {@link UNTOLD_COPY} when more than one running instance could be it, or null.
 * @private
 */
function runtime_nodeLeafFileCopyOf(frame) {
	let found = null;
	const tag = runtime_frameInstanceTag(frame.line);
	const helperScript = !tag && Boolean(frame.hash && frame.key && loadedScriptLookup(frame.key, frame.hash).helper);
	if (tag || helperScript) {
		for (const ofEntry of mapEntries(LIVE_INSTANCES)) {
			const id = ofEntry[0],
				reference = ofEntry[1];
			if (tag && id !== tag) continue;
			const slothlet = WeakRefMethods.deref(reference);
			if (!slothlet || !runtime_instanceRuns(slothlet)) continue;
			if (!runtime_leavesAtFile(slothlet, frame.path, null, null).length) continue;
			if (tag) {
				const location = typeof frame.location === "string" ? frame.location : null;
				if (runtime_taggedLeavesAtFile(slothlet, frame.path, tag, runtime_frameModuleTag(frame.line), location, true).length) continue;
			} else if (!SetMethods.has(runtime_commonJSLocations(id), frame.path)) continue;
			// A helper no scope's copy names, that more than one running instance loads, is no one instance's.
			if (found) {
				found = UNTOLD_COPY;
				break;
			}
			found = slothlet;
		}
	}
	return found;
}

/**
 * The leaves of an instance a frame's code at a file stands for, by the instance and mount tags the frame carries
 * (see {@link runtime_leavesAtFile}). A frame carrying a mount's tag runs in a copy slothlet's loader imported for it
 * only when the loader imported the file under that exact query: one some module wrote out for it (another parameter
 * added) is a module of its own making (#691). Code of the copy a reload or restart replaced carries the ID the
 * instance had then, and its nodes are gone with that copy: the instance's nodes built from the same file, of the same
 * mount, stand for it now, so a function that copy handed out keeps reading `self` as its definer. With the permission
 * system on that holds for a reload only: the modules a restart replaced are removed with the instance they were in,
 * and what they made has no standing (#726).
 * @param {object} slothlet - The instance.
 * @param {string} path - The file, in comparable form.
 * @param {string|null} tag - The instance tag the frame carries, or null.
 * @param {string|null} mount - The mount tag the frame carries, or null.
 * @param {string|null} location - The frame's location, query included, or null.
 * @param {boolean} runs - Whether the instance runs (see {@link runtime_instanceRuns}).
 * @param {boolean} [anyGeneration=false] - Whether the tag is a CommonJS scope's (see {@link runtime_frameCopy}).
 * @returns {Array<object>} The leaves.
 * @private
 */
function runtime_taggedLeavesAtFile(slothlet, path, tag, mount, location, runs, anyGeneration = false) {
	let leaves = runtime_leavesAtFile(slothlet, path, tag, mount, false, anyGeneration);
	if (mount && location !== null) leaves = filterList(leaves, (wrapper) => runtime_importedUnder(wrapper, location));
	const current = slothlet.instanceID;
	if (leaves.length || !tag || !runs || current === tag) return leaves;
	// The nodes a restart replaced stand for it: they have no standing, so what the code does through `self` is refused
	// as their code (see ApiManager#isRestartReplaced), never taken for the host's or for a copy no leaf accounts for.
	// The loader that imported their files went with them, so the query is not held to its record: placing code on
	// nodes with no standing grants it nothing.
	if (runtime_checksPermissions(slothlet) && !runtime_sameRun(current, tag)) return runtime_leavesAtFile(slothlet, path, tag, mount, true);
	return runtime_replacedCopyLeaves(slothlet, path, mount);
}

/**
 * Whether two instance IDs are generations of one run: a reload keeps the ID the instance started with, a restart does not.
 * @param {string} built - One ID.
 * @param {string} instance - The other.
 * @returns {boolean} True when they are.
 * @private
 */
function runtime_sameRun(built, instance) {
	return splitText(String(built), "_reload_")[0] === splitText(String(instance), "_reload_")[0];
}

/**
 * The leaves of an instance built from a file, of the instance and mount given when they are (see
 * {@link runtime_leavesAt}): with its permission system on, only those still in the tree.
 * @param {object} slothlet - The instance.
 * @param {string} path - The file, in comparable form.
 * @param {string|null} instance - The instance tag the code carries, or null.
 * @param {string|null} mount - The mount tag the code carries, or null.
 * @param {boolean} [restartReplaced=false] - Whether the nodes a restart replaced are the ones asked for.
 * @param {boolean} [anyGeneration=false] - Whether nodes built under any reload of the instance's run answer for it.
 * @returns {Array<object>} The leaves.
 * @private
 */
function runtime_leavesAtFile(slothlet, path, instance, mount, restartReplaced = false, anyGeneration = false) {
	const files = WeakMapMethods.get(LEAF_FILES, slothlet);
	const held = files == null ? undefined : MapMethods.get(files, path);
	if (!held) return [];
	// A mount names one module, and every wrapper is indexed by the moduleID it was built under (see registerLeafFile):
	// a lookup for a mount reads only that module's set instead of every wrapper ever registered at the file — a file
	// of a tree built by many modules otherwise pays a scan over all of them per query (#936). The set keeps the
	// registration order, so the leaves come out in the order the file-wide scan would give them.
	const heldSet = mount ? MapMethods.get(held.byModule, mount) : held.all;
	if (!heldSet) return [];
	const leaves = [];
	// A removed node keeps its place while the permission system is off: nothing is checked, and what it made runs as plain
	// JavaScript, `self` included (#726). The nodes a restart replaced are given only when asked for (see
	// runtime_taggedLeavesAtFile), and then alone: the code they stand for is refused through them.
	const keepGone = restartReplaced || !runtime_checksPermissions(slothlet);
	const references = heldSet === held.all ? mapKeysToArray(held.all) : setToArray(heldSet);
	for (let ofIndex = 0; ofIndex < references.length; ofIndex++) {
		const reference = references[ofIndex];
		const wrapper = WeakRefMethods.deref(reference);
		if (!wrapper) {
			dropDeadLeafRef(held, reference);
			continue;
		}
		if (runtime_isGone(wrapper) && !keepGone) continue;
		// A node a restart replaced has no standing while the permission system is on, as a removed one has none: it
		// stands for nothing but code carrying the ID it was built under (see runtime_taggedLeavesAtFile).
		if (restartReplaced !== (slothlet.handlers?.apiManager?.isRestartReplaced?.(wrapper) === true)) continue;
		// The tag is the ID the node was built under: code of a copy a reload replaced carries the ID the instance had then.
		// A CommonJS scope names the generation its copy was loaded by, but the nodes of that generation are held weakly: which
		// of them are left is the collector's choice, so every generation of the instance answers, the current tree's among them.
		if (instance && !(anyGeneration ? runtime_sameRun(runtime_builtUnder(wrapper), instance) : runtime_builtUnder(wrapper) === instance))
			continue;
		if (mount && wrapper.____slothletInternal.moduleID !== mount) continue;
		// Code carrying the instance's tag but no mount's runs in the copy a raw `import` of the leaf's file loads (#691):
		// a module of its own, which slothlet loaded for no leaf, as frame placement reads it inside a call.
		if (instance && !mount && wrapper.____slothletInternal.moduleID) continue;
		listPush(leaves, wrapper);
	}
	return leaves;
}

/**
 * Every live node of an instance built from a file (see {@link registerLeafFile}): the file's own node and every node
 * of its values, for a checkpoint of what the file exports (see `helpers/run-snapshot`).
 * @param {object} slothlet - The instance.
 * @param {string} filePath - The file.
 * @returns {object[]} The nodes' wrappers.
 * @private
 */
function fileNodes(slothlet, filePath) {
	const files = WeakMapMethods.get(LEAF_FILES, slothlet);
	const held = files === undefined || !filePath ? undefined : MapMethods.get(files, toComparablePath(filePath));
	const nodes = [];
	if (held === undefined) return nodes;
	for (const reference of mapKeys(held.all)) {
		const wrapper = WeakRefMethods.deref(reference);
		if (wrapper === undefined) dropDeadLeafRef(held, reference);
		else listPush(nodes, wrapper);
	}
	return nodes;
}

/**
 * The functions of an instance's leaves that copies a full reload replaced held, by the leaf (its api path and module): what
 * tells a leaf's own function, kept past the reload, from the rest of the file's code once no node stands for it. A leaf's
 * newest few sources each, wherever each copy ran from, as the sources of its file are kept (see `SCRIPTS_PER_KEY` in
 * `helpers/instance-imports`), until the instance shuts down (see {@link releaseModuleLoads}).
 * @type {WeakMap<object, Map<string, Array<{____slothletInternal: object, text: string}>>>}
 */
const REPLACED_LEAVES = new WeakMap();

/**
 * Note the functions of an instance's leaves before a full reload replaces them (see {@link REPLACED_LEAVES}).
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 *
 * @example
 * keepReplacedLeaves(slothlet);
 */
function keepReplacedLeaves(slothlet) {
	const files = WeakMapMethods.get(LEAF_FILES, slothlet);
	if (files === undefined || !runtime_checksPermissions(slothlet)) return;
	let kept = WeakMapMethods.get(REPLACED_LEAVES, slothlet);
	if (kept === undefined) WeakMapMethods.set(REPLACED_LEAVES, slothlet, (kept = new Map()));
	for (const held of mapValues(files)) {
		for (const reference of mapKeys(held.all)) {
			const internal = WeakRefMethods.deref(reference)?.____slothletInternal;
			if (typeof internal?.impl !== "function") continue;
			const { apiPath, exportPath } = internal;
			const moduleID = internal.moduleID || null;
			const text = functionSource(internal.impl);
			const key = `${apiPath}\u0000${moduleID ?? ""}`;
			const known = MapMethods.get(kept, key) ?? [];
			const leaf = filterList(known, (other) => other.text === text)[0] ?? {
				____slothletInternal: { apiPath, moduleID, exportPath },
				text
			};
			const others = filterList(known, (other) => other !== leaf);
			listPush(others, leaf);
			MapMethods.set(kept, key, others.length > SCRIPTS_PER_KEY ? copyList(others, -SCRIPTS_PER_KEY) : others);
		}
	}
}

/**
 * The leaf whose own function a frame of a copy a full reload replaced runs, by what the copy's leaves held (see
 * {@link REPLACED_LEAVES}): read where no node stands for the copy.
 * @param {object} slothlet - The instance.
 * @param {object} frame - The frame.
 * @param {Iterable<object>} frames - The capture it is in.
 * @param {number} index - Its place in it.
 * @returns {{____slothletInternal: object, text: string}|null} The leaf, or null for the file's other code.
 * @private
 */
function runtime_replacedLeafAt(slothlet, frame, frames, index) {
	const kept = WeakMapMethods.get(REPLACED_LEAVES, slothlet);
	const paths = WeakMapMethods.get(LEAF_FILE_PATHS, slothlet);
	const built = paths === undefined ? undefined : MapMethods.get(paths, frame.path);
	if (kept === undefined || built === undefined) return null;
	const source = runtime_sourceOf(frame.path, frame);
	if (source === null) return null;
	const mount = runtime_frameModuleTag(frame.line) ?? null;
	const leaves = [];
	for (let ofIndex = 0, ofList = mapValues(built); ofIndex < ofList.length; ofIndex++) {
		const { apiPath, moduleID } = ofList[ofIndex];
		if (mount !== null && moduleID !== mount) continue;
		const known = MapMethods.get(kept, `${apiPath}\u0000${moduleID ?? ""}`) ?? [];
		for (let i = 0; i < known.length; i++) listPush(leaves, known[i]);
	}
	return runtime_leafAround(leaves, source, frame, runtime_framesAfter(frames, index));
}

/**
 * Whether a location is one a loading file's code ran from: the file, or a copy a TypeScript file was compiled to, which
 * the nodes built from it were recorded at.
 * @param {object} slothlet - The instance.
 * @param {{path: string, moduleID: string|null, paths: ReadonlyArray<string>|null}} load - The load.
 * @param {string} location - The location.
 * @returns {boolean} True when it is.
 * @private
 */
function runtime_isLoadsFile(slothlet, load, location) {
	if (load.path === location) return true;
	const paths = WeakMapMethods.get(LEAF_FILE_PATHS, slothlet);
	const known = paths === undefined ? undefined : MapMethods.get(paths, location);
	if (known === undefined || !load.paths?.length) return false;
	return ArrayMethods.some(
		mapValues(known),
		(record) =>
			record.moduleID === (load.moduleID || null) &&
			ArrayMethods.some(load.paths, (at) => record.apiPath === at || StringMethods.startsWith(record.apiPath, `${at}.`))
	);
}

/**
 * Drop every dead reference the {@link LEAF_FILES} index holds — the entries a reload or restart left behind for the
 * nodes it replaced (#1041). The references are weak, so they keep nothing alive; the sets and the Maps holding them
 * are not, and a reload that never sweeps them grows both by the nodes it replaces. The {@link LEAF_FILE_PATHS}
 * records need no sweep: they are plain `{apiPath, root, moduleID}` values keyed by apiPath NUL moduleID, hold no
 * wrapper, and a re-registration overwrites the key, so they do not grow by the nodes a reload replaces.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 *
 * @example
 * pruneDeadLeafRefs(slothlet);
 */
function pruneDeadLeafRefs(slothlet) {
	const files = WeakMapMethods.get(LEAF_FILES, slothlet);
	if (files === undefined) return;
	for (const ofEntry of mapEntries(files)) {
		const held = ofEntry[1];
		for (const reference of mapKeys(held.all)) if (WeakRefMethods.deref(reference) === undefined) dropDeadLeafRef(held, reference);
		if (held.all.size === 0) MapMethods.delete(files, ofEntry[0]);
	}
}

/**
 * How many references the instance's file index holds at a file (see {@link LEAF_FILES}): the pass a query at the
 * file makes over them (see {@link runtime_leavesAtFile}). Test-facing, as stack-read's read counter is: a reload
 * or remove that leaves the wrappers it replaced indexed grows it past the nodes the tree holds (#1236).
 * @param {object} slothlet - The instance.
 * @param {string} path - The file, named as the code does; converted here the way registration does.
 * @returns {number} The references indexed at the file.
 *
 * @example
 * leafFileRegistryCount(slothlet, addFilePath); // the references the index holds at the file
 */
export function leafFileRegistryCount(slothlet, path) {
	const files = WeakMapMethods.get(LEAF_FILES, slothlet);
	if (!files) return 0;
	const held = MapMethods.get(files, toComparablePath(path));
	return held ? MapMethods.size(held.all) : 0;
}

/**
 * Drop a dead reference from a file's entry (see {@link LEAF_FILES}): `all` keys each reference by the moduleID its
 * wrapper was built under (see {@link registerLeafFile}), so the module's bucket holding it is found without a sweep
 * over the buckets, and a bucket left empty is removed with it (#936).
 * @param {{all: Map<WeakRef<object>, string|null>, byModule: Map<string|null, Set<WeakRef<object>>>}} held - The file's entry.
 * @param {WeakRef<object>} reference - The dead reference.
 * @returns {void}
 * @private
 *
 * @example
 * dropDeadLeafRef(held, reference);
 */
function dropDeadLeafRef(held, reference) {
	const moduleID = MapMethods.get(held.all, reference);
	MapMethods.delete(held.all, reference);
	// The wrapper's own entry goes with its reference (a dead reference has no wrapper left to key one).
	const wrapper = WeakRefMethods.deref(reference);
	if (wrapper !== undefined && WeakMapMethods.get(held.byWrapper, wrapper) === reference) WeakMapMethods.delete(held.byWrapper, wrapper);
	if (moduleID === undefined) return;
	const bucket = MapMethods.get(held.byModule, moduleID);
	if (!bucket) return;
	SetMethods.delete(bucket, reference);
	if (bucket.size === 0) MapMethods.delete(held.byModule, moduleID);
}

/**
 * The functions found in the copies of an instance's leaf files that a module's own import or require loaded (see
 * {@link leafOfCopy}), each with the file and the place in its exports it holds: a WeakRef of the instance, the file
 * (as {@link LEAF_FILES} keys it), and the export path joined by NUL.
 * @type {WeakMap<Function, {slothlet: WeakRef<object>, file: string, key: string}>}
 * @private
 */
const COPY_FUNCTIONS = new WeakMap();

/**
 * Per instance: what {@link runtime_indexLeafCopies} last looked at — the instance ID, how many leaf files and copies
 * there were, the size of vitest's module record — and the files whose copies could not all be read yet.
 * @type {WeakMap<object, {instanceID: string, files: number, copies: number, runner: number, pending: Set<string>}>}
 * @private
 */
const COPY_INDEX_STATES = new WeakMap();

/**
 * vitest's module record's maps, read as they are kept: the runner adds each module it evaluates to them.
 * @type {{files: Map<string, Set<object>>|null, ids: Map<string, object>|null}}
 * @private
 */
const RUNNER_MAPS = (() => {
	const files = RUNNER_MODULES ? Reflect.getOwnPropertyDescriptor(RUNNER_MODULES, "fileToModulesMap")?.value : undefined;
	const ids = RUNNER_MODULES ? Reflect.getOwnPropertyDescriptor(RUNNER_MODULES, "idToModuleMap")?.value : undefined;
	return { files: util.types.isMap?.(files) ? files : null, ids: util.types.isMap?.(ids) ? ids : null };
})();

/**
 * A data property of an object, read from its descriptor so no getter runs; undefined for an accessor or none.
 * @param {object} holder - The object.
 * @param {string} key - The key.
 * @returns {*} The value.
 * @private
 */
function runtime_dataOf(holder, key) {
	const descriptor = Reflect.getOwnPropertyDescriptor(holder, key);
	return descriptor && "value" in descriptor ? descriptor.value : undefined;
}

/**
 * The copies vitest's runner evaluated of a file for an instance (the modules whose id carries the instance's query),
 * as {@link instanceCopyExports} reports copies.
 * @param {string} instanceID - The instance.
 * @param {string} file - The file's path.
 * @returns {Array<{commonJS: boolean, value: *, runner: true}|{pending: true}>} The copies.
 * @private
 */
function runtime_runnerCopies(instanceID, file) {
	const found = [];
	const held = RUNNER_MAPS.files === null ? undefined : MapMethods.get(RUNNER_MAPS.files, file);
	if (held === undefined || !util.types.isSet?.(held)) return found;
	for (const node of setValues(held)) {
		if (node === null || typeof node !== "object" || util.types.isProxy(node)) continue;
		const id = runtime_dataOf(node, "id");
		if (typeof id !== "string") continue;
		const cut = StringMethods.indexOf(id, "?");
		if (cut === -1) continue;
		if (URLSearchParamsMethods.get(new URLSearchParams(StringMethods.slice(id, cut + 1)), "slothlet_instance") !== instanceID) continue;
		const exports = runtime_dataOf(node, "exports");
		if (runtime_dataOf(node, "evaluated") !== true || exports === null || typeof exports !== "object") listPush(found, { pending: true });
		else listPush(found, { commonJS: false, value: exports, runner: true });
	}
	return found;
}

/**
 * Record the functions one copy of a leaf file exports (see {@link COPY_FUNCTIONS}), at the export paths the loader
 * gives a node built from the file (see `ownership.indexModuleExports`): a named export at its name, the default
 * export at `default` (a CommonJS file's `module.exports`), and a function held directly by either at its key under it.
 * A function a node was built from is left to that node.
 * @param {object} slothlet - The instance.
 * @param {string} file - The file, as {@link LEAF_FILES} keys it.
 * @param {{commonJS: boolean, value: *, runner?: boolean}} copy - The copy's exports.
 * @returns {void}
 * @private
 */
function runtime_indexCopy(slothlet, file, copy) {
	const reference = new WeakRef(slothlet);
	const add = (fn, key) => {
		if (typeof fn !== "function" || trustedRootOwn.hasImplWrapper(fn, slothlet) || WeakMapMethods.has(COPY_FUNCTIONS, fn)) return;
		WeakMapMethods.set(COPY_FUNCTIONS, fn, { slothlet: reference, file, key });
	};
	const members = (holder, prefix) => {
		if (holder === null || (typeof holder !== "object" && typeof holder !== "function") || util.types.isProxy(holder)) return;
		for (let ofIndex = 0, ofList = Reflect.ownKeys(holder); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (typeof key === "string") add(runtime_dataOf(holder, key), prefix + "\u0000" + key);
		}
	};
	const value = copy.value;
	try {
		if (copy.commonJS) {
			add(value, "default");
			members(value, "default");
			return;
		}
		if (value === null || typeof value !== "object") return;
		for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (typeof key !== "string" || key === "module.exports") continue;
			const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
			let binding;
			if (descriptor && "value" in descriptor) binding = descriptor.value;
			else if (copy.runner && typeof descriptor?.get === "function") {
				// vite's module runner exposes each binding through the getter it writes for it.
				try {
					binding = Reflect.apply(descriptor.get, value, []);
				} catch {
					continue;
				}
			} else continue;
			add(binding, key);
			members(binding, key);
		}
	} catch {
		// A namespace with a binding not initialised yet holds nothing to record past it.
	}
}

/**
 * Bring an instance's {@link COPY_FUNCTIONS} up to date: when a leaf file or a copy of a file was loaded since it was
 * last done, the copies of every leaf file are read again; otherwise only the files a copy of which could not be read
 * yet are.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @private
 */
function runtime_indexLeafCopies(slothlet) {
	const files = WeakMapMethods.get(LEAF_FILES, slothlet);
	const instanceID = slothlet.instanceID;
	if (files === undefined || typeof instanceID !== "string") return;
	const counts = {
		instanceID,
		files: MapMethods.size(files),
		copies: instanceCopyCount(instanceID),
		runner: RUNNER_MAPS.ids === null ? 0 : MapMethods.size(RUNNER_MAPS.ids)
	};
	const last = WeakMapMethods.get(COPY_INDEX_STATES, slothlet);
	const unchanged =
		last !== undefined &&
		last.instanceID === counts.instanceID &&
		last.files === counts.files &&
		last.copies === counts.copies &&
		last.runner === counts.runner;
	if (unchanged && !SetMethods.size(last.pending)) return;
	const state = { ...counts, pending: new Set() };
	WeakMapMethods.set(COPY_INDEX_STATES, slothlet, state);
	for (const file of mapKeys(files)) {
		if (unchanged && !SetMethods.has(last.pending, file)) continue;
		const copies = concatLists(instanceCopyExports(instanceID, file), runtime_runnerCopies(instanceID, file));
		for (let ofIndex = 0, ofList = copies; ofIndex < ofList.length; ofIndex++) {
			const copy = ofList[ofIndex];
			if (copy.pending) SetMethods.add(state.pending, file);
			else runtime_indexCopy(slothlet, file, copy);
		}
	}
}

/**
 * The node whose leaf function a function is the copy of (option a of the hand-out rule): a module that imports or
 * requires a leaf's file itself gets a module of its own (see `propagateInstanceQuery` in `helpers/instance-imports`),
 * so the function it holds is not the one the node was built from, though it is the same export of the same file. A
 * call of it is a call of that node, wherever it is reached. Null for any other function, and for a node that is gone.
 * Reads the instance's records of the copies it loaded, so nothing of the function or the copies' code runs.
 * @param {object} slothlet - The instance.
 * @param {*} fn - The function.
 * @returns {object|null} The node's wrapper.
 * @internal
 */
function leafOfCopy(slothlet, fn) {
	if (typeof fn !== "function" || !slothlet) return null;
	runtime_indexLeafCopies(slothlet);
	const entry = WeakMapMethods.get(COPY_FUNCTIONS, fn);
	if (entry === undefined || WeakRefMethods.deref(entry.slothlet) !== slothlet) return null;
	for (let ofIndex = 0, ofList = fileNodes(slothlet, entry.file); ofIndex < ofList.length; ofIndex++) {
		const wrapper = ofList[ofIndex];
		const internal = wrapper.____slothletInternal;
		if (typeof internal?.impl !== "function" || runtime_isGone(wrapper)) continue;
		const exportPath = internal.exportPath;
		if (Arrays.isArray(exportPath) && ArrayMethods.join(mapList(exportPath, String), "\u0000") === entry.key) return wrapper;
	}
	return null;
}

/**
 * Whose code is running while no call of an instance's is (#597): the code nearest the stack's top that is not
 * slothlet's own or Node's decides. Code written in a file a module's leaves were built from is those leaves'; code of
 * the instance no leaf accounts for (a helper file of a module's, code compiled by someone) is no one's, and is refused
 * as such; anything else (the host's own code, a package's) is the host's. Read from the stack, so a function a module
 * left on an object of the host's, or on `globalThis`, is that module's whoever calls it later.
 * @param {object} slothlet - The instance.
 * @returns {Array<object>|null} The leaves whose code it is, empty for the host's, or null for code no one accounts for.
 * @internal
 */
function runtime_codeWritersOnStack(slothlet) {
	const family = slothlet.instanceID;
	const sources = [{ family, slothlet, roots: [] }];
	// In the flow of framework work the instance does as the host, the code past the frame that work runs in asked for
	// it, and the change is the work's own.
	const store = slothlet.contextManager?.als?.getStore?.();
	const hostWork = store !== undefined && WeakMapMethods.get(HOST_WORK_STORES, store) === slothlet;
	for (const frame of framesOf(runtime_captureFrames(48))) {
		if (isFrameworkPath(frame.path) && !frame.evaluated) {
			if (hostWork && runtime_isHostWorkFrame(frame)) return [];
			continue;
		}
		if (StringMethods.startsWith(frame.path, "node:")) continue;
		if (frame.evaluated || isForeignScript(frame)) return stackHoldsInstanceCode(sources) ? null : [];
		const leaves = runtime_leavesAt(slothlet, frame);
		if (leaves.length) return leaves;
		const tag = runtime_frameInstanceTag(frame.line);
		if (tag && StringMethods.startsWith(tag, splitText(String(family), "_reload_")[0])) return null;
		return [];
	}
	return [];
}

/**
 * The frames {@link runtime_foreignCodeRunning} reads first: enough to pass slothlet's own frames above an access made
 * through a view of `self` (up to 25 of them, for a data read in the live runtime) and reach the code making it.
 * @type {number}
 * @private
 */
const NEAR_FRAMES = 28;

/**
 * The frames {@link runtime_foreignCodeRunning} reads when 48 hold only slothlet's and Node's own and the stack goes on:
 * far enough for Node's own code recursing well over a hundred levels deep. Past it only the running call's own
 * code settles an access, and anything else is refused.
 * @type {number}
 * @private
 */
const FAR_FRAMES = 1024;

/**
 * The frames a capture reads when the whole stack is wanted: no budget, so the read runs to the job's start. Node's
 * own code recursing between a module's frame and a gated read can outgrow any window (a deep comparison recurses a
 * few frames a level), and the module's frame is found only on the whole stack. The engine's own stack bound keeps a
 * capture here no longer than any synchronous stack can be.
 * @type {number}
 * @private
 */
const ALL_FRAMES = 2147483647;

/**
 * The placers of single calls, by wrapper and description, so a call read again reuses its own.
 * @type {WeakMap<object, {description: object, place: Function}>}
 * @private
 */
const SINGLE_PLACERS = new WeakMap();

/**
 * Who is doing an access inside a call that was handed nothing (#597): the code nearest the access that is not
 * slothlet's own decides. Another module's leaf's code there — a function of its own it passed by a route slothlet does
 * not see, run by this call's code — runs as that leaf, with this call (and whatever it already runs under) as its
 * ceiling, so both have to be allowed; with several leaves built from its file, all of them. Code of the instance no
 * leaf accounts for (a helper file of another module), and code compiled under some location by someone (`vm`,
 * `eval`), runs as no module and is refused. The leaf's own code, that of a call it runs under as its ceiling, the host's and a package's
 * run as the leaf, as before: a module's own
 * function runs as that module, whoever calls it, so only the code doing the access matters. One read of the stack,
 * deep enough to pass slothlet's own frames above the access.
 * @param {{wrapper: object, flagged: boolean}} record - The leaf's call.
 * @param {Iterable<object>|null} [capture=null] - A capture already taken at this same point, inside slothlet's own code
 *   (the live runtime's, placing a waiting call): read in place of the first, short one. Only slothlet's own frames on
 *   top differ, and those are passed over, so it reads the same frames the short one would, a few further out at most.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}|{unaccounted: true}|null} The leaf whose code it is
 *   and its ceiling, unaccounted code, or null when the leaf's own code (or the host's) is running.
 * @private
 */
function runtime_foreignCodeRunning(record, capture = null) {
	const leaf = record.wrapper;
	const description = describeCall(leaf);
	if (!description.filePath) return null;
	const fileless = runtime_isHostObjectLeaf(leaf, description.filePath);
	const entryOf = (wrapper, call) => ({
		...describeCall(wrapper),
		currentWrapper: wrapper,
		family: runtime_builtUnder(wrapper),
		distance: 0,
		record: call
	});
	// A pinned call (a slothlet function a module read, run by another) carries the calls it runs under as its ceiling:
	// their code calling it is accounted for, held to them already.
	const ceilings = filterList(
		ceilingMembers(record.ceiling),
		(wrapper) =>
			wrapper && wrapper !== leaf && WeakSetMethods.has(trustedRootOwn.genuineWrappers, wrapper) && describeCall(wrapper).filePath
	);
	let cached = ceilings.length ? null : WeakMapMethods.get(SINGLE_PLACERS, leaf);
	if (!cached || cached.description !== description) {
		const { place } = createFramePlacer(
			concatLists(
				[entryOf(leaf, record)],
				mapList(ceilings, (wrapper) => entryOf(wrapper, null))
			)
		);
		cached = { description, place };
		if (!ceilings.length) WeakMapMethods.set(SINGLE_PLACERS, leaf, cached);
	}
	// `whole` says the capture reaches as far as the answer may need: a short first capture settles only what its own
	// frames decide, and leaves anything that reads the frames further out to the full one.
	// `sawPlain` says the walk passed a frame that is neither slothlet's own nor Node's own verified script — code of
	// someone's, or of no one's — so the window did not hold only slothlet's and Node's own frames.
	let sawPlain = false;
	const decide = (frames, whole) => {
		// Whether a builtin ran between the innermost code of anyone's (slothlet's own included) and the frames read
		// since, which are only Node's own: Node's code calling a builtin acts for no one more than the builtin does.
		let builtinSince = false;
		let index = -1;
		sawPlain = false;
		// Slothlet's own frames are passed over by their path, the script they run in, and what they enter, so they are read no further.
		for (const frame of framesOf(!Arrays.isArray(frames) && typeof frames.lean === "function" ? frames.lean() : frames)) {
			index++;
			if (isFrameworkPath(frame.path) && !frame.evaluated) {
				if (frame.enter) return null;
				builtinSince = false;
				continue;
			}
			// Reached the job's start with no code of anyone's doing the access and no call of slothlet's entered. Slothlet's
			// own code resumed there works for the call; code a builtin called from the job's start, straight or through
			// Node's own functions, runs in a chain of the engine's and Node's functions (bound built-ins a module queued,
			// say), which nobody wrote here.
			if (frame.async || isRunnerFrame(frame)) return frame.gap || builtinSince ? UNACCOUNTED_SUPPLIER : null;
			if (frame.evaluated || isForeignScript(frame)) return UNACCOUNTED_SUPPLIER;
			// Node's own code (`util.inspect` reading a value) acts for whoever called it: the next frame out decides. Only
			// Node's own scripts are passed over, told by their hash: a `node:` name is one any compiled code can take.
			if (StringMethods.startsWith(frame.path, "node:")) {
				if (runtime_isNodeScript(frame)) {
					builtinSince ||= frame.gap;
					continue;
				}
				return UNACCOUNTED_SUPPLIER;
			}
			sawPlain = true;
			const placement = cached.place(frame);
			if (placement?.matches.length) {
				return isUnverifiedCode(frame, placement) ? UNACCOUNTED_SUPPLIER : null;
			}
			if (!whole) return undefined;
			// Code of no module's folder and no instance: a file some module loaded is that module's. A package the call's
			// own code loads, and the host's own code, act for the code that called them, as Node's own code does: the next
			// frame out decides, so a function another module handed in that has a package call a node is told as that
			// module's code, with or without the package between, and the call's own code calling a package is the call's.
			// A browser cannot tell a package's frame from any other, and reads past it too. Frames of it past what is read
			// leave whose access it is unknown. Inside a leaf with no file such code is the leaf's own (#717).
			if (!placement) {
				const answer = isNode ? runtime_packageAnswer(record, frame, fileless) : null;
				if (answer === null && !fileless) continue;
				return answer;
			}
			return runtime_authorAnswer(record, frame, runtime_framesAfter(frames, index)) ?? UNACCOUNTED_SUPPLIER;
		}
		// The whole stack read without code of anyone's or a call of slothlet's: when a builtin began it, the engine's and
		// Node's own functions only.
		if (frames.truncated) return undefined;
		return frames.trailingGap || builtinSince ? UNACCOUNTED_SUPPLIER : null;
	};
	// The frame that decides is nearly always the code making the access, a few frames below slothlet's own: a short
	// capture finds it at a fraction of the cost of a full one, which is read only when the short one settles nothing.
	// Both are read at this same point, so the short one's frames are the full one's first frames, and what they decide
	// is what the full capture would decide.
	// Inside a leaf with no file, code of no module's is the leaf's own (#717).
	const isOwn = (frame) => {
		const placement = cached.place(frame);
		if (!placement) return fileless && (isNode ? runtime_packageAnswer(record, frame, fileless) === null : true);
		return ArrayMethods.some(placement.matches, (match) => match.record) && !isUnverifiedCode(frame, placement);
	};
	if (capture?.past) return runtime_ownFramePast(isOwn, capture) ? null : REFUSED_SUPPLIER;
	const near = capture ?? runtime_captureFrames(NEAR_FRAMES);
	const settled = decide(near, !near.truncated);
	if (settled !== undefined || !near.truncated) return settled ?? null;
	const full = decide(runtime_captureFrames(48), true);
	if (full !== undefined) return full;
	// Cut off inside slothlet's and Node's own frames, with the stack going on: Node's own code recursing between the
	// record's frame and the access (a deep comparison, say `util.inspect` walking a value, or Node's own deep equality)
	// can outgrow any window, and when the far window holds only slothlet's and Node's own frames the record's frame is
	// found only on the whole stack. Read on uncapped and decide on it, for every gated read that lands here: nothing of
	// the stack is reused across reads or callers, since another module's code can run inside this one's call past the
	// window (a raw closure of its own planted on a global, run by this call's code — #597), and an answer read for one
	// member is not the answer for the next. The whole stack is read to find the record's own frame, which the recursion
	// hid (#2051): when it is found — the leaf's own code is running — the access is the record's own and is settled.
	// Anything else the whole stack names — another module's code running inside the call, or code of no one's — is past
	// the depth the stack is read to for it, and is refused as the access past the read depth always was: not attributed
	// from a read no window stands behind, and not settled by a node a module read and kept either.
	// When the far window held code of someone's or of no one's (a package recursing past it, say), the window's own
	// reading stands: nothing says whose access it is, and it is refused, not taken to be the leaf's own.
	// One pass over the window's raw call sites, before any frame is converted: when every frame the window read is
	// slothlet's own (entering nothing) or a verified script of Node's own, the window's own reading decides nothing,
	// so the whole-stack read is taken without converting the window at all. The first frame that fails — the record's
	// own among them, a package's, a fake `node:` name's — is decided by the window's own reading, as before.
	// The window is read first, and the whole stack only when the window was cut off holding nothing that decides:
	// a stack that runs out inside the window, or one whose window holds a frame of someone's or of no one's, is
	// answered from the window alone, and never pays the read past it.
	const far = runtime_captureFrames(FAR_FRAMES);
	const sites = Arrays.isArray(far.callSites) ? far.callSites : null;
	if (sites) far.other = runtime_firstOther(sites, sites.length);
	if (!far.truncated || !sites || far.other < FAR_FRAMES) {
		const farAnswer = decide(far, true);
		if (farAnswer !== undefined) return farAnswer;
		if (sawPlain) return REFUSED_SUPPLIER;
	}
	if (!sites) return runtime_ownFramePast(isOwn, null) ? null : REFUSED_SUPPLIER;
	const all = runtime_captureFrames(ALL_FRAMES);
	// The window's pass read the stack's first frames already, and the whole stack holds the same frames innermost
	// first: the pass's answer for them is this read's too, so the pass goes on over the whole stack from there,
	// and no raw site is gone over twice.
	all.scanned = far.other;
	return runtime_ownFramePast(isOwn, all) ? null : REFUSED_SUPPLIER;
}

/**
 * The stack read past the far window, when the code a reader asks about began it (#2051): past the far window only
 * the record's own frame settles the access, never a call it runs under. The first frame that is neither slothlet's
 * own nor a verified script of Node's own has to be that code's. Anything else met first (another module's code, a
 * package's, the host's, evaluated code, a call entered, the job's start) answers for no one, and so does a stack
 * with no such frame. Every read past the window asks this one question; nothing is kept between reads.
 * @param {function(object): boolean} isOwn - Whether a frame is of the code asked about.
 * @param {object|null} [capture=null] - The whole stack, when this answered for it already at this same point.
 * @returns {object|null} The capture to read on from, marked `past`, or null when the access is refused.
 * @private
 */
function runtime_ownFramePast(isOwn, capture = null) {
	let all = capture ?? runtime_captureFrames(ALL_FRAMES);
	const sites = Arrays.isArray(all.callSites) ? all.callSites : null;
	if (sites && !all.past) {
		// The raw call sites tell which frame decides: the ones before it are never converted, and nothing below passes
		// over a frame again.
		const first = runtime_firstOther(sites, sites.length, all.scanned ?? 0);
		// Code no file was loaded for (compiled under no name, evaluated, naming another source) is no one's.
		if (first === sites.length || runtime_loadedPath(sites[first]) === null) return null;
		all = runtime_structuredCapture(copyList(sites, first), ALL_FRAMES);
	}
	for (const frame of framesOf(all)) {
		// A stack read as text has no call sites to tell by: slothlet's own frames are passed over by their path.
		if (!sites && isFrameworkPath(frame.path) && !frame.evaluated && !frame.enter) continue;
		// A frame that only waits and the job's runner settle nothing, as in the walks inside the window (see decide): the
		// access is not the waiting call's.
		if (frame.async || isRunnerFrame(frame) || frame.evaluated || isForeignScript(frame)) return null;
		if (isFrameworkPath(frame.path) || StringMethods.startsWith(frame.path, "node:") || !isOwn(frame)) return null;
		all.past = true;
		return all;
	}
	return null;
}

/**
 * Whether every frame a capture read is a frame of slothlet's own that enters nothing, or of a verified script of
 * Node's own: the reading of such a window decides nothing — nothing of anyone's is in it, and the record's own frame
 * (a frame of the module's file, which passes neither test) is past it — so a reader that would walk the window can
 * read past it instead (#2051). Read over the raw call sites, before any frame is converted: the pass is what makes
 * a deep walk cheap, so it converts nothing. A window that was not read to its budget never passes, so the window's
 * own reading — the verdict its last frames give — is taken as before.
 *
 * The pass keeps the table's key: a script is Node's own by its path and the hash it was loaded as
 * ({@link NODE_SCRIPTS}), never by its path and line — a script compiled under a `node:` name carries that path, and
 * only its hash says it is not Node's.
 * @param {object} capture - A structured capture (see {@link runtime_captureFrames}).
 * @param {number} limit - The budget the capture was read to.
 * @returns {boolean} True when every frame the capture read passes.
 * @private
 */
function runtime_windowHoldsOnlyOwn(capture, limit) {
	const sites = capture?.callSites;
	if (!Arrays.isArray(sites)) return false;
	if (capture.truncated !== true || sites.length < limit) return false;
	return runtime_firstOther(sites, limit) === limit;
}

/**
 * How many call sites from the innermost out pass the test of {@link runtime_windowHoldsOnlyOwn}.
 * @param {Array<object>} sites - V8 call sites, innermost first.
 * @param {number} limit - How many to look at.
 * @param {number} [from=0] - The site to start at, when an earlier pass went over the ones before it.
 * @returns {number} The index of the first that fails, or the limit.
 * @private
 */
function runtime_firstOther(sites, limit, from = 0) {
	// Consecutive sites of one script share the answer to whether it is Node's own, so this pass asks it once per
	// script. The hash says only which source a script was compiled from, so the path belongs to the key: the same
	// source compiled under another name is another script. Nothing of it lives past this pass.
	let scannedPath = null;
	let scannedHash = null;
	let scannedNode = false;
	for (let index = from; index < limit; index++) {
		const site = sites[index];
		const hash = site.getScriptHash?.() ?? null;
		const path = runtime_loadedPath(site);
		if (path !== null && isFrameworkPath(path)) {
			// A frame of slothlet's that enters a call decides (see decide): the pass fails on it. A script compiled
			// under the name of the file slothlet wraps a built-in member with is evaluated code (see
			// runtime_siteFrames): the pass fails on it too, as decide reads it.
			if (runtime_entryKind(site.getFunctionName?.()) !== null || runtime_compiledUnder(site, path)) return index;
			// So is code compiled under the name of any other file of slothlet's (#1756).
			const { key } = runtime_comparableLocation(site.getFileName());
			if (runtime_frameworkScriptForeign({ path, hash, key })) return index;
			continue;
		}
		// A frame that resumed across an `await`, or one of the job's runners, decides wherever it is from (see
		// decide, and isRunnerFrame): the pass fails on it. The runner's shapes are isRunnerFrame's — one test,
		// shared with the frame walks, so the two readers of one stack cannot treat a runner differently.
		if (site.isAsync?.() === true) return index;
		if (path !== null && isRunnerFrame({ path, head: site.getFunctionName?.() ?? "", hash })) return index;
		if (path !== null && StringMethods.startsWith(path, "node:")) {
			if (path !== scannedPath || hash !== scannedHash) {
				scannedPath = path;
				scannedHash = hash;
				scannedNode = runtime_isNodeScript({ path, hash });
			}
			if (scannedNode) continue;
			return index;
		}
		if (path !== null) return index;
		// A frame with no location of its own is the engine's own (a builtin's frame: `Object.keys` walking a node,
		// say), which the reading passes over as it passes Node's own; evaluated code without one is no one's. Code
		// compiled under no name runs in a script of its own: a script hash says so, and it is no one's, as the
		// whole-stack read reads it.
		if (runtime_isBuiltinSite(site) && !hash) continue;
		return index;
	}
	return limit;
}

/**
 * Whether a call's identity is resolved from the stack (see {@link resolveSupplier}) rather than taken as its leaf's.
 * @param {{wrapper: object, flagged: boolean}|null|undefined} record - The call.
 * @returns {boolean} True when it is.
 * @internal
 */
export function resolvesSupplier(record) {
	return Boolean(record?.flagged) || runtime_guardsForeignCode(record);
}

/**
 * The answer {@link resolveSupplier} gives for code running inside a call entered by code no call accounts for (a node
 * a module kept, used from a timer; #661): code that cannot be placed is its caller's, and that caller is refused. Code
 * of the host's own, or a package's, running inside it is the leaf's, held to what the leaf may do, as it is inside a
 * call the host made. Code of another of the instance's modules is refused, and a node its module kept answers for it.
 * @param {{wrapper: object, flagged: boolean}} record - The leaf's call.
 * @returns {{unaccounted: true}|null} Unaccounted code, or null when the leaf's own code (or the host's) is running.
 * @private
 */
function runtime_unaccountedInside(record) {
	const leaf = record.wrapper;
	const description = describeCall(leaf);
	if (!description.filePath) return null;
	const { place } = createFramePlacer([{ ...description, currentWrapper: leaf, family: runtime_builtUnder(leaf), distance: 0, record }]);
	// The frames that decide sit near the top of the stack: the capture is widened only when it was cut short first.
	const decide = (frames) => {
		for (const frame of framesOf(frames)) {
			if (isFrameworkPath(frame.path) && !frame.evaluated) {
				if (frame.enter) return null;
				continue;
			}
			if (frame.async || isRunnerFrame(frame)) return null;
			const placement = place(frame);
			// Code placed by its plain path that does not run the file's own source is no one's (#691).
			if (placement?.matches.length && isUnverifiedCode(frame, placement)) return UNACCOUNTED_SUPPLIER;
			// Code of no instance (the host's, a package's) and the leaf's own run as the leaf, as before.
			if (!placement || placement.matches.length) continue;
			return UNACCOUNTED_SUPPLIER;
		}
		return frames.truncated ? undefined : null;
	};
	const answer = decide(runtime_captureFrames(16));
	return answer === undefined ? (decide(runtime_captureFrames(80)) ?? null) : answer;
}

/**
 * What {@link resolveSupplier} answers for code no call accounts for.
 * @type {Readonly<{unaccounted: true}>}
 * @private
 */
const UNACCOUNTED_SUPPLIER = Objects.freeze({ unaccounted: true });

/**
 * What {@link resolveSupplier} answers for code that is accounted for and refused: a leaf's own exported function
 * entered as it is by a caller that may not call that leaf. Unlike code no call accounts for, it is not read by its
 * frames afterwards: the caller is unresolved, and every access under it is refused.
 * @type {Readonly<{unaccounted: true, refused: true}>}
 * @private
 */
const REFUSED_SUPPLIER = Objects.freeze({ unaccounted: true, refused: true });

/**
 * The answer {@link resolveSupplier} gives for a supplier found up a chain: its wrapper, under the leaf — or, with
 * `permissions.caller.ceiling: "chain"`, under every call from the leaf up to it and every ceiling those calls and its own call
 * carried.
 * @param {{wrapper: object, parent: object|null, ceiling?: object|null}} record - The leaf's call.
 * @param {{currentWrapper: object, record: object}} supplier - The supplier's call.
 * @returns {{wrapper: object, ceiling: object|ReadonlyArray<object>}} The answer.
 * @private
 */
function runtime_supplierAnswer(record, supplier) {
	// By default the supplier is held to the leaf its code is running inside; `permissions.caller.ceiling: "chain"` carries
	// every call it was handed through, and the ceilings they carried, as well.
	if (record.wrapper.____slothlet?.config?.permissions?.caller?.ceiling !== "chain")
		return { wrapper: supplier.currentWrapper, ceiling: record.wrapper };
	const parts = [supplier.record.ceiling];
	for (let current = record, depth = 0; current && current !== supplier.record && depth < MAX_CHAIN; current = current.parent, depth++) {
		listPush(parts, current.wrapper, current.ceiling);
	}
	const members = filterList(
		ceilingMembers(Reflect.apply(combineCeilings, undefined, parts)),
		(member) => member !== supplier.currentWrapper
	);
	return { wrapper: supplier.currentWrapper, ceiling: Reflect.apply(combineCeilings, undefined, members) };
}

/**
 * The scripts of Node's own code that read values for whoever called it, by location (#597): their hashes as V8 reports
 * them, taken from a real `util.inspect` reading a getter when this file loads, before any module's code runs. A frame
 * named `node:…` is Node's own only when its script is one of these; code compiled by anyone under such a name runs
 * in a script of its own.
 * @type {Map<string, Set<string>>}
 * @private
 */
const NODE_SCRIPTS = new Map();

/**
 * The source of each of Node's own scripts, by id (`fs`, `internal/fs/read/context`), copied when this file loads,
 * before any module's code runs, from the table Node compiles them from. V8 reports a script of Node's own under
 * `node:<id>` with the SHA-256 of exactly this source, so a frame of it can be told from code anyone compiled under the
 * same name. Strings cannot be changed, so a module changing the table afterwards changes nothing here. Empty where
 * the table is not offered; {@link NODE_SCRIPTS} is then what is known.
 * @type {Map<string, string>}
 * @private
 */
const NODE_SOURCES = new Map();

/**
 * The SHA-256 of each of Node's own scripts in {@link NODE_SOURCES}, computed when first needed.
 * @type {Map<string, string>}
 * @private
 */
const NODE_SOURCE_HASHES = new Map();

if (isNode) {
	try {
		for (let ofIndex = 0, ofList = Objects.entries(Processes.binding("natives")); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				id = ofEntry[0],
				source = ofEntry[1];
			if (typeof source === "string") MapMethods.set(NODE_SOURCES, id, source);
		}
	} catch {
		// A Node that no longer offers the table: Node's own scripts are known from the sample alone.
	}
}

/**
 * Whether a `node:` frame runs one of Node's own scripts: its script hashes as the source Node compiles under that
 * name does, or as one sampled from Node's own code when this file loaded (see {@link NODE_SCRIPTS}). Code compiled by
 * anyone else under a `node:` name runs in a script of its own source, and is not.
 * @param {{path: string, hash: string|null}} frame - A frame whose location starts with `node:`.
 * @returns {boolean} True for Node's own code.
 * @private
 */
function runtime_isNodeScript(frame) {
	if (!frame.hash) return false;
	if (MapMethods.get(NODE_SCRIPTS, frame.path) == null ? undefined : SetMethods.has(MapMethods.get(NODE_SCRIPTS, frame.path), frame.hash))
		return true;
	const id = StringMethods.slice(frame.path, "node:".length);
	const source = MapMethods.get(NODE_SOURCES, id);
	if (source === undefined) return false;
	let hash = MapMethods.get(NODE_SOURCE_HASHES, id);
	if (hash === undefined) {
		hash = sha256(source, "utf8");
		MapMethods.set(NODE_SOURCE_HASHES, id, hash);
	}
	return frame.hash === hash;
}

/**
 * Record the `node:` scripts on the stack right now as Node's own (see {@link NODE_SCRIPTS}).
 * @returns {void}
 * @private
 */
function runtime_sampleNodeScripts() {
	for (const frame of framesOf(runtime_captureFrames(64))) {
		if (!StringMethods.startsWith(frame.path, "node:") || !frame.hash || frame.evaluated) continue;
		let hashes = MapMethods.get(NODE_SCRIPTS, frame.path);
		if (!hashes) MapMethods.set(NODE_SCRIPTS, frame.path, (hashes = new Set()));
		SetMethods.add(hashes, frame.hash);
	}
}

/**
 * `AsyncLocalStorage` and its `run` and `exit`, taken as slothlet loads, for {@link sampleStoreScripts}: a store is
 * sampled only once an instance selects the async runtime, by then module code may have replaced the class's methods,
 * and these are what the sample runs. Null where the platform has no `node:async_hooks`.
 * @type {{Storage: Function, run: Function, exit: Function}|null}
 * @private
 */
let STORE_SAMPLE = null;

/**
 * Whether {@link sampleStoreScripts} has run.
 * @type {boolean}
 * @private
 */
let storeSampled = false;

/**
 * Record the scripts of Node's own code that run a store's callback (`AsyncLocalStorage#run` and `#exit`) as Node's own
 * (see {@link NODE_SCRIPTS}). Not done as slothlet loads: with `AsyncContextFrame` off a store that has run switches async
 * hooks on for the whole process, and the live runtime runs no store. The async runtime's manager calls it once, as it makes its store,
 * which happens when the first instance on the async runtime is being created, before any file of that instance loads.
 * The class and its methods are the ones taken as slothlet loaded, run on a store of its own, so nothing a module
 * changed since runs inside the sample.
 * @returns {void}
 * @private
 */
function sampleStoreScripts() {
	if (storeSampled || !STORE_SAMPLE) return;
	storeSampled = true;
	const { Storage, run, exit } = STORE_SAMPLE;
	try {
		const storage = new Storage();
		// Its own `run`: Node's `exit` can call `this.run`, which reads the prototype a module may have changed.
		Objects.defineProperty(storage, "run", { __proto__: null, value: run, writable: true, configurable: true });
		Reflect.apply(run, storage, [{}, runtime_sampleNodeScripts]);
		Reflect.apply(run, storage, [{}, () => Reflect.apply(exit, storage, [runtime_sampleNodeScripts])]);
	} catch {
		// A sample that fails leaves its scripts unrecorded: their frames are then refused, which fails closed.
	}
}

if (isNode) {
	// Sampled through each way Node's own code calls back into code it was handed: reading a getter (`util.inspect`),
	// emitting (`EventEmitter`), and its timer and tick queues. Running a store (`AsyncLocalStorage`) is sampled when the
	// async runtime makes its store ({@link sampleStoreScripts}).
	const builtin = (id) => Processes.getBuiltinModule(id);
	// Taken here, as slothlet loads; the samples below run now.
	const { inspect } = builtin("node:util");
	const { AsyncLocalStorage } = builtin("node:async_hooks");
	if (typeof AsyncLocalStorage === "function") {
		STORE_SAMPLE = { Storage: AsyncLocalStorage, run: AsyncLocalStorage.prototype.run, exit: AsyncLocalStorage.prototype.exit };
	}
	const { EventEmitter } = builtin("node:events");
	// A platform without `node:timers` leaves its sample to fail below, which leaves its scripts unrecorded.
	const nodeSetTimeout = builtin("node:timers")?.setTimeout;
	for (
		let ofIndex = 0,
			ofList = [
				() =>
					inspect(
						{
							get value() {
								runtime_sampleNodeScripts();
								return 0;
							}
						},
						{ getters: true }
					),
				() => {
					const emitter = new EventEmitter();
					emitter.on("sample", runtime_sampleNodeScripts);
					emitter.emit("sample");
				},
				() => nodeSetTimeout(runtime_sampleNodeScripts, 0).unref(),
				() => Processes.nextTick(runtime_sampleNodeScripts)
			];
		ofIndex < ofList.length;
		ofIndex++
	) {
		const sample = ofList[ofIndex];
		try {
			sample();
		} catch {
			// A sample that fails leaves its scripts unrecorded: their frames are then refused, which fails closed.
		}
	}
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (
		!mayTakeInternals(consumer, [
			"lib/builders/api_builder",
			"lib/handlers/context-async",
			"lib/handlers/context-live",
			"lib/handlers/unified-wrapper",
			"lib/helpers/capability-context",
			"lib/helpers/class-instance-wrapper",
			"lib/processors/loader",
			"slothlet"
		])
	)
		throw ownBindingsRefusal("lib/handlers/frame-placement", import.meta.url);
	// The file whose wrappers stand for a built-in member: the script it was loaded as is read from its frame here.
	if (consumer === "lib/handlers/context-async") runtime_learnAsBuiltinScript();
	return {
		attributeResult,
		calledByHost,
		createFramePlacer,
		createModuleLoad,
		releaseModuleLoads,
		releaseModuleLoadsFor,
		describeCall,
		enterCall,
		fileNodes,
		forgetInstanceScripts,
		generationRecords,
		frameDefiner,
		runtime_resumedCall,
		handedCallArguments,
		keepReplacedLeaves,
		pruneDeadLeafRefs,
		dropLeafFileReferences,
		releaseLeafFileRefs,
		handedLeafFunctions,
		isLeafFileFunction,
		leafOfCopy,
		loadOnStack,
		pendingLoadAtStack,
		hostCodeRunning,
		hostCodeStart,
		hostStartedByNames,
		makingLeaf,
		microtaskMadeByNode,
		onlyHostCode,
		readNearStack,
		outerCallerCeiling,
		ownReceiver,
		recordInstanceBoundApi,
		recordInstanceOwner,
		registerLeafFile,
		runAsHostWork,
		resolveSupplier,
		runningOutsideFlow,
		runtime_captureFrames,
		runtime_captureBudget,
		runtime_windowHoldsOnlyOwn,
		runtime_ownFramePast,
		scopeEnteredByCode,
		sampleStoreScripts,
		runtime_codeWritersOnStack,
		runtime_frameInstanceTag,
		runtime_frameModuleTag,
		runtime_orphanDefiner,
		runtime_loadingFileRunning,
		runtime_frameReloadStamp,
		runtime_loadingFileCalling,
		runtime_loadingIdentity,
		runtime_loadingHelper,
		setApiValueCheck,
		setHandedOutCheck,
		setHandedArguments,
		setHostPrototypeCheck,
		setInboundOriginal,
		setModuleNodeResolver,
		setResultAttributor,
		stackHoldsInstanceCode,
		supplierChainCeiling
	};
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
/** @type {typeof runtime_importedLocations} */
const guarded_runtime_importedLocations = guardInternal(runtime_importedLocations, "runtime_importedLocations", import.meta.url);
/** @type {typeof runtime_realComparablePath} */
const guarded_runtime_realComparablePath = guardInternal(runtime_realComparablePath, "runtime_realComparablePath", import.meta.url);
/** @type {typeof runtime_entryNames} */
const guarded_runtime_entryNames = guardInternal(runtime_entryNames, "runtime_entryNames", import.meta.url);
/** @type {typeof runtime_captureFrames} */
const guarded_runtime_captureFrames = guardInternal(runtime_captureFrames, "runtime_captureFrames", import.meta.url);
/** @type {typeof runtime_windowHoldsOnlyOwn} */
const guarded_runtime_windowHoldsOnlyOwn = guardInternal(runtime_windowHoldsOnlyOwn, "runtime_windowHoldsOnlyOwn", import.meta.url);
/** @type {typeof runtime_captureBudget} */
const guarded_runtime_captureBudget = guardInternal(runtime_captureBudget, "runtime_captureBudget", import.meta.url);
/** @type {typeof forgetInstanceScripts} */
const guarded_forgetInstanceScripts = guardInternal(forgetInstanceScripts, "forgetInstanceScripts", import.meta.url);
/** @type {typeof enterCall} */
const guarded_enterCall = guardInternal(enterCall, "enterCall", import.meta.url);
/** @type {typeof describeCall} */
const guarded_describeCall = guardInternal(describeCall, "describeCall", import.meta.url);
/** @type {typeof createFramePlacer} */
const guarded_createFramePlacer = guardInternal(createFramePlacer, "createFramePlacer", import.meta.url);
/** @type {typeof stackHoldsInstanceCode} */
const guarded_stackHoldsInstanceCode = guardInternal(stackHoldsInstanceCode, "stackHoldsInstanceCode", import.meta.url);
/** @type {typeof setApiValueCheck} */
const guarded_setApiValueCheck = guardInternal(setApiValueCheck, "setApiValueCheck", import.meta.url);
/** @type {typeof setResultAttributor} */
const guarded_setResultAttributor = guardInternal(setResultAttributor, "setResultAttributor", import.meta.url);
/** @type {typeof attributeResult} */
const guarded_attributeResult = guardInternal(attributeResult, "attributeResult", import.meta.url);
/** @type {typeof setHostPrototypeCheck} */
const guarded_setHostPrototypeCheck = guardInternal(setHostPrototypeCheck, "setHostPrototypeCheck", import.meta.url);
/** @type {typeof setHandedOutCheck} */
const guarded_setHandedOutCheck = guardInternal(setHandedOutCheck, "setHandedOutCheck", import.meta.url);
/** @type {typeof setInboundOriginal} */
const guarded_setInboundOriginal = guardInternal(setInboundOriginal, "setInboundOriginal", import.meta.url);
/** @type {typeof handedLeafFunctions} */
const guarded_handedLeafFunctions = guardInternal(handedLeafFunctions, "handedLeafFunctions", import.meta.url);
/** @type {typeof supplierChainCeiling} */
const guarded_supplierChainCeiling = guardInternal(supplierChainCeiling, "supplierChainCeiling", import.meta.url);
/** @type {typeof resolveSupplier} */
const guarded_resolveSupplier = guardInternal(resolveSupplier, "resolveSupplier", import.meta.url);
/** @type {typeof recordInstanceOwner} */
const guarded_recordInstanceOwner = guardInternal(recordInstanceOwner, "recordInstanceOwner", import.meta.url);
/** @type {typeof isInstanceOwnerFile} */
const guarded_isInstanceOwnerFile = guardInternal(isInstanceOwnerFile, "isInstanceOwnerFile", import.meta.url);
/** @type {typeof installViteHostRegistry} */
const guarded_installViteHostRegistry = guardInternal(installViteHostRegistry, "installViteHostRegistry", import.meta.url);
/** @type {typeof installViteLoadedRegistry} */
const guarded_installViteLoadedRegistry = guardInternal(installViteLoadedRegistry, "installViteLoadedRegistry", import.meta.url);
/** @type {typeof setModuleNodeResolver} */
const guarded_setModuleNodeResolver = guardInternal(setModuleNodeResolver, "setModuleNodeResolver", import.meta.url);
/** @type {typeof createModuleLoad} */
const guarded_createModuleLoad = guardInternal(createModuleLoad, "createModuleLoad", import.meta.url);
/** @type {typeof loadOnStack} */
const guarded_loadOnStack = guardInternal(loadOnStack, "loadOnStack", import.meta.url);
/** @type {typeof outerCallerCeiling} */
const guarded_outerCallerCeiling = guardInternal(outerCallerCeiling, "outerCallerCeiling", import.meta.url);
/** @type {typeof ownReceiver} */
const guarded_ownReceiver = guardInternal(ownReceiver, "ownReceiver", import.meta.url);
/** @type {typeof frameDefiner} */
const guarded_frameDefiner = guardInternal(frameDefiner, "frameDefiner", import.meta.url);
/** @type {typeof runtime_resumedCall} */
const guarded_runtime_resumedCall = guardInternal(runtime_resumedCall, "runtime_resumedCall", import.meta.url);
/** @type {typeof isLeafFileFunction} */
const guarded_isLeafFileFunction = guardInternal(isLeafFileFunction, "isLeafFileFunction", import.meta.url);
/** @type {typeof registerLeafFile} */
const guarded_registerLeafFile = guardInternal(registerLeafFile, "registerLeafFile", import.meta.url);
/** @type {typeof dropLeafFileReferences} */
const guarded_dropLeafFileReferences = guardInternal(dropLeafFileReferences, "dropLeafFileReferences", import.meta.url);
/** @type {typeof releaseLeafFileRefs} */
const guarded_releaseLeafFileRefs = guardInternal(releaseLeafFileRefs, "releaseLeafFileRefs", import.meta.url);
/** @type {typeof runtime_loadingFileRunning} */
const guarded_runtime_loadingFileRunning = guardInternal(runtime_loadingFileRunning, "runtime_loadingFileRunning", import.meta.url);
/** @type {typeof runtime_loadingFileCalling} */
const guarded_runtime_loadingFileCalling = guardInternal(runtime_loadingFileCalling, "runtime_loadingFileCalling", import.meta.url);
/** @type {typeof runtime_acceptedRegistryPath} */
const guarded_runtime_acceptedRegistryPath = guardInternal(runtime_acceptedRegistryPath, "runtime_acceptedRegistryPath", import.meta.url);
/** @type {typeof runtime_codeWritersOnStack} */
const guarded_runtime_codeWritersOnStack = guardInternal(runtime_codeWritersOnStack, "runtime_codeWritersOnStack", import.meta.url);
export {
	guarded_runtime_importedLocations as runtime_importedLocations,
	guarded_runtime_realComparablePath as runtime_realComparablePath,
	guarded_runtime_entryNames as runtime_entryNames,
	guarded_runtime_captureFrames as runtime_captureFrames,
	guarded_runtime_captureBudget as runtime_captureBudget,
	guarded_runtime_windowHoldsOnlyOwn as runtime_windowHoldsOnlyOwn,
	guarded_forgetInstanceScripts as forgetInstanceScripts,
	guarded_enterCall as enterCall,
	guarded_describeCall as describeCall,
	guarded_createFramePlacer as createFramePlacer,
	guarded_stackHoldsInstanceCode as stackHoldsInstanceCode,
	guarded_setApiValueCheck as setApiValueCheck,
	guarded_setResultAttributor as setResultAttributor,
	guarded_attributeResult as attributeResult,
	guarded_setHostPrototypeCheck as setHostPrototypeCheck,
	guarded_setHandedOutCheck as setHandedOutCheck,
	guarded_setInboundOriginal as setInboundOriginal,
	guarded_handedLeafFunctions as handedLeafFunctions,
	guarded_supplierChainCeiling as supplierChainCeiling,
	guarded_resolveSupplier as resolveSupplier,
	guarded_recordInstanceOwner as recordInstanceOwner,
	guarded_isInstanceOwnerFile as isInstanceOwnerFile,
	guarded_installViteHostRegistry as installViteHostRegistry,
	guarded_installViteLoadedRegistry as installViteLoadedRegistry,
	guarded_setModuleNodeResolver as setModuleNodeResolver,
	guarded_createModuleLoad as createModuleLoad,
	guarded_loadOnStack as loadOnStack,
	guarded_outerCallerCeiling as outerCallerCeiling,
	guarded_ownReceiver as ownReceiver,
	guarded_frameDefiner as frameDefiner,
	guarded_runtime_resumedCall as runtime_resumedCall,
	guarded_isLeafFileFunction as isLeafFileFunction,
	guarded_registerLeafFile as registerLeafFile,
	guarded_dropLeafFileReferences as dropLeafFileReferences,
	guarded_releaseLeafFileRefs as releaseLeafFileRefs,
	guarded_runtime_acceptedRegistryPath as runtime_acceptedRegistryPath,
	guarded_runtime_codeWritersOnStack as runtime_codeWritersOnStack,
	guarded_runtime_loadingFileRunning as runtime_loadingFileRunning,
	guarded_runtime_loadingFileCalling as runtime_loadingFileCalling
};
