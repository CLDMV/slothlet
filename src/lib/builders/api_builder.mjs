/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/builders/api_builder.mjs
 *	@Date: 2026-01-20T20:25:54-08:00 (1768969554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T14:10:44-08:00 (1797804644)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Builds the final API object and attaches the slothlet built-in namespace.
 * @module @cldmv/slothlet/builders/api_builder
 * @internal
 * @package
 *
 * @description
 * Clones the user API, attaches built-in helpers, and wires lifecycle utilities for
 * each Slothlet instance.
 *
 * @example
 * const builder = new ApiBuilder(slothlet);
 * const api = await builder.buildFinalAPI(userApi);
 */
// Node-only AsyncResource resolved in the platform module so node:async_hooks stays out of the
// browser graph (#123). AsyncResource.bind only captures ALS context under Node — in a browser
// (live context) bind is identity. loadJson reads package.json for the version (Node only).
import { internals as slothletTreeInternals } from "#helpers/slothlet-tree";
import { segmentsOf } from "#helpers/segments";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { isNode, AsyncResource, loadJson, util } from "#helpers/platform";
import { ComponentBase } from "#factories/component-base";
import { TYPE_STATES, isCallableValue, internals as unifiedWrapperInternals } from "#handlers/unified-wrapper";
import { DELIVERY_REASONS } from "#handlers/event-manager";
import { internals as framePlacementInternals } from "#handlers/frame-placement";
import { isSlothletProxy, internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import { ceilingMembers, combineCeilings, identityCeilings, internals as trustedRootInternals } from "#handlers/trusted-root";
import { getLanguage, t, translate, internals as translationsInternals } from "#i18n";
import { assertOptionKeys } from "#helpers/config-schema";
import { rulePathPattern } from "#handlers/permission-manager";
import { internals as instanceImportsInternals } from "#helpers/instance-imports";
import { copyForRun, recordOperation, recordRunStore, releaseRunWork, RUN_COPY, trackFlowStore, treeWrite } from "#helpers/flow-stores";
import { setViewMarker } from "#helpers/run-snapshot";
import { pinScopeToCurrentCaller, internals as callerPinningInternals } from "#helpers/caller-pinning";
import {
	ArrayMethods,
	Arrays,
	concatLists,
	copyList,
	filterList,
	FunctionMethods,
	listPush,
	listUnshift,
	Map,
	mapEntriesToArray,
	mapKeysToArray,
	mapList,
	MapMethods,
	Math,
	NativeProxy,
	NumberMethods,
	Objects,
	Promise,
	Reflect,
	RegExpMethods,
	Set,
	setFrom,
	SetMethods,
	settledWith,
	setToArray,
	setValues,
	splitText,
	String,
	StringMethods,
	Symbol,
	Symbols,
	URL,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { codeLabel, inheritsBuiltin, isLanguageNameDescriptor, isLanguagePrototype } from "#helpers/builtin-forms";

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { enrollFront, objectRoute, standsForData } = brandRecordInternals("lib/builders/api_builder");
const {
	resolveWrapper,
	metadataNodeOf,
	sameValue,
	selfModuleCeilings,
	selfModuleReader,
	selfRootView,
	selfView,
	registerFrameworkMember,
	selfFrameworkView,
	frameworkViewCaller,
	nodeBehind,
	nodeReport,
	unwrapSelfView,
	makeRunSelf,
	nodeAtPath
} = unifiedWrapperInternals("lib/builders/api_builder");
const { markCallerLocked } = callerPinningInternals("lib/builders/api_builder");
const { runtime_resumedCall } = framePlacementInternals("lib/builders/api_builder");
const { markSlothletProxy } = frameworkInternalsInternals("lib/builders/api_builder");
const { NAMESPACE_SHELLS: namespaceShells } = slothletTreeInternals("lib/builders/api_builder");
// A run's views of raw objects are slothlet's own, as its views of nodes are: handed on as they are wherever they go.
setViewMarker(markSlothletProxy);
const trustedRootOwn = trustedRootInternals("lib/builders/api_builder");
const { initI18n, setLanguage } = translationsInternals("lib/builders/api_builder");
const { moduleSelfForm } = instanceImportsInternals("lib/builders/api_builder");

/** The rule targets of `run` and of its member `run.self`. */
const RUN_TARGET = "slothlet.context.run";
const RUN_SELF_TARGET = "slothlet.context.run.self";

/**
 * The target a check of `target` is decided under for one caller. `run.self` is a path under `run`: a rule written for
 * it (one that matches `run.self` and not `run`) is judged beside the rules on `run` and the more specific wins, as for
 * any dotted target; with none for this caller, the rules on `run` decide it, so allowing or refusing `run` allows or
 * refuses `run.self` as well. A rule's target is matched by its path pattern, its level suffix left off, as the access
 * checks match it, and only a rule that decides calls counts.
 * @param {object} permissionManager - The instance's PermissionManager.
 * @param {string} target - The target being checked.
 * @param {string} callerPath - The caller's api path.
 * @returns {string} The target to decide under.
 * @private
 */
function ruleTargetFor(permissionManager, target, callerPath) {
	if (target !== RUN_SELF_TARGET) return target;
	return permissionManager.callRuleNamesBeyond(callerPath, RUN_SELF_TARGET, RUN_TARGET) ? target : RUN_TARGET;
}

/**
 * The view a `run.self()` / `scope({ self: true })` callback is handed: what module code's `self` resolves to in the
 * run. Opened by module code, that is the module's own `self`; opened by the host, the run's own `self`, which a write
 * through stays in the run under `isolation: "full"` and reaches the instance under `"partial"`, as a module's does.
 * Either way a write through the view is judged by who makes it, not by who was handed the view.
 * @param {object} slothlet - The instance.
 * @param {object} store - The run's store.
 * @param {object|null|undefined} identity - The caller identity of the code that opened the run.
 * @returns {object|Function} The view.
 * @private
 */
function runViewFor(slothlet, store, identity) {
	if (identity?.currentWrapper || identity?.unresolved) {
		const form = moduleSelfForm(slothlet.instanceID, identity.currentWrapper?.____slothletInternal?.filePath ?? null);
		if (form) return form;
	}
	return store.self;
}

/** The key `util.inspect` reads a custom hook from (the platform shim gives the same one in a browser). */
const INSPECT_KEY = Symbols.for("nodejs.util.inspect.custom");

/**
 * The inspect hooks the slothlet namespace put on its own objects.
 * @type {WeakSet<Function>}
 */
const NAMESPACE_INSPECT_HOOKS = new WeakSet();

/**
 * The key, in a value's route cache, of the route proxy that value is handed out as when it is reached as a prototype:
 * a function's own `prototype`, or what `Object.getPrototypeOf` answers for a namespace object. One per value and
 * instance, kept in the same cache as the value's other route proxies, so a prototype reached either way is the same
 * proxy (`Object.getPrototypeOf(new C()) === C.prototype`, `instanceof`).
 * @type {symbol}
 */
const PROTOTYPE_ROUTE = Symbol("slothlet.prototypeRoute");

/**
 * How many paths one caller's verdict record keeps before it starts over (see `rememberVerdict`).
 * @type {number}
 */
const VERDICT_MEMO_LIMIT = 4096;

/**
 * Root members the framework itself serves on the api, handed to module code as they are (#625).
 * @type {Set<string>}
 * @private
 */
const SELF_FRAMEWORK_ROOT_KEYS = setFrom(["slothlet", "shutdown", "destroy"]);

/**
 * The query options of `self.access` and `global.check.access`: reaching a target is calling and reading it, so both
 * have to be allowed (see the rule access levels in PermissionManager).
 * @type {Readonly<{operation: "access"}>}
 */
const ACCESS_QUERY = Objects.freeze({ operation: "access" });

/**
 * i18n translation helpers exposed on every Slothlet namespace.
 * @typedef {Object} I18nNamespace
 * @property {Function} init - Initialise the i18n system with options (the language is detected when none is given).
 * @property {{get: Function, set: Function}} language - `get()` returns the current locale; `set(lang)` switches it, returning a promise only where the load is asynchronous (a browser), so `await language.set(x)` works everywhere.
 * @property {Function} translate - Translate an error code with optional params.
 * @property {Function} t - Alias for translate.
 */

/**
 * Resolve a pathOrModuleId string to a dot-notation apiPath.
 *
 * @description
 * Checks whether the given string matches a moduleID recorded in `addHistory`.
 * If it does, returns the `apiPath` that was registered with it. Otherwise
 * returns the string as-is (treating it as a dot-notation path), consistent
 * with the resolution logic used by `api.reload()` and `api.remove()`.
 *
 * @param {object} slothlet - Slothlet instance
 * @param {string} pathOrModuleId - Dot-notation API path or a registered moduleID
 * @returns {string} Resolved dot-notation apiPath
 */
// --- API-RULES condition markers (see docs/API-RULES/API-BUILTIN-CONDITIONS.md) ---
// Rule 21 (B01): Reserved root keys protected (slothlet/shutdown/destroy) — ~L271 / ~L260
// Rule 21 (B02): slothlet.diag namespace gated by config.diagnostics — ~L3144
// Rule 21 (B03): api.add() locks caller collision options — ~L785
// Rule 21 (B04): versioning.remove unknown tag → no-op — ~L2678

function _resolvePathOrModuleId(slothlet, pathOrModuleId) {
	const history = slothlet.handlers?.apiManager?.state?.addHistory;
	// Without an ApiManager there is no add log, and the key is taken as a path.
	if (history) {
		let match = null;
		for (let i = history.length - 1; i >= 0; i--) {
			const entry = history[i];
			if (entry?.moduleID === pathOrModuleId) {
				match = entry;
				break;
			}
		}
		if (match) return match.apiPath;
	}
	return pathOrModuleId;
}

/**
 * The node a metadata call on a node acts on: a version dispatcher (`api.auth`) stands for the version it resolves to
 * for the caller, as any read through it does; any other node is itself.
 *
 * @param {object} slothlet - Slothlet instance.
 * @param {*} target - A function or node.
 * @returns {*} The node to act on.
 * @private
 * @example
 * _metadataNode(slothlet, api.auth); // api.v2.auth for a caller routed to v2
 */
function _metadataNode(slothlet, target) {
	const dispatcher = slothlet.handlers?.versionManager?.dispatcherOf?.(nodeBehind(target));
	return dispatcher ? (dispatcher.resolve() ?? target) : target;
}

/**
 * The api path of the node a metadata call on a node acts on, for the write check: a stand-in a lazy node handed out for
 * a member it had not loaded names that member's path, not its node's (#918).
 *
 * @param {*} target - A function or node.
 * @returns {string|null} The dotted api path, or null when the target is no node.
 * @private
 * @example
 * _metadataNodePath(api.calls.ping); // "calls.ping", whether calls has loaded or not
 */
function _metadataNodePath(target) {
	const node = metadataNodeOf(target);
	if (node === null) return null;
	const base = String(node.wrapper.____slothletInternal.apiPath);
	if (node.chain === null) return base;
	const tail = ArrayMethods.join(node.chain, ".");
	return base ? base + "." + tail : tail;
}

/**
 * The api path a metadata call names, or null when it names a function or node.
 *
 * @param {object} slothlet - Slothlet instance.
 * @param {*} target - A function or node, a dotted api path, a segment array, or a module id.
 * @returns {string|null} The dotted api path (a module id resolved to where it was added), or null for a function or node.
 * @throws {SlothletError} METADATA_TARGET_INVALID when the target is none of these.
 * @private
 * @example
 * _metadataTargetPath(slothlet, ["v1", "auth"]); // "v1.auth"
 */
function _metadataTargetPath(slothlet, target) {
	if (typeof target === "function" || (target !== null && typeof target === "object" && !Arrays.isArray(target))) return null;
	// An array-backed node is a node, not a segment array.
	if (Arrays.isArray(target) && resolveWrapper(nodeBehind(target)) !== null) return null;
	if (
		Arrays.isArray(target) &&
		target.length > 0 &&
		ArrayMethods.every(target, (segment) => typeof segment === "string" && segment !== "")
	) {
		return ArrayMethods.join(target, ".");
	}
	if (typeof target === "string" && target !== "") return _resolvePathOrModuleId(slothlet, target);
	throw new slothlet.SlothletError("METADATA_TARGET_INVALID", {
		target: Arrays.isArray(target) ? "array" : typeof target,
		expected: "function, node, api path or module id"
	});
}

/**
 * Run framework-internal teardown (the dispose path's routines and hooks) as the host (#529).
 *
 * @description
 * A module allowed to trigger teardown (for example `api.destroy()`) must not be refused halfway: the
 * teardown invokes the user's routine contributions and root hooks, whose own call gate would
 * otherwise see that module as the caller and apply the host-only rule on a default routine's root
 * path. Runs `fn` with no module caller when one is active; host-initiated teardown runs as is.
 *
 * @param {object} slothlet - Slothlet instance.
 * @param {Function} fn - The teardown body.
 * @returns {unknown} Whatever `fn` returns.
 * @private
 *
 * @example
 * await runTeardownAsHost(slothlet, () => slothlet._runShutdown());
 */
function runTeardownAsHost(slothlet, fn) {
	const contextManager = slothlet.contextManager;
	const identity = contextManager?.getCallerIdentity?.(slothlet.instanceID);
	if (!identity?.currentWrapper && !identity?.unresolved) return fn();
	return contextManager.runInContext(slothlet.instanceID, fn, null, [], null, true, true);
}

/**
 * The identity a `run()` / `scope()` store opened from the current flow carries (#597): the executing call's, unless
 * the code opening the scope was supplied to the running call by a call above it — then that supplier, with the
 * running call as its ceiling.
 *
 * The executing call's identity is the resolver's answer, not the store's own `currentWrapper` field: the field is
 * shared and restored in settle order, so once calls overlap it can be left naming a call that has already settled
 * (#591). A scope the host opens when no call is executing — after a module's deferred work restored the field out of
 * order — would otherwise carry that finished call's identity, and every run opened from it would answer as the
 * finished caller. The resolver is trusted wherever it resolved (a `null` answer is the host's, and stands); where it
 * could not resolve one at all — no context manager, or an identity it marks unresolved — the field is all there is,
 * as before.
 *
 * @param {object} slothlet - The instance.
 * @param {object} currentStore - The store the scope descends from.
 * @returns {{currentWrapper: object|null|undefined, currentCeiling: object|null, record: object|null}} The scope's identity,
 *   with the running call's record when the scope is that call's own.
 * @private
 */
function runtime_scopeIdentity(slothlet, currentStore) {
	const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	// The code opening the scope is held to a tie (#756): several calls of one file wait and the stack cannot say
	// which of them picked up to open it. Among the waiting calls, the frames place the resumed job's own leaf frame
	// — the one call of the tie that picked up (#1639): the scope is seeded with that call's identity, its own
	// ceiling included (the call's record's, held to the flow's starter), with the callers the frames place further
	// out. Never the tie's first candidate, which is only the order the calls started waiting put there, and would
	// tell the scope's callback as a pending leaf of its file (#1639); and never the definer of the opening code
	// alone, which a plain same-file call the resumed job makes can be another export's (#1639). Where zero or
	// several of the waiting calls are placed — or the frames tell nothing of the running instance's — the tie
	// answers as it did.
	if (identity?.tied) {
		const resumed = runtime_resumedCall(identity.tiedCalls ?? null, slothlet.contextManager?.runningInstanceID?.() ?? null);
		if (resumed) {
			return {
				currentWrapper: resumed.wrapper,
				currentCeiling: Reflect.apply(combineCeilings, undefined, concatLists([resumed.ceiling ?? null], resumed.callers)) ?? null,
				// The record stands for whatever call it is: the store reads it back with the seed's ceiling, not instead
				// of it (#1639), so code running inside the scope is told apart from the call's own by its definer (#597) —
				// code another module handed out through a global or a return included — and the ceiling the seed is held
				// to, the call's own held to the flow's starter and the callers, is never re-derived away.
				record: resumed.record && resumed.record.wrapper === resumed.wrapper ? resumed.record : null
			};
		}
	}
	if (identity?.ceiling) return { currentWrapper: identity.currentWrapper, currentCeiling: identity.ceiling, record: null };
	const resolved = identity !== undefined && identity !== null && !identity.unresolved;
	// The scope stays inside the running call: code that call was handed and runs inside the scope is still told
	// apart from the call's own (#597).
	const record = identity?.record ?? currentStore.record ?? null;
	const currentWrapper = resolved ? identity.currentWrapper : currentStore.currentWrapper;
	return {
		currentWrapper,
		currentCeiling: resolved ? (identity.ceiling ?? null) : (currentStore.currentCeiling ?? null),
		record: record && record.wrapper === currentWrapper ? record : null
	};
}

/**
 * The module ids an ownership decision is taken for (#597): the caller's, and — for code supplied to another
 * module's call — the module of every call of its ceiling as well, first. Any of them may be refused, so the
 * decision holds for all of them.
 *
 * @param {{currentWrapper?: object|null, ceiling?: object|ReadonlyArray<object>|null}|undefined} identity - The caller identity.
 * @returns {string|string[]|null} One module id, several (the ceiling's first), or `null` for the host.
 * @private
 */
function runtime_ownerModuleIDs(identity) {
	const supplier = identity?.currentWrapper?.____slothletInternal?.moduleID ?? null;
	const ids = new Set();
	for (let i = 0, ceilings = identityCeilings(identity); i < ceilings.length; i++) {
		const ceiling = ceilings[i];
		const moduleID = ceiling.____slothletInternal?.moduleID ?? null;
		if (moduleID !== null && moduleID !== supplier) SetMethods.add(ids, moduleID);
	}
	return SetMethods.size(ids) ? concatLists(setToArray(ids), [supplier]) : supplier;
}

/**
 * What a `run()` / `scope()` callback returned, taken up in the store it ran in (async runtime): a plain value and a
 * promise `await` settles by itself as they are, and anything else through a promise of slothlet's own resolved with it
 * there, so the `then` of a thenable runs in the run, as the callback's own code, and not wherever the caller awaits it.
 * A promise `await` settles by itself is an engine promise whose prototype is `Promise.prototype` with no `then` or
 * `constructor` of its own: `await` reads its `constructor`, and for any other calls its `then`. A `Promise` subclass
 * (whose `then` can be overridden) and a promise given a `then` or a `constructor` of its own are taken up in the run.
 * @param {*} value - What the callback returned.
 * @returns {*} The value, or a promise settled as the thenable settles.
 * @private
 */
function runtime_adoptInStore(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	if (
		util.types.isPromise(value) &&
		Reflect.getPrototypeOf(value) === Promise.prototype &&
		Objects.getOwnPropertyDescriptor(value, "then") === undefined &&
		Objects.getOwnPropertyDescriptor(value, "constructor") === undefined
	)
		return value;
	return settledWith(value);
}

/**
 * Describe a value's shape for a `scope()`/`run()` validation error's `received` context field.
 *
 * @description
 * A bare `typeof` is unhelpful for the shapes callers most often get wrong for `protect`/`owners`:
 * both an array and an array holding a non-string entry report as `"object"`, giving no hint about
 * what's actually wrong. This produces a more actionable descriptor for those shapes while leaving
 * every other `typeof` result (e.g. `"string"`, `"number"`, `"undefined"`) unchanged.
 *
 * @param {*} value - The value being described (e.g. the raw `protect` or `owners` option).
 * @returns {string} `"array"` for a clean array, `"array with non-string entry (<type> at index <n>)"`
 *   for an array whose first non-string element is at index `n`, or `typeof value` otherwise.
 */
function describeScopeReceived(value) {
	if (Arrays.isArray(value)) {
		const badIndex = ArrayMethods.findIndex(value, (entry) => typeof entry !== "string");
		if (badIndex !== -1) {
			return `array with non-string entry (${typeof value[badIndex]} at index ${badIndex})`;
		}
		return "array";
	}
	return typeof value;
}

/**
 * Refuse a context read or write on an instance that has shut down (#1063): its context went with the shutdown, so
 * `get` and `set` throw, on both runtimes and through a reference taken before the shutdown, the way a closed handle
 * does. A restart gives the instance a context again.
 * @param {object} slothlet - The instance.
 * @param {string} method - `"get"` or `"set"`.
 * @returns {void}
 * @throws {SlothletError} INSTANCE_SHUT_DOWN once the instance has shut down.
 * @private
 */
function refuseShutDownContext(slothlet, method) {
	if (slothlet.____ended === true) throw new slothlet.SlothletError("INSTANCE_SHUT_DOWN", { operation: ["slothlet", "context", method] });
}

/**
 * Resolve the folder (or folders) an add names against where the add was asked for, as the build would (#597): resolved
 * here, before the build runs, the build and the folders told apart from the host's code are the same absolute paths.
 * Anything not a non-empty string path — inline content, or what the build rejects — is passed on as it is.
 * @param {object} slothlet - The instance.
 * @param {*} folderPath - What the add was given.
 * @returns {*} The folder resolved, the folders resolved, or what was given.
 * @private
 */
function runtime_resolveAddFolder(slothlet, folderPath) {
	const resolver = slothlet.helpers?.resolver;
	if (!resolver || slothlet.envTarget === "browser") return folderPath;
	const resolve = (entry) => (typeof entry === "string" && entry ? resolver.resolvePathFromCaller(entry) : entry);
	return Arrays.isArray(folderPath) ? mapList(folderPath, resolve) : resolve(folderPath);
}

/**
 * The `api.add` options the instance's collision policy locks (see `config.api.collision.override`), by the internal
 * name the build reads, with the option name a caller writes.
 * @type {ReadonlyArray<[string, string]>}
 * @private
 */
const LOCKED_ADD_OPTIONS = Objects.freeze([
	["collisionMode", "collision.mode"],
	["mutateExisting", "collision.mutate"],
	["recordHistory", "replay"]
]);

/**
 * The collision modes `api.add` takes, the same ones the instance's `api.collision.mode` config takes.
 * @type {ReadonlyArray<string>}
 * @private
 */
const ADD_COLLISION_MODES = Objects.freeze(["skip", "warn", "replace", "merge", "merge-replace", "error"]);

/**
 * Read a per-call `collision.mode` the way the instance config reads its own: any case, one of the known modes. An
 * unknown mode would match none of the build's collision branches and replace the existing node, so it is refused.
 * @param {object} slothlet - The instance.
 * @param {*} mode - The mode as given.
 * @returns {string} The mode, lowercased.
 * @throws {SlothletError} INVALID_ARGUMENT when the mode is not a string naming a known mode.
 * @private
 */
function runtime_addCollisionMode(slothlet, mode) {
	const normalized = typeof mode === "string" ? StringMethods.toLowerCase(mode) : null;
	if (normalized === null || !ArrayMethods.includes(ADD_COLLISION_MODES, normalized)) {
		throw new slothlet.SlothletError("INVALID_ARGUMENT", {
			argument: "options.collision.mode",
			expected: ArrayMethods.join(ADD_COLLISION_MODES, " | "),
			received: typeof mode === "string" ? `"${mode}"` : mode === null ? "null" : typeof mode
		});
	}
	return normalized;
}

/**
 * Read `api.add`'s options into the shape the build takes. The `{ exports, ...options }` inline form gives its sibling
 * keys as options (an explicit options key wins); every key is checked against the method's schema first, so a key
 * `api.add` does not take is refused rather than ignored. `collision` (or a bare mode string), `id`, `replay` and
 * `version` become the build's `collisionMode` / `forceOverwrite` / `mutateExisting`, `moduleID`, `recordHistory` and
 * version config.
 * @param {object} slothlet - The instance.
 * @param {*} source - What the add mounts.
 * @param {*} options - The options as given.
 * @returns {{ source: *, options: object, versionConfig: object|null }} The content to mount, the build's options and
 *   the version config (`null` when no `version` is given).
 * @throws {SlothletError} INVALID_CONFIG_UNKNOWN_KEY for a key `api.add` does not take; INVALID_ARGUMENT for an options,
 *   `collision` or `version` value that is not an object, or a `collision.mode` that is not a known mode.
 * @private
 */
function runtime_readAddOptions(slothlet, source, options) {
	const objectArgument = (value, argument) => {
		if (value === null || typeof value !== "object" || Arrays.isArray(value)) {
			throw new slothlet.SlothletError("INVALID_ARGUMENT", {
				argument,
				expected: "object",
				received: value === null ? "null" : Arrays.isArray(value) ? "array" : typeof value
			});
		}
	};
	const given = options == null ? {} : options;
	objectArgument(given, "options");
	assertOptionKeys(given, "slothlet.api.add");
	let content = source;
	let merged = given;
	if (source && typeof source === "object" && !Arrays.isArray(source) && Objects.hasOwn(source, "exports")) {
		const sibling = { ...source };
		delete sibling.exports;
		assertOptionKeys(sibling, "slothlet.api.add");
		content = { exports: source.exports };
		merged = { ...sibling, ...given };
	}
	const { collision, id, replay, version, ...rest } = merged;
	const read = rest;
	if (collision !== undefined) {
		const group = typeof collision === "string" ? { mode: collision } : collision;
		objectArgument(group, "options.collision");
		if (group.mode !== undefined) read.collisionMode = runtime_addCollisionMode(slothlet, group.mode);
		if (group.force !== undefined) read.forceOverwrite = group.force;
		if (group.mutate !== undefined) read.mutateExisting = group.mutate;
	}
	if (id !== undefined) read.moduleID = id;
	if (replay !== undefined) read.recordHistory = replay;
	let versionConfig = null;
	if (version != null) {
		objectArgument(version, "options.version");
		versionConfig = { version: version.tag };
		if (version.default !== undefined) versionConfig.default = version.default;
		if (version.metadata !== undefined) versionConfig.metadata = version.metadata;
	}
	// `permissions` is `{ allow: [...], deny: [...] }`: any other shape would be ignored, so the rules it was meant to
	// register would silently not apply. Read by descriptor, so no getter runs here; an accessor is refused where the
	// option is read.
	if (read.permissions != null) {
		objectArgument(read.permissions, "options.permissions");
		for (let ofIndex = 0, ofList = ["allow", "deny"]; ofIndex < ofList.length; ofIndex++) {
			const effect = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(read.permissions, effect);
			if (descriptor && "value" in descriptor && descriptor.value !== undefined && !Arrays.isArray(descriptor.value)) {
				const value = descriptor.value;
				throw new slothlet.SlothletError("INVALID_ARGUMENT", {
					argument: `options.permissions.${effect}`,
					expected: "array",
					received: value === null ? "null" : typeof value
				});
			}
		}
	}
	return { source: content, options: read, versionConfig };
}

/**
 * Run work that builds modules — an add or a reload — as no module's code (#597): what runs while modules are built
 * (their top level, and their exports' getters and Proxy traps as slothlet reads them) is the code being built, never
 * the code of a module that asked for the build. Outside any module's call it runs as it is.
 * @param {object} slothlet - The instance.
 * @param {function(): Promise<*>} build - The work.
 * @param {*} [folderPath] - The folder (or folders) being added, whose code is the instance's while it is built.
 * @returns {Promise<*>} What it resolves to.
 * @private
 */
function runtime_buildAsNoModule(slothlet, build, folderPath) {
	const contextManager = slothlet.contextManager;
	const roots = filterList(Arrays.isArray(folderPath) ? folderPath : [folderPath], (root) => typeof root === "string" && root);
	return contextManager?.runUnattributed ? contextManager.runUnattributed(slothlet.instanceID, build, { slothlet, roots }) : build();
}

/**
 * A function calling one method of one of the instance's handlers, the handler read when it is called: the one the
 * calling code answers from (a `run()` / `scope()` answers from its own copy of the handlers it changed). Named
 * `bound <method>`, as a bound method is.
 * @param {object} slothlet - The instance.
 * @param {string} key - The handler's name in `slothlet.handlers`.
 * @param {string} method - The method.
 * @returns {Function} The function.
 * @private
 */
function handlerMethod(slothlet, key, method) {
	const call = function (...args) {
		const handler = slothlet.handlers[key];
		return Reflect.apply(handler[method], handler, args);
	};
	Objects.defineProperty(call, "name", { __proto__: null, value: `bound ${method}`, configurable: true });
	return call;
}

/**
 * A target for the Proxy a module's view of a slothlet function is (#597), of the same kind as the function: a plain
 * function when it has its own `prototype` and can be constructed, a generator function when it has one and can't be
 * (a generator), a bound one — constructible, with no `prototype` — when it can be constructed without one, and an
 * arrow function otherwise. What a Proxy reports about its target's fixed members
 * (`prototype`) and constructibility then agrees with the function's own.
 * @param {Function} fn - The function captured.
 * @returns {Function} An empty function of its kind.
 * @private
 *
 * @example
 * runtime_captureShell(async () => {}); // an arrow function
 */
function runtime_captureShell(fn) {
	let constructible = true;
	try {
		// A construct trap answers without running or reading the function: `new` refuses a target that cannot be constructed.
		new new NativeProxy(fn, { construct: () => ({}) })();
	} catch {
		constructible = false;
	}
	// A generator function has its own `prototype` and can't be constructed (`class X extends gen {}` throws), as its shell.
	if (Objects.hasOwn(fn, "prototype"))
		return constructible ? function slothlet_capturedFunction() {} : function* slothlet_capturedFunction() {};
	if (constructible) return FunctionMethods.bind(function slothlet_capturedFunction() {}, null);
	return () => {};
}

/**
 * The prototype every async function inherits (`AsyncFunction.prototype`).
 * @type {object}
 * @private
 */
const ASYNC_FUNCTION_PROTOTYPE = Reflect.getPrototypeOf(async function () {});

/**
 * The target a namespace route proxy is over: an empty value of the same kind as the namespace value it stands for, so
 * the engine checks the proxy's answers against the shell and nothing behind the proxy is the namespace value. An
 * array's shell is an array and a function's a function of the same kind (see {@link runtime_captureShell}; an async
 * function's is async), with the value's prototype and its own `name` and `length`, so `Array.isArray`, `typeof`,
 * constructing and a formatter's reading of a function answer as for the value.
 * @param {object|Function} value - The namespace value.
 * @returns {object|Function} The shell.
 * @private
 * @example
 * runtime_routeShell([1]); // []
 */
function runtime_routeShell(value) {
	let shell;
	if (typeof value === "function") {
		shell =
			!Objects.hasOwn(value, "prototype") && Reflect.getPrototypeOf(value) === ASYNC_FUNCTION_PROTOTYPE
				? async function slothlet_namespaceFunction() {}
				: runtime_captureShell(value);
		for (let ofIndex = 0, ofList = ["name", "length"]; ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(value, key);
			if (descriptor !== undefined && "value" in descriptor) {
				Reflect.defineProperty(shell, key, { __proto__: null, ...descriptor, configurable: true });
			}
		}
	} else {
		shell = Arrays.isArray(value) ? [] : {};
	}
	Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(value));
	return shell;
}

/**
 * Builds final API with built-in methods attached
 * @class ApiBuilder
 * @extends ComponentBase
 * @package
 *
 * @description
 * Class-based builder for final API construction with built-in namespace attachment.
 * Extends ComponentBase for common Slothlet property access.
 *
 * @example
 * const builder = new ApiBuilder(slothlet);
 * const api = await builder.buildFinalAPI(userApi);
 */
export class ApiBuilder extends ComponentBase {
	static slothletProperty = "apiBuilder";

	/**
	 * Create an ApiBuilder instance.
	 * @param {object} slothlet - Slothlet class instance.
	 * @package
	 *
	 * @description
	 * Creates ApiBuilder with ComponentBase support for config, debug, instanceID access.
	 */
	constructor(slothlet) {
		super(slothlet);
	}

	/**
	 * Build final API with built-in methods attached
	 * @param {Object} userApi - User API object from mode builder
	 * @returns {Promise<Object>} Final API with built-ins attached
	 * @public
	 */
	async buildFinalAPI(userApi) {
		this.slothlet.debug("api", {
			key: "DEBUG_MODE_BUILD_FINAL_API_CALLED",
			diagnostics: this.____config.diagnostics,
			userApiKeys: Objects.keys(userApi)
		});

		// No clone needed - all exports are already instance-specific UnifiedWrapper proxies
		// Mode builders return wrapped APIs where each wrapper has its own ____impl storage
		// Mutating userApi in place to add builtins is safe and eliminates unnecessary object allocation

		// Strip any previously-attached slothlet builtins from userApi before checking for user hooks.
		// When the API root is a function module (e.g. a root-function.mjs default export), the mode
		// builder may return the SAME function object on successive calls if the ESM module cache is
		// not busted (e.g. an `instance: "keep"` reload keeps the same instanceID query param, so Node's ESM
		// loader serves the cached module). That function still carries shutdown/slothlet/destroy from
		// the previous buildFinalAPI invocation. Without stripping them we'd mistake our own builtins
		// for user-provided lifecycle hooks, creating infinite recursion in createShutdownFunction.
		//
		// IMPORTANT: Only strip the property if its current value IS the exact function reference we
		// previously attached (saved on this.slothlet._ownBuiltins). This prevents incorrectly
		// discarding a user-exported shutdown/destroy function that was fresh-assigned by
		// applyRootContributor's Object.assign() just before buildFinalAPI was called.
		if (this.slothlet._ownBuiltins) {
			for (let ofIndex = 0, ofList = Objects.entries(this.slothlet._ownBuiltins); ofIndex < ofList.length; ofIndex++) {
				const ofEntry = ofList[ofIndex],
					key = ofEntry[0],
					ref = ofEntry[1];
				if (ref && Objects.hasOwn(userApi, key) && userApi[key] === ref) {
					try {
						delete userApi[key];
					} catch (_) {
						// Non-configurable - shouldn't happen since attachBuiltins uses configurable:true
					}
				}
			}
		}

		// Save user's shutdown/destroy functions if they exist (to call them during lifecycle)
		// Store these on the instance so they can be updated during add/remove API operations
		this.slothlet.userHooks = {
			shutdown: typeof userApi.shutdown === "function" ? userApi.shutdown : null,
			destroy: typeof userApi.destroy === "function" ? userApi.destroy : null
		};
		// The api's `shutdown` / `destroy` are the lifecycle methods, so a user module at either root name
		// is held here off the api surface and loads only when the lifecycle calls it. Loading the api can
		// never reach it, so a lazy one must not count toward the materialization total, or remaining
		// never reaches 0 and materialize.wait() never resolves (#588). It is parked, not discarded, so a load
		// that still reaches it (in the background, or at shutdown) parks the wrappers it makes too (#585 review).
		for (let ofIndex = 0, ofList = Objects.values(this.slothlet.userHooks); ofIndex < ofList.length; ofIndex++) {
			const hook = ofList[ofIndex];
			const hookWrapper = resolveWrapper(hook);
			if (!hookWrapper) continue;
			hookWrapper.___trackLazyLoad("park");
			hookWrapper.___parkChildren();
		}

		// Warn if user has 'slothlet' property (reserved namespace)
		if (userApi.slothlet) {
			// The warning prints unless the instance is silent (decided inside the warning, #838); the impl:warning
			// event below is additive and fires regardless of `silent` (#148).
			new this.SlothletWarning("WARNING_RESERVED_PROPERTY_CONFLICT", { properties: "slothlet" });
			// Also surface as an init-time impl:warning so construction-time `lifecycle` subscribers
			// observe non-throwing diagnostics raised during cold-start buildAPI (#148).
			await this.emitImplDiagnostic("warning", {
				apiPath: "slothlet",
				code: "WARNING_RESERVED_PROPERTY_CONFLICT",
				context: { properties: "slothlet" },
				source: "buildAPI"
			});
		}

		// Create slothlet namespace with all built-in methods
		const slothletNamespace = await this.createSlothletNamespace(userApi);

		this.slothlet.debug("api", {
			key: "DEBUG_MODE_SLOTHLET_NAMESPACE_CREATED",
			namespaceKeys: Objects.keys(slothletNamespace),
			hasDiag: !!slothletNamespace.diag
		});

		// Create root-level convenience methods (use getters for dynamic user hooks)
		const shutdownFn = this.createShutdownFunction();

		// Attach built-ins to API in place (except destroy which needs api reference)
		this.attachBuiltins(userApi, {
			slothlet: slothletNamespace,
			shutdown: shutdownFn,
			destroy: null
		});

		this.slothlet.debug("api", {
			key: "DEBUG_MODE_BUILT_INS_ATTACHED",
			userApiKeys: Objects.keys(userApi),
			hasSlothlet: !!userApi.slothlet,
			hasDiag: !!userApi.slothlet?.diag
		});

		// Now create destroy with dynamic user hooks
		const destroyWithApi = this.createDestroyFunction(userApi);
		Objects.defineProperty(userApi, "destroy", {
			__proto__: null,
			value: destroyWithApi,
			enumerable: true,
			writable: false,
			configurable: true
		});

		// Save references to our own builtin functions so the next buildFinalAPI call
		// (e.g. on an `instance: "keep"` reload) can distinguish them from user-exported functions.
		this.slothlet._ownBuiltins = {
			shutdown: shutdownFn,
			slothlet: slothletNamespace,
			destroy: destroyWithApi
		};
		// Module code reads these through `self` as views that run as the module (#625).
		for (let ofIndex = 0, ofList = Objects.entries(this.slothlet._ownBuiltins); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				name = ofEntry[0],
				member = ofEntry[1];
			registerFrameworkMember(member, this.slothlet, name);
		}

		return userApi;
	}

	/**
	 * @param {object} userApi - User API object (for diagnostics).
	 * @returns {Promise<object>} Slothlet namespace object.
	 * @private
	 *
	 * @description
	 * Builds the slothlet namespace with version metadata, API controls, and lifecycle
	 * helpers for the current instance.
	 *
	 * @example
	 * const namespace = await this.createSlothletNamespace(api);
	 */
	async createSlothletNamespace(userApi) {
		const slothlet = this.slothlet;
		const config = this.____config;

		/**
		 * Enforce permission checks for built-in plain-object methods under `api.slothlet.*`.
		 * These methods bypass UnifiedWrapper.applyTrap and must perform explicit checks.
		 *
		 * @param {string} named - Synthetic target path used for rule matching (`slothlet.context.run.self` is decided
		 *   under the rules on `slothlet.context.run` unless a rule names `run.self` itself, see {@link ruleTargetFor}).
		 * @param {object|null} [knownIdentity] - The caller, when a listing resolved it once; resolved here otherwise.
		 * @returns {object|null|undefined} The module identity the access was allowed for (#597), or null/undefined
		 *   for the host.
		 * @throws {SlothletError} When the current caller is denied access to `named`.
		 * @example
		 * enforceInternalPermission("slothlet.permissions.rules.add");
		 */
		/**
		 * Allowed read verdicts of the namespace's checks, by caller wrapper: for the permission manager and its rule epoch
		 * they were made under, the paths allowed. A rule added or removed, or the system switched (`ruleEpoch` changes),
		 * starts the record over, so a rule a getter adds in the middle of a listing is answered fresh.
		 * @type {WeakMap<object, { pm: object, epoch: number, allowed: Set<string> }>}
		 */
		const internalVerdicts = new WeakMap();

		/**
		 * Traversal verdicts of {@link canTraverseInternalNamespace}, kept the same way as {@link internalVerdicts}: both
		 * answers, since the read it opens was checked (and a denial audited) before it is asked.
		 * @type {WeakMap<object, { pm: object, epoch: number, allowed: Map<string, boolean> }>}
		 */
		const traversalVerdicts = new WeakMap();

		/**
		 * Keep a verdict for a caller, starting its record over when the manager or its rule epoch changed.
		 * @param {WeakMap<object, object>} store - {@link internalVerdicts} or {@link traversalVerdicts}.
		 * @param {object} callerWrapper - The caller.
		 * @param {object} permissionManager - The manager the verdict was made under.
		 * @param {string} named - The path.
		 * @param {boolean} verdict - The verdict.
		 * @returns {void}
		 */
		const rememberVerdict = (store, callerWrapper, permissionManager, named, verdict) => {
			let memo = WeakMapMethods.get(store, callerWrapper);
			// Bounded: a record that reached VERDICT_MEMO_LIMIT paths starts over, so code walking a cyclic host object along
			// ever longer paths can't grow it for the life of the instance. Starting over only costs the checks again.
			const full =
				memo !== undefined &&
				(store === internalVerdicts ? SetMethods.size(memo.allowed) : MapMethods.size(memo.allowed)) >= VERDICT_MEMO_LIMIT;
			if (full || memo === undefined || memo.pm !== permissionManager || memo.epoch !== permissionManager.ruleEpoch) {
				memo = { pm: permissionManager, epoch: permissionManager.ruleEpoch, allowed: store === internalVerdicts ? new Set() : new Map() };
				WeakMapMethods.set(store, callerWrapper, memo);
			}
			if (store === internalVerdicts) SetMethods.add(memo.allowed, named);
			else MapMethods.set(memo.allowed, named, verdict);
		};

		const enforceInternalPermission = (named, knownIdentity) => {
			let targetPath = named;
			const ctx = slothlet.contextManager?.tryGetContext?.(slothlet.instanceID);
			// Identity via the context manager, not off the store: under the live runtime
			// `currentWrapper` is one field shared by every in-flight call, so a call resuming from an
			// `await` would read whichever module entered last and inherit its rights — here, on the
			// high-privilege `slothlet.*` surface. A listing resolves it once for all the members it checks (see ownKeys):
			// no code of the caller's runs between those checks, so it is the same identity for each.
			const identity = knownIdentity !== undefined ? knownIdentity : slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
			// Ambiguous and unattributable: deny rather than fall through to the host exemption below.
			// Same AMBIGUOUS signal as the other enforcement points; see context-live. Refusing here is
			// what keeps the internal namespace closed to a caller that cannot be attributed.
			if (identity?.unresolved) {
				throw new slothlet.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf(targetPath) });
			}
			const callerWrapper = identity?.currentWrapper;
			if (!callerWrapper) return null;
			// Code of a module that is gone reaches none of the framework's surface, permissions on or off (#625): what it
			// could register there (a hook, a listener, a subscriber) would outlive it.
			if (slothlet.handlers.apiManager.isRemovedCaller(callerWrapper)) {
				throw new slothlet.SlothletError("PERMISSION_DENIED", {
					caller: String(callerWrapper.____slothletInternal.apiPath ?? ""),
					target: segmentsOf(targetPath)
				});
			}

			const permissionManager = slothlet.handlers?.permissionManager;
			if (!permissionManager?.enforceAccess) {
				throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
			}

			// Defensive reads of the caller's record and context: every wrapper the framework builds carries its apiPath
			// and the leaves that get here their filePath, and every call store has a context, so the fallbacks only
			// guard a malformed record. The suite builds no such caller.
			/* v8 ignore start */
			const callerPath = callerWrapper.____slothletInternal?.apiPath ?? "";
			const callerFilePath = callerWrapper.____slothletInternal?.filePath ?? null;
			// ctx.context carries per-request values from context.run(); when no active
			// context scope exists, it can be null/undefined and falls back to null.
			const runtimeContext = ctx?.context ?? null;
			/* v8 ignore stop */

			// An allowed verdict kept for this caller and path (see internalVerdicts): reused while the manager's rule epoch
			// stands, and only while its verdicts don't depend on the call (no condition, principal or verbose audit) and the
			// caller runs under no ceiling. A denial is never kept, so its audit event fires each time.
			const memoizable = identityCeilings(identity).length === 0 && permissionManager.isVerdictMemoizable?.() === true;
			if (memoizable) {
				const memo = WeakMapMethods.get(internalVerdicts, callerWrapper);
				if (
					memo !== undefined &&
					memo.pm === permissionManager &&
					memo.epoch === permissionManager.ruleEpoch &&
					SetMethods.has(memo.allowed, named)
				)
					return identity;
			}

			targetPath = ruleTargetFor(permissionManager, named, callerPath);
			if (!permissionManager.enforceAccess(callerPath, targetPath, callerFilePath, null, runtimeContext)) {
				throw new slothlet.SlothletError("PERMISSION_DENIED", {
					caller: callerPath,
					target: segmentsOf(targetPath)
				});
			}
			// Code a caller supplied to another call: every call of its ceiling has to be allowed as well (#597).
			for (let i = 0, ceilings = identityCeilings(identity); i < ceilings.length; i++) {
				const ceiling = ceilings[i];
				// A ceiling that isn't a genuine wrapper is refused just below; the fallbacks keep that check reachable for
				// one with no internal record. A genuine ceiling always has both fields; the suite builds no forged ceiling
				// that gets this far.
				/* v8 ignore start */
				const ceilingPath = ceiling.____slothletInternal?.apiPath ?? "";
				const ceilingFilePath = ceiling.____slothletInternal?.filePath ?? null;
				/* v8 ignore stop */
				const ceilingTarget = ruleTargetFor(permissionManager, named, ceilingPath);
				if (
					!WeakSetMethods.has(trustedRootOwn.genuineWrappers, ceiling) ||
					!permissionManager.enforceAccess(ceilingPath, ceilingTarget, ceilingFilePath, null, runtimeContext)
				) {
					throw new slothlet.SlothletError("PERMISSION_DENIED", { caller: ceilingPath, target: segmentsOf(ceilingTarget) });
				}
			}
			if (memoizable) rememberVerdict(internalVerdicts, callerWrapper, permissionManager, named, true);
			return identity;
		};

		// The root routine entry points (`api.shutdown()`, a default routine's root cascade) live outside
		// the `slothlet.*` route proxy, so they check their permission target through this same enforcer
		// at entry (#529). Re-set on every load, alongside the namespace it belongs to.
		slothlet._enforceInternalPermission = enforceInternalPermission;

		/**
		 * Determine whether a denied namespace read can be traversed because an allow rule
		 * for the same caller explicitly targets a deeper descendant under that namespace.
		 *
		 * @param {string} targetPath - Namespace route that was denied (e.g. "slothlet.permissions").
		 * @param {object|null} [knownIdentity] - The caller, when a listing resolved it once; resolved here otherwise.
		 * @returns {boolean} True when traversal should be permitted to reach gated descendants.
		 * @example
		 * canTraverseInternalNamespace("slothlet.permissions");
		 */
		const canTraverseInternalNamespace = (targetPath, knownIdentity) => {
			const ctx = slothlet.contextManager?.tryGetContext?.(slothlet.instanceID);
			// Per-flow identity, for the same reason as enforceInternalPermission above (a listing passes the one it resolved).
			const identity = knownIdentity !== undefined ? knownIdentity : slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
			// Unattributable under concurrency — refuse the traversal rather than guess.
			if (identity?.unresolved) return false;
			const callerWrapper = identity?.currentWrapper;
			// Unreachable: every call site runs after enforceInternalPermission threw for the same read, which it does
			// only for a caller wrapper (an unresolved identity returned false above). Kept as a guard.
			/* v8 ignore if */
			if (!callerWrapper) return false;
			if (slothlet.handlers.apiManager.isRemovedCaller(callerWrapper)) return false;

			const permissionManager = slothlet.handlers?.permissionManager;
			// A PermissionManager without these methods can't open a refused read.
			if (!permissionManager?.getRulesForCaller || !permissionManager?.checkAccess) {
				return false;
			}

			// Kept as the read verdicts are (see internalVerdicts): for a caller under no ceiling, while the manager's verdicts
			// don't depend on the call, for its rule epoch.
			const ceilings = identityCeilings(identity);
			const memoizable = ceilings.length === 0 && permissionManager.isVerdictMemoizable?.() === true;
			if (memoizable) {
				const memo = WeakMapMethods.get(traversalVerdicts, callerWrapper);
				if (memo !== undefined && memo.pm === permissionManager && memo.epoch === permissionManager.ruleEpoch) {
					const kept = MapMethods.get(memo.allowed, targetPath);
					if (kept !== undefined) return kept;
				}
			}
			// Code supplied to another module's call traverses only where every call of its ceiling may as well (#597).
			const verdict =
				canTraverseAs(targetPath, callerWrapper, ctx, permissionManager) &&
				ArrayMethods.every(ceilings, (ceiling) => canTraverseAs(targetPath, ceiling, ctx, permissionManager));
			if (memoizable) rememberVerdict(traversalVerdicts, callerWrapper, permissionManager, targetPath, verdict);
			return verdict;
		};

		/**
		 * Whether one caller's rules may reach a descendant of a denied internal namespace — the check behind
		 * {@link canTraverseInternalNamespace}.
		 *
		 * @param {string} targetPath - Namespace route that was denied.
		 * @param {object} callerWrapper - The caller to check.
		 * @param {object|null|undefined} ctx - The caller's context store.
		 * @param {object} permissionManager - The instance's PermissionManager.
		 * @returns {boolean} True when traversal should be permitted for this caller.
		 * @private
		 */
		const canTraverseAs = (targetPath, callerWrapper, ctx, permissionManager) => {
			// Defensive reads, as in enforceInternalPermission: the caller here is the current wrapper or one of its
			// ceilings, whose record always carries apiPath and filePath, so the fallbacks only guard a malformed record
			// (a forged ceiling, refused by the caller of this helper). The suite builds no such caller.
			/* v8 ignore start */
			const callerPath = callerWrapper.____slothletInternal?.apiPath ?? "";
			const callerFilePath = callerWrapper.____slothletInternal?.filePath ?? null;
			// ctx.context carries per-request values from context.run(); when no active
			// context scope exists, it can be null/undefined and falls back to null.
			const runtimeContext = ctx?.context ?? null;
			/* v8 ignore stop */
			const callerRules = permissionManager.getRulesForCaller(callerPath);

			const conditionMatches = (condition) =>
				typeof permissionManager.matchesCondition === "function" ? permissionManager.matchesCondition(condition, runtimeContext) : false;

			const prefix = `${targetPath}.`;
			for (let i = 0; i < callerRules.length; i++) {
				const rule = callerRules[i];
				if (!rule || rule.effect !== "allow" || typeof rule.target !== "string") continue;
				// Matched by its path pattern, its level or hook suffix left off, as the access checks match it.
				const pattern = rulePathPattern(rule.target);

				const couldMatchDescendant = StringMethods.startsWith(pattern, prefix) || pattern === "**" || pattern === "*";
				if (!couldMatchDescendant) continue;

				if (StringMethods.startsWith(pattern, prefix) && conditionMatches(rule.condition)) {
					return true;
				}

				const probePaths = [`${targetPath}.__probe__`];
				if (StringMethods.startsWith(pattern, prefix)) {
					const suffix = StringMethods.slice(pattern, prefix.length);
					const firstSegment = splitText(suffix, ".")[0];
					if (firstSegment && !(RegExpMethods.exec(/[*!?{}]/u, firstSegment) !== null)) {
						listUnshift(probePaths, `${targetPath}.${firstSegment}`);
						listPush(probePaths, `${targetPath}.${firstSegment}.__probe__`);
					}
				}

				for (let ofIndex = 0, ofList = probePaths; ofIndex < ofList.length; ofIndex++) {
					const probePath = ofList[ofIndex];
					if (
						permissionManager.checkAccess(callerPath, probePath, callerFilePath, null, runtimeContext, {
							useCache: false
						})
					) {
						return true;
					}
				}
			}

			return false;
		};

		/**
		 * Functions of the namespace as each module read them (#597), by function, reading module and ceiling: one per
		 * reader, so `self.slothlet.event.on === self.slothlet.event.on` holds within a module.
		 * @type {WeakMap<Function, WeakMap<object, WeakMap<object, Function>>>}
		 */
		const capturedRouteFunctions = new WeakMap();

		/**
		 * The value each route proxy {@link createInternalRouteProxy} built is over.
		 * @type {WeakMap<object, object>}
		 */
		const routeProxyTargets = new WeakMap();

		/**
		 * Every function {@link captureRouteFunction} built.
		 * @type {WeakSet<Function>}
		 */
		const capturedRouteFunctionSet = new WeakSet();

		/**
		 * The function a module reads out of the slothlet namespace, kept as that module's (#597).
		 *
		 * A slothlet function decides from who is calling it: `event.on` and `hook.on` whose subscription it makes,
		 * `principal.register` whose principal, `scope` whose scope. Handed to another module — bound to its arguments,
		 * say — and called there, it would decide as that module, which could then be made to subscribe, hook or
		 * register what the reader may not. The function a module reads therefore runs as that module: its identity
		 * when it read it, with whoever is calling it now as a ceiling as well, so it can never do more than either.
		 * Called by the module that read it, as it normally is, it runs exactly as before.
		 *
		 * The host reads functions as they are. Properties read off a captured function are read as the module
		 * reading them, so `pin.caller` taken from a captured `pin` is captured too.
		 *
		 * @param {*} value - A value the namespace proxy is returning.
		 * @param {object|null|undefined} identity - Who read it.
		 * @returns {*} The value, or the reader's function.
		 */
		const captureRouteFunction = (value, identity) => {
			const reader = identity?.currentWrapper;
			if (typeof value !== "function" || !reader || WeakSetMethods.has(capturedRouteFunctionSet, value)) return value;
			const readerCeiling = Reflect.apply(combineCeilings, undefined, identityCeilings(identity));
			let byReader = WeakMapMethods.get(capturedRouteFunctions, value);
			if (!byReader) WeakMapMethods.set(capturedRouteFunctions, value, (byReader = new WeakMap()));
			let byCeiling = WeakMapMethods.get(byReader, reader);
			if (!byCeiling) WeakMapMethods.set(byReader, reader, (byCeiling = new WeakMap()));
			const existing = WeakMapMethods.get(byCeiling, readerCeiling ?? reader);
			if (existing) return existing;
			const readerCalls = ceilingMembers(readerCeiling);
			const callerWrapper = identity.callerWrapper ?? null;
			const callerCeiling = identity.callerCeiling ?? null;
			const liveIdentity = () => slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
			// Run `invoke` as the reader, under whoever is calling now as well — or, for the reader calling it itself under no
			// ceiling it did not already have, as it always ran.
			const asReader = (invoke) => {
				const live = liveIdentity();
				if (live?.unresolved) throw new slothlet.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("slothlet") });
				const liveCalls = identityCeilings(live);
				if (
					live?.currentWrapper === reader &&
					ArrayMethods.every(readerCalls, (call) =>
						typeof liveCalls === "string" ? StringMethods.includes(liveCalls, call) : ArrayMethods.includes(liveCalls, call)
					)
				)
					return invoke();
				const ceiling = Reflect.apply(
					combineCeilings,
					undefined,
					filterList(
						ceilingMembers(
							Reflect.apply(combineCeilings, undefined, concatLists([readerCeiling, live?.currentWrapper ?? null], liveCalls))
						),
						(call) => call !== reader
					)
				);
				return slothlet.contextManager.runAsIdentity(
					slothlet.instanceID,
					{ currentWrapper: reader, ceiling, callerWrapper, callerCeiling },
					invoke
				);
			};
			// A target of its own: the function's own properties include ones a Proxy of it would have to report as they
			// are (`pin.caller`), and a captured reader's has to be handed out instead. The shell is the same kind of
			// function as the one it captures, so what a Proxy has to report from its target agrees with the function: a
			// plain function when it has its own `prototype`, a bound one (constructible, with none) when it can be
			// constructed without one, and an arrow otherwise.
			// Decided on the function the route proxy is over: asking the route proxy would run its permission checks.
			const underlying = WeakMapMethods.get(routeProxyTargets, value) ?? value;
			const shell = runtime_captureShell(underlying);
			// The shell inherits what the function does (an async function's `AsyncFunction.prototype`), as the route proxy
			// hands it out (a host class's parent behind its route proxy), so a Proxy over it reports that prototype even once
			// the shell is fixed. Asking the route proxy for its prototype runs no check.
			Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(value));
			// Whether the shell holds a member the Proxy has to report as the shell holds it: one it cannot reconfigure, or
			// any once it is no longer extensible.
			const fixedOnShell = (prop) => {
				const own = Reflect.getOwnPropertyDescriptor(shell, prop);
				return own !== undefined && (!own.configurable || !Reflect.isExtensible(shell));
			};
			// Put the function's member on the shell as the function holds it, a function value as this reader's.
			const mirror = (prop) => {
				const descriptor = Reflect.getOwnPropertyDescriptor(value, prop);
				if (!descriptor) return Reflect.deleteProperty(shell, prop);
				if ("value" in descriptor) descriptor.value = captureRouteFunction(descriptor.value, identity);
				return Reflect.defineProperty(shell, prop, descriptor);
			};
			// A function made non-extensible since the shell was made (by the host, or by another reader) is followed: the
			// shell takes its members as it holds them and stops taking new ones, so what the Proxy reports agrees with it.
			const followIntegrity = () => {
				if (Reflect.isExtensible(value) || !Reflect.isExtensible(shell)) return;
				for (let ofIndex = 0, ofList = Reflect.ownKeys(shell); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (!Reflect.getOwnPropertyDescriptor(value, key)) Reflect.deleteProperty(shell, key);
				}
				for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					mirror(key);
				}
				Reflect.preventExtensions(shell);
			};
			// A member the function holds fixed is fixed on the shell from the start, so it is reported as the function holds it —
			// one the reader may read: a member it may not stays off the shell, and describing it is refused as before.
			// The shell's own `prototype` takes the function's when that is fixed (a class's is read-only), so the Proxy
			// reports it read-only, as the function does, and hands out the function's own prototype object.
			for (let ofIndex = 0, ofList = Reflect.ownKeys(underlying); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (Reflect.getOwnPropertyDescriptor(underlying, key)?.configurable !== false) continue;
				if (Objects.hasOwn(shell, key) && key !== "prototype") continue;
				try {
					mirror(key);
				} catch (error) {
					// Only a refusal of slothlet's own is passed over.
					const refusal = slothlet.SlothletError;
					if (!(error instanceof refusal)) throw error;
				}
			}
			const captured = new NativeProxy(shell, {
				apply(_target, thisArg, args) {
					return asReader(() => Reflect.apply(value, thisArg, args));
				},
				construct(_target, args, newTarget) {
					// The captured function is the new target, so the instance inherits the prototype it hands out.
					return asReader(() => Reflect.construct(value, args, newTarget));
				},
				get(target, prop) {
					// A member the shell fixed is read as it holds it (the Proxy must report it so).
					if (fixedOnShell(prop)) {
						const own = Reflect.getOwnPropertyDescriptor(target, prop);
						if ("value" in own && !own.writable) return own.value;
					}
					return captureRouteFunction(Reflect.get(value, prop), liveIdentity());
				},
				has(target, prop) {
					return Reflect.has(value, prop) || fixedOnShell(prop);
				},
				ownKeys(target) {
					followIntegrity();
					if (!Reflect.isExtensible(target)) return Reflect.ownKeys(target);
					const keys = Reflect.ownKeys(value);
					for (let ofIndex = 0, ofList = Reflect.ownKeys(target); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (fixedOnShell(key) && !ArrayMethods.includes(keys, key)) listPush(keys, key);
					}
					return keys;
				},
				getOwnPropertyDescriptor(target, prop) {
					followIntegrity();
					if (fixedOnShell(prop)) {
						// A member the shell fixed writable that the function now holds read-only (the host froze it after the shell
						// was made) is held read-only by the shell too, so it is described as the function describes it.
						const held = Reflect.getOwnPropertyDescriptor(value, prop);
						const there = Reflect.getOwnPropertyDescriptor(target, prop);
						if (held !== undefined && "value" in held && held.writable === false && held.configurable === false && there.writable)
							mirror(prop);
						const own = Reflect.getOwnPropertyDescriptor(target, prop);
						// A writable member the shell fixed reports the function's current value.
						if ("value" in own && own.writable) {
							const descriptor = Reflect.getOwnPropertyDescriptor(value, prop);
							if (descriptor && "value" in descriptor) return { __proto__: null, ...own, value: descriptor.value };
						}
						return own;
					}
					if (!Reflect.isExtensible(target)) return undefined;
					const descriptor = Reflect.getOwnPropertyDescriptor(value, prop);
					// Reported as configurable: the shell does not hold it, so it cannot be reported otherwise.
					return descriptor ? { __proto__: null, ...descriptor, configurable: true } : undefined;
				},
				defineProperty(target, prop, descriptor) {
					followIntegrity();
					if (!Reflect.defineProperty(value, prop, descriptor)) return false;
					// What the shell has to report as the function now holds it: a member the definition left non-configurable
					// (one that names only a value is), or one the shell already fixed.
					if (
						Reflect.getOwnPropertyDescriptor(value, prop)?.configurable === false ||
						Reflect.getOwnPropertyDescriptor(target, prop)?.configurable === false
					) {
						return mirror(prop);
					}
					return true;
				},
				getPrototypeOf(target) {
					// The function's own, which the shell keeps up with while it can still change.
					if (Reflect.isExtensible(target)) Reflect.setPrototypeOf(target, Reflect.getPrototypeOf(value));
					return Reflect.getPrototypeOf(target);
				},
				setPrototypeOf(target, prototype) {
					if (!Reflect.setPrototypeOf(value, prototype)) return false;
					return Reflect.setPrototypeOf(target, prototype);
				},
				isExtensible(target) {
					followIntegrity();
					return Reflect.isExtensible(target);
				},
				preventExtensions(target) {
					if (!Reflect.preventExtensions(value)) return false;
					// The shell takes every member as the function holds it before it stops taking new ones, so the Proxy reports
					// the function's members and nothing else.
					for (let ofIndex = 0, ofList = Reflect.ownKeys(target); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (!Reflect.getOwnPropertyDescriptor(value, key)) Reflect.deleteProperty(target, key);
					}
					for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						mirror(key);
					}
					return Reflect.preventExtensions(target);
				},
				set(_target, prop, newValue) {
					return Reflect.set(value, prop, newValue);
				},
				deleteProperty(target, prop) {
					// The function decides first: a namespace function refuses with its own error, before the shell answers.
					if (!Reflect.deleteProperty(value, prop)) return false;
					if (fixedOnShell(prop) && Reflect.getOwnPropertyDescriptor(target, prop).configurable === false) return false;
					return Reflect.deleteProperty(target, prop);
				}
			});
			WeakSetMethods.add(capturedRouteFunctionSet, markSlothletProxy(captured));
			WeakMapMethods.set(byCeiling, readerCeiling ?? reader, captured);
			return captured;
		};

		/**
		 * Refuse a change to the namespace at `changedPath`: the namespace is read-only for the host and for module code,
		 * in every permissions mode, however the code came to hold it (`api.slothlet`, `self.slothlet`, a run's view, the
		 * namespace handed on as an argument or inside data).
		 *
		 * @param {string} changedPath - The path changed (`slothlet.planted`, or `slothlet` for the namespace itself).
		 * @param {string} [operation="change"] - What was attempted, for the message.
		 * @returns {never}
		 * @throws {SlothletError} `SLOTHLET_NAMESPACE_READ_ONLY`, always.
		 * @example
		 * assertNamespaceChange("slothlet.planted", "assignment"); // throws
		 */
		const assertNamespaceChange = (changedPath, operation = "change") => {
			// Read-only for everyone, in every permissions mode (rulings 90/91, 12-22): no rule, mode or caller decides it,
			// and nothing about the member is looked at, so the refusal is the same for a member the caller can't read and for
			// one that isn't there.
			throw new slothlet.SlothletError("SLOTHLET_NAMESPACE_READ_ONLY", { operation, path: changedPath });
		};

		/**
		 * Recursively proxy the slothlet namespace so every `api.slothlet.*`
		 * property route is permission-gated, including primitives on objects.
		 *
		 * @param {unknown} value - Value to proxy.
		 * @param {string} routePath - Dot path used for permission matching.
		 * @param {WeakMap<object, Map<string, object>>} [seen=new WeakMap()] - Route-aware cycle guard.
		 * @returns {unknown} Route-gated proxy or primitive.
		 * @example
		 * const gated = createInternalRouteProxy(namespace, "slothlet");
		 */
		/**
		 * The route proxies of this namespace, by namespace value and route: one per value and route, so what a namespace
		 * function hands back of the namespace's own (see {@link heldAsNamespace}) is the proxy a read hands out.
		 * @type {WeakMap<object, Map<string, object>>}
		 */
		const namespaceSeen = new WeakMap();

		/**
		 * A prototype as the namespace hands it out: one of the language's own (`Object.prototype`, `Array.prototype`,
		 * `Function.prototype`, a global class's) as it is, since every object reaches those anyway; any other (a host class's
		 * `prototype`, a custom prototype, a parent class) behind its route proxy, so a change through it is refused. The
		 * route proxy is the value's prototype record in its route cache (see {@link PROTOTYPE_ROUTE}), made at the route it
		 * is first reached by: a function's `prototype` and `Object.getPrototypeOf` hand out the same proxy, so
		 * `Object.getPrototypeOf(new C()) === C.prototype` and `instanceof` answer as in plain JS for instances the host made
		 * and for host class hierarchies.
		 * @param {*} prototype - The prototype, as the value holds it.
		 * @param {string} routePath - The route to make its proxy at, when it has none yet.
		 * @param {WeakMap<object, Map<string|symbol, object>>} seen - The route cache.
		 * @returns {*} The prototype as handed out.
		 */
		const handOutPrototype = (prototype, routePath, seen) => {
			if (prototype === null || (typeof prototype !== "object" && typeof prototype !== "function") || isLanguagePrototype(prototype))
				return prototype;
			// Already one of the namespace's route proxies (a prototype the host set to a value it read through the namespace).
			if (WeakMapMethods.has(routeProxyTargets, prototype)) return prototype;
			const routes = WeakMapMethods.get(seen, prototype);
			const known = routes === undefined ? undefined : MapMethods.get(routes, PROTOTYPE_ROUTE);
			if (known !== undefined) return known;
			const proxy = createInternalRouteProxy(prototype, routePath, seen);
			MapMethods.set(WeakMapMethods.get(seen, prototype), PROTOTYPE_ROUTE, proxy);
			return proxy;
		};

		/**
		 * Whether `receiver` is code's own object inheriting from `proxy` (an instance made from a host class, a subclass's
		 * instance, an `Object.create` of a prototype): an ordinary receiver, not one of slothlet's proxies, with `proxy` on
		 * its prototype chain. An accessor of a prototype runs for such a receiver as plain JS runs it.
		 * @param {*} receiver - The receiver.
		 * @param {object} proxy - The route proxy it would inherit from.
		 * @returns {boolean} True for such a receiver.
		 */
		const inheritsAsOwnObject = (receiver, proxy) => {
			if (receiver === proxy || receiver === null || (typeof receiver !== "object" && typeof receiver !== "function")) return false;
			if (
				WeakMapMethods.has(routeProxyTargets, receiver) ||
				WeakSetMethods.has(capturedRouteFunctionSet, receiver) ||
				isSlothletProxy(receiver)
			)
				return false;
			for (let at = Reflect.getPrototypeOf(receiver); at !== null; at = Reflect.getPrototypeOf(at)) if (at === proxy) return true;
			return false;
		};

		const createInternalRouteProxy = (value, routePath, seen = namespaceSeen) => {
			if (!value || (typeof value !== "object" && typeof value !== "function")) return value;

			const isMetaProperty = (prop) =>
				prop === "__proto__" || prop === "prototype" || prop === "constructor" || prop === "caller" || prop === "arguments";

			let routeCache = WeakMapMethods.get(seen, value);
			if (!routeCache) {
				routeCache = new Map();
				WeakMapMethods.set(seen, value, routeCache);
			}

			if (MapMethods.has(routeCache, routePath)) {
				return MapMethods.get(routeCache, routePath);
			}

			// The proxy's target is a shell of its own, never the namespace object: every trap answers from `value`, held
			// here, and the engine checks each answer against the shell. So nothing that looks behind the proxy (Node's
			// util.inspect with `customInspect: false` or `showProxy`) finds a namespace object, and no member the namespace
			// object holds fixed (a frozen host object's) has to be handed out raw. The shell is the same kind of value
			// (array, function of the same kind, same prototype), so `Array.isArray`, `typeof` and constructing answer as
			// for the value; the members it holds fixed are a function's own `prototype` or an array's `length`, both
			// writable, so each may be reported with the value's member behind a route proxy.
			// A built-in data object (a Map, a Date) keeps itself as the target: the engine's own brand checks need it, and
			// it has no members a rule hides.
			const shell = standsForData(value) ? value : runtime_routeShell(value);
			if (shell !== value) {
				// A member the value holds fixed and read-only that the shell's kind holds fixed too (a class's own
				// `prototype`, a frozen array's `length`) is fixed read-only on the shell as well, so it is described as plain
				// JS describes it: the class's prototype behind its route proxy, the array's length as it is. The engine then
				// requires that value for every reader, as plain JS gives it.
				const own = typeof value === "function" ? Reflect.getOwnPropertyDescriptor(value, "prototype") : undefined;
				if (own !== undefined && "value" in own && own.writable === false && Objects.hasOwn(shell, "prototype")) {
					Reflect.defineProperty(shell, "prototype", {
						__proto__: null,
						value: handOutPrototype(own.value, `${routePath}.prototype`, seen),
						writable: false
					});
				}
				const length = Arrays.isArray(value) ? Reflect.getOwnPropertyDescriptor(value, "length") : undefined;
				if (length !== undefined && length.writable === false) {
					Reflect.defineProperty(shell, "length", { __proto__: null, value: length.value, writable: false });
				}
			}
			const fixedOnShell = (prop) => {
				const own = Reflect.getOwnPropertyDescriptor(shell, prop);
				return own !== undefined && (!own.configurable || !Reflect.isExtensible(shell));
			};

			/**
			 * Follow a member the shell holds fixed but writable (a function's `prototype`, an array's `length`) that the host
			 * has since made read-only on its object (by freezing it after the shell was made): the shell holds it read-only
			 * too, with the value as handed out, so it is described as plain JS describes it. A shell's extensibility is never
			 * followed: it stays open so each reader is shown only what it may read (`Object.isExtensible` answers true).
			 * @param {string|symbol} prop - The member.
			 * @returns {void}
			 */
			const followHostFixed = (prop) => {
				if (shell === value || (prop !== "prototype" && prop !== "length")) return;
				const there = Reflect.getOwnPropertyDescriptor(shell, prop);
				if (there === undefined || !("value" in there) || !there.writable || there.configurable) return;
				const held = Reflect.getOwnPropertyDescriptor(value, prop);
				if (held === undefined || !("value" in held) || held.writable !== false) return;
				Reflect.defineProperty(shell, prop, {
					__proto__: null,
					value:
						prop === "prototype" && typeof value === "function" ? handOutPrototype(held.value, `${routePath}.prototype`, seen) : held.value,
					writable: false
				});
			};

			/**
			 * Whether the reader is shown an own member of the value: what `ownKeys` lists, what `getOwnPropertyDescriptor`
			 * describes and what `in` answers for, so no route names a member the reader can't read. A member the shell holds
			 * fixed (a function's own `prototype`, an array's `length`) is shown to every reader, as a Proxy has to; any other,
			 * the value's fixed members included, only to a reader that may read it.
			 * @param {string|symbol} prop - The member.
			 * @param {PropertyDescriptor} descriptor - Its descriptor on the value.
			 * @param {boolean} [listing=true] - For a listing; otherwise for a description or `in`, which also show a function
			 *   a rule refuses that an allow below it opens (`run` refused, `run.self` allowed), as `get` hands it out.
			 * @param {object|null} [identity] - The caller, when a listing resolved it once for every member; resolved here
			 *   otherwise.
			 * @returns {boolean} Whether it is shown.
			 */
			const shownTo = (prop, descriptor, listing = true, identity = undefined) => {
				if (fixedOnShell(prop)) return true;
				// A function's own `name` and `length` are shown as plain JS shows them (see get).
				if (typeof value === "function" && isLanguageNameDescriptor(prop, descriptor)) return true;
				// A member named like a function's own (`slothlet.caller`, `pin.caller`) is shown only to a reader that may read it.
				if (isMetaProperty(prop)) {
					try {
						enforceInternalPermission(`${routePath}.${prop}`, identity);
						return true;
					} catch (error) {
						if (error?.code !== "PERMISSION_DENIED") throw error;
						return false;
					}
				}
				// The inspect hook is slothlet's, not a member of the namespace.
				if (prop === INSPECT_KEY) return !WeakSetMethods.has(NAMESPACE_INSPECT_HOOKS, descriptor.value);
				if (typeof prop !== "string") return true;
				const childRoutePath = `${routePath}.${prop}`;
				try {
					enforceInternalPermission(childRoutePath, identity);
					return true;
				} catch (error) {
					if (error?.code !== "PERMISSION_DENIED") throw error;
				}
				// Denied, yet reached through it: a namespace an allow rule on a member below it opens, which `get` hands out.
				const held = "value" in descriptor ? descriptor.value : undefined;
				if (held === null || (typeof held !== "object" && (listing || typeof held !== "function"))) return false;
				return canTraverseInternalNamespace(childRoutePath, identity);
			};

			/**
			 * The member as the reader is shown it (what `getOwnPropertyDescriptor` reports, before its values are handed out):
			 * the value's own descriptor, or the shell's for a member the shell holds fixed; `undefined` for one the reader
			 * isn't shown. For an inheritor's assignment, which only needs its kind and attributes.
			 * @param {string|symbol} prop - The member.
			 * @returns {PropertyDescriptor|undefined} The descriptor.
			 */
			const shownMember = (prop) => {
				followHostFixed(prop);
				if (fixedOnShell(prop)) return Reflect.getOwnPropertyDescriptor(shell, prop);
				const descriptor = Reflect.getOwnPropertyDescriptor(value, prop);
				return descriptor !== undefined && shownTo(prop, descriptor, false) ? descriptor : undefined;
			};

			/**
			 * The accessor wrappers this proxy has handed out, by the accessor they wrap, then kind, member route and re-check:
			 * describing a member again hands out the same wrapper (and so the same route proxy). Held weakly by accessor.
			 * Made on the first accessor described.
			 * @type {WeakMap<Function, Map<string, object>>|null}
			 */
			let accessorWrappers = null;

			/**
			 * The route proxy over the wrapper of `raw` (see {@link describedAs}), made once per accessor.
			 * @param {"get"|"set"} kind - Which accessor.
			 * @param {Function} raw - The value's accessor function.
			 * @param {string} memberPath - The member's route.
			 * @param {boolean} recheck - Whether the getter checks the read again when called.
			 * @param {function(): Function} make - Makes the wrapper.
			 * @returns {object} The route proxy over the wrapper.
			 */
			const accessorWrapper = (kind, raw, memberPath, recheck, make) => {
				if (accessorWrappers === null) accessorWrappers = new WeakMap();
				let byKey = WeakMapMethods.get(accessorWrappers, raw);
				if (byKey === undefined) WeakMapMethods.set(accessorWrappers, raw, (byKey = new Map()));
				const key = `${kind}|${recheck ? 1 : 0}|${memberPath}`;
				let wrapper = MapMethods.get(byKey, key);
				if (wrapper === undefined) {
					wrapper = createInternalRouteProxy(make(), memberPath, seen);
					MapMethods.set(byKey, key, wrapper);
				}
				return wrapper;
			};

			/**
			 * Whether this proxy is its value's prototype record (see {@link handOutPrototype}): what a function's `prototype`
			 * or `Object.getPrototypeOf` hands out for it, which code's own objects inherit from.
			 * @returns {boolean} True for the record.
			 */
			const isPrototypeRecord = () => MapMethods.get(routeCache, PROTOTYPE_ROUTE) === proxy;

			/**
			 * A value read at `memberPath` as a read hands it out: a primitive as it is, an object or function behind a route
			 * proxy at that path, and a function read by a module as that module's (#597).
			 * @param {*} result - What was read.
			 * @param {string} memberPath - Its route.
			 * @param {object|null|undefined} reader - Who read it.
			 * @returns {*} The value handed out.
			 */
			const handOutRead = (result, memberPath, reader) =>
				result === null || (typeof result !== "object" && typeof result !== "function")
					? result
					: captureRouteFunction(createInternalRouteProxy(result, memberPath, seen), reader);

			/**
			 * A description handed out, its object, function or accessor functions behind route proxies at `memberPath`, so
			 * a change through any of them is refused; reported configurable unless the shell holds the member fixed (only a
			 * writable member is), since the shell holds nothing else.
			 * @param {PropertyDescriptor} descriptor - The member's descriptor on the value.
			 * @param {string} memberPath - The route its values are handed out at.
			 * @param {object|null|undefined} reader - Who reads it, for a function's capture (#597).
			 * @param {boolean} recheck - Whether an accessor's getter checks the member's read again when called (its setter always refuses).
			 * @returns {PropertyDescriptor} The description.
			 */
			const describedAs = (descriptor, memberPath, reader, recheck) => {
				if (!("value" in descriptor)) {
					const getter = descriptor.get;
					const setter = descriptor.set;
					return {
						__proto__: null,
						// The getter handed out hands out what it returns as a read of the member does (behind a route proxy at the
						// member's path, a function as the reader's), so a description, `__lookupGetter__` or a listing with
						// descriptors gives nothing a read doesn't. Run for code's own object that inherits from a prototype the
						// namespace hands out, it runs as plain JS does (see the get trap).
						get:
							typeof getter !== "function"
								? getter
								: accessorWrapper(
										"get",
										getter,
										memberPath,
										recheck,
										() =>
											function slothlet_internal_descriptor_getter(...args) {
												const readBy = recheck
													? enforceInternalPermission(memberPath)
													: slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
												const result = Reflect.apply(getter, this, args);
												if (isPrototypeRecord() && inheritsAsOwnObject(this, proxy)) return result;
												return handOutRead(result, memberPath, readBy);
											}
									),
						// A setter call is the assignment (rulings 90/91): the setter handed out refuses, as the assignment through
						// the namespace does, so the host's setter never runs through a description, `__lookupSetter__` or a
						// listing with descriptors. The getter stays readable. Called on code's own object that inherits from a
						// prototype the namespace hands out, it runs on that object, as the assignment does there (see set).
						set:
							typeof setter !== "function"
								? setter
								: accessorWrapper(
										"set",
										setter,
										memberPath,
										false,
										() =>
											function slothlet_internal_descriptor_setter(...args) {
												if (isPrototypeRecord() && inheritsAsOwnObject(this, proxy)) {
													Reflect.apply(setter, this, args);
													return;
												}
												assertNamespaceChange(memberPath, "assignment");
											}
									),
						enumerable: descriptor.enumerable,
						configurable: true
					};
				}
				const held = descriptor.value;
				const shown =
					held === null || (typeof held !== "object" && typeof held !== "function")
						? held
						: typeof held === "function"
							? captureRouteFunction(createInternalRouteProxy(held, memberPath, seen), reader)
							: createInternalRouteProxy(held, memberPath, seen);
				return { __proto__: null, value: shown, writable: descriptor.writable, enumerable: descriptor.enumerable, configurable: true };
			};

			const routeHandler = {
				get(_shell, prop, receiver) {
					if (typeof prop !== "string") {
						const result = Reflect.get(value, prop, receiver);
						// The namespace's own inspect hook is handed out like the object's other members, so a change through it is
						// refused too; Node 22 and 24 read it through this trap when a view of the namespace is inspected (Node 26
						// reads it off the shell). It shows whoever calls it only what that code may read.
						return createInternalRouteProxy(result, routePath, seen);
					}

					// A name the object does not hold itself reads as in plain JS, as at an api node: undefined when nothing has it
					// (serializers and Node 24's util.inspect probe objects for such names, `$$typeof`, `0`), and what the
					// language's own prototypes give every object or function (`constructor`, `toString`) as it is.
					const own = Reflect.getOwnPropertyDescriptor(value, prop);
					// Code's own object reading through a prototype the namespace hands out (an instance made from a host class, a
					// subclass's instance, an `Object.create` of the prototype) reads as plain JS does: a name the prototype
					// doesn't hold goes on to the prototype's own prototype as the namespace hands that out, so the next
					// prototype answers it the same way.
					const ownObject = !own && isPrototypeRecord() && inheritsAsOwnObject(receiver, proxy);
					if (!own) {
						if (!Reflect.has(value, prop)) return undefined;
						if (inheritsBuiltin(value, prop)) return Reflect.get(value, prop, receiver);
						if (ownObject)
							return Reflect.get(handOutPrototype(Reflect.getPrototypeOf(value), `${routePath}.__proto__`, seen), prop, receiver);
					}
					// A function's own `name` and `length` are read as plain JS reads them, whatever the rules say of the
					// function: consoles and formatters read them of every function they show.
					if (typeof value === "function" && isLanguageNameDescriptor(prop, own)) return own.value;

					const childRoutePath = `${routePath}.${prop}`;
					let deniedError = null;
					let reader = null;
					try {
						reader = enforceInternalPermission(childRoutePath);
					} catch (error) {
						deniedError = error;
					}

					if (deniedError) {
						if (canTraverseInternalNamespace(childRoutePath)) {
							const result = Reflect.get(value, prop, receiver);
							if (result && (typeof result === "object" || typeof result === "function")) {
								return captureRouteFunction(
									createInternalRouteProxy(result, childRoutePath, seen),
									slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)
								);
							}
						}
						throw deniedError;
					}

					const result = Reflect.get(value, prop, receiver);

					// An accessor of a prototype the namespace hands out, run for code's own object that inherits from it, runs as
					// plain JS runs it: what the getter returns is handed out as a call's result is.
					if (own && !("value" in own) && isPrototypeRecord() && inheritsAsOwnObject(receiver, proxy)) return result;

					// A name like a function's own the object doesn't hold reads as plain JS gives it. One it holds is a member of
					// the namespace (a function's own `prototype`, `metadata.caller`), handed out as every other member is, so a
					// change through it is refused too.
					if (isMetaProperty(prop) && !own) {
						return result;
					}

					// A data object that is its own target hands out a member it holds fixed and read-only as it holds it (Proxy
					// invariant).
					if (shell === value && own && "value" in own && !own.configurable && !own.writable) return own.value;

					// A function's own `prototype` is handed out as its prototype record, the proxy `Object.getPrototypeOf` hands out
					// for it too, so instances and subclasses line up with it.
					if (prop === "prototype" && own && "value" in own && typeof value === "function")
						return handOutPrototype(result, childRoutePath, seen);

					// Every object or function is handed out behind a route proxy, a fixed member of a frozen host object's too:
					// the shell fixes nothing that would make the engine require the value itself. A function read by a module
					// keeps the module as who calls it, whoever calls it later (#597).
					return captureRouteFunction(createInternalRouteProxy(result, childRoutePath, seen), reader);
				},

				getOwnPropertyDescriptor(_shell, prop) {
					followHostFixed(prop);
					const descriptor = Reflect.getOwnPropertyDescriptor(value, prop);

					// A member the shell holds fixed has to be described to every reader as fixed (Proxy invariant): a function's
					// own `prototype` or an array's `length`, writable on the shell, so it is described with the value's member
					// behind a route proxy, and with its value withheld from a reader refused it; a read of it stays refused.
					if (fixedOnShell(prop)) {
						const own = Reflect.getOwnPropertyDescriptor(shell, prop);
						// A data object that is its own target and holds the member fixed and read-only: described as it holds it.
						if (!("value" in own) || !own.writable) return own;
						const held = descriptor !== undefined && "value" in descriptor ? descriptor.value : undefined;
						if (typeof prop === "string") {
							try {
								enforceInternalPermission(`${routePath}.${prop}`);
							} catch (error) {
								if (error?.code !== "PERMISSION_DENIED") throw error;
								return { __proto__: null, ...own, value: undefined };
							}
						}
						return {
							__proto__: null,
							...own,
							value:
								held === null || (typeof held !== "object" && typeof held !== "function")
									? held
									: prop === "prototype" && typeof value === "function"
										? handOutPrototype(held, `${routePath}.prototype`, seen)
										: createInternalRouteProxy(held, `${routePath}.${String(prop)}`, seen)
						};
					}

					if (!descriptor) return undefined;

					if (typeof prop !== "string") {
						// The inspect hook is slothlet's, not a member of the namespace (see ownKeys); a member under a symbol is
						// read without a check of its own, as `get` reads it, and handed out at the object's route.
						return shownTo(prop, descriptor, false) ? describedAs(descriptor, routePath, null, false) : undefined;
					}

					// A function's own `name` and `length` are described without a check, as they are read (see get).
					if (typeof value === "function" && isLanguageNameDescriptor(prop, descriptor))
						return { __proto__: null, ...descriptor, configurable: true };

					const childRoutePath = `${routePath}.${prop}`;

					// One check. A member the reader may not read is described as one the object doesn't hold, as it is left out
					// of the listing, so `Object.hasOwn` and `Object.getOwnPropertyDescriptor` answer as for a name that isn't
					// there; a namespace or function an allow rule below it opens (`run` refused, `run.self` allowed) is described
					// as `get` hands it out.
					const descriptorValue = "value" in descriptor ? descriptor.value : undefined;
					let reader;
					try {
						reader = enforceInternalPermission(childRoutePath);
					} catch (error) {
						if (error?.code !== "PERMISSION_DENIED") throw error;
						if (
							isMetaProperty(prop) ||
							descriptorValue === null ||
							(typeof descriptorValue !== "object" && typeof descriptorValue !== "function") ||
							!canTraverseInternalNamespace(childRoutePath)
						)
							return undefined;
						reader = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
					}

					// An accessor's functions re-check the reader when called, as a description can be kept.
					return describedAs(descriptor, childRoutePath, reader, true);
				},

				// Read-only (rulings 90/91, 12-22): every change is refused with SLOTHLET_NAMESPACE_READ_ONLY, for the host and
				// module code, in every permissions mode, before any rule and without looking at the member, so the answer
				// is the same for a member the caller can't read, one it can, and a name that isn't there. Closing is a change
				// too (`Object.freeze`, `seal`, `preventExtensions`).
				set(_shell, prop, newValue, receiver) {
					// An object inheriting from the namespace assigns as plain JS does, from what the reader is shown of the
					// member: past a member it isn't shown (one it may not read answers as one that isn't there) or a writable one
					// the value lands on the inheritor; a read-only one refuses it (`false`, a TypeError in strict code); an
					// accessor's setter is the assignment, which the namespace refuses.
					// Past an accessor of a prototype the namespace hands out, code's own object that inherits from it (an instance
					// made from a host class, a subclass's instance, an `Object.create` of the prototype) runs the setter on itself,
					// as plain JS does. Past a member it isn't shown, the assignment goes on to the prototype's own prototype as the
					// namespace hands that out, and lands on the inheritor when nothing up the chain holds it.
					if (receiver !== proxy) {
						const shown = shownMember(prop);
						if (shown !== undefined) {
							if (!("value" in shown)) {
								if (typeof shown.set !== "function") return false;
								if (isPrototypeRecord() && inheritsAsOwnObject(receiver, proxy)) {
									Reflect.apply(shown.set, receiver, [newValue]);
									return true;
								}
								assertNamespaceChange(typeof prop === "string" ? `${routePath}.${prop}` : routePath, "assignment");
							}
							if (!shown.writable) return false;
							return Reflect.set(Objects.create(null), prop, newValue, receiver);
						}
						const parent = Reflect.getPrototypeOf(proxy);
						return Reflect.set(parent === null ? Objects.create(null) : parent, prop, newValue, receiver);
					}
					assertNamespaceChange(typeof prop === "string" ? `${routePath}.${prop}` : routePath, "assignment");
				},

				defineProperty(_shell, prop) {
					assertNamespaceChange(typeof prop === "string" ? `${routePath}.${prop}` : routePath, "definition");
				},

				deleteProperty(_shell, prop) {
					assertNamespaceChange(typeof prop === "string" ? `${routePath}.${prop}` : routePath, "deletion");
				},

				setPrototypeOf() {
					assertNamespaceChange(routePath, "prototype change");
				},

				preventExtensions() {
					assertNamespaceChange(routePath, "closing");
				},

				// A prototype the language gives every object as it is; any other (a host class's, a custom one) as its prototype
				// record, the route proxy the class's own `prototype` hands out too, so a change through it is refused and
				// `instanceof` holds. A data object that is its own target and the host closed has to report its prototype as
				// it is (Proxy invariant).
				getPrototypeOf() {
					const prototype = Reflect.getPrototypeOf(value);
					if (shell === value && !Reflect.isExtensible(value)) return prototype;
					return handOutPrototype(prototype, `${routePath}.__proto__`, seen);
				},

				// `in` answers as the listing does: false for a member the reader isn't shown.
				has(_shell, prop) {
					if (fixedOnShell(prop)) return true;
					const descriptor = Reflect.getOwnPropertyDescriptor(value, prop);
					if (descriptor !== undefined) return shownTo(prop, descriptor, false);
					return Reflect.has(value, prop);
				},

				// The members listed are the ones the reader is given, as `Object.keys` of a plain object lists what reading it
				// gives: a member whose read or description would be refused is left out, so listing the namespace, spreading it
				// or taking its entries never throws. A member the shell holds fixed is listed to every reader, as a Proxy has to.
				ownKeys() {
					if (!Reflect.isExtensible(shell)) return Reflect.ownKeys(shell);
					// The caller is resolved once for the whole listing (see enforceInternalPermission).
					const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID) ?? null;
					const keys = filterList(Reflect.ownKeys(value), (prop) => {
						const descriptor = Reflect.getOwnPropertyDescriptor(value, prop);
						return descriptor !== undefined && shownTo(prop, descriptor, true, identity);
					});
					for (let ofIndex = 0, ofList = Reflect.ownKeys(shell); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (fixedOnShell(key) && !ArrayMethods.includes(keys, key)) listPush(keys, key);
					}
					return keys;
				},

				apply(_shell, thisArg, argArray) {
					enforceInternalPermission(routePath);
					return Reflect.apply(value, thisArg, argArray);
				},

				// `new` through the proxy builds the instance from the prototype the proxy hands out (the proxy is the new
				// target), so `new C() instanceof C` and `Object.getPrototypeOf(new C()) === C.prototype` hold as in plain JS.
				// The instance itself is an ordinary object: its own writes land on it, and an assignment that reaches the
				// prototype lands on the instance too (see set).
				construct(_shell, argArray, newTarget) {
					enforceInternalPermission(routePath);
					return Reflect.construct(value, argArray, newTarget);
				}
			};
			// A brand call on a namespace value that is a built-in data object runs the language's member on it, held to
			// what the member path holds it to: the read gate of its path, the namespace's refusal for a member that
			// changes it, and what comes back (results, iterator steps, what a callback is handed) as route proxies at its
			// path. A key that is a route proxy is looked up as the object it stands for. Such an object has no members a
			// rule hides, and the engine needs it as the target for its own checks.
			const proxy = !standsForData(value)
				? new NativeProxy(shell, routeHandler)
				: enrollFront(value, routeHandler, () =>
						objectRoute({
							raw: () => value,
							gate: (_prop, access) => {
								enforceInternalPermission(routePath);
								if (access !== "read" && access !== "arg0-read") assertNamespaceChange(routePath, "change");
							},
							crossIn: (args) =>
								mapList(args, (arg) =>
									arg !== null && (typeof arg === "object" || typeof arg === "function")
										? (WeakMapMethods.get(routeProxyTargets, arg) ?? arg)
										: arg
								),
							held: (held) => createInternalRouteProxy(held, routePath, seen)
						})
					);
			if (shell !== value) defineShellInspect(shell, value, proxy, routePath);

			MapMethods.set(routeCache, routePath, markSlothletProxy(proxy));
			WeakMapMethods.set(routeProxyTargets, proxy, value);
			WeakMapMethods.set(namespaceShells, proxy, shell);
			return proxy;
		};

		/**
		 * The namespace as the route proxies hand it out, set once it is built: what an inspect hook reads through.
		 * @type {object|null}
		 */
		let namespaceRoutes = null;

		/**
		 * Objects in the namespace that are not this namespace's own and never take its hook: the ones the host handed
		 * slothlet (`reference`, `context`) and the one every instance shares (`types`). They are still shown inside it.
		 * @type {Set<object>}
		 */
		const notHooked = setFrom(
			filterList([slothlet.reference, slothlet.context, TYPE_STATES], (value) => value && typeof value === "object")
		);

		/**
		 * What `util.inspect` shows for a label: the text as it is, as it shows `[Function: name]` or `[Getter]`.
		 * @param {string} text - The text.
		 * @returns {object} The label.
		 */
		const inspectLabel = (text) => Objects.freeze(Objects.create(null, { [INSPECT_KEY]: { value: () => text } }));

		/**
		 * A namespace object as `util.inspect` shows it to the code inspecting it now: the members that code lists, each
		 * read through the route proxy as it reads it, a function and an accessor by their form (nothing is run), and a
		 * nested object the same way to the depth asked for. A plain copy, so `util.inspect` formats no route proxy and no
		 * object behind one (Node formats a Proxy's target, not what its traps answer, and Node 24 one level of it only).
		 * @param {object} view - The route proxy over `raw`, as the reader reaches it.
		 * @param {object} raw - The namespace object.
		 * @param {string} routePath - Its route (`slothlet.env`).
		 * @param {number|null} depth - Levels still to show; null for all.
		 * @param {Map<object, object>} made - The copies made so far, so a cycle shows as one.
		 * @returns {object} The copy.
		 */
		const namespaceShown = (view, raw, routePath, depth, made) => {
			const shown = Reflect.getPrototypeOf(raw) === null ? Objects.create(null) : {};
			MapMethods.set(made, raw, shown);
			// A frozen object (the environment snapshot) lists every member, so listing it is refused once a rule denies one
			// of them: its names are then taken from the object itself, and each is still read through the route proxy.
			let keys;
			try {
				keys = Objects.keys(view);
			} catch (error) {
				if (error?.code !== "PERMISSION_DENIED") throw error;
				keys = Objects.keys(raw);
			}
			for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const descriptor = Reflect.getOwnPropertyDescriptor(raw, key);
				/* v8 ignore if -- a key the route proxy lists is one of the object's own */
				if (!descriptor) continue;
				const childRoutePath = `${routePath}.${key}`;
				try {
					if (!("value" in descriptor)) {
						enforceInternalPermission(childRoutePath);
						shown[key] = inspectLabel(descriptor.get && descriptor.set ? "[Getter/Setter]" : descriptor.get ? "[Getter]" : "[Setter]");
						continue;
					}
					const value = view[key];
					const held = descriptor.value;
					if (typeof held === "function") shown[key] = inspectLabel(codeLabel(held));
					else if (held === null || typeof held !== "object") shown[key] = value;
					else if (MapMethods.has(made, held)) shown[key] = MapMethods.get(made, held);
					else if (depth === null || depth > 0)
						shown[key] = namespaceShown(value, held, childRoutePath, depth === null ? null : depth - 1, made);
					else shown[key] = inspectLabel(Arrays.isArray(held) ? "[Array]" : "[Object]");
				} catch (error) {
					if (error?.code !== "PERMISSION_DENIED") throw error;
				}
			}
			return shown;
		};

		/**
		 * Give a namespace object the `util.inspect` hook that shows it as {@link namespaceShown} does, to whoever inspects
		 * it: Node formats the object behind a route proxy (the innermost one on Node 26, the next one on Node 24), so
		 * without it a module would be shown members it may not read, or Node 24 would list the next proxy itself.
		 * @param {object} raw - The namespace object.
		 * @param {string} routePath - Its route.
		 * @returns {void}
		 */
		const defineNamespaceInspect = (raw, routePath) => {
			const hook = function slothlet_namespaceInspect(depth) {
				if (typeof depth === "number" && depth < 0) return inspectLabel("[Object]");
				let view = namespaceRoutes;
				try {
					for (let ofIndex = 0, ofList = copyList(splitText(routePath, "."), 1); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						view = view[key];
					}
				} catch (error) {
					if (error?.code !== "PERMISSION_DENIED") throw error;
					return {};
				}
				return namespaceShown(view, raw, routePath, typeof depth === "number" ? depth : null, new Map());
			};
			WeakSetMethods.add(NAMESPACE_INSPECT_HOOKS, hook);
			Reflect.defineProperty(raw, INSPECT_KEY, { __proto__: null, value: hook, writable: false, enumerable: false, configurable: true });
		};

		/**
		 * What a route proxy's inspect hook shows for a namespace value that has no namespace hook of its own (a function,
		 * the host's `reference` / `context`, the shared `types`): a fresh value of the same kind holding what the reader is
		 * shown of it, as the route proxy lists and describes it, built to `depth` with a value met twice shown as the same
		 * display (Node then prints `[Circular]`, as for the value itself). Below `depth` a member stays the route proxy,
		 * whose own hook Node calls.
		 * @param {object|Function} value - The namespace value.
		 * @param {object|Function} proxy - Its route proxy.
		 * @param {string} routePath - Its route.
		 * @param {number|null} depth - Levels left (`null`: no limit).
		 * @param {Map<object, object>} made - The displays made so far, by value.
		 * @returns {object|Function} The display.
		 */
		const routeDisplay = (value, proxy, routePath, depth, made) => {
			if (MapMethods.has(made, value)) return MapMethods.get(made, value);
			// The display inherits what the route proxy hands out as the value's prototype (a host class's behind its route
			// proxy), never the value's own prototype: code can call the hook and keep what it returns.
			const display =
				typeof value === "function"
					? runtime_routeShell(value)
					: Arrays.isArray(value)
						? []
						: Objects.create(Reflect.getPrototypeOf(proxy));
			if (typeof value === "function" || Arrays.isArray(value)) Reflect.setPrototypeOf(display, Reflect.getPrototypeOf(proxy));
			MapMethods.set(made, value, display);
			for (let ofIndex = 0, ofList = Reflect.ownKeys(proxy); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (key === INSPECT_KEY) continue;
				const described = Reflect.getOwnPropertyDescriptor(proxy, key);
				if (described === undefined) continue;
				const there = Reflect.getOwnPropertyDescriptor(display, key);
				if (there !== undefined && !there.configurable) {
					if (key === "length" && Arrays.isArray(display)) display.length = described.value;
					continue;
				}
				if ("value" in described) {
					const held = Reflect.getOwnPropertyDescriptor(value, key)?.value;
					if (held !== null && (typeof held === "object" || typeof held === "function") && (depth === null || depth > 0)) {
						const own = Reflect.getOwnPropertyDescriptor(held, INSPECT_KEY);
						if (own === undefined || !("value" in own) || !WeakSetMethods.has(NAMESPACE_INSPECT_HOOKS, own.value)) {
							const childPath = typeof key === "string" ? `${routePath}.${key}` : routePath;
							described.value = routeDisplay(
								held,
								createInternalRouteProxy(held, childPath, namespaceSeen),
								childPath,
								depth === null ? null : depth - 1,
								made
							);
						}
					}
				}
				Reflect.defineProperty(display, key, { __proto__: null, ...described, configurable: true });
			}
			return display;
		};

		/**
		 * Give a route proxy's shell the `util.inspect` hook Node reads when it formats what is behind the proxy: the
		 * namespace value's own hook when it has one ({@link defineNamespaceInspect}), otherwise one that shows the value
		 * as the reader is shown it ({@link routeDisplay}), or runs the value's own `util.inspect.custom` (a host object's)
		 * with the route proxy as `this`, as Node did when the value itself was the target. Only on the shell: no read of
		 * the route proxy finds it.
		 * @param {object|Function} shell - The shell.
		 * @param {object|Function} value - The namespace value.
		 * @param {object|Function} proxy - The route proxy.
		 * @param {string} routePath - Its route.
		 * @returns {void}
		 */
		const defineShellInspect = (shell, value, proxy, routePath) => {
			const own = Reflect.getOwnPropertyDescriptor(value, INSPECT_KEY);
			const hook =
				own !== undefined && "value" in own && WeakSetMethods.has(NAMESPACE_INSPECT_HOOKS, own.value)
					? own.value
					: function slothlet_routeInspect(depth, options, inspect) {
							const custom = Reflect.get(value, INSPECT_KEY);
							if (typeof custom === "function") return Reflect.apply(custom, proxy, [depth, options, inspect]);
							if (typeof depth === "number" && depth < 0) {
								return inspectLabel(
									typeof value === "function" ? `[Function: ${value.name}]` : Arrays.isArray(value) ? "[Array]" : "[Object]"
								);
							}
							return routeDisplay(value, proxy, routePath, typeof depth === "number" ? depth : null, new Map());
						};
			Reflect.defineProperty(shell, INSPECT_KEY, { __proto__: null, value: hook, writable: false, enumerable: false, configurable: true });
		};

		/**
		 * Give every object of slothlet's own in the namespace its inspect hook (see {@link defineNamespaceInspect}).
		 * @param {object} raw - A namespace object.
		 * @param {string} routePath - Its route.
		 * @returns {void}
		 */
		const hookNamespace = (raw, routePath) => {
			if (raw === null || typeof raw !== "object" || SetMethods.has(notHooked, raw) || !Reflect.isExtensible(raw)) return;
			if (Reflect.getOwnPropertyDescriptor(raw, INSPECT_KEY)) return;
			const prototype = Reflect.getPrototypeOf(raw);
			if (prototype !== null && prototype !== Reflect.getPrototypeOf({})) return;
			defineNamespaceInspect(raw, routePath);
			for (let ofIndex = 0, ofList = Reflect.ownKeys(raw); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				if (typeof key !== "string") continue;
				const descriptor = Reflect.getOwnPropertyDescriptor(raw, key);
				if ("value" in descriptor) hookNamespace(descriptor.value, `${routePath}.${key}`);
			}
		};

		/**
		 * The environment snapshot as the namespace holds it: a frozen copy carrying the inspect hook, which the frozen
		 * snapshot cannot take.
		 * @param {object|null} snapshot - The instance's snapshot.
		 * @returns {object|null} The copy.
		 */
		const inspectableSnapshot = (snapshot) => {
			if (!snapshot) return snapshot;
			const copy = Objects.create(Reflect.getPrototypeOf(snapshot));
			for (let ofIndex = 0, ofList = Reflect.ownKeys(snapshot); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const held = Reflect.getOwnPropertyDescriptor(snapshot, key);
				// Open and configurable, so the route proxy can leave out of a listing a variable the reader may not read (a
				// fixed member must be listed to everyone); changes are refused by the route proxy. The instance's own
				// snapshot stays frozen.
				Reflect.defineProperty(copy, key, {
					__proto__: null,
					value: held.value,
					writable: false,
					enumerable: held.enumerable,
					configurable: true
				});
			}
			defineNamespaceInspect(copy, "slothlet.env");
			return copy;
		};

		// Read version from package.json (Node only; a browser keeps "unknown" — no fs access, #123).
		// loadJson swallows read/parse failures (returns null), so no try/catch is needed here.
		let version = "unknown";
		if (isNode) {
			const pkg = loadJson(new URL("../../../package.json", import.meta.url));
			if (pkg?.version) version = pkg?.version;
		}

		/**
		 * What a namespace function hands back of an object the namespace shows (`diag.reference`, `diag.context`): the
		 * route proxy a read of it hands out, so a change through it is refused and a read of it is checked as a read
		 * through the namespace is. Any other object (a context record's data, which `context.set` changes, or the config's
		 * copy of the context) is handed as a copy: plain objects and arrays copied all the way down, so no change through
		 * it reaches the context or what the context shows; any other value in it (a class instance, a function, a Map) as
		 * it is, as `context.get(key)` hands it.
		 * @param {*} held - What the function would hand back.
		 * @param {Map<object, object>} [made] - Copies made so far, by original.
		 * @returns {*} What it hands back.
		 */
		const heldAsNamespace = (held, made = new Map()) => {
			if (held === null || typeof held !== "object") return held;
			const diag = namespace.diag;
			if (diag !== undefined && diag !== null) {
				if (held === diag.reference) return createInternalRouteProxy(held, "slothlet.diag.reference", namespaceSeen);
				if (held === diag.context) return createInternalRouteProxy(held, "slothlet.diag.context", namespaceSeen);
			}
			const prototype = Reflect.getPrototypeOf(held);
			const plain = Arrays.isArray(held) || prototype === null || prototype === Reflect.getPrototypeOf({});
			if (!plain) return held;
			if (MapMethods.has(made, held)) return MapMethods.get(made, held);
			const copy = Arrays.isArray(held) ? [] : Objects.create(prototype);
			MapMethods.set(made, held, copy);
			for (let ofIndex = 0, ofList = Objects.keys(held); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				copy[key] = heldAsNamespace(held[key], made);
			}
			return copy;
		};

		const namespace = {
			/**
			 * i18n translation helpers.
			 *
			 * @description
			 * Dev-facing convenience alias for the process-global Slothlet translation system.
			 * The i18n state is shared across all Slothlet instances in the current Node.js
			 * process (not per-instance). Prefer this for ergonomic access when you already
			 * have an API instance.
			 *
			 * @type {I18nNamespace}
			 */
			i18n: {
				// A locale that fails to load is warned about through this instance: its warning class.
				init: (options = {}) => initI18n({ SlothletWarning: slothlet.SlothletWarning, ...options }),
				language: {
					get: getLanguage,
					// A promise only where the load is asynchronous (a browser); `await` works everywhere.
					set: (lang) => setLanguage(lang, { SlothletWarning: slothlet.SlothletWarning })
				},
				translate,
				t
			},

			/**
			 * Slothlet version from package.json
			 * @type {string}
			 */
			version,

			/**
			 * Read-only facts about this instance.
			 * @type {Readonly<{id: string}>}
			 */
			instance: {
				/**
				 * This instance's id, read at access (a reload with a new id answers the new one).
				 * @returns {string} The id.
				 * @example
				 * api.slothlet.instance.id; // "slothlet_1794877110644_b1nk0g540"
				 */
				get id() {
					return slothlet.instanceID;
				}
			},

			/**
			 * Type state symbols to compare `api.slothlet.node(target).type` against
			 * @type {Object}
			 * @property {symbol} UNMATERIALIZED - Module not loaded yet
			 * @property {symbol} IN_FLIGHT - Materialization in progress
			 * @public
			 *
			 * @example
			 * if (api.slothlet.node(api.math).type === api.slothlet.types.IN_FLIGHT) {
			 *   console.log("Math module is loading...");
			 * }
			 */
			types: TYPE_STATES,

			/**
			 * API control object for hot reload operations
			 */
			api: {
				/**
				 * @param {string} apiPath - API path to add modules to.
				 * @param {string|string[]|Function|Record<string, unknown>} folderPath - What to mount: a directory to scan,
				 *   a single file (`.mjs`/`.cjs`/`.js`), or an array of file/folder paths. When an array is
				 *   provided, each path is processed sequentially and the return value is an array of
				 *   module ids in the same order. May also be inline content (synthetic / in-memory leaf, no
				 *   filesystem): a bare function mounts as one callable leaf; a plain object IS the export
				 *   map (its own keys mount as leaves — option-named keys included — never auto-extracted as
				 *   options); and an object with an `exports` key splits into content (`exports`) plus
				 *   sibling call-options (an explicit 3rd-arg option wins on conflict). Inline exports
				 *   flatten exactly as a file with those exports would.
				 * @param {object} [options={}] - Add options. A key not listed here throws `INVALID_CONFIG_UNKNOWN_KEY`.
				 * @param {string} [options.id] - The module id (generated when omitted).
				 * @param {object} [options.metadata] - Metadata attached to every mounted function.
				 * @param {string|object} [options.collision] - What happens when the mount meets an existing path; a string is
				 *   the mode alone.
				 * @param {string} [options.collision.mode] - Collision mode (same values as config `api.collision.mode`).
				 *   Locked unless config `api.collision.override` is true.
				 * @param {boolean} [options.collision.force] - Replace whatever is at the path, regardless of the mode.
				 * @param {boolean} [options.collision.mutate] - Merge into the existing node in place. Locked like `mode`.
				 * @param {boolean} [options.replay=true] - Whether `reload()` replays this add. Locked like `collision.mode`.
				 * @param {string|string[]} [options.hidden] - Globs (relative to the added folder) of files to leave out.
				 * @param {{ allow?: Array<string|object>, deny?: Array<string|object> }} [options.permissions] - Rules the
				 *   module mounts with.
				 * @param {object} [options.version] - Mount as one version of the path.
				 * @param {string} options.version.tag - The version tag (e.g. "v1", "2.3.0").
				 * @param {boolean} [options.version.default] - Mark this as the explicit default version.
				 * @param {object} [options.version.metadata] - Version metadata, stored in the version manager only.
				 * @returns {Promise<string|string[]>} Resolves with the module id, or an array of module ids
				 *   when `folderPath` is an array.
				 * @public
				 *
				 * @description
				 * Adds API modules from a folder into the current instance at runtime.
				 * With `options.version`, the module is mounted at `${options.version.tag}.${apiPath}` and a
				 * dispatcher proxy is created (or updated) at `${apiPath}`.
				 *
				 * @example
				 * await api.slothlet.api.add("plugins", "./plugins");
				 *
				 * @example
				 * // Synthetic / in-memory leaves (no filesystem)
				 * await api.slothlet.api.add("synth.greet", (name) => `Hello, ${name}`); // one callable leaf
				 * await api.slothlet.api.add("tools", { exports: { ping: () => "pong" } }); // named leaves
				 *
				 * @example
				 * // Versioned registration
				 * await api.slothlet.api.add("auth", "./api/v1", { version: { tag: "v1", default: true } });
				 * await api.slothlet.api.add("auth", "./api/v2", { version: { tag: "v2" } });
				 */
				add: async function slothlet_api_add(apiPath, folderPath, options = {}, ...extra) {
					// Check if add mutation is allowed
					if (!config.api?.mutations?.add) {
						throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "api", "add"] });
					}
					// api.add takes (path, source, options); a further argument would otherwise be dropped unread.
					if (extra.length > 0 && extra[0] !== undefined) {
						throw new slothlet.SlothletError("INVALID_ARGUMENT", {
							argument: "arguments",
							expected: "(path, source, options)",
							received: `${3 + extra.length} arguments`
						});
					}
					const read = runtime_readAddOptions(slothlet, folderPath, options);
					folderPath = read.source;
					const versionConfig = read.versionConfig;
					// collision.mode / collision.mutate / replay are init-time or internal policy, not
					// per-call knobs — honoring a per-call override could bypass the instance's collision
					// config (#380). Locked by default: they are IGNORED (kept out of the mount) but WARN
					// loudly instead of the old silent strip — a throw here could break a live app that
					// still passes them. Opt in with config.api.collision.override to honor
					// them. collision.force stays the always-available targeted escape hatch regardless.
					let effectiveOptions = read.options;
					if (!config.api?.collision?.override) {
						const passed = filterList(LOCKED_ADD_OPTIONS, (entry) => entry[0] in effectiveOptions);
						if (passed.length > 0) {
							// The warning prints unless the instance is silent (decided inside the warning, #838).
							new slothlet.SlothletWarning("WARNING_COLLISION_OPTION_LOCKED", {
								option: ArrayMethods.join(
									mapList(passed, (entry) => entry[1]),
									", "
								)
							});
							// Strip the locked options so the override does not take effect.
							const unlocked = {};
							for (let ofIndex = 0, ofList = Objects.keys(effectiveOptions); ofIndex < ofList.length; ofIndex++) {
								const key = ofList[ofIndex];
								if (!ArrayMethods.some(passed, (entry) => entry[0] === key)) unlocked[key] = effectiveOptions[key];
							}
							effectiveOptions = unlocked;
						}
					}
					// When allowed (or none passed) forward options as-is so a per-call override is honored;
					// collision.force / id / metadata pass through in every case.
					// Building the module runs its code — its top level, and its exports' getters and Proxy traps as the
					// build reads them — which is the module's, never the code of a module that asked for the add (#597).
					// Where the add was asked from and who asked for it are read from the running call, before anything
					// awaits: past an await the caller's own frames are gone.
					const resolvedFolder = runtime_resolveAddFolder(slothlet, folderPath);
					// The module asking for the add is read here, before the build runs as no module: the add's ownership
					// checks are that module's (#625).
					const writer = selfModuleReader(slothlet);
					const writerCeilings = selfModuleCeilings(slothlet, writer);
					// A run() / scope() changes a tree of its own, and a copy still reading this tree gets one before it changes.
					await treeWrite(slothlet);
					const build = () =>
						slothlet.handlers.apiManager.addApiComponent({
							apiPath,
							folderPath: resolvedFolder,
							options: effectiveOptions,
							versionConfig: versionConfig || null,
							writer,
							writerCeilings
						});
					const addResult = await runtime_buildAsNoModule(slothlet, build, resolvedFolder);
					// Stackable lifecycle routines (#341): a runtime mount can introduce new contributors
					// to an already-established routine chain — re-derive every chain's stacked callable
					// and root cascade so they reflect the newly mounted module(s). Does not re-fire
					// `mode: "startup"` routines (those run once, at the end of initial compose).
					// Without a RoutineManager there are no chains to rebuild.
					if (slothlet.handlers.routineManager) {
						await slothlet.handlers.routineManager.rebuildStacks(slothlet.api);
					}
					return addResult;
				},

				/**
				 * @param {string} target - API path or module ID to remove.
				 * @param {string} [id] - Optional module ID to scope the removal to. When given, `target` is the api
				 *   path and ONLY module `id`'s node at that path is removed — other modules sharing the path, and
				 *   that module's other mounts, are left untouched. Omit it for the whole-module (by id) or
				 *   whole-subtree (by path) removal.
				 * @returns {Promise<boolean>} True if something was removed, false if nothing matched.
				 * @public
				 *
				 * @description
				 * Removes API modules by apiPath or moduleID from the current instance. `remove(id)` removes
				 * every path the module owns; `remove(apiPath)` removes that path's whole subtree; and the
				 * two-argument `remove(apiPath, id)` removes only that module's single node at the path.
				 *
				 * @example
				 * await api.slothlet.api.remove("plugins.tools"); // by api path
				 * @example
				 * await api.slothlet.api.remove("plugins-core");  // by module id (all its paths)
				 * @example
				 * await api.slothlet.api.remove("plugins.tools", "plugins-core"); // just that module's node
				 */
				remove: async function slothlet_api_remove(target, id) {
					// Check if remove mutation is allowed
					if (!config.api?.mutations?.remove) {
						throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "api", "remove"] });
					}
					if (typeof target !== "string") {
						// A path or a module id — the caller meant an address into the api either way (#1358).
						throw new slothlet.SlothletError(
							"INVALID_ARGUMENT",
							{ argument: "target", expected: "string", received: typeof target },
							{ hint: "HINT_INVALID_ARGUMENT_PATH" }
						);
					}
					// The optional scoping module id, when supplied, must be a string.
					if (id !== undefined && typeof id !== "string") {
						throw new slothlet.SlothletError("INVALID_ARGUMENT", {
							argument: "id",
							expected: "string",
							received: typeof id
						});
					}
					// The module asking for the removal, read before anything awaits (#625).
					const writer = selfModuleReader(slothlet);
					// A run() / scope() changes a tree of its own, and a copy still reading this tree gets one before it changes.
					await treeWrite(slothlet);
					// Scoped: module `id`'s node at the path `target`. Unscoped: `target` is a path or a module id.
					const removeResult =
						id === undefined
							? await slothlet.handlers.apiManager.removeApiComponent(target, { scopedApiPath: undefined, writer })
							: await slothlet.handlers.apiManager.removeApiComponent(id, { scopedApiPath: target, writer });
					// Mirror add()'s rebuild above: a removal can leave 2+ contributors still stacked at a
					// path whose sole remaining live property is a bare function reinstalled by ownership's
					// "restore" (removeApiComponent never touches RoutineManager's stacked-callable
					// installs) — so a DIRECT call to that property silently drops every remaining
					// contributor except the one restore happened to reinstall, even though a `^`-anchored
					// cascade (reading RoutineManager.raw directly) still sees all of them (#372 review —
					// confirmed via a 3-contributor add/remove-one repro).
					// removeApiComponent needs the RoutineManager itself, so no removal gets here without one: the else arm is
					// unreachable. Kept as a guard, matching add() above.
					/* v8 ignore else */
					if (slothlet.handlers.routineManager) {
						await slothlet.handlers.routineManager.rebuildStacks(slothlet.api);
					}
					return removeResult;
				},

				/**
				 * @param {string} key - A moduleID returned by {@link add}, a mount endpoint or any api
				 *   path the module owns, or `"."` / `""` for the base load.
				 * @param {object} [options={}] - Enumeration options.
				 * @param {boolean} [options.details=false] - Return every owned path tagged with its kind
				 *   instead of the callable paths alone.
				 * @param {boolean} [options.private=false] - Include module-private members the
				 *   caller could not read. Host only — a module asking for it is refused.
				 * @returns {Promise<string[][]|Array<{path: string[], kind: "function"|"namespace"|"data"}>>}
				 *   Sorted callable leaf paths, or `{ path, kind }` records under `details`.
				 * @throws {SlothletError} INVALID_ARGUMENT when `key` is not a string, `options` is not an
				 *   object, or `options.details`/`options.private` is not a boolean.
				 * @throws {SlothletError} INVALID_CONFIG_UNKNOWN_KEY when `options` has a key other than `details`/`private`.
				 * @throws {SlothletError} PERMISSION_DENIED when a MODULE caller passes `private`.
				 * @throws {SlothletError} MODULE_UNKNOWN when the key resolves to no module.
				 * @public
				 *
				 * @description
				 * Enumerates the api paths a module owns, read from the loader's ownership records rather
				 * than by walking the live api object — so the answer is complete under lazy (the owned
				 * subtree is settled first) and reports the flattened callable paths a caller actually
				 * invokes. For the base load, the injected control tree (`slothlet.*`, `shutdown`,
				 * `destroy`) is not a module contribution and is excluded.
				 *
				 * Enumeration is a disclosure surface, so the answer is scoped to the CALLER:
				 * module-private members (#260) the caller could not read are omitted, which keeps this
				 * in step with the redaction `Object.keys` already performs on the composed surface. A
				 * module therefore sees its own module's privates and no other module's. `private`
				 * asks for the unredacted list and is host-only: reaching `slothlet.api.leaves` at all is
				 * gated like the rest of `slothlet.*`, but that gate says nothing about another module's
				 * privates, so a module cannot self-grant sight of them. With permissions disabled
				 * nothing is private and nothing is filtered.
				 *
				 * @example
				 * const moduleID = await api.slothlet.api.add("shop", "./ext/shop/api");
				 * await api.slothlet.api.leaves(moduleID); // [["shop", "connect"], ["shop", "search"]]
				 * await api.slothlet.api.leaves("shop"); // same, by mount endpoint
				 * await api.slothlet.api.leaves("shop", { details: true }); // [{ path: ["shop", "connect"], kind }, ...]
				 */
				leaves: async function slothlet_api_leaves(key, options = {}) {
					enforceInternalPermission("slothlet.api.leaves");
					if (typeof key !== "string") {
						// A moduleID or a mount endpoint — an address into the api either way (#1358).
						throw new slothlet.SlothletError(
							"INVALID_ARGUMENT",
							{ argument: "key", expected: "string", received: typeof key },
							{ hint: "HINT_INVALID_ARGUMENT_PATH" }
						);
					}
					// Same option-bag normalization the other public entry points use (see
					// PermissionManager.checkAccess): null and undefined both mean "no options", and a
					// wrong-shaped bag gets a named error rather than a raw TypeError from the first
					// property read.
					const normalizedOptions = options == null ? {} : options;
					if (typeof normalizedOptions !== "object" || Arrays.isArray(normalizedOptions)) {
						throw new slothlet.SlothletError("INVALID_ARGUMENT", {
							argument: "options",
							expected: "object with optional boolean details/private",
							received: Arrays.isArray(normalizedOptions) ? "array" : typeof normalizedOptions
						});
					}
					assertOptionKeys(normalizedOptions, "slothlet.api.leaves");
					const { details = false, private: includePrivate = false } = normalizedOptions;
					for (
						let ofIndex = 0,
							ofList = [
								["details", details],
								["private", includePrivate]
							];
						ofIndex < ofList.length;
						ofIndex++
					) {
						const ofEntry = ofList[ofIndex],
							name = ofEntry[0],
							value = ofEntry[1];
						if (typeof value !== "boolean") {
							throw new slothlet.SlothletError("INVALID_ARGUMENT", {
								argument: `options.${name}`,
								expected: "boolean",
								received: typeof value
							});
						}
					}
					const ownership = slothlet.handlers.ownership;

					// Enumeration is a disclosure surface, so it answers with what THIS caller may
					// reach. `slothlet.api.leaves` being reachable at all is gated above; that gate
					// says nothing about another module's module-private members (#260), which the
					// composed surface already redacts from `Object.keys`. Reading identity the same
					// way enforceInternalPermission does — a host caller has no currentWrapper.
					const leavesIdentity = slothlet.contextManager?.getCallerIdentity?.();
					const leavesCaller = leavesIdentity?.currentWrapper ?? null;
					if (includePrivate && leavesCaller) {
						// The unredacted list is a host/tooling capability. A module asking for it would
						// be self-granting sight of every other module's privates, so it is refused
						// rather than quietly downgraded to the redacted list.
						throw new slothlet.SlothletError("PERMISSION_DENIED", {
							// `apiPath` is set on every constructed wrapper, so the fallback guards a state
							// a module caller cannot be in — the same defensive read, with the same
							// justification, as enforceInternalPermission above.
							/* v8 ignore next */
							caller: leavesCaller.____slothletInternal?.apiPath ?? "",
							target: segmentsOf("slothlet.api.leaves:private")
						});
					}

					// Resolve the key to an owning module: moduleID first (the add() return value), then
					// mount endpoint, then any owned path — matching how remove()/reload() take either.
					let moduleID = null;
					if (key === "." || key === "") {
						moduleID = ArrayMethods.find(mapEntriesToArray(ownership.moduleEndpoints), (entry1) => {
							const endpoint = entry1[1];
							return endpoint === ".";
						})?.[0];
					} else if (MapMethods.has(ownership.moduleToPath, key)) {
						moduleID = key;
					} else {
						// Current owner first — the same resolution remove()/reload() use. Scanning the
						// endpoint map instead would return whichever moduleID was inserted first, which
						// is not the active owner once several live mounts share an endpoint.
						moduleID = ownership.getCurrentOwner(key)?.moduleID ?? null;
						if (!moduleID) {
							// A mount whose endpoint is not itself an owned path (it only registered
							// children) is still addressable by that endpoint.
							moduleID =
								ArrayMethods.find(mapEntriesToArray(ownership.moduleEndpoints), (entry2) => {
									const endpoint = entry2[1];
									return endpoint === key;
								})?.[0] ?? null;
						}
					}
					if (!moduleID || !MapMethods.has(ownership.moduleToPath, moduleID)) {
						throw new slothlet.SlothletError("MODULE_UNKNOWN", { key });
					}

					// Under lazy an untouched subtree has only namespace records — its leaf names genuinely
					// do not exist until the files load. Settle the owned subtree so the records are
					// complete; materialization itself registers the leaves.
					const endpoint = MapMethods.get(ownership.moduleEndpoints, moduleID);
					const boundApi = slothlet.boundApi;
					if (config.mode === "lazy" && boundApi) {
						// Cycle-safe rather than depth-capped. `apiDepth` is unbounded by default, so an
						// arbitrary cutoff would silently under-settle a legitimately deep tree and return
						// an incomplete answer — the exact failure this method exists to avoid. Wrapper
						// identities are stable across reads, so a visited set terminates on a
						// runtime-introduced cycle (a module assigning a parent onto a child) without
						// putting a ceiling on real depth.
						const seen = new WeakSet();
						// The endpoint is registry-resolved, so its path exists on the bound api by construction.
						let root = boundApi;
						if (endpoint !== ".") {
							for (let i = 0, segments = splitText(endpoint, "."); i < segments.length; i++) root = root[segments[i]];
						}
						// Child discovery cannot rely on live enumeration alone: the walk reads the composed
						// surface under the CALLER's permission context, and a module-private SUBDIRECTORY is
						// redacted from that enumeration while still being its own materialization unit — so
						// key-only discovery would never load it and the records would stay silently
						// incomplete, even under includePrivate. The ownership records supply the segments
						// enumeration cannot see — read LIVE per node, because a directory's namespace record
						// registers when its parent materializes, mid-walk; the property READ itself is not
						// key-gated, and the visited set absorbs the overlap between the two sources.
						//
						// An explicit stack, not recursion, for the same unbounded-depth reason: the walk's
						// depth is caller-controlled, and a recursive descent would turn a deep-but-finite
						// subtree into a call-stack overflow. A node carries its api path only while it is a
						// recorded path itself — runtime-grafted subtrees walk with a null path, so an
						// arbitrarily deep graft never accumulates path strings.
						const pending = [{ node: root, path: endpoint === "." ? "" : endpoint }];
						while (pending.length > 0) {
							const { node, path } = ArrayMethods.pop(pending);
							if (node === null || (typeof node !== "object" && typeof node !== "function")) continue;
							if (WeakSetMethods.has(seen, node)) continue;
							WeakSetMethods.add(seen, node);
							// Settling is slothlet's own bookkeeping: the node's state is read from its wrapper, not through the
							// caller's view, where a `__`-named marker would be held to the caller's rules (#816).
							const raw = resolveWrapper(nodeBehind(unwrapSelfView(node)));
							if (raw && raw.____slothletInternal.state.materialized === false) {
								await raw.___materialize();
							}
							const childKeys = setFrom(Objects.keys(node));
							// Read after the materialize await: that is what registers this node's children,
							// and a concurrent remove() may have deleted the record set entirely (the
							// post-settle re-check below turns that into the named error).
							const records = MapMethods.get(ownership.moduleToPath, moduleID);
							if (path !== null && records) {
								const prefix = path === "" ? "" : `${path}.`;
								for (const ownedPath of setValues(records)) {
									if (ownedPath === "" || (prefix !== "" && !StringMethods.startsWith(ownedPath, prefix))) continue;
									const rest =
										typeof ownedPath === "string" ? StringMethods.slice(ownedPath, prefix.length) : copyList(ownedPath, prefix.length);
									const segmentEnd = typeof rest === "string" ? StringMethods.indexOf(rest, ".") : ArrayMethods.indexOf(rest, ".");
									SetMethods.add(
										childKeys,
										segmentEnd === -1
											? rest
											: typeof rest === "string"
												? StringMethods.slice(rest, 0, segmentEnd)
												: copyList(rest, 0, segmentEnd)
									);
								}
							}
							for (const childKey of setValues(childKeys)) {
								// The injected control tree (slothlet/shutdown/destroy) lives ONLY on the
								// base-load root's plain object, so skip those names there and nowhere else.
								// The same names NESTED under a mount are legitimate module exports — reserved
								// only at the root, never below it (issue #176) — and skipping them at every
								// level left a nested `shop.shutdown.*` subtree unsettled under lazy.
								if (path === "" && (childKey === "slothlet" || childKey === "shutdown" || childKey === "destroy")) continue;
								let child;
								try {
									child = node[childKey];
								} catch {
									// A record-derived key can be a private TERMINAL export, and reading one is
									// caller-gated (unlike a private subdirectory's node, whose read passes). A
									// refused read owes the walk nothing: the terminal is already registered by
									// its file's materialization, and a subtree this caller cannot read it also
									// cannot see in its answer — settling stays scoped to the caller's reach.
									continue;
								}
								// A user-assigned wrap-on-set override contributes no owned module paths and can be an
								// arbitrarily deep runtime graft — walking it settles nothing and would pay a wrapper
								// materialization per level. Skip descending into it (#329 / #247 unbounded depth).
								const childWrapper = child ? resolveWrapper(child) : null;
								if (childWrapper?.____slothletInternal?.userAssigned) continue;
								const childPath = path === null ? null : path === "" ? childKey : `${path}.${childKey}`;
								listPush(pending, {
									node: child,
									path: (records == null ? undefined : SetMethods.has(records, childPath)) ? childPath : null
								});
							}
						}
					}

					// Settling above awaits, and the instance stays live across it — a concurrent
					// remove()/reload() can unregister this module while we wait. Re-check rather than
					// spreading `undefined` into a raw TypeError from inside the framework.
					if (!MapMethods.has(ownership.moduleToPath, moduleID)) {
						throw new slothlet.SlothletError("MODULE_UNKNOWN", { key });
					}

					// Classify from the records: the registered value names the kind, and a path with an
					// owned strict child is a namespace regardless of its own shape.
					const ownedPaths = filterList(setToArray(MapMethods.get(ownership.moduleToPath, moduleID)), (path) => {
						// No mount registers the empty-string root path in moduleToPath — the base load, a root
						// object mount, and a root folder mount all register named leaves — so this is a defensive
						// skip for a momentarily-inconsistent record, mirroring the settle guard above. The suite can't produce one.
						/* v8 ignore if */
						if (path === "") return false;
						if (
							endpoint === "." &&
							(path === "slothlet" || StringMethods.startsWith(path, "slothlet.") || path === "shutdown" || path === "destroy")
						)
							return false;
						// Drop a path only when ANOTHER module currently owns it — i.e. it has been taken
						// over on a shared mount — so leaves attributes it to the current owner, matching
						// how an endpoint key already resolves. A single unshared mount owns its whole
						// subtree (no-op). A path with no resolvable current owner (a momentarily
						// inconsistent record) is kept, not silently dropped — the resilience contract.
						const currentOwner = ownership.getCurrentOwner(path);
						return !currentOwner || currentOwner.moduleID === moduleID;
					});
					ArrayMethods.sort(ownedPaths);
					// Precomputed once. A path is a namespace iff some owned path has it as a strict
					// prefix; collecting each owned path's ancestors costs one pass over the segments,
					// where re-scanning the whole list per path was quadratic and showed up on modules
					// with many owned paths — including on the default (non-details) call, which
					// classifies every path to filter for callables.
					const namespaces = new Set();
					for (let ofIndex = 0, ofList = ownedPaths; ofIndex < ofList.length; ofIndex++) {
						const owned = ofList[ofIndex];
						let cut = StringMethods.lastIndexOf(owned, ".");
						while (cut > 0) {
							SetMethods.add(namespaces, typeof owned === "string" ? StringMethods.slice(owned, 0, cut) : copyList(owned, 0, cut));
							cut = StringMethods.lastIndexOf(owned, ".", cut - 1);
						}
					}
					const kindOf = (path) => {
						// A namespace is a path with an owned strict child — the registry granularity. That
						// check runs first, so a wrapper proxy's callable TARGET (callable regardless of the
						// impl) can never misreport a namespace: anything function-typed left after it is a
						// real callable leaf, and everything else — strings, numbers, childless object
						// exports — is data.
						if (SetMethods.has(namespaces, path)) return "namespace";
						const entry = ArrayMethods.find(
							MapMethods.get(ownership.pathToModule, path) ?? [],
							(candidate) => candidate.moduleID === moduleID
						);
						return typeof entry?.value === "function" ? "function" : "data";
					};

					// Redact the module-private members this caller could not read, so enumeration agrees
					// with the composed surface for the same caller. `includePrivate` (host only, gated
					// above) asks for the unredacted list — the tooling case this method exists for.
					// With permissions disabled nothing is private, so nothing is filtered and the
					// answer is exactly what it was before privacy existed.
					const permissionManager = slothlet.handlers?.permissionManager;
					let visiblePaths = ownedPaths;
					if (!includePrivate && permissionManager?.isEnabled?.()) {
						const callerPath = leavesCaller?.____slothletInternal?.apiPath ?? "";
						const callerFilePath = leavesCaller?.____slothletInternal?.filePath ?? null;
						const runtimeContext = slothlet.contextManager?.tryGetContext?.()?.context ?? null;
						visiblePaths = filterList(ownedPaths, (path) => {
							if (!permissionManager.isPrivateTarget(path)) return true;
							const entry = ArrayMethods.find(
								MapMethods.get(ownership.pathToModule, path) ?? [],
								(candidate) => candidate.moduleID === moduleID
							);
							// No `?? null` on the file path: checkAccess already defaults that parameter to
							// null, so the fallback only added an arm nothing could drive.
							return permissionManager.checkAccess(callerPath, path, callerFilePath, entry?.filePath, runtimeContext);
						});
					}

					// Reported as segments arrays (D-1); kindOf and the filters above work on the stored dotted form.
					if (details) {
						return mapList(visiblePaths, (path) => ({ path: segmentsOf(path), kind: kindOf(path) }));
					}
					return mapList(
						filterList(visiblePaths, (path) => kindOf(path) === "function"),
						(path) => segmentsOf(path)
					);
				},

				/**
				 * @param {string|null} [pathOrModuleId] - API path, module ID, or base module identifier.
				 *   Pass null, undefined, "", or "." to reload the base module.
				 *   Pass a string matching a loaded moduleID to reload that specific module.
				 *   Pass an API path string to reload the module(s) that contribute to that path.
				 * @param {Object} [options] - Optional reload options.
				 * @param {Object} [options.metadata] - Metadata to merge/update for the reloaded path.
				 *   Applied after the cache rebuild so it takes effect on all freshly-tagged wrappers.
				 * @returns {Promise<void>}
				 * @public
				 *
				 * @description
				 * Reloads API modules from disk, preserving wrapper references and custom properties.
				 * Requires `api.mutations.reload: true` in configuration.
				 *
				 * For base module reload, pass null, undefined, empty string, or ".".
				 * For specific module reload, pass the moduleID from an add operation.
				 * For path-based reload, pass a dot-separated API path - the system
				 * finds the owning cache(s) automatically (exact match, children,
				 * ownership history, or parent scope).
				 *
				 * @example
				 * // Reload the base module
				 * await api.slothlet.api.reload(".");
				 * await api.slothlet.api.reload();
				 *
				 * @example
				 * // Reload a specific API path
				 * await api.slothlet.api.reload("plugins");
				 *
				 * @example
				 * // Reload by module ID
				 * await api.slothlet.api.reload("myModule_abc123");
				 */
				reload: async function slothlet_api_reload(pathOrModuleId, options) {
					// Check if reload mutation is allowed
					if (!config.api?.mutations?.reload) {
						throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "api", "reload"] });
					}
					assertOptionKeys(options, "slothlet.api.reload");
					// The module asking for the reload, read before anything awaits (#625).
					const writer = selfModuleReader(slothlet);
					// A run() / scope() changes a tree of its own, and a copy still reading this tree gets one before it changes.
					await treeWrite(slothlet);

					// Normalize base module identifiers: null, undefined, "", "." all mean base module
					if (pathOrModuleId == null || pathOrModuleId === "" || pathOrModuleId === ".") {
						// Module code rebuilds only what it may write (#625): the base reaches the whole tree.
						slothlet.handlers.apiManager.assertModuleReload(null, "", writer);
						return runtime_buildAsNoModule(slothlet, () => slothlet.handlers.apiManager.reloadApiComponent({ apiPath: ".", options }));
					}

					if (typeof pathOrModuleId !== "string") {
						// A path or a module id — the caller meant an address into the api either way (#1358).
						throw new slothlet.SlothletError(
							"INVALID_ARGUMENT",
							{ argument: "pathOrModuleId", expected: "string, null, undefined, or '.'", received: typeof pathOrModuleId },
							{ hint: "HINT_INVALID_ARGUMENT_PATH" }
						);
					}

					// Check if string matches a loaded moduleID
					const isModuleId = ArrayMethods.some(slothlet.handlers.apiManager.state.addHistory, (entry) => entry.moduleID === pathOrModuleId);

					if (isModuleId) {
						// Module code rebuilds only what it may write (#625).
						slothlet.handlers.apiManager.assertModuleReload(pathOrModuleId, null, writer);
						return runtime_buildAsNoModule(slothlet, () =>
							slothlet.handlers.apiManager.reloadApiComponent({ moduleID: pathOrModuleId, options })
						);
					}

					// Treat as API path - validate it exists in the user-facing API
					const normalizedPath = slothlet.handlers.apiManager.normalizeApiPath(pathOrModuleId).apiPath;
					const pathParts = splitText(normalizedPath, ".");
					// A loaded module's endpoint is reloadable even while nothing is live there: a scoped removal that
					// emptied it pruned the namespace, and the reload puts the module's members back.
					const cacheManager = slothlet.handlers.apiCacheManager;
					const isLoadedEndpoint = ArrayMethods.some(
						cacheManager.getAllModuleIDs(),
						(id) => cacheManager.get(id).endpoint === normalizedPath
					);
					let current = slothlet.api;
					for (let i = 0; i < pathParts.length; i++) {
						const part = pathParts[i];
						if (!current || (typeof current !== "object" && typeof current !== "function")) {
							current = undefined;
							break;
						}
						current = current[part];
					}

					if (current === undefined && !isLoadedEndpoint) {
						throw new slothlet.SlothletError("API_PATH_NOT_FOUND", {
							path: segmentsOf(pathOrModuleId)
						});
					}

					// Module code rebuilds only what it may write (#625).
					slothlet.handlers.apiManager.assertModuleReload(null, normalizedPath, writer);
					// Reload by API path - _findAffectedCaches resolves which caches to rebuild
					return runtime_buildAsNoModule(slothlet, () =>
						slothlet.handlers.apiManager.reloadApiComponent({ apiPath: normalizedPath, options })
					);
				},

				/**
				 * Module discovery + mount sub-namespace. Wraps the ModuleManager handler.
				 * Provides the discover/sort/add/remove pipeline for slothlet plugin modules
				 * shipped as separate npm packages with `slothlet.module.json` manifests.
				 *
				 * See `docs/MODULE-DISCOVERY.md` for the canonical reference and the
				 * `MODULE_*` i18n entries for the full surface and error codes.
				 */
				modules: {
					/**
					 * @param {import("../helpers/module-discovery.mjs").DiscoverOptions} [options]
					 * @returns {Promise<import("../helpers/module-discovery.mjs").DiscoverResult[]>}
					 */
					discover: function slothlet_modules_discover(options) {
						return slothlet.handlers.moduleManager.discover(options);
					},

					/**
					 * @param {import("../helpers/module-discovery.mjs").DiscoverResult[]} results
					 * @param {(a, b) => number} [comparator]
					 * @returns {import("../helpers/module-discovery.mjs").DiscoverResult[]}
					 */
					sort: function slothlet_modules_sort(results, comparator) {
						return slothlet.handlers.moduleManager.sort(results, comparator);
					},

					/**
					 * Mount modules. The target says which:
					 * - a package name, or a result this instance's `discover()` / `cache.get()` returned: mounts that one module;
					 * - an array of those: mounts the batch;
					 * - nothing (or only an options object): runs `discover()`, `sort()` and mounts every result.
					 * Only results this instance's discovery returned count as a result; any other object is the options.
					 * @param {string|import("../helpers/module-discovery.mjs").DiscoverResult|Array<string|import("../helpers/module-discovery.mjs").DiscoverResult>|object} [target]
					 * @param {object} [options] - `collision`, `version` (one module), `failure` and `concurrency` (a batch or a
					 *   discover run), `discover` (the discover options) and `sort` (a comparator, discover run only).
					 * @returns {Promise<*>} The mount result (one module) or the batch result.
					 * @example
					 * await api.slothlet.api.modules.add("@org/driver");
					 * await api.slothlet.api.modules.add(["@org/a", "@org/b"], { concurrency: 2 });
					 * await api.slothlet.api.modules.add({ discover: { prefix: "@org/" } });
					 */
					add: async function slothlet_modules_add(target, options) {
						if (!config.api?.mutations?.add) {
							throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "api", "modules", "add"] });
						}
						// The calling module, read before any await (#625): see ModuleManager#addModule.
						const writer = selfModuleReader(slothlet);
						// A run() / scope() changes a tree of its own, and a copy still reading this tree gets one before it changes.
						await treeWrite(slothlet);
						const manager = slothlet.handlers.moduleManager;
						// One argument that is a plain object this instance's discovery did not return is the options of a discover run.
						if (target !== null && typeof target === "object" && !Arrays.isArray(target) && !manager.issued(target)) {
							if (options !== undefined) {
								throw new slothlet.SlothletError("INVALID_ARGUMENT", {
									argument: "target",
									expected: "module name, discover result or array of them",
									received: "object"
								});
							}
							options = target;
							target = undefined;
						}
						// Only a missing target is a discover run; `null` is a wrong argument, as for any other non-name.
						if (target === undefined) {
							const given = options ?? {};
							assertOptionKeys(given, "slothlet.api.modules.add.run", "slothlet.api.modules.add");
							const { sort: comparator, discover: discoverOptions = {}, collision, failure, concurrency } = given;
							const found = await manager.discover(discoverOptions);
							const ordered = manager.sort(found, comparator);
							return manager.addModules(ordered, { collision, failure, concurrency }, writer);
						}
						if (Arrays.isArray(target)) return manager.addModules(target, options, writer);
						return manager.addModule(target, options, writer);
					},

					/**
					 * @param {string} name
					 * @param {{version?: string}} [opts]
					 * @returns {Promise<boolean>}
					 */
					remove: async function slothlet_modules_remove(name, opts) {
						if (!config.api?.mutations?.remove) {
							throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "api", "modules", "remove"] });
						}
						// The calling module, read before any await (#625): see ModuleManager#removeModule.
						const writer = selfModuleReader(slothlet);
						// A run() / scope() changes a tree of its own, and a copy still reading this tree gets one before it changes.
						await treeWrite(slothlet);
						return slothlet.handlers.moduleManager.removeModule(name, opts, writer);
					},

					/**
					 * The discovery cache: what the last `discover()` found.
					 * @type {object}
					 */
					cache: {
						/**
						 * @returns {import("../helpers/module-discovery.mjs").DiscoverResult[]} Snapshot of the current discovery cache.
						 */
						get: function slothlet_modules_cache_get() {
							return slothlet.handlers.moduleManager.getDiscoveryCache();
						},

						/**
						 * Empty the discovery cache. Does not unmount any modules.
						 * @returns {void}
						 */
						clear: function slothlet_modules_cache_clear() {
							return slothlet.handlers.moduleManager.clearDiscoveryCache();
						}
					},

					/**
					 * @returns {import("../handlers/module-manager.mjs").MountResult[]} Mounts whose package+version no longer appears in the discovery cache (S3b).
					 */
					stale: function slothlet_modules_stale() {
						return slothlet.handlers.moduleManager.getStaleMounts();
					}
				}
			},

			/**
			 * @param {string} str - String to sanitize (e.g., filename, path segment)
			 * @returns {string} Sanitized property name safe for API use
			 * @public
			 *
			 * @description
			 * Sanitizes a string using the same rules applied during API path construction,
			 * including any sanitize options set in the Slothlet config.
			 * Useful for predicting what API path a given filename will become.
			 *
			 * @example
			 * api.slothlet.sanitize("my-module.mjs")  // => "myModule"
			 * api.slothlet.sanitize("auto-IP.mjs")    // => "autoIP"
			 */
			sanitize: function slothlet_sanitize(str) {
				if (typeof str !== "string") {
					throw new slothlet.SlothletError("INVALID_ARGUMENT", {
						argument: "str",
						expected: "string",
						received: typeof str
					});
				}
				return slothlet.helpers.sanitize.sanitizePropertyName(str, slothlet.config.sanitize || {});
			},

			/**
			 * Whether two values are the same object once slothlet's own layers are taken off each.
			 * @param {*} a - One value.
			 * @param {*} b - The other.
			 * @returns {boolean} True when `a` and `b` stand for the same object (or are the same primitive, as
			 *   `Object.is` tells), false otherwise.
			 * @public
			 *
			 * @description
			 * What `self` hands a module can be a layer over the object a module holds itself: a node over its module's
			 * value, a class prototype's handle over the prototype, a view over a value handed between modules. `===`
			 * compares the layers; `same` compares what they stand for. It reads only slothlet's own records, runs none of
			 * the values' code, and grants nothing: it answers only a boolean.
			 *
			 * @example
			 * // In a module that imported Box itself, under permissions on:
			 * self.owner.Box.prototype === Box.prototype;              // false: the reader holds the prototype's handle
			 * self.slothlet.same(self.owner.Box.prototype, Box.prototype); // true
			 * self.slothlet.same(self.owner.Foo.prototype, self.owner.Alias.prototype); // true: one prototype, two handles
			 */
			same: function slothlet_same(a, b) {
				return sameValue(a, b);
			},

			/**
			 * Freeze caller identity onto a callback so it always runs as the registering module.
			 * @param {Function} fn - The callback whose caller identity should be pinned.
			 * @returns {Function} A wrapper that invokes `fn` with the frozen caller identity.
			 * @throws {SlothletError} INVALID_ARGUMENT when `fn` is not a function.
			 * @public
			 *
			 * @description
			 * Callbacks stored in plain arrays — Fastify's `server.addHook()`, third-party
			 * event registries, and similar mechanisms — never pass through slothlet's
			 * `EventEmitter` patch, so they inherit whatever async context happens to be
			 * ambient when they fire. A `self.*` call inside such a callback is then attributed
			 * to the wrong module and permission rules keyed to the registering module fail.
			 *
			 * `pin` captures the registering module's `currentWrapper` at call time and,
			 * on every invocation of the returned wrapper, overrides **only** the caller
			 * identity on the live context store. The request-scoped context set later in the
			 * lifecycle stays live and visible; `self` stays the live proxy. This is
			 * intentionally not `AsyncResource.bind` — use {@link bind} to freeze the whole
			 * async context.
			 *
			 * Called with no active context (no module wrapper to capture) it is a no-op
			 * passthrough — `pin` is meaningful only when called from inside a module
			 * (during `init()` or a request).
			 *
			 * Errors thrown by `fn` propagate unchanged — the original error type, `code`,
			 * and `status` are preserved, never re-typed as `CONTEXT_EXECUTION_FAILED`.
			 *
			 * **Runtime-mode caveat.** In **async** runtime mode the pinned identity propagates
			 * through `AsyncLocalStorage` for the callback's entire async lifetime — `self.*`
			 * calls after an `await` still resolve to the registering module. In **live** runtime
			 * mode the caller is pinned only for the **synchronous** portion of `fn`: the live
			 * context manager restores the previous wrapper as soon as `fn` returns its promise.
			 * Once that synchronous stack has unwound there may be **no slothlet caller at all**,
			 * so an async callback that `await`s before calling `self.*` resumes under whatever
			 * context is then active — typically none, and an identity check sees `unknown`.
			 * Live mode keeps no per-async-task context, so this cannot be preserved across
			 * awaits — use **async** runtime mode for async callbacks (such as `async` Fastify
			 * hooks) that must keep locked identity past their first `await`.
			 *
			 * @example
			 * // Inside a module's init(): pin caller identity onto a Fastify hook.
			 * // Async hook → use async runtime mode so identity survives awaits.
			 * server.addHook("onRequest", self.slothlet.pin(handler));
			 */
			pin: function slothlet_pin(fn) {
				// Enforced here as well as on the route, as pin.caller is: a reference the host hands a module is a plain
				// function, and the module calling it is still refused.
				enforceInternalPermission("slothlet.pin");
				if (typeof fn !== "function") {
					throw new slothlet.SlothletError("INVALID_ARGUMENT", {
						argument: "fn",
						expected: "function",
						received: typeof fn
					});
				}
				// Capture the registering module's identity now (null when called outside a module).
				// Resolved per flow: the whole point of pin is to pin *this* module, so reading
				// the live runtime's shared field could pin whichever module happened to enter last.
				// Scoped to this instance, as enforcement is: with another instance in flight the live
				// runtime's shared active-instance field can name that one instead (#592).
				const capturedIdentity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
				// The internal-permission enforcement above already refuses an unattributable caller, so an
				// unresolved identity cannot reach this capture today; kept so the capture itself can never
				// fall through to the unpinned passthrough if that enforcement point moves (#633). The
				// state can occur when a registration runs with an identity the runtime cannot attribute —
				// two api paths of one module suspended while the code registering runs in a file they both
				// import (#512), code no suspended call accounts for with no node a module kept to answer
				// for it (#661), or code of a module still being built. Under permissions mode "disabled" it steps aside: nothing is checked there.
				/* v8 ignore next 3 */
				if (slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && capturedIdentity?.unresolved) {
					throw new slothlet.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("slothlet.pin") });
				}
				const capturedWrapper = capturedIdentity?.currentWrapper ?? null;
				// Code a caller supplied to another call pins as that caller under the call as its ceiling, so
				// the pin cannot carry it past what the call it ran inside may do (#597).
				const capturedCeiling = capturedIdentity?.ceiling ?? null;
				// No wrapper to capture — return `fn` itself so this is a true no-op
				// passthrough. Wrapping would still route through runInContext(), which
				// creates/switches to this instance's context instead of leaving `fn`'s
				// own ambient context untouched.
				if (!capturedWrapper) return fn;
				const locked = function slothlet_lockedCaller(...args) {
					// rawErrors: a locked framework callback must surface its own errors
					// unchanged, not re-typed as CONTEXT_EXECUTION_FAILED.
					// instanceID/contextManager are resolved live off the long-lived
					// slothlet object so a callback held across a reload() (which swaps
					// both) still targets the current instance.
					return slothlet.contextManager.runInContext(slothlet.instanceID, fn, this, args, capturedWrapper, true, false, capturedCeiling);
				};
				// Parity with the EventEmitter patch metadata.
				locked.____slothletOriginal = fn;
				return markCallerLocked(locked);
			},

			/**
			 * Freeze the entire async context onto a callback (re-export of `AsyncResource.bind` on the async runtime).
			 * @param {Function} fn - The callback to bind.
			 * @returns {Function} The bound callback.
			 * @throws {SlothletError} INVALID_ARGUMENT when `fn` is not a function.
			 * @public
			 *
			 * @description
			 * Unlike {@link pin}, which overrides only the caller identity and leaves the request-scoped context live,
			 * `bind` freezes the **entire** context captured at registration time: slothlet's caller and request context
			 * (the running `run()` / `scope()` included). On the **async** runtime it is Node's `AsyncResource.bind`, so
			 * every `AsyncLocalStorage` is frozen with it. On the **live** runtime, which uses no `node:async_hooks`, the
			 * live context manager binds the flow and caller the callback was bound in, as it does for a function an
			 * `AsyncResource` runs.
			 *
			 * @example
			 * server.addHook("onRequest", self.slothlet.bind(handler));
			 */
			bind: function slothlet_bind(fn) {
				// Enforced here as well as on the route, as pin is.
				enforceInternalPermission("slothlet.bind");
				if (typeof fn !== "function") {
					throw new slothlet.SlothletError("INVALID_ARGUMENT", {
						argument: "fn",
						expected: "function",
						received: typeof fn
					});
				}
				// The live runtime binds through its own manager: the flow and caller bound in are what the callback runs in.
				if (slothlet.contextManager?.kind === "live") return pinScopeToCurrentCaller(fn);
				// A host whose node:async_hooks has no AsyncResource has nothing to bind with, so bind is identity (`: fn`).
				return AsyncResource ? AsyncResource.bind(fn, "slothlet-bound") : fn;
			},

			/**
			 * Context API for per-request context isolation.
			 * @type {object}
			 */
			context: {
				/**
				 * Get context value or full context object.
				 * @param {string} [key] - Optional key to get specific value
				 * @returns {*} Context value if key provided, full context object if no key
				 * @public
				 */
				get: (key) => {
					refuseShutDownContext(slothlet, "get");
					// SIMPLIFIED APPROACH: Just lookup by instance ID
					// With child instance approach, we always find the right context by current instanceID

					// For live mode, use currentInstanceID tracking
					if (slothlet.contextManager?.kind === "live") {
						const currentID = slothlet.contextManager.currentInstanceID;

						// Check if current is this instance or a child of this instance.
						// Also check parentInstanceID so that child __run_ contexts created
						// before a reload() (whose base instanceID changed) still resolve.
						if (currentID) {
							const activeStore = MapMethods.get(slothlet.contextManager.instances, currentID);
							const isOurInstance =
								currentID === slothlet.instanceID ||
								StringMethods.startsWith(currentID, slothlet.instanceID + "__run_") ||
								activeStore?.parentInstanceID === slothlet.instanceID;

							if (isOurInstance && activeStore) {
								return key ? activeStore.context[key] : { ...activeStore.context };
							}
						}

						// Fallback to base instance. Its record is there until shutdown, which refuseShutDownContext refused above.
						const store = MapMethods.get(slothlet.contextManager.instances, slothlet.instanceID);
						return key ? store.context[key] : { ...store.context };
					}

					// For async mode, get current store from ALS and lookup by its instanceID
					if (slothlet.contextManager?.kind === "async") {
						let currentStore = slothlet.contextManager.tryGetContext();

						// If we're in a .run() scope, currentStore will be the child instance
						// If we're not in .run(), get base store for this instance
						if (!currentStore) {
							// The instance's base record, there until shutdown (refused above).
							const baseContext = MapMethods.get(slothlet.contextManager.instances, slothlet.instanceID).context;
							return key ? baseContext[key] : { ...baseContext };
						}

						// Check if current store belongs to this instance (base or child)
						// A run's store names the instance by the ID it had when the run started, which a reload or restart
						// since replaced for a run torn down before it: the store's own instance link says whose it is.
						const isOurInstance =
							currentStore.instanceID === slothlet.instanceID ||
							currentStore.parentInstanceID === slothlet.instanceID ||
							(currentStore.parentInstanceID && currentStore.slothlet === slothlet) ||
							StringMethods.startsWith(currentStore.instanceID, slothlet.instanceID + "__run_");

						if (isOurInstance) {
							// We're in our own context (either base or .run() child)
							return key ? currentStore.context[key] : { ...currentStore.context };
						}

						// We're in a different instance's context - return our base context
						const baseContext = MapMethods.get(slothlet.contextManager.instances, slothlet.instanceID).context;
						return key ? baseContext[key] : { ...baseContext };
					}

					// Fallback for unknown context manager type — only reachable if a
					// third-party contextManager is injected that is neither AsyncContextManager
					// nor LiveContextManager. slothlet.context is set by load(), so `|| {}` guards a read before load, which no
					// caller can make.
					/* v8 ignore start */
					const baseContext = slothlet.context || {};
					/* v8 ignore stop */
					return key ? baseContext[key] : { ...baseContext };
				},

				/**
				 * Change the instance-level context every leaf reads: `set(key, value)` for one key, `set(object)` for
				 * several. A `run()` / `scope()` in progress sees the new value too, except for the keys it supplied
				 * itself (or protected / owned), which still win inside it. Host only by default: module code needs a rule
				 * allowing `slothlet.context.set`. A key owned or protected by the active `scope()` is enforced as a
				 * runtime `context` write is (`CONTEXT_KEY_PROTECTED`).
				 * @param {string|object} keyOrValues - The key to set, or an object of keys and values.
				 * @param {*} [value] - The value, when a key is given.
				 * @returns {void}
				 * @throws {SlothletError} INVALID_ARGUMENT for anything but a key string or a plain object, or a key such
				 *   as `__proto__`; CONTEXT_KEY_PROTECTED for a key the active scope protects or another owner owns.
				 * @public
				 * @example
				 * api.slothlet.context.set("tenant", "acme");
				 * api.slothlet.context.set({ tenant: "acme", region: "eu" });
				 */
				set: (...args) => {
					refuseShutDownContext(slothlet, "set");
					const keyOrValues = args[0];
					let entries;
					if (typeof keyOrValues === "string" && args.length >= 2) {
						entries = [[keyOrValues, args[1]]];
					} else if (args.length === 1 && keyOrValues !== null && typeof keyOrValues === "object" && !Arrays.isArray(keyOrValues)) {
						entries = Objects.entries(keyOrValues);
					} else {
						throw new slothlet.SlothletError("INVALID_ARGUMENT", {
							argument: "keyOrValues",
							expected: "a key and a value, or an object",
							received: describeScopeReceived(keyOrValues)
						});
					}
					for (let i = 0; i < entries.length; i++) {
						const key = entries[i][0];
						if (key === "__proto__" || key === "constructor" || key === "prototype") {
							throw new slothlet.SlothletError("INVALID_ARGUMENT", {
								argument: "key",
								expected: "a context key other than __proto__, constructor or prototype",
								received: key
							});
						}
					}
					const contextManager = slothlet.contextManager;
					const instances = contextManager.instances;
					const instanceID = slothlet.instanceID;
					const ours = (store) =>
						!!store &&
						(store.instanceID === instanceID ||
							store.parentInstanceID === instanceID ||
							StringMethods.startsWith(store.instanceID, instanceID + "__run_"));
					// The active store, when the call runs inside this instance's base or one of its run()/scope() stores:
					// a key that store protects, or that another owner owns there, is refused as a runtime write is.
					const active =
						contextManager?.kind === "live"
							? contextManager.currentInstanceID
								? MapMethods.get(instances, contextManager.currentInstanceID)
								: null
							: contextManager.tryGetContext();
					if (ours(active)) {
						for (let i = 0; i < entries.length; i++) trustedRootOwn.enforceContextKeyWrite(active, entries[i][0]);
					}
					// The base context is the instance's own: plain assignment, as on any object. Its record is there until
					// shutdown, which refuseShutDownContext refused above.
					const baseContext = MapMethods.get(instances, instanceID).context;
					for (let i = 0; i < entries.length; i++) baseContext[entries[i][0]] = entries[i][1];
					if (slothlet.context !== baseContext && slothlet.context) {
						for (let i = 0; i < entries.length; i++) slothlet.context[entries[i][0]] = entries[i][1];
					}
					// A run()/scope() in progress keeps the context it started with: its copy, taken when it opened, is the
					// instance's context as of that moment, and a change made after it does not reach it.
				},

				/**
				 * Diagnostics about this instance's context (for testing/debugging), on either runtime.
				 * @returns {{ instance: string, runtime: "async"|"live", at: number|null, base: object|null, context: object|null, current: { context: object, nested: boolean }|null }}
				 *   This instance's id, the runtime it runs on, when its context record was made, the context it started
				 *   with, its context now, and the running call's context (with whether it is a nested run/scope), or null.
				 * @internal
				 */
				diagnostics: () => {
					// Answers undefined on an instance configured without diagnostics.
					if (!slothlet.config?.diagnostics) return undefined;
					// This instance only (#837): the manager is process-wide, so nothing about the other instances it
					// serves is reported. `context` is the context data alone; the manager's own state is `runtime`.
					const info = slothlet.contextManager.getInstanceDiagnostics(slothlet.instanceID);
					return {
						instance: slothlet.instanceID,
						runtime: info.type,
						at: info.at,
						base: heldAsNamespace(slothlet.context),
						context: heldAsNamespace(info.context),
						current: info.current ? { ...info.current, context: heldAsNamespace(info.current.context) } : info.current
					};
				},

				/**
				 * Execute a callback with isolated context data.
				 * @param {Object} contextData - Context data to merge
				 * @param {Function} callback - Function to execute
				 * @param {...*} args - Additional arguments to pass to callback
				 * @returns {Promise<*>} Result of callback execution
				 * @public
				 *
				 * @description
				 * `run.self(contextData, callback, ...args)` is the same, with the run's own view handed to the callback
				 * first: `callback(view, ...args)`. Inside a run `api` is the instance; a change made through `view` stays
				 * in the run as one through a module's `self` there does.
				 */
				run: this.createRunFunction(),

				/**
				 * Execute a function with isolated context using structured options.
				 * @param {Object} options - Scope options
				 * @param {Object} options.context - Context data to merge
				 * @param {Function} options.fn - Function to execute
				 * @param {Array} [options.args] - Arguments array for the function
				 * @param {string} [options.merge] - Merge strategy: "shallow" or "deep"
				 * @param {string[]} [options.protect] - Context keys to lock write-once/unowned for the
				 *   scope: after their initial value is set from `context`, any later write via the runtime
				 *   `context` proxy throws `CONTEXT_KEY_PROTECTED`. Owner-locking is declared ONLY here —
				 *   never through `run()`'s positional arguments (its 3rd+ args are forwarded to the callback).
				 * @param {Object<string,string>} [options.owners] - Map of context key → owner identity (a
				 *   caller apiPath). Only that owner may write the key; other writers throw
				 *   `CONTEXT_KEY_PROTECTED`. A nested `scope()` cannot re-own a key owned by another owner
				 *   (`CONTEXT_KEY_OWNED`).
				 * @param {boolean} [options.self=false] - Call `fn` as `fn(view, ...args)`, where `view` is the run's own
				 *   view: what module code's `self` resolves to in the run (see `run.self`).
				 * @returns {Promise<*>} Result of function execution
				 * @public
				 */
				scope: this.createScopeFunction()
			},

			/**
			 * Hook API for intercepting function calls.
			 * @type {object}
			 */
			hook: {
				/**
				 * Register a hook for API functions.
				 * @param {string} typePattern - Path pattern then hook type, `"pattern:type"` (e.g. `"math.*:before"`).
				 * @param {function} handler - Hook handler function
				 * @param {object} [options={}] - Hook options
				 * @param {string} [options.id] - Unique identifier (auto-generated if not provided)
				 * @param {number} [options.priority=0] - Higher = earlier execution
				 * @param {string} [options.subset=DEFAULT_HOOK_SUBSET] - Phase: "before", "primary", or "after" (`DEFAULT_HOOK_SUBSET` / `HOOK_SUBSETS` in `handlers/hook-manager.mjs`)
				 * @param {boolean} [options.async] - Declare a before/after/around handler asynchronous when the native async brand cannot show it
				 * @param {string} [options.pattern] - Path pattern; overrides the one in `typePattern`
				 * @param {boolean} [options.pin=true] - Pin the registering module's identity onto the handler
				 * @param {{ enabled?: boolean, dispatcher?: Function }} [options.versioning] - Resolve the pattern through version
				 *   dispatch (`enabled`), or through this hook's own `dispatcher(allVersions, caller)`
				 * @returns {string} Hook ID
				 * @public
				 *
				 * @example
				 * api.slothlet.hook.on("math.*:before", ({ args }) => {
				 *   console.log("Calling math function with:", args);
				 *   return args;
				 * });
				 *
				 * @example
				 * // around: wrap the rest of the pipeline; next() runs it and returns its result
				 * api.slothlet.hook.on("db.**:around", ({ next, entry }) => (entry ? db.transaction(() => next()) : next()));
				 */
				on: function slothlet_hook_on(typePattern, handler, options = {}) {
					if (!slothlet.handlers?.hookManager) {
						throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
					}
					assertOptionKeys(options, "slothlet.hook.on");
					return slothlet.handlers.hookManager.on(typePattern, handler, options);
				},

				/**
				 * Remove hooks matching filter criteria.
				 * @param {object} [filter={}] - Filter criteria
				 * @param {string} [filter.id] - Remove hook by ID
				 * @param {string} [filter.type] - Remove hooks by type (before/after/always/error/around)
				 * @param {string} [filter.pattern] - Remove hooks matching pattern
				 * @returns {number} Number of hooks removed
				 * @public
				 *
				 * @example
				 * api.slothlet.hook.remove({ id: "my-hook" });
				 * api.slothlet.hook.remove({ type: "before", pattern: "math.*" });
				 */
				remove: function slothlet_hook_remove(filter = {}) {
					if (!slothlet.handlers?.hookManager) {
						throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
					}
					assertOptionKeys(filter, "slothlet.hook.filter", "slothlet.hook.remove");
					return slothlet.handlers.hookManager.remove(filter);
				},

				/**
				 * Alias for remove() - removes hooks matching filter.
				 * @param {object} [filter={}] - Filter criteria
				 * @returns {number} Number of hooks removed
				 * @public
				 */
				clear: function slothlet_hook_clear(filter = {}) {
					return this.remove(filter);
				},

				/**
				 * Alias for remove() for V2 compatibility - removes hooks by ID.
				 * @param {string|object} idOrFilter - Hook ID (string) or filter object
				 * @returns {number} Number of hooks removed
				 * @public
				 *
				 * @example
				 * api.slothlet.hook.off("my-hook"); // Remove by ID
				 * api.slothlet.hook.off({ pattern: "math.*" }); // Remove by pattern
				 */
				off: function slothlet_hook_off(idOrFilter) {
					if (!slothlet.handlers?.hookManager) {
						throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
					}
					// If string, treat as ID
					const filter = typeof idOrFilter === "string" ? { id: idOrFilter } : idOrFilter;
					assertOptionKeys(filter, "slothlet.hook.filter", "slothlet.hook.off");
					return slothlet.handlers.hookManager.remove(filter);
				},

				/**
				 * Enable hooks matching filter criteria.
				 * @param {object} [filter={}] - Filter criteria (empty = enable all)
				 * @param {string} [filter.id] - Enable hook by ID
				 * @param {string} [filter.type] - Enable hooks by type
				 * @param {string} [filter.pattern] - Enable hooks matching pattern
				 * @returns {number} Number of hooks enabled
				 * @public
				 *
				 * @example
				 * api.slothlet.hook.enable(); // Enable all
				 * api.slothlet.hook.enable({ pattern: "math.*" });
				 */
				enable: function slothlet_hook_enable(filter = {}) {
					if (!slothlet.handlers?.hookManager) {
						throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
					}
					assertOptionKeys(filter, "slothlet.hook.filter", "slothlet.hook.enable");
					return slothlet.handlers.hookManager.enable(filter);
				},

				/**
				 * Disable hooks matching filter criteria.
				 * @param {object} [filter={}] - Filter criteria (empty = disable all)
				 * @param {string} [filter.id] - Disable hook by ID
				 * @param {string} [filter.type] - Disable hooks by type
				 * @param {string} [filter.pattern] - Disable hooks matching pattern
				 * @returns {number} Number of hooks disabled
				 * @public
				 *
				 * @example
				 * api.slothlet.hook.disable(); // Disable all
				 * api.slothlet.hook.disable({ pattern: "database.*" });
				 */
				disable: function slothlet_hook_disable(filter = {}) {
					if (!slothlet.handlers?.hookManager) {
						throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
					}
					assertOptionKeys(filter, "slothlet.hook.filter", "slothlet.hook.disable");
					return slothlet.handlers.hookManager.disable(filter);
				},

				/**
				 * The runtime global path filter: which api paths the hook system applies to.
				 * @type {object}
				 */
				pattern: {
					/**
					 * Restrict hook execution to an API path pattern at runtime (global path filter).
					 * Unlike enable/disable (which toggle individual registered hooks), this narrows
					 * which API paths the hook system applies to — the runtime form of `hook.pattern`.
					 * @param {string} pattern - Glob path pattern to restrict execution to (e.g. "math.*").
					 * @returns {number} Number of patterns now in the active filter.
					 * @public
					 *
					 * @example
					 * api.slothlet.hook.pattern.enable("database.*"); // only intercept database.* paths
					 */
					enable: function slothlet_hook_pattern_enable(pattern) {
						if (!slothlet.handlers?.hookManager) {
							throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
						}
						return slothlet.handlers.hookManager.enablePattern(pattern);
					},

					/**
					 * Remove a path pattern from the runtime global path filter. When the last pattern
					 * is removed the filter deactivates and hooks apply to every path again.
					 * @param {string} pattern - The previously-enabled path pattern to remove.
					 * @returns {number} Number of patterns remaining in the filter.
					 * @public
					 *
					 * @example
					 * api.slothlet.hook.pattern.disable("database.*");
					 */
					disable: function slothlet_hook_pattern_disable(pattern) {
						if (!slothlet.handlers?.hookManager) {
							throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
						}
						return slothlet.handlers.hookManager.disablePattern(pattern);
					},

					/**
					 * Reset the runtime global path filter back to the configured `hook.pattern` default.
					 * @returns {void}
					 * @public
					 *
					 * @example
					 * api.slothlet.hook.pattern.reset();
					 */
					reset: function slothlet_hook_pattern_reset() {
						if (!slothlet.handlers?.hookManager) {
							throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
						}
						return slothlet.handlers.hookManager.resetPatternFilter();
					}
				},

				/**
				 * List registered hooks matching filter criteria.
				 * @param {object} [filter={}] - Filter criteria (empty = list all)
				 * @param {string} [filter.id] - List hook by ID
				 * @param {string} [filter.type] - List hooks by type
				 * @param {string} [filter.pattern] - List hooks matching pattern
				 * @param {boolean} [filter.enabled] - Filter by enabled state
				 * @returns {Array<object>} Array of hook objects
				 * @public
				 *
				 * @example
				 * const allHooks = api.slothlet.hook.list();
				 * const beforeHooks = api.slothlet.hook.list({ type: "before" });
				 */
				list: function slothlet_hook_list(filter = {}) {
					if (!slothlet.handlers?.hookManager) {
						throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
					}
					assertOptionKeys(filter, "slothlet.hook.filter", "slothlet.hook.list");
					return slothlet.handlers.hookManager.list(filter);
				},

				/**
				 * Host-only runtime control over hook pinning enforcement, mirroring `permissions.control`.
				 *
				 * Pinning is enabled by default: a module hook's `lockCaller: false` is ignored so the hook
				 * runs under its owner's identity (an unpinned module hook is a permission-bypass vector).
				 * `disable()` permits unpinned module hooks; `enable()` restores enforcement. The whole `pin`
				 * surface is host-only when permissions are enabled (covered by the `slothlet.hook.**` deny).
				 * @type {object}
				 * @public
				 */
				pin: {
					/**
					 * Whether hook pinning is currently enforced. Exposed as an accessor so descriptor-based
					 * reads stay permission-gated.
					 * @returns {boolean} True when module hooks are force-pinned (the default).
					 * @public
					 * @example
					 * const enforced = api.slothlet.hook.pin.enabled;
					 */
					get enabled() {
						if (!slothlet.handlers?.hookManager) {
							throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
						}
						return slothlet.handlers.hookManager.pinEnforced;
					},

					/**
					 * Enforce hook pinning: a module hook's `lockCaller: false` is ignored (force-pinned).
					 * @returns {boolean} The policy value now in effect (true).
					 * @public
					 * @example
					 * api.slothlet.hook.pin.enable(); // force-pin module hooks (host only)
					 */
					enable: function slothlet_hook_pin_enable() {
						if (!slothlet.handlers?.hookManager) {
							throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
						}
						return slothlet.handlers.hookManager.setPinEnforced(true);
					},

					/**
					 * Stop enforcing hook pinning: permit a per-registration `lockCaller: false` on module hooks.
					 * @returns {boolean} The policy value now in effect (false).
					 * @public
					 * @example
					 * api.slothlet.hook.pin.disable(); // permit unpinned module hooks (host only)
					 */
					disable: function slothlet_hook_pin_disable() {
						if (!slothlet.handlers?.hookManager) {
							throw new slothlet.SlothletError("HOOK_MANAGER_NOT_AVAILABLE", {});
						}
						return slothlet.handlers.hookManager.setPinEnforced(false);
					}
				}
			},

			/**
			 * Metadata API for function introspection and tagging.
			 * @type {object}
			 */
			metadata: {
				/**
				 * @param {string|Object<string, unknown>} keyOrObj - Metadata key string or object payload.
				 * @param {unknown} [value] - Metadata value when keyOrObj is a string key.
				 * @returns {void}
				 * @public
				 *
				 * @description
				 * Sets global metadata that applies to every function in the instance.
				 * Global metadata has the lowest priority: path and function metadata override it.
				 * When an object payload is provided, nested objects are recursively copied
				 * into the metadata tree so reads preserve their original structure.
				 *
				 * @example
				 * api.slothlet.metadata.global("version", "1.0.0");
				 *
				 * @example
				 * // Bulk set via object (nested shape is preserved)
				 * api.slothlet.metadata.global({ env: "production", build: { region: "us" } });
				 */
				global: function slothlet_metadata_global(keyOrObj, value) {
					// The calling module, checked once the arguments are valid (#625).
					const caller = selfModuleReader(slothlet);
					// Defensive: metadata handler is always registered during load().
					// This guard fires only if metadata.global is called before load() completes
					// or on an instance that explicitly omits the metadata handler.
					if (!slothlet.handlers?.metadata) {
						throw new slothlet.SlothletError("METADATA_NOT_AVAILABLE", {});
					}

					/**
					 * Validate a metadata key path and reject prototype-pollution segments.
					 *
					 * @param {string} keyPath - Dot-notation metadata key.
					 * @returns {void}
					 * @throws {SlothletError} METADATA_KEY_INVALID when the key path is unsafe.
					 * @example
					 * validateGlobalMetadataKeyPath("build.region");
					 */
					const validateGlobalMetadataKeyPath = (keyPath) => {
						const blocked = setFrom(["__proto__", "prototype", "constructor"]);
						if (typeof keyPath !== "string" || keyPath.length === 0) {
							throw new slothlet.SlothletError("METADATA_KEY_INVALID", {
								key: keyPath,
								type: typeof keyPath,
								expected: "non-empty string"
							});
						}

						const segments = splitText(keyPath, ".");
						for (let ofIndex = 0, ofList = segments; ofIndex < ofList.length; ofIndex++) {
							const segment = ofList[ofIndex];
							if (!segment || SetMethods.has(blocked, segment)) {
								throw new slothlet.SlothletError("METADATA_KEY_INVALID", {
									key: keyPath,
									type: typeof keyPath,
									expected: "safe dot-notation key without reserved segments"
								});
							}
						}
					};

					/**
					 * Copy global metadata from a nested object while preserving its shape.
					 *
					 * @param {Object<string, unknown>} source - Source metadata object.
					 * @param {string} [prefix=""] - Dot-notation key prefix for validation.
					 * @param {WeakSet<object>} [ancestors=new WeakSet()] - Objects in the current recursion path.
					 * @returns {Object<string, unknown>} Normalized metadata copy.
					 * @example
					 * normalizeGlobalMetadataObject({ env: { mode: "prod" } });
					 */
					const normalizeGlobalMetadataObject = (source, prefix = "", ancestors = new WeakSet()) => {
						if (WeakSetMethods.has(ancestors, source)) {
							throw new slothlet.SlothletError("INVALID_ARGUMENT", {
								argument: "keyOrObj",
								expected: "acyclic object",
								received: "circular reference"
							});
						}

						WeakSetMethods.add(ancestors, source);
						try {
							const normalized = {};
							for (let ofIndex = 0, ofList = Objects.entries(source); ofIndex < ofList.length; ofIndex++) {
								const ofEntry = ofList[ofIndex],
									key = ofEntry[0],
									nestedValue = ofEntry[1];
								const fullKey = prefix ? `${prefix}.${key}` : key;
								validateGlobalMetadataKeyPath(fullKey);
								const nestedProto = nestedValue && typeof nestedValue === "object" ? Objects.getPrototypeOf(nestedValue) : null;
								const isPlainNested = nestedProto === Objects.prototype || nestedProto === null;
								if (nestedValue && typeof nestedValue === "object" && !Arrays.isArray(nestedValue) && isPlainNested) {
									normalized[key] = normalizeGlobalMetadataObject(nestedValue, fullKey, ancestors);
									continue;
								}
								normalized[key] = nestedValue;
							}
							return normalized;
						} finally {
							WeakSetMethods.delete(ancestors, source);
						}
					};

					if (keyOrObj && typeof keyOrObj === "object" && !Arrays.isArray(keyOrObj)) {
						const normalizedMetadata = normalizeGlobalMetadataObject(keyOrObj);
						slothlet.handlers.permissionManager.assertGlobalMetadataWrite(caller);
						for (let ofIndex = 0, ofList = Objects.entries(normalizedMetadata); ofIndex < ofList.length; ofIndex++) {
							const ofEntry = ofList[ofIndex],
								key = ofEntry[0],
								nestedValue = ofEntry[1];
							slothlet.handlers.metadata.setGlobalMetadata(key, nestedValue);
						}
						return;
					}

					if (typeof keyOrObj !== "string") {
						throw new slothlet.SlothletError("INVALID_ARGUMENT", {
							argument: "keyOrObj",
							expected: "string or object",
							received: typeof keyOrObj
						});
					}

					validateGlobalMetadataKeyPath(keyOrObj);
					slothlet.handlers.permissionManager.assertGlobalMetadataWrite(caller);

					return slothlet.handlers.metadata.setGlobalMetadata(keyOrObj, value);
				},

				/**
				 * @param {Function|object|string|string[]} target - A function or node, an api path (dotted string or segment
				 *   array, a versioned path such as `"v1.auth"` included), or a module id from a previous `api.add()`.
				 * @param {string|Object<string, unknown>} keyOrObj - Metadata key, or an object of keys to merge.
				 * @param {unknown} [value] - Value when `keyOrObj` is a key.
				 * @returns {void}
				 * @public
				 *
				 * @description
				 * Sets user metadata. A function or node gets metadata of its own (the highest priority); a path or module id
				 * sets it for every function at or under that path, now and later (descendants inherit it, the closer entry
				 * wins). Later calls merge over earlier ones.
				 *
				 * @example
				 * api.slothlet.metadata.set(api.math.add, "description", "Adds two numbers");
				 *
				 * @example
				 * api.slothlet.metadata.set("math", { category: "math", version: "2.0.0" });
				 *
				 * @example
				 * api.slothlet.metadata.set("v1.auth", "stable", true);
				 */
				set: function slothlet_metadata_set(target, keyOrObj, value) {
					if (!slothlet.handlers?.metadata) {
						throw new slothlet.SlothletError("METADATA_NOT_AVAILABLE", {});
					}
					const path = _metadataTargetPath(slothlet, target);
					if (path === null) {
						target = _metadataNode(slothlet, target);
						// Module code sets a node's metadata only where it may write (#625).
						const nodePath = _metadataNodePath(target);
						if (nodePath !== null) slothlet.handlers.apiManager.assertModuleWrite(nodePath);
						if (keyOrObj && typeof keyOrObj === "object" && !Arrays.isArray(keyOrObj)) {
							for (let ofIndex = 0, ofList = Objects.entries(keyOrObj); ofIndex < ofList.length; ofIndex++) {
								slothlet.handlers.metadata.setUserMetadata(target, ofList[ofIndex][0], ofList[ofIndex][1]);
							}
							return;
						}
						return slothlet.handlers.metadata.setUserMetadata(target, keyOrObj, value);
					}
					// Module code sets metadata only where it may write (#625).
					slothlet.handlers.apiManager.assertModuleWrite(path);
					return slothlet.handlers.metadata.setPathMetadata(path, keyOrObj, value);
				},

				/**
				 * @param {Function|object|string|string[]} target - A function or node, an api path, or a module id.
				 * @param {string|string[]} [key] - Key(s) to remove. Omit to remove all of the target's metadata.
				 * @returns {void}
				 * @public
				 *
				 * @description
				 * Removes user metadata set on the target: the named key(s), or all of it. A path removes only what was set
				 * for that exact path; it does not walk descendants.
				 *
				 * @example
				 * api.slothlet.metadata.remove(api.math.add, "description");
				 *
				 * @example
				 * api.slothlet.metadata.remove("math");
				 */
				remove: function slothlet_metadata_remove(target, key) {
					const path = _metadataTargetPath(slothlet, target);
					if (path === null) {
						target = _metadataNode(slothlet, target);
						// Module code removes a node's metadata only where it may write (#625).
						const nodePath = _metadataNodePath(target);
						if (nodePath !== null) slothlet.handlers.apiManager.assertModuleWrite(nodePath);
						return slothlet.handlers.metadata.removeUserMetadata(target, key);
					}
					if (!slothlet.handlers?.metadata) return;
					// Module code removes metadata only where it may write (#625).
					slothlet.handlers.apiManager.assertModuleWrite(path);
					return slothlet.handlers.metadata.removePathMetadata(path, key);
				},

				/**
				 * @param {Function|object|string|string[]} target - A function or node, an api path (dotted string or segment
				 *   array, a versioned path such as `"v1.auth"` included), or a module id from a previous `api.add()`.
				 * @param {object} [options] - Read options.
				 * @param {string} [options.version] - A version tag: read the metadata of that version of the logical path
				 *   `target` (`get("auth", { version: "v1" })` reads what `get("v1.auth")` reads).
				 * @returns {Object} The target's user metadata (a copy): global < path chain < the function's own.
				 * @public
				 *
				 * @description
				 * Reads user metadata only, synchronously. The facts slothlet records about a node (its file, folder,
				 * path and module) are not metadata: `api.slothlet.node(target)` reports them.
				 *
				 * @example
				 * api.slothlet.metadata.get(api.math.add); // { category: "math", description: "Adds two numbers" }
				 *
				 * @example
				 * api.slothlet.metadata.get("auth", { version: "v1" }); // { stable: true }
				 */
				get: function slothlet_metadata_get(target, options) {
					if (!slothlet.handlers?.metadata) return {};
					const version = options && typeof options === "object" ? options.version : undefined;
					if (version !== undefined) {
						const logical = Arrays.isArray(target) ? ArrayMethods.join(target, ".") : target;
						const info = typeof logical === "string" ? slothlet.handlers?.versionManager?.list(logical) : undefined;
						const entry = info?.versions?.[version];
						if (!entry) return {};
						// The version's real path, as segments, so a dotted tag ("2.3.0") stays one segment.
						target = Arrays.isArray(entry.path) ? mapList(entry.path, String) : `${version}.${logical}`;
					}
					const path = _metadataTargetPath(slothlet, target);
					// A node's metadata is a deeply frozen object built for this read; a path's is a copy. Either way changing it
					// never changes what is stored, which only the setters do (#625).
					if (path === null) return slothlet.handlers.metadata.getMetadata(_metadataNode(slothlet, target));
					return slothlet.helpers.utilities.deepClone(slothlet.handlers.metadata.getPathMetadata(path));
				}
			},

			/**
			 * @param {Function|object|string|string[]} target - An api node (as read from `api`, `self`, or a reference a
			 *   module kept), or its api path as a dotted string or a segment array.
			 * @returns {{callable: boolean, file: string|null, folder: string|null, loading: boolean, logical?: string[], manifest?: object, materialized: boolean, mode: string, module: string|null, path: string[], type: symbol|string}|undefined}
			 *   One frozen report, or undefined when `target` is no api node.
			 * @throws {SlothletError} PERMISSION_DENIED when the caller may not reach the target.
			 * @public
			 *
			 * @description
			 * Reports what slothlet knows about a node: its api path (segments), the file and folder it came from, the
			 * module that owns it (the id used with `api.add` / `api.remove`), its mode and load state, whether it can be
			 * called, and its type. Nodes carry no framework keys of their own; this is where those facts are read.
			 *
			 * `type` is `api.slothlet.types.UNMATERIALIZED` or `IN_FLIGHT` until a lazy node has loaded (reading the
			 * report never starts the load), then `"function"`, `"data"` or `"namespace"` (a node with members; a callable
			 * folder is a namespace with `callable: true`). `logical` is present on a
			 * versioned node read through its logical path (`api.auth` → `logical: ["auth"]`, `path: ["v2", "auth"]`), and
			 * `manifest` (the parsed `slothlet.module.json`) on a node of a package mount.
			 *
			 * The caller must be allowed to reach the target: with permissions on, the report is decided as a read of the
			 * node's own path. Calling `node` itself is allowed by a built-in rule.
			 *
			 * @example
			 * api.slothlet.node(api.math.add);
			 * // { callable: true, file: "/app/api/math.mjs", folder: "/app/api", loading: false, materialized: true,
			 * //   mode: "eager", module: "base", path: ["math", "add"], type: "function" }
			 *
			 * @example
			 * api.slothlet.node("math").type === "namespace"; // true
			 */
			node: function slothlet_node(target) {
				return nodeReport(slothlet, target);
			},

			/**

			 * Reload entire instance (creates new references)
			 * @param {Object} [options={}] - Reload options forwarded to Slothlet#reload.
			 * @param {"keep"|"new"} [options.instance="new"] - `"keep"` keeps the same instance id (resets the context store in place).
			 * @returns {Promise<void>}
			 */
			reload: async (options = {}) => {
				// Check if reload mutation is allowed
				if (!config.api?.mutations?.reload) {
					throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "reload"] });
				}
				return slothlet.reload(options);
			},

			/**
			 * Clean-slate restart (#504): shut this instance down and build a new one from the original
			 * `slothlet({...})` config behind the same `api` reference. Nothing runtime is carried over.
			 * Gated by `api.mutations.reload`, like `reload()` — it re-reads every module from disk.
			 * @returns {Promise<Object>} The same bound API reference.
			 */
			restart: async () => {
				if (!config.api?.mutations?.reload) {
					throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "restart"] });
				}
				return slothlet.restart();
			},

			/**
			 * Shutdown instance and cleanup resources — framework-only teardown.
			 * @returns {Promise<void>}
			 *
			 * @description
			 * Runs every `mode: "shutdown"` routine's cascade (when `routines.auto` is `true`; a root
			 * `shutdown` export then runs once, as a contribution), then releases the instance. It never
			 * calls the root `shutdown`/`destroy` user hooks itself, so with `routines.auto: false` no module
			 * code runs. `api.shutdown()` is the entry point that also calls the root `shutdown` hook.
			 */
			shutdown: async () => {
				// Stackable lifecycle routines (#341): this is the OTHER of the two shutdown entry
				// points (the root `api.shutdown()` built by `createShutdownFunction()` is the other) —
				// it skips user hooks / collectLifecycleHooks by design, but must still run every
				// `mode: "shutdown"` routine's cascade, since `api.slothlet.shutdown()` is the form the
				// framework's own docs lead with. Same capture-then-rethrow-after-teardown shape as the
				// root entry point: a failing contributor must not block internal teardown from running.
				let routineError = null;
				try {
					await slothlet.handlers.routineManager?.runShutdownModeRoutines();
				} catch (error) {
					routineError = error;
				}
				const result = await slothlet.shutdown();
				if (routineError) throw routineError;
				return result;
			},

			/**
			 * Ownership management namespace
			 * @type {object}
			 */
			owner: {
				/**
				 * Get ownership info for a specific API path
				 * @param {string} apiPath - API path to check
				 * @returns {Set<string>|null} Set of moduleIDs that own this path, or null if path not found
				 */
				get: (apiPath) => {
					if (slothlet.handlers?.ownership) {
						return slothlet.handlers.ownership.getPathOwnership(apiPath);
					}
					return null;
				}
			},

			/**
			 * The warnings this instance raised (#819), whether or not they were printed.
			 * @type {object}
			 * @public
			 */
			warnings: {
				/**
				 * This instance's warnings, oldest first.
				 * @returns {Array<import("#errors").SlothletWarning>} A copy of the list.
				 * @public
				 * @example
				 * const codes = api.slothlet.warnings.get().map((w) => w.code);
				 */
				get: function slothlet_warnings_get() {
					return copyList(slothlet.warnings);
				},

				/**
				 * Empty this instance's warning list.
				 * @returns {void}
				 * @public
				 * @example
				 * api.slothlet.warnings.clear();
				 */
				clear: function slothlet_warnings_clear() {
					slothlet.warnings.length = 0;
				}
			},

			/**
			 * The caller object of the identity currently in context — the identity in effect for the running
			 * code: `{ path, module, metadata, version }` (the same object `metadata.caller()` and `metadata.self()`
			 * return) — or `null` for the host (no module caller). It reports the executing module's OWN path:
			 * the same value slothlet attributes calls, hooks, and event subscriptions to, not the identity of
			 * whoever called that module. A module therefore learns nothing it could not already assert about
			 * itself, so this accessor is not gated.
			 *
			 * The motivating consumer is a cross-boundary event-forwarding layer such as `@cldmv/slothlet-vine`:
			 * when a module subscribes to a far event through the vine, the vine reads this to attribute the
			 * forwarded subscription to that module's real identity on the trusted (serving) side — rather than
			 * trusting a caller-supplied identity — and resolves its delivery level there with `event.level`.
			 * It is the grow-side counterpart of that host-only query, and because it reports the same identity
			 * `event.on` captures at subscribe, `event.level(caller(), evt)` agrees with the level an actual
			 * subscription at that identity would be granted.
			 *
			 * @returns {{path: string[], module: string|null, metadata: object, version: {tag: string, default: string, metadata: object}|null}|null}
			 *   The current identity as a caller object, or `null` when there is no module caller in context
			 *   (the host, or a call made outside any module extent).
			 *
			 * @example
			 * // Inside a module leaf, reports that module's own path:
			 * const me = self.slothlet.caller(); // e.g. { path: ["renderer", "dashboard"], module, metadata, version }
			 * me?.path.join("."); // "renderer.dashboard"
			 */
			caller: () => {
				// Scoped to THIS instance: the shared-singleton AsyncLocalStorage propagates across `await`/
				// `queueMicrotask`, so a DIFFERENT instance's active flow (a nested slothlet() boot, or a
				// same-process transport handing this instance a frame — the domain of @cldmv/slothlet-vine) is
				// not this instance's caller. Mismatched flow reports host; this instance's own flow reports the
				// real module — the same instance-scoping the read-gate (#290) already applies.
				const wrapper = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper;
				if (!wrapper) return null;
				return slothlet.handlers?.versionManager?.buildCallerArg?.(wrapper) ?? null;
			},

			/**
			 * Lazy materialization tracking namespace
			 * Provides access to lazy folder materialization state
			 * @type {object}
			 *
			 * @example
			 * // Check if fully materialized
			 * if (api.slothlet.materialize.complete) {
			 *   console.log("All lazy folders loaded!");
			 * }
			 *
			 * @example
			 * // Get statistics
			 * const stats = api.slothlet.materialize.get();
			 * console.log(`${stats.percentage}% loaded`);
			 *
			 * @example
			 * // Wait for full materialization
			 * await api.slothlet.materialize.wait();
			 */
			materialize: (() => {
				const mgr = slothlet.handlers?.materialize;

				/**
				 * Read materialization state with an internal permission re-check.
				 * @returns {boolean} Current materialized state.
				 * @example
				 * const done = api.slothlet.materialize.complete;
				 */
				const getMaterializedState = () => {
					enforceInternalPermission("slothlet.materialize.complete");
					return mgr?.materialized ?? false;
				};

				/**
				 * Read materialization statistics with an internal permission re-check.
				 * @returns {object} Materialization statistics.
				 * @example
				 * const stats = api.slothlet.materialize.get();
				 */
				const getMaterializeStats = () => {
					enforceInternalPermission("slothlet.materialize.get");
					return mgr ? mgr.get() : { total: 0, materialized: 0, remaining: 0, percentage: 100 };
				};

				/**
				 * Wait for full materialization with an internal permission re-check.
				 * @returns {Promise<void>} Resolves when lazy materialization completes.
				 * @example
				 * await api.slothlet.materialize.wait();
				 */
				const waitForMaterialization = async () => {
					enforceInternalPermission("slothlet.materialize.wait");
					// No MaterializeManager: nothing to wait for.
					if (!mgr) return;
					return mgr.wait();
				};
				// No MaterializeManager: the same members, answering from the fallbacks above.
				if (!mgr) {
					return {
						get complete() {
							return getMaterializedState();
						},
						get: getMaterializeStats,
						wait: waitForMaterialization
					};
				}
				// Not frozen: a frozen member is handed to a module as it is, so a module could change `get` / `wait`
				// themselves; as configurable members they come to it as the framework's view of them, which refuses
				// any change and runs a kept one as the module that read it (#625).
				return {
					get complete() {
						return getMaterializedState();
					},
					get: getMaterializeStats,
					wait: waitForMaterialization
				};
			})(),

			/**
			 * Lifecycle event manager for subscribing to API events.
			 * Exposes `on` and `off`.
			 * @type {object}
			 * @public
			 *
			 * @example
			 * const handler = (data) => console.log(`${data.total} modules materialized`);
			 * api.slothlet.lifecycle.on('materialized:complete', handler);
			 * api.slothlet.lifecycle.off('materialized:complete', handler);
			 */
			lifecycle: (() => {
				const handler = slothlet.handlers?.lifecycle;
				const noop = () => {};
				if (!handler) return { on: noop, off: noop };
				// Each call goes to the handler the calling code answers from: a run() / scope() subscribes in its own copy.
				return {
					on: handlerMethod(slothlet, "lifecycle", "on"),
					off: handlerMethod(slothlet, "lifecycle", "off")
				};
			})(),

			/**
			 * Instance-wide, permission-gated event system (#407) — named pub/sub scoped to this
			 * composed instance, the third member of the family alongside `hook` and `lifecycle`.
			 * `on`/`once` return `{ level, off, id }` (the granted deny/notify/allow level, an unsubscribe,
			 * and the listener id); `emit` is open to any caller — delivery is enforced per subscriber, not
			 * on the emit side. `resolveLevel(subscriberPath, event)` answers the level a supplied identity
			 * WOULD be granted without subscribing (host-only; for trusted boundary layers such as
			 * `@cldmv/slothlet-vine` to enforce delivery on the serving side). `rules.add`/`rules.remove`
			 * mutate the event-rule pool at runtime, gated by `config.api.mutations.events` (defaults to
			 * true) and host-only, mirroring `permissions.rules.add`. `strategy(fn)` hands every emit to a host
			 * delivery strategy and `deliver(envelope, listenerId)` delivers a strategy-held envelope to one
			 * listener (#497) — both host-only.
			 * @type {object}
			 * @public
			 *
			 * @example
			 * const { level, off } = api.slothlet.event.on("orders.created", (payload, meta) => {});
			 * await api.slothlet.event.emit("orders.created", { id: 42 });
			 */
			event: (() => {
				const handler = slothlet.handlers?.eventManager;
				// Without an EventManager the members are inert, as lifecycle's are: a subscription is denied and an emit
				// delivers nothing.
				if (!handler) {
					const noop = () => {};
					return {
						on: () => ({ level: "deny", off: noop }),
						once: () => ({ level: "deny", off: noop }),
						off: () => false,
						emit: async () => {},
						level: () => "notify",
						strategy: noop,
						deliver: async () => ({ delivered: false, reason: DELIVERY_REASONS.LISTENER_GONE }),
						rules: { add: noop, remove: noop }
					};
				}
				// Each call goes to the handler the calling code answers from: a run() / scope() subscribes, emits to and
				// delivers from its own copy.
				return {
					on: handlerMethod(slothlet, "eventManager", "on"),
					once: handlerMethod(slothlet, "eventManager", "once"),
					off: handlerMethod(slothlet, "eventManager", "off"),
					emit: handlerMethod(slothlet, "eventManager", "emit"),
					level: handlerMethod(slothlet, "eventManager", "resolveLevel"),
					strategy: handlerMethod(slothlet, "eventManager", "strategy"),
					deliver: handlerMethod(slothlet, "eventManager", "deliver"),
					rules: {
						/**
						 * Add an event rule at runtime (gated by `config.api.mutations.events`). The host's rule enters the
						 * highest "runtime" precedence layer. Module code reaches this only while the permission system is
						 * off (a built-in rule keeps it host-only otherwise), and is then held to its own events, as its
						 * `permissions.rules.add` is (#625).
						 * @param {object} rule - `{ caller, event, effect }` (effect: deny/notify/allow).
						 * @returns {string} The rule id.
						 */
						add: function slothlet_event_rules_add(rule) {
							if (!config.api?.mutations?.events) {
								throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "event", "rules", "add"] });
							}
							const permissionManager = slothlet.handlers?.permissionManager;
							if (!permissionManager?.addEventRule) {
								throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
							}
							// The rule is read once; module code's is placed as its call rules are, at the module layer, and
							// its condition runs as the module.
							rule = permissionManager.snapshotEventRule(rule);
							const { ownerModuleID, layer, writer } = permissionManager.placeModuleRule({ target: rule?.event });
							if (writer) rule = { ...rule, condition: permissionManager.pinConditions(rule.condition, writer) };
							const ruleLayer = layer ?? "runtime";
							const ruleId = permissionManager.addEventRule(rule, ownerModuleID, null, ruleLayer);
							recordOperation(slothlet, {
								type: "addEventRule",
								rule,
								ownerModuleID,
								ruleId,
								layer: ruleLayer,
								timestamp: slothlet.clock.now()
							});
							return ruleId;
						},

						/**
						 * Remove an event rule by id at runtime (gated by `config.api.mutations.events`). Module code removes
						 * only the event rules it could add (#625).
						 * @param {string} ruleId - The event-rule id.
						 * @returns {boolean} True if a rule was removed.
						 */
						remove: function slothlet_event_rules_remove(ruleId) {
							if (!config.api?.mutations?.events) {
								throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "event", "rules", "remove"] });
							}
							const permissionManager = slothlet.handlers?.permissionManager;
							if (!permissionManager?.removeEventRule) {
								throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
							}
							const removalIdentity = slothlet.contextManager?.getCallerIdentity?.();
							// An identity the live runtime cannot attribute is no one's, and not the host
							// either: the removal would be decided with no claimant, which removes for the
							// host — more privileged than any registration. It is refused, the way a call
							// from that code is (see resolveEnforcedCaller's unresolved verdict). The state
							// can occur when the removal runs with an identity the runtime cannot attribute
							// — two api paths of one module suspended while the code removing runs in a file
							// they both import (#512), code no suspended call accounts for with no node a
							// module kept to answer for it (#661), or code of a module still being built —
							// and is guarded so it fails closed rather than removing as the host; it is not
							// reproducible in the suite (#633). Under permissions mode "disabled" it steps aside: nothing is checked there.
							/* v8 ignore next 3 */
							if (slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && removalIdentity?.unresolved) {
								throw new slothlet.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("slothlet.event.rules.remove") });
							}
							// Code supplied to another module's call removes for both modules (#597).
							const callerModuleID = runtime_ownerModuleIDs(removalIdentity);
							permissionManager.assertModuleEventRuleRemoval(ruleId);
							const result = slothlet.handlers.permissionManager.removeEventRule(ruleId, callerModuleID);
							if (result)
								recordOperation(slothlet, {
									type: "removeEventRule",
									ruleId,
									callerModuleID,
									timestamp: slothlet.clock.now()
								});
							return result;
						}
					}
				};
			})(),

			/**
			 * Frozen snapshot of `process.env` captured at instance initialization time,
			 * before any module `register()` / `init()` lifecycle runs.
			 *
			 * @description
			 * The object is created from the current `process.env` values (or a filtered
			 * subset when the `env.include` config option was provided) and then frozen.
			 * When `env.include` is used, the result has a null prototype to safely handle
			 * env var names such as `__proto__`. It is immutable for
			 * the lifetime of this Slothlet instance — reloads do NOT refresh the snapshot.
			 *
			 * Access any environment variable by key:
			 * ```
			 * import { self } from "@cldmv/slothlet/runtime";
			 * self.slothlet.env.NODE_ENV;        // e.g. "production"
			 * self.slothlet.env.MY_API_KEY;      // string or undefined
			 * ```
			 *
			 * @type {Readonly<Record<string, string|undefined>>}
			 * @public
			 *
			 * @example
			 * // Full snapshot (default — no include filter configured)
			 * api.slothlet.env.NODE_ENV    // => "production"
			 * api.slothlet.env.PORT        // => "3000"
			 *
			 * @example
			 * // Filtered snapshot (env: { include: ["NODE_ENV"] } in config)
			 * api.slothlet.env.NODE_ENV    // => "production"
			 * api.slothlet.env.PORT        // => undefined (not captured)
			 */
			env: inspectableSnapshot(slothlet.envSnapshot),

			/**
			 * Version management API for versioned API paths.
			 * @type {object}
			 * @public
			 */
			versioning: {
				/**
				 * List all registered versions for a logical API path.
				 * @param {string} logicalPath - Logical API path (e.g. "auth").
				 * @returns {{ versions: Object<string, { at: number, default: boolean, metadata: object, module: string, path: string[], tag: string }>, default: string|null } | undefined} Version snapshot, or `undefined` when the path is not registered.
				 * @public
				 * @example
				 * const info = api.slothlet.versioning.list("auth");
				 * if (info) console.log(info.default); // "v2"
				 * if (info) console.log(info.versions.v1.path); // ["v1", "auth"]
				 */
				list: function slothlet_version_list(logicalPath) {
					// versionManager is always registered when versioning is used; guard for completeness
					if (!slothlet.handlers?.versionManager) return undefined;
					// A copy: changing it never changes the registry a version dispatcher routes by (#625).
					return slothlet.helpers.utilities.deepClone(slothlet.handlers.versionManager.list(logicalPath));
				},

				/**
				 * Override the default version for a logical API path at runtime.
				 * @param {string} logicalPath - Logical API path.
				 * @param {string} versionTag - Version tag to set as default.
				 * @returns {void}
				 * @public
				 * @example
				 * api.slothlet.versioning.default("auth", "v1");
				 */
				default: function slothlet_version_default(logicalPath, versionTag) {
					// versionManager is always registered when versioning is used; guard for completeness
					if (!slothlet.handlers?.versionManager) return;
					// Module code points the dispatcher at a version only where it may write (#625).
					slothlet.handlers.apiManager.assertModuleWrite(logicalPath);
					return slothlet.handlers.versionManager.setDefault(logicalPath, versionTag);
				},

				/**
				 * Unregister a specific version from a logical API path.
				 * Removes the versioned namespace and updates or tears down the dispatcher.
				 * @param {string} logicalPath - Logical API path.
				 * @param {string} versionTag - Version tag to remove.
				 * @returns {Promise<boolean>} Resolves `true` when the version was removed.
				 * @public
				 * @example
				 * await api.slothlet.versioning.remove("auth", "v2");
				 */
				remove: async function slothlet_version_remove(logicalPath, versionTag) {
					// versionManager is always registered when versioning is used; guard for completeness
					if (!slothlet.handlers?.versionManager) return false;
					// The module asking for the removal, read before anything awaits (#625).
					const writer = selfModuleReader(slothlet);
					// A run() / scope() changes a tree of its own, and a copy still reading this tree gets one before it changes.
					await treeWrite(slothlet);
					// Check version exists before attempting removal
					const info = slothlet.handlers.versionManager.list(logicalPath);
					if (!info || !info.versions?.[versionTag]) return false;
					// Use the stored moduleID rather than reconstructing a dot-delimited path string.
					// Path string reconstruction would re-split on "." and fragment dotted version
					// tags (e.g. "2.3.0" → ["2","3","0"]) when passed to removeApiComponent.
					const { module: versionedModuleID } = info.versions[versionTag];
					// Remove the versioned module from the API tree.
					// removeApiComponent internally calls versionManager.unregisterVersion via its
					// version-lifecycle hook, so we do NOT call unregisterVersion again here.
					await slothlet.handlers.apiManager.removeApiComponent(versionedModuleID, { writer });
					return true;
				},

				/**
				 * VersionManager-only metadata (not the store `metadata.set` writes).
				 * @type {object}
				 */
				metadata: {
					/**
					 * Retrieve the VersionManager-only metadata stored at registration time via `versionConfig.metadata`.
					 * @param {string} logicalPath - Logical API path (e.g. `"auth"`).
					 * @param {string} versionTag - Version tag (e.g. `"v1"`, `"2.3.0"`).
					 * @returns {object | undefined} Version metadata or `undefined` when the path/tag is not registered.
					 * @public
					 * @example
					 * const meta = api.slothlet.versioning.metadata.get("auth", "v1");
					 * // { version: "v1", path: ["auth"], stable: true }
					 */
					get: function slothlet_version_metadata_get(logicalPath, versionTag) {
						// versionManager is always registered when versioning is used; guard for completeness
						if (!slothlet.handlers?.versionManager) return undefined;
						// A copy: changing it never changes the stored version metadata, which only versioning.metadata.set does (#625).
						return slothlet.helpers.utilities.deepClone(slothlet.handlers.versionManager.getVersionMetadataByPath(logicalPath, versionTag));
					},

					/**
					 * Patch (merge) the VersionManager-only metadata for a registered version at runtime.
					 * The injected `version` and `logicalPath` keys in the stored object always win over `patch`.
					 * @param {string} logicalPath - Logical API path (e.g. `"auth"`).
					 * @param {string} versionTag - Version tag (e.g. `"v1"`, `"2.3.0"`).
					 * @param {object} patch - Keys to merge into the stored version metadata.
					 * @returns {void}
					 * @throws {SlothletError} When the logical path or version is not registered.
					 * @public
					 * @example
					 * api.slothlet.versioning.metadata.set("auth", "v1", { stable: true });
					 */
					set: function slothlet_version_metadata_set(logicalPath, versionTag, patch) {
						// versionManager is always registered when versioning is used; guard for completeness
						if (!slothlet.handlers?.versionManager) return;
						// Module code changes a version's metadata only where it may write: that version's mount (#625).
						slothlet.handlers.apiManager.assertModuleWrite(
							concatLists([String(versionTag)], splitText(StringMethods.trim(String(logicalPath)), "."))
						);
						return slothlet.handlers.versionManager.setVersionMetadataByPath(logicalPath, versionTag, patch);
					}
				}
			},

			/**
			 * Permission management API for access control.
			 * @type {object}
			 * @public
			 */
			permissions: {
				/**
				 * Runtime permission rules: add and remove.
				 * @type {object}
				 */
				rules: {
					/**
					 * Add a permission rule.
					 * Gated by `config.api.mutations.permissions` (defaults to `true`).
					 *
					 * @param {object} rule - Rule definition: `{ caller, target, effect }`.
					 * @param {string} rule.caller - Glob pattern matching caller API paths.
					 * @param {string} rule.target - Glob pattern matching target API paths.
					 * @param {string} rule.effect - "allow" or "deny".
					 * @returns {string} The generated rule ID.
					 * @public
					 * @example
					 * api.slothlet.permissions.rules.add({ caller: "untrusted.**", target: "**", effect: "deny" });
					 */
					add: function slothlet_permissions_rules_add(rule) {
						// Check if permissions mutation is allowed
						if (!config.api?.mutations?.permissions) {
							throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "permissions", "rules", "add"] });
						}

						// Check if permission manager is available
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.addRule) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						// The rule is read once, and that copy is what is placed, registered, and replayed (#625). A rule module
						// code adds is held to its own subtree unless an explicit allow lifts the built-in reach default, and is
						// that module's rule, at the module layer, below the host's.
						rule = permissionManager.snapshotRule(rule);
						const { ownerModuleID, layer, writer } = permissionManager.placeModuleRule(rule);
						// Its condition runs as the module, whichever call it is checked for.
						if (writer) rule = { ...rule, condition: permissionManager.pinConditions(rule.condition, writer) };
						const ruleId = permissionManager.addRule(rule, ownerModuleID, null, layer);

						// Record in operationHistory for replay on reload
						recordOperation(slothlet, {
							type: "addPermissionRule",
							rule,
							ownerModuleID,
							ruleId,
							layer,
							timestamp: slothlet.clock.now()
						});

						return ruleId;
					},

					/**
					 * Remove a permission rule by ID.
					 * Self-modification is blocked (a module cannot remove its own rules).
					 *
					 * @param {string} ruleId - The rule ID to remove.
					 * @returns {boolean} True if the rule was removed.
					 * @public
					 * @example
					 * api.slothlet.permissions.rules.remove("perm-3");
					 */
					remove: function slothlet_permissions_rules_remove(ruleId) {
						// Check if permissions mutation is allowed
						if (!config.api?.mutations?.permissions) {
							throw new slothlet.SlothletError("API_MUTATION_DISABLED", { operation: ["slothlet", "permissions", "rules", "remove"] });
						}

						// Check if permission manager is available
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.removeRule) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						// Per-flow identity: this moduleID decides whether the caller owns the rule it is
						// removing, so attributing it to a concurrently-suspended module would let one
						// module drop another's rule.
						const removalIdentity = slothlet.contextManager?.getCallerIdentity?.();
						// An identity the live runtime cannot attribute is no one's, and not the host either:
						// the removal would be decided with no claimant, which removes for the host — more
						// privileged than any registration. It is refused, the way a call from that code is
						// (see resolveEnforcedCaller's unresolved verdict). The state can occur when the
						// removal runs with an identity the runtime cannot attribute — two api paths of one
						// module suspended while the code removing runs in a file they both import (#512),
						// code no suspended call accounts for with no node a module kept to answer for it
						// (#661), or code of a module still being built — and is guarded so it fails closed
						// rather than removing as the host; it is not reproducible in the suite
						// (#633). Under permissions mode "disabled" it steps aside: nothing is checked there.
						/* v8 ignore next 3 */
						if (slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && removalIdentity?.unresolved) {
							throw new slothlet.SlothletError("PERMISSION_DENIED", {
								caller: null,
								target: segmentsOf("slothlet.permissions.rules.remove")
							});
						}
						// Code supplied to another module's call removes for both modules (#597).
						const callerModuleID = runtime_ownerModuleIDs(removalIdentity);
						// Module code removes only the rules it could add (#625).
						permissionManager.assertModuleRuleRemoval(ruleId);
						const result = slothlet.handlers.permissionManager.removeRule(ruleId, callerModuleID);

						// Record in operationHistory for replay on reload
						if (result)
							recordOperation(slothlet, {
								type: "removePermissionRule",
								ruleId,
								callerModuleID,
								timestamp: slothlet.clock.now()
							});

						return result;
					}
				},

				/**
				 * Principals (#459): named, module-owned resolvers that turn a caller identity into
				 * authorization facts for rules declaring `requires`. Host-only by default — the built-in
				 * `slothlet.permissions.principal.**` deny keeps modules out until the host grants access.
				 * Gated by `config.api.mutations.permissions`, like `addRule`.
				 * @type {object}
				 * @public
				 */
				principal: {
					/**
					 * Register (or replace) a principal. The first registrant owns the name; only that module or
					 * the host may register it again, unregister it, or invalidate it. Recorded for replay on reload.
					 *
					 * @param {string} name - Principal name, as rules list it in `requires`.
					 * @param {object} definition - `{ key, resolve, ttl? }`.
					 * @param {function(object): *} definition.key - Maps the runtime context to this principal's identity key.
					 * @param {function(*): *} definition.resolve - Resolves the facts for an identity key (may be async).
					 * @param {number} [definition.ttl] - Optional time-to-live (ms) for a resolved value.
					 * @returns {void}
					 * @public
					 * @example
					 * api.slothlet.permissions.principal.register("roles", {
					 *   key: (ctx) => ctx.user?.id,
					 *   resolve: async (userId) => loadRoles(userId),
					 *   ttl: 30_000
					 * });
					 */
					register: function slothlet_permissions_principal_register(name, definition) {
						if (!config.api?.mutations?.permissions) {
							throw new slothlet.SlothletError("API_MUTATION_DISABLED", {
								operation: ["slothlet", "permissions", "principal", "register"]
							});
						}
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.registerPrincipal) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						// Per-flow identity: the registrant becomes the name's owner, so attributing it to a
						// concurrently-suspended module would hand that module the name.
						const identity = slothlet.contextManager?.getCallerIdentity?.();
						// An identity the live runtime cannot attribute is no one's, and not the host either:
						// the name would be recorded with no claimant and its resolver would run with no
						// module attribution — and the module that did register could never unregister it.
						// It is refused, the way a call from that code is (see resolveEnforcedCaller's
						// unresolved verdict). The state can occur when a registration runs with an identity
						// the runtime cannot attribute — two api paths of one module suspended while the code
						// registering runs in a file they both import (#512), code no suspended call accounts
						// for with no node a module kept to answer for it (#661), or code of a module still
						// being built — and is guarded so it fails closed rather than registering the name
						// as the host's; it is not reproducible in the suite (#633). Under permissions mode
						// "disabled" it steps aside: nothing is checked there.
						/* v8 ignore next 3 */
						if (slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && identity?.unresolved) {
							throw new slothlet.SlothletError("PERMISSION_DENIED", {
								caller: null,
								target: segmentsOf("slothlet.permissions.principal.register")
							});
						}
						const currentWrapper = identity?.currentWrapper ?? null;
						// Code supplied to another module's call registers for both modules, and the call it runs
						// inside owns a new name (#597).
						const claimants = runtime_ownerModuleIDs(identity);
						const ownerModuleID = Arrays.isArray(claimants) ? claimants[0] : claimants;
						// A module's resolver runs AS that module: whatever it calls is attributed to the owner, not
						// to the module whose call happened to trigger the resolve — under the call it was registered
						// inside as its ceiling, when that was another module's (#597). `slothlet.instanceID` is read at
						// invocation time because a full reload rotates it.
						const ceiling = currentWrapper && identity.ceiling && identity.ceiling !== currentWrapper ? identity.ceiling : null;
						const invoke = currentWrapper
							? (fn, args) =>
									slothlet.contextManager.runInContext(slothlet.instanceID, fn, null, args, currentWrapper, true, false, ceiling)
							: null;
						permissionManager.registerPrincipal(name, definition, claimants, invoke);

						recordOperation(slothlet, {
							type: "registerPrincipal",
							name,
							definition,
							ownerModuleID,
							timestamp: slothlet.clock.now()
						});
					},

					/**
					 * Unregister a principal (owner or host only). Rules that require it stop matching.
					 *
					 * @param {string} name - Principal name.
					 * @returns {boolean} True when a principal was removed.
					 * @public
					 * @example
					 * api.slothlet.permissions.principal.unregister("roles");
					 */
					unregister: function slothlet_permissions_principal_unregister(name) {
						if (!config.api?.mutations?.permissions) {
							throw new slothlet.SlothletError("API_MUTATION_DISABLED", {
								operation: ["slothlet", "permissions", "principal", "unregister"]
							});
						}
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.unregisterPrincipal) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						// Code supplied to another module's call has to own the name as both modules (#597).
						const callerModuleID = runtime_ownerModuleIDs(slothlet.contextManager?.getCallerIdentity?.());
						const result = permissionManager.unregisterPrincipal(name, callerModuleID);

						if (result)
							recordOperation(slothlet, {
								type: "unregisterPrincipal",
								name,
								callerModuleID,
								timestamp: slothlet.clock.now()
							});
						return result;
					},

					/**
					 * Invalidate a principal's cached facts — for one identity, or for every identity when
					 * `identityKey` is omitted (owner or host only). Still works after `control.seal()`. Not
					 * recorded for replay: a reload starts every principal with an empty cache anyway.
					 *
					 * @param {string} name - Principal name.
					 * @param {*} [identityKey] - Identity to invalidate; omit to invalidate every identity.
					 * @returns {boolean} True when the principal exists.
					 * @public
					 * @example
					 * api.slothlet.permissions.principal.invalidate("roles", "user-42");
					 */
					invalidate: function slothlet_permissions_principal_invalidate(name, identityKey) {
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.invalidatePrincipal) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						// Code supplied to another module's call has to own the name as both modules (#597).
						const callerModuleID = runtime_ownerModuleIDs(slothlet.contextManager?.getCallerIdentity?.());
						return permissionManager.invalidatePrincipal(name, identityKey, callerModuleID);
					}
				},

				/**
				 * Self-scoped permission introspection (always available).
				 * @type {object}
				 * @public
				 */
				self: {
					/**
					 * Check if the calling module is allowed to reach a target path.
					 *
					 * @param {string} target - Target API path to check.
					 * @returns {boolean} True if access is allowed.
					 * @public
					 * @example
					 * const canWrite = api.slothlet.permissions.self.access("db.write");
					 */
					access: function slothlet_permissions_self_access(target) {
						// Check if permission manager is available
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.checkAccess) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						const ctx = slothlet.contextManager?.tryGetContext?.();
						// Per-flow identity — otherwise this answers for whichever module entered last.
						const identity = slothlet.contextManager?.getCallerIdentity?.();
						const currentWrapper = identity?.currentWrapper;
						const callerPath = currentWrapper?.____slothletInternal?.apiPath ?? "";
						const callerFilePath = currentWrapper?.____slothletInternal?.filePath ?? null;
						const runtimeContext = ctx?.context ?? null;
						// Reaching a target is calling and reading it: both have to be allowed.
						if (!slothlet.handlers.permissionManager.checkAccess(callerPath, target, callerFilePath, null, runtimeContext, ACCESS_QUERY))
							return false;
						// Code supplied to another module's call may reach only what every call of its ceiling may as well (#597).
						return ArrayMethods.every(identityCeilings(identity), (ceiling) =>
							slothlet.handlers.permissionManager.checkAccess(
								ceiling.____slothletInternal.apiPath,
								target,
								ceiling.____slothletInternal.filePath ?? null,
								null,
								runtimeContext,
								ACCESS_QUERY
							)
						);
					},

					/**
					 * List all permission rules that apply to the calling module.
					 *
					 * @returns {Array<object>} Rules where the caller pattern matches this module.
					 * @public
					 * @example
					 * const rules = api.slothlet.permissions.self.rules();
					 */
					rules: function slothlet_permissions_self_rules() {
						// Check if permission manager is available
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.getRulesForCaller) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						// Per-flow identity: this returns the caller's own rules, so mis-attribution would
						// disclose another module's rule set.
						const identity = slothlet.contextManager?.getCallerIdentity?.();
						const currentWrapper = identity?.currentWrapper;
						const callerPath = currentWrapper?.____slothletInternal?.apiPath ?? "";
						const rules = slothlet.handlers.permissionManager.getRulesForCaller(callerPath);
						// Code supplied to another module's call sees only the rules that apply to that call as well
						// (#597), so it discloses neither module's rules beyond what both share.
						let shared = rules;
						for (let i = 0, ceilings = identityCeilings(identity); i < ceilings.length; i++) {
							const ceiling = ceilings[i];
							const ids = setFrom(
								mapList(slothlet.handlers.permissionManager.getRulesForCaller(ceiling.____slothletInternal.apiPath), (rule) => rule.id)
							);
							shared = filterList(shared, (rule) => SetMethods.has(ids, rule.id));
						}
						return shared;
					}
				},

				/**
				 * Global permission diagnostics (gatable via rules).
				 * @type {object}
				 * @public
				 */
				global: {
					/**
					 * Permission queries for any caller identity.
					 * @type {object}
					 */
					check: {
						/**
						 * Check if an arbitrary caller path is allowed to reach a target path.
						 *
						 * @param {string} caller - Caller API path.
						 * @param {string} target - Target API path.
						 * @returns {boolean} True if access is allowed.
						 * @public
						 * @example
						 * const ok = api.slothlet.permissions.global.check.access("payments.charge", "db.write");
						 */
						access: function slothlet_permissions_global_check_access(caller, target) {
							// Check if permission manager is available
							const permissionManager = slothlet.handlers?.permissionManager;
							if (!permissionManager?.checkAccess) {
								throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
							}

							const runtimeContext = slothlet.contextManager?.tryGetContext?.()?.context ?? null;
							return slothlet.handlers.permissionManager.checkAccess(caller, target, null, null, runtimeContext, ACCESS_QUERY);
						},

						/**
						 * Would `caller` be allowed to CALL `target` with `args`? The call-gate twin of
						 * `event.level` (#508): it evaluates exactly what the real call gate evaluates for a
						 * supplied caller identity — function conditions receive `{ args, target }`, a stale
						 * `requires` principal is resolved first (the only case that returns a Promise), the caller
						 * is treated as a module with no source file (no self-call bypass; a module-private target
						 * is denied), and audit events emit with `via: ["slothlet", "permissions", "global", "check", "call"]`. Conditions are evaluated
						 * against the ambient `context.run()` context, like `check.access`. Answers `true` when
						 * enforcement is disabled.
						 *
						 * Host-only: a built-in rule denies modules `slothlet.permissions.global.check.call`; the host
						 * grants it to a trusted boundary layer with an instance rule on that exact target.
						 *
						 * @param {string} caller - Caller API path (non-empty).
						 * @param {string} target - Target API path (non-empty).
						 * @param {Array<*>} [args=[]] - The arguments of the call being asked about.
						 * @returns {boolean|Promise<boolean>} True if the call would be allowed; a Promise only when a stale principal had to be resolved.
						 * @throws {SlothletError} INVALID_ARGUMENT for a non-string / empty `caller` or `target`, or a non-array `args`.
						 * @public
						 * @example
						 * const ok = await api.slothlet.permissions.global.check.call("client.app", "project.files.list", ["p1"]);
						 */
						call: function slothlet_permissions_global_check_call(caller, target, args) {
							// Check if permission manager is available
							const permissionManager = slothlet.handlers?.permissionManager;
							if (!permissionManager?.checkCall) {
								throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
							}

							const runtimeContext = slothlet.contextManager?.tryGetContext?.()?.context ?? null;
							return slothlet.handlers.permissionManager.checkCall(caller, target, args, runtimeContext);
						}
					},

					/**
					 * The rules that apply, by target path or by owning module.
					 * @type {object}
					 */
					rules: {
						/**
						 * List all rules that match a given target path.
						 *
						 * @param {string} path - Target API path.
						 * @returns {Array<object>} Matching rules.
						 * @public
						 * @example
						 * const rules = api.slothlet.permissions.global.rules.path("db.write");
						 */
						path: function slothlet_permissions_global_rules_path(path) {
							// Check if permission manager is available
							const permissionManager = slothlet.handlers?.permissionManager;
							if (!permissionManager?.getRulesForPath) {
								throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
							}

							return slothlet.handlers.permissionManager.getRulesForPath(path);
						},

						/**
						 * List all rules owned by a module.
						 *
						 * @param {string} moduleID - Module ID to look up.
						 * @returns {Array<object>} Rules owned by the module.
						 * @public
						 * @example
						 * const rules = api.slothlet.permissions.global.rules.module("mod_abc123");
						 */
						module: function slothlet_permissions_global_rules_module(moduleID) {
							// Check if permission manager is available
							const permissionManager = slothlet.handlers?.permissionManager;
							if (!permissionManager?.getRulesByModule) {
								throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
							}

							return slothlet.handlers.permissionManager.getRulesByModule(moduleID);
						}
					}
				},

				/**
				 * Global permission control (deny-by-default).
				 * @type {object}
				 * @public
				 */
				control: {
					/**
					 * The permission system's mode, or switch it. Without an argument, returns `"on"` (every rule applies),
					 * `"strict"` (as on, with the permission baseline met), `"off"` (only the built-in rules that keep module
					 * code off the framework's own namespace, root functions, and keys on api nodes), or `"disabled"`
					 * (nothing applies). With `"on"` / `true` or `"off"` / `false` it switches, then returns the mode.
					 * `"strict"` is config-only (never entered or left at runtime, `PERMISSION_STRICT_FIXED`); `"disabled"`
					 * can be left but not entered; after `seal()` switching throws `PERMISSION_SEALED`.
					 *
					 * @param {"on"|"off"|boolean} [value] - The mode to switch to.
					 * @returns {"on"|"strict"|"off"|"disabled"} The mode (after the switch, when one was asked for).
					 * @public
					 * @example
					 * api.slothlet.permissions.control.mode(); // "off" with no permissions config
					 * api.slothlet.permissions.control.mode("on");
					 */
					mode: function slothlet_permissions_control_mode(...args) {
						// Read again after the switch: in a run() / scope() the switch lands in the run's own copy.
						if (args.length > 0) slothlet.handlers.permissionManager.setMode(args[0]);
						return slothlet.handlers.permissionManager.mode();
					},

					/**
					 * Read-level gating: whether terminal data-value reads are permission-gated.
					 * @type {object}
					 */
					gating: {
						/**
						 * Read-level gating state, or switch it. Without an argument, returns whether terminal data-value reads
						 * are permission-gated; with a boolean, switches it and returns the new state.
						 *
						 * @param {boolean} [value] - True to gate terminal data-value reads, false to stop.
						 * @returns {boolean} The read-gating state (after the switch, when one was asked for).
						 * @throws {SlothletError} INVALID_ARGUMENT for a non-boolean; PERMISSION_SEALED once sealed.
						 * @public
						 * @example
						 * api.slothlet.permissions.control.gating.read(); // true
						 * api.slothlet.permissions.control.gating.read(false);
						 */
						read: function slothlet_permissions_control_gating_read(...args) {
							// Read again after the switch: in a run() / scope() the switch lands in the run's own copy.
							if (args.length > 0) slothlet.handlers.permissionManager.setReadGating(args[0]);
							return slothlet.handlers.permissionManager.isReadGatingEnabled();
						}
					},

					/**
					 * Seal the permission control surface (one-way, no unseal). After sealing, switching `mode(value)` or
					 * `gating.read(value)`, addRule/removeRule, and principal.register/unregister throw PERMISSION_SEALED.
					 * Enforcement continues to evaluate; principal.invalidate and shutdown() still work. Idempotent.
					 *
					 * @returns {void}
					 * @public
					 * @example
					 * api.slothlet.permissions.control.seal();
					 */
					seal: function slothlet_permissions_control_seal() {
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.seal) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						slothlet.handlers.permissionManager.seal();
					},

					/**
					 * The permission system's mode, what the permission baseline found when the instance started, and the
					 * capabilities rules open to module code. A met baseline means only that the checks slothlet can make
					 * passed: code that ran before slothlet (a page's own scripts, an extension, a compromised dependency)
					 * can have replaced globals or faked what the checks read (docs/PERMISSIONS.md).
					 *
					 * @returns {{mode: "on"|"strict"|"off"|"disabled", baseline: {met: boolean|null, checks: Array<{id: string, met: boolean, reason: string|null}>}, capabilities: Array<{name: string, allowed: string[]}>}}
					 *   The report. `baseline.met` is null and `baseline.checks` empty when no check ran (the mode was off
					 *   or disabled when the instance started); `reason` is null for a check that is met.
					 * @public
					 * @example
					 * const { mode, baseline } = api.slothlet.permissions.control.report();
					 * if (!baseline.met) console.warn(baseline.checks.filter((check) => !check.met));
					 */
					report: function slothlet_permissions_control_report() {
						return slothlet.handlers.permissionManager.report();
					},

					/**
					 * Whether the permission control surface has been sealed.
					 *
					 * @returns {boolean} True when the control surface is sealed.
					 * @public
					 * @example
					 * const sealed = api.slothlet.permissions.control.sealed;
					 */
					get sealed() {
						const permissionManager = slothlet.handlers?.permissionManager;
						if (!permissionManager?.isSealed) {
							throw new slothlet.SlothletError("PERMISSION_MANAGER_NOT_AVAILABLE", {});
						}

						return permissionManager.isSealed();
					}
				}
			}
		};

		// Add diagnostics if enabled
		if (config.diagnostics === true) {
			namespace.diag = {
				/**
				 * Describe API structure (like v2)
				 * @param {boolean} [showAll=false] - If true, returns full API object; if false, returns top-level keys
				 * @returns {Array|Object}
				 */
				describe: (showAll = false) => {
					// Read through the bound api, as `self` reads the root: a member the reader may not read is left
					// out and refused there, as at any node, and a file's primitive default export is its value.
					const root = slothlet.boundApi ?? userApi;
					if (showAll) {
						// Return full API structure (like v2 eager mode). Module code gets its own views of the
						// nodes, as it reads them through `self`, never the nodes themselves (#625).
						const reader = selfModuleReader(slothlet);
						if (!reader) return { ...root };
						const described = {};
						for (let ofIndex = 0, ofList = Reflect.ownKeys(root); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							// A key the root lists but does not describe to the reader (the root function's own `prototype`
							// to a reader that may not call the root) is not handed over, as a read of it is refused.
							if (Reflect.getOwnPropertyDescriptor(root, key) === undefined) continue;
							const value = root[key];
							if (typeof key !== "string") described[key] = value;
							else if (SetMethods.has(SELF_FRAMEWORK_ROOT_KEYS, key)) described[key] = selfFrameworkView(value, reader, slothlet);
							else described[key] = selfView(value, reader);
						}
						return described;
					}
					// Return top-level keys (like v2)
					return Reflect.ownKeys(root);
				},

				/**
				 * Reference object passed to slothlet initialization (merged into API)
				 * @type {Object|null}
				 */
				reference: slothlet.reference || null,

				/**
				 * Context object (user-provided context from config)
				 * @type {Object}
				 */
				context: slothlet.context || {},

				/**
				 * Inspect instance state
				 * @returns {Object}
				 */
				inspect: () => {
					// What it reports of the host's objects and of the context is handed back as the namespace shows it: no change
					// through it reaches `diag.reference`, `diag.context` or the context.
					const report = slothlet.getDiagnostics();
					report.context = heldAsNamespace(report.context);
					if (report.config !== null && typeof report.config === "object") {
						if ("reference" in report.config) report.config.reference = heldAsNamespace(report.config.reference);
						if ("context" in report.config) report.config.context = heldAsNamespace(report.config.context);
					}
					return report;
				},

				/**
				 * Get the live bound API object
				 * @returns {Object} The bound API proxy
				 */
				api: () => {
					// Module code gets the api as it reads it through `self` (#625).
					const reader = selfModuleReader(slothlet);
					const api = slothlet.getAPI();
					return reader ? selfRootView(slothlet, reader) : api;
				},

				/**
				 * Ownership diagnostics
				 * @type {object}
				 */
				owner: {
					/**
					 * Get ownership info for a specific API path
					 * @param {string} apiPath - API path to check
					 * @returns {Set<string>|null} Set of moduleIDs that own this path, or null if path not found
					 */
					get: (apiPath) => {
						if (slothlet.handlers?.ownership) {
							return slothlet.handlers.ownership.getPathOwnership(apiPath);
						}
						return null;
					},

					/**
					 * Get ownership diagnostics for all registered API paths
					 * @returns {Object|null} Ownership diagnostic data, or null if ownership tracking is disabled
					 */
					list: () => {
						return slothlet.getOwnership();
					}
				},

				/**
				 * Cache system diagnostics
				 * @type {object}
				 */
				caches: {
					/**
					 * Get cache diagnostics information
					 * @returns {{ caches: Array<{ module: string, path: string[], folder: string, mode: string, count: number, at: number }> }}
					 *   One entry per cached module.
					 * @example
					 * const diag = api.slothlet.diag.caches.get();
					 * // {
					 * //   caches: [
					 * //     { module: "base_abc", path: [], folder: "/app/api", mode: "eager", count: 45, at: 1708012345 },
					 * //     { module: "plugins_xyz", path: ["plugins"], folder: "/app/plugins", mode: "eager", count: 12, at: 1708012399 }
					 * //   ]
					 * // }
					 */
					get: () => {
						if (slothlet.handlers?.apiCacheManager) {
							return slothlet.handlers.apiCacheManager.getCacheDiagnostics();
						}
						return { caches: [] };
					},

					/**
					 * Get all moduleIDs in cache
					 * @returns {string[]} Array of moduleIDs
					 */
					ids: () => {
						if (slothlet.handlers?.apiCacheManager) {
							return slothlet.handlers.apiCacheManager.getAllModuleIDs();
						}
						return [];
					},

					/**
					 * Check if cache exists for moduleID
					 * @param {string} moduleID - Module identifier
					 * @returns {boolean} True if cache exists
					 */
					has: (moduleID) => {
						if (slothlet.handlers?.apiCacheManager) {
							return slothlet.handlers.apiCacheManager.has(moduleID);
						}
						return false;
					}
				},

				/**
				 * Hook system diagnostics (only when hooks enabled)
				 * @type {object}
				 */
				// Without a HookManager there is no hook member.
				hook: slothlet.handlers?.hookManager
					? {
							/**
							 * Hook manager enabled state
							 * @type {boolean}
							 */
							get enabled() {
								return slothlet.handlers.hookManager.enabled;
							},

							/**
							 * Compile a glob pattern into a matcher function for diagnostic use.
							 * @param {string} pattern - Glob pattern
							 * @returns {Function} Compiled matcher function
							 */
							compile: (pattern) => {
								return slothlet.handlers.hookManager.getCompilePatternForDiagnostics()(pattern);
							}
						}
					: undefined
			};
		}

		/**
		 * Freeze the current leaf's CALLER identity onto a callback (#477).
		 * @param {Function} fn - The callback whose caller identity should be pinned.
		 * @returns {Function} A wrapper that invokes `fn` as the current leaf's caller.
		 * @throws {SlothletError} PERMISSION_DENIED when the calling module has not been granted
		 *   `slothlet.pin.caller`; INVALID_ARGUMENT when `fn` is not a function.
		 * @public
		 *
		 * @description
		 * `pin` pins the leaf that calls it, so a service leaf accepting a callback on
		 * behalf of whoever called it (a scheduler's `every(interval, fn)`, a registry) can only
		 * pin itself — the callback would run as the service. `pin.caller` pins the
		 * identity `self.slothlet.metadata.caller()` reports at the moment of the call (the same
		 * resolution, shared through the metadata handler), so the callback runs as the module
		 * that called the service.
		 *
		 * Acting as your caller is a privilege: the api path `slothlet.pin.caller` is
		 * denied to every module by a built-in rule, and the host grants it, e.g.
		 * `{ caller: "scheduler.**", target: "slothlet.pin.caller", effect: "allow" }`.
		 * The check runs when the wrapper is created, not when it is invoked.
		 *
		 * When the leaf itself was called from outside any module (the host, a transport edge),
		 * the callback is pinned to **no module caller**: it runs as the host, and
		 * `metadata.caller()` returns null inside it. This is a real pin, not a passthrough.
		 *
		 * Otherwise identical to `pin`: captured once at call time and immutable after;
		 * `this` and arguments are forwarded; errors from `fn` propagate unchanged; the returned
		 * wrapper exposes `____slothletOriginal`; instanceID/contextManager are resolved live so a
		 * callback held across `reload()` targets the current instance. Runtime-mode behaviour is
		 * the same as `pin`'s — in **async** mode the identity propagates through
		 * `AsyncLocalStorage` across every `await`; in **live** mode there is one identity slot per
		 * instance, so an async callback resumed while other calls are also suspended is attributed
		 * from the call stack (failing closed, never to the host) — see docs/HOOKS.md.
		 *
		 * @example
		 * // scheduler/service.mjs — runs each job as the module that scheduled it.
		 * export function every(ms, job) {
		 *   setInterval(self.slothlet.pin.caller(job), ms);
		 * }
		 */
		const pinCaller = function slothlet_pin_caller(fn) {
			// Enforced here as well as on the route: the function is handed out as a plain value
			// (`caller` is a meta-property of the route proxy), so a reference passed on to another
			// module must still be refused for that module.
			enforceInternalPermission("slothlet.pin.caller");
			if (typeof fn !== "function") {
				throw new slothlet.SlothletError("INVALID_ARGUMENT", {
					argument: "fn",
					expected: "function",
					received: typeof fn
				});
			}
			// The identity metadata.caller() reports right now — null when the current leaf was
			// called from outside any module, which pins "no module caller" (run as the host). A module
			// that kept this function and calls it later from outside any call has no caller either, but
			// is no host: it is pinned to that module (#625).
			// Code a module made and handed out, run as that module, has no caller of its own either: run by the host, it
			// is still no host, and is pinned to that module (#597).
			const running = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
			// An identity the live runtime cannot attribute is no one's, and not the host either: a
			// callback pinned on it would run with whatever standing the store still names — as the host
			// when nothing does — never as the module the code belongs to. It is refused, the way a call
			// from that code is (see resolveEnforcedCaller's unresolved verdict). The state can occur when a registration runs with an identity the
			// runtime cannot attribute — two api paths of one module suspended while the code registering
			// runs in a file they both import (#512), code no suspended call accounts for with no node a
			// module kept to answer for it (#661), or code of a module still being built — and is guarded
			// so it fails closed rather than pinning to the host; it is not reproducible in the suite
			// (#633). Under permissions mode "disabled" it steps aside: nothing is checked there.
			/* v8 ignore next 3 */
			if (slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && running?.unresolved) {
				throw new slothlet.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("slothlet.pin.caller") });
			}
			const madeRun = running?.made === true || running?.record?.made === true;
			const fromCaller = slothlet.handlers.metadata.callerWrapper() ?? frameworkViewCaller(slothlet);
			const capturedCaller = fromCaller ?? (madeRun ? (running.currentWrapper ?? null) : null);
			// A caller that was code supplied to another call keeps that call as its ceiling (#597); the module the made
			// code runs as keeps its own.
			const capturedCeiling = fromCaller ? (running?.callerCeiling ?? null) : capturedCaller ? (running.ceiling ?? null) : null;
			const locked = function slothlet_lockedCallerCaller(...args) {
				// rawErrors: surface fn's own errors unchanged. instanceID/contextManager resolved live
				// so a callback held across a reload() targets the current instance.
				return capturedCaller
					? slothlet.contextManager.runInContext(slothlet.instanceID, fn, this, args, capturedCaller, true, false, capturedCeiling)
					: slothlet.contextManager.runInContext(slothlet.instanceID, fn, this, args, null, true, true);
			};
			// Parity with pin / the EventEmitter patch metadata.
			locked.____slothletOriginal = fn;
			return markCallerLocked(locked);
		};
		// `pin.caller` is its own api path (`slothlet.pin.caller`), so the permission
		// system gates it independently of `pin`, whose call behaviour is unchanged.
		// Configurable (still read-only) so the view a module reads `self.slothlet` through can hand it
		// over wrapped, as it does every other member: kept and called later, it runs as that module (#625).
		Objects.defineProperty(namespace.pin, "caller", {
			__proto__: null,
			value: pinCaller,
			enumerable: true,
			writable: false,
			configurable: true
		});

		/**
		 * Make a pinner bound to one module node: `pin.as(path)(fn)` returns `fn` pinned to the node at `path`, so it
		 * runs as that node wherever and whenever it is called. Host code only: made while a module call is running (the
		 * module's own code, or host code that module called), it is refused in every permission mode but "disabled",
		 * whatever the rules say. The pinner itself is the right: whoever holds it pins as that node, so a host that
		 * hands it to a module hands that module the node's standing.
		 * @param {string} path - Dotted api path of a node in a module's tree (never the framework's namespace or a
		 *   reserved root name).
		 * @returns {(fn: Function) => Function} The pinner.
		 * @throws {SlothletError} PERMISSION_DENIED when module code makes it; INVALID_ARGUMENT when `path` names no
		 *   module node.
		 * @example
		 * const pinX = api.slothlet.pin.as("ext.pkg");
		 * register(pinX(handler)); // handler runs as ext.pkg, whoever calls it
		 */
		const pinAs = function slothlet_pin_as(path) {
			if (slothlet.handlers?.permissionManager?.mode?.() !== "disabled") {
				const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
				if (identity?.unresolved || identity?.currentWrapper) {
					const caller = identity?.currentWrapper?.____slothletInternal?.apiPath;
					throw new slothlet.SlothletError("PERMISSION_DENIED", {
						caller: caller == null ? null : String(caller),
						target: ["slothlet", "pin", "as"]
					});
				}
			}
			const segments = typeof path === "string" && path !== "" ? splitText(path, ".") : null;
			// The node itself, in the tree now: a lazy leaf that has not loaded is not there yet (await it first); its
			// module's mount, or a folder above it, is.
			const found =
				segments !== null && !ArrayMethods.includes(["slothlet", "shutdown", "destroy"], segments[0])
					? resolveWrapper(nodeAtPath(slothlet, path))
					: null;
			const wrapper = found && String(found.____slothletInternal.apiPath) === path ? found : null;
			if (!wrapper) {
				throw new slothlet.SlothletError(
					"INVALID_ARGUMENT",
					{
						argument: "path",
						expected: "the api path of a node in a module's tree (a lazy node that has not loaded: await it first)",
						received: typeof path === "string" ? path : typeof path
					},
					{ hint: "HINT_INVALID_ARGUMENT_PATH" }
				);
			}
			const pinner = function slothlet_pinner(fn) {
				if (typeof fn !== "function") {
					throw new slothlet.SlothletError("INVALID_ARGUMENT", {
						argument: "fn",
						expected: "function",
						received: typeof fn
					});
				}
				const locked = function slothlet_lockedAs(...args) {
					// rawErrors, and the instance resolved live, as pin's are.
					return slothlet.contextManager.runInContext(slothlet.instanceID, fn, this, args, wrapper, true, false, null);
				};
				locked.____slothletOriginal = fn;
				return markCallerLocked(locked);
			};
			return pinner;
		};
		// The runtime metadata readers are part of the namespace as built: slothlet assigned them through the namespace
		// after the build, which the namespace now refuses.
		const metadataHandler = slothlet.handlers.metadata;
		namespace.metadata.self = function slothlet_metadata_self_runtime() {
			return metadataHandler.self();
		};
		namespace.metadata.caller = function slothlet_metadata_caller_runtime() {
			return metadataHandler.caller();
		};
		Objects.defineProperty(namespace.pin, "as", {
			__proto__: null,
			value: pinAs,
			enumerable: true,
			writable: false,
			configurable: true
		});

		hookNamespace(namespace, "slothlet");
		namespaceRoutes = createInternalRouteProxy(namespace, "slothlet", namespaceSeen);
		return namespaceRoutes;
	}

	/**
	 * Create root-level shutdown function (convenience)
	 * @returns {Function} Shutdown function that dynamically calls user hooks
	 * @private
	 */
	createShutdownFunction() {
		const slothlet = this.slothlet;
		/**
		 * The root dispose path, ungated: what the `api.shutdown()` entry below runs after its permission
		 * check, and what framework-internal callers (`api.destroy()`) run directly, so an allowed caller
		 * is never refused halfway (#529).
		 * @returns {Promise<void>}
		 */
		const runShutdown = () => runTeardownAsHost(slothlet, runShutdownBody);
		/**
		 * The dispose path's body — see `runShutdown`.
		 * @returns {Promise<void>}
		 */
		const runShutdownBody = async () => {
			// Stackable lifecycle routines (#341) — this IS the dispose path, replacing what used
			// to be a separate `collectLifecycleHooks` walk (`_collectLifecycleHooks`, removed):
			// `collectLifecycleHooks: true` now expands into an implicit root-anchored
			// `mode: "shutdown"` routine (see `Config.normalizeRoutines`), so this single call
			// covers both the default `shutdown` routine and that legacy option alike. A failing
			// contributor must not block the rest of teardown below, but must still surface to the
			// caller, so its error is captured and re-thrown only after everything else has run.
			let routineError = null;
			try {
				await slothlet.handlers.routineManager?.runShutdownModeRoutines();
			} catch (error) {
				routineError = error;
			}

			// Call user's shutdown hook first if they provided one (check dynamically) — unless the routine
			// run above already invoked it as a `mode: "shutdown"` contribution (#542).
			if (
				slothlet.userHooks?.shutdown &&
				(await isCallableValue(slothlet.userHooks.shutdown)) &&
				!slothlet.handlers.routineManager?.ranInModeRun("shutdown", slothlet.userHooks.shutdown)
			) {
				await slothlet.userHooks.shutdown();
			}
			const result = await slothlet.shutdown();
			if (routineError) throw routineError;
			return result;
		};
		slothlet._runShutdown = runShutdown;
		const shutdownFunction = {
			shutdown: async () => {
				// #529: the root `shutdown` path is permission-checked at entry, like a call to any other api
				// path — ordinary rules on `shutdown` govern it, and while the default `shutdown` routine is
				// configured a built-in rule makes it host-only. Entry only: internal teardown is not gated.
				slothlet._enforceInternalPermission?.("shutdown");
				return runShutdown();
			}
		}.shutdown;
		return shutdownFunction;
	}

	/**
	 * Create root-level run function (per-request context isolation)
	 * @returns {Function} Run function that executes callbacks with isolated context
	 * @private
	 */
	createRunFunction() {
		const slothlet = this.slothlet;
		// Get the scope function reference (created first)
		const scopeFunc = this.createScopeFunction(true);

		/**
		 * Open a run as `run()` does: validate, then delegate to scope with the config's defaults.
		 * @param {Object} contextData - Context data to merge.
		 * @param {Function} callback - Function to execute.
		 * @param {Array} args - Arguments to pass to the callback.
		 * @param {boolean} self - Whether the callback is handed the run's view first.
		 * @returns {Promise<*>} Result of callback execution.
		 */
		const openRun = (contextData, callback, args, self) => {
			// Check if per-request context is disabled
			if (slothlet.config.scope === false) {
				throw new slothlet.SlothletError("SCOPE_DISABLED", {});
			}

			// Validate parameters
			if (!contextData || typeof contextData !== "object") {
				throw new slothlet.SlothletError("SCOPE_CONTEXT_INVALID", { received: typeof contextData });
			}
			if (typeof callback !== "function") {
				throw new slothlet.SlothletError("SCOPE_CALLBACK_INVALID", { received: typeof callback });
			}

			// Delegate to scope with structured options
			// Use defaults from config for merge and isolation (isolation defaults to "full")
			return scopeFunc({
				context: contextData,
				fn: callback,
				args: args,
				merge: slothlet.config.scope?.merge || "shallow",
				isolation: slothlet.config.scope?.isolation || "full",
				self
			});
		};

		const runFunction = {
			run: async (contextData, callback, ...args) => openRun(contextData, callback, args, false)
		}.run;
		// `run.self()`: `run()` with the run's view handed to the callback first (see runViewFor). A path under `run`, so
		// a rule on `slothlet.context.run` covers it and one on `slothlet.context.run.self` is its own. Configurable (still read-only) so the view a module reads
		// `self.slothlet` through can hand it over wrapped, as it does every other member.
		Objects.defineProperty(runFunction, "self", {
			__proto__: null,
			value: { self: async (contextData, callback, ...args) => openRun(contextData, callback, args, true) }.self,
			enumerable: true,
			writable: false,
			configurable: true
		});
		return runFunction;
	}

	/**
	 * Create root-level scope function (structured per-request context with options)
	 * @param {boolean} [forRun=false] - Whether it serves `run()` / `run.self()`, whose own call was already decided:
	 *   `scope({ self: true })` called as itself is decided under the rules on `slothlet.context.run.self` as well.
	 * @returns {Function} Scope function that executes functions with isolated context
	 * @private
	 */
	createScopeFunction(forRun = false) {
		const slothlet = this.slothlet;
		const scopeFunction = {
			scope: async (options) => {
				// Check if per-request context is disabled
				if (slothlet.config.scope === false) {
					throw new slothlet.SlothletError("SCOPE_DISABLED", {});
				}

				// Validate parameters
				if (!options || typeof options !== "object") {
					throw new slothlet.SlothletError("SCOPE_OPTIONS_INVALID", { received: typeof options });
				}
				assertOptionKeys(options, "slothlet.context.scope");
				if (!options.fn || typeof options.fn !== "function") {
					throw new slothlet.SlothletError("SCOPE_FUNCTION_INVALID", { received: typeof options?.fn });
				}
				if (!options.context || typeof options.context !== "object") {
					throw new slothlet.SlothletError("SCOPE_CONTEXT_OBJECT_INVALID", { received: typeof options?.context });
				}

				const { context: contextData, fn, args = [], merge = "shallow", isolation, protect, owners, self: handView = false } = options;

				// `self: true` hands the callback the run's view first (see runViewFor).
				if (typeof handView !== "boolean") {
					throw new slothlet.SlothletError("INVALID_ARGUMENT", {
						argument: "self",
						expected: "boolean",
						received: describeScopeReceived(handView)
					});
				}
				// `self: true` hands over the view `run.self()` does, so it is decided as a call of `run.self` too, beside the
				// call of `scope` itself (see ruleTargetFor).
				if (handView && !forRun) slothlet._enforceInternalPermission?.(RUN_SELF_TARGET);
				// Who opens the run, read in the flow that opens it: module code is handed its own `self`, the host the run's.
				const opener = handView ? slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID) : null;
				const callArgs = (store) => (handView ? concatLists([runViewFor(slothlet, store, opener)], args) : args);

				// Validate merge strategy
				if (merge !== "shallow" && merge !== "deep") {
					throw new slothlet.SlothletError("SCOPE_MERGE_STRATEGY_INVALID", { merge });
				}

				// Get isolation mode (from options or config; "full" when neither names one)
				const isolationMode = isolation || slothlet.config.scope?.isolation || "full";

				// Validate isolation mode
				if (isolationMode !== "partial" && isolationMode !== "full") {
					throw new slothlet.SlothletError("SCOPE_ISOLATION_MODE_INVALID", { isolation: isolationMode });
				}

				// Owner-locked context keys (opt-in). `protect` is a write-once/unowned lock (owner =
				// PROTECT_SENTINEL); `owners` binds a key to a named owner (a caller apiPath). Owner-locking
				// is declared ONLY via scope()/run() options — never via run()'s positional args, whose 3rd+
				// arguments are forwarded to the callback.
				if (protect !== undefined && (!Arrays.isArray(protect) || ArrayMethods.some(protect, (k) => typeof k !== "string"))) {
					throw new slothlet.SlothletError("SCOPE_PROTECTED_KEYS_INVALID", { received: describeScopeReceived(protect) });
				}
				if (owners !== undefined) {
					if (typeof owners !== "object" || owners === null || Arrays.isArray(owners)) {
						throw new slothlet.SlothletError("SCOPE_KEY_OWNERS_INVALID", { received: describeScopeReceived(owners) });
					}
					// Owner VALUES are used as owner-name strings later (`enforceContextKeyWrite`'s
					// `writer.startsWith(owner + ".")`). A non-string or empty-string owner would produce
					// incorrect ownership matching (or a TypeError for a non-coercible value like a Symbol),
					// so reject it up front rather than let it surface far from the actual mistake.
					for (let ofIndex = 0, ofList = Objects.entries(owners); ofIndex < ofList.length; ofIndex++) {
						const ofEntry = ofList[ofIndex],
							key = ofEntry[0],
							owner = ofEntry[1];
						if (typeof owner !== "string" || owner.length === 0) {
							// The owner value is an api path, prefix-matched against the caller's path below (#1358).
							throw new slothlet.SlothletError(
								"INVALID_ARGUMENT",
								{
									argument: `owners.${key}`,
									expected: "non-empty string",
									received: typeof owner === "string" ? "empty string" : typeof owner
								},
								{ hint: "HINT_INVALID_ARGUMENT_PATH" }
							);
						}
					}
				}

				// Build the child store's __contextOwners map: inherit the parent's owners, then claim the
				// keys named by `protect` / `owners`. A nested scope cannot re-own a key already owned by a
				// different owner (CONTEXT_KEY_OWNED); re-claiming with the same owner is idempotent. Claims
				// are checked against the current in-progress map (not just the parent snapshot) so a key
				// named by BOTH `protect` and `owners` in the same call is caught as a within-call collision
				// instead of the later claim silently overwriting the earlier one.
				//
				// SECURITY: `protect`/`owners` keys are caller-supplied strings, so a key like "__proto__" or
				// "constructor" must never be resolved through the prototype chain. The map is always a
				// null-prototype object (`Object.create(null)`), and every read/write goes through
				// `Object.prototype.hasOwnProperty.call` — never a bare `map[key]` / `key in map` — so an
				// inherited `Object.prototype` property can neither be misread as an existing claim nor let a
				// caller-supplied key mutate the map's prototype.
				const buildContextOwners = (parentOwners) => {
					const base = parentOwners ?? null;
					let child = base;
					const claim = (key, owner) => {
						const existing = child && Objects.hasOwn(child, key) ? child[key] : undefined;
						if (existing !== undefined && existing !== owner) {
							throw new slothlet.SlothletError("CONTEXT_KEY_OWNED", { key: String(key) });
						}
						if (child === base) child = base ? Objects.assign(Objects.create(null), base) : Objects.create(null);
						child[key] = owner;
					};
					if (Arrays.isArray(protect))
						for (let ofIndex = 0, ofList = protect; ofIndex < ofList.length; ofIndex++) {
							const k = ofList[ofIndex];
							claim(k, trustedRootOwn.PROTECT_SENTINEL);
						}
					if (owners && typeof owners === "object")
						for (let ofIndex = 0, ofList = Objects.entries(owners); ofIndex < ofList.length; ofIndex++) {
							const ofEntry = ofList[ofIndex],
								k = ofEntry[0],
								o = ofEntry[1];
							claim(k, o);
						}
					return child;
				};

				// The keys this scope supplies itself (with those of the scopes it runs inside): `context.set()` while the
				// scope runs leaves them as the scope has them.
				const buildOwnKeys = (parentOwnKeys) => {
					const own = parentOwnKeys ? setFrom(setToArray(parentOwnKeys)) : new Set();
					for (let i = 0, keys = Objects.keys(contextData); i < keys.length; i++) SetMethods.add(own, keys[i]);
					if (Arrays.isArray(protect)) for (let i = 0; i < protect.length; i++) SetMethods.add(own, protect[i]);
					if (owners && typeof owners === "object")
						for (let i = 0, keys = Objects.keys(owners); i < keys.length; i++) SetMethods.add(own, keys[i]);
					return own;
				};

				// Get current context manager
				const contextManager = slothlet.contextManager;
				if (!contextManager) {
					throw new slothlet.SlothletError("CONTEXT_RUNTIME_NOT_AVAILABLE", {});
				}

				const { utilities } = slothlet.helpers;

				// For live binding mode, use child instance approach
				if (contextManager?.kind === "live") {
					// The store of THIS instance's flow the code opening the scope is part of: a run()/scope() of it only when
					// the code runs inside that flow, never one a sibling run() left in the active field while it waits.
					const currentStore = contextManager.runParent(slothlet.instanceID);

					if (!currentStore) {
						throw new slothlet.SlothletError("CONTEXT_NOT_FOUND", {
							instance: slothlet.instanceID,
							instances: ArrayMethods.join(mapKeysToArray(contextManager.instances), ", ") || "none"
						});
					}

					// Create merged context with deep clone to prevent mutation leakage
					// SECURITY: deep-clone so nested DATA objects are not shared by reference across calls. deepClone (not raw
					// structuredClone) keeps live references — functions/proxies/service handles — BY REFERENCE while still
					// deep-cloning the surrounding data, so a transport injected into context can ride run()/scope() (#408).
					let mergedContext;
					if (merge === "deep") {
						mergedContext = utilities.deepMerge(currentStore.context, contextData);
						// Deep merge still needs cloning to prevent shared references
						mergedContext = utilities.deepClone(mergedContext);
					} else {
						// Shallow merge: clone parent context first, then merge new data
						const clonedParent = utilities.deepClone(currentStore.context);
						mergedContext = { ...clonedParent, ...contextData };
					}

					// Create temporary child instance
					const childInstanceID = `${slothlet.instanceID}__run_${slothlet.clock.now()}_${StringMethods.slice(NumberMethods.toString(Math.random(), 36), 2, 9)}`;
					// The copy of the instance the run's calls are answered from: its parent run's, else the one the instance
					// has now. A reload swapping another copy in does not change it.
					// A partial scope's `self` is the instance's, so it is opened as a run outside any other is: not on the tree of the run
					// it was opened in, which its `self` would read and write instead of the instance (#1277).
					const runCopy = copyForRun(slothlet, isolationMode === "partial" ? null : currentStore);

					const childStore = {
						instanceID: childInstanceID,
						context: mergedContext,
						// Isolation mode governs `self` only, and is chosen as the run opens:
						//  - `full` (default): `self` is the run's own api (see `makeRunSelf` in handlers/unified-wrapper/run), taken now, so a write
						//    through it (deep ones, and synchronous ones made before the run has a tree of its own,
						//    included) is checked as any write and stays in the run.
						//  - `partial` (opt-in): `self` is the SHARED live reference —
						//    mutations inside the callback reach the instance (by design). Opened inside a full run it is still the
						//    instance's, not the outer run's view, which acts for that run (#1277).
						// Context is isolated in both modes (child store discarded).
						self: isolationMode === "full" ? makeRunSelf(slothlet, currentStore.self, runCopy) : (slothlet.boundApi ?? currentStore.self),
						config: currentStore.config,
						createdAt: currentStore.createdAt,
						parentInstanceID: slothlet.instanceID,
						// Carry the caller identity from the parent store so a `self.*`
						// call inside the run()/scope() callback is still attributed to
						// the module that invoked it. run()/scope() isolate context
						// data, not caller identity.
						// Code a caller supplied to the running call scopes as that caller, under the call as its
						// ceiling (#597); otherwise the store's own caller identity carries over as it is.
						...runtime_scopeIdentity(slothlet, currentStore),
						callerWrapper: currentStore.callerWrapper,
						// Inherit slothlet ref so runtime self set-traps can reach apiManager
						// from inside `api.slothlet.context.run()` / `.scope()` callbacks.
						slothlet: currentStore.slothlet,
						// Inherit + extend owner-locked context keys (opt-in); null when no key is owned.
						__contextOwners: buildContextOwners(currentStore.__contextOwners),
						// The keys this scope supplied itself, which `context.set()` leaves alone while it runs.
						__ownKeys: buildOwnKeys(currentStore.__ownKeys),
						[RUN_COPY]: runCopy
					};
					// Propagate the trusted-root marker so a host-level `run()`/`scope()` (whose parent
					// is the trusted base store and which carries no module caller) stays trusted. A
					// module-initiated scope inherits the module as `currentWrapper`, so it is enforced
					// as an inter-module call regardless of this marker.
					if (currentStore[trustedRootOwn.TRUSTED_ROOT] === true) {
						Objects.defineProperty(childStore, trustedRootOwn.TRUSTED_ROOT, { __proto__: null, value: true, configurable: true });
					}

					// A run opened in a flow that carries slothlet's marks (a reload's build, say) carries them too.
					contextManager.carryMarks(currentStore, childStore);

					// Register child instance
					MapMethods.set(contextManager.instances, childInstanceID, childStore);
					// Work the run leaves behind can outlive it and a reload: the reload moves the store to the new ID.
					trackFlowStore(childStore.slothlet, childStore);
					// The run's own store, told apart from its calls' copies of it (see hostKeepsMadeIn).
					recordRunStore(childStore, currentStore);

					try {
						// Execute callback in the child store, marked on the stack as a run()/scope() callback (see runParent). The
						// body's promise is slothlet's own, so it is waited for through a promise of slothlet's: `await` on an engine
						// promise would read `constructor` off `Promise.prototype`, where module code can have put a getter.
						return await settledWith(contextManager.runFlowBody(childInstanceID, fn, callArgs(childStore)));
					} finally {
						// Cleanup child
						MapMethods.delete(contextManager.instances, childInstanceID);
						// The callback has settled; the run's copy lives on while work it began is still to finish.
						if (childStore[RUN_COPY] !== null) releaseRunWork(childStore[RUN_COPY]);
					}
				}

				// For async mode, use child instance approach
				if (contextManager?.kind === "async") {
					// CRITICAL: Get THIS instance's store (base or child), not just any active store
					let currentStore = null;

					// Check if active ALS context is THIS instance or a child of THIS instance
					const activeStore = contextManager.tryGetContext();
					if (activeStore) {
						const isOurContext =
							activeStore.instanceID === slothlet.instanceID ||
							activeStore.parentInstanceID === slothlet.instanceID ||
							StringMethods.startsWith(activeStore.instanceID, slothlet.instanceID + "__run_");

						if (isOurContext) {
							currentStore = activeStore;
						}
					}

					// Fall back to base store if not in our context
					if (!currentStore) {
						const baseStore = MapMethods.get(contextManager.instances, slothlet.instanceID);
						if (!baseStore) {
							throw new slothlet.SlothletError("CONTEXT_NOT_FOUND", {
								instance: slothlet.instanceID,
								instances: ArrayMethods.join(mapKeysToArray(contextManager.instances), ", ") || "none"
							});
						}
						currentStore = baseStore;
					}

					// Create new store with merged context (deep cloned for isolation)
					// SECURITY: deep-clone so nested DATA objects are not shared by reference across calls. deepClone (not raw
					// structuredClone) keeps live references — functions/proxies/service handles — BY REFERENCE while still
					// deep-cloning the surrounding data, so a transport injected into context can ride run()/scope() (#408).
					let mergedContext;
					if (merge === "deep") {
						mergedContext = utilities.deepMerge(currentStore.context, contextData);
						// Deep merge still needs cloning to prevent shared references
						mergedContext = utilities.deepClone(mergedContext);
					} else {
						// Shallow merge: clone parent context first, then merge new data
						const clonedParent = utilities.deepClone(currentStore.context);
						mergedContext = { ...clonedParent, ...contextData };
					}

					// Create temporary child instance
					const childInstanceID = `${slothlet.instanceID}__run_${slothlet.clock.now()}_${StringMethods.slice(NumberMethods.toString(Math.random(), 36), 2, 9)}`;
					// The copy of the instance the run's calls are answered from: its parent run's, else the one the instance
					// has now. A reload swapping another copy in does not change it.
					// A partial scope's `self` is the instance's, so it is opened as a run outside any other is: not on the tree of the run
					// it was opened in, which its `self` would read and write instead of the instance (#1277).
					const runCopy = copyForRun(slothlet, isolationMode === "partial" ? null : currentStore);

					const childStore = {
						instanceID: childInstanceID,
						context: mergedContext,
						// Isolation mode governs `self` only, and is chosen as the run opens:
						//  - `full` (default): `self` is the run's own api (see `makeRunSelf` in handlers/unified-wrapper/run), taken now, so a write
						//    through it (deep ones, and synchronous ones made before the run has a tree of its own,
						//    included) is checked as any write and stays in the run.
						//  - `partial` (opt-in): `self` is the SHARED live reference —
						//    mutations inside the callback reach the instance (by design). Opened inside a full run it is still the
						//    instance's, not the outer run's view, which acts for that run (#1277).
						// Context is isolated in both modes (child store discarded).
						self: isolationMode === "full" ? makeRunSelf(slothlet, currentStore.self, runCopy) : (slothlet.boundApi ?? currentStore.self),
						config: currentStore.config,
						createdAt: currentStore.createdAt,
						parentInstanceID: slothlet.instanceID,
						// Carry the caller identity from the parent store so a `self.*`
						// call inside the run()/scope() callback is still attributed to
						// the module that invoked it. run()/scope() isolate context
						// data, not caller identity.
						// Code a caller supplied to the running call scopes as that caller, under the call as its
						// ceiling (#597); otherwise the store's own caller identity carries over as it is.
						...runtime_scopeIdentity(slothlet, currentStore),
						callerWrapper: currentStore.callerWrapper,
						// Inherit slothlet ref so runtime self set-traps can reach apiManager
						// from inside `api.slothlet.context.run()` / `.scope()` callbacks.
						slothlet: currentStore.slothlet,
						// Inherit + extend owner-locked context keys (opt-in); null when no key is owned.
						__contextOwners: buildContextOwners(currentStore.__contextOwners),
						// The keys this scope supplied itself, which `context.set()` leaves alone while it runs.
						__ownKeys: buildOwnKeys(currentStore.__ownKeys),
						[RUN_COPY]: runCopy
					};
					// Propagate the trusted-root marker so a host-level `run()`/`scope()` (whose parent
					// is the trusted base store and which carries no module caller) stays trusted. A
					// module-initiated scope inherits the module as `currentWrapper`, so it is enforced
					// as an inter-module call regardless of this marker.
					if (currentStore[trustedRootOwn.TRUSTED_ROOT] === true) {
						Objects.defineProperty(childStore, trustedRootOwn.TRUSTED_ROOT, { __proto__: null, value: true, configurable: true });
					}

					// Register child instance
					MapMethods.set(contextManager.instances, childInstanceID, childStore);
					// Work the run leaves behind can outlive it and a reload: the reload moves the store to the new ID.
					trackFlowStore(childStore.slothlet, childStore);
					// The run's own store, told apart from its calls' copies of it (see hostKeepsMadeIn).
					recordRunStore(childStore, currentStore);

					try {
						// Run the callback in the run's store. Its result is taken up there too: a thenable that is no native
						// promise has its `then` called in a job, which runs in the run only when the job is queued inside it.
						const given = callArgs(childStore);
						return await contextManager.als.run(childStore, () => runtime_adoptInStore(Reflect.apply(fn, undefined, given)));
					} finally {
						// Cleanup: Remove temporary child instance
						MapMethods.delete(contextManager.instances, childInstanceID);
						// The callback has settled; the run's copy lives on while work it began is still to finish.
						if (childStore[RUN_COPY] !== null) releaseRunWork(childStore[RUN_COPY]);
						// A run that was open at the shutdown holds its store (see releaseModuleLoadStores): released now,
						// once the instance has ended and the run is over.
						contextManager.releaseHeldStore?.(childStore);
					}
				}

				throw new slothlet.SlothletError("CONTEXT_RUNTIME_UNSUPPORTED", {
					manager: contextManager.constructor.name
				});
			}
		}.scope;
		return scopeFunction;
	}

	/**
	 * Create root-level destroy function (permanent destruction)
	 * @param {Object} api - Full API object
	 * @returns {Function} Destroy function that dynamically calls user hooks
	 * @private
	 */
	createDestroyFunction(api) {
		const slothlet = this.slothlet;
		const destroyFunction = {
			// Framework-internal teardown runs as the host (#529), so a module that may call destroy() is
			// not refused halfway by a routine contribution's own call gate.
			destroy: async () => {
				// #529: the root `destroy` path is permission-checked at entry against ordinary rules on
				// `destroy` (it is not a default routine, so no built-in rule applies). Entry only.
				slothlet._enforceInternalPermission?.("destroy");
				return runTeardownAsHost(slothlet, destroyBody);
			}
		}.destroy;
		/**
		 * The destroy path's body — see `destroyFunction`.
		 * @returns {Promise<void>}
		 */
		const destroyBody = async () => {
			// Stackable lifecycle routines (#341) — this IS the dispose path for `destroy`,
			// replacing what used to be a separate `collectLifecycleHooks` walk
			// (`_collectLifecycleHooks("destroy")`, removed): `collectLifecycleHooks: true` now
			// expands into an implicit root-anchored `mode: "destroy"` routine (see
			// `Config.normalizeRoutines`). `mode: "shutdown"` routines still run too, via the
			// `api.shutdown()` call below — this only covers routines meant to fire on `destroy()`
			// specifically. Same capture-then-rethrow-after-teardown shape as
			// `createShutdownFunction()`: a failing contributor must not block the rest of
			// teardown, but must still surface to the caller.
			let routineError = null;
			try {
				await slothlet.handlers.routineManager?.runDestroyModeRoutines();
			} catch (error) {
				routineError = error;
			}

			// Call user's destroy hook first if they provided one (check dynamically) — unless the routine
			// run above already invoked it as a `mode: "destroy"` contribution (#542).
			if (
				slothlet.userHooks?.destroy &&
				(await isCallableValue(slothlet.userHooks.destroy)) &&
				!slothlet.handlers.routineManager?.ranInModeRun("destroy", slothlet.userHooks.destroy)
			) {
				await slothlet.userHooks.destroy();
			}

			// Then shutdown cleanly using wrapped api.shutdown() (which calls user's shutdown hook).
			// `api.shutdown()` can itself throw a deferred `mode: "shutdown"` routine aggregate
			// (createShutdownFunction() has the same capture-then-rethrow-after-teardown shape) —
			// capture that here too, rather than letting it propagate immediately, so a shutdown-mode
			// routine failure can't abort destroy() before isDestroyed/key-clearing/api-nulling below.
			try {
				if (api && typeof api.shutdown === "function") {
					// The ungated dispose path: destroy()'s own shutdown is framework-internal, so a caller
					// allowed to destroy is not refused halfway by the root `shutdown` rule (#529).
					await slothlet._runShutdown();
				} else {
					// Fallback if api.shutdown not available
					await slothlet.shutdown();
				}
			} catch (error) {
				if (!routineError) routineError = error;
			}

			// Then try to destroy the API object itself
			// Note: This can't truly delete properties from the returned object
			// but we can mark it as destroyed and prevent further use
			slothlet.isDestroyed = true;

			// Clear all references we can from both api and slothlet.api
			const objectsToClear = filterList([api, slothlet.api], (obj) => obj && typeof obj === "object");

			for (let ofIndex = 0, ofList = objectsToClear; ofIndex < ofList.length; ofIndex++) {
				const obj = ofList[ofIndex];
				const keys = Objects.keys(obj);
				for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					try {
						delete obj[key];
					} catch (_) {
						// Some properties may not be deletable
					}
				}
			}

			// Clear slothlet.api reference
			slothlet.api = null;

			if (routineError) throw routineError;
		};
		return destroyFunction;
	}

	/**
	 * Attach built-in methods to user API
	 * @param {Object} userApi - User API object
	 * @param {Object} builtins - Built-in methods to attach
	 * @private
	 */
	attachBuiltins(userApi, builtins) {
		// Attach slothlet namespace
		// Note: Using configurable: true for vitest compatibility (worker reuse)
		Objects.defineProperty(userApi, "slothlet", {
			__proto__: null,
			value: builtins.slothlet,
			enumerable: true,
			writable: false,
			configurable: true
		});

		// Attach root-level shutdown (convenience)
		Objects.defineProperty(userApi, "shutdown", {
			__proto__: null,
			value: builtins.shutdown,
			enumerable: true,
			writable: false,
			configurable: true
		});

		// The build passes destroy: null and attaches destroy itself once the api exists (createDestroyFunction needs
		// it); a caller that has already built destroy gets it attached here.
		if (builtins.destroy !== null) {
			Objects.defineProperty(userApi, "destroy", {
				__proto__: null,
				value: builtins.destroy,
				enumerable: true,
				writable: false,
				configurable: true
			});
		}
	}
}
