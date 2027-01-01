/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/traps.mjs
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
 * @fileoverview Traps layer of the wrapper: the node's Proxy and its traps.
 *
 * Upward services: none; this layer reads only layers below it and the table's own entries.
 * @module @cldmv/slothlet/handlers/unified-wrapper/traps
 * @internal
 */

import { handedNow, isFixedDefinition } from "#helpers/structure-close";
import { runtime_isWrappedClassInstance } from "#helpers/class-instance-wrapper";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import { segmentsOf } from "#helpers/segments";
import { util, EventEmitter, scheduleMacrotask } from "#helpers/platform";
import {
	isCarryLayer,
	isCompositionLayer,
	layerForwards,
	layerHeldKeys,
	layerMethodOriginal,
	layerUnderlying,
	holdMember,
	VALUE_REVOKED
} from "#helpers/composition";
import { isFrameworkName, isFrameworkReservedKey } from "#helpers/reserved-keys";
import { settleThenable, isHookProcessed, failureSource, deferThenableHandout, isThenableShape } from "#handlers/hook-manager";
import {
	handOn,
	ownThen,
	ownAwaitable,
	ownDerive,
	ownReaction,
	pinnedResultThen,
	pinnedThen,
	rejectsWith,
	SINK_SETTLED
} from "#helpers/promise-context";
import {
	ArrayMethods,
	Arrays,
	concatLists,
	copyList as listCopy,
	Boolean,
	filterList,
	FunctionMethods,
	functionToString,
	listPush,
	mapFrom,
	MapMethods,
	NativeObject,
	NativeProxy,
	Objects,
	Promise,
	PromiseMethods,
	Promises,
	PrototypeFunctions,
	Reflect,
	RegExpMethods,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
	splitText,
	String,
	StringMethods,
	Symbol,
	TypeError,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods,
	WeakRefMethods,
	WeakRef,
	Map
} from "#helpers/intrinsics";
import { anyRunOpen, runsOpen, domainOf, isRawRunView } from "#helpers/run-snapshot";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { handsOutAsModule } from "#handlers/frame-placement";
import { absorbsFrameworkName, isFrameworkInternal, isFrameworkMarkerKey } from "#handlers/framework-internals";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { engineOf } = builtinsJoinInternals("lib/handlers/unified-wrapper/traps");

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { enrollFront, objectRoute } = brandRecordInternals("lib/handlers/unified-wrapper/traps");

/**
 * Read-level permission gating for a resolved member value (default-on; opt out via
 * permissions.gating.read: false). Hoisted to module scope so a member read does not
 * create a closure per read — with keepNames, every named closure created per call
 * also costs a `__name` wrap (#752). The per-read state is passed as arguments instead
 * of closed over: the same values the per-read closure captured.
 * @param {object} wrapper - The node the read went through.
 * @param {string|symbol} prop - The member read.
 * @param {unknown} resolvedValue - The value the read resolved to, before gating.
 * @param {unknown} kept - The captured access a keeping node handed this read (#661), or null.
 * @param {object|null} access - This read's own access record, or null.
 * @returns {void}
 */
const enforceReadGate = (wrapper, prop, resolvedValue, kept, access, extract = false) => {
	// A walk taking a node's data reads no member through the gate: the view over what it builds decides each reader.
	if (extract) return;
	enforceRead(wrapper, prop, resolvedValue, undefined, kept, access);
};

/**
 * The read gate for the member a lazy node hands back that its view does not gate: it decides what a module reads and
 * leaves the host's read as it is, as the view's gate does for an eager node.
 * @param {object} wrapper - The node the read went through.
 * @param {string|symbol} prop - The member read.
 * @param {unknown} resolvedValue - The value the read resolved to, before gating.
 * @param {unknown} kept - The captured access a keeping node handed this read, or null.
 * @param {object|null} access - This read's own access record, or null.
 * @returns {void}
 */
const enforceModuleReadGate = (wrapper, prop, resolvedValue, kept, access, extract = false) => {
	// A walk taking a node's data reads no member through the gate: the view over what it builds decides each reader.
	if (extract) return;
	enforceRead(wrapper, prop, resolvedValue, undefined, kept, access, true);
};

/**
 * How many node-into-node delegations are running now, and the bound past which a chain of nodes holding
 * one another — a cycle, or a chain too deep to answer — refuses instead of recursing forever (#1394).
 * @type {number}
 */
let delegationDepth = 0;
const DELEGATION_DEPTH_LIMIT = 64;

/** The description-answer cache of the values layer, opened and closed around a descriptor trap's answer. @private */
let redactionWalkBegin;
/** The description-answer cache of the values layer, opened and closed around a descriptor trap's answer. @private */
let redactionWalkEnd;

/**
 * Delegate a change to the node the impl fronts (see the traps' delegation, #1394), refused past
 * the depth bound: a cycle of nodes holding one another cannot be answered.
 * @param {object} wrapper - The node making the change.
 * @param {function(): *} make - The delegated change on the fronted node.
 * @returns {*} What the delegated change answered.
 * @throws {SlothletError} `API_DELEGATION_CYCLE_REFUSED` past the depth bound.
 * @private
 */
const delegateNodeChange = (wrapper, make) => {
	if (delegationDepth >= DELEGATION_DEPTH_LIMIT)
		throw new wrapper.____SlothletError("API_DELEGATION_CYCLE_REFUSED", { path: segmentsOf(wrapper.____slothletInternal.apiPath) });
	delegationDepth++;
	try {
		return make();
	} finally {
		delegationDepth--;
	}
};

/**
 * The proxy of the node a held node's impl fronts (#1394). The impl may be the fronted node's
 * proxy or the wrapper instance itself — a `self` view of it unwraps to the instance (see
 * unwrapSelfView) — and either way the delegated change must route through the node's own traps, so it
 * targets the proxy.
 * @param {object} impl - The impl of the node the write went through.
 * @returns {?object} The fronted node's proxy, or null when the impl does not front a node.
 * @private
 */
const frontedProxyOf = (impl) => {
	const fronted = resolveWrapper(impl);
	if (fronted === null || fronted === undefined || !fronted.____slothletInternal) return null;
	const internal = fronted.____slothletInternal;
	return internal.proxy ?? fronted.___createProxy();
};

/**
 * Make a delegated change the node's impl asks for (see the traps' delegation, #1394), routed as the change
 * answers for (#1394):
 *
 * - Inside a full-isolation run with no tree of its own, the change is the run's own wherever it is made from: it
 *   goes to the run's view of the fronted node and stays in the run's record, and the instance's node never sees it.
 * - Held to the reader the change was vouched for (see `vouched` in the views layer), the delegated op runs as that
 *   reader, so the fronted node's own answers make every check the direct path makes — a set the direct path is
 *   refused, the held path is refused too, and one it is allowed, the held path is allowed (#1394).
 *
 * The change otherwise runs as it is. Past the depth bound the delegation refuses (see `delegateNodeChange`).
 * @param {object} wrapper - The node making the change.
 * @param {object} impl - The node's impl, which fronts the node the change goes to.
 * @param {object} fronted - The fronted node's proxy.
 * @param {function(object): *} make - The change, taking what it targets.
 * @returns {*} What the change answered.
 * @throws {SlothletError} `API_DELEGATION_CYCLE_REFUSED` past the depth bound.
 * @private
 */
const delegatedChangeOf = (wrapper, impl, fronted, make) => {
	let target = fronted;
	let pinned = null;
	const frontedNode = resolveWrapper(impl);
	if (frontedNode !== null && frontedNode !== undefined && frontedNode.____slothletInternal) {
		const parts = filterList(splitText(String(frontedNode.____slothletInternal.apiPath), "."), Boolean);
		const runView = runStoredSelfAt(wrapper.____slothlet, parts);
		if (runView !== null && runView !== undefined) target = runView;
		else {
			// The live runtime only: the direct path's own check resolves the reader a module kept from the access the
			// call carries, which the async runtime does not answer outside a call — pinning there would make the held
			// path stricter than the direct path it fronts (#1394).
			const reader = wrapper.____slothlet.config?.runtime === "live" ? viewsShared.vouchedReader() : null;
			if (reader !== null && reader !== undefined && reader !== HOST_READER && reader !== UNATTRIBUTED_READER) pinned = reader;
		}
	}
	return delegateNodeChange(wrapper, () => (pinned === null ? make(target) : runAsMaker(pinned, () => make(target))));
};

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let reservedKeysOwn,
	trustedRootOwn,
	registerLeafFile,
	hasOwn,
	reportWalkActive,
	FRAMEWORK_WRITES,
	SELF_VIEW_NODES,
	isUnchangingDefinition,
	SELF_INSTANCE_NODES,
	unwrapSelfView,
	selfModuleReader,
	selfModuleCeilings,
	selfIsMethodNode,
	INTRINSIC_HAS_INSTANCE,
	inherits,
	isEnginePromise,
	isErrorValue,
	dataKind,
	inheritedEngineMember,
	valueOfFor,
	NODE_MEMBER,
	holdsDataKind,
	dataHandout,
	dataNodeHandout,
	frontedDataMember,
	NO_STORED_VALUE,
	placingTrap,
	assertOwnedWrite,
	rulesShared,
	runShared,
	takeRunWrite,
	runStoredSelfAt,
	runAsMaker,
	viewsShared,
	HOST_READER,
	UNATTRIBUTED_READER,
	runKeptMemberWrite,
	NODE_TARGETS,
	snapshotPrototype,
	checkpointHandout,
	builtinBehind,
	snapshotBarrier,
	takeCapturedAccess,
	withKeptAccessorRead,
	isRestartStale,
	takeAccess,
	beginAccess,
	endAccess,
	enforceRead,
	extractChainRead,
	WRAPPER_ANSWERED_PROPS,
	GET_TRAP_ALLOWED_INTERNALS,
	valueHoldsName,
	isBuiltinFunctionMember,
	enforceCodeMember,
	isCodeMemberWithheld,
	behindGivenView,
	prototypeGiven,
	inRunTree,
	hostFront,
	ownRunTreeArray,
	markRunTreeHeld,
	runTreeHides,
	ownsPrototype,
	moduleObjectOf,
	OBJECT_PROTO_SETTER,
	moduleObjectKeys,
	NO_NODE_PRIMITIVE,
	nodePrimitive,
	followModuleObject,
	reportsWritable,
	onImpl,
	originalAccessor,
	nodesShared,
	memberHoldsCode,
	searchDepth,
	searchBudget,
	noteHandedArguments,
	FUNCTION_NODES,
	nodeRefOf,
	prototypeForReader,
	prototypeForHolder,
	behindMemberView,
	emitterOwnPrototype,
	listenerTableAnswer,
	readsEngineProto,
	instanceClassNode,
	UNLOADED_HAS_INSTANCE,
	functionOf,
	hasOwnMember,
	isArrayMember,
	isReadRedacted,
	fixedDescriptor,
	arrayKeyHolder,
	SERIALIZERS,
	FRAMEWORK_SERIALIZERS,
	WALK_CODE,
	WALK_SHAPES,
	EXTRACT_MEMBERS,
	enforcePermission,
	refuseNodeStructureClose,
	nodeInCycle,
	capturedReader,
	capturedView,
	heldCaller,
	readAsReader,
	codeReadAllowed,
	INSPECT_HOOKS,
	asText,
	bindCapturedIdentity,
	guardPromotedResult,
	unwrapError,
	createNamedProxyTarget,
	findThen,
	isAwaitableThen,
	isFixedOnTarget,
	isArrayIndex,
	isPosition,
	isPastFixedLength,
	adoptArrayIntegrity,
	canDefine,
	definitionBindsTarget,
	isFixedReadOnly,
	shellValue,
	refuseFixedObjectDefinition,
	syncArrayIntegrity,
	standInMember,
	withRestartForwarding,
	inspectShown,
	hostRunDefiner,
	makerInstanceID,
	inspectReceiver,
	ownHookShown,
	isRunViewReceiver,
	privateCallReceiverOf,
	privateCallResult,
	defineProxyInspect,
	UnifiedWrapper,
	isClassInstance,
	resolveWrapper,
	registerProxy,
	adoptAccessor,
	checkedAccessorHalves,
	ownHalf,
	unviewedHalf,
	shellHalves,
	proxyHalves,
	runHeldHalf,
	frameworkWrite,
	givenAsIs,
	givenViewOn,
	resultViews,
	resultPreWalk,
	viewRecordOf,
	withheldOf,
	SEALED_SHELL_READER,
	standInAnswer,
	callingModule,
	isSlothletValue,
	ownOrigin,
	INTRINSICS,
	makerOf,
	LAYER_FRONTS,
	CLASS_INSTANCES,
	FUNCTION_NODE_SETS,
	isSharedValue,
	recordPrototypePath,
	prototypeSiteOf,
	prototypeHandleOf,
	WITHHELD_PROTOTYPES,
	markFrameworkInternal,
	atClassSite,
	DATA_NODE_IMPLS,
	isTerminalData,
	accessEntry,
	pinsAsCode,
	pinnedCodeMember,
	RUN_VIEW_ACCESS,
	SETTLED_CHECKPOINTS,
	getterCopy,
	isCallerLocked,
	INHERITED_MEMBER_NODES,
	EMPTY_INHERITED_NODES,
	PENDING_INVARIANT_READ,
	HAS_INSTANCE_BY_IMPL,
	selfHasInstance,
	FUNCTION_HAS_INSTANCE,
	isModuleAdoptedAccessor,
	moduleWriteDecision,
	dropAdoptedRecord,
	replacedAccessor,
	isModuleStandIn,
	moduleProxyRoute,
	moduleProxyShapeEntry,
	definesOnInstance,
	frontsLiveValue,
	ordinaryKeyOrder,
	runMirrored,
	readGatingOn,
	isModuleProxy,
	moduleProxyMember,
	noteAnswerNode,
	forgetAnswerNode,
	answerNode;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/** Whether {@link TrapsLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * The order a function lists the keys of its kind in, per kind, as the engine running lists them on a twin of that
 * kind: the engines disagree on `length`, `name` and `prototype` (SpiderMonkey puts `prototype` first, V8 puts
 * `length` first, #1230). Each kind's order and its set are computed once at load, from a twin of that kind; a node
 * lacking one of the keys lists the ones it has in its kind's order.
 * @type {ReadonlyMap<string, {order: string[], keys: Set<string>}>}
 * @private
 */
const FUNCTION_KIND_ORDERS = (() => {
	const kindOrder = (kind, twin) => {
		const order = [];
		for (let ofIndex = 0, ofList = Reflect.ownKeys(twin); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (key === "length" || key === "name" || key === "prototype") listPush(order, key);
		}
		return [kind, { order, keys: setFrom(order) }];
	};
	return mapFrom([
		kindOrder("plain", function slothletPlainTwin() {}),
		kindOrder("class", class slothletClassTwin {}),
		kindOrder("generator", function* slothletGeneratorTwin() {}),
		kindOrder("asyncGenerator", async function* slothletAsyncGeneratorTwin() {}),
		// An arrow stands for every function with no `prototype` of its own: an arrow, an async function, a method.
		kindOrder("prototypeLess", () => {})
	]);
})();

/** The constructors a generator and an async generator answer `instanceof` on, taken at load. @type {Function[]} */
const FUNCTION_KIND_TWIN_CONSTRUCTORS = [function* () {}.constructor, async function* () {}.constructor];

/** The reader of an inspect hook that could not be told when the hook was read. */
const UNTOLD_READER = Objects.freeze({ __proto__: null, wrapper: null, ceiling: null });

/**
 * The module reading a node's inspect hook now, kept with the hook it is handed: who called, by the flow or, where no
 * flow names a caller, by the frames, as the member read gate tells it. Only who read is kept, never what the rules
 * answered: they decide each time the hook is called. While the rules are off no reader is looked up: the hook then
 * answers by who calls it.
 * @param {object} wrapper - The node's wrapper.
 * @returns {{wrapper: object|null, ceiling: object|null}|null} The reader; null for the host, and while the rules are off.
 * @private
 */
function inspectHookReader(wrapper) {
	const slothlet = wrapper.____slothlet;
	if (!slothlet?.handlers?.permissionManager?.isEnabled?.()) return null;
	const identity = slothlet?.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	if (identity?.currentWrapper) return { wrapper: identity.currentWrapper, ceiling: identity.ceiling ?? null };
	if (identity?.unresolved) return UNTOLD_READER;
	const held = {};
	try {
		const definer = hostRunDefiner(slothlet, false, null, held, identity);
		return definer === null ? null : { wrapper: definer, ceiling: held.ceiling ?? null };
	} catch (error) {
		if (error?.code !== "PERMISSION_DENIED") throw error;
		return UNTOLD_READER;
	}
}

/**
 * Run what an inspect hook shows as the module that read the hook, whoever calls it. A call that module makes itself runs
 * where it is.
 * @param {object} wrapper - The node's wrapper.
 * @param {{wrapper: object|null, ceiling: object|null}} reader - The reader (see {@link inspectHookReader}).
 * @param {Function} show - Gives what is shown.
 * @returns {*} What is shown: `[Object]` for a reader that could not be told.
 * @private
 */
function shownAsReader(wrapper, reader, show) {
	const slothlet = wrapper.____slothlet;
	const instanceID = reader.wrapper === null ? null : makerInstanceID(slothlet);
	if (instanceID === null) return "[Object]";
	const identity = slothlet.contextManager.getCallerIdentity?.(slothlet.instanceID);
	if (identity?.currentWrapper === reader.wrapper && (identity.ceiling ?? null) === reader.ceiling) return show();
	return slothlet.contextManager.runInContext(
		instanceID,
		show,
		undefined,
		[],
		reader.wrapper,
		true,
		false,
		reader.ceiling,
		null,
		false,
		true
	);
}

/**
 * What an inspect hook a module read with the rules on answers, whoever calls it and whenever: text. With the rules
 * still on it is what that module's own reads allow.
 * @param {object} wrapper - The node's wrapper.
 * @param {{wrapper: object|null, ceiling: object|null}} reader - The reader (see {@link inspectHookReader}).
 * @param {Array<*>} args - The hook's arguments.
 * @param {function(): *} show - Gives what is shown.
 * @returns {string} The text: `[Object]` for a reader that could not be told.
 * @private
 */
function takenAnswer(wrapper, reader, args, show) {
	if (reader === UNTOLD_READER) return "[Object]";
	const text = () => asText(wrapper, args, show);
	return wrapper.____slothlet?.handlers?.permissionManager?.isEnabled?.() ? shownAsReader(wrapper, reader, text) : text();
}

/**
 * The kind of function `fn` is, as its own `prototype` tells: a generator or an async generator answers `instanceof`
 * on its kind's constructor, a class holds a non-writable `prototype`, a function with no `prototype` of its own (an
 * arrow, an async function, a method) is prototype-less, and anything else is a plain function.
 * @param {Function} fn - The function.
 * @returns {string} The kind, a key of {@link FUNCTION_KIND_ORDERS}.
 * @private
 */
function functionKind(fn) {
	const prototype = Objects.getOwnPropertyDescriptor(fn, "prototype");
	if (!prototype || !("value" in prototype) || prototype.value === null) return "prototypeLess";
	if (fn instanceof FUNCTION_KIND_TWIN_CONSTRUCTORS[0]) return "generator";
	if (fn instanceof FUNCTION_KIND_TWIN_CONSTRUCTORS[1]) return "asyncGenerator";
	return prototype.writable === false ? "class" : "plain";
}

/**
 * The `Symbol.hasInstance` a loaded callable node answers (#632): the language's own test against its function, which
 * walks the instance's prototype chain to the function's `prototype` without running any of the module's code.
 * @param {Function} fn - The node's function.
 * @returns {Function} The test.
 * @private
 */
function hasInstanceOf(fn) {
	let test = WeakMapMethods.get(HAS_INSTANCE_BY_IMPL, fn);
	if (!test) {
		// A class extending the node's view inherits from the member view a reader got of `prototype`, which counts as it
		// (see selfHasInstance); a function with no `prototype` of its own (a bound one) answers as the language does.
		test = (value) => {
			const prototype = fn.prototype;
			return prototype !== null && typeof prototype === "object"
				? selfHasInstance(prototype, value)
				: Reflect.apply(FUNCTION_HAS_INSTANCE, fn, [value]);
		};
		WeakMapMethods.set(HAS_INSTANCE_BY_IMPL, fn, test);
	}
	return test;
}

/**
 * Take the pending engine read {@link PENDING_INVARIANT_READ} when it is this one.
 *
 * @param {object} wrapper - The node's wrapper whose descriptor is read.
 * @param {string|symbol} prop - The key read.
 * @returns {boolean} Whether this read is the engine's check after a view's definition.
 * @private
 */
function takeInvariantRead(wrapper, prop) {
	const pending = PENDING_INVARIANT_READ;
	PENDING_INVARIANT_READ = null;
	return pending !== null && pending.wrapper === wrapper && pending.prop === prop;
}

/**
 * Whether a node holds a member fixed (non-configurable): on its target, on its wrapper, or on the value behind it.
 * @param {object} wrapper - The node's wrapper.
 * @param {object} target - The proxy's target.
 * @param {string|symbol} prop - The member.
 * @returns {boolean} True when the member cannot be removed.
 * @private
 */
function holdsFixed(wrapper, target, prop) {
	if (isFixedOnTarget(target, prop)) return true;
	if (target !== wrapper && isFixedOnTarget(wrapper, prop)) return true;
	const impl = wrapper.____slothletInternal.impl;
	return impl !== null && typeof impl === "object" && !util.types.isProxy(impl) && isFixedOnTarget(impl, prop);
}

/**
 * Keep the node made for a member a node inherits (see {@link inheritedMemberNode}).
 * @param {object} wrapper - The node's wrapper.
 * @param {PropertyKey} prop - The member's key.
 * @param {*} value - The member's value.
 * @param {*} node - The node made for it.
 * @returns {*} `node`.
 * @private
 */
function keepInheritedMemberNode(wrapper, prop, value, node) {
	let byKey = WeakMapMethods.get(INHERITED_MEMBER_NODES, wrapper);
	if (byKey === undefined) WeakMapMethods.set(INHERITED_MEMBER_NODES, wrapper, (byKey = new Map()));
	MapMethods.set(byKey, prop, { value, node });
	return node;
}

/**
 * The node a node made before for a member it inherits, while that member still has the same value.
 * @param {object} wrapper - The node's wrapper.
 * @param {PropertyKey} prop - The member's key.
 * @param {*} value - The member's value now.
 * @returns {*} The node, or `undefined`.
 * @private
 */
function inheritedMemberNode(wrapper, prop, value) {
	const held = MapMethods.get(WeakMapMethods.get(INHERITED_MEMBER_NODES, wrapper) ?? EMPTY_INHERITED_NODES, prop);
	return held !== undefined && held.value === value ? held.node : undefined;
}

/**
 * Whether a node inherits a member by a symbol key from the prototype on its record (see {@link ownsPrototype}).
 * @param {object} wrapper - The node's wrapper.
 * @param {symbol} prop - The key.
 * @returns {boolean} Whether it does.
 * @private
 */
function inheritsSymbol(wrapper, prop) {
	const prototype = wrapper.___nodeInherits(prop);
	return prototype !== undefined && prototype !== null && Reflect.has(prototype, prop);
}

/**
 * Whether the node cached on an array's wrapper for a key only stands for a member the array inherits from its class
 * (a method, a data member, a getter's answer, a hook): reading it caches a node, which is no member the array holds.
 * Decided by descriptors alone, so no getter runs and no `Proxy` trap of the module's is called: an inherited accessor
 * is never an own member, an inherited data member counts when the node was made from that value, and a member the
 * array holds itself, a mount under the same name, or a prototype chain a `Proxy` stands in, is a member as before.
 * @param {Array<*>} array - The array member's impl.
 * @param {string|symbol} key - The key.
 * @param {*} cached - What the wrapper holds at the key.
 * @returns {boolean} True when the node only caches the inherited member.
 * @private
 */
function standsForInheritedMember(array, key, cached) {
	const source = resolveWrapper(cached)?.____slothletInternal.sourceValue;
	if (source === undefined) return false;
	let holder = layerUnderlying(array);
	if (util.types.isProxy(holder) || hasOwn(holder, key)) return false;
	for (holder = Reflect.getPrototypeOf(holder); holder !== null; holder = Reflect.getPrototypeOf(holder)) {
		if (util.types.isProxy(holder)) return false;
		const described = Reflect.getOwnPropertyDescriptor(holder, key);
		if (described === undefined) continue;
		return !("value" in described) || described.value === source;
	}
	return false;
}

/**
 * Whether a thenable a leaf returns is settled during the call instead of deferred to the caller's await: in the live
 * runtime with permissions on, the call would finish and the query would run at a later await with nobody to hold it
 * to a rule — settling it now keeps it inside the call's own enforcement, as on next (#1369).
 * @param {object} wrapper - The wrapper of the call the thenable came out of.
 * @returns {boolean} True when the thenable settles now.
 * @private
 */
function settlesDuringCall(wrapper) {
	const slothlet = wrapper.____slothlet;
	return slothlet.config?.runtime === "live" && slothlet.handlers?.permissionManager?.isEnabled?.() === true;
}

/**
 * What a function called on a node holding a composition layer over a class instance runs on (#1579): the instance,
 * standing for the node when it comes back, as the receiver is on the same node with no layer (see
 * {@link liveReceiver}) — a method of the instance, or one of another node's steered onto this one with `.call()`. A
 * view `self` handed out counts only when it is a view of the node the method was read from, and a node of a run's tree
 * holding members the run gave it stays the receiver, as {@link liveReceiver} decides for a node with no layer. A
 * function the file exports beside the default, which the layer holds itself, runs on the node as given.
 * @param {*} thisArg - The receiver the call was made on.
 * @param {object} thisArgWrapper - Its wrapper.
 * @param {object} layer - The composition layer the receiver's node holds.
 * @param {object} methodNode - The wrapper of the function called.
 * @returns {object|undefined} The instance, or `undefined` when the call runs on `thisArg` as given.
 * @private
 */
function layerReceiver(thisArg, thisArgWrapper, layer, methodNode) {
	const underlying = layerUnderlying(layer);
	if (!isClassInstance(underlying)) return undefined;
	const internal = thisArgWrapper.____slothletInternal;
	if (internal.runHeldKeys !== undefined || internal.runHiddenKeys !== undefined) return undefined;
	const methodPath = methodNode?.____slothletInternal?.apiPath;
	const holderPath = internal.apiPath;
	if (typeof methodPath === "string" && typeof holderPath === "string" && StringMethods.startsWith(methodPath, holderPath + ".")) {
		const key = StringMethods.slice(methodPath, holderPath.length + 1);
		if (!StringMethods.includes(key, ".") && !layerForwards(layer, key)) return undefined;
	}
	if (WeakMapMethods.has(SELF_VIEW_NODES, thisArg) && !selfIsMethodNode(thisArg, methodNode)) return undefined;
	// A method running on the instance changes it where no trap sees it: the node is saved first for the runs open.
	if (anyRunOpen()) snapshotBarrier(thisArgWrapper);
	WeakMapMethods.set(SELF_INSTANCE_NODES, underlying, unwrapSelfView(thisArg));
	return underlying;
}

/**
 * What `this` is when a node's own code runs on a value a node fronts: a method called on the node, or the hook the
 * value holds under `util.inspect.custom` (#1395). One decision for both, so they cannot drift apart. The value itself
 * for a node fronting a value a module keeps whole (and, for a view `self` handed out, only when it is a view of
 * `methodNode`), saved first for the runs open and standing for its node when it comes back through `self`; the
 * `thisArg` as given for anything else.
 * @param {*} thisArg - The receiver the call was made on.
 * @param {object} methodNode - The wrapper of the node the method or hook was read from.
 * @returns {*} What `this` is.
 * @private
 */
function liveReceiver(thisArg, methodNode) {
	const thisArgWrapper = resolveWrapper(thisArg);
	const thisArgImpl = thisArgWrapper?.____slothletInternal?.impl;
	// A removed subtree's wrapper stays out even though removal keeps the impl on it now
	// (the user ruling of 2026-12-28): a stale reference must not read as "live identity" —
	// substituting the taken node's value as `this` hands the underlying call a receiver the
	// tree no longer holds. Require the resolved impl to still be a real object/function on
	// a wrapper that is not retired.
	const thisArgImplIsUsable =
		thisArgImpl !== null &&
		(typeof thisArgImpl === "object" || typeof thisArgImpl === "function") &&
		thisArgWrapper?.____slothletInternal?.invalid !== true;
	// A node holding a composition layer over a class instance (a default export beside named ones, #1579): a method of
	// the instance runs on the instance, which stands for the node when it comes back, as it does for the same node with
	// no layer; any other function called on the node runs on the node.
	if (thisArgImplIsUsable && isCompositionLayer(thisArgImpl))
		return layerReceiver(thisArg, thisArgWrapper, thisArgImpl, methodNode) ?? thisArg;
	const thisArgIsLiveIdentity =
		thisArgWrapper &&
		thisArgImplIsUsable &&
		(thisArgWrapper.____slothletInternal.deferChildAdopt ||
			(EventEmitter && inherits(thisArgImpl, EventEmitter)) ||
			isClassInstance(thisArgImpl));
	// A view `self` handed out is swapped for the value only when it is the method's own module's view of
	// the node the method was read from. A view of any other node a caller steers the method onto
	// (`.call()` / `.apply()`) stays the caller's view, whose writes are held to the caller (#625): the
	// value itself would let any module write another module's instance through a method of its own.
	// A node of a run's tree that holds members the run gave it over its live value stays the receiver, so the method
	// reads and writes the run's copy (see runTreeHolds), as a method called on a copy works on the copy.
	const thisArgIsOwnIdentity =
		thisArgIsLiveIdentity &&
		thisArgWrapper.____slothletInternal.runHeldKeys === undefined &&
		thisArgWrapper.____slothletInternal.runHiddenKeys === undefined &&
		(!WeakMapMethods.has(SELF_VIEW_NODES, thisArg) || selfIsMethodNode(thisArg, methodNode));
	const effective = thisArgIsOwnIdentity ? thisArgImpl : thisArg;
	// A method running on the value itself changes it where no trap sees it: the node is saved first for the runs
	// open (see helpers/run-snapshot).
	if (thisArgIsOwnIdentity && anyRunOpen()) snapshotBarrier(thisArgWrapper);
	// The value stands for its node when it comes back through `self` (#625).
	if (thisArgIsOwnIdentity) WeakMapMethods.set(SELF_INSTANCE_NODES, thisArgImpl, unwrapSelfView(thisArg));
	return effective;
}

/**
 * Whether the code running now may read every member of a node without the rules refusing any: true with the
 * permission system off, for the host, and for a caller (and each call it supplies code to)
 * no rule could refuse a read beneath the node's path.
 * @param {object} slothlet - The instance.
 * @param {object} node - The node's wrapper.
 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making, if any.
 * @returns {boolean} True when the node may be replaced by its instance for this caller.
 * @private
 */
function callerReadsUnrestricted(slothlet, node, kept) {
	const permissionManager = slothlet.handlers?.permissionManager;
	if (!permissionManager?.isEnabled?.()) return true;
	const reader = selfModuleReader(slothlet) ?? kept?.reader ?? null;
	if (reader === null) return true;
	const readerInternal = reader.____slothletInternal;
	// Code the live runtime could not attribute is held to the rules as any caller is, with no module to name.
	if (!readerInternal) return false;
	const nodePath = String(node.____slothletInternal.apiPath ?? "");
	const callers = concatLists([reader], selfModuleCeilings(slothlet, reader));
	for (let i = 0; i < callers.length; i++) {
		const internal = callers[i].____slothletInternal;
		if (permissionManager.readMayRefuseBeneath(String(internal.apiPath ?? ""), nodePath)) return false;
	}
	return true;
}

/**
 * The arguments of a method that runs on a class instance, with each node that fronts that same instance (its own echo
 * node, say) replaced by the instance, as a call in plain JS hands it over. The list is copied only when one is replaced.
 * With the permission system on, a node is replaced only for a caller the rules could not refuse a read of the node's
 * members (the host, or a caller with no deny beneath the node): the instance itself would
 * hand a refused caller the members the node holds back.
 * @param {Array<*>} args - The arguments.
 * @param {*} receiver - What the method runs on.
 * @param {object} slothlet - The instance.
 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making, if any.
 * @returns {Array<*>} The arguments the method gets.
 * @private
 */
function instanceForOwnNode(args, receiver, slothlet, kept) {
	let out = args;
	for (let index = 0; index < args.length; index++) {
		const arg = args[index];
		if (arg === null || (typeof arg !== "object" && typeof arg !== "function")) continue;
		const node = resolveWrapper(unwrapSelfView(arg));
		if (node?.____slothletInternal?.impl !== receiver) continue;
		if (!callerReadsUnrestricted(slothlet, node, kept)) continue;
		if (out === args) out = listCopy(args);
		out[index] = receiver;
	}
	return out;
}

/**
 * Run a hooked call whose path has around hooks.
 *
 * @param {object} wrapper - The UnifiedWrapper being invoked.
 * @param {object} hookManager - The instance's HookManager.
 * @param {Array<object>} arounds - Around hooks that fire for this call (already permission-filtered).
 * @param {{asyncBefore: boolean, asyncAfter: boolean, asyncAround: boolean}} strategy - The path's dispatch strategy.
 * @param {*} thisArg - Receiver for the target.
 * @param {Array} callArgs - Arguments the caller passed.
 * @param {object} api - Bound API handed to hooks.
 * @param {object} ctx - User context handed to hooks.
 * @param {{store: object|null, identity: object}|null} [entryIdentity=null] - The caller identity the permission
 *   gate resolved, which the target is entered with (see enforcePermission).
 * @returns {*} The call's result — a plain value on the synchronous pipeline, a Promise on the
 *   asynchronous one (guarded when a synchronous target was promoted).
 * @private
 *
 * @description
 * Pipeline order, outermost first: `always`/`error` observers → around hooks (highest priority
 * outermost) → before hooks → the function → after hooks. The observers sit outside the around
 * chain, so they see exactly what the caller receives: an error an around hook rethrows reaches the
 * error hooks (with the source of wherever it was first thrown), one it swallows does not, and
 * `always` fires once after the chain settles. `suppressErrors` likewise applies to what escapes the
 * chain — inside it, failures propagate through `next()` so an around hook can handle them.
 *
 * The synchronous pipeline is kept when every matching before/after/around handler is synchronous
 * and the target is not declared `async` (and, in lazy mode, is already materialized); otherwise the
 * whole call runs asynchronously, with the same promotion guard as a call promoted by an async
 * before/after hook.
 */
function runAroundPipeline(wrapper, hookManager, arounds, strategy, thisArg, callArgs, api, ctx, entryIdentity = null) {
	const internal = wrapper.____slothletInternal;
	const path = internal.apiPath;
	const contextManager = wrapper.____slothlet.contextManager;
	const instanceID = wrapper.____slothlet.instanceID;

	// Who is calling: the same resolution that makes `metadata.caller()` inside the target null —
	// the target's execution store takes its caller from the wrapper active in THIS instance's flow
	// at the moment of the call.
	const callerWrapper = contextManager.getCallerIdentity(instanceID)?.currentWrapper ?? null;
	const entry = !callerWrapper;
	// The same `caller` object a version dispatcher and a permission record get: { path, module, metadata, version }.
	const caller = callerWrapper ? (wrapper.____slothlet.handlers.versionManager?.buildCallerArg(callerWrapper) ?? null) : null;

	// Only a pinned (module-registered) around hook runs under a different identity than the call, so
	// only then is the call's own flow captured for its next() to restore.
	const flow = ArrayMethods.some(arounds, (hook) => isCallerLocked(hook.handler)) ? contextManager.captureFlow(instanceID) : null;
	const runInCallerFlow = flow ? (fn) => contextManager.runInFlow(flow, fn) : null;

	// First record wins: an error rethrown by an around hook keeps the source it was first thrown
	// from; an error an around hook throws itself is recorded as an `around` failure. Matched with
	// Object.is, so a rejection value not equal to itself (NaN) still finds its record.
	const sources = [];
	const errorSink = (error, source) => {
		if (!ArrayMethods.some(sources, (entryRecord) => Objects.is(entryRecord.error, error))) listPush(sources, { error, source });
	};
	// The stage to report a rejection nothing recorded as; see AroundChainOptions.onUnobserved.
	let unobserved = null;
	const onUnobserved = (source) => {
		unobserved = source;
	};
	// The deferred hand-out the core made for a hand-written thenable the target returned (#1369): what an
	// around hook that passes the target through hands the caller, whose await settles it and runs the
	// reactions it carries. Null when the target returned none.
	let deferredHandout = null;
	const functionSource = (error) => failureSource({ type: "function", at: wrapper.____clock.now() }, wrapper.___readTargetFailure(error));

	const invokeTarget = (targetArgs) => {
		const impl = internal.impl;
		// rawErrors: a leaf's throw is application data — never re-typed (#252).
		if (typeof impl === "function") {
			return contextManager.runInContext(
				wrapper.____instanceID,
				impl,
				thisArg,
				targetArgs,
				wrapper,
				true,
				false,
				null,
				entryIdentity,
				true
			);
		}
		if (impl && typeof impl === "object" && typeof impl.default === "function") {
			return contextManager.runInContext(
				wrapper.____instanceID,
				impl.default,
				impl,
				targetArgs,
				wrapper,
				true,
				false,
				null,
				entryIdentity,
				true
			);
		}
		throw new wrapper.____SlothletError("API_PATH_NOT_CALLABLE", { path: segmentsOf(path), received: typeof impl });
	};

	// Observers, run once per call on the way out. A deferred hand-out (a hand-written thenable the target
	// returned, handed through the around hooks) runs them with its reactions, at whoever settles on it —
	// so a settlement that reaches the outer settle after the reactions have run them propagates only.
	const observersFired = { value: false };
	const settleValue = (value) => {
		if (observersFired.value) return value;
		observersFired.value = true;
		hookManager.executeAlwaysHooks(path, callArgs, value, false, [], api, ctx);
		return value;
	};
	const settleError = (error) => {
		if (observersFired.value) {
			// The observers ran for this call already (the hand-out's reactions): the rejection only propagates.
			if (wrapper.____slothlet.config?.hook?.errors === "suppress") return undefined;
			throw error;
		}
		observersFired.value = true;
		// Every rejection is recorded on its way out except one of a thenable no view could be put on (a frozen
		// `then`); that one is the target's, so it is classified as the target before anything reads it (#599).
		const recordedSource = ArrayMethods.find(sources, (record) => Objects.is(record.error, error))?.source;
		const unrecorded = recordedSource === undefined && unobserved ? wrapper.___readTargetFailure(error) : null;
		const originalError = unrecorded ? unrecorded.originalError() : unwrapError(error);
		// A failure an inner hooked call already reported is not reported again (same rule as the
		// pipeline without around hooks); `always` still observes this call.
		if (!isHookProcessed(error)) {
			const recorded = recordedSource ?? failureSource({ ...unobserved }, unrecorded ?? hookManager.failureOf(error));
			hookManager.executeErrorHooks(path, originalError, recorded, callArgs, api, ctx);
		}
		hookManager.executeAlwaysHooks(path, callArgs, undefined, true, [originalError], api, ctx);
		if (wrapper.____slothlet.config?.hook?.errors === "suppress") return undefined;
		throw error;
	};

	const leafIsAsync = util.types.isAsyncFunction(internal.impl) || util.types.isAsyncFunction(internal.impl?.default);
	const lazyPending = internal.mode === "lazy" && !internal.state.materialized;
	const promoted = strategy.asyncBefore || strategy.asyncAfter || strategy.asyncAround;
	const options = { caller, entry, errorSink, runInCallerFlow, onUnobserved };

	if (promoted || leafIsAsync || lazyPending) {
		// Every stage's promise stands for what it awaits (#745): core's for the call's own promise, a hook's for what the
		// hook returned (see HookManager#executeAroundChain), and the promise handed out for the outermost stage. So the
		// promise handed out is of the call's promise's class while each hook hands on what `next()` gave it as it is, and
		// of the class of the promise a hook returned in its place otherwise, as a plain wrapper function's caller holds.
		const core = async (coreArgs, cell) => {
			const beforeResult = await hookManager.executeBeforeHooksAsync(path, coreArgs, api, ctx, errorSink);
			if (beforeResult.shortCircuit) return beforeResult.value;
			coreArgs = beforeResult.args;
			let settled;
			try {
				if (internal.mode === "lazy" && !internal.state.materialized) {
					await wrapper.___materialize();
				}
				const raw = invokeTarget(coreArgs);
				// One read of `then` decides the settle (#1341): the function read here is the one the settle goes
				// through, so a returned thenable's `then` getter runs once per call, as plain JS's await runs it.
				const rawThen = raw && typeof raw === "object" ? raw.then : undefined;
				settled = typeof rawThen === "function" ? await ownAwaitable(raw, () => cell.outer, rawThen) : raw;
			} catch (error) {
				errorSink(error, functionSource(error));
				rejectsWith(cell.outer, error);
				throw error;
			}
			const afterResult = await hookManager.executeAfterHooksAsync(path, settled, coreArgs, api, ctx, errorSink);
			return afterResult.modified ? afterResult.result : settled;
		};
		const run = ownDerive(
			hookManager.executeAroundChain(arounds, path, callArgs, api, ctx, { ...options, core, isAsync: true }),
			settleValue,
			settleError,
			pinnedThen
		);
		// Same contract as a call promoted by an async before/after hook: a target declared `async`
		// already hands its callers a Promise; a promoted synchronous one hands back a guarded one.
		return promoted && !leafIsAsync ? guardPromotedResult(run, path, wrapper.____SlothletError) : run;
	}

	const core = (coreArgs) => {
		const beforeResult = hookManager.executeBeforeHooks(path, coreArgs, api, ctx, errorSink);
		if (beforeResult.shortCircuit) return beforeResult.value;
		coreArgs = beforeResult.args;
		let result;
		try {
			result = invokeTarget(coreArgs);
		} catch (error) {
			errorSink(error, functionSource(error));
			throw error;
		}
		const afterReaction = (resolved) => {
			const afterResult = hookManager.executeAfterHooks(path, resolved, coreArgs, api, ctx, errorSink);
			return afterResult.modified ? afterResult.result : resolved;
		};
		const recordAsTarget = (error) => errorSink(error, functionSource(error));
		// A plain (not `async`-declared) target returning a Promise: after hooks attach to it, exactly
		// as on the pipeline without around hooks. A promise of the engine's own is reacted to with the
		// language's `then`, as `await` reacts to it; one of a module's class through its own `then`, as
		// `await` calls it. Either way the caller keeps a promise, and the settle reads no `then` of the
		// result's own (#1341) — a promise of any kind is never given the deferred hand-out's view.
		const react = isEnginePromise(result)
			? (onFulfilled, onRejected) => ownDerive(result, onFulfilled, onRejected, pinnedThen)
			: inherits(result, Promise) || util.types.isPromise(result)
				? subclassDerive(result)
				: null;
		if (react !== null) {
			return react(afterReaction, (error) => {
				recordAsTarget(error);
				throw error;
			});
		}
		// The target's result is classified without reading `then` (#1369): a hand-written thenable is
		// deferred to the caller's await, and the view carries the call's reactions — the after hooks —
		// with the observers, firing them once at whoever settles on it. A hook that passes the target
		// through hands that view on; one that returns a thenable of its own keeps the immediate
		// observation the around contract pins (#607), as the chain below observes it.
		if (isThenableShape(result)) {
			const deferred = settlesDuringCall(wrapper)
				? undefined
				: deferThenableHandout(
						result,
						(value) => settleValue(afterReaction(value)),
						(error) => {
							recordAsTarget(error);
							return settleError(error);
						},
						() => {}
					);
			if (deferred !== undefined) {
				deferredHandout = deferred;
				return deferred;
			}
			// A `then` that is a non-writable, non-configurable own property cannot be deferred (a Proxy
			// must answer it with its own value): react to it now. This is the one read of
			// `then` left on this path (#1341), and only for that thenable.
			return hookManager.observeThenable(
				result,
				afterReaction,
				recordAsTarget,
				() => onUnobserved({ type: "function", timestamp: wrapper.____clock.now() }),
				result.then
			);
		}
		const afterResult = hookManager.executeAfterHooks(path, result, coreArgs, api, ctx, errorSink);
		return afterResult.modified ? afterResult.result : result;
	};

	let value;
	try {
		value = hookManager.executeAroundChain(arounds, path, callArgs, api, ctx, { ...options, core, isAsync: false });
	} catch (error) {
		return settleError(error);
	}
	// A hand-written thenable the target returned, handed through the around hooks unchanged, is the
	// deferred hand-out: the caller's await settles it, and the reactions it carries run there. Anything
	// else a hook returned — a promise, or a thenable of its own — is observed when it settles, as the
	// around contract pins (#607).
	if (deferredHandout !== null && Objects.is(value, deferredHandout)) return value;
	// The only thenable an around hook may return on this pipeline is one `next()` returned, passed
	// through or derived from (`next().then(check)`); observe it when it settles.
	if (value && typeof value === "object" && typeof value.then === "function") {
		if (isEnginePromise(value)) return ownDerive(value, settleValue, settleError, pinnedThen);
		return inherits(value, Promise) ? subclassDerive(value)(settleValue, settleError) : settleThenable(value, settleValue, settleError);
	}
	return settleValue(value);
}

/**
 * Whether a node of a run's tree holds a member it was given in the run on its wrapper, over the live value it fronts
 * (a class instance, an emitter): the value is the module's, which the instance's tree fronts too.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @returns {boolean} True when the node's own member answers.
 * @private
 */
function runTreeHolds(wrapper, prop) {
	const held = wrapper.____slothletInternal.runHeldKeys;
	return held !== undefined && SetMethods.has(held, prop);
}

/**
 * Reacting to a promise of a module's own `Promise` subclass (or a Proxy of slothlet's over a promise) through its own
 * `then`, as `await` calls it, as one of slothlet's own reactions: what it hands on counts as handled whenever the
 * call's promise does (#745). The `then` is read once, now.
 * @param {Promise<*>} promise - The promise.
 * @returns {function(Function, Function): *} Registers the two reactions and returns what `then` returns.
 * @private
 */
function subclassDerive(promise) {
	const then = promise.then;
	return (onFulfilled, onRejected) =>
		ownDerive(promise, onFulfilled, onRejected, (source, fulfilled, rejected) => FunctionMethods.call(then, source, fulfilled, rejected));
}

/**
 * What a caller is handed for a promise a call returned while a run is open: a promise of the same value, which is
 * saved for the runs open before the caller has it (see {@link checkpointHandout}), the same one each time for
 * the same promise. A rejection is handed on as it is.
 * @param {object} slothlet - The instance.
 * @param {Promise<*>} promise - The promise.
 * @returns {Promise<*>} The promise the caller is handed.
 * @private
 */
function checkpointSettled(slothlet, promise) {
	if (!runsOpen(domainOf(slothlet)) || RUN_VIEW_ACCESS !== 0) return promise;
	let handed = WeakMapMethods.get(SETTLED_CHECKPOINTS, promise);
	if (handed === undefined) {
		// Slothlet's own reaction: the promise handed out counts as handled whenever the call's does (#745).
		handed = ownDerive(
			promise,
			(value) => {
				checkpointHandout(slothlet, value);
				return value;
			},
			undefined,
			(source, onFulfilled, onRejected) => ownReaction(PrototypeFunctions.Promise.then, source, onFulfilled, onRejected)
		);
		WeakMapMethods.set(SETTLED_CHECKPOINTS, promise, handed);
	}
	return handed;
}

/**
 * Apply a definition to a sealed node's shell target (see the preventExtensions trap), and to the module's
 * array for an array member, so both answer as the array itself would (#603, #609).
 *
 * @description
 * A sealed shell holds each data member as a data property, so the node reports the same attributes a sealed
 * or frozen object of its own would. A writable member's value is not pinned by the proxy invariants, so reads
 * keep going through the node and its permission check; a value defined on it goes through the node's own
 * write. A member made read-only is pinned for every reader: the shell takes the member's value as the node
 * holds it at that moment, and a read the rules deny is refused rather than answered (see
 * {@link gateFixedValue}). A member the module's array holds as an accessor stays an accessor that
 * reads and writes through the node. Each change is applied to the module's array as well when it holds the
 * key, after both accept it, so freezing the node freezes the array's elements as freezing the array would.
 *
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object|Function|Array} target - The sealed shell.
 * @param {string|symbol} prop - Property key.
 * @param {PropertyDescriptor} descriptor - Descriptor to define.
 * @returns {boolean} Whether the definition was applied.
 * @private
 *
 * @example
 * defineOnSealedShell(wrapper, shell, "0", { configurable: false, writable: false }); // what Object.freeze sends
 */
function defineOnSealedShell(wrapper, target, prop, descriptor) {
	const current = Reflect.getOwnPropertyDescriptor(target, prop);
	// A non-extensible node takes no new key, as on the object itself.
	if (!current) return false;
	const impl = wrapper.____slothletInternal.impl;
	// A node fronting a module's own object defines on that object too, as freezing the object would (#757). A node of a
	// run's tree shares the module's values with the instance: it changes itself alone (#1133).
	const holder = Arrays.isArray(impl)
		? arrayKeyHolder(impl, prop)
		: MapMethods.has(FRAMEWORK_WRITES, wrapper) || inRunTree(wrapper)
			? null
			: moduleObjectOf(wrapper, prop);
	const mirrors = holder !== null && hasOwn(holder, prop);
	let attributes = descriptor;
	let mirrored = descriptor;
	if (!("value" in current)) {
		// An accessor that reads through the node: only its attributes change.
		if ("get" in descriptor || "set" in descriptor || "value" in descriptor || "writable" in descriptor) return false;
	} else if (!("get" in descriptor) && !("set" in descriptor)) {
		attributes = { ...descriptor };
		mirrored = { ...descriptor };
		// A member made read-only is pinned as the node holds it now: an earlier write through the node reached the
		// module's value, not the shell's copy. The module's array keeps its own value, not the api node.
		if (current.writable && descriptor.writable === false && !("value" in descriptor)) {
			attributes.value = shellValue(wrapper, prop);
			// A function node's own member holding the module's code is held as a stand-in every holder may be described
			// (see pinnedCodeMember).
			if (functionOf(impl) !== null && !hasOwn(wrapper, prop) && pinsAsCode(attributes.value, wrapper.____slothlet))
				attributes.value = pinnedCodeMember(wrapper, attributes.value);
			if (mirrors) delete mirrored.value;
		}
		// The shell holds a module object's accessor as data (see sealShell): the object's accessor takes only the
		// attributes an accessor has, as freezing the object itself defines it (#757).
		const held = mirrors && !Arrays.isArray(impl) ? Reflect.getOwnPropertyDescriptor(holder, prop) : undefined;
		if (held !== undefined && !("value" in held)) {
			if ("value" in descriptor) return false;
			mirrored = { ...mirrored };
			delete mirrored.value;
			delete mirrored.writable;
		}
	}
	// Both are checked before either changes, so a refusal by one leaves the other as it was.
	if (!canDefine(target, prop, attributes) || (mirrors && !canDefine(holder, prop, mirrored))) return false;
	// A value goes through the node's own write while the member is writable, so the module's value takes it.
	if ("value" in descriptor && current.writable && !Reflect.set(wrapper.____slothletInternal.proxy, prop, descriptor.value)) return false;
	if (mirrors) Reflect.defineProperty(holder, prop, mirrored);
	Reflect.defineProperty(target, prop, attributes);
	return true;
}

/**
 * An impl's own accessor descriptor as the node describes it (#597): each half the node did not adopt is adopted
 * (see {@link adoptAccessor}), so a getter or setter taken from the description and run anywhere runs as the
 * module the node belongs to. A data descriptor is returned as it is.
 * @param {object} wrapper - The node's wrapper.
 * @param {PropertyDescriptor|undefined} descriptor - The impl's descriptor.
 * @returns {PropertyDescriptor|undefined} The descriptor to report.
 * @private
 */
function describeImplMember(wrapper, descriptor) {
	if (!descriptor || (typeof descriptor.get !== "function" && typeof descriptor.set !== "function")) return descriptor;
	const adopted = adoptAccessor(wrapper, descriptor);
	return { __proto__: null, ...descriptor, get: adopted.get, set: adopted.set };
}

/**
 * Write a member of the module's object a node fronts, as the same assignment to the object does (#746). Only the
 * object's own members are touched: a new key becomes an ordinary member of it, and a setter the module has put there
 * since the node was built runs on the object as the module the node belongs to, never as the writer (#597); a
 * checking half one of the node's descriptions handed out decides at its call for whoever runs the write (#1470).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object} object - The module's object (see {@link moduleObjectOf}).
 * @param {PropertyKey} prop - The member's key.
 * @param {*} value - What to write.
 * @returns {boolean} Whether the object took the write.
 * @private
 */
function writeModuleObject(wrapper, object, prop, value) {
	const held = Reflect.getOwnPropertyDescriptor(object, prop);
	if (held === undefined) {
		const added =
			Reflect.isExtensible(object) &&
			Reflect.defineProperty(object, prop, { __proto__: null, value, writable: true, enumerable: true, configurable: true });
		if (added) SetMethods.add(moduleObjectKeys(object), prop);
		return added;
	}
	if ("value" in held) return held.writable === true && Reflect.defineProperty(object, prop, { __proto__: null, value });
	if (typeof held.set !== "function") return false;
	runHeldHalf(wrapper, prop, held.set, object, [value]);
	return true;
}

/**
 * The reader of an access, resolved now, for a read answered once the access has ended (an `await` of a lazy node,
 * answered after the load). Null while permissions or read gating are off.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object|null} access - The access.
 * @returns {{store: object|null|undefined, identity: object|undefined}|null} The reader.
 * @private
 */
function pinReader(wrapper, access, extract = false) {
	const pm = wrapper.____slothlet.handlers?.permissionManager;
	if (!pm || !pm.isEnabled() || !pm.isReadGatingEnabled()) return null;
	// A walk taking a node's data resolves no reader: the view over what it builds decides each reader.
	if (extract) return null;
	const entry = accessEntry(access, wrapper);
	if (entry) return entry;
	const contextManager = wrapper.____slothlet.contextManager;
	const instanceID = wrapper.____slothlet.instanceID;
	return {
		store: contextManager?.tryGetContext?.(instanceID),
		identity: contextManager?.getCallerIdentity?.(instanceID)
	};
}

/**
 * Whether a delete of a member of a node is one made by code, which retires what it takes as `api.remove()` does: not
 * one of the framework's own, a build's or a run tree's.
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} key - The member.
 * @returns {boolean} Whether it is.
 * @private
 */
function deletedByCode(wrapper, key) {
	return (
		typeof key === "string" &&
		!MapMethods.has(FRAMEWORK_WRITES, wrapper) &&
		!(wrapper.____slothlet.____buildDepth > 0) &&
		!inRunTree(wrapper)
	);
}

/**
 * A member as the node holds it now, to tell a change of its value or presence from one of its other attributes: an
 * array node's element or `length` is its array's (see `___runtimeMember` in `unified-wrapper/materialize`), any other
 * member the node's own store holds first, then its value. Undefined when the node holds no member there.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @returns {PropertyDescriptor|undefined} What was read.
 * @private
 */
function heldMemberDescriptor(wrapper, prop) {
	// A member a node of a run's tree removed from the live value it fronts reads as absent on the node (#1136): the
	// value keeps it, which the node answers as without.
	if (runTreeHides(wrapper, prop)) return undefined;
	const impl = wrapper.____slothletInternal.impl;
	if (Arrays.isArray(impl)) {
		const array = isCompositionLayer(impl) ? layerUnderlying(impl) : impl;
		if (prop === "length" || isPosition(prop)) return Reflect.getOwnPropertyDescriptor(array, prop) ?? undefined;
	}
	const descriptor = Reflect.getOwnPropertyDescriptor(wrapper, prop);
	if (descriptor !== undefined) return descriptor;
	const holdsIt =
		impl !== null && (typeof impl === "object" || typeof impl === "function") && !util.types.isProxy(impl) && Objects.hasOwn(impl, prop);
	return holdsIt ? (Reflect.getOwnPropertyDescriptor(impl, prop) ?? undefined) : undefined;
}

/**
 * What a member's stored value stands for, to compare two of them as a read of the member gives them: a child node
 * stands for the value it fronts (see `sameSnapshotMember` in `unified-wrapper/run`), and any other value is itself.
 * @param {*} value - The value as the node holds it.
 * @returns {*} The value, or undefined when the value is no node's to stand for.
 * @private
 */
function heldValueOf(value) {
	const wrapper = resolveWrapper(value);
	if (wrapper === null) return undefined;
	const internal = wrapper.____slothletInternal;
	return internal.impl !== undefined ? internal.impl : internal.sourceValue;
}

/**
 * Whether a member's value and presence are as they were (see {@link heldMemberDescriptor}): a closing (`freeze`,
 * `seal`, `preventExtensions`) and any other definition or assignment that leaves them as they were change no member,
 * so a reload does not keep it; a different value, an added member, a deletion and a changed accessor do (#1132).
 * @param {PropertyDescriptor|undefined} before - The member as the node held it before the trap ran.
 * @param {PropertyDescriptor|undefined} after - The member as the node holds it after the trap ran.
 * @param {boolean} [written=false] - Whether `after` is what an assignment hands in. Only a primitive equal to the one the
 *   member holds, or the member's own node, leaves it unchanged then: whether an object or a function was changed in place
 *   can't be seen. Otherwise two states a node held are compared by what they hold.
 * @returns {boolean} True when neither changed.
 * @private
 */
function memberUnchanged(before, after, written = false) {
	if (before === undefined || after === undefined) return before === after;
	if ("value" in before !== "value" in after) return false;
	if ("value" in before) {
		const node = resolveWrapper(before.value);
		const other = resolveWrapper(after.value);
		// A node holding a primitive or a file's `null` or `undefined` is that value.
		const value = other?.___holdsValue() ? other.___heldValue() : after.value;
		if (written) {
			if (value !== null && (typeof value === "object" || typeof value === "function")) return node !== null && node === other;
			// A node that has loaded nothing holds no value yet, `null` included.
			if (node !== null && !node.___holdsValue()) return false;
			return Objects.is(node === null ? before.value : node.___heldValue(), value);
		}
		if (Objects.is(before.value, after.value)) return true;
		if (node === null) return false;
		if (node === other) return true;
		if (node.___holdsValue()) return Objects.is(node.___heldValue(), value);
		// Any other node is what it has loaded. One that has loaded nothing holds no value yet: it is only itself.
		const held = heldValueOf(before.value);
		if (held === undefined || held === null) return false;
		return Objects.is(held, after.value) || Objects.is(held, heldValueOf(after.value));
	}
	const was = originalAccessor(before);
	const is = originalAccessor(after);
	return was.get === is.get && was.set === is.set;
}

/**
 * Note that a member is a change code made at runtime, with the state the node held it in when the change began, so a
 * reload keeps the member as the node holds it then and can tell a later write that put it back (see
 * {@link noteMemberChange}). `built` is the member's descriptor, or undefined when the node held no member there — the
 * state the node was built with is absence as much as a value.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @param {PropertyDescriptor|undefined} built - The member as the node was built with.
 * @returns {void}
 * @private
 */
function noteRuntimeChange(wrapper, prop, built) {
	const internal = wrapper.____slothletInternal;
	SetMethods.add((internal.runtimeKeys ??= new Set()), prop);
	MapMethods.set((internal.runtimeBuilt ??= new Map()), prop, built);
}

/**
 * Take a member's note off: the node holds it again as it was built with, so the file's new value wins at the next
 * reload, and no note is kept for a member whose churn is over (#1132).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @returns {void}
 * @private
 */
function unnoteRuntimeChange(wrapper, prop) {
	const internal = wrapper.____slothletInternal;
	const built = internal.runtimeBuilt;
	if (built != null && MapMethods.delete(built, prop) && built.size === 0) internal.runtimeBuilt = null;
	const noted = internal.runtimeKeys;
	if (noted != null) {
		SetMethods.delete(noted, prop);
		if (noted.size === 0) internal.runtimeKeys = null;
	}
}

/**
 * Settle a member's note after a write (see {@link notingTrap}): a member noted stays a change — the capture drops it
 * when it reads it back at the state the node was built with — and a member not yet noted is noted with the state it
 * was built with, which is what the node held before the write, whether the write changed it or not, since the
 * capture can tell a write that changed nothing from one that did. A deletion of a member that was absent at build
 * takes the note off at once, so a key set and deleted keeps none of them (#1132). `before` is read only for a member
 * not noted, so a write on a noted member reads nothing.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member.
 * @param {PropertyDescriptor|undefined} before - The member as the node held it before the write, when it was not
 *   noted, else undefined.
 * @param {boolean} wasNoted - Whether the member was noted before the write.
 * @param {boolean} deleted - Whether the write is a deletion.
 * @returns {void}
 * @private
 */
function noteMemberChange(wrapper, prop, before, wasNoted, deleted) {
	if (wasNoted) {
		if (deleted) {
			const built = wrapper.____slothletInternal.runtimeBuilt;
			if (built != null && MapMethods.get(built, prop) === undefined) unnoteRuntimeChange(wrapper, prop);
		}
		return;
	}
	noteRuntimeChange(wrapper, prop, before);
}

/**
 * Whether a write's receiver is one the language handed the write that is not the node itself: an object that
 * inherits from the node writing a member, or `Reflect.set` given a receiver (#1278). Such a write lands on the
 * receiver, never on the node, so the node's own accounting — its notes, its ownership, its run mirrors — sees
 * none of it. (The same predicate serves the restart-forwarding and placing traps in
 * `lib/handlers/unified-wrapper/rules`.)
 * @param {object} wrapper - The node's wrapper.
 * @param {object|function} receiver - The receiver the write was made on.
 * @returns {boolean} True when the receiver is not the node's own.
 * @private
 */
function receiverIsForeign(wrapper, receiver) {
	return (
		receiver !== undefined &&
		receiver !== null &&
		receiver !== wrapper &&
		receiver !== wrapper.____slothletInternal.proxy &&
		(typeof receiver === "object" || typeof receiver === "function")
	);
}

/**
 * The holder {@link writeOnReceiver} hands the language's own assignment: it holds no member and inherits none, so the
 * assignment is the one a writable data member makes on a receiver, and the holder itself is never written.
 * @type {object}
 * @private
 */
const NO_MEMBER_HOLDER = Objects.freeze(Objects.create(null));

/**
 * A write the language hands a receiver that is not the node itself (#1278): an object that inherits from the node
 * writing a member, or `Reflect.set` given a receiver. It lands on the receiver as the same write on a plain object
 * does: a setter the node holds runs with the receiver as `this` (one the module's object holds runs as that module,
 * as its reads do), a member the node holds fixed or read-only takes no write, and any other member is written on the
 * receiver as a writable data member's assignment writes it, the receiver's own member of that name deciding. The node
 * is not written: its notes, its ownership rules, its queued changes and what it marks as handed to it see none of it,
 * and the value is stored as it was written. The module's own Proxy among the holders is not written through: its
 * traps are the module's code, and running them with a stranger's receiver is not the write the read of the member is.
 * @param {object} wrapper - The node's wrapper.
 * @param {object} target - The proxy's target.
 * @param {PropertyKey} prop - The member written.
 * @param {*} value - The value written.
 * @param {object|function} receiver - The receiver the write was made on.
 * @returns {boolean} Whether the write was made.
 * @private
 */
function writeOnReceiver(wrapper, target, prop, value, receiver) {
	const internal = wrapper.____slothletInternal;
	// The members the write meets are the loaded node's, as a read through the receiver meets them.
	if (internal.mode === "lazy" && !internal.state.materialized && !internal.state.inFlight) wrapper.___materialize();
	if (!Arrays.isArray(target) && isFixedReadOnly(target, prop)) return false;
	const own = Objects.getOwnPropertyDescriptor(wrapper, prop);
	if (own !== undefined && !("value" in own)) {
		if (typeof own.set !== "function") return false;
		assertOwnedWrite(wrapper, prop);
		FunctionMethods.call(own.set, receiver, value);
		return true;
	}
	// The node's own store is no measure of a data member it holds: what the node reports decides whether it takes a write.
	if (own !== undefined && !reportsWritable(wrapper, prop)) return false;
	const impl = internal.impl;
	// A run's view of the object the node holds (a node of a run's own tree) is the framework's: the write goes through
	// it to the object it reads, which lands it on the receiver.
	if (own === undefined && isRawRunView(impl)) return Reflect.set(impl, prop, value, receiver);
	const accessor = own === undefined ? wrapper.___implAccessor(prop) : null;
	if (accessor && accessor.proxy !== true) {
		if (typeof accessor.descriptor.set !== "function") return false;
		assertOwnedWrite(wrapper, prop);
		runHeldHalf(wrapper, prop, accessor.descriptor.set, receiver, [value], false);
		return true;
	}
	const held =
		own === undefined && impl !== null && (typeof impl === "object" || typeof impl === "function") && !util.types.isProxy(impl)
			? Objects.getOwnPropertyDescriptor(impl, prop)
			: undefined;
	if (held !== undefined && "value" in held && held.writable === false) return false;
	// A member neither the node nor its object holds is the one the node inherits: the prototype it reports decides,
	// as the language's own write decides it (`Object.prototype`'s `__proto__` setter sets the receiver's prototype).
	if (own === undefined && held === undefined && accessor === null) {
		const prototype = Reflect.getPrototypeOf(internal.proxy ?? wrapper);
		if (prototype !== null) return Reflect.set(prototype, prop, value, receiver);
	}
	return Reflect.set(NO_MEMBER_HOLDER, prop, value, receiver);
}

/**
 * A node's `set`, `defineProperty` or `deleteProperty` trap that notes the member it changed, when code changed it at
 * runtime, so a reload keeps the change (#1132): an assignment, a definition and a deletion alike, on any node, an
 * array's elements and `length` included. A trap that leaves the member's value and presence as they were (a closing,
 * a same-value one) changes no member and is not noted, and neither is a write the framework makes (a build, a mount,
 * a sibling file merged on — every one of them held by `frameworkWrite`) or one a full-isolation run keeps in its own
 * record instead of on the node. A write another maker makes while a build is under way is noted as the tree's own
 * change, as a change queued through a stand-in is (see `makeStandInChange` in `unified-wrapper/waiting`). A member
 * deleted that was absent at build loses its note at once, and one written back at its built state loses it at the
 * reload's capture, so the file's new value wins and no note outlives the churn that made it (see
 * {@link noteMemberChange}). What the reload keeps is the member as the node holds it then (see `___runtimeWrites` in
 * `unified-wrapper/materialize`).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {Function} trap - The trap.
 * @returns {Function} The trap, noting what it changed.
 * @private
 */
function notingTrap(wrapper, trap) {
	// The receiver a write was made on rides along (#1278): an object that inherits from the node writing a member
	// hands the trap its own receiver, and the trap underneath decides where the write lands. A write that lands on
	// its own receiver changes nothing of the node's, so nothing is noted for it.
	return function (target, prop, value, receiver) {
		const deleted = arguments.length === 2;
		if (!deleted && receiverIsForeign(wrapper, receiver)) return trap(target, prop, value, receiver);
		// A member noted needs no gate and reads nothing: it stays a change, and the capture drops it when it is back at
		// its built state, so a write on a noted member checks one map and nothing more. One not noted passes the gate —
		// a write the framework makes (a build, a mount, a sibling file merged on) and one a full-isolation run keeps in
		// its own record take no note — and reads the state it was built with before the trap runs, to note the change
		// with it. Read off the descriptors, not through the members, so no accessor of the module's runs. A deletion is
		// the one write whose note is settled here: a member absent at build is back at its built state once deleted, and
		// nothing else would take the note off before the capture.
		const internal = wrapper.____slothletInternal;
		const built = internal.runtimeBuilt;
		const wasNoted = built != null && MapMethods.has(built, prop);
		const pending = wasNoted ? null : runShared.RUN_WRITE;
		const noted =
			wasNoted ||
			(!isFrameworkReservedKey(prop) &&
				!(pending !== null && pending.node === wrapper && pending.prop === prop) &&
				!MapMethods.has(FRAMEWORK_WRITES, wrapper));
		const before = noted && !wasNoted ? heldMemberDescriptor(wrapper, prop) : undefined;
		const changed = deleted ? trap(target, prop) : trap(target, prop, value, receiver);
		if (!wasNoted && (!changed || !noted)) return changed;
		noteMemberChange(wrapper, prop, before, wasNoted, deleted);
		return changed;
	};
}

/**
 * Check a member read through a node that holds built-in data or an error (a file's default export that is a `Map`, a
 * `Date`, an error, …) as a read of that value at the node's path: the node is the value there, as the same value
 * exported by name is, so a read rule naming the path refuses every member read through it, a getter of the engine's
 * and a method alike. The framework's own keys, and `then` (which `await` asks for), are no member reads.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {PropertyKey} prop - The member read.
 * @param {{wrapper: object, reader: object}|null} kept - The access a node a module kept is making.
 * @param {object|null} access - The read of `self` this is part of, when it was resolved already.
 * @returns {void}
 * @throws {SlothletError} `PERMISSION_DENIED` when the reader may not read the value.
 * @private
 *
 * @example
 * // single/derror.mjs: export default new RangeError("bad"); rule: deny reader.** → single.derror
 * self.single.derror.message; // PERMISSION_DENIED, as self.owner.failure.message is under a rule on owner.failure
 */
function gateDataNodeMember(wrapper, prop, kept, access, extract = false) {
	if (prop === "then" || isFrameworkReservedKey(prop)) return;
	const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
	if (!permissionManager || !permissionManager.isEnabled() || !permissionManager.isReadGatingEnabled()) return;
	// A walk taking a node's data reads no member through the gate: the view over what it builds decides each reader.
	if (extract) return;
	const impl = wrapper.____slothletInternal.impl;
	// A primitive a loaded node holds (a lazy folder kept before it loaded as one) is data like a built-in (#797).
	if (nodePrimitive(wrapper) !== NO_NODE_PRIMITIVE) {
		wrapper.___gateNodeValue(kept, access);
		return;
	}
	if (impl === null || typeof impl !== "object") return;
	let isData = WeakMapMethods.get(DATA_NODE_IMPLS, impl);
	if (isData === undefined) {
		isData = !util.types.isProxy(impl) && isTerminalData(impl);
		WeakMapMethods.set(DATA_NODE_IMPLS, impl, isData);
	}
	if (!isData) return;
	wrapper.___gateNodeValue(kept, access);
}

/**
 * The prototype a node fronting an instance of a class of the module's reports, by `Object.getPrototypeOf` and through
 * `__proto__` (#667): the instance's own, its class's `prototype`. It holds the class's methods and `constructor`, so
 * reaching it is checked as a call of the class's node (see instanceClassFront), whoever holds the instance's
 * node — read through `self` or handed to the module as an argument — exactly as reading the class's `prototype` is. A
 * reader the class is closed to is refused it: the prototype is never stood in for by another, so no write meant for
 * the class lands on a prototype every value shares.
 * @param {UnifiedWrapper} wrapper - The instance's node's wrapper.
 * @param {{wrapper: object, reader: object}|null} [kept] - The access a node a module kept is making into the instance.
 * @returns {object|undefined} The prototype, or `undefined` for a node fronting no such instance.
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not call the class's node.
 * @private
 */
function instanceClassPrototype(wrapper, kept = null) {
	const classNode = wrapper.___instanceClassFront();
	if (!classNode) return undefined;
	const classWrapper = resolveWrapper(classNode);
	const prototype = Reflect.getPrototypeOf(wrapper.____slothletInternal.impl);
	enforceCodeMember(classWrapper, prototype, kept);
	return atClassSite(wrapper.____slothlet, prototypeForReader(classWrapper, classWrapper.___exposePrototype(prototype), "prototype"));
}

/**
 * What a node whose own prototype holds the module's code (an emitter of a class of the module's) reports to a reader
 * that may not call it (#632, #667): an object inheriting from the nearest prototype above it holding none of the
 * module's code, so `instanceof` against the language's or Node's own classes still holds, by `Object.getPrototypeOf`
 * and through `__proto__` alike. It holds nothing of its own and takes no change: a write meant for the module's class
 * is refused, never landing on a prototype other values share. The same object each time, for the same node and
 * nearest prototype.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object|null} nearest - The nearest prototype holding none of the module's code.
 * @returns {object|null} The stand-in, or `null` when there is no such prototype.
 * @private
 */
function withheldPrototype(wrapper, nearest) {
	if (nearest === null) return null;
	const held = WeakMapMethods.get(WITHHELD_PROTOTYPES, wrapper);
	if (held?.nearest === nearest) return held.standIn;
	// A change through it is checked as a call of the node, so a reader it was withheld from is refused as reading the
	// prototype itself would refuse it; any other reader finds it closed, as a frozen object is.
	const refuse = () => {
		enforcePermission(wrapper, [], false);
		return false;
	};
	const standIn = new NativeProxy(Objects.freeze(Objects.create(nearest)), {
		set: (target, prop, value, receiver) => (receiver === standIn ? refuse() : Reflect.set(target, prop, value, receiver)),
		defineProperty: refuse,
		deleteProperty: refuse,
		setPrototypeOf: refuse,
		preventExtensions: (target) => {
			refuse();
			return Reflect.preventExtensions(target);
		}
	});
	markFrameworkInternal(standIn);
	WeakMapMethods.set(WITHHELD_PROTOTYPES, wrapper, { nearest, standIn });
	return standIn;
}

/**
 * The prototype a closed node holding a class instance keeps on its shell (#725). A closed node reports its shell's
 * prototype to every holder, so the shell holds the instance's prototype as a view standing as the node does, at the
 * path reading it is checked at: a write through it is decided when it is made, so turning the permission system on
 * later still holds a module not allowed the write to it. A prototype made by no module is held as it is.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {object|null|undefined} What the shell holds, or `undefined` for a node holding no such instance.
 * @private
 */
function instanceShellPrototype(wrapper) {
	const site = wrapper.___instancePrototypeSite();
	if (site === undefined) return undefined;
	const { prototype, checked } = site;
	if (prototype === null || WeakSetMethods.has(INTRINSICS, engineOf(prototype)) || isSharedValue(prototype) || !wrapper.____slothlet)
		return prototype;
	recordPrototypePath(wrapper.____slothlet, checked.___exposePrototype(prototype), site.site);
	return prototypeHandleOf(wrapper.____slothlet, prototype);
}

/**
 * The prototype a closed emitter's shell holds (#667). A closed node reports its shell's prototype to every holder of
 * the node, for as long as the node lives: the host, and each module the host or another module hands the node to. The
 * shell therefore holds a view standing as the node does whenever the prototype is the module's code, whether the
 * permission system is on now or not: a write through it is decided when it is made, so turning the system on later
 * still holds a module not owning the emitter to it. A prototype made by no module is held as it is.
 * @param {UnifiedWrapper} wrapper - The emitter's node's wrapper.
 * @param {object} prototype - The emitter's own prototype.
 * @returns {object} What the shell holds.
 * @private
 */
function sealedShellPrototype(wrapper, prototype) {
	if (!wrapper.____slothlet || WeakSetMethods.has(INTRINSICS, engineOf(prototype)) || isSharedValue(prototype)) return prototype;
	recordPrototypePath(wrapper.____slothlet, prototype, prototypeSiteOf(wrapper, null));
	return prototypeHandleOf(wrapper.____slothlet, prototype);
}

/**
 * Record `node` as the one fronting `fn` behind its layer, unless another live node of the instance already does.
 * @param {object} slothlet - The instance.
 * @param {*} fn - The function behind the layer.
 * @param {Function} node - The node.
 * @returns {void}
 * @private
 */
function recordLayerFront(slothlet, fn, node) {
	if (typeof fn !== "function") return;
	let byFunction = WeakMapMethods.get(LAYER_FRONTS, slothlet);
	if (!byFunction) WeakMapMethods.set(LAYER_FRONTS, slothlet, (byFunction = new Map()));
	if ((MapMethods.get(byFunction, fn) == null ? undefined : WeakRefMethods.deref(MapMethods.get(byFunction, fn))) === undefined)
		MapMethods.set(byFunction, fn, new WeakRef(node));
}

/**
 * Record `wrapper`'s node as the one fronting its function, when its file exports that function, unless another node of
 * the instance already does.
 * @param {UnifiedWrapper} wrapper - The node's wrapper, whose proxy exists.
 * @returns {void}
 * @private
 */
function recordFunctionNode(wrapper) {
	const { impl, proxy, filePath } = wrapper.____slothletInternal;
	if (typeof impl !== "function" || !wrapper.____slothlet) return;
	// A function node built over a folder's or a mount's default function holds slothlet's layer over it: the function
	// behind the layer is the one its `prototype.constructor` names, so it is fronted by this node too.
	if (isCompositionLayer(impl)) recordLayerFront(wrapper.____slothlet, layerUnderlying(impl), proxy);
	// Only a function its file exports stands for it: a node built for one the module did not export (a class reached
	// through an instance's members) is a member of that instance, not the class's own node.
	if (!filePath || !wrapper.____slothlet.handlers?.ownership?.resolveExportPath?.(filePath, impl)) return;
	let byFunction = WeakMapMethods.get(FUNCTION_NODES, wrapper.____slothlet);
	if (!byFunction) WeakMapMethods.set(FUNCTION_NODES, wrapper.____slothlet, (byFunction = new Map()));
	if ((MapMethods.get(byFunction, impl) == null ? undefined : WeakRefMethods.deref(MapMethods.get(byFunction, impl))) === undefined)
		MapMethods.set(byFunction, impl, new WeakRef(proxy));
	WeakMapMethods.set(CLASS_INSTANCES, impl, new WeakRef(wrapper.____slothlet));
	(globalThis.__s1041ci ??= { writes: 0, deletes: 0 }).writes++;
	// Every node fronting it, for a class exported under more than one name (#667).
	let everyFunction = WeakMapMethods.get(FUNCTION_NODE_SETS, wrapper.____slothlet);
	if (!everyFunction) WeakMapMethods.set(FUNCTION_NODE_SETS, wrapper.____slothlet, (everyFunction = new Map()));
	const live = filterList(MapMethods.get(everyFunction, impl) ?? [], (ref) => WeakRefMethods.deref(ref) !== undefined);
	if (!ArrayMethods.some(live, (ref) => WeakRefMethods.deref(ref) === proxy)) listPush(live, new WeakRef(proxy));
	MapMethods.set(everyFunction, impl, live);
}

/**
 * Record a value written onto a module's node as handed to that module (#597), unless the module itself writes it:
 * handed back out, it is the writer's value as it was, never the module's code.
 * @param {object} wrapper - The node's wrapper.
 * @param {*} value - The value written.
 * @returns {void}
 * @private
 */
function markWritten(wrapper, value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return;
	if (!wrapper?.____slothlet?.instanceID || !wrapper.____slothlet.contextManager?.runInContext || !handsOutAsModule(wrapper)) return;
	if (isSlothletValue(value) || WeakSetMethods.has(INTRINSICS, engineOf(value))) return;
	const maker = makerOf(wrapper);
	if (WeakMapMethods.has(maker.made, value)) return;
	const writer = wrapper.____slothlet.contextManager.tryGetContext?.(wrapper.____slothlet.instanceID)?.currentWrapper ?? null;
	if (writer && WeakSetMethods.has(trustedRootOwn.genuineWrappers, writer) && makerOf(writer) === maker) return;
	WeakSetMethods.add(maker.handedIn, value);
}

/**
 * Whether a prototype set on a node would be set on a value the module holds (its own object, its array, a class
 * instance or emitter it exports) rather than on the node's own record (see the node's setPrototypeOf trap).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {boolean} True when the module's value takes it.
 * @private
 */
function prototypeOnSharedValue(wrapper) {
	if (MapMethods.has(FRAMEWORK_WRITES, wrapper)) return false;
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (moduleObjectOf(wrapper) !== null || Arrays.isArray(impl)) return true;
	return (
		impl !== null &&
		typeof impl === "object" &&
		!util.types.isProxy(impl) &&
		hasOwn(internal, "sourceValue") &&
		internal.sourceValue === impl
	);
}

/**
 * The arguments a call from one module into another is handed while the permission system is on (the class prototype
 * guard, see {@link crossTo}): each object of the caller's reaches the callee as a crossing view, so what the
 * callee stores into it (one of its class's instances, say) reaches the caller as values the callee hands on do. A call
 * from the host, or from a module into itself, is handed its arguments as they are.
 * @param {object} wrapper - The wrapper being called.
 * @param {ArrayLike<*>} args - The call's arguments.
 * @returns {ArrayLike<*>} The arguments, the same list when nothing changed.
 * @private
 */
function crossArguments(wrapper, args) {
	const slothlet = wrapper?.____slothlet;
	if (!args?.length || !slothlet?.handlers?.permissionManager?.isEnabled?.()) return args;
	return wrapper.___crossArgumentsFrom(args, callingModule(slothlet));
}

/**
 * The prototype a closed node's shell holds when the node was given one: a view standing for every holder of the node
 * (the host too), since a closed node reports its shell's prototype to all of them, whether the permission system is on
 * now or not; each read through it is decided for whoever makes it. The language's own prototypes are held as they are.
 * @param {object} wrapper - The node's wrapper.
 * @param {object|Function|null} prototype - The prototype the node was given.
 * @returns {object|Function|null} What the shell holds.
 * @private
 */
function givenShellPrototype(wrapper, prototype) {
	if (givenAsIs(prototype)) return prototype;
	return givenViewOn(wrapper.____slothletInternal, wrapper, wrapper, prototype, SEALED_SHELL_READER, () => assertOwnedWrite(wrapper, null));
}

/**
 * The node a data definition on a node holds in place of the object or function it defines, as a value assigned to
 * the node is held (wrap-on-set): `null` for a value held as it is (a primitive, a built-in data object, a proxy, a
 * node), for any definition during a build, and for a member the definition leaves fixed (read-only and
 * non-configurable), which JavaScript requires the node to report and hand out as the value defined. A definition of
 * a member with the value it holds already keeps that member's node.
 * @param {object} wrapper - The node's wrapper.
 * @param {object} target - The node's proxy target.
 * @param {string|symbol} prop - The member.
 * @param {PropertyDescriptor} descriptor - The definition.
 * @returns {object|null} The node to hold, or `null`.
 * @private
 *
 * @example
 * Object.defineProperty(self.secret.holder, "late", { value: { hidden: "H" }, writable: true });
 * self.secret.holder.late.hidden; // read through the node at secret.holder.late.hidden, gated as any member
 */
function definedValueNode(wrapper, target, prop, descriptor) {
	if (!("value" in descriptor) || wrapper.____slothlet.____buildDepth > 0) return null;
	const value = descriptor.value;
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return null;
	if (util.types.isProxy(value) || resolveWrapper(value) !== null) return null;
	if (wrapper.___definitionFixes(target, prop, descriptor)) return null;
	const current = Reflect.getOwnPropertyDescriptor(wrapper, prop);
	const currentNode = current && "value" in current ? resolveWrapper(current.value) : null;
	if (currentNode && hasOwn(currentNode.____slothletInternal, "sourceValue") && currentNode.____slothletInternal.sourceValue === value)
		return current.value;
	const wrapped = wrapper.___createChildWrapper(prop, value, null, true, handedNow(wrapper.____slothlet));
	const wrappedInternal = wrapped === null || wrapped === undefined ? null : resolveWrapper(wrapped);
	if (!wrappedInternal) return null;
	wrappedInternal.____slothletInternal.userAssigned = true;
	return wrapped;
}

/**
 * Give an object, function or class node the integrity of the value it was built from (#667): a node of a value its module froze,
 * sealed or closed to new members when it loaded is frozen, sealed or closed the same way, as the framework's write, so
 * `Object.isFrozen` answers as on the object and a write the object refuses is refused through the node. The node is
 * built from a copy of the object (see copyForComposition), which is open, so the integrity is read off the object
 * itself. Only a node built from a value it was handed (an export, a member of one): an unloaded lazy node has no value
 * yet, and is closed once it loads.
 * @param {UnifiedWrapper} wrapper - The node's wrapper, whose proxy exists.
 * @returns {void}
 * @private
 *
 * @example
 * adoptObjectIntegrity(wrapper); // wrapper built from Object.freeze({ a: 1 }): Object.isFrozen(proxy) is now true
 */
function adoptObjectIntegrity(wrapper) {
	const internal = wrapper.____slothletInternal;
	if (!hasOwn(internal, "sourceValue")) return;
	const source = internal.sourceValue;
	if (
		source === null ||
		(typeof source !== "object" && typeof source !== "function") ||
		Arrays.isArray(source) ||
		util.types.isProxy(source)
	)
		return;
	if (Reflect.isExtensible(source)) return;
	if (internal.mode === "lazy" && !internal.state.materialized) return;
	const { proxy } = internal;
	const syncing = internal.integritySyncing;
	internal.integritySyncing = true;
	try {
		frameworkWrite(wrapper, () => {
			if (Objects.isFrozen(source)) Objects.freeze(proxy);
			else if (Objects.isSealed(source)) Objects.seal(proxy);
			else Objects.preventExtensions(proxy);
		});
	} finally {
		internal.integritySyncing = syncing;
	}
}

/**
 * The halves of an accessor descriptor defined on an api node at runtime, taken back to the halves the node holds
 * before any route hands the definition on (#1470): a half the definition names that is a checking half this node's
 * descriptions handed out for the same member goes back to the half it stands for (see {@link nodeOriginalHalf}), so
 * a description given back defines the accessor it was handed out for, as at the root. A checking half of another
 * node or member stays itself: never unwrapped, never adopted again. A half in its `self` view is taken out of the
 * view first — a module's half is handed out as a member view, and the view comes off only in the trap. Everything
 * else stays exactly the function that was written. The module's own object, a plain assigned object, the module's
 * Proxy, a fronted node and a run's record all take the definition as turned back; the node's own store takes it
 * adopted (see {@link adoptDefinedAccessor}), after the routes.
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member's key.
 * @param {PropertyDescriptor} descriptor - The descriptor being defined.
 * @returns {PropertyDescriptor} The descriptor with its halves turned back.
 * @private
 *
 * @example
 * descriptor = restoreNodeHalf(wrapper, prop, descriptor);
 */
function restoreNodeHalf(wrapper, prop, descriptor) {
	if (typeof descriptor?.get !== "function" && typeof descriptor?.set !== "function") return descriptor;
	const named = { ...descriptor };
	if (typeof named.get === "function") named.get = unviewedHalf(wrapper, prop, named.get);
	if (typeof named.set === "function") named.set = unviewedHalf(wrapper, prop, named.set);
	return named;
}

/**
 * An accessor descriptor defined on an api node at runtime, with its getter and setter adopted as the node's (#597):
 * defined by `Object.defineProperty` after the module loaded, it runs as an exported one does, never as whoever
 * reads it. A data descriptor, or a partial one changing only attributes, is returned as it is.
 * @param {object} wrapper - The node's wrapper.
 * @param {PropertyDescriptor} descriptor - The descriptor being defined, with its halves turned back (see
 *   {@link restoreNodeHalf}).
 * @returns {PropertyDescriptor} The descriptor to define.
 * @private
 */
function adoptDefinedAccessor(wrapper, descriptor) {
	if (typeof descriptor?.get !== "function" && typeof descriptor?.set !== "function") return descriptor;
	const adopted = adoptAccessor(wrapper, descriptor);
	const result = { ...descriptor };
	if ("get" in descriptor) result.get = adopted.get ?? descriptor.get;
	if ("set" in descriptor) result.set = adopted.set ?? descriptor.set;
	return result;
}

// The function each closed callable shell last took its `length` and `name` from, so a reload that swaps it is noticed (#1634).
const CLOSED_SHELL_IMPL = new WeakMap();

/**
 * The getters a node holding a class instance keeps for a member written through it, which only read the member off the
 * instance (see the set trap): the member is the instance's, and is described as the instance holds it (#971).
 * @type {WeakSet<Function>}
 * @private
 */
const INSTANCE_FORWARDERS = new WeakSet();
/** The forwarding accessors a plain-object live view's primitive writes left at their keys, whose
 * description the impl's member answers (a data member, not the accessor).
 * @type {WeakSet<Function>}
 * @private
 */
const LIVE_FORWARDERS = new WeakSet();

/**
 * Hand a set a full-isolation run keeps to the run's record. A member the node itself doesn't hold is the run's alone,
 * created by this set or by an earlier one of the run: the wrap is told so, and its construction event records nothing
 * on the instance (#1736). Cleared with the wrap, as `placeAs` clears its own.
 * @param {object} wrapper - The node written.
 * @param {string|symbol} prop - The member.
 * @param {*} value - The value written.
 * @param {Function} runSink - Takes the change for the run (see `takeRunWrite`).
 * @returns {boolean} Whether the run kept the write.
 * @private
 */
function keepRunSet(wrapper, prop, value, runSink) {
	const internal = wrapper.____slothletInternal;
	const prior = internal.createsMember === true;
	if (Objects.getOwnPropertyDescriptor(wrapper, prop) === undefined) internal.createsMember = true;
	try {
		return runSink({ op: "set", value: wrapper.___wrapOnSet(prop, value) });
	} finally {
		internal.createsMember = prior || undefined;
	}
}

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function TrapsLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/traps", import.meta.url);
	built = true;
	return Base.layer(
		class Traps extends Base {
			static {
				Base.define("hooks", { reader: inspectHookReader, answer: takenAnswer });
				Base.define("traps", {
					liveReceiver,
					deletedByCode,
					heldMemberDescriptor,
					memberUnchanged,
					noteRuntimeChange,
					unnoteRuntimeChange,
					noteMemberChange
				});
				Base.linkLayer(this, (methods, registered) => {
					isModuleProxy = methods.is.moduleProxy;
					moduleProxyMember = methods.membrane.isModuleProxyMember;
					runMirrored = methods.membrane.runMirrored;
					readGatingOn = methods.membrane.readGatingOn;
					ordinaryKeyOrder = methods.ordinary.keyOrder;
					definesOnInstance = methods.rules.definesOnInstance;
					frontsLiveValue = methods.rules.frontsLiveValue;
					isModuleStandIn = methods.is.moduleStandIn;
					moduleProxyRoute = methods.is.moduleProxyRoute;
					moduleProxyShapeEntry = methods.is.moduleProxyShapeEntry;
					isModuleAdoptedAccessor = methods.nodes.isModuleAdoptedAccessor;
					moduleWriteDecision = methods.nodes.moduleWriteDecision;
					dropAdoptedRecord = methods.nodes.dropAdoptedRecord;
					replacedAccessor = methods.nodes.replacedAccessor;

					realClass = registered;
					UnifiedWrapper = registered;
					INSPECT_HOOKS = methods.values.INSPECT_HOOKS;
					definitionBindsTarget = methods.values.definitionBindsTarget;
					dataKind = methods.values.dataKind;
					defineProxyInspect = methods.values.defineProxyInspect;
					dataHandout = methods.views.dataHandout;
					dataNodeHandout = methods.views.dataNodeHandout;
					frontedDataMember = methods.values.frontedDataMember;
					holdsDataKind = methods.holds.dataKind;
					inheritedEngineMember = methods.inherited.engineMember;
					inherits = methods.values.inherits;
					noteAnswerNode = methods.values.noteAnswerNode;
					forgetAnswerNode = methods.values.forgetAnswerNode;
					answerNode = methods.values.answerNode;
					inspectShown = methods.inspect.shown;
					asText = methods.inspect.asText;
					inspectReceiver = methods.inspect.receiver;
					ownHookShown = methods.inspect.ownHook;
					isArrayIndex = methods.is.arrayIndex;
					isArrayMember = methods.is.arrayMember;
					isBuiltinFunctionMember = methods.is.builtinFunctionMember;
					isCodeMemberWithheld = methods.is.codeMemberWithheld;
					isEnginePromise = methods.is.enginePromise;
					isErrorValue = methods.is.errorValue;
					isFixedOnTarget = methods.is.fixedOnTarget;
					isFixedReadOnly = methods.is.fixedReadOnly;
					isPastFixedLength = methods.is.pastFixedLength;
					isPosition = methods.is.position;
					isReadRedacted = methods.is.readRedacted;
					redactionWalkBegin = methods.is.readRedactedWalkBegin;
					redactionWalkEnd = methods.is.readRedactedWalkEnd;
					isUnchangingDefinition = methods.is.unchangingDefinition;
					ownsPrototype = methods.values.ownsPrototype;
					valueHoldsName = methods.values.valueHoldsName;
					FUNCTION_NODES = methods.nodes.FUNCTION_NODES;
					NO_NODE_PRIMITIVE = methods.nodes.NO_NODE_PRIMITIVE;
					NODE_TARGETS = methods.nodes.NODE_TARGETS;
					nodeRefOf = methods.node.refOf;
					reportWalkActive = methods.node.reportWalkActive;
					nodesShared = methods.nodes.nodesShared;
					nodeInCycle = methods.node.inCycle;
					followModuleObject = methods.nodes.followModuleObject;
					instanceClassNode = methods.instance.classNode;
					moduleObjectKeys = methods.module.objectKeys;
					moduleObjectOf = methods.module.objectOf;
					nodePrimitive = methods.node.primitive;
					originalAccessor = methods.nodes.originalAccessor;
					prototypeForHolder = methods.prototype.forHolder;
					prototypeForReader = methods.prototype.forReader;
					prototypeGiven = methods.prototype.given;
					reportsWritable = methods.nodes.reportsWritable;
					valueOfFor = methods.nodes.valueOfFor;
					enforcePermission = methods.rules.enforcePermission;
					refuseNodeStructureClose = methods.rules.refuseNodeStructureClose;
					FRAMEWORK_WRITES = methods.rules.FRAMEWORK_WRITES;
					NO_STORED_VALUE = methods.rules.NO_STORED_VALUE;
					rulesShared = methods.rules.rulesShared;
					arrayKeyHolder = methods.rules.arrayKeyHolder;
					assertOwnedWrite = methods.rules.assertOwnedWrite;
					bindCapturedIdentity = methods.rules.bindCapturedIdentity;
					canDefine = methods.rules.canDefine;
					hostRunDefiner = methods.rules.hostRunDefiner;
					makerInstanceID = methods.nodes.makerInstanceID;
					enforceCodeMember = methods.rules.enforceCodeMember;
					enforceRead = methods.rules.enforceRead;
					fixedDescriptor = methods.rules.fixedDescriptor;
					hasOwnMember = methods.has.ownMember;
					memberHoldsCode = methods.rules.memberHoldsCode;
					onImpl = methods.rules.onImpl;
					placingTrap = methods.rules.placingTrap;
					readAsReader = methods.read.asReader;
					codeReadAllowed = methods.read.codeReadAllowed;
					refuseFixedObjectDefinition = methods.rules.refuseFixedObjectDefinition;
					shellValue = methods.rules.shellValue;
					takeAccess = methods.rules.takeAccess;
					beginAccess = methods.rules.beginAccess;
					endAccess = methods.rules.endAccess;
					takeCapturedAccess = methods.rules.takeCapturedAccess;
					withKeptAccessorRead = methods.rules.withKeptAccessorRead;
					isRestartStale = methods.is.restartStale;
					withRestartForwarding = methods.rules.withRestartForwarding;
					runShared = methods.run.shared;
					runStoredSelfAt = methods.run.runStoredSelfAt;
					runAsMaker = methods.run.asMaker;
					viewsShared = methods.views.viewsShared;
					HOST_READER = methods.views.HOST_READER;
					UNATTRIBUTED_READER = methods.views.UNATTRIBUTED_READER;
					checkpointHandout = methods.checkpoint.handout;
					guardPromotedResult = methods.run.guardPromotedResult;
					inRunTree = methods.run.inRunTree;
					hostFront = methods.run.hostFront;
					markRunTreeHeld = methods.run.markRunTreeHeld;
					ownRunTreeArray = methods.run.ownRunTreeArray;
					runTreeHides = methods.run.treeHides;
					snapshotBarrier = methods.run.snapshotBarrier;
					snapshotPrototype = methods.run.snapshotPrototype;
					takeRunWrite = methods.run.takeRunWrite;
					runKeptMemberWrite = methods.run.runKeptMemberWrite;
					unwrapError = methods.run.unwrapError;
					hasOwn = methods.has.own;
					INTRINSIC_HAS_INSTANCE = methods.views.INTRINSIC_HAS_INSTANCE;
					NODE_MEMBER = methods.views.NODE_MEMBER;
					behindMemberView = methods.views.behindMemberView;
					builtinBehind = methods.views.builtinBehind;
					capturedReader = methods.captured.reader;
					capturedView = methods.captured.view;
					heldCaller = methods.views.heldCaller;
					emitterOwnPrototype = methods.views.emitterOwnPrototype;
					listenerTableAnswer = methods.views.listenerTableAnswer;
					functionOf = methods.function.of;
					readsEngineProto = methods.views.readsEngineProto;
					selfIsMethodNode = methods.self.isMethodNode;
					selfModuleReader = methods.self.moduleReader;
					selfModuleCeilings = methods.self.moduleCeilings;
					unwrapSelfView = methods.views.unwrapSelfView;
					isRunViewReceiver = methods.run.isRunViewReceiver;
					privateCallReceiverOf = methods.run.privateCallReceiverOf;
					privateCallResult = methods.run.privateCallResult;
					SELF_INSTANCE_NODES = methods.views.SELF_INSTANCE_NODES;
					SELF_VIEW_NODES = methods.views.SELF_VIEW_NODES;
					SERIALIZERS = methods.views.SERIALIZERS;
					FRAMEWORK_SERIALIZERS = methods.views.FRAMEWORK_SERIALIZERS;
					WALK_CODE = methods.views.WALK_CODE;
					EXTRACT_MEMBERS = methods.views.EXTRACT_MEMBERS;
					WALK_SHAPES = methods.given.walkShapes;
					extractChainRead = methods.rules.extractChainRead;
					behindGivenView = methods.membrane.behindGivenView;
					searchBudget = methods.membrane.searchBudget;
					noteHandedArguments = methods.membrane.noteHandedArguments;
					searchDepth = methods.membrane.searchDepth;
					standInMember = methods.stand.inMember;
					adoptArrayIntegrity = methods.materialize.adoptArrayIntegrity;
					syncArrayIntegrity = methods.materialize.syncArrayIntegrity;
					createNamedProxyTarget = methods.uw.createNamedProxyTarget;
					findThen = methods.uw.findThen;
					GET_TRAP_ALLOWED_INTERNALS = methods.uw.GET_TRAP_ALLOWED_INTERNALS;
					isAwaitableThen = methods.is.awaitableThen;
					isClassInstance = methods.is.classInstance;
					OBJECT_PROTO_SETTER = methods.uw.OBJECT_PROTO_SETTER;
					registerLeafFile = methods.uw.registerLeafFile;
					reservedKeysOwn = methods.uw.reservedKeysOwn;
					resolveWrapper = methods.uw.resolveWrapper;
					trustedRootOwn = methods.uw.trustedRootOwn;
					UNLOADED_HAS_INSTANCE = methods.uw.UNLOADED_HAS_INSTANCE;
					WRAPPER_ANSWERED_PROPS = methods.uw.WRAPPER_ANSWERED_PROPS;
					registerProxy = methods.values.registerProxy;
					adoptAccessor = methods.materialize.adoptAccessor;
					checkedAccessorHalves = methods.materialize.checkedAccessorHalves;
					ownHalf = methods.nodes.ownHalf;
					runHeldHalf = methods.materialize.runHeldHalf;
					unviewedHalf = methods.materialize.unviewedHalf;
					shellHalves = methods.materialize.shellHalves;
					proxyHalves = methods.materialize.proxyHalves;
					frameworkWrite = methods.framework.write;
					givenAsIs = methods.given.asIs;
					givenViewOn = methods.given.viewOn;
					SEALED_SHELL_READER = methods.membrane.SEALED_SHELL_READER;
					standInAnswer = methods.membrane.standInAnswer;
					callingModule = methods.views.callingModule;
					isSlothletValue = methods.is.slothletValue;
					ownOrigin = methods.is.ownOrigin;
					INTRINSICS = methods.values.INTRINSICS;
					makerOf = methods.nodes.makerOf;
					LAYER_FRONTS = methods.nodes.LAYER_FRONTS;
					CLASS_INSTANCES = methods.nodes.CLASS_INSTANCES;
					FUNCTION_NODE_SETS = methods.nodes.FUNCTION_NODE_SETS;
					isSharedValue = methods.is.sharedValue;
					recordPrototypePath = methods.nodes.recordPrototypePath;
					prototypeSiteOf = methods.prototype.siteOf;
					prototypeHandleOf = methods.prototype.handleOf;
					WITHHELD_PROTOTYPES = methods.nodes.WITHHELD_PROTOTYPES;
					markFrameworkInternal = methods.uw.markFrameworkInternal;
					atClassSite = methods.views.atClassSite;
					DATA_NODE_IMPLS = methods.rules.DATA_NODE_IMPLS;
					isTerminalData = methods.is.terminalData;
					accessEntry = methods.access.entry;
					pinsAsCode = methods.root.pinsAsCode;
					pinnedCodeMember = methods.rules.pinnedCodeMember;
					RUN_VIEW_ACCESS = methods.run.RUN_VIEW_ACCESS;
					SETTLED_CHECKPOINTS = methods.run.SETTLED_CHECKPOINTS;
					getterCopy = methods.run.getterCopy;
					isCallerLocked = methods.is.callerLocked;
					INHERITED_MEMBER_NODES = methods.values.INHERITED_MEMBER_NODES;
					EMPTY_INHERITED_NODES = methods.values.EMPTY_INHERITED_NODES;
					resultViews = methods.given.results;
					resultPreWalk = methods.given.preWalk;
					viewRecordOf = methods.given.viewRecord;
					withheldOf = methods.given.withheld;
					PENDING_INVARIANT_READ = methods.views.PENDING_INVARIANT_READ;
					HAS_INSTANCE_BY_IMPL = methods.views.HAS_INSTANCE_BY_IMPL;
					selfHasInstance = methods.self.hasInstance;
					FUNCTION_HAS_INSTANCE = methods.views.FUNCTION_HAS_INSTANCE;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/traps", import.meta.url);
				super(slothlet);
			}

			/**
			 * The route a brand call on this node's proxy takes (#981, see `brand-record.mjs`): the language's member of the
			 * built-in data object the node holds, run on that object as the node's own member read hands it out
			 * (`frontedDataMember`): the read gate a member of built-in data is (`gateDataNodeMember`), the run barrier
			 * before a method, and the result as it is. A node a restart left behind answers as the live node it forwards
			 * to. An unloaded lazy node holds no object yet: the call gets the language's refusal.
			 *
			 * @returns {object} The route.
			 * @internal
			 */
			___brandRoute() {
				const wrapper = this;
				const route = objectRoute({
					// A brand call on the node (`Map.prototype.set.call(api.data.dmap)`) runs the language's member on
					// what reading the node hands out (#2367): the value itself to a reader that may write the node's
					// path, and that reader's data view otherwise, whose own record decides each change the way the
					// plain write of the path is. The reader is the one who read the node the call runs on — a node a
					// module kept says who it reads for.
					raw: () => dataNodeHandout(wrapper, takeCapturedAccess(wrapper)?.reader ?? null),
					gate: (prop) => {
						const kept = takeCapturedAccess(wrapper);
						if (kept) withKeptAccessorRead(kept, () => gateDataNodeMember(wrapper, prop, kept, null));
						else gateDataNodeMember(wrapper, prop, null, null);
					},
					barrier: () => {
						if (anyRunOpen()) snapshotBarrier(wrapper);
					}
				});
				// A node a restart replaced forwards every operation to the live tree (#504), brand calls included.
				route.forward = () => (isRestartStale(wrapper) ? wrapper.___resolveRestartTarget([]) : null);
				return route;
			}

			/**
			 * Create main proxy for this wrapper
			 * Handles lazy/eager mode logic, property access, and context binding
			 *
			 * @returns {Proxy} Main proxy for API
			 * @public
			 */
			___createProxy() {
				const wrapper = this;
				if (wrapper.____slothletInternal.proxy) {
					return wrapper.____slothletInternal.proxy;
				}

				// Proxy target depends on whether this is callable
				// For callable endpoints, use a function as proxy target so typeof === "function"
				// For non-callable, use wrapper itself as target
				// CRITICAL: In lazy mode with unknown callability (isCallable === false but configurable),
				// we MUST use a function target because callability isn't known until materialization.
				// Once the proxy is created, its target type can't change, so we default to function
				// for lazy mode. The apply trap handles non-callable cases gracefully.
				const mightBeCallable =
					wrapper.____slothletInternal.isCallable ||
					(wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.isCallableLocked);
				let proxyTarget;
				if (mightBeCallable) {
					// Create a named function as proxy target for callable wrappers
					// This ensures typeof proxy === "function" and enables function calls
					proxyTarget = createNamedProxyTarget(wrapper.____slothletInternal.apiPath, "callableProxy");
				} else if (Arrays.isArray(wrapper.____slothletInternal.impl)) {
					// Array impl - an empty array shell the wrapper owns is the proxy target, so Array.isArray sees an
					// array while every read, write and definition goes to the module's current array (getTrap
					// delegates reads to the live impl; getPrototypeOf returns Array.prototype). The module's array is
					// never the target: freezing a target pins its elements as plain values every reader must be given,
					// a permission check included, and an eager reload replaces the array under a held reference
					// (#603, #609). Sealing the node fixes its members on the shell as it reports them (see preventExtensions).
					proxyTarget = [];
				} else {
					// Non-callable wrapper - an empty shell the wrapper owns is the target, as for a callable node: the
					// members stay on the wrapper, its live store, and sealing or freezing the node fixes them on the
					// shell as it reports them, its permission check kept on every read (#609). The wrapper itself as the
					// target would be frozen with the node, pinning its own state along with the members.
					proxyTarget = Objects.create(null);
				}

				defineProxyInspect(wrapper, proxyTarget);

				/**
				 * @private
				 * @param {Object} target - Proxy target (wrapper)
				 * @param {string|symbol} prop - Property name
				 * @param {Object} receiver - Proxy receiver
				 * @returns {unknown} Resolved property value
				 *
				 * @description
				 * Resolves properties from wrapper properties (children), impl values, or target properties.
				 * Filters internal properties (starting with _ or __) from external access.
				 */
				const getTrap = (target, prop, ____receiver, access = null) => {
					// The wrapper's internal record, read once for this call: the wrapper holds the same record for its whole life.
					const wrapperInternal = wrapper.____slothletInternal;
					// A node of a run's own tree that took a prototype of its own inherits through it what it does not hold itself.
					const runPrototype = wrapperInternal.runPrototype;
					if (
						runPrototype !== undefined &&
						Reflect.isExtensible(target) &&
						Reflect.getOwnPropertyDescriptor(wrapperInternal.proxy, prop) === undefined
					) {
						return runPrototype.prototype === null ? undefined : Reflect.get(runPrototype.prototype, prop, ____receiver);
					}
					// A node a module kept, reading through this one, says who it reads for: taken first, before any code this
					// read runs (a getter, a Proxy's trap) could take it, and handed to this read's own gate (#661) and to a getter
					// of the node's this read runs (see runAccessor).
					const kept = takeCapturedAccess(wrapper);
					if (!kept) return getTrapFor(null, target, prop, ____receiver, access);
					return withKeptAccessorRead(kept, () => getTrapFor(kept, target, prop, ____receiver, access));
				};
				const getTrapFor = (kept, target, prop, ____receiver, access = null, extract = false) => {
					// The wrapper's internal record, read once for this call: the wrapper holds the same record for its whole life.
					const wrapperInternal = wrapper.____slothletInternal;
					// A removed node holds nothing for an ungated reader (#1528/#1539): the serving branches below answer
					// the kept content's, and a kept read — one a kept access is making — answers them under the gate (the
					// user ruling of 2026-12-28). Every branch that serves from the node's content checks this flag: an
					// ungated reader (the host, the framework's own walks) falls past them to the settled emptiness at the
					// early-return below, answering what the taken node answered before the content was kept.
					const retiredHostRead = wrapperInternal.invalid && kept == null;
					// What the module's own object holds now is what the node answers (#757).
					followModuleObject(wrapper, target, prop);
					// A member of built-in data or an error the node holds is a read of that value at the node's path.
					gateDataNodeMember(wrapper, prop, kept, access, extract);
					// Read-level permission gating (default-on; opt out via permissions.gating.read: false).
					// Delegates to the module-level enforceReadGate, with this read's state passed as
					// arguments — no closure is created per read (#752).

					// CRITICAL: For non-configurable properties on target, must return actual value
					// This satisfies proxy invariants when target has non-configurable own props.
					if (target !== wrapper && prop in target) {
						const desc = Objects.getOwnPropertyDescriptor(target, prop);
						// The function stub target is a bound function with no non-configurable own property (see
						// createNamedProxyTarget); a target the wrapper does not create could still have one, and
						// its member by that name wins only while the invariant allows (a writable one, #571).
						// Only a read-only plain value pins the answer, and is gated before it is returned: a sealed node's
						// writable members (see the preventExtensions trap) leave the read below, gating included, free.
						// An array target's own `length` is non-configurable but writable, which the invariant leaves free
						// too: an array-backed wrapper reads its current array, which an eager reload replaces under the
						// target it was built over (#602). A frozen array's fixed keys still read from the target.
						if (
							desc &&
							"value" in desc &&
							!desc.configurable &&
							!(
								desc.writable &&
								(hasOwnMember(wrapper, prop) ||
									Arrays.isArray(wrapperInternal.impl) ||
									// A function node's `prototype` the shell holds writable is read through the node (#972).
									prop === "prototype")
							)
						) {
							// Non-configurable property on target - must return actual value
							// But if it's a function target for callable wrapper, redirect to wrapper
							// No framework-reserved property is ever defined on a function target; defensive redirect.
							/* v8 ignore if */
							if (isFrameworkReservedKey(prop)) {
								return wrapper[prop];
							}
							const fixedValue = target[prop];
							// A walk's extract read makes no gate, here as at every other one: it reads as nobody, and the view
							// over what it builds decides each member for whoever reads it.
							if (!extract) wrapper.___gateFixedValue(prop, fixedValue, kept);
							return fixedValue;
						}
					}
					// When target IS the wrapper (non-callable), non-configurable props must return
					// their actual value to satisfy proxy invariants (e.g. ____slothlet from ComponentBase).
					// In practice all wrapper own-properties are configurable; the body is never entered.
					/* v8 ignore start */
					if (target === wrapper && typeof prop === "string") {
						const desc = Objects.getOwnPropertyDescriptor(target, prop);
						if (desc && !desc.configurable) {
							return target[prop];
						}
					}
					/* v8 ignore stop */

					// Filter internal properties from external access (but allow access from within).
					// Only framework-reserved keys are hidden — user properties with any prefix are visible.
					// Impl-metadata names count as reserved here too: `____childFilePaths` rides on a lazy impl and is
					// absent from `INTERNAL_KEYS`, so without this it fell through to the impl read below and handed
					// absolute host paths to any caller — while eager, having no such impl, returned undefined.
					const isInternalProp = isFrameworkReservedKey(prop);

					// Allow access to specific internal APIs that have explicit handlers below
					// CRITICAL: Every prop with an explicit handler in the getTrap MUST be listed here,
					// otherwise the filter short-circuits before the handler runs.
					if (isInternalProp && !SetMethods.has(GET_TRAP_ALLOWED_INTERNALS, prop)) {
						return undefined; // Hide internal properties from external access
					}

					// Debug logging for collision scenarios. The entry is built only when a debug logger is set: without one
					// `debug()` drops it, and building it reads nothing that runs code.
					if ((prop === "power" || prop === "add") && this.____slothlet.debugLogger) {
						this.____slothlet.debug("wrapper", {
							key: "DEBUG_MODE_GET_START",
							apiPath: wrapperInternal.apiPath,
							prop: String(prop),
							mode: wrapperInternal.mode,
							// collisionMode is always set; the || "none" fallback is never reached.
							/* v8 ignore next */
							collisionMode: wrapperInternal.state.collisionMode || "none",
							materialized: wrapperInternal.state.materialized,
							hasImpl: wrapperInternal.impl !== null,
							inWrapper: !isInternalProp && hasOwn(wrapper, prop)
						});
					}

					if (prop === "____materializeOnCreate") return wrapperInternal.materializeOnCreate;
					if (prop === "____displayName") return wrapperInternal.displayName;
					if (prop === "___materialize") return FunctionMethods.bind(wrapper.___materialize, wrapper);
					// Note: "____state", "____impl" are intentionally NOT handled here - blocked from proxy.
					// A node reports what slothlet knows about it through `slothlet.node(target)`, never through keys of its own.
					// "____invalid" is not in allowedInternals so the filter above always short-circuits before this line.
					/* v8 ignore if */
					if (prop === "____invalid") return wrapperInternal.invalid;
					// A member whose last queued change removes it is gone to every reader until the load has
					// replayed the queue (#1248): no value of it is handed out and no stand-in for it either,
					// as the loaded folder's read answers undefined once the removal has been made (#1249 review).
					// A `then` is answered below either way: an unmaterialized node stays awaitable, and a member
					// by that name a removal is queued for reads as the loaded folder's does — as nothing. So are
					// the names the wrapper answers for itself (`name`, `length`, …): a read of one answers the
					// wrapper's own, before the load as after, as the loaded folder's does (#1249 review).
					if (prop !== "then" && !SetMethods.has(WRAPPER_ANSWERED_PROPS, prop) && unlistedByQueue(prop)) return undefined;
					// A loaded node holding a primitive (kept from before its folder loaded as one) answers as the value: its
					// members are the value's, run on the value, and it serializes as the value (#797). Gated above.
					const heldPrimitive = nodePrimitive(wrapper);
					if (
						!retiredHostRead &&
						heldPrimitive !== NO_NODE_PRIMITIVE &&
						prop !== "then" &&
						prop !== util.inspect.custom &&
						!hasOwn(wrapper, prop)
					) {
						if (prop === "toJSON") return () => heldPrimitive;
						return standInMember(heldPrimitive, prop);
					}
					// Transparent array wrapper: when the impl is an array this proxy is array-targeted. Array
					// INTRINSICS (length, Symbol.iterator, array methods, Symbol.toStringTag, constructor, …)
					// delegate to the live array so the wrapper behaves exactly like an Array — isArray,
					// length, iteration, spread, methods and JSON.stringify all work. Numeric INDEX reads fall
					// through to the normal property-wrapping path below, so each element becomes a child
					// UnifiedWrapper (apiPath `arr.<i>`) — api.add, permission gating, context, hooks and
					// reload work at arr[i] and deeper, exactly like object properties. Array methods/iterator
					// run with `this` = this proxy, so they read indices back through getTrap → child wrappers.
					/**
					 * An array member's value, read once by the block below.
					 * @type {{value: unknown}|null}
					 */
					let arrayElement = null;
					{
						const arrImpl = wrapperInternal.impl;
						if (!retiredHostRead && Arrays.isArray(arrImpl)) {
							// A walk taking the node's data reads no member of a module's own Proxy: its get and has traps
							// are the module's code. The view over what the walk builds decides each of its keys by path.
							if (extract && util.types.isProxy(arrImpl)) return WALK_CODE;
							// A key the module put on the array itself (`list.toJSON = …`, `list.meta = {…}`) is a member
							// like an element, not an intrinsic: reading it raw would skip the gates, hooks and context
							// an object's member gets (#603 review). `length` stays the array's own.
							if (!isArrayMember(arrImpl, prop)) {
								// A composed node's layer binds the array's methods to the raw array; taken from the array under it,
								// they run with this node as `this` and read and write through its traps.
								const intrinsics = layerUnderlying(arrImpl);
								const arrValue = Reflect.get(intrinsics, prop, intrinsics);
								enforceReadGate(wrapper, prop, arrValue, kept, access, extract);
								// A top-level array node serializes through its view: the view decides each element by its own
								// path, so a refused one is written as `null`, as it is under a namespace, instead of JSON
								// throwing on the element the node reads (a refused element is absent, and the view's `has` of
								// it is false). The scan asks what the view asks, one decision per index; when nothing is
								// refused, JSON reads the elements through the node. An own
								// or inherited `toJSON` the array holds is no scan: it is handed out as the member it is, and
								// runs as its module's when called. The walk takes no `toJSON` of its own: the node's
								// serializer is what answers, never a scan of it.
								if (prop === "toJSON" && arrValue === undefined && !extract) {
									const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
									if (readGatingOn(permissionManager)) {
										const arrayView = resultViews(wrapper, arrImpl, String(wrapper.____slothletInternal?.apiPath ?? ""), [undefined], null);
										const record = viewRecordOf(arrayView);
										if (record !== undefined) {
											// The reader is the host (or no one can be named): the node answers no `toJSON` of its
											// own, and JSON reads the elements through the node, throwing on one such a reader
											// is refused. The scan is the module reader's alone.
											if (record.made.currentWrapper === null) return undefined;
											// No rule of the reader's reaches this subtree, and the view was made with no ceiling:
											// no index can be withheld, and JSON reads the elements through the node. The one rule-set question, cached, instead of one decision per
											// element — a long array serialized to a module reader costs no per-index walk
											// (the long-array guard row).
											if (
												record.made.ceiling == null &&
												!permissionManager.callerMatters(String(wrapper.____slothletInternal?.apiPath ?? ""), {
													caller: String(record.made.currentWrapper.____slothletInternal?.apiPath ?? "")
												})
											)
												return undefined;
											const length = arrImpl.length;
											for (let index = 0; index < length; index++) {
												// An index the array only inherits is decided as the view decides it: found by
												// `has` and held to the read of its path, so a refused one is withheld here
												// and the view answers `null` for it, as JSON does for a member `has` finds
												// nothing of.
												if (withheldOf(record, String(index), true)) return () => arrayView;
											}
										}
									}
									return undefined;
								}
								return arrValue;
							}
							// A member's child wrapper, kept on the wrapper, is a cache of `arrImpl[prop]` (#602):
							// a write, `pop()` or `splice()` may since have replaced or removed the element, through
							// the api or through the module's own reference to the array. Drop it then, so the read
							// below resolves the member the array holds now.
							// The member is read once, as a read of the array does: a getter the array holds runs once, and a
							// proxy array answers through its own get trap even for a key it does not hold (#603 review).
							let element = Reflect.get(arrImpl, prop, arrImpl);
							// An element a module's own Proxy over an array answered comes back as the view the stand-in of that Proxy
							// made of its trap's answer: the element is the object the trap answered, as an element of the array itself
							// is, and it is a node of its own at its index, gated as one (#1469). Only that view, one level: a view of an
							// object another module handed in is what the array holds, and stays one.
							if (isModuleStandIn(arrImpl)) element = standInAnswer(layerUnderlying(arrImpl), element);
							if (hasOwn(wrapper, prop)) {
								const cached = Objects.getOwnPropertyDescriptor(wrapper, prop).value;
								const cachedSource = resolveWrapper(cached)?.____slothletInternal.sourceValue;
								if (cached !== element && cachedSource !== element) delete wrapper[prop];
							}
							if (element === undefined) return undefined;
							// An object the reader itself handed the module, which the module's own Proxy over an array answers as an
							// element, comes back to the reader as itself, as an element of a plain array does (#1469): it is the
							// reader's own to read, never a node of the module's at the index. The host, and a reader the object is
							// not its own to, are handed the element wrapped and gated at the index as before.
							if (
								element !== null &&
								typeof element === "object" &&
								!util.types.isProxy(element) &&
								element.____slothletInternal === undefined
							) {
								const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
								if (permissionManager?.isEnabled() === true && permissionManager.isReadGatingEnabled() === true) {
									const reader =
										wrapper.____slothlet.contextManager?.getCallerIdentity?.(wrapper.____slothlet.instanceID)?.currentWrapper ?? null;
									if (reader?.____slothletInternal && ownOrigin(element, reader)) return element;
								}
							}
							arrayElement = { value: element };
							// member → fall through to the child-wrapping path below, with the value just read.
						}
					}
					// A node of a built-in data object answers what its kind defines from the object, as the object does,
					// per the reader's write standing at the node's path (#2367).
					const fronted = frontedDataMember(wrapper, prop, access);
					if (fronted !== NODE_MEMBER && !retiredHostRead) return fronted;
					// #475 / #571: a member whose name collides with a property this trap otherwise answers
					// itself (`name`, `length`, `toString`, …) — a module export, or a folder entry such as
					// `session/name/` — takes the ordinary child path below: reachable, and read-gated like any
					// other member. Without this the wrapper's own answer (the api-path name, the impl's arity,
					// …) shadowed the member and skipped enforcement entirely. Only those names and `then` consult it,
					// so any other read skips the lookup.
					// A removed node's own members stay on the wrapper for the kept read (the ruling above); an ungated
					// reader is not told by them which of the wrapper's own answers they shadow — the taken node's
					// answers below are what it settles with, as before the content was kept.
					const memberShadowsWrapperProp =
						!retiredHostRead &&
						(prop === "then" || SetMethods.has(WRAPPER_ANSWERED_PROPS, prop)) &&
						((hasOwnMember(wrapper, prop) && !unlistedByQueue(prop)) || valueHoldsName(wrapper, prop));
					if (prop === "then") {
						// An unmaterialized lazy wrapper is thenable the same way its waiting proxies are: `await`
						// means "load now". Resolving with the proxy itself keeps the awaited value identical to
						// every later access, so enumeration cannot race a fire-and-forget materialization and
						// answer with a partial surface. A loaded wrapper that holds a primitive, or the file's
						// `null` or `undefined`, stays thenable the same way (#797, #1059): a reference kept before
						// the folder loads awaits the value its folder holds, not the node (#1247), as eager does,
						// where the reference is the value from the start. A loaded wrapper holding anything else
						// stays non-thenable, so awaits on settled values remain pass-throughs rather than
						// re-entrant loads. A removed node is not thenable at all (#1539): its removal marks it
						// unmaterialized while it can never load again, so the branch below would await a
						// `___materialize()` that returns at once and resolve with the node itself — thenable
						// again, and the await never settles. As eager's removed node answers, an await of a
						// reference kept before the removal settles with the emptied removed node.
						if (
							!holdsWrittenThen() &&
							!wrapperInternal.invalid &&
							wrapperInternal.mode === "lazy" &&
							(!wrapperInternal.state.materialized ||
								((nodePrimitive(wrapper) !== NO_NODE_PRIMITIVE || wrapper.___holdsNullish()) && !hasOwn(wrapper, "then")))
						) {
							// A node that loads as a primitive, or as a file's `null` or `undefined`, resolves with the value, as an
							// `await` of the value does, and is a read of the node for whoever awaits it (#797, #1059).
							const pinned = pinReader(wrapper, access, extract);
							// A read of `then` a view is making into the node says who it reads for (#661): the node the
							// await adopts is the one that reader was handed, so it reaches its holder held to them, as
							// it did when the module read it out (#2118). Taken from the awaiting context alone it would
							// be adopted as the holder's own node, and every later access through it would be theirs — a
							// lazy node a module returned before it loaded would arrive unchecked, where eager refuses
							// the module's read of it outright. A held view reads for its reader as well as for whoever
							// is reading (see heldViewCaller); a captured view reads for its reader, whose ceiling
							// travels with the view's (see ___accessAsKept), so the view the resolution answers is the
							// same one the holder already reads through.
							const heldRead = heldCaller(wrapper, wrapper.____slothlet.contextManager, wrapper.____slothlet.instanceID);
							const keptRead = heldRead
								? { reader: heldRead.currentWrapper, ceiling: heldRead.ceiling }
								: rulesShared.capturedAccess?.wrapper === wrapper
									? rulesShared.capturedAccess
									: null;
							return (onFulfilled, onRejected) =>
								PromiseMethods.catch(
									// The inner `then` is the engine's own, so the awaiting caller's `onFulfilled` runs
									// unpinned. The outer `catch` looks `then` up on the promise and lands on the patch,
									// so the caller's `onRejected` is pinned with the caller, as their await is (see
									// pinManyFor).
									PromiseMethods.then(wrapper.___materialize(), () => {
										let held = nodePrimitive(wrapper);
										if (held === NO_NODE_PRIMITIVE && wrapper.___holdsNullish()) held = wrapperInternal.nullish.value;
										if (held === NO_NODE_PRIMITIVE) {
											const permissionManager = wrapper.____slothlet.handlers?.permissionManager;
											if (keptRead?.reader && permissionManager?.isEnabled() && permissionManager.isCaptureEnabled?.() !== false)
												return onFulfilled(capturedView(wrapperInternal.proxy, keptRead.reader, true, keptRead.ceiling ?? null));
											return onFulfilled(wrapperInternal.proxy);
										}
										if (pinned) wrapper.___gateNodeValue(kept, null, pinned);
										return onFulfilled(held);
									}),
									onRejected
								);
						}
						// A `then` holding data (a JSON Schema `if`/`then`/`else`) reads back as itself: it does not make
						// the node awaitable. A member by that name takes the ordinary member read below, gating and
						// unwrapping included; a callable one never reaches a node (it is refused at load), so a loaded
						// node otherwise answers `undefined` and an `await` of it resolves the node.
						const hasThenMemberOfItsOwn = memberShadowsWrapperProp || hasOwn(wrapper, "then");
						if (!hasThenMemberOfItsOwn || typeof wrapper.then === "function") {
							const thenImpl = wrapperInternal.impl;
							// A walk taking the node's data asks no member of a module's own Proxy: its traps are the module's code.
							if (extract && thenImpl !== null && typeof thenImpl === "object" && util.types.isProxy(thenImpl)) return WALK_CODE;
							if (
								!hasThenMemberOfItsOwn &&
								!retiredHostRead &&
								thenImpl !== null &&
								(typeof thenImpl === "object" || typeof thenImpl === "function")
							) {
								// One the impl inherits (a prototype's data `then`) is read off the impl, as native.
								const inherited = findThen(thenImpl);
								if (inherited && !isAwaitableThen(inherited)) {
									enforceReadGate(wrapper, prop, inherited.value, kept, access, extract);
									return inherited.value;
								}
							}
							return undefined;
						}
					}
					// A node fronting a class instance answers `__proto__` with the prototype it reports to `Object.getPrototypeOf`,
					// as an object's `__proto__` is its prototype (#667): the same answer behind the same checks, never a member of
					// its own. A `__proto__` the module's value holds or inherits from below `Object.prototype` is a member like any
					// other.
					if (prop === "__proto__" && !retiredHostRead) {
						const protoImpl = wrapperInternal.impl;
						if (
							protoImpl !== null &&
							typeof protoImpl === "object" &&
							functionOf(protoImpl) === null &&
							!util.types.isProxy(protoImpl) &&
							isClassInstance(protoImpl) &&
							readsEngineProto(protoImpl)
						) {
							return reportedPrototype(target, () => kept);
						}
						// A namespace slothlet composed answers the prototype it reports too, unless the prototype it has holds a
						// `__proto__` member of its own, or it has none to inherit the accessor from.
						// So does a function node given another prototype; one keeping its function's reads it as the function does, below.
						if (protoImpl !== null && (typeof protoImpl === "object" || typeof protoImpl === "function") && !hasOwn(wrapper, prop)) {
							const from = wrapper.___nodeInherits(prop);
							if (
								from !== undefined &&
								from !== null &&
								!util.types.isProxy(from) &&
								(typeof protoImpl === "object" || prototypeGiven(wrapper)) &&
								readsEngineProto(from)
							) {
								return reportedPrototype(target, () => kept);
							}
						}
					}
					if (prop === "constructor" && !memberShadowsWrapperProp) {
						// A removed node answers the generic constructor to an ungated reader, as the taken node did: the
						// answers below are the kept content's (the class of the module's among them), and a kept read
						// answers them under the gate (the user ruling of 2026-12-28).
						if (retiredHostRead) return NativeObject;
						// A live object impl within a wrap-on-set/add() GRAFTED subtree (`deferChildAdopt`,
						// same gate as the getPrototypeOf trap), OR any EventEmitter-derived impl regardless
						// of how it was mounted, exposes its OWN real constructor — e.g. a wrap-on-set plain
						// object, or a `net.Socket`/EventEmitter mounted via either wrap-on-set or api.add()
						// (#340) — `instanceof`/brand checks that read `.constructor` see the actual class. An
						// ordinary framework-built namespace wrapper's impl is an internal scaffold object,
						// so it keeps the previous generic `Object.prototype.constructor`, exactly as before.
						const internal = wrapperInternal;
						const constructorImpl = internal.impl;
						// A function node answers its function's own `constructor` (`Function`, `AsyncFunction`, …), as the
						// function does, rather than `Object` (#630); one the module defined on it is its code (#632).
						if (typeof constructorImpl === "function") {
							const fnConstructor = wrapper.___functionMember(constructorImpl, prop);
							const inherited = inheritedEngineMember(constructorImpl, prop, fnConstructor);
							if (inherited) return inherited.value;
							enforceCodeMember(wrapper, fnConstructor, kept);
							return fnConstructor;
						}
						// An instance of a class a node fronts answers that node, as the instance answers its class (#667): the reader
						// gets the class as a read of the node gives it.
						const exportedClass = wrapper.___exportedInstanceClass();
						if (exportedClass !== null) return wrapper.___functionNodeFor(exportedClass);
						const constructorIsLiveIdentity = internal.deferChildAdopt || (EventEmitter && inherits(constructorImpl, EventEmitter));
						if (constructorIsLiveIdentity && constructorImpl && typeof constructorImpl === "object" && constructorImpl.constructor) {
							// A class of the module's is its code, checked as a call of the node (#632).
							const liveConstructor = constructorImpl.constructor;
							enforceCodeMember(wrapper, liveConstructor, kept);
							return liveConstructor;
						}
						// An instance of a class of the module's that no node fronts (the module keeps the class to itself) answers
						// its class as a member of the instance's node, as `__proto__` gives its prototype (#667): read through
						// that node, the class's `prototype` and methods stay behind the node's checks.
						const instanceClass = instanceClassNode(wrapper);
						if (instanceClass !== null) return instanceClass;
						// A `constructor` its prototype answers through an accessor of the module's is read as any accessor member
						// is, run as the module (#597): the class it answers is handed out as above, as the plain instance answers it.
						const constructorAccessor =
							constructorImpl !== null && typeof constructorImpl === "object" && !Arrays.isArray(constructorImpl)
								? wrapper.___implAccessor(prop)
								: null;
						if (constructorAccessor?.descriptor) {
							const answered = wrapper.___readImplMember(prop);
							if (answered === null || (typeof answered !== "object" && typeof answered !== "function")) return answered;
							if (typeof answered !== "function") return wrapper.___createChildWrapper(prop, answered) ?? answered;
							if (nodeRefOf(FUNCTION_NODES, wrapper.____slothlet, answered) !== undefined) return wrapper.___functionNodeFor(answered);
							return instanceClassNode(wrapper, answered) ?? answered;
						}
						// A built-in data object, or an object a module's file exports, answers the `constructor` its prototype holds,
						// as the value does (#1124): read off the prototype the node reports to this reader, so it hands out nothing
						// a read of that prototype does not. One with no prototype has none, as the value has none.
						if (
							constructorImpl !== null &&
							typeof constructorImpl === "object" &&
							!ownsPrototype(wrapper) &&
							(holdsDataKind(constructorImpl) || moduleObjectOf(wrapper) !== null)
						) {
							const reported = reportedPrototype(target, () => kept);
							return reported === null ? undefined : Reflect.get(reported, prop, reported);
						}
						// A namespace given another prototype reads its `constructor` from there, through the member read below.
						const constructorFrom = wrapper.___nodeInherits(prop);
						if (constructorFrom === undefined || constructorFrom === Objects.prototype) return NativeObject;
					}
					if (prop === util.inspect.custom) {
						// What the node shows to `util.inspect` (see inspectShown): the same as its target's own hook.
						// A hook the node's value holds under the symbol — its own, or one a prototype set on it
						// supplies — is the value's own (#1285): it decides how the value prints, as plain JS answers
						// it, so the read goes on to the member path below, gated and wrapped as any member read is.
						// The framework's hook answers only where the value holds none.
						if (!wrapper.___hasOwnSymbolMember(prop) && !inheritsSymbol(wrapper, prop)) {
							// A hook the value holds runs on what it is called on, as in plain JS (#1395): on this node, or a view of
							// it, it runs on the value the node fronts (see inspectReceiver); on anything else, `undefined` included, as
							// given. A module, or a reader that cannot be told, is shown what its own reads allow (#632).
							// Who reads the hook is known now, and may not be when it is called: a promise or a stream calls it
							// with none of the reader's code below (#2272). With the rules on, that reader is who it answers.
							const readBy = inspectHookReader(wrapper);
							return function (...args) {
								if (readBy !== null) return takenAnswer(wrapper, readBy, args, () => inspectShown(wrapper, args, true));
								// A removed node shows an ungated reader the settled display, never its kept content or the
								// hook the content holds (the user ruling of 2026-12-28).
								if (retiredHostRead) return inspectShown(wrapper, args);
								if (wrapper.___inspectReaderIsModule()) return inspectShown(wrapper, args);
								const own = wrapper.___valueInspectHook();
								// A proxy revoked after it was held answers `VALUE_REVOKED` (#2001): the node shows the text
								// plain JavaScript shows, as `inspectShown` decides from the ask.
								if (own === null || own === VALUE_REVOKED) return inspectShown(wrapper, args);
								const receiver = this;
								const standsForNode =
									receiver !== null &&
									(typeof receiver === "object" || typeof receiver === "function") &&
									resolveWrapper(unwrapSelfView(receiver)) === wrapper;
								if (!standsForNode) return Reflect.apply(own, receiver, args);
								// Through one of a run's views the hook takes the receiver a method called on that view takes (see callOnRunView): the
								// view, so what the hook writes stays in the run (#1395), or the instance for a class that declares `#private` fields.
								if (isRunViewReceiver(receiver)) {
									const instance = privateCallReceiverOf(receiver);
									if (instance === null) return ownHookShown(wrapper, own, inspectReceiver(wrapper, receiver), args);
									return privateCallResult(ownHookShown(wrapper, own, instance, args), instance, receiver);
								}
								// Any other view of the node, a module's `self` among them, is a Proxy the engine's brand checks refuse (a private
								// field, a URL, a Headers): the hook runs on the value it fronts (#1535).
								return ownHookShown(wrapper, own, inspectReceiver(wrapper, unwrapSelfView(receiver)), args);
							};
						}
					}
					// Whether the node's value holds or inherits a symbol member — its own key, one a prototype set on it
					// supplies (a class instance's getter on its class's prototype among them, #1377), or one its
					// prototype chain holds — decided from descriptors, so nothing of the value runs: a plain read runs
					// no `has` trap (#1377 review). A module's own Proxy is not asked here at all — the read below takes
					// the member path, which runs its `get` trap for the symbol and the asks beside it that any member
					// read of the path makes, the host's read one descriptor ask among them and a module's read the
					// member path's usual sequence. The tag branch and the generic symbol check below share the one
					// decision (#2059): running it twice asked the descriptor twice for the same symbol.
					let holdsSymbolMember;
					if (prop === Symbol.toStringTag) {
						// Return "Object" for object exports, "Function" for function exports
						// A removed node answers the kind's generic label to an ungated reader, as the taken node did: the
						// tag the kept content answers (a built-in data kind's, a class instance's getter) is a kept read's,
						// under the gate (the user ruling of 2026-12-28).
						if (retiredHostRead) return "Object";
						const impl = wrapperInternal.impl;
						// A built-in data object answers the tag the language gives its kind (`Map`, `Set`, a typed array's), as it
						// does itself; one whose kind has none (a date) answers "Object", as a Proxy of it does.
						if (dataKind(impl) !== null) {
							const tag = Reflect.get(impl, prop, impl);
							return typeof tag === "string" ? tag : "Object";
						}
						if (typeof impl === "function") {
							return "Function";
						}
						// A tag the value holds itself — its own, or one its prototype chain supplies, a class instance's
						// getter on its class's prototype among them — is the value's own (#2059): the read goes on to the
						// member path below, gated and wrapped as any member read is, and answers what plain JS answers,
						// the getter run as the read runs it. Where the value holds none, the node answers the kind's
						// label: "Function" for a namespace whose default export is a function, "Object" for any other.
						holdsSymbolMember =
							isModuleProxy(impl) || wrapper.___hasOwnSymbolMember(prop) || inheritsSymbol(wrapper, prop) || wrapper.___symbolOnImpl(prop);
						if (!holdsSymbolMember) {
							if (impl && typeof impl === "object" && typeof impl.default === "function") {
								return "Function";
							}
							return "Object";
						}
					}
					// A lazy node not loaded yet has made no instances, so `instanceof` against it answers false. It
					// is answered here rather than through `prototype`, which stays unset until the node loads, so a
					// `class extends` of an unloaded node fails loudly instead of extending a stand-in.
					if (prop === Symbol.hasInstance) {
						const { mode, state, impl } = wrapperInternal;
						if (mode === "lazy" && !state.materialized) return UNLOADED_HAS_INSTANCE;
						// A loaded callable node answers `instanceof` from its function's own `prototype`, as the engine would,
						// without reading `prototype` through the node: that read is checked as a call of the node (#632), and a
						// module the node is closed to may still test an instance against it. A removed node's class is kept
						// content: an ungated reader gets no answer of its own for the symbol, as the taken node gave none.
						const fnImpl = retiredHostRead ? null : functionOf(impl);
						if (fnImpl && !wrapper.___hasOwnSymbolMember(prop)) {
							// A `Symbol.hasInstance` the function inherits from a class of the module's (a base class's own static) is
							// that class's code, which `instanceof` asks as it asks it on the plain function (#667); it is handed out
							// as a static method is, so reading it is checked as a call of the node (#632).
							const inherited = Reflect.get(fnImpl, prop, fnImpl);
							if (typeof inherited === "function" && inherited !== INTRINSIC_HAS_INSTANCE) {
								enforceCodeMember(wrapper, inherited, kept);
								return inherited;
							}
							return hasInstanceOf(fnImpl);
						}
					}
					// A symbol the module's value holds as its own key is a member, as in plain JS (`obj[sym]`); any other
					// symbol is not one, and the wrapper has no answer of its own for it. One the node inherits from a
					// prototype set on it, or one the value holds or inherits, is read below, as a member by any other key
					// is — the decision is the one the tag branch above took (`holdsSymbolMember`), run once (#2059).
					if (typeof prop === "symbol") {
						holdsSymbolMember ??=
							isModuleProxy(wrapperInternal.impl) ||
							wrapper.___hasOwnSymbolMember(prop) ||
							inheritsSymbol(wrapper, prop) ||
							wrapper.___symbolOnImpl(prop);
						if (!holdsSymbolMember) return undefined;
					}
					// A closed function node's own `length` and `name` are read from the shell that holds them, as a sealed or frozen
					// one already is: a definition of either lands there and reads back (#1634).
					if (
						(prop === "length" || prop === "name") &&
						!memberShadowsWrapperProp &&
						typeof target === "function" &&
						!Reflect.isExtensible(target)
					) {
						let closedKey = Reflect.getOwnPropertyDescriptor(target, prop);
						// A node closed with preventExtensions holds them configurable: a reload that swapped the function since
						// the node was closed refreshes them from the new one, as a seal or freeze cannot (#1634).
						if (
							closedKey !== undefined &&
							closedKey.configurable === true &&
							"value" in closedKey &&
							// A removed node's kept content is not written into its closed shell for an ungated reader: the
							// refresh is a live node's, and the shell keeps what it held when the node was closed.
							!retiredHostRead &&
							WeakMapMethods.get(CLOSED_SHELL_IMPL, target) !== wrapperInternal.impl
						) {
							WeakMapMethods.set(CLOSED_SHELL_IMPL, target, wrapperInternal.impl);
							const keysToRefresh = ["length", "name"];
							for (let at = 0; at < keysToRefresh.length; at++) {
								const key = keysToRefresh[at];
								const held = Reflect.getOwnPropertyDescriptor(target, key);
								if (held !== undefined && held.configurable === true && "value" in held && held.writable === false) {
									Reflect.defineProperty(target, key, { __proto__: null, ...held, value: shellValue(wrapper, key) });
								}
							}
							closedKey = Reflect.getOwnPropertyDescriptor(target, prop);
						}
						if (closedKey !== undefined && "value" in closedKey) return closedKey.value;
					}
					if (prop === "length" && !memberShadowsWrapperProp) {
						// Return actual function length from impl
						// A removed node answers 0 to an ungated reader, as the taken node did; the kept function's arity is
						// a kept read's, under the gate (the user ruling of 2026-12-28).
						if (retiredHostRead) return 0;
						const impl = wrapperInternal.impl;
						if (typeof impl === "function") {
							return impl.length;
						}
						if (impl && typeof impl === "object" && typeof impl.default === "function") {
							return impl.default.length;
						}
						return 0;
					}
					if (prop === "prototype" && !memberShadowsWrapperProp && !retiredHostRead) {
						// The impl function's own `prototype`, as the function itself reads it (so `instanceof`
						// against a callable wrapper tests the class's instances); a namespace has none.
						// The class's own prototype, which the module's instances report as theirs as well (#597).
						// It holds the class's methods and its `constructor`, so reading it is checked as a call of the node (#632).
						// A removed node's prototype is kept content: an ungated reader falls to the settled emptiness below.
						const impl = wrapperInternal.impl;
						const fnImpl = functionOf(impl);
						if (!fnImpl) return undefined;
						const prototype = fnImpl.prototype;
						enforceCodeMember(wrapper, prototype, kept);
						return prototypeForReader(wrapper, wrapper.___exposePrototype(prototype), "prototype");
					}
					if (prop === "name" && !memberShadowsWrapperProp) {
						// A class reached as an instance's `constructor` answers the name the class has, as on the plain instance (#667).
						if (hasOwn(wrapperInternal, "className")) return wrapperInternal.className;
						// Return name derived from API path, not the internal function name
						// This ensures consistency: api.logger should report as "logger", not "log"
						// apiPath is always set for valid wrappers; defensive false branch never taken.
						/* v8 ignore else */
						if (wrapperInternal.apiPath) {
							const pathParts = splitText(wrapperInternal.apiPath, ".");
							const lastPart = pathParts[pathParts.length - 1];
							// lastPart is always non-empty for valid paths; the false branch never falls through.
							/* v8 ignore else */
							if (lastPart) {
								return lastPart;
							}
						}
						// Fallback never reached since apiPath and lastPart are always truthy; || "unifiedWrapperProxy" is dead.
						/* v8 ignore next */
						return target.name || "unifiedWrapperProxy";
					}
					if (prop === "toString" && !memberShadowsWrapperProp) {
						// Return toString bound to the actual impl, not the proxy target
						// A `toString` the module defined on its function is its code, checked as a call of the node (#632).
						// A removed node's method is kept content: an ungated reader gets the taken node's answer, the
						// descriptive label (the ruling of 2026-12-28).
						const impl = wrapperInternal.impl;
						const fnImpl = retiredHostRead ? null : functionOf(impl);
						if (fnImpl) {
							const method = wrapper.___functionMember(fnImpl, prop);
							// A function given a prototype without one has none, as the plain function then has.
							if (typeof method !== "function") return method;
							enforceCodeMember(wrapper, method, kept);
							return FunctionMethods.bind(method, fnImpl);
						}
						// A loaded object node answers its `toString` as the object does, through the member read below (#630).
						if (retiredHostRead || impl === null || typeof impl !== "object") {
							// For non-callable wrappers, return a descriptive string
							if (typeof target === "function") {
								return FunctionMethods.bind(functionToString, target);
							}
							return () => `[UnifiedWrapper: ${wrapperInternal.apiPath}]`;
						}
					}
					if (prop === "valueOf" && !memberShadowsWrapperProp) {
						// A `valueOf` the module defined on its function is its code, bound to the impl and checked as a call of
						// the node (#632). The inherited one answers the node itself, as a value's own `valueOf()` answers the
						// value: called on a node it answers that node, and called detached the node it was read from, where
						// binding it to the impl handed out the raw function behind the node (#630).
						const impl = wrapperInternal.impl;
						// A removed node's method is kept content: an ungated reader gets the taken node's answer, the
						// inherited `valueOf` bound to the node (the ruling of 2026-12-28).
						const fnImpl = retiredHostRead ? null : functionOf(impl);
						if (fnImpl) {
							const method = wrapper.___functionMember(fnImpl, prop);
							const inherited = inheritedEngineMember(fnImpl, prop, method);
							if (inherited) return valueOfFor(wrapperInternal.proxy);
							if (typeof method !== "function") return method;
							enforceCodeMember(wrapper, method, kept);
							return FunctionMethods.bind(method, fnImpl);
						}
						// A loaded object node reads its `valueOf` through the member read below.
						if (retiredHostRead || impl === null || typeof impl !== "object")
							return FunctionMethods.bind(PrototypeFunctions.Object.valueOf, target);
					}
					if (prop === "toJSON" && !memberShadowsWrapperProp) {
						// Called by JSON.stringify / util.inspect / pretty-format during serialization.
						// Delegate to a user-defined impl.toJSON when present; otherwise serialize as the
						// faithful underlying data (reconstructed from the wrapper tree, arrays preserved) so
						// the wrapper is opaque to the outside — JSON.stringify(wrapper) yields the real value,
						// not undefined. (Array impls are handled by the array-delegation block above.)
						const impl = wrapperInternal.impl;
						// A function node's own `toJSON` (a static method of a class) is the module's code, checked as a call of
						// the node (#632).
						// What it gives is held to the rules at the node's path and each member's name, for whoever serializes it
						// and, through a view a module kept, for that module too (see capturedView).
						// A `toJSON` the node's content holds is a kept read's, under the gate (the ruling of 2026-12-28);
						// an ungated reader of a removed node serializes as the taken node did, at the serializer below.
						if (!retiredHostRead && impl && typeof impl.toJSON === "function") {
							const method = impl.toJSON;
							enforceCodeMember(wrapper, method, kept);
							const path = wrapperInternal.apiPath;
							const serializeOwn = (readers, ___node, keptAccess = kept, args = []) =>
								wrapper.___redactToJSONResult(Reflect.apply(method, impl, args), path, readers, keptAccess);
							const ownToJSON = (...args) => serializeOwn([undefined], null, kept, args);
							WeakMapMethods.set(SERIALIZERS, ownToJSON, serializeOwn);
							return ownToJSON;
						}
						// The snapshot for the given readers (`undefined` for whoever is reading now), read through `node`: a
						// module's kept node serializes for that module and for the module serializing it.
						const serialize = (readers, ___node, kept = null) => {
							// A removed node serializes as nothing for an ungated serialization (#1528): the content it keeps
							// answers to a kept read under the gate (the user ruling of 2026-12-28), as its listing does. The
							// answer is what the taken node's serialization gave, as `null`.
							if (wrapper.____slothletInternal.invalid && kept == null) return null;
							// A getter is read through its node as whoever serializes now; one that reader may not run is left out,
							// as a member the reader may not read is. A key the read ran a getter for is marked code for the view
							// over the data, so it is decided for the read of the member's path and the call of the node — as a
							// node read decides a getter, at the holder's own path.
							const codeKeys = [];
							const readMember = (holder, key) => {
								if (holder === wrapper) {
									const described = Reflect.getOwnPropertyDescriptor(wrapper, key);
									const impl = wrapperInternal.impl;
									const implDescribed =
										impl !== null && typeof impl === "object" && !util.types.isProxy(impl)
											? Reflect.getOwnPropertyDescriptor(impl, key)
											: undefined;
									// A member whose read runs code — a getter of its own — is decided before anything runs: the
									// read of its path and the call of the holder, as a node read decides a getter (see
									// `codeReadAllowed`). Refused, it is left out with nothing run; allowed, it is read with no
									// catch, so a refusal the getter's own read makes comes through as what it is.
									if (
										(described !== undefined && !("value" in described)) ||
										(implDescribed !== undefined && !("value" in implDescribed))
									) {
										if (!codeReadAllowed(wrapper, String(key), undefined, kept)) return { withheld: true };
										listPush(codeKeys, key);
										return { value: holder.___createProxy()[key] };
									}
									// A member that is the module's own Proxy is handed on whole: its kind is left unread and
									// none of its traps runs here, as the walk hands it to the view over the data (see
									// `resultMember`). An exact deny on its own path covers the path alone (#1994), so the
									// member goes into the data and the view decides its members by path, for whoever reads it.
									const rawMember = implDescribed !== undefined ? implDescribed.value : described?.value;
									if (rawMember !== null && typeof rawMember === "object" && moduleProxyMember(rawMember)) return { value: rawMember };
								}
								try {
									return { value: holder.___createProxy()[key] };
								} catch (error) {
									if (error?.code === "PERMISSION_DENIED") return { withheld: true };
									throw error;
								}
							};
							const data = UnifiedWrapper._extractFullImpl(wrapper, readMember);
							// _extractFullImpl re-adds reload-only metadata (____childFilePaths — absolute file
							// paths — for lazy folder leaves) that must never leak into serialization output.
							if (data && typeof data === "object") {
								delete data.____childFilePaths;
								delete data.____childFilePathsPreMaterialize;
								// The keys the getters ran for are the view's to decide for read and call, for whoever reads the
								// data it stands over.
								if (codeKeys.length !== 0)
									WeakMapMethods.set(
										WALK_SHAPES,
										data,
										moduleProxyShapeEntry(String(wrapperInternal.apiPath ?? ""), setFrom(codeKeys), wrapperInternal.impl)
									);
							}
							// The snapshot is rebuilt straight from the impl tree, so it bypasses the read
							// gate on getTrap. Strip leaves this caller may not read before handing it over.
							const viewed = resultViews(wrapper, data, wrapperInternal.apiPath, readers, kept);
							// The getters the rebuild ran were run as whoever serializes, and a member met again in the
							// serialization answers the view already built for it when nothing can be refused (#2418).
							// What is handed is the view: it decides member by member, for whoever reads it now.
							resultPreWalk(viewed);
							return viewed;
						};
						const toJSON = () => serialize([undefined], wrapperInternal.proxy);
						WeakMapMethods.set(SERIALIZERS, toJSON, serialize);
						WeakSetMethods.add(FRAMEWORK_SERIALIZERS, toJSON);
						return toJSON;
					}

					// A reference kept to a taken node answers through the wrapper's content under the read gate (the
					// user ruling of 2026-12-28); an ungated reader gets the settled emptiness (retiredHostRead, above).
					if (retiredHostRead) {
						return undefined;
					}

					if (
						wrapperInternal.mode === "lazy" &&
						!wrapperInternal.state.materialized &&
						!wrapperInternal.state.inFlight &&
						!reportWalkActive(wrapper.____slothlet)
					) {
						ownThen(wrapper.___materialize(), undefined, () => {});
					}

					// If lazy mode is materialized and property doesn't exist in ____impl, return undefined
					// CRITICAL: Check wrapper children BEFORE creating waiting proxy
					// In lazy mode with collisions, children may already be on wrapper (from file/folder merge)
					// Return these children directly instead of creating waiting proxy.
					// No reserved-name re-check here: every framework name either returned from its own handler
					// above or was filtered by `isInternalProp`, so anything still in flight is a module member.
					//
					// On a wrap-on-set LIVE VIEW (`deferChildAdopt`) an own property is only a cache of
					// `impl[prop]` (#495). Drop it when the underlying object has since moved on, so the read
					// below re-resolves from impl instead of serving a stale child: a cached child wrapper
					// fronting a value the key no longer holds, or a primitive live accessor whose key now holds
					// an object (the accessor would hand that object back raw, unwrapped).
					// A class-instance impl is a live view too (#590): its methods change its own fields.
					if (
						(wrapperInternal.deferChildAdopt || (!util.types.isProxy(wrapperInternal.impl) && isClassInstance(wrapperInternal.impl))) &&
						hasOwn(wrapper, prop) &&
						!runTreeHolds(wrapper, prop)
					) {
						const liveImpl = wrapperInternal.impl;
						// A walk taking the node's data looks into no module's own Proxy: its traps are the module's code.
						if (extract && liveImpl !== null && typeof liveImpl === "object" && util.types.isProxy(liveImpl)) return WALK_CODE;
						if (liveImpl !== null && (typeof liveImpl === "object" || typeof liveImpl === "function") && prop in liveImpl) {
							// A walk taking the node's data runs no accessor the node holds: it is the module's code, which the walk
							// leaves to the gated read the walk makes as its module.
							if (extract) {
								const walkDesc = Objects.getOwnPropertyDescriptor(wrapper, prop);
								if (walkDesc !== undefined && !("value" in walkDesc)) return WALK_CODE;
							}
							const cachedDesc = Objects.getOwnPropertyDescriptor(wrapper, prop);
							// Read as the module's own read of it (#597): a getter on the impl is the module's code.
							const current = wrapper.___readImplMember(prop);
							const stale =
								typeof cachedDesc.get === "function"
									? current !== null && (typeof current === "object" || typeof current === "function")
									: cachedDesc.value !== current && resolveWrapper(cachedDesc.value)?.____slothletInternal.impl !== current;
							if (stale) delete wrapper[prop];
						}
					}
					if (hasOwn(wrapper, prop)) {
						// CRITICAL: In replace mode, check if property should exist at all
						if (wrapperInternal.state.collisionMode === "replace" && (prop === "power" || prop === "add")) {
							this.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_GET_CACHED_REPLACE",
								apiPath: wrapper.apiPath,
								prop: String(prop),
								collisionMode: wrapperInternal.state.collisionMode,
								wrapperKeys: ArrayMethods.join(
									filterList(Objects.keys(wrapper), (k) => !isFrameworkReservedKey(k)),
									", "
								)
							});
						}
						this.____slothlet.debug("wrapper", {
							key: "DEBUG_MODE_GET_CACHED",
							apiPath: wrapperInternal.apiPath,
							prop: String(prop),
							materialized: wrapperInternal.state.materialized,
							hasImpl: wrapperInternal.impl !== null
						});
						// A read handed a receiver of its own (#1278) answers an own accessor through its getter run on
						// that receiver, as the language answers the same read of a plain object: the member lives on the
						// wrapper, the read was made on the receiver.
						const cachedDesc = Objects.getOwnPropertyDescriptor(wrapper, prop);
						// A walk taking the node's data runs no accessor the node holds: it is the module's code, which the walk
						// leaves to the gated read it makes as its module, and the view decides the key for each reader.
						if (extract && cachedDesc !== undefined && typeof cachedDesc.get === "function") return WALK_CODE;
						const replaced = replacedAccessor(wrapper, prop, cachedDesc);
						const cached =
							receiverIsForeign(wrapper, ____receiver) && cachedDesc !== undefined && typeof cachedDesc.get === "function"
								? FunctionMethods.call(cachedDesc.get, ____receiver)
								: replaced !== null
									? typeof replaced.get === "function"
										? wrapper.___runAccessor(replaced.get, wrapper.____slothletInternal.proxy ?? wrapper, [], false)
										: undefined
									: wrapper[prop];
						// If it's a wrapper (proxy) with a primitive impl, return the unwrapped value
						// This ensures live runtime gets the actual value, not the wrapper object
						const _cachedWrapper = resolveWrapper(cached);
						// A node holding a primitive, or a file's null or undefined (#792), answers the value itself.
						if (_cachedWrapper && _cachedWrapper.___holdsValue()) {
							const cachedValue = _cachedWrapper.___heldValue();
							enforceReadGate(wrapper, prop, cachedValue, kept, access, extract);
							return cachedValue;
						}
						// If cached is a wrapper (proxy) in lazy mode that needs materialization, trigger it — never inside a
						// `slothlet.node()` path resolution: its reads start no load (#1533).
						if (_cachedWrapper) {
							const cachedWrapper = _cachedWrapper;
							if (
								cachedWrapper.____slothletInternal.mode === "lazy" &&
								!cachedWrapper.____slothletInternal.state.materialized &&
								!cachedWrapper.____slothletInternal.state.inFlight &&
								!reportWalkActive(cachedWrapper.____slothlet)
							) {
								// Fire-and-forget — rejection suppressed to avoid unhandled-rejection event.
								/* v8 ignore next */
								ownThen(cachedWrapper.___materialize(), undefined, () => {});
							}
						}
						// For objects and functions, return the proxy as-is.
						// A raw cached built-in (Buffer/Map/Date/…) is gated; child wrappers are not.
						enforceReadGate(wrapper, prop, cached, kept, access, extract);
						// A raw cached built-in (Buffer/Map/Date/…) is gated; child wrappers are not. Built-in data is
						// handed out per the reader's write standing at its path (#2367).
						return dataKind(cached) !== null ? dataHandout(wrapper, prop, cached, access) : cached;
					}

					// CRITICAL: Check if ____impl is already set (matches v2's state.materialized check)
					// This allows synchronous property access even during materialization
					// Must check BEFORE inFlight to handle synchronous setter pattern
					// Note: ____impl is initialized to null, so check for non-null explicitly
					if (wrapperInternal.impl !== null && wrapperInternal.impl !== undefined) {
						// If ____impl is a custom Proxy, delegate property access directly to it
						// Custom proxies handle their own property access logic (array indices, computed properties, etc.)
						if (!arrayElement && typeof wrapperInternal.impl === "object" && util.types.isProxy(wrapperInternal.impl)) {
							// A walk taking the node's data looks into no module's own Proxy: its traps are the module's code,
							// which the walk leaves to the gated read it makes as its module, and the view decides each key by path.
							if (extract) return WALK_CODE;
							// A module's own Proxy answers as that module, whoever reads it (#597). What it hands out is not a node of its
							// own, so the module's code among it — a method of a class instance behind a composition layer — is checked
							// as a call of the node before it is handed out (#632).
							const proxied = wrapper.___readImplMember(prop);
							// A function the file exports beside a built-in data default (a `Map`, a `Date`) is held by the layer
							// itself, and is a node as it is beside a plain-object default (#980). What the layer forwards to the
							// value under it (the `Map`'s own `get`) stays as it is, below.
							if (
								typeof proxied === "function" &&
								isCompositionLayer(wrapperInternal.impl) &&
								!layerForwards(wrapperInternal.impl, prop) &&
								resolveWrapper(proxied) === null
							) {
								const named = wrapper.___createChildWrapper(prop, proxied, null, wrapperInternal.deferChildAdopt);
								if (named) {
									Objects.defineProperty(wrapper, prop, {
										__proto__: null,
										value: named,
										writable: false,
										enumerable: true,
										configurable: true
									});
									return named;
								}
							}
							// The instance the layer's value is (#1579): a member of it that the layer forwards to it answers
							// with the node the read was made on when the instance comes back — the same answer the cycle
							// check gives a read at a node without a layer (see `nodeInCycle`) — never the raw instance,
							// which is what a sibling export of it hands. Only a member of the instance's own: a named export
							// the layer holds is the branch above's to decide, and hands the instance as the instance.
							if (isCompositionLayer(wrapperInternal.impl) && layerForwards(wrapperInternal.impl, prop) && isClassInstance(proxied)) {
								const cycle = nodeInCycle(wrapper, proxied);
								if (cycle !== null) return cycle.___createProxy();
							}
							// A method of that instance — one its class or a class it extends gives it, or one it holds of its
							// own — is a node of its own, as it is on a node with no layer: its calls run as the node's, so an
							// instance it returns comes back as the node the method was read from (#1448). The node holds the
							// method itself, not the layer's copy bound to the instance, so a call steered onto another receiver
							// (`.call(o)`, `.bind(o)`, a bare call of the method taken off the node) runs on that receiver, as in
							// plain JS; a call on the node runs on the instance (see {@link layerReceiver}).
							if (
								typeof proxied === "function" &&
								isCompositionLayer(wrapperInternal.impl) &&
								layerForwards(wrapperInternal.impl, prop) &&
								layerMethodOriginal(proxied) !== undefined
							) {
								const underlying = layerUnderlying(wrapperInternal.impl);
								// A method a class Node ships gives it (an emitter's `on`, `listenerCount`) is one too, as it is on
								// the same instance alone in its file: a call of it is checked as a call of the node, and `on`
								// hands back the node. A member `Object.prototype` gives every object, and a built-in data
								// object's own members (a `Map`'s `get`), stay as the layer hands them, as they do with no layer.
								if (isClassInstance(underlying) && !holdsDataKind(underlying) && !inheritedEngineMember(underlying, prop, proxied)) {
									const held = inheritedMemberNode(wrapper, prop, proxied);
									if (held !== undefined) return held;
									const method = wrapper.___createChildWrapper(prop, layerMethodOriginal(proxied), null, wrapperInternal.deferChildAdopt);
									if (method) {
										// The method's code is the folder's own module's (#1480): the calls the method makes run as the
										// folder's node, never as this node's — the identity the executing call answers as names the
										// holder, and the definer's ranges hold no range for the node (a frame of its file places on
										// the holder). The node holds the method only so the call's checks and the receiver steer as
										// the node's (see {@link layerReceiver}).
										resolveWrapper(method).____slothletInternal.holderNode = wrapper;
										return keepInheritedMemberNode(wrapper, prop, proxied, method);
									}
								}
							}
							// A layer hands a method of the value under it out bound to that value: the method is what decides, so
							// a built-in's (a Map's `get`) is the language's, not the module's.
							enforceCodeMember(wrapper, layerMethodOriginal(proxied) ?? proxied, kept);
							wrapper.___checkpointCodeHandout(proxied);
							// A member the module's own Proxy does not have is not gated: a lazy read, which the view does not gate, is.
							if (proxied !== undefined && wrapperInternal.mode === "lazy")
								enforceModuleReadGate(wrapper, prop, proxied, kept, access, extract);
							return proxied;
						}

						// For regular objects/functions, check wrapper children or ____impl properties
						// (reserved names never reach here — see `isInternalProp` above)
						if (hasOwn(wrapper, prop)) {
							if (prop === "power" || prop === "add") {
								this.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_GET_PROXYGET_ACCESSING",
									prop,
									wrapperId: wrapperInternal.id,
									apiPath: wrapper.apiPath,
									collisionMode: wrapperInternal.state.collisionMode || "none"
								});
								this.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_GET_PROXYGET_FOUND",
									wrapperKeys: ArrayMethods.join(
										filterList(Objects.keys(wrapper), (k) => !isFrameworkReservedKey(k)),
										", "
									)
								});
							}
							// A read handed a receiver of its own (#1278) answers an own accessor through its getter run on
							// that receiver, as the language answers the same read of a plain object: the member lives on
							// the wrapper, the read was made on the receiver.
							const cachedDesc2 = Objects.getOwnPropertyDescriptor(wrapper, prop);
							if (extract && cachedDesc2 !== undefined && typeof cachedDesc2.get === "function") return WALK_CODE;
							const replaced2 = replacedAccessor(wrapper, prop, cachedDesc2);
							const cached =
								receiverIsForeign(wrapper, ____receiver) && cachedDesc2 !== undefined && typeof cachedDesc2.get === "function"
									? FunctionMethods.call(cachedDesc2.get, ____receiver)
									: replaced2 !== null
										? typeof replaced2.get === "function"
											? wrapper.___runAccessor(replaced2.get, wrapper.____slothletInternal.proxy ?? wrapper, [], false)
											: undefined
										: wrapper[prop];
							// If cached is a wrapper (proxy) in lazy mode that needs materialization, trigger it — never inside a
							// `slothlet.node()` path resolution: its reads start no load (#1533).
							const _cachedWrapper4 = resolveWrapper(cached);
							if (_cachedWrapper4) {
								const cachedWrapper = _cachedWrapper4;
								if (
									cachedWrapper.____slothletInternal.mode === "lazy" &&
									!cachedWrapper.____slothletInternal.state.materialized &&
									!cachedWrapper.____slothletInternal.state.inFlight &&
									!reportWalkActive(cachedWrapper.____slothlet)
								) {
									ownThen(cachedWrapper.___materialize(), undefined, () => {});
								}
							}
							enforceReadGate(wrapper, prop, cached, kept, access, extract);
							// Built-in data is handed out per the reader's write standing at its path (#2367).
							return dataKind(cached) !== null ? dataHandout(wrapper, prop, cached, access) : cached;
						}
					}

					// If lazy mode is materialized and property doesn't exist in wrapper or ____impl, return undefined
					// This prevents creating waiting proxies for properties that were deleted.
					// Only framework-reserved keys bypass this check (they're handled elsewhere in getTrap).
					const isInternalProp2 = typeof prop === "string" && SetMethods.has(UnifiedWrapper.INTERNAL_KEYS, prop);
					if (
						wrapperInternal.mode === "lazy" &&
						wrapperInternal.state.materialized &&
						!isInternalProp2 &&
						!hasOwn(wrapper, prop) &&
						// A loaded namespace whose members live on the wrapper alone holds no impl: a remove that restored an
						// overwritten namespace leaves it so. It holds nothing else, so it waits for nothing.
						((wrapperInternal.impl === null && !wrapperInternal.state.inFlight) ||
							(wrapperInternal.impl &&
								// A Proxy answers reads through its get trap, which can serve members its `in` check does not
								// report; the read below asks it, as eager does (#585 review).
								!util.types.isProxy(wrapperInternal.impl) &&
								!wrapper.___implHas(wrapperInternal.impl, prop))) &&
						wrapper.___moduleInheritance(prop) === null
					) {
						return undefined;
					}

					if (wrapperInternal.mode === "lazy" && !wrapperInternal.invalid && (wrapperInternal.state.inFlight || !wrapperInternal.impl)) {
						// A retired wrapper never waits: its load can never happen (#1539), and with its content kept it
						// answers below from what it holds rather than standing as an unsettled proxy.
						// Trigger materialization if not started yet
						// This ensures lazy wrappers start loading when their properties are accessed.
						// Tests always reach this block via inFlight=true; the !inFlight sub-condition is
						// only reachable inside a `slothlet.node()` path resolution, whose reads start no
						// load (#1533), so ___materialize() is never called from this path.
						/* v8 ignore if */
						if (!wrapperInternal.state.materialized && !wrapperInternal.state.inFlight && !reportWalkActive(wrapper.____slothlet)) {
							ownThen(wrapper.___materialize(), undefined, () => {});
						}

						this.____slothlet.debug("wrapper", {
							key: "DEBUG_MODE_LAZY_GET_CREATE_WAITING_PROXY",
							prop: String(prop),
							// collisionMode is always set on lazily-materialized wrappers; the || "none" fallback is never reached.
							/* v8 ignore next */
							collisionMode: wrapperInternal.state.collisionMode || "none",
							apiPath: wrapperInternal.apiPath
						});

						// If ____impl is already set and is a custom proxy, delegate even during inFlight.
						if (wrapperInternal.impl && typeof wrapperInternal.impl === "object" && util.types.isProxy(wrapperInternal.impl)) {
							// A walk taking the node's data looks into no module's own Proxy: its traps are the module's code,
							// so the marker comes before the read, and no trap of it runs for the walk.
							if (extract) return WALK_CODE;
							const proxied = wrapper.___readImplMember(prop);
							// A member the module's own Proxy does not have is not gated: a lazy read, which the view does not gate, is.
							if (proxied !== undefined && wrapperInternal.mode === "lazy")
								enforceModuleReadGate(wrapper, prop, proxied, kept, access, extract);
							return proxied;
						}
						return wrapper.___createWaitingProxy([prop]);
					}

					// If ____impl is a custom Proxy, delegate property access directly to it. A proxy over an array is
					// an array member, whose member was read above and is wrapped and gated like any other.
					if (
						!arrayElement &&
						wrapperInternal.impl &&
						typeof wrapperInternal.impl === "object" &&
						util.types.isProxy(wrapperInternal.impl)
					) {
						// Return the value directly - don't wrap it
						// This preserves custom proxy behavior for array access, computed properties, etc.
						// A module's own Proxy answers as that module, whoever reads it (#597). A walk taking the
						// node's data looks into no module's own Proxy: its traps are the module's code.
						if (extract) return WALK_CODE;
						return wrapper.___readImplMember(prop);
					}

					// Check if the property exists on impl before caching
					// This handles property descriptors (getters) correctly
					// impl is always set when this get trap is reached; the : undefined fallback is never taken.
					// An array member's value was read once already, by the array block above.
					/* v8 ignore next */
					// An accessor the impl holds that adoption did not put on the wrapper — one on an object assigned through
					// the api, or inherited — runs as the module the node belongs to, never as whoever reads it (#597).
					// The receiver the read was made on rides along: an object that inherits from the node reading a member
					// of it runs the accessor with itself as `this`, as plain JS does (#1278).
					let value = arrayElement
						? arrayElement.value
						: wrapperInternal.impl
							? wrapper.___readImplMember(prop, ____receiver, extract)
							: undefined;
					// A member the node inherits from its own prototype, or the module's object inherits from its, stays inherited:
					// read as a member of the node is, and never kept as one of the node's own (#913).
					const inheritedImpl = wrapperInternal.impl;
					const isInherited =
						value !== undefined &&
						!arrayElement &&
						(wrapper.___nodeInherits(prop) !== undefined ||
							(inheritedImpl !== null && typeof inheritedImpl === "object" && !hasOwn(inheritedImpl, prop) && !hasOwn(target, prop)));

					// Fallback: value lives directly on the proxy target rather than on impl.
					// Reached only when impl doesn't have the key but target does (e.g., a property
					// set directly on the wrapper object before the proxy was created).
					if (value === undefined && Objects.hasOwn(target, prop)) {
						value = target[prop];
					}

					if (value === undefined) {
						return undefined;
					}

					// Read-level permission gating: enforce before any terminal value is
					// returned below. No-op for child namespace/callable wrappers.
					enforceReadGate(wrapper, prop, value, kept, access, extract);

					// Return primitives directly without wrapping
					// Primitives: string, number, boolean, bigint, symbol, null
					const valueType = typeof value;
					if (
						value === null ||
						valueType === "string" ||
						valueType === "number" ||
						valueType === "boolean" ||
						valueType === "bigint" ||
						valueType === "symbol"
					) {
						// A getter that answered a node before and answers a primitive now no longer decides the path below it (#1469).
						forgetAnswerNode(wrapper, prop);
						return value;
					}

					// Return built-in objects that require proper 'this' binding directly without wrapping.
					// an error value are handed out per the reader's write standing at its path (#2367), as `self` hands them.
					// A walk takes a module's own Proxy as the reference it is: no trap of it runs while the walk builds,
					// and the view over what the walk builds decides each of its keys by path before Get runs. This decides
					// alone, with reason: it is the walk's take, made before any view exists — the reader's hand-out is the
					// view over the shape, which `handedAsItself` routes (see membrane), not this value.
					if (extract && typeof value === "object" && util.types.isProxy(value)) return value;
					if (dataKind(value) !== null || isErrorValue(value)) {
						forgetAnswerNode(wrapper, prop);
						return dataHandout(wrapper, prop, value, access);
					}

					// Return custom Proxy objects directly without wrapping
					// Custom proxies (like LGTVControllers) need direct access for array indices and special get traps
					// Wrapping them breaks array access patterns like proxy[0]
					// A Proxy a function node holds as a member of its function is the module's code like any other such member, and
					// is checked as a call of the node before it is handed out (#632).
					if (value && typeof value === "object" && util.types.isProxy(value)) {
						if (!extract) enforceCodeMember(wrapper, value, kept);
						return value;
					}

					if (value && (typeof value === "object" || typeof value === "function") && resolveWrapper(value) !== null) {
						return value;
					}

					// A callable leaf's built-in function surface — inherited Function.prototype/Object.prototype
					// members (apply, call, bind, constructor, …) and the non-enumerable own `prototype` slot — are
					// the function's OWN properties, not child endpoints. Return them directly: wrapping one
					// registered a phantom child and flipped the leaf's record from function to namespace on a mere
					// read (#304). Only a user-added ENUMERABLE own property of the impl materializes as a child.
					// Such a member holding the module's code — a static method, a member defined on the function — is handed out
					// as it is, so reading it is checked as a call of the node (#632).
					// A member inherited from the engine runs on the node, as on the plain value (#630).
					const currentImpl = wrapperInternal.impl;
					if (
						typeof currentImpl === "function" &&
						!FunctionMethods.call(PrototypeFunctions.Object.propertyIsEnumerable, currentImpl, prop)
					) {
						const inherited = inheritedEngineMember(currentImpl, prop, value);
						if (inherited) return inherited.value;
						// A member inherited from a prototype given to the node is no part of the module's function: it is read as
						// a member of the node is, below.
						if (!isInherited || !prototypeGiven(wrapper)) {
							if (!extract) enforceCodeMember(wrapper, value, kept);
							return value;
						}
					}
					// The same holds for an object node: a member it inherits from the engine (`hasOwnProperty`,
					// `__lookupGetter__`, `valueOf`, … from `Object.prototype`) is the object's own surface, not a child
					// endpoint. Wrapping one listed it among the node's keys and gave it an api path, where a `__`-prefixed
					// name read as a module-private export and was denied with permissions on (#630). A member of a class
					// the module wrote is still the module's, and stays a child.
					// An array's element is its own member, read from the array above: never one it inherits from the engine.
					if (currentImpl !== null && typeof currentImpl === "object" && arrayElement === null) {
						const inherited = inheritedEngineMember(currentImpl, prop, value);
						if (inherited) return inherited.value;
						// A built-in data object keeps what it holds out of its own listing as plain JavaScript does: a member it holds
						// non-enumerable (an error's `cause`, an aggregate error's `errors`) is read from it as data, not made a child
						// node, which `Object.keys()` would then list.
						if (
							holdsDataKind(currentImpl) &&
							hasOwn(currentImpl, prop) &&
							!FunctionMethods.call(PrototypeFunctions.Object.propertyIsEnumerable, currentImpl, prop)
						) {
							if (!extract) enforceCodeMember(wrapper, value, kept);
							return value;
						}
					}

					// A function member that is this node's own function, or an ancestor's, is that node, as in plain JS: it closes
					// the cycle where a new node below would open another level on every read.
					const cycle = nodeInCycle(wrapper, value);
					if (cycle !== null) return cycle.___createProxy();

					// An inherited member read before with the same value is the node made for it then (#913).
					if (isInherited) {
						const held = inheritedMemberNode(wrapper, prop, value);
						if (held !== undefined) return held;
					}

					// Whether the member is an accessor of the impl's own, told from its description. A module's own Proxy (one over an
					// array reaches here for an element) answers a member through its get trap, which has run: it holds no getter of
					// its own here, and asking it for the member's description would run one more of its traps than plain JS does.
					const ownGetter =
						!isInherited &&
						currentImpl !== null &&
						(typeof currentImpl === "object" || typeof currentImpl === "function") &&
						!util.types.isProxy(currentImpl) &&
						typeof Objects.getOwnPropertyDescriptor(currentImpl, prop)?.get === "function";
					// What the module's own getter answered is the node standing for it at the getter's path (#1469): the same
					// answer read again is the same node, as the same object stored as data is, and a new answer is a new node.
					if (ownGetter && typeof prop === "string") {
						const answered = answerNode(wrapper, prop, value);
						if (answered !== null) return answered;
					}
					// Propagate lazy adoption so a wrap-on-set subtree stays lazy on deep access (#329).
					const wrapped = wrapper.___createChildWrapper(prop, value, null, wrapperInternal.deferChildAdopt);
					// A value a getter returned is not cached: the getter runs again on the next read, as it would in
					// plain JavaScript, so a member it reads stays live (#590).
					if (wrapped && isInherited) {
						// One an accessor up the chain answered stands at the getter's path as a getter's own answer does (#1469).
						noteAnswerNode(wrapper, prop, wrapped);
						return keepInheritedMemberNode(wrapper, prop, value, wrapped);
					}
					if (wrapped && ownGetter) {
						// The node stands at the getter's path for what it answered: a rule naming the path covers what it holds, as
						// one naming a data member's node does (#1469).
						noteAnswerNode(wrapper, prop, wrapped);
						return wrapped;
					}
					// Any other member read from the impl (an element of an array: one a module's Proxy answers, or one the module
					// put on its own array after the node was built) is kept on the wrapper as its child, so the next read finds it.
					if (wrapped) {
						Objects.defineProperty(wrapper, prop, {
							__proto__: null,
							value: wrapped,
							writable: false,
							enumerable: true,
							configurable: true
						});
						return wrapped;
					}
					// ___createChildWrapper declines only an opaque built-in, filtered above, or a value on a cycle its guard is
					// walking, and this read hands it a fresh guard: unreachable.
					/* v8 ignore next */
					return value;
				};
				/**
				 * Read a member of the node's data for a walk inside a run: the node's own read with its gate skipped and
				 * none of the module's code run (see {@link getTrapFor}'s `extract`). A getter the node holds, a trap of a
				 * module's own Proxy anywhere on the way, and an accessor the node inherits answer the walk's WALK_CODE
				 * marker, which the walk reads through the gated read of the module making the walk instead; what the walk
				 * builds, a view decides for each reader.
				 * @param {string|symbol} prop - The member read.
				 * @returns {*} The member's value, or WALK_CODE where reading it would run the module's code.
				 * @private
				 */
				const extractMember = (prop) => {
					const wrapperInternal = wrapper.____slothletInternal;
					const target = proxyTarget;
					// A node of a run's own tree that took a prototype of its own inherits through it what it does not hold
					// itself, as the read trap does (see `getTrap`): by descriptors, with no code run.
					const runPrototype = wrapperInternal.runPrototype;
					if (
						runPrototype !== undefined &&
						Reflect.isExtensible(target) &&
						Reflect.getOwnPropertyDescriptor(wrapperInternal.proxy, prop) === undefined
					) {
						if (runPrototype.prototype === null) return undefined;
						return extractChainRead(runPrototype.prototype, prop);
					}
					return getTrapFor(null, target, prop, wrapperInternal.proxy, null, true);
				};
				WeakMapMethods.set(EXTRACT_MEMBERS, wrapper, extractMember);

				/**
				 * @private
				 * @param {Object} target - Proxy target
				 * @param {Object} thisArg - Call receiver
				 * @param {Array} args - Call arguments
				 * @param {boolean} [___gatePassed=false] - Set only by the re-entry after a deferred permission gate.
				 * @param {{store: object|null, identity: object}|null} [___gateEntry=null] - That gate's resolved identity.
				 * @returns {unknown} Call result
				 *
				 * @description
				 * Invokes the underlying impl with context binding when callable.
				 * Integrates hook execution (before/after/always/error) synchronously.
				 * Follows V2 pattern: hooks execute synchronously, async handling via Promise.then().
				 */
				const applyTrap = (target, thisArg, args, ___gatePassed = false, ___gateEntry = null) => {
					// A deferred call's settlement, handed its chain end's own trap through the invocation (see
					// `___takeResultSink`): taken once, at entry, before hooks and before the leaf runs, so a nested call of
					// the same node made from either cannot take it; the first apply trap the invocation reaches clears the
					// hand whether or not it is this node's, and a construct's invocation never made one.
					const ___sink = wrapper.___takeResultSink(wrapper);
					// The wrapper's internal record, read once for this call: the wrapper holds the same record for its whole life.
					const wrapperInternal = wrapper.____slothletInternal;
					// Whether the call may leave a module's own exported object changed (#757): the structure version the
					// host's fronts cache by is bumped when the call settles or throws (see `pathPlace` in run).
					const frontsBump = wrapper.___frontsDirty();
					// An identity handed over for this call (see applyWithEntry) is taken once, as the trap starts, before
					// any code this call runs. One handed for another node's call is dropped: it reaches no call made later.
					let ___handed = null;
					if (rulesShared.handedEntry !== null) {
						if (rulesShared.handedEntry.wrapper === wrapper) ___handed = rulesShared.handedEntry.entry;
						rulesShared.handedEntry = null;
					}
					// A node a module kept, calling through this one, says who it calls for: taken first, before any code this
					// call runs (`this`, its arguments) could take it, and handed to this call's own gate (#661).
					const kept = takeCapturedAccess(wrapper);
					if (wrapperInternal.invalid) {
						// apiPath is always set on constructed wrappers; the || "api" fallback is never reached.
						/* v8 ignore next */
						throw new TypeError(`${wrapperInternal.apiPath || "api"} is invalidated`);
					}
					// What another module or the host passes in reaches this one through the class prototype guard, so what this
					// module stores into it reaches the caller the same way. Done first, on the arguments as the caller holds them.
					if (!___gatePassed) {
						const asHanded = args;
						args = crossArguments(wrapper, args);
						// A function or Proxy this module handed out comes back to it as itself (#597), and so does an instance of its
						// own class the async runtime wrapped (#328).
						args = wrapper.___ownInstances(wrapper.___ownArguments(args));
						// The arguments as the caller handed them, for what it gets back of them as its own (#1026).
						noteHandedArguments(args, asHanded);
					}

					// Ordinary JS call semantics (`obj.method()`) pass the *proxy* obj was read through as
					// `this` — but a native method whose behavior depends on internal slots tied to exact
					// object identity (e.g. a `net.Socket`'s stream internals) breaks when it receives the
					// wrapper proxy instead of the real object (#340). Substitute the real underlying impl
					// whenever the call-site `this` resolves to one of OUR OWN wrappers WITHIN a wrap-on-set
					// GRAFTED subtree (`deferChildAdopt`), OR whose impl is an EventEmitter-derived value
					// regardless of mount path (api.add() included — ___adoptImplChildren now bails on such
					// an impl unconditionally, so it is never depleted the way an ordinary wrapper's impl is).
					// NOT applied to an ordinary (non-deferred, non-EventEmitter) wrapper — because
					// ___adoptImplChildren DEPLETES an ordinary wrapper's impl (adopted children are moved
					// onto the wrapper itself and deleted from impl); substituting that depleted impl as
					// `this` broke a plain method reading a SIBLING property via `this.xxx` (e.g. an array
					// element's `run() { return this.id; }` started reading `undefined` — `id` had already
					// been adopted off `impl` onto the wrapper). Within a deferred subtree, or for an
					// EventEmitter-derived impl, impl is never depleted, so the substitution is exactly the
					// real, complete object. A class instance is never depleted either (#589), and its methods
					// read and write the instance's own state through `this`, so it gets the instance too (#590).
					// An ordinary `thisArg`, or one not one of our wrappers, passes through unchanged.
					// A receiver this module handed out as a stand-in (an instance of its own class another of its methods returned)
					// comes back to it as itself, as its arguments do just above, so a method of its own runs on its own object
					// and reads the object's `#private` names (#1751). A node or a view of one is left to liveReceiver.
					const handedReceiver =
						thisArg !== null &&
						typeof thisArg === "object" &&
						resolveWrapper(thisArg) === null &&
						!WeakMapMethods.has(SELF_VIEW_NODES, thisArg)
							? wrapper.___ownInstances(wrapper.___ownArguments([thisArg]))[0]
							: thisArg;
					const effectiveThisArg = liveReceiver(handedReceiver, wrapper);
					// A node of the instance the method runs on, handed to it as an argument, is the instance itself, as it is in plain
					// JS: the method reads its `#private` fields off it.
					if (effectiveThisArg !== thisArg) args = instanceForOwnNode(args, effectiveThisArg, wrapper.____slothlet, kept);

					// Permission enforcement: check before hooks or function execution.
					// Only applies to inter-module calls (caller context exists); external calls
					// from user code (no caller in ALS context) are exempt. Shared with constructTrap.
					// args are threaded so function conditions can gate on the call's own arguments (#455).
					// #459: when a matching rule requires a principal that is not current for this identity, the gate
					// defers — this call alone resolves the stale principals, is enforced against the gate inputs
					// captured before the resolve, then re-enters with the gate already passed. Every other call stays
					// on the synchronous path. `___gatePassed` is only ever set by that re-entry (the Proxy invokes this
					// trap with three arguments).
					// The identity the gate resolved is what the call is entered with (see enforcePermission), carried
					// across a deferred gate too.
					const ___entry = ___gatePassed ? ___gateEntry : {};
					if (!___gatePassed) {
						const ___principalGate = enforcePermission(wrapper, args, true, kept, ___entry, ___handed, thisArg);
						if (___principalGate) {
							return wrapper.___runAfterPrincipalGate(___principalGate, () => applyTrap(target, thisArg, args, true, ___entry));
						}
					}
					const ___entryIdentity = ___entry?.identity ? ___entry : null;

					// Get hook manager if available
					const hookManager = wrapper.____slothlet.handlers?.hookManager;
					// Early exit if hooks disabled globally or this is a hook API function
					const hasHooks = hookManager && hookManager.enabled && !StringMethods.startsWith(wrapperInternal.apiPath, "slothlet.hook");
					// A deferred call's settlement the trap took at entry: when the trap has no derive of its own to settle it
					// (no hooks, no fronts bump, no suppression — the early-exit shape), it threads the hand to the call's
					// own derive through `runInContext`, which settles the queued promise and fulfils with a symbol
					// (#1254). With hooks the trap's own derive settles it, as the pinned job the caller's read sees.
					const ___threadSink =
						___sink !== null &&
						!hasHooks &&
						!frontsBump &&
						wrapper.____slothlet.config?.hook?.errors !== "suppress" &&
						// The live runtime's brand: its derive is the one the early exit leaves the hand for. The async
						// runtime's derive resolves the call's promise with the value as eager's does, and the trap's own
						// derive settles the queued promise there — taking the hand in the derive would read once less
						// than eager (#1254).
						typeof wrapper.____slothlet.contextManager?.ownsResult === "function";

					// Get api (bound API) and ctx (user context) for hooks
					const api = wrapper.____slothlet.boundApi;
					const ctx = wrapper.____slothlet.config?.context || {};

					// Per-call dispatch strategy (#253): when any matching before/after handler is
					// asynchronous, the whole call runs an asynchronous pipeline — before-chain awaited,
					// target invoked, after-chain awaited — instead of refusing (before) or leaking a
					// pending Promise (after). Derived from the registration state per call and cached
					// behind the hook registry epoch, so removing the async hook returns the path to the
					// synchronous fast path below. Observers (always/error) never force promotion.
					if (hasHooks) {
						const ___strategy = hookManager.getDispatchStrategy(wrapperInternal.apiPath);
						// Around hooks (#496) wrap the whole before → function → after pipeline, with the
						// always/error observers outside them — a different shape from the paths below, so a
						// call that has any runs its own pipeline. A path with none never gets past this flag.
						if (___strategy.hasAround) {
							const ___arounds = hookManager.getHooksForPath("around", wrapperInternal.apiPath);
							// The permission filter can leave this caller with no around hooks at all; the call
							// then takes the ordinary pipeline (still promoted below when an async around is
							// registered for the path — promotion is a property of the path, not the caller).
							if (___arounds.length > 0) {
								return runAroundPipeline(wrapper, hookManager, ___arounds, ___strategy, effectiveThisArg, args, api, ctx, ___entryIdentity);
							}
						}
						if (___strategy.asyncBefore || ___strategy.asyncAfter || ___strategy.asyncAround) {
							const ___path = wrapperInternal.apiPath;
							const ___leafIsAsync =
								util.types.isAsyncFunction(wrapperInternal.impl) || util.types.isAsyncFunction(wrapperInternal.impl?.default);
							// The pipeline's promise is joined to the class of the call's own promise once the call has returned it, so it
							// counts as handled whenever that promise does (#745).
							const ___promotedCell = { outer: undefined };
							const ___promotedRun = (async () => {
								// Before-chain: same protocol as the sync path, thenables awaited.
								let beforeResult;
								try {
									beforeResult = await hookManager.executeBeforeHooksAsync(___path, args, api, ctx);
								} catch (error) {
									// The before-chain itself already ran the error hooks and already honoured
									// suppressErrors (it short-circuits instead of throwing when set), so reaching
									// here means the refusal really does propagate. What the sync path additionally
									// guarantees — from its `finally` — is that `always` observers still fire when a
									// before hook refuses. Promotion is invisible to the caller, so it must not
									// decide whether those observers run: without this, a failing before hook would
									// notify `always` only when no OTHER handler happened to be async.
									hookManager.executeAlwaysHooks(___path, args, undefined, true, [unwrapError(error)], api, ctx);
									throw error;
								}
								args = beforeResult.args;
								if (beforeResult.shortCircuit) {
									// A short-circuit resolves through the promoted pipeline — the target is never
									// invoked, and always hooks still observe the final value.
									hookManager.executeAlwaysHooks(___path, args, beforeResult.value, false, [], api, ctx);
									return beforeResult.value;
								}

								// Materialize if needed (lazy mode) — awaiting here replaces the sync path's
								// polling promise, since this pipeline may await freely.
								if (wrapperInternal.mode === "lazy" && !wrapperInternal.state.materialized) {
									await wrapper.___materialize();
								}

								const impl = wrapperInternal.impl;
								let settled;
								try {
									// rawErrors: a leaf's throw is application data — never re-typed (#252), here as on the
									// synchronous pipeline.
									let raw;
									if (typeof impl === "function") {
										raw = wrapper.____slothlet.contextManager
											? wrapper.____slothlet.contextManager.runInContext(
													wrapper.____instanceID,
													impl,
													effectiveThisArg,
													args,
													wrapper,
													true,
													false,
													null,
													___entryIdentity,
													true
												)
											: FunctionMethods.apply(impl, effectiveThisArg, args);
									} else if (impl && typeof impl === "object" && typeof impl.default === "function") {
										raw = wrapper.____slothlet.contextManager
											? wrapper.____slothlet.contextManager.runInContext(
													wrapper.____instanceID,
													impl.default,
													impl,
													args,
													wrapper,
													true,
													false,
													null,
													___entryIdentity,
													true
												)
											: FunctionMethods.apply(impl.default, impl, args);
									} else {
										throw new wrapper.____SlothletError("API_PATH_NOT_CALLABLE", { path: segmentsOf(___path), received: typeof impl });
									}
									// One read of `then` decides the settle (#1341), as on the async pipeline: the function read
									// here is the one the settle goes through.
									const rawThen = raw && typeof raw === "object" ? raw.then : undefined;
									settled = typeof rawThen === "function" ? await ownAwaitable(raw, ___promotedCell.outer, rawThen) : raw;
									if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
								} catch (error) {
									if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
									// Target failure: same error-hook + suppression semantics as the sync path. Read as the target (#599).
									const failure = wrapper.___readTargetFailure(error);
									const originalError = failure.originalError();
									// The processed marker stops DUPLICATE error hooks for a failure an inner
									// hooked call already reported — it says nothing about `always`, which is a
									// per-call observer the sync path runs unconditionally from its `finally`.
									// Reachable: an outer target that re-raises the inner call's marked original
									// (rather than the context wrapper around it) lands here with the marker set.
									if (!isHookProcessed(error)) {
										const sourceInfo = failureSource({ type: "function", at: wrapper.____clock.now() }, failure);
										hookManager.executeErrorHooks(___path, originalError, sourceInfo, args, api, ctx);
									}
									hookManager.executeAlwaysHooks(___path, args, undefined, true, [originalError], api, ctx);
									if (wrapper.____slothlet.config?.hook?.errors === "suppress") return undefined;
									rejectsWith(___promotedCell.outer, error);
									throw error;
								}

								// After-chain: thenable transforms awaited, strict order preserved. Wrapped for the
								// same reason the before-chain is: a failing after hook must still reach `always`,
								// which the sync path guarantees from its `finally`. The after-chain runs its own
								// error hooks and honours suppressErrors, so reaching here means it really throws.
								let promotedFinal;
								try {
									const afterResult = await hookManager.executeAfterHooksAsync(___path, settled, args, api, ctx);
									promotedFinal = afterResult.modified ? afterResult.result : settled;
								} catch (error) {
									hookManager.executeAlwaysHooks(___path, args, undefined, true, [unwrapError(error)], api, ctx);
									throw error;
								}
								hookManager.executeAlwaysHooks(___path, args, promotedFinal, false, [], api, ctx);
								return promotedFinal;
							})();
							___promotedCell.outer = ___promotedRun;

							// A genuinely-async target's callers already hold a Promise contract — hand the
							// pipeline back plainly. A promoted SYNC target's callers contracted a value, so
							// the returned Promise is guarded: awaiting works, value-coercion throws named.
							return ___leafIsAsync ? ___promotedRun : guardPromotedResult(___promotedRun, ___path, wrapper.____SlothletError);
						}
					}

					// Declare variables outside try-catch-finally so they're accessible in all blocks
					let result;
					let finalResult;
					let isAsync = false; // Track if we're dealing with a promise
					// Per-invocation, deliberately NOT on the wrapper: assigning it there made `lastSyncError` an
					// own enumerable property, so the first throwing hooked call permanently added it to that
					// node's `Object.keys()` as if it were a module export. A local is also re-entrancy safe —
					// one shared field cannot name the error of two overlapping calls on the same wrapper.
					let lastSyncError = null;
					// Whether the synchronous part threw, kept apart from the value thrown: a throw of `undefined` is a throw.
					let syncThrew = false;
					// Before and after hooks report their own failures before rethrowing them. A thrown primitive cannot carry
					// the processed mark (see isHookProcessed), so whether a hook stage threw is tracked here as well.
					// The per-stage reporting is an inline try/catch around each stage call, not a closure a call creates
					// (with keepNames, every named closure created per call also costs a `__name` wrap, #752); the flag stays
					// a per-invocation local, so overlapping calls still cannot name each other's errors.
					let hookReported = false;

					try {
						// Execute before hooks synchronously
						if (hasHooks) {
							let beforeResult;
							try {
								beforeResult = hookManager.executeBeforeHooks(wrapperInternal.apiPath, args, api, ctx);
							} catch (error) {
								hookReported = true;
								throw error;
							}
							args = beforeResult.args;

							// Check for short-circuit
							if (beforeResult.shortCircuit) {
								// Set finalResult so finally block can call always hooks with correct value
								finalResult = beforeResult.value;
								return beforeResult.value;
							}
						}

						// Materialize if needed (lazy mode)
						if (wrapperInternal.mode === "lazy" && !wrapperInternal.state.materialized && !wrapperInternal.state.inFlight) {
							// Fire-and-forget — rejection suppressed to avoid unhandled-rejection event.
							/* v8 ignore next */
							ownThen(wrapper.___materialize(), undefined, () => {});
						}

						// Wait for materialization if in flight (returns Promise)
						if (wrapperInternal.mode === "lazy" && wrapperInternal.state.inFlight) {
							// The call's result is handed on into the promise already returned by one of slothlet's own reactions,
							// never by `resolve(result)`, whose job the engine runs would read as the caller handling it (#745).
							const ___waitingCell = { outer: undefined };
							let ___waitingReject = null;
							// The promise the wait settles with, held for the taking of the wait (see ___takeEnded). It is
							// unset only while the call is being made: a takeEnded reached then comes from a call on an
							// instance that ended after the reference was taken, which the suite does not drive, and the
							// wait then settles unmarked, since there is no promise to mark yet.
							let ___waitingPromise = null;
							// Whether the wait was taken while it was being made: the check runs as the promise is
							// constructed, so a take that reached it then is marked once the promise exists.
							let ___taken = false;
							const ___takeEnded = () => {
								___taken = true;
								// The framework's own rejection, marked handled as it is made, as the shutdown marks the
								// waits it takes (#1132): a caller that never took the promise reports nothing, and one
								// that does still sees it.
								if (___waitingPromise !== null) ownThen(___waitingPromise, undefined, () => {});
								___waitingReject(new wrapper.____slothlet.SlothletError("INSTANCE_SHUT_DOWN", { operation: ["slothlet", "api", "call"] }));
							};
							const ___waiting = new Promise((resolve, reject) => {
								___waitingReject = reject;
								const settle = (value) => handOn(value, () => ___waitingCell.outer, resolve, reject);
								const checkMaterialized = () => {
									const ___slothlet = wrapper.____slothlet;
									// The instance is gone for good (#1160): the teardown took the context the call would run
									// in, so the check runs nothing, settles the wait with the framework's rejection, and
									// stops rescheduling. Nothing is reported after the shutdown has resolved, and a caller
									// still awaiting sees the rejection instead of hanging on a teardown that will never
									// finish the load (#1132).
									if (___slothlet.____ended && ___slothlet._restarting !== true) {
										___takeEnded();
										return;
									}
									if (wrapperInternal.state.materialized) {
										const impl = wrapperInternal.impl;
										try {
											if (typeof impl === "function") {
												if (wrapper.____slothlet.contextManager) {
													// rawErrors: a leaf's throw is application data — never re-typed (#252).
													const answered = wrapper.____slothlet.contextManager.runInContext(
														wrapper.____instanceID,
														impl,
														effectiveThisArg,
														args,
														wrapper,
														true,
														false,
														null,
														___entryIdentity,
														true,
														undefined,
														undefined,
														undefined,
														undefined,
														___threadSink ? ___sink : null
													);
													if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
													settle(answered);
												} else {
													const answered = FunctionMethods.apply(impl, effectiveThisArg, args);
													if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
													settle(answered);
												}
											} else if (impl && typeof impl === "object" && typeof impl.default === "function") {
												if (wrapper.____slothlet.contextManager) {
													// rawErrors: a leaf's throw is application data — never re-typed (#252).
													const answered = wrapper.____slothlet.contextManager.runInContext(
														wrapper.____instanceID,
														impl.default,
														impl,
														args,
														wrapper,
														true,
														false,
														null,
														___entryIdentity,
														true,
														undefined,
														undefined,
														undefined,
														undefined,
														___threadSink ? ___sink : null
													);
													if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
													settle(answered);
												} else {
													const answered = FunctionMethods.apply(impl.default, impl, args);
													if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
													settle(answered);
												}
											} else {
												reject(
													new wrapper.____slothlet.SlothletError("API_PATH_NOT_CALLABLE", {
														path: segmentsOf(wrapperInternal.apiPath),
														received: typeof impl
													})
												);
											}
										} catch (err) {
											// Error from impl during post-materialization execution; same path covered
											// via non-deferred eager/already-materialized tests.
											/* v8 ignore next */
											reject(err);
										}
										return;
									}
									// This path fires only if materialization silently fails to set inFlight —
									// a defensive guard against corrupted internal state; unreachable in practice.
									/* v8 ignore start */
									if (!wrapperInternal.state.inFlight) {
										reject(
											new wrapper.____slothlet.SlothletError("LAZY_MATERIALIZATION_FAILED", {
												path: segmentsOf(wrapperInternal.apiPath)
											})
										);
										return;
										/* v8 ignore stop */
									}
									scheduleMacrotask(checkMaterialized, undefined, wrapper.____clock);
								};
								checkMaterialized();
							});
							___waitingPromise = ___waiting;
							if (___taken) ownThen(___waiting, undefined, () => {});
							___waitingCell.outer = ___waiting;
							return ___waiting;
						}

						// Execute the actual function
						const impl = wrapperInternal.impl;

						if (typeof impl === "function") {
							if (wrapper.____slothlet.contextManager) {
								// rawErrors: a leaf's throw is application data — never re-typed (#252).
								result = wrapper.____slothlet.contextManager.runInContext(
									wrapper.____instanceID,
									impl,
									effectiveThisArg,
									args,
									wrapper,
									true,
									false,
									null,
									___entryIdentity,
									true,
									undefined,
									undefined,
									undefined,
									undefined,
									___threadSink ? ___sink : null
								);
							} else {
								result = FunctionMethods.apply(impl, effectiveThisArg, args);
							}
						} else if (impl && typeof impl === "object" && typeof impl.default === "function") {
							if (wrapper.____slothlet.contextManager) {
								// rawErrors: a leaf's throw is application data — never re-typed (#252).
								result = wrapper.____slothlet.contextManager.runInContext(
									wrapper.____instanceID,
									impl.default,
									impl,
									args,
									wrapper,
									true,
									false,
									null,
									___entryIdentity,
									true,
									undefined,
									undefined,
									undefined,
									undefined,
									___threadSink ? ___sink : null
								);
							} else {
								result = FunctionMethods.apply(impl.default, impl, args);
							}
						} else {
							throw new wrapper.____SlothletError("API_PATH_NOT_CALLABLE", {
								path: segmentsOf(wrapperInternal.apiPath),
								received: typeof impl
							});
						}

						// The call's synchronous part is done: what a module's own object may have been left as is set, so the
						// structure version the host's fronts cache by is bumped now, and again when an async result settles.
						if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();

						// Check if result is a Promise (async function). A promise of the engine's own is reacted to with the language's
						// `then`, as `await` reacts to it, so a `then` module code put on `Promise.prototype` never sees it.
						const enginePromise = isEnginePromise(result);
						// The result is classified without reading `then` (#1369): a `then` that is a getter runs when it
						// is read, and plain JS reads it at the `await`. A hand-written thenable's `then` is read there,
						// once per await, which keeps #1341's one-read rule; an engine promise is reacted to through its
						// own `then` instead, and never reads the result's.
						if (enginePromise || isThenableShape(result)) {
							// Mark as async so finally block skips always hooks (we handle them in the promise chain)
							isAsync = true;
							// With no hook to run and no error to suppress, a reaction would hand on what the call settles with as it is.
							// A promise the runtime made for the call already settles that way, with the `Promise` taken at load: it is
							// handed on as it is. A call that may have left a module's own object changed is reacted to all the same,
							// so the structure version is bumped once it settles (see `pathPlace` in run).
							if (
								enginePromise &&
								!hasHooks &&
								!frontsBump &&
								wrapper.____slothlet.config?.hook?.errors !== "suppress" &&
								wrapper.____slothlet.contextManager?.ownsResult?.(result)
							) {
								// No derive of the trap's own: the runtime's own derive for the call settles the deferred call's
								// queued promise, through the hand `___threadSink` threaded to it (#1254).
								return result;
							}
							// Async result - attach hooks to Promise chain. A promise's reactions are slothlet's own, and
							// what they hand on counts as handled whenever the file's promise does (#745): one of a module's
							// class is reacted to through its own `then`, still as slothlet's. The reactions run as the
							// call's caller, which the runtime resolved when the call was entered.
							// A deferred call's settlement: the derive settles the queued promise with the value itself and fulfils with a
							// symbol, which the engine resolves without a read (#1254). The read the settlement makes runs in this job,
							// pinned to the call's caller, as eager's last read does. It runs once the after and always hooks are done,
							// outside their failure handling, so a settlement's own failure is never reported as a hook's.
							const ___settleThrough = (onFulfilled) => (value) => {
								const fulfilled = onFulfilled(value);
								if (___sink === null || !enginePromise) return fulfilled;
								___sink(fulfilled);
								return SINK_SETTLED;
							};
							const fulfilledReaction = ___settleThrough((resolvedResult) => {
								try {
									if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
									// Execute after hooks synchronously with resolved value
									if (hasHooks) {
										let afterResult;
										try {
											afterResult = hookManager.executeAfterHooks(wrapperInternal.apiPath, resolvedResult, args, api, ctx);
										} catch (error) {
											hookReported = true;
											throw error;
										}
										const finalResult = afterResult.modified ? afterResult.result : resolvedResult;
										hookManager.executeAlwaysHooks(wrapperInternal.apiPath, args, finalResult, false, [], api, ctx);
										return finalResult;
									}
									return resolvedResult;
								} catch (error) {
									// Error in after hook during async resolution
									// If hasHooks were false we would have returned before any hooks ran; the catch is only entered when hasHooks=true.
									/* v8 ignore else */
									if (hasHooks) {
										// A hook's failure, read from its record (see HookManager#failureOf), never in the caller's flow (#599).
										const originalError = unwrapError(error);
										const sourceInfo = failureSource({ type: "after", at: wrapper.____clock.now() }, hookManager.failureOf(error));
										// The after chain reports its own hook's failure; this reports only what it did not.
										if (!hookReported && !isHookProcessed(error)) {
											hookManager.executeErrorHooks(wrapperInternal.apiPath, originalError, sourceInfo, args, api, ctx);
										}
										hookManager.executeAlwaysHooks(wrapperInternal.apiPath, args, undefined, true, [originalError], api, ctx);
									}

									// Check if errors should be suppressed
									const suppressErrors = wrapper.____slothlet.config?.hook?.errors === "suppress";
									if (suppressErrors) {
										return undefined;
									}

									throw error;
								}
							});
							const rejectedReaction = (error) => {
								if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
								// Async function error, classified as the target before anything reads it (#599)
								if (hasHooks) {
									const failure = wrapper.___readTargetFailure(error);
									const originalError = failure.originalError();
									if (!isHookProcessed(error)) {
										const sourceInfo = failureSource({ type: "function", at: wrapper.____clock.now() }, failure);
										hookManager.executeErrorHooks(wrapperInternal.apiPath, originalError, sourceInfo, args, api, ctx);
									}
									// Always hooks execute for rejected promises
									hookManager.executeAlwaysHooks(wrapperInternal.apiPath, args, undefined, true, [originalError], api, ctx);
								}

								// Check if errors should be suppressed
								const suppressErrors = wrapper.____slothlet.config?.hook?.errors === "suppress";
								if (suppressErrors) {
									return undefined;
								}

								throw error;
							};
							// A promise of the engine's own, or of a module's class, is handed back as a promise the
							// caller contracted: a caller who contracted a promise keeps getting one.
							if (enginePromise) {
								return ownDerive(result, fulfilledReaction, rejectedReaction, pinnedResultThen);
							}
							if (inherits(result, Promise) || util.types.isPromise(result)) {
								return subclassDerive(result)(fulfilledReaction, rejectedReaction);
							}
							// A hand-written thenable the leaf returned is handed back as the object it is (#1369): with
							// no hook to run, no error to suppress and no structure version to bump, the caller gets the
							// object itself — its own members answer, and its `then` is read and called at the await, as
							// plain JS reads and calls it. With reactions to run, the one view carries them: its `then`
							// runs them once, at the await, and settles with what they make of the value.
							// A queued lazy call already hands its caller a promise (await first), so the leaf's thenable is
							// reacted to on the call, and the class quiets it (#745).
							if (___sink !== null || settlesDuringCall(wrapper)) {
								// One read of `then` decides it (#1341).
								const queuedThen = result.then;
								if (typeof queuedThen === "function") return settleThenable(result, fulfilledReaction, rejectedReaction, queuedThen);
								return fulfilledReaction(result);
							}
							if (!hasHooks && !frontsBump && wrapper.____slothlet.config?.hook?.errors !== "suppress") {
								return result;
							}
							const deferred = deferThenableHandout(result, fulfilledReaction, rejectedReaction, () => {});
							if (deferred !== undefined) return deferred;
							// A `then` that is a non-writable, non-configurable own property cannot be deferred (a Proxy
							// must answer it with its own value): react to it now. This is the one read of
							// `then` left on this path (#1341), and only for that thenable.
							return settleThenable(result, fulfilledReaction, rejectedReaction, result.then);
						}

						// Sync result - execute after hooks (can modify result)
						finalResult = result;
						if (hasHooks) {
							let afterResult;
							try {
								afterResult = hookManager.executeAfterHooks(wrapperInternal.apiPath, result, args, api, ctx);
							} catch (error) {
								hookReported = true;
								throw error;
							}
							if (afterResult.modified) {
								finalResult = afterResult.result;
							}
						}
						return finalResult;
					} catch (error) {
						if (frontsBump) wrapper.____slothlet._bumpFrontEpoch();
						// Synchronous error (from before hook or function)
						lastSyncError = error; // Flag for finally block
						syncThrew = true;
						// The target's failure, classified as the target before anything reads it (#599); the finally's
						// always hooks then take the unwrapped error from what was read.
						const targetFailure = hasHooks && !hookReported ? wrapper.___readTargetFailure(error) : null;
						if (targetFailure && !isHookProcessed(error)) {
							const sourceInfo = failureSource({ type: "function", at: wrapper.____clock.now() }, targetFailure);
							hookManager.executeErrorHooks(wrapperInternal.apiPath, targetFailure.originalError(), sourceInfo, args, api, ctx);
						}

						// Check if errors should be suppressed
						const suppressErrors = wrapper.____slothlet.config?.hook?.errors === "suppress";
						if (suppressErrors) {
							// Don't throw - return undefined after always hooks run
							return undefined;
						}

						throw error;
					} finally {
						// Always hooks execute once for synchronous code paths
						// (async paths handle always hooks in their promise chains)
						// Skip only if we're dealing with an async result (promise)
						if (hasHooks && !isAsync) {
							// Track error state with a flag set in catch block. Nothing to clear afterwards now
							// that it is per-invocation — the reset only existed because the flag used to be a
							// field shared by every call on the wrapper.
							const syncError = lastSyncError;
							// Use finalResult if available (successful sync call), undefined if error
							const resultValue = syncThrew ? undefined : typeof finalResult !== "undefined" ? finalResult : result;
							const errors = syncThrew ? [unwrapError(syncError)] : [];
							hookManager.executeAlwaysHooks(wrapperInternal.apiPath, args, resultValue, syncThrew, errors, api, ctx);
						}
					}
				};

				/**
				 * The last change queued for the load for one member of this node, at the node's own path
				 * (`chain: []`): a deletion through the node queues one, a write or definition of the same
				 * member made through the node takes the queued one off (`___dropQueuedChange`), and a
				 * change pushed down from a stand-in for a member of this node arrives as one too. The
				 * queue keeps the order the code made them in, so the last one is the member's state until
				 * the load replays it (#1248 review). Null when none is queued.
				 * @param {string|symbol} prop - The member.
				 * @returns {object|null} The last queued change at the node's own path, or null.
				 * @private
				 */
				const lastQueuedChange = (prop) => {
					const pending = wrapper.____slothletInternal.pendingChanges;
					if (!pending) return null;
					let last = null;
					for (let index = 0; index < pending.length; index++) {
						const change = pending[index];
						if (change.prop === prop && change.chain.length === 0) last = change;
					}
					return last;
				};

				/**
				 * Whether a member's last queued change removes it, so the folder does not report the member
				 * before it loads (#1248): it is gone to every reader until the load replays the queue, as
				 * the loaded folder's listing is. A name the wrapper holds (a member written before the
				 * load) is hidden the same way when a removal was queued after the write, as on the loaded
				 * folder.
				 * @param {string|symbol} prop - The member.
				 * @returns {boolean} True when the member's last queued change is its removal.
				 * @private
				 */
				const unlistedByQueue = (prop) => lastQueuedChange(prop)?.op === "deleteProperty";

				/**
				 * Whether a node still to load holds a `then` written onto it that is no function (#1260). It reads as
				 * written, as on the loaded node and any object, so the node is not awaitable until the member is removed.
				 * @returns {boolean} True when the node answers `then` with the member.
				 * @private
				 */
				const holdsWrittenThen = () => {
					if (wrapper.____slothletInternal.state.materialized || unlistedByQueue("then")) return false;
					const held = Objects.getOwnPropertyDescriptor(wrapper, "then");
					return held !== undefined && typeof held.value !== "function";
				};

				/**
				 * Whether a removal of the member is queued for the load at all, last or not (#1249 review): a
				 * write or definition that lands while one is does not take it off silently — it notes the
				 * member as one a deletion came before, so the listing knows the member moved to where the
				 * write put it, and takes the removal off the queue, the member ending as the written one
				 * (#653).
				 * @param {string|symbol} prop - The member.
				 * @returns {boolean} True when a removal of the member is queued.
				 * @private
				 */
				const hasQueuedDelete = (prop) => {
					const pending = wrapper.____slothletInternal.pendingChanges;
					if (!pending) return false;
					for (let index = 0; index < pending.length; index++) {
						const change = pending[index];
						if (change.prop === prop && change.chain.length === 0 && change.op === "deleteProperty") return true;
					}
					return false;
				};

				/**
				 * Whether a member the wrapper holds was written or defined after a removal of it was queued,
				 * so it lists where the write put it — after the scan's members — and not where the scan had
				 * it (#1249 review): on the loaded folder, as on any object, only a deletion before the latest
				 * write moves a member. The note goes with the queue, which the load drains.
				 * @param {string|symbol} prop - The member.
				 * @returns {boolean} True when the member moved.
				 * @private
				 */
				const movedByQueue = (prop) => {
					const moved = wrapper.____slothletInternal.writtenAfterDelete;
					return moved !== null && moved !== undefined && SetMethods.has(moved, prop);
				};

				/**
				 * Whether a name the folder's scan holds is one the folder does not report before it loads
				 * (#1248): its last queued change removes it (see `unlistedByQueue`), or it is the file the
				 * folder composes as its own module (Rule 8, F05) — its exports are the folder's members,
				 * known only once it loads, so the file's own name answers nothing until then. It stays in
				 * `memberNames`, which decides member reads, not listings (#571).
				 * @param {string|symbol} prop - The member.
				 * @returns {boolean} True when the name is not listed before the load.
				 * @private
				 */
				const scanNameUnlisted = (prop) => unlistedByQueue(prop) || wrapper.____slothletInternal.soleEntry === prop;

				/**
				 * @private
				 * @param {Object} target - Proxy target (wrapper)
				 * @param {string|symbol} prop - Property name
				 * @returns {boolean} True if property exists
				 *
				 * @description
				 * Checks for properties on impl, target (wrapper), filtering internals.
				 */
				const hasTrap = (target, prop) => {
					// `in` gates nothing: an access a kept node offers here is dropped first, before any code the answer runs
					// (a Proxy among the impl's prototypes) could take it (#661).
					const kept = takeCapturedAccess(wrapper);
					// A removed node holds nothing for an ungated reader (#1528/#1539): the member branches below are the
					// kept content's, and a kept read answers them under the gate (the user ruling of 2026-12-28) — an
					// ungated one falls to the invalidated answer at the bottom.
					const retiredHostRead = wrapper.____slothletInternal.invalid && kept == null;
					followModuleObject(wrapper, target, prop);
					if (prop === "___materialize") {
						return true;
					}

					if (
						wrapper.____slothletInternal.mode === "lazy" &&
						!wrapper.____slothletInternal.state.materialized &&
						!wrapper.____slothletInternal.state.inFlight
					) {
						// Fire-and-forget — rejection suppressed to avoid unhandled-rejection event.
						/* v8 ignore next */
						ownThen(wrapper.___materialize(), undefined, () => {});
					}

					// An array-backed wrapper holds the elements it cached, but the array decides which indices
					// exist: an element removed since (through the api or the module's own reference) is gone (#602).
					const arrayImpl = wrapper.____slothletInternal.impl;
					if (!retiredHostRead && Arrays.isArray(arrayImpl) && isArrayIndex(prop)) {
						// A non-extensible target pins the answer to its own keys (proxy invariant), which is the
						// array it was built over once a reload has replaced the impl.
						if (!Reflect.isExtensible(target)) return Reflect.has(target, prop);
						return prop in arrayImpl || isFixedOnTarget(target, prop);
					}

					// Check wrapper properties (children), filter internals. A member the wrapper holds (one
					// written before the load) is there unless its last queued change removes it (#1248): a
					// removal queued after the write takes it from the listing, as the loaded folder's is.
					const isInternal = isFrameworkReservedKey(prop);
					if (!isInternal && !retiredHostRead && hasOwn(wrapper, prop)) {
						return !unlistedByQueue(prop);
					}

					// A lazy folder that has not loaded yet holds its entries (#1248), which the build knows
					// from the directory scan and `ownKeys` lists: `in` answers as it does once the folder has
					// loaded. No child is loaded and no value is handed out to produce the answer, and a name
					// the folder does not report yet (a queued removal, or the file it composes as its own
					// module) answers as it will once the folder has. A removed node holds none (#1539): the
					// scan stands in for a load that can never happen, and no invalidated wrapper holds a
					// member, as eager's removed node does not.
					if (
						!isInternal &&
						wrapper.____slothletInternal.mode === "lazy" &&
						!wrapper.____slothletInternal.state.materialized &&
						!wrapper.____slothletInternal.invalid &&
						wrapper.____slothletInternal.impl == null &&
						wrapper.____slothletInternal.memberNames &&
						SetMethods.has(wrapper.____slothletInternal.memberNames, prop) &&
						!scanNameUnlisted(prop)
					) {
						return true;
					}

					// The impl carries framework metadata that is not an api member; `ownKeys` withholds it, so
					// `has` must agree or `in` reports a property the surface will not enumerate or describe —
					// the trap-by-trap disagreement read gating exists to prevent. A module's own Proxy answers as that
					// module (#597).
					if (
						!isInternal &&
						!retiredHostRead &&
						wrapper.____slothletInternal.impl &&
						(typeof wrapper.____slothletInternal.impl === "object" || typeof wrapper.____slothletInternal.impl === "function") &&
						(onImpl(wrapper, (impl) => wrapper.___implHas(impl, prop)) || wrapper.___moduleInheritance(prop) !== null)
					) {
						return true;
					}

					// A name the wrapper answers for itself (`name`, `length`, …) a removal is queued for answers
					// as it will once the folder has loaded: as nothing — the member is gone, and the wrapper's
					// own answer is the loaded folder's (#1249 review).
					if (SetMethods.has(WRAPPER_ANSWERED_PROPS, prop) && unlistedByQueue(prop)) return false;

					// A removed node holds nothing (#1539): the scan and the stand-in's own keys stand in for a
					// load that can never happen, and no invalidated wrapper holds a member, as eager's removed
					// node does not. Only what the invariants force stays: a non-configurable own key of the
					// target must not be reported missing, whatever the target's extensibility (a descriptor
					// read before the removal fixes `prototype` non-configurably on the stand-in's target).
					if (wrapper.____slothletInternal.invalid) {
						const held = Objects.getOwnPropertyDescriptor(target, prop);
						return held !== undefined && !held.configurable;
					}

					// After the symbol's member was deleted through the node, the framework's own hook stands only for
					// `util.inspect`, not as a member: the plain object whose hook was deleted answers `in` with false
					// (#1342). A hook the target holds non-configurably (a sealed node's fixed shell hook) is still
					// reported, which the invariants require.
					if (
						prop === util.inspect.custom &&
						wrapper.____slothletInternal.inspectHookDeleted &&
						!hasOwn(wrapper, prop) &&
						!inheritsSymbol(wrapper, prop)
					) {
						const held = Objects.getOwnPropertyDescriptor(target, prop);
						if (held === undefined || WeakSetMethods.has(INSPECT_HOOKS, held.value)) return held !== undefined && !held.configurable;
					}

					return Objects.hasOwn(target, prop);
				};

				/**
				 * @private
				 * @param {Object} target - Proxy target (wrapper)
				 * @param {string|symbol} prop - Property name
				 * @returns {PropertyDescriptor|undefined} Descriptor for the property
				 *
				 * @description
				 * Provides descriptors for target (wrapper), impl properties, filtering internals.
				 */
				const getOwnPropertyDescriptorTrapAnswer = (target, prop, redact = true, access = null) => {
					// The engine's check of a definition a view just made reads the node's fixed members ungated (#625).
					const engineCheck = takeInvariantRead(wrapper, prop);
					// A node a module kept, describing a member through this one, says who it reads for: taken first, before
					// any code this description runs could take it, and handed to every gate it makes (#661).
					const kept = takeCapturedAccess(wrapper);
					if (!engineCheck) followModuleObject(wrapper, target, prop);
					// What this description reads through the node itself, read for that reader too.
					const readNode = () =>
						kept
							? wrapper.___accessAsKept(kept.reader, () => wrapper.____slothletInternal.proxy[prop])
							: wrapper.____slothletInternal.proxy[prop];
					// A view asking for this member as it is held (describeAsHeld): taken now, for this read only.
					const asHeld = rulesShared.describingAsHeld?.wrapper === wrapper && rulesShared.describingAsHeld.prop === prop;
					if (asHeld) rulesShared.describingAsHeld = null;
					if (
						wrapper.____slothletInternal.mode === "lazy" &&
						!wrapper.____slothletInternal.state.materialized &&
						!wrapper.____slothletInternal.state.inFlight
					) {
						// Fire-and-forget — rejection suppressed to avoid unhandled-rejection event.
						/* v8 ignore next */
						ownThen(wrapper.___materialize(), undefined, () => {});
					}

					if (prop === "____slothletInternal") return undefined;

					// The hook that shows the node to `util.inspect` is described to a module as a function that completes what it
					// shows under that module's identity, so a copy it keeps and calls later, with no caller of its own, still reads as it.
					if (prop === util.inspect.custom) {
						// A hook the node's value holds under the symbol is the value's own (#1285): the member is
						// described as any member is, so the description agrees with what a read hands out (#667).
						// The framework's own hook is described only where the value holds none.
						const hookDescriptor = Reflect.getOwnPropertyDescriptor(target, prop);
						if (
							hookDescriptor &&
							WeakSetMethods.has(INSPECT_HOOKS, hookDescriptor.value) &&
							!wrapper.___hasOwnSymbolMember(prop) &&
							!inheritsSymbol(wrapper, prop)
						) {
							// A sealed node's hook is fixed on its shell, which the invariants require the node to report as is.
							if (!hookDescriptor.configurable) return hookDescriptor;
							// After the symbol's member was deleted through the node, the framework's hook stands only for
							// `util.inspect`, not as a member: the plain object whose hook was deleted describes none (#1342).
							if (wrapper.____slothletInternal.inspectHookDeleted) return undefined;
							const readBy = inspectHookReader(wrapper);
							const captured = capturedReader(wrapper);
							const hook = hookDescriptor.value;
							return {
								__proto__: null,
								...hookDescriptor,
								value: function (...args) {
									// Shown as to a module, whoever calls the copy later: it never hands out the module's code (#632).
									// It is text where a module read the copy, or is the one calling it: the host gets the value.
									const show = () =>
										Arrays.isArray(target)
											? Reflect.apply(hook, this, args)
											: inspectShown(wrapper, args, true, readBy !== null || wrapper.___inspectReaderIsModule());
									if (readBy !== null) return takenAnswer(wrapper, readBy, args, show);
									const shown = show();
									const reader = captured;
									if (shown === null || typeof shown !== "object") return shown;
									const completed = Arrays.isArray(shown) ? [] : {};
									for (let ofIndex = 0, ofList = Objects.keys(shown); ofIndex < ofList.length; ofIndex++) {
										const key = ofList[ofIndex];
										completed[key] = readAsReader(wrapper, key, shown[key], reader);
									}
									if (Arrays.isArray(shown)) completed.length = shown.length;
									return completed;
								}
							};
						}
					}

					// A module may freeze or seal its own array after the node was read; the node reports what the array is.
					syncArrayIntegrity(wrapper, target);
					// A sealed node holds its members on its shell (see preventExtensions). A writable member's value is not
					// pinned there, so it is described as the node reads it now, through the read gate.
					if (!Reflect.isExtensible(target)) {
						const sealed = Reflect.getOwnPropertyDescriptor(target, prop);
						if (sealed && "value" in sealed && sealed.writable && prop !== "length") {
							// A value the caller may not read is withheld, as the invariants allow for a writable member: the key
							// must still be described, and sealing or freezing the node needs only its attributes.
							if (redact && isReadRedacted(wrapper, prop, kept, access)) return { __proto__: null, ...sealed, value: undefined };
							// So is a member of the function's own holding the module's code, to a caller that may not call the node
							// (#825): an open node leaves it out of its description, which a sealed node may not.
							// A view mirroring the member asks for it as held: a writable member's value is not pinned, so it is withheld
							// there too.
							if (redact && !hasOwn(wrapper, prop) && functionOf(wrapper.____slothletInternal.impl) !== null) {
								const implDescriptor = onImpl(wrapper, (impl) => (prop in impl ? Objects.getOwnPropertyDescriptor(impl, prop) : null));
								if (implDescriptor !== null && isCodeMemberWithheld(wrapper, implDescriptor, kept))
									return { __proto__: null, ...sealed, value: undefined };
							}
							return { __proto__: null, ...sealed, value: readNode() };
						}
						if (sealed && prop === "length" && Arrays.isArray(wrapper.____slothletInternal.impl) && sealed.writable) {
							return { __proto__: null, ...sealed, value: wrapper.____slothletInternal.impl.length };
						}
						return engineCheck ? sealed : fixedDescriptor(wrapper, prop, sealed, asHeld, kept);
					}

					// A removed node describes nothing to an ungated reader (#1528/#1539): the descriptions below are the
					// kept content's, and a kept read answers them under the gate (the user ruling of 2026-12-28). Only
					// what the invariants force stays: a non-configurable own key of the target.
					if (wrapper.____slothletInternal.invalid && kept == null) {
						const held = Objects.getOwnPropertyDescriptor(target, prop);
						return held !== undefined && !held.configurable ? held : undefined;
					}

					// An array-backed wrapper describes its array as it is now (#602): an index it no longer holds
					// is absent even when an element wrapper is still cached for it, and `length` is the array's.
					// The proxy target is the array the wrapper was built over, which a reload replaces, so its own
					// fixed keys keep their invariant-required form, carrying the current value where writable.
					const arrayImpl = wrapper.____slothletInternal.impl;
					// Every member is described this way, a named or symbol-keyed one as much as an element (#603 review).
					if (Arrays.isArray(arrayImpl) && (prop === "length" || isArrayMember(arrayImpl, prop))) {
						// An element a caller may not read is not described to it, as ownKeys leaves it out (#609); one
						// fixed on the shell must still be described, with its value withheld.
						const withheld = redact && prop !== "length" && isReadRedacted(wrapper, prop, kept, access);
						const fixed = Reflect.getOwnPropertyDescriptor(target, prop);
						// An object element is described by its api node, not the module's object: reading the node is the read
						// the permission rules see, where the raw object would hand every leaf under it to any caller.
						const readThroughNode = (value) =>
							value !== null && (typeof value === "object" || typeof value === "function") ? readNode() : value;
						if (fixed && !fixed.configurable) {
							if (!fixed.writable) return engineCheck ? fixed : fixedDescriptor(wrapper, prop, fixed, asHeld, kept);
							return { __proto__: null, ...fixed, value: withheld ? undefined : readThroughNode(arrayImpl[prop]) };
						}
						if (withheld) return undefined;
						const current = Reflect.getOwnPropertyDescriptor(arrayImpl, prop);
						if (current && "value" in current) current.value = readThroughNode(current.value);
						// An accessor element is described by accessors that go through the node, not the array's own
						// getter and setter, which would run for any caller without the read gate.
						if (current && !("value" in current)) {
							const node = wrapper.____slothletInternal.proxy;
							// The reader's identity travels with the getter: called later with no caller of its own, it still reads as that module.
							const reader = capturedReader(wrapper);
							// A half the array's accessor lacks is lacking here too, as the array describes it (#970).
							return {
								__proto__: null,
								get: typeof current.get === "function" ? () => readAsReader(wrapper, prop, node[prop], reader) : undefined,
								set:
									typeof current.set === "function"
										? (value) => {
												node[prop] = value;
											}
										: undefined,
								enumerable: current.enumerable,
								configurable: true
							};
						}
						return current && !current.configurable ? { __proto__: null, ...current, configurable: true } : current;
					}

					// Keep this trap consistent with ownKeys: a key withheld there must not be describable
					// here either, or `Object.keys()` and `Object.entries()` would disagree. Non-configurable
					// own keys of the target are exempt (proxy invariant) — see ownKeysTrap.
					// A wrap-on-set live view (#495) over an object that holds the member non-configurable holds it so on its shell too:
					// the proxy's invariants are checked against the shell, so the member is described as the object describes it.
					// A node a merge-replace carries the host's members on (#1732) holds them in its layer, which
					// pins a member the value holds non-configurable on its own shell; the node's shell holds it
					// so too, as the wrap-on-set live view's object does.
					const liveHeld =
						wrapper.____slothletInternal.deferChildAdopt === true || isCarryLayer(wrapper.____slothletInternal.impl)
							? wrapper.____slothletInternal.impl
							: null;
					if (
						liveHeld !== null &&
						liveHeld !== undefined &&
						(isCompositionLayer(liveHeld) ||
							(typeof liveHeld === "object" && !Arrays.isArray(liveHeld) && !util.types.isProxy(liveHeld))) &&
						!MapMethods.has(FRAMEWORK_WRITES, wrapper) &&
						!inRunTree(wrapper) &&
						Reflect.isExtensible(target)
					) {
						const implHeld = Reflect.getOwnPropertyDescriptor(liveHeld, prop);
						const shellHeld = implHeld === undefined || implHeld.configurable ? undefined : Reflect.getOwnPropertyDescriptor(target, prop);
						// An object or a function the node holds fixed stays virtualized in every mode: the shell would hold it
						// for every reader, whatever the rules say of the member, and a mode switched on later (from "disabled" too) could not
						// take it back off (see rules.mjs shellValue).
						const objectHeld =
							implHeld !== undefined &&
							"value" in implHeld &&
							implHeld.value !== null &&
							(typeof implHeld.value === "object" || typeof implHeld.value === "function");
						if (!objectHeld && implHeld !== undefined && !implHeld.configurable && (shellHeld === undefined || shellHeld.configurable)) {
							Reflect.defineProperty(
								target,
								prop,
								"value" in implHeld
									? {
											__proto__: null,
											value: shellValue(wrapper, prop),
											writable: implHeld.writable,
											enumerable: implHeld.enumerable,
											configurable: false
										}
									: {
											__proto__: null,
											// The node's own accessor, which reads the member as the object does; the object's getter is never handed out.
											// Both go through the node, which runs the object's accessor on the object (a private field it reads is the
											// object's), the reader's identity attached to the getter as the array branch above attaches it.
											get:
												typeof implHeld.get === "function"
													? (() => {
															const node = wrapper.____slothletInternal.proxy;
															// The live caller reads as itself; a call with no caller of its own is the host's.
															return () => readAsReader(wrapper, prop, node[prop], capturedReader(wrapper));
														})()
													: undefined,
											set:
												typeof implHeld.set === "function"
													? (() => {
															const node = wrapper.____slothletInternal.proxy;
															return (value) => {
																node[prop] = value;
															};
														})()
													: undefined,
											enumerable: implHeld.enumerable,
											configurable: false
										}
							);
						}
					}
					let ownDesc = Objects.getOwnPropertyDescriptor(target, prop);
					// A lazy folder that loaded as a namespace has no `length` or `name` of a function, as the eager node has none:
					// its function target's own only stood in while it loaded. Nor has a folder still to load one whose removal is queued
					// (#1260), as ownKeys lists neither; the engine's check of a definition still sees what the target holds. A removed
					// node has none either (#1539): the load that decided the form never happens, and no invalidated wrapper describes a
					// member, as eager's removed node does not.
					if (
						ownDesc?.configurable &&
						(prop === "length" || prop === "name") &&
						(wrapper.___loadedAsNamespace() || wrapper.____slothletInternal.invalid || (!engineCheck && unlistedByQueue(prop)))
					)
						ownDesc = undefined;
					if (redact && (!ownDesc || ownDesc.configurable) && isReadRedacted(wrapper, prop, kept, access)) {
						return undefined;
					}

					// The function target's own `name` / `length` are configurable, so a member by that name
					// (`tool/name/`) is described as the member, as the get trap reads it (#571). A symbol member
					// the node holds is the same: its target's own is the framework's inspect hook (#1285), which
					// the member's description replaces whenever the value holds a hook of its own.
					if (
						ownDesc &&
						!(ownDesc.configurable && (hasOwnMember(wrapper, prop) || (typeof prop === "symbol" && wrapper.___hasOwnSymbolMember(prop))))
					) {
						// The function's own `length` is described as a read answers it, from the function (the target is a stand-in
						// whose own `length` is not the function's); it is configurable on the target, so the invariants allow it.
						const fn = functionOf(wrapper.____slothletInternal.impl);
						if (prop === "length" && fn !== null && ownDesc.configurable && isBuiltinFunctionMember(wrapper, prop)) {
							return { __proto__: null, ...ownDesc, value: fn.length };
						}
						// The function's own `prototype` is described as a read answers it: the prototype's handle (#667). The target's
						// own is writable, so the invariants allow reporting another value.
						if (prop === "prototype" && fn !== null && "value" in ownDesc && ownDesc.writable && hasOwn(fn, "prototype")) {
							const prototype = fn.prototype;
							if (prototype !== null && typeof prototype === "object" && !isCodeMemberWithheld(wrapper, { value: prototype }, kept))
								return {
									__proto__: null,
									...ownDesc,
									value: prototypeForReader(wrapper, wrapper.___exposePrototype(prototype), "prototype")
								};
						}
						// A member defined `configurable: false` and writable is described with the value a read answers, not the one the
						// shell was fixed with: a write after the definition changed it, and the invariants allow a writable member to
						// report another value (#936).
						if (
							!ownDesc.configurable &&
							"value" in ownDesc &&
							ownDesc.writable &&
							prop !== "prototype" &&
							!isFrameworkReservedKey(prop) &&
							!engineCheck &&
							!(redact && isReadRedacted(wrapper, prop, kept, access))
						)
							return { __proto__: null, ...ownDesc, value: readNode() };
						// A member the target holds non-configurable is described as the target holds it: the engine requires
						// the report to name the target's own halves, so the description of such a member cannot be left out
						// or re-halved. The target holds the halves the definition gave — a half the definition doesn't name
						// is the member's own, checked for whoever runs it, so a half it hands out is run directly and answers
						// by the rules alone, whoever runs it; the node's own read and write gates decide only around it. The
						// engine's own check of a definition is answered the member as the target holds it, so a description
						// given back stays the definition it was.
						return engineCheck || asHeld || ownDesc.configurable === false ? ownDesc : checkedAccessorHalves(wrapper, prop, ownDesc);
					}

					// #446 (general form of #443): the branches below surface a property from the wrapper or the
					// impl — a property the proxy TARGET may not physically carry, because a callable wrapper's
					// target is a fresh stub function, so a routine callable's `for`/`contributors`, or any value
					// assigned through wrap-on-set that carries a non-configurable own property, lives only on the
					// impl. Both branches are reached only AFTER the `hasOwnProperty.call(target, prop)` check
					// above returned false, so the target provably does not own `prop`. The ES Proxy invariant
					// forbids getOwnPropertyDescriptor from reporting a property as non-configurable unless the
					// target owns it as a non-configurable property — otherwise the engine throws "trap reported
					// non-configurability ... which is either non-existent or configurable in the proxy target".
					// Report such a virtualized descriptor as configurable (the only invariant-legal shape);
					// undefined and already-configurable descriptors pass through unchanged.
					const virtualizeDescriptor = (desc) => (desc && !desc.configurable ? { __proto__: null, ...desc, configurable: true } : desc);

					// Check wrapper properties (children), filter internals. A member the wrapper holds (one
					// written or defined before the load) is described as the wrapper holds it — its own
					// descriptor, its enumerability and its writability included (#1249 review): a definition
					// with enumerable false is described as non-enumerable, as the loaded folder's is. A member
					// whose last queued change removes it is described as gone (#1248), as the loaded folder's
					// descriptor is.
					const isInternal = isFrameworkReservedKey(prop);
					if (!isInternal && hasOwn(wrapper, prop) && unlistedByQueue(prop)) return undefined;
					// A member written through a node holding a class instance is the instance's, which the node only reads through
					// (see the set trap): it is described below as the instance holds it, a value as a value (#971).
					const forwarded =
						!isInternal &&
						hasOwn(wrapper, prop) &&
						(WeakSetMethods.has(INSTANCE_FORWARDERS, Objects.getOwnPropertyDescriptor(wrapper, prop).get) ||
							WeakSetMethods.has(LIVE_FORWARDERS, Objects.getOwnPropertyDescriptor(wrapper, prop).get)) &&
						onImpl(wrapper, (impl) => hasOwn(impl, prop));
					if (!isInternal && !forwarded && hasOwn(wrapper, prop)) {
						const desc = Objects.getOwnPropertyDescriptor(wrapper, prop);
						// hasOwn() guarantees a descriptor exists; the null guard's false branch is dead code.
						// Return descriptor if it exists
						/* v8 ignore else */
						if (desc) {
							// The node keeps a member read-only on its own store, which only its traps write. What it reports is
							// whether a write through the node is taken, as the module's object reports it (#749).
							const described = virtualizeDescriptor(desc);
							// The halves the description holds are the ones that decide at their call (#1470): a half a module takes
							// from it checks who runs it, as the read and the assignment of the member are held to whoever makes them.
							// A view asking for the member as it is held takes no half: the view keeps such a description only for
							// a fixed or closed member, which is answered above as the shell holds it (#1470).
							if (!("value" in described)) return asHeld ? described : checkedAccessorHalves(wrapper, prop, described);
							// A primitive member is held as a node of its own; its description holds the primitive, as a read of
							// the member answers it.
							const heldNode = resolveWrapper(described.value);
							return {
								__proto__: null,
								...described,
								value: heldNode && heldNode.___holdsValue() ? heldNode.___heldValue() : described.value,
								writable: reportsWritable(wrapper, prop)
							};
						}
					}

					// A lazy folder that has not loaded yet describes its entries (#1248), which the build knows
					// from the directory scan (`memberNames`) and `ownKeys` lists: describing one loads no child
					// and exposes no value beyond what reading the member hands out, the stand-in it reads as
					// until the folder loads. A member the reader may not read was withheld above, as ownKeys
					// withholds it, so the two stay in step (`Object.keys` and `Object.entries` agree), and a
					// name the folder does not report yet (a removal queued last for it, or the file it composes
					// as its own module) is described as it will be once the folder has. A member the wrapper
					// holds is described above, as the wrapper holds it. A removed node describes none (#1539):
					// no invalidated wrapper holds a member, as eager's removed node does not, and a key
					// `ownKeys` withholds must not be describable here.
					if (
						wrapper.____slothletInternal.mode === "lazy" &&
						!wrapper.____slothletInternal.state.materialized &&
						!wrapper.____slothletInternal.invalid &&
						wrapper.____slothletInternal.impl == null &&
						wrapper.____slothletInternal.memberNames &&
						SetMethods.has(wrapper.____slothletInternal.memberNames, prop) &&
						!scanNameUnlisted(prop)
					) {
						return { __proto__: null, value: readNode(), writable: true, enumerable: true, configurable: true };
					}

					// Same reserved-name filter the impl branch of `has` applies: a key `ownKeys` withholds and
					// `in` denies must not be describable here either, or `Object.keys()` and
					// `getOwnPropertyDescriptor()` report different surfaces for the same object.
					// A module's own Proxy answers as that module, and an accessor the node did not adopt is described by
					// adopted halves, so a getter or setter taken from the description runs as the module too (#597).
					if (
						!isInternal &&
						wrapper.____slothletInternal.impl &&
						(typeof wrapper.____slothletInternal.impl === "object" || typeof wrapper.____slothletInternal.impl === "function")
					) {
						// A module's own Proxy may report a key its `in` misses: one only its `ownKeys` and
						// `getOwnPropertyDescriptor` traps answer, its target holding none of it (#1441). Its descriptor is
						// asked for whatever `in` says, so what its own listing lists is describable too, as it is on the
						// value itself.
						let implDescriptor = onImpl(wrapper, (impl) =>
							util.types.isProxy(impl)
								? (Objects.getOwnPropertyDescriptor(impl, prop) ?? null)
								: prop in impl
									? Objects.getOwnPropertyDescriptor(impl, prop)
									: null
						);
						// A layer reports every member it forwards configurable, as it must; a function's own `prototype`, which the
						// function holds writable and not configurable, is described as the function holds it (#1644).
						if (implDescriptor !== null && prop === "prototype" && implDescriptor.configurable && "value" in implDescriptor) {
							const layered = wrapper.____slothletInternal.impl;
							if (typeof layered === "function" && isCompositionLayer(layered) && layerForwards(layered, prop)) {
								const held = Objects.getOwnPropertyDescriptor(layerUnderlying(layered), prop);
								if (held !== undefined && "value" in held && held.writable && !held.configurable)
									implDescriptor = { __proto__: null, ...implDescriptor, configurable: false };
							}
						}
						// A member holding the module's code is described only to a caller that may call the node, as reading it
						// is checked (#632).
						if (implDescriptor !== null && redact && !asHeld && isCodeMemberWithheld(wrapper, implDescriptor, kept)) {
							// A function's own `prototype`, writable and not configurable, is still described to that caller, with its
							// value withheld: the shell takes it fixed, as a description to a caller that may call the node fixes it, so
							// the node describes it the same way whoever asked first. Reading or deleting it stays refused.
							if (
								prop === "prototype" &&
								implDescriptor.configurable === false &&
								implDescriptor.writable === true &&
								typeof target === "function" &&
								functionOf(wrapper.____slothletInternal.impl) !== null &&
								Reflect.isExtensible(target) &&
								!hasOwn(target, "prototype") &&
								Reflect.defineProperty(target, "prototype", {
									__proto__: null,
									value: undefined,
									writable: true,
									enumerable: false,
									configurable: false
								})
							)
								return { __proto__: null, value: undefined, writable: true, enumerable: false, configurable: false };
							return undefined;
						}
						// A function's own `prototype` is described as a read answers it: the prototype's handle (#667).
						if (
							implDescriptor !== null &&
							prop === "prototype" &&
							"value" in implDescriptor &&
							implDescriptor.value !== null &&
							typeof implDescriptor.value === "object" &&
							functionOf(wrapper.____slothletInternal.impl) !== null
						) {
							const value = prototypeForReader(wrapper, wrapper.___exposePrototype(implDescriptor.value), "prototype");
							// A function's `prototype` is writable and non-configurable, as on any function (#972): the shell takes it so,
							// which lets the node report it as it is. The shell's own value is never read: the member is described and
							// read through the node, as the invariants allow for a writable member. A class's read-only `prototype`
							// is described per reader, which a fixed member could not be, and stays configurable.
							if (
								implDescriptor.configurable === false &&
								implDescriptor.writable === true &&
								typeof target === "function" &&
								Reflect.isExtensible(target) &&
								!hasOwn(target, "prototype") &&
								Reflect.defineProperty(target, "prototype", {
									__proto__: null,
									value: undefined,
									writable: true,
									enumerable: false,
									configurable: false
								})
							)
								return { __proto__: null, ...implDescriptor, value };
							return virtualizeDescriptor({ __proto__: null, ...implDescriptor, value });
						}
						// A member that is the node's own function, or an ancestor's, is described holding that node, as reading it gives.
						const cycle = implDescriptor && "value" in implDescriptor ? nodeInCycle(wrapper, implDescriptor.value) : null;
						if (cycle !== null) return virtualizeDescriptor({ __proto__: null, ...implDescriptor, value: cycle.___createProxy() });
						if (implDescriptor !== null) {
							const held = describeImplMember(wrapper, implDescriptor);
							return virtualizeDescriptor(asHeld ? held : checkedAccessorHalves(wrapper, prop, held));
						}
					}

					return undefined;
				};
				const getOwnPropertyDescriptorTrap = (target, prop, redact = true, access = null) => {
					// One answer per description: while this answer's descriptor traps run, each (member, listing, kept
					// reader) question answers once (see isReadRedacted) — the asks a fronted node's trap makes back
					// would otherwise re-walk the whole chain below it, exponentially in the fronting depth (#1728).
					redactionWalkBegin();
					try {
						return getOwnPropertyDescriptorTrapAnswer(target, prop, redact, access);
					} finally {
						redactionWalkEnd();
					}
				};

				/**
				 * @private
				 * @param {Object} target - Proxy target (wrapper)
				 * @param {boolean} [redact=true] - Withhold the keys the calling module may not read.
				 * @returns {Array<string|symbol>} Property keys
				 *
				 * @description
				 * Returns property keys from target (wrapper), impl, filtering internals.
				 */
				const ownKeysTrap = (target, redact = true) => {
					// A node a module kept, listing this one's members, says who it reads for: taken first, and handed to every
					// gate the listing makes (#661).
					const kept = takeCapturedAccess(wrapper);
					followModuleObject(wrapper, target);
					if (
						wrapper.____slothletInternal.mode === "lazy" &&
						!wrapper.____slothletInternal.state.materialized &&
						!wrapper.____slothletInternal.state.inFlight
					) {
						// Fire-and-forget — rejection suppressed to avoid unhandled-rejection event.
						/* v8 ignore next */
						ownThen(wrapper.___materialize(), undefined, () => {});
					}

					// A removed node lists nothing to an ungated reader (#1528/#1539): the listing below is the kept
					// content's, and a kept read answers it under the gate (the user ruling of 2026-12-28). Only what the
					// invariants force stays: a non-configurable own key of the target (a sealed node's shell holds its
					// sealed members, which the engine pinned there).
					if (wrapper.____slothletInternal.invalid && kept == null) {
						return filterList(Reflect.ownKeys(target), (key) => {
							const held = Objects.getOwnPropertyDescriptor(target, key);
							return held !== undefined && !held.configurable;
						});
					}

					// The listing is one access: who is making it is resolved by the first gate the listing makes, and
					// every later one takes that answer instead of reading the stack again (#744). The access begins here,
					// after the load's start above: what the load's synchronous start does is gated as the load, not as
					// whoever happens to be listing (#1212). Nothing of the reader's runs between the listing's own checks
					// — the trap is synchronous from gate to gate — so the answer is the one each gate's fresh resolution
					// would give.
					const access = beginAccess();
					try {
						// A sealed node holds its members on its shell (see preventExtensions), and a non-extensible target
						// must be listed exactly (proxy invariant). The invariant asks for the shell's keys, not their order: they
						// are listed as the node lists them open, which is the order they were made, as a closed object lists its
						// own (#971). A key the shell fixed before the node was closed is no earlier for it, and one only the shell
						// holds (its inspect hook) goes with the keys of its kind.
						if (!Reflect.isExtensible(target)) {
							const held = Reflect.ownKeys(target);
							if (Arrays.isArray(wrapper.____slothletInternal.impl)) return held;
							const heldKeys = setFrom(held);
							const ordered = filterList(listMembers(target, false, kept, access), (key) => SetMethods.has(heldKeys, key));
							const listed = setFrom(ordered);
							for (let ofIndex = 0; ofIndex < held.length; ofIndex++) {
								if (!SetMethods.has(listed, held[ofIndex])) listPush(ordered, held[ofIndex]);
							}
							return ordinaryKeyOrder(ordered);
						}
						return listMembers(target, redact, kept, access);
					} finally {
						endAccess(access);
					}
				};

				/**
				 * The keys an open node lists, in the order an object lists its own (#971).
				 * @private
				 * @param {Object} target - Proxy target.
				 * @param {boolean} redact - Withhold the keys the calling module may not read.
				 * @param {*} kept - The access a node a module kept is reading for (see takeCapturedAccess).
				 * @param {object|null} [access=null] - The access the listing is part of (see beginAccess): its first
				 *   gate resolves who is listing, and the rest take that answer.
				 * @returns {Array<string|symbol>} Property keys.
				 */
				const listMembers = (target, redact, kept, access = null) => {
					const keys = new Set();

					// An array-backed wrapper lists its array as it is now, in the array's own order (#602): not
					// the indices of the array it was built over (a reload replaces the impl) nor the element
					// wrappers it cached. The target's fixed keys are still reported, as the invariants require,
					// and so is a non-index member held on the wrapper (a mount under the array).
					const arrayImpl = wrapper.____slothletInternal.impl;
					if (Arrays.isArray(arrayImpl)) {
						// A non-extensible target must be listed exactly (proxy invariant).
						if (!Reflect.isExtensible(target)) return Reflect.ownKeys(target);
						for (let ofIndex = 0, ofList = Reflect.ownKeys(arrayImpl); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							SetMethods.add(keys, key);
						}
						for (let ofIndex = 0, ofList = Reflect.ownKeys(target); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							if (isFixedOnTarget(target, key)) SetMethods.add(keys, key);
						}
						for (let ofIndex = 0, ofList = Reflect.ownKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							const held = isArrayIndex(key) ? undefined : Objects.getOwnPropertyDescriptor(wrapper, key);
							if (held?.enumerable && !standsForInheritedMember(arrayImpl, key, held.value)) SetMethods.add(keys, key);
						}
						for (const key of setValues(keys)) {
							if (!isFixedOnTarget(target, key) && isReadRedacted(wrapper, key, kept, access)) SetMethods.delete(keys, key);
						}
						return setToArray(keys);
					}

					// A lazy folder that has not loaded yet lists its entries (#1248), before anything else: the
					// build knows them from the directory scan and handed them to the wrapper (`memberNames`), so
					// the listing names no child and hands out no value, and the members keep the scan's order —
					// a member written before the load lands on the wrapper and sorts after them. A module's own
					// exports are not listed here — they are known only once the folder loads, when its impl lists
					// them below — and an entry the scan already flattened into the folder is not in the names the
					// build handed over (a self-named or `addapi` file, a generic-named sole file, or the folder's
					// single other file), nor is one whose removal is queued for the load. A removed node holds
					// none (#1539): every invalidated wrapper lists nothing, as eager's removed node does — its
					// impl is gone and its scan stands in for a load that can never happen.
					const uw_memberNames =
						wrapper.____slothletInternal.mode === "lazy" &&
						!wrapper.____slothletInternal.state.materialized &&
						!wrapper.____slothletInternal.invalid &&
						wrapper.____slothletInternal.impl == null &&
						wrapper.____slothletInternal.memberNames
							? wrapper.____slothletInternal.memberNames
							: null;
					let uw_scanHoldsMember = false;
					if (uw_memberNames !== null) {
						for (const name of setValues(uw_memberNames)) {
							// A member whose last queued change removes it is gone from the listing the same way
							// (#1248), and one a deletion came before its latest write lists where the write put
							// it — from the wrapper below, after the scan's members, as the loaded folder lists it
							// (#1249 review). Any other member the wrapper holds lists here, where the scan put it:
							// a write or definition to a member the folder already has moves nothing, as on the
							// loaded folder — only a deletion moves a member.
							if (name !== wrapper.____slothletInternal.soleEntry) uw_scanHoldsMember = true;
							if (hasOwn(wrapper, name)) {
								if (unlistedByQueue(name) || movedByQueue(name)) continue;
								SetMethods.add(keys, name);
								continue;
							}
							if (!scanNameUnlisted(name)) SetMethods.add(keys, name);
						}
					}

					// A function target's own `length` / `name` come first, as on any function — after the entries
					// above, so a scanned member by either name keeps the scan's order (#1248). A lazy folder that
					// loaded as a namespace lists none, as the eager node does: its function target only stood in
					// while it loaded. A folder the scan knows a member of, and that holds no file it composes as
					// itself, lists none either (#1293): its loaded form is the namespace of those members, never a
					// function, so the stand-in's own `length` and `name` are keys the loaded node never lists —
					// eager and the loaded folder answer the members alone. The stand-in target is a bound function,
					// whose `length` and `name` are configurable, so the listing may leave them out without breaking
					// an invariant. A folder that holds a self-named or `addapi` file, a folder whose every scanned
					// name is the file it composes as its own module (Rule 8) or that has none, and a leaf keep the
					// function form: what they load as is not known until they load, and the loaded node may list
					// them (a function's own keys, #1230), but for one whose removal is queued for the load (#1260).
					const uw_loadsAsNamespace = uw_scanHoldsMember && !wrapper.____slothletInternal.selfFile;
					// A removed node lists none of the stand-in's own keys (#1539): the load that decided the
					// form never happens, and no invalidated wrapper lists a member, as eager's removed node —
					// its impl gone — lists none.
					const uw_listsAsFunction =
						!wrapper.____slothletInternal.invalid &&
						typeof target === "function" &&
						!wrapper.___loadedAsNamespace() &&
						!uw_loadsAsNamespace;
					if (uw_listsAsFunction) {
						// A key the node's value no longer holds as its own is not listed, as plain JS lists none
						// once it is deleted (#1355): the stand-in of a folder that has not loaded yet holds no
						// value and lists both, and a loaded node lists only what its value still holds.
						const uw_functionHolds = (key) => {
							const uw_impl = wrapper.____slothletInternal.impl;
							if (uw_impl == null || (typeof uw_impl !== "object" && typeof uw_impl !== "function")) return true;
							return onImpl(wrapper, (impl) => hasOwn(impl, key));
						};
						if (!unlistedByQueue("length") && uw_functionHolds("length")) SetMethods.add(keys, "length");
						if (!unlistedByQueue("name") && uw_functionHolds("name")) SetMethods.add(keys, "name");
					}

					// Add all target keys (wrapper or function), checking configurability: non-configurable properties (required by
					// proxy invariants) OR enumerable properties (child wrappers). A wrapper that is its own target lists its members
					// here, in the order they were made; a shell holds only keys it fixed, whenever that was, so they are listed
					// after the members the node holds, in their place among them if the node holds them too (#971).
					const addTargetKeys = () => {
						for (let ofIndex = 0, ofList = Reflect.ownKeys(target); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							// A member whose last queued change removes it is not listed, written on the wrapper
							// before the load or not (#1248); the queue holds nothing once the folder has loaded.
							if (unlistedByQueue(key)) continue;
							const descriptor = Objects.getOwnPropertyDescriptor(target, key);
							if (!descriptor.configurable || descriptor.enumerable) {
								SetMethods.add(keys, key);
							}
						}
					};
					// A wrap-on-set live view (#495) holds its members on its object, which lists them in the order they were made: the
					// object's keys come first, and what the node holds beside them (a cache of a member, a member it fixed) after.
					const liveView = (() => {
						const held = wrapper.____slothletInternal.impl;
						return (
							wrapper.____slothletInternal.deferChildAdopt === true &&
							held !== null &&
							held !== undefined &&
							(typeof held === "object" || typeof held === "function") &&
							!Arrays.isArray(held) &&
							!util.types.isProxy(held) &&
							!MapMethods.has(FRAMEWORK_WRITES, wrapper)
						);
					})();
					if (target === wrapper && !liveView) addTargetKeys();

					// The members the node holds itself are on the wrapper, the shell being the target. A member defined
					// non-enumerable on the node is listed too, as an object lists every key of its own (#971); the wrapper holds
					// no key of the framework's but its reserved names.
					const addWrapperKeys = () => {
						if (target === wrapper) return;
						for (let ofIndex = 0, ofList = Reflect.ownKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							// A member whose last queued change removes it is not listed (#1248); the queue holds
							// nothing once the folder has loaded.
							if (unlistedByQueue(key)) continue;
							if (!isFrameworkReservedKey(key)) SetMethods.add(keys, key);
						}
					};
					// A class instance the node holds as it is keeps its members in the order they were made, the ones written
					// or defined through the node included (they land on it): it is listed first, as the instance lists itself
					// (#971). The wrapper holds no member of its own there but what was written through the node.
					const instanceFirst = definesOnInstance(wrapper) || liveView;
					// A node a merge-replace carries the host's members on (#1732) holds them in a layer: the
					// wrapper holds their caches, and the order a reader made them in is the readers', not
					// the members'. The layer's order is the listing's, as the twin's is, and what the wrapper
					// holds beside the layer's members follows, in the order it was made.
					const carriedLayer = isCarryLayer(wrapper.____slothletInternal.impl);
					if (!instanceFirst && !carriedLayer) addWrapperKeys();

					// Add impl keys
					const implKeys =
						wrapper.____slothletInternal.impl &&
						(typeof wrapper.____slothletInternal.impl === "object" || typeof wrapper.____slothletInternal.impl === "function")
							? onImpl(wrapper, (impl) => Reflect.ownKeys(impl))
							: [];
					// Framework metadata keys ride on a lazy impl (they survive adoption's metadataKeys skip)
					// but are not api members — leaking them made lazy enumeration differ from eager for the
					// same module. Filtered by exact name, never by prefix, so a user module exporting an
					// underscore-prefixed member keeps it enumerable in both modes.
					for (let ofIndex = 0, ofList = implKeys; ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						// A function impl's own `prototype` is listed as on the function itself; the bound-function
						// proxy target has none whose invariants it could break (see createNamedProxyTarget).
						if (!SetMethods.has(reservedKeysOwn.IMPL_METADATA_KEYS, key)) {
							SetMethods.add(keys, key);
						}
					}
					if (instanceFirst || carriedLayer) addWrapperKeys();
					if (target !== wrapper || liveView) addTargetKeys();

					// Withhold keys whose terminal value this caller may not read, so enumeration cannot
					// disclose the shape of a namespace the caller has no access to. Non-configurable own
					// keys of the target must still be reported (proxy invariant), so they are never
					// filtered — they are framework internals, never gated user data.
					if (redact) {
						for (const key of setValues(keys)) {
							const targetDesc = Objects.getOwnPropertyDescriptor(target, key);
							if (targetDesc && !targetDesc.configurable) continue;
							if (isReadRedacted(wrapper, key, kept, access, true)) SetMethods.delete(keys, key);
						}
					}

					// A function lists the keys of its kind in the order its engine lists them on a twin of that kind
					// (FUNCTION_KIND_ORDERS, #1230), before the members added to it: the members are gathered from the
					// target, the wrapper and the impl, so they are put after those keys once every key is known. The kind
					// is the impl's, where the impl is a plain function of its own; a node whose value the kind cannot be
					// read off (an in-memory module object, a not-yet-loaded leaf) lists as a plain function. A node
					// lacking one of the keys (an async function's `prototype`, an arrow's) lists the ones it has. A
					// member of a folder that has not loaded yet keeps the scan's order instead (#1248): the kind's order
					// is the loaded node's, and the members are the scan's until the folder loads.
					if (uw_listsAsFunction && (SetMethods.has(keys, "length") || SetMethods.has(keys, "name") || SetMethods.has(keys, "prototype"))) {
						const uw_impl = wrapper.____slothletInternal.impl;
						// A layer (a composed function default, or the layer a merge-replace carries the host's
						// members in, #1732) stands for the function under it: the kind is that function's, so
						// the listing keeps the engine's order for it, as the twin's is.
						const uw_kindFn =
							typeof uw_impl === "function" && !isModuleProxy(uw_impl)
								? isCompositionLayer(uw_impl)
									? layerUnderlying(uw_impl)
									: uw_impl
								: null;
						const uw_kind = uw_kindFn !== null ? functionKind(uw_kindFn) : "plain";
						const { order: uw_kindOrder, keys: uw_known } = FUNCTION_KIND_ORDERS.get(uw_kind);
						const uw_ordered = [];
						for (let ofIndex = 0; ofIndex < uw_kindOrder.length; ofIndex++) {
							const key = uw_kindOrder[ofIndex];
							if (SetMethods.has(keys, key) && !(uw_memberNames !== null && SetMethods.has(uw_memberNames, key))) listPush(uw_ordered, key);
						}
						for (const key of setValues(keys)) {
							// A member of a folder that has not loaded yet is listed even when the kind knows its
							// name: the kind's order skipped it above, and the scan's order is where it goes.
							if (!SetMethods.has(uw_known, key) || (uw_memberNames !== null && SetMethods.has(uw_memberNames, key)))
								listPush(uw_ordered, key);
						}
						return ordinaryKeyOrder(uw_ordered);
					}
					return ordinaryKeyOrder(setToArray(keys));
				};

				/**
				 * @private
				 * @param {Object} target - Proxy target (wrapper)
				 * @param {string|symbol} prop - Property name
				 * @param {unknown} value - Value to assign
				 * @param {object|function} [receiver] - The receiver the write was made on, when the language handed one
				 *   that is not the node itself (#1278).
				 * @returns {boolean} True when set succeeds
				 *
				 * @description
				 * Allows attaching properties directly to callable proxies.
				 */
				const setTrap = (target, prop, value, receiver) => {
					// A write the language hands a receiver of its own lands on that receiver (#1278): nothing of the node's
					// changes, so none of the node's write handling below runs for it (see writeOnReceiver).
					if (receiverIsForeign(wrapper, receiver)) return writeOnReceiver(wrapper, target, prop, value, receiver);
					// The framework's own writes (the build, a sibling file merged onto the node) change only the node:
					// composing never changes a module's value (#1394). Decided once, here, for every route below.
					const ownWrite = wrapper.____slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, wrapper);
					// A member written can be one a front's path answers by (see `pathPlace` in run): its cache answers by it.
					wrapper.____slothlet._bumpFrontEpoch();
					// A view `self` handed out stands for its node: the node is what is stored (#625).
					value = unwrapSelfView(value);
					// A node a delete or a removal took off the tree stands for nothing: storing it back, under any key or
					// into an array, is refused before anything is stored. The framework's own writes are not a put-back.
					if (!ownWrite) wrapper.____slothlet.handlers.apiManager.refuseRetiredPutBack(value, wrapper);
					// A write through a stale view of a node a removal or a delete took off the tree dies with the node
					// for the host and for code no module's call accounts for (the row's spec in #495's suite; the ruling
					// of 2026-12-28 keeps the node's content for reads, not for a host write): nothing lands on the node
					// or on what it held, and the write is absorbed silently. A module's write through a kept reference
					// is decided as any write is — the rules of the member's path answer it, and what they allow lands on
					// the kept content, as the kept object goes on being the object it was (#2533; the kept-object rows of
					// the run-exact-key-deny suite). The framework's own writes are not a stale view's (see `ownWrite`),
					// and a put-back of a retired node was refused above.
					if (wrapper.____slothletInternal.invalid && !ownWrite) {
						const identity = wrapper.____slothlet.contextManager?.getCallerIdentity?.(wrapper.____slothlet.instanceID);
						if (!identity?.currentWrapper) return true;
					}
					// A value another module or the host writes onto the node is theirs, handed to this one (#597).
					markWritten(wrapper, value);
					// An object written after the api was built is data (#826).
					wrapper.___markAssignedData(value);
					if (
						wrapper.____slothletInternal.mode === "lazy" &&
						!wrapper.____slothletInternal.invalid &&
						!wrapper.____slothletInternal.state.materialized &&
						!wrapper.____slothletInternal.state.inFlight
					) {
						wrapper.___materialize();
					}
					// A deletion of the member queued for the load is behind this write, which lands at once: the member
					// ends as the written one, as on the plain object (#653), and — a deletion having come before it —
					// lists where the write put it, after the scan's members (#1249 review). The load still starts, so
					// the member the module holds is there to be written over. The queue is touched only once the write
					// lands on this node (`landed`): a write refused, or one a run keeps in its own record, leaves the
					// removal queued (#1335).
					const queuedDelete =
						wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized && hasQueuedDelete(prop);
					const landed = () => {
						if (!queuedDelete) return;
						SetMethods.add((wrapper.____slothletInternal.writtenAfterDelete ??= new Set()), prop);
						wrapper.___dropQueuedChange("deleteProperty", prop);
					};
					// A node of a run's tree changes values the instance's tree shares: what it writes stays on the node itself.
					const runTreeNode = inRunTree(wrapper);
					if (runTreeNode) ownRunTreeArray(wrapper);
					// Keys that must not be settable from outside — every name with the framework's prefix, which would shadow
					// the wrapper's own members and state, or read-only informational accessors whose values come from
					// ____slothletInternal. Silently absorb the write so no TypeError leaks key existence.
					// ___materialize is exempted: the framework writes it directly on the target.
					// Module code meets the write rules first, so an assignment is refused as a definition is (#625).
					if (
						(SetMethods.has(UnifiedWrapper.INTERNAL_KEYS, prop) ||
							(isFrameworkName(prop) &&
								!SetMethods.has(reservedKeysOwn.IMPL_METADATA_KEYS, prop) &&
								!(isFrameworkMarkerKey(prop) && isFrameworkInternal(wrapper)))) &&
						prop !== "___materialize"
					) {
						assertOwnedWrite(wrapper, prop);
						return true;
					}
					// `node.__proto__ = x` on a node fronting a module's own object runs the language's own `__proto__` setter, as
					// the same assignment to the object does (#757): an object or null sets the prototype, through the setPrototypeOf
					// trap and its checks, anything else is ignored. A `__proto__` member the object holds is written as a member.
					if (prop === "__proto__" && !hasOwn(wrapper, prop) && moduleObjectOf(wrapper) !== null) {
						Reflect.apply(OBJECT_PROTO_SETTER, wrapper.____slothletInternal.proxy, [value]);
						return true;
					}
					// A sealed callable node takes no new member, as a sealed function does not: its members were
					// fixed on the shell when it was sealed, and reflection answers from there.
					if (!Reflect.isExtensible(target) && !hasOwn(target, prop)) return false;
					// A member fixed read-only on a frozen shell takes no write, as on a frozen object: refused before the node's
					// own state changes, so a read of it still answers what the shell holds (#667).
					if (!Arrays.isArray(target) && isFixedReadOnly(target, prop)) return false;
					// A closed function node holds its own `length` and `name` read-only yet configurable, so a write is refused
					// as the function refuses it, before the node's own state changes (#1634).
					if (typeof target === "function" && !Reflect.isExtensible(target)) {
						const held = Reflect.getOwnPropertyDescriptor(target, prop);
						if (held !== undefined && "value" in held && held.writable === false) return false;
					}
					// A callable `then` would make the node awaitable (#571), so assigning one is refused; a `then`
					// holding data is an ordinary member and reads back.
					if (prop === "then" && isAwaitableThen({ value })) {
						throw new wrapper.____SlothletError("API_MEMBER_THEN_RESERVED", { path: segmentsOf(wrapper.____slothletInternal.apiPath) });
					}
					// A module writes only under the subtree it owns, below the top level of `self` as at it (#625). A
					// framework-reserved key is the framework's own state: the built-in write rules keep modules off it.
					const deferredToLoad = assertOwnedWrite(wrapper, prop);

					// An array-backed wrapper fronts its array: a write (an index, `length`, or what `push`/`splice`
					// do through it) lands on the array, exactly as it would on the array (#602). That is the
					// current impl, which an eager reload replaces under a held reference, not the proxy target.
					// A cached element wrapper at that index is dropped, so the next read resolves the new value.
					if (Arrays.isArray(wrapper.____slothletInternal.impl)) {
						const arrayImpl = wrapper.____slothletInternal.impl;
						// A non-extensible array takes no new index, as on the array itself; reflection answers from
						// the target then (see ownKeysTrap), so a write may not grow what it cannot report.
						if (!Reflect.isExtensible(target) && !Reflect.has(target, prop)) return false;
						// A fixed key of the target that takes no write (a frozen array's index or `length`) refuses
						// it before the array is touched: the proxy may not report a write its target cannot hold.
						if (isFixedReadOnly(target, prop)) return false;
						// A position at or past a read-only `length` takes no write, as on the array: the shell pins the length.
						if (isPastFixedLength(target, prop)) return false;
						// An array method moving an element (`shift`, `splice`, `reverse`, `sort`) reads it through this
						// proxy and gets its element wrapper back; the array keeps holding the element itself.
						// An element taken out of the array (`shift`, `pop`) reports the array's own path, so it counts too.
						const moved = resolveWrapper(value);
						const arrayPath = wrapper.____slothletInternal.apiPath;
						const movedPath = moved?.____slothletInternal.apiPath;
						const isOwnElement =
							moved !== null &&
							(movedPath === arrayPath || (movedPath == null ? undefined : StringMethods.startsWith(movedPath, `${arrayPath}.`))) &&
							"sourceValue" in moved.____slothletInternal;
						// A full-isolation run's `self` writing the array (see runWrite): every check above has passed, and the
						// write goes to the run's own copy of the array instead of the module's.
						const runSink = takeRunWrite(wrapper, prop);
						if (runSink !== null) return runSink({ op: "set", value });
						wrapper.____slothlet.handlers.apiManager.noteOverwritten(wrapper, prop);
						const written = Reflect.set(arrayImpl, prop, isOwnElement ? moved.____slothletInternal.sourceValue : value);
						// A sealed member reports its elements from its shell (see the preventExtensions trap): a new
						// `length` takes the shell's configurable elements past it away, as it did the array's. A length
						// write the array refuses can still have removed the elements above a fixed one, so the shell
						// follows what the array holds either way (#603 review).
						if (prop === "length" && Arrays.isArray(target) && !Reflect.isExtensible(target))
							Reflect.set(target, "length", arrayImpl.length);
						if (!written) return false;
						landed();
						if (hasOwn(wrapper, prop)) delete wrapper[prop];
						// An element moved by an array method keeps its node at the index it lands on: the node holds what was
						// written through it, which a fresh node over the module's element would not (#603 review).
						if (isOwnElement && isPosition(prop)) {
							Objects.defineProperty(wrapper, prop, {
								__proto__: null,
								value: moved.____slothletInternal.proxy,
								writable: false,
								enumerable: true,
								configurable: true
							});
						}
						return true;
					}

					const internalKeys = setFrom(["___materialize"]);
					// An array node reads and lists its members through its array target. A member beside the elements
					// (a sibling file of a self-named array) is held by the array's composition layer, where those reads
					// find it; the module's own array is never written to (#585 review).
					const uw_arrayImpl = wrapper.____slothletInternal.impl;
					// An element or `length` is the array's own: written to it (through its layer, which passes it on),
					// as a write to the array would be, so its length and elements follow (#585 review).
					if (
						Arrays.isArray(uw_arrayImpl) &&
						(prop === "length" || (typeof prop === "string" && RegExpMethods.exec(/^(?:0|[1-9]\d*)$/, prop) !== null))
					) {
						landed();
						return Reflect.set(uw_arrayImpl, prop, value);
					}
					if (
						!SetMethods.has(internalKeys, prop) &&
						Arrays.isArray(uw_arrayImpl) &&
						isCompositionLayer(uw_arrayImpl) &&
						!(typeof prop === "string" && RegExpMethods.exec(/^(?:0|[1-9]\d*)$/, prop) !== null)
					) {
						landed();
						holdMember(uw_arrayImpl, prop, value);
						return true;
					}
					if (!SetMethods.has(internalKeys, prop)) {
						// A full-isolation run's `self` writing a node of the tree the run reads but does not own yet (see
						// runWrite): the run's own record decides what takes the write first (#1493). A member it holds as
						// its data — one the run redefined over the node's accessor, or wrote, or removed — keeps the write
						// in the run, and the node's own accessor answers nothing for it (#1601); one it defined read-only,
						// or as an accessor with no setter, refuses; and the node decides for a member the record has
						// nothing for (one it reports read-only refuses as it would here, #1493). A member the record holds
						// as an accessor runs its setter here, as the node's own answers it (#1601).
						const pendingRunWrite = runShared.RUN_WRITE;
						const runSink = takeRunWrite(wrapper, prop);
						if (runSink !== null) {
							const recordWritable = pendingRunWrite.recordWritable;
							if (recordWritable === false) return false;
							if (recordWritable === true && pendingRunWrite.recordData === true) {
								const runModuleObject = moduleObjectOf(wrapper, prop);
								if (runModuleObject !== null && !hasOwn(runModuleObject, prop) && !Reflect.isExtensible(runModuleObject)) return false;
								return keepRunSet(wrapper, prop, value, runSink);
							}
							if (recordWritable !== true && !reportsWritable(wrapper, prop)) return false;
						}
						// The write was admitted while the node had not loaded, held to the load (deferredToLoad, #2379): the
						// rules answered for it, and whether the member the node's file holds turns out private is still the
						// load's to answer. It is made as a queued change, whose replay runs the loaded node's own check —
						// eager's answer — instead of landing on the node before it has loaded, as a write through a stand-in
						// for it is (#653).
						if (deferredToLoad && wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized) {
							wrapper.___queueStandInChange({ chain: [], op: "set", prop, payload: value });
							return true;
						}
						// An accessor the node holds answers a write as it would on an object: its setter runs, and an
						// accessor with no setter refuses the write (#585 review). The node's accessors are the module's
						// (adopted, or merged in from an addapi file or a collision) or a live forward to the impl, and
						// every one of them sets through its own setter.
						const ownAccessor = Objects.getOwnPropertyDescriptor(wrapper, prop);
						// A forward a node of a run's tree keeps to its live value would write the module's value: the node holds
						// the write itself instead. A module's own accessor runs its setter on the node, as anywhere. A member
						// holding neither half of its own — a half of another node or member runs as whoever runs it (#1470) —
						// is the forward's to answer as well: the run's own tree reads what the live value reads.
						const forwardsToShared =
							runTreeNode &&
							ownAccessor !== undefined &&
							!("value" in ownAccessor) &&
							!ownHalf(ownAccessor.get) &&
							!ownHalf(ownAccessor.set);
						// A full-isolation run's `self` writing a member a framework forward keeps to a live impl member (a
						// class-instance member the host wrote, #589): the forward would land the write on the impl itself.
						// It is kept in the run's record instead, as a write to a data member is (#1625) — the checks and the
						// record are the shared ones below, so the accessor's setter does not run for the write.
						const isFrameworkForward =
							ownAccessor !== undefined &&
							!("value" in ownAccessor) &&
							(WeakSetMethods.has(INSTANCE_FORWARDERS, ownAccessor.get) || WeakSetMethods.has(LIVE_FORWARDERS, ownAccessor.get));
						// A write a run keeps for a member the build adopted from the module's object is decided by the run (it
						// took the accessor as of its start), so the node's trap does not ask the module's object again.
						const forwardRunSink =
							isFrameworkForward ||
							(ownAccessor !== undefined && !("value" in ownAccessor) && isModuleAdoptedAccessor(wrapper, prop, ownAccessor))
								? runSink
								: null;
						if (ownAccessor && !("value" in ownAccessor) && !forwardsToShared && forwardRunSink === null) {
							// An accessor the build took from the module's own object is decided by it while it holds it: one
							// the module deleted, or replaced with another, no longer decides the write, as on the object the
							// accessor was taken from (#1823). An accessor defined at runtime, on the node or kept by a
							// reload, is the node's own and decides as it did — and so does a forward the node keeps to a
							// live value. An accessor a collision merged in is asked of the object it came from.
							const decision = runTreeNode ? null : moduleWriteDecision(wrapper, prop, ownAccessor);
							if (decision === null || decision.data !== true) {
								const replaced = decision !== null && decision.replaced;
								const set = replaced ? decision.set : ownAccessor.set;
								if (typeof set !== "function") return false;
								landed();
								if (replaced) wrapper.___runAccessor(set, wrapper.____slothletInternal.proxy ?? wrapper, [value]);
								else FunctionMethods.call(set, wrapper.____slothletInternal.proxy ?? wrapper, value);
								return true;
							}
						}
						if (runSink !== null) {
							const runModuleObject = moduleObjectOf(wrapper, prop);
							if (runModuleObject !== null && !hasOwn(runModuleObject, prop) && !Reflect.isExtensible(runModuleObject)) return false;
							return keepRunSet(wrapper, prop, value, runSink);
						}
						const isObjectOrFunctionValue = value !== null && (typeof value === "object" || typeof value === "function");

						// Primitive (or null) write against a LIVE-IDENTITY wrapper's live impl object
						// (#340): land the write on `impl` itself — the same target primitive reads already
						// resolve from — and (re)define a live forwarding accessor at this key instead of a
						// frozen static snapshot, so the property stays two-way live with `impl` exactly like
						// the eager-adoption accessor `___adoptImplChildren` defines. An existing accessor's
						// own setter already does this — invoking it here rather than deleting+redefining
						// avoids stomping it with a static value.
						//
						// Scoped to a live-identity wrapper (`deferChildAdopt`, or an EventEmitter-derived
						// impl) — mirrors ___adoptImplChildren's own analogous accessor, which is scoped the
						// same way for the same reason. An ORDINARY wrapper's impl remains a real object
						// reference after adoption (adoption only deletes the specific keys it moved onto the
						// wrapper), so without this scoping a plain `api.ns.newProp = 1` on an unrelated
						// namespace would silently forward into and mutate that namespace's internal impl
						// object instead of storing on the wrapper like the rest of this trap does — and the
						// new property would never be visible to api.leaves()'s ownership tracking, which only
						// walks impl at adoption time. When there is no live impl to forward to, or the
						// wrapper isn't a live-identity one (e.g. the root api tree, an ordinary namespace, or
						// a wrapper not yet materialized), fall through unchanged to the original static-value
						// behavior below.
						if (!isObjectOrFunctionValue) {
							const liveImpl = wrapper.____slothletInternal.impl;
							// A node the impl fronts is checked first and answers the question alone: the write delegates
							// to it (see below), and the checks after it — an EventEmitter's, a class instance's — would
							// walk the fronted node's proxy per property, whose every read runs the chain of node traps
							// below (#1394). The fronted node's own trap does its own checks when the write
							// reaches it.
							const isLiveIdentityWrapper =
								resolveWrapper(liveImpl) !== null ||
								wrapper.____slothletInternal.deferChildAdopt ||
								(EventEmitter && inherits(liveImpl, EventEmitter)) ||
								isClassInstance(liveImpl) ||
								// A module's own Proxy, or a stand-in for one, is the value the module holds: the write goes to
								// it and its traps decide, as a write to that value does (#1394). A member a layer holds itself
								// is the node's own and stays off this path (see moduleProxyRoute). ___writeImplMember routes
								// the Proxy's members through the Proxy (see ___implAccessor), so a trap that refuses or
								// throws is honoured. The framework's own writes stay off this path (see ownWrite above).
								(!ownWrite && moduleProxyRoute(liveImpl, prop) !== null);
							const hasLiveImpl =
								!runTreeNode &&
								isLiveIdentityWrapper &&
								liveImpl !== null &&
								liveImpl !== undefined &&
								(typeof liveImpl === "object" || typeof liveImpl === "function");
							if (hasLiveImpl) {
								// A node the impl fronts takes the write as itself (#1394): the fronted node's own
								// trap answers — its checks, its refusals and its routing included — and nothing lands on
								// this node's shell. No forwarder is defined: a read or a later write through this node
								// answers through the fronted one, as reads already do.
								const fronted = frontedProxyOf(liveImpl);
								if (fronted !== null) {
									const setSucceeded = delegatedChangeOf(wrapper, liveImpl, fronted, (target) => Reflect.set(target, prop, value));
									if (!setSucceeded) return false;
									landed();
									if (hasOwn(wrapper, prop)) delete wrapper[prop];
									return true;
								}
								// Reflect.set's boolean result matters: a non-writable/sealed impl fails the
								// write silently (no throw) and must not be reported as a successful assignment
								// — that would suppress the strict-mode TypeError a real object write would raise.
								// A setter the impl holds runs as the module the node belongs to, never as the writer (#597).
								const setSucceeded = wrapper.___writeImplMember(prop, value);
								if (!setSucceeded) return false;
								landed();
								const existingDescriptor = Objects.getOwnPropertyDescriptor(wrapper, prop);
								if (!existingDescriptor || typeof existingDescriptor.set !== "function") {
									const forward = () => {
										const currentImpl = wrapper.____slothletInternal.impl;
										return currentImpl ? wrapper.___readImplMember(prop) : undefined;
									};
									if (isClassInstance(liveImpl)) WeakSetMethods.add(INSTANCE_FORWARDERS, forward);
									else WeakSetMethods.add(LIVE_FORWARDERS, forward);
									Objects.defineProperty(wrapper, prop, {
										__proto__: null,
										get: forward,
										set: (newValue) => {
											const currentImpl = wrapper.____slothletInternal.impl;
											if (currentImpl) wrapper.___writeImplMember(prop, newValue);
										},
										enumerable: true,
										configurable: true
									});
								}
								return true;
							}
						} else if (
							!runTreeNode &&
							(wrapper.____slothletInternal.deferChildAdopt ||
								// A node the impl fronts is live the same way: an object write delegates to it, as the same
								// write on it would (#1394). The impl may be the fronted node's proxy or the
								// wrapper instance itself (a `self` view unwraps to it, #625) — resolveWrapper answers
								// for both.
								resolveWrapper(wrapper.____slothletInternal.impl) !== null ||
								// A module's own Proxy is the value the module holds: an object write goes to it and its traps
								// decide, as one to that value does — the next read wraps what the target holds (#1394). A
								// member a layer holds itself stays off this path (see moduleProxyRoute). The framework's
								// own writes stay off this path (see ownWrite above).
								(!ownWrite && moduleProxyRoute(wrapper.____slothletInternal.impl, prop) !== null) ||
								(isClassInstance(wrapper.____slothletInternal.impl) &&
									!(EventEmitter && inherits(wrapper.____slothletInternal.impl, EventEmitter))))
						) {
							// Object/function write against a wrap-on-set LIVE VIEW (#495): land it on the live
							// impl exactly like the primitive branch above, rather than wrap-on-set onto the
							// wrapper. getTrap then serves it back lazily wrapped FROM impl, so the underlying
							// object sees the write and the view never shadows a later raw update of the key.
							// Any own property cached at this key (a child wrapper from an earlier read) is
							// dropped so the next read re-resolves from impl. A class-instance impl is live the same way
							// (#589, #590): its methods read the field the write sets. An EventEmitter-derived module
							// export is not, and its object writes stay userAssigned wrapper overrides that survive
							// reload (O15).
							const liveImpl = wrapper.____slothletInternal.impl;
							if (liveImpl !== null && (typeof liveImpl === "object" || typeof liveImpl === "function")) {
								// A node the impl fronts takes the object write as itself (#1394), depth-guarded
								// as the primitive write is.
								const fronted = frontedProxyOf(liveImpl);
								if (fronted !== null) {
									if (!delegatedChangeOf(wrapper, liveImpl, fronted, (target) => Reflect.set(target, prop, value))) return false;
									landed();
									if (hasOwn(wrapper, prop)) delete wrapper[prop];
									return true;
								}
								if (!wrapper.___writeImplMember(prop, value)) return false;
								landed();
								if (hasOwn(wrapper, prop)) delete wrapper[prop];
								return true;
							}
						}

						// A node built from a copy of a module's own object (an exported plain object, or one inside it) writes to
						// that object too, as the same assignment to the object does, so the module's code reads what was written
						// (#746). The object refusing the write (a member it holds read-only) refuses it here, before the node
						// changes.
						const moduleObject = ownWrite || runTreeNode ? null : moduleObjectOf(wrapper, prop);
						if (moduleObject !== null && !writeModuleObject(wrapper, moduleObject, prop, value)) return false;
						// A member defined read-only through the node takes no assignment, as on an object (#749).
						if (
							!ownWrite &&
							(wrapper.____slothletInternal.readOnlyKeys ? SetMethods.has(wrapper.____slothletInternal.readOnlyKeys, prop) : false) &&
							hasOwn(wrapper, prop)
						)
							return false;

						// A writable member written the value it holds keeps what stands there, as at the root: nothing is stored and no
						// reload has a write to keep (#2536). The module's own object has taken the write above.
						const before = ownWrite || runTreeNode || queuedDelete ? undefined : heldMemberDescriptor(wrapper, prop);
						if (before !== undefined && reportsWritable(wrapper, prop) && memberUnchanged(before, { __proto__: null, value }, true))
							return true;

						// A member the node already holds is replaced where it stands (the definition below), so it keeps its
						// place among the node's keys, as an assignment to an object's member does (#746).
						// Wrap-on-set: give an assigned function OR object the SAME context-preserving wrapper
						// construction api.add()/child-adoption uses, so its methods get working self/context AND
						// its nested terminal values are permission read-gated exactly like a build-mounted leaf
						// object — the docs' `self.X = …` promise (#329). Data objects are wrapped too: a raw
						// object bypasses read-gating (the parent's get trap only gates its own terminal props),
						// so wrapping is required for permission parity with build-mounted data.
						//
						// This trap is shared with the framework's own build (modes-processor scaffolds namespace
						// containers via `api[categoryName] = {}`), so wrap-on-set applies ONLY to genuine user
						// assignments made OUTSIDE a build: during a build (____buildDepth > 0) the value is stored
						// raw, exactly as before, so scaffolding is untouched. A user assignment is additionally
						// tagged `userAssigned` so a later selective reload preserves it verbatim instead of merging
						// the reloaded module's content into it. Skipped either way: primitives; opaque built-ins
						// (___createChildWrapper returns null); native proxies and existing wrappers (never iterate
						// a version dispatcher's traps — mirrors ___adoptImplChildren's proxy skip).
						const inBuild = wrapper.____slothlet.____buildDepth > 0;
						const stored = inBuild ? value : wrapper.___wrapOnSet(prop, value);
						// A member defined `configurable: false` keeps its attributes: a writable one takes the new value where it
						// stands, a read-only one refuses the write, as on an object (#936).
						const fixedHere = Objects.getOwnPropertyDescriptor(wrapper, prop);
						if (fixedHere !== undefined && !fixedHere.configurable) {
							if (!("value" in fixedHere) || !fixedHere.writable) return false;
							if (!Reflect.defineProperty(wrapper, prop, { __proto__: null, value: stored })) return false;
						} else if (fixedHere !== undefined && "value" in fixedHere)
							// An assignment to a member the node already holds changes only its value, as [[Set]] does on an
							// object: every attribute the member has stays, enumerable included (#1287).
							Objects.defineProperty(wrapper, prop, {
								__proto__: null,
								value: stored,
								writable: fixedHere.writable,
								enumerable: fixedHere.enumerable,
								configurable: true
							});
						else
							Objects.defineProperty(wrapper, prop, {
								__proto__: null,
								value: stored,
								writable: false,
								enumerable: true,
								configurable: true
							});
						landed();
						if (runTreeNode) markRunTreeHeld(wrapper, prop);
						// Remember a genuine user assignment by key, so adopting a (re)materialized impl never mistakes
						// it for a stale module child and clears it (#543). Build-time scaffolding is not recorded.
						if (!inBuild) {
							if (!wrapper.____slothletInternal.userAssignedKeys) wrapper.____slothletInternal.userAssignedKeys = new Set();
							SetMethods.add(wrapper.____slothletInternal.userAssignedKeys, prop);
						}
					} else {
						// For internal properties, just assign directly: on the wrapper for a namespace node, whose target
						// is a shell (#609), and on the function target of a callable one.
						(typeof target === "function" ? target : wrapper)[prop] = value;
					}
					return true;
				};

				/**
				 * The descriptor a definition of a member the node's own store holds puts on the store (#2148): a partial
				 * definition keeps the member as it is, as on an object — but the store holds an assigned member
				 * read-only (the traps arbitrate its writability), so a definition that leaves `writable` out takes the
				 * member's logical one for the store, not the store's own.
				 * @param {object} wrapper - The node's wrapper.
				 * @param {string|symbol} prop - The member.
				 * @param {PropertyDescriptor} descriptor - What the definition asked for.
				 * @returns {PropertyDescriptor} What the store takes.
				 * @private
				 */
				const storeDescriptorOf = (wrapper, prop, descriptor) => {
					if ("get" in descriptor || "set" in descriptor || "writable" in descriptor) return descriptor;
					const held = Reflect.getOwnPropertyDescriptor(wrapper, prop);
					if (held === undefined || !("value" in held)) return descriptor;
					return { __proto__: null, ...descriptor, writable: reportsWritable(wrapper, prop) };
				};

				// A class's own `prototype` is read-only and not configurable, and a definition of a node that would make it
				// configurable or enumerable, an accessor, writable or another value is refused, as a class refuses it (#1652).
				const refusesClassPrototype = (prop, descriptor) => {
					if (prop !== "prototype") return false;
					const fn = functionOf(wrapper.____slothletInternal.impl);
					if (fn === null) return false;
					const base = isCompositionLayer(fn) && layerForwards(fn, prop) ? layerUnderlying(fn) : fn;
					const held = Objects.getOwnPropertyDescriptor(base, prop);
					if (held === undefined || held.configurable || !("value" in held) || held.writable) return false;
					if (descriptor.configurable === true || descriptor.enumerable === true || "get" in descriptor || "set" in descriptor) return true;
					return descriptor.writable === true || ("value" in descriptor && !Objects.is(descriptor.value, held.value));
				};

				// A function's own `prototype` is fixed on the shell when the node first describes it (see the description trap), so a
				// definition or removal of it made before any description is decided as it is after: the description runs first, for
				// the node's own sake, and the engine's check then finds the member fixed.
				const fixPrototypeFirst = (target, prop) => {
					if (prop === "prototype" && typeof target === "function" && !hasOwn(target, "prototype"))
						getOwnPropertyDescriptorTrap(target, prop, false);
				};

				/**
				 * @private
				 * @param {Object} target - Proxy target (wrapper)
				 * @param {string|symbol} prop - Property name to delete
				 * @returns {boolean} True when deletion succeeds
				 *
				 * @description
				 * Handles property deletion from wrapper proxies, removing from wrapper and impl.
				 */
				/**
				 * @private
				 * @param {Object} target - Proxy target
				 * @param {string|symbol} prop - Property name
				 * @param {PropertyDescriptor} descriptor - Descriptor to define
				 * @returns {boolean} Whether the property was defined
				 *
				 * @description
				 * An array-backed wrapper defines on its current array, as `set` writes there (#602): the proxy
				 * target is the array the wrapper was built over, which an eager reload replaces under a held
				 * reference. What the proxy invariants tie to the target (a non-extensible target, a key fixed on
				 * it, a non-configurable definition) is defined on the target too; the definition is checked
				 * against both first, so one refusing it leaves both unchanged. Any other wrapper defines on its
				 * target.
				 */
				const definePropertyTrap = (target, prop, descriptor) => {
					const arrayImpl = wrapper.____slothletInternal.impl;
					// A deletion of the member queued through a stand-in is behind this definition, which lands at once: the
					// member ends as the defined one, as on the plain object (#653). The removal comes off the queue only
					// once the definition has landed (#1335).
					const landed = () => {
						if (wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized)
							wrapper.___dropQueuedChange("deleteProperty", prop);
					};
					if (!Arrays.isArray(arrayImpl) || arrayImpl === target) {
						if (!Reflect.defineProperty(target, prop, descriptor)) return false;
						landed();
						if (Arrays.isArray(arrayImpl) && hasOwn(wrapper, prop)) delete wrapper[prop];
						return true;
					}
					// A key of the module's own array is defined on that array; a composed node's other members (a sibling file,
					// a named export) live on its composition layer, which holds them.
					const underlying = layerUnderlying(arrayImpl);
					// A `length` the layer holds (a named export that won the slot) is the layer's, as the get trap reads it.
					const layerHoldsLength =
						prop === "length" && isCompositionLayer(arrayImpl) && ArrayMethods.includes(layerHeldKeys(arrayImpl), "length");
					const holder =
						!layerHoldsLength && (isArrayIndex(prop) || prop === "length" || hasOwn(underlying, prop)) ? underlying : arrayImpl;
					const bindsTarget = definitionBindsTarget(target, holder, prop, descriptor);
					// Both are checked before either changes, so a refusal by one leaves the other as it was.
					if ((bindsTarget && !canDefine(target, prop, descriptor)) || !canDefine(holder, prop, descriptor)) return false;
					if (!Reflect.defineProperty(holder, prop, descriptor)) return false;
					landed();
					// The shell takes the member as the array now holds it, value included: a definition that leaves
					// out the value (`{ writable: false }` on `length`) would otherwise fix the shell's own.
					if (bindsTarget) Reflect.defineProperty(target, prop, Reflect.getOwnPropertyDescriptor(holder, prop));
					if (hasOwn(wrapper, prop)) delete wrapper[prop];
					return true;
				};

				/**
				 * Retire the node a delete took off this one: the framework's own removals, a build's and a run tree's
				 * delete invalidate it as before, and a delete by code retires it as `remove()` does (see
				 * {@link ApiManager#retireDeleted}). Called once the delete has gone through.
				 * @param {object} childRaw - The deleted member's wrapper.
				 * @param {string|symbol} key - The member's key.
				 * @returns {void}
				 */
				const retireMember = (childRaw, key) => {
					if (!deletedByCode(wrapper, key)) {
						childRaw.___invalidate();
						return;
					}
					const base = String(wrapper.____slothletInternal.apiPath ?? "");
					wrapper.____slothlet.handlers.apiManager.retireDeleted(childRaw, base === "" ? key : `${base}.${key}`);
				};

				const deletePropertyTrap = (target, prop) => {
					// A member deleted can be one a front's path answers by (see `pathPlace` in run): its cache answers by it.
					wrapper.____slothlet._bumpFrontEpoch();
					// Don't materialize when deleting - just delete directly
					// If lazy wrapper hasn't materialized yet, that's fine - we're deleting it anyway
					// if (wrapper.mode === "lazy" && !wrapper.____slothletInternal.state.materialized && !wrapper.____slothletInternal.state.inFlight) {
					// 	wrapper.___materialize();
					// }

					// Don't allow deletion of internal or read-only properties.
					// Return true (silently absorb) rather than false to avoid leaking that these
					// keys exist via the TypeError thrown by returning falsish in strict mode.
					const internalKeys = setFrom([
						// Framework mutation APIs
						"____slothletInternal",
						"____impl",
						"___setImpl",
						"___resetLazy",
						"___materialize",
						"___invalidate",
						"___getState",
						"____state",
						// Read-only internal props
						"____materializeOnCreate",
						"____displayName",
						"____invalid"
					]);
					if (SetMethods.has(internalKeys, prop)) {
						// Module code meets the write rules first, so a deletion is refused as a definition is (#625).
						assertOwnedWrite(wrapper, prop);
						return true; // silently ignore - do not expose the key's existence via TypeError
					}
					// Removing a member is a write to its path: a module removes only under the subtree it owns (#625),
					// and never a framework-reserved key (the built-in write rules). The operation goes with the check:
					// a delete of a member an unloaded folder may hold is never a creation (#2597).
					assertOwnedWrite(wrapper, prop, "delete");
					fixPrototypeFirst(target, prop);
					// A full-isolation run's `self` removing a member of a node of the tree the run does not own yet (see
					// runWrite): the removal is kept in the run's own record, and the node keeps the member. A member the node
					// holds fixed refuses it first, as it refuses the removal itself.
					if (
						runShared.RUN_WRITE !== null &&
						runShared.RUN_WRITE.node === wrapper &&
						runShared.RUN_WRITE.prop === prop &&
						holdsFixed(wrapper, target, prop)
					) {
						runShared.RUN_WRITE = null;
						// A module Proxy's members are read live: the run cannot keep a change to one even when the
						// node holds it fixed, so it is refused as takeRunWrite refuses it (#1394).
						if (moduleProxyRoute(wrapper.____slothletInternal.impl, prop) !== null)
							throw new wrapper.____SlothletError("RUN_PROXY_WRITE_REFUSED", { path: segmentsOf(wrapper.____slothletInternal.apiPath) });
						return false;
					}
					const runSink = takeRunWrite(wrapper, prop);
					if (runSink !== null) {
						// The removal the ordinary path makes reads a member the wrapper holds as an accessor first: its getter
						// runs, and the getter's own gate — the rules on the path that holds it — refuses the delete (#1391).
						// A run's removal answers that gate before it is recorded, or a deny on the holder escapes into the
						// run's record, which nothing else on this path checks (#1624). A member the run holds as data of its
						// own view — a set, a delete, or a define whose descriptor holds no getter — is skipped: the read
						// would run the old accessor's gate against a member the run no longer holds as the node does (see
						// `runKeptMemberWrite`). A getter-bearing define the run kept is an accessor still, so the delete
						// answers the holder's call rule as outside a run (#1624).
						const held = Objects.getOwnPropertyDescriptor(wrapper, prop);
						if (!runKeptMemberWrite(wrapper.____slothlet, wrapper.____slothletInternal.apiPath, prop, held)) {
							// The read alone is for the getter's gate: its answer is discarded (#1391).
							if (held !== undefined && !("value" in held)) void wrapper[prop];
						}
						return runSink({ op: "delete" });
					}
					// A member of a node that has not loaded yet: the removal is queued for the load, as a write through a
					// stand-in for it is (#653), so it takes effect once the node loads instead of being absorbed here. The
					// node is not loaded for the deletion: a member the module holds fixed is refused then, as the load makes
					// the change (see `makeStandInChange` in `unified-wrapper/waiting`).
					if (wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized) {
						wrapper.___queueStandInChange({ chain: [], op: "deleteProperty", prop });
						return true;
					}
					// A node of a run's tree changes its own copy of the array it fronts (see ownRunTreeArray).
					if (inRunTree(wrapper)) ownRunTreeArray(wrapper);
					// A node whose impl is itself a node delegates the removal to it: the node it fronts answers with its
					// own traps — its checks and its refusals included — as the same removal on it would (#1394). The impl may be the fronted node's proxy or the wrapper instance itself (a `self` view
					// unwraps to it, #625); the delegation targets the node's proxy either way.
					const deleteImpl = wrapper.____slothletInternal.impl;
					const deleteFronted = !isFrameworkReservedKey(prop) && !inRunTree(wrapper) ? frontedProxyOf(deleteImpl) : null;
					if (deleteFronted !== null)
						return delegatedChangeOf(wrapper, deleteImpl, deleteFronted, (target) => Reflect.deleteProperty(target, prop));
					// A node fronting a module's own Proxy (a stand-in for one included) deletes through the Proxy: its
					// deleteProperty trap decides, as deleting the member from the value the node holds does (#1394). A
					// framework-reserved key is never a member of it. What the node holds at the key is retired with the
					// removal, as the ordinary path retires a member below — a forward it kept answers the member the
					// Proxy no longer holds, and nothing of it is left to report.
					const deleteProxy =
						!isFrameworkReservedKey(prop) && !inRunTree(wrapper) ? moduleProxyRoute(wrapper.____slothletInternal.impl, prop) : null;
					if (deleteProxy !== null) {
						const removed = Reflect.deleteProperty(deleteProxy, prop);
						// The Proxy's answer decides (a trap returning false keeps the member): the node's records of the
						// member clear only once the removal went through (#1394).
						if (removed) {
							wrapper.____slothletInternal.userAssignedKeys == null
								? undefined
								: SetMethods.delete(wrapper.____slothletInternal.userAssignedKeys, prop);
							if (wrapper.____slothletInternal.readOnlyKeys) SetMethods.delete(wrapper.____slothletInternal.readOnlyKeys, prop);
						}
						if (removed && hasOwn(wrapper, prop)) {
							// An accessor is removed as the member alone: what its getter answers is another member's
							// node, never read into a child here, so the read below runs for nothing an accessor holds
							// and its answer is never invalidated with the member (#1736).
							const held = Objects.getOwnPropertyDescriptor(wrapper, prop);
							const childWrapper = held !== undefined && (held.get !== undefined || held.set !== undefined) ? undefined : wrapper[prop];
							const childWrapperRaw = childWrapper === undefined ? null : resolveWrapper(childWrapper);
							if (childWrapperRaw && !(Arrays.isArray(wrapper.____slothletInternal.impl) && isPosition(prop))) {
								retireMember(childWrapperRaw, prop);
							}
							const descriptor = Objects.getOwnPropertyDescriptor(wrapper, prop);
							// Wrapper-owned props are always configurable; non-configurable descriptor branch is never reached.
							/* v8 ignore else */
							if (descriptor?.configurable) {
								delete wrapper[prop];
							}
						}
						return removed;
					}

					// An array-backed wrapper's target is the array it was built over: a key fixed there (`length`, a
					// sealed array's index) stays, as it would on that array, and the current array is left as is. So
					// does any key a non-extensible target holds once a reload has put another array in its place: the
					// proxy may not report deleting what that target keeps.
					const arrayImpl = wrapper.____slothletInternal.impl;
					if (Arrays.isArray(arrayImpl) && isFixedOnTarget(target, prop)) return false;
					// A sealed array member holds its members on its shell (see preventExtensions): a configurable one is
					// deleted from both the shell and the module's array, as deleting it from the array itself would.
					if (Arrays.isArray(arrayImpl) && Arrays.isArray(target) && !Reflect.isExtensible(target) && hasOwn(target, prop)) {
						if (!Reflect.getOwnPropertyDescriptor(target, prop).configurable) return false;
						const holder = arrayKeyHolder(arrayImpl, prop);
						if (hasOwn(holder, prop) && !Reflect.deleteProperty(holder, prop)) return false;
						Reflect.deleteProperty(target, prop);
						if (hasOwn(wrapper, prop)) {
							// A named member's held node is retired, as it is on the ordinary path below; a position's is only
							// a cache of an element that may have moved (#602).
							if (!isPosition(prop)) {
								const heldMember = resolveWrapper(Objects.getOwnPropertyDescriptor(wrapper, prop).value);
								if (heldMember) retireMember(heldMember, prop);
							}
							delete wrapper[prop];
						}
						return true;
					}

					// If deleting a child wrapper, invalidate it
					const isInternal = isFrameworkReservedKey(prop);
					// A member held non-configurably cannot be deleted, as on the object itself, and nothing changes:
					// one defined so on the node (held on the wrapper, and on the target as the invariants require),
					// or one fixed on the target when the node was sealed.
					const heldDescriptor = isInternal ? undefined : Reflect.getOwnPropertyDescriptor(wrapper, prop);
					if ((heldDescriptor && !heldDescriptor.configurable) || (target !== wrapper && isFixedOnTarget(target, prop))) return false;
					// A key the backing object cannot delete (a non-configurable own property) fails before anything is
					// retired: its child wrapper stays live and the key stays assigned.
					const backing = wrapper.____slothletInternal.impl;
					if (
						!isInternal &&
						backing !== null &&
						typeof backing === "object" &&
						!util.types.isProxy(backing) &&
						Reflect.getOwnPropertyDescriptor(backing, prop)?.configurable === false
					) {
						return false;
					}
					// The member the wrapper holds as an accessor answers its getter when read, and the read is made
					// with the caller's access (see `runAccessor`): a delete the write rules allow can still be refused
					// by the accessor's own gate. It is resolved before anything is removed, so a refused delete leaves
					// the member in place (#1391). What the getter answers is another member's node, never a child of
					// this one: the removal of the member alone leaves it whole, so an accessor's read is never
					// invalidated with the member (#1736).
					const isOwnMember = !isInternal && hasOwn(wrapper, prop);
					const childWrapper = isOwnMember ? wrapper[prop] : undefined;
					const accessorMember =
						isOwnMember &&
						(() => {
							const held = Objects.getOwnPropertyDescriptor(wrapper, prop);
							return held !== undefined && (held.get !== undefined || held.set !== undefined);
						})();
					// A node built from a copy of a module's own object deletes the member from that object too, as deleting it
					// from the object does (#746); a member the object holds non-configurably stays, and so does the node's.
					// The framework's own removals (a mount taken off the node) change only the node.
					const moduleObject =
						isInternal || MapMethods.has(FRAMEWORK_WRITES, wrapper) || inRunTree(wrapper)
							? null
							: moduleObjectOf(wrapper, prop, false, true);
					if (moduleObject !== null && hasOwn(moduleObject, prop) && !Reflect.deleteProperty(moduleObject, prop)) return false;
					// Remove from ____impl if it's an object, before anything is retired: the backing value may refuse (its own
					// proxy, a frozen/sealed export #485), and the node then reports it the way the object itself would —
					// `false`, which a strict-mode `delete` turns into the same TypeError — with its child wrapper still live.
					// A composed array node's own elements are the module's array's: deleting them from its layer only hides them.
					// A function node's members are its function's (a layer over the module's function, which only hides them).
					// A node of a run's tree removes a member of the live value it fronts from itself alone: the value is the
					// module's, which the instance's tree fronts too (see runTreeHides). So does a node a merge-replace carries
					// the host's members on: the run's tree and the instance's hold the one layer.
					if (!isInternal && inRunTree(wrapper) && (frontsLiveValue(wrapper) || isCarryLayer(backing)) && hasOwn(backing, prop)) {
						SetMethods.add((wrapper.____slothletInternal.runHiddenKeys ??= new Set()), prop);
						if (wrapper.____slothletInternal.runHeldKeys) SetMethods.delete(wrapper.____slothletInternal.runHeldKeys, prop);
						if (hasOwn(wrapper, prop) && Objects.getOwnPropertyDescriptor(wrapper, prop).configurable) delete wrapper[prop];
						// The symbol's member deleted in the run is no member of the copy either: the copy's own reads
						// answer as the plain object's do, and its print shows its members, not the hidden hook (#1342).
						if (prop === util.inspect.custom) wrapper.____slothletInternal.inspectHookDeleted = true;
						return true;
					}
					const deleteFrom = Arrays.isArray(backing) ? arrayKeyHolder(backing, prop) : backing;
					if (Arrays.isArray(backing) && isPosition(prop)) wrapper.____slothlet.handlers.apiManager.noteOverwritten(wrapper, prop);
					if (!isInternal && !Arrays.isArray(backing) && isCompositionLayer(backing) && layerForwards(backing, prop)) {
						// A member a layer forwards from the value it composes over (a module's own Proxy) is the value's
						// own: the removal reaches the value, as deleting the member from the value would (#746). Taken
						// off the layer alone it would only be hidden there (see layerOver's deleteProperty), and a member
						// the module's code adds back on the value would stay hidden from the node (#1554). A framework
						// key is never the value's own: it hides on the layer, as the paths beside this one leave it. The
						// value's own delete trap answers, as plain JS answers a delete through a Proxy: it runs for a
						// member the value does not hold as well, and a trap that refuses turns the strict delete into
						// the same TypeError. No has ask runs first: plain JS asks has for nothing on the way.
						if (!Reflect.deleteProperty(layerUnderlying(backing), prop)) return false;
					} else if (
						deleteFrom &&
						(typeof deleteFrom === "object" || typeof deleteFrom === "function") &&
						prop in deleteFrom &&
						!Reflect.deleteProperty(deleteFrom, prop)
					) {
						return false;
					}
					// A deleted key is no longer a user assignment to preserve across adoption (#543), nor one defined read-only.
					wrapper.____slothletInternal.userAssignedKeys == null
						? undefined
						: SetMethods.delete(wrapper.____slothletInternal.userAssignedKeys, prop);
					if (wrapper.____slothletInternal.readOnlyKeys) SetMethods.delete(wrapper.____slothletInternal.readOnlyKeys, prop);
					if (isOwnMember) {
						const childWrapperRaw = accessorMember ? null : resolveWrapper(childWrapper);
						// An array's element wrapper is only a cache of the element (#602): an array method deleting
						// an index (`pop`, `shift`, `splice`) may have moved that element to another index, so the
						// cache is dropped without invalidating the element's wrapper.
						if (childWrapperRaw && !(Arrays.isArray(wrapper.____slothletInternal.impl) && isPosition(prop))) {
							retireMember(childWrapperRaw, prop);
						}
						const descriptor = Objects.getOwnPropertyDescriptor(wrapper, prop);
						// Wrapper-owned props are always configurable; non-configurable descriptor branch is never reached.
						/* v8 ignore else */
						if (descriptor?.configurable) {
							delete wrapper[prop];
						}
						dropAdoptedRecord(wrapper, prop);
					}

					// The host's delete leaves the member absent on the ownership stack (#1710): an absent entry (a
					// tombstone) stacks over what the delete retired, so a removal unwinding to it leaves the path
					// absent instead of restoring the retired entries, and a re-add or a host write-back stacks above
					// it. A delete a permission refused was thrown out above; the framework's own removals (a mount
					// taken off the node, the build's) and a run's tree leave the stack alone. A removal the
					// framework makes through the root proxy holds the proxy, not this node (see noteRootWrite), so
					// the root proxy's own record is checked with the node's. A member the node holds only on its
					// backing (a primitive export) is the member all the same: what was deleted from the backing is
					// recorded like what was deleted from the shell.
					const backingHeld =
						!isInternal &&
						deleteFrom !== null &&
						deleteFrom !== undefined &&
						(typeof deleteFrom === "object" || typeof deleteFrom === "function") &&
						prop in deleteFrom;
					if (
						(isOwnMember || backingHeld) &&
						typeof prop === "string" &&
						wrapper.____slothlet.____buildDepth === 0 &&
						!MapMethods.has(FRAMEWORK_WRITES, wrapper) &&
						!MapMethods.has(FRAMEWORK_WRITES, wrapper.____slothlet.boundApi) &&
						!inRunTree(wrapper)
					) {
						const nodePath = String(wrapper.____slothletInternal.apiPath ?? "");
						wrapper.____slothlet.handlers?.ownership?.recordHostDelete?.(nodePath === "" ? String(prop) : `${nodePath}.${String(prop)}`);
					}

					// A function impl's own fixed property (a function's `prototype`, a class's `prototype`) cannot
					// be deleted from the function, so it cannot be deleted through the node either; the proxy
					// target no longer owns one to refuse it (see createNamedProxyTarget).
					if (!isOwnMember && typeof wrapper.____slothletInternal.impl === "function") {
						const implDescriptor = Reflect.getOwnPropertyDescriptor(wrapper.____slothletInternal.impl, prop);
						if (implDescriptor && !implDescriptor.configurable) return false;
					}

					// Remove from proxy target. An array-backed wrapper's target is the array it was built over; the
					// current array (deleted from above) is the one that counts, and a replaced one is left alone.
					if (!Arrays.isArray(wrapper.____slothletInternal.impl)) {
						const heldHook = prop === util.inspect.custom ? Reflect.getOwnPropertyDescriptor(target, prop) : undefined;
						// The framework's own hook `util.inspect` reads off the target went with the delete when the member
						// deleted was the inspect symbol — Node, finding no hook there, prints the bare proxy over the empty
						// target instead of asking the node. Planted again, so an inspect after the delete shows the node, as
						// the plain object answers (#1342). A target that cannot take a new property (a node closed by
						// preventExtensions or freeze) keeps printing its members without the hook — through the print that
						// names the Proxy ([#1384]) — and defining there would throw. When the hook on the target is already
						// the framework's own, it stays: taking it off and planting it again only churns the delete.
						if (heldHook === undefined || !WeakSetMethods.has(INSPECT_HOOKS, heldHook.value)) {
							delete target[prop];
							if (prop === util.inspect.custom && Reflect.isExtensible(target)) defineProxyInspect(wrapper, target);
						}
					}
					// From here the symbol is no member of the node: the framework's hook stands only for `util.inspect`,
					// so `in` and a descriptor read answer as the plain object whose hook was deleted answers (#1342).
					if (prop === util.inspect.custom) wrapper.____slothletInternal.inspectHookDeleted = true;

					return true;
				};

				/**
				 * @private
				 * @param {Function} target - Proxy target function
				 * @param {Array} args - Constructor arguments
				 * @param {Function} newTarget - The `new.target` value (the function `new` was applied to)
				 * @returns {Object} The constructed instance
				 *
				 * @description
				 * Handles `new proxy(args)` calls by delegating to the real impl constructor via
				 * Reflect.construct. Without this trap the engine falls back to constructing the
				 * empty stub proxyTarget function, producing a plain `{}` with no prototype chain
				 * and a silently skipped constructor body.
				 *
				 * The return value is the raw instance — not re-proxied — so that private class
				 * fields (stored on the real instance via internal WeakMaps) continue to work.
				 *
				 * @example
				 * // Slothlet module:  export class Foo { constructor(x) { this.x = x; } }
				 * const instance = new api.myModule.Foo(42);
				 * console.log(instance.x); // 42
				 */
				const constructTrap = (target, args, newTarget) => {
					// As applyTrap: a kept node's access, taken before any code this construction runs.
					const kept = takeCapturedAccess(wrapper);
					if (wrapper.____slothletInternal.invalid) {
						// apiPath is always set on constructed wrappers; the || "api" fallback is never reached.
						/* v8 ignore next */
						throw new TypeError(`${wrapper.____slothletInternal.apiPath || "api"} is invalidated`);
					}

					// Permission enforcement parity with applyTrap: gate `new proxy(args)` the same
					// way function calls are gated, before any materialization or construction.
					// Constructor args are threaded for resource-scoped conditions (#455).
					enforcePermission(wrapper, args, false, kept);

					// Lazy mode: start materialization if not already in flight.
					// Fire-and-forget — rejection suppressed to avoid unhandled-rejection event.
					if (
						wrapper.____slothletInternal.mode === "lazy" &&
						!wrapper.____slothletInternal.state.materialized &&
						!wrapper.____slothletInternal.state.inFlight
					) {
						/* v8 ignore next */
						ownThen(wrapper.___materialize(), undefined, () => {});
					}

					// Lazy mode, in-flight: chain off the existing materializationPromise instead of polling.
					// The construct trap must return an object — Promise satisfies this invariant,
					// and the caller can await the result: `const inst = await new api.Foo(args)`.
					// Propagates the original materialization rejection rather than replacing it with a
					// generic error, and avoids busy-polling the event loop with setImmediate().
					if (wrapper.____slothletInternal.mode === "lazy" && wrapper.____slothletInternal.state.inFlight) {
						// A subclass's `super()` has to finish now, which nothing still loading can (#685).
						if (newTarget !== wrapper.____slothletInternal.proxy) {
							throw new wrapper.____SlothletError("LAZY_SUBCLASS_BEFORE_LOAD", { path: segmentsOf(wrapper.____slothletInternal.apiPath) });
						}
						// materializationPromise is always set when inFlight=true; Promise.resolve() guards
						// the unreachable case where it is somehow absent due to corrupted internal state.
						/* v8 ignore next */
						// ownThen, not the patch: this reaction only re-marks a finished materialization or throws the
						// framework's own error — no user code, no self/context/caller read; the constructed instance's
						// awaiter keeps its own pinned reactions on the promise this returns.
						const made = ownThen(
							Promises.resolve(wrapper.____slothletInternal.materializationPromise),
							() => {
								if (!wrapper.____slothletInternal.state.materialized) {
									// Materialization resolved without marking the wrapper as materialized —
									// a defensive guard against corrupted internal state; unreachable in practice.
									/* v8 ignore next */
									throw new wrapper.____slothlet.SlothletError("LAZY_MATERIALIZATION_FAILED", {
										path: segmentsOf(wrapper.____slothletInternal.apiPath)
									});
								}
								const impl = wrapper.____slothletInternal.impl;
								// newTarget is the proxy itself here (a subclass was refused above): impl stands in for it, so
								// [[Prototype]] resolves to impl.prototype (the real class prototype) rather than flowing
								// through the proxy getTrap.
								if (typeof impl === "function") return Reflect.construct(impl, args, impl);
								if (impl && typeof impl === "object" && typeof impl.default === "function") {
									return Reflect.construct(impl.default, args, impl.default);
								}
								throw new wrapper.____slothlet.SlothletError("API_PATH_NOT_CALLABLE", {
									path: segmentsOf(wrapper.____slothletInternal.apiPath),
									received: typeof impl
								});
							},
							(error) => {
								// A dropped `new` on an ended instance reports nothing, as a dropped call does (#1132).
								if (wrapper.____slothlet._isLoadRefusal(error)) ownThen(made, undefined, () => {});
								throw error;
							}
						);
						return made;
					}

					// Eager or already-materialized: construct directly from impl.
					// Use impl (not the proxy newTarget) as the newTarget for Reflect.construct so that
					// [[Prototype]] of the new instance is set to impl.prototype (the real class prototype)
					// rather than flowing through the proxy's getTrap, which returns a child wrapper.
					const impl = wrapper.____slothletInternal.impl;

					if (typeof impl === "function") {
						// When newTarget is the proxy itself, substitute impl so [[Prototype]] resolves
						// to impl.prototype (the real class prototype) rather than flowing through the
						// proxy getTrap. When newTarget is a derived class (e.g. super() inside a
						// subclass), forward it unchanged so derived construction semantics are preserved.
						const effectiveNewTarget = newTarget === wrapper.____slothletInternal.proxy ? impl : newTarget;
						return wrapper.___constructAsNode(impl, args, effectiveNewTarget);
					}

					if (impl && typeof impl === "object" && typeof impl.default === "function") {
						const effectiveNewTarget = newTarget === wrapper.____slothletInternal.proxy ? impl.default : newTarget;
						return wrapper.___constructAsNode(impl.default, args, effectiveNewTarget);
					}

					throw new wrapper.____SlothletError("API_PATH_NOT_CALLABLE", {
						path: segmentsOf(wrapper.____slothletInternal.apiPath),
						received: typeof impl
					});
				};

				/**
				 * Seal the node's shell: copy the members it reports onto it, then make it non-extensible (see the
				 * preventExtensions trap).
				 * @param {object|Function|Array} target - The shell.
				 * @returns {boolean} Whether the shell is now non-extensible.
				 * @private
				 */
				/**
				 * The prototype the node holds for every reader: its array's for an array member, its impl's own for an emitter or a
				 * live grafted object, null for any other node. Unchecked; the getPrototypeOf trap decides what a caller is reported.
				 * @returns {object|null} The prototype.
				 */
				const heldPrototype = () => {
					const internal = wrapper.____slothletInternal;
					// A prototype a node of a run's own tree took in place of the module's value (see the setPrototypeOf trap).
					if (internal.runPrototype !== undefined) return internal.runPrototype.prototype;
					const impl = internal.impl;
					if (Arrays.isArray(impl)) return Reflect.getPrototypeOf(impl);
					// A node of a built-in data object fronts it as data, so `instanceof Map` holds of it as of the object.
					if (holdsDataKind(impl)) return Reflect.getPrototypeOf(impl);
					// A node fronting a module's own object holds that object's prototype, one set on it since included (#757).
					const moduleObject = moduleObjectOf(wrapper);
					if (moduleObject !== null) return Reflect.getPrototypeOf(moduleObject);
					const isLiveIdentity = internal.deferChildAdopt || (EventEmitter && inherits(impl, EventEmitter));
					if (isLiveIdentity && impl && typeof impl === "object") return Objects.getPrototypeOf(impl);
					// A namespace slothlet composed has the prototype its record holds, as a function node does.
					return ownsPrototype(wrapper) ? wrapper.___recordedPrototype() : null;
				};
				/**
				 * The prototype the node reports to whoever asks now (#667), by `Object.getPrototypeOf` and, for an object node,
				 * through `__proto__` alike: the same answer, behind the same checks, on every path.
				 * @param {object} target - The proxy's target.
				 * @param {function(): ({wrapper: object, reader: object}|null)} takeKept - Takes the access a node a module kept is
				 *   making, once the answer needs it.
				 * @returns {object|null} The prototype.
				 */
				const reportedPrototype = (target, takeKept) => {
					const kept = takeKept();
					// A removed node holds no prototype for an ungated reader (#1528/#1539): the answers below are the kept
					// content's (the class's prototype among them), and a kept read answers them under the gate (the user
					// ruling of 2026-12-28). The taken node reported nothing to answer with, as `null`.
					if (wrapper.____slothletInternal.invalid && kept == null) return null;
					const impl = wrapper.____slothletInternal.impl;
					// An array member reports the prototype its array has, which may be one set on it; a sealed shell reports its own.
					if (Arrays.isArray(impl) && wrapper.____slothletInternal.runPrototype === undefined)
						return Reflect.isExtensible(target) ? Reflect.getPrototypeOf(impl) : Reflect.getPrototypeOf(target);
					if (!Reflect.isExtensible(target)) {
						// A sealed node reports its shell's prototype to every reader, as the invariants require: the module's own
						// when the node is one of its emitters, as the view its shell holds, so reaching it is checked as a call of the
						// node (#632) and a change through it as a write at the node's path (#667). slothlet's own checks never read it
						// (see inherits).
						const fixed = Reflect.getPrototypeOf(target);
						// A prototype given to the node is reported as it is to every reader, as on an open node.
						const given = ownsPrototype(wrapper) && (typeof impl !== "function" || prototypeGiven(wrapper));
						if (nodesShared.heldPrototypeRead !== wrapper && !given) {
							// A class instance's prototype is checked as a call of its class's node, as on an open node (#725).
							const behind = behindMemberView(fixed);
							enforceCodeMember(wrapper.___prototypeCheckedBy(behind), behind, kept);
						}
						return fixed;
					}
					// A function node reports its function's prototype, a class it extends as that class's node (#667).
					if (typeof impl === "function") return wrapper.___functionNodePrototype(impl);
					const emitter = emitterOwnPrototype(wrapper) !== undefined;
					// An instance of a class of the module's reports that class's prototype, as the instance does, behind the class's
					// node's checks (#667). Only an open node: a closed one reports its shell's. An emitter, its class exported or not,
					// answers as an emitter below.
					const classPrototype = emitter ? undefined : instanceClassPrototype(wrapper, kept);
					if (classPrototype !== undefined) return classPrototype;
					// An instance whose class cannot be told reports its own prototype, behind its own node's checks (#667).
					const unclassed = wrapper.___unclassedInstancePrototype();
					if (unclassed !== undefined) {
						enforceCodeMember(wrapper, unclassed, kept);
						return prototypeForReader(wrapper, wrapper.___exposePrototype(unclassed), null);
					}
					let prototype = heldPrototype();
					// A node's own prototype is reported as it is to the host; one it was given is handed to module code as that
					// module's view of it (see givenView).
					if (prototype === null) return null;
					if (ownsPrototype(wrapper)) return prototypeGiven(wrapper) ? wrapper.___givenPrototypeFor(prototype, kept) : prototype;
					// A prototype of the module's holds its class and methods, so it is reported only to a caller that may call
					// the node, as its `constructor` is read (#632). Any other caller is reported a stand-in inheriting from the
					// nearest prototype above it holding none of the module's code, so `instanceof` against the language's or
					// Node's own classes still holds, and no write lands on that shared prototype (#667).
					if (!isCodeMemberWithheld(wrapper, { value: prototype }, kept)) {
						if (!emitter) return prototype;
						// A module allowed the emitter reads and calls through it, and a change made through it stays the owner's (#667).
						return prototypeForHolder(
							wrapper.____slothlet,
							selfModuleReader(wrapper.____slothlet) ?? kept?.reader ?? null,
							wrapper.___emitterPrototypeHandle(prototype)
						);
					}
					while (memberHoldsCode(prototype, searchDepth(wrapper.____slothlet) + 1, searchBudget(wrapper.____slothlet)))
						prototype = Objects.getPrototypeOf(prototype);
					return withheldPrototype(wrapper, prototype);
				};
				const sealShell = (target) => {
					if (target !== wrapper && Reflect.isExtensible(target)) {
						// A lazy node not loaded yet has no members to fix in place, and loading it would have to add
						// them; it is sealed once loaded. A node a delete or a removal retired (#1795) never loads —
						// its members were taken off and its materialization is refused — so its shell closes as the
						// empty object the reference held still names, as the plain object does.
						const lazyState = wrapper.____slothletInternal;
						if (lazyState.mode === "lazy" && !lazyState.state.materialized && lazyState.removed !== true) return false;
						// Each reported member, the shell's own `name` / `length` included, is fixed on the shell as the node
						// reports it, so the sealed node describes, seals and freezes as an object of its own would. Every
						// member is fixed, whoever seals the node: a sealed node lists one set of keys to every reader (proxy
						// invariant), so the keys the sealing caller may not read are fixed too, and only their values stay
						// gated (see defineOnSealedShell).
						const node = wrapper.____slothletInternal.proxy;
						// An array member seals the module's current array too, as sealing the array itself would. The
						// shell's own `length` is a plain value the proxy invariants pin once it is sealed, so it takes
						// the array's length now; it is the one member every reader sees as a value (#609).
						const array = wrapper.____slothletInternal.impl;
						if (Arrays.isArray(target) && Arrays.isArray(array)) {
							// An array that refuses to be sealed (a proxy whose own trap says no) refuses it here, before the shell changes.
							// A node of a run's own tree leaves the module's array, which the instance shares, as it is.
							if (!inRunTree(wrapper) && !Reflect.preventExtensions(layerUnderlying(array))) return false;
							// A shell whose `length` is already read-only (an export with a fixed length) holds the array's.
							if (Reflect.getOwnPropertyDescriptor(target, "length").writable) target.length = array.length;
						}
						// A sealed node reports its target's own prototype (proxy invariant): an object shell takes the one the node
						// holds, whoever seals it — not the one reported to the sealing caller, which may be withheld from it (#632). An
						// emitter's own prototype is taken as a view no reader keeps, so a change made through it is checked as one made
						// through the node is, as whoever is running then; the views of a reader that keeps the node hand it that reader's
						// own (#667).
						if (typeof target !== "function") {
							const prototype = heldPrototype();
							// A class instance's prototype is held as a view standing as the node does, as an emitter's is (#725).
							const instancePrototype = prototype === null ? instanceShellPrototype(wrapper) : undefined;
							Reflect.setPrototypeOf(
								target,
								instancePrototype !== undefined
									? instancePrototype
									: prototype !== null && prototype === emitterOwnPrototype(wrapper)
										? sealedShellPrototype(wrapper, prototype)
										: prototype
							);
						} else if (typeof array === "function") Reflect.setPrototypeOf(target, wrapper.___functionNodePrototype(array));
						// A lazy namespace's shell is a function, built before its value was known: it takes the namespace's prototype.
						else if (ownsPrototype(wrapper)) Reflect.setPrototypeOf(target, wrapper.___recordedPrototype());
						// A prototype the node was given is held as the view every holder of the closed node reads it through.
						if (prototypeGiven(wrapper)) {
							Reflect.setPrototypeOf(target, givenShellPrototype(wrapper, wrapper.___recordedPrototype()));
						}
						const keys = setFrom(concatLists(ownKeysTrap(target, false), Reflect.ownKeys(target)));
						const frontsModuleObject = !Arrays.isArray(target) && moduleObjectOf(wrapper) !== null;
						for (const key of setValues(keys)) {
							if (isFixedOnTarget(target, key)) continue;
							// The framework's own inspect hook is no member of the value's, and it is never an own key of a
							// closed surface: a closed node lists, describes and renders exactly what the value does (#1166).
							// A hook the module defined itself is the value's own, and stays, fixed as a member is.
							// A hook the node's value holds under the symbol is that member (#1285): it takes the framework's place
							// on the shell, fixed as any member is, so the closed node still prints as the value's hook answers.
							if (key === util.inspect.custom && WeakSetMethods.has(INSPECT_HOOKS, Reflect.getOwnPropertyDescriptor(target, key)?.value)) {
								Reflect.deleteProperty(target, key);
								if (!wrapper.___hasOwnSymbolMember(key)) continue;
							}
							const descriptor = getOwnPropertyDescriptorTrap(target, key, false) ?? Reflect.getOwnPropertyDescriptor(target, key);
							if (!descriptor) continue;
							// A data member is held as data, so the sealed node reports and freezes as an object of its own would;
							// a writable one is not pinned, and reads keep going through the node. An accessor the module's
							// array holds stays an accessor that reads and writes through the node.
							// So does an accessor of a module's own object the node fronts, as freezing the object keeps it one (#757).
							// A function node's own `length`, `name` and `prototype` keep the attributes a function holds them with when it is
							// closed: the first two stay read-only and configurable, `prototype` stays writable
							// (a class node's documented shape) and is not configurable (#1634).
							const functionOwnKey =
								typeof target === "function" &&
								(key === "length" || key === "name" || key === "prototype") &&
								"value" in descriptor &&
								!hasOwnMember(wrapper, key);
							const isArrayAccessor = (Arrays.isArray(target) || frontsModuleObject) && !("value" in descriptor);
							// Any other node's accessor, one a module exported or one defined on the node, stays the accessor it is, as
							// closing an object keeps its getters and setters (#970): the halves the node describes, which run as the
							// node's module. A member the node only reads through to its value (a field of a class instance written
							// through the node) is described by halves of the framework's own, and is the data it reads.
							const isNodeAccessor = !isArrayAccessor && !("value" in descriptor) && (ownHalf(descriptor.get) || ownHalf(descriptor.set));
							if (isNodeAccessor) {
								const held = shellHalves(wrapper, key, descriptor);
								Reflect.defineProperty(target, key, {
									__proto__: null,
									get: held.get,
									set: held.set,
									enumerable: held.enumerable,
									configurable: true
								});
								continue;
							}
							Reflect.defineProperty(
								target,
								key,
								isArrayAccessor
									? {
											__proto__: null,
											get: typeof descriptor.get !== "function" ? undefined : () => node[key],
											set:
												typeof descriptor.set !== "function"
													? undefined
													: (value) => {
															node[key] = value;
														},
											enumerable: descriptor.enumerable,
											configurable: true
										}
									: {
											__proto__: null,
											value: shellValue(wrapper, key),
											// A member defined read-only stays read-only once the node is closed, as it is on a function
											// (#1653) and as closing the plain object keeps it (#2147); a function's own `prototype` is the
											// one writable key a class node documents.
											writable: functionOwnKey && key === "prototype" ? true : descriptor.writable !== false,
											enumerable: descriptor.enumerable,
											configurable: !(functionOwnKey && key === "prototype")
										}
							);
						}
					}
					if (typeof target === "function") WeakMapMethods.set(CLOSED_SHELL_IMPL, target, wrapper.____slothletInternal.impl);
					return Reflect.preventExtensions(target);
				};

				/**
				 * A call of the node.
				 * @param {Function} target - The proxy's target.
				 * @param {*} thisArg - The call's receiver.
				 * @param {Array<*>} args - The call's arguments.
				 * @returns {*} What the call returned.
				 */
				const nodeApply = (target, thisArg, args) => {
					// A member named `toJSON` is what `JSON.stringify` calls to serialize the node holding it: what it gives is
					// held to the rules at that node's path and each member's name, as the node's own members are.
					const path = wrapper.____slothletInternal.apiPath;
					const dot = typeof path === "string" ? StringMethods.lastIndexOf(path, ".") : -1;
					const name = dot < 0 ? null : typeof path === "string" ? StringMethods.slice(path, dot + 1) : listCopy(path, dot + 1);
					// An emitter's own listener-table readers, a node of their own, hand the table as a read of it through a member
					// view does (#700, #1761): each listener another module registered is held to the rules as a call of its node.
					const impl = wrapper.____slothletInternal.impl;
					const listenerTable =
						(name === "listeners" || name === "rawListeners") &&
						!!EventEmitter &&
						(impl === EventEmitter.prototype.listeners || impl === EventEmitter.prototype.rawListeners);
					if (name !== "toJSON") {
						if (!anyRunOpen()) {
							const answered = applyTrap(target, thisArg, args);
							return listenerTable ? listenerTableAnswer(wrapper.____slothlet, answered) : answered;
						}
						// While a run is open, the file's exports are saved before its code runs outside every run, and what the
						// call hands back as itself is saved before the caller has it (see helpers/run-snapshot).
						wrapper.___checkpointFile();
						let result = applyTrap(target, thisArg, args);
						if (listenerTable) result = listenerTableAnswer(wrapper.____slothlet, result);
						if (result !== null && typeof result === "object") {
							// What an async call settles with is saved before the caller has it, as what a call returns is.
							if (util.types.isPromise(result)) return checkpointSettled(wrapper.____slothlet, result);
							checkpointHandout(wrapper.____slothlet, result);
						}
						return result;
					}
					const keptAccess = rulesShared.capturedAccess?.wrapper === wrapper ? rulesShared.capturedAccess : null;
					return wrapper.___redactToJSONResult(
						applyTrap(target, thisArg, args),
						typeof path === "string" ? StringMethods.slice(path, 0, dot) : listCopy(path, 0, dot),
						[undefined],
						keptAccess
					);
				};

				const proxyHandler = {
					// One chokepoint for capture-binding rather than the many return paths inside getTrap: whatever
					// the trap resolved, a wrapper handed to a module carries that module's identity from here on.
					get: (target, prop, receiver) => {
						// The access a view is making into this node, taken as the trap starts (see beginAccess).
						const access = takeAccess(wrapper);
						if (runTreeHides(wrapper, prop)) {
							const from = wrapper.___runTreeHiddenFrom();
							return from === null ? undefined : Reflect.get(from, prop, receiver);
						}
						let value = getTrap(target, prop, receiver, access);
						// A member fixed read-only on a frozen shell must be read as the shell holds it (proxy invariant), so it
						// carries no view bound to the reader: it is checked against whoever calls or reads it. Taken first, so the
						// run's copy of a getter's answer (#1143) never replaces what the shell pins, which the engine holds the
						// read to.
						const fixed = target !== wrapper ? Reflect.getOwnPropertyDescriptor(target, prop) : undefined;
						const pinned = fixed !== undefined && "value" in fixed && !fixed.configurable && !fixed.writable;
						if (anyRunOpen() && value !== null && (typeof value === "object" || typeof value === "function")) {
							const held = builtinBehind(value);
							if (held !== null) checkpointHandout(wrapper.____slothlet, held);
							// So is a class's prototype, which a module's code and the host change as itself.
							else if (prop === "prototype") wrapper.___checkpointPrototypeHandout(wrapper.___wrapperClassPrototype());
							// A plain object a member getter answered is the run's own copy of it (#1143): a write the reader
							// makes through it stays in the run. The member is an accessor when the wrapper holds it as one.
							else if (!util.types.isProxy(value) && !pinned) {
								const described = Reflect.getOwnPropertyDescriptor(wrapper, prop);
								if (described !== undefined && "get" in described) value = getterCopy(wrapper.____slothlet, prop, value);
							}
						}
						// A member fixed read-only on a frozen shell must be read as the shell holds it (proxy invariant), so it
						// carries no view bound to the reader: it is checked against whoever calls or reads it. The outer trap
						// computed it before the getter ran, so the run's copy of a getter's answer never replaces it (#1143).
						if (pinned) return value;
						// The host reads a built-in a run's own tree holds as a front over the run's copy (see hostFront).
						const internal = wrapper.____slothletInternal;
						const fronted = hostFront(wrapper.____slothlet, inRunTree(wrapper), internal.apiPath ?? "", prop, value);
						if (fronted !== value) return fronted;
						return bindCapturedIdentity(wrapper, prop, value, access);
					},
					// The generator objects the node's module handed out are matched to their stand-ins around each call (#965).
					apply: (target, thisArg, args) => runMirrored(wrapper, nodeApply, target, thisArg, args),
					construct: (target, args, newTarget) => runMirrored(wrapper, constructTrap, target, args, newTarget),
					has: (target, prop) => {
						if (runTreeHides(wrapper, prop)) {
							const from = wrapper.___runTreeHiddenFrom();
							return from !== null && Reflect.has(from, prop);
						}
						return hasTrap(target, prop);
					},
					// A member is described holding what reading it hands out, the reading module's identity bound to a node as the
					// get trap binds it, so its description and a read of it give the same value (#667). A member fixed read-only on
					// a frozen shell is described as the shell holds it (proxy invariant), as it is read.
					getOwnPropertyDescriptor: (target, prop) => {
						const access = takeAccess(wrapper);
						if (runTreeHides(wrapper, prop) && !isFixedOnTarget(target, prop)) return undefined;
						// Taken before the description runs: the inner trap clears the mark when it answers the ask.
						const asHeld = rulesShared.describingAsHeld?.wrapper === wrapper && rulesShared.describingAsHeld.prop === prop;
						const descriptor = getOwnPropertyDescriptorTrap(target, prop, true, access);
						if (!descriptor || !("value" in descriptor)) return descriptor;
						const fixed = target !== wrapper ? Reflect.getOwnPropertyDescriptor(target, prop) : undefined;
						if (fixed && "value" in fixed && !fixed.configurable && !fixed.writable) return descriptor;
						// Built-in data is described holding what reading it hands out (#2367) — the comment above promises
						// it — unless the description is asked as the member is held (a view of `self` describing its own
						// member needs the raw value there, or a kept node gets the wrong reader's view), or the shell
						// holds the member fixed (the invariants require the shell's own value).
						if (dataKind(descriptor.value) !== null && !asHeld && !isFixedOnTarget(target, prop))
							return { __proto__: null, ...descriptor, value: dataHandout(wrapper, prop, descriptor.value, access) };
						const bound = bindCapturedIdentity(wrapper, prop, descriptor.value, access);
						return bound === descriptor.value ? descriptor : { __proto__: null, ...descriptor, value: bound };
					},
					ownKeys: (target) => {
						const keys = ownKeysTrap(target);
						if (wrapper.____slothletInternal.runHiddenKeys === undefined) return keys;
						return filterList(keys, (key) => !runTreeHides(wrapper, key) || isFixedOnTarget(target, key));
					},
					// What a module's write stores is owned by the module owning the member, or by the writer for one it creates.
					set: placingTrap(wrapper, setTrap, (args) => args[2], "set"),
					// A callable `then` is refused here, as in the set trap. A callable node's target is a bare function shell
					// while its members live on the wrapper, so a definition lands on the wrapper, where reads find
					// it; the shell takes it too only when the proxy invariants bind it there (a non-configurable
					// definition, a sealed shell, a key the shell holds non-configurably). Any other target, and any
					// framework-reserved key, is defined on the target as before.
					defineProperty: placingTrap(
						wrapper,
						(target, prop, descriptor) => {
							// A definition whose value is a node a delete or a removal took off the tree is refused, as the set
							// trap refuses it: nothing is defined. The framework's own writes are not a put-back.
							if (wrapper.____slothlet.____buildDepth === 0 && !MapMethods.has(FRAMEWORK_WRITES, wrapper) && "value" in descriptor)
								wrapper.____slothlet.handlers.apiManager.refuseRetiredPutBack(unwrapSelfView(descriptor.value), wrapper);
							// A member defined can be one a front's path answers by (see `pathPlace` in run): its cache answers by it.
							wrapper.____slothlet._bumpFrontEpoch();
							if (prop === "then" && isAwaitableThen(descriptor)) {
								throw new wrapper.____SlothletError("API_MEMBER_THEN_RESERVED", { path: segmentsOf(wrapper.____slothletInternal.apiPath) });
							}
							// A definition that changes nothing (freezing an already frozen node) is no write (#667).
							if (!Reflect.isExtensible(target) && isUnchangingDefinition(target, prop, descriptor)) return true;
							// Defining a member is a write to its path: a module defines only under the subtree it owns (#625),
							// and never a framework-reserved key (the built-in write rules).
							const deferredToLoad = assertOwnedWrite(wrapper, prop);
							fixPrototypeFirst(target, prop);
							// A definition that fixes a member (non-configurable, or a new member with `configurable` left
							// out) closes the node it is made on: refused on api structure — a function a module exports
							// is structure with the folders — and allowed on data.
							const fixes =
								isFixedDefinition(target, prop, descriptor) &&
								(descriptor.configurable === false || target === wrapper || Reflect.getOwnPropertyDescriptor(wrapper, prop) === undefined);
							if (refusesClassPrototype(prop, descriptor)) return false;
							// A view `self` handed out stands for its node: the node is what is defined (#625).
							if ("value" in descriptor) descriptor = { __proto__: null, ...descriptor, value: unwrapSelfView(descriptor.value) };
							// An object defined after the api was built is data, as one assigned is (#826).
							if ("value" in descriptor) wrapper.___markAssignedData(descriptor.value);
							// A name with the framework's prefix is never a member: a definition is absorbed as an assignment is, so nothing
							// is stored and nothing reads back (the framework's own `___materialize`, metadata and branded markers excepted).
							const absorbed = absorbsFrameworkName(target, prop, descriptor, wrapper);
							if (absorbed !== undefined) return absorbed;
							// Absorbed before the structure check: a name that never becomes a member closes nothing. The kind
							// is the one on the path's ownership entries (#1464).
							// A definition a full-isolation run's view takes is judged by the view, on what the run reads.
							if (fixes && !(runShared.RUN_WRITE !== null && runShared.RUN_WRITE.node === wrapper && runShared.RUN_WRITE.prop === prop))
								refuseNodeStructureClose(
									wrapper,
									"STRUCTURE_CLOSE_WHERE_DEFINE_NODE",
									`${wrapper.____slothletInternal.apiPath}.${String(prop)}`
								);
							// A framework-reserved key never reads through the node, so it stays off the wrapper's own state.
							if (isFrameworkReservedKey(prop)) return Reflect.defineProperty(target, prop, descriptor);
							// A member fixed in one step holding an object would be handed out as it is: refused while permissions are on.
							if (
								"value" in descriptor &&
								!MapMethods.has(FRAMEWORK_WRITES, wrapper) &&
								wrapper.___definitionFixes(target, prop, descriptor)
							) {
								refuseFixedObjectDefinition(wrapper.____slothlet, wrapper.____slothletInternal.apiPath, prop, descriptor.value);
							}
							// A definition naming a checking half of this node's member defines the half the node holds (#1470),
							// before any route hands the definition on: the module's own Proxy a node fronts takes the definition
							// as turned back, and a half of the taker's must not sit inside the member it defines (see
							// restoreNodeHalf).
							// The halves as they were given: what the engine compares this proxy's target with when the definition
							// is not configurable.
							const given = descriptor;
							descriptor = restoreNodeHalf(wrapper, prop, descriptor);
							// The target of a fixed member holds the halves the definition gave, since the engine compares it with those. A half the
							// definition doesn't name is the member's own, checked for whoever runs it.
							const fixedHalves = (described) => {
								const held = { __proto__: null, ...shellHalves(wrapper, prop, described) };
								if ("get" in given) held.get = given.get;
								if ("set" in given) held.set = given.set;
								return held;
							};
							// An object or function defined on the node is held as a node of its own, as one assigned to it is: what is
							// read through it is gated at its own path and a write through it is held to its owner. The module's own
							// object keeps the value itself.
							const raw = descriptor;
							const heldNode = definedValueNode(wrapper, target, prop, descriptor);
							if (heldNode !== null) descriptor = { __proto__: null, ...descriptor, value: heldNode };
							// A member defined on a lazy node before it loads is one the user holds, as an assigned one is (#1256): the
							// load keeps it over the file's member of the name, and a reload keeps it as it keeps an assignment. A
							// definition that names no value or accessor (`{ enumerable: false }`) holds no member to keep, and the
							// framework's own writes (a build, a mount) are never the user's.
							const definedBeforeLoad = () =>
								wrapper.____slothletInternal.mode === "lazy" &&
								!wrapper.____slothletInternal.state.materialized &&
								wrapper.____slothlet.____buildDepth === 0 &&
								!MapMethods.has(FRAMEWORK_WRITES, wrapper) &&
								("value" in raw || "get" in raw || "set" in raw);
							// A full-isolation run's `self` defining a member of a node of the tree the run does not own yet (see
							// runWrite): checked as above, and kept in the run's own record instead of on the node.
							// A closed node, or a member it holds fixed, refuses a definition it could not take first.
							if (
								runShared.RUN_WRITE !== null &&
								runShared.RUN_WRITE.node === wrapper &&
								runShared.RUN_WRITE.prop === prop &&
								(!Reflect.isExtensible(target) || isFixedOnTarget(target, prop)) &&
								!canDefine(target, prop, descriptor)
							) {
								runShared.RUN_WRITE = null;
								// A module Proxy's members are read live: the run cannot keep a change to one even when
								// the node holds it fixed, so it is refused as takeRunWrite refuses it (#1394).
								if (moduleProxyRoute(wrapper.____slothletInternal.impl, prop) !== null)
									throw new wrapper.____SlothletError("RUN_PROXY_WRITE_REFUSED", {
										path: segmentsOf(wrapper.____slothletInternal.apiPath)
									});
								return false;
							}
							const runSink = takeRunWrite(wrapper, prop);
							if (runSink !== null) return runSink({ op: "define", descriptor });
							// The definition was admitted while the node had not loaded, held to the load (deferredToLoad,
							// #2379): the rules answered for it, and whether the member the node's file holds turns out
							// private is still the load's to answer. It is made as a queued change, whose replay runs the
							// loaded node's own check — eager's answer — instead of landing on the node before it has
							// loaded, as a definition through a stand-in for it is (#653).
							if (deferredToLoad && wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized) {
								wrapper.___queueStandInChange({ chain: [], op: "defineProperty", prop, payload: descriptor });
								return true;
							}
							// A node whose impl is itself a node delegates the definition to it: the node it fronts answers
							// with its own traps — its checks and its refusals included — as the same definition on it
							// would (#1394). The impl may be the fronted node's proxy or the wrapper instance
							// itself (a `self` view unwraps to it, #625); the delegation targets the node's proxy either
							// way.
							const defineImpl = wrapper.____slothletInternal.impl;
							const defineFronted = !inRunTree(wrapper) ? frontedProxyOf(defineImpl) : null;
							if (defineFronted !== null) {
								const defined = delegatedChangeOf(wrapper, defineImpl, defineFronted, (target) =>
									Reflect.defineProperty(target, prop, raw)
								);
								// The engine checks a non-configurable definition against this proxy's target, so the
								// shell holds it in the form the fronted node took — a sealed held node reads its
								// members from the shell (see `sealShell`) (#1394).
								if (defined && !raw.configurable) Reflect.defineProperty(target, prop, given);
								return defined;
							}
							// A node fronting a module's own Proxy (a stand-in for one included) defines through the Proxy: its
							// defineProperty trap decides, as a definition on the value the node holds does (#1394). The raw
							// descriptor goes through — the Proxy holds the value itself, and reads of the member wrap it as
							// they read anything of the module's. A run-tree node's own copy keeps its path below.
							const defineProxy = !inRunTree(wrapper) ? moduleProxyRoute(wrapper.____slothletInternal.impl, prop) : null;
							if (defineProxy !== null) {
								const defined = Reflect.defineProperty(defineProxy, prop, proxyHalves(raw));
								// The node reported the definition, so its shell holds it in the form the Proxy took:
								// the engine checks a non-configurable one against the target (the proxy invariants),
								// and a sealed node reads its members from the shell once it is sealed (see
								// `sealShell`) (#1394).
								if (defined && !raw.configurable) Reflect.defineProperty(target, prop, given);
								return defined;
							}
							// A node of a run's tree defines on its own copy of the array it fronts, and holds what it defines over the
							// live value it fronts (see runTreeHolds).
							if (inRunTree(wrapper)) {
								ownRunTreeArray(wrapper);
								markRunTreeHeld(wrapper, prop);
							}
							if (target === wrapper) {
								// This branch records no readOnlyKeys, so storeDescriptorOf relies on reportsWritable falling back to the holder.
								if (!Reflect.defineProperty(target, prop, storeDescriptorOf(wrapper, prop, descriptor))) return false;
								// A deletion of the member queued for the load is behind this definition, which lands
								// at once: the member ends as the defined one, as on the plain object (#653), and — a
								// deletion having come before it — lists where the definition put it (#1249 review).
								if (
									wrapper.____slothletInternal.mode === "lazy" &&
									!wrapper.____slothletInternal.state.materialized &&
									hasQueuedDelete(prop)
								) {
									SetMethods.add((wrapper.____slothletInternal.writtenAfterDelete ??= new Set()), prop);
									wrapper.___dropQueuedChange("deleteProperty", prop);
								}
								if (heldNode !== null || definedBeforeLoad())
									SetMethods.add((wrapper.____slothletInternal.userAssignedKeys ??= new Set()), prop);
								return true;
							}
							// A sealed node holds its members on the shell (see the preventExtensions trap), where a definition
							// changes them as it would on the object, a value going through the node's own write.
							if (!Reflect.isExtensible(target)) return defineOnSealedShell(wrapper, target, prop, descriptor);
							const internal = wrapper.____slothletInternal;
							// As the set trap does: a lazy node loads first, so loading does not overwrite the definition.
							if (internal.mode === "lazy" && !internal.state.materialized && !internal.state.inFlight) wrapper.___materialize();
							// A wrap-on-set live view (#495) holds its impl as the value itself: the definition lands on it, as the
							// same definition of the object does, with the attributes as asked (a partial one keeps the member's
							// others), and the member the node cached at the key is dropped, so reads re-resolve from the impl and
							// never shadow a later raw update of it (#340).
							// An accessor defined at runtime runs as the node's module, as an exported one does (#597).
							descriptor = adoptDefinedAccessor(wrapper, descriptor);
							const liveImpl =
								!MapMethods.has(FRAMEWORK_WRITES, wrapper) && !inRunTree(wrapper) && internal.deferChildAdopt === true
									? internal.impl
									: null;
							if (
								liveImpl !== null &&
								liveImpl !== undefined &&
								(typeof liveImpl === "object" || typeof liveImpl === "function") &&
								!Arrays.isArray(liveImpl) &&
								// A composition layer the node's impl is (a composed function default's, or the carry
								// layer a merge-replace laid, #1732) is a proxy, but it is the value the definition
								// stands for: its own defineProperty trap decides, holding or refusing the member as
								// the value's own would. A module's own Proxy is answered by its route above.
								(!util.types.isProxy(liveImpl) || isCompositionLayer(liveImpl)) &&
								!(EventEmitter && inherits(liveImpl, EventEmitter))
							) {
								// A class instance takes the accessor as the node adopted it (#589); a plain object takes the
								// accessor as it was defined, as the object itself would.
								const liveDescriptor = "value" in raw ? raw : isClassInstance(liveImpl) ? descriptor : raw;
								if (!canDefine(liveImpl, prop, liveDescriptor)) return false;
								// What the impl holds once the definition is made, probed on a scratch object first, so a definition that
								// cannot be made is refused before anything is changed. A member left non-configurable is reported from
								// the shell too (the proxy's invariants are checked against it), so the shell holds it as the impl does.
								const probe = {};
								const existing = Reflect.getOwnPropertyDescriptor(liveImpl, prop);
								if (existing !== undefined) Reflect.defineProperty(probe, prop, existing);
								if (!Reflect.defineProperty(probe, prop, liveDescriptor)) return false;
								const resulting = Reflect.getOwnPropertyDescriptor(probe, prop);
								if (!Reflect.defineProperty(liveImpl, prop, liveDescriptor)) return false;
								if (hasOwn(wrapper, prop)) delete wrapper[prop];
								if (resulting !== undefined && resulting.configurable === false) {
									// The shell holds the halves the definition gave, since the engine compares it with those; a half the
									// definition doesn't name is the member's own, checked for whoever runs it.
									const fixedOnShell =
										"value" in resulting
											? {
													__proto__: null,
													// The value the definition gave, as the live impl took it - the engine compares a
													// non-configurable, non-writable definition's value with what the target holds
													// (SameValue), and a read here would hold the member's node, which is not the
													// value the definition gave (#2391 follow-up). A reader is served through the
													// impl, where the member is wrapped, not through this shell record.
													value: resulting.value,
													writable: resulting.writable,
													enumerable: resulting.enumerable,
													configurable: false
												}
											: fixedHalves({
													__proto__: null,
													get: resulting.get,
													set: resulting.set,
													enumerable: resulting.enumerable,
													configurable: false
												});
									if (!Reflect.defineProperty(target, prop, fixedOnShell)) return false;
								}
								return true;
							}
							// An array member defines on its current array (#602), unless the position lies past a read-only length.
							if (Arrays.isArray(target)) return isPastFixedLength(target, prop) ? false : definePropertyTrap(target, prop, descriptor);
							const bindsTarget = definitionBindsTarget(target, wrapper, prop, descriptor);
							// A partial definition binding the shell (`{ configurable: false }`) keeps the member as it is: the shell
							// takes the rest of its descriptor from the member, its value as the node holds it (#603 review).
							let shellDescriptor = descriptor;
							if (bindsTarget && !hasOwn(target, prop) && !("get" in descriptor) && !("set" in descriptor)) {
								const member = getOwnPropertyDescriptorTrap(target, prop, false);
								if (member && "value" in member) {
									// The member's own writability is taken with the rest of its descriptor: a member already
									// read-only stays so, as the same partial definition of the plain object leaves it (#2147).
									shellDescriptor = {
										__proto__: null,
										value: shellValue(wrapper, prop),
										writable: member.writable !== false,
										enumerable: member.enumerable,
										configurable: member.configurable,
										...descriptor
									};
								}
							}
							// A node built from a copy of a module's own object defines the member on that object too, as the same
							// definition of the object does (#746).
							const moduleObject =
								MapMethods.has(FRAMEWORK_WRITES, wrapper) || inRunTree(wrapper) ? null : moduleObjectOf(wrapper, prop, false, true);
							// A class instance the node holds as it is takes the definition too, as a write through the node lands on it
							// (#589): it then lists and serializes the member where it was made, as the instance defined on does (#971).
							// An accessor is held as the node adopted it, so whoever reads it off the instance runs it as the node's module.
							const instance =
								moduleObject === null && !MapMethods.has(FRAMEWORK_WRITES, wrapper) && !inRunTree(wrapper) && definesOnInstance(wrapper)
									? wrapper.____slothletInternal.impl
									: null;
							const instanceDescriptor = "value" in raw ? raw : descriptor;
							// All are checked before any changes, so a refusal by one leaves the others as they were.
							if (
								(bindsTarget && !canDefine(target, prop, shellDescriptor)) ||
								!canDefine(wrapper, prop, descriptor) ||
								(moduleObject !== null && !canDefine(moduleObject, prop, raw)) ||
								(instance !== null && !canDefine(instance, prop, instanceDescriptor))
							)
								return false;
							if (moduleObject !== null && !Reflect.defineProperty(moduleObject, prop, raw)) return false;
							if (instance !== null && !Reflect.defineProperty(instance, prop, instanceDescriptor)) return false;
							if (moduleObject !== null) SetMethods.add(moduleObjectKeys(moduleObject), prop);
							// Whether the member takes a write once defined, as the same definition leaves it on an object (#749): the
							// node's own store keeps every member read-only, so what was asked for is remembered beside it.
							const wasData = hasOwn(wrapper, prop) && "value" in Reflect.getOwnPropertyDescriptor(wrapper, prop);
							const wasWritable = wasData && reportsWritable(wrapper, prop);
							// The target of a member this definition fixes holds the halves the definition gave, since the engine
							// compares it with those; a half the definition doesn't name is the member's own, checked for whoever
							// runs it. A definition with a value names neither half, so it passes through unchanged. The node's own
							// store below keeps the bare half.
							if (bindsTarget) Reflect.defineProperty(target, prop, fixedHalves(shellDescriptor));
							if (!Reflect.defineProperty(wrapper, prop, storeDescriptorOf(wrapper, prop, descriptor))) return false;
							if ("value" in descriptor || "get" in descriptor || "set" in descriptor) dropAdoptedRecord(wrapper, prop);
							// A deletion of the member queued for the load is behind this definition, which lands
							// at once: the member ends as the defined one, as on the plain object (#653), and — a
							// deletion having come before it — lists where the definition put it (#1249 review).
							if (internal.mode === "lazy" && !internal.state.materialized && hasQueuedDelete(prop)) {
								SetMethods.add((internal.writtenAfterDelete ??= new Set()), prop);
								wrapper.___dropQueuedChange("deleteProperty", prop);
							}
							const isAccessor = "get" in descriptor || "set" in descriptor;
							const staysWritable = !isAccessor && ("writable" in descriptor ? descriptor.writable === true : wasWritable);
							if (isAccessor || staysWritable) {
								if (internal.readOnlyKeys) SetMethods.delete(internal.readOnlyKeys, prop);
							} else SetMethods.add((internal.readOnlyKeys ??= new Set()), prop);
							if (heldNode !== null || definedBeforeLoad()) SetMethods.add((internal.userAssignedKeys ??= new Set()), prop);
							return true;
						},
						(args) => ("value" in args[2] ? args[2].value : NO_STORED_VALUE),
						"define"
					),
					// A member a module created at runtime is no one's once deleted.
					deleteProperty: placingTrap(wrapper, deletePropertyTrap, null, "delete"),
					// Array-targeted wrappers expose Array.prototype so array methods and `instanceof Array`
					// resolve. Generalized beyond arrays for a wrap-on-set/add() GRAFTED subtree (#340,
					// gated on `deferChildAdopt` — the same flag that marks that whole subtree), AND for any
					// EventEmitter-derived impl regardless of how it was mounted: a live OBJECT impl there
					// (a wrap-on-set plain object, an EventEmitter-derived instance, a real `net.Socket`
					// mounted via wrap-on-set OR api.add(), …) exposes its own REAL prototype chain, so
					// `instanceof` against the actual class resolves correctly instead of always failing
					// against a null prototype. An ORDINARY framework-built namespace/folder wrapper's impl
					// is an internal scaffold object (e.g. `{}`) whose own prototype is irrelevant to the
					// wrapper's identity — those keep the null prototype exactly as before; only a deferred
					// (grafted) subtree or an EventEmitter-derived impl is generalized. Keyed off the LIVE
					// impl (not the fixed target) so a reused wrapper whose impl is swapped stays consistent
					// with the get trap's array delegation.
					//
					// Proxy invariant guard: for the array case the proxy TARGET is the array itself (its
					// real prototype already IS Array.prototype, so that branch is self-consistent even once
					// non-extensible). For the non-array live-identity case the target is `wrapper` — a
					// DIFFERENT object from `impl` — so once `target` becomes non-extensible (a user calling
					// `Object.preventExtensions()`/`Object.freeze()` on this proxy), the spec requires
					// `getPrototypeOf` to return `target`'s own real prototype exactly, or the engine throws
					// on every subsequent `instanceof`/`Object.getPrototypeOf()` call. Fall back to
					// `Reflect.getPrototypeOf(target)` in that case rather than substituting `impl`'s.
					// A callable node's target is a bare function shell, and an array member's an empty array shell
					// (#603, #609), while the members live on the wrapper or the module's array. Sealing a shell alone
					// would leave reflection reporting members the target cannot hold, which the proxy invariants
					// forbid once it is non-extensible. Its reported members are copied onto the shell first, so the
					// sealed node lists, describes and reads them from there.
					preventExtensions: (target) => {
						// Closing a node already closed changes nothing, as on a plain object (#667).
						syncArrayIntegrity(wrapper, target);
						if (!Reflect.isExtensible(target)) return true;
						// Sealing or freezing a node changes what its owner may write to it, so a module may do it only to a
						// node it owns (#625). Checked before anything is sealed: a refused freeze leaves the node as it was.
						assertOwnedWrite(wrapper, null);
						// A full-isolation run's `self` closes its own view of the node once the change is allowed (see runWrite).
						const runSink = takeRunWrite(wrapper, null);
						if (runSink !== null) return runSink({ op: "close" });
						// A node whose impl is itself a node closes the node it fronts, as closing the node would (#1394): the fronted node's own trap answers — its checks and its refusals included — and this
						// node's shell seals to hold what it reports. The impl may be the fronted node's proxy or the
						// wrapper instance itself (a `self` view unwraps to it, #625).
						const closeImpl = wrapper.____slothletInternal.impl;
						const closeFronted = frontedProxyOf(closeImpl);
						if (closeFronted !== null) {
							const closed = delegatedChangeOf(wrapper, closeImpl, closeFronted, (target) => Reflect.preventExtensions(target));
							if (!closed) return false;
							return sealShell(target);
						}
						// Closing api structure is refused, once the fronted node's own answers had their say and this node
						// closes only itself: a refused close leaves the node as it was (#1259). The kind is the one on the path's
						// ownership entries, and the permission refusal comes before the structure one (#1464).
						refuseNodeStructureClose(wrapper, "STRUCTURE_CLOSE_WHERE_CLOSING_NODE", wrapper.____slothletInternal.apiPath);
						// A node fronting a module's own object closes that object too, as closing the object does (#757): the
						// object refusing it refuses it here, before the node changes. Composing never changes a module's value, and
						// neither does a node of a run's own tree, which shares the module's values with the instance: it closes itself.
						const moduleObject =
							wrapper.____slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, wrapper) || inRunTree(wrapper)
								? null
								: moduleObjectOf(wrapper);
						if (moduleObject !== null && !Reflect.preventExtensions(moduleObject)) return false;
						// So does a node over a module's own Proxy, which answers every operation on the node with its traps, behind the
						// layer the build put over it or not: one that refuses to be closed leaves the node open, as it stays open
						// itself (#972).
						const closedProxy = layerUnderlying(wrapper.____slothletInternal.impl);
						const closesModuleProxy =
							moduleObject === null &&
							!(wrapper.____slothlet.____buildDepth > 0) &&
							!MapMethods.has(FRAMEWORK_WRITES, wrapper) &&
							!inRunTree(wrapper) &&
							util.types.isProxy(closedProxy) &&
							!runtime_isWrappedClassInstance(closedProxy) &&
							(isModuleProxy(closedProxy) || isModuleStandIn(closedProxy));
						if (closesModuleProxy && !onImpl(wrapper, () => Reflect.preventExtensions(closedProxy))) return false;
						if (closesModuleProxy) {
							// A closing changes what the node's holder may write afterwards, so whoever closes it must be
							// allowed the node itself: held to the call of the node, as the seal's own reads were before its
							// members were decided fresh at their own paths (#1994 own-path rule). Refused after the module's
							// own trap ran (see the held-fronted-agree rows): the closing leaves the node as it was.
							enforcePermission(wrapper, [], false, null);
						}
						// Sealing reads the node's own descriptors, which must not start a sync of the half-sealed shell.
						const internalState = wrapper.____slothletInternal;
						const syncing = internalState.integritySyncing;
						internalState.integritySyncing = true;
						try {
							return sealShell(target);
						} finally {
							internalState.integritySyncing = syncing;
						}
					},
					// A module may freeze or seal its own array after the node was read; the node reports what the array is.
					isExtensible: (target) => {
						syncArrayIntegrity(wrapper, target);
						wrapper.___followModuleIntegrity(target);
						return Reflect.isExtensible(target);
					},
					// A prototype set on an array member is set on its array, under a composed node's layer, which refuses
					// one itself; a sealed shell keeps the one it reports.
					setPrototypeOf: (target, proto) => {
						// A member read off the prototype can be one a front's path answers by (see `pathPlace` in run): its
						// cache answers by it.
						wrapper.____slothlet._bumpFrontEpoch();
						// A prototype set on a node is set on its module's value: a module may do it only to a node it owns (#625).
						assertOwnedWrite(wrapper, null);
						// A full-isolation run's `self` keeps the prototype in the run once the change is allowed (see runWrite).
						const runSink = takeRunWrite(wrapper, null);
						if (runSink !== null) {
							if (!Reflect.isExtensible(target)) return Reflect.getPrototypeOf(target) === unwrapSelfView(proto);
							return runSink({ op: "prototype", prototype: proto });
						}
						const impl = wrapper.____slothletInternal.impl;
						// A node of a run's own tree shares the module's values with the instance: a prototype set on it that would be
						// set on one of them is the node's own instead, which it reports and inherits through.
						if (inRunTree(wrapper) && prototypeOnSharedValue(wrapper)) {
							if (!Reflect.isExtensible(target)) return Reflect.getPrototypeOf(target) === proto;
							const internal = wrapper.____slothletInternal;
							if (internal.mode === "lazy" && !internal.state.materialized) return false;
							internal.runPrototype = { prototype: unwrapSelfView(proto) };
							return true;
						}
						// A node whose impl is itself a node delegates the prototype set to it: the node it fronts answers
						// with its own traps — its checks and its refusals included — as the same set on it would (#1394). The impl may be the fronted node's proxy or the wrapper instance itself (a `self`
						// view unwraps to it, #625); the delegation targets the node's proxy either way.
						const protoFronted = !inRunTree(wrapper) ? frontedProxyOf(impl) : null;
						if (protoFronted !== null) {
							if (!Reflect.isExtensible(target)) return Reflect.getPrototypeOf(target) === proto;
							return delegatedChangeOf(wrapper, impl, protoFronted, (target) => Reflect.setPrototypeOf(target, unwrapSelfView(proto)));
						}
						// A node fronting a module's own Proxy (a stand-in for one included) sets the prototype through the
						// Proxy: its setPrototypeOf trap decides, as a prototype set on the value the node holds does (#1394).
						// A run-tree node's own prototype keeps its path above.
						const prototypeProxy = !inRunTree(wrapper) ? moduleProxyRoute(impl, null) : null;
						if (prototypeProxy !== null) {
							if (!Reflect.isExtensible(target)) return Reflect.getPrototypeOf(target) === proto;
							if (wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized) return false;
							return Reflect.setPrototypeOf(prototypeProxy, unwrapSelfView(proto));
						}
						// A node fronting a module's own object sets that object's prototype, which the node reports (#757); a
						// closed node keeps the one its shell holds, as the closed object does.
						const moduleObject = MapMethods.has(FRAMEWORK_WRITES, wrapper) ? null : moduleObjectOf(wrapper);
						if (moduleObject !== null && !Arrays.isArray(impl)) {
							if (!Reflect.isExtensible(target)) return Reflect.getPrototypeOf(target) === proto;
							return Reflect.setPrototypeOf(moduleObject, unwrapSelfView(proto));
						}
						if (!Reflect.isExtensible(target)) return Reflect.getPrototypeOf(target) === proto;
						if (Arrays.isArray(impl)) return Reflect.setPrototypeOf(layerUnderlying(impl), proto);
						// A node reports its impl's prototype and its members inherit through the impl, so the change goes there or
						// nowhere: setting it on the shell answered true and changed nothing (#802). A value the module holds as it
						// is (an emitter, a class instance) takes it, as setting it on that value does.
						const internal = wrapper.____slothletInternal;
						if (internal.mode === "lazy" && !internal.state.materialized) return false;
						if (
							impl !== null &&
							typeof impl === "object" &&
							!util.types.isProxy(impl) &&
							hasOwn(internal, "sourceValue") &&
							internal.sourceValue === impl
						)
							return Reflect.setPrototypeOf(impl, unwrapSelfView(proto));
						// A function node never writes to the module's function (a member written through it stays the node's), and
						// a namespace slothlet composed is no value of a module's: either takes the prototype on its own record,
						// which the node reports and inherits from (see fillPrototype). Any other node answers true only
						// for the prototype it already has.
						if (!ownsPrototype(wrapper)) {
							return unwrapSelfView(proto) === (typeof impl === "function" ? Reflect.getPrototypeOf(impl) : heldPrototype());
						}
						// The one its value came with is the node's again as it was before any was given.
						const given = behindGivenView(unwrapSelfView(proto));
						wrapper.___recordedPrototype();
						internal.prototypeGiven = given !== (typeof impl === "function" ? Reflect.getPrototypeOf(impl) : Objects.prototype);
						internal.prototype = given;
						return true;
					},
					getPrototypeOf: (target) => {
						// A prototype of a module's own handed out is saved first for the runs open (see helpers/run-snapshot).
						if (anyRunOpen()) wrapper.___checkpointPrototypeHandout(snapshotPrototype(wrapper));
						return reportedPrototype(target, () => takeCapturedAccess(wrapper));
					}
				};
				// What code changes on the node at runtime is noted, so a reload keeps it (#1132).
				proxyHandler.set = notingTrap(wrapper, proxyHandler.set);
				proxyHandler.defineProperty = notingTrap(wrapper, proxyHandler.defineProperty);
				proxyHandler.deleteProperty = notingTrap(wrapper, proxyHandler.deleteProperty);
				// A run that started before a change reads the node as it was (see helpers/run-snapshot): every trap that changes
				// the node saves it first, once per window, while a run is open.
				{
					const { set, defineProperty, deleteProperty, setPrototypeOf, preventExtensions } = proxyHandler;
					const save = () => {
						if (anyRunOpen()) snapshotBarrier(wrapper);
					};
					proxyHandler.set = (target, prop, value, receiver) => (save(), set(target, prop, value, receiver));
					proxyHandler.defineProperty = (target, prop, descriptor) => (save(), defineProperty(target, prop, descriptor));
					proxyHandler.deleteProperty = (target, prop) => (save(), deleteProperty(target, prop));
					proxyHandler.setPrototypeOf = (target, prototype) => (save(), setPrototypeOf(target, prototype));
					proxyHandler.preventExtensions = (target) => (save(), preventExtensions(target));
				}
				// Once a restart() replaces this wrapper's tree, every trap forwards to the live tree (#504).
				const proxyTraps = withRestartForwarding(proxyHandler, wrapper);
				wrapper.____slothletInternal.proxy = enrollFront(proxyTarget, proxyTraps, () => wrapper.___brandRoute());
				WeakMapMethods.set(NODE_TARGETS, wrapper, proxyTarget);
				if (Arrays.isArray(proxyTarget)) adoptArrayIntegrity(wrapper);
				else adoptObjectIntegrity(wrapper);
				// Kept only for a proxy that is not callable yet: ___upgradeToCallableProxy() builds the callable
				// replacement from the same handler and re-points these traps at it (#533).
				if (typeof proxyTarget !== "function") {
					wrapper.____slothletInternal.proxyHandler = proxyHandler;
					wrapper.____slothletInternal.proxyTraps = proxyTraps;
				} else if (wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.isCallableLocked) {
					// Kept for a lazy node built on a function target before its value is known:
					// ___settleLazyProxy() rebuilds it on eager's target once the value is known to be no function.
					wrapper.____slothletInternal.lazyProxyHandler = proxyHandler;
					wrapper.____slothletInternal.lazyProxyTraps = proxyTraps;
				}

				registerProxy(wrapper.____slothletInternal.proxy, wrapper);
				recordFunctionNode(wrapper);
				// Register this wrapper instance as genuine so permission enforcement can distinguish a real
				// caller identity (`ctx.currentWrapper`) from a forged object and fail closed on the latter.
				WeakSetMethods.add(trustedRootOwn.genuineWrappers, wrapper);
				// Indexed by its file, so code running from that file elsewhere is known to be this leaf's (#597). A node standing
				// for what a getter answered is not (see answerNode in values).
				if (wrapper.____slothletInternal.unindexed !== true) registerLeafFile(wrapper);
				return wrapper.____slothletInternal.proxy;
			}
		}
	);
}
