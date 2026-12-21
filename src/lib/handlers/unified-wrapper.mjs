/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper.mjs
 *	@Date: 2026-01-30T16:47:31-08:00 (1769820451)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:24-08:00 (1798825344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Unified wrapper - combines ____impl pattern, lazy/eager modes, materialization, and context binding
 * @module @cldmv/slothlet/handlers/unified-wrapper
 * @internal
 */

// `util.types.isProxy` (proxy detection) and `util.inspect.custom` are the only members used
// here; both resolve through the platform shim in a browser (#123). A browser has no
// Proxy-detection API, so isProxy returns false — slothlet's OWN wrappers are detected via
// resolveWrapper(), so only arbitrary USER proxies (rare in browser) lose detection.

import { holdImpl, bindNodeResolver } from "#helpers/structure-close";
import { isNode, util, EventEmitter, scheduleMacrotask } from "#helpers/platform";
import {
	isCarryLayer,
	isPlainHostObject,
	isCompositionLayer,
	layerUnderlying,
	internals as compositionInternals
} from "#helpers/composition";
import { SlothletError } from "#errors";
import { isFrameworkReservedKey, internals as reservedKeysInternals } from "#helpers/reserved-keys";
import { internals as classInstanceWrapperInternals } from "#helpers/class-instance-wrapper";
import { internals as trustedRootInternals } from "#handlers/trusted-root";
import { internals as framePlacementInternals } from "#handlers/frame-placement";
import { internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import { internals as sharedValuesInternals } from "#handlers/shared-values";
import { internals as cloneContextInternals } from "#helpers/clone-context";
import { internals as functionSourceContextInternals } from "#helpers/function-source-context";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	copyList,
	Errors,
	filterList,
	concatLists,
	FunctionMethods,
	Map,
	listPush,
	mapList,
	MapMethods,
	Math,
	NativeProcess,
	NumberMethods,
	Objects,
	Processes,
	promiseAll,
	ObjectProtoSetter,
	Reflect,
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
	TypeError,
	WeakMap,
	WeakMapMethods,
	WeakSetMethods,
	generatorSteps,
	Number
} from "#helpers/intrinsics";
import { ownThen } from "#helpers/promise-context";
import { isRawRunView, setKindCheck, setProxyCheck } from "#helpers/run-snapshot";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";

import { WrapperBase } from "#handlers/unified-wrapper/base";
import { ValuesLayer } from "#handlers/unified-wrapper/values";
import { NodesLayer } from "#handlers/unified-wrapper/nodes";
import { RulesLayer } from "#handlers/unified-wrapper/rules";
import { RunLayer } from "#handlers/unified-wrapper/run";
import { ViewsLayer } from "#handlers/unified-wrapper/views";
import { MembraneLayer } from "#handlers/unified-wrapper/membrane";
import { RootLayer } from "#handlers/unified-wrapper/root";
import { RuntimeBridgeLayer } from "#handlers/unified-wrapper/runtime-bridge";
import { WaitingLayer } from "#handlers/unified-wrapper/waiting";
import { MaterializeLayer } from "#handlers/unified-wrapper/materialize";
import { TrapsLayer } from "#handlers/unified-wrapper/traps";

const { setApiNodeCheck } = compositionInternals("lib/handlers/unified-wrapper");

const reservedKeysOwn = reservedKeysInternals("lib/handlers/unified-wrapper");

const { runtime_unwrapClassInstance, runtime_classInstanceCreator, setModuleInstanceCheck } =
	classInstanceWrapperInternals("lib/handlers/unified-wrapper");

const trustedRootOwn = trustedRootInternals("lib/handlers/unified-wrapper");

const {
	fileNodes,
	handedLeafFunctions,
	registerLeafFile,
	releaseLeafFileRefs,
	dropLeafFileReferences,
	pruneDeadLeafRefs,
	setModuleNodeResolver,
	setHostPrototypeCheck,
	frameDefiner,
	calledByHost,
	hostCodeStart,
	hostStartedByNames,
	readNearStack,
	runtime_codeWritersOnStack,
	runtime_readAtLoadingTopLevel,
	isLeafFileFunction,
	leafOfCopy,
	outerCallerCeiling,
	setApiValueCheck,
	setHandedArguments,
	setHandedOutCheck,
	setInboundOriginal,
	setResultAttributor
} = framePlacementInternals("lib/handlers/unified-wrapper");

const { markFrameworkInternal, versionDispatcherRecord } = frameworkInternalsInternals("lib/handlers/unified-wrapper");

const { recordSharedExports } = sharedValuesInternals("lib/handlers/unified-wrapper");

const { setCloneModuleProxyReader, setCloneViewReader, setCloneNodeReader } = cloneContextInternals("lib/handlers/unified-wrapper");

const { setFunctionSourceReader } = functionSourceContextInternals("lib/handlers/unified-wrapper");

// Symbol to mark properties added during collision merge (so materialization knows to allow folder children alongside them)
const ____COLLISION_MERGED_PROPERTY = Symbol("collisionMergedProperty");

/**
 * The modules a function handed over between modules is running for, innermost last (see `ACTING_FOR` in
 * `handlers/trusted-root`): while one runs through its crossing view, a write it makes through a prototype's handle or to
 * an api node has to be that module's to make as well as the executing module's, as a write through a view the module
 * held would be ({@link assertReaderWrite}).
 * @type {object[]}
 * @private
 */
const ACTING_FOR = trustedRootOwn.ACTING_FOR;

/**
 * The kinds of built-in a run copies, by the name {@link dataKind} gives them, as `helpers/run-snapshot` names them.
 * @type {Record<string, string>}
 * @private
 */
const SNAPSHOT_KINDS = Objects.freeze({
	__proto__: null,
	map: "map",
	set: "set",
	date: "date",
	regexp: "regexp",
	typedarray: "typed",
	arraybuffer: "buffer",
	dataview: "dataview",
	weakmap: "weak",
	weakset: "weak",
	weakref: "weak",
	promise: "promise"
});

/**
 * Whether a value is a Proxy the wrapper registry holds — a node's proxy, or a view of a node one of the
 * framework's own views stands for — or one of the framework's own views of its members (`self.slothlet.*`,
 * `shutdown`, `destroy`), from any instance: the registry and the framework-view table are statics of the
 * wrapper class, so an entry outlives the instance it was made for, and both are as answerable in the
 * browser as on Node.
 * @param {*} value - The value.
 * @returns {boolean} True for one of slothlet's own proxies. False before the wrapper class has built, which
 * is before anything of slothlet's own exists to be registered.
 * @internal
 *
 * @example
 * if (isWrapperRegistryProxy(value)) return value;
 */
export function isWrapperRegistryProxy(value) {
	return (
		(isRegisteredProxy !== undefined && isRegisteredProxy(value)) ||
		(FRAMEWORK_VIEW_TARGETS !== undefined && WeakMapMethods.has(FRAMEWORK_VIEW_TARGETS, value))
	);
}

/**
 * Whether a value is a stand-in a lazy node handed out for a member it has not loaded (#653): a change made through
 * one is made on the node it stands for once that node loads.
 * @param {*} value - The value.
 * @returns {boolean} True for a stand-in.
 * @internal
 *
 * @example
 * if (isLazyStandIn(parent)) parent = walkAgain();
 */
export function isLazyStandIn(value) {
	return WeakSetMethods.has(STAND_INS, value);
}

/**
 * Drop the changes queued through stand-ins of an instance, and the refusals of those already made, when the whole
 * instance reloads or shuts down (#653): the nodes they were made on are gone, as eager mode's changes are.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 * @example
 * releaseStandInChanges(slothlet);
 */
function releaseStandInChanges(slothlet) {
	for (const holder of setValues(WeakMapMethods.get(PENDING_CHANGES, slothlet))) holder.____slothletInternal.pendingChanges = null;
	WeakMapMethods.delete(PENDING_CHANGES, slothlet);
	WeakMapMethods.delete(REFUSED_CHANGES, slothlet);
}

/**
 * What {@link queuedTakes} answers with nothing queued.
 * @type {ReadonlyArray<{path: string, seq: number, stayed: Array<object>}>}
 * @private
 */
const NO_TAKES = Objects.freeze([]);

/**
 * What the deletes an instance has queued for nodes that have not loaded take (see {@link ApiManager#queuedTaking}).
 * @param {object} slothlet - The instance.
 * @param {boolean} [onTree=false] - Only the deletes queued on a node still on the tree, which can still be made.
 * @returns {Array<{path: string, seq: number, stayed: Array<object>}>} One for each delete waiting.
 * @internal
 * @example
 * queuedTakes(slothlet); // [{ path: "a.x", seq: 1 }]
 */
function queuedTakes(slothlet, onTree = false) {
	const pending = WeakMapMethods.get(PENDING_CHANGES, slothlet);
	// Asked for every re-pointed node a query walks: with nothing queued, nothing is built.
	if (pending === undefined || SetMethods.size(pending) === 0) return NO_TAKES;
	const takes = [];
	const holders = setToArray(pending);
	for (let index = 0; index < holders.length; index++) {
		// A node a reload put another in place of keeps what was queued on it, and never loads to make it.
		if (onTree && nodeAtPath(slothlet, holders[index].____slothletInternal.apiPath) !== holders[index]) continue;
		const changes = holders[index].____slothletInternal.pendingChanges ?? [];
		for (let at = 0; at < changes.length; at++) if (changes[at].taken) listPush(takes, changes[at].taken);
	}
	return takes;
}

/**
 * How many refusals of queued changes an instance holds (see {@link takeRefusedChange}).
 * @param {object} slothlet - The instance.
 * @returns {number} The count.
 * @internal
 * @example
 * refusedChangeCount(slothlet); // 0
 */
function refusedChangeCount(slothlet) {
	return WeakMapMethods.get(REFUSED_CHANGES, slothlet)?.length ?? 0;
}

/**
 * Names the get trap answers from the wrapper itself unless the module exports that name (#475), plus
 * `prototype`, which a callable wrapper's function target answers. None of them is an api member unless
 * the module or folder provides one (#571). `then` is deliberately absent: the get trap answers it on its
 * own, as the loader of a lazy node that has not loaded, and otherwise as a member holding data or nothing.
 * @type {ReadonlySet<string>}
 * @private
 */
const WRAPPER_ANSWERED_PROPS = setFrom(["constructor", "length", "name", "prototype", "toString", "valueOf", "toJSON"]);

/**
 * The framework-reserved keys the get trap answers itself (each has an explicit handler there); every other reserved
 * key reads as `undefined` through a node. Built once: the trap only tests membership.
 * @type {ReadonlySet<string>}
 * @private
 */
const GET_TRAP_ALLOWED_INTERNALS = setFrom(["___materialize", "____materializeOnCreate", "____displayName"]);

/**
 * The language's own `__proto__` setter, taken when this file loads.
 * @type {function(this: object, (object|null)): void}
 * @private
 */
const OBJECT_PROTO_SETTER = ObjectProtoSetter;

/**
 * Node's built-in modules slothlet itself loads, whose exports are recorded as made by no module (see
 * recordSharedExports) when this file loads, before any module's code runs: a module handing one out (the
 * `EventEmitter` class, `fs.promises`) hands it out as it is, the same value for every module and instance. Only these:
 * loading every built-in up front would cost each process its startup, and a built-in first loaded later could carry
 * what a module put on it. A value of any other built-in is handed out as the module's.
 * @type {string[]}
 * @private
 */
const SHARED_BUILTINS = [
	"async_hooks",
	"buffer",
	"crypto",
	"events",
	"fs",
	"fs/promises",
	"module",
	"net",
	"os",
	"path",
	"stream",
	"url",
	"util",
	"vm",
	"zlib"
];

if (isNode)
	for (let ofIndex = 0, ofList = SHARED_BUILTINS; ofIndex < ofList.length; ofIndex++) {
		const id = ofList[ofIndex];
		recordSharedExports(Processes.getBuiltinModule(`node:${id}`));
	}

/**
 * Drop the record of what a module made (#597): a module removed whole, or — with no module given — every module of
 * an instance that shut down. Stand-ins already handed out keep working; the module's next value is a new stand-in.
 * @param {object} slothlet - The instance.
 * @param {string} [moduleID] - The module, or every module of the instance when omitted.
 * @returns {void}
 * @internal
 * @example
 * releaseModuleMakers(slothlet, "plugins-core");
 */
function releaseModuleMakers(slothlet, moduleID) {
	// Both callers pass their own instance; checked so a missing one is a no-op rather than a throw.
	/* v8 ignore if */
	if (!slothlet) return;
	if (moduleID === undefined) {
		WeakMapMethods.delete(MAKERS, slothlet);
		// The changes queued through its stand-ins, and the refusals of those made, go with the instance too (#653).
		releaseStandInChanges(slothlet);
		return;
	}
	WeakMapMethods.get(MAKERS, slothlet) == null ? undefined : MapMethods.delete(WeakMapMethods.get(MAKERS, slothlet).byID, moduleID);
}

/**
 * How many module records an instance holds (see {@link makerOf}).
 * @param {object} slothlet - The instance.
 * @returns {number} The count.
 * @internal
 * @example
 * moduleMakerCount(slothlet); // 3
 */
function moduleMakerCount(slothlet) {
	return WeakMapMethods.get(MAKERS, slothlet)?.byID.size ?? 0;
}

// Only an instance of a class some module wrote gets the async runtime's context wrapper (#328): a `URL`, a `Response`
// or an `Intl.NumberFormat` a module returns is the object itself.
setModuleInstanceCheck((value) => isCodeObject(value));

setHostPrototypeCheck(
	(owner, value) =>
		value !== null &&
		typeof value === "object" &&
		Boolean(owner?.____slothlet) &&
		knownPrototype(owner.____slothlet, behindMemberView(value)) !== undefined
);

setHandedOutCheck(
	(value) =>
		value !== null &&
		(typeof value === "object" || typeof value === "function") &&
		(WeakMapMethods.has(STAND_IN_RECORDS, value) ||
			WeakMapMethods.has(CROSSINGS, value) ||
			// A run's view of an instance is handed out as the reader holds the object behind it (see `constructedView`).
			WeakMapMethods.has(RUN_INSTANCE_VIEWS, value) ||
			// A view handed back to the caller that handed it is already the caller's (#1122).
			isCallerView(value) ||
			isPrototypeHandle(value) ||
			// A node of the api is handed out as it is: its own traps decide every access and run its calls as the
			// node's module, so a class instance it fronts comes back as the node (#1448) and the context managers
			// hand it on unwrapped. The context wrapper (#328) around it would take a call's receiver one the node's
			// own checks cannot resolve, and a `#private` method would not find its fields (#1510).
			isSlothletValue(value))
);

// A crossing view of the class prototype guard stands for the value too: what the caller handed is what is looked into.
setInboundOriginal((value) => {
	// Both readers (frame-placement's argument walk and its hand-out check) pass objects only; a primitive is its own.
	/* v8 ignore if */
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	const behind = uncross(value);
	return typeof behind === "object" && behind !== null ? (WeakMapMethods.get(INBOUND_VIEWS, behind)?.original ?? behind) : behind;
});

/**
 * The node fronting each function of a module's, per instance (#667): a class's base class is reported as the node
 * that fronts it, so `Object.getPrototypeOf(self.v.Sub)` answers `self.v.Base` as it answers `Base` on the classes.
 * Held weakly, so a node never outlives its instance through the module's function.
 * @type {WeakMap<object, WeakMap<Function, WeakRef<Function>>>}
 * @private
 */
/**
 * A new set of a folder's entry names, handed as an array or a set (the names slothlet's own builders collect).
 * @param {Array<string>|Set<string>} names - The names.
 * @returns {Set<string>} The set.
 * @private
 */
function setFromNames(names) {
	return setFrom(Arrays.isArray(names) ? names : setToArray(names));
}

// The run snapshot tells the built-ins it copies apart by the same checks the handlers use (see helpers/run-snapshot).
setKindCheck((value) => SNAPSHOT_KINDS[dataKind(value) ?? ""] ?? null);

// The run snapshot hands out and saves a Proxy as it is, never reading through its traps (see helpers/run-snapshot).
setProxyCheck((value) => value !== null && (typeof value === "object" || typeof value === "function") && util.types.isProxy(value));

// The platform's cloning functions copy the data behind a crossing view (see helpers/clone-context): the value a
// stand-in or the async runtime's context wrapper stands for, where the view is of one. The host's front over a run's
// copy of a built-in (see `hostFront` in the run layer) stands for that copy.
setCloneViewReader((value) => {
	const allowed = resultClone(value);
	if (allowed !== undefined) return allowed;
	const hostCopy = HOST_FRONTS === undefined ? undefined : WeakMapMethods.get(HOST_FRONTS, value);
	if (hostCopy !== undefined) return hostCopy;
	const crossing = WeakMapMethods.get(CROSSINGS, value);
	if (crossing === undefined) return undefined;
	const behind = crossing.original;
	if (typeof behind !== "object") return behind;
	return WeakMapMethods.get(STAND_IN_RECORDS, behind)?.original ?? runtime_unwrapClassInstance(behind);
});

// `Function.prototype.toString` answers the source of the function behind an api node, a view of one, a view of another
// module's function, or a stand-in for a returned function (#750): what each already answers to its own `toString()`.
// Only the function is told here; the patch reads its text and hands nothing out.
setFunctionSourceReader((value) => {
	if (typeof value !== "function") return undefined;
	const wrapper = viewedNodeWrapper(value);
	if (wrapper !== null) {
		const internal = wrapper.____slothletInternal;
		if (internal.invalid || (internal.mode === "lazy" && !internal.state.materialized)) return undefined;
		const fn = functionOf(internal.impl);
		// A function default with named exports beside it is held under a layer: the module's function is the one under it.
		return fn ? layerUnderlying(fn) : undefined;
	}
	const behind = WeakMapMethods.get(CROSSINGS, value)?.original ?? value;
	const original = WeakMapMethods.get(STAND_IN_RECORDS, behind)?.original ?? (behind !== value ? behind : undefined);
	return typeof original === "function" ? original : undefined;
});

// The platform's cloning functions refuse a module's own Proxy wherever it sits in a value (#1096): the reader answers the
// module's Proxy a value is, or the one a stand-in slothlet handed out stands for (with the permission system on, a
// module's Proxy reaches another module as a stand-in).
setCloneModuleProxyReader((value) => {
	// Before any node is made there is no module value to tell apart.
	if (isModuleProxy === undefined) return undefined;
	// A view slothlet made over a module's value (a self member view, a crossing) stands for that value: the module's Proxy
	// it stands for is refused, anything else is copied through the view as before. A run's view is its own copy.
	const selfRecord = WeakMapMethods.get(SELF_MEMBER_VIEWS, value);
	if (selfRecord !== undefined) return moduleProxyIn(selfRecord.value);
	const crossing = WeakMapMethods.get(CROSSINGS, value);
	if (crossing !== undefined) return moduleProxyIn(crossing.original);
	if (WeakMapMethods.has(RUN_VIEWS, value) || isRawRunView(value)) return undefined;
	return moduleProxyIn(value);
});

/**
 * The module's own Proxy a value is, or that a stand-in slothlet handed out for it stands for (#1096).
 * @param {*} value - The value.
 * @returns {object|undefined} The module's Proxy, or undefined for anything else.
 * @private
 */
function moduleProxyIn(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return undefined;
	if (isModuleProxy(value)) return isCompositionLayer(value) ? layerUnderlying(value) : value;
	const original = WeakMapMethods.get(STAND_IN_RECORDS, value)?.original;
	return original !== undefined && isModuleProxy(original) ? original : undefined;
}

// The platform's cloning functions copy an api node's data too (#751): member by member through the node (or the view
// of it the caller holds), so each read is the node's own, with its checks, and the module's object is never handed over.
setCloneNodeReader((value) => {
	// A run's view (of a node, or of an object it reached as itself) is copied member by member through the view: what
	// the run reads, as of its start, with what it wrote. A callable one is a function, which the platform refuses.
	if (WeakMapMethods.has(RUN_VIEWS, value) || isRawRunView(value))
		return typeof value === "function" ? { value } : { list: Arrays.isArray(value) };
	// A view `self` handed a module over a built-in data object or an error a module holds: while the permission system is
	// on it is copied from reads of it (see `runtime_slotCopy` in clone-context), off it is the platform's to clone.
	const record = WeakMapMethods.get(SELF_MEMBER_VIEWS, value);
	if (record !== undefined) {
		const data = record.value;
		if (data === null || typeof data !== "object" || !holdsSlottedData(data)) return undefined;
		return record.slothlet?.handlers?.permissionManager?.isEnabled?.() ? { slots: data, members: value } : { value: data };
	}
	const wrapper = viewedNodeWrapper(value);
	if (wrapper === null) return undefined;
	const internal = wrapper.____slothletInternal;
	// A node with no value yet (lazy, not loaded) or no longer one has nothing to copy: the platform's refusal stands.
	if (internal.invalid || (internal.mode === "lazy" && !internal.state.materialized)) return undefined;
	const impl = internal.impl;
	if (impl === null || impl === undefined) return undefined;
	// A function is refused by the platform, as the module's function is; a primitive is copied as itself.
	const fn = functionOf(impl);
	if (fn) return { value: fn };
	if (typeof impl !== "object") return { value: impl };
	if (Arrays.isArray(impl)) return { list: true };
	// A module's own Proxy is refused by the platform, as it is in plain JavaScript. The node holds it under a layer
	// when the file exports more beside it, so the module's value is the one under the layer.
	const own = layerUnderlying(impl);
	if (util.types.isProxy(own) && !isCompositionLayer(own)) return { value: own };
	// A built-in data object (a `Date`, a `Map`, an error, a boxed primitive) holds its data in internal slots only the
	// engine reads. While the permission system is on, the copy is made from reads of it, its members read through the
	// node or view the caller holds; off, the platform clones it as it is.
	const data = layerUnderlying(impl);
	if (holdsSlottedData(data)) {
		return wrapper.____slothlet.handlers?.permissionManager?.isEnabled?.() ? { slots: data, members: value } : { value: data };
	}
	return { list: false };
});

/**
 * The `Symbol.hasInstance` an unloaded lazy node answers: it has made no instances yet, so `instanceof`
 * against it is false until it loads.
 * @type {Function}
 * @private
 */
const UNLOADED_HAS_INSTANCE = () => false;

const wrapperDebugEnabled =
	isNode &&
	(NativeProcess.env.SLOTHLET_DEBUG_WRAPPER === "1" ||
		NativeProcess.env.SLOTHLET_DEBUG_WRAPPER === "true" ||
		NativeProcess.env.SLOTHLET_DEBUG_SCRIPT_VERBOSE === "1" ||
		NativeProcess.env.SLOTHLET_DEBUG_SCRIPT_VERBOSE === "true");

/**
 * Framework metadata that rides on a module implementation but is not an api member.
 *
 * Matched by EXACT name rather than an `__` prefix: a user module may legitimately export an
 * underscore-prefixed member, and dropping those would make the composed surface lie. Shared so
 * enumeration and the collision-merge paths filter exactly the same set. Defined in
 * `#helpers/reserved-keys` (which imports only helpers/intrinsics) and re-exported here.
 * @type {Set<string>}
 * @public
 */
export { IMPL_METADATA_KEYS } from "#helpers/reserved-keys";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * See {@link module:@cldmv/slothlet/helpers/reserved-keys.isFrameworkReservedKey}: the one check for
 * whether a property name is the framework's rather than a module's.
 * @public
 */
export { isFrameworkReservedKey };

/**
 * Symbols for the load states `slothlet.node(target).type` reports
 * @public
 */
export const TYPE_STATES = {
	UNMATERIALIZED: Symbol("unmaterialized"),
	IN_FLIGHT: Symbol("inFlight")
};

/**
 * Build a safe function name for debugging and inspection output.
 * @param {string} apiPath - API path to derive a name from.
 * @param {string} fallback - Fallback name when a safe name cannot be derived.
 * @returns {string} Safe function name.
 */
function getSafeFunctionName(apiPath, fallback) {
	const parts = filterList(splitText(String(apiPath || ""), "."), (part) => part && part !== "null");
	const baseName = parts.length > 0 ? parts[parts.length - 1] : "";
	let safeName = regExpReplace(/[^A-Za-z0-9_$]/g, String(baseName || ""), "_");
	if (!safeName || !(RegExpMethods.exec(/^[A-Za-z_$]/, safeName[0]) !== null)) {
		safeName = safeName ? `_${safeName}` : "";
	}
	return safeName || fallback;
}

/**
 * Create a named proxy target function for clearer debug output.
 *
 * @description
 * The target is a bound function: it can be called and constructed, and its only own properties are
 * `name` and `length`, both configurable. A plain function would also own a non-configurable
 * `prototype`, which the proxy invariants would make it report from the target, so a folder's own
 * `prototype` member could never be listed or described as one (#571).
 * @param {string} nameHint - Name hint derived from apiPath.
 * @param {string} fallback - Fallback function name if nameHint is unusable.
 * @returns {Function} Named proxy target function.
 */
function createNamedProxyTarget(nameHint, fallback) {
	const safeName = getSafeFunctionName(nameHint, fallback);
	return Objects.defineProperty(
		FunctionMethods.bind(function () {}),
		"name",
		{ __proto__: null, value: safeName, configurable: true }
	);
}

// A composition layer hands an api node back as it is instead of binding it as a method.
setApiNodeCheck((value) => isRegisteredProxy(value));

/**
 * The `then` an `await` of `value` would read: the first property named `then` along its prototype
 * chain, as a descriptor, so that a getter is never run to find it. A Proxy may report a prototype chain
 * that loops back (its own `getPrototypeOf` returning itself); the walk stops at the first object it has
 * already seen.
 * @param {object|Function} value - A value.
 * @returns {PropertyDescriptor|undefined} The `then` descriptor, or undefined when there is none.
 * @internal
 *
 * @example
 * findThen(Object.create({ then: 1 })); // { value: 1, writable: true, … }
 */
export function findThen(value) {
	const seen = new Set();
	for (
		let current = value;
		current !== null && current !== undefined && !SetMethods.has(seen, current);
		current = Reflect.getPrototypeOf(current)
	) {
		SetMethods.add(seen, current);
		const descriptor = Reflect.getOwnPropertyDescriptor(current, "then");
		if (descriptor) return descriptor;
	}
	return undefined;
}

/**
 * Whether a `then` property makes its value awaitable (#571): a function, or a getter, which may return
 * one and is never run to find out. A `then` holding data does not, nor does a setter-only accessor, which
 * an `await` reads as `undefined`: an `await` passes such a value through. The one rule every `then` check
 * in slothlet applies.
 * @param {PropertyDescriptor|undefined} descriptor - The `then` descriptor (see {@link findThen}).
 * @returns {boolean} True for a callable `then` or a `then` getter.
 * @internal
 *
 * @example
 * isAwaitableThen({ value: { required: ["b"] } }); // false
 */
export function isAwaitableThen(descriptor) {
	return descriptor !== undefined && (typeof descriptor.value === "function" || typeof descriptor.get === "function");
}

/**
 * Whether a value holds or inherits a `then` that makes it awaitable (#571), found by descriptor (see
 * {@link findThen}) so that a getter is never run to find out.
 * @param {object|Function} value - A module's value (not a Proxy: a Proxy's traps are its own answer).
 * @returns {boolean} True when the `then` an `await` would read is a function or a getter.
 * @public
 *
 * @example
 * hasThenMember({ get then() { throw new Error(); } }); // true, and the getter does not run
 */
export function hasThenMember(value) {
	return isAwaitableThen(findThen(value));
}

/**
 * The error refusing a value whose `then` would make it awaitable where slothlet awaits it (#571), naming
 * where it was found.
 * @param {Function} SlothletError - The instance's error class.
 * @param {string} location - The api path, or file and export, of the value.
 * @returns {Error} A MODULE_THENABLE_EXPORT validation error.
 * @internal
 *
 * @example
 * throw thenableExportError(this.____SlothletError, "session");
 */
export function thenableExportError(SlothletError, location) {
	return new SlothletError("MODULE_THENABLE_EXPORT", { location });
}

/**
 * Whether a module's value is a thenable, which an `await` or an async return would call: it holds or
 * inherits a `then` member (found by descriptor first, so a `then` getter is refused without running),
 * or reading `then` gives a function. The read only runs code when no descriptor names `then`
 * anywhere on the chain, which leaves a Proxy's `get` trap, the same read an `await` makes. No Proxy
 * brand check is needed, so the answer is the same in the browser, where there is none (#580 review).
 * @param {object|Function} value - A module's value.
 * @returns {boolean} True when `value` is thenable or names a `then` member.
 * @public
 *
 * @example
 * isThenableModuleValue(new Proxy({}, { get: (t, k) => (k === "then" ? () => {} : undefined) })); // true
 */
export function isThenableModuleValue(value) {
	return hasThenMember(value) || typeof value.then === "function";
}

/**
 * A slothlet refusal the language itself would raise as a `TypeError` (a definition an object cannot take): an
 * instance of `TypeError` carrying a {@link SlothletError}'s `code`, `details`, `hint` and translated message, shown and
 * serialized as one. Made from the SlothletError with {@link SlothletTypeError.from}, so its code is declared and
 * translated as any other. Internal to this file: it is not part of the errors module's exports.
 * @private
 *
 * @example
 * throw SlothletTypeError.from(new SlothletError("PERMISSION_MEMBER_FIXED_OBJECT", { apiPath: "box.late" }));
 */
class SlothletTypeError extends TypeError {
	/**
	 * The same refusal as a `TypeError`.
	 * @param {SlothletError} error - The refusal.
	 * @returns {SlothletTypeError} The error to throw.
	 */
	static from(error) {
		const hasCause = error.cause !== null && error.cause !== undefined;
		// The one refusal made into a TypeError today (PERMISSION_MEMBER_FIXED_OBJECT) has no cause; one that has is kept.
		const typed = new SlothletTypeError(error.message, hasCause ? /* v8 ignore next */ { __proto__: null, cause: error.cause } : undefined);
		typed.name = "SlothletTypeError";
		const keys = ["code", "details", "hint"];
		for (let index = 0; index < keys.length; index++) {
			Objects.defineProperty(typed, keys[index], { __proto__: null, value: error[keys[index]], enumerable: false, writable: false });
		}
		Errors.captureStackTrace(typed, SlothletTypeError.from);
		return typed;
	}
}

{
	const shared = ["toString", "toJSON", Symbols.for("nodejs.util.inspect.custom")];
	for (let index = 0; index < shared.length; index++) {
		Objects.defineProperty(SlothletTypeError.prototype, shared[index], {
			__proto__: null,
			value: SlothletError.prototype[shared[index]],
			enumerable: false,
			writable: true,
			configurable: true
		});
	}
}

/**
 * The reads a stand-in answers itself, loaded or not: what it reports of its own state, and its own description.
 * @type {Set<string|symbol>}
 * @private
 */
const STAND_IN_OWN_READS = setFrom(["then", util.inspect.custom]);

/**
 * The token `UnifiedWrapper` registers its chain with (see `WrapperBase.register`): it exists only in this file, is
 * never exported and never stored on an object, so only this file's code can ask for the wrapper's method table.
 * @type {symbol}
 * @private
 */
const WRAPPER_TOKEN = Symbol("slothlet.wrapperToken");

/**
 * The wrapper's method table, taken when the chain is registered. A `var` so the forwarders below, which files that
 * take this file's bindings early may hold, are callable once the chain exists.
 * @type {object|undefined}
 * @private
 */
var M;

/** Bindings of the layers this file's own code uses, taken from the method table when the chain is registered. */
let isPrototypeHandle,
	isModuleProxy,
	RUN_VIEWS,
	HOST_FRONTS,
	SELF_MEMBER_VIEWS,
	inherits,
	dataKind,
	STAND_INS,
	REFUSED_CHANGES,
	PENDING_CHANGES,
	PENDING_CALLS,
	standInPath,
	fillPrototype,
	moduleObjectFor,
	releaseModuleObjectNodes,
	releaseReplacedSubtree,
	subtreeChildUnder,
	releaseFunctionRecords,
	dropLeafFileRefsSubtree,
	pruneDeadFunctionNodes,
	MAKERS,
	STAND_IN_RECORDS,
	INBOUND_VIEWS,
	isCodeObject,
	attributeResult,
	handedArgumentsOf,
	nodeAtPath,
	implToAdopt,
	knownPrototype,
	CROSSINGS,
	RUN_INSTANCE_VIEWS,
	isCallerView,
	uncross,
	viewedNodeWrapper,
	holdsSlottedData,
	behindMemberView,
	functionOf,
	hasOwnMember,
	registerLeafFunction,
	capturedViewTargets,
	capturedViewSet,
	nodeHarborsCode,
	registeredWrapper,
	isRegisteredProxy,
	isSlothletValue,
	resultClone,
	FRAMEWORK_VIEW_TARGETS,
	prototypeChain,
	isPosition,
	elementAt,
	elementDescriptor,
	noteInstanceSource;

/**
 * Forwards to the Nodes layer's `nodeReport`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function nodeReport(slothlet, target) {
	return M.node.report(slothlet, target);
}

/**
 * Forwards to the Nodes layer's `metadataNodeOf`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function metadataNodeOf(value) {
	return M.nodes.metadataNodeOf(value);
}

/**
 * Forwards to the Values layer's `dataReadOptions`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function dataReadOptions(slothlet, readOn = null) {
	return M.values.dataReadOptions(slothlet, readOn);
}

/**
 * Forwards to the Values layer's `is.terminalData`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function isTerminalData(value) {
	return M.is.terminalData(value);
}

/**
 * Forwards to the Rules layer's `eventPayloadFor`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function eventPayloadFor(payload, listener, emitter, slothlet) {
	return M.rules.eventPayloadFor(payload, listener, emitter, slothlet);
}

/**
 * Forwards to the Rules layer's `frameworkViewCaller`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function frameworkViewCaller(slothlet) {
	return M.framework.viewCaller(slothlet);
}

/**
 * Forwards to the Rules layer's `frameworkWrite`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function frameworkWrite(node, write) {
	return M.framework.write(node, write);
}

/**
 * Forwards to the Rules layer's `asBookRead`: this file hands it out (see {@link internals}) before the chain may exist.
 * Marks a read as the framework's own bookkeeping read (see {@link readApiMember}), so an accessor it runs in a node
 * backed by a module's own Proxy is not refused as a call by the walk that carries no caller (#1548).
 * @template T
 * @param {function(): T} read - The read.
 * @returns {T} What it read.
 * @internal
 */
function asBookRead(read) {
	return M.rules.asBookRead(read);
}

/**
 * Forwards to the Nodes layer's `nodeBehind`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function nodeBehind(value) {
	return M.node.behind(value);
}

/**
 * Forwards to the Nodes layer's `standInApiPath`: this file hands it out (see {@link internals}) before the chain may exist.
 * @param {*} value - What a member holds.
 * @returns {string|null} The stand-in's real api path, or null.
 * @internal
 */
function standInApiPath(value) {
	return M.nodes.standInApiPath(value);
}

/**
 * Forwards to the Rules layer's `registerFrameworkMember`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function registerFrameworkMember(member, slothlet, name) {
	return M.rules.registerFrameworkMember(member, slothlet, name);
}

/**
 * Forwards to the Run layer's `asFrameworkOp`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function asFrameworkOp(slothlet, operation) {
	return M.run.asFrameworkOp(slothlet, operation);
}

/**
 * Forwards to the Run layer's `refreshFrontStood`: this file hands it out (see {@link internals}) before the chain may
 * exist.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 */
function refreshFrontStood(slothlet) {
	return M.run.refreshFrontStood(slothlet);
}

/**
 * Forwards to the Run layer's `takeRunWrite`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function takeRunWrite(node, prop) {
	return M.run.takeRunWrite(node, prop);
}

/**
 * Forwards to the Run layer's `pendingRunWriteRecord`: this file hands it out (see {@link internals}) before the chain
 * may exist.
 * @returns {boolean|undefined} What it returns.
 * @internal
 */
function pendingRunWriteRecord(node, prop) {
	return M.run.pendingRunWriteRecord(node, prop);
}

/**
 * Forwards to the Run layer's `pendingRunOpeningDescriptor`: this file hands it out (see {@link internals}) before
 * the chain may exist.
 * @returns {object|null|undefined} What it returns.
 * @internal
 */
function pendingRunOpeningDescriptor(node, prop, member) {
	return M.run.pendingRunOpeningDescriptor(node, prop, member);
}

/**
 * Forwards to the Run layer's `runningRecord`: this file hands it out (see {@link internals}) before the chain
 * may exist.
 * @param {object} slothlet - The instance.
 * @returns {object|null} The record of the run the code running now is in, or null outside any run.
 * @internal
 */
function runningRecord(slothlet) {
	return M.run.runningRecord(slothlet);
}

/**
 * Forwards to the Run layer's `runWriteRefused`: this file hands it out (see {@link internals}) before the chain
 * may exist.
 * @returns {boolean} Whether the write is refused.
 * @internal
 */
function runWriteRefused(apiObject, key, recordWritable, opening) {
	return M.run.runWriteRefused(apiObject, key, recordWritable, opening);
}

/**

 * Forwards to the Run layer's `runCreatedOwner`: this file hands it out (see {@link internals}) before the chain may
 * exist.
 * @returns {*} What it returns.
 * @internal
 */
function runCreatedOwner(slothlet, apiPath) {
	return M.run.runCreatedOwner(slothlet, apiPath);
}

/**
 * Forwards to the Run layer's `nodeVersion`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function nodeVersion(node, snap) {
	return M.run.nodeVersion(node, snap);
}

/**
 * Forwards to the Nodes layer's `originalAccessor`: this file hands it out (see {@link internals}) before the chain may exist.
 * @param {PropertyDescriptor} descriptor - An accessor descriptor.
 * @returns {{get: Function|undefined, set: Function|undefined}} The original halves.
 * @internal
 */
function originalAccessorOf(descriptor) {
	return M.nodes.originalAccessor(descriptor);
}

/**
 * Forwards to the Run layer's `sameSnapshotMember`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function sameSnapshotMember(live, held) {
	return M.run.sameSnapshotMember(live, held);
}

/**
 * Forwards to the Nodes layer's `reportsWritable`: this file hands it out (see {@link internals}) before the chain may
 * exist.
 * @returns {*} What it returns.
 * @internal
 */
function reportsWritable(wrapper, prop) {
	return M.nodes.reportsWritable(wrapper, prop);
}

/**
 * Forwards to the Run layer's `takeHandedBuiltins`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function takeHandedBuiltins(record, snap) {
	return M.run.takeHandedBuiltins(record, snap);
}

/**
 * Forwards to the Run layer's `carryRunChanges`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function carryRunChanges(slothlet, record, kind, asBuild, fromStart) {
	return M.run.carryRunChanges(slothlet, record, kind, asBuild, fromStart);
}

/**
 * Forwards to the Run layer's `asRunView`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function asRunView(access) {
	return M.run.asRunView(access);
}

/**
 * Forwards to the Run layer's `asInstance`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function asInstance(slothlet, access) {
	return M.run.asInstance(slothlet, access);
}

/**
 * Forwards to the Views layer's `builtinBehind`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function builtinBehind(value) {
	return M.views.builtinBehind(value);
}

/**
 * Forwards to the Materialize layer's `checkpointLoaded`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function checkpointLoaded(wrapper) {
	return M.materialize.checkpointLoaded(wrapper);
}

/**
 * Forwards to the Root layer's `noteRootFile`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function noteRootFile(slothlet, filePath, moduleID) {
	return M.root.noteRootFile(slothlet, filePath, moduleID);
}

/**
 * Forwards to the Root layer's `rootFileOf`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function rootFileOf(slothlet) {
	return M.root.fileOf(slothlet);
}

/**
 * Forwards to the Views layer's `sameValue`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function sameValue(a, b) {
	return M.views.sameValue(a, b);
}

/**
 * Forwards to the Views layer's `selfFrameworkView`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function selfFrameworkView(member, reader, slothlet) {
	return M.self.frameworkView(member, reader, slothlet);
}

/**
 * Forwards to the Views layer's `selfHookHandler`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function selfHookHandler(handler, slothlet, reader) {
	return M.self.hookHandler(handler, slothlet, reader);
}

/**
 * Forwards to the Views layer's `selfModuleCeilings`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function selfModuleCeilings(slothlet, writer) {
	return M.self.moduleCeilings(slothlet, writer);
}

/**
 * Forwards to the Views layer's `selfModuleReader`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function selfModuleReader(slothlet) {
	return M.self.moduleReader(slothlet);
}

/**
 * Forwards to the Views layer's `selfRootView`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function selfRootView(slothlet, reader) {
	return M.self.rootView(slothlet, reader);
}

/**
 * Forwards to the Views layer's `selfView`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function selfView(node, reader, from, access) {
	return M.self.view(node, reader, from, access);
}

/**
 * Forwards to the Views layer's `unwrapSelfView`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function unwrapSelfView(value) {
	return M.views.unwrapSelfView(value);
}

/**
 * Forwards to the Views layer's `unwrapStoredView`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function unwrapStoredView(value) {
	return M.views.unwrapStoredView(value);
}

/**
 * Forwards to the Root layer's `treeWrites`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function treeWrites(root, rootOnly) {
	return M.root.treeWrites(root, rootOnly);
}

/**
 * Forwards to the Root layer's `keepTreeWrites`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function keepTreeWrites(root, writes, slothlet) {
	return M.root.keepTreeWrites(root, writes, slothlet);
}

/**
 * Forwards to the Root layer's `noteRootRuntimeDelete`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function noteRootRuntimeDelete(api, prop) {
	return M.root.noteRootRuntimeDelete(api, prop);
}

/**
 * Forwards to the Traps layer's `noteRuntimeChange`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function noteRuntimeChange(wrapper, prop, built) {
	return M.traps.noteRuntimeChange(wrapper, prop, built);
}

/**
 * Forwards to the Root layer's `rootProxy`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function rootProxy(slothlet, records, instanceApi, closeSelf) {
	return M.root.proxy(slothlet, records, instanceApi, closeSelf);
}

/**
 * Forwards to the Bridge layer's `runtimeTraps`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function runtimeTraps(contextManager, runtime) {
	return M.bridge.runtimeTraps(contextManager, runtime);
}

/**
 * Forwards to the Run layer's `makeRunSelf`: this file hands it out (see {@link internals}) before the chain may exist.
 * @returns {*} What it returns.
 * @internal
 */
function makeRunSelf(slothlet, parentSelf, record) {
	return M.run.makeRunSelf(slothlet, parentSelf, record);
}

/**
 * The first index whose plain value is `value`, found from the array's own descriptors: neither an
 * `indexOf` the array holds nor an element's getter runs.
 * @param {Array} array - The array.
 * @param {unknown} value - The element.
 * @returns {string|null} The index, or `null` when no index holds it.
 * @private
 *
 * @example
 * indexOfElement(["a", "b"], "b"); // "1"
 */
function indexOfElement(array, value) {
	// The positions the array holds and those its prototypes supply, lowest first; each is read as the array
	// reads it, so a position an earlier object shadows answers with the shadowing value.
	const keys = new Set();
	for (const holder of generatorSteps(prototypeChain(array))) {
		for (let ofIndex = 0, ofList = Reflect.ownKeys(holder); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (isPosition(key)) SetMethods.add(keys, key);
		}
	}
	for (let ofIndex = 0, ofList = ArrayMethods.sort(setToArray(keys), (a, b) => Number(a) - Number(b)); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (elementAt(array, key) === value) return key;
	}
	return null;
}

/**
 * Make a child wrapper's api path follow its position (#603 review). For an array element, the path
 * names the index the element sits at now: its recorded index while the element is still there, the
 * first index holding it after an array method moved it, and the array's own path once it has left the
 * array. A wrapper below an element extends its parent's current path. Permission checks, hooks and
 * `slothlet.node` all read this path, so a rule for `arr.0` applies to whatever sits at `arr[0]`,
 * including through a reference taken before the element moved there.
 *
 * @param {object} internal - The child wrapper's internal state.
 * @param {UnifiedWrapper} parent - The wrapper it was created under.
 * @param {PropertyKey} key - The child's key under `parent`.
 * @param {boolean} byIndex - True when `parent` is an array and `key` an index.
 * @returns {void}
 * @private
 *
 * @example
 * followPosition(internal, arrayWrapper, "1", true);
 */
function followPosition(internal, parent, key, byIndex) {
	internal.followsPosition = true;
	let index = key;
	// An element the array holds no descriptor for at its index (a proxy's get trap supplied it) keeps the index it was
	// read at once nothing else holds it. Recorded now, from what the array holds, not rediscovered by proxy detection.
	const parentArray = parent.____slothletInternal.impl;
	// A module's own Proxy over an array answers each element through its traps: resolving a path runs none of its code, so
	// an element read from one keeps the index it was read at, as one it supplied from a trap does (#1469).
	const proxied = byIndex && Arrays.isArray(parentArray) && util.types.isProxy(layerUnderlying(parentArray));
	const isVirtual = byIndex && !proxied && Arrays.isArray(parentArray) && elementAt(parentArray, key) !== internal.sourceValue;
	Objects.defineProperty(internal, "apiPath", {
		__proto__: null,
		configurable: true,
		enumerable: true,
		get() {
			const base = parent.____slothletInternal.apiPath;
			if (!byIndex) return `${base}.${typeof key === "symbol" ? String(key) : key}`;
			if (proxied) return `${base}.${index}`;
			const array = parent.____slothletInternal.impl;
			// The array is read through its own descriptors, so resolving a path never runs the array's code:
			// not an `indexOf` it holds, nor an element's getter (#603 review). An element held through a getter
			// keeps the index it was read at.
			if (Arrays.isArray(array) && elementAt(array, index) !== internal.sourceValue) {
				const current = elementDescriptor(array, index);
				if (current && !("value" in current)) return `${base}.${index}`;
				const found = indexOfElement(array, internal.sourceValue);
				// Resolving a path runs none of the array's code: an element it supplied from a trap keeps its index.
				if (found === null) return isVirtual ? `${base}.${index}` : base;
				index = found;
			}
			return `${base}.${index}`;
		}
	});
}

/**
 * Unified wrapper class that handles all proxy concerns in one place:
 * - ____impl pattern for reload support
 * - Lazy/eager mode materialization
 * - Recursive waiting proxy for deep lazy loading
 * - Context binding through contextManager
 *
 * @class
 * @extends ComponentBase
 * @public
 */
class UnifiedWrapper extends TrapsLayer(
	MaterializeLayer(
		WaitingLayer(RuntimeBridgeLayer(RootLayer(MembraneLayer(ViewsLayer(RunLayer(RulesLayer(NodesLayer(ValuesLayer(WrapperBase)))))))))
	)
) {
	static {
		WrapperBase.define("uw", {
			reservedKeysOwn,
			runtime_unwrapClassInstance,
			runtime_classInstanceCreator,
			trustedRootOwn,
			fileNodes,
			handedLeafFunctions,
			registerLeafFile,
			releaseLeafFileRefs,
			dropLeafFileReferences,
			frameDefiner,
			calledByHost,
			hostCodeStart,
			hostStartedByNames,
			readNearStack,
			runtime_codeWritersOnStack,
			runtime_readAtLoadingTopLevel,
			leafOfCopy,
			outerCallerCeiling,
			markFrameworkInternal,
			versionDispatcherRecord,
			ACTING_FOR,
			WRAPPER_ANSWERED_PROPS,
			GET_TRAP_ALLOWED_INTERNALS,
			OBJECT_PROTO_SETTER,
			setFromNames,
			UNLOADED_HAS_INSTANCE,
			TYPE_STATES,
			createNamedProxyTarget,
			findThen,
			thenableExportError,
			SlothletTypeError,
			STAND_IN_OWN_READS,
			resolveWrapper
		});
		WrapperBase.define("is", {
			leafFileFunction: isLeafFileFunction,
			awaitableThen: isAwaitableThen,
			thenableModuleValue: isThenableModuleValue,
			classInstance: isClassInstance,
			lazyStandIn: isLazyStandIn
		});
		WrapperBase.define("wrapper", { debugEnabled: wrapperDebugEnabled });
		WrapperBase.define("has", { thenMember: hasThenMember });
		WrapperBase.linkLayer(this, (methods) => {
			noteInstanceSource = methods.rules.noteInstanceSource;
			M = methods;
			capturedViewSet = methods.captured.viewSet;
			dataKind = methods.values.dataKind;
			holdsSlottedData = methods.holds.slottedData;
			inherits = methods.values.inherits;
			isCodeObject = methods.is.codeObject;
			isPrototypeHandle = methods.is.prototypeHandle;
			MAKERS = methods.nodes.MAKERS;
			moduleObjectFor = methods.module.objectFor;
			releaseModuleObjectNodes = methods.module.releaseModuleObjectNodes;
			releaseReplacedSubtree = methods.module.releaseReplacedSubtree;
			subtreeChildUnder = methods.module.subtreeChildUnder;
			dropLeafFileRefsSubtree = methods.module.dropLeafFileRefsSubtree;
			releaseFunctionRecords = methods.module.releaseFunctionRecords;
			pruneDeadFunctionNodes = methods.module.pruneDeadFunctionNodes;
			nodeAtPath = methods.node.atPath;
			nodeHarborsCode = methods.node.harborsCode;
			viewedNodeWrapper = methods.nodes.viewedNodeWrapper;
			hasOwnMember = methods.has.ownMember;
			registerLeafFunction = methods.rules.registerLeafFunction;
			fillPrototype = methods.run.fillPrototype;
			capturedViewTargets = methods.captured.viewTargets;
			RUN_VIEWS = methods.views.RUN_VIEWS;
			HOST_FRONTS = methods.views.HOST_FRONTS;
			behindMemberView = methods.views.behindMemberView;
			functionOf = methods.function.of;
			SELF_MEMBER_VIEWS = methods.views.SELF_MEMBER_VIEWS;
			STAND_INS = methods.views.STAND_INS;
			CROSSINGS = methods.membrane.CROSSINGS;
			RUN_INSTANCE_VIEWS = methods.membrane.RUN_INSTANCE_VIEWS;
			isCallerView = methods.membrane.isCallerView;
			INBOUND_VIEWS = methods.membrane.INBOUND_VIEWS;
			attributeResult = methods.membrane.attributeResult;
			handedArgumentsOf = methods.membrane.handedArgumentsOf;
			knownPrototype = methods.membrane.knownPrototype;
			uncross = methods.membrane.uncross;
			STAND_IN_RECORDS = methods.membrane.STAND_IN_RECORDS;
			PENDING_CHANGES = methods.waiting.PENDING_CHANGES;
			PENDING_CALLS = methods.waiting.PENDING_CALLS;
			REFUSED_CHANGES = methods.waiting.REFUSED_CHANGES;
			standInPath = methods.stand.inPath;
			implToAdopt = methods.impl.toAdopt;
			registeredWrapper = methods.values.registeredWrapper;
			isRegisteredProxy = methods.is.registeredProxy;
			isSlothletValue = methods.is.slothletValue;
			resultClone = methods.given.clone;
			FRAMEWORK_VIEW_TARGETS = methods.rules.FRAMEWORK_VIEW_TARGETS;
			isModuleProxy = methods.is.moduleProxy;
			prototypeChain = methods.prototype.chain;
			isPosition = methods.is.position;
			elementAt = methods.nodes.elementAt;
			elementDescriptor = methods.nodes.elementDescriptor;
		});
		WrapperBase.register(this, WRAPPER_TOKEN);
	}

	/**
	 * @private
	 * @description
	 * Private field holding all internal wrapper state. Backed by a prototype getter so
	 * internal framework code can access `wrapper.____slothletInternal` while the proxy
	 * traps legally return `undefined` (not an own property → no proxy invariant enforcement).
	 */
	#internal = null;

	/**
	 * Whether `value` is a UnifiedWrapper instance itself, by the class's own brand: no Proxy passes it and none of a
	 * Proxy's traps run to tell (#632), where `instanceof` would walk a node's prototype chain.
	 * @param {*} value - The value.
	 * @returns {boolean} True for a wrapper instance.
	 * @private
	 * @internal
	 */
	static ____isWrapperInstance(value) {
		return value !== null && typeof value === "object" && #internal in value;
	}

	/**
	 * Internal state accessor used by framework-internal code only.
	 * Backed by the private `#internal` field - prototype property, not an own property,
	 * so proxy invariants never apply and getTrap can legally return undefined for it.
	 *
	 * Uses a private-field brand check (`#internal in this`) so the getter is safe to
	 * invoke with any receiver - including `UnifiedWrapper.prototype` itself during a
	 * prototype chain walk via `Object.getPrototypeOf` - without throwing a TypeError.
	 * Without the brand check, `Object.getPrototypeOf(proxy).____slothletInternal` would
	 * throw because the prototype object was never constructed and has no `#internal` field.
	 * @returns {Record<string, any>|undefined} Internal state container, or undefined for non-instances
	 */
	get ____slothletInternal() {
		if (!(#internal in this)) return undefined;
		return this.#internal;
	}

	/**
	 * @param {Object} slothlet - Slothlet instance (provides contextManager, instanceID, ownership)
	 * @param {Object} options - Configuration options
	 * @param {string} options.mode - "lazy" or "eager"
	 * @param {string} options.apiPath - API path for this wrapper (e.g., "math.advanced.calc")
	 * @param {Function|Object|null} [options.initialImpl=null] - Initial implementation (null for lazy mode)
	 * @param {Function} [options.materializeFunc=null] - Async function to materialize lazy modules
	 * @param {boolean} [options.isCallable=false] - Whether the wrapper should be callable
	 * @param {string} [options.filePath=null] - File path of the module source
	 * @param {string[]|null} [options.exportPath] - Access path within `filePath`'s module namespace
	 *   that produced `initialImpl` (#484). When omitted it is looked up from the ownership export index
	 *   by `initialImpl`'s identity; `null` records "no module origin".
	 * @param {string} [options.moduleID=null] - Module identifier
	 * @param {string} [options.sourceFolder=null] - Source folder for metadata
	 * @param {Iterable<string>|null} [options.memberNames=null] - Names of the entries in this wrapper's
	 *   folder (sanitized), when the build already listed them. A member by one of these names wins over
	 *   anything the wrapper or its proxy target would answer for it (`session/name/` →
	 *   `api.session.name`, `session/prototype/` → `api.session.prototype`), including before an
	 *   unloaded lazy wrapper has loaded (#571), and is what the folder lists before it loads (#1248).
	 * @param {Map<string, {names: Set<string>, sole: string|null, self: boolean, joined: boolean, folders: Map<string, object>}>|null} [options.entryFolders=null] -
	 *   The folder entries of this wrapper's folder, when the build already scanned them (#1248): each
	 *   subdirectory's member names, the file a subfolder composes as its own module (Rule 8, F05), whether
	 *   a file's exports join the subfolder's own (`joined`, #2379), the subfolder's directory, and its own
	 *   folder entries the same way. What a stand-in for a member of this folder lists while it
	 *   has not loaded, since the stood-for wrapper does not exist yet; a file's exports are known only
	 *   once its module loads, so files record nothing.
	 * @param {string|null} [options.soleEntry=null] - The file this wrapper's folder composes as its own
	 *   module (Rule 8, F05): its only file, with no subfolder beside it, neither named after the folder
	 *   nor generically named. Its exports are the folder's members, known only once it loads, so its
	 *   name is not one the folder lists before the load (#1248) — though it stays in `memberNames`,
	 *   which decides member reads, not listings (#571).
	 * @param {boolean} [options.selfFile=false] - Whether this wrapper's folder holds a file it composes as
	 *   itself beside its other entries: a self-named or `addapi` file. What the folder loads as is then
	 *   known only once it loads, so it lists the function form it stands in as before the load (#1293).
	 * @param {boolean} [options.joinedFile=false] - Whether a file's exports join this wrapper's folder's own beside
	 *   what the scan lists (#2379): a file named like the folder beside it in the folder's parent, or a generically
	 *   named file that is the folder's only entry. Unknown until the folder loads.
	 * @param {boolean} [options.__quiet=false] - Internal: the node stands for what a run held, so it emits no event and registers no owner.
	 * @param {WeakSet<object>|null} [options.__adoptVisited=null] - Internal: one-shot cycle-guard set
	 *   threaded through the eager child-adoption recursion so a self-referential value cannot recurse
	 *   forever (#330). Set only on nested wrappers built during a single adopt traversal; null for a
	 *   normal (root / reload) construction.
	 * @param {boolean} [options.deferChildAdopt=false] - Internal: defer eager child adoption to first
	 *   getTrap access (and propagate the deferral to descendants). Used for wrap-on-set of a
	 *   user-assigned object so an arbitrarily deep runtime-grafted chain is wrapped one level per
	 *   access instead of recursing synchronously through every level at assignment and overflowing
	 *   the stack (#329 / #247 unbounded depth).
	 * @param {{parent: object, key: PropertyKey, byIndex: boolean, sourceValue: *}|null} [options.__position=null] - Internal:
	 *   set by ___createChildWrapper for a child whose path follows an array position; applied before the constructor
	 *   adopts members, so the child's own members are built under the position-following path too.
	 * @param {{after: number}|null} [options.handed=null] - Internal: the node holds a value the api was handed; `after` is the
	 *   last placement number given when it was written. One object is shared by the node and every node made below it (#1464).
	 * @param {boolean} [options.holdsMounts=false] - Internal: slothlet made the node to hold a mount (#1464).
	 * @param {boolean} [options.belowData=false] - Internal: the node is a member of a value that is data (see `holdsData`) (#1464).
	 * @param {boolean} [options.__unindexed=false] - Internal: the node stands for what a getter answered, or lies below
	 *   one, so it is not indexed at its file nor recorded as its function's node.
	 *
	 * @description
	 * Creates a unified wrapper instance for a specific API path. Extends ComponentBase
	 * to access slothlet.contextManager, slothlet.instanceID, and slothlet.handlers.ownership.
	 *
	 * @example
	 * const wrapper = new UnifiedWrapper(this.____slothlet, {
	 * 	mode: "lazy",
	 * 	apiPath: "math",
	 * 	initialImpl: null,
	 * 	materializeFunc: async () => import("./math.mjs")
	 * });
	 */
	constructor(
		slothlet,
		{
			mode,
			apiPath,
			initialImpl = null,
			materializeFunc = null,
			isCallable,
			filePath = null,
			exportPath = undefined,
			moduleID = null,
			sourceFolder = null,
			memberNames = null,
			entryFolders = null,
			soleEntry = null,
			selfFile = false,
			joinedFile = false,
			// One-shot cycle-guard set threaded through the eager child-adoption recursion so a
			// self-referential value cannot recurse forever (#330). Set only on nested wrappers
			// built during a single adopt traversal; null for a normal (root / reload) construction.
			__adoptVisited = null,
			__quiet = false,
			// Defer eager child adoption to first getTrap access (and propagate the deferral to
			// descendants). Used for wrap-on-set of a user-assigned object so an arbitrarily deep
			// runtime-grafted chain is wrapped one level per access instead of recursing synchronously
			// through every level at assignment and overflowing the stack (#329 / #247 unbounded depth).
			deferChildAdopt = false,
			// Set by ___createChildWrapper for a child whose path follows an array position (#603 review):
			// `{ parent, key, byIndex, sourceValue }`, applied before the constructor adopts members, so the
			// child's own members are built under the position-following path too.
			__position = null,
			// Set by ___createChildWrapper for a node standing for what a getter answered, and every node below one: the node
			// is not indexed at its file nor recorded as its function's node (see answerNode in unified-wrapper/values).
			__unindexed = false,
			// `{ value }` for a node built from a file whose module value is `null` or `undefined` (#792): a read of
			// the node answers that value (see holdsNullish). initialImpl alone cannot say which it was.
			nullishDefault = null,
			// Whether the set building this wrapper creates the member it places (#1736): carried on the construction
			// event, so the ownership subscriber registers nothing beside the set path's own created record — one
			// write, one record. The event itself still fires, and still announces the member.
			recordsCreation = false,
			// `{ after }` for a node that holds a value the api was handed, shared by the written value's node and every node
			// made below it: `after` is the last placement number given when the value was written (#1464).
			handed = null,
			// A node slothlet made to hold a mount: a parent made on the way to one, or the node an inline add mounts (#1464).
			holdsMounts = false,
			// A member of a value that is data (see `holdsData`) (#1464).
			belowData = false
		}
	) {
		super(slothlet);

		// Centralized internal state container - all wrapper metadata lives here.
		// Non-enumerable so it never appears in Object.keys() or user-facing enumerations.
		// Using a null-prototype object avoids any inherited property collisions.
		const isCallableExplicit = typeof isCallable === "boolean";
		const isCallableValue = isCallableExplicit
			? isCallable
			: typeof initialImpl === "function" || (initialImpl && typeof initialImpl.default === "function");
		// isCallableLocked: When true, callable status cannot be upgraded by ___setImpl.
		// Locked when explicitly passed or when already callable. Unlocked in lazy mode
		// where the real impl hasn't arrived yet and may turn out to be callable.
		const isCallableLocked = isCallableValue || isCallableExplicit;

		const internal = Objects.create(null);
		internal.id = StringMethods.substr(NumberMethods.toString(Math.random(), 36), 2, 9); // Unique ID for debugging
		internal.mode = mode;
		internal.apiPath = apiPath;
		if (__unindexed) internal.unindexed = true;
		if (__position) {
			internal.sourceValue = __position.sourceValue;
			followPosition(internal, __position.parent, __position.key, __position.byIndex);
		}
		// `loader.materialize` is the one switch for background loading: every lazy wrapper built while it is on
		// (true, or a callback) loads itself in the background once it is constructed (see the end of this constructor).
		internal.materializeOnCreate = mode === "lazy" && !!slothlet.config?.loader?.materialize;
		internal.isCallable = isCallableValue;
		internal.isCallableLocked = isCallableLocked;
		internal.moduleID = moduleID;
		// The mount of its module this wrapper was built for (#625): see ApiManager#incarnationOf.
		internal.incarnation = slothlet.handlers?.apiManager?.incarnationOf?.(moduleID);
		// The module the children adopted by an in-flight ___setImpl belong to, when that call names one
		// explicitly (a reload rebuilding one module's contribution to a namespace another module created).
		// Null otherwise: children then belong to this wrapper's own module (#525).
		internal.adoptOwner = null;
		internal.filePath = filePath;
		internal.nullish = nullishDefault;
		// Where initialImpl sits in filePath's module namespace (#484) — resolved before the clone below,
		// against the value the module actually exported. Read by typegen through the ownership record.
		// A primitive has no identity to look up; a module leaf built straight from one export (a folder
		// namespace's per-export wrappers) is found by the export's name — its apiPath's last segment —
		// confirmed by value.
		const originIndex = slothlet.handlers?.ownership;
		const isPrimitiveImpl =
			initialImpl !== null && initialImpl !== undefined && typeof initialImpl !== "object" && typeof initialImpl !== "function";
		const ownKey = typeof apiPath === "string" ? StringMethods.slice(apiPath, StringMethods.lastIndexOf(apiPath, ".") + 1) : null;
		internal.exportPath =
			exportPath !== undefined
				? exportPath
				: (originIndex?.resolveExportPath(filePath, initialImpl) ??
					(isPrimitiveImpl && ownKey ? originIndex?.resolveExportPathByKey(filePath, ownKey, initialImpl) : null) ??
					null);
		internal.memberExportPaths = originIndex?.resolveMemberExportPaths(filePath, initialImpl) ?? null;
		internal.sourceFolder = sourceFolder;
		// The folder's entry names (#571), so a member wins over the wrapper's own answers; null when unknown.
		internal.memberNames = memberNames ? setFromNames(memberNames) : null;
		// The folder's scanned folder entries (#1248), so a member of this folder lists what eager lists
		// while the folder has not loaded; null when unknown.
		internal.entryFolders = entryFolders ?? null;
		// The file the folder composes as its own module (Rule 8, F05), whose name the folder does not
		// list before it loads (#1248); null when it composes none this way.
		internal.soleEntry = soleEntry ?? null;
		// Whether the folder holds a self-named or `addapi` file (#1293): what it loads as is known only once it loads.
		internal.selfFile = selfFile === true;
		// Whether a file's exports join the folder's own beside what the scan lists (#2379): a file named like the
		// folder beside it, or a generically named file that is the folder's only entry. Unknown until it loads.
		internal.joinedFile = joinedFile === true;
		// Cycle-guard set for this adopt traversal (see the constructor's __adoptVisited note, #330).
		internal.adoptVisited = __adoptVisited;
		// Propagated to getTrap-created descendants so a whole wrap-on-set subtree adopts lazily (#329).
		internal.deferChildAdopt = deferChildAdopt;
		internal.invalid = false;
		// Restart epoch (#504): the tree this wrapper belongs to. Once a restart() swaps in a newer tree,
		// the proxy traps forward to the node at this wrapper's path in the live tree instead.
		// An instance sets `_buildEpoch` as it is made, before any wrapper; the fallback is for one that has not.
		internal.epoch = slothlet._buildEpoch ?? /* v8 ignore next */ 0;
		// The lazy-load count of the tree this wrapper belongs to (see Slothlet#_lazyTally): a full reload starts a new
		// one without a new epoch.
		internal.lazyTally = slothlet._lazyTally;
		// The instance ID the node was built under: the tag its file's code carries in a stack frame. A full reload gives
		// the instance a new ID, and code of the copy it replaced still carries this one. A node a kept copy loads later
		// (a lazy node a run reaches after the instance reloaded or restarted) loads its file under the ID the copy was
		// loaded under (see Slothlet#loadID), so it is built under that ID too.
		// `loadID` always answers an ID on an instance (its own, or a kept copy's); the fallbacks are for one that does not.
		const loadID = slothlet.loadID;
		internal.builtUnder = loadID !== undefined && loadID !== null ? loadID : /* v8 ignore next */ (slothlet.instanceID ?? null);
		internal.state = {
			materialized: initialImpl !== null,
			inFlight: false,
			collisionMode: "merge"
		};
		internal.displayName = apiPath ? `${regExpReplace(/\./g, String(apiPath), "__")}__UnifiedWrapper` : "UnifiedWrapper";
		// These are set dynamically by api-assignment.mjs during collision handling:
		// internal.collisionMergedKeys - Set of keys merged from another wrapper
		// internal.childFilePathsPreMaterialize - Map of child key → file path
		// internal.needsImmediateChildAdoption - boolean flag for eager adoption

		// Store internal state in private field - not an own property, invisible to proxy invariants.
		this.#internal = internal;

		// Add wrapper self-reference as getter AFTER ____slothletInternal is set (avoid circular reference in traversal)
		const wrapper = this;
		Objects.defineProperty(internal, "wrapper", {
			__proto__: null,
			// internal.wrapper is an old back-reference path no longer accessed by any internal code.
			/* v8 ignore start */
			get() {
				return wrapper;
			},
			/* v8 ignore stop */
			enumerable: false,
			configurable: false
		});

		// For callable endpoints, store function in callableImpl (handled in proxy apply trap)
		// Children attach directly to wrapper as properties
		internal.callableImpl = null;

		internal.waitingProxyCache = new Map(); // Cache waiting proxies for the no-context (external) reader bucket
		internal.waitingProxyCacheByContext = new WeakMap(); // context object → inner Map of cache key → waiting proxy
		internal.pendingChanges = null; // Changes made through stand-ins while it has not loaded, made once it has (#653)
		internal.changeGeneration = 0; // Bumped when the node is reloaded or removed, so its old refusals are not its own (#653)
		// What a re-pointed node holds of the removals (see ApiManager#tookPath): the number of the first one that took its
		// path, as of the removal count it was looked up at, and the node standing in for it (see ApiManager#stoodFor).
		internal.takenFirst = undefined;
		internal.takenAsked = undefined;
		internal.takenOf = null;
		internal.standIn = null;
		// Set while a module's write at the top of the api gives this new node its value: the root's placement announces
		// that member, so the value set announces nothing in public (see ApiManager#setOwnedProperty, #1717).
		internal.announcedByPlacement = false;
		internal.proxy = null;
		// The module's own object this node was built from a copy of, which a write through the node reaches (#746).
		internal.moduleObject = null;
		// The members defined read-only through the node (#749); null until one is.
		internal.readOnlyKeys = null;
		// A non-callable proxy's handler and installed traps, for the callable upgrade (#533). Null once
		// the proxy is callable (or before it exists).
		internal.proxyHandler = null;
		internal.proxyTraps = null;
		// A lazy proxy's handler and installed traps while its value is unknown, for ___settleLazyProxy().
		internal.lazyProxyHandler = null;
		internal.lazyProxyTraps = null;
		// A settled lazy node's lazy proxy, kept by ___settleLazyProxy() for ___unsettleLazyProxy(); null otherwise.
		internal.settledFrom = null;
		// The handler and installed traps of whichever proxy the node holds now, for ___downgradeToObjectProxy() (#1449).
		internal.shellHandler = null;
		internal.shellTraps = null;
		// Set by a reload of a path that resets a callable node to unloaded: the value it loads next decides whether the node
		// stays callable (#1449).
		internal.downgradeOnLoad = false;

		// No clone WITHIN a wrap-on-set-grafted subtree (`deferChildAdopt`, #340): initialImpl
		// becomes the wrapper's live impl reference verbatim, so a `self.X = obj` assignment (and
		// everything grafted beneath it) stays a true two-way live delegation instead of a frozen
		// snapshot. OUTSIDE a deferred subtree — ordinary eager/lazy module and folder loading, and
		// api.add()'s own eager adoption walk — the clone is still required: it protects the
		// CALLER'S OWN OBJECT REFERENCE (and a concurrently-materializing sibling wrapper sharing a
		// cached module) from ___adoptImplChildren's destructive `delete impl[key]` step once a
		// child is adopted. Without it, mounting a caller-owned plain object via api.add() would
		// permanently strip its own keys the first time it's adopted. `___applyNewImpl` (used by
		// `add()`'s ___setImpl path and reload/materialize re-application) still unconditionally
		// clones via `_cloneImpl` — that call site is untouched by this change.
		//
		// ALSO skip the clone for an EventEmitter-derived value regardless of deferChildAdopt
		// (#340) — this is the constructor half of that: it covers a NESTED EventEmitter child
		// (e.g. a `net.Socket` inside `{ socket, ping }` mounted via api.add()), whose own nested
		// wrapper is built by ___createChildWrapper calling back into THIS constructor with the
		// child as initialImpl. It does NOT cover an EventEmitter mounted directly as api.add()'s
		// own top-level leaf — that value is applied via ___setImpl → ___applyNewImpl, which still
		// unconditionally clones (see its own comment above). Cloning a real EventEmitter's own
		// descriptors produces a structurally different top-level object; even though nested state
		// (e.g. `_events`) survives via the shallow copy, native methods that check the exact
		// object's identity or internal slots do not. An EventEmitter's own internal graph is never
		// a "namespace container" the way a plain mounted config object is, so it never needs the
		// delete-on-adopt protection the clone exists for in the first place.
		// A module's Proxy is held as its stand-in, so every touch of it runs its traps as the module (#597).
		const adoptedImpl = implToAdopt(this, initialImpl);
		const isRootLiveIdentity = deferChildAdopt || (EventEmitter && inherits(adoptedImpl, EventEmitter));
		const heldImpl = isRootLiveIdentity ? adoptedImpl : UnifiedWrapper._cloneImpl(adoptedImpl);
		// What the api was handed, and the impl it is held as: the node holds the value for as long as its impl is that one.
		// Putting another value on the node (module content put back) ends it, with nothing to clear (#1464).
		holdImpl(internal, heldImpl, handed);
		// The module's own object, when this node is built from a copy of one its file exports (#746).
		internal.moduleObject = isRootLiveIdentity ? null : moduleObjectFor(this, initialImpl, false);
		noteInstanceSource(this, initialImpl);
		fillPrototype(this);
		registerLeafFunction(this, internal.impl);

		internal.materializeFunc = materializeFunc;
		internal.holdsMounts = holdsMounts === true;
		internal.belowData = belowData === true;

		// Emit the INTERNAL impl:created contribution event (#398). This is the framework's own
		// construction/contribution stream — delivered via emitInternal() to metadata/routine/ownership
		// only, never to public consumers. It fires per contribution BEFORE collision resolution
		// decides placement, so the routine manager and ownership see every contribution (merge-losers
		// included). The public, post-placement impl:created (with the wrapped callable, no raw impl) is
		// emitted separately once ownership knows the winner — see slothlet.mjs's ownership subscriber.
		// A single emit now carries everything the internal systems need: `wrapper.____impl` (the leaf's
		// impl) plus `____wrapperRef` (the real UnifiedWrapper, for the routine manager's invalidation
		// capture — safe here because this event never leaves the internal tier). The former second,
		// raw-`impl` emit is gone: it existed only to hand out the unwrapped callable, which is exactly
		// the leak #398 removes.
		if (filePath && slothlet.handlers?.lifecycle && !__quiet && !(slothlet.____quietBuild > 0)) {
			slothlet.handlers.lifecycle.emitInternal("impl:created", {
				apiPath,
				// wrapper is a frozen minimal object to avoid leaking the raw UnifiedWrapper
				// (and therefore .slothlet) into any payload a subscriber might retain.
				wrapper: Objects.freeze({ ____impl: this.____slothletInternal.impl }),
				// The real wrapper instance, INTERNAL-only, for RoutineManager#onImplCreated's
				// invalidation-capture (resolveWrapper(____wrapperRef)). Never present on a public event.
				____wrapperRef: this,
				source: "initial",
				moduleID,
				filePath,
				// Whether the set building this wrapper creates the member it places: the set path records that one
				// creation itself, so the ownership subscriber registers nothing beside it — one write, one record
				// (#1736). The event still fires and still announces the member.
				recordsCreation,
				exportPath: internal.exportPath,
				memberExportPaths: internal.memberExportPaths,
				// sourceFolder is always provided by the caller; the config.base fallback is never reached.
				/* v8 ignore next */
				sourceFolder: sourceFolder || slothlet.config?.base
			});
		}

		// A wrap-on-set value takes no eager adoption, so the callable-`then` refusal in
		// ___adoptImplChildren is applied here, as the value becomes a node: at the assignment for the
		// value itself, and on first read for a value nested inside it.
		if (
			deferChildAdopt &&
			initialImpl !== null &&
			(typeof initialImpl === "object" || typeof initialImpl === "function") &&
			resolveWrapper(initialImpl) === null &&
			hasThenMember(initialImpl)
		) {
			throw thenableExportError(this.____SlothletError, apiPath);
		}

		if (initialImpl !== null && !deferChildAdopt) {
			// A Proxy's keys are its traps' to answer (#1546): listing them here runs the module's own
			// trap while the load composes, and the load fails with the trap's error. Adoption leaves a
			// Proxy's members to its traps too (see ___adoptImplChildren), so there is nothing of it to
			// enumerate for the log line. The skip is the framework's module-code check, the predicate
			// the wrapper's own code tells a module's Proxy by (see nodeHarborsCode): a raw
			// `util.types.isProxy` answers false in a browser, and it would also enumerate a slothlet
			// node fronting a module's Proxy, whose listing runs the module's trap through the node.
			const logConstructorKeys =
				(wrapperDebugEnabled || this.____config?.debug?.wrapper) &&
				apiPath &&
				(apiPath === "config" || StringMethods.startsWith(apiPath, "config.")) &&
				!frontsModuleCode(initialImpl);
			if (logConstructorKeys) {
				const implKeys = Objects.keys(initialImpl || {});
				this.____slothlet.debug("wrapper", {
					key: "DEBUG_MODE_WRAPPER_CONSTRUCTOR_IMPL_KEYS",
					apiPath,
					keyCount: implKeys.length,
					keySample: copyList(implKeys, 0, 5)
				});
			}
			this.___adoptImplChildren();
			if (
				(wrapperDebugEnabled || this.____config?.debug?.wrapper) &&
				apiPath &&
				(apiPath === "config" || StringMethods.startsWith(apiPath, "config."))
			) {
				const childKeys = filterList(Objects.keys(this), (k) => !isFrameworkReservedKey(k));
				this.____slothlet.debug("wrapper", {
					key: "DEBUG_MODE_WRAPPER_CONSTRUCTOR_AFTER_ADOPT",
					apiPath,
					childCount: childKeys.length,
					childKeySample: copyList(childKeys, 0, 5)
				});
			}
		}

		// Register lazy wrapper for materialization tracking
		if (mode === "lazy") {
			this.___trackLazyLoad("register");

			// loader.materialize: load in the background (fire-and-forget). This is the only place background loading
			// starts. It is deferred a macrotask, through the host clock when one is given (`clock.set`), so the wrapper
			// and its proxy are fully built before the load begins.
			if (this.____slothletInternal.materializeOnCreate) {
				scheduleMacrotask(
					() => {
						// ownThen, not the patch: the reaction only logs a background materialization failure — no user
						// code, no self/context/caller read.
						ownThen(this.___materialize(), undefined, (err) => {
							// Silently catch errors - background materialization is best-effort
							// With debug.materialize off a background materialization failure is dropped here.
							if (slothlet.config?.debug?.materialize) {
								slothlet.debug("materialize", {
									key: "DEBUG_MODE_BACKGROUND_MATERIALIZE_ERROR",
									apiPath: this.____slothletInternal?.apiPath,
									error: err.message
								});
							}
						});
					},
					undefined,
					this.____clock
				);
			}
		}
	}

	/**
	 * Custom inspect output for Node.js `util.inspect`.
	 *
	 * Defined as an ordinary named method and wired to the `util.inspect.custom`
	 * symbol via a prototype assignment after the class. A computed
	 * `[util.inspect.custom]` member in the class body makes tsc emit a spurious
	 * numeric index signature (`[x: number]`) into the generated `.d.mts`; an
	 * ordinary named method emits cleanly instead.
	 * @returns {*} The actual implementation for inspection.
	 * @internal
	 */
	____inspectCustom(____depth, ____options, ____inspect) {
		// When proxyTarget === wrapper (non-callable), the prototype chain check in ___createProxy()
		// finds this method and skips installing the closure own-property. Node then calls this
		// prototype method with `this` = proxy, where ____slothletInternal is blocked by getTrap.
		// Resolve the real wrapper instance via the proxy registry to handle that case.
		const w = registeredWrapper(this) ?? this;
		// Show children from wrapper (filter internal properties starting with _ or __)
		const childKeys = filterList(Objects.keys(w), (k) => !isFrameworkReservedKey(k));
		if (childKeys.length > 0 && !w.____slothletInternal?.isCallable) {
			const inspectObj = {};
			for (let ofIndex = 0, ofList = childKeys; ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				// Return the proxy/wrapper directly - Node will recursively inspect it
				inspectObj[key] = w[key];
			}
			return inspectObj;
		}

		// For callables or leaf nodes - return actual ____impl value if materialized
		// For unmaterialized lazy wrappers, return the proxy to show it's a function
		if (
			w.____slothletInternal?.mode === "lazy" &&
			w.____slothletInternal?.state &&
			!w.____slothletInternal?.state.materialized &&
			w.____slothletInternal?.proxy
		) {
			return w.____slothletInternal.proxy;
		}
		return w.____slothletInternal?.impl;
	}

	/**
	 * Get current implementation
	 * @returns {Function|Object|null} Current ____impl value
	 * @public
	 */
	get ____impl() {
		return this.____slothletInternal.impl;
	}
}

setResultAttributor(attributeResult);

// The arguments a call was handed as its caller handed them, for what it gets back of them as its own (#1026).
setHandedArguments((args) => handedArgumentsOf(args));

setModuleNodeResolver(nodeAtPath);

// An api node or a per-reader view handed to a leaf carries no code of its caller's (#597).
setApiValueCheck(
	(value) => isRegisteredProxy(value) || WeakSetMethods.has(capturedViewSet, value),
	nodeHarborsCode,
	// A stand-in stored under a key is held behind a composition layer, which hands a read of its name on to it (#2370).
	(value) => isLazyStandIn(layerUnderlying(value))
);

// Wire Node's `util.inspect.custom` hook to the (internal) `____inspectCustom`
// method. Keeping the symbol off the class body prevents tsc from emitting a
// spurious numeric index signature in the `.d.mts`. `Object.defineProperty`
// (not a plain assignment) is used so the property is non-enumerable, writable
// and configurable — the exact descriptor a computed `[util.inspect.custom]()`
// method declared in the class body would have produced. A plain assignment
// would instead create an enumerable property, diverging from class-method
// semantics.
Objects.defineProperty(UnifiedWrapper.prototype, util.inspect.custom, {
	__proto__: null,
	value: UnifiedWrapper.prototype.____inspectCustom,
	writable: true,
	enumerable: false,
	configurable: true
});

/**
 * Whether a value is an instance of a class: an object whose prototype is neither `Object.prototype`
 * nor `null` (plain objects) nor `Array.prototype`.
 * @param {unknown} value - Value to test.
 * @returns {boolean} True for a class instance.
 * @public
 *
 * @example
 * isClassInstance(new Map()); // true
 * isClassInstance({ a: 1 }); // false
 */
export function isClassInstance(value) {
	if (!value || typeof value !== "object" || Arrays.isArray(value)) return false;
	const proto = Objects.getPrototypeOf(value);
	return proto !== null && proto !== Objects.prototype;
}

/**
 * Resolves a value to its backing UnifiedWrapper instance.
 * Accepts a proxy registered via ___createProxy() or a raw UnifiedWrapper instance.
 * Returns null for any other value.
 *
 * @param {unknown} value - Value to resolve
 * @returns {UnifiedWrapper|null} The backing wrapper, or null
 *
 * @example
 * const wrapper = resolveWrapper(someProxy);
 * if (wrapper) wrapper.____slothletInternal.impl = newImpl;
 */
function resolveWrapper(value) {
	if (!value) return null;
	// Check registry first - handles all proxies created by ___createProxy().
	// A Proxy wrapping a UnifiedWrapper target passes instanceof UnifiedWrapper (via prototype
	// chain delegation), but the getTrap blocks ____slothletInternal, so registry must come first.
	const registered = registeredWrapper(value);
	if (registered) return registered;
	// Raw UnifiedWrapper instances (not proxies): the class's own brand, so a Proxy's traps never run to tell (#632),
	// and the prototype getter works, so ____slothletInternal is non-null. Proxies of wrappers return undefined for it
	// (blocked in getTrap) and are handled via the registry above.
	if (UnifiedWrapper.____isWrapperInstance(value) && value.____slothletInternal != null) return value;
	return null;
}

// A node stored on another node is told from a value of its own here, for the closing rules (#1464).
bindNodeResolver((value) => resolveWrapper(unwrapSelfView(value)));

/**
 * Whether `value` is, or is a node fronting, a Proxy whose traps are a module's code: a module's
 * own Proxy, or the stand-in slothlet hands one out as (#597, #632), directly or behind a
 * composition layer. A wrapped class instance is decided by the instance behind it: its traps are
 * the context-preserving ones of slothlet's own, so it fronts module code only when that instance
 * is itself a module's Proxy. Decided from what the value fronts, never by listing it, so nothing
 * of the value runs.
 * @param {*} value - The value.
 * @returns {boolean} True when listing `value` would run a module's traps.
 * @private
 *
 * @example
 * frontsModuleCode(api.plugins); // true when `plugins` fronts a module's own Proxy
 */
function frontsModuleCode(value) {
	// The node arm is defensive: the two callers hand an impl, never a node, so resolveWrapper finds
	// no wrapper here — the arm exists for a shape this path is not handed (see answersWithModuleCode,
	// whose caller does hand it a member that may be a node).
	let fronted = resolveWrapper(value)?.____slothletInternal?.impl ?? value;
	if (!util.types.isProxy(fronted)) return false;
	// A wrapped class instance fronts the instance behind it, and a listing of it runs what a listing
	// of the instance behind runs: that is a module's code only when the instance behind is itself a
	// module's Proxy (a class whose constructor returns one, #597) — a plain instance with no Proxy
	// behind it runs none of a module's code. Behind a composition layer too, as the stand-in check
	// reads it. The unwrap is a WeakMap lookup that leaves any other value as it is.
	if (isCompositionLayer(fronted)) fronted = layerUnderlying(fronted);
	fronted = runtime_unwrapClassInstance(fronted);
	if (isModuleProxy(fronted)) return true;
	// A stand-in fronts module code only when what it was made of does: a stand-in of a plain
	// instance (permissions on hand one out for a module's class instance) runs none of it.
	const made = WeakMapMethods.get(STAND_IN_RECORDS, fronted)?.original;
	return made !== undefined && made !== fronted && frontsModuleCode(made);
}

/**
 * Whether `key` is one of the names a wrapper answers itself when it has no member of that name
 * (`name`, `length`, `prototype`, …; see {@link WRAPPER_ANSWERED_PROPS}).
 * @param {string} key - Member name.
 * @returns {boolean} True for a wrapper-answered name.
 * @internal
 *
 * @example
 * isWrapperAnsweredName("name"); // true
 */
export function isWrapperAnsweredName(key) {
	return SetMethods.has(WRAPPER_ANSWERED_PROPS, key);
}

/**
 * Read `key` off `container` as an api member: what `container[key]` holds, or `undefined` when there
 * is no member of that name.
 *
 * The two differ only for the names a wrapper answers itself (`name`, `length`, …; see
 * {@link WRAPPER_ANSWERED_PROPS}). `api.session.name` reads `"session"` when `session` has no `name`
 * member. That is the right answer for a caller asking what the node's name is, and the wrong one for
 * a caller deciding whether `session.name` is already taken: treating the string as an existing value
 * made `api.add("session.name", …)` refuse to mount, and a deeper mount path reject `session.name` as
 * not traversable (#571). Composition code that asks "is there a member here?" reads through this.
 *
 * An unloaded lazy wrapper's exports are unknown until it loads, so its own read is returned as-is. A
 * plain object's member is an own property: one it only inherits is not a member.
 * @param {object|Function} container - Api node (a wrapper proxy) or plain object to read from.
 * @param {string} key - Member name.
 * @returns {unknown} The member, or `undefined` when the wrapper would only answer `key` itself.
 * @internal
 *
 * @example
 * readApiMember(api.profile, "name"); // undefined — `profile` has no `name` member
 * api.profile.name; // "profile"
 */
export function readApiMember(container, key) {
	const wrapper = resolveWrapper(container);
	if (wrapper && SetMethods.has(WRAPPER_ANSWERED_PROPS, key) && !hasOwnMember(wrapper, key)) {
		const { mode, state } = wrapper.____slothletInternal;
		if (mode !== "lazy" || state.materialized) return undefined;
	}
	// A plain object (the api root while it is built) holds its members as own properties; what it
	// inherits (`toString`, `hasOwnProperty`, …) is `Object.prototype`'s, and treating it as an existing
	// node would write the mount into the global builtin.
	if (!wrapper) return Objects.hasOwn(container, key) ? container[key] : undefined;
	// The framework reads its own tree, often while a module's call is executing (that module's own
	// `api.add`), and works on the node itself: a read under a module's identity hands back that module's
	// captured view, which is not the node, so the mount would merge the node into itself and write to it
	// as that module (#625). A bookkeeping read of a node backed by a module's own Proxy runs the module's
	// traps — module code; the walk that made the read is not a call by an unknown caller, so the run is
	// not gated as one (#1548). Code the traps themselves run resolves its own caller and stays gated.
	const member = asBookRead(() => container[key]);
	return (
		(member !== null && (typeof member === "object" || typeof member === "function") && WeakMapMethods.get(capturedViewTargets, member)) ||
		member
	);
}

/**
 * Whether an api node still holds any member, as the node itself holds them: the members on its wrapper and its
 * impl's own enumerable keys, whoever is running. Composition code deciding whether a namespace is empty asks this
 * instead of listing the node through a read: a listing made while a module's call is executing goes through that
 * module's view, which withholds the members the module may not read and resolves who is reading once for every
 * member it describes (#625). A plain object's own enumerable keys are its members.
 * @param {object|Function} node - Api node (a wrapper proxy) or plain object.
 * @returns {boolean} True when the node holds at least one member.
 * @internal
 *
 * @example
 * holdsApiMembers(api.plugins); // false once its last member is removed
 */
export function holdsApiMembers(node) {
	const wrapper = resolveWrapper(node);
	if (!wrapper) return Objects.keys(node).length > 0;
	const keys = Objects.keys(wrapper);
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) if (!isFrameworkReservedKey(keys[ofIndex])) return true;
	const impl = wrapper.____slothletInternal.impl;
	if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return false;
	// A module's own Proxy runs its traps on every listing of it (#597), and so does the stand-in
	// slothlet hands one out as, directly or behind a composition layer (#632): deciding whether
	// such an impl holds a member by listing it ran the module's ownKeys trap, and a remove that
	// had already taken the member off the api rejected with the trap's error (#1546). A node
	// fronting one is left to its traps, as in plain JavaScript: it holds whatever the module's
	// code answers, so the caller keeps it.
	if (frontsModuleCode(impl)) return true;
	return M.rules.onImpl(wrapper, (held) =>
		ArrayMethods.some(Objects.keys(held), (key) => !SetMethods.has(reservedKeysOwn.IMPL_METADATA_KEYS, key))
	);
}

/**
 * {@link readApiMember}, loading an unloaded lazy wrapper first when `key` is a name the wrapper
 * answers itself — the one case where an unloaded node cannot tell its own answer from a member of
 * that name (#571). Any other key is read without loading.
 *
 * The member comes back in an envelope: a lazy member is itself thenable (awaiting it loads it), so
 * resolving the promise with the member would load every node the read reaches.
 * @param {object|Function} container - Api node (a wrapper proxy) or plain object to read from.
 * @param {string} key - Member name.
 * @returns {Promise<{value: unknown}>} The member as `value`, or `undefined` when there is none.
 * @internal
 *
 * @example
 * const { value } = await loadApiMember(api.profile, "name"); // loads a lazy `profile`, then reads its `name` member
 */
export async function loadApiMember(container, key) {
	if (SetMethods.has(WRAPPER_ANSWERED_PROPS, key) && resolveWrapper(container)) {
		// A waiting proxy stands for a member of a node that has not loaded, and maps back to that
		// ancestor's wrapper; awaiting it loads the chain and yields the member itself, the node `key`
		// must be read on. A loaded node is not thenable and is unchanged.
		container = await container;
		// The chain named no member: there is nothing to read `key` on.
		if (container === null || (typeof container !== "object" && typeof container !== "function")) return { value: undefined };
		const wrapper = resolveWrapper(container);
		const { mode, state } = wrapper?.____slothletInternal ?? {};
		if (mode === "lazy" && !state.materialized) await wrapper.___materialize();
	}
	return { value: readApiMember(container, key) };
}

/**
 * Whether `value` can be called: a plain function can; an api node can only when it is a callable
 * leaf, not a namespace. An unloaded lazy node is loaded first, since its callability is unknown until
 * then. `typeof` alone cannot tell — a lazy namespace is a function-typed proxy — so a root `shutdown/`
 * or `destroy/` folder was taken for a user lifecycle hook in lazy mode and calling it threw, where
 * eager (an object namespace) ignored it (#583).
 * @param {unknown} value - Candidate.
 * @returns {Promise<boolean>} True when `value` is callable.
 * @internal
 *
 * @example
 * if (await isCallableValue(slothlet.userHooks.shutdown)) await slothlet.userHooks.shutdown();
 */
export async function isCallableValue(value) {
	if (typeof value !== "function") return false;
	const wrapper = resolveWrapper(value);
	if (!wrapper) return true;
	const internal = wrapper.____slothletInternal;
	if (internal.mode === "lazy" && !internal.state.materialized) {
		try {
			await wrapper.___materialize();
		} catch (error) {
			// What an ended instance will not load is nothing to call: a second shutdown() stays quiet (#2351).
			if (wrapper.____slothlet._isLoadRefusal(error)) return false;
			throw error;
		}
	}
	return internal.isCallable === true;
}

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

/**
 * Make the changes queued through stand-ins of an instance by loading the nodes that hold them (#653), as a module
 * reload is about to rebuild those nodes: in eager mode the changes were already made, and the reload keeps them as it
 * keeps any change made on a node. A node that fails to load drops its changes, as its load does.
 * @param {object} slothlet - The instance.
 * @param {string|null} [scope=null] - The api path reloaded; only changes made at or below it are made. Null, or `"."`,
 *   for the whole instance.
 * @param {Set<string>|null} [moduleIDs=null] - The modules the reload rebuilds; when given, the changes of the nodes of
 *   theirs that hold what an earlier reload kept are made, and `scope` is not read. A reload by a path rebuilds every
 *   module that contributes to it, so a write waiting on an unloaded lazy node of any of them is made before the reload
 *   reads the tree: on a node that holds a kept state, the write that is waiting wins over what the earlier reload kept
 *   (#1132). A node that holds nothing kept makes its waiting changes once it loads, after what the reload keeps, so
 *   they need no settling here.
 * @returns {Promise<void>}
 * @internal
 * @example
 * await settleStandInChanges(slothlet);
 */
async function settleStandInChanges(slothlet, scope = null, moduleIDs = null) {
	const whole = !scope || scope === ".";
	const within = (path) => path === scope || StringMethods.startsWith(path, `${scope}.`);
	// A holder qualifies when one of its changes is made at or below the reloaded path; or, for the modules the reload
	// rebuilds, when the node is one of theirs and holds what an earlier reload kept, which a write that is waiting must
	// win over; or when it is one of theirs, already loading, and holds a change at or below the reloaded path: the load
	// its write queued makes the waiting changes once it has, and the reload replaces the node while it does, which
	// leaves them unmade, so they are made here, before the reload. A load whose changes the reload does not name is
	// left alone: it can be waiting on anything, and the reload waits for no one.
	const qualifies = (holder) => {
		const internal = holder.____slothletInternal;
		if (moduleIDs !== null) {
			if (internal?.moduleID == null || !SetMethods.has(moduleIDs, internal.moduleID)) return false;
			if (internal.keptWrites != null) return true;
			return (
				internal.state?.inFlight === true &&
				ArrayMethods.some(internal.pendingChanges ?? [], (change) => within(standInPath(holder, change.chain)))
			);
		}
		return whole || ArrayMethods.some(internal?.pendingChanges ?? [], (change) => within(standInPath(holder, change.chain)));
	};
	const tried = new Set();
	// Calls made through stand-ins of unloaded nodes apply once their nodes load, which can be while the reload is
	// reading the tree: their writes would land after the capture the reload keeps, and what they changed would be lost
	// (#1132). Each is applied here first, in the order the calls were made, and the changes their applications queue are
	// made as well; a call that queues another is waited for by the next pass.
	for (;;) {
		const pending = WeakMapMethods.get(PENDING_CHANGES, slothlet);
		const calls = WeakMapMethods.get(PENDING_CALLS, slothlet);
		const waitingCalls = calls != null && calls.pending > 0;
		if (!waitingCalls && !pending) return;
		if (waitingCalls) {
			// ownThen, not the patch: the reaction only waits the call's tail out — no user code, no
			// self/context/caller read.
			await ownThen(calls.tail.done, undefined, () => {});
			continue;
		}
		// Each pass loads the nodes holding changes; a change a pass makes on a node further down that has not loaded is
		// queued there and made by the next. Each holder is loaded once. When no holder left qualifies, the reload names
		// none of what is left: it is made when its node loads, as before, and the settle is done unless calls an
		// application made since are still applying.
		for (;;) {
			const holders = filterList(setToArray(pending), (holder) => !SetMethods.has(tried, holder) && qualifies(holder));
			if (holders.length === 0) break;
			for (let ofIndex = 0, ofList = holders; ofIndex < ofList.length; ofIndex++) {
				const holder = ofList[ofIndex];
				SetMethods.add(tried, holder);
			}
			await promiseAll(mapList(holders, (holder) => ownThen(holder.___materialize(), undefined, () => {})));
		}
		const calls2 = WeakMapMethods.get(PENDING_CALLS, slothlet);
		if (calls2 == null || calls2.pending === 0) return;
	}
}

/**
 * Settle the calls still queued through stand-ins of an instance, without the changes they held back: the instance is
 * going away, and the nodes their applications wait for with it. Without this, a queued call's promise hangs past the
 * teardown (#1132); with it, its caller is released by the shutdown's settling of the calls still waiting and the
 * instance's queue is empty
 * for whatever comes after (a restart loads anew). The tail chain holds the outermost entries, oldest last; a nested
 * entry's application runs within an outer one's and is covered by dropping the record.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 */
function settleQueuedStandInCalls(slothlet) {
	const calls = WeakMapMethods.get(PENDING_CALLS, slothlet);
	if (calls == null) return;
	for (let entry = calls.tail; entry != null; entry = entry.prev) entry.settle(true);
	WeakMapMethods.delete(PENDING_CALLS, slothlet);
}

/**
 * Release the module-object records a replaced wrapper filled (see the node layer's `releaseModuleObjectNodes`):
 * taken from the method table at call time, so a consumer that takes this binding before the chain registers still
 * calls the real one (#1041).
 * @param {object} wrapper - The wrapper the reload replaced.
 * @param {boolean} [keepSeen] - Keep the seen-members record; a full reload passes it for the runs still reading the
 *   replaced tree.
 * @returns {void}
 * @internal
 */
function releaseReplacedModuleObjectNodes(wrapper, keepSeen = false) {
	return releaseModuleObjectNodes(wrapper, keepSeen);
}

/**
 * Release the module-object records of every wrapper of a subtree a reload let go of (see the node layer's
 * `releaseReplacedSubtree`), but the wrappers `kept` still holds; taken from the method table at call time (#1041).
 * @param {object} root - The replaced subtree's top, raw wrapper or proxy.
 * @param {Set<object>|null} [kept] - The wrappers the tree the reload built still holds, or null when none does.
 * @returns {void}
 * @internal
 */
function releaseReplacedSubtreeRecords(root, kept = null) {
	return releaseReplacedSubtree(root, kept);
}

/**
 * Take the file-index references of every wrapper of a subtree a reload built but did not place out of the index (see
 * the node layer's `dropLeafFileRefsSubtree`, #1236); taken from the method table at call time.
 * @param {object} root - The discarded subtree's top, raw wrapper or proxy.
 * @param {Set<object>|null} [kept] - The wrappers the tree the reload built still holds, or null when none does.
 * @returns {void}
 * @internal
 */
function dropLeafFileRefsSubtreeOf(root, kept = null) {
	return dropLeafFileRefsSubtree(root, kept);
}

/**
 * Let go of the function-keyed records a released wrapper filled (see the node layer's `releaseFunctionRecords`);
 * taken from the method table at call time (#1041).
 * @param {object} wrapper - The wrapper the reload released.
 * @returns {void}
 * @internal
 */
function releaseFunctionRecordsOf(wrapper) {
	return releaseFunctionRecords(wrapper);
}

/**
 * Drop every dead entry the instance's function-keyed node tables hold (see the node layer's
 * `pruneDeadFunctionNodes`); taken from the method table at call time (#1041).
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 */
function pruneDeadFunctionNodesOf(slothlet) {
	return pruneDeadFunctionNodes(slothlet);
}

/**
 * Drop every dead reference the instance's file index holds (see the frame-placement layer's `pruneDeadLeafRefs`);
 * taken from the method table at call time (#1041).
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 */
function pruneDeadLeafReferences(slothlet) {
	return pruneDeadLeafRefs(slothlet);
}

/**
 * The changes waiting on the node at an api path, from the stand-ins the reads handed out (#2379): a write through a
 * stand-in of a node that has not loaded queues there, and the read question reads the node's members from the same
 * record. This file hands the pending-change record over (see {@link internals}) before the chain may exist.
 * @param {object} slothlet - The instance.
 * @param {string} apiPath - The node's api path.
 * @returns {Array<object>|null} The waiting changes, or null when nothing waits on the node.
 * @internal
 */
function waitingChangesAt(slothlet, apiPath) {
	const pending = WeakMapMethods.get(PENDING_CHANGES, slothlet);
	if (pending == null) return null;
	const parts = filterList(splitText(apiPath, "."), Boolean);
	let found = null;
	for (const wrapper of setValues(pending)) {
		const internal = wrapper?.____slothletInternal;
		if (internal?.state?.materialized === true) continue;
		const at = standInApiPath(wrapper) ?? internal?.apiPath ?? null;
		if (at == null) continue;
		const base = filterList(splitText(String(at), "."), Boolean);
		// The path asked is at or beneath the node the change waits on: the change lands there once the load
		// replays it down the chain it was queued with, so the question reads it from the same record (#2379).
		if (base.length > parts.length) continue;
		let beneath = true;
		for (let index = 0; index < base.length; index++) {
			if (base[index] !== parts[index]) {
				beneath = false;
				break;
			}
		}
		if (!beneath) continue;
		const changes = internal?.pendingChanges;
		if (changes == null || changes.length === 0) continue;
		for (let index = 0; index < changes.length; index++) {
			const change = changes[index];
			const chain = mapList(change?.chain ?? [], String);
			const full = concatLists(base, chain);
			if (full.length < parts.length) continue;
			let reaches = true;
			for (let at2 = base.length; at2 < parts.length; at2++) {
				if (full[at2] !== parts[at2]) {
					reaches = false;
					break;
				}
			}
			if (!reaches) continue;
			const rebased = { ...change, chain: copyList(full, parts.length) };
			found = found == null ? [rebased] : concatLists(found, [rebased]);
		}
	}
	return found;
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and is given only the bindings it uses; anyone else is refused (see `ownBindingsRefusal` in
 * `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (
		!mayTakeInternals(consumer, [
			"lib/builders/api-assignment",
			"lib/builders/api_builder",
			"lib/builders/modes-processor",
			"lib/handlers/api-manager",
			"lib/handlers/event-manager",
			"lib/handlers/hook-manager",
			"lib/handlers/lifecycle",
			"lib/handlers/metadata",
			"lib/handlers/module-manager",
			"lib/handlers/ownership",
			"lib/handlers/permission-manager",
			"lib/handlers/routine-manager",
			"lib/processors/type-generator",
			"lib/runtime/runtime-asynclocalstorage",
			"lib/runtime/runtime-livebindings",
			"slothlet"
		])
	)
		throw ownBindingsRefusal("lib/handlers/unified-wrapper", import.meta.url);
	// Each file is given what it uses, and nothing else.
	switch (consumer) {
		case "lib/builders/api-assignment":
			return {
				get UnifiedWrapper() {
					return UnifiedWrapper;
				},
				resolveWrapper,
				frameworkWrite
			};
		case "lib/builders/api_builder":
			return {
				resolveWrapper,
				makeRunSelf,
				// Read when called: the node layer hands nodeAtPath over once the layers are composed.
				nodeAtPath: (slothlet, apiPath) => nodeAtPath(slothlet, apiPath),
				frameworkViewCaller,
				metadataNodeOf,
				nodeBehind,
				nodeReport,
				registerFrameworkMember,
				sameValue,
				selfFrameworkView,
				selfModuleCeilings,
				selfModuleReader,
				selfRootView,
				selfView,
				unwrapSelfView,
				unwrapStoredView
			};
		case "lib/builders/modes-processor":
			return {
				get UnifiedWrapper() {
					return UnifiedWrapper;
				},
				resolveWrapper,
				noteRootFile,
				frameworkWrite
			};
		case "lib/handlers/api-manager":
			return {
				get UnifiedWrapper() {
					return UnifiedWrapper;
				},
				resolveWrapper,
				isCompositionLayer,
				isCarryLayer,
				isPlainHostObject,
				standInApiPath,
				releaseModuleMakers,
				releaseModuleObjectNodes: releaseReplacedModuleObjectNodes,
				releaseReplacedSubtree: releaseReplacedSubtreeRecords,
				subtreeChildUnder,
				dropLeafFileRefsSubtree: dropLeafFileRefsSubtreeOf,
				pruneDeadLeafRefs: pruneDeadLeafReferences,
				pruneDeadFunctionNodes: pruneDeadFunctionNodesOf,
				dataReadOptions,
				isTerminalData,
				frameworkWrite,
				noteRuntimeChange,
				noteRootRuntimeDelete,
				asBookRead,
				nodeBehind,
				selfModuleCeilings,
				selfModuleReader,
				takeRunWrite,
				pendingRunWriteRecord,
				pendingRunOpeningDescriptor,
				runningRecord,
				runWriteRefused,
				runCreatedOwner,
				asFrameworkOp,
				asRunView,
				asInstance,
				unwrapSelfView,
				unwrapStoredView,
				settleStandInChanges,
				queuedTakes,
				// Read when called: the node layer hands nodeAtPath over once the layers are composed.
				nodeAtPath: (slothlet, apiPath) => nodeAtPath(slothlet, apiPath),
				treeWrites,
				keepTreeWrites,
				nodeVersion,
				sameSnapshotMember,
				builtinBehind,
				reportsWritable,
				waitingChangesAt,
				originalAccessor: originalAccessorOf
			};
		case "lib/handlers/event-manager":
			return {
				eventPayloadFor
			};
		case "lib/handlers/hook-manager":
			return {
				selfHookHandler
			};
		case "lib/handlers/lifecycle":
			return {
				selfModuleReader,
				selfView
			};
		case "lib/handlers/metadata":
			return {
				resolveWrapper,
				metadataNodeOf
			};
		case "lib/handlers/module-manager":
			return {
				selfModuleReader
			};
		case "lib/handlers/ownership":
			return {
				resolveWrapper,
				runCreatedOwner
			};
		case "lib/handlers/permission-manager":
			return {
				selfModuleCeilings,
				selfModuleReader
			};
		case "lib/handlers/routine-manager":
			return {
				resolveWrapper,
				frameworkWrite
			};
		case "lib/processors/type-generator":
			return {
				resolveWrapper,
				rootFileOf
			};
		case "lib/runtime/runtime-asynclocalstorage":
			return {
				runtimeTraps
			};
		case "lib/runtime/runtime-livebindings":
			return {
				runtimeTraps
			};
		// "slothlet", the last listed
		default:
			return {
				resolveWrapper,
				releaseModuleMakers,
				releaseStandInChanges,
				settleStandInChanges,
				settleQueuedStandInCalls,
				frameworkWrite,
				rootProxy,
				treeWrites,
				keepTreeWrites,
				checkpointLoaded,
				carryRunChanges,
				takeHandedBuiltins,
				refreshFrontStood,
				releaseModuleObjectNodes: releaseReplacedModuleObjectNodes,
				releaseFunctionRecords: releaseFunctionRecordsOf,
				pruneDeadLeafRefs: pruneDeadLeafReferences,
				pruneDeadFunctionNodes: pruneDeadFunctionNodesOf
			};
	}
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}). A `var` with no initializer, so a
 * file can take them before this file's top level has run (a cycle of slothlet's own files), and that run does not reset
 * what was taken.
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

// The exports below answer slothlet's own files and the host only (see `guardInternal` in `helpers/instance-imports`).
/** @type {typeof refusedChangeCount} */
const guarded_refusedChangeCount = guardInternal(refusedChangeCount, "refusedChangeCount", import.meta.url);
/** @type {typeof moduleMakerCount} */
const guarded_moduleMakerCount = guardInternal(moduleMakerCount, "moduleMakerCount", import.meta.url);
/** @type {typeof UnifiedWrapper} */
const guarded_UnifiedWrapper = guardInternal(UnifiedWrapper, "UnifiedWrapper", import.meta.url);
/** @type {typeof resolveWrapper} */
const guarded_resolveWrapper = guardInternal(resolveWrapper, "resolveWrapper", import.meta.url);

export {
	guarded_refusedChangeCount as refusedChangeCount,
	guarded_moduleMakerCount as moduleMakerCount,
	guarded_UnifiedWrapper as UnifiedWrapper,
	guarded_resolveWrapper as resolveWrapper
};
