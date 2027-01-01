/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/builders/api-assignment.mjs
 *	@Date: 2026-01-23T21:51:45-08:00 (1769233905)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:18-08:00 (1798825338)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Unified API assignment logic extracted from processFiles
 * @module @cldmv/slothlet/builders/api-assignment
 * @internal
 * @description
 * This module provides a single source of truth for assigning values to API paths.
 * Used by both initial API build (processFiles) and hot reload (mutateApiValue).
 *
 * @example
 * const assignment = new ApiAssignment(slothlet);
 * assignment.assignToApiPath(api, "math", mathWrapper, {});
 */
import { segmentsOf } from "#helpers/segments";
import { ComponentBase } from "#factories/component-base";
import {
	isFrameworkReservedKey,
	isWrapperAnsweredName,
	readApiMember,
	internals as unifiedWrapperInternals
} from "#handlers/unified-wrapper";
import { isFrameworkInternal, internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import {
	ArrayMethods,
	Error,
	filterList,
	Map,
	MapMethods,
	Objects,
	Set,
	setFrom,
	SetMethods,
	setValues,
	String
} from "#helpers/intrinsics";
import { ownThen } from "#helpers/promise-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
import { holdsHanded } from "#helpers/structure-close";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const unifiedWrapperOwn = unifiedWrapperInternals("lib/builders/api-assignment");
const { resolveWrapper, frameworkWrite } = unifiedWrapperOwn;
const { markFrameworkInternal } = frameworkInternalsInternals("lib/builders/api-assignment");

/**
 * Manages unified API assignment logic
 * @class ApiAssignment
 * @extends ComponentBase
 * @package
 *
 * @description
 * Class-based utility for assigning values to API paths with collision detection,
 * wrapper sync, and merge operations. Extends ComponentBase for Slothlet property access.
 *
 * @example
 * const assignment = new ApiAssignment(slothlet);
 * assignment.assignToApiPath(api, "math", mathWrapper, {});
 */
export class ApiAssignment extends ComponentBase {
	static slothletProperty = "apiAssignment";

	/**
	 * Create an ApiAssignment instance.
	 * @param {object} slothlet - Slothlet class instance.
	 * @package
	 *
	 * @description
	 * Creates ApiAssignment with ComponentBase support for config access.
	 */
	constructor(slothlet) {
		super(slothlet);
	}

	/**
	 * Check if a value is a UnifiedWrapper proxy
	 * @param {unknown} value - Value to check
	 * @returns {boolean} True if value is a wrapper proxy
	 * @private
	 */
	isWrapperProxy(value) {
		return !!(value && resolveWrapper(value));
	}

	/**
	 * Merge a callable-vs-callable collision's off-slot folder into the callable that kept the slot.
	 *
	 * Under the documented `merge` row the first-loaded callable holds the slot, so the folder
	 * composes off-slot; its members still belong on the surface — everything the survivor does not
	 * already define (first loaded wins conflicts). Idempotent: the handle is cleared on the first
	 * run, so a later settle pass over the same wrapper is a no-op.
	 *
	 * @param {object} keptWrapper - The surviving callable's wrapper (holds the off-slot handle).
	 * @returns {void}
	 * @package
	 */
	mergeOffSlotCollisionFolder(keptWrapper) {
		const offSlotFolder = keptWrapper?.____slothletInternal?.offSlotCollisionFolder;
		if (!offSlotFolder) return;
		delete keptWrapper.____slothletInternal.offSlotCollisionFolder;
		// Merge the folder's OWN CHILDREN (wrapper proxies) ahead of anything else: extraction
		// reconstructs a plain data snapshot, recursively unwrapping child wrappers, so a member
		// merged from it would reach the surface as a bare object — no apiPath, no permission
		// gating, no lazy semantics — where the same member composed the ordinary way is a wrapper.
		// Extraction still supplies the leaf/primitive members that are not adopted as children.
		const folderChildren = new Map();
		for (let ofIndex = 0, ofList = Objects.keys(offSlotFolder); ofIndex < ofList.length; ofIndex++) {
			const childKey = ofList[ofIndex];
			// Exact framework names, not an underscore prefix — a module's own `_x` / `__x` export is an
			// api member, and skipping it here would merge the extracted snapshot instead of the live
			// child wrapper, stripping its apiPath and gating.
			// Reaching the skip needs a reserved name among the folder wrapper's own enumerable keys.
			// That CAN occur — adoption places a module's reserved-name export (`___materialize`) onto the wrapper,
			// and a file named `___materialize.mjs` / `____impl.mjs` does the same before breaking the load —
			// but every such module is exporting a name whose surface contract is the #260 hazard, so the
			// suite deliberately composes none and the skip stays guarded rather than pinned.
			/* v8 ignore if */
			if (isFrameworkReservedKey(childKey)) continue;
			MapMethods.set(folderChildren, childKey, offSlotFolder[childKey]);
		}
		const folderProduct = unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(offSlotFolder);
		// The off-slot folder is a materialized DIRECTORY wrapper, so extraction yields an object or a
		// callable — every collision shape the suite composes returns one of those. The guard covers a
		// primitive/nullish product, which no directory can produce, rather than a state to reproduce.
		/* v8 ignore if */
		if (!folderProduct || (typeof folderProduct !== "object" && typeof folderProduct !== "function")) return;
		const keptImpl = keptWrapper.____slothletInternal.impl;
		for (let ofIndex = 0, ofList = Objects.keys(folderProduct); ofIndex < ofList.length; ofIndex++) {
			const folderKey = ofList[ofIndex];
			// The full reserved set, not just the metadata names: when the folder's impl is a CALLABLE,
			// extraction returns the function itself with every own key unfiltered, so a module export
			// named for a reserved key (`___materialize`, `____state`, …) can appear here — and merging it
			// would plant a framework name as an own member of the surviving wrapper. Reachable only by
			// a module exporting a reserved name, whose surface contract is the #260 hazard — the suite
			// deliberately composes no such module, so the skip is guarded rather than pinned.
			/* v8 ignore if */
			if (isFrameworkReservedKey(folderKey)) continue;
			// Own-member tests: `in` walks the prototype chain, so an export named after an inherited
			// member (`call`, `bind`, `toString`) would read as already present and be dropped.
			const alreadyPresent = Objects.hasOwn(keptWrapper, folderKey) || (!!keptImpl && Objects.hasOwn(keptImpl, folderKey));
			if (alreadyPresent) {
				// #441: the survivor already owns this name, so the folded-off folder's member is dropped.
				// This is the "completely invisible" case — a self-named-namespace fold emits no per-leaf
				// impl:created for the loser, so impl:collision is the ONLY public signal for it. The folded
				// members are the folder's own exports (its file's leaves), so the dropped member is always
				// a `value` — the fold never routes a sub-namespace through this per-member drop.
				this.emitImplCollision({
					apiPath: `${keptWrapper.____slothletInternal.apiPath}.${folderKey}`,
					resolution: "dropped",
					// Every member of the folded-off folder belongs to that folder's own module.
					incoming: offSlotFolder.____slothletInternal.moduleID,
					owner: keptWrapper.____slothletInternal.moduleID,
					kind: "value",
					collisionMode: "merge"
				});
				continue;
			}
			// The folder's own children (wrapper proxies) move across as the nodes they are. A member that is not a
			// child at all — a callable folder module's impl keeps its function's own enumerable properties
			// (`fn.tag = …`, a getter, `fn.me = fn`) on the function, where the traps serve them — is adopted from the
			// folder's function the way the folder's own node serves it: an accessor stays live and an object or
			// function becomes a child node at the kept slot's path (#874). Eager adopts the same members from the
			// losing module's function in modes-processor (pair/fnprop pins both modes against pair/fnsolo).
			if (MapMethods.has(folderChildren, folderKey)) {
				Objects.defineProperty(keptWrapper, folderKey, {
					__proto__: null,
					value: MapMethods.get(folderChildren, folderKey),
					writable: false,
					enumerable: true,
					configurable: true
				});
			} else keptWrapper.___adoptForeignMember(folderKey, folderProduct);
		}
	}

	/**
	 * Assign a value to an API object at a given property key.
	 * Handles wrapper sync, collision detection, and proper proxy preservation.
	 *
	 * @param {Object} targetApi - Target object to assign to (may be a UnifiedWrapper proxy)
	 * @param {string|symbol} key - Property name to assign
	 * @param {unknown} value - Value to assign (may be UnifiedWrapper proxy, raw value, etc.)
	 * @param {Object} options - Assignment options
	 * @param {boolean} [options.allowOverwrite=false] - Allow overwriting existing non-wrapper values
	 * @param {boolean} [options.mutateExisting=false] - Sync existing wrappers instead of replacing
	 * @param {boolean} [options.useCollisionDetection=false] - Enable collision detection using config.api.collision.mode
	 * @param {Object} [options.config] - Slothlet config (uses config.api.collision.mode.initial or config.api.collision.mode.api)
	 * @param {string} [options.collisionContext="initial"] - Collision context: "initial" or "api"
	 * @param {Function} [options.syncWrapper] - Function to sync two wrapper proxies
	 * @param {string} [options.collisionMode="merge"] - Mode used by the mutateExisting/hot-reload path (Case 1) when syncing two existing wrappers
	 * @param {string|null} [options.collisionModeOverride=null] - Per-call override (e.g. `api.add()`'s `forceOverwrite`) for the collision-detection branch (Case 2); takes precedence over `config.api.collision.mode[collisionContext]`
	 * @param {string|null} [options.moduleID=null] - Module id to associate with this assignment, forwarded to `syncWrapper`
	 * @returns {Promise<boolean>} True if assignment succeeded, false if blocked by collision or other constraint
	 *
	 * @description
	 * This function encapsulates all assignment patterns from processFiles:
	 * - Direct assignment when no collision
	 * - Wrapper sync when both existing and new are wrappers
	 * - Collision detection using config.api.collision.mode[context] (merge/replace/error/skip/warn)
	 * - Proper handling of UnifiedWrapper proxies (preserves them, doesn't unwrap)
	 *
	 * Async (#369) because Case 1 awaits `syncWrapper` — itself async since it force-materializes
	 * both sides of a collision (#364). Every caller must await this call: a caller that captures
	 * the return value in an `if (assigned)`/truthy check and does NOT await first sees a Promise
	 * object, which is always truthy regardless of what it resolves to.
	 *
	 * @example
	 * // Direct assignment
	 * await assignment.assignToApiPath(api, "math", mathWrapper, {});
	 *
	 * @example
	 * // Sync existing wrapper with new data
	 * await assignment.assignToApiPath(api, "config", newConfigWrapper, { mutateExisting: true, syncWrapper });
	 *
	 * @example
	 * // With collision detection
	 * await assignment.assignToApiPath(api.math, "add", addFunction, {
	 *     useCollisionDetection: true,
	 *     config,
	 *     collisionContext: "initial"
	 * });
	 */
	async assignToApiPath(targetApi, key, value, options = {}) {
		const valueIsWrapper = this.isWrapperProxy(value);
		// A resolved wrapper always has an id, so the `?? "no-id"` fallback is unreachable. The hint covers the
		// expression (a hint on a `??` operand or a parenthesised arm is not honoured), leaving the statement counted.
		const valueId = /* v8 ignore next */ valueIsWrapper ? (resolveWrapper(value)?.____slothletInternal?.id ?? "no-id") : "not-wrapper";
		this.slothlet.debug("api", {
			key: "DEBUG_MODE_ASSIGN_TO_API",
			propKey: key,
			valueId,
			typeOf: typeof value
		});

		const {
			allowOverwrite = false,
			mutateExisting = false,
			useCollisionDetection = false,
			config = null,
			collisionContext = "initial",
			syncWrapper = null,
			collisionMode = "merge", // Default to merge for hot reload
			// A per-call override (e.g. api.add()'s forceOverwrite) for the collision-detection branch
			// below — distinct from `collisionMode` above (the mutateExisting/hot-reload path's own
			// option) so a caller can override ONLY the config-derived collision-detection decision
			// without also having to supply a `collisionMode` meant for the other branch (#365/#366).
			collisionModeOverride = null,
			moduleID = null
		} = options;

		// Get existing value
		const existing = targetApi[key];

		// Case 1: Both are wrapper proxies - sync them if mutateExisting is true
		if (existing !== undefined && this.isWrapperProxy(existing) && this.isWrapperProxy(value)) {
			if (mutateExisting && syncWrapper) {
				// #369: syncWrapper is async (force-materializes both sides — #364) and must be
				// awaited before returning, or a caller regains control (and this function reports
				// success) before the actual materialization/merge work has completed, and a
				// rejection inside syncWrapper becomes an unhandled promise rejection instead of
				// propagating to the caller.
				await syncWrapper(existing, value, config, collisionMode, moduleID);
				return true;
			}
			// If not mutating, fall through to collision detection
		}

		// Case 2: Collision detection with config
		this.slothlet.debug("api", {
			key: "DEBUG_MODE_COLLISION_CHECK",
			propKey: key,
			useCollisionDetection,
			hasConfig: !!config,
			hasExisting: existing !== undefined,
			existingType: typeof existing
		});
		if (useCollisionDetection && config && existing !== undefined) {
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_COLLISION_DETECT",
				propKey: key,
				context: collisionContext,
				existingType: typeof existing,
				valueType: typeof value
			});
			// Get collision mode from the per-call override (e.g. api.add()'s forceOverwrite) first,
			// falling back to config.api.collision.mode.initial or config.api.collision.mode.api. Without this, a
			// forceOverwrite mount's internal file/folder collisions silently used the instance
			// default instead of the override, disagreeing with the mount's own top-level decision
			// (#365/#366 review).
			const collisionMode = collisionModeOverride || config.api?.collision?.mode?.[collisionContext] || "merge";

			if (collisionMode === "error") {
				// ComponentBase always carries slothlet.SlothletError, so the `|| Error` fallback is unreachable; the
				// hint covers that expression only, leaving the statement counted.
				const SlothletError = /* v8 ignore next */ this.slothlet?.SlothletError || Error;
				throw new SlothletError("COLLISION_ERROR", {
					key: String(key),
					collision: collisionMode,
					phase: collisionContext
				});
			}

			if (collisionMode === "skip") {
				// Skip assignment - keep existing value
				return false;
			}

			// Effective mode after warn conversion
			let effectiveMode = collisionMode;
			if (collisionMode === "warn") {
				new this.slothlet.SlothletWarning("WARNING_COLLISION_FILE_FOLDER_MERGE", {
					key: String(key)
				});
				// Treat warn as merge - merge file properties into lazy folder to preserve lazy capability
				effectiveMode = "merge";
			}

			// CRITICAL: Store collision mode on lazy wrappers BEFORE any collision handling
			// This must happen for ALL modes (merge, merge-replace, replace) so materialization knows how to handle properties
			const existingIsWrapper = this.isWrapperProxy(existing);
			const valueIsWrapper = this.isWrapperProxy(value);

			this.slothlet.debug("api", {
				key: "DEBUG_MODE_COLLISION_WRAPPER_DETECTION",
				propKey: key,
				existingIsWrapper,
				valueIsWrapper,
				hasExistingWrapper: resolveWrapper(existing) ? "yes" : "no",
				hasValueWrapper: resolveWrapper(value) ? "yes" : "no"
			});

			if (existingIsWrapper && valueIsWrapper) {
				const existingWrapper = resolveWrapper(existing);
				const valueWrapper = resolveWrapper(value);
				const existingIsLazyUnmaterialized =
					existingWrapper.____slothletInternal.mode === "lazy" && !existingWrapper.____slothletInternal.state.materialized;
				const valueIsLazyUnmaterialized =
					valueWrapper.____slothletInternal.mode === "lazy" && !valueWrapper.____slothletInternal.state.materialized;

				this.slothlet.debug("api", {
					key: "DEBUG_MODE_COLLISION_LAZY_DETECTION",
					propKey: key,
					effectiveMode,
					existingLazy: existingIsLazyUnmaterialized,
					valueLazy: valueIsLazyUnmaterialized
				});

				// Store collision mode on lazy wrappers so they know how to handle properties during materialization
				// Use effectiveMode (which includes warn→merge conversion)
				// CRITICAL: Store in _state object so it persists across proxy boundaries
				if (existingIsLazyUnmaterialized) {
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_COLLISION_SET_MODE_EXISTING_WRAPPER",
						effectiveMode,
						apiPath: existingWrapper.____slothletInternal.apiPath
					});
					existingWrapper.____slothletInternal.state.collisionMode = effectiveMode;
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_COLLISION_VERIFIED_EXISTING_WRAPPER_MODE",
						collisionMode: existingWrapper.____slothletInternal.state.collisionMode
					});
				}
				if (valueIsLazyUnmaterialized) {
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_COLLISION_SET_MODE_VALUE_WRAPPER",
						effectiveMode,
						apiPath: valueWrapper.____slothletInternal.apiPath
					});
					valueWrapper.____slothletInternal.state.collisionMode = effectiveMode;
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_COLLISION_VERIFIED_VALUE_WRAPPER_MODE",
						collisionMode: valueWrapper.____slothletInternal.state.collisionMode
					});

					// CRITICAL: In replace mode, trigger immediate materialization
					// This ensures ____impl is populated as soon as possible
					if (effectiveMode === "replace") {
						this.slothlet.debug("api", {
							key: "DEBUG_MODE_COLLISION_REPLACE_MATERIALIZE",
							apiPath: valueWrapper.____slothletInternal.apiPath
						});
						valueWrapper.___materialize(); // Fire-and-forget - will populate ____impl asynchronously
					}
				}
			}

			// Replace mode: Last loaded completely replaces first loaded
			if (effectiveMode === "replace") {
				// Every collision-detecting caller (modes-processor) assigns a wrapper proxy over a slot that holds
				// one, so the not-both-wrappers arm (straight to the default replace below) is unreachable.
				/* v8 ignore else */
				if (existingIsWrapper && valueIsWrapper) {
					const existingWrapper = resolveWrapper(existing);
					const valueWrapper = resolveWrapper(value);
					// existingWrapper.state.materialized is always false when reaching the lazy-replace
					// path during initial load. A true materialized state here requires simultaneous
					// API rebuild — a combination not exercised by the test suite.
					const existingIsLazyUnmaterialized =
						existingWrapper.____slothletInternal.mode === "lazy" && !existingWrapper.____slothletInternal.state.materialized;
					const valueIsLazyUnmaterialized =
						valueWrapper.____slothletInternal.mode === "lazy" && !valueWrapper.____slothletInternal.state.materialized;

					// For lazy folder replacing eager file: Just assign the lazy folder, don't copy anything
					if (valueIsLazyUnmaterialized && !existingIsLazyUnmaterialized) {
						this.slothlet.debug("api", {
							key: "DEBUG_MODE_COLLISION_REPLACE_NO_COPY"
						});
						this.slothlet.debug("api", {
							key: "DEBUG_MODE_COLLISION_REPLACE_BEFORE",
							propKey: key,
							currentWrapperId: resolveWrapper(existing)?.____slothletInternal.id
						});
						this.slothlet.debug("api", {
							key: "DEBUG_MODE_COLLISION_ASSIGN_REPLACING_WITH_LAZY",
							propKey: key,
							collisionMode: valueWrapper.____slothletInternal.state.collisionMode
						});
						frameworkWrite(targetApi, () => {
							targetApi[key] = value;
						});
						this.slothlet.debug("api", {
							key: "DEBUG_MODE_COLLISION_REPLACE_AFTER",
							propKey: key,
							newWrapperId: resolveWrapper(targetApi[key])?.____slothletInternal.id
						});
						this.slothlet.debug("api", {
							key: "DEBUG_MODE_COLLISION_REPLACE_VERIFY",
							expectedId: valueWrapper.____slothletInternal.id,
							actualId: resolveWrapper(targetApi[key])?.____slothletInternal.id
						});
						return true; // Assignment completed
					}
					// For other combinations, fall through to default replacement logic
				}
				// Default: Just replace
				frameworkWrite(targetApi, () => {
					targetApi[key] = value;
				});
				return true;
			}

			// After the error/skip/warn/replace handling above, the mode can only be merge or merge-replace
			// (validModes), so the false arm is unreachable.
			/* v8 ignore else */
			if (effectiveMode === "merge" || effectiveMode === "merge-replace") {
				const isMergeReplace = effectiveMode === "merge-replace";
				// Special handling for wrapper proxies - merge their implementations
				// As in replace mode above, both sides are always wrapper proxies here, so the else-if chain
				// below (wrapper + plain, plain + wrapper, plain + plain) is unreachable.
				/* v8 ignore else */
				if (existingIsWrapper && valueIsWrapper) {
					// Both are wrappers - merge their child caches (properties are moved there during adoption)
					const existingWrapper = resolveWrapper(existing);
					const valueWrapper = resolveWrapper(value);

					// Strategy: Keep the lazy wrapper and copy the other wrapper's childCache into it
					// When the lazy wrapper materializes, it will merge with the copied childCache
					const existingIsLazyUnmaterialized =
						existingWrapper.____slothletInternal.mode === "lazy" && !existingWrapper.____slothletInternal.state.materialized;
					const valueIsLazyUnmaterialized =
						valueWrapper.____slothletInternal.mode === "lazy" && !valueWrapper.____slothletInternal.state.materialized;

					if (existingIsLazyUnmaterialized && !valueIsLazyUnmaterialized) {
						// Case 1: Lazy folder processed first, file processed second
						// Copy value's childCache (file exports) into existing (lazy folder)

						// Under merge-replace an incoming callable takes the slot (O09 / O02: the incoming function
						// wins), so the lazy folder composes off-slot and the builder merges its members into the
						// callable add-only once it loads — the callable's own members win conflicts (#584).
						if (isMergeReplace && valueWrapper.____slothletInternal.isCallable) {
							valueWrapper.____slothletInternal.offSlotCollisionFolder = existingWrapper;
							existingWrapper.____slothletInternal.needsImmediateChildAdoption = true;
							frameworkWrite(targetApi, () => {
								targetApi[key] = value;
							});
							return true;
						}
						// Under merge the first-loaded folder keeps its function — but whether it has one is unknown
						// until it loads. Record the incoming callable: if the folder turns out to be a plain
						// namespace, it takes this function (O09: the callable wins the slot), as eager composes it
						// (#584). The builder settles it once the folder has loaded.
						if (valueWrapper.____slothletInternal.isCallable) {
							existingWrapper.____slothletInternal.pendingCollisionCallable = valueWrapper.____slothletInternal.impl;
						}

						// Get file wrapper's metadata to extract filePath for child mappings
						const valueMetadata = this.slothlet.handlers?.metadata?.getSystemMetadata(value);
						const valueFilePath = valueMetadata?.filePath;

						// Create temporary object to hold ____childFilePaths if ____impl doesn't exist yet
						// When lazy materializes, it will merge with this or we can store it on the wrapper directly
						if (!existingWrapper.____slothletInternal.childFilePathsPreMaterialize) {
							existingWrapper.____slothletInternal.childFilePathsPreMaterialize = {};
						}

						const valueChildKeys = filterList(Objects.keys(valueWrapper), (k) => !isFrameworkReservedKey(k));
						for (let ofIndex = 0, ofList = valueChildKeys; ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							// Copy the member itself. Defining the key with no value left an empty, non-enumerable
							// property, so the file's exports vanished from a lazy folder that won the slot (`services/`
							// + `services.mjs`'s `getVersion`) where eager kept them (#583). Same descriptor shape as
							// the opposite case below.
							// A getter stays a getter (#585 review).
							unifiedWrapperOwn.UnifiedWrapper._copyMember(valueWrapper, existingWrapper, key);
							// Under merge-replace the incoming file wins a conflict, so the folder's own member must
							// not replace this one when it loads; under merge the folder (first loaded) wins, and
							// adoption overwrites the copy as it should.
							if (isMergeReplace) {
								if (!existingWrapper.____slothletInternal.collisionMergedKeys) {
									existingWrapper.____slothletInternal.collisionMergedKeys = new Set();
								}
								SetMethods.add(existingWrapper.____slothletInternal.collisionMergedKeys, key);
							}
							// Store filePath mapping so child wrappers can inherit correct filePath
							if (valueFilePath) {
								existingWrapper.____slothletInternal.childFilePathsPreMaterialize[key] = valueFilePath;
							}
						}

						return true; // Keep existing (lazy folder with copied file exports)
					} else if (valueIsLazyUnmaterialized && !existingIsLazyUnmaterialized) {
						// Case 2: File processed first, lazy folder processed second
						// Copy existing's childCache (file exports) into value (lazy folder)
						// BUT: In merge-replace mode, DON'T copy keys (the folder replaces the file)
						// Note: effectiveMode === "replace" never reaches here — the outer
						// if (merge || merge-replace) guard means replace-mode collisions
						// are resolved before this block is ever entered.

						// Two competing callables under merge: the file (first loaded) wins the slot outright.
						// The lazy folder wrapper is NOT assigned; it is marked so the builder's collision settle
						// materializes it and merges its composed members into the surviving callable add-only —
						// the folder's siblings and non-conflicting exports still reach the surface, its callable
						// and conflicting members lose, exactly as the documented table prescribes.
						if (!isMergeReplace && existingWrapper.____slothletInternal.isCallable) {
							valueWrapper.____slothletInternal.state.collisionMode = effectiveMode;
							existingWrapper.____slothletInternal.offSlotCollisionFolder = valueWrapper;
							valueWrapper.____slothletInternal.needsImmediateChildAdoption = true;
							// KNOWN GAP (surfaced by the #259 review sweep): the build's collision settle only walks
							// TOP-LEVEL subdirectories, so a collision nested deeper — composed inside a lazy folder's
							// materializer — has nothing awaiting this merge. Its members stay reachable through normal
							// chained access (the get traps serve them), but the awaited slot object enumerates without
							// them. Closing it means awaiting the merge inside the lazy materializer, which reorders
							// materialization and is deliberately not done here.
							if (
								valueWrapper.____slothletInternal.materializeFunc &&
								!valueWrapper.____slothletInternal.state?.materialized &&
								!valueWrapper.____slothletInternal.state?.inFlight
							) {
								ownThen(valueWrapper.___materialize(), undefined, () => {});
							}
							// Keep the existing callable on the slot; the merge above finishes the composition.
							frameworkWrite(targetApi, () => {
								targetApi[key] = existing;
							});
							return true;
						}
						if (!isMergeReplace) {
							// Merge mode: Copy all existing keys into lazy folder
							// When folder materializes, ___adoptImplChildren will preserve these (merge scenario)

							// Get file wrapper's metadata to extract filePath for child mappings
							const existingMetadata = this.slothlet.handlers?.metadata?.getSystemMetadata(existing);
							const existingFilePath = existingMetadata?.filePath;

							// Create temporary object to hold ____childFilePaths if ____impl doesn't exist yet
							if (!valueWrapper.____slothletInternal.childFilePathsPreMaterialize) {
								valueWrapper.____slothletInternal.childFilePathsPreMaterialize = {};
							}

							const existingChildKeys = filterList(Objects.keys(existingWrapper), (k) => !isFrameworkReservedKey(k));
							// Debug logging inside the lazy-replace collision copy-children path.
							// Only reached when debug.api=true AND a lazy-unmaterialized folder replaces an
							// already-materialized wrapper — a combination not exercised by current tests.
							this.slothlet.debug("api", {
								key: "DEBUG_MODE_COLLISION_COPY_CHILD_KEYS",
								existingChildKeys: ArrayMethods.join(existingChildKeys, ","),
								fromApiPath: existingWrapper.____slothletInternal.apiPath,
								toApiPath: valueWrapper.____slothletInternal.apiPath,
								// A wrapper's id is a random base-36 slice, empty only when Math.random() returns exactly 0.
								valueWrapperId: valueWrapper.____slothletInternal.id || /* v8 ignore next */ "no-id"
							});

							// Track collision-merged properties so materialization knows these are from file, not folder children
							if (!valueWrapper.____slothletInternal.collisionMergedKeys) {
								valueWrapper.____slothletInternal.collisionMergedKeys = new Set();
							}

							for (let ofIndex = 0, ofList = existingChildKeys; ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								// The descriptor, not a read: a read would run a getter.
								const child = Objects.getOwnPropertyDescriptor(existingWrapper, key)?.value;
								this.slothlet.debug("api", {
									key: "DEBUG_MODE_COLLISION_COPY_INDIVIDUAL_KEY",
									propKey: key,
									childName: child?.name,
									typeOf: typeof child,
									// A wrapper's id is a random base-36 slice, empty only when Math.random() returns exactly 0.
									valueWrapperId: valueWrapper.____slothletInternal.id || /* v8 ignore next */ "no-id"
								});
								// A getter stays a getter, running on the folder's node (#585 review).
								unifiedWrapperOwn.UnifiedWrapper._copyMember(existingWrapper, valueWrapper, key);
								// Mark this key as collision-merged
								SetMethods.add(valueWrapper.____slothletInternal.collisionMergedKeys, key);
								// Store filePath mapping so child wrappers can inherit correct filePath
								if (existingFilePath) {
									valueWrapper.____slothletInternal.childFilePathsPreMaterialize[key] = existingFilePath;
								}
							}

							// CRITICAL: Trigger early materialization for collision-merged lazy folders
							// This starts loading the folder module so children become available sooner
							// Fire-and-forget: We don't await because collision handling must remain synchronous
							// The folder children will be added to wrapper during materialization
							this.slothlet.debug("api", {
								key: "DEBUG_MODE_COLLISION_TRIGGER_EARLY_MAT",
								apiPath: valueWrapper.____slothletInternal.apiPath
							});
							valueWrapper.____slothletInternal.needsImmediateChildAdoption = true;
							if (
								valueWrapper.____slothletInternal.materializeFunc &&
								!valueWrapper.____slothletInternal.state?.materialized &&
								!valueWrapper.____slothletInternal.state?.inFlight
							) {
								// ownThen, not the patch: the reaction only warns on the materialization's failure — no user
								// code, no self/context/caller read.
								ownThen(valueWrapper.___materialize(), undefined, (err) => {
									if (this.slothlet._isLoadRefusal(err)) return;
									new this.slothlet.SlothletWarning(
										"WARNING_COLLISION_TRIGGER_MATERIALIZE_ERROR",
										{
											path: segmentsOf(valueWrapper.____slothletInternal.apiPath)
										},
										{ cause: err }
									);
								});
							}
						} else {
							// Merge-replace mode: Don't copy anything
							// Let the lazy folder materialize clean, its keys will be the "new" values
							// After materialization, we'll need to merge in non-conflicting keys from existing
							// Store reference to existing wrapper so we can merge after materialization
							valueWrapper._mergeAfterMaterialize = {
								existingWrapper,
								isMergeReplace: true
							};
						}

						// Assign value to API (replace existing with lazy folder wrapper)
						this.slothlet.debug("api", {
							key: "DEBUG_MODE_COLLISION_ASSIGN_REPLACING_WITH_LAZY",
							propKey: key,
							collisionMode: valueWrapper.____slothletInternal.state.collisionMode
						});
						frameworkWrite(targetApi, () => {
							targetApi[key] = value;
						});
						return true; // Assignment completed
					}

					// CRITICAL: For materialized lazy wrappers, we need child caches populated
					// In lazy mode, ____impl is already set but ___adoptImplChildren hasn't run yet
					const existingChildCount = filterList(Objects.keys(existingWrapper), (k) => !isFrameworkReservedKey(k)).length;
					const valueChildCount = filterList(Objects.keys(valueWrapper), (k) => !isFrameworkReservedKey(k)).length;
					if (existingWrapper.____slothletInternal.impl && existingChildCount === 0) {
						existingWrapper.___adoptImplChildren();
					}
					if (valueWrapper.____slothletInternal.impl && valueChildCount === 0) {
						valueWrapper.___adoptImplChildren();
					}

					// Documented collision table (docs/migration/v2-to-v3.md): under merge the FIRST loaded wins conflicts
					// and non-conflicting contributions from BOTH sources are added — and callability is the
					// second source's non-conflicting contribution when the first has none. A file+directory
					// collision lands here with the file (first) holding the slot as a namespace and the
					// directory (second) arriving as a callable: the callable must take the slot, carrying the
					// first wrapper's members with first-wins (merge) or second-wins (merge-replace) conflicts.
					// Keeping the namespace wrapper here instead silently discarded the callable — the
					// documented behaviour of skip, not merge.
					const existingIsCallable = !!existingWrapper.____slothletInternal.isCallable;
					const valueIsCallable = !!valueWrapper.____slothletInternal.isCallable;
					// The incoming callable takes the slot over a plain namespace (O09), and over an existing
					// callable under merge-replace, where the incoming function wins like any other conflicting
					// leaf (O02 / O09). Keeping the existing function there left the first callable in place
					// even though its conflicting members were replaced (#584).
					if (valueIsCallable && (!existingIsCallable || isMergeReplace)) {
						const existingChildKeys2 = filterList(Objects.keys(existingWrapper), (k) => !isFrameworkReservedKey(k));
						for (let ofIndex = 0, ofList = existingChildKeys2; ofIndex < ofList.length; ofIndex++) {
							const key2 = ofList[ofIndex];
							const keyOnValue = Objects.hasOwn(valueWrapper, key2);
							if (keyOnValue && isMergeReplace) {
								// merge-replace: the second source's member wins the conflict — leave it.
								continue;
							}
							if (keyOnValue) {
								// merge: the first source's member wins the conflict — replace the second's.
								const desc2 = Objects.getOwnPropertyDescriptor(valueWrapper, key2);
								// Children are defined configurable:true by adoption; a non-configurable one cannot
								// occur on a slothlet wrapper.
								/* v8 ignore if */
								if (!desc2?.configurable) continue;
								delete valueWrapper[key2];
							}
							// A getter stays a getter, running on the node that holds the slot (#585 review).
							unifiedWrapperOwn.UnifiedWrapper._copyMember(existingWrapper, valueWrapper, key2);
						}
						// Assign explicitly, as the lazy collision branch above does — a bare false return exits
						// without anyone performing the assignment.
						frameworkWrite(targetApi, () => {
							targetApi[key] = value;
						});
						return true; // The callable holds the slot, carrying both sources' members.
					}

					// Merge value's child properties into existing's child properties
					// CRITICAL: In merge mode, only ADD new keys, don't OVERWRITE existing ones
					// In merge-replace mode, ADD new keys AND OVERWRITE existing ones
					// When both existing and new child at a key are wrappers, recursively merge
					// their children (e.g., math wrapper from API_TEST merges with math wrapper
					// from API_TEST_COLLISIONS → power, sqrt, modulo get added to existing math)
					const valueChildKeys2 = filterList(Objects.keys(valueWrapper), (k) => !isFrameworkReservedKey(k));
					for (let ofIndex = 0, ofList = valueChildKeys2; ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						const isInternal = isFrameworkReservedKey(key);
						// CRITICAL: Use hasOwnProperty to avoid matching ComponentBase prototype getters
						const keyExists = !isInternal && Objects.hasOwn(existingWrapper, key);

						if (!keyExists) {
							// A getter stays a getter, running on the node that holds the slot (#585 review).
							unifiedWrapperOwn.UnifiedWrapper._copyMember(valueWrapper, existingWrapper, key);
						} else if (isMergeReplace) {
							const descriptor = Objects.getOwnPropertyDescriptor(existingWrapper, key);
							// All child wrapper properties are defined as configurable:true by defineProperty above.
							// A non-configurable descriptor would only occur for Object.freeze() or built-in
							// non-configurable properties, neither of which appear on slothlet wrappers.
							/* v8 ignore else */
							if (descriptor?.configurable) {
								delete existingWrapper[key];
							}
							unifiedWrapperOwn.UnifiedWrapper._copyMember(valueWrapper, existingWrapper, key);
						} else {
							// The descriptor, not a read: a read would run the member's getter, and a getter run during
							// the collision is refused with permissions on — nobody the rules can name is reading it,
							// so its own member read fails closed (`layouts/dup-getter`'s pair of accessors). The lazy
							// branch above already reads descriptors for the same reason.
							const child = Objects.getOwnPropertyDescriptor(valueWrapper, key)?.value;
							// Merge mode, key exists - recursive merge for nested wrappers
							// Example: existing math has {add, multiply, divide}, new math has {power, sqrt, modulo}
							// → merge adds power, sqrt, modulo into existing math wrapper
							const existingChild = Objects.getOwnPropertyDescriptor(existingWrapper, key)?.value;
							const existingChildWrapper = resolveWrapper(existingChild);
							const newChildWrapper = resolveWrapper(child);
							// Not both wrappers when the shared key holds a data member on either side.
							if (existingChildWrapper && newChildWrapper) {
								// Ensure new child has adopted its impl children before merge
								const newChildChildCount = filterList(Objects.keys(newChildWrapper), (k) => !isFrameworkReservedKey(k)).length;
								if (newChildWrapper.____slothletInternal.impl && newChildChildCount === 0) {
									newChildWrapper.___adoptImplChildren();
								}
								const newChildKeys = filterList(Objects.keys(newChildWrapper), (k) => !isFrameworkReservedKey(k));
								const ____existingChildKeys = filterList(Objects.keys(existingChildWrapper), (k) => !isFrameworkReservedKey(k));
								for (let ofIndex = 0, ofList = newChildKeys; ofIndex < ofList.length; ofIndex++) {
									const childKey = ofList[ofIndex];
									const childKeyExists = Objects.hasOwn(existingChildWrapper, childKey);
									// A nested key present on both sides keeps the existing member (first wins).
									if (!childKeyExists) {
										unifiedWrapperOwn.UnifiedWrapper._copyMember(newChildWrapper, existingChildWrapper, childKey);
									}
								}
							}
						}
					}
					// The value wrapper has the materializeFunc that will load folder's exports
					if (
						valueWrapper.____slothletInternal.mode === "lazy" &&
						!valueWrapper.____slothletInternal.state.materialized &&
						valueWrapper.____slothletInternal.materializeFunc
					) {
						// Don't copy impl - the lazy folder needs to materialize on its own
						// The childCache already has the file's exports from the copy above
						return false; // Assign value, not existing
					}

					return true;
				} else if (existingIsWrapper && !valueIsWrapper) {
					// Existing is wrapper, new value is plain - merge into impl
					// A value that stays a value (a string, a number, `null`, a `Map`, an error) holds no members to merge into the
					// node: the first loaded keeps the slot, and merge-replace gives it to the second, as two nodes colliding do.
					if (unifiedWrapperOwn.UnifiedWrapper._staysValue(value)) {
						if (!isMergeReplace) return false;
					} else {
						const existingWrapper = resolveWrapper(existing);
						const existingImpl = existingWrapper.____impl;
						const mergedImpl = { ...(existingImpl || {}), ...value };
						// The merged impl replaces the one the node held: a node that held a value the api was handed holds this one.
						const heldInternal = existingWrapper.____slothletInternal;
						existingWrapper.___setImpl(mergedImpl, null, false, false, false, holdsHanded(heldInternal) ? heldInternal.handed : null);
						return true;
					}
				} else if (!existingIsWrapper && valueIsWrapper) {
					// A primitive leaf holds no members to merge, so under merge it is a conflict like any other
					// and the first loaded keeps it (O01): a file's `version = "file"` beside its folder's
					// `version = "dir"` stays "file" (#1002). merge-replace falls through to replace. Only a member
					// the target really holds counts: a node answers `name` and `length` itself when no member
					// sits there, and that answer is not a first-loaded leaf (a self-named file's `name` export). A
					// callable node's proxy reports its function's own `name` and `length` as own properties, so
					// the node is asked for a member, not for an own property (#1018).
					const targetHoldsMember =
						resolveWrapper(targetApi) && isWrapperAnsweredName(key)
							? readApiMember(targetApi, key) !== undefined
							: Objects.hasOwn(targetApi, key);
					if (!isMergeReplace && unifiedWrapperOwn.UnifiedWrapper._staysValue(existing) && targetHoldsMember) {
						return false;
					}
					// Existing is a plain object, new value is wrapper - can't merge into plain object
					// Fall through to replace
				} else {
					// Both are plain objects - use Object.assign
					if (typeof existing === "object" && existing !== null && typeof value === "object" && value !== null) {
						frameworkWrite(existing, () => Objects.assign(existing, value));
						return true;
					}
				}
				// Can't merge - fall through to replace
			}

			// collisionMode === "replace" or can't merge - fall through to assignment
		}

		// Case 3: Block overwrite if not allowed
		if (existing !== undefined && !allowOverwrite && !mutateExisting && !useCollisionDetection) {
			return false; // Assignment blocked
		}

		// Case 4: Direct assignment
		frameworkWrite(targetApi, () => {
			targetApi[key] = value;
		});
		return true;
	}

	/**
	 * Recursively merge a source object into a target object using assignToApiPath logic.
	 *
	 * @param {Object} targetApi - Target object
	 * @param {Object} sourceApi - Source object to merge from
	 * @param {Object} options - Assignment options (passed to assignToApiPath)
	 * @param {boolean} [options.removeMissing=false] - Remove keys from target that don't exist in source
	 * @returns {Promise<void>}
	 *
	 * @description
	 * Recursively walks the source object and assigns each value to the target using
	 * assignToApiPath. This provides consistent merge behavior for both initial build
	 * and hot reload operations.
	 *
	 * @example
	 * await assignment.mergeApiObjects(api.config, newConfigApi, {
	 *     mutateExisting: true,
	 *     syncWrapper,
	 *     removeMissing: false
	 * });
	 */
	async mergeApiObjects(targetApi, sourceApi, options = {}) {
		const config = options.config;
		if (config?.debug?.api) {
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_MERGE_API_OBJECTS_ENTRY",
				targetApiType: typeof targetApi,
				sourceApiType: typeof sourceApi
			});
			this.slothlet.debug("api", {
				key: "DEBUG_MODE_MERGE_API_OBJECTS_SOURCE_KEYS",
				sourceApiKeys: sourceApi ? Objects.keys(sourceApi) : []
			});
		}

		// Allow both objects and functions (functions can have properties too)
		if (!sourceApi || (typeof sourceApi !== "object" && typeof sourceApi !== "function")) {
			if (config?.debug?.api) {
				this.slothlet.debug("api", {
					key: "DEBUG_MODE_MERGE_API_OBJECTS_EXIT_INVALID_SOURCE"
				});
			}
			return;
		}

		const { removeMissing = false, moduleID = null, ...assignOptions } = options;

		// #283: a version dispatcher is a branded framework-internal object that carries slothlet's OWN
		// reserved marker keys (____isVersionDispatcher/____logicalPath). Merging it here copies those keys
		// onto the colliding wrapper, which the framework then reads back as the host (caller null).
		// Brand that wrapper by OBJECT IDENTITY so those specific marker reads are exempt from the
		// module-private host gate — never by name, so a consumer member of the same name (on a
		// non-branded object) stays denied.
		// Brand the raw wrapper (what the read gate checks). resolveWrapper returns null only when
		// targetApi is not a wrapper — the gate never fires on such a value, so branding it would be
		// pointless, and markFrameworkInternal is a no-op on null anyway.
		if (isFrameworkInternal(sourceApi)) {
			markFrameworkInternal(resolveWrapper(targetApi));
		}

		// Merge source keys into target
		const sourceKeys = setFrom(Objects.keys(sourceApi));
		for (const key of setValues(sourceKeys)) {
			const sourceValue = sourceApi[key];
			const targetValue = targetApi[key];

			if (config?.debug?.api) {
				this.slothlet.debug("api", {
					key: "DEBUG_MODE_MERGE_API_OBJECTS_PROCESSING_KEY",
					propKey: key,
					targetValueType: typeof targetValue,
					sourceValueType: typeof sourceValue
				});
			}

			// If both are plain objects (not wrappers), recurse
			if (
				targetValue &&
				typeof targetValue === "object" &&
				!this.isWrapperProxy(targetValue) &&
				sourceValue &&
				typeof sourceValue === "object" &&
				!this.isWrapperProxy(sourceValue)
			) {
				if (config?.debug?.api) {
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_MERGE_API_OBJECTS_RECURSING",
						propKey: key
					});
				}
				await this.mergeApiObjects(targetValue, sourceValue, options);
			} else {
				// Use unified assignment logic
				if (config?.debug?.api) {
					this.slothlet.debug("api", {
						key: "DEBUG_MODE_MERGE_API_OBJECTS_CALLING_ASSIGN",
						propKey: key
					});
				}
				await this.assignToApiPath(targetApi, key, sourceValue, { ...assignOptions, moduleID });
			}
		}

		// Remove keys from target that don't exist in source
		if (removeMissing) {
			for (let ofIndex = 0, ofList = Objects.keys(targetApi); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (!SetMethods.has(sourceKeys, key)) {
					frameworkWrite(targetApi, () => delete targetApi[key]);
				}
			}
		}
	}
}
