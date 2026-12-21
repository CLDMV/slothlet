/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/views.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T06:25:53-08:00 (1797863153)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Views layer of the wrapper: the per-reader views `self` hands out, member and data views, and captured views.
 *
 * Upward services (from layers above this one, reached through the method table): CROSSINGS (membrane),
 *  CROSSING_ORIGINS (membrane), INSPECT_CUSTOM (membrane), SEALED_SHELL_READER (membrane),
 *  STAND_IN_RECORDS (membrane), checkedStandIn (waiting), crossTo (membrane), frontingNodeNow (membrane),
 *  knownPrototype (membrane), methodHolderOf (membrane), ownArguments (membrane), recordOrigin (membrane).
 * @module @cldmv/slothlet/handlers/unified-wrapper/views
 * @internal
 */

import { segmentsOf } from "#helpers/segments";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { util, EventEmitter } from "#helpers/platform";
import { isCompositionLayer, layerUnderlying } from "#helpers/composition";
import { SlothletError } from "#errors";
import { runtime_isWrappedClassInstance } from "#helpers/class-instance-wrapper";
import { combineCeilings, identityCeilings } from "#handlers/trusted-root";
import { ownDerive, ownReaction, pinnedThen } from "#helpers/promise-context";
import {
	ArrayBuffers,
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	filterList,
	FunctionMethods,
	functionSource,
	Iterator,
	listPush,
	Map,
	mapList,
	MapMethods,
	NativeProxy,
	ObjectMethods,
	ObjectProtoSetter,
	Objects,
	Promise,
	Promises,
	PrototypeFunctions,
	Reflect,
	RegExpMethods,
	setFrom,
	SetMethods,
	setValues,
	splitText,
	String,
	StringMethods,
	Symbol,
	SymbolMethods,
	Symbols,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { anyRunOpen, builtinKind, builtinOrigin, rawBehind } from "#helpers/run-snapshot";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { internals as callerPinningInternals } from "#helpers/caller-pinning";
import { internals as capabilityContextInternals } from "#helpers/capability-context";
import { internals as asyncResourceInternals } from "#helpers/async-resource-context";
import { internals as eventEmitterInternals } from "#helpers/eventemitter-context";
import { absorbsFrameworkName, isFrameworkInternal } from "#handlers/framework-internals";

// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { engineOf } = builtinsJoinInternals("lib/handlers/unified-wrapper/views");

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const {
	callbackOfMember,
	registryKind,
	delegateFront,
	enrollFront,
	forwardCall,
	forwardConstruct,
	isBufferKind,
	objectRoute,
	recordOf,
	UNHANDLED,
	standsForData,
	viewConstructor
} = brandRecordInternals("lib/handlers/unified-wrapper/views");
const { UNATTRIBUTED_READER } = capabilityContextInternals("lib/handlers/unified-wrapper/views");
const { markCallerLocked, isCallerLocked, registeredOwnerOf } = callerPinningInternals("lib/handlers/unified-wrapper/views");
// A resource a module's call returned reaches its holders behind a layer of slothlet's own (a run's view of it among
// them): its pin is read off the resource the layer stands for (see `underlyingOf` in `helpers/async-resource-context`).
asyncResourceInternals("lib/handlers/unified-wrapper/views").setUnderlying(resourceBehind);
// The shutdown sweep of the emitters the instance tracked reads each emitter's own state, never a layer of slothlet's
// over it (see `rawEmitterOf` in `helpers/eventemitter-context`).
eventEmitterInternals("lib/handlers/unified-wrapper/views").setEmitterUnderlying(resourceBehind);

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let runtime_unwrapClassInstance,
	isRestartStale,
	runtime_classInstanceCreator,
	trustedRootOwn,
	frameDefiner,
	markFrameworkInternal,
	versionDispatcherRecord,
	isUnchangingDefinition,
	INSPECT_CUSTOM,
	refuseEndedAccess,
	SEALED_SHELL_READER,
	isPrototypeHandle,
	refuseWriteWithoutStanding,
	hasInternalSlots,
	inherits,
	dataKind,
	ACTING_FOR,
	assertReaderWrite,
	isEngineMember,
	isEngineAddedMember,
	ENGINE_DATA_PROTOTYPES,
	engineDescriptor,
	otherRealmViewReceivers,
	viewReceiverMembers,
	engineMemberValue,
	engineIteratorNext,
	engineSubarray,
	holdsDataKind,
	snapshotBarrier,
	runSelfAt,
	runSelfDelegated,
	FRAMEWORK_MEMBER_NAMES,
	frameworkViewOf,
	nodeWrapperOf,
	beginAccess,
	endAccess,
	takeAccess,
	accessIdentity,
	readWithAccess,
	describeWithAccess,
	enforceRead,
	isTerminalData,
	readOnBehalf,
	readOnBehalfReader,
	enforceCodeMember,
	checkedStandIn,
	ownsPrototype,
	STAND_IN_RECORDS,
	methodHolderOf,
	INTRINSICS,
	isSharedValue,
	makerOf,
	makerInstanceID,
	nodeAtPath,
	hostHandedOf,
	FUNCTION_NODES,
	nodeRefOf,
	LAYER_FRONTS,
	frontingNodeNow,
	prototypeClassNode,
	prototypeHandleAt,
	readerHoldsPrototype,
	prototypeForHolder,
	classSiteOf,
	prototypeSiteOf,
	knownPrototype,
	prototypeHandleOf,
	prototypeHandedTo,
	CROSSINGS,
	CROSSING_ORIGINS,
	moduleKey,
	recordOrigin,
	crossTo,
	isArrayMember,
	capturedViewSet,
	capturedViewNodes,
	isConstructor,
	isClassInstance,
	resolveWrapper,
	registerProxy,
	nodesShared,
	recordPrototypePath,
	rulesShared,
	hostRunDefiner,
	isIntrinsic,
	standInNode,
	readGateDecision,
	inspectHookReceiver,
	inspectOwnHook,
	FRAMEWORK_VIEW_TARGETS,
	COMMON_READERS,
	TYPED_ARRAY_READERS,
	DATA_READERS,
	MEMBER_HOLDERS,
	isWrapper,
	WAITING_CHAINS,
	standInPath;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * Check OWN properties only (not inherited from ComponentBase prototype).
 * ComponentBase defines getters like 'config', 'debug' on prototype that would
 * incorrectly match with `prop in wrapper`, shadowing adopted child wrappers.
 * @param {Object} obj - Object to check
 * @param {string|symbol} key - Property key
 * @returns {boolean} True if obj has own property key
 * @private
 */
const hasOwn = (obj, key) => Objects.hasOwn(obj, key);

/**
 * The views {@link selfView} built, per node and per reader, and the node behind each view.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const SELF_VIEWS = new WeakMap();

/** @type {WeakMap<object, object>} */
const SELF_VIEW_NODES = new WeakMap();

/**
 * The node and key a view just defined a member on ({@link selfView}), for the one read of the node's
 * descriptor the engine makes right after: a proxy checks its trap's answer against its target, and the view's
 * target is the node. That read answers the engine, never a reader, so the node does not gate the value it
 * holds fixed (a frozen member) on it. Set only as the view's definition returns, and taken by the next read
 * of a node's descriptor, which is that check.
 * @type {{wrapper: object, prop: string|symbol}|null}
 * @private
 */
let PENDING_INVARIANT_READ = null;

/**
 * The traps a self data view and a self member view change their value through (see {@link selfDataView},
 * {@link selfMemberView}): defining, deleting, setting the prototype and closing the value are each a write the
 * reader has to be allowed, made on the value itself, with the view's shadow kept to what the engine checks it against.
 * A definition that changes nothing and closing a value already closed are no writes (#667).
 * @param {object} raw - The value viewed.
 * @param {object} shadow - The view's proxy target.
 * @param {function((PropertyKey|null)): void} assertWrite - Refuses a write the reader may not make.
 * @param {function(PropertyKey): void} mirror - Brings a member's description on the shadow up to date.
 * @param {function(): void} mirrorClosed - Closes the shadow once the value is closed.
 * @returns {ProxyHandler<object>} The traps.
 * @private
 */
function selfViewWriteTraps(raw, shadow, assertWrite, mirror, mirrorClosed, runServed = null, runSelfDelegated = null) {
	return {
		defineProperty(_, prop, descriptor) {
			mirrorClosed();
			if (!Reflect.isExtensible(raw) && isUnchangingDefinition(raw, prop, descriptor)) return true;
			assertWrite(prop);
			// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
			const absorbed = absorbsFrameworkName(shadow, prop, descriptor);
			if (absorbed !== undefined) return absorbed;
			const stored = "value" in descriptor ? { __proto__: null, ...descriptor, value: unwrapSelfView(descriptor.value) } : descriptor;
			// A view of the instance's tree the reader held from before the run is changed, while a full-isolation run is
			// open and the code making the change is a module's own running in it, as the run's `self` at the view's path
			// changes it (#1271): the run checks the change and keeps it, and the instance is left as it was.
			const at = runServed?.() ?? null;
			if (at !== null) return runSelfDelegated(() => Reflect.defineProperty(at, prop, stored));
			if (!Reflect.defineProperty(raw, prop, stored)) return false;
			// A member defined fixed is fixed on the shadow as what the value now holds, which is what the engine checks
			// it against: the same descriptor the write stored, so what a read of it reports is what was defined.
			if (descriptor.configurable === false) {
				if (!Reflect.defineProperty(shadow, prop, stored)) return false;
			} else mirror(prop);
			return true;
		},
		deleteProperty(_, prop) {
			assertWrite(prop);
			const at = runServed?.() ?? null;
			if (at !== null) return runSelfDelegated(() => Reflect.deleteProperty(at, prop));
			if (!Reflect.deleteProperty(raw, prop)) return false;
			mirror(prop);
			return true;
		},
		setPrototypeOf(_, proto) {
			assertWrite(null);
			const at = runServed?.() ?? null;
			// A closed target's prototype is reported as its own (proxy invariant), so only an open one answers as the run
			// reads it.
			if (at !== null && Reflect.isExtensible(shadow)) return runSelfDelegated(() => Reflect.setPrototypeOf(at, unwrapSelfView(proto)));
			if (!Reflect.setPrototypeOf(raw, unwrapSelfView(proto))) return false;
			return Reflect.isExtensible(shadow) || Reflect.getPrototypeOf(shadow) === proto;
		},
		preventExtensions() {
			if (!Reflect.isExtensible(raw)) {
				mirrorClosed();
				return true;
			}
			assertWrite(null);
			// A value that is itself a proxy may decline.
			if (!Reflect.preventExtensions(raw)) return false;
			mirrorClosed();
			return true;
		}
	};
}

/**
 * The reader each view {@link selfView} built belongs to.
 * @type {WeakMap<object, object>}
 */
const SELF_VIEW_READERS = new WeakMap();

/**
 * The node each live-identity value (a class instance, an EventEmitter) was called on as `this`, kept
 * when the wrapper hands the value itself to a method as its receiver (#590, #340), so the value coming
 * back through `self` is held to the node's rule ({@link selfView}).
 * @type {WeakMap<object, object>}
 */
const SELF_INSTANCE_NODES = new WeakMap();

/**
 * Reader of a node read through `self` by host code: a host `run()` / `scope()` callback, which owns the
 * whole tree.
 * @type {object}
 * @private
 */
const HOST_READER = Objects.freeze({ reader: "host" });

/**
 * Reader of a prototype's handle ({@link prototypeHandle}): no one in particular. A class's prototype reached
 * through the api is one handle at its path, the same object to every module and to the host, as a node is, and each
 * read, call and change made through it is decided for whoever makes it at the time.
 * @type {Readonly<{reader: string}>}
 * @private
 */
const PROTOTYPE_HANDLE_READER = Objects.freeze({ reader: "prototype handle" });

/**
 * The views a full-isolation run's `self` hands out (see `makeRunSelf` in `handlers/unified-wrapper/run`), each with what it reads
 * through: the node as its reader was handed it, or an outer run's view. Undefined for a namespace only the run wrote.
 * @type {WeakMap<object, *>}
 * @private
 */
const RUN_VIEWS = new WeakMap();

/**
 * The fronts the host's `api` hands out in a run that has a tree of its own over a built-in the run's tree holds (see
 * `hostFront` in `handlers/unified-wrapper/run`), each with the run's copy it stands over.
 * @type {WeakMap<object, object>}
 * @private
 */
const HOST_FRONTS = new WeakMap();

/**
 * The node behind a value: a view `self` handed out ({@link selfView}), or a member it handed out as the node
 * holds it fixed, stands for its node, which is what is stored when the view is written into the api. The host's
 * front over a run's copy of a built-in ({@link HOST_FRONTS}) stands for what it stands for now: the run's copy in its own run,
 * the instance's object at its place (or a run's copy of that) outside it, and, while the host's change stores it on
 * the instance, the instance's object. Anything else is returned as is.
 *
 * @param {*} value - A value about to be stored.
 * @returns {*} The node a view stands for, or `value`.
 * @internal
 *
 * @example
 * unwrapSelfView(self.callee.ops) === api.callee.ops; // true
 */
function unwrapSelfView(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	// A full-isolation run's view of a node stands for what it reads through (see registerRunView).
	while (WeakMapMethods.has(RUN_VIEWS, value)) value = WeakMapMethods.get(RUN_VIEWS, value);
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	// The host's front over a run's copy of a built-in stands for that copy.
	const hostCopy = WeakMapMethods.get(HOST_FRONTS, value);
	if (hostCopy !== undefined) {
		const instead = viewsShared.instanceFronts;
		if (instead !== null && MapMethods.has(instead, value)) return MapMethods.get(instead, value);
		return viewsShared.frontTarget?.(value) ?? hostCopy;
	}
	// A view `self` handed out stands for its node, and a view that only holds changes to its reader — a
	// held view, a guard view — stands for the node it was captured over: the node is what is stored when
	// the view is written into the api (#625). The capture unwraps transitively, a capture over a capture
	// down to the node at the end (#1394): a node held through one reads and writes as the node
	// itself, its own traps deciding. A permission-gated capture is not unwrapped: it is the reader's own
	// identity for the node, and a method handing it back hands the same view back (#590).
	let unwrapped = WeakMapMethods.get(SELF_VIEW_NODES, value) ?? WeakMapMethods.get(SELF_MEMBER_VIEWS, value)?.value ?? value;
	for (;;) {
		if (!WeakSetMethods.has(GUARD_VIEWS, unwrapped)) break;
		const captured = WeakMapMethods.get(capturedViewTargets, unwrapped);
		if (captured === undefined) break;
		unwrapped = captured;
	}
	return unwrapped;
}

/**
 * What a write into the api holds in place of a view: the node the view stands for. A view stored into the
 * api is its node — a captured view, permission-gated or not, included (#625, #1394): reads and
 * writes through the member are the node's own, its traps deciding. The capture unwraps transitively, a
 * capture over a capture down to the node at the end. Storage sites only: a view handed BACK to its reader
 * keeps its identity ({@link unwrapStoredView} unwraps; {@link unwrapSelfView} does not for a captured view).
 * @param {*} value - The value a write stores.
 * @returns {*} The node behind it, or the value as it is.
 * @internal
 */
function unwrapStoredView(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	let unwrapped = value;
	for (;;) {
		const captured =
			WeakMapMethods.get(SELF_VIEW_NODES, unwrapped) ??
			WeakMapMethods.get(SELF_MEMBER_VIEWS, unwrapped)?.value ??
			WeakMapMethods.get(capturedViewTargets, unwrapped);
		if (captured === undefined) break;
		unwrapped = captured;
	}
	return unwrapped;
}

/**
 * Who is reading the api through `self` right now: the executing module's wrapper, or one of the two
 * readers that are no module ({@link HOST_READER}, {@link UNATTRIBUTED_READER}).
 *
 * @param {object} slothlet - Instance the node belongs to.
 * @param {object|null} [access=null] - The access the read is part of, when who is making it was resolved already.
 * @returns {object} The reader.
 * @private
 */
function selfReader(slothlet, access = null) {
	const identity = accessIdentity(access, slothlet.contextManager, slothlet.instanceID);
	if (identity?.currentWrapper) return identity.currentWrapper;
	return identity?.unresolved ? UNATTRIBUTED_READER : HOST_READER;
}

/**
 * The module code reading the api right now, for a value the framework hands out (#625): the executing
 * module's wrapper, the reader that owns nothing for code the live runtime could not attribute, or null
 * for host code, which is handed the api itself.
 *
 * @param {object} slothlet - Instance the api belongs to.
 * @returns {object|null} The module reader, or null for the host.
 * @internal
 *
 * @example
 * const reader = selfModuleReader(slothlet);
 * return reader ? selfRootView(slothlet, reader) : slothlet.api;
 */
function selfModuleReader(slothlet) {
	const identity = slothlet?.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	if (identity?.currentWrapper) return identity.currentWrapper;
	return identity?.unresolved ? UNATTRIBUTED_READER : null;
}

/**
 * The calls the code running now acts under besides its own module, when it is code a caller supplied to another
 * module's call (#597): each has to be allowed a change the module makes as well. Empty for a module's own code and
 * for the host.
 *
 * @param {object} slothlet - Instance the code runs in.
 * @param {object|null} [writer] - The module the change is made as; the ceilings are read only while it is the one
 *   executing, so a writer captured earlier gets none from whatever runs now.
 * @returns {ReadonlyArray<object>} The ceiling's calls.
 * @internal
 *
 * @example
 * for (const call of [writer, ...selfModuleCeilings(slothlet, writer)]) apiManager.assertOwnedWrite(parts, call);
 */
function selfModuleCeilings(slothlet, writer) {
	const identity = slothlet?.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	if (!identity?.currentWrapper || (writer !== undefined && identity.currentWrapper !== writer)) return [];
	return identityCeilings(identity);
}

/**
 * Whether the code running now inside a flow the host opened is a module's rather than the host's: its frames place
 * it in a module's file, as {@link selfReadAsDefiner} reads them for a `self` read made there. Evaluated code
 * whose definer the frames cannot tell stays the host's, as it does for that read; code of a file several running
 * instances hold untold apart, or code at an instance's file running in a script that is not the file's, is not the
 * host's. With the permission system on and `provenance` or `capture` off, no code is told by its frames and the
 * flow's code is the host's.
 *
 * @param {object} slothlet - Instance the flow belongs to.
 * @param {string} hostFlowInstanceID - The instance whose flow the host opened.
 * @returns {boolean} True for a module's code.
 * @private
 */
function hostFlowRunsModuleCode(slothlet, hostFlowInstanceID) {
	if (slothlet.handlers?.permissionManager?.isEnabled?.()) {
		const callerConfig = slothlet.config?.permissions?.caller;
		if (callerConfig?.provenance === false || callerConfig?.capture === false) return false;
	}
	const definer = frameDefiner(hostFlowInstanceID);
	if (definer === null) return false;
	return !(definer.unplaced && !definer.shared && !definer.foreign);
}

/**
 * Whether a write through a view `self` handed out is made with standing of its own: while a module is
 * executing (the node's own rule then decides, see {@link assertOwnedWrite}), or inside a `run()` /
 * `scope()` the host opened, where `self` itself writes as the host. The same test the live `self` applies
 * before it resolves at all.
 *
 * Inside such a flow only the host's own code has that standing. A module's code running there (a function it handed
 * out that the host calls, or a callback of its own given the flow's async context) is the module's, as a `self`
 * read in the flow is (see {@link selfReadAsDefiner}): it is held to the view's reader, never to the host.
 *
 * A job of the engine's that no call accounts for (a then getter the engine runs while it resolves one, #1455) has
 * no standing of its own either, whatever its answer names: the async runtime's ambient for such a job names no
 * module, so its writes are held to the reader.
 *
 * @param {object} slothlet - Instance the node belongs to.
 * @param {object} [identity] - The caller identity, when the caller has one in hand and this test need not read it
 *   again (as `contextManager.getCallerIdentity(instanceID)` answers it).
 * @returns {boolean} Whether the write stands on the code running now.
 * @private
 */
function selfWriteHasStanding(slothlet, identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)) {
	// A job of the engine's that no call accounts for answers with a wrapper (its definer), which would read as a
	// module executing: held apart first (#1455).
	if (identity?.record?.orphanJob) return false;
	if (identity?.currentWrapper || identity?.unresolved) return true;
	const contextManager = slothlet.contextManager;
	const store = contextManager?.tryGetContext?.(slothlet.instanceID);
	// A run's store put back for work the run left behind (see `reopenFlowStore` in context-live) is no flow the host
	// has open: the work keeps the run's context, never its standing.
	// Nor is a flow slothlet opened over the instance's own store to carry a build's mark (see `markStoreOver` there).
	if (
		!store?.parentInstanceID ||
		store[trustedRootOwn.TRUSTED_ROOT] !== true ||
		store[trustedRootOwn.REOPENED_FLOW] === true ||
		store[trustedRootOwn.INSTANCE_FLOW] === true
	)
		return false;
	return !hostFlowRunsModuleCode(slothlet, store.parentInstanceID);
}

/**
 * Whether a receiver is a view of the node a method was read from: the node one api path segment above
 * the method, in the same instance. Only such a receiver is handed to the method as its own module's
 * view (#625); a view of any other node a caller supplies through `.call()` / `.apply()` is not.
 *
 * @param {*} thisArg - The receiver of the call.
 * @param {object} method - The wrapper of the method called.
 * @returns {boolean} Whether `thisArg` is a view of the method's own node.
 * @private
 */
function selfIsMethodNode(thisArg, method) {
	if (thisArg === null || (typeof thisArg !== "object" && typeof thisArg !== "function")) return false;
	if (!WeakMapMethods.has(SELF_VIEW_NODES, thisArg)) return false;
	const node = WeakMapMethods.get(SELF_VIEW_NODES, thisArg);
	const owner = resolveWrapper(node) ?? WeakMapMethods.get(capturedViewChildren, node) ?? null;
	if (owner === null || owner.____slothlet !== method.____slothlet) return false;
	const methodPath = String(method.____slothletInternal.apiPath);
	const dot = StringMethods.lastIndexOf(methodPath, ".");
	if (dot < 0) return false;
	return String(owner.____slothletInternal.apiPath) === StringMethods.slice(methodPath, 0, dot);
}

/**
 * What a call made through a view hands back, as the reader that made it sees it: a node comes back as a
 * view, also once a promise of one settles, so a module cannot take the node itself from a method's return
 * value (its receiver, for one).
 *
 * @param {*} result - What the call returned.
 * @param {object} reader - The reader the view belongs to.
 * @param {object|null} [slothlet] - The instance, to hand the reader what a promise rejects with (see
 *   {@link carryTo}); null leaves the rejection as it is.
 * @returns {*} The result, a view of it, or a promise of either.
 * @private
 */
function selfViewResult(result, reader, slothlet = null, from = null) {
	// Only a plain native promise is followed: any other thenable is handed back exactly as it is.
	if (inherits(result, Promise) && Objects.getPrototypeOf(result) === Promise.prototype) {
		// A promise of the engine's own is reacted to with the language's `then`, never one read off it; a Proxy that
		// reports the promise prototype through its own `then`, as before.
		// Either is slothlet's own reaction, and what it hands back counts as handled whenever the call's promise does (#745).
		const readThen = util.types.isPromise(result) ? pinnedThen : result.then;
		const derive = util.types.isPromise(result)
			? pinnedThen
			: (source, onFulfilled, onRejected) => FunctionMethods.call(readThen, source, onFulfilled, onRejected);
		// A stand-in's queued promise for this reader's own call is settled with the viewed value by the stand-in
		// itself: no promise of the view's own stands between the call and the reader. The view claims its mapping
		// onto the settlement, and the mappings compose in the order the views claimed — the inner view over the
		// stand-in first, the view of `self` second, the same values eager hands the reader (#1254). Only the call
		// the view itself just made through the stand-in may claim: the stand-in recorded the view call's reader
		// (the `standInViewCall` token its application took), and a reader the stand-in did not record — the host
		// holding the promise, or another module passing it on — claims nothing, as does a call already settling.
		const cell = util.types.isPromise(result) ? WeakMapMethods.get(viewsShared.queuedCells, result) : undefined;
		if (cell !== undefined && cell.settling !== true && cell.caller != null && cell.caller === reader) {
			const innerValue = cell.mapValue;
			const innerReason = cell.mapReason;
			cell.mapValue = innerValue ? (value) => selfView(innerValue(value), reader, from) : (value) => selfView(value, reader, from);
			if (slothlet !== null)
				cell.mapReason = innerReason
					? (error) => crossTo(innerReason(error), reader, slothlet, from)
					: (error) => crossTo(error, reader, slothlet, from);
			return result;
		}
		const then = (onFulfilled, onRejected) => ownDerive(result, onFulfilled, onRejected, derive);
		if (slothlet === null) return then((value) => selfView(value, reader, from));
		// What it rejects with reaches the reader as values crossing between modules do (#667).
		return then(
			(value) => selfView(value, reader, from),
			(error) => {
				throw crossTo(error, reader, slothlet, from);
			}
		);
	}
	return selfView(result, reader, from);
}

/**
 * The member views {@link selfMemberView} built: per value, per reader, per api path.
 * @type {WeakMap<object, WeakMap<object, Map<string, object>>>}
 * @private
 */
const SELF_MEMBER_VIEW_CACHE = new WeakMap();

/**
 * What each member or data view stands for: the value, who read it, the instance, the api path it was reached at,
 * the view itself, and the member or data view it was read through, if any ({@link selfLap}).
 * @type {WeakMap<object, {value: object, reader: object, slothlet: object, parts: string[], view: object|null, parent: WeakRef<object>|null}>}
 * @private
 */
const SELF_MEMBER_VIEWS = new WeakMap();

/**
 * The well-known symbols (`Symbol.iterator`, `Symbol.hasInstance`, …) and Node's inspect hook. What a member
 * holds under one of them is the language's protocol, not data of the member, and is read as is.
 * @type {Set<symbol>}
 * @private
 */
const PROTOCOL_SYMBOLS = setFrom(
	concatLists(
		filterList(
			mapList(Objects.getOwnPropertyNames(Symbol), (name) => Symbol[name]),
			(value) => typeof value === "symbol"
		),
		[Symbols.for("nodejs.util.inspect.custom")]
	)
);

/**
 * The language's own `Function.prototype[Symbol.hasInstance]` and the brand checks slothlet's own checks use, taken
 * when this file loads, before any module runs: a module can give a global class a `Symbol.hasInstance` of its own,
 * which an `instanceof` in slothlet's code would run with slothlet's values (#632).
 * @private
 */
const INTRINSIC_HAS_INSTANCE = PrototypeFunctions.Function.hasInstance;

/**
 * Whether `value` is a plain value of the api rather than a node: no node, view, version dispatcher, or
 * framework member, each of which is handed out its own way.
 * @param {object} value - An object or function.
 * @returns {boolean} Whether it is plain.
 * @private
 */
function isPlainMember(value) {
	return (
		!isIntrinsic(value) &&
		!hasInternalSlots(value) &&
		!WeakMapMethods.has(SELF_VIEW_NODES, value) &&
		!WeakMapMethods.has(SELF_MEMBER_VIEWS, value) &&
		!WeakMapMethods.has(FRAMEWORK_VIEW_TARGETS, value) &&
		!WeakMapMethods.has(FRAMEWORK_MEMBERS, value) &&
		resolveWrapper(value) === null &&
		versionDispatcherRecord(value) === null &&
		!WeakMapMethods.has(capturedViewChildren, value) &&
		!isFrameworkInternal(value)
	);
}

/**
 * The api node a module's function stands for, as a reader reaching the function through a value of the module's (a
 * prototype's `constructor`, an instance's) is handed it, so its members are read through the node's rules, as
 * `fn.prototype.constructor === fn` reads them in plain JS: the api root for the root file's function, the node fronting
 * it for any other, and `undefined` for a function no node of the instance fronts.
 * @param {object} slothlet - The instance.
 * @param {Function} fn - The function.
 * @param {object} reader - Who reads it.
 * @returns {Function|object|undefined} What the reader is handed, or `undefined`.
 * @private
 */
function frontedFunctionView(slothlet, fn, reader) {
	if (!slothlet || reader === HOST_READER) return undefined;
	const node = frontingNodeNow(slothlet, fn);
	return node === undefined || node === slothlet.boundApi ? node : selfView(node, reader);
}

/**
 * The view a member read walking back into a value already on the walk hands out (#688): that value's view, the one
 * the walk went through. Following `conn.self = conn` round its cycle therefore hands back the same view on every
 * lap, so the cycle closes through the views as on the value, and deep equality finds it. A lap is held to the
 * path of that earlier view, the shorter one. A value at two paths that are no cycle keeps a view per path.
 *
 * Each view links to the one it was read through weakly, so the walk keeps no value alive that the views it went
 * through would not.
 *
 * @param {object} record - Record of the view the member is read through.
 * @param {object|Function} value - The member read.
 * @returns {object|null} The view of `value` on the walk, or null when `value` is not on it.
 * @private
 *
 * @example
 * selfLap(SELF_MEMBER_VIEWS.get(conn), raw.self); // conn's view, when raw.self === raw
 */
function selfLap(record, value) {
	for (let step = record; step !== undefined; step = step.parent == null ? undefined : WeakRefMethods.deref(step.parent)) {
		if (step.value === value) return step.view;
	}
	return null;
}

/**
 * A value read through `self` at an api path, as the reader is handed it: a node as its view
 * ({@link selfView}), a framework member as its view, a plain value under another node's path as a
 * member view ({@link selfMemberView}), anything else as is.
 *
 * @param {*} value - The value read.
 * @param {object} reader - Who read it.
 * @param {object} slothlet - Instance the api belongs to.
 * @param {string[]} parts - The api path the value was reached at.
 * @param {string|symbol|null} prop - The key it was read under, or null for a prototype.
 * @param {object} [through] - Record of the member or data view it was read through, if any: a value already on
 *   that walk is handed out as the view the walk went through ({@link selfLap}).
 * @returns {*} What the reader is handed.
 * @private
 */
function selfMemberOf(value, reader, slothlet, parts, prop, through) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	// A reader's view of a prototype a node was given, and a stand-in a closed node holds for its code, are handed on
	// as they are: each checks every read and change itself.
	if (WeakMapMethods.has(GIVEN_VIEWS, value) || WeakMapMethods.has(PINNED_CODE_MEMBERS, value)) return value;
	// A listener an emitter's held table or list hands as the function that was registered is that function (#1761).
	if (
		through !== undefined &&
		WeakSetMethods.has(HANDED_LISTENERS, value) &&
		(WeakMapMethods.has(HELD_TABLE_RAWS, through.value) ||
			WeakSetMethods.has(HANDED_LISTS, through.value) ||
			WeakSetMethods.has(HANDED_LISTENERS, through.value))
	)
		return value;
	// A prototype's handle is the same object to every reader it is handed to, as a node is, and the object behind it to
	// code nothing could refuse an access through it.
	if (isPrototypeHandle(value)) return prototypeForHolder(slothlet, reader, value);
	// A function of the module's an api node stands for is that node, read under its own rules (a prototype's
	// `constructor`, say).
	if (typeof value === "function") {
		const fronted = frontedFunctionView(slothlet, value, reader);
		if (fronted !== undefined) return fronted;
	}
	if (typeof prop === "symbol" && SetMethods.has(PROTOCOL_SYMBOLS, prop)) return value;
	if (WeakMapMethods.has(FRAMEWORK_MEMBERS, value)) return selfFrameworkView(value, reader);
	if (through !== undefined) {
		const lap = selfLap(through, value);
		if (lap !== null) return lap;
	}
	if (hasInternalSlots(value) && !WeakMapMethods.has(SELF_MEMBER_VIEWS, value))
		return selfDataView(value, reader, slothlet, parts, through);

	if (!isPlainMember(value)) return selfView(value, reader);
	return selfMemberView(value, reader, slothlet, parts, through);
}

/** The `Set` methods that compare it with another set-like and make no change to it. @type {ReadonlySet<string>} @private */
const SET_COMPARISONS = setFrom([
	"union",
	"intersection",
	"difference",
	"symmetricDifference",
	"isSubsetOf",
	"isSupersetOf",
	"isDisjointFrom"
]);

/**
 * The brand-call route of each view {@link selfDataView} built (see `brand-record.mjs`): a reader's view of a node
 * holding the same object answers a brand call through it, as its member read does through {@link selfDataMember}.
 * @type {WeakMap<object, object>}
 * @private
 */
const DATA_VIEW_ROUTES = new WeakMap();

/**
 * The element a static that takes its receiver as argument 0 (`Atomics.*`) names with its index (argument 1), as a
 * property key: the member that reading or writing the element through the view would name. Null for an index that is
 * not a number (the language converts it, running the caller's code; the static itself refuses or answers for it).
 * @param {*} index - The index argument.
 * @returns {string|null} The key.
 * @private
 */
function elementKey(index) {
	return typeof index === "number" ? String(index) : null;
}

/**
 * A static's arguments with `receiver` as argument 0.
 * @param {ArrayLike<*>} args - The arguments.
 * @param {object} receiver - The object the static runs on.
 * @returns {Array<*>} The arguments to pass.
 * @private
 */
function withReceiver(args, receiver) {
	const passed = copyList(args);
	passed[0] = receiver;
	return passed;
}

