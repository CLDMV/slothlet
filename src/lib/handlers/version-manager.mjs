/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/version-manager.mjs
 *	@Date: 2026-04-09T19:54:39-07:00 (1775789679)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T21:55:03-08:00 (1797227703)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview VersionManager — API path versioning handler for Slothlet.
 *
 * Manages multiple versions of the same logical API path, dispatching calls to the
 * correct versioned namespace based on a configurable discriminator function.
 *
 * @module @cldmv/slothlet/handlers/version-manager
 * @internal
 * @package
 */

import { segmentsOf } from "#helpers/segments";
import { ownThen } from "#helpers/promise-context";
import { util } from "#helpers/platform";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { ComponentBase } from "#factories/component-base";
import { internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import { identityCeilings } from "#handlers/trusted-root";
import { refuseStructureClose } from "#helpers/structure-close";
import { MODULE_ID_SEPARATOR } from "#handlers/metadata";
import { FORK, writeTarget } from "#helpers/flow-stores";
import {
	ArrayMethods,
	Arrays,
	concatLists,
	copyList,
	isNaN,
	listPush,
	Map,
	mapEntries,
	mapKeys,
	mapKeysToArray,
	mapList,
	MapMethods,
	mapValues,
	NativeObject,
	Objects,
	parseInt,
	promiseAll,
	PromiseMethods,
	Reflect,
	regExpMatch,
	regExpReplace,
	setFrom,
	SetMethods,
	setToArray,
	splitText,
	String,
	StringMethods,
	Symbol,
	Symbols,
	WeakMap,
	WeakMapMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { delegateFront } = brandRecordInternals("lib/handlers/version-manager");
const { markFrameworkInternal, registerVersionDispatcher } = frameworkInternalsInternals("lib/handlers/version-manager");

// `util.inspect` is reached only from the Node-only custom-inspect handlers; in a browser the
// platform shim still exposes `inspect.custom` (the well-known symbol) for the proxy get-trap (#123).
// --- API-RULES condition markers (see docs/API-RULES/API-VERSIONING-CONDITIONS.md) ---
// Rule 19 (V01): Duplicate version registration blocked — ~L170
// Rule 19 (V02): Versioned mount path = atomic version segment — api-manager.mjs ~L1730
// Rule 19 (V03): Multi-version sibling mount + default election — module-manager.mjs ~L413 / ~L505
// Rule 19 (V04): Default-version resolution — ~L439 / ~L402
// Rule 19 (V05): Per-access version dispatch — ~L701 / ~L508
// Rule 19 (V06): Enumeration union across all versions — ~L953 / ~L927
// Rule 19 (V07): Unregister teardown vs rebuild — ~L250
// Rule 19 (V08): Versioned-add atomic rollback — api-manager.mjs ~L2565

const inspect = util.inspect;

/**
 * Each dispatcher proxy slothlet made, with its logical path and how it resolves for the caller (see
 * {@link VersionManager#dispatcherOf}).
 * @type {WeakMap<object, {logicalPath: string, resolve: () => (object|null)}>}
 * @private
 */
const DISPATCHERS = new WeakMap();

/**
 * The raw module id of a composite `moduleID<sep>apiPath` id; any other id as it is.
 * @param {string} moduleID - A module id, composite or raw.
 * @returns {string} The raw id.
 * @private
 * @example
 * stripComposite("base__slothlet_sep__math"); // "base"
 */
function stripComposite(moduleID) {
	const cut = StringMethods.indexOf(moduleID, MODULE_ID_SEPARATOR);
	return cut === -1 ? moduleID : StringMethods.slice(moduleID, 0, cut);
}

// ─── Normalise a version string to a [major, minor, patch] numeric tuple ─────

/**
 * Strip a leading non-numeric prefix from a version string (e.g. "v", "ver-").
 * @param {string} tag - Raw version tag.
 * @returns {string} Tag with leading non-numeric characters removed.
 * @example
 * stripPrefix("v1.2.3");   // "1.2.3"
 * stripPrefix("ver-4.0");  // "4.0"
 */
function stripPrefix(tag) {
	// Remove characters before the first digit
	return regExpReplace(/^[^0-9]+/, tag, "");
}

/**
 * Strip a pre-release or build suffix from a version string (e.g. "-alpha", "+build").
 * @param {string} s - Version string.
 * @returns {string} Version string with suffix removed.
 * @example
 * stripSuffix("1.2.3-alpha"); // "1.2.3"
 * stripSuffix("2.0.0+build"); // "2.0.0"
 */
function stripSuffix(s) {
	// Remove anything after a dash or plus that's not part of the numeric portion
	return regExpReplace(/[-+].*$/, s, "");
}

/**
 * Normalise a raw version tag into a comparable [major, minor, patch] tuple.
 * @param {string} tag - Raw version tag (e.g. "v1", "2.3.0-alpha", "ver-4").
 * @returns {[number, number, number]} Numeric tuple for comparison.
 * @example
 * normaliseVersionTag("v1");        // [1, 0, 0]
 * normaliseVersionTag("2.3.0-alpha"); // [2, 3, 0]
 */
function normaliseVersionTag(tag) {
	const bare = stripSuffix(stripPrefix(tag));
	const parts = mapList(splitText(bare, "."), (p) => {
		const n = parseInt(p, 10);
		// A non-numeric segment ("beta", "x") counts as 0.
		return isNaN(n) ? 0 : n;
	});
	// split always yields a first segment, so only its `?? 0` is unreachable; a short tag ("v1") takes the others.
	return [/* v8 ignore next */ parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/**
 * Compare two [major, minor, patch] tuples for descending sort (highest first).
 * @param {[number, number, number]} a - First tuple.
 * @param {[number, number, number]} b - Second tuple.
 * @returns {number} Negative when b < a (a comes first), positive when a < b.
 * @example
 * compareTuples([2,0,0], [1,0,0]); // negative (2 > 1, so 2 is "higher")
 */
function compareTuples(a, b) {
	for (let i = 0; i < 3; i++) {
		if (a[i] !== b[i]) return b[i] - a[i];
	}
	// All three components are equal ("2.0.0" and "2.0.0-beta", "v2" and "2"); the sort caller then breaks the
	// tie on the suffix.
	return 0;
}

// ─── Symbol used for inline version overrides ─────────────────────────────────

const FORCE_VERSION_SYMBOL = Symbols.for("slothlet.versioning.force");

// ─── VersionManager ───────────────────────────────────────────────────────────

/**
 * Manages versioned API paths and their dispatcher proxies.
 *
 * Allows the same logical API path (e.g. `auth`) to be registered under multiple
 * version tags (e.g. `v1`, `v2`). A dispatcher proxy lives at the logical path and
 * routes property accesses to the correct versioned namespace at call time.
 *
 * @class VersionManager
 * @extends ComponentBase
 * @package
 */
/**
 * The manager {@link VersionManager#[FORK]} is copying, read once by the constructor it calls; null otherwise.
 * @type {VersionManager|null}
 * @private
 */
let forkingFrom = null;

export class VersionManager extends ComponentBase {
	static slothletProperty = "versionManager";

	/**
	 * Create a VersionManager, or a copy of one for a run (see {@link VersionManager#[FORK]}).
	 * @param {object} slothlet - The instance.
	 */
	constructor(slothlet) {
		super(slothlet);
		const from = forkingFrom;
		if (from !== null) {
			forkingFrom = null;
			this.#copyFrom(from);
		}
	}

	/**
	 * Registry of versioned paths.
	 * Map<logicalPath, { versions: Map<versionTag, VersionEntry> }>
	 * @type {Map<string, { versions: Map<string, object> }>}
	 */
	#registry = new Map();

	/**
	 * Version metadata store keyed by moduleID.
	 * Separate from the regular Metadata handler — never merged.
	 * @type {Map<string, object>}
	 */
	#versionMetadataByModule = new Map();

	/**
	 * Reverse lookup: moduleID → { logicalPath, versionTag }.
	 * @type {Map<string, { logicalPath: string, versionTag: string }>}
	 */
	#moduleToVersionKey = new Map();

	/**
	 * Live dispatcher proxies keyed by logicalPath.
	 * @type {Map<string, Proxy>}
	 */
	#dispatchers = new Map();

	/**
	 * Dispatcher mounts still in flight, keyed by logicalPath: a later registration for the path waits
	 * on the same mount, and a later mount for the path starts once it settles. Teardown leaves an
	 * entry in place so a mount it outlived is still ordered before the next one.
	 * @type {Map<string, Promise<void>>}
	 */
	#dispatcherMounts = new Map();

	/**
	 * A copy of this manager for a `run()` / `scope()` (see `FORK` in `helpers/flow-stores`): which version is the default
	 * and each version's metadata, which later changes to either leave the other as it is. The dispatchers stay the
	 * tree's: each routes by the versioning state of the code calling it (see {@link VersionManager#flowManager}).
	 * @returns {VersionManager} The copy.
	 * @internal
	 */
	[FORK]() {
		forkingFrom = this;
		return new VersionManager(this.slothlet);
	}

	/**
	 * Fill a new manager from the one it is a copy of (see {@link VersionManager#[FORK]}).
	 * @param {VersionManager} from - The manager copied.
	 * @returns {void}
	 * @private
	 */
	#copyFrom(from) {
		for (const ofEntry of mapEntries(from.#registry)) {
			const versions = new Map();
			for (const versionEntry of mapEntries(ofEntry[1].versions)) MapMethods.set(versions, versionEntry[0], { ...versionEntry[1] });
			MapMethods.set(this.#registry, ofEntry[0], { ...ofEntry[1], versions });
		}
		for (const ofEntry of mapEntries(from.#versionMetadataByModule)) {
			MapMethods.set(this.#versionMetadataByModule, ofEntry[0], { ...ofEntry[1], path: copyList(ofEntry[1].path) });
		}
		for (const ofEntry of mapEntries(from.#moduleToVersionKey)) MapMethods.set(this.#moduleToVersionKey, ofEntry[0], { ...ofEntry[1] });
		this.#dispatchers = from.#dispatchers;
		this.#dispatcherMounts = from.#dispatcherMounts;
	}

	/**
	 * The manager whose versioning state the code running now routes a logical path by: the one of the copy the code
	 * answers from (a run's copy of this one, or the manager of a run's own tree), when it knows the path; else this one.
	 * @param {string} logicalPath - The logical path routed.
	 * @returns {VersionManager} The manager.
	 * @private
	 */
	#flowManager(logicalPath) {
		const current = this.slothlet.handlers?.versionManager;
		return current instanceof VersionManager && current !== this && MapMethods.has(current.#registry, logicalPath) ? current : this;
	}

	/**
	 * Take the versioning state of the manager a tree was copied from (which version is the default, each version's
	 * metadata) for the same versions this one registered while the copy was built.
	 * @param {VersionManager} from - The copied tree's manager, as the code the copy is for sees it.
	 * @returns {void}
	 * @internal
	 */
	carryState(from) {
		if (!(from instanceof VersionManager) || from === this) return;
		for (const ofEntry of mapEntries(this.#registry)) {
			const fromEntry = MapMethods.get(from.#registry, ofEntry[0]);
			if (fromEntry === undefined) continue;
			for (const versionEntry of mapEntries(ofEntry[1].versions)) {
				const fromVersion = MapMethods.get(fromEntry.versions, versionEntry[0]);
				if (fromVersion === undefined) continue;
				versionEntry[1].isDefault = fromVersion.isDefault;
				const metadata = MapMethods.get(from.#versionMetadataByModule, fromVersion.moduleID);
				// registerVersion records a version's metadata with its registry entry, and both are removed together, so a
				// version the copied-from manager lists has metadata; the check guards a manager left half-updated.
				/* v8 ignore else */
				if (metadata !== undefined) {
					MapMethods.set(this.#versionMetadataByModule, versionEntry[1].moduleID, { ...metadata, path: copyList(metadata.path) });
				}
			}
		}
	}

	// ─── Registry management ────────────────────────────────────────────────

	/**
	 * Register a new version for a logical path and rebuild the dispatcher.
	 *
	 * @param {string} logicalPath - Logical API path (e.g. `"auth"`).
	 * @param {string} versionTag - Version tag (e.g. `"v1"`).
	 * @param {string} moduleID - Module ID of the mounted versioned module.
	 * @param {object} versionMeta - User-supplied version metadata (stored in VersionManager only).
	 * @param {boolean} isDefault - Whether this version should be the explicit default.
	 * @returns {Promise<void>|void} Settles once a new dispatcher is mounted; nothing when the path has one.
	 * @example
	 * await versionManager.registerVersion("auth", "v1", "auth_abc", { stable: true }, true);
	 */
	registerVersion(logicalPath, versionTag, moduleID, versionMeta, isDefault) {
		if (!MapMethods.has(this.#registry, logicalPath)) {
			MapMethods.set(this.#registry, logicalPath, { versions: new Map() });
		}

		const entry = MapMethods.get(this.#registry, logicalPath);

		// Detect duplicate registration
		if (MapMethods.has(entry.versions, versionTag)) {
			throw new this.SlothletError("VERSION_REGISTER_DUPLICATE", {
				version: versionTag,
				path: segmentsOf(logicalPath)
			});
		}

		/** @type {object} */
		const versionEntry = {
			moduleID,
			versionTag,
			versionedPath: `${versionTag}.${logicalPath}`,
			// Segment array keeping versionTag atomic even when it contains dots (e.g. "2.3.0").
			// Used by #walkApiPath to avoid re-splitting the concatenated versionedPath string,
			// which would fragment "2.3.0" into ["2","3","0"] and walk the wrong tree nodes.
			versionedParts: Objects.freeze(concatLists([versionTag], splitText(logicalPath, "."))),
			// isDefault is always explicitly passed via registerVersion's callers.
			/* v8 ignore next */
			isDefault: isDefault ?? false,
			at: this.clock.now()
		};

		MapMethods.set(entry.versions, versionTag, versionEntry);
		MapMethods.set(this.#moduleToVersionKey, moduleID, { logicalPath, versionTag });

		// Store version metadata separately (never merged into regular Metadata)
		MapMethods.set(this.#versionMetadataByModule, moduleID, {
			// versionMeta is always an object by the time it reaches here — nullish fallback is unreachable.
			/* v8 ignore next */
			...(versionMeta ?? {}), // user fields spread first — injected fields below always win
			version: versionTag, // always injected; cannot be overridden by versionMeta
			path: segmentsOf(logicalPath) // always injected (the logical path as segments); cannot be overridden by versionMeta
		});

		this.slothlet.debug("versioning", {
			key: "DEBUG_VERSION_REGISTERED",
			version: versionTag,
			logicalPath,
			moduleID
		});

		// Create/update dispatcher at logical path
		return this.updateDispatcher(logicalPath);
	}

	/**
	 * Unregister a version for a logical path.
	 * Rebuilds or tears down the dispatcher accordingly.
	 *
	 * @param {string} logicalPath - Logical API path.
	 * @param {string} versionTag - Version tag to remove.
	 * @returns {boolean} `true` when the version was found and removed.
	 * @example
	 * versionManager.unregisterVersion("auth", "v2");
	 */
	unregisterVersion(logicalPath, versionTag) {
		const entry = MapMethods.get(this.#registry, logicalPath);
		// api.slothlet.versioning.remove (api_builder.mjs) checks existence before calling us;
		// this guard is only reached via a direct internal call with a non-existent path.
		/* v8 ignore if */
		if (!entry) return false;

		const versionEntry = MapMethods.get(entry.versions, versionTag);
		// Same as above — the public wrapper ensures versionTag exists before calling unregisterVersion.
		/* v8 ignore if */
		if (!versionEntry) return false;

		// Remove module reverse-lookup
		MapMethods.delete(this.#moduleToVersionKey, versionEntry.moduleID);
		MapMethods.delete(this.#versionMetadataByModule, versionEntry.moduleID);
		MapMethods.delete(entry.versions, versionTag);

		this.slothlet.debug("versioning", {
			key: "DEBUG_VERSION_UNREGISTERED",
			version: versionTag,
			logicalPath
		});

		if (MapMethods.size(entry.versions) === 0) {
			// No versions remain — tear down dispatcher and remove logical path
			MapMethods.delete(this.#registry, logicalPath);
			this.teardownDispatcher(logicalPath);
		}
		// With versions remaining, the mounted dispatcher reads #registry on every access and needs no
		// rebuild. It is missing only when its mount failed, and then each remaining version's add fails
		// with that mount and is unregistered in turn, so nothing is mounted here.

		return true;
	}

	/**
	 * Get the version key (logicalPath + versionTag) for a given module ID.
	 * Used as a reverse lookup during remove operations.
	 *
	 * @param {string} moduleID - Module ID.
	 * @returns {{ logicalPath: string, versionTag: string } | undefined}
	 * @example
	 * versionManager.getVersionKeyForModule("auth_abc123"); // { logicalPath: "auth", versionTag: "v1" }
	 */
	getVersionKeyForModule(moduleID) {
		return MapMethods.get(this.#moduleToVersionKey, moduleID);
	}

	/**
	 * Returns `true` when a live dispatcher proxy is tracked for the given logical path.
	 * Used by ApiManager to detect whether a removed path was a logical dispatcher.
	 *
	 * @param {string} logicalPath - Logical API path (e.g. `"auth"`).
	 * @returns {boolean}
	 * @example
	 * versionManager.hasDispatcher("auth"); // true
	 */
	hasDispatcher(logicalPath) {
		return MapMethods.has(this.#dispatchers, logicalPath);
	}

	/**
	 * Retrieve the VersionManager-only metadata object stored for a module ID.
	 * Used internally by `buildAllVersionsArg` and `buildCallerArg`.
	 *
	 * @param {string} moduleID - Opaque module ID.
	 * @returns {object | undefined} Stored version metadata or `undefined`.
	 * @example
	 * versionManager.getVersionMetadata("auth_abc123"); // { version: "v1", path: ["auth"], stable: true }
	 */
	getVersionMetadata(moduleID) {
		return MapMethods.get(this.#versionMetadataByModule, moduleID);
	}

	/**
	 * Retrieve the VersionManager-only metadata for a logical path and version tag.
	 *
	 * @param {string} logicalPath - Logical API path (e.g. `"auth"`).
	 * @param {string} versionTag - Version tag (e.g. `"v1"`, `"2.3.0"`).
	 * @returns {object | undefined} Stored version metadata or `undefined` if not registered.
	 * @example
	 * versionManager.getVersionMetadataByPath("auth", "v1"); // { version: "v1", path: ["auth"], stable: true }
	 */
	getVersionMetadataByPath(logicalPath, versionTag) {
		const entry = MapMethods.get(this.#registry, logicalPath);
		if (!entry) return undefined;
		const ve = MapMethods.get(entry.versions, versionTag);
		if (!ve) return undefined;
		return MapMethods.get(this.#versionMetadataByModule, ve.moduleID);
	}

	/**
	 * Patch (merge) the VersionManager-only metadata for a registered logical path and version tag at runtime.
	 * The injected `version` and `path` keys always win over any user-supplied fields in `patch`.
	 *
	 * @param {string} logicalPath - Logical API path (e.g. `"auth"`).
	 * @param {string} versionTag - Version tag (e.g. `"v1"`, `"2.3.0"`).
	 * @param {object} patch - Plain object of keys to merge into the stored version metadata.
	 * @returns {void}
	 * @throws {SlothletError} When the logical path or version tag is not registered.
	 * @example
	 * versionManager.setVersionMetadataByPath("auth", "v1", { stable: true });
	 */
	setVersionMetadataByPath(logicalPath, versionTag, patch) {
		const written = writeTarget(this);
		if (written !== this) return written.setVersionMetadataByPath(logicalPath, versionTag, patch);
		const entry = MapMethods.get(this.#registry, logicalPath);
		if (!entry || !MapMethods.has(entry.versions, versionTag)) {
			throw new this.SlothletError("VERSION_NOT_FOUND", {
				version: versionTag,
				path: segmentsOf(logicalPath)
			});
		}
		const ve = MapMethods.get(entry.versions, versionTag);
		// #versionMetadataByModule is always populated at registerVersion time; the ?? {} fallback is defensive.
		const existing = /* v8 ignore next */ MapMethods.get(this.#versionMetadataByModule, ve.moduleID) ?? {};
		// version and path are injected fields that always take precedence over user-supplied fields.
		MapMethods.set(this.#versionMetadataByModule, ve.moduleID, {
			...existing,
			...(patch && typeof patch === "object" ? patch : {}),
			version: ve.versionTag,
			path: segmentsOf(logicalPath)
		});
	}

	/**
	 * Find the registered logical path that covers a dotted api pattern.
	 *
	 * @param {string} path - Dotted api path or hook pattern (e.g. "auth.login").
	 * @returns {string | null} The longest registered logical path that is a segment-prefix of
	 *   `path`, or `null` when no registered version covers it.
	 * @public
	 * @example
	 * versionManager.findLogicalPathFor("auth.login"); // "auth"
	 */
	findLogicalPathFor(path) {
		let best = null;
		for (const logicalPath of mapKeys(this.#registry)) {
			if (path === logicalPath || StringMethods.startsWith(path, `${logicalPath}.`)) {
				if (!best || logicalPath.length > best.length) best = logicalPath;
			}
		}
		return best;
	}

	/**
	 * Return a snapshot of all registered versions and the default tag for a logical path, in the shape consumers read.
	 *
	 * Each entry is `{ at, default, metadata, module, path, tag }`: a number, a boolean, the version-manager metadata, the
	 * mounted module's id, the real mounted path as segments (`["v1", "auth"]`, a dotted tag such as `2.3.0` stays one
	 * segment) and the tag. It is built fresh from the registry; the registry's own entry objects never leave this class.
	 *
	 * @param {string} logicalPath - Logical API path.
	 * @returns {{ versions: Object<string, { at: number, default: boolean, metadata: object, module: string, path: string[], tag: string }>, default: string | null } | undefined} Snapshot object, or `undefined` if the path is not registered.
	 * @example
	 * versionManager.list("auth");
	 * // { versions: { v1: { at: 1731800000000, default: false, metadata: {}, module: "auth_1", path: ["v1", "auth"], tag: "v1" }, v2: {...} }, default: "v2" }
	 * versionManager.list("unknown"); // undefined
	 */
	list(logicalPath) {
		const entry = MapMethods.get(this.#registry, logicalPath);
		if (!entry) return undefined;

		const versions = {};
		for (const ofEntry of mapEntries(entry.versions)) {
			const tag = ofEntry[0],
				ve = ofEntry[1];
			// The same version metadata versioning.metadata.get() and the dispatcher read, with the injected version and path.
			// #versionMetadataByModule is always populated at registerVersion time; the ?? fallback is defensive.
			const stored = /* v8 ignore next */ MapMethods.get(this.#versionMetadataByModule, ve.moduleID) ?? {
				version: ve.versionTag,
				path: segmentsOf(logicalPath)
			};
			versions[tag] = {
				at: ve.at,
				default: ve.isDefault,
				metadata: { ...stored, path: copyList(stored.path) },
				module: ve.moduleID,
				path: copyList(ve.versionedParts),
				tag: ve.versionTag
			};
		}
		return { versions, default: this.getDefaultVersion(logicalPath) };
	}

	/**
	 * Explicitly override the default version for a logical path at runtime.
	 * Clears any previous explicit defaults and marks only the specified tag.
	 *
	 * @param {string} logicalPath - Logical API path.
	 * @param {string} versionTag - Version tag to set as default.
	 * @returns {void}
	 * @throws {SlothletError} When the version tag is not registered for the path.
	 * @example
	 * versionManager.setDefault("auth", "v1");
	 */
	setDefault(logicalPath, versionTag) {
		const written = writeTarget(this);
		if (written !== this) return written.setDefault(logicalPath, versionTag);
		const entry = MapMethods.get(this.#registry, logicalPath);
		if (!entry) {
			throw new this.SlothletError("VERSION_NOT_FOUND", {
				version: versionTag,
				path: segmentsOf(logicalPath)
			});
		}
		if (!MapMethods.has(entry.versions, versionTag)) {
			throw new this.SlothletError("VERSION_NOT_FOUND", {
				version: versionTag,
				path: segmentsOf(logicalPath)
			});
		}
		// Clear all explicit defaults, then set the requested one
		for (const ve of mapValues(entry.versions)) {
			ve.isDefault = false;
		}
		MapMethods.get(entry.versions, versionTag).isDefault = true;
	}

	// ─── Default version resolution ─────────────────────────────────────────

	/**
	 * Determine the default version tag for a logical path.
	 *
	 * Algorithm:
	 * 1. Return the first version entry with `isDefault === true`.
	 * 2. Otherwise, normalise all tags, sort descending, return highest.
	 * 3. Return `null` when no versions are registered.
	 *
	 * @param {string} logicalPath - Logical API path.
	 * @returns {string | null} The default version tag, or `null`.
	 * @example
	 * // Given: ["v1", "v3", "v8", "v2"]
	 * versionManager.getDefaultVersion("auth"); // "v8"
	 */
	getDefaultVersion(logicalPath) {
		const entry = MapMethods.get(this.#registry, logicalPath);
		// entry is always populated before getDefaultVersion is called (registered before dispatch);
		// this null-guard is a defensive fallback.
		/* v8 ignore if */
		if (!entry || MapMethods.size(entry.versions) === 0) return null;

		// Step 1: explicit default flag
		for (const ofEntry of mapEntries(entry.versions)) {
			const tag = ofEntry[0],
				ve = ofEntry[1];
			if (ve.isDefault) return tag;
		}

		// Step 2: highest-version algorithm
		const tags = mapKeysToArray(entry.versions);
		if (tags.length === 1) return tags[0];

		// Sort descending by normalised tuple; preserve original tag
		const sorted = ArrayMethods.sort(
			mapList(tags, (tag) => ({ tag, tuple: normaliseVersionTag(tag) })),
			(a, b) => {
				const cmp = compareTuples(a.tuple, b.tuple);
				if (cmp !== 0) return cmp;
				// Tiebreak: prefer stable over pre-release (shorter suffix = stable)
				const aSuffix = regExpMatch(/[-+]/, a.tag) ? 1 : 0;
				const bSuffix = regExpMatch(/[-+]/, b.tag) ? 1 : 0;
				return aSuffix - bSuffix;
			}
		);

		return sorted[0].tag;
	}

	// ─── Discriminator ───────────────────────────────────────────────────────

	/**
	 * Run the configured discriminator and return the winning version tag.
	 *
	 * When the configured `versionDispatcher` is a string, reads that key from
	 * `caller.version.metadata`. When it is a function, calls it with `(allVersions, caller)`.
	 *
	 * @param {string} logicalPath - Logical API path.
	 * @param {object} allVersions - Pre-built allVersions arg (see `buildAllVersionsArg`).
	 * @param {object} caller - Pre-built caller arg (see `buildCallerArg`).
	 * @returns {string | null} Resolved version tag, or `null` to fall through to default.
	 * @example
	 * const tag = versionManager.resolveForPath("auth", allVersions, caller); // "v2"
	 */
	resolveForPath(logicalPath, allVersions, caller) {
		const discriminator = this.slothlet.config?.versioning?.dispatcher ?? "version";

		let resolvedTag = null;

		if (typeof discriminator === "string") {
			// String: look up key in caller's versionMetadata
			resolvedTag = caller?.version?.metadata?.[discriminator] ?? null;
		}
		// Config validation ensures discriminator is always a string or a function.
		if (typeof discriminator === "function") {
			try {
				resolvedTag = discriminator(allVersions, caller);
			} catch {
				resolvedTag = null;
			}
		}

		if (resolvedTag == null) return null;

		// Validate the returned tag is registered for this path
		const entry = MapMethods.get(this.#registry, logicalPath);
		if (!entry || !MapMethods.has(entry.versions, resolvedTag)) {
			this.slothlet.debug("versioning", {
				key: "DEBUG_VERSION_RESOLVED",
				version: null,
				apiPath: logicalPath,
				// A function dispatcher called from host code has no caller.
				callerModule: caller?.module ?? null
			});
			return null;
		}

		this.slothlet.debug("versioning", {
			key: "DEBUG_VERSION_RESOLVED",
			version: resolvedTag,
			apiPath: logicalPath,
			// A function dispatcher called from host code has no caller.
			callerModule: caller?.module ?? null
		});

		return resolvedTag;
	}

	// ─── Discriminator argument builders ────────────────────────────────────

	/**
	 * Build the `versions` argument passed to function dispatchers.
	 *
	 * Keyed by version tag. Each entry carries the version's user `metadata` (what `metadata.get` reads for its path)
	 * and its `version` record (`{ tag, default, metadata }`, the shape of the add option `version`; its `metadata` is
	 * the version-manager store).
	 *
	 * @param {string} logicalPath - Logical API path.
	 * @returns {object} Object keyed by version tag.
	 * @example
	 * versionManager.buildAllVersionsArg("auth");
	 * // { v1: { metadata: {...}, version: { tag: "v1", default: true, metadata: {...} } } }
	 */
	buildAllVersionsArg(logicalPath) {
		const entry = MapMethods.get(this.#registry, logicalPath);
		// Dispatcher is only created after registerVersion, so logicalPath is always
		// in #registry when buildAllVersionsArg is called — defensive guard.
		/* v8 ignore if */
		if (!entry) return {};

		const defaultTag = this.getDefaultVersion(logicalPath);
		const result = {};

		for (const ofEntry of mapEntries(entry.versions)) {
			const tag = ofEntry[0],
				ve = ofEntry[1];
			// Resolve the mounted UnifiedWrapper for this versioned path to get its user metadata.
			// Use versionedParts (segment array) to avoid re-splitting versionedPath on ".", which
			// would fragment dotted version tags like "2.3.0" into ["2","3","0"].
			const mountedWrapper = this.#walkApiPath(ve.versionedParts);
			// metadata handler and versionMetadataByModule are always present in normal usage.
			const userMetadata = /* v8 ignore next */ this.slothlet.handlers.metadata?.getMetadata?.(mountedWrapper) ?? {};
			const versionMetadata = /* v8 ignore next */ MapMethods.get(this.#versionMetadataByModule, ve.moduleID) ?? {};

			result[tag] = {
				metadata: userMetadata,
				version: { tag, default: tag === defaultTag, metadata: versionMetadata }
			};
		}

		return result;
	}

	/**
	 * Build the `caller` object handed to dispatchers, around hooks and permission records.
	 *
	 * `{ path, module, metadata, version }`: the calling leaf's api path as segments, its module id, its user metadata,
	 * and its `version` record (`{ tag, default, metadata }`) when the calling module is a registered version, else
	 * null. Null for a call from outside the api (no module caller).
	 *
	 * @param {object | null | undefined} callerWrapper - The caller's UnifiedWrapper (or its proxy).
	 * @returns {{ path: string[], module: string|null, metadata: object, version: { tag: string, default: boolean, metadata: object }|null }|null}
	 * @example
	 * versionManager.buildCallerArg(callerWrapper);
	 * // { path: ["v2", "auth", "login"], module: "auth-v2", metadata: {...}, version: { tag: "v2", default: false, metadata: {...} } }
	 */
	buildCallerArg(callerWrapper) {
		const internal = callerWrapper?.____slothletInternal;
		if (!internal) return null;
		const metadataHandler = this.slothlet.handlers.metadata;
		const system = metadataHandler?.getSystemMetadata?.(callerWrapper) ?? null;
		const callerModuleID = internal.moduleID ?? null;
		const callerVersionEntry = callerModuleID ? this.#findVersionEntryForModule(callerModuleID) : null;
		const module = system?.baseModuleID ?? (typeof callerModuleID === "string" ? stripComposite(callerModuleID) : null);
		// metadata handler is always present during normal dispatch.
		const userMetadata = /* v8 ignore next */ metadataHandler?.getMetadata?.(callerWrapper) ?? {};
		const path = Objects.freeze(this.pathSegments(String(internal.apiPath ?? "")));

		if (!callerVersionEntry) {
			return { path, module, metadata: userMetadata, version: null };
		}

		const defaultTag = this.getDefaultVersion(callerVersionEntry.logicalPath);
		// versionMetadataByModule always contains an entry for a registered versioned caller.
		const versionMetadata = /* v8 ignore next */ MapMethods.get(this.#versionMetadataByModule, callerModuleID) ?? {};

		return {
			path,
			module,
			metadata: userMetadata,
			version: { tag: callerVersionEntry.versionTag, default: callerVersionEntry.versionTag === defaultTag, metadata: versionMetadata }
		};
	}

	/**
	 * Split a dotted api path into its segments, keeping a registered version's tag whole (`"2.3.0.auth.login"` →
	 * `["2.3.0", "auth", "login"]`).
	 *
	 * @param {string} apiPath - Dotted api path.
	 * @returns {string[]} Its segments.
	 * @package
	 * @example
	 * versionManager.pathSegments("2.3.0.auth"); // ["2.3.0", "auth"]
	 */
	pathSegments(apiPath) {
		if (typeof apiPath !== "string" || apiPath === "") return [];
		let best = null;
		for (const ofEntry of mapEntries(this.#registry)) {
			for (const ve of mapValues(ofEntry[1].versions)) {
				const prefix = ve.versionedPath;
				if (
					typeof prefix === "string" &&
					Arrays.isArray(ve.versionedParts) &&
					(apiPath === prefix || StringMethods.startsWith(apiPath, prefix + ".")) &&
					(!best || prefix.length > best.versionedPath.length)
				) {
					best = ve;
				}
			}
		}
		if (!best) return splitText(apiPath, ".");
		const rest = StringMethods.slice(apiPath, best.versionedPath.length + 1);
		return concatLists(mapList(best.versionedParts, String), rest ? splitText(rest, ".") : []);
	}

	/**
	 * What a version dispatcher stands for, when `value` is one: its logical path and how it resolves for the caller.
	 * @param {*} value - Any value (a node's impl).
	 * @returns {{ logicalPath: string, resolve: () => (object|null) }|null} The dispatcher's record, or null.
	 * @package
	 * @example
	 * versionManager.dispatcherOf(wrapper.____slothletInternal.impl)?.logicalPath; // "auth"
	 */
	dispatcherOf(value) {
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return null;
		return WeakMapMethods.get(DISPATCHERS, value) ?? null;
	}

	/**
	 * Find the VersionEntry record for a given moduleID by scanning the reverse-lookup map.
	 *
	 * @param {string} moduleID - Module ID.
	 * @returns {object | null} VersionEntry or `null`.
	 * @private
	 * @example
	 * this.#findVersionEntryForModule("auth_abc123"); // { logicalPath: "auth", versionTag: "v1", ... }
	 */
	#findVersionEntryForModule(moduleID) {
		const key = MapMethods.get(this.#moduleToVersionKey, moduleID);
		// key absence means moduleID was never registered as a versioned module — caller is unversioned.
		if (!key) return null;
		const entry = MapMethods.get(this.#registry, key.logicalPath);
		// #moduleToVersionKey and #registry are always kept in sync by registerVersion/unregisterVersion;
		// a missing registry entry here would indicate state corruption — defensive guard.
		/* v8 ignore if */
		if (!entry) return null;
		// versionTag in #moduleToVersionKey is always kept in sync with #registry entries.
		return /* v8 ignore next */ MapMethods.get(entry.versions, key.versionTag) ?? null;
	}

	/**
	 * Walk the live API tree from the root to the given dotted path.
	 *
	 * Returns the value at the path, or `undefined` if the path does not exist.
	 *
	 * @param {string} apiPath - Dotted API path (e.g. `"v2.auth"`).
	 * @returns {any} The value at the path or `undefined`.
	 * @private
	 * @example
	 * this.#walkApiPath("v2.auth"); // the api.v2.auth wrapper
	 */
	#walkApiPath(apiPath) {
		// apiPath is always a non-empty string or non-empty array at all call sites — defensive null guard.
		/* v8 ignore if */
		if (!apiPath) return undefined;
		let node = this.slothlet.api;
		// Accept string or string[]. When given an array the segments are used directly,
		// preventing a re-split that would fragment dotted version tags (e.g. "2.3.0").
		// All current callers pass pre-split arrays; the string-split path is a defensive fallback.
		const segments = Arrays.isArray(apiPath) ? apiPath : /* v8 ignore next */ splitText(apiPath, ".");
		for (let i = 0; i < segments.length; i++) {
			const segment = segments[i];
			// node can only be null/undefined if the API tree is partially torn down — defensive guard.
			/* v8 ignore if */
			if (node == null) return undefined;
			node = node[segment];
		}
		return node;
	}

	// ─── Dispatcher creation / update / teardown ────────────────────────────

	/**
	 * Create a native Proxy that dispatches property accesses to the correct versioned path.
	 *
	 * The dispatcher handles all property categories defined in the spec (framework
	 * internal keys, stable framework accessors, `then`, symbols, routing, etc.).
	 *
	 * @param {string} logicalPath - Logical API path this dispatcher covers.
	 * @returns {object} A Proxy instance for version-dispatched property access. The returned
	 *   value is a Proxy wrapping a frozen plain-object target; it is NOT the Proxy constructor.
	 * @example
	 * const proxy = versionManager.createDispatcher("auth");
	 * proxy.login; // resolves version then returns api.v2.auth.login
	 */
	createDispatcher(logicalPath) {
		const manager = this;
		const owner = this;
		// Brand the target so slothlet's OWN reserved marker keys (____isVersionDispatcher/____logicalPath)
		// are exempt from the module-private host gate by OBJECT IDENTITY, never by name (#283).
		const target = markFrameworkInternal({ ____isVersionDispatcher: true, ____logicalPath: logicalPath });
		const displayName = ArrayMethods.pop(splitText(logicalPath, "."));

		/** Resolve forced version or run discriminator; return tag or null. */
		const resolveVersion = () => {
			// The versioning state of the code calling: a run's own copy, once it changed it.
			const manager = owner.#flowManager(logicalPath);
			// Check for inline force-override symbol in ALS context
			// Note: user-supplied data from context.run() is stored in ctx.context (not ctx root),
			// so we read from ctx.context for Symbol-keyed overrides.
			const ctx = manager.slothlet.contextManager?.tryGetContext?.();
			const forcedVersion = ctx?.context?.[FORCE_VERSION_SYMBOL];
			if (forcedVersion) {
				const entry = MapMethods.get(manager.#registry, logicalPath);
				// entry is missing only in the window before teardownDispatcher's deletePath runs, which the suite cannot hold open.
				if (entry == null ? /* v8 ignore next */ undefined : MapMethods.has(entry.versions, forcedVersion)) return forcedVersion;
			}

			// Build discriminator arguments
			// currentWrapper = the module currently executing (the one calling into the dispatcher)
			// Per-flow identity: the discriminator routes on who is calling.
			const identity = manager.slothlet?.contextManager?.getCallerIdentity?.();
			const callerWrapper = identity?.currentWrapper ?? ctx?.currentWrapper ?? null;
			const allVersions = manager.buildAllVersionsArg(logicalPath);
			const caller = manager.buildCallerArg(callerWrapper);

			// Run discriminator
			let tag = manager.resolveForPath(logicalPath, allVersions, caller);
			// Code supplied to another module's call is routed as its caller only where every call of its ceiling would
			// be routed the same way (#597); where they disagree, none of their routings is taken and the default
			// applies. Routing decides no access: the version reached is gated for the supplier and every call of the
			// ceiling alike, so a version none of them may call is refused there.
			for (let ofIndex = 0, ofList = identityCeilings(identity); ofIndex < ofList.length; ofIndex++) {
				const ceiling = ofList[ofIndex];
				if (tag == null) break;
				if (manager.resolveForPath(logicalPath, allVersions, manager.buildCallerArg(ceiling)) !== tag) tag = null;
			}

			if (tag == null) {
				// Fall through to default
				tag = manager.getDefaultVersion(logicalPath);
				// tag is null only when no versions exist while the dispatcher is live;
				// it can happen in the window before teardownDispatcher's deletePath runs, which the suite cannot hold open.
				/* v8 ignore else */
				if (tag != null) {
					manager.slothlet.debug("versioning", {
						key: "DEBUG_VERSION_DEFAULT_USED",
						apiPath: logicalPath,
						version: tag
					});
				}
			}

			return tag;
		};

		/** Resolve version tag and return the versioned namespace wrapper. */
		const resolveVersionedWrapper = () => {
			const versionTag = resolveVersion();
			// resolveVersion() only returns null when no versions are registered;
			// teardownDispatcher ensures the dispatcher is removed before that happens.
			/* v8 ignore if */
			if (!versionTag) return null;
			// Build segment array rather than a dot string so that dotted version tags
			// (e.g. "2.3.0") are kept atomic and not re-fragmented by #walkApiPath.
			return manager.#walkApiPath(concatLists([versionTag], splitText(logicalPath, ".")));
		};

		// Install util.inspect.custom directly on the target object.
		// Node's util.inspect reads this symbol from the physical proxy target (bypassing
		// all proxy traps), so it MUST be an own property of `target` — not just available
		// via the get trap — for util.inspect(api.auth) to show the resolved versioned
		// namespace content instead of the raw dispatcher target.
		target[Symbols.for("nodejs.util.inspect.custom")] = function (_depth, options, inspectFn) {
			const vw = resolveVersionedWrapper();
			if (vw) {
				try {
					return typeof inspectFn === "function" ? inspectFn(vw, options) : inspect(vw, options);
				} catch {
					// inspect() almost never throws on a Proxy; last-resort guard.
					/* v8 ignore next */
					void 0;
				}
			}
			// Fallback: no versioned wrapper could be resolved (either no versions are
			// registered yet, or the registry is populated but the mounted wrapper is not
			// reachable in the live API tree).
			const entry = MapMethods.get(manager.#registry, logicalPath);
			const versions = entry ? mapKeysToArray(entry.versions) : [];
			return { path: splitText(logicalPath, "."), versions };
		};

		const handlers = {
			/**
			 * Get trap — routes property access based on the version resolution algorithm.
			 * @param {object} t - Raw proxy target.
			 * @param {string|symbol} prop - Property being accessed.
			 * @returns {any} Resolved property value.
			 */
			get(t, prop) {
				// ── 1. Framework internal keys → undefined ────────────────────────
				if (typeof prop === "string") {
					if (prop === "____slothletInternal" || prop === "____impl" || prop === "____state" || prop === "____invalid") {
						return undefined;
					}
				}

				// ── 2. Stable framework accessors → fixed values ─────────────────
				if (prop === "____isVersionDispatcher") return true;
				// UnifiedWrapper intercepts these at its own handlers before delegating to impl[prop].
				/* v8 ignore if */
				if (prop === "____materializeOnCreate") return false;
				/* v8 ignore if */
				if (prop === "____displayName") return displayName;
				/* v8 ignore if */
				if (prop === "___materialize") return () => {};
				/* v8 ignore if */
				if (prop === "length") return 0;
				/* v8 ignore if */
				if (prop === "name") return displayName;

				// ── 3. then → undefined (not a Promise/thenable) ─────────────────
				// UnifiedWrapper intercepts "then" at L2350 before delegating to impl[prop].
				/* v8 ignore if */
				if (prop === "then") return undefined;

				// ── 4. constructor ────────────────────────────────────────────
				// UnifiedWrapper intercepts "constructor" at L2351 before delegating to impl[prop].
				/* v8 ignore if */
				if (prop === "constructor") return NativeObject;

				// ── 5. Symbol.toStringTag → delegate to resolved versioned wrapper ─
				if (prop === Symbol.toStringTag) {
					const vw = resolveVersionedWrapper();
					// vw is null only if no versions remain while dispatcher is live — defensive guard.
					/* v8 ignore if */
					if (!vw) return "Object";
					return vw[Symbol.toStringTag];
				}

				// ── 6. util.inspect.custom ────────────────────────────────────────
				// Primary path: util.inspect.custom is installed as an own property on `target`
				// before the proxy is created, so Node's util.inspect reads it directly from
				// the target (bypassing all proxy traps). This get-trap case is a secondary path
				// reached by explicit property access — e.g. dispatcherProxy[util.inspect.custom]
				// or UnifiedWrapper's impl-delegation when a UW wraps this dispatcher as its impl.
				if (prop === inspect.custom) {
					return (_depth, options, inspectFn) => {
						const vw = resolveVersionedWrapper();
						if (vw) {
							try {
								return typeof inspectFn === "function" ? inspectFn(vw, options) : inspect(vw, options);
							} catch {
								// inspect() almost never throws on a Proxy; last-resort guard.
								/* v8 ignore next */
								void 0; // fallthrough to fallback below
							}
						}
						// Fallback when no mounted versioned wrapper can be resolved for this dispatcher,
						// including direct dispatcher use before any versions are registered.
						const entry = MapMethods.get(manager.#registry, logicalPath);
						const versions = entry ? mapKeysToArray(entry.versions) : [];
						return { path: splitText(logicalPath, "."), versions };
					};
				}

				// ── 7. toString ───────────────────────────────────────────────────
				if (prop === "toString") return () => `[VersionDispatcher: ${logicalPath}]`;

				// ── 8. valueOf ────────────────────────────────────────────────────
				if (prop === "valueOf") return () => dispatcherProxy;

				// ── 9. toJSON ─────────────────────────────────────────────────────
				if (prop === "toJSON") return () => undefined;

				// ── 10. All other symbols → undefined ─────────────────────────────
				if (typeof prop === "symbol") return undefined;

				// ── 12. Inline version override already handled inside resolveVersion ─
				// ── 13. Version-routing dispatch (user-defined properties) ──────────
				const versionTag = resolveVersion();
				// versionTag is null only if no versions exist while dispatcher is live;
				// it can happen in the window before teardownDispatcher's deletePath runs, which the suite cannot hold open.
				/* v8 ignore if */
				if (!versionTag) {
					throw new manager.SlothletError("VERSION_NO_DEFAULT", {
						path: segmentsOf(logicalPath)
					});
				}

				// Build segment array to avoid re-fragmenting dotted version tags (e.g. "2.3.0").
				const versionedWrapper = manager.#walkApiPath(concatLists([versionTag], splitText(logicalPath, ".")));
				// versionedWrapper can only be missing if the versioned path was removed
				// outside the VersionManager lifecycle — defensive guard.
				/* v8 ignore if */
				if (!versionedWrapper) return undefined;

				return versionedWrapper[prop];
			},

			/**
			 * Apply trap — dispatcher is a namespace, not a callable function.
			 * NOTE: This trap can only fire when the proxy target is a function.
			 * The target here is a plain object, so JS throws a native TypeError
			 * ("is not a function") BEFORE this trap is ever invoked.
			 * Kept for completeness per the spec; target must remain an object
			 * so that `typeof impl === "object"` in UnifiedWrapper.getTrap holds.
			 * @returns {never}
			 */
			/* v8 ignore next 5 */
			apply() {
				throw new manager.SlothletError("VERSION_DISPATCH_NOT_CALLABLE", {
					path: segmentsOf(logicalPath)
				});
			},

			/**
			 * Has trap — reports keys as union of all versioned path keys.
			 * @param {object} t - Raw proxy target.
			 * @param {string|symbol} key - Property to check.
			 * @returns {boolean}
			 */
			has(t, key) {
				// A key the target answers itself (its marker keys, Object.prototype's members) answers as the target does.
				if (Reflect.has(t, key)) return true;
				const entry = MapMethods.get(manager.#registry, logicalPath);
				// entry is always present when the dispatcher is live — defensive guard.
				/* v8 ignore if */
				if (!entry) return false;
				for (const ve of mapValues(entry.versions)) {
					const vw = manager.#walkApiPath(ve.versionedParts);
					// UW’s hasTrap finds child-wrapper properties directly on the auth wrapper
					// (via ___adoptImplChildren), bypassing prop-in-impl delegation; the true-return
					// is only reachable by accessing the raw dispatcher directly, which is not
					// possible through the public API — defensive guard.
					/* v8 ignore if */
					if (vw && key in vw) return true;
				}
				return false;
			},

			/**
			 * ownKeys trap — union of all versioned path keys.
			 * @param {object} t - Raw proxy target.
			 * @returns {Array<string|symbol>}
			 */
			ownKeys(t) {
				const keySet = setFrom(Reflect.ownKeys(t));
				const entry = MapMethods.get(manager.#registry, logicalPath);
				// entry is always present when dispatcher is live — dispatcher is torn down before registry is cleared.
				/* v8 ignore else */
				if (entry) {
					for (const ve of mapValues(entry.versions)) {
						const vw = manager.#walkApiPath(ve.versionedParts);
						// vw is always present for registered versioned paths — teardownDispatcher cleans up.
						/* v8 ignore else */
						if (vw) {
							for (let ofIndex = 0, ofList = Reflect.ownKeys(NativeObject(vw)); ofIndex < ofList.length; ofIndex++) {
								const k = ofList[ofIndex];
								SetMethods.add(keySet, k);
							}
						}
					}
				}
				return setToArray(keySet);
			},

			/**
			 * getOwnPropertyDescriptor trap.
			 *
			 * Returns a basic configurable+enumerable descriptor WITHOUT invoking the GET trap.
			 * This prevents version resolution (and user discriminator calls) from firing during
			 * property enumeration (e.g. Object.keys, for...in, collectPendingMaterializations).
			 * The actual value is lazily provided by the GET trap when the property is accessed.
			 *
			 * @param {object} t - Raw proxy target.
			 * @param {string|symbol} prop - Property name.
			 * @returns {PropertyDescriptor | undefined}
			 */
			getOwnPropertyDescriptor(t, prop) {
				const targetDesc = Reflect.getOwnPropertyDescriptor(t, prop);
				if (targetDesc) {
					if (!targetDesc.configurable) {
						// Non-configurable property mirrored from a defineProperty call.
						// Return the actual descriptor so V8's §10.5.5 invariant (trap must
						// report non-configurable when the target property is non-configurable)
						// and §10.5.8 get-trap invariant (get must return exact value for
						// non-configurable+non-writable property) are both satisfied.
						return targetDesc;
					}
					// Configurable target properties (e.g. ____isVersionDispatcher, ____logicalPath):
					// always report as configurable so version resolution retains maximum freedom.
					return { __proto__: null, configurable: true, enumerable: true, writable: false, value: t[prop] };
				}

				// Key not on raw target — return a stub without invoking resolveVersion(),
				// which would run the user discriminator function prematurely.
				return { __proto__: null, configurable: true, enumerable: true, writable: false, value: undefined };
			},

			/**
			 * PreventExtensions trap — refuses (#1071), so `Object.preventExtensions`, `Object.seal` and `Object.freeze`
			 * throw a `TypeError` and `Reflect.preventExtensions` answers `false`.
			 *
			 * The dispatcher answers for every version at its path: it lists the union of their members and takes new
			 * ones, which a non-extensible target can't square with the Proxy invariants. Without this trap the call
			 * lands on the raw target, and every key listing, descriptor read and definition throws afterwards.
			 *
			 * @returns {boolean} `false`: the node stays open.
			 */
			preventExtensions() {
				// A version dispatcher is closed like any api node's structure is: refused, unless the instance was created
				// with the freeze option on. It stays refused either way (#1071) — the dispatcher answers for every version
				// at its path and cannot hold a closed object's invariants — but with the option on the refusal is the
				// engine's own TypeError for `Object.preventExtensions` (the trap answers false, as on next), and with it
				// off the structure's own refusal answers, as closing any node's structure does.
				refuseStructureClose(manager.slothlet, "STRUCTURE_CLOSE_WHERE_CLOSING_DISPATCHER", logicalPath);
				return false;
			},

			/**
			 * defineProperty trap — forwards property definitions to the resolved versioned
			 * wrapper rather than allowing them to land on the raw dispatcher target.
			 *
			 * Without this trap, `Object.defineProperty(dispatcherProxy, prop, descriptor)`
			 * falls through to `Reflect.defineProperty(rawTarget, prop, descriptor)`. If the
			 * descriptor is non-configurable and non-writable, V8's proxy invariant (ES2024
			 * §10.5.6 step 28) requires the raw proxy target to also hold a non-configurable
			 * descriptor for that property; if not, V8 throws a TypeError. Meanwhile the `get`
			 * trap routes reads to the versioned wrapper which may not have the property at
			 * all, violating the §10.5.8 get-trap invariant.
			 *
			 * Error 1: a module writes a non-configurable property via `self.env.IS_TEST_MODE =`
			 * or `Object.defineProperty(self.env, "IS_TEST_MODE", { configurable: false })`.
			 * The get trap later routes to the versioned path, violating the invariant.
			 *
			 * Error 2: concurrent/sequential modules both call
			 * `Object.defineProperty(self.cache, "redisClient", { configurable: false })`.
			 * The second call throws "Cannot redefine property" because the first call
			 * permanently sealed the raw target.
			 *
			 * The fix: intercept here and forward the definition to the versioned wrapper's
			 * proxy, where the natural set-trap (or Reflect fallthrough) applies it correctly
			 * and the property is visible via the versioned path that `get` already routes to.
			 *
			 * ES2024 §10.5.6 step 28 invariant: if the trap returns true for a descriptor
			 * where `configurable === false`, V8 checks that the raw proxy target also has a
			 * matching non-configurable descriptor. We satisfy this by mirroring onto the raw
			 * target only AFTER a successful write to the versioned wrapper. Mirroring first
			 * would leave the raw target with an orphaned non-configurable property when vw
			 * rejects (e.g. the property was independently defined on the versioned path with
			 * an incompatible value). The §10.5.8 get-trap invariant would then be violated:
			 * `getOwnPropertyDescriptor` reports the raw-target descriptor while the get trap
			 * returns the differing value from vw — V8 throws a TypeError on the next read.
			 * A shadow preflight checks whether t would accept the descriptor without any
			 * mutation so both the raw target and vw remain untouched on failure.
			 * `Reflect.defineProperty` is used so a `false` return from the versioned
			 * wrapper's own trap propagates cleanly instead of throwing, as
			 * `Object.defineProperty` would on failure.
			 *
			 * @param {object} t - Raw dispatcher target.
			 * @param {string|symbol} prop - Property name.
			 * @param {PropertyDescriptor} descriptor - Descriptor to apply.
			 * @returns {boolean} `true` when both the versioned wrapper and the raw proxy
			 *   target accepted the definition; `false` when the shadow preflight predicts
			 *   `t` would reject the descriptor, or when the versioned wrapper's own trap
			 *   rejects the operation.
			 * @example
			 * // Propagates transparently — callers use the dispatcher proxy normally.
			 * Reflect.defineProperty(api.auth, "CACHE_TTL", { value: 300, configurable: false, writable: false });
			 * // The descriptor is written to the versioned wrapper (e.g. api.v2.auth) first.
			 * // Only after acceptance does the trap mirror the non-configurable descriptor
			 * // onto the raw dispatcher target to satisfy V8's §10.5.6 step 28 invariant.
			 * // A second call with a different value returns false (incompatible redefine)
			 * // without polluting the raw target or mutating the versioned wrapper.
			 */
			defineProperty(t, prop, descriptor) {
				const vw = resolveVersionedWrapper();
				// No versioned wrapper — only reachable when no versions are registered while
				// the dispatcher is still live, in the window before teardownDispatcher's deletePath runs.
				/* v8 ignore if */
				if (!vw) return Reflect.defineProperty(t, prop, descriptor);
				if (descriptor.configurable === false) {
					// Preflight whether t would accept this descriptor WITHOUT mutating t.
					// If t were mirrored first and vw then rejected (e.g. the property was
					// previously defined directly on the versioned path with an incompatible
					// value), t would be left with an orphaned non-configurable property.
					// The §10.5.8 get-trap invariant would be violated: GOPD reports the t
					// descriptor; get returns the differing vw value — V8 throws TypeError.
					const shadow = Objects.create(Reflect.getPrototypeOf(t));
					const currentDescriptor = Reflect.getOwnPropertyDescriptor(t, prop);
					if (currentDescriptor) {
						Reflect.defineProperty(shadow, prop, currentDescriptor);
					}
					// t is a fresh plain object made in createDispatcher() and never handed out, and
					// the preventExtensions trap above refuses every attempt to close the
					// dispatcher (#1071), so t stays extensible. The branch keeps the shadow
					// accurate should that ever change.
					/* v8 ignore if */
					if (!Reflect.isExtensible(t)) {
						Reflect.preventExtensions(shadow);
					}
					if (!Reflect.defineProperty(shadow, prop, descriptor)) return false;
					// t would accept. Write to vw first — on rejection t is untouched.
					if (!Reflect.defineProperty(vw, prop, descriptor)) return false;
					// Both accept. Mirror onto the raw proxy target so V8's §10.5.6 step 28
					// invariant is satisfied: the target must hold a matching non-configurable
					// descriptor whenever the trap returns true for configurable:false.
					return Reflect.defineProperty(t, prop, descriptor);
				}
				// configurable:true — V8's §10.5.6 step 28 does not apply; delegate directly.
				return Reflect.defineProperty(vw, prop, descriptor);
			},

			/**
			 * Set trap — delegates property assignment to the resolved versioned wrapper.
			 *
			 * Without this trap, the default `[[Set]]` path consults `[[GetOwnProperty]]` on
			 * the receiver (this proxy) via `OrdinarySetWithOwnDescriptor`. The dispatcher's
			 * `getOwnPropertyDescriptor` trap returns `{ writable: false }` for all unknown
			 * properties, causing `[[Set]]` to return false (throwing in strict mode) before
			 * the value is ever written — even on the first assignment.
			 *
			 * With this trap, assignments are forwarded to the real versioned wrapper's own
			 * `setTrap`, which performs the correct delete-then-`defineProperty` cycle with
			 * `configurable: true`, keeping the property perpetually reassignable.
			 *
			 * Special-case keys: the `get` trap returns fixed values (not delegating to the
			 * versioned wrapper) for a known set of keys — framework internals, stable
			 * accessors, well-known string props, and all symbols. Forwarding writes for those
			 * keys to the versioned wrapper would create invisible state: the write appears to
			 * succeed but is never observable through the dispatcher's `get` trap. To keep
			 * `set`/`get` behaviour consistent, writes to those keys are silently absorbed
			 * (return `true` without touching vw).
			 *
			 * Keys NOT absorbed (get delegates to vw): all user-defined string properties.
			 *
			 * @param {object} t - Raw dispatcher target.
			 * @param {string|symbol} prop - Property name.
			 * @param {any} value - Value to assign.
			 * @returns {boolean} `true` when the assignment succeeded.
			 * @example
			 * // self.cache is a versioned dispatcher; this now reaches self.v1.cache.setTrap
			 * self.cache.redisClient = client;
			 */
			set(t, prop, value) {
				// Absorb all symbol writes — including Symbol.toStringTag.
				// UnifiedWrapper computes Symbol.toStringTag dynamically on reads so forwarding
				// a write would create unobservable hidden state (get/set semantics inconsistent).
				// inspect.custom is likewise not meaningfully settable here.
				// All other symbols return undefined from get (case 10) — absorb silently.
				if (typeof prop === "symbol") return true;

				// Framework internal string keys — get returns undefined (case 1).
				if (prop === "____slothletInternal" || prop === "____impl" || prop === "____state" || prop === "____invalid") return true;

				// Stable framework accessors — get returns fixed non-vw values (case 2).
				if (
					prop === "____isVersionDispatcher" ||
					prop === "____materializeOnCreate" ||
					prop === "____displayName" ||
					prop === "___materialize" ||
					prop === "length" ||
					prop === "name"
				)
					return true;

				// Thenable / structural props — get returns fixed values (cases 3, 4, 7, 8, 9).
				if (prop === "then" || prop === "constructor" || prop === "toString" || prop === "valueOf" || prop === "toJSON") return true;

				const vw = resolveVersionedWrapper();
				// No versioned wrapper — only reachable when no versions are registered while
				// the dispatcher is still live, in the window before teardownDispatcher's deletePath runs.
				// Absorb silently: mutating the raw target would make the key visible via ownKeys
				// while get still throws VERSION_NO_DEFAULT (inconsistent set/get semantics).
				/* v8 ignore if */
				if (!vw) return true;
				// Delegate to the versioned wrapper's set trap (UnifiedWrapper.setTrap),
				// which performs the correct delete → defineProperty cycle so the property
				// remains configurable and can be reassigned on subsequent calls.
				return Reflect.set(vw, prop, value, vw);
			}
		};

		let dispatcherProxy;
		// A brand call on the dispatcher goes to the node of the version it resolves to now, as every other access does.
		dispatcherProxy = delegateFront(target, handlers, () => resolveVersionedWrapper() ?? undefined);
		// The mounted value is the proxy; brand it too so a merge/detection recognizes the dispatcher
		// by identity (#283) rather than by reading its marker through the gated getTrap.
		markFrameworkInternal(dispatcherProxy);
		WeakMapMethods.set(DISPATCHERS, dispatcherProxy, Objects.freeze({ logicalPath, resolve: resolveVersionedWrapper }));
		// Module code reads the dispatcher through a view that holds a later write to the versioned node it
		// resolves to then (#625), see runtime_selfView.
		registerVersionDispatcher(dispatcherProxy, { slothlet: manager.slothlet, resolve: resolveVersionedWrapper });
		return dispatcherProxy;
	}

	/**
	 * Rebuild (or create) the dispatcher proxy for a logical path and mount it
	 * on both `api` and `boundApi`.
	 *
	 * @param {string} logicalPath - Logical API path.
	 * @returns {Promise<void>|void} Settles once a new dispatcher is mounted; nothing when the path has one.
	 * @example
	 * await versionManager.updateDispatcher("auth");
	 */
	updateDispatcher(logicalPath) {
		// If the dispatcher is already mounted, it reads #registry dynamically on every access
		// so no re-mount is needed — the live proxy already reflects the updated registry state.
		// While its mount is still in flight, the caller waits on that mount.
		if (MapMethods.has(this.#dispatchers, logicalPath)) {
			return MapMethods.get(this.#dispatcherMounts, logicalPath);
		}

		const dispatcher = this.createDispatcher(logicalPath);
		MapMethods.set(this.#dispatchers, logicalPath, dispatcher);

		const parts = splitText(logicalPath, ".");
		const mountOptions = {
			collisionMode: "replace",
			moduleID: `versionDispatcher:${logicalPath}`,
			allowOverwrite: true,
			mutateExisting: false
		};

		// Mounting can wait on a lazy node along the path (#571), so the caller awaits it. A mount that
		// fails leaves no dispatcher recorded for the path. It runs after the path's previous mount, and
		// writes only while this dispatcher is still the path's: an unregister or shutdown can land while
		// it waits, and a write that was already under way when that happened is taken back out, unless
		// a newer dispatcher for the path has been registered since (its own mount follows this one).
		const { apiManager } = this.slothlet.handlers;
		const { api, boundApi } = this.slothlet;
		const previous = MapMethods.get(this.#dispatcherMounts, logicalPath);
		const isCurrent = () => MapMethods.get(this.#dispatchers, logicalPath) === dispatcher;
		const mount = async () => {
			const written = [];
			// ownThen, not the patch: each reaction only suppresses a rollback delete's rejection — no user code,
			// no self/context/caller read.
			const takeBack = () => promiseAll(mapList(written, (root) => ownThen(apiManager.deletePath(root, parts), undefined, () => {})));
			try {
				// Mount on api, then on boundApi.
				for (let ofIndex = 0, ofList = [api, boundApi]; ofIndex < ofList.length; ofIndex++) {
					const root = ofList[ofIndex];
					// api/boundApi are always set when updateDispatcher is called during normal registration.
					/* v8 ignore if */
					if (!root || !isCurrent()) continue;
					await apiManager.setValueAtPath(root, parts, dispatcher, mountOptions);
					listPush(written, root);
				}
			} catch (error) {
				// A tree written before the failure no longer shows the failed dispatcher.
				await takeBack();
				throw error;
			}
			if (!isCurrent() && !MapMethods.has(this.#dispatchers, logicalPath)) await takeBack();
		};
		// A previous step that failed has already been reported to its own caller; this mount runs either way.
		const mounting = PromiseMethods.then(
			previous ? PromiseMethods.then(previous, mount, mount) : mount(),
			() => {
				// A dispatcher mounted is a member the tree answers by: the host's fronts cache what they stand for by
				// the tree and the structure version (see `pathPlace` in handlers/unified-wrapper/run). A manager built
				// over a stand-in for the instance (as the integration suites do) has no fronts to bump.
				this.slothlet._bumpFrontEpoch?.();
				if (MapMethods.get(this.#dispatcherMounts, logicalPath) === mounting) MapMethods.delete(this.#dispatcherMounts, logicalPath);
			},
			(error) => {
				if (MapMethods.get(this.#dispatcherMounts, logicalPath) === mounting) MapMethods.delete(this.#dispatcherMounts, logicalPath);
				if (MapMethods.get(this.#dispatchers, logicalPath) === dispatcher) MapMethods.delete(this.#dispatchers, logicalPath);
				throw error;
			}
		);
		MapMethods.set(this.#dispatcherMounts, logicalPath, mounting);
		return mounting;
	}

	/**
	 * Tear down the dispatcher for a logical path, removing it from the API tree.
	 *
	 * @param {string} logicalPath - Logical API path.
	 * @returns {void}
	 * @example
	 * versionManager.teardownDispatcher("auth");
	 */
	teardownDispatcher(logicalPath) {
		// A mount still in flight finds its dispatcher gone and takes back what it writes (see updateDispatcher).
		MapMethods.delete(this.#dispatchers, logicalPath);

		const parts = splitText(logicalPath, ".");
		const { apiManager } = this.slothlet.handlers;
		const { api, boundApi } = this.slothlet;
		// The removal joins the path's ordering, after any mount in flight, and the path's next mount starts
		// only once it is done, so a removal that pauses cannot delete a dispatcher registered after it.
		const remove = async () => {
			// api/boundApi are null only after shutdown (teardownDispatcher is not called during shutdown) or before
			// init, and deletePath does not reject here; the hints cover those arms and the .catch() bodies.
			/* v8 ignore else */
			if (api) await ownThen(apiManager.deletePath(api, parts), undefined, /* v8 ignore next */ () => {});
			/* v8 ignore else */
			if (boundApi) await ownThen(apiManager.deletePath(boundApi, parts), undefined, /* v8 ignore next */ () => {});
		};
		const previous = MapMethods.get(this.#dispatcherMounts, logicalPath);
		const removing = PromiseMethods.then(previous ? PromiseMethods.then(previous, remove, remove) : remove(), () => {
			// A dispatcher removed is a member the tree answered by: the host's fronts cache what they stand for by the
			// tree and the structure version (see `pathPlace` in handlers/unified-wrapper/run). A manager built over a
			// stand-in for the instance (as the integration suites do) has no fronts to bump.
			this.slothlet._bumpFrontEpoch?.();
			if (MapMethods.get(this.#dispatcherMounts, logicalPath) === removing) MapMethods.delete(this.#dispatcherMounts, logicalPath);
		});
		MapMethods.set(this.#dispatcherMounts, logicalPath, removing);
	}

	// ─── Lifecycle hooks ─────────────────────────────────────────────────────

	/**
	 * Called after a versioned module is reloaded.
	 * Refreshes internal metadata and rebuilds the dispatcher for the affected path.
	 *
	 * @param {string} moduleID - Module ID that was reloaded.
	 * @returns {Promise<void>|void} Settles once a dispatcher it had to mount is mounted.
	 * @example
	 * await versionManager.onVersionedModuleReload("auth_abc");
	 */
	onVersionedModuleReload(moduleID) {
		const key = MapMethods.get(this.#moduleToVersionKey, moduleID);
		if (!key) return;

		const { logicalPath } = key;

		// Rebuild dispatcher to pick up any freshened state
		const mounted = this.updateDispatcher(logicalPath);

		this.slothlet.debug("versioning", {
			key: "DEBUG_VERSION_REGISTERED",
			version: key.versionTag,
			logicalPath,
			moduleID
		});
		return mounted;
	}

	/**
	 * Clear all internal state.
	 * Called automatically by the shutdown sequence.
	 *
	 * @returns {void}
	 * @example
	 * versionManager.shutdown();
	 */
	shutdown() {
		MapMethods.clear(this.#registry);
		MapMethods.clear(this.#versionMetadataByModule);
		MapMethods.clear(this.#moduleToVersionKey);
		MapMethods.clear(this.#dispatchers);
		MapMethods.clear(this.#dispatcherMounts);
	}
}
