/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/builders/modes-processor.mjs
 *	@Date: 2026-01-30T22:47:23-08:00 (1769842043)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:39:46-08:00 (1798414786)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Mode processing orchestration - file/directory processing for eager/lazy modes
 * @module @cldmv/slothlet/builders/modes-processor
 * @internal
 *
 * @description
 * Class-based processor for handling mode-specific file and directory transformations.
 * Extends ComponentBase for consistent dependency injection and error handling.
 *
 * @example
 * const processor = new ModesProcessor(slothlet);
 * await processor.processFiles(api, files, directory, ownership, contextManager, config, 0, "lazy", true, false);
 */
import { ComponentBase } from "#factories/component-base";
import { t } from "#i18n";
import {
	readApiMember,
	isThenableModuleValue,
	thenableExportError,
	isClassInstance,
	isFrameworkReservedKey,
	internals as unifiedWrapperInternals
} from "#handlers/unified-wrapper";
import { getInstanceToken } from "#handlers/lifecycle-token";
import { isCompositionLayer, copyForComposition, holdMember, carryAccessorHolder, carriedAccessorHolder } from "#helpers/composition";
import { inlineAddHoldsExports } from "#helpers/structure-close";
import {
	ArrayMethods,
	Arrays,
	concatLists,
	copyList,
	filterList,
	FunctionMethods,
	listPush,
	Map,
	mapEntries,
	mapList,
	MapMethods,
	Objects,
	Reflect,
	regExpReplace,
	Set,
	setFrom,
	SetMethods,
	splitText,
	StringMethods,
	WeakMap,
	WeakMapMethods
} from "#helpers/intrinsics";
import { internals as instanceImportsInternals } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const unifiedWrapperOwn = unifiedWrapperInternals("lib/builders/modes-processor");
const { setInstanceSelfKind, defaultExportLooksCallable } = instanceImportsInternals("lib/builders/modes-processor");
const { resolveWrapper, frameworkWrite } = unifiedWrapperOwn;
/**
 * Pass on, from one plain object to another it was copied onto, where the accessor at a key was taken from (see
 * `carryAccessorHolder`).
 * @param {object} from - The object the member was copied from.
 * @param {object} to - The object it was copied onto.
 * @param {PropertyKey} key - The member's key.
 * @returns {void}
 * @private
 */
function carryHolderFrom(from, to, key) {
	const holder = carriedAccessorHolder(from, key);
	if (holder !== undefined) carryAccessorHolder(to, key, holder);
}

/**
 * The generic file names a folder's ONLY file goes under the folder as: the file is the folder's
 * module, not a member of it, exactly as a file named like the folder is (see the single-file
 * materialization branch). With any other entry beside it the file is an ordinary member named
 * after itself.
 * @type {Set<string>}
 */
const GENERIC_FOLDER_FILE_NAMES = new Set(["singlefile", "index", "main", "default"]);
/**
 * ModesProcessor - Handles mode-specific file and directory processing.
 *
 * @class
 * @extends ComponentBase
 * @package
 */
// --- API-RULES condition markers (see docs/API-RULES/API-RULES-CONDITIONS.md) ---
// Rule 3 - C22: Empty-value leaf is a callable, not {} — ~L761
// Rule 8 (F05) - C23: Root-contributor collapse — ~L1991

export class ModesProcessor extends ComponentBase {
	/**
	 * Values that are a self-named file's MODULE taking over its folder (folder/folder.mjs): a single
	 * named object export (Case 1) or a default export (Case 2). The lazy folder materializer hoists
	 * only these into the folder; any other value under the folder's own name — a named export that
	 * shares it, or a same-named subfolder — stays a member, as eager composes it (#583).
	 * @type {WeakMap<object, unknown>}
	 */
	#folderModuleValues = new WeakMap();

	static slothletProperty = "modesProcessor";
	/**
	 * Creates a new ModesProcessor instance.
	 *
	 * @param {Object} slothlet - Parent slothlet instance
	 */
	constructor(slothlet) {
		super(slothlet);
	}