/**
 * Whether the engine's member `fn` is one that reads the object it runs on through its own members (see
 * {@link VIEW_RECEIVER_MEMBERS}), as the language defines it: behind a registry wrapper included.
 * @param {Function} fn - The member.
 * @returns {boolean} Whether it runs with a view as its receiver.
 * @private
 */
function viewReceiverMember(fn) {
	return (
		WeakSetMethods.has(viewReceiverMembers, fn) ||
		WeakSetMethods.has(viewReceiverMembers, engineOf(fn)) ||
		WeakSetMethods.has(otherRealmViewReceivers, fn) ||
		WeakSetMethods.has(otherRealmViewReceivers, engineOf(fn))
	);
}

/**
 * The flag getters a regular expression's own `flags` getter reads, in the order the language answers them, and the
 * letter each answers for.
 * @type {ReadonlyArray<[string, string]>}
 * @private
 */
const REGEXP_FLAG_PROPERTIES = [
	["d", "hasIndices"],
	["g", "global"],
	["i", "ignoreCase"],
	["m", "multiline"],
	["s", "dotAll"],
	["u", "unicode"],
	["v", "unicodeSets"],
	["y", "sticky"]
];

/**
 * A fresh regular expression of the same pattern and flags as `value`, built with the constructor the language's own
 * members answer for it and from what the language's own getters answer for its source and flags: the receiver a
 * `Symbol.search` runs on when the read goes through a view. Its `lastIndex` moves — a search sets it to zero and
 * puts back what it found — never touch the expression the view holds, and the read answers as the read of it does.
 * @param {object} value - The regular expression.
 * @returns {object|null} The fresh expression, or null when it cannot be built (the constructor is not one, or the
 *   language's own construction refuses it).
 * @private
 */
function regexpSearchMatcher(value) {
	try {
		const ctor = engineMemberValue(value, "constructor");
		if (typeof ctor !== "function") return null;
		const source = engineMemberValue(value, "source");
		let flags = "";
		for (let at = 0; at < REGEXP_FLAG_PROPERTIES.length; at++) {
			if (engineMemberValue(value, REGEXP_FLAG_PROPERTIES[at][1])) flags += REGEXP_FLAG_PROPERTIES[at][0];
		}
		return new ctor(source, flags);
	} catch {
		return null;
	}
}

/**
 * The data views {@link selfDataView} built: per value, per reader, per api path.
 * @type {WeakMap<object, WeakMap<object, Map<string, object>>>}
 * @private
 */
const SELF_DATA_VIEW_CACHE = new WeakMap();

/**
 * Whether the engine's method `name` of the data object `value` only reads it: on its kind's list, or every
 * object's; a `Date`'s `get…` and `to…` methods and its primitive conversion; a `DataView`'s `get…` methods.
 * A regular expression's `exec`, `test` and `Symbol` methods the language's string methods hand to it move
 * `lastIndex` as using a global (`g`) or sticky (`y`) one does, so on such an expression they are writes, as a
 * `lastIndex` write is; on one with neither flag they only read it.
 * @param {object} value - The data object.
 * @param {PropertyKey} name - The method's key.
 * @returns {boolean} Whether calling it only reads the object.
 * @private
 */
function isDataReader(value, name) {
	if (SetMethods.has(COMMON_READERS, name)) return true;
	const kind = dataKind(value);
	if (kind === "date")
		return (
			name === Symbol.toPrimitive ||
			(typeof name === "string" && (StringMethods.startsWith(name, "get") || StringMethods.startsWith(name, "to")))
		);
	if (kind === "dataview") return typeof name === "string" && StringMethods.startsWith(name, "get");
	if (kind === "typedarray") return SetMethods.has(TYPED_ARRAY_READERS, name);
	// A boxed primitive never changes: every method of its kind reads it.
	if (kind === "boxed") return true;
	if (kind === "regexp") {
		// `split`, `search` and `matchAll` — and the `Symbol` members the language's string methods read them by — never
		// change the expression: `split` and `matchAll` run on a fresh matcher through the species constructor and only
		// read `lastIndex`, and `search` puts it back after it has used it. Whatever flags the expression has, they read.
		if (name === Symbol.split || name === Symbol.search || name === Symbol.matchAll) return true;
		const readers = MapMethods.get(DATA_READERS, kind);
		if (!readers || !SetMethods.has(readers, name)) return false;
		// The flags read through the language's own getters as they were captured (see engineMemberValue): reading
		// them runs nothing of a module's, whoever has put what on the prototype since.
		return !(engineMemberValue(value, "global") || engineMemberValue(value, "sticky"));
	}
	{
		const readers = MapMethods.get(DATA_READERS, kind);
		return readers ? SetMethods.has(readers, name) : false;
	}
}

/**
 * Whether `reader` may write the api path `parts` now: the write a change through it would be, judged as one.
 * @param {object} slothlet - Instance the api belongs to.
 * @param {object} reader - The module that read it.
 * @param {string[]} parts - The api path.
 * @returns {boolean} Whether the write would be allowed.
 * @private
 */
function readerMayWrite(slothlet, reader, parts) {
	try {
		slothlet.handlers.apiManager.assertOwnedWrite(parts, reader);
		return true;
	} catch {
		return false;
	}
}

/**
 * Hand out a module's data object — a `Map`, `Set`, `Date`, `ArrayBuffer`, typed array, `DataView`, `RegExp`,
 * `Promise`, `WeakRef` — read through `self` as a view held to the rule of the api path it was reached at (#625).
 *
 * A reader that may write the path (it owns it, or a write rule grants it the write) is handed the object itself, so
 * native code taking it (`fs.write`, `crypto`, `structuredClone`, `ArrayBuffer.isView`) works as on the object. Any
 * other reader gets the view: live, as it reads the object itself, and read-only. Native code refuses a view, so
 * such a reader copies what it passes on (`Buffer.from(view)`, `view.slice()`).
 *
 * The object keeps its contents in itself, so the engine's own methods have to run on it, and the view runs them
 * there: those of its kind that only read it as plain reads, and every other one — one the engine adds later
 * included — as a write at the path, held to the ownership and write rules like an assignment, a definition, a
 * deletion, or a change to its prototype or extensibility. A method its module defined (on a subclass of the kind)
 * runs on the object itself, as a call through a member view does. What it holds — a value `get` returns, what
 * iteration yields, what a callback or a promise is handed, the object itself handed to a callback, a typed array's
 * shared `buffer` and `subarray`, its own members and prototype — comes back held to the same rule; a copy a method
 * makes (`slice()`, `union()`) is the caller's own. The proxy's target is a shadow, never the object, as a member
 * view's is.
 *
 * @param {object} value - The data object.
 * @param {object} reader - Who read it.
 * @param {object} slothlet - Instance the api belongs to.
 * @param {string[]} parts - The api path it was reached at.
 * @param {object} [through] - Record of the member or data view it was read through, if any.
 * @param {boolean} [forced=false] - Hold the view whatever the reader's standing is now: for a member the object
 *   holds fixed, so a grant the reader holds is judged as each operation through the view is made, not when it
 *   was read.
 * @returns {object} The view.
 * @private
 */
function selfDataView(value, reader, slothlet, parts, through, forced = false) {
	// The host owns the whole tree: it is handed the value itself, as is a module that may change it.
	if (reader === HOST_READER) return value;
	if (!forced && reader !== UNATTRIBUTED_READER && readerMayWrite(slothlet, reader, parts)) return value;
	let byReader = WeakMapMethods.get(SELF_DATA_VIEW_CACHE, value);
	if (!byReader) {
		byReader = new WeakMap();
		WeakMapMethods.set(SELF_DATA_VIEW_CACHE, value, byReader);
	}
	let byPath = WeakMapMethods.get(byReader, reader);
	if (!byPath) {
		byPath = new Map();
		WeakMapMethods.set(byReader, reader, byPath);
	}
	const pathKey = ArrayMethods.join(parts, ".");
	const cached = MapMethods.get(byPath, pathKey);
	if (cached) return cached;

	const raw = value;
	const record = { value: raw, reader, slothlet, parts, view: null, parent: through === undefined ? null : new WeakRef(through) };
	const shadow = {};
	// Values it holds are handed back viewed; the buffer a typed array or DataView shares with it too.
	const kind = dataKind(raw);
	const holdsValues = kind === "map" || kind === "set" || kind === "weakmap" || kind === "weakset" || kind === "weakref";
	const isPromise = kind === "promise";
	// A promise's methods run on one that settles as it does, with what it settles with viewed: a callback, and a
	// `then()`, `catch()`, or `finally()` passing the value on, get the view, never what the module holds.
	let settled = null;
	const viewedPromise = () =>
		(settled ??= FunctionMethods.call(
			PrototypeFunctions.Promise.then,
			raw,
			(resolved) => held(resolved),
			(reason) => Promises.reject(held(reason))
		));
	const sharedBuffer = ArrayBuffers.isView(raw) ? engineMemberValue(raw, "buffer") : null;
	const assertWrite = (prop) => {
		const target = typeof prop === "string" ? concatLists(parts, [prop]) : parts;
		const writer = selfRootWriter(slothlet, reader, target);
		if (writer !== null) slothlet.handlers.apiManager.assertOwnedWrite(target, writer);
		assertReaderWrite(slothlet, reader, writer, target);
	};
	let view = null;
	const held = (child) => (child === raw ? view : selfMemberOf(child, reader, slothlet, parts, null, record));
	const memberAt = (prop, child) =>
		selfMemberOf(child, reader, slothlet, typeof prop === "string" ? concatLists(parts, [prop]) : parts, prop, record);
	const viewedProto = () => {
		const proto = Reflect.getPrototypeOf(raw);
		return proto === null ? null : selfMemberOf(proto, reader, slothlet, parts, null, record);
	};
	const shownDescriptor = (prop, descriptor) =>
		"value" in descriptor
			? { __proto__: null, ...descriptor, value: memberAt(prop, descriptor.value) }
			: { __proto__: null, ...descriptor, get: memberAt(prop, descriptor.get), set: memberAt(prop, descriptor.set) };
	// A member the object holds fixed is mirrored onto the shadow as the view reports it, and reported from there.
	const mirror = (prop) => {
		const descriptor = Reflect.getOwnPropertyDescriptor(raw, prop);
		if (!descriptor) {
			const stale = Reflect.getOwnPropertyDescriptor(shadow, prop);
			if (stale && stale.configurable) Reflect.deleteProperty(shadow, prop);
			return undefined;
		}
		const fixed = Reflect.getOwnPropertyDescriptor(shadow, prop);
		if (fixed && !fixed.configurable && "value" in fixed && !fixed.writable) return fixed;
		const shown = shownDescriptor(prop, descriptor);
		if (!descriptor.configurable || !Reflect.isExtensible(shadow)) Reflect.defineProperty(shadow, prop, shown);
		return shown;
	};
	// An object closed to extension is mirrored whole, the shadow closed with it, as the engine checks a proxy's
	// answers about a non-extensible target against that target.
	const mirrorClosed = () => {
		if (Reflect.isExtensible(raw)) return;
		for (let ofIndex = 0, ofList = Reflect.ownKeys(shadow); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (!hasOwn(raw, key)) Reflect.deleteProperty(shadow, key);
		}
		if (Reflect.isExtensible(shadow)) {
			const descriptors = Objects.getOwnPropertyDescriptors(raw);
			for (let ofIndex = 0, ofList = Reflect.ownKeys(descriptors); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				Reflect.defineProperty(shadow, key, shownDescriptor(key, descriptors[key]));
			}
			Reflect.setPrototypeOf(shadow, viewedProto());
			Reflect.preventExtensions(shadow);
		} else {
			for (let ofIndex = 0, ofList = Reflect.ownKeys(raw); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				mirror(key);
			}
		}
	};
	// The object itself handed to a callback is the view; what it holds, viewed.
	const callbackArg = (entry) => (entry === raw ? view : holdsValues || isPromise ? held(entry) : entry);
	const result = (returned) => {
		if (returned === raw) return view;
		if (returned === null || (typeof returned !== "object" && typeof returned !== "function")) return returned;
		// A promise a promise's method makes is the caller's: what it settles with comes from the caller's callbacks.
		if (isPromise) return returned;
		// An iterator over what it holds yields it viewed.
		// One of the language's own iterators is stepped as the language defines it, whatever a module changed on its
		// prototype since; any other as it is.
		const engineNext = holdsValues ? engineIteratorNext(returned) : undefined;
		const nativeIterator = engineNext !== undefined && engineNext === engineIteratorNext(returned, true);
		if (holdsValues && typeof engineNext === "function") {
			// An iterator as the engine's are (its helpers, `toArray()`, `map()`, …, and its tag), yielding viewed values.
			const iterator = Objects.create(typeof Iterator === "function" ? Iterator.prototype : Objects.prototype);
			const tag = StringMethods.slice(ObjectMethods.toString(returned), 8, -1);
			Objects.defineProperties(iterator, {
				next: {
					value: (...args) => {
						const step = Reflect.apply(engineNext, returned, args);
						return step.done ? step : { value: held(step.value), done: false };
					}
				},
				return: {
					value: (...args) => iteratorStep(returned, "return", iterator, nativeIterator, args) ?? { value: args[0], done: true }
				},
				throw: {
					value: (...args) => {
						const thrown = iteratorStep(returned, "throw", iterator, nativeIterator, args);
						if (thrown !== undefined) return thrown;
						throw args[0];
					}
				},
				[Symbol.iterator]: {
					value() {
						return this;
					}
				},
				[Symbol.toStringTag]: { value: tag }
			});
			return iterator;
		}
		if (holdsValues) return held(returned);
		// Memory it shares is held to the rule too; a copy it made is the caller's own.
		if (
			sharedBuffer !== null &&
			(returned === sharedBuffer || (ArrayBuffers.isView(returned) && engineMemberValue(returned, "buffer") === sharedBuffer))
		) {
			return held(returned);
		}
		return returned;
	};
	const methods = new Map();
	const method = (prop, fn) => {
		const known = MapMethods.get(methods, prop);
		if (known?.fn === fn) return known.call;
		const reads = isDataReader(raw, prop);
		const compares = kind === "set" && SetMethods.has(SET_COMPARISONS, prop);
		// A `search` runs on a fresh expression of the same pattern and flags, built from what the language's own
		// getters answer (see regexpSearchMatcher): its `lastIndex` moves — it sets it to zero and puts back what it
		// found — never touch the expression the view holds, and the read answers as the read of it does.
		const searchOn = kind === "regexp" && prop === Symbol.search && reads ? regexpSearchMatcher(raw) : null;
		// A member the language's own reads the object it runs on through its own members (see viewReceiverMember) runs
		// with the view as its receiver, never the object: what it looks up on `this` answers what the view's `get`
		// hands out — the language's own members, captured — so a member a module replaced on a shared prototype never
		// runs on the object, and the read answers as a read. Every other member needs the object
		// itself.
		const onReceiver = searchOn ?? (viewReceiverMember(fn) ? view : null);
		const call = function (...args) {
			if (!reads) assertWrite(null);
			// A comparison runs on a copy holding what the set holds viewed: the set-like it is handed is the caller's,
			// and is shown nothing else, and what it makes is the caller's own.
			// The set-like is handed on as the caller gave it: a view of another object stays that view.
			// The set is walked with the iterator taken at load: its own members never run on the object.
			if (compares) {
				const copy = [];
				for (const entry of setValues(raw)) listPush(copy, held(entry));
				return Reflect.apply(fn, setFrom(copy), args);
			}
			// A key is looked up as the object holds it, so a view of one is unwrapped. Only the argument the member calls
			// back is a callback, handed its values as the view holds them: a function passed as a key, a member or a value
			// is stored and looked up as passed. A kind the family files don't list (a promise) calls back the first
			// function it is handed. What follows the callback (its `this`) is handed on as the caller gave it.
			let callback = callbackOfMember(raw, prop);
			if (callback === undefined) {
				callback = -1;
				for (let index = 0; index < args.length && callback < 0; index++)
					if (typeof unwrapSelfView(args[index]) === "function") callback = index;
			}
			const passed = mapList(args, (arg, index) => {
				if (callback >= 0 && index > callback) return arg;
				const unwrapped = unwrapSelfView(arg);
				if (index !== callback || typeof unwrapped !== "function") return unwrapped;
				return function (...values) {
					return Reflect.apply(unwrapped, this, mapList(values, callbackArg));
				};
			});
			// A typed array's part is built with the constructor the language's own members decide, so a module that changed
			// a built-in's species or constructor is never handed the object's buffer.
			if (prop === "subarray" && fn === engineMemberValue(raw, "subarray") && ArrayBuffers.isView(raw))
				return result(engineSubarray(raw, passed));
			const receiver = isPromise ? viewedPromise() : (onReceiver ?? raw);
			return result(Reflect.apply(fn, receiver, passed));
		};
		MapMethods.set(methods, prop, { fn, call });
		return call;
	};
	// A member a module put on a shared prototype of the kind's family (see isEngineAddedMember), per key and function:
	// it runs on the view, never on the object, so every read and change it makes goes through the view and answers as a
	// use of the view does. One call each, so a member is the same function each read.
	const addedMethods = new Map();
	const addedMethod = (prop, fn) => {
		const known = MapMethods.get(addedMethods, prop);
		if (known?.fn === fn) return known.call;
		const call = function (...args) {
			// Called with another `this`, the member runs on that, as plain JS calls it: only a call whose receiver is the
			// view (or none given) runs on the view.
			const receiver = this === view || this === undefined ? view : this;
			return result(Reflect.apply(fn, receiver, args));
		};
		MapMethods.set(addedMethods, prop, { fn, call });
		return call;
	};
	// A brand call on the view runs the language's member as the view's own member read hands it out: a method through
	// `method` (a write at the path unless it only reads, arguments and results held as the view holds them), a getter's
	// answer as the view hands that member out.
	const brandRoute = {
		kind: () => registryKind(raw),
		method: (prop, fn) => method(prop, fn),
		getter: (prop, get) => {
			const member = Reflect.apply(get, raw, []);
			if (sharedBuffer !== null && prop === "buffer") return held(member);
			return memberAt(prop, member);
		},
		// A static whose receiver is argument 0 (`Atomics.*`) is, through the view, a read or a write of the element it
		// names: one that changes it is refused as writing that element through the view is; it runs on the object.
		static: (entry, args) => {
			if (entry.access !== "arg0-read") assertWrite(elementKey(args[1]));
			return result(Reflect.apply(entry.fn, undefined, withReceiver(args, raw)));
		},
		// A typed array or `DataView` built over the buffer (D1): the view's reader may not write the buffer, so it is
		// handed a held view of the one built, which reads the buffer live and refuses every write as this view does.
		// A subclass or a foreign `new.target` would get an object of its own over the memory, so it is refused as a
		// write; anyone the write rule lets through gets the language's construct.
		construct: (name, args, newTarget) => {
			const native = viewConstructor(name);
			if (native === undefined || !isBufferKind(registryKind(raw))) return UNHANDLED;
			if (newTarget !== native) {
				assertWrite(null);
				return Reflect.construct(native, withReceiver(args, raw), newTarget);
			}
			return selfDataView(Reflect.construct(native, withReceiver(args, raw), native), reader, slothlet, parts);
		}
	};
	view = enrollFront(
		shadow,
		{
			__proto__: null,
			get(_, prop) {
				mirrorClosed();
				const fixed = Reflect.getOwnPropertyDescriptor(shadow, prop);
				if (fixed && !fixed.configurable && "value" in fixed && !fixed.writable) return fixed.value;
				// The language's own member is the one the language defined: a module's change to a built-in's prototype never
				// runs on the object. A member a module put on a shared prototype of the kind's family is no one's either: it
				// runs on the view, so its reads and changes answer as a use of the view does, and its getter runs with the
				// view as `this`, never the object.
				const engine = isEngineMember(raw, prop);
				const added = !engine && isEngineAddedMember(raw, prop);
				// A getter the language's own defined that reads the object it runs on through its own members (a regular
				// expression's `flags`, which reads the flag getters off it) runs on the view, so what it looks up answers
				// what the view's `get` hands out — the language's own members, captured — and one a module replaced on a
				// shared prototype never runs on the object (see viewReceiverMember).
				const descriptor = engine ? engineDescriptor(raw, prop) : undefined;
				const getter = descriptor !== undefined && descriptor !== null && !("value" in descriptor) ? descriptor.get : null;
				const member =
					getter !== null && viewReceiverMember(getter)
						? Reflect.apply(getter, view, [])
						: engine
							? engineMemberValue(raw, prop)
							: Reflect.get(raw, prop, added ? view : raw);
				if (sharedBuffer !== null && prop === "buffer") return held(member);
				if (typeof member === "function" && prop !== "constructor") {
					// The engine's own method runs on the object; one its module defined runs as a member view's call does.
					return engine ? method(prop, member) : added ? addedMethod(prop, member) : memberAt(prop, member);
				}
				if (typeof prop === "symbol" && SetMethods.has(PROTOCOL_SYMBOLS, prop)) return member;
				return memberAt(prop, member);
			},
			getOwnPropertyDescriptor(_, prop) {
				mirrorClosed();
				return mirror(prop);
			},
			has(_, prop) {
				mirrorClosed();
				return Reflect.has(raw, prop);
			},
			ownKeys() {
				mirrorClosed();
				return Reflect.ownKeys(raw);
			},
			getPrototypeOf() {
				mirrorClosed();
				if (!Reflect.isExtensible(shadow)) return Reflect.getPrototypeOf(shadow);
				return viewedProto();
			},
			isExtensible() {
				mirrorClosed();
				return Reflect.isExtensible(shadow);
			},
			set(_, prop, written, receiver) {
				// A write reaching the view from an object that inherits from it lands on that object, as plain JS has it.
				if (receiver !== view) return Reflect.set(raw, prop, written, receiver);
				assertWrite(prop);
				// A setter a module put on a shared prototype of the kind's family runs on the view, as the member's reads do:
				// what it writes goes through the view and answers as a write through it does.
				const done = Reflect.set(raw, prop, unwrapSelfView(written), isEngineAddedMember(raw, prop) ? view : raw);
				if (done) mirror(prop);
				return done;
			},
			...selfViewWriteTraps(raw, shadow, assertWrite, mirror, mirrorClosed)
		},
		brandRoute
	);
	record.view = view;
	WeakMapMethods.set(DATA_VIEW_ROUTES, view, brandRoute);
	MapMethods.set(byPath, pathKey, view);
	WeakMapMethods.set(SELF_MEMBER_VIEWS, view, record);
	return view;
}

/**
 * Call `return` or `throw` on an iterator a data object's method handed out, for the view of it that yields viewed
 * values. On one of the language's own iterators, which have neither, a member code added to their prototype runs with
 * the view as `this` (and a getter for it is read on the view), never the iterator itself, which yields the object's own
 * values. Any other iterator's runs on it as it is.
 * @param {object} iterator - The iterator the method handed out.
 * @param {string} key - `"return"` or `"throw"`.
 * @param {object} view - The view of it.
 * @param {boolean} native - Whether it is one of the language's own iterators.
 * @param {Array<*>} args - The arguments.
 * @returns {*} What the member answered, or undefined when the iterator has none.
 * @private
 */
function iteratorStep(iterator, key, view, native, args) {
	if (!native) return typeof iterator[key] === "function" ? Reflect.apply(iterator[key], iterator, args) : undefined;
	for (let proto = Reflect.getPrototypeOf(iterator); proto !== null; proto = Reflect.getPrototypeOf(proto)) {
		const descriptor = Reflect.getOwnPropertyDescriptor(proto, key);
		if (descriptor === undefined) continue;
		const member =
			"value" in descriptor ? descriptor.value : typeof descriptor.get === "function" ? Reflect.apply(descriptor.get, view, []) : undefined;
		return typeof member === "function" ? Reflect.apply(member, view, args) : undefined;
	}
	return undefined;
}

/**
 * What {@link selfDataMember} answers for a member it leaves to the node.
 * @type {symbol}
 * @private
 */
const NODE_MEMBER = Symbol("slothlet.nodeMember");

/**
 * The api path of a node, as its segments.
 * @param {object} node - The node, or its wrapper.
 * @returns {string[]} The path's segments.
 * @private
 */
function apiPathParts(node) {
	return filterList(splitText(String(resolveWrapper(node)?.____slothletInternal.apiPath ?? ""), "."), Boolean);
}

/**
 * The language's own members of the built-in data object a node holds (a file's default export that is a `Map`, a
 * `Set`, a `Date`, …), as a reader is handed them through `self`: as a view of that object at the node's path hands them
 * ({@link selfDataView}), so the node and the same object reached as a named export answer alike. A method that
 * changes the object is a write at the node's path, and what a method hands back of the object (a map's entry, what
 * its iterator yields, the object passed to a callback) is held to the owner's write rules. A reader that may make every
 * write there (and the host, and every module while the permission system is off) gets each method running on the
 * object itself.
 * @param {object|null} inner - The node's wrapper, or null for a view of something else.
 * @param {object} reader - Who reads it.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member read.
 * @returns {*} The member, or {@link NODE_MEMBER} when the node's own answer stands.
 * @private
 *
 * @example
 * // single/dmap.mjs: export default new Map([["one", { n: 1 }]]);
 * self.single.dmap.get("one").n = 5; // LOOSE_SET_NOT_OWNED, as self.owner.dmap.get("one").n = 5 is
 */
function selfDataMember(inner, reader, slothlet, prop) {
	if (inner === null || reader === HOST_READER || prop === "constructor") return NODE_MEMBER;
	const impl = inner.____slothletInternal.impl;
	if (!holdsDataKind(impl) || !isEngineMember(impl, prop)) return NODE_MEMBER;
	const view = selfDataView(impl, reader, slothlet, apiPathParts(inner));
	// A reader handed the object itself gets the node's answer, the object's own member (see frontedDataMember).
	return view !== impl ? Reflect.get(view, prop, view) : NODE_MEMBER;
}

/**
 * Whether `value` holds `fn` as a member — its own, or inherited, as a method, a getter, or a setter.
 * @param {object|Function} value - The value.
 * @param {Function} fn - The function.
 * @returns {boolean} Whether `fn` is one of its members.
 * @private
 */
function holdsMember(value, fn) {
	if (WeakMapMethods.get(MEMBER_HOLDERS, fn) == null ? undefined : WeakSetMethods.has(WeakMapMethods.get(MEMBER_HOLDERS, fn), value))
		return true;
	for (
		let proto = value;
		proto !== null && (typeof proto === "object" || typeof proto === "function");
		proto = Reflect.getPrototypeOf(proto)
	) {
		for (let ofIndex = 0, ofList = Reflect.ownKeys(proto); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(proto, key);
			if (descriptor && (descriptor.value === fn || descriptor.get === fn || descriptor.set === fn)) {
				if (!WeakMapMethods.has(MEMBER_HOLDERS, fn)) WeakMapMethods.set(MEMBER_HOLDERS, fn, new WeakSet());
				WeakSetMethods.add(WeakMapMethods.get(MEMBER_HOLDERS, fn), value);
				return true;
			}
		}
	}
	return false;
}

/**
 * Hand out a plain value reached through a node `self` handed out — a class's `prototype`, a method of it,
 * the constructor behind it, what those hold in turn — as a view held to the rule of the api path it was
 * reached at (#625).
 *
 * Such a value is no node of its own, but it is part of the node it was reached through: changing a class's
 * prototype changes what every instance of it does, the host's included. So a change made through the view —
 * an assignment, a definition, or a deletion of a member, a change to its prototype or extensibility — is held
 * to the ownership and write rules at that path, at any depth, exactly as a change to a member of the node
 * itself: refused for a module that does not own the path, and, made later from outside any call, held to
 * the module that read it. Reads, calls, `new`, and use as a prototype (`class extends`) behave as on the value
 * itself; a call runs on the value itself, and what it returns is handed back as it is: an instance a module
 * returns is data it chose to share (#597). A write landing on an object that only inherits from the view
 * (a subclass instance) is that object's own and is left to plain JS. The view stands in for the value it
 * views: stored into the api, the value itself is stored.
 *
 * The proxy's target is a shadow, never the value: what the view reports of a member the value holds fixed is
 * mirrored onto the shadow, so the view can hand that member out as a view too.
 *
 * A member read walking back into a value already on the walk is that value's view ({@link selfLap}), so a
 * cycle closes on the views (#688).
 *
 * @param {object|Function} value - The plain value.
 * @param {object} reader - Who read it.
 * @param {object} slothlet - Instance the api belongs to.
 * @param {string[]} parts - The api path the value was reached at.
 * @param {object} [through] - Record of the member or data view it was read through, if any.
 * @returns {object|Function} The view.
 * @private
 */
