/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/ownership.mjs
 *	@Date: 2026-01-20T20:25:54-08:00 (1768969554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T20:18:38-08:00 (1798517918)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Centralized ownership tracking for hot reload
 * @module @cldmv/slothlet/ownership
 * @internal
 */
import { segmentsOf } from "#helpers/segments";
import { util } from "#helpers/platform";
import { ComponentBase } from "#factories/component-base";
import { copySourceOf, isCompositionLayer, layerUnderlying } from "#helpers/composition";
import { internals as unifiedWrapperInternals } from "#handlers/unified-wrapper";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	filterList,
	listPush,
	listSplice,
	Map,
	mapEntries,
	mapEntriesToArray,
	mapFrom,
	mapList,
	mapValues,
	MapMethods,
	Objects,
	Reflect,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
	StringMethods,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const { resolveWrapper, originalAccessor } = unifiedWrapperInternals("lib/handlers/ownership");

/**
 * `register()`'s `source` value for a post-hoc "confirm this moduleID still owns this subtree"
 * re-touch (registerSubtree()'s own recursive walk) — as opposed to a genuine, freshly-evaluated
 * collision-mode decision. Never influences `isMergeLoss` (#372): the confirming call's
 * `collisionMode` is a fixed, context-free label, not a real outcome, so it must never override
 * an already-correctly-decided entry's position just because it happens to run after the real,
 * authoritative registration.
 * @type {string}
 */
// --- API-RULES condition markers (see docs/API-RULES/API-COLLISION-CONDITIONS.md) ---
// Rule 17 (O01): Collision mode `merge` — ~L145 (+ api-assignment.mjs)
// Rule 17 (O02): Collision mode `merge-replace` — api-assignment.mjs ~L405
// Rule 17 (O03): Collision mode `replace` — api-assignment.mjs ~L351
// Rule 17 (O04): Collision mode `skip` — ~L147
// Rule 17 (O05): Collision mode `warn` (context-dependent) — ~L150
// Rule 17 (O06): Collision mode `error` — ~L160
// Rule 17 (O07): forceOverwrite → replace — api-manager.mjs ~L1905
// Rule 17 (O08): Merge-loss (fn-vs-fn under merge) — ~L254 / ~L265
// Rule 17 (O09): Namespace-vs-callable → callable wins — api-assignment.mjs ~L602
// Rule 17 (O10): Wrapper/plain fall-through winners — api-assignment.mjs ~L715
// Rule 17 (O11): mergeApiObjects removeMissing — api-assignment.mjs ~L856
// Rule 17 (O12): Load/mount order (collision precedence) — module-sort.mjs ~L80
// Rule 17 (O13): Mount preflight collision throw — module-manager.mjs ~L427
// Rule 12 (F07) (O14): Cross-module replace shadow capture/restore — api-manager.mjs ~L941 / ~L3214
// Rule 12 (F07) (O15): userAssigned overrides survive replace/reload — api-manager.mjs ~L711

const REGISTRATION_SOURCE_CONFIRM = "subtree-confirm";

/**
 * The `source` of an ownership entry the registry records for a member module code created at runtime (see
 * `ApiManager#recordCreated`). The one spelling of the word: every reader of it reads this constant.
 * @type {string}
 */
export const CREATED_SOURCE = "created";

/**
 * `register()`'s `source` value for the one call site that genuinely evaluates a fresh,
 * per-call-aware collision decision (`ModesProcessor`, `src/lib/builders/modes-processor.mjs`) —
 * the only source a DUPLICATE registration's `isMergeLoss` correction may trust (#372).
 *
 * Every other source that can reach the duplicate branch is unreliable there, even though it's
 * perfectly fine for a FRESH (non-duplicate) registration:
 * - The generic `impl:created`/`impl:changed` subscriber (slothlet.mjs) registers with the
 *   instance's DEFAULT collision mode, not knowing a specific call's real, resolved mode. Its
 *   FIRST touch of a genuinely new (moduleID, apiPath) pair is a correct, standalone
 *   `isMergeLoss` computation (there is nothing yet to "correct") — but a SECOND, duplicate
 *   touch of that pair is not a new decision, just a re-fire (the same event fires twice per
 *   wrapper construction) or a side effect of an unrelated module's merge composition
 *   re-touching this module's already-decided wrapper. Trusting it there previously flipped an
 *   already-correct "replace" winner into a false merge-loss the moment ANY other module shared
 *   its path (an auth1/auth2 routines regression this exact scenario produced).
 * - `registerSubtree()`'s own confirming re-touch (`REGISTRATION_SOURCE_CONFIRM`) never carried a
 *   real decision to begin with.
 * @type {string}
 */
const REGISTRATION_SOURCE_AUTHORITATIVE = "core";

/**
 * Whether a value can key a WeakMap (an object or function).
 * @param {*} value - Value to test.
 * @returns {boolean} True for a non-null object or a function.
 * @private
 */
function isIndexable(value) {
	return (typeof value === "object" && value !== null) || typeof value === "function";
}

/**
 * Whether a registered value is a leaf member: a function or a primitive (an exported string, number, boolean,
 * `null`…), as opposed to a container. `undefined` is no value at all — a value-less marker registration.
 * @param {*} value - Registered value.
 * @returns {boolean} True for a function or a defined primitive.
 * @private
 */
function isCallableValue(value) {
	const raw = resolveWrapper(value);
	const impl = raw ? raw.____slothletInternal.impl : value;
	return typeof impl === "function" || (Boolean(impl) && typeof impl === "object" && typeof impl.default === "function");
}

/**
 * Whether a registered value is a container without a function.
 * @param {*} value - Registered value.
 * @returns {boolean} True for an object holding no function to call.
 * @private
 */
function isPlainContainer(value) {
	const raw = resolveWrapper(value);
	return (
		(raw
			? raw.____slothletInternal.impl !== undefined && !isLeafValue(raw.____slothletInternal.impl ?? {})
			: typeof value === "object" && value !== null) && !isCallableValue(value)
	);
}

/**
 * Whether a registered value is a leaf member.
 * @param {*} value - Registered value.
 * @returns {boolean} True for a function or a defined primitive.
 * @private
 */
function isLeafValue(value) {
	return value !== undefined && (typeof value === "function" || typeof value !== "object" || value === null);
}

/**
 * Own enumerable string keys of `value` whose descriptor is a plain data property — an accessor is
 * skipped so indexing a module's exports never runs user getter code.
 * @param {object|Function} value - Value whose keys to list.
 * @returns {string[]} Data-property keys.
 * @private
 */
function ownDataKeys(value) {
	const keys = [];
	for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (typeof key !== "string") continue;
		try {
			const descriptor = Objects.getOwnPropertyDescriptor(value, key);
			if (descriptor && descriptor.enumerable && "value" in descriptor) listPush(keys, key);
		} catch {
			// A namespace binding still in its temporal dead zone throws on inspection — skip it.
		}
	}
	return keys;
}

/**
 * Enumerable own string keys of a module namespace, tolerating a binding still in its temporal dead
 * zone (inspecting one throws during a circular import).
 * @param {object} mod - Module namespace.
 * @returns {string[]} Binding names.
 * @private
 */
function namespaceKeys(mod) {
	const keys = [];
	for (let ofIndex = 0, ofList = Reflect.ownKeys(mod); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (typeof key !== "string") continue;
		try {
			if (Objects.getOwnPropertyDescriptor(mod, key)?.enumerable) listPush(keys, key);
		} catch {
			// Temporal-dead-zone binding — skip it.
		}
	}
	return keys;
}

/**
 * Read one module-namespace binding, tolerating a binding still in its temporal dead zone.
 * @param {object} mod - Module namespace.
 * @param {string} key - Binding name.
 * @returns {*} The bound value, or `undefined` when unreadable.
 * @private
 */
function readBinding(mod, key) {
	try {
		return mod[key];
	} catch {
		return undefined;
	}
}

/**
 * Read an own data property without invoking a getter, tolerating a binding still in its temporal
 * dead zone (a module namespace read during a circular import throws on access).
 * @param {object|Function} value - Object to read from.
 * @param {string} key - Property key.
 * @returns {*} The property value, or `undefined` when unreadable or an accessor.
 * @private
 */
