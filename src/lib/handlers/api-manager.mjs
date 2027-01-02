/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/api-manager.mjs
 *	@Date: 2026-01-24T07:14:02-08:00 (1769267642)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T21:35:51-08:00 (1798868151)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Hot reload handlers for adding, removing, and reloading API components at
 * runtime using class-based architecture.
 * @module @cldmv/slothlet/handlers/api-manager
 * @internal
 * @package
 *
 * @description
 * Provides runtime handlers that extend a loaded API with new modules, remove modules by path
 * or moduleID, and reapply additions to support hot reload workflows. This module manages
 * per-instance state as class properties and applies updates without requiring a full instance rebuild.
 *
 * @example
 * // Internal: `#handlers/*` resolves only from slothlet's own modules. `@cldmv/slothlet/handlers/*`
 * // is not in the package `exports`, so consumers cannot import it.
 * import { ApiManager } from "#handlers/api-manager";
 * const manager = new ApiManager(instance);
 * await manager.addApiComponent({
 * 	apiPath: "plugins",
 * 	folderPath: "./plugins",
 * 	options: { moduleID: "plugins-core", metadata: { version: "1.0.0" } }
 * });
 */
import { segmentsOf, UNSAFE_PATH_SEGMENTS } from "#helpers/segments";
import { translate } from "#i18n";
import { handedNow, holdsHanded, holdImpl, inlineAddHoldsExports } from "#helpers/structure-close";
import { copyForComposition, holdMember } from "#helpers/composition";
import { ComponentBase } from "#factories/component-base";
import {
	readApiMember,
	holdsApiMembers,
	loadApiMember,
	isWrapperAnsweredName,
	isLazyStandIn,
	isFrameworkReservedKey,
	internals as unifiedWrapperInternals
} from "#handlers/unified-wrapper";
import { isFrameworkInternal, isFrameworkRoutineMarker, internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import { dataMemberOf, isFrameworkName, memberKeys } from "#helpers/reserved-keys";
import { builtinCopy, CURRENT, isLanguagePrototype, versionAt } from "#helpers/run-snapshot";
import { MODULE_ID_SEPARATOR, MODULE_MANIFEST } from "#handlers/metadata";

// Node-only static imports resolved via top-level await so `node:*` never
// enters the static-import graph in browser bundles. fsp (fs/promises) is resolved in the platform
// module (#123) and is null in a browser, where add/reload/remove mount from the manifest tree and never
// touch the filesystem. A file's folder, name and extension come from `fileParts`, which answers in both
// hosts: a browser adds and reloads single files too (#805).
import { fsp, fileParts, util } from "#helpers/platform";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	Dates,
	filterList,
	FunctionMethods,
	listPush,
	listSplice,
	Map,
	mapEntries,
	mapEntriesToArray,
	mapFrom,
	mapKeys,
	mapKeysToArray,
	mapList,
	MapMethods,
	mapValues,
	mapValuesToArray,
	Math,
	NumberMethods,
	objectFromEntries,
	Objects,
	promiseAll,
	Reflect,
	regExpMatch,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
	splitText,
	String,
	StringMethods,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	TypeError,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { GENERATION_EPOCH, GENERATION_REPLACED, IN_BUILD } from "#helpers/flow-stores";
import { CREATED_SOURCE, beneathMarkOf } from "./ownership.mjs";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const unifiedWrapperOwn = unifiedWrapperInternals("lib/handlers/api-manager");

/**
 * Whether a scan level can hold a name its scan does not list (#2379): a level whose members are unknown, one a
 * file's exports join (`joined`, or `self` on a raw entry record — the same question before the fold), or one whose
 * only file composes the folder (`sole` — the file's other exports are the folder's members, and the scan lists no
 * such name until the load). The write gate's entry walk and the permission manager's reach walk ask it of the same
 * levels, so one place answers.
 * @param {object|null} level - The scan level, or a raw entry record.
 * @returns {boolean} Whether it can.
 * @package
 */
export function scanLevelHoldsUnlisted(level) {
	if (level == null || level.unknown === true) return true;
	return level.joined === true || level.self === true || level.sole != null;
}

/**
 * The form two names are compared in when one may stand for the other (#2379): lower-case, with a `-` and a `_`
 * left out — the ways a file's name and the member it brings can differ (API-RULES Rule 9), `auto-ip.mjs` bringing
 * `autoIP` while the scan lists `autoIp`. A member's own name is exact; this comparison is for a name the scan only
 * lists, whose member may carry another spelling of it, and it only ever answers in doubt.
 * @param {string} text - The name to fold.
 * @returns {string} The folded name.
 * @package
 */
export function foldNameText(text) {
	return StringMethods.replaceAll(StringMethods.replaceAll(StringMethods.toLowerCase(text), "-", ""), "_", "");
}

// The accessors a custom-property carry took by descriptor instead of by value (#2138): keyed by
// the carry object the collect returned, read back by the restore that puts them on the node.
const COLLECTED_ACCESSORS = new WeakMap();
const {
	resolveWrapper,
	isCompositionLayer,
	isCarryLayer,
	isPlainHostObject,
	nodeBehind,
	settleStandInChanges,
	queuedTakes,
	nodeAtPath,
	frameworkWrite,
	noteRuntimeChange,
	noteRootRuntimeDelete,
	selfModuleCeilings,
	selfModuleReader,
	unwrapSelfView,
	unwrapStoredView,
	dataReadOptions,
	isTerminalData,
	releaseModuleMakers,
	releaseReplacedSubtree,
	subtreeChildUnder,
	dropLeafFileRefsSubtree,
	pruneDeadLeafRefs,
	pruneDeadFunctionNodes,
	nodeVersion,
	sameSnapshotMember,
	builtinBehind,
	reportsWritable,
	originalAccessor
} = unifiedWrapperOwn;
const { versionDispatcherRecord } = frameworkInternalsInternals("lib/handlers/api-manager");

/**
 * Mount-path segment names that must never be written through to the object graph.
 * Assigning to any of these while walking `current[segment] = …` mutates `Object.prototype`
 * (or `Function.prototype`) globally — classic prototype pollution — instead of the api tree.
 * They are refused at path-normalization time in any segment position (#302).
 * @type {ReadonlySet<string>}
 * @private
 */
// --- API-RULES condition markers (see docs/API-RULES/API-MUTATION-CONDITIONS.md) ---
// Rule 18 (M01): ensureParentPath auto-creates namespace containers — ~L410
// Rule 18 (M02): Non-object value blocks nested mount — ~L431
// Rule 18 (M03): setOwnedProperty (self.X=) wrap-on-set — ~L573
// Rule 18, Rule 3 (M04): deletePath prunes empty ancestors — ~L1468
// Rule 18, Rule 3 (M05): Empty add is a no-op — ~L2200
// Rule 18 (M06): Synthetic add content→export-map + root re-key — ~L1792 / ~L1824
// Rule 18 (M07): Single-file/synthetic one-key unwrap — ~L2067
// Rule 18 (M08): Bare-function merged value → callable container — ~L2260
// Rule 18 (M09): Removal remove-if-sole vs revert-if-shared — ~L2874 / ~L3095

/**
 * Whether an impl is the carry layer a merge-replace lays (#1732) and a value is callable: the shape of
 * a node whose slot a removal restores to an earlier function (#1796), and of a reload that resets a
 * carried node. One answer for every place that asks.
 * @param {*} impl - The impl asked about.
 * @param {*} value - The value asked about.
 * @returns {boolean} True for the pair.
 * @private
 */
function carriedCallableImpl(impl, value) {
	return isCarryLayer(impl) && unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(value);
}

/**
 * The member a node holds at `key`, for a carry to tell a change from a write that changed nothing (#1132): its
 * descriptor, or null when the node holds none. Read off the node's own answer, never through the member, so no
 * accessor of the module's runs.
 * @param {object} node - The node (a wrapper proxy, or the api root).
 * @param {string|symbol} key - The member.
 * @returns {PropertyDescriptor|null} What the node holds, or null for none.
 * @private
 */
function runtimeMemberState(node, key) {
	try {
		return Reflect.getOwnPropertyDescriptor(node, key) ?? null;
	} catch {
		return null;
	}
}

/**
 * Whether a descriptor (or a saved member) is an accessor: a getter or setter answers it.
 * @param {*} described - The descriptor.
 * @returns {boolean} True for an accessor.
 * @private
 */
function isAccessor(described) {
	return described !== undefined && described !== null && typeof described === "object" && ("get" in described || "set" in described);
}

/**
 * What a member's stored value stands for, to compare two holds of one value: a node's value is what it fronts (see
 * `carried` in `ApiManager#carryRunWrites`).
 * @param {*} value - The value as the node holds it.
 * @returns {*} The value behind it.
 * @private
 */
function runtimeValueOf(value) {
	const wrapper = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
	return wrapper !== null ? (wrapper.____impl ?? value) : value;
}

/**
 * Whether a member's value or presence changed from one hold to the other (see {@link runtimeMemberState}).
 * @param {PropertyDescriptor|null} before - What the node held before.
 * @param {PropertyDescriptor|null} after - What it holds now.
 * @returns {boolean} True when it did.
 * @private
 */
function runtimeMemberChanged(before, after) {
	if (before === null || after === null) return before !== after;
	if ("value" in before !== "value" in after) return true;
	if (!("value" in before)) return true;
	return !Objects.is(runtimeValueOf(before.value), runtimeValueOf(after.value));
}

/**
 * Note a member a tree's runtime changed on its node, for a reload to keep (#1132): the key goes to the runtime keys
 * the node's capture reads (see `___runtimeWrites` in `unified-wrapper/materialize`). A framework write takes no note
 * of itself (see `notingTrap` in `unified-wrapper/traps`), so the carry notes its own.
 * @param {object} node - The node written (a wrapper proxy, or the api root, which tracks its own).
 * @param {string|symbol} key - The member.
 * @returns {void}
 * @private
 */
function noteRuntimeWrite(node, key) {
	const wrapper = resolveWrapper(node);
	if (wrapper === null) return;
	SetMethods.add((wrapper.____slothletInternal.runtimeKeys ??= new Set()), key);
}

/**
 * The key {@link ApiManager#carryRuntimeMembers} keeps an array node's length as of a run's start under, among the
 * members it held then.
 * @type {symbol}
 * @private
 */
const LENGTH_AT_START = Symbol("lengthAtStart");

/**
 * Root members of the api the framework itself serves: its namespace and its root functions (#625).
 * @type {Set<string>}
 * @private
 */
const FRAMEWORK_ROOT_SEGMENTS = setFrom(["slothlet", "shutdown", "destroy"]);

/**
 * Member names the language reads off a value by itself, to serialize it or turn it into a primitive: a module that
 * gives a value one of them takes over how the value reads, whether or not the value had the member before.
 * @type {Set<string>}
 * @private
 */
const PROTOCOL_KEYS = setFrom(["toJSON", "toString", "toLocaleString", "valueOf"]);

/**
 * Own members of a function that are part of the function itself rather than members it holds: a write over the
 * function is judged at the function's own path, not at these.
 * @type {Set<string>}
 * @private
 */
const FUNCTION_OWN_KEYS = setFrom(["length", "name", "prototype", "arguments", "caller"]);

/**
 * Where an `api.add`'s history record keeps how each of its `permissions` rules was placed (#625), so a reload replays
 * the rules module code mounted with at the layer they were added at. A symbol no caller can pass; its presence also
 * marks the add as a replay.
 * @type {symbol}
 * @private
 */
const PERMISSION_RULE_LAYERS = Symbol("permissionRuleLayers");

/**
 * Where an `api.add`'s history record keeps the module whose code performed it (null for the host), so a reload
 * replays who may remove the mount (#625). A symbol no caller can pass.
 * @type {symbol}
 * @private
 */
const MOUNTED_BY = Symbol("mountedBy");

/**
 * One change a full-isolation run's `self` kept before the run had a tree of its own (see `makeRunSelf` in
 * `handlers/unified-wrapper/run`), replayed by {@link ApiManager#carryRunWrites}.
 * @typedef {object} RunWrite
 * @property {string[]} parts - The path of the object changed, from the api root.
 * @property {string|symbol|null} prop - The member changed, or null for a change to the object itself.
 * @property {string} op - The change: `"set"`, `"define"` or `"delete"` of a member, `"prototype"` or `"close"` of the
 *   object itself.
 * @property {object|null} [prototype] - The prototype given, for `"prototype"`.
 * @property {*} [value] - The value set, for `"set"`.
 * @property {object} [descriptor] - The descriptor defined, for `"define"`.
 * @property {string|null} [created] - The module that created the member, when the run's module created it.
 * @private
 */

/**
 * What a node holds at a member, read from its own descriptor so that an accessor member runs no module code.
 * @param {object} wrapper - The node.
 * @param {string} key - The member's name.
 * @returns {*} The member's value when it is a data member, otherwise undefined.
 * @private
 * @example
 * heldMember(wrapper, "a"); // the node held at `a`, or undefined when `a` is an accessor
 */
function heldMember(wrapper, key) {
	const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
	return descriptor !== undefined && "value" in descriptor ? descriptor.value : undefined;
}

/**
 * Give a node the member another node holds: an adopted accessor is re-adopted onto the target, any other accessor is copied as it is, and a data member is carried as data.
 * @param {object} target - The node to give it to.
 * @param {object} source - The node that holds it.
 * @param {string} key - The member's name.
 * @returns {void}
 * @private
 * @example
 * carryMember(existingWrapper, nextWrapper, "a");
 */
function carryMember(target, source, key) {
	const descriptor = Objects.getOwnPropertyDescriptor(source, key);
	if (descriptor !== undefined && !("value" in descriptor)) {
		// An accessor a module's own getter was adopted as runs on the node that now holds it, so what it reads is read
		// under that node's rules; any other accessor is copied as it is. Neither runs the getter here (#2131, #1469).
		unifiedWrapperOwn.UnifiedWrapper._copyMember(source, target, key);
		return;
	}
	Objects.defineProperty(target, key, {
		__proto__: null,
		value: descriptor === undefined ? source[key] : descriptor.value,
		writable: false,
		enumerable: true,
		configurable: true
	});
}

/**
 * Whether a removal of `at` takes `path`: the path itself, or one below it.
 * @param {string} at - The removed path.
 * @param {string} path - The path asked about.
 * @returns {boolean} Whether it does.
 * @private
 */
function pathCovers(at, path) {
	return path === at || StringMethods.startsWith(path, `${at}.`);
}

/**
 * Manages runtime API component lifecycle (add/remove/reload).
 * @class ApiManager
 * @extends ComponentBase
 * @package
 *
 * @description
 * Class-based handler for managing API components at runtime. Tracks add history,
 * removed module IDs, and initial configuration per instance. Extends ComponentBase
 * for common Slothlet property access (config, debug, api, error classes, etc.).
 *
 * @example
 * const manager = new ApiManager(slothlet);
 * await manager.addApiComponent({ apiPath: "plugins", folderPath: "./plugins" });
 */
export class ApiManager extends ComponentBase {
	static slothletProperty = "apiManager";

	/**
	 * Create an ApiManager instance.
	 * @param {object} slothlet - Slothlet class instance.
	 * @package
	 *
	 * @description
	 * Initializes manager state with empty add history, removed module tracking,
	 * and stores the initial configuration.
	 *
	 * @example
	 * const manager = new ApiManager(slothlet);
	 */
	constructor(slothlet) {
		super(slothlet);
		/** @type {{ addHistory: object[], initialConfig: object|null, operationHistory: object[], replaceShadows: Map<string, object[]> }} */
		this.state = {
			addHistory: [],
			// An instance always carries its config; one built without (a stripped-down instance) records none.
			initialConfig: slothlet?.config || null,
			operationHistory: [], // Chronological log of all add/remove operations
			// #3: overriding moduleID → the first module's exclusive child wrappers a cross-module
			// `replace` shadowed off the live surface, kept so removing the overrider restores its FULL mount.
			replaceShadows: new Map()
		};
		/**
		 * The module whose code performed each `api.add`, by the mount it made (moduleID and mount point, see
		 * {@link ApiManager#mountKey}); null for the host (#625). That module may remove the mount, and scoped-remove
		 * within it, without a grant. Cleared with the mount, and when the mounting module is removed.
		 * @type {Map<string, string|null>}
		 */
		this.mountedBy = new Map();
	}

	/**
	 * The ids of the modules this instance has built with `api.add` (#793), for the instance ID they were imported
	 * under. Node caches an imported file by its URL, which names the instance and the moduleID; a new instance ID
	 * (a full reload or a restart) imports under new URLs, so the record starts over with it.
	 * @type {{ instanceID: string|null, ids: Set<string> }}
	 * @private
	 */
	#builtModules = { instanceID: null, ids: new Set() };

	/**
	 * The last stamp a re-add was given, so two re-adds within one millisecond still differ.
	 * @type {number}
	 * @private
	 */
	#lastReAddStamp = 0;

	/**
	 * The existing nodes {@link ApiManager#syncWrapper} is merging into right now. A node that holds itself, or a node
	 * above it, as a member (a function's `fn.me = fn`) is reached again through that member while it is being merged.
	 * @type {WeakSet<object>}
	 */
	#syncing = new WeakSet();

	/**
	 * The nodes each array node of the api has held, keyed by the array's wrapper. An array method that moves its
	 * elements (`shift`, `splice`, `reverse`, `sort`) writes a member it read from the array itself, so a node the
	 * array already held is moved, not put back — even when an earlier step of the same method has overwritten the
	 * position the node was read from (#1795).
	 * @type {WeakMap<object, WeakSet<object>>}
	 * @private
	 */
	#heldByArray = new WeakMap();

	/**
	 * The ids of the modules built under the current instance ID.
	 * @returns {Set<string>} The ids.
	 * @private
	 */
	#builtModuleIDs() {
		const instanceID = this.slothlet.instanceID ?? null;
		if (this.#builtModules.instanceID !== instanceID) this.#builtModules = { instanceID, ids: new Set() };
		return this.#builtModules.ids;
	}

	/**
	 * The reload stamp an `api.add` imports its files with (#793). A module built before under this id and since
	 * removed (no mount of it is live) is imported fresh, the way `api.slothlet.api.reload()` re-imports a module, so
	 * the add runs the code on disk now and its files' top level runs again: the import Node cached for the removed
	 * module is not served. A first add, and an add under an id that still has a live mount, use no stamp, so a live
	 * module's files are never imported a second time.
	 * @param {string} moduleID - The id the add mounts under.
	 * @returns {number|null} The stamp, or null for a plain import.
	 * @private
	 */
	#reAddCacheBust(moduleID) {
		const id = splitText(String(moduleID), MODULE_ID_SEPARATOR)[0];
		if (!SetMethods.has(this.#builtModuleIDs(), id)) return null;
		if (this.slothlet.handlers.ownership.getModuleMounts(moduleID).length > 0) return null;
		const now = Dates.now();
		this.#lastReAddStamp = now > this.#lastReAddStamp ? now : this.#lastReAddStamp + 1;
		return this.#lastReAddStamp;
	}

	/**
	 * Normalize and validate an API path.
	 * @param {string|string[]} apiPath - Dot-delimited API path, array of path segments, or empty/null for root.
	 * @returns {{ apiPath: string, parts: string[] }} Normalized path data.
	 * @throws {SlothletError} When apiPath is invalid.
	 * @private
	 *
	 * @description
	 * Ensures the API path is valid. Accepts:
	 * - String: "some.path" → parts: ["some", "path"]
	 * - Array: ["some", "path"] → parts: ["some", "path"]
	 * - Empty string, null, or undefined → root level (parts: [])
	 * Non-empty paths must contain no empty segments.
	 *
	 * @example
	 * const { apiPath, parts } = this.normalizeApiPath("plugins.tools");
	 * const { apiPath, parts } = this.normalizeApiPath(["plugins", "tools"]);
	 * const { apiPath, parts } = this.normalizeApiPath(""); // Root level: parts = []
	 */
	normalizeApiPath(apiPath) {
		// Allow empty string, null, or undefined for root-level operations
		if (apiPath === "" || apiPath === null || apiPath === undefined) {
			return { apiPath: "", parts: [] };
		}

		// Handle array input - convert to dot-separated string
		if (Arrays.isArray(apiPath)) {
			// Validate array elements
			if (apiPath.length === 0) {
				return { apiPath: "", parts: [] };
			}

			for (let i = 0; i < apiPath.length; i++) {
				if (typeof apiPath[i] !== "string") {
					throw new this.SlothletError("API_PATH_INVALID", {
						path: segmentsOf(apiPath),
						segment: apiPath[i],
						index: i,
						reason: translate("API_PATH_REASON_ARRAY_ELEMENTS")
					});
				}
				if (StringMethods.trim(apiPath[i]) === "") {
					throw new this.SlothletError("API_PATH_INVALID", {
						path: segmentsOf(apiPath),
						segment: apiPath[i],
						index: i,
						reason: translate("API_PATH_REASON_ARRAY_EMPTY_SEGMENTS")
					});
				}
			}

			// Check for reserved names
			if (apiPath[0] === "slothlet" || (apiPath.length === 1 && (apiPath[0] === "shutdown" || apiPath[0] === "destroy"))) {
				throw new this.SlothletError("API_PATH_INVALID", {
					path: segmentsOf(apiPath),
					reason: translate("API_PATH_REASON_RESERVED_NAME"),
					index: undefined,
					segment: undefined
				});
			}

			this.#assertSafeSegments(apiPath, apiPath);

			return { apiPath: ArrayMethods.join(apiPath, "."), parts: apiPath };
		}

		if (typeof apiPath !== "string") {
			throw new this.SlothletError("API_PATH_INVALID", {
				path: segmentsOf(apiPath),
				reason: translate("API_PATH_REASON_INVALID_TYPE"),
				index: undefined,
				segment: undefined
			});
		}

		const normalized = StringMethods.trim(apiPath);

		// Empty string after trim means root
		if (normalized === "") {
			return { apiPath: "", parts: [] };
		}

		const parts = splitText(normalized, ".");
		if (parts.length === 0 || ArrayMethods.some(parts, (part) => StringMethods.trim(part) === "")) {
			throw new this.SlothletError("API_PATH_INVALID", {
				path: segmentsOf(normalized),
				reason: translate("API_PATH_REASON_EMPTY_SEGMENTS"),
				index: undefined,
				segment: undefined
			});
		}

		if (parts[0] === "slothlet" || normalized === "shutdown" || normalized === "destroy") {
			throw new this.SlothletError("API_PATH_INVALID", {
				path: segmentsOf(normalized),
				reason: translate("API_PATH_REASON_RESERVED_NAME"),
				index: undefined,
				segment: undefined
			});
		}

		this.#assertSafeSegments(normalized, parts);

		return { apiPath: normalized, parts };
	}

	/**
	 * Refuse a path segment no api path can hold: `__proto__` / `constructor` / `prototype`, the
	 * prototype-pollution guard (#302), and any name with the framework's `___` / `____` prefix, which only the
	 * framework's own members carry. With `refuseThen`, also refuse `then`, which a new node must not be
	 * mounted under, since it would make its namespace thenable and so unreachable (#571). An existing
	 * member may still be named `then` when it holds data, so a lookup or removal by path accepts it.
	 * Checked in segment order, so the first offending segment is the one reported.
	 * @param {string|string[]} apiPath - The path as given, for the error.
	 * @param {string[]} parts - Its segments.
	 * @param {boolean} [refuseThen=false] - Also refuse a `then` segment.
	 * @returns {void}
	 * @throws {SlothletError} API_PATH_INVALID naming the segment and its index.
	 * @private
	 */
	#assertSafeSegments(apiPath, parts, refuseThen = false) {
		const index = ArrayMethods.findIndex(
			parts,
			(segment) => (refuseThen && segment === "then") || SetMethods.has(UNSAFE_PATH_SEGMENTS, segment) || isFrameworkName(segment)
		);
		if (index === -1) return;
		const segment = parts[index];
		throw new this.SlothletError("API_PATH_INVALID", {
			path: segmentsOf(apiPath),
			reason:
				segment === "then"
					? translate("API_PATH_REASON_THENABLE_SEGMENT")
					: isFrameworkName(segment)
						? translate("API_PATH_REASON_FRAMEWORK_SEGMENT")
						: translate("API_PATH_REASON_UNSAFE_SEGMENT"),
			index,
			segment: parts[index]
		});
	}

	/**
	 * Resolve and validate a path (file or directory) from caller context.
	 * @param {string} inputPath - File or folder path provided by caller.
	 * @returns {Promise<{resolvedPath: string, isDirectory: boolean, isFile: boolean}>} Path info.
	 * @throws {SlothletError} When the path does not exist.
	 * @private
	 *
	 * @description
	 * Resolves relative paths from the caller and verifies the path exists.
	 * Supports both files (.mjs, .cjs, .js) and directories.
	 *
	 * @example
	 * const { resolvedPath, isDirectory, isFile } = await this.resolvePath("./plugins");
	 * const { resolvedPath, isDirectory, isFile } = await this.resolvePath("./module.mjs");
	 */
	async resolvePath(inputPath) {
		if (!inputPath || typeof inputPath !== "string") {
			throw new this.SlothletError("FOLDER_INVALID", {
				folder: inputPath
			});
		}

		const resolvedPath = this.slothlet.helpers.resolver.resolvePathFromCaller(inputPath);

		// Browser mode: no filesystem available. Determine file vs directory from the
		// path string: if the last segment contains a dot we treat it as a file,
		// otherwise as a directory. The caller's loader is responsible for honouring
		// this classification via loader.resolve + the file list.
		if (this.slothlet.envTarget === "browser") {
			// `resolvedPath` is guaranteed a string by the validation above, so
			// `.split("/").pop()` always returns a string (possibly empty) — no fallback needed.
			const lastSegment = ArrayMethods.pop(splitText(resolvedPath, "/"));
			const isFile = typeof lastSegment === "string" ? StringMethods.includes(lastSegment, ".") : ArrayMethods.includes(lastSegment, ".");
			return { resolvedPath, isDirectory: !isFile, isFile };
		}

		try {
			const stats = await fsp.stat(resolvedPath);
			return {
				resolvedPath,
				isDirectory: stats.isDirectory(),
				isFile: stats.isFile()
			};
		} catch (error) {
			// fsp.stat only throws native Node.js errors (ENOENT, EACCES, etc.),
			// never a SlothletError — this guard is a defensive re-throw that
			// cannot be reached in practice.
			/* v8 ignore if */
			if (error instanceof this.SlothletError) {
				throw error;
			}
			// Use same error code as before for consistency with existing tests
			throw new this.SlothletError("FOLDER_INVALID", {
				folder: resolvedPath
			});
		}
	}

	/**
	 * Resolve and validate a folder path from caller context.
	 * @param {string} folderPath - Folder path provided by caller.
	 * @returns {Promise<string>} Absolute folder path.
	 * @throws {SlothletError} When the folder does not exist or is not a directory.
	 * @private
	 *
	 * @description
	 * Resolves relative paths from the caller and verifies the folder exists.
	 *
	 * @deprecated Use resolvePath() instead for file/directory support.
	 *
	 * @example
	 * const resolved = await this.resolveFolderPath("./plugins");
	 */
	async resolveFolderPath(folderPath) {
		if (!folderPath || typeof folderPath !== "string") {
			throw new this.SlothletError("FOLDER_INVALID", {
				folder: folderPath
			});
		}

		const resolvedPath = this.slothlet.helpers.resolver.resolvePathFromCaller(folderPath);
		try {
			const stats = await fsp.stat(resolvedPath);
			if (!stats.isDirectory()) {
				throw new this.SlothletError("FOLDER_INVALID", {
					folder: resolvedPath
				});
			}
		} catch (error) {
			if (error instanceof this.SlothletError) {
				throw error;
			}
			throw new this.SlothletError("FOLDER_INVALID", {
				folder: resolvedPath
			});
		}

		return resolvedPath;
	}

	/**
	 * Build a default moduleID when none is provided.
	 * @param {string} apiPath - API path for this module.
	 * @param {string} resolvedFolderPath - Absolute folder path.
	 * @returns {string} Stable module identifier.
	 * @private
	 *
	 * @description
	 * Generates a stable moduleID using the apiPath and resolved folder path.
	 *
	 * @example
	 * const moduleID = this.buildDefaultModuleId("plugins", "/abs/path/plugins");
	 */
	buildDefaultModuleId(apiPath, ____resolvedFolderPath) {
		const randomSuffix = StringMethods.substring(NumberMethods.toString(Math.random(), 36), 2, 8);
		const prefix = apiPath || "auto";
		return `${prefix}_${randomSuffix}`;
	}

	/**
	 * Read the current value at an API path.
	 * @param {function|object} root - API root object.
	 * @param {string[]} parts - Path segments.
	 * @returns {unknown} Current value or undefined.
	 * @private
	 *
	 * @description
	 * Traverses the API graph by path segments and returns the value if found.
	 *
	 * @example
	 * const value = this.getValueAtPath(api, ["plugins", "tools"]);
	 */
	getValueAtPath(root, parts) {
		let current = root;
		for (let ofIndex = 0, ofList = parts; ofIndex < ofList.length; ofIndex++) {
			const part = ofList[ofIndex];
			if (!current || (typeof current !== "object" && typeof current !== "function")) {
				return undefined;
			}
			current = current[part];
		}
		return current;
	}

	/**
	 * Whether the member at `parts` is a plain member of the value a node above it holds (not a node of its own), and
	 * that node is among the paths a removal deletes: it leaves the api with that node.
	 * @param {string[]} parts - Segments of the member's api path.
	 * @param {Set<string>} removed - The api paths the removal deletes.
	 * @returns {boolean} True when deleting the node above takes the member off the api.
	 * @private
	 */
	#heldByRemovedNode(parts, removed) {
		if (parts.length < 2) return false;
		let removedAbove = false;
		for (let length = parts.length - 1; length > 0 && !removedAbove; length--) {
			removedAbove = SetMethods.has(removed, ArrayMethods.join(copyList(parts, 0, length), "."));
		}
		if (!removedAbove) return false;
		const parent = resolveWrapper(this.#memberAtPath(this.slothlet.api, copyList(parts, 0, parts.length - 1)));
		const holder = parent?.____slothletInternal.impl;
		if (holder === null || holder === undefined || (typeof holder !== "object" && typeof holder !== "function")) return false;
		const descriptor = Reflect.getOwnPropertyDescriptor(holder, parts[parts.length - 1]);
		return descriptor !== undefined && (!("value" in descriptor) || resolveWrapper(descriptor.value) === null);
	}

	/**
	 * Whether a member falls back to a creation that a removal cannot put back: a node above it was the removed
	 * module's, and the owner that node falls back to has nothing to stand there (an object module code created is
	 * not on record).
	 * @param {string} path - The rolled-back api path.
	 * @param {Set<string>} takenOver - The rolled-back paths where the removed module's value was the live one.
	 * @param {boolean} [itself=false] - Whether to ask it of the member's own node too: the removed module's replace stood
	 *   there.
	 * @returns {boolean} Whether the member goes with the removed module's node.
	 * @private
	 */
	#lostWithRemovedNode(path, takenOver, itself = false) {
		const ownership = this.slothlet.handlers.ownership;
		if (ownership.getCurrentOwner(path)?.source !== CREATED_SOURCE) return false;
		const parts = splitText(path, ".");
		for (let length = itself ? parts.length : parts.length - 1; length > 0; length--) {
			const above = copyList(parts, 0, length);
			const at = ArrayMethods.join(above, ".");
			if (!SetMethods.has(takenOver, at) || ownership.getCurrentValue(at) !== undefined) continue;
			if (this.#survivingContributions(at, resolveWrapper(this.#memberAtPath(this.slothlet.api, above))).length === 0) return true;
		}
		return false;
	}

	/**
	 * Whether all that is recorded below a path is what one module created there.
	 * @param {string} path - The api path.
	 * @param {string|undefined} creator - The module.
	 * @returns {boolean} False when something below it is another module's, or loaded.
	 * @private
	 */
	#onlyCreatedBelow(path, creator) {
		const ownership = this.slothlet.handlers.ownership;
		for (const below of mapKeys(ownership.pathToModule)) {
			if (!StringMethods.startsWith(below, `${path}.`)) continue;
			const entry = ownership.getCurrentOwner(below);
			if (entry !== null && (entry.source !== CREATED_SOURCE || entry.moduleID !== creator)) return false;
		}
		return true;
	}

	/**
	 * Read the member at an api path as slothlet's own bookkeeping: through each node's wrapper, never through the api's
	 * proxies, so no reader's rules (a module-private member's host policy among them) apply to it (#815).
	 * @param {function|object} root - API root object.
	 * @param {string[]} parts - Path segments.
	 * @returns {unknown} The member, or undefined when the path holds none.
	 * @private
	 *
	 * @description
	 * The api root's own members are namespaces, whose reads nothing gates; below it each node's member is its wrapper's
	 * own data property, or its implementation's. An accessor is not run: what it answers is not the node's.
	 *
	 * @example
	 * const live = resolveWrapper(this.#memberAtPath(this.slothlet.api, ["billing", "internals"]));
	 */
	#memberAtPath(root, parts) {
		let current = root;
		for (let index = 0; index < parts.length; index++) {
			if (!current || (typeof current !== "object" && typeof current !== "function")) return undefined;
			const raw = index === 0 ? null : resolveWrapper(current);
			if (!raw) {
				current = current[parts[index]];
				continue;
			}
			const holders = [raw, raw.____slothletInternal.impl];
			let next;
			for (let ofIndex = 0, ofList = holders; ofIndex < ofList.length; ofIndex++) {
				const holder = ofList[ofIndex];
				if (!holder || (typeof holder !== "object" && typeof holder !== "function")) continue;
				const descriptor = Reflect.getOwnPropertyDescriptor(holder, parts[index]);
				if (descriptor && "value" in descriptor) {
					next = descriptor.value;
					break;
				}
			}
			current = next;
		}
		return current;
	}

	/**
	 * Materialize every lazy, not yet loaded namespace on the live api from the root down to `parts`' parent.
	 * @param {string[]} parts - Path segments.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #materializeAlong(parts) {
		let current = this.slothlet.api;
		for (let index = 0; index < parts.length - 1; index++) {
			current = this.#memberAtPath(current, [parts[index]]);
			const raw = resolveWrapper(current);
			if (!raw) return;
			if (raw.____slothletInternal.mode === "lazy" && !raw.____slothletInternal.state.materialized) await raw.___materialize();
		}
	}

	/**
	 * Before the framework changes the instance's api root object itself (a member placed on or removed from it, not
	 * through its proxy): a `run()` / `scope()` that started before reads the root as it was then (see
	 * helpers/run-snapshot), as it does after a change made through the proxy.
	 * @param {*} container - The object about to be changed.
	 * @returns {void}
	 * @private
	 */
	#beforeRootChange(container) {
		if (container === this.slothlet.api) this.slothlet.____rootBarrier?.();
	}

	/**
	 * Whether another value can be put on a member where it stands, keeping its place and its attributes: a data member that
	 * is writable or can be redefined.
	 * @param {function|object|null} holder - What holds the member.
	 * @param {string} key - The member.
	 * @returns {boolean} Whether it can.
	 * @private
	 */
	#keepsPlace(holder, key) {
		const member = holder ? Reflect.getOwnPropertyDescriptor(holder, key) : undefined;
		return member !== undefined && "value" in member && (member.writable === true || member.configurable === true);
	}

	/**
	 * Take the node at a member off the tree a reload rebuilt, and put the rebuilt value on the standing member, which keeps
	 * its place among the holder's keys and its attributes (see {@link ApiManager#keepsPlace}). With no value the member is
	 * deleted.
	 * @param {Array<function|object|null>} holders - What holds the member; past the first, fronts that read through to it.
	 * @param {string} key - The member.
	 * @param {object} standing - The raw wrapper of the node that leaves.
	 * @param {*} value - The rebuilt value, or undefined where there is none.
	 * @param {?Set<object>} [kept=null] - Nodes below the leaving one that stay as they are (see `___leaveTree`).
	 * @returns {void}
	 * @private
	 */
	#swapNode(holders, key, standing, value, kept = null) {
		this.#beforeRootChange(holders[0]);
		if (value === undefined) {
			for (let index = 0; index < holders.length; index++)
				if (holders[index]) frameworkWrite(holders[index], () => Reflect.deleteProperty(holders[index], key));
		}
		standing.___leaveTree(kept);
		if (value !== undefined) frameworkWrite(holders[0], () => Reflect.defineProperty(holders[0], key, { __proto__: null, value }));
	}

	/**
	 * Ensure parent path exists and return the parent object.
	 * @param {function|object} root - API root object.
	 * @param {string[]} parts - Path segments.
	 * @returns {function|object} Parent container for the final segment.
	 * @throws {SlothletError} When a non-object path segment blocks creation.
	 * @private
	 *
	 * @description
	 * Walks through the path segments, creating missing objects as needed.
	 *
	 * @example
	 * const parent = this.ensureParentPath(api, ["plugins", "tools"]);
	 */
	ensureParentPath(root, parts, options = {}) {
		const { moduleID, sourceFolder } = options;
		let current = root;
		for (let i = 0; i < parts.length - 1; i += 1) {
			const part = parts[i];
			// A member read, not a plain read: `session.name` is the string "session" when `session`
			// has no `name` member, and that string is not something to refuse traversing (#571).
			const next = readApiMember(current, part);
			if (next === undefined) {
				// Create a UnifiedWrapper for the container instead of plain object
				const containerPath = ArrayMethods.join(copyList(parts, 0, i + 1), ".");
				const containerWrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
					mode: this.____config.mode,
					apiPath: containerPath,
					moduleID: moduleID,
					sourceFolder: sourceFolder,
					// A path made on the way to a mount is structure: slothlet placed it to hold what is mounted below (#1464).
					holdsMounts: true
				});
				// Set impl to empty object so it acts as a namespace container
				containerWrapper.___setImpl({}, moduleID);
				const container = current;
				this.#beforeRootChange(container);
				frameworkWrite(container, () => {
					container[part] = containerWrapper.___createProxy();
				});
				// The node as placed, not a module's view of it (#625).
				current = readApiMember(container, part);
				continue;
			}
			if (next && (typeof next === "object" || typeof next === "function")) {
				current = next;
				continue;
			}
			throw new this.SlothletError("API_PATH_INVALID", {
				path: segmentsOf(ArrayMethods.join(copyList(parts, 0, i + 1), ".")),
				reason: translate("API_PATH_REASON_NOT_TRAVERSABLE"),
				index: undefined,
				segment: undefined
			});
		}
		return current;
	}

	/**
	 * Persist a value at `apiPath` on the live API tree, validating that the
	 * caller owns (or is otherwise allowed to write to) the requested path.
	 *
	 * Called from the runtime `self` set traps when a module does
	 * `self.X = value` (TOP-LEVEL assignments only — deep-path writes like
	 * `self.X.Y = …` flow through the wrapper at `self.X` instead, not this
	 * method, and are held to the same rule there through
	 * {@link ApiManager#assertOwnedWrite} (#625)). Ownership rule: a caller whose own apiPath is `P` may only
	 * write under `P.*` (e.g. caller `lib.config` may write
	 * `self.lib.config.foo` or `self.lib.config.deep.nested.thing`, but NOT
	 * `self.lib.ssh.foo` or `self.lib.foo`). Callers with no apiPath
	 * (external user code outside any module) may write anywhere.
	 *
	 * Callable (`typeof value === "function"`) and object-shaped values are
	 * wrapped through `UnifiedWrapper` so they receive the same hook /
	 * permission / lifecycle treatment as `api.add()`-loaded modules.
	 * Primitives are stored verbatim. The write is applied to the live tree for
	 * the lifetime of the instance but is NOT recorded for reload replay — a
	 * reload rebuilds from disk + operation history, and a runtime write is not
	 * part of that history.
	 *
	 * @param {string} apiPath - Dotted path to write to (e.g. `"lib.config.foo"`).
	 * @param {unknown} value - Value to write. Functions/objects are wrapped via UnifiedWrapper; primitives stored as-is.
	 * @param {object|Array<object>|null} callerWrapper - Caller's wrapper from ALS (may be null for external code); a list,
	 *   the executing wrapper first, when the writer acts for several modules (#597) — each has to own the path.
	 * @returns {boolean} Whether the write was made, as `Reflect.set` answers it: false when the parent refuses the member
	 *   (a closed root or node, a read-only member), so the caller's set trap answers false and an assignment in strict
	 *   code throws, as it would on a plain object (#960).
	 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED` when a module-bound caller
	 *   writes outside its own namespace.
	 * @throws {SlothletError} `LOOSE_SET_RESERVED_KEY` when any path segment is
	 *   a prototype-pollution key (`__proto__`, `prototype`, `constructor`).
	 * @throws {SlothletError} `API_PATH_INVALID` when the path is empty,
	 *   contains empty segments (e.g. `"a..b"`), or targets a reserved root name
	 *   (`slothlet`, `shutdown`, `destroy`).
	 * @public
	 */
	setOwnedProperty(apiPath, value, callerWrapper) {
		// Reject prototype-pollution segments BEFORE the canonical normalizer runs. This surface has
		// its own dedicated LOOSE_SET_RESERVED_KEY error; `normalizeApiPath` now also blocks these
		// segments, but with a generic API_PATH_INVALID, so the check must run first to
		// keep the loose-set error. `self.__proto__ = obj` would assign onto the API root's prototype
		// chain; `self.a.__proto__ = obj` (via the dotted form) would do the same on the wrapper at `a`.
		// Reuses the module-level UNSAFE_PATH_SEGMENTS (same set the add-path guard uses). `String()`
		// coerces without a branch and without throwing on a Symbol (unlike a template literal) — callers
		// always pass `String(prop)`, and null/undefined stringify to a non-reserved token that falls
		// through to the empty-path guard below.
		const coercedPath = String(apiPath);
		for (let ofIndex = 0, ofList = splitText(coercedPath, "."); ofIndex < ofList.length; ofIndex++) {
			const segment = ofList[ofIndex];
			if (SetMethods.has(UNSAFE_PATH_SEGMENTS, segment)) {
				throw new this.SlothletError("LOOSE_SET_RESERVED_KEY", {
					path: segmentsOf(coercedPath),
					segment
				});
			}
		}

		// Delegate parsing to the canonical normalizer used by api.add / api.remove:
		// it rejects empty segments (e.g. "a..b") AND reserved root names (slothlet,
		// shutdown, destroy) so a runtime `self.slothlet = …` can't overwrite the
		// built-in namespace and brick the instance.
		// A module replacing the framework's own namespace or root functions meets the write rules (#625), before
		// the reserved-name check the host meets.
		// Code a caller supplied to another module's call writes as every module it acts for (#597): a list of
		// wrappers, the executing one first, each of which has to own the path. The first owns what is created.
		const writers = filterList(Arrays.isArray(callerWrapper) ? callerWrapper : [callerWrapper], Boolean);
		callerWrapper = writers[0] ?? null;
		const rootSegment = splitText(coercedPath, ".")[0];
		if (callerWrapper && SetMethods.has(FRAMEWORK_ROOT_SEGMENTS, rootSegment)) {
			for (let ofIndex = 0, ofList = writers; ofIndex < ofList.length; ofIndex++) {
				const writer = ofList[ofIndex];
				this.assertOwnedWrite(splitText(coercedPath, "."), writer);
			}
		}
		const { parts } = this.normalizeApiPath(apiPath);
		// normalizeApiPath returns parts: [] for empty/null input — root-level writes
		// don't make sense here (no key to set), so reject explicitly. The runtime
		// self set trap passes `String(prop)` unfiltered, so a write to an empty or blank key (`self[""] = v`)
		// normalizes to no parts and lands here, as does a direct caller passing "" / null / undefined.
		if (parts.length === 0) {
			throw new this.SlothletError("API_PATH_INVALID", {
				path: segmentsOf(String(apiPath ?? "")),
				reason: translate("API_PATH_REASON_EMPTY_SEGMENTS"),
				index: undefined,
				segment: undefined
			});
		}

		for (let ofIndex = 0, ofList = writers; ofIndex < ofList.length; ofIndex++) {
			const writer = ofList[ofIndex];
			this.assertOwnedWrite(parts, writer);
		}
		// A view `self` handed out stands for its node: the node is what is stored (#625) — a captured view
		// included, a permission-gated one too (#1394): reads and writes through the member are the
		// node's own, its traps deciding.
		value = unwrapStoredView(value);
		// A member the write creates is the writing module's own once written.
		const placed = this.writeOwnerOf(parts, callerWrapper);

		const callerModuleID = callerWrapper?.____slothletInternal?.moduleID ?? null;
		const callerSourceFolder = callerWrapper?.____slothletInternal?.sourceFolder ?? null;
		const finalKey = parts[parts.length - 1];

		// Stage 3: wrap callable / object-shaped values via UnifiedWrapper so
		// they get the same hook / permission / lifecycle treatment that
		// `api.slothlet.api.add()`-loaded modules get. Primitives stored verbatim.
		let stored = value;
		// A node written back to its own path is that node, as the same object is on an object: wrapping it in a node of its own
		// would nest it one level deeper for every such write, and the write meets what a write of any other value meets (a
		// member that cannot be written, a closed parent, the record of a run).
		const own = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
		const isOwnNode =
			own !== null && own.____slothletInternal?.apiPath === ArrayMethods.join(parts, ".") && own.____slothlet === this.slothlet;
		const isWrappable = !isOwnNode && (typeof value === "function" || (value !== null && typeof value === "object"));
		if (isWrappable) {
			const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
				mode: this.____config.mode,
				apiPath: ArrayMethods.join(parts, "."),
				moduleID: callerModuleID,
				isCallable: typeof value === "function",
				sourceFolder: callerSourceFolder
			});
			// A member at the top of the api is announced by the root's placement once it stands (see
			// ApiManager#placeRootMember), and not at all when the write stays in a full-isolation run or is refused: the
			// node built for it announces nothing of its own, so the member is announced once.
			if (parts.length === 1) wrapper.____slothletInternal.announcedByPlacement = true;
			try {
				// The value a module hands the api is data, with everything in it (#1464): the set records it with the impl it holds. A
				// value that is a node already is an alias, judged by the node it fronts, and is handed nothing.
				wrapper.___setImpl(value, callerModuleID, false, false, false, own === null ? handedNow(this.slothlet) : null);
			} finally {
				wrapper.____slothletInternal.announcedByPlacement = false;
			}
			stored = wrapper.___createProxy();
		}

		// A full-isolation run's `self` keeps the write in the run's own record, once every check above has passed (see
		// `runWrite` in unified-wrapper): the tree it reads is left as it is, its parent namespaces included. What the
		// run's own record holds the member with decides the refusal first (#1493): a member it holds writable — one the
		// run made writable again, or wrote, or removed — takes the write whatever the api object holds, and one the
		// record refuses takes no write; the api object decides only for a member the record has nothing for, as the
		// same assignment to the api object does (#1493): a member it holds read-only, or as an accessor with no setter,
		// and a new key on a closed root, take no write. The record keeps none of a refused write, and the run's set
		// trap hands the refusal back as `false`.
		const runRecord = unifiedWrapperOwn.pendingRunWriteRecord(this.slothlet.boundApi, coercedPath);
		// Read before takeRunWrite clears the pending (see the record's decision above).
		const runOpening = unifiedWrapperOwn.pendingRunOpeningDescriptor(this.slothlet.boundApi, coercedPath, finalKey);
		const runSink = unifiedWrapperOwn.takeRunWrite(this.slothlet.boundApi, coercedPath);
		if (runSink !== null) {
			// The one decision every route that sinks a run's write at the root shares (see runWriteRefused): the
			// record's answer, then the run's opening, then the api object as it stands (#1601).
			if (parts.length === 1 && unifiedWrapperOwn.runWriteRefused(this.slothlet.api, finalKey, runRecord, runOpening)) return false;
			return runSink({ op: "set", parts, value: stored, created: placed?.created ? placed.owner : null });
		}
		// Walk to the parent container, creating namespace wrappers as needed.
		// A write that sticks here is a real placement (#1710): it stacks above a host-absent entry standing
		// over the path, whoever writes it — the api holds what the write placed.
		const rootOwnership = this.slothlet.handlers.ownership;
		rootOwnership?.beginRealPlacement?.();
		try {
			const root = this.slothlet.boundApi;
			const parent = this.ensureParentPath(root, parts, {
				moduleID: callerModuleID,
				sourceFolder: callerSourceFolder
			});
			// The parent answers the write as an object does: a closed parent or a read-only member refuses it with false, which
			// the set trap hands back, rather than a TypeError from this (strict) code whatever the caller's mode (#960).
			// What the path holds before a node is put back, to tell a change from a write of the node over itself, and whether
			// it holds anything: a node put back where a delete left nothing creates the member again, as on a plain object.
			// Only a member the parent holds itself stands there: at a name a plain object inherits (`toString`), a put-back
			// after a delete creates the member again, as on a plain object. At the top of the api this is what the root's
			// placement reads; below it, what the node itself holds, read past its proxy.
			let priorStood = false;
			if (isOwnNode) {
				const held = parts.length === 1 ? null : this.#rawMember(parent, finalKey);
				priorStood = held === null ? Objects.hasOwn(this.slothlet.api, finalKey) : held.found || held.accessor;
			}
			const priorHeld = priorStood ? resolveWrapper(Reflect.get(parent, finalKey)) : null;
			// A write at the top of the api reaches the root's placement (see ApiManager#placeRootMember), which leaves the owner
			// of what it creates to this write: the writing module, recorded below, or no one for host code.
			const previous = this.#ownedWrite;
			// A node put back at its own path at the top of the api is announced by the placement, once, as any write there is.
			this.#ownedWrite = parts.length === 1 ? { key: finalKey, writer: callerWrapper } : null;
			let written;
			try {
				written = Reflect.set(parent, finalKey, stored);
			} finally {
				this.#ownedWrite = previous;
			}
			// A node put back where another value stood changes what the path holds, as a new value stored there does; put back
			// where a delete left nothing, it creates the member again, as on a plain object.
			if (written && isOwnNode && (!priorStood || priorHeld !== own) && this.slothlet.handlers?.lifecycle) {
				const metadata = this.slothlet.handlers.metadata.getSystemMetadata(own);
				this.slothlet.handlers.lifecycle.emitInternal(priorStood ? "impl:changed" : "impl:created", {
					apiPath: own.____slothletInternal.apiPath,
					wrapper: Objects.freeze({ ____impl: own.____slothletInternal.impl }),
					____wrapperRef: own,
					source: "hot-reload",
					// At the top of the api the root's placement announces the put-back (see placeRootMember): the public
					// re-emit of this change or creation is left to it.
					announced: parts.length === 1,
					moduleID: callerModuleID || metadata?.baseModuleID || null,
					filePath: metadata?.filePath,
					exportPath: own.____slothletInternal.exportPath ?? null,
					memberExportPaths: own.____slothletInternal.memberExportPaths ?? null,
					sourceFolder: metadata?.sourceFolder
				});
			}
			if (written && placed?.created) this.recordCreated(parts, placed.owner, value);
			return written;
		} finally {
			rootOwnership?.endRealPlacement?.();
		}
	}

	/**
	 * The top-level write {@link ApiManager#setOwnedProperty} is making right now, while it reaches the root's placement:
	 * the placement leaves the owner of a member that write creates to it.
	 * @type {{key: string, writer: object|null}|null}
	 * @private
	 */
	#ownedWrite = null;

	/**
	 * The top-level write {@link ApiManager#setOwnedProperty} is making at `key` right now, if any, taken: it is handed out once.
	 * @param {string} key - The root member's key.
	 * @returns {{key: string, writer: object|null}|null} The write, or null.
	 * @internal
	 */
	takeOwnedWrite(key) {
		const write = this.#ownedWrite;
		if (write === null || write.key !== key) return null;
		this.#ownedWrite = null;
		return write;
	}

	/**
	 * Place, replace or delete one member of the api root (#1717): the one synchronous path every change to a root member
	 * takes, whatever route it came by — assignment, `Reflect.set`, `Object.assign`, `Object.defineProperty`,
	 * `Object.defineProperties`, `Reflect.defineProperty`, `delete`, `Reflect.deleteProperty`, a module's `self`, a root
	 * view, a run's `self`. It runs the write check once, builds the node an object or function is held as once, hands
	 * the change to a full-isolation run's own record or makes it on the api object and the root's target together,
	 * records the owner (the writing module, or the root module for a member the host creates), the created member and
	 * the reload record, and announces the member with `impl:created` or `impl:changed` (`source: "runtime"`). It
	 * answers as the same change on a plain object: `false` where the root is closed or the member read-only. Per
	 * instance: it acts on this instance's root only.
	 * @param {string|symbol} prop - The member's key.
	 * @param {{op: "set", value: *}|{op: "define", descriptor: PropertyDescriptor}|{op: "delete"}} change - The change.
	 * @returns {boolean} Whether it was made.
	 * @throws {SlothletError} What the write check throws for module code (`PERMISSION_DENIED`, `LOOSE_SET_NOT_OWNED`,
	 *   `LOOSE_SET_UNATTRIBUTED`), and `PERMISSION_MEMBER_FIXED_OBJECT`.
	 * @public
	 *
	 * @example
	 * apiManager.placeRootMember("counter", { op: "set", value: 1 }); // true
	 */
	placeRootMember(prop, change) {
		// The root is built on the instance's first load, and its traps are the callers: it is always there.
		// A change that sticks here is a real placement (#1710): a host or module write the api holds, or a
		// reload's kept write re-placed — it stacks above a host-absent entry standing over the path.
		const ownership = this.slothlet.handlers.ownership;
		ownership?.beginRealPlacement?.();
		try {
			return this.slothlet.____rootPlacement(prop, change);
		} finally {
			ownership?.endRealPlacement?.();
		}
	}

	/**
	 * Refuse a write a module makes outside the subtree it owns.
	 *
	 * The one ownership rule every write into the api tree from inside a module follows, whether it
	 * is a top-level `self.X = …` ({@link setOwnedProperty}) or an assignment below it,
	 * `self.X.Y = …`, which the wrapper at `self.X` receives (#625). A caller whose module is
	 * mounted at `P` may write only under `P.*`; the base module (endpoint `"."`), a caller with no
	 * module, and code outside any module (no `callerWrapper`) own the whole tree. A module no longer
	 * mounted owns nothing.
	 *
	 * The write rules of the permission system answer first ({@link PermissionManager#decideWrite}), for module
	 * code only: a denying rule refuses the write whatever the module owns, and an allowing one grants it whatever
	 * the module owns. The built-in ones keep every module off the framework's namespace and root functions and off
	 * the framework's own keys on api nodes, until an allow lifts one for the callers it names. With the system off
	 * only those built-in rules (and host rules on what they cover) are checked and ownership refuses nothing, so a
	 * module writes anywhere outside the framework's own; with it disabled nothing is checked. While it is on, a write
	 * that passes is also held to the read the module would need of the member it changes: there is no write without
	 * the read.
	 *
	 * @param {string[]} parts - Segments of the api path being written.
	 * @param {object|null} callerWrapper - The executing module's wrapper, or null for host code.
	 * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight whose content is
	 *   being checked (see {@link ApiManager#ownsPath}).
	 * @param {object|null} [on=null] - The node the write is made on, when it answers for the paths around it: an object a run
	 *   stored holds members the instance's api holds no node for (see `dataReadOptions`).
	 * @param {boolean} [takesOverNode=true] - Whether the write takes the node at the path itself over (a delete or a
	 *   replace does, a member set through one does, and a freeze through a stand-in does not on its own ask: it lands
	 *   on the view, #625 — the node's own traps answer the freeze's takeover when it reaches them, #2379), which
	 *   decides whether an unloaded target waits for the load on the private member the file may hold beneath it (#2379).
	 * @returns {boolean} Whether the write was admitted but held to the load (`"deferred"`, #2379): the rules answered
	 *   for it, and what the file holds beneath is still the load's to answer — the caller makes it as a queued change,
	 *   whose replay runs the loaded node's own check, instead of landing on the node before it has loaded.
	 * @throws {SlothletError} `PERMISSION_DENIED` when a write rule denies the write or the module would be refused a read
	 *   of the member it changes, and `LOOSE_SET_NOT_OWNED` when the path is outside the caller's mount point.
	 * @public
	 */
	assertOwnedWrite(parts, callerWrapper, inFlight = null, on = null, takesOverNode = true, operation = null) {
		if (!this.frameworkProtected()) return false;
		if (callerWrapper) {
			const callerPath = String(callerWrapper.____slothletInternal?.apiPath ?? "");
			const targetPath = ArrayMethods.join(parts, ".");
			const runtimeContext = this.slothlet.contextManager?.tryGetContext?.(this.slothlet.instanceID)?.context ?? null;
			const decision = this.slothlet.handlers.permissionManager.decideWrite(callerPath, targetPath, runtimeContext);
			if (decision === "deny") {
				throw new this.SlothletError("PERMISSION_DENIED", { caller: callerPath, target: segmentsOf(`${targetPath}:write`) });
			}
			// An allowing write rule grants the write, whatever the module owns — to a module that is still there.
			if (decision === "grant" && !this.isRemovedCaller(callerWrapper))
				return this.#assertWriteAccess(parts, callerWrapper, inFlight, on, takesOverNode, operation) === "deferred";
		}
		if (!this.ownershipEnforced() || this.ownsPath(parts, callerWrapper, inFlight)) {
			if (callerWrapper) return this.#assertWriteAccess(parts, callerWrapper, inFlight, on, takesOverNode, operation) === "deferred";
			return false;
		}
		// The caller has a recorded mount point (or it would own the whole tree), so it has a module; its
		// apiPath is always set alongside, and the `??` guards an inconsistent caller object.
		const callerApiPath = /* v8 ignore next */ callerWrapper?.____slothletInternal?.apiPath ?? this.#ownedRoot(callerWrapper);
		throw new this.SlothletError("LOOSE_SET_NOT_OWNED", {
			path: segmentsOf(ArrayMethods.join(parts, ".")),
			caller: callerApiPath
		});
	}

	/**
	 * Refuse a module a write it would not be allowed to read: there is no write without the read.
	 *
	 * Replacing, redefining, or deleting a member takes over every later call or read of it, so a module may do it only
	 * where it would be allowed to read that member, as the read gate decides it (the rules whose level covers a read,
	 * `policy`, the owner grant, module privacy, the self-call bypass), on top of the ownership and write rules. A deny
	 * that takes the read away (`:read`, `:access`, `:full`, or no suffix) so refuses the write; a `:call` deny does not. A member that does not
	 * exist yet takes over nothing; it is judged as the read of it would be once written, when it is the writer's own: a
	 * rule on its path that refuses the writer refuses the write, and the default policy alone does not. Only while the
	 * permission system is on, and only for module code.
	 *
	 * @param {string[]} parts - Segments of the api path being written.
	 * @param {object} callerWrapper - The executing module's wrapper.
	 * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight whose content is being
	 *   checked: what it registered already is new, not a member it takes over (see {@link ApiManager#ownsPath}).
	 * @param {object|null} [on=null] - The node the write is made on (see {@link ApiManager#assertOwnedWrite}).
	 * @param {boolean} [takesOverNode=true] - Whether the write takes the node at the path itself over (a delete or a
	 *   replace does, a member set through one does, and a freeze does not: it lands on the view, #625), which decides
	 *   whether an unloaded target waits for the load on the private member the file may hold beneath it (#2379).
	 * @returns {string|undefined} `"deferred"` when the write was admitted but held to the load (the member write a
	 *   covering allow answers for, #2379): the rules answered for it, and what the file holds beneath is still the
	 *   load's to answer. Undefined when nothing held it back.
	 * @throws {SlothletError} `PERMISSION_DENIED` when the module would be refused a read of the target.
	 * @private
	 */
	#assertWriteAccess(parts, callerWrapper, inFlight = null, on = null, takesOverNode = true, operation = null) {
		const permissionManager = this.slothlet.handlers.permissionManager;
		if (!permissionManager.isEnabled() || parts.length === 0) return;
		const internal = callerWrapper.____slothletInternal;
		const callerPath = String(internal?.apiPath ?? "");
		const targetPath = ArrayMethods.join(parts, ".");
		const at = this.#memberAt(parts, inFlight);
		const { exists, accessor, filePath, value, inherited, setter, holder } = at;
		// A member a full-isolation run deleted is gone in the run, though the tree it reads still holds it (#1736): the
		// write creates it, as {@link ApiManager#writeOwnerOf} reads it.
		const held = at.held && unifiedWrapperOwn.runCreatedOwner(this.slothlet, targetPath) !== null;
		const runtimeContext = this.slothlet.contextManager?.tryGetContext?.(this.slothlet.instanceID)?.context ?? null;
		const callerFilePath = internal?.filePath ?? null;
		// A deny naming an object member of a module's data exactly covers what the member holds, for reads (see
		// {@link PermissionManager#enforceAccess}'s `dataMember`): a write beneath it is held to the same extension.
		// A write needs the read: every member it changes is held to the read rules (the rules whose level covers a read,
		// a `:write` or `:full` allow among them), never the call rules alone.
		const options = {
			moduleCaller: true,
			newMember: false,
			operation: "read",
			dataMember: (path) =>
				dataReadOptions(this.slothlet, resolveWrapper(holder)).dataMember(path) ||
				(on !== null && dataReadOptions(this.slothlet, on).dataMember(path))
		};
		// With read gating off no rule gates a read of data, so a data member is held to no read rule either.
		const readGated = permissionManager.isReadGatingEnabled();
		const check = (path, targetFile, newMember = false, data = false) => {
			if (data && !readGated) return;
			options.newMember = newMember;
			if (!permissionManager.enforceAccess(callerPath, path, callerFilePath, targetFile, runtimeContext, null, options)) {
				throw new this.SlothletError("PERMISSION_DENIED", { caller: callerPath, target: segmentsOf(path) });
			}
		};
		// A deny with the write suffix on an object a module holds covers the writes into it, as a `.**:write` deny
		// does (#1471): with no write rule deciding the member's own path, the write is refused when the write rules
		// refuse an object member of a module's data above it that holds the value the member is written into — a
		// named export the tree stores raw (whose node is built on read), or the node the read gate calls an object
		// member of a module's data (`dataMember`, the same test a read beneath the path is held to, #1598). A folder,
		// a file's own node and a file's default export are not, so their own rules decide a write to a member of
		// them, as a deny on the exact path of a file does not cover what is beneath it.
		if (parts.length >= 2 && permissionManager.decideWrite(callerPath, targetPath, runtimeContext) === null) {
			for (let end = parts.length - 1; end >= 1; end--) {
				const ancestorParts = copyList(parts, 0, end);
				const ancestorAt = this.#memberAt(ancestorParts);
				const ancestorNode = resolveWrapper(ancestorAt.value);
				const ancestor = ArrayMethods.join(ancestorParts, ".");
				const ancestorHoldsData =
					ancestorNode !== null
						? dataReadOptions(this.slothlet, ancestorNode).dataMember(ancestor)
						: ancestorAt.exists
							? !ancestorAt.accessor &&
								ancestorAt.value !== null &&
								typeof ancestorAt.value === "object" &&
								(Arrays.isArray(ancestorAt.value) || this.#isPlainObject(ancestorAt.value))
							: on !== null && dataReadOptions(this.slothlet, on).dataMember(ancestor);
				if (!ancestorHoldsData) continue;
				if (permissionManager.decideWrite(callerPath, ancestor, runtimeContext) === "deny") {
					throw new this.SlothletError("PERMISSION_DENIED", { caller: callerPath, target: segmentsOf(`${ancestor}:write`) });
				}
			}
		}
		// A member held as an accessor takes a write under the rules of its own path, as a data member does: a deny that takes
		// the member's access away (no suffix, `:read`, `:access`, `:full`) refuses it, and a `:call` deny does not.
		if (accessor) return check(targetPath, filePath, false, true);
		// A member the value inherits, or one the language reads off it by itself, changes how the value behaves: shadowing
		// it is a write to the value, held to the access of the node that holds it.
		if (inherited) {
			check(ArrayMethods.join(copyList(parts, 0, parts.length - 1), "."), filePath);
			// A setter the value inherits runs on a write to the member, so the member's own path decides it as an own accessor's.
			if (setter) check(targetPath, filePath, false, true);
			return;
		}
		// A member created inside a value a module holds (a data object, an array, a function or class, a prototype)
		// changes that value: it is held to the access of the value, as reading or calling it would be decided. A member
		// created on a node or at a mount point is not.
		if (!exists && holder !== undefined && this.#isHeldValue(holder, parts)) {
			check(ArrayMethods.join(copyList(parts, 0, parts.length - 1), "."), filePath);
		}
		// A member the live tree does not hold yet is a creation, even when the registry already records it: the write
		// creating it registers the node built for its value on the way to storing it, and the same write is checked
		// once more where that write lands — at the api root, the stored write reaches the root's set or define trap
		// (#1631). Judged as the writer's own new member, which the default policy alone does not refuse, not as a
		// takeover of a member that exists, which it would refuse: one answer for every form of creating the same new
		// member, as PERMISSIONS.md promises ("a member that does not exist yet takes over nothing").
		check(targetPath, filePath, !held, held && typeof value !== "function");
		// Replacing, redefining or deleting a node takes over every member it holds: each is held to its own access. A
		// node that has not loaded yet holds members no walk can see — a file's exports are its module's, known only
		// once the module loads (#1248) — so the read question is asked the gate the read rules answer it with (see
		// {@link #refuseUnloadedWrite}): the write is refused only where the gate refuses (#2379), so eager's answer
		// stands wherever it does not depend on what the file lists — the owner grant with nothing denied beneath,
		// allows that cover the whole folder, no rule that could apply beneath, the system off — and a write that does
		// depend on it waits for the load, then answers as eager does. The write is refused at the write, as eager
		// refuses it, whatever the state the node is in when the check runs. What the gate lets through is still held
		// to what the ownership registry records beneath the node: a member written onto it at runtime takes its own
		// refusal there, before the load included.
		const unloaded = this.#unloadedWriteScan(parts, inFlight, callerFilePath);
		let deferred = false;
		if (unloaded !== null) {
			deferred =
				this.#refuseUnloadedWrite(targetPath, callerPath, callerFilePath, runtimeContext, unloaded, takesOverNode, operation) ===
				"deferred";
			this.#assertRecordedBeneath(targetPath, check, inFlight, new Set());
		} else if (held) {
			// A child of the node that has not loaded yet takes the same question the target does: the walk asks it for
			// the node itself, with the scan the node's wrapper holds and the file the privacy question reads (#2379).
			// One refusal for the whole takeover: the walk collects what every child waits for and names it all in one
			// go, and the first child whose answer is eager's own refusal is where the walk refuses, as eager refuses
			// the walk at its first refused member (#2379).
			let refused = null;
			const paths = [];
			this.#assertMembersBeneath(targetPath, value, filePath, check, inFlight, (path, childWrapper) => {
				const answer = this.#unloadedWriteAsk(
					path,
					callerPath,
					callerFilePath,
					runtimeContext,
					this.#unloadedWriteScanOf(childWrapper, callerFilePath),
					takesOverNode,
					operation
				);
				if (answer == null) return;
				if (answer.verdict === "rules" || answer.verdict === "deferred") {
					// A deferred child (a member write the ask admitted but held to the load) cannot come up in this walk —
					// the child of a loaded node is scanned at its own path, so its ask is never a member write's. Taken as
					// a refusal if it ever does: the parent write must not land over what the load has still to answer.
					if (refused === null) refused = path;
					return;
				}
				for (let at = 0; at < answer.paths.length; at++)
					if (!ArrayMethods.includes(paths, answer.paths[at])) listPush(paths, answer.paths[at]);
			});
			if (refused !== null) this.#throwUnloadedWrite(refused, callerPath, { verdict: "rules", paths: [] });
			if (paths.length > 0) this.#throwUnloadedWrite(targetPath, callerPath, { verdict: "await", paths });
		}
		return deferred ? "deferred" : undefined;
	}

	/**
	 * Which scan a write at `parts` takes over, when it takes over a node that has not loaded rather than creating a
	 * member: the node the write lands on is one the live tree holds and has not loaded (`held`), or one the holder's
	 * own scan lists before the load (#1248) — see {@link #unloadedEntry}. Null when the write creates a member, or
	 * takes a loaded node over.
	 *
	 * @param {string[]} parts - Segments of the api path written.
	 * @param {{moduleID: string, prior: Map<string, *>}|null} inFlight - An add in flight, as {@link #memberAt} takes it.
	 * @param {string|null} callerFilePath - The caller's source file, for the privacy question.
	 * @returns {object|null} The write's scan — the level, the node's own file, and what its scan says about the
	 *   files a folder it takes over holds — or null.
	 * @private
	 */
	#unloadedWriteScan(parts, inFlight, callerFilePath) {
		const { held, value, filePath, stoppedAt } = this.#memberAt(parts, inFlight);
		if (held) {
			const holderWrapper = this.#holdsUnloadedNode(value) ? resolveWrapper(value) : null;
			if (holderWrapper === null) return null;
			return {
				scan: this.#unloadedScanLevel(holderWrapper),
				holderWrapper,
				holderFilePath: holderWrapper.____slothletInternal?.filePath ?? filePath ?? null,
				folderPrivacy: this.#folderPrivacyOfWrapper(holderWrapper, callerFilePath)
			};
		}
		// The tree's raw view of a node that has not loaded is empty, so the walk may stop short of a member the
		// node's scan lists (#2379): the scan starts at the deepest ancestor the tree holds — its own wrapper, whose
		// scan answers for the entries beneath — and the entry walk decides from there. An ancestor that has loaded
		// ends it: its raw view is complete, so a member it does not hold is one coming into being.
		for (let at = Math.min(stoppedAt, parts.length - 1); at >= 1; at--) {
			const ancestor = this.#memberAt(copyList(parts, 0, at), inFlight);
			const wrapper = resolveWrapper(ancestor.value);
			if (wrapper === null) continue;
			if (!this.#isUnloadedWrapper(wrapper)) break;
			const level = this.#unloadedEntry(wrapper, parts, at, callerFilePath);
			if (level === false) return null;
			return {
				scan: level,
				holderWrapper: null,
				holderFilePath: ancestor.filePath ?? filePath ?? null,
				folderPrivacy: level.folderPrivacy ?? null
			};
		}
		return null;
	}

	/**
	 * The write's scan for a node's own wrapper, as {@link #unloadedWriteScan} answers for the target: the wrapper is
	 * the node, so the scan is its own and the file and folder scan beside it come from it.
	 *
	 * @param {object} wrapper - The node's wrapper.
	 * @param {string|null} callerFilePath - The caller's source file, for the privacy question.
	 * @returns {object} The write's scan.
	 * @private
	 */
	#unloadedWriteScanOf(wrapper, callerFilePath) {
		return {
			scan: this.#unloadedScanLevel(wrapper),
			holderWrapper: wrapper,
			holderFilePath: wrapper?.____slothletInternal?.filePath ?? null,
			folderPrivacy: this.#folderPrivacyOfWrapper(wrapper, callerFilePath)
		};
	}

	/**
	 * Ask the read gate whether a write on a node that has not loaded yet is refused (#2379), without throwing: one
	 * place asks it, for the node the write takes over and for every member of it the member walk reaches. The answer
	 * carries the paths to await ({@link PermissionManager#unloadedWriteAwaitPaths}), so a walk over several unloaded
	 * members can name what every one of them waits for in one refusal (#2379).
	 *
	 * @param {string} targetPath - Api path of the node the write lands on.
	 * @param {string} callerPath - Api path of the module writing.
	 * @param {string|null} callerFilePath - The caller's source file.
	 * @param {object|null} runtimeContext - Per-request context for condition evaluation.
	 * @param {object} unloaded - The write's scan, as {@link #unloadedWriteScan} answers it.
	 * @param {boolean} takesOverNode - Whether the write takes the node itself over.
	 * @returns {{verdict: "rules"|"await", paths: string[]}|null} Null when nothing refuses; otherwise the verdict,
	 *   and the paths an `"await"` names.
	 * @private
	 */
	#unloadedWriteAsk(targetPath, callerPath, callerFilePath, runtimeContext, unloaded, takesOverNode, operation = null) {
		const permissionManager = this.slothlet.handlers.permissionManager;
		// The ask is about the path written (#2379), as the read the write is held to is the read of that path. A
		// name a folder's sole file composes is one coming into being until the file loads — but a creation takes
		// over nothing, so the wait for another module's private member does not hold it; a self-named file's
		// exports join the folder's own and a name beneath a file may be one of the file's, so those keep the wait.
		const level = unloaded.scan;
		const createsMember =
			level != null &&
			level.unknown !== true &&
			level.joined !== true &&
			level.sole != null &&
			level.node != null &&
			level.node !== targetPath;
		const verdict = permissionManager.unloadedWriteRefuses(callerPath, targetPath, callerFilePath, runtimeContext, {
			// A delete is never a creation (#2597): a member that does not exist takes no delete over, and one that
			// does is the load's to answer. The sole-file carve-out (#2379) holds for a write that brings a member,
			// not for one that removes what may be there.
			takesOverNode: createsMember && operation !== "delete" ? false : takesOverNode,
			scan: unloaded.scan,
			holderFilePath: unloaded.holderFilePath,
			holderFolder: unloaded.folderPrivacy
		});
		if (verdict == null) return null;
		if (verdict !== "await") return { verdict, paths: [] };
		return {
			verdict,
			paths: permissionManager.unloadedWriteAwaitPaths(unloaded.scan.node ?? targetPath, unloaded.scan)
		};
	}

	/**
	 * Throw the refusal a write on a node that has not loaded yet was given (#2264): one place builds it, for the node
	 * the write takes over and for every member of it the member walk reaches. A refusal the gate answers `"rules"` is
	 * the normal denial, as eager's write check throws it; one it answers `"await"` carries the hint, and names the
	 * paths to await — after those have loaded the same write answers as eager does.
	 *
	 * @param {string} targetPath - Api path of the node the write lands on.
	 * @param {string} callerPath - Api path of the module writing.
	 * @param {{verdict: "rules"|"await", paths: string[]}} answer - What the gate answered, paths included.
	 * @returns {void}
	 * @throws {SlothletError} `PERMISSION_DENIED` when the gate refuses.
	 * @private
	 */
	#throwUnloadedWrite(targetPath, callerPath, answer) {
		if (answer.verdict === "await") {
			throw new this.SlothletError(
				"PERMISSION_DENIED",
				{
					caller: callerPath,
					target: segmentsOf(targetPath),
					paths: answer.paths
				},
				{ hint: "HINT_PERMISSION_DENIED_UNLOADED" }
			);
		}
		throw new this.SlothletError("PERMISSION_DENIED", { caller: callerPath, target: segmentsOf(targetPath) });
	}

	/**
	 * Ask the read gate whether a write on a node that has not loaded yet is refused (#2379), and throw the refusal it
	 * answers (#2264): one place builds it, for the node the write takes over and for every member of it the member
	 * walk reaches.
	 *
	 * @param {string} targetPath - Api path of the node the write lands on.
	 * @param {string} callerPath - Api path of the module writing.
	 * @param {string|null} callerFilePath - The caller's source file.
	 * @param {object|null} runtimeContext - Per-request context for condition evaluation.
	 * @param {object} unloaded - The write's scan, as {@link #unloadedWriteScan} answers it.
	 * @param {boolean} takesOverNode - Whether the write takes the node itself over.
	 * @returns {void}
	 * @throws {SlothletError} `PERMISSION_DENIED` when the gate refuses.
	 * @private
	 */
	#refuseUnloadedWrite(targetPath, callerPath, callerFilePath, runtimeContext, unloaded, takesOverNode, operation = null) {
		const answer = this.#unloadedWriteAsk(targetPath, callerPath, callerFilePath, runtimeContext, unloaded, takesOverNode, operation);
		// A write the ask admitted while holding it to the load (`"deferred"`, the member write a covering allow
		// answers for, #2379) is not refused here: the caller queues it, and the loaded node's own check gives it
		// eager's answer.
		if (answer == null) return undefined;
		if (answer.verdict === "deferred") return "deferred";
		this.#throwUnloadedWrite(targetPath, callerPath, answer);
	}

	/**
	 * Whether a wrapper stands for a node that has not loaded yet — a lazy node whose load has not finished — and was
	 * not removed (#2379). One answer for the value a write takes over ({@link #holdsUnloadedNode}) and for an entry
	 * of a holder's scan ({@link #unloadedEntry}): a removed node's scan answers nothing (#1539), as eager's removed
	 * node holds none, so a member gone from the tree stops counting as an unloaded entry.
	 *
	 * @param {object} wrapper - The wrapper.
	 * @returns {boolean} True when the node has not loaded and is not removed.
	 * @private
	 */
	#isUnloadedWrapper(wrapper) {
		const internal = wrapper?.____slothletInternal;
		return internal?.mode === "lazy" && !internal.state.materialized && !internal.invalid;
	}

	/**
	 * Whether a value the write takes over is a node that has not loaded yet, so the members beneath it are nothing the
	 * member walk can see (#2379): a lazy node whose load has not finished. The tree holds a node's own proxy or its
	 * raw value, never a waiting stand-in (one is handed out by a read, never stored), so the wrapper the value
	 * resolves to is the node the write takes over. Nothing else is held against the rules here.
	 *
	 * @param {*} value - The value at the path written, as the live tree holds it.
	 * @returns {boolean} True when the value is an unloaded node or a stand-in for one.
	 * @private
	 *
	 * @example
	 * this.#holdsUnloadedNode(await api.ns.deep); // false once the node has loaded
	 */
	#holdsUnloadedNode(value) {
		const wrapper = resolveWrapper(value);
		if (wrapper === null) return false;
		return this.#isUnloadedWrapper(wrapper);
	}

	/**
	 * Which scan a write to a member the live tree does not hold yet takes over, when it takes over a node that has
	 * not loaded rather than creating a new member (#2379): the member's name is one the holder's own scan lists
	 * before the load (#1248) — a file or subfolder the holder's module tree holds, at the depth the write names — so
	 * the write takes over a node whose members are unknown, not a member of the writer's own coming into being. The
	 * walk follows the holder's scanned folders down through the segments the member sits under, as a stand-in's
	 * listing does (see {@link waiting.mjs}'s `standInEntry`): a file entry stops it — the file's exports, and
	 * everything written beneath them, are its module's, unknown until the file loads (#1248) — a subfolder entry is
	 * followed into, and the name the walk sits at when the segments end is the node the write takes over. A name the
	 * scan does not list is a member coming into being, which takes over nothing: a creation keeps the judgment the
	 * write check gives it ("a member that does not exist yet takes over nothing"), and a holder that has loaded (or
	 * was removed, #1539) lists nothing — its own members are the truth, and a member gone from the tree takes
	 * refusals from the scan no more.
	 *
	 * @param {*} holder - The node the write's walk stopped above, as {@link #memberAt} reached it (its `holder`, or
	 *   its `stopNode` when the walk stopped before the last segment).
	 * @param {string[]} parts - Segments of the api path written.
	 * @param {number} stoppedAt - The segment the walk stopped above: the first one it did not find.
	 * @param {string|null} [callerFilePath=null] - The caller's source file, for the privacy question a folder entry
	 *   the write takes over asks under the folder scope.
	 * @returns {object|false} The scan level the write takes over — `{ unknown: true, node }` for a file entry and the
	 *   members written beneath one, the folder's `{ unknown: false, names, folders, sole, joined, node, folderPrivacy }`
	 *   for a subfolder entry — or false when the write creates a member.
	 * @private
	 *
	 * @example
	 * this.#unloadedEntry(nsNode, ["ns", "deep"], 1); // deep's scan while ns/deep has not loaded
	 */
	#unloadedEntry(holder, parts, stoppedAt, callerFilePath = null) {
		if (holder === undefined || holder === null || stoppedAt < 1 || stoppedAt >= parts.length) return false;
		const wrapper = resolveWrapper(holder);
		if (wrapper === null || !this.#isUnloadedWrapper(wrapper)) return false;
		const folders = wrapper.____slothletInternal.entryFolders;
		if (folders == null) return false;
		let level = this.#unloadedScanLevel(wrapper);
		for (let index = stoppedAt; index < parts.length; index++) {
			const name = parts[index];
			if (typeof name !== "string") return false;
			const entryPath = ArrayMethods.join(copyList(parts, 0, index + 1), ".");
			if (level.unknown === true) {
				// A level whose members are unknown holds the ones code wrote onto it while it waited (see
				// {@link #unloadedScanLevel}): a name among them is followed into, any other is one of the file's
				// unknown exports.
				const known = level.known;
				const child = known != null ? MapMethods.get(known, name) : undefined;
				if (child !== undefined && child !== null) {
					if (index === parts.length - 1) return this.#foldWaitingWrites({ ...child, node: entryPath }, this.#waitingChangesFor(entryPath));
					level = { ...child, node: child.node ?? entryPath };
					continue;
				}
				// Everything below the level that has not loaded is decided once it does, so the path the message
				// names is the level's own node — a member that may not exist is never named (#2379).
				return this.#foldWaitingWrites({ unknown: true, node: level.node ?? entryPath }, this.#waitingChangesFor(entryPath));
			}
			// A scanned subfolder first: its entry record is the scan itself, not a wrapper, so its level is built from
			// its own fields — the last segment returns the level the write takes over, an earlier one is followed into.
			const entry = level.folders != null ? MapMethods.get(level.folders, name) : undefined;
			if (entry !== undefined && entry !== null) {
				// The members code wrote onto the entry while it waited are its members too: the changes waiting on it
				// fold in the same way the node's own scan folds them (#2379).
				const entryLevel = this.#foldWaitingWrites(this.#levelOfRecord(entry, entryPath), this.#waitingChangesFor(entryPath));
				if (index === parts.length - 1) {
					entryLevel.folderPrivacy = this.#folderPrivacyOfRecord(entry, callerFilePath);
					return entryLevel;
				}
				level = entryLevel;
				continue;
			}
			// A member code wrote onto the level while it waited is followed into the same way.
			const known = level.known;
			if (known != null && MapMethods.has(known, name)) {
				const child = MapMethods.get(known, name);
				if (index === parts.length - 1) return { ...child, node: entryPath };
				level = { ...child, node: child.node ?? entryPath };
				continue;
			}
			// A file entry: the last segment is the file node the write takes over, and a segment before the last is a
			// member written through the file — the file's exports, and everything beneath them, are unknown either
			// way. So is a name that differs from a listed file's name only in the case of a letter or a `-` for a
			// `_`: the member's name is the file's to say (API-RULES Rule 9, #2379).
			if (
				(level.names != null && SetMethods.has(level.names, name)) ||
				(level.sole != null && level.sole === name) ||
				this.#foldsToListedName(level, name)
			)
				return this.#foldWaitingWrites({ unknown: true, node: entryPath }, this.#waitingChangesFor(entryPath));
			// A name the scan does not list is a member coming into being, which takes over nothing — unless the level
			// can hold a name the scan does not list (a file's exports join it, or it composes a sole file), in which
			// case the name may be one of theirs (#2379): unknown either way, and the node the load decides is the
			// level's own, so the message never names a member that may not exist.
			if (scanLevelHoldsUnlisted(level))
				return this.#foldWaitingWrites({ ...level, node: level.node ?? entryPath }, this.#waitingChangesFor(entryPath));
			return false;
		}
		// Unreachable: every iteration of the walk above returns. Defensive for a caller that hands an empty path in.
		/* v8 ignore next */
		return false;
	}

	/**
	 * The scan a wrapper holds for the members it will list once it loads (#1248): a folder's scanned file and
	 * subfolder entries, with the file the folder composes as itself (`sole`), and `joined` when a file's exports
	 * join the folder's own — a self-named or `addapi` file, or one named like the folder beside it — unknown until
	 * it loads (#2379). The members code wrote onto the node while it waited are folded in from the waiting changes'
	 * own record, so the read question sees them as the members they are (#2379). A file's exports are its module's,
	 * and a wrapper that holds no scan lists nothing it can promise — both are answered as unknown, which the read
	 * question errs on.
	 *
	 * @param {*} value - The node, as the tree holds it (its wrapper or the raw value).
	 * @returns {object} The scan level: `{ unknown: true }`, or `{ unknown: false, names, folders, sole, joined, node }`.
	 * @private
	 */
	#unloadedScanLevel(value) {
		const wrapper = resolveWrapper(value);
		const internal = wrapper?.____slothletInternal;
		if (internal == null || internal.entryFolders == null) return { unknown: true };
		const level = {
			unknown: false,
			names: internal.memberNames,
			folders: internal.entryFolders,
			sole: internal.soleEntry ?? null,
			joined: internal.selfFile === true || internal.joinedFile === true,
			node: internal.apiPath ?? null
		};
		// The members code wrote onto the node while it waited: the node's own record holds them, and so does the
		// stand-in a read handed out for it — a write through the stand-in queues there, not here (#2379).
		const changes =
			internal.pendingChanges != null && internal.pendingChanges.length > 0
				? internal.pendingChanges
				: this.#waitingChangesFor(internal.apiPath ?? "");
		return this.#foldWaitingWrites(level, changes);
	}

	/**
	 * Whether a name the scan does not list exactly is still one a listed file brings (#2379): the member's name is
	 * the file's to say (API-RULES Rule 9), and it can differ from the file's own only in the case of a letter or a
	 * `-` for a `_` — a name that folds onto a listed file's name is one of theirs, unknown until the file loads. A
	 * subfolder's name is the member's own, so it does not fold.
	 * @param {object} level - The scan level.
	 * @param {string} name - The name asked.
	 * @returns {boolean} Whether it folds onto a listed file's name.
	 * @private
	 */
	#foldsToListedName(level, name) {
		const folded = foldNameText(name);
		const folders = level.folders;
		if (level.names == null) return false;
		for (const listed of setValues(level.names)) {
			if (listed === name) continue;
			if (folders != null && MapMethods.has(folders, listed)) continue;
			if (folded === foldNameText(listed)) return true;
		}
		return false;
	}

	/**
	 * The scan level one entry record of a folder's scan stands for: the same shape {@link #unloadedScanLevel}
	 * answers for a wrapper, built from the record's own fields — `joined` when a file's exports join the folder the
	 * record names, and the node's api path with it, which the refusal's message names when the write lands beneath.
	 *
	 * @param {object|null} record - The entry record: `names`, `sole`, `self`, `joined` and `folders`.
	 * @param {string|null} [node=null] - The entry's api path.
	 * @returns {object} The scan level.
	 * @private
	 */
	#levelOfRecord(record, node = null) {
		if (record == null) return { unknown: true, node };
		return {
			unknown: false,
			names: record.names,
			folders: record.folders,
			sole: record.sole ?? null,
			joined: record.self === true || record.joined === true,
			node
		};
	}

	/**
	 * Fold the changes waiting on a node into the scan level the read question reads (#2379): a member code wrote onto
	 * the node while it waited is one of its members, and one it removed is gone — the waiting changes' own record is
	 * what says so, so the question asks no second list. The level is copied; the scan the build handed the wrapper is
	 * not touched.
	 *
	 * @param {object} level - The scan level to fold into.
	 * @param {Array<object>|null} pendingChanges - The changes waiting on the node, as its wrapper queues them.
	 * @returns {object} The level with the waiting changes folded in.
	 * @private
	 */
	#foldWaitingWrites(level, pendingChanges) {
		if (pendingChanges == null || pendingChanges.length === 0) return level;
		let folded = level;
		for (let at = 0; at < pendingChanges.length; at++) {
			const change = pendingChanges[at];
			if (change == null || typeof change.prop !== "string") continue;
			folded = this.#foldWaitingChange(folded, change.chain ?? [], change.prop, change.op === "deleteProperty");
		}
		return folded;
	}

	/**
	 * Fold one waiting change into one scan level: the change's chain walks down the levels the scan already knows
	 * (a subfolder entry, or a member code wrote there), and the member it names is added to the level it lands on,
	 * or taken off it when the change removes one.
	 *
	 * @param {object} level - The scan level to fold into.
	 * @param {Array<string>} chain - The member's path below the node, as the change queued it.
	 * @param {string} prop - The member the change names.
	 * @param {boolean} removed - Whether the change removes the member.
	 * @returns {object} The level with the change folded in.
	 * @private
	 */
	#foldWaitingChange(level, chain, prop, removed) {
		if (chain.length > 0) {
			const name = chain[0];
			const rest = copyList(chain, 1);
			if (level.unknown === true) {
				const known = mapFrom(mapEntriesToArray(level.known));
				const child = MapMethods.get(known, name) ?? { unknown: true, node: null };
				MapMethods.set(known, name, this.#foldWaitingChange(child, rest, prop, removed));
				return { unknown: true, known, node: level.node ?? null };
			}
			const folders = mapFrom(mapEntriesToArray(level.folders));
			const known = mapFrom(mapEntriesToArray(level.known));
			if (MapMethods.has(folders, name)) {
				const child = this.#levelOfRecord(MapMethods.get(folders, name), null);
				MapMethods.set(folders, name, this.#foldWaitingChange(child, rest, prop, removed));
			} else {
				const child = MapMethods.get(known, name) ?? { unknown: true, node: null };
				MapMethods.set(known, name, this.#foldWaitingChange(child, rest, prop, removed));
			}
			return { ...level, folders, known };
		}
		if (level.unknown === true) {
			const known = mapFrom(mapEntriesToArray(level.known));
			if (removed) MapMethods.delete(known, prop);
			else MapMethods.set(known, prop, MapMethods.get(known, prop) ?? { unknown: true, node: null });
			return { unknown: true, known, node: level.node ?? null };
		}
		const names = setFrom(setToArray(level.names));
		const folders = mapFrom(mapEntriesToArray(level.folders));
		const known = mapFrom(mapEntriesToArray(level.known));
		if (removed) {
			SetMethods.delete(names, prop);
			MapMethods.delete(folders, prop);
			MapMethods.delete(known, prop);
		} else if (!MapMethods.has(folders, prop)) {
			MapMethods.set(known, prop, MapMethods.get(known, prop) ?? { unknown: true, node: null });
		}
		return { ...level, names, folders, known };
	}

	/**
	 * The changes waiting on the node at an api path, from the stand-ins the reads handed out: a write through a
	 * stand-in of a node that has not loaded queues there, and the read question reads the node's members from the
	 * same record (#2379). Null when nothing waits on the node.
	 *
	 * @param {string} apiPath - The node's api path.
	 * @returns {Array<object>|null} The waiting changes, or null.
	 * @private
	 */
	#waitingChangesFor(apiPath) {
		return unifiedWrapperOwn.waitingChangesAt(this.slothlet, apiPath);
	}

	/**
	 * What a folder node's own scan says about the files its tree holds, for the privacy question a takeover of it
	 * asks under the folder scope (#2379): whether the tree lists any file at all, and whether every file it lists
	 * sits in the caller's own folder. A file in another folder may hold a private member of that folder, which the
	 * takeover would take over unseen, so the question waits for the load unless nothing of the kind can be there.
	 *
	 * @param {object} wrapper - The node's wrapper.
	 * @param {string|null} callerFilePath - The caller's source file.
	 * @returns {object|null} `{ any, onlyCaller }`, or null when the node holds no folder scan.
	 * @private
	 */
	#folderPrivacyOfWrapper(wrapper, callerFilePath) {
		const internal = wrapper?.____slothletInternal;
		if (internal == null || internal.entryFolders == null) return null;
		const dir = internal.filePath ?? null;
		const files = [];
		if (internal.memberNames != null) {
			for (const name of setValues(internal.memberNames)) {
				if (MapMethods.has(internal.entryFolders, name)) continue;
				listPush(files, name);
			}
		}
		if (internal.soleEntry != null) listPush(files, internal.soleEntry);
		const beside = internal.selfFile === true || internal.joinedFile === true;
		return this.#folderPrivacyOfScan(files, internal.entryFolders, dir, beside, callerFilePath);
	}

	/**
	 * What one entry record of a folder's scan says about the files the folder it names holds, for the privacy
	 * question a takeover of it asks under the folder scope (#2379) — the same answer {@link #folderPrivacyOfWrapper}
	 * gives for a wrapper, built from the record's own fields. The record's directory comes with the scan; a record
	 * the scan was handed without one answers a tree whose files may sit outside the caller's own folder.
	 *
	 * @param {object} record - The entry record: `names`, `sole`, `self`, `joined`, `folders` and `path`.
	 * @param {string|null} callerFilePath - The caller's source file.
	 * @returns {object} `{ any, onlyCaller }`.
	 * @private
	 */
	#folderPrivacyOfRecord(record, callerFilePath) {
		if (record == null) return { any: true, onlyCaller: false };
		const dir = record.path ?? null;
		const files = [];
		if (record.names != null) {
			for (const recordName of setValues(record.names)) {
				if (record.folders != null && MapMethods.has(record.folders, recordName)) continue;
				listPush(files, recordName);
			}
		}
		if (record.sole != null) listPush(files, record.sole);
		const beside = record.self === true || record.joined === true;
		return this.#folderPrivacyOfScan(files, record.folders, dir, beside, callerFilePath);
	}

	/**
	 * The privacy answer for one folder's own scan: the files the folder itself holds, the files its tree holds, and
	 * the folders they sit in. A folder's own files sit in the folder's directory; a file beside it (the folder's own
	 * module, or one whose exports join it) sits in the folder's parent; a subfolder's files sit in that subfolder's
	 * own directory, which its record carries.
	 *
	 * @param {string[]} files - The file names the folder itself holds.
	 * @param {Map<string, object>|null} folders - The folder's own subfolder records.
	 * @param {string|null} dir - The directory the folder's own files sit in.
	 * @param {boolean} beside - Whether a file's exports join the folder from beside it.
	 * @param {string|null} callerFilePath - The caller's source file.
	 * @returns {object} `{ any, onlyCaller }`.
	 * @private
	 */
	#folderPrivacyOfScan(files, folders, dir, beside, callerFilePath) {
		const callerDir = callerFilePath != null ? fileParts(callerFilePath).dir : null;
		const besideDir = dir != null ? fileParts(dir).dir : null;
		let any = files.length > 0 || beside === true;
		// A file the caller's own folder cannot see into is one the question may turn on; a file whose folder is
		// unknown may sit anywhere, so it counts against the caller's own too.
		let onlyCaller =
			(files.length === 0 || (dir != null && dir === callerDir)) && (!beside || (besideDir != null && besideDir === callerDir));
		if (folders != null) {
			for (const record of mapValues(folders)) {
				const child = this.#folderPrivacyOfRecord(record, callerFilePath);
				any = any || child.any;
				onlyCaller = onlyCaller && child.onlyCaller;
			}
		}
		return { any, onlyCaller };
	}

	/**
	 * Hold a write over a node to the access of every member the node holds, at any depth: each to the read gate, as
	 * reading it would be decided (a function's too, which the read rules decide whether or not reads of data are gated).
	 * Namespaces and object members of data are walked, not checked, as reading one is traversal. A member held as an
	 * accessor is not followed, as no read gate runs its getter, but the accessor itself is held to the read of it, as a
	 * write to it is (#1472). A node holding a data value is held to the members of it the read gate gates
	 * ({@link ApiManager#assertDataValueMembers}). What the walk cannot see (a lazy node not loaded yet) is taken from
	 * the ownership registry: every recorded function or data value beneath the path. Costs nothing for a leaf.
	 *
	 * @param {string} targetPath - The node's api path.
	 * @param {*} node - The node, as the live tree holds it.
	 * @param {string|null} filePath - The node's source file.
	 * @param {function(string, ?string, boolean=, boolean=): void} check - Refuses one member, by its path, source file, whether
	 *   it is new, and whether it is data (held to the read rules only while read gating is on).
	 * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight: what it registered for
	 *   itself is new, not a member the write takes over (see {@link ApiManager#ownsPath}).
	 * @param {function(string, object): void} [refuseUnloaded=null] - Refuses a node of the walk that has not loaded
	 *   yet, by its api path and its wrapper: the walk cannot see its members, so the change takes them over without
	 *   seeing them (#2379). The write check hands one that asks the read gate the same question the target is asked,
	 *   with the scan the wrapper holds and the file the privacy question reads.
	 * @returns {void}
	 * @throws {SlothletError} `PERMISSION_DENIED` for the first member the module would be refused.
	 * @private
	 */
	#assertMembersBeneath(targetPath, node, filePath, check, inFlight = null, refuseUnloaded = null) {
		if (node === null || (typeof node !== "object" && typeof node !== "function")) return;
		if (typeof node !== "function") {
			const nodeWrapper = resolveWrapper(node);
			if (nodeWrapper !== null && this.#holdsDataValue(nodeWrapper)) {
				// A node holding a data value (a Buffer, a typed array, a Date, a Map, an instance) is read whole as a value,
				// but a member a class instance behind it holds is read through the node's gate and a deny names it for reads
				// (#1472): the change takes it over, so each is held to the read of it, as a write to the member itself is. A
				// terminal data value holds no gated member beneath it (see #assertDataValueMembers).
				this.#assertDataValueMembers(targetPath, nodeWrapper, filePath, check);
				return;
			}
			if (nodeWrapper === null && !Arrays.isArray(node) && !this.#isPlainObject(node)) {
				// A data value held as a plain value (an instance inside an object a node holds) is read whole as a value
				// too, and the change takes the value itself over, so it is held to the read of it (#1472). Only a member a
				// class instance behind it holds is walked; a terminal data value's members are the language's and its own
				// internals, and a data value nested one level down stays as it was (a known limit). A proxy is
				// introspected by none of it: asking what it holds runs its traps, which are module code.
				if (!util.types.isProxy(node)) this.#assertDataValueMembers(targetPath, node, filePath, check);
				return;
			}
		}
		const seen = new Set();
		const visited = new WeakSet();
		const walk = (path, current, currentFile) => {
			const raw = resolveWrapper(current);
			const holder = raw ?? current;
			if (WeakSetMethods.has(visited, holder)) return;
			WeakSetMethods.add(visited, holder);
			// A node that has not loaded yet holds members no walk can see, and the change takes every one of them over:
			// the unloaded question the write check asks for its target is asked for the node itself (#2379). The walk
			// returns: nothing of the node is visible to walk, and the gate decides from the rules alone. A name a node
			// that HAS loaded scans but does not hold is a member gone from the tree (#1539) — the scan stands in for a
			// load that can never happen, and it takes over nothing.
			if (raw !== null && refuseUnloaded !== null && this.#isUnloadedWrapper(raw)) {
				refuseUnloaded(path, raw);
				return;
			}
			if (raw) currentFile = raw.____slothletInternal.filePath ?? currentFile;
			const holders = raw ? [raw, raw.____slothletInternal.impl] : [current];
			const isFunction = typeof current === "function";
			const keys = new Set();
			for (let h = 0; h < holders.length; h++) {
				const own = holders[h];
				if (own === null || (typeof own !== "object" && typeof own !== "function")) continue;
				for (let ofIndex = 0, ofList = Reflect.ownKeys(own); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (typeof key !== "string" || isFrameworkReservedKey(key)) continue;
					// A marker the framework stamped on a callable it built (a routine stack) is the framework's, installed by
					// the framework whoever's write the stack takes in, never a member that write takes over.
					if (isFrameworkRoutineMarker(own, key)) continue;
					if (isFunction && SetMethods.has(FUNCTION_OWN_KEYS, key)) continue;
					if (Arrays.isArray(own) && key === "length") continue;
					SetMethods.add(keys, key);
				}
			}
			for (const key of setValues(keys)) {
				const { found, value, accessor } = this.#rawMember(current, key);
				if (!found) {
					// A member held as an accessor takes over no value the walk can read, but the change takes the accessor
					// itself over: it is held to the read of it, as a write to it is (#1472). A member a proxy answers for is
					// held by no descriptor the walk can see, as unknown here as an accessor's value is, and stays as it was.
					if (accessor && this.#accessorHeld(holders, key, current)) check(`${path}.${key}`, currentFile, false, true);
					continue;
				}
				const childPath = `${path}.${key}`;
				SetMethods.add(seen, childPath);
				let child = value;
				const dispatch = versionDispatcherRecord(child);
				if (dispatch) child = nodeBehind(unwrapSelfView(dispatch.resolve())) ?? child;
				const childWrapper = resolveWrapper(child);
				const childFile = childWrapper?.____slothletInternal.filePath ?? currentFile;
				if (typeof child === "function") {
					check(childPath, childFile);
					walk(childPath, child, childFile);
				} else if (child === null || typeof child !== "object") {
					check(childPath, childFile, false, true);
				} else if (childWrapper !== null && this.#holdsDataValue(childWrapper)) {
					// A node holding a data value (a primitive, a Date, a Map, an instance) is read, not traversed.
					check(childPath, childFile, false, true);
				} else if (childWrapper !== null || Arrays.isArray(child) || this.#isPlainObject(child)) {
					walk(childPath, child, childFile);
				} else {
					check(childPath, childFile, false, true);
				}
			}
		};
		walk(targetPath, node, filePath);
		this.#assertRecordedBeneath(targetPath, check, inFlight, seen);
	}

	/**
	 * Hold a write to the access of every function or data value the ownership registry records beneath the path: the
	 * members the walk cannot see — a node that has not loaded yet holds members no walk can see (#2379), and a
	 * member written onto one at runtime is nowhere its scan lists — take their refusal from what the registry
	 * recorded, before the load included. A member the walk already checked is not checked twice.
	 *
	 * @param {string} targetPath - The node's api path.
	 * @param {function(string, ?string, boolean=, boolean=): void} check - Refuses one member, by its path, source file, whether
	 *   it is new, and whether it is data (held to the read rules only while read gating is on).
	 * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight: what it registered for
	 *   itself is new, not a member the write takes over (see {@link ApiManager#ownsPath}).
	 * @param {Set<string>} seen - The paths the walk checked already.
	 * @returns {void}
	 * @throws {SlothletError} `PERMISSION_DENIED` for the first recorded member the module would be refused.
	 * @private
	 */
	#assertRecordedBeneath(targetPath, check, inFlight = null, seen) {
		const ownership = this.slothlet.handlers.ownership;
		if (!ownership?.pathToModule) return;
		const prefix = `${targetPath}.`;
		for (const path of mapKeys(ownership.pathToModule)) {
			if (SetMethods.has(seen, path) || !StringMethods.startsWith(path, prefix) || !this.#recordedHeld(path, inFlight)) continue;
			const entry = ownership.getCurrentOwner(path);
			if (entry === null) continue;
			const recorded = entry.value;
			const wrapper = resolveWrapper(recorded);
			if (
				wrapper !== null
					? wrapper.____slothletInternal.isCallable || this.#holdsDataValue(wrapper)
					: recorded === null || typeof recorded !== "object"
			)
				check(path, wrapper?.____slothletInternal.filePath ?? entry.filePath ?? null, false, !wrapper?.____slothletInternal.isCallable);
		}
	}

	/**
	 * Hold a change to a value a node holds as data to the access of the members of it the read gate gates (#1472): the
	 * change takes them over, and a member it may not read it may not take over, as a write to the member itself is held
	 * to the read of it. A data value is read whole as a value, but its members are read through the node's gate: an
	 * accessor's read and a terminal data member's are decided at the member's own path, and a plain object or array
	 * member's beneath it, so each is checked as reading it would be. A public function member is read whole with the
	 * value, as the gate reads it, and is not checked. A terminal data value the change takes over (a Buffer, a typed
	 * array, a Date, a Map, a Promise, an Error) is read whole at its own path — the gate decides no separate read of a
	 * member of it — so nothing beneath it is checked; only a class instance's members are.
	 *
	 * @param {string} targetPath - The value's api path.
	 * @param {*} node - The value, as a node's wrapper holds it or as the value itself.
	 * @param {string|null} filePath - The source file of the node holding it.
	 * @param {function(string, ?string, boolean=, boolean=): void} check - Refuses one member, by its path, source file,
	 *   whether it is new, and whether it is data (held to the read rules only while read gating is on).
	 * @returns {void}
	 * @throws {SlothletError} `PERMISSION_DENIED` for the first member the module would be refused.
	 * @private
	 */
	#assertDataValueMembers(targetPath, node, filePath, check) {
		const raw = resolveWrapper(node);
		const impl = raw ? raw.____slothletInternal.impl : node;
		if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return;
		// A terminal data value (a Buffer, a typed array, a Date, a Map, a Promise, an Error, …) is read whole at its own
		// path: the read gate decides no separate read of a member of it — a member read off the view it hands is
		// decided at the value's own path (see selfDataView) — so the change takes over no gated member beneath it, and
		// its members are the language's and the value's own internals. A class instance is not terminal data: its
		// members are gated at the member's own path through the member view, and the change takes them over.
		if (isTerminalData(impl)) return;
		const childFile = raw?.____slothletInternal.filePath ?? filePath;
		const keys = new Set();
		const holders = [];
		if (raw) {
			listPush(holders, raw);
			for (let ofIndex = 0, ofList = Reflect.ownKeys(raw); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (typeof key !== "string" || isFrameworkReservedKey(key) || isFrameworkRoutineMarker(raw, key)) continue;
				SetMethods.add(keys, key);
			}
		}
		// The value's own members, and one the class behind an instance holds: its reads are decided at the member's path
		// through the node, wherever it is held. The chain stops at a language prototype (a built-in's, or
		// `Object.prototype` of any realm): its members are the language's, read as they are, and none of them is a
		// member the change takes over. A proxy answers every introspection from its traps, which are module code: what
		// it holds is as unknown here as an accessor's value is, so the chain stops at one too.
		for (
			let holder = impl, depth = 0;
			holder !== null && typeof holder === "object" && !isLanguagePrototype(holder) && !this.#isModuleProxy(holder) && depth < 64;
			holder = Reflect.getPrototypeOf(holder), depth++
		) {
			listPush(holders, holder);
			for (let ofIndex = 0, ofList = Reflect.ownKeys(holder); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (typeof key !== "string" || isFrameworkReservedKey(key) || isFrameworkRoutineMarker(holder, key)) continue;
				SetMethods.add(keys, key);
			}
		}
		for (const key of setValues(keys)) {
			const childPath = `${targetPath}.${key}`;
			const descriptor = this.#descriptorOf(holders, key);
			if (descriptor === undefined) continue;
			// A member held as an accessor is held to the read of it, as a write to it is (#1472).
			if (!("value" in descriptor)) {
				check(childPath, childFile, false, true);
				continue;
			}
			const value = descriptor.value;
			// A function member is read whole with the value, as the gate reads it, and is not checked: a module-private
			// one's read is decided at its path, and is left to a later pass (see #1472's hand-off).
			if (typeof value === "function") continue;
			// A plain object or array member is read beneath, as a member of the value is: what it holds is gated member
			// by member. A proxy is introspected by none of it: its traps are module code.
			if (
				value !== null &&
				typeof value === "object" &&
				!util.types.isProxy(value) &&
				(Arrays.isArray(value) || this.#isPlainObject(value))
			) {
				this.#assertMembersBeneath(childPath, value, childFile, check);
				continue;
			}
			check(childPath, childFile, false, true);
		}
	}

	/**
	 * Whether a member the walk found held as an accessor is held by a descriptor it can see, of the node's own holders
	 * or, on a plain object, one it inherits (#1472). A member a proxy answers for is held by no descriptor the walk
	 * can see, as unknown here as an accessor's value is (`#rawMember` decides the same), and stays unchecked as it
	 * was: no trap of a module's own proxy runs in a permission check, so a proxy holder or node answers false. Every
	 * descriptor the walk reaches here holds an accessor, since #rawMember found no value.
	 *
	 * @param {Array<*>} holders - The node's own holders, as the walk collected them.
	 * @param {string} key - The member.
	 * @param {*} node - The node, for the prototype chain a plain object inherits from.
	 * @returns {boolean} Whether a descriptor holds it.
	 * @private
	 */
	#accessorHeld(holders, key, node) {
		if (this.#isModuleProxy(node)) return false;
		for (let index = 0; index < holders.length; index++) {
			const holder = holders[index];
			if (holder === null || (typeof holder !== "object" && typeof holder !== "function")) continue;
			if (this.#isModuleProxy(holder)) return false;
			if (Reflect.getOwnPropertyDescriptor(holder, key) !== undefined) return true;
		}
		if (resolveWrapper(node) !== null || versionDispatcherRecord(node) !== null) return false;
		for (let proto = Reflect.getPrototypeOf(node); proto !== null && proto !== Objects.prototype; proto = Reflect.getPrototypeOf(proto)) {
			if (this.#isModuleProxy(proto)) break;
			if (Reflect.getOwnPropertyDescriptor(proto, key) !== undefined) return true;
		}
		return false;
	}

	/**
	 * Whether a value is a module's own proxy, whose traps are module code: `#rawMember` leaves what such a proxy holds
	 * as unknown as an accessor's value is, and a permission check consults none of it. Slothlet's own nodes and
	 * dispatchers are proxies too, and are resolved before this is asked.
	 *
	 * @param {*} value - The value.
	 * @returns {boolean} Whether it is a module's own proxy.
	 * @private
	 */
	#isModuleProxy(value) {
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
		return (
			resolveWrapper(value) === null &&
			value !== this.slothlet.api &&
			versionDispatcherRecord(value) === null &&
			!isFrameworkInternal(value) &&
			util.types.isProxy(value)
		);
	}

	/**
	 * The descriptor of a member of the holders of a data value, the first one that holds it: its own, else the class
	 * behind it (#1472). No getter or setter runs to decide it.
	 *
	 * @param {Array<*>} holders - The value's holders, as the walk collected them.
	 * @param {string} key - The member.
	 * @returns {object|undefined} The descriptor, or undefined when none of the holders holds it.
	 * @private
	 */
	#descriptorOf(holders, key) {
		for (let index = 0; index < holders.length; index++) {
			const holder = holders[index];
			if (holder === null || (typeof holder !== "object" && typeof holder !== "function")) continue;
			const descriptor = Reflect.getOwnPropertyDescriptor(holder, key);
			if (descriptor !== undefined) return descriptor;
		}
		return undefined;
	}

	/**
	 * Whether what holds a member about to be created is a value a module holds rather than a node of the api: an object
	 * reached inside a node (a prototype, an array or object inside data), a node holding a module's data object, array,
	 * or another data value, or a function or class with no members of its own as nodes. Creating a member there changes
	 * that value, so it is held to the access of the value.
	 * @param {*} holder - What holds the member, as the live tree holds it.
	 * @param {string[]} parts - Segments of the member's api path.
	 * @param {boolean} [functions=true] - Whether a function or class leaf with no members as nodes counts as a value. It
	 *   does for the access a write there needs. It does not for whose the member created there is, unless the function is
	 *   itself inside a value.
	 * @returns {boolean} True for a value.
	 * @private
	 */
	#isHeldValue(holder, parts, functions = true) {
		if (holder === null || (typeof holder !== "object" && typeof holder !== "function")) return false;
		const raw = resolveWrapper(holder);
		if (raw === null) return holder !== this.slothlet.api && versionDispatcherRecord(holder) === null;
		const internal = raw.____slothletInternal;
		if (internal.mode === "lazy" && !internal.state.materialized) return false;
		if (this.#holdsDataValue(raw)) return true;
		if (Arrays.isArray(internal.impl)) return true;
		const at = ArrayMethods.join(copyList(parts, 0, parts.length - 1), ".");
		// The node of an object code assigned keeps that mark when a module's replace takes its place: what stands is the
		// module's then, not the object.
		if (!(internal.userAssigned === true && this.#replaceStandsAt(at)) && dataReadOptions(this.slothlet, raw).dataMember(at)) return true;
		if (!internal.isCallable) return false;
		// A function is a leaf, unless what holds it is a value itself: then it is part of that value.
		if (!functions)
			return (
				parts.length > 2 &&
				this.#isHeldValue(this.#memberAt(copyList(parts, 0, parts.length - 2)).value, copyList(parts, 0, parts.length - 1), false)
			);
		for (let ofIndex = 0, ofList = Reflect.ownKeys(raw); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (typeof key === "string" && !isFrameworkReservedKey(key) && !SetMethods.has(FUNCTION_OWN_KEYS, key)) return false;
		}
		return true;
	}

	/**
	 * Whether a loaded node holds a data value of its own rather than members: its impl is a primitive or an object that
	 * is not walked as a namespace (a Date, a Map, a Set, a class instance, …). Such a node is read, so a write over it
	 * is held to the read gate at its own path. A lazy node not loaded yet, a callable, and a node whose impl is a
	 * namespace, a plain object or an array are not.
	 * @param {object} wrapper - The node's raw wrapper.
	 * @returns {boolean} True for a node holding a data value.
	 * @private
	 */
	#holdsDataValue(wrapper) {
		const internal = wrapper.____slothletInternal;
		if (internal.isCallable || (internal.mode === "lazy" && !internal.state.materialized)) return false;
		const impl = internal.impl;
		if (impl === null || impl === undefined || typeof impl === "function") return false;
		if (typeof impl !== "object") return true;
		return resolveWrapper(impl) === null && !Arrays.isArray(impl) && !this.#isPlainObject(impl);
	}

	/**
	 * Whether a value is a plain object: its prototype is `Object.prototype` (of any realm) or null.
	 * @param {object} value - The value.
	 * @returns {boolean} True for a plain object.
	 * @private
	 */
	#isPlainObject(value) {
		const proto = Reflect.getPrototypeOf(value);
		return proto === null || Reflect.getPrototypeOf(proto) === null;
	}

	/**
	 * Whether the live tree holds a member at `parts`, and the source file of the node that holds it (the member's own
	 * when it is a node), read off the nodes themselves so no read gate, view, or lazy load is involved. A path the
	 * ownership registry records is held, except what an add in flight registered for its own content where its module
	 * did not own the path before the add began. A path running through an accessor counts as held, since its getter is
	 * not run here; the member itself held as an accessor is reported as such.
	 *
	 * @param {string[]} parts - Segments of the api path.
	 * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight whose content is being
	 *   checked (see {@link ApiManager#ownsPath}).
	 * @returns {{exists: boolean, held: boolean, accessor: boolean, filePath: string|null, value: *, inherited: boolean, setter: boolean, holder: *}}
	 *   Whether the member exists (the live tree holding it, or the registry recording it), whether the live tree holds
	 *   it apart from the registry ({@link #assertWriteAccess} judges a write by that), whether it is held as an
	 *   accessor, the node's source file, the member's value, and, for a member that does not exist, whether its holder
	 *   inherits one of that name or the language reads it off the holder by itself ({@link PROTOCOL_KEYS}), and the
	 *   holder itself (undefined when the walk stopped above it).
	 * @private
	 */
	#memberAt(parts, inFlight = null) {
		let node = this.slothlet.api;
		let filePath = null;
		let exists = true;
		let holder;
		let stoppedAt = parts.length;
		let stopNode;
		for (let index = 0; index < parts.length; index++) {
			const { found, value, accessor } = this.#rawMember(node, parts[index]);
			if (accessor) return { exists: true, held: true, accessor: index === parts.length - 1, filePath, value: undefined, inherited: false };
			if (!found) {
				exists = false;
				stoppedAt = index;
				stopNode = node;
				if (index === parts.length - 1 && index > 0) {
					const raw = resolveWrapper(node);
					const holder = raw ? raw.____slothletInternal.impl : node;
					const reachable =
						holder !== null && (typeof holder === "object" || typeof holder === "function") && !util.types.isProxy(holder)
							? parts[index] in holder
							: false;
					const owned = this.#recordedHeld(ArrayMethods.join(parts, "."), inFlight);
					if (!owned && (reachable || SetMethods.has(PROTOCOL_KEYS, parts[index]))) {
						return {
							exists: false,
							held: false,
							accessor: false,
							filePath,
							value: undefined,
							inherited: true,
							setter: reachable && this.#inheritsSetter(holder, parts[index])
						};
					}
				}
				if (index === parts.length - 1 && index > 0) holder = node;
				break;
			}
			let next = value;
			const dispatch = versionDispatcherRecord(next);
			if (dispatch) next = nodeBehind(unwrapSelfView(dispatch.resolve())) ?? next;
			const wrapper = resolveWrapper(next);
			if (wrapper) filePath = wrapper.____slothletInternal.filePath ?? filePath;
			node = next;
		}
		const reached = exists;
		if (!exists) exists = this.#recordedHeld(ArrayMethods.join(parts, "."), inFlight);
		// Whether the live tree holds the member, apart from the registry: a member only the registry records is one
		// coming into being — the write that creates it stores its node after the registry already knows it — and is
		// judged as a creation, not a takeover, by the write check that asks (see {@link #assertWriteAccess}) (#1631).
		return {
			exists,
			held: reached,
			accessor: false,
			filePath,
			value: reached ? node : undefined,
			inherited: false,
			holder,
			stoppedAt,
			stopNode
		};
	}

	/**
	 * Whether a value inherits a setter for a member: a class instance holds its accessors on the prototype. What every object
	 * inherits from the language (`Object.prototype`) is not looked at.
	 *
	 * @param {object|Function} holder - The value.
	 * @param {string} key - The member.
	 * @returns {boolean} Whether the first prototype that holds `key` holds a setter for it.
	 * @private
	 */
	#inheritsSetter(holder, key) {
		for (let proto = Reflect.getPrototypeOf(holder); proto !== null && proto !== Objects.prototype; proto = Reflect.getPrototypeOf(proto)) {
			const descriptor = Reflect.getOwnPropertyDescriptor(proto, key);
			if (descriptor) return typeof descriptor.set === "function";
		}
		return false;
	}

	/**
	 * Whether the ownership registry holds a member at a path: its current owner, or, while an add is in flight, any
	 * entry other than the content that add registered for itself where its module did not own the path before it began,
	 * which is new, not a member it takes over.
	 *
	 * @param {string} at - The api path.
	 * @param {{moduleID: string, prior: Map<string, *>}|null} inFlight - An add in flight (see {@link ApiManager#ownsPath}).
	 * @returns {boolean} Whether a member is recorded there.
	 * @private
	 */
	#recordedHeld(at, inFlight) {
		const ownership = this.slothlet.handlers.ownership;
		return inFlight === null
			? ownership.getCurrentOwner(at) !== null
			: ArrayMethods.some(
					ownership.getPathHistory(at),
					(entry) => String(entry.moduleID) !== inFlight.moduleID || MapMethods.has(inFlight.prior, at)
				);
	}

	/**
	 * Who owns what a module's write at `parts` stores: the module that owns the member already there, or, for a member
	 * that does not exist yet, the writing module, which creates it, wherever the write lands: on a node of its own, or
	 * on another module's node through a write rule granting it or with permissions off. Replacing another module's
	 * member transfers nothing, and neither does adding a key inside a value another module holds (an element of its
	 * array, a key of its data object): that key is part of the value. Modules mounted at the same point share what is
	 * under it, the creator's member included.
	 * A node built for an object or function the write stores is attributed to that owner, and a member it creates is
	 * recorded for it once written ({@link ApiManager#recordCreated}).
	 *
	 * @param {string[]} parts - Segments of the api path written.
	 * @param {object|null} writer - The executing module's wrapper, or null for host code.
	 * @returns {{owner: string, created: boolean}|null} The owning moduleID and whether the write creates the member;
	 *   null for host code, a writer with no recorded owner, the framework's own roots, and an unowned member.
	 * @public
	 *
	 * @example
	 * const placed = apiManager.writeOwnerOf(["p", "counter"], writer); // { owner: "B", created: true }
	 */
	writeOwnerOf(parts, writer) {
		const ownership = this.slothlet.handlers.ownership;
		if (!writer || !ownership || parts.length === 0 || SetMethods.has(FRAMEWORK_ROOT_SEGMENTS, parts[0])) return null;
		const existing = ownership.getCurrentOwner(ArrayMethods.join(parts, "."));
		if (existing !== null) return { owner: existing.moduleID, created: false };
		// A member created on another module's node, through a write rule granting it or with permissions off, is the
		// creator's as one created on its own node is: its code runs as the creator, and while ownership is enforced the
		// node's module replaces or deletes it only where a rule lets it (#1736). A key added inside a value another
		// module holds (an element of its array, a key of its data object) changes that value, and stays part of it.
		const at = this.#memberAt(parts);
		// A member a full-isolation run deleted is gone in the run, though the tree it reads still holds it.
		if (at.exists && unifiedWrapperOwn.runCreatedOwner(this.slothlet, ArrayMethods.join(parts, ".")) !== null) return null;
		// A creation at the top of the api is a module's only where it already owns the path (#2281, as next's
		// write rule reads it): the root's placement records a member an assignment on self places itself (source
		// hot-reload), and that record keeps the module's entry when the host deletes the member. Below the top, a
		// creation on another module's node is the creator's (#1736).
		if (parts.length === 1 && !this.ownsPath(parts, writer)) return null;
		// A function that is a leaf is a node of the api, and what is created on it is its creator's. A function inside a
		// module's data object is part of that object, as every key of it is.
		if (at.holder !== undefined && this.#isHeldValue(at.holder, parts, false) && !this.ownsPath(parts, writer)) return null;
		const callerPath = String(writer.____slothletInternal?.apiPath ?? "");
		const owner = callerPath ? (ownership.getCurrentOwner(callerPath)?.moduleID ?? null) : null;
		return owner === null ? null : { owner, created: true };
	}

	/**
	 * Who owns a member the host creates at `parts`: the root module, as it owns the members it loads, when nothing
	 * owns the path yet and the member does not exist. Null for the framework's own roots, a member that exists or has an
	 * owner, and an instance with no ownership registry.
	 *
	 * @param {string[]} parts - Segments of the api path written.
	 * @returns {{owner: string, created: boolean}|null} The root module and `created: true`, or null.
	 * @public
	 *
	 * @example
	 * const placed = apiManager.hostWriteOwnerOf(["hostFn"]); // { owner: "base_…", created: true }
	 */
	hostWriteOwnerOf(parts) {
		const ownership = this.slothlet.handlers.ownership;
		const owner = this.slothlet.baseModuleID ?? null;
		if (!ownership || owner === null || parts.length === 0 || SetMethods.has(FRAMEWORK_ROOT_SEGMENTS, parts[0])) return null;
		if (ownership.getCurrentOwner(ArrayMethods.join(parts, ".")) !== null || this.#memberAt(parts).exists) return null;
		// A write inside a module's owned subtree places the member for that subtree's module: the ancestor's
		// module keeps owning what is created beneath it, so the host records no owner of its own here — an
		// entry at the placed member would refuse the subtree's module its own writes beneath it (#1710).
		for (let depth = 1; depth < parts.length; depth++) {
			const ancestor = ownership.getCurrentOwner(ArrayMethods.join(copyList(parts, 0, depth), "."));
			if (ancestor !== null && ancestor.moduleID !== owner) return null;
		}
		return { owner, created: true };
	}

	/**
	 * Record the module that created a member at `parts` as its owner, once the write that created it stood: plain
	 * JavaScript's creator owns what it creates. The entry is an ordinary ownership entry, so removing the module
	 * removes the member with its other paths, and the owner grant, module privacy, and the write rules read it as they
	 * read a loaded member's. A node the write built for an object or function registered it already, for the same
	 * module ({@link ApiManager#writeOwnerOf}); the entry is marked as created either way. A reload keeps the member
	 * and this entry with it (see {@link ApiManager#keepCreatedOwners}).
	 *
	 * @param {string[]} parts - Segments of the api path created.
	 * @param {string} moduleID - The creating module.
	 * @param {*} value - The value written: recorded for a primitive, which no node stands for.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * apiManager.recordCreated(["p", "counter"], "B", 1);
	 */
	recordCreated(parts, moduleID, value, beneath = false) {
		const ownership = this.slothlet.handlers.ownership;
		const apiPath = ArrayMethods.join(parts, ".");
		if (!ownership || !this.#memberAt(parts).exists) {
			return;
		}
		// A node stored at a new key is an alias of that node, which keeps its own owner: nothing new is created (#625).
		if (value !== null && (typeof value === "object" || typeof value === "function")) {
			const stored = unwrapSelfView(value);
			if (resolveWrapper(stored) !== null || versionDispatcherRecord(stored) !== null || util.types.isProxy(stored)) return;
		}
		const wrapped = value !== null && (typeof value === "object" || typeof value === "function");
		this.#registerCreated(moduleID, apiPath, wrapped && typeof value !== "function" ? undefined : value, beneath);
		// What a created object holds is created with it, as what a loaded object holds is loaded with it.
		if (wrapped && typeof value === "object" && !Arrays.isArray(value)) this.#recordCreatedMembers(value, moduleID, apiPath, new WeakSet());
	}

	/**
	 * Make one write to a node as the module that owns what it places: the nodes built for the value are registered to
	 * that module, not to the node's own. A write a module makes ({@link unified-wrapper/rules}` placingTrap`) and a
	 * write that carries a member into a tree at runtime ({@link ApiManager#carryRuntimeMembers},
	 * {@link ApiManager#carryRunWrites}) all place through here, so a member another module owns stands as its owner's
	 * in the tree too (#1736).
	 *
	 * @param {object} node - The node written: a wrapper or its proxy, or an api root, which has none.
	 * @param {string|null} owner - The owner of what is placed; null leaves it to the node.
	 * @param {function(): *} write - The write; synchronous.
	 * @param {boolean} [createsMember=false] - Whether the write creates the member it places: a wrap-on-set inside
	 *   the write carries it on the construction event, so the ownership subscriber registers nothing beside the
	 *   created record the caller makes for the write (#1736).
	 * @returns {*} What `write` returns.
	 * @internal
	 *
	 * @example
	 * apiManager.placeAs(parent, "C", () => (parent[key] = value));
	 */
	placeAs(node, owner, write, createsMember = false) {
		const internal = owner === null ? null : (resolveWrapper(node)?.____slothletInternal ?? null);
		if (internal === null) return write();
		const prior = internal.adoptOwner;
		internal.adoptOwner = owner;
		// Whether this write creates the member it places: a wrap-on-set inside the write carries it on the
		// construction event, so the ownership subscriber makes ONE record for the write — the set path's own
		// created record — and registers nothing beside it (#1736). Cleared with the write, like adoptOwner.
		const priorCreates = internal.createsMember === true;
		if (createsMember) internal.createsMember = true;
		try {
			return write();
		} finally {
			internal.adoptOwner = prior;
			internal.createsMember = priorCreates || undefined;
		}
	}

	/**
	 * Keep, after a full reload, the owner a module had for the members it created at runtime that the reload keeps
	 * (#707): each `created` ownership entry the replaced tree's ownership held at one of `paths`, or below one, is
	 * registered again, so the member stays its creator's as it was before the reload. A lazy node that has not loaded
	 * yet holds its kept members until it does, and their owner is recorded now. A member the tree does not hold,
	 * whose parent it does not hold either, is not recorded: the write that kept it had nothing to land on (see
	 * {@link ApiManager#buildCreatedParents}), and an owner for a path nothing stands at would take the name from
	 * whoever creates it there next (#1736).
	 *
	 * @param {object|null} fromOwnership - The replaced tree's ownership records.
	 * @param {string[]} paths - The api paths of the members the reload kept.
	 * @returns {void}
	 * @internal
	 */
	keepCreatedOwners(fromOwnership, paths) {
		// A call that passes something else where the kept paths belong must fail loudly: a silent empty list would
		// drop every creator from the reloaded tree's record, and the next reload would lose the member (#1736).
		if (!Arrays.isArray(paths)) throw new TypeError("keepCreatedOwners: paths must be a list of api paths");
		const ownership = this.slothlet.handlers.ownership;
		if (!ownership || !fromOwnership || paths.length === 0) return;
		const kept = setFrom(paths);
		const within = (apiPath) => {
			for (let end = apiPath.length; end > 0; end = StringMethods.lastIndexOf(apiPath, ".", end - 1))
				if (SetMethods.has(kept, StringMethods.slice(apiPath, 0, end))) return true;
			return false;
		};
		const records = fromOwnership.exportState().pathToModule;
		for (let index = 0; index < records.length; index++) {
			const apiPath = records[index][0];
			const history = records[index][1];
			if (typeof apiPath !== "string" || !within(apiPath)) continue;
			for (let at = 0; at < history.length; at++) {
				const entry = history[at];
				if (entry?.source !== CREATED_SOURCE || typeof entry.moduleID !== "string") continue;
				// The put-back already recorded creations it placed; the record is carried only for a member the
				// kept writes replayed (which lands with no record) or one nothing put back (#1736).
				const own = (held) => held.source === CREATED_SOURCE && held.moduleID === entry.moduleID;
				if (ArrayMethods.some(ownership.getStoredHistory(apiPath), own)) continue;
				const parts = splitText(apiPath, ".");
				// A member the tree does not hold, whose parent it does not hold either, is one the write that kept it had
				// nothing to land on (the parent the member stood on is gone): an owner for the path would hold the name
				// for nothing (#1736). A member under a lazy node that has not loaded is kept: the node stands.
				if (parts.length > 1 && !this.#memberAt(parts).exists && !this.#memberAt(copyList(parts, 0, parts.length - 1)).exists) {
					continue;
				}
				// What the replaced tree's record showed BELOW the creation: the carried record goes above the topmost of
				// those the reloaded stack holds, beneath everything above them (#1736).
				const beneath = at > 0 ? mapList(copyList(history, 0, at), beneathMarkOf) : [];
				const carried = ownership.register({
					moduleID: entry.moduleID,
					apiPath,
					value: entry.value,
					source: CREATED_SOURCE,
					// The kept record is a member module code created at runtime: data, as it closed before the reload (#1464).
					kind: "data",
					beneath,
					collisionMode: "merge"
				});
				// A record a replace had taken off the api stays off it: the replacing module is still there. Only this
				// record is marked: what stands at the path now may be a third module's.
				if (carried !== null && entry.shadowedBy) carried.shadowedBy = copyList(entry.shadowedBy);
			}
		}
	}

	/**
	 * Build the parents a creation stands under, for no module: containers built only to hold something are no one's,
	 * as a fresh add's pre-existing parents stand (see {@link ApiManager#buildCreatedParents}).
	 * @param {object} root - The tree to build in.
	 * @param {string[]} parts - The creation's path segments.
	 * @returns {object|null} The parent node built, or null when one could not be.
	 * @private
	 */
	#buildCreationParents(root, parts) {
		try {
			return this.ensureParentPath(root, parts, { moduleID: null, sourceFolder: null });
		} catch {
			// A parent that cannot be built (a member of the name that is no node) leaves the write nothing to land
			// on: its owner is not recorded either (see {@link ApiManager#keepCreatedOwners}).
			return null;
		}
	}

	/**
	 * Put back the members the record says were created at runtime and the kept writes no longer carry (the reload
	 * after the one that replayed them): the member is read off the old tree at its path, the parents are built for no
	 * module (see {@link ApiManager#buildCreatedParents}), and the member is placed with its creator as the owner, as
	 * the write that made it was (#1736).
	 * @param {object} fromOwnership - The old registry.
	 * @param {object} fromRoot - The old tree.
	 * @param {object} toRoot - The reloaded tree.
	 * @param {string[]} paths - The record's paths and the kept writes' paths.
	 * @param {string[]} carried - The paths the kept writes carry; those are left to the replay.
	 * @returns {void}
	 * @public
	 */
	putCreatedBack(fromOwnership, fromRoot, toRoot, paths, carried = []) {
		const replayed = setFrom(carried);
		// The nodes members stand on, by path: many members stand on one, and each is looked up once per tree. A
		// placement can change what stands, so it empties the reloaded tree's.
		const holders = new Map();
		const standingParents = new Map();
		for (let index = 0; index < paths.length; index++) {
			const path = paths[index];
			if (SetMethods.has(replayed, path)) {
				continue;
			}
			const parts = splitText(path, ".");
			if (parts.length < 2) {
				continue;
			}
			const creator = fromOwnership.creatorOf?.(path) ?? null;
			if (creator === null) {
				continue;
			}
			// What the replaced tree's record showed BELOW the creation: the put-back goes above the topmost of those
			// the reloaded stack holds (an older member of the path that re-lands with its module's reload), beneath
			// everything above them (#1736).
			const history = fromOwnership.getStoredHistory?.(path) ?? [];
			// Only the creation itself goes back: where another module's add stands over it, the old tree holds that
			// module's node, and the reload's replay of the add is what stands.
			if (fromOwnership.getCurrentOwner(path)?.moduleID !== creator) continue;
			let creatorAt = -1;
			for (let at = history.length - 1; at >= 0; at -= 1) {
				if (history[at]?.source === CREATED_SOURCE && history[at]?.moduleID === creator) {
					creatorAt = at;
					break;
				}
			}
			const beneath = creatorAt > 0 ? mapList(copyList(history, 0, creatorAt), (entry) => `${entry.moduleID}/${entry.source}`) : [];
			// The member's holder on the old tree, and the member by its descriptor: nobody runs a getter (#1736).
			const parentPath = StringMethods.slice(path, 0, StringMethods.lastIndexOf(path, "."));
			let holder = MapMethods.get(holders, parentPath);
			if (holder === undefined) {
				holder = fromRoot;
				for (let step = 0; step < parts.length - 1 && holder !== null && holder !== undefined; step++) holder = holder[parts[step]];
				MapMethods.set(holders, parentPath, holder ?? null);
			}
			// Only an object or a function holds members: a plain value written over a created object leaves the records
			// of that object's members behind, with nothing of theirs on the value to read.
			if (holder === null || holder === undefined || (typeof holder !== "object" && typeof holder !== "function")) {
				continue;
			}
			const key = parts[parts.length - 1];
			// Read off the node itself: its proxy asks who reads for every member. An accessor is taken as the node shows it.
			const raw = resolveWrapper(holder);
			const impl = raw?.____slothletInternal?.impl;
			let descriptor = Reflect.getOwnPropertyDescriptor(raw ?? holder, key);
			if (descriptor === undefined && impl !== null && (typeof impl === "object" || typeof impl === "function"))
				descriptor = Reflect.getOwnPropertyDescriptor(impl, key);
			if (raw !== null && descriptor !== undefined && !("value" in descriptor))
				descriptor = Reflect.getOwnPropertyDescriptor(holder, key) ?? descriptor;
			if (descriptor === undefined) {
				continue;
			}
			// A member of an object that is back already came with it: only its record is missing.
			if ("value" in descriptor) {
				let on = MapMethods.get(standingParents, parentPath);
				if (on === undefined) {
					const found = this.#memberAt(copyList(parts, 0, parts.length - 1));
					if (found.held && !found.accessor) MapMethods.set(standingParents, parentPath, (on = found.value));
				}
				const standing = on === undefined ? null : this.#rawMember(on, key);
				if (standing !== null && standing.found && Objects.is(standing.value, nodeBehind(unwrapSelfView(descriptor.value)))) {
					const recorded = this.slothlet.handlers.ownership.getStoredHistory(path);
					if (beneath.length > 0 || recorded.length !== 1 || recorded[0].source !== CREATED_SOURCE || recorded[0].moduleID !== creator)
						this.recordCreated(parts, creator, descriptor.value, beneath);
					continue;
				}
			}
			const parent = this.#buildCreationParents(toRoot, parts);
			if (parent === null || parent === undefined) {
				continue;
			}
			// The framework places the member (its record is written here, not by the placement): a creation put back
			// goes beneath a contribution made over it since (#1736), and an accessor is defined by its descriptor,
			// never read.
			MapMethods.clear(standingParents);
			const accessor = descriptor.get !== undefined || descriptor.set !== undefined;
			if (accessor) frameworkWrite(parent, () => Reflect.defineProperty(parent, key, descriptor));
			else frameworkWrite(parent, () => (parent[key] = unwrapSelfView(descriptor.value)));
			this.recordCreated(parts, creator, accessor ? undefined : descriptor.value, beneath);
		}
	}

	/**
	 * Build, on a reloaded tree, the parent a member's write needs to land on when the module that held the parent is
	 * gone (#1736): the write that keeps a member a module created at runtime writes it back at its path, and where
	 * the reloaded tree holds no parent for it, the write has nothing to land on, so the member is lost. The parent is
	 * built as an add builds one (see {@link ApiManager#ensureParentPath}), for the member's creator, so the member
	 * stands and its owner is recorded for one that stands (see {@link ApiManager#keepCreatedOwners}).
	 *
	 * @param {object|null} fromOwnership - The replaced tree's ownership records.
	 * @param {object} root - The reloaded tree's root.
	 * @param {string[]} paths - The api paths of the members the reload keeps (see {@link ApiManager#keepCreatedOwners}).
	 * @param {string[]} [carried=[]] - The paths the kept writes carry, which are replayed before anything is put back.
	 * @returns {void}
	 * @internal
	 *
	 * @example
	 * apiManager.buildCreatedParents(oldOwnership, api, keptPaths);
	 */
	buildCreatedParents(fromOwnership, root, paths, carried = []) {
		const ownership = this.slothlet.handlers.ownership;
		if (!ownership || !fromOwnership || paths.length === 0) return;
		// Many members stand on one parent: it is built once.
		const built = new Set();
		const listed = setFrom(paths);
		const replayed = setFrom(carried);
		for (let index = 0; index < paths.length; index++) {
			const parentPath = StringMethods.slice(paths[index], 0, StringMethods.lastIndexOf(paths[index], "."));
			if (SetMethods.has(built, parentPath)) continue;
			// A parent that is itself a creation to put back comes with its own put-back, so a container built for it
			// would only be replaced. A kept write lands before that, so its parent is built here.
			if (!SetMethods.has(replayed, paths[index]) && SetMethods.has(listed, parentPath) && fromOwnership.creatorOf(parentPath) !== null)
				continue;
			const parts = splitText(paths[index], ".");
			if (parts.length < 2 || this.#memberAt(parts).exists) continue;
			if (fromOwnership.creatorOf(paths[index]) === null) continue;
			this.#buildCreationParents(root, parts);
			SetMethods.add(built, parentPath);
		}
	}

	/**
	 * Record one member a module's code has just created. It is on the api, so a replace that hid an earlier record of
	 * the same module's there no longer holds it: without that, the member would answer no owner, or the replacing
	 * module, though the module that wrote it again is the one that made it.
	 * @param {string} moduleID - The creating module.
	 * @param {string} apiPath - The member's path.
	 * @param {*} value - What the record holds.
	 * @param {boolean|string[]} [beneath=false] - As {@link OwnershipManager#register} takes it.
	 * @returns {void}
	 * @private
	 */
	#registerCreated(moduleID, apiPath, value, beneath = false) {
		const entry = this.slothlet.handlers.ownership.register({
			moduleID,
			apiPath,
			value,
			source: CREATED_SOURCE,
			// A member module code created at runtime is data of the value it was created with, closing as plain
			// JavaScript closes it (#1464).
			kind: "data",
			beneath,
			collisionMode: "merge"
		});
		if (entry !== null) delete entry.shadowedBy;
	}

	/**
	 * Forget what was recorded as created below a path where a removed module's replace stood, and that the tree no
	 * longer holds: it stood on the removed module's node. What the tree still holds there keeps its record.
	 * @param {Set<string>} replacedPaths - Where the removed module's replace stood, asked before its records went.
	 * @returns {void}
	 * @private
	 */
	#forgetGoneCreations(replacedPaths) {
		if (SetMethods.size(replacedPaths) === 0) return;
		for (let index = 0, made = this.slothlet.handlers.ownership.createdPaths(); index < made.length; index++) {
			// Every creation on record passes here on each removal: only one below a replaced path is split into its parts.
			let below = false;
			for (
				let end = StringMethods.lastIndexOf(made[index], ".");
				end > 0 && !below;
				end = StringMethods.lastIndexOf(made[index], ".", end - 1)
			)
				below = SetMethods.has(replacedPaths, StringMethods.slice(made[index], 0, end));
			if (!below) continue;
			const parts = splitText(made[index], ".");
			if (!this.#memberAt(parts).held) this.forgetCreated(parts, true);
		}
		// The created object itself left with the node the replace took: with another module's content standing there and
		// none of its members left, its creator has nothing at the path.
		const ownership = this.slothlet.handlers.ownership;
		for (const path of setValues(replacedPaths)) {
			const history = ownership.getStoredHistory(path);
			const standing = ownership.standingEntry(history);
			if (standing === null || standing.source === CREATED_SOURCE) continue;
			const keys = ownership.createdKeys(path);
			const gone = filterList(
				history,
				(entry) =>
					entry.source === CREATED_SOURCE &&
					entry.value === undefined &&
					!ArrayMethods.some(keys, (key) =>
						ArrayMethods.some(ownership.getStoredHistory(`${path}.${key}`), (below) => below.moduleID === entry.moduleID)
					)
			);
			for (let index = 0; index < gone.length; index++) ownership.removePath(path, gone[index].moduleID);
		}
	}

	/**
	 * Record the members a created object holds as its creator's, read off the object itself (own data members with a
	 * string key; an accessor is not run), down through the plain objects it holds, as
	 * {@link OwnershipManager#registerSubtree} records a loaded subtree.
	 *
	 * @param {object} object - The object the module created.
	 * @param {string} moduleID - The creating module.
	 * @param {string} apiPath - The object's api path.
	 * @param {WeakSet<object>} visited - Objects already walked, for a cycle.
	 * @returns {void}
	 * @private
	 */
	#recordCreatedMembers(object, moduleID, apiPath, visited) {
		if (WeakSetMethods.has(visited, object)) return;
		WeakSetMethods.add(visited, object);
		for (let ofIndex = 0, ofList = Objects.keys(object); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(object, key);
			if (!descriptor || !("value" in descriptor) || descriptor.value === undefined || isFrameworkReservedKey(key)) continue;
			const member = descriptor.value;
			const memberPath = `${apiPath}.${key}`;
			const isObject = member !== null && typeof member === "object";
			this.#registerCreated(moduleID, memberPath, isObject || typeof member === "function" ? undefined : member);
			if (isObject && !Arrays.isArray(member)) this.#recordCreatedMembers(member, moduleID, memberPath, visited);
		}
	}

	/**
	 * Whether what module code created is all the registry records at `parts`.
	 * @param {string[]} parts - Segments of the api path.
	 * @param {boolean} [stored=false] - Read the registry's own records, not what a run keeps for the path: a delete a
	 *   full-isolation run made is replayed into the tree it gets while the run still holds its record, which answers
	 *   the member deleted — the replay asks what the tree records, as a delete outside a run does (#1736).
	 * @returns {boolean} True when it is.
	 * @public
	 * @example
	 * apiManager.createdOnly(["p", "counter"]); // true
	 */
	createdOnly(parts, stored = false) {
		const ownership = this.slothlet.handlers.ownership;
		const apiPath = ArrayMethods.join(parts, ".");
		const history = stored ? (ownership?.getStoredHistory?.(apiPath) ?? []) : (ownership?.getPathHistory?.(apiPath) ?? []);
		return history.length > 0 && ArrayMethods.every(history, (entry) => entry.source === CREATED_SOURCE);
	}

	/**
	 * Drop the record of a member module code created at runtime once it is deleted: nothing is left to own, and a module
	 * that creates the member anew creates it as its own. A member anything else contributed to keeps its record, as a
	 * loaded member deleted at runtime does.
	 *
	 * @param {string[]} parts - Segments of the api path deleted.
	 * @param {boolean} [stored=false] - Ask the registry's own records, as {@link ApiManager#createdOnly} does.
	 * @returns {void}
	 * @public
	 *
	 * @example
	 * apiManager.forgetCreated(["p", "counter"]);
	 */
	forgetCreated(parts, stored = false) {
		const ownership = this.slothlet.handlers.ownership;
		if (!ownership || !this.createdOnly(parts, stored)) return;
		ownership.forgetPath(ArrayMethods.join(parts, "."));
	}

	/**
	 * Whether module writes are held to the ownership rule at all: only while the permission system is on. With no
	 * permissions, nothing restricts where a module writes.
	 *
	 * @returns {boolean} Whether the ownership rule applies now.
	 * @public
	 *
	 * @example
	 * if (apiManager.ownershipEnforced()) apiManager.assertOwnedWrite(parts, writer);
	 */
	ownershipEnforced() {
		const permissionManager = this.slothlet.handlers?.permissionManager;
		// An instance that shut down with the system on keeps holding module writes to it: a module no longer mounted
		// owns nothing, so what it kept a view of stays as it could not write it.
		return permissionManager?.isEnabled?.() === true || permissionManager?.wasOnAtShutdown?.() === true;
	}

	/**
	 * Whether the framework's own namespace, root functions, and keys on api nodes are kept from module code now:
	 * unless the permission system is disabled (`mode: "disabled"`), with no permissions config included.
	 *
	 * @returns {boolean} Whether the built-in write rules apply.
	 * @public
	 *
	 * @example
	 * if (apiManager.frameworkProtected()) apiManager.assertOwnedWrite(parts, writer);
	 */
	frameworkProtected() {
		return this.slothlet.handlers?.permissionManager?.mode?.() !== "disabled";
	}

	/**
	 * Whether a write at `parts` is checked now: every write while the permission system is on, only a write to the
	 * framework's own (what a built-in write rule covers) while it is off, none while it is disabled.
	 *
	 * @param {string[]} parts - Segments of the api path written.
	 * @returns {boolean} Whether the write is checked.
	 * @public
	 *
	 * @example
	 * apiManager.writeChecked(["victim", "v", "____state"]); // true unless permissions are disabled
	 */
	writeChecked(parts) {
		if (this.ownershipEnforced()) return true;
		return this.frameworkProtected() && this.slothlet.handlers.permissionManager.coversWrite(ArrayMethods.join(parts, "."));
	}

	/**
	 * Whether a module may write an api path at all: it owns the path, or a write rule grants it the write (#625).
	 * Used where a write is held to a module that read a node rather than the code running now.
	 *
	 * @param {string[]} parts - Segments of the api path.
	 * @param {object} callerWrapper - The module's wrapper.
	 * @returns {boolean} Whether the module owns the path or is granted the write.
	 * @public
	 *
	 * @example
	 * apiManager.mayWrite(["victim", "v", "note"], guestWrapper); // true when a write rule grants it
	 */
	mayWrite(parts, callerWrapper) {
		if (!this.ownershipEnforced() || this.ownsPath(parts, callerWrapper)) return true;
		const callerPath = String(callerWrapper.____slothletInternal?.apiPath ?? "");
		return this.slothlet.handlers.permissionManager.isWriteGranted(callerPath, ArrayMethods.join(parts, "."));
	}

	/**
	 * Whether a caller owns an api path: the caller's module is on the ownership stack of the path, or of its
	 * nearest registered ancestor. The
	 * base module (endpoint `"."`), a caller with no module, and code outside any module (no
	 * `callerWrapper`) own the whole tree; a module no longer mounted owns nothing. The rule {@link ApiManager#assertOwnedWrite} enforces.
	 *
	 * @param {string[]} parts - Segments of the api path.
	 * @param {object|null} callerWrapper - The module's wrapper, or null for host code.
	 * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight, which registered its
	 *   content before its writes are checked: the module it mounts, and the paths that module owned before it began.
	 *   That module's entries at any other path are the add's own content, and do not count.
	 * @returns {boolean} Whether the caller owns the path.
	 * @public
	 *
	 * @example
	 * apiManager.ownsPath(["lib", "config", "x"], configWrapper); // true for a module mounted at lib.config
	 */
	ownsPath(parts, callerWrapper, inFlight = null) {
		const ownedRoot = this.#ownedRoot(callerWrapper);
		// External code (no callerWrapper) and base-module code (endpoint "." or "") own the whole tree.
		if (ownedRoot !== null && (!ownedRoot || ownedRoot === ".")) return true;
		return this.#ownsAt(parts, String(callerWrapper?.____slothletInternal?.moduleID), ownedRoot, inFlight);
	}

	/**
	 * Whether a mounted module owns an api path, from the ownership registry.
	 *
	 * Every api path records who owns it. The path, or for a key not registered yet its nearest registered ancestor,
	 * belongs to every module on that path's ownership stack (the modules a merge stacked there among them), and to
	 * every module mounted at the same point as one of them: modules mounted at one point share it. A module mounted
	 * below another module's mount point is its own (#625). The registry records who registered each path, not where
	 * a module was mounted, so the same-point test reads the mount points.
	 *
	 * @param {string[]} parts - Segments of the api path.
	 * @param {string} moduleID - The module's id.
	 * @param {string|null} ownedRoot - The module's mount point; null when it is no longer mounted.
	 * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight (see {@link ownsPath}).
	 * @returns {boolean} Whether the module owns the path.
	 * @private
	 */
	#ownsAt(parts, moduleID, ownedRoot, inFlight = null) {
		// A module no longer mounted (removed, or gone with the instance it belonged to) owns nothing (#625).
		if (ownedRoot === null) return false;
		const ownership = this.slothlet.handlers.ownership;
		// One walk, deepest first. A path below a node fronting a module's own Proxy is the Proxy's to answer (#1627)
		// where nothing registered nearer answers first: a direct member of the node is the contributor's whatever sits
		// registered at the member's own path (a merge's colliding member included), and a deeper path with no
		// registration between it and the node is the contributor's too. Where a nearer registration sits — a member
		// the node's merge placed included, and not an entry a merge flagged a loss or a replace shadowed, which holds
		// a Proxy that is not live at the path and answers for nothing — it is the nearest registered ancestor's
		// answer, as every other walk answers (#1627). The deepest fronting node governs what it governs. The write
		// to the node itself is not below one, and keeps the whole stack.
		let generic = null;
		let nearer = false;
		for (let length = parts.length; length > 0; length--) {
			// An add in flight has registered its own content already: that is not who owned the path before it. Its
			// module's entry counts only where that module owned the path before the add began, whichever module writes
			// (a module adding under its own id included).
			const at = ArrayMethods.join(copyList(parts, 0, length), ".");
			// Nor is an entry a replace took off the api an owner: its value is live nowhere. One the add in flight took
			// off was on the api before that add began, and counts for it.
			const stack = filterList(
				ownership.getPathHistory(at),
				(entry) =>
					(!entry.shadowedBy || ArrayMethods.every(entry.shadowedBy, (id) => id === inFlight?.moduleID)) &&
					// A host-absent entry (a tombstone, #1710) is nobody's and holds nothing: it is no registration,
					// so the walk climbs past its path to the ancestor that answers for it, as for an empty stack.
					entry.absent !== true &&
					(inFlight === null || String(entry.moduleID) !== inFlight.moduleID || MapMethods.has(inFlight.prior, at))
			);
			if (length < parts.length) {
				const fronting = filterList(stack, (entry) => entry.frontsUserProxy === true && !entry.isMergeLoss);
				if (fronting.length > 0 && (nearer === false || length === parts.length - 1))
					return String(fronting[fronting.length - 1].moduleID) === moduleID;
			}
			// The nearest registered ancestor's answer, recorded and kept.
			if (stack.length === 0) continue;
			if (generic === null) {
				// Modules mounted at one point share that point's subtree only, never each other's other mounts.
				const path = ArrayMethods.join(parts, ".");
				const sharedHere = (mount) => mount !== "." && mount !== "" && (path === mount || StringMethods.startsWith(path, `${mount}.`));
				const ownMounts = filterList(ownership.getModuleMounts(moduleID), sharedHere);
				generic = ArrayMethods.some(
					stack,
					(entry) =>
						String(entry.moduleID) === moduleID ||
						ArrayMethods.some(ownership.getModuleMounts(String(entry.moduleID)), (mount) =>
							typeof ownMounts === "string" ? StringMethods.includes(ownMounts, mount) : ArrayMethods.includes(ownMounts, mount)
						)
				);
			}
			// A live entry nearer than a fronting node answers for the paths below it before the node's contributor does.
			if (nearer === false) nearer = ArrayMethods.some(stack, (entry) => !entry.isMergeLoss);
		}
		return generic ?? false;
	}

	/**
	 * Refuse module code mounting at, replacing, or removing an api path it may not write (#625): `api.add` and
	 * `api.remove` from a module are writes there, held to the ownership and write rules as any other. Host code is
	 * not checked.
	 *
	 * @param {string[]} parts - Segments of the path written.
	 * @param {object} writer - The module's wrapper ({@link selfModuleReader}).
	 * @param {{moduleID: string, prior: Map<string, *>}|null} [inFlight=null] - An add in flight whose content is
	 *   being checked (see {@link ApiManager#ownsPath}).
	 * @param {ReadonlyArray<object>} [ceilings] - The calls the writer acts under when it is code supplied to another
	 *   module's call (#597), each held to the same write; read from the code running now when omitted.
	 * @returns {void}
	 * @throws {SlothletError} `LOOSE_SET_UNATTRIBUTED` for code the live runtime cannot attribute, and what
	 *   {@link ApiManager#assertOwnedWrite} throws.
	 * @private
	 */
	#assertModuleMountWrite(parts, writer, inFlight = null, ceilings = selfModuleCeilings(this.slothlet, writer)) {
		if (!this.ownershipEnforced()) return;
		if (!writer.____slothletInternal) {
			throw new this.SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(ArrayMethods.join(parts, ".")) });
		}
		for (let ofIndex = 0, ofList = ceilings; ofIndex < ofList.length; ofIndex++) {
			const ceiling = ofList[ofIndex];
			this.assertOwnedWrite(parts, ceiling, inFlight);
		}
		this.assertOwnedWrite(parts, writer, inFlight);
		const { paths, opaque } = this.#walkReach(parts);
		// A path running through an accessor is not walked: what the getter answers is not known without running it,
		// so module code is refused there rather than written past it.
		if (opaque)
			throw new this.SlothletError("LOOSE_SET_NOT_OWNED", {
				path: segmentsOf(ArrayMethods.join(parts, ".")),
				caller: writer.____slothletInternal.apiPath
			});
		// A node reached through an alias is written where it really is, and held to its owner there.
		for (let ofIndex = 0, ofList = paths; ofIndex < ofList.length; ofIndex++) {
			const realParts = ofList[ofIndex];
			this.assertOwnedWrite(realParts, writer, inFlight);
		}
	}

	/**
	 * The member `key` a node of the live tree holds, read off the node itself rather than through its proxy, so no
	 * read gate, captured view, or lazy load is involved; an accessor is not followed (#625).
	 *
	 * @param {*} node - The node: a wrapper proxy, or a plain object.
	 * @param {string} key - The member.
	 * @returns {{found: boolean, value: *, accessor: boolean}} Whether the node holds the member as data, its value,
	 *   and whether it holds it as an accessor instead (own, or inherited by a plain object).
	 * @private
	 */
	#rawMember(node, key) {
		if (node === null || (typeof node !== "object" && typeof node !== "function"))
			return { found: false, value: undefined, accessor: false };
		const raw = resolveWrapper(node);
		// A Proxy of a module's own answers each read from its traps, which run module code: what it holds is as
		// unknown here as an accessor's value, so the walk does not look through it. Slothlet's own nodes and
		// dispatchers are proxies too, and are resolved above and below, as is the api root itself.
		if (
			!raw &&
			node !== this.slothlet.api &&
			versionDispatcherRecord(node) === null &&
			!isFrameworkInternal(node) &&
			util.types.isProxy(node)
		) {
			return { found: false, value: undefined, accessor: true };
		}
		const holders = raw ? [raw, raw.____slothletInternal.impl] : [node];
		for (let ofIndex = 0, ofList = holders; ofIndex < ofList.length; ofIndex++) {
			const holder = ofList[ofIndex];
			if (holder === null || (typeof holder !== "object" && typeof holder !== "function")) continue;
			const descriptor = Reflect.getOwnPropertyDescriptor(holder, key);
			// A view a module's read handed back, stored here, stands for the node it was built over.
			if (descriptor && "value" in descriptor) return { found: true, value: nodeBehind(unwrapSelfView(descriptor.value)), accessor: false };
			if (descriptor) return { found: false, value: undefined, accessor: true };
		}
		// A plain object a module stored can inherit the member: an inherited accessor is as unknown as an own one.
		if (!raw && versionDispatcherRecord(node) === null) {
			for (let proto = Reflect.getPrototypeOf(node); proto !== null && proto !== Objects.prototype; proto = Reflect.getPrototypeOf(proto)) {
				const descriptor = Reflect.getOwnPropertyDescriptor(proto, key);
				if (descriptor)
					return "value" in descriptor
						? { found: true, value: nodeBehind(unwrapSelfView(descriptor.value)), accessor: false }
						: { found: false, value: undefined, accessor: true };
			}
		}
		return { found: false, value: undefined, accessor: false };
	}

	/**
	 * Walk the live tree along `parts` the way a write there reaches it (#625). A node whose own api path is not the
	 * path it was reached at is another node stored there, an alias, and the rest of the path continues from where
	 * that node really is; a version dispatcher stands for the versioned node it routes to. Each such real path, with
	 * the remaining segments, is returned. A member held as an accessor stops the walk as opaque: its getter is never
	 * run here.
	 *
	 * @param {string[]} parts - Segments of the path written.
	 * @returns {{paths: string[][], opaque: boolean}} The real paths, one per alias walked, and whether the walk met an
	 *   accessor.
	 * @private
	 */
	#walkReach(parts) {
		const paths = [];
		let node = this.slothlet.api;
		for (let index = 0; index < parts.length; index++) {
			const { found: held, value, accessor } = this.#rawMember(node, parts[index]);
			if (accessor) return { paths, opaque: true };
			if (!held) break;
			let next = value;
			// A dispatcher is no node of its own: the write lands in the versioned node it routes to.
			const dispatch = versionDispatcherRecord(next);
			if (dispatch) next = nodeBehind(unwrapSelfView(dispatch.resolve())) ?? next;
			const child = resolveWrapper(next);
			if (child) {
				// A stand-in read off an unmaterialized parent resolves to the parent wrapper, whose path
				// is one short of what it stands for — the alias member then walks one short and the
				// mount's landing, ownership, routine captures and history all land a segment high
				// (#1167). The stand-in's own path names where a write through it lands.
				const real = unifiedWrapperOwn.standInApiPath(next) ?? String(child.____slothletInternal.apiPath ?? "");
				if (real !== ArrayMethods.join(copyList(parts, 0, index + 1), "."))
					listPush(paths, concatLists(filterList(splitText(real, "."), Boolean), copyList(parts, index + 1)));
			}
			node = next;
		}
		return { paths, opaque: false };
	}

	/**
	 * The loaded module mounted at `apiPath` that owns nothing on the api, when nothing is live at the path.
	 *
	 * @param {string} apiPath - The path a removal names.
	 * @param {string[]} ownerless - Loaded modules that own nothing on the api.
	 * @returns {?string} That module's id, or null.
	 * @private
	 *
	 * @description
	 * A scoped removal that empties a module's mount prunes the namespace and its ownership, but the module stays
	 * loaded with the path as its endpoint. Removing the path then removes the module. A module is matched by its exact
	 * endpoint only; a path that holds anything is left to the other forms.
	 *
	 * @example
	 * this.#ownerlessMountAt("guest.kid", ["kid"]); // "kid" once remove("kid", "guest.kid.x") pruned guest.kid
	 */
	#ownerlessMountAt(apiPath, ownerless) {
		if (ownerless.length === 0) return null;
		let normalized;
		try {
			normalized = this.normalizeApiPath(apiPath);
		} catch {
			return null;
		}
		if (normalized.parts.length === 0 || this.#memberAtPath(this.slothlet.api, normalized.parts) !== undefined) return null;
		const cacheManager = this.slothlet.handlers.apiCacheManager;
		for (let i = ownerless.length - 1; i >= 0; i--) {
			if (cacheManager.get(ownerless[i])?.endpoint === normalized.apiPath) return ownerless[i];
		}
		return null;
	}

	/**
	 * Remove an alias (#625): the member at `apiPath` holding another node, which is left whole. Module code removes
	 * it where it may write that member, the node it stands for aside; the host removes any.
	 *
	 * @param {string} apiPath - The path holding the alias.
	 * @param {object} options - The removal's options ({@link ApiManager#removeApiComponent}).
	 * @returns {Promise<boolean>} Whether an alias was removed; false when the path holds none.
	 * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws for module code.
	 * @private
	 */
	async #removeAlias(apiPath, options) {
		let parts;
		try {
			({ parts } = this.normalizeApiPath(apiPath));
		} catch {
			return false;
		}
		// The alias must be held at the path itself: a path that runs through one reaches the node it stands for, whose
		// members are not removed through it.
		if (parts.length === 0) return false;
		const through = this.#walkReach(copyList(parts, 0, -1));
		if (through.opaque || through.paths.length > 0 || !this.#isAliasAt(parts)) return false;
		if (options.recordHistory !== false) {
			const writer = "writer" in options ? options.writer : selfModuleReader(this.slothlet);
			if (writer !== null && this.ownershipEnforced()) {
				if (!writer.____slothletInternal) {
					throw new this.SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(ArrayMethods.join(parts, ".")) });
				}
				this.assertOwnedWrite(parts, writer);
			}
		}
		await this.deletePath(this.slothlet.api, parts);
		await this.deletePath(this.slothlet.boundApi, parts);
		return true;
	}

	/**
	 * Whether the node at `parts` is an alias: another node stored there, whose own api path is not `parts` (#625).
	 *
	 * @param {string[]} parts - Segments of the path.
	 * @returns {boolean} Whether the node there is an alias.
	 * @private
	 */
	#isAliasAt(parts) {
		let node = this.slothlet.api;
		for (let ofIndex = 0, ofList = parts; ofIndex < ofList.length; ofIndex++) {
			const part = ofList[ofIndex];
			const { found, value } = this.#rawMember(node, part);
			if (!found) return false;
			node = value;
		}
		const wrapper = resolveWrapper(node);
		return wrapper !== null && String(wrapper.____slothletInternal.apiPath ?? "") !== ArrayMethods.join(parts, ".");
	}

	/**
	 * The token of the live mount of a module (#625): the same object for as long as the module is mounted under
	 * `moduleID` (across a reload too), and a new one once it has been removed and an id-sharing module is mounted.
	 * Every wrapper records it at construction, so code built for an earlier module under the id is told apart.
	 *
	 * @param {string|null|undefined} moduleID - The module's id.
	 * @returns {object|undefined} The token, or undefined for a module mounted without one (the base module).
	 * @public
	 *
	 * @example
	 * apiManager.incarnationOf("guest");
	 */
	incarnationOf(moduleID) {
		if (moduleID == null) return undefined;
		return this.slothlet._moduleIncarnations == null
			? undefined
			: MapMethods.get(this.slothlet._moduleIncarnations, splitText(String(moduleID), MODULE_ID_SEPARATOR)[0]);
	}

	/**
	 * Give a module about to be mounted its token, when it is new: no token is held for its id, and no mount of it is
	 * live (one mounted before tokens were given keeps none, so its code keeps its standing).
	 *
	 * @param {string} moduleID - The module's id.
	 * @returns {void}
	 * @private
	 */
	#beginIncarnation(moduleID) {
		const incarnations = this.slothlet._moduleIncarnations;
		const id = splitText(String(moduleID), MODULE_ID_SEPARATOR)[0];
		if (!incarnations || MapMethods.has(incarnations, id)) return;
		if (this.slothlet.handlers.ownership.getModuleMounts(moduleID).length > 0) return;
		MapMethods.set(incarnations, id, Objects.freeze({ moduleID: id }));
		this.slothlet._retiredIncarnations == null ? undefined : MapMethods.delete(this.slothlet._retiredIncarnations, id);
	}

	/**
	 * Retire a node a removal or a delete took off the tree: the steps `remove()` takes after the member is gone. The
	 * node is invalid for good, it and the nodes under it are marked removed (see {@link ApiManager#isRemovedCaller}) and
	 * it counts as unloaded. What it held stays on the wrapper — a reference kept to it answers through the wrapper
	 * under the read gate (the user ruling of 2026-12-28), while its code has no standing (#625) and a write by its own
	 * module dies with it.
	 * @param {object} wrapper - The node's wrapper.
	 * @returns {void}
	 * @private
	 */
	#retireNode(wrapper, visited = new WeakSet()) {
		if (WeakSetMethods.has(visited, wrapper)) return;
		WeakSetMethods.add(visited, wrapper);
		// Permanently invalidate — checked by ___materialize()'s own `invalid` guard (both
		// before starting and again after its async work resolves) so a still-in-flight
		// loader.materialize: true materialization on this now-removed wrapper can't apply
		// its result later. Without this, a later impl:changed from that stale materialization
		// would be silently accepted if the same moduleID is re-added before it resolves — the
		// re-add's own clearUnregistered() call lifts the ownership-level stale-registration
		// guard, but nothing here previously stopped the wrapper itself from finishing (#372/
		// #373 review, suppressed finding).
		wrapper.____slothletInternal.invalid = true;
		// A wrapper retired while it still counts toward materialization never loads (its own invalid guard
		// sees to that), so it leaves the count here: the discard is what a delete by code fires through the
		// wrapper's own invalidation, and a node a removal took while its load ran is retired by this path,
		// which no other step passes through (#1711). The children retired below fire their own.
		wrapper.___trackLazyLoad("discard");
		// The removed node and every node under it are gone: code they made, a function handed out among it, has
		// no standing left (#625), as a removed module's has none.
		this.#markRemovedSubtree(wrapper);
		// What the node held stays on the wrapper: a reference held to it answers through the wrapper, whose content is
		// what the node was when it was taken off (the user ruling of 2026-12-28). Reads through it still face the gate,
		// so a deny on the path refuses what it covers; the apply and construct traps still refuse the node's code (#625).
		// The adopted function's provenance goes with the take (#1159): an adopted callable keeps no standing here.
		if (wrapper.____slothletInternal.impl !== undefined) {
			wrapper.____slothletInternal.adoptedCallableFrom = null;
		}
		// The tree removed from: the instance's holds everything on it, a run's holds only the nodes built for it.
		const treeEpoch = this.slothlet._treeEpoch;
		const root = String(wrapper.____slothletInternal.apiPath ?? "");
		// Children stay on the wrapper (the wrapper's content stands, per the 2026-12-28 ruling), and each is retired
		// with the subtree: a read through the kept parent reaches the child wrapper, which answers through its own
		// kept content under the same gate. The visited set keeps a member that leads back up from being walked again.
		const childKeys = filterList(Objects.keys(wrapper), (k) => !isFrameworkReservedKey(k));
		for (let ofIndex = 0, ofList = childKeys; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const child = resolveWrapper(dataMemberOf(wrapper, key));
			const internal = child?.____slothletInternal;
			// Only nodes under the removed path: an alias stored there is another node, which stays (#625).
			if (!internal || !subtreeChildUnder(child, root)) continue;
			if (treeEpoch >= 0 || (internal.epoch === treeEpoch && internal.repointed !== true)) this.#retireNode(child, visited);
		}
		// Mark as un-materialized so it won't try to access null impl
		// wrapper.____slothletInternal.state is always populated; the FALSE branch is unreachable.
		/* v8 ignore else */
		if (wrapper.____slothletInternal.state) {
			wrapper.____slothletInternal.state.materialized = false;
			wrapper.____slothletInternal.state.inFlight = false;
		}
	}

	/**
	 * Record, for a reload's replay, that the add takes a member code had written or deleted (#1733). Only there does
	 * the replayed add stand over what the rebuild puts back: a member nobody touched, or one that was never there, is
	 * merged by the collision mode, so what the files gain since the add is treated as the add's mode treats it.
	 * @param {{paths: Array<string[]>, at: string[]}|null} emptyAt - The add's record at the holder (see
	 * {@link ApiManager#recordBelow}), or null when the add keeps none.
	 * @param {object} holder - The node holding the member, or the api root.
	 * @param {string} key - The member.
	 * @returns {void}
	 * @private
	 *
	 * @example
	 * this.#recordTaken(emptyAt, existingWrapper, "second");
	 */
	#recordTaken(emptyAt, holder, key) {
		if (emptyAt === null) return;
		const node = resolveWrapper(holder);
		const changed =
			node !== null
				? node.___changedByCode(key)
				: ArrayMethods.some(unifiedWrapperOwn.treeWrites(holder, true).root, (write) => write[0] === key);
		if (changed) listPush(emptyAt.paths, concatLists(emptyAt.at, [key]));
	}

	/**
	 * An add's record one or more members further down. A path is kept as its segments, never as dotted text: a member's
	 * name can hold a "." (#1733).
	 * @param {{paths: Array<string[]>, at: string[]}|null} emptyAt - The record, or null when the add keeps none.
	 * @param {string[]} keys - The members below the record's position.
	 * @returns {{paths: Array<string[]>, at: string[]}|null} The record there, writing to the same list.
	 * @private
	 *
	 * @example
	 * this.#recordBelow(emptyAt, ["pair"]);
	 */
	#recordBelow(emptyAt, keys) {
		return emptyAt === null ? null : { paths: emptyAt.paths, at: concatLists(emptyAt.at, keys) };
	}

	/**
	 * Retire the member a replay's displacement takes off and take its records with it (#1711, #1733): the member is
	 * one the delete the add mounted over had taken off, or the host write it replaced — the add found nothing at the
	 * spot, so the displacement leaves the spot as the add found it. The member is retired the way the delete retired
	 * the original, and its records go with it, or a later remove of the add would place it back on the api.
	 * @param {string} atPath - The api path the member stood at.
	 * @param {unknown} displaced - The member the displacement takes off.
	 * @returns {void}
	 * @private
	 *
	 * @example
	 * this.#retireDisplaced("pair.second", held);
	 */
	#retireDisplaced(atPath, displaced) {
		const wrapper = resolveWrapper(displaced);
		if (wrapper === null || wrapper.____slothletInternal?.invalid === true) return;
		const owner = wrapper.____slothletInternal?.moduleID;
		this.#retireNode(wrapper);
		const ownership = this.slothlet.handlers.ownership;
		if (ownership !== undefined && owner != null) {
			ownership.removeSubtree(atPath);
			ownership.removePath(atPath, owner);
		}
	}

	/**
	 * Before a reload replays an add, take what the rebuild put where that add took a member code had written or deleted
	 * (#1733), so the add merges there as it did when it ran. Done once, at the start: what any other add places while the
	 * replayed one loads, or after it, is merged by the collision mode. A path an add made during this reload reaches is
	 * left as it is.
	 * @param {Array<string[]>|null|undefined} paths - The add's record.
	 * @returns {Promise<void>}
	 * @private
	 *
	 * @example
	 * await apiManager.takeOffForReplay([["pair", "second"]]);
	 */
	async takeOffForReplay(paths) {
		for (let index = 0, list = paths ?? []; index < list.length; index++) {
			const parts = list[index];
			await this.#materializeAlong(parts);
			const parent = this.#memberAtPath(this.slothlet.api, copyList(parts, 0, -1));
			const holder = resolveWrapper(parent) ?? parent;
			const key = parts[parts.length - 1];
			if (!holder || !Objects.hasOwn(holder, key)) continue;
			// What stands there is left alone when an add made during this reload, and still mounted, reaches the path: it may
			// hold that add's members. Only those adds are in this manager's history while a reload replays; the replayed ones
			// are not. An add reaches the path when its mount lies on it or under it.
			const live = ArrayMethods.some(
				this.state.operationHistory,
				(operation) =>
					operation.type === "add" &&
					this.slothlet.handlers.ownership.getModuleEndpoint(operation.moduleID) !== undefined &&
					ArrayMethods.every(segmentsOf(operation.apiPath), (segment, at) => at >= parts.length || segment === parts[at])
			);
			if (live) continue;
			const held = this.#memberAtPath(holder, [key]);
			releaseReplacedSubtree(held);
			this._setShadowParked(held, true);
			// The rebuild's records of the member go with it, so a later remove of the add restores nothing there (#1711).
			this.#retireDisplaced(ArrayMethods.join(parts, "."), held);
			this.#beforeRootChange(parent);
			frameworkWrite(parent, () => {
				delete holder[key];
			});
		}
	}

	/**
	 * Whether taking a member off takes what the module put at its path, the one answer a removal, a delete and a delete
	 * queued for a node's load give. It does not where a value written over the module's member stands there, or where
	 * a queued change made before this one, or one a reload kept for a node that has not loaded again, has written or
	 * deleted the member or one above it: what a written value takes off with it is only itself.
	 * @param {object|null} holder - The wrapper the path is read below; not asked when the member's node is given.
	 * @param {Array<string|symbol>} path - The member, as the members leading to it below the holder.
	 * @param {object|null} node - The member's node, or null when it has none or is not loaded.
	 * @param {Array<object>} [earlier] - The changes queued on the holder before this one.
	 * @returns {boolean} Whether it does.
	 * @public
	 *
	 * @example
	 * apiManager.takesModulesMember(holder, ["d2", "a"], null, pending);
	 */
	takesModulesMember(holder, path, node, earlier = []) {
		if (node !== null) return node.____slothletInternal.userAssigned !== true;
		const before = ArrayMethods.some(earlier, (change) => {
			if (change.op !== "set" && change.op !== "defineProperty" && change.op !== "deleteProperty") return false;
			const at = concatLists(change.chain, [change.prop]);
			return at.length <= path.length && ArrayMethods.every(at, (key, index) => key === path[index]);
		});
		if (before) return false;
		const internal = holder?.____slothletInternal;
		if (internal?.userAssignedKeys != null && SetMethods.has(internal.userAssignedKeys, path[0])) return false;
		// A folder a reload reset, and that has not loaded since, holds what was written below it here (#707).
		let kept = internal?.keptWrites ?? null;
		for (let index = 0; kept !== null && index < path.length; index++) {
			if (MapMethods.has(kept.own, path[index])) return false;
			if (kept.changed != null && MapMethods.has(kept.changed, path[index])) return false;
			kept = MapMethods.get(kept.children, path[index]) ?? null;
		}
		return true;
	}

	/**
	 * Retire what a removal or a delete by code took off the tree, the one place both do it: the path is recorded for the
	 * nodes a reload left off the tree (see {@link ApiManager#tookPath}), and the node on the tree gives up the records it
	 * filled (#1375, #1041) and is retired with the nodes under it.
	 * @param {object|null} wrapper - The node's wrapper, or null when what was taken off is not a node.
	 * @param {string|null} atPath - The path to record, or null to record none.
	 * @param {boolean} [modules] - Whether the module's own member went (see {@link ApiManager#takesModulesMember}); only
	 * then is the path recorded. Read off the node when not given.
	 * @returns {void}
	 * @private
	 */
	#retireTaken(wrapper, atPath, modules = this.takesModulesMember(null, [], wrapper)) {
		if (atPath !== null && modules) this.#recordRemoval(atPath);
		if (wrapper === null) return;
		if (atPath !== null && modules) this.#sweepDeferredRepoints(atPath);
		releaseReplacedSubtree(wrapper);
		this.#retireNode(wrapper);
	}

	/**
	 * Retire the lazy wrappers whose re-point was deferred behind an in-flight load (materialize.mjs's deferral) and
	 * whose path the removal now takes. The reload's walk leaves such a node for its own load end; a removal that
	 * takes its path while the load is still running must not wait for it — the node and what hangs below it die with
	 * the module here, so a reference held to the deferred node answers as a removal does and never comes back with
	 * its load.
	 *
	 * @param {string} atPath - The api path the removal takes.
	 * @returns {void}
	 * @internal
	 */
	#sweepDeferredRepoints(atPath) {
		const deferred = this.slothlet._deferredRepoints;
		if (deferred === undefined || SetMethods.size(deferred) === 0) return;
		for (const node of setValues(deferred)) {
			const internal = node?.____slothletInternal;
			const path = String(internal?.apiPath ?? "");
			if (path !== atPath && !subtreeChildUnder(node, atPath)) continue;
			SetMethods.delete(deferred, node);
			internal.repointAfterLoad = null;
			this.#retireNode(node);
		}
	}

	/**
	 * Retire the node a delete by code took off the tree, as `remove()` retires the node it takes off: its path is
	 * recorded and its records are released, it is marked removed with the nodes under it and then invalidated — with
	 * its content kept, so a reference held to it answers through the wrapper under the read gate (the user ruling of
	 * 2026-12-28) while storing it back is refused. Called once the delete has succeeded, for a delete that is neither
	 * the framework's nor a build's nor a run's own. A node stored at the path from another one (an alias, whose own api
	 * path is another) is left whole: the delete took only the member that held it.
	 * Does not emit `impl:removed`, clear user metadata or prune parents: those are the removal's own.
	 * A delete that takes a module's own member off records one operation at its place in the order (#1711): a reload
	 * replays it the way it replays a remove, so the member stays off across one — a full reload replays the delete
	 * before anything that mounted where the delete left empty, and a reload by path rebuilds the module that still
	 * provides the member, which the replay does not stand against (#1851). The record stands only where the api
	 * path names the deleted member and nothing else: a member whose key holds a dot — or that sits under one —
	 * shares its api path's spelling with the nested member that spelling also names, so such a delete records
	 * nothing and keeps the base behavior (see the guard at the record below).
	 *
	 * @param {object} wrapper - The deleted node's wrapper.
	 * @param {string} atPath - The api path the member was deleted from.
	 * @returns {boolean} Whether the node was retired (false for an alias). A value written by code is retired with no
	 *   record: taking it off takes nothing of what the module put at the path.
	 * @internal
	 *
	 * @example
	 * apiManager.retireDeleted(resolveWrapper(removedMember), "a.x");
	 */
	retireDeleted(wrapper, atPath) {
		if (String(wrapper.____slothletInternal.apiPath ?? "") !== atPath) return false;
		// The member was a module's own: its node says so. A member the host wrote (its node carries no module, or is
		// one the host assigned) is the host's own content, which the rebuild carries and the runtime change notes
		// already keep right (#1132); a module-created member is its creator's, and the delete of it stands in the
		// history as the module's own delete of a member does. A delete a run makes stands in the run's own record,
		// not here (#1528): the reload that follows brings the member back, and the run's record is what keeps its
		// change for the run — the history replaying the delete would take the rebuilt member off again.
		// The record names the member by its api path, and a path is read back by walking its segments from the
		// root. A member whose key holds a dot — or that sits under one — shares its api path's spelling with the
		// nested member that spelling also names: the host deleted api.mod["x.y"] (or api.mod["a.b"].z), and the
		// walk of "mod.x.y" (or "mod.a.b.z") lands on the live plain member instead. Recording the delete would
		// have the replay take that member off, which is not what was deleted (#1733) — so the record stands down
		// when the walk lands on a live member the delete did not take. The walk runs while the shells still hold
		// the member being deleted (it is taken off them after this), so the plain delete walks into its own node
		// and records; a walk that finds nothing records too. The walk reads the shells' own members by descriptor
		// (see `#rawNodeAtPath`) and never the impl: a module's own object still holds the member a shell delete
		// took off, and finding it there would suppress every record. A delete whose path names a live member other
		// than its own keeps the base behavior: no record, and the add replaying over the spot takes the rebuilt
		// member off through its own record (see `takeOffForReplay`), which names the member by segments and reads a
		// dotted key back as one.
		const walk = splitText(String(atPath), ".");
		const walked = walk.length > 0 ? this.#rawNodeAtPath(walk) : null;
		if (
			(walked === null || walked === wrapper) &&
			wrapper.____slothletInternal.moduleID != null &&
			wrapper.____slothletInternal.userAssigned !== true &&
			unifiedWrapperOwn.runningRecord(this.slothlet) === null
		) {
			listPush(this._historyState().operationHistory, { type: "delete", apiPath: atPath });
		}
		// The functions captured for routines at and under the path go as remove() lets them go: it invalidates them, so
		// one taken off the node earlier answers as it does after a removal.
		const owner = this.slothlet.handlers.ownership?.getCurrentOwner(atPath)?.moduleID;
		if (owner !== undefined) this.slothlet.handlers.routineManager?.pruneSubtree?.(atPath, owner);
		// As the removal retires it, first: the members under it are still on it, so they are marked with it.
		this.#retireTaken(wrapper, atPath);
		// Then what a delete has always let go of: its file references, its lazy count and the changes queued for it.
		// The content stays: the ruling of 2026-12-28 keeps a held reference answerable through the wrapper.
		wrapper.___invalidate(true);
		return true;
	}

	/**
	 * Refuse storing a node a delete or a removal took off the tree: it stands for nothing, so no member of the api may
	 * hold it as its own. A fresh value at the key is stored as any value is, and a node a reload replaced is not a
	 * removed one. Anything stored inside a new container is not looked into: it reads as the removed node reads. A
	 * node an array of the api already held is let through: its own methods move their members, which is not a
	 * put-back (#1795).
	 *
	 * @param {*} value - The value about to be stored, a view `self` handed out already unwrapped to its node.
	 * @param {object|null} [holder] - The node the value is stored on, which may hold itself.
	 * @returns {void}
	 * @throws {SlothletError} RETIRED_NODE_PUT_BACK when the value is a removed node.
	 * @internal
	 *
	 * @example
	 * apiManager.refuseRetiredPutBack(value, wrapper);
	 */
	refuseRetiredPutBack(value, holder = null) {
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return;
		const node = resolveWrapper(value);
		if (node === null) return;
		// The allowance is asked before anything is recorded: a refused write must not count as the array having held
		// its value (#1795).
		if (node !== holder && node.____slothletInternal.removed === true && !this.#arrayHeldNode(holder, node)) {
			throw new this.SlothletError("RETIRED_NODE_PUT_BACK", { path: segmentsOf(node.____slothletInternal.apiPath) });
		}
	}

	/**
	 * Note a retired node standing at an array position about to be overwritten or taken off: the array's own
	 * methods (`reverse`, `sort`, a swap) may have put it there by a move this write follows, and what the array
	 * held it may keep moving once the write lands (#1795). Asked with the position still standing, so the read is
	 * the descriptor's own and no getter runs.
	 *
	 * @param {object} holder - The array node of the api the position stands on.
	 * @param {string|symbol} prop - The position about to be written or deleted.
	 * @returns {void}
	 * @internal
	 *
	 * @example
	 * apiManager.noteOverwritten(wrapper, prop);
	 */
	noteOverwritten(holder, prop) {
		if (this.slothlet._callerGone !== true) return;
		const node = resolveWrapper(Objects.getOwnPropertyDescriptor(holder.____slothletInternal.impl, prop)?.value);
		if (node?.____slothletInternal.removed === true) this.#noteNodeHeld(holder, node);
	}

	/**
	 * Record a node an array node of the api held at a position before it was overwritten, so the array's own
	 * methods can keep moving it after a delete has retired it (#1795).
	 *
	 * @param {object|null} holder - The node the value is stored on, an array node when it holds elements.
	 * @param {object} node - The node of the value, whatever its state.
	 * @returns {void}
	 * @private
	 */
	#noteNodeHeld(holder, node) {
		if (holder === null || !Arrays.isArray(holder.____slothletInternal?.impl)) return;
		let held = WeakMapMethods.get(this.#heldByArray, holder);
		if (held === undefined) WeakMapMethods.set(this.#heldByArray, holder, (held = new WeakSet()));
		WeakSetMethods.add(held, node);
	}

	/**
	 * Answer whether an array node of the api already held a node: by the record its writes kept, or by its members
	 * now — an array holds what it was built with as well as what writes put there (#1795).
	 *
	 * @param {object|null} holder - The node the value is stored on, an array node when it holds elements.
	 * @param {object} node - The removed node about to be stored.
	 * @returns {boolean} True when the array already held the node.
	 * @private
	 */
	#arrayHeldNode(holder, node) {
		if (holder === null || !Arrays.isArray(holder.____slothletInternal?.impl)) return false;
		const held = WeakMapMethods.get(this.#heldByArray, holder);
		if (held !== undefined && WeakSetMethods.has(held, node)) return true;
		const sourceValue = node.____slothletInternal.sourceValue;
		const impl = holder.____slothletInternal.impl;
		for (let index = 0; index < impl.length; index++) {
			const element = impl[index];
			if (element === node || (sourceValue !== undefined && element === sourceValue) || resolveWrapper(element) === node) return true;
		}
		return false;
	}

	/**
	 * Mark a removed node and every node under it as removed (#625; see {@link ApiManager#isRemovedCaller}). Members are
	 * read by descriptor, so no module's getter runs.
	 * @param {object} wrapper - The removed node's wrapper.
	 * @param {WeakSet<object>} [visited] - Cycle guard.
	 * @param {string} [root] - The removed node's api path; nodes stored under it from elsewhere (aliases) are left alone.
	 * @returns {void}
	 * @private
	 */
	#markRemovedSubtree(wrapper, visited = new WeakSet(), root = String(wrapper?.____slothletInternal?.apiPath ?? "")) {
		if (!wrapper || WeakSetMethods.has(visited, wrapper)) return;
		WeakSetMethods.add(visited, wrapper);
		this.noteCallerGone();
		wrapper.____slothletInternal.removed = true;
		for (let ofIndex = 0, ofList = Objects.keys(wrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (isFrameworkReservedKey(key)) continue;
			const child = resolveWrapper(dataMemberOf(wrapper, key));
			// Only nodes under the removed path: an alias stored there is another node, which stays (#625).
			if (subtreeChildUnder(child, root)) this.#markRemovedSubtree(child, visited, root);
		}
	}

	/**
	 * Record that a path was removed from the tree the calling code reads: the instance's, or a run's own. A node a reload
	 * re-pointed is off that tree, where no removal can walk to it, so it asks this record (see {@link ApiManager#tookPath}).
	 * The one record `api.remove()` and a delete by code make, once they take the member off. A build replays removals
	 * already recorded on the tree it copies or rebuilds, so it records none.
	 * @param {string} apiPath - The removed path.
	 * @param {{path: string, seq: number, stayed: Array<object>}} [queued] - What a delete took when it was queued (see
	 *   {@link ApiManager#queuedTaking}), recorded as it was then whoever carries it out, a build included.
	 * @returns {void}
	 * @private
	 */
	#recordRemoval(apiPath, queued) {
		if (queued === undefined && this.slothlet[IN_BUILD]() === true) return;
		const removals = this.slothlet._removals;
		const takes = MapMethods.get(removals, apiPath) ?? [];
		// The count moves with every record, a queued delete's included, so what nodes keep of the record is asked anew.
		// A queued delete keeps its own number, and what it found when it was queued: whose member it takes is settled then.
		if (queued !== undefined) this.slothlet._removalSeq++;
		listPush(takes, queued ?? this.queuedTaking(apiPath));
		MapMethods.set(removals, apiPath, takes);
	}

	/**
	 * Record what the deletes among changes leaving a node's queue take, where their delete is carried out: by its replay
	 * at the node's load, or by a write of the member landing over it.
	 * @param {Array<object>} changes - The changes leaving the queue.
	 * @returns {void}
	 * @internal
	 *
	 * @example
	 * apiManager.recordQueuedTakes(dropped);
	 */
	recordQueuedTakes(changes) {
		for (let index = 0; index < changes.length; index++) {
			const taken = changes[index].taken;
			if (taken) this.#recordRemoval(taken.path, taken);
		}
	}

	/**
	 * What a delete by code takes while it waits for its node to load: the path, numbered in the order of the removals.
	 * It stays with the queued change, and counts for as long as that is queued (see {@link ApiManager#removedSince}). A
	 * change dropped with a failed load or refused by its member leaves nothing behind; one carried out by a write over it
	 * or by a reload is recorded (see {@link ApiManager#recordQueuedTakes}).
	 * @param {string} apiPath - The path the delete names.
	 * @returns {{path: string, seq: number, stayed: Array<object>}} What it takes.
	 * @public
	 *
	 * @example
	 * const taken = apiManager.queuedTaking("plugins.tools");
	 */
	queuedTaking(apiPath) {
		return { path: apiPath, seq: ++this.slothlet._removalSeq, stayed: this.slothlet.handlers.ownership?.standingBeneath(apiPath) ?? [] };
	}

	/**
	 * Whether a removal took the path of a node a reload re-pointed: its own path, or one above it, removed since the node
	 * was re-pointed, in what the calling code reads. A run reads the instance's removals made before it started, and those
	 * made on its own tree. Such a node stays removed whatever is added at the path later (#625). A node still on a tree is
	 * retired by the removal itself, and is never asked about here.
	 * @param {object} wrapper - The node's wrapper.
	 * @returns {boolean} Whether a removal took it.
	 * @public
	 *
	 * @example
	 * if (apiManager.tookPath(wrapper)) refuse();
	 */
	tookPath(wrapper) {
		const internal = wrapper.____slothletInternal;
		if (internal.repointed !== true) return false;
		const slothlet = this.slothlet;
		// Asked on every call of code of the node's file, so what the record of removals says of the node is kept on it
		// until another removal is made or queued. Which of them the calling code reads is asked each time.
		// A run's own tree has its own record of removals.
		if (internal.takenAsked !== slothlet._removalSeq || internal.takenOf !== slothlet._removals) {
			internal.takenFirst = this.#firstRemoval(internal.apiPath, internal.repointedSeq, internal.moduleID);
			internal.takenAsked = slothlet._removalSeq;
			internal.takenOf = slothlet._removals;
		}
		return this.#isTaken(internal.takenFirst, internal.apiPath, internal.repointedSeq, internal.moduleID);
	}

	/**
	 * Whether a removal took the node's own generation: a node still on the generation it was built for is marked
	 * removed, and one a reload re-pointed had its path taken after the re-point (see {@link ApiManager#tookPath}).
	 *
	 * This is the made-code predicate (#2592, #1905), and it is narrower than {@link ApiManager#isRemovedCaller} on
	 * purpose: the removed mark a generation a reload replaced carries is not a removal — the module still stands, at
	 * its path, under the generation that replaced it — so a re-pointed node is asked the removals record alone, and
	 * code the module made through that generation keeps answering through the frames.
	 *
	 * @param {object} wrapper - The node's wrapper.
	 * @returns {boolean} Whether a removal took the node's generation.
	 * @public
	 *
	 * @example
	 * if (apiManager.isRemovedGeneration(wrapper)) return { wrapper, ceiling };
	 */
	isRemovedGeneration(wrapper) {
		const internal = wrapper?.____slothletInternal;
		if (!internal) return false;
		if (internal.repointed === true) return this.tookPath(wrapper);
		return internal.removed === true;
	}

	/**
	 * Retire a node whose re-point waited for its load (see `repointWhenLoaded`) when a removal took its path while the
	 * load ran: the removal could neither retire the node on the tree (it was already off it, deferred by the reload's
	 * walk) nor answer a held reference through the re-point record (`tookPath` asks a re-pointed node), so the
	 * retirement a tree node gets happens now, at the load end. True when the path was taken and the node and everything
	 * under it are retired; false leaves the re-point to run.
	 * @param {object} wrapper - The deferred node's raw wrapper.
	 * @returns {boolean} Whether a removal took it.
	 * @public
	 *
	 * @example
	 * if (apiManager.retireDeferredTakenNode(wrapper)) return false;
	 */
	retireDeferredTakenNode(wrapper) {
		const internal = wrapper?.____slothletInternal;
		if (!internal || internal.repointedSeq === undefined) return false;
		const first = this.#firstRemoval(internal.apiPath, internal.repointedSeq, internal.moduleID);
		if (!this.#isTaken(first, internal.apiPath, internal.repointedSeq, internal.moduleID)) return false;
		this.#retireNode(wrapper);
		return true;
	}

	/**
	 * Whether a path was taken after the removal numbered `since`, in what the calling code reads: by a removal made, or
	 * by a delete still waiting for its node to load.
	 * @param {number|undefined} first - The number of the first removal made after `since` of the path or one above it.
	 * @param {string} apiPath - The path.
	 * @param {number} since - The last removal not asked about.
	 * @param {string} [moduleID] - Leave out what this module's member stayed through; every one counts when not given.
	 * @returns {boolean} Whether it was.
	 * @private
	 */
	#isTaken(first, apiPath, since, moduleID) {
		if (first !== undefined && first <= this.slothlet._removalHorizon()) return true;
		const queued = queuedTakes(this.slothlet);
		if (queued.length === 0) return false;
		const horizon = this.slothlet._removalHorizon();
		const path = String(apiPath ?? "");
		return ArrayMethods.some(
			queued,
			(take) => take.seq > since && take.seq <= horizon && pathCovers(take.path, path) && !this.#stayedThrough(take, path, moduleID)
		);
	}

	/**
	 * Whether a module's member stood beneath the one a removal took, and stayed: what the removal found when it was made.
	 * @param {{stayed: Array<{path: string, moduleID: string, whole: boolean}>}} take - The removal.
	 * @param {string} apiPath - The member's path.
	 * @param {string|undefined} moduleID - The module; without one nothing stayed.
	 * @returns {boolean} Whether it did.
	 * @private
	 */
	#stayedThrough(take, apiPath, moduleID) {
		if (moduleID == null || take.stayed.length === 0) return false;
		const id = splitText(`${moduleID}`, MODULE_ID_SEPARATOR)[0];
		return ArrayMethods.some(
			take.stayed,
			(member) => member.moduleID === id && (member.path === apiPath || (member.whole && pathCovers(member.path, apiPath)))
		);
	}

	/**
	 * The number of the first removal made after the one numbered `since` of a path, or of one above it.
	 * @param {string} apiPath - The path.
	 * @param {number} since - The last removal not asked about.
	 * @param {string} [moduleID] - Leave out what this module's member stayed through; every one counts when not given.
	 * @returns {number|undefined} The number, or undefined when none was made.
	 * @private
	 */
	#firstRemoval(apiPath, since, moduleID) {
		const removals = this.slothlet._removals;
		let first;
		if (MapMethods.size(removals) === 0) return first;
		const path = String(apiPath ?? "");
		const segments = splitText(path, ".");
		for (let length = 1; length <= segments.length; length++) {
			const takes = MapMethods.get(removals, ArrayMethods.join(copyList(segments, 0, length), "."));
			for (let index = 0; takes !== undefined && index < takes.length; index++)
				if (
					takes[index].seq > since &&
					(first === undefined || takes[index].seq < first) &&
					!this.#stayedThrough(takes[index], path, moduleID)
				)
					first = takes[index].seq;
		}
		return first;
	}

	/**
	 * Whether one of `candidates` stands in for `taken` (see {@link ApiManager#standsInFor}). The one found is kept on the
	 * taken node, and answers again while it is still on the tree and no removal has been made or queued since.
	 * @param {object} taken - The wrapper of the node a removal took.
	 * @param {Array<object>} candidates - Wrappers of nodes at the same path that no removal took.
	 * @returns {boolean} Whether one does.
	 * @public
	 *
	 * @example
	 * apiManager.stoodFor(removed, others);
	 */
	stoodFor(taken, candidates) {
		const internal = taken.____slothletInternal;
		const seq = this.slothlet._removalSeq;
		const held = internal.standIn;
		if (held !== null && held.seq === seq && held.of === this.slothlet._removals) {
			const node = WeakRefMethods.deref(held.node);
			const state = node?.____slothletInternal;
			if (state && state.repointed !== true && state.removed !== true && state.invalid !== true && ArrayMethods.includes(candidates, node))
				return true;
		}
		const found = ArrayMethods.find(candidates, (node) => this.standsInFor(node, taken));
		internal.standIn = found === undefined ? null : { node: new WeakRef(found), seq, of: this.slothlet._removals };
		return found !== undefined;
	}

	/**
	 * Whether `node` stands in for `taken`, a node a removal took: it is the node on the tree at the same path, of the
	 * same mount of the same module, and no delete waits to take it. Code of their file is then that node's (see
	 * `runtime_withoutSupplanted` in frame-placement). A node built in a taken one's place and left off the tree stands
	 * in for nothing, and neither does one of the module mounted again under its id (see
	 * {@link ApiManager#incarnationOf}).
	 * @param {object} node - A node's wrapper.
	 * @param {object} taken - The wrapper of the node a removal took.
	 * @returns {boolean} Whether it does.
	 * @public
	 *
	 * @example
	 * apiManager.standsInFor(current, removed);
	 */
	standsInFor(node, taken) {
		const internal = node.____slothletInternal;
		const gone = taken.____slothletInternal;
		if (internal.apiPath !== gone.apiPath || internal.moduleID !== gone.moduleID || internal.incarnation !== gone.incarnation) return false;
		if (nodeAtPath(this.slothlet, internal.apiPath) !== node) return false;
		const path = String(internal.apiPath);
		return !ArrayMethods.some(queuedTakes(this.slothlet, true), (take) => pathCovers(take.path, path));
	}

	/**
	 * Whether a path, or one above it, was removed after the removal numbered `since`, in what the calling code reads.
	 * @param {string} apiPath - The path.
	 * @param {number} since - The last removal not asked about; 0 asks about every one.
	 * @returns {boolean} Whether it was.
	 * @public
	 *
	 * @example
	 * apiManager.removedSince("plugins.tools", 0);
	 */
	removedSince(apiPath, since) {
		return this.#isTaken(this.#firstRemoval(apiPath, since), apiPath, since);
	}

	/**
	 * Record that a module has been removed from the instance: from now on code of a module that is gone may be calling, and
	 * is refused whatever the rules say (see {@link ApiManager#isRemovedCaller}). Never lowered.
	 * @returns {void}
	 * @internal
	 */
	noteCallerGone() {
		this.slothlet._callerGone = true;
	}

	/**
	 * Whether code of a module that is gone may be running: a module has been removed, or the instance has been reloaded
	 * or restarted. Until then no caller is refused for being gone, so a call that no rule
	 * can refuse needs no caller to be told. Only ever turns true.
	 * @returns {boolean} True once a caller can be gone.
	 * @public
	 *
	 * @example
	 * if (apiManager.anyCallerGone) readTheStack();
	 */
	get anyCallerGone() {
		const slothlet = this.slothlet;
		return slothlet._callerGone === true || (slothlet._liveEpoch ?? 0) > 0 || (slothlet[GENERATION_EPOCH] ?? 0) > 0;
	}

	/**
	 * Whether `callerWrapper` is code of a module that is gone: it has a module, and that module owns nothing (#625).
	 * Such code is granted nothing by a rule: no write, and no call while the permission system is on.
	 *
	 * @param {object|null} callerWrapper - The executing module's wrapper, or null for host code.
	 * @returns {boolean} Whether the caller's module is gone.
	 * @public
	 *
	 * @example
	 * if (apiManager.isRemovedCaller(wrapper)) refuse();
	 */
	isRemovedCaller(callerWrapper) {
		// A node removed from the tree, its module still mounted elsewhere (a node of the base tree), is gone all the same.
		if (callerWrapper?.____slothlet === this.slothlet) {
			if (callerWrapper.____slothletInternal?.removed === true || this.tookPath(callerWrapper)) return true;
		}
		if (callerWrapper?.____slothlet === this.slothlet && this.isRestartReplaced(callerWrapper)) return true;
		if (!callerWrapper?.____slothletInternal?.moduleID) return false;
		// Code of another instance is not this instance's to judge: this instance holds no record of its module.
		if (callerWrapper.____slothlet !== this.slothlet) return false;
		return this.#ownedRoot(callerWrapper) === null;
	}

	/**
	 * Whether `wrapper` is a node of the instance's tree a `restart()` has since replaced, while the permission system is
	 * on. A restart starts the instance over: the modules it replaced are gone with the instance they were in, so the
	 * code they made (a function, a bound function or an object's method they handed out, a snapshot their call took)
	 * has no standing, and everything it does through `self` is refused. With the permission system off nothing is
	 * checked, and such code acts on the rebuilt instance. A reload keeps the tree's epoch, and the trees runs keep of
	 * their own carry epochs of their own (below zero), so neither is affected by the instance's restart.
	 *
	 * @param {object|null} wrapper - A node's wrapper.
	 * @returns {boolean} True for a node a restart replaced, with the permission system on.
	 * @public
	 *
	 * @example
	 * if (apiManager.isRestartReplaced(wrapper)) refuse();
	 */
	isRestartReplaced(wrapper) {
		const epoch = wrapper?.____slothletInternal?.epoch;
		if (typeof epoch !== "number" || epoch < 0 || epoch >= (this.slothlet._liveEpoch ?? 0)) return false;
		return this.slothlet.handlers?.permissionManager?.isEnabled?.() === true;
	}

	/**
	 * Whether `callerWrapper` is code of the module removed last under `moduleID`, and no module has been mounted under
	 * the id since (#625): the module whose removal an event about `moduleID` tells of. Its subscribers hear that.
	 *
	 * @param {object} callerWrapper - The subscribing module's wrapper.
	 * @param {string|null|undefined} moduleID - The module an event is about.
	 * @returns {boolean} Whether the event tells of the subscriber's own removal.
	 * @public
	 *
	 * @example
	 * apiManager.isOwnRetired(reader, data.module);
	 */
	isOwnRetired(callerWrapper, moduleID) {
		const internal = callerWrapper?.____slothletInternal;
		if (!internal?.moduleID || moduleID == null) return false;
		const id = splitText(String(moduleID), MODULE_ID_SEPARATOR)[0];
		if (splitText(String(internal.moduleID), MODULE_ID_SEPARATOR)[0] !== id) return false;
		if (internal.incarnation === undefined) return false;
		// Its removal in progress (the token still the id's), or done with no module mounted under the id since.
		const current = this.incarnationOf(id);
		if (current !== undefined) return internal.incarnation === current;
		return (
			internal.incarnation ===
			(this.slothlet._retiredIncarnations == null ? undefined : MapMethods.get(this.slothlet._retiredIncarnations, id))
		);
	}

	/**
	 * The mount point a caller owns: its module's endpoint, `"."` (the whole tree) when it has no module, or
	 * null (nothing) when its module is no longer mounted.
	 *
	 * Ownership root = the caller module's MOUNT POINT, not its function-level apiPath. The wrapper for
	 * `lib.config.foo` may belong to a module whose entire mount point is `lib.config` — that whole subtree
	 * is the module's domain.
	 *
	 * @param {object|null} callerWrapper - The module's wrapper, or null for host code.
	 * @returns {string|null} The owned root, or null when the caller owns nothing.
	 * @private
	 */
	#ownedRoot(callerWrapper) {
		const callerModuleID = callerWrapper?.____slothletInternal?.moduleID ?? null;
		if (callerModuleID && this.slothlet.handlers?.ownership?.getModuleEndpoint) {
			const endpoint = this.slothlet.handlers.ownership.getModuleEndpoint(callerModuleID);
			if (endpoint != null) {
				// Code built for an earlier mount of this id is a removed module's, which another module took the id of
				// since (#625): it owns nothing, as it did before.
				// A token the id no longer holds (its module removed, and a reload replaying an add of it) is stale too.
				return callerWrapper.____slothletInternal.incarnation === this.incarnationOf(callerModuleID) ? endpoint : null;
			}
			// The endpoint is recorded when a module is mounted and dropped when it is removed: code of a module
			// that is no longer mounted (a call still in flight, a function it handed out) owns nothing (#625).
			return null;
		}
		// No module (host-assigned code; base-loaded modules record ".") implies
		// root-ownership: the base module owns the whole tree, same as external code.
		// Falling back to the wrapper's function-level apiPath would over-restrict
		// (e.g. a base-module function wouldn't be able to write to its own siblings).
		return ".";
	}

	/**
	 * Determine whether a value is a UnifiedWrapper proxy.
	 * @param {unknown} value - Value to inspect.
	 * @returns {boolean} True when value looks like a wrapper proxy.
	 * @private
	 *
	 * @description
	 * Checks for wrapper markers that are exposed on UnifiedWrapper proxies.
	 *
	 * @example
	 * if (this.isWrapperProxy(api.plugins)) {
	 * 	// Update wrapper implementation
	 * }
	 */
	isWrapperProxy(value) {
		return !!(value && (typeof value === "object" || typeof value === "function") && resolveWrapper(value) !== null);
	}

	/**
	 * Synchronize an existing wrapper proxy with a new wrapper.
	 * @param {function|object} existingProxy - Existing wrapper proxy.
	 * @param {function|object} nextProxy - New wrapper proxy.
	 * @param {object} config - Configuration object for debug logging.
	 * @returns {Promise<boolean>} True when a wrapper update occurred.
	 * @private
	 *
	 * @description
	 * Copies materialization behavior and implementation from the new proxy into the existing
	 * proxy to preserve references during reload operations.
	 *
	 * @example
	 * await this.syncWrapper(existingProxy, nextProxy, this.____config);
	 */
	async syncWrapper(existingProxy, nextProxy, config, collisionMode = "replace", moduleID = null, emitCollisions = false, emptyAt = null) {
		// A node reached again through a member that refers back to it, or to a node above it, is being merged already:
		// the member closes the cycle, as it does in plain JS, and has nothing more to merge.
		const syncing = resolveWrapper(existingProxy);
		// A node merged into itself has nothing to take from itself: the merge would clear its members first and find
		// none left to copy back. A version dispatcher mounted over a node writes the same member twice, once on each
		// of the api's two views, and the second write reaches the node the first one put there (#1188).
		if (syncing !== null && syncing === resolveWrapper(nextProxy)) return false;
		if (syncing === null) return this.#syncWrapperOnce(existingProxy, nextProxy, config, collisionMode, moduleID, emitCollisions, emptyAt);
		if (WeakSetMethods.has(this.#syncing, syncing)) return false;
		WeakSetMethods.add(this.#syncing, syncing);
		try {
			return await this.#syncWrapperOnce(existingProxy, nextProxy, config, collisionMode, moduleID, emitCollisions, emptyAt);
		} finally {
			WeakSetMethods.delete(this.#syncing, syncing);
		}
	}

	/**
	 * The merge {@link ApiManager#syncWrapper} makes, once for each node it merges into.
	 * @param {function|object} existingProxy - Existing wrapper proxy.
	 * @param {function|object} nextProxy - New wrapper proxy.
	 * @param {object} config - Configuration object for debug logging.
	 * @param {string} [collisionMode="replace"] - Collision mode.
	 * @param {string|null} [moduleID=null] - Module the new wrapper belongs to.
	 * @param {boolean} [emitCollisions=false] - Announce collisions.
	 * @param {{paths: Array<string[]>, at: string[]}|null} [emptyAt=null] - Where the add records what it takes over code's writes and deletes (#1733).
	 * @returns {Promise<boolean>} True when a wrapper update occurred.
	 * @private
	 */
	async #syncWrapperOnce(
		existingProxy,
		nextProxy,
		config,
		collisionMode = "replace",
		moduleID = null,
		emitCollisions = false,
		emptyAt = null
	) {
		if (config?.debug?.api) {
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_SYNC_WRAPPER_ENTRY_EXISTING",
				apiPath: resolveWrapper(existingProxy)?.apiPath
			});
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_SYNC_WRAPPER_ENTRY_NEXT",
				apiPath: resolveWrapper(nextProxy)?.apiPath
			});
		}

		// Only two wrapper proxies have wrapper state to sync; anything else is left as it is.
		if (!this.isWrapperProxy(existingProxy) || !this.isWrapperProxy(nextProxy)) {
			return false;
		}

		// resolveWrapper always returns a wrapper for isWrapperProxy-validated proxies; ?? fallbacks are unreachable.
		const existingWrapper = /* v8 ignore next */ resolveWrapper(existingProxy) ?? existingProxy;
		// resolveWrapper always returns a wrapper for isWrapperProxy-validated proxies; ?? fallback is unreachable.
		const nextWrapper = /* v8 ignore next */ resolveWrapper(nextProxy) ?? nextProxy;

		// Force-materialize both sides BEFORE reading their own child keys below. An unmaterialized
		// lazy wrapper's `Object.keys()` reflects only what's been touched SO FAR, not its full
		// eventual key set — every collision-mode branch below decides "does this key already
		// exist" from `existingChildKeys`/`nextChildKeys`, so a still-lazy side makes that decision
		// on incomplete information. Concretely, in "merge" mode this let a same-named sibling that
		// had never been touched get silently discarded via the "key doesn't exist yet" fast path
		// (a bare `Object.defineProperty`) instead of being correctly recognized as already present
		// and kept — the discarded module's own file was never even read, so its lifecycle events
		// never fired and nothing could recover it later. Materializing here (mirroring
		// `setValueAtPath`'s identical parent-materialization guard above) makes every mode's
		// existing/already-there check accurate regardless of which side happens to still be lazy.
		//
		// Neither narrowing option below is safe, so both sides are always materialized unconditionally:
		//   - Skipping this for "replace" (the side about to be discarded): replace's own delete/re-adopt
		//     loop and _recordReplaceShadows() below both iterate existingChildKeys/nextChildKeys directly,
		//     so an incomplete list there silently drops real children from the delete pass, the shadow
		//     capture, AND the copy of nextWrapper's keys onto the survivor — not just from a moot key-exists
		//     check. "replace" needs the accurate list exactly as much as "merge"/"merge-replace" do.
		//   - Deriving keys from lazy metadata instead of materializing (`____childFilePathsPreMaterialize`,
		//     unified-wrapper.mjs): that map is populated ONLY as a side effect of a PRIOR merge-mode
		//     file-vs-folder collision transferring the file side's already-known keys onto the still-lazy
		//     folder side (api-assignment.mjs) — it never contains a lazy wrapper's own undiscovered
		//     children (files the directory scan hasn't reached yet), so it cannot stand in for materializing
		//     a wrapper that reaches syncWrapper without ever having gone through that specific prior step.
		// Also, syncWrapper only runs once two sides are ALREADY colliding at the same apiPath (add()/reload
		// composing two modules together) — never as a speculative/preemptive scan of an untouched module —
		// so "a side that might never otherwise be accessed" does not apply here: both sides are already
		// being composed right now, and correctly composing them requires knowing what each one contains.
		if (existingWrapper.____slothletInternal.mode === "lazy" && !existingWrapper.____slothletInternal.state.materialized) {
			await existingWrapper.___materialize();
		}
		if (nextWrapper.____slothletInternal.mode === "lazy" && !nextWrapper.____slothletInternal.state.materialized) {
			await nextWrapper.___materialize();
		}

		if (config?.debug?.api) {
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_SYNC_WRAPPER_EXISTING",
				apiPath: existingWrapper.apiPath
			});
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_SYNC_WRAPPER_NEXT",
				apiPath: nextWrapper.apiPath
			});
		}

		// Copy materialize function if present (lazy mode support)
		// In merge mode, preserve existing materializer to avoid replacing existing module behavior
		// A lazy wrapper keeps its materializeFunc after it loads, so a lazy replace / merge-replace collision copies it.
		if (nextWrapper.____slothletInternal.materializeFunc && collisionMode !== "merge") {
			existingWrapper.____slothletInternal.materializeFunc = nextWrapper.____slothletInternal.materializeFunc;
		}

		// THE ACTUAL FIX: Transfer _childCache entries directly
		// nextProxy.____impl is empty because buildAPI already moved everything to _childCache
		// We need to transfer the child wrappers from nextWrapper to existingWrapper
		// Transfer children from wrapper properties
		const existingChildKeys = filterList(Objects.keys(existingWrapper), (k) => !isFrameworkReservedKey(k));
		const nextChildKeys = filterList(Objects.keys(nextWrapper), (k) => !isFrameworkReservedKey(k));

		// User-assigned overrides (wrap-on-set, tagged `userAssigned`) must survive selective reload
		// verbatim — not be deleted or have the reloaded module's content merged back into them. Capture
		// them so the delete/re-adopt/copy steps below can leave them untouched (#329).
		const userAssignedKeys = new Set();
		for (let ofIndex = 0, ofList = existingChildKeys; ofIndex < ofList.length; ofIndex++) {
			const k = ofList[ofIndex];
			const w = resolveWrapper(heldMember(existingWrapper, k));
			if (w?.____slothletInternal?.userAssigned) SetMethods.add(userAssignedKeys, k);
		}

		if (config?.debug?.api) {
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_SYNC_WRAPPER_BEFORE_MERGE",
				existingCacheSize: existingChildKeys.length,
				nextCacheSize: nextChildKeys.length
			});
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_SYNC_WRAPPER_NEXT_IMPL_KEYS",
				// nextWrapper.impl is an object or null after construction; `|| {}` keeps Object.keys off a null impl.
				implKeys: Objects.keys(nextWrapper.____slothletInternal.impl || {})
			});
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_SYNC_WRAPPER_NEXT_CHILDCACHE_KEYS",
				childCacheKeys: nextChildKeys
			});
		}

		// Merge child wrappers from next to existing based on collision mode
		// IMPORTANT: _childCache should contain PROXIES (from ___createProxy()), not raw wrappers
		// syncWrapper's collisionMode is always "replace" in tests; the merge else-if branch (arm1) is unreachable.
		// Set true only when existingWrapper's impl is explicitly cleared to null below, pending a
		// future materialization — the ONE case where the shared bookkeeping after this if/else-if/else
		// chain must mark existingWrapper unmaterialized. Every other path through this function leaves
		// existingWrapper's own materialized state exactly as `___materialize()`/`___setImpl()` already
		// set it (see the bookkeeping's own comment below for why re-deriving it from impl's content is
		// wrong).
		let existingImplExplicitlyCleared = false;
		if (collisionMode === "replace") {
			// #3: capture the first module's exclusive members BEFORE ___setImpl detaches them, so
			// removing the overriding module restores its FULL mount (see _recordReplaceShadows).
			this._recordReplaceShadows(existingWrapper, existingChildKeys, nextChildKeys, moduleID);
			// CRITICAL: Use ___setImpl to trigger lifecycle events for ownership tracking
			// This ensures impl:changed fires with the correct moduleID
			// existingWrapper always has ___setImpl and impl is never undefined; the else-if/else branches are unreachable.
			/* v8 ignore else */
			if (existingWrapper.___setImpl && nextWrapper.____slothletInternal.impl !== undefined) {
				// Pass moduleID for correct ownership tracking in lifecycle events
				existingWrapper.___setImpl(nextWrapper.____slothletInternal.impl, moduleID);
				// Unreachable in practice: UnifiedWrapper always initializes impl to null (never
				// undefined) via _cloneImpl(initialImpl) in the constructor. A nextWrapper reaching
				// this point would need impl explicitly set to undefined after construction.
				// Guard kept for future-proofing non-UnifiedWrapper adapters.
			} else if (nextWrapper.____slothletInternal.impl === undefined) {
				// For lazy mode or unmaterialized wrappers, clear the existing impl
				// so that materialization will load the correct module
				existingWrapper.____slothletInternal.impl = null;
				// What the node held is dropped: an adopted function's provenance goes with it (#1159).
				existingWrapper.____slothletInternal.adoptedCallableFrom = null;
				existingImplExplicitlyCleared = true;
			} else {
				// Unreachable in practice: requires existingWrapper to have no ___setImpl method,
				// but every object that passes isWrapperProxy() is a UnifiedWrapper proxy, which
				// always has ___setImpl. This is a defensive fallback for hypothetical adapters.
				// Fallback for non-unified wrappers
				if (nextWrapper.____slothletInternal.impl !== undefined) {
					existingWrapper.____slothletInternal.impl = nextWrapper.____slothletInternal.impl;
					// What the node held is dropped: an adopted function's provenance goes with it (#1159).
					existingWrapper.____slothletInternal.adoptedCallableFrom = null;
					// Update callable status
					if (
						typeof nextWrapper.____slothletInternal.impl === "function" ||
						(nextWrapper.____slothletInternal.impl && typeof nextWrapper.____slothletInternal.impl.default === "function")
					) {
						existingWrapper.isCallable = true;
					}
				}
			}

			// Clear existing children by deleting properties — but keep user-assigned overrides attached
			// and pristine so a selective reload preserves them (#329).
			// What a member the merge deletes held goes with it (#1041): its module-object records are keyed by the
			// module's own object, which the ESM loader keeps for as long as the process runs, so leaving them holds the
			// member — and the tree it still has — reachable for the instance's whole life. A member
			// _recordReplaceShadows kept for a later restore (its whole subtree) stays as it is, records included.
			const keptShadows = new Set();
			for (const ofList of mapValues(this.state.replaceShadows)) {
				for (let ofIndex = 0, ofEntry = ofList; ofIndex < ofEntry.length; ofIndex++) {
					const shadowChild = resolveWrapper(ofEntry[ofIndex].child);
					if (shadowChild !== null) SetMethods.add(keptShadows, shadowChild);
				}
			}
			for (let ofIndex = 0, ofList = existingChildKeys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (SetMethods.has(userAssignedKeys, key)) continue;
				// Read the member by descriptor, never through it: an accessor member runs module code on a read.
				const descriptor = Objects.getOwnPropertyDescriptor(existingWrapper, key);
				const child = descriptor !== undefined && "value" in descriptor ? descriptor.value : undefined;
				delete existingWrapper[key];
				const childWrapper = child === undefined ? null : resolveWrapper(child);
				// A child the incoming module holds at the same key as the same node is re-installed by the copy below,
				// never displaced: the replace can run twice over one mount (the add, then the replay of its own queue),
				// and the second pass would otherwise release the records of the live nodes it re-installs (#1469).
				const nextDescriptor = childWrapper === null ? undefined : Objects.getOwnPropertyDescriptor(nextWrapper, key);
				const nextChild = nextDescriptor !== undefined && "value" in nextDescriptor ? nextDescriptor.value : undefined;
				if (childWrapper !== null && childWrapper !== resolveWrapper(nextChild) && !SetMethods.has(keptShadows, childWrapper))
					releaseReplacedSubtree(child, keptShadows);
			}
			// The file index's dead references go with them (#1041): a module reload that never swept them grew the
			// index by the nodes it replaced, the way a full reload would have before its own sweep.
			pruneDeadLeafRefs(existingWrapper.____slothlet);
			pruneDeadFunctionNodes(existingWrapper.____slothlet);
			existingWrapper.___adoptImplChildren();

			// Also copy any child wrappers that nextWrapper already has
			// (this handles cases where nextWrapper was built with pre-existing children)
			for (let ofIndex = 0, ofList = nextChildKeys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				// A user-assigned override at this key wins over the reloaded module's version (#329).
				if (SetMethods.has(userAssignedKeys, key)) continue;
				// What the copy displaces at this key goes with it (#1041): the child it replaces is off the node from
				// here on, and the records it filled — keyed by objects and functions Node's loader keeps for as long as
				// the process runs — would hold it, and what it still holds, for the instance's whole life. A member
				// _recordReplaceShadows kept for a later restore stays as it is, records included.
				const displacedDescriptor = Objects.getOwnPropertyDescriptor(existingWrapper, key);
				const displaced = displacedDescriptor !== undefined && "value" in displacedDescriptor ? displacedDescriptor.value : undefined;
				// Undefined for an accessor member, so the release step below runs on purpose for it.
				const childValue = heldMember(nextWrapper, key);
				carryMember(existingWrapper, nextWrapper, key);
				const displacedWrapper = displaced === undefined ? null : resolveWrapper(displaced);
				// The copy that re-installs the node it found at the key displaces nothing: the replace can run twice over
				// one mount (the add, then the replay of its own queue), and the second pass would otherwise release the
				// records of the live nodes it re-installs (#1469).
				if (displacedWrapper !== null && displacedWrapper !== resolveWrapper(childValue) && !SetMethods.has(keptShadows, displacedWrapper))
					releaseReplacedSubtree(displaced, keptShadows);
			}
		} else if (collisionMode === "merge") {
			// A plain namespace takes the function the incoming module supplies (#533); one that already
			// has a function keeps it.
			existingWrapper.___adoptCallableImpl(nextWrapper.____slothletInternal.impl);
			// Keep existing, only add new keys
			// CRITICAL: Use hasOwnProperty instead of 'in' to avoid matching ComponentBase
			// prototype getters (e.g., 'config', 'debug') which would prevent child adoption
			for (let ofIndex = 0, ofList = nextChildKeys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const isInternal = isFrameworkReservedKey(key);
				if (!isInternal && !Objects.hasOwn(existingWrapper, key)) {
					this.#recordTaken(emptyAt, existingWrapper, key);
					carryMember(existingWrapper, nextWrapper, key);
				} else if (!isInternal) {
					// Both existing and next have this key - recursively merge if both are wrappers
					// Only recurse if the next child has children to merge (skip leaf wrappers)
					const existingChild = heldMember(existingWrapper, key);
					const nextChild = heldMember(nextWrapper, key);
					if (this.isWrapperProxy(existingChild) && this.isWrapperProxy(nextChild)) {
						// resolveWrapper always returns a wrapper for isWrapperProxy-validated proxies; ?? fallback is unreachable.
						const syncWrapper_nextChildWrapper = /* v8 ignore next */ resolveWrapper(nextChild) ?? nextChild;
						// resolveWrapper always returns a wrapper for isWrapperProxy-validated proxies; ?? fallback is unreachable.
						const syncWrapper_existingChildWrapper = /* v8 ignore next */ resolveWrapper(existingChild) ?? existingChild;
						const syncWrapper_hasGrandChildren = ArrayMethods.some(
							Objects.keys(syncWrapper_nextChildWrapper),
							(k) => !isFrameworkReservedKey(k)
						);
						// #441: distinguish a genuine value leaf from a lazy-unmaterialized NAMESPACE whose
						// children aren't visible yet. A leaf is fully resolved (no materializeFunc); a lazy
						// directory carries a materializeFunc and hasn't materialized, so its own children —
						// and any conflicts among them — are merged later by deferred adoption, NOT here. Both
						// present zero visible grand-children, so `hasGrandChildren` alone would misread the
						// directory as a dropped leaf.
						const syncWrapper_nextIsDeferredNamespace =
							!!syncWrapper_nextChildWrapper.____slothletInternal.materializeFunc &&
							!syncWrapper_nextChildWrapper.____slothletInternal.state?.materialized;
						if (syncWrapper_hasGrandChildren) {
							// Both modules contribute a materialized namespace — they merge (both retained),
							// deeper conflicts resolve recursively below. Announce the container merge once
							// (primary api tree only; the boundApi mirror re-runs this same merge).
							if (emitCollisions) {
								this.emitImplCollision({
									apiPath: syncWrapper_existingChildWrapper.____slothletInternal.apiPath,
									resolution: "merged",
									incoming: moduleID,
									owner: syncWrapper_existingChildWrapper.____slothletInternal.moduleID,
									kind: "namespace",
									collisionMode: "merge"
								});
							}
							await this.syncWrapper(
								existingChild,
								nextChild,
								config,
								collisionMode,
								moduleID,
								emitCollisions,
								this.#recordBelow(emptyAt, [key])
							);
						} else if (syncWrapper_nextIsDeferredNamespace && existingChild !== nextChild) {
							// A namespace both modules contribute, but the incoming side is a still-lazy folder:
							// the nodes merge (both retained).
							if (emitCollisions) {
								this.emitImplCollision({
									apiPath: syncWrapper_existingChildWrapper.____slothletInternal.apiPath,
									resolution: "merged",
									incoming: moduleID,
									owner: syncWrapper_existingChildWrapper.____slothletInternal.moduleID,
									kind: "namespace",
									collisionMode: "merge"
								});
							}
							// Merge its children in now, exactly as for a materialized namespace above: only the
							// existing side's materializer survives a merge, so leaving the incoming folder lazy
							// dropped every child it contributes (#525). The recursive call materializes both sides
							// before comparing their keys. (The same wrapper on both sides — the boundApi pass over a
							// child the api pass already copied across — has nothing to merge and stays lazy.)
							await this.syncWrapper(
								existingChild,
								nextChild,
								config,
								collisionMode,
								moduleID,
								emitCollisions,
								this.#recordBelow(emptyAt, [key])
							);
						} else if (
							existingChild !== nextChild &&
							unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(syncWrapper_nextChildWrapper.____slothletInternal.impl) &&
							!unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(syncWrapper_existingChildWrapper.____slothletInternal.impl)
						) {
							// A plain namespace both modules reach, the incoming side's node a callable: the callable
							// takes the slot whatever the add order (O09), as the api-assignment path already does for
							// a collision at the slot itself. The namespace keeps its own wrapper — so every child it
							// holds stays — and takes the function as its impl, which the recursion's own merge does
							// once both sides are materialized (a lazy namespace must load first: an impl adopted
							// before its materialization makes the loader discard the folder's content, #1159). The
							// recursion then adds the incoming node's own members on top, as for any merged namespace.
							await this.syncWrapper(
								existingChild,
								nextChild,
								config,
								collisionMode,
								moduleID,
								emitCollisions,
								this.#recordBelow(emptyAt, [key])
							);
						} else if (emitCollisions) {
							// A terminal leaf both modules define — under `merge` the FIRST writer wins, so the
							// incoming leaf is silently dropped. impl:created fired only for the winner, so
							// impl:collision is the only public signal that the loser existed.
							this.emitImplCollision({
								apiPath: syncWrapper_existingChildWrapper.____slothletInternal.apiPath,
								resolution: "dropped",
								incoming: moduleID,
								owner: syncWrapper_existingChildWrapper.____slothletInternal.moduleID,
								kind: "value",
								collisionMode: "merge"
							});
						}
					}
				}
			}
		} else {
			// merge-replace — the only in-place mode left to handle: `replace` and `merge` are handled
			// above, and skip/warn/error never reach syncWrapper (mutateApiValue runs only for
			// merge/merge-replace). nextChildKeys already excludes `_`/`__` keys (built above), so no
			// per-key internal guard is needed. Add new keys and replace existing.
			// The incoming module's function fills the namespace's function slot, replacing an existing one (#533).
			// The keys go with it: the adoption runs before this merge, and the host's members the function
			// carries (#1732) must not sit under an incoming child of the same name.
			existingWrapper.___adoptCallableImpl(nextWrapper.____slothletInternal.impl, true, nextChildKeys);
			for (let ofIndex = 0, ofList = nextChildKeys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const childValue = heldMember(nextWrapper, key);
				// Use hasOwnProperty to avoid matching ComponentBase prototype getters
				if (Objects.hasOwn(existingWrapper, key)) {
					// Both exist - recursively sync if both are wrappers (preserves wrapper identity)
					const existingChild = heldMember(existingWrapper, key);
					if (this.isWrapperProxy(existingChild) && this.isWrapperProxy(childValue)) {
						// A namespace both modules contribute to merges RECURSIVELY (children coexist, deeper conflicts
						// resolve the same way); a terminal leaf is replaced by the second module's wrapper. Replacing
						// SWAPS the live child rather than mutating the first module's wrapper in place, so the first's
						// recorded ownership value survives and remove() can revert the overwritten leaf back to it. #5
						// resolveWrapper always returns a wrapper for isWrapperProxy-validated proxies; ?? fallback is unreachable.
						const nextChildWrapper = /* v8 ignore next */ resolveWrapper(childValue) ?? childValue;
						const hasGrandChildren = ArrayMethods.some(Objects.keys(nextChildWrapper), (k) => !isFrameworkReservedKey(k));
						// A still-lazy incoming folder is a namespace too, whose children are not visible yet:
						// merge it rather than swapping it in, which dropped the existing side's children (#525).
						// The recursive call materializes both sides before comparing their keys.
						const nextIsDeferredNamespace =
							existingChild !== childValue &&
							!!nextChildWrapper.____slothletInternal.materializeFunc &&
							!nextChildWrapper.____slothletInternal.state?.materialized;
						if (hasGrandChildren || nextIsDeferredNamespace) {
							await this.syncWrapper(existingChild, childValue, config, collisionMode, moduleID, false, this.#recordBelow(emptyAt, [key]));
						} else if (
							existingChild !== childValue &&
							unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(nextChildWrapper.____slothletInternal.impl) &&
							(!unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(resolveWrapper(existingChild)?.____slothletInternal.impl) ||
								resolveWrapper(existingChild)?.____slothletInternal.adoptedCallableFrom === nextChildWrapper.____slothletInternal.impl ||
								// A node a merge-replace carries the host's members on (#1732) holds them in its
								// layer: the incoming function takes the slot the way the first one did, and the
								// recursion's adoption carries the layer's members on. Swapping the incoming
								// wrapper in outright would drop the carry and every write made through the node
								// with it.
								isCarryLayer(resolveWrapper(existingChild)?.____slothletInternal.impl))
						) {
							// A plain namespace holds the slot, the incoming side's node a callable: the callable
							// takes the slot under merge-replace as well (O09), and the namespace's children merge
							// on — the incoming module's member winning a conflict (O02). Swapping the incoming
							// wrapper in outright would drop the namespace's children instead. The recursion's own
							// merge does the adoption once both sides are materialized (#1159). A node this merge
							// already gave the function (the boundApi mirror re-runs it, and the adoption is
							// recognizable by the raw impl it took) merges again as a no-op rather than being
							// swapped out, which would drop the children it kept.
							await this.syncWrapper(existingChild, childValue, config, collisionMode, moduleID, false, this.#recordBelow(emptyAt, [key]));
						} else {
							this.#recordTaken(emptyAt, existingWrapper, key);
							delete existingWrapper[key];
							carryMember(existingWrapper, nextWrapper, key);
						}
					} else {
						// A child that is not a wrapper on either side (a primitive a host write stored as it is) is
						// overwritten outright.
						this.#recordTaken(emptyAt, existingWrapper, key);
						delete existingWrapper[key];
						carryMember(existingWrapper, nextWrapper, key);
					}
				} else {
					// New key - add it
					this.#recordTaken(emptyAt, existingWrapper, key);
					carryMember(existingWrapper, nextWrapper, key);
				}
			}
		}

		// Only the "replace" branch's explicit-clear-to-null case needs existingWrapper marked
		// unmaterialized here. Every other path (___setImpl, and "merge"/"merge-replace"'s child-key
		// copying, which never touches existingWrapper's own impl) already leaves
		// existingWrapper.____slothletInternal.state exactly as `___materialize()`/`___setImpl()` set it —
		// both unconditionally mark materialized=true and clear inFlight on real completion, regardless
		// of what the actual content turns out to be. A prior version of this block re-derived
		// "materialized" from impl's own value/type instead of trusting that — first misreading a
		// legitimately callable impl (a self-named single-file lazy folder) as unmaterialized, which let
		// a later access re-run `___materialize()` and double-fire `_onWrapperMaterialized()`, corrupting
		// the global unmaterialized-lazy-wrapper count (#364 review); the equivalent content-based check
		// would misread any other falsy-by-type-check impl (e.g. a legitimate null/undefined export) the
		// same way. Content is never a valid signal for "was this wrapper actually materialized."
		// existingImplExplicitlyCleared is only ever set inside the same branch the surrounding
		// if/else-if/else chain already marks unreachable in practice (nextWrapper.impl can never
		// legitimately be undefined — see that branch's own comment), so the TRUE arm is unreachable too.
		/* v8 ignore if */
		if (existingImplExplicitlyCleared && existingWrapper.____slothletInternal.state) {
			existingWrapper.____slothletInternal.state.materialized = false;
			existingWrapper.____slothletInternal.state.inFlight = false;
		}

		return true;
	}

	/**
	 * Record the first module's exclusive members that a cross-module `replace` shadows off the live
	 * surface, so a later remove of the overriding module can restore the first module's FULL mount. (#3)
	 * @param {object} existingWrapper - Raw container wrapper being overwritten (still holds the first module's children).
	 * @param {string[]} existingChildKeys - The container's current child keys.
	 * @param {string[]} nextChildKeys - The overriding module's child keys.
	 * @param {string|null} moduleID - The overriding module's id.
	 * @returns {void}
	 * @private
	 *
	 * @description
	 * `replace` wholesale-swaps the visible surface: the overriding module's keys win and the first
	 * module's EXCLUSIVE members (present on the existing container, absent from the incoming one) are
	 * deleted from the surface. Ownership still records the first module as their owner, but the live
	 * child wrappers are detached — and a namespace cannot be faithfully rebuilt from the ownership
	 * value alone (its impl is depleted once its children are adopted). So capture the actual detached
	 * child wrappers, keyed by the overriding module, and re-attach them on its removal.
	 *
	 * Only members owned by a DIFFERENT module are shadowed: a module replacing itself (an explicit
	 * same-moduleID re-add / reload) genuinely drops the export and must not resurrect it. Runs once
	 * per API tree (api + boundApi both flow through syncWrapper), capturing each tree's own container
	 * + child so the re-attach restores both.
	 */
	_recordReplaceShadows(existingWrapper, existingChildKeys, nextChildKeys, moduleID) {
		const ownership = this.slothlet.handlers.ownership;
		// Shadowing needs ownership to tell a cross-module override from a self-replace, and a moduleID to record the
		// shadow under; the add/reload flow supplies one, a direct syncWrapper call (moduleID defaults to null) does not.
		// Without either the feature no-ops.
		if (!ownership || !moduleID) return;
		const moduleIDKey = String(moduleID);
		// syncWrapper's replace path always operates on a NAMED container (a top-level or nested mount
		// key), so apiPath is non-empty; the api root itself is never synced through here.
		const containerPath = existingWrapper.____slothletInternal.apiPath;
		const nextSet = setFrom(nextChildKeys);
		// A member of an object module code created stands in the node's value until something reads it, so the node's
		// keys do not name it: the record of what was created does.
		const createdBeneath = ownership.createdKeys(containerPath);
		// The members this replace takes off the api, marked in one walk of the registry at the end.
		const hidden = new Set();
		for (
			let ofIndex = 0, ofList = setToArray(setFrom(concatLists(existingChildKeys, createdBeneath)));
			ofIndex < ofList.length;
			ofIndex++
		) {
			const key = ofList[ofIndex];
			// A member the overriding module also provides is co-owned/overwritten — the per-path
			// rollback reverts it on removal, so it is not a shadow. Its whole subtree is the overriding
			// module's while it is live, though: what another module had under it is off the api, so that
			// module owns none of it until the rollback puts it back.
			if (SetMethods.has(nextSet, key)) {
				const existingOwner = resolveWrapper(heldMember(existingWrapper, key))?.____slothletInternal?.moduleID;
				const madeByOther =
					existingOwner == null &&
					ArrayMethods.some(
						ownership.getPathHistory(`${containerPath}.${key}`),
						(entry) => entry.source === CREATED_SOURCE && String(entry.moduleID) !== moduleIDKey
					);
				if (madeByOther || (existingOwner != null && splitText(String(existingOwner), MODULE_ID_SEPARATOR)[0] !== moduleIDKey)) {
					SetMethods.add(hidden, key);
				}
				continue;
			}
			const owner = ownership.getCurrentOwner(`${containerPath}.${key}`);
			if (!owner) {
				// Nobody's now, with a record: an earlier replace holds it off the api, and this one does too.
				if (ownership.getPathHistory(`${containerPath}.${key}`).length > 0) SetMethods.add(hidden, key);
				continue;
			}
			// A module replacing itself (a same-moduleID re-add / reload) genuinely drops the export —
			// do not shadow it, or the removed export would wrongly reappear.
			if (String(owner.moduleID) === moduleIDKey) continue;
			const child = heldMember(existingWrapper, key);
			// Nobody's value is live at the member while it is off the api, so nobody owns it until it is put back: the
			// record of a plain value as much as that of a node.
			SetMethods.add(hidden, key);
			// A primitive stored by a write has no subtree to preserve.
			if (!this.isWrapperProxy(child)) continue;
			let list = MapMethods.get(this.state.replaceShadows, moduleIDKey);
			if (!list) {
				list = [];
				MapMethods.set(this.state.replaceShadows, moduleIDKey, list);
			}
			listPush(list, { container: existingWrapper, key, child, ownerModuleID: String(owner.moduleID) });
			// Off the api surface, nothing can load it, so its unloaded wrappers stop counting until it is
			// put back; otherwise materialize.wait() never settles while it is hidden.
			this._setShadowParked(child, true);
		}
		if (SetMethods.size(hidden) > 0) ownership.shadowSubtree(containerPath, moduleIDKey, hidden);
	}

	/**
	 * Park or unpark the lazy wrappers of a member a forced replace hides, so the materialization count
	 * leaves out what is off the api surface (#588).
	 * @param {unknown} node - The hidden member, or one of its descendants.
	 * @param {boolean} parked - True to park, false to put back in the count.
	 * @param {Set<object>} [seen] - Wrappers already visited.
	 * @returns {void}
	 * @private
	 */
	_setShadowParked(node, parked, seen = new Set()) {
		const raw = resolveWrapper(node);
		if (!raw || SetMethods.has(seen, raw)) return;
		SetMethods.add(seen, raw);
		raw.___trackLazyLoad(parked ? "park" : "unpark");
		for (let ofIndex = 0, ofList = Objects.keys(raw); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Objects.getOwnPropertyDescriptor(raw, key);
			if (descriptor && "value" in descriptor) this._setShadowParked(descriptor.value, parked, seen);
		}
	}

	/**
	 * Whether a wrapper is the live node at its own apiPath in the api tree (#555).
	 * @param {?object} raw - A raw wrapper, or null for a non-wrapper value.
	 * @returns {boolean} True when walking the tree from the root along the wrapper's apiPath reaches it.
	 * @private
	 *
	 * @description
	 * The walk reads raw wrappers' own properties (children are own data properties), so no proxy trap
	 * runs and nothing materializes.
	 */
	#isLiveWrapper(raw) {
		if (!raw) return false;
		let node = this.slothlet.api;
		for (let ofIndex = 0, ofList = splitText(String(raw.____slothletInternal.apiPath), "."); ofIndex < ofList.length; ofIndex++) {
			const segment = ofList[ofIndex];
			node = (resolveWrapper(node) ?? node)?.[segment];
		}
		return resolveWrapper(node) === raw;
	}

	/**
	 * Invalidate every UnifiedWrapper found in a rejected candidate's subtree, so a still-in-flight
	 * `loader.materialize: true` materialization cannot re-apply the rejected content later.
	 * @param {unknown} api - Candidate subtree (or leaf) to walk.
	 * @param {WeakSet} [visited] - Cycle guard for the recursive walk.
	 * @param {?Array<object>} [liveKept=null] - When given, a wrapper that is still the live node at its own
	 *   apiPath is left alone (with everything beneath it) and pushed here instead. A removed module's
	 *   captured wrapper can be the very namespace other modules merged their children into, so a removal
	 *   invalidates only what its restore/delete pass actually detached (#555).
	 * @returns {void}
	 * @private
	 *
	 * @description
	 * `___createProxy()` can kick off a wrapper's `___materialize()` in the background before
	 * `setValueAtPath()`'s collision decision is even known. When that decision rejects the
	 * candidate, `revertSpeculativeSubtree()` correctly undoes ownership/raw-capture state
	 * immediately — but the in-flight materialization is a separate, already-running async
	 * operation with no way to know it was rejected. Left alone, its eventual completion calls
	 * `___setImpl()`, which re-emits `impl:changed` and re-captures the never-mounted module,
	 * undoing the revert that already ran. `___invalidate()` (its own `invalid` flag) is checked by
	 * `___materialize()` both before starting and again after its async work resolves, so
	 * invalidating here — even after materialization has already begun — stops it from applying its
	 * result at all (#372 review, suppressed finding).
	 *
	 * @example
	 * this.invalidateSpeculativeWrappers(rootSource[key]);
	 */
	invalidateSpeculativeWrappers(api, visited = new WeakSet(), liveKept = null) {
		if (!api || (typeof api !== "object" && typeof api !== "function")) return;
		if (WeakSetMethods.has(visited, api)) return;
		WeakSetMethods.add(visited, api);
		if (liveKept && this.#isLiveWrapper(resolveWrapper(api))) {
			listPush(liveKept, api);
			return;
		}

		// Children FIRST, parent LAST: ___invalidate() deletes every one of its own child
		// properties as part of invalidating a wrapper. Invalidating the parent before walking
		// Object.entries(api) leaves nothing to enumerate — the recursive descent below would never
		// reach a single nested wrapper, so any in-flight background materialization on a deeper
		// node survives this call entirely (#372/#373 review, suppressed finding).
		// Members are read by descriptor: an accessor holds no wrapper of its own, and it is the module's code, which
		// runs when something reads it, never as a side effect of this walk (#597).
		for (let ofIndex = 0, ofList = Objects.keys(api); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const skipProps = ["___materialize", "____impl", "____slothletInternal"];
			if (ArrayMethods.includes(skipProps, key)) continue;
			const value = dataMemberOf(api, key);
			if (typeof value === "function" || (value && typeof value === "object")) {
				this.invalidateSpeculativeWrappers(value, visited, liveKept);
			}
		}

		resolveWrapper(api)?.___invalidate();
	}

	/**
	 * Recursively mutate an existing API value to match a new value.
	 * @param {function|object} existingValue - Existing value to mutate.
	 * @param {unknown} nextValue - New value to apply.
	 * @param {object} options - Mutation options.
	 * @param {boolean} options.removeMissing - Remove properties not present in nextValue.
	 * @param {object} config - Configuration object for debug logging.
	 * @returns {Promise<void>}
	 * @private
	 *
	 * @description
	 * Uses unified mergeApiObjects logic from api_assignment.mjs to ensure consistent
	 * merge behavior between initial build and hot reload.
	 *
	 * @example
	 * await this.mutateApiValue(existing, next, { removeMissing: true }, this.____config);
	 */
	async mutateApiValue(existingValue, nextValue, options, config) {
		if (config?.debug?.api) {
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_MUTATE_API_VALUE_CALLED",
				existingType: typeof existingValue,
				nextType: typeof nextValue
			});
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_MUTATE_API_VALUE_WRAPPER_STATUS",
				existingIsWrapper: this.isWrapperProxy(existingValue),
				nextIsWrapper: this.isWrapperProxy(nextValue)
			});
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_MUTATE_API_VALUE_NEXT_VALUE",
				nextValue
			});
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_MUTATE_API_VALUE_NEXT_VALUE_KEYS",
				// A null or undefined next value (a member being cleared) has no keys to list.
				nextValueKeys: nextValue ? Objects.keys(nextValue) : []
			});
		}

		if (existingValue === nextValue) {
			return;
		}

		// If both are wrapper proxies, sync them
		if (this.isWrapperProxy(existingValue) && this.isWrapperProxy(nextValue)) {
			if (config?.debug?.api) {
				this.slothlet.debug("api", {
					key: "DEBUG_MODE_MUTATE_API_VALUE_SYNC_WRAPPERS"
				});
			}
			await this.syncWrapper(
				existingValue,
				nextValue,
				config,
				options.collisionMode,
				options.moduleID,
				options.emitCollisions,
				options.emptyAt ?? null
			);
			return;
		}

		// If existing is a wrapper but next is a plain object with children,
		// merge each child into the wrapper instead of replacing
		if (this.isWrapperProxy(existingValue) && !this.isWrapperProxy(nextValue)) {
			// Check if next is an object or function with properties
			const nextIsObjectLike = nextValue && (typeof nextValue === "object" || typeof nextValue === "function");
			const nextHasKeys = nextIsObjectLike && Objects.keys(nextValue).length > 0;

			// A restore's callable next takes the slot: its keys are the carry layer's (#1732) or its own,
			// and the set below keeps them — merging them as members alone would drop the function (#1796).
			// A merge or merge-replace function next stays a loss in this branch (its members merge, the
			// node's function stands): a merge-replace add's function takes the slot in the add pipeline
			// before this runs, and a restore reaches it as `replace`.
			if (nextHasKeys && !(typeof nextValue === "function" && options.collisionMode === "replace")) {
				if (config?.debug?.api) {
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_MUTATE_API_VALUE_MERGE_INTO_WRAPPER"
					});
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_MUTATE_API_VALUE_MERGE_KEYS",
						keys: Objects.keys(nextValue)
					});
				}
				// Merge each child from nextValue into the existing wrapper
				await this.slothlet.builders.apiAssignment.mergeApiObjects(existingValue, nextValue, {
					removeMissing: options.removeMissing,
					mutateExisting: true,
					allowOverwrite: true,
					syncWrapper: FunctionMethods.bind(this.syncWrapper, this),
					collisionMode: options.collisionMode,
					moduleID: options.moduleID
				});
				return;
			}

			// Fallback: a next this branch does not merge as members — one with no keys, or a function next
			// under `replace`, whose keys are the carry layer's or its own — takes the slot via ___setImpl.
			const existingValueRaw = resolveWrapper(existingValue);
			// This branch is entered only when isWrapperProxy(existingValue) held, which means resolveWrapper returned its
			// wrapper, so the FALSE arm is unreachable.
			/* v8 ignore else */
			if (existingValueRaw !== null) {
				if (config?.debug?.api) {
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_MUTATE_API_VALUE_SETIMPL_FALLBACK"
					});
				}
				// Pass options.moduleID through explicitly — omitting it makes ___setImpl() fall back
				// to the wrapper's OWN stale metadata (the module being REPLACED), so the impl:changed
				// event it emits misattributes the new content to the old owner. A restore/rollback
				// write reusing this same wrapper (e.g. reverting a removed module's leaf back to the
				// previous owner) would then have RoutineManager capture the restored function under
				// the WRONG (just-removed) moduleID — a phantom entry that duplicates the real one and
				// invokes the same function twice (#372 review).
				existingValueRaw.___setImpl(resolveWrapper(nextValue)?.____impl ?? nextValue, options.moduleID);
				return;
			}
		}

		// Use unified merge logic for objects
		if (existingValue && typeof existingValue === "object" && nextValue && typeof nextValue === "object") {
			await this.slothlet.builders.apiAssignment.mergeApiObjects(existingValue, nextValue, {
				removeMissing: options.removeMissing,
				mutateExisting: true,
				allowOverwrite: true,
				syncWrapper: FunctionMethods.bind(this.syncWrapper, this),
				collisionMode: options.collisionMode,
				moduleID: options.moduleID
			});
			return existingValue;
		}

		// For primitives and functions, return the next value
		return nextValue;
	}

	/**
	 * Set a value at a path within an API root.
	 * @param {function|object} root - API root object.
	 * @param {string[]} parts - Path segments.
	 * @param {unknown} value - New value to assign.
	 * @param {object} options - Assignment options.
	 * @param {boolean} options.mutateExisting - Mutate existing values in place.
	 * @param {boolean} options.allowOverwrite - Allow overwriting existing values.
	 * @param {string} [options.collisionMode] - Collision handling mode (skip/warn/replace/merge/error).
	 * @returns {Promise<boolean>} True if value was set, false if skipped due to collision.
	 * @throws {SlothletError} When overwrite is not allowed or collision mode is "error".
	 * @private
	 *
	 * @description
	 * Writes a new value at the requested path with configurable collision handling.
	 * Supports five collision modes:
	 * - skip: Silently ignore collision, keep existing
	 * - warn: Warn about collision, keep existing
	 * - replace: Replace existing value completely
	 * - merge: Merge properties (preserve original + add new)
	 * - error: Throw error on collision
	 *
	 * @example
	 * await this.setValueAtPath(api, ["plugins"], newApi, {
	 *   mutateExisting: true,
	 *   allowOverwrite: true,
	 *   collisionMode: "merge"
	 * });
	 */
	async setValueAtPath(root, parts, value, options) {
		// An unloaded lazy node cannot tell its own `name` / `length` answer from a member of that name
		// until it loads (#571). Step through the intermediate segments once, loading only the nodes
		// this path reaches by such a name, so the synchronous walk below reads real members. A path with
		// no such segment needs no walk, and mounts without yielding first, as before.
		const intermediate = copyList(parts, 0, -1);
		if (ArrayMethods.some(intermediate, isWrapperAnsweredName)) {
			let node = root;
			for (let ofIndex = 0, ofList = intermediate; ofIndex < ofList.length; ofIndex++) {
				const part = ofList[ofIndex];
				({ value: node } = await loadApiMember(node, part));
				if (!node || (typeof node !== "object" && typeof node !== "function")) break;
			}
		}
		const parentOptions = { moduleID: options.moduleID, sourceFolder: options.sourceFolder };
		let parent = this.ensureParentPath(root, parts, parentOptions);
		const finalKey = parts[parts.length - 1];

		// Materialize a lazy-unmaterialized parent BEFORE probing for an existing child.
		// Reading `parent[finalKey]` on a lazy wrapper whose children aren't loaded yet
		// fabricates a deferred "waiting proxy" for any key (the lazy get trap can't know
		// the key is absent until the folder is materialized). That fabricated proxy reads
		// back as a wrapper proxy and is mistaken for a real existing child below, turning a
		// fresh nested mount (e.g. add("shared.b", …) where "shared" is an unmaterialized lazy
		// sub-container) into a spurious collision: the merge then copies the new module's
		// leaves directly onto the parent and the intended namespace level ("b") is dropped.
		// A parent that is the mount root (e.g. add("ns", …)) materializes during its own mount,
		// so this never bites the named-mount case — only lazy sub-containers created as a side
		// effect of a root ("") add. Materializing first makes the probe reflect the real child
		// set, so an absent key correctly reads as `undefined` (no collision) and the new value
		// is assigned as a genuine nested namespace.
		// A parent reached through a node that had not loaded is a stand-in for the path below it, which a write is made
		// on only once that node loads (#653): the path is walked again once it has, so the mount lands on the real
		// parent, created where the loaded node has none.
		// Each walk loads a node further down the path, so the path's length bounds the walks.
		let parentWrapper = resolveWrapper(parent);
		for (
			let walk = 0;
			walk < parts.length &&
			parentWrapper &&
			parentWrapper.____slothletInternal.mode === "lazy" &&
			!parentWrapper.____slothletInternal.state.materialized;
			walk += 1
		) {
			await parentWrapper.___materialize();
			if (!isLazyStandIn(parent)) break;
			parent = this.ensureParentPath(root, parts, parentOptions);
			parentWrapper = resolveWrapper(parent);
		}

		// ensureParentPath hands back the root itself for a one-segment path, so a call with no root has no parent here
		// (and fails on the write below, as a write on null does). A member read (#571): a wrapper's own answer for
		// `name` / `length` is not an existing value.
		const existing = parent ? readApiMember(parent, finalKey) : undefined;
		// A call that names no collision mode merges.
		const collisionMode = options.collisionMode || "merge";
		const moduleID = options.moduleID; // Extract moduleID for lifecycle events
		// #441: addApiComponent writes to BOTH the api and boundApi trees in two separate
		// setValueAtPath calls (boundApi is a pass-through proxy over api, so the same underlying
		// wrappers are re-merged). Gate impl:collision emission to the primary api tree so each real
		// collision announces exactly once, not once per tree.
		const emitCollisions = root === this.slothlet.api;

		this.slothlet.debug("api", {
			key: "DEBUG_MODE_SET_VALUE_AT_PATH",
			finalKey,
			existingType: typeof existing,
			valueType: typeof value,
			collisionMode,
			options
		});

		// Handle collision based on mode
		if (existing !== undefined) {
			// `boundApi` is a pure pass-through Proxy over `api` (get/set/has/ownKeys all delegate to
			// `this.api`, never storing anything of its own — src/slothlet.mjs's boundApi construction).
			// addApiComponent always writes the SAME `value` to both `this.slothlet.api` and
			// `this.slothlet.boundApi` in two separate setValueAtPath calls. For a brand-new key, the
			// first call (against `api`) assigns it directly (no `existing`); by the time the second
			// call runs (against `boundApi`), reading `boundApi[finalKey]` already mirrors that
			// just-written value back from `api` — so `existing` here is the very value THIS SAME add
			// operation just placed, not a foreign collision. "replace"/"merge" already tolerate this
			// silently via mutateApiValue's own `existingValue === nextValue` no-op guard; "error"/
			// "skip"/"warn" branch before ever reaching that guard, so a fresh, uncontested add under
			// collision.api: "error" would otherwise throw on its own boundApi mirror every time. Treat
			// an identical-reference "collision" as a no-op success across every mode, uniformly,
			// before any mode-specific branch — a GENUINE collision (a different value already at this
			// path) is unaffected and still handled below.
			if (existing === value) {
				return true;
			}
			if (collisionMode === "error") {
				throw new this.SlothletError("API_PATH_INVALID", {
					path: segmentsOf(ArrayMethods.join(parts, ".")),
					reason: translate("API_PATH_REASON_COLLISION_ERROR"),
					index: undefined,
					segment: undefined
				});
			}

			if (collisionMode === "skip") {
				this.slothlet.debug("api", {
					key: "DEBUG_MODE_SET_VALUE_AT_PATH_SKIP_COLLISION",
					path: ArrayMethods.join(parts, "."),
					mode: "skip"
				});
				return false;
			}

			if (collisionMode === "warn") {
				new this.SlothletWarning("WARNING_COLLISION_PATH_KEPT", {
					path: segmentsOf(ArrayMethods.join(parts, "."))
				});
				return false;
			}

			if (collisionMode === "replace") {
				const existingIsObject = typeof existing === "object" || typeof existing === "function";
				const valueIsObject = typeof value === "object" || typeof value === "function";

				if (existingIsObject && valueIsObject) {
					if (emitCollisions) {
						// #441: replace swaps the incoming contribution onto the slot, shadowing the existing
						// owner. Announce once, from the primary api tree only (boundApi re-runs this).
						const replacedWrapper = resolveWrapper(existing);
						// `existing` is a composed wrapper, except at a versioned logical path, which holds the
						// version dispatcher.
						if (replacedWrapper) {
							this.emitImplCollision({
								apiPath: ArrayMethods.join(parts, "."),
								resolution: "replaced",
								incoming: moduleID,
								owner: replacedWrapper.____slothletInternal.moduleID,
								kind: replacedWrapper.____slothletInternal.isCallable ? "value" : "namespace",
								collisionMode: "replace"
							});
						}
					}
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_SET_VALUE_AT_PATH_REPLACE_MERGE",
						path: ArrayMethods.join(parts, "."),
						mode: "replace"
					});
					// Replace mode: call mutateApiValue to preserve wrapper, syncWrapper will clear children.
					// Most branches mutate `existing` in place and return undefined (or `existing` itself,
					// a harmless self-write) — but the primitives/functions fallback (neither side is a
					// wrapper, and existing isn't a plain object to merge into, e.g. a bare function like
					// a routine's stacked callable) performs NO mutation and just returns `value` for the
					// caller to assign. Discarding that return silently dropped the replacement entirely,
					// leaving the stale existing value live even though this reported success (#372 review).
					const mutated = await this.mutateApiValue(
						existing,
						value,
						{
							removeMissing: false,
							allowOverwrite: true,
							collisionMode: "replace",
							moduleID,
							emitCollisions
						},
						this.____config
					);
					if (mutated !== undefined) {
						this.#beforeRootChange(parent);
						frameworkWrite(parent, () => {
							parent[finalKey] = mutated;
						});
					}
					return true;
				} else {
					// Primitives - just replace
					this.#beforeRootChange(parent);
					frameworkWrite(parent, () => {
						parent[finalKey] = value;
					});
					return true;
				}
			}

			// Any other mode falls through to the plain overwrite below.
			if (collisionMode === "merge" || collisionMode === "merge-replace") {
				const existingIsObject = typeof existing === "object" || typeof existing === "function";
				const valueIsObject = typeof value === "object" || typeof value === "function";

				if (existingIsObject && valueIsObject) {
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_SET_VALUE_AT_PATH_MERGE_PROPS",
						mode: collisionMode
					});
					// See the "replace" branch above for why the return value must be captured and
					// applied — the primitives/functions fallback performs no mutation itself (#372
					// review).
					const mutated = await this.mutateApiValue(
						existing,
						value,
						{
							removeMissing: false,
							allowOverwrite: true,
							collisionMode,
							moduleID,
							emitCollisions,
							emptyAt: this.#recordBelow(options.emptyAt ?? null, parts)
						},
						this.____config
					);
					if (mutated !== undefined) {
						this.#beforeRootChange(parent);
						frameworkWrite(parent, () => {
							parent[finalKey] = mutated;
						});
					}
					return true;
				} else {
					// Can't merge primitives - a handled hot-reload failure: keep the existing value and
					// continue WITHOUT throwing. The warning prints unless the instance is silent; the impl:error
					// event fires regardless of `silent`, carrying a non-thrown SlothletError so
					// programmatic observers can react to the rejected mutation (#148).
					const apiPath = ArrayMethods.join(parts, ".");
					new this.SlothletWarning("WARNING_COLLISION_MERGE_PRIMITIVES", { path: segmentsOf(apiPath) });
					await this.emitImplDiagnostic("error", {
						apiPath,
						code: "WARNING_COLLISION_MERGE_PRIMITIVES",
						context: { path: segmentsOf(apiPath) },
						source: "addApi",
						moduleID,
						error: new this.SlothletError("WARNING_COLLISION_MERGE_PRIMITIVES", { path: segmentsOf(apiPath) })
					});
					return false;
				}
			}
		}

		// No collision - simple assignment
		this.slothlet.debug("api", {
			key: "DEBUG_MODE_SET_VALUE_AT_PATH_ASSIGN",
			finalKey
		});
		this.#recordTaken(this.#recordBelow(options.emptyAt ?? null, copyList(parts, 0, -1)), parent, finalKey);
		this.#beforeRootChange(parent);
		frameworkWrite(parent, () => {
			parent[finalKey] = value;
		});
		return true;
	}

	/**
	 * Delete a value at a path and prune empty parents.
	 * @param {function|object} root - API root object.
	 * @param {string[]} parts - Path segments.
	 * @param {object} [options] - Options.
	 * @param {boolean} [options.prune=true] - Whether emptied parents are pruned off the api, each forgetting its
	 *   ownership. A caller that must leave the tree and the ownership records as a runtime delete leaves them
	 *   passes `false` (#1711): a runtime delete takes a member off its node without pruning the namespace above
	 *   it or forgetting anyone's records there, and a take-off made for a reload's replay stands for one.
	 * @param {boolean} [options.emitRemoved=true] - Whether the delete announces `impl:removed` for the member it
	 *   takes off. A take-off made for a reload's replay stands for the runtime delete the host made, which announced
	 *   nothing, so it passes `false` — announcing the rebuilt member's removal would read as a removal the reload
	 *   made of a member the host had already taken off.
	 * @returns {Promise<boolean>} True when a value was deleted.
	 * @private
	 *
	 * @description
	 * Removes the property at the provided path and cleans up any empty parent objects.
	 *
	 * @example
	 * const deleted = await await this.deletePath(api, ["plugins", "tools"]);
	 */
	async deletePath(root, parts, options = {}) {
		let current = root;
		const stack = [];
		const walked = [];
		/**
		 * Whether the node `holder` holds at `key` is an alias: another node stored there, whose own api path is not
		 * `atPath` (#625).
		 * @param {*} holder - The node holding the member.
		 * @param {string} key - The member.
		 * @param {string} atPath - The path the member is reached at.
		 * @returns {boolean} Whether it is an alias.
		 */
		// Paths are the instance's api paths only from its api root; a removal from any other root has no aliases to tell.
		const fromApiRoot = root === this.slothlet.api || root === this.slothlet.boundApi;
		const isAlias = (holder, key, atPath) => {
			if (!fromApiRoot) return false;
			const member = this.#rawMember(holder, key);
			const node = member.found ? resolveWrapper(member.value) : null;
			return node !== null && String(node.____slothletInternal.apiPath ?? "") !== atPath;
		};
		for (let ofIndex = 0, ofList = copyList(parts, 0, -1); ofIndex < ofList.length; ofIndex++) {
			const part = ofList[ofIndex];
			if (!current || (typeof current !== "object" && typeof current !== "function")) {
				return false;
			}
			listPush(stack, { parent: current, key: part });
			listPush(walked, part);
			// Nothing at this path is removed through an alias: the node there is another node, which keeps what it holds.
			if (isAlias(current, part, ArrayMethods.join(walked, "."))) return false;
			// The node itself, never the view a read under a module's identity hands back: a removal a module
			// started is the framework's write, not the module's (#625).
			current = readApiMember(current, part);
		}

		const finalKey = parts[parts.length - 1];
		if (!current || (typeof current !== "object" && typeof current !== "function")) {
			return false;
		}
		if (!Objects.hasOwn(current, finalKey)) {
			return false;
		}

		// Get the impl being removed and its metadata before deletion. An accessor is removed as the member alone:
		// what its getter answers is another member's node, never run here (#625) — the walk that classifies the
		// member refuses the getter, so the removal of the member must not read through it either, or a getter
		// that answers another node would have that node emptied and marked removed with the member (#1736).
		const accessorMember = this.#rawMember(current, finalKey).accessor;
		const removedImpl = accessorMember ? undefined : readApiMember(current, finalKey);
		const apiPath = ArrayMethods.join(parts, ".");
		// An alias removed is only the member holding it: the node it stands for is another node, left whole (#625).
		const removesAlias = isAlias(current, finalKey, apiPath);

		const removedNode =
			removedImpl && (typeof removedImpl === "object" || typeof removedImpl === "function") ? resolveWrapper(removedImpl) : null;
		// Asked while the holder still has the member and what it knows of it.
		const modules = this.takesModulesMember(resolveWrapper(current), [finalKey], removedNode);

		// Emit lifecycle event for removal BEFORE deletion. An accessor is removed as the member alone (#1736): its
		// event names the path and carries no impl — never what the getter answers. A take-off made for a reload's
		// replay stands for the runtime delete the host made, which announced nothing: it passes emitRemoved:false (#1711).
		if (this.slothlet.handlers?.lifecycle && !removesAlias && (removedImpl || accessorMember) && options.emitRemoved !== false) {
			const metadata = accessorMember ? null : this.slothlet.handlers.metadata?.getSystemMetadata?.(removedImpl);
			await this.slothlet.handlers.lifecycle.emit("impl:removed", {
				path: copyList(parts),
				impl: accessorMember ? undefined : removedImpl,
				source: "removal",
				module: metadata?.moduleID,
				file: metadata?.filePath,
				folder: metadata?.sourceFolder
			});
		}

		// CRITICAL: Delete from wrapper's child properties AND ____impl if current is a proxy
		// Properties are stored in wrapper and ____impl, not on the proxy itself
		if (resolveWrapper(current)) {
			const wrapper = resolveWrapper(current);
			// Delete from wrapper (child properties). The else-arm is defensive: a reserved name never gets here (the path
			// check, `#assertSafeSegments`, refuses `___` / `____` segments), and every member the public api composes
			// (data, function and nested members, arrays, in both modes) is held on the wrapper, so a key the node lists
			// that only `____impl` holds is not a shape the suite can build.
			const isInternal = isFrameworkReservedKey(finalKey);
			/* v8 ignore else */
			if (!isInternal && finalKey in wrapper) {
				delete wrapper[finalKey];
			}
			// Delete from ____impl (the actual implementation object). A callable leaf's impl is a function and
			// keeps its members.
			if (wrapper.____slothletInternal.impl && typeof wrapper.____slothletInternal.impl === "object") {
				// The impl can be the module's own frozen/sealed export (#485). Reflect.deleteProperty
				// reports a non-configurable key with `false` instead of throwing; the key then stays on
				// the module's object, and the wrapper is invalidated when its own path is removed.
				Reflect.deleteProperty(wrapper.____slothletInternal.impl, finalKey);
			}
		}

		// Also delete the property from the object/proxy itself. A wrapper over a module's frozen/sealed
		// export reports the key as non-deletable (`false`); Reflect.deleteProperty takes that answer
		// instead of throwing, so one frozen constant table cannot abort the rest of the removal (#485).
		// The removed node's wrapper is invalidated below regardless.
		this.#beforeRootChange(current);
		frameworkWrite(current, () => Reflect.deleteProperty(current, finalKey));

		// AFTER deletion, retire what was removed. An alias removed is only the member holding it: the node it stands for
		// stays whole (#625). The removal runs for the api and for its bound root, and records the path once. A version
		// dispatcher removed with the last version is not a wrapper.
		if (!removesAlias) {
			this.#retireTaken(removedNode, root === this.slothlet.api ? apiPath : null, modules);
		}

		// Clean up user metadata for removed impl using root segment; an alias removed takes none with it.
		if (!removesAlias && this.slothlet.handlers?.metadata) {
			const rootSegment = splitText(apiPath, ".")[0];
			this.slothlet.handlers.metadata.removeUserMetadataByApiPath(rootSegment);
		}

		// A namespace a cross-module replace hid members of still holds them, off the api until they are put back: it is
		// not empty, so it stays (and so does every namespace above it).
		const holdsHidden = (value) => {
			const raw = resolveWrapper(value);
			if (!raw) return false;
			for (const shadows of mapValues(this.state.replaceShadows)) {
				if (ArrayMethods.some(shadows, (shadow) => shadow.container === raw)) return true;
			}
			return false;
		};
		// A take-off made for a reload's replay (see deletePathForReplay) leaves the namespaces above the member as
		// a runtime delete leaves them: nothing pruned, nobody's records forgotten.
		if (options.prune === false) return true;
		for (let i = stack.length - 1; i >= 0; i -= 1) {
			const { parent, key } = stack[i];
			// The node itself, and whether it still holds anything, as the node holds it: never a listing made through the
			// view a module's read hands back, which hides what that module may not read and, in the live runtime, reads
			// the stack again for every member it describes.
			const value = readApiMember(parent, key);
			if (holdsHidden(value)) break;
			// A callable node is a leaf value a module composed, not a container: a function another module's
			// folder merged under holds those members until that module's removal takes them, and emptied of
			// them it is still the creating module's function (#596) — pruning it as an "empty" ancestor would
			// take the creator's leaf off the api with what the removed module added. Only a namespace whose
			// own impl is not callable is an emptied container. A member module code created that holds a data value of
			// its own that is no plain object (a class instance, a Date, a Map) is that value, not a container: it
			// stays, with its methods, when its last field goes (#1736). Such a value an add or a file put there is
			// pruned once emptied, as a plain one is.
			const raw = resolveWrapper(value);
			const callableImpl = Boolean(raw) && unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(raw.____slothletInternal?.impl);
			// Asked before this path's record is forgotten below.
			const dataValue = raw
				? this.#holdsDataValue(raw)
				: value !== null && typeof value === "object" && !Arrays.isArray(value) && !this.#isPlainObject(value);
			const createdData = dataValue && this.createdOnly(copyList(parts, 0, i + 1));
			if (value && (typeof value === "object" || typeof value === "function") && !holdsApiMembers(value) && !callableImpl && !createdData) {
				// Same as the detach above: a frozen parent answers `false` rather than throwing (#485).
				this.#beforeRootChange(parent);
				frameworkWrite(parent, () => Reflect.deleteProperty(parent, key));
				// Pruned from the api, so nobody owns it any more: the owner of a path is whoever's value is live there.
				if (root === this.slothlet.api) {
					this.slothlet.handlers.ownership.forgetPath(ArrayMethods.join(copyList(parts, 0, i + 1), "."));
				}
			}
		}

		return true;
	}

	/**
	 * Take a member off the api the way the runtime change an add mounted over left it, for a reload to replay
	 * the add against what it originally found (#1711, #1733): the member's node is invalidated and its path's
	 * ownership entries stay, as a delete leaves them, and every lazy, not yet loaded namespace above it is
	 * loaded first, so the take-off reaches the member a lazy tree holds behind its stand-ins. The emptied
	 * namespaces above the member are not pruned, and their ownership is not forgotten (see `deletePath`'s
	 * `prune` option). The member's own delete is then noted on the node the way code's own delete is (see
	 * `noteRuntimeChange` and `noteRootRuntimeDelete`), so the state reads as the delete it stands for: the
	 * rebuilt member's own registration reads it, and the next reload's replay finds the take-off again.
	 * @param {string} apiPath - The api path of the member.
	 * @returns {Promise<boolean>} True when a member was taken off.
	 * @public
	 *
	 * @example
	 * await this.deletePathForReplay("pair.second");
	 */
	async deletePathForReplay(apiPath) {
		const parts = splitText(String(apiPath), ".");
		// A member below a lazy namespace that has not loaded is not on the tree yet: load what the path runs
		// through first, so the take-off reaches it (#1711).
		await this.#materializeAlong(parts);
		const key = parts[parts.length - 1];
		// What the member is as the node was built with, for the note below (#1132): the rebuild just placed it.
		const holder = parts.length > 1 ? this.#rawNodeAtPath(copyList(parts, 0, -1)) : null;
		const built = holder !== null ? Reflect.getOwnPropertyDescriptor(holder, key) : undefined;
		const deleted = await this.deletePath(this.slothlet.api, parts, { prune: false, emitRemoved: false });
		if (!deleted) return false;
		await this.deletePath(this.slothlet.boundApi, parts, { prune: false, emitRemoved: false });
		// The take-off stands for the delete the add mounted over: note it the way code's own delete is noted, so
		// the state reads as deleted and the next reload's replay finds the take-off again (#1711).
		if (holder !== null) {
			noteRuntimeChange(holder, key, built ?? undefined);
		} else {
			noteRootRuntimeDelete(this.slothlet.api, key);
		}
		// The tree changed in place, or a copy still reading it got one: the host's fronts cache what they stand
		// for by the tree and the structure version (see `pathPlace` in handlers/unified-wrapper/run).
		this.slothlet?._bumpFrontEpoch();
		return true;
	}

	/**
	 * Whether a recorded delete of the member at `apiPath` is spent on the tree the reload built (#1711): the
	 * rebuild did not place the member — the file dropped it — so nothing keeps the deletion holding any more, and
	 * a later version of the file that has the member again brings it back, as the file's own member. The rebuild
	 * placed it (the file still holds it), the delete still holds and replays, so the member stays gone while the
	 * file holds it.
	 * @param {string} apiPath - The api path the recorded delete took the member from.
	 * @returns {Promise<boolean>} True when the delete is spent.
	 * @public
	 *
	 * @example
	 * await apiManager.spentDeleteReplay("b"); // true when the rebuilt tree holds no member there
	 */
	async spentDeleteReplay(apiPath) {
		const parts = splitText(String(apiPath), ".");
		await this.#materializeAlong(parts);
		const key = parts[parts.length - 1];
		if (parts.length > 1) {
			const holder = this.#rawNodeAtPath(copyList(parts, 0, -1));
			return holder === null || Reflect.getOwnPropertyDescriptor(holder, key) === undefined;
		}
		return !Objects.hasOwn(this.slothlet.api, key);
	}

	/**
	 * The node at an api path of the instance, walked from its root through the nodes' own members by descriptor,
	 * so no trap of a node runs and nothing loads (see `nodeAtPath` in `unified-wrapper/nodes`).
	 * @param {string[]} parts - The path's segments.
	 * @returns {object|null} The node's wrapper, or null when no node is there.
	 * @private
	 */
	#rawNodeAtPath(parts) {
		let current = this.slothlet?.api;
		for (let ofIndex = 0; current != null && ofIndex < parts.length; ofIndex++) {
			if (typeof current !== "object" && typeof current !== "function") return null;
			const descriptor = Reflect.getOwnPropertyDescriptor(current, parts[ofIndex]);
			if (descriptor === undefined || !("value" in descriptor)) return null;
			current = resolveWrapper(descriptor.value) ?? descriptor.value;
		}
		return current != null && (typeof current === "object" || typeof current === "function") ? (resolveWrapper(current) ?? null) : null;
	}

	/**
	 * Restore a path from api.slothlet.api.add history or core load.
	 * @param {string} apiPath - API path to restore.
	 * @param {?string} moduleID - ModuleId to restore.
	 * @returns {Promise<void>}
	 * @private
	 *
	 * @description
	 * Attempts to reapply a previous api.slothlet.api.add entry or rebuild the core API for the path.
	 *
	 * @example
	 * await this.restoreApiPath("plugins", "plugins-core");
	 */
	async restoreApiPath(apiPath, moduleID) {
		// The framework's own operation: in a run, it reads and changes the run's tree through the api root.
		return unifiedWrapperOwn.asFrameworkOp(this.slothlet, () => this.#restoreApiPathNow(apiPath, moduleID));
	}

	/**
	 * The body of {@link ApiManager#restoreApiPath}.
	 * @private
	 */
	async #restoreApiPathNow(apiPath, moduleID) {
		// A defensive rollback fallback: its call sites are the "getCurrentValue returned undefined" else in each
		// removeApiComponent restore path and the reload "zero affected caches" fallback (a reload after the base
		// module itself was removed). The suite drives it directly.
		const normalizedModuleId = moduleID || null;
		const historyEntry = ArrayMethods.find(
			ArrayMethods.reverse(copyList(this.state.addHistory)),
			(entry) => entry.apiPath === apiPath && (normalizedModuleId ? entry.moduleID === normalizedModuleId : true)
		);

		if (historyEntry) {
			await this.addApiComponent({
				apiPath: historyEntry.apiPath,
				folderPath: historyEntry.folderPath,
				options: {
					...historyEntry.options,
					metadata: historyEntry.metadata,
					mutateExisting: true,
					forceOverwrite: true,
					collisionMode: "replace", // CRITICAL: Must use replace mode for rollback restoration
					recordHistory: false
				}
			});
			return;
		}

		if (normalizedModuleId === "base" || normalizedModuleId === "core") {
			const baseApi = await this.slothlet.builders.builder.buildAPI({
				dir: this.____config.base,
				// #471: an instance with no base directory restores from an empty root.
				noBase: this.____config.base === null,
				mode: this.____config.mode,
				moduleID: "base" // Use "base" as moduleID for temporary API
			});

			const { parts } = this.normalizeApiPath(apiPath);
			let baseValue = this.getValueAtPath(baseApi, parts);
			if (baseValue === undefined) {
				await this.deletePath(this.slothlet.api, parts);
				await this.deletePath(this.slothlet.boundApi, parts);
				return;
			}

			// Extract raw implementation from temporary wrapper IF it's materialized
			// The temporary buildAPI creates wrappers which we need to unwrap
			// For eager mode: ____impl is the actual implementation (object/function) - extract it
			// For lazy mode: if ____impl is a function, it's unmaterialized - extract it anyway for reload
			const baseValueRaw = resolveWrapper(baseValue);
			if (baseValue && baseValueRaw !== null) {
				baseValue = baseValueRaw.____impl;
			}

			await this.setValueAtPath(this.slothlet.api, parts, baseValue, {
				mutateExisting: true,
				allowOverwrite: true,
				collisionMode: "replace", // CRITICAL: Must use replace mode for restoration
				moduleID: normalizedModuleId
			});
			await this.setValueAtPath(this.slothlet.boundApi, parts, baseValue, {
				mutateExisting: true,
				allowOverwrite: true,
				collisionMode: "replace", // CRITICAL: Must use replace mode for restoration
				moduleID: normalizedModuleId
			});
		}
	}

	/**
	 * Let go of what a removed module registered beyond its paths (#625): its principals and rules, its event
	 * listeners, and — unless the removal is a replay — the rules its code added from the operation history.
	 *
	 * @param {string} moduleID - The removed module's id.
	 * @param {boolean} recordHistory - Whether the removal records history (not a replay).
	 * @returns {void}
	 * @private
	 */
	#forgetRemovedModule(moduleID, recordHistory) {
		const id = splitText(String(moduleID), MODULE_ID_SEPARATOR)[0];
		this.slothlet.handlers.permissionManager.onModuleRemoved(moduleID);
		this.slothlet.handlers.eventManager?.onModuleRemoved?.(moduleID);
		// Its code keeps no standing, whoever takes the id next (#625). A replay leaves the incarnations as they are.
		if (recordHistory) {
			const incarnation = this.slothlet._moduleIncarnations == null ? undefined : MapMethods.get(this.slothlet._moduleIncarnations, id);
			// Kept as the id's last token, so what the module subscribed still hears about its own removal (see
			// isOwnRetired), until another module is mounted under the id.
			if (incarnation)
				this.slothlet._retiredIncarnations == null ? undefined : MapMethods.set(this.slothlet._retiredIncarnations, id, incarnation);
			this.slothlet._moduleIncarnations == null ? undefined : MapMethods.delete(this.slothlet._moduleIncarnations, id);
		}
		// Its mounts' records go, and so does every record naming it as the mounting module: a module that later takes
		// the freed id inherits no right to remove what it mounted, live or after a reload.
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.mountedBy); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				key = ofEntry[0],
				mounter = ofEntry[1];
			if (StringMethods.startsWith(key, `${id}\u0000`) || mounter === id) MapMethods.delete(this.mountedBy, key);
		}
		for (let ofIndex = 0, ofList = this.state.operationHistory; ofIndex < ofList.length; ofIndex++) {
			const operation = ofList[ofIndex];
			if (operation.type === "add" && operation.options?.[MOUNTED_BY] === id) operation.options[MOUNTED_BY] = null;
		}
		if (recordHistory) this.#dropRuleHistory(moduleID);
	}

	/**
	 * The key of one mount in {@link ApiManager#mountedBy}: the moduleID and the mount point.
	 *
	 * @param {string} moduleID - The mounted module's id.
	 * @param {string} mount - Its mount point.
	 * @returns {string} The key.
	 * @public
	 *
	 * @example
	 * apiManager.mountKey("kid", "guest.kid");
	 */
	mountKey(moduleID, mount) {
		return `${splitText(String(moduleID), MODULE_ID_SEPARATOR)[0]}\u0000${mount}`;
	}

	/**
	 * Release every mount at or below `path` (#625) — of every module, or only of `onlyModuleID` — as its removal
	 * does: see {@link ApiManager#releaseMount}. Removing a path removes the paths under it, so a mount inside it is
	 * gone.
	 *
	 * @param {string} path - The removed api path.
	 * @param {boolean} recordHistory - Whether the removal records history (not a replay).
	 * @param {string|null} [onlyModuleID=null] - Release only this module's mounts.
	 * @returns {string[]} The members created on other modules' nodes by a module whose last mount this released, which
	 *   the caller takes off the api ({@link ApiManager#dropCreatedOf}).
	 * @private
	 */
	#releaseMountsUnder(path, recordHistory, onlyModuleID = null) {
		const ownership = this.slothlet.handlers.ownership;
		const created = [];
		for (let ofIndex = 0, ofList = mapEntriesToArray(ownership.moduleMounts); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				id = ofEntry[0],
				mounts = ofEntry[1];
			if (onlyModuleID !== null && id !== onlyModuleID) continue;
			for (let ofIndex = 0, ofList = setToArray(mounts); ofIndex < ofList.length; ofIndex++) {
				const mount = ofList[ofIndex];
				if (mount === "." || mount === "" || (mount !== path && !StringMethods.startsWith(mount, `${path}.`))) continue;
				const released = this.#releaseMount(id, mount, recordHistory);
				for (let index = 0; index < released.length; index++) listPush(created, released[index]);
			}
		}
		return created;
	}

	/**
	 * Take off the api the members a module created on other modules' nodes once the module is gone (#1736): removing
	 * the module removes what it created, wherever it created it, as a removal by its moduleID does. A path someone
	 * else holds a record of is left, and what lies under a dropped member goes with it.
	 *
	 * @param {string[]} paths - The api paths of the members, as {@link ApiManager#releaseMountsUnder} returns them.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #dropCreatedOf(paths) {
		const ownership = this.slothlet.handlers.ownership;
		const ordered = ArrayMethods.sort(setToArray(setFrom(paths)), (a, b) => a.length - b.length);
		const dropped = [];
		for (let index = 0; index < ordered.length; index++) {
			const path = ordered[index];
			if (ArrayMethods.some(dropped, (above) => StringMethods.startsWith(path, `${above}.`))) continue;
			if (ownership.getPathHistory(path).length > 0) continue;
			const { parts } = this.normalizeApiPath(path);
			await this.deletePath(this.slothlet.api, parts);
			await this.deletePath(this.slothlet.boundApi, parts);
			ownership.removeSubtree(path);
			listPush(dropped, path);
		}
	}

	/**
	 * Whether a module other than `moduleID` that is still mounted owns a path strictly below `path` (#625): the
	 * registry scan {@link ApiManager#_hasForeignOwnedDescendant} makes for a root mount, limited to modules with a
	 * live mount so a stale post-reload entry never keeps a container. A removal by moduleID keeps such a container
	 * as the other module's, and prunes it once nothing of another module is left in it — and the rollback
	 * reconcile in {@link ApiManager#restoreInto} asks the same question for a child the removed module owned
	 * that nothing owns any more, so the removal and its rollback cannot disagree about which container stays
	 * (#1736).
	 *
	 * @param {string} path - An api path of the removed module.
	 * @param {string} moduleID - The removed module.
	 * @param {boolean} [liveOnly=false] - Whether a record whose member is no longer on the api counts. A delete
	 *   leaves the records of the members it took off, so a spot the module mounted where nothing was (#1711) has
	 *   records below it that stand for members not there: only a record whose member still stands at its path is
	 *   content that keeps the spot's node for its owner.
	 * @returns {boolean} Whether another mounted module owns something below it.
	 * @private
	 */
	#hasLiveForeignContent(path, moduleID, liveOnly = false) {
		const ownership = this.slothlet.handlers.ownership;
		const prefix = path === "" ? "" : `${path}.`;
		for (const owned of mapKeys(ownership.pathToModule)) {
			if (!StringMethods.startsWith(owned, prefix) || owned === path) continue;
			const owner = String(ownership.getCurrentOwner(owned)?.moduleID ?? "");
			if (owner !== moduleID && MapMethods.has(ownership.moduleMounts, owner)) {
				if (!liveOnly) return true;
				const live = resolveWrapper(this.#memberAtPath(this.slothlet.api, splitText(String(owned), ".")));
				const recorded = resolveWrapper(ownership.getCurrentOwner(owned)?.value);
				if (live != null && live === recorded) return true;
			}
		}
		return false;
	}

	/**
	 * The segments of an api path as {@link ApiManager#normalizeApiPath} mounts it — an array as given, a string trimmed
	 * and split on "." — without its refusals, so module code is checked at the path it actually writes (#625) and a
	 * reserved root meets the write rules rather than a path error.
	 *
	 * @param {string|string[]} apiPath - The path given.
	 * @returns {string[]} Its segments.
	 * @private
	 */
	#modulePathParts(apiPath) {
		if (Arrays.isArray(apiPath)) return mapList(apiPath, String);
		const trimmed = StringMethods.trim(String(apiPath ?? ""));
		return trimmed === "" ? [] : splitText(trimmed, ".");
	}

	/**
	 * Refuse module code a write at an api path made through one of the framework's setters (metadata, versioning)
	 * (#625). Host code is not checked.
	 *
	 * @param {string|string[]} apiPath - The path written.
	 * @returns {void}
	 * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws.
	 * @public
	 *
	 * @example
	 * apiManager.assertModuleWrite("victim.v"); // throws inside another module's call
	 */
	assertModuleWrite(apiPath) {
		const writer = selfModuleReader(this.slothlet);
		if (writer !== null) this.#assertModuleMountWrite(this.#modulePathParts(apiPath), writer);
	}

	/**
	 * Refuse module code removing a module by its moduleID when it may not write every path the removal reaches
	 * (#625), as {@link ApiManager#removeApiComponent} checks it. Lets a caller removing several modules check them
	 * all before removing any.
	 *
	 * @param {string} moduleID - The module removed.
	 * @param {object} writer - The removing module's wrapper.
	 * @returns {void}
	 * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws for the first path refused.
	 * @public
	 *
	 * @example
	 * apiManager.assertModuleRemovalOf("victim", guestWrapper); // throws: the guest may not remove it
	 */
	assertModuleRemovalOf(moduleID, writer) {
		this.#assertModuleRemoval(writer, moduleID, null, null);
	}

	/**
	 * Refuse module code reloading what it may not write (#625): a reload rebuilds every path it reaches, as a removal
	 * reaches them ({@link ApiManager#assertModuleRemoval}). Host code is not checked.
	 *
	 * @param {string|null} moduleID - The module reloaded by its moduleID.
	 * @param {string|null} apiPath - The path reloaded.
	 * @param {object|null} [writer] - The module asking for the reload, read where it asked; the code running now when
	 *   omitted.
	 * @returns {void}
	 * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws for the first path refused.
	 * @public
	 *
	 * @example
	 * apiManager.assertModuleReload(null, "victim.v"); // throws inside another module's call
	 */
	assertModuleReload(moduleID, apiPath, writer = selfModuleReader(this.slothlet)) {
		if (writer === null) return;
		// The base's reload rebuilds the whole tree: a write at its root.
		if (moduleID === null && apiPath === "") return this.#assertModuleMountWrite([], writer);
		const owner = moduleID ?? String(this.slothlet.handlers.ownership.getCurrentOwner(String(apiPath))?.moduleID ?? "");
		this.#assertModuleRemoval(writer, owner, moduleID === null ? apiPath : null, null);
	}

	/**
	 * Refuse module code an `api.add` whose content writes where it may not (#625): every path the content creates,
	 * replaces, or merges into below the mount, whatever the collision mode, checked before the content is placed. A
	 * lazy node not loaded yet is loaded first, so what it holds is checked too. The add's own registrations of its
	 * content do not count as ownership.
	 *
	 * @param {string[]} baseParts - Where the content is placed.
	 * @param {*} content - The content: the add's built api subtree.
	 * @param {object} writer - The adding module's wrapper.
	 * @param {{moduleID: string, prior: Map<string, *>}} inFlight - The module the add mounts, and the paths it owned
	 *   before the add began (see {@link ApiManager#ownsPath}).
	 * @param {ReadonlyArray<object>} [ceilings=[]] - The calls the writer acts under (see {@link ApiManager#assertModuleMountWrite}).
	 * @returns {Promise<void>}
	 * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws for the first path refused.
	 * @private
	 */
	async #assertModuleContent(baseParts, content, writer, inFlight, ceilings = []) {
		const seen = new WeakSet();
		// Read through the wrapper itself, never its proxy: the content is the framework's own until it is placed, and
		// reading it through the proxy would meet the read gates as the adding module.
		const walk = async (node, parts) => {
			if (node === null || (typeof node !== "object" && typeof node !== "function")) return;
			const raw = resolveWrapper(node);
			const target = raw ?? node;
			if (WeakSetMethods.has(seen, target)) return;
			WeakSetMethods.add(seen, target);
			let members;
			if (raw) {
				const internal = raw.____slothletInternal;
				if (internal.mode === "lazy" && !internal.state.materialized) await raw.___materialize();
				const impl = internal.impl;
				members = new Map();
				// Members are read by descriptor: an accessor is still a path the content writes, but it is the module's code,
				// which runs when something reads it, never as a side effect of this check (#597).
				if (impl !== null && (typeof impl === "object" || typeof impl === "function")) {
					for (let ofIndex = 0, ofList = Objects.keys(impl); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						MapMethods.set(members, key, dataMemberOf(impl, key));
					}
				}
				for (let ofIndex = 0, ofList = Objects.keys(raw); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					MapMethods.set(members, key, dataMemberOf(raw, key));
				}
			} else {
				members = mapFrom(mapList(Objects.keys(node), (key) => [key, dataMemberOf(node, key)]));
			}
			for (const ofEntry of mapEntries(members)) {
				const key = ofEntry[0],
					value = ofEntry[1];
				if (isFrameworkReservedKey(key)) continue;
				const childParts = concatLists(parts, [key]);
				this.#assertModuleMountWrite(childParts, writer, inFlight, ceilings);
				await walk(value, childParts);
			}
		};
		await walk(content, baseParts);
	}

	/**
	 * Refuse module code a replacing `api.add` (`forceOverwrite`, `replace`, `merge-replace`) at `parts` that would
	 * replace a registered path it may not write (#625): every registered path at or below the mount is a write.
	 *
	 * @param {string[]} parts - Segments of the mount path.
	 * @param {object} writer - The adding module's wrapper.
	 * @param {object} options - The add's options.
	 * @param {ReadonlyArray<object>} [ceilings=[]] - The calls the writer acts under (see {@link ApiManager#assertModuleMountWrite}).
	 * @returns {void}
	 * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws for the first path refused.
	 * @private
	 */
	#assertModuleReplace(parts, writer, options, ceilings = []) {
		if (options.forceOverwrite !== true && options.collisionMode !== "replace" && options.collisionMode !== "merge-replace") return;
		const mountPath = ArrayMethods.join(parts, ".");
		for (const registered of mapKeys(this.slothlet.handlers.ownership.pathToModule)) {
			if (mountPath === "" || registered === mountPath || StringMethods.startsWith(registered, `${mountPath}.`)) {
				this.#assertModuleMountWrite(splitText(registered, "."), writer, null, ceilings);
			}
		}
	}

	/**
	 * Refuse module code a removal it may not make, before anything changes (#625). The removal writes at every path
	 * it reaches — every mount and path of the module removed by its moduleID, every registered path at or below a
	 * removed path, the module's paths at or below a scoped path — and each must be one the caller owns, one a write
	 * rule grants it, or one inside a mount the caller itself performed.
	 *
	 * @param {object} writer - The removing module's wrapper ({@link selfModuleReader}).
	 * @param {string} moduleID - The module the removal resolved to.
	 * @param {string|null} apiPath - The path removed, for a removal by path.
	 * @param {string|null} scopedApiPath - The path a scoped removal removes the module's share of.
	 * @returns {void}
	 * @throws {SlothletError} What {@link ApiManager#assertOwnedWrite} throws for the first path refused.
	 * @private
	 */
	#assertModuleRemoval(writer, moduleID, apiPath, scopedApiPath) {
		const ownership = this.slothlet.handlers.ownership;
		const id = String(moduleID);
		const own = splitText(String(writer.____slothletInternal?.moduleID ?? ""), MODULE_ID_SEPARATOR)[0];
		const under = (root) => (candidate) => root === "" || candidate === root || StringMethods.startsWith(candidate, `${root}.`);
		let reached;
		if (scopedApiPath !== null) {
			const scoped = this.normalizeApiPath(scopedApiPath).apiPath;
			reached = concatLists([scoped], filterList(ownership.getModulePaths(id), under(scoped)));
		} else if (apiPath) {
			const removed = this.normalizeApiPath(apiPath).apiPath;
			reached = concatLists([removed], filterList(mapKeysToArray(ownership.pathToModule), under(removed)));
		} else {
			const mounts = filterList(ownership.getModuleMounts(id), (mount) => mount !== "." && mount !== "");
			reached =
				mounts.length === 0 && ownership.getModuleEndpoint(id) !== undefined ? [""] : concatLists(mounts, ownership.getModulePaths(id));
		}
		for (const path of setValues(setFrom(reached))) {
			const owner = scopedApiPath !== null || !apiPath ? id : String(ownership.getCurrentOwner(path)?.moduleID ?? id);
			// Only the owner's innermost mount around the path counts: a mount the host made inside one the caller made
			// is the host's, whoever made the mount around it.
			const innermost = ArrayMethods.sort(
				filterList(ownership.getModuleMounts(owner), (mount) => mount !== "." && mount !== "" && under(mount)(path)),
				(a, b) => b.length - a.length
			)[0];
			const mountedByCaller = innermost !== undefined && MapMethods.get(this.mountedBy, this.mountKey(owner, innermost)) === own;
			if (!mountedByCaller) this.#assertModuleMountWrite(filterList(splitText(path, "."), Boolean), writer);
		}
	}

	/**
	 * Release one mount of a module (#625). Its paths under that mount are no longer the module's, and the record of
	 * who mounted it goes. When it was the module's last mount, the module is gone: its registrations, rules, rule
	 * history, principals, and listeners go too, and its id becomes free.
	 *
	 * @param {string} moduleID - The module's id.
	 * @param {string} mount - The mount point released.
	 * @param {boolean} recordHistory - Whether the removal records history (not a replay).
	 * @returns {string[]} When it was the module's last mount, the members it created that are still on the api, for
	 *   the caller to take off it ({@link ApiManager#dropCreatedOf}); otherwise none.
	 * @private
	 */
	#releaseMount(moduleID, mount, recordHistory) {
		const ownership = this.slothlet.handlers.ownership;
		MapMethods.delete(this.mountedBy, this.mountKey(moduleID, mount));
		if (ownership.releaseMount(moduleID, mount) > 0) {
			for (let ofIndex = 0, ofList = ownership.getModulePaths(moduleID); ofIndex < ofList.length; ofIndex++) {
				const owned = ofList[ofIndex];
				if (owned === mount || StringMethods.startsWith(owned, `${mount}.`)) ownership.removePath(owned, moduleID);
			}
			return [];
		}
		// What the module created on other modules' nodes goes with it (#1736), once unregister() has dropped its record.
		const created = filterList(ownership.getModulePaths(moduleID), (owned) =>
			ArrayMethods.some(ownership.getPathHistory(owned), (entry) => entry.moduleID === moduleID && entry.source === CREATED_SOURCE)
		);
		// unregister() drops its remaining paths; markUnregistered() its mount point, also when no path is left.
		ownership.unregister(moduleID);
		ownership.markUnregistered(moduleID);
		this.#forgetRemovedModule(moduleID, recordHistory);
		return created;
	}

	/**
	 * Drop the recorded rules a removed module's code added — call, write, and event rules — from the operation
	 * history, so a reload does not add them again (#625). The host's rules (no owner) stay. The module's other rules
	 * come back only with its add, which the reload replays together with its removal.
	 *
	 * @param {string} moduleID - The removed module's id.
	 * @returns {void}
	 * @private
	 */
	#dropRuleHistory(moduleID) {
		const base = splitText(String(moduleID), MODULE_ID_SEPARATOR)[0];
		const history = this.state.operationHistory;
		for (let i = history.length - 1; i >= 0; i--) {
			const operation = history[i];
			if (
				(operation.type === "addPermissionRule" || operation.type === "addEventRule") &&
				operation.ownerModuleID != null &&
				splitText(String(operation.ownerModuleID), MODULE_ID_SEPARATOR)[0] === base
			)
				listSplice(history, i, 1);
		}
	}

	/**
	 * The `permissions` option of an `api.add`, read once into a frozen copy (#625): each of `deny` / `allow` is
	 * read once, its array copied once, and each object entry copied as a rule is ({@link PermissionManager#snapshotRule}).
	 * A field that is an accessor is refused.
	 *
	 * @param {object} permissions - The option.
	 * @returns {object} The frozen copy.
	 * @throws {SlothletError} `PERMISSION_RULE_INVALID` when `deny` / `allow` or an entry's field is an accessor.
	 * @private
	 */
	#snapshotPermissionsOption(permissions) {
		const permissionManager = this.slothlet.handlers.permissionManager;
		const copy = {};
		for (let ofIndex = 0, ofList = ["deny", "allow"]; ofIndex < ofList.length; ofIndex++) {
			const effect = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(permissions, effect);
			if (descriptor === undefined) continue;
			if (!("value" in descriptor)) {
				throw new this.SlothletError("PERMISSION_RULE_INVALID", {
					reason: translate("PERMISSION_RULE_REASON_FIELD_ACCESSOR"),
					received: effect
				});
			}
			copy[effect] = Arrays.isArray(descriptor.value)
				? Objects.freeze(mapList(descriptor.value, (entry) => permissionManager.snapshotRule(entry)))
				: descriptor.value;
		}
		return Objects.freeze(copy);
	}

	/**
	 * Normalize one `options.permissions` shorthand entry from `api.add()`.
	 * Accepts either a plain string target or an object with `{ target, condition }`.
	 *
	 * @param {string|object} entry - One shorthand allow/deny entry.
	 * @returns {{ target: string, condition: unknown }} Normalized target/condition pair.
	 * @throws {SlothletError} PERMISSION_RULE_INVALID when the shorthand entry shape is invalid.
	 * @private
	 *
	 * @example
	 * this.#normalizePermissionShorthandEntry("admin.**");
	 * this.#normalizePermissionShorthandEntry({ target: "db.write", condition: { role: "guest" } });
	 */
	#normalizePermissionShorthandEntry(entry) {
		const getValueType = (value) => {
			if (value === null) return "null";
			if (Arrays.isArray(value)) return "array";
			return typeof value;
		};

		if (typeof entry === "string") {
			return { target: entry, condition: undefined };
		}

		if (!entry || typeof entry !== "object" || Arrays.isArray(entry)) {
			throw new this.SlothletError("PERMISSION_RULE_INVALID", {
				reason: translate("PERMISSION_RULE_REASON_NOT_OBJECT"),
				received: getValueType(entry)
			});
		}

		if (typeof entry.target !== "string" || !entry.target) {
			throw new this.SlothletError("PERMISSION_RULE_INVALID", {
				reason: translate("PERMISSION_RULE_REASON_TARGET_REQUIRED"),
				received: typeof entry.target
			});
		}

		return { target: entry.target, condition: entry.condition };
	}

	/**
	 * Add new API modules at runtime.
	 * @param {object} params - Add parameters.
	 * @param {string} params.apiPath - API path to attach.
	 * @param {string|string[]|Function|Record<string, unknown>} params.folderPath - A path (file/folder), an array of paths, OR inline content for a synthetic / in-memory leaf (#117): a bare function (a single `default` leaf), a plain object (its keys mount as leaves — option-named keys are content, never options), or a `{ exports, ...options }` object (`exports` is the content; sibling keys are call options).
	 * @param {Record<string, unknown>} [params.options={}] - Add options (including optional metadata).
	 * @returns {Promise<string|string[]>} Module ID or array of module IDs.
	 * @throws {SlothletError} When the instance is not loaded or inputs are invalid.
	 * @package
	 *
	 * @description
	 * Loads modules from a folder, file, or array of files/folders using the instance configuration
	 * and merges the resulting API under the specified apiPath.
	 *
	 * Supports filesystem paths and inline (synthetic / in-memory, #117) content:
	 * 1. Single directory path (original behavior)
	 * 2. Single file path (.mjs, .cjs, .js)
	 * 3. Array of file and/or directory paths
	 * 4. A bare function — mounted as a single `default` leaf (no filesystem touched)
	 * 5. A plain object export map — its own keys mount as leaves, including keys that share an
	 *    option name (options are never auto-extracted from this argument)
	 * 6. A `{ exports, ...options }` object — `exports` is the content (a `{ default?, ...named }`
	 *    map); the sibling keys are applied as call options (an explicit 3rd-arg option wins)
	 *
	 * When an array is provided, each path is processed sequentially,
	 * honoring collision settings, metadata, and ownership for each.
	 *
	 * @example
	 * // Directory
	 * await manager.addApiComponent({
	 * 	apiPath: "plugins",
	 * 	folderPath: "./plugins",
	 * 	options: { moduleID: "plugins-core", metadata: { version: "1.0.0" } }
	 * });
	 *
	 * @example
	 * // Single file
	 * await manager.addApiComponent({
	 * 	apiPath: "utils",
	 * 	folderPath: "./helpers/string-utils.mjs",
	 * 	options: { metadata: { author: "team" } }
	 * });
	 *
	 * @example
	 * // Array of files and folders
	 * await manager.addApiComponent({
	 * 	apiPath: "extensions",
	 * 	folderPath: ["./ext/plugin1.mjs", "./ext/plugin2.mjs", "./ext/utils"],
	 * 	options: { collisionMode: "merge" }
	 * });
	 */
	async addApiComponent(params) {
		// An add mounts its content as a real placement (#1710): what it registers stacks above a
		// host-absent entry standing over the path, whoever the add puts there.
		const addOwnership = this.slothlet.handlers.ownership;
		addOwnership?.beginRealPlacement?.();
		try {
			try {
				// The framework's own operation: in a run, it reads and changes the run's tree through the api root.
				return await unifiedWrapperOwn.asFrameworkOp(this.slothlet, () => this.#addApiComponentNow(params));
			} finally {
				// The tree changed in place, or a copy still reading it got one: the host's fronts cache what they stand for
				// by the tree and the structure version (see `pathPlace` in handlers/unified-wrapper/run).
				this.slothlet?._bumpFrontEpoch();
			}
		} finally {
			addOwnership?.endRealPlacement?.();
		}
	}

	/**
	 * The post-mount pending-materialization drain of {@link ApiManager#addApiComponentNow}: collect the lazy
	 * mounts whose materialization is still in flight under the path just mounted and wait for them, so metadata
	 * registration and an immediate remove() see them settled. It runs as the framework's own bookkeeping walk
	 * (see the call there): its reads are marked as bookkeeping reads, so a member a module's own Proxy answers
	 * is not refused as a call by the walk that carries no caller (#1548). Code the answers themselves run
	 * resolves its own caller and is checked as its.
	 * @param {string[]} effectiveParts - The mount path as placed (a versioned add's first segment is its tag).
	 * @param {string[]} rootKeys - The keys a root-level add merged at the root.
	 * @param {string} apiPath - The mount path as normalized, for the drain's debug line.
	 * @returns {Promise<void>} Once every pending materialization has settled.
	 * @private
	 */
	async #drainPendingMaterializations(effectiveParts, rootKeys, apiPath) {
		const pendingMaterializations = [];
		const seenWrappers = new Set();

		// Helper to recursively find wrappers with pending materialization
		const collectPendingMaterializations = (obj, depth = 0) => {
			// Allow function-typed values through: a lazy UnifiedWrapper proxy is `typeof === "function"`
			// until it materializes, so excluding functions would skip every lazy wrapper and its pending
			// materializationPromise — making this drain a no-op in exactly the mode (lazy) it exists for.
			const objType = typeof obj;
			if (!obj || (objType !== "object" && objType !== "function") || depth > 10) return;
			// Skip version dispatcher proxies — accessing their routing properties would
			// prematurely invoke user discriminator functions during setup, before all
			// versions are registered. Dispatchers have no pending materializations anyway.
			// Detect by the module-private brand, never by reading `.____isVersionDispatcher`: that
			// read is a `__`-private access that the permission gate denies on ANY gated data node
			// (e.g. a `manifest.activationEvents` array) under `private.host: deny` (#287).
			if (isFrameworkInternal(obj)) return;

			const wrapper = resolveWrapper(obj);
			if (wrapper) {
				// Skip if we've already processed this wrapper (avoid infinite recursion)
				if (SetMethods.has(seenWrappers, wrapper)) return;
				SetMethods.add(seenWrappers, wrapper);

				// Check if materialization is in-flight
				// A lazy mount can still be materializing in the background.
				if (wrapper.____slothletInternal.materializationPromise) {
					listPush(pendingMaterializations, wrapper.____slothletInternal.materializationPromise);
				}

				// Check wrapper child properties for nested wrappers that might be materializing
				const childKeys = filterList(Objects.keys(wrapper), (k) => !isFrameworkReservedKey(k));
				for (let ofIndex = 0, ofList = childKeys; ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					collectPendingMaterializations(dataMemberOf(wrapper, key), depth + 1);
				}
				// Walked the raw wrapper's children; do NOT also walk the proxy below — `Object.keys()` on a
				// lazy, function-typed proxy triggers its ownKeys trap, which calls `___materialize()` and
				// would eagerly materialize the very wrappers lazy mode defers.
				return;
			}

			// Non-wrapper value (plain object/array/function): recurse into its own child properties.
			for (let ofIndex = 0, ofList = Objects.keys(obj); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				// Defensive: a module's member named `____slothletInternal` (in an object, an array or a function) is never
				// adopted (the framework-name filter in unified-wrapper/materialize.mjs drops every `___` / `____` member), so
				// no value walked here lists it.
				/* v8 ignore else */
				if (key !== "____slothletInternal") {
					collectPendingMaterializations(dataMemberOf(obj, key), depth + 1);
				}
			}
		};

		// Collect from the actual API path where we just added
		// This ensures we catch any fire-and-forget materializations that were triggered.
		// Use effectiveParts (the actual mount path) — for versioned adds this is e.g. ["v1","auth"];
		// for non-versioned adds effectiveParts === parts, so both cases are handled correctly.
		if (effectiveParts.length === 0) {
			// Root level - check each key we just added. Use rootKeys (the keys actually merged at
			// root) rather than Object.keys(newApi): for a synthetic add newApi holds only the
			// placeholder key, so iterating it would skip the real root wrappers and miss their
			// in-flight materializations in lazy mode (#136 review).
			for (let ofIndex = 0, ofList = rootKeys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				// A falsy root member (a primitive 0 / "") has nothing to materialize.
				if (this.slothlet.api[key]) {
					collectPendingMaterializations(this.slothlet.api[key]);
				}
			}
		} else {
			// Nested path - check the container we just modified
			let current = this.slothlet.api;
			for (let ofIndex = 0, ofList = effectiveParts; ofIndex < ofList.length; ofIndex++) {
				const part = ofList[ofIndex];
				// A part with nothing at it ends the walk at the container reached so far.
				if (current && current[part]) {
					current = current[part];
				} else {
					break;
				}
			}
			// When all parts resolve, current is always truthy; the falsy fallback is unreachable.
			/* v8 ignore else */
			if (current) {
				collectPendingMaterializations(current);
			}
		}

		// Wait for all pending materializations to complete
		if (pendingMaterializations.length > 0) {
			if (this.____config.debug?.api) {
				this.slothlet.debug("api", {
					key: "DEBUG_MODE_AWAITING_PENDING_MATERIALIZATIONS",
					count: pendingMaterializations.length,
					apiPath
				});
			}
			await promiseAll(pendingMaterializations);
		}
	}

	/**
	 * The body of {@link ApiManager#addApiComponent}.
	 * @private
	 */
	async #addApiComponentNow(params) {
		// A call with no params is refused by the path validation below, as one with an empty apiPath is.
		const { apiPath, folderPath, options = {}, versionConfig = null } = params || {};
		// The module code making the add, when an entry point captured it before an await lost it: the live runtime
		// attributes code by its stack, which an `await` leaves (#625). Otherwise it is read here.
		const callerWriter = params && "writer" in params ? params.writer : selfModuleReader(this.slothlet);
		// The calls it acts under when it is code supplied to another module's call, captured with it (#597).
		const callerCeilings = params && "writerCeilings" in params ? params.writerCeilings : selfModuleCeilings(this.slothlet, callerWriter);

		// Handle array of paths - process each sequentially
		if (Arrays.isArray(folderPath)) {
			const moduleIDs = [];
			for (let ofIndex = 0, ofList = folderPath; ofIndex < ofList.length; ofIndex++) {
				const singlePath = ofList[ofIndex];
				const moduleID = await this.addApiComponent({
					apiPath,
					folderPath: singlePath,
					options,
					versionConfig,
					writer: callerWriter,
					writerCeilings: callerCeilings
				});
				listPush(moduleIDs, moduleID);
			}
			return moduleIDs;
		}

		// Synthetic `{ exports, ...options }` shorthand: when the inline 2nd arg is a plain object
		// that carries an `exports` key, its sibling keys are treated as call options — exactly as if
		// passed as the 3rd argument — with an explicit 3rd-arg `options` winning on any conflicting
		// key. `exports` MUST be present for this; without it the whole object is content / an export
		// map (handled in the synthetic detection below). (#136 review)
		let effectiveOptions = options;
		if (folderPath && typeof folderPath === "object" && !Arrays.isArray(folderPath) && Objects.hasOwn(folderPath, "exports")) {
			const siblingOptions = { ...folderPath };
			delete siblingOptions.exports;
			if (Objects.keys(siblingOptions).length > 0) effectiveOptions = { ...siblingOptions, ...options };
		}

		const { metadata = {}, ...restOptions } = effectiveOptions;
		if (!this.slothlet || !this.slothlet.isLoaded) {
			throw new this.SlothletError(this.slothlet?.____ended === true ? "INSTANCE_SHUT_DOWN" : "INSTANCE_NOT_LOADED", {
				operation: ["slothlet", "api", "add"]
			});
		}

		// A user-supplied moduleID must not contain the reserved composite separator: it is the delimiter
		// slothlet joins `moduleID` and `apiPath` with in the internal metadata key, so a moduleID carrying
		// it would corrupt that key and make the mount unresolvable. Refuse it up front with a named error.
		if (restOptions.moduleID && StringMethods.includes(String(restOptions.moduleID), MODULE_ID_SEPARATOR)) {
			throw new this.SlothletError("MODULE_ID_RESERVED_SEPARATOR", {
				module: String(restOptions.moduleID),
				separator: MODULE_ID_SEPARATOR
			});
		}

		// A reload replays an add the original call already passed through the checks below.
		const replaying = Boolean(restOptions[PERMISSION_RULE_LAYERS]);
		// Module code mounting writes at the mount path, and replacing an existing subtree writes at every path it
		// replaces: held to the ownership and write rules as any write (#625). Host code is not checked.
		const writer = replaying ? null : callerWriter;
		// The module performing the add, kept with the mount: it may remove what it mounted (#625).
		const mountedBy = replaying ? (restOptions[MOUNTED_BY] ?? null) : (writer?.____slothletInternal?.moduleID ?? null);
		if (writer !== null) {
			// An array path names its segments as given; a string path splits on ".".
			const mountParts = this.#modulePathParts(apiPath);
			this.#assertModuleMountWrite(mountParts, writer, null, callerCeilings);
			// Module code mounts with its own moduleID or one not in use: taking over another mounted module's id would
			// hand the new mount that module's ownership and rules. The host may re-use an id (one module at several
			// paths, a re-add).
			if (restOptions.moduleID) {
				const requested = String(restOptions.moduleID);
				const own = splitText(String(writer.____slothletInternal.moduleID ?? ""), MODULE_ID_SEPARATOR)[0];
				if (requested !== own && this.slothlet.handlers.ownership.getModuleEndpoint(requested) !== undefined) {
					throw new this.SlothletError("MODULE_ID_IN_USE", { module: requested });
				}
			}
			this.#assertModuleReplace(mountParts, writer, restOptions, callerCeilings);
		}

		const { apiPath: normalizedPath, parts } = this.normalizeApiPath(apiPath);
		this.#assertSafeSegments(normalizedPath, parts, true);
		// A closed api root takes no new member, as a closed object takes none: an add at the root, or under a key it does
		// not hold, is refused before anything is mounted.
		const root = this.slothlet.boundApi;
		if (root && !Reflect.isExtensible(root) && (parts.length === 0 || !ArrayMethods.includes(Reflect.ownKeys(root), parts[0]))) {
			throw new this.SlothletError("API_ROOT_CLOSED", { operation: ["slothlet", "api", "add"] });
		}

		// A rule module code mounts with is held to the module's own subtree unless an explicit allow lifts the
		// built-in reach default, and sits at the module layer (#625): checked before anything is mounted. A replay
		// keeps the layers the original add placed them at.
		const ruleLayers = restOptions[PERMISSION_RULE_LAYERS] ?? { deny: [], allow: [] };
		if (!restOptions[PERMISSION_RULE_LAYERS]) {
			// The option is read once: its copy is what is placed, registered, and recorded for a reload.
			if (restOptions.permissions !== null && typeof restOptions.permissions === "object") {
				restOptions.permissions = this.#snapshotPermissionsOption(restOptions.permissions);
			}
			for (let ofIndex = 0, ofList = ["deny", "allow"]; ofIndex < ofList.length; ofIndex++) {
				const effect = ofList[ofIndex];
				for (
					let ofIndex = 0, ofList = Arrays.isArray(restOptions.permissions?.[effect]) ? restOptions.permissions[effect] : [];
					ofIndex < ofList.length;
					ofIndex++
				) {
					const entry = ofList[ofIndex];
					const { target, condition } = this.#normalizePermissionShorthandEntry(entry);
					// The rule is checked as it will be registered, before anything is mounted, so a refused one leaves the api as it was.
					this.slothlet.handlers.permissionManager.assertRuleValid({ caller: `${normalizedPath}.**`, target, effect, condition });
					// Placed for the module code making the add, read before the build ran as no module (#597).
					listPush(ruleLayers[effect], this.slothlet.handlers.permissionManager.placeModuleRule({ target, effect }, writer));
				}
			}
		}

		// The reserved composite separator is disallowed in the apiPath as well, not only the moduleID:
		// remove()/leaves() recover a base moduleID by splitting their argument on the separator, so a mount
		// whose apiPath carried it would let a later remove(`seg<sep>ment`) split the path to "seg" and detach
		// the wrong module. When an explicit (clean) moduleID is supplied the auto-generated-id guard below
		// can't catch it, so reject the apiPath here as a path-validation error. The no-moduleID case falls
		// through to that guard instead, where the offending token surfaces as the auto-generated moduleID.
		if (restOptions.moduleID && StringMethods.includes(normalizedPath, MODULE_ID_SEPARATOR)) {
			const segIndex = ArrayMethods.findIndex(parts, (p) => StringMethods.includes(p, MODULE_ID_SEPARATOR));
			throw new this.SlothletError("API_PATH_INVALID", {
				path: segmentsOf(normalizedPath),
				segment: parts[segIndex],
				index: segIndex,
				reason: translate("API_PATH_REASON_RESERVED_SEPARATOR")
			});
		}

		// Compute effective (versioned) mount path when versionConfig.version is present
		let effectivePath = normalizedPath;
		let effectiveParts = parts;
		if (versionConfig?.version !== undefined && versionConfig?.version !== null) {
			// Guard: the root path (empty normalizedPath) cannot host a versioned add because
			// VersionManager would build versionedPath as "v1." (trailing dot) and mount the
			// dispatcher at api[""] — both of which produce broken tree entries.
			if (normalizedPath === "") {
				throw new this.SlothletError("API_PATH_INVALID", {
					path: segmentsOf(apiPath),
					reason: translate("API_PATH_REASON_VERSIONED_ROOT"),
					index: undefined,
					segment: undefined
				});
			}
			if (typeof versionConfig.version !== "string" || !StringMethods.trim(String(versionConfig.version))) {
				throw new this.SlothletError("VERSION_TAG_INVALID", {
					received: versionConfig.version
				});
			}
			const versionTag = StringMethods.trim(String(versionConfig.version));
			// A tag already registered at this path fails registration once the add has mounted, and the rollback that
			// then undoes the mount goes by module id: an add reusing the registered module's id would take that module
			// with it (#986). Refused here, before anything changes. An add that loses a race to the same tag still
			// fails at registration and rolls back.
			if (this.slothlet.handlers.versionManager?.getVersionMetadataByPath(normalizedPath, versionTag) !== undefined) {
				throw new this.SlothletError("VERSION_REGISTER_DUPLICATE", {
					version: versionTag,
					path: segmentsOf(normalizedPath)
				});
			}
			// Build effectiveParts as [versionTag, ...parts] rather than splitting effectivePath
			// on ".". Splitting would fragment version tags that contain dots (e.g. "2.3.0" →
			// ["2","3","0"]) creating unintended nested namespaces. Using the pre-split `parts`
			// array keeps the version tag atomic and handles empty normalizedPath cleanly.
			effectiveParts = concatLists([versionTag], parts);
			effectivePath = ArrayMethods.join(effectiveParts, ".");
			// The tag becomes the mount's first segment, so it is held to the rules of any path segment: not
			// `slothlet`, not a prototype-pollution key, and not `then`, which would make the api root thenable.
			// Nor may it hold the reserved separator: remove() and leaves() split their argument on it, so a
			// mount path carrying it could be split to another module's id. The checks above see only the
			// logical path and the moduleID, which the tag is not part of.
			this.normalizeApiPath(effectiveParts);
			this.#assertSafeSegments(effectivePath, effectiveParts, true);
			if (StringMethods.includes(versionTag, MODULE_ID_SEPARATOR)) {
				throw new this.SlothletError("API_PATH_INVALID", {
					path: segmentsOf(effectivePath),
					segment: versionTag,
					index: 0,
					reason: translate("API_PATH_REASON_RESERVED_SEPARATOR")
				});
			}
		}

		// A versioned add mounts at `<versionTag>.<apiPath>` too, besides the dispatcher at `apiPath` checked above:
		// module code needs that path as well, checked before anything changes (#625).
		if (writer !== null && effectivePath !== normalizedPath) {
			this.#assertModuleMountWrite(effectiveParts, writer, null, callerCeilings);
			this.#assertModuleReplace(effectiveParts, writer, restOptions, callerCeilings);
		}

		// Synthetic / in-memory leaf (#117): a non-string folderPath supplies inline content
		// instead of a path. A bare function → { default: fn } (one callable leaf); an object's
		// `exports` (or the object itself) provides the { default?, ...named } module. No
		// filesystem is touched — it flows through buildAPI's synthetic path, so flatten / wrap /
		// self / context / hooks / permissions apply exactly as for a file-loaded leaf.
		const isSynthetic =
			typeof folderPath === "function" || (folderPath !== null && typeof folderPath === "object" && !Arrays.isArray(folderPath));
		let syntheticExports = null;
		let resolvedPath, isDirectory, isFile;
		if (isSynthetic) {
			// A bare function is a single default export; an object's `exports` (or the object itself)
			// IS the module's export map. The raw exports flow straight through buildAPI's synthetic
			// path, so they flatten/wrap exactly as a file with those exports would — no special-casing.
			//
			// The export map must be a PLAIN object: the flatten pipeline expects a
			// `{ default?, ...named }` shape, so class instances (Map/Date/Buffer/TypedArray/…) would
			// otherwise pass a bare `typeof === "object"` check and silently produce empty/odd mounts
			// instead of a structured validation error (#136 review).
			const isPlainObject = (value) => {
				if (value === null || typeof value !== "object") return false;
				const proto = Objects.getPrototypeOf(value);
				return proto === Objects.prototype || proto === null;
			};
			const describeNonPlain = (value) =>
				value === null
					? "null"
					: Arrays.isArray(value)
						? "array"
						: typeof value === "object"
							? `${value.constructor?.name ?? "non-plain object"} instance`
							: typeof value;
			if (typeof folderPath === "function") {
				syntheticExports = { default: folderPath };
			} else if (Objects.hasOwn(folderPath, "exports")) {
				// Explicit `{ exports: <map> }` wrapper: the inner value must be the module's
				// { default?, ...named } export map (a plain, non-array object). Without this guard a
				// malformed wrapper ({ exports: null }, { exports: () => {} }, { exports: [] },
				// { exports: new Map() }) falls through to treating the OUTER object as the map and
				// silently mounts a leaf named "exports".
				const inner = folderPath.exports;
				if (!isPlainObject(inner)) {
					throw new this.SlothletError("INLINE_EXPORTS_INVALID", {
						received: describeNonPlain(inner)
					});
				}
				syntheticExports = inner;
			} else if (isPlainObject(folderPath)) {
				// No `exports` wrapper — the plain object itself IS the export map / content: its own
				// keys flatten onto the mount path exactly as a scanned directory's files would (a
				// function value becomes a callable leaf, a non-function value a data leaf), INCLUDING
				// keys that happen to share an option name. Options are never auto-extracted from the
				// 2nd argument — pass them as the 3rd argument, or use the `{ exports, ...options }`
				// shorthand handled above. (#136 review)
				syntheticExports = folderPath;
			} else {
				// A non-plain object (Map/Date/Buffer/TypedArray/class instance) is not a valid export
				// map; reject with a structured error rather than flowing into the flatten pipeline.
				throw new this.SlothletError("INLINE_CONTENT_INVALID", {
					received: describeNonPlain(folderPath)
				});
			}
			// At root there is no mount-path segment for a `default` export to land on, and slothlet
			// does NOT make the api root itself callable. So the default must be a *named* function —
			// its name becomes the root key (api.<name>). Re-key default → its name; non-default
			// exports already carry their object keys as names (#136 review).
			if (parts.length === 0 && typeof syntheticExports.default === "function") {
				// A *function* default has no key to land on at root, so its own name becomes the root
				// key (api.<name>); the api root itself is not made callable. add() is a runtime command
				// (initialization builds through buildAPI, never a synthetic root add), so an unplaceable
				// or colliding default warns and proceeds rather than throwing (#136 review). A non-function
				// default (e.g. an object) is left to the normal flatten, which spreads its keys onto root.
				const def = syntheticExports.default;
				const { default: ___default, ...named } = syntheticExports;
				if (!def.name || def.name === "default") {
					// No usable name — "default" is only inferred from the `default:` key (an anonymous
					// value). There is nothing to key it onto at root, so warn and drop it; any named
					// exports still mount (if none remain, the empty-root warning below covers it).
					// The warning prints unless the instance is silent; the impl:warning event fires regardless of
					// `silent` so programmatic observers see the dropped default even under silent (#148).
					new this.SlothletWarning("WARNING_INLINE_ROOT_UNNAMED", {});
					await this.emitImplDiagnostic("warning", {
						apiPath: normalizedPath,
						code: "WARNING_INLINE_ROOT_UNNAMED",
						context: {},
						source: "addApi",
						moduleID: restOptions.moduleID
					});
					syntheticExports = named;
				} else {
					// The default re-keys to def.name; if a named export already claims that key, warn and
					// let the named export win (the spread below overwrites the re-keyed default). Console
					// warning prints unless the instance is silent; impl:warning fires regardless of `silent` (#148).
					if (Objects.hasOwn(named, def.name)) {
						new this.SlothletWarning("WARNING_INLINE_ROOT_COLLISION", { name: def.name });
						await this.emitImplDiagnostic("warning", {
							apiPath: normalizedPath,
							code: "WARNING_INLINE_ROOT_COLLISION",
							context: { name: def.name },
							source: "addApi",
							moduleID: restOptions.moduleID
						});
					}
					syntheticExports = { [def.name]: def, ...named };
				}
			}
			// isDirectory stays undefined here: the synthetic path is neither a dir nor a file, and
			// downstream branching keys off `isSynthetic` / `isFile`, so it is never read (CodeQL #102).
			isFile = false;
			resolvedPath = `synthetic:${normalizedPath || "root"}`;
		} else {
			// Resolve path - supports both files and directories
			({ resolvedPath, isDirectory, isFile } = await this.resolvePath(folderPath));

			// Validate that the path is either a directory or a supported file type
			if (!isDirectory && !isFile) {
				throw new this.SlothletError("PATH_TYPE_UNSUPPORTED", {
					path: resolvedPath
				});
			}

			if (isFile) {
				// Validate file extension for files
				const { ext } = fileParts(resolvedPath);
				if (!ArrayMethods.includes([".mjs", ".cjs", ".js"], ext)) {
					throw new this.SlothletError("FILE_TYPE_UNSUPPORTED", {
						path: resolvedPath,
						extension: ext
					});
				}
			}
		}

		// For backward compatibility and history tracking, use original behavior
		const resolvedFolderPath = resolvedPath;

		// Determine collision handling
		// forceOverwrite flag forces replace mode (overrides config)
		// Otherwise use explicit collisionMode option or fall back to config default
		let collisionMode;
		if (restOptions.forceOverwrite) {
			collisionMode = "replace";
		} else {
			// collision.api is always set in config; the "error" fallback is unreachable.
			collisionMode = /* v8 ignore next */ restOptions.collisionMode || this.____config.api?.collision?.mode?.api || "error";
		}

		const mutateExisting = !!(restOptions.mutateExisting || collisionMode === "merge");

		// The paths where this add takes a member code had written or deleted, recorded as its merge runs and kept on
		// its history entry for a reload's replay (#1733). Only a merge / merge-replace add records them; a replayed add
		// (recordHistory false) reads them from its history entry instead.
		const emptyAt =
			restOptions.recordHistory !== false && (collisionMode === "merge-replace" || collisionMode === "merge")
				? { paths: [], at: [] }
				: null;

		const moduleID = restOptions.moduleID ? String(restOptions.moduleID) : this.buildDefaultModuleId(normalizedPath, resolvedFolderPath);
		// No moduleID was supplied, so the id is derived from the apiPath; if that apiPath carries the reserved
		// separator the auto-generated id inherits it, breaking the "no moduleID contains the separator"
		// invariant that composite splitting (remove/metadata) relies on. A user-supplied id is refused above,
		// and a supplied id with a separator-bearing apiPath is refused as an API_PATH_INVALID
		// after normalizeApiPath; this catches the remaining auto-generated case at the point the id is finalized.
		if (StringMethods.includes(moduleID, MODULE_ID_SEPARATOR)) {
			throw new this.SlothletError("MODULE_ID_RESERVED_SEPARATOR", {
				module: moduleID,
				separator: MODULE_ID_SEPARATOR
			});
		}
		// Re-arm this moduleID before any registration below: a prior removal (unregister()/
		// markUnregistered()) leaves it permanently blocked from registering again otherwise (#372
		// review — see OwnershipManager#clearUnregistered's own doc comment for the full reasoning).
		this.slothlet.handlers.ownership?.clearUnregistered?.(moduleID);
		// buildDefaultModuleId always returns a non-empty "<prefix>_<random>" string, but a truthy moduleID can still
		// stringify to "" (an empty array does): a forced add then has no id to record ownership under.
		if (restOptions.forceOverwrite && !moduleID) {
			throw new this.SlothletError("MODULE_ID_REQUIRED", {
				path: segmentsOf(normalizedPath)
			});
		}

		// For single files, we need to pass the parent directory to buildAPI
		// along with a file filter to load only that specific file
		let dirForBuild = resolvedFolderPath;
		let fileFilter = null;

		if (isFile) {
			const { dir, name: fileName } = fileParts(resolvedFolderPath);
			dirForBuild = dir;
			fileFilter = (file) => file === fileName;
		}

		// Decided before this add records its mount: a removed module mounted again is imported fresh (#793).
		const cacheBust = isSynthetic ? null : this.#reAddCacheBust(moduleID);
		// A module mounted under an id no live module has is a new one (#625): its code, built from here on, stands for
		// this mount, and code of an earlier module under the id does not. A replay rebuilds the mounts that are there.
		if (restOptions.recordHistory !== false) this.#beginIncarnation(moduleID);

		// Snapshot the entries moduleID already legitimately owned BEFORE buildAPI runs. buildAPI's
		// wrapper construction fires impl:created with apiPathPrefix as the wrapper's own apiPath —
		// the framework's generic impl:created subscriber (slothlet.mjs) then speculatively registers
		// ownership for this candidate build, before the collision decision below even runs. If the
		// assignment is later rejected (skip/warn), that speculative registration must be reverted
		// (see the cleanup calls below): a path moduleID did not already own gets deleted outright,
		// while a path it did already own gets its value/filePath/source restored from this snapshot
		// instead — the speculative registration's duplicate-entry update overwrote those fields on
		// the SAME entry moduleID already legitimately held, so merely skipping deletion still left
		// getCurrentValue() able to return the rejected candidate's content (#366 review).
		// An add cannot run without the ownership handler (it reads module mounts unguarded), and snapshotModuleEntries
		// always returns a Map, so the `|| new Map()` fallback is unreachable.
		const priorEntriesForModule = /* v8 ignore next */ this.slothlet.handlers.ownership?.snapshotModuleEntries(moduleID) || new Map();
		// Same reasoning, for RoutineManager's independent raw-capture cache (#372/#373): its
		// onImplCreated subscriber captures every constructed wrapper's function too, regardless of
		// whether this build is later accepted — relevant only under routines.stack: true, which
		// bypasses the ownership filter entirely.
		// The routine handler is optional to an add; without it there are no raw entries to snapshot.
		const priorRawEntriesForModule = this.slothlet.handlers.routineManager?.snapshotRawEntries(moduleID) || new Map();
		// Record the collision mode this add places moduleID's content under BEFORE buildAPI runs, so the
		// registrations its wrapper construction (and any later lazy materialization) triggers through the
		// generic impl:created/impl:changed subscribers use it rather than the instance default — under
		// "replace"/"merge-replace" (forceOverwrite included) this module's content is what goes live, and
		// the default "merge" recorded it as a merge loser wherever another module's function already sat
		// (#524). Restored if the add is abandoned.
		const priorPlacementMode = this.slothlet.handlers.ownership.setPlacementMode(moduleID, effectivePath, collisionMode);
		// The mount takes its placement number here, as the add starts (#1464): what it pushes later, a lazy folder's load
		// included, is not newer than a value written meanwhile.
		const priorMountNumber = this.slothlet.handlers.ownership.takeMountNumber(moduleID, effectivePath);
		const restorePlacementMode = () => {
			this.slothlet.handlers.ownership.setPlacementMode(moduleID, effectivePath, priorPlacementMode);
			this.slothlet.handlers.ownership.restoreMountNumber(moduleID, effectivePath, priorMountNumber);
		};
		// Revert whatever speculative ownership/raw state this candidate build has created for
		// moduleID so far. Unlike the skip/warn cleanup calls elsewhere in this function (which walk
		// a concrete apiToMerge value), this is also the recovery path for buildAPI()/setValueAtPath()
		// THROWING outright (a genuine collisionMode: "error" collision, in either processFiles()'s
		// own internal candidate handling or this function's own top-level check) — there may be no
		// valid api-tree reference left to walk at that point, so both managers' state-driven variant
		// is used instead (#372 review).
		const revertSpeculativeState = () => {
			restorePlacementMode();
			this.slothlet.handlers.ownership?.revertSpeculativeState(moduleID, priorEntriesForModule);
			this.slothlet.handlers.routineManager?.revertSpeculativeState(moduleID, priorRawEntriesForModule);
		};

		let newApi;
		try {
			newApi = await this.slothlet.builders.builder.buildAPI({
				dir: dirForBuild,
				mode: this.____config.mode,
				// Use apiPathPrefix so wrappers have correct full API paths
				// User specified the path, folder loads normally under that path
				// Empty string means root level (no prefix)
				// When versioned, effectivePath = "v1.auth" so wrappers get versioned paths
				apiPathPrefix: effectivePath,
				// The actual key Config#normalizeCollision's { initial, api } object uses (#367).
				// "addApi" (the former value here) matched neither "initial" nor "api", so every
				// config-driven collision-mode fallback keyed by this value — getOwnershipCollisionMode()
				// AND api-assignment.mjs's own identical inline fallback, which decides the real
				// file-vs-folder merge outcome for a same-name collision within one module directory —
				// silently used its own hardcoded "merge" default instead of the instance's actually
				// configured api-level collision mode.
				collisionContext: "api",
				moduleID: moduleID,
				// CRITICAL: Pass collision mode so lifecycle handlers can register ownership correctly
				collisionMode: collisionMode,
				// For single file loading, pass file filter
				fileFilter: fileFilter,
				cacheBust,
				hidden: restOptions.hidden ?? null,
				// Synthetic / in-memory leaf (#117): supply the raw inline exports; the builder takes the
				// intermediate key's name from the mount path itself.
				...(isSynthetic ? { syntheticExports } : {})
			});
		} catch (err) {
			revertSpeculativeState();
			throw err;
		} finally {
			// Whatever the build imported is in Node's cache under this id now, whether or not the add goes live.
			if (!isSynthetic) SetMethods.add(this.#builtModuleIDs(), splitText(String(moduleID), MODULE_ID_SEPARATOR)[0]);
		}

		this.slothlet.debug("api", {
			key: "DEBUG_MODE_ADD_API_COMPONENT_BUILD_RETURN",
			topLevelKeys: Objects.keys(newApi),
			dottedKeys: filterList(Objects.keys(newApi), (k) => StringMethods.includes(k, ".")),
			wrappers: mapList(
				filterList(Objects.keys(newApi), (k) => resolveWrapper(newApi[k]) !== null),
				(k) => {
					const _w = resolveWrapper(newApi[k]);
					return {
						key: k,
						apiPath: _w.apiPath,
						implKeys: Objects.keys(_w.____slothletInternal.impl || {}),
						childCacheSize: filterList(Objects.keys(_w), (k) => !isFrameworkReservedKey(k)).length,
						childCacheKeys: filterList(Objects.keys(_w), (k) => !isFrameworkReservedKey(k))
					};
				}
			),
			nonWrappers: mapList(
				filterList(Objects.keys(newApi), (k) => resolveWrapper(newApi[k]) === null),
				(k) => ({ key: k, type: typeof newApi[k] })
			)
		});

		// Use the full newApi structure - user specified the path, folder loads under it
		// Example: api.add("math", folder_with_math.mjs) creates api.math.math.add
		// Example: api.add("", folder) or api.add(null, folder) loads directly to root
		// This is expected - user said "load under math", folder creates "math" namespace
		let apiToMerge = newApi;

		// Special handling for single file loads:
		// When loading a single file, buildAPI returns { filename: exports }
		// We want to expose the exports directly at the target path, not nested under filename.
		// A callable newApi is not that `{ filename: exports }` holder: it is the module's default
		// function itself, already flattened to the build root, and its keys are the module's other
		// exports (`{ default: fn, extra }` → fn with member `extra`), which stay its members.
		if ((isFile || isSynthetic) && typeof newApi !== "function" && Objects.keys(newApi).length === 1) {
			const fileName = Objects.keys(newApi)[0];
			apiToMerge = newApi[fileName];
		}

		// Rule 13 (F08) - C25: AddApi Path Deduplication Flattening
		// When api.add("config", folder) produces newApi containing a key that matches the last
		// segment of the mount path (e.g. newApi.config), the user already scoped the mount point
		// so "config" inside produces a duplicate level.  Hoist: spread newApi[lastPart]'s own
		// keys directly into newApi and delete the duplicate key.  Conditions:
		//   1. normalizedPath is non-empty (not a root-level add)
		//   2. newApi contains a key equal to the last segment of normalizedPath
		//   3. The value at that key is an object or function (a real namespace, not a primitive)
		//   4. The matching value comes from a direct child of the mounted directory: a FILE at its root
		//      (config.mjs), or a file of its subfolder of that name (config/config.mjs), that subfolder being the one
		//      Rule 22 leaves standing for it (config/config/config.mjs when config/ holds nothing else). A FOLDER of
		//      that name inside the hoisted one is a nested namespace and stays (config/z.mjs + config/config/x.mjs is
		//      config.z and config.config.x).
		//   The builder decides (4) as it places the entry and records the mount path itself on a node this hoists
		//   (modes-processor's `hoistedOntoMount`); the node's recorded path is read here, so the tree and the recorded
		//   path cannot disagree (#743).
		if (!isFile && normalizedPath) {
			const lastPart = StringMethods.includes(normalizedPath, ".") ? ArrayMethods.pop(splitText(normalizedPath, ".")) : normalizedPath;
			if (lastPart && Objects.hasOwn(apiToMerge, lastPart)) {
				const dupValue = apiToMerge[lastPart];
				const dupType = typeof dupValue;
				// dupValue from buildAPI is always a wrapper proxy (object/function); null and non-object arms unreachable.
				/* v8 ignore else */
				if (dupValue !== null && (dupType === "object" || dupType === "function")) {
					// The builder recorded the mount path itself on a node it places for this hoist; any other node at
					// the key keeps its own segment (a folder nested in the hoisted one, an entry from deeper down).
					const dupWrapper = resolveWrapper(dupValue);
					// dupValue from buildAPI is always a wrapper proxy; the optional arms are defensive.
					const isDirectChild = dupWrapper?.____slothletInternal?.apiPath === effectivePath;

					if (isDirectChild) {
						// isDirectChild is true only when dupWrapper exists (its apiPath matched), so the FALSE arm is unreachable.
						const dupChildKeys = dupWrapper
							? filterList(Objects.keys(dupWrapper), (k) => !isFrameworkReservedKey(k))
							: /* v8 ignore next */ Objects.keys(dupValue);

						// Alone at the mounted folder's root, the duplicate is the whole mount: it is used as it is, so
						// what its value answers (a getter reading a later write, a Proxy's trapped members) stays live
						// instead of being copied key by key into a new object (#585 review).
						const dupHasSiblings = ArrayMethods.some(Objects.keys(apiToMerge), (k) => k !== lastPart);
						// A primitive default (`cfg/cfg.mjs` is `export default 42`) can't carry the other files of the
						// folder as members: the mount holds it under `default` beside them, as the same folder in the base
						// does (#1053).
						const dupImpl = dupWrapper?.____slothletInternal?.impl;
						if (this.#isPrimitiveEntry(dupImpl) && dupHasSiblings) {
							apiToMerge = this.#primitiveMount(dupImpl, apiToMerge, lastPart);
						} else if (this.#mountsSelfNamed(dupWrapper, dupHasSiblings)) {
							// The duplicate value is a leaf with nothing to hoist (e.g. a single self-named
							// exported function) — it already IS what belongs at the mount path. Rebuilding it
							// as a fresh plain object below would silently drop its callable nature and impl
							// (the leaf turns into `{}`), so use it directly instead. A sibling key alongside
							// the leaf (another file at the mounted folder's root) rides along as a property
							// on the leaf itself, mirroring the callable-namespace-with-children pattern this
							// function already supports below.
							const siblingKeys = filterList(Objects.keys(apiToMerge), (k) => k !== lastPart);
							for (let ofIndex = 0, ofList = siblingKeys; ofIndex < ofList.length; ofIndex++) {
								const k = ofList[ofIndex];
								dupValue[k] = apiToMerge[k];
							}
							apiToMerge = dupValue;
						} else {
							// Hoist all children of the duplicate key up to the same level
							const hoisted = {};
							for (let ofIndex = 0, ofList = Objects.keys(apiToMerge); ofIndex < ofList.length; ofIndex++) {
								const k = ofList[ofIndex];
								if (k !== lastPart) hoisted[k] = apiToMerge[k];
							}
							// Spread the duplicate namespace's own keys (the wrapper's child cache or plain keys). A module's accessor is
							// carried as the accessor it is, never run and kept as what it answered, as a fresh import runs no getter
							// (#1469).
							for (let ofIndex = 0, ofList = dupChildKeys; ofIndex < ofList.length; ofIndex++) {
								const k = ofList[ofIndex];
								// isDirectChild is true only when dupWrapper exists (its apiPath matched), so the dupValue[k] arm is unreachable.
								/* v8 ignore next */
								if (!dupWrapper) {
									hoisted[k] = dupValue[k];
									continue;
								}
								const held = Reflect.getOwnPropertyDescriptor(dupWrapper, k);
								if (held !== undefined && !("value" in held)) {
									const own =
										dupImpl !== null && (typeof dupImpl === "object" || typeof dupImpl === "function")
											? Reflect.getOwnPropertyDescriptor(dupImpl, k)
											: undefined;
									if (own !== undefined && !("value" in own)) Reflect.defineProperty(hoisted, k, own);
									continue;
								}
								hoisted[k] = dupWrapper[k];
							}
							apiToMerge = hoisted;
						}
						this.slothlet.debug("api", {
							key: "DEBUG_MODE_RULE_13_DEDUP_HOISTED_KEY",
							lastPart,
							newKeys: Objects.keys(apiToMerge)
						});
					}
				}
			}
		}

		if (this.____config.debug?.api) {
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_ADD_API_COMPONENT_MERGE_KEYS",
				keys: Objects.keys(apiToMerge),
				isRootLevel: parts.length === 0
			});
		}

		// For root-level additions (empty path), merge keys directly into API
		// For nested paths, wrap in container
		// Track if any API assignments succeeded (for metadata registration)
		let anyAssignmentSucceeded = false;
		// Keys actually merged at the API root (root-level adds only); declared in this outer scope
		// so the pending-materialization scan below iterates the keys we really mounted. For a
		// synthetic add those are the unwrapped export keys, not newApi's placeholder key (#136 review).
		let rootKeys = [];
		// Root-level keys whose own setValueAtPath assignment actually succeeded — used below so the
		// ownership registration walks only these keys' subtrees instead of the whole root merge,
		// matching the per-key collision decisions the loop already made (#366 review).
		const rootSucceededKeys = new Set();
		// Declared in this outer scope (like rootKeys) so the ownership registration below can look
		// up each succeeded key's own value without re-deriving the isSynthetic conditional.
		let rootSource = null;

		// The "error" collisionMode branch inside setValueAtPath() throws synchronously from within
		// this block (both the root-level per-key loop and the nested single-value branch below) —
		// revert the same speculative ownership/raw state buildAPI's construction already created for
		// moduleID before this decision ran, mirroring the buildAPI() try/catch above (#372 review).
		// Module code: every path the content writes, checked before any of it is placed (#625). Nothing of the add is
		// live yet, so a refusal reverts everything it registered, what loading lazy content for the check registered
		// included: the instance is left as a reload would rebuild it.
		if (writer !== null) {
			const content = parts.length === 0 ? (isSynthetic ? apiToMerge : newApi) : apiToMerge;
			try {
				await this.#assertModuleContent(
					parts.length === 0 ? [] : effectiveParts,
					content,
					writer,
					{ moduleID: String(moduleID), prior: priorEntriesForModule },
					callerCeilings
				);
			} catch (err) {
				// A live node handed in as content is left alone: only what the add built is dropped.
				this.invalidateSpeculativeWrappers(content, new WeakSet(), []);
				revertSpeculativeState();
				throw err;
			}
		}

		try {
			if (parts.length === 0) {
				// Root level - merge each key from newApi directly into api
				// For a synthetic add (#117) the exports were unwrapped out of the placeholder "synthetic"
				// key into apiToMerge; iterate that so they land at root, not nested under the placeholder.
				// File adds keep newApi (each file is already a top-level key).
				rootSource = isSynthetic ? apiToMerge : newApi;
				rootKeys = Objects.keys(rootSource);
				// Nothing to mount at root: an empty synthetic export map, an empty directory, or a callable
				// default with no named exports flattens to a value with no enumerable keys, so the merge
				// loop below assigns nothing. A root add is allowed — this is a no-op, not a hard error
				// (#136 review r3360502555): it follows the same warn-on-empty rule a normal directory add
				// does. A directory source is already warned by the Loader (WARNING_FOLDER_EMPTY); a
				// synthetic source has no scan, so surface the equivalent warning here, then fall through
				// (the merge loop iterates nothing and the add completes having mounted nothing).
				if (rootKeys.length === 0 && isSynthetic) {
					// Console warning prints unless the instance is silent; the impl:warning event fires regardless of `silent`
					// so a no-op root add is still observable programmatically (#148).
					new this.SlothletWarning("WARNING_INLINE_ROOT_EMPTY", {
						path: segmentsOf(normalizedPath)
					});
					await this.emitImplDiagnostic("warning", {
						apiPath: normalizedPath,
						code: "WARNING_INLINE_ROOT_EMPTY",
						context: { path: segmentsOf(normalizedPath) },
						source: "addApi",
						moduleID
					});
				}
				for (let ofIndex = 0, ofList = rootKeys; ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					const result1 = await this.setValueAtPath(this.slothlet.api, [key], rootSource[key], {
						mutateExisting,
						collisionMode,
						moduleID,
						emptyAt,
						sourceFolder: resolvedFolderPath
					});

					const result2 = await this.setValueAtPath(this.slothlet.boundApi, [key], rootSource[key], {
						mutateExisting,
						collisionMode,
						moduleID,
						emptyAt,
						sourceFolder: resolvedFolderPath
					});

					// If at least one succeeded, mark as successful
					if (result1 || result2) {
						anyAssignmentSucceeded = true;
						SetMethods.add(rootSucceededKeys, key);
					} else {
						// Both the api and boundApi assignments were rejected (skip/warn): the live tree
						// never adopted this key, so revert the speculative registrations buildAPI's
						// construction triggered via impl:created before this decision ran — restoring a
						// genuinely pre-existing entry rather than deleting it (#366 review, #372/#373).
						// An add cannot complete without the ownership handler (it reads module mounts unguarded), so
						// the ownership FALSE arm is unreachable; the routine handler is optional, and without it there is nothing to revert.
						/* v8 ignore else */
						if (this.slothlet.handlers.ownership) {
							this.slothlet.handlers.ownership.revertSpeculativeSubtree(rootSource[key], moduleID, key, priorEntriesForModule);
						}
						if (this.slothlet.handlers.routineManager) {
							this.slothlet.handlers.routineManager.revertSpeculativeSubtree(rootSource[key], moduleID, key, priorRawEntriesForModule);
						}
						// Also invalidate any wrapper in this rejected key's subtree: with
						// loader.materialize: true its materialization may already be in flight, and
						// left alone its later completion would re-emit impl:changed and re-capture this
						// never-mounted content, undoing the revert above (#372 review).
						this.invalidateSpeculativeWrappers(rootSource[key]);
					}
				}
			} else {
				// Nested path - wrap apiToMerge in a UnifiedWrapper for the container
				// This ensures metadata.get(api.lookup) and slothlet.node(api.lookup) work
				// The wrapper acts as a namespace container for the loaded API modules
				if (resolveWrapper(apiToMerge) === null) {
					// Check if apiToMerge is a function (root contributor pattern).
					// Functions with properties should remain callable even when loaded at nested paths.
					// This supports patterns like: api.logger() callable + api.logger.utils.debug()
					const isCallableNamespace = typeof apiToMerge === "function";

					const containerWrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
						apiPath: effectivePath,
						mode: this.____config.mode,
						isCallable: isCallableNamespace, // Preserve callable nature
						moduleID: moduleID,
						filePath: resolvedFolderPath,
						sourceFolder: resolvedFolderPath,
						// The node an inline add of several exports mounts holds them as a folder holds its files (#1464).
						holdsMounts: isSynthetic && inlineAddHoldsExports(syntheticExports)
					});
					// Set apiToMerge as the impl (function or object)
					containerWrapper.___setImpl(apiToMerge, moduleID);
					// Replace apiToMerge with the wrapped proxy
					apiToMerge = containerWrapper.___createProxy();
				}

				const result1 = await this.setValueAtPath(this.slothlet.api, effectiveParts, apiToMerge, {
					mutateExisting,
					collisionMode,
					moduleID, // Pass moduleID for lifecycle events
					emptyAt, // The paths this add takes outright, for a reload's replay to decide as it did (#1733)
					sourceFolder: resolvedFolderPath // Pass sourceFolder for wrapper creation
				});

				const result2 = await this.setValueAtPath(this.slothlet.boundApi, effectiveParts, apiToMerge, {
					mutateExisting,
					collisionMode,
					moduleID, // Pass moduleID for lifecycle events (boundApi container needs it too)
					emptyAt,
					sourceFolder: resolvedFolderPath // Pass sourceFolder for wrapper creation
				});

				// If at least one succeeded, mark as successful
				if (result1 || result2) {
					anyAssignmentSucceeded = true;
				} else {
					// Both the api and boundApi assignments were rejected (skip/warn): the live tree never
					// adopted this subtree, so revert the speculative registrations buildAPI's construction
					// triggered via impl:created before this decision ran — restoring a genuinely
					// pre-existing entry rather than deleting it (#366 review, #372/#373).
					// An add cannot complete without the ownership handler (it reads module mounts unguarded), so
					// the ownership FALSE arm is unreachable; the routine handler is optional, and without it there is nothing to revert.
					/* v8 ignore else */
					if (this.slothlet.handlers.ownership) {
						this.slothlet.handlers.ownership.revertSpeculativeSubtree(apiToMerge, moduleID, effectivePath, priorEntriesForModule);
					}
					if (this.slothlet.handlers.routineManager) {
						this.slothlet.handlers.routineManager.revertSpeculativeSubtree(apiToMerge, moduleID, effectivePath, priorRawEntriesForModule);
					}
					this.invalidateSpeculativeWrappers(apiToMerge);
				}
			}
		} catch (err) {
			// Not the blanket revertSpeculativeState() the buildAPI() try/catch above uses: for a
			// root-level add, an EARLIER key in this same loop may have already succeeded and gone
			// fully live before a LATER key's collision throws (a mixed batch under a global "error"
			// policy) — reverting moduleID's entire current state would incorrectly wipe out that
			// already-live, legitimate key too, since it has no entry in priorEntriesForModule
			// (it's genuinely new, not pre-existing) and would read as purely speculative. Revert
			// only the keys NOT in rootSucceededKeys instead; a nested (single-value, all-or-nothing)
			// add has nothing that could have partially succeeded before the same throw, so the
			// original apiToMerge/effectivePath subtree is always the correct, complete scope there.
			if (parts.length === 0) {
				for (let ofIndex = 0, ofList = rootKeys; ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (SetMethods.has(rootSucceededKeys, key)) continue;
					this.slothlet.handlers.ownership?.revertSpeculativeSubtree(rootSource[key], moduleID, key, priorEntriesForModule);
					this.slothlet.handlers.routineManager?.revertSpeculativeSubtree(rootSource[key], moduleID, key, priorRawEntriesForModule);
					this.invalidateSpeculativeWrappers(rootSource[key]);
				}
			} else {
				this.slothlet.handlers.ownership?.revertSpeculativeSubtree(apiToMerge, moduleID, effectivePath, priorEntriesForModule);
				this.slothlet.handlers.routineManager?.revertSpeculativeSubtree(apiToMerge, moduleID, effectivePath, priorRawEntriesForModule);
				this.invalidateSpeculativeWrappers(apiToMerge);
			}
			restorePlacementMode();
			throw err;
		}

		// CRITICAL: Await any fire-and-forget materializations before proceeding
		// During collision handling, lazy folder wrappers trigger materialization in the background
		// We must wait for these to complete before returning, otherwise:
		// 1. Metadata may not be fully registered for nested children
		// 2. Immediate remove() calls may not clean up all metadata
		// 3. Tests may see inconsistent state
		// The drain is the framework's own bookkeeping walk: its reads are marked as bookkeeping reads
		// (see readApiMember), so a member a module's own Proxy answers is not refused as a call by the
		// walk that carries no caller (#1548). Code the answers themselves run resolves its own caller.
		if (anyAssignmentSucceeded) {
			await unifiedWrapperOwn.asBookRead(() => this.#drainPendingMaterializations(effectiveParts, rootKeys, normalizedPath));
		}

		// Only register user metadata if the API was actually set (not skipped due to collision)
		// Metadata will be looked up via apiPath stored in system metadata on each wrapper
		// CRITICAL: Use root segment only (first part) for metadata key to ensure proper merging
		// e.g., "testMerge.config" → "testMerge", "nested.deep.path" → "nested"
		// For root level (empty path), register metadata on each top-level key
		if (anyAssignmentSucceeded && metadata && Objects.keys(metadata).length > 0 && this.slothlet.handlers.metadata) {
			if (parts.length === 0) {
				// Root level - register metadata only on the keys that actually landed. The full
				// newApi includes keys a skip/warn collision rejected (never assigned onto the live
				// tree) — registering metadata for those attaches it to a placeholder/rejected key,
				// the same class of bug the ownership/cache gating below this block already fixed
				// (#372 review — suppressed finding, api-manager.mjs:2366).
				for (const key of setValues(rootSucceededKeys)) {
					this.slothlet.handlers.metadata.registerUserMetadata(key, metadata);
				}
			} else {
				// For versioned adds effectiveParts[0] is the version tag (e.g. "v1"), matching
				// the apiPath root that wrappers receive from buildAPI( apiPathPrefix: effectivePath ).
				// For non-versioned adds effectiveParts === parts, so effectiveParts[0] equals
				// normalizedPath.split(".")[0] — behaviour is identical.
				const rootSegment = effectiveParts[0];
				this.slothlet.handlers.metadata.registerUserMetadata(rootSegment, metadata);
			}
		}

		// A package mount's manifest is reported by slothlet.node(target) for every node of the module, never as metadata.
		if (anyAssignmentSucceeded && this.slothlet.handlers.metadata) {
			this.slothlet.handlers.metadata.setModuleManifest(moduleID, restOptions[MODULE_MANIFEST]);
		}

		// Where the mount landed, when it landed through an alias — computed in the ownership block
		// below and read by the history recording further down, so it is hoisted here: an add that
		// did not reach the ownership block records at the path it was asked at (#1167).
		let landingPath = effectivePath;
		// Register ownership for added API
		// For versioned adds effectivePath is the actual mount point (e.g. "v1.auth"); for non-versioned
		// effectivePath === normalizedPath, so this is always correct for both cases.
		// Gated on anyAssignmentSucceeded (same guard the metadata registration above uses): a
		// skip/warn collision means setValueAtPath rejected the assignment and the live tree still
		// holds the PRIOR value, so registering this module's subtree as owned here would let a
		// rejected module become getCurrentOwner() and get invoked by the routine system even though
		// it was never actually composed onto the api (#366 review).
		// Nothing assigned (a skip / warn collision) registers nothing.
		if (anyAssignmentSucceeded && this.slothlet.handlers.ownership && moduleID) {
			// Where the mount really landed: a mount path that runs through an alias — another node stored at
			// one of its segments — merges into the node the alias stands for (#625), so the ownership of what
			// the add placed is recorded where the content is, not at the path it was asked for (#673).
			// Otherwise removing the module takes the alias off the tree and leaves the content where it
			// landed, owned by nobody's removal. The walk runs after the assignment, so it sees the tree as
			// the mount left it: a merge into an alias reads the aliased node's own api path, while a replace
			// that swapped a node in at the path reads the path itself. A path through an accessor (or a
			// stored Proxy) is not walked — what it answers is not known without running it — and registers
			// at the path as asked, as before.
			const landed = this.#walkReach(effectiveParts);
			landingPath =
				landed.opaque || landed.paths.length === 0 ? effectivePath : ArrayMethods.join(landed.paths[landed.paths.length - 1], ".");
			if (landingPath !== effectivePath) {
				// Nothing of this add is live at the path it was asked for: the registrations the build's
				// construction made there are speculative and come off — restored where the module genuinely
				// owned a path before — before the subtree is recorded where it landed. The same revert a
				// rejected candidate gets, taken for a mount that landed through an alias (#673). Driven by
				// the module's own registrations, not a walk of the content: reading a built wrapper's
				// members through its traps is held to the read rules like any read, and a gated walk
				// silently misses them. The routine captures the build recorded keep the path they were
				// asked at: a revert here tears down the wrappers it captured, and they are the content
				// now live where the mount landed.
				this.slothlet.handlers.ownership.revertSpeculativeState(moduleID, priorEntriesForModule);
				// The routine captures the build recorded keep the path they were asked at, while
				// ownership is recorded where the content landed — a contribution still keyed at the
				// asked-for path fails the current-owner check and never joins the cascade (#1167).
				// They follow the landing path.
				this.slothlet.handlers.routineManager?.rekeyModulePath(moduleID, effectivePath, landingPath);
			}
			if (parts.length === 0) {
				// Root-level add: register ownership per succeeded key only. Walking the whole
				// apiToMerge (as the nested branch below does) would re-register every key, including
				// one whose own assignment was rejected under skip/warn and already had its
				// speculative registration reverted above — silently undoing that revert (#366 review).
				for (const key of setValues(rootSucceededKeys)) {
					this.slothlet.handlers.ownership.registerSubtree(rootSource[key], moduleID, key, { collisionMode });
				}
			} else {
				// Passing the real collision mode lets a "replace"/"merge-replace" add claim every path it
				// placed, over registrations that landed during the collision itself — in lazy mode the
				// replaced module's wrappers materialize there and register after this module's (#524).
				this.slothlet.handlers.ownership.registerSubtree(apiToMerge, moduleID, landingPath, { collisionMode });
			}
			// Record the mount endpoint so setOwnedProperty can resolve this
			// module's ownership root without consulting apiCacheManager.
			this.slothlet.handlers.ownership.setModuleEndpoint(moduleID, landingPath);
			MapMethods.set(
				this.mountedBy,
				this.mountKey(moduleID, landingPath),
				mountedBy === null ? null : splitText(String(mountedBy), MODULE_ID_SEPARATOR)[0]
			);
		}
		// Nothing of this add went live (skip/warn), so the placement it recorded does not apply (#524).
		if (!anyAssignmentSucceeded) restorePlacementMode();

		// Store API in cache (PRIMARY STORAGE). Gated on anyAssignmentSucceeded — the same guard the
		// ownership registration above uses — and, for a root-level add, filtered to only the keys
		// that actually succeeded, matching rootSucceededKeys' own scoping there. Caching the FULL
		// candidate (including a skip/warn-rejected root key, or the whole thing when nothing
		// succeeded at all) let a later targeted reload — which reads this cache directly and
		// force-replaces by default, bypassing the original collision decision entirely — resurrect
		// content that was never actually mounted (#372 review).
		if (anyAssignmentSucceeded && this.slothlet.handlers.apiCacheManager) {
			const cachedApi =
				parts.length === 0 ? objectFromEntries(mapList(setToArray(rootSucceededKeys), (key) => [key, rootSource[key]])) : newApi;
			this.slothlet.handlers.apiCacheManager.set(moduleID, {
				endpoint: effectivePath,
				moduleID: moduleID,
				api: cachedApi,
				folderPath: resolvedFolderPath,
				// Synthetic / in-memory leaf (#117): there's no file to re-read on reload, so keep
				// the exports here — the reload path re-applies them via buildAPI({ syntheticExports }).
				syntheticExports: isSynthetic ? syntheticExports : null,
				// A single-file add: the folder its build scans and the one file it loads there, so a reload builds
				// it the way the add did, not by scanning the file's path as a folder.
				file: isFile ? { dir: dirForBuild, name: fileParts(resolvedFolderPath).name } : null,
				mode: this.____config.mode,
				sanitizeOptions: this.____config.sanitize || {},
				hidden: restOptions.hidden ?? null,
				collisionMode: collisionMode,
				config: { ...this.____config },
				timestamp: this.clock.now()
			});
		}

		// Gated on anyAssignmentSucceeded — a fully-rejected add (skip/warn) never mounted anything,
		// so recording it here would let a full reload replay a real, load-bearing "add" op for
		// content that was never live, and addHistory would misreport it as a genuine add (#372
		// review). A PARTIAL root-level success still records the op: replay re-derives the same
		// per-key split from the same folderPath/options, which is how the succeeded keys survive a
		// reload at all.
		// The history entries this add records, so a rollback scrubs these and no other entry of the same module (#986).
		let recordedAdd = null;
		let recordedOperation = null;
		if (anyAssignmentSucceeded && this.slothlet.handlers.ownership) {
			if (restOptions.recordHistory !== false) {
				// For a synthetic / in-memory add there is no file to re-read: record the ORIGINAL inline
				// value (the function / export map / `{exports,...}` object the caller passed) as folderPath
				// so replay and restore re-run the identical synthetic add. `resolvedFolderPath` is only the
				// `synthetic:<path>` sentinel, which replay would wrongly treat as a filesystem path (#117).
				const historyFolderPath = isSynthetic ? folderPath : resolvedFolderPath;
				// The path the history records the add at: the path it was asked at, except when the
				// mount landed through an alias — a reload replays the add where the content is, or the
				// replayed mount would land at the alias path instead of the landing path (#1167). A
				// versioned add keeps the path it was asked at (its landing path carries the version tag,
				// which replay must not bake in), and an unversioned add's landing path is the asked-for
				// one, so only the alias case changes.
				const historyPath = landingPath !== effectivePath ? landingPath : normalizedPath;
				// The history of the api manager the instance has now, which is not this one when a full reload swapped
				// in its new copy while this add loaded: recorded here, the add would be lost at the next reload.
				const history = this._historyState();
				// Where the add took a member code had written or deleted, for a reload's replay (#1733); null for none.
				const emptyAtRecorded = emptyAt !== null && emptyAt.paths.length > 0 ? emptyAt.paths : null;
				recordedAdd = {
					apiPath: historyPath,
					folderPath: historyFolderPath,
					options: { ...restOptions, metadata, moduleID, [PERMISSION_RULE_LAYERS]: ruleLayers, [MOUNTED_BY]: mountedBy },
					moduleID,
					versionConfig: versionConfig || null
				};
				listPush(history.addHistory, recordedAdd);

				// Track in operation history for reload replay
				// Use normalizedPath (not effectivePath) so replay can re-apply versionConfig correctly;
				// the alias case records the landing path (#1167).
				recordedOperation = {
					type: "add",
					apiPath: historyPath,
					folderPath: historyFolderPath,
					options: { ...restOptions, metadata, moduleID, [PERMISSION_RULE_LAYERS]: ruleLayers, [MOUNTED_BY]: mountedBy },
					moduleID,
					versionConfig: versionConfig || null,
					// Where the replayed add stands over what the rebuild puts back (#1733).
					emptyAt: emptyAtRecorded
				};
				listPush(history.operationHistory, recordedOperation);
			}
		}

		// Register with VersionManager if this is a versioned add.
		// If registration or its dispatcher mount fails (e.g. VERSION_REGISTER_DUPLICATE), roll back the just-mounted
		// subtree so addApiComponent() does not leave the instance in a partially-mutated state
		// (orphaned cache entry, ownership record, and history entries).
		if (versionConfig?.version && this.slothlet.handlers.versionManager) {
			const versionTag = StringMethods.trim(String(versionConfig.version));
			try {
				await this.slothlet.handlers.versionManager.registerVersion(
					normalizedPath,
					versionTag,
					moduleID,
					versionConfig.metadata ?? {},
					versionConfig.default ?? false
				);
			} catch (error) {
				await this._rollbackFailedVersionedAdd({
					moduleID,
					effectivePath,
					recordedAdd,
					recordedOperation
				});
				throw error;
			}
		}

		// Register permission rules from options.permissions (e.g. { deny: [...], allow: [...] }). A function condition
		// in a rule module code mounts with runs as that module (#625).
		if (restOptions.permissions && this.slothlet.handlers?.permissionManager) {
			const perms = restOptions.permissions;
			const callerPattern = `${normalizedPath}.**`;

			if (Arrays.isArray(perms.deny)) {
				ArrayMethods.forEach(perms.deny, (entry, i) => {
					const { target, condition } = this.#normalizePermissionShorthandEntry(entry);
					this.slothlet.handlers.permissionManager.addRule(
						{
							caller: callerPattern,
							target,
							effect: "deny",
							condition: this.slothlet.handlers.permissionManager.pinConditions(condition, ruleLayers.deny[i].writer ?? null)
						},
						moduleID,
						null,
						ruleLayers.deny[i].layer
					);
				});
			}
			if (Arrays.isArray(perms.allow)) {
				ArrayMethods.forEach(perms.allow, (entry, i) => {
					const { target, condition } = this.#normalizePermissionShorthandEntry(entry);
					this.slothlet.handlers.permissionManager.addRule(
						{
							caller: callerPattern,
							target,
							effect: "allow",
							condition: this.slothlet.handlers.permissionManager.pinConditions(condition, ruleLayers.allow[i].writer ?? null)
						},
						moduleID,
						null,
						ruleLayers.allow[i].layer
					);
				});
			}
		}

		return moduleID;
	}

	/**
	 * The state whose history an add records into: that of the api manager the instance (or the run's copy) has now. It
	 * is this manager's own, except for an add that began before a full reload swapped in its new copy and finishes
	 * after: that add mounts into the new tree, so it goes in the new copy's history, and is replayed by the reloads
	 * after it.
	 * @returns {{addHistory: object[], operationHistory: object[]}} The state.
	 * @private
	 *
	 * @example
	 * listPush(this._historyState().operationHistory, entry);
	 */
	_historyState() {
		return this.slothlet.handlers.apiManager.state;
	}

	/**
	 * Roll back a failed versioned add.
	 *
	 * @description
	 * Called when `versionManager.registerVersion()` throws after the API tree, cache,
	 * ownership, and history have already been mutated by `addApiComponent()`. Scrubs
	 * the "add" entries this add recorded (and no other) from the history, then delegates tree/cache/ownership
	 * and `addHistory` cleanup to `removeApiComponent({ recordHistory: false })` so that
	 * no spurious "remove" entry is pushed into `operationHistory`.
	 *
	 * The rollback is best-effort: if `removeApiComponent` itself throws the error is
	 * swallowed and the caller re-throws the original registration error.
	 *
	 * @param {object} opts - Rollback context.
	 * @param {string} opts.moduleID - The moduleID of the just-added component.
	 * @param {string} opts.effectivePath - The effective (versioned) mount path, e.g. "v1.auth".
	 * @param {object|null} [opts.recordedAdd=null] - The `addHistory` entry the add pushed, or null when it pushed none.
	 * @param {object|null} [opts.recordedOperation=null] - The `operationHistory` entry the add pushed, or null when it
	 *   pushed none.
	 * @returns {Promise<void>}
	 * @package
	 *
	 * @example
	 * await this._rollbackFailedVersionedAdd({ moduleID, effectivePath, recordedAdd, recordedOperation });
	 */
	async _rollbackFailedVersionedAdd({ moduleID, effectivePath, recordedAdd = null, recordedOperation = null }) {
		// The history the add was recorded in (see _historyState).
		const history = this._historyState();
		// --- Step 1: Scrub operationHistory ---
		// removeApiComponent does not touch operationHistory. When called with
		// { recordHistory: false } it suppresses its own "remove" push but leaves the "add"
		// entry we already recorded. Remove that entry explicitly so no orphaned add survives. Only the entry this add
		// pushed is removed, matched by identity: an add run with `replay: false` pushed none (null matches nothing), and an
		// earlier add of the same module at the same path must stay (#986).
		history.operationHistory = filterList(history.operationHistory, (entry) => entry !== recordedOperation);

		// --- Step 2: Scrub addHistory ---
		// removeApiComponent also filters addHistory internally, but only when it succeeds.
		// Doing it here unconditionally ensures no orphaned addHistory entry remains even if
		// the teardown call below throws. As above, only the entry this add pushed.
		history.addHistory = filterList(history.addHistory, (entry) => entry !== recordedAdd);

		// --- Step 3: Tear down the mounted subtree, cache, and ownership ---
		// { recordHistory: false } prevents removeApiComponent from pushing a "remove" entry.
		// addHistory is already clean at this point so a double-filter is harmless.
		try {
			// moduleID is always a generated, truthy id in the versioned-add rollback flow; the effectivePath fallback is defensive and never taken.
			await this.removeApiComponent(/* v8 ignore next */ moduleID || effectivePath, {
				recordHistory: false
			});
		} catch {
			// Best-effort — both history arrays were already cleaned above; the caller
			// re-throws the original registerVersion error regardless.
		}
	}

	/**
	 * Delete `apiCacheManager` entries whose module is no longer mounted. Run
	 * after a removal so a fully-removed module leaves no stale cache entry
	 * behind. A module is considered orphaned when its mount endpoint no longer
	 * resolves in the live API tree — checking the tree directly handles
	 * removal by apiPath or moduleID uniformly, and preserves partial removals
	 * (a sub-path is removed but the endpoint still resolves → entry kept).
	 * Base modules (endpoint ".") own the whole tree and are never swept.
	 * @param {string[]} [keep=[]] - Modules that stay loaded whatever the tree shows at their endpoints.
	 * @returns {void}
	 * @private
	 */
	#sweepOrphanedCaches(keep = []) {
		const cacheManager = this.slothlet.handlers?.apiCacheManager;
		// Every removal that sweeps reads the cache manager unguarded before it gets here, so the TRUE arm is unreachable.
		/* v8 ignore if */
		if (!cacheManager) return;
		const root = this.slothlet.boundApi;
		for (let ofIndex = 0, ofList = cacheManager.getAllModuleIDs(); ofIndex < ofList.length; ofIndex++) {
			const moduleID = ofList[ofIndex];
			if (ArrayMethods.includes(keep, moduleID)) continue;
			const entry = cacheManager.get(moduleID);
			// Base modules own the whole tree — never orphaned by a path removal.
			if (!entry || entry.endpoint === "." || entry.endpoint === "") continue;
			// Endpoint no longer resolves in the live tree → module gone → stale.
			const parts = filterList(splitText(String(entry.endpoint), "."), Boolean);
			if (this.getValueAtPath(root, parts) === undefined) {
				cacheManager.delete(moduleID);
			}
		}
	}

	/**
	 * Does `apiPath` have any descendant currently owned by a module other than `moduleIDKey`?
	 * Scans the full ownership registry (every registered path). Used only for ROOT-mount removals, so a
	 * container created by a root mount isn't deleted out from under a sibling another module added beneath
	 * it (e.g. `api.add("x.b", …)` after another module created `x`). Not used for normal component removals
	 * — those own their whole subtree, and the registry can hold stale post-reload entries. Returns false
	 * for an empty/root apiPath.
	 * @param {string} apiPath - Container path to test.
	 * @param {string} moduleIDKey - The module being removed.
	 * @returns {boolean} True if a descendant is owned by another module.
	 * @private
	 */
	_hasForeignOwnedDescendant(apiPath, moduleIDKey) {
		const ownership = this.slothlet.handlers.ownership;
		if (!ownership || !apiPath) return false;
		const prefix = apiPath + ".";
		for (const p of mapKeys(ownership.pathToModule)) {
			if (!StringMethods.startsWith(p, prefix)) continue;
			const owner = ownership.getCurrentOwner(p);
			/* v8 ignore else - the false arm is unreachable: pathToModule keys always have a non-empty
			   owner stack (empty ones are deleted, see ownership.mjs removeOwnership) so `owner` is never
			   null, and the removed module's own paths are popped from the registry before this root-mount
			   scan runs, so no scanned descendant is ever same-module. Defensive guard against stale
			   post-reload entries. */
			if (owner && owner.moduleID !== moduleIDKey) return true;
		}
		return false;
	}

	/**
	 * Take a removed module's function off a path that stays for what other modules hold below it: a plain node takes its
	 * place, holding what is still someone's, so the removed module's code is no longer reached through it.
	 * @param {string} apiPath - The path that stays.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #dropKeptFunction(apiPath) {
		const { parts } = this.normalizeApiPath(apiPath);
		const ownership = this.slothlet.handlers.ownership;
		for (let at = 0, roots = [this.slothlet.api, this.slothlet.boundApi]; at < roots.length; at++) {
			const root = roots[at];
			const raw = resolveWrapper(this.#memberAtPath(root, parts));
			if (raw === null || !raw.____slothletInternal.isCallable) continue;
			const kept = [];
			for (let index = 0, keys = memberKeys(raw); index < keys.length; index++) {
				const below = `${apiPath}.${String(keys[index])}`;
				if (ownership.getCurrentOwner(below) === null && !this.#hasLiveForeignContent(below, "")) continue;
				listPush(kept, [keys[index], Objects.getOwnPropertyDescriptor(raw, keys[index])]);
				Reflect.deleteProperty(raw, keys[index]);
			}
			await this.deletePath(root, parts);
			const node = resolveWrapper(this.ensureParentPath(root, concatLists(parts, [""]), { moduleID: null, sourceFolder: null }));
			for (let index = 0; index < kept.length; index++) Objects.defineProperty(node, kept[index][0], kept[index][1]);
		}
	}

	/**
	 * The nodes the modules other than `moduleID` have on record at a path.
	 * @param {string} apiPath - The path.
	 * @param {string} moduleID - The module left out.
	 * @returns {object[]} Raw wrappers.
	 * @private
	 */
	#survivingNodes(apiPath, moduleID) {
		return mapList(
			filterList(this.slothlet.handlers.ownership.getPathHistory(apiPath), (entry) => entry.moduleID !== moduleID),
			(entry) => resolveWrapper(entry.value)
		);
	}

	/**
	 * The paths among a module's own where a replace of its placed it.
	 * @param {string} moduleID - The module.
	 * @param {string[]} paths - Paths it is recorded at.
	 * @returns {Set<string>} Those its replace placed.
	 * @private
	 */
	#replacedBy(moduleID, paths) {
		const ownership = this.slothlet.handlers.ownership;
		return setFrom(filterList(paths, (path) => ownership.getPlacementMode(moduleID, path) === "replace"));
	}

	/**
	 * Whether what stands at a path is a module's replace: a removal of a module that was not the current one there
	 * changes nothing of it.
	 * @param {string} apiPath - The path.
	 * @param {object} [ownership] - The records asked; the instance's by default.
	 * @returns {boolean} True when the current owner's content was placed there by a replace.
	 * @private
	 */
	#replaceStandsAt(apiPath, ownership = this.slothlet.handlers.ownership) {
		const owner = ownership.getCurrentOwner(apiPath);
		return owner !== null && ownership.getPlacementMode(owner.moduleID, apiPath) === "replace";
	}

	/**
	 * Whether the node at a path already shows what stands there once a module's record is gone, so the removal changes
	 * nothing of it: the module's record is hidden by another module's replace, or another module's entry stands on the
	 * path's stack, before and after, and a replace placed over the module's record left nothing of it on the node. A
	 * module merged on later doesn't change that. What a module's mount brought beneath a node such a replace took over
	 * is off the node as well, unless the module's own node stands there. Both removals (by id and by path) ask it for
	 * every path before the first record goes.
	 * @param {string} apiPath - The path.
	 * @param {string} moduleID - The module being removed.
	 * @returns {boolean} True when the node stays as it is.
	 * @private
	 */
	#standsWithout(apiPath, moduleID) {
		const ownership = this.slothlet.handlers.ownership;
		const history = ownership.getPathHistory(apiPath);
		// Off the api already: what the node holds here now, the host's value included, isn't this module's.
		if (ArrayMethods.some(history, (entry) => entry.moduleID === moduleID && entry.shadowedBy !== undefined)) return true;
		const standing = ownership.standingEntry(history);
		if (standing === null) return false;
		if (standing.moduleID === moduleID) {
			const lastDot = StringMethods.lastIndexOf(apiPath, ".");
			// A created member is marked by every replace above it, so standing here it was made after the last one.
			if (lastDot === -1 || standing.source === CREATED_SOURCE) return false;
			const live = resolveWrapper(this.#memberAtPath(this.slothlet.api, this.normalizeApiPath(apiPath).parts))?.____slothletInternal;
			if (live && !live.userAssigned && splitText(String(live.moduleID), MODULE_ID_SEPARATOR)[0] === moduleID) return false;
			const parentPath = StringMethods.slice(apiPath, 0, lastDot);
			return (
				ArrayMethods.some(ownership.getPathHistory(parentPath), (entry) => entry.moduleID === moduleID) &&
				this.#standsWithout(parentPath, moduleID)
			);
		}
		let over = false;
		for (let index = history.length - 1, above = true; index >= 0; index--) {
			const entry = history[index];
			if (entry.moduleID === moduleID) {
				above = false;
				continue;
			}
			// Held off the api by this module alone, the entry comes back with the removal.
			if (entry.shadowedBy && ArrayMethods.every(entry.shadowedBy, (id) => id === moduleID)) return false;
			if ((above || entry === standing) && ownership.getPlacementMode(entry.moduleID, apiPath) === "replace") over = true;
		}
		return over;
	}

	/**
	 * The wrappers the modules still owning `apiPath` contributed there, other than the live one (#531).
	 * @param {string} apiPath - A rolled-back path.
	 * @param {object} live - The live (raw) wrapper at `apiPath`.
	 * @returns {object[]} Raw wrappers, in ownership order; empty when the live wrapper is the only one.
	 * @private
	 *
	 * @description
	 * A cross-module `replace` swaps a namespace's colliding children for the overwriting module's, which
	 * detaches the overwritten module's wrappers from the live tree with their own children intact. They stay
	 * reachable through the ownership stack, so a removal can restore their content from them. Merge-loss
	 * entries are included: a namespace merged into another is flagged a loss against a lazy (callable)
	 * wrapper, yet its children are live; the impl restored at the path still comes from the current owner.
	 */
	#survivingContributions(apiPath, live) {
		const contributions = [];
		for (let ofIndex = 0, ofList = this.slothlet.handlers.ownership.getPathHistory(apiPath); ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			const wrapper = resolveWrapper(entry.value);
			// A node a delete retired — or one that stood under a node a delete retired — is off the api: it is not
			// a contribution a rollback restores from. Restoring it would place a member the delete took off back on
			// the tree, and claim the paths beneath it against the removal's own deletions (#1711).
			const internal = wrapper?.____slothletInternal;
			if (internal?.invalid === true || internal?.removed === true) continue;
			if (wrapper && wrapper !== live && !ArrayMethods.includes(contributions, wrapper)) listPush(contributions, wrapper);
		}
		return contributions;
	}

	/**
	 * Collect the live wrapper of every rolled-back path and snapshot the function of each that has one,
	 * before a removal restores into them (#533).
	 * @param {Array<{apiPath: string}>} rollbacks - The removal's rolled-back paths.
	 * @returns {Array<[string, object]>} `[apiPath, live raw wrapper]` for each path still in the tree.
	 * @private
	 *
	 * @description
	 * A module that created a namespace records the namespace's own wrapper as its ownership value, so its
	 * contribution reads through to the wrapper's current impl. The restore replaces that impl with the
	 * current owner's contribution — for a namespace, often a plain object from a module merged in later —
	 * so those entries are pinned to the function they hold now, for `#restoreNamespaceFunction` to read.
	 */
	#collectRolledBackNodes(rollbacks) {
		const callable = [];
		for (let ofIndex = 0, ofList = rollbacks; ofIndex < ofList.length; ofIndex++) {
			const { apiPath } = ofList[ofIndex];
			const live = resolveWrapper(this.#memberAtPath(this.slothlet.api, this.normalizeApiPath(apiPath).parts));
			if (!live) continue;
			const impl = live.____slothletInternal.impl;
			if (unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(impl))
				this.slothlet.handlers.ownership.pinLiveEntries(apiPath, live, impl, resolveWrapper);
			listPush(callable, [apiPath, live]);
		}
		return callable;
	}

	/**
	 * Put back on the api what `overwriterID`'s cross-module `replace` took off it (#3), at or under `underPath`.
	 * @param {string} overwriterID - The module whose replace hid the members.
	 * @param {?string} [underPath=null] - Only the members at or under this path; every one when null.
	 * @returns {void}
	 * @private
	 */
	#reattachShadows(overwriterID, underPath = null) {
		const shadows = MapMethods.get(this.state.replaceShadows, overwriterID);
		if (!shadows) return;
		const kept = [];
		for (let ofIndex = 0, ofList = shadows; ofIndex < ofList.length; ofIndex++) {
			const shadow = ofList[ofIndex];
			const shadowPath = `${shadow.container.____slothletInternal.apiPath}.${shadow.key}`;
			if (underPath !== null && shadowPath !== underPath && !StringMethods.startsWith(shadowPath, `${underPath}.`)) {
				listPush(kept, shadow);
				continue;
			}
			// Skip if the key was already reinstated (e.g. a later module re-provided it) — don't
			// clobber a live member with a stale shadow.
			if (Objects.hasOwn(shadow.container, shadow.key)) continue;
			frameworkWrite(shadow.container, () =>
				Objects.defineProperty(shadow.container, shadow.key, {
					__proto__: null,
					value: shadow.child,
					writable: false,
					enumerable: true,
					configurable: true
				})
			);
			// Back on the surface, so what of it is unloaded counts again.
			this._setShadowParked(shadow.child, false);
		}
		if (kept.length > 0) MapMethods.set(this.state.replaceShadows, overwriterID, kept);
		else MapMethods.delete(this.state.replaceShadows, overwriterID);
	}

	/**
	 * Forget what `overwriterID`'s replace holds off the api at or under the spots it mounted where a delete had taken
	 * the member off: that content is what the delete took off the api, so the spot stays gone when the module goes —
	 * re-attaching it would resurrect the member the delete took off (#1711).
	 * @param {string} overwriterID - The module whose replace hid the members.
	 * @param {Set<string>} spots - The api paths of the spots taken outright.
	 * @returns {void}
	 * @private
	 */
	#dropSpotShadows(overwriterID, spots) {
		const shadows = MapMethods.get(this.state.replaceShadows, overwriterID);
		if (!shadows || spots.size === 0) return;
		const kept = filterList(shadows, (shadow) => {
			const shadowPath = `${shadow.container.____slothletInternal.apiPath}.${shadow.key}`;
			for (const spot of setValues(spots)) {
				if (shadowPath === spot || StringMethods.startsWith(shadowPath, `${spot}.`)) return false;
			}
			return true;
		});
		if (kept.length > 0) MapMethods.set(this.state.replaceShadows, overwriterID, kept);
		else MapMethods.delete(this.state.replaceShadows, overwriterID);
	}

	/**
	 * Forget the members of `ownerID` that another module's `replace` holds off the api, at or under `atPath`: the
	 * owner removed them while they were hidden, so removing the replacing module must not bring them back.
	 * @param {string} ownerID - The module the hidden members belong to.
	 * @param {?string} [atPath=null] - Only the members at or under this path; every one when null.
	 * @returns {void}
	 * @private
	 */
	#dropShadowsOf(ownerID, atPath = null) {
		for (const ofEntry of mapEntries(this.state.replaceShadows)) {
			const overwriter = ofEntry[0];
			const kept = filterList(ofEntry[1], (shadow) => {
				if (shadow.ownerModuleID !== ownerID) return true;
				const shadowPath = `${shadow.container.____slothletInternal.apiPath}.${shadow.key}`;
				return atPath !== null && shadowPath !== atPath && !StringMethods.startsWith(shadowPath, `${atPath}.`);
			});
			if (kept.length > 0) MapMethods.set(this.state.replaceShadows, overwriter, kept);
			else MapMethods.delete(this.state.replaceShadows, overwriter);
		}
	}

	/**
	 * Take a member a scoped removal deleted out of what another module's `replace` holds off the api: the detached
	 * contributions at its parent path (which a removal of the replacing module restores from) and the hidden members
	 * recorded for re-attach.
	 * @param {string} target - The removed member's api path.
	 * @param {string} moduleID - The module it was removed from.
	 * @returns {void}
	 * @private
	 */
	#forgetHiddenMember(target, moduleID) {
		this.#dropShadowsOf(moduleID, target);
		const lastDot = StringMethods.lastIndexOf(target, ".");
		if (lastDot === -1) return;
		const parentPath = StringMethods.slice(target, 0, lastDot);
		const key = StringMethods.slice(target, lastDot + 1);
		const holders = [];
		for (let ofIndex = 0, ofList = this.slothlet.handlers.ownership.getPathHistory(parentPath); ofIndex < ofList.length; ofIndex++) {
			const holder = resolveWrapper(ofList[ofIndex].value);
			if (holder && !ArrayMethods.includes(holders, holder)) listPush(holders, holder);
		}
		// A hidden member's own subtree is held by its shadow record, not by an ownership value.
		for (const ofEntry of mapEntries(this.state.replaceShadows)) {
			for (let ofIndex = 0, ofList = ofEntry[1]; ofIndex < ofList.length; ofIndex++) {
				const shadow = ofList[ofIndex];
				const shadowPath = `${shadow.container.____slothletInternal.apiPath}.${shadow.key}`;
				if (parentPath !== shadowPath && !StringMethods.startsWith(parentPath, `${shadowPath}.`)) continue;
				let node = resolveWrapper(shadow.child);
				const rest = parentPath === shadowPath ? [] : splitText(StringMethods.slice(parentPath, shadowPath.length + 1), ".");
				for (let i = 0; node && i < rest.length; i++) node = resolveWrapper(Objects.getOwnPropertyDescriptor(node, rest[i])?.value);
				if (node && !ArrayMethods.includes(holders, node)) listPush(holders, node);
			}
		}
		for (let ofIndex = 0, ofList = holders; ofIndex < ofList.length; ofIndex++) {
			const holder = ofList[ofIndex];
			if (Objects.hasOwn(holder, key)) {
				frameworkWrite(holder, () => Reflect.deleteProperty(holder, key));
			}
			const impl = holder.____slothletInternal.impl;
			if (impl && typeof impl === "object" && resolveWrapper(impl) === null) Reflect.deleteProperty(impl, key);
		}
	}

	/**
	 * Put a primitive member's surviving value back after a removal, when the member at the path is a plain value
	 * rather than a node.
	 * @param {object} root - The api tree (`api` or `boundApi`).
	 * @param {string[]} parts - The member's path segments.
	 * @param {*} current - The value at the path now.
	 * @param {*} value - The surviving owner's value.
	 * @returns {void}
	 * @private
	 *
	 * @description
	 * A primitive member is a node until code sets it at runtime; the set leaves a plain value on the namespace,
	 * which the node restores cannot reach. The namespace takes the surviving value the way the set placed its own.
	 */
	#restorePrimitiveMember(root, parts, current, value) {
		if (parts.length === 0 || resolveWrapper(current)) return;
		if (value === undefined || typeof value === "function" || (value !== null && typeof value === "object")) return;
		if (Objects.is(current, value)) return;
		const container = resolveWrapper(this.#memberAtPath(root, copyList(parts, 0, -1)));
		const key = parts[parts.length - 1];
		if (!container || !Objects.hasOwn(container, key)) return;
		const descriptor = Objects.getOwnPropertyDescriptor(container, key);
		frameworkWrite(container, () =>
			Objects.defineProperty(container, key, {
				__proto__: null,
				value,
				writable: descriptor.writable === true,
				enumerable: descriptor.enumerable !== false,
				configurable: true
			})
		);
	}

	/**
	 * The member's key at a path's end: the member key whose segment the path's last segment is (#2186).
	 * @param {object} holder - The object the member lives on.
	 * @param {string} segment - The path's last segment.
	 * @returns {string|symbol|null} The key, or null when the holder holds no member of that name.
	 * @private
	 *
	 * @description
	 * A member key is recorded under the segment `segmentOf` gives it, so the segment is read back the
	 * same way: a member the holder holds by the segment's own name is the one the path names, and
	 * otherwise the segment names one of the holder's own keys — a symbol key, or a string key holding a
	 * dot — through the segment map. No key is ever guessed back from what its segment reads as (#2186).
	 */
	#memberKeyAt(holder, segment) {
		if (holder === null || holder === undefined || (typeof holder !== "object" && typeof holder !== "function")) return null;
		if (Objects.hasOwn(holder, segment)) return segment;
		const ownership = this.slothlet.handlers.ownership;
		const keys = Reflect.ownKeys(holder);
		for (let kIndex = 0; kIndex < keys.length; kIndex++) {
			const key = keys[kIndex];
			if (ownership !== undefined && ownership.segmentOf(key) === segment) return key;
		}
		return null;
	}

	/**
	 * The member a path's end names, resolved on the node and, when the node holds none, on its impl (#2186).
	 * @param {object} container - The raw wrapper the member's path runs through.
	 * @param {string} segment - The path's last segment.
	 * @returns {{holder: object, key: string|symbol}|null} Where the member lives, or null when nothing holds it.
	 * @private
	 */
	#memberHolderAt(container, segment) {
		const key = this.#memberKeyAt(container, segment);
		if (key !== null) return { holder: container, key };
		const impl = container?.____slothletInternal?.impl;
		if (impl === null || impl === undefined || util.types.isProxy(impl)) return null;
		const implKey = this.#memberKeyAt(impl, segment);
		return implKey === null ? null : { holder: impl, key: implKey };
	}

	/**
	 * Take a symbol-keyed accessor a removed module placed off the node, after its removal (#2186).
	 * @param {object} root - The api tree (`api` or `boundApi`).
	 * @param {string[]} parts - The member's path segments.
	 * @param {Map<string, PropertyDescriptor>} removedAccessors - The accessors the removed module's
	 *   registrations recorded, by api path.
	 * @returns {Promise<void>}
	 * @private
	 *
	 * @description
	 * A symbol-keyed member is registered under the segment `segmentOf` gives its key, which no read by a
	 * name reaches, and the delete above finds no member by that segment, so the member stays on the node.
	 * The member is taken off by the key the segment names, where it lives — on the raw wrapper or on the
	 * impl — and only when it is the accessor the removed module's registration recorded: a member the
	 * node holds by the segment's own name went with the delete above, and a member a surviving owner
	 * holds stays.
	 */
	async #deleteSymbolMember(root, parts, removedAccessors) {
		const apiPath = ArrayMethods.join(parts, ".");
		const segment = parts[parts.length - 1];
		const descriptor = MapMethods.get(removedAccessors, apiPath);
		if (parts.length < 2 || descriptor === undefined) return;
		const container = resolveWrapper(this.#memberAtPath(root, copyList(parts, 0, parts.length - 1)));
		if (!container) return;
		const where = this.#memberHolderAt(container, segment);
		if (where === null || typeof where.key !== "symbol") return;
		const live = Objects.getOwnPropertyDescriptor(where.holder, where.key);
		if (!live || "value" in live) return;
		// Only the accessor the removed module's own registration recorded goes: a member whose halves are
		// not the recorded ones is a surviving owner's, and stays.
		if (live.get !== descriptor.get || live.set !== descriptor.set) return;
		frameworkWrite(where.holder, () => Reflect.deleteProperty(where.holder, where.key));
	}

	/**
	 * Put a member that is an accessor back as the surviving owner's accessor, after a removal (#2132).
	 * @param {object} root - The api tree (`api` or `boundApi`).
	 * @param {string[]} parts - The member's path segments.
	 * @param {string} restoredTo - The module the path is restored to.
	 * @returns {boolean} Whether the member was restored as the surviving owner's accessor.
	 * @private
	 *
	 * @description
	 * An accessor member is no node the impl restore reaches, and the descriptor its ownership entry holds is
	 * no value to write: the member is put back by defining the descriptor the surviving owner's registration
	 * recorded, on the raw wrapper the member's path runs through — whatever member sits at the key now, the
	 * module's data or none, so an accessor the module took over comes back an accessor and never as data
	 * holding the base's getter (#2132, #2186). When the surviving owner's entry holds no accessor, the
	 * member is that owner's data, and the caller puts the data back instead.
	 */
	#restoreAccessorMember(root, parts, restoredTo) {
		if (parts.length === 0) return false;
		const stack = this.slothlet.handlers.ownership?.getPathHistory?.(ArrayMethods.join(parts, "."));
		const entry = stack === undefined ? undefined : ArrayMethods.find(stack, (candidate) => candidate.moduleID === restoredTo);
		// Only an entry that holds no value is an accessor's: a data member's entry may carry an accessor
		// descriptor beside its value, and its member comes back as its data (#2186).
		const descriptor = entry !== undefined && entry.value === undefined ? entry.accessor : undefined;
		if (!descriptor || (typeof descriptor.get !== "function" && typeof descriptor.set !== "function")) return false;
		const container = resolveWrapper(this.#memberAtPath(root, copyList(parts, 0, parts.length - 1)));
		if (!container) return false;
		const where = this.#memberHolderAt(container, parts[parts.length - 1]);
		if (where === null) return false;
		const live = Objects.getOwnPropertyDescriptor(where.holder, where.key);
		if (live && !("value" in live) && live.get === descriptor.get && live.set === descriptor.set) return true;
		frameworkWrite(where.holder, () => Objects.defineProperty(where.holder, where.key, descriptor));
		return true;
	}

	/**
	 * Replace an accessor a removed module placed at a member with the surviving owner's data value, after a
	 * removal (#2186).
	 * @param {object} root - The api tree (`api` or `boundApi`).
	 * @param {string[]} parts - The member's path segments.
	 * @param {*} value - The surviving owner's value.
	 * @returns {boolean} Whether an accessor at the member was replaced by the value.
	 * @private
	 *
	 * @description
	 * A data member the base holds comes back as data, whatever the removed module held at the key: an
	 * accessor it placed there is replaced by the value, defined where the accessor lives — on the raw
	 * wrapper, else on the impl whose member the node answers through — as defining the member on the plain
	 * object does. An assignment would be refused, as the same assignment onto the plain object's
	 * getter-only member is.
	 */
	#restoreDataMemberOverAccessor(root, parts, value) {
		if (parts.length === 0) return false;
		const container = resolveWrapper(this.#memberAtPath(root, copyList(parts, 0, parts.length - 1)));
		if (!container) return false;
		const where = this.#memberHolderAt(container, parts[parts.length - 1]);
		if (where === null) return false;
		const live = Objects.getOwnPropertyDescriptor(where.holder, where.key);
		if (live === undefined || "value" in live) return false;
		frameworkWrite(where.holder, () =>
			Objects.defineProperty(where.holder, where.key, { __proto__: null, value, writable: true, enumerable: true, configurable: true })
		);
		return true;
	}

	/**
	 * Restore a node's impl after a removal, keeping a merge-replace carry (#1732).
	 * @param {object} live - The live (raw) wrapper.
	 * @param {*} previousImpl - The impl the surviving owner resolves to.
	 * @param {string|null} restoredTo - The moduleID the restore is attributed to.
	 * @returns {void}
	 * @private
	 *
	 * @description
	 * A node a merge-replace carries the host's members on holds them in its layer (#1732). The restored
	 * function takes the slot with them — the layer's writes made through the node included — and the
	 * layer goes with the function it replaced. A plain set would drop the carry with the members, so the
	 * adoption runs instead. Any other node takes the plain set, as before.
	 */
	#restoreCarriedImpl(live, previousImpl, restoredTo) {
		const internal = live.____slothletInternal;
		if (carriedCallableImpl(internal.impl, previousImpl)) {
			live.___adoptCallableImpl(previousImpl, true, []);
			return;
		}
		// Pass the restored moduleID for correct ownership tracking
		live.___setImpl(previousImpl, restoredTo);
	}

	/**
	 * Give a namespace the function its remaining contributors resolve to, after a removal (#533).
	 * @param {object} live - The live (raw) namespace wrapper.
	 * @param {string} apiPath - Its api path.
	 * @returns {void}
	 * @private
	 *
	 * @description
	 * The function is resolved the way the adds resolved it: in ownership order, the first contributor
	 * that supplies a function takes the slot, and a later one replaces it only when it was placed under
	 * `merge-replace` / `replace`; a merge loser never does. With no function left, the namespace keeps
	 * the impl the restore gave it (a call then throws `API_PATH_NOT_CALLABLE`).
	 */
	#restoreNamespaceFunction(live, apiPath) {
		// Only a namespace: a rolled-back leaf already holds the value its current owner resolves to.
		if (!ArrayMethods.some(Objects.keys(live), (key) => !isFrameworkReservedKey(key))) return;
		const ownership = this.slothlet.handlers.ownership;
		let fn = null;
		for (let ofIndex = 0, ofList = ownership.getPathHistory(apiPath); ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			if (entry.isMergeLoss) continue;
			const raw = resolveWrapper(entry.value);
			const impl = raw ? raw.____slothletInternal.impl : entry.value;
			if (!unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(impl)) continue;
			if (fn === null || ownership.getPlacementMode(entry.moduleID, apiPath) !== null) fn = impl;
		}
		// The keys are the function's own: the carry a merge-replace laid (#1732) runs again over a node
		// the host wrote, so the restored function comes back with the members it held and the writes made
		// through the node. A node that is not the host's carries nothing (the carry checks the node).
		if (fn !== null) live.___adoptCallableImpl(fn, true, []);
	}

	/**
	 * Restore surviving contributions' content into a live wrapper, keeping the live wrapper itself (#531).
	 * @param {object} live - The live (raw) wrapper at `apiPath`.
	 * @param {object[]} sources - Surviving contributions at `apiPath` (raw wrappers), in ownership order.
	 * @param {string} apiPath - The path being restored.
	 * @param {{restored: Set<object>, removedPaths: Set<string>, removedModuleID: string}} context - Live wrappers
	 *   already restored during this removal, every path the removed module owned, and the removed module itself.
	 * @param {{impl: *, moduleID: (string|null)}} [target] - The impl and owner to restore at `apiPath`;
	 *   defaults to the last source's.
	 * @returns {Promise<void>}
	 * @private
	 *
	 * @description
	 * Rolling back only the impl (`___setImpl`) cannot restore a namespace: its children live on the
	 * wrapper, not in its impl — which is depleted once they are adopted, and still `null` while a lazy
	 * wrapper is unmaterialized. In lazy mode that left the live namespace empty and every leaf beneath it
	 * unreachable. So the live wrapper and the sources are materialized, the impl is restored, and each
	 * child is reconciled recursively: a key the live wrapper also has is restored INTO the live child, so
	 * a reference taken to it while the overwriting module was live keeps working and now runs the restored
	 * code; a key only the sources have is re-attached from them; a live key ownership records as the
	 * removed module's, with no surviving owner, is dropped, and any other live key is kept. A value set on
	 * the namespace by hand (a selective reload's custom property) is kept verbatim, whatever its key. Keys
	 * are laid out in the sources' order, then the kept live keys, then the hand-set values, so the namespace
	 * reads as it did before the overwrite.
	 */
	async #restoreInto(live, sources, apiPath, context, target = null) {
		SetMethods.add(context.restored, live);
		for (let ofIndex = 0, ofList = concatLists([live], sources); ofIndex < ofList.length; ofIndex++) {
			const wrapper = ofList[ofIndex];
			if (wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized) {
				await wrapper.___materialize();
			}
		}
		const childKeys = (wrapper) => filterList(Objects.keys(wrapper), (key) => !isFrameworkReservedKey(key));
		// Snapshot the live children first: ___setImpl re-adopts children from an impl that still carries
		// them (a lazily materialized namespace's), building NEW child wrappers that would replace the live
		// ones and drop any child another module merged in.
		const liveChildren = mapFrom(mapList(childKeys(live), (key) => [key, Objects.getOwnPropertyDescriptor(live, key)]));
		// Values set on the namespace by hand belong to neither module, so they are kept verbatim — detected
		// exactly as a selective reload detects the custom properties it carries across (an empty fresh api:
		// every plain or user-assigned value counts). Only the keys are read here and nothing is restored
		// from the carry, so the accessor stash (#2138) is not built.
		const customKeys = setFrom(Objects.keys(this._collectCustomProperties(live, {}, null, false)));
		const last = sources[sources.length - 1];
		const impl = target ? target.impl : last.____slothletInternal.impl;
		const moduleID = target ? target.moduleID : last.____slothletInternal.moduleID;
		// The node is the surviving module's again: the file and folder it was composed from too, which the folder
		// privacy rule and the self-call bypass compare (#815). Set before the impl, whose export path is read
		// against the file.
		live.____slothletInternal.filePath = last.____slothletInternal.filePath;
		live.____slothletInternal.sourceFolder = last.____slothletInternal.sourceFolder;
		if (impl !== undefined) this.#restoreCarriedImpl(live, impl, moduleID);

		const candidates = new Map();
		// What the last source holds at each key by descriptor, so an accessor is carried as one and never read.
		const candidateDescriptors = new Map();
		for (let ofIndex = 0, ofList = sources; ofIndex < ofList.length; ofIndex++) {
			const source = ofList[ofIndex];
			for (let ofIndex = 0, ofList = childKeys(source); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (!MapMethods.has(candidates, key)) MapMethods.set(candidates, key, []);
				listPush(MapMethods.get(candidates, key), heldMember(source, key));
				MapMethods.set(candidateDescriptors, key, Objects.getOwnPropertyDescriptor(source, key));
			}
		}
		const readOnly = (value) => ({ __proto__: null, value, writable: false, enumerable: true, configurable: true });
		const layout = [];
		for (const ofEntry of mapEntries(candidates)) {
			const key = ofEntry[0],
				values = ofEntry[1];
			if (SetMethods.has(customKeys, key)) continue;
			const liveChild = MapMethods.get(liveChildren, key)?.value;
			const liveChildRaw = resolveWrapper(liveChild);
			if (!liveChildRaw) {
				const lastDescriptor = MapMethods.get(candidateDescriptors, key);
				listPush(layout, [
					key,
					lastDescriptor !== undefined && !("value" in lastDescriptor) ? lastDescriptor : readOnly(values[values.length - 1])
				]);
				continue;
			}
			const childSources = [];
			for (let i = 0; i < values.length; i++) {
				const raw = resolveWrapper(values[i]);
				if (raw && raw !== liveChildRaw && !ArrayMethods.includes(childSources, raw)) listPush(childSources, raw);
			}
			if (childSources.length > 0 && !SetMethods.has(context.restored, liveChildRaw)) {
				await this.#restoreInto(liveChildRaw, childSources, `${apiPath}.${key}`, context);
			}
			listPush(layout, [key, readOnly(liveChild)]);
		}
		// Any other live child is kept unless ownership records it as the removed module's and no surviving
		// module owns it; hand-set values go last, in their own order, with their own descriptors.
		const ownership = this.slothlet.handlers.ownership;
		const custom = [];
		for (const ofEntry of mapEntries(liveChildren)) {
			const key = ofEntry[0],
				descriptor = ofEntry[1];
			if (SetMethods.has(customKeys, key)) {
				listPush(custom, [key, descriptor]);
				continue;
			}
			if (MapMethods.has(candidates, key)) continue;
			const childPath = `${apiPath}.${key}`;
			// A child the removed module owned that nothing owns any more goes with it — unless another mounted
			// module owns a descendant of it: a container is often owned solely by whichever module created it,
			// and deleting it would take that descendant with it, as the removal itself leaves such a container
			// standing (#1736 — a member one module created under a node another module mounted at the same point
			// keeps its node when that node's module is removed). The same predicate the removal's own
			// pathsToDelete/pathsToRollback split asks (#hasLiveForeignContent) — and a kept container has the
			// removed module's own members below it pruned the same way, one level down.
			if (SetMethods.has(context.removedPaths, childPath) && ownership.getCurrentOwner(childPath) === null) {
				if (!this.#hasLiveForeignContent(childPath, context.removedModuleID)) continue;
				await this.#pruneRemovedChildren(resolveWrapper(descriptor.value), childPath, context);
			}
			listPush(layout, [key, descriptor]);
		}
		frameworkWrite(live, () => {
			for (let ofIndex = 0, ofList = childKeys(live); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				delete live[key];
			}
			for (let i = 0, entries = concatLists(layout, custom); i < entries.length; i++)
				Objects.defineProperty(live, entries[i][0], entries[i][1]);
		});
	}

	/**
	 * Prune the removed module's own members below a container the rollback keeps for another module's descendant
	 * (see {@link ApiManager#restoreInto}'s kept-child branch): each child the removed module owned that nothing owns
	 * any more goes with it, one whose subtree another mounted module still holds stays and is pruned the same way one
	 * level down. The same predicate answers at every level ({@link ApiManager#hasLiveForeignContent}), so the keep and
	 * the prune are one decision (#1736).
	 * @param {object|null} live - The kept container's raw wrapper; null for nothing to prune.
	 * @param {string} apiPath - The container's api path.
	 * @param {{restored: Set<object>, removedPaths: Set<string>, removedModuleID: string}} context - The removal's
	 *   restore context.
	 * @returns {Promise<void>}
	 * @private
	 */
	async #pruneRemovedChildren(live, apiPath, context) {
		if (live === null || live === undefined || live.____slothletInternal === undefined) return;
		if (live.____slothletInternal.mode === "lazy" && !live.____slothletInternal.state.materialized) await live.___materialize();
		const ownership = this.slothlet.handlers.ownership;
		const drop = [];
		const keep = [];
		for (
			let ofIndex = 0, ofList = filterList(Objects.keys(live), (key) => !isFrameworkReservedKey(key));
			ofIndex < ofList.length;
			ofIndex++
		) {
			const key = ofList[ofIndex];
			const childPath = `${apiPath}.${key}`;
			if (SetMethods.has(context.removedPaths, childPath) && ownership.getCurrentOwner(childPath) === null) {
				if (!this.#hasLiveForeignContent(childPath, context.removedModuleID)) {
					listPush(drop, key);
					continue;
				}
				await this.#pruneRemovedChildren(resolveWrapper(live[key]), childPath, context);
			}
			listPush(keep, key);
		}
		if (drop.length === 0) return;
		frameworkWrite(live, () => {
			for (let ofIndex = 0, ofList = drop; ofIndex < ofList.length; ofIndex++) delete live[ofList[ofIndex]];
		});
	}

	/**
	 * Remove API modules at runtime.
	 * @param {string} pathOrModuleId - An apiPath (dotted), a moduleID, or the internal composite module id.
	 * @param {object} [options={}] - Options.
	 * @param {string} [options.scopedApiPath] - When set, `pathOrModuleId` is resolved strictly as a
	 *   moduleID and only that module's single node at `scopedApiPath` is removed (drives the public
	 *   two-argument `api.remove(apiPath, id)`); sibling modules and the module's other mounts stay.
	 * @param {boolean} [options.recordHistory=true] - Whether to record the removal in the add/operation history.
	 * @param {object|null} [options.writer] - The removing module's wrapper, or null for host code, when the caller read
	 *   it before an await; read from the runtime otherwise (#625).
	 * @returns {Promise<boolean>} True if something was removed, false if nothing matched.
	 * @throws {SlothletError} When inputs are invalid.
	 * @package
	 *
	 * @description
	 * Removes an API subtree by apiPath, or every path owned by a moduleID. The argument is resolved by
	 * splitting on the reserved composite separator ({@link MODULE_ID_SEPARATOR}): a plain id (which can
	 * never contain the separator) passes through whole, while a composite module id strips to
	 * its base. It matches a registered module verbatim or by its auto-generated `<base>_<hash>` form, and
	 * otherwise falls back to treating the argument as an apiPath.
	 *
	 * @example
	 * await manager.removeApiComponent("plugins.tools"); // Remove by API path
	 *
	 * @example
	 * await manager.removeApiComponent("plugins-core"); // Remove all paths owned by a module ID
	 *
	 * @example
	 * await manager.removeApiComponent("plugins-core", { scopedApiPath: "plugins.tools" }); // just that node
	 */
	async removeApiComponent(pathOrModuleId, options = {}) {
		try {
			// The framework's own operation: in a run, it reads and changes the run's tree through the api root.
			return await unifiedWrapperOwn.asFrameworkOp(this.slothlet, () => this.#removeApiComponentNow(pathOrModuleId, options));
		} finally {
			// The tree changed in place, or a copy still reading it got one: the host's fronts cache what they stand for
			// by the tree and the structure version (see `pathPlace` in handlers/unified-wrapper/run).
			this.slothlet?._bumpFrontEpoch();
		}
	}

	/**
	 * The body of {@link ApiManager#removeApiComponent}.
	 * @private
	 */
	async #removeApiComponentNow(pathOrModuleId, options = {}) {
		const recordHistory = options.recordHistory !== false;
		if (typeof pathOrModuleId !== "string" || !pathOrModuleId) {
			// A path or a module id — the caller meant an address into the api either way (#1358).
			throw new this.SlothletError(
				"INVALID_ARGUMENT",
				{ argument: "pathOrModuleId", expected: "non-empty string", received: typeof pathOrModuleId },
				{ hint: "HINT_INVALID_ARGUMENT_PATH" }
			);
		}

		// Refused before the lookup: a shut-down instance has no ownership records left, so the lookup would answer "not
		// found" instead of naming the shutdown (#1064).
		if (!this.slothlet || !this.slothlet.isLoaded) {
			throw new this.SlothletError(this.slothlet?.____ended === true ? "INSTANCE_SHUT_DOWN" : "INSTANCE_NOT_LOADED", {
				operation: ["slothlet", "api", "remove"]
			});
		}

		// Two-argument form remove(moduleID, apiPath): scope removal to a single node the module owns,
		// rather than the whole module (by id) or whole subtree (by path). When set, pathOrModuleId is
		// resolved strictly as a moduleID and only its node at `scopedApiPath` is removed.
		const scopedApiPath = typeof options.scopedApiPath === "string" ? options.scopedApiPath : null;

		// Detect if this is a moduleID or apiPath
		// Try moduleID first (more specific), then fall back to API path
		let apiPath = null;
		let moduleID;
		// Loaded modules a scoped removal left owning nothing on the api: they stay loaded until removed by their own
		// moduleID, whatever else a removal takes off the api (a reload brings their members back).
		let ownerless = [];
		// Whether the module was matched from the argument by its auto-generated id's prefix — the argument names a
		// path, and the module mounted there carries it in its id (`<path>_<hash>`).
		let matchedFromPath = false;

		if (this.slothlet.handlers.ownership) {
			const ownedModules = mapKeysToArray(this.slothlet.handlers.ownership.moduleToPath);
			// A loaded module whose every path a scoped removal pruned owns nothing on the api, yet is still loaded (a
			// reload brings its members back), so it is still removable by its moduleID. Only by its exact id: an auto id
			// is "<path>_<hash>", so a prefix match would take such a module for remove(path) and remove it instead of
			// whatever is now at the path.
			const cacheManager = this.slothlet.handlers.apiCacheManager;
			ownerless = filterList(cacheManager.getAllModuleIDs(), (id) => !ArrayMethods.includes(ownedModules, id));
			const registeredModules = ownedModules;
			let matchingModule = null;

			// Recover the base moduleID from the argument. The argument is either a plain moduleID (a user
			// id — which can never contain the reserved separator, refused at add()) or the internal
			// composite `moduleID<sep>apiPath` (the internal per-leaf id). Splitting on the
			// reserved separator is therefore unambiguous: it yields the base for a composite and the whole
			// id otherwise. A ':' — or any other character — in a user id is preserved intact (#303).
			const candidateModuleID = splitText(pathOrModuleId, MODULE_ID_SEPARATOR)[0];

			// The exact moduleID always wins. Without one, match its auto-generated "<base>_<hash>" form — this allows
			// api.remove("removableInternal") to remove "removableInternal_abc123" — walking from the end to prefer the
			// most recently registered module when several match, as stale entries from prior add/remove cycles may
			// linger due to async lazy materialization. A module whose id merely starts with "<base>_" is never taken
			// for a module that has the exact id (#625).
			if (ArrayMethods.includes(registeredModules, candidateModuleID) || ArrayMethods.includes(ownerless, candidateModuleID)) {
				matchingModule = candidateModuleID;
			} else {
				for (let i = registeredModules.length - 1; i >= 0; i--) {
					const candidate = registeredModules[i];
					if (StringMethods.startsWith(candidate, `${candidateModuleID}_`)) {
						matchingModule = candidate;
						matchedFromPath = true;
						break;
					}
				}
			}

			if (matchingModule) {
				// Found a moduleID match
				moduleID = matchingModule;
			} else if (scopedApiPath !== null) {
				// remove(moduleID, apiPath): the first argument must be a known moduleID — there is nothing
				// to scope a removal to otherwise.
				return false;
			} else {
				// No moduleID match, check if it's a valid API path
				let owner = this.slothlet.handlers.ownership.getCurrentOwner(pathOrModuleId);
				if (!owner) {
					// A lazy namespace on the way that nothing has read yet has not registered its members: load it, as reading
					// the path would, and look again (#1101).
					// A string that is no api path is left to the alias lookup below, which answers it as not found.
					let along = null;
					try {
						along = this.normalizeApiPath(pathOrModuleId).parts;
					} catch {
						// Not an api path: `along` stays null.
					}
					if (along !== null) {
						await this.#materializeAlong(along);
						owner = this.slothlet.handlers.ownership.getCurrentOwner(pathOrModuleId);
					}
				}
				if (owner) {
					// It's a registered API path
					apiPath = pathOrModuleId;
					moduleID = owner.moduleID;
				} else {
					// A loaded module mounted exactly here whose members a scoped removal pruned owns nothing on the api,
					// yet its mount is still this path: removing the path removes that module, as it did while the path
					// was live. Only while nothing is live at the path, and only by its exact endpoint.
					const mounted = this.#ownerlessMountAt(pathOrModuleId, ownerless);
					if (mounted === null) {
						// Neither moduleID nor a registered path. A path holding an alias — another node stored there — is
						// removed as the member holding it, never as the node it stands for (#625); anything else is not found.
						return this.#removeAlias(pathOrModuleId, options);
					}
					moduleID = mounted;
				}
			}
		} else {
			// No ownership tracking - use old heuristic (dots = apiPath). Recover the base by splitting on
			// the reserved separator: it strips an internal composite while preserving a plain id (which
			// cannot contain the separator), so a ':' in a user id is never truncated (#303).
			const isModuleId = !StringMethods.includes(pathOrModuleId, ".");
			apiPath = isModuleId ? null : pathOrModuleId;
			moduleID = isModuleId ? splitText(pathOrModuleId, MODULE_ID_SEPARATOR)[0] : null;
		}
		// Module code removing writes at every path the removal reaches, all checked before anything changes (#625). A
		// replay, or the framework undoing its own failed add, records no history and is not the module's.
		if (recordHistory) {
			const writer = "writer" in options ? options.writer : selfModuleReader(this.slothlet);
			if (writer !== null) this.#assertModuleRemoval(writer, moduleID, apiPath, scopedApiPath);
		}
		// A module removed whole takes the record of what it made with it (#597).
		if (scopedApiPath === null && apiPath === null && moduleID) releaseModuleMakers(this.slothlet, moduleID);

		// Two-argument scoping: the moduleID resolved above must actually own the requested path, else there
		// is nothing to remove. When it does, remove only THIS module's ownership across the path's subtree.
		if (scopedApiPath !== null) {
			const ownership = this.slothlet.handlers.ownership;
			const { apiPath: normalizedScoped, parts: scopedParts } = this.normalizeApiPath(scopedApiPath);
			let ownedPaths = ownership?.moduleToPath ? MapMethods.get(ownership.moduleToPath, moduleID) : undefined;
			if (ownedPaths && !SetMethods.has(ownedPaths, normalizedScoped)) {
				// A lazy namespace on the way that nothing has read yet has not registered its members: load it, as
				// reading the path would, and look again.
				await this.#materializeAlong(scopedParts);
				ownedPaths = MapMethods.get(ownership.moduleToPath, moduleID);
			}
			if (!ownedPaths || !SetMethods.has(ownedPaths, normalizedScoped)) {
				return false;
			}
			// Scoped two-argument removal is recursive but pinned to THIS module: walk every path this
			// module owns at or under scopedApiPath and, for each, remove it (when this module was its sole
			// owner) or revert it to the module that owned it before (when the node is shared). A node still
			// owned by another module is left in place. A container node is deleted only once nothing remains
			// under it — so it survives as long as it still holds another module's descendants. It never
			// blanket-deletes the subtree; that is what remove(apiPath) (path as the first argument) is for.
			const scopedModuleIDKey = String(moduleID);
			const scopedPrefix = `${normalizedScoped}.`;
			// Deepest-first so a container is reached only after its own leaves are gone.
			const targets = ArrayMethods.sort(
				filterList(setToArray(ownedPaths), (p) => p === normalizedScoped || StringMethods.startsWith(p, scopedPrefix)),
				(a, b) => b.length - a.length
			);
			// Where the module's own replace stands, read before its records go.
			const replacedTargets = this.#replacedBy(scopedModuleIDKey, targets);
			// When this scoped removal empties the module (it owns nothing outside scopedApiPath), block it
			// from further registration BEFORE the walk. Tearing down a lazy node materializes it to delete it,
			// and that materialization can register previously-unregistered descendants (a lazy submodule's
			// leaves — e.g. shop.a.interop's) AFTER `targets` was computed; on a reload replay those late
			// registrations leak back and resurrect the removed subtree. Marking the module unregistered up
			// front makes ownership.register() reject them, so the removal is complete and stays gone across a
			// reload. Only for a full removal — a partial one keeps sibling paths outside scopedApiPath that
			// must still be able to materialize, so it is not blocked.
			const isFullRemoval = ArrayMethods.every(
				setToArray(ownedPaths),
				(p) => p === normalizedScoped || StringMethods.startsWith(p, scopedPrefix)
			);
			if (isFullRemoval) {
				ownership?.markUnregistered?.(scopedModuleIDKey);
				// The module is going away entirely: its principals (#459), rules (#625), and event listeners (#497) with it.
				this.#forgetRemovedModule(scopedModuleIDKey, recordHistory);
			}
			const restoreContext = { restored: new Set(), removedPaths: setFrom(targets), removedModuleID: scopedModuleIDKey };
			const unchangedAt = setFrom(filterList(targets, (path) => this.#standsWithout(path, scopedModuleIDKey)));
			// The paths this module took outright when its adds ran — its own record of them (#1733): a mount that
			// stood where nothing was leaves the spot gone when this module's share of it goes, so nothing is
			// restored into it, whoever the records still list under the path (#1711).
			const emptySpots = setFrom([]);
			for (let ofIndex = 0, ofList = this.state.operationHistory; ofIndex < ofList.length; ofIndex++) {
				const operation = ofList[ofIndex];
				if (operation.type !== "add" || operation.moduleID !== scopedModuleIDKey || operation.emptyAt == null) continue;
				for (let at = 0; at < operation.emptyAt.length; at++) SetMethods.add(emptySpots, ArrayMethods.join(operation.emptyAt[at], "."));
			}
			// The spots this scoped removal takes outright (the ones `stoodEmpty` names below), whose shadows of
			// this module's replace must not come back when the module's share there is gone (#1711).
			const spotsTaken = setFrom([]);
			for (let ofIndex = 0, ofList = targets; ofIndex < ofList.length; ofIndex++) {
				const target = ofList[ofIndex];
				const targetParts = this.normalizeApiPath(target).parts;
				// Whether the live node at the path is this module's own: a cross-module replace swapped its wrapper in
				// and detached the earlier owner's, with that owner's members still on it.
				const liveNodes = mapList([this.slothlet.api, this.slothlet.boundApi], (tree) =>
					resolveWrapper(this.#memberAtPath(tree, targetParts))
				);
				const ownLive = ArrayMethods.some(
					ownership.getPathHistory(target),
					(entry) =>
						entry.moduleID === scopedModuleIDKey &&
						// A creation's record holds no node of its own: the live one is it when no other contributor's is.
						(entry.source === CREATED_SOURCE && !entry.shadowedBy
							? liveNodes[0] !== null && !ArrayMethods.includes(this.#survivingNodes(target, scopedModuleIDKey), liveNodes[0])
							: resolveWrapper(entry.value) !== null && resolveWrapper(entry.value) === liveNodes[0])
				);
				const unchanged = SetMethods.has(unchangedAt, target);
				const scopedResult = ownership.removePath(target, scopedModuleIDKey);
				// A merge-loser's raw routine contribution at this exact path is never pruned by
				// impl:removed on a "restore" outcome (the live tree already showed the current
				// owner's value, unchanged) — prune it explicitly, matching the whole-module
				// removal path above (#372). Reuses onImplRemoved()'s own (apiPath, moduleID)
				// filter; harmless no-op when impl:removed already pruned it via a real "delete".
				this.slothlet.handlers.routineManager?.onImplRemoved?.({ apiPath: target, moduleID: scopedModuleIDKey });
				// An add that mounted where nothing stood leaves the spot gone when its share of it goes (#1711):
				// the member it replaced was already off the api, so nothing is restored into the node — it is
				// taken off as a delete takes it, and the entries the delete left strictly below go with it. The
				// spot's own record of the paths it took outright is what says the mount stood empty (#1733).
				const stoodEmpty = scopedResult.action === "restore" && SetMethods.has(emptySpots, target);
				if (scopedResult.action === "restore" && !stoodEmpty && unchanged) {
					// Nothing of this module's is on the node: it stays as it is.
					ownership.unshadowSubtree(target, scopedModuleIDKey);
				} else if (scopedResult.action === "restore" && !stoodEmpty) {
					// What this module's replace took off the api under the node comes back with the revert.
					ownership.unshadowSubtree(target, scopedModuleIDKey);
					// The owner the path fell back to, with the impl its own entry recorded (#2186).
					const revertEntryTop = ownership.getCurrentOwner?.(target) ?? null;
					// Shared node: revert the tree value to the owner it fell back to — the owner's own impl,
					// recorded beside its entry, since the node answers what the removed module left until the
					// restore (#2186).
					const revertValue =
						revertEntryTop !== null && revertEntryTop.impl !== undefined ? revertEntryTop.impl : ownership.getCurrentValue?.(target);
					const revertOwner = revertEntryTop?.moduleID;
					const sources = ownLive ? this.#survivingContributions(target, liveNodes[0]) : [];
					if (sources.length > 0) {
						// This module's node was the live one, so the earlier owner's node is detached with its members on it.
						// Restore those into the live node, exactly as removing the whole module does: setting the earlier
						// owner's impl alone leaves out every member it had that this module does not provide.
						const rolledBackNodes = this.#collectRolledBackNodes([{ apiPath: target }]);
						for (let i = 0; i < liveNodes.length; i++) {
							const live = liveNodes[i];
							if (!live || SetMethods.has(restoreContext.restored, live)) continue;
							await this.#restoreInto(live, this.#survivingContributions(target, live), target, restoreContext, {
								impl: revertValue,
								moduleID: revertOwner
							});
						}
						for (let i = 0; i < rolledBackNodes.length; i++) this.#restoreNamespaceFunction(rolledBackNodes[i][1], target);
					} else {
						/* v8 ignore else */
						const revertAccessor = revertEntryTop !== null && revertEntryTop.value === undefined ? (revertEntryTop.accessor ?? null) : null;
						if (revertAccessor !== null && revertOwner) {
							// A member that is an accessor is restored as the surviving owner's accessor (#2132): its
							// entry holds the descriptor and no value, so the member is put back by the descriptor,
							// never as data holding the getter (#2186). Both trees are restored, as the
							// whole-module path restores both.
							this.#restoreAccessorMember(this.slothlet.api, targetParts, revertOwner);
							this.#restoreAccessorMember(this.slothlet.boundApi, targetParts, revertOwner);
						} else if (revertValue !== undefined && revertOwner) {
							// A data member an accessor of the removed module sits over comes back as data: the
							// accessor is replaced by the value first, as defining the member on the plain object
							// does — an assignment onto the accessor would be refused as the object's is (#2186).
							this.#restoreDataMemberOverAccessor(this.slothlet.api, targetParts, revertValue);
							this.#restoreDataMemberOverAccessor(this.slothlet.boundApi, targetParts, revertValue);
							// A node the owner placed comes back by its impl, as the whole-module restore sets it: an
							// assignment would walk the value's members onto the node, and a member that is an
							// accessor — the owner's own, restored above — takes no assignment (#2186).
							// A node a merge-replace carries the host's members on (#1732) goes back to the value the
							// slot held before the add: the host's object, set as the impl directly. The merge a
							// value write runs would copy the object's members through the node's own traps —
							// reading an accessor and writing the value read back onto the node, which runs the
							// host's setter (and refuses on a getter-only one) where the object's own set runs
							// none. Any other node comes back by its impl, as the whole-module restore sets it: an
							// assignment would walk the value's members onto the node, and a member that is an
							// accessor — the owner's own, restored above — takes no assignment (#2186).
							const hostValue = isPlainHostObject(revertValue) ? revertValue : undefined;
							const carried = (live) =>
								live !== null &&
								live.____slothletInternal.userAssigned === true &&
								hostValue !== undefined &&
								live.____slothletInternal.impl !== hostValue;
							const liveNode = resolveWrapper(this.#memberAtPath(this.slothlet.api, targetParts));
							const liveBoundNode = resolveWrapper(this.#memberAtPath(this.slothlet.boundApi, targetParts));
							if (liveNode !== null || liveBoundNode !== null) {
								if (liveNode !== null && !SetMethods.has(restoreContext.restored, liveNode)) {
									if (carried(liveNode)) liveNode.___setImpl(hostValue, revertOwner, true);
									else if (carriedCallableImpl(liveNode.____slothletInternal.impl, revertValue)) {
										// A carried node goes back to the earlier function the way a remove by id does
										// (see #restoreCarriedImpl): the carry keeps the host's members and the writes
										// made through the node, and the earlier function takes the slot. A value write
										// would run the merge through the node's own traps and drop the function (#1796).
										this.#restoreCarriedImpl(liveNode, revertValue, revertOwner);
									} else liveNode.___setImpl(revertValue, revertOwner);
								}
								if (liveBoundNode !== null && !SetMethods.has(restoreContext.restored, liveBoundNode)) {
									if (carried(liveBoundNode)) liveBoundNode.___setImpl(hostValue, revertOwner, true);
									else if (carriedCallableImpl(liveBoundNode.____slothletInternal.impl, revertValue)) {
										// The bound tree's mirror of the api tree's restore above (#1796).
										this.#restoreCarriedImpl(liveBoundNode, revertValue, revertOwner);
									} else liveBoundNode.___setImpl(revertValue, revertOwner);
								}
							} else {
								const revertOptions = { mutateExisting: true, allowOverwrite: true, collisionMode: "replace", moduleID: revertOwner };
								await this.setValueAtPath(this.slothlet.api, targetParts, revertValue, revertOptions);
								await this.setValueAtPath(this.slothlet.boundApi, targetParts, revertValue, revertOptions);
							}
						} else {
							// Unreachable defensive mirror of the single-node restore path: removePath only returns
							// "restore" when an owner remains on the node's stack, and every ownership entry
							// carries a concrete value or an accessor descriptor (a leaf's callable, a container's
							// object, the member's accessor), so one of the branches above always restores — this
							// else never runs. Kept so the scoped path degrades the same way the single-node path
							// would if that invariant were ever broken.
							await this.restoreApiPath(target, scopedResult.restoreModuleId);
						}
					}
				} else {
					// action "delete" — this module was the node's last owner (an owned target never resolves
					// to "none") — or a spot the add took outright, which the restore arm above leaves (see
					// `stoodEmpty`). Remove the node from the tree ONLY when nothing is registered under it. A
					// container is often owned solely by whichever module created it, so another module's
					// descendant can still live under a node this module was the last owner of — deleting it
					// would take that foreign node with it. Leave such a container standing (now unowned) for
					// its remaining descendants; a childless leaf/container is deleted.
					const stillHasChild = ArrayMethods.some(mapValuesToArray(ownership.moduleToPath), (set) => {
						for (const owned of setValues(set)) if (StringMethods.startsWith(owned, `${target}.`)) return true;
						return false;
					});
					if (!unchanged && !stillHasChild) {
						await this.deletePath(this.slothlet.api, targetParts);
						await this.deletePath(this.slothlet.boundApi, targetParts);
					} else if (!unchanged) await this.#dropKeptFunction(target);
					if (stoodEmpty) {
						ownership.removeSubtree(target);
						SetMethods.add(spotsTaken, target);
					}
					// A member another module's replace held off the api is removed there too, or removing that module
					// would bring it back — the record of the removal has to be kept whether the api changed here or
					// the replace is still hiding the member. The one shape that keeps the forgetting off is a
					// container held for another module's descendants below it (see `stillHasChild`, #2409): the
					// container stays on its parent, and the node #dropKeptFunction re-creates after its callable came
					// off holds what is still someone's, so taking the parent's member would take those with it.
					if (!stillHasChild) this.#forgetHiddenMember(target, scopedModuleIDKey);
				}
			}
			// What this module's replace took off the api under the path comes back now that its share there is gone
			// (all of it when the module is gone) — except at the spots it mounted where a delete had taken the
			// member off: that content is what the delete took, and the spot stays gone (#1711).
			this.#dropSpotShadows(scopedModuleIDKey, spotsTaken);
			this.#reattachShadows(scopedModuleIDKey, isFullRemoval ? null : normalizedScoped);
			this.#forgetGoneCreations(replacedTargets);
			// A mount of this module at or below the path goes with its share; the last one takes the module (#625).
			if (!isFullRemoval) await this.#dropCreatedOf(this.#releaseMountsUnder(normalizedScoped, recordHistory, scopedModuleIDKey));
			// The apiPath branch (unlike the moduleID branch) does not call ownership.unregister(), so sweep
			// any cache entry the removed nodes orphaned. A module that keeps paths outside the scoped one stays
			// loaded even when the removal pruned its endpoint: a reload or a later add there brings the endpoint back.
			this.#sweepOrphanedCaches(isFullRemoval ? ownerless : concatLists(ownerless, [scopedModuleIDKey]));
			// Record a SCOPED remove for reload replay — carrying both the moduleID and the apiPath so the
			// replay re-runs it as the two-argument form, not a whole-path removal. This is safe because a
			// module's id survives a reload: the "add" op records `options.moduleID` and it is reused on
			// re-add (user-supplied ids AND auto-generated `<path>_<hash>` ids alike), so the same id exists
			// when this op replays. `scopedModuleID` is what distinguishes it from a plain apiPath remove.
			if (recordHistory) {
				listPush(this.state.operationHistory, { type: "remove", apiPath: normalizedScoped, scopedModuleID: scopedModuleIDKey });
			}
			return true;
		}

		if (apiPath && moduleID) {
			const normalizedPath = this.normalizeApiPath(apiPath).apiPath;
			const moduleIDKey = String(moduleID);
			// An apiPath with a moduleID is resolved only through the ownership handler, and getPathHistory always returns
			// an array, so the empty-array fallback is unreachable.
			const history = /* v8 ignore next */ this.slothlet.handlers.ownership?.getPathHistory?.(normalizedPath) || [];
			// A path another module also holds is reverted to it: the current owner's nodes at and under the path are
			// detached as remove(moduleID, apiPath) detaches them, so its own members go and the shared ones show the
			// earlier owner's values again. Reverting the path's own value alone left the removed layer's members live.
			// The removal's write check ran above; the scoped form records the history entry.
			if (ArrayMethods.some(history, (entry) => entry.moduleID !== moduleIDKey)) {
				return this.removeApiComponent(moduleIDKey, { ...options, scopedApiPath: normalizedPath, writer: null });
			}
			// moduleID is the path's only owner (a shared path took the scoped form above), so this drops the path's entry.
			this.slothlet.handlers.ownership.removePath(normalizedPath, moduleIDKey);
			// Harmless no-op when impl:removed prunes it on the delete below; kept as the scoped loop above keeps it (#372).
			this.slothlet.handlers.routineManager?.onImplRemoved?.({ apiPath: normalizedPath, moduleID: moduleIDKey });
			const pathParts = this.normalizeApiPath(apiPath).parts;
			// deletePath() below removes the WHOLE live subtree rooted at normalizedPath, but
			// impl:removed (and therefore the onImplRemoved() call above) only ever fires for the
			// exact property deleted — never for descendants carried away with it. Prune those too,
			// or a nested routine capture (e.g. "auth.initialize" under a removed "auth") outlives
			// its own subtree (#372/#373 review, suppressed finding).
			this.slothlet.handlers.routineManager?.pruneSubtree?.(normalizedPath, moduleIDKey);
			// A lazy namespace on the way that a reload re-armed holds no members until it loads again: load it, as
			// reading the path would, so the removal finds the member it takes (#1101) — the same load the owner
			// lookup above and the scoped removal run when their walk would otherwise find nothing.
			await this.#materializeAlong(pathParts);
			await this.deletePath(this.slothlet.api, pathParts);
			await this.deletePath(this.slothlet.boundApi, pathParts);
			// The subtree left the api whoever owned its nodes, so nothing below the path stays recorded: a later add
			// there is then its only owner, and removing it removes its members instead of reverting them (#799).
			this.slothlet.handlers.ownership.removeSubtree(normalizedPath);
			// Clean up user metadata (use root segment only)
			// Without a metadata handler there is no user metadata to clean up.
			if (this.slothlet.handlers.metadata) {
				const rootSegment = splitText(normalizedPath, ".")[0];
				this.slothlet.handlers.metadata.removeUserMetadataByApiPath(rootSegment);
			}
			// Clean up VersionManager registration if this was a versioned module
			// Without a version handler there is no version registration to clean up.
			if (this.slothlet.handlers.versionManager) {
				const versionKey = this.slothlet.handlers.versionManager.getVersionKeyForModule(moduleIDKey);
				if (versionKey) {
					this.slothlet.handlers.versionManager.unregisterVersion(versionKey.logicalPath, versionKey.versionTag);
				}
				// If the path being removed is a logical dispatcher (e.g. api.remove("auth")), clean up
				// the #dispatchers entry. getVersionKeyForModule won't find it (the dispatcher's
				// synthetic moduleID is not in #moduleToVersionKey), so we check explicitly.
				if (this.slothlet.handlers.versionManager.hasDispatcher(normalizedPath)) {
					this.slothlet.handlers.versionManager.teardownDispatcher(normalizedPath);
				}
			}
			// Every mount at or below the removed path is gone with it (#625); a module whose last mount it was goes too.
			await this.#dropCreatedOf(this.#releaseMountsUnder(normalizedPath, recordHistory));
			// Invalidate the apiCacheManager entry for the removed module.
			// The apiPath branch (unlike the moduleID branch) does not call
			// ownership.unregister(), so the cache entry would otherwise be
			// orphaned.
			this.#sweepOrphanedCaches(filterList(ownerless, (id) => id !== String(moduleID)));
			// Track in operation history for reload replay
			listPush(this.state.operationHistory, {
				type: "remove",
				apiPath: normalizedPath
			});
			return true;
		}

		if (moduleID) {
			const moduleIDKey = String(moduleID);
			// Capture the module's mount endpoint (the apiPath it was added at — its
			// ownership root) BEFORE unregister() clears it. This is the authoritative
			// mount root for the cleanup + history below. For a top-level add it is
			// "auth"; for a deep add the full "data.items.0.extension" — NOT
			// pathsToDelete[0].split(".")[0], which for a deep mount yields the unrelated
			// top-level ancestor ("data") and would nuke that whole sibling subtree (the
			// reported data-loss). Base/core modules have no recorded endpoint; their
			// mount root is derived from the longest common prefix of the owned paths below.
			const mountEndpoint = this.slothlet.handlers.ownership?.getModuleEndpoint?.(moduleIDKey);
			// A ROOT mount — the base module ("." endpoint, owns the whole tree), an explicit api.add("")
			// ("" endpoint), or an unrecorded endpoint — may share its container with siblings that OTHER
			// modules added beneath it, so its mount root is derived from the owned paths and foreign-owned
			// descendants are preserved on removal (below). A normal recorded endpoint ("auth", "data.items")
			// owns its whole subtree and is removed wholesale. (Mapping "." to "" also keeps it out of
			// normalizeApiPath, which rejects "." on empty segments.)
			const isRootMount = !mountEndpoint || mountEndpoint === ".";
			// A loaded module a scoped removal left owning nothing (its endpoint was pruned) is still removed whole.
			const ownerlessLoaded =
				!MapMethods.has(this.slothlet.handlers.ownership.moduleToPath, moduleIDKey) &&
				this.slothlet.handlers.apiCacheManager.has(moduleIDKey);
			// The paths this module mounted where nothing stood — a delete had taken the member off, or nothing was
			// there — its own record of the paths it took outright says (#1733): the spot stays gone when the module
			// goes, its nodes there come off the tree and nothing is restored into them, whoever the records still
			// list under the path.
			const spotsGone = setFrom([]);
			for (let ofIndex = 0, ofList = this.state.operationHistory; ofIndex < ofList.length; ofIndex++) {
				const operation = ofList[ofIndex];
				if (operation.type !== "add" || operation.moduleID !== moduleIDKey || operation.emptyAt == null) continue;
				for (let at = 0; at < operation.emptyAt.length; at++) SetMethods.add(spotsGone, ArrayMethods.join(operation.emptyAt[at], "."));
			}
			// The spots of this module's mounts this removal takes outright — the ones spotsGone names that no
			// other module's live content keeps standing: their nodes come off the way a delete leaves them
			// (below), and their descendants go with them (#1711).
			const spotsTaken = setFrom([]);
			for (const spot of setValues(spotsGone)) {
				if (!this.#hasLiveForeignContent(spot, moduleIDKey, true)) SetMethods.add(spotsTaken, spot);
			}
			let mountRoot = isRootMount ? "" : mountEndpoint;
			// Every mount of the module: a host may mount one moduleID at several paths, and a removal by moduleID takes
			// them all (#625).
			const moduleMounts = filterList(
				this.slothlet.handlers.ownership.getModuleMounts(moduleIDKey),
				(mount) => mount !== "." && mount !== ""
			);
			// getModuleMounts above already needs the ownership handler, and unregister() always returns a result object, so
			// the fallback is unreachable.
			// The removed module's accessor descriptors, taken before unregister() drops its entries: a
			// symbol-keyed member's take-back decides by the descriptor its registration recorded (#2186).
			const removedAccessors = new Map();
			for (const ownedPath of setValues(
				MapMethods.get(this.slothlet.handlers.ownership?.moduleToPath ?? new Map(), moduleIDKey) ?? new Set()
			)) {
				const stack = this.slothlet.handlers.ownership?.getPathHistory?.(ownedPath);
				const entry = stack === undefined ? undefined : ArrayMethods.find(stack, (candidate) => candidate.moduleID === moduleIDKey);
				if (entry !== undefined && entry.value === undefined && entry.accessor != null)
					MapMethods.set(removedAccessors, ownedPath, entry.accessor);
			}
			// Where the module's own replace stands, read before its records go.
			const heldPaths = this.slothlet.handlers.ownership.getModulePaths(moduleIDKey);
			const replacedAt = this.#replacedBy(moduleIDKey, heldPaths);
			const unchangedAt = setFrom(filterList(heldPaths, (path) => this.#standsWithout(path, moduleIDKey)));
			const result = /* v8 ignore next */ this.slothlet.handlers.ownership?.unregister?.(moduleIDKey) || { removed: [], rolledBack: [] };
			// A merge-loser's raw routine contribution is never pruned by impl:removed (it was never
			// the live property at its path), so it must be pruned explicitly here alongside the
			// ownership removal that just discarded every path this module owned (#372).
			// Captured wrappers still live in the tree are left to the restore/delete passes below and
			// invalidated after them, once it is known which of them those passes detached (#555).
			const capturedLive = this.slothlet.handlers.routineManager.pruneModule(moduleIDKey);

			// Clean up VersionManager registration if this was a versioned module.
			// The apiPath+moduleID branch above handles this for path-based removals;
			// this branch handles moduleID-only removals (e.g. from api.slothlet.versioning.remove).
			// Without a version handler there is no version registration to clean up.
			if (this.slothlet.handlers.versionManager) {
				const versionKey = this.slothlet.handlers.versionManager.getVersionKeyForModule(moduleIDKey);
				if (versionKey) {
					this.slothlet.handlers.versionManager.unregisterVersion(versionKey.logicalPath, versionKey.versionTag);
				}
			}

			// Collect all paths that were owned by this module
			const allPaths = concatLists(
				result.removed,
				mapList(result.rolledBack, (r) => r.apiPath)
			);

			// Deduplicate paths (ownership may track duplicates due to nested structures)
			const uniquePaths = setToArray(setFrom(allPaths));
			// The rolled-back paths where the removed module's value was the live one.
			const takenOverPaths = setFrom(
				mapList(
					filterList(result.rolledBack, (r) => r.wasCurrent),
					(r) => r.apiPath
				)
			);

			// Filter paths: separate those with no owners (delete) vs those with owners (rollback)
			const pathsToDelete = [];
			const pathsToRollback = [];

			for (let ofIndex = 0, ofList = uniquePaths; ofIndex < ofList.length; ofIndex++) {
				const path = ofList[ofIndex];
				// A path under a taken spot goes with the spot's own take-off: classified separately it would be
				// deleted on its own, and its emptied namespace above the spot pruned — taking the delete's note
				// on that namespace with it (#1711).
				let underTakenSpot = false;
				for (const spot of setValues(spotsTaken)) {
					if (StringMethods.startsWith(path, `${spot}.`)) {
						underTakenSpot = true;
						break;
					}
				}
				if (underTakenSpot) continue;
				const currentOwner = this.slothlet.handlers.ownership?.getCurrentOwner?.(path);

				// Check if path has children that will NOT be deleted (children owned by another module).
				// For a ROOT mount, a child added under this container by a different module lives outside
				// this module's uniquePaths, so scan the full ownership registry to keep the container alive.
				// For a normal mount the subtree is this module's own and is removed wholesale — and the
				// registry can hold stale post-reload entries, so the broad scan must NOT gate normal removals.
				// Another module mounted below the path is that module's, and stays with its container (#625).
				const hasChildrenWithOtherOwners =
					this.#hasLiveForeignContent(path, moduleIDKey) ||
					(isRootMount
						? this._hasForeignOwnedDescendant(path, moduleIDKey)
						: ArrayMethods.some(uniquePaths, (p) => {
								if (p === path || !StringMethods.startsWith(p, path + ".")) return false;
								const childOwner = this.slothlet.handlers.ownership?.getCurrentOwner?.(p);
								return childOwner && childOwner.moduleID !== moduleIDKey;
							}));

				// A spot the module mounted where a delete had taken the member off (#1711) stays gone: its node is
				// deleted, not rolled back to an owner the delete already emptied. The records the delete left
				// below it stand for members no longer on the api, so they are not content: only a member actually
				// standing there keeps the node for its owner.
				const spotGone = SetMethods.has(spotsGone, path);
				// A creation the removed module's value stood over, on a node nothing can be put back on, has nowhere to be
				// restored to: it goes with the node, and its record with it, so the removed module's value never stands
				// under its creator's name.
				const lostHere = SetMethods.has(replacedAt, path) && currentOwner !== null && this.#onlyCreatedBelow(path, currentOwner?.moduleID);
				const spotKept = spotGone && !SetMethods.has(spotsTaken, path);
				if (spotGone && !spotKept) {
					listPush(pathsToDelete, path);
					// The entries the delete left strictly below a spot the module mounted where nothing was go with
					// it: they stand for members no longer on the api (#1711). The path is one of the module's own
					// mounts, which is where such a spot is recorded.
					if (ArrayMethods.includes(moduleMounts, path)) this.slothlet.handlers.ownership.removeSubtree(path);
				} else if (SetMethods.has(takenOverPaths, path) && this.#lostWithRemovedNode(path, takenOverPaths, lostHere)) {
					this.slothlet.handlers.ownership.forgetPath(path);
					// What was recorded below the creation has nothing to stand on either.
					if (lostHere) this.slothlet.handlers.ownership.removeSubtree(path);
					listPush(pathsToDelete, path);
				} else if (
					!spotGone &&
					currentOwner &&
					currentOwner.moduleID !== moduleIDKey &&
					this.slothlet.handlers.ownership?.isHostAbsent?.(path) !== true
				) {
					// Has different owner → rollback to current owner — and what it records is still live: a host
					// delete standing over the path retired it (#1710), and the path stays absent (its tree member is
					// already gone, or goes with the deletions below) instead of restoring to the delete. The
					// ownership stacks keep the tombstone and the retired entries for later adds.
					listPush(pathsToRollback, {
						apiPath: path,
						restoredTo: currentOwner.moduleID,
						untouched: SetMethods.has(unchangedAt, path)
					});
				} else if (!hasChildrenWithOtherOwners) {
					// No owner (or self-ownership) and no children with other owners → safe to delete
					listPush(pathsToDelete, path);
				}
				// If has children with other owners but no owner itself, skip - children will handle their own cleanup.
				// Its function goes, though: the module whose code it is is gone.
				else if (!currentOwner) await this.#dropKeptFunction(path);
			}

			// Sort paths to delete by depth (deep to shallow)
			// This ensures we delete children before parent containers
			ArrayMethods.sort(pathsToDelete, (a, b) => {
				const depthA = (regExpMatch(/\./g, a) || []).length;
				const depthB = (regExpMatch(/\./g, b) || []).length;
				return depthB - depthA; // Reverse sort for deep-to-shallow
			});

			// Restore the surviving owners' content INTO the live wrappers of each rolled-back path, before
			// anything is deleted (#531). Shallow-first, so a namespace is restored before the paths beneath it.
			// The whole subtree under a restored path is reconciled by that restore (the removed module's own
			// children there are dropped), so the deletions below leave it alone: deletePath prunes an emptied
			// ancestor, which took the rolled-back namespace itself off the tree before it could be restored.
			ArrayMethods.sort(pathsToRollback, (a, b) => splitText(a.apiPath, ".").length - splitText(b.apiPath, ".").length);
			// A callable namespace's function is resolved separately from its children (#533): pin it first,
			// since the restores below replace the live impl with the current owner's contribution.
			const rolledBackNodes = this.#collectRolledBackNodes(pathsToRollback);
			const restoredWrappers = new Set();
			const restoreContext = { restored: restoredWrappers, removedPaths: setFrom(uniquePaths), removedModuleID: moduleIDKey };
			const restoredRoots = [];
			for (let ofIndex = 0, ofList = pathsToRollback; ofIndex < ofList.length; ofIndex++) {
				const rollback = ofList[ofIndex];
				if (rollback.untouched) continue;
				const { parts } = this.normalizeApiPath(rollback.apiPath);
				const previousImpl = this.slothlet.handlers.ownership?.getCurrentValue?.(rollback.apiPath);
				for (let ofIndex = 0, ofList = [this.slothlet.api, this.slothlet.boundApi]; ofIndex < ofList.length; ofIndex++) {
					const tree = ofList[ofIndex];
					const live = resolveWrapper(this.#memberAtPath(tree, parts));
					if (!live || SetMethods.has(restoredWrappers, live)) continue;
					const sources = this.#survivingContributions(rollback.apiPath, live);
					if (sources.length === 0) continue;
					await this.#restoreInto(live, sources, rollback.apiPath, restoreContext, { impl: previousImpl, moduleID: rollback.restoredTo });
					listPush(restoredRoots, `${rollback.apiPath}.`);
				}
			}

			// Delete paths with no owners
			const removedSet = setFrom(pathsToDelete);
			for (let ofIndex = 0, ofList = pathsToDelete; ofIndex < ofList.length; ofIndex++) {
				const removedPath = ofList[ofIndex];
				// What of it another module's replace holds off the api goes too: the detached node it sits on is what
				// removing that module restores from, and would bring it back.
				this.#forgetHiddenMember(removedPath, moduleIDKey);
				if (SetMethods.has(unchangedAt, removedPath)) continue;
				if (ArrayMethods.some(restoredRoots, (prefix) => StringMethods.startsWith(removedPath, prefix))) continue;
				const { parts } = this.normalizeApiPath(removedPath);
				// A member of a value the module holds (what an object it created holds) leaves the api with the node above
				// it, which is deleted too: deleting the member itself would change the module's own object, which code
				// outside the api may still hold.
				if (this.#heldByRemovedNode(parts, removedSet)) continue;
				// A spot the module mounted where a delete had taken the member off comes off the way the delete
				// left it: the member off, the namespace above kept unpruned, so the delete's note on it survives
				// and a rebuilt member of the namespace does not resurrect over the spot (#1711).
				const spotTaken = SetMethods.has(spotsTaken, removedPath);
				await this.deletePath(this.slothlet.api, parts, spotTaken ? { prune: false } : {});
				await this.deletePath(this.slothlet.boundApi, parts, spotTaken ? { prune: false } : {});
				// A symbol-keyed member sits under a key no string path reaches: the registry names it by the
				// key's string form, and the delete above finds no member by that name. Take the member off the
				// node by its symbol key, where the module's accessor lives (#2186).
				await this.#deleteSymbolMember(this.slothlet.api, parts, removedAccessors);
				await this.#deleteSymbolMember(this.slothlet.boundApi, parts, removedAccessors);
				// A mount of another module inside a removed container (an empty one: nothing of it was left there) is gone
				// with it (#625).
				await this.#dropCreatedOf(this.#releaseMountsUnder(removedPath, recordHistory));
				// Clean up user metadata for removed path (use root segment only)
				// Without a metadata handler there is no user metadata to clean up.
				if (this.slothlet.handlers.metadata) {
					const rootSegment = splitText(removedPath, ".")[0];
					this.slothlet.handlers.metadata.removeUserMetadataByApiPath(rootSegment);
				}
			}

			// After deleting all owned leaf paths, remove the module's mount-root container
			// entirely — the whole module is being removed, so any user custom properties
			// set directly on the container go with it (e.g. api.testComp.customFlag). This
			// MUST target the mount root, NOT pathsToDelete[0].split(".")[0]: for a deep
			// mount the latter is the unrelated top-level ancestor ("data" for
			// "data.items.0.extension"), and deleting it would destroy the whole sibling
			// subtree. deletePath no-ops when the loop's prune already removed the container
			// (deep mounts) or when mountRoot is empty (a base module owning several
			// top-level paths — the loop already handled those).
			if (pathsToDelete.length > 0) {
				// Fall back to the longest common dotted prefix of the owned paths when the
				// mount endpoint was not recorded (e.g. a base module mounted at ".").
				if (isRootMount) {
					const segs = mapList(pathsToDelete, (p) => splitText(p, "."));
					const minLen = Reflect.apply(
						Math.min,
						Math,
						mapList(segs, (s) => s.length)
					);
					const common = [];
					for (let i = 0; i < minLen; i++) {
						const seg = segs[0][i];
						if (ArrayMethods.every(segs, (s) => s[i] === seg)) listPush(common, seg);
						else break;
					}
					mountRoot = ArrayMethods.join(common, ".");
				}
				const rootParts = this.normalizeApiPath(mountRoot).parts;
				// Keep the mount-root container if anything under it survives this removal. Two cases:
				//   1. A root mount shares its container with siblings other modules added beneath it
				//      (foreign-owned descendant) — the pre-existing check.
				//   2. A SHARED normal mount: two api.adds at the same endpoint stack ownership, so a
				//      path this module took over rolls back to its co-owner (e.g. B took over
				//      `shop.leaf` over A; removing B must revert it, not delete the whole `shop`
				//      container out from under A). `pathsToRollback` captures exactly those survivors,
				//      resolved from the CURRENT owner after unregister — no stale-registry risk, so it
				//      applies to normal mounts too. Deleting the container here would erase the wrappers
				//      the rollback loop below restores into, silently no-opping the revert.
				// Every mount root of the module, not only the one recorded last (#625).
				const roots = isRootMount ? [mountRoot] : setToArray(setFrom(concatLists([mountRoot], moduleMounts)));
				for (let ofIndex = 0, ofList = roots; ofIndex < ofList.length; ofIndex++) {
					const root = ofList[ofIndex];
					const rootDot = root === "" ? null : `${root}.`;
					const survives = ArrayMethods.some(
						pathsToRollback,
						(r) => r.apiPath === root || (rootDot !== null && StringMethods.startsWith(r.apiPath, rootDot))
					);
					if (
						!survives &&
						!this.#hasLiveForeignContent(root, moduleIDKey) &&
						(!isRootMount || !this._hasForeignOwnedDescendant(root, moduleIDKey))
					) {
						const parts = root === mountRoot ? rootParts : this.normalizeApiPath(root).parts;
						await this.deletePath(this.slothlet.api, parts);
						await this.deletePath(this.slothlet.boundApi, parts);
						// A mount of another module inside the removed container is gone with it (#625).
						if (root !== "") await this.#dropCreatedOf(this.#releaseMountsUnder(root, recordHistory));
					}
				}
			}

			// Rollback paths that still have owners
			for (let ofIndex = 0, ofList = pathsToRollback; ofIndex < ofList.length; ofIndex++) {
				const rollback = ofList[ofIndex];
				// Get the previous ____impl from ownership and set it
				if (rollback.untouched) continue;
				const { parts } = this.normalizeApiPath(rollback.apiPath);
				const ownership = this.slothlet.handlers.ownership;
				// The surviving owner's own impl, recorded beside its entry: the value of an entry that is a node
				// answers whatever the node holds now — the removed module's value, until the restore — and the
				// owner's own is what comes back (#2186).
				const survivingEntry = ownership?.getCurrentOwner?.(rollback.apiPath) ?? null;
				const previousImpl =
					survivingEntry !== null && survivingEntry.impl !== undefined
						? survivingEntry.impl
						: ownership?.getCurrentValue?.(rollback.apiPath);
				// An accessor's entry carries its descriptor and no value, so the member's restore reads the
				// accessor off the surviving owner's entry — and only off an entry that holds no value, which
				// is what an accessor's registration records (#2186).
				const survivingAccessor = survivingEntry !== null && survivingEntry.value === undefined ? (survivingEntry.accessor ?? null) : null;
				const existingWrapper = this.#memberAtPath(this.slothlet.api, parts);
				const existingBoundWrapper = this.#memberAtPath(this.slothlet.boundApi, parts);
				if (previousImpl !== undefined || survivingAccessor !== null) {
					if (previousImpl !== undefined) {
						// The node is the restored owner's again, the file it was composed from included (#815).
						const restoredFile = ownership.getCurrentOwner(rollback.apiPath)?.filePath ?? null;
						const restoreFile = (raw) => {
							if (restoredFile !== null) raw.____slothletInternal.filePath = restoredFile;
						};
						// Get the existing wrapper and update its ____impl — unless the restore above already did.
						const existingWrapperRaw = resolveWrapper(existingWrapper);
						if (existingWrapperRaw && !SetMethods.has(restoredWrappers, existingWrapperRaw)) {
							restoreFile(existingWrapperRaw);
							// Pass the restored moduleID for correct ownership tracking
							this.#restoreCarriedImpl(existingWrapperRaw, previousImpl, rollback.restoredTo);
						}
						// Also update boundApi
						const existingBoundWrapperRaw = resolveWrapper(existingBoundWrapper);
						if (existingBoundWrapperRaw && !SetMethods.has(restoredWrappers, existingBoundWrapperRaw)) {
							restoreFile(existingBoundWrapperRaw);
							this.#restoreCarriedImpl(existingBoundWrapperRaw, previousImpl, rollback.restoredTo);
						}
					}
					// A member the removed module took over at runtime is a plain value or an accessor on its
					// namespace, not a node, so there is no wrapper to restore into: put the surviving owner's
					// member back in its place. Only where the removed module's value was the live one — otherwise
					// the removal changed nothing.
					if (SetMethods.has(takenOverPaths, rollback.apiPath)) {
						if (survivingAccessor !== null) {
							// A member that is an accessor comes back as the surviving owner's accessor (#2132),
							// by the descriptor its entry holds — never as data holding its getter (#2186).
							this.#restoreAccessorMember(this.slothlet.api, parts, rollback.restoredTo);
							this.#restoreAccessorMember(this.slothlet.boundApi, parts, rollback.restoredTo);
						} else if (previousImpl !== undefined) {
							// A data member comes back with the surviving owner's value, an accessor the removed
							// module placed at the key replaced by it, as the plain object's member is (#2186).
							this.#restoreDataMemberOverAccessor(this.slothlet.api, parts, previousImpl);
							this.#restoreDataMemberOverAccessor(this.slothlet.boundApi, parts, previousImpl);
							this.#restorePrimitiveMember(this.slothlet.api, parts, existingWrapper, previousImpl);
							this.#restorePrimitiveMember(this.slothlet.boundApi, parts, existingBoundWrapper, previousImpl);
						}
					}
				}
			}

			// #3: whole-mount shadow-revert. A cross-module `replace` deleted the first module's exclusive
			// members off the live surface but kept their detached wrappers (subtree intact); the per-path
			// rollback above only reverts the CO-owned paths. Re-attach each shadowed child now — AFTER the
			// container's own rollback ___setImpl, whose replace-mode adoption would otherwise clear it —
			// so removing the overriding module restores the first module's FULL mount (leaf + exclusives).
			// What this module's replace held off the api at the spots it mounted where a delete had taken the
			// member off stays off: that content is what the delete took, and the spot stays gone (#1711).
			this.#dropSpotShadows(moduleIDKey, spotsTaken);
			this.#reattachShadows(moduleIDKey);
			this.#forgetGoneCreations(replacedAt);
			// What the removed module had under another module's replace is gone with it: removing that module later
			// brings none of it back.
			this.#dropShadowsOf(moduleIDKey);

			for (let ofIndex = 0, ofList = rolledBackNodes; ofIndex < ofList.length; ofIndex++) {
				const ofEntry = ofList[ofIndex],
					apiPath = ofEntry[0],
					live = ofEntry[1];
				this.#restoreNamespaceFunction(live, apiPath);
			}
			// Now invalidate the removed module's captured wrappers that the passes above took off the tree; any
			// still live (a namespace it created that other modules' children keep standing) stays usable (#555).
			for (let i = 0; i < capturedLive.length; i++) this.invalidateSpeculativeWrappers(capturedLive[i], undefined, []);

			this.state.addHistory = filterList(this.state.addHistory, (entry) => String(entry.moduleID) !== moduleIDKey);

			// Delete cache entry for this moduleID (complete module removal)
			// apiCacheManager is always registered after init; FALSE never fires.
			/* v8 ignore else */
			if (this.slothlet.handlers.apiCacheManager) {
				const deleted = this.slothlet.handlers.apiCacheManager.delete(moduleIDKey);
				// delete() always returns true for a registered moduleID; FALSE never fires.
				/* v8 ignore else */
				if (deleted) {
					this.slothlet.debug("cache", {
						key: "DEBUG_MODE_CACHE_DELETED_MODULE_REMOVED",
						moduleID: moduleIDKey
					});
				}
			}

			// Sweep any cache entries cascade-orphaned by this removal (e.g. a
			// module that was stacked under the one just removed).
			this.#sweepOrphanedCaches(filterList(ownerless, (id) => id !== String(moduleID)));

			// Track in operation history for reload replay. The recorded apiPath is only a replay
			// handle: replay calls removeApiComponent(apiPath), which re-resolves it to the path’s
			// current owner and removes that module’s FULL footprint (every path it owns), not just
			// this subtree. So a "" root mount’s fallback to one top-level segment still clears every
			// namespace the module owns on reload (verified). mountRoot is preferred; split(".")[0] is
			// the "" fallback (mountRoot is empty there).
			// Once its paths are gone: its mount points go (unregister() keeps them when the module had no path left), and
			// so do the principals (#459), rules (#625), and event listeners (#497) it registered — none outlives its module.
			// A module mounted below one of its mounts is another module, and stays (#625).
			this.slothlet.handlers.ownership.markUnregistered(moduleIDKey);
			this.#forgetRemovedModule(moduleIDKey, recordHistory);
			if (recordHistory && pathsToDelete.length > 0) {
				// A removal by moduleID that kept another module mounted below it replays by that moduleID, so a reload
				// keeps that module too (#625); otherwise it replays as the removal of its mount root, as before.
				// `keys` names where the module was mounted (a root member, or a dotted path for a deeper mount), which a reload reads to tell what the removal took off.
				listPush(this.state.operationHistory, {
					type: "remove",
					apiPath:
						!isRootMount && (moduleMounts.length > 1 || this.#hasLiveForeignContent(mountRoot, moduleIDKey))
							? moduleIDKey
							: mountRoot || splitText(pathsToDelete[0], ".")[0],
					keys: mountRoot ? [mountRoot] : filterList(pathsToDelete, (path) => splitText(path, ".").length === 1)
				});
			} else if (recordHistory && (ownerlessLoaded || pathsToRollback.length > 0)) {
				// Nothing of it is on the api to name by path (every path it held went back to the module it covered, as
				// after a forced add over another module's path), so a reload replays the removal by its moduleID.
				// Without this the reload re-adds it over that module again.
				listPush(this.state.operationHistory, {
					type: "remove",
					apiPath: moduleIDKey,
					keys: mountRoot ? [mountRoot] : filterList(pathsToDelete, (path) => splitText(path, ".").length === 1)
				});
			}
			// The removal named a path that matched this module by its id's prefix — remove("guest.mine")
			// for a module mounted as "guest.mine_<hash>": what the path holds is removed too, as
			// remove(path) removes it. A mount that landed through an alias (#673) records its ownership
			// where the content is, so the alias member standing at the named path is not the module's
			// content and nothing above took it; what the module's own paths covered is already gone.
			if (matchedFromPath) await this.#removeAlias(pathOrModuleId, options);
			// Return true if we actually removed something
			return pathsToDelete.length > 0 || pathsToRollback.length > 0 || ownerlessLoaded;
		}

		// With ownership off, an id that is only the reserved-separator prefix resolves to neither a moduleID nor a path.
		if (!apiPath) {
			throw new this.SlothletError("API_PATH_INVALID", {
				path: segmentsOf(apiPath),
				reason: translate("API_PATH_REASON_REQUIRED"),
				index: undefined,
				segment: undefined
			});
		}

		const { apiPath: normalizedPath, parts } = this.normalizeApiPath(apiPath);
		const ownershipResult = this.slothlet.handlers.ownership?.removePath?.(normalizedPath, null) || {
			action: "none",
			removedModuleId: null,
			restoreModuleId: null
		};

		// Check if path actually exists before attempting deletion
		const pathExists = this.getValueAtPath(this.slothlet.api, parts) !== undefined;

		if (ownershipResult.action === "none") {
			if (pathExists) {
				await this.deletePath(this.slothlet.api, parts);
				await this.deletePath(this.slothlet.boundApi, parts);
				// Clean up user metadata
				// Without a metadata handler there is no user metadata to clean up.
				if (this.slothlet.handlers.metadata) {
					this.slothlet.handlers.metadata.removeUserMetadataByApiPath(normalizedPath);
				}
				// Track in operation history for reload replay
				// A removal the framework makes on its own behalf (a rollback) passes recordHistory: false.
				if (recordHistory) {
					listPush(this.state.operationHistory, {
						type: "remove",
						apiPath: normalizedPath
					});
				}
				return true;
			}
			// Path doesn't exist - nothing to remove
			return false;
		}
		// Unreachable: this apiPath-only branch (moduleID resolved to null) is entered only when the ownership
		// handler is absent — with a handler present, a plain apiPath resolves to its current owner and takes
		// the apiPath+moduleID branch above. An absent handler makes removePath yield action "none" (handled
		// just above), so "delete"/"restore" never fire here. Defensive parity with the owner-tracked branches.
		/* v8 ignore start */
		if (ownershipResult.action === "delete") {
			await this.deletePath(this.slothlet.api, parts);
			await this.deletePath(this.slothlet.boundApi, parts);
			// Clean up user metadata
			if (this.slothlet.handlers.metadata) {
				this.slothlet.handlers.metadata.removeUserMetadataByApiPath(normalizedPath);
			}
			// Track in operation history for reload replay
			if (recordHistory) {
				listPush(this.state.operationHistory, {
					type: "remove",
					apiPath: normalizedPath
				});
			}
			return true;
		}
		if (ownershipResult.action === "restore") {
			const restoredValue = this.slothlet.handlers.ownership?.getCurrentValue?.(normalizedPath);
			const restoredModuleId = this.slothlet.handlers.ownership?.getCurrentOwner?.(normalizedPath)?.moduleID;
			if (restoredValue !== undefined && restoredModuleId) {
				await this.setValueAtPath(this.slothlet.api, parts, restoredValue, {
					mutateExisting: true,
					allowOverwrite: true,
					collisionMode: "replace", // CRITICAL: Must use replace mode for rollback
					moduleID: restoredModuleId // Pass the restored moduleID for ownership tracking
				});
				await this.setValueAtPath(this.slothlet.boundApi, parts, restoredValue, {
					mutateExisting: true,
					allowOverwrite: true,
					collisionMode: "replace", // CRITICAL: Must use replace mode for rollback
					moduleID: restoredModuleId // Pass the restored moduleID for ownership tracking
				});
				// Track in operation history for reload replay
				if (recordHistory) {
					listPush(this.state.operationHistory, {
						type: "remove",
						apiPath: normalizedPath
					});
				}
				return true;
			}
			await this.restoreApiPath(normalizedPath, ownershipResult.restoreModuleId);
			// Track in operation history for reload replay
			if (recordHistory) {
				listPush(this.state.operationHistory, {
					type: "remove",
					apiPath: normalizedPath
				});
			}
			return true;
		}
		/* v8 ignore stop */
		// removePath answers "none", "delete" or "restore", and each of those returns above; no other answer exists,
		// so this line is unreachable.
		/* v8 ignore next */
		return false;
	}

	/**
	 * Reload API modules using cache system.
	 * @param {object} params - Reload parameters.
	 * @param {?string} params.apiPath - API path to reload.
	 * @param {?string} params.moduleID - ModuleId to reload.
	 * @returns {Promise<void>}
	 * @package
	 *
	 * @description
	 * Reloads modules from disk using cached parameters. For moduleID reload, rebuilds
	 * entire cache and restores all paths. For apiPath reload, rebuilds all contributing
	 * moduleID caches and merges implementations.
	 *
	 * @example
	 * await manager.reloadApiComponent({ moduleID: "plugins_abc123" });
	 * await manager.reloadApiComponent({ apiPath: "plugins" });
	 */
	async reloadApiComponent(params) {
		try {
			// The framework's own operation: in a run, it reads and changes the run's tree through the api root.
			return await unifiedWrapperOwn.asFrameworkOp(this.slothlet, () => this.#reloadApiComponentNow(params));
		} finally {
			// The tree changed in place, or a copy still reading it got one: the host's fronts cache what they stand for
			// by the tree and the structure version (see `pathPlace` in handlers/unified-wrapper/run).
			this.slothlet?._bumpFrontEpoch();
		}
	}

	/**
	 * The body of {@link ApiManager#reloadApiComponent}.
	 * @private
	 */
	async #reloadApiComponentNow(params) {
		const { apiPath, moduleID, options } = params || {};
		if (!this.slothlet || !this.slothlet.isLoaded) {
			throw new this.SlothletError(this.slothlet?.____ended === true ? "INSTANCE_SHUT_DOWN" : "INSTANCE_NOT_LOADED", {
				operation: ["slothlet", "api", "reload"]
			});
		}

		// Changes made through lazy stand-ins are made first, so the reload keeps them as it keeps any change made on a
		// node, as in eager mode, where they were made already (#653). A reload rebuilds the modules that contribute to
		// what it names, so a write waiting on an unloaded lazy node of theirs that holds what an earlier reload kept is
		// made: the waiting write wins over the kept one (#1132). A node that holds nothing kept makes its waiting
		// changes once it loads, after what the reload keeps. A path no cache covers restores that path alone, so only
		// the writes at or below it are made.
		const cacheManager = this.slothlet.handlers.apiCacheManager;
		let rebuiltModules = null;
		// What the reload names: its path, for a module the module's own mount (a write waiting on a node of its that is
		// already loading is made before the reload only when the reload names where it sits).
		let settlePath = apiPath ?? null;
		if (moduleID) {
			// A module the cache does not hold fails the reload below; nothing of its is settled.
			if (cacheManager?.has(moduleID)) {
				rebuiltModules = setFrom([moduleID]);
				settlePath = cacheManager.get(moduleID)?.endpoint ?? null;
			}
		} else {
			const affected = this._findAffectedCaches(apiPath);
			if (affected.length > 0) rebuiltModules = setFrom(affected);
		}
		if ((moduleID || apiPath) && (moduleID === undefined || rebuiltModules !== null))
			await settleStandInChanges(this.slothlet, rebuiltModules === null ? apiPath : settlePath, rebuiltModules);

		if (moduleID || apiPath) {
			// What was changed in the tree at runtime stays (#707, #1132): a module's path reloads every file of the module
			// that holds it, which builds its members again from those files, so the changes made since go back on after.
			// The tree the reload rebuilds is resolved once, here, before it runs: the run's own when the reload happens in
			// a run that has (or gets) a tree of its own, the instance's otherwise — what `api` answers now. What is kept
			// goes back onto this same tree, and `api` is never read for it again: after the reload it may answer a tree
			// the reload built for a run (#1136).
			const target = this.slothlet.api;
			const runtimeWrites = unifiedWrapperOwn.treeWrites(target);
			// ModuleID-based reload: rebuild single cache and restore all paths
			if (moduleID) await this._reloadByModuleID(moduleID);
			// ApiPath-based reload: rebuild all contributing caches
			else await this._reloadByApiPath(apiPath, options);
			unifiedWrapperOwn.keepTreeWrites(target, runtimeWrites, this.slothlet);
			return;
		}

		throw new this.SlothletError("INVALID_ARGUMENT", {
			argument: "params",
			expected: "{ moduleID } or { apiPath }",
			received: params
		});
	}

	/**
	 * Reload by moduleID - rebuild cache and restore all paths
	 * @param {string} moduleID - Module identifier
	 * @param {Object} [options] - Reload options
	 * @param {boolean} [options.forceReplace=true] - Force replace mode on existing wrappers.
	 *   When true, temporarily overrides collision mode to "replace" so the fresh impl
	 *   fully replaces the old one. When false, the wrapper's original collision mode is
	 *   preserved, allowing merge behavior for multi-cache rebuilds.
	 * @param {?Set<string>} [options.reloadGroup=null] - Every moduleID rebuilt at this endpoint in
	 *   the same reload cycle. A forced replace keeps children owned by any other module (#525).
	 *   Omitted for a single-module reload, where only this moduleID is rebuilt.
	 * @returns {Promise<void>}
	 * @private
	 */
	async _reloadByModuleID(moduleID, { forceReplace = true, reloadGroup = null } = {}) {
		// The reload starts a new generation for this module's loads: they are told apart from the loads this build
		// makes, by the count this bump starts (#1041).
		this.slothlet[GENERATION_EPOCH] = (this.slothlet[GENERATION_EPOCH] ?? 0) + 1;
		// The reload replaces the module's own registrations: what its getters ran, or what a caller was told about
		// its unread getters, holds no more (#1606).
		this.slothlet.handlers.ownership?.noteModuleLoad?.(moduleID);
		const cacheManager = this.slothlet.handlers.apiCacheManager;
		if (!cacheManager) {
			throw new this.SlothletError("CACHE_MANAGER_NOT_AVAILABLE", {
				operation: ["slothlet", "api", "reload"]
			});
		}

		// Check if cache exists
		if (!cacheManager.has(moduleID)) {
			throw new this.SlothletError("CACHE_NOT_FOUND", {
				module: moduleID,
				operation: ["slothlet", "api", "reload"]
			});
		}

		// Get existing cache entry for metadata
		const oldEntry = cacheManager.get(moduleID);

		this.slothlet.debug("reload", {
			key: "DEBUG_MODE_RELOADING_MODULE_BY_ID",
			moduleID,
			endpoint: oldEntry.endpoint,
			folderPath: oldEntry.folderPath
		});

		// Event listeners (#497) the module registered are closures over the pre-reload module: drop them
		// (and reset its listener ordinals) BEFORE the rebuild, so the reloaded module re-registering in
		// the same order gets the same listener ids — which a strategy-held envelope delivers against.
		this.slothlet.handlers.eventManager?.onModuleReloaded?.(moduleID);

		// Rebuild API from disk (or, for a synthetic leaf, from the stored exports — rebuildCache
		// re-runs buildAPI with the original value so it flattens exactly as the add did).
		// The rebuild re-registers this module's ownership under the instance's collision mode, which can
		// move it back over paths another module has since overridden. Decide what to keep from the
		// ownership as it stood before the rebuild, and put those paths' order back afterwards (#525).
		const cycle = reloadGroup ?? setFrom([moduleID]);
		const ownership = this.slothlet.handlers.ownership;
		const ownershipBefore = ownership?.snapshotStacks(oldEntry.endpoint) ?? null;
		// Where other modules are mounted, and which of those mounts replaced what was there (#530).
		const placement = this._foreignPlacement(cycle, ownershipBefore);

		const freshApi = await cacheManager.rebuildCache(moduleID);

		// A single-file add keeps its build as the add did, `{ <file>: exports }` (or the file's default function), and
		// mounted the file's exports at the endpoint: restore those, as the add placed them. At the root the add mounts
		// the build itself, the file a key of the root.
		const atRoot = oldEntry.endpoint === "" || oldEntry.endpoint === ".";
		const mounted = (built) =>
			oldEntry.file && !atRoot && typeof built !== "function" && Objects.keys(built).length === 1 ? built[Objects.keys(built)[0]] : built;
		// A value added inline at the root mounts the exports its build holds under the name the build gave the value, and
		// keeps those as what it made, so the rebuild is read the same way.
		const inlineAtRoot = oldEntry.syntheticExports && atRoot;
		const freshMounted =
			inlineAtRoot && typeof freshApi !== "function" && Objects.keys(freshApi).length === 1
				? freshApi[Objects.keys(freshApi)[0]]
				: mounted(freshApi);

		// Update cache with fresh API
		cacheManager.set(moduleID, {
			...oldEntry,
			api: inlineAtRoot ? freshMounted : freshApi,
			// The rebuild is its own record of what it made.
			builtKeys: undefined,
			timestamp: this.clock.now()
		});

		// DEBUG: Log freshApi keys before restore
		this.slothlet.debug("reload", {
			key: "DEBUG_MODE_FRESH_API_KEYS_BEFORE_RESTORE",
			moduleID,
			endpoint: oldEntry.endpoint,
			// freshApi is always a valid object from rebuildCache; nullish fallback is unreachable.
			/* v8 ignore next */
			freshApiKeys: Objects.keys(freshApi || {})
		});

		// The reload places new values: what a closing of each path touches is read from them (#1464).
		ownership?.placeReloadedKinds(moduleID, oldEntry.endpoint, freshMounted);

		// Traverse fresh API and update/create wrappers
		await this._restoreApiTree(freshMounted, oldEntry.endpoint, moduleID, oldEntry.collisionMode, forceReplace, {
			reloadGroup: cycle,
			previousApi: inlineAtRoot ? oldEntry.api : mounted(oldEntry.api),
			previousKeys: oldEntry.builtKeys ?? null,
			ownershipBefore,
			placement
		});

		// The record holds what the module's members are now: the restore above writes the fresh members
		// over the tree, but a member it overwrote — one the file holds differently than the record does,
		// data where an accessor was, a new value — fires no registration, and the record keeps what the
		// member was. The walk registers what the fresh content holds, so register's own update sets what
		// the member is whole — the value, the impl and the accessor together — and a later removal puts
		// back what the file holds, not what it held before (#2186). restoreStacks below puts the paths'
		// order back where another module's claim decides it. The root's endpoint is "." or "" at this
		// call, and the walk takes the empty path for it.
		this.slothlet.handlers.ownership?.registerSubtree?.(freshMounted, moduleID, oldEntry.endpoint === "." ? "" : oldEntry.endpoint, {
			collisionMode: oldEntry.collisionMode
		});

		// DEBUG: Check if freshApi was mutated
		this.slothlet.debug("reload", {
			key: "DEBUG_MODE_FRESH_API_KEYS_AFTER_RESTORE",
			moduleID,
			endpoint: oldEntry.endpoint,
			// freshApi is always a valid object from rebuildCache; nullish fallback is unreachable.
			/* v8 ignore next */
			freshApiKeys: Objects.keys(freshApi || {})
		});

		this.slothlet.debug("reload", {
			key: "DEBUG_MODE_MODULE_RELOAD_COMPLETE",
			moduleID
		});

		if (ownershipBefore) ownership.restoreStacks(ownershipBefore, cycle);
		// A later remove of a module that replaced part of this one re-attaches this module's members it
		// shadowed: give them this reload's code, not the code from before it (#530).
		await this._refreshReplaceShadows(moduleID, oldEntry.endpoint, freshMounted);

		// Principals (#459) this module owns: values resolved by the pre-reload code are stale now.
		this.slothlet.handlers.permissionManager?.onModuleReloaded?.(moduleID);

		// Notify VersionManager so its dispatcher reflects the latest state
		if (this.slothlet.handlers.versionManager) {
			await this.slothlet.handlers.versionManager.onVersionedModuleReload(moduleID);
		}
	}

	/**
	 * Reload by API path - find affected caches, rebuild them, update impls.
	 *
	 * Accepts "." for base module. For other paths, the resolution order is:
	 * 1. Exact cache endpoint match
	 * 2. Child caches (endpoints under the path)
	 * 3. Ownership history (modules that registered the exact path)
	 * 4. Parent cache (most specific cache whose scope covers the path)
	 *
	 * @param {string} apiPath - API path or "." for base module
	 * @param {Object} [options] - Optional reload options
	 * @param {Object} [options.metadata] - Metadata to merge for the reloaded path after rebuild
	 * @returns {Promise<void>}
	 * @private
	 */
	async _reloadByApiPath(apiPath, options = {}) {
		// The framework's own operation: in a run, it reads and changes the run's tree through the api root.
		return unifiedWrapperOwn.asFrameworkOp(this.slothlet, () => this.#reloadByApiPathNow(apiPath, options));
	}

	/**
	 * The body of {@link ApiManager#_reloadByApiPath}.
	 * @private
	 */
	async #reloadByApiPathNow(apiPath, options = {}) {
		this.slothlet.debug("reload", {
			key: "DEBUG_MODE_RELOADING_BY_API_PATH",
			apiPath
		});

		// Find all caches that need to be rebuilt for this path
		const match = this._matchAffectedCaches(apiPath);
		const moduleIDsToReload = match.ids;

		// No cache covers the path (no cache manager, or none at or above the path): restore it from existing data instead.
		if (moduleIDsToReload.length === 0) {
			this.slothlet.debug("reload", {
				key: "DEBUG_MODE_NO_CACHES_ATTEMPTING_RESTORE",
				apiPath
			});
			// Fallback: try restoring from existing data for non-base paths
			if (apiPath !== "." && apiPath !== "") {
				await this.restoreApiPath(apiPath, "base");
			}
			return;
		}

		// A path inside one module rebuilds what a normal load of that path builds, not the whole module (#1449).
		if (await this._reloadPathUnit(apiPath, match)) {
			this.#applyReloadMetadata(apiPath, options);
			return;
		}

		// Sort: base module first, then by add-history order (chronological)
		// This ensures the first contributor lays a clean slate (replace mode)
		// and subsequent contributors merge onto it with their original collision mode.
		const cacheManager = this.slothlet.handlers.apiCacheManager;
		ArrayMethods.sort(moduleIDsToReload, (a, b) => {
			const entryA = cacheManager.get(a);
			const entryB = cacheManager.get(b);

			// Base module (endpoint ".") always first
			if (entryA?.endpoint === "." && entryB?.endpoint !== ".") return -1;
			if (entryB?.endpoint === "." && entryA?.endpoint !== ".") return 1;
			// Then by addHistory order (chronological)
			const indexA = ArrayMethods.findIndex(this.state.addHistory, (h) => h.moduleID === a);
			const indexB = ArrayMethods.findIndex(this.state.addHistory, (h) => h.moduleID === b);
			return indexA - indexB;
		});

		// Group modules by endpoint so each endpoint gets its own clean slate.
		// Within each endpoint group: first module gets forceReplace=true (clean slate),
		// subsequent modules use their original collision mode (e.g., merge) to layer on top.
		// This ensures child caches at different endpoints each start fresh.
		const endpointOrder = new Map();
		for (let ofIndex = 0, ofList = moduleIDsToReload; ofIndex < ofList.length; ofIndex++) {
			const moduleID = ofList[ofIndex];
			const entry = cacheManager.get(moduleID);
			// entry always has endpoint set; the fallback "." is unreachable in practice.
			const ep = /* v8 ignore next */ entry?.endpoint ?? ".";
			if (!MapMethods.has(endpointOrder, ep)) MapMethods.set(endpointOrder, ep, []);
			listPush(MapMethods.get(endpointOrder, ep), moduleID);
		}

		for (const ofEntry of mapEntries(endpointOrder)) {
			const moduleIDs = ofEntry[1];
			// Rebuilding the modules as one clean slate and layering each later one on top decides their collisions
			// again, and only a later "merge-replace" add comes out as it did: there the later module wins every
			// collision, as layering it gives. A "replace" add swapped the endpoint's surface for its own, so the clean
			// slate would put back what the earlier modules lost (#879); a "merge" add kept what was there, and layering
			// it lets it win (#904). Otherwise each module is reloaded on its own, exactly as reloading it by its moduleID
			// does, which keeps every collision's outcome as the adds left it.
			const layered = ArrayMethods.some(moduleIDs, (id, i) => i > 0 && cacheManager.get(id)?.collisionMode !== "merge-replace");
			const reloadGroup = setFrom(moduleIDs);
			for (let i = 0; i < moduleIDs.length; i++) {
				await this._reloadByModuleID(moduleIDs[i], layered ? undefined : { forceReplace: i === 0, reloadGroup });
			}
		}

		this.#applyReloadMetadata(apiPath, options);

		this.slothlet.debug("reload", {
			key: "DEBUG_MODE_API_PATH_RELOAD_COMPLETE",
			apiPath,
			reloadedModules: moduleIDsToReload.length,
			loadOrder: moduleIDsToReload
		});
	}

	/**
	 * Apply the metadata a reload was given, after the caches it rebuilt are in place. The freshly-tagged wrappers
	 * inherit the updated path metadata the next time `getMetadata()` is called on them.
	 * @param {string} apiPath - The path that was reloaded.
	 * @param {object} [options] - The reload's options.
	 * @returns {void}
	 * @private
	 */
	#applyReloadMetadata(apiPath, options) {
		const reloadMetadata = options?.metadata;
		if (reloadMetadata && typeof reloadMetadata === "object" && Objects.keys(reloadMetadata).length > 0) {
			// metadata handler is always registered when a Slothlet instance loads; FALSE never fires.
			/* v8 ignore else */
			if (this.slothlet.handlers.metadata) {
				const targetPath = apiPath === "." ? null : splitText(apiPath, ".")[0];
				if (targetPath) {
					this.slothlet.handlers.metadata.registerUserMetadata(targetPath, reloadMetadata);
				}
			}
		}
	}

	/**
	 * Reload a path that lies inside one module by rebuilding what a normal load of that path builds (#1449): the folder at
	 * the path, or for a file the files of its folder, and nothing else. What the rebuild makes of those files is applied
	 * to the nodes already there, so the nodes outside it are left as they are.
	 * @param {string} apiPath - The path being reloaded.
	 * @param {{ids: string[], by: string}} match - What `_matchAffectedCaches` found.
	 * @returns {Promise<boolean>} True when the path was reloaded this way; false when the whole module has to be (the path
	 *   is the module's mount, a module is not a scan of a folder, or the node to rebuild is not there to apply to).
	 * @private
	 */
	async _reloadPathUnit(apiPath, match) {
		if (match.ids.length !== 1 || (match.by !== "parent" && match.by !== "ownership")) return false;
		const cacheManager = this.slothlet.handlers.apiCacheManager;
		const moduleID = match.ids[0];
		const entry = cacheManager.get(moduleID);
		const atRoot = entry.endpoint === "." || entry.endpoint === "";
		const endpointParts = atRoot ? [] : splitText(entry.endpoint, ".");
		const pathParts = splitText(apiPath, ".");
		if (pathParts.length <= endpointParts.length) return false;
		for (let index = 0; index < endpointParts.length; index++) if (pathParts[index] !== endpointParts[index]) return false;
		const segments = copyList(pathParts, endpointParts.length);

		let plan = await cacheManager.planUnit(moduleID, segments);
		if (plan === null) return false;
		// A folder on the route that nothing has loaded yet (lazy) holds nothing to apply the rebuild to: it is rebuilt whole,
		// from the folder's own scan, so its next load reads the files again.
		for (let index = 0; index < plan.target.length; index++) {
			const live = resolveWrapper(this.#memberAtPath(this.slothlet.api, concatLists(endpointParts, copyList(plan.target, 0, index + 1))));
			if (!live) return false;
			const unloaded = live.____slothletInternal.mode === "lazy" && !live.____slothletInternal.state.materialized;
			if (unloaded && (index < plan.target.length - 1 || plan.kind === "level")) {
				plan = await cacheManager.planUnit(moduleID, copyList(plan.target, 0, index + 1));
				if (plan === null) return false;
				break;
			}
		}
		const targetParts = concatLists(endpointParts, plan.target);
		let liveTarget = targetParts.length === 0 ? this.slothlet.api : this.#memberAtPath(this.slothlet.api, targetParts);
		if (targetParts.length > 0 && !resolveWrapper(liveTarget)) return false;

		// The reload starts a new generation for this module's loads (#1041).
		this.slothlet[GENERATION_EPOCH] = (this.slothlet[GENERATION_EPOCH] ?? 0) + 1;
		// The reload replaces the module's own registrations: what its getters ran, or what a caller was told about
		// its unread getters, holds no more (#1606) — a reload of a path inside the module replaces them the same as
		// a reload of the module does.
		this.slothlet.handlers.ownership?.noteModuleLoad?.(moduleID);
		const ownership = this.slothlet.handlers.ownership;
		const unitPath =
			plan.target.length > 0 ? ArrayMethods.join(concatLists(endpointParts, [plan.target[0]]), ".") : atRoot ? "." : entry.endpoint;
		const ownershipBefore = ownership?.snapshotStacks(unitPath) ?? null;
		const cycle = setFrom([moduleID]);
		const placement = this._foreignPlacement(cycle, ownershipBefore);

		// Only the files the rebuild runs again register their listeners and principals again: the module's other files'
		// stay (#1449).
		const files = this.#unitFiles(plan.structure);
		this.slothlet.handlers.eventManager?.onModuleReloaded?.(moduleID, files);

		const freshApi = await cacheManager.rebuildCache(moduleID, { structure: plan.structure });
		cacheManager.set(moduleID, { ...entry, timestamp: this.clock.now() });

		try {
			await this._restoreUnit(freshApi, plan, endpointParts, entry, moduleID, { reloadGroup: cycle, ownershipBefore, placement });
		} catch (error) {
			// A lazy node loads while the rebuild is applied. When the instance shut down first, that load is refused and there
			// is no tree left to apply to: the reload resolves and runs no file (#2351). Any other failure rejects.
			if (!this.slothlet._isLoadRefusal(error)) throw error;
			return true;
		}

		if (ownershipBefore) ownership.restoreStacks(ownershipBefore, cycle);
		// A member a "replace" add shadowed gets this reload's code only where the unit rebuilt it: the narrowed build holds
		// nothing at the others, which stay as they are.
		await this._refreshReplaceShadows(moduleID, entry.endpoint, freshApi);
		this.slothlet.handlers.permissionManager?.onModuleReloaded?.(moduleID, files);
		if (this.slothlet.handlers.versionManager) await this.slothlet.handlers.versionManager.onVersionedModuleReload(moduleID);
		return true;
	}

	/**
	 * The paths of every file a narrowed scan holds.
	 * @param {{files: Array<{path: string}>, directories: Array<{children: object}>}} structure - The scan.
	 * @param {Set<string>} [into] - Where the paths are collected.
	 * @returns {Set<string>} The paths.
	 * @private
	 */
	#unitFiles(structure, into = new Set()) {
		for (let index = 0; index < structure.files.length; index++) SetMethods.add(into, structure.files[index].path);
		for (let index = 0; index < structure.directories.length; index++) this.#unitFiles(structure.directories[index].children, into);
		return into;
	}

	/**
	 * Put what a unit's rebuild made onto the nodes already on the api (#1449).
	 * @param {*} freshApi - The module's rebuilt api (its narrowed scan, built as the module is).
	 * @param {{kind: string, target: string[], keep: Set<string>}} plan - The unit.
	 * @param {string[]} endpointParts - The module's mount path.
	 * @param {object} entry - The module's cache entry.
	 * @param {string} moduleID - The module.
	 * @param {object} scope - Reload scope (`reloadGroup`, `ownershipBefore`, `placement`).
	 * @returns {Promise<void>}
	 * @private
	 */
	async _restoreUnit(freshApi, plan, endpointParts, entry, moduleID, scope) {
		const atRoot = endpointParts.length === 0;
		const targetParts = concatLists(endpointParts, plan.target);
		// The module's own root, as the cache keeps it (a mount of a folder holds its build as is).
		let fresh = freshApi;
		for (let index = 0; index < plan.target.length; index++) {
			const node = await this._namespaceImplOf(fresh);
			fresh = node === null || node === undefined ? undefined : node[plan.target[index]];
			if (fresh === undefined) break;
		}
		if (plan.kind === "level" && atRoot && plan.target.length === 0) {
			// The root's own files: each root key the build made is put on the root, as a reload of the module does it.
			// The module's previous build at the root is what the root holds now: the stale-key sweep reads it to take a
			// root file the unit's files no longer make off the root, and the per-key carry reads it (#1427) so the file's
			// own members are left to the fresh apply instead of being restored over it with their old values. The keys
			// the unit's build left out of the level (`plan.keep`) are not this reload's to take, and neither are other
			// modules': the sweep reads only the rest, and takes only keys whose node is this module's.
			await this._restoreApiTree(freshApi, ".", moduleID, entry.collisionMode, true, {
				reloadGroup: scope.reloadGroup,
				previousApi: this.slothlet.api,
				previousKeys: filterList(Objects.keys(this.slothlet.api), (k) => !(plan.keep && SetMethods.has(plan.keep, k))),
				ownershipBefore: scope.ownershipBefore,
				placement: scope.placement
			});
			return;
		}
		if (fresh === undefined) return;
		const existing = targetParts.length === 0 ? this.slothlet.api : this.#memberAtPath(this.slothlet.api, targetParts);
		const wrapper = resolveWrapper(existing);
		if (!wrapper) return;
		const path = ArrayMethods.join(targetParts, ".");
		// The module's previous build at this node is the node's own record: what its adoption noted as built members.
		// The carry reads it (#1427), so the file's own members are left to the fresh apply — collected without it, the
		// carry would put the old build's values back over what the apply wrote, and would resurrect members the fresh
		// build no longer has.
		const customProps = this._collectCustomProperties(existing, fresh, existing);
		const freshWrapper = resolveWrapper(fresh);
		const isLazyFresh =
			freshWrapper &&
			freshWrapper.____slothletInternal.mode === "lazy" &&
			!freshWrapper.____slothletInternal.state.materialized &&
			typeof freshWrapper.____slothletInternal.materializeFunc === "function";
		// What the re-arm keeps on the node: the keys the unit's build left out of the level, and every member that
		// is not this reload's own to take — one another module contributes or holds, which a reload of the module
		// leaves standing (#1449). Only the module's own members are re-armed with the fresh build.
		const keepKeys = new Set();
		if (plan.keep != null) SetMethods.forEach(plan.keep, (key) => SetMethods.add(keepKeys, key));
		const reArmPath = ArrayMethods.join(targetParts, ".");
		for (let ofIndex = 0, ofList = Reflect.ownKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (isFrameworkReservedKey(key) || SetMethods.has(keepKeys, key)) continue;
			const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
			const child = descriptor !== undefined && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
			if (child === null) continue;
			if (
				this._rootKeyContribution(child, `${reArmPath}.${String(key)}`, scope.reloadGroup, scope.ownershipBefore, scope.placement) !== "own"
			)
				SetMethods.add(keepKeys, key);
		}
		// A frozen or sealed node cannot be reset in place, so it takes the rebuild as eager mode applies it (#1302).
		if (plan.kind === "folder" && isLazyFresh && Reflect.isExtensible(existing)) {
			wrapper.___resetLazy(
				freshWrapper.____slothletInternal.materializeFunc,
				freshWrapper.____slothletInternal.memberNames,
				freshWrapper.____slothletInternal.entryFolders,
				freshWrapper.____slothletInternal.soleEntry,
				freshWrapper.____slothletInternal.selfFile,
				false,
				keepKeys
			);
			freshWrapper.___invalidate();
			// A callable node loads whatever the files give it now: a namespace takes the shell a fresh load builds (#1449).
			if (wrapper.____slothletInternal.isCallable) wrapper.____slothletInternal.downgradeOnLoad = true;
		} else {
			// A lazy node the reload does not load: the reload resolves as next's does — the node re-arms here on
			// the fresh build and loads at the next access, and the reload waits for no file (#1449). The members
			// the build left out of the level (a subfolder's own) stay on the node as they are. A frozen or sealed
			// node cannot be reset in place, so it takes the rebuild as eager mode applies it (#1302), and the
			// fresh build that apply reads is materialized first, as on next — that load is the one the reload
			// waits for.
			let reArmed = false;
			if (
				freshWrapper &&
				freshWrapper.____slothletInternal.mode === "lazy" &&
				!freshWrapper.____slothletInternal.state.materialized &&
				Reflect.isExtensible(existing)
			) {
				wrapper.___resetLazy(
					freshWrapper.____slothletInternal.materializeFunc,
					freshWrapper.____slothletInternal.memberNames,
					freshWrapper.____slothletInternal.entryFolders,
					freshWrapper.____slothletInternal.soleEntry,
					freshWrapper.____slothletInternal.selfFile,
					false,
					keepKeys
				);
				freshWrapper.___invalidate();
				// A callable node loads whatever the files give it now: a namespace takes the shell a fresh load builds (#1449).
				if (wrapper.____slothletInternal.isCallable) wrapper.____slothletInternal.downgradeOnLoad = true;
				reArmed = true;
			}
			let impl = fresh;
			// The member nodes the apply takes over and drops the file references of itself, when the impl is handed on as them.
			let keptNodes = null;
			if (freshWrapper && !reArmed) {
				// The apply's fresh build is un-materialized exactly where the node could not be re-armed — a closed
				// node, or a fresh build that is not an unloaded lazy one — and the closed node's apply reads the
				// files as on next, so the load runs here, while the reload waits for it (#1302).
				if (freshWrapper.____slothletInternal.mode === "lazy" && !freshWrapper.____slothletInternal.state.materialized) {
					await freshWrapper.___materialize();
				}
				impl = unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(freshWrapper);
				// A function holds the members the node has beside it (a folder's files next to a self-named file's function) on
				// a layer over it, as the build holds them, so the module's own function is not written to.
				if (typeof impl === "function") {
					let layer = null;
					for (let ofIndex = 0, ofList = Objects.keys(freshWrapper); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (SetMethods.has(ComponentBase.INTERNAL_KEYS, key) || Reflect.getOwnPropertyDescriptor(layer ?? impl, key)) continue;
						const child = resolveWrapper(freshWrapper[key]);
						layer ??= copyForComposition(impl, { addsMembers: true });
						holdMember(layer, key, child ? unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(child) : freshWrapper[key]);
					}
					if (layer !== null) impl = layer;
				} else if (
					impl !== null &&
					typeof impl === "object" &&
					(Objects.getPrototypeOf(impl) === Objects.prototype || Objects.getPrototypeOf(impl) === null)
				) {
					// A namespace is handed on as its member nodes, the way a module's build is: the apply takes each one's value and
					// keeps the file it came from, which a lazy build does not tag on the value itself.
					const members = {};
					const memberNodes = new Set();
					for (let ofIndex = 0, ofList = Objects.keys(freshWrapper); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (SetMethods.has(ComponentBase.INTERNAL_KEYS, key)) continue;
						members[key] = freshWrapper[key];
						const memberWrapper = resolveWrapper(members[key]);
						if (memberWrapper) SetMethods.add(memberNodes, memberWrapper);
					}
					impl = members;
					keptNodes = memberNodes;
				}
				dropLeafFileRefsSubtree(freshWrapper, keptNodes);
			}
			// A node the reload re-armed takes no apply: its load is the next access's (#1449).
			if (!reArmed) {
				// A mount's own level takes what its folder named like the mount's last segment holds, as the add hoists it (Rule 13).
				if (plan.kind === "level" && endpointParts.length > 0 && plan.target.length === 0 && impl && typeof impl === "object") {
					const lastPart = endpointParts[endpointParts.length - 1];
					const dup = Objects.hasOwn(impl, lastPart) ? resolveWrapper(impl[lastPart]) : null;
					if (dup) {
						const hoisted = {};
						for (let ofIndex = 0, ofList = Objects.keys(impl); ofIndex < ofList.length; ofIndex++) {
							if (ofList[ofIndex] !== lastPart) hoisted[ofList[ofIndex]] = impl[ofList[ofIndex]];
						}
						for (
							let ofIndex = 0, ofList = filterList(Objects.keys(dup), (k) => !isFrameworkReservedKey(k));
							ofIndex < ofList.length;
							ofIndex++
						) {
							hoisted[ofList[ofIndex]] = dup[ofList[ofIndex]];
						}
						impl = hoisted;
					}
				}
				const originalCollisionMode = wrapper.____slothletInternal.state.collisionMode;
				wrapper.____slothletInternal.state.collisionMode = "replace";
				try {
					const previousImpl = wrapper.____slothletInternal.impl;
					await this._applyScopedImpl(wrapper, path, impl, moduleID, {
						forceReplace: true,
						reloadGroup: scope.reloadGroup,
						previousApi: typeof previousImpl === "function" ? previousImpl : undefined,
						ownershipBefore: scope.ownershipBefore,
						placement: scope.placement,
						keep: plan.keep,
						// The nodes the unit rebuilds stay the nodes: a reference held to one still reaches the reloaded node, in lazy mode too.
						reuse: true,
						unitReload: true
					});
				} finally {
					wrapper.____slothletInternal.state.collisionMode = originalCollisionMode;
				}
				// A node that held a function and holds none now is a namespace (or an array): its proxy is the shell a fresh load
				// builds it on, since a proxy's callability cannot change (#1449).
				if (
					wrapper.____slothletInternal.isCallable &&
					!unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(wrapper.____slothletInternal.impl)
				) {
					wrapper.___downgradeToObjectProxy();
				}
			}
		}
		this._restoreCustomProperties(existing, customProps);
		pruneDeadLeafRefs(this.slothlet);
		pruneDeadFunctionNodes(this.slothlet);
		this.slothlet[GENERATION_REPLACED](moduleID);
	}

	/**
	 * Find all cache entries that need to be rebuilt for a given API path.
	 *
	 * Resolution order:
	 * 1. "." or "" or null → base module cache(s) (endpoint ".")
	 * 2. Exact endpoint match → that specific cache
	 * 3. Child caches → caches whose endpoint is under the given path
	 * 4. Ownership history → modules that registered the exact path
	 * 5. Parent cache → most specific cache whose scope covers the path
	 *
	 * @param {string} apiPath - The API path to find caches for
	 * @returns {string[]} Array of moduleIDs to reload
	 * @private
	 */
	_findAffectedCaches(apiPath) {
		return this._matchAffectedCaches(apiPath).ids;
	}

	/**
	 * {@link ApiManager#_findAffectedCaches}, with how the path matched: `by` is `"parent"` when the path lies inside one
	 * module (the module's scope covers it), and otherwise the path names a module's mount, mounts below it, or a path
	 * modules registered (`"base"`, `"exact"`, `"children"`, `"ownership"`, `"none"`).
	 * @param {string} apiPath - The API path to find caches for
	 * @returns {{ids: string[], by: string}} The moduleIDs to reload and how they matched.
	 * @private
	 */
	_matchAffectedCaches(apiPath) {
		const cacheManager = this.slothlet.handlers.apiCacheManager;
		// Without a cache manager there are no caches to reload.
		if (!cacheManager) return { ids: [], by: "none" };

		const allModuleIDs = cacheManager.getAllModuleIDs();

		// Base module reload: ".", "", or nullish
		if (apiPath === "." || apiPath === "" || apiPath == null) {
			const baseModules = [];
			for (let i = 0; i < allModuleIDs.length; i++) {
				const moduleID = allModuleIDs[i];
				const entry = cacheManager.get(moduleID);
				if (entry && entry.endpoint === ".") {
					listPush(baseModules, moduleID);
				}
			}
			return { ids: baseModules, by: "base" };
		}

		// 1. Exact endpoint match
		const exactMatches = [];
		for (let i = 0; i < allModuleIDs.length; i++) {
			const moduleID = allModuleIDs[i];
			const entry = cacheManager.get(moduleID);
			if (entry && entry.endpoint === apiPath) {
				listPush(exactMatches, moduleID);
			}
		}
		if (exactMatches.length > 0) return { ids: exactMatches, by: "exact" };

		// 2. Child caches (caches mounted under this path)
		const children = [];
		const pathPrefix = apiPath + ".";
		for (let i = 0; i < allModuleIDs.length; i++) {
			const moduleID = allModuleIDs[i];
			const entry = cacheManager.get(moduleID);
			if (typeof entry?.endpoint === "string" && StringMethods.startsWith(entry.endpoint, pathPrefix)) {
				listPush(children, moduleID);
			}
		}
		if (children.length > 0) return { ids: children, by: "children" };

		// 3. Ownership history (modules that registered this exact path)
		const ownership = this.slothlet.handlers.ownership;
		const history = ownership?.getPathHistory?.(apiPath);
		if (history && history.length > 0) {
			const owned = [];
			for (let i = 0; i < history.length; i++) {
				const { moduleID } = history[i];
				// A module in the history with no cache entry has nothing to rebuild.
				if (cacheManager.has(moduleID)) {
					listPush(owned, moduleID);
				}
			}
			// None of them cached: fall through to the parent cache.
			if (owned.length > 0) return { ids: owned, by: "ownership" };
		}

		// 4. Parent cache - most specific cache whose scope covers this path
		//    e.g., reload("math") finds the base module because math lives under ".";
		//    reload("custom.math") finds the "custom" cache because custom.math lives under "custom"
		let bestMatch = null;
		let bestLength = -1;
		for (let i = 0; i < allModuleIDs.length; i++) {
			const moduleID = allModuleIDs[i];
			const entry = cacheManager.get(moduleID);
			// A root-level add caches endpoint "", which no reloaded path sits under.
			if (!entry?.endpoint) continue;

			const ep = entry.endpoint;
			// Base module (endpoint ".") covers everything
			// Or the path starts with the cache endpoint prefix
			if (ep === "." || StringMethods.startsWith(apiPath, ep + ".")) {
				if (ep.length > bestLength) {
					bestLength = ep.length;
					bestMatch = moduleID;
				}
			}
		}
		if (bestMatch) return { ids: [bestMatch], by: "parent" };

		// No base module cached and no cache covering the path: nothing to reload.
		return { ids: [], by: "none" };
	}

	/**
	 * Carry what code wrote into an api tree at runtime (`self.x = …`, a member the host set on the api, a value written
	 * over a module's member) into a copy of the tree built from the same modules for a run (see `Slothlet#buildCopy`),
	 * which has only what loads and the replayed `add()` / `remove()` history. Walks the nodes both trees have; a lazy
	 * node the copied tree loaded is loaded in the copy first. A member a module created stays that module's in the copy.
	 * A plain object or array written at runtime is the same object in both trees, as a shallow copy shares it.
	 *
	 * With a run's snapshot (a copy built for a run that changes the tree it started on), what is carried is what the
	 * tree held as of the run's start (see `helpers/run-snapshot`): `fromRoot` is the root the run started on, a node the
	 * instance changed since is read from its version for the start, and a member a node of the copy took from a module's
	 * object that the instance changed since is written back as it was then.
	 *
	 * With an `outer` context (a copy built for a run nested in the run that owns the copied tree), what is carried is
	 * what that tree held as of the nested run's start on the owner's clock (#1281): a node of the tree itself is read
	 * from the version the owner saved for that start, and a member a node of the copy took from a module's object that
	 * the owner changed since is written back as it was then. The instance's nodes a borrowed key holds answer `snap` as
	 * above.
	 *
	 * @param {object|Function} fromRoot - The copied tree's root.
	 * @param {object|Function} toRoot - The copy's root (this api manager's tree).
	 * @param {object|null} fromOwnership - The copied tree's ownership records.
	 * @param {object|null} [snap=null] - The snapshot of the run the copy is built for, or null to carry what the tree holds now.
	 * @param {object|null} [builtinSnap=snap] - The snapshot of the run whose own copies of built-ins the copy holds: a
	 *   nested run's, or a run's whose copy carries what the tree holds now, so what its code changes in them stays in it.
	 * @param {{snap: object, owner: object, start: number}|null} [outer=null] - For a copy of a tree a run owns, built
	 *   for a run nested in it: the nested run's snapshot, the owner's, and the nested run's start on the owner's clock
	 *   (see `Slothlet#outerStartOf`).
	 * @returns {Promise<void>}
	 * @internal
	 */
	async carryRuntimeMembers(fromRoot, toRoot, fromOwnership, snap = null, builtinSnap = snap, outer = null) {
		const visited = new WeakSet();
		// What a node of a tree a run owns held as of the run nested in it (#1281): the version the owning run saved for
		// that run's start on it, read the way the run layer reads one (`outerTreeVersion` in
		// `handlers/unified-wrapper/run`). CURRENT while the node is as it was then; CURRENT too for a node of the
		// instance's tree (a borrowed key's, its own epoch), which `snap` answers as of the run's base.
		const outerVersion = (wrapper) => {
			if (outer === null) return CURRENT;
			const epoch = wrapper.____slothletInternal?.epoch;
			if (typeof epoch !== "number" || epoch >= 0) return CURRENT;
			const owner = this.slothlet._runTreeSnapshot?.(epoch) ?? null;
			if (owner === null || owner !== outer.owner) return CURRENT;
			return versionAt(owner, wrapper, outer.start);
		};
		// What a node of the copied tree held as of the run's start: its members then (by key, in their order), or null
		// while it is as it was then (and without a snapshot). A member saved as a module's object held it is the node
		// the tree holds for it now when that node fronts the same object, so the copy's node there is walked. A node of
		// the tree a run owns is answered from the owner's saved versions alone: the instance's do not hold it as the
		// tree does (a lazy node of a run's tree is checkpointed for the instance's runs when it loads, which holds what
		// the module held, not what the tree does).
		const startMembers = (wrapper) => {
			if (snap === null) return null;
			const epoch = wrapper.____slothletInternal?.epoch;
			let version;
			if (outer !== null && typeof epoch === "number" && epoch < 0) {
				const held = outerVersion(wrapper);
				if (held === CURRENT) return null;
				version = held;
			} else {
				version = nodeVersion(wrapper.____slothletInternal.proxy ?? wrapper, snap);
			}
			if (version === null) return null;
			const members = new Map();
			for (let index = 0, list = mapEntriesToArray(version.members); index < list.length; index++) {
				const key = list[index][0];
				const held = list[index][1];
				if (SetMethods.has(ComponentBase.INTERNAL_KEYS, key)) continue;
				// A member a getter or setter answers is carried as that accessor, and a data member as the node held it, under
				// a symbol key as under a string one and with the attributes it had, so the copy holds every member the
				// instance held when the run started (#1269). What the node leaves to be read live (a function's own
				// `length`, a module's own Proxy's members) is the copy's own.
				if (held.accessor !== undefined) {
					MapMethods.set(members, key, held.accessor);
					continue;
				}
				if (held.live === true) continue;
				let value = held.value;
				if (value !== null && (typeof value === "object" || typeof value === "function") && resolveWrapper(value) === null) {
					let live;
					try {
						live = wrapper[key];
					} catch {
						live = undefined;
					}
					if (sameSnapshotMember(live, value)) value = live;
				}
				MapMethods.set(members, key, { __proto__: null, ...held, value });
			}
			// An array's length as of the start, which its elements follow.
			const length = MapMethods.get(version.members, "length");
			if (Arrays.isArray(wrapper.____slothletInternal.impl) && length !== undefined && "value" in length)
				MapMethods.set(members, LENGTH_AT_START, length.value);
			return members;
		};
		// A built-in the copy shares with the instance (a `Map` a module exports, held by a node or fronted by one) is the
		// run's own copy of it, as the run read it before (see `builtinCopy` in helpers/run-snapshot): what the instance
		// changes in it after the start does not reach the run, and what the run changes stays in the run.
		const ownBuiltin = (target, key, value, path) => {
			if (builtinSnap === null || value === null || (typeof value !== "object" && typeof value !== "function")) return false;
			const builtin = builtinBehind(value);
			if (builtin === null) return false;
			write(target, key, builtinCopy(builtinSnap, builtin), path);
			return true;
		};
		const carryValue = (value) => {
			const wrapper = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
			// A node written at runtime is carried as what was written, for the copy to make its own node of.
			return wrapper !== null ? (wrapper.____impl ?? value) : value;
		};
		const createdBy = (path) => {
			// A member under a symbol key has no api path: no module is recorded as having created it.
			if (path === null) return null;
			return /* v8 ignore next */ fromOwnership?.creatorOf?.(path) ?? null;
		};
		// Who the tree carried from records as the member's owner: what stands there is that module's, its creation
		// record included, and the carry places the member with it, as the placing write does (#1736). The record a
		// member carried keeps is still its creator's (see `createdBy`).
		const ownerOf = (path) => (path === null ? null : (fromOwnership?.getCurrentOwner?.(path)?.moduleID ?? null));
		// Each member the value carried holds is recorded as the tree carried from records it. Where another module's
		// replace stands over the creation, the value is that module's: the creator is recorded for the member itself, and
		// what the value holds, member by member, for whoever owns each there.
		const recordCarried = (path, value) => {
			const creator = createdBy(path);
			const replaced = this.#replaceStandsAt(path, fromOwnership);
			const ownership = this.slothlet.handlers.ownership;
			if (creator !== null) this.recordCreated(splitText(path, "."), creator, replaced ? undefined : value, true);
			else {
				const owner = path === null ? null : (fromOwnership?.getCurrentOwner?.(path) ?? null);
				if (owner !== null && ownership.getCurrentOwner(path) === null)
					ownership.register({ moduleID: owner.moduleID, apiPath: path, value, source: owner.source, collisionMode: "merge" });
			}
			if (creator === null || !replaced || value === null || typeof value !== "object" || !this.#isPlainObject(value)) return;
			for (let index = 0, keys = Objects.keys(value); index < keys.length; index++) {
				const held = Reflect.getOwnPropertyDescriptor(value, keys[index]);
				if ("value" in held) recordCarried(`${path}.${keys[index]}`, held.value);
			}
		};
		const write = (target, key, value, path) => {
			const before = runtimeMemberState(target, key);
			try {
				frameworkWrite(target, () => this.placeAs(target, ownerOf(path), () => (target[key] = value)));
			} catch {
				return;
			}
			// What the build writes over what the modules built is the tree's state as the run read it (see
			// `carryRunChanges`), which a reload of the tree keeps (#1136): a write that changed the member is noted.
			if (runtimeMemberChanged(before, runtimeMemberState(target, key))) noteRuntimeWrite(target, key);
			recordCarried(path, value);
		};
		// Give a node of the copy the layer the node it copies holds as its impl; false where the copy's node is
		// no callable one to take it.
		const layOnCopy = (node, layer) => {
			const internal = node?.____slothletInternal ?? null;
			if (internal === null || !unifiedWrapperOwn.UnifiedWrapper._isCallableImpl(internal.impl)) return false;
			if (internal.impl !== layer) node.___adoptCallableImpl(layer, true, []);
			return true;
		};
		// A member carried as the node reports it (#1269): one writable, enumerable and configurable at once is written as
		// an assignment makes it; any other is defined with the attributes it had, which an assignment would not keep.
		const carryMember = (target, key, held, value, path) => {
			const accessor = isAccessor(held) ? held : null;
			// A composition layer the tree it copies holds behind a node — a merge-replace carry (#1732) or a
			// composed default — is that node's impl, not a member value. Written raw, the copy's member would
			// be the instance's layer itself, and a write made through the copy's tree would reach it past the
			// run's keeping (#1732). The node the copy holds at the key takes the layer as its impl, as an
			// add's merge lays it; one that fronts the layer already keeps it, and the member stays the node's
			// either way. A key the copy holds no callable node for is written as it is.
			if (accessor === null && isCompositionLayer(value)) {
				if (layOnCopy(Objects.hasOwn(target, key) ? resolveWrapper(target[key]) : null, value)) return;
			}
			const described =
				accessor === null && held !== undefined && held !== null && typeof held === "object" && "value" in held ? held : null;
			if (
				accessor === null &&
				(described === null || (described.enumerable !== false && described.writable !== false && described.configurable !== false))
			) {
				write(target, key, value, path);
				return;
			}
			const before = runtimeMemberState(target, key);
			// An accessor is carried as the accessor it is (its getter is not run for a value), the copy's own one of a
			// module's kept: the copy built it from the same module.
			if (accessor !== null && isAccessor(before)) return;
			const descriptor =
				accessor !== null
					? {
							__proto__: null,
							get: accessor.get,
							set: accessor.set,
							enumerable: accessor.enumerable === true,
							configurable: accessor.configurable !== false
						}
					: { __proto__: null, ...described, value };
			try {
				frameworkWrite(target, () => this.placeAs(target, ownerOf(path), () => Reflect.defineProperty(target, key, descriptor)));
			} catch {
				return;
			}
			if (accessor !== null) {
				if (runtimeMemberChanged(before, runtimeMemberState(target, key))) noteRuntimeWrite(target, key);
				// An accessor carried records its creator as a value carried does (see `createdBy`): the copy's registry
				// holds the member as its creator's, as the tree carried from does. Nothing is recorded for the accessor
				// object itself: its halves are not members of their own.
				const creator = createdBy(path);
				if (creator !== null) this.recordCreated(splitText(path, "."), creator, undefined, true);
				return;
			}
			if (runtimeMemberChanged(before, runtimeMemberState(target, key))) noteRuntimeWrite(target, key);
			recordCarried(path, value);
		};
		// The attributes a member of a node is carried with (#1269): the ones the snapshot holds, with `writable` as the
		// node reports it — `writable: false` on the node's own store is how it holds a member it takes a write for
		// (see `reportsWritable`), so only the node's own answer decides that one.
		const carriedDescriptor = (wrapper, key, held) => {
			return "value" in held && held.writable === false && held.configurable !== false
				? { __proto__: null, ...held, writable: reportsWritable(wrapper, key) }
				: held;
		};
		// The accessor a node holds for a member, as the code that defined it gave it (an adoption's rebinding undone), or
		// null for a data member or none. Read off the descriptor: nothing runs.
		const heldAccessor = (holder, key) => {
			let described;
			try {
				described = Reflect.getOwnPropertyDescriptor(holder, key);
			} catch {
				return null;
			}
			if (!isAccessor(described)) return null;
			return {
				__proto__: null,
				...originalAccessor(described),
				enumerable: described.enumerable === true,
				configurable: described.configurable !== false
			};
		};
		const isTreeNode = (value) => {
			if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
			const wrapper = resolveWrapper(value);
			return wrapper !== null && !wrapper.____slothletInternal?.userAssigned;
		};
		// A node no module mounted (an object or function the host set on the api, held as a node) is a runtime write: the
		// copy, built from the modules, has none of its own there, and takes what was written.
		const writtenNode = (value) => {
			const moduleID = resolveWrapper(value).____slothletInternal?.moduleID;
			return moduleID === null || moduleID === undefined;
		};
		// A node the copy, built from the modules, has none of its own for: one no module mounted, or one a module's code
		// created at runtime (`self.made = { … }`), which the copy's modules do not build either (#1269).
		const runtimeNode = (value, path) => writtenNode(value) || createdBy(path) !== null;
		// What such a node holds, as a value for the copy: the node keeps the members of an object it was given on itself
		// (its value is left without them), so a plain object or array is carried as one made of the node's members, the
		// nodes below it carried the same way. Anything else is carried as the node's value.
		const writtenValue = (wrapper, made = new Map()) => {
			const impl = wrapper.____impl;
			if (impl === null || typeof impl !== "object") return impl;
			const prototype = Reflect.getPrototypeOf(impl);
			const isArray = Arrays.isArray(impl);
			if (!isArray && prototype !== Objects.prototype && prototype !== null) return impl;
			if (MapMethods.has(made, wrapper)) return MapMethods.get(made, wrapper);
			const value = isArray ? [] : Objects.create(prototype);
			MapMethods.set(made, wrapper, value);
			const atStart = startMembers(wrapper);
			if (atStart !== null) {
				for (let index = 0, list = mapEntriesToArray(atStart); index < list.length; index++) {
					const key = list[index][0];
					if (key === LENGTH_AT_START) continue;
					const saved = list[index][1];
					if (isAccessor(saved)) {
						Reflect.defineProperty(value, key, {
							__proto__: null,
							get: saved.get,
							set: saved.set,
							enumerable: saved.enumerable === true,
							configurable: saved.configurable !== false
						});
						continue;
					}
					const member = saved.value;
					const child = member !== null && (typeof member === "object" || typeof member === "function") ? resolveWrapper(member) : null;
					value[key] = child === null ? member : writtenNode(member) ? writtenValue(child, made) : (child.____impl ?? member);
				}
				return value;
			}
			// Its enumerable members, under a symbol key as under a string one (#1269).
			const enumerableKeys = (object) =>
				filterList(Reflect.ownKeys(object), (key) => Reflect.getOwnPropertyDescriptor(object, key)?.enumerable === true);
			const keys = setFrom(enumerableKeys(impl));
			for (let index = 0, own = enumerableKeys(wrapper); index < own.length; index++)
				if (!SetMethods.has(ComponentBase.INTERNAL_KEYS, own[index]) && !isFrameworkReservedKey(own[index]))
					SetMethods.add(keys, own[index]);
			for (let index = 0, list = setToArray(keys); index < list.length; index++) {
				const key = list[index];
				// A getter or setter the node holds stays one on the value: reading it here would run it once and keep
				// what it answered then (#1273).
				const accessor = heldAccessor(Objects.hasOwn(wrapper, key) ? wrapper : impl, key);
				if (accessor !== null) {
					Reflect.defineProperty(value, key, { __proto__: null, ...accessor });
					continue;
				}
				let member;
				try {
					member = Objects.hasOwn(wrapper, key) ? wrapper[key] : impl[key];
				} catch {
					continue;
				}
				const child = member !== null && (typeof member === "object" || typeof member === "function") ? resolveWrapper(member) : null;
				value[key] = child === null ? member : writtenNode(member) ? writtenValue(child, made) : (child.____impl ?? member);
			}
			return value;
		};
		const walk = async (fromWrapper, toWrapper, path) => {
			if (WeakSetMethods.has(visited, fromWrapper)) return;
			WeakSetMethods.add(visited, fromWrapper);
			if (fromWrapper.____slothletInternal?.state?.materialized && !toWrapper.____slothletInternal?.state?.materialized) {
				await toWrapper.___materialize?.();
			}
			// A carried node's members are its impl's, not the wrapper's (#1732): the walk below reads the wrapper's.
			if (isCarryLayer(fromWrapper.____slothletInternal?.impl)) layOnCopy(toWrapper, fromWrapper.____slothletInternal.impl);
			// The members the tree's runtime changed travel with the tree it is copied from: the copy reads the tree's
			// state as of its start, and a reload of the copy keeps what it reads, this included (#1136). A member the
			// run's code assigned (a user assignment by key) keeps its standing too. The state each noted member was
			// built with travels with it, so a later write that puts it back takes the note off there too (#1132).
			const fromInternal = fromWrapper.____slothletInternal;
			for (let index = 0, keys = fromInternal?.runtimeKeys ? setToArray(fromInternal.runtimeKeys) : []; index < keys.length; index++) {
				SetMethods.add((toWrapper.____slothletInternal.runtimeKeys ??= new Set()), keys[index]);
				if (fromInternal.runtimeBuilt != null && MapMethods.has(fromInternal.runtimeBuilt, keys[index]))
					MapMethods.set(
						(toWrapper.____slothletInternal.runtimeBuilt ??= new Map()),
						keys[index],
						MapMethods.get(fromInternal.runtimeBuilt, keys[index])
					);
			}
			for (
				let index = 0, keys = fromInternal?.userAssignedKeys ? setToArray(fromInternal.userAssignedKeys) : [];
				index < keys.length;
				index++
			)
				SetMethods.add((toWrapper.____slothletInternal.userAssignedKeys ??= new Set()), keys[index]);
			const toProxy = toWrapper.____slothletInternal.proxy;
			const atStart = startMembers(fromWrapper);
			if (atStart !== null) {
				// An array the copy's node fronts holds as many elements as it did as of the run's start.
				if (MapMethods.has(atStart, LENGTH_AT_START)) {
					const length = MapMethods.get(atStart, LENGTH_AT_START);
					MapMethods.delete(atStart, LENGTH_AT_START);
					if (toProxy.length !== length) write(toProxy, "length", length, path === null ? null : path ? `${path}.length` : "length");
				}
				// A member the copy's node took from a module's object that it did not hold as of the run's start goes.
				for (let ofIndex = 0, keys = Objects.keys(toWrapper); ofIndex < keys.length; ofIndex++) {
					const key = keys[ofIndex];
					if (SetMethods.has(ComponentBase.INTERNAL_KEYS, key) || MapMethods.has(atStart, key)) continue;
					let toValue;
					try {
						toValue = toWrapper[key];
					} catch {
						continue;
					}
					if (isTreeNode(toValue) && !writtenNode(toValue)) continue;
					const before = runtimeMemberState(toProxy, key);
					try {
						frameworkWrite(toProxy, () => {
							delete toProxy[key];
						});
					} catch {
						// A member the copy holds fixed stays.
					}
					// The member's absence is the tree's as of the start, which a reload of the copy keeps (#1136).
					if (before !== null && runtimeMemberState(toProxy, key) === null)
						SetMethods.add((toWrapper.____slothletInternal.runtimeKeys ??= new Set()), key);
				}
			}
			for (
				let ofIndex = 0, keys = atStart === null ? Reflect.ownKeys(fromWrapper) : mapKeysToArray(atStart);
				ofIndex < keys.length;
				ofIndex++
			) {
				const key = keys[ofIndex];
				if (SetMethods.has(ComponentBase.INTERNAL_KEYS, key)) continue;
				let held;
				let fromValue;
				try {
					held = atStart === null ? Reflect.getOwnPropertyDescriptor(fromWrapper, key) : MapMethods.get(atStart, key);
					if (held === undefined || held === null) continue;
					// An accessor is carried as itself: its getter is not run for a value.
					fromValue = isAccessor(held) ? undefined : atStart === null ? fromWrapper[key] : held.value;
					held = carriedDescriptor(fromWrapper, key, held);
				} catch {
					continue;
				}
				// A member under a symbol key has no api path, nor does anything below it (see `createdBy`).
				const memberPath = path === null || typeof key !== "string" ? null : path ? `${path}.${key}` : key;
				if (isAccessor(held)) {
					carryMember(toProxy, key, held, undefined, memberPath);
					continue;
				}
				if (isTreeNode(fromValue)) {
					const toValue = toWrapper[key];
					if (ownBuiltin(toProxy, key, toValue, memberPath)) continue;
					if (isTreeNode(toValue)) await walk(resolveWrapper(fromValue), resolveWrapper(toValue), memberPath);
					else if (toValue === undefined && runtimeNode(fromValue, memberPath))
						write(toProxy, key, writtenValue(resolveWrapper(fromValue)), memberPath);
					continue;
				}
				if (Objects.hasOwn(toWrapper, key) && Objects.is(toWrapper[key], fromValue)) {
					ownBuiltin(toProxy, key, fromValue, memberPath);
					continue;
				}
				if (!ownBuiltin(toProxy, key, fromValue, memberPath)) carryMember(toProxy, key, held, carryValue(fromValue), memberPath);
			}
		};
		const toTarget = this.slothlet.boundApi ?? toRoot;
		// The root as of the run's start: the members it held then, when the instance changed it since (#1129); for a
		// tree a run owns, as of the run nested in it (#1281), from the owner's saved versions alone (see
		// `startMembers`).
		let rootAtStart = CURRENT;
		if (snap !== null) {
			const epoch = fromRoot.____slothletInternal?.epoch;
			rootAtStart =
				outer !== null && typeof epoch === "number" && epoch < 0 ? outerVersion(fromRoot) : versionAt(snap.instance, fromRoot, snap.base);
		}
		const rootFrom = rootAtStart === CURRENT ? fromRoot : rootAtStart;
		for (let ofIndex = 0, keys = Reflect.ownKeys(rootFrom); ofIndex < keys.length; ofIndex++) {
			const key = keys[ofIndex];
			if (isFrameworkReservedKey(key) || key === "slothlet" || key === "shutdown" || key === "destroy") continue;
			const memberPath = typeof key === "string" ? key : null;
			let held;
			let fromValue;
			try {
				held = Reflect.getOwnPropertyDescriptor(rootFrom, key);
				if (held === undefined) continue;
				// An accessor is carried as itself: its getter is not run for a value.
				fromValue = isAccessor(held) ? undefined : rootFrom[key];
			} catch {
				continue;
			}
			if (isAccessor(held)) {
				carryMember(toTarget, key, held, undefined, memberPath);
				continue;
			}
			if (isTreeNode(fromValue)) {
				const toValue = toRoot[key];
				if (ownBuiltin(toTarget, key, toValue, memberPath)) continue;
				if (isTreeNode(toValue)) await walk(resolveWrapper(fromValue), resolveWrapper(toValue), memberPath);
				else if (toValue === undefined && runtimeNode(fromValue, memberPath))
					write(toTarget, key, writtenValue(resolveWrapper(fromValue)), memberPath);
				continue;
			}
			if (Objects.hasOwn(toRoot, key) && Objects.is(toRoot[key], fromValue)) continue;
			carryMember(toTarget, key, held, carryValue(fromValue), memberPath);
		}
	}

	/**
	 * Write what a full-isolation run's `self` kept before the run had a tree of its own (see `makeRunSelf` in
	 * `handlers/unified-wrapper/run`), and what the run's changes made on the instance then (see `noteInstanceChange`
	 * there), into the tree built for the run, in the order the run made the changes, as
	 * {@link ApiManager#carryRuntimeMembers} carries what was written into a tree at runtime: each change was checked when
	 * the run made it, so it is made here as the framework's own write, a node written being carried as what was written
	 * for the copy to make its own node of. A member the run's module created is recorded as that module's.
	 *
	 * @param {RunWrite[]} log - The changes.
	 * @returns {void}
	 * @internal
	 */
	carryRunWrites(log) {
		const root = this.slothlet.boundApi;
		const carried = (value) => {
			const wrapper = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
			return wrapper !== null ? (wrapper.____impl ?? value) : value;
		};
		// A member the tree's runtime changed is noted for a reload to keep (#1132): the carry is the tree's own change,
		// and a framework write takes no note of itself (see `notingTrap` in `unified-wrapper/traps`). A write that left
		// the member as it was is not noted, and only the marks the write took are undone — ones the tree carried in stay.
		const noted = (node, key) => {
			const wrapper = resolveWrapper(node);
			return wrapper === null
				? null
				: {
						runtime:
							wrapper.____slothletInternal.runtimeKeys == null ? false : SetMethods.has(wrapper.____slothletInternal.runtimeKeys, key),
						assigned:
							wrapper.____slothletInternal.userAssignedKeys == null
								? false
								: SetMethods.has(wrapper.____slothletInternal.userAssignedKeys, key)
					};
		};
		const note = (node, key, had, changed) => {
			const wrapper = resolveWrapper(node);
			if (wrapper === null) return;
			const internal = wrapper.____slothletInternal;
			if (changed) {
				SetMethods.add((internal.runtimeKeys ??= new Set()), key);
				return;
			}
			if (had === null) return;
			had.runtime ? undefined : internal.runtimeKeys == null ? undefined : SetMethods.delete(internal.runtimeKeys, key);
			had.assigned ? undefined : internal.userAssignedKeys == null ? undefined : SetMethods.delete(internal.userAssignedKeys, key);
		};
		for (let ofIndex = 0; ofIndex < log.length; ofIndex++) {
			const entry = log[ofIndex];
			if (entry.prop === null) {
				// A change to the object at the path itself: a prototype given to it, or its closing. Made through the node as
				// the run's own change, so a node of the run's tree that shares a module's value with the instance takes the
				// prototype as its own and the instance's value keeps its own.
				let node = root;
				for (let step = 0; step < entry.parts.length && node !== null && node !== undefined; step++) node = node[entry.parts[step]];
				if (node === null || (typeof node !== "object" && typeof node !== "function")) continue;
				try {
					if (entry.op === "prototype") Reflect.setPrototypeOf(node, carried(entry.prototype));
					else Reflect.preventExtensions(node);
				} catch {
					// A change the run's tree refuses (a node it holds closed) leaves the node as it is.
				}
				continue;
			}
			const parts = concatLists(entry.parts, [entry.prop]);
			let parent;
			try {
				parent =
					entry.parts.length === 0
						? root
						: this.ensureParentPath(root, mapList(parts, String), { moduleID: entry.created ?? null, sourceFolder: null });
			} catch {
				continue;
			}
			const key = entry.prop;
			const before = runtimeMemberState(parent, key);
			const had = noted(parent, key);
			// What the replay places the write as: the module the run recorded as creating the member, or, for a write
			// over what stands (a replace transfers nothing), the owner the tree records for the member (#1736).
			const placed = entry.created ?? this.slothlet.handlers.ownership?.getCurrentOwner?.(ArrayMethods.join(parts, "."))?.moduleID ?? null;
			let value;
			try {
				frameworkWrite(parent, () =>
					// A set or define the run recorded a creation for records that one creation itself; the wrap inside
					// the write is told so its construction event registers nothing beside it (#1736).
					this.placeAs(
						parent,
						placed,
						() => {
							if (entry.op === "delete") {
								delete parent[key];
								return;
							}
							if (entry.op === "define") {
								const descriptor = { __proto__: null, ...entry.descriptor };
								if ("value" in descriptor) descriptor.value = value = carried(descriptor.value);
								Reflect.defineProperty(parent, key, descriptor);
								return;
							}
							value = carried(entry.value);
							parent[key] = value;
						},
						entry.created !== null && entry.created !== undefined && entry.op !== "delete"
					)
				);
			} catch {
				continue;
			}
			note(parent, key, had, runtimeMemberChanged(before, runtimeMemberState(parent, key)));
			// A delete the run made drops the record of a member created there, as one outside a run does. The replay
			// asks what the tree records, not the run's own record, which answers the member deleted (#1736). A delete
			// the run noted nothing recorded for (`created === null`, run.mjs markCreatedChanges) forgets the PATH: the
			// replay's own placement of the member it deletes would otherwise stand recorded as the holder module's
			// (#1736), and a member created anew in the run would answer that module instead of its creator.
			if (entry.op === "delete" && typeof key === "string") {
				if (entry.created === null) this.slothlet.handlers.ownership?.forgetPath(ArrayMethods.join(mapList(parts, String), "."));
				else this.forgetCreated(mapList(parts, String), true);
			}
			// What the run wrote is handed to the api as a value, unless it is a node: it is data, with everything in it (#1464).
			const original = entry.op === "define" ? entry.descriptor?.value : entry.value;
			if (
				entry.op !== "delete" &&
				original !== null &&
				(typeof original === "object" || typeof original === "function") &&
				resolveWrapper(original) === null
			) {
				const placed = Reflect.getOwnPropertyDescriptor(parent, key);
				const placedNode = placed !== undefined && "value" in placed ? resolveWrapper(placed.value) : null;
				if (placedNode !== null && !holdsHanded(placedNode.____slothletInternal)) {
					holdImpl(placedNode.____slothletInternal, placedNode.____slothletInternal.impl, handedNow(this.slothlet));
				}
			}
			if (entry.created && typeof key === "string") this.recordCreated(mapList(parts, String), entry.created, value);
		}
	}

	/**
	 * Collect user-set custom properties from a proxy/wrapper that are NOT in the fresh API.
	 * Custom properties are those set by the user at runtime (e.g., api.custom.testFlag = true)
	 * that should survive a selective reload.
	 * @param {Object} existingProxy - The existing proxy/wrapper to collect from
	 * @param {Object} freshApi - The fresh API from rebuild (keys to exclude)
	 * @param {?*} [previousHolder=null] - The reloading module's previous build at this node, the exact
	 *   record of what it contributed last time (see `#accessorWasOurs`). Null when unknown.
	 * @param {boolean} [carryAccessors=true] - Whether accessor members are stashed for the restore.
	 *   False when only the collected keys are read (#restoreInto).
	 * @returns {Object} Map of custom property names to their values
	 * @private
	 */
	_collectCustomProperties(existingProxy, freshApi, previousHolder = null, carryAccessors = true) {
		const customProps = {};
		// Accept both object and function wrappers (eager vs lazy mode).
		// No value, or a primitive, has no custom properties to carry.
		if (!existingProxy || (typeof existingProxy !== "object" && typeof existingProxy !== "function")) {
			return customProps;
		}

		const wrapper = resolveWrapper(existingProxy);
		// A value that is not a wrapper proxy has no wrapper members to read.
		if (!wrapper) {
			return customProps;
		}

		// Get keys from fresh API to know which are "API" keys vs "custom" keys
		// No fresh api means no api keys to tell custom members apart from.
		const freshKeys = setFrom(freshApi ? Objects.keys(freshApi) : []);

		// Every member on the wrapper, the framework's own left out (see `memberKeys`).
		const carry = (key, described) => {
			let carried = WeakMapMethods.get(COLLECTED_ACCESSORS, customProps);
			if (!carried) WeakMapMethods.set(COLLECTED_ACCESSORS, customProps, (carried = new Map()));
			MapMethods.set(carried, key, described);
		};
		for (let ofIndex = 0, ofList = memberKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			try {
				// An accessor member is the module's own, and is never read here: reading it runs module code.
				const described = Objects.getOwnPropertyDescriptor(wrapper, key);
				if (described === undefined) continue;
				// An enumerable string key is restored by assignment; a hidden or symbol-keyed member, and an
				// accessor, by its descriptor.
				const plain = typeof key === "string" && described.enumerable;
				const provided =
					SetMethods.has(freshKeys, key) || (!plain && !!freshApi && Reflect.getOwnPropertyDescriptor(freshApi, key) !== undefined);
				if (!("value" in described)) {
					// A member the reload's fresh content does not provide survives only through this carry,
					// so its accessor must survive with it (#2138): the descriptor is taken without a read and
					// the restore puts it back as an accessor. One the fresh content provides is left to that
					// content's own adoption, as before — and so is one the reloading module itself
					// contributed: its previous build at this node is the exact record of that, and the
					// accessor goes with the module's new file (see `#accessorWasOurs`). An enumerable one is
					// collected either way for a caller that reads only the collected keys.
					if (!provided && !(carryAccessors && this.#accessorWasOurs(previousHolder, key, described)) && (carryAccessors || plain))
						carry(key, described);
					continue;
				}
				// Read value from the descriptor's holder
				const val = wrapper[key];

				// Skip wrapper-type values (API-built, not user-set custom props) — but NOT a
				// user-assigned wrap-on-set override, which IS a custom property that merely got wrapped
				// for context / permission parity. Collecting it here is what lets a selective reload
				// preserve it verbatim instead of re-adopting the reloaded module's version (#329).
				if (val && (typeof val === "object" || typeof val === "function") && resolveWrapper(val)) {
					if (!resolveWrapper(val).____slothletInternal?.userAssigned) continue;
				}

				// A member the reloading module's own build put there is the file's to decide, not the carry's:
				// the reload answers each member against the fresh value, so one the fresh value no longer has
				// goes, and one it has takes the fresh value (#1427). A runtime write is not the build's value,
				// and the carry keeps it, as it keeps another module's member.
				if (this.#plainWasOurs(previousHolder, key, val)) continue;
				if (plain) customProps[key] = val;
				else if (!provided) carry(key, described);
			} catch {
				// Skip properties that throw on access
			}
		}

		return customProps;
	}

	/**
	 * The reloading module's previous build at `previousApi[key]`, read without running anything: the
	 * node is taken by descriptor, so a leaf accessor the previous build held where a namespace now
	 * sits is never invoked. Undefined when the previous build held nothing there, or a leaf.
	 * @param {?*} previousApi - The module's previous build at the parent node.
	 * @param {string|symbol} key - The child key.
	 * @returns {*} The previous build's node at the child path.
	 * @private
	 */
	#previousBuildAt(previousApi, key) {
		if (!previousApi || (typeof previousApi !== "object" && typeof previousApi !== "function")) {
			return undefined;
		}
		const described = Reflect.getOwnPropertyDescriptor(previousApi, key);
		return described && "value" in described ? described.value : undefined;
	}

	/**
	 * Whether an accessor on a node being reloaded is the reloading module's own, read from its
	 * previous build at that node (`previousHolder`). The record is exact because a node's impl holds
	 * the accessor descriptors its own build exported — adoption moves data members off the impl and
	 * leaves accessors on it — while a member another module merged onto the node is written at the
	 * wrapper and never enters the impl. So a key the record does not hold, or holds as a data value,
	 * is an accessor a module not being reloaded contributed and the carry must keep; a key the
	 * record holds as an accessor is the reloading module's own when its halves are the same
	 * functions the record holds, and goes with the module's new file.
	 * @param {?*} previousHolder - The module's previous build at this node, or null when unknown.
	 * @param {string|symbol} key - The member key.
	 * @param {Object} described - The live accessor descriptor.
	 * @returns {boolean} Whether the reloading module contributed this accessor.
	 * @private
	 */
	#accessorWasOurs(previousHolder, key, described) {
		if (!previousHolder || (typeof previousHolder !== "object" && typeof previousHolder !== "function")) {
			return false;
		}
		const holder = resolveWrapper(previousHolder) ?? previousHolder;
		const impl = holder?.____slothletInternal?.impl ?? holder;
		if (!impl || (typeof impl !== "object" && typeof impl !== "function")) {
			return false;
		}
		const previous = Reflect.getOwnPropertyDescriptor(impl, key);
		if (previous === undefined || "value" in previous) {
			return false;
		}
		const live = originalAccessor(described);
		const recorded = originalAccessor(previous);
		return (live.get ?? null) === (recorded.get ?? null) && (live.set ?? null) === (recorded.set ?? null);
	}

	/**
	 * Whether a plain member on a node being reloaded is the reloading module's own, so the carry must
	 * not put it back over what the file says now (#1427). Read from the module's previous build at that
	 * node (`previousHolder`): its impl holds the members that stay on it, and its note the bare values
	 * adoption took off it (`___builtMember`).
	 * @param {?*} previousHolder - The module's previous build at this node, or null when unknown.
	 * @param {string|symbol} key - The member key.
	 * @param {*} value - The value the node holds.
	 * @returns {boolean} Whether the reloading module contributed this member as data.
	 * @private
	 */
	#plainWasOurs(previousHolder, key, value) {
		if (!previousHolder || (typeof previousHolder !== "object" && typeof previousHolder !== "function")) {
			return false;
		}
		if (resolveWrapper(previousHolder)?.___builtMember(key, value)) return true;
		const holder = resolveWrapper(previousHolder) ?? previousHolder;
		const impl = holder?.____slothletInternal?.impl ?? holder;
		if (!impl || (typeof impl !== "object" && typeof impl !== "function")) {
			return false;
		}
		const previous = Reflect.getOwnPropertyDescriptor(impl, key);
		return previous !== undefined && "value" in previous;
	}

	/**
	 * Whether a mount with a self-named entry is that entry's own node (with the other entries on it as members), not a
	 * namespace the entry's members are hoisted into: it is when the entry is alone, and when it has no member to hoist and
	 * is not a primitive, which holds no members (#1053).
	 * @param {object} dupWrapper - The self-named entry's raw wrapper.
	 * @param {boolean} hasSiblings - Whether the mount has other entries.
	 * @returns {boolean} Whether the entry's node is what stands on the mount.
	 * @private
	 */
	#mountsSelfNamed(dupWrapper, hasSiblings) {
		if (!hasSiblings) return true;
		if (this.#isPrimitiveEntry(dupWrapper.____slothletInternal.impl)) return false;
		return filterList(Objects.keys(dupWrapper), (k) => !isFrameworkReservedKey(k)).length === 0;
	}

	/**
	 * Whether a self-named entry's value is a primitive or `null`.
	 * @param {*} impl - The entry's value.
	 * @returns {boolean} Whether it holds no members.
	 * @private
	 */
	#isPrimitiveEntry(impl) {
		return impl === null || (typeof impl !== "object" && typeof impl !== "function" && impl !== undefined);
	}

	/**
	 * A mount whose self-named entry is a primitive, which can't carry the other entries as members: it is held under
	 * `default` beside them, as the same folder in the base holds it (#1053).
	 * @param {*} value - The entry's value.
	 * @param {object} built - The mount as built.
	 * @param {string} entryKey - The self-named entry's key.
	 * @returns {object} The mount.
	 * @private
	 */
	#primitiveMount(value, built, entryKey) {
		const held = { default: value };
		for (let ofIndex = 0, ofList = Objects.keys(built); ofIndex < ofList.length; ofIndex++) {
			const k = ofList[ofIndex];
			if (k !== entryKey) held[k] = built[k];
		}
		return held;
	}

	/**
	 * The nodes a set of runtime writes holds (see `___runtimeWrites` in `unified-wrapper/materialize`), which are written
	 * values and keep answering as themselves when the node they were written on is replaced.
	 * @param {?{own: Map<string|symbol, PropertyDescriptor>, children: Map<string|symbol, object>}} writes - The writes.
	 * @param {Set<object>} [nodes] - The nodes found so far.
	 * @returns {Set<object>} The raw wrappers written.
	 * @private
	 */
	#writtenNodes(writes, nodes = new Set()) {
		if (writes === null) return nodes;
		for (const ofEntry of mapEntries(writes.own)) {
			const node = resolveWrapper(ofEntry[1].value);
			if (node !== null) SetMethods.add(nodes, node);
		}
		for (const ofEntry of mapEntries(writes.children)) this.#writtenNodes(ofEntry[1], nodes);
		return nodes;
	}

	/**
	 * Restore previously collected custom properties onto a proxy/wrapper after reload.
	 * @param {Object} proxy - The proxy to restore properties onto
	 * @param {Object} customProps - Map of property names to values from _collectCustomProperties
	 * @private
	 */
	_restoreCustomProperties(proxy, customProps) {
		// Nothing to write into, or no property map to write: nothing to restore.
		if (!proxy || !customProps || typeof customProps !== "object") {
			return;
		}

		for (let ofIndex = 0, ofList = Objects.entries(customProps); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				key = ofEntry[0],
				value = ofEntry[1];
			try {
				frameworkWrite(proxy, () => {
					proxy[key] = value;
				});
			} catch {
				// Skip properties that can't be set
			}
		}
		// The members the collect took by descriptor (accessors (#2138), and hidden or symbol-keyed ones) go back
		// as they were: defined with their own descriptor, never read, so an accessor keeps answering through
		// its getter after the reload.
		const carried = WeakMapMethods.get(COLLECTED_ACCESSORS, customProps);
		if (!carried) return;
		for (const ofEntry of mapEntries(carried)) {
			const key = ofEntry[0],
				described = ofEntry[1];
			try {
				frameworkWrite(proxy, () => {
					Objects.defineProperty(proxy, key, { __proto__: null, ...described });
				});
			} catch {
				// Skip properties that can't be set
			}
		}
		// The stash is keyed by this carry object and is dead once the restore is done.
		WeakMapMethods.delete(COLLECTED_ACCESSORS, customProps);
	}

	/**
	 * Whether a module added before the one reloading contributes the node at a path, the one reloading having been
	 * merged onto it.
	 * @param {string} apiPath - The node's api path.
	 * @param {string} moduleID - The module reloading.
	 * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} ownershipBefore - Ownership stacks from before
	 *   the rebuild.
	 * @returns {boolean} False when unknown.
	 * @private
	 */
	#addedLater(apiPath, moduleID, ownershipBefore) {
		const added = this.#addOrder(moduleID);
		return ArrayMethods.some(
			this.#historyAt(apiPath, ownershipBefore),
			(entry) => entry.moduleID !== moduleID && this.#addOrder(entry.moduleID) < added
		);
	}

	/**
	 * The ownership records of a path as they stood before the rebuild.
	 * @param {string} apiPath - The path.
	 * @param {?Map<string, Array<{entry: Object}>>} ownershipBefore - Ownership stacks from before the rebuild.
	 * @returns {Object[]} The records.
	 * @private
	 */
	#historyAt(apiPath, ownershipBefore) {
		const prior = ownershipBefore == null ? undefined : MapMethods.get(ownershipBefore, apiPath);
		return prior ? mapList(prior, ({ entry }) => entry) : (this.slothlet.handlers.ownership?.getPathHistory(apiPath) ?? []);
	}

	/**
	 * Whether a module is alone at a mount: no other module is recorded there or mounted below it, none has a member in what
	 * stands there, and the host wrote no value over it.
	 * @param {?object} node - The raw wrapper standing at the mount, or null.
	 * @param {string} endpoint - The mount's path.
	 * @param {string} moduleID - The module.
	 * @param {?Map<string, Array<{entry: Object}>>} ownershipBefore - Ownership stacks from before the rebuild.
	 * @param {?{held: Set<string>, mounts: string[]}} placement - Other modules' mounts (from `_foreignPlacement`).
	 * @returns {boolean} Whether it is.
	 * @private
	 */
	#aloneAt(node, endpoint, moduleID, ownershipBefore, placement) {
		if (ArrayMethods.some(this.#historyAt(endpoint, ownershipBefore), (entry) => entry.moduleID !== moduleID)) return false;
		if (node === null) return !this.#hostsForeignMount(endpoint, placement);
		if (node.____slothletInternal.userAssigned) return false;
		return this._rootKeyContribution(node, endpoint, setFrom([moduleID]), ownershipBefore, placement) === "own";
	}

	/**
	 * Whether a module outside the reload cycle is mounted somewhere below a path.
	 * @param {string} apiPath - The path.
	 * @param {?{mounts: string[]}} placement - Other modules' mounts (from `_foreignPlacement`).
	 * @returns {boolean} Whether one is.
	 * @private
	 */
	#hostsForeignMount(apiPath, placement) {
		return placement != null && ArrayMethods.some(placement.mounts, (mount) => StringMethods.startsWith(mount, `${apiPath}.`));
	}

	/**
	 * A module's place in the order the modules were added; the base, which no add records, comes before them all.
	 * @param {string} moduleID - The module.
	 * @returns {number} Its index in the add history, or -1.
	 * @private
	 */
	#addOrder(moduleID) {
		return ArrayMethods.findIndex(this.state.addHistory, (entry) => entry.moduleID === moduleID);
	}

	/**
	 * Apply one module's rebuilt contribution to a namespace wrapper during a reload, rebuilding only
	 * the modules in the reload cycle (#525).
	 *
	 * @description
	 * A namespace can be shared: modules added at the same apiPath (and the module that already owned
	 * it) each contribute children to it. A forced replace would clear all of them, so first the
	 * children are split by contributor (see `_partitionNamespaceChildren`):
	 * - a child only modules outside the cycle contribute is set aside and put back untouched (same
	 *   wrapper reference);
	 * - a subfolder both sides contribute to is set aside too, then rebuilt the same way one level
	 *   down, so the cycle's changes inside it apply and the other modules' children there stay;
	 * - everything else is the cycle's own and is rebuilt by the replace.
	 * The rebuilt children are attributed to `moduleID`, whichever module created the namespace.
	 * A callable namespace keeps its function when that function is another module's — whichever module
	 * supplied it, the one that created the namespace or a later add that merged it in (#533).
	 * @param {object} wrapper - The raw namespace wrapper receiving the rebuilt contribution.
	 * @param {string} apiPath - The namespace's api path.
	 * @param {*} implForReload - The module's rebuilt contribution at this level.
	 * @param {string} moduleID - The module being restored.
	 * @param {object} scope - Reload scope.
	 * @param {boolean} scope.forceReplace - Whether this level is replaced (else merged).
	 * @param {Set<string>} scope.reloadGroup - Every moduleID rebuilt at this endpoint in this cycle.
	 * @param {*} scope.previousApi - The module's contribution at this level before the reload. Its
	 *   descriptors are the exact record of what the module contributed here, which the accessor
	 *   carry reads to skip members the module's own new file dropped (#2138).
	 * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} scope.ownershipBefore - Ownership
	 *   stacks from before the rebuild (null when ownership tracking is off).
	 * @param {{ held: Set<string>, mounts: string[] }} [scope.placement] - Other modules' mounts, and the ones that replaced what was there
	 *   (from `_foreignPlacement`).
	 * @param {Set<string>|null} [scope.keep] - Keys of this level a reload of a path does not rebuild (#1449): set aside whole.
	 * @param {boolean} [scope.reuse=false] - Reuse the child nodes already there, in lazy mode too (a reload of a path, #1449).
	 * @param {boolean} [scope.unitReload=false] - True for a reload of a path: a node of a file it no longer finds is taken off as a removal.
	 * @returns {Promise<void>}
	 * @private
	 */
	async _applyScopedImpl(
		wrapper,
		apiPath,
		implForReload,
		moduleID,
		{ forceReplace, reloadGroup, previousApi, ownershipBefore, placement, keep = null, reuse = false, unitReload = false }
	) {
		// Another module replaced this whole namespace (forceOverwrite / a "replace" add) and still holds it:
		// the reloaded module's content here stays shadowed, exactly as that add left it (#530).
		if (placement == null ? undefined : SetMethods.has(placement.held, apiPath)) return false;
		const split = forceReplace ? this._partitionNamespaceChildren(wrapper, apiPath, reloadGroup, ownershipBefore, placement, keep) : null;
		const freshContribution = implForReload;
		// A callable impl keeps its own properties and is applied as built; an object impl drops the
		// keys set aside (a lone value, null included, comes only for a path no other module holds, so neither filter reads it).
		// An add merges only the enumerable string keys of a later module onto the node, so a reload of one puts no other
		// member there than the node holds.
		const unmerged =
			typeof implForReload === "object" && this.#addedLater(apiPath, moduleID, ownershipBefore)
				? filterList(
						memberKeys(implForReload),
						(k) => !(typeof k === "string" && Objects.getOwnPropertyDescriptor(implForReload, k).enumerable) && !Objects.hasOwn(wrapper, k)
					)
				: [];
		const setsAside = !!split && (MapMethods.size(split.foreign) > 0 || MapMethods.size(split.shared) > 0);
		if ((setsAside || unmerged.length > 0) && typeof implForReload === "object") {
			const withoutSetAside = {};
			for (let ofIndex = 0, ofList = memberKeys(implForReload); ofIndex < ofList.length; ofIndex++) {
				const k = ofList[ofIndex];
				const setAside = !!split && (MapMethods.has(split.foreign, k) || MapMethods.has(split.shared, k));
				if (!setAside && !ArrayMethods.includes(unmerged, k))
					unifiedWrapperOwn.UnifiedWrapper._placeMember(
						withoutSetAside,
						k,
						Objects.getOwnPropertyDescriptor(implForReload, k),
						implForReload
					);
			}
			implForReload = withoutSetAside;
		}

		// Recursively extract full impls from any child wrapper proxies with depleted ____impl.
		// This handles the common case where freshApi is a function (no ___getState) but
		// its enumerable properties are wrapper proxies from eager rebuild.
		// IMPORTANT: Only extract from MATERIALIZED wrappers (eager mode). Unmaterialized
		// lazy wrappers should be preserved as-is so ___adoptImplChildren can call
		// ___resetLazy with the fresh materializeFunc.
		// A function impl (a default-export leaf) is replaced whole.
		if (implForReload && typeof implForReload === "object") {
			for (let ofIndex = 0, ofList = Objects.keys(implForReload); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				// A member the module holds through an accessor is no rebuilt child: it is left for the adoption, unread (#1469).
				const held = Reflect.getOwnPropertyDescriptor(implForReload, key);
				if (!("value" in held)) continue;
				const val = held.value;
				if (resolveWrapper(val) !== null) {
					const childWrapper = resolveWrapper(val);
					if (childWrapper.____slothletInternal.state.materialized) {
						implForReload[key] = unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(childWrapper, null, null, true);
						// The rebuilt child's place is kept by the node already there; the rebuilt wrapper — and
						// everything below it that the extraction took — is off the tree from here on, so its
						// file-index references go now, before the adoption reads the extracted impl (#1236).
						dropLeafFileRefsSubtree(childWrapper);
						// The unwrapped impl no longer says which file it came from (a lazy build does not tag it), so
						// the adopting wrapper would give the child its own folder; the child keeps its file here.
						const childFile = childWrapper.____slothletInternal.filePath;
						if (childFile) {
							if (!Objects.hasOwn(implForReload, "____childFilePaths")) {
								Objects.defineProperty(implForReload, "____childFilePaths", {
									__proto__: null,
									value: {},
									enumerable: false,
									configurable: true,
									writable: true
								});
							}
							implForReload.____childFilePaths[key] ??= childFile;
						}
					}
				}
			}
		}

		const previousImpl = wrapper.____slothletInternal.impl;
		const keepForeignCallable =
			typeof previousImpl === "function" && typeof implForReload !== "function" && typeof previousApi !== "function";
		// An adoption the marker records stands for the impl being put back below, so it is captured before the
		// reload's set drops it and restored with the impl (the set's own clear drops what the node held, #1159).
		const adoptedCallableBefore = wrapper.____slothletInternal.adoptedCallableFrom;
		// A function the api was handed stays handed when it is put back (#1464).
		const handedBefore = holdsHanded(wrapper.____slothletInternal) ? wrapper.____slothletInternal.handed : null;

		// A node a merge-replace carries the host's members on (#1732) no longer holds the host's value: the
		// module's function took the slot. The reload re-applies the module's function and the carry runs again
		// from the host's pinned value.
		const carriedReset = carriedCallableImpl(previousImpl, implForReload);
		// Only the module that supplies the node's function resets it; a reload of another module of the
		// path leaves the node as it stands.
		// The adopt reads its reload answer to take off what the fresh impl does not have, as a module reload's set
		// always did: a unit reload carries that in unitReload, and every other reload here carries it in forceReplace
		// — either one means the fresh impl is the node's whole answer, so a member it lacks goes.
		if (!carriedReset) wrapper.___setImpl(implForReload, moduleID, reuse, true, unitReload || forceReplace);
		else if (this.slothlet.handlers.ownership?.suppliesValue(wrapper.____slothletInternal.apiPath, moduleID) ?? true)
			wrapper.___resetCarry(implForReload, moduleID, false, true);

		if (split && MapMethods.size(split.foreign) + MapMethods.size(split.shared) > 0) this._reattachSetAsideChildren(wrapper, split);
		if (keepForeignCallable) {
			holdImpl(wrapper.____slothletInternal, previousImpl, handedBefore);
			wrapper.____slothletInternal.adoptedCallableFrom = adoptedCallableBefore;
		}

		// Rebuild each subfolder both sides contribute to, one level down.
		for (const ofEntry of mapEntries(split?.shared)) {
			const key = ofEntry[0],
				descriptor = ofEntry[1];
			const child = resolveWrapper(descriptor.value);
			const freshChild = await this._namespaceImplOf(freshContribution?.[key]);
			// The previous build's child at this path is the exact record of what this module contributed
			// here (#2138), callable or not: the shared loop reads it for the accessor carry, and the
			// callable branch inside still gates on the child's own impl first.
			const previousChild = this.#previousBuildAt(previousApi, key);
			const customProps = this._collectCustomProperties(descriptor.value, freshChild, previousChild);
			let childCarriedReset = await this._applyScopedImpl(child, `${apiPath}.${String(key)}`, freshChild, moduleID, {
				forceReplace: true,
				reloadGroup,
				previousApi: previousChild,
				ownershipBefore,
				placement
			});
			if (!childCarriedReset) this._restoreCustomProperties(descriptor.value, customProps);
		}
		return carriedReset;
	}

	/**
	 * The impl to rebuild a shared subfolder from: the module's rebuilt node at that path, as a plain
	 * object of its children (or its function, for a callable node). A lazy node is materialized
	 * first; a module that no longer contributes there yields an empty object (#525).
	 * @param {*} node - The rebuilt module's value at the subfolder's path, if any.
	 * @returns {Promise<*>} The impl to apply.
	 * @private
	 */
	async _namespaceImplOf(node) {
		const nodeWrapper = resolveWrapper(node);
		if (!nodeWrapper) return node ?? {};
		if (nodeWrapper.____slothletInternal.mode === "lazy" && !nodeWrapper.____slothletInternal.state.materialized) {
			await nodeWrapper.___materialize();
		}
		const impl = nodeWrapper.____slothletInternal.impl;
		if (typeof impl === "function") return impl;
		const children = {};
		for (let ofIndex = 0, ofList = memberKeys(nodeWrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const described = Objects.getOwnPropertyDescriptor(nodeWrapper, key);
			if (typeof key === "string" && described.enumerable) {
				children[key] = nodeWrapper[key];
				continue;
			}
			// A hidden or symbol-keyed member is held as the node holds it, unread.
			Objects.defineProperty(children, key, described);
		}
		return children;
	}

	/**
	 * Where modules outside a reload cycle are mounted, and which of those mounts replaced what was
	 * there and still hold it (#530).
	 * @param {Set<string>} reloadGroup - moduleIDs rebuilt in this reload cycle.
	 * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} ownershipBefore - Ownership stacks
	 *   from before the rebuild (null when ownership tracking is off).
	 * @returns {{ held: Set<string>, mounts: string[] }} `mounts`: every other module's endpoint.
	 *   `held`: the endpoints another module was added at under "replace" (forceOverwrite included) and
	 *   still owns.
	 * @private
	 *
	 * @description
	 * A "replace" add swaps the whole subtree at its endpoint: the incoming module's content is what is
	 * live there and the overwritten module's members under it are shadowed off the surface. A reload
	 * of the overwritten module must leave that outcome alone. Whether the overwriting module still
	 * holds its endpoint is read from the ownership record's owner there (as it stood before the
	 * rebuild); with ownership tracking off, from add order — no later "replace" add from the cycle
	 * covering it.
	 */
	_foreignPlacement(reloadGroup, ownershipBefore) {
		const ownership = this.slothlet.handlers.ownership;
		const cacheManager = this.slothlet.handlers.apiCacheManager;
		const addOrder = (id) => this.#addOrder(id);
		const covers = (outer, inner) => outer === "." || inner === outer || StringMethods.startsWith(inner, `${outer}.`);
		const held = new Set();
		const mounts = [];
		for (let ofIndex = 0, ofList = cacheManager.getAllModuleIDs(); ofIndex < ofList.length; ofIndex++) {
			const id = ofList[ofIndex];
			if (SetMethods.has(reloadGroup, id)) continue;
			const entry = cacheManager.get(id);
			listPush(mounts, entry.endpoint);
			if (entry.collisionMode !== "replace") continue;
			if (ownership) {
				const prior = ownershipBefore == null ? undefined : MapMethods.get(ownershipBefore, entry.endpoint);
				const owner = prior ? ownership.snapshotOwner(prior) : ownership.getCurrentOwner(entry.endpoint)?.moduleID;
				if (owner === id) SetMethods.add(held, entry.endpoint);
				continue;
			}
			const retaken = ArrayMethods.some(setToArray(reloadGroup), (groupID) => {
				const groupEntry = cacheManager.get(groupID);
				return groupEntry?.collisionMode === "replace" && covers(groupEntry.endpoint, entry.endpoint) && addOrder(groupID) > addOrder(id);
			});
			if (!retaken) SetMethods.add(held, entry.endpoint);
		}
		return { held, mounts };
	}

	/**
	 * Give the members a "replace" add shadowed off a module's mount this reload's code, so removing the
	 * overwriting module later re-attaches the module's current code rather than its code from before
	 * the reload (#530). A shadowed member the rebuilt module no longer exports is dropped.
	 * @param {string} moduleID - The reloaded module.
	 * @param {string} endpoint - Its mount path.
	 * @param {*} freshApi - Its rebuilt api.
	 * @returns {Promise<void>}
	 * @private
	 */
	async _refreshReplaceShadows(moduleID, endpoint, freshApi) {
		for (const ofEntry of mapEntries(this.state.replaceShadows)) {
			const overwriter = ofEntry[0],
				shadows = ofEntry[1];
			const kept = [];
			for (let ofIndex = 0, ofList = shadows; ofIndex < ofList.length; ofIndex++) {
				const shadow = ofList[ofIndex];
				const containerPath = shadow.container.____slothletInternal.apiPath;
				const shadowPath = `${containerPath}.${shadow.key}`;
				// The base (".") and an add at the api root ("") are mounted over the whole api.
				const wholeApi = endpoint === "." || endpoint === "";
				const inMount = wholeApi || StringMethods.startsWith(shadowPath, `${endpoint}.`);
				if (shadow.ownerModuleID !== moduleID || !inMount) {
					listPush(kept, shadow);
					continue;
				}
				// Find the rebuilt value at the shadowed member's path, relative to the mount.
				let fresh = freshApi;
				for (
					let ofIndex = 0, ofList = splitText(wholeApi ? shadowPath : StringMethods.slice(shadowPath, endpoint.length + 1), ".");
					ofIndex < ofList.length;
					ofIndex++
				) {
					const part = ofList[ofIndex];
					const node = await this._namespaceImplOf(fresh);
					fresh = node === null || node === undefined ? undefined : node[part];
					if (fresh === undefined) break;
				}
				if (fresh === undefined) continue;
				const child = resolveWrapper(shadow.child);
				const freshWrapper = resolveWrapper(fresh);
				if (freshWrapper?.____slothletInternal.mode === "lazy" && !freshWrapper.____slothletInternal.state.materialized) {
					child.___resetLazy(
						freshWrapper.____slothletInternal.materializeFunc,
						freshWrapper.____slothletInternal.memberNames,
						freshWrapper.____slothletInternal.entryFolders,
						freshWrapper.____slothletInternal.soleEntry,
						freshWrapper.____slothletInternal.selfFile,
						freshWrapper.____slothletInternal.joinedFile
					);
					// The shadowed member now loads through the rebuilt folder's loader, so the rebuilt folder is
					// dropped. Invalidate it, as the root reload path does: it stops counting toward the
					// materialization total, and a load it already started never applies (#588).
					freshWrapper.___invalidate();
				} else {
					child.___setImpl(
						freshWrapper ? unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(freshWrapper, null, null, true) : fresh,
						moduleID,
						false,
						true,
						true
					);
					// The rebuilt wrapper the extraction took the impl from is off the tree from here on (#1236).
					if (freshWrapper) dropLeafFileRefsSubtree(freshWrapper);
				}
				// Still hidden: the wrappers the refresh gave it count no more than the ones it replaced.
				this._setShadowParked(shadow.child, true);
				listPush(kept, shadow);
			}
			MapMethods.set(this.state.replaceShadows, overwriter, kept);
		}
	}

	/**
	 * Split a namespace's children by who contributes them, for a forced replace that rebuilds only
	 * the modules in `reloadGroup`, and set aside every child the replace must not rebuild (#525).
	 * Contributors come from the ownership stack at `<apiPath>.<key>` as it stood before the rebuild (the
	 * live stack for a path that had none), or the child wrapper's own moduleID when ownership tracking
	 * is off. User-assigned overrides and plain values are left in
	 * place: the runtime-write record carries those across the reload.
	 * @param {object} wrapper - The raw namespace wrapper about to receive the rebuilt impl.
	 * @param {string} apiPath - The namespace's api path.
	 * @param {Set<string>} reloadGroup - moduleIDs being rebuilt at this endpoint in this cycle.
	 * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} ownershipBefore - Ownership stacks
	 *   from before the rebuild.
	 * @param {Set<string>|null} [keep=null] - Keys a unit reload does not rebuild (#1449): set aside whole.
	 * @param {{ held: Set<string>, mounts: string[] }} [placement] - Other modules' mounts, and the ones that replaced what was there. A
	 *   child another module replaced is kept whole; a child with another module mounted inside it is
	 *   rebuilt level by level (#530).
	 * @returns {{ foreign: Map<string, PropertyDescriptor>, shared: Map<string, PropertyDescriptor>, keyOrder: string[] }}
	 *   Children only other modules contribute (`foreign`), subfolders both sides contribute to
	 *   (`shared`), and the namespace's key order before they were set aside.
	 * @private
	 */
	_partitionNamespaceChildren(wrapper, apiPath, reloadGroup, ownershipBefore, placement, keep = null) {
		const foreign = new Map();
		const shared = new Map();
		const ownership = this.slothlet.handlers.ownership;
		const keyOrder = memberKeys(wrapper);
		for (let ofIndex = 0, ofList = keyOrder; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			// Read the descriptor, not the property: a getter-backed child is not a module child and
			// resolves to no wrapper here, so it stays where it is.
			const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
			const child = resolveWrapper(descriptor.value);
			if (!child || child.____slothletInternal.userAssigned) continue;
			// A unit reload leaves the folders it did not rebuild as they are (#1449).
			if (keep !== null && SetMethods.has(keep, key)) {
				MapMethods.set(foreign, key, descriptor);
				Reflect.deleteProperty(wrapper, key);
				continue;
			}
			const childPath = `${apiPath}.${String(key)}`;
			if (placement == null ? undefined : SetMethods.has(placement.held, childPath)) {
				// Another module replaced this child and still holds it: keep its content as that add left it.
				MapMethods.set(foreign, key, descriptor);
				Reflect.deleteProperty(wrapper, key);
				continue;
			}
			const prior = ownershipBefore == null ? undefined : MapMethods.get(ownershipBefore, childPath);
			const history = this.#historyAt(childPath, ownershipBefore);
			// A node a module's code created belongs to no file the cycle rebuilds, whoever that module is.
			if (ownership?.standingEntry?.(history)?.source === CREATED_SOURCE) {
				MapMethods.set(foreign, key, descriptor);
				Reflect.deleteProperty(wrapper, key);
				continue;
			}
			const contributors =
				history.length > 0
					? mapList(history, (entry) => entry.moduleID)
					: ownership
						? [child.____slothletInternal.moduleID]
						: this._subtreeModuleIDs(child);
			// Another module mounted somewhere inside this child contributes to it too, whatever the
			// child's own ownership stack records (a mount registers its own path and below, not its parents).
			const hostsForeignMount = this.#hostsForeignMount(childPath, placement);
			if (!hostsForeignMount && ArrayMethods.every(contributors, (id) => SetMethods.has(reloadGroup, id))) continue;
			if (hostsForeignMount || ArrayMethods.some(contributors, (id) => SetMethods.has(reloadGroup, id))) {
				// Both sides contribute here. A namespace holds children from each, so it is rebuilt level by
				// level; a leaf has one live value, which the cycle rebuilds only when it currently owns it.
				const internal = child.____slothletInternal;
				const isNamespace = Objects.keys(child).length > 0 || (internal.mode === "lazy" && !internal.state.materialized);
				if (isNamespace) {
					MapMethods.set(shared, key, descriptor);
					Reflect.deleteProperty(wrapper, key);
					continue;
				}
				const owner = prior ? ownership.snapshotOwner(prior) : ownership.getCurrentOwner(childPath)?.moduleID;
				if (SetMethods.has(reloadGroup, owner)) continue;
			}
			MapMethods.set(foreign, key, descriptor);
			// Adopted children are configurable, so this removes them. Were one not, the replace could
			// not remove it either, and reattaching its identical descriptor is a no-op.
			Reflect.deleteProperty(wrapper, key);
		}
		return { foreign, shared, keyOrder };
	}

	/**
	 * How a namespace at the api root takes a reload of the modules in `reloadGroup`, judged as
	 * {@link ApiManager#_partitionNamespaceChildren} judges a child of a namespace, without setting it aside: `"held"` when
	 * another module replaced it and still holds it, `"shared"` when another module contributes to it or is mounted inside
	 * it, and `"own"` when only the reloaded modules contribute.
	 * @param {object} wrapper - The raw wrapper at the root key.
	 * @param {string} key - The root key.
	 * @param {Set<string>} reloadGroup - moduleIDs being rebuilt in this cycle.
	 * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} ownershipBefore - Ownership stacks from before
	 *   the rebuild.
	 * @param {{ held: Set<string>, mounts: string[] }} [placement] - Other modules' mounts, and the ones that replaced
	 *   what was there.
	 * @returns {"held"|"shared"|"own"} The answer.
	 * @private
	 */
	_rootKeyContribution(wrapper, key, reloadGroup, ownershipBefore, placement) {
		if (wrapper.____slothletInternal.userAssigned) return "own";
		if (placement == null ? undefined : SetMethods.has(placement.held, key)) return "held";
		if (this.#hostsForeignMount(key, placement)) return "shared";
		// Any member of the namespace another module contributes, at any depth, makes it shared.
		const ownership = this.slothlet.handlers.ownership;
		const contributorsOf = (path, node) => {
			const history = this.#historyAt(path, ownershipBefore);
			if (history.length > 0) return mapList(history, (entry) => entry.moduleID);
			return ownership ? [node.____slothletInternal.moduleID] : this._subtreeModuleIDs(node);
		};
		const pending = [[key, wrapper]];
		const seen = new Set();
		while (pending.length > 0) {
			const unpacked1 = ArrayMethods.pop(pending),
				path = unpacked1[0],
				node = unpacked1[1];
			if (SetMethods.has(seen, node)) continue;
			SetMethods.add(seen, node);
			if (!ArrayMethods.every(contributorsOf(path, node), (id) => SetMethods.has(reloadGroup, id))) return "shared";
			for (let ofIndex = 0, ofList = Objects.keys(node); ofIndex < ofList.length; ofIndex++) {
				const child = ofList[ofIndex];
				const childNode = resolveWrapper(Objects.getOwnPropertyDescriptor(node, child).value);
				if (childNode && !childNode.____slothletInternal.userAssigned) listPush(pending, [`${path}.${child}`, childNode]);
			}
		}
		return "own";
	}

	/**
	 * Every module a wrapper's materialized subtree carries, from each wrapper's own moduleID — the
	 * contributors of a namespace when ownership tracking is off (#525). Walks raw wrappers only, so an
	 * unmaterialized lazy subtree is never materialized by the walk.
	 * @param {object} rawWrapper - The raw wrapper to start from.
	 * @param {Set<object>} [seen] - Wrappers already walked.
	 * @returns {string[]} The moduleIDs found.
	 * @private
	 */
	_subtreeModuleIDs(rawWrapper, seen = new Set()) {
		SetMethods.add(seen, rawWrapper);
		const ids = setFrom([rawWrapper.____slothletInternal.moduleID]);
		for (let ofIndex = 0, ofList = Objects.keys(rawWrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const child = resolveWrapper(Objects.getOwnPropertyDescriptor(rawWrapper, key).value);
			if (!child || SetMethods.has(seen, child)) continue;
			for (let ofIndex = 0, ofList = this._subtreeModuleIDs(child, seen); ofIndex < ofList.length; ofIndex++) {
				const id = ofList[ofIndex];
				SetMethods.add(ids, id);
			}
		}
		return setToArray(ids);
	}

	/**
	 * Put the children `_partitionNamespaceChildren` set aside back on the namespace wrapper, keeping
	 * the namespace's original key order: keys that existed before the reload keep their place, keys
	 * the reload introduced follow them (#525).
	 * @param {object} wrapper - The raw namespace wrapper that received the rebuilt impl.
	 * @param {{ foreign: Map<string, PropertyDescriptor>, shared: Map<string, PropertyDescriptor>, keyOrder: string[] }} split -
	 *   Result of `_partitionNamespaceChildren`.
	 * @returns {void}
	 * @private
	 */
	_reattachSetAsideChildren(wrapper, { foreign, shared, keyOrder }) {
		for (let ofIndex = 0, ofList = concatLists(mapEntriesToArray(foreign), mapEntriesToArray(shared)); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				key = ofEntry[0],
				descriptor = ofEntry[1];
			// A key the rebuilt contribution also placed here yields to the set-aside child (the filter above
			// keeps set-aside keys out of the impl, so this only replaces an adoption artefact).
			Reflect.deleteProperty(wrapper, key);
			Objects.defineProperty(wrapper, key, descriptor);
		}
		// Re-insert every enumerable child in order: prior keys first (in their prior order), then new.
		const current = Objects.keys(wrapper);
		const currentSet = setFrom(current);
		const ordered = filterList(keyOrder, (k) => SetMethods.has(currentSet, k));
		const orderedSet = setFrom(ordered);
		for (let ofIndex = 0, ofList = current; ofIndex < ofList.length; ofIndex++) {
			const k = ofList[ofIndex];
			if (!SetMethods.has(orderedSet, k)) listPush(ordered, k);
		}
		for (let ofIndex = 0, ofList = ordered; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
			// A non-configurable key cannot move: the delete fails and redefining its identical
			// descriptor is a no-op, so it simply keeps its slot.
			Reflect.deleteProperty(wrapper, key);
			Objects.defineProperty(wrapper, key, descriptor);
		}
	}

	/**
	 * Restore API from fresh rebuild by updating existing wrapper.
	 * For non-root endpoints, updates the wrapper's implementation without replacing structure.
	 * For root endpoints, merges keys directly as addApiComponent does.
	 * @param {object} freshApi - Fresh API from rebuild
	 * @param {string} endpoint - Original endpoint path
	 * @param {string} moduleID - Module identifier
	 * @param {string} collisionMode - Collision handling mode
	 * @param {boolean} [forceReplace=true] - When true, temporarily overrides wrapper collision
	 *   mode to "replace" so fresh impl fully replaces old. When false, preserves original
	 *   collision mode for proper merge behavior in multi-cache rebuilds.
	 * @param {object} [scope] - What else shares the namespace (#525).
	 * @param {Set<string>} [scope.reloadGroup] - Every moduleID rebuilt at this endpoint in the same
	 *   reload cycle (defaults to just `moduleID`). A forced replace keeps the children owned by any
	 *   module outside this group, so a co-mounted module's leaves survive a scoped reload.
	 * @param {*} [scope.previousApi=null] - This module's build from before the reload, used to tell
	 *   whether a callable namespace's function came from this module or from a co-mounted one. Its
	 *   descriptors are also the exact record of what the module contributed at each node, which the
	 *   accessor carry reads to skip members the module's own new file dropped (#2138).
	 * @param {?string[]} [scope.previousKeys=null] - The root keys the module's previous build made, where `previousApi`
	 *   is the live root and so does not say.
	 * @param {?Map<string, Array<{entry: Object, isMergeLoss: boolean}>>} [scope.ownershipBefore=null] -
	 *   Ownership stacks from before the rebuild, which decide what the reload keeps.
	 * @param {{ held: Set<string>, mounts: string[] }} [scope.placement=null] - Other modules' mounts, and the ones that replaced what was
	 *   there (#530).
	 * @returns {Promise<void>}
	 * @private
	 */
	async _restoreApiTree(
		freshApi,
		endpoint,
		moduleID,
		collisionMode,
		forceReplace = true,
		{ reloadGroup = setFrom([moduleID]), previousApi = null, previousKeys = null, ownershipBefore = null, placement = null } = {}
	) {
		// A null or primitive fresh api (a build that produced nothing to restore) leaves the tree as it is.
		if (!freshApi || (typeof freshApi !== "object" && typeof freshApi !== "function")) {
			return;
		}

		// Parse endpoint into parts array. An add at the api root ("" / null) is mounted at the root like the base (".").
		const parts = endpoint === "." || endpoint === "" ? [] : splitText(endpoint, ".");

		if (parts.length === 0) {
			// Root level - update each existing wrapper's implementation directly
			// Using ___setImpl preserves the wrapper proxy reference and custom properties
			// (setValueAtPath/syncWrapper can replace the proxy reference, losing custom props)
			// A root member of this module the rebuilt files no longer make is gone too.
			const rootKeys = setFrom(Objects.keys(freshApi));
			if (forceReplace && previousApi) {
				for (let ofIndex = 0, ofList = previousKeys ?? Objects.keys(previousApi); ofIndex < ofList.length; ofIndex++) {
					const held = resolveWrapper(this.#rawMember(this.slothlet.api, ofList[ofIndex]).value);
					if (held && !held.____slothletInternal.userAssigned && held.____slothletInternal.moduleID === moduleID)
						SetMethods.add(rootKeys, ofList[ofIndex]);
				}
			}
			for (let ofIndex = 0, ofList = setToArray(rootKeys); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				// Defensive: files, folders and exports named with the framework's prefix are refused at load (the loader's
				// `#isReservedEntryName` and its MODULE_RESERVED_EXPORT check), and such members are never adopted, so a fresh
				// root api lists no reserved key.
				/* v8 ignore if */
				if (isFrameworkReservedKey(key)) continue;
				// Skip built-in slothlet namespace
				// A base folder can hold a file named after one of these (a reserved-name conflict, warned at load); the
				// framework's own member stays.
				if (key === "slothlet" || key === "shutdown" || key === "destroy") continue;

				let existingAtKey = this.slothlet.api[key];
				const freshValue = freshApi[key];

				// A root namespace another module also contributes to, or holds an add that replaced part of it, is rebuilt
				// level by level as a shared namespace one level down is, so the other modules' members stay (#525, #530);
				// one another module replaced whole keeps that module's content.
				const contribution =
					forceReplace && existingAtKey && resolveWrapper(existingAtKey) !== null
						? this._rootKeyContribution(resolveWrapper(existingAtKey), key, reloadGroup, ownershipBefore, placement)
						: "own";
				if (contribution === "held") continue;
				if (contribution === "own" && forceReplace && existingAtKey && resolveWrapper(existingAtKey) !== null) {
					const wrapper = resolveWrapper(existingAtKey);
					if (!wrapper.____slothletInternal.userAssigned && (freshValue === undefined || !wrapper.___takesInPlace(freshValue, true))) {
						const holders = [this.slothlet.api, this.slothlet.boundApi];
						if (freshValue === undefined) {
							this.#swapNode(holders, key, wrapper, undefined);
							existingAtKey = undefined;
						} else if (this.#keepsPlace(this.slothlet.api, key)) {
							this.#swapNode(holders, key, wrapper, freshValue);
							continue;
						}
						// A member nothing can be put on keeps its node, which takes the fresh value below.
					}
				}
				if (freshValue === undefined && contribution === "own") continue;
				if (contribution === "shared") {
					const wrapper = resolveWrapper(existingAtKey);
					const freshChild = await this._namespaceImplOf(freshValue);
					// The previous build at this key is the exact record of this module's contribution at the
					// shared node (#2138), callable or not: the shared loop inside reads it for the accessor
					// carry, and the callable branch inside still gates on the wrapper's own impl first.
					const previousChild = this.#previousBuildAt(previousApi, key);
					const customProps = this._collectCustomProperties(existingAtKey, freshChild, previousChild);
					let carriedReset = await this._applyScopedImpl(wrapper, key, freshChild, moduleID, {
						forceReplace: true,
						reloadGroup,
						previousApi: previousChild,
						ownershipBefore,
						placement
					});
					// A node the reset re-carried (#1732) reads its members from the fresh carry: the values
					// collected before it are the old layer's, and restoring them would leak the writes made
					// through the node back onto it.
					if (!carriedReset) this._restoreCustomProperties(existingAtKey, customProps);
					continue;
				}

				if (existingAtKey && resolveWrapper(existingAtKey) !== null) {
					// Members the rebuild would drop that the carry keeps are taken before any modification;
					// the previous build at this key is the exact record of what this module contributed (#2138).
					const customProps = this._collectCustomProperties(existingAtKey, freshValue, this.#previousBuildAt(previousApi, key));

					// Check if the fresh value is an un-materialized lazy wrapper
					// (subdirectory from buildLazyAPI that hasn't been accessed yet)
					const freshWrapper = resolveWrapper(freshValue);
					const isLazyFresh =
						freshWrapper &&
						freshWrapper.____slothletInternal.mode === "lazy" &&
						!freshWrapper.____slothletInternal.state.materialized &&
						typeof freshWrapper.____slothletInternal.materializeFunc === "function";

					// DEBUG: Trace lazy detection for every root key
					this.slothlet.debug("reload", {
						key: "DEBUG_MODE_RESTORE_ROOT_KEY_INSPECT",
						rootKey: key,
						hasFreshWrapper: !!freshWrapper,
						freshMode: freshWrapper?.____slothletInternal.mode,
						freshMaterialized: freshWrapper?.____slothletInternal.state?.materialized,
						hasMaterializeFunc: typeof freshWrapper?.____slothletInternal.materializeFunc === "function",
						isLazyFresh,
						existingMaterialized: resolveWrapper(existingAtKey)?.____slothletInternal?.state?.materialized
					});

					if (isLazyFresh) {
						// LAZY RESET PATH: Fresh value is a lazy shell - reset existing wrapper
						// to un-materialized state with the fresh materializeFunc.
						// This frees memory from any previously-materialized children and
						// ensures the next access triggers materialization from updated source.
						// The rebuilt folder's entry names travel with the materializer: until it loads, they are what
						// tells a `name` / `length` member apart from the node's own answer (#593).
						resolveWrapper(existingAtKey).___resetLazy(
							freshWrapper.____slothletInternal.materializeFunc,
							freshWrapper.____slothletInternal.memberNames,
							freshWrapper.____slothletInternal.entryFolders,
							freshWrapper.____slothletInternal.soleEntry,
							freshWrapper.____slothletInternal.selfFile,
							freshWrapper.____slothletInternal.joinedFile
						);
						// The existing wrapper now loads through the fresh shell's loader, so the fresh shell is
						// dropped. Invalidate it: a load it already started then never applies, and its result's
						// lazy children stop counting toward the materialization total (#588).
						freshWrapper.___invalidate();

						// The values written at runtime are read before the node loads again too; the load puts each where it stood.
						const kept = resolveWrapper(existingAtKey).____slothletInternal.keptWrites;
						for (let index = 0, list = kept ? mapEntriesToArray(kept.own) : []; index < list.length; index++) {
							if (!("value" in list[index][1])) continue;
							frameworkWrite(existingAtKey, () => {
								existingAtKey[list[index][0]] = list[index][1].value;
							});
						}

						this.slothlet.debug("reload", {
							key: "DEBUG_MODE_ROOT_KEY_RESET_LAZY",
							rootKey: key
						});

						// Restore custom properties after lazy reset (#2138).
						this._restoreCustomProperties(existingAtKey, customProps);
					} else {
						// EAGER PATH: Fresh value is concrete (eager mode, or root-level file
						// which is always eager even in lazy mode) - extract impl and update.

						// Extract full impl from fresh value (which is a wrapper proxy from buildAPI).
						// CRITICAL: freshWrapper.____slothletInternal.impl may be depleted - the constructor's
						// ___adoptImplChildren() moved children (like host, port for config) out of
						// ____impl and onto the wrapper as own properties, deleting them from ____impl.
						// Use _extractFullImpl to reconstruct the complete impl from wrapper tree.
						let implForReload;
						// freshValue always has a wrapper (from buildAPI) and is truthy; FALSE branch is defensive.
						// When the if is TRUE, freshWrapper is always set so the ternary FALSE arm never fires.
						/* v8 ignore else */
						if (freshValue && resolveWrapper(freshValue) !== null) {
							implForReload = freshWrapper
								? unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(freshWrapper, null, null, true)
								: /* v8 ignore next */ freshValue;
						} else {
							// freshValue is falsy or has no wrapper — use it as-is (e.g., a plain null/undefined
							// impl). In practice every root key from buildAPI is a wrapper, so this arm is
							// a defensive fallback that is never reached during reload.
							implForReload = freshValue;
						}
						// The fresh wrapper the extraction took the impl from is off the tree from here on (#1236).
						if (freshWrapper) dropLeafFileRefsSubtree(freshWrapper);

						// Apply the reloaded impl in place. ___setImpl preserves the wrapper proxy
						// reference and custom properties (vs setValueAtPath, which would replace the
						// reference and lose them). Without this, an eager root-level reload computed the
						// fresh impl but never applied it — a silent no-op that left old code running (#91).
						// (___setImpl replaces unconditionally, so the prior collision-mode toggle here
						// was a no-op and was removed.)
						resolveWrapper(existingAtKey).___setImpl(implForReload, moduleID, false, false, forceReplace);

						this.slothlet.debug("reload", {
							key: "DEBUG_MODE_ROOT_KEY_UPDATED_SETIMPL",
							rootKey: key
						});

						// Restore custom properties after the in-place set (#2138).
						this._restoreCustomProperties(existingAtKey, customProps);
					}
				} else if (existingAtKey === undefined) {
					// New key from reload - use setValueAtPath to create it
					const cacheManager = this.slothlet.handlers.apiCacheManager;
					const cacheEntry = cacheManager.get(moduleID);
					// A cache entry's folderPath is a directory, a file or "synthetic:<path>"; it is null only for the base of an
					// instance with no base directory, whose rebuild is empty and brings no new key here. The fallback is unreachable.
					const resolvedFolderPath = /* v8 ignore next */ cacheEntry?.folderPath || "";

					await this.setValueAtPath(this.slothlet.api, [key], freshValue, {
						mutateExisting: true,
						collisionMode,
						moduleID,
						sourceFolder: resolvedFolderPath
					});

					// boundApi is always initialized before any reload — falsy branch never reached.
					/* v8 ignore else */
					if (this.slothlet.boundApi) {
						await this.setValueAtPath(this.slothlet.boundApi, [key], freshValue, {
							mutateExisting: true,
							collisionMode,
							moduleID,
							sourceFolder: resolvedFolderPath
						});
					}
				}
				// else: existing non-wrapper value - skip (shouldn't happen in normal flow)
			}
		} else {
			// Nested path - get existing wrapper and update its implementation
			// This preserves the wrapper structure while updating the contained API
			let existing = this.getValueAtPath(this.slothlet.api, parts);
			// A node that holds a number, a string or `null` answers that value, not itself: the node is what its holder holds
			// (#2535). A value the host wrote there is what the holder holds, and stands.
			// Only where this module alone is at the mount: with another one there, or a value the host wrote, the reload
			// goes on from what the read answers.
			const held = this.#memberAtPath(this.slothlet.api, parts);
			const alone = this.#aloneAt(resolveWrapper(held), endpoint, moduleID, ownershipBefore, placement);
			if (alone && resolveWrapper(existing) === null) existing = held ?? existing;
			const standing = existing ? resolveWrapper(existing) : null;

			// The impl the rebuilt files make at this endpoint: the fresh wrapper's full impl, or the
			// build itself — a plain object of named exports, or a function whose flattening made it the
			// build root (rebuilding {} from a function's empty enumerable keys dropped the callable).
			let implForReload;
			// A single-file add at a nested endpoint hands the reload the file's wrapper proxy (the
			// `mounted()` of _reloadByModuleID); a build root is a plain function or object. Inside the
			// wrapper arm resolveWrapper never returns null, so the ternary's fallback is unreachable.
			if (resolveWrapper(freshApi) !== null) {
				const freshWrapper = resolveWrapper(freshApi);
				implForReload = freshWrapper
					? unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(freshWrapper, null, null, true)
					: /* v8 ignore next */ freshApi;
				// The fresh wrapper the extraction took the impl from is off the tree from here on (#1236).
				if (freshWrapper) dropLeafFileRefsSubtree(freshWrapper);
			} else {
				// freshApi is a plain object (named exports) or a function. A default-export leaf (a
				// file's default, or a synthetic #117 function leaf) flattens to the build root, so
				// freshApi IS the callable — use it directly. Rebuilding {} from a function's (empty)
				// enumerable keys dropped the callable, leaving a non-callable {}.
				implForReload = freshApi;
			}

			// Rule 13 (F08) dedup mirror: addApiComponent hoists a duplicate key during
			// initial add (e.g. add("auth", v1/) + v1/auth.mjs → implForReload is {auth:{…}}
			// but the wrapper was initially set with {login,logout,…}).  Apply the same
			// hoisting here so the reload produces an identical impl shape.
			// Condition: implForReload has a key matching the last segment of the endpoint
			// AND that value is a UnifiedWrapper (i.e. came from buildAPI).
			// IMPORTANT: Run before recursive extraction so the wrapper proxy is still intact.
			// The hoist runs once, before the kind check below: the check, the in-place path and the
			// container path all read the shape it makes, or a mount the add hoisted onto itself (a
			// self-named file's function, array, Map or instance) reads as an object the standing node
			// cannot take and is rebuilt below, losing its place (#1935).
			// The key of the build the fresh value of the whole endpoint is taken from, where it is one entry's own value.
			let selfNamed = null;
			let dupWrapperForDedup = null;
			// What the files make at the mount: the self-named entry's node when the add mounted that, else the build as
			// it stands here.
			let mountsDup = false;
			// The build's own node for a value that is alone at the mount.
			let loneValueNode = null;
			if (parts.length > 0 && implForReload && typeof implForReload === "object") {
				const lastEndpointPart = parts[parts.length - 1];
				if (lastEndpointPart && Objects.hasOwn(implForReload, lastEndpointPart)) {
					const dupValue = implForReload[lastEndpointPart];
					dupWrapperForDedup = resolveWrapper(dupValue);
					if (dupWrapperForDedup) {
						// The duplicate's value as its build holds it: a module's accessor is carried as the accessor it is, never
						// run and kept as what it answered, so the getter runs again on each read after the reload as it did
						// before it (#1469).
						const dupImpl = unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(dupWrapperForDedup);
						const dupHasSiblings = ArrayMethods.some(Objects.keys(implForReload), (k) => k !== lastEndpointPart);
						mountsDup = this.#mountsSelfNamed(dupWrapperForDedup, dupHasSiblings);
						const dupValueHeld = dupWrapperForDedup.____slothletInternal.impl;
						if (dupHasSiblings && this.#isPrimitiveEntry(dupValueHeld)) {
							implForReload = this.#primitiveMount(dupValueHeld, implForReload, lastEndpointPart);
						} else if (alone && !dupHasSiblings && dupWrapperForDedup.___holdsValue()) {
							// A primitive, null or undefined alone at the mount holds no member to hoist: it is the mount's value,
							// and its build's own node is what stands there, as the add mounted it.
							implForReload = dupWrapperForDedup.___heldValue();
							loneValueNode = dupValue;
						} else if (!dupHasSiblings && dupImpl !== null && typeof dupImpl === "object") {
							// Alone at the mount, the duplicate is the whole mount, as the initial add uses it: the node rebuilt
							// from it fronts the module's own object (#746), so what the module's code puts in its export later
							// is what the node answers.
							implForReload = dupImpl;
							selfNamed = lastEndpointPart;
						} else {
							const hoisted = {};
							for (let ofIndex = 0, ofList = Objects.keys(implForReload); ofIndex < ofList.length; ofIndex++) {
								const k = ofList[ofIndex];
								if (k !== lastEndpointPart) hoisted[k] = implForReload[k];
							}
							for (
								let ofIndex = 0, ofList = filterList(Objects.keys(dupWrapperForDedup), (k) => !isFrameworkReservedKey(k));
								ofIndex < ofList.length;
								ofIndex++
							) {
								const k = ofList[ofIndex];
								const held = Reflect.getOwnPropertyDescriptor(dupWrapperForDedup, k);
								if (held !== undefined && !("value" in held)) {
									// An accessor is carried as the module holds it, not read.
									const own =
										dupImpl !== null && (typeof dupImpl === "object" || typeof dupImpl === "function")
											? Reflect.getOwnPropertyDescriptor(dupImpl, k)
											: undefined;
									if (own !== undefined && !("value" in own)) Reflect.defineProperty(hoisted, k, own);
									continue;
								}
								hoisted[k] = dupWrapperForDedup[k];
							}
							implForReload = hoisted;
						}
					}
				}
			}

			// The kind check reads what will stand on the mount, not the raw build (#1935).
			const mountValue = mountsDup ? dupWrapperForDedup : implForReload;
			// The previous build is read where the fresh value is taken from, so it says what this module contributed there.
			const previousAtEndpoint = selfNamed === null ? previousApi : (this.#previousBuildAt(previousApi, selfNamed) ?? previousApi);
			// The node the rebuilt one takes the place of, where it cannot become what the files make now.
			let swap = null;
			const mountHolders =
				parts.length === 1
					? [this.slothlet.api, this.slothlet.boundApi]
					: [resolveWrapper(this.getValueAtPath(this.slothlet.api, copyList(parts, 0, -1)))];
			if (
				forceReplace &&
				standing !== null &&
				!standing.____slothletInternal.userAssigned &&
				!standing.___takesInPlace(mountValue) &&
				this.#keepsPlace(mountHolders[0], parts[parts.length - 1]) &&
				this._rootKeyContribution(standing, endpoint, reloadGroup, ownershipBefore, placement) === "own"
			) {
				// What was written at runtime onto the node keeps answering as written (#707).
				swap = { kept: this.#writtenNodes(standing.___runtimeWrites()) };
				existing = undefined;
			}

			this.slothlet.debug("reload", {
				key: "DEBUG_MODE_RESTORE_NESTED_PATH",
				endpoint,
				moduleID,
				partsPath: ArrayMethods.join(parts, "."),
				existingFound: !!existing,
				// Nothing at the endpoint yet (the no-wrapper branch below recreates it) has no wrapper either.
				hasSetImpl: existing ? resolveWrapper(existing) !== null : false,
				freshApiKeys: Objects.keys(freshApi)
			});

			if (existing && resolveWrapper(existing) !== null) {
				// Members the rebuild would drop that the carry keeps are taken before any modification;
				// previousApi is this module's previous build at this node — the exact record of what it
				// contributed (#2138).
				const customProps = this._collectCustomProperties(existing, freshApi, previousAtEndpoint);

				// Conditionally force "replace" mode for reload
				// forceReplace=true (single-module or first in multi-cache): clear old keys
				// forceReplace=false (subsequent in multi-cache): preserve collision mode for merge
				const wrapper = resolveWrapper(existing);
				// wrapper is always truthy — resolveWrapper(existing) just returned non-null in the if-guard above.
				const originalCollisionMode = wrapper ? wrapper.____slothletInternal.state.collisionMode : /* v8 ignore next */ null;

				if (forceReplace && wrapper) {
					wrapper.____slothletInternal.state.collisionMode = "replace";
					this.slothlet.debug("reload", {
						key: "DEBUG_MODE_RESTORE_FORCING_REPLACE",
						endpoint,
						originalCollisionMode,
						wrapperApiPath: wrapper.____slothletInternal.apiPath
					});
				}

				// Apply the rebuilt contribution, rebuilding only the modules in this reload cycle: every other
				// module's children here — and inside any subfolder both contribute to — are kept as they are.
				const carriedReset = await this._applyScopedImpl(wrapper, endpoint, implForReload, moduleID, {
					forceReplace,
					reloadGroup,
					previousApi: previousAtEndpoint,
					ownershipBefore,
					placement
				});

				// Restore original collision mode
				// wrapper is always truthy here — resolveWrapper(existing) returned non-null above.
				// originalCollisionMode is never null when wrapper exists (mode is always set).
				/* v8 ignore else */
				if (wrapper && originalCollisionMode !== null) {
					wrapper.____slothletInternal.state.collisionMode = originalCollisionMode;
				}

				this.slothlet.debug("reload", {
					key: "DEBUG_MODE_UPDATED_WRAPPER_IMPL",
					endpoint,
					moduleID,
					forcedReplaceMode: true
				});

				// The carry's members go back after the rebuild (#2138). A node the reset re-carried
				// (#1732) reads its members from the fresh carry: the values collected before it are
				// the old layer's, and restoring them would leak the writes made through the node.
				if (!carriedReset) this._restoreCustomProperties(existing, customProps);
			} else {
				// No wrapper exists - should not happen in reload, but handle gracefully
				// This fallback recreates the path as addApiComponent would
				const cacheManager = this.slothlet.handlers.apiCacheManager;
				const cacheEntry = cacheManager.get(moduleID);
				// A nested endpoint belongs to an add, whose folderPath is a directory, a file or "synthetic:<path>" (only the
				// base of an instance with no base directory has none), so the fallback is unreachable.
				const resolvedFolderPath = /* v8 ignore next */ cacheEntry?.folderPath || "";

				// Wrap fresh API - extract properties if buildAPI returned a function. When the dedup
				// mirror hoisted the self-named node onto the mount, the mount takes the hoisted shape,
				// not the raw build that fronts it (#1935).
				const implForContainer = loneValueNode ?? (dupWrapperForDedup ? implForReload : freshApi);
				let apiToSet = implForContainer;
				if (resolveWrapper(implForContainer) === null) {
					const containerWrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
						apiPath: endpoint,
						mode: this.____config.mode,
						isCallable: typeof implForContainer === "function",
						moduleID: moduleID,
						filePath: resolvedFolderPath,
						sourceFolder: resolvedFolderPath
					});
					containerWrapper.___setImpl(implForContainer, moduleID);
					apiToSet = containerWrapper.___createProxy();
				}

				if (swap !== null) {
					this.#swapNode(mountHolders, parts[parts.length - 1], standing, apiToSet, swap.kept);
				} else {
					// Set at endpoint path
					await this.setValueAtPath(this.slothlet.api, parts, apiToSet, {
						mutateExisting: true,
						collisionMode,
						moduleID,
						sourceFolder: resolvedFolderPath
					});

					// boundApi is always initialized before any reload — falsy branch never reached.
					/* v8 ignore else */
					if (this.slothlet.boundApi) {
						await this.setValueAtPath(this.slothlet.boundApi, parts, apiToSet, {
							mutateExisting: true,
							collisionMode,
							moduleID,
							sourceFolder: resolvedFolderPath
						});
					}
				}

				this.slothlet.debug("reload", {
					key: "DEBUG_MODE_CREATED_NEW_WRAPPER_UNEXPECTED",
					endpoint,
					moduleID
				});
			}
		}

		// The tree the reload replaced is off the node from here on: the file index's dead references and the
		// function-keyed tables' dead entries go now (#1041). A reload that applies its impls in place never
		// reaches the merge path's own sweep, so this is where a module reload sweeps — once, after the whole
		// tree is done.
		if (this.slothlet) {
			pruneDeadLeafRefs(this.slothlet);
			pruneDeadFunctionNodes(this.slothlet);
			// The loads the module reload replaced are a generation of their own now: the ones nothing holds on drain
			// at once, the rest when their own work ends (#1041).
			this.slothlet[GENERATION_REPLACED](moduleID);
		}
	}
}