function selfMemberView(value, reader, slothlet, parts, through) {
	// The host owns the whole tree: it is handed the value itself.
	if (reader === HOST_READER) return value;
	let byReader = WeakMapMethods.get(SELF_MEMBER_VIEW_CACHE, value);
	if (!byReader) {
		byReader = new WeakMap();
		WeakMapMethods.set(SELF_MEMBER_VIEW_CACHE, value, byReader);
	}
	let byPath = WeakMapMethods.get(byReader, reader);
	if (!byPath) {
		byPath = new Map();
		WeakMapMethods.set(byReader, reader, byPath);
	}
	// A prototype's handle with no path of its own (see prototypeHandleFor) is kept apart from every path.
	const pathKey = parts === null ? "\u0000every site" : ArrayMethods.join(parts, ".");
	const cached = MapMethods.get(byPath, pathKey);
	if (cached) return cached;

	const raw = value;
	// A prototype's handle is no one's in particular: each access through it is decided for whoever makes it.
	const handle = reader === PROTOTYPE_HANDLE_READER;
	const who = handle ? () => selfReader(slothlet) : () => reader;
	// The paths a change through the view is decided at: its own, or, for a handle with none of its own, every path the
	// prototype is known at.
	const siteParts = () => {
		if (parts !== null) return [parts];
		const known = knownPrototype(slothlet, raw);
		const found = known === undefined ? [] : mapList(known.sites, (site) => site.parts);
		return found.length === 0 ? [[]] : found;
	};
	const baseParts = () => {
		if (parts !== null) return parts;
		return classSiteOf(slothlet, raw)?.parts ?? siteParts()[0];
	};
	const record = {
		value: raw,
		reader,
		slothlet,
		parts: parts ?? [],
		view: null,
		parent: through === undefined ? null : new WeakRef(through)
	};
	// The view's own record, reachable where the handler's local `record` names the receiver's instead (see the `apply`
	// trap's listener-table answer, #700).
	const viewRecord = record;
	// A shadow of the same kind, so the view calls, constructs, and answers `Array.isArray` as the value does,
	// and carries no fixed member the value lacks.
	let shadow;
	if (Arrays.isArray(raw)) shadow = [];
	else if (typeof raw !== "function") shadow = {};
	else if (!isConstructor(raw)) shadow = () => {};
	else if (hasOwn(raw, "prototype")) shadow = function () {};
	else shadow = FunctionMethods.bind(function () {}, null);

	const member = (prop, child) => {
		const childParts = typeof prop === "string" ? concatLists(baseParts(), [prop]) : baseParts();
		if (!handle) return selfMemberOf(child, reader, slothlet, childParts, prop, record);
		const accessor = who();
		// The prototype's `constructor` is the class's node at the path the handle is reached at (`Alias.prototype` hands
		// back `Alias`), and the host reads any other function an api node stands for as that node, as it reads the node.
		if (typeof child === "function") {
			let fronting;
			const own = baseParts();
			if (prop === "constructor" && own.length > 1 && own[own.length - 1] === "prototype") {
				const classNode = nodeAtPath(slothlet, ArrayMethods.join(copyList(own, 0, own.length - 1), "."));
				if (classNode !== null && functionOf(classNode.____slothletInternal.impl) === child)
					fronting = classNode.____slothletInternal.proxy;
			}
			if (fronting === undefined && accessor === HOST_READER) fronting = frontingNode(slothlet, child);
			// A class no node stands for, reached as this prototype's `constructor`, is one view of it shared as the handle
			// is, whose `prototype` is the handle: `instanceof` against it holds for whatever reports the handle.
			if (
				fronting === undefined &&
				prop === "constructor" &&
				Reflect.getOwnPropertyDescriptor(child, "prototype")?.value === raw &&
				frontingNode(slothlet, child) === undefined
			)
				return selfMemberView(child, PROTOTYPE_HANDLE_READER, slothlet, childParts);
			if (fronting !== undefined) {
				if (accessor === HOST_READER || fronting === slothlet.boundApi) return fronting;
				// Bound to the module reading as a read of that node through `self` is (see functionNodeFor).
				const permissionManager = slothlet.handlers?.permissionManager;
				const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
				const bound =
					permissionManager?.isEnabled() && permissionManager.isCaptureEnabled?.() !== false && identity?.currentWrapper
						? capturedView(fronting, identity.currentWrapper, true, identity.ceiling ?? null)
						: fronting;
				return selfView(bound, accessor);
			}
		}
		// A class's own prototype read off a shared view of the class is its handle.
		if (prop === "prototype" && typeof raw === "function" && child !== null && typeof child === "object") {
			const prototypeHandle = prototypeHandleOf(slothlet, child);
			if (prototypeHandle !== child) return prototypeHandle;
		}
		return selfMemberOf(child, accessor, slothlet, childParts, prop);
	};
	const shownDescriptor = (prop, descriptor) =>
		"value" in descriptor
			? { __proto__: null, ...descriptor, value: member(prop, descriptor.value) }
			: { __proto__: null, ...descriptor, get: member(prop, descriptor.get), set: member(prop, descriptor.set) };
	// A handle's shadow is every reader's, and a closed one must describe each member as it holds it, so a private member
	// a handle holds fixed holds a stand-in for its value, every use of which is checked as reading the member is: the
	// description can go to anyone, and listing a closed prototype (`Object.keys`, `for…in`, `Object.isFrozen`, which read
	// each description) refuses no one. One stand-in per member and value, so a member is the same object each time.
	const privateName = (prop) => handle && typeof prop === "string" && StringMethods.charCodeAt(prop, 0) === 95;
	const standIns = new Map();
	const standIn = (prop, value) => {
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
		const known = MapMethods.get(standIns, prop);
		if (known !== undefined && known.value === value) return known.standIn;
		const made = checkedStandIn(() => refusePrivate(prop), value);
		MapMethods.set(standIns, prop, { value, standIn: made });
		return made;
	};
	const heldDescriptor = (prop, descriptor) => {
		if (!privateName(prop)) return shownDescriptor(prop, descriptor);
		return "value" in descriptor
			? { __proto__: null, ...descriptor, value: standIn(prop, descriptor.value) }
			: { __proto__: null, ...descriptor, get: standIn(prop, descriptor.get), set: standIn(prop, descriptor.set) };
	};
	// Whether a description of a member hands out nothing of its value: each value it holds is a stand-in, or absent.
	const standsIn = (held) => held === undefined || WeakMapMethods.has(PINNED_CODE_MEMBERS, held);
	const withholds = (descriptor) =>
		"value" in descriptor
			? WeakMapMethods.has(PINNED_CODE_MEMBERS, descriptor.value)
			: standsIn(descriptor.get) && standsIn(descriptor.set);
	// A member the value holds fixed is mirrored onto the shadow as the view reports it, and reported from there.
	const mirror = (prop) => {
		const descriptor = Reflect.getOwnPropertyDescriptor(raw, prop);
		if (!descriptor) {
			const stale = Reflect.getOwnPropertyDescriptor(shadow, prop);
			if (stale && stale.configurable) Reflect.deleteProperty(shadow, prop);
			return undefined;
		}
		const held = Reflect.getOwnPropertyDescriptor(shadow, prop);
		if (held && !held.configurable && "value" in held && !held.writable) return held;
		if (!descriptor.configurable || !Reflect.isExtensible(shadow)) {
			const fixed = heldDescriptor(prop, descriptor);
			Reflect.defineProperty(shadow, prop, fixed);
			return fixed;
		}
		return shownDescriptor(prop, descriptor);
	};
	// A value closed to extension is mirrored whole, the shadow closed with it, as the engine checks a proxy's
	// answers about a non-extensible target against that target.
	const mirrorClosed = () => {
		if (Reflect.isExtensible(raw)) return;
		for (let ofIndex = 0, ofList = Reflect.ownKeys(shadow); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (!hasOwn(raw, key)) Reflect.deleteProperty(shadow, key);
		}
		if (Reflect.isExtensible(shadow)) {
			const descriptors = Objects.getOwnPropertyDescriptors(raw);
			for (let ofIndex = 0, ofList = Reflect.ownKeys(descriptors); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				Reflect.defineProperty(shadow, key, heldDescriptor(key, descriptors[key]));
			}
			Reflect.setPrototypeOf(shadow, prototypeOf(false));
			Reflect.preventExtensions(shadow);
		} else {
			for (let ofIndex = 0, ofList = Reflect.ownKeys(raw); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				mirror(key);
			}
		}
	};
	// A private member a prototype holds belongs to the module owning the path the prototype is reached at, as one a node
	// holds does: privacy attaches to the member's name, not to the route. Module code privacy keeps it from is refused
	// reading it, describing it, and creating or changing it, with the error a read of it off the node gets, and is
	// listed none of it. A data value is held to that only while data reads are gated, as on a node. A member found only
	// on a prototype no module made (`Object.prototype`'s `__lookupGetter__`) is no module's, and the host and the owning
	// module's code reach every one, as does everyone while the permission system is off.
	const privateRefused = (prop, audit, writing = false) => {
		if (!handle || typeof prop !== "string" || StringMethods.charCodeAt(prop, 0) !== 95) return null;
		const permissionManager = slothlet.handlers?.permissionManager;
		if (!permissionManager?.isEnabled()) return null;
		const accessor = who();
		if (accessor === HOST_READER) return null;
		if (!accessor?.____slothletInternal) return "";
		if (!writing) {
			let holder = raw;
			for (let depth = 0; holder !== null && depth < 64 && !util.types.isProxy(holder) && !hasOwn(holder, prop); depth++)
				holder = Reflect.getPrototypeOf(holder);
			if (holder === null || util.types.isProxy(holder) || WeakSetMethods.has(INTRINSICS, engineOf(holder)) || isSharedValue(holder))
				return null;
			const descriptor = Reflect.getOwnPropertyDescriptor(holder, prop);
			if (!permissionManager.isReadGatingEnabled() && descriptor && "value" in descriptor && isTerminalData(descriptor.value)) return null;
		}
		const internal = accessor.____slothletInternal;
		const callerPath = String(internal.apiPath ?? "");
		const callerFile = internal.filePath ?? null;
		for (let ofIndex = 0, ofList = siteParts(); ofIndex < ofList.length; ofIndex++) {
			const holderParts = ofList[ofIndex];
			const holderPath = ArrayMethods.join(holderParts, ".");
			const holderFile = holderFilePath(slothlet, holderParts);
			const allowed = audit
				? permissionManager.enforceAccess(
						callerPath,
						holderPath === "" ? prop : `${holderPath}.${prop}`,
						callerFile,
						holderFile,
						null,
						null,
						{
							moduleCaller: true,
							heldMember: true
						}
					)
				: permissionManager.mayReachPrivate(callerPath, holderPath, callerFile, holderFile);
			if (!allowed) return callerPath;
		}
		return null;
	};
	const refusePrivate = (prop, writing = false) => {
		const callerPath = privateRefused(prop, true, writing);
		if (callerPath === null) return;
		throw new slothlet.SlothletError("PERMISSION_DENIED", {
			caller: callerPath,
			target: segmentsOf(`${ArrayMethods.join(baseParts(), ".")}.${prop}`)
		});
	};
	// A private member left out of what the handle lists, describes and reports holding, for code privacy keeps it from:
	// one the prototype holds open, so the engine's checks of a proxy's answers against its target allow leaving it out.
	// One it holds fixed, or on a closed prototype, has to be listed and reported held (proxy invariants): it is described
	// holding a stand-in for its value (heldDescriptor), and reading it is refused.
	const privateHidden = (prop) => {
		if (privateRefused(prop, false) === null) return false;
		const descriptor = Reflect.getOwnPropertyDescriptor(raw, prop);
		return !descriptor || (descriptor.configurable && Reflect.isExtensible(raw));
	};
	const assertWrite = (prop) => {
		const accessor = who();
		for (let ofIndex = 0, ofList = siteParts(); ofIndex < ofList.length; ofIndex++) {
			const target = typeof prop === "string" ? concatLists(ofList[ofIndex], [prop]) : ofList[ofIndex];
			// A handle is no one's in particular: a function another module handed over to run (a bound built-in) makes the
			// write for that module too, which has to be allowed it, as through a view the module held.
			if (handle)
				for (let actIndex = 0; actIndex < ACTING_FOR.length; actIndex++) {
					const actor = ACTING_FOR[actIndex];
					if (actor !== accessor && actor.____slothlet === slothlet) assertReaderWrite(slothlet, actor, accessor, target);
				}
			const writer = selfRootWriter(slothlet, accessor, target);
			// The view's reader first: the write goes through its view, so a refusal of its own is the answer, whatever the
			// module executing (one it handed a bound built-in to) may write.
			assertReaderWrite(slothlet, accessor, writer, target);
			if (writer !== null) slothlet.handlers.apiManager.assertOwnedWrite(target, writer);
		}
		refusePrivate(prop, true);
	};
	// The value's prototype as the reader is handed it, by `Object.getPrototypeOf` and through `__proto__` alike (#667):
	// a class's prototype a node of the instance fronts the class of is read through that node, as reading its
	// `prototype` is, so each prototype up a subclass's chain is checked against the class that owns it. Unchecked when
	// the view only mirrors it onto a closed shadow, whose answers are checked when they are asked for. Up a handle's
	// chain each prototype is its handle too.
	const prototypeOf = (check = true) => {
		const proto = Reflect.getPrototypeOf(raw);
		// A prototype made by no module (Node's `EventEmitter.prototype`) is the module's to no one, and is the object
		// itself, so `instanceof` against Node's own classes still holds.
		if (isSharedValue(proto)) return proto;
		const classNode = prototypeClassNode(slothlet, proto);
		if (classNode === undefined) {
			if (!handle) return member(null, proto);
			const shown = prototypeHandleAt(slothlet, proto, { parts: baseParts() });
			return check ? prototypeForHolder(slothlet, who(), shown) : shown;
		}
		if (check) {
			const accessor = who();
			return atClassSite(slothlet, accessor === HOST_READER ? classNode.prototype : selfView(classNode, accessor).prototype);
		}
		const classSite = prototypeSiteOf(resolveWrapper(classNode), "prototype");
		if (handle) return prototypeHandleAt(slothlet, proto, classSite);
		return selfMemberOf(proto, reader, slothlet, classSite.parts, "prototype");
	};
	// Once the instance has shut down, the view reads, lists, describes, calls and changes nothing for a module; a
	// handle tells a module's code from the host's by the code making the access.
	const refuseEnded = () => refuseEndedAccess(slothlet, reader);
	const assertLiveWrite = (prop) => {
		refuseEnded();
		assertWrite(prop);
	};
	// A brand call on a view of a built-in data object runs the language's member on the value, refused as the view's own
	// use is once the instance has ended, a method that changes it a write at the path.
	const brandRoute = !standsForData(raw)
		? null
		: () =>
				objectRoute({
					raw: () => raw,
					gate: (prop, access) => {
						refuseEnded();
						if (access !== "read" && access !== "arg0-read") assertWrite(null);
					}
				});
	// The view of the run's `self` at the member's path, while a full-isolation run is open and the code making the
	// access is a module's own running in it (#1271): the access is answered as one through `self` there is, so a write
	// the run's code makes through a member it captured before the run stays in the run, and a read answers the
	// instance as of the run's start. The path is the one the value was reached through, which a value a method or a
	// built-in handed out does not sit at, so only where the run's `self` there reads this very value (see runSelfAt).
	// Null for every other access, which keeps the view's own answer; null for a handle's, which decides each access for
	// whoever makes it at the time.
	const runServed = () => (handle || parts === null ? null : runSelfAt(slothlet, parts, raw));
	const viewHandler = {
		__proto__: null,
		get(_, prop, receiver) {
			refuseEnded();
			mirrorClosed();
			// An object's `__proto__` is its prototype, the same view `Object.getPrototypeOf` reports (#667).
			const engineProto = prop === "__proto__" && receiver === view && typeof raw !== "function" && readsEngineProto(raw);
			if (!engineProto) refusePrivate(prop);
			const held = Reflect.getOwnPropertyDescriptor(shadow, prop);
			if (held && !held.configurable && "value" in held && !held.writable) return held.value;
			if (engineProto) {
				if (Reflect.isExtensible(shadow)) return prototypeOf();
				prototypeOf();
				return Reflect.getPrototypeOf(shadow);
			}
			// The run's `self` answers for the code making the read, as one read through it there does (#1271): what it
			// hands back is handed out as the run reads it, the member's view included.
			if (receiver === view) {
				const at = runServed();
				if (at !== null) return runSelfDelegated(() => Reflect.get(at, prop, at));
			}
			return member(prop, Reflect.get(raw, prop, receiver === view ? raw : receiver));
		},
		getOwnPropertyDescriptor(_, prop) {
			refuseEnded();
			mirrorClosed();
			if (privateHidden(prop)) return undefined;
			const described = mirror(prop);
			// A fixed private member whose value no stand-in can hold (a primitive while data reads are gated) is described
			// as it is held, so describing it is refused as reading it is.
			if (described !== undefined && privateName(prop) && !withholds(described)) refusePrivate(prop);
			return described;
		},
		has(_, prop) {
			refuseEnded();
			mirrorClosed();
			if (privateHidden(prop)) return false;
			return Reflect.has(raw, prop);
		},
		ownKeys() {
			refuseEnded();
			mirrorClosed();
			if (!handle) return Reflect.ownKeys(raw);
			return filterList(Reflect.ownKeys(raw), (key) => !privateHidden(key));
		},
		getPrototypeOf() {
			refuseEnded();
			mirrorClosed();
			if (Reflect.isExtensible(shadow)) return prototypeOf();
			// A closed view reports what its shadow holds (proxy invariant), once the reader may have it.
			prototypeOf();
			return Reflect.getPrototypeOf(shadow);
		},
		isExtensible() {
			refuseEnded();
			mirrorClosed();
			return Reflect.isExtensible(shadow);
		},
		apply(_, thisArg, args) {
			refuseEnded();
			// The call runs on the value it was read from: a view of that value as `this` is the value, and a view of any
			// other value stays the view (#625), so a method cannot be pointed at another value to run on it as is.
			const record = WeakMapMethods.get(SELF_MEMBER_VIEWS, thisArg);
			// A method read through a stand-in of an object a module made (#726), or through the crossing view the reader
			// holds that object or stand-in through, belongs to it as well: a view of it runs the method on the object, as
			// the stand-in and the crossing view do (#1122).
			const behind = record ? (WeakMapMethods.get(CROSSINGS, record.value)?.original ?? record.value) : undefined;
			const method = record ? (WeakMapMethods.get(CROSSINGS, raw)?.original ?? raw) : undefined;
			const holder = record ? methodHolderOf(method) : undefined;
			const receiver =
				record &&
				((holder !== undefined && holder === behind) ||
					holdsMember(record.value, raw) ||
					(behind !== record.value && method !== raw && holdsMember(behind, method)))
					? record.value
					: thisArg;
			const result = Reflect.apply(raw, receiver, args);
			// A method returning `this` returns what it was called on: the reader's view of it (#1122).
			if (
				receiver !== thisArg &&
				result !== null &&
				(result === receiver || (WeakMapMethods.get(CROSSINGS, result)?.original ?? result) === behind)
			)
				return thisArg;
			// What an emitter's listener-table readers hand back is held to the rules as its code members are (#700).
			const answered = emitterListenerAnswer(viewRecord, receiver, result);
			if (answered !== result) return answered;
			return selfViewResult(result, who());
		},
		construct(_, args, newTarget) {
			refuseEnded();
			return Reflect.construct(raw, args, newTarget === view ? raw : newTarget);
		},
		set(_, prop, written, receiver) {
			refuseEnded();
			// A write reaching the view from an object that inherits from it lands on that object, as plain JS has it.
			if (receiver !== view) return Reflect.set(raw, prop, written, receiver);
			assertWrite(prop);
			// The run's `self` at the member's path answers for the code making the write, as one write through it there
			// does (#1271): the run checks it and keeps it, and the instance is left as it was.
			const at = runServed();
			if (at !== null) return runSelfDelegated(() => Reflect.set(at, prop, unwrapSelfView(written), at));
			const done = Reflect.set(raw, prop, unwrapSelfView(written));
			if (done) mirror(prop);
			return done;
		},
		...selfViewWriteTraps(raw, shadow, assertLiveWrite, mirror, mirrorClosed, runServed, runSelfDelegated)
	};
	const view = brandRoute === null ? new NativeProxy(shadow, viewHandler) : enrollFront(shadow, viewHandler, brandRoute);
	record.view = view;
	// A handle's privacy is decided for an instance's reads of what it inherits, too ({@link inheritedPrivate}).
	if (handle) {
		record.refusePrivate = refusePrivate;
		// A member an instance only inherits is no own member of the instance, so it can always be left out.
		record.privateHidden = (prop) => privateRefused(prop, false) !== null;
	}
	MapMethods.set(byPath, pathKey, view);
	WeakMapMethods.set(SELF_MEMBER_VIEWS, view, record);
	return view;
}

/**
 * The source file of the node nearest above or at an api path: the file of the node a value at that path (a class's
 * prototype) is beneath.
 * @param {object} slothlet - The instance.
 * @param {string[]} parts - The api path.
 * @returns {string|null} The file, or null when no node is found.
 * @private
 */
function holderFilePath(slothlet, parts) {
	for (let count = parts.length; count > 0; count--) {
		const node = nodeAtPath(slothlet, ArrayMethods.join(copyList(parts, 0, count), "."));
		if (node !== null) return node.____slothletInternal.filePath ?? null;
	}
	return null;
}

/**
 * `instanceof` against a callable node's view: whether `instance` inherits from the node's `prototype`, also
 * through the member view a reader got of that prototype (`class extends` a node's view makes one).
 *
 * @param {object} prototype - The node's own `prototype`.
 * @param {*} instance - The value tested.
 * @returns {boolean} Whether `instance` inherits from it.
 * @private
 */
function selfHasInstance(prototype, instance) {
	if (instance === null || (typeof instance !== "object" && typeof instance !== "function")) return false;
	// A node fronting an instance of a class a node fronts is tested as the instance it fronts (#667): the walk compares
	// prototypes by identity and runs none of the module's code, so a module the class's prototype is withheld from still
	// gets the answer `instanceof` gives on the plain instance, as it does testing against the class (see
	// hasInstanceOf).
	let behind = instance;
	while (WeakMapMethods.has(SELF_VIEW_NODES, behind) || WeakMapMethods.has(capturedViewTargets, behind))
		behind = WeakMapMethods.get(SELF_VIEW_NODES, behind) ?? WeakMapMethods.get(capturedViewTargets, behind);
	const instanceNode = resolveWrapper(behind);
	if (instanceNode && instanceNode.___instanceClassFront() !== null) instance = instanceNode.____slothletInternal.impl;
	// The class's prototype may be handed to the reader as a view or as the object itself (#667): compared as what it stands for.
	prototype = behindMemberView(prototype);
	for (let proto = Reflect.getPrototypeOf(instance); proto !== null; proto = Reflect.getPrototypeOf(proto)) {
		if (behindMemberView(proto) === prototype) return true;
	}
	return false;
}

/**
 * A view handed to another reader: that reader's view of the same node. Anything that is not a view is
 * returned as is.
 *
 * @param {*} value - A receiver.
 * @param {object} reader - The reader it is handed to.
 * @returns {*} The reader's view, or `value`.
 * @private
 */
function selfViewFor(value, reader) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	return WeakMapMethods.has(SELF_VIEW_NODES, value) ? selfView(value, reader) : value;
}

/**
 * Hand out a node of the api reached through `self` as a view that keeps who read it (#625).
 *
 * `self.X = …` with no module executing is refused (`CONTEXT_NOT_ACTIVE_SELF`): nobody is there to
 * own the write. A node a module took through `self` and wrote into later from outside any call would
 * otherwise reach the node with no caller, which is the host's standing. So a write through the view made
 * with no module executing (outside a `run()` / `scope()` the host opened) is held to the module that read
 * the node: it goes through when that module owns the node's path, and is refused when it does not. A
 * module's own node therefore stays writable from a callback it hands the host, and the host can write
 * through a node a module handed back from its own subtree; another module's node cannot be written that
 * way. While a module is executing the write reaches the node, whose own rule then applies.
 *
 * The view reads, calls, and enumerates as the node does. What it hands back of the node — a member read,
 * a property descriptor's value, what a method returns — comes back as a view for the same reader, also a
 * view another reader handed back (a module returning its own node). A method called through it runs as
 * its own module: called on the node it was read from, it gets that module's view of the node as its
 * receiver, the one it reads through `self` itself, so it can keep its receiver and write its own node
 * later. A receiver supplied for another node and every argument reach it as the caller passed them, so a
 * node lent to it, even one of its own module's, stays held to the caller. A class instance or EventEmitter a method gets as
 * its receiver (#590, #340) comes back as a view of the node it was called on. The same node reached
 * through the host's `api` is not a view and is not affected. One view per node and reader, so a module
 * comparing what it read twice sees the same object. A node inside a plain object or array a module
 * returns is handed over as it is: the module chose to share it.
 *
 * @param {*} node - Value read through `self`.
 * @param {object} [reader] - Who read it; the code executing now when omitted.
 * @param {object|null} [from=null] - The module handing the value on, when one is.
 * @param {object|null} [access=null] - The read of `self` this is part of, when who is making it was resolved already
 *   (see `resolvedAccess` in `helpers/access-record`); used only to tell the reader, within this call.
 * @returns {*} A view of an api node, or `node` unchanged.
 * @internal
 *
 * @example
 * const ops = self.callee.ops; // a view of api.callee.ops
 * ops.note = "x"; // inside a call: the node's own ownership rule decides
 */