function readOwnData(value, key) {
	try {
		const descriptor = Objects.getOwnPropertyDescriptor(value, key);
		return descriptor && "value" in descriptor ? descriptor.value : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Whether `value` is, or is a node fronting, a Proxy the module made (not one of slothlet's own nodes).
 * @param {*} value - A member the bookkeeping walk reached.
 * @returns {boolean} True when the value's members are a user Proxy's to answer.
 * @internal
 *
 * @description
 * Object Proxies only: a Proxy over a function is not marked, matching the walks, which never record a callable
 * node's members below it either — a module merged onto a callable user Proxy answers its members as before.
 */
function frontsUserProxy(value) {
	const wrapper = resolveWrapper(value);
	let fronted = wrapper ? wrapper.____slothletInternal?.impl : value;
	if (isCompositionLayer(fronted)) fronted = layerUnderlying(fronted);
	return fronted !== null && typeof fronted === "object" && util.types.isProxy(fronted) && !resolveWrapper(fronted);
}

/**
 * Read `proxy[key]` for a bookkeeping walk without starting a lazy child's materialization (#462).
 *
 * @param {object} proxy - The wrapper proxy being walked.
 * @param {object} inner - The wrapper behind it (from `resolveWrapper`).
 * @param {string} key - Child key.
 * @returns {*} Exactly what `proxy[key]` returns, or `undefined` for a getter, which the walk does not run.
 * @internal
 *
 * @description
 * The proxy's get trap is the authoritative read: it builds child wrappers from the impl, unwraps
 * primitive leaves, and so on, so the walk reads through it. The one exception is a child that is
 * itself an unmaterialized lazy wrapper: for that child the trap returns the same stored proxy
 * unchanged, and its only other effect is to start a fire-and-forget `___materialize()`. That child
 * is read from the wrapper directly, so observing the tree never loads it.
 */
function readWithoutMaterializing(proxy, inner, key) {
	let stored;
	const own = Objects.getOwnPropertyDescriptor(inner, key);
	// A member that is a getter is read only when the program reads it, as in plain JavaScript; running
	// it here would run user code at load, and a getter that throws would fail the load.
	if (own && typeof own.get === "function") return undefined;
	if (own) {
		stored = inner[key];
	} else {
		const impl = inner.____slothletInternal?.impl;
		if (impl !== null && (typeof impl === "object" || typeof impl === "function")) {
			// The same holds for a getter the module's value owns (#585 review).
			if (typeof Objects.getOwnPropertyDescriptor(impl, key)?.get === "function") return undefined;
			stored = impl[key];
		}
	}
	const child = resolveWrapper(stored);
	if (child && child.____slothletInternal.mode === "lazy" && !child.____slothletInternal.state.materialized) {
		return stored;
	}
	return proxy[key];
}

/**
 * Summary result of an unregister operation.
 * @typedef {Object} UnregisterResult
 * @property {string[]} removed - API paths that were removed.
 * @property {Array<{apiPath: string, restoredTo: string, restoredOwner: ({moduleID: string, value: *, filePath: (string|null)}|null), wasCurrent: boolean}>} rolledBack - Entries that were rolled back
 *   to a previous owner; `wasCurrent` says whether the removed module's value was the live one there, and
 *   `restoredOwner` is the entry that was live there just before the removed entry's landing displaced it —
 *   the owner the restore takes its impl and its key order from.
 */

/**
 * Tracks which modules own which API paths for hot reload and rollback
 * @class OwnershipManager
 * @extends ComponentBase
 * @public
 */
export class OwnershipManager extends ComponentBase {
	static slothletProperty = "ownership";

	/**
	 * Create an OwnershipManager instance.
	 * @param {object} slothlet - Slothlet class instance.
	 */
	constructor(slothlet) {
		super(slothlet);
		/** @type {Map<string, Set<string>>} */
		this.moduleToPath = new Map(); // moduleID → Set<apiPath>
		/** @type {Map<string, Array<object>>} */
		this.pathToModule = new Map(); // apiPath → Array<{moduleID, source, timestamp, value}>
		// moduleID → the count of the loads of the module's own registrations (#1606): bumped when the module's own
		// registration is replaced — a reload, a cross-module `replace` taking its entries off the api, or a removal —
		// and never when another module merges onto its paths. What a getter of the module ran, and what a caller was
		// told about its unread getters, hold for the load they were decided in. Kept across clear(): the count never
		// goes back, so a decision never holds for a load it was not made in.
		/** @type {Map<string, number>} */
		this.moduleLoads = new Map();
		this._unregisteredModules = new Set(); // moduleIDs that have been explicitly unregistered
		this.moduleEndpoints = new Map(); // moduleID → mount endpoint (e.g. ".", "lib.config")
		// moduleID → { rank, endpoints: Set<string> } — the module's mount record: its place in the mount order
		// (a number given once, when the record is made, from a counter that only goes up; never changed, never
		// reused, so removing an earlier module never shifts a later one's place, #2139) and every live mount
		// endpoint (a host may mount one id at several paths, #625).
		this.moduleMounts = new Map();
		// moduleID → Map<endpoint, "replace"|"merge-replace"> — the winning collision mode each of the
		// module's api.add() calls placed its content under (#524). See setPlacementMode().
		/** @type {Map<string, Map<string, string>>} */
		this.placementModes = new Map();
		// filePath → { values: WeakMap<value, exportPath>, members: WeakMap<value, {key: exportPath}> } —
		// where each value a loaded file exported sits inside that file's module namespace (#484).
		this.exportIndex = new Map();
		// clone → the value it was cloned from, so an origin lookup sees through an eager-mode clone.
		this.cloneSources = new WeakMap();
	}

	/**
	 * Index where each value of a freshly loaded module sits in that module's namespace (#484).
	 * @param {string} filePath - Absolute path of the loaded file.
	 * @param {object} mod - The module namespace as loaded (`import()` result, or the CJS loader's
	 *   `{ default: module.exports, ...ownKeys }` namespace).
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * Wrappers built from this file later look their impl up here to learn their `exportPath` — the
	 * access path within the namespace that produced the value (`["add"]`, `["default"]`,
	 * `["default", "member"]`). A named export wins over the same value reached through `default`.
	 * For a CommonJS module every path is rooted at `["default"]` (`module.exports`), since the
	 * named keys a CommonJS namespace carries are copies of `module.exports`' own keys.
	 *
	 * @example
	 * ownership.indexModuleExports("/abs/api/math.mjs", await import("/abs/api/math.mjs"));
	 */
	indexModuleExports(filePath, mod) {
		if (typeof filePath !== "string" || !filePath || !isIndexable(mod)) return;
		// Merge into an existing entry rather than replace it: the same file loaded again (a reload, or
		// a second mount of it) yields new value identities, while wrappers from an earlier load may
		// still be looked up against the earlier ones.
		const isCommonJS = StringMethods.endsWith(filePath, ".cjs") || Objects.hasOwn(mod, "module.exports");
		let entry = MapMethods.get(this.exportIndex, filePath);
		if (!entry) {
			entry = { values: new WeakMap(), members: new WeakMap(), keys: new Map(), commonJS: isCommonJS };
			MapMethods.set(this.exportIndex, filePath, entry);
		}
		// Top-level keys by NAME, with the value each held, for a value that has no identity to look up (a
		// primitive — objects and functions resolve through the WeakMaps above, so they are not held here).
		// The latest load of the file wins (a reload can change a primitive's value); within one load a named
		// binding is recorded before, and wins over, a default-object member of the same name.
		const keysThisLoad = new Set();
		const setKey = (key, value, exportPath) => {
			if (isIndexable(value) || SetMethods.has(keysThisLoad, key)) return;
			SetMethods.add(keysThisLoad, key);
			MapMethods.set(entry.keys, key, { value, exportPath });
		};
		const setPath = (value, exportPath) => {
			if (isIndexable(value) && !WeakMapMethods.has(entry.values, value)) WeakMapMethods.set(entry.values, value, exportPath);
		};
		// The namespace's own bindings are read through `[[Get]]`: a real ESM namespace exposes them as
		// data properties, but a loader-provided namespace (a test runner's module runner, a custom
		// `config.import`) may expose each binding as an accessor. Members BELOW the namespace are read
		// as plain data only, so indexing never runs a module's own getter code.
		const namedKeys = isCommonJS ? [] : filterList(namespaceKeys(mod), (key) => key !== "default" && key !== "module.exports");
		for (let ofIndex = 0, ofList = namedKeys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const value = readBinding(mod, key);
			setPath(value, [key]);
			setKey(key, value, [key]);
		}
		const defaultValue = readBinding(mod, "default");
		setPath(defaultValue, ["default"]);
		if (isIndexable(defaultValue)) {
			for (let ofIndex = 0, ofList = ownDataKeys(defaultValue); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const value = readOwnData(defaultValue, key);
				setPath(value, ["default", key]);
				setKey(key, value, ["default", key]);
			}
		}
		for (let ofIndex = 0, ofList = namedKeys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const value = readBinding(mod, key);
			if (!isIndexable(value)) continue;
			for (let ofIndex = 0, ofList = ownDataKeys(value); ofIndex < ofList.length; ofIndex++) {
				const member = ofList[ofIndex];
				setPath(readOwnData(value, member), [key, member]);
			}
		}
	}

	/**
	 * Whether `filePath` was loaded as a CommonJS module (its exports are `module.exports`) (#484).
	 * @param {string} filePath - Absolute path of a loaded file.
	 * @returns {boolean} True for a CommonJS module; false for ES modules and files never indexed.
	 * @public
	 *
	 * @example
	 * ownership.isCommonJSModule("/abs/api/text.cjs"); // true
	 */
	isCommonJSModule(filePath) {
		return MapMethods.get(this.exportIndex, filePath)?.commonJS === true;
	}

	/**
	 * Record the per-key origins of a value composed from a module's exports (#484).
	 * @param {string} filePath - Absolute path of the file the content was built from.
	 * @param {object|Function} content - The composed content (a fresh namespace object, or a default
	 *   export the named exports were attached onto).
	 * @param {Object<string, string[]>|null} members - Composed key → the exportPath it came from.
	 * @param {string[]|null} [self=null] - The content's own exportPath, when it is itself an export.
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * Flattening merges a module's default and named exports into one content value, so a key's
	 * position under that content no longer tells where it came from. Recording the map lets a
	 * wrapper built from the content hand each child — including a primitive child, which has no
	 * identity to look up — its real exportPath.
	 *
	 * @example
	 * ownership.recordComposedContent(file, content, { add: ["add"], VERSION: ["VERSION"] });
	 */
	recordComposedContent(filePath, content, members, self = null) {
		if (typeof filePath !== "string" || !isIndexable(content)) return;
		const entry = MapMethods.get(this.exportIndex, filePath);
		if (!entry) return;
		if (self && !WeakMapMethods.has(entry.values, content)) WeakMapMethods.set(entry.values, content, self);
		if (members && Objects.keys(members).length > 0) {
			WeakMapMethods.set(entry.members, content, { ...(WeakMapMethods.get(entry.members, content) || {}), ...members });
		}
	}

	/**
	 * Remember that `clone` was cloned from `original`, so an origin lookup sees through the clone.
	 * @param {*} clone - The clone.
	 * @param {*} original - The value it was cloned from.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.noteClone(copy, exported);
	 */
	noteClone(clone, original) {
		if (clone !== original && isIndexable(clone) && isIndexable(original)) WeakMapMethods.set(this.cloneSources, clone, original);
	}

	/**
	 * Look up where `value` sits in the module namespace of `filePath` (#484).
	 * @param {string|null} filePath - File the value was loaded from.
	 * @param {*} value - The value (or an eager-mode clone of it).
	 * @returns {string[]|null} The exportPath, or `null` when the value is not a known export of that file.
	 * @public
	 *
	 * @example
	 * ownership.resolveExportPath("/abs/api/math.mjs", addFn); // ["add"]
	 */
	resolveExportPath(filePath, value) {
		const found = this.#lookupIndexed(filePath, value, "values");
		return found ? copyList(found) : null;
	}

	/**
	 * Look up an export of `filePath` by the NAME it was placed under, confirmed by value (#484).
	 * @param {string|null} filePath - File the value was loaded from.
	 * @param {string} key - The key the value sits under in the composed api.
	 * @param {*} value - The value itself; must be the value that export held (`Object.is`).
	 * @returns {string[]|null} The exportPath, or `null` when `filePath` has no export of that name
	 *   holding that value.
	 * @public
	 *
	 * @description
	 * For a value with no identity to look up — a primitive — merged into a namespace that several
	 * files compose (a folder whose files flatten into it), where no per-key map was recorded for the
	 * namespace itself. The value check keeps a same-named but different value from borrowing the path.
	 *
	 * @example
	 * ownership.resolveExportPathByKey("/abs/api/tuning/tuning.mjs", "TUNE_STEP", 5); // ["TUNE_STEP"]
	 */
	resolveExportPathByKey(filePath, key, value) {
		if (typeof filePath !== "string") return null;
		const found =
			MapMethods.get(this.exportIndex, filePath) == null ? undefined : MapMethods.get(MapMethods.get(this.exportIndex, filePath).keys, key);
		return found && Objects.is(found.value, value) ? copyList(found.exportPath) : null;
	}

	/**
	 * Look up the per-key origins recorded for a composed content value (#484).
	 * @param {string|null} filePath - File the content was built from.
	 * @param {*} value - The content (or an eager-mode clone of it).
	 * @returns {Object<string, string[]>|null} Composed key → exportPath, or `null`.
	 * @public
	 *
	 * @example
	 * ownership.resolveMemberExportPaths(file, content); // { add: ["add"] }
	 */
	resolveMemberExportPaths(filePath, value) {
		return this.#lookupIndexed(filePath, value, "members") ?? null;
	}

	/**
	 * Shared lookup for {@link OwnershipManager#resolveExportPath} / {@link OwnershipManager#resolveMemberExportPaths}.
	 * @param {string|null} filePath - File the value came from.
	 * @param {*} value - Value to look up; clone links, composition layers and copies are followed back to the original.
	 * @param {"values"|"members"} table - Which index table to read.
	 * @returns {*} The indexed entry, or `undefined`.
	 * @private
	 */
	#lookupIndexed(filePath, value, table) {
		if (typeof filePath !== "string") return undefined;
		const entry = MapMethods.get(this.exportIndex, filePath);
		if (!entry) return undefined;
		let current = value;
		const seen = new Set();
		while (isIndexable(current) && !SetMethods.has(seen, current)) {
			// `table` is "values" or "members": both WeakMaps.
			const found = WeakMapMethods.get(entry[table], current);
			if (found) return found;
			SetMethods.add(seen, current);
			// A node's impl can be the build's version of the export rather than the export: a clone, a composition layer
			// over it (a callable folder's function with the folder's members added, #1090), or a copy of it.
			current =
				WeakMapMethods.get(this.cloneSources, current) ?? (isCompositionLayer(current) ? layerUnderlying(current) : copySourceOf(current));
		}
		return undefined;
	}

	/**
	 * Read where the value currently at `apiPath` came from (#484).
	 * @param {string} apiPath - API path to look up.
	 * @returns {{moduleID: string, filePath: (string|null), exportPath: (string[]|null), members: (Object<string, string[]>|null)}|null}
	 *   The current owner's origin, or `null` when nothing owns the path.
	 * @public
	 *
	 * @description
	 * `exportPath` is the access path within `filePath`'s module namespace that produced the value;
	 * `null` when the value has no module origin (a runtime `self.X = value`, a synthetic in-memory
	 * `api.add()`, a namespace container slothlet created). `members` carries per-key origins for a
	 * value composed from several exports.
	 *
	 * @example
	 * ownership.getOrigin("math.add"); // { moduleID, filePath: "/abs/api/math.mjs", exportPath: ["add"], members: null }
	 */
	getOrigin(apiPath) {
		const owner = this.getCurrentOwner(apiPath);
		if (!owner) return null;
		// An inline add's members are built under a `synthetic:` sentinel, which is no file to take an export path in.
		const inline = typeof owner.filePath === "string" && StringMethods.startsWith(owner.filePath, "synthetic:");
		return {
			moduleID: owner.moduleID,
			filePath: owner.filePath ?? null,
			exportPath: owner.exportPath && !inline ? copyList(owner.exportPath) : null,
			members: owner.memberExportPaths ?? null
		};
	}

	/**
	 * Refresh the origin recorded for a module's entry at `apiPath` without touching its position,
	 * source, or collision state — for a wrapper whose impl arrived after it was registered (lazy
	 * materialization, hot reload).
	 * @param {string} moduleID - Module whose entry to refresh.
	 * @param {string} apiPath - API path of the entry.
	 * @param {{filePath?: (string|null), exportPath?: (string[]|null), memberExportPaths?: (Object|null)}} origin - New origin.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.refreshOrigin("base", "math.add", { filePath, exportPath: ["add"] });
	 */
	refreshOrigin(moduleID, apiPath, origin) {
		const entry =
			MapMethods.get(this.pathToModule, apiPath) == null
				? undefined
				: ArrayMethods.find(MapMethods.get(this.pathToModule, apiPath), (candidate) => candidate.moduleID === moduleID);
		if (!entry || !origin?.exportPath) return;
		if (origin.filePath) entry.filePath = origin.filePath;
		entry.exportPath = origin.exportPath;
		entry.memberExportPaths = origin.memberExportPaths ?? null;
	}

	/**
	 * Pin the entries at `apiPath` that record a live wrapper by reference to a snapshot of its impl,
	 * before the wrapper's impl is replaced in place (#533).
	 *
	 * @description
	 * A module that created a namespace records the namespace's own wrapper as its value, so its
	 * contribution reads through to whatever impl the wrapper holds now. When a later module's function
	 * is merged into that namespace, the wrapper's impl becomes that function; without a snapshot, a
	 * rollback to the creating module would re-apply the function it never supplied.
	 * @param {string} apiPath - API path of the entries.
	 * @param {object} wrapper - The raw wrapper whose impl is about to change.
	 * @param {*} impl - The wrapper's impl before the change.
	 * @param {Function} resolve - Maps a recorded value to its raw wrapper (or null).
	 * @param {string|null} [incoming=null] - The module whose content the wrapper is about to hold: its own
	 *   entry keeps recording the wrapper, which then stands on that module's content (#2196).
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.pinLiveEntries("plugins", wrapper, previousImpl, resolveWrapper);
	 */
	pinLiveEntries(apiPath, wrapper, impl, resolve, incoming = null) {
		for (let ofIndex = 0, ofList = MapMethods.get(this.pathToModule, apiPath) ?? []; ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			if (entry.moduleID !== incoming && resolve(entry.value) === wrapper) this.#recordValue(entry, impl);
		}
	}

	/**
	 * Set what an entry records. The Proxy mark follows the value (#1627), as it follows every value overwrite in
	 * register() and restoreEntry().
	 * @param {Object} entry - The entry.
	 * @param {*} value - The value.
	 * @param {PropertyDescriptor} [descriptor] - The member's descriptor as the module's own build holds it,
	 *   when the caller read it off the build instead of the live node (#2196). An accessor descriptor records
	 *   the member as the accessor it is — `kind` "accessor", no value, the accessor's own pairs kept — so a
	 *   removal puts the accessor back and a merge decides it as the leaf it is.
	 * @returns {void}
	 * @private
	 */
	#recordValue(entry, value, descriptor) {
		if (descriptor !== undefined && !("value" in descriptor)) {
			// An accessor: the record holds the accessor itself, never a value read out of it (#2196). The pairs
			// are the module's own, with an adoption's rebinding undone — what the module's build holds.
			const pairs = originalAccessor(descriptor);
			entry.kind = "accessor";
			entry.value = undefined;
			entry.descriptor = { __proto__: null, get: pairs.get, set: pairs.set, enumerable: descriptor.enumerable !== false };
			entry.frontsUserProxy = false;
			return;
		}
		entry.kind = resolveWrapper(value) ? "node" : "value";
		entry.descriptor = { __proto__: null, enumerable: descriptor ? descriptor.enumerable !== false : true };
		entry.value = value;
		entry.frontsUserProxy = value !== null && typeof value === "object" && frontsUserProxy(value);
	}

	/**
	 * Record what a module contributes at a path once its rebuild is applied (#2196): the node itself where the node stands
	 * on it, its own value where another module's stands there, so a later remove finds this reload's code.
	 * @param {string} moduleID - The reloaded module.
	 * @param {string} apiPath - The api path.
	 * @param {*} value - Its contribution.
	 * @returns {void}
	 * @public
	 */
	recordContribution(moduleID, apiPath, value) {
		const entry = ArrayMethods.find(this.getPathHistory(apiPath), (held) => held.moduleID === moduleID);
		if (entry) this.#recordValue(entry, value);
	}

	/**
	 * Take the next mount rank, moving the counter on. Called at the synchronous entry of an add —
	 * `addApiComponent`'s own, or a caller's that already awaits in front of it (the `api.add` facade,
	 * a module mount), which hands the number in — so concurrent adds hold numbers in the order they
	 * were invoked, whatever order their builds land (#2139). A number an add never arms is just
	 * skipped.
	 * @returns {number} The rank.
	 * @public
	 */
	takeMountRank() {
		return this.#nextMountRank++;
	}

	/**
	 * Open a mount's placement: take the number that says when this mount's content lands, and hold it
	 * for the registrations the mount makes until its add is done. Called once by the add, before it
	 * places its content (#2139). The mount rank stays the start order; this is the landing order, and
	 * merge loss and who is live read it — when adds overlap, the one that places first is the one the
	 * live tree was composed from, whoever started first.
	 * @param {string} moduleID - The module the mount places.
	 * @param {string} endpoint - The path the mount places at.
	 * @param {number} [placed] - The number the placement takes, when the caller re-runs a placement
	 *   that already took one: a reload re-runs its module's mount placement at the number that mount
	 *   took when it landed — the replay re-runs the adds, and the module's add sits where it sat
	 *   (#2196). An add omits it and takes a fresh number here.
	 * @returns {number|undefined} The placement number, or undefined for a malformed id.
	 * @public
	 */
	beginMountPlacement(moduleID, endpoint, placed) {
		// The guard mirrors armMountRecord's: callers pass a real string moduleID.
		if (typeof moduleID !== "string" || !moduleID) return undefined;
		const taken = placed ?? this.#nextPlacementRank++;
		MapMethods.set(this.#activePlacements, moduleID, { endpoint, placed: taken });
		return taken;
	}

	/**
	 * The placement number the module's mount at `endpoint` took when it landed (#2139): the number a
	 * reload re-runs that mount's placement on, so its rebuild settles where the add sat.
	 * @param {string} moduleID - The module.
	 * @param {string} endpoint - The mount endpoint (`"."` or `""` for a base or root mount).
	 * @returns {number|undefined} The recorded placement number, or undefined when the module holds no
	 *   recorded placement there.
	 * @public
	 */
	placementOf(moduleID, endpoint) {
		if (typeof moduleID !== "string" || !moduleID) return undefined;
		const record = MapMethods.get(this.moduleMounts, moduleID);
		if (record) {
			if (endpoint === "." || endpoint === "") return record.basePlaced;
			return MapMethods.get(record.placements, endpoint);
		}
		// A mount record an add counted itself out of — the add gave nothing back and nothing stayed mounted
		// — no longer carries the number its landing took. The entries it placed still do: the reload's
		// replay re-runs the add where it sat, never at a fresh number a later module's landing would then
		// outrank (#2139, #2531).
		let placed;
		const ofList = mapEntries(this.pathToModule);
		for (let ofIndex = 0; ofIndex < ofList.length; ofIndex++) {
			const path = ofList[ofIndex][0];
			if (endpoint !== "." && endpoint !== "" && path !== endpoint && !StringMethods.startsWith(path, `${endpoint}.`)) continue;
			const heldStack = ofList[ofIndex][1];
			for (let index = 0; index < heldStack.length; index++) {
				const entry = heldStack[index];
				if (entry.moduleID !== moduleID || entry.placed === undefined) continue;
				if (placed === undefined || entry.placed > placed) placed = entry.placed;
			}
		}
		return placed;
	}

	/**
	 * Close a mount's placement: the add is done (it landed, was rejected, or threw), and later
	 * registrations of the id read the mount's recorded number instead of an open one (#2139). Before
	 * the slot goes, the mount's entries are settled on the number it took: the build registered them
	 * with no placement of the mount open, so they carry fresh numbers from the shared counter and
	 * their merge losses were decided against the world as it stood then — not against what had landed
	 * by the time this mount placed. The content lands with the mount that placed it, so each entry
	 * carries the mount's number and loses to what was live below its own landing. Only the entries at
	 * paths under the mount's own endpoint are touched: another mount of the same id keeps its entries
	 * where it placed them.
	 * @param {string} moduleID - The module whose placement closes.
	 * @returns {void}
	 * @public
	 */
	endMountPlacement(moduleID) {
		this.settleMountPlacement(moduleID);
		MapMethods.delete(this.#activePlacements, moduleID);
	}

	/**
	 * Settle the open placement's entries on the number it took and decide their losses, leaving it open: a reload
	 * asks this before it places the rebuilt tree, so the placing reads who is live from the record (#2196).
	 * @param {string} moduleID - The module whose placement is open.
	 * @returns {void}
	 * @public
	 */
	settleMountPlacement(moduleID) {
		if (typeof moduleID !== "string" || !moduleID) return;
		const active = MapMethods.get(this.#activePlacements, moduleID);
		if (active) {
			for (const apiPath of setValues(MapMethods.get(this.moduleToPath, moduleID))) {
				// A root-level add places at every path the id holds; a mount at a path places what landed
				// at and below it.
				if (!this.#underEndpoint(apiPath, active.endpoint)) continue;
				const stack = MapMethods.get(this.pathToModule, apiPath);
				if (!stack || stack.length === 0) continue;
				// What landed before this mount: an entry with a placement number at or below the mount's
				// own. Another mount's build entries carry none yet — they land when that mount places.
				const landedOthers = this.#landedBefore(stack, active.placed, null, moduleID);
				const live = this.#liveEntry(landedOthers);
				for (let index = 0; index < stack.length; index++) {
					const entry = stack[index];
					if (entry.moduleID !== moduleID) continue;
					entry.placed = active.placed;
					// A leaf the rebuild refreshed is the lone-value decision (#2531): at a path another module's
					// container holds, it goes beneath what stands there now, whatever landed first. The replay's
					// past window never saw the container that holds members at the path, and deciding the leaf
					// against it would flip a settled standing the tree never gave up.
					const nowLive =
						isLeafValue(entry.value) && !isCallableValue(entry.value) ? this.#liveEntry(filterList(stack, (held) => held !== entry)) : live;
					// The settle decides as the mount itself: the entry's `source` is whatever re-touched
					// it last — the confirming walk that carried the value overwrites it to
					// "subtree-confirm", and a confirm source is excluded from every loss decision by
					// design (#372) — so the re-decision would read as "no loss" for every entry and
					// the settle would clear the very flags it exists to set. The decision here is the
					// placement's own, taken on the number this mount took.
					// A loss whose winner was removed stands beneath what came back live then, wherever that landed.
					const standing =
						entry.isMergeLoss && (!nowLive || nowLive.isMergeLoss)
							? this.#liveEntry(this.#landedBefore(stack, Infinity, null, moduleID))
							: nowLive;
					// Others that are all losses lost to this module: added again, it is still the one live.
					entry.isMergeLoss =
						!standing?.isMergeLoss &&
						this.#losesMerge(
							standing,
							moduleID,
							entry.value,
							REGISTRATION_SOURCE_AUTHORITATIVE,
							entry.collisionMode,
							apiPath,
							// An accessor's decision is the accessor it is, never the undefined value its record holds (#2196).
							entry.kind === "accessor"
						);
				}
			}
		}
	}

	/**
	 * The placement number a registration of `moduleID` at `apiPath` carries (#2139): an open placement
	 * of the id's is its number; else, for anything but a created member, the number of the id's mount
	 * whose endpoint the path sits under — the members a lazy mount registers later land with the mount
	 * that placed them, not at their own materialization; else, while an add of the id is under way
	 * with no placement of its open, undefined — the build registers before the mount places, and the
	 * number the mount takes is given at its placement, where {@link OwnershipManager#endMountPlacement}
	 * settles the entries the build made; else a fresh number, taken in registration order — a base load
	 * composes in the order it registers, and a member a module created at runtime lands when it was
	 * created, not with the mount that placed the module.
	 * @param {string} moduleID - The module registering.
	 * @param {string} apiPath - The path being registered.
	 * @param {string} source - The registration's source (see {@link OwnershipManager#register}).
	 * @returns {number|undefined} The placement number, or undefined for a build-time registration of
	 *   an add still to place.
	 * @private
	 */
	#placementRankFor(moduleID, apiPath, source) {
		const active = MapMethods.get(this.#activePlacements, moduleID);
		if (active) return active.placed;
		const record = MapMethods.get(this.moduleMounts, moduleID);
		if (source !== CREATED_SOURCE) {
			let best = null;
			for (const ofEntry of mapEntries(record?.placements)) {
				const endpoint = ofEntry[0];
				if (this.#underEndpoint(apiPath, endpoint) && (best === null || endpoint.length > best[0].length)) best = ofEntry;
			}
			if (best !== null) return best[1];
			// The base load was there before every add: its lazy members register late, but landed with it.
			if (record?.basePlaced !== undefined) return record.basePlaced;
		}
		// An add of the id is under way and its placement is not open: its build's registrations are
		// settled on the number the mount takes, so they carry none yet.
		if (record && record.pending > 0) return undefined;
		return this.#nextPlacementRank++;
	}

	/**
	 * The entry live at a path among `stack`: the non-loss entry no replace holds off the api whose
	 * content landed last — the greatest placement number, not the latest start (#2139). Falls back to
	 * the latest-placed loss entry when every entry is a loss, the way the start-order scan fell back
	 * to the last entry.
	 * @param {Array<Object>} stack - A path's ownership stack.
	 * @returns {Object|undefined} The live entry, or undefined for an empty stack.
	 * @private
	 */
	/**
	 * The entries at a path that had already landed when content placed at `bound`: an entry whose
	 * placement number is set and at or below it — another mount's build entries carry none yet, and
	 * the excluded entry, or every entry of the excluded module, is not among them (#2139). One
	 * answer for every place that needs "what landed before": the settle, a fresh registration's
	 * merge-loss decision, and the re-decision loop over a late arrival all read this.
	 * @param {Array<Object>} stack - A path's ownership stack.
	 * @param {number} bound - The placement number to read against.
	 * @param {Object} [exceptEntry=null] - An entry to leave out (the one being decided).
	 * @param {string} [exceptModule=null] - A module whose entries all leave out (the mount settling).
	 * @returns {Array<Object>} The landed entries.
	 * @private
	 */
	#landedBefore(stack, bound, exceptEntry = null, exceptModule = null) {
		return filterList(
			stack,
			(held) =>
				held.placed !== undefined &&
				held.placed <= bound &&
				held !== exceptEntry &&
				(exceptModule === null || held.moduleID !== exceptModule)
		);
	}

	/**
	 * Whether `path` sits at or under `endpoint` — the endpoint itself, a descendant of it, or any
	 * path at all when the endpoint is empty (a root-level add places at every path the id holds,
	 * and a root prefix scopes everything) (#2139). One answer for the settle's endpoint scoping,
	 * the record-placement lookup, the placement-mode match and the snapshot's prefix.
	 * @param {string} path - The path to test.
	 * @param {string} endpoint - The mount endpoint or scope prefix, or "" for every path.
	 * @returns {boolean} Whether the path is the endpoint's or under it.
	 * @private
	 */
	#underEndpoint(path, endpoint) {
		return endpoint === "" || path === endpoint || StringMethods.startsWith(path, `${endpoint}.`);
	}

	#currentEntry(stack) {
		// Unreachable: every caller passes a non-empty stack — getCurrentOwner() returns early on an
		// empty/absent stack before calling here, and the removePath() call sites reach here only after
		// their own non-empty guard / the stack.length===0 delete branch. Kept as a defensive floor.
		/* v8 ignore if */
		if (!stack || stack.length === 0) return undefined;
		let fallback;
		for (let i = stack.length - 1; i >= 0; i--) {
			if (stack[i].shadowedBy) continue;
			if (!stack[i].isMergeLoss) return stack[i];
			if (fallback === undefined) fallback = stack[i];
		}
		return fallback;
	}

	#liveEntry(stack) {
		// Unreachable: every caller passes a non-empty stack.
		/* v8 ignore if */
		if (!stack || stack.length === 0) return undefined;
		let live;
		let fallback;
		const placed = this.#byPlacement(filterList(stack, (held) => !held.shadowedBy));
		// A merge refusal waits in line: when every entry is a loss, the earliest-placed merge loss
		// takes the path and the later merge losses stay dormant behind it (#1772). Losses recorded
		// under other modes keep the latest-placed fallback (#2196).
		for (let i = 0; i < placed.length && fallback === undefined; i++) {
			const held = placed[i];
			if (held.isMergeLoss && held.collisionMode === "merge") fallback = held;
		}
		for (let i = placed.length - 1; i >= 0 && fallback === undefined; i--) {
			const held = placed[i];
			if (held.isMergeLoss) fallback = held;
		}
		for (let i = 0; i < placed.length; i++) {
			const held = placed[i];
			// A loss stands only while what it lost to is there; a merge-replace takes no function's place without one.
			if (
				live === undefined
					? held.isMergeLoss
					: (held.isMergeLoss || held.collisionMode === "merge-replace") &&
						this.#losesMerge(
							live,
							held.moduleID,
							held.value,
							REGISTRATION_SOURCE_AUTHORITATIVE,
							held.collisionMode,
							held.apiPath,
							held.kind === "accessor"
						)
			)
				continue;
			live = held;
		}
		return live ?? fallback;
	}

	/**
	 * The entries of a path in the order their content was placed, the one live there last.
	 * @param {string} apiPath - The api path.
	 * @returns {Array<Object>} The entries.
	 * @public
	 */
	placementOrder(apiPath) {
		return this.#orderOf(this.getPathHistory(apiPath));
	}

	/**
	 * A new list of `entries` in the order their content was placed, earliest first.
	 * @param {Array<Object>} entries - Ownership entries.
	 * @returns {Array<Object>} The sorted list.
	 * @private
	 */
	#byPlacement(entries) {
		return ArrayMethods.sort(copyList(entries), (one, other) => (one.placed ?? -1) - (other.placed ?? -1));
	}

	/**
	 * A stack's entries in the order their content was placed, the live one last.
	 * @param {Array<Object>} stack - The stack.
	 * @returns {Array<Object>} The entries.
	 * @private
	 */
	#orderOf(stack) {
		if (stack.length === 0) return [];
		const live = this.#liveEntry(stack);
		const others = this.#byPlacement(filterList(stack, (entry) => entry !== live));
		return live ? concatLists(others, [live]) : others;
	}

	/**
	 * The entry whose function fills a namespace's function slot at `apiPath` (API-RULES Rule 17): the
	 * collision mode decides again among the modules that remain — under `merge` the first that remains,
	 * under `merge-replace` the last — read in placement order, the one list, no order of its own (#533).
	 * `add` and `reload` decide the same rule on their own inputs (an existing slot keeps its function, a
	 * merge-replace takes the incoming one); the removal resolves it again here, and this is the answer
	 * every caller reads.
	 * @param {string} apiPath - The namespace's api path.
	 * @returns {Object|undefined} The entry supplying the slot's function, or undefined when none remains.
	 * @public
	 */
	namespaceFunctionEntry(apiPath) {
		return this.#functionEntry(this.placementOrder(apiPath));
	}

	/**
	 * {@link OwnershipManager#namespaceFunctionEntry} over entries already in placement order, the live one last.
	 * @param {Array<Object>} order - The entries.
	 * @returns {Object|undefined} The entry supplying the function.
	 * @private
	 */
	#functionEntry(order) {
		const live = this.#liveEntry(order);
		if (live === undefined || isCallableValue(live.value)) return live;
		// A function is merged into a namespace only: a value takes none, and what a replace placed stands alone.
		if (live.collisionMode === "replace" || !isPlainContainer(live.value)) return undefined;
		// Read on the placement number itself: the earliest placed is Rule 17's "the first", the latest "the incoming one".
		const suppliers = this.#byPlacement(filterList(order, (entry) => !entry.shadowedBy && isCallableValue(entry.value)));
		if (suppliers.length === 0) return undefined;
		return live.collisionMode === "merge-replace" ? suppliers[suppliers.length - 1] : suppliers[0];
	}

	/**
	 * What the node at `apiPath` stands on now (#2196): the content of the entry the picker names, and the
	 * function the node answers a call with. The one answer every remove, revert and reload applies.
	 * @param {string} apiPath - The api path.
	 * @param {{moduleID: string, value: *}} [incoming] - Content a rebuild of that module is about to place here, read in
	 *   place of what its entry records.
	 * @returns {{moduleID: string, filePath: (string|null), kind: string, descriptor: (Object|null), node: (object|null), content: *, call: *, callFrom: (string|null), placed: Array<Object>}|null} The live
	 *   entry's module and file, what the member is (a node, a value or an accessor) with the accessor's own
	 *   descriptor when it is one, the raw node it records (null for a plain value), its content, and the function that
	 *   fills the slot (undefined when none does) with the module it comes from, and every entry in the order it was placed, which is the order the
	 *   node lists its members in; null when nothing owns the path.
	 * @public
	 *
	 * @description
	 * An entry that records the live node itself stands for what the node holds: a node about to take another module's
	 * content pins such entries to theirs first ({@link OwnershipManager#pinLiveEntries}).
	 */
	standingAt(apiPath, incoming, exclude = null) {
		const held = this.getPathHistory(apiPath);
		const order = this.#orderOf(
			incoming === undefined
				? exclude === null
					? held
					: filterList(held, (entry) => entry.moduleID !== exclude)
				: mapList(held, (entry) =>
						entry.moduleID === incoming.moduleID
							? {
									__proto__: null,
									...entry,
									value: incoming.value,
									kind: incoming.descriptor !== undefined && !("value" in incoming.descriptor) ? "accessor" : (incoming.kind ?? entry.kind),
									descriptor: incoming.descriptor ?? entry.descriptor
								}
							: entry
					)
		);
		// Nothing stands where every entry is held off the api by a replace.
		const entry = this.#liveEntry(order);
		if (entry === undefined) return null;
		const node = resolveWrapper(entry.value);
		const supplier = this.#functionEntry(order);
		const supplierNode = resolveWrapper(supplier?.value);
		return {
			moduleID: entry.moduleID,
			filePath: entry.filePath ?? null,
			// What the member is (#2196): a node, a plain value or an accessor, with the accessor's own
			// descriptor when it is one — the put-back defines an accessor, never a value read out of it.
			kind: entry.kind ?? (node ? "node" : "value"),
			descriptor: entry.descriptor ?? null,
			node,
			content: node ? node.____impl : entry.value,
			call: supplierNode ? supplierNode.____impl : supplier?.value,
			callFrom: supplier?.moduleID ?? null,
			placed: this.#byPlacement(order)
		};
	}

	/**
	 * Count one add of a module in on its mount record before its first registration, so the rank is
	 * taken when the add starts: concurrent adds take theirs in the order they start, and the add's own
	 * registrations read the record the number lives on (#2139). The rule in one sentence: adds of one
	 * id that overlap share one number, taken when the first of them starts, and it is given back when
	 * none of them is left and nothing is mounted. The first add of the id makes the record, and it is
	 * the add's taken number the record holds — a number handed in by a caller that took it at its own
	 * entry, or one this takes from the counter when no number was handed in; only the add that makes
	 * the record spends it, so a sibling add's number is skipped. Every add of the id counts itself in
	 * on the same record, so a sibling add's failure cannot take the number the record holds. The
	 * endpoint is recorded by {@link OwnershipManager#setModuleEndpoint} when the mount lands; an add
	 * that gives nothing back counts itself out again (see
	 * {@link OwnershipManager#dropMountRecordIfUnused}), so the number is not kept by the id once no
	 * add of it is under way and nothing is mounted.
	 * @param {string} moduleID - Module identifier.
	 * @param {number} [rank] - The mount rank the add took at its entry; taken from the counter when
	 *   no number was handed in.
	 * @returns {Object|undefined} The record this add counted itself in on, or undefined for a
	 *   malformed id. The caller passes it back to {@link OwnershipManager#dropMountRecordIfUnused},
	 *   which counts the add out on THIS record, not on whatever the map holds by then — a full
	 *   reload during the add replaces this manager, and the replacement's record for the id is not
	 *   one this add counted itself into (#2139).
	 * @public
	 */
	armMountRecord(moduleID, rank) {
		// The guard mirrors setModuleEndpoint's: callers pass a real string moduleID.
		/* v8 ignore else */
		if (typeof moduleID === "string" && moduleID) {
			let record = MapMethods.get(this.moduleMounts, moduleID);
			if (!record) {
				record = { rank: rank ?? this.takeMountRank(), endpoints: new Set(), pending: 0, placements: new Map() };
				MapMethods.set(this.moduleMounts, moduleID, record);
			}
			// One more add of this id is under way. Its number is the record's — given once, when the
			// first add of the batch started — and it stays with the id until the last add of the batch
			// is done and nothing is mounted (#2139).
			record.pending += 1;
			return record;
		}
		return undefined;
	}

	/**
	 * Count one add of a module out of its mount record — an add that gave nothing back (it threw, or a
	 * skip/warn collision rejected it outright) as much as one that landed: the record goes when no add
	 * of the id is under way any more and nothing is mounted at it, so the number it took does not stay
	 * with the id beyond the batch (#2139). The add counts itself out on the record
	 * {@link OwnershipManager#armMountRecord} handed back, not on a lookup by id: a full reload during
	 * the add replaced this manager, and a record this add never counted itself into must not go
	 * negative under its count-out (#2139). The record is deleted only when the map still holds it —
	 * the replacement manager's record for the id is a different one, and stays as it is. A record that
	 * existed before the add, or one whose endpoint another mount of the id recorded meanwhile, stays
	 * until its own adds are done and its mounts are gone.
	 * @param {string} moduleID - Module identifier.
	 * @param {Object} [armed] - The record the add counted itself in on, as armMountRecord returned.
	 * @returns {void}
	 * @public
	 */
	dropMountRecordIfUnused(moduleID, armed) {
		const record = typeof moduleID === "string" && moduleID ? armed : undefined;
		if (!record) return;
		// One add of this id is done. The record goes only when the last add of the id counted itself
		// out and nothing is mounted at it: an add still loading, or a mount that landed, keeps the
		// number the record holds (#2139).
		record.pending -= 1;
		if (record.pending === 0 && SetMethods.size(record.endpoints) === 0 && MapMethods.get(this.moduleMounts, moduleID) === record)
			MapMethods.delete(this.moduleMounts, moduleID);
	}

	/**
	 * Record a module's mount endpoint (the apiPath it was loaded/added at).
	 * This is the module's ownership root — the subtree it is allowed to write
	 * to via `self.X = …`. Base modules use `"."`.
	 * @param {string} moduleID - Module identifier.
	 * @param {string} endpoint - Mount endpoint (`"."` for base modules).
	 * @returns {void}
	 * @public
	 */
	setModuleEndpoint(moduleID, endpoint) {
		// Callers (addApiComponent, base load) always pass a real string moduleID;
		// the type guard is defensive against a malformed/absent ID.
		/* v8 ignore else */
		if (typeof moduleID === "string" && moduleID) {
			MapMethods.set(this.moduleEndpoints, moduleID, endpoint);
			let record = MapMethods.get(this.moduleMounts, moduleID);
			if (!record) {
				// The rank is given once, when the record is made; a second mount of the same module keeps it.
				// It never changes afterwards and is never reused, so removing an earlier module never shifts
				// a later module's place (#2139).
				record = { rank: this.#nextMountRank++, endpoints: new Set(), pending: 0, placements: new Map() };
				MapMethods.set(this.moduleMounts, moduleID, record);
			}
			SetMethods.add(record.endpoints, endpoint);
			if (endpoint === ".") record.basePlaced ??= this.#nextPlacementRank++;
			// The placement number the mount took, recorded where its content landed: the members it
			// registers later — a lazy mount's, once its folders load — read it here (#2139).
			const active = MapMethods.get(this.#activePlacements, moduleID);
			if (active) {
				if (!record.placements) record.placements = new Map();
				MapMethods.set(record.placements, endpoint, active.placed);
			}
		}
	}

	/**
	 * Every live mount endpoint of a module (#625): one id may be mounted at several paths.
	 * @param {string} moduleID - Module identifier.
	 * @returns {string[]} The endpoints; empty when the module is not mounted.
	 * @public
	 */
	getModuleMounts(moduleID) {
		return setToArray(MapMethods.get(this.moduleMounts, moduleID)?.endpoints);
	}

	/**
	 * Forget one mount endpoint of a module (#625). When another mount remains and the recorded endpoint was this
	 * one, the recorded endpoint becomes a remaining mount.
	 * @param {string} moduleID - Module identifier.
	 * @param {string} endpoint - The mount endpoint removed.
	 * @returns {number} How many mounts the module has left.
	 * @public
	 */
	releaseMount(moduleID, endpoint) {
		const record = MapMethods.get(this.moduleMounts, moduleID);
		if (!record) return 0;
		SetMethods.delete(record.endpoints, endpoint);
		if (SetMethods.size(record.endpoints) === 0) {
			// The number the record holds stays while an add of the id is under way: it was given when
			// that add started, before this removal (#2139).
			if (!record.pending) MapMethods.delete(this.moduleMounts, moduleID);
			return 0;
		}
		if (MapMethods.get(this.moduleEndpoints, moduleID) === endpoint)
			MapMethods.set(this.moduleEndpoints, moduleID, ArrayMethods.at(setToArray(record.endpoints), -1));
		return SetMethods.size(record.endpoints);
	}

	/**
	 * Look up a module's mount endpoint.
	 * @param {string} moduleID - Module identifier.
	 * @returns {string|undefined} The mount endpoint, or undefined if unknown.
	 * @public
	 */
	getModuleEndpoint(moduleID) {
		return MapMethods.get(this.moduleEndpoints, moduleID);
	}

	/**
	 * Record the collision mode an `api.add()` places a module's content under at `endpoint` (#524).
	 * @param {string} moduleID - Module identifier.
	 * @param {string} endpoint - The add's mount path (`""` for a root-level add).
	 * @param {string|null} collisionMode - The add's resolved collision mode. Only `"replace"` and
	 *   `"merge-replace"` are recorded; any other value (or `null`) clears the endpoint's record.
	 * @returns {string|null} The mode previously recorded for this endpoint, for a caller to restore
	 *   with a second call when the add is abandoned.
	 * @public
	 *
	 * @description
	 * Under `"replace"`/`"merge-replace"` (`forceOverwrite` included) the incoming module's content is
	 * what goes live at every path it provides. The registrations made while that content is built and
	 * materialized — wrapper construction, lazy materialization, impl reassignment — come through the
	 * generic `impl:created`/`impl:changed` subscribers, which otherwise only know the instance's default
	 * collision mode and would record the incoming module as a merge loser wherever another module's
	 * function already sits. {@link OwnershipManager#getPlacementMode} lets them register with the mode
	 * that actually decided placement instead, including for a lazy leaf that materializes after the
	 * add has returned.
	 *
	 * @example
	 * const previous = ownership.setPlacementMode("shadow", "launcher.session", "replace");
	 */
	setPlacementMode(moduleID, endpoint, collisionMode) {
		const modes = MapMethods.get(this.placementModes, moduleID);
		const previous = (modes == null ? undefined : MapMethods.get(modes, endpoint)) ?? null;
		if (collisionMode === "replace" || collisionMode === "merge-replace") {
			if (modes) MapMethods.set(modes, endpoint, collisionMode);
			else MapMethods.set(this.placementModes, moduleID, mapFrom([[endpoint, collisionMode]]));
		} else if (modes) {
			MapMethods.delete(modes, endpoint);
			if (MapMethods.size(modes) === 0) MapMethods.delete(this.placementModes, moduleID);
		}
		return previous;
	}

	/**
	 * Look up the collision mode a module's content at `apiPath` was placed under (#524).
	 * @param {string} moduleID - Module identifier.
	 * @param {string} apiPath - API path being registered.
	 * @returns {string|null} `"replace"` or `"merge-replace"` when `apiPath` lies at or below an endpoint
	 *   the module was added at under that mode (the deepest such endpoint wins); otherwise `null`.
	 * @public
	 *
	 * @example
	 * ownership.getPlacementMode("shadow", "launcher.session.store.create"); // "replace"
	 */
	getPlacementMode(moduleID, apiPath) {
		const modes = MapMethods.get(this.placementModes, moduleID);
		if (!modes || typeof apiPath !== "string") return null;
		let match = null;
		let matchLength = -1;
		for (const ofEntry of mapEntries(modes)) {
			const endpoint = ofEntry[0],
				mode = ofEntry[1];
			const covers = this.#underEndpoint(apiPath, endpoint);
			if (covers && endpoint.length > matchLength) {
				match = mode;
				matchLength = endpoint.length;
			}
		}
		return match;
	}

	/**
	 * Register module ownership of API path with its value
	 * @param {Object} options - Registration options
	 * @param {string} options.moduleID - Module identifier
	 * @param {string} options.apiPath - API path being registered
	 * @param {*} options.value - The actual function/object being registered
	 * @param {string} [options.source="core"] - Source of registration
	 * @param {string} [options.collisionMode="error"] - Collision mode: skip, warn, error, merge, replace
	 * @param {string} [options.filePath=null] - File path of the module source (for metadata tracking)
	 * @param {string[]|null} [options.exportPath=null] - Access path within `filePath`'s module namespace
	 *   that produced `value` (`["add"]`, `["default"]`, `["default", "member"]`); `null` when the value
	 *   has no module origin (#484).
	 * @param {Object<string, string[]>|null} [options.memberExportPaths=null] - Per-key exportPaths for a
	 *   value composed from several exports (#484).
	 * @returns {Object|null} Registration entry or null if skipped
	 * @public
	 */
	register({
		moduleID,
		apiPath,
		value,
		descriptor = undefined,
		source = "core",
		collisionMode = "error",
		filePath = null,
		exportPath = null,
		memberExportPaths = null,
		claimPlacement = false
	}) {
		// Validate inputs
		if (!moduleID || typeof moduleID !== "string") {
			throw new this.SlothletError("OWNERSHIP_MODULE_ID_INVALID", { module: moduleID });
		}
		// Allow empty string for root-level registrations
		if (apiPath !== "" && (!apiPath || typeof apiPath !== "string")) {
			throw new this.SlothletError("OWNERSHIP_API_PATH_INVALID", { path: segmentsOf(apiPath) });
		}

		// Guard: reject registration for modules that have been explicitly unregistered.
		// This prevents stale ownership entries from being re-created when async lazy
		// materialization completes after a module has already been removed via api.remove().
		if (SetMethods.has(this._unregisteredModules, moduleID)) {
			return null;
		}

		// Check for conflicts
		const currentOwner = this.getCurrentOwner(apiPath);
		if (currentOwner && currentOwner.moduleID !== moduleID) {
			// A registration that carries the member the standing entry already holds is a re-attribution
			// of that member, not a new one (#2196): an adoption that re-adopts an applied build over a
			// standing node constructs the build's wrappers under the standing node's module, and the
			// wrapper's impl:changed registration would take the path from the member's own module — the
			// standing owner keeps its member. The same holds when the registration comes from the
			// standing owner's own file: the member is that module's, whoever's node re-adopted it (a
			// reload's re-adopt of an edited member lands before the owner's own re-registration). A
			// member a module brings that the standing one does not hold carries its own value from its
			// own file and falls through to the modes below: a merge loser's own member, a
			// collision-decided takeover.
			if (
				(value !== undefined && value !== null && value === currentOwner.value) ||
				(filePath !== null && filePath === currentOwner.filePath)
			) {
				return null;
			}
			// Handle conflict based on collision mode
			if (collisionMode === "merge" || collisionMode === "replace" || collisionMode === "merge-replace") {
				// Allow registration - will merge or replace
			} else if (collisionMode === "skip") {
				// Skip registration silently
				return null;
			} else if (collisionMode === "warn") {
				// Skip registration but emit warning (printed unless the instance is silent)
				new this.SlothletWarning("WARNING_OWNERSHIP_CONFLICT", {
					path: segmentsOf(apiPath),
					owner: currentOwner.moduleID,
					incoming: moduleID
				});
				return null;
			} else {
				// error mode - throw
				throw new this.SlothletError("OWNERSHIP_CONFLICT", {
					path: segmentsOf(apiPath),
					owner: currentOwner.moduleID,
					incoming: moduleID
				});
			}
		}

		// Add to moduleToPath
		if (!MapMethods.has(this.moduleToPath, moduleID)) {
			MapMethods.set(this.moduleToPath, moduleID, new Set());
		}
		SetMethods.add(MapMethods.get(this.moduleToPath, moduleID), apiPath);

		// Add to pathToModule stack
		if (!MapMethods.has(this.pathToModule, apiPath)) {
			MapMethods.set(this.pathToModule, apiPath, []);
		}

		// Check for duplicate registration - if this moduleID is already in the stack, don't add again
		const stack = MapMethods.get(this.pathToModule, apiPath);
		const existingEntry = ArrayMethods.find(stack, (entry) => entry.moduleID === moduleID);
		if (existingEntry) {
			// Update existing entry instead of creating duplicate
			existingEntry.source = source;
			existingEntry.timestamp = this.clock.now();
			// Do not downgrade a known value to `undefined`: the same path is registered more than
			// once for a leaf (a namespace/marker registration omits the value while the leaf's own
			// registration carries the callable), and under lazy the value-less one can arrive last.
			// Overwriting unconditionally erased the function value, so kindOf misclassified the leaf
			// as data and leaves() dropped it. Guard it exactly as filePath below already is.
			// An accessor is registered by its descriptor: the re-touch carries the accessor the module's
			// own build holds now, and the record keeps it as the accessor it is (#2196).
			if (descriptor !== undefined && !("value" in descriptor)) {
				this.#recordValue(existingEntry, undefined, descriptor);
			} else if (value !== undefined) {
				// All three together, as the fresh registration records them (#2196): a rebuild that turns the
				// member from an accessor into a value — or the reverse — leaves no half of the older build.
				this.#recordValue(existingEntry, value, undefined);
			}
			// The origin (#484) is a (filePath, exportPath) pair: a registration from a DIFFERENT file
			// replaces both together (a stale exportPath must never pair with a new file), while a
			// same-file registration that carries no exportPath — a value-less namespace/marker touch —
			// never downgrades one already recorded, exactly like `value` above.
			if (filePath !== null && filePath !== existingEntry.filePath) {
				existingEntry.exportPath = exportPath;
				existingEntry.memberExportPaths = memberExportPaths;
			} else {
				if (exportPath !== null) existingEntry.exportPath = exportPath;
				if (memberExportPaths !== null) existingEntry.memberExportPaths = memberExportPaths;
			}
			if (filePath !== null) {
				existingEntry.filePath = filePath;
			}
			// A node fronting a module's own Proxy keeps that mark on its entry (#1627): the walks register the node
			// and nothing under it (#1525), so a write to one of the Proxy's members climbs to this path, and the climb
			// must answer only the module that contributed the Proxy — never a module merged onto the node. A
			// value-less registration (a namespace/marker touch) leaves an established mark alone, as the known
			// `value` above is left alone; any new value replaces it, so a rebuild that stops exporting the Proxy
			// clears it.
			if (value !== undefined) {
				existingEntry.frontsUserProxy = value !== null && typeof value === "object" && frontsUserProxy(value);
			}
			// A member the module created at runtime keeps the flag whatever re-registers it (#2196): a rebuild
			// never drops it.
			if (source === CREATED_SOURCE) existingEntry.created = true;
			// A later, more-authoritative registration for the SAME (moduleID, apiPath) pair can
			// correct an earlier call's `isMergeLoss` determination. The framework's generic
			// `impl:created` listener (slothlet.mjs) registers every construction with the
			// instance's DEFAULT collision mode — it has no visibility into a per-call override
			// (e.g. `forceOverwrite`, or a `merge` override on a `replace`-default instance) — and
			// typically fires (from inside the wrapper constructor) BEFORE the caller's own,
			// correctly-collisionMode-aware registration (modes-processor.mjs) for the same pair.
			// Since only the FIRST call for a pair decides the initial flag, this duplicate call,
			// now carrying the real mode, must be able to correct it (#365, #372).
			//
			// ONLY when this duplicate call's source is REGISTRATION_SOURCE_AUTHORITATIVE — see its
			// own doc comment for the full reasoning. In short: every OTHER source that reaches this
			// branch (the generic subscriber's own duplicate re-fire, an unrelated module's merge
			// composition re-touching this module's wrapper, registerSubtree()'s confirming walk)
			// carries no real, freshly-evaluated collision decision, and trusting any of them here
			// flipped an already-correctly-decided entry into a false merge-loss the moment ANY
			// other module shared its path — regressing the ownership rollback-chain test AND (in a
			// second attempt) a routines auth1/auth2 collision test, each via a different one of
			// these unreliable sources (#372 review).
			// Scoped to the same `typeof value === "function"` leaf case the fresh-registration
			// branch below uses — a container/namespace entry is never RE-decided here (a re-touch
			// of a container's wrapper is not a fresh collision), though a fresh container-vs-container
			// merge does flag the incoming side a loss (#2139).
			// A replace registered outside any placement overwrote what was live: it is the content placed last.
			// A registerSubtree claim says the same thing about the module it claims for — the claim makes the
			// module's content live at the path, so it takes its number through this same decision, whatever the
			// entry's shape (the walk claims containers and their leaves alike) (#524).
			const claimed =
				(typeof existingEntry.value === "function" &&
					source === REGISTRATION_SOURCE_AUTHORITATIVE &&
					(collisionMode === "replace" || collisionMode === "merge-replace")) ||
				claimPlacement === true;
			if (typeof existingEntry.value === "function" && source === REGISTRATION_SOURCE_AUTHORITATIVE) {
				// The entry carries the mode its writer registered with: an authoritative re-registration
				// replaces the mode a construction-time subscriber clamped in, so the merge re-decision
				// (which reads collisionMode off the entries above a late arrival) decides on the mode
				// that actually chose the placement (#2139).
				existingEntry.collisionMode = collisionMode;
				if (collisionMode === "replace" || collisionMode === "merge-replace") {
					existingEntry.isMergeLoss = false;
					// The stack keeps start order, and a replace that overwrote what was live is the
					// latest starter among the entries: it takes the stack's last position, so the raw
					// stack's tail names the entry the path's writes ended on — a snapshot taken now and
					// restored later reads the same tail (#372 review — A/merge-B/replace-C, then re-add
					// B with replace: without repositioning, the stack's tail still names C after B's
					// replace overwrote it). The live scan itself reads placement, not position.
					const idx = ArrayMethods.indexOf(stack, existingEntry);
					if (idx !== -1 && idx !== stack.length - 1) {
						listSplice(stack, idx, 1);
						listPush(stack, existingEntry);
					}
					// The repositioning alone answers only the readers that scan the raw stack: the live
					// owner answers by placement number (#2139), and the re-registered entry still carries
					// its original landing's — a later module's newer number keeps winning there. The
					// re-landed content takes a fresh number, as #confirm's claim does (#2196).
					this.#relandEntry(existingEntry);
				} else if (collisionMode === "merge") {
					// A real collision only exists when some OTHER entry is CURRENTLY the non-loser
					// this one must defer to — not merely because other entries exist at all. In the
					// normal A-wins/B-loses merge stack, an authoritative re-registration of A itself
					// must stay non-loss: `stack.length > 1` (true because B is also present) wrongly
					// flagged A too, and #liveEntry() then fell back to B — ownership diverging
					// from the composed tree (#372 review).
					//
					// That OTHER entry must ALSO be function-valued — mirroring the fresh-registration
					// isMergeLoss check below. An object/namespace entry is never itself flagged a loss
					// (a container has no single "winner"), so it always reads as non-loss regardless
					// of whether it genuinely still owns the path; api-assignment.mjs's merge resolution
					// falls through to a direct replace when the existing side is a plain object and
					// the incoming side is callable, meaning a function re-registering here can be the
					// actual live winner even with an object entry sitting in the stack. Treating that
					// object entry as "the non-loser to defer to" wrongly re-flagged the function a
					// loser (#372 review, suppressed finding).
					//
					// The decision itself is the fresh registration's own — #losesMerge, the function a
					// fresh add answers "does this entry take the place of what stands at the path, or
					// go beneath it" with — asked here against what stands: the live entry among the
					// others. A callable re-land over a kept namespace takes the place (O09), a leaf
					// re-land over a held leaf or primitive goes beneath, and an A-wins/B-loses stack's
					// own re-registration stays non-loss because the live scan skips B's loss flag
					// (#372 review, #2196).
					existingEntry.isMergeLoss = this.#losesMerge(
						this.#liveEntry(
							existingEntry.placed === undefined
								? filterList(stack, (entry) => entry !== existingEntry)
								: this.#landedBefore(stack, MapMethods.get(this.#activePlacements, moduleID)?.placed ?? existingEntry.placed, existingEntry)
						),
						moduleID,
						existingEntry.value,
						source,
						collisionMode,
						apiPath,
						// An accessor re-registration is decided by the accessor it is, never by the
						// undefined value its record holds (#2196).
						existingEntry.kind === "accessor"
					);
				}
				// skip/warn/error duplicates are defensive/rejected re-touches, not a fresh
				// collision outcome — never second-guess an already-established isMergeLoss
				// determination here.
			}
			// A registration made inside the mount's own placement reads the mount's placement number:
			// the registrations the build made before the mount placed — the generic impl:created
			// subscriber's — took fresh numbers, and the mount's own re-registration puts its number on
			// the entry it already made (#2139). A re-touch from outside any placement of the id leaves
			// the entry's number alone.
			const active = MapMethods.get(this.#activePlacements, moduleID);
			if (active) existingEntry.placed = active.placed;
			else if (claimed && !MapMethods.has(this.moduleMounts, moduleID)) existingEntry.placed = this.#nextPlacementRank++;
			return existingEntry;
		}

		// A genuine LEAF "merge" collision (a different module's function already owns this exact
		// path) must NOT become the new current owner: merge mode's real tree composition
		// (syncWrapper()) keeps the EXISTING function at a colliding leaf, never the incoming one —
		// unlike replace/merge-replace, where the incoming value does win. Scoped to `typeof value
		// === "function"` deliberately: a CONTAINER/namespace merge (value is an object — two
		// modules' namespaces combining their distinct children under the same path) has no single
		// "winner" to prefer — both genuinely coexist as children, so last-registered-wins is the
		// right (existing) behavior there and must be left alone. Tagged on the entry itself,
		// rather than encoded via stack position, so the determination survives an unrelated LATER
		// entry at this path being removed — #liveEntry()/getCurrentOwner() skip a flagged entry
		// regardless of where it sits in the stack (#372: a merge loser must stay suppressed even
		// after whichever module beat it is itself later removed, not resurface as an accidental
		// new "winner"). Excludes an administrative re-touch (see the duplicate branch above for
		// why) since its `collisionMode` label carries no real collision decision either.
		// Also requires the EXISTING owner's value to be a function: api-assignment.mjs's merge
		// resolution only keeps the existing side when it's actually a callable (wrapper vs wrapper,
		// or wrapper vs plain-merged-into-impl) — when the existing value is a plain object/namespace
		// and the incoming value is callable, mergeApiObjects has no way to merge a function INTO a
		// plain object and falls through to a direct replace, so the incoming registration is the
		// actual live winner despite arriving under "merge". Flagging it a loser there made
		// getCurrentOwner()/getCurrentValue() report the stale, no-longer-live object (#372 review).
		// The mirror shape of the function-vs-function case above: api-assignment.mjs's merge
		// resolution only swaps `targetApi[key]` to the incoming value when the EXISTING side is
		// non-callable and the incoming side is callable (`!existingIsCallable && valueIsCallable`).
		// When it's the other way around — the existing owner is already callable and the incoming
		// registration is a plain object/namespace — there is no matching branch to reassign the
		// slot; the generic wrapper-merge loop below it runs instead, which merges the incoming
		// object's children ONTO the existing callable wrapper and leaves that wrapper's own
		// identity (and therefore `targetApi[key]`) untouched. The incoming object is never the live
		// value in that shape, so its registration must be flagged a loss too, or `#liveEntry()`'s
		// scan hands callers the no-longer-live namespace instead of the
		// still-live callable (#372/#373 review, suppressed finding).
		// A primitive member (an exported string or number) is a leaf like a function: merge keeps whatever
		// already sits at the key (syncWrapper adds only keys the existing namespace lacks), so an incoming value
		// loses to an existing leaf of either kind, and an incoming primitive also loses to an existing namespace.
		// Decided against the modules mounted before this one: a lazy node of an earlier module can load, and register,
		// after a later add did, and the member it brings was there first all the same (#2139).
		// The rank rides the entry: the module's place in the mount order, given once when its mount record was
		// made and never changed afterwards (#2139). The add arms its record before it registers anything
		// (api-manager.mjs), so a registration with no mount record is one from outside any add — it takes the
		// counter's current value, above every assigned rank.
		// The placement number rides beside it: the order this mount's content LANDED in, read by merge
		// loss and by who is live (#2139) — when adds overlap, the live tree was composed in landing
		// order, whoever started first. The stack keeps start order, which is who comes back after a
		// removal; the two orders are the same until adds overlap.
		const rank = MapMethods.get(this.moduleMounts, moduleID)?.rank ?? this.#nextMountRank;
		const placed = this.#placementRankFor(moduleID, apiPath, source);
		// What landed before this registration: an entry with a placement number at or below its own.
		// Another mount's build entries carry none yet — they land when that mount places — and this
		// mount's own build entries are settled on its number when it places.
		const landed = this.#landedBefore(stack, placed);
		// An accessor is registered by its descriptor, with no value read out of it (#2196).
		const accessor = descriptor !== undefined && !("value" in descriptor);
		const isMergeLoss = this.#losesMerge(
			landed.length === stack.length ? currentOwner : this.#liveEntry(landed),
			moduleID,
			value,
			source,
			collisionMode,
			apiPath,
			accessor
		);

		const entry = {
			moduleID,
			rank,
			placed,
			source,
			timestamp: this.clock.now(),
			value,
			apiPath,
			filePath,
			exportPath,
			memberExportPaths,
			isMergeLoss,
			collisionMode,
			// The member is the module's own creation, not its files' (#2196): a rebuild never drops it.
			created: source === CREATED_SOURCE
		};
		this.#recordValue(entry, accessor ? undefined : value, accessor ? descriptor : undefined);
		// The same mark the duplicate branch keeps current (#1627): whatever site recorded the node — the load's
		// confirming walk, the generic impl:created subscriber a lazy materialization fires, a merge — an entry whose
		// value fronts a module's own Proxy answers only that module from a deeper path's climb.
		if (value !== undefined) {
			entry.frontsUserProxy = value !== null && typeof value === "object" && frontsUserProxy(value);
		}

		// Stacked in start order — who comes back after a removal — and the merges stacked above a
		// member arriving late are decided against it again, by placement now: an entry whose content
		// landed after this one loses to what was live before it landed (#2139). A registration with no
		// placement number is a build's, before its mount placed — the mount's own settle covers it and
		// the entries around it, so there is nothing to re-decide here yet.
		const rankBefore = filterList(stack, (held) => !(held.rank > rank));
		listSplice(stack, rankBefore.length, 0, entry);
		if (placed !== undefined) {
			// In landing order: each is decided against what the ones that landed before it were just decided to be.
			for (let index = 0, landing = this.#byPlacement(stack); index < landing.length; index++) {
				const above = landing[index];
				if (above === entry || above.placed === undefined || above.placed <= placed || above.collisionMode !== "merge") continue;
				const landedBefore = this.#landedBefore(stack, above.placed, above);
				// Decided as the placement's own, like the settle: `above`'s `source` may be the
				// confirming re-touch that carried its value, and a confirm source is excluded from
				// every loss decision (#372).
				if (
					this.#losesMerge(
						this.#liveEntry(landedBefore),
						above.moduleID,
						above.value,
						REGISTRATION_SOURCE_AUTHORITATIVE,
						"merge",
						apiPath,
						above.kind === "accessor"
					)
				)
					above.isMergeLoss = true;
			}
		}
		return entry;
	}

	/**
	 * The count of the loads of a module's own registrations (#1606): bumped when the module's own registration is
	 * replaced — a reload, a cross-module `replace` taking its entries off the api, or a removal — and never when
	 * another module merges onto its paths. What a getter of the module ran, and what a caller was told about its
	 * unread getters, hold for the load they were decided in: the getter the node holds after the next load has not
	 * run, whatever its predecessor did.
	 * @param {string} moduleID - The module's id.
	 * @returns {number} The load count, 0 before the module's first replacement.
	 * @public
	 *
	 * @example
	 * ownership.moduleLoadCount("module-a"); // 2 after two reloads
	 */
	moduleLoadCount(moduleID) {
		return MapMethods.get(this.moduleLoads, moduleID) ?? 0;
	}

	/**
	 * Count one more load of a module's own registrations (#1606), as a reload of it does
	 * (see {@link OwnershipManager#moduleLoadCount}).
	 * @param {string} moduleID - The module's id.
	 * @returns {void}
	 * @public
	 */
	noteModuleLoad(moduleID) {
		if (typeof moduleID !== "string" || moduleID === "") return;
		MapMethods.set(this.moduleLoads, moduleID, (MapMethods.get(this.moduleLoads, moduleID) ?? 0) + 1);
	}

	/**
	 * The counter the mount ranks are given from: it only goes up, so a rank is never reused and removing
	 * an earlier module never shifts a later one's place (#2139).
	 * @type {number}
	 */
	#nextMountRank = 0;

	/**
	 * The counter the placement ranks are given from: it only goes up, so a placement number is never
	 * reused and two mounts never share one (#2139). Where the mount rank says who started, the
	 * placement rank says who landed — the order the live tree was actually composed in — and merge
	 * loss and who is live read it.
	 * @type {number}
	 */
	#nextPlacementRank = 0;

	/**
	 * The placement a mount has open, by module id: the number it took and the endpoint it is placing
	 * at. A mount opens it before its content is placed and closes it when the add is done; the
	 * registrations the mount makes while it is open read its number.
	 * @type {Map<string, {endpoint: string, placed: number}>}
	 */
	#activePlacements = new Map();

	/**
	 * Whether a merge registration loses to the entry that was there before it.
	 * @param {object|null|undefined} currentOwner - The entry current before it.
	 * @param {string} moduleID - The module registering.
	 * @param {*} value - What it registers.
	 * @param {string} source - The registration source.
	 * @param {string} collisionMode - The collision mode.
	 * @returns {boolean} True when the earlier entry stays the live one.
	 * @private
	 */
	#losesMerge(currentOwner, moduleID, value, source, collisionMode, apiPath = null, incomingAccessor = false) {
		// The walk's confirming registration of a member the build itself holds is the real decision: it runs
		// inside the add, with the add's own mode, so the record decides it like any other registration
		// (#2196). Only a re-touch of an entry that already stands skips — register()'s duplicate branch
		// keeps its own guards for that.
		if (!currentOwner || currentOwner.moduleID === moduleID) return false;
		const held = currentOwner.value;
		const calls = isCallableValue(value);
		// A merge-replace that brings no function leaves the one held where it is; its members join it (O09).
		// An accessor arrives as a descriptor, with no value: under merge-replace it takes the slot as a
		// function does (#2196).
		if (collisionMode === "merge-replace") return !incomingAccessor && isCallableValue(held) && isPlainContainer(value);
		if (collisionMode !== "merge") return false;
		// An accessor is a leaf there, like a function or a primitive (#2196): a held accessor keeps its slot
		// against anything with content, and an incoming accessor loses to a held leaf or accessor and takes a
		// container's slot, as a function does.
		if (currentOwner.kind === "accessor") return value !== undefined || incomingAccessor;
		if (incomingAccessor) return isLeafValue(held) || isCallableValue(held);
		if (value === undefined) return false;
		if (isLeafValue(held) || isCallableValue(held)) return true;
		if (typeof held !== "object" || held === null || calls || typeof value === "function") return false;
		// A container: a primitive loses to it; another container joins it, unless only the base load is there.
		// The one exception at a mount: the later mount IS the current owner of what it added there, as on
		// next — the clause never takes a container the mount brought, at its endpoint or under it, away
		// from the mount that added it, while the values inside keep their own owners (a leaf the earlier
		// module alone provides has no entry of the later module's to displace it) (#2139). The mount's
		// endpoint is read from its open placement too: the walk registers before the endpoint is recorded,
		// and a reader during the add (the re-emit gate) must see the same answer the settle makes.
		if (isLeafValue(value)) return true;
		// The base-load entries carry counter numbers no mount recorded, and an add merging onto the
		// base takes the path over — the base is the fallback the removal restores, never a competitor
		// the add loses to (the `return false` below). The exemption covers freshly base-loaded
		// containers, not re-lands: a re-land is itself a live placement claim, by the same reasoning
		// that makes a fresh mount one, so a re-landed container answers as a competitor again
		// (#2196) — its classification is this same #mountPlaced answer.
		if (this.#mountPlaced(currentOwner)) {
			if (apiPath !== null) {
				const active = MapMethods.get(this.#activePlacements, moduleID);
				if (active && this.#underEndpoint(apiPath, active.endpoint)) return false;
				const record = MapMethods.get(this.moduleMounts, moduleID);
				if (record) {
					for (const ofEndpoint of setValues(record.endpoints)) {
						if (this.#underEndpoint(apiPath, ofEndpoint)) return false;
					}
				}
			}
			return true;
		}
		return false;
	}

	/**
	 * Whether an entry's placement number is one its module's own mount recorded when it landed
	 * (#2139): entries a mount placed compete by landing order; entries nothing placed — the base
	 * load's — do not.
	 * @param {Object} entry - The ownership entry to check.
	 * @returns {boolean} True when the module's mount recorded this entry's placement number.
	 * @private
	 */
	#mountPlaced(entry) {
		if (entry.placed === undefined) return false;
		// A re-landed entry's number is a fresh counter's, but its content is what a mount placed and
		// the re-land made live again: it competes by landing order all the same (#2196).
		if (entry.relanded) return true;
		const record = MapMethods.get(this.moduleMounts, entry.moduleID);
		if (!record) return false;
		for (const ofPlaced of mapValues(record.placements)) {
			if (ofPlaced === entry.placed) return true;
		}
		return false;
	}

	/**
	 * Mark every entry at `apiPath` and below as taken off the api by a cross-module `replace`.
	 * @param {string} apiPath - The member the replace removed from the live api; `""` for every path.
	 * @param {string} byModuleID - The module whose `replace` removed it.
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * A `replace` swaps a namespace's surface for the incoming module's: a member only the earlier module
	 * provides leaves the api, but its entries stay on record so removing the replacing module can put it back.
	 * While it is off the api nobody owns the path — whoever's value is live owns it, and none is — so the
	 * entries are flagged and skipped as current until {@link OwnershipManager#unshadowSubtree}.
	 *
	 * @example
	 * ownership.shadowSubtree("p.shared.count", "b");
	 */
	shadowSubtree(apiPath, byModuleID) {
		const prefix = `${apiPath}.`;
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.pathToModule); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				path = ofEntry[0];
			if (apiPath !== "" && path !== apiPath && !StringMethods.startsWith(path, prefix)) continue;
			for (let i = 0, stack = ofEntry[1]; i < stack.length; i++) {
				if (stack[i].moduleID !== byModuleID && !stack[i].shadowedBy) {
					stack[i].shadowedBy = byModuleID;
					// While the entry is shadowed its module's registration is off the api: the replace is a load of
					// its own, and what its getters ran, or what a caller was told, holds no more (#1606).
					this.noteModuleLoad(stack[i].moduleID);
				}
			}
		}
	}

	/**
	 * Clear the flag {@link OwnershipManager#shadowSubtree} set for `byModuleID` at `apiPath` and below: the member
	 * is back on the api.
	 * @param {string} apiPath - The member put back; `""` for every path.
	 * @param {string} byModuleID - The module whose `replace` had removed it.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.unshadowSubtree("p.shared.count", "b");
	 */
	unshadowSubtree(apiPath, byModuleID) {
		const prefix = `${apiPath}.`;
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.pathToModule); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				path = ofEntry[0];
			if (apiPath !== "" && path !== apiPath && !StringMethods.startsWith(path, prefix)) continue;
			// Re-admission restores the prior state — the entry keeps the placement number it landed
			// with — so this is not a re-land and takes no fresh number (#2196).
			for (let i = 0, stack = ofEntry[1]; i < stack.length; i++) {
				if (stack[i].shadowedBy === byModuleID) delete stack[i].shadowedBy;
			}
		}
	}

	/**
	 * Mark the member at `apiPath` as one its owner keeps through a rebuild (#2196): a runtime write over an
	 * exported member is the member's own state, so a rebuild never drops the entry a write stands on.
	 * @param {string} apiPath - The api path written.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.markRuntimeWrite("box.plain");
	 */
	markRuntimeWrite(apiPath) {
		const owner = this.getCurrentOwner(apiPath);
		if (owner === null) return;
		const stack = MapMethods.get(this.pathToModule, apiPath);
		const entry = stack === undefined ? undefined : ArrayMethods.find(stack, (held) => held.moduleID === owner.moduleID);
		if (entry) entry.created = true;
	}

	/**
	 * Drop the entries of a rebuild that the new build no longer holds (#2196): after the module's content was
	 * rebuilt at `apiPath`, every entry of `moduleID` below it whose member the fresh build has no key for goes,
	 * with everything the module holds below a dropped member. A member the module created at runtime stays, and
	 * nothing below another mount of the same module is touched. What the module's own `replace` hid at the path
	 * stays hidden — the drop takes the record's entry, never a hidden member back out.
	 * @param {string} moduleID - The rebuilt module.
	 * @param {string} apiPath - The path the rebuild applied at.
	 * @param {Set<string>} freshKeys - The member names the fresh build holds at `apiPath`.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.dropMissing("b", "h.shared.box", setFrom(["plain"]));
	 */
	dropMissing(moduleID, apiPath, freshKeys) {
		if (!freshKeys || SetMethods.size(freshKeys) === 0) return;
		const paths = MapMethods.get(this.moduleToPath, moduleID);
		if (paths === undefined || SetMethods.size(paths) === 0) return;
		const prefix = `${apiPath}.`;
		// Nothing below another mount of the same module answers this rebuild (#2196): a reload at one mount
		// decides only the entries that mount's scope holds.
		const mounts = MapMethods.get(this.moduleMounts, moduleID);
		const otherMounts =
			mounts === undefined ? [] : filterList(setValues(mounts.endpoints ?? setFrom()), (endpoint) => endpoint !== apiPath);
		const underOtherMount = (path) => ArrayMethods.some(otherMounts, (endpoint) => StringMethods.startsWith(path, `${endpoint}.`));
		// Decided per top-level member under apiPath: a member the fresh build has no key for drops with
		// everything the module holds below it, so the members are collected before anything is removed.
		const dropped = new Set();
		for (const path of setValues(paths)) {
			if (path === apiPath || !StringMethods.startsWith(path, prefix) || underOtherMount(path)) continue;
			const rel = StringMethods.slice(path, prefix.length);
			const dot = StringMethods.indexOf(rel, ".");
			const member = dot === -1 ? rel : StringMethods.slice(rel, 0, dot);
			if (SetMethods.has(freshKeys, member)) continue;
			const stack = MapMethods.get(this.pathToModule, path);
			const entry = stack === undefined ? undefined : ArrayMethods.find(stack, (held) => held.moduleID === moduleID);
			// A member the module created at runtime is the module's own whatever its files hold now (#2196).
			if (entry === undefined || entry.created === true) continue;
			SetMethods.add(dropped, member);
		}
		if (SetMethods.size(dropped) === 0) return;
		const droppedList = setToArray(dropped);
		for (const path of setValues(paths)) {
			if (path === apiPath || !StringMethods.startsWith(path, prefix) || underOtherMount(path)) continue;
			const rel = StringMethods.slice(path, prefix.length);
			const droppedMember = ArrayMethods.find(droppedList, (held) => rel === held || StringMethods.startsWith(rel, `${held}.`));
			if (droppedMember === undefined) continue;
			this.#dropEntryAt(path, moduleID);
		}
	}

	/**
	 * Take one entry of `moduleID` at `path` off the record: out of the path's stack and out of the module's
	 * path index. The record's own removal, not {@link OwnershipManager#removePath}'s — a rebuild that no
	 * longer holds the member takes the entry, and the put-back decides the surface (#2196).
	 * @param {string} path - The api path whose entry goes.
	 * @param {string} moduleID - The module whose entry goes.
	 * @returns {void}
	 * @private
	 */
	#dropEntryAt(path, moduleID) {
		const stack = MapMethods.get(this.pathToModule, path);
		if (stack !== undefined) {
			const index = ArrayMethods.findIndex(stack, (entry) => entry.moduleID === moduleID);
			if (index !== -1) {
				listSplice(stack, index, 1);
				if (stack.length === 0) MapMethods.delete(this.pathToModule, path);
			}
		}
		const paths = MapMethods.get(this.moduleToPath, moduleID);
		if (paths !== undefined) SetMethods.delete(paths, path);
	}

	/**
	 * @param {string} moduleID - Module to unregister.
	 * @returns {UnregisterResult} Removal summary.
	 * @public
	 *
	 * @description
	 * Removes all paths owned by the provided moduleID and reports removals and rollbacks.
	 *
	 * @example
	 * const result = ownership.unregister("module-a");
	 */
	unregister(moduleID) {
		this.slothlet._callerGone = true;
		// Mark this module as unregistered so that late-arriving async registrations
		// (e.g., from in-flight lazy materialization) are silently rejected — BEFORE the
		// empty-paths return: a module added with skip holds no path, and its in-flight
		// materialization must not record claims while it is being removed (#2196, finding B).
		SetMethods.add(this._unregisteredModules, moduleID);
		const paths = MapMethods.get(this.moduleToPath, moduleID);
		if (!paths) {
			return { removed: [], rolledBack: [] };
		}

		const removed = [];
		const rolledBack = [];

		for (const apiPath of setValues(paths)) {
			const result = this.removePath(apiPath, moduleID);

			if (result.action === "delete") {
				listPush(removed, apiPath);
			} else if (result.action === "restore") {
				listPush(rolledBack, {
					apiPath,
					restoredTo: result.restoreModuleId
				});
			}
		}

		MapMethods.delete(this.moduleToPath, moduleID);
		MapMethods.delete(this.moduleEndpoints, moduleID);
		// The number the record holds stays while an add of the id is under way: it was given when that
		// add started, before this removal (#2139).
		if (!MapMethods.get(this.moduleMounts, moduleID)?.pending) MapMethods.delete(this.moduleMounts, moduleID);
		MapMethods.delete(this.placementModes, moduleID);
		// The module is gone, so nothing it took off the api with a replace stays hidden: the removal puts
		// those members back (rollback and shadow re-attach), and their modules own them again.
		this.unshadowSubtree("", moduleID);

		return { removed, rolledBack };
	}

	/**
	 * Block a moduleID from any further path registration without removing its current paths.
	 *
	 * @param {string} moduleID - Module to block from re-registration.
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * Sets the same async-race guard {@link OwnershipManager#unregister} sets, but standalone: the scoped
	 * `remove(moduleID, apiPath)` path detaches nodes one at a time via {@link OwnershipManager#removePath}
	 * and never calls `unregister`. Tearing down a lazy node materializes it, and that materialization can
	 * register previously-unregistered descendants (a lazy submodule's leaves) AFTER the removal's target
	 * list was computed — which, on a reload replay, leak back and resurrect the removed subtree. When a
	 * scoped removal empties a module, call this BEFORE the walk so those late registrations are rejected
	 * (register() returns null for a module in this set). Cleared on the next {@link OwnershipManager#clear}
	 * (reload). Only for a full removal — a partial one keeps sibling paths that must still materialize.
	 *
	 * Because this is called only when the module is fully gone, it also drops its {@link OwnershipManager#moduleEndpoints}
	 * entry — `removePath()` deletes the emptied `moduleToPath` set but not the endpoint, and `unregister()`
	 * (the moduleID-only remove's analog) does delete it, so the scoped full-removal must too or a stale
	 * endpoint leaks until the next reload.
	 *
	 * @example
	 * ownership.markUnregistered("plugins-core");
	 */
	markUnregistered(moduleID) {
		this.slothlet._callerGone = true;
		SetMethods.add(this._unregisteredModules, moduleID);
		MapMethods.delete(this.moduleEndpoints, moduleID);
		// The number the record holds stays while an add of the id is under way: it was given when that
		// add started, before this removal (#2139).
		if (!MapMethods.get(this.moduleMounts, moduleID)?.pending) MapMethods.delete(this.moduleMounts, moduleID);
		MapMethods.delete(this.placementModes, moduleID);
	}

	/**
	 * Re-arm a moduleID for registration after a prior removal, for a deliberate new `api.add()`.
	 * @param {string} moduleID - Module identifier about to be (re-)registered.
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * `register()`'s guard against `_unregisteredModules` (see its own doc comment) is meant to
	 * reject a STALE, late-arriving registration from a removed module's own in-flight lazy
	 * materialization — not to permanently block that moduleID from ever registering again. Without
	 * this call, a deliberate `api.add()` reusing a moduleID that was previously removed had every
	 * one of its registrations silently dropped (`register()` returns `null` unconditionally),
	 * losing ownership tracking entirely for content that WAS actually assigned onto the live tree —
	 * confirmed via a remove-then-re-add-same-moduleID repro (#372 review, suppressed finding on
	 * ownership.mjs's merge-loss correction). Called at the very start of `addApiComponent()`, before
	 * any registration for this build, so a genuinely new add's own registrations are never rejected;
	 * a stale materialization from the module's PREVIOUS lifetime that fires after this point is a
	 * separate, pre-existing race this call does not change the risk profile of.
	 *
	 * @example
	 * ownership.clearUnregistered("plugins-core");
	 */
	clearUnregistered(moduleID) {
		SetMethods.delete(this._unregisteredModules, moduleID);
	}

	/**
	 * @param {string} apiPath - API path to modify.
	 * @param {string|null} [moduleID=null] - Module to remove (defaults to current owner).
	 * @returns {{ action: "delete"|"none"|"restore", removedModuleId: string|null,
	 * restoreModuleId: string|null, restoredOwner: ({moduleID: string, value: *, filePath: (string|null)}|null),
	 * wasCurrent: (boolean|undefined) }} Action taken for the path; `wasCurrent` says whether the
	 * removed entry was the path's current one. `restoredOwner` is the entry that was live at the path
	 * just before the removed entry's landing displaced it — the owner the restore takes its impl and
	 * its key order from (the live owner when nothing had landed before the removed entry); `null` when
	 * the path is deleted or nothing is live.
	 * @public
	 *
	 * @description
	 * Removes a module owner from a specific API path. If the current owner is removed and
	 * previous owners exist, the path is restored to the previous owner.
	 *
	 * @example
	 * const result = ownership.removePath("plugins.tools", "module-a");
	 */
	removePath(apiPath, moduleID = null) {
		const stack = MapMethods.get(this.pathToModule, apiPath);
		if (!stack) {
			return { action: "none", removedModuleId: null, restoreModuleId: null };
		}

		// Find and remove entry — an explicit moduleID targets it directly; the default (remove
		// "current") must resolve the same skip-merge-loss entry getCurrentOwner() would, not just
		// the literal last element (#372: a merge loser can sit anywhere in the stack) — the live one,
		// by placement now (#2139).
		const index = moduleID
			? ArrayMethods.findIndex(stack, (entry) => entry.moduleID === moduleID)
			: ArrayMethods.indexOf(stack, this.#liveEntry(stack));
		if (index === -1) {
			return { action: "none", removedModuleId: null, restoreModuleId: null };
		}
		// Whether the removed entry was the one live at the path: only then does a restore change the live value.
		const wasCurrent = stack[index] === this.#liveEntry(stack);
		const unpacked1 = listSplice(stack, index, 1),
			removed = unpacked1[0];
		const removedModuleId = removed.moduleID;
		// The removal is a load of the removed module's own registrations: what its getters ran, or what a caller was
		// told, holds no more (#1606).
		this.noteModuleLoad(removedModuleId);
		// What the removed module's replace had taken off the api at this path is eligible again.
		// Re-admission restores the prior state — the entry keeps the placement number it landed with —
		// so this is not a re-land and takes no fresh number (#2196).
		for (let i = 0; i < stack.length; i++) {
			if (stack[i].shadowedBy === removedModuleId) delete stack[i].shadowedBy;
		}
		if (removedModuleId && MapMethods.has(this.moduleToPath, removedModuleId)) {
			const pathSet = MapMethods.get(this.moduleToPath, removedModuleId);
			SetMethods.delete(pathSet, apiPath);
			if (SetMethods.size(pathSet) === 0) {
				MapMethods.delete(this.moduleToPath, removedModuleId);
			}
		}

		// If stack empty, delete path entirely
		if (stack.length === 0) {
			MapMethods.delete(this.pathToModule, apiPath);
			return { action: "delete", removedModuleId, restoreModuleId: null };
		}

		// Otherwise, restore to previous owner — skip a stale merge-loss entry so a module that
		// lost a collision earlier doesn't accidentally resurface as "current" just because
		// whichever module beat it is the one being removed now (#372).
		const previous = this.#liveEntry(stack);
		// Every remaining entry is off the api under a cross-module replace: nothing is live to restore to.
		if (!previous) return { action: "none", removedModuleId, restoreModuleId: null };
		// What comes back is live now, so it holds no loss: the next merge there loses to it.
		if (wasCurrent) previous.isMergeLoss = false;
		return {
			action: "restore",
			removedModuleId,
			restoreModuleId: previous.moduleID
		};
	}

	/**
	 * Drop every module's entries for the paths strictly below `apiPath` (#799).
	 * @param {string} apiPath - The path whose subtree left the api.
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * `remove(apiPath)` takes the whole live subtree off the api, whoever owns each node, while
	 * {@link OwnershipManager#removePath} drops only the entry at the path itself. Without this, the entries below
	 * stay recorded: a later add at the path stacks over them, and removing that add reverts its members to the
	 * removed module's values instead of removing them.
	 *
	 * @example
	 * ownership.removePath("extra", "base");
	 * ownership.removeSubtree("extra"); // "extra.ping" is no longer anyone's
	 */
	removeSubtree(apiPath) {
		const prefix = `${apiPath}.`;
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.pathToModule); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				path = ofEntry[0],
				stack = ofEntry[1];
			if (!StringMethods.startsWith(path, prefix)) continue;
			for (let ofIndex = 0, ofList = stack; ofIndex < ofList.length; ofIndex++) {
				const entry = ofList[ofIndex];
				const pathSet = MapMethods.get(this.moduleToPath, entry.moduleID);
				// register(), removePath() and unregister() update pathToModule and moduleToPath together, so a module listed
				// at a path has that path in its set; the check guards maps left out of step.
				/* v8 ignore if */
				if (!pathSet) continue;
				SetMethods.delete(pathSet, path);
				if (SetMethods.size(pathSet) === 0) MapMethods.delete(this.moduleToPath, entry.moduleID);
			}
			MapMethods.delete(this.pathToModule, path);
		}
	}

	/**
	 * Whether a module's record at `apiPath` holds a function or another value the node there does not stand on now
	 * (#2196): it is put back when what covers it is removed, so the node is not an emptied namespace.
	 * @param {string} apiPath - The node's path.
	 * @param {object|null} live - The raw node there.
	 * @returns {boolean} Whether such a record waits.
	 * @public
	 *
	 * @example
	 * ownership.holdsCovered("plugins.x", node);
	 */
	holdsCovered(apiPath, live) {
		return ArrayMethods.some(this.getPathHistory(apiPath), (entry) => {
			const node = resolveWrapper(entry.value);
			const content = node ? node.____slothletInternal.impl : entry.value;
			return node !== live && content !== null && content !== undefined && !isPlainContainer(entry.value);
		});
	}

	/**
	 * Drop every module's entries at `apiPath` and below: the namespace left the api because nothing was left in it.
	 * @param {string} apiPath - The pruned namespace's path.
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * A removal that empties a namespace prunes it from the api. The owner of a path is whoever's value is live there,
	 * and nothing is, so no module owns it any more. A module that later puts something there again (a reload or an
	 * add) creates the namespace anew and owns it.
	 *
	 * @example
	 * ownership.forgetPath("p"); // "p" is no longer anyone's
	 */
	forgetPath(apiPath) {
		this.removeSubtree(apiPath);
		const stack = MapMethods.get(this.pathToModule, apiPath);
		if (!stack) return;
		for (let ofIndex = 0, ofList = stack; ofIndex < ofList.length; ofIndex++) {
			const pathSet = MapMethods.get(this.moduleToPath, ofList[ofIndex].moduleID);
			// Kept in step with pathToModule, as in removeSubtree above.
			/* v8 ignore if */
			if (!pathSet) continue;
			SetMethods.delete(pathSet, apiPath);
			if (SetMethods.size(pathSet) === 0) MapMethods.delete(this.moduleToPath, ofList[ofIndex].moduleID);
		}
		MapMethods.delete(this.pathToModule, apiPath);
	}

	/**
	 * Get current owner of API path
	 * @param {string} apiPath - API path to check
	 * @returns {Object|null} Current owner entry or null
	 * @public
	 */
	getCurrentOwner(apiPath) {
		const stack = MapMethods.get(this.pathToModule, apiPath);
		if (!stack || stack.length === 0) return null;
		// No current entry when every entry is off the api under a cross-module replace (shadowSubtree()).
		// Live is the landing order: the content the tree was composed from last is whose answer is live
		// (#2139). Who comes back after a removal reads the start order instead — removePath's.
		return this.#liveEntry(stack) ?? null;
	}

	/**
	 * Get current value for API path
	 * @param {string} apiPath - API path to check
	 * @returns {*} Current value or undefined
	 * @public
	 */
	getCurrentValue(apiPath) {
		const owner = this.getCurrentOwner(apiPath);
		if (!owner) return undefined;

		const value = owner.value;

		// If value is a wrapper proxy, unwrap it to get the raw implementation.
		// Use resolveWrapper (checks the proxy registry directly) rather than
		// `"____impl" in value`, which goes through the hasTrap - and ____impl is now blocked there.
		const rawWrapper = resolveWrapper(value);
		if (rawWrapper) {
			return rawWrapper.____impl;
		}

		return value;
	}

	/**
	 * Get all paths owned by module
	 * @param {string} moduleID - Module to query
	 * @returns {Array<string>} Array of API paths
	 * @public
	 */
	getModulePaths(moduleID) {
		return setToArray(MapMethods.get(this.moduleToPath, moduleID));
	}

	/**
	 * Get ownership history for path
	 * @param {string} apiPath - API path to query
	 * @returns {Array<Object>} Ownership history stack
	 * @public
	 */
	getPathHistory(apiPath) {
		return MapMethods.get(this.pathToModule, apiPath) || [];
	}

	/**
	 * Check if module owns path
	 * @param {string} moduleID - Module to check
	 * @param {string} apiPath - API path to check
	 * @returns {boolean} True if module owns path
	 * @public
	 */
	ownsPath(moduleID, apiPath) {
		const owner = this.getCurrentOwner(apiPath);
		return owner && owner.moduleID === moduleID;
	}

	/**
	 * Diagnostic summary of ownership: how many api paths are registered, how many each module owns, and the paths
	 * more than one module holds (their owners, oldest first).
	 * @returns {{ count: number, modules: Array<{ module: string, count: number }>, conflicts: Array<{ path: string[], owners: string[] }> }}
	 *   The summary.
	 * @public
	 */
	getDiagnostics() {
		return {
			count: MapMethods.size(this.pathToModule),
			modules: mapList(mapEntriesToArray(this.moduleToPath), (entry2) => {
				const id = entry2[0],
					paths = entry2[1];
				return {
					module: id,
					count: SetMethods.size(paths)
				};
			}),
			conflicts: mapList(
				filterList(mapEntriesToArray(this.pathToModule), (entry3) => {
					const _ = entry3[0],
						stack = entry3[1];
					return stack.length > 1;
				}),
				(entry4) => {
					const path = entry4[0],
						stack = entry4[1];
					return {
						path: segmentsOf(path),
						owners: mapList(stack, (e) => e.moduleID)
					};
				}
			)
		};
	}

	/**
	 * Get ownership info for a specific API path
	 * @param {string} apiPath - API path to check
	 * @returns {Set<string>|null} Set of moduleIDs that own this path, or null if path not found
	 * @public
	 */
	getPathOwnership(apiPath) {
		const stack = MapMethods.get(this.pathToModule, apiPath);
		if (!stack || stack.length === 0) {
			return null;
		}
		return setFrom(mapList(stack, (entry) => entry.moduleID));
	}

	/**
	 * Recursively register API subtree with ownership
	 * @param {object} api - API object or subtree
	 * @param {string} moduleID - Module identifier (owner)
	 * @param {string} path - Current API path
	 * @param {object} [options] - Walk options.
	 * @param {string} [options.collisionMode="merge"] - The collision mode the subtree was placed on the
	 *   live api under. `"replace"`/`"merge-replace"` make `moduleID` the current owner of every path the
	 *   walk reaches (#524); any other value only confirms the paths without changing their order.
	 * @param {WeakSet} [options.visited] - Visited objects (prevents circular refs)
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * Registers entire API subtree structure with ownership manager.
	 * Used during load, reload, and api.add to establish ownership relationships.
	 *
	 * Under `"replace"`/`"merge-replace"` the subtree's content is what is live at each of its paths, so the
	 * walk also claims them: the module's entry is un-flagged as a merge loss and moved to the top of the
	 * path's stack. That overrides registrations made while the add was in progress that do not reflect the
	 * placement — in lazy mode the replaced module's wrappers are materialized during the collision and
	 * register after the incoming module's own construction-time entries.
	 *
	 * @example
	 * ownership.registerSubtree(api, "base_abc123", "");
	 *
	 * @example
	 * ownership.registerSubtree(apiToMerge, "shadow", "launcher.session", { collisionMode: "replace" });
	 */
	registerSubtree(api, moduleID, path, { collisionMode = "merge", visited = new WeakSet() } = {}) {
		if (!api || typeof api !== "object") return;

		// Prevent infinite recursion on circular references
		if (WeakSetMethods.has(visited, api)) {
			return;
		}
		WeakSetMethods.add(visited, api);

		const claims = collisionMode === "replace" || collisionMode === "merge-replace";

		// Register this level if path exists. A wrapper holding a primitive — a file at the top of its module exporting a
		// string or number, which an add at the api root hands over wrapped — records the primitive, as the walk below
		// records one a level down and as the module's load-time registration does, so a primitive never reads as
		// a namespace on the path's record.
		if (path) {
			const held = resolveWrapper(api)?.____slothletInternal?.impl;
			this.#confirm(
				moduleID,
				path,
				held !== null && held !== undefined && typeof held !== "object" && typeof held !== "function" ? held : api,
				claims,
				undefined,
				collisionMode
			);
		}

		// Recursively register children. Reads go through the proxy (its get trap produces the values
		// callers see) EXCEPT for a child that is an unmaterialized lazy wrapper: reading that one
		// through the trap returns the same stored proxy but also starts a fire-and-forget
		// `___materialize()`, which left a freshly added lazy mount mid-materialization when
		// `api.slothlet.api.add()` resolved and made what add() returned depend on timing (#462). Such a
		// child registers its own descendants when it materializes. An accessor is recorded by its
		// descriptor, never read — running it here would run user code at load, and the record must hold
		// the accessor the module's own build holds, not a value read out of it (#2196).
		const inner = resolveWrapper(api);
		const entries = inner
			? mapList(Objects.keys(api), (key) => {
					const own =
						Objects.getOwnPropertyDescriptor(inner, key) ?? Objects.getOwnPropertyDescriptor(inner.____slothletInternal?.impl ?? {}, key);
					if (own && !("value" in own)) return [key, undefined, own];
					return [key, readWithoutMaterializing(api, inner, key), undefined];
				})
			: Objects.entries(api);
		for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				key = ofEntry[0],
				value = ofEntry[1],
				descriptor = ofEntry[2];
			// Skip internal properties
			const skipProps = ["___materialize", "____impl", "____slothletInternal"];
			if (ArrayMethods.includes(skipProps, key)) {
				continue;
			}

			const childPath = path ? `${path}.${key}` : key;
			// Every member is the module's: an exported string or number is registered and claimed exactly like
			// an exported function (load-time registration already records primitives; this walk must agree).
			// An accessor is confirmed by its descriptor and recursed never — there is nothing under a getter
			// to walk, and reading one runs it (#2196).
			if (descriptor !== undefined) {
				this.#confirm(moduleID, childPath, undefined, claims, descriptor, collisionMode);
				continue;
			}
			if (value !== undefined) {
				this.#confirm(moduleID, childPath, value, claims, undefined, collisionMode);

				// Recurse for objects (not functions with properties), but not into a node that fronts a module's own
				// Proxy: its members are the Proxy's to answer, and they are read only when the program reads them, as in
				// plain JavaScript. Walking them ran the Proxy's traps at load in eager mode only — a lazy node is never
				// walked below — so what the module's own code saw differed by mode.
				if (value !== null && typeof value === "object" && !Arrays.isArray(value) && !frontsUserProxy(value)) {
					this.registerSubtree(value, moduleID, childPath, { collisionMode, visited });
				}
			}
		}
	}

	/**
	 * Re-record a rebuilt module's members from its fresh build (#2196): an entry the module already holds at
	 * the path is re-pointed at what the build holds now — the accessor's own pairs, or the value — and the
	 * entry's decision state (its source, its loss, what shadows it, its placement) is left as the record
	 * decided it. A member the build holds where the module has no entry yet is registered as the build's own,
	 * as the module's construction registered its first build's members. Nothing is claimed and nothing is
	 * re-landed: a reload re-runs the mount's placement, and the settle at its close re-decides the entries.
	 * @param {object|Function} api - The fresh build (same shape registerSubtree() would have walked).
	 * @param {string} moduleID - The rebuilt module.
	 * @param {string} path - The api path the build mounts at (`""` for the root).
	 * @param {{collisionMode?: string}} [options] - The module's own collision mode, for a member new to the record.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.retouchSubtree(freshMounted, "b", "h", { collisionMode: "replace" });
	 */
	retouchSubtree(api, moduleID, path, { collisionMode = "merge", visited = new WeakSet(), live } = {}) {
		if (!api || typeof api !== "object") return;
		if (WeakSetMethods.has(visited, api)) return;
		WeakSetMethods.add(visited, api);
		// The same traversal registerSubtree() walks: an accessor by its descriptor, never read; a lazy child
		// unmaterialized; a node fronting a module's own Proxy left to answer as the Proxy does.
		const inner = resolveWrapper(api);
		const entries = inner
			? mapList(Objects.keys(api), (key) => {
					const own =
						Objects.getOwnPropertyDescriptor(inner, key) ?? Objects.getOwnPropertyDescriptor(inner.____slothletInternal?.impl ?? {}, key);
					if (own && !("value" in own)) return [key, undefined, own];
					return [key, readWithoutMaterializing(api, inner, key), undefined];
				})
			: Objects.entries(api);
		// A node entry names the node that stands: the live tree owns a node's content — the restore lays the
		// build's content on the live wrapper and drops the build's own carrier (a lazy shell's loader travels to
		// the live node, the shell itself is invalidated, #588) — so a member the build holds as a node is
		// recorded at the live counterpart the restore left standing. A member the build holds as a value is the
		// contribution itself: an apply that sets other modules' children aside leaves the old value in the live
		// parent's impl, so naming the live view there would keep the code the reload is replacing.
		const liveInner = live === undefined || live === null ? undefined : (resolveWrapper(live) ?? live);
		for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				key = ofEntry[0],
				value = ofEntry[1],
				descriptor = ofEntry[2];
			if (ArrayMethods.includes(["___materialize", "____impl", "____slothletInternal"], key)) continue;
			const childPath = path ? `${path}.${key}` : key;
			if (descriptor !== undefined) {
				this.retouchMember(moduleID, childPath, undefined, descriptor, collisionMode);
				continue;
			}
			if (value !== undefined) {
				const liveValue =
					liveInner === undefined || resolveWrapper(value) === null ? undefined : readWithoutMaterializing(live, liveInner, key);
				const recorded = liveValue !== undefined ? liveValue : value;
				this.retouchMember(moduleID, childPath, recorded, undefined, collisionMode, liveValue !== undefined);
				if (recorded !== null && typeof recorded === "object" && !Arrays.isArray(recorded) && !frontsUserProxy(recorded)) {
					this.retouchSubtree(value, moduleID, childPath, { collisionMode, visited, live: recorded });
				}
			}
		}
	}

	/**
	 * One member of {@link OwnershipManager#retouchSubtree}: the module's entry at the path is re-pointed at
	 * what the fresh build holds (its decision state untouched); with no entry, the member is registered as the
	 * build's own, the way the module's construction registered its first build's members.
	 * @param {string} moduleID - The rebuilt module.
	 * @param {string} apiPath - The member's api path.
	 * @param {*} value - The member the build holds (undefined for an accessor).
	 * @param {PropertyDescriptor} [descriptor] - The accessor descriptor, when the member is one.
	 * @param {string} collisionMode - The module's own collision mode, for a member new to the record.
	 * @returns {void}
	 * @private
	 */
	retouchMember(moduleID, apiPath, value, descriptor = undefined, collisionMode = "merge", standing = false) {
		const stack = MapMethods.get(this.pathToModule, apiPath);
		const entry = stack === undefined ? undefined : ArrayMethods.find(stack, (held) => held.moduleID === moduleID);
		if (entry !== undefined) {
			// A node the entry records stays the entry's: the rebuild set the live wrapper's impl to the fresh
			// content, so the entry keeps naming the wrapper references held before answer through (#2196). The
			// fresh build's own wrapper is the carrier of that content, never the record's answer. When the caller
			// resolved the live counterpart, that IS the wrapper that stands — the rebuild's own construction
			// events fire impl:created for the carrier first and would otherwise have left the entry naming the
			// dropped carrier (#2196) — so the entry follows the standing.
			if (!standing && entry.kind === "node" && descriptor === undefined && resolveWrapper(value) !== null) return;
			this.#recordValue(entry, value, descriptor);
			return;
		}
		this.register({
			moduleID,
			apiPath,
			value: descriptor !== undefined && !("value" in descriptor) ? undefined : value,
			descriptor,
			source: "initial",
			collisionMode
		});
	}

	/**
	 * Re-land an entry whose content is live at its path again: a claim of
	 * {@link OwnershipManager#registerSubtree}, or an authoritative replace/merge-replace
	 * re-registration. The live owner answers by placement number (#2139), so re-landed content takes a
	 * fresh number — its original landing's would keep answering for an entry whose content was live
	 * before everything registered after it (a merge loser's leaf, a container registered after it,
	 * a module whose replace another module's later landing sat over) (#2196). An entry still to place
	 * (a build's, no number yet) keeps that: the mount's settle gives it its number.
	 * @param {Object} entry - The ownership entry re-landed.
	 * @returns {void}
	 * @private
	 */
	#relandEntry(entry) {
		// A claim or re-registration while the entry's module has a placement of its own open is settled
		// on the mount's number by endMountPlacement: bumping here would leak a too-high number into the
		// decisions the open window takes and be erased by the settle anyway (#2196).
		if (MapMethods.has(this.#activePlacements, entry.moduleID)) return;
		// The same leak when another module's window is open: the re-landed entry is a bystander being
		// re-touched while that module lands, not content the window displaced — its re-registration
		// must not take a counter number above the window's, or the incoming module's own (lower)
		// number loses to a re-touch that made nothing live (a co-owned leaf re-registered by its
		// owner's materialization during a merge-replace add) (#2196).
		if (this.#activePlacements.size > 0) return;
		if (entry.placed !== undefined) {
			entry.placed = this.#nextPlacementRank++;
			// The content stays what a mount placed: the classification survives the re-land (#2196).
			entry.relanded = true;
		}
	}

	/**
	 * One {@link OwnershipManager#registerSubtree} registration, optionally claiming the path (#524).
	 * @param {string} moduleID - Module identifier (owner).
	 * @param {string} apiPath - API path to register.
	 * @param {*} value - The value at the path.
	 * @param {boolean} claim - Whether `moduleID`'s content is what is live at the path, so its entry must
	 *   become the path's current owner.
	 * @returns {void}
	 * @private
	 */
	#confirm(moduleID, apiPath, value, claim, descriptor = undefined, collisionMode = "merge") {
		const entry = this.register({
			moduleID,
			apiPath,
			value,
			descriptor,
			source: REGISTRATION_SOURCE_CONFIRM,
			// The add's own mode, not a fixed merge: the walk registers inside the add, and the record's
			// loss decision reads the mode that actually chose the placement (#2196).
			collisionMode,
			filePath: null,
			claimPlacement: claim === true
		});
		if (!claim || !entry) return;
		entry.isMergeLoss = false;
		// Claimed: the module's content is live at the path again.
		delete entry.shadowedBy;
		// The claim re-lands the content. The live owner answers by placement number, not stack order
		// (#2139), so an entry the claim re-lands also takes a fresh number: an entry whose content was
		// live before everything registered after it (a merge loser's leaf, a container registered after
		// it) would otherwise keep answering over the claimed one — the stack move below moves it for the
		// readers that scan the raw stack, and does nothing for the placement readers (#2196).
		this.#relandEntry(entry);
		const stack = MapMethods.get(this.pathToModule, apiPath);
		const index = ArrayMethods.indexOf(stack, entry);
		if (index !== stack.length - 1) {
			listSplice(stack, index, 1);
			listPush(stack, entry);
		}
	}

	/**
	 * Snapshot the entries moduleID currently owns, keyed by apiPath, for later restoration
	 * @param {string} moduleID - Module identifier to snapshot.
	 * @returns {Map<string, {value: *, filePath: (string|null), exportPath: (string[]|null), memberExportPaths: (Object|null), source: string, isMergeLoss: boolean}>}
	 *   One entry per apiPath the module currently owns, capturing exactly the fields a duplicate
	 *   registration can overwrite.
	 * @public
	 *
	 * @description
	 * Call this BEFORE a candidate build's construction (buildAPI) runs, so a later revert can tell
	 * a path moduleID genuinely already owned (whose entry must be restored, not deleted) from one
	 * the candidate build's own speculative registration fabricated (which must be deleted outright).
	 *
	 * @example
	 * const snapshot = ownership.snapshotModuleEntries("same-mod");
	 */
	snapshotModuleEntries(moduleID) {
		const snapshot = new Map();
		for (const path of setValues(MapMethods.get(this.moduleToPath, moduleID))) {
			const entry =
				MapMethods.get(this.pathToModule, path) == null
					? /* v8 ignore next */ undefined
					: ArrayMethods.find(MapMethods.get(this.pathToModule, path), (candidate) => candidate.moduleID === moduleID);
			// `entry` is always found here: a path present in moduleToPath[moduleID] always has a matching
			// pathToModule entry, because register(), removePath() and unregister() update both maps in
			// lockstep. The `!entry` arm is a defensive floor against a map desync no public path produces
			// (reproducing it would require hand-corrupting the internal maps — a tautology, not a test).
			/* v8 ignore if */
			if (!entry) continue;
			MapMethods.set(snapshot, path, {
				value: entry.value,
				// The record's own fields ride the snapshot whole (#2196): an accessor entry restores as the
				// accessor it is, with the descriptor the module's build holds.
				kind: entry.kind,
				descriptor: entry.descriptor,
				created: entry.created === true,
				filePath: entry.filePath,
				exportPath: entry.exportPath ?? null,
				memberExportPaths: entry.memberExportPaths ?? null,
				source: entry.source,
				isMergeLoss: entry.isMergeLoss,
				rank: entry.rank,
				placed: entry.placed,
				collisionMode: entry.collisionMode
			});
		}
		return snapshot;
	}

	/**
	 * Restore a single entry's value/filePath/source/isMergeLoss, undoing a later registration's
	 * overwrite without changing its position in the ownership stack
	 * @param {string} moduleID - Module identifier.
	 * @param {string} apiPath - API path whose entry to restore.
	 * @param {{value: *, filePath: (string|null), exportPath?: (string[]|null), memberExportPaths?: (Object|null), source: string, isMergeLoss: boolean}} snapshot -
	 *   Prior field values, from {@link OwnershipManager#snapshotModuleEntries}.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * ownership.restoreEntry("same-mod", "thing", snapshot.get("thing"));
	 */
	restoreEntry(moduleID, apiPath, snapshot) {
		const entry =
			MapMethods.get(this.pathToModule, apiPath) == null
				? undefined
				: ArrayMethods.find(MapMethods.get(this.pathToModule, apiPath), (candidate) => candidate.moduleID === moduleID);
		if (!entry) return;
		entry.value = snapshot.value;
		// The record's own fields ride the snapshot whole (#2196): an accessor entry comes back as the
		// accessor it is, with the descriptor the module's build holds.
		entry.kind = snapshot.kind;
		entry.descriptor = snapshot.descriptor;
		if (snapshot.created === true) entry.created = true;
		// The restored value is what is live at the path again, so the Proxy mark follows it (#1627): a candidate's
		// overwrite could have set or cleared it, and the restore puts both back together. Unlike register()'s
		// duplicate branch there is no value-less touch to respect — the restore overwrites the value outright, and
		// an entry whose value is nothing never legitimately carries the mark.
		entry.frontsUserProxy =
			snapshot.value !== undefined && snapshot.value !== null && typeof snapshot.value === "object" && frontsUserProxy(snapshot.value);
		entry.filePath = snapshot.filePath;
		entry.exportPath = snapshot.exportPath ?? null;
		entry.memberExportPaths = snapshot.memberExportPaths ?? null;
		entry.source = snapshot.source;
		entry.isMergeLoss = snapshot.isMergeLoss;
		// The put-back entry keeps its own rank and its own collision mode: the snapshot carries both, and
		// the restore writes both back with the fields they belong to (#2139).
		entry.rank = snapshot.rank;
		// The placement number rides the snapshot beside the rank: the restore puts back when the entry's
		// content landed, which merge loss and who is live read (#2139).
		entry.placed = snapshot.placed;
		entry.collisionMode = snapshot.collisionMode;
	}

	/**
	 * Snapshot exactly one (apiPath, moduleID) pair's current entry — the single-path analog of
	 * {@link OwnershipManager#snapshotModuleEntries}, for an internal candidate's own revert.
	 * @param {string} apiPath - Full api path the candidate is about to (re-)contribute to.
	 * @param {string} moduleID - Module identifier making the contribution.
	 * @returns {{value: *, filePath: (string|null), exportPath: (string[]|null), memberExportPaths: (Object|null), source: string, isMergeLoss: boolean}|undefined}
	 *   The prior entry's snapshot, or `undefined` if none exists yet.
	 * @public
	 *
	 * @description
	 * `ModesProcessor`'s internal collision branches each construct a `UnifiedWrapper` (firing
	 * `impl:created` unconditionally) BEFORE `assignToApiPath()`'s real, per-call-aware collision
	 * decision is known. The generic `impl:created` subscriber (`src/slothlet.mjs`) reacts to that
	 * same construction and registers ownership using the INSTANCE's configured default mode,
	 * clamped to `"replace"`/`"merge-replace"` only (never `"skip"`/`"warn"`/`"error"`, exactly like
	 * `ModesProcessor#resolveOwnershipCollisionMode` clamps its own authoritative registration) —
	 * so that call always succeeds, regardless of what the real per-call mode later turns out to
	 * be. A `skip`/`warn`-rejected (or thrown) internal candidate therefore leaves a real,
	 * unrevertable ownership entry behind unless the caller snapshots-before/restores-or-drops-after
	 * around its own construction+assignment attempt (#372/#373 review, suppressed finding).
	 *
	 * @example
	 * const priorEntry = ownership.snapshotPathEntry("thing.initialize", moduleID);
	 * // ...wrapper construction + assignToApiPath() run...
	 * if (!assigned) {
	 *   if (priorEntry) ownership.restoreEntry(moduleID, "thing.initialize", priorEntry);
	 *   else ownership.removePath("thing.initialize", moduleID);
	 * }
	 */
	snapshotPathEntry(apiPath, moduleID) {
		const entry =
			MapMethods.get(this.pathToModule, apiPath) == null
				? undefined
				: ArrayMethods.find(MapMethods.get(this.pathToModule, apiPath), (candidate) => candidate.moduleID === moduleID);
		if (!entry) return undefined;
		return {
			value: entry.value,
			filePath: entry.filePath,
			exportPath: entry.exportPath ?? null,
			memberExportPaths: entry.memberExportPaths ?? null,
			source: entry.source,
			isMergeLoss: entry.isMergeLoss,
			rank: entry.rank,
			placed: entry.placed,
			collisionMode: entry.collisionMode
		};
	}

	/**
	 * Revert a speculative API subtree's ownership registrations
	 * @param {object} api - API object or subtree (same shape registerSubtree() would have walked)
	 * @param {string} moduleID - Module identifier whose speculative registrations to revert
	 * @param {string} path - Current API path
	 * @param {Map<string, {value: *, filePath: (string|null), source: string}>} priorEntries -
	 *   Snapshot from {@link OwnershipManager#snapshotModuleEntries}, taken before the candidate
	 *   build ran, of what moduleID already legitimately owned.
	 * @param {WeakSet} [visited] - Visited objects (prevents circular refs)
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * Mirrors registerSubtree()'s traversal. A candidate build's wrapper construction fires
	 * impl:created before the caller's own collision decision runs (buildAPI's apiPathPrefix
	 * already targets the final mount path), so the framework's generic impl:created subscriber
	 * (slothlet.mjs) auto-registers ownership for it — clamped to "merge" so it never throws —
	 * even when that build is a hot-reload api.add() candidate still pending its own
	 * setValueAtPath check. When that check then rejects the assignment under skip/warn, the live
	 * api tree is untouched but the speculative registration is not (#366 review). At each level:
	 * if `priorEntries` has this exact path, moduleID already owned it before this build — restore
	 * its value/filePath/source (register()'s duplicate-entry path overwrote them unconditionally,
	 * even for what turned out to be a rejected candidate), rather than deleting a genuine,
	 * pre-existing registration. Otherwise the path is purely speculative — remove it outright.
	 *
	 * @example
	 * const priorEntries = ownership.snapshotModuleEntries("same-mod");
	 * // ...buildAPI runs, candidate is rejected...
	 * ownership.revertSpeculativeSubtree(apiToMerge, "same-mod", "thing", priorEntries);
	 */
	revertSpeculativeSubtree(api, moduleID, path, priorEntries, visited = new WeakSet()) {
		// A callable leaf (a function-typed wrapper proxy) is a common top-level shape here — unlike
		// registerSubtree()'s callers, which only ever pass its own already-`typeof === "object"`
		// children recursively, addApiComponent's cleanup call passes `apiToMerge` directly, which is
		// frequently a Rule-13-hoisted callable. Excluding functions here would silently no-op the
		// exact case this method exists for.
		if (!api || (typeof api !== "object" && typeof api !== "function")) return;

		// Prevent infinite recursion on circular references
		if (WeakSetMethods.has(visited, api)) {
			return;
		}
		WeakSetMethods.add(visited, api);

		const revert = (revertPath) => {
			const prior = MapMethods.get(priorEntries, revertPath);
			if (prior) {
				this.restoreEntry(moduleID, revertPath, prior);
			} else {
				this.removePath(revertPath, moduleID);
			}
		};

		// Revert this level if path exists
		if (path) {
			revert(path);
		}

		// Recursively revert children
		// Members by descriptor, not entries: reading a member to see what it holds runs its getter, and
		// a getter run during the build is refused with permissions on — nobody the rules can name is
		// reading it, so its own member read fails closed (`layouts/dup-getter`'s pair of accessors,
		// refused when the rejected candidate's own revert walked them). registerSubtree()'s walk already
		// passes a getter by for the same reason, so an accessor — which holds no stored member of its own
		// for the walk to revert — is passed by here too.
		for (let ofIndex = 0, ofList = Objects.keys(api); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			// Skip internal properties
			const skipProps = ["___materialize", "____impl", "____slothletInternal"];
			if (ArrayMethods.includes(skipProps, key)) {
				continue;
			}
			// Object.entries() listed the node's own enumerable members only; the descriptor walk keeps to
			// the same set.
			const descriptor = Objects.getOwnPropertyDescriptor(api, key);
			if (!descriptor?.enumerable) continue;
			const value = descriptor.value;

			const childPath = path ? `${path}.${key}` : key;
			// Primitive members included, as registerSubtree() registers them.
			if (value !== undefined) {
				revert(childPath);

				// Recurse for objects (not functions with properties), but not into a node that fronts a module's own
				// Proxy, exactly as registerSubtree() does not: walking it ran the Proxy's traps on a rejected
				// candidate (#1627). Nothing was registered under the Proxy, so there is nothing under it to revert.
				if (value !== null && typeof value === "object" && !Arrays.isArray(value) && !frontsUserProxy(value)) {
					this.revertSpeculativeSubtree(value, moduleID, childPath, priorEntries, visited);
				}
			}
		}
	}

	/**
	 * Revert every speculative registration currently on record for a module, driven by the
	 * module's own current ownership state rather than a candidate api-tree reference
	 * @param {string} moduleID - Module identifier whose speculative state to revert.
	 * @param {Map<string, {value: *, filePath: (string|null), source: string, isMergeLoss: boolean}>} priorEntries -
	 *   Snapshot from {@link OwnershipManager#snapshotModuleEntries}, taken before the candidate
	 *   build ran.
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * {@link OwnershipManager#revertSpeculativeSubtree} needs a concrete api-tree value to walk —
	 * fine when the caller has one (a rejected `skip`/`warn` candidate whose `apiToMerge` was still
	 * built successfully). It has nothing to walk when `buildAPI()` or `setValueAtPath()` itself
	 * THROWS (a genuine `collisionMode: "error"` collision, or any other failure) partway through —
	 * the candidate's speculative registrations still exist (whatever fired `impl:created` before
	 * the throw), but there may be no valid `newApi`/`apiToMerge` reference left to walk. This reads
	 * `moduleToPath.get(moduleID)` directly instead: whatever paths this moduleID currently owns,
	 * restore the ones already present in `priorEntries` and delete the rest — the same outcome as
	 * `revertSpeculativeSubtree`, without needing the tree shape at all (#372 review).
	 *
	 * @example
	 * const priorEntries = ownership.snapshotModuleEntries("same-mod");
	 * try {
	 *   // ...buildAPI/setValueAtPath run and throw...
	 * } catch (err) {
	 *   ownership.revertSpeculativeState("same-mod", priorEntries);
	 *   throw err;
	 * }
	 */
	revertSpeculativeState(moduleID, priorEntries) {
		for (let ofIndex = 0, ofList = setToArray(MapMethods.get(this.moduleToPath, moduleID)); ofIndex < ofList.length; ofIndex++) {
			const path = ofList[ofIndex];
			const prior = MapMethods.get(priorEntries, path);
			if (prior) {
				this.restoreEntry(moduleID, path, prior);
			} else {
				this.removePath(path, moduleID);
			}
		}
	}

	/**
	 * Snapshot the ownership stacks at and under an api path, before a reload rebuilds a module there.
	 * @param {string} apiPath - The reloaded module's endpoint ("" or "." for the root).
	 * @returns {Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} Each path's stack, in order,
	 *   with every entry's merge-loss flag as it was.
	 * @public
	 *
	 * @description
	 * Rebuilding a module constructs its wrappers afresh, and each construction registers the module
	 * again under the instance's collision mode — which, under `replace`/`merge-replace`, moves it back
	 * on top of paths another module had since overridden. The reload itself keeps those paths'
	 * live values (#525), so {@link OwnershipManager#restoreStacks} puts their stacks back in order.
	 */
	snapshotStacks(apiPath) {
		const prefix = apiPath === "." ? "" : apiPath;
		const snapshot = new Map();
		for (const ofEntry of mapEntries(this.pathToModule)) {
			const path = ofEntry[0],
				stack = ofEntry[1];
			if (this.#underEndpoint(path, prefix)) {
				MapMethods.set(
					snapshot,
					path,
					mapList(stack, (entry) => ({
						entry,
						isMergeLoss: entry.isMergeLoss,
						placed: entry.placed,
						relanded: entry.relanded === true
					}))
				);
			}
		}
		return snapshot;
	}

	/**
	 * Which modules' members stand beneath what stands at an api path (#1528), and so stay when that is taken off: the
	 * ones under another module's, at the path and below it, and those of a folder above it that a cross-module `replace`
	 * took off whole.
	 * @param {string} apiPath - The path.
	 * @returns {Array<{path: string, moduleID: string, whole: boolean}>} Each member's path and module, and whether
	 *   everything below that path stands beneath as well.
	 * @public
	 *
	 * @description
	 * Beneath stand an entry a `replace` took off the api, one that lost a merge, and a leaf value under another module's
	 * leaf value. Two namespaces at one path are both live. What a `replace` took off, it took with everything below, also
	 * members that have not loaded and have no entry; the others say nothing of what is below them.
	 *
	 * @example
	 * ownership.standingBeneath("m.sub"); // [{ path: "m.sub", moduleID: "mid", whole: true }]
	 */
	standingBeneath(apiPath) {
		const beneath = [];
		for (const ofEntry of mapEntries(this.pathToModule)) {
			const path = ofEntry[0],
				stack = ofEntry[1];
			const above = StringMethods.startsWith(apiPath, `${path}.`);
			if (!above && path !== apiPath && !StringMethods.startsWith(path, `${apiPath}.`)) continue;
			const current = above || stack.length === 1 ? undefined : this.#currentEntry(stack);
			for (let index = 0; index < stack.length; index++) {
				const entry = stack[index];
				const whole = entry.shadowedBy !== undefined;
				const under = !above && entry !== current && (entry.isMergeLoss || (isLeafValue(entry.value) && isLeafValue(current?.value)));
				if (whole || under) listPush(beneath, { path, moduleID: entry.moduleID, whole });
			}
		}
		return beneath;
	}

	/**
	 * The module that owned a path in a {@link OwnershipManager#snapshotStacks} snapshot — the one live
	 * there, by placement (#2139), as getCurrentOwner answers now.
	 * @param {Array<{entry: Object, isMergeLoss: boolean}>|undefined} prior - One path's snapshotted stack.
	 * @returns {string|undefined} The owning moduleID, or undefined when the path had no stack.
	 * @public
	 */
	snapshotOwner(prior) {
		if (!prior || prior.length === 0) return undefined;
		// The scan is #liveEntry's — the same question ("who is live at the path") gets one answer:
		// the view puts each pair's snapshot-time loss flag and placement number on a copy of its
		// entry, since the entry's own fields may no longer carry them (a rebuild between the snapshot
		// and this read re-decided the flag, and a rebuild's claim re-landed the entry on a fresh
		// number), and #liveEntry decides on what it reads (#2196).
		const live = this.#liveEntry(mapList(prior, (ofPair) => ({ ...ofPair.entry, isMergeLoss: ofPair.isMergeLoss, placed: ofPair.placed })));
		return live?.moduleID;
	}

	/**
	 * Put back the ownership order a reload's rebuild disturbed, on every path the reloaded modules did
	 * not own before the reload (#525).
	 * @param {Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} snapshot - From
	 *   {@link OwnershipManager#snapshotStacks}, taken before the rebuild.
	 * @param {Set<string>} moduleIDs - The modules rebuilt in this reload cycle.
	 * @returns {void}
	 * @public
	 *
	 * @description
	 * On a path another module owned, that module stays the owner: the entries that were on the stack
	 * return to their prior order and merge-loss flags (keeping any value a rebuild refreshed, so a later
	 * remove of the owner reverts to the reloaded module's current code), and an entry the rebuild added
	 * goes beneath them in the raw stack the restore writes (#2196). Paths the reloaded modules owned are
	 * left as the rebuild registered them.
	 */
	restoreStacks(snapshot, moduleIDs) {
		for (const ofEntry of mapEntries(snapshot)) {
			const path = ofEntry[0],
				prior = ofEntry[1];
			if (SetMethods.has(moduleIDs, this.snapshotOwner(prior))) continue;
			const stack = MapMethods.get(this.pathToModule, path);
			if (!stack) continue;
			const kept = filterList(prior, ({ entry }) => ArrayMethods.includes(stack, entry));
			const keptEntries = setFrom(mapList(kept, ({ entry }) => entry));
			const added = filterList(stack, (entry) => !SetMethods.has(keptEntries, entry));
			for (let ofIndex = 0, ofList = kept; ofIndex < ofList.length; ofIndex++) {
				const { entry, isMergeLoss, placed, relanded } = ofList[ofIndex];
				entry.isMergeLoss = isMergeLoss;
				// The placement number moves only for a re-land the window itself made: the claim's bump
				// is stripped back to the snapshot's number, or off when the snapshot held none. A number
				// the window did not re-land onto — one a concurrent mount's settle assigned after the
				// snapshot — is the entry's own landing, and stripping it would leave the entry ranking
				// below everything with nothing left to renumber it (#2196).
				if (entry.relanded && !relanded) {
					if (placed === undefined) delete entry.placed;
					else entry.placed = placed;
				}
				if (relanded) entry.relanded = true;
				else delete entry.relanded;
			}
			// Whether an entry the rebuild added takes the place of what stands at the path or goes beneath
			// it is not this restore's question: the landing decided it, by the same function a fresh add
			// answers it with (#losesMerge — a taking mode takes the place; a merge takes it where a callable
			// takes the slot over a kept namespace, O09). A loss-flagged entry is skipped by the live scan
			// whatever number it carries, and a claim keeps the fresh number its re-land took (#2196).
			Reflect.apply(
				ArrayMethods.splice,
				undefined,
				concatLists(
					[stack],
					concatLists(
						[0, stack.length],
						added,
						mapList(kept, ({ entry }) => entry)
					)
				)
			);
		}
	}

	/**
	 * Clear all ownership data
	 * @public
	 */
	clear() {
		MapMethods.clear(this.moduleToPath);
		MapMethods.clear(this.pathToModule);
		SetMethods.clear(this._unregisteredModules);
		MapMethods.clear(this.moduleEndpoints);
		MapMethods.clear(this.moduleMounts);
		MapMethods.clear(this.placementModes);
		MapMethods.clear(this.exportIndex);
	}

	/**
	 * Export ownership state for preservation during reload
	 * @returns {Object} Serializable ownership state
	 * @public
	 */
	exportState() {
		return {
			moduleToPath: mapList(mapEntriesToArray(this.moduleToPath), (entry5) => {
				const id = entry5[0],
					paths = entry5[1];
				return [id, setToArray(paths)];
			}),
			pathToModule: mapEntriesToArray(this.pathToModule)
		};
	}

	/**
	 * Import ownership state from exported data
	 * @param {Object} state - Previously exported state
	 * @public
	 */
	importState(state) {
		// Clear current state
		this.clear();

		// Restore moduleToPath
		// `state` is what exportState() made: arrays of [key, value] entries.
		for (let i = 0; i < state.moduleToPath.length; i++) {
			MapMethods.set(this.moduleToPath, state.moduleToPath[i][0], setFrom(state.moduleToPath[i][1]));
		}

		// Restore pathToModule
		for (let i = 0; i < state.pathToModule.length; i++) {
			MapMethods.set(this.pathToModule, state.pathToModule[i][0], state.pathToModule[i][1]);
		}
	}
}
