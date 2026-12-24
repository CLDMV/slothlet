/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/module-manager.mjs
 *	@Date: 2026-05-27T11:22:33-07:00 (1779906153)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T20:54:33-08:00 (1798088073)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module discovery + mount handler.
 * @module @cldmv/slothlet/handlers/module-manager
 * @internal
 *
 * @description
 * Wraps the pure discovery / sort helpers with per-instance cache state and
 * exposes the addModule / addModules / removeModule mount methods. Discovery
 * results are cached on this handler so addModule(name) can resolve names
 * against a prior discover() call without re-walking the filesystem.
 *
 * Mounts go through `slothlet.handlers.apiManager.addApiComponent()` directly
 * (handler-to-handler), the same way slothlet's own load flow does. That call
 * accepts `collisionMode` from internal callers — only the public
 * `api.slothlet.api.add()` wrapper strips it. External code cannot reach
 * `addApiComponent` through the public api surface, so the public/internal
 * split is the security boundary; no per-call token is needed here.
 *
 * Pre-flight collision detection is exact-match only per S7: ancestor /
 * descendant overlap is permitted and merges per slothlet's standard
 * collisionMode behavior.
 */

import { ComponentBase } from "#factories/component-base";
import { internals as unifiedWrapperInternals } from "#handlers/unified-wrapper";
import { MODULE_MANIFEST } from "#handlers/metadata";
import { SlothletError } from "#errors";
import { assertOptionKeys } from "#helpers/config-schema";
import { recordOperation } from "#helpers/flow-stores";
import { sortModules } from "#helpers/module-sort";
import { segmentsOf } from "#helpers/segments";
import {
	ArrayMethods,
	Arrays,
	listPush,
	Map,
	mapEntries,
	mapList,
	MapMethods,
	mapValues,
	mapValuesToArray,
	Math,
	Number,
	Numbers,
	promiseAll,
	RegExpMethods,
	regExpSplit,
	splitText,
	String,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const { selfModuleReader } = unifiedWrapperInternals("lib/handlers/module-manager");

/**
 * Default collision policy passed to slothlet's underlying `addApiComponent()`
 * call. Matches slothlet's own default (`"merge"`) so the helper does not
 * impose stricter intermediate-namespace behavior than the host configured.
 *
 * Exact-mountPath collision detection runs separately as a pre-flight check
 * in `#mountSingle()` per S7 — that throws `MODULE_MOUNT_COLLISION` whether
 * the underlying collision mode is "merge" or "error". Ancestor/descendant
 * overlap (per S7's resolution) flows through slothlet's underlying mode.
 *
 * @type {string}
 */
const DEFAULT_MODULE_COLLISION_MODE = "merge";

/**
 * The collision mode a modules method was given: `options.collision` as a bare mode string, or its `mode`.
 * @param {object} options - The method's options.
 * @returns {string} The mode, or {@link DEFAULT_MODULE_COLLISION_MODE} when none is given.
 * @private
 */
function collisionModeOf(options) {
	const collision = options.collision;
	if (typeof collision === "string") return collision;
	if (collision !== null && typeof collision === "object" && collision.mode !== undefined) return collision.mode;
	return DEFAULT_MODULE_COLLISION_MODE;
}

/**
 * @typedef {import("../helpers/module-discovery.mjs").DiscoverResult} DiscoverResult
 * @typedef {import("../helpers/module-discovery.mjs").DiscoverOptions} DiscoverOptions
 */

/**
 * @typedef {object} AddModuleOptions
 * @property {string|{mode?: "skip"|"warn"|"replace"|"merge"|"merge-replace"|"error"}} [collision] - `collision.mode` (or the mode as a bare string): per-mount override; defaults to "merge" (matches `DEFAULT_MODULE_COLLISION_MODE`). Use "error" to throw on any pre-flight mount collision against api-manager's `addHistory`.
 * @property {string} [version] - When the discovery cache holds multiple versions of the same `name`, mount only the entry whose package.json version matches.
 * @property {DiscoverOptions} [discover] - Options to forward to the lazy discover() call if the cache is empty. Ignored when the cache already holds data.
 */

/**
 * @typedef {object} AddModulesOptions
 * @property {string|{mode?: "skip"|"warn"|"replace"|"merge"|"merge-replace"|"error"}} [collision] - `collision.mode` (or the mode as a bare string): per-call collision policy passed to every mount. Defaults to "merge" (matches `DEFAULT_MODULE_COLLISION_MODE`); use "error" to throw on any pre-flight mount collision.
 * @property {"throw"|"rollback"|"best-effort"} [failure="throw"] - Failure policy. `throw` (default): throw on first failure, leave mounted entries in place. `rollback`: throw on first failure, remove every entry mounted in this call. `best-effort`: collect failures, return aggregate `{ mounted, failed }`.
 * @property {number} [concurrency=1] - Mount concurrency. `1` (default) = serial. Higher values mount in parallel batches.
 */

/**
 * @typedef {object} MountResult
 * @property {string} module - The module id api.add() returned for the mount.
 * @property {string} package - The package name.
 * @property {string[]} mount - Segments of the path used at the time of mount, including any version prefix.
 * @property {DiscoverResult} found - The discovery result the module was mounted from.
 * @property {{default: boolean, tag: string}|null} version - Versioning descriptor when the module mounted under a `vMAJOR.<mount>` prefix (multi-version case from `#buildVersionConfigs`), otherwise `null`. `tag` is the slothlet version tag (`vMAJOR`); `default` indicates whether this entry is the default for the unversioned dispatch path.
 */

/**
 * @typedef {object} FailureEntry
 * @property {DiscoverResult|string} item - The cache entry or name that failed.
 * @property {Error} error
 */

/**
 * Module discovery + mount handler.
 * @class
 * @extends ComponentBase
 */
export class ModuleManager extends ComponentBase {
	/**
	 * Property name used by slothlet's auto-discovery initialization loop.
	 * @type {string}
	 * @static
	 */
	static slothletProperty = "moduleManager";

	/**
	 * Per-(package + version) cache of validated discovery results.
	 * Keyed by `${package}@${version}`. Populated by `discover()` and
	 * `addDiscovered()`; consumed by `addModule(name)` for name-based mounts.
	 * @type {Map<string, DiscoverResult>}
	 * @private
	 */
	#cache = new Map();

	/**
	 * Records of modules mounted via this manager. Keyed by `${package}@${version}`.
	 * Tracks moduleID + the mountPath used so removeModule() can resolve a name
	 * back to its mount and so re-discover can detect stale mounts.
	 * @type {Map<string, MountResult>}
	 * @private
	 */
	#mounted = new Map();

	/**
	 * Every result this instance's `discover()` returned. `addModule` / `addModules` mount an object only when it is
	 * one of these: a result is recognised by identity, never by its shape, so an object built to look like one (or a
	 * copy of one) is refused rather than mounted unvalidated. The results themselves are frozen by discovery.
	 * @type {WeakSet<DiscoverResult>}
	 * @private
	 */
	#issued = new WeakSet();

	/**
	 * @param {object} slothlet - Parent slothlet instance.
	 */
	constructor(slothlet) {
		super(slothlet);
	}

	// ─── Discovery ─────────────────────────────────────────────────────────

	/**
	 * Walk the filesystem for slothlet modules, validate manifests, dedupe, and
	 * replace the discovery cache with the new results. Returns the sorted
	 * candidate list using sortModules's default comparator.
	 *
	 * Emits `modules:discover-start` before the walk and
	 * `modules:discover-complete` after the cache is populated.
	 *
	 * @param {DiscoverOptions} [options]
	 * @returns {Promise<DiscoverResult[]>} Validated discovery results in walk order (apply `sortModules()` for deterministic ordering).
	 * @throws {SlothletError} `MODULE_DISCOVERY_REQUIRES_NODE` in a browser, which has no filesystem to walk.
	 */
	async discover(options = {}) {
		assertOptionKeys(options, "slothlet.api.modules.discover");
		// Discovery walks the filesystem for module packages, which a browser does not have: refuse it by name
		// rather than fail on a missing Node builtin (#817). modules.add() with no target and modules.add(name) run it too.
		if (this.slothlet.envTarget === "browser") {
			throw new SlothletError("MODULE_DISCOVERY_REQUIRES_NODE", { operation: ["slothlet", "api", "modules", "discover"] });
		}
		await this.#emit("modules:discover-start", { root: options.root, options });
		// Dynamically imported to keep module-manager free of static node:fs references.
		// This allows module-manager to be safely imported in browser/bundler contexts
		// where node:fs is not available; the import only fires when discover() is called.
		const { discoverModules } = await import("#helpers/module-discovery");
		const found = await discoverModules(options, {
			warn: ({ package: name, manifest }) =>
				new this.slothlet.SlothletWarning("WARNING_MODULE_MANIFEST_FORMAT_1", { package: name, manifest })
		});
		MapMethods.clear(this.#cache);
		for (let ofIndex = 0, ofList = found; ofIndex < ofList.length; ofIndex++) {
			const result = ofList[ofIndex];
			const key = `${result.package}@${result.manifest.version}`;
			MapMethods.set(this.#cache, key, result);
			WeakSetMethods.add(this.#issued, result);
		}
		await this.#emit("modules:discover-complete", {
			found,
			stale: this.getStaleMounts()
		});
		return found;
	}

	/**
	 * Whether `value` is a discover result this instance's `discover()` returned. `modules.add()` takes one of these
	 * back as a module to mount and reads any other object as options: a result is told apart by where it came from,
	 * never by its shape.
	 * @param {unknown} value - Any value.
	 * @returns {boolean} True for a result this instance's discovery produced.
	 */
	issued(value) {
		return value !== null && typeof value === "object" && WeakSetMethods.has(this.#issued, value);
	}

	/**
	 * Pure sort wrapper. Forwards to `sortModules()` without touching cache state.
	 *
	 * @param {DiscoverResult[]} results
	 * @param {(a: DiscoverResult, b: DiscoverResult) => number} [comparator]
	 * @returns {DiscoverResult[]}
	 */
	sort(results, comparator) {
		return sortModules(results, comparator);
	}

	/**
	 * Return the list of modules currently in the discovery cache.
	 * @returns {DiscoverResult[]}
	 */
	getDiscoveryCache() {
		return mapValuesToArray(this.#cache);
	}

	/**
	 * Empty the discovery cache. Does not affect already-mounted modules.
	 * @returns {void}
	 */
	clearDiscoveryCache() {
		MapMethods.clear(this.#cache);
	}

	/**
	 * Compute the stale-mount set per S3b: mounted modules that did not surface
	 * in the most recent `discover()` cache. Host calls this after re-discovery
	 * to decide what to unmount.
	 *
	 * @returns {MountResult[]} Mounts whose `${package}@${version}` is no longer in the cache.
	 */
	getStaleMounts() {
		const stale = [];
		for (const ofEntry of mapEntries(this.#mounted)) {
			const key = ofEntry[0],
				mountResult = ofEntry[1];
			if (!MapMethods.has(this.#cache, key)) {
				listPush(stale, mountResult);
			}
		}
		return stale;
	}

	// ─── Mount ─────────────────────────────────────────────────────────────

	/**
	 * Mount a single module — by name (cache lookup), by a DiscoverResult this
	 * instance's discover() returned, or with a lazy-trigger discover() if the
	 * name is not cached. Any other object is refused as an invalid argument.
	 *
	 * @param {string|DiscoverResult} nameOrResult
	 * @param {AddModuleOptions} [options]
	 * @param {number} [mountRank] - The mount rank the mount's caller took at its own entry, before its
	 *   first await; taken at the add itself when none was handed in (#2139).
	 * @returns {Promise<MountResult>}
	 * @throws {SlothletError} `MODULE_PACKAGE_NOT_FOUND` when a name cannot be resolved.
	 * @throws {SlothletError} `INVALID_ARGUMENT` when `nameOrResult` is an object this instance's discover() did not return.
	 * @throws {SlothletError} `MODULE_MOUNT_COLLISION` when the exact mountPath is already occupied and `collisionMode` is `"error"`.
	 */
	async addModule(nameOrResult, options = {}, writer = selfModuleReader(this.slothlet), mountRank) {
		assertOptionKeys(options, "slothlet.api.modules.add.one", "slothlet.api.modules.add");
		const collisionMode = collisionModeOf(options);
		const discoverResult = await this.#resolveToDiscoverResult(nameOrResult, options);
		await this.#emit("modules:mount-start", { items: [nameOrResult], options });
		// addModule is single-item by contract — no multi-version routing here
		// (a single DiscoverResult cannot be "multiple versions of itself").
		// Callers that want multi-version mounting use addModules with the
		// resolved DiscoverResult[] of every version.
		const mountResult = await this.#mountSingle(discoverResult, collisionMode, null, writer, mountRank);
		// Reinstall routine stacks for the just-mounted module (#362) — see the fuller rationale on the
		// identical call in addModules(). addModule() has its own single-item mount path (not routed
		// through addModules()), so it needs its own rebuildStacks() call; without it a module mounted
		// via addModule() never gets its configured routines' stacked callables installed.
		await this.slothlet.handlers.routineManager?.rebuildStacks(this.slothlet.api);
		await this.#emit("modules:loaded", { mounted: [mountResult] });
		return mountResult;
	}

	/**
	 * Mount a list of modules.
	 *
	 * @param {Array<string|DiscoverResult>} items - Heterogeneous array; strings resolved through the discovery cache,
	 *   objects only as results this instance's discover() returned (any other object refuses the whole batch).
	 * @param {AddModulesOptions} [options]
	 * @returns {Promise<MountResult[] | {mounted: MountResult[], failed: FailureEntry[]}>} Plain array under `throw`/`rollback`; aggregate object under `best-effort`.
	 */
	async addModules(items, options = {}, writer = selfModuleReader(this.slothlet)) {
		if (!Arrays.isArray(items)) {
			throw new SlothletError("INVALID_ARGUMENT", {
				argument: "items",
				expected: "array of string|DiscoverResult",
				received: typeof items
			});
		}
		assertOptionKeys(options, "slothlet.api.modules.add.batch", "slothlet.api.modules.add");
		const onFailure = options.failure ?? "throw";
		const concurrency = Math.max(1, Number(options.concurrency) || 1);
		const collisionMode = collisionModeOf(options);

		if (!ArrayMethods.includes(["throw", "rollback", "best-effort"], onFailure)) {
			throw new SlothletError("INVALID_ARGUMENT", {
				argument: "options.failure",
				expected: "throw|rollback|best-effort",
				received: String(onFailure)
			});
		}

		// The mount ranks are taken here, in list order, before the first await: each module of the
		// batch holds the number its position gives it, whoever's build lands first (#2139). Taken
		// after the awaits instead, a later item could arm before an earlier one and take the smaller
		// number (#2139 review).
		const mountRanks = mapList(items, () => this.slothlet.handlers.ownership?.takeMountRank?.());
		// Resolve all items to DiscoverResults up front so name lookups happen
		// once. Cache misses surface as MODULE_PACKAGE_NOT_FOUND now, before
		// any mount runs — easier to roll back nothing than something.
		const resolved = [];
		for (let ofIndex = 0, ofList = items; ofIndex < ofList.length; ofIndex++) {
			const item = ofList[ofIndex];
			listPush(resolved, await this.#resolveToDiscoverResult(item, options));
		}

		// G7 multi-version mounting (case 2): if the resolved set has two or
		// more entries sharing a packageName, route every entry in that group
		// through slothlet's versionConfig so each lands at a versioned mount
		// path (and a dispatcher at the plain mountPath routes between them).
		// Highest semver in each group becomes the registered default version.
		const versionConfigs = this.#buildVersionConfigs(resolved);

		await this.#emit("modules:mount-start", { items, options });
		let outcome;
		if (concurrency === 1) {
			outcome = await this.#mountSerial(resolved, collisionMode, onFailure, versionConfigs, writer, mountRanks);
		} else {
			outcome = await this.#mountParallel(resolved, collisionMode, onFailure, concurrency, versionConfigs, writer, mountRanks);
		}
		// Reinstall routine stacks for whatever just mounted (#362). Every other post-load mount path
		// that composes a component onto the live tree — `api.slothlet.api.add()` (see api_builder's
		// add/remove) — calls rebuildStacks() itself once the mount completes; this path did not, so a
		// module mounted via addModule/addModules never got its configured routines' stacked callables
		// installed. The reactive self-heal cannot cover it either: it deliberately no-ops during a
		// build (which these mounts are), and a mount-relative routine name can't even match until the
		// module's ownership endpoint is registered, which happens during that same build. rebuildStacks
		// is a safe no-op when no routines are configured / the api isn't ready, so it's unconditional
		// here, mirroring api.add(). Target `this.slothlet.api` — the base tree addApiComponent mounts
		// onto and that boundApi forwards to (same target runModeRoutines uses).
		await this.slothlet.handlers.routineManager?.rebuildStacks(this.slothlet.api);
		// Emit modules:loaded with the same shape returned to the caller.
		// For throw/rollback, outcome is the mounted array; for best-effort, it's the aggregate.
		const loadedPayload = Arrays.isArray(outcome) ? { mounted: outcome } : { mounted: outcome.mounted, failed: outcome.failed };
		await this.#emit("modules:loaded", loadedPayload);
		return outcome;
	}

	/**
	 * Unmount a previously-mounted module by package name (and optional version
	 * when multi-version mounts are in play).
	 *
	 * @param {string} name - Package name.
	 * @param {object} [opts]
	 * @param {string} [opts.version] - Disambiguator when more than one mounted entry shares the name.
	 * @param {object|null} [writer] - The calling module's wrapper, or null for host code; read where the call enters,
	 *   before any await, as the live runtime no longer knows the caller after one (#625).
	 * @returns {Promise<boolean>} `true` when something was unmounted, `false` when no matching mount was found.
	 * @throws {SlothletError} What {@link ApiManager#assertModuleRemovalOf} throws: module code removes every match or
	 *   none.
	 */
	async removeModule(name, opts = {}, writer = selfModuleReader(this.slothlet)) {
		assertOptionKeys(opts, "slothlet.api.modules.remove");
		const matches = [];
		for (const ofEntry of mapEntries(this.#mounted)) {
			const key = ofEntry[0],
				mountResult = ofEntry[1];
			if (mountResult.package !== name) continue;
			if (opts.version !== undefined && mountResult.found.manifest.version !== opts.version) continue;
			listPush(matches, { key, mountResult });
		}
		if (matches.length === 0) return false;
		// Module code: every match is checked before any is removed, so the removal is all or nothing (#625).
		const apiManager = this.slothlet.handlers.apiManager;
		if (writer !== null)
			for (let ofIndex = 0, ofList = matches; ofIndex < ofList.length; ofIndex++) {
				const { mountResult } = ofList[ofIndex];
				apiManager.assertModuleRemovalOf(mountResult.module, writer);
			}
		for (let ofIndex = 0, ofList = matches; ofIndex < ofList.length; ofIndex++) {
			const { key, mountResult } = ofList[ofIndex];
			await apiManager.removeApiComponent(mountResult.module, { writer });
			MapMethods.delete(this.#mounted, key);
		}
		return true;
	}

	// ─── Private helpers ───────────────────────────────────────────────────

	/**
	 * Resolve a `string|DiscoverResult` argument to a `DiscoverResult`, lazily
	 * triggering `discover()` if the cache is empty and the argument is a name.
	 * @param {string|DiscoverResult} arg
	 * @param {object} options - Passed through to lazy discover().
	 * @returns {Promise<DiscoverResult>}
	 * @throws {SlothletError} `INVALID_ARGUMENT` when `arg` is neither a name nor a result this instance's `discover()`
	 *   returned.
	 * @throws {SlothletError} `MODULE_PACKAGE_NOT_FOUND` when a name cannot be resolved after discovery.
	 * @private
	 */
	async #resolveToDiscoverResult(arg, options) {
		// Only a result this instance's discover() returned mounts as one: it was validated when discovered, and it is
		// frozen. Any other object, whatever its shape, is not a discover result.
		if (WeakSetMethods.has(this.#issued, arg)) return arg;
		if (typeof arg !== "string") {
			throw new SlothletError("INVALID_ARGUMENT", {
				argument: "module name or DiscoverResult",
				expected: "a package name, or a result this instance's discover() returned",
				received: arg === null ? "null" : typeof arg
			});
		}

		// Cache miss + lazy discover (G8 lazy-discover-on-empty fallback).
		if (MapMethods.size(this.#cache) === 0) {
			await this.discover(options.discover ?? {});
		}

		const candidates = [];
		for (const result of mapValues(this.#cache)) {
			if (result.package !== arg) continue;
			if (options.version !== undefined && result.manifest.version !== options.version) continue;
			listPush(candidates, result);
		}
		if (candidates.length === 0) {
			throw new SlothletError("MODULE_PACKAGE_NOT_FOUND", {
				package: arg
			});
		}
		if (candidates.length > 1) {
			// Multi-version cache hit + no version disambiguator. addModules
			// handles this by mounting each version; addModule wants exactly one.
			throw new SlothletError("INVALID_ARGUMENT", {
				argument: "version",
				expected: "version disambiguator (multi-version cache hit)",
				received: "undefined"
			});
		}
		return candidates[0];
	}

	/**
	 * Mount a single DiscoverResult via apiManager.addApiComponent().
	 * Performs the S7 pre-flight collision check (against the effective path
	 * when a versionConfig is supplied) before calling.
	 *
	 * @param {DiscoverResult} discoverResult
	 * @param {string} collisionMode
	 * @param {{version: string, default: boolean}|null} versionConfig - When non-null, mount under the versioned prefix per G7 multi-version handling.
	 * @param {number} [mountRank] - The mount rank the mount's caller took at its own entry; taken at the add when none was handed in (#2139).
	 * @returns {Promise<MountResult>}
	 * @private
	 */
	async #mountSingle(discoverResult, collisionMode, versionConfig, writer, mountRank) {
		const mountPathDotted = ArrayMethods.join(discoverResult.mount, ".");
		const effectiveMountPath = versionConfig?.version ? `${versionConfig.version}.${mountPathDotted}` : mountPathDotted;

		// S7 helper-layer collision enforcement: the caller-supplied
		// `collisionMode` controls exact-mount collision policy at this
		// layer. "error" throws MODULE_MOUNT_COLLISION when the EFFECTIVE
		// mount path (including any version prefix) is occupied. All other
		// modes defer to slothlet's underlying behavior; ancestor/descendant
		// overlap is permitted per S7.
		//
		// The value passed DOWN to slothlet's addApiComponent is always
		// "merge". Slothlet's collisionMode "error" mode at the runtime add
		// path has issues with intermediate-namespace creation, so the helper
		// fully owns the collision policy via the pre-flight check.
		if (collisionMode === "error") {
			const existing = this.#findExactMountAt(effectiveMountPath);
			if (existing) {
				throw new SlothletError("MODULE_MOUNT_COLLISION", {
					package: discoverResult.package,
					mount: splitText(effectiveMountPath, "."),
					owner: existing.moduleID,
					collision: collisionMode
				});
			}
		}

		const version = discoverResult.manifest.version;
		const underlyingCollisionMode = collisionMode === "error" ? "merge" : collisionMode;

		// A manifest's rules apply as declared when the host mounts its module: mounting it is the consumer's opt-in.
		// Mounted by module code, they are that module's rules, placed as its addRule's are — its own subtree only,
		// unless it may manage rules beyond it — and a rule out of its reach refuses the whole mount before anything
		// is mounted (#625). Each rule is read once.
		const permissionManager = this.slothlet.handlers.permissionManager;
		const manifest = discoverResult.manifest;
		const declaredRules = manifest.permissions;
		const declaredEvents = manifest.events;
		const manifestRules = Arrays.isArray(declaredRules) ? mapList(declaredRules, (rule) => permissionManager.snapshotRule(rule)) : [];
		const manifestEvents = Arrays.isArray(declaredEvents)
			? mapList(declaredEvents, (rule) => permissionManager.snapshotEventRule(rule))
			: [];
		// A manifest is module-authored, whoever mounts it: it may not name a host-only utility (pin, bind).
		ArrayMethods.forEach(manifestRules, (rule) => permissionManager.assertNotHostOnlyRule(rule));
		const rulePlacements = mapList(manifestRules, (rule) => permissionManager.placeModuleRule(rule, writer));
		const eventPlacements = mapList(manifestEvents, (rule) => permissionManager.placeModuleRule({ target: rule?.event }, writer));

		// Every rule is checked as registering it will, before the module is mounted, so a refused one leaves nothing
		// mounted behind (#872).
		ArrayMethods.forEach(manifestRules, (rule) => permissionManager.assertRuleValid(rule));
		ArrayMethods.forEach(manifestEvents, (rule) => permissionManager.assertEventRuleValid(rule));

		const moduleID = await this.slothlet.handlers.apiManager.addApiComponent({
			apiPath: mountPathDotted,
			folderPath: discoverResult.base,
			options: {
				collisionMode: underlyingCollisionMode,
				[MODULE_MANIFEST]: discoverResult.manifest
			},
			versionConfig: versionConfig ?? null,
			writer,
			mountRank
		});

		// #407: register the module's own manifest-declared rules at the "manifest" precedence layer,
		// scoped to this module's moduleID. A composing host's instance/runtime rules override these at
		// equal specificity; a module overrides only the framework built-in defaults. Both manifest CALL
		// rules (permissions) and EVENT rules (events) register here — the general manifest→enforcement
		// wiring the permission system previously validated but never applied.
		// Registered for the mounted module (removed with it), at the manifest layer for the host's mount and at the
		// placed module layer for module code's (#625).
		// A function condition among them runs as the module code that mounted it, as its addRule's do.
		// Each is recorded as the module's rule, so a reload, which replays the mount as a plain add, registers it again
		// after it, at the same layer and with the same id; the module's removal drops the record (#625).
		ArrayMethods.forEach(manifestRules, (rule, i) => {
			const placed = rulePlacements[i].writer
				? { ...rule, condition: permissionManager.pinConditions(rule.condition, rulePlacements[i].writer) }
				: rule;
			const layer = rulePlacements[i].layer ?? "manifest";
			const ruleId = permissionManager.addRule(placed, moduleID, null, layer);
			recordOperation(this.slothlet, {
				type: "addPermissionRule",
				rule: placed,
				ownerModuleID: moduleID,
				ruleId,
				layer,
				timestamp: this.clock.now()
			});
		});
		ArrayMethods.forEach(manifestEvents, (rule, i) => {
			const placed = eventPlacements[i].writer
				? { ...rule, condition: permissionManager.pinConditions(rule.condition, eventPlacements[i].writer) }
				: rule;
			const layer = eventPlacements[i].layer ?? "manifest";
			const ruleId = permissionManager.addEventRule(placed, moduleID, null, layer);
			recordOperation(this.slothlet, {
				type: "addEventRule",
				rule: placed,
				ownerModuleID: moduleID,
				ruleId,
				layer,
				timestamp: this.clock.now()
			});
		});

		const result = {
			module: moduleID,
			package: discoverResult.package,
			mount: splitText(effectiveMountPath, "."),
			found: discoverResult,
			version: versionConfig ? { default: versionConfig.default, tag: versionConfig.version } : null
		};
		MapMethods.set(this.#mounted, `${discoverResult.package}@${version}`, result);
		await this.#emit("modules:mount-complete", {
			package: discoverResult.package,
			version,
			mount: segmentsOf(effectiveMountPath),
			module: moduleID
		});
		return result;
	}

	/**
	 * Build a per-item versionConfig map for `addModules` based on packageName
	 * grouping. Items that share a packageName with siblings in the same call
	 * each get a `{version: "vMAJOR", default}` config; the highest semver in
	 * each group is the registered default. Solo items get `null`.
	 *
	 * @param {DiscoverResult[]} resolved
	 * @returns {Map<number, {version: string, default: boolean} | null>} index → versionConfig
	 * @private
	 */
	#buildVersionConfigs(resolved) {
		/** @type {Map<string, DiscoverResult[]>} */ const byName = new Map();
		for (let ofIndex = 0, ofList = resolved; ofIndex < ofList.length; ofIndex++) {
			const r = ofList[ofIndex];
			const list = MapMethods.get(byName, r.package) ?? [];
			listPush(list, r);
			MapMethods.set(byName, r.package, list);
		}

		/** @type {Map<string, string>} */ const highestByName = new Map();
		for (const ofEntry of mapEntries(byName)) {
			const name = ofEntry[0],
				group = ofEntry[1];
			if (group.length < 2) continue;
			const versions = mapList(group, (r) => r.manifest.version);
			MapMethods.set(highestByName, name, pickHighestSemver(versions));
		}

		const configs = new Map();
		for (let i = 0; i < resolved.length; i++) {
			const r = resolved[i];
			const group = MapMethods.get(byName, r.package);
			if (!group || group.length < 2) {
				MapMethods.set(configs, i, null);
				continue;
			}
			const versionTag = semverToTag(r.manifest.version);
			const isDefault = r.manifest.version === MapMethods.get(highestByName, r.package);
			MapMethods.set(configs, i, { version: versionTag, default: isDefault });
		}
		return configs;
	}

	/**
	 * Emit a lifecycle event via slothlet's lifecycle handler when present.
	 * Silently no-ops if the lifecycle handler isn't wired (defensive — slothlet
	 * always registers it but the guard keeps the manager usable in isolation).
	 *
	 * @param {string} event
	 * @param {object} payload
	 * @returns {Promise<void>}
	 * @private
	 */
	async #emit(event, payload) {
		const lifecycle = this.slothlet?.handlers?.lifecycle;
		if (lifecycle && typeof lifecycle.emit === "function") {
			await lifecycle.emit(event, payload);
		}
	}

	/**
	 * Look up an existing mount at an exact dotted mountPath in api-manager's
	 * addHistory. Returns the most recent entry whose `apiPath` matches, or
	 * `null` if no such entry exists.
	 * @param {string} dottedPath
	 * @returns {object|null}
	 * @private
	 */
	#findExactMountAt(dottedPath) {
		const history = this.slothlet?.handlers?.apiManager?.state?.addHistory;
		if (!Arrays.isArray(history)) return null;
		for (let i = history.length - 1; i >= 0; i--) {
			const entry = history[i];
			if (entry?.apiPath === dottedPath) return entry;
		}
		return null;
	}

	/**
	 * @param {DiscoverResult[]} resolved
	 * @param {string} collisionMode
	 * @param {"throw"|"rollback"|"best-effort"} onFailure
	 * @param {number[]} [mountRanks] - One mount rank per item, taken in list order at the batch's
	 *   entry (#2139); handed to each mount so its number is the position it was listed at.
	 * @returns {Promise<MountResult[] | {mounted: MountResult[], failed: FailureEntry[]}>}
	 * @private
	 */
	async #mountSerial(resolved, collisionMode, onFailure, versionConfigs, writer, mountRanks) {
		const mounted = [];
		const failed = [];
		for (let i = 0; i < resolved.length; i++) {
			const item = resolved[i];
			try {
				const mountResult = await this.#mountSingle(
					item,
					collisionMode,
					MapMethods.get(versionConfigs, i) ?? null,
					writer,
					mountRanks?.[i]
				);
				listPush(mounted, mountResult);
			} catch (err) {
				if (onFailure === "throw") {
					throw err;
				}
				if (onFailure === "rollback") {
					await this.#rollback(mounted);
					throw err;
				}
				// best-effort: record and continue
				listPush(failed, { item, error: err });
			}
		}
		if (onFailure === "best-effort") {
			return { mounted, failed };
		}
		return mounted;
	}

	/**
	 * Parallel mount with bounded concurrency. Lifecycle event order tracks
	 * completion order, not insertion order (callers who need strict order
	 * should use `concurrency: 1`).
	 * @param {DiscoverResult[]} resolved
	 * @param {string} collisionMode
	 * @param {"throw"|"rollback"|"best-effort"} onFailure
	 * @param {number} concurrency
	 * @param {number[]} [mountRanks] - One mount rank per item, taken in list order at the batch's
	 *   entry (#2139); handed to each mount so its number is the position it was listed at.
	 * @returns {Promise<MountResult[] | {mounted: MountResult[], failed: FailureEntry[]}>}
	 * @private
	 */
	async #mountParallel(resolved, collisionMode, onFailure, concurrency, versionConfigs, writer, mountRanks) {
		const mounted = [];
		const failed = [];
		let firstError = null;
		let nextIndex = 0;

		const worker = async () => {
			while (true) {
				if (firstError && onFailure !== "best-effort") return;
				const i = nextIndex++;
				if (i >= resolved.length) return;
				const item = resolved[i];
				try {
					const mountResult = await this.#mountSingle(
						item,
						collisionMode,
						MapMethods.get(versionConfigs, i) ?? null,
						writer,
						mountRanks?.[i]
					);
					listPush(mounted, mountResult);
				} catch (err) {
					if (onFailure === "best-effort") {
						listPush(failed, { item, error: err });
					} else if (!firstError) {
						firstError = err;
					}
				}
			}
		};

		const workers = [];
		for (let i = 0, count = Math.min(concurrency, resolved.length); i < count; i++) listPush(workers, worker());
		await promiseAll(workers);

		if (firstError) {
			if (onFailure === "rollback") {
				await this.#rollback(mounted);
			}
			throw firstError;
		}
		if (onFailure === "best-effort") {
			return { mounted, failed };
		}
		return mounted;
	}

	/**
	 * Best-effort rollback: unmount every entry in the supplied list. Any
	 * removeApiComponent failures are swallowed; the original mount failure
	 * is what the caller cares about.
	 * @param {MountResult[]} mounted
	 * @returns {Promise<void>}
	 * @private
	 */
	async #rollback(mounted) {
		for (let ofIndex = 0, ofList = mounted; ofIndex < ofList.length; ofIndex++) {
			const m = ofList[ofIndex];
			try {
				await this.slothlet.handlers.apiManager.removeApiComponent(m.module);
				MapMethods.delete(this.#mounted, `${m.package}@${m.found.manifest.version}`);
			} catch {
				// Swallow rollback errors — propagating them would mask the original failure.
			}
		}
	}
}

/**
 * Convert a semver string to a slothlet version tag (`vMAJOR`).
 * Falls back to a `v<raw>` form for non-numeric leads so any string-shaped
 * version still produces a valid mount tag.
 *
 * @param {string} version
 * @returns {string}
 * @private
 */
function semverToTag(version) {
	const m = RegExpMethods.exec(/^(\d+)/, String(version));
	return m ? `v${m[1]}` : `v${version}`;
}

/**
 * Pick the highest semver-shaped version from a list. Compares numeric
 * segments left-to-right (major / minor / patch …). Non-numeric segments
 * sort as 0. Order is stable for equal values (first wins).
 *
 * @param {string[]} versions
 * @returns {string} The highest version, or the only version if length === 1.
 * @private
 */
function pickHighestSemver(versions) {
	// Defensive fast-path for single-element arrays. The sole current caller
	// (`#buildVersionConfigs`) gates with `if (group.length < 2) continue` before
	// invoking, so this guard is unreachable from inside slothlet today. Kept for
	// safety so the function remains self-contained for future callers.
	/* v8 ignore if */
	if (versions.length === 1) return versions[0];
	const segs = (v) =>
		mapList(regExpSplit(/[.\-+]/, String(v)), (p) => {
			const n = Numbers.parseInt(p, 10);
			return Numbers.isFinite(n) ? n : 0;
		});
	let best = versions[0];
	let bestSegs = segs(best);
	for (let i = 1; i < versions.length; i++) {
		const candidate = versions[i];
		const candidateSegs = segs(candidate);
		const len = Math.max(candidateSegs.length, bestSegs.length);
		let candidateWins = false;
		for (let j = 0; j < len; j++) {
			const a = candidateSegs[j] ?? 0;
			const b = bestSegs[j] ?? 0;
			if (a > b) {
				candidateWins = true;
				break;
			}
			if (a < b) break;
		}
		if (candidateWins) {
			best = candidate;
			bestSegs = candidateSegs;
		}
	}
	return best;
}