function selfView(node, reader, from = null, access = null) {
	if (node === null || (typeof node !== "object" && typeof node !== "function")) return node;
	// A prototype's handle is the same object to every reader, as a node is: each access through it is decided for whoever
	// makes it.
	const memberRecord = WeakMapMethods.get(SELF_MEMBER_VIEWS, node);
	if (memberRecord?.reader === PROTOTYPE_HANDLE_READER)
		return prototypeForHolder(memberRecord.slothlet, reader ?? selfReader(memberRecord.slothlet, access), node);
	// A prototype of a module's a module held as itself and handed on reaches the reader as reading it at its path would
	// (#667): its handle. One handed out for a holder not known yet (a view deciding each write when it is
	// made) is decided now for the reader it reaches.
	const handed = memberRecord === undefined ? node : memberRecord.reader === SEALED_SHELL_READER ? memberRecord.value : undefined;
	// One handed out before anything read it is known by its class's names (see knownPrototype).
	const handedPrototype =
		handed === undefined
			? undefined
			: memberRecord === undefined
				? WeakMapMethods.get(PROTOTYPE_PATHS, handed)
				: knownPrototype(memberRecord.slothlet, handed);
	if (handedPrototype !== undefined) return prototypeHandedTo(handed, reader ?? selfReader(handedPrototype.slothlet, access));
	// A member view handed to another reader is that reader's view of the same value at the same path.
	if (memberRecord) {
		if (reader === undefined || reader === memberRecord.reader) return node;
		return selfMemberView(memberRecord.value, reader, memberRecord.slothlet, memberRecord.parts);
	}
	// A view already keeps its reader. Handed to another reader, it is that reader's view of the same node.
	if (WeakMapMethods.has(SELF_VIEW_NODES, node)) {
		if (reader === undefined) return node;
		node = WeakMapMethods.get(SELF_VIEW_NODES, node);
	}
	// A view that only holds changes to its reader stands for the node behind it.
	if (WeakSetMethods.has(GUARD_VIEWS, node)) node = WeakMapMethods.get(capturedViewTargets, node);
	// A live-identity instance a method got as its receiver stands for the node it was called on.
	// The async runtime hands such a value back in a context-preserving Proxy: the same value.
	node = WeakMapMethods.get(SELF_INSTANCE_NODES, runtime_unwrapClassInstance(node)) ?? node;
	// A version dispatcher is no node of its own: it routes every access to the versioned node it resolves to.
	const dispatch = versionDispatcherRecord(node);
	const inner = dispatch ? null : (resolveWrapper(node) ?? WeakMapMethods.get(capturedViewChildren, node) ?? null);
	// Any other value another module hands on reaches the reader through the class prototype guard.
	if (inner === null && dispatch === null) {
		if (reader === undefined && from?.____slothlet) reader = selfReader(from.____slothlet, access);
		if (from === null) {
			// Handed on by no known module (the host's own value in a hook's arguments, say), it is handed on as it is,
			// unless a module's call returned it to the host.
			from = hostHandedOf(node) ?? null;
			if (from === null && !WeakMapMethods.has(CROSSINGS, node)) return node;
		}
		return crossTo(node, reader, null, from);
	}
	const slothlet = dispatch ? dispatch.slothlet : inner.____slothlet;
	if (reader === undefined) reader = selfReader(slothlet, access);
	let byReader = WeakMapMethods.get(SELF_VIEWS, node);
	if (!byReader) {
		byReader = new WeakMap();
		WeakMapMethods.set(SELF_VIEWS, node, byReader);
	}
	const cached = WeakMapMethods.get(byReader, reader);
	if (cached) return cached;

	// A write made with no standing of its own is the reader's: it goes through only under a path the
	// reader owns. The host owns the whole tree; code that could not be attributed owns none of it.
	// Through a dispatcher, the write lands on the versioned node it resolves to now: that path decides.
	const refuseWithoutStanding = (prop) =>
		refuseWriteWithoutStanding(slothlet, dispatch ? resolveWrapper(dispatch.resolve()) : inner, reader, prop);
	// A change this view lets through is made on the node as decided here, never decided again by a view under it.
	const vouched = (change) => {
		const previous = VOUCHED_CHANGE;
		const previousReader = VOUCHED_READER;
		VOUCHED_CHANGE = node;
		VOUCHED_READER = reader;
		try {
			return change();
		} finally {
			VOUCHED_CHANGE = previous;
			VOUCHED_READER = previousReader;
		}
	};
	// What a dispatcher hands back of its own — `valueOf()`, its inspect function — is no node, but answers
	// with the dispatcher or the versioned node: what it returns is viewed for the reader, and so is the node
	// its inspect function passes to the `inspect` it is given.
	const dispatcherFunction = (prop, fn) =>
		function slothlet_selfDispatcherMember(...args) {
			if (prop === INSPECT_CUSTOM && typeof args[2] === "function") {
				const inspectFn = args[2];
				args[2] = (value, options) => inspectFn(selfView(value, reader), options);
			}
			return selfViewResult(Reflect.apply(fn, this === view ? node : this, args), reader);
		};
	// The api path of a member of the node: through a dispatcher, of the versioned node it resolves to now.
	const memberParts = (prop) => {
		const owner = dispatch ? resolveWrapper(dispatch.resolve()) : inner;
		// A dispatcher hands out a member only of the node it has just resolved to, so it resolves to one here too;
		// the empty path is the defensive answer should it not, owned only by who owns the whole tree.
		/* v8 ignore next */
		const parts = owner ? filterList(splitText(String(owner.____slothletInternal.apiPath), "."), Boolean) : [];
		if (typeof prop === "string") listPush(parts, prop);
		return parts;
	};
	const viewMember = (prop, value) => {
		// A node is viewed as one, including the captured view a dispatcher hands a module in lazy mode for a node
		// not loaded yet; only what the dispatcher answers itself is its own function.
		if (
			dispatch &&
			typeof value === "function" &&
			resolveWrapper(value) === null &&
			!WeakMapMethods.has(capturedViewChildren, value) &&
			!WeakMapMethods.has(SELF_VIEW_NODES, value)
		) {
			return dispatcherFunction(prop, value);
		}
		// A prototype of the module's is its handle, the same to every reader (#667). A class's `prototype` is the handle at
		// the path it is read at now, whichever name the class was read under first; an instance's prototype, the handle its
		// class's `prototype` is.
		const prototype = behindMemberView(value);
		if (prop === "prototype" && WeakMapMethods.has(PROTOTYPE_PATHS, prototype)) {
			const parts = memberParts(prop);
			if (readerHoldsPrototype(slothlet, reader, prototype, parts)) return prototype;
			return prototypeHandleAt(slothlet, prototype, { parts });
		}
		if (prop === null && WeakMapMethods.has(PROTOTYPE_PATHS, prototype))
			return prototypeForHolder(slothlet, reader, prototypeHandleOf(slothlet, prototype));
		// A plain value the node holds (a class's prototype, a method of it) is held to the node's path (#625).
		return selfMemberOf(value, reader, slothlet, memberParts(prop), prop);
	};
	// `instanceof` against the view reads its `prototype`, which is handed out as a member view: it tests the
	// node's own prototype, as `instanceof` against the node does.
	let hasInstance = null;
	// A member the node holds read-only and non-configurable must be reported as it is (proxy invariant).
	const isFixed = (descriptor) => descriptor && "value" in descriptor && !descriptor.configurable && !descriptor.writable;
	// A member the node holds fixed is handed out as the node holds it, and so with no view of this one to hold a
	// change made through it to the reader. A module's view of a node no captured view stands for (capture off, a
	// top-level node) therefore works through a view of the node that only holds such changes to the reader, and
	// holds what the node holds fixed as views of the same kind ({@link capturedView}). That view is built
	// whether or not permissions are on, since it is cached for the reader: it asks whether the ownership rule
	// applies at each change, so with no permissions it holds nothing, and a view built then still holds a change
	// once the permission system is enabled.
	const held = node;
	if (inner && reader !== HOST_READER && !WeakMapMethods.has(capturedViewShadows, node)) {
		// A top-level node a module reads is held to that module: kept and used later, from outside any call (the host
		// calling a function the module left behind), each read and call through it has to be the module's to make as
		// well as whoever runs it (#597).
		const holds =
			reader !== UNATTRIBUTED_READER &&
			WeakSetMethods.has(trustedRootOwn.genuineWrappers, reader) &&
			slothlet.handlers?.permissionManager?.isCaptureEnabled?.() !== false;
		node = capturedView(node, reader, holds && "held");
	}
	// The prototype an instance of a class of the module's reports (#667) is that class's, read as the reader reads the
	// class's `prototype` through the node standing for it (see instanceClassFront): the same view that read gives,
	// checked the same way. Null for any other prototype.
	const classPrototype = (prototype) => {
		const classNode = inner ? inner.___instanceClassFront() : null;
		if (classNode === null || classNode === undefined) return null;
		// The class was found by descriptors (see heldInstanceClass): a `constructor` accessor of the module's is
		// never run to compare it.
		if (prototype !== Reflect.getPrototypeOf(inner.____slothletInternal.impl)) return null;
		return atClassSite(slothlet, selfView(classNode, reader).prototype);
	};
	// The prototype the node reports, as the reader is handed it, by `Object.getPrototypeOf` and through `__proto__`
	// alike (#667): a node (a class's base class) as its view, a class's prototype as its class's node hands it out, and
	// the own prototype of an instance whose class cannot be told as a member view held to the instance's path. An
	// emitter's own prototype is held to that path too for a reader not owning it, whoever is running now, and a view the
	// node already made for who is running stands. Any other prototype, or the stand-in for one withheld, is handed out
	// as the node reports it.
	const shownPrototype = (prototype) => {
		if (prototype === null || (typeof prototype !== "object" && typeof prototype !== "function")) return prototype;
		if (resolveWrapper(prototype) !== null || WeakMapMethods.has(capturedViewChildren, prototype)) return selfView(prototype, reader);
		const heldEmitterPrototype = inner ? emitterOwnPrototype(inner) : undefined;
		if (heldEmitterPrototype !== undefined) {
			// A closed node's answer is fixed, per reader, on what this view stands over.
			if (!Reflect.isExtensible(node) && behindMemberView(prototype) === heldEmitterPrototype) return Reflect.getPrototypeOf(node);
			if (prototype === heldEmitterPrototype) return prototypeForHolder(slothlet, reader, inner.___emitterPrototypeHandle(prototype));
			if (behindMemberView(prototype) === heldEmitterPrototype) return prototype;
		}
		// A closed node holding a class instance fixes its prototype per reader too, on every path (#725).
		if (inner && !Reflect.isExtensible(node) && behindMemberView(prototype) === inner.___instancePrototypeSite()?.prototype)
			return Reflect.getPrototypeOf(node);
		const shown = classPrototype(prototype);
		if (shown !== null) return shown;
		if (inner && prototype === inner.___unclassedInstancePrototype()) return viewMember(null, prototype);
		return prototype;
	};
	// What a read of a member hands out, the read and the description that follows it made as one access.
	// A read handed a receiver of its own (#1278), an object that inherits from the view, reads the member as the
	// language reads it from a prototype: a getter runs with that object as `this`. What the getter answers with is
	// handed out as any member read is, except the receiver itself, which is the reader's own object.
	const readMember = (prop, access, receiver = node) => {
		const value = readWithAccess(access, node, node, prop, receiver);
		if (receiver !== node && (value === receiver || prop === "__proto__")) return value;
		// `__proto__` answering the prototype the node reports is handed out as `Object.getPrototypeOf` hands it out (see the
		// getPrototypeOf trap below), whatever kind of object the prototype is (#1125). One the node holds as a member of
		// its own is read as any member.
		if (
			prop === "__proto__" &&
			value !== null &&
			typeof value === "object" &&
			!hasOwn(node, prop) &&
			value === Reflect.getPrototypeOf(node)
		)
			return Reflect.isExtensible(node) ? shownPrototype(value) : value;
		// The language's own member of the data object the node holds is handed out as the object's view hands it, once
		// the node's own read of it has been made (and checked).
		const dataMember = selfDataMember(inner, reader, slothlet, prop);
		if (dataMember !== NODE_MEMBER) return dataMember;
		// A class instance's `__proto__` is its prototype, the same view `Object.getPrototypeOf` reports (#667).
		if (prop === "__proto__" && typeof node !== "function" && value !== null && typeof value === "object" && !hasOwn(node, prop)) {
			const impl = inner?.____slothletInternal.impl;
			if (impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && isClassInstance(impl) && readsEngineProto(impl))
				return shownPrototype(value);
		}
		// A node whose prototype is its own record's answers `__proto__` with what it reports, as it is handed out.
		if (prop === "__proto__" && value !== null && typeof value === "object" && inner && !hasOwn(node, prop)) {
			if (ownsPrototype(inner) && value === Reflect.getPrototypeOf(node)) return value;
		}
		if (prop === Symbol.hasInstance && value === undefined && typeof node === "function") {
			hasInstance ??= (instance) => selfHasInstance(Reflect.get(node, "prototype"), instance);
			return hasInstance;
		}
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
		if (isFixed(describeWithAccess(access, node, node, prop))) return value;
		return viewMember(prop, value);
	};
	// A view over a captured view stands over that view's shadow, which holds what the captured view has reported
	// fixed: the engine checks this view's answers against it, never by asking the captured view again, which
	// refuses a fixed member its reader may not read. Every trap works on the node itself (#625, #655).
	// Once the instance has shut down, the view reads, lists, describes, calls and changes nothing for a module.
	const refuseEnded = () => refuseEndedAccess(slothlet, reader);
	// A brand call on the view is the member read the view makes (the node's own read, gated for the reader), then the
	// language's member as the reader is handed it (see selfDataMember): run on the object for a reader that may change
	// it, through the reader's data view otherwise.
	const brandMember = (prop, run) => {
		refuseEnded();
		if (inner === null) return UNHANDLED;
		readWithAccess(null, node, node, prop, node);
		const impl = inner.____slothletInternal.impl;
		if (!holdsDataKind(impl)) return UNHANDLED;
		const dataView = reader === HOST_READER ? impl : selfDataView(impl, reader, slothlet, apiPathParts(inner));
		return run(impl, dataView === impl ? null : WeakMapMethods.get(DATA_VIEW_ROUTES, dataView));
	};
	// Through a version dispatcher, a brand call is the reader's view of the versioned node the dispatcher resolves to
	// now, as every other access through it is.
	const brandRoute = () =>
		dispatch !== null
			? {
					forward: () => {
						refuseEnded();
						const resolved = dispatch.resolve();
						return resolved === null || resolved === undefined ? undefined : selfView(resolved, reader);
					}
				}
			: {
					kind: () => registryKind(inner?.____slothletInternal.impl),
					method: (prop, fn, access) => {
						const answer = brandMember(prop, (impl, dataRoute) =>
							dataRoute
								? dataRoute.method(prop, fn, access)
								: function (...args) {
										if (anyRunOpen()) snapshotBarrier(inner);
										return Reflect.apply(fn, impl, args);
									}
						);
						return answer === UNHANDLED ? undefined : answer;
					},
					getter: (prop, get, access) =>
						brandMember(prop, (impl, dataRoute) => (dataRoute ? dataRoute.getter(prop, get, access) : Reflect.apply(get, impl, []))),
					// A typed array or `DataView` built over the buffer the node holds: as the reader's data view builds it (a held
					// view for a reader that may not write the buffer, D1), the language's construct for one that may.
					construct: (name, args, newTarget) => {
						refuseEnded();
						if (inner === null) return UNHANDLED;
						const impl = inner.____slothletInternal.impl;
						const native = viewConstructor(name);
						if (native === undefined || !isBufferKind(registryKind(impl))) return UNHANDLED;
						const dataView = reader === HOST_READER ? impl : selfDataView(impl, reader, slothlet, apiPathParts(inner));
						const dataRoute = dataView === impl ? undefined : WeakMapMethods.get(DATA_VIEW_ROUTES, dataView);
						if (dataRoute !== undefined) return dataRoute.construct(name, args, newTarget);
						return Reflect.construct(native, withReceiver(args, impl), newTarget);
					},
					// A static whose receiver is argument 0 (`Atomics.*`): the read of the element it names, then as a method.
					static: (entry, args) =>
						brandMember(elementKey(args[1]) ?? entry.prop, (impl, dataRoute) => {
							if (dataRoute) return dataRoute.static(entry, args);
							if (entry.access !== "arg0-read" && anyRunOpen()) snapshotBarrier(inner);
							return Reflect.apply(entry.fn, undefined, withReceiver(args, impl));
						})
				};
	// The view of the run's `self` at the node's path, while a full-isolation run is open and the code making the access
	// is a module's own running in it (#1271): the access is answered as one through `self` there is, so a write the
	// run's code makes through a node it captured before the run stays in the run, and a read answers the instance as of
	// the run's start. Null for every other access, which keeps the view's own answer: for the host's code, whose change
	// through `api` in a run reaches the instance (#1111), and for a dispatcher's view, which resolves to the node it
	// answers for on each access.
	const runServed = () => (inner === null || dispatch !== null || reader === HOST_READER ? null : runSelfAt(slothlet, servedParts()));
	// The api path the view stands at: the node's own, or for a stand-in kept from before its folder loaded, the wrapper
	// it waits for and the chain read below it (`data.obj2` for `self.data.obj2` read in lazy mode before `data` loaded),
	// so the access is answered at the member the stand-in stands for, not at the folder it waits on.
	const servedParts = () => {
		const chain = WeakMapMethods.get(WAITING_CHAINS, WeakMapMethods.get(capturedViewTargets, node) ?? node);
		return chain && chain.length > 0 ? concatLists(apiPathParts(inner), mapList(chain, String)) : apiPathParts(inner);
	};
	const view = enrollFront(
		WeakMapMethods.get(capturedViewShadows, node) ?? node,
		{
			get(_, prop, receiver) {
				refuseEnded();
				const at = runServed();
				if (at !== null) return runSelfDelegated(() => Reflect.get(at, prop, at));
				// The read, and the description of the member that follows it, are one access by the same code.
				const access = WeakMapMethods.has(capturedViewShadows, node) ? beginAccess() : null;
				try {
					return readMember(prop, access, receiver === view ? node : receiver);
				} finally {
					endAccess(access);
				}
			},
			getOwnPropertyDescriptor(_, prop) {
				refuseEnded();
				const descriptor = Reflect.getOwnPropertyDescriptor(node, prop);
				if (!descriptor || isFixed(descriptor)) return descriptor;
				if (!("value" in descriptor)) {
					// An accessor's functions are plain values the node holds; a fixed one is reported as it is. A node reports
					// its accessors configurable, and a node frozen through a view reports data members, so the suite has no
					// node that reports a fixed accessor; the guard keeps the proxy's answer valid if one ever does.
					/* v8 ignore if */
					if (!descriptor.configurable) return descriptor;
					return { __proto__: null, ...descriptor, get: viewMember(prop, descriptor.get), set: viewMember(prop, descriptor.set) };
				}
				return { __proto__: null, ...descriptor, value: viewMember(prop, descriptor.value) };
			},
			ownKeys(_) {
				refuseEnded();
				return Reflect.ownKeys(node);
			},
			// A call reaches the node as one made on it would. The method runs as its own module: called on the
			// node it was read from, it gets that module's view of the node as its receiver, the one it reads
			// through `self` itself. Any other receiver (`.call()` / `.apply()` onto some other node) and every
			// argument reach it exactly as the caller passed them, so a method that keeps or returns them hands
			// back what it was given, and nothing it is handed carries its module's standing. What it returns is
			// viewed for the reader that called it. Construction never sees the view as the new target.
			// While the permission system is on, what the call throws or rejects with reaches the reader as values crossing
			// between modules do (#667).
			apply(_, thisArg, args) {
				refuseEnded();
				const ownThis = inner && selfIsMethodNode(thisArg, inner) ? selfViewFor(thisArg, inner) : thisArg;
				let result;
				try {
					result = Reflect.apply(node, ownThis, args);
				} catch (error) {
					throw crossTo(error, reader, slothlet, inner);
				}
				return selfViewResult(result, reader, slothlet, inner);
			},
			construct(_, args, newTarget) {
				refuseEnded();
				// A class the reader constructs for is its own: what it makes the instance's prototype comes back as it is.
				if (newTarget !== view && WeakSetMethods.has(trustedRootOwn.genuineWrappers, reader)) {
					recordOrigin(newTarget, reader);
					const prototype = typeof newTarget === "function" ? Reflect.getOwnPropertyDescriptor(newTarget, "prototype")?.value : null;
					if (prototype !== null && typeof prototype === "object") recordOrigin(prototype, reader);
				}
				let made;
				try {
					made = Reflect.construct(node, args, newTarget === view ? held : newTarget);
				} catch (error) {
					throw crossTo(error, reader, slothlet, inner);
				}
				return crossTo(made, reader, slothlet, inner);
			},
			set(_, prop, value, receiver) {
				refuseEnded();
				// A write reaching the view from an object that inherits from it lands on that object, as plain JS has it
				// (#1278): the node is not what is written, so the reader needs no standing on it, and what is written is
				// stored as it was written. The node decides where the write lands (a setter it holds runs on the object): the
				// run's, where the run's `self` answers for the code making the write (#1271), so what the run defined decides.
				if (receiver !== view) {
					const inRun = runServed();
					if (inRun !== null) return runSelfDelegated(() => Reflect.set(inRun, prop, value, receiver));
					return Reflect.set(node, prop, value, receiver);
				}
				refuseWithoutStanding(prop);
				// The run's `self` at the node's path answers for the code making the write, as one write through it there
				// does (#1271): the run checks it and keeps it, and the instance is left as it was.
				const at = runServed();
				if (at !== null) return runSelfDelegated(() => Reflect.set(at, prop, unwrapSelfView(value), at));
				return vouched(() => Reflect.set(node, prop, unwrapSelfView(value)));
			},
			defineProperty(_, prop, descriptor) {
				refuseEnded();
				// A definition that changes nothing (freezing an already frozen node) is no write of the reader's (#667): it goes
				// on to the node, which decides whether it changes what the node holds.
				const behind = WeakMapMethods.get(capturedViewShadows, node) ?? node;
				if (Reflect.isExtensible(node) || !isUnchangingDefinition(behind, prop, descriptor)) refuseWithoutStanding(prop);
				if ("value" in descriptor) {
					// A value that stands for what a fixed member of the view holds (its own view, the value itself, or — in a
					// full-isolation run — the run's own copy of it) is a definition that changes nothing: it is defined with
					// what the view holds, which is what the engine checks the definition against. Any other
					// value is stored as the value itself, never as a view.
					const fixed = Reflect.getOwnPropertyDescriptor(behind, prop);
					if (fixed && !fixed.configurable && "value" in fixed && !fixed.writable && standsForSameValue(fixed.value, descriptor.value))
						descriptor = { __proto__: null, ...descriptor, value: fixed.value };
					else descriptor = { __proto__: null, ...descriptor, value: unwrapSelfView(descriptor.value) };
				}
				// The run's `self` at the node's path answers for the code making the definition, as one through it there
				// does (#1271): the run checks it and keeps it, and the instance is left as it was.
				const at = runServed();
				if (at !== null) return runSelfDelegated(() => Reflect.defineProperty(at, prop, descriptor));
				const defined = vouched(() => Reflect.defineProperty(node, prop, descriptor));
				// The engine now reads the node's descriptor to check the definition (freezing a node through its view
				// fixes each member): that read is no reader's, so the node answers it ungated.
				if (defined && inner && node === inner.____slothletInternal.proxy) PENDING_INVARIANT_READ = { wrapper: inner, prop };
				return defined;
			},
			deleteProperty(_, prop) {
				refuseEnded();
				refuseWithoutStanding(prop);
				// The run's `self` at the node's path answers for the code making the removal, as one through it there does
				// (#1271): the run checks it and keeps it, and the instance is left as it was.
				const at = runServed();
				if (at !== null) return runSelfDelegated(() => Reflect.deleteProperty(at, prop));
				return vouched(() => Reflect.deleteProperty(node, prop));
			},
			setPrototypeOf(_, proto) {
				refuseEnded();
				refuseWithoutStanding(null);
				// A closed node's prototype is reported as its own (proxy invariant), so only an open one answers as the run
				// reads it.
				const at = runServed();
				if (at !== null && Reflect.isExtensible(node)) return runSelfDelegated(() => Reflect.setPrototypeOf(at, proto));
				return vouched(() => Reflect.setPrototypeOf(node, proto));
			},
			preventExtensions(_) {
				refuseEnded();
				// Closing a node already closed is no write of the reader's (#667): the node answers it.
				if (Reflect.isExtensible(node)) refuseWithoutStanding(null);
				return vouched(() => Reflect.preventExtensions(node));
			},
			has(_, prop) {
				refuseEnded();
				return Reflect.has(node, prop);
			},
			getPrototypeOf(_) {
				refuseEnded();
				const prototype = Reflect.getPrototypeOf(node);
				// A closed node reports what its target holds (proxy invariant).
				if (prototype === null || !Reflect.isExtensible(node)) return prototype;
				return shownPrototype(prototype);
			},
			isExtensible(_) {
				refuseEnded();
				return Reflect.isExtensible(node);
			}
		},
		brandRoute
	);
	WeakMapMethods.set(byReader, reader, view);
	WeakMapMethods.set(SELF_VIEW_NODES, view, held);
	WeakMapMethods.set(SELF_VIEW_READERS, view, reader);
	// The framework treats the view as the node it stands for (metadata, hooks, permissions), and a view of a
	// dispatcher as a dispatcher.
	if (inner) registerProxy(view, inner);
	else markFrameworkInternal(view);
	return view;
}

/**
 * The instance each of the framework's own root members (the `slothlet` namespace, `shutdown`, `destroy`)
 * belongs to ({@link registerFrameworkMember}).
 * @type {WeakMap<object, object>}
 * @private
 */
const FRAMEWORK_MEMBERS = new WeakMap();

/**
 * The framework's own namespace (`self.slothlet`) and root functions (`self.shutdown`, `self.destroy`) as a
 * module reads them (#625).
 *
 * What they do depends on who calls: `diag.api()` hands module code a view of the api and the host the
 * api itself, `hook.on()` / `lifecycle.on()` register for the module calling or for the host. A function a
 * module read and kept, called later from outside any call, would run as the host. Through the view it runs
 * as the module that read it, and so does every other use of the view — a member read, a write — made with
 * no standing of its own. While a module executes, or while the host's own code runs inside a `run()` / `scope()`
 * it opened, the view behaves as the member itself; a module's code running in such a flow uses it as the reader
 * (see {@link selfWriteHasStanding}). The host is handed the member itself.
 *
 * A module never changes them (#625): they are shared by every module and the host, so an assignment,
 * definition, or deletion of a member at any depth, or a change to a member's prototype or extensibility
 * (freezing, sealing), meets the built-in write rules of the permission system (`slothlet.**:write` and the
 * like), which refuse it with `PERMISSION_DENIED` unless a host rule lifted them. A symbol key is held to the
 * same rules as a string key: a change under one meets the rules of the member it is made on.
 *
 * @param {*} member - A root member read through `self`.
 * @param {object} [reader] - Who read it; the code executing now when omitted.
 * @param {object} [slothlet] - Instance it belongs to; looked up when omitted.
 * @returns {*} A view of the member, or `member` unchanged.
 * @internal
 *
 * @example
 * const diag = selfFrameworkView(api.slothlet).diag; // later diag.api() still answers the module
 */
function selfFrameworkView(member, reader, slothlet = WeakMapMethods.get(FRAMEWORK_MEMBERS, member)) {
	if (!slothlet || member === null || (typeof member !== "object" && typeof member !== "function")) return member;
	if (reader === undefined) reader = selfReader(slothlet);
	if (reader === HOST_READER) return member;
	return frameworkViewOf(member, slothlet, reader, WeakMapMethods.get(FRAMEWORK_MEMBER_NAMES, member) ?? "slothlet");
}

/**
 * Where a change to `self` itself lands, once the code running now may make it (#625): defining or deleting a
 * member of `self`, or a symbol-keyed member of it.
 *
 * `self` is one object shared by every module of every instance; it stands for the api of the instance the
 * running code belongs to. A change to it follows the rule a top-level `self.X = …` does: a module changes
 * only what it owns (the framework's own members never, by the built-in write rules), a symbol key or a change
 * to `self` as a whole is held to the root of the tree, and code the live runtime cannot attribute is refused.
 * The change is made on that instance's api — or on the isolated scope's own view of it — never on the object
 * behind `self`.
 *
 * @param {object} ctx - The active context store (`self`, `slothlet`).
 * @param {string|symbol|null} prop - Member of `self` changed, or null for `self` as a whole.
 * @returns {object} The object the change is made on.
 * @throws {SlothletError} `LOOSE_SET_NOT_OWNED` / `PERMISSION_DENIED` when module code changes a member it may
 *   not, and `LOOSE_SET_UNATTRIBUTED` when the live runtime cannot tell which call is executing.
 * @internal
 *
 * @example
 * return Reflect.deleteProperty(selfChangeTarget(ctx, prop), prop);
 */
function selfChangeTarget(ctx, prop) {
	// A store holding `self` holds its instance too: both are set together when the instance loads.
	const slothlet = ctx.slothlet;
	const parts = typeof prop === "string" ? [prop] : [];
	// The bound api forwards every change to the api, its own target taking what the invariants bind there.
	const target = ctx.self;
	if (slothlet.handlers.apiManager.writeChecked(parts)) {
		const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
		// Unreachable from the runtime traps, which are this function's callers: the live `self` refuses code it
		// cannot attribute before it resolves a context at all, and the async runtime always attributes. Kept so a
		// caller that did reach it would fail closed rather than write with the host's standing.
		/* v8 ignore if */
		if (identity?.unresolved) {
			throw new slothlet.SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(ArrayMethods.join(parts, ".")) });
		}
		if (identity?.currentWrapper) {
			for (
				let ofIndex = 0, ofList = concatLists([identity.currentWrapper], identityCeilings(identity));
				ofIndex < ofList.length;
				ofIndex++
			) {
				const writer = ofList[ofIndex];
				slothlet.handlers.apiManager.assertOwnedWrite(parts, writer);
			}
		}
	}
	// The framework's namespace and root functions are reserved names: defined or deleted, as assigned, they are
	// refused whether or not permissions are on, after the write rules a module meets first.
	if (SetMethods.has(SELF_FRAMEWORK_ROOTS, prop)) slothlet.handlers.apiManager.normalizeApiPath([prop]);
	return target;
}

/**
 * Root members the framework itself serves on the api (`slothlet`, `shutdown`, `destroy`). Read through a
 * root view they are handed over as they are, as the runtime `self` hands them over.
 * @type {Set<string>}
 * @private
 */
const SELF_FRAMEWORK_ROOTS = setFrom(["slothlet", "shutdown", "destroy"]);

/**
 * The root views {@link selfRootView} built, per bound api and per reader.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const SELF_ROOT_VIEWS = new WeakMap();

/**
 * The reader a root view ({@link selfRootView}) is defining a member for right now, when the definition is the
 * reader's own: it passed the view's write check while no module executes ({@link selfRootWriter} answered it as
 * the writer). Set only while the view's definition runs, and read by the root define it lands in (see
 * `rootChangeWriter`), which then records the reader as the member's owner, as a set through the view records it
 * (see ApiManager#setOwnedProperty). A definition made outside any root view finds it null and records nothing, as
 * the host's own defines always have.
 * @type {object|null}
 * @private
 */
let ROOT_VIEW_DEFINE_READER = null;

/**
 * The reader a root view of the instance given is defining a member for right now (see
 * {@link ROOT_VIEW_DEFINE_READER}). The slot is one for every instance, so a reader recorded for another
 * instance's define answers null here: a definition this instance's root define lands in is never recorded as
 * another instance's reader's.
 * @param {object} slothlet - Instance the definition landed in.
 * @returns {object|null} The reader, or null.
 * @private
 *
 * @example
 * const reader = rootViewDefineReader(slothlet); // the defining reader, or null
 */
function rootViewDefineReader(slothlet) {
	const reader = ROOT_VIEW_DEFINE_READER;
	return reader !== null && reader.____slothlet === slothlet ? reader : null;
}

/**
 * Who a change made through a root view at `parts` is made as: the module executing now, the host
 * (`null`) inside a `run()` / `scope()` it opened, or else the reader the view belongs to, when that reader
 * owns the path. Code the live runtime cannot attribute is refused, as it is through a node's view.
 *
 * @param {object} slothlet - Instance the api belongs to.
 * @param {object} reader - The reader the view belongs to.
 * @param {string[]} parts - Segments of the api path changed.
 * @returns {object|null} The writer, null for the host.
 * @throws {SlothletError} `LOOSE_SET_UNATTRIBUTED` for code the live runtime cannot attribute, and
 *   `CONTEXT_NOT_ACTIVE_SELF` for a change made with no standing outside what the reader owns.
 * @private
 */
function selfRootWriter(slothlet, reader, parts) {
	const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	// With the permission system off nothing is refused, but the change is still recorded as whoever made it, the
	// executing module or the reader, as a top-level `self.X = …` is: the ownership it records must not depend on
	// whether permissions were on at the time.
	if (!slothlet.handlers.apiManager.ownershipEnforced()) {
		// Code the live runtime cannot attribute is refused here as through `self.X = …`: recorded as anyone's, the
		// change would run with standing it was never given once the system is on.
		if (identity?.unresolved) {
			throw new slothlet.SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(ArrayMethods.join(parts, ".")) });
		}
		// A change a job of the engine's makes, which no call accounts for (a then getter run while one resolves,
		// #1455): no standing of its own, as the async runtime's ambient for the job names no module — recorded as the
		// reader's, not as the definer its answer names.
		if (identity?.currentWrapper && !identity.record?.orphanJob) return identity.currentWrapper;
		// The readers' own checks first: each answers as standing would, without the frame read standing may make.
		if (
			reader === HOST_READER ||
			reader === UNATTRIBUTED_READER ||
			reader === SEALED_SHELL_READER ||
			selfWriteHasStanding(slothlet, identity)
		)
			return null;
		return reader;
	}
	if (identity?.unresolved) {
		throw new slothlet.SlothletError("LOOSE_SET_UNATTRIBUTED", { path: segmentsOf(ArrayMethods.join(parts, ".")) });
	}
	// A change a job of the engine's makes, which no call accounts for (a then getter run while one resolves, #1455):
	// no standing of its own, as the async runtime's ambient for the job names no module — held to the reader instead.
	if (identity?.currentWrapper && !identity.record?.orphanJob) return identity.currentWrapper;
	if (reader === HOST_READER || reader === SEALED_SHELL_READER || selfWriteHasStanding(slothlet, identity)) return null;
	if (reader !== UNATTRIBUTED_READER && slothlet.handlers.apiManager.mayWrite(parts, reader)) return reader;
	throw new slothlet.SlothletError("CONTEXT_NOT_ACTIVE_SELF", {});
}

/**
 * The whole api as a reader reads it through `self`, for a payload the framework hands a module (#625): the
 * `api` a hook handler a module registered is handed. Every member read through it is the reader's view
 * ({@link selfView}), and a change to a root member follows the rule a top-level `self.X = …` does:
 * made while a module executes, it is that module's; made later from outside any call, it is held to the
 * reader, so a module cannot keep the `api` a hook was handed and write another module's subtree through it
 * once the host calls it back.
 *
 * @param {object} slothlet - Instance the api belongs to.
 * @param {object} reader - The module the view belongs to.
 * @returns {object} The root view.
 * @internal
 *
 * @example
 * const api = selfRootView(slothlet, moduleWrapper);
 * api.callee.ops; // the module's view of api.callee.ops
 */
function selfRootView(slothlet, reader) {
	const root = slothlet.boundApi;
	let byReader = WeakMapMethods.get(SELF_ROOT_VIEWS, root);
	if (!byReader) {
		byReader = new WeakMap();
		WeakMapMethods.set(SELF_ROOT_VIEWS, root, byReader);
	}
	const cached = WeakMapMethods.get(byReader, reader);
	if (cached) return cached;
	const member = (prop, value) => {
		if (typeof prop !== "string") return value;
		return SetMethods.has(SELF_FRAMEWORK_ROOTS, prop) ? selfFrameworkView(value, reader, slothlet) : selfView(value, reader);
	};
	// A symbol key, like a change to the root itself, is held to the root's own path: only who owns the whole
	// tree changes it (#625).
	const assertChange = (prop) => {
		const parts = typeof prop === "string" ? [prop] : [];
		const writer = selfRootWriter(slothlet, reader, parts);
		if (writer !== null) slothlet.handlers.apiManager.assertOwnedWrite(parts, writer);
		// A reserved name is refused whoever changes it, as an assignment to it is.
		if (SetMethods.has(SELF_FRAMEWORK_ROOTS, prop)) slothlet.handlers.apiManager.normalizeApiPath([prop]);
		return writer;
	};
	// A brand call on the view goes to the root's own record: the root never holds a built-in data object.
	const view = delegateFront(
		root,
		{
			get(target, prop, receiver) {
				// A read made on an object that inherits from the root view runs a getter with that object as `this` (#1278).
				if (receiver !== view) {
					const value = Reflect.get(target, prop, receiver);
					return value === receiver ? value : member(prop, value);
				}
				return member(prop, Reflect.get(target, prop));
			},
			getOwnPropertyDescriptor(target, prop) {
				const descriptor = Reflect.getOwnPropertyDescriptor(target, prop);
				if (!descriptor || !("value" in descriptor) || !descriptor.configurable) return descriptor;
				return { __proto__: null, ...descriptor, value: member(prop, descriptor.value) };
			},
			set(target, prop, value, receiver) {
				// A write reaching the root view from an object that inherits from it lands on that object (#1278): the
				// root is not what is written.
				if (receiver !== view) return Reflect.set(target, prop, value, receiver);
				value = unwrapSelfView(value);
				if (typeof prop === "symbol") {
					assertChange(prop);
					return Reflect.set(target, prop, value, receiver);
				}
				return slothlet.handlers.apiManager.setOwnedProperty(prop, value, selfRootWriter(slothlet, reader, [prop]));
			},
			defineProperty(target, prop, descriptor) {
				const writer = assertChange(prop);
				// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
				const absorbed = absorbsFrameworkName(target, prop, descriptor);
				if (absorbed !== undefined) return absorbed;
				if ("value" in descriptor) descriptor = { __proto__: null, ...descriptor, value: unwrapSelfView(descriptor.value) };
				// A definition the reader itself makes — a hook's handler defining at the top of the api it was handed while
				// no module executes — is the reader's, as a set through the view records it (#1483): the root define the
				// definition lands in reads the reader here, where one made outside any view records nothing.
				if (writer === reader) {
					const previous = ROOT_VIEW_DEFINE_READER;
					ROOT_VIEW_DEFINE_READER = reader;
					try {
						return Reflect.defineProperty(target, prop, descriptor);
					} finally {
						ROOT_VIEW_DEFINE_READER = previous;
					}
				}
				return Reflect.defineProperty(target, prop, descriptor);
			},
			deleteProperty(target, prop) {
				assertChange(prop);
				return Reflect.deleteProperty(target, prop);
			},
			setPrototypeOf(target, proto) {
				assertChange(null);
				return Reflect.setPrototypeOf(target, proto);
			},
			preventExtensions(target) {
				assertChange(null);
				return Reflect.preventExtensions(target);
			}
		},
		() => root
	);
	WeakMapMethods.set(byReader, reader, view);
	return view;
}

/**
 * Hook handlers {@link selfHookHandler} built.
 * @type {WeakSet<Function>}
 * @private
 */
const SELF_HOOK_VIEWED = new WeakSet();

/**
 * The module a value in a hooked call's arguments comes from, as far as slothlet saw: the module whose call returned
 * it to the host, the module whose stand-in or wrapped instance it is, a module seen holding it as itself, the module
 * called when it made the value, and otherwise the module making the call. Null for a value the host built itself.
 * @param {*} value - The value, as the function called holds it.
 * @param {object|null} caller - The wrapper of the module making the call, or null for the host.
 * @param {object|null} called - The wrapper of the node called.
 * @returns {object|null} The wrapper of the module it comes from.
 * @private
 */
function argumentSource(value, caller, called) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return null;
	const behind = typeof value === "object" ? runtime_unwrapClassInstance(value) : value;
	const relayed = hostHandedOf(value) ?? hostHandedOf(behind);
	if (relayed) return relayed;
	const standIn = WeakMapMethods.get(STAND_IN_RECORDS, value);
	if (standIn) return standIn.owner;
	const creator = typeof value === "object" ? runtime_classInstanceCreator(value) : null;
	if (creator) return creator;
	const origin = WeakMapMethods.get(CROSSING_ORIGINS, value);
	if (origin) return origin.wrapper;
	if (called?.____slothletInternal && called.____slothlet && WeakMapMethods.has(makerOf(called).made, value)) return called;
	return caller;
}

/**
 * A hook handler a module registered, handed its payload as that module reads the api through `self` (#625).
 *
 * The pipeline hands a hook the call's own values: the arguments as the caller passed them, the result as
 * the method returned it (its own module's view of a node, for one), what `next()` hands back, and the
 * whole api. Kept by a handler a module registered, any of them would let that module write another
 * module's node later, with the standing of whoever's view it is. So the handler gets its own module's
 * view of every node among them, and a root view ({@link selfRootView}) as `api`. What it hands
 * back — the args or result it was given, or an array of them — reaches the pipeline as the call's own
 * values again, and a change it makes to the `args` array in place reaches the call too.
 *
 * @param {Function} handler - The handler, pinned to its module when pinning applies (#633: an
 *   unpinned one is viewed the same way).
 * @param {object} slothlet - Instance the hook is registered on.
 * @param {object} reader - The module that registered the hook.
 * @returns {Function} The handler with its payload viewed for the module.
 * @internal
 *
 * @example
 * hook.handler = selfHookHandler(effectiveHandler, slothlet, ownerModule);
 */
function selfHookHandler(handler, slothlet, reader) {
	if (WeakSetMethods.has(SELF_HOOK_VIEWED, handler)) return handler;
	const viewed = function slothlet_viewedHook(payload, ...rest) {
		if (payload === null || typeof payload !== "object") return Reflect.apply(handler, this, concatLists([payload], rest));
		const originals = new Map();
		// What the call returned or threw comes from the node called, so a module's hook on its own function is handed
		// its own values as they are.
		const called = typeof payload.path === "string" ? nodeAtPath(slothlet, payload.path) : null;
		const toView = (value, from = null) => {
			const view = selfView(value, reader, from);
			if (view !== value) MapMethods.set(originals, view, value);
			return view;
		};
		// A promise of a node settles to the view. The view stands for the promise it views, as one of slothlet's own
		// reactions (#745): the handler's reactions to it are reactions to that promise, and a handler that drops it
		// leaves it to report as that promise would, dropped there.
		const viewValue = (value) => {
			if (!inherits(value, Promise)) return toView(value, called);
			const then = value.then;
			const view = ownDerive(
				value,
				(settled) => toView(settled, called),
				undefined,
				(source, onFulfilled, onRejected) => ownReaction(then, source, onFulfilled, onRejected)
			);
			MapMethods.set(originals, view, value);
			return view;
		};
		const fromView = (value) => (MapMethods.has(originals, value) ? MapMethods.get(originals, value) : value);
		const fromViews = (list) => (ArrayMethods.some(list, (value) => MapMethods.has(originals, value)) ? mapList(list, fromView) : list);
		const handed = { ...payload };
		if ("api" in payload) handed.api = payload.api === slothlet.boundApi ? selfRootView(slothlet, reader) : toView(payload.api);
		const callArgs = Arrays.isArray(payload.args) ? payload.args : null;
		// An argument comes from whoever handed it to the call: another module's reaches this one as a view, its own as
		// itself, and what the host built as it is.
		const caller = permissionsOn(reader) ? callingModule(slothlet) : null;
		const argView = (value) => {
			if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
			if (!permissionsOn(reader)) return toView(value);
			const view = toView(value, WeakMapMethods.has(CROSSINGS, value) ? null : argumentSource(value, caller, called));
			const own = reader.___ownInstances(reader.___ownArguments([view]))[0];
			if (own !== view) MapMethods.set(originals, own, MapMethods.has(originals, view) ? MapMethods.get(originals, view) : value);
			return own;
		};
		const handedArgs = callArgs ? mapList(callArgs, argView) : null;
		let snapshot = handedArgs ? copyList(handedArgs) : null;
		if (handedArgs) handed.args = handedArgs;
		if ("result" in payload) handed.result = viewValue(payload.result);
		// What the call threw, when that is a node: the handler's own view of it, as a result is.
		if ("error" in payload) handed.error = toView(crossTo(payload.error, reader, slothlet, called), called);
		// A change the handler makes to the args array in place reaches the call, as it would unviewed: before
		// `next()` forwards them, and once the handler returns.
		const writeBack = () => {
			if (!handedArgs) return;
			if (handedArgs.length === snapshot.length && ArrayMethods.every(handedArgs, (value, i) => value === snapshot[i])) return;
			// Refilled through listPush, never `callArgs[i] =`: an index past the old length would run a setter module code put
			// on the shared prototypes.
			callArgs.length = 0;
			for (let i = 0; i < handedArgs.length; i++) listPush(callArgs, fromView(handedArgs[i]));
			snapshot = copyList(handedArgs);
		};
		if (typeof payload.next === "function") {
			const next = payload.next;
			handed.next = (nextArgs) => {
				if (nextArgs === undefined) writeBack();
				return viewValue(next(Arrays.isArray(nextArgs) ? fromViews(nextArgs) : nextArgs));
			};
		}
		const settle = (out) => (Arrays.isArray(out) ? fromViews(out) : fromView(out));
		const out = Reflect.apply(handler, this, concatLists([handed], rest));
		writeBack();
		if (inherits(out, Promise) && !MapMethods.has(originals, out)) {
			// Slothlet's own reaction: what it hands the pipeline stands for `out` (#745).
			const then = out.then;
			return ownDerive(
				out,
				(value) => {
					writeBack();
					return settle(value);
				},
				undefined,
				(source, onFulfilled, onRejected) => ownReaction(then, source, onFulfilled, onRejected)
			);
		}
		return settle(out);
	};
	WeakSetMethods.add(SELF_HOOK_VIEWED, viewed);
	// A pinned handler stays recognised as pinned (the around pipeline, reload replay), and keeps its original visible.
	if (isCallerLocked(handler)) {
		viewed.____slothletOriginal = handler.____slothletOriginal;
		markCallerLocked(viewed);
	}
	return viewed;
}