	/**
	 * Resolve the collision mode for one leaf's `ownership.register()` call during `processFiles()`.
	 *
	 * @description
	 * Prefers `collisionModeOverride` — the real per-call mode from the caller (e.g.
	 * `api.add()`'s `forceOverwrite`) — over `getOwnershipCollisionMode()`'s config-default
	 * fallback (#365, #367; the latter fixed a separate bug where that fallback's own
	 * `collisionContext` lookup never matched `config.api.collision.mode`'s `{ initial, api }` keys, so it
	 * silently always returned `"merge"` regardless of either value).
	 *
	 * The resolved value — from EITHER source — is then clamped to `"replace"`/`"merge-replace"`
	 * only; anything else (`"merge"`, `"error"`, `"skip"`, `"warn"`) registers as `"merge"`
	 * instead. `"replace"`/`"merge-replace"` are the two modes where the incoming value always
	 * wins on the real composed tree, so registering with the accurate mode is both safe (never
	 * throws mid-build) and necessary (ownership must agree with what's actually live).
	 * `"error"`/`"skip"`/`"warn"` must NOT reach `ownership.register()` here even when they are
	 * the instance's genuinely correct configured mode (as #367's fix makes the config fallback
	 * capable of reporting for the first time) — letting a leaf-level registration throw or
	 * reject mid-build, before the rest of the new module's tree has even finished loading, would
	 * abort with some of its leaves already registered and no rollback; the existing top-level
	 * `setValueAtPath` check (using the real mode directly, not through this method) already
	 * rejects those collisions cleanly, once, before anything from the new module is merged into
	 * the live tree. `"merge"` needs no special-casing either way — its "keep existing" contract
	 * only depends on {@link OwnershipManager#register}'s own leaf-vs-container distinction.
	 * @param {string|null} collisionModeOverride - `processFiles`'s own per-call override parameter.
	 * @param {string} collisionContext - `"initial"` or `"api"`.
	 * @returns {string} The collision mode to pass to `ownership.register()` — always one of `"merge"`, `"replace"`, `"merge-replace"`.
	 * @private
	 */
	#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext) {
		const resolved =
			collisionModeOverride || this.slothlet.helpers.modesUtils.getOwnershipCollisionMode(this.slothlet.config, collisionContext);
		return resolved === "replace" || resolved === "merge-replace" ? resolved : "merge";
	}

	/**
	 * Merge a lazy folder's namespace member into the same-named member of the file it collides with.
	 *
	 * @description
	 * Under merge the file (loaded first) keeps the slot's conflicting members, set on the folder's node
	 * ahead of the folder's own. Where both sides hold a namespace at that key, the folder's members the
	 * file's namespace lacks are added to it, as eager's wrapper merge does (#1002). The folder's value is a
	 * node when the folder composed through processFiles, or the module's own object on the single-file path.
	 *
	 * @param {unknown} fileValue - The file's member, as set on the folder's node.
	 * @param {unknown} folderValue - The folder's member at the same key.
	 * @returns {void}
	 * @private
	 *
	 * @example
	 * this.#mergeCollisionNamespace(fileFolderCollisionImpl.inner, materialized.inner);
	 */
	#mergeCollisionNamespace(fileValue, folderValue) {
		const fileWrapper = resolveWrapper(fileValue);
		if (!fileWrapper || folderValue === null || (typeof folderValue !== "object" && typeof folderValue !== "function")) return;
		if (fileWrapper.____slothletInternal.impl && !fileWrapper.____slothletInternal.state.childrenAdopted) {
			fileWrapper.___adoptImplChildren();
		}
		const folderWrapper = resolveWrapper(folderValue);
		if (folderWrapper) {
			if (folderWrapper.____slothletInternal.impl && !folderWrapper.____slothletInternal.state.childrenAdopted) {
				folderWrapper.___adoptImplChildren();
			}
			for (
				let ofIndex = 0, ofList = filterList(Objects.keys(folderWrapper), (k) => !isFrameworkReservedKey(k));
				ofIndex < ofList.length;
				ofIndex++
			) {
				const key = ofList[ofIndex];
				if (!Objects.hasOwn(fileWrapper, key)) unifiedWrapperOwn.UnifiedWrapper._copyMember(folderWrapper, fileWrapper, key);
			}
			return;
		}
		if (Arrays.isArray(folderValue)) return;
		for (let ofIndex = 0, ofList = Objects.keys(folderValue); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (!isFrameworkReservedKey(key) && !Objects.hasOwn(fileWrapper, key)) fileWrapper.___adoptForeignMember(key, folderValue);
		}
	}

	/**
	 * Register the just-constructed wrapper with {@link ModesProcessor#assignWithRoutineRevert} so it
	 * can be invalidated if the assignment is rejected or throws.
	 * @callback RegisterWrapper
	 * @param {object} wrapper - The constructed `UnifiedWrapper` instance (not its proxy).
	 * @returns {void}
	 */
	/**
	 * Performs one candidate's `new UnifiedWrapper(...)` (when applicable) and `assignToApiPath()` call.
	 * @callback AssignCandidate
	 * @param {RegisterWrapper} registerWrapper - Call with the constructed `UnifiedWrapper` instance (not
	 *   its proxy) immediately after construction, before calling `assignToApiPath()`, so a rejection or
	 *   throw can invalidate it — omit the call entirely when the branch constructs no wrapper at all.
	 * @returns {boolean|Promise<boolean>} Whether the assignment succeeded (or a promise resolving to it).
	 */
	/**
	 * The members an addapi object default contributes to its folder (Rule 11), keyed by name. A plain
	 * object contributes its own enumerable members, a getter or setter as itself (`accessor`). A class
	 * instance contributes what the instance itself answers in plain JavaScript (#590): its own fields and
	 * its accessors, read and written through the instance on every access (`accessor`), and its prototype
	 * methods, called on the instance.
	 * @param {object} content - The addapi default (already merged with its named exports).
	 * @returns {Object<string, {value?: unknown, accessor?: PropertyDescriptor}>} Members by name.
	 * @private
	 */
	#addapiMembers(content) {
		const members = {};
		if (!isClassInstance(content)) {
			for (let ofIndex = 0, ofList = Objects.keys(content); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const descriptor = Objects.getOwnPropertyDescriptor(content, key);
				// A getter or setter stays one on the folder's node, run on that node, as copying the member's
				// descriptor would leave it in plain JavaScript (#585 review).
				members[key] = descriptor && (descriptor.get || descriptor.set) ? { accessor: descriptor } : { value: content[key] };
			}
			return members;
		}
		for (let level = content; level && level !== Objects.prototype; level = Objects.getPrototypeOf(level)) {
			for (let ofIndex = 0, ofList = Objects.getOwnPropertyNames(level); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (key === "constructor" || Objects.hasOwn(members, key)) continue;
				const descriptor = Objects.getOwnPropertyDescriptor(level, key);
				if (level === content && !descriptor.enumerable) continue;
				if (typeof descriptor.value === "function" && isCompositionLayer(content)) {
					// Through a layer, the instance's method, own or from its class, comes back already called on
					// the instance, whose private fields it reaches; a named export the layer holds comes back as
					// itself (#585 review).
					members[key] = { value: content[key] };
				} else if (typeof descriptor.value === "function") {
					// A prototype method, or one the constructor assigned, called on the instance whatever `this`
					// the api call supplies, so the instance's private fields stay reachable.
					const method = descriptor.value;
					const bound = {
						[key](...args) {
							return FunctionMethods.apply(method, content, args);
						}
					}[key];
					Objects.defineProperty(bound, "length", { __proto__: null, value: method.length });
					members[key] = { value: bound };
				} else {
					// A field or an accessor is read and written through the instance, as the instance itself answers
					// it: a getter and setter keep both halves, a setter alone stays write-only, and a writable field
					// takes writes (#585 review).
					const isAccessor = typeof descriptor.get === "function" || typeof descriptor.set === "function";
					const readable = isAccessor ? typeof descriptor.get === "function" : true;
					const writable = isAccessor ? typeof descriptor.set === "function" : descriptor.writable === true;
					members[key] = {
						accessor: {
							get: readable ? () => Reflect.get(content, key) : undefined,
							set: writable
								? (value) => {
										Reflect.set(content, key, value);
									}
								: undefined
						}
					};
				}
			}
		}
		return members;
	}

	/**
	 * Run one internal candidate's wrapper-construction-and-assign, automatically reverting
	 * RoutineManager's speculative raw capture when the assignment is rejected.
	 * @param {string} apiPath - Full api path the candidate targets.
	 * @param {string} moduleID - Module identifier making the contribution.
	 * @param {AssignCandidate} assign - Performs the actual `new UnifiedWrapper(...)` (when applicable)
	 *   and `assignToApiPath()` call, returning (or resolving to) whether the assignment succeeded — see
	 *   the {@link AssignCandidate} / {@link RegisterWrapper} typedefs for the `registerWrapper` contract.
	 * @returns {Promise<boolean>} Whatever `assign()` returned (or resolved to).
	 * @private
	 *
	 * @description
	 * A `UnifiedWrapper`'s construction fires `impl:created` unconditionally — capturing the
	 * candidate into `RoutineManager.raw` — BEFORE `assignToApiPath()`'s collision decision is
	 * known. Every internal collision branch in `processFiles()` needs the same fix on a skip/warn
	 * rejection: restore whatever genuinely pre-existed at this (apiPath, moduleID) pair, or drop
	 * the candidate's capture outright if nothing did. Centralized here instead of repeated at each
	 * of the ~13 call sites (#372/#373 review).
	 *
	 * Reverting `RoutineManager.raw` alone is not enough when `materializeOnCreate` (driven by
	 * `config.loader.materialize`) is set: the constructed wrapper can already be materializing
	 * in the background, and that materialization completing AFTER this revert re-applies its
	 * result and re-fires `impl:changed` — undoing the rollback (see `UnifiedWrapper#___invalidate()`
	 * and its two `invalid`-flag checks inside `___materialize()`). `registerWrapper()` lets this
	 * helper invalidate that specific wrapper too, on both the rejection and throw paths (#372/#373
	 * review, suppressed finding).
	 *
	 * Async (#369): `assign()` calls the now-async `assignToApiPath()` (directly, or transitively —
	 * every branch either returns its promise or is itself wrapped `async`), so this method awaits
	 * `assign()`'s result before deciding whether to revert. Awaiting is mandatory, not cosmetic — a
	 * Promise is truthy regardless of what it resolves to, so `if (!assigned)` against an un-awaited
	 * call would never revert a rejected (skip/warn) candidate, silently keeping its speculative
	 * raw/ownership capture live.
	 *
	 * @example
	 * const assigned = await this.#assignWithRoutineRevert(apiPath, moduleID, (registerWrapper) => {
	 *   const wrapper = new UnifiedWrapper(this.slothlet, { apiPath, moduleID, ... });
	 *   registerWrapper(wrapper);
	 *   return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, wrapper.___createProxy(), {...});
	 * });
	 */
	async #assignWithRoutineRevert(apiPath, moduleID, assign) {
		// Single-pair snapshot for the common case (no wrapper constructed, or the fallback path
		// below when routineManager/ownership aren't registered at all).
		const priorFn = this.slothlet.handlers.routineManager?.snapshotRawEntry(apiPath, moduleID);
		// Wrapper construction (inside assign()) fires impl:created unconditionally, and the generic
		// subscriber (src/slothlet.mjs) reacts by registering ownership using the instance's default
		// mode — clamped to "replace"/"merge-replace" only, so it always succeeds regardless of what
		// assignToApiPath()'s real per-call mode later decides. Snapshot here too so a skip/warn
		// rejection (or a throw) can restore-or-drop this candidate's speculative ownership entry,
		// not just its routine capture (#372/#373 review, suppressed finding).
		const priorOwnershipEntry = this.slothlet.handlers.ownership?.snapshotPathEntry(apiPath, moduleID);
		// A whole-MODULE snapshot too, taken fresh right before this ONE candidate's own
		// construction: an eager wrapper built from an OBJECT initialImpl adopts child properties
		// immediately, firing impl:created for descendant paths (e.g. "apiPath.initialize") BEFORE
		// assignToApiPath()'s parent-level collision decision is known. If the parent is rejected,
		// those descendant raw/ownership entries (and their own wrappers) must be reverted too, or
		// an unmounted candidate's descendant routines can still run (#372/#373 review, suppressed
		// finding). Only consulted when a wrapper was actually constructed (see revert() below) —
		// cheap to always take (a filter over already-in-memory state), so no need to defer it.
		// With no routine handler (an instance it was taken off) there is nothing to snapshot, and the
		// revert below has nothing to restore.
		const priorRawEntries = this.slothlet.handlers.routineManager?.snapshotRawEntries(moduleID) ?? new Map();
		const priorOwnershipEntries = this.slothlet.handlers.ownership?.snapshotModuleEntries(moduleID) ?? new Map();
		let constructedWrapper = null;
		const registerWrapper = (wrapper) => {
			constructedWrapper = wrapper;
		};
		const revert = () => {
			if (constructedWrapper) {
				// The subtree walk's own top-level revert(apiPath) already covers the exact pair the
				// single-pair snapshots above cover — walk ONLY, don't also apply the single-pair
				// revert, or the parent pair gets reverted twice (harmless, but redundant).
				this.slothlet.handlers.routineManager?.revertSpeculativeSubtree(constructedWrapper, moduleID, apiPath, priorRawEntries);
				this.slothlet.handlers.ownership?.revertSpeculativeSubtree(constructedWrapper, moduleID, apiPath, priorOwnershipEntries);
				this.slothlet.handlers.apiManager?.invalidateSpeculativeWrappers(constructedWrapper);
			} else {
				// No wrapper for this branch (a raw-value assignment) — nothing to walk.
				this.slothlet.handlers.routineManager?.revertRawEntry(apiPath, moduleID, priorFn);
				this.#revertOwnershipEntry(apiPath, moduleID, priorOwnershipEntry);
			}
		};
		let assigned;
		try {
			assigned = await assign(registerWrapper);
		} catch (err) {
			// A synchronous collisionMode: "error" throw from assignToApiPath() skips the `if
			// (!assigned)` revert below entirely. addApiComponent()'s own buildAPI() try/catch already
			// reverts this on the EAGER cold-start/api.add() path, but processFiles() also runs from
			// LAZY materialization callbacks that fire asynchronously, well after that outer try/catch
			// has already returned — a throw there would otherwise leave this candidate's speculative
			// capture in RoutineManager.raw permanently. Reverting here too is redundant-but-harmless
			// on the already-covered eager path and closes the gap on the lazy one (#372 review).
			revert();
			throw err;
		}
		if (!assigned) {
			revert();
		}
		return assigned;
	}

	/**
	 * Restore or drop exactly one (apiPath, moduleID) ownership entry after an internal candidate
	 * at that path was rejected — the {@link OwnershipManager} counterpart of
	 * {@link RoutineManager#revertRawEntry}, used by {@link ModesProcessor#assignWithRoutineRevert}.
	 * @param {string} apiPath - Full api path the rejected candidate targeted.
	 * @param {string} moduleID - Module identifier the rejected candidate belongs to.
	 * @param {{value: *, filePath: (string|null), source: string, isMergeLoss: boolean}|undefined} priorOwnershipEntry -
	 *   This pair's entry snapshot from BEFORE the candidate's own wrapper construction ran, from
	 *   {@link OwnershipManager#snapshotPathEntry} — `undefined` when there was no genuine prior
	 *   registration (the candidate's speculative one must be dropped outright).
	 * @returns {void}
	 * @private
	 */
	#revertOwnershipEntry(apiPath, moduleID, priorOwnershipEntry) {
		const ownership = this.slothlet.handlers.ownership;
		// With no ownership handler there is no entry to restore or drop.
		if (!ownership) return;
		if (priorOwnershipEntry) ownership.restoreEntry(moduleID, apiPath, priorOwnershipEntry);
		else ownership.removePath(apiPath, moduleID);
	}

	/**
	 * The descriptor to carry an accessor member with, so a getter or setter stays live on the node it
	 * moves to instead of being read once into a value (#585 review). An accessor adoption put on a
	 * wrapper is described as the module's own getter and setter.
	 * @param {object} source - A wrapper (raw or its proxy) or a plain object holding the member.
	 * @param {PropertyKey} key - The member's key.
	 * @returns {PropertyDescriptor|null} An enumerable, configurable accessor descriptor, or null when the
	 *   member is data (carried as its value, as before).
	 * @private
	 *
	 * @example
	 * const accessor = this.#accessorToCarry(existingWrapper, "total");
	 */
	#accessorToCarry(source, key) {
		const sourceWrapper = source instanceof unifiedWrapperOwn.UnifiedWrapper ? source : resolveWrapper(source);
		const descriptor = sourceWrapper
			? unifiedWrapperOwn.UnifiedWrapper._memberDescriptor(sourceWrapper, key)
			: Objects.getOwnPropertyDescriptor(source, key);
		return descriptor && !("value" in descriptor)
			? { __proto__: null, get: descriptor.get, set: descriptor.set, enumerable: true, configurable: true }
			: null;
	}

	/**
	 * Carry the members adopted onto a composed callable module's wrapper across to the function its
	 * impl extracts as. A callable impl extracts as the function itself, which misses children adopted
	 * onto the wrapper (a sibling module attached after the self-named one composed lives there), and
	 * dropping them would erase them from the surface. Members already on the function keep priority.
	 * @param {object} sourceWrapper - The composed module's raw wrapper.
	 * @param {Function} fn - The function its impl extracts as.
	 * @returns {void}
	 * @private
	 */
	#carryWrapperChildren(sourceWrapper, fn) {
		for (let ofIndex = 0, ofList = Objects.keys(sourceWrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			// hasOwnProperty, not `in`: `in` walks Function.prototype, so a module exporting a name like
			// `toString` or `call` would read as already present and be dropped, while the proxy surface
			// serves wrapper children ahead of anything inherited. Defined with the descriptor shape adoption
			// gives children (non-writable, enumerable, configurable) rather than assigned.
			if (isFrameworkReservedKey(key) || Objects.hasOwn(fn, key)) continue;
			const accessor = this.#accessorToCarry(sourceWrapper, key);
			unifiedWrapperOwn.UnifiedWrapper._placeMember(
				fn,
				key,
				accessor ?? { __proto__: null, value: sourceWrapper[key], writable: false, enumerable: true, configurable: true },
				sourceWrapper
			);
		}
	}

	/**
	 * Take a plain object module again from the value its file composed.
	 *
	 * @description
	 * Rebuilding a plain object module from its wrapper copies each member's current value, so a getter
	 * stops reading later writes. The value the file composed still holds its accessors; a copy of it is
	 * returned with the members attached to the wrapper after it composed (#585 review).
	 *
	 * @param {Function|object} moduleProxy - The module's proxy, as recorded when its file composed.
	 * @param {object} moduleWrapper - That proxy's wrapper.
	 * @param {*} extractedImpl - The wrapper's extracted value.
	 * @returns {object|null} The copy, or null when the module is not a plain object composed by a file.
	 * @private
	 *
	 * @example
	 * const value = this.#fromComposedModule(materialized[categoryName], mainValueW, extractedImpl);
	 */
	#fromComposedModule(moduleProxy, moduleWrapper, extractedImpl) {
		const composed = WeakMapMethods.get(this.#folderModuleValues, moduleProxy);
		if (
			composed === null ||
			typeof composed !== "object" ||
			isCompositionLayer(moduleWrapper.____slothletInternal.impl) ||
			extractedImpl === null ||
			typeof extractedImpl !== "object" ||
			Objects.getPrototypeOf(extractedImpl) !== Objects.prototype
		) {
			return null;
		}
		const copy = copyForComposition(composed, { addsMembers: true });
		for (let ofIndex = 0, ofList = Objects.keys(moduleWrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (SetMethods.has(unifiedWrapperOwn.UnifiedWrapper.INTERNAL_KEYS, key) || Reflect.getOwnPropertyDescriptor(composed, key)) continue;
			const accessor = this.#accessorToCarry(moduleWrapper, key);
			if (accessor) unifiedWrapperOwn.UnifiedWrapper._placeMember(copy, key, accessor, moduleWrapper);
			else holdMember(copy, key, moduleWrapper[key]);
		}
		return copy;
	}

	/**
	 * Whether a self-named file's default export, not its export named after the folder, is the folder's
	 * value: the module has a default and the same-named export is another value (F04: the default is the
	 * folder's callable and the other exports, that one included, are its members). A same-named export
	 * that is the default itself (`export { logger }` beside `export default function logger`) is the
	 * same value either way.
	 * @param {object} exports - The module's exports.
	 * @param {string} name - The folder's (and file's) name.
	 * @returns {boolean} True when the default is the folder's value.
	 * @private
	 *
	 * @example
	 * // calc/calc.mjs: export default function calc() {}; export { calc2 as calc };
	 * this.#defaultOutranksSelfNamed(exports, "calc"); // true
	 */
	#defaultOutranksSelfNamed(exports, name) {
		return Objects.hasOwn(exports, "default") && exports[name] !== exports.default;
	}

	/**
	 * The members named like a function's own built-in properties (`name`, `length`, `prototype`) that a
	 * composed callable module's wrapper holds. They are kept off `Object.keys` of a callable wrapper and
	 * belong on the folder's wrapper, where eager composes them (#571 review).
	 * @param {object} sourceWrapper - The composed module's raw wrapper.
	 * @returns {Map<string, unknown>} The members by name.
	 * @private
	 */
	#builtinNamedMembers(sourceWrapper) {
		const members = new Map();
		for (let ofIndex = 0, ofList = ["name", "length", "prototype"]; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (Objects.hasOwn(sourceWrapper, key)) MapMethods.set(members, key, sourceWrapper[key]);
		}
		return members;
	}

	/**
	 * Apply a lazy folder's composed value, then put the built-in-named members on the folder's wrapper.
	 * The value is set first, so adoption has run and does not sweep the members away. A wrapper
	 * invalidated while its materializer ran applies nothing (#372), and takes no members either.
	 * @param {Function} setImpl - The materializer's setter; returns false when the wrapper was invalidated.
	 * @param {object} owner - The folder's wrapper.
	 * @param {unknown} value - The folder's composed value.
	 * @param {Map<string, unknown>} members - The built-in-named members, by name.
	 * @returns {void}
	 * @private
	 */
	#applyWithBuiltinMembers(setImpl, owner, value, members) {
		if (!setImpl(value)) return;
		for (const ofEntry of mapEntries(members)) {
			const key = ofEntry[0],
				member = ofEntry[1];
			Objects.defineProperty(owner, key, { __proto__: null, value: member, writable: false, enumerable: true, configurable: true });
		}
	}

	/**
	 * Refuse a thenable value before a lazy materializer returns it (#571 review).
	 *
	 * The materializer is async, so returning a thenable makes its promise call that `then` and wait on
	 * it: a `then` that never settles left the folder loading forever and its shutdown waiting on it, and
	 * one that does would replace the folder's value with what it settles to. The eager build refuses the
	 * same values in the same places, so both modes agree. A `then` holding data is not a thenable and
	 * passes, as it does for an `await`.
	 * @param {unknown} value - The folder's composed value.
	 * @param {string} location - Its api path, named in the error.
	 * @returns {unknown} `value`, unchanged.
	 * @throws {SlothletError} MODULE_THENABLE_EXPORT when `value` has a callable `then`, its own or one it
	 * inherits (a class's), or answers one from a Proxy's `get` trap.
	 * @private
	 *
	 * @example
	 * return this.#refuseThenableValue(implToWrap, apiPath);
	 */
	#refuseThenableValue(value, location) {
		// A framework wrapper is not a module's export: an unloaded one answers `then` with its own
		// waiting-proxy machinery, which is how slothlet resolves it. Only a module's own value is checked.
		if (value === null || (typeof value !== "object" && typeof value !== "function") || resolveWrapper(value) !== null) return value;
		// A `then` getter is refused by name without running; a user Proxy is asked as an `await` would ask,
		// since the value is about to be awaited.
		if (isThenableModuleValue(value)) {
			throw thenableExportError(this.slothlet.SlothletError, location);
		}
		return value;
	}

	/**
	 * The folder a subdirectory's level is built from (#743). A folder whose only entry is a folder of the same name is
	 * one level, not two: `e/e/x.mjs` is `api.e.x`. The outer folder is dropped and the inner one stands for it, as
	 * often as that holds (`t/t/t/x.mjs` is `api.t.x`). With anything else beside the inner folder (a file, another
	 * folder) both levels stay: `c/z.mjs` + `c/c/x.mjs` is `api.c.z` and `api.c.c.x`. A FILE named after its folder is
	 * Rule 1's business, not this one's.
	 * @param {{name: string, path?: string, children: {files: Array, directories: Array}}} subDir - A subdirectory's scan node.
	 * @returns {{name: string, path?: string, sourceName?: string, children: {files: Array, directories: Array}}} The
	 *   scan node to build from: `subDir` itself, or the innermost same-named folder, with `sourceName` set to its
	 *   path below the folder `subDir` sits in.
	 * @private
	 *
	 * @example
	 * this.#collapseSameNamedFolder(scanOf("e/")).path; // ".../e/e" when e/ holds only e/
	 */
	#collapseSameNamedFolder(subDir) {
		// Rule 22 (F09) - C26: Same-Named Folder Deduplication
		const sanitize = this.slothlet.helpers.sanitize;
		const name = sanitize.sanitizePropertyName(subDir.name);
		let current = subDir;
		let sourceName = subDir.name;
		for (;;) {
			const { files, directories } = current.children;
			if (files.length !== 0 || directories.length !== 1) break;
			const inner = directories[0];
			if (sanitize.sanitizePropertyName(inner.name) !== name) break;
			sourceName = `${sourceName}/${inner.name}`;
			current = inner;
		}
		return current === subDir ? subDir : { ...current, sourceName };
	}

	/**
	 * The member names a folder's own entries produce: its files and subdirectories, sanitized the way
	 * the build names them. A FILE named after the folder is left out, since it flattens into the folder
	 * rather than becoming a member; a subfolder named after it stays, because it is a nested namespace
	 * (`name/name/` → `name.name`, #581). So is an `addapi` file, which is the folder's self-named file
	 * wherever it sits (Rule 11 with F01), and a generic-named file (`singlefile`, `index`, `main`,
	 * `default`) that is the folder's ONLY entry, which the folder takes as its module the way it takes
	 * a self-named one. Handed to a lazy folder's wrapper so a member wins over anything the wrapper or
	 * its proxy target answers for that name (`session/name/`, `session/prototype/`) before the folder
	 * loads (#571), and so the folder lists exactly the members it will hold once it loads (#1248).
	 * @param {{name: string, children: {files: Array<{name: string}>, directories: Array<{name: string}>}}} directory -
	 *   The folder's scan node.
	 * @returns {string[]} Member names.
	 * @private
	 */
	#folderMemberNames(directory) {
		const sanitize = this.slothlet.helpers.sanitize;
		const ownName = sanitize.sanitizePropertyName(directory.name);
		const { files, directories } = directory.children;
		// A generic-named file is the folder's module only as its sole entry, as the materialization's
		// single-file branch takes it: with a sibling file or a subfolder beside it, it is an ordinary
		// member named after itself.
		const soleFile = files.length === 1 && directories.length === 0;
		const fileNames = filterList(
			mapList(files, (file) => sanitize.sanitizePropertyName(file.name)),
			(name) =>
				name !== ownName && name !== "addapi" && !(soleFile && SetMethods.has(GENERIC_FOLDER_FILE_NAMES, StringMethods.toLowerCase(name)))
		);
		return concatLists(
			fileNames,
			mapList(directories, (dir) => sanitize.sanitizePropertyName(dir.name))
		);
	}

	/**
	 * The name of the file a folder composes as its own module (Rule 8, F05): its only file, with no
	 * subfolder beside it, when the file is neither named after the folder nor generically named — the
	 * same shape the materialization's single-file branch takes as the folder's self file. The file's
	 * exports are then the folder's members, known only once it loads, so the file's own name is not
	 * one the folder lists before the load (#1248). It stays in `memberNames` (#571), which decides
	 * member reads, not listings, so this is what the listing and `in` skip.
	 * @param {{name: string, children: {files: Array<{name: string}>, directories: Array<{name: string}>}}} directory -
	 *   The folder's scan node.
	 * @returns {string|null} The sole file's sanitized name, or null when the folder does not compose
	 *   one this way.
	 * @private
	 */
	#folderSoleEntry(directory) {
		const sanitize = this.slothlet.helpers.sanitize;
		const ownName = sanitize.sanitizePropertyName(directory.name);
		const { files, directories } = directory.children;
		if (files.length !== 1 || directories.length !== 0) return null;
		const name = sanitize.sanitizePropertyName(files[0].name);
		if (name === ownName || name === "addapi") return null;
		if (SetMethods.has(GENERIC_FOLDER_FILE_NAMES, StringMethods.toLowerCase(name))) return null;
		return name;
	}

	/**
	 * Whether a folder holds a file it composes as itself beside whatever else it holds: a file named
	 * after the folder, or an `addapi` file (Rule 11 with F01). Such a file decides what the folder loads
	 * as (a function when its default export is one), known only once it loads, so a folder that holds
	 * one lists the function form it stands in as before the load even when the scan knows other members
	 * of it (#1293). A generic-named sole file and a sole other file are the folder's `soleEntry`.
	 * @param {{name: string, children: {files: Array<{name: string}>}}} directory - The folder's scan node.
	 * @returns {boolean} True when the folder holds a self-named or `addapi` file.
	 * @private
	 */
	#folderSelfFile(directory) {
		const sanitize = this.slothlet.helpers.sanitize;
		const ownName = sanitize.sanitizePropertyName(directory.name);
		const files = directory.children.files;
		for (let index = 0; index < files.length; index++) {
			const name = sanitize.sanitizePropertyName(files[index].name);
			if (name === ownName || name === "addapi") return true;
		}
		return false;
	}

	/**
	 * Whether a file's exports join the folder's own members (#2379): a file named like the folder beside it in the
	 * folder's parent, or a generically named file (`index`, `main`, `default`, `singlefile`) that is the folder's
	 * only entry — the folder takes the file as its module the way it takes a self-named one, so the file's exports
	 * are the folder's members, known only once the folder loads. The scan cannot list them, so a folder that holds
	 * one answers unknown for the members it will hold.
	 * @param {{name: string, children: {files: Array<{name: string}>, directories: Array<object>}}} sub - The folder's scan node.
	 * @param {{children: {files: Array<{name: string}>}}} parent - The folder's parent scan node, whose files sit beside it.
	 * @returns {boolean} True when a file's exports join the folder's own.
	 * @private
	 */
	#folderJoinedFile(sub, parent) {
		const sanitize = this.slothlet.helpers.sanitize;
		const ownName = sanitize.sanitizePropertyName(sub.name);
		const parentFiles = parent.children.files;
		for (let index = 0; index < parentFiles.length; index++) {
			if (sanitize.sanitizePropertyName(parentFiles[index].name) === ownName) return true;
		}
		const files = sub.children.files;
		if (files.length === 1 && sub.children.directories.length === 0) {
			const name = sanitize.sanitizePropertyName(files[0].name);
			if (SetMethods.has(GENERIC_FOLDER_FILE_NAMES, StringMethods.toLowerCase(name))) return true;
		}
		return false;
	}

	/**
	 * The folder entries a folder's scan gives it, for listing a member of a folder that has not loaded
	 * yet (#1248): each subdirectory's member names, and its own subdirectory entries the same way, so a
	 * member of a folder nothing has loaded lists what eager lists of it. A file's exports are its
	 * module's, known only once the module loads, so files record nothing.
	 * @param {{children: {files: Array<{name: string}>, directories: Array<{name: string, children: object}>}}} directory -
	 *   The folder's scan node.
	 * @returns {Map<string, {names: Set<string>, sole: string|null, self: boolean, joined: boolean, folders: Map<string, object>, path: string|null}>} Each
	 *   subdirectory's entry record, by its sanitized name, with the directory the record's folder sits in.
	 * @private
	 */
	#folderEntryScan(directory) {
		const sanitize = this.slothlet.helpers.sanitize;
		const folders = new Map();
		const subdirectories = directory.children.directories;
		for (let index = 0; index < subdirectories.length; index++) {
			const sub = subdirectories[index];
			MapMethods.set(folders, sanitize.sanitizePropertyName(sub.name), {
				names: setFrom(this.#folderMemberNames(sub)),
				sole: this.#folderSoleEntry(sub),
				self: this.#folderSelfFile(sub),
				joined: this.#folderJoinedFile(sub, directory),
				folders: this.#folderEntryScan(sub),
				path: sub.path ?? null
			});
		}
		return folders;
	}

	/**
	 * Recursively walk a directory's scanned files/subdirectories and compose them onto `api`.
	 * @param {Object} api - Root api object being built.
	 * @param {Array<Object>} files - This directory's own files (from the loader's scan structure).
	 * @param {{name: string, path?: string, children: {files: Array, directories: Array}}} directory - This directory's own scan node.
	 * @param {number} currentDepth - Recursion depth, for `apiDepth` enforcement.
	 * @param {string} mode - `"eager"` or `"lazy"`.
	 * @param {boolean} isRoot - Whether this call is the top-level (mount root) invocation.
	 * @param {boolean} recursive - Whether to descend into subdirectories at all.
	 * @param {boolean} [populateDirectly=false] - Pour this directory's contents directly into `api` (no nested namespace level) — used for transparent-folder and lazy-materialization callers.
	 * @param {string} [apiPathPrefix=""] - Dotted api path prefix this directory's own entries are built under.
	 * @param {string} [collisionContext="initial"] - `"initial"` or `"api"` — which `config.api.collision.mode` policy governs this build.
	 * @param {string|null} [moduleID=null] - Module id every leaf produced by this call is attributed to.
	 * @param {string|null} [sourceFolder=null] - Filesystem path this directory was scanned from, for metadata.
	 * @param {string|null} [cacheBust=null] - Cache-busting value forwarded to dynamic imports.
	 * @param {string|null} [collisionModeOverride=null] - Per-call override (e.g. `api.add()`'s `forceOverwrite`) that takes precedence over `collisionContext`'s config default for every leaf this call (and its own recursive calls) produces.
	 * @param {boolean} [rootUnwrap=false] - The mount exposes its single root entry's exports directly at the mount path (a single-file or synthetic `api.add()`), so that entry creates no api level.
	 * @param {boolean} [transparent=false] - With `populateDirectly`: this directory is a transparent folder, poured into the mount's own level (the one `apiPathPrefix` names), so it adds no path segment.
	 * @param {string|null} [ownPath=null] - The api path of the level this directory's entries are placed on, when the caller placed that level itself (a subdirectory's node, a lazy folder being loaded). Without it the level is `apiPathPrefix` plus the directory's name.
	 * @returns {Promise<Function|null>} The root-level default-export contributor function, if one was found at this call's own top level; otherwise `null`.
	 * @package
	 */
	async processFiles(
		api,
		files,
		directory,
		currentDepth,
		mode,
		isRoot,
		recursive,
		populateDirectly = false,
		apiPathPrefix = "",
		collisionContext = "initial",
		moduleID = null,
		sourceFolder = null,
		cacheBust = null,
		collisionModeOverride = null,
		rootUnwrap = false,
		transparent = false,
		ownPath = null
	) {
		// The effective per-call collision mode for every collision-detecting assignToApiPath() call
		// this invocation makes: the caller's own override (e.g. api.add()'s forceOverwrite) when
		// supplied, otherwise the context-appropriate config default. Threading the SAME resolved
		// value into every call (not just one) keeps every internal collision within this module's
		// own build agreeing with the mount's own top-level decision (#365/#366 review — see #373).
		// Third || arm ("replace") unreachable — collision config always supplies an initial/api value.
		const modes_effectiveCollisionMode =
			/* v8 ignore next */
			collisionModeOverride ||
			(collisionContext === "initial" ? this.slothlet.config.api.collision.mode.initial : this.slothlet.config.api.collision.mode.api) ||
			"replace";

		const categoryName = isRoot && !populateDirectly ? null : this.slothlet.helpers.sanitize.sanitizePropertyName(directory.name);

		// Every api path this call records is derived from where the node is placed (#743): the path of the level this
		// directory's entries go on, plus the key an entry is assigned under. Nothing rebuilds a path from strings a
		// second time, so the tree and the recorded path cannot disagree: permissions, hooks, ownership and metadata
		// all key off the recorded one.
		//
		// The level is the mount's own (the root, or a transparent folder poured into it, which adds no segment), or
		// this directory's own: the path its caller placed it at, or its parent's path plus its name.
		const atMountLevel = (isRoot && !populateDirectly) || (populateDirectly && transparent);
		const levelPath = atMountLevel ? apiPathPrefix : (ownPath ?? (apiPathPrefix ? `${apiPathPrefix}.${categoryName}` : categoryName));

		// The folder the mount's direct child named like the mount's last segment is built from, Rule 22 applied: the
		// transparent folder itself when this call pours it in, or found among the mount root's folders.
		let mountChildFolder = null;
		if (apiPathPrefix && populateDirectly && transparent) {
			mountChildFolder = directory.path;
		} else if (apiPathPrefix && isRoot && !populateDirectly) {
			const sanitize = this.slothlet.helpers.sanitize;
			const mountLeaf = sanitize.sanitizePropertyName(ArrayMethods.pop(splitText(apiPathPrefix, ".")));
			const sameNamed = ArrayMethods.find(
				directory.children.directories,
				(scanned) => sanitize.sanitizePropertyName(scanned.name) === mountLeaf
			);
			mountChildFolder = sameNamed ? this.#collapseSameNamedFolder(sameNamed).path : null;
		}

		/**
		 * Whether `addApiComponent` hoists an entry placed on the mount's level under the mount's last segment onto
		 * the mount itself (Rule 13, F08/C25). It does when the entry comes from a direct child of the mounted folder:
		 * a file at its root, or a file directly inside its subfolder of that name, which is the folder Rule 22 leaves
		 * standing for it (`e/e/e.mjs` mounted at `e` is `e.a`, as `e/e.mjs` is). A folder is never hoisted: the one
		 * named like the mount at its root is poured in as it is (never placed under the key), and one of that name
		 * inside it is a nested namespace (`c/z.mjs` + `c/c/x.mjs` mounted at `c` is `c.z` and `c.c.x`). The node
		 * placed for the hoist records the mount path, and `addApiComponent` hoists exactly the node that does, so the
		 * path recorded here is the path it ends up at.
		 * @param {string|null|undefined} filePath - The file or folder the entry's node is built from.
		 * @param {boolean} [isFolder=false] - Whether the entry is a folder.
		 * @returns {boolean} Whether it is hoisted.
		 */
		const hoistedOntoMount = (filePath, isFolder = false) => {
			if (isFolder) return false;
			if (typeof filePath !== "string" || typeof sourceFolder !== "string") return true;
			const normalize = (value) => regExpReplace(/\/$/, regExpReplace(/\\/g, value, "/"), "");
			const entryDir = ArrayMethods.join(copyList(splitText(normalize(filePath), "/"), 0, -1), "/");
			const mountFolder = normalize(sourceFolder);
			const childFolder =
				typeof mountChildFolder === "string"
					? normalize(mountChildFolder)
					: `${mountFolder}/${ArrayMethods.pop(splitText(apiPathPrefix, "."))}`;
			return entryDir === mountFolder || entryDir === childFolder;
		};

		/**
		 * The path of an entry placed on the mount's level under `key`.
		 * @param {string} key - The key the entry is assigned under.
		 * @param {string|null} [filePath=null] - The file or folder the entry's node is built from.
		 * @param {boolean} [isFolder=false] - Whether the entry is a folder.
		 * @returns {string} Its api path.
		 */
		const rootKeyPath = (key, filePath = null, isFolder = false) => {
			if (!apiPathPrefix) return key;
			// A single-file or synthetic mount: `addApiComponent` exposes the file's exports directly at the mount
			// path, so the level named after the file is never on the api and contributes no segment.
			if (rootUnwrap && isRoot) return apiPathPrefix;
			// Rule 13 (F08/C25). `addApiComponent` hoists an entry named like the last segment of the mount path
			// off the surface — `api.add("exts.alpha", …)` over a folder holding `alpha.mjs` yields
			// `exts.alpha.op`, never `exts.alpha.alpha.op`. That level does not exist on the api and contributes no
			// segment; leaving it in produced a path no caller could reach (#243). An entry it leaves in place
			// (one from deeper in the folder) keeps its segment.
			if (key === ArrayMethods.pop(splitText(apiPathPrefix, ".")) && hoistedOntoMount(filePath, isFolder)) return apiPathPrefix;
			return `${apiPathPrefix}.${key}`;
		};

		/**
		 * The path of an entry this directory places on its level under `key`.
		 * @param {string} key - The key the entry is assigned under.
		 * @param {string|null} [filePath=null] - The file or folder the entry's node is built from.
		 * @param {boolean} [isFolder=false] - Whether the entry is a folder.
		 * @returns {string} Its api path.
		 */
		const memberPath = (key, filePath = null, isFolder = false) => {
			if (atMountLevel) {
				// A transparent folder's self-named file is a node of its own on the mount's level; what the folder
				// places after it goes on that node, beneath its path.
				const node = targetApi !== api ? resolveWrapper(targetApi) : null;
				if (node) return `${node.____slothletInternal.apiPath}.${key}`;
				// An entry merged into a node already at the key sits where that node does.
				const existing = modes_effectiveCollisionMode === "replace" ? null : resolveWrapper(readApiMember(api, key));
				if (existing && typeof existing.____slothletInternal.apiPath === "string") return existing.____slothletInternal.apiPath;
				return rootKeyPath(key, filePath, isFolder);
			}
			return levelPath ? `${levelPath}.${key}` : key;
		};
		/**
		 * Whether the node built from a file at this level is an inline add's mount holding its exports (#1464).
		 * @param {object} file - The file entry.
		 * @returns {boolean} Whether it is.
		 */
		const isInlineMount = (file) => rootUnwrap && isRoot && file.synthetic === true && inlineAddHoldsExports(file.exports);

		let rootDefaultFunction = null;
		const rootContributors = []; // Track all root-level default exports for multi-detection
		// The build's own writes to the level are the framework's (see `frameworkWrite`): a node the build writes into is
		// one an earlier build made, and a write the build makes there is no change of the tree's to keep across a reload
		// (#1292). Marked per write, not by the instance's build depth, so a write another maker makes while a build is
		// suspended is still the tree's own change.
		// A member read (#571): `session.name` is the string "session" when `session` has no `name`
		// member yet, and the folder `session/name/` must not mistake that answer for itself.
		let targetApi =
			isRoot && !populateDirectly
				? api
				: populateDirectly
					? api
					: frameworkWrite(api, () => (api[categoryName] = readApiMember(api, categoryName) || {}));

		// The prefix a nested directory inherits is this level's own path.
		const childPathPrefix = levelPath;

		// CRITICAL: Root files should ALWAYS be wrapped eagerly, even in lazy mode
		// This ensures file wrappers are materialized for collision handling
		const isRootFile = currentDepth === 0 && !populateDirectly;
		const effectiveMode = mode === "lazy" && isRootFile ? "eager" : mode;
		const shouldWrap = !(effectiveMode === "lazy" && populateDirectly);

		if (!isRoot && shouldWrap && !populateDirectly) {
			const existingTarget = api[categoryName];
			if (existingTarget && resolveWrapper(existingTarget)) {
				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_CATEGORY_REUSE_EXISTING_WRAPPER",
						categoryName,
						apiPath: resolveWrapper(existingTarget)?.apiPath
					});
				}
				targetApi = existingTarget;
			} else if (existingTarget === undefined || (typeof existingTarget === "object" && existingTarget !== null)) {
				// If existingTarget is a wrapper proxy, don't try to clone it - use empty object
				// The wrapper will be populated with new children during file processing
				// existingTarget never has a wrapper in this else-if (the outer if already handled that); ? {} arm is unreachable.
				const initialImpl = resolveWrapper(existingTarget)
					? /* v8 ignore next */ {}
					: // existingTarget is always the actual value here (not undefined); || {} fallback is unreachable.
						this.slothlet.helpers.modesUtils.cloneWrapperImpl(/* v8 ignore next */ existingTarget || {}, mode);
				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_CATEGORY_WRAPPER_CREATED",
						categoryName,
						apiPath: levelPath
					});
				}
				const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
					mode: effectiveMode,
					apiPath: levelPath,
					initialImpl,
					filePath: directory.path,
					moduleID: moduleID || categoryName,
					sourceFolder
				});
				frameworkWrite(api, () => {
					api[categoryName] = wrapper.___createProxy();
				});

				// Tag folder wrapper with system metadata so folders have metadata accessible
				if (this.slothlet.handlers?.metadata) {
					this.slothlet.handlers.metadata.tagSystemMetadata(
						wrapper,
						{
							filePath: directory.path,
							apiPath: levelPath,
							moduleID: moduleID || "base",
							sourceFolder: sourceFolder || directory.path
						},
						getInstanceToken(this.slothlet)
					);
				}

				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_CATEGORY_WRAPPER_ASSIGNED",
						categoryName
					});
				}
				targetApi = api[categoryName];
				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_CATEGORY_CREATED",
						categoryName,
						apiPath: wrapper.apiPath
					});
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_CATEGORY_TARGET_API_STATUS",
						isWrapper: !!resolveWrapper(targetApi),
						targetApiKeys: Objects.keys(targetApi)
					});
				}
			}
		}
		if (!isRoot && this.slothlet.config.debug?.modes) {
			this.slothlet.debug("modes", {
				message: await t("DEBUG_MODE_PROCESSING_DIRECTORY", { mode, categoryName, currentDepth })
			});
		}
		// Load all modules
		const loadedModules = [];
		// The base load's first build, before its api exists: the root's kind decides the form of `self` its files get
		// (#803), and is known once a root file whose default export is a function has loaded.
		const modes_noteRootKind = isRoot && !apiPathPrefix && !populateDirectly && !this.slothlet.boundApi;
		let modes_rootFunctions = 0;
		/**
		 * Load one file's exports. They come back held in a box: an async function that returned them would adopt them,
		 * calling a `then` member a synthetic export carries, which the build refuses by name below (#571) and must never
		 * run or wait on.
		 * @param {object} file - The file entry.
		 * @returns {Promise<{exports: object}>} Its exports, boxed.
		 */
		/**
		 * The paths a file's top-level code can run as while the file first loads (its module path, see the S4 rule in
		 * PERMISSIONS.md), read before its exports are known: the file's own path, or the level's for a file the level
		 * takes its name from (its self-named file, `addapi`). The only file of a folder may take the folder's path once its
		 * exports are known, so both are given and both have to be allowed.
		 * @param {object} file - The file entry.
		 * @returns {string[]} The paths.
		 */
		const modes_moduleLoadPaths = (file) => {
			const name = this.slothlet.helpers.sanitize.sanitizePropertyName(file.name);
			const own = levelPath ? `${levelPath}.${name}` : name;
			if (levelPath && (name === "addapi" || (categoryName && name === categoryName))) return [levelPath];
			return levelPath && files.length === 1 ? [own, levelPath] : [own];
		};
		const modes_loadExports = async (file) => {
			// Synthetic / in-memory leaf (#117): exports are supplied directly on the file
			// entry, so skip the disk load + extractExports. Everything downstream (flatten,
			// wrap, assign) operates on the same `{ default?, ...named }` shape a file produces.
			if (file.synthetic) return { exports: file.exports };
			const loadedNamespace = await this.slothlet.processors.loader.loadModule(
				file.path,
				this.slothlet.loadID ?? this.slothlet.instanceID,
				moduleID,
				cacheBust,
				modes_moduleLoadPaths(file)
			);
			// Index where each exported value sits in the namespace, so every wrapper built from this
			// file can record its module origin (#484).
			this.slothlet.handlers.ownership?.indexModuleExports(file.path, loadedNamespace);
			return { exports: this.slothlet.processors.loader.extractExports(loadedNamespace, file.path) };
		};
		// A single root file whose source plainly makes its default export a function is loaded before its siblings, so
		// they get the callable form from their first import. Only the order the files are evaluated in changes; they are
		// composed in their own order below.
		const modes_preloaded = new Map();
		if (modes_noteRootKind) {
			const candidates = filterList(files, (file) => !file.synthetic && defaultExportLooksCallable(file.path));
			if (candidates.length === 1) {
				try {
					const { exports: preloaded } = await modes_loadExports(candidates[0]);
					MapMethods.set(modes_preloaded, candidates[0], preloaded);
					if (typeof preloaded?.default === "function") setInstanceSelfKind(this.slothlet.instanceID, true);
				} catch {
					// The file is loaded again in its place below, which reports the failure.
				}
			}
		}
		for (let ofIndex = 0, ofList = files; ofIndex < ofList.length; ofIndex++) {
			const file = ofList[ofIndex];
			if (this.slothlet.config.debug?.modes && categoryName === "string") {
				this.slothlet.debug("modes", {
					key: "DEBUG_MODE_PROCESSING_FILE",
					categoryName,
					file: file.name,
					isRoot,
					populateDirectly,
					mode
				});
			}
			try {
				// Synthetic / in-memory leaf (#117): exports are supplied directly on the file
				// entry, so skip the disk load + extractExports. Everything downstream (flatten,
				// wrap, assign) operates on the same `{ default?, ...named }` shape a file produces.
				const exports = MapMethods.has(modes_preloaded, file)
					? MapMethods.get(modes_preloaded, file)
					: (await modes_loadExports(file)).exports;
				// The first root file with a function default makes the root a function; a second makes it a namespace.
				if (modes_noteRootKind && typeof exports?.default === "function") {
					modes_rootFunctions++;
					if (modes_rootFunctions === 1 && !MapMethods.has(modes_preloaded, file)) setInstanceSelfKind(this.slothlet.instanceID, true);
					else if (modes_rootFunctions === 2) setInstanceSelfKind(this.slothlet.instanceID, false);
				}
				const moduleName = this.slothlet.helpers.sanitize.sanitizePropertyName(file.name);
				const moduleKeys = filterList(Objects.keys(exports), (k) => k !== "default");
				const analysis = {
					hasDefault: Objects.hasOwn(exports, "default"),
					hasNamed: moduleKeys.length > 0,
					defaultExportType: Objects.hasOwn(exports, "default") ? typeof exports.default : null
				};
				listPush(loadedModules, { file, mod: exports, moduleName, moduleKeys, analysis });
			} catch (error) {
				if (error.name === "SlothletError") throw error;
				// loader.loadModule() wraps every import failure in a SlothletError, but reading the exports can
				// still throw (an inline module's `default` getter), and that error is reported as a load failure.
				throw new this.SlothletError("MODULE_LOAD_FAILED", { file: file.path, module: moduleID || file.moduleID }, { cause: error });
			}
		}
		// Rule 11 (F06 / C24): an `addapi` file is flattened into the level it sits in, with no `addapi`
		// level, which is the promotion F01 (C05) gives a file named after its folder. It therefore composes
		// as that file: in a folder it takes the folder's name, and at a mount's root the mount's last
		// segment (Rule 13 then hoists it), so its default is the node as a self-named file's is, with
		// sibling files and named exports layered on. A folder that already has its self-named file keeps
		// the `addapi` file's members merged in beside it.
		const modes_addapiSelfName =
			categoryName ??
			(isRoot && apiPathPrefix
				? this.slothlet.helpers.sanitize.sanitizePropertyName(ArrayMethods.pop(splitText(apiPathPrefix, ".")))
				: null);
		if (modes_addapiSelfName && !ArrayMethods.some(loadedModules, (entry) => entry.moduleName === modes_addapiSelfName)) {
			for (let ofIndex = 0, ofList = loadedModules; ofIndex < ofList.length; ofIndex++) {
				const entry = ofList[ofIndex];
				if (entry.moduleName !== "addapi") continue;
				const extension = entry.file.fullName
					? typeof entry.file.fullName === "string"
						? StringMethods.slice(entry.file.fullName, StringMethods.lastIndexOf(entry.file.fullName, "."))
						: copyList(entry.file.fullName, StringMethods.lastIndexOf(entry.file.fullName, "."))
					: "";
				entry.moduleName = modes_addapiSelfName;
				entry.file = { ...entry.file, name: modes_addapiSelfName, fullName: `${modes_addapiSelfName}${extension}` };
			}
		}
		// F05 (Rule 8): a folder whose only entry is a file with a default-export function is that function, whatever
		// the file or the function is called, so the file composes as the folder's self-named file (F04): `e/x.mjs`
		// with `export default function run` and `export function helper` is `api.e()` and `api.e.helper()`. Only a
		// folder level (the mount root has no folder of its own), a disk file, and nothing else in the folder.
		if (
			categoryName &&
			loadedModules.length === 1 &&
			(directory?.children?.directories?.length ?? 0) === 0 &&
			!loadedModules[0].file.synthetic &&
			loadedModules[0].moduleName !== categoryName &&
			typeof loadedModules[0].mod.default === "function"
		) {
			const entry = loadedModules[0];
			const extension = entry.file.fullName
				? typeof entry.file.fullName === "string"
					? StringMethods.slice(entry.file.fullName, StringMethods.lastIndexOf(entry.file.fullName, "."))
					: copyList(entry.file.fullName, StringMethods.lastIndexOf(entry.file.fullName, "."))
				: "";
			entry.moduleName = categoryName;
			entry.file = { ...entry.file, name: categoryName, fullName: `${categoryName}${extension}` };
		}
		// Calculate if there are multiple default exports in this directory
		const hasMultipleDefaults = filterList(loadedModules, (m) => m.analysis.hasDefault).length > 1;
		// Process each module
		for (let ofIndex = 0, ofList = loadedModules; ofIndex < ofList.length; ofIndex++) {
			const { file, mod, moduleName, moduleKeys, analysis } = ofList[ofIndex];
			if (this.slothlet.config.debug?.modes && categoryName === "logger") {
				this.slothlet.debug("modes", {
					key: "DEBUG_MODE_PROCESSING_MODULE",
					categoryName,
					moduleName,
					hasDefault: analysis.hasDefault,
					moduleKeys,
					targetApiType: typeof targetApi,
					targetApiCallable: typeof targetApi === "function"
				});
			}
			// Check for root contributor (only at root level)
			// Rule 11 (F06) - C24: AddApi Special File Pattern
			// Exception: addapi files with OBJECT defaults should use flatten-to-category logic
			// But addapi files with FUNCTION defaults should be root contributors (callable namespace)
			const isAddapiFile =
				moduleName === "addapi" ||
				file.name === "addapi" ||
				(file.fullName &&
					ArrayMethods.includes(["addapi.mjs", "addapi.cjs", "addapi.js", "addapi.ts"], StringMethods.toLowerCase(file.fullName)));
			const isAddapiObjectDefault = isAddapiFile && analysis.hasDefault && typeof mod.default !== "function";
			const isRootContributor = isRoot && analysis.hasDefault && typeof mod.default === "function" && !isAddapiObjectDefault;
			if (
				moduleName === "config" ||
				ArrayMethods.some(moduleKeys, (k) => StringMethods.includes(k, "Config") || StringMethods.includes(k, "config"))
			) {
				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_FILE_PROCESSING",
						module: moduleName,
						category: categoryName || "(none)",
						isRoot,
						hasDefault: analysis.hasDefault,
						moduleKeys
					});
				}
			}
			if (isRootContributor) {
				// Build the function with named exports attached
				// A callable Proxy default gets a layer, so the named exports are not written through its traps.
				const defaultFunc = this.slothlet.processors.flatten.composeFunctionDefault(
					this.slothlet.helpers.modesUtils.ensureNamedExportFunction(mod.default, moduleName)
				);
				const rootMembers = {};
				for (let ofIndex = 0, ofList = moduleKeys; ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (!this.slothlet.processors.flatten.shouldAttachNamedExport(key, mod[key], defaultFunc, mod.default)) {
						continue;
					}
					// A named export conflicting with the default's own member resolves by collision mode, as on
					// every other path that combines a default with its named exports (#421, #587).
					if (
						this.slothlet.processors.flatten.defaultHasMember(mod.default, key) &&
						!this.slothlet.processors.flatten.namedExportWinsOverDefault(key, modes_effectiveCollisionMode, moduleName)
					) {
						continue;
					}
					this.slothlet.processors.flatten.assignNamedExport(defaultFunc, key, mod[key]);
					rootMembers[key] = [key];
				}
				// The attached named exports' origins, for the callable's children (#484).
				this.slothlet.handlers.ownership?.recordComposedContent(file.path, defaultFunc, rootMembers, ["default"]);
				// Track root-level default function exports for post-processing
				listPush(rootContributors, { moduleName, file, defaultFunc });
				continue; // Skip normal processing for root contributors
			} else {
				// Regular module - apply flattening decisions
				const decision = await this.slothlet.processors.flatten.getFlatteningDecision({
					mod,
					moduleName,
					categoryName: categoryName || moduleName,
					analysis,
					hasMultipleDefaults,
					moduleKeys,
					t
				});
				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						message: await t("DEBUG_MODE_MODULE_DECISION", { mode, moduleName, reason: decision.reason })
					});
				}
				// Use preferred name from decision (Rule 9 - Function Name Preference)
				const propertyName = decision.preferredName || moduleName;

				// For root-level files, categoryName is null, but we may need it for flatten-to-category
				// Use moduleName as fallback for API path assignment
				const effectiveCategoryName = categoryName || moduleName;

				// Build module content based on decision (C08-C09b + AddApi + collision handling)
				let { moduleContent, origins: moduleOrigins } = this.slothlet.processors.flatten.processModuleForAPI({
					mod,
					decision,
					moduleName,
					propertyName,
					moduleKeys,
					analysis,
					file,
					collisionContext,
					apiPathPrefix: apiPathPrefix || "",
					// Same per-call override every assignToApiPath() call in this build receives — the
					// function-default-vs-named-export merge below was re-deriving its own mode straight
					// from config, ignoring an api.add({ collision: { force: true } }) override entirely
					// (#372/#373 review, suppressed finding).
					collisionModeOverride: modes_effectiveCollisionMode
				});
				// An addapi file that stays beside its folder's self-named file merges its members into that node.
				// A primitive default holds no members, so it contributes itself under `default`, as a primitive
				// self-named default does beside siblings (#585 review).
				if (
					analysis.hasDefault &&
					(decision.flattenType === "addapi-metadata-default" || decision.flattenType === "addapi-special-file") &&
					(moduleContent === null || (typeof moduleContent !== "object" && typeof moduleContent !== "function"))
				) {
					moduleContent = { default: moduleContent };
					moduleOrigins = { self: null, members: { default: ["default"] } };
				}
				// Where the composed content and each key it gathered came from (#484). A synthetic
				// in-memory file has no module origin and is never indexed, so this is a no-op for it.
				if (!file.synthetic) {
					this.slothlet.handlers.ownership?.recordComposedContent(file.path, moduleContent, moduleOrigins.members, moduleOrigins.self);
				}
				// Special case: folder/folder.mjs pattern (only for nested, not root). Depth — not the
				// presence of a prefix — is what scopes it: an api.add() build carries its mount prefix at
				// EVERY level, and suppressing the hoist for all of them composed the same directory to a
				// different surface at runtime than at boot (the self-named callable nested inside its own
				// namespace instead of becoming it). The build's own root level is already excluded by
				// !isRoot, exactly as in the initial build.
				if (!isRoot && moduleName === categoryName) {
					if (moduleKeys.length === 1 && moduleKeys[0] === moduleName && !analysis.hasDefault) {
						// Case 1: export const folder = {...} - wrap and use as category
						const exportedValue = mod[moduleName];
						if (typeof exportedValue === "object" && exportedValue !== null) {
							if (this.slothlet.config.debug?.modes && categoryName === "string") {
								this.slothlet.debug("modes", {
									key: "DEBUG_MODE_SINGLE_FILE_FOLDER_DETECTED",
									categoryName,
									populateDirectly,
									isRoot,
									mode,
									exportKeys: Objects.keys(exportedValue)
								});
							}
							// CRITICAL: Wrap the object so all its functions get context wrapping
							if (shouldWrap) {
								// An array node serves its members through its array, so when sibling files will attach, the
								// array gets a layer to hold them beside its elements, as a self-named array default does; the
								// module's own array is never written to (#585 review).
								const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
									mode: effectiveMode,
									apiPath: levelPath,
									initialImpl:
										Arrays.isArray(exportedValue) && files.length > 1
											? copyForComposition(exportedValue, { addsMembers: true })
											: exportedValue,
									filePath: file.path,
									moduleID: moduleID || file.moduleID,
									sourceFolder
								});
								// Assign wrapper to API. A sibling file processed before this one (files are taken in
								// name order, so `helper.mjs` precedes `s.mjs`) already attached to the folder's slot;
								// replacing the slot without carrying it dropped that sibling (#583). Carry its members
								// across as Case 2 below does for a callable; a wrapper from this same file is the
								// previous generation of this module (a reload), and replace-mode keeps its clobber
								// semantics.
								const modes_case1Existing = api[categoryName];
								const modes_case1ExistingW = resolveWrapper(modes_case1Existing);
								// The last || arm ("merge") is unreachable: the normalized collision config always holds an
								// initial and an api mode.
								const modes_case1CollisionMode =
									/* v8 ignore next */
									collisionModeOverride ||
									(collisionContext === "initial"
										? this.slothlet.config.api.collision.mode.initial
										: this.slothlet.config.api.collision.mode.api) ||
									"merge";
								const modes_case1Proxy = wrapper.___createProxy();
								WeakMapMethods.set(this.#folderModuleValues, modes_case1Proxy, exportedValue);
								if (
									modes_case1Existing &&
									modes_case1ExistingW?.____slothletInternal.filePath !== file.path &&
									modes_case1CollisionMode !== "replace"
								) {
									for (let ofIndex = 0, ofList = Objects.keys(modes_case1Existing); ofIndex < ofList.length; ofIndex++) {
										const existingKey = ofList[ofIndex];
										// Conflicts resolve as in Case 2 below: the earlier contribution (the existing side)
										// wins, except under merge-replace, where the incoming module's member wins.
										if (modes_case1CollisionMode === "merge-replace" && Objects.hasOwn(exportedValue, existingKey)) {
											continue;
										}
										// Carried as described, so an accessor stays live on this module's node (#585 review).
										if (modes_case1ExistingW && this.#accessorToCarry(modes_case1ExistingW, existingKey)) {
											unifiedWrapperOwn.UnifiedWrapper._copyMember(modes_case1ExistingW, wrapper, existingKey);
										} else {
											modes_case1Proxy[existingKey] = modes_case1Existing[existingKey];
										}
									}
								}
								frameworkWrite(api, () => {
									api[categoryName] = modes_case1Proxy;
								});
								targetApi = api[categoryName];
							} else {
								// shouldWrap is false only for a lazy level populated directly (a direct processFiles() call): the
								// level then holds the module's own object, as Case 2 below holds the module's own value.
								frameworkWrite(api, () => {
									api[categoryName] = exportedValue;
								});
								targetApi = api[categoryName];
								this.slothlet.debug("modes", {
									key: "DEBUG_MODE_SINGLE_FILE_FOLDER_WRAPPED",
									categoryName,
									implKeys: Objects.keys(exportedValue)
								});
							}
							// Register each property for ownership tracking
							for (let ofIndex = 0, ofList = Objects.keys(exportedValue); ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								if (this.slothlet.handlers.ownership) {
									this.slothlet.handlers.ownership.register({
										moduleID: moduleID || file.moduleID,
										apiPath: memberPath(key, file.path),
										source: "core",
										collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
										filePath: file.path
									});
								}
							}
							continue;
						}
					} else if (analysis.hasDefault) {
						// Case 2: folder/folder.mjs with default export
						// Make the category callable by replacing it with wrapped function
						// But DON'T continue - allow other files to attach properties later
						// Example: logger/logger.mjs (default function) + logger/utils.mjs (named exports)
						// Result: api.logger() callable + api.logger.utils.* from other files
						const namedKeys = moduleKeys.length > 0 ? moduleKeys : filterList(Objects.keys(mod), (key) => key !== "default");
						// Members are put on a callable layer over the module's function, never on the function
						// itself: the layer the module's named exports were composed onto, or a fresh one (#585 review).
						// A non-function default gets the same treatment when sibling files will attach to it: a plain
						// object is copied, and a class instance, built-in or array gets a layer, so the siblings are held
						// beside the value instead of written onto the module's own.
						const callableModule =
							typeof mod.default === "function"
								? isCompositionLayer(moduleContent)
									? moduleContent
									: this.slothlet.processors.flatten.composeFunctionDefault(mod.default)
								: files.length > 1
									? moduleContent === null || (typeof moduleContent !== "object" && typeof moduleContent !== "function")
										? // A primitive holds no members, so beside sibling files it is kept under `default`, as
											// it is beside named exports (primitiveDefaultNamespace).
											{ default: moduleContent }
										: copyForComposition(moduleContent, { addsMembers: true })
									: moduleContent;
						// Attach named exports to the module (function or object)
						if (namedKeys.length > 0) {
							for (let ofIndex = 0, ofList = namedKeys; ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								// Skip if already in moduleContent (from earlier CJS default object handling)
								if (key in callableModule) {
									continue;
								}
								if (!this.slothlet.processors.flatten.shouldAttachNamedExport(key, mod[key], callableModule, mod.default)) {
									continue;
								}
								// Unreachable in practice: any key that passes shouldAttachNamedExport=true was
								// already attached to mod.default by processModuleForAPI's hybrid loop above,
								// so it is always already in callableModule (caught by the earlier `continue`).
								// Guard kept for safety in case processModuleForAPI skips a key it shouldn't.
								/* v8 ignore next */
								holdMember(callableModule, key, mod[key]);
							}
						}
						// The slot may already carry earlier contributions — a colliding root file's exports,
						// or a sibling module processed before this self-named file. Replacing the slot
						// wholesale silently discarded them (eager only; the lazy materializer merges through
						// child adoption), so carry every member the callable does not itself define across
						// first. The callable's own named exports keep priority on its own path, matching the
						// default "merge" collision semantics. Two hard exclusions: a wrapper built from this
						// SAME self-named file is the previous generation of this very module (reload
						// recomposes over the live api), and carrying it forward would resurrect children the
						// reset just invalidated and keep exports the module no longer has; and replace-mode
						// collisions keep their clobber semantics.
						const modes_carryWinners = new Set();
						const existingCategory = api[categoryName];
						const existingCategoryW = resolveWrapper(existingCategory);
						const modes_samePreviousModule = existingCategoryW?.____slothletInternal?.filePath === file.path;
						// Prefer collisionModeOverride first, same priority as modes_effectiveCollisionMode
						// above — without it, api.add()'s forceOverwrite could replace the outer mount slot
						// while this callable-vs-callable collision still resolved via the instance's
						// configured default, retaining the old callable's exports a true replace should
						// have discarded (#372/#373 review). The || fallback mirrors the lazy collision
						// path's: normalizeCollision always supplies both initial and api values, so the
						// fallback guards a hand-built config only.
						const modes_eagerCollisionMode =
							/* v8 ignore next */
							collisionModeOverride ||
							(collisionContext === "initial"
								? this.slothlet.config.api.collision.mode.initial
								: this.slothlet.config.api.collision.mode.api) ||
							"merge";
						// Two competing callables are a conflict like any other member: under merge/warn the FIRST
						// loaded wins, so an existing callable KEEPS the slot — this module's default function loses
						// outright, its non-conflicting named exports merge on, and later sibling files attach to
						// the surviving callable. merge-replace falls through to the normal path below, where the
						// second-loaded callable takes the slot per its documented row.
						if (
							existingCategory &&
							!modes_samePreviousModule &&
							typeof existingCategory === "function" &&
							(modes_eagerCollisionMode === "merge" || modes_eagerCollisionMode === "warn")
						) {
							for (let ofIndex = 0, ofList = namedKeys; ofIndex < ofList.length; ofIndex++) {
								const namedKey = ofList[ofIndex];
								// Own-member test: `in` walks Function.prototype on this callable slot, so an export named
								// `call` / `bind` / `toString` would read as already present and never be added.
								if (!Objects.hasOwn(existingCategory, namedKey)) {
									existingCategory[namedKey] = mod[namedKey];
								}
							}
							// The losing function's own members (`fn.tag = …`, a getter, `fn.me = fn`) merge the same way: they
							// are not named exports, but they are members of the module's value. They are adopted as the
							// function's own node would serve them — an accessor stays live, an object or function becomes a
							// child node at this slot's path (#874) — as the lazy settle adopts them from the folder's impl
							// (mergeOffSlotCollisionFolder).
							if (typeof mod.default === "function" && existingCategoryW) {
								for (let ofIndex = 0, ofList = Objects.keys(mod.default); ofIndex < ofList.length; ofIndex++) {
									const fnKey = ofList[ofIndex];
									if (isFrameworkReservedKey(fnKey)) continue;
									if (!Objects.hasOwn(existingCategory, fnKey)) {
										existingCategoryW.___adoptForeignMember(fnKey, mod.default);
									}
								}
							}
							targetApi = existingCategory;
							continue;
						}
						if (
							existingCategory &&
							!modes_samePreviousModule &&
							modes_eagerCollisionMode !== "replace" &&
							(typeof existingCategory === "object" || typeof existingCategory === "function")
						) {
							// Documented table: merge → the FIRST loaded (the existing slot) wins conflicts, so its
							// member replaces the callable's same-named export; merge-replace → the second (this
							// module) wins, so only non-conflicting members carry across.
							for (let ofIndex = 0, ofList = Objects.keys(existingCategory); ofIndex < ofList.length; ofIndex++) {
								const existingKey = ofList[ofIndex];
								// Own-member tests: `callableModule` is a function, so `in` would walk Function.prototype and
								// treat an export named `call` / `bind` / `toString` as already defined — merge-replace would
								// skip carrying it, and merge would mis-record it as a conflict the first source won.
								const existingKeyOnCallable = Objects.hasOwn(callableModule, existingKey);
								if (modes_eagerCollisionMode === "merge-replace" && existingKeyOnCallable) {
									continue;
								}
								if (existingKeyOnCallable) {
									// A conflict the first-loaded source won: the separate named-export pass below must
									// not re-land the module's own export over it.
									SetMethods.add(modes_carryWinners, existingKey);
								}
								const existingAccessor = this.#accessorToCarry(existingCategory, existingKey);
								if (existingAccessor)
									unifiedWrapperOwn.UnifiedWrapper._placeMember(callableModule, existingKey, existingAccessor, existingCategory);
								else holdMember(callableModule, existingKey, existingCategory[existingKey]);
							}
						}
						moduleContent = callableModule;
						if (shouldWrap) {
							const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
								mode: effectiveMode,
								apiPath: levelPath,
								initialImpl: this.slothlet.helpers.modesUtils.cloneWrapperImpl(callableModule, mode),
								// A folder's only file whose module value is null or undefined is the folder's value (#792).
								nullishDefault: callableModule === null || callableModule === undefined ? { value: callableModule } : null,
								filePath: file.path,
								moduleID: moduleID || file.moduleID,
								sourceFolder
							});
							// Replace the empty object with the wrapped callable function
							// The node is kept from ___createProxy(), not read back from the slot: a parent node answers a
							// child holding a primitive with the value, which is no node and no WeakMap key (#795).
							const modes_case2Proxy = wrapper.___createProxy();
							frameworkWrite(api, () => {
								api[categoryName] = modes_case2Proxy;
							});
							WeakMapMethods.set(this.#folderModuleValues, modes_case2Proxy, callableModule);
							// Update targetApi reference to point to the new function so other files can attach properties
							targetApi = modes_case2Proxy;
						} else {
							// shouldWrap is false only for a lazy level populated directly, which the eager and lazy builds
							// never ask for (their populateDirectly calls are eager); a direct processFiles() call can. The
							// level then holds the module's own value.
							frameworkWrite(api, () => {
								api[categoryName] = moduleContent;
							});
							targetApi = api[categoryName];
						}
						// Only process named exports separately if the default was a function
						// (For object defaults, named exports are already in callableModule)
						const needsSeparateNamedExports = typeof mod.default === "function";
						if (needsSeparateNamedExports && namedKeys.length > 0) {
							for (let ofIndex = 0, ofList = namedKeys; ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								// Documented merge: a conflict already resolved in the first-loaded source's favor
								// stays resolved — the module's own export lost and must not re-land here.
								if (SetMethods.has(modes_carryWinners, key)) {
									continue;
								}
								const modes_namedApiPath = memberPath(key, file.path);
								// A named export sharing a name with the default function's own member (a static, or a member
								// the module put on it) resolves by collision mode, as on every other path (#421): under merge
								// or skip the function keeps its member (#585 review). The `name`, `length` and `prototype`
								// the language gives every function are not such members (see defaultHasMember).
								if (
									this.slothlet.processors.flatten.defaultHasMember(mod.default, key) &&
									!this.slothlet.processors.flatten.namedExportWinsOverDefault(key, modes_eagerCollisionMode, modes_namedApiPath)
								) {
									continue;
								}
								const modes_namedModuleID = moduleID || file.moduleID;
								const modes_namedAssigned = await this.#assignWithRoutineRevert(
									modes_namedApiPath,
									modes_namedModuleID,
									(registerWrapper) => {
										if (shouldWrap) {
											const namedWrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
												mode: effectiveMode,
												apiPath: modes_namedApiPath,
												initialImpl: mod[key],
												filePath: file.path,
												moduleID: modes_namedModuleID,
												sourceFolder
											});
											registerWrapper(namedWrapper);
											return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, namedWrapper.___createProxy(), {
												useCollisionDetection: true,
												config: this.slothlet.config,
												collisionContext,
												collisionModeOverride: modes_effectiveCollisionMode
											});
										}
										// Unwrapped (a lazy level populated directly, see the outer else): the export itself.
										return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, mod[key], {
											useCollisionDetection: true,
											config: this.slothlet.config,
											collisionContext,
											collisionModeOverride: modes_effectiveCollisionMode
										});
									}
								);
								// ownership handler is always registered. Gated on
								// modes_namedAssigned so a skip/warn-rejected assignment isn't recorded as owned
								// (#366 review — see #373).
								if (modes_namedAssigned && this.slothlet.handlers.ownership) {
									this.slothlet.handlers.ownership.register({
										moduleID: moduleID || file.moduleID,
										apiPath: memberPath(key, file.path),
										source: "core",
										collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
										filePath: file.path
									});
								}
							}
						}
						// The callable slot itself was assigned unconditionally above, not through
						// assignToApiPath's collision detection, so there is no rejection case to gate
						// this specific registration on.
						if (this.slothlet.handlers.ownership) {
							this.slothlet.handlers.ownership.register({
								moduleID: moduleID || file.moduleID,
								apiPath: levelPath,
								source: "core",
								collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
								filePath: file.path
							});
						}
						// Continue for this module; other files in the folder still process in later iterations
						continue;
					} else if (moduleKeys.length > 0) {
						// Case 3: Multiple named exports - flatten to category level (Rule 6 - F01)
						// Example: util/util.mjs with exports { size, secondFunc } → api.util.size(), api.util.secondFunc()
						// OR: multi_func.mjs with exports { uniqueOne, uniqueTwo, multi_func: {...} } → flatten multi_func object + expose others
						// Check if this specific file has a matching object export
						const hasMatchingObject = ArrayMethods.some(
							moduleKeys,
							(key) => key === moduleName && typeof mod[key] === "object" && mod[key] !== null && !Arrays.isArray(mod[key])
						);
						if (hasMatchingObject) {
							// This file has export const folder = {...}
							// Flatten the object's properties AND add other exports to category
							const matchingObj = mod[moduleName];
							// Add matching object's properties to category
							for (let ofIndex = 0, ofList = Objects.entries(matchingObj); ofIndex < ofList.length; ofIndex++) {
								const ofEntry = ofList[ofIndex],
									propKey = ofEntry[0],
									propValue = ofEntry[1];
								const modes_hybridApiPath = memberPath(propKey, file.path);
								const modes_hybridModuleID = moduleID || file.moduleID;
								const modes_hybridAssigned = await this.#assignWithRoutineRevert(
									modes_hybridApiPath,
									modes_hybridModuleID,
									(registerWrapper) => {
										if (shouldWrap) {
											const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
												mode: effectiveMode,
												apiPath: modes_hybridApiPath,
												initialImpl: this.slothlet.helpers.modesUtils.cloneWrapperImpl(propValue, mode),
												filePath: file.path,
												moduleID: modes_hybridModuleID,
												sourceFolder
											});
											registerWrapper(wrapper);
											return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, propKey, wrapper.___createProxy(), {
												useCollisionDetection: true,
												config: this.slothlet.config,
												collisionContext,
												collisionModeOverride: modes_effectiveCollisionMode
											});
										}
										return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, propKey, propValue, {
											useCollisionDetection: true,
											config: this.slothlet.config,
											collisionContext,
											collisionModeOverride: modes_effectiveCollisionMode
										});
									}
								);
								// ownership handler is always registered. Gated
								// on modes_hybridAssigned so a skip/warn-rejected assignment isn't recorded as
								// owned (#366 review — see #373).
								if (modes_hybridAssigned && this.slothlet.handlers.ownership) {
									this.slothlet.handlers.ownership.register({
										moduleID: modes_hybridModuleID,
										apiPath: modes_hybridApiPath,
										source: "core",
										collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
										filePath: file.path
									});
								}
							}
							// Add other named exports from this file to category
							for (let ofIndex = 0, ofList = moduleKeys; ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								if (key !== moduleName) {
									const modes_hybridOtherApiPath = memberPath(key, file.path);
									const modes_hybridOtherModuleID = moduleID || file.moduleID;
									const modes_hybridOtherAssigned = await this.#assignWithRoutineRevert(
										modes_hybridOtherApiPath,
										modes_hybridOtherModuleID,
										(registerWrapper) => {
											if (shouldWrap) {
												const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
													mode: effectiveMode,
													apiPath: modes_hybridOtherApiPath,
													initialImpl: this.slothlet.helpers.modesUtils.cloneWrapperImpl(mod[key], mode),
													filePath: file.path,
													moduleID: modes_hybridOtherModuleID,
													sourceFolder
												});
												registerWrapper(wrapper);
												return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, wrapper.___createProxy(), {
													useCollisionDetection: true,
													config: this.slothlet.config,
													collisionContext,
													collisionModeOverride: modes_effectiveCollisionMode
												});
											}
											return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, mod[key], {
												useCollisionDetection: true,
												config: this.slothlet.config,
												collisionContext,
												collisionModeOverride: modes_effectiveCollisionMode
											});
										}
									);
									// ownership handler is always registered. Gated
									// on modes_hybridOtherAssigned so a skip/warn-rejected assignment isn't recorded
									// as owned (#366 review — see #373).
									if (modes_hybridOtherAssigned && this.slothlet.handlers.ownership) {
										this.slothlet.handlers.ownership.register({
											moduleID: modes_hybridOtherModuleID,
											apiPath: modes_hybridOtherApiPath,
											source: "core",
											collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
											filePath: file.path
										});
									}
								}
							}
						} else {
							// Regular multi-export file (no matching object)
							if (this.slothlet.config.debug?.modes) {
								this.slothlet.debug("modes", {
									key: "DEBUG_MODE_FLATTEN_MULTI_EXPORT_FILE",
									moduleName,
									categoryName,
									exportCount: moduleKeys.length
								});
								this.slothlet.debug("modes", {
									key: "DEBUG_MODE_FLATTEN_MULTI_EXPORT_TARGET_STATUS",
									isWrapper: !!resolveWrapper(targetApi),
									keysBefore: Objects.keys(targetApi)
								});
							}
							for (let ofIndex = 0, ofList = moduleKeys; ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								if (this.slothlet.config.debug?.modes) {
									this.slothlet.debug("modes", {
										key: "DEBUG_MODE_FLATTEN_MULTI_EXPORT_ASSIGNING",
										propKey: key
									});
								}
								const modes_multiApiPath = memberPath(key, file.path);
								const modes_multiModuleID = moduleID || file.moduleID;
								const modes_multiAssigned = await this.#assignWithRoutineRevert(
									modes_multiApiPath,
									modes_multiModuleID,
									async (registerWrapper) => {
										if (shouldWrap) {
											const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
												mode: effectiveMode,
												apiPath: modes_multiApiPath,
												initialImpl: this.slothlet.helpers.modesUtils.cloneWrapperImpl(mod[key], mode),
												filePath: file.path,
												moduleID: modes_multiModuleID,
												sourceFolder
											});
											registerWrapper(wrapper);
											// #369: must await before the truthy check below — a Promise is always
											// truthy regardless of what it resolves to, so an un-awaited call here
											// always took the ASSIGNED debug branch even on a skip/warn rejection.
											const assigned = await this.slothlet.builders.apiAssignment.assignToApiPath(
												targetApi,
												key,
												wrapper.___createProxy(),
												{
													useCollisionDetection: true,
													config: this.slothlet.config,
													collisionContext,
													collisionModeOverride: modes_effectiveCollisionMode
												}
											);
											if (assigned) {
												this.slothlet.debug("modes", {
													key: "DEBUG_MODE_FLATTEN_MULTI_EXPORT_ASSIGNED",
													propKey: key,
													keysAfter: Objects.keys(targetApi)
												});
											} else {
												this.slothlet.debug("modes", {
													key: "DEBUG_MODE_FLATTEN_MULTI_EXPORT_BLOCKED",
													propKey: key
												});
											}
											return assigned;
										}
										return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, mod[key], {
											useCollisionDetection: true,
											config: this.slothlet.config,
											collisionContext,
											collisionModeOverride: modes_effectiveCollisionMode
										});
									}
								);
								// ownership handler is always registered. Gated
								// on modes_multiAssigned so a skip/warn-rejected assignment isn't recorded as
								// owned (#366 review — see #373).
								if (modes_multiAssigned && this.slothlet.handlers.ownership) {
									this.slothlet.handlers.ownership.register({
										moduleID: modes_multiModuleID,
										apiPath: modes_multiApiPath,
										source: "core",
										collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
										filePath: file.path
									});
								}
							}
						}
						continue;
					}
				}
				// Regular files with only named exports (no default) - expose each export directly
				// Example: get-http-status.mjs with export { getHTTPStatus } → api.util.getHTTPStatus()
				// BUT: Only applies when the export name matches the file name (auto-flattening)
				// This prevents helper.mjs with 'export const utilities' from being flattened incorrectly
				// ALSO: Skip objects that match the module name - those need property-level wrapping (matching-object branch)
				if (!analysis.hasDefault && moduleKeys.length === 1 && !isRoot) {
					const key = moduleKeys[0];
					const keyValue = mod[key];
					const isMatchingObject = key === moduleName && typeof keyValue === "object" && keyValue !== null && !Arrays.isArray(keyValue);
					// Skip matching objects - they need to go through the matching-object branch below
					if (!isMatchingObject) {
						// Only auto-flatten if the export name matches the module name (case-insensitive, ignore separators)
						const normalizedKey = regExpReplace(/[-_]/g, StringMethods.toLowerCase(key), "");
						const normalizedModuleName = regExpReplace(/[-_]/g, StringMethods.toLowerCase(moduleName), "");
						if (normalizedKey === normalizedModuleName) {
							// Prefer the actual export name over sanitized filename (preserves capitalization like parseJSON, getHTTPStatus)
							const preferredName = key;
							const modes_preferredApiPath = memberPath(preferredName, file.path);
							const modes_preferredModuleID = moduleID || file.moduleID;
							const modes_preferredAssigned = await this.#assignWithRoutineRevert(
								modes_preferredApiPath,
								modes_preferredModuleID,
								(registerWrapper) => {
									if (shouldWrap) {
										const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
											mode: effectiveMode,
											apiPath: modes_preferredApiPath,
											initialImpl: this.slothlet.helpers.modesUtils.cloneWrapperImpl(mod[key], mode),
											filePath: file.path,
											moduleID: modes_preferredModuleID,
											sourceFolder
										});
										registerWrapper(wrapper);
										return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, preferredName, wrapper.___createProxy(), {
											useCollisionDetection: true,
											config: this.slothlet.config,
											collisionContext,
											collisionModeOverride: modes_effectiveCollisionMode
										});
									}
									return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, preferredName, mod[key], {
										useCollisionDetection: true,
										config: this.slothlet.config,
										collisionContext,
										collisionModeOverride: modes_effectiveCollisionMode
									});
								}
							);
							// ownership handler is always registered. Gated on
							// modes_preferredAssigned so a skip/warn-rejected assignment isn't recorded as
							// owned (#366 review — see #373).
							if (modes_preferredAssigned && this.slothlet.handlers.ownership) {
								this.slothlet.handlers.ownership.register({
									moduleID: modes_preferredModuleID,
									apiPath: modes_preferredApiPath,
									source: "core",
									collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
									filePath: file.path
								});
							}
							continue;
						}
					}
				}

				// Handle flatten-to-root decision (Rule 5 - C03)
				// A no-default file inside a multi-default folder: merge its named exports
				// directly into the parent folder namespace, dissolving the intermediate
				// per-file namespace hop (e.g. api.notifications.helpers.formatPhone
				// becomes api.notifications.formatPhone).
				// Skipped at root because C03's contract is "dissolve into the parent FOLDER
				// namespace" — root has no parent folder and dissolving file namespaces at
				// root would collapse every no-default root file's exports into the API surface.
				if (decision.flattenToRoot && moduleContent && !isRoot) {
					// Tracks which keys' assignToApiPath call actually succeeded, so the registration
					// loop below can skip a skip/warn-rejected key instead of recording it as owned
					// (#366 review — see #373).
					const modes_hoistedAssigned = new Set();
					for (let ofIndex = 0, ofList = Objects.keys(moduleContent); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						const value = moduleContent[key];
						// The member is assigned on this directory's own level, under its own name.
						const modes_hoistedApiPath = memberPath(key, file.path);
						const modes_hoistedModuleID = moduleID || file.moduleID;
						const modes_hoistedOneAssigned = await this.#assignWithRoutineRevert(
							modes_hoistedApiPath,
							modes_hoistedModuleID,
							(registerWrapper) => {
								if (shouldWrap && typeof value === "function") {
									const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
										mode: effectiveMode,
										apiPath: modes_hoistedApiPath,
										initialImpl: value,
										filePath: file.path,
										moduleID: modes_hoistedModuleID,
										sourceFolder
									});
									registerWrapper(wrapper);
									return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, wrapper.___createProxy(), {
										useCollisionDetection: true,
										config: this.slothlet.config,
										collisionContext,
										collisionModeOverride: modes_effectiveCollisionMode
									});
								}
								// An object or instance a file with no default exports is a node of the folder, as the same value
								// behind a default export of its own is (a value that stays a value, as a `Map` or a string, does not).
								if (shouldWrap && !unifiedWrapperOwn.UnifiedWrapper._staysValue(value)) {
									const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
										mode: effectiveMode,
										apiPath: modes_hoistedApiPath,
										initialImpl: Arrays.isArray(value) ? value : this.slothlet.helpers.modesUtils.cloneWrapperImpl(value, mode),
										filePath: file.path,
										moduleID: modes_hoistedModuleID,
										sourceFolder
									});
									registerWrapper(wrapper);
									return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, wrapper.___createProxy(), {
										useCollisionDetection: true,
										config: this.slothlet.config,
										collisionContext,
										collisionModeOverride: modes_effectiveCollisionMode
									});
								}
								return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, value, {
									useCollisionDetection: true,
									config: this.slothlet.config,
									collisionContext,
									collisionModeOverride: modes_effectiveCollisionMode
								});
							}
						);
						if (modes_hoistedOneAssigned) SetMethods.add(modes_hoistedAssigned, key);
					}

					// Register ownership for each hoisted property
					if (this.slothlet.handlers.ownership) {
						for (let ofIndex = 0, ofList = Objects.keys(moduleContent); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							if (!SetMethods.has(modes_hoistedAssigned, key)) continue;
							const apiPath = memberPath(key, file.path);
							this.slothlet.handlers.ownership.register({
								moduleID: moduleID || file.moduleID,
								apiPath,
								source: "core",
								collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
								filePath: file.path
							});
						}
					}
					// Skip normal assignment since exports are merged directly into targetApi
					continue;
				}

				// Handle flatten-to-category decision (C09, C24)
				// Flatten named exports directly to parent category instead of creating nested namespace
				if (decision.flattenToCategory && moduleContent && effectiveCategoryName) {
					// Rule 11 (F06) - C24: AddApi Special File Pattern
					const isAddapiFile = decision.flattenType === "addapi-metadata-default" || decision.flattenType === "addapi-special-file";

					if (isAddapiFile && typeof moduleContent === "object" && !Arrays.isArray(moduleContent) && typeof moduleContent !== "function") {
						// ADDAPI OBJECT DEFAULT: Merge exports directly into targetApi without creating addapi namespace
						// When api.add('plugins', './dir'), addapi exports become api.plugins.{exports}, NOT api.plugins.addapi.{exports}
						// Tracks which keys' assignToApiPath call actually succeeded, so the registration
						// loop below can skip a skip/warn-rejected key instead of recording it as owned
						// (#366 review — see #373).
						const modes_addapiAssigned = new Set();
						// The default's members become the folder's own members, so a `then` member is refused
						// here as it is everywhere else (#571 review).
						this.#refuseThenableValue(moduleContent, apiPathPrefix || effectiveCategoryName);
						const modes_addapiMembers = this.#addapiMembers(moduleContent);
						for (let ofIndex = 0, ofList = Objects.keys(modes_addapiMembers); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							const member = modes_addapiMembers[key];
							// An accessor (a plain object's getter or setter, or a class instance's field or accessor, read
							// and written through the instance) keeps both halves on the folder, as the object itself would
							// answer it (#590). Defined only where the folder has no member of that name yet; a name
							// already taken goes through the collision rules below.
							if (member.accessor && !Objects.hasOwn(targetApi, key)) {
								Objects.defineProperty(targetApi, key, {
									__proto__: null,
									get: member.accessor.get,
									set: member.accessor.set,
									enumerable: true,
									configurable: true
								});
								SetMethods.add(modes_addapiAssigned, key);
								continue;
							}
							const value = member.accessor ? moduleContent[key] : member.value;
							const modes_addapiApiPath = memberPath(key, file.path);
							const modes_addapiModuleID = moduleID || file.moduleID;
							const modes_addapiOneAssigned = await this.#assignWithRoutineRevert(
								modes_addapiApiPath,
								modes_addapiModuleID,
								(registerWrapper) => {
									if (shouldWrap && typeof value === "function") {
										const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
											mode: effectiveMode,
											apiPath: modes_addapiApiPath,
											initialImpl: value,
											filePath: file.path,
											moduleID: modes_addapiModuleID,
											sourceFolder
										});
										registerWrapper(wrapper);
										return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, wrapper.___createProxy(), {
											useCollisionDetection: true,
											config: this.slothlet.config,
											collisionContext,
											collisionModeOverride: modes_effectiveCollisionMode
										});
									}
									// An object or instance among the members is a node, as in the loop above.
									if (shouldWrap && !unifiedWrapperOwn.UnifiedWrapper._staysValue(value)) {
										const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
											mode: effectiveMode,
											apiPath: modes_addapiApiPath,
											initialImpl: Arrays.isArray(value) ? value : this.slothlet.helpers.modesUtils.cloneWrapperImpl(value, mode),
											filePath: file.path,
											moduleID: modes_addapiModuleID,
											sourceFolder
										});
										registerWrapper(wrapper);
										return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, wrapper.___createProxy(), {
											useCollisionDetection: true,
											config: this.slothlet.config,
											collisionContext,
											collisionModeOverride: modes_effectiveCollisionMode
										});
									}
									return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, key, value, {
										useCollisionDetection: true,
										config: this.slothlet.config,
										collisionContext,
										collisionModeOverride: modes_effectiveCollisionMode
									});
								}
							);
							if (modes_addapiOneAssigned) SetMethods.add(modes_addapiAssigned, key);
						}

						// Register ownership for each merged property
						if (this.slothlet.handlers.ownership) {
							for (let ofIndex = 0, ofList = Objects.keys(modes_addapiMembers); ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								if (!SetMethods.has(modes_addapiAssigned, key)) continue;
								const apiPath = memberPath(key, file.path);
								this.slothlet.handlers.ownership.register({
									moduleID: moduleID || file.moduleID,
									apiPath,
									source: "core",
									collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
									config: this.slothlet.config
								});
							}
						}
					} else {
						// NORMAL FLATTEN-TO-CATEGORY: Assign moduleContent (function or object) to category name
						//
						// The content is placed on this level under `effectiveCategoryName`. In a transparent folder that
						// is the mount's last segment, which Rule 13 hoists onto the mount itself (#243).
						const modes_categoryApiPath = memberPath(effectiveCategoryName, file.path);
						const modes_categoryModuleID = moduleID || file.moduleID;
						const modes_categoryAssigned = await this.#assignWithRoutineRevert(
							modes_categoryApiPath,
							modes_categoryModuleID,
							(registerWrapper) => {
								if (shouldWrap) {
									const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
										mode: effectiveMode,
										apiPath: modes_categoryApiPath,
										initialImpl: moduleContent,
										holdsMounts: isInlineMount(file),
										filePath: file.path,
										moduleID: modes_categoryModuleID,
										sourceFolder,
										isCallable: typeof moduleContent === "function"
									});
									registerWrapper(wrapper);
									return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, effectiveCategoryName, wrapper.___createProxy(), {
										useCollisionDetection: true,
										config: this.slothlet.config,
										collisionContext,
										collisionModeOverride: modes_effectiveCollisionMode
									});
								}
								// Unwrapped (a lazy level populated directly, which only a direct processFiles() call asks
								// for): the content itself.
								return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, effectiveCategoryName, moduleContent, {
									useCollisionDetection: true,
									config: this.slothlet.config,
									collisionContext,
									collisionModeOverride: modes_effectiveCollisionMode
								});
							}
						);

						// Register ownership. Gated on modes_categoryAssigned so a skip/warn-rejected
						// assignment isn't recorded as owned (#366 review — see #373).
						if (modes_categoryAssigned && this.slothlet.handlers.ownership) {
							const apiPath = modes_categoryApiPath;
							this.slothlet.handlers.ownership.register({
								moduleID: moduleID || file.moduleID,
								apiPath,
								source: "core",
								collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
								config: this.slothlet.config
							});
						}
					}
					// Skip normal assignment since we've handled it
					continue;
				}

				// Wrap in UnifiedWrapper
				const modes_propertyApiPath = memberPath(propertyName, file.path);
				const modes_propertyModuleID = moduleID || file.moduleID;
				const modes_propertyAssigned = await this.#assignWithRoutineRevert(
					modes_propertyApiPath,
					modes_propertyModuleID,
					(registerWrapper) => {
						if (shouldWrap) {
							const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
								mode: effectiveMode,
								apiPath: modes_propertyApiPath,
								initialImpl: moduleContent, // Use moduleContent directly, don't clone (preserves added properties)
								holdsMounts: isInlineMount(file),
								// A file whose module value is null or undefined reads as that value (#792).
								nullishDefault: moduleContent === null || moduleContent === undefined ? { value: moduleContent } : null,
								filePath: file.path,
								moduleID: modes_propertyModuleID,
								sourceFolder
							});
							registerWrapper(wrapper);
							this.slothlet.debug("modes", {
								key: "DEBUG_MODE_FILE_WRAPPER_ASSIGNMENT",
								propertyName,
								apiPath: modes_propertyApiPath,
								overwriting: propertyName in targetApi ? (resolveWrapper(targetApi[propertyName]) ? "wrapper" : "value") : "nothing"
							});
							return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, propertyName, wrapper.___createProxy(), {
								useCollisionDetection: true,
								config: this.slothlet.config,
								collisionContext,
								collisionModeOverride: modes_effectiveCollisionMode
							});
						}
						return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, propertyName, moduleContent, {
							useCollisionDetection: true,
							config: this.slothlet.config,
							collisionContext,
							collisionModeOverride: modes_effectiveCollisionMode
						});
					}
				);
				if (this.slothlet.config.debug?.modes && categoryName === "logger") {
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_AFTER_ASSIGNMENT_STATUS",
						targetApiType: typeof targetApi,
						propertyName,
						hasProperty: propertyName in targetApi,
						implType: typeof resolveWrapper(targetApi)?.____slothletInternal.impl,
						implHasProperty: !!resolveWrapper(targetApi)?.____slothletInternal.impl?.utils
					});
				}
				// ownership handler is always registered. Gated on
				// modes_propertyAssigned so a skip/warn-rejected assignment isn't recorded as owned
				// (#366 review — see #373).
				if (modes_propertyAssigned && this.slothlet.handlers.ownership) {
					// Mirror the wrapper's apiPath (line ~935): fold in apiPathPrefix so a
					// deep `api.add("a.b.c", folder)` registers ownership at the full mount
					// path ("a.b.c.<leaf>"), not the folder-relative leaf name. Without this,
					// the leaf is registered at a bare top-level path (e.g. "hello"), which
					// pollutes ownership and — via pathsToDelete in the moduleID-removal
					// branch — mis-anchors cleanup to the wrong subtree.
					this.slothlet.handlers.ownership.register({
						moduleID: modes_propertyModuleID,
						apiPath: modes_propertyApiPath,
						source: "core",
						collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
						config: this.slothlet.config
					});
				}
			}
		}
		// The base load's root files are loaded: a single root file whose default export is a function makes the api root
		// a function, so the files loaded from here on get the callable form of `self` from their first import (#803). The
		// api, once built, sets the form it takes in the end.
		if (modes_noteRootKind) setInstanceSelfKind(this.slothlet.instanceID, rootContributors.length === 1);
		// Handle subdirectories based on mode
		if (this.slothlet.config.debug?.modes) {
			this.slothlet.debug("modes", {
				key: "DEBUG_MODE_SUBDIRECTORY_CHECK",
				isRoot,
				categoryName,
				hasDirectory: !!directory,
				hasChildren: !!directory?.children,
				directoryCount: directory?.children?.directories?.length || 0
			});
		}
		this.slothlet.debug("modes", {
			key: "DEBUG_MODE_DIRECTORY_CHECK",
			hasChildren: !!directory?.children,
			hasDirectories: !!directory?.children?.directories,
			length: directory?.children?.directories?.length || 0
		});
		if (directory?.children?.directories) {
			this.slothlet.debug("modes", {
				key: "DEBUG_MODE_DIRECTORY_CHECK_PASSED",
				recursive
			});
			if (this.slothlet.config.debug?.modes) {
				this.slothlet.debug("modes", {
					key: "DEBUG_MODE_SUBDIRECTORIES_FOUND",
					subdirectoryCount: directory.children.directories.length,
					recursive
				});
			}
			if (recursive) {
				// Eager mode: recurse into subdirectories
				this.slothlet.debug("modes", {
					key: "DEBUG_MODE_SUBDIRECTORY_LOOP_START",
					count: directory.children.directories.length
				});
				for (let ofIndex = 0, ofList = directory.children.directories; ofIndex < ofList.length; ofIndex++) {
					const scannedDir = ofList[ofIndex];
					const subDir = this.#collapseSameNamedFolder(scannedDir);
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_PROCESSING_SUBDIRECTORY",
						name: subDir.name,
						fileCount: subDir.children.files.length,
						subdirCount: subDir.children.directories.length
					});
					const subDirName = this.slothlet.helpers.sanitize.sanitizePropertyName(subDir.name);
					// Check if this is a single-file folder that might need special handling
					if (subDir.children.files.length === 1 && subDir.children.directories.length === 0) {
						const file = subDir.children.files[0];
						const moduleName = this.slothlet.helpers.sanitize.sanitizePropertyName(file.name);
						const isGeneric = SetMethods.has(GENERIC_FOLDER_FILE_NAMES, StringMethods.toLowerCase(moduleName));
						const filenameMatchesFolder = moduleName === subDirName;
						// Only apply folder-level flattening for specific cases:
						// 1. Generic filenames (singlefile, index, main, default)
						// 2. Filename matches folder name
						// 3. Has default export (checked below)
						if (isGeneric || filenameMatchesFolder) {
							this.slothlet.debug("modes", {
								key: "DEBUG_MODE_FOLDER_LEVEL_FLATTEN_CHECK",
								subDir: subDirName,
								file: moduleName,
								isGeneric,
								filenameMatches: filenameMatchesFolder
							});
							const folderPath = levelPath ? `${levelPath}.${subDirName}` : subDirName;
							const mod = await this.slothlet.processors.loader.loadModule(
								file.path,
								this.slothlet.loadID ?? this.slothlet.instanceID,
								moduleID,
								cacheBust,
								filenameMatchesFolder ? [folderPath] : [`${folderPath}.${moduleName}`, folderPath]
							);
							this.slothlet.handlers.ownership?.indexModuleExports(file.path, mod);
							const exports = this.slothlet.processors.loader.extractExports(mod, file.path);
							const moduleKeys = filterList(Objects.keys(exports), (k) => k !== "default");
							const analysis = {
								hasDefault: Objects.hasOwn(exports, "default"),
								hasNamed: moduleKeys.length > 0,
								defaultExportType: Objects.hasOwn(exports, "default") ? typeof exports.default : null
							};
							const modContent = Objects.hasOwn(exports, "default") ? exports.default : exports;
							const categoryDecision = await this.slothlet.processors.flatten.buildCategoryDecisions({
								categoryName: subDirName,
								mod: modContent,
								moduleName,
								fileBaseName: file.name,
								analysis,
								moduleKeys,
								currentDepth: currentDepth + 1,
								moduleFiles: subDir.children.files,
								t
							});
							// Flattening is about module internal structure (math/math.mjs → math),
							// not about the target path prefix. Must flatten regardless of apiPathPrefix
							// so api.add() produces the same flattened structure as standalone loading.
							if (categoryDecision.shouldFlatten) {
								this.slothlet.debug("modes", {
									key: "DEBUG_MODE_FOLDER_LEVEL_FLATTEN_SKIP_RECURSION",
									subDir: subDirName
								});
								// For filename-folder match with named export, extract the matching export
								// Example: date/date.mjs with 'export const date = {...}' → nested.date = {...}
								let implToWrap;

								// Rule 11 (F06) - C24: AddApi Special File Pattern with an object default + named exports.
								if (categoryDecision.flattenType === "addapi-metadata-default") {
									// The default object is the namespace base and the named exports go onto it, as in
									// processModuleForAPI's Rule 11 path and the lazy materializer: the docs flatten every
									// export of an addapi file (Rule 11) and make a default object the namespace (Rule 8).
									// Starting from `{}` dropped the default object's members in eager mode only (#583).
									// Copied, so the module's own default object is not mutated; a named export conflicting
									// with the default's own member resolves by collision mode (#421, #587).
									const addapiCollisionConfig = this.slothlet.config.api.collision.mode;
									const addapiCollisionMode =
										collisionModeOverride || (collisionContext === "initial" ? addapiCollisionConfig.initial : addapiCollisionConfig.api);
									// A primitive default holds no members: it is kept under `default` beside the named exports.
									const addapiPrimitive = this.slothlet.processors.flatten.primitiveDefaultNamespace(exports.default, exports, moduleKeys);
									implToWrap = addapiPrimitive ?? this.slothlet.processors.flatten.cloneDefault(exports.default);
									for (let ofIndex = 0, ofList = addapiPrimitive ? [] : moduleKeys; ofIndex < ofList.length; ofIndex++) {
										const key = ofList[ofIndex];
										const conflicts = this.slothlet.processors.flatten.defaultHasMember(exports.default, key);
										if (
											conflicts &&
											!this.slothlet.processors.flatten.namedExportWinsOverDefault(
												key,
												addapiCollisionMode,
												`${apiPathPrefix}.${subDirName}`
											)
										) {
											continue;
										}
										this.slothlet.processors.flatten.assignNamedExport(implToWrap, key, exports[key]);
									}
								} else if (
									moduleName === subDirName &&
									ArrayMethods.includes(moduleKeys, subDirName) &&
									!this.#defaultOutranksSelfNamed(exports, subDirName)
								) {
									// Named export matches folder name - use that specific export
									implToWrap = exports[subDirName];
								} else if (this.slothlet.processors.flatten.primitiveDefaultNamespace(exports.default, exports, moduleKeys)) {
									// A primitive default holds no members: it is kept under `default` beside the named exports.
									implToWrap = this.slothlet.processors.flatten.primitiveDefaultNamespace(exports.default, exports, moduleKeys);
								} else if (Objects.hasOwn(exports, "default")) {
									// Default export - use it. With named exports it gets a callable layer, so they are not
									// written to the module's function (or through a Proxy's traps); alone it is the
									// function itself, which keeps what it is (an async function stays one).
									implToWrap =
										typeof exports.default === "function" && moduleKeys.length === 0
											? exports.default
											: this.slothlet.processors.flatten.composeFunctionDefault(exports.default);
									if (moduleKeys.length > 0) {
										// Add named exports to the default (function or object)
										if (typeof implToWrap === "function") {
											// Function default: attach named exports as properties. Prefer
											// collisionModeOverride first — same priority as modes_effectiveCollisionMode
											// above — so a forceOverwrite-driven api.add() resolves this internal
											// default-vs-named-export collision as "replace" too, instead of silently
											// falling back to the instance's configured default (#372/#373 review).
											const collisionConfig = this.slothlet.config.api.collision.mode;
											// || "merge" fallback unreachable — collisionConfig always has an initial/api value.
											const collisionMode =
												/* v8 ignore next */
												collisionModeOverride ||
												(collisionContext === "initial" ? collisionConfig?.initial : collisionConfig?.api) ||
												"merge";
											for (let ofIndex = 0, ofList = moduleKeys; ofIndex < ofList.length; ofIndex++) {
												const key = ofList[ofIndex];
												// moduleKeys already excludes "default"; false branch unreachable.
												/* v8 ignore else */
												if (key !== "default") {
													const hasExisting = this.slothlet.processors.flatten.defaultHasMember(exports.default, key);
													if (
														hasExisting &&
														!this.slothlet.processors.flatten.namedExportWinsOverDefault(
															key,
															collisionMode,
															`${apiPathPrefix}.${subDirName}`
														)
													) {
														continue;
													}
													this.slothlet.processors.flatten.assignNamedExport(implToWrap, key, exports[key]);
												}
											}
										} else if (typeof implToWrap === "object" && implToWrap !== null) {
											// Object default: copied, so the module's own default object is not mutated; a
											// conflicting named export resolves by collision mode (#421, #587).
											const objectCollisionConfig = this.slothlet.config.api.collision.mode;
											const objectCollisionMode =
												collisionModeOverride ||
												(collisionContext === "initial" ? objectCollisionConfig?.initial : objectCollisionConfig?.api) ||
												"merge";
											implToWrap = this.slothlet.processors.flatten.cloneDefault(implToWrap);
											for (let ofIndex = 0, ofList = moduleKeys; ofIndex < ofList.length; ofIndex++) {
												const key = ofList[ofIndex];
												if (
													this.slothlet.processors.flatten.defaultHasMember(exports.default, key) &&
													!this.slothlet.processors.flatten.namedExportWinsOverDefault(
														key,
														objectCollisionMode,
														`${apiPathPrefix}.${subDirName}`
													)
												) {
													continue;
												}
												this.slothlet.processors.flatten.assignNamedExport(implToWrap, key, exports[key]);
											}
										}
									}
								} else {
									// Fallback - use the whole module
									implToWrap = modContent;
								}
								// The folder's value is the module's own, as the lazy materializer returns it; a thenable
								// one is refused here too, so both modes agree (#580 review).
								this.#refuseThenableValue(implToWrap, memberPath(subDirName, file.path));

								// CRITICAL: File-vs-folder collision within same module directory.
								// When a file and folder share the same name (e.g., math.mjs + math/),
								// the file's exports need to be merged into the folder wrapper's impl.
								// The file was processed first (files before directories), so its value
								// may already exist at targetApi[subDirName].
								// IMPORTANT: Respect collision mode:
								// - replace: Do NOT merge. The folder completely replaces the file.
								// - skip: Do NOT merge. The file (first) stays, folder is ignored.
								// - error: Should have thrown earlier during assignToApiPath.
								// - merge/warn: both sources compose; per the documented table the FILE (first loaded)
								//   wins conflicts — the impl-level !(k in implToWrap) guard keeps the folder's member on
								//   the impl, but the file's conflicting exports are pre-populated as wrapper children,
								//   which shadow impl members on every read, so the surface answers with the file's value.
								// - merge-replace: both sources compose; the FOLDER (second loaded) wins conflicts.
								// Prefer collisionModeOverride first — same priority as modes_effectiveCollisionMode
								// above — so a forceOverwrite-driven api.add() resolves this file/folder pre-merge
								// as "replace" too, instead of silently falling back to the instance's configured
								// default and retaining file content a true replace should have discarded
								// (#372/#373 review).
								const modes_eagerCollisionConfig = this.slothlet.config.api.collision.mode;
								// || "merge" fallback unreachable — collision config always provides an initial/api value.
								const modes_eagerCollisionMode =
									/* v8 ignore next */
									collisionModeOverride ||
									(collisionContext === "initial" ? modes_eagerCollisionConfig?.initial : modes_eagerCollisionConfig?.api) ||
									"merge";
								const modes_existingAtKey = targetApi[subDirName];
								if (modes_existingAtKey !== undefined && modes_eagerCollisionMode !== "replace" && modes_eagerCollisionMode !== "skip") {
									const modes_existingWrapper = resolveWrapper(modes_existingAtKey);
									if (modes_existingWrapper) {
										// The node at the key can be a lazy folder still to load: a lazy mount builds its transparent
										// folder eagerly into the level where its own folders already sit as lazy nodes.
										if (
											modes_existingWrapper.____slothletInternal?.materializeFunc &&
											!modes_existingWrapper.____slothletInternal?.state?.materialized
										) {
											await modes_existingWrapper.___materialize();
										}
										// Ensure children are adopted from impl
										if (
											modes_existingWrapper.____slothletInternal?.impl &&
											!modes_existingWrapper.____slothletInternal?.state?.childrenAdopted
										) {
											modes_existingWrapper.___adoptImplChildren();
										}
										// The file's members are merged into a copy, not into the module's own export: the export
										// would keep the nodes of this tree, and a later tree built from the same module (a run's
										// copy, #876) would read them as its own.
										if (implToWrap === exports[subDirName] || implToWrap === exports.default || implToWrap === modContent) {
											implToWrap = this.slothlet.processors.flatten.cloneDefault(implToWrap);
										}
										const modes_existingImpl = modes_existingWrapper.____impl;
										if (modes_existingImpl && typeof modes_existingImpl === "object" && !Arrays.isArray(modes_existingImpl)) {
											if (typeof implToWrap === "object" && implToWrap !== null) {
												for (let ofIndex = 0, ofList = Objects.keys(modes_existingImpl); ofIndex < ofList.length; ofIndex++) {
													const k = ofList[ofIndex];
													// ___adoptImplChildren adopts onto the wrapper, not onto implToWrap, so a key only the
													// existing impl has is copied here.
													if (!(k in implToWrap)) {
														// Copied as described, not read: a getter adoption left on the impl stays a
														// getter, and runs on the node it lands on (#585 review).
														unifiedWrapperOwn.UnifiedWrapper._placeMember(
															implToWrap,
															k,
															{
																__proto__: null,
																...Objects.getOwnPropertyDescriptor(modes_existingImpl, k),
																configurable: true
															},
															modes_existingWrapper,
															true
														);
													}
												}
												// A function default (a folder whose self-named file exports one) takes this arm.
											} else if (typeof implToWrap === "function") {
												for (let ofIndex = 0, ofList = Objects.entries(modes_existingImpl); ofIndex < ofList.length; ofIndex++) {
													const ofEntry = ofList[ofIndex],
														k = ofEntry[0],
														v = ofEntry[1];
													if (implToWrap[k] === undefined) {
														implToWrap[k] = v;
													}
												}
											}
										}
										// Also absorb any child properties from existing wrapper
										const modes_existingChildKeys = filterList(Objects.keys(modes_existingWrapper), (k) => !isFrameworkReservedKey(k));
										for (let ofIndex = 0, ofList = modes_existingChildKeys; ofIndex < ofList.length; ofIndex++) {
											const ck = ofList[ofIndex];
											if (typeof implToWrap === "object" && implToWrap !== null && !(ck in implToWrap)) {
												unifiedWrapperOwn.UnifiedWrapper._placeMember(
													implToWrap,
													ck,
													unifiedWrapperOwn.UnifiedWrapper._memberDescriptor(modes_existingWrapper, ck),
													modes_existingWrapper
												);
											} else if (typeof implToWrap === "function" && implToWrap[ck] === undefined) {
												implToWrap[ck] = modes_existingWrapper[ck];
											}
										}
										this.slothlet.debug("modes", {
											key: "DEBUG_MODE_FILE_FOLDER_COLLISION_MERGED",
											subDir: subDirName,
											mergedKeys: Objects.keys(implToWrap)
										});
									}
								}

								// Flatten: put the module content directly at targetApi[subDirName]
								const modes_subDirApiPath = memberPath(subDirName, file.path);
								const modes_subDirModuleID = moduleID || file.moduleID;
								const modes_subDirAssigned = await this.#assignWithRoutineRevert(
									modes_subDirApiPath,
									modes_subDirModuleID,
									(registerWrapper) => {
										const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
											mode: effectiveMode,
											apiPath: modes_subDirApiPath,
											initialImpl: implToWrap, // Use implToWrap directly, don't clone (preserves added properties)
											// A self-named file whose module value is null or undefined is the folder's value (#792).
											nullishDefault: implToWrap === null || implToWrap === undefined ? { value: implToWrap } : null,
											filePath: file.path,
											moduleID: modes_subDirModuleID,
											sourceFolder
										});
										registerWrapper(wrapper);
										return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, subDirName, wrapper.___createProxy(), {
											useCollisionDetection: true,
											config: this.slothlet.config,
											collisionContext,
											collisionModeOverride: modes_effectiveCollisionMode
										});
									}
								);
								// ownership handler is always registered. Gated
								// on modes_subDirAssigned so a skip/warn-rejected assignment isn't recorded as
								// owned (#366 review — see #373).
								if (modes_subDirAssigned && this.slothlet.handlers.ownership) {
									this.slothlet.handlers.ownership.register({
										moduleID: modes_subDirModuleID,
										apiPath: modes_subDirApiPath,
										source: "core",
										collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
										config: this.slothlet.config
									});
								}
								continue;
							}
						}
					}

					// Folder Transparency: If subfolder name matches current category, don't create nested namespace
					// Example: api.add('config', './path') where path contains config/ subfolder
					// Result: config/server.mjs → api.config.server (not api.config.config.server)
					// Note: apiPathPrefix contains the current category path (e.g., "config")
					// Extract the last segment to get the current category name.
					// Only at the mount root (Rule 13): elsewhere a same-named subfolder is an ordinary nested
					// namespace (#583). Without the `isRoot` gate, an initial load's top-level folder (prefix "")
					// fell back to its own name and hoisted `s/s/` into `s`, and a deeper folder compared its
					// subfolders against its parent's name.
					const currentCategoryName = isRoot && apiPathPrefix ? ArrayMethods.pop(splitText(apiPathPrefix, ".")) : null;
					if (subDirName === currentCategoryName && currentCategoryName !== null) {
						// Process folder contents directly into current targetApi (transparent folder)
						await this.processFiles(
							targetApi, // Use current targetApi, don't create new namespace
							subDir.children.files,
							subDir, // Pass subDir as directory for metadata
							currentDepth + 1,
							mode,
							false, // Not root
							recursive,
							true, // populateDirectly - don't create category wrapper
							apiPathPrefix,
							collisionContext,
							moduleID,
							sourceFolder,
							cacheBust,
							// Thread the per-call override through — a nested subdirectory must resolve
							// under the same override as its parent (#365/#366 review); dropping it here
							// silently fell back to the config default for every leaf below the top level.
							collisionModeOverride,
							false, // rootUnwrap
							true // transparent: the folder adds no path segment
						);
						continue;
					}

					// A file named like the folder placed its node at the key first (files load before folders). The
					// single-file folder above resolves that collision as a whole, but a multi-file folder is built into
					// the key's existing node member by member, so each member collided on its own: skip kept the folder's
					// non-conflicting members and replace kept the file's. Settled here for the folder as a whole, as lazy
					// mode settles it: skip leaves the file's node with nothing of the folder added, and replace builds
					// the folder on its own and puts it in the file's place (O03/O04, #1004).
					if (
						(modes_effectiveCollisionMode === "skip" || modes_effectiveCollisionMode === "replace") &&
						readApiMember(targetApi, subDirName) !== undefined
					) {
						if (modes_effectiveCollisionMode === "skip") continue;
						const modes_folderHolder = {};
						await this.processFiles(
							modes_folderHolder,
							subDir.children.files,
							{ name: subDirName, path: subDir.path, children: subDir.children },
							currentDepth + 1,
							mode,
							false, // Not root
							recursive,
							false, // populateDirectly - build the folder's own node
							childPathPrefix,
							collisionContext,
							moduleID,
							sourceFolder,
							cacheBust,
							collisionModeOverride,
							false, // rootUnwrap
							false, // transparent
							memberPath(subDirName, subDir.path, true)
						);
						await this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, subDirName, modes_folderHolder[subDirName], {
							useCollisionDetection: true,
							config: this.slothlet.config,
							collisionContext,
							collisionModeOverride: modes_effectiveCollisionMode
						});
						continue;
					}

					// Regular subdirectory processing
					await this.processFiles(
						targetApi,
						subDir.children.files,
						{ name: subDirName, path: subDir.path, children: subDir.children }, // Preserve path for metadata
						currentDepth + 1,
						mode,
						false, // Not root
						recursive, // Pass through recursive flag
						false, // populateDirectly - build on parent api
						childPathPrefix, // this level's own full path — see childPathPrefix
						collisionContext,
						moduleID, // Pass through moduleID to subdirectories
						sourceFolder,
						cacheBust,
						// See the transparent-folder recursive call above — same override-threading fix.
						collisionModeOverride,
						false, // rootUnwrap
						false, // transparent
						memberPath(subDirName, subDir.path, true) // the level this subdirectory is placed at
					);
				}
			} else {
				// Lazy mode: create lazy wrappers for subdirectories
				for (let ofIndex = 0, ofList = directory.children.directories; ofIndex < ofList.length; ofIndex++) {
					const scannedDir = ofList[ofIndex];
					const subDir = this.#collapseSameNamedFolder(scannedDir);
					const subDirName = this.slothlet.helpers.sanitize.sanitizePropertyName(subDir.name);

					// Folder Transparency at the mount root (Rule 13): the subfolder named like the mount's last segment
					// is the mount's own level. Example: api.add('config', './path') where path/config/ exists →
					// config/server.mjs becomes api.config.server.
					// It is built as eager mode builds it, by the eager branch of a root call holding just this folder:
					// that branch also composes a folder of one self-named or generic file (`e/main.mjs` is `e.a`,
					// Rule 10) before Rule 13 hoists it, which pouring the folder's files in directly skipped, so lazy
					// mode built `e.main.a` there (#743). The mount's files at this level become objects, as root-level
					// files do.
					// IMPORTANT: Only fire at root-level registration boundary (populateDirectly=false).
					// When populateDirectly=true we are inside a lazy wrapper materialization -
					// e.g. services/ materialising finds services/services/ whose name matches,
					// but that is a legitimate nested namespace, NOT a transparent root folder.
					// Mount root only, as in the eager branch above (#583).
					const lazy_currentCategoryName = isRoot && apiPathPrefix ? ArrayMethods.pop(splitText(apiPathPrefix, ".")) : null;
					if (subDirName === lazy_currentCategoryName && lazy_currentCategoryName !== null && !populateDirectly) {
						await this.processFiles(
							targetApi,
							[], // the mount root's own files were placed above
							{ ...directory, children: { files: [], directories: [subDir] } },
							currentDepth,
							"eager",
							true, // the mount root
							true, // recursive = true to process nested subdirs too
							false, // populateDirectly
							apiPathPrefix,
							collisionContext,
							moduleID,
							sourceFolder,
							cacheBust,
							// See the two eager-mode recursive calls above — same override-threading fix.
							collisionModeOverride,
							false, // rootUnwrap
							false // transparent
						);
						continue;
					}

					// Derived from the level, not concatenated by hand: the manual form dropped the
					// prefix whenever a categoryName was present (truncating nested lazy folders) and,
					// at a mount root, appended the mount leaf a second time — producing the phantom
					// `config.config.*` that the Rule 13 hoist then removed from the surface (#243).
					const apiPath = memberPath(subDirName, subDir.path, true);
					if (this.slothlet.config.debug?.modes) {
						this.slothlet.debug("modes", {
							key: "DEBUG_MODE_CREATING_LAZY_SUBDIRECTORY",
							apiPath,
							fileCount: subDir.children.files.length
						});
					}

					// CRITICAL: File-folder collision within same module directory.
					// If a file (e.g., math.mjs) already created a wrapper at this key,
					// its exports must be preserved and merged into the lazy folder wrapper
					// during materialization. Extract the file's exports BEFORE replacement.
					// IMPORTANT: Only extract for merge/merge-replace modes. In replace mode,
					// the folder completely replaces the file - no file exports should persist.
					// The replace mode collision in api-assignment.mjs handles materialization.
					const collisionConfig = this.slothlet.config.api?.collision?.mode;
					// Third || arm ("replace") unreachable — collisionConfig always provides an initial/api value.
					const modes_initialCollisionMode =
						/* v8 ignore next */
						collisionModeOverride || (collisionContext === "initial" ? collisionConfig?.initial : collisionConfig?.api) || "replace";
					let modes_fileFolderImpl = null;
					const modes_lazyExisting = targetApi[subDirName];
					if (modes_initialCollisionMode !== "replace" && resolveWrapper(modes_lazyExisting)) {
						const modes_lazyExistingW = resolveWrapper(modes_lazyExisting);
						// Root files are processed eagerly even in lazy mode, so impl should exist
						const existImpl = modes_lazyExistingW.____impl;
						if (existImpl && typeof existImpl === "object" && !Arrays.isArray(existImpl)) {
							// Copied as described, not spread: a spread runs a getter adoption left on the impl and keeps
							// what it returned; described, it stays a getter and runs on the folder's node (#585 review).
							modes_fileFolderImpl = {};
							for (let ofIndex = 0, ofList = Objects.keys(existImpl); ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								unifiedWrapperOwn.UnifiedWrapper._placeMember(
									modes_fileFolderImpl,
									key,
									{
										__proto__: null,
										...Objects.getOwnPropertyDescriptor(existImpl, key),
										configurable: true
									},
									modes_lazyExistingW,
									true
								);
							}
						}
						// Also capture child properties from the existing wrapper
						const existChildKeys = filterList(Objects.keys(modes_lazyExistingW), (k) => !isFrameworkReservedKey(k));
						for (let ofIndex = 0, ofList = existChildKeys; ofIndex < ofList.length; ofIndex++) {
							const ck = ofList[ofIndex];
							// Unreachable in practice: modes_fileFolderImpl is always initialised from
							// existImpl in the block above because root files are processed eagerly
							// (even in lazy mode), so ____impl is always a non-null object by the time
							// we reach this loop. The null-init guard is a defensive belt-and-suspenders
							// safety net for future edge cases where impl may not yet exist.
							if (!modes_fileFolderImpl) modes_fileFolderImpl = {};
							if (!(ck in modes_fileFolderImpl)) {
								unifiedWrapperOwn.UnifiedWrapper._placeMember(
									modes_fileFolderImpl,
									ck,
									unifiedWrapperOwn.UnifiedWrapper._memberDescriptor(modes_lazyExistingW, ck),
									modes_lazyExistingW
								);
							}
						}
					}

					// Snapshot/revert around this assignment too: a lazy wrapper's OWN construction
					// carries no initialImpl (its impl is only set later, on materialization), so
					// RoutineManager's raw capture is a safe no-op here in the common case — but a
					// rejected wrapper whose materialization is still later triggered (e.g. a caller
					// holding its own reference, or `loader.materialize` kicking it off before this
					// decision is even known) could still fire a real impl:changed for this (apiPath,
					// moduleID) pair after the fact. registerWrapper() below covers that: the
					// underlying UnifiedWrapper (via resolveWrapper on the proxy this method returns)
					// is invalidated too on rejection/throw (#372/#373 review).
					await this.#assignWithRoutineRevert(apiPath, moduleID, (registerWrapper) => {
						const lazySubDirProxy = this.createLazySubdirectoryWrapper(
							subDir,
							apiPath,
							moduleID,
							sourceFolder,
							cacheBust,
							modes_fileFolderImpl,
							modes_initialCollisionMode,
							collisionContext,
							this.#folderJoinedFile(subDir, directory)
						);
						registerWrapper(resolveWrapper(lazySubDirProxy));
						return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, subDirName, lazySubDirProxy, {
							useCollisionDetection: true,
							config: this.slothlet.config,
							collisionContext,
							// modes_initialCollisionMode already resolves collisionModeOverride ||
							// config.api.collision.mode[collisionContext] — pass it through so a
							// forceOverwrite-driven mount's internal file/folder collision agrees with
							// the mount's own top-level decision instead of re-deriving purely from
							// config here (#365/#366 review).
							collisionModeOverride: modes_initialCollisionMode
						});
					});

					// A file+directory collision slot cannot answer anything about itself until both sides
					// are composed, so its surface is settled HERE, while the build is still async — the
					// collision handler (synchronous by contract) only fire-and-forgets the materialization,
					// and un-awaited enumeration would otherwise race it and read a partial surface. This
					// deliberately trades one slot's laziness for a correct surface; non-collision slots
					// keep their laziness untouched.
					const modes_assignedCollision = resolveWrapper(targetApi[subDirName]);
					if (modes_assignedCollision?.____slothletInternal.needsImmediateChildAdoption) {
						await modes_assignedCollision.___materialize();
						// Loaded here, before its tree is the api, the node may be on a new proxy: the slot takes it.
						modes_assignedCollision.___settleInHolder(targetApi, subDirName);
					}
					// Callable-vs-callable under merge: the slot kept the first-loaded callable and the folder
					// composed off-slot. The assignment chains this same merge onto the folder's materialization
					// (so nested collisions settle too); awaiting it here keeps the top-level build deterministic,
					// and the helper is idempotent so running twice is a no-op.
					const modes_keptCallable = resolveWrapper(targetApi[subDirName]);
					const modes_offSlotFolder = modes_keptCallable?.____slothletInternal.offSlotCollisionFolder;
					if (modes_offSlotFolder) {
						await modes_offSlotFolder.___materialize();
						this.slothlet.builders.apiAssignment.mergeOffSlotCollisionFolder(modes_keptCallable);
						modes_keptCallable.___settleInHolder(targetApi, subDirName);
					}
				}
			}
		}
		// Post-process root contributors based on count
		if (isRoot && rootContributors.length > 0) {
			if (rootContributors.length === 1) {
				// Single root contributor: make it the root callable (don't namespace)
				const { moduleName, file, defaultFunc } = rootContributors[0];
				rootDefaultFunction = defaultFunc;
				// At the base load the root function is the api itself, and no wrapper holds it to make nodes of its
				// members, as the wrapper of a mount path does: each member gets its node here, at the path it is
				// reached at, so hooks, rules and metadata answer for it as for any other node. A member that stays a
				// value there (data, an error, a primitive) stays one here, and an accessor stays an accessor.
				// The base load's root function runs as a leaf of its own at the root's path, built from this file.
				if (!apiPathPrefix && !file.synthetic) unifiedWrapperOwn.noteRootFile(this.slothlet, file.path, moduleID || file.moduleID);
				if (!apiPathPrefix && shouldWrap) {
					for (let ofIndex = 0, ofList = Objects.keys(defaultFunc); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						const descriptor = Reflect.getOwnPropertyDescriptor(defaultFunc, key);
						if (!descriptor || !("value" in descriptor)) continue;
						const node = unifiedWrapperOwn.UnifiedWrapper._memberNode(this.slothlet, {
							key,
							value: descriptor.value,
							apiPath: memberPath(key, file.path),
							filePath: file.path,
							moduleID: moduleID || file.moduleID,
							sourceFolder
						});
						if (node) this.slothlet.processors.flatten.assignNamedExport(defaultFunc, key, node);
					}
				} else if (apiPathPrefix && !file.synthetic) {
					// At a mount the mount's wrapper, built over the mounted folder, makes the members' nodes. The function
					// is slothlet's own layer (composeFunctionDefault), so the file each member was written in is recorded
					// on it, as on a folder's callable layer: code written in the file is then placed at the file. A
					// function with no members gets no record, so it stays a bare function; an in-memory module has no file.
					const modes_rootMemberKeys = Objects.keys(defaultFunc);
					if (modes_rootMemberKeys.length > 0) {
						const modes_rootChildPaths = {};
						for (let ofIndex = 0, ofList = modes_rootMemberKeys; ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							modes_rootChildPaths[key] = file.path;
						}
						defaultFunc.____childFilePaths = modes_rootChildPaths;
					}
				}
				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						message: await t("DEBUG_MODE_ROOT_CONTRIBUTOR", { mode, functionName: defaultFunc.name || "anonymous" })
					});
				}
				if (this.slothlet.handlers.ownership) {
					this.slothlet.handlers.ownership.register({
						moduleID: moduleID || file.moduleID,
						apiPath: memberPath(moduleName, file.path),
						source: "core",
						collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
						filePath: file.path
					});
				}
			} else {
				// Multiple root contributors: namespace ALL of them and warn.
				// The warning prints unless the instance is silent (decided inside the warning, #838); the
				// impl:warning event below is additive and fires regardless of `silent` (#148).
				new this.SlothletWarning("WARNING_MULTIPLE_ROOT_CONTRIBUTORS", {
					contributors: mapList(rootContributors, (rc) => rc.moduleName)
				});
				// Also surface as an init-time impl:warning so construction-time `lifecycle` subscribers
				// observe non-throwing diagnostics raised during cold-start buildAPI (#148).
				await this.emitImplDiagnostic("warning", {
					apiPath: "",
					code: "WARNING_MULTIPLE_ROOT_CONTRIBUTORS",
					context: {
						contributors: mapList(rootContributors, (rc) => rc.moduleName)
					},
					source: "buildAPI",
					moduleID
				});
				for (let ofIndex = 0, ofList = rootContributors; ofIndex < ofList.length; ofIndex++) {
					const { moduleName, file, defaultFunc } = ofList[ofIndex];
					const modes_rootApiPath = memberPath(moduleName, file.path);
					const modes_rootModuleID = moduleID || file.moduleID;
					const modes_rootAssigned = await this.#assignWithRoutineRevert(modes_rootApiPath, modes_rootModuleID, (registerWrapper) => {
						// Wrap in UnifiedWrapper if needed
						if (shouldWrap) {
							const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
								mode: effectiveMode,
								apiPath: modes_rootApiPath,
								initialImpl: this.slothlet.helpers.modesUtils.cloneWrapperImpl(defaultFunc, mode),
								filePath: file.path,
								moduleID: modes_rootModuleID,
								sourceFolder
							});
							registerWrapper(wrapper);
							return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, moduleName, wrapper.___createProxy(), {
								useCollisionDetection: true,
								config: this.slothlet.config,
								collisionContext,
								collisionModeOverride: modes_effectiveCollisionMode
							});
						}
						// Unwrapped: a root level the builds make is never populated directly, so this runs only for a
						// direct processFiles() call asking for a lazy root populated directly. The function itself.
						return this.slothlet.builders.apiAssignment.assignToApiPath(targetApi, moduleName, defaultFunc, {
							useCollisionDetection: true,
							config: this.slothlet.config,
							collisionContext,
							collisionModeOverride: modes_effectiveCollisionMode
						});
					});
					// ownership handler is always registered. Gated on
					// modes_rootAssigned so a skip/warn-rejected assignment isn't recorded as owned (#366
					// review — see #373).
					if (modes_rootAssigned && this.slothlet.handlers.ownership) {
						this.slothlet.handlers.ownership.register({
							moduleID: modes_rootModuleID,
							apiPath: modes_rootApiPath,
							source: "core",
							collisionMode: this.#resolveOwnershipCollisionMode(collisionModeOverride, collisionContext),
							filePath: file.path
						});
					}
					// A root contributor that took the slot from a same-named lazy folder under merge-replace
					// leaves that folder off-slot; settle it here as the subfolder path does above, so the
					// folder's members reach the callable before the build returns (#584).
					const modes_rootKept = resolveWrapper(targetApi[moduleName]);
					const modes_rootOffSlot = modes_rootKept?.____slothletInternal.offSlotCollisionFolder;
					if (modes_rootOffSlot) {
						await modes_rootOffSlot.___materialize();
						this.slothlet.builders.apiAssignment.mergeOffSlotCollisionFolder(modes_rootKept);
						modes_rootKept.___settleInHolder(targetApi, moduleName);
					}
					// Under merge a lazy folder kept the slot; once it has loaded, it takes this root file's
					// function only if it has none of its own (O09), matching eager (#584).
					const modes_rootPendingCallable = modes_rootKept?.____slothletInternal.pendingCollisionCallable;
					if (modes_rootPendingCallable) {
						delete modes_rootKept.____slothletInternal.pendingCollisionCallable;
						await modes_rootKept.___materialize();
						modes_rootKept.___adoptCallableImpl(modes_rootPendingCallable, false);
						modes_rootKept.___settleInHolder(targetApi, moduleName);
					}
				}
			}
		}
		return rootDefaultFunction;
	}
	/**
	 * Create lazy wrapper for subdirectory (lazy mode only)
	 * @param {Object} dir - Directory structure to materialize on first access.
	 * @param {string} apiPath - Current (already composed) API path for this subdirectory.
	 * @param {string} [moduleID] - Owning module id, threaded into the loader and ownership registration.
	 * @param {string} [sourceFolder] - Parent's source folder path; this subdirectory's own source folder is derived from it.
	 * @param {*} [cacheBust] - Cache-busting token passed through to `loadModule`.
	 * @param {Object} [fileFolderCollisionImpl] - Pre-existing implementation properties from a file/folder name collision, merged onto the materialized result so they survive lazy materialization.
	 * @param {string} [collisionMode] - Effective (override-or-config-resolved) collision mode to apply within this subdirectory.
	 * @param {string} [collisionContext] - Collision context ("initial" | "api") this subdirectory was mounted under, threaded to ownership/ collision-detection calls.
	 * @returns {Proxy} Lazy unified wrapper
	 * @public
	 */
	createLazySubdirectoryWrapper(
		dir,
		apiPath,
		moduleID = null,
		sourceFolder = null,
		cacheBust = null,
		fileFolderCollisionImpl = null,
		collisionMode = "merge",
		collisionContext = "initial",
		joinedFile = false
	) {
		// Create materialization function (POC pattern: returns implementation, doesn't take wrapper param)
		/**
		 * Materialize a lazy subdirectory into a concrete implementation object.
		 * @returns {Promise<unknown>} Materialized implementation for this subdirectory
		 * @private
		 */
		const lazy_materializeFunc = this.slothlet.modes.lazy.createNamedMaterializeFunc(apiPath, async (lazy_setImpl, lazy_owner) => {
			if (this.slothlet.config.debug?.modes) {
				this.slothlet.debug("modes", {
					key: "DEBUG_MODE_MATERIALIZE_FUNCTION_STARTING",
					dir: dir.name,
					fileCount: dir.children.files?.length || 0
				});
			}
			const categoryName = this.slothlet.helpers.sanitize.sanitizePropertyName(dir.name);
			const materialized = {};

			// Compute actual subdirectory sourceFolder path
			// If parent sourceFolder exists, append this directory name
			// Otherwise use config dir as base
			// The builds always pass sourceFolder; a direct call that leaves it out gets the config base.
			const actualSourceFolder = sourceFolder
				? regExpReplace(/\\/g, `${sourceFolder}/${dir.sourceName ?? dir.name}`, "/")
				: regExpReplace(/\\/g, `${this.slothlet.config?.base}/${dir.sourceName ?? dir.name}`, "/");

			// Compute parent API path prefix - strip the last segment (which is this directory)
			// e.g., if this wrapper is 'lookup.config', and we're materializing 'config' directory,
			//       we want children to be 'lookup.config.X', not 'lookup.config.config.X'
			// So we strip the last segment: 'lookup.config' → 'lookup'
			const parentPrefix = StringMethods.includes(apiPath, ".") ? ArrayMethods.join(copyList(splitText(apiPath, "."), 0, -1), ".") : "";
			// The wrapper's construction below reads dir.children.directories unguarded (#folderMemberNames) before this
			// can run, so the [] arm is unreachable.
			const subDirs = /* v8 ignore next */ dir.children.directories || [];
			if (dir.children.files.length === 1 && subDirs.length === 0) {
				const file = dir.children.files[0];
				// A folder's only file named `addapi` is its self-named file (Rule 11 with F01; see processFiles).
				const fileName = this.slothlet.helpers.sanitize.sanitizePropertyName(file.name);
				const moduleName = fileName === "addapi" ? categoryName : fileName;
				const isGeneric = SetMethods.has(GENERIC_FOLDER_FILE_NAMES, StringMethods.toLowerCase(moduleName));
				const filenameMatchesFolder = moduleName === categoryName;
				if (isGeneric || filenameMatchesFolder) {
					const mod = await this.slothlet.processors.loader.loadModule(
						file.path,
						this.slothlet.loadID ?? this.slothlet.instanceID,
						moduleID,
						cacheBust,
						filenameMatchesFolder ? [apiPath] : [`${apiPath}.${moduleName}`, apiPath]
					);
					this.slothlet.handlers.ownership?.indexModuleExports(file.path, mod);
					const exports = this.slothlet.processors.loader.extractExports(mod, file.path);
					const moduleKeys = filterList(Objects.keys(exports), (k) => k !== "default");
					const analysis = {
						hasDefault: Objects.hasOwn(exports, "default"),
						hasNamed: moduleKeys.length > 0,
						defaultExportType: Objects.hasOwn(exports, "default") ? typeof exports.default : null
					};
					const modContent = Objects.hasOwn(exports, "default") ? exports.default : exports;
					const categoryDecision = await this.slothlet.processors.flatten.buildCategoryDecisions({
						categoryName,
						mod: modContent,
						moduleName,
						fileBaseName: moduleName,
						analysis,
						moduleKeys,
						currentDepth: splitText(apiPath, ".").length,
						moduleFiles: dir.children.files,
						t
					});
					// A self-named file whose only export is a primitive: the primitive is the folder's value, as eager
					// composes it (#585 review).
					if (
						filenameMatchesFolder &&
						moduleKeys.length === 0 &&
						Objects.hasOwn(exports, "default") &&
						(exports.default === null || (typeof exports.default !== "object" && typeof exports.default !== "function"))
					) {
						return exports.default;
					}
					if (categoryDecision.shouldFlatten) {
						let implToWrap;

						// Rule 11 (F06) - C24: AddApi Special File Pattern
						// When addapi.{mjs,cjs,js,ts} has default export + named exports,
						// use default export as namespace base and merge named exports onto it
						if (categoryDecision.flattenType === "addapi-metadata-default") {
							// Default export becomes the namespace, named exports merge onto it. Copied, so the module's
							// own default object is not mutated; a named export conflicting with the default's own
							// member resolves by collision mode (#421, #587).
							// A primitive default holds no members: it is kept under `default` beside the named exports.
							const addapiPrimitive = this.slothlet.processors.flatten.primitiveDefaultNamespace(exports.default, exports, moduleKeys);
							implToWrap = addapiPrimitive ?? this.slothlet.processors.flatten.cloneDefault(exports.default);
							for (let ofIndex = 0, ofList = addapiPrimitive ? [] : moduleKeys; ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								const conflicts = this.slothlet.processors.flatten.defaultHasMember(exports.default, key);
								if (conflicts && !this.slothlet.processors.flatten.namedExportWinsOverDefault(key, collisionMode, apiPath)) continue;
								this.slothlet.processors.flatten.assignNamedExport(implToWrap, key, exports[key]);
							}
						} else if (
							moduleName === categoryName &&
							ArrayMethods.includes(moduleKeys, categoryName) &&
							!this.#defaultOutranksSelfNamed(exports, categoryName)
						) {
							implToWrap = exports[categoryName];
						} else if (this.slothlet.processors.flatten.primitiveDefaultNamespace(exports.default, exports, moduleKeys)) {
							// A primitive default holds no members: it is kept under `default` beside the named exports.
							implToWrap = this.slothlet.processors.flatten.primitiveDefaultNamespace(exports.default, exports, moduleKeys);
						} else if (Objects.hasOwn(exports, "default")) {
							// An object default is copied, so the module's own default object is not mutated (#587). A
							// function default gets a callable layer only when named exports are added to it.
							implToWrap =
								typeof exports.default === "object" && exports.default !== null
									? this.slothlet.processors.flatten.cloneDefault(exports.default)
									: moduleKeys.length > 0
										? this.slothlet.processors.flatten.composeFunctionDefault(exports.default)
										: exports.default;

							// Hybrid pattern: default (function OR object) + named exports
							// Attach named exports as properties
							if (moduleKeys.length > 0 && (typeof implToWrap === "function" || (typeof implToWrap === "object" && implToWrap !== null))) {
								// Use the wrapper's own effective mode (createLazySubdirectoryWrapper's
								// `collisionMode` param, already override-or-config-resolved by its caller)
								// instead of re-deriving from config.api.collision.mode.initial directly — this
								// materializer can be for an api.add()-mounted lazy subtree, whose
								// effective policy may be collision.api or an explicit per-call override,
								// not necessarily collision.initial (PR #366 review).
								for (let ofIndex = 0, ofList = moduleKeys; ofIndex < ofList.length; ofIndex++) {
									const key = ofList[ofIndex];
									// A named export that is the composed value itself is already on the folder under
									// its own name: the self-named export is the impl, nothing to attach beside it.
									if (exports[key] === implToWrap) {
										continue;
									}
									// Every other named export attaches, as eager's flatten composes its content — a named
									// export that is the default itself (`export { fn as helper }` beside
									// `export default fn`) included: the composed node holds the member reading as the
									// node, where a skip left the loaded folder without the member the file exports (#1282).
									// Respect collision mode when attaching named exports
									const hasExisting = this.slothlet.processors.flatten.defaultHasMember(exports.default, key);
									if (hasExisting && !this.slothlet.processors.flatten.namedExportWinsOverDefault(key, collisionMode, apiPath)) continue;
									this.slothlet.processors.flatten.assignNamedExport(implToWrap, key, exports[key]);
								}
							}
						} else {
							implToWrap = modContent;
						}
						// OWNERSHIP NOTE: Do NOT register ownership here during lazy materialization
						// Ownership is registered AFTER buildAPI completes via registerAPIWithOwnership()
						// in slothlet.mjs. Registering here causes conflicts because:
						// 1. Initial build registers entire API tree with moduleID="base"
						// 2. Lazy materialization would try to re-register with file-specific moduleID
						// 3. Different moduleIDs trigger OWNERSHIP_CONFLICT unless allowConflict=true
						// The collision config should be respected via registerAPIWithOwnership, not here

						// Tag implToWrap's functions with metadata so ___adoptImplChildren can inherit it
						if (implToWrap && typeof implToWrap === "object" && this.slothlet.handlers?.lifecycle) {
							for (let ofIndex = 0, ofList = Objects.keys(implToWrap); ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								// Read by descriptor: a getter runs only when the program reads it, never at load.
								const descriptor = Objects.getOwnPropertyDescriptor(implToWrap, key);
								const value = descriptor && "value" in descriptor ? descriptor.value : undefined;
								if (typeof value === "function") {
									// INTERNAL impl:created contribution event (#398) — delivered to the
									// framework's metadata/routine/ownership systems only. RoutineManager#onImplCreated
									// reads data.wrapper.____impl (not a raw `impl` field); the minimal wrapper shape below
									// carries it. Without it, a lazily-materialized single-file subdirectory's exported
									// functions were read as `undefined` (typeof !== "function"), so RoutineManager
									// treated them as non-functions and never captured them — routines matching this
									// shape silently missed their contribution under lazy mode (#372 review). No raw
									// `impl` field and no ____wrapperRef here: `value` is the exported function itself, not
									// a UnifiedWrapper, so there is no wrapper instance to capture for invalidation.
									this.slothlet.handlers.lifecycle.emitInternal("impl:created", {
										apiPath: `${apiPath}.${key}`,
										wrapper: Objects.freeze({ ____impl: value }),
										source: "lazy-materialization",
										moduleID: moduleID,
										filePath: file.path,
										exportPath: this.slothlet.handlers.ownership?.resolveExportPath(file.path, value) ?? null,
										sourceFolder: sourceFolder || this.slothlet.config?.base
									});
								}
							}
						}

						// CRITICAL: Create ____childFilePaths for ALL children in this folder
						// Map each child to the file.path they came from. An array has no children: it is data, and the
						// key would be listed among its elements. A default-export function with named exports beside it
						// is slothlet's own callable layer (composeFunctionDefault), never the module's export, so its
						// members are recorded at the file too: code written in the file is then placed at the file, as
						// eager mode places it.
						const modes_composedFunction =
							typeof implToWrap === "function" &&
							implToWrap !== exports.default &&
							!ArrayMethods.some(moduleKeys, (key) => exports[key] === implToWrap);
						if (implToWrap && ((typeof implToWrap === "object" && !Arrays.isArray(implToWrap)) || modes_composedFunction)) {
							// Initialize ____childFilePaths with all children mapped to file.path
							const childPaths = {};
							for (let ofIndex = 0, ofList = Objects.keys(implToWrap); ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								if (typeof key !== "symbol" && key !== "____childFilePaths" && key !== "____filePath") {
									childPaths[key] = file.path;
								}
							}

							// May or may not be needed... so far removing it hasn't caused an issue.
							// Merge with collision-merged children paths if they exist
							// if (this.____childFilePathsPreMaterialize) {
							// 	Object.assign(childPaths, this.____childFilePathsPreMaterialize);
							// }

							implToWrap.____childFilePaths = childPaths;
						}

						// Merge file-folder collision exports (from same-name file, e.g., math.mjs + math/)
						// Each member is copied as described, not read, so a getter stays a getter (#585 review).
						// They go onto a copy, not onto the module's own export: the export would keep the nodes of this
						// tree, and a later tree built from the same module (a run's copy, #876) would read them as its own.
						if (
							fileFolderCollisionImpl &&
							(implToWrap === exports[categoryName] || implToWrap === exports.default || implToWrap === modContent)
						) {
							implToWrap = this.slothlet.processors.flatten.cloneDefault(implToWrap);
						}
						if (fileFolderCollisionImpl && typeof implToWrap === "object" && implToWrap !== null) {
							for (let ofIndex = 0, ofList = Objects.keys(fileFolderCollisionImpl); ofIndex < ofList.length; ofIndex++) {
								const k = ofList[ofIndex];
								if (!(k in implToWrap)) {
									Objects.defineProperty(implToWrap, k, {
										__proto__: null,
										...Objects.getOwnPropertyDescriptor(fileFolderCollisionImpl, k),
										configurable: true
									});
									carryHolderFrom(fileFolderCollisionImpl, implToWrap, k);
								} else if (collisionMode === "merge" || collisionMode === "warn") {
									this.#mergeCollisionNamespace(Objects.getOwnPropertyDescriptor(fileFolderCollisionImpl, k).value, implToWrap[k]);
								}
							}
						} else if (fileFolderCollisionImpl && typeof implToWrap === "function") {
							for (let ofIndex = 0, ofList = Objects.keys(fileFolderCollisionImpl); ofIndex < ofList.length; ofIndex++) {
								const k = ofList[ofIndex];
								if (implToWrap[k] === undefined) {
									Objects.defineProperty(implToWrap, k, {
										__proto__: null,
										...Objects.getOwnPropertyDescriptor(fileFolderCollisionImpl, k),
										configurable: true
									});
									carryHolderFrom(fileFolderCollisionImpl, implToWrap, k);
								}
							}
						}

						// The folder's node is the file's value: indexed at the file, so the function's code is placed at the
						// file and what the file exports is saved with it before the file's code runs while a run is open, as
						// eager mode builds the node from it. The node keeps the folder as its own path.
						if (implToWrap !== null && (typeof implToWrap === "function" || typeof implToWrap === "object"))
							unifiedWrapperOwn.UnifiedWrapper._recordSourceFile(lazy_owner, file.path);
						return this.#refuseThenableValue(implToWrap, apiPath);
					}
				}
			}
			// Process files in this directory using unified processFiles
			// IMPORTANT: populateDirectly=true to populate materialized object directly
			// But isRoot=false so flattening logic knows we're inside a category
			await this.processFiles(
				materialized,
				dir.children.files,
				{ name: dir.name, children: dir.children },
				0,
				"eager",
				false, // Not root (for root contributor detection)
				false, // NOT recursive - create lazy wrappers for subdirectories, don't cascade eager load
				true, // Populate directly (don't nest under categoryName)
				parentPrefix, // Use computed parent prefix so children get correct paths
				// Preserve the originating mount's collision context (#365/#366 review) — a lazy
				// subtree added via api.add() must keep resolving its own internal collisions with
				// collision.api on materialization, not silently fall back to collision.initial.
				collisionContext,
				moduleID, // Pass parent moduleID to children
				actualSourceFolder, // Use computed actual subdirectory path for metadata
				cacheBust,
				collisionMode, // Pass collision mode to child wrappers
				false, // rootUnwrap
				false, // transparent
				apiPath // the folder's own path: its contents are placed on its value
			);
			if (this.slothlet.config.debug?.modes) {
				this.slothlet.debug("modes", {
					key: "DEBUG_MODE_MATERIALIZE_FUNCTION_RETURNING_IMPL",
					dir: dir.name,
					keys: Objects.keys(materialized)
				});
			}

			// Merge file-folder collision exports into materialized result
			// Applies when the processFiles path is used (non-flatten)
			if (fileFolderCollisionImpl) {
				for (let ofIndex = 0, ofList = Objects.entries(fileFolderCollisionImpl); ofIndex < ofList.length; ofIndex++) {
					const ofEntry = ofList[ofIndex],
						k = ofEntry[0],
						v = ofEntry[1];
					if (!(k in materialized)) {
						materialized[k] = v;
					} else if (collisionMode === "merge" || collisionMode === "warn") {
						this.#mergeCollisionNamespace(v, materialized[k]);
					}
				}
			}

			const materializedKeys = Objects.keys(materialized);
			// Check for folder/folder.mjs pattern - if materialized has a property matching the folder name,
			// attach all other properties to it (e.g., logger/logger.mjs + logger/utils.mjs → logger function with .utils attached)
			// GUARD: Only fire when there is an ACTUAL FILE named after the folder in this directory's
			// direct files.  Without this guard, a lazy subdirectory wrapper whose name happens to equal
			// the folder name (e.g. services/ containing services/services/ subdir) would wrongly trigger
			// the hoist, turning the folder wrapper into just that subdirectory wrapper.
			// An `addapi` file in a folder with no self-named file is that folder's self-named file (Rule 11
			// with F01; see processFiles), so it counts as one here too.
			const _fileNames = mapList(dir.children.files, (f) => this.slothlet.helpers.sanitize.sanitizePropertyName(f.name));
			// So is a folder's only entry when processFiles composed it as the folder's file module (F05: a default-export
			// function, whatever the file is called).
			const _hasCategoryFile =
				(typeof _fileNames === "string"
					? StringMethods.includes(_fileNames, categoryName)
					: ArrayMethods.includes(_fileNames, categoryName)) ||
				(typeof _fileNames === "string" ? StringMethods.includes(_fileNames, "addapi") : ArrayMethods.includes(_fileNames, "addapi")) ||
				(_fileNames.length === 1 && subDirs.length === 0 && WeakMapMethods.has(this.#folderModuleValues, materialized[categoryName]));
			// The hoist turns the folder into the self-named FILE's module (Rule 8: a default export becomes
			// the folder, the other files its properties; a single named object export likewise). The value
			// under the folder's own name can also be a NAMED export of that file that shares the name (Rule 1
			// keeps it a member: `logger/logger.mjs` exporting `logger` and `version` gives `logger.logger`),
			// or the same-named subfolder (which stays nested). Hoisting either made the folder callable
			// where eager composes a namespace (#583), so hoist only a value processFiles produced as the
			// file's module.
			const _categoryValueIsFileModule = WeakMapMethods.has(this.#folderModuleValues, materialized[categoryName]);
			if (_categoryValueIsFileModule && ArrayMethods.includes(materializedKeys, categoryName) && materializedKeys.length > 1) {
				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_FOLDER_PATTERN_MATCH",
						dir: dir.name,
						categoryName,
						keys: materializedKeys
					});
				}
				let mainValue = materialized[categoryName];
				// processFiles composes the self-named module into a WRAPPER; handing that proxy through as
				// this wrapper's impl would nest wrapper-in-wrapper — enumeration then synthesizes keys the
				// plain callable never had (an own `apply`, answered by the inner proxy's descriptor trap)
				// and every read pays two trap hops. Unwrap to the composed implementation instead; the
				// single-key path below already does the same through `____impl`.
				const mainValueW = resolveWrapper(mainValue);
				// This branch is entered only for a value #folderModuleValues holds, and only the proxies Case 1 and
				// Case 2 make are put there, so resolveWrapper always answers with a wrapper and the null arm is
				// unreachable.
				const extractedImpl = mainValueW ? unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(mainValueW) : /* v8 ignore next */ null;
				const lazy_fromComposed = this.#fromComposedModule(materialized[categoryName], mainValueW, extractedImpl);
				if (lazy_fromComposed !== null) {
					mainValue = lazy_fromComposed;
				} else if (extractedImpl !== null && extractedImpl !== undefined) {
					// Unwrap only a MATERIALIZED wrapper (the composed self-named callable): extraction on an
					// unmaterialized same-name-subdir wrapper yields null, and that wrapper must flow through
					// AS the wrapper — it carries its pre-populated collision keys for the wrapped-keys lazy
					// path below.
					mainValue = extractedImpl;
					// A callable impl extracts as the function itself (keepImplProperties), which misses
					// children adopted onto the WRAPPER — a sibling module attached after the self-named one
					// composed lives there, and dropping it would erase the sibling namespace from the
					// surface. Carry those across; members already on the callable keep priority.
					if (typeof extractedImpl === "function") this.#carryWrapperChildren(mainValueW, extractedImpl);
				}
				// Attach all other properties to the main value. These are the members composed BEFORE the
				// self-named module (files processed after it attach to it directly, with the usual collision
				// handling), so they resolve as eager's Case 1 / Case 2 carry does: the earlier member wins a
				// conflict, except under merge-replace (the module's own member wins), and replace drops them —
				// the module replaces what was there (#583 review).
				// A callable folder's own built-in properties (`name`, `length`, `prototype`) are the function's:
				// writing a member there would replace or silently miss them, and adoption never takes them as
				// members. Those members are put on the folder's wrapper instead, where eager composes them (#571
				// review). The same members composed onto the self-named module's own wrapper are hidden from the
				// `Object.keys` carry above for the same reason; carry them to the folder's wrapper too.
				const lazy_wrapperMembers = typeof mainValue === "function" && mainValueW ? this.#builtinNamedMembers(mainValueW) : new Map();
				// The members go on a layer over a module's own function, class instance or other non-plain
				// value, never on the value itself (#585 review); a plain object here is already the build's copy.
				if (
					collisionMode !== "replace" &&
					ArrayMethods.some(materializedKeys, (key) => key !== categoryName) &&
					resolveWrapper(mainValue) === null &&
					(typeof mainValue === "function" ||
						(mainValue !== null && typeof mainValue === "object" && Objects.getPrototypeOf(mainValue) !== Objects.prototype))
				) {
					mainValue = copyForComposition(mainValue, { addsMembers: true });
				}
				for (let ofIndex = 0, ofList = materializedKeys; ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (key === categoryName) continue;
					if (collisionMode === "replace") continue;
					if (this.slothlet.config.debug?.modes) {
						this.slothlet.debug("modes", {
							key: "DEBUG_MODE_FOLDER_PATTERN_ATTACH_PROPERTY",
							categoryName,
							propKey: key,
							valueType: typeof materialized[key]
						});
					}
					const ownDescriptor = typeof mainValue === "function" ? Objects.getOwnPropertyDescriptor(mainValue, key) : undefined;
					if (ownDescriptor && !ownDescriptor.enumerable) {
						if (!(collisionMode === "merge-replace" && MapMethods.has(lazy_wrapperMembers, key)))
							MapMethods.set(lazy_wrapperMembers, key, materialized[key]);
						continue;
					}
					if (collisionMode === "merge-replace" && Objects.hasOwn(mainValue, key)) continue;
					const lazy_accessor = this.#accessorToCarry(materialized, key);
					if (lazy_accessor) unifiedWrapperOwn.UnifiedWrapper._placeMember(mainValue, key, lazy_accessor, materialized);
					else holdMember(mainValue, key, materialized[key]);
				}
				if (this.slothlet.config.debug?.modes) {
					this.slothlet.debug("modes", {
						key: "DEBUG_MODE_FOLDER_PATTERN_RETURN",
						categoryName,
						keys: filterList(Objects.keys(mainValue), (k) => !isFrameworkReservedKey(k))
					});
				}
				this.#refuseThenableValue(mainValue, apiPath);
				if (MapMethods.size(lazy_wrapperMembers) > 0 && lazy_owner) {
					this.#applyWithBuiltinMembers(lazy_setImpl, lazy_owner, mainValue, lazy_wrapperMembers);
				}
				return mainValue;
			}
			// Same guard as the multi-key hoist above: only a FILE named after the folder flattens into it
			// (Rule 1). A same-named SUBFOLDER is a nested namespace (`foo/foo/` → `foo.foo`), as eager
			// composes it; unwrapping it here composed `foo` lazily and broke eager/lazy parity (#581).
			if (_hasCategoryFile && materializedKeys.length === 1 && materializedKeys[0] === categoryName) {
				const nestedValue = materialized[categoryName];
				// nestedValue is always a lazy subdirectory wrapper so resolveWrapper() is always non-null.
				// The else path is a defensive fallback for the theoretical case where materialized
				// contains an explicit null/undefined entry — never produced by processFiles.
				// nestedValue is always a valid lazy wrapper here (never null/undefined from processFiles).
				/* v8 ignore else */
				if (nestedValue && resolveWrapper(nestedValue) !== null) {
					const attachedKeys = filterList(Objects.keys(nestedValue), (key) => key !== "____slothletInternal");
					// Members named like a function's own built-in properties (`name`, `length`, `prototype`) are
					// kept off `Object.keys` of a callable wrapper, so `attachedKeys` misses them. They belong to
					// this folder as eager composes it: hand back the composed function and put them on the folder's
					// wrapper (#571 review).
					const nestedW = resolveWrapper(nestedValue);
					const nestedImplFn = nestedW.____slothletInternal.impl;
					if (typeof nestedImplFn === "function" && lazy_owner) {
						const builtinNamedMembers = this.#builtinNamedMembers(nestedW);
						if (MapMethods.size(builtinNamedMembers) > 0) {
							const composed = unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(nestedW);
							// Every other member adopted onto the module's wrapper comes along too, as in the
							// multi-file branch above; only the built-in-named ones go on the folder's wrapper.
							this.#carryWrapperChildren(nestedW, composed);
							this.#refuseThenableValue(composed, apiPath);
							this.#applyWithBuiltinMembers(lazy_setImpl, lazy_owner, composed, builtinNamedMembers);
							return composed;
						}
					}
					// A class-instance default is composed as the instance itself (#589): it is the folder's
					// value, and handing its wrapper on instead made this folder rebuild it as a plain object,
					// dropping the prototype methods and getters eager keeps. Members composed onto the
					// wrapper beside it (a sibling file) carry across, as the multi-key hoist above does.
					// The members are laid out in the order the wrapper lists them, which is the order eager composes.
					const nestedImpl = resolveWrapper(nestedValue).____slothletInternal.impl;
					if (isClassInstance(nestedImpl)) {
						// A fresh layer over the same instance, so the instance stays the receiver (a copy would lose
						// its private fields and internal slots).
						const members = mapList(attachedKeys, (key) => [
							key,
							Reflect.getOwnPropertyDescriptor(nestedImpl, key) ?? {
								__proto__: null,
								value: nestedValue[key],
								writable: false,
								enumerable: true
							}
						]);
						return this.slothlet.processors.flatten.relayer(nestedImpl, members);
					}
					// An array value holds the members beside its elements (a sibling file attached after it) on its
					// composition layer, so the value is handed on with them, as eager composes it (#585 review).
					// An object's layer (over a Proxy, say) is handed on the same way, and a plain object is taken again
					// from the value its file composed (see #fromComposedModule).
					if (Arrays.isArray(nestedImpl) || (typeof nestedImpl === "object" && isCompositionLayer(nestedImpl))) {
						return unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(nestedW);
					}
					const lazy_nestedComposed = this.#fromComposedModule(
						nestedValue,
						nestedW,
						unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(nestedW)
					);
					if (lazy_nestedComposed !== null) return lazy_nestedComposed;
					// A callable file module with a sibling attached beside it (`e/e.mjs` + `e/y.mjs`): the folder is the
					// composed function with the sibling's members on it, as the single-file hoist above composes it. The
					// module's own wrapper is not handed on as the folder's value: the folder's node would hold that node
					// inside itself, and one call would run the hooks of both. The same holds for a folder's only file composed
					// as its self-named file (F05) with no other export: the folder is the function itself.
					if ((attachedKeys.length > 0 || _fileNames.length === 1) && typeof nestedImpl === "function") {
						const composed = unifiedWrapperOwn.UnifiedWrapper._extractFullImpl(nestedW);
						this.#carryWrapperChildren(nestedW, composed);
						this.#refuseThenableValue(composed, apiPath);
						return composed;
					}
					if (attachedKeys.length > 0) {
						return nestedValue;
					}
					return nestedValue.____impl ?? nestedValue;
					// nestedValue is always a valid lazy wrapper here; the else branch (null/undefined)
					// is a defensive fallback never produced by processFiles.
				} else {
					return nestedValue;
				}
			}
			// POC pattern: return the materialized implementation
			return this.#refuseThenableValue(materialized, apiPath);
		});
		// Create unified wrapper in lazy mode
		const wrapper = new unifiedWrapperOwn.UnifiedWrapper(this.slothlet, {
			mode: "lazy",
			apiPath,
			materializeFunc: lazy_materializeFunc,
			filePath: dir.path, // Use directory path so lifecycle events can tag system metadata
			moduleID: moduleID, // Use parent moduleID
			sourceFolder,
			memberNames: this.#folderMemberNames(dir),
			entryFolders: this.#folderEntryScan(dir),
			soleEntry: this.#folderSoleEntry(dir),
			selfFile: this.#folderSelfFile(dir),
			joinedFile: joinedFile === true
		});

		// Set collision mode from parent (api.add config or parent wrapper's collision mode)
		// The builds always pass one; a direct call given none leaves the wrapper's own default.
		if (collisionMode) {
			wrapper.____slothletInternal.state.collisionMode = collisionMode;
		}

		// CRITICAL: Add file-folder collision exports as immediate children on the wrapper.
		// These come from a same-name file (e.g., math.mjs) that collides with this folder (math/).
		// Without this, the exports are trapped in the materialization closure and invisible
		// to merge operations in api-assignment.mjs until materialization completes.
		// IMPORTANT: Only pre-populate for merge/warn modes where the FILE (first) wins conflicts.
		// For merge-replace mode, the FOLDER (second) should win - pre-populating file exports
		// causes the get trap to return them before materialization can replace them with folder versions.
		// For merge-replace, the _mergeAfterMaterialize mechanism in api-assignment handles
		// adding non-conflicting file keys after materialization completes.
		const shouldPrePopulate = collisionMode === "merge" || collisionMode === "warn";
		if (fileFolderCollisionImpl && shouldPrePopulate) {
			for (let ofIndex = 0, ofList = Objects.entries(fileFolderCollisionImpl); ofIndex < ofList.length; ofIndex++) {
				const ofEntry = ofList[ofIndex],
					k = ofEntry[0],
					v = ofEntry[1];
				// The loader refuses a framework-reserved export name, so the builds never pass one; a direct call
				// can, and the key is left off the wrapper. A member named with a leading underscore is the module's own.
				if (typeof k === "string" && !isFrameworkReservedKey(k)) {
					Objects.defineProperty(wrapper, k, { __proto__: null, value: v, writable: false, enumerable: true, configurable: true });
				}
			}
		}

		return wrapper.___createProxy();
	}
	/**
	 * Apply root contributor pattern - merge API into root function
	 * @param {Object} api - API object with properties
	 * @param {Function|null} rootFunction - Root contributor function
	 * @param {Object} config - Configuration
	 * @param {string} mode - Mode name for debug messages
	 * @returns {Promise<Object|Function>} Final API (function if root contributor, object otherwise)
	 * @public
	 */
	async applyRootContributor(api, rootFunction, mode) {
		if (rootFunction) {
			// Merge all other API properties onto the root function.
			// Safe to mutate directly: Loader.#loadCJSIsolated() clears require.cache before
			// every .cjs load, so each Slothlet instance receives a fresh module.exports
			// function object. ESM root contributors are always unique per instance because
			// loadModule() appends ?slothlet_instance=<instanceID> to the import URL.
			// No cross-instance contamination is possible.
			Objects.assign(rootFunction, api);
			if (this.slothlet.config.debug?.modes) {
				this.slothlet.debug("modes", {
					message: await t("DEBUG_MODE_ROOT_CONTRIBUTOR_APPLIED", { mode, properties: Objects.keys(api).length })
				});
			}
			return rootFunction;
		}
		return api;
	}
}
