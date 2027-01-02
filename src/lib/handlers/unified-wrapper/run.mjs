/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/run.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:23-08:00 (1798825343)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Run layer of the wrapper: run views, checkpoints and run snapshots, and the run write.
 *
 * Upward services (from layers above this one, reached through the method table): FRAMEWORK_MEMBERS (views),
 *  builtinBehind (views), hasOwn (views), heldValue (root), rootGate (root), selfView (views), unwrapSelfView
 *  (views).
 * @module @cldmv/slothlet/handlers/unified-wrapper/run
 * @internal
 */

import {
	refuseStructureClose,
	refusesStructureClose,
	closeKindIsStructure,
	handedNow,
	holdsHanded,
	holdImpl
} from "#helpers/structure-close";
import { util } from "#helpers/platform";
import { treeBorrow } from "#helpers/tree-borrow";
import { ____noteJsonWalkRead } from "#helpers/json-walk-reads";
import { handOn, markPromiseView, ownReaction, ownThen } from "#helpers/promise-context";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { isCompositionLayer, layerMethodOriginal, layerUnderlying } from "#helpers/composition";
import { REFUSED, resolveDescriptor } from "#helpers/descriptor-resolve";
import { isFrameworkMemberName, isFrameworkReservedKey } from "#helpers/reserved-keys";
import { absorbsFrameworkName, internals as frameworkInternalsInternals, isFrameworkInternal } from "#handlers/framework-internals";
import { failureRecord, rememberFailure, rememberedFailure, unwrapThrown } from "#handlers/hook-manager";
import { isSharedExport } from "#handlers/shared-values";
import {
	ArrayBuffer,
	ArrayMethods,
	Arrays,
	DataView,
	Date,
	RegExp,
	TypedArrayMethods,
	FunctionMethods,
	functionSource,
	listPush,
	Map,
	MapMethods,
	NativeObject,
	NativeProxy,
	Objects,
	Promise,
	PromiseMethods,
	PrototypeFunctions,
	Reflect,
	RegExpMethods,
	Set,
	SetMethods,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	FinalizationRegistry,
	FinalizationRegistryMethods,
	WeakSet,
	WeakSetMethods,
	Symbols,
	setFrom,
	copyList,
	copyList as listCopy,
	concatLists,
	mapList,
	Functions,
	ObjectProtoSetter,
	setToArray,
	mapKeys,
	setValues,
	mapEntriesToArray,
	listUnshift,
	String,
	StringMethods,
	splitText,
	filterList,
	Boolean
} from "#helpers/intrinsics";
import {
	beforeChange,
	builtinKind,
	checkpointDeep,
	checkpointOnce,
	domainOf,
	isDefaultPrototype,
	isLanguagePrototype,
	runsOpen,
	saveDefaultPrototype,
	savedThisWindow,
	isSharedLive,
	versionAt,
	CURRENT,
	shallowCopy,
	builtinCopy,
	currentBuiltinCopy,
	isRawRunView,
	handOutRaw,
	handOutSettled,
	noteHandedIn,
	ownCopy,
	rawBehind,
	builtinOrigin,
	rawContent,
	declaresPrivate,
	anyRunOpen
} from "#helpers/run-snapshot";
import { IN_BUILD, INSTANCE_FIELD, RUN_COPY, RUN_SELF, viewRunRecord } from "#helpers/flow-stores";
import { segmentsOf } from "#helpers/segments";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { identityCeilings } from "#handlers/trusted-root";
import { internals as callerPinningInternals } from "#helpers/caller-pinning";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { engineOf } = builtinsJoinInternals("lib/handlers/unified-wrapper/run");

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const {
	brandMember,
	delegateFront,
	enrollFront,
	forwardCall,
	forwardConstruct,
	objectRoute,
	recordOf,
	registryKind,
	standsForData,
	UNHANDLED
} = brandRecordInternals("lib/handlers/unified-wrapper/run");
const { markSlothletProxy } = frameworkInternalsInternals("lib/handlers/unified-wrapper/run");
const { isCallerLocked } = callerPinningInternals("lib/handlers/unified-wrapper/run");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let trustedRootOwn,
	hostRunDefiner,
	fileNodes,
	outerCallerCeiling,
	hasOwn,
	FRAMEWORK_WRITES,
	refuseNodeStructureClose,
	holdsDataKind,
	holdsAssignedData,
	assertOwnedWrite,
	assertOwnedWriteAt,
	runHeldHalf,
	shellHalves,
	contentHalves,
	recordedHalves,
	refuseFixedAccessorDefinition,
	enforceCallAtPath,
	nodeWrapperOf,
	nodeOpen,
	readOnBehalf,
	ownsPrototype,
	moduleObjectOf,
	INTRINSICS,
	isSlothletValue,
	moduleProxyRoute,
	moduleProxyShapeEntry,
	makerOf,
	makerInstanceID,
	resolveWrapper,
	enterCall,
	enterHeldFunction,
	viewAccessor,
	accessorList,
	instanceAccessors,
	accessorAtStart,
	moduleAdopts,
	moduleWriteDecision,
	heldAccessors,
	nodesMergedFrom,
	unwrapSelfView,
	FRAMEWORK_SERIALIZERS,
	answerNode,
	accessorGetterOf,
	forgetAnswerNode,
	answerNodesBelow,
	isTerminalData,
	madeOriginal,
	selfView,
	builtinBehind,
	selfDataView,
	holdsPrivateRefused,
	standsForSameValue,
	isApiNode,
	inheritedAtStart,
	holdsOwnMember,
	hasInternalSlots,
	enforceRead,
	registerRunView,
	isLazyStandIn,
	isModuleProxy,
	isRefusal,
	isModuleProxyMember,
	isModuleStandIn,
	rootGate,
	readerDescriptor,
	stoodInDescriptor,
	sameLookup,
	FRAMEWORK_MEMBERS,
	registerFrameworkMember,
	FRAMEWORK_MEMBER_NAMES,
	takeRefusedChange,
	WAITING_CHAINS,
	isWrapper,
	originalAccessor,
	reportsWritable,
	reconcileMade,
	gateDecision,
	codeReadAllowed,
	resultViews,
	readGatingOn,
	WALK_CODE,
	WALK_ABSENT,
	WALK_SHAPES,
	EXTRACT_MEMBERS,
	extractChainRead,
	uncross,
	behindMemberView,
	runtime_unwrapClassInstance,
	STAND_IN_RECORDS,
	RUN_INSTANCE_VIEWS,
	runProxyView,
	SERIALIZERS,
	sameCrossing,
	isHostRead,
	HOST_FRONTS,
	viewsShared;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * The framework's own serializer a node answers `toJSON` with, or undefined where it has none for the asking: a node
 * whose `toJSON` is the module's member, and one whose `toJSON` the reader is refused, an array node's among them.
 * @param {object|null|undefined} wrapper - The node's wrapper.
 * @returns {Function|undefined} The serializer.
 * @private
 */
function frameworkSerializerOf(wrapper) {
	if (wrapper === null || wrapper === undefined) return undefined;
	try {
		const raw = Reflect.get(wrapper.____slothletInternal.proxy, "toJSON");
		return typeof raw === "function" && WeakSetMethods.has(FRAMEWORK_SERIALIZERS, raw) ? raw : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Whether a function runs none of a module's code of its own: the engine's (`Function.prototype.toString` reports
 * native code), a bound function among them. A bound function whose target is a module's function runs that function,
 * whose frames attribute what it does whatever {@link ACTING_FOR} holds. Decided from the source text alone, so nothing
 * of the function runs.
 * @param {Function} fn - The function, not a Proxy.
 * @returns {boolean} True when it reports native code.
 * @private
 */
function runsNoModuleCode(fn) {
	if (util.types.isProxy(fn)) return false;
	return RegExpMethods.exec(/\{\s*\[native code\]\s*\}\s*$/, functionSource(fn)) !== null;
}

/**
 * Whether a function a module hands on runs for that module wherever it runs ({@link ACTING_FOR}): it runs none of a
 * module's code of its own, so no frame of the handing module's says whose its writes are. A bound built-in, an
 * anonymous one (a promise's resolver), a function of the language's own and one of Node's (`util._extend`) are; a
 * module's own function, whose frames attribute what it does, and slothlet's own values, are not.
 * @param {*} value - The value handed on.
 * @param {object|null} from - The wrapper of the module handing it on.
 * @returns {boolean} True when it runs for that module.
 * @private
 */
function runsForHander(value, from) {
	if (typeof value !== "function" || !from?.____slothletInternal || util.types.isProxy(value)) return false;
	if (isSlothletValue(value) || isFrameworkInternal(value)) return false;
	return WeakSetMethods.has(INTRINSICS, engineOf(value)) || isSharedExport(value) || runsNoModuleCode(value);
}

/**
 * Whether the module `writer` may write the api path `parts` now: the check a change through a run's views meets, as the
 * same change made outside the run does. False for a path no rule grants and the module does not own.
 * @param {object} slothlet - Instance the api belongs to.
 * @param {object} writer - The module that would write.
 * @param {string[]} parts - Segments of the api path.
 * @returns {boolean} Whether the write would be allowed.
 * @private
 */
function mayWritePath(slothlet, writer, parts) {
	try {
		slothlet.handlers.apiManager.assertOwnedWrite(parts, writer);
		return true;
	} catch {
		return false;
	}
}

/**
 * Whether the module reading a built-in data object a run hands out is handed the view over the copy rather than the
 * copy itself: a copy holding a private member (`_`-prefixed) of its own is read, listed and changed only through the
 * view whose privacy answers for the reader (#2585), and a module the write rules hold at the path is judged as each
 * change through the view is made (#2367). The host, and a read no module makes, take the copy as it is. One answer for
 * every handout of a run's copy, before the tree and once the run has one (see {@link handOut} and
 * {@link makeRunSelf}'s `forkedHandOut`).
 * @param {object} slothlet - The instance.
 * @param {object|null} writer - The module reading, or null when none is attributed.
 * @param {object} copy - The built-in data object the tree holds.
 * @param {string[]} parts - The api path the copy is read at.
 * @returns {boolean} True when the copy goes out as the view.
 * @private
 */
function builtinHandoutRefused(slothlet, writer, copy, parts) {
	if (writer === null || !slothlet.handlers.apiManager.ownershipEnforced()) return false;
	return holdsPrivateRefused(copy, writer, slothlet, parts) || !mayWritePath(slothlet, writer, parts);
}

/**
 * The change a full-isolation run's `self` is making to a node of the tree the run reads but does not own yet, while it
 * makes it: the node (a wrapper, or the instance's bound api for the root), the member, and where the change goes
 * instead of the node. The node's own trap checks the change as it checks any change, and stores it there in place of
 * the node only once every check has passed (see {@link takeRunWrite}).
 * @type {{node: object, prop: string|symbol, sink: function(object): boolean}|null}
 * @private
 */
const runShared = {
	__proto__: null,
	RUN_WRITE: null
};

/**
 * Make a change through a node of the api for a full-isolation run's `self`: the node's own trap decides it, and a
 * change it lets through is handed to `sink` instead of being made on the node.
 * @param {object} node - The wrapper (or bound api) whose trap the change reaches.
 * @param {string|symbol|null} prop - The member changed; null for a change to the node itself (its prototype, its
 *   extensibility).
 * @param {function(object): boolean} sink - Takes the change (`{op, value}`, `{op, descriptor}`, `{op: "prototype",
 *   prototype}` or `{op: "close"}`); returns its answer.
 * @param {function(): *} change - Makes the change on the node.
 * @param {boolean} [recordWritable] - What the run's own record holds the member with for this write (#1493): true
 *   when the record holds it writable — a definition with `writable: true`, a value the run set, or a removal the
 *   run made — false when the record refuses the write — a definition read-only, or as an accessor with no setter —
 *   and undefined when the record has nothing for the member, the node (or the instance's root) deciding then as it
 *   does outside a run. The consuming trap reads it with {@link pendingRunWriteRecord}.
 * @param {boolean} [recordData] - Whether the member the record holds for the write is its data, or one a removal
 *   of the run's left gone: an assignment to it changes the value and stays in the run that made it, and the node's
 *   own accessor answers nothing for it (#1601). Undefined when the record holds an accessor, whose setter runs
 *   where the member's own sources hold it.
 * @param {function((string|symbol)): (object|null|undefined)} [opening] - What the run's opening held at the root for
 *   a member (see {@link pendingRunOpeningDescriptor}): the descriptor as of the run's start, null for one absent
 *   then, undefined when the run's start is what the instance holds now. A change made outside after the run opened
 *   decides a write the record has nothing for by this, not by the instance as it stands (#1601).
 * @returns {*} What `change` returned.
 * @internal
 */
function runWrite(node, prop, sink, change, recordWritable, recordData, opening) {
	const previous = runShared.RUN_WRITE;
	// The opening rides on the pending whatever the record's decision is: a write the record has nothing for is the
	// one that asks the run's opening (#1601).
	runShared.RUN_WRITE =
		recordWritable === undefined && opening === undefined
			? { node, prop, sink }
			: { node, prop, sink, recordWritable, recordData, opening };
	try {
		return change();
	} finally {
		runShared.RUN_WRITE = previous;
	}
}

/**
 * What the pending {@link runWrite} holds for the write being made, read before {@link takeRunWrite} consumes the
 * pending: what the run's own record holds the member with (#1493) — see {@link runWrite}'s `recordWritable`. The
 * pending matches this node and member only, so anything else reads undefined.
 * @param {object} node - The wrapper (or bound api) whose trap the change reaches.
 * @param {string|symbol|null} prop - The member changed; null for a change to the node itself.
 * @returns {boolean|undefined} The record's decision for the write, or undefined.
 * @internal
 */
function pendingRunWriteRecord(node, prop) {
	const pending = runShared.RUN_WRITE;
	if (pending === null || pending.node !== node || pending.prop !== prop) return undefined;
	return pending.recordWritable;
}

/**
 * What the pending {@link runWrite}'s run started on at the root for the member (see {@link runWrite}'s
 * `opening`): the descriptor as of the run's start, null for a member absent then, undefined when the run has no
 * opening of its own to answer with — the instance as it stands decides then, as it does outside a run. A change
 * made outside after the run opened refuses no write of the run's the record has nothing for: the run reads the
 * instance as of its start, and this is what it read (#1601).
 * @param {object} node - The wrapper (or bound api) whose trap the change reaches.
 * @param {string|symbol|null} prop - The member changed; null for a change to the node itself.
 * @param {string|symbol} member - The member the root's descriptor is asked for.
 * @returns {object|null|undefined} The descriptor, null, or undefined.
 * @internal
 */
function pendingRunOpeningDescriptor(node, prop, member) {
	const pending = runShared.RUN_WRITE;
	if (pending === null || pending.node !== node || pending.prop !== prop || pending.opening === undefined) return undefined;
	return pending.opening(member);
}

/**
 * Whether a run's record refuses the write of `key` the caller is about to sink, whatever route reached it: a member
 * the record holds read-only, or as an accessor with no setter, takes no write, and one the record holds writable —
 * a definition with `writable: true`, a value the run set, or a removal the run made — takes it whatever the api
 * object holds (#1493). For a member the record has nothing for, the api object decides as it does outside a run,
 * and what the run started on decides before what the instance holds now: a change made outside after the run opened
 * refuses no write of the run's the record has nothing for (#1601). Null is a member the run's opening held nothing
 * of (#1601): no descriptor refuses the write, and a new key takes only where the root takes one, as the opening
 * left it. The one decision for every route that sinks a run's write at the root — the root's placement and
 * {@link ApiManager#setOwnedProperty} alike (#1601).
 * @param {object|null} apiObject - The api object the decision falls back to.
 * @param {string|symbol} key - The member written.
 * @param {boolean|undefined} recordWritable - What the run's own record holds the member with (see
 *   {@link pendingRunWriteRecord}).
 * @param {object|undefined|null} opening - What the run's opening held at the root for the member (see
 *   {@link pendingRunOpeningDescriptor}); undefined when the run has no opening of its own to answer with.
 * @returns {boolean} Whether the write is refused.
 * @internal
 */
function runWriteRefused(apiObject, key, recordWritable, opening) {
	if (recordWritable === false) return true;
	if (recordWritable === true) return false;
	const held = opening !== undefined ? opening : apiObject == null ? undefined : Reflect.getOwnPropertyDescriptor(apiObject, key);
	return (
		(held !== undefined && held !== null && ("value" in held ? !held.writable : held.set === undefined)) ||
		((held === undefined || held === null) && apiObject != null && !Reflect.isExtensible(apiObject) && !Objects.hasOwn(apiObject, key))
	);
}

/**
 * The sink a change a trap is about to make goes to instead of the node (see {@link runWrite}): only for the
 * change the run's `self` is making on this very node and member, once. Null for every other change.
 *
 * A node whose impl is a module's own Proxy refuses the change instead (see {@link runWrite}): a run reads the
 * Proxy's members live, so a change it keeps would have to come out of the run when it ends or reach the app the
 * run never owned — the run cannot keep a copy of the Proxy. Thrown before anything is kept and before the
 * Proxy's change traps run, for a set, a definition, a removal, a prototype set and a closing alike (#1394).
 * @param {object} node - The wrapper (or bound api) making the change.
 * @param {string|symbol|null} prop - The member; null for a change to the node itself.
 * @returns {function(object): boolean|null} The sink, or null.
 * @throws {SlothletError} `RUN_PROXY_WRITE_REFUSED` when the node's impl is a module's own Proxy.
 * @internal
 */
function takeRunWrite(node, prop) {
	const pending = runShared.RUN_WRITE;
	if (pending === null || pending.node !== node || pending.prop !== prop) return null;
	runShared.RUN_WRITE = null;
	const impl = node === null || node === undefined ? null : node.____slothletInternal?.impl;
	// A write the Proxy answers is the run's to keep nothing of; a member a layer holds itself is the node's own,
	// which the run keeps as it keeps any node write (#1394).
	if (moduleProxyRoute(impl, prop) !== null)
		throw new node.____SlothletError("RUN_PROXY_WRITE_REFUSED", { path: segmentsOf(node.____slothletInternal.apiPath) });
	const { sink, created } = pending;
	return created === undefined ? sink : (made) => sink({ ...made, created });
}

/**
 * Refuse a change a run's view is about to make on a node without going through the node's own trap (the routes that
 * make it on the run's tree, or on a node the run wrote): a node whose impl is a module's own Proxy cannot be kept by
 * the run, its tree included — a tree copy of the Proxy would hold copies of members the Proxy answers live (#1394).
 * Nothing to do for any other node.
 * @param {*} node - The node the change would be made on.
 * @returns {void}
 * @throws {SlothletError} `RUN_PROXY_WRITE_REFUSED` when the node's impl is a module's own Proxy.
 * @private
 */
function refuseRunProxyChange(node) {
	if (node === null || node === undefined) return;
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null) return;
	if (moduleProxyRoute(wrapper.____slothletInternal?.impl, null) !== null)
		throw new wrapper.____SlothletError("RUN_PROXY_WRITE_REFUSED", { path: segmentsOf(wrapper.____slothletInternal.apiPath) });
}

/**
 * Whether the run running now holds the member as data of its own view: a member the run set or deleted, or defined
 * with a descriptor that holds no getter, is data of the run's view (the run's kept writes, `record[RUN_SELF]`'s
 * entries, keyed by the node's api path), not the accessor the node itself still holds, so a delete the run makes of it
 * is of the run's own data and answers no accessor's gate. A getter-bearing define the run kept is an accessor, and a
 * delete of it answers the holder's call rule as outside a run (#1624).
 * @param {object} slothlet - The instance.
 * @param {string} apiPath - The node's api path.
 * @param {string|symbol} prop - The member.
 * @param {PropertyDescriptor} [held] - The descriptor the node itself holds for the member, which a partial define the run kept is merged into.
 * @returns {boolean} Whether the running run holds the member as data of its own.
 * @internal
 */
function runKeptMemberWrite(slothlet, apiPath, prop, held) {
	const record = runningRecord(slothlet);
	const run = record === null || record === undefined ? undefined : record[RUN_SELF];
	if (run === undefined || run === null) return false;
	const members = MapMethods.get(run.writes, ArrayMethods.join(splitText(apiPath, "."), RUN_PATH_SEPARATOR));
	if (members === undefined) return false;
	const entry = MapMethods.get(members, prop);
	if (entry === undefined) return false;
	// A set or a delete is data of the run's view (the record holds a deletion as a null descriptor). A define is
	// judged by the member as the run's view holds it once the define is applied, as plain JS merges a partial
	// descriptor into the one already there: a descriptor that names a getter function keeps one, `get: undefined`
	// drops it, a value drops it, and one that names neither (a `set` alone) leaves the getter the node holds. A
	// member with a getter is an accessor, and the delete of it answers its gate (#1624).
	if (entry.descriptor === null) return true;
	const descriptor = entry.descriptor;
	const keepsGetter =
		"get" in descriptor ? typeof descriptor.get === "function" : "value" in descriptor ? false : typeof held?.get === "function";
	return !keepsGetter;
}

/**
 * Run one half of an accessor {@link viewAccessor} found, as the module the node belongs to, on `receiver`.
 * @param {{wrapper: object}} accessor - The accessor.
 * @param {string|symbol} prop - The member's key the half was found at.
 * @param {Function} half - Its getter or setter.
 * @param {*} receiver - The `this` it runs with.
 * @param {Array<*>} args - Its arguments.
 * @returns {*} What it returned.
 * @internal
 */
function runViewAccessor(accessor, prop, half, receiver, args, attribute = true) {
	const slothlet = accessor.wrapper.____slothlet;
	// An accessor of an instance of a class that declares `#private` fields runs on the instance itself, where they are,
	// as a method called on the run's view does (see callOnRunView); the instance it answers is the view.
	const instance = privateCallReceiverOf(receiver);
	const thisArg = instance === null ? receiver : instance;
	// An accessor is code of its own, not the view reading through a node (#936), and the code in it makes its own decision on
	// any view it touches (#1277).
	const run = () => runHeldHalf(accessor.wrapper, prop, half, thisArg, args, attribute);
	const answer = asUserCode(slothlet, () => (slothlet._borrowers !== 0 ? treeBorrow.outside(run) : run()));
	return instance === null ? answer : privateCallResult(answer, instance, receiver);
}

/**
 * Run `fn`, code of a module's own, with no view marked as answering: a view the code touches decides for itself which run
 * it acts for (#1277). The mark is restored after.
 * @template T
 * @param {object|null|undefined} slothlet - The instance.
 * @param {function(): T} fn - The code.
 * @returns {T} What it answered.
 * @private
 */
function asUserCode(slothlet, fn) {
	if (slothlet === null || slothlet === undefined || (slothlet._viewRun === null && RUN_SELF_DELEGATION === 0)) return fn();
	const previous = slothlet._viewRun;
	// An access delegated to the run's `self` answers plainly for the views it reads through, not for the code it runs: a
	// captured node that code touches is the run's again (see {@link runSelfAt}).
	const delegation = RUN_SELF_DELEGATION;
	slothlet._viewRun = null;
	RUN_SELF_DELEGATION = 0;
	try {
		return fn();
	} finally {
		slothlet._viewRun = previous;
		RUN_SELF_DELEGATION = delegation;
	}
}

/**
 * Marks a member a node's saved version leaves to the node as it is now (an accessor, a member of a module's own Proxy):
 * a read of it in a run reads it live.
 * @type {{live: true}}
 * @private
 */
const SNAPSHOT_LIVE_MEMBER = Objects.freeze({ __proto__: null, live: true });

/**
 * Whether neither the node nor anything it holds has changed on the instance since the run's start: each node and each
 * object below it is read by its descriptors against the snapshot's saved versions, and none has one. An accessor or a
 * Proxy the module holds answers false (the caller then reads the node through the run's view). The tree is walked once,
 * with a set of the nodes already seen and a work list in place of recursion, so a cycle, a node reached twice and a
 * deep chain cannot run it away.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object} snap - The run's snapshot.
 * @returns {boolean} True when nothing below it changed.
 * @private
 */
function subtreeAsStarted(wrapper, snap) {
	const seen = new Set();
	const work = [wrapper.____slothletInternal.proxy];
	SetMethods.add(seen, work[0]);
	const take = (holder) => {
		const keys = Reflect.ownKeys(holder);
		for (let index = 0; index < keys.length; index++) {
			if (typeof keys[index] === "string" && isFrameworkReservedKey(keys[index])) continue;
			const described = Reflect.getOwnPropertyDescriptor(holder, keys[index]);
			if (described === undefined) continue;
			if (!("value" in described)) return false;
			const value = described.value;
			if (value !== null && (typeof value === "object" || typeof value === "function") && !SetMethods.has(seen, value)) {
				SetMethods.add(seen, value);
				listPush(work, value);
			}
		}
		return true;
	};
	while (work.length > 0) {
		const item = ArrayMethods.pop(work);
		const held = resolveWrapper(item);
		if (held !== null) {
			if (versionAt(snap.instance, held, snap.base) !== CURRENT) return false;
			if (!take(held)) return false;
			const object = inRunTree(held) ? null : moduleObjectOf(held);
			if (object !== null && !util.types.isProxy(object) && !take(object)) return false;
			continue;
		}
		if (util.types.isProxy(item) || versionAt(snap.instance, item, snap.base) !== CURRENT) return false;
		if (typeof item !== "function" && !take(item)) return false;
	}
	return true;
}

/**
 * How many values a node stands for (see {@link backingAt}).
 * @type {number}
 * @private
 */
const BACKINGS = 4;

/**
 * One of the values a node stands for: the module's own object it was built from, the source value, its impl, and the
 * value the framework's composition layer holds under the impl.
 * @param {object} internal - The node's internal record.
 * @param {number} index - Which value, from 0 to {@link BACKINGS} less one.
 * @returns {*} The value.
 * @private
 */
function backingAt(internal, index) {
	if (index === 0) return internal.moduleObject;
	if (index === 1) return internal.sourceValue;
	return index === 2 ? internal.impl : layerUnderlying(internal.impl);
}

/**
 * Whether a value is one a node stands for (see {@link backingAt}): a node holding it has its own record of it.
 * @param {object} internal - The node's internal record.
 * @param {object} value - The value.
 * @returns {boolean} True when the node stands for it.
 * @private
 */
function standsFor(internal, value) {
	for (let index = 0; index < BACKINGS; index++) if (backingAt(internal, index) === value) return true;
	return false;
}

/**
 * The object a node stands for, when the window saved that object as itself (it had no node when the file was saved,
 * see {@link saveUnread}), else null.
 * @param {object} domain - The instance's run domain.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {object|null} The module's object.
 * @private
 */
function savedSource(domain, wrapper) {
	const internal = wrapper.____slothletInternal;
	for (let index = 0; index < BACKINGS; index++) {
		const value = backingAt(internal, index);
		if (value === null || value === undefined || typeof value !== "object" || util.types.isProxy(value)) continue;
		if (WeakMapMethods.has(domain.versions, value)) return value;
	}
	return null;
}

/**
 * What a saved copy of an object holds, as the content of a node standing for that object (see {@link captureNode}).
 * @type {WeakMap<object, {members: Map<PropertyKey, object>, extensible: boolean, prototype: (object|null)}>}
 * @private
 */
const COPY_CONTENT = new WeakMap();

/**
 * The content of a node standing for an object, from the copy the window saved of that object.
 * @param {object} copy - The saved copy (see `shallowCopy` in `helpers/run-snapshot`).
 * @returns {{members: Map<PropertyKey, object>, extensible: boolean, prototype: (object|null)}} The content.
 * @private
 */
function contentOfCopy(copy) {
	let made = WeakMapMethods.get(COPY_CONTENT, copy);
	if (made !== undefined) return made;
	const members = new Map();
	for (let index = 0, keys = Reflect.ownKeys(copy); index < keys.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(copy, keys[index]);
		if (isFrameworkReservedKey(keys[index])) continue;
		MapMethods.set(
			members,
			keys[index],
			"value" in described
				? { __proto__: null, ...described }
				: { __proto__: null, live: true, accessor: { __proto__: null, ...described } }
		);
	}
	made = { members, extensible: Reflect.isExtensible(copy), prototype: Reflect.getPrototypeOf(copy) };
	WeakMapMethods.set(COPY_CONTENT, copy, made);
	return made;
}

/**
 * The content of a node from the copy the window saved of the object it stands for (see {@link contentOfCopy}), with the
 * members the node holds beside that object: a named export beside an object default, a module mounted below it.
 * @type {WeakMap<object, WeakMap<object, {members: Map<PropertyKey, object>, extensible: boolean, prototype: (object|null)}>>}
 * @private
 */
const NODE_COPY_CONTENT = new WeakMap();

/**
 * What a node held when the window saved the object it stands for (see {@link NODE_COPY_CONTENT}).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object} source - The object the window saved.
 * @param {object} copy - The saved copy.
 * @returns {{members: Map<PropertyKey, object>, extensible: boolean, prototype: (object|null)}} The content.
 * @private
 */
function contentAtNode(wrapper, source, copy) {
	let byNode = WeakMapMethods.get(NODE_COPY_CONTENT, copy);
	if (byNode === undefined) {
		byNode = new WeakMap();
		WeakMapMethods.set(NODE_COPY_CONTENT, copy, byNode);
	}
	let made = WeakMapMethods.get(byNode, wrapper);
	if (made !== undefined) return made;
	made = contentOfCopy(copy);
	const extra = new Map();
	for (let index = 0, keys = Reflect.ownKeys(wrapper); index < keys.length; index++) {
		const key = keys[index];
		// A member the object holds, held then or was given since is the object's to answer for.
		if (
			(MapMethods.has(made.members, key) || Objects.hasOwn(source, key)) &&
			!(moduleObjectOf(wrapper) !== null && moduleObjectOf(wrapper, key) === null)
		)
			continue;
		keepMember(extra, wrapper, key, Reflect.getOwnPropertyDescriptor(wrapper, key));
	}
	if (extra.size > 0) {
		const members = new Map();
		for (let index = 0, list = mapEntriesToArray(made.members); index < list.length; index++)
			MapMethods.set(members, list[index][0], list[index][1]);
		for (let index = 0, list = mapEntriesToArray(extra); index < list.length; index++)
			MapMethods.set(members, list[index][0], list[index][1]);
		made = { ...made, members };
	}
	// A node closed, or given a prototype, apart from its object answers as the node.
	if (made.extensible && !nodeOpen(wrapper)) made = { ...made, extensible: false };
	if (moduleObjectOf(wrapper) === null && ownsPrototype(wrapper)) made = { ...made, prototype: wrapper.___recordedPrototype() };
	WeakMapMethods.set(byNode, wrapper, made);
	return made;
}

/**
 * What a node holds, to be saved before the file it belongs to runs outside every run: what the window saved of the
 * object the node stands for when it has no node of its own yet, else {@link captureNode}; and for an array or an
 * instance, the object each member holds now, not the node a member held before it was replaced.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {{members: Map<PropertyKey, (object|symbol)>, extensible: boolean}} The content.
 * @private
 */
function captureFile(wrapper) {
	const domain = domainOf(wrapper.____slothlet);
	if (domain !== null && !inRunTree(wrapper)) {
		const source = savedSource(domain, wrapper);
		if (source !== null && savedThisWindow(domain, source)) {
			const held = versionAt(domain, source, domain.newest);
			if (held !== CURRENT) return contentAtNode(wrapper, source, held);
		}
	}
	const made = captureNode(wrapper);
	if (!inRunTree(wrapper) && moduleObjectOf(wrapper) === null) {
		const impl = wrapper.____slothletInternal.impl;
		const holder = impl !== null && typeof impl === "object" && !util.types.isProxy(impl) ? layerUnderlying(impl) : null;
		// Only a member the node holds as a node of its own can be one the object no longer holds.
		const own = holder === null ? [] : Reflect.ownKeys(wrapper);
		for (let index = 0; index < own.length; index++) {
			const key = own[index];
			const member = MapMethods.get(made.members, key);
			if (member === undefined || member.live) continue;
			const child = member.value !== null && typeof member.value === "object" ? resolveWrapper(member.value) : null;
			if (child === null) continue;
			const described = Reflect.getOwnPropertyDescriptor(holder, key);
			if (described === undefined || !("value" in described)) continue;
			const value = described.value;
			if (value === null || typeof value !== "object" || util.types.isProxy(value) || resolveWrapper(value) !== null) continue;
			if (!standsFor(child.____slothletInternal, value)) MapMethods.set(made.members, key, { __proto__: null, ...member, value });
		}
	}
	return made;
}

/**
 * Save the objects a node's value holds that no node stands for yet, so a change made inside one later does not show
 * in the runs open.
 * @param {object} domain - The instance's run domain.
 * @param {UnifiedWrapper} node - The node.
 * @param {Set<object>} seen - What the window's walk has saved already (one set for all the nodes of the file).
 * @param {function(object): boolean} skip - Tells the objects the walk leaves alone.
 * @returns {void}
 * @private
 */
function saveUnread(domain, node, seen, skip) {
	if (inRunTree(node)) return;
	let holder = moduleObjectOf(node);
	if (holder === null) {
		const impl = node.____slothletInternal.impl;
		holder = impl !== null && typeof impl === "object" && !util.types.isProxy(impl) ? layerUnderlying(impl) : null;
	}
	if (holder === null || builtinKind(holder) !== null) return;
	for (let index = 0, keys = Reflect.ownKeys(holder); index < keys.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(holder, keys[index]);
		const value = described === undefined ? undefined : described.value;
		if (value === null || typeof value !== "object" || util.types.isProxy(value) || resolveWrapper(value) !== null) continue;
		const mine = Reflect.getOwnPropertyDescriptor(node, keys[index]);
		const child = mine !== undefined && mine.value !== null && typeof mine.value === "object" ? resolveWrapper(mine.value) : null;
		if (child !== null && standsFor(child.____slothletInternal, value)) continue;
		checkpointDeep(domain, value, seen, skip);
	}
}

/**
 * Put a member a node holds in its content (see {@link captureNode}).
 * @param {Map<PropertyKey, object>} members - The content's members.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {PropertyKey} key - The member.
 * @param {PropertyDescriptor|undefined} described - The member's descriptor.
 * @returns {void}
 * @private
 */
function keepMember(members, wrapper, key, described) {
	if (described === undefined || isFrameworkReservedKey(key) || MapMethods.has(members, key)) return;
	if (!("value" in described)) {
		// Read live while the node holds it; kept as it was, for a run to read once the instance deletes it.
		const original = originalAccessor(described);
		MapMethods.set(members, key, {
			__proto__: null,
			live: true,
			accessor: {
				__proto__: null,
				get: original.get,
				set: original.set,
				enumerable: described.enumerable === true,
				configurable: described.configurable !== false
			}
		});
		return;
	}
	// A child node answering a value in its place (a primitive a file exports) is kept as that value.
	let value = described.value;
	const child = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
	if (child !== null && child.___holdsValue()) value = child.___heldValue();
	// A member the node's own store holds read-only (`writable: false` on the wrapper) is the node's own
	// representation of one it takes a write for: the member reads as writable data unless the node holds it
	// genuinely read-only (asked through the node, or read-only in what the node stands for), as the node
	// answers a write at it (#1398). A member fixed read-only keeps the fixing.
	MapMethods.set(members, key, {
		__proto__: null,
		value,
		enumerable: described.enumerable === true,
		writable: described.writable !== false || reportsWritable(wrapper, key),
		configurable: described.configurable !== false
	});
}

/**
 * What a node holds now, as a run that started before its next change reads it (see `helpers/run-snapshot`): each
 * member the node holds on itself (a child node, or a value it keeps) and each its value holds, with the attributes it
 * has, as the node's own traps would find it. Accessors and the members of a module's own Proxy are left to be read
 * live; an accessor is kept as well, for a run to read once the node no longer holds it. Nothing runs: only the node's own store and its value are read, by their descriptors.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {{members: Map<PropertyKey, (object|symbol)>, extensible: boolean}} The content. It also holds what the
 *   object each accessor the build took from a module's own object was taken from held then (`accessors`, see
 *   `heldAccessors`), which decides a write to the accessor in a run that started then (#1823).
 * @private
 */
function captureNode(wrapper) {
	const members = new Map();
	const keep = (key, described) => keepMember(members, wrapper, key, described);
	// A node fronting a module's own object holds what that object holds (the node follows it on its next read): the
	// object is read, so a change the module made through its own variable and the node has not followed yet is not
	// taken for the node's. A node of a run's tree holds its members itself: it does not follow the object.
	const object = inRunTree(wrapper) ? null : moduleObjectOf(wrapper);
	// Whether the node takes new members and the prototype it holds, as they are now.
	const open = nodeOpen(wrapper);
	// What a closing of the node touches as it is now, for a run that reads this content after the node changed. An
	// instance that may close its structure is never asked.
	const kind = refusesStructureClose(wrapper.____slothlet) ? wrapper.____slothlet.handlers.ownership.ownKind(wrapper) : null;
	const prototype = snapshotPrototype(wrapper);
	if (object !== null) {
		const keys = Reflect.ownKeys(object);
		for (let index = 0; index < keys.length; index++)
			if (moduleObjectOf(wrapper, keys[index]) !== null) keep(keys[index], Reflect.getOwnPropertyDescriptor(object, keys[index]));
		// A named export the file has beside the object default is the node's own member, never the object's: the node holds it
		// (see moduleObjectOf), so a run that started before the node's next change reads it as well (#1282).
		const held = Reflect.ownKeys(wrapper);
		for (let index = 0; index < held.length; index++) {
			if (!MapMethods.has(members, held[index]) && moduleObjectOf(wrapper, held[index], true) === null)
				keep(held[index], Reflect.getOwnPropertyDescriptor(wrapper, held[index]));
		}
		return { members, extensible: open && Reflect.isExtensible(object), prototype, kind, accessors: heldAccessors(wrapper) };
	}
	const own = Reflect.ownKeys(wrapper);
	for (let index = 0; index < own.length; index++) keep(own[index], Reflect.getOwnPropertyDescriptor(wrapper, own[index]));
	const impl = wrapper.____slothletInternal.impl;
	if (impl !== null && (typeof impl === "object" || typeof impl === "function")) {
		if (util.types.isProxy(impl) && !isCompositionLayer(impl)) {
			// A module's own Proxy answers for itself: its members are read live.
		} else {
			const held = layerUnderlying(impl);
			const keys = Reflect.ownKeys(held);
			for (let index = 0; index < keys.length; index++) {
				const key = keys[index];
				// A function's own `length`, `name`, `arguments` and `caller` are the language's, answered by the node as they
				// are now. Its `prototype` is the object it held then, which the instance may replace.
				if (typeof held === "function" && (key === "length" || key === "name" || key === "arguments" || key === "caller")) {
					if (!MapMethods.has(members, key)) MapMethods.set(members, key, SNAPSHOT_LIVE_MEMBER);
					continue;
				}
				keep(key, Reflect.getOwnPropertyDescriptor(held, key));
			}
		}
	}
	return { members, extensible: open, prototype, kind, accessors: heldAccessors(wrapper) };
}

/**
 * Marks a prototype the snapshot cannot tell (see {@link snapshotPrototype}).
 * @type {symbol}
 * @private
 */
const SNAPSHOT_UNKNOWN_PROTOTYPE = Symbol("slothlet.snapshot.unknownPrototype");

/**
 * The prototype a node holds now, as slothlet holds it (no reader's view of it): its array's, its built-in's, its
 * module object's, the one its record holds, or its value's. Read by the platform only, nothing of the module runs.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {object|null|symbol} The prototype, or {@link SNAPSHOT_UNKNOWN_PROTOTYPE}.
 * @private
 */
function snapshotPrototype(wrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (internal.runPrototype !== undefined) return internal.runPrototype.prototype;
	if (Arrays.isArray(impl)) return Reflect.getPrototypeOf(layerUnderlying(impl));
	if (impl !== null && typeof impl === "object" && util.types.isProxy(impl) && !isCompositionLayer(impl)) return SNAPSHOT_UNKNOWN_PROTOTYPE;
	if (holdsDataKind(impl)) return Reflect.getPrototypeOf(impl);
	const moduleObject = moduleObjectOf(wrapper);
	if (moduleObject !== null) return Reflect.getPrototypeOf(moduleObject);
	if (ownsPrototype(wrapper)) return wrapper.___recordedPrototype();
	if (impl !== null && (typeof impl === "object" || typeof impl === "function")) return Reflect.getPrototypeOf(layerUnderlying(impl));
	return SNAPSHOT_UNKNOWN_PROTOTYPE;
}

/**
 * Save the prototypes of a module's own a node inherits from (and its class's prototype, for a class), for the runs
 * open (see {@link checkpointBuiltin}): the module's code changes them as themselves.
 * @param {object|null} domain - The instance's domain.
 * @param {UnifiedWrapper} node - The node's wrapper.
 * @returns {void}
 * @private
 */
function checkpointNodePrototypes(domain, node) {
	const prototype = snapshotPrototype(node);
	if (prototype !== SNAPSHOT_UNKNOWN_PROTOTYPE && !isLanguagePrototype(prototype) && resolveWrapper(prototype) === null)
		checkpointBuiltin(domain, prototype);
	// A function's own prototype is a class's, or holds what the module put on it, and is saved as any object is. A plain
	// function's that still holds only its `constructor` is saved as the function only, its content made when a run that
	// started before the module gave it more reads it (see saveDefaultPrototype).
	const classPrototype = node.___wrapperClassPrototype();
	if (classPrototype === null || isLanguagePrototype(classPrototype)) return;
	const fn = layerUnderlying(node.____slothletInternal.impl);
	if (isDefaultPrototype(classPrototype, fn)) saveDefaultPrototype(domain, classPrototype, fn);
	else checkpointBuiltin(domain, classPrototype);
}

/**
 * A change a run's view makes to a node the instance closed (froze, sealed, or made non-extensible) after the run
 * started: the node took it when the run started, so it is held to the write rules at its path and kept by the run,
 * without going through the node, which no longer takes it.
 * @param {*} node - The node, as the run's view reads through it.
 * @param {string|symbol} prop - The member.
 * @param {"set"|"define"|"delete"|"prototype"|"close"} op - The change (a member's, or the node's own: its prototype, or
 *   closing it, with a null `prop`).
 * @param {*} payload - The value, descriptor or prototype.
 * @param {function(object): boolean} sink - Where the run keeps it.
 * @returns {boolean} Whether it was kept.
 * @internal
 */
function runWriteSinceClosed(node, prop, op, payload, sink) {
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null) return false;
	// A node whose impl is a module's own Proxy is read live: the run cannot keep a change to it either when the node
	// closed after the run started, so it is refused here as takeRunWrite refuses it while the node is open (#1394).
	// A member a layer holds itself is the node's own, which the run keeps as it keeps any node write(#1394).
	if (moduleProxyRoute(wrapper.____slothletInternal?.impl, prop) !== null)
		throw new wrapper.____SlothletError("RUN_PROXY_WRITE_REFUSED", { path: segmentsOf(wrapper.____slothletInternal.apiPath) });
	assertOwnedWrite(wrapper, prop);
	if (op === "set") return sink({ op, value: wrapper.___wrapOnSet(prop, payload) });
	if (op === "define") return sink({ op, descriptor: payload });
	if (op === "prototype") return sink({ op, prototype: payload });
	if (op === "close") return sink({ op });
	// A removal the run keeps answers the accessor's own gate first, as the trap handoff does for an open node
	// (#1624): the getter's rules refuse the delete outside a run, and a node the instance closed after the run
	// started cannot answer the delete through its trap, whose handoff the close bypasses (#1641). A member the run
	// holds as data of its own view is skipped: its accessor answers nothing for it (#1624).
	const held = Objects.getOwnPropertyDescriptor(wrapper, prop);
	if (!runKeptMemberWrite(wrapper.____slothlet, wrapper.____slothletInternal.apiPath, prop, held)) {
		// The read alone is for the getter's gate: its answer is discarded (#1391).
		if (held !== undefined && !("value" in held)) void wrapper[prop];
	}
	return sink({ op: "delete" });
}

/**
 * The `run()` / `scope()` record of the code running now for an instance (see `RUN_COPY` in `helpers/flow-stores`), or
 * null outside any run.
 * @param {object} slothlet - The instance.
 * @returns {object|null} The record.
 * @private
 */
function runningRecord(slothlet) {
	const viewed = viewRunRecord(slothlet);
	if (viewed !== null) return viewed;
	return ambientRecord(slothlet);
}

/**
 * The record of the run the code running now is in, whatever view is answering (see {@link runningRecord}).
 * @param {object} slothlet - The instance.
 * @returns {object|null} The record.
 * @private
 */
function ambientRecord(slothlet) {
	const contextManager = slothlet?.contextManager;
	let record = contextManager?.tryGetContext?.(slothlet.instanceID)?.[RUN_COPY];
	if (record === undefined || record === null) {
		const active = contextManager?.tryGetContext?.();
		record = active?.slothlet === slothlet ? (active[RUN_COPY] ?? null) : null;
	}
	return record === null || record.torn ? null : record;
}

/**
 * The view of the run's `self` at an api path, for the code running now in a full-isolation run: what the module's
 * `self` resolves to there, reached through a view of the instance's tree the code holds from before the run (#1271).
 * The view reads and changes as the run's `self` does — a write made through the captured view stays in the run, and a
 * read answers the instance as of the run's start — so the access answers as one through `self` in the run does,
 * whichever path reached it. Null when the code running is not a module's own inside such a run: the host's accesses
 * are its own (a change through `api` there reaches the instance, #1111), the code the host's change on the instance
 * runs acts on the instance as the change does, a partial run keeps no snapshot, and the framework's own work and a
 * build read and write what they work on, never for a run.
 * A view that stands for a value rather than a node (a member view: what a method returned, a value a built-in's
 * method handed out, a member under a symbol key) carries the path it was reached through, which need not be where the
 * value sits: it names `standsFor`, and the delegation holds only where the run's `self` at that path reads that very
 * value, so an access is never answered off another value at the same path.
 * @param {object} slothlet - The instance.
 * @param {string[]} parts - The api path the view stands at.
 * @param {*} [standsFor] - The value the view stands for, when the path alone does not name it.
 * @returns {object|null} The run's `self` view at the path, or null.
 * @internal
 */
function runSelfAt(slothlet, parts, standsFor = undefined) {
	// A view the run's `self` itself reads through answers as it reads: its own access decides for its run, and an
	// access one of these delegations is making answers plainly, as the run's views answer for their run (see
	// {@link runSelfDelegated}).
	if (RUN_SELF_DELEGATION !== 0) return null;
	// A view of a run that is answering answers for the run it belongs to, whoever's code uses it, with the caller
	// evidence the view's own access carries (#1277, #1284): its access is never the running code's to answer as the
	// run's `self` would.
	if (viewRunRecord(slothlet) !== null) return null;
	const record = runningRecord(slothlet);
	if (record === null || record.frameworkOps > 0 || slothlet.____buildDepth > 0 || HOST_CHANGE_DEPTH !== 0 || HOST_INSTANCE_CHANGE !== 0)
		return null;
	// A run that has a tree of its own answers its readers through that tree and the borrowed keys it holds (#936): a
	// captured reference there is routed by that machinery. A run opened in another is a run like any: the code in it
	// reaches the nested run's `self`, so its write stays in the nested run and the run outside does not read it.
	const run = record[RUN_SELF];
	if (run === undefined || run === null || run.forked) return null;
	const snap = record.snap ?? null;
	if (snap === null || snap.closed) return null;
	// Only module code a call accounts for: the host's own code that reaches a module's code directly (a trap of a
	// module's Proxy the host was handed, a setter it assigns to) runs no call, and acts on the instance as the host's
	// change does (#1111).
	const contextManager = slothlet.contextManager;
	if (!contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper) return null;
	// The run's own `self`, as the flow's store holds it: the root view `makeRunSelf` made when the run opened (a call's
	// store, a copy of the run's, carries it too). The walk reads through the run's views, which read through the very
	// views that delegate to them, so it is guarded the same way (see {@link runSelfDelegated}).
	const store = contextManager?.tryGetContext?.(slothlet.instanceID) ?? contextManager?.tryGetContext?.() ?? null;
	let at = store === null ? undefined : store.self;
	if (at === undefined || at === null) return null;
	RUN_SELF_DELEGATION++;
	try {
		for (let index = 0; index < parts.length; index++) {
			if (at === null || at === undefined) return null;
			at = at[parts[index]];
		}
	} finally {
		RUN_SELF_DELEGATION--;
	}
	if (at === null || (typeof at !== "object" && typeof at !== "function")) return null;
	if (standsFor !== undefined) {
		// What the run's view at the path reads through, down to the instance's own value (a nested run's view reads
		// through its parent's).
		let real = unwrapSelfView(at);
		while (real !== null && (typeof real === "object" || typeof real === "function") && WeakMapMethods.has(RUN_VIEW_REALS, real))
			real = unwrapSelfView(WeakMapMethods.get(RUN_VIEW_REALS, real));
		if (real !== standsFor) return null;
	}
	return at;
}

/**
 * The view of the run's `self` at an api path, for a change a node a full-isolation run stored delegates to the node
 * it fronts (see {@link runSelfAt}): the change is the run's own wherever it is made from, so it goes to the run's
 * view of the fronted node and stays in the run's record, never to the instance's node (#1394). Unlike
 * {@link runSelfAt}, whoever makes the change answers here — the run's stored node is the run's own to change — while
 * the host's writes through `api` never reach this path (a host change through `api` runs as one, see
 * `HOST_CHANGE_DEPTH`). Null when no such run is answering, or its `self` reads nothing of the node's at the path.
 * @param {object} slothlet - The instance.
 * @param {string[]} parts - The api path of the fronted node.
 * @returns {object|null} The run's `self` view at the path, or null.
 * @internal
 */
function runStoredSelfAt(slothlet, parts) {
	if (RUN_SELF_DELEGATION !== 0) return null;
	// A view of a run answering is the run's own change delegating out of a node it fronts: it routes back here
	// (see the delegation, #1394). A view of another run's answering does not answer for this one.
	const record = runningRecord(slothlet);
	if (record === null || record.frameworkOps > 0 || slothlet.____buildDepth > 0 || HOST_CHANGE_DEPTH !== 0 || HOST_INSTANCE_CHANGE !== 0)
		return null;
	const run = record[RUN_SELF];
	if (run === undefined || run === null || run.forked) return null;
	const snap = record.snap ?? null;
	if (snap === null || snap.closed) return null;
	const contextManager = slothlet.contextManager;
	const store = contextManager?.tryGetContext?.(slothlet.instanceID) ?? contextManager?.tryGetContext?.() ?? null;
	let at = store === null ? undefined : store.self;
	if (at === undefined || at === null) return null;
	RUN_SELF_DELEGATION++;
	try {
		for (let index = 0; index < parts.length; index++) {
			if (at === null || at === undefined) return null;
			at = at[parts[index]];
		}
	} finally {
		RUN_SELF_DELEGATION--;
	}
	if (at === null || (typeof at !== "object" && typeof at !== "function")) return null;
	return at;
}

/**
 * How deep the accesses delegated to a run's `self` through captured views are (see {@link runSelfAt} and
 * {@link runSelfDelegated}).
 * @type {number}
 * @private
 */
let RUN_SELF_DELEGATION = 0;

/**
 * The view of the run's `self` at the path of the node `impl` fronts, for a read or a check a node a full-isolation
 * run stored makes through it: the run's changes through the stored node landed in the run's record of the fronted
 * node (see {@link runStoredSelfAt}), so its reads and `in` checks answer from there too, as plain JS answers a write
 * it just made (#1394). Null when `impl` fronts no node, or no such run is answering.
 * @param {object} slothlet - The instance.
 * @param {object|Function} impl - The impl of the node making the read.
 * @returns {object|null} The run's `self` view at the fronted node's path, or null.
 * @internal
 */
function runStoredViewFor(slothlet, impl) {
	const fronted = resolveWrapper(impl);
	if (fronted === null || fronted === undefined || !fronted.____slothletInternal) return null;
	const parts = filterList(splitText(String(fronted.____slothletInternal.apiPath), "."), Boolean);
	return runStoredSelfAt(slothlet, parts);
}

/**
 * The value the run the code running now is in holds at an api path: what it stored at the path itself, or what the
 * object it stored higher up holds there (its own record first, then those of the runs it is opened in, the nearest
 * first). The object, and a function met on the way, are followed down by their own descriptors, so no getter runs; a
 * Proxy met on the way answers its `getOwnPropertyDescriptor` trap, which does run. Undefined when the run holds
 * nothing at the path, or the code is in no run with such a record.
 * @param {object} slothlet - The instance.
 * @param {string[]} parts - The api path.
 * @returns {{value: *}|undefined} The value the run holds at the path (undefined for a member it deleted); a function
 * standing at the path is the value, and one met above it is walked through like an object.
 * @internal
 */
function runStoredAt(slothlet, parts) {
	const run = runningRecord(slothlet)?.[RUN_SELF];
	if (run === undefined || run === null || parts.length === 0) return undefined;
	for (let at = run; at !== undefined && at !== null; at = at.parent) {
		for (let length = parts.length; length >= 1; length--) {
			const key = ArrayMethods.join(copyList(parts, 0, length - 1), RUN_PATH_SEPARATOR);
			const members = MapMethods.get(at.writes, key);
			const entry = members === undefined ? undefined : MapMethods.get(members, parts[length - 1]);
			if (entry === undefined) continue;
			// The record keeps the member as the run's changes left it, one resolved descriptor per key: its value for
			// data, and nothing for a member the run deleted or left an accessor (an assignment to one runs its setter
			// and stands as it was).
			let value = entry.descriptor?.value;
			for (let index = length; index < parts.length; index++) {
				if (value === null || (typeof value !== "object" && typeof value !== "function")) return undefined;
				const descriptor = Objects.getOwnPropertyDescriptor(value, parts[index]);
				if (descriptor === undefined || !Objects.hasOwn(descriptor, "value")) return undefined;
				value = descriptor.value;
			}
			return { value };
		}
	}
	return undefined;
}

/**
 * Make the access a view of the instance's tree delegates to the run's `self` at its path (see {@link runSelfAt}):
 * while it runs, a view of the instance's tree the code touches answers plainly, as the run's views answer for their
 * run themselves and read through the views that delegate (#936, #1277).
 * @template T
 * @param {function(): T} access - The access.
 * @returns {T} What it answered.
 * @internal
 */
function runSelfDelegated(access) {
	RUN_SELF_DELEGATION++;
	try {
		return access();
	} finally {
		RUN_SELF_DELEGATION--;
	}
}

/**
 * The node a run's view is about to call or construct through, for the one trap that makes on it: the call is the run's own
 * already, so a view of the instance's tree standing there goes to its node and never back to the run's `self` (see
 * {@link runSelfAt}). It is taken by that trap (see {@link takeRunCall}), so the body of what is called runs without it and
 * a kept view that body uses makes its own decision.
 * @type {object|Function|null}
 * @private
 */
let RUN_CALL = null;

/**
 * Call or construct through `node` for a run's view (see {@link RUN_CALL}).
 * @template T
 * @param {object|Function} node - What the view calls through.
 * @param {function(): T} call - The call.
 * @returns {T} What it answered.
 * @private
 */
function asRunCall(node, call) {
	const previous = RUN_CALL;
	RUN_CALL = node;
	try {
		return call();
	} finally {
		RUN_CALL = previous;
	}
}

/**
 * Whether the access a view of the instance's tree is answering is the call a run's view makes through it, and take the mark.
 * @param {object|Function} view - The view.
 * @returns {boolean} Whether it is.
 * @internal
 */
function takeRunCall(view) {
	if (RUN_CALL !== view) return false;
	RUN_CALL = null;
	return true;
}

/**
 * Whether a view's trap or call was reached by another view forwarding to it, and take the mark (see {@link forwardingTo}).
 * A run's own view that reads or calls through its parent's view is that run's own access to a copy of the parent's world,
 * not a use of the parent's view by code, so the parent's view does not act for the parent there. The mark names the run
 * the forwarded-to view belongs to and is taken by that view's first trap or call, so code the trap goes on to run (an
 * accessor, a method body, a Proxy's trap) never sees it and makes its own decision on any view it touches (#1277).
 * @param {object|null} record - The record of the run the view being entered belongs to.
 * @returns {boolean} Whether another view forwarded to it.
 * @private
 */
function takeForward(record) {
	const slothlet = record?.owner;
	if (slothlet === undefined || slothlet === null || slothlet._viewForward !== record) return false;
	slothlet._viewForward = null;
	return true;
}

/**
 * Make `call`, a read or a call a run's view forwards to a view of an outer run, marked as the view's own access (see
 * {@link takeForward}). The mark is per instance, set for this synchronous call only, and restored after it.
 * @template T
 * @param {object|null|undefined} target - The record of the run whose view `call` reaches first.
 * @param {function(): T} call - The read or call.
 * @returns {T} What it answered.
 * @private
 */
function forwardingTo(target, call) {
	const slothlet = target?.owner;
	if (slothlet === undefined || slothlet === null) return call();
	const previous = slothlet._viewForward;
	slothlet._viewForward = target;
	try {
		return call();
	} finally {
		slothlet._viewForward = previous;
	}
}

/**
 * {@link forwardingTo} for a call made on `real` when it is one of a run's views.
 * @template T
 * @param {*} real - What the calling view reads through.
 * @param {function(): T} call - The call.
 * @returns {T} What it answered.
 * @private
 */
function forwardedTo(real, call) {
	if (real === null || (typeof real !== "object" && typeof real !== "function")) return call();
	const outer = WeakMapMethods.get(RUN_OF_VIEW, real);
	return outer === undefined ? call() : forwardingTo(outer.record, call);
}

/**
 * The store of the run a view belongs to when code using the view acts for that run, or undefined when it does not: a view
 * acts for its own run whoever uses it (an ancestor, a descendant, a sibling, the host), unless the code is in that run
 * already or the run is over, whose copy may be torn down (#1277).
 * @param {object|null} record - The record of the run the view belongs to.
 * @returns {object|undefined} The store to run in.
 * @private
 */
function actingStore(record) {
	const slothlet = record?.owner;
	if (slothlet === null || slothlet === undefined || record.torn) return undefined;
	const store = record.stores?.[0];
	// A view's own trap running inside another of the same run's is not code using the view.
	if (store === undefined || slothlet._viewRun === record) return undefined;
	// Code already in the view's run runs as it is; code of any other run, or the host's, is acting for it.
	return ambientRecord(slothlet) === record ? undefined : store;
}

/**
 * Who the code using a view outside any flow is, read before the view's run is entered (#2565): null for the host's own
 * code, and the module where the frames name the code as a module's, so that through the view it gets the answer it
 * gets through the api. The live runtime tells the caller from the frames at the access itself, and is left as it is.
 * Read once per use, from the stack alone: no answer is shared and none is kept. Code nothing places in one module
 * names nobody here, and the access is decided by the gates it reaches.
 * @param {object} slothlet - The instance the view belongs to.
 * @param {boolean} [write=false] - Asked for a change made through the view, which is answered as a write is.
 * @returns {{wrapper: object, ceiling: object|null}|null} The caller, or null where none is named.
 * @private
 */
function rvTold(slothlet, write = false) {
	if (slothlet.contextManager.kind === "live") return null;
	const held = { write };
	let wrapper;
	try {
		wrapper = hostRunDefiner(slothlet, false, null, held);
	} catch (error) {
		// `hostRunDefiner` weighs no rule, so a refusal of it with no caller says only that nobody can be named: code it
		// cannot place, or a stack slothlet cannot read. The gates the access reaches then decide it.
		if (error?.code !== "PERMISSION_DENIED" || error.details?.caller !== null) throw error;
		return null;
	}
	return wrapper === null ? null : { wrapper, ceiling: held.ceiling ?? null };
}

/**
 * Run `fn` for the run a view belongs to: its `self`, context and tree, with the identity of the code making the call (a
 * view gives its caller nothing). Code running in that run already, or a run that is over, runs `fn` as it is (#1277).
 * @param {object|null} record - The record of the run the view belongs to.
 * @param {function(): *} fn - What to run.
 * @returns {*} What `fn` answered.
 * @private
 */
function inRunOf(record, fn) {
	const store = actingStore(record);
	if (store === undefined) return fn();
	const slothlet = record.owner;
	return slothlet.contextManager.runInRunStore(slothlet.instanceID, store, fn, () => rvTold(slothlet));
}

/**
 * A call through a run's view: it runs for the view's run (see {@link inRunOf}) unless the view was reached by another
 * view forwarding to it (see {@link takeForward}), or stands for the host's `api` (`acts` false), whose calls the reader's
 * run answers. A generator the call returns runs each step for that run too: its body runs at `next()`, outside the call.
 * @param {object|null} record - The record of the run the view belongs to.
 * @param {boolean} acts - Whether the view acts for its run.
 * @param {function(): *} fn - The call.
 * @returns {*} What `fn` answered.
 * @private
 */
function callInRunOf(record, acts, fn) {
	if (record === null || record === undefined) return fn();
	const slothlet = record.owner;
	if (takeForward(record) || !acts) return asUserCode(slothlet, fn);
	const store = actingStore(record);
	if (store === undefined) return asUserCode(slothlet, fn);
	const result = slothlet.contextManager.runInRunStore(
		slothlet.instanceID,
		store,
		() => asUserCode(slothlet, fn),
		() => rvTold(slothlet)
	);
	return util.types.isGeneratorObject(result) ? stepsInRunOf(record, result) : result;
}

/**
 * A generator object a call through a run's view returned, whose every step runs for the view's run (see {@link inRunOf}):
 * the steps are taken by whoever iterates, and a generator's body runs at each, not at the call.
 * @param {object|null} record - The record of the run the view belongs to.
 * @param {object} original - The generator object.
 * @returns {object} The generator to iterate.
 * @private
 */
function stepsInRunOf(record, original) {
	const isAsync = FunctionMethods.call(PrototypeFunctions.Object.isPrototypeOf, GENERATOR_STEPS.asyncGenerator, original);
	const steps = isAsync ? GENERATOR_STEPS.asyncGenerator : GENERATOR_STEPS.generator;
	const step = (name) => (value) => inRunOf(record, () => asUserCode(record.owner, () => Reflect.apply(steps[name], original, [value])));
	const driver = { next: step("next"), return: step("return"), throw: step("throw") };
	driver[isAsync ? Symbol.asyncIterator : Symbol.iterator] = () => driver;
	const standIn = isAsync
		? (async function* () {
				return yield* driver;
			})()
		: (function* () {
				return yield* driver;
			})();
	Reflect.setPrototypeOf(standIn, Reflect.getPrototypeOf(original));
	return standIn;
}

/**
 * Save a value the instance hands out as itself (a `Map`, a `Date`, an object a leaf returned) and what it reaches,
 * once per window while a run is open: the code it is handed to may change it where slothlet does not see the change
 * (host code calling through `api` inside a run included), and the runs open read it as it was (see `checkpointDeep`
 * in `helpers/run-snapshot`). Shared live objects are left alone.
 * @param {object} slothlet - The instance.
 * @param {*} value - The value handed out.
 * @returns {void}
 * @private
 */
function checkpointHandout(slothlet, value) {
	if (value === null || typeof value !== "object" || RUN_VIEW_ACCESS !== 0) return;
	noteHandedBuiltin(slothlet, value);
	const domain = domainOf(slothlet);
	if (!runsOpen(domain) || savedThisWindow(domain, value) || util.types.isProxy(value)) return;
	checkpointBuiltin(domain, value);
}

/**
 * How deep in reads and calls a run's `self` makes through a node the code running is (see
 * {@link throughRunView}): what such a read or call hands back reaches the run as its own copy or view, never
 * as itself, so it is not saved for the other runs.
 * @type {number}
 * @private
 */
let RUN_VIEW_ACCESS = 0;

/**
 * What a reader in a full-isolation run is handed for a plain object or an array a member getter answered (#1143): the
 * run's own copy of it, one per original object per run (see `ownCopy` in `helpers/run-snapshot`), so a write the reader
 * makes through it stays in the run and its identity holds within the run. Anything else is handed out as the getter
 * returned it: a plain object the run holds of its own, a prototype, a Proxy, a built-in, and every read made outside a
 * full-isolation run.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member the getter answered.
 * @param {*} value - What the getter returned.
 * @returns {*} The value handed out.
 * @internal
 */
function runGetterCopy(slothlet, prop, value) {
	if (prop === "prototype" || value === null || typeof value !== "object" || util.types.isProxy(value)) return value;
	if (slothlet.____buildDepth > 0) return value;
	const record = runningRecord(slothlet);
	const runSelf = record === null ? undefined : record[RUN_SELF];
	if (runSelf === undefined || runSelf === null || record.frameworkOps > 0) return value;
	const snap = record.snap;
	if (snap === null || snap === undefined || snap.closed) return value;
	if (WeakSetMethods.has(runSelf.local, value)) return value;
	const prototype = Reflect.getPrototypeOf(value);
	return prototype === Objects.prototype || prototype === Arrays.prototype || prototype === null ? ownCopy(snap, value) : value;
}

/**
 * Make a read or call a run's `self` makes through a node (see {@link RUN_VIEW_ACCESS}).
 * @template T
 * @param {function(): T} access - The read or call.
 * @returns {T} What it returns.
 * @internal
 */
function throughRunView(access) {
	RUN_VIEW_ACCESS++;
	try {
		return access();
	} finally {
		RUN_VIEW_ACCESS--;
	}
}

/**
 * How deep in a trap of one of a run's views the code running is (see {@link viewTraps}): what a view reads or changes
 * through the api root or a node is the run's, never the host's (see {@link hostOnInstance}).
 * @type {number}
 * @private
 */
let VIEW_TRAP_DEPTH = 0;

/**
 * The wrapper a run's view is about to call or construct through, for the one trap that call makes on it (#936). It is
 * set around the view's `apply` and `construct` and cleared by the first trap that reads it, so the body of the leaf
 * the view called runs as module code and not as a view reading through the node. `RUN_VIEW_ACCESS` is not used for
 * this on purpose: it stays raised for the whole body of the called leaf, where a reference the run captured earlier
 * would then reach the lender's node.
 * @type {object|null}
 * @private
 */
let VIEW_PASS = null;

/**
 * The intrinsic prototypes holding a generator's and an async generator's `next`, `return` and `throw`.
 * @type {{generator: object, asyncGenerator: object}}
 * @private
 */
const GENERATOR_STEPS = {
	generator: Objects.getPrototypeOf(function* () {}).prototype,
	asyncGenerator: Objects.getPrototypeOf(async function* () {}).prototype
};

/**
 * The top-level key of an api path.
 * @param {unknown} apiPath - The path (a derived getter may give anything else).
 * @returns {string|null} The first segment, or null for the root or a non-path.
 * @private
 */
function topKeyOfPath(apiPath) {
	if (typeof apiPath !== "string" || apiPath === "") return null;
	const dot = StringMethods.indexOf(apiPath, ".");
	return dot === -1 ? apiPath : StringMethods.slice(apiPath, 0, dot);
}

/**
 * The key-to-epoch map of the keys the running run borrows (#936), or null.
 * @param {object} slothlet - The instance.
 * @returns {Map<string, number>|null} The map.
 * @private
 */
function borrowedOf(slothlet) {
	const borrowed = runningRecord(slothlet)?.values?._borrowedEpochs;
	return borrowed === undefined ? null : borrowed;
}

/**
 * Whether a node a borrowing run's root holds answers the access as itself (#936): the run's own view reading through
 * it, a host change made on the instance, a run write, or the one trap a view's call or `new` makes. Any other reader
 * (a captured reference, `this`, the host through a held reference) gets the run's view at the node's path, because the
 * node stays stale for the run, as any foreign node is.
 * @param {object} slothlet - The instance.
 * @param {object} wrapper - The node's wrapper.
 * @param {object} internal - Its internal record.
 * @returns {boolean} Whether it answers as itself.
 * @private
 */
function borrowAnswersAsItself(slothlet, wrapper, internal) {
	let pass = false;
	if (VIEW_PASS === wrapper) {
		VIEW_PASS = null;
		pass = true;
	}
	if (!pass && VIEW_TRAP_DEPTH === 0 && HOST_CHANGE_DEPTH === 0 && runShared.RUN_WRITE === null) return false;
	// A node a reload re-pointed is no run's borrowed node, however its epoch reads (#1302).
	if (internal.repointed === true) return false;
	const borrowed = borrowedOf(slothlet);
	if (borrowed === null) return false;
	const top = topKeyOfPath(internal.apiPath);
	return top !== null && MapMethods.get(borrowed, top) === internal.epoch;
}

/**
 * The run's view of a key it borrows, where a walk of the run's tree starts (#936); undefined when the run does not
 * borrow the key.
 * @param {object} slothlet - The instance.
 * @param {string} key - The top-level key.
 * @param {boolean} [host=false] - Whether the host reaches the key through `api`: the view is the one whose changes are the host's,
 *   taken from the run that holds the key (see {@link holderOf}).
 * @returns {object|undefined} The view.
 * @private
 */
function borrowStart(slothlet, key, host = false) {
	const borrowed = borrowedOf(slothlet);
	if (borrowed === null || !MapMethods.has(borrowed, key)) return undefined;
	let run = runningRecord(slothlet)[RUN_SELF];
	// A run nested in the borrowing one inherits the keys it borrows and holds none itself: the host's read and write are the
	// run's that owns the key (the nested run reads through it).
	if (host) run = holderOf(run, key);
	return run === undefined || run === null ? undefined : host ? run.borrowHostView(key) : run.borrowView(key);
}

/**
 * The run that holds a top-level key for the code running in a run (#936): the run itself or the nearest of its parents that
 * holds the key, whether it borrows it or owns it. A run that has no tree of its own holds nothing (it reads its parent's),
 * a run with a tree of its own holds every key it does not borrow.
 * @param {object|undefined|null} from - The run's state.
 * @param {string} key - The top-level key.
 * @returns {object|undefined} The run's state when it borrows the key, undefined when the nearest holder owns it.
 * @private
 */
function holderOf(from, key) {
	for (let run = from; run !== undefined && run !== null; run = run.parent) {
		if (SetMethods.has(run.borrowed, key)) return run;
		if (run.forked) return undefined;
	}
	return undefined;
}

/**
 * Whether the key a view of `own` stands under is borrowed by whoever holds it for the code running now (see {@link holderOf}):
 * a run opened under `own` that owns the key reads and changes its own copy, though `own` borrows it. Code running outside
 * `own` and the runs under it reads as `own` does.
 * @param {object} slothlet - The instance.
 * @param {object} own - The run the view is of.
 * @param {string} key - The top-level key.
 * @returns {boolean} Whether it is borrowed.
 * @private
 */
function keyBorrowed(slothlet, own, key) {
	if (slothlet._borrowers === 0) return false;
	const record = runningRecord(slothlet);
	let underOwn = false;
	for (let run = record === null ? undefined : record[RUN_SELF]; run !== undefined && run !== null; run = run.parent) {
		if (run === own) {
			underOwn = true;
			break;
		}
	}
	return underOwn ? holderOf(record[RUN_SELF], key) !== undefined : SetMethods.has(own.borrowed, key);
}

/**
 * Whether the reader's root borrows the node's top-level key: the node is the lender's own (#936).
 * @param {object} wrapper - The node's wrapper.
 * @returns {boolean} Whether it does.
 * @private
 */
function borrowedByReader(wrapper) {
	const internal = wrapper.____slothletInternal;
	// A node a reload re-pointed is no run's borrowed node, however its epoch reads (#1302).
	if (internal.repointed === true) return false;
	const borrowed = borrowedOf(wrapper.____slothlet);
	if (borrowed === null) return false;
	const top = topKeyOfPath(internal.apiPath);
	return top !== null && MapMethods.get(borrowed, top) === internal.epoch;
}

/**
 * The instance's node behind what a view reads through: a run opened in the borrowing run reads through its parent's view,
 * which reads through the node (#936).
 * @param {*} real - What a view reads through.
 * @returns {*} The node.
 * @private
 */
function instanceNodeOf(real) {
	let raw = unwrapSelfView(real);
	while (raw !== null && typeof raw === "object" && WeakMapMethods.has(RUN_VIEW_REALS, raw))
		raw = unwrapSelfView(WeakMapMethods.get(RUN_VIEW_REALS, raw));
	return raw;
}

/**
 * Each view of a borrowed node → what it does to keep a change another run made there, as made (see `mirrorHostChange`).
 * @type {WeakMap<object, Function>}
 * @private
 */
const VIEW_RECORDERS = new WeakMap();

treeBorrow.borrow = (view, keys) => WeakMapMethods.get(RUN_OF_VIEW, view).borrow(keys);
treeBorrow.answers = borrowAnswersAsItself;
treeBorrow.start = borrowStart;
treeBorrow.borrowedByReader = borrowedByReader;
treeBorrow.barrier = (wrapper) => snapshotBarrier(wrapper);
/**
 * Run code of a module's own (a getter, a setter, a method of a module's own Proxy) that a view's trap reached, outside
 * the view's trap: the code is the module's, so a node it captured before the run answers as any foreign node does,
 * not as itself (#936). The host's change made on the instance (`HOST_CHANGE_DEPTH`) is left as it is: code it runs acts on
 * the instance, as the change does. Only the borrowing path calls this, so nothing else changes.
 * @param {Function} fn - The code to run.
 * @param {*} [a] - Its first argument.
 * @param {*} [b] - Its second argument.
 * @param {*} [c] - Its third argument.
 * @param {*} [d] - Its fourth argument.
 * @param {*} [e] - Its fifth argument.
 * @param {*} [f] - Its sixth argument.
 * @returns {*} What it returned.
 * @private
 */
function outsideViewTrap(fn, a, b, c, d, e, f) {
	const view = VIEW_TRAP_DEPTH;
	const write = runShared.RUN_WRITE;
	const pass = VIEW_PASS;
	VIEW_TRAP_DEPTH = 0;
	runShared.RUN_WRITE = null;
	VIEW_PASS = null;
	try {
		return fn(a, b, c, d, e, f);
	} finally {
		VIEW_TRAP_DEPTH = view;
		runShared.RUN_WRITE = write;
		VIEW_PASS = pass;
	}
}
treeBorrow.outside = outsideViewTrap;

/**
 * Ask something of a node without using up the pass a run's view set for the call it is making ({@link VIEW_PASS}): the
 * pass is for the trap that makes the call, and a check made before it leaves it as it was.
 * @param {function(): *} ask - The question.
 * @returns {*} Its answer.
 * @private
 */
treeBorrow.keepingPass = (ask) => {
	const pass = VIEW_PASS;
	try {
		return ask();
	} finally {
		VIEW_PASS = pass;
	}
};

// The host's `api` root read of a key the run borrows is the run's view of it.
treeBorrow.startHost = (slothlet, key) => (hostOnInstance(slothlet, rootGate(slothlet)) ? borrowStart(slothlet, key, true) : undefined);

/**
 * The run whose Proxy the host is changing through now (see {@link mirrorHostChange}), the instance's
 * own context being no run's.
 * @type {object|null}
 * @private
 */
let HOST_RUN = null;

/**
 * Whether a change is being kept in a run from a change made on a node of the instance's (see {@link mirrorHostChange}).
 * @type {boolean}
 * @private
 */
let MIRRORING = false;

/**
 * Keep in a run the change a module's own Proxy made on a node the run borrows while the host wrote through it: the trap
 * of the Proxy runs once on the instance, and writes a node the module captured. A run that owns its tree has the change
 * mirrored into it as the host's change goes (see `hostChange`); a node the run borrows is the instance's own, so the run
 * keeps the change in its own record, as a change the host's view makes there. Only the writes of the trap are kept: a
 * setter the host reached on a node runs on the instance alone, as it does for a run that owns its tree.
 * @param {object} wrapper - The node the change was made on.
 * @param {string} trap - The trap: `set`, `defineProperty` or `deleteProperty`.
 * @param {string|symbol} prop - The member.
 * @param {*} given - The value or the descriptor.
 * @returns {void}
 * @internal
 */
function mirrorHostChange(wrapper, trap, prop, given) {
	if (HOST_CHANGE_DEPTH === 0 || MIRRORING || VIEW_TRAP_DEPTH !== 0 || runShared.RUN_WRITE !== null) return;
	if (trap !== "set" && trap !== "defineProperty" && trap !== "deleteProperty") return;
	if (HOST_RUN === null) return;
	const internal = wrapper.____slothletInternal;
	// A node a reload re-pointed is no run's borrowed node: its writes land on the successor (#1302).
	if (internal.repointed === true) return;
	const apiPath = internal.apiPath;
	const top = topKeyOfPath(apiPath);
	if (top === null || StringMethods.includes(apiPath, "Symbol(")) return;
	// The run the host's change was made in, or the nearest of its parents that borrows the key, and the node it borrows there.
	const run = holderOf(HOST_RUN, top);
	if (run === undefined || MapMethods.get(run.epochs, top) !== internal.epoch) return;
	let view = run.borrowHostView(top);
	const rest = StringMethods.slice(apiPath, top.length + 1);
	const segments = rest === "" ? [] : splitText(rest, ".");
	MIRRORING = true;
	try {
		for (let index = 0; index < segments.length; index++) {
			view = view[segments[index]];
			if (view === null || (typeof view !== "object" && typeof view !== "function")) return;
		}
		// Recorded as made, running nothing: an accessor the change reached ran on the instance, where the host made it.
		const record = WeakMapMethods.get(VIEW_RECORDERS, view);
		if (record !== undefined) record(trap === "set" ? "set" : trap === "defineProperty" ? "define" : "delete", prop, given);
	} finally {
		MIRRORING = false;
	}
}

/**
 * How many writes of nodes a host change is inside of when a write is made (a module's own Proxy's trap counts as one): the
 * host's change is kept by the run at its first two levels, never by what the code it runs writes below them (#936).
 * @type {number}
 * @private
 */
let MIRROR_NEST = 0;

/**
 * Make a write a node's trap made while no tree of the run's own answers for it (a write the host's change reached), and keep
 * it in the run as {@link mirrorHostChange} does, unless it is made by code a write below the host's change ran.
 * @param {object} wrapper - The node the change was made on.
 * @param {string} trap - The trap: `set`, `defineProperty` or `deleteProperty`.
 * @param {string|symbol} prop - The member.
 * @param {*} given - The value or the descriptor.
 * @param {function(): *} change - Makes the change on the node.
 * @returns {*} What the change answered.
 * @internal
 */
function mirrorAround(wrapper, trap, prop, given, change) {
	const depth = MIRROR_NEST;
	MIRROR_NEST++;
	let done;
	try {
		done = change();
	} finally {
		MIRROR_NEST--;
	}
	if (done !== false && depth <= 1) mirrorHostChange(wrapper, trap, prop, given);
	return done;
}
treeBorrow.mirrorAround = mirrorAround;
/**
 * Whether the code running now is the host's, changing a module's own Proxy a key borrowed by a run holds (see
 * {@link borrowedHostProxy}).
 * @param {object} slothlet - The instance.
 * @param {string} topKey - The top-level key of the node that holds the Proxy.
 * @returns {boolean} Whether it is.
 * @private
 */
function hostChangesProxy(slothlet, topKey) {
	const top = nodeWrapperOf(Reflect.getOwnPropertyDescriptor(slothlet[INSTANCE_FIELD]("api"), topKey)?.value);
	return top !== null && borrowHostGate(slothlet, top, 0);
}

/**
 * The module's own Proxies the host is handed, each by the Proxy: one object for the Proxy, whichever run reads it, as the Proxy
 * itself is what the host is handed on a tree the run owns.
 * @type {WeakMap<object, object>}
 * @private
 */
const HOST_PROXIES = new WeakMap();

/**
 * What the host is handed for a module's own Proxy a borrowed key holds: one object for the Proxy and every run (kept across
 * runs, as the host keeps the Proxy a run's own tree handed it), reading the Proxy itself. A change the host makes through it
 * is routed by the run running when it is made, not the run that handed it out: in a run that borrows the key, the host's set,
 * definition and deletion run once on the Proxy, the module's trap with them, as the host's own change, and what the trap writes
 * on the nodes it captured is kept by that run (see {@link mirrorHostChange}); anywhere else they are the Proxy's own. A change
 * module code makes through it is its run's view's, as the same change through the run's `self` is.
 * @param {object} slothlet - The instance.
 * @param {object} original - The Proxy the node holds.
 * @param {string} topKey - The top-level key of the node that holds it.
 * @returns {object} What the host is handed.
 * @private
 */
function borrowedHostProxy(slothlet, original, topKey) {
	const known = WeakMapMethods.get(HOST_PROXIES, original);
	if (known !== undefined) return known;
	// The run that borrows the key for the code running now.
	const holder = () => {
		const at = runningRecord(slothlet)?.[RUN_SELF];
		return at === undefined || at === null ? undefined : holderOf(at, topKey);
	};
	// The run's view of the Proxy, for the changes module code makes through it.
	const viewedBy = (run) => (run.snap === null || run.snap === undefined ? original : runProxyView(run.snap, original));
	const onInstance = (run, change) => {
		HOST_CHANGE_DEPTH++;
		const hostRun = HOST_RUN;
		const nest = MIRROR_NEST;
		HOST_RUN = run;
		// The trap is one level of the host's change: what it writes is kept, what that writes in turn is not (see mirrorAround).
		MIRROR_NEST = 1;
		try {
			return change();
		} finally {
			MIRROR_NEST = nest;
			HOST_RUN = hostRun;
			HOST_CHANGE_DEPTH--;
		}
	};
	const held = new NativeProxy(original, {
		set: (target, key, given, receiver) => {
			const run = holder();
			if (run === undefined) return Reflect.set(target, key, given, receiver === held ? undefined : receiver);
			if (!hostChangesProxy(slothlet, topKey)) return Reflect.set(viewedBy(run), key, given, receiver === held ? undefined : receiver);
			// A receiver of another object takes the write as on any Proxy without a trap of its own: made once, with it.
			if (receiver !== held && receiver !== undefined) return onInstance(run, () => Reflect.set(original, key, given, receiver));
			return onInstance(run, () => Reflect.set(original, key, given));
		},
		defineProperty: (target, key, descriptor) => {
			const run = holder();
			if (run === undefined) return Reflect.defineProperty(target, key, descriptor);
			return hostChangesProxy(slothlet, topKey)
				? onInstance(run, () => Reflect.defineProperty(original, key, descriptor))
				: Reflect.defineProperty(viewedBy(run), key, descriptor);
		},
		deleteProperty: (target, key) => {
			const run = holder();
			if (run === undefined) return Reflect.deleteProperty(target, key);
			return hostChangesProxy(slothlet, topKey)
				? onInstance(run, () => Reflect.deleteProperty(original, key))
				: Reflect.deleteProperty(viewedBy(run), key);
		}
	});
	WeakMapMethods.set(HOST_PROXIES, original, held);
	return held;
}

/**
 * A run view's proxy handler, each trap but a call counted in {@link VIEW_TRAP_DEPTH} while it runs: the view reads
 * and changes the run's tree through the root and the nodes it holds, also when the host is the one using the view.
 * @param {object|null} record - The record of the run the view belongs to.
 * @param {object} handler - The view's handler.
 * @param {boolean} [acts=true] - Whether code the view runs (an accessor, a method) runs for the view's run: a `self` view's does,
 *   a view of the host's `api` stands for its path and the reader's run answers it.
 * @returns {object} The handler the view's proxy is built on.
 * @private
 */
function viewTraps(record, handler, acts = true) {
	const traps = { __proto__: null };
	for (let index = 0, keys = Reflect.ownKeys(handler); index < keys.length; index++) {
		const name = keys[index];
		const trap = handler[name];
		if (name === "apply" || name === "construct" || typeof trap !== "function") {
			traps[name] = trap;
			continue;
		}
		const writes = name === "set" || name === "defineProperty" || name === "deleteProperty" || name === "setPrototypeOf";
		traps[name] = function slothlet_runViewTrap(a, b, c, d) {
			// A view another run's view forwarded to is that run's own access, and answers for that run (see takeForward).
			const forwarded = record !== null && takeForward(record);
			// Decided here, where code enters the view, before the view marks itself as the one answering.
			const store = forwarded || !acts ? undefined : actingStore(record);
			VIEW_TRAP_DEPTH++;
			const owner = record?.owner;
			const previous = owner?._viewRun;
			// The view acts for its own run, whichever run's code uses it (#1277); the host's `api` is answered by the reader's.
			if (owner !== undefined && !forwarded) owner._viewRun = acts ? record : null;
			try {
				return store === undefined
					? FunctionMethods.call(trap, handler, a, b, c, d)
					: record.owner.contextManager.runInRunStore(
							record.owner.instanceID,
							store,
							() => FunctionMethods.call(trap, handler, a, b, c, d),
							() => rvTold(record.owner, writes)
						);
			} finally {
				if (owner !== undefined) owner._viewRun = previous;
				VIEW_TRAP_DEPTH--;
			}
		};
	}
	return traps;
}

/**
 * Read `access` as one of a run's views does (see {@link VIEW_TRAP_DEPTH}).
 * @template T
 * @param {function(): T} access - The read.
 * @returns {T} What it returns.
 * @private
 */
function asRunView(access) {
	VIEW_TRAP_DEPTH++;
	try {
		return access();
	} finally {
		VIEW_TRAP_DEPTH--;
	}
}

/**
 * Read `access` as one of a run's views does, for the run the view belongs to (see {@link viewTraps}).
 * @template T
 * @param {object|null} record - The record of the run.
 * @param {function(): T} access - The read.
 * @returns {T} What it returns.
 * @private
 */
function asOwnRun(record, access) {
	const owner = record?.owner;
	if (owner === undefined || owner === null) return asRunView(access);
	const previous = owner._viewRun;
	owner._viewRun = record;
	try {
		return asRunView(access);
	} finally {
		owner._viewRun = previous;
	}
}

/**
 * Whether the code running now is the host's, in a run that has a tree of its own, reaching the api root or a node of
 * the instance's tree: the host's `api` is the instance's api in a run, and a host that uses it there chooses not to be
 * isolated, so what it reads and changes through it is the instance's (see {@link asInstance}). Module code, a run's
 * `self` and the run's view the host gets from `run.self()` keep to the run's tree.
 * @param {object} slothlet - The instance.
 * @param {object} gate - The node's wrapper, or the root's gate, whose caller is resolved.
 * @returns {boolean} True when the access is the host's on the instance.
 * @internal
 */
function hostOnInstance(slothlet, gate) {
	if (VIEW_TRAP_DEPTH !== 0 || HOST_CHANGE_DEPTH !== 0 || runShared.RUN_WRITE !== null) return false;
	// A build (the run's tree being made, and what the run kept written into it) and the framework's own changes are not
	// the host's. A run's copy of a tree is made, and what was written into the tree it copies carried into it, before the
	// operation that asked for it counts as the framework's (see asFrameworkOp), and outside the loader's own depth: its
	// build mark tells it apart. A nested run's record reads its parent's tree, so without it the build of the nested
	// run's tree would pass for the host's change, and its writes would reach the instance.
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi) || slothlet[IN_BUILD]?.() === true) return false;
	const record = runningRecord(slothlet);
	if (record === null || record.values === null || record.values === undefined) return false;
	// The framework's own operations in the run (an add, a remove, a reload) read and change the run's tree through the
	// root, as `api.slothlet.api.add()` does (see asFrameworkOp).
	if (record.frameworkOps > 0) return false;
	return isHostRead(gate);
}

/**
 * How deep in one of the host's changes through `api` the code running is (see {@link hostChange}): the change is made
 * on each tree as it is made there, never handed on again.
 * @type {number}
 * @private
 */
let HOST_CHANGE_DEPTH = 0;

/**
 * How deep in one of the host's changes through `api` on the instance's tree the code running is, while a run with no
 * tree of its own is open (see {@link asHostInstanceChange}).
 * @type {number}
 * @private
 */
let HOST_INSTANCE_CHANGE = 0;

/**
 * Make a change to a node of the instance's tree, or to its root, marking it as the host's while a run is open and the
 * change is the host's through `api` in a run that has no tree of its own: code the change runs (a setter, a trap of a
 * module's Proxy) acts on the instance as the change does (#1111), so a node that code captured before the run is not
 * answered as the run's `self` there (see {@link runSelfAt}). A change that goes through {@link hostChange} is marked
 * there already; module code's, a build's and the framework's own changes are left as they are.
 * @template T
 * @param {object} slothlet - The instance.
 * @param {object} gate - The node's wrapper, or the root's gate, whose caller is resolved.
 * @param {function(): T} change - The change.
 * @returns {T} What the change answered.
 * @internal
 */
function asHostInstanceChange(slothlet, gate, change) {
	if (VIEW_TRAP_DEPTH !== 0 || HOST_CHANGE_DEPTH !== 0 || runShared.RUN_WRITE !== null) return change();
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return change();
	const record = runningRecord(slothlet);
	if (record === null || record.frameworkOps > 0 || !isHostRead(gate)) return change();
	HOST_INSTANCE_CHANGE++;
	try {
		return change();
	} finally {
		HOST_INSTANCE_CHANGE--;
	}
}

/**
 * The clock that orders the changes a run makes before it has a tree of its own: those a full-isolation run's `self`
 * keeps, and those that reach the instance (see {@link noteInstanceChange}). Both are written into the run's tree, once
 * it has one, in the order made.
 * @type {number}
 * @private
 */
let RUN_CHANGE_TICK = 0;

/**
 * The changes to the instance's tree a run keeps when it has no tree of its own yet (see {@link noteInstanceChange}),
 * by the trap that made each, as a {@link RunWrite}: a member set, defined or deleted, and a prototype given to or a
 * closing of the object itself (`prop` null). Sealing and freezing reach the traps as definitions and a closing.
 * @type {object}
 * @private
 */
const INSTANCE_CHANGES = {
	__proto__: null,
	set: (prop, value) => ({ __proto__: null, op: "set", prop, value }),
	defineProperty: (prop, descriptor) => ({ __proto__: null, op: "define", prop, descriptor: { __proto__: null, ...descriptor } }),
	deleteProperty: (prop) => ({ __proto__: null, op: "delete", prop }),
	setPrototypeOf: (prototype) => ({ __proto__: null, op: "prototype", prop: null, prototype }),
	preventExtensions: () => ({ __proto__: null, op: "close", prop: null })
};

/**
 * Keep a change made in a run that has no tree of its own yet and reaching the instance (the host's change through
 * `api`, and with partial isolation module code's through `self`): a tree the run gets later is copied from the instance
 * as of the run's start, which leaves the change out, so the change is written into that tree too (see
 * {@link carryRunChanges}), and reads in the run give back what was written (#1129). A full-isolation run's `self`
 * keeps its own changes (see `makeRunSelf`); a build's and the framework's own changes are not the run's.
 * @param {object} slothlet - The instance.
 * @param {Array<string|symbol>} parts - The path of the object changed, from the api root.
 * @param {string} trap - The trap that made the change (see {@link INSTANCE_CHANGES}); any other is not kept.
 * @param {*} b - The trap's second argument (the member, or the prototype given).
 * @param {*} c - The trap's third argument (the value set, or the descriptor defined).
 * @returns {void}
 * @internal
 */
function noteInstanceChange(slothlet, parts, trap, b, c) {
	const make = INSTANCE_CHANGES[trap];
	if (make === undefined) return;
	if (VIEW_TRAP_DEPTH !== 0 || HOST_CHANGE_DEPTH !== 0 || runShared.RUN_WRITE !== null) return;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return;
	const record = preForkRecord(slothlet);
	if (record === null) return;
	if (record.instanceChanges === null || record.instanceChanges === undefined) record.instanceChanges = [];
	listPush(record.instanceChanges, { __proto__: null, ...make(b, c), parts: listCopy(parts), tick: ++RUN_CHANGE_TICK });
}

/**
 * The owner of a member a full-isolation run with no tree of its own changed, read off the change the run keeps for it
 * (see `keep` in {@link makeRunSelf}), innermost run first: the module that created it, null for a member module code had created
 * and the run deleted, undefined when no run holds a change there or the change names no creator, and the tree's ownership
 * answers. A run with a tree of its own reads that tree's ownership.
 * @param {object} slothlet - The instance.
 * @param {string} apiPath - The member's api path.
 * @returns {{moduleID: string, value: *}|null|undefined} The creator and what it wrote, null, or undefined.
 * @internal
 */
function runCreatedOwner(slothlet, apiPath) {
	let run = runningRecord(slothlet)?.[RUN_SELF];
	if (run === undefined || run === null) return undefined;
	// A member with no api path (a symbol key carries none) can hold no change record either: the run's writes
	// are keyed by path, so nothing is kept there and the registry answers (#1736).
	if (typeof apiPath !== "string") return undefined;
	const parts = splitText(apiPath, ".");
	const prop = parts[parts.length - 1];
	const key = ArrayMethods.join(listCopy(parts, 0, parts.length - 1), RUN_PATH_SEPARATOR);
	for (; run !== undefined && run !== null && !run.forked; run = run.parent) {
		const members = MapMethods.get(run.writes, key);
		const entry = members === undefined ? undefined : MapMethods.get(members, prop);
		if (entry === undefined) continue;
		// The record holds a deletion as a null descriptor (#1601).
		if (entry.descriptor === null) return entry.created === null ? null : undefined;
		if (!entry.created) return undefined;
		return { moduleID: entry.created, value: entry.descriptor.value };
	}
	return undefined;
}

/**
 * Keep the host's change through `api` made in a run that reads the tree another run owns (the run it was opened in, at
 * any depth) and has no tree of its own: the change is made on that tree in place (see {@link hostChange}), and a tree
 * the run gets later is copied from it as of the run's start (see `Slothlet#outerStartOf`), which leaves the change out,
 * so it is written into that tree too, in the order made (see {@link carryRunChanges}, #1281).
 * @param {object} slothlet - The instance.
 * @param {Array<string|symbol>} parts - The path of the object changed, from the api root.
 * @param {string} trap - The trap that made the change (see {@link INSTANCE_CHANGES}); any other is not kept.
 * @param {*} b - The trap's second argument (the member, or the prototype given).
 * @param {*} c - The trap's third argument (the value set, or the descriptor defined).
 * @returns {void}
 * @private
 */
function noteReaderChange(slothlet, parts, trap, b, c) {
	const make = INSTANCE_CHANGES[trap];
	if (make === undefined) return;
	const record = runningRecord(slothlet);
	if (record === null || record.ownsTree === true || record.values === null || record.values === undefined) return;
	const snap = record.snap ?? null;
	if (snap === null || snap.closed) return;
	const epoch = slothlet._treeEpoch;
	if (typeof epoch !== "number" || epoch >= 0 || !opensIn(snap, slothlet._runTreeSnapshot?.(epoch) ?? null)) return;
	if (record.instanceChanges === null || record.instanceChanges === undefined) record.instanceChanges = [];
	listPush(record.instanceChanges, { __proto__: null, ...make(b, c), parts: listCopy(parts), tick: ++RUN_CHANGE_TICK });
}

/**
 * Whether a run's snapshot is of a run opened in the run that owns a snapshot (at any depth), not that run itself.
 * @param {object} snap - The run's snapshot.
 * @param {object|null} owner - The owning run's snapshot.
 * @returns {boolean} Whether it is.
 * @private
 */
function opensIn(snap, owner) {
	if (owner === null || owner.closed) return false;
	for (let at = snap; at.parent !== null && at.parent !== undefined; at = at.parent) if (at.parent === owner) return true;
	return false;
}

/**
 * The record of the run the code running now is in, when that run has no tree of its own yet and reads the instance
 * as of its start (the runs whose tree is copied as of then, see Slothlet#startOf); null otherwise.
 * @param {object} slothlet - The instance.
 * @returns {object|null} The record.
 * @private
 */
function preForkRecord(slothlet) {
	const record = runningRecord(slothlet);
	if (record === null || (record.values !== null && record.values !== undefined) || record.frameworkOps > 0) return null;
	const snap = record.snap;
	return snap === null || snap === undefined || snap.closed ? null : record;
}

/**
 * Keep a built-in object (a `Map`, a `Set`, a `Date`, a typed array) the instance hands out as itself to code in a run
 * that has no tree of its own yet (the host through `api`, and module code through `self` with partial isolation):
 * that code changes the object itself, where slothlet sees no change, and reads it as it is. The tree the run gets
 * later takes the object as it is then, not as of the run's start (see {@link takeHandedBuiltins}, #1129).
 * @param {object} slothlet - The instance.
 * @param {object} value - The object handed out.
 * @returns {void}
 * @private
 */
function noteHandedBuiltin(slothlet, value) {
	if (VIEW_TRAP_DEPTH !== 0 || builtinKind(value) === null) return;
	const record = preForkRecord(slothlet);
	if (record === null) return;
	if (record.handedBuiltins === null || record.handedBuiltins === undefined) record.handedBuiltins = new Set();
	SetMethods.add(record.handedBuiltins, value);
}

/**
 * Before a run's tree is copied as of the run's start: each built-in object the instance handed out as itself to the
 * run's code (see {@link noteHandedBuiltin}) is taken into the run as it is now, so the run's tree holds what that code
 * changed on it. A built-in the run already has a copy of its own of (one its full-isolation `self` read) keeps that
 * copy.
 * @param {object} record - The run's record.
 * @param {object} snap - The run's snapshot.
 * @returns {void}
 * @internal
 */
function takeHandedBuiltins(record, snap) {
	const handed = record.handedBuiltins ?? null;
	record.handedBuiltins = null;
	if (handed === null) return;
	for (let index = 0, list = setToArray(handed); index < list.length; index++) currentBuiltinCopy(snap, list[index]);
}

/**
 * Write into a run's new tree what the run changed before it had one: what its `self` kept (full isolation, see
 * `makeRunSelf`) and, when the tree was copied from the instance as of the run's start, what the run's changes made on
 * the instance since (see {@link noteInstanceChange}), in the order made.
 * @param {object} slothlet - The instance.
 * @param {object} record - The run's record.
 * @param {function(function(): void): void} asBuild - Runs code as the build of the run's tree.
 * @param {boolean} fromStart - Whether the tree was copied as of the run's start.
 * @returns {void}
 * @internal
 */
function carryRunChanges(slothlet, record, asBuild, fromStart) {
	const changes = record.instanceChanges ?? null;
	record.instanceChanges = null;
	const carried = fromStart ? changes : null;
	// What the runs this one is in changed on the instance before they had a tree of their own: a tree this run gets is
	// built as of the outermost run's start (see `RunSnapshot`'s base), which leaves their changes out, so they go in
	// with the run's own, in the order made (#1136, #1135).
	const outer = [];
	for (let above = record.parent; above !== null && above !== undefined; above = above.parent) {
		const held = above.instanceChanges;
		if (held !== null && held !== undefined) listUnshift(outer, held);
	}
	markCreatedChanges(slothlet, carried);
	for (let index = 0; index < outer.length; index++) markCreatedChanges(slothlet, outer[index]);
	const runSelf = record[RUN_SELF];
	if (runSelf !== undefined && runSelf !== null) {
		runSelf.adopted(asBuild, carried, outer);
		return;
	}
	if (carried === null || carried.length === 0) return;
	let merged = carried;
	for (let index = 0; index < outer.length; index++) merged = mergeChanges(merged, outer[index]);
	asBuild(() => asRunView(() => slothlet.handlers.apiManager.carryRunWrites(merged)));
}

/**
 * Mark each change a run carries into its new tree from the instance (see {@link noteInstanceChange}) with the module
 * the instance records as having created the member it wrote, when it records one (#1736): the tree records the member
 * as that module's, as the instance does (see `ApiManager#carryRunWrites`), so ownership in the run answers as outside.
 * @param {object} slothlet - The instance.
 * @param {object[]|null} changes - The changes, or null.
 * @returns {void}
 * @private
 */
function markCreatedChanges(slothlet, changes) {
	if (changes === null || changes === undefined || changes.length === 0) return;
	const ownership = slothlet[INSTANCE_FIELD]("handlers")?.ownership ?? null;
	if (ownership === null) return;
	for (let index = 0; index < changes.length; index++) {
		const change = changes[index];
		// A delete notes whether the instance still records a creation at the member it deletes (#1736): when it does
		// not — the create and the delete are both in this run, and the delete already dropped the record — the
		// replay must forget the path it places the member at, or the placement would stand as the holder module's.
		if (change.op === "delete" && typeof change.prop === "string" && change.created === undefined) {
			const at = ArrayMethods.join(concatLists(mapList(change.parts, String), [change.prop]), ".");
			if (ownership.getStoredHistory(at).length === 0) change.created = null;
			continue;
		}
		if ((change.op !== "set" && change.op !== "define") || typeof change.prop !== "string" || change.created) continue;
		// The instance's records answer, not the tree's: the changes are the instance's, carried in. A creation another
		// module's replace holds off the api is not what was written (see `OwnershipManager#creatorOf`).
		const creator = ownership.creatorOf(ArrayMethods.join(concatLists(mapList(change.parts, String), [change.prop]), "."));
		if (creator !== null) change.created = creator;
	}
}

/**
 * Merge two lists of a run's changes, each in the order made, into one in that order (see {@link RUN_CHANGE_TICK}).
 * @param {object[]} first - The changes.
 * @param {object[]} second - The other changes.
 * @returns {object[]} Both, in the order made.
 * @private
 */
function mergeChanges(first, second) {
	const merged = [];
	let at = 0;
	let other = 0;
	while (at < first.length || other < second.length) {
		if (other >= second.length || (at < first.length && first[at].tick < second[other].tick)) listPush(merged, first[at++]);
		else listPush(merged, second[other++]);
	}
	return merged;
}

/**
 * The node at a path of the tree the code running now reads: the api root's member at the path's first name, and each
 * member below it at the next.
 * @param {object} slothlet - The instance.
 * @param {Array<string|symbol>} parts - The path.
 * @returns {object|Function|undefined} The node, or undefined when the tree has nothing there.
 * @private
 */
function nodeAtPath(slothlet, parts) {
	let node = slothlet.boundApi;
	for (let index = 0; index < parts.length; index++) {
		if (node === null || (typeof node !== "object" && typeof node !== "function")) return undefined;
		node = node[parts[index]];
	}
	return node === null || (typeof node !== "object" && typeof node !== "function") ? undefined : node;
}

/**
 * Make one of the host's changes through `api` (a write, a definition, a deletion, a prototype or a closing) in a run
 * that has a tree of its own, the way the host's `api` answers there: the change goes to the instance, and is made in
 * the run's tree too, at the same path, when the run's tree has it, so the host reads and calls what it changed in the
 * run as well. A change the instance refuses is not made in the run.
 *
 * A front the change stores (a write's value, a definition's) is stored on the instance as the instance's object the
 * front stands for (see {@link instanceValues}), and in the run's tree as the run's copy: neither tree holds the other's
 * object. A front that stands for no object of the instance's (one over a value only the run holds) makes the change
 * in the run's tree alone, as a write through that front does.
 * @param {object} slothlet - The instance.
 * @param {boolean} onInstance - Whether the node changed is the instance's (else the run's tree's).
 * @param {function(): boolean} here - The change on the node itself.
 * @param {function(object): boolean} there - The same change on the other tree's node at the node's path.
 * @param {Array<string|symbol>} parts - The node's path.
 * @param {string} [trap] - The trap the change is made through.
 * @param {*} [given] - The trap's third argument: a write's value, a definition's descriptor.
 * @param {*} [member] - The trap's second argument (the member, or the prototype given), for a change kept for a run
 *   that reads the tree another run owns (see {@link noteReaderChange}).
 * @returns {boolean} What the change on the node itself answered.
 * @internal
 */
function hostChange(slothlet, onInstance, here, there, parts, trap, given, member) {
	HOST_CHANGE_DEPTH++;
	let done = false;
	try {
		done = hostChangeOn(slothlet, onInstance, here, there, parts, trap, given);
		return done;
	} finally {
		HOST_CHANGE_DEPTH--;
		if (done !== false) noteReaderChange(slothlet, parts, trap, member, given);
	}
}

/**
 * Make one of the host's changes through `api` on each tree (see {@link hostChange}).
 * @param {object} slothlet - The instance.
 * @param {boolean} onInstance - Whether the node changed is the instance's (else the run's tree's).
 * @param {function(): boolean} here - The change on the node itself.
 * @param {function(object): boolean} there - The same change on the other tree's node at the node's path.
 * @param {Array<string|symbol>} parts - The node's path.
 * @param {string} [trap] - The trap the change is made through.
 * @param {*} [given] - The trap's third argument.
 * @returns {boolean} What the change on the node itself answered.
 * @private
 */
function hostChangeOn(slothlet, onInstance, here, there, parts, trap, given) {
	const stored = storedBy(trap, given);
	const resolve = stored === undefined ? NO_FRONTS : instanceValues(slothlet, stored);
	const fronts = resolve === null || resolve === NO_FRONTS ? null : asInstance(slothlet, resolve);
	if (resolve === null || (resolve !== NO_FRONTS && fronts === null)) {
		// The run's tree alone: the instance holds nothing the change stores.
		if (!onInstance) return here();
		const node = nodeAtPath(slothlet, parts);
		return node === undefined ? true : there(node);
	}
	const onInstanceSide = (change) => asInstance(slothlet, () => storingFronts(fronts, change));
	if (onInstance) {
		const done = onInstanceSide(here);
		if (!done) return done;
		const node = nodeAtPath(slothlet, parts);
		if (node !== undefined) there(node);
		return done;
	}
	const node = asInstance(slothlet, () => nodeAtPath(slothlet, parts));
	if (node !== undefined && !onInstanceSide(() => there(node))) return false;
	return here();
}

/**
 * The values a change through a node's or the root's trap stores: a write's value, a definition's value; undefined for
 * any other change.
 * @param {string|undefined} trap - The trap.
 * @param {*} given - The trap's third argument.
 * @returns {Array<*>|undefined} The values.
 * @private
 */
function storedBy(trap, given) {
	if (trap === "set") return [given];
	if (trap === "defineProperty" && given !== null && typeof given === "object" && "value" in given) return [given.value];
	return undefined;
}

/**
 * Run `change` with each front in `fronts` standing for the instance's object it maps to (see `unwrapSelfView`).
 * @template T
 * @param {Map<object, object>|null} fronts - Front → the instance's object, or null for none.
 * @param {function(): T} change - The change.
 * @returns {T} What it answered.
 * @private
 */
function storingFronts(fronts, change) {
	if (fronts === null) return change();
	const before = viewsShared.instanceFronts;
	viewsShared.instanceFronts = fronts;
	try {
		return change();
	} finally {
		viewsShared.instanceFronts = before;
	}
}

/**
 * What {@link instanceValues} answers for values among which no front is.
 * @type {symbol}
 * @private
 */
const NO_FRONTS = Symbol("no fronts");

/**
 * The instance's objects the host's fronts among `values` stand for (see {@link hostFront}), for a change the host
 * stores them with on the instance: the fronts are collected first (any front the host holds, whatever run made it),
 * then found on the instance by the function returned, which is called as the instance's code ({@link asInstance})
 * and answers each front's object, or null when one stands for none (a front over a value only the run holds), in
 * which case the change stores nothing on the instance. A front kept past its run, or made in another run of the
 * instance, stands for the object the instance holds at its place. A front of another instance stands for that
 * instance's object at its place, read as that instance's own code — or, when that instance holds none, as the front
 * itself, like any foreign object: the write is never dropped.
 * @param {object} slothlet - The instance.
 * @param {ArrayLike<*>} values - The values.
 * @returns {((function(): (Map<object, object>|null))|null|symbol)} The finder, null when a front stands for none, or
 *   {@link NO_FRONTS}.
 * @private
 */
function instanceValues(slothlet, values) {
	let places = null;
	for (let index = 0; index < values.length; index++) {
		const value = values[index];
		const place =
			value !== null && (typeof value === "object" || typeof value === "function")
				? WeakMapMethods.get(HOST_FRONT_PLACES, value)
				: undefined;
		if (place === undefined) continue;
		if (places === null) places = new Map();
		MapMethods.set(places, value, place);
	}
	if (places === null) return NO_FRONTS;
	return () => {
		const found = new Map();
		for (let index = 0, list = mapEntriesToArray(places); index < list.length; index++) {
			const place = list[index][1];
			// A front of another instance stands for that instance's object at its place, read as that instance's own.
			// The instance each front holds is read weakly (see {@link heldInstance}): one whose instance is gone stands
			// for none of anyone's.
			const owner = place.held.instance();
			const object = owner === undefined ? null : owner === slothlet ? place.locate() : asInstance(owner, () => place.locate());
			if (object === null) {
				// A front of the instance's whose object it no longer holds stands for none: the change stores nothing on
				// the instance. One whose instance is gone, or of another instance's whose object that instance no longer
				// holds, stands for none of this instance's either, so the change stores the front itself, like any
				// foreign object.
				if (owner !== slothlet) {
					MapMethods.set(found, list[index][0], list[index][0]);
					continue;
				}
				return null;
			}
			MapMethods.set(found, list[index][0], object);
		}
		return found;
	};
}

/**
 * `values` with each front {@link instanceValues} found standing for an object of the instance's as that object.
 * @param {ArrayLike<*>} values - The values.
 * @param {Map<object, object>|null} fronts - Front → the instance's object.
 * @returns {Array<*>} The values.
 * @private
 */
function onInstanceValues(values, fronts) {
	const passed = copyList(values);
	if (fronts === null) return passed;
	for (let index = 0; index < passed.length; index++) {
		const value = passed[index];
		if (value !== null && (typeof value === "object" || typeof value === "function") && MapMethods.has(fronts, value))
			passed[index] = MapMethods.get(fronts, value);
	}
	return passed;
}

/**
 * The kinds of built-in data the host's `api` hands out as a front in a run that has a tree of its own (see
 * {@link hostFront}).
 * @type {ReadonlySet<string>}
 * @private
 */
const HOST_FRONT_KINDS = new Set([
	"Map",
	"Set",
	"WeakMap",
	"WeakSet",
	"Date",
	"ArrayBuffer",
	"DataView",
	"RegExp",
	"Int8Array",
	"Uint8Array",
	"Uint8ClampedArray",
	"Int16Array",
	"Uint16Array",
	"Int32Array",
	"Uint32Array",
	"Float16Array",
	"Float32Array",
	"Float64Array",
	"BigInt64Array",
	"BigUint64Array"
]);

/**
 * The front made over each object of a run's the host reads through a front (see {@link hostFront},
 * {@link heldFront}), so the host reads the same front each time: by the run's copy of a built-in, or by the run's
 * view of an ordinary object.
 * @type {WeakMap<object, object>}
 * @private
 */
const HOST_FRONT_OF = new WeakMap();

/**
 * The language's member a front answers for, by the kind and the member's name (see {@link hostFrontMember}): the
 * family table's own entries, made once.
 * @type {Map<string, object|null>}
 * @private
 */
const FRONT_MEMBERS = new Map();

/**
 * What a front's member cache holds for a member no entry of the family table lists (see {@link makeHostFront}): the
 * read answers what the front stands for holds, as on plain values.
 * @type {symbol}
 * @private
 */
const NO_MEMBER = Symbol("slothlet.frontNoMember");

/**
 * Where each of the host's fronts stands: `{ held, current, locate, save }`. `held` is the instance the front's
 * instance is (see {@link heldInstance}) — held weakly, so a front the host keeps past its instance's end holds
 * nothing of the instance and does not keep it alive. `current()`, read in the run, answers whether the front's object
 * is still the one the run running now holds there; `locate()`, read as its instance's code, answers the instance's
 * object the front stands for (null for none); `save(object)` saves that object for the runs open before it changes.
 * @type {WeakMap<object, {held: {instance: function(): (object|undefined)}, current: function(): boolean, locate: function(): (object|null), save: function(object): void}>}
 * @private
 */
const HOST_FRONT_PLACES = new WeakMap();

/**
 * The instance a front's state holds, weakly: a front the host keeps past its instance's end must not keep the
 * instance alive, so its state holds the instance through a `WeakRef` and nothing else of it. `instance()` answers
 * the instance while it is alive, and `undefined` once it is gone — after its `shutdown()`, with nothing else holding
 * it — where the front acts as an empty object of its kind (see {@link frontNow}).
 * @param {object} slothlet - The instance.
 * @returns {{instance: function(): (object|undefined)}} The weak read.
 * @private
 */
function heldInstance(slothlet) {
	const reference = new WeakRef(slothlet);
	return { instance: () => WeakRefMethods.deref(reference) };
}

/**
 * What the host reads through `api` at a path, in a run: a built-in data object (a `Map`, `Set`, `WeakMap`, `WeakSet`,
 * `Date`, typed array, `ArrayBuffer`, `DataView` or `RegExp`) comes back as a front (see {@link makeHostFront}), so the
 * host's changes to it reach the instance as its other changes through `api` do (see {@link hostChange}), and it answers
 * as the object at its path answers for the code using it. A built-in a run's own tree holds there, as itself or as a
 * node's value, is a front over the run's copy, which stands for the object the instance holds at the same path. A
 * built-in the instance's tree holds, read while a run is open (#1142), is a front over the instance's object, which
 * follows the run's tree once the run has one, as a node of the instance's tree forwards to the tree of the code reading
 * it, and answers the instance's object otherwise — outside runs, and while the run has no tree of its own. The run's
 * view (`run.self()`) and module code through `self` get what the tree holds, unchanged.
 * @param {object} slothlet - The instance.
 * @param {boolean} runTree - Whether that node is of a run's tree.
 * @param {Array<string|symbol>|string} path - The node's path, or its api path.
 * @param {string|symbol} prop - The member read.
 * @param {*} value - What the read answered.
 * @returns {*} The front, or `value`.
 * @internal
 */
function hostFront(slothlet, runTree, path, prop, value) {
	if (typeof prop !== "string") return value;
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	if (WeakMapMethods.has(HOST_FRONTS, value)) return value;
	const copy = builtinBehind(value);
	if (copy === null || !SetMethods.has(HOST_FRONT_KINDS, registryKind(copy) ?? "")) return value;
	if (!runTree) {
		// The instance's built-in at the path, read by the host in a run (#1142): a front over it, which follows the
		// run's tree once the run has one. Outside runs — the host's code after a run's callback settled, its copy not
		// torn down yet, included — the object itself, as before. A front's walk reads the tree's raw objects: no front
		// is made while one runs (see {@link FRONT_PLACE_DEPTH}).
		if (FRONT_PLACE_DEPTH !== 0 || runningRecord(slothlet) === null || !isHostCode(slothlet, rootGate(slothlet))) return value;
		let front = WeakMapMethods.get(HOST_FRONT_OF, copy);
		if (front === undefined) {
			const parts = typeof path === "string" ? (path === "" ? [] : splitText(path, ".")) : copyList(path);
			listPush(parts, prop);
			const held = heldInstance(slothlet);
			front = makeHostFront(held, pathPlace(held, parts, copy, true), copy);
		}
		return front;
	}
	if (slothlet._treeCopies === 0) return value;
	if (!hostOnInstance(slothlet, rootGate(slothlet))) return value;
	let front = WeakMapMethods.get(HOST_FRONT_OF, copy);
	if (front === undefined) {
		const parts = typeof path === "string" ? (path === "" ? [] : splitText(path, ".")) : copyList(path);
		listPush(parts, prop);
		const held = heldInstance(slothlet);
		front = makeHostFront(held, pathPlace(held, parts, copy), copy);
	}
	return front;
}

/**
 * The front the host is handed for the run's copy of a built-in a borrowed key holds (#936): the front {@link hostFront}
 * makes for a copy of a tree the run owns, over the same copy, so the host's changes through it reach the instance's
 * object the copy stands for as well as the copy.
 * @param {object} slothlet - The instance.
 * @param {Array<string>} parts - The built-in's path.
 * @param {object} copy - The run's copy.
 * @returns {object} The front, or the copy when its kind has none.
 * @private
 */
function borrowedHostFront(slothlet, parts, copy) {
	if (WeakMapMethods.has(HOST_FRONTS, copy)) return copy;
	if (!SetMethods.has(HOST_FRONT_KINDS, registryKind(copy) ?? "")) return copy;
	let front = WeakMapMethods.get(HOST_FRONT_OF, copy);
	if (front === undefined) {
		const held = heldInstance(slothlet);
		front = makeHostFront(held, pathPlace(held, copyList(parts), copy), copy);
	}
	return front;
}

/**
 * Where a front over the run's copy of a built-in at a path stands (see {@link HOST_FRONT_PLACES}): the run's copy is
 * current while the run's tree holds it at the path, and stands for the object the instance holds there, when it is of
 * the copy's kind (and not the copy itself, which the host may have written there).
 *
 * Both answers walk the path through the api's Proxies, so each is cached against what it was computed from: the tree
 * the walk reads (the api root, which the api answers per context — the run running now reads its tree, the instance's
 * code the instance's), the instance's structure version (see {@link Slothlet#_bumpFrontEpoch}), and the objects the
 * path's segments resolved to. A tree replaced, swapped or rebuilt answers by another root, a member written, defined
 * or deleted on one bumps the version, and a change nothing of the two announces — a mutation a sibling call, a timer
 * or a function the module returned makes through the module's own variable — is caught by the segment check: on each
 * access, each path segment is re-read from the raw object the previous one resolved to (a data member off its
 * descriptor, a getter run the way the walk runs it), and the cached answer stands only while every segment is still
 * the object it was. The walks are the framework's own (see {@link asFrontPlace}): no read gate decides them for
 * whoever is running, so a cached answer is sound, and the use of the front is decided for the code making it instead
 * (see {@link enforceFrontUse}). The tree and the segments are held weakly, as the instance is (see
 * {@link heldInstance}): the place must hold nothing of the instance strongly, or a front the host keeps past its
 * instance's end would keep it alive. The last object located is held (it is the instance's own object, which does not
 * keep the instance), so a front answers it once the instance is gone (see {@link frontNow}).
 * @param {{instance: function(): (object|undefined)}} held - The instance the front's instance is, weakly (see
 *   {@link heldInstance}).
 * @param {Array<string|symbol>} parts - The copy's path.
 * @param {object} copy - The run's copy, or the instance's object an early front is over (#1142).
 * @param {boolean} [early=false] - Whether the front is over the instance's object, which follows the run's tree once
 *   the run has one (#1142): `current` then answers the run's tree's built-in at the path, and `locate` the instance's
 *   own, which the front's object is.
 * @returns {object} The place.
 * @private
 */
function pathPlace(held, parts, copy, early = false) {
	let currentTree = null;
	let currentVersion = -1;
	let currentAnswer = false;
	let currentSegments = null;
	let currentGetters = false;
	let locateTree = null;
	let locateVersion = -1;
	let locateAnswer = null;
	let locateSegments = null;
	let locateGetters = false;
	/**
	 * The raw object a tree's root is: the api root itself when it is one (the instance's tree is), else the node
	 * behind it, followed under the framework's layers. Null when the root is nothing the segments can be read from, in
	 * which case the cache is checked by the version alone.
	 * @param {object} tree - The api root the walk reads.
	 * @returns {object|null} The raw root, or null.
	 */
	const rawRoot = (tree) => {
		if (tree === null || (typeof tree !== "object" && typeof tree !== "function")) return null;
		if (!util.types.isProxy(tree)) return tree;
		const wrapper = nodeWrapperOf(tree);
		if (wrapper === null || wrapper === undefined) return null;
		const impl = wrapper.____slothletInternal.impl;
		if (impl === null || impl === undefined) return null;
		const raw = layerUnderlying(impl);
		return raw === null || (typeof raw !== "object" && typeof raw !== "function") ? null : raw;
	};
	/**
	 * The raw object a segment of `raw` resolves to, as the walk resolves it: a data member off its descriptor, a
	 * getter run the way the walk runs it, and what the node behind the value holds. `SEGMENT_GONE` when the tree has
	 * nothing there, `SEGMENT_UNTOLD` when it cannot be told (a member whose descriptor read or getter threw).
	 * @param {object} raw - The raw object the previous segment resolved to.
	 * @param {string|symbol} part - The segment.
	 * @returns {object|function|null|symbol} The raw segment, `SEGMENT_GONE`, or `SEGMENT_UNTOLD`.
	 */
	let segmentGetter = false;
	/**
	 * The value a member of `raw` holds, as the walk reads it: a data member off its descriptor, a getter run the way
	 * the walk runs it. `SEGMENT_GONE` when the raw has nothing there, `SEGMENT_UNTOLD` when it cannot be told. A
	 * member holding null or undefined is a real value: it is answered as one, and the next segment of it is gone.
	 * @param {object} raw - The raw object the previous segment resolved to.
	 * @param {string|symbol} part - The segment.
	 * @returns {*} The member's value, `SEGMENT_GONE`, or `SEGMENT_UNTOLD`.
	 */
	const rawMember = (raw, part) => {
		if (raw === null || raw === SEGMENT_GONE || (typeof raw !== "object" && typeof raw !== "function")) return SEGMENT_GONE;
		let described;
		try {
			described = Reflect.getOwnPropertyDescriptor(raw, part);
		} catch {
			// A member the raw's own answers refusingly: what it holds cannot be told, so the cached answer is never
			// held for the path past it (see {@link segmentsHold}).
			return SEGMENT_UNTOLD;
		}
		if (described === undefined) return SEGMENT_GONE;
		if ("value" in described) return described.value;
		segmentGetter = true;
		try {
			return Reflect.get(raw, part, raw);
		} catch {
			return SEGMENT_UNTOLD;
		}
	};
	/**
	 * The raw object a segment of `raw` resolves to, as the walk resolves it: the member's value (see
	 * {@link rawMember}), and what the node behind it holds — the module's own object the node fronts where it fronts
	 * one, the module's value the node is built from otherwise, which is what the walk reads the next segment from.
	 * `SEGMENT_GONE` when the tree has nothing there, `SEGMENT_UNTOLD` when it cannot be told.
	 * @param {object} raw - The raw object the previous segment resolved to.
	 * @param {string|symbol} part - The segment.
	 * @returns {object|function|null|symbol} The raw segment, `SEGMENT_GONE`, or `SEGMENT_UNTOLD`.
	 */
	const rawSegment = (raw, part) => {
		const value = rawMember(raw, part);
		if (value === SEGMENT_UNTOLD || value === null || (typeof value !== "object" && typeof value !== "function")) return value;
		if (util.types.isProxy(value)) {
			const wrapper = resolveWrapper(value);
			// A Proxy of the module's own nothing resolves: what it answers cannot be told cheaply, so the cached
			// answer is never held for the path past it (see {@link segmentsHold}).
			if (wrapper === null || wrapper === undefined) return SEGMENT_UNTOLD;
			// The node's members are answered from the module's own object it fronts where it fronts one, and from the
			// module's value the node is built from otherwise (see moduleObjectOf): that is the object the walk reads
			// the next segment from — the array's own members, not the wrapper's.
			const object = moduleObjectOf(wrapper);
			if (object !== null && object !== undefined) return object;
			const internal = wrapper.____slothletInternal;
			const impl = internal === undefined || internal === null ? null : internal.impl;
			const underlying = impl === null || impl === undefined ? null : layerUnderlying(impl);
			// A node the build composed from a value (an array export, a class instance, a built-in) holds its members
			// on the value itself: that is what the walk reads the next segment from — the array's own members, not
			// the wrapper's cached ones (see arrayKeyHolder). A node the build composed as a namespace (a file's
			// module node, a folder) answers its members through its wrapper, which is what the walk reads the next
			// segment from there.
			if (underlying !== null && (typeof underlying === "object" || typeof underlying === "function") && hasOwn(internal, "sourceValue"))
				return underlying;
			return wrapper;
		}
		return value;
	};
	/**
	 * The raw objects the path's segments resolve to now, from `tree`'s root down: the raw root, then each segment's
	 * raw, with `SEGMENT_GONE` where the tree has nothing, and whether a segment held a getter, which reading runs.
	 * `SEGMENT_UNTOLD` where a segment cannot be told, which the check answers by re-resolving the place in full (see
	 * {@link segmentsHold}). Null when the root itself is nothing the segments can be read from, in which case the
	 * cache is checked by the version alone.
	 * @param {object} tree - The api root the walk reads.
	 * @returns {{chain: Array<*>, getters: boolean}|null} The raw segments, or null.
	 */
	const rawSegments = (tree) => {
		const raw = rawRoot(tree);
		if (raw === null) return null;
		const chain = [raw];
		let at = raw;
		segmentGetter = false;
		for (let index = 0; index < parts.length; index++) {
			// The last segment is taken as the member holds it, with nothing of it unwrapped: the check compares that
			// member's value (see {@link segmentsHold}).
			const next = index === parts.length - 1 ? rawMember(at, parts[index]) : rawSegment(at, parts[index]);
			if (next === SEGMENT_UNTOLD) {
				// Nothing past a segment that cannot be told is read: the rest is marked gone, and the untold segment
				// itself is what the check answers by (see {@link segmentsHold}).
				for (let rest = index; rest < parts.length; rest++) listPush(chain, SEGMENT_GONE);
				return { chain, getters: segmentGetter };
			}
			listPush(chain, next);
			at = next === SEGMENT_GONE ? null : next;
		}
		return { chain, getters: segmentGetter };
	};
	/**
	 * Whether the segments a cached answer was computed from are still the ones the tree resolves to now: each is
	 * re-read from the raw object the previous one resolved to, and compared with what the cache holds. Nothing is
	 * built for it, so an access pays the walk alone.
	 * @param {Array<object|null>} segments - The cached segments: the raw root, then each segment's — each a `WeakRef`,
	 *   a primitive, or `SEGMENT_GONE`.
	 * @returns {boolean} True when they are, or when they were never told.
	 */
	const segmentsHold = (segments) => {
		if (segments === null) return true;
		// The raw root the chain was walked from, held weakly as the tree is (see {@link pathPlace}): the tree it
		// belongs to is the one the caller has already matched.
		let raw = typeof segments[0] === "object" && segments[0] !== null ? WeakRefMethods.deref(segments[0]) : segments[0];
		if (raw === undefined) return false;
		for (let index = 0; index < parts.length; index++) {
			// The last segment is compared as the member holds it, with nothing of it unwrapped: what the front stands
			// for is that member's value, and the walk located it through the same read.
			const next = index === parts.length - 1 ? rawMember(raw, parts[index]) : rawSegment(raw, parts[index]);
			// A segment that cannot be told (a Proxy of the module's own, or a member whose descriptor read or getter
			// threw) is never held: the answer is re-resolved in full, as the uncached walk answers it.
			if (next === SEGMENT_UNTOLD) return false;
			const cached = segments[index + 1];
			const was = cached === SEGMENT_GONE || cached === null || typeof cached !== "object" ? cached : WeakRefMethods.deref(cached);
			if (was !== next) return false;
			raw = next === SEGMENT_GONE ? null : next;
		}
		return true;
	};
	return {
		held,
		parts,
		// The copy of the run running now, as its tree holds it at its path: a copy kept from another run is that run's.
		// The cache answers by the tree the walk would read, the instance's structure version, and the objects the
		// path's segments resolved to. In a run the tree is the running record's own, or the copy it started on (see
		// `#readField`), read off the record `nodeAtPath` reaches through the api; outside one the api answers it (the
		// instance's, or a build's own while it builds). The record the caller resolved is used as it is, so an access
		// resolves it once (see {@link frontNow}).
		current(record) {
			const slothlet = held.instance();
			if (slothlet === undefined) return false;
			if (record === undefined) record = runningRecord(slothlet);
			const tree = record === null ? slothlet.api : (record.values?.api ?? record.from?.values?.api ?? slothlet.api);
			const version = slothlet._frontEpoch;
			if (
				currentTree !== null &&
				WeakRefMethods.deref(currentTree) === tree &&
				version === currentVersion &&
				// A segment that held a getter is re-read as the framework's own (see asFrontPlace), as the walk that
				// computed the answer read it: the getter runs then, for no caller. One that did not is re-read off its
				// descriptor alone, which runs nothing.
				(currentGetters ? asFrontPlace(slothlet, false, () => segmentsHold(currentSegments)) : segmentsHold(currentSegments))
			)
				return currentAnswer;
			const walked = asFrontPlace(slothlet, false, () => {
				const behind = builtinBehind(nodeAtPath(slothlet, parts));
				return {
					// An early front answers the run's tree's built-in at the path, its own object while the tree holds
					// that one, and nothing where the tree holds none of its kind (#1142).
					answer: early
						? behind === null || registryKind(behind) !== registryKind(copy)
							? null
							: behind === copy
								? true
								: behind
						: behind === copy,
					segments: rawSegments(tree)
				};
			});
			currentTree = new WeakRef(tree);
			currentVersion = version;
			currentAnswer = walked.answer;
			currentGetters = walked.segments?.getters ?? false;
			currentSegments = walked.segments === null || walked.segments === undefined ? null : mapList(walked.segments.chain, heldSegment);
			return walked.answer;
		},
		// The walk reads the instance's tree, whichever copy the calling code answers from (see asFrontPlace); the
		// instance's own api root is read as the instance has it.
		locate() {
			const slothlet = held.instance();
			if (slothlet === undefined) return null;
			const tree = slothlet[INSTANCE_FIELD]("api");
			const version = slothlet._frontEpoch;
			if (
				locateTree !== null &&
				WeakRefMethods.deref(locateTree) === tree &&
				version === locateVersion &&
				// A segment that held a getter is re-read as the framework's own (see asFrontPlace), as the walk that
				// computed the answer read it: the getter runs then, for no caller. One that did not is re-read off its
				// descriptor alone, which runs nothing.
				(locateGetters ? asFrontPlace(slothlet, true, () => segmentsHold(locateSegments)) : segmentsHold(locateSegments))
			)
				return locateAnswer;
			const walked = asFrontPlace(slothlet, true, () => {
				const object = builtinBehind(nodeAtPath(slothlet, parts));
				return {
					// An early front's own object is the instance's: it answers it, as it answers what the instance holds
					// there once that is another object of its kind (#1142).
					answer: object === null || registryKind(object) !== registryKind(copy) || (!early && object === copy) ? null : object,
					segments: rawSegments(tree)
				};
			});
			locateTree = new WeakRef(tree);
			locateVersion = version;
			locateAnswer = walked.answer;
			locateGetters = walked.segments?.getters ?? false;
			locateSegments = walked.segments === null || walked.segments === undefined ? null : mapList(walked.segments.chain, heldSegment);
			return walked.answer;
		},
		save(object) {
			// Saved for the runs reading it before it changes, as before any change to its node.
			const slothlet = held.instance();
			if (slothlet === undefined) return;
			asFrontPlace(slothlet, true, () => {
				const node = nodeAtPath(slothlet, parts);
				const holder = resolveWrapper(node) ?? (parts.length > 1 ? resolveWrapper(nodeAtPath(slothlet, copyList(parts, 0, -1))) : null);
				if (holder !== null) snapshotBarrier(holder);
			});
			checkpointBuiltin(domainOf(slothlet), object);
		}
	};
}

/**
 * The mark a path segment's raw check leaves where the tree has nothing there (see {@link pathPlace}): the cached
 * answer stands only while the segment is gone now as it was then.
 * @type {symbol}
 * @private
 */
const SEGMENT_GONE = Symbol("slothlet.frontSegmentGone");

/**
 * The mark a path segment's raw check leaves where the segment cannot be told: a member whose descriptor read or
 * getter threw, or a Proxy of the module's own nothing resolves (see {@link rawMember}, {@link rawSegment}). The
 * cached answer stands for no such segment: the place is re-resolved in full on every access until it can be, as the
 * uncached walk answers it.
 * @type {symbol}
 * @private
 */
const SEGMENT_UNTOLD = Symbol("slothlet.frontSegmentUntold");

/**
 * What a place keeps of a path segment's raw object (see {@link pathPlace}): the object weakly, as the tree is, and a
 * primitive or the gone-mark as they are.
 * @param {object|function|*} raw - The segment's raw object, or a primitive, or {@link SEGMENT_GONE}.
 * @returns {object|*} What the place keeps.
 * @private
 */
function heldSegment(raw) {
	return raw === SEGMENT_GONE || raw === null || typeof raw !== "object" ? raw : new WeakRef(raw);
}

/**
 * What a front hands the host for a value its object holds (a `Map`'s value or key, a `Set`'s member, through a method,
 * an iterator or a callback, or an ordinary object's member): the run's copy of a built-in as a front over it, standing
 * for the instance's object the copy was made from, and the run's view of an ordinary object as a front over that view,
 * standing for the object itself, so the host's changes through what it reads reach the instance as its changes through
 * `api` do. A front stays current while the front it was read through does. Anything else is handed out as it is.
 * @param {object} slothlet - The instance.
 * @param {object} place - The place of the front it was read through.
 * @param {*} value - The value.
 * @returns {*} What the host is handed.
 * @private
 */
function heldFront(slothlet, place, value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	if (WeakMapMethods.has(HOST_FRONT_PLACES, value)) return value;
	const known = WeakMapMethods.get(HOST_FRONT_OF, value);
	if (known !== undefined) return known;
	const origin = builtinOrigin(value);
	if (origin !== undefined) {
		if (!SetMethods.has(HOST_FRONT_KINDS, registryKind(value) ?? "")) return value;
		return makeHostFront(
			place.held,
			{
				held: place.held,
				parts: place.parts,
				current: place.current,
				locate: () => (origin !== value && registryKind(origin) === registryKind(value) ? origin : null),
				// Saved while the host makes the write (see frontOutsideWrite), when the instance is alive; read weakly,
				// as every state of the front's is (see {@link heldInstance}).
				save: (object) => {
					const at = place.held.instance();
					if (at !== undefined) checkpointBuiltin(domainOf(at), object);
				}
			},
			value
		);
	}
	if (typeof value !== "object" || !isRawRunView(value)) return value;
	const raw = rawBehind(value);
	return makeHostObjectFront(
		place.held,
		{
			held: place.held,
			parts: place.parts,
			current: place.current,
			locate: () => (raw !== value ? raw : null),
			save: (object) => {
				const at = place.held.instance();
				if (at !== undefined) checkpointBuiltin(domainOf(at), object);
			}
		},
		value
	);
}

/**
 * The entry of the language's member a front over `copy` answers for `prop` (see `brandMember` in brand-record): the
 * kind's own prototype's, or for a typed array `%TypedArray%.prototype`'s; null for a member the family table doesn't
 * list, or classes as a classifier.
 * @param {object} copy - The object.
 * @param {string|symbol} prop - The member.
 * @returns {object|null} The entry.
 * @private
 */
function hostFrontMember(copy, prop) {
	const kind = registryKind(copy);
	const name =
		typeof prop === "symbol" ? "[" + StringMethods.slice(String(prop), 7, -1) + "]" : typeof prop === "string" ? "." + prop : null;
	if (name === null) return null;
	const key = kind + name;
	// The answer depends on the kind and the member alone, and the entries are the family table's own: made once.
	let entry = MapMethods.get(FRONT_MEMBERS, key);
	if (entry === undefined) {
		entry = brandMember(kind + ".prototype" + name);
		if (entry === null && util.types.isTypedArray(copy)) entry = brandMember("%TypedArray%.prototype" + name);
		entry = entry === null || entry.access === "classifier" ? null : entry;
		MapMethods.set(FRONT_MEMBERS, key, entry);
	}
	return entry;
}

/**
 * Whether an access class is a write's (`"write"`, `"arg0-write"`).
 * @param {string} access - The class.
 * @returns {boolean} True for a write.
 * @private
 */
function isWriteAccess(access) {
	return access === "write" || access === "arg0-write";
}

/**
 * Whether the code running now is the host's own, reading through `api`: not module code, a run's view or `self`, a
 * build, or one of the framework's own changes (see {@link hostOnInstance}, which also asks for a run with a tree of its
 * own).
 * @param {object} slothlet - The instance.
 * @param {object} gate - The wrapper of the node read (or the root's gate), whose caller is resolved.
 * @returns {boolean} True for the host.
 * @private
 */
function isHostCode(slothlet, gate) {
	if (VIEW_TRAP_DEPTH !== 0 || HOST_CHANGE_DEPTH !== 0 || runShared.RUN_WRITE !== null) return false;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return false;
	return isHostRead(gate);
}

/**
 * An empty object of the kind `value` is (a `Map`, a `Date`, a typed array, an ordinary object or array), holding
 * nothing of it: what a front over a value only its run held reads as outside that run.
 * @param {object} value - The value.
 * @returns {object} The empty object.
 * @private
 */
function emptyLike(value) {
	if (util.types.isTypedArray(value)) return TypedArrayMethods.slice(value, 0, 0);
	switch (registryKind(value)) {
		case "Map":
			return new Map();
		case "Set":
			return new Set();
		case "WeakMap":
			return new WeakMap();
		case "WeakSet":
			return new WeakSet();
		case "Date":
			return new Date(NaN);
		case "RegExp":
			return new RegExp("(?:)");
		case "ArrayBuffer":
			return new ArrayBuffer(0);
		case "DataView":
			return new DataView(new ArrayBuffer(0));
		default:
			return Arrays.isArray(rawBehind(value)) ? [] : {};
	}
}

/**
 * What one of the host's fronts stands for now (see {@link HOST_FRONT_PLACES}), for the code using it:
 *
 * - in the run whose tree holds its object (`current`): that object, the run's copy, with the host's writes made on the
 *   instance's object too (see {@link hostBuiltinWrite});
 * - anywhere else, the instance's object at its place, as the code using it reads that object: the object itself
 *   outside runs, and for the host in a run without a tree of its own (`save`: it is saved for the runs open before a
 *   write, and the fronts a write stores are stored as the instance's objects they stand for); for the host in a run with a tree of its own, that run's copy of it, with each write made on the
 *   instance's object first (`instance`); for module code in a run, that run's copy, so its writes stay in the run;
 * - when the instance holds no such object (the front's object was only its run's), an empty object of its kind,
 *   the front's own;
 * - once the instance is gone (it shut down, and nothing else holds it), the last object of the instance's the front
 *   stood for, which the front holds (it keeps nothing of the instance but that object, which the instance held, and
 *   the instance held it — see {@link heldInstance}): it answers as it did while the instance ran, before and after a
 *   collection. An empty object of its kind is answered only when nothing was ever located.
 * @param {{instance: function(): (object|undefined)}} held - The instance the front's instance is, weakly (see
 *   {@link heldInstance}).
 * @param {object} place - The front's place.
 * @param {object} own - The front's own object (the run's copy, or the run's view).
 * @param {{empty: (object|null), stood: (object|null), current?: {target: object, current: boolean, instance: null, save: boolean}}} spare -
 *   Holds the front's empty object, made on first use, the last object of the instance's it stood for, and the state
 *   of it standing for its own object, made once.
 * @returns {{target: object, current: boolean, instance: (object|null), save: boolean}} What it stands for.
 * @private
 */
function frontNow(held, place, own, spare) {
	const slothlet = held.instance();
	if (slothlet === undefined) {
		// The instance is gone: what the front stands for is the last object of the instance's it stood for, held by
		// the front (see {@link heldInstance}). No run of it can be running now, so `current` is answered false
		// without asking the place.
		if (spare.stood !== null) return { target: spare.stood, current: false, instance: null, save: false };
		if (spare.empty === null) spare.empty = emptyLike(own);
		return { target: spare.empty, current: false, instance: null, save: false };
	}
	// The record of the run running now, resolved once for the access: the place's currency, the front's use and the
	// snapshot are read from it (see `pathPlace`, {@link enforceFrontUse}).
	const record = runningRecord(slothlet);
	// The use of the front is decided for the code making it, as the walk the place caches decided it when it ran as
	// the caller (see `pathPlace`): the caller's rules for the path the front stands at, on every access, cached or not.
	const current = place.current(record);
	enforceFrontUse(slothlet, place, false, !current, record);
	if (current) {
		// An early front's answer is the run's tree's built-in at its path, which a reload in the run replaces: it is
		// read again on every access, as the place's walk answers it (#1142).
		if (current !== true) return { target: current, current: true, instance: null, save: false };
		// While the front's object is what it stands for, what it stands for never changes: one state, made once, since
		// nothing that reads it changes it (see the traps and {@link frontOutsideWrite}).
		return spare.current ?? (spare.current = { target: own, current: true, instance: null, save: false });
	}
	const object = place.locate();
	if (object === null) {
		if (spare.empty === null) spare.empty = emptyLike(own);
		return { target: spare.empty, current: false, instance: null, save: false };
	}
	// The object is what the front stands for now: it is held for the front's answers once the instance is gone.
	spare.stood = object;
	const snap = record === null ? null : (record.snap ?? null);
	// The gate the caller is resolved by: the instance's root gate, whose verdict is the caller's as any gate's is —
	// the front holds nothing of the instance but the instance itself, weakly (see {@link heldInstance}).
	const host = isHostCode(slothlet, rootGate(slothlet));
	if (snap === null || snap.closed) return { target: object, current: false, instance: null, save: true };
	if (host && (record.values === null || record.values === undefined))
		return { target: object, current: false, instance: null, save: true };
	return { target: handOutRaw(snap, object), current: false, instance: host ? object : null, save: false };
}

/**
 * Make one of the host's writes through a front outside the run whose tree holds its object (see {@link frontNow}) on
 * the instance's object: the object is saved for the runs open first, and each front among the values the write stores
 * is passed as the instance's object it stands for. Answers the values the write is to make on `now.target` with: as
 * given, or as passed to the instance's object when that is the target.
 * @param {object} slothlet - The instance.
 * @param {object} place - The front's place.
 * @param {{target: object, instance: (object|null), save: boolean}} now - What the front stands for.
 * @param {function(object, Array<*>): *} change - The write.
 * @param {Array<*>} given - The values the write stores.
 * @returns {Array<*>} The values for the target.
 * @private
 */
function frontOutsideWrite(slothlet, place, now, change, given) {
	const object = now.instance ?? (now.save ? now.target : null);
	if (object === null) return given;
	const resolve = instanceValues(slothlet, given);
	HOST_CHANGE_DEPTH++;
	try {
		return asInstance(slothlet, () => {
			const fronts = resolve === NO_FRONTS || resolve === null ? null : resolve();
			const passed = onInstanceValues(given, fronts);
			place.save(object);
			if (now.instance !== null) change(object, passed);
			return now.instance !== null ? given : passed;
		});
	} finally {
		HOST_CHANGE_DEPTH--;
	}
}

/**
 * What a front stands for now, for `unwrapSelfView` (a front stored or passed on is the object it stands for to the
 * code doing it, see {@link frontNow}); undefined for anything that is no front.
 * @param {*} value - A value.
 * @returns {object|undefined} The object.
 * @private
 */
function frontTargetNow(value) {
	const now = WeakMapMethods.get(HOST_FRONT_NOW, value);
	// Finding where a front stands reads the tree, which may unwrap the front again: that read takes the front's own object.
	if (now === undefined || FRONT_TARGET_DEPTH !== 0) return undefined;
	FRONT_TARGET_DEPTH++;
	try {
		return now().target;
	} finally {
		FRONT_TARGET_DEPTH--;
	}
}

/**
 * How deep in {@link frontTargetNow} the code running is.
 * @type {number}
 * @private
 */
let FRONT_TARGET_DEPTH = 0;

/**
 * Each front's {@link frontNow}, bound to the front.
 * @type {WeakMap<object, function(): object>}
 * @private
 */
const HOST_FRONT_NOW = new WeakMap();

/**
 * Make the front the host's `api` hands out over a run's copy of a built-in (see {@link hostFront}, {@link heldFront}):
 * a Proxy enrolled with #981's front records, so a brand call on it (`Map.prototype.set.call(front, k, v)`) answers as
 * the member path does. It reads and writes what it stands for now (see {@link frontNow}): the run's copy in its own
 * run, and the instance's object at its place outside it. What that object holds is handed out as {@link heldFront}
 * makes it. In its own run, every write (a member the family table classes as a write, through the member path or as
 * a brand call, and a write, definition or deletion of an element, such as `bytes[0] = 5` or `pattern.lastIndex = 3`)
 * is made on the instance's object first, while the host makes it (see {@link hostBuiltinWrite}), with each front among
 * its arguments as the instance's object it stands for, then on the copy, and the host gets what the copy answers.
 *
 * A method read off the front and called on another receiver runs on that receiver, as the language's member does, and
 * a write through an object that inherits from the front is made on that object, as on plain values.
 * @param {{instance: function(): (object|undefined)}} held - The instance the front's instance is, weakly (see
 *   {@link heldInstance}).
 * @param {object} place - Where the front stands (see {@link HOST_FRONT_PLACES}).
 * @param {object} copy - The run's copy.
 * @returns {object} The front.
 * @private
 */
function makeHostFront(held, place, copy) {
	let front;
	const spare = { empty: null, stood: null };
	const now = () => frontNow(held, place, copy, spare);
	// The last object of the instance's the front stands for is held from the front's making, so a front the host keeps
	// answers it once the instance is gone, however soon it is read again (see {@link frontNow}).
	spare.stood = place.locate() ?? null;
	/**
	 * Make a write on what the front stands for: on the instance's object too where {@link frontNow} says so. Answers the
	 * values to make it with on the target.
	 * @param {{target: object, current: boolean}} state - What the front stands for.
	 * @param {function(object, Array<*>): *} change - The write.
	 * @param {Array<*>} given - The values it stores.
	 * @returns {Array<*>} The values for the target.
	 */
	const write = (state, change, given) => {
		const slothlet = held.instance();
		if (slothlet !== undefined) enforceFrontUse(slothlet, place, true, !state.current);
		if (!state.current) {
			return slothlet === undefined ? given : frontOutsideWrite(slothlet, place, state, change, given);
		}
		// What the front stands for is current only while its instance runs it (see {@link frontNow}): it is alive here.
		hostBuiltinWrite(slothlet, place, change, given);
		return given;
	};
	const base = objectRoute({
		raw: () => now().target,
		held: (value) => {
			const slothlet = held.instance();
			return slothlet === undefined ? value : heldFront(slothlet, place, value);
		}
	});
	const route = {
		kind: base.kind,
		answer: base.answer,
		getter: base.getter,
		construct: base.construct,
		method(prop, fn, access, callback) {
			const method = base.method(prop, fn, access, callback);
			if (method === undefined) return method;
			const writes = isWriteAccess(access);
			return function (...args) {
				// Another receiver: the language's member, as plain values read it, on that receiver.
				if (this !== front) {
					const state = now();
					return Reflect.apply(Reflect.get(state.target, prop, state.target), this, args);
				}
				// A read resolves what the front stands for once, as the member's run does (see {@link objectRoute} `raw`);
				// a write resolves it here, once, before it is made.
				const passed = writes ? write(now(), (object, values) => Reflect.apply(fn, object, values), args) : args;
				return Reflect.apply(method, this, passed);
			};
		},
		static(entry, args) {
			if (isWriteAccess(entry.access))
				write(
					now(),
					(object, passed) => {
						passed[0] = object;
						return Reflect.apply(entry.fn, undefined, passed);
					},
					args
				);
			return base.static(entry, args);
		}
	};
	// The member path hands out what a brand call runs: the same route, per member. What a member answers with is made
	// once per member, and a member no entry of the family table lists is remembered as one (see {@link NO_MEMBER}),
	// so a repeated read runs no table lookup again.
	const methods = new Map();
	const handler = {
		__proto__: null,
		get(target, prop) {
			const made = MapMethods.get(methods, prop);
			if (made !== undefined) {
				// What it stands for is read only where the answer needs it: a member call reads it again as the call runs.
				if (made === NO_MEMBER) {
					const at = now().target;
					// While the front's object is what it stands for, its own target answers as the stood-for object
					// does: the fixed read would give the same member, read off the same object.
					if (at !== copy) {
						const fixed = frontFixedRead(copy, prop, at);
						if (fixed !== FRONT_NOT_FIXED) return fixed;
					}
					return Reflect.get(at, prop, at);
				}
				return made;
			}
			const entry = hostFrontMember(copy, prop);
			if (entry === null || entry.arg0) {
				// No member of the front's own answers for it (a member whose receiver is argument 0 either): what the
				// front stands for holds answers, as on plain values.
				MapMethods.set(methods, prop, NO_MEMBER);
				const at = now().target;
				// While the front's object is what it stands for, its own target answers as the stood-for object does:
				// the fixed read would give the same member, read off the same object.
				if (at !== copy) {
					const fixed = frontFixedRead(copy, prop, at);
					if (fixed !== FRONT_NOT_FIXED) return fixed;
				}
				return Reflect.get(at, prop, at);
			}
			if (entry.getter) return route.getter(entry.prop, entry.fn, entry.access);
			const at = now().target;
			const run = route.method(entry.prop, entry.fn, entry.access, entry.callback);
			const method = run === undefined ? Reflect.get(at, prop, at) : run;
			MapMethods.set(methods, prop, method);
			return method;
		},
		set(target, prop, value, receiver) {
			const state = now();
			// An object inheriting from the front: the write is that object's, as on plain values.
			if (receiver !== front) return Reflect.set(state.target, prop, value, receiver);
			const passed = write(state, (object, values) => Reflect.set(object, prop, values[0], object), [value]);
			return Reflect.set(state.target, prop, unwrapSelfView(passed[0]), state.target);
		},
		defineProperty(target, prop, descriptor) {
			const state = now();
			const stored = "value" in descriptor ? [descriptor.value] : [];
			const described = (values) => ("value" in descriptor ? { __proto__: null, ...descriptor, value: values[0] } : descriptor);
			const passed = write(state, (object, values) => Reflect.defineProperty(object, prop, described(values)), stored);
			const done = Reflect.defineProperty(state.target, prop, described(passed));
			// A closed own target holds the stood-for object's members as they are: the definition is made on it too, so
			// its keys and descriptors answer what the stood-for object holds (a freeze's per-key definitions included).
			if (done && state.target !== copy && !Reflect.isExtensible(copy)) Reflect.defineProperty(copy, prop, described(passed));
			return done;
		},
		deleteProperty(target, prop) {
			const state = now();
			write(state, (object) => Reflect.deleteProperty(object, prop), []);
			const done = Reflect.deleteProperty(state.target, prop);
			// A closed own target holds the stood-for object's members as they are: the deletion is made on it too.
			if (done && state.target !== copy && !Reflect.isExtensible(copy)) Reflect.deleteProperty(copy, prop);
			return done;
		},
		...frontReads(now, copy, write)
	};
	front = enrollFront(copy, handler, route);
	enterHostFront(front, copy, place, now, spare);
	const slothlet = held.instance();
	if (slothlet !== undefined) registerFrontState(slothlet, front);
	return front;
}

/**
 * What a front's own target holds fixed for a member (see {@link frontReads}): a non-configurable, non-writable data
 * member is answered as the target holds it, whatever the front stands for now — a Proxy invariant the engine checks
 * the target's own descriptor for — and a non-configurable accessor is answered through the target's own getter.
 * `FRONT_NOT_FIXED` when nothing of the target's fixes the answer.
 * @param {object} own - The front's own object (the Proxy's target).
 * @param {string|symbol} prop - The member.
 * @param {object} receiver - The receiver the read would run with.
 * @returns {*} The fixed answer, or {@link FRONT_NOT_FIXED}.
 * @private
 */
function frontFixedRead(own, prop, receiver) {
	const described = Reflect.getOwnPropertyDescriptor(own, prop);
	if (described === undefined || described.configurable) return FRONT_NOT_FIXED;
	if ("value" in described) return described.writable ? FRONT_NOT_FIXED : described.value;
	return described.get !== undefined || described.set !== undefined ? Reflect.get(own, prop, receiver) : FRONT_NOT_FIXED;
}

/**
 * The mark {@link frontFixedRead} answers when nothing of the front's own target fixes the member's answer.
 * @type {symbol}
 * @private
 */
const FRONT_NOT_FIXED = Symbol("slothlet.frontNotFixed");

/**
 * The traps a front answers what it stands for now with (see {@link frontNow}): what it has, its own keys and
 * descriptors, whether it is extensible, and its prototype. A member the front's own object holds fixed is answered
 * from that object (a Proxy's invariants). The closings the host makes through the front (a `preventExtensions`, a
 * `freeze`, a `setPrototypeOf`) are made on what it stands for, as its other writes are; the front's own target is
 * closed with the stood-for object, which both a run's copy and a run's view take (see `viewOf` in
 * helpers/run-snapshot), so the front reports the closing as plain JS does. A closing is never answered refused after
 * reaching the stood-for object, and an `isExtensible` read closes nothing: the front's own target is closed only by a
 * closing made through the front, so it keeps answering what is at its path after a replacement there.
 * @param {function(): {target: object, current: boolean}} now - What the front stands for.
 * @param {object} own - The front's own object (the Proxy's target).
 * @param {function({target: object, current: boolean}, function(object, Array<*>): *, Array<*>): Array<*>} write -
 *   Makes a change on what the front stands for (see {@link makeHostFront}).
 * @returns {object} The traps.
 * @private
 */
function frontReads(now, own, write) {
	/**
	 * Bring a closed own target back in step with what the front stands for, before a read answers its own keys, its
	 * members or what it holds: what the stood-for object lost since, the closed target loses too (a member deleted
	 * where plain JS would lose it — a Proxy-invariant `TypeError` would follow from keeping it), what its writable
	 * members now hold, they hold, and what the stood-for object made of a member the target still holds configurable
	 * — a seal or a freeze of it, a member made non-configurable or non-writable, one turned accessor, one made
	 * writable again — the target takes as a whole, since a configurable member can take any redefinition, even on a
	 * non-extensible target (so the front answers the descriptor and `isFrozen`/`isSealed` plain JS reads). A closed
	 * target can never take a member back, and a non-configurable member it holds it can only tighten: a member the
	 * run removed that the stood-for object kept — or one a replacement at the path brought — is answered as the
	 * closed target's, which reports it no more, and a non-configurable member never loosens or changes kind (see
	 * docs/CONTEXT-PROPAGATION.md, Limits).
	 * @param {{target: object}} state - What the front stands for.
	 * @returns {void}
	 */
	const resyncClosed = (state) => {
		const at = state.target;
		if (at === own || Reflect.isExtensible(own)) return;
		const keys = Reflect.ownKeys(own);
		for (let index = 0; index < keys.length; index++) {
			const key = keys[index];
			const described = Reflect.getOwnPropertyDescriptor(at, key);
			if (described === undefined) {
				if (Reflect.getOwnPropertyDescriptor(own, key)?.configurable) Reflect.deleteProperty(own, key);
				continue;
			}
			const current = Reflect.getOwnPropertyDescriptor(own, key);
			if (current === undefined) continue;
			// A configurable member takes the stood-for descriptor as a whole: the kind, the attributes and the value,
			// whichever way the stood-for object redefined it. The descriptor is copied null-prototype, as every
			// descriptor slothlet makes is, so what module code put on `Object.prototype` cannot add to it.
			if (current.configurable) {
				Reflect.defineProperty(own, key, { __proto__: null, ...described });
				continue;
			}
			// A non-configurable member is tightened only: what it holds when the stood-for object's member is writable
			// no more, and the value while it is still writable.
			if ("value" in current && "value" in described) {
				if (current.writable && described.writable === false) {
					Reflect.defineProperty(own, key, { __proto__: null, writable: false, value: described.value });
				} else if (current.writable) Reflect.set(own, key, described.value, own);
			}
		}
	};
	return {
		__proto__: null,
		has(target, prop) {
			const state = now();
			resyncClosed(state);
			return Reflect.has(state.target, prop);
		},
		ownKeys() {
			const state = now();
			resyncClosed(state);
			// A non-extensible target is answered with its own keys, exactly (a Proxy invariant).
			if (!Reflect.isExtensible(own)) return Reflect.ownKeys(own);
			const at = state.target;
			if (at === own) return Reflect.ownKeys(own);
			const keys = Reflect.ownKeys(at);
			// A key the Proxy's target holds fixed is reported too.
			for (let index = 0, fixed = Reflect.ownKeys(own); index < fixed.length; index++) {
				const descriptor = Reflect.getOwnPropertyDescriptor(own, fixed[index]);
				if (descriptor !== undefined && !descriptor.configurable && !ArrayMethods.includes(keys, fixed[index]))
					listPush(keys, fixed[index]);
			}
			return keys;
		},
		getOwnPropertyDescriptor(target, prop) {
			const state = now();
			resyncClosed(state);
			const fixed = Reflect.getOwnPropertyDescriptor(own, prop);
			// A member the front's own object holds fixed is answered from it — except a non-configurable one it can
			// still take (an array's `length`, a `RegExp`'s `lastIndex`): those answer what the front stands for holds,
			// as the member itself reads, reported non-configurable, as the target holds them (a Proxy invariant).
			if (fixed !== undefined && !fixed.configurable && !fixed.writable) return fixed;
			const descriptor = Reflect.getOwnPropertyDescriptor(state.target, prop);
			if (descriptor === undefined) return undefined;
			// A closed own target holds the stood-for object's members as they are: its answers are the target's own
			// (a Proxy invariant), and the closed copy or shell holds what the stood-for object does. A member the
			// closed target does not hold — one the run removed that the stood-for object kept, or one a replacement
			// at the path brought — is answered gone, as the closed target holds it (see
			// docs/CONTEXT-PROPAGATION.md, Limits). While the target is open none of the copy's members is fixed on it,
			// so every descriptor is answered configurable, as a read of a plain object's is.
			if (!Reflect.isExtensible(own)) return fixed;
			return { __proto__: null, ...descriptor, configurable: fixed !== undefined && !fixed.configurable ? false : true };
		},
		isExtensible() {
			// What the front's own object reports (a Proxy invariant), which a run's copy and a run's view hold as the
			// stood-for object does: closed with it by a closing made through the front, and a view of an object the
			// instance closed reads closed (see `viewOf` in helpers/run-snapshot). An isExtensible read closes nothing,
			// so the front keeps answering what is at its path after a replacement there.
			return Reflect.isExtensible(own);
		},
		preventExtensions() {
			const state = now();
			// The stood-for object is closed, as the host's other writes through the front are made on it — before the
			// front's own target is closed, so a closing that could not be answered never reaches it.
			write(state, (object) => Reflect.preventExtensions(object), []);
			// The front's own target is closed with the stood-for object, whichever of the two it is (a run's copy, or
			// the run's view, whose own shell takes the closing as its content's).
			if (state.target !== own) Reflect.preventExtensions(state.target);
			return Reflect.preventExtensions(own);
		},
		setPrototypeOf(target, prototype) {
			const state = now();
			write(state, (object) => Reflect.setPrototypeOf(object, prototype), []);
			const done = Reflect.setPrototypeOf(state.target, prototype);
			// A non-extensible target keeps the prototype it reports (a Proxy invariant).
			if (done && !Reflect.isExtensible(own) && Reflect.getPrototypeOf(own) !== prototype) return Reflect.setPrototypeOf(own, prototype);
			return done;
		},
		getPrototypeOf() {
			return Reflect.getPrototypeOf(now().target);
		}
	};
}

/**
 * Make the front {@link heldFront} hands the host over the run's view of an ordinary object a front's object holds (a
 * plain object a `Map` holds): it reads and writes what it stands for now (see {@link frontNow}), what that holds
 * handed out as {@link heldFront} makes it. In its own run a write, definition or deletion is made on the object
 * itself first, while the host makes it (see {@link hostBuiltinWrite}), then through the view. A write through an
 * object inheriting from the front is that object's.
 * @param {{instance: function(): (object|undefined)}} held - The instance the front's instance is, weakly (see
 *   {@link heldInstance}).
 * @param {object} place - Where the front stands.
 * @param {object} view - The run's view.
 * @returns {object} The front.
 * @private
 */
function makeHostObjectFront(held, place, view) {
	let front;
	const spare = { empty: null, stood: null };
	const now = () => frontNow(held, place, view, spare);
	// The last object of the instance's the front stands for is held from the front's making, so a front the host keeps
	// answers it once the instance is gone, however soon it is read again (see {@link frontNow}).
	spare.stood = place.locate() ?? null;
	const write = (state, change, given) => {
		const slothlet = held.instance();
		if (slothlet !== undefined) enforceFrontUse(slothlet, place, true, !state.current);
		if (!state.current) {
			return slothlet === undefined ? given : frontOutsideWrite(slothlet, place, state, change, given);
		}
		// What the front stands for is current only while its instance runs it (see {@link frontNow}): it is alive here.
		hostBuiltinWrite(slothlet, place, change, given);
		return given;
	};
	front = new NativeProxy(view, {
		__proto__: null,
		get(target, prop, receiver) {
			const at = now().target;
			// While the front's object is what it stands for, its own target answers as the stood-for object does: the
			// fixed read would give the same member, read off the same object.
			if (at !== view) {
				const fixed = frontFixedRead(view, prop, receiver);
				if (fixed !== FRONT_NOT_FIXED) return fixed;
			}
			const value = Reflect.get(at, prop, receiver === front ? at : receiver);
			if (typeof prop !== "string") return value;
			const slothlet = held.instance();
			return slothlet === undefined ? value : heldFront(slothlet, place, value);
		},
		set(target, prop, value, receiver) {
			const state = now();
			if (receiver !== front) return Reflect.set(state.target, prop, value, receiver);
			const passed = write(state, (object, values) => Reflect.set(object, prop, values[0], object), [value]);
			return Reflect.set(state.target, prop, unwrapSelfView(passed[0]), state.target);
		},
		defineProperty(target, prop, descriptor) {
			const state = now();
			const stored = "value" in descriptor ? [descriptor.value] : [];
			const described = (values) => ("value" in descriptor ? { __proto__: null, ...descriptor, value: values[0] } : descriptor);
			const passed = write(state, (object, values) => Reflect.defineProperty(object, prop, described(values)), stored);
			const done = Reflect.defineProperty(state.target, prop, described(passed));
			// A closed own target holds the stood-for object's members as they are: the definition is made on it too, so
			// its keys and descriptors answer what the stood-for object holds (a freeze's per-key definitions included).
			if (done && state.target !== view && !Reflect.isExtensible(view)) Reflect.defineProperty(view, prop, described(passed));
			return done;
		},
		deleteProperty(target, prop) {
			const state = now();
			write(state, (object) => Reflect.deleteProperty(object, prop), []);
			const done = Reflect.deleteProperty(state.target, prop);
			// A closed own target holds the stood-for object's members as they are: the deletion is made on it too.
			if (done && state.target !== view && !Reflect.isExtensible(view)) Reflect.deleteProperty(view, prop);
			return done;
		},
		...frontReads(now, view, write)
	});
	enterHostFront(front, view, place, now, spare);
	const slothlet = held.instance();
	if (slothlet !== undefined) registerFrontState(slothlet, front);
	return front;
}

/**
 * Record a new front of the host's over `over` (a run's copy, or a run's view) at `place`.
 * @param {object} front - The front.
 * @param {object} over - What it stands over.
 * @param {object} place - Where it stands.
 * @param {function(): object} now - What it stands for now (see {@link frontNow}).
 * @param {{empty: (object|null), stood: (object|null), current?: object}} spare - The front's state.
 * @returns {void}
 * @private
 */
function enterHostFront(front, over, place, now, spare) {
	WeakMapMethods.set(HOST_FRONT_OF, over, front);
	WeakMapMethods.set(HOST_FRONTS, front, over);
	WeakMapMethods.set(HOST_FRONT_PLACES, front, place);
	WeakMapMethods.set(HOST_FRONT_NOW, front, now);
	WeakMapMethods.set(HOST_FRONT_SPARES, front, spare);
}

/**
 * Each front the host made, by instance, held weakly (a `WeakRef` each, pruned by {@link FRONT_STATE_CLEANUP}): a
 * front the host dropped is collected with its run's copy, which nothing of the entry holds — the front holds its own
 * state, place and instance, and none of it is held but by the front and the instance (see {@link enterHostFront},
 * {@link heldInstance}). A front is registered so its instance's `shutdown()` can make every still-alive front record
 * the object of the instance's at its path at that moment, which it then answers once the instance is gone, however
 * soon it is read again (see {@link frontNow}).
 * @type {WeakMap<object, Set<WeakRef<object>>>}
 * @private
 */
const FRONT_STATES = new WeakMap();

/**
 * Each front's state (see {@link makeHostFront}), held while the front is: the front holds it through the closure
 * {@link frontNow} runs by, and this is where {@link refreshFrontStood} reaches it from once the front is dereferenced
 * (see {@link FRONT_STATES}).
 * @type {WeakMap<object, {empty: (object|null), stood: (object|null), current?: object}>}
 * @private
 */
const HOST_FRONT_SPARES = new WeakMap();

/**
 * Prune the refs of the fronts a FinalizationRegistry has collected out of their instances' sets (see
 * {@link FRONT_STATES}): the held value is the set and the ref alone, which hold nothing of the front.
 * @type {FinalizationRegistry<{states: Set<WeakRef<object>>, reference: WeakRef<object>}>}
 * @private
 */
const FRONT_STATE_CLEANUP = new FinalizationRegistry((prune) => SetMethods.delete(prune.states, prune.reference));

/**
 * Register a front the host is making (see {@link enterHostFront}) with its instance's refs: the front, held weakly,
 * with the registry to prune the ref out when the front is collected.
 * @param {object} slothlet - The instance.
 * @param {object} front - The front.
 * @returns {void}
 * @private
 */
function registerFrontState(slothlet, front) {
	let states = WeakMapMethods.get(FRONT_STATES, slothlet);
	if (states === undefined) WeakMapMethods.set(FRONT_STATES, slothlet, (states = new Set()));
	const reference = new WeakRef(front);
	SetMethods.add(states, reference);
	FinalizationRegistryMethods.register(FRONT_STATE_CLEANUP, front, { states, reference });
}

/**
 * Make every front of the instance that is still alive record the object of the instance's at its path now (see
 * {@link frontNow}): what it answers once the instance is gone, however soon it is read again, so a front kept past a
 * `shutdown()` answers what its path held then, whatever was replaced there without the front reading it since. What a
 * front stands for nothing at its path could change while the instance is gone, and the instance is kept by none of
 * the fronts' refs (see {@link registerFrontState}).
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 */
function refreshFrontStood(slothlet) {
	const states = WeakMapMethods.get(FRONT_STATES, slothlet);
	if (states === undefined) return;
	for (let index = 0, list = setToArray(states); index < list.length; index++) {
		const reference = list[index];
		const front = WeakRefMethods.deref(reference);
		if (front === undefined) {
			SetMethods.delete(states, reference);
			continue;
		}
		const place = WeakMapMethods.get(HOST_FRONT_PLACES, front);
		const spare = WeakMapMethods.get(HOST_FRONT_SPARES, front);
		if (place === undefined || spare === undefined) continue;
		const object = place.locate();
		if (object !== null) spare.stood = object;
	}
}

/**
 * Make one of the host's writes through a front (see {@link makeHostFront}) on the instance's object the front stands
 * for too: only while the host makes it through `api` in the run whose tree holds the front's object (a front kept from
 * another run, or used after its run, writes the run's object alone), and only when the front stands for an object of
 * the instance's. The fronts among the values the write stores are passed as the instance's objects they stand for;
 * when one stands for none, the write is made in the run alone. The instance's object is saved for the runs reading it
 * before it changes. A write the instance refuses (throws) is not made in the run.
 * @param {object} slothlet - The instance.
 * @param {object} place - Where the front stands.
 * @param {function(object, Array<*>): *} change - The write, made on the object it is given with the values it stores.
 * @param {Array<*>} given - The values the write stores, as the host passed them.
 * @returns {void}
 * @private
 */
function hostBuiltinWrite(slothlet, place, change, given) {
	if (slothlet._treeCopies === 0 || !hostOnInstance(slothlet, rootGate(slothlet))) return;
	HOST_CHANGE_DEPTH++;
	try {
		if (!place.current()) return;
		const resolve = instanceValues(slothlet, given);
		if (resolve === null) return;
		asInstance(slothlet, () => {
			const object = place.locate();
			if (object === null) return;
			const fronts = resolve === NO_FRONTS ? null : resolve();
			if (resolve !== NO_FRONTS && fronts === null) return;
			place.save(object);
			change(object, onInstanceValues(given, fronts));
		});
	} finally {
		HOST_CHANGE_DEPTH--;
	}
}

/**
 * Run one of the framework's own operations on the api tree (`api.slothlet.api.add()`, `remove()`, a `reload(path)`),
 * counted on the run's record while it runs: what it reads and changes through the api root is the run's tree, never
 * the host's access to the instance (see hostOnInstance).
 * @template T
 * @param {object} slothlet - The instance.
 * @param {function(): T} operation - The operation.
 * @returns {T} What it returns.
 * @internal
 */
function asFrameworkOp(slothlet, operation) {
	const record = runningRecord(slothlet);
	if (record === null) return operation();
	record.frameworkOps = (record.frameworkOps ?? 0) + 1;
	const done = () => {
		record.frameworkOps--;
	};
	let result;
	try {
		result = operation();
	} catch (error) {
		done();
		throw error;
	}
	// Every operation counted here is async: it settles once.
	/* v8 ignore next 4 */
	if (result === null || typeof result !== "object" || typeof result.then !== "function") {
		done();
		return result;
	}
	return PromiseMethods.then(
		result,
		(value) => {
			done();
			return value;
		},
		(error) => {
			done();
			throw error;
		}
	);
}

/**
 * Run the host's `access` as the instance's own code does: in the flow running now, without its run's copy, so the api
 * root and the nodes read and change the instance's tree, and work it starts (a lazy node loading) does too.
 * @template T
 * @param {object} slothlet - The instance.
 * @param {function(): T} access - The access.
 * @returns {T} What it returns.
 * @internal
 */
function asInstance(slothlet, access) {
	const contextManager = slothlet.contextManager;
	const captured = contextManager.snapshotFlow(slothlet.instanceID);
	// A run always runs in a store of the instance's: the guard is for a manager that has none.
	/* v8 ignore next */
	if (captured === null) return access();
	// Called only for the host (see hostOnInstance), whose access the flow is trusted for as the host's own.
	return contextManager.runInSnapshotFlowSync(slothlet.instanceID, { ...captured, copy: null, trusted: true }, access);
}

/**
 * How deep in one of the host's fronts' walks the code running is (see {@link asFrontPlace}): the walk reads the tree's
 * raw objects, so a built-in a segment holds is read as itself, never as the front for it, and a front is not made while
 * one walks (its own walk would make it again, before it is registered).
 * @type {number}
 * @private
 */
let FRONT_PLACE_DEPTH = 0;

/**
 * Read what one of the host's fronts stands at, as the framework's own (see {@link HOST_FRONT_PLACES}): the place's
 * walk reads the tree through the api root, whose read gate would decide it for whoever is running — the verdict the
 * access itself is decided by instead (see {@link enforceFrontUse}) — so the walk runs with no module caller and the
 * flow trusted, and its answer is the caller's never, primed cache or not.
 * @template T
 * @param {object} slothlet - The instance.
 * @param {boolean} onInstance - Whether the walk reads the instance's tree (else the tree the flow running now reads).
 * @param {function(): T} read - The walk.
 * @returns {T} What it read.
 * @private
 */
function asFrontPlace(slothlet, onInstance, read) {
	const contextManager = slothlet.contextManager;
	const captured = contextManager.snapshotFlow(slothlet.instanceID);
	// A front's walk runs while the instance holds its context store: the guard is for a manager that has none, as
	// after the instance's shutdown cleaned it up.
	/* v8 ignore next */
	if (captured === null) {
		FRONT_PLACE_DEPTH++;
		try {
			return read();
		} finally {
			FRONT_PLACE_DEPTH--;
		}
	}
	FRONT_PLACE_DEPTH++;
	try {
		return contextManager.runInSnapshotFlowSync(
			slothlet.instanceID,
			{
				...captured,
				copy: onInstance ? null : captured.copy,
				currentWrapper: null,
				callerWrapper: null,
				ceiling: null,
				callerCeiling: null,
				trusted: true
			},
			read
		);
	} finally {
		FRONT_PLACE_DEPTH--;
	}
}

/**
 * The use of one of the host's fronts by the code making it, as the walk the front's place caches decided it when it
 * ran as the caller: the caller's rules for the path the front stands at. The place's own walk reads the tree as the
 * framework's own (see {@link asFrontPlace}), so the verdict is made here, for every access, cached or not — whether
 * the host read the front first never decides it. The member the front stands at is reached through its holder node,
 * as a read of that member is, and the same gate decides it.
 *
 * The permission manager is read off the run's record (see {@link runningRecord}), which the access is already being
 * answered from, rather than off the instance's run-routed `handlers` field: one store lookup instead of a field read
 * on every access. An allowed read is then kept beside the place (see {@link FRONT_VERDICTS}), for the manager, its
 * rule epoch, the tree the holder was read from and the caller — a deny is never kept, and a write is decided every
 * time.
 * @param {object} slothlet - The instance.
 * @param {object} place - The front's place, whose `parts` are the path the front stands at.
 * @param {boolean} write - Whether the access writes (a member the family table classes as one, a set, a definition
 *   or a deletion).
 * @param {boolean} [onInstance] - Whether the access reads the instance's tree, when the caller has already asked the
 *   place (see {@link frontNow}); the place is asked otherwise.
 * @param {object|null} [record] - The run's record, when the caller resolved it (see {@link frontNow}); resolved here
 *   otherwise.
 * @returns {void}
 * @throws {SlothletError} `PERMISSION_DENIED` when the caller may not use the path.
 * @private
 */
function enforceFrontUse(slothlet, place, write, onInstance = !place.current(), record) {
	const parts = place.parts;
	if (parts === undefined || parts.length === 0) return;
	if (record === undefined) record = runningRecord(slothlet);
	const permissionManager =
		record?.ns?.permissionManager ??
		record?.values?.handlers?.permissionManager ??
		record?.from?.values?.handlers?.permissionManager ??
		slothlet.handlers?.permissionManager;
	if (!permissionManager || !permissionManager.isEnabled() || !permissionManager.isReadGatingEnabled()) return;
	// The caller the verdict is kept for: the wrapper the context manager resolves, or the host's own when no module
	// is running. A caller the runtime cannot attribute to one access (unresolved, or named by its frames under the
	// live runtime), one running under a ceiling (code a caller supplied, #597 — the ceiling's call has to allow the
	// read too, and the memo keeps a wrapper's verdict alone), and any access the manager's verdicts depend on the
	// call's context of (a condition or a principal, or a verbose audit — see `isVerdictMemoizable`) is decided every
	// time.
	let verdictKey = null;
	if (!write && permissionManager.isVerdictMemoizable()) {
		const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
		if (identity !== null && identity !== undefined && !identity.unresolved) {
			// A caller under a ceiling (code a caller supplied, #597) is decided every time: the verdict the memo keeps
			// for the caller's wrapper alone was made without the ceiling's call, which has to allow the read as well.
			if (identityCeilings(identity).length > 0) verdictKey = null;
			else if (identity.currentWrapper) verdictKey = identity.currentWrapper;
			else if (slothlet.contextManager.carriesFlowCaller !== false) verdictKey = HOST_FRONT_CALLER;
		}
	}
	// The holder is read from the tree the access reads: the run's own while the front is current in its run, the
	// instance's otherwise — a path only the run's tree holds (a module the run mounted) is decided there, as the
	// uncached walk decides it, never allowed for want of a holder.
	if (verdictKey !== null) {
		const memo = WeakMapMethods.get(FRONT_VERDICTS, place);
		if (
			memo !== undefined &&
			memo.pm === permissionManager &&
			memo.epoch === permissionManager.ruleEpoch &&
			memo.onInstance === onInstance &&
			WeakSetMethods.has(memo.allowed, verdictKey)
		)
			return;
	}
	// The member's holder node: the root's gate when the front stands at the root itself (the root proxy hides its
	// own internals, and the gate is the wrapper the root's reads are decided by), else the node at the path above.
	const holderParts = copyList(parts, 0, -1);
	const holder =
		holderParts.length === 0
			? rootGate(slothlet)
			: asFrontPlace(slothlet, onInstance, () => {
					// A key the running run borrows (#936): the walk starts at the view the run reads the key
					// through (see `treeBorrow.start`), as a path read does. The run's tree holds the lender's
					// plain value at a borrowed key, which no walk of the run's tree's raw objects holds a
					// wrapper for; the view reads through the lender's own node, and that node decides.
					let node = null;
					let from = 0;
					if (slothlet._borrowers !== 0) {
						const borrowed = treeBorrow.start(slothlet, holderParts[0]);
						if (borrowed !== undefined) {
							node = borrowed;
							from = 1;
						}
					}
					if (node === null) node = nodeAtPath(slothlet, holderParts);
					for (let index = from; index < holderParts.length && node !== null && node !== undefined; index++) {
						node = node[holderParts[index]];
					}
					if (node === undefined || node === null) return null;
					// The gate reads the wrapper's own internals, which its proxy hides: the wrapper behind it decides.
					// A view of a borrowed subtree reads through the node that answers it (see `runViewNode`), which is
					// the node's proxy — resolved to the wrapper behind it, as the gate reads the wrapper directly.
					const real = runViewNode(node) ?? node;
					return resolveWrapper(real) ?? real;
				});
	if (holder === null || holder === undefined) {
		// No tree holds a node at the holder path: decided with the root's gate on the full path, as the uncached
		// walk's first gated read of the path is, rather than allowed.
		const gate = rootGate(slothlet);
		let path = "";
		for (let index = 0; index < parts.length; index++) path = index === 0 ? String(parts[index]) : `${path}.${String(parts[index])}`;
		const decision = gateDecision(gate, path, undefined);
		if (!decision.allowed) throw new gate.____SlothletError("PERMISSION_DENIED", { caller: decision.caller, target: segmentsOf(path) });
		return;
	}
	const prop = parts[parts.length - 1];
	if (write) {
		assertOwnedWrite(holder, prop);
		return;
	}
	// The member's value as the node holds it, read by descriptors only (a read through the node would hand out a
	// front of its own, and run its code): the gate's data check reads it, and the access itself is decided here, for
	// the code making it.
	const described = Reflect.getOwnPropertyDescriptor(holder, prop);
	enforceRead(holder, prop, described !== undefined && "value" in described ? described.value : undefined);
	// The read was allowed: kept for the place, the manager, its epoch, the tree and the caller, until any of them
	// changes. A deny threw above, and is never kept.
	if (verdictKey !== null) {
		let memo = WeakMapMethods.get(FRONT_VERDICTS, place);
		if (
			memo === undefined ||
			memo.pm !== permissionManager ||
			memo.epoch !== permissionManager.ruleEpoch ||
			memo.onInstance !== onInstance
		) {
			memo = { pm: permissionManager, epoch: permissionManager.ruleEpoch, onInstance, allowed: new WeakSet() };
			WeakMapMethods.set(FRONT_VERDICTS, place, memo);
		}
		WeakSetMethods.add(memo.allowed, verdictKey);
	}
}

/**
 * The sentinel the verdicts of the host's own accesses are kept under (see {@link enforceFrontUse}): no wrapper stands
 * for the host, and a module's wrapper would read as the module's.
 * @type {object}
 * @private
 */
const HOST_FRONT_CALLER = Objects.create(null);

/**
 * The allowed-read verdicts of the host's fronts, by place (see {@link enforceFrontUse}): the manager, its rule epoch
 * and the tree the holder was read from the verdict was made in, and the callers it allowed. A place holds none of the
 * instance strongly (see {@link pathPlace}), and the verdicts hold only wrappers and the sentinel, so an instance is
 * kept by none of them.
 * @type {WeakMap<object, {pm: object, epoch: number, onInstance: boolean, allowed: WeakSet<object>}>}
 * @private
 */
const FRONT_VERDICTS = new WeakMap();

/**
 * Save `value` and what it reaches for the runs open, once per window (see `checkpointDeep` in `helpers/run-snapshot`):
 * the value itself even when a node fronts it, and below it only what no node fronts and no Proxy answers for (a node
 * is saved by its own barrier, and reading a Proxy would run its code).
 * @param {object|null} domain - The instance's domain.
 * @param {object} value - The value.
 * @returns {void}
 * @private
 */
function checkpointBuiltin(domain, value) {
	checkpointDeep(domain, value, new Set(), (held) => held !== value && (util.types.isProxy(held) || resolveWrapper(held) !== null));
}

/**
 * The promises {@link checkpointSettled} handed out, by the promise a call returned.
 * @type {WeakMap<Promise<*>, Promise<*>>}
 * @private
 */
const SETTLED_CHECKPOINTS = new WeakMap();

/**
 * Save the built-ins a node holds for the runs open (see {@link checkpointBuiltin}): the one it fronts, the
 * ones it keeps as values of its own (a `Map` a file exports is kept on the file's node as it is), and the ones its
 * value holds. Read by descriptors only.
 * @param {object|null} domain - The instance's domain.
 * @param {UnifiedWrapper} node - The node's wrapper.
 * @returns {void}
 * @private
 */
function checkpointNodeBuiltins(domain, node) {
	const keys = Reflect.ownKeys(node);
	for (let index = 0; index < keys.length; index++) {
		if (isFrameworkReservedKey(keys[index])) continue;
		const described = Reflect.getOwnPropertyDescriptor(node, keys[index]);
		if (described !== undefined && "value" in described && builtinKind(described.value) !== null)
			checkpointBuiltin(domain, described.value);
	}
	// A composed node (a file's default export with named exports beside it) holds its value under the framework's layer
	// (see helpers/composition): the value itself is what is saved. A module's own Proxy is left alone.
	const impl = layerUnderlying(node.____slothletInternal.impl);
	if (impl === null || typeof impl !== "object" || util.types.isProxy(impl)) return;
	// A node over a built-in (a `Map` a file exports) holds its entries in the built-in itself.
	if (builtinKind(impl) !== null) checkpointBuiltin(domain, impl);
	const names = Objects.keys(impl);
	for (let index = 0; index < names.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(impl, names[index]);
		if (described !== undefined && "value" in described && builtinKind(described.value) !== null)
			checkpointBuiltin(domain, described.value);
	}
}

/**
 * Save a node as it is before the instance changes it, for the runs that started since it last changed (see
 * `beforeChange` in `helpers/run-snapshot`): called by every trap that changes a node. A change a run's `self` is making
 * (kept in the run), a build, the framework's own bookkeeping, a node of a run's own tree, and a lazy node not loaded
 * yet are left alone.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {void}
 * @private
 */
function snapshotBarrier(wrapper) {
	const slothlet = wrapper.____slothlet;
	const domain = domainOf(slothlet);
	if (!runsOpen(domain)) return;
	if (runShared.RUN_WRITE !== null && runShared.RUN_WRITE.node === wrapper) return;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, wrapper)) return;
	const internal = wrapper.____slothletInternal;
	if (internal.mode === "lazy" && !internal.state.materialized) return;
	// A node of a run's own tree is saved for the runs opened in that run, which read it as of their start on it.
	if (inRunTree(wrapper)) {
		beforeChange(slothlet._runTreeSnapshot?.(internal.epoch) ?? null, wrapper, captureNode);
		return;
	}
	// Once per window: later changes in the same window find the node saved already.
	if (!beforeChange(domain, wrapper, captureFile)) return;
	// A node over a built-in (a `Map`) holds its entries in the built-in, which a method running on it changes as itself;
	// a composed node holds it under the framework's layer.
	const impl = layerUnderlying(internal.impl);
	if (impl !== null && typeof impl === "object" && !util.types.isProxy(impl)) {
		if (builtinKind(impl) !== null) checkpointBuiltin(domain, impl);
		// The object the node stands for is what a run reads when no node followed it (see {@link nodeVersion}).
		else beforeChange(domain, impl, shallowCopy);
	}
	// The module's own object behind a node holds what the node shows; a change made through the node is made to it too.
	const raw = moduleObjectOf(wrapper);
	if (raw !== null) beforeChange(domain, raw, shallowCopy);
}

/**
 * Record the prototype a node has, as soon as what the node is, is known: its function's own for a function node, and
 * `Object.prototype` for any other value, as an object slothlet composed has in plain JavaScript. It is kept on the
 * node's own record and replaced with the node's value, so a reload or an add that gives the node a new value gives it
 * that value's prototype. `Object.setPrototypeOf` on the node changes it (see {@link ownsPrototype}).
 * @param {object} wrapper - The node's wrapper.
 * @returns {void}
 * @private
 */
function fillPrototype(wrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	internal.prototypeOf = impl;
	internal.prototypeGiven = false;
	if (typeof impl !== "function") internal.prototype = impl !== null && typeof impl === "object" ? Objects.prototype : null;
	// A module's own Proxy answers for itself, through its traps, whenever it is asked.
	else internal.prototype = util.types.isProxy(impl) && !isCompositionLayer(impl) ? null : Reflect.getPrototypeOf(impl);
}

/**
 * Whether a node belongs to a tree a run built of its own (see `Slothlet#ownTree`), which is built from the very module
 * values the instance's tree uses: a change the node would make to one of those values is the node's own instead.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {boolean} True for a node of a run's tree.
 * @private
 */
function inRunTree(wrapper) {
	// A node a reload re-pointed is no node of a run's own tree, however its epoch reads (#1302).
	if (wrapper.____slothletInternal.repointed === true) return false;
	return (wrapper.____slothletInternal.epoch ?? 0) < 0;
}

/**
 * The arrays a node of a run's tree holds as its own copy of the module's (see {@link ownRunTreeArray}).
 * @type {WeakSet<Array<*>>}
 * @private
 */
const RUN_TREE_ARRAYS = new WeakSet();

/**
 * Before a node of a run's tree changes the array it fronts, give it a copy of its own: the array is the module's,
 * which the instance's tree fronts too, so what the run changes lands in the copy and is gone with the run.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {void}
 * @private
 */
function ownRunTreeArray(wrapper) {
	const internal = wrapper.____slothletInternal;
	const array = internal.impl;
	if (!Arrays.isArray(array) || isCompositionLayer(array) || util.types.isProxy(array) || WeakSetMethods.has(RUN_TREE_ARRAYS, array))
		return;
	// A closed array takes no change, and the node refuses it as the array would.
	if (!Reflect.isExtensible(array)) return;
	const copy = [];
	for (let index = 0, keys = Reflect.ownKeys(array); index < keys.length; index++) {
		if (keys[index] !== "length") Reflect.defineProperty(copy, keys[index], Reflect.getOwnPropertyDescriptor(array, keys[index]));
	}
	copy.length = array.length;
	if (Reflect.getPrototypeOf(copy) !== Reflect.getPrototypeOf(array)) Reflect.setPrototypeOf(copy, Reflect.getPrototypeOf(array));
	WeakSetMethods.add(RUN_TREE_ARRAYS, copy);
	// The copy stands for the same array: a node that held it as a value the api was handed still holds it (#1464).
	holdImpl(internal, copy, holdsHanded(internal) ? internal.handed : null);
}

/**
 * Record that a node of a run's tree holds a member on its wrapper (see {@link runTreeHolds}).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @returns {void}
 * @private
 */
function markRunTreeHeld(wrapper, prop) {
	SetMethods.add((wrapper.____slothletInternal.runHeldKeys ??= new Set()), prop);
	const hidden = wrapper.____slothletInternal.runHiddenKeys;
	if (hidden !== undefined) SetMethods.delete(hidden, prop);
}

/**
 * Whether a node of a run's tree removed, in the run, a member the live value it fronts holds: the value keeps it, and
 * the node answers as the value would without it.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @returns {boolean} True when the member is gone from the node.
 * @private
 */
function runTreeHides(wrapper, prop) {
	const hidden = wrapper.____slothletInternal.runHiddenKeys;
	return hidden !== undefined && SetMethods.has(hidden, prop) && !hasOwn(wrapper, prop);
}

/**
 * Run a module's code as the module that made it (#597): the wrapper is who runs, with no ceiling from whoever runs
 * it, as a call to the module's function through `self` runs. The run is checked for code it did not make: code of
 * another module running inside it is that module's, under this one as its ceiling, and code that cannot be placed
 * is its caller's, under this one (see resolveSupplier).
 * @param {object} owner - The wrapper the code runs as.
 * @param {Function} fn - The code.
 * @param {*} [thisArg] - Its receiver.
 * @param {Array<*>} [args=[]] - Its arguments.
 * @param {boolean} [attribute=true] - Hand what it returns back as the module's too (see {@link attributeResult}).
 * @param {boolean} [asNode=false] - Run its code as a call of its node, under no ceiling of its caller (#726).
 * @param {object|null} [origin=null] - For a stand-in, the call it was handed to alone (see {@link originOf}).
 * @returns {*} What it returned.
 * @private
 */
function runAsMaker(owner, fn, thisArg = undefined, args = [], attribute = true, asNode = false, origin = null) {
	// The generator objects the module handed out are matched to their stand-ins around its code (#965).
	reconcileMade(owner);
	try {
		return runAsMakerRaw(owner, fn, thisArg, args, attribute, asNode, origin);
	} catch (error) {
		// What the module's code threw is the module's: it is read as the module, wherever it is reported (#599).
		rememberMadeFailure(owner, error);
		throw error;
	} finally {
		reconcileMade(owner);
	}
}

/**
 * Keep a record of a failure of a module's code that reads it as that module (see failureRecord), unless one is kept
 * already: the innermost code it was thrown from stands.
 * @param {object} owner - The wrapper the code ran as.
 * @param {*} error - What it threw or rejected with.
 * @returns {object} The failure's record.
 * @private
 */
function rememberMadeFailure(owner, error) {
	return (
		rememberedFailure(error) ??
		rememberFailure(
			error,
			// Each reader's answer comes back boxed: handed back bare, an error would be examined (and wrapped) as a value
			// the module's code returned.
			failureRecord(error, (read, value) => runAsMakerRaw(owner, (target) => ({ value: read(target) }), undefined, [value], false).value)
		)
	);
}

/**
 * {@link runAsMaker} without recording what the code throws: the readers a failure's record runs go through
 * here, so a reader that throws is not itself recorded.
 * @param {object} owner - The wrapper the code runs as.
 * @param {Function} fn - The code.
 * @param {*} [thisArg] - Its receiver.
 * @param {Array<*>} [args=[]] - Its arguments.
 * @param {boolean} [attribute=true] - Hand what it returns back as the module's too.
 * @param {boolean} [asNode=false] - Run its code as a call of its node, under no ceiling of its caller (#726).
 * @param {object|null} [origin=null] - For a stand-in, the call it was handed to alone (see {@link originOf}).
 * @returns {*} What it returned.
 * @private
 */
function runAsMakerRaw(owner, fn, thisArg = undefined, args = [], attribute = true, asNode = false, origin = null) {
	const contextManager = owner.____slothlet?.contextManager;
	if (!contextManager?.runInContext || !owner.____slothlet.instanceID) return Reflect.apply(fn, thisArg, args);
	// An instance that is gone (shut down) has no context to run its code in: the code runs outside every instance, as
	// plain code no instance's api is reachable from — never as whoever happens to be reading.
	const instanceID = makerInstanceID(owner.____slothlet);
	if (instanceID === null) return contextManager.runDetached(fn, thisArg, args);
	// The code's own reads are its own: a reader snapshot being completed for is not passed on into it. A stand-in of a
	// value handed out records its definer and grants nothing: the caller running it, read now, is its ceiling, so every
	// access has to be allowed for both (#726). A node's own code (an accessor or a Proxy export of an api object, `new`
	// on an exported class) is checked as a call of its node, and runs as that call does, under no ceiling of its caller.
	const ceiling = asNode ? null : outerCallerCeiling(contextManager, instanceID, owner.____slothlet, origin);
	return readOnBehalf(undefined, () =>
		contextManager.runInContext(instanceID, fn, thisArg, args, owner, true, false, ceiling, null, attribute, true)
	);
}

/**
 * The leaf of a module whose code is running right now, when it is that module's: what that code writes into a value
 * it was handed is handed out as that leaf's (see {@link inboundView}). Otherwise the given wrapper.
 * @param {object} maker - The module's record.
 * @param {object} fallback - The wrapper to use otherwise.
 * @returns {object} The wrapper.
 * @private
 */
function runningLeafOf(maker, fallback) {
	const slothlet = fallback?.____slothlet;
	const current = slothlet?.contextManager?.tryGetContext?.(slothlet.instanceID)?.currentWrapper ?? null;
	return current && WeakSetMethods.has(trustedRootOwn.genuineWrappers, current) && makerOf(current) === maker ? current : fallback;
}

/**
 * Guards a promoted return value so unawaited consumption fails loudly (#253).
 *
 * @param {Promise<*>} promise - The promoted pipeline's result.
 * @param {string} path - The api path, named in the thrown error.
 * @param {Function} SlothletErrorCtor - The instance's SlothletError constructor.
 * @returns {Promise<*>} A proxy over the promise: `then`/`catch`/`finally` (and everything else)
 *   behave normally, but the value-coercion channels throw a named error.
 * @internal
 *
 * @description
 * A synchronous target promoted by an attached async hook returns a Promise where a value was
 * contracted. The caller's code was correct when written and broke because ANOTHER module attached
 * a hook — silently yielding NaN under arithmetic surfaces that far from the cause. The coercion
 * channels (`Symbol.toPrimitive`, `valueOf`, `toString`, `toJSON`) therefore throw an error naming
 * the path; `await` and explicit promise chaining are untouched. Promotion is transient — the same
 * path returns a plain value again once the async hook is removed — so the guard exists only on
 * promoted calls, never on genuinely-async targets whose callers already expect a Promise.
 */
function guardPromotedResult(promise, path, SlothletErrorCtor) {
	const refuse = () => {
		throw new SlothletErrorCtor("HOOK_PROMOTED_RESULT_NOT_AWAITED", { path });
	};
	const guarded = new NativeProxy(promise, {
		get(target, prop, receiver) {
			if (prop === Symbol.toPrimitive || prop === "valueOf" || prop === "toString" || prop === "toJSON") {
				return refuse;
			}
			const value = Reflect.get(target, prop, receiver);
			// Promise methods must run against the real promise (native brand checks reject
			// proxies) — and ONLY those are rebound. Binding every function-valued property is
			// observable: `constructor` would read back as a bound function instead of Promise.
			if (prop === "then" || prop === "catch" || prop === "finally") return FunctionMethods.bind(value, target);
			return value;
		}
	});
	// The guard stands for the promise: deriving from it joins the promise's class (#745).
	return markPromiseView(guarded, promise);
}

/**
 * Extract the original error from a SlothletError wrapper if present.
 * Hooks should receive the actual error that occurred, not the wrapped SlothletError.
 * @param {Error} error - Error to unwrap
 * @returns {Error} Original error if wrapped, otherwise the error itself
 * @private
 */
function unwrapError(error) {
	// A failure with a record (see readTargetFailure) is unwrapped through it, as the code it belongs to: its
	// accessors are that code's, and this runs in the caller's flow.
	const read = rememberedFailure(error);
	if (read) return read.originalError();
	return unwrapThrown(error);
}

/** The key `util.inspect` reads a custom hook from (the platform shim gives the same one in a browser). */
const INSPECT_KEY = Symbols.for("nodejs.util.inspect.custom");

/**
 * Separates the segments of an api path in the keys a run's `self` keeps its writes under (a segment may hold a dot).
 * @type {string}
 * @private
 */
const RUN_PATH_SEPARATOR = "\u0001";

/**
 * The framework's own members of `self`, which a run's `self` hands out as the run's views of them (see `frameworkViewAt`
 * in {@link makeRunSelf}).
 * @type {Set<string>}
 * @private
 */
const RUN_FRAMEWORK_ROOTS = setFrom(["slothlet", "shutdown", "destroy"]);

/**
 * The fields of a property descriptor, in the order a definition through a run's view of the framework's namespace
 * applies them.
 * @type {string[]}
 * @private
 */
const RUN_DESCRIPTOR_FIELDS = ["value", "writable", "get", "set", "enumerable", "configurable"];

/**
 * The record of the run whose view of a node is passing a change on to the view it reads through (an outer run's view),
 * while it does: the change is kept by the inner run (see {@link makeRunSelf}).
 * @type {function(object): boolean|null}
 * @private
 */
let delegatedRunSink = null;

/**
 * What the record the passing-on run keeps the change in holds the member with, while that run's view passes a write
 * on to the view it reads through (#1493): the decision {@link recordWritableOf} made on that run's record — boxed so
 * that "the record has nothing for the member" is carried as its own answer, and only the run that made the write
 * decides it, however many views the write passes through. Null when no write is being passed on, or the passing-on
 * change is no write of a member.
 *
 * The answer is the passing-on change's own, valid for that change alone and consumed at exactly one arming site of
 * the view it reaches: the window is synchronous, and the consuming level's accessor and keeper paths are gated on
 * `delegatedRunSink` being set, so no write other than the one being passed on decides from it.
 * @type {{decided: boolean|undefined}|null}
 * @private
 */
let delegatedRunRecord = null;

/**
 * The run whose view is being read by a run opened in it, and the nested run's start on it, while it is (see
 * `readThroughOuter` in {@link makeRunSelf}).
 * @type {{run: object, start: number}|null}
 * @private
 */
let outerReadAt = null;

/**
 * What each view a run's `self` hands out reads through: a function read through a view and called with the view as
 * its receiver runs on that node, as it would on the node itself.
 * @type {WeakMap<object, *>}
 * @private
 */
const RUN_VIEW_REALS = new WeakMap();

/**
 * The prototype every array inherits its methods from, as it was when slothlet loaded.
 * @type {object}
 * @private
 */
const ARRAY_PROTOTYPE = Reflect.getPrototypeOf([]);

/**
 * Whether a key is an array index (`"0"`, `"12"`).
 * @param {string|symbol} prop - The key.
 * @returns {boolean} True for an index.
 * @private
 */
function isArrayIndexKey(prop) {
	if (typeof prop !== "string" || RegExpMethods.exec(/^(?:0|[1-9]\d*)$/, prop) === null) return false;
	// Keys from 2^32 - 1 up are ordinary members.
	return prop.length < 10 || (prop.length === 10 && prop < "4294967295");
}

/**
 * The run behind each view a run's `self` hands out.
 * @type {WeakMap<object, object>}
 * @private
 */
const RUN_OF_VIEW = new WeakMap();

/**
 * The `toJSON` functions a run's view hands out for itself (#1367): a view's own answer read through another view is told
 * from the node's framework serializer by being in here.
 * @type {WeakSet<Function>}
 * @private
 */
const VIEW_SERIALIZERS = new WeakSet();

/**
 * The walk that builds a view's data, per view (see `walkShape`): the walk a member of a result holds a node's view for
 * is run inside the walk that reached it, through this record — never through the view's public `toJSON`, whose
 * arguments a caller could hand its own to.
 * @type {WeakMap<object, function(Map<object, object>): object>}
 * @private
 */
const RUN_WALKS = new WeakMap();

/**
 * The member read of a run's view, per view (see `readMember`'s `extract`): what a walk inside a run opened in another
 * takes a member of the outer view through, instead of reading through it as a read does.
 * @type {WeakMap<object, function((string|symbol)): *>}
 * @private
 */
const RUN_MEMBERS = new WeakMap();

/**
 * Whether a view's members are enumerable, per view (see `enumerableOf`): what a walk asks beside the member read,
 * so it never asks a descriptor through a view's trap, which fills the value in through a full gated read.
 * @type {WeakMap<object, function((string|symbol)): (boolean|undefined)>}
 * @private
 */
const RUN_MEMBER_ENUMS = new WeakMap();

/**
 * Functions read through a run's views, as handed out (see {@link runViewFunction}).
 * @type {WeakMap<Function, Function>}
 * @private
 */
const RUN_VIEW_FUNCTIONS = new WeakMap();

/**
 * The instance a method of a `#private` class runs on (see {@link privateCallReceiverOf}) → the node the run answers
 * from at the method's path (`node`) and the member's value it held there (`value`), when that is not the live one:
 * the method applied to the instance comes from the start as well, and is entered as the node's module's (see
 * {@link startCallFunction}).
 * @type {WeakMap<object, object>}
 * @private
 */
const START_CALL_RECEIVERS = new WeakMap();

/**
 * How each view a run's `self` hands out of a node makes a change to the node itself (its prototype, its
 * extensibility): an inner run's view reading through it hands it the change, kept by the inner run (see
 * {@link makeRunSelf}).
 * @type {WeakMap<object, function("prototype"|"close", (object|null|undefined), function(object): boolean): boolean>}
 * @private
 */
const RUN_VIEW_NODE_CHANGES = new WeakMap();

/**
 * The receiver a function a run's view handed out runs with when it is called on the run's view of a node fronting an
 * instance of a class that declares `#private` fields: the instance itself, where its private fields are, once the
 * node's file is saved for the runs open (see {@link checkpointFile}), as before a call through the node. Null
 * for any other node.
 * @param {*} node - The node the view reads through.
 * @returns {object|null} The instance.
 * @internal
 */
function privateCallReceiver(node) {
	const wrapper = nodeWrapperOf(node);
	const impl = wrapper?.____slothletInternal?.impl;
	if (impl === null || impl === undefined || typeof impl !== "object") return null;
	const instance = layerUnderlying(impl);
	// A Proxy is asked nothing: reading its prototype would run its traps.
	if (instance === null || typeof instance !== "object" || util.types.isProxy(instance) || !declaresPrivate(instance)) return null;
	wrapper.___checkpointFile();
	return instance;
}

/**
 * The instance a method called on one of a run's views runs on, for a view of a node fronting an instance of a class
 * that declares `#private` fields (see {@link privateCallReceiver}); null for any other receiver.
 * @param {*} thisArg - The receiver the method was called with.
 * @returns {object|null} The instance.
 * @internal
 */
function privateCallReceiverOf(thisArg) {
	if (thisArg === null || (typeof thisArg !== "object" && typeof thisArg !== "function")) return null;
	if (WeakMapMethods.has(RUN_VIEW_REALS, thisArg)) {
		// A run opened in another reads through its parent's view: the instance is behind the outer run's view.
		const real = instanceNodeOf(WeakMapMethods.get(RUN_VIEW_REALS, thisArg));
		// The instance a method of the run's start runs on is the one the run held as well (see nodeAtStart, which takes
		// the method from the same tree): once a reload outside the run has replaced the node, the view's node is the
		// instance's live one, so the instance comes from the tree the run answers from, at the path the view stands at,
		// when that tree holds a copy of the start's node there (#1905). Anything else — no run record, a node of no
		// path, a tree that answers with the live node — leaves the live instance, as a method the live tree answers
		// runs on it.
		const runState = WeakMapMethods.get(RUN_OF_VIEW, thisArg);
		const record = runState === undefined || runState === null ? null : (runState.record ?? null);
		const path = nodeWrapperOf(real)?.____slothletInternal?.apiPath;
		if (record !== null && typeof path === "string" && path !== "") {
			const instance = startPrivateReceiverAt(record, path, real);
			if (instance !== null) return instance;
		}
		return privateCallReceiver(real);
	}
	// A stand-in over a path the api holds, called inside a run: a reference a module held before the run opened reads
	// the run's world, as its reads through the api do, so a method of the instance it stands for runs on the instance
	// the run held, as the start's code (#1905). Outside a run there is no record to answer from, and the live
	// instance is what the stand-in stands for.
	const wrapper = nodeWrapperOf(thisArg);
	const path = wrapper?.____slothletInternal?.apiPath;
	if (typeof path === "string" && path !== "") {
		const slothlet = wrapper?.____slothlet;
		if (slothlet !== null && slothlet !== undefined) {
			const record = runningRecord(slothlet);
			if (record !== null && record !== undefined) {
				const impl = wrapper.____slothletInternal?.impl;
				const real = impl !== null && impl !== undefined && typeof impl === "object" ? layerUnderlying(impl) : null;
				if (real !== null && typeof real === "object") {
					const instance = startPrivateReceiverAt(record, path, real);
					if (instance !== null) return instance;
				}
			}
		}
	}
	return null;
}

/**
 * The instance a method of the run's start runs on, taken from the tree the run answers from at a path: the member
 * the path names as the run's start held it, when that is not the live one and it is an instance of a class that
 * declares `#private` fields (see {@link privateCallReceiver}); null otherwise (#1905).
 * @param {object} record - The record of the run the read answers for.
 * @param {string} path - The path the view or stand-in stands at.
 * @param {object} real - The live instance the view reads through.
 * @returns {object|null} The instance the run held.
 * @private
 */
function startPrivateReceiverAt(record, path, real) {
	const slothlet = record.owner;
	if (slothlet === null || slothlet === undefined) return null;
	const segments = splitText(path, ".");
	const held = asOwnRun(record, () => {
		let at = slothlet.api;
		for (let index = 0; index < segments.length - 1 && at !== null && at !== undefined; index++) {
			const described = Reflect.getOwnPropertyDescriptor(at, segments[index]);
			at = described !== undefined && "value" in described ? resolveWrapper(described.value) : null;
		}
		return at;
	});
	const snap = record.snap ?? null;
	const version = held !== null && held !== undefined ? nodeVersion(held, snap) : null;
	const member = version !== null ? MapMethods.get(version.members, segments[segments.length - 1]) : undefined;
	const startValue = member !== undefined && member !== null && !member.accessor ? (member.live === true ? real : member.value) : undefined;
	const startWrapper = startValue === undefined ? null : resolveWrapper(startValue);
	if (startWrapper === null || startValue === real || startValue === null || startValue === undefined) return null;
	const instance = privateCallReceiver(startValue);
	if (instance !== null) WeakMapMethods.set(START_CALL_RECEIVERS, instance, { node: held, value: startValue });
	return instance;
}

/**
 * The start's function for a method a run's start answers on the instance it held (see
 * {@link privateCallReceiverOf}), with the node it answers from: the function of the same name on the instance the
 * run held, so a method the reloaded file replaced still runs as the code the run read (#1905). Undefined when the
 * start holds no function of that name — an accessor, or a name the start's chain does not carry — and the
 * handed-out method runs as it was handed.
 * @param {object} instance - The instance the run held.
 * @param {Function} method - The method handed out.
 * @returns {{wrapper: object, fn: Function}|undefined} The node and the function.
 * @private
 */
function startCallFunction(instance, method) {
	const start = WeakMapMethods.get(START_CALL_RECEIVERS, instance);
	if (start === undefined || start.node === null || start.node === undefined || typeof method !== "function" || method.name === "")
		return undefined;
	let at = start.value;
	while (at !== null && at !== NativeObject.prototype && (typeof at === "object" || typeof at === "function")) {
		const described = Reflect.getOwnPropertyDescriptor(at, method.name);
		if (described !== undefined)
			return "value" in described && typeof described.value === "function" ? { wrapper: start.node, fn: described.value } : undefined;
		at = Reflect.getPrototypeOf(at);
	}
	return undefined;
}

/**
 * Run a function the run's start answers as the node's own call, under no ceiling of the caller that held it
 * (#1905): the run's start world answers for the code, as a call through the run's `self` does, so what it reads
 * and writes is the start module's, and its frames are read as its node's (see {@link enterHeldFunction}). Outside
 * a context manager's reach the frames anchor alone stands.
 * @param {object} wrapper - The wrapper of the node the code belongs to.
 * @param {Function} fn - The function to run.
 * @param {*} thisArg - Its receiver.
 * @param {ArrayLike<*>} args - Its arguments.
 * @returns {*} What it returned.
 * @private
 */
function enterHeldCall(wrapper, fn, thisArg, args) {
	const slothlet = wrapper?.____slothlet;
	const contextManager = slothlet?.contextManager;
	const instanceID = slothlet?.instanceID;
	if (contextManager?.runInContext && instanceID)
		return contextManager.runInContext(
			instanceID,
			() => enterHeldFunction(wrapper, fn, thisArg, args),
			thisArg,
			args,
			wrapper,
			true,
			false,
			null,
			null,
			true
		);
	return enterHeldFunction(wrapper, fn, thisArg, args);
}

/**
 * Whether a receiver is one of a run's views of a node (see {@link makeRunSelf}).
 * @param {*} thisArg - The receiver.
 * @returns {boolean} True for a run's view.
 * @internal
 */
function isRunViewReceiver(thisArg) {
	return thisArg !== null && (typeof thisArg === "object" || typeof thisArg === "function") && WeakMapMethods.has(RUN_VIEW_REALS, thisArg);
}

/**
 * Call a method a run's view hands out. It runs with the view itself as `this`, so what it reads and writes is the
 * run's, except for an instance of a class that declares `#private` fields, whose methods run on the instance itself
 * (the object the node the view reads through fronts), where the private fields are: whichever version of the method
 * the run reads, the one it held at the start included. Its public members still read as of the run's start through
 * the view; what such a method changes through `this` is the instance's. Run on the instance, the instance itself, as a
 * method returning `this` hands it back, is the view it was called on, and anything else it returns reaches the caller
 * as outside a run.
 * @param {Function} method - The method.
 * @param {*} thisArg - The receiver it was called with.
 * @param {Array<*>} args - The arguments.
 * @returns {*} What the caller gets.
 * @private
 */
function callOnRunView(method, thisArg, args) {
	const instance = privateCallReceiverOf(thisArg);
	if (instance === null) return Reflect.apply(method, thisArg, args);
	// The method the run's start answers runs as the code the run read too (see startCallFunction): the one handed
	// out once a reload outside the run replaced the node is the reloaded file's, whose class the start's instance
	// never declared (#1905).
	const start = startCallFunction(instance, method);
	if (start === undefined) return privateCallResult(Reflect.apply(method, instance, args), instance, thisArg);
	// The start's code the run answers from runs as its node's own call, under no ceiling of the caller that held
	// it, and its frames are read as its node's (#1905).
	return privateCallResult(enterHeldCall(start.wrapper, start.fn, instance, args), instance, thisArg);
}

/**
 * What a method that ran on the instance behind one of a run's views (see {@link callOnRunView}) hands its caller: the
 * instance, as the method returned it or as it comes back through its node or the runtime's wrapper of it, is the view
 * the method was called on; anything else is what the method returned.
 * @param {*} result - What the method returned.
 * @param {object} instance - The instance it ran on.
 * @param {object} thisArg - The view it was called on.
 * @returns {*} What the caller gets.
 * @internal
 */
function privateCallResult(result, instance, thisArg) {
	if (result === null || (typeof result !== "object" && typeof result !== "function")) return result;
	if (result === instance) return thisArg;
	const impl = nodeWrapperOf(result)?.____slothletInternal?.impl;
	if (impl !== null && impl !== undefined && typeof impl === "object" && layerUnderlying(impl) === instance) return thisArg;
	return runtime_unwrapClassInstance(result) === instance ? thisArg : result;
}

/**
 * The node the instance saves versions of for a node a run's view reads (see `helpers/run-snapshot`): the node itself,
 * or, for a node of a copy of the tree the run started on (built for the run when the instance changed that tree, see
 * `Slothlet#copyForSharers`), the node at the same path in the tree the run started on. The view reaches a node of the
 * copy only through members the instance has not changed since the run started, so that path holds the node the copy
 * was made from. Read by descriptors only, so no getter or trap runs.
 * @param {*} node - The node, as the view reads through it.
 * @param {object} snap - The run's snapshot.
 * @returns {*} The node whose versions answer for it.
 * @private
 */
function startNodeOf(node, snap) {
	const root = snap.root;
	if (root === null || root === undefined || (typeof root !== "object" && typeof root !== "function")) return node;
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null) return node;
	const internal = wrapper.____slothletInternal;
	// A node a reload re-pointed is of no tree a run started on (#1302): it answers the forwarding, not the start tree.
	if (internal.repointed === true) return node;
	// A node of the tree the run started on (or of any tree but a copy) answers for itself.
	if ((internal.epoch ?? 0) >= 0 || typeof internal.apiPath !== "string" || internal.apiPath === "") return node;
	return nodeInTree(root, splitText(internal.apiPath, ".")) ?? node;
}

/**
 * The node a tree holds at a path, read by descriptors only, so no getter or trap runs.
 * @param {object|Function} root - The tree's root.
 * @param {string[]} segments - The path.
 * @returns {object|Function|null} The node, or null when the tree holds none there.
 * @private
 */
function nodeInTree(root, segments) {
	let holder = root;
	let found = null;
	for (let index = 0; index < segments.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(holder, segments[index]);
		const child = described !== undefined && "value" in described ? resolveWrapper(described.value) : null;
		if (child === null) return null;
		holder = child;
		found = described.value;
	}
	return found;
}

/**
 * The target of a view a full-isolation run's `self` hands out (#803), holding the hook Node's `util.inspect` reads:
 * Node shows a Proxy's target rather than what its traps report, so the hook hands it what the view reads through, which
 * shows what the reading code may read, as `self` shows outside the run. What the run wrote is not shown.
 * @param {object|Function} shell - The empty target.
 * @param {object} parentSelf - What the view reads through.
 * @returns {object|Function} The target.
 * @private
 */
function runViewShell(shell, parentSelf) {
	Objects.defineProperty(shell, INSPECT_KEY, {
		__proto__: null,
		value: function inspectScopeSelf() {
			return parentSelf;
		},
		writable: false,
		enumerable: false,
		configurable: true
	});
	return shell;
}

/**
 * Load the node a stand-in stands for (see {@link isLazyStandIn}), without reading the member it stands for: a run's view
 * over a stand-in reads that member through its own views once the node has loaded, so a getter on the path runs once
 * (see `makeRunSelf` in `handlers/unified-wrapper/run`). A change queued through a stand-in that the node refused fails it, as
 * awaiting the stand-in does.
 * @param {object} standIn - The stand-in, or a view of it a reader was handed (a run view has been unwrapped by the caller;
 *   `self`'s and a captured view stand for the node through their own registries, which {@link nodeWrapperOf} reads).
 * @returns {Promise<void>} Settles once the node has loaded.
 * @internal
 */
async function loadStandIn(standIn) {
	const wrapper = nodeWrapperOf(standIn);
	if (wrapper === null) return;
	if (!wrapper.____slothletInternal.state.materialized) await wrapper.___materialize();
	const refused = takeRefusedChange(wrapper, WeakMapMethods.get(WAITING_CHAINS, standIn) ?? []);
	if (refused) throw refused;
}

/**
 * Record a stand-in for one of the framework's root members (a view of the
 * `slothlet` namespace) as that member, so module code reading it through the scope's `self` is handed the same
 * view of it as outside the scope ({@link selfFrameworkView}). Anything else is left unrecorded.
 *
 * @param {object} copy - The stand-in.
 * @param {*} member - The value it stands in for.
 * @returns {object} `copy`.
 * @internal
 *
 * @example
 * registerFrameworkMemberCopy(viewOf(api.slothlet), api.slothlet);
 */
function registerFrameworkMemberCopy(copy, member) {
	const slothlet = WeakMapMethods.get(FRAMEWORK_MEMBERS, member);
	if (slothlet) registerFrameworkMember(copy, slothlet, WeakMapMethods.get(FRAMEWORK_MEMBER_NAMES, member));
	return copy;
}

/**
 * Whether a value read through a node now is the member a node's saved version holds: the same child node (or a view of
 * it), the node fronting the same object, or the same value.
 * @param {*} live - What the node hands out now.
 * @param {*} held - What the version holds.
 * @returns {boolean} True when they are one.
 * @internal
 */
function sameSnapshotMember(live, held) {
	if (live === held) return true;
	if (live === null || (typeof live !== "object" && typeof live !== "function")) return false;
	if (held === null || (typeof held !== "object" && typeof held !== "function")) return false;
	const liveWrapper = nodeWrapperOf(live);
	// A member of built-in data is handed to a reader as a view of the object it holds (a `WeakMap`, an `Error`): the
	// same object viewed is the same member.
	if (liveWrapper === null) return unwrapSelfView(live) === held;
	const heldWrapper = nodeWrapperOf(held);
	if (heldWrapper !== null) return heldWrapper === liveWrapper;
	const internal = liveWrapper.____slothletInternal;
	return internal.impl === held || internal.sourceValue === held || internal.moduleObject === held;
}

/**
 * The content a node had when a run started, when the instance has changed it since (see {@link captureNode}),
 * or null when the node is as it was.
 * @param {*} node - The node, as the run's view reads through it.
 * @param {object|null|undefined} snap - The run's snapshot (see `helpers/run-snapshot`).
 * @returns {{members: Map<PropertyKey, (object|symbol)>}|null} The content.
 * @internal
 */
function nodeVersion(node, snap) {
	if (snap === null || snap === undefined || snap.closed) return null;
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null) return null;
	const held = versionAt(snap.instance, wrapper, snap.base);
	if (held !== CURRENT) return held;
	// A node over an object the window saved as itself reads that copy.
	const source = inRunTree(wrapper) ? null : savedSource(snap.instance, wrapper);
	if (source === null) return null;
	const saved = versionAt(snap.instance, source, snap.base);
	return saved === CURRENT ? null : contentAtNode(wrapper, source, saved);
}

/**
 * The views a run holds by the object their node stood for, by the map of its views, then the path. Kept apart from the
 * views themselves, which code walks by path.
 * @type {WeakMap<Map<string, object>, Map<string, WeakMap<object, object>>>}
 * @private
 */
const RUN_SOURCE_VIEWS = new WeakMap();

/**
 * Stands for the reader when no module code is reading (the host).
 * @type {object}
 * @private
 */
const NO_READER = {};

/**
 * The views of a run at a path for an object their node stood for, by the reader.
 * @param {Map<string, object>} views - The run's views.
 * @param {string} key - The path.
 * @param {object} source - The object.
 * @returns {WeakMap<object, object>} The views.
 * @private
 */
function sourceViewsAt(views, key, source) {
	let byPath = WeakMapMethods.get(RUN_SOURCE_VIEWS, views);
	if (byPath === undefined) {
		byPath = new Map();
		WeakMapMethods.set(RUN_SOURCE_VIEWS, views, byPath);
	}
	let bySource = MapMethods.get(byPath, key);
	if (bySource === undefined) {
		bySource = new WeakMap();
		MapMethods.set(byPath, key, bySource);
	}
	let byReader = WeakMapMethods.get(bySource, source);
	if (byReader === undefined) {
		byReader = new WeakMap();
		WeakMapMethods.set(bySource, source, byReader);
	}
	return byReader;
}

/**
 * The object a node stands for (the one it was made from), or undefined for a node made from none.
 * @param {*} node - The node, as a run's view reads through it.
 * @returns {object|undefined} The object.
 * @private
 */
function nodeSource(node) {
	const source = nodeWrapperOf(node)?.____slothletInternal?.sourceValue;
	return source !== null && typeof source === "object" ? source : undefined;
}

/**
 * Mark a node made to stand for what a run held, and every node it has built below it already (see `savedMember`).
 * @param {object|null} wrapper - The node's wrapper.
 * @param {number} depth - How deep the walk is.
 * @returns {void}
 * @private
 */
function markHeldNode(wrapper, depth, module = null) {
	if (wrapper === null || wrapper.____slothletInternal.heldNode === true || depth > 64) return;
	const internal = wrapper.____slothletInternal;
	internal.heldNode = true;
	// A node standing for what a module's data held is that module's, as the live node it stood for was.
	if (module !== null) {
		if (!internal.moduleID) internal.moduleID = module.moduleID;
		if (!internal.filePath) internal.filePath = module.filePath;
	}
	// A node below it runs from the file this one does: a lazy folder's node has the folder's path, and the file a member of it
	// was read from is the one the node built for that member has.
	const below =
		module === null && !internal.filePath
			? null
			: { moduleID: internal.moduleID ?? module?.moduleID ?? null, filePath: internal.filePath ?? module.filePath };
	for (let index = 0, keys = Reflect.ownKeys(wrapper); index < keys.length; index++) {
		const described = Reflect.getOwnPropertyDescriptor(wrapper, keys[index]);
		const value = described !== undefined && "value" in described ? described.value : undefined;
		if (value !== null && (typeof value === "object" || typeof value === "function")) markHeldNode(resolveWrapper(value), depth + 1, below);
	}
}

/**
 * The plain objects standing for the saved versions of nodes the instance dropped, by run and then version (see
 * {@link droppedContent}): each run holds content of its own, so nothing one run does to it reaches another.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const DROPPED_CONTENT = new WeakMap();

/**
 * The nodes standing for what a run reads where the instance has replaced or dropped a member, by run, then the content
 * the node holds, then the path.
 * @type {WeakMap<object, WeakMap<object, Map<string, object>>>}
 * @private
 */
const HELD_NODES = new WeakMap();

/**
 * What a node the instance dropped held when a run started, as a plain object: the members its saved version holds,
 * a child node among them as the object its own saved version makes. A dropped node keeps nothing of its own to read,
 * so this is the content its path stood for.
 * @param {object} run - The run.
 * @param {*} node - The dropped node.
 * @param {object} snap - The run's snapshot.
 * @param {number} [depth=0] - How deep the content is read.
 * @returns {object|null} The content, or null when the node has no saved version.
 * @internal
 */
function droppedContent(run, node, snap, depth = 0) {
	// A dropped node nothing changed since the run started has no saved version: what it holds is what it held.
	const saved = depth > 32 ? null : nodeVersion(node, snap);
	const wrapper = nodeWrapperOf(node);
	const version = depth > 32 || wrapper === null ? null : (saved ?? captureNode(wrapper));
	if (version === null) return null;
	const cacheKey = saved ?? wrapper;
	let ofRun = WeakMapMethods.get(DROPPED_CONTENT, run);
	if (ofRun === undefined) {
		ofRun = new WeakMap();
		WeakMapMethods.set(DROPPED_CONTENT, run, ofRun);
	}
	let made = WeakMapMethods.get(ofRun, cacheKey);
	if (made !== undefined) return made;
	made = {};
	WeakMapMethods.set(ofRun, cacheKey, made);
	// The file each member node was built from, by member, as a lazy folder's node records it: the content stands for nodes
	// that are gone, and a node built for a member of it runs from the file the member's node did, not the folder's.
	const childFilePaths = {};
	let childFiles = false;
	for (let index = 0, list = mapEntriesToArray(version.members); index < list.length; index++) {
		const key = list[index][0];
		const held = list[index][1];
		if (held.accessor !== undefined || held.live === true || !("value" in held)) continue;
		let value = held.value;
		// A function node stays the node: only a node standing for an object is read as its content.
		if (typeof value === "object" && isApiNode(unwrapSelfView(value))) {
			const memberFile = nodeWrapperOf(unwrapSelfView(value))?.____slothletInternal?.filePath;
			if (typeof key === "string" && typeof memberFile === "string" && memberFile !== "") {
				childFilePaths[key] = memberFile;
				childFiles = true;
			}
			value = droppedContent(run, unwrapSelfView(value), snap, depth + 1) ?? value;
		}
		Reflect.defineProperty(made, key, {
			__proto__: null,
			value,
			enumerable: held.enumerable === true,
			writable: true,
			configurable: true
		});
	}
	if (childFiles)
		Reflect.defineProperty(made, "____childFilePaths", {
			__proto__: null,
			value: childFilePaths,
			enumerable: false,
			writable: true,
			configurable: true
		});
	return made;
}

/**
 * The prototype of a class a function node fronts (its function's own `prototype`), as the module holds it, or null.
 * @param {*} node - The node.
 * @returns {object|null} The prototype.
 * @internal
 */
function classPrototypeOf(node) {
	const wrapper = nodeWrapperOf(node);
	return wrapper === null ? null : wrapper.___wrapperClassPrototype();
}

/**
 * Whether a saved version of an object holds other than the object does now: other members, other attributes, or
 * another prototype. Read by descriptors only.
 * @param {object} content - The version (or the object itself).
 * @param {object} raw - The object.
 * @returns {boolean} True when it does.
 * @private
 */
function contentChanged(content, raw) {
	if (content === raw) return false;
	if (Reflect.getPrototypeOf(content) !== Reflect.getPrototypeOf(raw)) return true;
	const keys = Reflect.ownKeys(raw);
	if (Reflect.ownKeys(content).length !== keys.length) return true;
	for (let index = 0; index < keys.length; index++) {
		const now = Reflect.getOwnPropertyDescriptor(raw, keys[index]);
		const then = Reflect.getOwnPropertyDescriptor(content, keys[index]);
		if (then === undefined || !sameLookup({ from: content, described: then }, { from: raw, described: now })) return true;
	}
	return false;
}

/**
 * The prototype a run reads a node as inheriting from, when that differs from what the node reports now: the one it
 * held when the run started, when the instance set another on it since, or the run's view of it, when the instance
 * changed that prototype of a module's own since (see {@link inheritedAtStart}). Undefined when the run reads
 * the node's prototype as the node reports it.
 * @param {*} node - The node, as the run's view reads through it.
 * @param {{prototype?: (object|null|symbol)}|null} version - The node's saved version, if any.
 * @param {object} snap - The run's snapshot.
 * @returns {{prototype: (object|null)}|undefined} The prototype.
 * @internal
 */
function prototypeAtStart(node, version, snap) {
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null || snap === null || snap === undefined || snap.closed) return undefined;
	const held = wrapper.___startPrototypes(version);
	if (held === undefined) return undefined;
	const { start, now } = held;
	if (start === null || isLanguagePrototype(start) || resolveWrapper(start) !== null)
		return start === now ? undefined : { prototype: start };
	if (start === now && !contentChanged(rawContent(snap, start), start)) return undefined;
	return { prototype: handOutRaw(snap, start) };
}

/**
 * Whether `node.__proto__ = x` on a node runs the language's own `__proto__` setter, as the set trap does for a node
 * fronting a module's own object that holds no `__proto__` member (#757); any other node takes it as a member write.
 * @param {*} node - The node, as a run's view reads through it.
 * @returns {boolean} True when the assignment sets the prototype.
 * @internal
 */
function protoAssignSetsPrototype(node) {
	const wrapper = nodeWrapperOf(node);
	return wrapper !== null && !hasOwn(wrapper, "__proto__") && moduleObjectOf(wrapper) !== null;
}

/**
 * Whether a node fronts a live object a run shares with the instance (an `EventEmitter`, an `EventTarget`): a run is
 * handed the node itself, so its listeners and what it emits or sets work both ways (see `isSharedLive` in
 * `helpers/run-snapshot`).
 * @param {*} value - The node, as read.
 * @returns {boolean} True for one.
 * @private
 */
function frontsSharedLive(value) {
	if (typeof value !== "object" || value === null) return false;
	const impl = nodeWrapperOf(value)?.____slothletInternal?.impl;
	return impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && isSharedLive(impl);
}

/**
 * The run each function {@link actingFunction} handed out acts for.
 * @type {WeakMap<Function, object>}
 * @private
 */
const ACTING_FUNCTION_RUNS = new WeakMap();

/**
 * Each run's functions as {@link actingFunction} handed them out, by the function.
 * @type {WeakMap<object, WeakMap<Function, Function>>}
 * @private
 */
const ACTING_FUNCTIONS = new WeakMap();

/**
 * A method read through a run's view under a symbol key, as handed out: called on the view, it runs for the view's run
 * whoever calls it (see {@link callInRunOf}), as a call through the view does. One that is another run's view's own, read
 * through by this run's view that forwards to it, is called as that view's own access (see {@link forwardingTo}).
 * @param {object} record - The record of the run the view belongs to.
 * @param {Function} fn - The method.
 * @returns {Function} The method as handed out.
 * @private
 */
function actingFunction(record, fn) {
	let byFunction = WeakMapMethods.get(ACTING_FUNCTIONS, record);
	if (byFunction === undefined) {
		byFunction = new WeakMap();
		WeakMapMethods.set(ACTING_FUNCTIONS, record, byFunction);
	}
	let handed = WeakMapMethods.get(byFunction, fn);
	if (handed === undefined) {
		handed = new NativeProxy(fn, {
			__proto__: null,
			apply: (target, thisArg, args) =>
				callInRunOf(record, true, () => {
					const inner = WeakMapMethods.get(ACTING_FUNCTION_RUNS, target);
					return inner === undefined
						? callOnRunView(target, thisArg, args)
						: forwardingTo(inner, () => callOnRunView(target, thisArg, args));
				})
		});
		WeakMapMethods.set(byFunction, fn, handed);
		WeakMapMethods.set(ACTING_FUNCTION_RUNS, handed, record);
	}
	return handed;
}

/**
 * A function read through a run's view, as handed out: called with one of the run's views as its receiver, it runs on
 * the node the view reads through, as it would when read off that node.
 * @param {Function} fn - The function.
 * @returns {Function} The function as handed out.
 * @private
 */
function runViewFunction(fn) {
	let handed = WeakMapMethods.get(RUN_VIEW_FUNCTIONS, fn);
	if (handed === undefined) {
		// Called with one of the run's views as its receiver, it runs on that view: what it reads is what the run reads,
		// and what it writes stays in the run, as a method called on a copy of an object works on the copy.
		handed = new NativeProxy(fn, {
			__proto__: null,
			apply: (target, thisArg, args) => callOnRunView(target, thisArg, args)
		});
		WeakMapMethods.set(RUN_VIEW_FUNCTIONS, fn, handed);
	}
	return handed;
}

/**
 * Whether the change a view's trap is making now is the host's own (#936): not module code, not the framework, not a
 * view reading through another. The conditions are `hostOnInstance`'s, asked from inside the view.
 * @param {*} real - What the view stands for.
 * @returns {boolean} Whether the host makes it.
 * @private
 */
function borrowHostWriter(real) {
	const wrapper = nodeWrapperOf(real);
	return wrapper ? borrowHostGate(wrapper.____slothlet, wrapper) : false;
}

/**
 * {@link borrowHostWriter} for a gate given: a node's wrapper, or the root's gate for a read of the api root's own member.
 * @param {object} slothlet - The instance.
 * @param {object} wrapper - The gate.
 * @param {number} [depth=1] - How deep in the view's traps the code is: 1 inside one, 0 for code a Proxy handed to the host runs.
 * @returns {boolean} Whether the host makes it.
 * @private
 */
function borrowHostGate(slothlet, wrapper, depth = 1) {
	if (VIEW_TRAP_DEPTH !== depth || HOST_CHANGE_DEPTH !== 0 || runShared.RUN_WRITE !== null) return false;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return false;
	const record = runningRecord(slothlet);
	if (record === null || record.frameworkOps > 0) return false;
	return isHostRead(wrapper);
}

/**
 * Build a full-isolation run's `self` (`run()` / `scope()` with `isolation: "full"`): the run's own api, as the run sees
 * it, before and after the run has a tree of its own.
 *
 * @description
 * Phase 4 gives a run a tree of its own on its first change to the tree (`api.slothlet.api.add()` and the like). Until
 * then the run reads the tree it started on, which it shares, and a write through `self` must not reach that tree. This
 * `self` reads and writes through the ordinary path, with one difference:
 *
 * - **Reads** go to the node the reader is handed, every time, through the reader's own view of it and its read gate.
 *   Nothing is kept from one read to the next, so no reader is answered from another reader's read. What the run wrote
 *   at a member is read in place of the member, after the read rules for the member it stands in for have passed.
 *   Every node read is handed out as a view of this `self`, a lazy node's function included, so a write made below it is
 *   the run's too. Data, built-in objects (a `Map`, a `Buffer`, a `Date`) and other values are handed out as read. A
 *   plain object a member getter answers is the run's own copy of it (#1143): a write made through it stays in the run.
 * - **Writes**, definitions and deletions are made through the node they reach, whose own checks (key validation,
 *   ownership, permission write rules, the writer as the runtime attributes it) decide them as they do any write. A
 *   change the node lets through is kept in the run's record (see `runWrite` in `handlers/unified-wrapper`)
 *   instead of being made on the node.
 * - Once the run has a tree of its own, what it kept is written into that tree (see {@link Slothlet#ownTree} and
 *   `ApiManager#carryRunWrites`), and from then on this `self` reads and writes the run's tree as the instance's `self`
 *   does: `api` and `self` agree in the run.
 *
 * A change to a node itself — its prototype (`Object.setPrototypeOf`), its extensibility (`Object.preventExtensions`,
 * `seal`, `freeze`) — is a write at the node's path, checked by the node as an assignment is, and kept by the run: a
 * prototype it sets is the one the view reports and inherits through, and closing a view closes the run's view of the
 * node: its members as the run reads them then are fixed on it, and every other view of the node in the run reads it as
 * that view holds it. The node itself keeps its prototype and stays open. A run that later gets a tree of its own has
 * the prototype and the closing (and what the run changed on the closed node) written into that tree's node, in the
 * order made, and its views then read that node closed.
 *
 * A class's `prototype` read through a node is handed out as the run's view of it, as the framework's namespace is: a
 * change made to it, or below it, is checked as a write at its path and kept by the run, also once the run has a tree of
 * its own, which shares the prototype with the instance. `new` through the class's view makes a real instance of the
 * class and hands out the run's view of it, which reads what the run wrote to the prototype (see constructedView).
 *
 * @param {object} slothlet - The instance.
 * @param {object} parentSelf - The `self` the run starts from: the instance's bound api, or an outer run's `self`.
 * @param {object|null} record - The run's copy record (see `copyForRun` in `helpers/flow-stores`), or null.
 * @returns {object|Function} The run's `self`.
 * @private
 */
function makeRunSelf(slothlet, parentSelf, record) {
	// The run's snapshot (see helpers/run-snapshot): what it reads of the instance is the instance as of its start.
	const snap = record?.snap ?? null;
	// The tree the run started on, as the snapshot held it: the snapshot drops it when it closes (a copy something kept
	// holds must not keep the tree alive through it), and what the view reads through answers the tree the instance has
	// now. The view holds the tree its run started on instead, which it may hold — it holds the instance all the same.
	const startRoot = snap?.root ?? null;
	const run = {
		// parent path key → (member → the resolved layer the run's change left there)
		writes: new Map(),
		// the changes, in the order made
		log: [],
		// path key → names below it that the run's changes reach (namespaces only the run wrote)
		below: new Map(),
		// path key → (what a view reads through → the view)
		views: new Map(),
		// The views the host reaches a borrowed key through (#936): `api` hands out these, so a change made through one is
		// the host's, while a change through the run's own `self` view stays in the run.
		hostViews: new Map(),
		hostSynthetic: new Map(),
		// path key → the view of a namespace only the run wrote
		synthetic: new Map(),
		// nodes the run wrote: a change below one is the run's own
		local: new WeakSet(),
		// the run's changes to the framework's namespace, in the order made (see frameworkViewAt)
		nsLog: [],
		// namespace path key → (member → the change the run made there)
		nsEntries: new Map(),
		// namespace path key → (what a view reads through → the view)
		nsViews: new Map(),
		// path key → the prototype the run gave the node there
		protos: new Map(),
		// path key → the node the run closed there and the view that closed it (see closedAt)
		closes: new Map(),
		// path key → the run's own copy of the array the node there holds, once the run changed it
		arrays: new Map(),
		// array copy → the tick of the run's clock it was made at (see `outerHeld`)
		arraysMade: new WeakMap(),
		// object `new` made through a view → the run's view of it (see constructedView)
		instances: new WeakMap(),
		forked: false,
		// generator object a call returned → the generator the run steps (see generatorResult)
		generators: new WeakMap(),
		// the run's snapshot, which the Proxies the host is handed route to (see borrowedHostProxy)
		snap,
		// The top keys the run's tree borrows (#936); each answers as before the run had a tree of its own.
		borrowed: new Set(),
		// Each key it borrows with the epoch of the node the run's tree holds there.
		epochs: new Map(),
		parent: WeakMapMethods.get(RUN_OF_VIEW, parentSelf) ?? null,
		record
	};
	/**
	 * Read through an outer run's view as of this run's start on it: what the outer run writes after this one opened
	 * does not reach this one.
	 * @template T
	 * @param {function(): T} read - The read.
	 * @returns {T} What it read.
	 */
	const readThroughOuter = (read) => {
		if (run.parent === null || snap === null || snap.parent === null) return forwardingTo(run.parent?.record, read);
		const previous = outerReadAt;
		outerReadAt = { run: run.parent, start: snap.start };
		try {
			return forwardingTo(run.parent.record, read);
		} finally {
			outerReadAt = previous;
		}
	};
	/**
	 * What this run holds of its own (a member map, an array copy, the prototypes it gave), as the read being made reads
	 * it: a run opened in this one reads it as of its own start (see readThroughOuter).
	 * @template T
	 * @param {T|undefined} held - What the run holds now.
	 * @param {boolean} [copy=false] - Whether it is a copy the run made, which a run opened before it was made does not read.
	 * @returns {T|undefined} What the read reads.
	 */
	const outerHeld = (held, copy = false) => {
		if (held === undefined || outerReadAt === null || outerReadAt.run !== run || snap === null) return held;
		if (copy && (WeakMapMethods.get(run.arraysMade, held) ?? 0) >= outerReadAt.start) return undefined;
		const version = versionAt(snap, held, outerReadAt.start);
		return version === CURRENT ? held : version;
	};
	/**
	 * The content a node of an outer run's own tree (one that run got when it changed its tree, see
	 * `Slothlet#_runTreeSnapshot`) had when this run started on that run: null while it is as it was then, undefined for a
	 * node of no outer run's tree.
	 * @param {*} node - The node, as the view reads through it.
	 * @returns {object|null|undefined} The content.
	 */
	const outerTreeVersion = (node) => {
		if (snap === null || snap.parent === null) return undefined;
		const wrapper = nodeWrapperOf(node);
		const epoch = wrapper === null ? 0 : (wrapper.____slothletInternal.epoch ?? 0);
		if (epoch >= 0) return undefined;
		// A node a reload re-pointed is of no outer run's own tree, however its epoch reads (#1302).
		if (wrapper !== null && wrapper.____slothletInternal.repointed === true) return undefined;
		const owner = slothlet._runTreeSnapshot?.(epoch) ?? null;
		if (owner === null) return undefined;
		for (let at = snap; at.parent !== null; at = at.parent) {
			if (at.parent !== owner) continue;
			const held = versionAt(owner, wrapper, at.start);
			return held === CURRENT ? null : held;
		}
		return undefined;
	};
	/**
	 * The root of this run's own tree as a run opened in this one reads it now (see readThroughOuter): the members it
	 * held when that run started, when this run changed it since; null otherwise.
	 * @returns {object|null} The root's saved members.
	 */
	const ownRootAtOuterRead = () => {
		if (outerReadAt === null || outerReadAt.run !== run || snap === null) return null;
		const api = slothlet.api;
		if (api === null || api === undefined || (typeof api !== "object" && typeof api !== "function")) return null;
		const held = versionAt(snap, api, outerReadAt.start);
		return held === CURRENT ? null : held;
	};
	const keyOf = (parts) => ArrayMethods.join(parts, RUN_PATH_SEPARATOR);
	/**
	 * What a view of the node at a path stands for, the same for every view of it whoever read it: the node's wrapper,
	 * or what the view reads through when that is no node (an object the run wrote, a namespace only the run wrote).
	 * @param {*} real - What the view reads through.
	 * @returns {*} The node.
	 */
	// The node a view of it answers for, unwrapped from the views it is read through: the same node whatever view of
	// it answers, so a closing one view made is answered by every view of the node (#1601).
	const nodeOfView = (real) => {
		if (real === undefined) return run;
		let at = real;
		while ((typeof at === "object" || typeof at === "function") && at !== null && WeakMapMethods.has(RUN_VIEW_REALS, at))
			at = WeakMapMethods.get(RUN_VIEW_REALS, at);
		return nodeWrapperOf(at) ?? at;
	};
	/**
	 * The view that closed the node at a path in the run, when the run closed that node there: every view of the node
	 * reads it closed as that view holds it (a run opened in this one, as of its own start). A node the run put at the
	 * path after it closed another is not closed by that.
	 * @param {string} key - The path key.
	 * @param {*} real - What a view of the node there reads through.
	 * @returns {object|Function|undefined} The view.
	 */
	const closedAt = (key, real) => {
		const closes = outerHeld(run.closes);
		const held = closes === undefined ? undefined : MapMethods.get(closes, key);
		return held !== undefined && held.node === nodeOfView(real) ? held.view : undefined;
	};
	/**
	 * The module id of the module whose code makes the change, as the write layers hold it: null for the host.
	 * @returns {string|null} The module id, or null.
	 */
	const writerOf = () => {
		const wrapper = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper ?? null;
		const id = wrapper?.____slothletInternal?.moduleID;
		return typeof id === "string" && id.length !== 0 ? id : null;
	};
	/**
	 * Keep a change the run made, as the member's resolved layer: what stands for the member when the change is
	 * made — this run's layer for it, else what stands one level out (see {@link standsFor}) — takes the change the
	 * way `resolveDescriptor` applies it, and the answer is what the record holds for the key from then on. No
	 * earlier change is kept or replayed to read it (see `recordDescriptorOf`), and the ordered log keeps the change
	 * as it was made, for the tree the run gets later (see `carryRunWrites`).
	 * @param {string[]} parts - The path of the node changed.
	 * @param {string|symbol} prop - The member.
	 * @param {object} change - The change as the node's trap handed it.
	 * @param {function((string|symbol)): (object|null)} stand - Answers what stands for a member of the container
	 *   beneath the run's record (see `standsFor` in `makeView`).
	 * @returns {boolean} Whether the change took.
	 */
	const keep = (parts, prop, change, stand) => {
		// What the change's path names beyond this view: a change `setOwnedProperty` sinks carries the path it
		// names, and the record keeps it at the container that path reaches, under its own last segment. Null when
		// the change lands on this view's own member, whose name is the key it was given as.
		const beyond = change.parts !== undefined && change.parts.length > parts.length ? listCopy(change.parts, parts.length) : null;
		// Whether the change names a member below the container it lands on (an assignment whose name was a path):
		// next keeps such a change as it is handed it, asking nothing beneath and refusing nothing.
		const carried = beyond !== null && change.parts.length > parts.length + 1;
		if (change.parts) {
			parts = listCopy(change.parts, 0, change.parts.length - 1);
			prop = change.parts[change.parts.length - 1];
		}
		const key = keyOf(parts);
		let members = MapMethods.get(run.writes, key);
		if (members === undefined) {
			members = new Map();
			MapMethods.set(run.writes, key, members);
		}
		const before = MapMethods.get(members, prop);
		// What stands for the member when the change is applied, asked once: the layer this run holds already, else
		// what stands one level out (see `standsFor`). It decides the change the resolver applies, and whether the
		// member the layer leaves is fixed by what stood beneath it. A change that names a member below the container
		// it lands on asks none of that: next keeps it whatever stands at the member it names (#1601).
		const standing = carried
			? null
			: before !== undefined
				? before.descriptor
				: stand === undefined
					? null
					: beyond === null
						? stand(prop)
						: // What stands at the container's member: the container the change lands on, under the
							// member's own last name there.
							stand(prop, parts);
		const resolved = carried ? resolveDescriptor(() => null, change) : resolveDescriptor(() => standing, change);
		if (resolved === REFUSED) return false; // A run opened in this one reads what this one had written when it opened: what it held here is kept first.
		if (snap !== null) beforeChange(snap, members, shallowCopy);
		listPush(run.log, { __proto__: null, ...change, parts, prop, tick: ++RUN_CHANGE_TICK });
		// An assignment a setter ran for keeps nothing: the member stands as it is. A setter the view runs (see
		// `runSetter`) hands nothing here, so only a write made on the instance already says it ran (`ran`, see
		// `makeChange`). An assignment over an accessor that ran none is the run's own data.
		const overAccessor = change.op === "set" && resolved !== null && !("value" in resolved);
		const stands = overAccessor && change.ran === true;
		if (!stands) {
			// What the member the layer leaves holds its fixedness from, when it is fixed (`configurable: false`): a
			// definition of the run's own naming it so (`named`), or the member that stood beneath a change that named
			// none (`beneath`) — the view then holds it on the shell, the target the invariants are checked against, and
			// answers it as the record holds it (#1601). A member nothing stood for when the
			// change was made takes the defaults a new member takes, which the change named none of: the member is the
			// run's own new one, and it reports configurable like every member the record holds does — a definition that
			// would loosen it is refused all the same. The layer before the change keeps the member's origin: a write
			// over it leaves the member as the run's own change made it, whichever of the two that was.
			const pin =
				change.op === "define" && change.descriptor !== null && change.descriptor.configurable === false
					? "named"
					: before !== undefined
						? before.pin
						: standing !== null && standing.configurable === false
							? "beneath"
							: null;
			MapMethods.set(members, prop, {
				__proto__: null,
				seq: ++RUN_CHANGE_TICK,
				write: true,
				writer: writerOf(),
				on: null,
				// A member the run holds as a module's creation stays that module's when it is written again (#1736).
				created:
					change.created ||
					(change.op !== "delete" && before !== undefined && before.descriptor !== null && before.created
						? before.created
						: change.created),
				descriptor: overAccessor
					? {
							__proto__: null,
							value: change.value,
							writable: true,
							enumerable: resolved.enumerable,
							configurable: resolved.configurable
						}
					: resolved,
				pin
			});
			for (let index = 0; index < parts.length; index++) {
				const above = keyOf(listCopy(parts, 0, index));
				let names = MapMethods.get(run.below, above);
				if (names === undefined) {
					names = new Set();
					MapMethods.set(run.below, above, names);
				}
				SetMethods.add(names, parts[index]);
			}
		}
		const value = change.op === "define" ? change.descriptor.value : change.value;
		if (value !== null && (typeof value === "object" || typeof value === "function")) WeakSetMethods.add(run.local, value);
		return true;
	};
	/**
	 * The store of the code running now, for the writers a write through the root is made as.
	 * @returns {object|null} The store.
	 */
	const runningStore = () =>
		slothlet.contextManager?.tryGetContext?.(slothlet.instanceID) ?? slothlet.contextManager?.tryGetContext?.() ?? null;

	/**
	 * The view of the node at `parts` that reads through `real`.
	 * @param {string[]} parts - The node's path.
	 * @param {*} real - What the view reads through: the reader's node, an outer run's view, or undefined for a
	 *   namespace only the run wrote.
	 * @param {boolean} local - Whether the node is one the run wrote (or lies below one).
	 * @param {boolean} [host=false] - Whether the view is one the host reached through `api` (#936), not through `self`.
	 * @returns {object|Function} The view.
	 */
	const viewAt = (parts, real, local, host = false) => {
		const key = keyOf(parts);
		const readingNow = () => slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper ?? NO_READER;
		// A node the run closed reads as the view that closed it holds it (#1133).
		const shut = closedAt(key, real);
		if (shut !== undefined) return shut;
		const views = host ? run.hostViews : run.views;
		const synthetic = host ? run.hostSynthetic : run.synthetic;
		if (real === undefined) {
			const made = MapMethods.get(synthetic, key);
			if (made !== undefined) return made;
		} else {
			const byReal = MapMethods.get(views, key);
			const made = byReal === undefined ? undefined : WeakMapMethods.get(byReal, real);
			if (made !== undefined) return made;
			// A node standing for the object a node of the run's reads stood for, at the same path (the instance replaced the
			// member since): the same object, so the same view.
			// The reader's own view: each reader reads through nodes of its own, so a view is never shared between readers.
			// A node of a tree the run built of its own holds what the run did to it: it is never the view of another node.
			const ownWrapper = nodeWrapperOf(real);
			const source = ownWrapper !== null && ownWrapper !== undefined && inRunTree(ownWrapper) ? undefined : nodeSource(real);
			const known = source === undefined ? undefined : WeakMapMethods.get(sourceViewsAt(views, key, source), readingNow());
			if (known !== undefined) return known;
		}
		const view = makeView(parts, real, local, host);
		if (real === undefined) MapMethods.set(synthetic, key, view);
		else {
			let byReal = MapMethods.get(views, key);
			if (byReal === undefined) {
				byReal = new WeakMap();
				MapMethods.set(views, key, byReal);
			}
			WeakMapMethods.set(byReal, real, view);
			// A node of the run's own tree is not stored under its source either: another node never reads it back.
			const ownWrapper = nodeWrapperOf(real);
			const source = ownWrapper !== null && ownWrapper !== undefined && inRunTree(ownWrapper) ? undefined : nodeSource(real);
			if (source !== undefined) WeakMapMethods.set(sourceViewsAt(views, key, source), readingNow(), view);
		}
		return view;
	};
	/**
	 * The run's view a node already has at a path or at one above it, when the reader came through it (#1304): a member
	 * holding the node itself (a file's default exported beside a named alias of it) or a node above it (a back-reference
	 * to its parent) answers the view the reader came through, as plain JS answers the same object both ways, so a write
	 * through the member lands on that node. Undefined when no view on the path stands for the node: a node held at
	 * another path keeps its own view there.
	 * @param {string[]} parts - The path the member is read at, without the member.
	 * @param {*} node - The node the member holds.
	 * @param {boolean} host - Whether the host reads through the views (see {@link viewAt}).
	 * @returns {object|Function|undefined} The view.
	 */
	const viewOnPath = (parts, node, host) => {
		const views = host ? run.hostViews : run.views;
		const keys = [""];
		for (let index = 0; index < parts.length; index++)
			listPush(keys, index === 0 ? String(parts[0]) : `${keys[index]}${RUN_PATH_SEPARATOR}${String(parts[index])}`);
		for (let length = parts.length; length >= 0; length--) {
			const byReal = MapMethods.get(views, keys[length]);
			if (byReal !== undefined && WeakMapMethods.has(byReal, node)) return viewAt(copyList(parts, 0, length), node, false, host);
		}
		return undefined;
	};

	/**
	 * Make a view (see {@link viewAt}).
	 * @param {string[]} parts - The node's path.
	 * @param {*} real - What it reads through.
	 * @param {boolean} local - Whether the node is the run's own.
	 * @param {boolean} [host=false] - Whether the host reached the view through `api` (see {@link viewAt}).
	 * @returns {object|Function} The view.
	 */
	const makeView = (parts, real, local, host = false) => {
		const key = keyOf(parts);
		// A view under a key the run borrows (#936) reads as a view of a run with no tree of its own does.
		const borrowedHere = () => parts.length !== 0 && keyBorrowed(slothlet, run, parts[0]);
		const viewForked = () => run.forked && !borrowedHere();
		const atRoot = parts.length === 0 && real === parentSelf;
		const atInstanceRoot = atRoot && !WeakMapMethods.has(RUN_OF_VIEW, parentSelf);
		// Whether `described` is an accessor of the root this view answers: its halves are decided for whoever it is
		// described to (see rootReaderDescriptor), so no reader is handed what another was.
		const rootAccessor = (prop, described) =>
			atRoot && described !== undefined && !("value" in described) && !SetMethods.has(RUN_FRAMEWORK_ROOTS, prop);
		// What the shell takes for a member: while the permission system is on, a root accessor with its halves stood in
		// (see rootStoodInDescriptor), since every reader of the view is answered what the shell holds once it is fixed there.
		const shellHeld = (prop, described) =>
			slothlet.handlers?.permissionManager?.isEnabled() && rootAccessor(prop, described)
				? stoodInDescriptor(slothlet, prop, described)
				: described;
		const callable = typeof real === "function";
		// A view of an array is an array, as the node it reads through is: its target is one.
		const arrayView = !callable && Arrays.isArray(real);
		const shell = runViewShell(callable ? FunctionMethods.bind(function () {}) : arrayView ? [] : {}, real ?? {});
		// The framework's own inspect member the shell starts with (see runViewShell): what a closing drops, unless the
		// closing took the value's own over it (#1166).
		const frameworkInspect = Reflect.getOwnPropertyDescriptor(shell, INSPECT_KEY)?.value;
		const own = (prop, at = key) => {
			// A dotted name answers as the key it is: a dot means a path only for an assignment that goes through
			// `setOwnedProperty`, and a change to a member named with a dot is kept at the container the change was
			// made on, under the name as it was given (#1601).
			// A run opened in this one reads what this one had written when it opened (see readThroughOuter).
			const members = outerHeld(MapMethods.get(run.writes, at));
			return members === undefined ? undefined : MapMethods.get(members, prop);
		};
		/**
		 * What the accessor the view's node adopted at a member held when the run started (see accessorAtStart).
		 * @param {string|symbol} prop - The member.
		 * @returns {{answer: *}|null} The answer, or null when the node adopted none there or nothing was saved.
		 */
		const heldAtStart = (prop) => {
			const node = atInstanceRoot || real === undefined || real === null ? null : nodeWrapperOf(instanceNodeOf(real));
			if (node === null || !moduleAdopts(node, prop)) return null;
			return accessorAtStart(node, prop, snap, nodeVersion(node.____slothletInternal.proxy ?? node, snap));
		};
		/**
		 * The accessor a run started with at a member of the view's node, in the form `runViewAccessor` takes.
		 * @param {string|symbol} prop - The member.
		 * @returns {{wrapper: object, get?: Function, set?: Function}|null} The accessor, or null.
		 */
		const startedAccessor = (prop) => {
			const held = heldAtStart(prop)?.answer?.descriptor;
			return held === undefined ? null : { wrapper: nodeWrapperOf(instanceNodeOf(real)), get: held.get, set: held.set };
		};
		/**
		 * The accessor that answers for one of the node's: the one the decision names when the module's object holds another.
		 * @param {{wrapper: object, get?: Function, set?: Function}} accessor - The node's accessor.
		 * @param {object|null} decision - What `moduleWriteDecision` answered for it.
		 * @returns {{wrapper: object, get?: Function, set?: Function}} The accessor.
		 */
		const decided = (accessor, decision) =>
			decision?.replaced ? { wrapper: accessor.wrapper, get: decision.get, set: decision.set } : accessor;
		const below = (prop) => {
			const names = typeof prop === "string" ? MapMethods.get(run.below, key) : undefined;
			return names !== undefined && SetMethods.has(names, prop);
		};
		/**
		 * The member as it stands beneath the run's record: what the view this one reads through reports for one of
		 * an outer run's, else what the run's own sources hold as of its start — the root's members then, the
		 * node's saved version's, or what the node holds now. Null when no source holds the member.
		 * @param {string|symbol} prop - The member.
		 * @returns {object|null} The descriptor.
		 */
		const descriptorBeneathRecord = (prop) => {
			// A dotted name answers as the key it is: a dot means a path only for an assignment that goes through
			// `setOwnedProperty`, and a change to a member named with a dot is kept at the container the change was
			// made on, under the name as it was given (#1601).
			if (arrayView) {
				const copy = arrayCopy();
				if (copyAnswers(copy, prop)) {
					const held = Reflect.getOwnPropertyDescriptor(copy, prop);
					return held === undefined ? null : { __proto__: null, ...held };
				}
			}
			if (!forked()) {
				const atStart = rootMember(prop) ? rootVersion() : null;
				if (atStart !== null) {
					const held = Reflect.getOwnPropertyDescriptor(atStart, prop);
					if (held === undefined) return null;
					return { __proto__: null, ...held };
				}
				const version = snapshotOf();
				if (version !== null) {
					const held = MapMethods.get(version.members, prop);
					if (held === undefined) return null;
					if (held.accessor !== undefined)
						return {
							__proto__: null,
							get: held.accessor.get,
							set: held.accessor.set,
							enumerable: held.accessor.enumerable,
							configurable: held.accessor.configurable !== false
						};
					if (held.live) return Reflect.getOwnPropertyDescriptor(real, prop) ?? null;
					return {
						__proto__: null,
						value: held.value,
						writable: held.writable,
						enumerable: held.enumerable,
						configurable: held.configurable !== false
					};
				}
			}
			const node = forked() ? current() : real;
			if (node === undefined || node === null) return null;
			const described = WeakMapMethods.has(RUN_OF_VIEW, node)
				? readThroughOuter(() => Reflect.getOwnPropertyDescriptor(node, prop))
				: Reflect.getOwnPropertyDescriptor(node, prop);
			return described ?? null;
		};
		/**
		 * What stands for the member as the run's writes are decided on it: this run's resolved layer for it when the
		 * record holds one (see `keep`), else what stands one level out — the member as the view this one reads
		 * through reports it, which answers the outer run's own record the same way — and so on down to what the
		 * run's own sources hold ({@link descriptorBeneathRecord}). An outer run's layer never overrides this run's:
		 * the innermost entry for the key is the one that answers (#1601).
		 * @param {string|symbol} prop - The member.
		 * @returns {object|null} The descriptor; null when no member stands.
		 */
		const standsFor = (prop) => {
			const layer = own(prop);
			if (layer !== undefined) return layer.descriptor;
			// A member the shell holds fixed stands as the shell holds it: the view reports it so, and the member's
			// own sources answer it configurable where the node's version records hold every member they keep so
			// (#1601). Its value is the one the view reads now, as the view answers a fixed writable member's.
			const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
			if (fixed !== undefined && !fixed.configurable)
				return "value" in fixed ? { __proto__: null, ...fixed, value: readMember(prop, view) } : { __proto__: null, ...fixed };
			return descriptorBeneathRecord(prop);
		};
		/**
		 * The member as the run's record leaves it (see `keep`): the resolved layer the run's change for it holds —
		 * the member as that change left it, with its own attributes and value, or null for one the change removed.
		 * No earlier change is replayed to read it: the layer was resolved when it was recorded.
		 * @param {string|symbol} prop - The member.
		 * @returns {object|null|undefined} The descriptor; null when the record leaves the member absent, and
		 *   undefined when the record has nothing for it, the member's own sources deciding then.
		 */
		const recordDescriptorOf = (prop, at = key) => {
			const layer = own(prop, at);
			return layer === undefined ? undefined : layer.descriptor;
		};
		/**
		 * What the run's own record holds a member of this view with, for a write through it (#1493): the member as
		 * the record's resolved layer for it stands (see {@link recordDescriptorOf}). True when the member takes a
		 * write — a definition with `writable: true`, a value the run set, or a removal the run made (the member is
		 * gone, so an assignment makes it anew) — false when it refuses one — a definition read-only, or as an
		 * accessor with no setter — and undefined when the record has nothing for the member, the node (or the
		 * instance's root) deciding then as it does outside a run.
		 * @param {string|symbol} prop - The member.
		 * @returns {boolean|undefined} Whether the record holds the member writable.
		 */
		const recordWritableOf = (prop, at = key) => {
			const recorded = recordDescriptorOf(prop, at);
			if (recorded === undefined) return undefined;
			if (recorded === null) return true;
			return "value" in recorded ? recorded.writable === true : recorded.set !== undefined;
		};
		/**
		 * Whether the member the run's record holds for the write is its data, or one a removal of the run's left
		 * gone (see {@link recordWritableOf}): an assignment to it changes the value and stays in the run that made
		 * it, and the member's own accessor answers nothing for it (#1601). Undefined when the record holds an
		 * accessor, whose setter runs, or nothing for the member.
		 * @param {string|symbol} prop - The member.
		 * @returns {boolean|undefined} Whether the record holds it as data.
		 */
		const recordDataOf = (prop, at = key) => {
			const layer = own(prop, at);
			if (layer === undefined) return undefined;
			return layer.descriptor === null || "value" in layer.descriptor;
		};
		/**
		 * What decides a write of a member through this view (#1493): what the run's own record holds the member
		 * with — or, for a write an inner run's view passes on through this one (see `delegatedRunSink`), what the
		 * record keeping the write holds it with, which the run that made the write already decided on its own
		 * record. A decision carrying "nothing for the member" is replaced with this run's own answer, so every run
		 * the write passes through answers with its own entry and only one with none for the key passes the question
		 * on (#1601). See {@link recordWritableOf}.
		 * @param {string|symbol} prop - The member.
		 * @returns {boolean|undefined} Whether the record holds the member writable.
		 */
		const writeDecisionOf = (prop, at = key) => {
			if (delegatedRunRecord !== null && delegatedRunRecord.decided !== undefined) return delegatedRunRecord.decided;
			return recordWritableOf(prop, at);
		};
		/**
		 * Whether the member the record keeping a forwarded write holds for it is its data (see {@link writeDecisionOf}
		 * and `recordDataOf`): a write an inner run decided answers with that run's own answer — the deciding record
		 * holds the member as data, or as an accessor whose setter runs — so this run answers nothing of its own. A
		 * write this run decided itself answers with this run's record (see {@link recordDataOf}).
		 * @param {string|symbol} prop - The member.
		 * @returns {boolean|undefined} Whether the deciding record holds it as data.
		 */
		const delegatedRecordDataOf = (prop, at = key) => {
			if (delegatedRunRecord !== null && delegatedRunRecord.decided !== undefined) return delegatedRunRecord.data;
			return recordDataOf(prop, at);
		};
		let syncing = false;
		/**
		 * Give this view what the view that closed the node holds (see closedAt): its members, prototype and closing.
		 * @param {object|Function} other - The view that closed the node.
		 * @returns {void}
		 */
		const syncShell = (other) => {
			syncing = true;
			try {
				const keys = Reflect.ownKeys(other);
				const held = setFrom(keys);
				for (let index = 0, mine = Reflect.ownKeys(shell); index < mine.length; index++)
					if (!SetMethods.has(held, mine[index])) Reflect.deleteProperty(shell, mine[index]);
				for (let index = 0; index < keys.length; index++) {
					const described = Reflect.getOwnPropertyDescriptor(other, keys[index]);
					if (described === undefined) continue;
					Reflect.defineProperty(shell, keys[index], shellHalves(nodeWrapperOf(real), keys[index], { __proto__: null, ...described }));
				}
				if (Reflect.isExtensible(shell)) Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(other));
				Reflect.preventExtensions(shell);
			} finally {
				syncing = false;
			}
		};
		/**
		 * Give this view what the node of the run's tree holds, once that node is closed: its members as the view hands
		 * them out, with the attributes the node gives them, its prototype and its closing.
		 * @param {object|Function} node - The node.
		 * @returns {void}
		 */
		const mirrorNode = (node) => {
			syncing = true;
			try {
				const keys = Reflect.ownKeys(node);
				const held = setFrom(keys);
				for (let index = 0, mine = Reflect.ownKeys(shell); index < mine.length; index++)
					if (!SetMethods.has(held, mine[index])) Reflect.deleteProperty(shell, mine[index]);
				for (let index = 0; index < keys.length; index++) {
					const described = Reflect.getOwnPropertyDescriptor(node, keys[index]);
					if (described === undefined) continue;
					const given = { __proto__: null, ...described };
					if ("value" in given) given.value = forkedHandOut(keys[index], given.value);
					Reflect.defineProperty(shell, keys[index], shellHalves(nodeWrapperOf(real), keys[index], given));
				}
				if (Reflect.isExtensible(shell)) {
					Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(view));
					Reflect.preventExtensions(shell);
				}
			} finally {
				syncing = false;
			}
		};
		/**
		 * The descriptor a member of the content takes on the shell its closing closes (#1166): the attributes the content
		 * holds it with as of the run's start — its saved version's, when the instance changed the node since, else the
		 * content's own, read the way captureNode reads it (a node fronting a module's own object holds what the object
		 * holds, else what its value holds) so the node's own members — its inspect hook among them — are no member of
		 * the value's — with the value as the view hands it out, and an accessor's halves as the content holds them.
		 * Undefined when the view does not answer the member from the content.
		 * @param {string|symbol} prop - The member.
		 * @returns {object|undefined} The descriptor.
		 */
		const contentDescriptorOf = (prop) => {
			const handed = (described) => {
				if (described === undefined) return undefined;
				if (!("value" in described)) return { __proto__: null, ...described };
				// A member the view reads as itself (a symbol's) takes the value the content holds; a data member takes
				// the value as the view hands it out.
				return { __proto__: null, ...described, value: typeof prop === "symbol" ? described.value : readMember(prop, view) };
			};
			const version = snapshotOf();
			if (version !== null) {
				const held = MapMethods.get(version.members, prop);
				if (held === undefined) return undefined;
				if (held.accessor !== undefined)
					return contentHalves(nodeWrapperOf(real), {
						__proto__: null,
						get: held.accessor.get,
						set: held.accessor.set,
						enumerable: held.accessor.enumerable,
						configurable: held.accessor.configurable !== false
					});
				if (held.live) return handed(Reflect.getOwnPropertyDescriptor(real, prop));
				return {
					__proto__: null,
					value: readMember(prop, view),
					writable: held.writable,
					enumerable: held.enumerable,
					configurable: held.configurable !== false
				};
			}
			// Unchanged since the run started: the content now is what it held then. A node of the instance's takes the
			// closing its content stands in (a node closed over a frozen, sealed or non-extensible object), and one
			// fronting a module's own object follows the object's.
			const wrapper = nodeWrapperOf(real);
			if (wrapper === null) return handed(Reflect.getOwnPropertyDescriptor(real, prop));
			const object = moduleObjectOf(wrapper, prop);
			if (object !== null) {
				return handed(contentHalves(wrapper, Reflect.getOwnPropertyDescriptor(object, prop)));
			}
			const impl = wrapper.____slothletInternal.impl;
			if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return undefined;
			// A module's own Proxy answers for itself: its members are read live, as captureNode leaves them.
			if (util.types.isProxy(impl) && !isCompositionLayer(impl)) return handed(Reflect.getOwnPropertyDescriptor(real, prop));
			// A node that holds its members as children of its own (a folder's) keeps them on the node, which answers
			// for the attributes its closing gave them.
			const held = Reflect.getOwnPropertyDescriptor(layerUnderlying(impl), prop);
			const given = handed(held === undefined ? Reflect.getOwnPropertyDescriptor(real, prop) : contentHalves(wrapper, held));
			// A member the host closed on the node itself (a callable node's length, name, prototype, a member of its
			// own) is fixed there, though the content under it was never closed: it takes the attributes the node holds
			// it with and keeps the value the content gives.
			if (held !== undefined && given !== undefined) {
				const fixed = Reflect.getOwnPropertyDescriptor(real, prop);
				if (fixed !== undefined && fixed.configurable === false) {
					given.configurable = false;
					if ("value" in given && "value" in fixed) given.writable = fixed.writable;
				}
			}
			return given;
		};
		/**
		 * Whether the run holds `prop` itself: a member it wrote, a namespace below it, its copy of an array's.
		 * @param {string|symbol} prop - The member.
		 * @returns {boolean} True when the run holds it.
		 */
		const runHeld = (prop) => own(prop) !== undefined || below(prop) || (arrayView && copyAnswers(arrayCopy(), prop));
		/**
		 * The descriptor a member takes on the shell a closing fixes it on (#1166): a member the content holds with the
		 * attributes the content gives it (see {@link contentDescriptorOf}), one the run holds (see {@link runHeld}) as
		 * the view reports it, changeable as the run holds it. Undefined when the view's own answer is the one to take.
		 * @param {string|symbol} prop - The member.
		 * @returns {object|undefined} The descriptor, or undefined for the view's answer.
		 */
		const memberForShell = (prop) => (runHeld(prop) ? undefined : contentDescriptorOf(prop));
		/**
		 * Drop the framework's own inspect member (see runViewShell), so a closed shell holds nothing the plain value
		 * does not and the keys a closed view reports are the value's own. One the value holds itself — which the
		 * closing took from the content over the framework's — stays (#1166).
		 * @returns {void}
		 */
		const dropInspectKey = () => {
			const held = Reflect.getOwnPropertyDescriptor(shell, INSPECT_KEY);
			if (held !== undefined && held.value !== frameworkInspect) return;
			Reflect.deleteProperty(shell, INSPECT_KEY);
		};
		/**
		 * Close the view the way the content it reads stands (#1166): the members the view answers are fixed on the shell
		 * (see {@link memberForShell}), with the content's prototype, and the shell takes the closing. A view of a value
		 * the instance closed before the run then answers closed, as a read of the value outside the run does, and a
		 * change the run makes through it is held to the rules the content's closing stands for (see `change`). The node
		 * stays as it is: the closing is the content's, not one the run made, and nothing is kept for the tree the run may
		 * get later.
		 * @returns {void}
		 */
		const closeContent = () => {
			syncing = true;
			try {
				if (arrayView) shell.length = Reflect.get(view, "length");
				const keys = Reflect.ownKeys(view);
				for (let index = 0; index < keys.length; index++) {
					const held = memberForShell(keys[index]);
					if (held !== undefined) {
						Reflect.defineProperty(shell, keys[index], shellHalves(nodeWrapperOf(real), keys[index], held));
						continue;
					}
					// A member neither the content's sources nor the run's answer is none of the value's when it is the
					// framework's own (the node's inspect hook among them): the closed shell holds nothing the plain value
					// does not (#1166).
					if (!runHeld(keys[index]) && (keys[index] === INSPECT_KEY || isFrameworkReservedKey(keys[index]))) continue;
					const described = Reflect.getOwnPropertyDescriptor(view, keys[index]);
					if (described !== undefined) Reflect.defineProperty(shell, keys[index], shellHalves(nodeWrapperOf(real), keys[index], described));
				}
				Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(view));
			} finally {
				syncing = false;
			}
			dropInspectKey();
			Reflect.preventExtensions(shell);
		};
		/**
		 * Whether the content the view reads stood closed as of the run's start (#1166): a node of the instance's whose
		 * saved version holds it closed, or one the instance has not changed since, which stands closed now as it did then
		 * — a node the instance closed after the run started does not close it, for the run reads it as it was then. A node
		 * the run wrote, the root and a stand-in for a node not loaded yet answer open; an outer run's view answers as it does. Asked once:
		 * the answer at a run's start does not change (a closing cannot be taken back, and a version the instance saves
		 * later holds the state the live read saw).
		 * @returns {boolean} True when the content stood closed.
		 */
		const contentClosed = () => {
			if (contentShut !== null) return contentShut;
			if (local || real === undefined || real === null || atInstanceRoot || viewForked() || isLazyStandIn(unwrapSelfView(real)))
				return false;
			// An outer run's view answers closed once it does, as the node stood when this run opened on it.
			if (WeakMapMethods.has(RUN_OF_VIEW, real)) return (contentShut = !Reflect.isExtensible(real));
			const version = snapshotOf();
			if (version !== null) return (contentShut = version.extensible === false);
			// Unchanged since the run started: the content now is what it held then. A node of the instance's takes the
			// closing its content stands in (a node closed over a frozen, sealed or non-extensible object), and one fronting
			// a module's own object follows the object's.
			const wrapper = nodeWrapperOf(real);
			if (wrapper === null) return false;
			const object = moduleObjectOf(wrapper);
			return (contentShut = !(nodeOpen(wrapper) && (object === null || Reflect.isExtensible(object))));
		};
		/** Whether the content the view reads stood closed, asked once (see {@link contentClosed}). @type {boolean|null} */
		let contentShut = null;
		/**
		 * Whether the view is closed: closed itself, or another view of the node closed it in the run (a view read before
		 * that, by whoever read it), which this one then answers as; once the run has a tree of its own, whether that
		 * tree's node is closed, which the view then answers as (#1133); or the content it reads stood closed as of the
		 * run's start, which the view answers as its own closing (#1166).
		 * @returns {boolean} True when closed.
		 */
		const closed = () => {
			if (syncing) return false;
			if (forked()) {
				const node = treeNode();
				if (node !== null && !Reflect.isExtensible(node)) mirrorNode(node);
			} else {
				const other = closedAt(key, real);
				if (other !== undefined && other !== view) syncShell(other);
				if (Reflect.isExtensible(shell) && contentClosed()) closeContent();
			}
			return !Reflect.isExtensible(shell);
		};
		/**
		 * Whether the run closed the view's node: this view's own closing, or another view's of the node, which this one
		 * answers as (see closed). The content's closing is not the run's (#1166).
		 * @returns {boolean} True when the run closed it.
		 */
		const shutByRun = () => closedAt(key, real) !== undefined;
		// The run's own copy of the array, once the run changed it: every view of the node at this path reads it.
		const arrayCopy = () => (arrayView ? outerHeld(MapMethods.get(run.arrays, key), true) : undefined);
		// Whether the run's copy of the array answers for `prop`: its elements and `length`, and any member it holds.
		const copyAnswers = (copy, prop) => copy !== undefined && (Objects.hasOwn(copy, prop) || isArrayIndexKey(prop));
		/**
		 * The run's copy of the array, made from what the view reads now on the run's first change to it.
		 * @returns {Array<*>} The copy.
		 */
		const takeArrayCopy = () => {
			let copy = MapMethods.get(run.arrays, key);
			if (copy === undefined) {
				copy = [];
				// Copied from what the run reads: the array as of the run's start, when the instance changed it since.
				const version = snapshotOf();
				const heldAt = (name) => {
					const held = version === null ? undefined : MapMethods.get(version.members, name);
					return held === undefined || held.live ? undefined : held;
				};
				const length = heldAt("length")?.value ?? Reflect.get(real, "length");
				for (let index = 0; index < length; index++) {
					const name = String(index);
					const held = heldAt(name);
					if (held !== undefined) {
						// An element that is a node checks its own reads and calls.
						const element = snapshotValue(held.value);
						copy[index] = isApiNode(unwrapSelfView(element)) ? element : savedMember(name, element);
					} else if (version === null && Reflect.getOwnPropertyDescriptor(real, name) !== undefined) copy[index] = Reflect.get(real, name);
				}
				copy.length = length;
				MapMethods.set(run.arrays, key, copy);
				if (snap !== null) WeakMapMethods.set(run.arraysMade, copy, snap.clock);
			}
			return copy;
		};
		// What the view reads through once the run has a tree of its own: a node read before still answers for the
		// run's tree (phase 4 forwards it there); a namespace only the run wrote is found in that tree by its path.
		const current = () => {
			// What an outer run's view stands for is that run's, not this run's: once this run has a tree of its own it
			// reads its own tree at the path (#1277).
			if (real !== undefined && !(run.forked && WeakMapMethods.has(RUN_OF_VIEW, real))) return real;
			// The run's tree, read as the run's views read it, also when the host calls through the view.
			return asOwnRun(record, () => {
				let node = slothlet.boundApi;
				for (let index = 0; index < parts.length && node !== null && node !== undefined; index++) node = node[parts[index]];
				return node;
			});
		};
		const forked = () => viewForked() && delegatedRunSink === null;
		/**
		 * The node at the view's path in the run's own tree, read there whatever the view reads through (a node read
		 * before the run had that tree is the instance's): what a closing through the view closes once the run has a tree
		 * of its own. The root keeps its own way (the run's view of it closes alone), so it has none.
		 * @returns {object|Function|null} The node.
		 */
		const treeNode = () => {
			if (parts.length === 0) return null;
			const node = asRunView(() => {
				let at = slothlet.boundApi;
				for (let index = 0; index < parts.length && at !== null && at !== undefined; index++) at = at[parts[index]];
				return at;
			});
			return node !== null && (typeof node === "object" || typeof node === "function") ? node : null;
		};
		/**
		 * The node the view answers through where the snapshot does not answer: a call, `new`, a function's own members. A
		 * reload outside the run gives a function's node the new function, and the tree the run then reads holds another node
		 * there with the function of the start: that one answers, as the view's reads answer the start. Any other node answers
		 * for itself.
		 * @returns {*} The node.
		 */
		const nodeAtStart = () => {
			if (forked()) return current();
			if (!callable || real === undefined || snap === null || viewForked() || WeakMapMethods.has(RUN_OF_VIEW, real)) return real;
			const wrapper = nodeWrapperOf(real);
			// A node made to stand for what the run held calls the node the instance has at the path: whether that one changed is
			// what its own version says.
			const standsIn = wrapper?.____slothletInternal?.heldNode === true;
			const first = standsIn ? (snap.root ?? startRoot) : null;
			if ((standsIn ? first && nodeVersion(nodeInTree(first, parts), snap) : snapshotOf()) === null) return real;
			const root = asOwnRun(record, () => slothlet.api);
			if (root === null || root === undefined) return real;
			const held = nodeInTree(root, parts);
			// Only a copy of the tree the run started on holds the start's function; a node put at the path since is no such node.
			const start = typeof held === "function" ? resolveWrapper(held) : null;
			return start !== null && start !== wrapper && (start.____slothletInternal.epoch ?? 0) < 0 ? held : real;
		};
		/**
		 * What awaiting the view over a stand-in settles with (see readMember): the stand-in's node loads, and the view's
		 * path is read again from the run's root.
		 * @param {function(*): *} [onFulfilled] - Called with the value.
		 * @param {function(*): *} [onRejected] - Called with the error.
		 * @returns {Promise<*>} The promise `then` makes.
		 */
		const standInThen = (onFulfilled, onRejected) => {
			// Only the node loads here: the member is read once, through the run's views, below.
			const loaded = loadStandIn(unwrapSelfView(real));
			// ownThen, not the patch: only the engine's own `then` registers the reaction, so it is not pinned
			// as a caller's registration. The read it makes is not gate-free: it walks the run's snapshot
			// through the run's views, whose get traps run the read gate (and may run code the snapshot
			// holds), as the same read through the view does; the awaiting caller keeps its own pinned
			// reactions on what this hands back.
			const read = ownThen(loaded, () => {
				let value = root;
				for (let index = 0; index < parts.length && value !== null && value !== undefined; index++) value = value[parts[index]];
				return value;
			});
			return PromiseMethods.then(read, onFulfilled, onRejected);
		};
		// The node's content as of the run's start, when the instance changed it since (see helpers/run-snapshot); null
		// while it is as it was, and for what the view does not read of the instance (a node the run wrote, the root, an
		// outer run's view, the run's own tree).
		const snapshotOf = () => {
			if (
				snap === null ||
				local ||
				real === undefined ||
				real === null ||
				atInstanceRoot ||
				viewForked() ||
				WeakMapMethods.has(RUN_OF_VIEW, real)
			)
				return null;
			// A node made to stand for what the run held reads the content it was made with, not a version of it.
			if (nodeWrapperOf(real)?.____slothletInternal?.heldNode === true) return null;
			// A node of an outer run's own tree reads as that run held it when this one started on it.
			const outer = outerTreeVersion(real);
			return outer !== undefined ? outer : nodeVersion(startNodeOf(real, snap), snap);
		};
		// What a saved member is handed out as: a node as `self` hands it to the reader.
		const snapshotValue = (value) => (isApiNode(value) ? selfView(value) : value);
		// An object the node held when the run started and the instance has replaced since, that is no node: read as the member
		// it was, under the rules of its path, as the node's own child read there is.
		const savedMember = (prop, value) => {
			if (host || value === null || (typeof value !== "object" && typeof value !== "function")) return value;
			const permissionManager = slothlet.handlers?.permissionManager;
			if (!permissionManager?.isEnabled()) return value;
			// A saved function is called at the path it stood at, under that path's rules, as the node's own child there is; so is
			// one an object saved holds, whether or not the reads of that object are checked.
			if (
				typeof value === "function" &&
				(isApiNode(unwrapSelfView(value)) || WeakMapMethods.has(RUN_OF_VIEW, value) || util.types.isProxy(value))
			)
				return value;
			// A node the instance dropped holds nothing to read: the content it held when the run started is what is held.
			const dropped = isApiNode(unwrapSelfView(value)) ? nodeWrapperOf(unwrapSelfView(value)) : null;
			let content = value;
			if (dropped !== null) content = snap === null ? null : droppedContent(run, dropped, snap);
			else if (isApiNode(value) || WeakMapMethods.has(RUN_OF_VIEW, value) || util.types.isProxy(value)) return value;
			else if (typeof value !== "function" && snap !== null && !snap.closed) content = rawContent(snap, value);
			// What makes the node: the one holding the member now, or at the root the dropped node itself, whose path is then set.
			const parent = atInstanceRoot ? dropped : nodeWrapperOf(real);
			if (content === null || parent === null || parent === undefined || typeof parent.___createChildWrapper !== "function") return value;
			// The node the content stood in, at the path it stood at, made once per run: what reads, writes and identity the run
			// has of it come from the same machinery as any other node of its tree.
			let ofRun = WeakMapMethods.get(HELD_NODES, run);
			if (ofRun === undefined) {
				ofRun = new WeakMap();
				WeakMapMethods.set(HELD_NODES, run, ofRun);
			}
			let byPath = WeakMapMethods.get(ofRun, content);
			if (byPath === undefined) {
				byPath = new Map();
				WeakMapMethods.set(ofRun, content, byPath);
			}
			const at = keyOf(concatLists(parts, [String(prop)]));
			let node = MapMethods.get(byPath, at);
			if (node === undefined) {
				// A node standing for what the run held is no new member: it emits no event and registers no owner.
				slothlet.____quietBuild = (slothlet.____quietBuild ?? 0) + 1;
				try {
					if (atInstanceRoot) {
						// At the root the node is made as the root's own member: the dropped node stands in for the root while it is made, so
						// its path (and the path of everything below it) starts at the member's name.
						const internal = parent.____slothletInternal;
						const path = internal.apiPath;
						internal.apiPath = "";
						try {
							node = parent.___createChildWrapper(prop, content);
						} finally {
							internal.apiPath = path;
						}
					} else node = parent.___createChildWrapper(prop, content);
				} finally {
					slothlet.____quietBuild -= 1;
				}
				if (node !== null && node !== undefined) {
					// The module the member stood in: the nearest node above it that one built, whose file is the file its code runs from.
					const old = dropped?.____slothletInternal;
					let module = old?.filePath ? { moduleID: old.moduleID ?? null, filePath: old.filePath } : null;
					for (let length = parts.length; length >= 1 && module === null; length--) {
						const above = resolveWrapper(nodeAtPath(slothlet, copyList(parts, 0, length)))?.____slothletInternal;
						if (above?.filePath) module = { moduleID: above.moduleID ?? null, filePath: above.filePath };
					}
					markHeldNode(resolveWrapper(node), 0, module);
				}
				MapMethods.set(byPath, at, node);
			}
			return node === content || node === null || node === undefined ? value : selfView(node);
		};
		// The instance's root as of the run's start, when the instance changed it since (a member replaced, added or
		// deleted): the members its api held then. Null while it is as it was, and for every view but the root's.
		const rootVersion = () => {
			if (snap === null || !atInstanceRoot || viewForked()) return null;
			// The root the run started on: the instance saves its versions there, also once the run reads a copy of its
			// tree. Once the snapshot is closed the root it held is dropped (see closeRunSnapshot in helpers/run-snapshot),
			// so the tree the view's run started on answers — held by the view, which holds the instance all the same —
			// never the tree the instance has now, which a reload replaced.
			const api = snap.root ?? startRoot;
			if (api === null || api === undefined || (typeof api !== "object" && typeof api !== "function")) return null;
			const held = versionAt(snap.instance, api, snap.base);
			return held === CURRENT ? null : held;
		};
		/**
		 * What the run's opening held at the root for a member, for a write the record has nothing for: the root's saved
		 * version when the instance changed it since the run started (see `rootVersion`), null for a member absent then,
		 * and undefined while the root is as it was — the instance as it stands is what the run started on, and decides
		 * as it does outside a run (#1601). A change made outside after the run opened decides the write by this, not by
		 * the instance as it stands now.
		 * @param {string|symbol} member - The member.
		 * @returns {object|null|undefined} The descriptor, null, or undefined.
		 */
		const openingRootDescriptor = (member) => {
			const atStart = rootVersion();
			if (atStart === null) return undefined;
			const described = Reflect.getOwnPropertyDescriptor(atStart, member);
			return described === undefined ? null : { __proto__: null, ...described };
		};
		/**
		 * The prototype the root had when the run started, from its saved version, when the instance gave it another since.
		 * @param {object} atStart - The root's saved version (see rootVersion).
		 * @returns {object|null|undefined} The prototype, or undefined while the root has the same one.
		 */
		const rootStartPrototype = (atStart) => {
			const roots = slothlet.____rootPrototypes;
			if (roots === undefined) return undefined;
			const from = Reflect.getPrototypeOf(atStart);
			return from === roots.held() ? undefined : from;
		};
		// Whether a member of the root is one the snapshot answers for: a member of the api, not one of the framework's.
		const rootMember = (prop) => typeof prop === "string" && !SetMethods.has(RUN_FRAMEWORK_ROOTS, prop);
		/**
		 * A value read at `prop`, as the view hands it out.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What was read.
		 * @param {boolean} childLocal - Whether it is the run's own.
		 * @returns {*} The value handed out.
		 */
		// Whether the host is the one reading `prop` through this view, and the view stands for a key the run borrows or
		// reads a key of the root it borrows (#936).
		// A member that is no node (a Proxy of a module's own) is the host's to change when the host is the reader of the node
		// at the top of its path.
		const hostWritesHere = () => {
			if (real === undefined) return false;
			if (nodeWrapperOf(real) !== null) return borrowHostWriter(real);
			const top = nodeWrapperOf(Reflect.getOwnPropertyDescriptor(slothlet[INSTANCE_FIELD]("api"), parts[0])?.value);
			return top !== null && borrowHostGate(slothlet, top);
		};
		const hostOfBorrowed = (prop) =>
			atInstanceRoot
				? keyBorrowed(slothlet, run, prop) && borrowHostGate(slothlet, rootGate(slothlet))
				: !forked() && borrowedHere() && hostWritesHere();
		const handOut = (prop, value, childLocal) => {
			const member = value !== null && (typeof value === "object" || typeof value === "function");
			// The framework's own root members (the namespace, `shutdown`, `destroy`) are handed out as the run's views of
			// them, so a change made to one, or below one, stays in the run.
			if (atRoot && member && typeof prop === "string" && SetMethods.has(RUN_FRAMEWORK_ROOTS, prop)) {
				return registerFrameworkMemberCopy(frameworkViewAt([prop], value), value);
			}
			// `instanceof` against the class holds for an instance inheriting through the run's view of its prototype.
			if (prop === Symbol.hasInstance && callable && typeof value === "function") return hasInstanceOf(value);
			if (typeof prop === "symbol") {
				// A node a borrowed key holds at a symbol key is the lender's, stale for the run: the run's view of it is handed out
				// (named as the framework names the node, by the symbol's text), so the run reads it as an owned key's node (#936).
				if (member && borrowedHere() && (isApiNode(value) || WeakMapMethods.has(RUN_OF_VIEW, value)))
					return viewAt(concatLists(parts, [String(prop)]), value, childLocal || WeakSetMethods.has(run.local, value), host);
				if (typeof value === "function" && !runsNoModuleCode(value)) {
					// A symbol-keyed method of the value under a composition layer is handed out by the layer bound to that
					// value, and the bound form ignores every receiver and runs on the instance itself, where what it writes
					// reaches past the run (#1538): the run's view hands the method itself out, as it does a string-keyed one,
					// so a call runs on the view the reader holds. A member the run stored keeps the form it was stored in.
					const original = childLocal ? undefined : layerMethodOriginal(behindMemberView(uncross(value)));
					if (original !== undefined) return runViewFunction(original);
					// A symbol-keyed method (`Symbol.toPrimitive`, `Symbol.iterator`) runs for the view's run as a string-keyed
					// one does, whoever calls it: the language calls it on the view (#1277).
					if (!host) return actingFunction(record, value);
				}
				return value;
			}
			if (atRoot && SetMethods.has(RUN_FRAMEWORK_ROOTS, prop)) return value;
			// An emitter or `EventTarget` is a live object the run shares with the instance: its node, as read.
			if (!childLocal && isApiNode(value) && frontsSharedLive(value)) return value;
			// A built-in data object (a `Map`, a `Set`, a `Date`, a typed array), or a node fronting one, is the run's own copy
			// of it, made on the run's first read from what it held when the run started: a real object of its kind, whose
			// changes stay in the run. A module without the write to its path is refused the change it would make on the
			// copy, as the same change made outside the run is: the owner's own code in the run would read what
			// it changed. Such a module holds the copy as a view that judges each change for whoever makes it now; a module
			// the write rules grant, and the host, keep the copy itself.
			if (snap !== null && !childLocal && member) {
				const builtin = builtinBehind(value);
				if (builtin !== null) {
					// A key the run borrows answers the lender's node live (see `borrowAnswersAsItself`), so its
					// built-in copy holds the content the built-in has now (#936): a module's own change to it
					// between the snapshot and the read is what the reader reads, as it is in a run that borrows
					// nothing. What the run's tree owns reads as of the run's start, as before.
					const copy = borrowedHere() ? currentBuiltinCopy(snap, builtin) : builtinCopy(snap, builtin);
					// The host reads a built-in of a key the run borrows as a front over the run's copy, as it reads one of a tree the
					// run owns: its changes reach the instance's object and the copy (#936).
					if (host && typeof prop === "string" && hostOfBorrowed(prop))
						return borrowedHostFront(slothlet, concatLists(parts, [prop]), copy);
					const writer = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper ?? null;
					const writeParts = typeof prop === "string" ? concatLists(parts, [prop]) : parts;
					// The copy view is the module it is handed to's: a write another module's code makes through it has to be
					// that module's to make as well, judged as the write is made.
					// A copy holding a private member of its own is handed as the view, whose reads, listings and changes of
					// the member are refused as the node's own are (#2585): the bare copy would answer and take them. The
					// host, and a read no module makes, take the copy as it is.
					if (builtinHandoutRefused(slothlet, writer, copy, writeParts))
						return selfDataView(copy, writer, slothlet, writeParts, undefined, true);
					return copy;
				}
				// A stand-in, or a crossing view, of an ordinary object of a module's reads the object as the run does, and
				// what is written through it stays in the run (#1122).
				if ((typeof value === "object" || (host && typeof value === "function")) && util.types.isProxy(value)) {
					const viewed = runProxyView(snap, value);
					// The host's change through a module's own Proxy of a key the run borrows (#936) reaches the instance's, as
					// the host's change through api does, and is made on the run's as well.
					if (host && typeof prop === "string" && !isApiNode(value) && !WeakMapMethods.has(RUN_OF_VIEW, value) && hostOfBorrowed(prop))
						return borrowedHostProxy(slothlet, value, parts.length === 0 ? prop : parts[0]);
					if (viewed !== value) return viewed;
				}
			}
			// A stand-in for a node not loaded yet is the run's view of it too, so what it settles with is read through the
			// run's views once the node has loaded (see standInThen).
			if (
				WeakMapMethods.has(RUN_OF_VIEW, value) ||
				isApiNode(value) ||
				(snap !== null && !childLocal && isLazyStandIn(unwrapSelfView(value)))
			) {
				// A member that is the node itself, or a node above it, answers the view the reader came through (#1304).
				const onPath = viewOnPath(parts, value, host);
				if (onPath !== undefined) return onPath;
				return viewAt(concatLists(parts, [prop]), value, childLocal || WeakSetMethods.has(run.local, value), host);
			}

			// A class's prototype is no node: it is handed out as the run's view of it, so a change made to it stays in the run.
			if (prop === "prototype" && callable && !childLocal && value !== null && typeof value === "object") {
				return frameworkViewAt(concatLists(parts, [prop]), value, false, true);
			}
			// A function the language gives every object or function (`constructor`, `toString`, `hasOwnProperty`) works on the
			// view as on the node and is handed out as it is; any other runs on the node when the view is its receiver.
			if (typeof value !== "function" || typeof prop !== "string") return value;
			if (value === Reflect.get(Objects.prototype, prop) || value === Reflect.get(Functions.prototype, prop)) return value;
			// Any other function the root holds as its own (a routine's root cascade) is no node, so no node trap keeps a
			// change made to it in the run: it is handed out as the run's view of it, as the framework's members are. Called
			// through the root, it runs on what the root's view reads through, as before.
			if (atRoot && !WeakSetMethods.has(run.local, value) && Reflect.getOwnPropertyDescriptor(real, prop) !== undefined) {
				return frameworkViewAt([prop], value, true);
			}
			// A method of the value under a composition layer (a class instance or built-in a module's file defaults to, with
			// named exports beside it) is handed out by the layer bound to that value: called as the reader calls it, it runs
			// on the instance itself, where what it writes reaches past the run (#1538). The run's view hands out the method
			// itself, so a call runs on the view the reader holds — what it reads is what the run reads, and what it writes
			// stays in the run, as a method of a node that fronts the value directly does — and what it returns, `this`
			// included, is the view. A member a reader's crossing or member view hands over is taken to what it stands over
			// first. A member the run stored keeps the form it was stored in.
			const bare = behindMemberView(uncross(value));
			const original = childLocal ? undefined : layerMethodOriginal(bare);
			return runViewFunction(original !== undefined ? original : value);
		};
		/**
		 * What a member getter's answer becomes for the run, when it is a plain object or an array of the instance's (#1143):
		 * the run's own copy of it, one per original object per run (see `ownCopy` in `helpers/run-snapshot`), so a write made through
		 * it stays in the run and its identity holds within the run. A plain object the run holds of its own, a node, a run's
		 * view, a Proxy, a built-in or a prototype is handed out as the getter returned it, as `handOut` hands them out.
		 * @param {string} prop - The member the getter answered.
		 * @param {*} value - What the getter returned.
		 * @returns {*} The value handed out.
		 */
		const getterCopy = (prop, value) => {
			if (
				snap === null ||
				prop === "prototype" ||
				value === null ||
				typeof value !== "object" ||
				util.types.isProxy(value) ||
				WeakSetMethods.has(run.local, value) ||
				WeakMapMethods.has(RUN_OF_VIEW, value) ||
				isRawRunView(value)
			)
				return value;
			// A run or scope open in this one reads through this view while its own record runs (its `self` is this view
			// under partial isolation): what it reads is its own, on the instance as it is now — not a copy of this run's.
			if (runningRecord(slothlet) !== record) {
				// A nested run that borrows the same key reads this view's answer as the node's: the copy is its own (#936), one per
				// run, as the node of a tree it owned would have handed it.
				const at = runningRecord(slothlet)?.[RUN_SELF];
				const holder = parts.length === 0 || at === undefined || at === null ? undefined : holderOf(at, parts[0]);
				return holder !== undefined && holder !== run ? runGetterCopy(slothlet, prop, value) : value;
			}
			const prototype = Reflect.getPrototypeOf(value);
			return prototype === Objects.prototype || prototype === Arrays.prototype || prototype === null ? ownCopy(snap, value) : value;
		};
		/**
		 * A generator object a call returned, as the run is handed it (#936): a generator of the same kind and prototype whose
		 * every step is the original's, each value it yields or returns handed to the run as a call's result is. The same one
		 * for the same generator every time.
		 * @param {object} original - The generator object.
		 * @returns {object} The generator the run steps.
		 */
		const generatorResult = (original) => {
			const existing = WeakMapMethods.get(run.generators, original);
			if (existing !== undefined) return existing;
			const isAsync = FunctionMethods.call(PrototypeFunctions.Object.isPrototypeOf, GENERATOR_STEPS.asyncGenerator, original);
			const steps = isAsync ? GENERATOR_STEPS.asyncGenerator : GENERATOR_STEPS.generator;
			const handed = (given) =>
				given !== null && typeof given === "object" && Reflect.ownKeys(given).length === 2 && "done" in given && "value" in given
					? { value: runResult(given.value), done: given.done }
					: given;
			const step = (name) => (value) => {
				const result = Reflect.apply(steps[name], original, [value]);
				return isAsync ? ownThen(result, handed) : handed(result);
			};
			const driver = { next: step("next"), return: step("return"), throw: step("throw") };
			driver[isAsync ? Symbol.asyncIterator : Symbol.iterator] = () => driver;
			const standIn = isAsync
				? (async function* () {
						return yield* driver;
					})()
				: (function* () {
						return yield* driver;
					})();
			Reflect.setPrototypeOf(standIn, Reflect.getPrototypeOf(original));
			WeakMapMethods.set(run.generators, original, standIn);
			return standIn;
		};
		/**
		 * What a call through the view hands back, as the run is handed it: an object the function returned as itself (one
		 * its module keeps, say) is the run's view of it, read as of the run's start, and a built-in the run's own copy.
		 * Nodes, views and shared live objects are handed back as they are.
		 * @param {*} result - What the call returned.
		 * @returns {*} What the run is handed.
		 */
		const runResult = (result) => {
			if (snap === null || result === null || typeof result !== "object") return result;
			// An outer run's view of an object it returned is read as this run reads that object.
			if (isRawRunView(result)) return handOutRaw(snap, result);
			if (isApiNode(result) || WeakMapMethods.has(RUN_OF_VIEW, result) || util.types.isProxy(result)) return result;
			// A generator hands the run what it yields as a call hands it what it returns (#936).
			if (util.types.isGeneratorObject(result)) return generatorResult(result);
			// What an async call settles with is handed to the run as what it returns is.
			if (util.types.isPromise(result)) return handOutSettled(snap, result, runResult);
			return handOutRaw(snap, result, true);
		};
		let hasInstance = null;
		/**
		 * The `Symbol.hasInstance` the class view answers: the class's own answer, or whether `instance` inherits through
		 * the run's view of the class's prototype.
		 * @param {Function} own - The class's own `Symbol.hasInstance`.
		 * @returns {Function} The function handed out.
		 */
		const hasInstanceOf = (own) => {
			if (hasInstance !== null && hasInstance.own === own) return hasInstance.fn;
			const inner = WeakMapMethods.get(ACTING_FUNCTION_RUNS, own);
			const answer = (instance) => Reflect.apply(own, real, [instance]);
			// Called by whoever runs `instanceof`, the class's own answer runs for the view's run (see actingFunction).
			const fn = (instance) => {
				if (callInRunOf(record, !host, () => (inner === undefined ? answer(instance) : forwardingTo(inner, () => answer(instance)))))
					return true;
				if (instance === null || (typeof instance !== "object" && typeof instance !== "function")) return false;
				const prototype = Reflect.get(view, "prototype");
				// The run's view of the class's own prototype (read as of the run's start) stands for it too.
				const classPrototype = classPrototypeOf(real);
				for (let proto = Reflect.getPrototypeOf(instance); proto !== null; proto = Reflect.getPrototypeOf(proto)) {
					if (proto === prototype || (classPrototype !== null && proto === classPrototype)) return true;
					if (classPrototype !== null && isRawRunView(proto) && rawBehind(proto) === classPrototype) return true;
				}
				return false;
			};
			hasInstance = { own, fn };
			WeakMapMethods.set(ACTING_FUNCTION_RUNS, fn, record);
			return fn;
		};
		// The prototype the run gave the node, if it gave one.
		const given = () => {
			const protos = outerHeld(run.protos);
			return MapMethods.has(protos, key) ? { prototype: MapMethods.get(protos, key) } : null;
		};
		/**
		 * Hold a read of what the run wrote at `prop` to the read rules of the member it stands in for: the member read
		 * as the reader reads it, and the value at the member's path.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What the run wrote there.
		 * @returns {void}
		 */
		const gateShadow = (prop, value, extract = false) => {
			// A walk taking the member runs no read and no gate of its own: the view over what it builds decides each
			// member for whoever reads it.
			if (extract) return;
			if (real === undefined || real === null || typeof prop !== "string") return;
			Reflect.get(real, prop);
			const gate = atInstanceRoot ? rootGate(slothlet) : nodeWrapperOf(instanceNodeOf(real));
			if (gate) enforceRead(gate, prop, unwrapSelfView(value));
		};
		// Whether the view reads the node's prototypes as of the run's start (see inheritedAtStart): what it reads
		// of the instance, as snapshotOf() does.
		const startable = () =>
			snap !== null &&
			!local &&
			real !== undefined &&
			real !== null &&
			!atInstanceRoot &&
			!viewForked() &&
			!WeakMapMethods.has(RUN_OF_VIEW, real);
		/**
		 * Read a member the node inherits, from where the run reads it as of its start (see inheritedAtStart):
		 * checked by the node's read gate for the reader, with the view as the receiver, so a getter runs once, on it.
		 * @param {string|symbol} prop - The member.
		 * @param {object|null} from - Where it is read.
		 * @param {*} receiver - The receiver of the read.
		 * @returns {*} The value.
		 */
		const inheritedRead = (prop, from, receiver, extract = false) => {
			// A walk taking the member runs none of the chain's code: an accessor the chain holds, or a Proxy on it, is
			// the module's code, which the walk reads through the gated read it makes as its module instead.
			if (extract) return from === null ? undefined : extractChainRead(from, prop);
			const instance = privateCallReceiverOf(receiver);
			const thisArg = instance === null ? receiver : instance;
			const got = from === null ? undefined : Reflect.get(from, prop, thisArg);
			const value = got === thisArg ? receiver : got;
			const gate = typeof prop === "string" ? nodeWrapperOf(instanceNodeOf(real)) : null;
			if (gate) enforceRead(gate, prop, value);
			// What an accessor up the chain answered is handed out as a getter's answer is (#1469).
			if (gate && value !== null && (typeof value === "object" || typeof value === "function") && got !== thisArg) {
				const node = answerNodeView(gate, prop, value);
				if (node !== undefined) return node;
			}
			// A getter that answers its own receiver hands back the receiver, as plain JS does, never this run's view of it: a run
			// opened in this one reads through this view with the instance as the receiver, and answers its own view for it.
			if (got === thisArg && value !== null && typeof value === "object" && !isApiNode(value)) return value;
			if (value !== null && typeof value === "object" && !isApiNode(value)) return handOutRaw(snap, value);
			return handOut(prop, typeof value === "function" && from !== null && got !== thisArg ? savedMember(prop, value) : value, local);
		};
		/**
		 * Whether a value is a lazy node that has not loaded yet: its `then` loads it, as a stand-in's does.
		 * @param {*} value - The node the view reads through.
		 * @returns {boolean} True for a node still to load.
		 */
		const unloadedLazyNode = (value) => {
			const wrapper = nodeWrapperOf(unwrapSelfView(value));
			return wrapper !== null && wrapper.____slothletInternal.mode === "lazy" && wrapper.____slothletInternal.state?.materialized === false;
		};
		/**
		 * What a read of a getter of the node hands the run (#1469): its answer, as the same value stored at the member
		 * would be handed. A terminal answer is gated as data at the member's path; an object, array or function is
		 * handed out as the node standing for it at that path (see answerNode in values), read through the run's view
		 * of it as a data member's node is, so the read of the getter itself is never refused for what it returns. The
		 * host is handed the answer as the run hands it out.
		 * @param {object|null} gate - The node's wrapper, or null when the view stands for none.
		 * @param {string|symbol} prop - The member.
		 * @param {*} answer - What the getter answered, as the run holds it.
		 * @returns {*} What the run is handed.
		 */
		const getterAnswer = (gate, prop, answer) => {
			// What the module's code answered reaches the run through the membrane, as the object it hands out: it is read as
			// the object behind it.
			const behind = madeOriginal(unwrapSelfView(answer));
			if (gate) enforceRead(gate, prop, behind);
			// An answer no node stands for leaves no node deciding the path below the getter.
			if (gate && (behind === null || (typeof behind !== "object" && typeof behind !== "function") || isTerminalData(behind)))
				forgetAnswerNode(gate, prop);
			const node = answerNodeView(gate, prop, answer);
			return node !== undefined ? node : handOut(prop, getterCopy(prop, answer), local);
		};
		/**
		 * The run's view of the node standing for an object or function a getter of the node answered (#1469), as a data
		 * member's node is handed to the reader: the node stands for the object behind what the membrane hands out (see
		 * answerNode in values). Undefined for an answer no node stands for, and for the host, which is handed the answer.
		 * @param {object|null} gate - The node's wrapper, or null when the view stands for none.
		 * @param {string|symbol} prop - The member.
		 * @param {*} answer - What the getter answered.
		 * @returns {*} The view, or undefined.
		 */
		const answerNodeView = (gate, prop, answer) => {
			const behind = madeOriginal(unwrapSelfView(answer));
			if (
				gate === null ||
				host ||
				typeof prop !== "string" ||
				behind === null ||
				(typeof behind !== "object" && typeof behind !== "function") ||
				isTerminalData(behind) ||
				isApiNode(behind) ||
				WeakMapMethods.has(RUN_OF_VIEW, behind) ||
				resolveWrapper(behind) !== null ||
				accessorGetterOf(gate, prop) === null
			)
				return undefined;
			const node = answerNode(gate, prop, behind);
			return node === null ? undefined : handOut(prop, selfView(node), local);
		};
		/**
		 * Read a member before the run has a tree of its own.
		 * @param {string|symbol} prop - The member.
		 * @param {*} receiver - The receiver of the read.
		 * @returns {*} The value.
		 */
		const readMember = (prop, receiver, extract = false) => {
			// A walk takes a node the node holds with no read made, so what it takes is the node itself. A view built over it is
			// kept and handed to the reader that reads the member next, so the walk builds it over the form a read through
			// `self` hands that reader: the node itself shows its every member to whoever asks Node to print it.
			const asRead = (value) => (extract && isApiNode(value) ? selfView(value) : value);
			// The `toJSON` of a node made to stand for what the run held serializes for whoever calls it, as a node's does outside
			// a run: the view it gives is read as each reader may read it. The module that read it stands for a call no flow
			// accounts for (a callback run later), where the caller cannot be told.
			if (prop === "toJSON" && real !== undefined && real !== null && nodeWrapperOf(real)?.____slothletInternal?.heldNode === true) {
				const given = throughRunView(() => Reflect.get(real, prop));
				const serialize = typeof given === "function" ? WeakMapMethods.get(SERIALIZERS, given) : undefined;
				const reader = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper ?? null;
				if (serialize !== undefined && reader !== null) {
					const holder = nodeWrapperOf(real);
					return (...args) => serialize([undefined], view, { wrapper: holder, reader }, args);
				}
			}
			// A read through a stand-in for a node not loaded yet waits for the node to load, then is made again through the
			// run's views, so it reads the node as of the run's start, as a read made after the load does.
			// A lazy node not loaded yet reached through a stand-in's load is the same: awaiting it loads it, and its settled value is
			// read from the run's root, never the instance's own node its `then` answers (#1289).
			if (
				prop === "then" &&
				snap !== null &&
				!local &&
				real !== null &&
				real !== undefined &&
				(isLazyStandIn(unwrapSelfView(real)) || unloadedLazyNode(real))
			) {
				// A node a remove() invalidated never loads: ___materialize returns at once for an invalid wrapper, so the
				// load the `then` promises never settles it, and the view the re-read hands back wraps the same node —
				// awaiting reads its `then` again, and again, until the heap is gone (#1539). The `then` answers as the
				// removed node does, as eager's materialized node answers it.
				const standInWrapper = resolveWrapper(unwrapSelfView(real));
				if (standInWrapper === null || standInWrapper.____slothletInternal.invalid !== true) return standInThen;
			}
			if (arrayView) {
				const copy = arrayCopy();
				if (copyAnswers(copy, prop)) {
					if (!Objects.hasOwn(copy, prop)) return undefined;
					const value = copy[prop];
					gateShadow(prop, value, extract);
					return handOut(prop, value, local);
				}
				// An array method works on the view itself, as it works on any array: what it reads and writes is the run's.
				if (
					typeof prop === "string" &&
					prop !== "length" &&
					!isArrayIndexKey(prop) &&
					Reflect.has(ARRAY_PROTOTYPE, prop) &&
					Reflect.getOwnPropertyDescriptor(real, prop) === undefined &&
					given() === null
				) {
					return Reflect.get(ARRAY_PROTOTYPE, prop);
				}
			}
			const entry = own(prop);
			if (entry !== undefined) {
				// The member as the record leaves it (see recordDescriptorOf): the value an assignment or a definition
				// left, the getter an accessor holds, or the member gone.
				const recorded = recordDescriptorOf(prop);
				if (recorded === null) {
					// The view reports the member gone: what the instance held itself there is shadowed by the delete, and
					// the chain the value inherits from answers, as it does on the plain object (#1445). A run opened in
					// this one reads the chain off the node the outer view fronts (#1445).
					const version = snapshotOf();
					const inherited = inheritedAtStart(instanceNodeOf(real), version, snap, prop, true);
					if (inherited !== undefined && inherited.found) return inheritedRead(prop, inherited.from, receiver, extract);
					return undefined;
				}
				if (!("value" in recorded)) {
					// The getter is code: the walk runs none of it, and reads it through the gated read it makes as its
					// module instead (see `makerRead`), the key marked code for the view over the shape.
					if (extract) return WALK_CODE;
					const base = descriptorBeneathRecord(prop);
					// A getter the member's own sources hold — the node's, the outer view's or one the outer run's
					// record holds, named by no definition of the record's own — runs the way a read of a member the
					// record has nothing for runs, below (#1601). One the record holds itself runs here, as the run's
					// own code: while runs borrow nodes it is held to the member's path, and run as the node's module,
					// as an accessor defined on a node is, outside the view's trap (#936). No node member is read: a
					// getter the node holds at the same key would run as well.
					if (!(base !== null && !("value" in base) && base.get === recorded.get)) {
						if (slothlet._borrowers !== 0) {
							const gate =
								real === undefined || real === null || typeof prop !== "string"
									? null
									: atInstanceRoot
										? rootGate(slothlet)
										: nodeWrapperOf(real);
							if (gate) enforceRead(gate, prop, undefined);
							const getter = recorded.get;
							if (typeof getter !== "function") return undefined;
							return gate
								? runViewAccessor({ wrapper: gate }, prop, getter, receiver, [])
								: treeBorrow.outside(Reflect.apply, getter, receiver, []);
						}
						gateShadow(prop, undefined);
						return typeof recorded.get === "function" ? Reflect.apply(recorded.get, receiver, []) : undefined;
					}
				} else {
					gateShadow(prop, recorded.value, extract);
					return handOut(prop, recorded.value, true);
				}
			}
			// A member the node does not hold itself is inherited from the prototype the run gave it, if it gave one: a namespace
			// only the run wrote holds nothing else.
			const gave = given();
			if (real === undefined || real === null) {
				if (below(prop)) return viewAt(concatLists(parts, [prop]), undefined, true, host);
				// A walk takes the member's data: read by descriptors, so no getter the given prototype holds runs.
				return gave === null || gave.prototype === null
					? undefined
					: extract
						? extractChainRead(gave.prototype, prop)
						: Reflect.get(gave.prototype, prop, receiver);
			}
			if (gave !== null && Reflect.getOwnPropertyDescriptor(real, prop) === undefined) {
				return gave.prototype === null
					? undefined
					: extract
						? extractChainRead(gave.prototype, prop)
						: Reflect.get(gave.prototype, prop, receiver);
			}
			// A member of the root the instance replaced, added or deleted since the run started reads as it was then, through
			// the root's read gate for the reader.
			const atStart = rootMember(prop) ? rootVersion() : null;
			if (atStart !== null) {
				const held = Reflect.getOwnPropertyDescriptor(atStart, prop);
				if (held === undefined) {
					if (Objects.hasOwn(slothlet.api, prop)) {
						gateShadow(prop, undefined, extract);
						return undefined;
					}
					// A member the root held neither then nor now is inherited from the prototype the root had then.
					const from = rootStartPrototype(atStart);
					if (from !== undefined) {
						const value = from === null ? undefined : extract ? extractChainRead(from, prop) : Reflect.get(from, prop, receiver);
						if (!extract) enforceRead(rootGate(slothlet), prop, unwrapSelfView(value));
						return handOut(prop, value, local);
					}
				} else if ("value" in held && held.value !== Reflect.getOwnPropertyDescriptor(slothlet.api, prop)?.value) {
					if (!extract) enforceRead(rootGate(slothlet), prop, unwrapSelfView(held.value));
					const saved = savedMember(prop, held.value);
					return handOut(prop, saved !== held.value ? saved : selfView(held.value), local);
				} else if (!("value" in held)) {
					// An accessor the root held then that it holds no longer, or holds another way now, runs as it was then.
					const now = Reflect.getOwnPropertyDescriptor(slothlet.api, prop);
					if (now === undefined || "value" in now || now.get !== held.get) {
						if (!extract) enforceRead(rootGate(slothlet), prop, undefined);
						if (extract) return WALK_CODE;
						if (typeof held.get !== "function") return undefined;
						return handOut(
							prop,
							slothlet._borrowers !== 0 ? treeBorrow.outside(Reflect.apply, held.get, receiver, []) : Reflect.apply(held.get, receiver, []),
							local
						);
					}
				}
			}
			// A getter the module's object holds runs with the view as `this`, so it reads what the run wrote. A plain object
			// it answers is the run's own copy of it (#1143), so a write made through it stays in the run.
			let accessor = atInstanceRoot ? null : viewAccessor(real, prop);
			// The read takes the getter the run's write takes: the one the module's object held when the run started, or, with
			// nothing saved, the one it holds now. A read a run opened in this one makes through this view, and that run's own,
			// are answered as the node answers them.
			if (run.parent === null && outerReadAt === null) {
				accessor ??= startedAccessor(prop);
				if (accessor !== null) accessor = decided(accessor, moduleWriteDecision(accessor.wrapper, prop, accessor, heldAtStart(prop)));
			}
			if (accessor !== null) {
				const gate = nodeWrapperOf(real);
				if (extract) return WALK_CODE;
				if (typeof accessor.get !== "function") {
					if (gate) enforceRead(gate, prop, undefined);
					return undefined;
				}
				// A getter that answers its own receiver hands back the receiver, as plain JS does (see inheritedRead):
				// handOut would make this run's view of it, and the reader holds that view already. The answer the
				// handback wrapped stands for the receiver the getter ran on (see privateCallResult) — its own context
				// wrapper, when the read was made through an outer run's view with the instance as the receiver — and
				// the reader holds that receiver already, so it answers as the receiver whoever's view read it.
				const got = runViewAccessor(accessor, prop, accessor.get, receiver, []);
				if (got === receiver || privateCallResult(got, receiver, receiver) === receiver) return receiver;
				return getterAnswer(gate, prop, got);
			}
			// What the instance changed since the run started reads as it was then. The read is made through the node all the
			// same, so the node's own read gate decides it for the reader, against the rules the run holds.
			const version = snapshotOf();
			if (version !== null) {
				const held = MapMethods.get(version.members, prop);
				if (held === undefined && !(arrayView && (isArrayIndexKey(prop) || prop === "length"))) {
					// An array's elements and length are data the store never records (arrays are never depleted, their
					// indices are not adopted as children), so the snapshot holds nothing of them whatever the run started
					// with: the fall-through below answers them from the array as of the run's start, as it answers any
					// member the snapshot does not reach. Skipping the lookup for them keeps an element the array held at
					// the run's start from being read as one it never held.
					// An instance's own member the store never learned of — a raw write the module made on the instance, a
					// constructor or a captured `this` reaching it — is what plain JavaScript answers over the class's
					// accessor at the same key: the member itself, never the getter, as of the run's start or now. The
					// snapshot holds nothing of the member, so the as-of-start reads below would answer from the chain
					// instead. Whether the instance holds the member is the lookup inheritedAtStart has made (its ownNow):
					// asked here once, never a second time beside it. A class's data method at the key is not stood down
					// to: it is behavior the run read as of its start, and a member the instance put over it since does
					// not reach the run — the run calls the method as of its start (see inheritedAtStart).
					const inherited = inheritedAtStart(instanceNodeOf(real), version, snap, prop, true);
					const startDescribed =
						inherited !== undefined && inherited.found ? Reflect.getOwnPropertyDescriptor(inherited.from, prop) : undefined;
					const startAccessorHeld = startDescribed !== undefined && typeof startDescribed.get === "function";
					const unawareOwn = inherited !== undefined && inherited.ownNow && !hasOwn(nodeWrapperOf(real), prop) && startAccessorHeld;
					if (inherited !== undefined && !inherited.same && !unawareOwn) return inheritedRead(prop, inherited.from, receiver, extract);
					// A member the chain still answers as it did, that is an accessor there, runs its getter with the view as
					// `this`, as plain JS reads it: what the run's setter wrote is what the getter reads (#1445).
					if (inherited !== undefined && inherited.found && !unawareOwn && startAccessorHeld) {
						return inheritedRead(prop, inherited.from, receiver, extract);
					}
					if ((inherited === undefined || !inherited.found) && holdsOwnMember(instanceNodeOf(real), prop)) {
						gateShadow(prop, undefined, extract);
						return undefined;
					}
				} else if (held !== undefined && startAccessor(prop) !== undefined) {
					// An accessor the node held then and the instance deleted since runs as it was then. A plain object it
					// answers is the run's own copy of it (#1143), as one a getter still held answers.
					const gate = nodeWrapperOf(real);
					if (extract) return WALK_CODE;
					const getter = held.accessor.get;
					if (typeof getter !== "function") {
						if (gate) enforceRead(gate, prop, undefined);
						return undefined;
					}
					return getterAnswer(
						gate,
						prop,
						gate
							? runViewAccessor({ wrapper: gate }, prop, getter, receiver, [])
							: slothlet._borrowers !== 0
								? treeBorrow.outside(Reflect.apply, getter, receiver, [])
								: Reflect.apply(getter, receiver, [])
					);
				} else if (held !== undefined && !held.live) {
					// The walk takes the member's data by the node's extract read, with no getter run and no gate made.
					const read = extract ? WeakMapMethods.get(EXTRACT_MEMBERS, nodeWrapperOf(instanceNodeOf(real)) ?? real) : undefined;
					const live = read !== undefined ? read(prop) : throughRunView(() => Reflect.get(real, prop));
					if (sameSnapshotMember(live, held.value)) return handOut(prop, asRead(live), local);
					const gate = nodeWrapperOf(real);
					if (gate && !extract) enforceRead(gate, prop, unwrapSelfView(held.value));
					const handed = snapshotValue(held.value);
					return handOut(prop, savedMember(prop, handed), local);
				}
			} else if (startable()) {
				// A member the node inherits from a prototype of a module's own the instance changed since the run started
				// reads as it was then.
				const inherited = inheritedAtStart(real, null, snap, prop, false);
				if (inherited !== undefined && !inherited.same) return inheritedRead(prop, inherited.from, receiver, extract);
				// A member the chain still answers as it did, that is an accessor there, runs its getter with the view as
				// `this`, as plain JS reads it (#1445).
				if (inherited !== undefined && inherited.found) {
					const described = Reflect.getOwnPropertyDescriptor(inherited.from, prop);
					if (described !== undefined && typeof described.get === "function") return inheritedRead(prop, inherited.from, receiver, extract);
				}
			}
			// Read through an outer run's view, a getter runs with this view as `this`, so it reads what this run wrote.
			// A getter that answers its own receiver answers the view, whichever run's view it ran on (#1445); one over a
			// `#private` field runs on the instance, where the field is.
			const readOn = privateCallReceiverOf(receiver) ?? receiver;
			let value;
			if (extract) {
				// The walk takes the member without the gate and without running the module's code: through the outer
				// view's own member read when this one reads through an outer run's view, through the node's extract read
				// otherwise (see `extractMember`), and by descriptors on a plain value. What the walk builds, a view
				// decides for each reader. The root takes it the same way: the api the run starts from is the root node,
				// so the node's own extract read is the one that answers, whoever the reader is.
				if (WeakMapMethods.has(RUN_OF_VIEW, real)) {
					const outer = WeakMapMethods.get(RUN_MEMBERS, real);
					value = outer === undefined ? WALK_CODE : outer(prop);
				} else {
					const node = nodeWrapperOf(real);
					const reader = node === null || node === undefined ? undefined : WeakMapMethods.get(EXTRACT_MEMBERS, node);
					value = reader !== undefined ? reader(prop) : extractChainRead(real, prop);
				}
			} else {
				value = WeakMapMethods.has(RUN_OF_VIEW, real)
					? // A run opened in this one reads through the outer run's view as of its start on it; a getter the chain
						// holds runs with the receiver of the read as `this`, as plain JavaScript reads it (#1445).
						readThroughOuter(() => Reflect.get(real, prop, readOn))
					: // A getter the chain holds runs with the receiver of the read as `this` here too (#1445). The reads the
						// snapshot answers above already do (see inheritedRead); this is the read the snapshot does not reach.
						throughRunView(() => Reflect.get(nodeAtStart(), prop, readOn));
			}
			if (value === readOn && readOn !== receiver) return receiver;
			if (
				isRunViewReceiver(value) &&
				isRunViewReceiver(receiver) &&
				WeakMapMethods.get(RUN_VIEW_REALS, value) === WeakMapMethods.get(RUN_VIEW_REALS, receiver)
			)
				return receiver;
			// A member of the instance's root is handed to a reader as `self` hands it: a view keeping who read it.
			if (atInstanceRoot && typeof prop === "string" && !SetMethods.has(RUN_FRAMEWORK_ROOTS, prop)) value = selfView(value);
			if (value === undefined && below(prop)) return viewAt(concatLists(parts, [prop]), undefined, true, host);
			// A member the shell holds fixed that the member's own sources answer nothing of reads as the shell holds
			// it: a view a write passes through holds the member the keeping run's write fixed, which its sources
			// answer nothing of yet, and the reads the engine checks the get against answer as the shell does (#1601).
			if (value === undefined) {
				const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
				if (fixed !== undefined && !fixed.configurable && "value" in fixed && fixed.writable === false)
					return handOut(prop, fixed.value, local);
			}
			return handOut(prop, asRead(value), local);
		};
		/**
		 * Bring a change the run made through a view the content's closing closed onto the shell, whose members the view
		 * answers (see `change`): the value a write or a definition left, a member a deletion removed. A member the content
		 * holds fixed takes the value the change left, its attributes staying the content's; one the run holds takes the
		 * change as it was kept (#1166).
		 * @param {"set"|"define"|"delete"} op - The change.
		 * @param {string|symbol} prop - The member.
		 * @returns {void}
		 */
		const syncClosedChange = (op, prop) => {
			if (op === "delete") {
				Reflect.deleteProperty(shell, prop);
				return;
			}
			const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
			if (fixed === undefined) return;
			if (!fixed.configurable) {
				// The content holds the member fixed: its value moves with the change, its attributes stay the content's.
				if ("value" in fixed) Reflect.defineProperty(shell, prop, { __proto__: null, ...fixed, value: readMember(prop, view) });
				return;
			}
			// The member as the record leaves it (see recordDescriptorOf): the resolved layer the run's change for it
			// holds, or nothing when the record has none for it or the change removed the member.
			const layer = own(prop);
			const described = layer === undefined || layer.descriptor === null ? undefined : { __proto__: null, ...layer.descriptor };
			if (described === undefined) return;
			if ("value" in described) described.value = readMember(prop, view);
			Reflect.defineProperty(shell, prop, shellHeld(prop, shellHalves(nodeWrapperOf(real), prop, described)));
		};
		/**
		 * The member as the view shows it, before a definition changes it (undefined when it shows none, or cannot say).
		 * @param {string|symbol} prop - The member.
		 * @returns {object|undefined} The descriptor.
		 */
		const shownBefore = (prop) => {
			try {
				return Reflect.getOwnPropertyDescriptor(view, prop);
			} catch {
				return undefined;
			}
		};
		/**
		 * Hold a member the run just fixed (`configurable: false`) on the shell, with the attributes the definition left it
		 * (the ones it names, else the ones the member had): the proxy's invariants are checked against the shell.
		 * @param {string|symbol} prop - The member.
		 * @param {object} descriptor - The definition.
		 * @param {object|undefined} before - What the view showed before the definition.
		 * @returns {void}
		 */
		const fixOnShell = (prop, descriptor, before) => {
			const have = Reflect.getOwnPropertyDescriptor(shell, prop);
			if (have !== undefined && !have.configurable) {
				// A member the shell already holds fixed keeps its attributes: a definition that names a value moves it,
				// one that lowers the writability lowers it here too, as on an object holding it so (#1601).
				if (
					"value" in have &&
					have.writable === true &&
					("value" in descriptor || ("writable" in descriptor && descriptor.writable === false))
				) {
					const moved = { __proto__: null, ...have };
					if ("value" in descriptor) moved.value = readMember(prop, view);
					if ("writable" in descriptor && descriptor.writable === false) moved.writable = false;
					Reflect.defineProperty(shell, prop, moved);
				}
				return;
			}
			const enumerable = "enumerable" in descriptor ? descriptor.enumerable === true : (before?.enumerable ?? false);
			// A definition naming no half over an accessor the view showed keeps the accessor: the member stays the
			// accessor it was, fixed as the definition leaves it — one answered as data would report a member the
			// reads run a getter of, which the target holds nothing of (#1601).
			if (
				before !== undefined &&
				!("value" in before) &&
				!("get" in descriptor) &&
				!("set" in descriptor) &&
				!("value" in descriptor) &&
				!("writable" in descriptor)
			) {
				Reflect.defineProperty(shell, prop, {
					__proto__: null,
					get: before.get,
					set: before.set,
					enumerable,
					configurable: false
				});
				return;
			}
			if ("get" in descriptor || "set" in descriptor) {
				Reflect.defineProperty(shell, prop, {
					__proto__: null,
					get: descriptor.get ?? before?.get,
					set: descriptor.set ?? before?.set,
					enumerable,
					configurable: false
				});
				return;
			}
			const writable =
				"writable" in descriptor ? descriptor.writable === true : before !== undefined && "value" in before && before.writable === true;
			Reflect.defineProperty(shell, prop, {
				__proto__: null,
				value: "value" in descriptor ? readMember(prop, view) : before?.value,
				writable,
				enumerable,
				configurable: false
			});
		};
		/**
		 * Whether a member the run fixed (see fixOnShell) takes a definition: the one an ordinary object holding it so takes.
		 * Always true for a member the shell does not hold fixed.
		 * @param {string|symbol} prop - The member.
		 * @param {object} descriptor - The definition.
		 * @returns {boolean} Whether it is taken.
		 */
		const fixedTakes = (prop, descriptor) => {
			const held = Reflect.getOwnPropertyDescriptor(shell, prop);
			if (held === undefined || held.configurable || descriptor === null || typeof descriptor !== "object") return true;
			const probe = {};
			Reflect.defineProperty(probe, prop, held);
			return Reflect.defineProperty(probe, prop, descriptor);
		};
		/**
		 * Whether a member the run fixed takes an assignment: not one fixed read-only, nor an accessor with no setter.
		 * @param {string|symbol} prop - The member.
		 * @returns {boolean} Whether it does.
		 */
		const fixedTakesWrite = (prop) => {
			const held = Reflect.getOwnPropertyDescriptor(shell, prop);
			if (held === undefined || held.configurable) return true;
			return "value" in held ? held.writable === true : typeof held.set === "function";
		};
		/**
		 * Whether what the view reads is api structure (the root, or a node slothlet composed — a function a module
		 * exports is structure with them) rather than data, whose closings and fixed definitions the run keeps. The kind
		 * is the one on the path's ownership entries (#1464).
		 * @returns {boolean} Whether it is.
		 */
		const isStructure = () => {
			// An instance that may close its structure refuses nothing in advance.
			if (!refusesStructureClose(slothlet)) return false;
			if (atInstanceRoot) return true;
			if (real === undefined) return false;
			const wrapper = resolveWrapper(real);
			if (wrapper === null) return false;
			// What the run reads is judged: a node the instance has changed since the run started, as it was then. A node the
			// run wrote is the run's own, and a node made to stand for what the run held reads its own record.
			const readAs =
				snap === null || local || viewForked()
					? null
					: (node) => (node.____slothletInternal.heldNode === true ? null : nodeVersion(startNodeOf(node, snap), snap));
			const saved = readAs === null ? null : readAs(wrapper);
			const held = wrapper.____slothletInternal;
			// A chain below a node that has not loaded reaches what is not known yet: the change is the load's to judge, not
			// the run's — the stand-in queues it and the load takes it where it lands, as outside a run (the lazy await-first
			// rule).
			if (saved === null && held.mode === "lazy" && !held.state?.materialized && ArrayMethods.join(parts, ".") !== held.apiPath)
				return false;
			return closeKindIsStructure(slothlet, wrapper, readAs);
		};
		/**
		 * Refuse a closing made through the view, on what {@link isStructure} found to be api structure: the node the view
		 * reads answers for its own permission rules first. The instance root is no node.
		 * @param {string} where - What was being closed, as the i18n key that names it.
		 * @param {string[]} at - The path the refusal names.
		 * @returns {void}
		 * @throws {SlothletError} PERMISSION_DENIED or API_STRUCTURE_CLOSE_REFUSED.
		 */
		const refuseViewClose = (where, at) => {
			const wrapper = atInstanceRoot || real === undefined ? null : resolveWrapper(real);
			if (wrapper === null) refuseStructureClose(slothlet, where, at);
			else refuseNodeStructureClose(wrapper, where, at, true);
		};
		/**
		 * Make a change through the view: on the node, checked by it and kept by the run.
		 * @param {"set"|"define"|"delete"} op - The change.
		 * @param {string|symbol} prop - The member.
		 * @param {*} payload - The value or descriptor.
		 * @returns {boolean} Whether it was made.
		 */
		const change = (op, prop, payload) => {
			const apply = (target) => {
				if (op === "set") return Reflect.set(target, prop, payload);
				if (op !== "define") return Reflect.deleteProperty(target, prop);
				if (target !== shell) return Reflect.defineProperty(target, prop, payload);
				// A root accessor the shell holds is fixed there only where the root would take the same definition, decided
				// before the shell is written. A member it does not hold is one a closed shell cannot take.
				if (atRoot && Reflect.getOwnPropertyDescriptor(shell, prop) !== undefined && !SetMethods.has(RUN_FRAMEWORK_ROOTS, prop))
					refuseFixedAccessorDefinition(slothlet, prop, payload, shell);
				// The shell takes a root accessor defined on a closed view with its halves stood in, as it takes one it is filled with.
				return Reflect.defineProperty(target, prop, shellHeld(prop, payload));
			};
			// The host's change through a view of a key the run borrows (#936) reaches the instance, as the host's change
			// through api does, and is kept by the run too, as hostChange mirrors it into a tree the run owns. A refusal by
			// the instance is the run's too.
			let instanceMade = false;
			if (host && !forked() && borrowedHere() && hostWritesHere()) {
				const raw = instanceNodeOf(real);
				// A node fronting a module's own Proxy: the Proxy's trap runs on the instance, and what it writes on the nodes it
				// captured is kept by the run (see mirrorHostChange).
				const holder = nodeWrapperOf(real);
				const fronted = holder !== null && holder !== undefined && util.types.isProxy(holder.____slothletInternal.impl);
				const hostRun = HOST_RUN;
				if (fronted) HOST_RUN = run;
				HOST_CHANGE_DEPTH++;
				let done;
				try {
					done = asInstance(slothlet, () => apply(raw));
				} finally {
					HOST_CHANGE_DEPTH--;
					HOST_RUN = hostRun;
				}
				if (!done) return false;
				instanceMade = true;
			}
			if (closed()) {
				// Once the run has a tree of its own, made on that tree's closed node, which the view then answers as.
				if (forked()) {
					const node = treeNode();
					if (node === null || Reflect.isExtensible(node)) return apply(shell);
					const done = apply(node);
					closed();
					return done;
				}
				// Made on what the view that closed the node holds, as the language makes it on a closed object.
				const other = closedAt(key, real);
				if (other !== undefined && other !== view) {
					const done = apply(other);
					syncShell(other);
					return done;
				}
				if (other !== view) {
					// The content the view reads closed it (see closed): the change is made as it is while the view is open —
					// decided by the node, kept by the run — and brought onto the shell, whose members the view answers now
					// (#1166).
					const made = makeChange(op, prop, payload);
					if (made) syncClosedChange(op, prop);
					return made;
				}
				// The run closed this view itself: the change is made as on the closed object the view answers — an
				// assignment to a member the closing left writable takes and stays the run's, one it left read-only, or a
				// new key, refuses, an accessor's setter runs, and a definition the member as the closing left it takes or
				// refuses (#1601). The record decides and keeps, and the shell takes what it left, the target the view's
				// invariants are checked against.
				if (other === view) {
					const held = op === "delete" ? undefined : Reflect.getOwnPropertyDescriptor(shell, prop);
					if (op === "set") {
						if (held === undefined) return false;
						if (!("value" in held)) {
							if (typeof held.set !== "function") return false;
							mayWriteSetter(prop, payload);
							runSetter(prop, unwrapSelfView(held.set), view, payload);
							return true;
						}
						if (held.writable === false) return false;
					}
					const made = keep(
						parts,
						prop,
						op === "set" ? { op, value: payload } : op === "define" ? { op, descriptor: { __proto__: null, ...payload } } : { op },
						standsFor
					);
					if (made) apply(shell);
					return made;
				}
				const done = apply(shell);
				// A change made to a node the run closed before it has a tree of its own is kept for that tree, in the order made.
				if (done && other === view && !viewForked() && delegatedRunSink === null && parts.length !== 0) {
					listPush(run.log, {
						__proto__: null,
						op,
						parts: listCopy(parts),
						prop,
						...(op === "set" ? { value: payload } : op === "define" ? { descriptor: { __proto__: null, ...payload } } : {}),
						tick: ++RUN_CHANGE_TICK
					});
				}
				return done;
			}
			return makeChange(op, prop, payload, instanceMade);
		};
		/**
		 * Whether a change's `real` is the run's own to change in place: a value the run stored, or a run's view of
		 * instance state (#1567). A node view the run stored as a reference (#1577) is not — its change is kept by the
		 * record, the way a change through the node's own path is. A node holding assigned data is the writer's own
		 * however the run reached it (#826): a value user code assigned, wrapped on set, or data such a value holds —
		 * a write through a getter's answer lands as through the data member does (the getter-answer rows pin it).
		 * @param {*} real - What the change's view reads through.
		 * @returns {boolean} Whether the change is made on it directly.
		 */
		const realIsOwn = (real) => {
			if (WeakSetMethods.has(run.local, real) || WeakMapMethods.has(RUN_OF_VIEW, real)) return true;
			const wrapper = nodeWrapperOf(real);
			return wrapper !== null && wrapper !== undefined && holdsAssignedData(wrapper);
		};
		/**
		 * Make a change through a view that answers open, or one the content's closing closed (see `change`): on the node,
		 * checked by it and kept by the run.
		 * @param {"set"|"define"|"delete"} op - The change.
		 * @param {string|symbol} prop - The member.
		 * @param {*} payload - The value or descriptor.
		 * @returns {boolean} Whether it was made.
		 */
		const makeChange = (op, prop, payload, instanceMade = false) => {
			const apply = (target) =>
				op === "set"
					? Reflect.set(target, prop, payload)
					: op === "define"
						? Reflect.defineProperty(target, prop, payload)
						: Reflect.deleteProperty(target, prop);
			// Set once the module's object no longer holds the accessor the node took from it: nothing stands at the member
			// then, and the write makes it anew, as on the object itself (#1823).
			let deletedByModule = false;
			// Writing a setter is a write at its path, held to the ownership and access rules as a write to a data member is.
			// A setter the module's object holds — itself, or one the instance inherits from its class chain (#1445) — runs
			// with the view as `this`, so what it writes stays in the run: the write is held to the node's ownership and
			// call checks as any setter write is, and never becomes an own data member of the run's copy. A member the
			// instance holds itself, or one the chain holds as data, stays a data write.
			if (op === "set" && !atInstanceRoot && delegatedRunSink === null && !instanceMade && !forked()) {
				// What the run holds of the node decides the lookup as the instance's own members do (#1445): a member the
				// run defined is its own to write, one it deleted is gone, and a prototype it gave the node decides what the
				// write reaches, as a write on a receiver is (see receiverSet).
				// What the record holds the member with for the write (see recordDescriptorOf): an accessor whose setter
				// the member's own sources hold — a definition that named no half over one the node, the outer view or
				// the outer run's record holds — is the member's own to answer, as one the record has nothing for (#1601).
				const recordedRaw = recordDescriptorOf(prop);
				let recorded = recordedRaw;
				if (recordedRaw !== undefined && recordedRaw !== null && !("value" in recordedRaw)) {
					const base = descriptorBeneathRecord(prop);
					if (base !== null && !("value" in base) && base.set === recordedRaw.set) recorded = undefined;
				}
				// The node the view reads through: for a run opened in this one, the instance behind the outer run's view,
				// whose chain the receiver's own chain ends in (#1445, see instanceNodeOf).
				const effective = instanceNodeOf(real);
				// An accessor the record holds with a setter of its own is the run's own, which the node holds nothing of:
				// its setter runs on the view. One with none refuses the write, as on a plain object.
				if (recorded !== undefined && recorded !== null && !("value" in recorded)) {
					if (typeof recorded.set !== "function") return false;
					mayWriteSetter(prop, payload);
					runSetter(prop, recorded.set, view, payload);
					return true;
				}
				if (recorded === undefined || recorded === null) {
					// A run opened in this one writes through the outer run's view of the node, which is the receiver's own
					// chain: what that view reports the member as decides the write, as a write on a receiver is — an
					// accessor it holds runs with the receiver kept, a member it holds as data takes the write on the
					// receiver, and a member it reports gone hands the write to the chain beyond it (#1445).
					let outerData = false;
					if (recorded === undefined && given() === null && !closed() && WeakMapMethods.has(RUN_OF_VIEW, real)) {
						const held = readThroughOuter(() => Reflect.getOwnPropertyDescriptor(real, prop));
						if (held !== undefined && !("value" in held)) {
							// The ownership and permission check comes before the refusal (#1601): a member the rule denies
							// answers PERMISSION_DENIED however it holds the write, as the write the run makes itself does —
							// at the root too, where outside the run the write check refuses before a missing setter
							// answers it (#1793).
							const heldHolder = nodeWrapperOf(instanceNodeOf(real));
							if (heldHolder !== null) assertOwnedWrite(heldHolder, prop);
							mayWriteSetter(prop, payload);
							if (typeof held.set !== "function") return false;
							runSetter(prop, held.set, view, payload);
							return true;
						}
						if (held !== undefined) {
							// The ownership and permission check comes before the refusal (#1601): a member the rule denies
							// answers PERMISSION_DENIED however it holds the write, as the write the run makes itself does.
							const heldHolder = nodeWrapperOf(instanceNodeOf(real));
							if (heldHolder !== null) assertOwnedWrite(heldHolder, prop);
							mayWriteSetter(prop, payload);
							if (!held.writable) return false;
							// The write lands on the receiver: this run's own data to keep, below.
							outerData = true;
						}
					}
					if (!outerData) {
						if (!(recorded === undefined && effective !== undefined && effective !== null && holdsOwnMember(effective, prop))) {
							const gave = given();
							// A prototype the outer run gave the node decides the same for a run opened in it, where this run gave none: the
							// outer view reports nothing of its own at the member, and the write goes on to what that prototype holds.
							let gaveProto = gave === null ? null : gave.prototype;
							if (
								gaveProto === null &&
								recorded === undefined &&
								real !== undefined &&
								WeakMapMethods.has(RUN_OF_VIEW, real) &&
								effective !== undefined &&
								effective !== null
							) {
								const outerProto = readThroughOuter(() => Reflect.getPrototypeOf(real));
								if (outerProto !== null && outerProto !== Reflect.getPrototypeOf(effective)) gaveProto = outerProto;
							}
							// A prototype the run gave the node decides what the write reaches: it forwards to it with the
							// view kept as the receiver. A member it holds there as an accessor (or one it holds nothing of,
							// where the write walks its own chain) takes the holder's call check first, as an own accessor's
							// write does; one it holds as data takes the write as a data write does (#1445).
							if (gaveProto !== null) {
								const gaveDescribed = Reflect.getOwnPropertyDescriptor(gaveProto, prop);
								if (gaveDescribed === undefined || !("value" in gaveDescribed)) {
									// The write forwards to the holder's traps, whose setter's run is a call of this view's
									// node: the holder's call check comes first, as an own accessor's write takes it
									// (#1445). A member the holder holds as data takes the data write's check alone.
									mayWriteSetter(prop, payload);
									mayCallSetter(prop, payload);
								}
								return asUserCode(slothlet, () => Reflect.set(gaveProto, prop, payload, view));
							}
							const inherited = effective !== undefined && effective !== null ? inheritedWriteAccessor(effective, prop) : null;
							if (inherited != null) {
								const holder = nodeWrapperOf(effective);
								if (holder !== null) assertOwnedWrite(holder, prop);
								if (typeof inherited.set !== "function") return false;
								mayWriteSetter(prop, payload);
								runSetter(prop, inherited.set, view, payload, inherited);
								return true;
							}
						}
						// The class's own accessor runs when no prototype the run gave decided first: a member the instance
						// holds itself is the run's data to write, below, and one the class's chain holds runs with the view
						// as `this` (#1445).
						if (recorded === undefined) {
							const accessor = viewAccessor(effective, prop) ?? startedAccessor(prop);
							if (accessor !== null) {
								// An accessor the build took from the module's own object is decided by it while it holds it:
								// one the module deleted, or replaced with another, no longer decides the write, as on the
								// object the accessor was taken from (#1823) — a write it no longer decides by is kept by
								// the run, as a data write is. An accessor defined at runtime, on the node or kept by a
								// reload, is the node's own and decides as it did.
								const decision = moduleWriteDecision(accessor.wrapper, prop, accessor, heldAtStart(prop));
								if (decision === null || decision.data !== true) {
									const holder = nodeWrapperOf(effective);
									if (holder !== null) assertOwnedWrite(holder, prop);
									const by = decided(accessor, decision);
									if (typeof by.set !== "function") return false;
									mayWriteSetter(prop, payload);
									runSetter(prop, by.set, view, payload, by);
									return true;
								} else {
									deletedByModule = true;
								}
							}
						}
					}
				}
				// A member the run defined as data, or one the instance holds itself, stays a data write, below.
			}
			// Where the change is kept: a write an inner run's view passes on goes to the sink of the run that made it
			// (see `delegatedRunSink`), and this run's own change is kept by this run's record. A change to an array is
			// made on the run's own copy of it, once the node has let it through. Built where it is used, so an array no
			// change reaches is not copied.
			let sinkMemo = null;
			const sinkOf = () => {
				if (sinkMemo !== null) return sinkMemo;
				const kept = delegatedRunSink ?? ((made) => keep(parts, prop, made, deletedByModule ? () => null : standsFor));
				if (arrayView && delegatedRunSink === null) {
					const copy = takeArrayCopy();
					sinkMemo = (made) => {
						// A run opened in this one reads the copy as it was when it opened.
						if (snap !== null) beforeChange(snap, copy, shallowCopy);
						const done =
							made.op === "set"
								? Reflect.set(copy, prop, made.value)
								: made.op === "define"
									? Reflect.defineProperty(copy, prop, made.descriptor)
									: Reflect.deleteProperty(copy, prop);
						if (done) kept(made);
						return done;
					};
				} else {
					sinkMemo = kept;
				}
				return sinkMemo;
			};
			// A member that stands fixed (`configurable: false` — the run's, or one beneath it) takes a definition or a
			// deletion as an ordinary object decides it, and nothing beneath it is asked: the resolver answers, and the
			// run keeps what it left (see `keep`). The node is not asked, so a definition or a deletion its own member
			// cannot take is the run's answer, not its error. A write on a node the run wrote or owns a tree of, one a
			// host change already made, and one a closing closed are decided where they were. A definition an inner run
			// passes on goes to the sink of the run that made it, as every change of that run does (#1601).
			if (!closed() && !instanceMade && !forked() && !(local && real !== undefined) && (op === "define" || op === "delete")) {
				const stands = standsFor(prop);
				if (stands !== null && stands.configurable === false) {
					mayWriteSetter(prop, payload);
					if (op === "delete") return false;
					// A definition or a deletion keeps the name as it was given: a dot means a path only for an
					// assignment that goes through `setOwnedProperty` (#1601).
					return sinkOf()({ op, descriptor: { __proto__: null, ...payload } });
				}
			}
			if (forked()) {
				refuseRunProxyChange(current());
				return apply(current());
			}
			// A node the run wrote is the run's own: the change is made on it, by its own checks. What the run holds of
			// its own (a value it stored), or a run's view of instance state (#1567), is the run's own to write. A node
			// view the run stored as a reference (#1577) is not: its write is kept by the record, as a write through the
			// node's own path is.
			if (local && real !== undefined && realIsOwn(real)) {
				refuseRunProxyChange(real);
				return apply(real);
			}
			// A definition that fixes a member of api structure is refused, as on the node outside a run: once the node has let
			// the writer through, before the run keeps anything. Whether a definition that leaves `configurable` out makes a
			// new member (and so fixes it) is told by what the run reads, which may hold a member the instance does not.
			let refusesFixed = false;
			if (op === "define" && payload !== null && typeof payload === "object" && isStructure()) {
				if (!("configurable" in payload)) {
					const seen = Reflect.getOwnPropertyDescriptor(view, prop);
					payload = { __proto__: null, ...payload, configurable: seen !== undefined && seen.configurable === true };
				}
				refusesFixed = payload.configurable === false;
			}
			const sink = refusesFixed ? () => refuseViewClose("STRUCTURE_CLOSE_WHERE_DEFINE_VIEW", concatLists(parts, [String(prop)])) : sinkOf();
			// An outer run's view: the change goes through it, kept by this run. A change the host made on the instance already
			// (#936) is only kept: the outer view would make it a second time, running a setter again.
			if (instanceMade && WeakMapMethods.has(RUN_OF_VIEW, real)) {
				const held = op === "set" ? forwardedTo(real, () => Reflect.getOwnPropertyDescriptor(real, prop)) : undefined;
				if (held !== undefined && !("value" in held)) return true;
				return sink(
					op === "set" ? { op, value: payload, ran: true } : op === "define" ? { op, descriptor: { __proto__: null, ...payload } } : { op }
				);
			}
			if (WeakMapMethods.has(RUN_OF_VIEW, real)) {
				const previous = delegatedRunSink;
				const previousRecord = delegatedRunRecord;
				// A member this run's record holds decides the write before the view this one reads through does (#1493):
				// the record the write is kept in is this run's, so its answer — even "nothing for the member" — is the
				// one the write goes on with, however many views it passes through. Each run the write passes through
				// answers with its own entry, and only one with none for the key passes the question on: an undecided
				// answer is replaced with this run's own (#1601), and one already decided stays carried.
				if (op === "set" && (previousRecord === null || previousRecord.decided === undefined))
					delegatedRunRecord = {
						decided: recordWritableOf(prop),
						data: recordDataOf(prop)
					};
				delegatedRunSink = sink;
				try {
					// The outer view's own copy-on-write access for this run, not a use of it by this run's code (see takeForward).
					// A view of the run this one was opened in answers the write as this run's start read its record, as its
					// reads do (see readThroughOuter): a change it made after this run opened decides nothing of it (#1601).
					// A view of another run decides as it stands, as a use of that run's view is.
					return WeakMapMethods.get(RUN_OF_VIEW, real) === run.parent
						? readThroughOuter(() => forwardedTo(real, () => apply(real)))
						: forwardedTo(real, () => apply(real));
				} finally {
					delegatedRunSink = previous;
					delegatedRunRecord = previousRecord;
				}
			}
			const apiManager = slothlet.handlers.apiManager;
			const writers = () => trustedRootOwn.writersOf(runningStore() ?? {});
			if (real === undefined) {
				// A namespace only the run wrote: a write below it is checked as a write at its full path. A member the
				// run's record holds decides the write before the instance does (#1493), as at the root: the answer is
				// handed back, so a refused strict assignment throws as on a plain object. A name with a dot is a path
				// only: next answers it through `setOwnedProperty`, asking nothing about the literal dotted name the
				// record may hold (#1601).
				const path = ArrayMethods.join(concatLists(parts, [String(prop)]), ".");
				if (op === "set" && typeof prop === "string" && splitText(prop, ".").length > 1) {
					return runWrite(slothlet.boundApi, path, sink, () => apiManager.setOwnedProperty(path, payload, writers()));
				}
				if (op === "set" && typeof prop === "string") {
					const nsDecided = writeDecisionOf(prop);
					return runWrite(
						slothlet.boundApi,
						path,
						sink,
						() => apiManager.setOwnedProperty(path, payload, writers()),
						nsDecided,
						nsDecided === true ? delegatedRecordDataOf(prop) : undefined
					);
				}
				const writing = writers();
				for (let index = 0; index < writing.length; index++)
					if (writing[index]) apiManager.assertOwnedWrite(concatLists(parts, [String(prop)]), writing[index]);
				return sink(op === "delete" ? { op } : { op, descriptor: payload });
			}
			if (atInstanceRoot && op === "set") {
				// A name with a dot is a path only: next answers the assignment through `setOwnedProperty`, asking
				// nothing about the literal dotted name the root may hold (#1601).
				if (typeof prop === "string" && splitText(prop, ".").length > 1) {
					return runWrite(slothlet.boundApi, prop, sink, () =>
						apiManager.setOwnedProperty(String(prop), unwrapSelfView(payload), writers())
					);
				}
				// The record's answer decides the write first (#1493): a member it holds read-only, or as an accessor
				// with no setter, refuses it with the ownership check answered first (#1601), and a member it holds
				// writable — one the run made writable again, or wrote, or removed — takes it whatever the root holds.
				const decided = writeDecisionOf(prop);
				if (decided === false) {
					mayWriteSetter(prop, payload);
					return false;
				}
				// A member an entry of the record holds as an accessor runs its setter — the run's own, or one the
				// record kept of the root's — and the record keeps none of it, as on a plain object (#1601). A write an
				// inner run passed on is the deciding run's data write already: this run's own accessor answers nothing.
				if (decided === true && delegatedRunRecord === null) {
					const recorded = recordDescriptorOf(prop);
					if (recorded !== null && !("value" in recorded)) {
						if (typeof recorded.set !== "function") return false;
						mayWriteSetter(prop, payload);
						runSetter(prop, unwrapSelfView(recorded.set), view, payload);
						return true;
					}
				}
				// A member the record has nothing for is the root's to answer, as the same assignment to the api object
				// decides it: an accessor the root holds runs its setter (the host's, with the view as `this`, and the
				// record keeps none of it), one with no setter refuses, and a data member or a new key goes through
				// `setOwnedProperty`. A symbol is no api path of its own (#625): the write is made on the api root as
				// an assignment on it is, with the record's decision the write through `setOwnedProperty` meets (#1601).
				if (decided === undefined) {
					const stands = standsFor(prop);
					if (stands !== null && !("value" in stands)) {
						if (typeof stands.set !== "function") return false;
						mayWriteSetter(prop, payload);
						runSetter(prop, unwrapSelfView(stands.set), view, payload);
						return true;
					}
				}
				return runWrite(
					slothlet.boundApi,
					prop,
					sink,
					() =>
						typeof prop === "string"
							? apiManager.setOwnedProperty(String(prop), unwrapSelfView(payload), writers())
							: Reflect.set(real, prop, payload),
					decided,
					decided === true ? delegatedRecordDataOf(prop) : undefined,
					openingRootDescriptor
				);
			}
			// A node the instance closed after the run started took the change when the run started: the run keeps it as
			// the node took it then. The run's own record decides a write first (#1493), as on an open node: a member
			// it holds writable — one the run made writable again, or wrote, or removed — takes it whatever the node
			// took when it closed, one it defined read-only, or as an accessor with no setter, refuses, and the
			// snapshot decides only for a member the record has nothing for.
			const version = atInstanceRoot ? null : snapshotOf();
			if (version !== null && version.extensible === true && !nodeOpen(real)) {
				const held = MapMethods.get(version.members, prop);
				if (op === "set") {
					const decided = writeDecisionOf(prop);
					if (decided === false || (decided === undefined && held !== undefined && !held.live && !held.writable)) {
						// The ownership and permission check comes before the refusal (#1601): a member the rule denies
						// answers PERMISSION_DENIED however the member the node took holds the write, as the write on an
						// open node does. A symbol member is decided by the record the same way a string one is (#1601).
						mayWriteSetter(prop, payload);
						return false;
					}
				}
				return runWriteSinceClosed(real, prop, op, payload, sink);
			}
			const node = atInstanceRoot ? slothlet.boundApi : nodeWrapperOf(real);
			// A definition that fixes the member (`configurable: false`) is checked by the node as one that does not: the node
			// hands the change to the run's record and makes none, and a proxy answering true for a fixed member it does not hold
			// is refused by the engine. The record keeps the definition as it was given (#936).
			// The host's change was just made on the instance (a fixed member is on the node by then, and an accessor or a trap
			// of the module's ran there), and the run keeps it as the host's: recorded as made, running nothing again.
			if (instanceMade) {
				// A member the node holds as an accessor keeps nothing: the setter ran on the instance, and the run reads the
				// accessor as it reads one on a tree it owns.
				if (op === "set" && viewAccessor(real, prop) !== null) return true;
				return sink(
					op === "set"
						? {
								op,
								value: node === null || typeof node.___wrapOnSet !== "function" ? payload : node.___wrapOnSet(prop, payload),
								ran: true
							}
						: op === "define"
							? { op, descriptor: { __proto__: null, ...payload } }
							: { op }
				);
			}
			if (op === "define" && !atInstanceRoot && payload !== null && typeof payload === "object" && payload.configurable === false) {
				return runWrite(
					node,
					prop,
					(made) =>
						sink(made.op === "define" ? { ...made, descriptor: { __proto__: null, ...made.descriptor, configurable: false } } : made),
					() => Reflect.defineProperty(real, prop, { __proto__: null, ...payload, configurable: true })
				);
			}
			// A member the node holds writable and non-configurable, fixed read-only by the run: the run keeps the definition, and the
			// node's shell (the host's) stays as it is, so the node is handed a definition its engine accepts (the member's other
			// attributes as they are) and the run's record and the view's shell take the read-only form.
			if (op === "define" && !atInstanceRoot && payload !== null && typeof payload === "object" && payload.writable === false) {
				const heldNow = Reflect.getOwnPropertyDescriptor(real, prop);
				if (heldNow !== undefined && !heldNow.configurable && "value" in heldNow && heldNow.writable === true) {
					const asked = { __proto__: null, ...payload };
					delete asked.writable;
					const done = runWrite(
						node,
						prop,
						(made) => sink(made.op === "define" ? { ...made, descriptor: { __proto__: null, ...made.descriptor, writable: false } } : made),
						() => Reflect.defineProperty(real, prop, asked),
						writeDecisionOf(prop)
					);
					if (done) {
						const have = Reflect.getOwnPropertyDescriptor(shell, prop);
						if (have === undefined || have.configurable)
							Reflect.defineProperty(shell, prop, {
								__proto__: null,
								value: readMember(prop, view),
								writable: false,
								enumerable: "enumerable" in payload ? payload.enumerable === true : heldNow.enumerable,
								configurable: false
							});
						else if (have.writable === true && "value" in have)
							Reflect.defineProperty(shell, prop, { __proto__: null, ...have, writable: false });
					}
					return done;
				}
			}
			// A member the run's record holds decides the write before the node does (#1493): what the record holds it
			// with — or, for a write an inner run's view passes on, what the record keeping it holds it with — decides
			// first, and the node decides only for a member the record has nothing for. A symbol member is decided the
			// same way a string one is (#1601).
			const nodeDecided = op === "set" ? writeDecisionOf(prop) : undefined;
			return runWrite(node, prop, sink, () => apply(real), nodeDecided, nodeDecided === true ? delegatedRecordDataOf(prop) : undefined);
		};
		/**
		 * The accessor a node's value inherits for a member, from where the run reads the chain as of its start (see
		 * {@link inheritedAtStart}), or from the value's own chain when the run holds no snapshot of it: undefined for a
		 * member the chain holds as data, one the value holds itself, one a node or a Proxy in the chain answers for
		 * itself, or one the chain does not hold at all — those stay data writes.
		 * @param {object} node - The node, as the view reads through it.
		 * @param {string|symbol} prop - The member.
		 * @returns {{wrapper: object, set: (Function|undefined)}|undefined} The accessor's setter, or undefined.
		 * @private
		 */
		const inheritedWriteAccessor = (node, prop) => {
			if (typeof prop !== "string" || prop === "__proto__" || isFrameworkReservedKey(prop)) return undefined;
			const wrapper = nodeWrapperOf(node);
			if (wrapper === null) return undefined;
			const impl = wrapper.____slothletInternal.impl;
			if (impl === null || (typeof impl !== "object" && typeof impl !== "function") || util.types.isProxy(impl)) return undefined;
			const version = snapshotOf();
			const atStart = version !== null ? inheritedAtStart(node, version, snap, prop, true) : undefined;
			if (atStart !== undefined && atStart.found) {
				// A Proxy the chain held at start answers for itself, as the walk below stops for one (#1445): nothing of
				// it runs as a write's accessor.
				if (
					util.types.isProxy(atStart.from) &&
					(isModuleProxy(atStart.from) || isModuleStandIn(atStart.from) || isCompositionLayer(atStart.from))
				)
					return undefined;
				const described = Reflect.getOwnPropertyDescriptor(atStart.from, prop);
				if (described === undefined || "value" in described) return undefined;
				return { wrapper, set: described.set };
			}
			// The chain the value itself inherits from, read off the impl: the node's and the run view's prototypes are
			// gated reads (a class's prototype is the module's code, held to the call of the node), and a write lookup
			// reads descriptors only. A Proxy on the chain answers for itself: its traps are the module's code (see
			// isModuleProxy), so nothing of it runs as a write's accessor — the walk stops there, and the member is
			// written as data. A view of slothlet's own that is not a wrapper's own forwards: its descriptors are the
			// node's, read without running module code (#1445).
			for (
				let at = Reflect.getPrototypeOf(impl);
				at !== null &&
				!isLanguagePrototype(at) &&
				!(util.types.isProxy(at) && (isModuleProxy(at) || isModuleStandIn(at) || isCompositionLayer(at))) &&
				resolveWrapper(at) === null;
				at = Reflect.getPrototypeOf(at)
			) {
				let described;
				try {
					described = Reflect.getOwnPropertyDescriptor(at, prop);
				} catch {
					// A holder that refuses to be described is written as data: the walk takes no accessor from it. Plain
					// JavaScript would surface the trap's exception here; the write is kept inside the run instead — a
					// divergence from the plain twin, on purpose: the walk is a lookup, and a refusing holder gives it
					// nothing to run.
					return undefined;
				}
				if (described === undefined) continue;
				return "value" in described ? undefined : { wrapper, set: described.set };
			}
			return undefined;
		};

		/**
		 * Make a change to the node itself through the view: checked by the node as a write at its path, and kept by the
		 * run (a prototype the view then reports, or the view closed).
		 * @param {"prototype"|"close"} op - The change.
		 * @param {object|null} [prototype] - The prototype, for `"prototype"`.
		 * @param {function(object): boolean} [sink] - Where an inner run's view keeps the change, when it hands it on.
		 * @returns {boolean} Whether it was made.
		 */
		const nodeChange = (op, prototype, sink) => {
			const keepHere = sink === undefined;
			sink ??= (made) => {
				if (made.op === "prototype") {
					// A run opened in this one reads the prototypes this one gave as they were when it opened.
					if (snap !== null) beforeChange(snap, run.protos, shallowCopy);
					MapMethods.set(run.protos, key, made.prototype);
					// Kept in the order made, for the tree the run gets later (see run.adopted).
					listPush(run.log, {
						__proto__: null,
						op: "prototype",
						parts: listCopy(parts),
						prop: null,
						prototype: made.prototype,
						tick: ++RUN_CHANGE_TICK
					});
				} else if (made.op === "close" && !local && parts.length !== 0) {
					// Kept in the order made, for the tree the run gets later (see run.adopted, #1133).
					listPush(run.log, { __proto__: null, op: "close", parts: listCopy(parts), prop: null, tick: ++RUN_CHANGE_TICK });
				}
				return true;
			};
			if (op === "close" && isStructure()) {
				const innerSink = sink;
				sink = (made) => {
					if (made.op === "close") refuseViewClose("STRUCTURE_CLOSE_WHERE_CLOSING_VIEW", parts);
					return innerSink(made);
				};
			}
			// A node the run wrote is the run's own: the change is made on it. What the run holds of its own (a value it
			// stored), or a run's view of instance state (#1567), is the run's own to change; a node view the run stored
			// as a reference (#1577) is not, and the change is kept the way a change through the node's own path is.
			if (local && real !== undefined && realIsOwn(real)) {
				refuseRunProxyChange(real);
				if (!keepHere) return sink({ op, prototype });
				return op === "prototype" ? Reflect.setPrototypeOf(real, prototype) : Reflect.preventExtensions(real);
			}
			// An outer run's view: the change is checked through it, kept by this run.
			const outer = WeakMapMethods.get(RUN_VIEW_NODE_CHANGES, real);
			if (outer !== undefined) return outer(op, prototype, sink);
			if (real === undefined) {
				// A namespace only the run wrote: checked as a write at its path.
				const apiManager = slothlet.handlers.apiManager;
				const writing = trustedRootOwn.writersOf(runningStore() ?? {});
				for (let index = 0; index < writing.length; index++) if (writing[index]) apiManager.assertOwnedWrite(parts, writing[index]);
				return sink({ op, prototype });
			}
			// The root is the instance's api, which keeps its prototype and stays open for a run: closing the root's view
			// closes the run's view, and a prototype is taken only as the one it has.
			if (atInstanceRoot) return op === "close" ? sink({ op }) : Reflect.getPrototypeOf(view) === prototype;
			const node = nodeWrapperOf(real);
			if (node === null) return false;
			// The host's prototype change or closing through a view of a key the run borrows (#936) reaches the instance's node,
			// as the host's change through api does, and is kept by the run too (see change).
			if (host && !forked() && borrowedHere() && borrowHostWriter(real)) {
				const raw = instanceNodeOf(real);
				HOST_CHANGE_DEPTH++;
				let done;
				try {
					done = asInstance(slothlet, () => (op === "prototype" ? Reflect.setPrototypeOf(raw, prototype) : Reflect.preventExtensions(raw)));
				} finally {
					HOST_CHANGE_DEPTH--;
				}
				if (!done) return false;
			}
			// A node the instance closed after the run started took either change when the run started: the run keeps it as
			// the node took it then, checked as a write at the node's path.
			const version = snapshotOf();
			if (version !== null && version.extensible === true && !nodeOpen(real)) return runWriteSinceClosed(real, null, op, prototype, sink);
			// Both changes are checked as the node checks a prototype set on it (closing is the same write): the views
			// between the reader and the node each decide it as they decide one, and the node hands it to the sink.
			// Closing goes that way too, as no view between may answer a close it did not make itself.
			return runWrite(
				node,
				null,
				(made) => sink(op === "close" ? { op } : made),
				() => Reflect.setPrototypeOf(real, op === "prototype" ? prototype : Reflect.getPrototypeOf(real))
			);
		};

		/**
		 * A function's own `prototype` read once the run has a tree of its own: the run's view of it, the same one the run
		 * was handed before (see handOut), since the run's tree shares the prototype with the instance. Anything else is
		 * handed out as read.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What was read.
		 * @returns {*} The value handed out.
		 */
		const forkedPrototype = (prop, value) => {
			if (prop !== "prototype" || !callable || local || value === null || typeof value !== "object") return value;
			return frameworkViewAt(concatLists(parts, [prop]), value, false, true);
		};
		/**
		 * A value read once the run has a tree of its own: a node of that tree as the run's view of it, which reads and
		 * writes the node as it is (see forked) and hands out a class's `prototype` as the run's view of it (see
		 * forkedPrototype); an emitter or `EventTarget` as the shared node, as before the run had a tree of its own.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What was read.
		 * @returns {*} The value handed out.
		 */
		const forkedHandOut = (prop, value) => {
			// A built-in data object the run's tree holds — its copy, which stands unwrapped where a node would, and is the
			// run's own, as of the run's start — is handed to the module reading it as the view is, as the same read answers
			// before the run has a tree of its own (see handOut): a copy holding a private member of its own is read, listed
			// and changed only through the view whose privacy answers for the reader (#2585), and a module the write rules
			// hold at the path is judged as each change through the view is made (#2367). The bare copy — from this get, the
			// member's descriptor, or a closed node's shell — would answer and take the member ungated (#2584).
			if (typeof prop === "string" && value !== null && (typeof value === "object" || typeof value === "function")) {
				const copy = builtinBehind(value);
				if (copy !== null) {
					const writeParts = concatLists(parts, [prop]);
					const writer = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper ?? null;
					if (builtinHandoutRefused(slothlet, writer, copy, writeParts))
						return selfDataView(copy, writer, slothlet, writeParts, undefined, true);
				}
			}
			// A run opened in this one reads through this view and hands out its own views of what it reads (as of its start).
			if (outerReadAt !== null && outerReadAt.run === run) return value;
			// A symbol-keyed method runs for the view's run, whoever calls it (see actingFunction).
			if (typeof prop === "symbol" && typeof value === "function" && !host && !runsNoModuleCode(value))
				return actingFunction(record, value);
			if (typeof prop === "string" && value !== null && (typeof value === "function" || typeof value === "object")) {
				if (!(atRoot && SetMethods.has(RUN_FRAMEWORK_ROOTS, prop)) && isApiNode(value) && !frontsSharedLive(value)) {
					// A member that is the node itself, or a node above it, answers the view the reader came through (#1304).
					const onPath = viewOnPath(parts, value, host);
					if (onPath !== undefined) return onPath;
					return viewAt(concatLists(parts, [prop]), value, local || WeakSetMethods.has(run.local, value), host);
				}
				// A stand-in, or a crossing view, of an ordinary object of a module's, as before the run had a tree of its own.
				if (snap !== null && !local && typeof value === "object" && util.types.isProxy(value)) {
					const viewed = runProxyView(snap, value);
					if (viewed !== value) return viewed;
				}
			}
			return forkedPrototype(prop, value);
		};

		/**
		 * The run's view of an object `new` made through the view: the object is a real instance of the class, with the
		 * class's own prototype, so `instanceof` holds for it everywhere and `Object.getPrototypeOf` reports that
		 * prototype. A member it does not hold itself is read from the run's view of the class's prototype, so it reads
		 * what the run wrote there, and its methods run with the view as `this`. A class with `#private` fields has its
		 * methods run on the object itself, where the fields are. What `new` hands back that is no instance of the class
		 * (an object the constructor returned) is handed out as it is.
		 * @param {*} node - The class's node the object was made through.
		 * @param {*} made - What `new` made.
		 * @returns {*} The view, or `made`.
		 */
		const constructedView = (node, made) => {
			if (made === null || typeof made !== "object" || WeakMapMethods.has(RUN_OF_VIEW, made)) return made;
			const known = WeakMapMethods.get(run.instances, made);
			if (known !== undefined) return known;
			const classPrototype = Reflect.getPrototypeOf(made);
			const prototypeView = Reflect.get(view, "prototype");
			if (prototypeView === classPrototype || prototypeView === null || typeof prototypeView !== "object") return made;
			if (classPrototype !== classPrototypeOf(node) && classPrototype !== WeakMapMethods.get(RUN_VIEW_REALS, prototypeView)) return made;
			return instanceView(made, prototypeView, []);
		};

		/**
		 * The run's view of an object `new` made through the view (see constructedView), as one reader holds the object:
		 * the object itself, a crossing of it, or a stand-in of it. Handed to another module or the host, the view is the
		 * run's view of the object as that reader holds it, so its prototype is the one that reader reads for the class;
		 * each reader holds one view of the object (`family`), so a view handed back is the one it handed on.
		 * @param {object} made - The object as the reader holds it.
		 * @param {object} prototypeView - The run's view of the class's prototype.
		 * @param {Array<object>} family - The run's views of the same object.
		 * @returns {object} The view.
		 */
		const instanceView = (made, prototypeView, family) => {
			const classPrototype = Reflect.getPrototypeOf(made);
			// The object itself, where its `#private` fields are: behind the stand-in or view the module boundary or the runtime
			// made of it. Whether its class declares them is asked of it, not of the stand-in, whose class is the reader's view.
			const crossed = uncross(made);
			const object = WeakMapMethods.get(STAND_IN_RECORDS, crossed)?.original ?? runtime_unwrapClassInstance(crossed);
			const hidden = declaresPrivate(object);
			const own = hidden ? object : made;
			const methods = hidden ? new WeakMap() : null;
			// The class's own prototype, as the object holds it. A stand-in reports the prototype for whoever reads it: the
			// reader's view of it to the reader the view was made for, the class's own prototype to the class's own file (a
			// method of the class running with the view as `this`).
			const objectPrototype = object === made || util.types.isProxy(object) ? classPrototype : Reflect.getPrototypeOf(object);
			// Whether the object still inherits from the class's prototype (the run may give it another).
			const inherits = () => {
				const prototype = Reflect.getPrototypeOf(made);
				return prototype === classPrototype || prototype === objectPrototype;
			};
			const fromObject = (prop) => !inherits() || Objects.hasOwn(made, prop);
			const traps = {
				__proto__: null,
				get(_t, prop, receiver) {
					const value = fromObject(prop) ? Reflect.get(made, prop, receiver) : Reflect.get(prototypeView, prop, receiver);
					if (!hidden || typeof value !== "function") return value;
					let handed = WeakMapMethods.get(methods, value);
					if (handed === undefined) {
						// The class's own method (one the run did not write), on an object the reader holds through a stand-in or
						// view: called as the reader calls it on that stand-in, so it runs on the object and what it returns reaches
						// the reader as it does outside a run.
						const asReaderHolds = object !== made && WeakMapMethods.has(RUN_VIEW_REALS, value);
						handed = new NativeProxy(value, {
							__proto__: null,
							apply: (target, thisArg, args) => {
								const result =
									thisArg !== instance
										? Reflect.apply(target, thisArg, args)
										: asReaderHolds
											? Reflect.apply(Reflect.get(made, prop, made), made, args)
											: Reflect.apply(target, own, args);
								// The object itself, as a method returning `this` hands it back, is the run's view of it.
								return result === own || result === made ? instance : result;
							}
						});
						WeakMapMethods.set(methods, value, handed);
					}
					return handed;
				},
				set(_t, prop, value, receiver) {
					if (fromObject(prop)) return Reflect.set(made, prop, value, receiver);
					return Reflect.set(prototypeView, prop, value, receiver);
				},
				has(_t, prop) {
					if (fromObject(prop)) return prop in made;
					return prop in prototypeView;
				}
			};
			// An instance of a class extending a built-in data type (`class Box extends Map {}`) answers a brand call
			// (`Map.prototype.get.call(view, k)`, and its inherited methods run with the view as `this`) on the object the
			// methods run on (the object itself for a class with `#private` fields), as plain JavaScript answers it: what the
			// object hands back that is the object itself, or holds it, is the view.
			const instance = markSlothletProxy(
				standsForData(own)
					? enrollFront(made, traps, () => objectRoute({ raw: () => own, held: (value) => value }))
					: new NativeProxy(made, traps)
			);
			WeakMapMethods.set(run.instances, made, instance);
			listPush(family, instance);
			WeakMapMethods.set(RUN_INSTANCE_VIEWS, instance, {
				made,
				family,
				remake: (other) => {
					const known = WeakMapMethods.get(run.instances, other);
					if (known !== undefined) return known;
					for (let index = 0; index < family.length; index++) {
						if (sameCrossing(WeakMapMethods.get(RUN_INSTANCE_VIEWS, family[index]).made, other)) return family[index];
					}
					return instanceView(other, prototypeView, family);
				}
			});
			return instance;
		};

		const callTraps = callable
			? {
					// Called with one of the run's views as its receiver, the function runs on that view (see runViewFunction).
					apply: (_t, thisArg, args) =>
						callInRunOf(record, !host, () => {
							// What the caller hands the call it holds as itself: kept or returned, it comes back as it was given.
							noteHandedIn(snap, args);
							// Once the run has a tree of its own the call goes to that tree's node as before: a receiver that is one of
							// the run's views is the node that view reads through.
							if (forked()) {
								// A `#private` class's method runs on the instance itself there too (see callOnRunView).
								const instance = privateCallReceiverOf(thisArg);
								if (instance !== null) {
									const node = nodeAtStart();
									return privateCallResult(
										asRunCall(node, () => Reflect.apply(node, instance, args)),
										instance,
										thisArg
									);
								}
								// A view of another run reaches the method as given: it stands for that run's world, not this run's node.
								const receiver =
									WeakMapMethods.get(RUN_OF_VIEW, thisArg) === run ? (WeakMapMethods.get(RUN_VIEW_REALS, thisArg) ?? thisArg) : thisArg;
								// What the call hands back is held as a call through the view holds it (runResult): an object the
								// module returned as itself is the run's view of it, read as of the run's start, also once the run
								// has a tree of its own (#1269) — as the call's own route holds it (see runRoute).
								const node = nodeAtStart();
								return runResult(asRunCall(node, () => Reflect.apply(node, receiver, args)));
							}
							let instance = null;
							const result = throughRunView(() => {
								instance = privateCallReceiverOf(thisArg);
								const node = nodeAtStart();
								// A method the run's start answers runs as its own module, as a call through the api runs a leaf
								// (#1905): the start's function is the reloaded file's old code, whose frames the walk no longer
								// names, so what it reads would be judged as the caller's. The start's node carries the module the
								// code belongs to (see markHeldNode); the live function's frames still name their file.
								const start = resolveWrapper(node);
								const impl = start?.____slothletInternal?.impl;
								const apply = () =>
									start !== null && typeof impl === "function" && (start.____slothletInternal.epoch ?? 0) < 0
										? enterCall(start, impl, instance ?? thisArg, args)
										: Reflect.apply(node, instance ?? thisArg, args);
								const call = () => forwardedTo(node, () => asRunCall(node, apply));
								// With no run borrowing there is no pass to set.
								if (slothlet._borrowers === 0) return call();
								// The one trap this call makes on a node the run borrows answers as the node itself (see VIEW_PASS).
								const previousPass = VIEW_PASS;
								VIEW_PASS = nodeWrapperOf(node);
								try {
									return call();
								} finally {
									VIEW_PASS = previousPass;
								}
							});
							// Run on the instance, what it returns reaches the caller as outside a run (see callOnRunView).
							return instance === null ? runResult(result) : privateCallResult(result, instance, thisArg);
						}),
					// `new` on the view makes a real instance of the class (the class's own prototype) and hands out the run's view
					// of it, which reads what the run wrote to the prototype (see constructedView). A subclass's own constructor
					// is its own new target, as before.
					construct: (_t, args, newTarget) =>
						callInRunOf(record, !host, () => {
							const node = nodeAtStart();
							const previousPass = VIEW_PASS;
							VIEW_PASS = slothlet._borrowers !== 0 && !forked() ? nodeWrapperOf(node) : null;
							try {
								if (newTarget !== view) return forwardedTo(node, () => asRunCall(node, () => Reflect.construct(node, args, newTarget)));
								return constructedView(
									node,
									forwardedTo(node, () => asRunCall(node, () => Reflect.construct(node, args)))
								);
							} finally {
								VIEW_PASS = previousPass;
							}
						})
				}
			: {};
		// A brand call on the view is the node's, made as the view's own reads are: through the run's view of it (or the
		// run's own tree once it has one), so the node's record gates it and saves the node first for the run.
		const runRoute = () => {
			// A view the run closed (its own closing, or another view's of the node) answers a brand call itself; the
			// content's closing is no closing of the view, which answers through what it reads as before (#1166).
			const to = () => (shutByRun() ? undefined : forked() ? current() : real);
			const through = (call) => (WeakMapMethods.has(RUN_OF_VIEW, real) ? readThroughOuter(call) : throughRunView(call));
			return {
				kind: () => recordOf(to())?.kind(),
				// What the call hands back is held as a call through the view holds it (runResult), so the route equals the
				// member path by construction: a run with a snapshot is never handed the live object.
				answer: (key, args) => {
					const node = to();
					if (recordOf(node) === undefined) return UNHANDLED;
					noteHandedIn(snap, args);
					const answered = through(() => forwardCall(node, view, key, args));
					return answered === UNHANDLED ? answered : runResult(answered);
				},
				construct: (name, args, newTarget) => {
					const node = to();
					return recordOf(node) === undefined ? UNHANDLED : through(() => forwardConstruct(node, view, name, args, newTarget));
				}
			};
		};
		/**
		 * Whether the module running may write `prop` here, as a write to it is checked outside the run: a setter about to run
		 * for a write on a receiver is a write to the member it belongs to. The ownership and write check only — a call a
		 * rule denies refuses calls alone, never a data write (#1601); the check a setter's run meets is `mayCallSetter`'s,
		 * or the node's own when its accessor runs.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - The value written.
		 * @returns {void}
		 * @throws {SlothletError} When the writer may not write it.
		 */
		const mayWriteSetter = (prop, ___value) => {
			const gate = real === undefined ? null : nodeWrapperOf(instanceNodeOf(real));
			const anchor = gate ?? rootGate(slothlet);
			// The path is this view's own: a node not loaded yet is held by its parent's wrapper, whose path is another member's.
			assertOwnedWriteAt(anchor, typeof prop === "string" ? concatLists(parts, [prop]) : parts);
		};
		/**
		 * Whether the module running may call at this view's path, as a call is checked outside the run: the check a setter's
		 * run meets, which a data write never does (#1601).
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - The value written.
		 * @returns {void}
		 * @throws {SlothletError} When the writer may not call the node.
		 */
		const mayCallSetter = (prop, value) => {
			const gate = real === undefined ? null : nodeWrapperOf(instanceNodeOf(real));
			const anchor = gate ?? rootGate(slothlet);
			if (parts.length !== 0) enforceCallAtPath(anchor, ArrayMethods.join(parts, "."), [value]);
		};
		/**
		 * Run a setter on a receiver, with this view's call check first (see `mayCallSetter`): the check every setter's run
		 * meets, wherever the setter belongs. A node's accessor runs as the module the node belongs to — `accessor`'s when
		 * one is given (a member of another node the write reaches), the gate's otherwise; where none runs it — at the root,
		 * or on a namespace only the run wrote — this view runs it itself.
		 * @param {string|symbol} prop - The member the setter belongs to.
		 * @param {Function} set - The setter.
		 * @param {object} receiver - Its `this`.
		 * @param {*} value - The value.
		 * @param {{wrapper: object}|null} [accessor] - The accessor the setter belongs to, when it is another node's.
		 * @returns {void}
		 */
		const runSetter = (prop, set, receiver, value, accessor = null) => {
			mayCallSetter(prop, value);
			const gate = real === undefined || atInstanceRoot ? null : nodeWrapperOf(instanceNodeOf(real));
			if (gate !== null) runViewAccessor(accessor ?? { wrapper: gate }, prop, set, receiver, [value]);
			else {
				const instance = privateCallReceiverOf(receiver);
				asUserCode(slothlet, () => Reflect.apply(unwrapSelfView(set), instance === null ? receiver : instance, [value]));
			}
		};
		/**
		 * The accessor an object inherits for a member, found among plain objects (a proxy answers for itself, and what every
		 * object inherits from the language is left to the language).
		 * @param {object} from - Where the lookup starts.
		 * @param {string|symbol} prop - The member.
		 * @returns {{set: (Function|undefined)}|undefined} The accessor's setter, or undefined for a data member or none.
		 */
		const inheritedAccessor = (from, prop) => {
			for (let at = from; at !== null && at !== NativeObject.prototype && !util.types.isProxy(at); at = Reflect.getPrototypeOf(at)) {
				const found = Reflect.getOwnPropertyDescriptor(at, prop);
				if (found !== undefined) return "value" in found ? undefined : { set: found.set };
			}
			return undefined;
		};
		/**
		 * The accessor the node held when the run started and the instance has taken off it since: the view still reports it, and a
		 * read of it runs its getter as it was then (see readMember).
		 * @param {string|symbol} prop - The member.
		 * @returns {{get: (Function|undefined), set: (Function|undefined)}|undefined} The accessor, or undefined.
		 */
		const startAccessor = (prop) => {
			if (real === undefined || real === null) return undefined;
			const version = snapshotOf();
			const held = version === null ? undefined : MapMethods.get(version.members, prop);
			return held !== undefined && held.accessor !== undefined && !holdsOwnMember(real, prop) ? held.accessor : undefined;
		};
		/**
		 * What the node holds or inherits for `prop` as its module's own: the accessor found among the object's descriptors (a
		 * symbol key, a class's setter); null for a data member, no member, or a module's own Proxy, whose traps a write on a receiver
		 * does not run (see writeOnReceiver).
		 * @param {string|symbol} prop - The member.
		 * @returns {{wrapper: object, set: (Function|undefined)}|null} The accessor, or null.
		 */
		const nodeHolds = (prop) => {
			const wrapper = real === undefined || atInstanceRoot ? null : nodeWrapperOf(real);
			if (wrapper === null) return null;
			const found = wrapper.___implAccessor(prop);
			if (found === null) return null;
			return found.proxy === true ? null : { wrapper, set: found.descriptor.set };
		};
		/**
		 * A write the language hands the view with a receiver of its own (#1278): an object that inherits from the view
		 * writing a member, or `Reflect.set` given a receiver. It lands on the receiver as on an ordinary object: the
		 * member the view reports decides it — a setter runs with the receiver as `this` (as the module the node belongs
		 * to, on the node the run reads through), a read-only member takes no write, and any other member, or one the
		 * view does not hold, is written on the receiver. Nothing of the node's or the run's changes, so the reader needs
		 * no standing on the node and the run keeps nothing.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - The value written.
		 * @param {object} receiver - The object written to.
		 * @returns {boolean} Whether it was made.
		 */
		const receiverSet = (prop, value, receiver) => {
			// Only what the view answers from is the run's `self` delegating: the write on the receiver, and any code it runs (a
			// setter, a trap of the receiver), is the receiver's own business and meets the views it touches for itself.
			const held = Reflect.getOwnPropertyDescriptor(view, prop);
			// What this run sees at the member is what a plain read of it uses: what the run defined or deleted there (`own`), and the
			// prototype it gave the node (`given`), which a member the node does not hold itself is read from.
			const entry = own(prop);
			const gave = given();
			// A member this run neither defined nor deleted, under a prototype it did not give, is the outer run's to answer, as the
			// outer view answers its own write on a receiver: the setter it finds runs there as for this run, which the outer view's
			// call check and write check meet. A node this run closed is this run's to answer.
			if (real !== undefined && WeakMapMethods.has(RUN_OF_VIEW, real) && entry === undefined && gave === null && !closed())
				return asUserCode(slothlet, () => forwardedTo(real, () => Reflect.set(real, prop, value, receiver)));
			if (held === undefined) {
				// The run deleted the member, or gave the node a prototype the member is read from: what the node holds at it is not
				// what the run sees, so the language looks it up along the prototype the view reports.
				const apart =
					entry?.descriptor === null ||
					(gave !== null && (real === undefined || real === null || Reflect.getOwnPropertyDescriptor(real, prop) === undefined));
				const from = Reflect.getPrototypeOf(view);
				if (apart && gave !== null)
					return asUserCode(slothlet, () => Reflect.set(from === null ? NO_MEMBER_HOLDER : from, prop, value, receiver));
				const node = apart ? null : nodeHolds(prop);
				if (node !== null) {
					if (typeof node.set !== "function") return false;
					// A write at the node's real path, as a write by direct path makes it: a reference stored at another path reaches
					// this setter, and the rules on its own path hold.
					const holder = real === undefined ? null : nodeWrapperOf(instanceNodeOf(real));
					if (holder !== null) assertOwnedWrite(holder, prop);
					mayWriteSetter(prop, value);
					runSetter(prop, node.set, receiver, value, node);
					return true;
				}
				const inherited = from === null ? undefined : inheritedAccessor(from, prop);
				if (inherited !== undefined) {
					if (typeof inherited.set !== "function") return false;
					mayWriteSetter(prop, value);
					runSetter(prop, inherited.set, receiver, value);
					return true;
				}
				return asUserCode(slothlet, () => Reflect.set(from === null ? NO_MEMBER_HOLDER : from, prop, value, receiver));
			}
			if ("value" in held)
				return held.writable === true && asUserCode(slothlet, () => Reflect.set(NO_MEMBER_HOLDER, prop, value, receiver));
			if (typeof held.set !== "function") {
				// A root accessor described without its setter to a writer the write check refuses is refused by that check
				// (#1793), as the write outside the run is. Whether the run's own definition names a setter comes from the
				// record's layer for the member (see `recordDescriptorOf`): a definition of an accessor with one, as the
				// entry's `op` said when the record held the change itself (#1601).
				const defined =
					entry === undefined ||
					(entry.descriptor !== null && !("value" in entry.descriptor) && typeof entry.descriptor.set === "function");
				if (atRoot && defined && !forked()) mayWriteSetter(prop, value);
				return false;
			}
			if (forked()) return asUserCode(slothlet, () => Reflect.set(current(), prop, value, receiver));
			// An accessor the run defined is the run's own, which the node holds nothing of: its setter runs on the receiver.
			// The record's resolved layer for the member is an accessor: the run's own, which the node holds nothing of.
			if (entry !== undefined && entry.descriptor !== null && !("value" in entry.descriptor)) {
				mayWriteSetter(prop, value);
				runSetter(prop, held.set, receiver, value);
				return true;
			}
			// An accessor the node held when the run started and the instance has taken off since is still what the view reports: its
			// setter runs, as it was then.
			const started = atInstanceRoot ? undefined : startAccessor(prop);
			if (started !== undefined) {
				if (typeof started.set !== "function") return false;
				// A write at the node's real path, as a write by direct path makes it.
				const holder = real === undefined ? null : nodeWrapperOf(instanceNodeOf(real));
				if (holder !== null) assertOwnedWrite(holder, prop);
				mayWriteSetter(prop, value);
				runSetter(prop, started.set, receiver, value);
				return true;
			}
			const accessor = real === undefined || atInstanceRoot ? null : (startedAccessor(prop) ?? viewAccessor(real, prop) ?? nodeHolds(prop));
			if (accessor !== null && typeof accessor.set === "function") {
				// A write at the node's real path, as a write by direct path makes it: a reference stored at another path reaches
				// this setter, and the rules on its own path hold.
				const holder = real === undefined ? null : nodeWrapperOf(instanceNodeOf(real));
				if (holder !== null) assertOwnedWrite(holder, prop);
				mayWriteSetter(prop, value);
				runSetter(prop, accessor.set, receiver, value, accessor);
				return true;
			}
			if (real !== undefined) return asUserCode(slothlet, () => forwardedTo(real, () => Reflect.set(real, prop, value, receiver)));
			mayWriteSetter(prop, value);
			runSetter(prop, held.set, receiver, value);
			return true;
		};
		/**
		 * The descriptor the content answers for `prop` (undefined when it holds none): the root's saved version when
		 * the instance changed the root since the run started, the run-start snapshot when it changed the node since,
		 * else what the node answers now — the way the member's own descriptor trap reads it when the record holds
		 * nothing for the member.
		 * @param {string|symbol} prop - The member.
		 * @returns {object|undefined} The descriptor.
		 */
		const contentDescriptorAt = (prop) => {
			if (!forked()) {
				if ((real === undefined || real === null) && below(prop))
					return { __proto__: null, value: readMember(prop, view), writable: true, enumerable: true, configurable: true };
				const atStart = rootMember(prop) ? rootVersion() : null;
				if (atStart !== null) {
					const held = Reflect.getOwnPropertyDescriptor(atStart, prop);
					if (held === undefined) {
						if (Objects.hasOwn(slothlet.api, prop)) return undefined;
					} else if ("value" in held) {
						return {
							__proto__: null,
							value: readMember(prop, view),
							writable: held.writable !== false,
							enumerable: held.enumerable === true,
							configurable: true
						};
					} else
						return {
							__proto__: null,
							// A member the root held when the run started is decided for its reader as the root's
							// description is (see rootReaderDescriptor): a member the invariants bind — the
							// root's target holds it fixed — keeps a half the write check refuses as a stand-in
							// that refuses at its call, and one it does not bind drops the half a reader the
							// write check refuses is handed none of (#1921, #1793).
							...readerDescriptor(slothlet, prop, held, held.configurable === false),
							configurable: true
						};
				}
				const version = snapshotOf();
				if (version !== null) {
					const held = MapMethods.get(version.members, prop);
					if (held === undefined) {
						if (holdsOwnMember(real, prop)) return undefined;
					} else if (startAccessor(prop) !== undefined) {
						const { get, set, enumerable } = held.accessor;
						return { __proto__: null, get, set, enumerable, configurable: true };
					} else if (!held.live) {
						// A member the reader may not read is not described, as the node does not describe it.
						let read;
						try {
							read = readMember(prop, view);
						} catch (error) {
							if (error?.code === "PERMISSION_DENIED") return undefined;
							throw error;
						}
						return {
							__proto__: null,
							value: read,
							writable: held.writable,
							enumerable: held.enumerable,
							configurable: true
						};
					}
				}
			}
			const node = nodeAtStart();
			if (node === undefined || node === null) return undefined;
			const desc = WeakMapMethods.has(RUN_OF_VIEW, node)
				? readThroughOuter(() => Reflect.getOwnPropertyDescriptor(node, prop))
				: Reflect.getOwnPropertyDescriptor(node, prop);
			if (!desc) {
				// A member the shell holds fixed stays described as the shell holds it (proxy invariant), whatever the node
				// holds now: a reload may have made the root another kind, and the fixed `prototype` the shell took for the
				// function root still stands (#1739).
				const heldFixed = Reflect.getOwnPropertyDescriptor(shell, prop);
				if (heldFixed !== undefined && !heldFixed.configurable) return heldFixed;
				// A namespace only the run wrote below the node (`self["ns.child"] = …`) is a member it lists, as it reads it.
				if (!forked() && below(prop))
					return { __proto__: null, value: readMember(prop, view), writable: true, enumerable: true, configurable: true };
				return undefined;
			}
			// A member the node holds non-configurable is described so by the view too: the view's shell holds it fixed, the
			// target the proxy's invariants are checked against. A function root's own `prototype` is one of those even though
			// its value is an object (#1739): the function holds it fixed whatever the view virtualizes, so the view answers
			// it as the plain function does — the run's view of it as the value — and a description through `self` answers
			// `configurable: false`, never a descriptor the engine refuses against a target an earlier read fixed.
			if (
				!desc.configurable &&
				!forked() &&
				Reflect.isExtensible(shell) &&
				// An object or function the node holds fixed otherwise stays virtualized in every mode (a mode switched on
				// later could not take it back off the shell).
				((callable && prop === "prototype") ||
					!("value" in desc && desc.value !== null && (typeof desc.value === "object" || typeof desc.value === "function")))
			) {
				const present = Reflect.getOwnPropertyDescriptor(shell, prop);
				if (present === undefined || present.configurable) {
					// An accessor is fixed with the halves the descriptions stand in (see
					// rootReaderDescriptor): the shell is what this view's invariants are checked against,
					// and the stand-ins decide for the halves they stand for by who calls them, so every
					// reader of the view is answered the same halves and a call of one runs under its check
					// (#1921).
					const fixedAccessor = "value" in desc ? null : stoodInDescriptor(slothlet, prop, desc);
					Reflect.defineProperty(
						shell,
						prop,
						"value" in desc
							? {
									__proto__: null,
									value: readMember(prop, view),
									writable: desc.writable,
									enumerable: desc.enumerable,
									configurable: false
								}
							: {
									__proto__: null,
									get: fixedAccessor.get,
									set: fixedAccessor.set,
									enumerable: desc.enumerable,
									configurable: false
								}
					);
				}
				const heldFixed = Reflect.getOwnPropertyDescriptor(shell, prop);
				if (heldFixed !== undefined && !heldFixed.configurable)
					return heldFixed.writable === true && "value" in heldFixed
						? { __proto__: null, ...heldFixed, value: readMember(prop, view) }
						: heldFixed;
			}
			if (!("value" in desc)) {
				// A root accessor held fixed is reported by a tree of the run's own as it is held: it is decided for
				// its reader here, as `self` decides one (see runtime-bridge's describeOwn).
				const decided = !desc.configurable && rootAccessor(prop, desc) ? readerDescriptor(slothlet, prop, desc, true) : desc;
				return { __proto__: null, ...decided, configurable: true };
			}
			return {
				__proto__: null,
				...desc,
				value: forked() ? forkedHandOut(prop, desc.value) : readMember(prop, view),
				configurable: true
			};
		};
		const view = markSlothletProxy(
			enrollFront(
				shell,
				viewTraps(
					record,
					{
						__proto__: null,
						...callTraps,
						get(_t, prop, receiver) {
							if (closed()) {
								// The closing dropped the framework's own inspect member (see dropInspectKey), so a direct read of
								// the key answers as the plain value does: undefined when the value holds none, its own hook when
								// it holds one — as data, the hook; as an accessor, the getter runs (#1166).
								const held = Reflect.getOwnPropertyDescriptor(shell, prop);
								if (held !== undefined && !("value" in held) && typeof held.get === "function") {
									// An accessor the closed shell holds runs gated, as an open view's does: the getter runs as
									// the view's read of it, and what it answers is handed out as the reader's read of it is
									// (#1192) — the shell's own accessor would run for whoever read it, ungated.
									const gate = nodeWrapperOf(real);
									if (gate) enforceRead(gate, prop, undefined);
									return handOut(prop, getterCopy(prop, runViewAccessor({ wrapper: gate }, prop, held.get, receiver, [])), local);
								}
								return Reflect.get(shell, prop, receiver);
							}
							// A key the run borrows (#936) is read at the root as before the run had a tree of its own: the run's own
							// copy of a built-in, not a view of the node.
							if (forked() && !(parts.length === 0 && typeof prop === "string" && keyBorrowed(slothlet, run, prop))) {
								const node = current();
								if (node === null || node === undefined) return undefined;
								// A run opened in this one reads this run's root as of its start on it.
								const atOuterStart = parts.length === 0 && typeof prop === "string" ? ownRootAtOuterRead() : null;
								const held = atOuterStart === null ? undefined : Reflect.getOwnPropertyDescriptor(atOuterStart, prop);
								// A read made on an object that inherits from the view runs a getter with that object as `this` (#1278).
								const on = receiver === view ? node : receiver;
								const value =
									atOuterStart === null
										? Reflect.get(node, prop, on)
										: held === undefined
											? Objects.hasOwn(node, prop)
												? undefined
												: Reflect.get(node, prop, on)
											: "value" in held
												? held.value
												: typeof held.get === "function"
													? Reflect.apply(held.get, on, [])
													: undefined;
								// The node of the run's own tree answers its framework serializer for what the run's tree holds, which leaves out
								// what an outer run wrote in its own tree (#1367): the view walks itself, as an unforked one does.
								if (prop === "toJSON" && !host && own(prop) === undefined) {
									if (
										frameworkSerializerOf(nodeWrapperOf(node)) !== undefined ||
										(typeof value === "function" && WeakSetMethods.has(VIEW_SERIALIZERS, value))
									)
										return viewToJSON;
								}
								if (on === receiver && value === receiver) return value;
								// A member of the root is handed to a reader as `self` hands it, as before the run had a tree of its own: a
								// view keeping who read it, also for a run opened in this one, which reads it through this view.
								if (parts.length === 0 && typeof prop === "string" && !SetMethods.has(RUN_FRAMEWORK_ROOTS, prop))
									return forkedHandOut(prop, selfView(value));
								return forkedHandOut(prop, value);
							}
							if (prop === "toJSON" && !host && real !== null && real !== undefined) {
								const answer = readMember(prop, receiver);
								// A `toJSON` the run wrote or deleted on the node is the run's own, and is handed out as it is.
								if (own(prop) !== undefined) return answer;
								// The view reads through the node as its reader is handed it (a captured view), whose own `toJSON` answer
								// is wrapped for its reader, so the node's own answer tells the framework serializer from a module's own
								// `toJSON`: it is read off the node's proxy. The framework one rebuilds the instance's impl tree, so it
								// leaves the run's writes out (#1367) - the view answers its own walk of itself instead. A module's own
								// `toJSON` is the module's code and is handed out as it is. What an outer run's view answers for itself is
								// the outer view's walk, so it is answered by this view's own.
								// What the outer run's view hands out for its own walk is read off that view itself: the reader is handed it wrapped.
								if (WeakMapMethods.has(RUN_OF_VIEW, real)) {
									let upstream;
									try {
										upstream = Reflect.get(real, prop);
									} catch {
										upstream = undefined;
									}
									if (typeof upstream === "function" && WeakSetMethods.has(VIEW_SERIALIZERS, upstream)) return viewToJSON;
								}
								if (frameworkSerializerOf(nodeWrapperOf(real)) !== undefined) return viewToJSON;
								return answer;
							}
							return readMember(prop, receiver);
						},
						set(_t, prop, value, receiver) {
							// A write reaching the view from an object that inherits from it lands on that object (#1278).
							if (receiver !== view) return receiverSet(prop, value, receiver);
							// `view.__proto__ = x` on a view of a node fronting a module's own object runs the language's own `__proto__`
							// setter on the view, as the node runs it on itself: the prototype is set through the view, and kept by the
							// run. Anywhere else it is a member write, which the node checks as it checks one.
							if (
								prop === "__proto__" &&
								!closed() &&
								!forked() &&
								!local &&
								protoAssignSetsPrototype(real) &&
								Reflect.getOwnPropertyDescriptor(view, prop) === undefined
							) {
								Reflect.apply(ObjectProtoSetter, view, [value]);
								return true;
							}
							// A closed view takes no new key, as on a closed object: the closing is the run's own (#1601).
							if (closed() && Reflect.getOwnPropertyDescriptor(shell, prop) === undefined) return false;
							// A member the run fixed read-only takes no assignment, as on an object: the write is refused, not made and
							// then reported against the shell (#936).
							if (!closed() && !fixedTakesWrite(prop)) return false;
							const made = change("set", prop, value);
							// A member the shell holds fixed, and writable, moves with the write: what the view reads and what it
							// describes agree, as on an object holding it so (#1601).
							if (made && !closed()) {
								const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
								if (fixed !== undefined && !fixed.configurable && "value" in fixed && fixed.writable === true)
									Reflect.defineProperty(shell, prop, { __proto__: null, ...fixed, value: readMember(prop, view) });
							}
							return made;
						},
						defineProperty(_t, prop, descriptor) {
							// A definition of a member the node holds fixed with a value that stands for what it holds (its view, the
							// value itself, or the run's own copy of it) changes nothing: the member stays as it is, and the view
							// reports it as its reads hand it out, so the definition goes through as one. The node
							// decides any other definition, as a write at its path.
							if (!forked() && real !== undefined && descriptor !== null && typeof descriptor === "object" && "value" in descriptor) {
								const fixed = forwardedTo(real, () => Reflect.getOwnPropertyDescriptor(real, prop));
								if (
									fixed &&
									!fixed.configurable &&
									"value" in fixed &&
									!fixed.writable &&
									standsForSameValue(fixed.value, descriptor.value)
								) {
									const shown = Reflect.getOwnPropertyDescriptor(view, prop);
									if (shown !== undefined && "value" in shown) {
										// A closed view's shell already holds the member as its reads hand it out, and the
										// definition's value stands for it: nothing the view answers changes, and the member
										// stays as it is (#1192). An open one fixes it on the shell, as the define leaves it.
										if (closed()) return true;
										Reflect.defineProperty(shell, prop, { __proto__: null, ...shown, configurable: false });
										return true;
									}
								}
							}
							// A closed view takes no new member, as on a closed object: the closing is the run's own (#1601).
							if (
								closed() &&
								descriptor !== null &&
								typeof descriptor === "object" &&
								Reflect.getOwnPropertyDescriptor(shell, prop) === undefined
							)
								return false;
							// A value the run holds as its own (the run's copy of a built-in) is defined as it is: the definition
							// is the run's own, and nothing of it reaches the instance — a member the node holds fixed with a
							// value that stands for what it holds is answered by the first block above.
							// A definition resolves to a fixed member (`configurable: false`, or none named over a member
							// that holds none or is absent — the defaults a new member takes) as one that names it does:
							// the member is fixed either way, on the shell with the attributes the definition leaves. A
							// definition another run's view passes through here is not: the view it left decided what the
							// member takes, and what it shows this view cannot see (#1601).
							// The member as the view shows it is read first, so a member the content holds fixed is on the
							// shell before the definition is decided: a refused one then answers as `Object.defineProperty`
							// answers on an object holding it so — false, with no error — the engine's invariant met by the
							// shell holding what the view reports (#1601).
							const before = descriptor !== null && typeof descriptor === "object" && !closed() ? shownBefore(prop) : undefined;
							// A member the run fixed (`configurable: false`, held on the shell) takes only a definition an object would take
							// there: a refused one changes nothing, so the view and what it reports stay as they were (#936).
							if (!closed() && !fixedTakes(prop, descriptor)) return false;
							// A definition the run makes holds the member fixed by naming it so, or by leaving the
							// writability unnamed over one that stands fixed (its attributes come from the member then).
							// One naming none over a member that stands configurable, or over an absent one, takes what
							// stands or the defaults a new member takes — which the view reports as it reports every
							// member the record holds, configurable, the record refusing to loosen it (#1601).
							const fixing =
								descriptor !== null &&
								typeof descriptor === "object" &&
								!closed() &&
								(descriptor.configurable === false ||
									(delegatedRunSink === null && !("configurable" in descriptor) && before !== undefined && before.configurable === false));
							const made = change("define", prop, descriptor);
							// A member the run fixes names one function for everyone, whichever halves the definition named: the
							// record holds it as a closed member's is held (see shellHalves, #1470).
							const layer = made && fixing ? own(prop) : undefined;
							if (layer !== undefined && layer.descriptor?.configurable === false)
								layer.descriptor = shellHalves(nodeWrapperOf(real), prop, layer.descriptor);
							// A definition that fixes the member (`configurable: false`) is on the shell too, the target the proxy's
							// invariants are checked against: the view reports a fixed member only when its target holds it (#936).
							if (made && fixing) fixOnShell(prop, descriptor, shellHalves(nodeWrapperOf(real), prop, before));
							return made;
						},
						deleteProperty(_t, prop) {
							return change("delete", prop, undefined);
						},
						has(_t, prop) {
							if (closed()) return Reflect.has(shell, prop);
							if (forked()) {
								const node = current();
								const atOuterStart = parts.length === 0 && typeof prop === "string" ? ownRootAtOuterRead() : null;
								if (atOuterStart !== null) return Objects.hasOwn(atOuterStart, prop) || (!Objects.hasOwn(node, prop) && prop in node);
								return node !== null && node !== undefined && prop in node;
							}
							const copy = arrayCopy();
							if (copyAnswers(copy, prop)) return Objects.hasOwn(copy, prop);
							const layer = own(prop);
							if (layer !== undefined) return layer.descriptor !== null;
							if (below(prop)) return true;
							if (real === undefined || real === null) {
								const gave = given();
								return gave !== null && gave.prototype !== null && prop in gave.prototype;
							}
							const version = snapshotOf();
							if (version !== null) {
								if (MapMethods.has(version.members, prop)) return true;
								const inherited = inheritedAtStart(real, version, snap, prop, true);
								if (inherited !== undefined && (inherited.found || !inherited.same))
									return inherited.from !== null && prop in inherited.from;
								if (holdsOwnMember(real, prop)) return false;
							} else if (startable()) {
								const inherited = inheritedAtStart(real, null, snap, prop, false);
								if (inherited !== undefined && !inherited.same) return inherited.from !== null && prop in inherited.from;
							}
							const atStart = rootMember(prop) ? rootVersion() : null;
							if (atStart !== null) {
								if (Objects.hasOwn(atStart, prop)) return true;
								if (Objects.hasOwn(slothlet.api, prop)) return false;
								const from = rootStartPrototype(atStart);
								if (from !== undefined) return from !== null && prop in from;
							}
							const gave = given();
							if (gave !== null && Reflect.getOwnPropertyDescriptor(real, prop) === undefined)
								return gave.prototype !== null && prop in gave.prototype;
							if (WeakMapMethods.has(RUN_OF_VIEW, real)) return readThroughOuter(() => prop in real);
							return prop in nodeAtStart();
						},
						ownKeys() {
							if (closed()) return Reflect.ownKeys(shell);
							const node = nodeAtStart();
							const copy = forked() ? undefined : arrayCopy();
							if (copy !== undefined) {
								// The run's copy of the array lists its elements and `length`; the node's other members follow.
								const listed = setFrom(Reflect.ownKeys(copy));
								for (let index = 0, held = Reflect.ownKeys(node); index < held.length; index++) {
									if (!isArrayIndexKey(held[index]) && held[index] !== "length") SetMethods.add(listed, held[index]);
								}
								return setToArray(listed);
							}
							let keys = setFrom(
								node === undefined || node === null
									? []
									: WeakMapMethods.has(RUN_OF_VIEW, node)
										? readThroughOuter(() => Reflect.ownKeys(node))
										: Reflect.ownKeys(node)
							);
							const version = forked() ? null : snapshotOf();
							if (version !== null) {
								// The members the node held when the run started, in their order, then what else it lists that it does not
								// hold itself.
								const listed = new Set();
								for (const name of mapKeys(version.members))
									if (SetMethods.has(keys, name) || !holdsOwnMember(real, name)) SetMethods.add(listed, name);
								for (const name of setValues(keys))
									if (!SetMethods.has(listed, name) && !holdsOwnMember(real, name)) SetMethods.add(listed, name);
								keys = listed;
							}
							const atStart = forked() ? null : rootVersion();
							if (atStart !== null) {
								// The root lists the members its api held when the run started, in their order then, and the framework's own.
								const listed = new Set();
								for (let index = 0, names = Reflect.ownKeys(atStart); index < names.length; index++)
									if (rootMember(names[index]) || SetMethods.has(keys, names[index])) SetMethods.add(listed, names[index]);
								for (const name of setValues(keys))
									if (!SetMethods.has(listed, name) && !(rootMember(name) && Objects.hasOwn(slothlet.api, name)))
										SetMethods.add(listed, name);
								keys = listed;
							}
							if (!forked()) {
								const members = outerHeld(MapMethods.get(run.writes, key));
								if (members !== undefined) {
									const listed = mapEntriesToArray(members);
									for (let index = 0; index < listed.length; index++) {
										const name = listed[index][0];
										if (listed[index][1].descriptor === null) SetMethods.delete(keys, name);
										else SetMethods.add(keys, name);
									}
								}
								const names = MapMethods.get(run.below, key);
								if (names !== undefined) for (const name of setValues(names)) SetMethods.add(keys, name);
							}
							// The shell's own fixed keys stay listed (proxy invariant).
							for (let index = 0, held = Reflect.ownKeys(shell); index < held.length; index++) {
								const fixed = Reflect.getOwnPropertyDescriptor(shell, held[index]);
								if (fixed && !fixed.configurable) SetMethods.add(keys, held[index]);
							}
							return setToArray(keys);
						},
						getOwnPropertyDescriptor(_t, prop) {
							if (closed()) return Reflect.getOwnPropertyDescriptor(shell, prop);
							const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
							// An array's `length` is fixed on the shell (an array's own is never configurable) and holds the length read.
							if (arrayView && prop === "length" && fixed) return { __proto__: null, ...fixed, value: Reflect.get(view, "length") };
							// A member the run fixed writable holds its value as the view reads it now (see fixOnShell).
							if (fixed && !fixed.configurable && fixed.writable === true && "value" in fixed && !arrayView)
								return { __proto__: null, ...fixed, value: readMember(prop, view) };
							if (fixed && !fixed.configurable) return fixed;
							if (!forked()) {
								const copy = arrayCopy();
								if (copyAnswers(copy, prop)) {
									const held = Reflect.getOwnPropertyDescriptor(copy, prop);
									if (held === undefined) return undefined;
									return { __proto__: null, ...held, value: readMember(prop, view), configurable: true };
								}
								const entry = own(prop);
								if (entry !== undefined) {
									// The member as the record leaves it (see recordDescriptorOf): the attributes the changes
									// for it left, the ones a change that named none coming from the member before it (#1601).
									// The member is no fixed one of the shell's here (that answers above), so the definition
									// reports configurable, as it always has. One the record leaves fixed is on the shell, the
									// target the invariants are checked against: a view that has not pinned it yet takes it
									// from the record, and it answers as the record holds it (#1601).
									const recorded = recordDescriptorOf(prop);
									if (recorded === null) return undefined;
									// A member the record leaves fixed is held on the shell, the target the invariants are
									// checked against, as the shell holds exactly the members the table holds fixed: a view
									// that has not pinned it yet takes it from the record, and it answers as the record holds
									// it (#1601) — the run's own definition naming it so (`named`), or
									// the member that stood beneath a change that named none (`beneath`). A member the run
									// made anew (nothing stood for it, so the fixedness is the defaults a new member takes)
									// reports configurable like every member the record holds does: the view's target holds
									// none of the record's members, and a definition that would loosen it is refused all the
									// same (#1601). The node's version records hold every member they keep configurable, so a
									// member the content holds fixed stands configurable to the run there and the record
									// holds it so; the record never loosens a member it holds fixed.
									if (recorded.configurable === false && entry.pin !== null) {
										const have = Reflect.getOwnPropertyDescriptor(shell, prop);
										if (have === undefined || have.configurable) fixOnShell(prop, recorded, undefined);
										return Reflect.getOwnPropertyDescriptor(shell, prop);
									}
									// The record keeps the halves as the change left them; a root accessor's description is
									// decided for its reader here, as one the root held when the run started is (#1921) — a
									// definition of the run's own as it names them, one the record keeps from the member
									// beneath as the root's description decides them.
									const decided = rootAccessor(prop, recorded)
										? readerDescriptor(slothlet, prop, recorded, entry.pin === "beneath")
										: recordedHalves(nodeWrapperOf(real), prop, recorded);
									const described = { __proto__: null, ...decided, configurable: true };
									if ("value" in described) described.value = readMember(prop, view);
									return described;
								}
							}
							return contentDescriptorAt(prop);
						},
						getPrototypeOf() {
							if (closed()) return Reflect.getPrototypeOf(shell);
							const gave = given();
							if (gave !== null) return gave.prototype;
							// The root reports the prototype it had when the run started, when the instance gave it another since.
							const atStart = atInstanceRoot && !forked() ? rootVersion() : null;
							const from = atStart === null ? undefined : rootStartPrototype(atStart);
							if (from !== undefined) return slothlet.____rootPrototypes.reported(from);
							const node = forked() ? current() : real;
							if (node === undefined || node === null) return Objects.prototype;
							const inherited = startable() ? prototypeAtStart(real, snapshotOf(), snap) : undefined;
							if (inherited !== undefined) return inherited.prototype;
							return WeakMapMethods.has(RUN_OF_VIEW, node)
								? readThroughOuter(() => Reflect.getPrototypeOf(node))
								: Reflect.getPrototypeOf(node);
						},
						setPrototypeOf(_t, prototype) {
							if (closed()) return Reflect.setPrototypeOf(shell, prototype);
							if (forked() && given() === null) return Reflect.setPrototypeOf(current(), prototype);
							return nodeChange("prototype", prototype);
						},
						isExtensible() {
							return !closed();
						},
						// Closing the view fixes the members the run reads now on the view itself, as closing an object fixes
						// what it holds, so the view then answers as a closed object does, and so does every other view of the
						// node in the run (see closedAt). A member the content holds takes the attributes the content gives it
						// (#1166), one the run holds stays as the view reports it. The node stays as it is. Once the run has a
						// tree of its own, the closing is made on that tree's node, the run's own, which every view of it then
						// answers as (#1133).
						preventExtensions() {
							if (closed()) return true;
							// The run's root is the api root's own structure, whatever tree it reads: it stays open as the root does.
							if (forked() && parts.length === 0) refuseStructureClose(slothlet, "STRUCTURE_CLOSE_WHERE_CLOSING_VIEW_ROOT", "");
							if (forked()) {
								const node = treeNode();
								if (node !== null) {
									if (!Reflect.preventExtensions(node)) return false;
									return closed();
								}
							}
							// Closing the node is a write at its path, checked before the view closes.
							if (!forked() && !nodeChange("close")) return false;
							if (arrayView) shell.length = Reflect.get(view, "length");
							const keys = Reflect.ownKeys(view);
							for (let index = 0; index < keys.length; index++) {
								let described;
								try {
									described = Reflect.getOwnPropertyDescriptor(view, keys[index]);
								} catch {
									continue;
								}
								const held = memberForShell(keys[index]);
								// A member neither the content's sources nor the run's answer is none of the value's when it is
								// the framework's own (the node's inspect hook among them): the closed shell holds nothing the
								// plain value does not (#1166).
								if (
									described &&
									held === undefined &&
									!runHeld(keys[index]) &&
									(keys[index] === INSPECT_KEY || isFrameworkReservedKey(keys[index]))
								)
									continue;
								if (described) {
									const given = held ?? { __proto__: null, ...described, configurable: true };
									Reflect.defineProperty(shell, keys[index], shellHeld(keys[index], shellHalves(nodeWrapperOf(real), keys[index], given)));
								}
							}
							Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(view));
							dropInspectKey();
							const done = Reflect.preventExtensions(shell);
							if (!forked()) {
								// A run opened in this one reads the nodes this one closed as they were when it opened.
								if (snap !== null) beforeChange(snap, run.closes, shallowCopy);
								MapMethods.set(run.closes, key, { __proto__: null, node: nodeOfView(real), view });
							}
							return done;
						}
					},
					!host
				),
				runRoute
			)
		);
		/**
		 * Whether the run has changed nothing the view reads at this node or below it, and the instance has changed nothing a
		 * run reads since this one started: the node's own serializer then answers what the view holds (#1367).
		 * @returns {boolean} True when nothing differs.
		 */
		// The answer the node's tree gave at the instance's last count of saved changes: a tree no object of which has changed
		// since answers the same, so it is read again only after one has.
		let walkedAt = -1;
		let walked = false;
		const untouched = () => {
			if (snap === null || snap.closed || snap.parent !== null || run.forked || atInstanceRoot || local) return false;
			if (snap.copyList.length !== 0) return false;
			// What the run wrote is looked at first: it costs the records of the run, where reading the node's tree costs
			// the tree.
			const under = `${key}${RUN_PATH_SEPARATOR}`;
			const helds = [run.writes, run.below, run.protos, run.closes, run.arrays, run.synthetic, run.nsEntries];
			for (let index = 0; index < helds.length; index++) {
				for (const name of mapKeys(helds[index])) if (key === "" || name === key || StringMethods.startsWith(name, under)) return false;
			}
			if (run.nsLog.length !== 0) return false;
			const held = nodeWrapperOf(instanceNodeOf(real));
			if (held === null) return false;
			if (walkedAt === snap.instance.saves) return walked;
			walked = subtreeAsStarted(held, snap);
			walkedAt = snap.instance.saves;
			return walked;
		};
		// An own `__proto__` key is data like any other: assigning it would set the result's prototype and drop the key, so it
		// is defined, as the node's own serializer defines it (#1441).
		const putMember = (shape, name, value) => {
			if (name !== "__proto__") shape[name] = value;
			else Objects.defineProperty(shape, name, { __proto__: null, value, writable: true, enumerable: true, configurable: true });
		};
		/**
		 * Answer the walk of a node's view that a member of a result holds, inside the walk that reached it (#1441):
		 * what the reader's JSON would ask the member's `toJSON` for, this walk builds here, so a node met again inside
		 * the walk points at the result built for it and the reader's JSON throws the circular `TypeError` plain JS
		 * throws. A member whose `toJSON` is not a run view's own (a module's own, or one a prototype holds) stays for
		 * the reader's JSON to handle.
		 * @param {object|Array} shape - The result being built.
		 * @param {Map<object, object>} results - The results built so far in this walk.
		 * @returns {void}
		 */
		const inlineNodeViews = (shape, results) => {
			const names = Objects.keys(shape);
			for (let index = 0; index < names.length; index++) {
				const value = shape[names[index]];
				if (value === null || (typeof value !== "object" && typeof value !== "function")) continue;
				if (!WeakMapMethods.has(RUN_OF_VIEW, value)) continue;
				// A nested node whose `toJSON` is the module's own — its own, one it inherits, or an accessor anywhere on
				// its prototype chain — is left for the reader's JSON: found by descriptors, with nothing of the module's
				// run to read it. One whose chain holds none is the framework's serializer to answer, and the nested walk
				// builds its shape here, inside the walk that reached it.
				const nestedReal = WeakMapMethods.get(RUN_VIEW_REALS, value);
				if (!nestedWalkable(nestedReal)) continue;
				const walk = WeakMapMethods.get(RUN_WALKS, value);
				if (walk === undefined) continue;
				const built = walk(results);
				if (built !== undefined) putMember(shape, names[index], built);
			}
		};
		/**
		 * Whether a nested node's `toJSON` is the framework's to answer, by descriptors alone: no level of the value's
		 * prototype chain defines one — its own, one it inherits, or an accessor — and no level of the chain is a
		 * module's own Proxy, whose answers are the module's. Reading none of it runs.
		 * @param {*} real - What the nested view reads through.
		 * @returns {boolean} True when the nested walk is the one to build its shape.
		 */
		const nestedWalkable = (real) => {
			if (real === null || (typeof real !== "object" && typeof real !== "function")) return true;
			// A node over a built-in with a `toJSON` of its own (a `URL`) answers it through its read alone: the value the
			// node stands over is what says so.
			const over = nodeWrapperOf(instanceNodeOf(real))?.____slothletInternal.impl;
			return chainWalkable(real) && (over === null || typeof over !== "object" || chainWalkable(over));
		};
		const chainWalkable = (start) => {
			// The chain is read on the plain value behind the view, never through the view's own traps: a class's prototype
			// is gated code (its `constructor` a reader may not call), and the walk's decision runs none of it — what the
			// gated read would refuse, the reader's own JSON answers at the member, as the reader's own walk does.
			let at = nodeWrapperOf(instanceNodeOf(start))?.____slothletInternal.impl ?? start;
			for (let depth = 0; depth < 64 && at !== null && (typeof at === "object" || typeof at === "function"); depth++) {
				// The chain holds a module's own Proxy behind any of the forms the build hands it out as: the stand-in
				// over it, a layer laid over it, a view of a serialized value standing for it — its members are decided
				// by path like the Proxy's own are (#1994), so the walk stops there either way.
				if (isModuleProxyMember(at)) return false;
				if (Reflect.getOwnPropertyDescriptor(at, "toJSON") !== undefined) return false;
				at = Reflect.getPrototypeOf(at);
			}
			return true;
		};
		/**
		 * Whether a member the walk lists is enumerable, answered without reading its value (#2418): the run's own
		 * entry for it first, then the answer of an outer run's view — a descriptor asked through its trap fills the
		 * value in through a full gated read, which a reader whose rules name `**:read` alone refuses — then the
		 * descriptor of what this view reads through. The node behind the views is never read: a member the outer run
		 * defined not enumerable would come back.
		 * @param {string|symbol} prop - The member.
		 * @returns {boolean|undefined} Whether the member is enumerable; undefined when nothing here answers.
		 */
		const enumerableOf = (prop) => {
			const entry = own(prop);
			if (entry !== undefined) return entry.descriptor !== null && entry.descriptor.enumerable !== false;
			if (WeakMapMethods.has(RUN_OF_VIEW, real)) {
				const outer = WeakMapMethods.get(RUN_MEMBER_ENUMS, real);
				return outer === undefined ? undefined : outer(prop);
			}
			// A closed node describes a member by a read made as the reader, refused to one that may not read it: nothing
			// here answers then, and the walk takes the member for the view over its shape to decide.
			let described;
			try {
				described = real === undefined || real === null ? undefined : Reflect.getOwnPropertyDescriptor(real, prop);
			} catch (error) {
				if (error?.code !== "PERMISSION_DENIED") throw error;
			}
			return described === undefined ? undefined : described.enumerable;
		};
		/**
		 * Fill the shape with the members the view reports, reading each once (#1441): a member the run wrote answers as
		 * the view's own read does, a plain primitive the run started with answers from the version it was saved in
		 * (what the node holds now reads the same whether it changed since or not), and everything else is read through
		 * the view's own descriptor — the value its read answers, with an accessor run only for one the node still
		 * holds, so its live-adopted early return is never skipped. A member this reader may not read is left out, as
		 * the node's serializer leaves one out.
		 * @param {object} shape - The result object to fill.
		 * @returns {void}
		 */
		const fillShape = (shape, codeKeys) => {
			// The names the walk takes: the node's own listing, read with no gate and none of the module's code run —
			// the shell's own keys, less the framework's internals and what the run deleted, and, while the run reads as
			// of its start, only what the node held then — with what the run wrote added, from the view's own listing. A
			// name the maker is denied is in the node's listing, so what the maker is denied is not missing for a reader
			// who may read it; the view over the shape decides each member for whoever reads it.
			const node = nodeWrapperOf(instanceNodeOf(real));
			const version = snapshotOf();
			const listing = node === null || node === undefined ? setFrom([]) : setFrom(Reflect.ownKeys(node));
			const entries = MapMethods.get(run.writes, key);
			const gone = setFrom([]);
			const recorded = entries === undefined ? [] : mapEntriesToArray(entries);
			for (let index = 0; index < recorded.length; index++)
				if (recorded[index][1].descriptor === null) SetMethods.add(gone, recorded[index][0]);
			for (let index = 0, heldList = setToArray(listing); index < heldList.length; index++) {
				const held = heldList[index];
				if (
					typeof held !== "string" ||
					StringMethods.startsWith(held, "___") ||
					SetMethods.has(gone, held) ||
					(version !== null && !MapMethods.has(version.members, held))
				)
					SetMethods.delete(listing, held);
			}
			// A closed node's listing describes each member it holds, by a read made as the reader, and is refused to one
			// that may not read a member. The walk reads as nobody, so there the names the run wrote are taken from its own
			// record of them.
			let added;
			try {
				added = Reflect.ownKeys(view);
			} catch (error) {
				if (error?.code !== "PERMISSION_DENIED") throw error;
				added = [];
				for (let index = 0; index < recorded.length; index++)
					if (recorded[index][1].descriptor !== null) listPush(added, recorded[index][0]);
			}
			// The order is the view's own, the value's, where the view lists every member: the node holds a member from its
			// first read on, so the order of its keys is that of the reads. A view that leaves members out for the maker does
			// not say where they belong, so there the node's order stands.
			const viewed = setFrom(added);
			const held = setToArray(listing);
			let whole = true;
			for (let index = 0; whole && index < held.length; index++) whole = SetMethods.has(viewed, held[index]);
			const ordered = whole ? viewed : listing;
			for (let index = 0; index < added.length; index++) SetMethods.add(ordered, added[index]);
			const names = setToArray(ordered);
			for (let index = 0; index < names.length; index++) {
				const name = names[index];
				if (typeof name !== "string") continue;
				// A member the run holds not enumerable is not the walk's to take: plain JavaScript's walk of the value
				// lists the enumerable own members, and the shape is what it lists. The ask is by enumerability alone,
				// never a read of the value (#2418).
				if (enumerableOf(name) === false) continue;
				____noteJsonWalkRead();
				const got = memberFor(name);
				// A code member — a getter the node or the run holds — is read as the module making the walk, through the
				// view's own read; the key is marked code for the view over the shape, and one the module is refused is
				// absent for every reader. A refusal code the getter runs raises, as a read the getter makes does.
				if (got === WALK_CODE) {
					const made = makerRead(name, codeKeys);
					if (made !== WALK_ABSENT) putMember(shape, name, made);
					continue;
				}
				putMember(shape, name, got);
			}
		};
		/**
		 * Fill the JSON shape of a node the instance has held as it was since the run started, whether the run wrote at
		 * it or not (#1441): the node's own serializer answers the members it holds, as it does for a node the run
		 * changed nothing at, and what the run wrote at the node goes on top of what it returned. A member holding a
		 * node is read through the view all the same, so what the run wrote below it answers; so is a member the run
		 * defined an accessor at. The node's own store is read by descriptors, so nothing runs before the serializer
		 * does, and the walk answers for everything this does not cover.
		 * @param {object} shape - The result object to fill.
		 * @returns {boolean} True when the shape is filled.
		 */
		const serializerShape = (shape, codeKeys) => {
			if (snap === null || snap.closed || snap.parent !== null || run.forked) return false;
			if (viewForked() || borrowedHere() || WeakMapMethods.has(RUN_OF_VIEW, real) || snapshotOf() !== null) return false;
			// A name the run created below, a prototype it set, a closing, an array change, a synthetic or namespace
			// member, at the node or below it, is answered by the view's own walk: the serializer's answer plus the
			// node's write entries does not cover it.
			const under = `${key}${RUN_PATH_SEPARATOR}`;
			const helds = [run.below, run.protos, run.closes, run.arrays, run.synthetic, run.nsEntries];
			for (let index = 0; index < helds.length; index++) {
				for (const name of mapKeys(helds[index])) if (key === "" || name === key || StringMethods.startsWith(name, under)) return false;
			}
			const wrapper = nodeWrapperOf(real);
			if (wrapper === null) return false;
			// The route that takes the node's data for the walk looks into no module's own Proxy: its traps are the
			// module's code, which the walk reads through the gated read it makes as its module instead.
			if (util.types.isProxy(wrapper.____slothletInternal.impl)) return false;
			// An accessor the node holds is served live, with the view as its receiver, so the serializer's answer is
			// not the view's. The scan reads the node's own store by descriptors, so nothing runs, and it goes before
			// the serializer is called, so an accessor's getter runs at most once.
			const store = Reflect.ownKeys(wrapper);
			for (let index = 0; index < store.length; index++) {
				if (typeof store[index] !== "string") continue;
				const described = Reflect.getOwnPropertyDescriptor(wrapper, store[index]);
				if (described !== undefined && !("value" in described)) return false;
			}
			if (frameworkSerializerOf(wrapper) === undefined) return false;
			let base;
			try {
				// The node's data for the walk: the reconstruction its own serializer builds, taken with no gate and none
				// of the module's code run (see `___extractForWalk`), never the view over it `raw()` hands its maker.
				base = wrapper.___extractForWalk();
			} catch {
				// A serializer that does not answer (a node still to load, say) leaves the answer to the walk.
				return false;
			}
			if (base === null || typeof base !== "object" || Arrays.isArray(base)) return false;
			const names = Objects.keys(base);
			for (let index = 0; index < names.length; index++) {
				____noteJsonWalkRead();
				const baseValue = base[names[index]];
				// A member the extraction found to be code — a getter the node holds — is read as the module making the
				// walk, through the view's own read, the key marked code for the view over the shape.
				if (baseValue === WALK_CODE) {
					const made = makerRead(names[index], codeKeys);
					if (made !== WALK_ABSENT) putMember(shape, names[index], made);
					continue;
				}
				putMember(shape, names[index], baseValue);
			}
			// What the run wrote at the node is taken as the walk takes a member: a node read through the walk's member
			// read, an accessor the run defined as the code it is.
			const members = outerHeld(MapMethods.get(run.writes, key));
			let written = null;
			if (members !== undefined) {
				written = setFrom([]);
				for (const name of mapKeys(members)) if (typeof name === "string") SetMethods.add(written, name);
			}
			// A member holding a node is read through the walk's own member read, so what the run wrote below it
			// answers, and the nested walk builds its shape for it.
			for (let index = 0; index < names.length; index++) {
				const name = names[index];
				if (written !== null && SetMethods.has(written, name)) continue;
				const value = shape[name];
				if (value === null || (typeof value !== "object" && typeof value !== "function")) continue;
				putMember(shape, name, takeMember(name, codeKeys));
			}
			if (members === undefined) return true;
			const listed = mapEntriesToArray(members);
			for (let index = 0; index < listed.length; index++) {
				const prop = listed[index][0];
				const entry = listed[index][1];
				if (typeof prop !== "string") continue;
				____noteJsonWalkRead();
				// The member's own attributes decide before what it holds is read: one the run removed, or the record leaves
				// non-enumerable, is listed by no serialization, accessor or data alike (#1601).
				if (entry.descriptor === null || entry.descriptor.enumerable === false) {
					Reflect.deleteProperty(shape, prop);
					continue;
				}
				// An accessor the run defined is code: read as the module making the walk reads it, and absent when that
				// module is refused it, whatever the node held there before.
				const taken = takeMember(prop, codeKeys);
				if (taken === WALK_ABSENT) Reflect.deleteProperty(shape, prop);
				else putMember(shape, prop, taken);
			}
			return true;
		};
		/**
		 * Read a member the walk takes as data, without the gate and without running the module's code (see
		 * `readMember`'s `extract`): the value the run holds, or WALK_CODE where reading it would run the module's code.
		 * @param {string|symbol} prop - The member.
		 * @returns {*} The member's value, or WALK_CODE.
		 */
		const memberFor = (prop) => readMember(prop, view, true);
		/**
		 * Whether the value a node stands for holds a member as data, by its description, with nothing of it run.
		 * @param {object} gate - The node's wrapper.
		 * @param {string|symbol} name - The member.
		 * @returns {boolean} Whether it does; false where that is not known without running the module's code.
		 */
		const heldAsData = (gate, name) => {
			const held = madeOriginal(gate.____slothletInternal.impl);
			if (held === null || typeof held !== "object" || util.types.isProxy(held)) return false;
			const described = Reflect.getOwnPropertyDescriptor(held, name);
			return described !== undefined && "value" in described;
		};
		/**
		 * Read a member the walk found to be code — a getter the node or the run holds — as the module making the walk,
		 * through the view's own read. The member's own gate is decided first, at the member's path and the call of the
		 * object that holds it, as a node read decides a getter: a getter that module may not read, or may not call at
		 * its holder, is not run, and the key is absent from the shape for every reader — who makes the call counts. A
		 * refusal code the getter runs raises propagates, as a read the getter makes does.
		 * @param {string|symbol} name - The member.
		 * @param {string[]} codeKeys - The keys the walk has read as code, this one added to.
		 * @returns {*} What the getter answered, or WALK_ABSENT when the module making the walk is refused it.
		 */
		const makerRead = (name, codeKeys) => {
			const gate = real === undefined || real === null ? null : atInstanceRoot ? rootGate(slothlet) : nodeWrapperOf(instanceNodeOf(real));
			// The read of the member's path, and the call of the object that holds it, as a node read checks a getter —
			// one helper with the serialize walk's read (see `codeReadAllowed`).
			if (gate !== null && gate !== undefined && !codeReadAllowed(gate, String(name))) {
				// Data the walk could not take as it is held is no code: it is read, and decided by the view, as data.
				const holder = String(gate.____slothletInternal.apiPath ?? "");
				const path = holder === "" ? String(name) : `${holder}.${String(name)}`;
				if (!heldAsData(gate, name) || !gateDecision(gate, path).allowed) return WALK_ABSENT;
				return view[name];
			}
			let got;
			try {
				got = view[name];
			} catch (error) {
				// A module's own Proxy answers what the rules refuse the module making the walk: the walk has nothing of that
				// member. A refusal of anything else is the trap's own code being refused, and propagates.
				if (gate === null || gate === undefined || !refusesMember(gate, name, error)) throw error;
				return WALK_ABSENT;
			}
			if (codeKeys !== null) listPush(codeKeys, String(name));
			return got;
		};
		/**
		 * Whether an error is the refusal of a read of this member of a node that stands for a module's own Proxy: a
		 * PERMISSION_DENIED whose target is the member's own path and whose caller is the module making the walk.
		 * @param {object} gate - The node's wrapper.
		 * @param {string|symbol} name - The member.
		 * @param {*} error - What the read threw.
		 * @returns {boolean} Whether it is.
		 */
		const refusesMember = (gate, name, error) => {
			if (!isRefusal(error) || !isModuleProxyMember(gate.____slothletInternal.impl)) return false;
			const holder = String(gate.____slothletInternal.apiPath ?? "");
			const path = holder === "" ? String(name) : `${holder}.${String(name)}`;
			const caller = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID)?.currentWrapper;
			return (
				ArrayMethods.join(error.details.target ?? [], ".") === path &&
				error.details.caller === (caller?.____slothletInternal?.apiPath ?? null)
			);
		};
		/**
		 * Take a member for the walk's shape: its data as `memberFor` takes it, and a code member through `makerRead`.
		 * @param {string|symbol} name - The member.
		 * @param {string[]} codeKeys - The keys the walk has read as code, this one added to.
		 * @param {boolean} [element=false] - Whether the member is an array element, whose absent slot stays.
		 * @returns {*} The member's value, or undefined when the module making the walk is refused a code member.
		 */
		const takeMember = (name, codeKeys, element = false) => {
			const got = memberFor(name);
			if (got !== WALK_CODE) return got;
			const made = makerRead(name, codeKeys);
			return element && made === WALK_ABSENT ? undefined : made;
		};
		/**
		 * What the reader's JSON takes from a view before the walk builds anything: the node's own serializer's answer
		 * when the run changed nothing at or below the node — what it hands back is the view over the data it rebuilt,
		 * which decides each member for whoever reads it — and `undefined` for a callable node, which the reader's
		 * JSON leaves out. The instance root's view asks the serializer only from the walk, which a full run's answer
		 * is built in.
		 * @param {boolean} [atRoot=false] - The view is the instance root's.
		 * @returns {{handled: boolean, answer?: *}} The answer when one is made, `handled` false when the walk builds it.
		 */
		const serializerOrCallable = (atRoot = false) => {
			if (!atRoot && untouched()) {
				const serializer = frameworkSerializerOf(nodeWrapperOf(instanceNodeOf(real)));
				if (serializer !== undefined) return { handled: true, answer: serializer() };
			}
			// A callable node serializes as the function it is: the reader's JSON leaves a function member out.
			if (callable) return { handled: true, answer: undefined };
			return { handled: false };
		};
		/**
		 * The data the view stands over: every member the node holds at the run, taken with no gate and none of the
		 * module's code run — a getter is read as the module making the walk, through the view's own gated read, and
		 * only when that module may read it and call its holder; a member that module is refused is absent for every
		 * reader. The walk's own reads decide nobody: the view over the shape decides each member for whoever reads it,
		 * the module that made it included, under both attributions. A node met again inside the walk answers the shape
		 * built for it, so a node that holds itself closes as plain JavaScript's walk does.
		 * @param {Map<object, object>} results - The shapes built so far in the walk this one answers inside.
		 * @returns {object|undefined} The shape, or undefined for a callable node.
		 */
		const walkShape = (results) => {
			const before = serializerOrCallable();
			if (before.handled) return before.answer;
			const holder =
				nodeWrapperOf(instanceNodeOf(real)) ?? (real !== null && (typeof real === "object" || typeof real === "function") ? real : view);
			// A node met again inside the walk that started it answers the result built for it, so the reader's JSON meets
			// the same object twice and throws as plain JS does.
			const repeated = MapMethods.get(results, holder);
			if (repeated !== undefined) return repeated;
			const shape = arrayView ? [] : {};
			MapMethods.set(results, holder, shape);
			const codeKeys = [];
			if (arrayView) {
				shape.length = 0;
				// The count is the walk's own read, taken as the walk takes every member — with no gate and none of the
				// module's code run. A node whose length only its traps answer (a module's own Proxy over an array) has
				// no walk read for it: the count is then the maker's own read of it, held to the rules — a maker refused
				// the length loses the members, and the serialization is not refused with them.
				const walked = memberFor("length");
				let count;
				if (typeof walked === "number") count = walked;
				else {
					try {
						count = view.length;
					} catch (error) {
						if (error?.code !== "PERMISSION_DENIED") throw error;
						count = 0;
					}
				}
				for (let index = 0, length = typeof count === "number" ? count : 0; index < length; index++) {
					____noteJsonWalkRead();
					// The element's key is the string the member is held and decided by: a number reaches the read as a
					// key no listing or snapshot holds, and an element the array held at the run's start would read as
					// one it never held.
					listPush(shape, takeMember(String(index), codeKeys, true));
				}
			} else if (serializerShape(shape, codeKeys)) {
				// The node's own serializer route answered the members it holds, and what the run wrote at the node went on top.
			} else {
				fillShape(shape, codeKeys);
			}
			inlineNodeViews(shape, results);
			const gate = real === undefined || real === null ? null : atInstanceRoot ? rootGate(slothlet) : nodeWrapperOf(instanceNodeOf(real));
			if (gate !== null && gate !== undefined)
				WeakMapMethods.set(
					WALK_SHAPES,
					shape,
					moduleProxyShapeEntry(String(gate.____slothletInternal.apiPath ?? ""), setFrom(codeKeys), gate.____slothletInternal.impl)
				);
			return shape;
		};
		/**
		 * What `JSON.stringify` calls on the view of a node inside the run (#1367): the view over the walk's shape,
		 * read as each reader may read it — never a copy with the members the caller may not read left out. The
		 * node's own serializer rebuilds the instance's impl tree, which leaves the run's writes out; only the node's
		 * framework serializer is replaced by it — a module's own `toJSON` is the module's code and is handed out as
		 * it is. While the run has changed nothing here the node's own serializer answers. The walk takes the data
		 * the run holds without reading it as anyone, and reads a getter as the module making the walk (see
		 * `walkShape`); the view over its shape is what holds each reader to the rules, the caller included, under
		 * both attributions (`"precise"` asks the module the view was made for as well, `"fast"` the reader alone). A
		 * member this reader may not read is left out, as the node's serializer leaves one out. The result is built
		 * again on every call (#1441), so what one call answered a reader keeps: no result is the next reader's, the
		 * next run's or the next call's. A member that holds a node is answered by the walk of that node's view,
		 * which runs inside this one through its `walk` argument — a node met again inside one walk answers the
		 * result that walk built for it, so a node that holds itself throws the circular `TypeError` plain JS
		 * throws. A walk inside another walk, and a run that is not at an api node, answer as the walk does.
		 * @param {string|symbol} [_key] - The member the reader's JSON asked the walk for; anything else it hands is
		 *   ignored.
		 * @returns {string|object|undefined} What the JSON reader serializes.
		 */
		const viewToJSON = function (_) {
			// Whatever the reader's JSON hands besides the key it asked the walk for is ignored: the walk's results map
			// is never a caller's, and the view over the walk's shape is what decides each member for whoever reads it,
			// the caller included — under both attributions (`"precise"` asks the module the view was made for as well,
			// `"fast"` the reader alone). The root, and a node the run holds of its own, are views like any node with an
			// api gate; a node with none keeps the plain shape, since nobody's rules name it.
			const before = serializerOrCallable(atInstanceRoot);
			if (before.handled) return before.answer;
			const gate = atInstanceRoot ? rootGate(slothlet) : nodeWrapperOf(instanceNodeOf(real));
			const pm = slothlet.handlers?.permissionManager;
			const shape = FunctionMethods.call(walkShape, this, new Map());
			if (gate === null || gate === undefined || !readGatingOn(pm)) return shape;
			const path = String(gate.____slothletInternal.apiPath ?? "");
			return resultViews(gate, shape, path, [undefined], null);
		};
		WeakSetMethods.add(VIEW_SERIALIZERS, viewToJSON);
		WeakMapMethods.set(RUN_WALKS, view, walkShape);
		WeakMapMethods.set(RUN_MEMBERS, view, memberFor);
		WeakMapMethods.set(RUN_MEMBER_ENUMS, view, enumerableOf);
		WeakMapMethods.set(RUN_VIEW_REALS, view, real);
		WeakMapMethods.set(RUN_OF_VIEW, view, run);
		WeakMapMethods.set(RUN_VIEW_NODE_CHANGES, view, (op, prototype, sink) => (forked() ? false : nodeChange(op, prototype, sink)));
		registerRunView(view, real);
		WeakMapMethods.set(VIEW_RECORDERS, view, (op, prop, payload) => makeChange(op, prop, payload, true));
		return view;
	};

	/**
	 * The run's view of a member of the framework's namespace (`self.slothlet` and the objects below it).
	 *
	 * @description
	 * The namespace is the framework's own object, not an api node, so no node trap keeps a change made to it in the run.
	 * This view does: a read goes to the namespace every time (an object member as the run's view of it), and an
	 * assignment, definition or deletion is decided by the member's own attributes (a read-only member or a closed object
	 * refuses it, an accessor's setter runs with the view as `this`) and then kept by the run instead of being made on the
	 * namespace. Who may make a change is decided before it reaches the view: module code reads the namespace through the
	 * framework's view of it, which holds the change to the write rules first. Once the run has a tree of its own, the view
	 * reads and writes that tree's namespace, and what the run kept is written there (see `carryFrameworkWrites`).
	 *
	 * The same view keeps a run's changes to the framework's other root members (`self.shutdown`, `self.destroy`), to a
	 * function held by the namespace (`self.slothlet.shutdown`), and to any other root member that is no node of the
	 * api (a routine's root cascade).
	 *
	 * @param {string[]} parts - The member's api path (`["slothlet"]`, `["slothlet", "metadata"]`, `["shutdown"]`).
	 * @param {object|Function} real - What the view reads through: the member, or an outer run's view of it.
	 * @param {boolean} [receivers=false] - Whether a call through the view with another of the run's views as its
	 *   receiver runs on what that view reads through (as a function read through a node's view does).
	 * @param {boolean} [held=false] - Whether the value is one a node holds (a class's prototype, and what is below it)
	 *   rather than the framework's: a change to it is checked as a write at its path first, and stays with the view
	 *   once the run has a tree of its own, which shares the value with the instance.
	 * @returns {object|Function} The view.
	 */
	const frameworkViewAt = (parts, real, receivers = false, held = false) => {
		const key = (held ? "\u0002" : "") + keyOf(parts);
		let byReal = MapMethods.get(run.nsViews, key);
		if (byReal === undefined) {
			byReal = new WeakMap();
			MapMethods.set(run.nsViews, key, byReal);
		}
		let made = WeakMapMethods.get(byReal, real);
		if (made === undefined) {
			made = makeFrameworkView(parts, real, receivers, held);
			WeakMapMethods.set(byReal, real, made);
		}
		return made;
	};

	/**
	 * Make a view of a member of the framework's namespace (see {@link frameworkViewAt}).
	 * @param {string[]} parts - The member's api path.
	 * @param {object|Function} real - What it reads through.
	 * @param {boolean} receivers - See {@link frameworkViewAt}.
	 * @param {boolean} detached - The `held` of {@link frameworkViewAt}.
	 * @returns {object|Function} The view.
	 */
	const makeFrameworkView = (parts, real, receivers, detached) => {
		const key = (detached ? "\u0002" : "") + keyOf(parts);
		// An array's view has an array for its target, so `Array.isArray` answers for it as for the array (#1112).
		const arrayShell = typeof real !== "function" && Arrays.isArray(real);
		const shell = runViewShell(typeof real === "function" ? FunctionMethods.bind(function () {}) : arrayShell ? [] : {}, real);
		// The framework's own inspect member the shell starts with (see runViewShell): what a closing drops, unless the
		// closing took the value's own over it (#1166).
		const frameworkInspect = Reflect.getOwnPropertyDescriptor(shell, INSPECT_KEY)?.value;
		// Whether the reader closed the view (a `preventExtensions` through it): the members it read then are fixed on
		// the shell, and the shell answers for it. A shell the value's own closing closed (see closeAsContent) is not:
		// the view keeps reading the value as it is, and answers its closings as its shell's.
		let shut = false;
		const closed = () => shut;
		// Whether the shell is being closed, so the reads the closing makes of the view do not close it again.
		let closing = false;
		/**
		 * Fix the members the view answers now on the shell, and stop the shell taking new ones, so the shell answers
		 * for the view: each member as the view reports it (reported configurable, so a fixed one is still reported as
		 * the value holds it), with the value's prototype, as a reader's own closing of the view takes. A member the
		 * value holds fixed takes the attributes the value gives it, so the view answers the value's closing as its own
		 * (#1166); one the run holds, or one the value holds configurable, stays as the view reports it, changeable as
		 * it was. An array shell keeps `length` as its own fixed member, and takes the length and the attributes the
		 * view answers it by, so what the view reports for it is one its own may hold (a Proxy may not report a
		 * non-configurable, non-writable member its target holds writable).
		 * @returns {boolean} Whether the shell was closed.
		 */
		const closeShell = () => {
			if (closing || !Reflect.isExtensible(shell)) return true;
			closing = true;
			try {
				const keys = Reflect.ownKeys(view);
				for (let index = 0; index < keys.length; index++) {
					if (arrayShell && keys[index] === "length") {
						const held = attributes("length");
						if (held !== undefined && "value" in held)
							Reflect.defineProperty(shell, "length", {
								__proto__: null,
								value: held.value,
								writable: held.writable === true,
								enumerable: false,
								configurable: false
							});
						continue;
					}
					const described = Reflect.getOwnPropertyDescriptor(view, keys[index]);
					if (!described) continue;
					const entry = own(keys[index]);
					const held = entry === undefined ? Reflect.getOwnPropertyDescriptor(content(), keys[index]) : undefined;
					Reflect.defineProperty(
						shell,
						keys[index],
						held !== undefined && held.configurable === false ? { __proto__: null, ...described, configurable: false } : described
					);
				}
				Reflect.setPrototypeOf(shell, Reflect.getPrototypeOf(view));
			} finally {
				closing = false;
			}
			// The framework's own inspect member is dropped (see runViewShell), so a closed shell holds nothing the plain
			// value does not and the keys a closed view reports are the value's own. One the value holds itself — which
			// the closing took from the content over the framework's — stays (#1166).
			const inspect = Reflect.getOwnPropertyDescriptor(shell, INSPECT_KEY);
			if (inspect === undefined || inspect.value === frameworkInspect) Reflect.deleteProperty(shell, INSPECT_KEY);
			return Reflect.preventExtensions(shell);
		};
		/**
		 * Close the shell when the value the view reads stands closed, so the view answers the value's extensibility: a
		 * value a node holds that the instance closed before the run reads closed, as plain JS reads it (#974). The view
		 * keeps reading the value, so what it answers of its members is read now, and every change it keeps is brought
		 * onto the shell, so its answers stay in step (see `define` and the deletion). A value the framework's namespace
		 * holds is left to its tree once the run has one, which answers as it holds it, so only a held value's shell is
		 * closed for it.
		 * @returns {void}
		 */
		const closeAsContent = () => {
			if (detached && !closing && Reflect.isExtensible(shell) && !Reflect.isExtensible(content())) closeShell();
		};
		// A value a node holds is the instance's in the run's tree too: the view keeps reading it and keeping what the run changes.
		const forked = () => !detached && run.forked && delegatedRunSink === null;
		// What the view reads of the value: a value a node holds (a class's prototype) as of the run's start, when the
		// instance changed it since (see helpers/run-snapshot); the framework's own members, and an outer run's view, as they are.
		const content = () =>
			detached && snap !== null && !snap.closed && !WeakMapMethods.has(RUN_VIEW_REALS, real) ? rawContent(snap, real) : real;
		/**
		 * Check a change to a value a node holds as a write at its path (`prop` below it, or the value itself), as the
		 * same change is checked outside the run.
		 * @param {string|symbol|null} prop - The member changed, or null for the value itself.
		 * @returns {void}
		 * @throws {SlothletError} When the writer may not make it.
		 */
		const guard = (prop) => {
			if (!detached) return;
			const apiManager = slothlet.handlers.apiManager;
			const at = typeof prop === "string" ? concatLists(parts, [prop]) : parts;
			if (!apiManager.writeChecked(at)) return;
			const writing = trustedRootOwn.writersOf(runningStore() ?? {});
			for (let index = 0; index < writing.length; index++) if (writing[index]) apiManager.assertOwnedWrite(at, writing[index]);
		};
		// The prototype the run gave the value, if it gave one.
		let given = null;
		// The member in the run's own tree, once it has one.
		const current = () => {
			let node = slothlet.boundApi;
			for (let index = 0; index < parts.length && node !== null && node !== undefined; index++) node = node[parts[index]];
			return node;
		};
		const own = (prop) => {
			const members = MapMethods.get(run.nsEntries, key);
			return members === undefined ? undefined : MapMethods.get(members, prop);
		};
		/**
		 * Keep a change to the framework's namespace, as the member's resolved layer: the change is applied to what
		 * stands before it is kept (see `define`), so the layer holds the member as it stands from then on, the same
		 * one layer per key the run's own record holds. A deletion holds null, and the ordered log keeps the change
		 * as it was made.
		 * @param {string|symbol} prop - The member.
		 * @param {object} entry - The change: a definition's resolved descriptor, or a deletion.
		 * @returns {boolean} True.
		 */
		const keepChange = (prop, entry) => {
			let members = MapMethods.get(run.nsEntries, key);
			if (members === undefined) {
				members = new Map();
				MapMethods.set(run.nsEntries, key, members);
			}
			const descriptor = entry.op === "delete" ? null : entry.descriptor;
			MapMethods.set(members, prop, {
				__proto__: null,
				seq: ++RUN_CHANGE_TICK,
				write: true,
				writer: writerOf(),
				on: null,
				descriptor
			});
			if (!detached) listPush(run.nsLog, { __proto__: null, parts, prop, ...entry });
			return true;
		};
		/**
		 * The member's attributes as the run sees them: what the run defined there, else the namespace's own.
		 * @param {string|symbol} prop - The member.
		 * @returns {object|undefined} The descriptor, its value as the namespace holds it.
		 */
		const attributes = (prop) => {
			const layer = own(prop);
			if (layer !== undefined) return layer.descriptor === null ? undefined : layer.descriptor;
			return Reflect.getOwnPropertyDescriptor(content(), prop);
		};
		/**
		 * A value read at `prop`, as the view hands it out: an object or function member of the namespace as the run's view
		 * of it.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - What was read.
		 * @param {object|undefined} described - The member's descriptor as `content()` holds it, as the caller has just read
		 *   it: what the view reads through may be an outer run's view, whose every answer is itself such a read, so a second
		 *   ask of the same member here multiplies with each run around this one.
		 * @returns {*} The value handed out.
		 */
		const handOutMember = (prop, value, described) => {
			// A symbol-keyed method runs for the view's run, as handOut makes it for a node's (#1277).
			if (typeof prop === "symbol" && typeof value === "function" && !runsNoModuleCode(value)) return actingFunction(record, value);
			if (typeof prop !== "string" || value === null || (typeof value !== "object" && typeof value !== "function")) return value;
			if (detached) {
				// An object with internal state (a `Map`, a `Date`) answers its own methods only as itself.
				if (hasInternalSlots(value) || isApiNode(value)) return value;
				// A function's own `prototype` is fixed on it, but no member of the view's target: it is the run's view of it too.
				if (prop === "prototype" && typeof real === "function") return frameworkViewAt(concatLists(parts, [prop]), value, false, true);
			}
			// A member fixed on the namespace is handed out as it is: a proxy must report a fixed member as the object
			// holds it.
			if (!described || !("value" in described) || (!described.configurable && !described.writable)) return value;
			return frameworkViewAt(concatLists(parts, [prop]), value, false, detached);
		};
		// What the member's prototype holds at `prop`: what a member the run deleted reads as, as on an ordinary object.
		const inherited = (prop, receiver) => {
			const proto = given !== null ? given.prototype : Reflect.getPrototypeOf(content());
			return proto === null ? undefined : Reflect.get(proto, prop, receiver);
		};
		/**
		 * Read `prop` as the view answers it.
		 * @param {string|symbol} prop - The member.
		 * @param {*} receiver - What the read was made on.
		 * @param {object} [known] - The member's attributes, where the caller has just read them (see `attributes`).
		 * @returns {*} The value.
		 */
		const read = (prop, receiver, known) => {
			const entry = own(prop);
			if (entry !== undefined) {
				if (entry.descriptor === null) return inherited(prop, receiver);
				if (!("value" in entry.descriptor)) {
					return typeof entry.descriptor.get === "function" ? Reflect.apply(entry.descriptor.get, receiver, []) : undefined;
				}
				return entry.descriptor.value;
			}
			const held = content();
			const described = known ?? Reflect.getOwnPropertyDescriptor(held, prop);
			if (described === undefined && given !== null) return inherited(prop, receiver);
			if (described && !("value" in described)) {
				return typeof described.get === "function" ? Reflect.apply(described.get, receiver, []) : undefined;
			}
			// A member a value a node holds inherits (a class's prototype inheriting a built-in's accessor, `size`), read
			// through an object inheriting from the view (an instance the run made), runs its getter on that object, as on
			// an ordinary object.
			if (described === undefined && detached && receiver !== view)
				return handOutMember(prop, Reflect.get(held, prop, receiver), described);
			return handOutMember(prop, Reflect.get(held, prop), described);
		};
		/**
		 * Define `prop` in the run as the language defines it on an ordinary object: refused on a closed object or a fixed
		 * member it would change, else kept by the run.
		 * @param {string|symbol} prop - The member.
		 * @param {object} descriptor - The descriptor.
		 * @returns {boolean} Whether it was made.
		 */
		const define = (prop, descriptor) => {
			const held = attributes(prop);
			let made;
			if (held === undefined) {
				if (!Reflect.isExtensible(content())) return false;
				const accessor = "get" in descriptor || "set" in descriptor;
				made = accessor
					? { __proto__: null, get: descriptor.get, set: descriptor.set }
					: { __proto__: null, value: descriptor.value, writable: descriptor.writable === true };
				made.enumerable = descriptor.enumerable === true;
				made.configurable = descriptor.configurable === true;
			} else {
				const accessor = "get" in descriptor || "set" in descriptor;
				const heldAccessor = !("value" in held);
				if (!held.configurable) {
					if (descriptor.configurable === true) return false;
					if ("enumerable" in descriptor && descriptor.enumerable !== held.enumerable) return false;
					if (accessor || heldAccessor) {
						if (!accessor || !heldAccessor) return !accessor && !("value" in descriptor) && !("writable" in descriptor);
						if (("get" in descriptor && descriptor.get !== held.get) || ("set" in descriptor && descriptor.set !== held.set)) return false;
					} else if (!held.writable) {
						if (descriptor.writable === true) return false;
						if ("value" in descriptor && !Objects.is(descriptor.value, held.value)) return false;
					}
				}
				if (accessor && !heldAccessor)
					made = {
						__proto__: null,
						get: descriptor.get,
						set: descriptor.set,
						enumerable: held.enumerable,
						configurable: held.configurable
					};
				else if (!accessor && heldAccessor && ("value" in descriptor || "writable" in descriptor))
					made = {
						__proto__: null,
						value: descriptor.value,
						writable: descriptor.writable === true,
						enumerable: held.enumerable,
						configurable: held.configurable
					};
				else made = { __proto__: null, ...held };
				for (let index = 0; index < RUN_DESCRIPTOR_FIELDS.length; index++) {
					const field = RUN_DESCRIPTOR_FIELDS[index];
					if (field in descriptor) made[field] = descriptor[field];
				}
				if ("value" in made && !("value" in descriptor) && !heldAccessor && own(prop) === undefined)
					made.value = handOutMember(prop, held.value, held);
			}
			const kept = keepChange(prop, { op: "define", descriptor: made });
			// A member defined non-configurable, one the shell already holds so, and every member of a shell the value's
			// closing closed, are held by the shell as the run holds them: a Proxy may not answer a non-configurable
			// member its target does not hold as such, nor list a member its closed target does not hold (#974).
			if (
				kept &&
				(descriptor.configurable === false ||
					!Reflect.isExtensible(shell) ||
					Reflect.getOwnPropertyDescriptor(shell, prop)?.configurable === false)
			)
				Reflect.defineProperty(shell, prop, made);
			return kept;
		};

		/**
		 * An assignment to an object inheriting from the value (an instance's own member, which reaches the value only
		 * because the instance holds no such member): a setter or a read-only member the value holds decides it, else it
		 * is made on the receiver, as on an ordinary object.
		 * @param {string|symbol} prop - The member.
		 * @param {*} value - The value assigned.
		 * @param {object} receiver - The object assigned to.
		 * @returns {boolean} Whether it was made.
		 */
		const inheritedSet = (prop, value, receiver) => {
			let held = attributes(prop);
			for (
				let proto = given !== null ? given.prototype : Reflect.getPrototypeOf(content());
				proto !== null && held === undefined;
				proto = Reflect.getPrototypeOf(proto)
			)
				held = Reflect.getOwnPropertyDescriptor(proto, prop);
			if (held !== undefined && !("value" in held)) {
				if (typeof held.set !== "function") return false;
				Reflect.apply(held.set, receiver, [value]);
				return true;
			}
			if (held !== undefined && !held.writable) return false;
			const existing = Reflect.getOwnPropertyDescriptor(receiver, prop);
			if (existing !== undefined) {
				if (!("value" in existing) || !existing.writable) return false;
				return Reflect.defineProperty(receiver, prop, { __proto__: null, value });
			}
			return Reflect.defineProperty(receiver, prop, { __proto__: null, value, writable: true, enumerable: true, configurable: true });
		};

		// A brand call on the view goes to what it reads through (the member, or an outer run's view of it), or the member in
		// the run's own tree once it has one; declined for a value no front of this copy stands for.
		const view = delegateFront(
			shell,
			viewTraps(record, {
				__proto__: null,
				...(typeof real === "function"
					? {
							apply: (_t, thisArg, args) =>
								callInRunOf(record, true, () =>
									forwardedTo(forked() ? null : real, () =>
										Reflect.apply(
											forked() ? current() : real,
											thisArg === view
												? real
												: receivers && WeakMapMethods.has(RUN_VIEW_REALS, thisArg)
													? WeakMapMethods.get(RUN_VIEW_REALS, thisArg)
													: thisArg,
											args
										)
									)
								),
							// The view is the new target, as `new` makes it: the class reads its `prototype` through the view (the
							// run's view of it, for a value a node holds), so the instance inherits through it and `instanceof`
							// against the view holds, as it does against the class (#974).
							construct: (_t, args, newTarget) =>
								callInRunOf(record, true, () =>
									forwardedTo(forked() ? null : real, () => Reflect.construct(forked() ? current() : real, args, newTarget))
								)
						}
					: {}),
				get(_t, prop, receiver) {
					if (closed()) {
						// The closing dropped the framework's own inspect member (see closeShell), so a direct read of the
						// key answers as the plain value does: undefined when the value holds none, its own hook when it
						// holds one — as data, the hook; as an accessor, the getter runs (#1166).
						return Reflect.get(shell, prop, receiver);
					}
					// A read made on an object that inherits from the view runs a getter with that object as `this` (#1278).
					if (forked()) return Reflect.get(current(), prop, receiver === view ? current() : receiver);
					return read(prop, receiver);
				},
				set(_t, prop, value, receiver) {
					// What an object inheriting from the view assigns lands on it, closed or not, before or after the run has
					// a tree of its own (#1278).
					if (closed()) return Reflect.set(shell, prop, value, receiver === view ? shell : receiver);
					if (forked() && receiver !== view) return Reflect.set(current(), prop, value, receiver);
					if (forked()) {
						const made = Reflect.set(current(), prop, value);
						// A member the shell holds fixed keeps its value in step with the tree's, so the view answers what
						// the tree holds (#974).
						if (made) {
							const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
							if (fixed !== undefined && !fixed.configurable && "value" in fixed && fixed.writable)
								Reflect.defineProperty(shell, prop, { __proto__: null, ...fixed, value });
						}
						return made;
					}
					// What an object inheriting from the value assigns (an instance's own member): made on it, as on an ordinary object.
					if (receiver !== view && detached) return inheritedSet(prop, value, receiver);
					// An outer view of the namespace: the change is this view's, as the language sends it to the receiver.
					if (receiver !== view) return Reflect.set(real, prop, value, receiver);
					guard(prop);
					// A name with the framework's prefix is absorbed as the node's own assignment absorbs it.
					if (isFrameworkMemberName(prop)) return true;
					let held = attributes(prop);
					if (held === undefined) {
						// Inherited: a setter or a read-only member on the prototype decides it, as on an ordinary object.
						for (
							let proto = given !== null ? given.prototype : Reflect.getPrototypeOf(content());
							proto !== null && held === undefined;
							proto = Reflect.getPrototypeOf(proto)
						) {
							held = Reflect.getOwnPropertyDescriptor(proto, prop);
						}
						if (held !== undefined) {
							if (!("value" in held)) {
								if (typeof held.set !== "function") return false;
								Reflect.apply(held.set, view, [value]);
								return true;
							}
							if (!held.writable) return false;
						}
						return define(prop, { __proto__: null, value, writable: true, enumerable: true, configurable: true });
					}
					if (!("value" in held)) {
						if (typeof held.set !== "function") return false;
						Reflect.apply(held.set, view, [value]);
						return true;
					}
					if (!held.writable) return false;
					return define(prop, { __proto__: null, value });
				},
				defineProperty(_t, prop, descriptor) {
					if (closed()) return Reflect.defineProperty(shell, prop, descriptor);
					if (forked()) {
						const made = Reflect.defineProperty(current(), prop, descriptor);
						// A member the tree holds non-configurably is held by the shell as it holds it, so the view may
						// answer the definition (a Proxy may not answer a non-configurable member its target does not
						// hold as such) (#974).
						if (made && descriptor.configurable === false) {
							const described = Reflect.getOwnPropertyDescriptor(current(), prop);
							if (described !== undefined && !described.configurable)
								Reflect.defineProperty(shell, prop, { __proto__: null, ...described });
						}
						return made;
					}
					guard(prop);
					// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
					const absorbed = absorbsFrameworkName(_t, prop, descriptor);
					if (absorbed !== undefined) return absorbed;
					return define(prop, descriptor);
				},
				deleteProperty(_t, prop) {
					if (closed()) return Reflect.deleteProperty(shell, prop);
					if (forked()) {
						// A member the run holds non-configurably is not deleted, as on an ordinary object, whoever holds
						// it now: refused before the tree is asked, which keeps what it holds (#974).
						const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
						if (fixed !== undefined && !fixed.configurable) return false;
						return Reflect.deleteProperty(current(), prop);
					}
					guard(prop);
					const held = attributes(prop);
					if (held === undefined) return true;
					if (!held.configurable) return false;
					const deleted = keepChange(prop, { op: "delete" });
					// A member a shell the value's closing closed held is dropped from it, so the shell answers what the
					// run holds (#974).
					if (deleted && !Reflect.isExtensible(shell)) Reflect.deleteProperty(shell, prop);
					return deleted;
				},
				has(_t, prop) {
					if (closed()) return Reflect.has(shell, prop);
					if (forked()) return prop in current();
					const layer = own(prop);
					const held = content();
					if (layer !== undefined) {
						if (layer.descriptor !== null) return true;
						const proto = given !== null ? given.prototype : Reflect.getPrototypeOf(held);
						return proto !== null && prop in proto;
					}
					if (given !== null && Reflect.getOwnPropertyDescriptor(held, prop) === undefined)
						return given.prototype !== null && prop in given.prototype;
					return prop in held;
				},
				ownKeys() {
					closeAsContent();
					if (closed()) return Reflect.ownKeys(shell);
					if (forked()) return setToArray(setFrom(concatLists(Reflect.ownKeys(current()), Reflect.ownKeys(shell))));
					const keys = setFrom(Reflect.ownKeys(content()));
					const members = MapMethods.get(run.nsEntries, key);
					if (members !== undefined) {
						const changed = mapEntriesToArray(members);
						for (let index = 0; index < changed.length; index++) {
							if (changed[index][1].descriptor === null) SetMethods.delete(keys, changed[index][0]);
							else SetMethods.add(keys, changed[index][0]);
						}
					}
					for (let index = 0, held = Reflect.ownKeys(shell); index < held.length; index++) SetMethods.add(keys, held[index]);
					return setToArray(keys);
				},
				getOwnPropertyDescriptor(_t, prop) {
					closeAsContent();
					if (closed()) return Reflect.getOwnPropertyDescriptor(shell, prop);
					// An array shell's own `length` is fixed (non-configurable): it is reported so, with the length the view reads.
					const shellLength = arrayShell && prop === "length";
					const fixed = Reflect.getOwnPropertyDescriptor(shell, prop);
					if (fixed && !fixed.configurable && !shellLength) return fixed;
					const held = forked() ? Reflect.getOwnPropertyDescriptor(current(), prop) : attributes(prop);
					if (held === undefined) return undefined;
					if (shellLength) return { __proto__: null, ...held, value: forked() ? held.value : read(prop, view, held), configurable: false };
					// Reported configurable: the shell holds none of the members, so a fixed one could not be reported (proxy
					// invariant); a change to it is still refused by the view.
					if (!("value" in held)) return { __proto__: null, ...held, configurable: true };
					return { __proto__: null, ...held, value: forked() ? held.value : read(prop, view, held), configurable: true };
				},
				getPrototypeOf() {
					if (closed()) return Reflect.getPrototypeOf(shell);
					if (given !== null) return given.prototype;
					return Reflect.getPrototypeOf(forked() ? current() : content());
				},
				setPrototypeOf(_t, prototype) {
					if (closed()) return Reflect.setPrototypeOf(shell, prototype);
					if (forked()) return Reflect.setPrototypeOf(current(), prototype);
					if (!detached) return Reflect.getPrototypeOf(real) === prototype;
					// A value a node holds takes the prototype in the run, checked as a write at its path.
					guard(null);
					if (!Reflect.isExtensible(real)) return Reflect.getPrototypeOf(real) === prototype;
					given = { prototype };
					return true;
				},
				isExtensible() {
					closeAsContent();
					return Reflect.isExtensible(shell);
				},
				// Closing the view fixes the members the run reads now on the view itself; the namespace stays as it is.
				preventExtensions() {
					if (closed()) return true;
					guard(null);
					if (forked()) Reflect.preventExtensions(current());
					closeShell();
					shut = true;
					return true;
				}
			}),
			// A view the reader closed answers a brand call itself, as its own record reads it (its kept changes included):
			// a closing the value stands closed by is no closing of the view, which answers through what it reads.
			() => (closed() ? undefined : forked() ? current() : real)
		);
		WeakMapMethods.set(RUN_VIEW_REALS, view, real);
		// A value a node holds, written into the api, is stored as the value (see unwrapSelfView).
		if (detached) registerRunView(view, real);
		return view;
	};

	/**
	 * Write what the run kept of its changes to the framework's namespace into the namespace of the run's own tree.
	 * @param {object[]} log - The changes, in the order made.
	 * @returns {void}
	 */
	const carryFrameworkWrites = (log) => {
		for (let index = 0; index < log.length; index++) {
			const entry = log[index];
			let node = slothlet.boundApi;
			for (let step = 0; step < entry.parts.length && node !== null && node !== undefined; step++) node = node[entry.parts[step]];
			if (node === null || (typeof node !== "object" && typeof node !== "function")) continue;
			try {
				if (entry.op === "delete") Reflect.deleteProperty(node, entry.prop);
				else {
					const descriptor = { __proto__: null, ...entry.descriptor };
					if ("value" in descriptor) {
						let value = descriptor.value;
						while (WeakMapMethods.has(RUN_VIEW_REALS, value)) value = WeakMapMethods.get(RUN_VIEW_REALS, value);
						descriptor.value = unwrapSelfView(value);
					}
					Reflect.defineProperty(node, entry.prop, descriptor);
				}
			} catch {
				// A member the run's tree holds differently (fixed there) keeps what the tree holds.
			}
		}
	};

	const root = viewAt([], parentSelf, false);
	/**
	 * The run's tree has been built: what the run kept before is written into it (a copy of the tree it read), and from
	 * now on its `self` reads and writes that tree.
	 * @param {function(function(): void): void} asBuild - Runs code as the build of the run's tree.
	 * @param {object[]|null} [instanceChanges=null] - What the run's changes made on the instance before it had a tree,
	 *   when the tree was copied as of the run's start (see carryRunChanges): written in with what the run kept, in the
	 *   order made.
	 * @returns {void}
	 */
	run.adopted = (asBuild, instanceChanges = null, outerChanges = null) => {
		const logs = [];
		for (let outer = run; outer !== null; outer = outer.parent) if (!outer.forked) listUnshift(logs, outer.log);
		// Every change goes in among the others in the order made: the runs' own, and what they changed on the
		// instance before they had a tree of their own, the runs above included (#1136).
		let merged = [];
		for (let index = 0; index < logs.length; index++) merged = mergeChanges(merged, logs[index]);
		if (outerChanges !== null) for (let index = 0; index < outerChanges.length; index++) merged = mergeChanges(merged, outerChanges[index]);
		if (instanceChanges !== null && instanceChanges.length !== 0) merged = mergeChanges(merged, instanceChanges);
		// The merged list holds the run's own changes too, and a delete the run noted nothing recorded for — a create
		// and its delete both the run's own — must be marked before the replay places the member it deletes, or the
		// placement would stand as the holder module's (#1736). Marking here covers the run's own logs, which
		// carryRunChanges never sees; a change it marked is marked once (a marked delete is left as it is).
		markCreatedChanges(slothlet, merged);
		const nsLogs = [];
		for (let outer = run; outer !== null; outer = outer.parent) if (!outer.forked) listUnshift(nsLogs, outer.nsLog);
		// What the run kept is the run's: written through the root as the run's views write, never as the host's.
		asBuild(() =>
			asRunView(() => {
				if (merged.length !== 0) slothlet.handlers.apiManager.carryRunWrites(merged);
				for (let index = 0; index < nsLogs.length; index++) carryFrameworkWrites(nsLogs[index]);
			})
		);
		run.forked = true;
	};
	// The run's view of a key it borrows (#936), as the run's root view hands it out.
	run.borrowView = (key) => root[key];
	// The same key as the host reads it through `api`: a view whose changes are the host's (see viewAt).
	let hostRoot = null;
	run.borrowHostView = (key) => (hostRoot ??= viewAt([], parentSelf, false, true))[key];
	/**
	 * Make the run's tree hold the instance's own nodes at some top-level keys (#936, stage 1a: only the tests' seam,
	 * see `borrowKeys` in `helpers/tree-borrow`). The run must have a tree of its own already.
	 * @param {string[]} keys - The top-level keys.
	 * @returns {{borrowed: Array<[string, number]>}} The keys borrowed, each with the epoch of its node.
	 * @throws {SlothletError} INTERNAL_RUN_TREE_NOT_OWN when the run has no tree of its own; INVALID_ARGUMENT when a key
	 *   holds no api node.
	 */
	run.borrow = (keys) => {
		if (!run.forked) throw new slothlet.SlothletError("INTERNAL_RUN_TREE_NOT_OWN");
		const instanceApi = slothlet[INSTANCE_FIELD]("api");
		const entries = [];
		for (let index = 0; index < keys.length; index++) {
			const described = Reflect.getOwnPropertyDescriptor(instanceApi, keys[index]);
			const wrapper = described === undefined ? undefined : nodeWrapperOf(described.value);
			if (wrapper === undefined || wrapper === null)
				throw new slothlet.SlothletError("INVALID_ARGUMENT", {
					argument: "keys",
					expected: "top-level keys that each hold an api node",
					received: `"${keys[index]}"`
				});
			const epoch = wrapper.____slothletInternal.epoch;
			// A run opened under one that owns the key (a tree of its own that holds a copy there) copies that tree's
			// node, not the instance's: only a key every run above reads or borrows as the instance's is borrowed.
			let lent = true;
			for (let outer = run.parent; outer !== null && outer !== undefined && lent; outer = outer.parent) {
				if (SetMethods.has(outer.borrowed, keys[index])) lent = MapMethods.get(outer.epochs, keys[index]) === epoch;
				else if (outer.forked) lent = false;
			}
			if (lent) listPush(entries, { key: keys[index], descriptor: described, epoch });
		}
		if (entries.length === 0) return { borrowed: [] };
		const borrowed = slothlet._treeBorrow(record, entries);
		for (let index = 0; index < entries.length; index++) {
			SetMethods.add(run.borrowed, entries[index].key);
			MapMethods.set(run.epochs, entries[index].key, entries[index].epoch);
		}
		return { borrowed };
	};
	if (record !== null && record !== undefined) record[RUN_SELF] = run;
	return root;
}

/**
 * The node a run's view reads through, when `value` is one of the views a run's `self` hands out, or null (#1122).
 * @param {*} value - A value.
 * @returns {*} The node, or null.
 * @private
 */
function runViewNode(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function") || !WeakMapMethods.has(RUN_OF_VIEW, value)) return null;
	return WeakMapMethods.get(RUN_VIEW_REALS, value) ?? null;
}

/**
 * The holder a write landing on a receiver is handed to (#1278): it holds no member and inherits none, so the language's
 * own assignment makes the write a writable data member makes on the receiver, and the holder is never written.
 * @type {object}
 * @private
 */
const NO_MEMBER_HOLDER = Objects.freeze(Objects.create(null));

/** Whether {@link RunLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function RunLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
	built = true;
	return Base.layer(
		class Run extends Base {
			static {
				Base.define("run", {
					runViewReals: RUN_VIEW_REALS,
					nodeVersion,
					sameSnapshotMember,
					runsNoModuleCode,
					runsForHander,
					shared: runShared,
					isRunViewReceiver,
					privateCallReceiverOf,
					privateCallResult,
					takeRunWrite,
					runKeptMemberWrite,
					pendingRunWriteRecord,
					pendingRunOpeningDescriptor,
					runWriteRefused,
					runCreatedOwner,
					snapshotPrototype,
					runningRecord,
					runSelfAt,
					runStoredSelfAt,
					runStoredViewFor,
					runStoredAt,
					runSelfDelegated,
					enterHeldCall,
					takeRunCall,
					getterCopy: runGetterCopy,
					snapshotBarrier,
					fillPrototype,
					inRunTree,
					ownRunTreeArray,
					markRunTreeHeld,
					treeHides: runTreeHides,
					asMaker: runAsMaker,
					runningLeafOf,
					guardPromotedResult,
					unwrapError,
					makeRunSelf,
					RUN_VIEW_ACCESS,
					hostOnInstance,
					hostChange,
					hostFront,
					asHostInstanceChange,
					noteInstanceChange,
					carryRunChanges,
					nodeAtPath,
					takeHandedBuiltins,
					asInstance,
					asFrameworkOp,
					asRunView,
					runViewNode,
					refreshFrontStood,
					SETTLED_CHECKPOINTS,
					captureFile
				});
				Base.define("checkpoint", {
					handout: checkpointHandout,
					nodeBuiltins: checkpointNodeBuiltins,
					nodePrototypes: checkpointNodePrototypes
				});
				Base.define("is", { callerLocked: isCallerLocked });
				Base.linkLayer(this, (methods, registered) => {
					reconcileMade = methods.membrane.reconcileMade;
					readGatingOn = methods.membrane.readGatingOn;
					uncross = methods.membrane.uncross;
					STAND_IN_RECORDS = methods.membrane.STAND_IN_RECORDS;
					RUN_INSTANCE_VIEWS = methods.membrane.RUN_INSTANCE_VIEWS;
					runProxyView = methods.membrane.runProxyView;
					SERIALIZERS = methods.views.SERIALIZERS;
					sameCrossing = methods.membrane.sameCrossing;
					runtime_unwrapClassInstance = methods.uw.runtime_unwrapClassInstance;
					isHostRead = methods.is.hostRead;
					originalAccessor = methods.nodes.originalAccessor;
					accessorList = methods.nodes.accessorList;
					instanceAccessors = methods.nodes.instanceAccessors;
					accessorAtStart = methods.nodes.accessorAtStart;
					moduleAdopts = methods.nodes.moduleAdopts;
					moduleWriteDecision = methods.nodes.moduleWriteDecision;
					heldAccessors = methods.nodes.heldAccessors;
					nodesMergedFrom = methods.nodes.nodesMergedFrom;
					reportsWritable = methods.nodes.reportsWritable;
					realClass = registered;
					INTRINSICS = methods.values.INTRINSICS;
					holdsDataKind = methods.holds.dataKind;
					holdsAssignedData = methods.holds.assignedData;
					isSlothletValue = methods.is.slothletValue;
					moduleProxyRoute = methods.is.moduleProxyRoute;
					moduleProxyShapeEntry = methods.is.moduleProxyShapeEntry;
					ownsPrototype = methods.values.ownsPrototype;
					makerInstanceID = methods.nodes.makerInstanceID;
					makerOf = methods.nodes.makerOf;
					moduleObjectOf = methods.module.objectOf;
					nodeOpen = methods.node.open;
					nodeWrapperOf = methods.node.wrapperOf;
					FRAMEWORK_WRITES = methods.rules.FRAMEWORK_WRITES;
					refuseNodeStructureClose = methods.rules.refuseNodeStructureClose;
					assertOwnedWrite = methods.rules.assertOwnedWrite;
					assertOwnedWriteAt = methods.rules.assertOwnedWriteAt;
					refuseFixedAccessorDefinition = methods.rules.refuseFixedAccessorDefinition;
					enforceCallAtPath = methods.rules.enforceCallAtPath;
					hostRunDefiner = methods.rules.hostRunDefiner;
					readOnBehalf = methods.read.onBehalf;
					gateDecision = methods.read.gateDecision;
					codeReadAllowed = methods.read.codeReadAllowed;
					resultViews = methods.given.results;
					WALK_CODE = methods.views.WALK_CODE;
					WALK_ABSENT = methods.views.WALK_ABSENT;
					WALK_SHAPES = methods.given.walkShapes;
					EXTRACT_MEMBERS = methods.views.EXTRACT_MEMBERS;
					extractChainRead = methods.rules.extractChainRead;
					hasOwn = methods.has.own;
					fileNodes = methods.uw.fileNodes;
					outerCallerCeiling = methods.uw.outerCallerCeiling;
					resolveWrapper = methods.uw.resolveWrapper;
					enterCall = methods.uw.enterCall;
					enterHeldFunction = methods.uw.enterHeldFunction;
					trustedRootOwn = methods.uw.trustedRootOwn;
					viewAccessor = methods.nodes.viewAccessor;
					runHeldHalf = methods.materialize.runHeldHalf;
					contentHalves = methods.materialize.contentHalves;
					recordedHalves = methods.materialize.recordedHalves;
					shellHalves = methods.materialize.shellHalves;
					unwrapSelfView = methods.views.unwrapSelfView;
					behindMemberView = methods.views.behindMemberView;
					FRAMEWORK_SERIALIZERS = methods.views.FRAMEWORK_SERIALIZERS;
					answerNode = methods.values.answerNode;
					accessorGetterOf = methods.values.accessorGetterOf;
					forgetAnswerNode = methods.values.forgetAnswerNode;
					answerNodesBelow = methods.values.answerNodesBelow;
					HOST_FRONTS = methods.views.HOST_FRONTS;
					viewsShared = methods.views.viewsShared;
					viewsShared.frontTarget = frontTargetNow;
					selfView = methods.self.view;
					builtinBehind = methods.views.builtinBehind;
					selfDataView = methods.views.dataView;
					holdsPrivateRefused = methods.views.holdsPrivateRefused;
					standsForSameValue = methods.views.sameStandingValue;
					isApiNode = methods.is.apiNode;
					isTerminalData = methods.is.terminalData;
					madeOriginal = methods.membrane.madeOriginal;
					inheritedAtStart = methods.inherited.atStart;
					holdsOwnMember = methods.holds.ownMember;
					hasInternalSlots = methods.has.internalSlots;
					enforceRead = methods.rules.enforceRead;
					registerRunView = methods.rules.registerRunView;
					isLazyStandIn = methods.is.lazyStandIn;
					isModuleProxy = methods.is.moduleProxy;
					isRefusal = methods.is.refusal;
					isModuleProxyMember = methods.membrane.isModuleProxyMember;
					isModuleStandIn = methods.is.moduleStandIn;
					rootGate = methods.root.gate;
					readerDescriptor = methods.root.readerDescriptor;
					stoodInDescriptor = methods.root.stoodInDescriptor;
					sameLookup = methods.nodes.sameLookup;
					FRAMEWORK_MEMBERS = methods.views.FRAMEWORK_MEMBERS;
					registerFrameworkMember = methods.rules.registerFrameworkMember;
					FRAMEWORK_MEMBER_NAMES = methods.rules.FRAMEWORK_MEMBER_NAMES;
					takeRefusedChange = methods.waiting.takeRefusedChange;
					WAITING_CHAINS = methods.nodes.WAITING_CHAINS;
					isWrapper = methods.brand.isWrapper;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				super(slothlet);
			}

			/**
			 * What a node stores for a value assigned to it outside a build (wrap-on-set, #329): an object or function becomes a
			 * node of its own, wrapped as `api.slothlet.api.add()` wraps one and marked as user-assigned; a primitive, a proxy, a
			 * node, and a value the node cannot wrap are stored as they are.
			 * @param {object} wrapper - The node written.
			 * @param {string|symbol} prop - The member.
			 * @param {*} value - The value assigned.
			 * @returns {*} What the node stores.
			 * @private
			 */
			___wrapOnSet(prop, value) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				let stored = value;
				if (
					value !== null &&
					(typeof value === "object" || typeof value === "function") &&
					!util.types.isProxy(value) &&
					resolveWrapper(value) === null
				) {
					// deferChildAdopt: a user-assigned object is wrapped lazily so an arbitrarily deep
					// grafted chain is not adopted recursively at assignment (#329 / #247 unbounded depth).
					const wrapped = wrapper.___createChildWrapper(prop, value, null, true, handedNow(wrapper.____slothlet));
					if (wrapped !== null && wrapped !== undefined) {
						const wrappedInternal = resolveWrapper(wrapped);
						// `wrapped` is guarded non-null/undefined above, and `___createChildWrapper` only ever
						// returns a resolvable UnifiedWrapper here (a nested wrapper proxy, or the value itself
						// when it was already a wrapper) — its null/undefined/opaque/cycle returns are excluded
						// by that guard. So `wrappedInternal` is always truthy; the else can't be reached.
						/* v8 ignore else - wrappedInternal is always a resolved wrapper here (see above); the else is unreachable */
						if (wrappedInternal) wrappedInternal.____slothletInternal.userAssigned = true;
						stored = wrapped;
					}
				}
				return stored;
			}

			/**
			 * The prototype a node holds as a run reads it, as of the run's start: the one its saved version holds (when the
			 * instance changed the node since), else the one it holds now. Undefined when the snapshot cannot tell it.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {{prototype?: (object|null|symbol)}|null} version - The node's saved version, if any.
			 * @returns {{start: (object|null), now: (object|null)}|undefined} The prototype at the start and the one now.
			 * @private
			 */
			___startPrototypes(version) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				const now = snapshotPrototype(wrapper);
				const start = version !== null && version !== undefined && version.prototype !== undefined ? version.prototype : now;
				if (start === SNAPSHOT_UNKNOWN_PROTOTYPE || now === SNAPSHOT_UNKNOWN_PROTOTYPE) return undefined;
				return { start, now };
			}

			/**
			 * Save a prototype of a module's own a node hands out as itself (its class's, or the one it inherits from), for the
			 * runs open (see {@link checkpointHandout}). The language's own prototypes, nodes and Proxies are left alone.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {*} prototype - The prototype.
			 * @returns {void}
			 * @private
			 */
			___checkpointPrototypeHandout(prototype) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				if (prototype === null || typeof prototype !== "object" || prototype === SNAPSHOT_UNKNOWN_PROTOTYPE) return;
				if (isLanguagePrototype(prototype) || resolveWrapper(prototype) !== null) return;
				checkpointHandout(wrapper.____slothlet, prototype);
			}

			/**
			 * Before a file's code runs outside every run while a run is open: save every node of the file once per window (see
			 * `checkpointOnce` in `helpers/run-snapshot`), so a change the code makes to what the file exports through its own
			 * variables does not reach the runs open. An object a node holds that has no node yet is saved too.
			 * @param {UnifiedWrapper} wrapper - The leaf about to run.
			 * @returns {void}
			 * @private
			 */
			___checkpointFile() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				const slothlet = wrapper.____slothlet;
				const domain = domainOf(slothlet);
				if (!runsOpen(domain)) return;
				// A call made in a run saves nothing: what it changes through the module's own variables reaches the runs that read it.
				if (runningRecord(slothlet) !== null) return;
				// The answers of the instance's recorded accessors are saved once per window too, whichever file runs, while a run
				// under full isolation is open: an object a node's accessor was taken from can be changed through any file (#1823).
				if (domain.fullRuns > 0)
					checkpointOnce(domain, "accessors", () => {
						const list = accessorList(slothlet);
						if (list !== undefined) beforeChange(domain, list, () => instanceAccessors(slothlet));
					});
				const filePath = wrapper.____slothletInternal.filePath;
				if (!filePath) return;
				checkpointOnce(domain, filePath, () => {
					const seen = new Set();
					const skip = (held) => resolveWrapper(held) !== null;
					const nodes = fileNodes(slothlet, filePath);
					// The nodes standing for what the getters of the file's nodes answered are the file's too: no file index holds
					// them (see answerNode in values), so they are found through the nodes the file's build made (#1469).
					const listed = setFrom(nodes);
					const below = new Set();
					for (let index = 0, count = nodes.length; index < count; index++) answerNodesBelow(nodes[index], below);
					// A node a merge gave an accessor of an object of the file's holds what that object holds there.
					const merged = nodesMergedFrom(slothlet, filePath);
					for (let index = 0; index < merged.length; index++) SetMethods.add(below, merged[index]);
					for (const node of setValues(below)) if (!SetMethods.has(listed, node)) listPush(nodes, node);
					for (let index = 0; index < nodes.length; index++) {
						const node = nodes[index];
						if (node.____slothlet !== slothlet) continue;
						const internal = node.____slothletInternal;
						if (internal.invalid || (internal.mode === "lazy" && !internal.state.materialized)) continue;
						beforeChange(domain, node, captureFile);
						saveUnread(domain, node, seen, skip);
						// What the file exports as built-ins (a `Map`) and the prototypes of its own its code changes as themselves.
						checkpointNodeBuiltins(domain, node);
						checkpointNodePrototypes(domain, node);
					}
				});
			}

			/**
			 * Before a function a node's impl holds is handed out as it is rather than as a node of its own (a named export
			 * beside a file's default export that is a `Map`, which the node's composition layer holds): while a run is open,
			 * the node's file is saved for the runs open (see {@link ___checkpointFile}), as before a call through a node,
			 * since the caller runs the file's code with it.
			 * @param {*} value - What is handed out.
			 * @returns {void}
			 * @private
			 */
			___checkpointCodeHandout(value) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				if (typeof value === "function" && anyRunOpen()) this.___checkpointFile();
			}

			/**
			 * The prototype on a node's record (see {@link fillPrototype}), recorded now when the node was handed its value
			 * without it (a value put back as it was, or moved from another node). Until the node is given one, the record follows
			 * its value: a module that changes its own function's prototype changes what its node has.
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {object|Function|null} The prototype.
			 * @private
			 */
			___recordedPrototype() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				if (internal.prototypeOf !== internal.impl || (!internal.prototypeGiven && typeof internal.impl === "function")) {
					fillPrototype(wrapper);
				}
				return internal.prototype;
			}

			/**
			 * The prototype a node of a run's tree reads a member it removed from (see {@link runTreeHides}) through.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @returns {object|null} The prototype.
			 * @private
			 */
			___runTreeHiddenFrom() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				return Reflect.getPrototypeOf(wrapper.____slothletInternal.proxy ?? wrapper);
			}

			/**
			 * Run a call whose permission gate was deferred for a principal resolve (#459), returning its result
			 * through the same contract the #253 hook promotion uses.
			 *
			 * @param {object} wrapper - Target UnifiedWrapper.
			 * @param {Promise<void>} gate - The deferred gate from {@link deferForPrincipals}.
			 * @param {function(): *} run - Performs the call once the gate passes (enforcement already done).
			 * @returns {Promise<*>} The call's result. A genuinely-async leaf's callers already hold a Promise
			 *   contract, so it is returned plainly; a sync leaf's is guarded so value-coercion of the
			 *   unawaited Promise throws a named error instead of silently misbehaving.
			 * @private
			 */
			___runAfterPrincipalGate(gate, run) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				// Once the gate passes, the call's result is handed on into `promoted` by one of slothlet's own reactions, never
				// by adopting it in a job of the engine's, which would read as the caller handling it (#745).
				let settle;
				let fail;
				const promoted = new Promise((resolve, reject) => {
					settle = resolve;
					fail = reject;
				});
				ownReaction(
					PrototypeFunctions.Promise.then,
					gate,
					() => {
						try {
							handOn(run(), () => promoted, settle, fail);
						} catch (error) {
							fail(error);
						}
					},
					fail
				);
				const impl = wrapper.____slothletInternal.impl;
				const leafIsAsync = util.types.isAsyncFunction(impl) || util.types.isAsyncFunction(impl?.default);
				return leafIsAsync ? promoted : guardPromotedResult(promoted, wrapper.____slothletInternal.apiPath, wrapper.____SlothletError);
			}

			/**
			 * The record of a target's failure (#599): the one kept for it (the innermost code it was thrown from), or a new one that
			 * reads it as the target.
			 *
			 * Unwrapping the error, formatting its stack and naming its class each read accessors the code that threw it may have
			 * put there (or a Proxy's traps). Read in the caller's flow, after the target returned, they would run with the
			 * caller's identity; the record reads them as the code they belong to, each at most once and only when something asks
			 * (see failureRecord), so reporting the failure reads nothing off it in the caller's flow.
			 *
			 * @param {object} wrapper - The target's wrapper.
			 * @param {*} error - What the target threw or rejected with.
			 * @returns {object} The failure's record.
			 * @private
			 */
			___readTargetFailure(error) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/run", import.meta.url);
				const wrapper = this;
				return rememberMadeFailure(wrapper, error);
			}
		}
	);
}