/**
 * The captured view a view `self` handed out ({@link selfView}) is changing, while it changes it: that
 * view's reader already decided whether the change stands, so the captured view does not decide it again for its
 * own reader, which may be another module (a method's receiver views the caller's captured view of its node).
 * @type {object|null}
 * @private
 */
let VOUCHED_CHANGE = null;

/**
 * The reader the change a view is making now was vouched for (see `vouched`): a node the view's change reaches
 * through another node it fronts reads it to pin the delegated change to that reader, so the fronted node's own
 * answers meet the same writer the view's checks passed (#1394).
 * @type {object|null}
 * @private
 */
let VOUCHED_READER = null;

/**
 * The built-in data object a value is, or a node of one fronts (a node over a `Map` a module exports): what a run
 * copies and what the instance saves before handing it out. Null for anything else.
 * @param {*} value - The value, as read.
 * @returns {object|null} The built-in.
 * @internal
 */
function builtinBehind(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return null;
	const behind = WeakMapMethods.get(CROSSINGS, value)?.original ?? unwrapSelfView(value);
	if (behind !== null && typeof behind === "object" && !util.types.isProxy(behind) && builtinKind(behind) !== null) return behind;
	const wrapper = nodeWrapperOf(value);
	if (wrapper === null) return null;
	const impl = wrapper.____slothletInternal.impl;
	if (impl === null || typeof impl !== "object") return null;
	const held = layerUnderlying(impl);
	return held !== null && typeof held === "object" && !util.types.isProxy(held) && builtinKind(held) !== null ? held : null;
}

/**
 * The stand-ins a lazy node hands out for members it has not loaded yet (waiting proxies). A kept node never hands
 * one its reader: a stand-in reads its node's members, running their code, before any gate (#661).
 * @type {WeakSet<object>}
 * @private
 */
const STAND_INS = new WeakSet();

/**
 * The reader a kept node reads for while it reads through a stand-in for a node not loaded yet: the stand-in takes it
 * first, before any code the read runs, and offers it only to running a getter of the node it stands for (#661).
 * @type {{standIn: object, reader: object}|null}
 * @private
 */
const viewsShared = {
	__proto__: null,
	standInKeptRead: null,
	// The reader the change a view is making now was vouched for (see `vouched`): the delegation a node the change
	// reaches through another node it fronts pins the change to this reader (#1394).
	vouchedReader: () => VOUCHED_READER,
	heldStandInRead: null,
	// The reader a gated view of `self` calls for while it calls through a stand-in for a node not loaded yet: the
	// stand-in takes it first, before any code the call runs, and checks it against the member its chain reaches once
	// that has loaded, as eager mode checks the same call (#1006). Checked before the load, the member has no owner yet,
	// so the owner grant could not apply to it.
	standInViewCall: null,
	// A stand-in's queued promise, with the settlement its call's views map their value onto: the stand-in settles it
	// itself, with the mappings the views handed it composed in the order they claimed, so no promise of a view's own
	// stands between the call and the reader (#1254). promise -> cell.
	queuedCells: new WeakMap(),
	// The objects of the instance's the host's fronts over a run's copies stand for, while the host's change stores them
	// on the instance (see `hostChange` in the run layer): each front is stored as the instance's object, never as the
	// run's copy.
	instanceFronts: null,
	// What one of the host's fronts stands for now, to the code storing or passing it on (see `frontNow` in the run
	// layer): the run's copy in its run, the instance's object (or a run's copy of it) outside it.
	frontTarget: null
};

/**
 * The reader a held view reads for while it reads through a node not loaded yet: a stand-in made for the read is the
 * reader's, so a call through it later is made as the reader, whoever runs it (#597).
 * @type {{wrapper: object, reader: object, ceiling: object|ReadonlyArray<object>|null}|null}
 * @private
 */

/**
 * The views module code is handed of prototypes given to a node or to the api root (see {@link givenView}),
 * each with what it stands for.
 * @type {WeakMap<object, {value: object|Function, gate: object, node: object|null, reader: object}>}
 * @private
 */
const GIVEN_VIEWS = new WeakMap();

/**
 * The stand-ins a closed function node or function root holds fixed for a member holding the module's code (see
 * {@link pinnedCodeMember}), each with the value it stands for.
 * @type {WeakMap<object, object|Function>}
 * @private
 */
const PINNED_CODE_MEMBERS = new WeakMap();

/**
 * Each runtime's `self`, by the context manager it reads its context from (see {@link registerRuntimeSelf}).
 * @type {Map<object, object>}
 * @private
 */
const RUNTIME_SELVES = new Map();

/**
 * Each runtime's callable `self` (#803), by its context manager: a call of `self` made while no call runs is made
 * through it, as a read is made through {@link RUNTIME_SELVES}.
 * @type {Map<object, Function>}
 * @private
 */
const RUNTIME_CALLABLE_SELVES = new Map();

/**
 * A read of `self` made while no call runs — the host running code a module handed out, or code nested in data it
 * returned (#726) — by code whose frames place it in a module's file: read as that code's definer, the leaf whose
 * source range holds it (or the file's module, for code outside every export), so the definer's rules hold for it and
 * the host's standing adds nothing. Code whose definer the frames cannot tell (evaluated code, a file several instances
 * load untold apart, code outside every export where no node was built for the file) is refused with
 * `PERMISSION_DENIED`, naming the identity it was read as. Code of the host's own gets `null`: `self` is not for it.
 * @param {object} selfProxy - The runtime's `self`.
 * @param {string|symbol} prop - The member.
 * @param {string|null} [loadingInstanceID=null] - The instance whose file load the flow belongs to, when the read is
 *   made in such a flow with no module to run as: that instance's own code gets `null` there, another instance's is
 *   read as its definer.
 * @param {string|null} [hostFlowInstanceID=null] - The instance whose `run()` / `scope()` flow the host opened, when
 *   the read is made in one: a module's code running there (a function it handed out) is read as its definer, as it
 *   is outside the flow, and the host's own code gets `null` and reads `self` as the host.
 * @param {function(object): *|null} [use=null] - What is done with the runtime's `self` as the definer instead of
 *   reading `prop` (a call of `self` itself, #803), or null to read it.
 * @returns {{value: *}|null} The member read as the definer, or null when the host's own code is doing the read.
 * @internal
 */
function selfReadAsDefiner(selfProxy, prop, loadingInstanceID = null, hostFlowInstanceID = null, use = null) {
	const definer = frameDefiner(loadingInstanceID ?? hostFlowInstanceID);
	if (definer === null) return null;
	// In a flow the host opened, code whose definer the frames cannot tell for want of a file (evaluated code) is
	// the host's as before: only a file several running instances hold untold apart, and code at a file of theirs
	// running in a script that is not the file's, are refused there.
	if (hostFlowInstanceID !== null && definer.unplaced && !definer.shared && !definer.foreign) return null;
	if (loadingInstanceID !== null) {
		const owner = (definer.wrapper ?? definer.leaves?.[0])?.____slothlet;
		if (!owner || owner.____instanceID === loadingInstanceID) return null;
	}
	const target = typeof prop === "symbol" ? String(SymbolMethods.description(prop) ?? "") : String(prop);
	if (definer.unplaced) throw new SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf(target) });
	// Several leaves and none the file's own node: the file's module path is the identity, and no node answers for it.
	// With the permission system off nothing is checked: any of them gives the code its context (#726).
	if (definer.leaves && !definer.leaves[0].____slothlet?.handlers?.permissionManager?.isEnabled?.()) definer.wrapper = definer.leaves[0];
	else if (definer.leaves) {
		const paths = mapList(definer.leaves, (leaf) => splitText(String(leaf.____slothletInternal.apiPath ?? ""), "."));
		const common = [];
		for (let i = 0; ArrayMethods.every(paths, (parts) => i < parts.length - 1 && parts[i] === paths[0][i]); i++)
			listPush(common, paths[0][i]);
		throw new SlothletError("PERMISSION_DENIED", { caller: ArrayMethods.join(common, ".") || null, target: segmentsOf(target) });
	}
	const leaf = definer.wrapper;
	const checks = Boolean(leaf.____slothlet?.handlers?.permissionManager?.isEnabled?.());
	// With `provenance` off no code is told by its frames: it runs under its caller, and the host's code has no `self`.
	if (checks && leaf.____slothlet.config?.permissions?.caller?.provenance === false) return null;
	// With `references.capture` off a node read here would carry no reader, and a call through it, made while no call
	// runs, would be taken for the host's: such code gets no `self`, as before it could be read as its definer at all.
	if (checks && leaf.____slothlet.config?.permissions?.caller?.capture === false) return null;
	const contextManager = leaf.____slothlet?.contextManager;
	// Calls are in flight and the live runtime cannot tell which of them runs this code (two api paths of one module
	// resuming in a file they share), or that it is none of them: the caller is unknown, so the read is refused. Its
	// definer is not read as the caller, and nor is the host. Only code no call accounts for is read by its frames.
	if (checks) {
		const identity = contextManager?.getCallerIdentity?.(leaf.____slothlet.instanceID);
		if (identity?.unresolved && !identity.unaccounted)
			throw new SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf(target) });
	}
	const instanceID = contextManager?.runInContext ? makerInstanceID(leaf.____slothlet) : null;
	if (instanceID === null) return null;
	const read =
		use === null
			? (MapMethods.get(RUNTIME_SELVES, contextManager) ?? selfProxy)
			: (MapMethods.get(RUNTIME_CALLABLE_SELVES, contextManager) ?? selfProxy);
	// The leaves whose code is further out on the stack ran this code: they have to be allowed as well.
	const ceiling = checks && definer.callers?.length ? Reflect.apply(combineCeilings, undefined, definer.callers) : null;
	return {
		value: readOnBehalf(undefined, () =>
			contextManager.runInContext(
				instanceID,
				() => (use === null ? read[prop] : use(read)),
				undefined,
				[],
				leaf,
				true,
				false,
				ceiling,
				null,
				false,
				true
			)
		)
	};
}

/**
 * Whether the permission system of a wrapper's instance is on.
 * @param {object|null|undefined} wrapper - A wrapper.
 * @returns {boolean} True while it is.
 * @private
 */
function permissionsOn(wrapper) {
	return wrapper?.____slothlet?.handlers?.permissionManager?.isEnabled?.() === true;
}

/**
 * The module whose call is executing now, or null for the host.
 * @param {object} slothlet - The instance.
 * @returns {object|null} The module's wrapper.
 * @private
 */
function callingModule(slothlet) {
	const current = slothlet.contextManager?.tryGetContext?.(slothlet.instanceID)?.currentWrapper ?? null;
	return current?.____slothletInternal && WeakSetMethods.has(trustedRootOwn.genuineWrappers, current) ? current : null;
}

/**
 * The api node standing for a module's function: the api root for the root file's function, the node fronting it for
 * any other (see {@link FUNCTION_NODES} and {@link LAYER_FRONTS}), or `undefined` when no node of the instance does.
 * @param {object} slothlet - The instance.
 * @param {Function} fn - The function.
 * @returns {Function|undefined} The node.
 * @private
 */
function frontingNode(slothlet, fn) {
	if (!slothlet) return undefined;
	const root = slothlet.api;
	if (typeof root === "function" && slothlet.boundApi && (root === fn || layerUnderlying(root) === fn)) return slothlet.boundApi;
	return nodeRefOf(FUNCTION_NODES, slothlet, fn) ?? nodeRefOf(LAYER_FRONTS, slothlet, fn);
}

/**
 * An instance's prototype as the handle at its class's site ({@link classSiteOf}), whichever of the class's
 * nodes it was read through: an instance reports one prototype. Anything that is no prototype's handle is returned as is.
 * @param {object} slothlet - The instance.
 * @param {*} shown - What reading the class's `prototype` handed out.
 * @returns {*} The handle at the class's site, or `shown`.
 * @private
 */
function atClassSite(slothlet, shown) {
	const record = WeakMapMethods.get(SELF_MEMBER_VIEWS, shown);
	if (record?.reader !== PROTOTYPE_HANDLE_READER) return shown;
	const instance = slothlet ?? record.slothlet;
	const site = classSiteOf(instance, record.value);
	return site === undefined ? shown : prototypeHandleAt(instance, record.value, site);
}

/**
 * Every api path each prototype of a module's has been read at (#667): a class's `prototype` under each name the class
 * is exported as, an instance's prototype at its class's `prototype`, or an instance's own prototype at the instance's
 * path when its class cannot be told. A read is decided at the path it is made at; a holder handing the object on
 * hands it as reading it at each of them would ({@link prototypeHandedTo}).
 * @type {WeakMap<object, {slothlet: object, sites: Map<string, {parts: string[], key: string, prop: string|null}>}>}
 * @private
 */
const PROTOTYPE_PATHS = new WeakMap();

/**
 * Whether two wrappers are of the same module, told without making any record of either.
 * @param {object|null} a - A wrapper.
 * @param {object|null} b - Another.
 * @returns {boolean} True when they are.
 * @private
 */
function sameModule(a, b) {
	if (a === b) return true;
	const left = moduleKey(a);
	return left !== null && left === moduleKey(b) && a.____slothlet === b.____slothlet;
}

/**
 * What an emitter node's `listeners()` / `rawListeners()` hand a module reader back (#700): the table they read holds
 * the code of whoever registered each listener, so the answer is held to the rules as the node's other code members
 * are. Each listener whose registering module the instance recorded is handed to the reader as a call of that
 * module's node decides it — the reader's own among them, as it may call its own node — and one no module of the
 * instance recorded as registering (the host's, one registered outside any call, one another instance's) as the
 * table holds it. Nothing changes for the host, with the permission system off, or for a member read that is not one
 * of the two readers.
 * @param {{slothlet: object, reader: object, parts: string[]}} record - The member view's own record.
 * @param {*} receiver - The value the method ran on.
 * @param {*} result - What the method returned.
 * @returns {*} The answer as the reader gets it, or what the method returned when nothing is held.
 * @private
 */
function emitterListenerAnswer(record, receiver, result) {
	if (!Arrays.isArray(result)) return result;
	if (!EventEmitter || typeof receiver !== "object" || !inherits(receiver, EventEmitter)) return result;
	const { slothlet, reader } = record;
	const permissionManager = slothlet?.handlers?.permissionManager;
	if (!permissionManager?.isEnabled() || !reader?.____slothletInternal) return result;
	const parts = record.parts;
	const name = parts.length === 0 ? null : parts[parts.length - 1];
	if (name !== "listeners" && name !== "rawListeners") return result;
	return listenerTableAnswer(slothlet, result);
}

/**
 * The listener table an emitter's `listeners()` / `rawListeners()` read, as the code reading it gets it (#700): each
 * listener a module of the instance registered is handed as a call of that module's node decides it, and the rest as
 * the table holds them ({@link heldListenerAnswer}). Shared by a read through a member view
 * ({@link emitterListenerAnswer}) and a call of the reader as a node of its own, an emitter node's `listeners` member
 * (#1761). The host, and every reader while the permission system is off, get the table as it is.
 * @param {object} slothlet - The instance.
 * @param {*} result - What the reader returned.
 * @returns {*} The answer, or what the reader returned when nothing is held.
 * @private
 */
function listenerTableAnswer(slothlet, result) {
	if (!Arrays.isArray(result) || !slothlet?.handlers?.permissionManager?.isEnabled()) return result;
	// A listener whose registering module is not held to the reader here stays as the table holds it; only a decision
	// replaces one, so an answer that holds nothing to decide is handed as it is. The record is the first module of
	// the instance to register the function, found through what the entry answers through (a wrapped listener's
	// `____slothletOriginal`, a once wrapper's alike).
	for (let ofIndex = 0, ofList = result; ofIndex < ofList.length; ofIndex++) {
		const entry = ofList[ofIndex];
		if (typeof entry !== "function") continue;
		if (listenerOwnerOf(entry, slothlet)) return heldListenerAnswer({ slothlet }, result);
	}
	return result;
}

/**
 * The module of an instance that registered a listener first (#700), found through what the entry answers through: the
 * function itself, a wrapped listener's `____slothletOriginal` (a once wrapper's alike), and the function behind a
 * view or stand-in slothlet put around it on the way to the reader (a view of a node the reader may not write through).
 * @param {Function} entry - The entry as the table, or the read of it, hands it.
 * @param {object} slothlet - The instance.
 * @returns {object|undefined} The registering module's wrapper, or undefined when none of the instance's registered it.
 * @private
 */
function listenerOwnerOf(entry, slothlet) {
	const direct = registeredOwnerOf(entry, slothlet) ?? registeredOwnerOf(entry.____slothletOriginal, slothlet);
	if (direct) return direct;
	const behind = underlyingValue(entry);
	if (behind === entry || typeof behind !== "function") return undefined;
	return registeredOwnerOf(behind, slothlet) ?? registeredOwnerOf(behind.____slothletOriginal, slothlet);
}

/**
 * The module of the instance that registered a listener entry, or that a stand-in was handed for: the owner a fixed
 * member of a held table would be answered from, which no reader may be handed (#1761).
 * @param {*} entry - The entry.
 * @param {object} slothlet - The instance.
 * @returns {object|undefined} The registering module's wrapper, or undefined when no module of the instance registered
 *   it.
 * @private
 */
function listenerEntryOf(entry, slothlet) {
	if (typeof entry !== "function") return undefined;
	if (WeakMapMethods.has(LISTENER_STAND_IN_TARGETS, entry))
		return listenerOwnerOf(WeakMapMethods.get(LISTENER_STAND_IN_TARGETS, entry), slothlet);
	return listenerOwnerOf(entry, slothlet);
}

/**
 * Whether a table holds a listener entry of the instance under any key, alone or in a list (#1761): a table that does
 * is never made non-extensible by a module's read of it, since a fixed member is answered as it is held to every reader.
 * @param {object} slothlet - The instance.
 * @param {object} table - The table.
 * @returns {boolean} True when it does.
 * @private
 */
function holdsListenerEntry(slothlet, table) {
	const keys = Reflect.ownKeys(table);
	for (let index = 0; index < keys.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(table, keys[index]);
		if (described === undefined || !("value" in described)) continue;
		if (listenerEntryOf(described.value, slothlet) !== undefined) return true;
		if (Arrays.isArray(described.value)) {
			const list = described.value;
			for (let ofIndex = 0; ofIndex < list.length; ofIndex++) if (listenerEntryOf(list[ofIndex], slothlet) !== undefined) return true;
		}
	}
	return false;
}

/**
 * Who is reading now: the reader a read is made for on its behalf (see `readOnBehalf`), and otherwise the code running.
 * @param {object} slothlet - The instance.
 * @returns {object|null|undefined} The reader's identity, `null` or `undefined` for the host.
 * @private
 */
function currentReader(slothlet) {
	const onBehalf = readOnBehalfReader();
	return onBehalf !== undefined ? onBehalf : slothlet.contextManager?.getCallerIdentity?.();
}

/**
 * Whether the code reading now is the leaf that registered a listener (#1761): a leaf's own listener is handed to it as
 * the function itself, never a view of it, so it is the function the leaf registered.
 * @param {object} slothlet - The instance.
 * @param {object} owner - The registering leaf's wrapper.
 * @returns {boolean} True when it is.
 * @private
 */
function readsOwnListener(slothlet, owner) {
	const reader = currentReader(slothlet)?.currentWrapper;
	if (!reader?.____slothletInternal) return false;
	return (
		reader === owner ||
		(reader.____slothlet === owner.____slothlet && reader.____slothletInternal.apiPath === owner.____slothletInternal.apiPath)
	);
}

/**
 * One listener of an emitter's table as the code reading the table gets it (#700, #1761): the function itself while
 * the reader may call the node of the module that registered it (the reader's own listener among them) or no module
 * of the instance registered it, and otherwise a stand-in every use of which is checked as a call of that node. The
 * stand-in answers a read of `listener` (which Node's own `listeners()` makes of each entry to unwrap a `once` wrapper)
 * with the wrapped listener held the same way, so a read of the table that unwraps entries hands stand-ins too.
 * @param {object} slothlet - The instance.
 * @param {*} entry - The entry.
 * @returns {*} The entry as the reader gets it.
 * @private
 */
function heldListener(slothlet, entry) {
	if (typeof entry !== "function" || WeakMapMethods.has(LISTENER_STAND_IN_TARGETS, entry) || WeakMapMethods.has(PINNED_CODE_MEMBERS, entry))
		return entry;
	const owner = listenerOwnerOf(entry, slothlet);
	if (!owner) return entry;
	// The function itself is what is checked: a layer of slothlet's around it (a view of it) holds no code of its own.
	const code = underlyingValue(entry);
	try {
		enforceCodeMember(owner, code, null);
		return entry;
	} catch {
		// Refused here: a stand-in that refuses every use for whoever makes it, the same one every time.
	}
	let byInstance = WeakMapMethods.get(LISTENER_STAND_INS, entry);
	if (byInstance === undefined) WeakMapMethods.set(LISTENER_STAND_INS, entry, (byInstance = new WeakMap()));
	const known = WeakMapMethods.get(byInstance, slothlet);
	if (known !== undefined) return known;
	const check = () => enforceCodeMember(owner, code, null);
	const handler = { __proto__: null };
	for (let ofIndex = 0, ofList = STAND_IN_TRAPS; ofIndex < ofList.length; ofIndex++) {
		const trap = ofList[ofIndex];
		handler[trap] = (...args) => {
			check();
			return Reflect.apply(Reflect[trap], undefined, args);
		};
	}
	handler.get = (target, prop, receiver) => {
		// What a read of the table unwraps an entry through: the function a wrapper stands for, held the same way, and
		// whether a slothlet wrapper is a once wrapper.
		if (prop === "listener" || prop === "____slothletOriginal") {
			const wrapped = Reflect.get(target, prop);
			return typeof wrapped === "function" ? heldListener(slothlet, wrapped) : undefined;
		}
		check();
		if (prop === "____slothletOnce") return Reflect.get(target, prop) === true;
		return Reflect.get(target, prop, receiver);
	};
	const standIn = new NativeProxy(entry, handler);
	WeakMapMethods.set(PINNED_CODE_MEMBERS, standIn, entry);
	WeakMapMethods.set(LISTENER_STAND_IN_TARGETS, standIn, entry);
	WeakMapMethods.set(byInstance, slothlet, standIn);
	return standIn;
}

/**
 * The stand-in {@link heldListener} made for each listener, by instance, each held only as long as its instance is.
 * @type {WeakMap<Function, WeakMap<object, Function>>}
 * @private
 */
const LISTENER_STAND_INS = new WeakMap();

/**
 * What each stand-in {@link heldListener} made stands for: the entry as the read handed it. A write through a held
 * table or list takes these off, and only these.
 * @type {WeakMap<Function, Function>}
 * @private
 */
const LISTENER_STAND_IN_TARGETS = new WeakMap();

/**
 * The entry of an emitter's table a listener was handed in place of ({@link handedListener}): slothlet's wrapper of it,
 * which a write of the listener through a held table or list puts back.
 * @type {WeakMap<Function, Function>}
 * @private
 */
const HANDED_OWN_LISTENERS = new WeakMap();

/**
 * Every trap of a listener's stand-in ({@link heldListener}), each checked before it runs.
 * @type {string[]}
 * @private
 */
const STAND_IN_TRAPS = [
	"get",
	"set",
	"has",
	"ownKeys",
	"getOwnPropertyDescriptor",
	"defineProperty",
	"deleteProperty",
	"getPrototypeOf",
	"setPrototypeOf",
	"isExtensible",
	"preventExtensions",
	"apply",
	"construct"
];

/**
 * One entry written through a held table or list as the emitter's table holds it: a listener's stand-in as the entry it
 * stands for, and a module's own listener handed in place of slothlet's wrapper of it as that wrapper. A stand-in or a
 * handed listener is taken off only when the entry it stands for is already in the table being written — the reader's
 * own listener written back among them — and anywhere else the stand-in is stored as it is, so a write never hands the
 * module the function the stand-in stands for through another emitter's table (#1761).
 * @param {*} entry - The entry written.
 * @param {object} [table] - The table the write lands on, when the write is one of its members.
 * @returns {*} What the table holds.
 * @private
 */
function unheldEntry(entry, table) {
	if (typeof entry !== "function") return entry;
	if (WeakMapMethods.has(LISTENER_STAND_IN_TARGETS, entry))
		return table !== undefined && holdsTableEntry(table, WeakMapMethods.get(LISTENER_STAND_IN_TARGETS, entry))
			? WeakMapMethods.get(LISTENER_STAND_IN_TARGETS, entry)
			: entry;
	if (WeakMapMethods.has(HANDED_OWN_LISTENERS, entry))
		return table !== undefined && holdsTableEntry(table, WeakMapMethods.get(HANDED_OWN_LISTENERS, entry))
			? WeakMapMethods.get(HANDED_OWN_LISTENERS, entry)
			: entry;
	return entry;
}

/**
 * Whether an entry is already in a table: under a key of its own, or in a list the table holds under one.
 * @param {object} table - The table.
 * @param {Function} entry - The entry.
 * @returns {boolean} True when it is.
 * @private
 */
function holdsTableEntry(table, entry) {
	const keys = Reflect.ownKeys(table);
	for (let index = 0; index < keys.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(table, keys[index]);
		if (described === undefined || !("value" in described)) continue;
		if (described.value === entry) return true;
		if (Arrays.isArray(described.value)) {
			const list = described.value;
			for (let ofIndex = 0; ofIndex < list.length; ofIndex++) if (list[ofIndex] === entry) return true;
		}
	}
	return false;
}

/**
 * The value a held table or list stands for once a listener's stand-in is taken off: what a write through one stores.
 * A list the writer built (`[existing, listener]`) is stored as a copy of it holding the entries the table holds, and
 * its other data members as they are (Node's `warned` among them), so the writer's own list is never changed and never
 * becomes the emitter's: a listener registered later is never added to a list the writer still holds. An accessor of
 * the list's is left out of the copy, and so is any function of the writer's under another key than an index (`push`
 * among them): Node calls what the table holds with the listener it registers, and a function of the writer's there
 * would be handed it (#1761). Every list is copied, whoever's code makes the write and whatever it holds: a list Node's
 * own methods build is copied too, and Node marks its own list `warned` after storing it, so at a limit of one listener
 * the warning about too many listeners comes once more than without slothlet. An array-like object of the writer's own
 * is stored as a view of it whose methods run with what the writer may have of what they are handed (see
 * {@link heldObjectMethods}), so Node's call of its `push` hands it a stand-in for a listener of another module's,
 * never the listener itself.
 * @param {object} slothlet - The instance.
 * @param {object|undefined} definer - The identity of the module that makes the write.
 * @param {*} value - The value written.
 * @param {object} table - The table the write lands on.
 * @param {boolean} [asMethod] - Whether the write is of the member of a list Node calls with the listener it registers
 *   (`push`), which runs with what the writer may have of what it is handed.
 * @returns {*} What the emitter's table holds.
 * @private
 */
function unheldListener(slothlet, definer, value, table, asMethod) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	if (typeof value === "function") {
		const entry = unheldEntry(value, table);
		// A method of the writer's own under the key Node calls with the listener it registers runs with what the
		// writer may have of what it is handed (#1761); anywhere else the writer's own function is stored as it is.
		if (entry === value && asMethod === true && definer?.currentWrapper != null) return heldMethodOf(slothlet, definer, value);
		return entry;
	}
	// A held list (`events[type] = list`, as Node writes one it read) is the emitter's own list.
	if (WeakMapMethods.has(HELD_TABLE_RAWS, value)) return WeakMapMethods.get(HELD_TABLE_RAWS, value);
	if (!Arrays.isArray(value)) return heldObjectMethods(slothlet, definer, value);
	const copy = [];
	const keys = Reflect.ownKeys(value);
	for (let index = 0; index < keys.length; index++) {
		const key = keys[index];
		if (key === "length") continue;
		const described = Reflect.getOwnPropertyDescriptor(value, key);
		if (described === undefined || !("value" in described)) continue;
		if (!isIndexKey(key) && key !== "warned" && typeof described.value === "function") continue;
		Reflect.defineProperty(copy, key, { __proto__: null, ...described, value: unheldEntry(described.value, table), configurable: true });
	}
	copy.length = value.length;
	return copy;
}

/**
 * Whether a key of a list is one of its index entries: a canonical array index, which Node's own methods write and
 * read as the list's entries.
 * @param {string|symbol} key - The key.
 * @returns {boolean} True when it is.
 * @private
 */
function isIndexKey(key) {
	return typeof key === "string" && RegExpMethods.exec(/^(?:0|[1-9]\d*)$/, key) !== null;
}

/**
 * An object of a module's own written into a listener table, whose `push` Node calls with the listener it registers
 * (#1761): a view of it whose function members run with what the module that wrote it may have of what they are handed
 * (see {@link heldMethodOf}) — a stand-in for a listener of another module's, the function itself otherwise — and the
 * rest as they are. An object with no `push` is stored as it is: Node calls no method of it, as without slothlet.
 * @param {object} slothlet - The instance.
 * @param {object|undefined} definer - The identity of the module that wrote it.
 * @param {object} value - The object written.
 * @returns {*} What the table holds.
 * @private
 */
function heldObjectMethods(slothlet, definer, value) {
	if (definer?.currentWrapper == null || typeof value.push !== "function") return value;
	return new NativeProxy(value, {
		__proto__: null,
		get: (target, prop, receiver) => {
			const found = Reflect.get(target, prop, receiver);
			// The module that wrote it reads its own methods as they are; anyone else's read of one runs it with what
			// that module may have of what it is handed (see {@link heldMethodOf}).
			if (typeof found !== "function" || currentReader(slothlet)?.currentWrapper === definer.currentWrapper) return found;
			return heldMethodOf(slothlet, definer, found);
		}
	});
}

/**
 * A method of an object or prototype a module put where Node calls it with a listener it registers (#1761), run with
 * what that module may have of what it is handed: each function it is handed is what the module that put it there may
 * have of it — a stand-in for a listener of another module's, the function itself otherwise — so the call never hands
 * the module the listener itself. The method itself runs as it is, with the receiver it was called on.
 * @param {object} slothlet - The instance.
 * @param {object} definer - The identity of the module that put it there.
 * @param {Function} method - The method.
 * @returns {Function} The method as Node calls it.
 * @private
 */
function heldMethodOf(slothlet, definer, method) {
	let byInstance = WeakMapMethods.get(HELD_METHODS, method);
	if (byInstance === undefined) WeakMapMethods.set(HELD_METHODS, method, (byInstance = new WeakMap()));
	const known = WeakMapMethods.get(byInstance, definer.currentWrapper);
	if (known !== undefined) return known;
	const held = function (...args) {
		const handed = [];
		for (let index = 0; index < args.length; index++) listPush(handed, heldForDefiner(slothlet, definer, args[index]));
		return FunctionMethods.apply(method, this, handed);
	};
	WeakMapMethods.set(byInstance, definer.currentWrapper, held);
	return held;
}

/**
 * What each method {@link heldMethodOf} made runs, by the module that put it where Node calls it.
 * @type {WeakMap<Function, WeakMap<object, Function>>}
 * @private
 */
const HELD_METHODS = new WeakMap();

/**
 * A value written through a held table or list stored as it is, its entries as the table holds them: a list's entries
 * are put back in the list itself. For every write while the permission system is off, where nothing is held.
 * @param {*} value - The value written.
 * @returns {*} What the emitter's table holds.
 * @private
 */
function unheldInPlace(value, table) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	if (typeof value === "function") return unheldEntry(value, table);
	if (WeakMapMethods.has(HELD_TABLE_RAWS, value)) return WeakMapMethods.get(HELD_TABLE_RAWS, value);
	if (!Arrays.isArray(value) || util.types.isProxy(value)) return value;
	for (let index = 0; index < value.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(value, String(index));
		if (described === undefined || !("value" in described) || !described.writable) continue;
		const entry = unheldEntry(described.value, table);
		if (entry !== described.value) value[index] = entry;
	}
	return value;
}

/**
 * What each held table or list ({@link eventsTableAnswer}) stands for: the table or list as the emitter holds it.
 * @type {WeakMap<object, object>}
 * @private
 */
const HELD_TABLE_RAWS = new WeakMap();

/**
 * The table a module's write of an emitter's `_events` through a view it was handed stores (#1761): a table of the
 * writer's own is stored as a copy of its data members holding the entries the table holds (see
 * {@link unheldListener}), so the writer never holds the emitter's table and a listener registered later is never
 * added to an object the writer still holds; a held table written back to the emitter it was read from is that
 * emitter's own table, and the table of another emitter is copied, the stand-ins its reader was handed kept as they
 * are (#1761).
 * @param {*} value - The value written.
 * @param {object} [emitter] - The emitter the write is of, when the write is one through its node.
 * @returns {*} What the emitter holds.
 * @private
 */
function eventsTableWritten(value, emitter) {
	if (value === null || typeof value !== "object") return value;
	const held = WeakMapMethods.has(HELD_TABLE_RAWS, value) ? WeakMapMethods.get(HELD_TABLE_RAWS, value) : null;
	if (held !== null && (emitter === undefined || held === Reflect.getOwnPropertyDescriptor(emitter, "_events")?.value)) return held;
	const copy = { __proto__: null };
	const keys = Reflect.ownKeys(value);
	for (let index = 0; index < keys.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(value, keys[index]);
		if (described === undefined || !("value" in described)) continue;
		Reflect.defineProperty(copy, keys[index], {
			__proto__: null,
			value: unheldListener(undefined, undefined, described.value, copy),
			writable: true,
			enumerable: true,
			configurable: true
		});
	}
	return copy;
}

/**
 * The held table or list made for each table (or list of listeners in it) a read through the emitter's own node handed,
 * by instance.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const HELD_TABLES = new WeakMap();

/**
 * The held table or list made for each table (or list of listeners in it) a read through a view handed across a module
 * line handed, by instance.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const HELD_VIEW_TABLES = new WeakMap();

/**
 * The function a module registered, read off what its emitter's table holds for it: slothlet's wrapper of a listener
 * (not a once wrapper, which the table holds without slothlet too) stands for the function it wraps.
 * @param {Function} held - The table's entry.
 * @returns {Function} The function the module registered.
 * @private
 */
function ownListenerOf(held) {
	const original = held.____slothletOriginal;
	if (typeof original === "function" && held.____slothletOnce !== true && held.listener === original) return original;
	return held;
}

/**
 * A listener of an emitter's table handed to a reader as the function that was registered ({@link ownListenerOf}),
 * with every layer of slothlet's taken off it; a write of it back through a held table or list stores the entry the
 * emitter held ({@link unheldEntry}).
 * @param {Function} held - The table's entry.
 * @returns {Function} The function that was registered.
 * @private
 */
function handedListener(held) {
	const registered = handedOnce(underlyingValue(ownListenerOf(held)));
	if (registered !== held) WeakMapMethods.set(HANDED_OWN_LISTENERS, registered, held);
	markHanded(registered);
	return registered;
}

/**
 * A once wrapper as a reader is handed it: the wrapper itself, unless what it reports through `.listener` is a layer of
 * slothlet's over the function that was registered (the function a module handed a method of a node it may not write,
 * say), when it is handed as a view of the wrapper that reports that function, so `wrapper.listener === listener`
 * holds as without slothlet. Calling the view calls the wrapper, and a write of it back stores the wrapper
 * ({@link unheldEntry}).
 * @param {Function} wrapper - The listener, a once wrapper or any other function.
 * @returns {Function} What the reader is handed.
 * @private
 */
function handedOnce(wrapper) {
	if (typeof wrapper !== "function" || WeakMapMethods.has(HANDED_ONCE_TARGETS, wrapper)) return wrapper;
	const described = Reflect.getOwnPropertyDescriptor(wrapper, "listener");
	if (described === undefined || !("value" in described) || typeof described.value !== "function") return wrapper;
	if (underlyingValue(described.value) === described.value) return wrapper;
	const known = WeakMapMethods.get(HANDED_ONCE_VIEWS, wrapper);
	if (known !== undefined) return known;
	const view = new NativeProxy(wrapper, {
		__proto__: null,
		get: (target, prop, receiver) => {
			const value = Reflect.get(target, prop, receiver === view ? target : receiver);
			if (prop !== "listener" || typeof value !== "function") return value;
			const fixed = Reflect.getOwnPropertyDescriptor(target, prop);
			return fixed !== undefined && !fixed.configurable && fixed.writable === false ? value : underlyingValue(value);
		},
		getOwnPropertyDescriptor: (target, prop) => {
			const own = Reflect.getOwnPropertyDescriptor(target, prop);
			if (prop === "listener" && own !== undefined && own.configurable && typeof own.value === "function")
				own.value = underlyingValue(own.value);
			return own;
		}
	});
	WeakMapMethods.set(HANDED_ONCE_VIEWS, wrapper, view);
	WeakMapMethods.set(HANDED_ONCE_TARGETS, view, wrapper);
	WeakMapMethods.set(HANDED_OWN_LISTENERS, view, wrapper);
	return view;
}

/**
 * The view {@link handedOnce} made of each once wrapper.
 * @type {WeakMap<Function, Function>}
 * @private
 */
const HANDED_ONCE_VIEWS = new WeakMap();

/**
 * What each view {@link handedOnce} made stands for.
 * @type {WeakMap<Function, Function>}
 * @private
 */
const HANDED_ONCE_TARGETS = new WeakMap();

/**
 * Record a listener a reader is handed as the function itself ({@link HANDED_LISTENERS}), with the function a once
 * wrapper reports through `.listener`: read through the view `self` hands out of it, that is handed on as it is too, so
 * `wrapper.listener === listener` holds as without slothlet.
 * @param {Function} listener - The listener.
 * @returns {void}
 * @private
 */
function markHanded(listener) {
	WeakSetMethods.add(HANDED_LISTENERS, listener);
	const wrapped = Reflect.getOwnPropertyDescriptor(listener, "listener")?.value;
	if (typeof wrapped === "function") WeakSetMethods.add(HANDED_LISTENERS, underlyingValue(wrapped));
}

/**
 * Every function {@link handedListener} handed a reader as the function that was registered: read through the view
 * `self` hands out of a held table or list, it is handed on as it is.
 * @type {WeakSet<Function>}
 * @private
 */
const HANDED_LISTENERS = new WeakSet();

/**
 * An emitter's listener table, `_events`, as code reading it through the emitter's node or a view of it gets it
 * (#1761): a view of what the read handed that hands each listener the reader may not have, alone or in a list, as a
 * stand-in every use of which is checked as a call of the node of the module that registered it ({@link heldListener}),
 * decided at each read, and the reader's own listener, and through the emitter's own node every listener the reader may
 * have, as the function that was registered. A write through the view reaches the table with stand-ins taken off and a
 * list stored as a copy, so Node's own methods run with the node as `this` work on the emitter as they would. A setter
 * or getter a module puts on the table or on a prototype it gives the table runs with what it is handed held for that
 * module. The host gets the emitter's own table. While the permission system is off nothing is held: a module gets a
 * view that hands each listener as the function that was registered and stores what is written as it is.
 * @param {object} slothlet - The instance.
 * @param {*} table - What reading `_events` gave.
 * @param {object} emitter - The emitter it was read from.
 * @param {boolean} [direct=false] - Whether the read was made through the emitter's own node, which hands each listener
 *   the reader may have as the function that was registered; a read through a view handed across a module line hands
 *   it as the view does.
 * @returns {*} The table as the reader gets it.
 * @private
 */
function eventsTableAnswer(slothlet, table, emitter, direct = false) {
	if (table === null || typeof table !== "object" || !slothlet) return table;
	const held = !!slothlet.handlers?.permissionManager?.isEnabled();
	// The emitter's own table, read off the emitter: what the read handed may be a layer of slothlet's over it, whose
	// entries are layers too. Whatever the emitter holds there is held, a Proxy put in place of the table among them;
	// a table the emitter reports through an accessor is the one the read handed, with slothlet's layers taken off.
	let raw = Reflect.getOwnPropertyDescriptor(emitter, "_events")?.value;
	if (raw === null || typeof raw !== "object") raw = underlyingValue(table);
	// The host reads the emitter's own table, and so the functions themselves.
	if (!currentReader(slothlet)?.currentWrapper) return held ? raw : table;
	// Every module reader gets the held view, whatever the table holds now: each read is decided as it is made, so a
	// table, or a list in it, kept before a listener is registered holds that listener to the rules once it is.
	return heldTable(slothlet, table, raw, 0, held ? (direct ? HELD_TABLES : HELD_VIEW_TABLES) : PLAIN_TABLES);
}

/**
 * The plain view made for each table (or list of listeners in it) a module read while the permission system was off
 * ({@link eventsTableAnswer}), by instance.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const PLAIN_TABLES = new WeakMap();

/**
 * The held view of a table, or of a list in it (see {@link eventsTableAnswer}), the same one for each table as a read
 * handed it. Each read is decided on what the emitter holds at that key, as the code reading it at that moment may have
 * it; one the reader may have is answered as the function that was registered or as the read handed it (see
 * {@link eventsTableAnswer}).
 * @param {object} slothlet - The instance.
 * @param {object} shown - The table or list as the read handed it.
 * @param {object} raw - The table or list as the emitter holds it.
 * @param {number} depth - 0 for the table, 1 for a list in it.
 * @param {WeakMap<object, WeakMap<object, object>>} tables - The views of this kind made so far: {@link HELD_TABLES} for a
 *   read through the emitter's own node, {@link HELD_VIEW_TABLES} for one through a view handed across a module line,
 *   {@link PLAIN_TABLES} for one made while the permission system is off.
 * @returns {object} The view.
 * @private
 */
function heldTable(slothlet, shown, raw, depth, tables) {
	let byInstance = WeakMapMethods.get(tables, shown);
	if (byInstance === undefined) WeakMapMethods.set(tables, shown, (byInstance = new WeakMap()));
	const known = WeakMapMethods.get(byInstance, slothlet);
	if (known !== undefined) return known;
	const direct = tables === HELD_TABLES;
	const plain = tables === PLAIN_TABLES;
	/**
	 * What the view answers for a member: a stand-in for a listener the reader may not have, a held list for a list
	 * holding one, and what the read handed otherwise.
	 * @param {string|symbol} prop - The member.
	 * @param {*} value - What the table as the read handed it holds there.
	 * @returns {*} The answer.
	 */
	const answer = (prop, value) => {
		const described = Reflect.getOwnPropertyDescriptor(raw, prop);
		if (described === undefined || !("value" in described)) return value;
		const held = described.value;
		if (typeof held === "function") {
			// Nothing is held while the permission system is off: the function that was registered, as without slothlet.
			if (plain) return handedListener(held);
			// A stand-in the table holds is answered as it is: its every use is refused, whoever reads, and a read of
			// what it stands for is refused to the reader it was handed against (#1761).
			if (WeakMapMethods.has(LISTENER_STAND_IN_TARGETS, held)) return held;
			const owner = listenerOwnerOf(held, slothlet);
			if (!owner) return value;
			// The reader's own listener, and through the emitter's node every listener the reader may have, is the
			// function that was registered (`_events.evt === listener`, as without slothlet).
			if (!readsOwnListener(slothlet, owner)) {
				const standIn = heldListener(slothlet, held);
				if (standIn !== held) return standIn;
				if (!direct) return value;
			}
			return handedListener(held);
		}
		if (depth === 0 && Arrays.isArray(held) && value !== null && typeof value === "object")
			return heldTable(slothlet, value, held, 1, tables);
		return value;
	};
	/**
	 * What a write through the view stores: what the table holds for a stand-in or a function that was registered, a
	 * list as a copy holding the same, and everything as it is while the permission system is off.
	 * @param {*} value - The value written.
	 * @param {string|symbol} [prop] - The member the write is of, for a method of the writer's own Node calls.
	 * @returns {*} What the emitter's table holds.
	 */
	const stored = (value, prop) => {
		if (plain) return unheldInPlace(value, raw);
		return unheldListener(slothlet, currentReader(slothlet), value, raw, depth === 1 && prop === "push");
	};
	/**
	 * The `this` a getter or setter a module put on the table runs with: the view, in place of the table it stands for.
	 * @param {*} receiver - The receiver the engine handed.
	 * @returns {*} The receiver.
	 */
	const receiverOf = (receiver) => (receiver === raw || receiver === shown ? view : receiver);
	const set = (target, prop, value, receiver) => {
		// `__proto__` set through the language's own setter changes the prototype, as the trap below does.
		if (prop === "__proto__" && receiver === view && Reflect.getPrototypeOf(target) !== null && isObjectProtoSetter(target)) {
			if (value === null || typeof value === "object") return handler.setPrototypeOf(target, value);
			return true;
		}
		return Reflect.set(target, prop, stored(value, prop), receiver === view ? target : receiver);
	};
	const defineProperty = (target, prop, descriptor) => {
		if ("value" in descriptor) {
			// A read-only definition stores what was defined while nothing is held: the engine holds the target to the
			// value the descriptor reports, so what the write stores is the value that was defined (#1761).
			const value =
				plain && (descriptor.configurable === false || descriptor.writable === false) ? descriptor.value : stored(descriptor.value, prop);
			// A listener entry is never fixed (#1761): a fixed member is answered as it is held to every reader, and
			// the listener another module registered is none any reader may have.
			if (
				!plain &&
				(descriptor.configurable === false || descriptor.writable === false) &&
				typeof value === "function" &&
				listenerEntryOf(value, slothlet) !== undefined
			)
				return false;
			return Reflect.defineProperty(target, prop, { __proto__: null, ...descriptor, value });
		}
		// A getter or setter a module puts on the table runs with what it is handed held for that module (#1761).
		if (!plain && ("get" in descriptor || "set" in descriptor)) {
			const definer = currentReader(slothlet);
			if (definer?.currentWrapper) {
				const into = { __proto__: null, ...descriptor };
				if (typeof descriptor.get === "function") into.get = heldAccessor(slothlet, definer, descriptor.get, false, receiverOf);
				if (typeof descriptor.set === "function") into.set = heldAccessor(slothlet, definer, descriptor.set, true, receiverOf);
				// Defined through what the read handed, so it is described and listed through the view, and on the table
				// itself as it is defined, which Node reads and writes as it is.
				const done = Reflect.defineProperty(target, prop, into);
				if (done && target !== raw) {
					const now = Reflect.getOwnPropertyDescriptor(raw, prop);
					if (now === undefined || now.get !== into.get || now.set !== into.set) Reflect.defineProperty(raw, prop, into);
				}
				return done;
			}
		}
		return Reflect.defineProperty(target, prop, descriptor);
	};
	const handler = {
		__proto__: null,
		get: (target, prop, receiver) => {
			// A listener read through the emitter's own node is answered from what the emitter holds, without reading it
			// through what the read handed, which would make a node of it.
			if (direct || plain) {
				const held = Reflect.getOwnPropertyDescriptor(raw, prop);
				if (held !== undefined && "value" in held && typeof held.value === "function") {
					const fixed = held.configurable ? undefined : Reflect.getOwnPropertyDescriptor(target, prop);
					if (fixed === undefined || fixed.configurable || fixed.writable !== false) return answer(prop, held.value);
				}
			}
			const value = Reflect.get(target, prop, receiver === view ? target : receiver);
			// A member held fixed is answered as it is held (a Proxy invariant).
			const described = Reflect.getOwnPropertyDescriptor(target, prop);
			if (described !== undefined && !described.configurable && described.writable === false) return value;
			return answer(prop, value);
		},
		getOwnPropertyDescriptor: (target, prop) => {
			const described = Reflect.getOwnPropertyDescriptor(target, prop);
			if (described === undefined || !described.configurable) return described;
			if ("value" in described) described.value = answer(prop, described.value);
			else {
				// A getter or setter the module put on the table is described as the one it defined.
				if (WeakMapMethods.has(HELD_ACCESSORS, described.get)) described.get = WeakMapMethods.get(HELD_ACCESSORS, described.get);
				if (WeakMapMethods.has(HELD_ACCESSORS, described.set)) described.set = WeakMapMethods.get(HELD_ACCESSORS, described.set);
			}
			return described;
		},
		set,
		defineProperty,
		// A table holding a listener entry is never made non-extensible (#1761): a fixed member is answered as it is
		// held to every reader, and the listener another module registered is none any reader may have. Making it
		// non-extensible is refused before anything is fixed, so the table is left as it was.
		preventExtensions: (target) => {
			if (!plain && holdsListenerEntry(slothlet, raw)) return false;
			return Reflect.preventExtensions(target);
		},
		// A prototype a module gives the table runs what it holds with what it is handed held for that module (#1761).
		setPrototypeOf: (target, prototype) => {
			const definer = plain ? undefined : currentReader(slothlet);
			if (!definer?.currentWrapper || prototype === null || typeof prototype !== "object") return Reflect.setPrototypeOf(target, prototype);
			return Reflect.setPrototypeOf(target, heldPrototype(slothlet, definer, prototype, receiverOf));
		},
		getPrototypeOf: (target) => {
			const prototype = Reflect.getPrototypeOf(target);
			if (!Reflect.isExtensible(target) || !WeakMapMethods.has(HELD_PROTOTYPES, prototype)) return prototype;
			return WeakMapMethods.get(HELD_PROTOTYPES, prototype);
		}
	};
	const view = new NativeProxy(shown, handler);
	WeakMapMethods.set(HELD_TABLE_RAWS, view, raw);
	WeakMapMethods.set(byInstance, slothlet, view);
	return view;
}

/**
 * Whether an assignment to `__proto__` on an object runs the language's own `__proto__` setter (the object inherits it
 * and holds no `__proto__` of its own).
 * @param {object} object - The object.
 * @returns {boolean} True when it does.
 * @private
 */
function isObjectProtoSetter(object) {
	for (let at = object, depth = 0; at !== null && depth < 64; depth++) {
		if (util.types.isProxy(at)) return false;
		const described = Reflect.getOwnPropertyDescriptor(at, "__proto__");
		if (described !== undefined) return described.set === ObjectProtoSetter;
		at = Reflect.getPrototypeOf(at);
	}
	return false;
}

/**
 * What a getter or setter a module put on a table or list, or on a prototype it gave one, is handed, held for that
 * module (#1761): a listener as the module would read it (a stand-in for one it may not have, the function that was
 * registered otherwise), a list as a copy holding the same.
 * @param {object} slothlet - The instance.
 * @param {object} definer - The identity of the module that put it there.
 * @param {*} value - What Node stores.
 * @returns {*} What the module's code is handed.
 * @private
 */
function heldForDefiner(slothlet, definer, value) {
	return readOnBehalf(definer, () => {
		const one = (entry) => {
			if (typeof entry !== "function") return entry;
			// A stand-in is answered as it is: its every use is refused, whoever reads (#1761).
			if (WeakMapMethods.has(LISTENER_STAND_IN_TARGETS, entry)) return entry;
			const holder = WeakMapMethods.has(HELD_TABLE_RAWS, entry) ? WeakMapMethods.get(HELD_TABLE_RAWS, entry) : entry;
			const standIn = heldListener(slothlet, holder);
			return standIn !== holder ? standIn : handedListener(holder);
		};
		if (Arrays.isArray(value))
			return mapList(WeakMapMethods.has(HELD_TABLE_RAWS, value) ? WeakMapMethods.get(HELD_TABLE_RAWS, value) : value, one);
		return one(value);
	});
}

/**
 * A getter or setter a module put on a table or list, run as that module reads it (see {@link heldForDefiner}): with
 * the view in place of the table as `this`, handed what is stored held for that module.
 * @param {object} slothlet - The instance.
 * @param {object} definer - The identity of the module that defined it.
 * @param {Function} accessor - The getter or setter.
 * @param {boolean} setter - Whether it is a setter.
 * @param {function(*): *} receiverOf - The `this` it runs with, from the one the engine hands.
 * @returns {Function} The accessor run so.
 * @private
 */
function heldAccessor(slothlet, definer, accessor, setter, receiverOf) {
	const held = setter
		? function (value) {
				return readOnBehalf(definer, () => FunctionMethods.call(accessor, receiverOf(this), heldForDefiner(slothlet, definer, value)));
			}
		: function () {
				return readOnBehalf(definer, () => FunctionMethods.call(accessor, receiverOf(this)));
			};
	WeakMapMethods.set(HELD_ACCESSORS, held, accessor);
	return held;
}

/**
 * What each getter or setter {@link heldAccessor} made runs: the one the module defined.
 * @type {WeakMap<Function, Function>}
 * @private
 */
const HELD_ACCESSORS = new WeakMap();

/**
 * A prototype a module gave a table or list, as the table inherits through it (#1761): a write that would reach a
 * setter on it (or on one further up, or a Proxy's `set` trap) hands what is stored held for that module, and a read
 * that would run a getter there runs it with the view as `this`. A write nothing on the prototype takes is stored on
 * the table as it is.
 * @param {object} slothlet - The instance.
 * @param {object} definer - The identity of the module that gave it.
 * @param {object} prototype - The prototype.
 * @param {function(*): *} receiverOf - The receiver a getter or setter runs with, from the one the engine hands.
 * @returns {object} The prototype as the table inherits through it.
 * @private
 */
function heldPrototype(slothlet, definer, prototype, receiverOf) {
	const held = new NativeProxy(prototype, {
		__proto__: null,
		get: (target, prop, receiver) => {
			// The module that gave the prototype reads what it holds as it is; anyone else's read of a function on it
			// runs it with what that module may have of what it is handed (#1761), as Node's call of a method it found
			// there is.
			const reader = currentReader(slothlet)?.currentWrapper;
			const own = reader != null && reader === definer.currentWrapper;
			return readOnBehalf(definer, () => {
				const found = Reflect.get(target, prop, receiverOf(receiver));
				if (typeof found !== "function" || own) return found;
				return heldMethodOf(slothlet, definer, found);
			});
		},
		set: (target, prop, value, receiver) => {
			if (!capturesWrite(target, prop)) return Reflect.set(target, prop, value, receiver);
			return readOnBehalf(definer, () => Reflect.set(target, prop, heldForDefiner(slothlet, definer, value), receiverOf(receiver)));
		}
	});
	WeakMapMethods.set(HELD_PROTOTYPES, held, prototype);
	return held;
}

/**
 * What each prototype {@link heldPrototype} made stands for: the one the module gave.
 * @type {WeakMap<object, object>}
 * @private
 */
const HELD_PROTOTYPES = new WeakMap();

/**
 * Whether a write of `prop` to an object inheriting from `object` reaches code: a setter on it or further up, or a
 * Proxy there, whose `set` trap sees the value. A data member found first, or none at all, takes it as data.
 * @param {object} object - Where the lookup starts.
 * @param {string|symbol} prop - The member.
 * @returns {boolean} True when it does.
 * @private
 */
function capturesWrite(object, prop) {
	for (let at = object, depth = 0; at !== null && depth < 64; depth++) {
		if (util.types.isProxy(at)) return true;
		const described = Reflect.getOwnPropertyDescriptor(at, prop);
		if (described !== undefined) return !("value" in described);
		at = Reflect.getPrototypeOf(at);
	}
	return false;
}

/**
 * Whether a read of `prop` on a value reads an emitter's listener table: `_events` of an `EventEmitter`.
 * @param {*} holder - The value read from (the emitter, not a view of it).
 * @param {string|symbol} prop - The member.
 * @returns {boolean} True for one.
 * @private
 */
function readsEventsTable(holder, prop) {
	return prop === "_events" && !!EventEmitter && holder !== null && typeof holder === "object" && inherits(holder, EventEmitter);
}

/**
 * What a read of `prop` through a node hands back, once an emitter's listener table is held (#1761): a read of the
 * `_events` of the emitter the node stands for is answered as {@link eventsTableAnswer} decides; any other read as it is.
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member read.
 * @param {*} value - What the read gave.
 * @returns {*} The answer.
 * @private
 */
function nodeEventsRead(wrapper, prop, value) {
	if (prop !== "_events" || value === null || typeof value !== "object") return value;
	const emitter = underlyingValue(wrapper.____slothletInternal.impl);
	if (!readsEventsTable(emitter, prop)) return value;
	return eventsTableAnswer(wrapper.____slothlet, value, emitter, true);
}

/**
 * A write of an emitter's listener table, `_events`, through the emitter's node (#1761): the emitter holds what is
 * written, as an assignment to the emitter itself does (`em._events = table`, or the same with `Object.defineProperty`).
 * While the permission system is on, what a module writes is stored as {@link eventsTableWritten} decides; otherwise as
 * it is written.
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member written.
 * @param {*} value - The value written.
 * @param {PropertyDescriptor} [descriptor] - The definition, for `Object.defineProperty`.
 * @returns {boolean|undefined} Whether the emitter took it, or undefined when the write is no write of an emitter's table.
 * @private
 */
function nodeEventsWrite(wrapper, prop, value, descriptor) {
	if (prop !== "_events" || value === null || typeof value !== "object") return undefined;
	const emitter = underlyingValue(wrapper.____slothletInternal.impl);
	if (!readsEventsTable(emitter, prop)) return undefined;
	const slothlet = wrapper.____slothlet;
	const held = !!slothlet?.handlers?.permissionManager?.isEnabled() && !!currentReader(slothlet)?.currentWrapper;
	const stored = held
		? eventsTableWritten(value, emitter)
		: WeakMapMethods.has(HELD_TABLE_RAWS, value)
			? WeakMapMethods.get(HELD_TABLE_RAWS, value)
			: underlyingValue(value);
	if (descriptor === undefined) return Reflect.set(emitter, prop, stored);
	return Reflect.defineProperty(emitter, prop, { __proto__: null, ...descriptor, value: stored });
}

/**
 * The answer {@link emitterListenerAnswer} hands a reader one of whose listener reads is held: each listener whose
 * registering module is not of the instance is the function itself, and every other one is the function itself while
 * the reader may call the node that registered it — the reader's own among them, as it may call its own node — and a
 * stand-in every use of which is checked as a call of that node otherwise (#700).
 * @param {{slothlet: object}} record - The member view's own record.
 * @param {Array<*>} result - What the method returned.
 * @returns {Array<*>} The answer.
 * @private
 */
function heldListenerAnswer(record, result) {
	const { slothlet } = record;
	const answer = mapList(result, (entry) => {
		// A stand-in the table holds is answered as it is: a use of it is checked as any other, and nothing of it is
		// read here (a read of what it stands for is a use of it).
		if (WeakMapMethods.has(LISTENER_STAND_IN_TARGETS, entry)) return entry;
		const held = heldListener(slothlet, entry);
		if (held !== entry || typeof entry !== "function") return held;
		// A listener the reader may have is the function itself, read through the view `self` hands out of the list too.
		const handed = handedOnce(entry);
		markHanded(handed);
		return handed;
	});
	WeakSetMethods.add(HANDED_LISTS, answer);
	return answer;
}

/**
 * Every list {@link heldListenerAnswer} handed a reader: a listener in it the reader may have is handed on as it is
 * through the view `self` hands out of the list.
 * @type {WeakSet<object>}
 * @private
 */
const HANDED_LISTS = new WeakSet();

/**
 * The value a member view stands for ({@link selfMemberView}), or the value itself when it is no such view.
 * @param {*} value - The value.
 * @returns {*} What is behind it.
 * @private
 */
function behindMemberView(value) {
	// A full-isolation run's view of a value stands for what it reads through (see registerRunView).
	while (WeakMapMethods.has(RUN_VIEWS, value)) value = WeakMapMethods.get(RUN_VIEWS, value);
	return WeakMapMethods.get(SELF_MEMBER_VIEWS, value)?.value ?? value;
}

/**
 * The prototype an emitter a node fronts holds, read from the emitter's own `[[Prototype]]`, so none of the module's code
 * runs to find it. `undefined` for any other node.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {object|undefined} The prototype, or `undefined`.
 * @private
 */
function emitterOwnPrototype(wrapper) {
	const impl = wrapper.____slothletInternal.impl;
	if (impl === null || typeof impl !== "object" || !EventEmitter || !inherits(impl, EventEmitter)) return undefined;
	return Reflect.getPrototypeOf(impl);
}

/**
 * Whether reading `__proto__` on a value reaches the engine's own `Object.prototype.__proto__`, found by descriptors so
 * none of the module's code runs to find it: no prototype below `Object.prototype` holds a `__proto__` of its own. A
 * Proxy among the prototypes answers for the prototype it stands as, the value's prototype, as a Proxy forwarding to
 * its target does.
 * @param {object} value - The value, not a Proxy.
 * @returns {boolean} Whether `value.__proto__` is its prototype.
 * @private
 */
function readsEngineProto(value) {
	for (let holder = value, depth = 0; holder !== null && depth < 64; depth++) {
		if (holder !== value && util.types.isProxy(holder)) return true;
		if (Reflect.getOwnPropertyDescriptor(holder, "__proto__")) return holder === Objects.prototype;
		holder = Reflect.getPrototypeOf(holder);
	}
	return false;
}

/**
 * The function a callable node's impl stands for: the impl itself, or the `default` of a `{ default: fn }` impl (the
 * CJS shape), or null for any other impl.
 * @param {*} impl - The node's impl.
 * @returns {Function|null} The function.
 * @private
 */
function functionOf(impl) {
	if (typeof impl === "function") return impl;
	return impl && typeof impl === "object" && typeof impl.default === "function" ? impl.default : null;
}

/**
 * The `Symbol.hasInstance` a loaded callable node answers for each function, the same one every read.
 * @type {WeakMap<Function, Function>}
 * @private
 */
const HAS_INSTANCE_BY_IMPL = new WeakMap();

/**
 * The language's own `Function.prototype[Symbol.hasInstance]`, taken before any module runs.
 * @type {Function}
 * @private
 */
const FUNCTION_HAS_INSTANCE = INTRINSIC_HAS_INSTANCE;

/**
 * The serializer behind each `toJSON` a node hands out, by that function: it takes the reader to redact for and the
 * node to read arrays through, so a node a module kept serializes for that module wherever it is serialized.
 * @type {WeakMap<Function, function(Array<{currentWrapper: object, context: object}|undefined>, object): *>}
 * @private
 */
const SERIALIZERS = new WeakMap();

/**
 * The `toJSON` functions a node hands out for its underlying data that are the framework's own, not a module's:
 * a run's view replaces each with its own walk (#1367). A module's own `toJSON` is only in SERIALIZERS.
 * @type {WeakSet<Function>}
 * @private
 */
const FRAMEWORK_SERIALIZERS = new WeakSet();

/**
 * Per-reader views over shared child wrappers.
 *
 * Shape: `WeakMap<capturingModule, WeakMap<ceiling, WeakMap<childWrapper, view>>>` — the ceiling level is the
 * capturing module itself when the read had no ceiling (#597). Child wrappers are memoized onto
 * their parent and shared by every reader, so the reader's identity cannot be stamped on the wrapper
 * itself — it goes on a thin per-reader view instead. The cache is what keeps `self.a.b === self.a.b`
 * true; a fresh view per read would break every comparison, `Map` key, and de-duplication a consumer
 * does on an api function. Weak on both keys so neither a module nor a leaf is kept alive by it.
 *
 * @type {WeakMap<object, WeakMap<object, WeakMap<object, object>>>}
 * @private
 */
const capturedViews = new WeakMap();

/**
 * The views {@link capturedView} built that gate nothing, per reader and node: the same cache as
 * {@link capturedViews}, for the views a module's `self` works through where no captured view stands for a node.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const guardViews = new WeakMap();

/**
 * The views {@link capturedView} built that hold their reader alongside whoever accesses through them, per
 * reader, ceiling and node: the same cache as {@link capturedViews}, for a top-level node a module reads through `self`.
 * @type {WeakMap<object, WeakMap<object, WeakMap<object, object>>>}
 * @private
 */
const heldViews = new WeakMap();

/**
 * Every view {@link capturedView} built that gates nothing or is held, so storing one stores the node it guards, as
 * storing a view `self` handed out does ({@link unwrapSelfView}).
 * @type {WeakSet<object>}
 * @private
 */
const GUARD_VIEWS = new WeakSet();

/**
 * The node behind each per-reader view {@link capturedView} built, so a view reached through
 * `self` can be told apart from host data and held to `self`'s rule ({@link selfView}).
 * @type {WeakMap<object, object>}
 * @private
 */
const capturedViewChildren = new WeakMap();

/**
 * The node each captured view ({@link capturedView}) stands for, as it sits in the tree.
 * @type {WeakMap<object, object>}
 * @private
 */
const capturedViewTargets = new WeakMap();

/**
 * The shadow each captured view ({@link capturedView}) stands over, so a view built over a captured view
 * ({@link selfView}) can stand over it too.
 * @type {WeakMap<object, object>}
 * @private
 */
const capturedViewShadows = new WeakMap();

/**
 * The members every function holds of its own, which an inspect snapshot of a function node takes from its stand-in.
 * @type {Set<string>}
 * @private
 */
const FUNCTION_OWN_KEYS = setFrom(["name", "length", "prototype", "arguments", "caller"]);

/**
 * A call made through a node a module read while no call runs (#726): when the code making it is a module's (see
 * {@link hostRunDefiner}), the call is entered as that code's definer, as the `self` read that reached the node
 * was, so the target's `metadata.caller()` names the identity its checks used. Anywhere else the call is made as it is.
 * @param {object} target - The wrapper of the node called.
 * @param {Function} call - Makes the call.
 * @returns {Function} What makes the call.
 * @private
 */
function callAsDefiner(target, call) {
	return () => {
		const slothlet = target.____slothlet;
		// A caller identity already handed to the call (one resolved before an await) stands.
		const resolved = rulesShared.handedEntry !== null && rulesShared.handedEntry.wrapper === target ? null : {};
		const held = {};
		const leaf = hostRunDefiner(slothlet, false, resolved, held);
		const instanceID = leaf ? makerInstanceID(slothlet) : null;
		// The call is made as it is, by the code whose identity was just read: the target's gate takes that identity
		// as it starts, with nothing but slothlet's own code run in between, instead of reading the stack again.
		if (instanceID === null) return resolved?.identity ? target.___applyWithEntry(resolved, call) : call();
		return slothlet.contextManager.runInContext(
			instanceID,
			call,
			undefined,
			[],
			leaf,
			true,
			false,
			held.ceiling ?? null,
			null,
			false,
			true
		);
	};
}

/**
 * The prototype a closed node's captured view fixes on its shadow (#667, #725): the handle of an emitter's own prototype,
 * or of a class instance's, the same one every holder of the node is handed.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object} prototype - The prototype, as the module holds it.
 * @returns {object} What the view fixes.
 * @private
 */
function closedPrototypeHandle(wrapper, prototype) {
	const found = wrapper.___instancePrototypeSite();
	if (found === undefined || found.prototype !== prototype) return wrapper.___emitterPrototypeHandle(prototype);
	recordPrototypePath(wrapper.____slothlet, prototype, found.site);
	return prototypeHandleOf(wrapper.____slothlet, prototype);
}

/**
 * The prototype a node holds, read by slothlet itself without the reader's check (#632): a view mirroring a closed
 * node onto its shadow has to hold what the node holds. Only the node's own trap runs for the read, so no module code
 * can run while it is unchecked.
 * @param {object} node - A node's proxy.
 * @returns {object|null} Its prototype.
 * @private
 */
function heldPrototypeOf(node) {
	const previous = nodesShared.heldPrototypeRead;
	nodesShared.heldPrototypeRead = resolveWrapper(node);
	try {
		return Reflect.getPrototypeOf(node);
	} finally {
		nodesShared.heldPrototypeRead = previous;
	}
}

/**
 * An empty function named as `fn` is: what `util.inspect` shows of a function, to hold the members a reader may read.
 * @param {Function} fn - The function.
 * @returns {Function} An empty function of the same name.
 * @private
 *
 * @example
 * namedFunction(function load() {}).name; // "load"
 */
function namedFunction(fn) {
	const name = typeof fn.name === "string" ? fn.name : "";
	// A class shows as a class, an async or generator function as one, and a function with no `prototype` (an arrow,
	// a method) shows none.
	if (RegExpMethods.exec(/^class\b/, functionSource(fn)) !== null) return { [name]: class {} }[name];
	if (util.types.isAsyncFunction(fn) && util.types.isGeneratorFunction(fn)) return { [name]: async function* () {} }[name];
	if (util.types.isAsyncFunction(fn)) return { [name]: async () => {} }[name];
	if (util.types.isGeneratorFunction(fn)) return { [name]: function* () {} }[name];
	if (!Objects.hasOwn(fn, "prototype")) return { [name]: () => {} }[name];
	return { [name]: function () {} }[name];
}

/**
 * Build (or reuse) the view of a child wrapper that remembers who read it.
 *
 * Only `apply`, `construct`, and `get` are trapped; every other operation falls through to the child
 * unchanged, so the view is indistinguishable from it apart from carrying the reader's identity.
 * `get` re-wraps so a captured *namespace* keeps its floor down the whole path — capturing
 * `self.db.write` and calling `.insert()` later has to be refused for the same reason capturing the
 * leaf directly is.
 *
 * A change made through the view with no standing of its own is its reader's, and goes through only under a
 * path the reader owns ({@link refuseWriteWithoutStanding}): a member the child holds fixed is handed
 * out as the view of the child the view's own target holds, so such a change has no other view to meet.
 *
 * Built with `gated` false, the view gates no read and no call, and reads and calls as the child does: it only
 * holds those changes to its reader, for `self` where no captured view stands for a node (#625).
 *
 * @param {object} child - Shared child UnifiedWrapper.
 * @param {object} capturedCaller - Module that read it.
 * Built with `gated` `"held"`, the view gates reads and calls against its reader as well as against whoever makes
 * them, and never takes an access the stack cannot attribute as its reader's: it holds a node a module read through
 * `self` to that module, without vouching for code the module's own call did not run.
 *
 * @param {boolean|"held"} [gated=true] - Whether reads and calls through the view are gated against its reader.
 * @param {object|ReadonlyArray<object>|null} [ceiling=null] - The calls the reading code ran inside, when the code was supplied to it
 *   by the reader (#597); enforced alongside the reader.
 * @returns {object} The per-reader view.
 * @private
 */
function capturedView(child, capturedCaller, gated = true, ceiling = null) {
	// One ceiling per set of calls, without the reader's own: the cache key below.
	ceiling = Reflect.apply(combineCeilings, undefined, identityCeilings({ currentWrapper: capturedCaller, ceiling }));
	const views = gated === "held" ? heldViews : gated ? capturedViews : guardViews;
	let byCeiling = WeakMapMethods.get(views, capturedCaller);
	if (!byCeiling) {
		byCeiling = new WeakMap();
		WeakMapMethods.set(views, capturedCaller, byCeiling);
	}
	const ceilingKey = ceiling ?? capturedCaller;
	let byChild = WeakMapMethods.get(byCeiling, ceilingKey);
	if (!byChild) {
		byChild = new WeakMap();
		WeakMapMethods.set(byCeiling, ceilingKey, byChild);
	}
	const existing = WeakMapMethods.get(byChild, child);
	if (existing) return existing;

	// Enforcement reads `slothlet`, `apiPath`, and `filePath` off the internal wrapper. Those are
	// deliberately invisible through the proxy, so resolve to the object behind it once, here, rather
	// than reaching through the facade on every call.
	const inner = resolveWrapper(child);
	// What the view does to its child, made for the view's reader (#661) — only when the child is the node, or a proxy
	// of it from before it became callable (#533), whose traps take the reader first; never a stand-in for a node not
	// loaded yet, which runs its node's code before any gate.
	// A held view never answers for whoever accesses through it: the access is theirs, and the reader's as well.
	const asKept = (access) =>
		!gated || gated === "held" || WeakSetMethods.has(STAND_INS, child) ? access() : inner.___accessAsKept(capturedCaller, access);
	// A read through a stand-in says who it reads for to the stand-in alone (see standInKeptRead).
	const readKept = (access) => {
		if (gated === "held") {
			const previous = viewsShared.heldStandInRead;
			viewsShared.heldStandInRead = { wrapper: inner, reader: capturedCaller, ceiling };
			try {
				return access();
			} finally {
				viewsShared.heldStandInRead = previous;
			}
		}
		if (!gated || !WeakSetMethods.has(STAND_INS, child)) return asKept(access);
		const previous = viewsShared.standInKeptRead;
		viewsShared.standInKeptRead = { standIn: inner, reader: capturedCaller };
		try {
			return access();
		} finally {
			viewsShared.standInKeptRead = previous;
		}
	};
	// A change made through the view with no standing of its own is the reader's.
	const refuseWithoutStanding = (prop) => {
		if (VOUCHED_CHANGE === view) return;
		refuseWriteWithoutStanding(inner.____slothlet, inner, capturedCaller, prop);
	};

	// The view stands over a shadow, never the child (#655): a member the child holds fixed (a frozen node's, a
	// frozen array's element) is checked by the engine against the view's own target, so it is mirrored onto the
	// shadow as the view hands it out — a child node as its view — and the reader's identity goes with it too. A
	// shadow of the same kind keeps the view callable, constructible, and an array where the child is; a function's
	// shadow owns no `prototype`, so the view reports the child's own, or none where the child has none.
	let shadow;
	if (Arrays.isArray(child)) shadow = [];
	else if (typeof child !== "function") shadow = {};
	else if (isConstructor(child)) shadow = FunctionMethods.bind(function () {}, null);
	else shadow = () => {};
	let view = null;
	// `util.inspect` describes a proxy by its target, without its traps: the shadow describes what the reader can
	// read of the child instead, member by member through the view, leaving out what it may not read.
	const shown = (bare = false) => {
		// A stand-in kept from before its folder loaded shows the node it stands for once that node has loaded
		// (#1400): its reads answer the node at its path, and so does its print — its own impl stays empty until
		// it is retired, and the print of that would be the empty shell.
		let shownChild = child;
		let shownInner = inner;
		{
			const chain = WeakMapMethods.get(WAITING_CHAINS, child);
			const standIn = inner?.____slothletInternal;
			if (chain !== undefined && standIn.impl === null && standIn.mode === "lazy" && !standIn.state.materialized) {
				const node = standInNode(inner, chain);
				const atInner = node === null || node === undefined ? null : resolveWrapper(node);
				const atImpl = atInner?.____slothletInternal.impl;
				if (atInner !== null && atImpl !== null && atImpl !== undefined) {
					shownChild = node;
					shownInner = atInner;
				}
			}
		}
		// One member of the members object, read through the view: an accessor is shown as one, read through the
		// view only when inspect is asked to read getters; a hidden member stays hidden, shown only when inspect is
		// asked for those; a member the reader may not read is left out.
		let memberRefused = false;
		const shownMember = (target, key) => {
			try {
				let descriptor = Reflect.getOwnPropertyDescriptor(view, key);
				if (!descriptor) {
					// A member the view reads but does not describe (a lazy node's prototype accessors keep to the impl,
					// which the view does not mirror as descriptors) is shown as the read hands it, under the same gate.
					const read = view[key];
					if (read === undefined) return;
					Reflect.defineProperty(target, key, { __proto__: null, value: read, writable: true, enumerable: true, configurable: true });
					return;
				}
				const member =
					"value" in descriptor
						? { __proto__: null, value: view[key], writable: true }
						: { get: descriptor.get && (() => view[key]), set: descriptor.set && ((next) => (view[key] = next)) };
				Reflect.defineProperty(target, key, { __proto__: null, ...member, enumerable: descriptor.enumerable, configurable: true });
			} catch (error) {
				if (error?.code !== "PERMISSION_DENIED") throw error;
				// A member the reader may not read is left out; that one of the value's members was refused is kept,
				// so a built-in's print answers through the members rather than the value itself (#1400).
				memberRefused = true;
			}
		};
		// A function is shown by the name the module gave it, not the name of the api path it sits at.
		const impl = shownInner.____slothletInternal.impl;
		// An instance of a class keeps its class's prototype, so it shows as one; any other object shows as plain.
		const proto = impl !== null && typeof impl === "object" ? Reflect.getPrototypeOf(impl) : null;
		const out = Arrays.isArray(shownChild)
			? []
			: typeof shownChild === "function"
				? namedFunction(typeof impl === "function" ? impl : shownChild)
				: proto !== null && proto !== Objects.prototype
					? Objects.create(proto)
					: {};
		// A function's stand-in shows the methods its `prototype` holds, read through the view.
		if (typeof out === "function" && out.prototype) {
			try {
				const proto = view.prototype;
				if (proto !== null && typeof proto === "object") {
					for (let ofIndex = 0, ofList = Reflect.ownKeys(proto); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						const descriptor = key === "constructor" ? undefined : Reflect.getOwnPropertyDescriptor(proto, key);
						if (descriptor) Reflect.defineProperty(out.prototype, key, { __proto__: null, ...descriptor, configurable: true });
					}
				}
			} catch (error) {
				if (error?.code !== "PERMISSION_DENIED") throw error;
			}
		}
		for (let k = 0, childKeys = asKept(() => Reflect.ownKeys(shownChild)); k < childKeys.length; k++) {
			const key = childKeys[k];
			// A symbol member of the value's own is shown, as `util.inspect` shows one (#1166); any other symbol —
			// the view's own inspect hook among them — is no member and stays out, and so do a function's own
			// `name`, `length` and `prototype`, which the stand-in has of its own.
			if (typeof key === "symbol" && (key === util.inspect.custom || !shownInner.___hasOwnSymbolMember(key))) continue;
			if (typeof shownChild === "function" && SetMethods.has(FUNCTION_OWN_KEYS, key)) continue;
			if (key === util.inspect.custom || (Arrays.isArray(child) && key === "length")) continue;
			shownMember(out, key);
		}
		// A built-in keeps its state in prototype accessors (`URL`'s `href`, `origin`, …), which plain JS prints —
		// the members the reader may read are the prototype's own enumerable ones beside the value's own (#1401).
		// A class's methods are not enumerable, so a plain class still shows only what it holds of its own.
		// The prototype the members walk reads is the value's, not the handed child's: a lazy node's view hands a
		// shell the wrapper owns (a null-prototype object with nothing of its own), whose prototype says nothing
		// about the value — the impl's prototype is where a built-in's accessors live (#1401).
		// For a value of the engine's own — a kind the engine brands, or one whose prototype is the realm's — the
		// walk holds the accessors it may read as the values they answer, as plain JS's print of the built-in shows
		// them, and holds none of the prototype's methods, which that print does not show (#1400).
		const childProto = proto;
		// A value with the realm's prototype anywhere in its chain is one (a subclass of `URL` is), and its accessors
		// are the ones on the realm's prototypes up that chain, where the subclass's own prototype holds none of them.
		let engineChain = false;
		for (let link = childProto; !engineChain && link !== null && link !== Objects.prototype; link = Reflect.getPrototypeOf(link))
			engineChain = isIntrinsic(link);
		const engineValue = impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && (dataKind(impl) !== null || engineChain);
		for (let link = childProto; link !== null && link !== Objects.prototype; link = Reflect.getPrototypeOf(link)) {
			// A plain class shows what its own prototype holds, as before; an engine value reads the accessors up the
			// chain, where the engine's own prototype is, and none of the module's own classes' beyond the first.
			if (!engineValue && link !== childProto) break;
			if (engineValue && link !== childProto && !isIntrinsic(link)) continue;
			for (let k = 0, protoKeys = Reflect.ownKeys(link); k < protoKeys.length; k++) {
				const key = protoKeys[k];
				const protoDescriptor = Objects.getOwnPropertyDescriptor(link, key);
				if (typeof key === "symbol" || !protoDescriptor?.enumerable) continue;
				if (hasOwn(out, key)) continue;
				if (!engineValue) {
					shownMember(out, key);
					continue;
				}
				// A prototype method (`URL`'s `toString`, `toJSON`) is no member of what plain JS prints of the
				// built-in, and an accessor is: it is held as the value it answers, read through the view, so the
				// reader's rules gate it as a read (#1400).
				if (!("get" in protoDescriptor || "set" in protoDescriptor)) continue;
				try {
					Reflect.defineProperty(out, key, { __proto__: null, value: view[key], writable: true, enumerable: true, configurable: true });
				} catch (error) {
					if (error?.code !== "PERMISSION_DENIED") throw error;
					memberRefused = true;
				}
			}
		}
		// The members object takes the value's prototype, so it shows as the class it is — and with the prototype
		// comes the value's own inspect hook, which Node would run on the members object (#1400): its receiver is
		// not the value, so a hook reading private state throws (#1401), and a caller denied the member would be
		// shown its text. The members object answers the hook itself: to a reader that may not read or call the
		// node, the members its rules let it read; to one that may, the value's own answer — the hook run on the
		// receiver plain JS gives it (#1400), or, for a built-in with none, Node's own formatting of the value, as
		// plain JS prints it (#1401). The hook stands on a prototype of the members object's own, which the
		// walk does not show, so it is no member of it and stays out of a showHidden listing. When the value's
		// `Symbol.toStringTag` is answered by a getter — a class of the module's own — that prototype answers the
		// tag with none: the getter is never run for the members' label, and the class shows by its constructor's
		// name, which reads the same (#1400). A tag the value holds as a value is read as it is, which runs no
		// code of anyone's.
		// A node the closing closed prints wrapped (#1192): the members the outer proxy shows are walked bare, with
		// no hook of their own. Node 25+ reads a proxy target's hook through its prototype chain, so a hook on the
		// members would be run for the wrap and the print would lose the wrap the closing's print is (#1400 review)
		// — and the walk below has already left out what the reader may not read, so the bare members are what the
		// wrap shows.
		// An engine value's accessors the walk left out (a member the reader may not read) must not answer through
		// the prototype chain: the members object is no instance of the engine's class, so such an accessor throws
		// when read, and Node's print probes a value's `href`, `protocol`, `auth` and `path` to tell a URL from other
		// objects (Node 24.15 does, with no brand check). Each is answered here with nothing, on a layer under the
		// members the print shows; a URL-shaped print is kept away by `auth` and `path` answering something other than
		// `undefined`, so the members print as members.
		if (engineValue) {
			const accessorLayer = Objects.create(childProto);
			for (let link = childProto; link !== null && link !== Objects.prototype; link = Reflect.getPrototypeOf(link)) {
				if (link !== childProto && !isIntrinsic(link)) continue;
				for (let k = 0, protoKeys = Reflect.ownKeys(link); k < protoKeys.length; k++) {
					const key = protoKeys[k];
					const protoDescriptor = Objects.getOwnPropertyDescriptor(link, key);
					if (typeof key === "symbol" || !protoDescriptor?.enumerable || !("get" in protoDescriptor || "set" in protoDescriptor)) continue;
					if (hasOwn(out, key) || hasOwn(accessorLayer, key)) continue;
					Reflect.defineProperty(accessorLayer, key, {
						__proto__: null,
						value: undefined,
						writable: true,
						enumerable: false,
						configurable: true
					});
				}
			}
			if (hasOwn(accessorLayer, "href") || hasOwn(out, "href")) {
				for (let ofIndex = 0, ofList = ["auth", "path"]; ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (!hasOwn(out, key))
						Reflect.defineProperty(accessorLayer, key, {
							__proto__: null,
							value: null,
							writable: true,
							enumerable: false,
							configurable: true
						});
				}
			}
			Reflect.setPrototypeOf(out, accessorLayer);
		}
		if (bare) return out;
		const hookProto = Objects.create(Reflect.getPrototypeOf(out));
		{
			let link = Reflect.getPrototypeOf(out);
			while (link !== null && link !== Objects.prototype) {
				const tag = Objects.getOwnPropertyDescriptor(link, Symbol.toStringTag);
				if (tag !== undefined) {
					if ("get" in tag || "set" in tag) {
						Reflect.defineProperty(hookProto, Symbol.toStringTag, {
							__proto__: null,
							value: undefined,
							writable: true,
							enumerable: false,
							configurable: true
						});
					}
					break;
				}
				link = Reflect.getPrototypeOf(link);
			}
		}
		// The engine's own values the built-in print serves: a kind the engine brands (`Map`, `Date`, …), or one
		// whose prototype is the realm's (`URL`, `Headers`, …). A tag of the impl's never decides it — a module's
		// own getter answers one, and reading it would run that getter for whoever is printed to (#1400).
		// Whether the reader's rules let it read the node: the built-in print reads the value itself, so a reader
		// refused the node is shown the members its rules let it read instead (#1400).
		const nodeReadable = () =>
			readGateDecision(shownInner, String(shownInner.____slothletInternal.apiPath ?? ""), {
				currentWrapper: capturedCaller,
				ceiling,
				context: shownInner.____slothlet.contextManager?.tryGetContext?.()?.context ?? null
			}).allowed;
		Reflect.defineProperty(hookProto, util.inspect.custom, {
			__proto__: null,
			value: function (depth, options, inspect = util.inspect) {
				try {
					return asKept(() => {
						const hook = shownInner.___valueInspectHook();
						if (hook !== null) {
							// The value's own hook runs once, with the receiver the reader's hold of the value answers
							// it with (#1400 #1401): the node for the file's whole value and for a plain object's
							// members, whose members the node holds; the value itself for a class instance's own
							// state and for the engine's own print, whose brand no node carries (see
							// inspectHookReceiver). A reader that may not call the node is refused first, and one
							// refused a member of a built-in is shown the members, since the built-in's own hook
							// prints its state as it is (#1400).
							enforceCodeMember(shownInner, hook, null);
							if (engineValue && memberRefused) return out;
							const receiver = inspectHookReceiver(shownInner, hook);
							return shownInner.___runAccessor(() => inspectOwnHook(shownInner, hook, receiver, arguments), undefined, [], true);
						}
						// A built-in of the engine's own prints as Node formats the value (#1401), as plain JS
						// prints it, for a reader that may read it; any other value, or a reader refused the node or a
						// member of it, is shown member by member, as the reader's rules let it read (#1400).
						if (engineValue && nodeReadable() && !memberRefused) {
							return inspect(impl, options);
						}
						return out;
					});
				} catch (error) {
					if (error?.code !== "PERMISSION_DENIED") throw error;
					return out;
				}
			},
			writable: true,
			enumerable: false,
			configurable: true
		});
		Reflect.setPrototypeOf(out, hookProto);
		return out;
	};
	Reflect.defineProperty(shadow, util.inspect.custom, {
		__proto__: null,
		// Called by hand, with none of inspect's arguments, it shows the node as `util.inspect` would. A node
		// the closing closed prints wrapped, as Node shows a hook-less proxy's target (#1192) — over what the
		// reader may read of it, member by member, as before; the child's own shell is not this reader's.
		value: (depth, options, inspect = util.inspect) =>
			Reflect.isExtensible(child)
				? inspect(shown(), depth === undefined ? { ...options } : { ...options, depth })
				: inspect(new NativeProxy(shown(true), {}), depth === undefined ? { ...options } : { ...options, depth }),
		configurable: true
	});
	// What the view hands out for a member it read: terminal data read-gated against the reader, a child node as its
	// view, anything else as it is.
	const handOut = (prop, resolved) => {
		// A view that gates nothing hands out what the child does, a node as a view of the same kind: a member handed
		// out fixed reaches module code with no view of `self` over it, and so does every node read through that member.
		if (!gated) return resolveWrapper(resolved) === null ? resolved : capturedView(resolved, capturedCaller, false, ceiling);
		// `undefined` is skipped deliberately, and not as an optimisation. Awaiting or inspecting a
		// wrapper probes for properties that are not there — `then` above all — and every absent
		// property classifies as terminal data. Gating those would turn a denied *enumeration*, which
		// is answered by redaction, into a thrown read.
		// A symbol-keyed member the node holds is gated like a string-keyed one; any other symbol (the wrapper's
		// own `Symbol.toStringTag`, an inspect hook) is no member and reads as it did.
		const isMember = typeof prop === "string" || (typeof prop === "symbol" && inner.___hasOwnSymbolMember(prop));
		// A node standing for a plain value (a leaf a descriptor hands out as its node) is read as that value; a lazy
		// node not loaded yet holds no value of its own (`impl` is empty) and stays a node.
		const leaf = resolved !== undefined && !isTerminalData(resolved) ? resolveWrapper(resolved) : null;
		const leafValue = leaf?.____slothletInternal.impl;
		const value = leafValue !== null && leafValue !== undefined && isTerminalData(leafValue) ? leafValue : resolved;
		// `__proto__` answering the prototype the view reports is no member: it answers what `Object.getPrototypeOf` does
		// for the same reader, behind that read's checks, though the prototype of an error or a boxed primitive is itself
		// data of that kind (#1125). The read resolves what the object holds, and the view reports a prototype that is
		// itself data as a view of it — the same answer either way, so the read of it answers what the view reports,
		// never gated as the member read it is not. Any other value read at `__proto__` is gated as any
		// member.
		if (prop === "__proto__" && value !== undefined) {
			const reported = Reflect.getPrototypeOf(view);
			// The view reports what the object holds as it is (a prototype the node was given, one of the language's):
			// the read answers it as it is. The view reports a prototype that is itself data as a view of it: the read
			// answers what the view reports, never gated as the member read it is not.
			if (value === reported) return resolved;
			if (
				reported !== undefined &&
				reported !== null &&
				WeakMapMethods.has(SELF_MEMBER_VIEWS, reported) &&
				behindMemberView(reported) === value
			)
				return reported;
		}
		if (value !== undefined && isMember && isTerminalData(value)) {
			// Terminal data read off a captured namespace: gate it against the module that captured
			// it, using the same override the lazy waiting-proxy resolver uses for its own snapshot.
			const context = inner.____slothlet.contextManager?.tryGetContext?.()?.context ?? null;
			enforceRead(inner, prop, value, { currentWrapper: capturedCaller, ceiling, context });
			if (value === resolved) return resolved;
		}
		// The node's `toJSON` serializes as the module that kept the node, through this view, wherever it is called.
		const serialize = typeof resolved === "function" ? WeakMapMethods.get(SERIALIZERS, resolved) : undefined;
		// It also serializes for whoever serializes it, as each read through the view is gated for both.
		if (serialize) {
			return (...args) =>
				serialize(
					[
						{ currentWrapper: capturedCaller, ceiling, context: inner.____slothlet.contextManager?.tryGetContext?.()?.context ?? null },
						undefined
					],
					view,
					{ wrapper: inner, reader: capturedCaller },
					args
				);
		}
		if (resolveWrapper(resolved) === null) return resolved;
		return capturedView(resolved, capturedCaller, gated, ceiling);
	};
	// A prototype of the child's that is itself a built-in data object the module owns (a `Map` a holder inherits from)
	// is handed out as a view that decides every use for whoever makes it now, never as the object itself:
	// the object behind it is the module's data as much as any member is. A plain object of the module's is the owner's
	// data reached at the holder's path, so it is handed out as a member read at that path hands one out, its writes
	// answering for the reader's rules as a member's do. A prototype of the language's own
	// (`Map.prototype` itself, and the boxed primitives', which are data of their kind) is answered as it is. What the
	// shadow holds closed is the view itself; what an open view reports is the view for whoever reads it now.
	const shownPrototype = (proto) => {
		if (proto === null || SetMethods.has(ENGINE_DATA_PROTOTYPES, proto)) return proto;
		if (dataKind(proto) === null) return proto;
		return selfDataView(proto, capturedCaller, inner.____slothlet, apiPathParts(inner));
	};
	// The value the shadow holds for a member: a child node as its view, a built-in data object as a view of it at the
	// member's path, anything else as it is. For a member the object holds fixed (a frozen holder's), the view is its
	// reader's and is held so whatever the reader's standing is now: every operation through it is judged for the
	// module that read it and the one executing — a view is its reader's, so a write another module's code makes
	// through it has to be the reader's to make as well, and a grant the reader holds is checked as each operation is
	// made. The owner keeps the object itself: its ownership does not change while it is mounted, as its direct
	// reference does not. For a member the object can still write, the view is the caller's, as a read of an unfrozen
	// member hands it out: a module that may write the path is handed the object itself. The read gate is no
	// transformation of the value, so it stays with each read (see get) rather than with the mirroring.
	const shownValue = (value, prop, descriptor = null) => {
		const held = resolveWrapper(value);
		if (held !== null) return capturedView(value, capturedCaller, gated, ceiling);
		if (prop !== undefined && dataKind(value) !== null) {
			// With the permission system off every module is handed the member itself, as any read of it is (#625): the
			// per-use view is a view of the rules, and there are none of them to hold.
			if (!inner.____slothlet.handlers.apiManager.ownershipEnforced()) return value;
			const fixed = descriptor !== null && !descriptor.configurable && "value" in descriptor && !descriptor.writable;
			const parts = concatLists(apiPathParts(inner), [String(prop)]);
			// The owner keeps the real object: it owns the member's path, and that ownership cannot be revoked while the
			// module is mounted — native code taking the object works for it as its direct reference does.
			if (fixed && capturedCaller && inner.____slothlet.handlers.apiManager.ownsPath(parts, capturedCaller)) return value;
			return selfDataView(value, capturedCaller, inner.____slothlet, parts, undefined, fixed);
		}
		return value;
	};
	// An array's `length` is its shape, not a member it holds: mirrored as it is, never refused.
	const isMemberRead = (key, descriptor) => descriptor && "value" in descriptor && !(key === "length" && Arrays.isArray(child));
	// The child's descriptor of a member as the child holds it, whoever is reading. The shadow holds what the node
	// holds, never an answer that depends on the reader or on when it read (rules change); each read through the view
	// is gated as it is made.
	const rawDescriptor = (key, access = null) => inner.___describeAsHeld(child, key, access);
	// Whether the reader may read a member now.
	const readable = (key) => {
		try {
			const descriptor = asKept(() => Reflect.getOwnPropertyDescriptor(child, key));
			if (isMemberRead(key, descriptor)) handOut(key, descriptor.value);
			return true;
		} catch (error) {
			if (error?.code === "PERMISSION_DENIED") return false;
			throw error;
		}
	};
	// A member the child holds fixed is mirrored onto the shadow as the view reports it, and reported from there. A
	// member read for the reader is read as the reader may read it (the read gate, as for a plain read); one mirrored
	// after the reader's own write is mirrored as the write left it.
	const mirror = (prop, asRead = true, access = null) => {
		// A closed shadow's inspect hook is its own, whatever the child holds at that key: the engine checks the view
		// against the shadow, and the child's hook would describe the child unchecked.
		if (prop === util.inspect.custom && !Reflect.isExtensible(shadow)) return Reflect.getOwnPropertyDescriptor(shadow, prop);
		const descriptor = asRead ? asKept(() => describeWithAccess(access, inner, child, prop)) : rawDescriptor(prop, access);
		if (asRead && isMemberRead(prop, descriptor)) handOut(prop, descriptor.value);
		if (!descriptor) {
			const stale = prop === util.inspect.custom ? undefined : Reflect.getOwnPropertyDescriptor(shadow, prop);
			if (stale && stale.configurable) Reflect.deleteProperty(shadow, prop);
			return undefined;
		}
		if (descriptor.configurable && Reflect.isExtensible(shadow)) return descriptor;
		// The inspect hook a closed shadow keeps for the child's own describes the child as it is now.
		if (prop === util.inspect.custom && descriptor.configurable) return descriptor;
		const held = Reflect.getOwnPropertyDescriptor(shadow, prop);
		// A fixed member keeps what it holds; one the child can still write is refreshed with its value now. A member
		// mirrored after the reader's own write is mirrored as the write left it: the value the write stored, never a
		// view of it, which the engine's check of the definition would not meet.
		if (held && !held.configurable && !("value" in held && held.writable)) return held;
		const shown =
			"value" in descriptor && !descriptor.writable
				? { __proto__: null, ...descriptor, value: shownValue(descriptor.value, prop, asRead ? descriptor : null) }
				: descriptor;
		Reflect.defineProperty(shadow, prop, shown);
		return shown;
	};
	// A child closed to extension is mirrored whole, the shadow closed with it, as the engine checks a proxy's answers
	// about a non-extensible target against that target.
	const mirrorClosed = () => {
		if (Reflect.isExtensible(child) || !Reflect.isExtensible(shadow)) return;
		// Closed, the shadow holds the child's members and keeps its inspect hook, which the view lists as well: the
		// shadow holds what the module holds, so `util.inspect` must never describe it directly.
		const keys = asKept(() => Reflect.ownKeys(child));
		for (let k = 0; k < keys.length; k++) {
			const key = keys[k];
			// What the module holds, for every member: one the reader may not read is still refused when it is read.
			if (key === util.inspect.custom) continue;
			const descriptor = rawDescriptor(key);
			const shown =
				"value" in descriptor && !descriptor.writable
					? { __proto__: null, ...descriptor, value: shownValue(descriptor.value, key, descriptor) }
					: descriptor;
			Reflect.defineProperty(shadow, key, shown);
		}
		// The hook is fixed with the shadow, so closing the view member by member (as `Object.freeze` does) finds it fixed.
		Reflect.defineProperty(shadow, util.inspect.custom, { __proto__: null, configurable: false, writable: false });
		// The prototype the node holds, read without the reader's check: the shadow has to hold it, and the view checks
		// it when it reports it (see getPrototypeOf below, #632). A closed emitter's shell holds its own prototype as a view
		// no reader keeps: this view's reader is handed it as an open emitter's reader is (#667).
		const heldProto = heldPrototypeOf(child);
		const behindProto = behindMemberView(heldProto);
		// A prototype of the child's that is itself a built-in data object the module owns is held as a view that decides
		// every use for whoever makes it now, never as the object itself: the engine checks the view's
		// answers against the shadow, which holds the view.
		if (behindProto === heldProto) Reflect.setPrototypeOf(shadow, shownPrototype(heldProto));
		else {
			// Fixed for this view's reader: the object itself to code nothing could refuse an access through it, the handle
			// to any other.
			Reflect.setPrototypeOf(shadow, prototypeForHolder(inner.____slothlet, capturedCaller, closedPrototypeHandle(inner, behindProto)));
		}
		Reflect.preventExtensions(shadow);
	};
	// A closed shadow lists exactly what the child has: a member the child has since lost — deleted, or cut off by a
	// shorter length — goes from the shadow too.
	const pruneClosed = () => {
		if (Reflect.isExtensible(shadow)) return;
		for (let ofIndex = 0, ofList = Reflect.ownKeys(shadow); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (key !== util.inspect.custom && !rawDescriptor(key)) Reflect.deleteProperty(shadow, key);
		}
	};

	// The view's description of a member, made as part of one access.
	const describeMember = (prop, access) => {
		mirrorClosed();
		try {
			return mirror(prop, true, access);
		} catch (error) {
			if (error?.code !== "PERMISSION_DENIED") throw error;
			// A member the reader may not read is absent from an open view, as it is in a call. A closed view must
			// describe every member it holds: one it may still change is described with its value withheld, as the
			// node describes it in a call; only a fixed value, which must be reported as it is, is refused.
			const held = Reflect.getOwnPropertyDescriptor(shadow, prop);
			if (Reflect.isExtensible(shadow) && !(held && !held.configurable)) return undefined;
			if (held && "value" in held && (held.writable || held.configurable)) return { __proto__: null, ...held, value: undefined };
			throw error;
		}
	};

	// The path a call through the view is a call of. A stand-in for a node not loaded yet resolves to the wrapper it waits
	// for, so `self.ext._box.item.open` read in lazy mode resolves to `ext._box`: the call is of the member its chain
	// reaches, and is checked as one, as the same call is in eager mode (#1006). Undefined for a node: its own path.
	const calledPath = () => {
		const chain = WeakMapMethods.get(WAITING_CHAINS, child);
		return chain && chain.length > 0 ? standInPath(inner, chain) : undefined;
	};
	// Under the owner grant (#509), a call through a stand-in to a member nothing owns yet (its node has not loaded) is
	// checked by the stand-in, against the member its chain reaches once loaded: checked now, the grant would refuse a
	// module its own leaf. Every other call is checked here, at once, against the path the chain names. A stand-in that
	// forwards to a restarted tree is always checked here.
	const deferToStandIn = () => {
		const path = calledPath();
		if (path === undefined || isRestartStale(inner)) return false;
		const handlers = inner.____slothlet.handlers;
		if (!handlers?.permissionManager?.isOwnerGrantEnabled?.()) return false;
		return !handlers.ownership?.getCurrentOwner?.(path);
	};
	const throughStandIn = (access) => {
		viewsShared.standInViewCall = { standIn: child, reader: capturedCaller, ceiling };
		try {
			return access();
		} finally {
			viewsShared.standInViewCall = null;
		}
	};

	// A brand call on the view is the child's, made inside the view's reader's access as the view's own reads are: the
	// child's record (a node's) gates it for that reader. A receiver passed as argument 0 is the child.
	const brandRoute = {
		kind: () => recordOf(child)?.kind(),
		answer: (key, args) => (recordOf(child) === undefined ? UNHANDLED : readKept(() => forwardCall(child, view, key, args))),
		construct: (name, args, newTarget) =>
			recordOf(child) === undefined ? UNHANDLED : readKept(() => forwardConstruct(child, view, name, args, newTarget))
	};
	view = enrollFront(
		shadow,
		{
			apply(_, thisArg, args) {
				// What the call hands back is the reader's, as what a call through its view of `self` hands back is: a member
				// handed out fixed is called with no view of `self` over it.
				if (!gated) return selfViewResult(Reflect.apply(child, thisArg, args), capturedCaller, null, inner);
				// A stand-in a held view read was made for its reader, and checks the reader against the node it resolves
				// to when called; a check here could only be made against the stand-in's base.
				if (gated === "held" && WeakSetMethods.has(STAND_INS, child))
					return selfViewResult(Reflect.apply(child, thisArg, args), capturedCaller, null, inner);
				if (deferToStandIn())
					return callAsDefiner(inner, () =>
						selfViewResult(
							throughStandIn(() => Reflect.apply(child, thisArg, args)),
							capturedCaller,
							null,
							inner
						)
					)();
				// A stale principal defers the captured check (#459); the live caller is still enforced by the
				// child's own applyTrap once the call proceeds.
				const pending = inner.___enforceCapturedPair(capturedCaller, ceiling, calledPath(), args, true);
				const call = callAsDefiner(inner, () =>
					selfViewResult(
						asKept(() => Reflect.apply(child, thisArg, args)),
						capturedCaller,
						null,
						inner
					)
				);
				if (pending) {
					// The live caller is read now: once the gate's await settles, the stack no longer holds it.
					const entry = inner.___liveEntry();
					return inner.___runAfterPrincipalGate(pending, () => inner.___applyWithEntry(entry, call));
				}
				return call();
			},
			construct(_, args, newTarget) {
				// `new view(...)` makes the view itself the newTarget, which downstream would use to derive the
				// instance's prototype and to decide how to wrap it. Hand the child through instead, so
				// construction sees exactly what it saw before a view was interposed.
				const construct = () => Reflect.construct(child, args, newTarget === view ? child : newTarget);
				if (gated && !(gated === "held" && WeakSetMethods.has(STAND_INS, child))) {
					if (deferToStandIn()) return throughStandIn(construct);
					inner.___enforceCapturedPair(capturedCaller, ceiling, calledPath(), args);
				}
				return asKept(construct);
			},
			get(_, prop, receiver) {
				// The access a view of `self` over this one is making, taken as the trap starts; a read made on this view
				// itself is an access of its own. Its checks of the node ask who is reading once (see beginAccess).
				const handed = takeAccess(view);
				const access = handed ?? beginAccess();
				try {
					mirrorClosed();
					if (prop === util.inspect.custom && !Reflect.isExtensible(shadow)) return Reflect.get(shadow, prop);
					const descriptor = rawDescriptor(prop, access);
					if (descriptor && !descriptor.configurable && "value" in descriptor && !descriptor.writable) {
						// Read through the child, so its own read rules run, then gated against the reader; what is handed out
						// is what the shadow holds, as the engine requires.
						handOut(
							prop,
							asKept(() => readWithAccess(access, inner, child, prop, child))
						);
						return mirror(prop, true, access).value;
					}
					return handOut(
						prop,
						readKept(() => readWithAccess(access, inner, child, prop, receiver === view ? child : receiver))
					);
				} finally {
					if (handed === null) endAccess(access);
				}
			},
			getOwnPropertyDescriptor(_, prop) {
				const handed = takeAccess(view);
				const access = handed ?? beginAccess();
				try {
					return describeMember(prop, access);
				} finally {
					if (handed === null) endAccess(access);
				}
			},
			has(_, prop) {
				mirrorClosed();
				pruneClosed();
				// `in` decides no read: it is asked as it is, never for the view's reader, so code the node runs to answer
				// (a Proxy among its prototypes) has no reader to take (#661).
				return Reflect.has(child, prop);
			},
			ownKeys() {
				mirrorClosed();
				pruneClosed();
				const keys = asKept(() => Reflect.ownKeys(child));
				// An open view lists what its reader may read, as it is listed in a call; a closed one lists every member,
				// as the engine requires, and refuses those the reader may not read when they are read, and its inspect hook.
				if (!Reflect.isExtensible(shadow))
					return ArrayMethods.includes(keys, util.inspect.custom) ? keys : concatLists(keys, [util.inspect.custom]);
				return filterList(keys, (key) => readable(key) || Reflect.getOwnPropertyDescriptor(shadow, key)?.configurable === false);
			},
			getPrototypeOf() {
				mirrorClosed();
				// A prototype is no member of its own: handed out as it is, except one that is itself a built-in data object
				// the module owns, which is handed out as a view of it (see shownPrototype).
				if (Reflect.isExtensible(shadow)) {
					const proto = Reflect.getPrototypeOf(child);
					// A prototype is no member of its own: a plain object holder's own prototype is the owner's data reached
					// at the holder's path, so it is handed out as a member read at that path hands one out, and its writes
					// answer for the reader's rules as a member's do. The prototype of a class or an
					// instance, and one the node was given, is the module's own as plain JS hands it; one that is itself a
					// built-in data object the module owns is handed out as a view of it (see shownPrototype);
					// one of the language's is answered as it is.
					return dataKind(proto) === null || SetMethods.has(ENGINE_DATA_PROTOTYPES, proto) ? shownValue(proto) : shownPrototype(proto);
				}
				// A closed view reports what its shadow holds, the module's own prototype for an emitter of its own: reaching it
				// is checked as a call of the node, for the module holding the view (#632).
				const fixed = Reflect.getPrototypeOf(shadow);
				// Checked for whoever reads it now, as the view's other traps and its open branch are: a view handed on to another
				// module answers that module as the node would, never as the module that kept it.
				// A view of a prototype the node was given checks each read made through it itself.
				if (inner && !WeakMapMethods.has(GIVEN_VIEWS, fixed)) {
					const behind = behindMemberView(fixed);
					enforceCodeMember(inner.___prototypeCheckedBy(behind), behind);
				}
				return fixed;
			},
			isExtensible() {
				mirrorClosed();
				return Reflect.isExtensible(shadow);
			},
			set(_, prop, value, receiver) {
				refuseWithoutStanding(prop);
				return Reflect.set(child, prop, value, receiver === view ? child : receiver);
			},
			defineProperty(_, prop, descriptor) {
				// A definition that changes nothing (freezing an already frozen node) is no write of the reader's (#667): it goes
				// on to the node, which decides whether it changes what the node holds.
				mirrorClosed();
				// A member the child holds fixed is defined with what the child holds: the descriptor the caller gives
				// may hold the view the shadow reports for it (see shownValue), which stands for that value, or the
				// value itself; either way the definition changes nothing the child could take a write to.
				const fixed = "value" in descriptor ? Reflect.getOwnPropertyDescriptor(shadow, prop) : undefined;
				const fixedMember = fixed !== undefined && !fixed.configurable && "value" in fixed && !fixed.writable;
				if (
					Reflect.isExtensible(shadow) ||
					!(isUnchangingDefinition(shadow, prop, descriptor) || (fixedMember && isUnchangingDefinition(child, prop, descriptor)))
				)
					refuseWithoutStanding(prop);
				if (fixedMember && fixed.value === descriptor.value) {
					const asHeld = rawDescriptor(prop);
					if (asHeld !== undefined && "value" in asHeld) descriptor = { __proto__: null, ...descriptor, value: asHeld.value };
				}
				// A closed shadow lists an inspect hook even for a child that holds none (see ownKeys), such as a lazy node
				// not loaded yet, which could not define one: freezing the view fixes the shadow's own there.
				if (prop === util.inspect.custom && !Reflect.isExtensible(shadow) && !rawDescriptor(prop)) {
					return Reflect.defineProperty(shadow, prop, descriptor);
				}
				if (!Reflect.defineProperty(child, prop, descriptor)) return false;
				// A member made fixed, or made read-only where the shadow already holds it fixed, is mirrored as it is now.
				mirror(prop, false);
				return true;
			},
			deleteProperty(_, prop) {
				refuseWithoutStanding(prop);
				if (!Reflect.deleteProperty(child, prop)) return false;
				mirror(prop, false);
				return true;
			},
			setPrototypeOf(_, proto) {
				refuseWithoutStanding(null);
				if (!Reflect.setPrototypeOf(child, proto)) return false;
				if (!Reflect.isExtensible(shadow)) return Reflect.getPrototypeOf(shadow) === proto;
				return true;
			},
			preventExtensions() {
				// Closing a node already closed is no write of the reader's (#667): the node answers it.
				mirrorClosed();
				if (Reflect.isExtensible(shadow)) refuseWithoutStanding(null);
				if (!Reflect.preventExtensions(child)) return false;
				mirrorClosed();
				return true;
			}
		},
		brandRoute
	);

	WeakMapMethods.set(byChild, child, view);
	WeakMapMethods.set(capturedViewChildren, view, inner);
	WeakMapMethods.set(capturedViewTargets, view, child);
	WeakMapMethods.set(capturedViewShadows, view, shadow);
	// A held view stands for its node as a view that gates nothing does: stored, it stores the node.
	if (gated !== true) WeakSetMethods.add(GUARD_VIEWS, view);
	WeakSetMethods.add(capturedViewSet, view);
	WeakMapMethods.set(capturedViewNodes, view, child);
	return view;
}

/**
 * The module reading the api now, when its identity is to travel with what it takes out of the api: the same
 * test {@link bindCapturedIdentity} applies. `null` when permissions or capture are off, or when the
 * host is reading.
 *
 * @param {object} wrapper - Wrapper being read.
 * @returns {{wrapper: object, ceiling: object|null}|null} The reading module's wrapper, with the call it read
 *   inside when the reading code was supplied to that call (#597).
 * @private
 */
function capturedReader(wrapper) {
	const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
	if (!permissionManager || !permissionManager.isEnabled()) return null;
	if (permissionManager.isCaptureEnabled?.() === false) return null;
	const identity = wrapper.____slothlet.contextManager?.getCallerIdentity?.();
	return identity?.currentWrapper ? { wrapper: identity.currentWrapper, ceiling: identity.ceiling ?? null } : null;
}

/**
 * The object a value stands for once every layer slothlet put around it is taken off: a prototype's handle, a view
 * `self` hands out, a full-isolation run's view, a crossing view, a stand-in, a view of a given prototype, a pinned code
 * member, the async runtime's context wrapper of a class instance, a node, which stands for its module's value (the
 * function of a function node), and a composition layer, which stands for the module's value beneath it. Anything else
 * is the value itself. Nothing of the module's code runs: only slothlet's own records are read.
 * @param {*} value - The value.
 * @returns {*} What it stands for.
 * @private
 */
function underlyingValue(value) {
	for (let depth = 0; depth < 64; depth++) {
		if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
		let next = value;
		if (WeakMapMethods.has(RUN_VIEWS, next)) next = WeakMapMethods.get(RUN_VIEWS, next);
		else if (WeakMapMethods.has(CROSSINGS, next)) next = WeakMapMethods.get(CROSSINGS, next).original;
		else if (WeakMapMethods.has(SELF_MEMBER_VIEWS, next)) next = WeakMapMethods.get(SELF_MEMBER_VIEWS, next).value;
		else if (WeakMapMethods.has(SELF_VIEW_NODES, next)) next = WeakMapMethods.get(SELF_VIEW_NODES, next);
		else if (WeakMapMethods.has(capturedViewTargets, next)) next = WeakMapMethods.get(capturedViewTargets, next);
		else if (WeakMapMethods.has(STAND_IN_RECORDS, next)) next = WeakMapMethods.get(STAND_IN_RECORDS, next).original;
		else if (WeakMapMethods.has(GIVEN_VIEWS, next)) next = WeakMapMethods.get(GIVEN_VIEWS, next).value;
		else if (WeakMapMethods.has(PINNED_CODE_MEMBERS, next)) next = WeakMapMethods.get(PINNED_CODE_MEMBERS, next);
		else {
			const unwrapped = runtime_unwrapClassInstance(next);
			if (unwrapped !== next) next = unwrapped;
			else {
				const wrapper = resolveWrapper(next);
				if (wrapper !== null) {
					const impl = wrapper.____slothletInternal.impl;
					next = functionOf(impl) ?? impl;
				} else if (isCompositionLayer(next)) {
					// A composed value's layer stands for the module's own value beneath it (a default-export function the
					// build put members on), which is what the module's code holds.
					next = layerUnderlying(next);
				} else return next;
			}
		}
		if (next === value) return value;
		value = next;
	}
	return value;
}

/**
 * The object a value stands for once every layer slothlet put around it is taken off ({@link underlyingValue}), a run's
 * view of a raw object included (see `rawBehind` in `helpers/run-snapshot`). Only slothlet's own records are read.
 * @param {*} value - The value.
 * @returns {*} What it stands for.
 * @private
 */
function resourceBehind(value) {
	for (let depth = 0; depth < 64; depth++) {
		const next = rawBehind(underlyingValue(value));
		if (next === value) return value;
		value = next;
	}
	return value;
}

/**
 * `slothlet.same(a, b)`: whether two values stand for the same object once slothlet's own layers are taken off each
 * ({@link underlyingValue}), so a module handed a prototype's handle can tell it is the prototype it imported.
 * @param {*} a - One value.
 * @param {*} b - The other.
 * @returns {boolean} True when both stand for the same object (or are the same primitive, as `Object.is` tells).
 * @internal
 *
 * @example
 * sameValue(self.owner.Box.prototype, Box.prototype); // true
 */
function sameValue(a, b) {
	return Objects.is(underlyingValue(a), underlyingValue(b));
}

/**
 * Whether two values stand for the same object once every layer slothlet put around each is taken off, and a
 * full-isolation run's own copy of a built-in stands for the object it was made from: the value a frozen
 * member's view holds and the value a definition of it carries, compared as what they stand for.
 * @param {*} a - One value.
 * @param {*} b - The other.
 * @returns {boolean} Whether they stand for the same object.
 * @private
 *
 * @example
 * standsForSameValue(shadowValue, runCopy); // true in a run: the copy stands for the member
 */
function standsForSameValue(a, b) {
	a = underlyingValue(a);
	a = builtinOrigin(a) ?? a;
	b = underlyingValue(b);
	b = builtinOrigin(b) ?? b;
	return Objects.is(a, b);
}

/** Whether {@link ViewsLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function ViewsLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/views", import.meta.url);
	built = true;
	return Base.layer(
		class Views extends Base {
			static {
				Base.define("has", { own: hasOwn });
				Base.define("views", {
					SELF_VIEW_NODES,
					SELF_VIEW_READERS,
					SELF_INSTANCE_NODES,
					HOST_READER,
					PROTOTYPE_HANDLE_READER,
					RUN_VIEWS,
					HOST_FRONTS,
					unwrapSelfView,
					unwrapStoredView,
					SELF_MEMBER_VIEWS,
					INTRINSIC_HAS_INSTANCE,
					NODE_MEMBER,
					holderFilePath,
					FRAMEWORK_MEMBERS,
					SELF_FRAMEWORK_ROOTS,
					builtinBehind,
					STAND_INS,
					viewsShared,
					GIVEN_VIEWS,
					LISTENER_STAND_IN_TARGETS,
					PINNED_CODE_MEMBERS,
					RUNTIME_SELVES,
					RUNTIME_CALLABLE_SELVES,
					permissionsOn,
					callingModule,
					frontingNode,
					atClassSite,
					PROTOTYPE_PATHS,
					sameModule,
					behindMemberView,
					emitterOwnPrototype,
					listenerTableAnswer,
					eventsTableAnswer,
					eventsTableWritten,
					readsEventsTable,
					nodeEventsRead,
					nodeEventsWrite,
					readsEngineProto,
					SERIALIZERS,
					FRAMEWORK_SERIALIZERS,
					GUARD_VIEWS,
					sameValue,
					PENDING_INVARIANT_READ,
					HAS_INSTANCE_BY_IMPL,
					FUNCTION_HAS_INSTANCE,
					dataView: selfDataView,
					unattributedReader: UNATTRIBUTED_READER,
					sameStandingValue: standsForSameValue
				});
				Base.define("self", {
					reader: selfReader,
					moduleReader: selfModuleReader,
					moduleCeilings: selfModuleCeilings,
					writeHasStanding: selfWriteHasStanding,
					isMethodNode: selfIsMethodNode,
					memberOf: selfMemberOf,
					memberView: selfMemberView,
					view: selfView,
					frameworkView: selfFrameworkView,
					changeTarget: selfChangeTarget,
					rootView: selfRootView,
					rootViewWriter: rootViewDefineReader,
					hookHandler: selfHookHandler,
					readAsDefiner: selfReadAsDefiner,
					hasInstance: selfHasInstance
				});
				Base.define("function", { of: functionOf });
				Base.define("captured", {
					viewChildren: capturedViewChildren,
					viewTargets: capturedViewTargets,
					viewShadows: capturedViewShadows,
					view: capturedView,
					reader: capturedReader
				});
				Base.linkLayer(this, (methods, registered) => {
					isRestartStale = methods.is.restartStale;
					standInPath = methods.stand.inPath;
					standInNode = methods.stand.inNode;
					WAITING_CHAINS = methods.nodes.WAITING_CHAINS;
					realClass = registered;
					capturedViewSet = methods.captured.viewSet;
					INTRINSICS = methods.values.INTRINSICS;
					dataKind = methods.values.dataKind;
					hasInternalSlots = methods.has.internalSlots;
					holdsDataKind = methods.holds.dataKind;
					snapshotBarrier = methods.run.snapshotBarrier;
					runSelfAt = methods.run.runSelfAt;
					runSelfDelegated = methods.run.runSelfDelegated;
					inherits = methods.values.inherits;
					isArrayMember = methods.is.arrayMember;
					isConstructor = methods.is.constructor;
					isEngineMember = methods.is.engineMember;
					isEngineAddedMember = methods.is.engineAddedMember;
					ENGINE_DATA_PROTOTYPES = methods.is.enginePrototypes;
					engineMemberValue = methods.is.engineMemberValue;
					engineDescriptor = methods.is.engineDescriptor;
					otherRealmViewReceivers = methods.is.otherRealmViewReceivers;
					viewReceiverMembers = methods.is.viewReceiverMembers;
					engineIteratorNext = methods.is.engineIteratorNext;
					engineSubarray = methods.is.engineSubarray;
					isPrototypeHandle = methods.is.prototypeHandle;
					isSharedValue = methods.is.sharedValue;
					isTerminalData = methods.is.terminalData;
					isUnchangingDefinition = methods.is.unchangingDefinition;
					ownsPrototype = methods.values.ownsPrototype;
					capturedViewNodes = methods.captured.viewNodes;
					FUNCTION_NODES = methods.nodes.FUNCTION_NODES;
					LAYER_FRONTS = methods.nodes.LAYER_FRONTS;
					nodeRefOf = methods.node.refOf;
					classSiteOf = methods.nodes.classSiteOf;
					makerInstanceID = methods.nodes.makerInstanceID;
					makerOf = methods.nodes.makerOf;
					moduleKey = methods.module.key;
					nodeAtPath = methods.node.atPath;
					nodeWrapperOf = methods.node.wrapperOf;
					prototypeClassNode = methods.prototype.classNode;
					prototypeForHolder = methods.prototype.forHolder;
					prototypeHandedTo = methods.prototype.handedTo;
					prototypeHandleAt = methods.prototype.handleAt;
					prototypeHandleOf = methods.prototype.handleOf;
					prototypeSiteOf = methods.prototype.siteOf;
					readerHoldsPrototype = methods.nodes.readerHoldsPrototype;
					FRAMEWORK_MEMBER_NAMES = methods.rules.FRAMEWORK_MEMBER_NAMES;
					accessIdentity = methods.access.identity;
					assertReaderWrite = methods.rules.assertReaderWrite;
					beginAccess = methods.rules.beginAccess;
					describeWithAccess = methods.rules.describeWithAccess;
					endAccess = methods.rules.endAccess;
					enforceCodeMember = methods.rules.enforceCodeMember;
					enforceRead = methods.rules.enforceRead;
					readGateDecision = methods.read.gateDecision;
					inspectHookReceiver = methods.inspect.hookReceiver;
					inspectOwnHook = methods.inspect.ownHook;
					frameworkViewOf = methods.framework.viewOf;
					readOnBehalf = methods.read.onBehalf;
					readOnBehalfReader = methods.read.onBehalfReader;
					readWithAccess = methods.read.withAccess;
					refuseEndedAccess = methods.rules.refuseEndedAccess;
					refuseWriteWithoutStanding = methods.rules.refuseWriteWithoutStanding;
					takeAccess = methods.rules.takeAccess;
					CROSSING_ORIGINS = methods.membrane.CROSSING_ORIGINS;
					CROSSINGS = methods.membrane.CROSSINGS;
					hostHandedOf = methods.membrane.hostHandedOf;
					INSPECT_CUSTOM = methods.membrane.INSPECT_CUSTOM;
					crossTo = methods.membrane.crossTo;
					frontingNodeNow = methods.membrane.frontingNodeNow;
					knownPrototype = methods.membrane.knownPrototype;
					recordOrigin = methods.membrane.recordOrigin;
					SEALED_SHELL_READER = methods.membrane.SEALED_SHELL_READER;
					STAND_IN_RECORDS = methods.membrane.STAND_IN_RECORDS;
					methodHolderOf = methods.membrane.methodHolderOf;
					checkedStandIn = methods.waiting.checkedStandIn;
					ACTING_FOR = methods.uw.ACTING_FOR;
					frameDefiner = methods.uw.frameDefiner;
					isClassInstance = methods.is.classInstance;
					markFrameworkInternal = methods.uw.markFrameworkInternal;
					resolveWrapper = methods.uw.resolveWrapper;
					runtime_classInstanceCreator = methods.uw.runtime_classInstanceCreator;
					runtime_unwrapClassInstance = methods.uw.runtime_unwrapClassInstance;
					trustedRootOwn = methods.uw.trustedRootOwn;
					versionDispatcherRecord = methods.uw.versionDispatcherRecord;
					registerProxy = methods.values.registerProxy;
					nodesShared = methods.nodes.nodesShared;
					recordPrototypePath = methods.nodes.recordPrototypePath;
					rulesShared = methods.rules.rulesShared;
					hostRunDefiner = methods.rules.hostRunDefiner;
					isIntrinsic = methods.is.intrinsic;
					FRAMEWORK_VIEW_TARGETS = methods.rules.FRAMEWORK_VIEW_TARGETS;
					COMMON_READERS = methods.values.COMMON_READERS;
					TYPED_ARRAY_READERS = methods.values.TYPED_ARRAY_READERS;
					DATA_READERS = methods.values.DATA_READERS;
					MEMBER_HOLDERS = methods.values.MEMBER_HOLDERS;
					isWrapper = methods.brand.isWrapper;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/views", import.meta.url);
				super(slothlet);
			}

			/**
			 * The arguments a call into a module is handed, with each class instance of the module's own that comes back in the
			 * async runtime's context wrapper (#328) handed in as the instance itself, as in plain JavaScript: the module's own
			 * object is `===` the one it made, and its private fields are there.
			 * @param {object} wrapper - The wrapper being called.
			 * @param {ArrayLike<*>} args - The call's arguments.
			 * @returns {ArrayLike<*>} The arguments, the same list when nothing changed.
			 * @private
			 */
			___ownInstances(args) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/views", import.meta.url);
				const wrapper = this;
				let result = args;
				const count = args?.length ?? 0;
				for (let index = 0; index < count; index++) {
					const value = args[index];
					if (value === null || typeof value !== "object" || !runtime_isWrappedClassInstance(value)) continue;
					const creator = runtime_classInstanceCreator(value);
					if (creator === null || !sameModule(creator, wrapper)) continue;
					if (result === args) result = copyList(args);
					result[index] = runtime_unwrapClassInstance(value);
				}
				return result;
			}

			/**
			 * The node a class instance stands for when it comes back through the code it is `this` of (#625): an instance a
			 * method or getter of a node received as its receiver is handed back as the node, whose own rules decide every
			 * access through it and whose identity the reader holds. The echo is the node the call was made on and no other:
			 * another export, another instance or another run registered its own for the instance (#1448). Undefined for any
			 * other value — an instance the module made is its own code's to hand out (#328), and a value that fronts no
			 * registered instance stands for nothing.
			 *
			 * @param {*} value - What the module's code returned.
			 * @returns {object|undefined} The node, or undefined.
			 * @private
			 */
			___instanceEchoNode(value) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/views", import.meta.url);
				if (value === null || (typeof value !== "object" && typeof value !== "function")) return undefined;
				let at = unwrapSelfView(behindMemberView(value));
				at = runtime_unwrapClassInstance(at);
				// The value the node the call was made on itself fronts, which its own code answers as its receiver
				// (`return this` in a getter): the node, as the read of it answers. Decided first, so an echo another
				// call registered for the same instance never stands for this node's own. The live runtime hands the
				// instance back and the read's own cycle check maps it to the node; a handback that is already the
				// node's wrap of it answers the same node.
				const impl = this.____slothletInternal?.impl;
				if (impl !== null && impl !== undefined && (at === impl || at === layerUnderlying(impl)))
					return this.____slothletInternal?.proxy ?? this;
				// An echo the map holds for the instance (the node a method of it answered as its receiver, #625) stands
				// for the node the call was made on only when it is that node: this wrapper itself, or the node holding
				// the member the call ran. Every call of every instance and run registers its own receiver for the
				// instance, and the last registration wins, so an unscoped echo answers a node of another export, another
				// instance or another run tree (#1448). While a run is open the call's own reader holds the answer (a run's
				// view reads as its run does), so the registered echo is let go and the caller's own path answers.
				if (anyRunOpen()) return undefined;
				const echo = WeakMapMethods.get(SELF_INSTANCE_NODES, at);
				if (echo !== undefined && this.___echoIsOwnNode(echo)) return echo;
				// The wrapper instance an accessor run on the wrapper answers as (`this` is the wrapper, no proxy): the
				// value it fronts is the instance the echo was registered for. Held to the node the call was made on,
				// as the echo above is.
				const wrapper = resolveWrapper(at);
				const held = wrapper === null || wrapper === at ? undefined : wrapper.____slothletInternal?.impl;
				if (held === undefined || held === null) return undefined;
				const heldEcho = WeakMapMethods.get(SELF_INSTANCE_NODES, runtime_unwrapClassInstance(held));
				if (heldEcho !== undefined && this.___echoIsOwnNode(heldEcho)) return heldEcho;
				return undefined;
			}

			/**
			 * Whether `echo` is the node the call being answered was made on: this wrapper itself (a getter's read runs
			 * on its node), or the node holding the member the call ran (a method read from its holder). The holder is
			 * read from this wrapper's own tree, so an echo of another instance's or another run's node never passes.
			 * @param {object} echo - The node the map registered for the instance.
			 * @returns {boolean} True when the echo is the node the call was made on.
			 * @private
			 */
			___echoIsOwnNode(echo) {
				if (echo === this) return true;
				const path = this.____slothletInternal?.apiPath;
				if (typeof path !== "string" || !StringMethods.includes(path, ".")) return false;
				const holder = nodeAtPath(this.____slothlet, StringMethods.slice(path, 0, StringMethods.lastIndexOf(path, ".")));
				if (holder === null || holder === undefined) return false;
				// The echo is the node as the receiver held it (its proxy); the holder is read as the wrapper. Both
				// forms are the same node.
				return echo === holder || echo === holder.____slothletInternal?.proxy;
			}

			/**
			 * Whether the node holds `prop`, a symbol, as a member the module put there (adopted onto the wrapper, or
			 * still on the value), read through a child wrapper like a string-keyed one. Symbols the value inherits, such as an array's
			 * `Symbol.iterator`, are not members.
			 *
			 * @param {object} wrapper - The node's wrapper.
			 * @param {symbol} prop - The key.
			 * @returns {boolean} True when the value has `prop` as an own key.
			 * @private
			 */
			___hasOwnSymbolMember(prop) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/views", import.meta.url);
				const wrapper = this;
				// Adoption moves an object's members, symbol-keyed ones included, onto the wrapper; an array keeps its own.
				if (hasOwn(wrapper, prop)) return true;
				const impl = wrapper.____slothletInternal.impl;
				// An array's members include those a prototype the module gave it supplies (see isArrayMember).
				if (Arrays.isArray(impl)) return isArrayMember(impl, prop);
				// A user proxy answers through its own descriptor; reading one may run its trap, as a read of the member does.
				return (
					impl !== null &&
					(typeof impl === "object" || typeof impl === "function") &&
					Reflect.getOwnPropertyDescriptor(impl, prop) !== undefined
				);
			}

			/**
			 * The inspect hook the node's value holds itself, under `util.inspect.custom`: its own member, or one a
			 * prototype set on it supplies — the function plain JavaScript answers `value[sym]` with, or null when the
			 * value holds none (#1285).
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {Function|null} The value's own hook, or null.
			 * @private
			 *
			 * @example
			 * const hook = wrapper.___valueInspectHook();
			 * if (hook !== null) return Reflect.apply(hook, wrapper.____slothletInternal.proxy, args);
			 */
			___valueInspectHook() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/views", import.meta.url);
				const wrapper = this;
				// Adoption moves the value's members, the hook included, onto the wrapper: its own member is a
				// child wrapper of the hook (see ___hasOwnSymbolMember).
				if (hasOwn(wrapper, util.inspect.custom)) {
					const held = wrapper[util.inspect.custom];
					const hook = resolveWrapper(held)?.____slothletInternal?.impl ?? held;
					if (typeof hook === "function") return hook;
				}
				const impl = wrapper.____slothletInternal.impl;
				// A user proxy answers through its own trap, as a read of the member does (see ___hasOwnSymbolMember).
				if (impl !== null && (typeof impl === "object" || typeof impl === "function")) {
					const own = impl[util.inspect.custom];
					if (typeof own === "function") return own;
				}
				// A prototype set on the node supplies it too, as the member read answers it.
				const from = wrapper.___nodeInherits(util.inspect.custom);
				if (from !== undefined && from !== null) {
					const inherited = Reflect.get(from, util.inspect.custom);
					if (typeof inherited === "function") return inherited;
				}
				return null;
			}

			/**
			 * The caller identity executing right now on a wrapper's instance, with the store it was read on, or null
			 * when permissions are off or nothing is in context.
			 * @param {object} wrapper - The wrapper about to be called.
			 * @returns {{store: object|null, identity: object}|null} The identity.
			 * @private
			 */
			___liveEntry() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/views", import.meta.url);
				const wrapper = this;
				const contextManager = wrapper.____slothlet.contextManager;
				const identity = contextManager?.getCallerIdentity?.(wrapper.____slothlet.instanceID);
				if (!identity) return null;
				return { store: contextManager.tryGetContext?.(wrapper.____slothlet.instanceID) ?? null, identity };
			}
		}
	);
}
