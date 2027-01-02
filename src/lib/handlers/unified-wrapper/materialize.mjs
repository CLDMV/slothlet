/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/materialize.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:22-08:00 (1798825342)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Materialize layer of the wrapper: implementation cloning and extraction, lazy materialization, adoption of a module's members and child wrappers.
 *
 * Upward services: none; this layer reads only layers below it and the table's own entries.
 * @module @cldmv/slothlet/handlers/unified-wrapper/materialize
 * @internal
 */

import { util, EventEmitter } from "#helpers/platform";
import { closeKindOfInternal, holdsData, holdsHanded, holdImpl } from "#helpers/structure-close";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";

import {
	copyForComposition,
	carryAccessorHolder,
	carriedAccessorHolder,
	copySourceOf,
	carryOver,
	isCarryLayer,
	isPlainHostObject,
	isCompositionLayer,
	layerHeldKeys,
	layerMethodOriginal,
	layerUnderlying,
	layerOnto,
	holdMember
} from "#helpers/composition";
import { ownThen } from "#helpers/promise-context";
import { dropMember, isFrameworkName, isFrameworkReservedKey, memberKeys } from "#helpers/reserved-keys";
import { combineCeilings, identityCeilings } from "#handlers/trusted-root";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	filterList,
	listPush,
	Map,
	MapMethods,
	mapEntriesToArray,
	mapList,
	Objects,
	Reflect,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	splitText,
	String,
	StringMethods,
	TypeError,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { anyRunOpen, domainOf, runsOpen, beforeChange } from "#helpers/run-snapshot";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { isFrameworkInternal, isFrameworkMarkerKey } from "#handlers/framework-internals";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { enrollFront } = brandRecordInternals("lib/handlers/unified-wrapper/materialize");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let trustedRootOwn,
	registerLeafFile,
	releaseLeafFileRefs,
	dropLeafFileRefsSubtree,
	hasOwn,
	frameworkWrite,
	inherits,
	isErrorValue,
	dataKind,
	snapshotBarrier,
	PENDING_CHANGES,
	NODE_TARGETS,
	dropRefusedChanges,
	ASSIGNED_DATA,
	holdsAssignedData,
	dataLevels,
	ADOPTED_ACCESSORS,
	MODULE_ADOPTED_ACCESSORS,
	accessorHolderOf,
	noteMergedAccessorNode,
	noteAccessorNode,
	forgetMergedAnswers,
	fillPrototype,
	RECONSTRUCTED_FROM,
	moduleObjectFor,
	recordObjectCycleNode,
	releaseModuleObjectNodes,
	releaseReplacedSubtree,
	registerModuleObject,
	originalAccessor,
	ownHalf,
	unwrapSelfView,
	isModuleProxy,
	moduleProxyMember,
	makerOf,
	permissionsOn,
	membrane,
	setFromNames,
	registerLeafFunction,
	followModuleObject,
	nodeInCycle,
	wrapperDebugEnabled,
	createNamedProxyTarget,
	isAwaitableThen,
	hasThenMember,
	thenableExportError,
	isThenableModuleValue,
	isPosition,
	withRestartForwarding,
	forwardHandlerTo,
	enforceRead,
	assertOwnedWrite,
	assertOwnedWriteAt,
	capturedReader,
	readAsReader,
	defineProxyInspect,
	UnifiedWrapper,
	isClassInstance,
	resolveWrapper,
	registerProxy,
	captureFile,
	runTreeHides,
	inRunTree,
	heldMemberDescriptor,
	memberUnchanged,
	circular,
	noteRuntimeChange,
	unnoteRuntimeChange,
	checkpointNodeBuiltins,
	checkpointNodePrototypes,
	isWrapper,
	noteInstanceSource,
	walkShapes,
	moduleProxyShapeEntry;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * Put a module's accessor on a wrapper as one that runs its getter and setter with the api node as
 * `this`, so a read runs the getter and a write runs the setter, as on the object itself.
 * @param {object} wrapper - The wrapper to hold the member.
 * @param {PropertyKey} key - The member's key.
 * @param {{get?: Function, set?: Function}} accessor - The module's own getter and setter.
 * @param {boolean} [enumerable=true] - Whether the member is enumerable, as it is on the object it came from.
 * @param {object} [holder] - The object the accessor was taken from, when it is not the module's own object the node
 *   fronts: a merge brought it from another module's object, which keeps deciding a write for it.
 * @returns {void}
 * @private
 *
 * @example
 * defineAdoptedAccessor(wrapper, "total", descriptor);
 */
function defineAdoptedAccessor(wrapper, key, accessor, enumerable = true, holder = undefined) {
	// A half the member's own object holds that is a checking half of this node's member stands for the half the node
	// holds (see nodeOriginalHalf), as a description given back does at the defineProperty trap; a half in its `self`
	// view is taken out of the view first (#1470). Every other half is adopted as it is.
	const given = { __proto__: null };
	if (typeof accessor?.get === "function") given.get = unviewedHalf(wrapper, key, accessor.get);
	if (typeof accessor?.set === "function") given.set = unviewedHalf(wrapper, key, accessor.set);
	const adopted = adoptAccessor(wrapper, given);
	// The accessor is the module's own, taken onto the node at the build: the module's own object decides a write
	// for it (#1823). Both of its pairs are recorded, for the places that hold either — a node's own descriptor
	// holds the adopted half, a run's view holds the module's own — so a descriptor answers by one of the two
	// recorded pairs, and one the build wrote nothing for (a runtime define, a reload re-point) matches none.
	let records = WeakMapMethods.get(MODULE_ADOPTED_ACCESSORS, wrapper);
	if (records === undefined) {
		records = new Map();
		WeakMapMethods.set(MODULE_ADOPTED_ACCESSORS, wrapper, records);
		noteAccessorNode(wrapper);
	}
	if (holder !== undefined && MapMethods.get(records, key)?.holder === undefined) noteMergedAccessorNode(wrapper);
	else forgetMergedAnswers(wrapper);
	MapMethods.set(records, key, {
		adopted: { get: adopted.get, set: adopted.set },
		raw: { get: accessor.get, set: accessor.set },
		holder,
		// The value the node held then: a merge can give it another (an added function) and leave its accessors.
		from: wrapper.____slothletInternal.impl
	});
	Objects.defineProperty(wrapper, key, {
		__proto__: null,
		...adopted,
		enumerable,
		configurable: true
	});
}

/**
 * Who a module's adopted half runs as (#1278): the api node, unless the read or write that reached it was made on a
 * receiver of its own — an object that inherits from the node running the half with itself as `this`, as the language
 * answers the same read of a plain object.
 * @param {object} wrapper - The wrapper the half was adopted for.
 * @param {*} receiver - The `this` the half was invoked with.
 * @param {Function} nodeOf - The wrapper's node reader (see {@link adoptAccessor}).
 * @returns {*} The `this` to run the half with.
 * @private
 */
function runAsReceiver(wrapper, receiver, nodeOf) {
	const node = nodeOf();
	return receiver !== undefined &&
		receiver !== null &&
		receiver !== wrapper &&
		receiver !== node &&
		(typeof receiver === "object" || typeof receiver === "function")
		? receiver
		: node;
}

/**
 * The getter and setter an adoption puts on a wrapper for a module's own: each runs the module's half with the api
 * node as `this`, as the module the node belongs to (see {@link runAccessor}). A half that is already an
 * adoption's is kept, and a half that is not a function is left out.
 * @param {object} wrapper - The wrapper to hold the member.
 * @param {{get?: Function, set?: Function}} accessor - The module's own getter and setter.
 * @returns {{get: Function|undefined, set: Function|undefined}} The adopted halves.
 * @private
 *
 * @example
 * Object.defineProperty(wrapper, "total", { ...adoptAccessor(wrapper, descriptor), enumerable: true });
 */
function adoptAccessor(wrapper, { get, set }) {
	const node = () => wrapper.____slothletInternal.proxy ?? wrapper;
	let cache = WeakMapMethods.get(ADOPTIONS, wrapper);
	if (!cache) WeakMapMethods.set(ADOPTIONS, wrapper, (cache = { get: new WeakMap(), set: new WeakMap() }));
	// The same half of the same accessor is adopted once per node, so describing it twice gives the same function. A
	// half the node's own already — an adopted one, or a checking half one of its descriptions handed out, which
	// stands for itself — is kept as it is, in its `self` view when it is handed in one (#1470).
	const adopt = (half, kind, make) => {
		if (typeof half !== "function") return undefined;
		if (ownHalf(half)) return half;
		let adopted = WeakMapMethods.get(cache[kind], half);
		if (!adopted) {
			adopted = make(half);
			WeakMapMethods.set(cache[kind], half, adopted);
			WeakMapMethods.set(ADOPTED_ACCESSORS, adopted, half);
		}
		return adopted;
	};
	return {
		// What the getter answers is the member the node holds, as a data member is: handed out as the member read hands
		// one out, never attributed to the node as a call's result is. A read handed a receiver of its own (#1278) runs
		// the module's half with that receiver as `this`, as the language answers the same read of a plain object: the
		// half lives on the node, the read was made on the receiver.
		get: adopt(
			get,
			"get",
			(original) =>
				function () {
					const receiver = this;
					return wrapper.___runAccessor(original, runAsReceiver(wrapper, receiver, node), [], false);
				}
		),
		set: adopt(
			set,
			"set",
			(original) =>
				function (value) {
					const receiver = this;
					return wrapper.___runAccessor(original, runAsReceiver(wrapper, receiver, node), [value]);
				}
		)
	};
}

/**
 * Each wrapper's adoptions, by the module's own getter or setter.
 * @type {WeakMap<object, {get: WeakMap<Function, Function>, set: WeakMap<Function, Function>}>}
 * @private
 */
const ADOPTIONS = new WeakMap();

/**
 * The cache key of a take by the host, which has no module to key the half by: one shared key, since a half the host
 * took is held to whoever runs it, so there is one such half per adopted half and member. A WeakMap key cannot be
 * `null`, and the host is not a wrapper to key by.
 * @type {object}
 * @private
 */
const HOST_TAKE_KEY = { __proto__: null };

/**
 * The checking halves a node's descriptions hand out, by the adopted half each checks, the member's key, and the take
 * that asked for the description: the module it was made for, and the calls that module's code ran inside (#1470).
 * One checking half per take, so two descriptions of one member taken in one take name the same half, and no take's
 * answer is another's.
 * @type {WeakMap<Function, WeakMap<object, Map<PropertyKey, WeakMap<object, Function>>>>}
 * @private
 */
const CHECKED_ACCESSOR_GETS = new WeakMap();

/**
 * The checking setters a node's descriptions hand out, by the adopted half each checks and the member's key (see
 * {@link CHECKED_ACCESSOR_GETS}).
 * @type {WeakMap<Function, WeakMap<object, Map<PropertyKey, WeakMap<object, Function>>>>}
 * @private
 */
const CHECKED_ACCESSOR_SETS = new WeakMap();

/**
 * What each checking half stands for, by the node and the member it was handed out for: a definition that names a
 * checking half for the same node and member defines the half it stands for, as a description given back does at the
 * root (see `rootOriginalHalves` in root); on another node or member the check stays (#1470).
 * @type {WeakMap<Function, {wrapper: object, prop: string|symbol, half: Function, taken: Function}>}
 * @private
 */
const CHECKED_HALF_RECORDS = new WeakMap();

/**
 * The half of a member accessor a node's description hands out, which decides at its call (#1470): the getter's
 * answer is the member read, held to the member's read rule for whoever ran the half, and the setter holds whoever
 * runs it to the member's write rule before it runs — the same decisions the read and the assignment through the node
 * are held to. The module's own half runs as the module the node belongs to (see {@link adoptAccessor}), and the
 * member's rule is decided for who ran the half, so a half an allowed reader keeps refuses a reader the rules refuse
 * and answers the host, as a read or an assignment each of them makes does.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} adopted - The adopted half (see {@link adoptAccessor}).
 * @param {"get"|"set"} kind - Which half it is.
 * @param {string|symbol} prop - The member's key.
 * @param {{wrapper: object, ceiling: object|null}|null} taker - The module the description is made for (see
 *   {@link capturedReader}), whose standing each half decides the access by, or null when the host took it and the
 *   half decides by whoever runs it.
 * @returns {Function} The half a description hands out.
 * @private
 *
 * @example
 * checkedAccessorHalf(wrapper, adopted.get, "get", "total", capturedReader(wrapper));
 */
function checkedAccessorHalf(wrapper, adopted, kind, prop, taker) {
	const table = kind === "get" ? CHECKED_ACCESSOR_GETS : CHECKED_ACCESSOR_SETS;
	const takerKey = taker === null || taker === undefined ? HOST_TAKE_KEY : taker.wrapper;
	let byTaker = WeakMapMethods.get(table, adopted);
	if (byTaker === undefined) WeakMapMethods.set(table, adopted, (byTaker = new WeakMap()));
	let byProp = WeakMapMethods.get(byTaker, takerKey);
	if (byProp === undefined) WeakMapMethods.set(byTaker, takerKey, (byProp = new Map()));
	let byCeiling = MapMethods.get(byProp, prop);
	if (byCeiling === undefined) MapMethods.set(byProp, prop, (byCeiling = new WeakMap()));
	// One checking half per take: the module the description was made for, and the calls its code ran inside. The
	// answer belongs to the exact take (#1470), so one take's ceiling decides no other take's half, and a removed
	// module's half is collected with the module. A take by the host has no ceiling: one key for all of them (see
	// HOST_TAKE_KEY).
	const ceilingKey =
		taker === null || taker === undefined
			? HOST_TAKE_KEY
			: (Reflect.apply(combineCeilings, undefined, identityCeilings({ currentWrapper: taker.wrapper, ceiling: taker.ceiling })) ??
				taker.wrapper);
	let checked = WeakMapMethods.get(byCeiling, ceilingKey);
	if (checked !== undefined) return checked;
	// Whether the take the half decides by still stands (#1470): the module that took the description must be there.
	// A removed module's own code is refused as whoever runs it (see PERMISSIONS.md, a removed node leaves what it
	// made without standing), but a checking half is not that code - slothlet made it around the member's own half,
	// and the member's module is still there. So a take by a module that is since removed decides nothing, and the
	// half answers as if the host had taken it: held to whoever runs it.
	const takerStands = () => Boolean(taker) && !wrapper.____slothlet.handlers.apiManager.isRemovedCaller(taker.wrapper);
	// The answer held to the module that took the description, and the calls its code ran inside when it took it.
	const takerReads = (answer) => (takerStands() ? readAsReader(wrapper, prop, answer, taker) : answer);
	// The write held to the module that took the description, and the calls its code ran inside when it took it.
	const takerWrites = () => {
		if (!takerStands()) return;
		const parts = filterList(splitText(String(wrapper.____slothletInternal.apiPath), "."), (segment) => segment !== "");
		if (typeof prop === "string") listPush(parts, prop);
		assertOwnedWriteAt(wrapper, parts, {
			store: null,
			identity: { currentWrapper: taker.wrapper, ceiling: taker.ceiling }
		});
	};
	// The half as the take alone decides it: what a module's own Proxy holds (see proxyHalves).
	const taken = !taker
		? adopted
		: kind === "get"
			? function () {
					const answer = Reflect.apply(adopted, this, arguments);
					return takerReads(answer);
				}
			: function (value) {
					takerWrites();
					return Reflect.apply(adopted, this, [value]);
				};
	checked =
		kind === "get"
			? function () {
					const answer = Reflect.apply(adopted, this, arguments);
					// What the getter answered is the member read, held to the member's read rule for whoever ran the
					// half (#1470), as a read of the member through the node is - and to the module that took the
					// description, and the calls its code ran inside when it took it: both must be allowed, so a half a
					// refused module took refuses whoever runs it, the host and an allowed module alike, and a half an
					// allowed module keeps refuses a reader the rules refuse. A half the host took is held to whoever
					// runs it.
					enforceRead(wrapper, prop, answer);
					return takerReads(answer);
				}
			: function (value) {
					// The write the half stands for is held to whoever ran it (#1470), as an assignment to the member
					// through the node is - and to the module that took the description, and the calls its code ran
					// inside when it took it: both must be allowed (see the getter).
					assertOwnedWrite(wrapper, prop);
					takerWrites();
					return Reflect.apply(adopted, this, [value]);
				};
	WeakMapMethods.set(byCeiling, ceilingKey, checked);
	// The checking half stands for itself, as every half the node's adoptions hold does (see ADOPTED_ACCESSORS): an
	// "is it ours?" test answers yes for it, so a definition naming it is adopted as it is — the check stays — and
	// what the node holds of it is the half it stands for, which a definition given back names (#1470).
	WeakMapMethods.set(ADOPTED_ACCESSORS, checked, checked);
	// What this checking half stands for, by the node and member it was handed out for (see CHECKED_HALF_RECORDS): a
	// definition that names it for the same node and member defines the half it stands for.
	WeakMapMethods.set(CHECKED_HALF_RECORDS, checked, { wrapper, prop, half: adopted, taken });
	return checked;
}

/**
 * The half a checking half stands for, when the half a definition names is one the node's descriptions handed out for
 * the same member (see {@link CHECKED_HALF_RECORDS}): a description given back defines the accessor it was handed out
 * for, as the same definition does at the root (see `rootOriginalHalves` in root), and on another node or member the
 * check stays (#1470).
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member's key.
 * @param {Function} half - The half the definition names.
 * @returns {Function|null} The half it stands for, or `null` when it is no checking half of this node and member.
 * @private
 *
 * @example
 * nodeOriginalHalf(wrapper, "total", defined.get);
 */
function nodeOriginalHalf(wrapper, prop, half) {
	const record = WeakMapMethods.get(CHECKED_HALF_RECORDS, half);
	return record !== undefined && record.wrapper === wrapper && record.prop === prop ? record.half : null;
}

/**
 * A half with its `self` view taken off and the half the node holds asked for (see {@link nodeOriginalHalf}): the
 * one turn every half a definition names, a description given back or a closing shell holds takes. What the node
 * does not hold stays exactly the half that was written, its view off (#1470).
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member's key.
 * @param {Function} half - The half as the description holds it, maybe still in its view.
 * @returns {Function} The half to hold or run.
 * @private
 *
 * @example
 * given.get = unviewedHalf(wrapper, key, accessor.get);
 */
function unviewedHalf(wrapper, prop, half) {
	const bare = unwrapSelfView(half);
	return nodeOriginalHalf(wrapper, prop, bare) ?? bare;
}

/**
 * An accessor definition as a module's own Proxy takes it (#1470). A read or a write of the Proxy runs as a call of the
 * node that fronts it, so a checking half held there would ask the rules of the Proxy's module, whoever makes it. The
 * Proxy takes halves that decide by the module that took the description alone, and by nobody when the host took it.
 * The node's own target keeps the halves a definition that is not configurable was given with, which is what the
 * engine compares (the proxy invariants).
 * @param {PropertyDescriptor} descriptor - The definition.
 * @returns {PropertyDescriptor} The definition for the Proxy.
 * @private
 *
 * @example
 * Reflect.defineProperty(defineProxy, prop, proxyHalves(raw));
 */
function proxyHalves(descriptor) {
	if ("value" in descriptor) return descriptor;
	const held = { __proto__: null, ...descriptor };
	const taken = (half) => (typeof half === "function" ? WeakMapMethods.get(CHECKED_HALF_RECORDS, unwrapSelfView(half))?.taken : undefined);
	if ("get" in held) held.get = taken(held.get) ?? held.get;
	if ("set" in held) held.set = taken(held.set) ?? held.set;
	return held;
}

/**
 * An accessor as a closed or fixed member holds it for everyone (#1470): the one place that decides which halves
 * change. A half of slothlet's own (an adopted one or a checking one) goes back to the half the node holds and is
 * checked with no taker, so it decides for whoever runs it, never for who closed or fixed the member. A half that is
 * not slothlet's is one the run wrote itself, since what a module's object holds is adopted where it is read (see
 * {@link contentHalves}): it stays exactly the function that was written. With the permission system off, and where
 * no wrapper stands for the node, nothing changes.
 * @param {object|null} wrapper - The node's wrapper, or null when no wrapper stands for the value.
 * @param {string|symbol} prop - The member's key.
 * @param {PropertyDescriptor|undefined} described - The member as described, viewed or recorded.
 * @returns {PropertyDescriptor|undefined} The member to hold: the same object when no half changes.
 * @private
 *
 * @example
 * Reflect.defineProperty(shell, key, shellHalves(wrapper, key, described));
 */
function shellHalves(wrapper, prop, described) {
	if (!described || "value" in described || !checksHalves(wrapper)) return described;
	const held = { __proto__: null, ...described };
	if (ownHalf(held.get)) held.get = checkedAccessorHalf(wrapper, unviewedHalf(wrapper, prop, held.get), "get", prop, null);
	if (ownHalf(held.set)) held.set = checkedAccessorHalf(wrapper, unviewedHalf(wrapper, prop, held.set), "set", prop, null);
	return held;
}

/**
 * An accessor read off what a module's object holds, or held when a run started, with its halves adopted as the
 * node's (see {@link adoptAccessor}), so a run tells it from an accessor the run wrote itself (#1470). Two routes
 * stay raw, and "not ours = the run wrote it" is not always true there: a run opened inside a run has no wrapper
 * standing for the node (`nodeWrapperOf` is null), and a member closed
 * while the permission system is off keeps its raw half on the shell, which runs as its module once the system is
 * on again.
 * @param {object|null} wrapper - The node's wrapper, or null when no wrapper stands for the value.
 * @param {PropertyDescriptor|undefined} described - The member as the content holds it.
 * @returns {PropertyDescriptor|undefined} The member with its halves adopted.
 * @private
 *
 * @example
 * contentHalves(wrapper, Reflect.getOwnPropertyDescriptor(object, prop));
 */
function contentHalves(wrapper, described) {
	if (!described || "value" in described || !checksHalves(wrapper)) return described;
	return { __proto__: null, ...described, ...adoptAccessor(wrapper, described) };
}

/**
 * Whether the halves of a node's accessors are checked: a wrapper stands for the node and permissions are on.
 * @param {object|null} wrapper - The node's wrapper.
 * @returns {boolean} Whether they are.
 * @private
 */
function checksHalves(wrapper) {
	return wrapper?.____slothlet.handlers?.permissionManager?.isEnabled() ?? false;
}

/**
 * Run a half a member holds, as part of an access the node already decided (#1470): the one place that decides how a
 * held half runs. Its `self` view comes off, and this member's own checking half goes back to the half the node
 * holds (see {@link unviewedHalf}). What is left is asked, not what was held: a checking half of another node or
 * member runs directly, for whoever makes the access, and any other half runs as the node's module.
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member's key.
 * @param {Function} half - The half as it is held.
 * @param {*} receiver - Its `this`.
 * @param {Array<*>} args - Its arguments.
 * @param {boolean} [attribute=true] - Whether the answer is attributed to the node, as a call's result is.
 * @returns {*} What it returned.
 * @private
 *
 * @example
 * runHeldHalf(wrapper, "total", held.set, object, [value]);
 */
function runHeldHalf(wrapper, prop, half, receiver, args, attribute = true) {
	const held = unviewedHalf(wrapper, prop, half);
	return isCheckedHalf(held) ? Reflect.apply(held, receiver, args) : wrapper.___runAccessor(held, receiver, args, attribute);
}

/**
 * Whether a half is a checking half one of the node's descriptions handed out (see {@link CHECKED_HALF_RECORDS}),
 * which a definition naming it for another node or member keeps, and which runs as whoever runs it (#1470). A half
 * in its `self` view is taken out of the view first, as {@link ownHalf} in nodes does — the view is where a module's
 * half is handed out, and the record is keyed by the bare half.
 * @param {Function} half - The half.
 * @returns {boolean} Whether it is a checking half.
 * @private
 *
 * @example
 * isCheckedHalf(held.set);
 */
function isCheckedHalf(half) {
	return typeof half === "function" && WeakMapMethods.has(CHECKED_HALF_RECORDS, unwrapSelfView(half));
}

/**
 * An accessor's description as a node hands it out (#1470): each half the description holds is one that decides at
 * its call (see {@link checkedAccessorHalf}), so a half a module takes from a description checks who runs it, and a
 * reader the member's rules refuse is refused at the call of what it is handed. A data descriptor, a member the
 * permission system holds no rules for, and an accessor the wrapper holds no half of, are returned as they are.
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member's key.
 * @param {PropertyDescriptor|undefined} descriptor - The description the node reports.
 * @returns {PropertyDescriptor|undefined} The description to hand out.
 * @private
 *
 * @example
 * checkedAccessorHalves(wrapper, "total", described);
 */
function checkedAccessorHalves(wrapper, prop, descriptor) {
	if (!descriptor || (typeof descriptor.get !== "function" && typeof descriptor.set !== "function")) return descriptor;
	const pm = wrapper.____slothlet.handlers?.permissionManager;
	if (!pm || !pm.isEnabled()) return descriptor;
	// The module the description is made for is the taker of its halves (#1470): each half decides the access it
	// stands for as the taker's, whoever runs it. The setter's check is a write rule, so the halves are checked
	// whenever the permission system is on, read gating on or off - a module refused only a write takes no setter
	// that runs.
	const taker = capturedReader(wrapper);
	const adopted = adoptAccessor(wrapper, descriptor);
	const out = { __proto__: null, ...descriptor };
	// A half the member holds that is a checking half of another node or member runs as it is (#1470): the member
	// keeps the check it was defined with, so the description's half runs it for whoever runs it, and this member's
	// own rules gate the answer around it. It is never adopted as this node's own, which would run the check as this
	// node's module and refuse readers the half it stands for allows.
	if (typeof descriptor.get === "function") out.get = checkedAccessorHalf(wrapper, unwrapSelfView(adopted.get), "get", prop, taker);
	if (typeof descriptor.set === "function") out.set = checkedAccessorHalf(wrapper, unwrapSelfView(adopted.set), "set", prop, taker);
	return out;
}

/**
 * An accessor a run's record holds, as its reader is handed it (#1470): a half of slothlet's own decides at its call
 * as every described half does (see {@link checkedAccessorHalves}), and one the run wrote stays as it was written.
 * @param {object|null} wrapper - The node's wrapper, or null when no wrapper stands for the value.
 * @param {string|symbol} prop - The member's key.
 * @param {PropertyDescriptor} recorded - The member as the record holds it.
 * @returns {PropertyDescriptor} The member to describe.
 * @private
 *
 * @example
 * recordedHalves(wrapper, "total", entry.descriptor);
 */
function recordedHalves(wrapper, prop, recorded) {
	const ourGet = ownHalf(recorded.get);
	const ourSet = ownHalf(recorded.set);
	if (wrapper === null || (!ourGet && !ourSet)) return recorded;
	const checked = checkedAccessorHalves(wrapper, prop, recorded);
	return { __proto__: null, ...recorded, ...(ourGet ? { get: checked.get } : null), ...(ourSet ? { set: checked.set } : null) };
}

/**
 * A module's Proxy export as its node holds it (#597): its stand-in — under the layer the build laid over it, when it
 * has one — so every touch of it, slothlet's own checks included, runs its traps as a call of the node, under either
 * `permissions.caller.attribution` while the permission system is on (#726). Any other value is held as it is.
 * @param {object} wrapper - The node's wrapper.
 * @param {*} impl - The value.
 * @returns {*} What the node holds.
 * @private
 */
function implToAdopt(wrapper, impl) {
	if (!isModuleProxy(impl)) return impl;
	// A node's own Proxy export is a member of the node, not a value handed out: under either attribution its traps run
	// as a call of the node, while the permission system is on (#726).
	if (!wrapper?.____slothlet?.instanceID || !wrapper.____slothlet.contextManager?.runInContext || !permissionsOn(wrapper)) return impl;
	// A layer the build laid over the module's Proxy is laid over its stand-in instead, holding what it held.
	if (isCompositionLayer(impl)) return layerOnto(impl, implToAdopt(wrapper, layerUnderlying(impl)));
	return membrane(makerOf(wrapper), wrapper, impl, true);
}

/**
 * Give a new array member's shell the integrity its array already has, so the member reports a frozen,
 * sealed or non-extensible array, or one with a read-only `length`, as that array does (#603 review).
 *
 * @description
 * The shell starts extensible with a writable `length`. The member's own traps apply each step to the shell
 * and to the module's array, which already holds it, so nothing the array refuses is changed.
 *
 * @param {UnifiedWrapper} wrapper - The array member's wrapper, whose proxy exists.
 * @returns {void}
 * @private
 *
 * @example
 * adoptArrayIntegrity(wrapper); // wrapper fronts Object.freeze([1, 2]): Object.isFrozen(proxy) is now true
 */
function adoptArrayIntegrity(wrapper) {
	const internal = wrapper.____slothletInternal;
	const { impl, proxy } = internal;
	if (!Arrays.isArray(impl)) return;
	// A composed node's array sits under its layer, which refuses integrity operations itself.
	const array = layerUnderlying(impl);
	// Freezing the node reads its own descriptors, which must not start another sync meanwhile.
	const syncing = internal.integritySyncing;
	internal.integritySyncing = true;
	try {
		// The node is made to match its module's own array, whoever's read noticed the change: the
		// framework's write, never that reader's (#625). Exempted by its wrapper: while the node is built,
		// its proxy is not yet registered to it.
		frameworkWrite(wrapper, () => {
			// The shell takes its length from the array when it is sealed, so a read-only length is fixed last.
			if (!Reflect.isExtensible(array)) {
				Reflect.preventExtensions(proxy);
				if (Objects.isFrozen(array)) Objects.freeze(proxy);
				else if (Objects.isSealed(array)) Objects.seal(proxy);
			}
			if (Reflect.getOwnPropertyDescriptor(array, "length").writable === false)
				Reflect.defineProperty(proxy, "length", { __proto__: null, writable: false });
		});
	} finally {
		internal.integritySyncing = syncing;
	}
}

/**
 * Bring an array member's shell in step with its array when the module changed the array's integrity itself
 * (froze or sealed its own export after the node was read): the node then reports what the array is.
 *
 * @param {UnifiedWrapper} wrapper - The array member's wrapper.
 * @param {Array<*>} target - Its shell.
 * @returns {void}
 * @private
 */
function syncArrayIntegrity(wrapper, target) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	// Sealing or freezing the node reads its members' descriptors, which would start another sync meanwhile.
	if (internal.integritySyncing || !Arrays.isArray(impl) || !Arrays.isArray(target)) return;
	const array = layerUnderlying(impl);
	// A module's own Proxy over an array answers its integrity through its traps, which would run on every touch of the node:
	// the node follows only what the module did to an array of its own (#1469).
	if (util.types.isProxy(array)) return;
	const extensible = Reflect.isExtensible(array);
	const lengthFixed = Reflect.getOwnPropertyDescriptor(array, "length").writable === false;
	const shellLengthFixed = Reflect.getOwnPropertyDescriptor(target, "length").writable === false;
	if (extensible && lengthFixed === shellLengthFixed) return;
	if (
		!extensible &&
		!Reflect.isExtensible(target) &&
		Objects.isFrozen(array) === Objects.isFrozen(target) &&
		lengthFixed === shellLengthFixed
	)
		return;
	adoptArrayIntegrity(wrapper);
}

/** Whether {@link MaterializeLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Make the changes queued through stand-ins for a wrapper that has just loaded, in the order they were made, each as
 * the code that made it (#653). One the node refuses is kept for the next await or call through that node (see
 * {@link takeRefusedChange}); the rest still land. A change a call made before it still holds back waits for that call
 * (#1132): it stays queued, and the call applies it when it settles (see `flushDeferredChanges` in waiting).
 * @param {object} wrapper - The wrapper, loaded.
 * @param {number} generation - Its change generation when the load started.
 * @returns {void}
 * @private
 */
function replayStandInChanges(wrapper, generation) {
	const pending = wrapper.____slothletInternal.pendingChanges;
	if (!pending) return;
	const ready = filterList(pending, (change) => change.after == null || change.after.settled);
	if (ready.length === pending.length) {
		wrapper.____slothletInternal.pendingChanges = null;
		WeakMapMethods.get(PENDING_CHANGES, wrapper.____slothlet) == null
			? undefined
			: SetMethods.delete(WeakMapMethods.get(PENDING_CHANGES, wrapper.____slothlet), wrapper);
	} else {
		wrapper.____slothletInternal.pendingChanges = filterList(pending, (change) => change.after != null && !change.after.settled);
	}
	for (let i = 0; i < ready.length; i++) wrapper.___makeQueuedChange(ready[i], generation);
}

/**
 * Save a lazy node that has just loaded, and every node and built-in below it, for the runs open (see
 * `helpers/run-snapshot`): a change made through a stand-in for it while it loaded, which is made once it has, then
 * does not reach a run that started before the change.
 * @param {UnifiedWrapper} wrapper - The node that loaded.
 * @returns {void}
 * @private
 */
function checkpointLoaded(wrapper) {
	const slothlet = wrapper.____slothlet;
	const domain = domainOf(slothlet);
	if (!runsOpen(domain)) return;
	const seen = new Set();
	const walk = (node) => {
		if (SetMethods.has(seen, node) || node.____slothlet !== slothlet) return;
		SetMethods.add(seen, node);
		const internal = node.____slothletInternal;
		if (internal.invalid || (internal.mode === "lazy" && !internal.state.materialized)) return;
		beforeChange(domain, node, captureFile);
		checkpointNodeBuiltins(domain, node);
		checkpointNodePrototypes(domain, node);
		const keys = Reflect.ownKeys(node);
		for (let index = 0; index < keys.length; index++) {
			if (isFrameworkReservedKey(keys[index])) continue;
			const described = Reflect.getOwnPropertyDescriptor(node, keys[index]);
			const value = described !== undefined && "value" in described ? described.value : undefined;
			if (value === null || (typeof value !== "object" && typeof value !== "function")) continue;
			const child = resolveWrapper(value);
			if (child !== null) walk(child);
		}
	};
	walk(wrapper);
}

/**
 * Run a lazy node's load apart from every instance's flow (#726): what the load runs is the module's own code, as an
 * eager tree's build runs it before any call, so it never runs inside the call that asked for the load.
 * @param {object} slothlet - The instance.
 * @param {function(): Promise<*>} load - The load.
 * @returns {Promise<*>} What it resolves to.
 * @private
 */
function loadApart(slothlet, load, wrapper) {
	const contextManager = slothlet?.contextManager;
	// The live runtime keeps, apart from every flow, the marks the asking flow carries (a load into a run's tree is that
	// tree's build): it carries them with its flows, which a detached load would leave.
	const apart = () =>
		typeof contextManager?.runLoadApart === "function"
			? contextManager.runLoadApart(load, slothlet?.instanceID, wrapper)
			: typeof contextManager?.runDetached === "function"
				? contextManager.runDetached(load, undefined, [])
				: load();
	// A node of a copy a run keeps across a reload loads as that copy did (see Slothlet#loadID), and a node of a tree a
	// run owns loads into that tree's own handlers.
	return typeof slothlet?.loadAsCaller === "function" ? slothlet.loadAsCaller(apart, wrapper) : apart();
}

/**
 * Stop counting a node and every node below it toward the materialization total (#588, #1302): a pending node of a
 * subtree a reload drops never loads, so it must not stay in the count the wait resolves on.
 * @param {object} top - The subtree's top, raw wrapper.
 * @returns {void}
 * @private
 *
 * @example
 * discardLazyTree(childRaw);
 */
function discardLazyTree(top) {
	const seen = setFrom([top]);
	top.___trackLazyLoad("discard");
	const walk = (wrapper) => {
		for (let ofIndex = 0, ofList = Reflect.ownKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (isFrameworkReservedKey(key)) continue;
			const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
			if (descriptor === undefined || !("value" in descriptor)) continue;
			const child = resolveWrapper(descriptor.value);
			if (child === null || SetMethods.has(seen, child)) continue;
			SetMethods.add(seen, child);
			child.___trackLazyLoad("discard");
			walk(child);
		}
	};
	walk(top);
}

/**
 * Whether a node keeps the object it was: a frozen, sealed or otherwise non-extensible one (#1302). A reload cannot
 * replace what such a node holds, so eager mode's reload leaves it, and what hangs below it, as they were.
 * @param {object} value - The node as it is held (the proxy).
 * @param {object} [raw=value] - The raw wrapper behind it.
 * @returns {boolean} True when the node cannot be re-pointed.
 * @private
 *
 * @example
 * if (keepsItsObject(child, childRaw)) return false;
 */
function keepsItsObject(value, raw = value) {
	return !Reflect.isExtensible(value) || (raw !== value && !Reflect.isExtensible(raw));
}

/**
 * Whether a value can stand in the set of values an adopt walk is beneath: an object or a function. A primitive,
 * `null` and `undefined` close no cycle, and a WeakSet takes none of them.
 * @param {*} value - The value met in the walk.
 * @returns {boolean} True when the walk records it.
 * @private
 *
 * @example
 * canStandInVisited(null); // false
 */
function canStandInVisited(value) {
	return value !== null && (typeof value === "object" || typeof value === "function");
}

/** What a member is, for a reload to tell whether the node there can take the fresh value: a node's shape is fixed. @private */
function kindOf(value) {
	if (typeof value === "function") return "callable";
	if (value === null || value === undefined) return "none";
	if (util.types.isProxy(value) && !Arrays.isArray(value)) return "proxy";
	if (typeof value !== "object" || dataKind(value) !== null || isErrorValue(value)) return "value";
	if (Arrays.isArray(value)) return "array";
	if (typeof value.default === "function" && !isClassInstance(value)) return "callable";
	return isClassInstance(value) || (EventEmitter && inherits(value, EventEmitter)) ? "instance" : "object";
}

/**
 * Whether a function's own `name` or `length` is the one the language gave it, by its attributes: read-only, hidden and
 * configurable. One the file provides (a static, an assignment by definition) has others, and is a member (#1132).
 * @private
 */
function isBuiltinOf(impl, key, descriptor) {
	return (
		typeof impl === "function" &&
		(key === "name" || key === "length") &&
		descriptor !== undefined &&
		"value" in descriptor &&
		!descriptor.writable &&
		!descriptor.enumerable &&
		descriptor.configurable
	);
}

/** The wrapper a node holds at a key, read off the descriptor so no accessor runs, or null. @private */
function heldChild(wrapper, key) {
	const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
	return descriptor !== undefined && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
}

/**
 * The writes carried to a loaded node, less every member the node has written or changed itself since, at any depth
 * (#1486): what the node wrote since stands, as the later write.
 * @param {object} carried - The writes the node the writes came from held (the shape `___runtimeWrites()` answers).
 * @param {object|null} current - The writes the loaded node holds, or null when it records none.
 * @param {object|null} node - The loaded node, raw wrapper, whose own members show an accessor defined on it.
 * @returns {object} The writes to carry.
 * @private
 *
 * @example
 * const kept = withoutWrittenSince(carried, node.___runtimeWrites(), node);
 */
function withoutWrittenSince(carried, current, node) {
	// A node with no write of its own recorded can still hold an accessor defined on it.
	current ??= { own: new Map(), changed: new Map(), children: new Map() };
	// A member the node holds as an accessor was defined on it since, and counts as written.
	const written = (key) => {
		if (MapMethods.has(current.own, key) || (current.changed && MapMethods.has(current.changed, key))) return true;
		const descriptor = node ? Reflect.getOwnPropertyDescriptor(node, key) : undefined;
		return descriptor !== undefined && ("get" in descriptor || "set" in descriptor);
	};
	const below = (key) => (current.children != null ? MapMethods.get(current.children, key) : undefined);
	const sift = (map) => {
		const kept = new Map();
		if (map == null) return kept;
		for (let index = 0, list = mapEntriesToArray(map); index < list.length; index++) {
			if (!written(list[index][0])) MapMethods.set(kept, list[index][0], list[index][1]);
		}
		return kept;
	};
	const own = sift(carried.own);
	const changed = sift(carried.changed);
	const children = new Map();
	if (carried.children != null) {
		for (let index = 0, list = mapEntriesToArray(carried.children); index < list.length; index++) {
			const key = list[index][0];
			// The node wrote the member itself since: what was carried below it belongs to the member it replaced.
			if (written(key)) continue;
			const held = below(key) ?? null;
			const descriptor = node ? Reflect.getOwnPropertyDescriptor(node, key) : undefined;
			const childNode = descriptor !== undefined && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
			MapMethods.set(children, key, withoutWrittenSince(list[index][1], held, childNode));
		}
	}
	return { ...carried, own, changed, children };
}

/**
 * The journal of the writes made through nodes while a re-point waits for a load to end (#1486): each write that took
 * effect, with the node it was made on and whether the member was there before. It is kept only while a re-point waits.
 * @param {object} slothlet - The instance.
 * @returns {{list: Array<object>, open: number, replaying: boolean}} The journal, opened once more.
 * @private
 *
 * @example
 * const from = openJournal(slothlet).list.length;
 */
function openJournal(slothlet) {
	slothlet.____writeJournal ??= { list: [], open: 0, replaying: false };
	slothlet.____writeJournal.open++;
	return slothlet.____writeJournal;
}

/**
 * Close one opening of the journal; the last one empties it (#1486).
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @private
 *
 * @example
 * closeJournal(slothlet);
 */
function closeJournal(slothlet) {
	const journal = slothlet.____writeJournal;
	if (journal == null) return;
	journal.open--;
	if (journal.open <= 0) journal.list.length = 0;
}

/**
 * The re-point a node takes once its load ends (#1486): opens the journal from now, so the writes made on the nodes that
 * replaced it are known when the writes carried to them go on.
 * @param {object} top - The node still loading.
 * @param {*} topValue - The value it is held as.
 * @returns {function(boolean=): boolean} Runs the re-point, with `carry` false when the load failed.
 * @private
 *
 * @example
 * top.____slothletInternal.repointAfterLoad = repointWhenLoaded(top, topValue);
 */
function repointWhenLoaded(top, topValue) {
	const slothlet = top.____slothlet;
	const from = openJournal(slothlet).list.length;
	return (carry = true) => {
		try {
			// A removal that ran while the load was in flight took the node's path: the reload's walk deferred it, so the
			// removal neither retired it on the tree nor answers a held reference through the re-point record. The node
			// takes the removal's retirement at the load end instead of the re-point — a held write must not come back
			// with its load.
			if (top.____slothlet.handlers?.apiManager?.retireDeferredTakenNode?.(top) === true) return false;
			return repointTree(top, topValue, true, carry, from);
		} finally {
			closeJournal(slothlet);
		}
	};
}

/**
 * Hand what a node holds to the node now at its api path in the live tree (#1486), found through the nodes' own members so
 * nothing loads. Below the deepest node found that is not loaded the writes wait where the reload keeps them for a node that
 * has not loaded, under the names left on the path, and go onto it when it does.
 * @param {object} wrapper - A node's raw wrapper.
 * @returns {void}
 * @private
 *
 * @example
 * carryWritesToPath(oldRaw);
 */
function carryWritesToPath(wrapper, from = 0) {
	const writes = wrapper.___runtimeWrites();
	if (writes === null) return;
	// The api root has no wrapper of its own: the walk starts on the object it is.
	let node = wrapper.____slothlet.api;
	const segments = filterList(splitText(String(wrapper.____slothletInternal.apiPath ?? ""), "."), (segment) => segment !== "");
	let found = 0;
	for (; found < segments.length; found++) {
		const descriptor = Objects.getOwnPropertyDescriptor(node, segments[found]);
		const next = descriptor !== undefined && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
		if (next === null) break;
		node = next;
	}
	if (found === 0 || node === wrapper) return;
	let carried = writes;
	for (let index = segments.length - 1; index >= found; index--) {
		const children = new Map();
		MapMethods.set(children, segments[index], carried);
		carried = { own: new Map(), changed: new Map(), children, after: new Set() };
	}
	// A node already loaded keeps what was written on it since the reload: the carried writes were made before them (#1486).
	let replay = null;
	const journal = wrapper.____slothlet.____writeJournal ?? null;
	if (found === segments.length && !(node.____slothletInternal.mode === "lazy" && !node.____slothletInternal.state.materialized)) {
		carried = withoutWrittenSince(carried, node.___runtimeWrites(), node);
		if (journal !== null) replay = writesToReplay(node, carried, journal.list, from);
	}
	const refused = [];
	const priorReplaying = journal?.replaying === true;
	if (journal !== null) journal.replaying = true;
	try {
		node.___keepRuntimeWrites(carried, refused);
		for (let index = 0; index < refused.length; index++) refuseCarriedWrite(refused[index].node, refused[index].key);
		if (replay !== null) replayWrites(node, replay);
	} finally {
		if (journal !== null) journal.replaying = priorReplaying;
	}
}

/**
 * Report a carried write the node it goes onto refuses (#1486): the node at its path was closed (frozen, sealed, or made
 * non-extensible) after the write was queued and before the load it waited on ended, or the member refused a write made
 * on the successor again. It is reported with a warning, so it is not dropped silently. No await rejects for it: the node
 * has loaded, so no stand-in is left to carry the refusal.
 * @param {object} node - The raw wrapper that refused the write.
 * @param {string|symbol} key - The member.
 * @param {string} [operation] - The operation refused: set, define or delete.
 * @param {*} [cause] - The error the member threw, when it threw.
 * @param {Array<string>|null} [below=null] - The path from the node to the object that refused, for a write made again on the
 *   successor after the reload; null for a write carried across it.
 * @returns {void}
 * @private
 *
 * @example
 * refuseCarriedWrite(xRaw, "z", "set"); // WARNING_LAZY_WRITE_REFUSED for m.q.w.x.z
 * refuseCarriedWrite(wRaw, "y", "set", undefined, ["x"]); // for m.q.w.x.y, a write made after the reload
 */
function refuseCarriedWrite(node, key, operation = "set", cause = undefined, below = null) {
	const base = filterList(splitText(String(node.____slothletInternal.apiPath ?? ""), "."), (segment) => segment !== "");
	const path = below === null ? base : concatLists(base, below);
	if (typeof key !== "symbol") listPush(path, String(key));
	new node.____SlothletWarning(
		"WARNING_LAZY_WRITE_REFUSED",
		{ key: below === null ? "WARNING_LAZY_WRITE_REFUSED_CARRIED" : "WARNING_LAZY_WRITE_REFUSED_REPLAYED", path, operation },
		cause === undefined ? {} : { cause }
	);
}

/**
 * The module a member of an assigned object is built for when it is read. Such a node builds its members on their first
 * read, long after they were written, and the module the node itself was built for may have nothing at the path by then:
 * the ownership stack says whose the member is, or whose the object is that holds it.
 * @param {object} wrapper - The node holding the member.
 * @param {string|symbol} key - The member.
 * @returns {string|null} The module, or null for any other node and where nothing is on record.
 * @private
 *
 * @example
 * standingModule(made, "v"); // "K", which wrote `v`, though `made` was built for "C"
 */
function standingModule(wrapper, key) {
	const { deferChildAdopt, apiPath, unindexed } = wrapper.____slothletInternal;
	const ownership = wrapper.____slothlet.handlers?.ownership;
	if (deferChildAdopt !== true || unindexed === true || typeof key !== "string" || !apiPath || !ownership) return null;
	return (ownership.getCurrentOwner(`${apiPath}.${key}`) ?? ownership.getCurrentOwner(apiPath))?.moduleID ?? null;
}

/**
 * The value a write puts in place, as the caller handed it: an object or function assigned through a node is held as a
 * node over the caller's own value (wrap-on-set, #329), and a write replayed through a node lands that value, as the
 * first write did.
 * @param {*} value - A member's value as a node answers it.
 * @returns {*} The value to write.
 * @private
 *
 * @example
 * assignedValue(node.x); // the caller's own object when `node.x` is a node over it, else the value as it is
 */
function assignedValue(value) {
	const raw = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
	return raw !== null && raw.____slothletInternal.userAssigned === true && raw.____slothletInternal.deferChildAdopt
		? raw.____slothletInternal.impl
		: value;
}

/**
 * The writes made on the nodes that replaced a reloaded node, while the reload waited for a load to end (#1486), that the
 * carried writes go on under, as the operations to make again after them, read from the journal: a write below a
 * carried member lands on the member the carried writes put in place, as it would have had it been made after them; a
 * member the node newly made at the top (one that was not there) stands after the carried members, as the code made it.
 * @param {object} node - The loaded node's raw wrapper.
 * @param {object} carried - The writes that are carried to it.
 * @param {Array<object>} list - The journal's entries.
 * @param {number} from - Where in the journal the waiting re-point began.
 * @returns {Array<{path: Array<string>, key: (string|symbol), kind: string, value?: *, descriptor?: PropertyDescriptor, reorder: boolean}>}
 *   The operations, in the order they were made.
 * @private
 *
 * @example
 * const replay = writesToReplay(node, carried, journal.list, from); // [{ path: ["x"], key: "y", kind: "set", value: "B", reorder: false }]
 */
function writesToReplay(node, carried, list, from) {
	const ops = [];
	const base = filterList(splitText(String(node.____slothletInternal.apiPath ?? ""), "."), (segment) => segment !== "");
	const holds = (level, key) =>
		MapMethods.has(level.own, key) ||
		(level.changed != null && MapMethods.has(level.changed, key)) ||
		(level.children != null && MapMethods.has(level.children, key));
	const holdsAny = (level) =>
		level.own.size > 0 || (level.changed != null && level.changed.size > 0) || (level.children != null && level.children.size > 0);
	for (let index = from; index < list.length; index++) {
		const entry = list[index];
		const holder = entry.wrapper;
		// A write made on a node of the tree that was replaced belongs to nothing at the path.
		if (holder.____slothletInternal.repointed === true) continue;
		const apiSegments = filterList(splitText(String(holder.____slothletInternal.apiPath ?? ""), "."), (segment) => segment !== "");
		if (apiSegments.length < base.length) continue;
		let within = true;
		for (let step = 0; step < base.length; step++) if (apiSegments[step] !== base[step]) within = false;
		if (!within) continue;
		const path = [];
		for (let step = base.length; step < apiSegments.length; step++) listPush(path, apiSegments[step]);
		// Only a write made on a node the successor tree holds is replayed: one made on a node of a run's own tree, or of any copy,
		// does not reach the holder by walking the node's members.
		let reached = node;
		for (let step = 0; step < path.length && reached !== null; step++) {
			const descriptor = Reflect.getOwnPropertyDescriptor(reached, path[step]);
			reached = descriptor !== undefined && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
		}
		if (reached !== holder) continue;
		// Walk the carried writes along the path: through the nodes they were made below (children), to the node the write was made
		// on, or to a member they put in place (an object the code assigned), under which the write lands on that object.
		let level = carried;
		let below = false;
		let carriedPath = true;
		for (let step = 0; step < path.length && carriedPath && !below; step++) {
			if (level.children != null && MapMethods.has(level.children, path[step])) level = MapMethods.get(level.children, path[step]);
			else if (holds(level, path[step])) below = true;
			else carriedPath = false;
		}
		if (!carriedPath) continue;
		const op = { path, key: entry.key, kind: entry.kind, reorder: false };
		if (entry.kind === "define") op.descriptor = entry.descriptor;
		else if (entry.kind === "set") op.value = entry.value;
		if (below) {
			listPush(ops, op);
			continue;
		}
		// A member the node newly made, taking a primitive, stands after the members the carried writes put on it. One that was
		// there, an accessor, an object (taking it off would end the node it is held as) and a deletion stay as they are.
		const plain = (value) => value === null || (typeof value !== "object" && typeof value !== "function");
		const primitive = entry.kind === "set" && plain(entry.value);
		// A member newly defined (a value, or an accessor) goes the same way.
		const defined = entry.kind === "define" && (!("value" in entry.descriptor) || plain(entry.descriptor.value));
		if ((primitive || defined) && entry.existed === false && holdsAny(level) && !holds(level, entry.key)) {
			op.reorder = true;
			listPush(ops, op);
		}
	}
	return ops;
}

/**
 * Whether a member can be taken off an object and put back to stand last: not when the object is a proxy (taking it off would
 * run the module's trap), takes no new member (it could not be put back), holds the member fixed, or holds it as an accessor
 * (taking it off would drop the caller's own accessor instead of running its setter).
 * @param {object} target - The member's holder as the node answers it.
 * @param {string|symbol} key - The member.
 * @param {boolean} [accessorOk=false] - Whether a member held as an accessor may be taken off: true for one the node's own code
 *   newly defined and is put back by the same definition, never for a member of the caller's object.
 * @returns {boolean} True when it can be taken off and put back.
 * @private
 *
 * @example
 * if (canTakeOff(target, "s")) Reflect.deleteProperty(target, "s");
 */
function canTakeOff(target, key, accessorOk = false) {
	const raw = resolveWrapper(target);
	const impl = raw === null ? target : raw.____slothletInternal.impl;
	if (impl !== null && impl !== undefined && (typeof impl === "object" || typeof impl === "function") && util.types.isProxy(impl))
		return false;
	if (!Reflect.isExtensible(target)) return false;
	const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
	return descriptor === undefined || (descriptor.configurable === true && ("value" in descriptor || accessorOk));
}

/**
 * Make the writes `writesToReplay` found again, through the node, after the carried writes (#1486): plain JS order, the
 * write made last stands. Each goes through the member put in place as an assignment, definition or deletion made on
 * it, so it lands where that same write would have, on the caller's own object, through its own setter where it holds
 * one. A write the member refuses, by answering false or by throwing, is reported with a warning, since the write was
 * made before the reload and cannot throw where it was made.
 * @param {object} node - The loaded node's raw wrapper.
 * @param {Array<object>} ops - The operations.
 * @returns {void}
 * @private
 *
 * @example
 * replayWrites(node, replay);
 */
function replayWrites(node, ops) {
	const top = node.____slothletInternal.proxy ?? node;
	for (let index = 0; index < ops.length; index++) {
		const op = ops[index];
		let done = false;
		let cause;
		// The walk to the member and the write are one step: either can run code of the caller's object (a getter, a Proxy trap), and
		// one that throws is reported and left, and the writes after it still go on.
		try {
			let target = top;
			// Read as a plain assignment reads each member on its way (`get`), so a getter or a trap runs as it would there. A walk that
			// runs out on a member that is not there fails as plain JS fails at that write: refused with a warning, not dropped.
			for (let step = 0; step < op.path.length; step++) {
				if (target === undefined || target === null)
					throw new TypeError(`Cannot read properties of ${target} (reading '${String(op.path[step])}')`);
				target = typeof target === "object" || typeof target === "function" ? Reflect.get(target, op.path[step]) : undefined;
			}
			if (target === undefined || target === null) throw new TypeError(`Cannot set properties of ${target} (setting '${String(op.key)}')`);
			if (typeof target !== "object" && typeof target !== "function")
				throw new TypeError(`Cannot create property '${String(op.key)}' on ${typeof target} '${String(target)}'`);
			if (op.reorder === true) {
				if (!canTakeOff(target, op.key, op.kind === "define")) continue;
				Reflect.deleteProperty(target, op.key);
			}
			if (op.kind === "delete") done = Reflect.deleteProperty(target, op.key);
			else if (op.kind === "set") done = Reflect.set(target, op.key, assignedValue(op.value));
			else
				done = Reflect.defineProperty(
					target,
					op.key,
					"value" in op.descriptor ? { __proto__: null, ...op.descriptor, value: assignedValue(op.descriptor.value) } : op.descriptor
				);
		} catch (error) {
			cause = error;
		}
		if (done !== true) refuseCarriedWrite(node, op.key, op.kind, cause, op.path);
	}
}

/**
 * Re-point a node a fresh build still scans, and every node below it (#1302): the whole subtree forwards to the nodes
 * at their paths in the tree that replaced it, not the top alone — a kept reference to a node deep in it reads the
 * fresh file's answer, wherever the reload re-pointed from. The top takes what an invalidation takes — the records
 * keyed by the module's own object (#1041) and the file index's references (#1236), its write journal and its refused
 * changes — so the fresh build's bookkeeping is clean; what differs is the wrapper: alive, forwarding, never loading.
 * A node below takes the re-point alone: its journal is what a reload keeps the writes it carried from (#707), and
 * the replaced tree's release (#1041) lets go of its records once nothing holds them. The mark (`repointed`) is what
 * the tree-copy checks read, not the negative epoch alone: a run's first tree copy is epoch -1 as well, and nothing of
 * a run's own tree answers for a re-pointed node.
 * A frozen or sealed node keeps the object it was (eager mode's reload leaves it as it was), so it is not re-pointed and
 * nothing below it is: a node the walk meets that is one is skipped with everything under it.
 * @param {object} top - The subtree's top, raw wrapper.
 * @param {object} [topValue=top] - The top as it is held (the proxy).
 * @param {boolean} [afterLoad=false] - True when the re-point was waiting for the top's load to end and runs now: the top is
 *   not deferred again, and what the load left on it can be carried.
 * @param {boolean} [carry=true] - Whether to carry what the top holds to the node now at its path; false after a failed load.
 * @param {number} [from=0] - Where in the write journal the waiting re-point began: the writes made since are made again on
 *   what the carried writes put in place.
 * @returns {boolean} False when the top keeps its object and nothing was re-pointed.
 * @private
 *
 * @example
 * repointTree(childRaw, child);
 * repointTree(childRaw, child, true, true, from); // the load ended; carry what it left to the successor
 */
function repointTree(top, topValue = top, afterLoad = false, carry = true, from = 0, kept = null) {
	if (keepsItsObject(topValue, top)) return false;
	// The removals made from here on are the ones that can take the node (see ApiManager#tookPath). Noted before the node
	// is left to finish a load, and kept by a later re-point.
	top.____slothletInternal.repointedSeq ??= top.____slothlet._removalSeq;
	// A node still loading is left alone while it does (#1486): the changes queued on it replay on it when its load ends, and
	// the re-point follows then, so the refusals they leave stand and a reference held to the node follows the successor.
	if (!afterLoad && top.____slothletInternal.state?.inFlight === true) {
		top.____slothletInternal.repointAfterLoad = repointWhenLoaded(top, topValue);
		// Registered so a removal that takes its path before the load ends can retire it right away
		// (ApiManager#sweepDeferredRepoints).
		const deferred = top.____slothlet._deferredRepoints;
		if (deferred !== undefined) SetMethods.add(deferred, top);
		return true;
	}
	releaseModuleObjectNodes(top);
	releaseLeafFileRefs(top);
	// The count first: a re-pointed node never loads again, and the tracker takes nothing of one once it is marked (#1302).
	top.___trackLazyLoad("discard");
	top.____slothletInternal.pendingChanges = null;
	const pending = WeakMapMethods.get(PENDING_CHANGES, top.____slothlet);
	if (pending != null) SetMethods.delete(pending, top);
	// The refusals a load left stand when the node was re-pointed after it (#1486).
	if (!afterLoad) {
		top.____slothletInternal.changeGeneration++;
		dropRefusedChanges(top);
	}
	top.____slothletInternal.epoch = -1;
	top.____slothletInternal.repointed = true;
	top.____slothletInternal.repointedAt = top.____slothlet._liveEpoch ?? 0;
	const seen = kept === null ? new Set() : setFrom(setToArray(kept));
	SetMethods.add(seen, top);
	const walk = (wrapper) => {
		for (let ofIndex = 0, ofList = Reflect.ownKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (isFrameworkReservedKey(key)) continue;
			// Read off the descriptor: a member defined as an accessor runs the writer's code when it is read (#1256).
			const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
			if (descriptor === undefined || !("value" in descriptor)) continue;
			const child = resolveWrapper(descriptor.value);
			if (child === null || SetMethods.has(seen, child)) continue;
			SetMethods.add(seen, child);
			// A node that keeps its object keeps what hangs below it too: nothing of that subtree is re-pointed.
			if (keepsItsObject(descriptor.value, child)) continue;
			child.____slothletInternal.repointedSeq ??= child.____slothlet._removalSeq;
			// A node below that is still loading is re-pointed once its own load ends, as the top would be (#1486).
			if (child.____slothletInternal.state?.inFlight === true) {
				child.____slothletInternal.repointAfterLoad = repointWhenLoaded(child, descriptor.value);
				// Registered so a removal that takes its path before the load ends can retire it right away: the load
				// end then finds it retired and drops the re-point (ApiManager#sweepDeferredRepoints).
				const deferred = child.____slothlet._deferredRepoints;
				if (deferred !== undefined) SetMethods.add(deferred, child);
				continue;
			}
			child.___trackLazyLoad("discard");
			child.____slothletInternal.epoch = -1;
			child.____slothletInternal.repointed = true;
			child.____slothletInternal.repointedAt = child.____slothlet._liveEpoch ?? 0;
			walk(child);
		}
	};
	walk(top);
	// What the load left on a node that was re-pointed once it ended goes to the node at its path, the changes queued on it among
	// them, as a reload keeps what was written onto the nodes it replaces (#707, #1486).
	if (afterLoad && carry) carryWritesToPath(top, from);
	return true;
}

/**
 * Whether anything reachable from a node is a getter, or a Proxy that could answer as one. It looks at each object once
 * and at property descriptors only, so no code of a module runs.
 * @param {object} root - The node's wrapper.
 * @returns {boolean} Whether there is one.
 * @private
 */
function holdsGetter(root) {
	const seen = new Set();
	const pending = [root];
	while (pending.length !== 0) {
		const at = ArrayMethods.pop(pending);
		if (at === null || typeof at !== "object" || SetMethods.has(seen, at)) continue;
		SetMethods.add(seen, at);
		// A node stands for the module's object where it has one. A namespace has none: its members are what it holds.
		const node = resolveWrapper(at);
		const held = node ? node.____slothletInternal.moduleObject : at;
		if (!held) listPush(pending, node.____slothletInternal.impl);
		else if (util.types.isProxy(held)) return true;
		for (let index = 0, object = held || node, keys = Objects.keys(object); index < keys.length; index++) {
			if (!held && SetMethods.has(UnifiedWrapper.INTERNAL_KEYS, keys[index])) continue;
			const described = Objects.getOwnPropertyDescriptor(object, keys[index]);
			if (described.get !== undefined) return true;
			listPush(pending, described.value);
		}
	}
	return false;
}

/**
 * Undo {@link repointTree} for a node a reload keeps: it and the nodes below it are of the live tree again (#1446).
 * @param {object} top - The node's raw wrapper.
 * @param {object} holder - The node it goes back under, whose tree it joins.
 * @returns {object} The node.
 * @private
 */
function takeBack(top, holder) {
	const seen = new Set();
	const walk = (wrapper) => {
		SetMethods.add(seen, wrapper);
		const internal = wrapper.____slothletInternal;
		internal.repointed = false;
		internal.repointedAt = undefined;
		internal.epoch = holder.____slothletInternal.epoch;
		internal.lazyTally = holder.____slothletInternal.lazyTally;
		for (let index = 0, keys = Reflect.ownKeys(wrapper); index < keys.length; index++) {
			if (isFrameworkReservedKey(keys[index])) continue;
			const child = heldChild(wrapper, keys[index]);
			if (child !== null && !SetMethods.has(seen, child) && child.____slothletInternal.repointed === true) walk(child);
		}
	};
	walk(top);
	return top;
}

/**
 * A rebuilt node that is dropped for the one the tree keeps: the ownership records made for it, and for the nodes below
 * it, name the nodes that stay, which is what a removal restores from them (#1446).
 * @param {object|undefined} ownership - The ownership manager.
 * @param {object} dropped - The rebuilt node's raw wrapper.
 * @param {object} kept - The raw wrapper of the node the tree holds.
 * @param {Set<object>} [seen] - The dropped nodes already answered for.
 * @returns {void}
 * @private
 */
function recordKept(ownership, dropped, kept, seen = new Set()) {
	if (dropped === kept || SetMethods.has(seen, dropped)) return;
	SetMethods.add(seen, dropped);
	ownership?.pinLiveEntries?.(dropped.____slothletInternal.apiPath, dropped, kept.____slothletInternal.proxy, resolveWrapper);
	for (let index = 0, keys = Reflect.ownKeys(dropped); index < keys.length; index++) {
		if (isFrameworkReservedKey(keys[index])) continue;
		const below = heldChild(dropped, keys[index]);
		const stays = heldChild(kept, keys[index]);
		if (below !== null && stays !== null) recordKept(ownership, below, stays, seen);
	}
}

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function MaterializeLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/materialize", import.meta.url);
	built = true;
	return Base.layer(
		class Materialize extends Base {
			static {
				Base.define("materialize", {
					defineAdoptedAccessor,
					adoptAccessor,
					checkedAccessorHalves,
					checkedAccessorHalf,
					unviewedHalf,
					shellHalves,
					proxyHalves,
					contentHalves,
					recordedHalves,
					runHeldHalf,
					adoptArrayIntegrity,
					syncArrayIntegrity,
					checkpointLoaded
				});
				Base.define("impl", { toAdopt: implToAdopt });
				Base.linkLayer(this, (methods, registered) => {
					noteInstanceSource = methods.rules.noteInstanceSource;
					realClass = registered;
					UnifiedWrapper = registered;
					ASSIGNED_DATA = methods.values.ASSIGNED_DATA;
					dataKind = methods.values.dataKind;
					defineProxyInspect = methods.values.defineProxyInspect;
					holdsAssignedData = methods.holds.assignedData;
					dataLevels = methods.holds.dataLevels;
					inherits = methods.values.inherits;
					isErrorValue = methods.is.errorValue;
					isModuleProxy = methods.is.moduleProxy;
					moduleProxyMember = methods.membrane.isModuleProxyMember;
					isPosition = methods.is.position;
					ADOPTED_ACCESSORS = methods.nodes.ADOPTED_ACCESSORS;
					MODULE_ADOPTED_ACCESSORS = methods.nodes.MODULE_ADOPTED_ACCESSORS;
					accessorHolderOf = methods.nodes.accessorHolderOf;
					noteMergedAccessorNode = methods.nodes.noteMergedAccessorNode;
					noteAccessorNode = methods.nodes.noteAccessorNode;
					forgetMergedAnswers = methods.nodes.forgetMergedAnswers;
					RECONSTRUCTED_FROM = methods.nodes.RECONSTRUCTED_FROM;
					followModuleObject = methods.nodes.followModuleObject;
					nodeInCycle = methods.node.inCycle;
					makerOf = methods.nodes.makerOf;
					moduleObjectFor = methods.module.objectFor;
					recordObjectCycleNode = methods.module.recordCycleNode;
					releaseModuleObjectNodes = methods.module.releaseModuleObjectNodes;
					releaseReplacedSubtree = methods.module.releaseReplacedSubtree;
					registerModuleObject = methods.module.registerModuleObject;
					originalAccessor = methods.nodes.originalAccessor;
					ownHalf = methods.nodes.ownHalf;
					unwrapSelfView = methods.views.unwrapSelfView;
					forwardHandlerTo = methods.rules.forwardHandlerTo;
					enforceRead = methods.rules.enforceRead;
					assertOwnedWrite = methods.rules.assertOwnedWrite;
					assertOwnedWriteAt = methods.rules.assertOwnedWriteAt;
					capturedReader = methods.captured.reader;
					readAsReader = methods.read.asReader;
					frameworkWrite = methods.framework.write;
					registerLeafFunction = methods.rules.registerLeafFunction;
					withRestartForwarding = methods.rules.withRestartForwarding;
					fillPrototype = methods.run.fillPrototype;
					snapshotBarrier = methods.run.snapshotBarrier;
					hasOwn = methods.has.own;
					permissionsOn = methods.views.permissionsOn;
					membrane = methods.membrane.membrane;
					PENDING_CHANGES = methods.waiting.PENDING_CHANGES;
					dropRefusedChanges = methods.waiting.dropRefusedChanges;
					NODE_TARGETS = methods.nodes.NODE_TARGETS;
					createNamedProxyTarget = methods.uw.createNamedProxyTarget;
					hasThenMember = methods.has.thenMember;
					isAwaitableThen = methods.is.awaitableThen;
					isClassInstance = methods.is.classInstance;
					isThenableModuleValue = methods.is.thenableModuleValue;
					registerLeafFile = methods.uw.registerLeafFile;
					releaseLeafFileRefs = methods.uw.releaseLeafFileRefs;
					dropLeafFileRefsSubtree = methods.module.dropLeafFileRefsSubtree;
					resolveWrapper = methods.uw.resolveWrapper;
					setFromNames = methods.uw.setFromNames;
					thenableExportError = methods.uw.thenableExportError;
					trustedRootOwn = methods.uw.trustedRootOwn;
					wrapperDebugEnabled = methods.wrapper.debugEnabled;
					registerProxy = methods.values.registerProxy;
					circular = methods.values.circular;
					captureFile = methods.run.captureFile;
					runTreeHides = methods.run.treeHides;
					inRunTree = methods.run.inRunTree;
					heldMemberDescriptor = methods.traps.heldMemberDescriptor;
					memberUnchanged = methods.traps.memberUnchanged;
					noteRuntimeChange = methods.traps.noteRuntimeChange;
					unnoteRuntimeChange = methods.traps.unnoteRuntimeChange;
					checkpointNodeBuiltins = methods.checkpoint.nodeBuiltins;
					checkpointNodePrototypes = methods.checkpoint.nodePrototypes;
					isWrapper = methods.brand.isWrapper;
					walkShapes = methods.given.walkShapes;
					moduleProxyShapeEntry = methods.is.moduleProxyShapeEntry;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/materialize", import.meta.url);
				super(slothlet);
			}

			/**
			 * The version of an object implementation adoption may change. `___adoptImplChildren` deletes the
			 * members it moves onto the wrapper (`delete this.____slothletInternal.impl[key]`); done on the module's
			 * own export, it would empty it for every other holder, such as a second wrapper loading the same
			 * cached module during a reload. A slothlet wrapper proxy is snapshotted; everything else follows
			 * {@link module:@cldmv/slothlet/helpers/composition.copyForComposition}.
			 *
			 * @param {*} value - The implementation value.
			 * @returns {*} A copy or layer of `value`, or `value` itself when nothing can change it.
			 * @static
			 * @private
			 */
			static _cloneImpl(value) {
				// A node's own proxy is used as it is (#1394): the stored member fronts the node, so a read or
				// a write through it answers as the same access on the node would, the node's own traps deciding — a
				// held node delegates to the node it holds (see the traps' delegation). Adoption skips a proxy impl
				// (see ___adoptImplChildren), so nothing walks or empties the node it fronts, and the snapshot below
				// never flattens a node front into a disconnected copy of its members.
				if (value && typeof value === "object" && util.types.isProxy(value) && resolveWrapper(value)?.____slothletInternal.proxy === value)
					return value;
				// A slothlet wrapper proxy (from api.add()) is snapshotted into a plain object, so adoption's deletes
				// never reach the source tree through its deleteProperty trap.
				// Verified driverless by a presence-checked full-suite caller probe (2026-08-02): wrapper
				// proxies are function-target proxies, so they skip this object-only path, and the
				// collision materializer now unwraps composed wrappers before impl application (#257).
				// Kept because the protection is real: adopting through a live wrapper proxy would delete
				// children out of the ORIGINAL tree via its deleteProperty trap, and a future composition
				// change handing an object-target registered proxy back through here must not regress that.
				/* v8 ignore start */
				if (value && typeof value === "object" && resolveWrapper(value)) {
					const clone = {};
					for (let ofIndex = 0, ofList = Reflect.ownKeys(value); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						try {
							clone[key] = value[key];
						} catch {
							// Skip keys that throw on access (e.g., proxy invariant violations)
						}
					}
					return clone;
				}
				/* v8 ignore stop */
				// A thenable is not copied, so adoption refuses it as the lazy materializer does. Without a Proxy
				// brand check (the browser), a user Proxy reaches this copy, which would drop a `then` its `get`
				// answers (#580 review).
				if (value && typeof value === "object" && isThenableModuleValue(value)) return value;
				// An array is the module's own array, as an import of it is: adoption takes nothing off it, and
				// writes through the api reach it (#602).
				if (Arrays.isArray(value)) return value;
				// Everything else follows the one composition rule: a plain object is copied, a user Proxy gets
				// a layer, an array is copied, and a class instance (never adopted) is used as-is.
				return copyForComposition(value);
			}

			/**
			 * Copy one member of a wrapper onto another wrapper, as two colliding nodes merge.
			 *
			 * @description
			 * A data member is copied as its value. An accessor adoption put on the source runs the module's own
			 * getter and setter on the target node instead, so it reads and writes through the node that holds
			 * the slot; any other accessor is copied as it is. Reading the member would run the getter once and
			 * keep what it returned (#585 review).
			 *
			 * @param {object} source - The wrapper the member comes from.
			 * @param {object} target - The wrapper it is copied onto.
			 * @param {PropertyKey} key - The member's key.
			 * @returns {void}
			 * @package
			 *
			 * @example
			 * UnifiedWrapper._copyMember(fileWrapper, folderWrapper, "total");
			 */
			static _copyMember(source, target, key) {
				const descriptor = Objects.getOwnPropertyDescriptor(source, key);
				if (
					descriptor &&
					(WeakMapMethods.has(ADOPTED_ACCESSORS, descriptor.get) || WeakMapMethods.has(ADOPTED_ACCESSORS, descriptor.set))
				) {
					defineAdoptedAccessor(target, key, originalAccessor(descriptor), true, accessorHolderOf(source, key));
					return;
				}
				if (descriptor && (descriptor.get || descriptor.set)) {
					Objects.defineProperty(target, key, {
						__proto__: null,
						get: descriptor.get,
						set: descriptor.set,
						enumerable: true,
						configurable: true
					});
					return;
				}
				Objects.defineProperty(target, key, { __proto__: null, value: source[key], writable: false, enumerable: true, configurable: true });
			}

			/**
			 * Copy a member onto another object as described, and take its record along: for an accessor, the object it
			 * was taken from is recorded on the target, so the node that adopts it asks that object about it (see
			 * `implAccessorAt`). A data member has no such record.
			 *
			 * @param {object} target - The plain object, or function, that will become a node's value.
			 * @param {PropertyKey} key - The member's key.
			 * @param {PropertyDescriptor} descriptor - How the member is to be defined on the target.
			 * @param {object} source - The wrapper, or the plain object, the member is copied from.
			 * @param {boolean} [fromImpl=false] - True when the member was read off the wrapper's value.
			 * @returns {void}
			 * @package
			 *
			 * @example
			 * UnifiedWrapper._placeMember(impl, "total", UnifiedWrapper._memberDescriptor(fileWrapper, "total"), fileWrapper);
			 */
			static _placeMember(target, key, descriptor, source, fromImpl = false) {
				Objects.defineProperty(target, key, descriptor);
				const described = Reflect.getOwnPropertyDescriptor(target, key);
				if (described === undefined || "value" in described) return;
				const wrapper = source instanceof UnifiedWrapper ? source : resolveWrapper(source);
				const holder =
					wrapper !== null && wrapper !== undefined
						? accessorHolderOf(wrapper, key, fromImpl)
						: (carriedAccessorHolder(source, key) ?? copySourceOf(source) ?? source);
				if (holder !== undefined) carryAccessorHolder(target, key, holder);
			}

			/**
			 * Describe one member of a wrapper for a plain object that will become another node's impl.
			 *
			 * @description
			 * An accessor adoption put on the wrapper is described as the module's own getter and setter, so
			 * adopting the object runs them on its new node; any other accessor is described as it is, and a data
			 * member as its value (#585 review).
			 *
			 * @param {object} source - The wrapper the member comes from.
			 * @param {PropertyKey} key - The member's key.
			 * @returns {PropertyDescriptor} A configurable, enumerable descriptor.
			 * @package
			 *
			 * @example
			 * Object.defineProperty(impl, "total", UnifiedWrapper._memberDescriptor(fileWrapper, "total"));
			 */
			static _memberDescriptor(source, key) {
				const descriptor = Objects.getOwnPropertyDescriptor(source, key);
				if (descriptor && (descriptor.get || descriptor.set)) {
					return { __proto__: null, ...originalAccessor(descriptor), enumerable: true, configurable: true };
				}
				return { __proto__: null, value: source[key], writable: true, enumerable: true, configurable: true };
			}

			/**
			 * Index a lazy folder's node at the file its function was written in: the folder's only file, self-named or of a
			 * generic name, whose default export is a function. The node keeps the folder as its own path; code written in the
			 * file is then placed at the file, as eager mode places it.
			 * @param {object} wrapper - The folder's wrapper.
			 * @param {string} filePath - The file.
			 * @returns {void}
			 * @static
			 * @package
			 */
			static _recordSourceFile(wrapper, filePath) {
				if (wrapper && typeof filePath === "string" && WeakSetMethods.has(trustedRootOwn.genuineWrappers, wrapper)) {
					registerLeafFile(wrapper, filePath);
					// The value about to be applied is this file's: its module object is found by the file, as eager's is (#1282).
					wrapper.____slothletInternal.sourceFile = filePath;
				}
			}

			/**
			 * Whether a member stays a value rather than becoming a node of its own, as a wrapper's member does: `null`,
			 * a primitive, a built-in that carries data (a `Map`, a `Date`, a typed array, …), or an error.
			 * @param {unknown} value - The member's value.
			 * @returns {boolean} True when the member is held as it is.
			 * @static
			 * @package
			 */
			static _staysValue(value) {
				if (value === null || (typeof value !== "object" && typeof value !== "function")) return true;
				return dataKind(value) !== null || isErrorValue(value);
			}

			/**
			 * The node for one member of a file's export that no wrapper holds (the members of the function the api root is),
			 * built as a wrapper builds the node of one of its own members: an object is held through a copy, so the
			 * module's own object is never written to, and the node records the file and the export it came from.
			 * @param {object} slothlet - The instance.
			 * @param {object} options - Where the member is placed and where it came from.
			 * @param {string} options.key - The member's key in the export.
			 * @param {unknown} options.value - The member's value.
			 * @param {string} options.apiPath - The path it is placed at.
			 * @param {string} options.filePath - The file it was written in.
			 * @param {string} options.moduleID - The module it belongs to.
			 * @param {string|null} options.sourceFolder - The folder the file was scanned from.
			 * @returns {object|Function|null} The node's proxy, or null when the member stays a value.
			 * @static
			 * @package
			 */
			static _memberNode(slothlet, { key, value, apiPath, filePath, moduleID, sourceFolder }) {
				if (UnifiedWrapper._staysValue(value) || resolveWrapper(value) !== null) return null;
				let impl = value;
				if (typeof value === "object" && !Arrays.isArray(value) && !(EventEmitter && inherits(value, EventEmitter))) {
					impl = copyForComposition(value);
					if (impl !== value) slothlet.handlers?.ownership?.noteClone(impl, value);
				}
				const origins = slothlet.handlers?.ownership;
				const exportPath = origins?.resolveExportPath(filePath, value) ?? origins?.resolveExportPathByKey(filePath, key, value) ?? null;
				const node = new UnifiedWrapper(slothlet, {
					mode: "eager",
					apiPath,
					initialImpl: impl,
					isCallable: typeof impl === "function",
					filePath,
					exportPath,
					moduleID,
					sourceFolder
				});
				node.____slothletInternal.sourceValue = value;
				node.____slothletInternal.instanceSource = false;
				if (impl !== value) {
					node.____slothletInternal.moduleObject = moduleObjectFor(node, value, true);
				} else {
					// The node fronts the value itself (a class instance among others, #746): no module object, but the
					// object is still recorded for the cycle checks (#1375), which an instance's self-reference needs.
					recordObjectCycleNode(node, value);
					node.____slothletInternal.moduleObject = null;
				}
				return node.___createProxy();
			}

			/**
			 * Reconstruct a full implementation object from a wrapper whose ____impl may have
			 * been depleted by ___adoptImplChildren.
			 *
			 * @description
			 * After ___adoptImplChildren runs, children are moved from ____impl onto the wrapper as
			 * own properties and deleted from ____impl. This helper reconstructs the original
			 * impl by merging the remaining ____impl keys with the adopted children extracted
			 * from the wrapper.
			 *
			 * Recursively walks the wrapper tree so nested objects whose ____impl was also
			 * depleted are properly reconstructed. For callable (function) impls, returns
			 * the function directly since keepImplProperties prevents depletion.
			 *
			 * @param {Object} wrapper - The UnifiedWrapper instance to extract from
			 * @param {?function(Object, PropertyKey): {value: *, withheld: boolean}} [readMember=null] - Given when the
			 *   result is serialized: reads an accessor member of a wrapper as its node answers it, or reports it withheld.
			 *   The object is then built in the order its node lists its members (#747).
			 * @param {?Array<object>} [open=null] - The nodes on the way down, for a cycle among a callable's members.
			 * @param {boolean} [members=false] - Carry the members a callable node holds beside its function (a callable folder's
			 *   other files) on a layer over it, as a reload puts a rebuilt node's value on the node it replaces. A build takes the
			 *   function as it is.
			 * @param {Map<object, object>|null} [building=null] - The objects being rebuilt for the wrappers above this one on
			 *   the walk: a member that refers back to one of them (a node's own reference, an ancestor's) is the object
			 *   rebuilt for it, so the result holds the cycle the value holds and JSON throws its own TypeError for it.
			 * @returns {*} The reconstructed implementation mirroring original module exports
			 * @static
			 * @private
			 */
			static _extractFullImpl(wrapper, readMember = null, open = null, members = false, building = null) {
				if (!wrapper) return null;

				const impl = wrapper.____slothletInternal.impl;

				// Primitives and null/undefined: return directly (no depletion possible)
				if (impl === null || impl === undefined)
					return readMember === null && wrapper.____slothletInternal.nullish && wrapper.___holdsNullish()
						? wrapper.____slothletInternal.nullish.value
						: impl;
				if (typeof impl !== "object" && typeof impl !== "function") return impl;

				// A function keeps its own members, so it is intact. Members the node holds beside it (a callable folder's other
				// files) are held on a layer over it.
				if (typeof impl === "function") {
					// A node on the way down already is a cycle, which adoption serves (see nodeInCycle): it is not walked again.
					const above = open ?? [];
					const beside =
						readMember || !members
							? []
							: filterList(Reflect.ownKeys(wrapper), (key) => {
									if (isFrameworkReservedKey(key) || hasOwn(impl, key)) return false;
									const child = heldChild(wrapper, key);
									return child !== null && child !== wrapper && !ArrayMethods.includes(above, child);
								});
					if (beside.length === 0) return impl;
					const layer = copyForComposition(impl, { addsMembers: true });
					for (let index = 0; index < beside.length; index++) {
						const child = heldChild(wrapper, beside[index]);
						// A lazy node that has not loaded is carried as the node: it holds nothing to read yet.
						const unloaded = child.____slothletInternal.mode === "lazy" && !child.____slothletInternal.state.materialized;
						holdMember(
							layer,
							beside[index],
							unloaded
								? child.____slothletInternal.proxy
								: UnifiedWrapper._extractFullImpl(child, null, concatLists(above, [wrapper]), members, building)
						);
					}
					return layer;
				}

				// A class instance is not adopted (#589), so it is intact too. Rebuilding it as a plain object
				// would drop its prototype, and with it the methods and getters the instance answers.
				if (isClassInstance(impl)) return impl;

				// A wrapper already on the walk is a member referring back to it: the object being rebuilt for it (#1951).
				building ??= new Map();
				const extractFullImpl_ring = (building.ring ??= { root: wrapper, getter: undefined, built: null });
				const extractFullImpl_onWalk = MapMethods.get(building, wrapper);
				if (extractFullImpl_onWalk !== undefined) {
					// A getter in a ring runs once on every way round it. So a serialized ring with a getter anywhere in what it
					// reaches is not rebuilt: it throws the circular TypeError JSON has for it, before any getter runs.
					if (readMember && (extractFullImpl_ring.getter ??= holdsGetter(extractFullImpl_ring.root))) circular();
					// From here on the objects of the ring are rebuilt once each, so what is written has the ring's own shape.
					if (readMember) extractFullImpl_ring.built ??= new Map();
					return extractFullImpl_onWalk;
				}

				// Arrays are never depleted (their indices aren't adopted as children), so the impl is the
				// faithful array. It is copied with its own members and their descriptors, as an array export is
				// everywhere else (#585 review); members the wrapper holds beside it (sibling files) need a layer.
				// A composition layer (over an array, a Proxy or another value a layer keeps whole) is copied as a
				// layer, keeping the members it holds beside what the value answers.
				// Members adoption moved from the layer onto the wrapper are held on the copy again.
				// An array with nothing beside it is returned itself, the module's own array the wrapper fronts: a
				// reload that hands it to a reused wrapper keeps writes through a held reference reaching it (#602).
				// An array's own element reads are cached on the wrapper at the position names (and `length`),
				// which the copy already answers from the impl: such a key is not a member beside the array,
				// so it does not make the wrapper "hold members" (#2072).
				const extractFullImpl_isPlainArray = Arrays.isArray(impl) && !isCompositionLayer(impl);
				const extractFullImpl_hasMembers = ArrayMethods.some(
					Objects.keys(wrapper),
					(key) =>
						!SetMethods.has(UnifiedWrapper.INTERNAL_KEYS, key) && !(extractFullImpl_isPlainArray && (key === "length" || isPosition(key)))
				);
				if (Arrays.isArray(impl) && !isCompositionLayer(impl) && !extractFullImpl_hasMembers) return impl;
				if (isCompositionLayer(impl) || Arrays.isArray(impl)) {
					const extractFullImpl_layer = copyForComposition(impl, {
						addsMembers: Arrays.isArray(impl) && extractFullImpl_hasMembers
					});
					// A member the wrapper holds of its own is the node's state — a write or definition made through
					// the node — and a read of the node answers it before the value under it. Over a layer that only
					// forwards the value's members (a module's own Proxy), the value's descriptor for the same key must
					// not take its place in the serialization (#1554): the copy is held the member the node answers.
					// An array keeps the older rule: a wrapper-own key beside its elements is a cache the copy already
					// answers, not a member of the node's own.
					MapMethods.set(building, wrapper, extractFullImpl_layer);
					const extractFullImpl_layerHeld = Arrays.isArray(impl) ? null : setFrom(layerHeldKeys(extractFullImpl_layer));
					for (let ofIndex = 0, ofList = Objects.keys(wrapper); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (
							SetMethods.has(UnifiedWrapper.INTERNAL_KEYS, key) ||
							(extractFullImpl_layerHeld !== null
								? SetMethods.has(extractFullImpl_layerHeld, key)
								: Reflect.getOwnPropertyDescriptor(extractFullImpl_layer, key))
						)
							continue;
						const extractFullImpl_layerChildW = resolveWrapper(wrapper[key]);
						holdMember(
							extractFullImpl_layer,
							key,
							extractFullImpl_layerChildW
								? UnifiedWrapper._extractFullImpl(extractFullImpl_layerChildW, null, null, members, building)
								: wrapper[key]
						);
					}
					// The entry is the walk's own: a member met again past this layer's subtree is no cycle.
					MapMethods.delete(building, wrapper);
					return extractFullImpl_layer;
				}

				// Serialized, the object is rebuilt as a read of it lists it (#747): the node's members in the order the node
				// holds them, which is the order of the module's object, then what only the impl still holds. An accessor is
				// read through the node, so the module's getter runs as the node runs it (on the node, as the module, behind
				// the node's checks), where reading it off the emptied impl ran it on an object missing every adopted member.
				// The node a serialization walks is brought up to date with its module's object first, as a read or a
				// listing is (#2361): a member the module changed since the node last followed it — a member it
				// replaced on its own export, a shared object another path wrote — is the member the node answers
				// now, and the serializer takes what the node answers, not what it held when it was built. The
				// recursion follows each node of the walk at its own path, as the reads it mirrors would.
				const extractFullImpl_followTarget = wrapper.____slothletInternal.proxy ?? wrapper;
				if (readMember) {
					followModuleObject(wrapper, extractFullImpl_followTarget);
					const object = wrapper.____slothletInternal.moduleObject;
					const built = object && extractFullImpl_ring.built ? MapMethods.get(extractFullImpl_ring.built, object) : undefined;
					if (built !== undefined) return built;
					const serialized = {};
					MapMethods.set(building, wrapper, serialized);
					// An own `__proto__` key is data like any other (#1441): assigning it would set the result's prototype
					// and drop the key, so it is defined instead, with the attributes it is held by.
					const hold = (key, value, described) => {
						if (key !== "__proto__") {
							serialized[key] = value;
							return;
						}
						Objects.defineProperty(
							serialized,
							key,
							described === undefined
								? { __proto__: null, value, writable: true, enumerable: true, configurable: true }
								: { __proto__: null, ...described, value }
						);
					};
					const take = (key, holder) => {
						const held = Objects.getOwnPropertyDescriptor(holder, key);
						if ("value" in held && holder === wrapper) {
							const child = resolveWrapper(held.value);
							if (child) {
								const rebuilt = UnifiedWrapper._extractFullImpl(child, readMember, null, members, building);
								// The data the child node stands for is the node's own, at the node's own path: the view over it
								// decides its members there, as a direct read of them through the node does (#1952). Without the
								// shape, the view decides them at the path the node was reached through, where a rule on the
								// node's own members answers nothing. A function node's rebuild is the function itself, which
								// JSON leaves out whole; a primitive rebuild is the value itself — neither stands over data
								// for a view to decide, and a shape on a function hands it out viewed instead of as its method.
								// The shape is only for a node the walk reached at a path that is not the node's own — a member
								// held at its own path is already decided there, and a shape on it re-decides what the view had
								// right, cutting no cycle the walk had cut (#2050). And the shape is only for what the rebuild
								// built: a plain array or a class instance is handed back whole, so a shape would land on the
								// module's own value and re-decide its members everywhere the value is met again.
								if (rebuilt !== null && typeof rebuilt === "object" && rebuilt !== child.____slothletInternal.impl) {
									const childPath = String(child.____slothletInternal.apiPath ?? "");
									const wrapperPath = String(wrapper.____slothletInternal.apiPath ?? "");
									const reached = wrapperPath === "" ? String(key) : `${wrapperPath}.${String(key)}`;
									if (reached !== childPath)
										WeakMapMethods.set(walkShapes, rebuilt, moduleProxyShapeEntry(childPath, setFrom([]), child.____slothletInternal.impl));
								}
								hold(key, rebuilt, held);
								return;
							}
							hold(key, held.value, held);
							return;
						}
						if ("value" in held) {
							hold(key, held.value, held);
							return;
						}
						const read = readMember(wrapper, key);
						if (read.withheld) return;
						const answered = resolveWrapper(read.value);
						hold(key, answered ? UnifiedWrapper._extractFullImpl(answered, readMember, null, members, building) : read.value);
					};
					for (let ofIndex = 0, ofList = Objects.keys(wrapper); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (!SetMethods.has(UnifiedWrapper.INTERNAL_KEYS, key)) take(key, wrapper);
					}
					// A node whose impl is the module's own Proxy holds no keys of its own: its members are the Proxy's,
					// answered as the node hands them out (#1994). They are taken through the node — each member read
					// gated at its own path, the module's traps running as a plain read runs them — and a member the
					// reader making the walk is refused is left out. Taking them from the impl's descriptors would copy
					// what the target holds and skip the traps that answer, which is not what the node hands out.
					const proxyImpl = moduleProxyMember(impl);
					for (let ofIndex = 0, ofList = Objects.keys(impl); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (!isFrameworkReservedKey(key) && !hasOwn(serialized, key) && !hasOwn(wrapper, key)) take(key, proxyImpl ? wrapper : impl);
					}
					// The entry is the walk's own: a member met again past this wrapper's subtree is no cycle.
					MapMethods.delete(building, wrapper);
					if (object && extractFullImpl_ring.built) MapMethods.set(extractFullImpl_ring.built, object, serialized);
					return serialized;
				}

				// For objects, reconstruct by merging remaining ____impl keys with adopted children
				// The reconstruction is brought up to date with the module's object first, as a read or a listing
				// is (#2361): it answers what the node answers now, not what it held when it was built.
				followModuleObject(wrapper, extractFullImpl_followTarget);
				const extractFullImpl_result = {};
				MapMethods.set(building, wrapper, extractFullImpl_result);
				// A node rebuilt from the reconstruction fronts the module's object this one does (#746).
				if (wrapper.____slothletInternal.moduleObject)
					WeakMapMethods.set(RECONSTRUCTED_FROM, extractFullImpl_result, wrapper.____slothletInternal.moduleObject);

				// The node's members in the order it holds them, which is the order of the module's object, then what only the impl
				// still holds; string and symbol keys, hidden ones too, each with its attributes. An accessor is carried as the
				// module's own (adoption leaves it on the impl), never read.
				const extractFullImpl_hold = (key, held, value) =>
					Objects.defineProperty(extractFullImpl_result, key, {
						__proto__: null,
						value,
						writable: true,
						enumerable: held.enumerable,
						configurable: true
					});
				for (let ofIndex = 0, ofList = Reflect.ownKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (isFrameworkReservedKey(key)) continue;
					const onImpl = Objects.getOwnPropertyDescriptor(impl, key);
					if (onImpl !== undefined) {
						UnifiedWrapper._placeMember(extractFullImpl_result, key, onImpl, wrapper, true);
						continue;
					}
					const held = Objects.getOwnPropertyDescriptor(wrapper, key);
					if (!("value" in held)) {
						UnifiedWrapper._placeMember(
							extractFullImpl_result,
							key,
							{ __proto__: null, ...originalAccessor(held), enumerable: held.enumerable, configurable: true },
							wrapper
						);
						continue;
					}
					const child = resolveWrapper(held.value);
					extractFullImpl_hold(
						key,
						held,
						child
							? UnifiedWrapper._extractFullImpl(child, null, open === null ? null : concatLists(open, [wrapper]), members, building)
							: held.value
					);
				}
				for (let ofIndex = 0, ofList = Reflect.ownKeys(impl); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					// Exactly the reserved set every trap gates on, not an `__` prefix: a module's own `__x` survives.
					if (isFrameworkReservedKey(key) || hasOwn(extractFullImpl_result, key)) continue;
					UnifiedWrapper._placeMember(extractFullImpl_result, key, Objects.getOwnPropertyDescriptor(impl, key), wrapper, true);
				}

				// Preserve metadata keys needed by ___createChildWrapper for file path resolution: modes-processor puts
				// ____childFilePaths on a folder's impl, and the pre-materialize map rides along the same way.
				if (impl.____childFilePaths) {
					extractFullImpl_result.____childFilePaths = impl.____childFilePaths;
				}
				if (impl.____childFilePathsPreMaterialize) {
					extractFullImpl_result.____childFilePathsPreMaterialize = impl.____childFilePathsPreMaterialize;
				}

				// The entry is the walk's own: a member met again past this wrapper's subtree is no cycle.
				MapMethods.delete(building, wrapper);
				return extractFullImpl_result;
			}

			/**
			 * Core implementation-application logic shared by ___setImpl and lazy materialization.
			 * Clones the implementation (protecting the API cache from ___adoptImplChildren's
			 * delete operations), clears the invalid flag, upgrades callability when a
			 * callable impl arrives on a configurable wrapper, and adopts children.
			 *
			 * @param {*} newImpl - The new implementation value.
			 * @param {boolean} [forceReuseChildren=false] - When true, always reuse existing child
			 *   wrappers regardless of mode (used by ___setImpl to preserve live references).
			 * @param {{after: number}|null} [handed=null] - The record of a value the api is handed, written with the impl it is
			 *   held as before the children are adopted; none ends the node's hold of a handed value (#1464).
			 * @private
			 */
			___applyNewImpl(newImpl, forceReuseChildren = false, reload = false, handed = null) {
				// What the node holds at its path changes: the host's fronts cache what they stand for by the tree and the
				// structure version (see `pathPlace` in handlers/unified-wrapper/run).
				this.____slothlet._bumpFrontEpoch();
				// Refresh the impl's module origin (#484) from the value as exported, before it is cloned. A new
				// impl that is not a known export of this wrapper's file keeps the origin already recorded.
				const originIndex = this.____slothlet.handlers?.ownership;
				// A lazy folder's one file, once it has loaded: the folder is the node's own path, and the file is where its
				// exports are indexed (#1282).
				const sourceFile = this.____slothletInternal.sourceFile;
				this.____slothletInternal.sourceFile = undefined;
				const newExportPath = originIndex?.resolveExportPath(this.____slothletInternal.filePath, newImpl) ?? null;
				if (newExportPath) {
					this.____slothletInternal.exportPath = newExportPath;
					this.____slothletInternal.memberExportPaths =
						originIndex.resolveMemberExportPaths(this.____slothletInternal.filePath, newImpl) ?? null;
				}
				// Clone to protect API cache from ___adoptImplChildren's delete operations.
				// See static _cloneImpl() for full rationale.
				holdImpl(this.____slothletInternal, UnifiedWrapper._cloneImpl(implToAdopt(this, newImpl)), handed);
				// Any value applied here replaces what the node held, a namespace's adopted function included: the
				// adoption's provenance goes with it, so a removed or reloaded module's function is not kept alive
				// by the marker (#1159). An adoption made right after this records its own again.
				this.____slothletInternal.adoptedCallableFrom = null;
				// A value arriving replaces a file's null or undefined (#792); null itself also passes through here for a node
				// being cleared, which keeps what it was built from.
				if (newImpl !== null && newImpl !== undefined) this.____slothletInternal.nullish = null;
				else if (reload && this.____slothletInternal.nullish) this.____slothletInternal.nullish = { value: newImpl };
				// The module's own object behind the new value, when its file exports it (#746); a member's is set by the
				// node that hands it its value (see ___adoptImplChildren).
				this.____slothletInternal.moduleObject = moduleObjectFor(this, newImpl, false, sourceFile ?? this.____slothletInternal.filePath);
				noteInstanceSource(this, newImpl);
				// The node's members come from the new value from here on: none of them was defined read-only through the node.
				// A member the user holds there (see `userAssignedKeys`) is not the new value's: one defined read-only before the
				// node loaded stays so (#1256).
				const heldReadOnly = this.____slothletInternal.readOnlyKeys;
				const heldAssigned = this.____slothletInternal.userAssignedKeys;
				const keptReadOnly =
					heldReadOnly != null && heldAssigned != null
						? filterList(setToArray(heldReadOnly), (key) => SetMethods.has(heldAssigned, key) && hasOwn(this, key))
						: [];
				this.____slothletInternal.readOnlyKeys = keptReadOnly.length > 0 ? setFrom(keptReadOnly) : null;
				fillPrototype(this);
				registerLeafFunction(this, this.____slothletInternal.impl);
				this.____slothletInternal.invalid = false;

				// Update isCallable if it's currently unlocked (false) and the new impl is callable.
				// In lazy mode, isCallable starts as false/unlocked because initialImpl is null.
				// When the real impl arrives and is a function, upgrade to true and lock it.
				if (
					!this.____slothletInternal.isCallableLocked &&
					!this.____slothletInternal.isCallable &&
					(typeof newImpl === "function" || (newImpl && typeof newImpl.default === "function"))
				) {
					this.____slothletInternal.isCallable = true;
					this.____slothletInternal.isCallableLocked = true;
				}

				// A function arriving at a wrapper whose proxy was built non-callable (a plain namespace that a
				// reload, a remove's revert or a lazy materialization now gives a function) needs a callable
				// proxy: a Proxy's callability is fixed when it is created (#533).
				if (this.____slothletInternal.proxyTraps !== null && UnifiedWrapper._isCallableImpl(newImpl)) {
					this.___upgradeToCallableProxy();
				}
				// A lazy node is built on a function target before its value is known. Once the value is an array, a
				// non-null primitive or a namespace object, the node is rebuilt on the target eager gives it (an array or an
				// object shell), so a loaded lazy node is what eager builds (#585 review, #811).
				if (this.____slothletInternal.lazyProxyTraps) {
					const settledImpl = this.____slothletInternal.impl;
					if (UnifiedWrapper._isCallableImpl(newImpl)) {
						this.____slothletInternal.lazyProxyHandler = null;
						this.____slothletInternal.lazyProxyTraps = null;
					} else if (settledImpl != null && typeof settledImpl !== "function") {
						// An array, a primitive or a namespace object (#811): eager builds each on a target that is no function.
						// null is not settled on: a node being cleared (remove, reload) passes through it.
						this.___settleLazyProxy();
					}
				}

				// A node's file path is set by the loader when the node is built, never taken from its impl: what a module
				// exports must not choose which file the node is attributed to.
				this.___adoptImplChildren(forceReuseChildren, reload);
			}

			/**
			 * Whether an impl makes its wrapper callable: a function, or an object with a default-exported
			 * function.
			 * @param {*} impl - The impl.
			 * @returns {boolean} True for a callable impl.
			 * @private
			 *
			 * @example
			 * UnifiedWrapper._isCallableImpl({ default() {} }); // true
			 */
			static _isCallableImpl(impl) {
				return typeof impl === "function" || (!!impl && typeof impl === "object" && typeof impl.default === "function");
			}

			/**
			 * Give a namespace the function a later contribution supplies, keeping its children (#533).
			 *
			 * @description
			 * A merge (`merge` / `merge-replace`) keeps the existing node and only adds the incoming children,
			 * so the incoming module's own function was dropped and a namespace created by an earlier module
			 * could never become callable. The function is resolved like any other merged member: a namespace
			 * with no function yet always takes it; one that already has a function keeps it under `merge`
			 * (first writer wins) and takes the incoming one under `merge-replace` (incoming wins). The children
			 * are untouched: the incoming impl's own members were already adopted into child wrappers, which the
			 * caller merges separately.
			 *
			 * Under `merge-replace` over a member the host wrote, the host object's members carry onto the
			 * incoming function, as `Object.defineProperty` would define them on it (#1732, #1852): they are
			 * held in a composition layer over the function, which becomes the node's impl, so the module's
			 * function and the host's object are never written. The caller passes the incoming member keys in,
			 * because the adoption runs before the incoming children merge, and a carried key must not sit
			 * under an incoming child of the same name.
			 *
			 * @param {*} impl - The incoming contribution's impl at this node.
			 * @param {boolean} [replaceExisting=false] - True under `merge-replace`: the incoming function
			 *   replaces an existing one.
			 * @param {string[]|null} [incomingKeys=null] - The incoming member's keys, when the caller merges
			 *   them right after (the `merge-replace` path); null when it does not.
			 * @returns {boolean} True when the namespace took the function.
			 * @private
			 *
			 * @example
			 * existingWrapper.___adoptCallableImpl(nextWrapper.____slothletInternal.impl, collisionMode === "merge-replace");
			 */
			___adoptCallableImpl(impl, replaceExisting = false, incomingKeys = null) {
				const internal = this.____slothletInternal;
				// `adoptedCallableFrom` joins the guard because the boundApi mirror re-runs every merge (#1159)
				// and a restore may hand the same function back (#1796): the node must not lay a second layer.
				if (!UnifiedWrapper._isCallableImpl(impl) || impl === internal.impl || impl === internal.adoptedCallableFrom) return false;
				if (!replaceExisting && UnifiedWrapper._isCallableImpl(internal.impl)) return false;
				// The module(s) that built this namespace record the wrapper itself as their value; pin that to the
				// impl they actually supplied (their function, or their plain namespace), so removing the incoming
				// module reverts to it.
				this.____slothlet.handlers.ownership.pinLiveEntries(internal.apiPath, this, internal.impl, resolveWrapper);
				this.___takeCallable(impl, incomingKeys);
				return true;
			}

			/**
			 * Make a function the node's impl, carrying `source`'s members onto it where the node is the host's.
			 *
			 * @param {*} impl - The incoming contribution's impl at this node.
			 * @param {string[]|null} incomingKeys - The incoming member's keys, or null when the caller merges none.
			 * @param {*} [source] - What the carried members come from; the node's impl as it stands when left out.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * this.___takeCallable(impl, incomingKeys);
			 */
			___takeCallable(impl, incomingKeys, source = this.____slothletInternal.impl) {
				const internal = this.____slothletInternal;
				internal.impl = implToAdopt(this, this.___carriedImpl(impl, incomingKeys, source));
				// The raw impl the namespace took, before any wrapping: a merge run over the same node a second
				// time (the boundApi mirror re-runs every merge, #1159) recognizes the function it already
				// adopted and must not treat the node as an untouched namespace the incoming slot replaces.
				internal.adoptedCallableFrom = impl;
				fillPrototype(this);
				registerLeafFunction(this, internal.impl);
				internal.isCallable = true;
				internal.isCallableLocked = true;
				if (internal.proxyTraps !== null) this.___upgradeToCallableProxy();
			}

			/**
			 * Apply a module's rebuilt function to a node a merge-replace carries the host's members on (#1732): the
			 * node takes the function as any reloaded node does, and the carry is laid over it again from the value
			 * the host's write pinned. What the old layer held — the writes made through the node included — goes with
			 * the old function, the node's caches of those members with it. A tree the host's write was never made
			 * in (a run's own) pinned no value: there the node carries what its layer holds, and keeps what the run
			 * made of those members. No ownership entry is rewritten: each still holds what its module supplied, for
			 * a later remove to restore.
			 *
			 * @param {*} impl - The rebuilt function.
			 * @param {string|null} moduleID - The module the set is attributed to.
			 * @param {boolean} forceReuseChildren - As {@link ___setImpl} takes it.
			 * @param {boolean} attributeChildren - As {@link ___setImpl} takes it.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * wrapper.___resetCarry(implForReload, moduleID, false, true);
			 */
			___resetCarry(impl, moduleID, forceReuseChildren, attributeChildren) {
				const internal = this.____slothletInternal;
				const layer = internal.impl;
				// The carry's source is the value the host's write pinned: the history's latest entry of the root
				// module, which is the write's own even when the host wrote over a module's object (#1732). With no
				// root module recorded, the history's first entry stands in.
				const history = this.____slothlet.handlers.ownership?.getPathHistory(internal.apiPath) ?? [];
				const baseModuleID = this.____slothlet.baseModuleID ?? null;
				let pinned;
				for (let ofIndex = history.length - 1; ofIndex >= 0; ofIndex--) {
					if (history[ofIndex].moduleID === baseModuleID) {
						pinned = history[ofIndex].value;
						break;
					}
				}
				if (pinned === undefined && history.length > 0) pinned = history[0].value;
				const value = pinned === undefined ? undefined : (resolveWrapper(pinned)?.____slothletInternal?.impl ?? pinned);
				const hostValue = isPlainHostObject(value) ? value : null;
				for (let ofIndex = 0, ofList = layerHeldKeys(layer); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (hostValue === null) {
						if (Objects.hasOwn(this, key)) SetMethods.add((internal.userAssignedKeys ??= new Set()), key);
						continue;
					}
					if (Objects.getOwnPropertyDescriptor(this, key)?.configurable) delete this[key];
					if (internal.userAssignedKeys != null) SetMethods.delete(internal.userAssignedKeys, key);
					if (internal.readOnlyKeys) SetMethods.delete(internal.readOnlyKeys, key);
				}
				this.___setImpl(impl, moduleID, forceReuseChildren, attributeChildren);
				// The fresh carry comes from the value the host's write pinned, as it stands: the writes made
				// through the node go with the old layer (#1732). What the old layer holds of a member another
				// module MOUNTED BELOW the node since the add — a node whose own path is under this one's,
				// which the host's object holds nothing of — is taken over from the old layer, so the mount
				// under it stays (#1796). A write made through the node goes with the old function as the
				// reset above says, one that holds another node's wrapper included: that wrapper stands
				// elsewhere, not under this node, so only a real mount below passes the path check. In a tree
				// the host's write was never made in, the whole layer carries on, writes included.
				this.___takeCallable(internal.impl, Objects.keys(impl), hostValue ?? layer);
				// moduleID is always a concrete supplier id here: ___resetCarry runs only when ownership says
				// the module supplies the path's value, and a module that supplies nothing is never asked.
				if (hostValue !== null && isCarryLayer(internal.impl)) {
					for (let ofIndex = 0, ofList = layerHeldKeys(layer); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						const descriptor = Reflect.getOwnPropertyDescriptor(layer, key);
						const held = resolveWrapper(descriptor?.value);
						const heldModuleID = held?.____slothletInternal?.moduleID;
						const heldPath = held?.____slothletInternal?.apiPath;
						if (
							held === null ||
							typeof heldModuleID !== "string" ||
							heldModuleID === moduleID ||
							typeof heldPath !== "string" ||
							(internal.apiPath !== "" && !StringMethods.startsWith(heldPath, internal.apiPath + "."))
						)
							continue;
						Reflect.defineProperty(internal.impl, key, descriptor);
					}
				}
			}

			/**
			 * The impl a merge-replace adoption takes over a member the host wrote: the incoming function with
			 * the host value's members carried onto it (#1732, #1852). The carry reads the host value's own
			 * descriptors — a getter never runs while it composes — and holds them in a composition layer over
			 * the incoming function, so the module's function and the host's object are never written. A key
			 * the incoming side brings (its wrapper's children, its function's own enumerable members, the
			 * members a composed default already holds) is not carried: the add's member wins. A key the
			 * function holds non-configurable stays the function's own, and a function closed to new keys
			 * carries nothing; in both the host's member stays hidden until the add is removed.
			 *
			 * When the node already carries (a second merge-replace over it), the members the layer holds carry
			 * on, so the second function takes over the node's members as the first left them.
			 *
			 * @param {*} impl - The incoming contribution's impl at this node.
			 * @param {string[]|null} incomingKeys - The incoming member's keys, or null when the caller merges
			 *   none right after.
			 * @param {*} prior - What the carried members come from: the node's impl before the function takes it,
			 *   or the value the host's write pinned.
			 * @returns {*} The impl to adopt.
			 * @private
			 *
			 * @example
			 * internal.impl = implToAdopt(this, this.___carriedImpl(impl, incomingKeys, internal.impl));
			 */
			___carriedImpl(impl, incomingKeys, prior) {
				if (incomingKeys === null) return impl;
				const internal = this.____slothletInternal;
				// A node that already carries carries on: the host's own, or its copy in a run's tree.
				if ((internal.userAssigned !== true && !isCarryLayer(prior)) || typeof impl !== "function") return impl;
				const composed = isCompositionLayer(impl);
				const fn = composed ? layerUnderlying(impl) : impl;
				// A function closed to new keys (frozen, sealed, non-extensible) takes none of the host's
				// members: plain JS cannot define one on it. Its carry layer is still laid, empty, so
				// the node's writes and a remove's restore land on the layer, and the host's members come
				// back when the add is removed.
				if (!Reflect.isExtensible(fn)) return carryOver(impl, [], { force: true });
				// What the incoming side brings: the caller's keys, the members a composed default holds, and
				// the function's own enumerable members. Only descriptors are read; no getter runs.
				const brought = setFrom(incomingKeys);
				for (let ofIndex = 0, ofList = Reflect.ownKeys(fn); ofIndex < ofList.length; ofIndex++) {
					const descriptor = Reflect.getOwnPropertyDescriptor(fn, ofList[ofIndex]);
					if (descriptor !== undefined && descriptor.enumerable) SetMethods.add(brought, ofList[ofIndex]);
				}
				if (composed)
					for (let ofIndex = 0, ofList = layerHeldKeys(impl); ofIndex < ofList.length; ofIndex++) SetMethods.add(brought, ofList[ofIndex]);
				// The carry's source: the members the node holds. Over a layer (a second merge-replace over a
				// node that already carries) those are the layer's held members; over the host's plain object
				// they are its own. Anything else (an array, a Proxy, a function the host wrote) carries nothing.
				const sourceEntries = isCompositionLayer(prior)
					? mapList(layerHeldKeys(prior), (key) => [key, Reflect.getOwnPropertyDescriptor(prior, key)])
					: isPlainHostObject(prior)
						? mapList(Reflect.ownKeys(prior), (key) => [key, Reflect.getOwnPropertyDescriptor(prior, key)])
						: null;
				if (sourceEntries === null) return impl;
				const entries = filterList(sourceEntries, (entry) => {
					const key = entry[0];
					const descriptor = entry[1];
					if (descriptor === undefined) return false;
					if (isFrameworkReservedKey(key) || SetMethods.has(brought, key)) return false;
					// The function keeps a member it holds non-configurable; the host's member is hidden until
					// the add is removed.
					const own = Reflect.getOwnPropertyDescriptor(fn, key);
					return !(own !== undefined && own.configurable === false);
				});
				return carryOver(impl, entries);
			}

			/**
			 * Replace this wrapper's non-callable proxy with a callable one (#533).
			 *
			 * @description
			 * A Proxy's callability is fixed when it is created, and a namespace that started non-callable
			 * uses the wrapper itself as its target (so `typeof` reads "object"). When a function arrives, a new
			 * proxy is built from the same handler on a function target, registered for this wrapper, and
			 * installed in the parent in place of the old one, so `api.<path>` is callable from then on. The
			 * old proxy's traps are re-pointed at the new proxy (the same forwarding restart() gives a held
			 * reference, #504), so a reference held from before keeps reading, enumerating and writing through
			 * to the live namespace — but stays non-callable itself and keeps `typeof` "object".
			 *
			 * The upgrade is one-way: when the function later goes away (a remove or a reload), the callable
			 * proxy stays and a call throws `API_PATH_NOT_CALLABLE`, the same as for a namespace that
			 * was callable from the start.
			 *
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * if (internal.proxyTraps !== null) wrapper.___upgradeToCallableProxy();
			 */
			___upgradeToCallableProxy() {
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				const oldProxy = internal.proxy;
				const oldTraps = internal.proxyTraps;
				internal.isCallable = true;
				internal.isCallableLocked = true;

				const target = createNamedProxyTarget(internal.apiPath, "callableProxy");
				defineProxyInspect(wrapper, target);
				const newProxy = enrollFront(target, withRestartForwarding(internal.proxyHandler, wrapper), () => wrapper.___brandRoute());
				internal.proxy = newProxy;
				// The node's closing is the new target's: a freeze or a seal after this goes to it.
				WeakMapMethods.set(NODE_TARGETS, wrapper, target);
				internal.proxyHandler = null;
				internal.proxyTraps = null;
				// A callable node keeps its callable proxy through a reset; the lazy proxy a settle kept is not taken back (#811).
				internal.settledFrom = null;
				registerProxy(newProxy, wrapper);

				// The old proxy stays registered for this wrapper (resolveWrapper keeps working on a held
				// reference) and forwards everything to whichever proxy is current.
				forwardHandlerTo(oldTraps, () => internal.proxy, wrapper);
				wrapper.___replaceInParent(oldProxy, newProxy);
			}

			/**
			 * Rebuild a loaded lazy node on the target eager gives its value (#585 review).
			 *
			 * @description
			 * A lazy node's proxy is built on a function target, since what the node holds is unknown until it
			 * loads, and a Proxy's target is fixed when it is created. Eager builds an array on an array shell (so
			 * `Array.isArray` sees it) and any other non-callable value, a namespace object included (#811), on an
			 * object shell. Once a lazy node loads such a value, a proxy is built from the same handler on that
			 * target and put in the parent in place of the lazy one, which forwards every operation to it from then
			 * on, as a namespace upgraded to callable does (#533). A reference taken before the load keeps the lazy
			 * proxy's form (`typeof` reads `"function"`) and reads through to the node.
			 *
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * if (Array.isArray(internal.impl)) wrapper.___settleLazyProxy();
			 */
			___settleLazyProxy() {
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				const oldProxy = internal.proxy;
				const oldTraps = internal.lazyProxyTraps;
				const handler = internal.lazyProxyHandler;
				// Kept so a reload that resets the node to unloaded can give it its lazy proxy back (see ___unsettleLazyProxy).
				const lazy = {
					proxy: oldProxy,
					handler,
					traps: oldTraps,
					ownTraps: { ...oldTraps },
					isCallableLocked: internal.isCallableLocked,
					target: WeakMapMethods.get(NODE_TARGETS, wrapper)
				};
				internal.lazyProxyHandler = null;
				internal.lazyProxyTraps = null;
				internal.isCallableLocked = true;

				// A node a reload reset takes the proxy it stood behind again when its value is of that kind (#1446).
				const before = internal.settledBefore ?? null;
				internal.settledBefore = null;
				if (before !== null && Arrays.isArray(before.target) === Arrays.isArray(internal.impl)) {
					for (let index = 0, keys = Reflect.ownKeys(before.traps); index < keys.length; index++) delete before.traps[keys[index]];
					Objects.assign(before.traps, before.own);
					internal.proxy = before.proxy;
					WeakMapMethods.set(NODE_TARGETS, wrapper, before.target);
					if (!Arrays.isArray(before.target)) {
						internal.proxyHandler = handler;
						internal.proxyTraps = before.traps;
					}
					internal.settledFrom = { ...lazy, settledProxy: before.proxy, settledTraps: before.traps };
					forwardHandlerTo(oldTraps, () => internal.proxy, wrapper);
					wrapper.___replaceInParent(oldProxy, before.proxy);
					return;
				}

				// The value gets a shell of its own, as ___createProxy() builds it: an array shell for an array (#603,
				// #609), an empty object otherwise.
				const target = Arrays.isArray(internal.impl) ? [] : Objects.create(null);
				defineProxyInspect(wrapper, target);
				const traps = withRestartForwarding(handler, wrapper);
				const newProxy = enrollFront(target, traps, () => wrapper.___brandRoute());
				internal.proxy = newProxy;
				// The node's closing is the new target's: a freeze or a seal after this goes to it.
				WeakMapMethods.set(NODE_TARGETS, wrapper, target);
				if (Arrays.isArray(target)) adoptArrayIntegrity(wrapper);
				registerProxy(newProxy, wrapper);
				// Indexed at its file once the file is known (#1182), as at the materialization above: a node settled here
				// may have loaded through a path that reported no contribution.
				if (typeof internal.filePath === "string" && WeakSetMethods.has(trustedRootOwn.genuineWrappers, wrapper)) registerLeafFile(wrapper);
				// Like a non-callable proxy ___createProxy() builds, an object-shell node can still become callable.
				if (!Arrays.isArray(target)) {
					internal.proxyHandler = handler;
					internal.proxyTraps = traps;
				}
				internal.settledFrom = { ...lazy, settledProxy: newProxy, settledTraps: traps };
				forwardHandlerTo(oldTraps, () => internal.proxy, wrapper);
				wrapper.___replaceInParent(oldProxy, newProxy);
			}

			/**
			 * Give a settled lazy node its lazy proxy back once a reload resets it to unloaded (#811).
			 *
			 * @description
			 * {@link UnifiedWrapper#___settleLazyProxy} rebuilt the loaded node on eager's target. A node reset to unloaded
			 * holds nothing again, so it takes the form an unloaded lazy node has: its lazy proxy, on a function target, since
			 * what it loads next may be callable. That proxy runs its own traps again and is put back in the parent, so a
			 * reference taken before the first load is the node again, as before the load; the settled proxy forwards to the
			 * node's proxy from then on. A node upgraded to callable since it settled keeps its callable proxy (see
			 * {@link UnifiedWrapper#___upgradeToCallableProxy}).
			 *
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * wrapper.___unsettleLazyProxy(); // in ___resetLazy
			 */
			___unsettleLazyProxy() {
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				const settled = internal.settledFrom;
				internal.settledFrom = null;
				if (settled === null) return;
				Objects.assign(settled.traps, settled.ownTraps);
				internal.settledBefore = {
					proxy: settled.settledProxy,
					traps: settled.settledTraps,
					own: { ...settled.settledTraps },
					target: WeakMapMethods.get(NODE_TARGETS, wrapper)
				};
				forwardHandlerTo(settled.settledTraps, () => internal.proxy, wrapper);
				internal.proxy = settled.proxy;
				if (settled.target !== undefined) WeakMapMethods.set(NODE_TARGETS, wrapper, settled.target);
				internal.proxyHandler = null;
				internal.proxyTraps = null;
				internal.lazyProxyHandler = settled.handler;
				internal.lazyProxyTraps = settled.traps;
				internal.isCallableLocked = settled.isCallableLocked;
				wrapper.___replaceInParent(settled.settledProxy, settled.proxy);
			}

			/**
			 * Put this wrapper's current proxy in `container[key]` where that slot still holds one of its earlier proxies.
			 *
			 * @description
			 * A node that loads while the build that made it still runs (a file+folder collision slot the build loads to settle
			 * its surface) is rebuilt on another proxy (see {@link UnifiedWrapper#___settleLazyProxy},
			 * {@link UnifiedWrapper#___upgradeToCallableProxy}) before its tree is the instance's api, so
			 * {@link UnifiedWrapper#___replaceInParent}, which walks from the api root, finds nothing to swap. The build calls
			 * this on the object it assigned the node to, so the node it hands on is the one eager builds. A slot that holds
			 * anything else, or an accessor, is left alone.
			 *
			 * @param {object} container - The object the node was assigned to: a raw object or a wrapper's proxy.
			 * @param {string} key - The node's key there.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * wrapper.___settleInHolder(targetApi, "math");
			 */
			___settleInHolder(container, key) {
				const current = this.____slothletInternal.proxy;
				const holder = resolveWrapper(container) ?? container;
				const descriptor = Reflect.getOwnPropertyDescriptor(holder, key);
				// The callers read this wrapper from the same slot before the load, so it holds one of its proxies as data; the
				// slot can still change while the node loads (code the load runs writes it).
				if (!descriptor || !("value" in descriptor) || resolveWrapper(descriptor.value) !== this) return;
				if (descriptor.value === current) return;
				Objects.defineProperty(holder, key, { __proto__: null, ...descriptor, value: current });
			}

			/**
			 * Swap the proxy the parent node holds for this wrapper at its apiPath (#533).
			 *
			 * @description
			 * Walks the live api tree from the root along `apiPath` through raw wrappers' own properties (no
			 * proxy traps, so nothing materializes) and replaces the child only where it is exactly `oldProxy`,
			 * keeping its property descriptor (children are defined configurable). `boundApi`/`self` forward to
			 * the same root, so one swap covers them. When the path no longer leads to `oldProxy` (the node was
			 * detached or replaced), nothing changes; the old proxy forwards to the new one regardless.
			 *
			 * @param {object} oldProxy - The proxy being replaced.
			 * @param {object} newProxy - Its replacement.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * wrapper.___replaceInParent(oldProxy, newProxy);
			 */
			___replaceInParent(oldProxy, newProxy) {
				const segments = splitText(String(this.____slothletInternal.apiPath), ".");
				const key = segments[segments.length - 1];
				let holder = null;
				let node = this.____slothlet.api;
				for (let ofIndex = 0, ofList = segments; ofIndex < ofList.length; ofIndex++) {
					const segment = ofList[ofIndex];
					// Raw wrappers hold their children as own data properties, so this read runs no trap.
					holder = resolveWrapper(node) ?? node;
					node = holder?.[segment];
				}
				if (node !== oldProxy) return;
				// A parent closed over the member — a frozen api (#1251) — cannot take the value: a non-configurable,
				// non-writable data property, or a non-configurable accessor, refuses the redefinition. The old proxy
				// already forwards to the new one (the settle's forwardHandlerTo runs before this), so the member's
				// reads, calls, keys and listings go to the settled node, and the holder keeps the placeholder it
				// was closed with — `typeof` stays the placeholder's, as the frozen-shell pin keeps it (a design 58
				// item, not this change's).
				const held = Reflect.getOwnPropertyDescriptor(holder, key);
				if (held && !held.configurable && (("value" in held && !held.writable) || !("value" in held))) return;
				Objects.defineProperty(holder, key, { __proto__: null, ...held, value: newProxy });
			}

			/**
			 * Set new implementation and adopt children.
			 * Delegates core impl work to ___applyNewImpl, then emits lifecycle events
			 * and updates materialization state.
			 *
			 * @param {*} newImpl - New implementation
			 * @param {string} [moduleID] - Optional moduleID for lifecycle event (for replacements)
			 * @param {boolean} [forceReuseChildren=false] - When true, always reuse existing child
			 *   wrappers and bypass collision-merged key guards. Use this for direct/explicit
			 *   ___setImpl calls where reference preservation is the intent. Do NOT set for
			 *   hot-reload paths (syncWrapper) where lazy refs should intentionally break.
			 * @param {boolean} [attributeChildren=false] - When true, the children this call adopts (new ones and
			 *   reused ones, all the way down) belong to `moduleID` rather than to this wrapper's own module. A
			 *   reload passes it when it rebuilds one module's contribution to a namespace that another module
			 *   created, so the rebuilt leaves stay attributed to the module that exports them (#525).
			 * @param {{after: number}|null} [handed=null] - The record of a value the api is handed (see `handedNow`): it is
			 *   written with the impl the node holds it as, before the children are adopted, so they take it. A set with none
			 *   ends the node's hold of a handed value (#1464).
			 * @private
			 */
			___setImpl(newImpl, moduleID = null, forceReuseChildren = false, attributeChildren = false, reload = false, handed = null) {
				// A run that started before this change reads the node as it was (see helpers/run-snapshot).
				snapshotBarrier(this);
				if ((wrapperDebugEnabled || this.____config?.debug?.wrapper) && this.____slothletInternal.apiPath === "string") {
					this.____slothlet.debug("wrapper", {
						key: "DEBUG_MODE_SETIMPL_CALLED",
						apiPath: this.____slothletInternal.apiPath,
						// The `{}` fallback is for a null or undefined value; the suite sets none on the string node with
						// debug.wrapper on (an eager reload to null doesn't come through here).
						/* v8 ignore next */
						newImplKeys: Objects.keys(newImpl || {})
					});
				}
				// A loaded node given a new value is another node: the refusals of changes made on the old one are not its own (#653).
				if (this.____slothletInternal.state.materialized && this.____slothletInternal.impl !== newImpl) {
					this.____slothletInternal.changeGeneration++;
					dropRefusedChanges(this);
					// The prototype the node took in place of its module value's goes with the value it replaces, as a reload
					// resets prototypes (#1136).
					this.____slothletInternal.runPrototype = undefined;
				}

				// The nodes the new impl builds register to the module it belongs to, through the same placing helper
				// every write uses (ApiManager#placeAs, #1736) — not a hand-rolled adoptOwner pair beside it.
				const apiManager = this.____slothlet.handlers?.apiManager ?? null;
				if (attributeChildren && moduleID && apiManager !== null)
					apiManager.placeAs(this, moduleID, () => this.___applyNewImpl(newImpl, forceReuseChildren, reload, handed));
				else this.___applyNewImpl(newImpl, forceReuseChildren, reload, handed);

				// Emit impl:changed event for lifecycle management
				if (newImpl && this.____slothlet.handlers?.lifecycle) {
					const wrapperMetadata = this.____slothlet.handlers.metadata.getSystemMetadata(this);
					// Use provided moduleID (for replacements) or extract from metadata. Every ___setImpl
					// caller now passes a string moduleID (or null) — the stale-signature caller that passed
					// the slothlet instance was fixed in #274 (a7a711f), so the former object-coercion guard
					// here is dead and was removed with it.
					const extractedModuleId = moduleID || wrapperMetadata?.baseModuleID || null;

					// INTERNAL impl:changed contribution event (#398) — see the impl:created emit above and
					// slothlet.mjs's ownership subscriber, which re-emits the public post-placement impl:changed
					// (wrapped callable, no raw impl) once the reassignment is placed. No raw `impl` here.
					this.____slothlet.handlers.lifecycle.emitInternal("impl:changed", {
						apiPath: this.____slothletInternal.apiPath,
						wrapper: Objects.freeze({ ____impl: this.____slothletInternal.impl }),
						____wrapperRef: this,
						source: "hot-reload",
						// The root's placement announces this member itself (see ApiManager#setOwnedProperty): the public
						// re-emit of this change is left to it.
						announced: this.____slothletInternal.announcedByPlacement === true,
						moduleID: extractedModuleId,
						filePath: wrapperMetadata?.filePath,
						exportPath: this.____slothletInternal.exportPath ?? null,
						memberExportPaths: this.____slothletInternal.memberExportPaths ?? null,
						sourceFolder: wrapperMetadata?.sourceFolder
					});
				}

				this.____slothletInternal.state.materialized = true;
				this.____slothletInternal.parked = null;
				this.____slothletInternal.state.inFlight = false;
				// Indexed at its file once the file is known, as an eager node is at its construction (#1182): a lazy
				// node is built before its file's value, so its construction built the proxy on the lazy handler,
				// which indexes nothing, and the load that made it could not be told what its code runs as.
				if (typeof this.____slothletInternal.filePath === "string" && WeakSetMethods.has(trustedRootOwn.genuineWrappers, this))
					registerLeafFile(this);
				// What the load found sets the kind of the module's own entry, once, when its push left it without one (#1464): a
				// lazy node has no kind until it loads, and the kind it has then stays with the entry.
				this.____slothlet.handlers?.ownership?.settleKind(
					this.____slothletInternal.apiPath,
					this.____slothletInternal.moduleID,
					closeKindOfInternal(this.____slothletInternal, this)
				);

				// Settle this wrapper's materialization count. Only a wrapper still counted as unloaded is
				// uncounted, so setting the impl of an eager-mode child or an already-loaded wrapper no longer
				// drives the count below zero (#588).
				this.___trackLazyLoad("loaded");
			}

			/**
			 * Reset wrapper to un-materialized lazy state with a fresh materialization function.
			 * Used during reload to restore lazy wrappers to their shell state instead of
			 * eagerly loading all implementations. Preserves proxy identity so existing
			 * references continue to work - next property access triggers materialization
			 * from the fresh materializeFunc (which reads updated source files from disk).
			 * @param {Function} newMaterializeFunc - Fresh materialization function from rebuild
			 * @param {Iterable<string>|null} [memberNames=null] - The rebuilt folder's entry names, replacing the
			 *   ones this wrapper was built with (#571): until the next load they decide which names are members,
			 *   and what the folder lists before it loads (#1248).
			 * @param {Map<string, {names: Set<string>, sole: string|null, self: boolean, folders: Map<string, object>}>|null} [entryFolders=null] -
			 *   The rebuilt folder's scanned folder entries, replacing the ones this wrapper was built with
			 *   (#1248): what a stand-in for a member of this folder lists while it has not loaded.
			 * @param {string|null} [soleEntry=null] - The file the rebuilt folder composes as its own module
			 *   (Rule 8, F05), replacing the one this wrapper was built with (#1248): the name the folder
			 *   does not list before it loads.
			 * @param {boolean} [selfFile=false] - Whether the rebuilt folder holds a self-named or `addapi` file,
			 *   replacing what this wrapper was built with (#1293): such a folder lists the function form it
			 *   stands in as before it loads.
			 * @param {boolean} [joinedFile=false] - Whether a file's exports join the rebuilt folder's own beside
			 *   what the scan lists (#2379), replacing what this wrapper was built with: a file named like the
			 *   folder beside it, or a generically named file that is the folder's only entry.
			 * @returns {void}
			 * @private
			 */
			___resetLazy(newMaterializeFunc, memberNames = null, entryFolders = null, soleEntry = null, selfFile = false, joinedFile = false) {
				// The node is about to be another; the refusals of changes made on the old one are not its own (#653).
				this.____slothletInternal.changeGeneration++;
				dropRefusedChanges(this);
				this.____slothlet.debug("wrapper", {
					key: "DEBUG_MODE_RESETLAZY_CALLED",
					apiPath: this.____slothletInternal.apiPath,
					hadImpl: this.____slothletInternal.impl !== null,
					hadChildren: filterList(Objects.keys(this), (k) => !isFrameworkReservedKey(k)).length
				});

				// What was written onto this node and the nodes below it at runtime stays, and is back once it loads again, as an
				// eager reload keeps it (#707).
				const keptWrites = this.___runtimeWrites();

				// Invalidate and clear all child wrappers. The names the fresh build scanned decide which children
				// it still serves: a child of theirs is re-pointed, one it lost keeps the removal semantics.
				const freshNames = memberNames ? setFromNames(memberNames) : null;
				const parked = (this.____slothletInternal.parked ??= new Map());
				// One noted by an earlier reset whose file is gone now is dropped, as a reload in between would have dropped it.
				if (freshNames !== null && soleEntry === null && selfFile !== true) {
					for (let index = 0, list = mapEntriesToArray(parked); index < list.length; index++)
						if (!SetMethods.has(freshNames, list[index][0])) MapMethods.delete(parked, list[index][0]);
				}
				this.____slothletInternal.resets = (this.____slothletInternal.resets ?? 0) + 1;
				// A node that keeps its object (frozen, sealed) holds the children it has: none of them is re-pointed.
				const selfKept = keepsItsObject(this);
				for (let ofIndex = 0, ofList = Reflect.ownKeys(this); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					// A reserved name among the wrapper's own keys is framework state, not a member, and is left alone. The suite
					// resets no wrapper holding one.
					/* v8 ignore if */
					if (isFrameworkReservedKey(key)) {
						continue;
					}
					const assigned = this.___isUserAssignedKey(key);
					// Read off the descriptor: a member defined as an accessor runs the writer's code when it is read (#1256).
					const descriptor = Objects.getOwnPropertyDescriptor(this, key);
					const child = descriptor !== undefined && "value" in descriptor ? descriptor.value : undefined;
					const childRaw = resolveWrapper(child);
					// A node written here at runtime is kept as it is, to go back once this node loads again.
					if (childRaw && !assigned) {
						// A child the fresh build still scans (#1302) is re-pointed, not invalidated: its epoch
						// drops below every live one, so its traps forward to the node at its path in the live
						// tree — the way a restart()'s held references follow the successor (#504), one wrapper
						// per path. One whose name the fresh build no longer scans keeps the removal semantics:
						// invalidated, dead, as api.remove() leaves it. The negative epoch is the state a node a
						// restart replaced is read in (see isRestartReplaced's epoch guard).
						// A folder that composes one file, before and now, has that file's exports for children, which no scan names.
						const held = this.____slothletInternal;
						const composed = (soleEntry !== null || selfFile === true) && (held.soleEntry != null || held.selfFile === true);
						if (freshNames !== null && (composed || SetMethods.has(freshNames, key)) && !selfKept && !keepsItsObject(child, childRaw)) {
							// One still loading follows its path once its load ends, as before: it is not taken again.
							if (childRaw.____slothletInternal.state.inFlight !== true) MapMethods.set(parked, key, new WeakRef(childRaw));
							repointTree(childRaw, child);
						} else {
							// The nodes below it stop counting too: invalidating the top clears them without a word.
							discardLazyTree(childRaw);
							childRaw.___invalidate();
						}
					}
					// Adoption defines every child configurable. One that isn't is left in place rather than throwing; the suite
					// resets no node holding one.
					/* v8 ignore else */
					if (descriptor?.configurable) {
						delete this[key];
					}
				}

				// Clear implementation and reset state
				this.____slothletInternal.impl = null;
				this.____slothletInternal.adoptedCallableFrom = null;
				this.____slothletInternal.nullish = null;
				this.____slothletInternal.invalid = false;
				this.____slothletInternal.state.materialized = false;
				this.____slothletInternal.state.inFlight = false;
				// Unloaded again, so it takes an unloaded lazy node's form again (#811).
				this.___unsettleLazyProxy();
				// Unloaded again, so it counts as unloaded again until it next loads (#588).
				this.___trackLazyLoad("rearm");

				// Clear materialization promise so next access starts fresh
				this.____slothletInternal.materializationPromise = null;

				// Swap in the fresh materialization function
				this.____slothletInternal.materializeFunc = newMaterializeFunc;
				this.____slothletInternal.memberNames = memberNames ? setFromNames(memberNames) : null;
				this.____slothletInternal.entryFolders = entryFolders ?? null;
				this.____slothletInternal.soleEntry = soleEntry ?? null;
				this.____slothletInternal.selfFile = selfFile === true;
				this.____slothletInternal.joinedFile = joinedFile === true;
				this.____slothletInternal.userAssignedKeys = null;
				// The notes of members a queued removal came before go with the queue they answered (#1249 review).
				this.____slothletInternal.writtenAfterDelete = null;
				this.____slothletInternal.runtimeKeys = null;
				this.____slothletInternal.runtimeBuilt = null;
				// The prototype the node took in place of its module value's goes with the node it replaces, as a reload
				// resets prototypes (#1136).
				this.____slothletInternal.runPrototype = undefined;
				this.____slothletInternal.keptWrites = keptWrites;

				// Clear waiting proxy caches - stale references from previous materialization.
				// Unreachable else: the constructor sets waitingProxyCache to a Map and nothing reassigns it. Kept as a guard.
				/* v8 ignore else */
				if (this.____slothletInternal.waitingProxyCache) {
					MapMethods.clear(this.____slothletInternal.waitingProxyCache);
				}
				// WeakMap has no clear(); replace with a fresh instance so any inner Maps held
				// by GC-reachable context objects are dropped along with their cached proxies.
				this.____slothletInternal.waitingProxyCacheByContext = new WeakMap();

				this.____slothlet.debug("wrapper", {
					key: "DEBUG_MODE_RESETLAZY_COMPLETE",
					apiPath: this.____slothletInternal.apiPath
				});
			}

			/**
			 * Trigger materialization (lazy mode only)
			 * @returns {Promise<void>}
			 * @private
			 *
			 * @description
			 * An instance that has shut down starts no file: the load starts and fails at once with INSTANCE_SHUT_DOWN, as a file
			 * that throws on import fails, so every caller is answered the way it answers a failed load (#2351). That rejection is
			 * marked handled here: a start nobody waits on reports nothing, and whoever awaits it still gets it.
			 */
			___materialize() {
				const load = this.___loadNode();
				if (this.____slothletInternal.state.inFlight && this.____slothlet._loadsRefused() === true) ownThen(load, undefined, () => {});
				return load;
			}

			/**
			 * The load {@link UnifiedWrapper#___materialize} hands out.
			 * @returns {Promise<void>}
			 * @private
			 */
			async ___loadNode() {
				// If already materialized, return immediately
				if (this.____slothletInternal.state.materialized) {
					return;
				}

				// If wrapper has been invalidated (e.g., parent module removed via api.remove()),
				// skip materialization to avoid registering stale ownership entries.
				if (this.____slothletInternal.invalid) {
					return;
				}

				// If materialization is already in progress, return the existing promise
				// This allows multiple callers to await the same materialization without polling
				if (this.____slothletInternal.materializationPromise) {
					this.____slothlet.debug("wrapper", {
						key: "DEBUG_MODE_MATERIALIZE_AWAIT",
						apiPath: this.____slothletInternal.apiPath
					});
					return this.____slothletInternal.materializationPromise;
				}

				// An instance that has shut down starts no load: the file would import and run its top level on an instance that
				// is gone. A restart or a reload that brings the instance back loads again (#2351).
				const refused = this.____slothlet._loadsRefused() === true;

				if ((wrapperDebugEnabled || this.____config?.debug?.wrapper) && this.____slothletInternal.apiPath === "string") {
					this.____slothlet.debug("wrapper", {
						key: "DEBUG_MODE_MATERIALIZE_START",
						apiPath: this.____slothletInternal.apiPath
					});
				}

				// Create and store the materialization promise
				// The load runs apart from the flow of whichever call asked for it, as an eager tree's build runs before any call:
				// the module's top level, and its exports' getters and Proxy traps as slothlet reads them, are the module's own code,
				// never run inside that call (#726). Under the async runtime the caller's flow would otherwise carry into the load.
				const run = async () => {
					this.____slothletInternal.state.inFlight = true;
					// The node this load is for: a reload that replaces it while it loads moves the generation on (#653).
					const changeGeneration = this.____slothletInternal.changeGeneration;
					// A reset while it loads makes this load another's: it applies nothing, and its awaiters take the next one (#1693).
					const resets = this.____slothletInternal.resets;
					const superseded = () => this.____slothletInternal.resets !== resets;
					// The instance's own note of the load, which a reset of this node does not drop (#2261). Made last before the
					// try, so nothing can throw between the note and the finally that ends it.
					const loadEnded = this.____slothlet._loadStarted?.();

					try {
						if (refused) {
							// One turn first, so the promise is on the node before the load's end takes it off.
							await undefined;
							throw this.____slothlet._loadRefusal();
						}
						if (this.____slothletInternal.materializeFunc) {
							if ((wrapperDebugEnabled || this.____config?.debug?.wrapper) && this.____slothletInternal.apiPath === "string") {
								this.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_MATERIALIZE_CALLING_FUNC",
									apiPath: this.____slothletInternal.apiPath
								});
							}
							// POC pattern: materializeFunc can set implementation synchronously via setter
							// This matches v2 behavior where 'materialized' variable is set immediately
							const lazy_setImpl = (value) => {
								// A caller can ___invalidate() this wrapper AFTER materialization already
								// started (e.g. loader.materialize: true kicked it off before a collision
								// decision rejected the candidate) — the guard at this method's own top only
								// catches invalidation BEFORE materialization starts, not while it's in flight.
								// Re-checking here stops a rejected candidate's materializeFunc from applying
								// its result at all, even when it calls this setter synchronously (#372 review).
								if (this.____slothletInternal.invalid || superseded()) {
									UnifiedWrapper._uncountUnappliedImpl(value);
									return false;
								}
								this.___applyNewImpl(value);
								return true;
							};
							// The wrapper itself goes along: a reload hands this materializer to an existing wrapper, so the
							// one that runs it is not always the one it was built for.
							const result = await this.____slothletInternal.materializeFunc(lazy_setImpl, this);

							// Same in-flight invalidation as lazy_setImpl above — re-check after the await in
							// case invalidation happened while materializeFunc was running (#372 review).
							if (this.____slothletInternal.invalid || superseded()) {
								UnifiedWrapper._uncountUnappliedImpl(result);
								return superseded() ? this.___materialize() : undefined;
							}

							// If materializeFunc didn't call setter, set ____impl from return value
							if (!this.____slothletInternal.impl) {
								this.___applyNewImpl(result);
							}

							this.____slothletInternal.state.materialized = true;
							// What the load did not take stays off the tree: it follows its path (#1446).
							this.____slothletInternal.parked = null;
							// The value a lazy node loads is its module's contribution at this path, as the value an eager node is
							// built with is (#754): a callable folder's own function joins the routines that name it. Eager reports
							// it through the construction's impl:created; a lazy construction had no value yet.
							this.___reportLoadedContribution();
							// Indexed at its file once the file is known, as an eager node is at its construction (#1182): a lazy
							// node is built before its file's value, so its construction built the proxy on the lazy handler,
							// which indexes nothing, and the load that made it could not be told what its code runs as.
							if (typeof this.____slothletInternal.filePath === "string" && WeakSetMethods.has(trustedRootOwn.genuineWrappers, this))
								registerLeafFile(this);
							// What the load found sets the kind of the module's own entry, once, as the synchronous load does (#1464).
							this.____slothlet.handlers?.ownership?.settleKind(
								this.____slothletInternal.apiPath,
								this.____slothletInternal.moduleID,
								closeKindOfInternal(this.____slothletInternal, this)
							);
							// A module whose value is null loads as null; ___applyNewImpl() leaves null alone because a node
							// being cleared passes through it too.
							// So does one whose value is undefined, and its read answers that null or undefined, as the plain
							// module's `default` does (#792).
							if ((result === null || result === undefined) && (this.____slothletInternal.impl ?? null) === null) {
								if (this.____slothletInternal.lazyProxyTraps) this.___settleLazyProxy();
								this.____slothletInternal.nullish = { value: result };
							}

							// What a reload kept from the node this one was before it (#707).
							const keptWrites = this.____slothletInternal.keptWrites ?? null;
							this.____slothletInternal.keptWrites = null;
							this.___keepRuntimeWrites(keptWrites);
							// Notify Slothlet that this lazy wrapper has materialized (counted once, #588).
							this.___trackLazyLoad("loaded");
							// A run open now reads the node as it loaded: saved before the changes made through stand-ins for it are made.
							if (anyRunOpen()) checkpointLoaded(this);
							// Changes made through stand-ins for it while it loaded, now that it has (#653).
							replayStandInChanges(this, changeGeneration);
							if ((wrapperDebugEnabled || this.____config?.debug?.wrapper) && this.____slothletInternal.apiPath === "string") {
								this.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_MATERIALIZE_COMPLETE",
									apiPath: this.____slothletInternal.apiPath,
									resultType: typeof result,
									resultKeys: Objects.keys(result || {})
								});
							}
						}
					} catch (error) {
						if (superseded() && !this.____slothletInternal.invalid) return this.___materialize();
						if ((wrapperDebugEnabled || this.____config?.debug?.wrapper) && this.____slothletInternal.apiPath === "string") {
							this.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_MATERIALIZE_ERROR",
								apiPath: this.____slothletInternal.apiPath,
								error: error.message
							});
						}
						// A failed load settles its place in the materialization count and surfaces the error (#1563): the
						// wrapper is waited on no more, so wait() completes, completion is announced, and the failure is
						// reported where every other load problem is. The node stays unmaterialized until it loads again.
						// A refusal is no load: a shut-down instance starts nothing and reports nothing (#2351), and a
						// throw past the node's own materialization is no failure of the node's load.
						if (
							refused !== true &&
							this.____slothletInternal.state.materialized !== true &&
							this.____slothlet._isLoadRefusal?.(error) !== true
						) {
							this.___trackLazyLoad("failed");
							new this.____SlothletWarning(
								"WARNING_LAZY_LOAD_FAILED",
								{
									path: filterList(splitText(String(this.____slothletInternal.apiPath ?? ""), "."), (segment) => segment !== ""),
									error: error?.message ?? String(error)
								},
								{ cause: error }
							);
						}
						throw error;
					} finally {
						loadEnded?.();
						// Changes queued for a node that did not load are dropped with it: what failed the load fails the awaits (#653).
						if (!this.____slothletInternal.state.materialized && !superseded()) {
							this.____slothletInternal.pendingChanges = null;
							WeakMapMethods.get(PENDING_CHANGES, this.____slothlet) == null
								? undefined
								: SetMethods.delete(WeakMapMethods.get(PENDING_CHANGES, this.____slothlet), this);
						}
						// A re-point waiting for this load is spent whether the load ended or failed (#1486): after a failed load it runs with
						// nothing to carry, so a reference held to the node still follows the node now at its path.
						const waitingRepoint = this.____slothletInternal.repointAfterLoad ?? null;
						this.____slothletInternal.repointAfterLoad = null;
						// Off the deferral registry either way: the load ended (the re-point runs or was already retired by the
						// removal sweep) or it failed.
						const deferred = this.____slothlet._deferredRepoints;
						if (deferred !== undefined) SetMethods.delete(deferred, this);
						// CRITICAL: Always clear inFlight flag and promise reference, before anything that can throw runs
						if (!superseded()) {
							this.____slothletInternal.state.inFlight = false;
							this.____slothletInternal.materializationPromise = null;
						}
						// A reload that replaced this node while it loaded re-points it now that its changes have replayed and the flags are
						// clear (#1486). After a failed load it runs with nothing to carry. A failure of the re-point is reported, not thrown:
						// the load itself ended.
						if (waitingRepoint !== null) {
							try {
								waitingRepoint(this.____slothletInternal.state.materialized === true);
							} catch (error) {
								new this.____SlothletWarning(
									"WARNING_LAZY_REPOINT_FAILED",
									{ path: filterList(splitText(String(this.____slothletInternal.apiPath ?? ""), "."), (segment) => segment !== "") },
									{ cause: error }
								);
							}
						}
					}
				};
				// A refused load runs no module code, and the flows a load runs apart from went with the instance.
				this.____slothletInternal.materializationPromise = refused ? run() : loadApart(this.____slothlet, run, this);

				// Return the promise so the caller can await it
				return this.____slothletInternal.materializationPromise;
			}

			/**
			 * Hand the value a lazy node just loaded to the routine manager as its module's contribution at this
			 * path (#754). An eager node's value reaches it through the construction's internal `impl:created`;
			 * a lazy node is built with no value, so its own function (a callable folder's `default`) would never
			 * join a routine that names its path. Only the routine manager is told: ownership and metadata already
			 * hold this node from its construction, and the public `impl:created` for it has already fired.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * this.___reportLoadedContribution();
			 */
			___reportLoadedContribution() {
				const internal = this.____slothletInternal;
				const routineManager = this.____slothlet.handlers?.routineManager;
				if (!internal.filePath || !routineManager) return;
				routineManager.onImplCreated({
					apiPath: internal.apiPath,
					wrapper: Objects.freeze({ ____impl: internal.impl }),
					____wrapperRef: this,
					source: "lazy-materialization",
					moduleID: internal.moduleID,
					filePath: internal.filePath,
					exportPath: internal.exportPath ?? null,
					memberExportPaths: internal.memberExportPaths ?? null,
					sourceFolder: internal.sourceFolder
				});
			}

			/**
			 * Retire the lazy wrappers inside a materialization result that is dropped because its wrapper
			 * was invalidated while loading (#588). The result's unloaded lazy children were counted when they
			 * were built and are now unreachable, so they would otherwise keep `remaining` above 0 forever.
			 * Each is invalidated, not only uncounted: one already loading in the background would otherwise
			 * finish and count lazy descendants of its own that nothing can reach. One that already loaded holds
			 * its own lazy children, which are unreachable too, so the wrappers it holds are retired with it
			 * (#585 review).
			 * @param {unknown} impl - The dropped materialization result.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * UnifiedWrapper._uncountUnappliedImpl(result);
			 */
			static _uncountUnappliedImpl(impl) {
				if (!impl || (typeof impl !== "object" && typeof impl !== "function")) return;
				const seen = new Set();
				const direct = resolveWrapper(impl);
				if (direct) {
					UnifiedWrapper._invalidateTree(direct, seen);
					return;
				}
				for (let ofIndex = 0, ofList = Objects.keys(impl); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					const descriptor = Objects.getOwnPropertyDescriptor(impl, key);
					const child = descriptor && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
					if (child) UnifiedWrapper._invalidateTree(child, seen);
				}
			}

			/**
			 * Invalidate a wrapper and every wrapper it holds as a member, children first, since invalidating a
			 * wrapper removes its members (#585 review).
			 * @param {UnifiedWrapper} wrapper - The wrapper to retire.
			 * @param {Set<UnifiedWrapper>} seen - Wrappers already visited, so a cycle is walked once.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * UnifiedWrapper._invalidateTree(wrapper, new Set());
			 */
			static _invalidateTree(wrapper, seen) {
				if (SetMethods.has(seen, wrapper)) return;
				SetMethods.add(seen, wrapper);
				for (let ofIndex = 0, ofList = Objects.keys(wrapper); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
					const child = descriptor && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
					if (child) UnifiedWrapper._invalidateTree(child, seen);
				}
				wrapper.___invalidate();
			}

			/**
			 * Keep the instance's lazy materialization count in step with this wrapper (#588). The wrapper
			 * records whether it is counted as unloaded (`pending`), counted and loaded (`settled`), or never
			 * counted, so each wrapper moves the count exactly once per transition no matter which path loads,
			 * re-arms or discards it. A wrapper from a tree a restart or a full reload replaced leaves the new tree's count alone.
			 * A member a forced replace hides from the api is `parked`: nothing can reach it to load it, so it is
			 * not counted until it is put back (`unpark`), and loading or re-arming it meanwhile leaves it parked.
			 * One hidden after it loaded is `parked-loaded`: out of the total while hidden, and back in it, loaded,
			 * once put back.
			 * A load that failed is `failed` (#1563): out of the wait — completion is about what can still load —
			 * while it stays in the total, and a later load through a caller settles it without moving the count.
			 * @param {"register"|"loaded"|"rearm"|"discard"|"park"|"unpark"|"failed"} event - What happened to the wrapper.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * wrapper.___trackLazyLoad("loaded");
			 */
			___trackLazyLoad(event) {
				const internal = this.____slothletInternal;
				const slothlet = this.____slothlet;
				// A node a reload re-pointed never loads again (#1302): nothing of a load is tracked for it.
				if (internal.repointed === true) return;
				if (internal.epoch !== (slothlet._buildEpoch ?? 0) || internal.lazyTally !== slothlet._lazyTally) return;
				const tracked = internal.lazyCount;
				if (event === "register") {
					// Called once, from the constructor of a lazy wrapper.
					internal.lazyCount = "pending";
					slothlet._registerLazyWrapper();
				} else if (event === "park") {
					// One that already loaded leaves the total too while hidden, and comes back loaded (#585 review).
					if (tracked === "settled") {
						internal.lazyCount = "parked-loaded";
						slothlet._onLoadedLazyWrapperParked();
						return;
					}
					if (tracked !== "pending") return;
					internal.lazyCount = "parked";
					slothlet._onLazyWrapperDiscarded();
				} else if (event === "unpark") {
					if (tracked === "parked-loaded") {
						internal.lazyCount = "settled";
						slothlet._registerLoadedLazyWrapper();
						return;
					}
					if (tracked !== "parked") return;
					// One loaded while hidden (through a reference held from before) counts again as already loaded:
					// it is back in the total without being waited on (#585 review).
					if (internal.state.materialized) {
						internal.lazyCount = "settled";
						slothlet._registerLoadedLazyWrapper();
					} else {
						internal.lazyCount = "pending";
						slothlet._registerLazyWrapper();
					}
				} else if (event === "loaded") {
					// A hidden wrapper loaded through a reference held from before stays parked, and so does every
					// wrapper it made in loading: they are off the api surface too (#585 review).
					if (tracked === "parked") this.___parkChildren();
					// One that failed before loads again through a caller: it left the wait at its failure (#1563),
					// so loading it now settles it without moving the count.
					if (tracked === "failed") {
						internal.lazyCount = "settled";
						return;
					}
					if (tracked !== "pending") return;
					internal.lazyCount = "settled";
					slothlet._onWrapperMaterialized();
				} else if (event === "rearm") {
					// Hidden and re-armed, it is hidden and unloaded: parked, still out of the count.
					if (tracked === "parked-loaded") {
						internal.lazyCount = "parked";
						return;
					}
					if (tracked === "pending" || tracked === "parked") return;
					internal.lazyCount = "pending";
					// A failed one is out of the wait already, still in the total (#1563): re-arming it waits on it
					// again, so only the wait count comes back.
					if (tracked === "settled" || tracked === "failed") slothlet._onLazyWrapperRearmed();
					else slothlet._registerLazyWrapper();
				} else if (event === "discard") {
					// A hidden wrapper is already out of the count.
					if (tracked === "parked-loaded") {
						internal.lazyCount = undefined;
						return;
					}
					// A failed one left the wait at its failure (#1563): only the total gives it up.
					if (tracked === "failed") {
						internal.lazyCount = undefined;
						slothlet._onLoadedLazyWrapperParked();
						return;
					}
					if (tracked !== "pending") return;
					internal.lazyCount = undefined;
					slothlet._onLazyWrapperDiscarded();
				} else if (event === "failed") {
					// A load that failed settles its place in the count (#1563): out of the wait, still in the total.
					// The node stays on the api and can load again through a caller.
					if (tracked !== "pending") return;
					internal.lazyCount = "failed";
					slothlet._onLazyWrapperLoadFailed();
				}
			}

			/**
			 * Park the wrappers this parked wrapper holds as members, and theirs, so a hidden subtree's
			 * wrappers made after it was hidden are left out of the materialization count too (#585 review).
			 * Putting the member back unparks the whole subtree.
			 * @param {Set<object>} [seen] - Wrappers already visited.
			 * @returns {void}
			 * @private
			 *
			 * @example
			 * if (internal.lazyCount === "parked") wrapper.___parkChildren();
			 */
			___parkChildren(seen = setFrom([this])) {
				for (let ofIndex = 0, ofList = Objects.keys(this); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					const descriptor = Objects.getOwnPropertyDescriptor(this, key);
					const child = descriptor && "value" in descriptor ? resolveWrapper(descriptor.value) : null;
					if (!child || SetMethods.has(seen, child)) continue;
					SetMethods.add(seen, child);
					child.___trackLazyLoad("park");
					child.___parkChildren(seen);
				}
			}

			/**
			 * The nodes a reload took off this one and no load has answered for: its former children, of this tree again, and what was
			 * written on it. A removal takes them with it, as it takes an eager node's (#1446).
			 * @returns {Array<object>} The raw wrappers.
			 * @private
			 */
			___takeParked() {
				const list = [];
				const { parked, keptWrites } = this.____slothletInternal;
				for (let index = 0, held = parked != null ? mapEntriesToArray(parked) : []; index < held.length; index++) {
					const node = WeakRefMethods.deref(held[index][1]);
					if (node !== undefined) listPush(list, takeBack(node, this));
				}
				for (let index = 0, held = keptWrites?.own != null ? mapEntriesToArray(keptWrites.own) : []; index < held.length; index++) {
					const node = resolveWrapper(held[index][1]?.value);
					if (node !== null) listPush(list, node);
				}
				this.____slothletInternal.parked = null;
				return list;
			}

			/**
			 * @private
			 * @returns {void}
			 *
			 * @description
			 * Invalidates this wrapper when its parent removes the API path.
			 *
			 * @param {boolean} [keepContent=false] - Keep what the wrapper holds: a reference kept to a node a
			 *   delete or a removal took off the tree answers through the wrapper under the read gate (the user
			 *   ruling of 2026-12-28), so the retirement keeps the impl and the child members and drops only the
			 *   standing the node had. Everything else that invalidates a wrapper — a rejected candidate, a
			 *   replaced child, a torn-down tree — keeps dropping the content.
			 * @example
			 * wrapper.___invalidate();
			 */
			___invalidate(keepContent = false) {
				// The module-object records the wrapper filled go with it (#1041): they are keyed by the module's own
				// object, which the ESM loader keeps for the process, and would hold the discarded node — and the tree
				// it still holds — reachable for the instance's whole life.
				releaseModuleObjectNodes(this);
				// The file index's references to it go with it too (#1236): a node taken off the tree has no standing
				// while the permission system is on, and leaving its references indexed made every query at its file
				// scan them — a reload's replaced nodes grew the pass by the reload. With the permission system off
				// the references stay: a removed node keeps answering as plain JavaScript does (#726).
				releaseLeafFileRefs(this);
				// A discarded wrapper never loads, so it stops counting toward the materialization total (#588).
				this.___trackLazyLoad("discard");
				// Nor takes the changes queued for it, and the refusals of those made on it go with it (#653).
				this.____slothletInternal.pendingChanges = null;
				WeakMapMethods.get(PENDING_CHANGES, this.____slothlet) == null
					? undefined
					: SetMethods.delete(WeakMapMethods.get(PENDING_CHANGES, this.____slothlet), this);
				this.____slothletInternal.changeGeneration++;
				dropRefusedChanges(this);
				this.____slothletInternal.invalid = true;
				if (!keepContent) {
					this.____slothletInternal.impl = null;
					this.____slothletInternal.adoptedCallableFrom = null;
					this.____slothletInternal.nullish = null;
					// Clear all child properties from wrapper (filter internals)
					for (let ofIndex = 0, ofList = Reflect.ownKeys(this); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						// A reserved name among the wrapper's own keys is framework state, not a member, and is left alone.
						if (isFrameworkReservedKey(key)) {
							continue;
						}
						dropMember(this, key);
					}
				}
			}

			/**
			 * Whether the value at `key` on this wrapper was assigned by the user rather than adopted from a
			 * module's impl (#543).
			 * @param {string} key - Own child key.
			 * @returns {boolean} True for a key assigned through the proxy outside a build (any value kind), or
			 *   holding a wrap-on-set `userAssigned` wrapper.
			 * @private
			 */
			___isUserAssignedKey(key) {
				if (
					this.____slothletInternal.userAssignedKeys == null ? undefined : SetMethods.has(this.____slothletInternal.userAssignedKeys, key)
				)
					return true;
				// Told from the member's description: an accessor adopted from the module is never run to ask (#1469).
				const held = Reflect.getOwnPropertyDescriptor(this, key);
				return held !== undefined && "value" in held && resolveWrapper(held.value)?.____slothletInternal?.userAssigned === true;
			}

			/**
			 * The members written onto this node and the nodes below it at runtime, for a reload to keep (#707): each
			 * assigned member's descriptor by key, and the same for each node below by its key. A lazy node that has not
			 * loaded since the last reload still holds what that reload kept for it, which is included. Each other member
			 * code changed at runtime (#1132) is in `changed`, as the node holds it now: its descriptor, or null for one it
			 * no longer holds (a deletion). An array node's elements and `length` are read off its array. The assigned
			 * members that stand after every member of the module's are in `after` (#1257): a write made after a deletion,
			 * or one beside the module's members, lists last, and the reload puts it back there, not at the place the
			 * module gives a member by its name.
			 * @param {Set<object>} [seen] - Wrappers already walked.
			 * @returns {{own: Map<string|symbol, PropertyDescriptor>, changed: Map<string|symbol, PropertyDescriptor|null>,
			 *   children: Map<string|symbol, object>, after: Set<string|symbol>}|null} The members, or null when there are none.
			 * @private
			 */
			___runtimeWrites(seen = new Set()) {
				if (SetMethods.has(seen, this)) return null;
				SetMethods.add(seen, this);
				const kept = this.____slothletInternal.keptWrites ?? null;
				const own = new Map();
				const changed = new Map();
				const children = new Map();
				const after = kept !== null ? setFrom(setToArray(kept.after)) : new Set();
				if (kept !== null) {
					for (let index = 0, list = mapEntriesToArray(kept.own); index < list.length; index++)
						MapMethods.set(own, list[index][0], list[index][1]);
					for (let index = 0, list = kept.changed ? mapEntriesToArray(kept.changed) : []; index < list.length; index++)
						MapMethods.set(changed, list[index][0], list[index][1]);
					for (let index = 0, list = mapEntriesToArray(kept.children); index < list.length; index++)
						MapMethods.set(children, list[index][0], list[index][1]);
				}
				for (let index = 0, keys = Reflect.ownKeys(this); index < keys.length; index++) {
					const key = keys[index];
					if (isFrameworkReservedKey(key)) continue;
					const descriptor = Reflect.getOwnPropertyDescriptor(this, key);
					const value = "value" in descriptor ? descriptor.value : undefined;
					const child = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
					// A module's node placed here (an api.add() mount below this node) is the module's, which the reload builds again
					// from its file: only what was written into it is kept.
					const moduleNode =
						child !== null && child.____slothletInternal.userAssigned !== true && child.____slothletInternal.moduleID != null;
					// Read off the descriptor, not through the member: walking the tree runs no accessor, which is module code.
					const assigned =
						child?.____slothletInternal.userAssigned === true ||
						(this.____slothletInternal.userAssignedKeys != null && SetMethods.has(this.____slothletInternal.userAssignedKeys, key));
					if (!moduleNode && assigned) {
						MapMethods.set(own, key, descriptor);
						MapMethods.delete(changed, key);
						MapMethods.delete(children, key);
						continue;
					}
					if (child === null || child.____slothlet !== this.____slothlet) continue;
					const below = child.___runtimeWrites(seen);
					if (below !== null) MapMethods.set(children, key, below);
				}
				// The assigned members standing after every member of the module's (#1257). A loaded node holds them as the
				// run of assigned members its listing ends with — strings and symbols each, as the language lists them —
				// where a write after a deletion, or beside the module's members, put them. A node that has not loaded holds
				// none of the module's members yet: its writes made after a deletion are the noted ones, and one beside the
				// module's members is put after them by the load, which defines it last.
				if (this.____slothletInternal.mode !== "lazy" || this.____slothletInternal.state.materialized) {
					const ownKeys = filterList(Reflect.ownKeys(this), (key) => !isFrameworkReservedKey(key));
					const runs = [filterList(ownKeys, (key) => typeof key === "string"), filterList(ownKeys, (key) => typeof key === "symbol")];
					for (let runIndex = 0; runIndex < runs.length; runIndex++) {
						const keys = runs[runIndex];
						for (let index = keys.length - 1; index >= 0 && MapMethods.has(own, keys[index]); index--) SetMethods.add(after, keys[index]);
					}
				} else if (this.____slothletInternal.writtenAfterDelete != null) {
					for (let index = 0, keys = setToArray(this.____slothletInternal.writtenAfterDelete); index < keys.length; index++)
						if (MapMethods.has(own, keys[index])) SetMethods.add(after, keys[index]);
				}
				const runtimeKeys = this.____slothletInternal.runtimeKeys;
				const runtimeBuilt = this.____slothletInternal.runtimeBuilt;
				for (let index = 0, keys = ["name", "length"]; index < keys.length; index++) {
					// A change to the function's own `name` or `length` is the function's, not a member's: the reloaded one has its own.
					if (runtimeBuilt == null || !isBuiltinOf(this.____slothletInternal.impl, keys[index], MapMethods.get(runtimeBuilt, keys[index])))
						continue;
					unnoteRuntimeChange(this, keys[index]);
					if (this.____slothletInternal.userAssignedKeys != null)
						SetMethods.delete(this.____slothletInternal.userAssignedKeys, keys[index]);
					MapMethods.delete(own, keys[index]);
					MapMethods.delete(changed, keys[index]);
				}
				for (let index = 0, keys = runtimeKeys ? setToArray(runtimeKeys) : []; index < keys.length; index++) {
					const key = keys[index];
					if (MapMethods.has(own, key)) continue;
					const member = this.___runtimeMember(key);
					// A member back at the state the node was built with is no change to keep (#1132): the file's new value
					// wins. A write that bypassed the noting (the framework's own, a run's) can leave one behind.
					if (member !== undefined && this.___backAsBuilt(key, member)) {
						unnoteRuntimeChange(this, key);
						MapMethods.delete(changed, key);
						continue;
					}
					if (member === undefined) MapMethods.delete(changed, key);
					else MapMethods.set(changed, key, member);
				}
				return own.size === 0 && changed.size === 0 && children.size === 0 ? null : { own, changed, children, after };
			}

			/**
			 * Whether a noted member is again in the state the node was built with.
			 * @param {string|symbol} key - The member.
			 * @param {PropertyDescriptor|null} member - What the node keeps for it (see `___runtimeMember`).
			 * @returns {boolean} True when nothing of the change is left.
			 * @private
			 */
			___backAsBuilt(key, member) {
				const built = this.____slothletInternal.runtimeBuilt;
				if (built == null || !MapMethods.has(built, key)) return false;
				return member === null ? MapMethods.get(built, key) === undefined : memberUnchanged(MapMethods.get(built, key), member);
			}

			/**
			 * Whether code's write or delete of a member stands on this node now, as a reload would keep it.
			 * @param {string|symbol} key - The member.
			 * @returns {boolean} True for a member code wrote or deleted that is not back as it was built.
			 * @private
			 */
			___changedByCode(key) {
				const noted = this.____slothletInternal.runtimeKeys;
				if (noted == null || !SetMethods.has(noted, key)) return false;
				const member = this.___runtimeMember(key);
				return member !== undefined && !this.___backAsBuilt(key, member);
			}

			/**
			 * A member code changed at runtime, as the node holds it now, for a reload to keep (#1132): its descriptor, null
			 * when the node no longer holds it, or undefined when there is nothing to keep for it here. An array node's
			 * element or `length` is its array's. A node below (a module's) carries its own writes. An accessor definition
			 * code made at runtime is kept as the node holds it — its `get` and `set`, `enumerable` and `configurable`
			 * (#1385); an accessor the module's file has is noted and unnoted at the capture, never kept, so only a runtime definition
			 * reaches here as one. A member the module's value holds is left to the module.
			 * @param {string|symbol} key - The member.
			 * @returns {PropertyDescriptor|null|undefined} What to keep.
			 * @private
			 */
			___runtimeMember(key) {
				// A member a node of a run's tree removed from the live value it fronts reads as absent on the node (#1136):
				// the value keeps it, which the node answers as without, so the reload keeps it gone.
				if (runTreeHides(this, key)) return null;
				const impl = this.____slothletInternal.impl;
				const array = Arrays.isArray(impl) ? (isCompositionLayer(impl) ? layerUnderlying(impl) : impl) : null;
				if (array !== null && (key === "length" || isPosition(key))) return Reflect.getOwnPropertyDescriptor(array, key) ?? null;
				const descriptor = Reflect.getOwnPropertyDescriptor(this, key);
				if (descriptor !== undefined) {
					// An accessor definition stands as a value definition does: noted when code made it at runtime, kept with
					// the functions it was made with (#1385).
					if (!("value" in descriptor)) return descriptor;
					const value = descriptor.value;
					const child = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
					if (child !== null && child.____slothlet === this.____slothlet && child.____slothletInternal.userAssigned !== true)
						return undefined;
					return descriptor;
				}
				const holdsIt =
					impl !== null &&
					(typeof impl === "object" || typeof impl === "function") &&
					!util.types.isProxy(impl) &&
					Objects.hasOwn(impl, key);
				return holdsIt ? undefined : null;
			}

			/**
			 * Put the members in the order given, when they do not stand in it already. A member can only move to the end, and
			 * one that is not configurable cannot move, so it and every member of its kind (string or symbol) before it stay.
			 * @private
			 */
			___orderMembers(order) {
				const named = (key) => typeof key === "string" && !isPosition(key);
				const differs = (pick) => {
					const wanted = filterList(order, (key) => pick(key) && hasOwn(this, key));
					const held = filterList(Reflect.ownKeys(this), (key) => pick(key) && !isFrameworkReservedKey(key));
					return ArrayMethods.some(wanted, (key, index) => key !== held[index]);
				};
				if (!differs(named) && !differs((key) => typeof key === "symbol")) return;
				const held = memberKeys(this);
				const stays = new Set();
				const fixedAfter = new Set();
				for (let index = held.length - 1; index >= 0; index--) {
					const key = held[index];
					if (!Objects.getOwnPropertyDescriptor(this, key).configurable) SetMethods.add(fixedAfter, typeof key);
					if (SetMethods.has(fixedAfter, typeof key)) SetMethods.add(stays, key);
				}
				for (let index = 0; index < order.length; index++) {
					if (SetMethods.has(stays, order[index])) continue;
					const descriptor = Objects.getOwnPropertyDescriptor(this, order[index]);
					if (descriptor === undefined || !descriptor.configurable) continue;
					Reflect.deleteProperty(this, order[index]);
					Objects.defineProperty(this, order[index], descriptor);
				}
			}

			/**
			 * Note a member the node's own build put on it as the value it is (no node of its own). Adoption takes it off the
			 * impl, so this is the record that the build held it.
			 * @private
			 */
			___noteBuiltMember(key, value) {
				MapMethods.set((this.____slothletInternal.builtMembers ??= new Map()), key, value);
			}

			/**
			 * Whether the value a node holds at a key is the one its own build put there.
			 * @private
			 */
			___builtMember(key, value) {
				const built = this.____slothletInternal.builtMembers;
				return built != null && MapMethods.has(built, key) && Objects.is(MapMethods.get(built, key), value);
			}

			/**
			 * Whether what a node holds at a key is a runtime write the reload keeps, by the records the capture reads.
			 * @private
			 */
			___holdsRuntimeWrite(key) {
				const internal = this.____slothletInternal;
				// The capture took the note off a changed built-in `name` or `length`: what stands there is not kept.
				if (
					typeof internal.impl === "function" &&
					(key === "name" || key === "length") &&
					!(internal.runtimeKeys != null && SetMethods.has(internal.runtimeKeys, key))
				)
					return false;
				if (internal.userAssignedKeys != null && SetMethods.has(internal.userAssignedKeys, key)) return true;
				if (heldChild(this, key)?.____slothletInternal.userAssigned === true) return true;
				return internal.runtimeKeys != null && SetMethods.has(internal.runtimeKeys, key) && (this.___runtimeMember(key) ?? null) !== null;
			}

			/**
			 * Whether a reload can put a fresh value on this node in place, so a reference held to it stays the node: the value is
			 * of the kind the node was built for, and the node can take new members and give up every one it holds.
			 * @private
			 */
			___takesInPlace(value, atRoot = false) {
				const internal = this.____slothletInternal;
				const fresh = resolveWrapper(value);
				const proxy = internal.proxy ?? this;
				if (keepsItsObject(proxy, this)) {
					// A root node only closed to new members still takes a value that brings none.
					if (!atRoot || fresh === null || Objects.isSealed(proxy)) return false;
					const brings = (key) => !isFrameworkReservedKey(key) && !hasOwn(proxy, key);
					if (ArrayMethods.some(Reflect.ownKeys(fresh.____slothletInternal.proxy ?? fresh), brings)) return false;
				}
				if (fresh !== null && fresh.____slothletInternal.mode === "lazy" && !fresh.____slothletInternal.state.materialized) return true;
				const kind = kindOf(fresh === null ? value : fresh.____slothletInternal.impl);
				// A file's `null` or `undefined` is a node too (#792), and stays one while the file holds either.
				if (kind === "none") return this.___holdsNullish();
				if (kind !== kindOf(internal.impl)) return false;
				for (let index = 0, keys = Reflect.ownKeys(this); index < keys.length; index++) {
					if (isFrameworkReservedKey(keys[index])) continue;
					if (!Reflect.getOwnPropertyDescriptor(this, keys[index]).configurable && !this.___holdsRuntimeWrite(keys[index])) return false;
				}
				return true;
			}

			/**
			 * Take this node off the tree a reload rebuilt: a reference held to it follows what stands at its path from here on, and
			 * answers as a removed node while nothing does.
			 * @private
			 */
			___leaveTree(kept = null) {
				repointTree(this, this.____slothletInternal.proxy ?? this, false, true, 0, kept);
			}

			/**
			 * Put back the members a reload kept (see {@link UnifiedWrapper#___runtimeWrites}) on this node and the nodes
			 * below it, as eager mode keeps them on the nodes it reuses (#707). A lazy node that has not loaded holds them
			 * until it does. A member written over one of the module's own keeps the written value, as in eager mode. The
			 * nodes below that the module no longer has take theirs with them.
			 * @param {{own: Map<string|symbol, PropertyDescriptor>, children: Map<string|symbol, object>}|null} writes - The members.
			 * @param {Array<{node: object, key: string|symbol}>|null} [refused=null] - Where to put a member a node closed since the
			 *   write was made refuses (a node that takes no new member), with the node that refused it; null leaves it out without a word.
			 * @returns {void}
			 * @private
			 */
			___keepRuntimeWrites(writes, refused = null) {
				if (writes === null || this.____slothletInternal.invalid) return;
				if (this.____slothletInternal.mode === "lazy" && !this.____slothletInternal.state.materialized) {
					const kept = this.____slothletInternal.keptWrites;
					if (kept) {
						// What this node already keeps wins over what goes back onto it: the node's own capture is at least as
						// fresh as the one the reload took before it ran (#1136). A write a stand-in made while the reload was
						// reading the tree is in this node's capture, taken as the rebuild reset it, and the earlier capture has
						// none of it — putting the earlier one over it would lose the write. Entries this node keeps already are
						// left as they are; the ones it lacks are filled in from `writes`.
						kept.changed ??= new Map();
						for (let index = 0, list = mapEntriesToArray(writes.own); index < list.length; index++) {
							if (MapMethods.has(kept.own, list[index][0]) || MapMethods.has(kept.changed, list[index][0])) continue;
							MapMethods.set(kept.own, list[index][0], list[index][1]);
							if (SetMethods.has(writes.after, list[index][0])) SetMethods.add(kept.after, list[index][0]);
							MapMethods.delete(kept.changed, list[index][0]);
							MapMethods.delete(kept.children, list[index][0]);
						}
						for (let index = 0, list = writes.changed ? mapEntriesToArray(writes.changed) : []; index < list.length; index++) {
							if (!MapMethods.has(kept.own, list[index][0]) && !MapMethods.has(kept.changed, list[index][0]))
								MapMethods.set(kept.changed, list[index][0], list[index][1]);
						}
						for (let index = 0, list = mapEntriesToArray(writes.children); index < list.length; index++)
							if (!MapMethods.has(kept.children, list[index][0])) MapMethods.set(kept.children, list[index][0], list[index][1]);
					} else this.____slothletInternal.keptWrites = writes;
					return;
				}
				// The members to put back after every member of the module's, in the order they stood (#1257): the ones that
				// stood there before the reload, and the ones the module no longer has, which the define below appends. A
				// member defined fixed stays where the define left it.
				const placeLast = new Set();
				for (let index = 0, list = mapEntriesToArray(writes.own); index < list.length; index++) {
					const entry = list[index];
					const key = entry[0];
					if (isBuiltinOf(this.____slothletInternal.impl, key, heldMemberDescriptor(this, key))) continue;
					const current = Reflect.getOwnPropertyDescriptor(this, key);
					if (current !== undefined && !current.configurable) continue;
					if (entry[1].configurable && (current === undefined || SetMethods.has(writes.after, key))) SetMethods.add(placeLast, key);
					// A node closed since the write was made takes no new member (#1486): the write is not the node's, and is no
					// assigned key of it. The carry reports it (see refuseCarriedWrite).
					const target = WeakMapMethods.get(NODE_TARGETS, this);
					const closed = target !== undefined && target !== this && !Reflect.isExtensible(target) && !hasOwn(target, key);
					if (closed || !Reflect.defineProperty(this, key, entry[1])) {
						SetMethods.delete(placeLast, key);
						if (refused !== null) listPush(refused, { node: this, key });
						continue;
					}
					if (resolveWrapper(entry[1].value)?.____slothletInternal?.userAssigned !== true)
						SetMethods.add((this.____slothletInternal.userAssignedKeys ??= new Set()), key);
				}
				for (let index = 0, list = mapEntriesToArray(writes.own); index < list.length; index++) {
					const key = list[index][0];
					if (!SetMethods.has(placeLast, key)) continue;
					Reflect.deleteProperty(this, key);
					Reflect.defineProperty(this, key, list[index][1]);
				}
				this.___keepRuntimeMembers(writes.changed);
				for (let index = 0, list = mapEntriesToArray(writes.children); index < list.length; index++) {
					const entry = list[index];
					const descriptor = Reflect.getOwnPropertyDescriptor(this, entry[0]);
					const value = descriptor !== undefined && "value" in descriptor ? descriptor.value : undefined;
					const child = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
					if (child !== null && child.____slothlet === this.____slothlet) child.___keepRuntimeWrites(entry[1], refused);
				}
			}

			/**
			 * Put back the members code changed at runtime that a reload kept (see {@link UnifiedWrapper#___runtimeMember}),
			 * over what the module put there (#1132): a member it held is held again as it was, and one it no longer held is
			 * taken off, as from the object itself. An array node's elements and `length` go onto its array, `length` last.
			 * A member held fixed stays as it is. Each is noted again with the state the node was built with, so the next
			 * reload keeps it and a later write that puts it back does not.
			 * @param {Map<string|symbol, PropertyDescriptor|null>} changed - The members.
			 * @returns {void}
			 * @private
			 */
			___keepRuntimeMembers(changed) {
				if (changed === undefined || changed.size === 0) return;
				const internal = this.____slothletInternal;
				const impl = internal.impl;
				const array = Arrays.isArray(impl) ? (isCompositionLayer(impl) ? layerUnderlying(impl) : impl) : null;
				let length;
				for (let index = 0, list = mapEntriesToArray(changed); index < list.length; index++) {
					const key = list[index][0];
					const member = list[index][1];
					// A deletion the fresh value does not carry is spent (#1427): the file dropped the member, so nothing
					// keeps it gone any more, and a later version of the file that has the key brings it back, as the
					// file's own member. One the fresh value still holds is kept gone: it is applied below, and the note
					// stays for the next reload.
					if (
						member === null &&
						!hasOwn(this, key) &&
						!(
							impl !== null &&
							(typeof impl === "object" || typeof impl === "function") &&
							!util.types.isProxy(impl) &&
							Objects.hasOwn(impl, key)
						)
					) {
						unnoteRuntimeChange(this, key);
						continue;
					}
					// The member's state as the node was built with, read before the kept one goes over it (#1132): a later
					// write that leaves it there again takes the note off, and the file's new value wins at the next reload.
					// On a node a reload reused (eager), a member the file does not hold is still there as it was kept, so the
					// node's state reads as the kept member itself: noting that would record the kept member as the built state,
					// and the next capture would drop it as back at its built state (#1291). The node still holds the note it
					// had before the reload there, which is the state it was built with, so that one stays. A member the
					// rebuild put back (the file holds it) reads as the file has it, which is noted, as on a node built fresh.
					const held = heldMemberDescriptor(this, key);
					if (isBuiltinOf(impl, key, held)) continue;
					const noted = internal.runtimeBuilt;
					// A key the node already holds a note for keeps it: the note is the state the node was built
					// with, and what the node reads now is the kept member, or the shell's stand-in for the
					// function's own `name`/`length`, neither of which is that state (#1132, #1427). A key with no
					// note takes the node's state as it stands, as on a node built fresh.
					if (noted == null || !MapMethods.has(noted, key)) noteRuntimeChange(this, key, held);
					if (array !== null && key === "length") {
						length = member;
						continue;
					}
					const current = Reflect.getOwnPropertyDescriptor(this, key);
					if (array !== null && isPosition(key)) {
						if (member === null) Reflect.deleteProperty(array, key);
						else Reflect.defineProperty(array, key, member);
						// A node held at the position is only a cache of the element it held (#602).
						if (current !== undefined && current.configurable) delete this[key];
						continue;
					}
					if (current !== undefined && !current.configurable) continue;
					if (member !== null) {
						Reflect.defineProperty(this, key, member);
						continue;
					}
					let takenOff = false;
					if (current !== undefined) {
						const child = "value" in current ? resolveWrapper(current.value) : null;
						if (child !== null && child.____slothlet === this.____slothlet) child.___invalidate();
						delete this[key];
						takenOff = true;
					}
					if (
						impl !== null &&
						(typeof impl === "object" || typeof impl === "function") &&
						!util.types.isProxy(impl) &&
						Objects.hasOwn(impl, key)
					) {
						Reflect.deleteProperty(impl, key);
						takenOff = true;
					}
					// A function node's shell holds a stand-in `name` and `length` of its own, which a deletion takes off too.
					const shell = WeakMapMethods.get(NODE_TARGETS, this);
					if (typeof shell === "function") Reflect.deleteProperty(shell, key);
					// A kept delete that took the member off again is the host's delete made again (#1710): the absent
					// entry (a tombstone) goes back on the member path's stack, above what the rebuild registered, so
					// the member stays as the host left it and a later removal unwinds to the delete. The delete
					// bypassed the node's own traps (the replay defines and deletes directly, as eager mode keeps kept
					// writes on the reused nodes), so the record is made here. A node of a run's tree is the run's,
					// and leaves the instance's stack alone. A kept delete that found the member already absent
					// records nothing: the tombstone the delete first pushed is still on the stack.
					if (takenOff && !inRunTree(this)) {
						const absentPath = String(this.____slothletInternal.apiPath ?? "");
						this.____slothlet.handlers?.ownership?.recordHostDelete?.(absentPath === "" ? String(key) : `${absentPath}.${String(key)}`);
					}
				}
				if (length !== undefined && length !== null) Reflect.defineProperty(array, "length", length);
			}

			/**
			 * @private
			 * @returns {void}
			 *
			 * @description
			 * Moves child properties off the impl and attaches them to wrapper as properties
			 * so this wrapper only represents the current API path.
			 *
			 * @example
			 * wrapper.___adoptImplChildren();
			 */
			___adoptImplChildren(forceReuseChildren = false, reload = false) {
				const preExistingKeys = filterList(Objects.keys(this), (k) => !isFrameworkReservedKey(k));
				this.____slothlet.debug("wrapper", {
					key: "DEBUG_MODE_ADOPT_START",
					apiPath: this.____slothletInternal.apiPath,
					// The id is a random base-36 slice, empty only when Math.random() returns exactly 0, which the suite never sees.
					/* v8 ignore next */
					wrapperId: this.____slothletInternal.id || "no-id",
					preExistingKeys: ArrayMethods.join(preExistingKeys, ","),
					collisionMode: this.____slothletInternal.state.collisionMode
				});

				// Cycle-guard set for this traversal: reuse the one threaded from the parent adopt (so a
				// cycle spanning parent→child is detected), else start fresh at the traversal root. Read the
				// threaded value and clear the field FIRST — before any early return — so a stale set never
				// persists onto a later ___setImpl-triggered re-adopt (which must start clean, or every
				// previously-seen value would look like a cycle). The fresh WeakSet is allocated lazily below,
				// only once an adoptable object/function impl is confirmed: the constructor calls this for
				// EVERY eager wrapper, so a primitive/opaque leaf must not pay a WeakSet allocation (#330). (#330 review)
				const threadedVisited = this.____slothletInternal.adoptVisited;
				this.____slothletInternal.adoptVisited = null;

				// Whether the members made here are members of data: a question about this node, so it is asked once for the
				// pass, at the first member, not once a member (#1464).
				let inData = null;
				const holderData = () => (inData ??= holdsData(this.____slothletInternal, this));

				if (
					!this.____slothletInternal.impl ||
					(typeof this.____slothletInternal.impl !== "object" && typeof this.____slothletInternal.impl !== "function")
				) {
					return;
				}

				// A value with a callable `then`, its own or one it inherits (a class's method, a static `then`),
				// is refused: slothlet awaits api nodes (`await api.x` resolves the node, and lazy mode loads by
				// awaiting), so the node could not also be the value's own thenable (#571, #580 review). A `then`
				// holding data is adopted below as an ordinary member. Found by descriptor, never by reading it,
				// so a Proxy whose `get` answers every name (an RPC client) is left to its traps here; the lazy
				// materializer refuses one only where it would await it. A slothlet wrapper is not a module's
				// value: an unloaded one answers `then` through its waiting proxy.
				if (resolveWrapper(this.____slothletInternal.impl) === null && hasThenMember(this.____slothletInternal.impl)) {
					throw thenableExportError(this.____SlothletError, this.____slothletInternal.apiPath);
				}

				// If impl is a native Proxy (e.g., a version dispatcher), skip adoption entirely.
				// The getTrap already delegates all property access directly to the Proxy, so there
				// is nothing to "adopt" as children. Iterating ownKeys on a dispatcher proxy would
				// call its GET trap and potentially trigger user-supplied discriminator functions as a
				// side-effect during module setup — which must not happen.
				// A composition layer is slothlet's own Proxy over a module's value (see helpers/composition): the
				// named exports it holds are adopted like any member, and what it answers from the value under it
				// is left to its traps, as for any other Proxy.
				const uw_isLayer = isCompositionLayer(this.____slothletInternal.impl);
				if (!uw_isLayer && util.types.isProxy(this.____slothletInternal.impl)) return;

				// Arrays are transparent data leaves, not namespaces to compose. Adopting their indices as
				// child wrappers would rebuild them as array-likes ({0,1,length:0}, Array.isArray false) and
				// drop primitive members. Leave the array impl intact; ___createProxy gives it an array target
				// and getTrap delegates reads to it, so the wrapper stays opaque/faithful to the outside.
				if (Arrays.isArray(this.____slothletInternal.impl)) return;

				// An EventEmitter-derived impl (a real net.Socket, or any user class extending it) is
				// likewise never a namespace to eagerly decompose (#340) — regardless of deferChildAdopt,
				// i.e. regardless of whether it arrived via wrap-on-set or api.add(). Its own internal graph
				// (_events, _readableState, _handle, …) is deep and genuinely circular; walking it here is
				// exactly the #330 hang (a missing cycle guard originally, now a cycle guard that still has
				// to traverse a large native object graph before it can even detect anything). Skipping
				// adoption costs nothing: a named method (a custom subclass's own method, or an inherited
				// one like `.on`) still resolves correctly on actual access via getTrap's own per-property
				// lazy `___createChildWrapper` call — the exact same path arrays rely on for `.push` etc. —
				// so self/permission treatment is unaffected; only the eager, upfront, whole-object walk is
				// skipped. This also guarantees such an impl is never "depleted" by adoption's own
				// delete-on-adopt step, which is what makes the applyTrap `thisArg` substitution below safe
				// to extend to this same condition.
				if (EventEmitter && inherits(this.____slothletInternal.impl, EventEmitter)) return;
				// A class instance is a live object too (#589, #590): its methods and getters live on its prototype
				// and read and write the instance's own fields through `this`. Adopting would copy those fields
				// onto the wrapper and empty the impl, so methods would read nothing and the api would serve
				// stale copies. Members resolve per access through the get trap instead, against the instance.
				if (isClassInstance(this.____slothletInternal.impl)) return;

				// impl is confirmed adoptable (object/function, not proxy/array): allocate the cycle-guard set
				// now if one wasn't threaded in from a parent adopt — lazy so primitive leaves pay nothing (#330 review).
				const adoptVisited = threadedVisited || new WeakSet();

				const ownKeys = uw_isLayer ? layerHeldKeys(this.____slothletInternal.impl) : Reflect.ownKeys(this.____slothletInternal.impl);

				const internalKeys = setFrom([
					"____impl",
					"___setImpl",
					"___resetLazy",
					"___materialize",
					"____state",
					"____invalid",
					"____slothlet",
					"____slothletInternal"
				]);
				const keepImplProperties =
					typeof this.____slothletInternal.impl === "function" ||
					(this.____slothletInternal.impl &&
						typeof this.____slothletInternal.impl === "object" &&
						typeof this.____slothletInternal.impl.default === "function");
				if (
					keepImplProperties &&
					this.____slothletInternal.impl &&
					typeof this.____slothletInternal.impl === "object" &&
					typeof this.____slothletInternal.impl.default === "function"
				) {
					SetMethods.add(internalKeys, "default");
				}
				const observedKeys = new Set();

				// CRITICAL: Check stored collision mode to determine how to handle existing properties
				// - For "replace" mode: Clear existing properties before adopting new ones
				// - For "merge" or "merge-replace": Keep existing properties and merge
				const existingKeys = filterList(Objects.keys(this), (k) => !isFrameworkReservedKey(k));
				const storedCollisionMode = this.____slothletInternal.state.collisionMode; // Set during collision in api-assignment.mjs
				const isMergeScenario = !reload && storedCollisionMode !== "replace" && existingKeys.length > 0;

				this.____slothlet.debug("wrapper", {
					key: "DEBUG_MODE_ADOPT",
					apiPath: this.____slothletInternal.apiPath,
					mode: this.____slothletInternal.mode,
					storedCollisionMode,
					existingKeys: ArrayMethods.join(existingKeys, ","),
					isMergeScenario
				});

				// If collision mode is "replace", clear existing properties from collision
				// CRITICAL: Save existing child wrapper references BEFORE deleting so they can be
				// reused during adoption to preserve proxy identity (reference stability across reload).
				const savedChildren = new Map();
				// Children this adopt displaces with a fresh node (a frozen or lazy-replace child, #609/#707): the
				// module-object records they filled go with them (#1041).
				const displacedChildren = [];
				if (reload) {
					// A reload compares the members with the fresh value's: the loop below keeps or replaces each one the value has, in
					// place, and the sweep after it drops the rest. Nothing is taken off first.
				} else if (storedCollisionMode === "replace" && existingKeys.length > 0) {
					this.____slothlet.debug("wrapper", {
						key: "DEBUG_MODE_ADOPT_REPLACE_CLEARING",
						count: existingKeys.length
					});

					for (let ofIndex = 0, ofList = existingKeys; ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						// A value the user assigned onto this wrapper is not a stale child of the replaced content —
						// it belongs to neither module (a lazy wrapper can be assigned to while its materialization is
						// still in flight, and only then does this adoption run). Keep it, and mark it observed so the
						// sweep below leaves it alone too (#543). A key the new impl also provides is still resolved
						// by the per-key loop, which keeps a userAssigned wrapper over the module's value.
						if (this.___isUserAssignedKey(key)) {
							SetMethods.add(observedKeys, key);
							continue;
						}
						const descriptor = Objects.getOwnPropertyDescriptor(this, key);
						// A child node is a data member of the wrapper; an accessor adopted from the module is not run to see (#1469).
						const child = descriptor !== undefined && "value" in descriptor ? descriptor.value : undefined;
						if (resolveWrapper(child) !== null) {
							MapMethods.set(savedChildren, key, child);
						}
						if (descriptor?.configurable) {
							delete this[key];
						}
					}
					// Don't add to observedKeys - let them be replaced
				} else {
					// For merge modes, add existing wrapper keys to observedKeys so they don't get deleted
					for (let ofIndex = 0, ofList = existingKeys; ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						SetMethods.add(observedKeys, key);
					}
				}

				// The writes standing on the node when the load adopts are the ones made while it had none of
				// its own: a write onto an unloaded lazy node lands on the wrapper at once, ahead of every
				// member the load brings, and the loaded listing would put it first (#1257). Plain JS puts a
				// write over a member at the member's own place, and after every member once a deletion came
				// before the write; adoption re-places those writes to match. A reload clears them
				// (___resetLazy) before it adopts again, so a write made after a load is never moved, and an
				// already-loaded node adopts with nothing standing on it to move.
				const userKeysAtAdopt =
					!this.____slothletInternal.state.materialized && this.____slothletInternal.userAssignedKeys != null
						? setFrom(filterList(Objects.keys(this), (k) => this.___isUserAssignedKey(k)))
						: null;

				// Define metadata/helper keys that should never be adopted as children
				const metadataKeys = setFrom(["____childFilePaths", "____filePath", "____childFilePathsPreMaterialize"]);
				const skipKeys = typeof this.____slothletInternal.impl === "function" ? setFrom(["length", "name", "prototype"]) : null;

				for (let ofIndex = 0, ofList = ownKeys; ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					if (SetMethods.has(internalKeys, key)) {
						continue;
					}
					// A name with the framework's prefix (`___` / `____`) is never a member: the wrapper's own members carry it,
					// and a child under such a name would stand in for one of them. An object's own member leaves it as an
					// adopted one does, so no read or listing of the node reaches it through the impl either.
					if (isFrameworkName(key) && !(isFrameworkMarkerKey(key) && isFrameworkInternal(this))) {
						if (typeof this.____slothletInternal.impl === "object" && !uw_isLayer) {
							const reservedDescriptor = Objects.getOwnPropertyDescriptor(this.____slothletInternal.impl, key);
							if (reservedDescriptor?.configurable) delete this.____slothletInternal.impl[key];
						}
						continue;
					}
					// Skip metadata/helper keys
					if (typeof key === "string" && SetMethods.has(metadataKeys, key)) {
						continue;
					}
					if (skipKeys && typeof key === "string" && SetMethods.has(skipKeys, key)) {
						continue;
					}
					// ____impl changes under this loop only if code the loop runs replaces this node's value; the walk then stops.
					if (
						!this.____slothletInternal.impl ||
						(typeof this.____slothletInternal.impl !== "object" && typeof this.____slothletInternal.impl !== "function")
					) {
						break;
					}
					const descriptor = Objects.getOwnPropertyDescriptor(this.____slothletInternal.impl, key);
					// The keys come from the impl's own keys (or a composition layer's held keys), each of which has a descriptor; a
					// key gone by now means code run above removed it.
					if (!descriptor) {
						continue;
					}
					// A callable `then` would make the node awaitable (#571); the guard above already refused one the
					// impl holds or inherits, so this only meets a nested shape's. A `then` holding data (a JSON
					// Schema `if`/`then`/`else`) is an ordinary member. It runs before the non-enumerable skip
					// below, which would otherwise pass a class's static `then`.
					if (key === "then" && isAwaitableThen(descriptor)) {
						throw thenableExportError(this.____SlothletError, `${this.____slothletInternal.apiPath}.then`);
					}
					// A function's non-enumerable own properties are its own surface, not child endpoints — the
					// same rule the get trap applies (#304). Beyond `length`/`name`/`prototype` (skipped above),
					// this covers a module's own `Object.defineProperty(fn, k, { enumerable: false })` and the own
					// `arguments`/`caller` every sloppy-mode (CommonJS) function carries; adopting them
					// made them enumerable api children that `Object.keys()` and typegen reported.
					if (typeof this.____slothletInternal.impl === "function" && !descriptor.enumerable) {
						continue;
					}
					// An object's non-enumerable own member is still its member: it is adopted, and keeps its enumerability, so
					// `Object.keys()`, `JSON.stringify()` and its descriptor report what they report for the object (#964).
					// An accessor becomes an accessor on the wrapper that runs the impl's own getter on every read and
					// its setter on every write, as in plain JavaScript; adopting its value would store what it returned
					// at load (#590), and drop the setter. It stays on the
					// impl, and keeps its place among the members. It runs with the api node as `this`, as a method
					// does: adoption moves the object's other members onto the wrapper and deletes them from the impl,
					// so a getter reading `this.items` would find them gone on the impl.
					if (typeof descriptor.get === "function" || typeof descriptor.set === "function") {
						SetMethods.add(observedKeys, key);
						// A member the other side of a collision won (`collisionMergedKeys`) keeps its place, as a data
						// member does below; the getter is left unadopted (#585 review).
						if (
							hasOwn(this, key) &&
							(this.____slothletInternal.collisionMergedKeys
								? SetMethods.has(this.____slothletInternal.collisionMergedKeys, key)
								: false) &&
							!forceReuseChildren &&
							!reload
						) {
							delete this.____slothletInternal.impl[key];
							continue;
						}
						if (reload) {
							if (this.____slothletInternal.userAssignedKeys != null && SetMethods.has(this.____slothletInternal.userAssignedKeys, key)) {
								delete this.____slothletInternal.impl[key];
								continue;
							}
							const replaced = heldChild(this, key);
							if (replaced !== null) listPush(displacedChildren, replaced);
						}
						defineAdoptedAccessor(this, key, descriptor, descriptor.enumerable, carriedAccessorHolder(this.____slothletInternal.impl, key));
						continue;
					}
					const value = this.____slothletInternal.impl[key];
					// A function that holds itself as a member (`fn.me = fn`) is not adopted as its own child: the get trap serves it.
					if (value === this.____slothletInternal.impl) {
						continue;
					}
					// A symbol key has no text for the log line.
					if (typeof key !== "symbol") {
						this.____slothlet.debug("wrapper", {
							key: "DEBUG_MODE_ADOPT_PROCESS",
							apiPath: this.____slothletInternal.apiPath,
							propKey: key,
							typeOf: typeof value,
							valueName: value?.name
						});
					}
					SetMethods.add(observedKeys, key);

					// CRITICAL: Check if wrapper already has this key (from collision merge)
					// Use hasOwn to avoid matching ComponentBase prototype getters (config, debug)
					if (hasOwn(this, key) && !isFrameworkReservedKey(key)) {
						// Check if this is a collision-merged property (from file)
						// A symbol key has no text for the log line. No test adopts a symbol-keyed member into a node that already
						// holds that key.
						/* v8 ignore else */
						if (typeof key !== "symbol") {
							this.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_ADOPT_CHECK",
								apiPath: this.____slothletInternal.apiPath,
								propKey: key,
								has__collisionMergedKeys: !!this.____slothletInternal.collisionMergedKeys,
								inSet: this.____slothletInternal.collisionMergedKeys
									? SetMethods.has(this.____slothletInternal.collisionMergedKeys, key)
									: false
							});
						}
						const isCollisionMerged =
							this.____slothletInternal.collisionMergedKeys && SetMethods.has(this.____slothletInternal.collisionMergedKeys, key);

						if (isCollisionMerged && !forceReuseChildren && !reload) {
							// Collision-merged means this key came from file exports that won during merge.
							// The file's version takes precedence - do NOT update with the folder's version.
							// Exception: when forceReuseChildren=true (explicit ___setImpl call), the caller
							// is deliberately overriding - propagate to all child wrappers regardless.
							// A symbol key has no text for the log line.
							if (typeof key !== "symbol") {
								this.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_ADOPT_SKIP_COLLISION_MERGED",
									apiPath: this.____slothletInternal.apiPath,
									propKey: key
								});
							}
							// The impl is a copy whose members are configurable, so the member comes off it. A non-configurable one (an
							// impl that isn't a copy) stays.
							if (descriptor.configurable) {
								delete this.____slothletInternal.impl[key];
							}
							continue;
						}
						// A value the user wrote at this key before the node loaded (a primitive, null, or anything not a node) is
						// a write over the module's member, made in the order plain JS makes it: the load does not undo it (#705).
						// A wrap-on-set node the user assigned is kept by the per-key loop below.
						// A member defined as an accessor is read off its descriptor, never through the node: a read runs the getter.
						const heldHere = Objects.getOwnPropertyDescriptor(this, key);
						if (
							(reload
								? this.____slothletInternal.userAssignedKeys != null && SetMethods.has(this.____slothletInternal.userAssignedKeys, key)
								: this.___isUserAssignedKey(key)) &&
							((heldHere !== undefined && !("value" in heldHere)) || resolveWrapper(this[key]) === null)
						) {
							if (descriptor.configurable) delete this.____slothletInternal.impl[key];
							// The write stands where plain JS put it, not first on the wrapper (#1257): over the
							// member, at the member's own place — unless a deletion came before it
							// (writtenAfterDelete, #1249), when it waits for the loop to end and goes after every
							// member, as a write made after a deletion lands last. The wrapper's member keys are
							// adoption-defined configurable, so a held descriptor that cannot move leaves the
							// write where it is.
							if (userKeysAtAdopt !== null && SetMethods.has(userKeysAtAdopt, key)) {
								const afterEveryMember =
									this.____slothletInternal.writtenAfterDelete != null && SetMethods.has(this.____slothletInternal.writtenAfterDelete, key);
								if (!afterEveryMember) {
									const heldDescriptor = Objects.getOwnPropertyDescriptor(this, key);
									if (heldDescriptor !== undefined && heldDescriptor.configurable) {
										SetMethods.delete(userKeysAtAdopt, key);
										delete this[key];
										Objects.defineProperty(this, key, heldDescriptor);
									}
								}
							}
							continue;
						}
						// Property exists but is NOT collision-merged
						// This could be from a previous materialization or folder children that should coexist
						// DON'T skip - fall through to add folder child alongside file properties
						// A symbol key has no text for the log line. No test adopts a symbol-keyed member into a node that already
						// holds that key.
						/* v8 ignore else */
						if (typeof key !== "symbol") {
							this.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_ADOPT_ALLOW_NOT_COLLISION_MERGED",
								apiPath: this.____slothletInternal.apiPath,
								propKey: key
							});
						}
					}

					// A function further up the tree is the node there, as in plain JS: never a new node below (its own function
					// is skipped above, and served by the get trap).
					const cycleNode = nodeInCycle(this, value, false);
					if (cycleNode !== null) {
						Objects.defineProperty(this, key, {
							__proto__: null,
							value: cycleNode.___createProxy(),
							writable: false,
							enumerable: descriptor.enumerable,
							configurable: true
						});
						continue;
					}

					// CRITICAL: Check if child wrapper already exists to maintain live binding
					// If it exists, update its implementation instead of creating new wrapper
					// Also check savedChildren map for wrappers saved before replace-mode deletion.
					// IMPORTANT: Check savedChildren FIRST because after replace-mode deletion of
					// own properties, prototype getters (e.g. ComponentBase's '____config', 'debug')
					// shadow the lookup - this[key] returns the prototype getter result (truthy
					// but not a wrapper), preventing the || fallback from reaching savedChildren.
					let existingChild = reload ? heldChild(this, key)?.____slothletInternal.proxy : MapMethods.get(savedChildren, key) || this[key];
					let wrapped;
					// The node a reset took from here comes back, and is kept or replaced as an eager reload's is (#1446).
					const parked = this.____slothletInternal.parked;
					const noted = !hasOwn(this, key) && parked != null ? MapMethods.get(parked, key) : undefined;
					let taken = noted !== undefined ? (WeakRefMethods.deref(noted) ?? null) : null;
					// One a removal or a delete took since stays taken: the file's member is a node of its own.
					if (taken !== null && this.____slothlet.handlers.apiManager?.tookPath?.(taken) === true) taken = null;
					if (taken !== null) existingChild = takeBack(taken, this).____slothletInternal.proxy;
					const reloads = reload || taken !== null;

					// LAZY REFERENCE CONTRACT: In lazy+replace mode (reload), do NOT reuse
					// existing child wrappers - create fresh ones so references break. What was written onto the old ones at runtime
					// is carried onto the new ones below, as an eager reload keeps it (#707).
					// In merge mode (multi-cache subsequent modules), reuse children from
					// the current reload cycle so keys from prior modules aren't lost.
					const skipChildReuse =
						(reloads &&
							existingChild !== undefined &&
							(resolveWrapper(existingChild).____slothletInternal.state.inFlight === true ||
								!resolveWrapper(existingChild).___takesInPlace(value))) ||
						(!forceReuseChildren && !reloads && this.____slothletInternal.mode === "lazy" && storedCollisionMode === "replace") ||
						// A sealed or frozen child cannot take the reloaded value under its fixed shell; the api gets a new node,
						// and a reference still held to the old one keeps the object it was, as it would in plain JS.
						(existingChild !== undefined && resolveWrapper(existingChild) !== null && !Reflect.isExtensible(existingChild));

					const existingChildUA = existingChild ? resolveWrapper(existingChild) : null;
					if (existingChildUA?.____slothletInternal?.userAssigned || isCarryLayer(existingChildUA?.____slothletInternal?.impl)) {
						// A user-assigned wrap-on-set override at this key shadows the module path — preserve it
						// verbatim across reload; do NOT merge the reloaded module's value into it (#329).
						// The write stands where plain JS put it, as the primitive write above (#1257): over the
						// member, at the member's own place — unless a deletion came before it, when it waits
						// for the loop to end and goes after every member. A waiting one stays where the write
						// put it, so the define below sees the node it kept standing.
						// A node a merge-replace carries the host's members on (#1732) no longer holds the
						// host's value: the module's function took the slot. A reload re-applies the module's
						// function and the carry runs again, as the branch below resets it (#1796). Only the
						// module that supplies the node's function resets it: another module of the path brings
						// a function that is not live there.
						const freshImpl = resolveWrapper(value) ?? value;
						const childInternal = existingChildUA.____slothletInternal;
						const freshOwner = this.____slothletInternal.adoptOwner ?? this.____slothletInternal.moduleID;
						if (
							isCarryLayer(childInternal.impl) &&
							typeof freshImpl === "function" &&
							(this.____slothlet.handlers.ownership?.suppliesValue(childInternal.apiPath, freshOwner) ?? true)
						) {
							existingChildUA.___resetCarry(freshImpl, freshOwner, true, this.____slothletInternal.adoptOwner != null);
						}
						if (userKeysAtAdopt !== null && SetMethods.has(userKeysAtAdopt, key)) {
							const afterEveryMember =
								this.____slothletInternal.writtenAfterDelete != null && SetMethods.has(this.____slothletInternal.writtenAfterDelete, key);
							if (!afterEveryMember) {
								const heldDescriptor = Objects.getOwnPropertyDescriptor(this, key);
								if (heldDescriptor !== undefined && heldDescriptor.configurable) {
									SetMethods.delete(userKeysAtAdopt, key);
									delete this[key];
									Objects.defineProperty(this, key, heldDescriptor);
								}
							}
						}
						wrapped = existingChild;
					} else if (!skipChildReuse && existingChild && resolveWrapper(existingChild) !== null) {
						// Reuse existing wrapper - update its implementation to maintain live binding
						// CRITICAL: If value is one of our wrapper proxies, extract its raw ____impl instead
						// of passing the proxy to ___setImpl - doing so causes infinite recursion in getTrap.
						// The descent's cycle guard, as the construction below keeps it (#330): a value already an
						// ancestor of this walk meets the node it was placed at here, through the member it stands at
						// — re-adopting that node walks its subtree again, forever on a ring (#2009, where the
						// module-object records the cycle check above reads hold the object's slot at the other
						// mount's path, so no cycle is answered there). The child kept stands as the tree holds it,
						// as the cycle answer above defines it. The set rides onto the reused node and the value is
						// marked for the descent, as the construction marks it, so a cycle spanning the reuse is
						// detected too, and unmarked after.
						const trackCycle = canStandInVisited(value);
						if (trackCycle && WeakSetMethods.has(adoptVisited, value)) {
							if (this[key] !== existingChild)
								Objects.defineProperty(this, key, {
									__proto__: null,
									value: existingChild,
									writable: false,
									enumerable: descriptor.enumerable,
									configurable: true
								});
							continue;
						}
						if (trackCycle) WeakSetMethods.add(adoptVisited, value);
						resolveWrapper(existingChild).____slothletInternal.adoptVisited = adoptVisited;
						// The kept node is a member of what this node holds now. A run reads it as it was before that is said (#1464).
						const reused = resolveWrapper(existingChild);
						snapshotBarrier(reused);
						reused.____slothletInternal.belowData = holderData();
						try {
							if (resolveWrapper(value) !== null) {
								// Extract the raw impl from the new wrapper proxy or raw wrapper instance.
								const newWrapper = resolveWrapper(value);
								// Unreachable null arm: the outer guard already resolved `value` to a wrapper. Kept as a guard.
								let rawImpl = newWrapper ? newWrapper.____slothletInternal.impl : /* v8 ignore next */ null;

								// CRITICAL: ____impl may be depleted - ___adoptImplChildren moves children from
								// ____impl onto the wrapper as own properties and deletes them from ____impl.
								// When ____impl is an empty object but the wrapper has own enumerable keys,
								// use _extractFullImpl to reconstruct the complete impl from the wrapper tree.
								if (
									rawImpl &&
									typeof rawImpl === "object" &&
									!Arrays.isArray(rawImpl) &&
									typeof rawImpl !== "function" &&
									filterList(Objects.keys(rawImpl), (k) => !isFrameworkReservedKey(k)).length === 0
								) {
									const wrapperOwnKeys = filterList(Objects.keys(newWrapper), (k) => !isFrameworkReservedKey(k));
									// A node over an empty object has no own keys either, and its impl is used as it is. The suite reuses no
									// child over such a node.
									/* v8 ignore else */
									if (wrapperOwnKeys.length > 0) {
										rawImpl = UnifiedWrapper._extractFullImpl(newWrapper);
									}
								}

								if (rawImpl !== null && rawImpl !== undefined) {
									// Same stale-signature fix as the sibling call below: pass the child's real owner
									// (the parent's moduleID) and force child reuse, not `this.____slothlet` (which the
									// guard coerced to "[object Object]", registering a garbage ownership entry on the
									// namespace children of every reloaded module).
									resolveWrapper(existingChild).___setImpl(
										rawImpl,
										this.____slothletInternal.adoptOwner ?? this.____slothletInternal.moduleID,
										true,
										this.____slothletInternal.adoptOwner != null,
										reloads
									);
									// The reused node fronts the module's object the new node did (#746), registered as such (#1041):
									// what ___setImpl registered it under was the extracted impl's object, which a reconstructed impl
									// need not be, and a record under an object the node does not front is one the node's later
									// release cannot reach.
									const reusedChild = resolveWrapper(existingChild);
									releaseModuleObjectNodes(reusedChild);
									reusedChild.____slothletInternal.moduleObject = newWrapper.____slothletInternal.moduleObject ?? null;
									if (reusedChild.____slothletInternal.moduleObject !== null)
										registerModuleObject(reusedChild, reusedChild.____slothletInternal.moduleObject);
								} else if (newWrapper && newWrapper.____slothletInternal.materializeFunc) {
									// Lazy wrapper not yet materialized - fully reset existing child to lazy
									// state using ___resetLazy for proper cleanup (clears stale ____impl,
									// children, caches, and inFlight flag before swapping materializeFunc).
									const existingChildWrapper = resolveWrapper(existingChild);
									// Unreachable else: this branch runs only once `existingChild` resolved to a wrapper. Kept as a guard.
									/* v8 ignore else */
									if (existingChildWrapper) {
										existingChildWrapper.___resetLazy(
											newWrapper.____slothletInternal.materializeFunc,
											newWrapper.____slothletInternal.memberNames,
											newWrapper.____slothletInternal.entryFolders,
											newWrapper.____slothletInternal.soleEntry,
											newWrapper.____slothletInternal.selfFile,
											newWrapper.____slothletInternal.joinedFile
										);
									}
								}
								// The existing child is kept and the new wrapper is dropped: an unloaded new wrapper must stop
								// counting toward the materialization total, or remaining never reaches 0 (#588).
								newWrapper.___trackLazyLoad("discard");
								// A reset gives the node its unloaded proxy back, which is what stands here until it loads.
								existingChild = resolveWrapper(existingChild).____slothletInternal.proxy;
								// The records made for the wrapper that is dropped name the nodes that stay (#1446).
								recordKept(this.____slothlet.handlers?.ownership, newWrapper, resolveWrapper(existingChild));
								// The rebuild's wrapper is off the tree from here on — the node it was built for keeps its
								// place — so its file-index references go now (#1236). It never stood at its path, so this
								// waits for no permission state: nothing the keep-gone rule answers (a removed node's code,
								// #726) is lost, and the index stops carrying one duplicate of the live node per reload.
								dropLeafFileRefsSubtree(newWrapper);
								wrapped = existingChild;
							} else {
								// ___setImpl's signature is (newImpl, moduleID, forceReuseChildren) — this call was
								// written against an older shape and passed `this.____slothlet` (the instance) as the
								// moduleID, whose String() coercion in the guard below became "[object Object]" and
								// registered a garbage ownership entry on every reload. Pass the child's real owner
								// (the parent's moduleID) and force child reuse — reference preservation is the intent
								// here (adopting existing children during a reload), matching the doc's guidance.
								resolveWrapper(existingChild).___setImpl(
									value,
									this.____slothletInternal.adoptOwner ?? this.____slothletInternal.moduleID,
									true,
									this.____slothletInternal.adoptOwner != null,
									reloads,
									holdsHanded(this.____slothletInternal) ? this.____slothletInternal.handed : null
								);
								// The reused node fronts the module's object its new value is, or was copied from (#746).
								resolveWrapper(existingChild).____slothletInternal.moduleObject = moduleObjectFor(
									resolveWrapper(existingChild),
									value,
									true
								);
								wrapped = existingChild;
							}
							// A symbol key has no text for the log line. No test reuses a child under a symbol key.
							/* v8 ignore else */
							if (typeof key !== "symbol") {
								this.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_ADOPT_REUSE_CHILD_WRAPPER",
									apiPath: this.____slothletInternal.apiPath,
									propKey: key
								});
							}
						} finally {
							// The adopted read takes the set off the node first thing; clearing it here too keeps a
							// throw before the adoption from leaving a stale set for a later one to consume.
							resolveWrapper(existingChild).____slothletInternal.adoptVisited = null;
							if (trackCycle) WeakSetMethods.delete(adoptVisited, value);
						}
					} else {
						// No existing wrapper - create new one. Thread THIS wrapper's own deferChildAdopt
						// through (mirrors every other ___createChildWrapper call site): without it, a
						// primitive child adopted during an eager walk running against an already-deferred
						// wrapper (e.g. ___applyNewImpl reused-child reuse below) would always build a full
						// nested wrapper regardless of deferChildAdopt, and the `wrapped === null` branch
						// just below — which defines the live-forwarding accessor for exactly this case —
						// would never fire (#340).
						// A child wrapper this one replaces (a lazy reload builds fresh nodes) is another node from now on (#653).
						const displaced = existingChild ? resolveWrapper(existingChild) : null;
						if (displaced) {
							displaced.___retireChanges();
							listPush(displacedChildren, displaced);
							// A module's reload replaces its nodes whole (a mount's, here), so a kept reference to one follows the node at
							// its path as a reload of a base module's does (#1302). A sealed or frozen node keeps the object it was.
							if (!reload && (taken !== null || this.____slothletInternal.adoptOwner != null)) repointTree(displaced, existingChild);
						}
						wrapped = this.___createChildWrapper(key, value, adoptVisited, this.____slothletInternal.deferChildAdopt, null, holderData());
						// What was written onto the node it replaces at runtime goes onto it, as an eager reload keeps it (#707).
						const replacing = wrapped && displaced && displaced.____slothlet === this.____slothlet ? resolveWrapper(wrapped) : null;
						if (replacing !== null && replacing !== displaced) replacing.___keepRuntimeWrites(displaced.___runtimeWrites());
						// A symbol key has no text for the log line.
						if (typeof key !== "symbol") {
							this.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_ADOPT_WRAP",
								apiPath: this.____slothletInternal.apiPath,
								propKey: key,
								wrapped: wrapped ? "YES" : wrapped === null ? "NULL" : "NO"
							});
						}
					}

					if (wrapped) {
						// Store wrapper as property on wrapper itself (where proxy handlers can see it)
						// Only define if property doesn't exist or is different wrapper
						const existingDescriptor = Objects.getOwnPropertyDescriptor(this, key);
						const existing = reload ? existingDescriptor?.value : this[key];

						// Skip if property exists with same wrapper, or if it's non-configurable (like 'slothlet' from ComponentBase)
						if (existing === wrapped || (existingDescriptor && !existingDescriptor.configurable)) {
							// A symbol key has no text for the log line. No test meets an already-placed child under a symbol key.
							/* v8 ignore else */
							if (typeof key !== "symbol") {
								this.____slothlet.debug("wrapper", {
									key:
										existingDescriptor && !existingDescriptor.configurable
											? // A child already on the node can be non-configurable; the suite meets none.
												/* v8 ignore next */
												"DEBUG_MODE_ADOPT_SKIP_NON_CONFIGURABLE"
											: "DEBUG_MODE_ADOPT_SKIP_SAME_WRAPPER",
									apiPath: this.____slothletInternal.apiPath,
									propKey: key
								});
							}
						} else {
							// A symbol key has no text for the log line.
							if (typeof key !== "symbol") {
								this.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_ADOPT_DEFINE",
									apiPath: this.____slothletInternal.apiPath,
									propKey: key
								});
							}
							Objects.defineProperty(this, key, {
								__proto__: null,
								value: wrapped,
								writable: false,
								enumerable: descriptor.enumerable,
								configurable: true
							});
							if (typeof key !== "symbol") {
								this.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_ADOPT_DEFINED",
									apiPath: this.____slothletInternal.apiPath,
									propKey: key
								});
							}
						}
						// A function's impl keeps its members (keepImplProperties); an object's give them up to the wrapper.
						// A layer's hold keeps an adopted member: the hold is what the layer answers itself and what a
						// later merge composes from, and taking the member out of it — a named export beside a Proxy
						// default is not on the value under the layer — would leave the key forwarding to that value,
						// the module's own Proxy (#1394).
						if (
							descriptor.configurable &&
							!keepImplProperties &&
							this.____slothletInternal.impl &&
							!isCompositionLayer(this.____slothletInternal.impl)
						) {
							delete this.____slothletInternal.impl[key];
						}
					} else if (
						wrapped === null &&
						this.____slothletInternal.deferChildAdopt &&
						(value === null || (typeof value !== "object" && typeof value !== "function"))
					) {
						// A primitive (or `null` — `typeof null === "object"`, so it must be checked
						// separately or it falls through to the opaque-builtin snapshot branch below) has no
						// distinct identity to alias by reference (unlike an opaque-builtin object below,
						// where storing the same reference is inherently live) — a static snapshot here would
						// desync the moment either side writes independently. Define a live forwarding
						// accessor against the CURRENT impl instead (#340): reads/writes always resolve through
						// `this.____slothletInternal.impl`, not a captured local, so this stays correct across an
						// impl swap from reload/___applyNewImpl. Nothing to `delete` from impl — the accessor reads
						// the live value from there, so impl must keep it.
						//
						// Scoped to a wrap-on-set-grafted subtree (`deferChildAdopt`) only: ORDINARY eager/lazy
						// module and folder loading never has this branch actually run for a top-level primitive
						// (the deferred wrap-on-set getTrap read path already gives THAT case live two-way
						// binding independently, without ever calling ___adoptImplChildren — see the getTrap
						// "Null fallback" comment below). Applying the accessor unconditionally here instead
						// broke `api.leaves()`'s "data" leaf classification for every ordinary primitive export
						// (`shop.limit`, `mod.plain`, `billing.internals.currency`, …), which reads
						// `Object.getOwnPropertyDescriptor(...).value` to classify a leaf — undefined for an
						// accessor. Keeping the original static-value shape for the non-deferred case avoids
						// that regression while still covering whatever deferred/`___applyNewImpl`-reload
						// interaction this branch exists for.
						Objects.defineProperty(this, key, {
							__proto__: null,
							get: () => {
								const currentImpl = this.____slothletInternal.impl;
								return currentImpl ? currentImpl[key] : undefined;
							},
							set: (newValue) => {
								const currentImpl = this.____slothletInternal.impl;
								if (currentImpl) currentImpl[key] = newValue;
							},
							enumerable: descriptor.enumerable,
							configurable: true
						});
					} else if (wrapped === null) {
						// ___createChildWrapper returned null for an opaque-builtin object (Map/Set/Date/…) or an
						// explicit `null` value — both are stored unwrapped. Object identity itself keeps a
						// builtin live (mutating the same Map is visible from every reference to it); nothing
						// further is needed the way the primitive branch above needs a live accessor.
						Objects.defineProperty(this, key, {
							__proto__: null,
							value: value,
							writable: false,
							enumerable: descriptor.enumerable,
							configurable: true
						});
						this.___noteBuiltMember(key, value);
						// A function's impl keeps its members (keepImplProperties), as above; no test stores a builtin member of a
						// function this way.
						/* v8 ignore else */
						// A layer's hold keeps an adopted member: the hold is what the layer answers itself and what a
						// later merge composes from, and taking the member out of it — a named export beside a Proxy
						// default is not on the value under the layer — would leave the key forwarding to that value,
						// the module's own Proxy (#1394).
						if (
							descriptor.configurable &&
							!keepImplProperties &&
							this.____slothletInternal.impl &&
							!isCompositionLayer(this.____slothletInternal.impl)
						) {
							delete this.____slothletInternal.impl[key];
						}
					} else {
						// An undefined member gets no node (___createChildWrapper returns undefined for it): it is defined as it is.
						Objects.defineProperty(this, key, {
							__proto__: null,
							value: value,
							writable: false,
							enumerable: descriptor.enumerable,
							configurable: true
						});
						this.___noteBuiltMember(key, value);
						// A layer's hold keeps an adopted member: the hold is what the layer answers itself and what a
						// later merge composes from, and taking the member out of it — a named export beside a Proxy
						// default is not on the value under the layer — would leave the key forwarding to that value,
						// the module's own Proxy (#1394).
						if (
							descriptor.configurable &&
							!keepImplProperties &&
							this.____slothletInternal.impl &&
							!isCompositionLayer(this.____slothletInternal.impl)
						) {
							delete this.____slothletInternal.impl[key];
						}
					}
				}

				// The writes made while the node had none of its own go after the members the load brought, in
				// the order they were made (#1257): a member a queued deletion came before is put back after
				// every member, as a write made after a deletion lands last, and a member the folder does not
				// bring goes after the folder's members, where #1249 leaves it before the load.
				if (userKeysAtAdopt !== null && userKeysAtAdopt.size > 0) {
					for (let ofIndex = 0, ofList = Objects.keys(this); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (!SetMethods.has(userKeysAtAdopt, key)) continue;
						const heldDescriptor = Objects.getOwnPropertyDescriptor(this, key);
						if (heldDescriptor === undefined || !heldDescriptor.configurable) continue;
						delete this[key];
						Objects.defineProperty(this, key, heldDescriptor);
					}
				}

				// The adopted keys stay in the layer's own hold: the adoption above leaves them there (a key the
				// layer holds is one it answers itself — its read, its check and its write never forward to the
				// value under it, so a named export beside a Proxy default stays off the module's Proxy before
				// and after the node loaded), and a later merge reads the hold to compose over it (#1394).

				if (reload) {
					// Dropped: a member the fresh value does not have and nothing wrote at runtime.
					const written = [];
					for (let ofIndex = 0, ofList = memberKeys(this); ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (SetMethods.has(observedKeys, key)) continue;
						if (this.___holdsRuntimeWrite(key)) {
							listPush(written, key);
							// The file has no member there now, which is the state a later write is compared with
							// (#1132). A member the fresh value still holds — a function's own `name` or `length` the
							// per-key loop skipped, or a hidden member it keeps — keeps the note it had: the file has
							// the member, so the note is what the keep-gone rule reads at the next reload (#1427).
							const runtimeBuilt = this.____slothletInternal.runtimeBuilt;
							const freshImpl = this.____slothletInternal.impl;
							// What stands here as the file built it is not a write: a member deleted at runtime that another module's
							// rebuild of this node has just put back keeps its note, so it is taken off again (#1427).
							const standing = Reflect.getOwnPropertyDescriptor(this, key);
							if (
								runtimeBuilt != null &&
								MapMethods.has(runtimeBuilt, key) &&
								!(standing !== undefined && "value" in standing && this.___builtMember(key, standing.value)) &&
								!(
									freshImpl !== null &&
									(typeof freshImpl === "object" || typeof freshImpl === "function") &&
									Objects.getOwnPropertyDescriptor(freshImpl, key) !== undefined
								)
							)
								MapMethods.set(runtimeBuilt, key, undefined);
							continue;
						}
						const dropped = heldChild(this, key);
						if (dropped !== null && dropped.____slothletInternal.userAssigned !== true) listPush(displacedChildren, dropped);
						// The walk's drop is the file's own answer (#1427): the member is gone because the fresh value
						// lacks it, so it is not a host deletion for a later reload to keep. The delete would note it
						// as one — take that note off again when the delete made it.
						const noted = this.____slothletInternal.runtimeKeys;
						const notedBefore = noted != null && SetMethods.has(noted, key);
						Reflect.deleteProperty(this, key);
						if (!notedBefore) unnoteRuntimeChange(this, key);
					}
					this.___orderMembers(
						concatLists(
							filterList(ownKeys, (key) => SetMethods.has(observedKeys, key)),
							written
						)
					);
				}

				// A child saved before the replace-mode clearing that the adopt did not put back (its key is gone, or a
				// fresh node took its place), and one the per-key loop displaced with a fresh node, is off the node from
				// here on (#1041): its module-object records — keyed by objects the ESM loader keeps for as long as the
				// process runs — would hold it, and the tree it still holds, reachable for the instance's whole life.
				// What the node still holds at a key is left as it is.
				if (MapMethods.size(savedChildren) > 0 || displacedChildren.length > 0) {
					const kept = new Set();
					const collect = (node) => {
						const raw = resolveWrapper(node);
						if (raw === null || SetMethods.has(kept, raw)) return;
						SetMethods.add(kept, raw);
						for (let ofIndex = 0, ofList = Reflect.ownKeys(raw); ofIndex < ofList.length; ofIndex++) {
							const key = ofList[ofIndex];
							if (isFrameworkReservedKey(key)) continue;
							const descriptor = Objects.getOwnPropertyDescriptor(raw, key);
							if (descriptor !== undefined && "value" in descriptor) collect(descriptor.value);
						}
					};
					collect(this);
					for (let ofIndex = 0, ofList = mapEntriesToArray(savedChildren); ofIndex < ofList.length; ofIndex++) {
						const saved = ofList[ofIndex][1];
						const descriptor = Objects.getOwnPropertyDescriptor(this, ofList[ofIndex][0]);
						if (descriptor !== undefined && resolveWrapper(descriptor.value) === resolveWrapper(saved)) continue;
						releaseReplacedSubtree(saved, kept);
					}
					for (let ofIndex = 0, ofList = displacedChildren; ofIndex < ofList.length; ofIndex++) {
						const displaced = ofList[ofIndex];
						let stillHeld = false;
						for (let ofEntry = 0, ofSaved = mapEntriesToArray(savedChildren); ofEntry < ofSaved.length; ofEntry++) {
							if (ofSaved[ofEntry][1] === displaced || resolveWrapper(ofSaved[ofEntry][1]) === displaced) stillHeld = true;
						}
						if (stillHeld) continue;
						releaseReplacedSubtree(displaced, kept);
						// A reference held to it follows what stands at its path now (#1427); a frozen or sealed node keeps its object.
						if (reload && !SetMethods.has(kept, resolveWrapper(displaced))) resolveWrapper(displaced).___leaveTree(kept);
					}
				}

				// Only clean up unobserved keys if this is NOT a merge scenario
				// In merge mode (isMergeScenario=true), we want to keep ALL existing entries
				if (!isMergeScenario && !reload) {
					const currentKeys = filterList(Objects.keys(this), (k) => !isFrameworkReservedKey(k));
					for (let ofIndex = 0, ofList = currentKeys; ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (!SetMethods.has(observedKeys, key)) {
							const existing = this[key];
							const existingRaw = resolveWrapper(existing);
							// A key left from the old value that holds a plain value (a primitive or builtin stored as is) has no node
							// to invalidate.
							if (existingRaw) {
								existingRaw.___invalidate();
							}
							const descriptor = Objects.getOwnPropertyDescriptor(this, key);
							// Unreachable: this sweep runs only when the old keys were none or were cleared by the "replace" block
							// above, which deletes every configurable one under the same key filter, and every key adopted since is
							// in observedKeys. A key left here is one that block couldn't delete because it is non-configurable.
							/* v8 ignore if */
							if (descriptor?.configurable) {
								delete this[key];
							}
						}
					}
				}

				// Handle merge-after-materialize for lazy wrappers in merge-replace mode
				if (this._mergeAfterMaterialize) {
					const { existingWrapper, isMergeReplace: ____isMergeReplace } = this._mergeAfterMaterialize;

					// Now that this wrapper has materialized with its own keys,
					// add non-conflicting keys from the existing wrapper
					const existingKeys = filterList(Objects.keys(existingWrapper), (k) => !isFrameworkReservedKey(k));
					for (let ofIndex = 0, ofList = existingKeys; ofIndex < ofList.length; ofIndex++) {
						const key = ofList[ofIndex];
						if (!(key in this)) {
							const child = existingWrapper[key];
							Objects.defineProperty(this, key, { __proto__: null, value: child, writable: false, enumerable: true, configurable: true });
						}
					}

					// Clear the merge info
					delete this._mergeAfterMaterialize;
				}
			}

			/**
			 * Adopt one member of another value (a collision's losing callable) onto this node the way the node's own
			 * members are adopted: an accessor stays an accessor, run on every read with the node as `this`; an object or
			 * function becomes a child node at this node's path and the member's key; anything else is held as it is.
			 *
			 * @private
			 * @param {string} key - The member's key.
			 * @param {object|Function} source - The value holding the member.
			 * @returns {void}
			 *
			 * @description
			 * A callable folder module that puts members on its own function (`fn.live` as a getter, `fn.me = fn`) keeps
			 * them on its impl, where the get trap serves them live and wraps a function or object as a child. When that
			 * folder loses its slot in a collision, its members move to the node that kept the slot; copying their values
			 * would freeze a getter at the value it had and hand out a self-reference as the bare function (#874).
			 *
			 * @example
			 * keptWrapper.___adoptForeignMember("live", losingFn);
			 */
			___adoptForeignMember(key, source) {
				const descriptor = Reflect.getOwnPropertyDescriptor(source, key);
				// The caller passes one of the source's own enumerable keys. A module's Proxy function whose traps disagree can
				// still describe none for it.
				if (descriptor === undefined) return;
				if (!("value" in descriptor)) {
					defineAdoptedAccessor(this, key, descriptor, true, carriedAccessorHolder(source, key) ?? layerUnderlying(source));
					return;
				}
				const value = descriptor.value;
				let stored = value;
				// The losing function's reference to itself, or to a function further up, is the node that holds it now. A layer
				// over the function hands it out bound to the function under it.
				const cycle = (layerMethodOriginal(value) ?? value) === layerUnderlying(source) ? this : nodeInCycle(this, value);
				if (cycle !== null) stored = cycle.___createProxy();
				else if (
					value !== null &&
					(typeof value === "object" || typeof value === "function") &&
					!util.types.isProxy(value) &&
					resolveWrapper(value) === null
				) {
					const wrapped = this.___createChildWrapper(key, value, null, this.____slothletInternal.deferChildAdopt);
					// A built-in data object or an error is held as it is, as the get trap holds one.
					if (wrapped !== null && wrapped !== undefined) stored = wrapped;
				}
				Objects.defineProperty(this, key, { __proto__: null, value: stored, writable: false, enumerable: true, configurable: true });
			}

			/**
			 * @private
			 * @param {string|symbol} key - Child property name
			 * @param {unknown} value - Child value
			 * @param {WeakSet<object>|null} [visited=null] - Cycle-guard set threaded through an eager adopt
			 *   traversal so a self-referential value cannot recurse forever (#330); null outside a traversal.
			 * @param {boolean} [deferChildAdopt=false] - Defer the child's own eager adoption to first getTrap
			 *   access, so a deep wrap-on-set graft is wrapped one level per access instead of recursively (#329).
			 * @param {{after: number}|null} [handed=null] - The record of a value the api is handed now (see `handedNow`); a
			 *   child of a node that holds a handed value takes that node's record when none is given (#1464).
			 * @param {boolean|null} [inData=null] - `holdsData` of this node, from a caller that makes several members and asked
			 *   once for all of them; asked here when none is given.
			 * @returns {Object|Function|null|undefined} Wrapped child proxy, or null/undefined when the value is
			 *   stored unwrapped (opaque built-ins, null, cycle bail-out) or is undefined.
			 *
			 * @description
			 * Creates a child wrapper for impl values, including primitives.
			 *
			 * @example
			 * const child = wrapper.___createChildWrapper("add", fn);
			 */
			___createChildWrapper(key, value, visited = null, deferChildAdopt = false, handed = null, inData = null) {
				if (value === undefined) {
					return undefined;
				}

				// A bare null has no properties to wrap — store it unwrapped (return null is
				// the caller's "store as-is" signal), the same handling as undefined above.
				// Without this, null falls through to the object-wrapping path (its typeof is
				// "object") and an exported `null` would surface to readers as an empty `{}`.
				if (value === null) {
					return null;
				}

				if (value && resolveWrapper(value) !== null) {
					return value;
				}

				// Return null for built-in objects that require proper 'this' binding
				// Returning null signals to the caller to store the value unwrapped
				// These include: Map, Set, WeakMap, WeakSet, Date, RegExp, Promise, Error, TypedArrays.
				// EventEmitter is deliberately NOT in this list (#340, applies to BOTH wrap-on-set AND
				// api.add() — see the issue title): the #330 hang it used to guard against was actually
				// caused by the eager walk's missing cycle guard (now present below), not by
				// EventEmitter-ness, and excluding the whole prototype chain unconditionally blocked
				// `self`/permission treatment for any EventEmitter-derived value, including a live
				// `net.Socket` mounted via `api.add()` — which is meant to get full slothlet treatment
				// (self access, permission gating, hooks) same as any other mounted object, not stay
				// raw/opaque. The cycle guard is what makes this safe now, not type-based exclusion.
				if (dataKind(value) !== null || isErrorValue(value)) {
					return null;
				}

				// Deferred wrap-on-set subtree (#340): a primitive bails to null here, the same signal the
				// opaque-builtin case above gives. This path is only reachable via ___adoptImplChildren's
				// EAGER wrapped-child walk running against an already-deferred wrapper (e.g. a collision's
				// existing-child-reuse calling ___setImpl -> ___applyNewImpl on it) — the deferred getTrap
				// read path never reaches this function for a primitive at all, since its own earlier
				// terminal-value fast path already returns one directly. Without this bail, that eager walk
				// would build a full nested wrapper for the primitive instead of returning null, so
				// ___adoptImplChildren's dedicated deferred-primitive live-accessor branch (which requires
				// `wrapped === null` to fire) would never trigger, silently reintroducing a static, dead
				// snapshot for exactly the case #340 exists to keep live.
				if (deferChildAdopt && typeof value !== "object" && typeof value !== "function") {
					return null;
				}

				// NOTE (#340): an ORDINARY (non-deferred) primitive value reaching this function still
				// builds a full nested UnifiedWrapper below — an attempted early-return here for ALL
				// primitives (treating them like the opaque-builtin case above, not scoped to
				// deferChildAdopt) was tried and reverted. It provided no benefit toward live wrap-on-set
				// delegation (see the deferChildAdopt-scoped bail above, which covers that case) and broke
				// api.leaves()'s "data" leaf classification for every ordinary primitive export, which
				// depends on ___adoptImplChildren adopting a real child wrapper for the ownership registry
				// to key off.

				// Cycle guard: if this exact value is already an ANCESTOR on the current descent path we are
				// about to recurse into a self-reference (a circular plain object, or a shared internal
				// graph) — store it unwrapped rather than descend forever. Tracked for both objects AND
				// functions: a callable namespace (a function carrying enumerable props) has its children
				// adopted just like a plain object, so an indirect cycle running through functions
				// (funcA.b → funcB, funcB.a → funcA) recurses unguarded unless functions are tracked too
				// (value is already non-null here — the null/undefined and opaque built-in bail-outs above
				// returned; WeakSet accepts both objects and functions as keys). Ancestor-scoped — added
				// before the descent and removed after — so a value merely shared across sibling keys is not
				// bailed, only a genuine cycle is. The guard set is allocated lazily and only when a value is
				// actually descended into, so the getTrap caller (which omits `visited`) pays nothing for
				// primitives / opaque values (#330).
				const trackCycle = canStandInVisited(value);
				if (trackCycle) {
					visited ??= new WeakSet();
					if (WeakSetMethods.has(visited, value)) {
						return null;
					}
				}

				// No clone WITHIN a wrap-on-set-grafted subtree (`deferChildAdopt`, #340) — mirrors the
				// constructor's own no-clone change: `childImpl` becomes the nested wrapper's live impl
				// reference verbatim, so a child value several levels deep stays two-way live with its
				// original reference. OUTSIDE a deferred subtree (ordinary eager module/folder adoption,
				// api.add()), still clone — nested wrappers are always constructed `mode: "eager"`
				// regardless of the instance's own lazy/eager setting, so this was the actual clone site
				// protecting a caller-owned nested object (e.g. `api.add("shop", { exports: { ns: {...} }
				// })`'s `ns`) from ___adoptImplChildren's destructive delete-on-adopt step.
				//
				// ALSO skip the clone for an EventEmitter-derived child regardless of deferChildAdopt
				// (#340) — same rationale as the constructor's own EventEmitter clause above: a live
				// `net.Socket`/EventEmitter mounted as a child via api.add() needs its real, uncloned
				// identity for native methods and `instanceof` to keep working, and it was never the
				// "namespace container" the delete-on-adopt protection exists for.
				//
				// An array is never cloned: adoption never takes anything from an array (its elements stay on
				// it), so there is nothing to protect, and the wrapper must front the module's own array so a
				// write through the api reaches it, as a write to the array itself would (#602).
				let childImpl = value;
				const isChildLiveIdentity = deferChildAdopt || (EventEmitter && inherits(childImpl, EventEmitter));
				if (!isChildLiveIdentity && childImpl && typeof childImpl === "object" && !Arrays.isArray(childImpl)) {
					childImpl = copyForComposition(childImpl);
					// Let an origin lookup against the clone resolve to the exported original (#484).
					if (childImpl !== value) this.____slothlet.handlers?.ownership?.noteClone(childImpl, value);
				}

				// Get parent wrapper's metadata to inherit filePath and moduleID
				const parentMetadata = this.____slothlet.handlers?.metadata?.getSystemMetadata(this);

				// Try to get child's actual filePath from its own metadata first (if already tagged during materialization)
				const childExistingMetadata = this.____slothlet.handlers?.metadata?.getSystemMetadata(value);
				let childFilePath = childExistingMetadata?.filePath || null;
				let childModuleId = null;

				if (!childFilePath) {
					// No existing metadata on child - try ____childFilePaths map from lazy materialization. The map rides on a
					// folder's own impl; a module's own Proxy is never one, and asking it would run its get trap (#1469).
					const parentImpl = this.____slothletInternal.impl;
					const childFilePaths =
						parentImpl &&
						(typeof parentImpl === "object" || typeof parentImpl === "function") &&
						!util.types.isProxy(layerUnderlying(parentImpl))
							? parentImpl.____childFilePaths
							: undefined;
					// A symbol key is logged by its description.
					const keyStr = typeof key === "symbol" ? String(key) : key;
					this.____slothlet.debug("wrapper", {
						key: "DEBUG_MODE_WRAP_CHILD_PATH_CHECK",
						apiPath: this.____slothletInternal.apiPath,
						propKey: keyStr,
						has_impl: !!parentImpl,
						has__childFilePaths: !!childFilePaths,
						has__childFilePathsPreMaterialize: !!this.____slothletInternal.childFilePathsPreMaterialize,
						parentFilePath: parentMetadata?.filePath
					});
					if (childFilePaths) {
						this.____slothlet.debug("wrapper", {
							key: "DEBUG_MODE_WRAP_CHILD_PATH_AVAILABLE",
							keys: ArrayMethods.join(Objects.keys(childFilePaths), ","),
							propKey: keyStr,
							found: !!childFilePaths[key]
						});
					}
					if (childFilePaths && childFilePaths[key]) {
						childFilePath = childFilePaths[key];
						this.____slothlet.debug("wrapper", {
							key: "DEBUG_MODE_WRAP_CHILD_PATH_USING",
							childFilePath
						});
					} else if (
						this.____slothletInternal.childFilePathsPreMaterialize &&
						this.____slothletInternal.childFilePathsPreMaterialize[key]
					) {
						// Check pre-materialize mapping from collision merge
						childFilePath = this.____slothletInternal.childFilePathsPreMaterialize[key];
						this.____slothlet.debug("wrapper", {
							key: "DEBUG_MODE_WRAP_CHILD_PATH_PRE_MAT",
							childFilePath
						});
					} else {
						// Fall back to parent's filePath (will be directory path for lazy wrappers)
						childFilePath = parentMetadata?.filePath || null;
						this.____slothlet.debug("wrapper", {
							key: "DEBUG_MODE_WRAP_CHILD_PATH_FALLBACK",
							childFilePath
						});
					}
				}

				// moduleID: always prefer the PARENT/build owner (its raw base id, read from baseModuleID).
				// One buildAPI() builds exactly one module's subtree, so a child
				// VALUE shared from another mount (e.g. eager+browser re-mounting a base leaf — same function
				// object, still carrying base's metadata) must be owned by THIS mount's module. The previous
				// code used the child VALUE's own moduleID whenever it carried its own metadata, which
				// attributed re-mounted base leaves to base_slothlet and made api.remove() roll them back
				// instead of deleting them (impl:removed never fired).
				const standing = this.____slothletInternal.adoptOwner ? null : standingModule(this, key);
				// A member nobody has on record (the host wrote it, or a removal is taking it off) on a node that is another
				// module's by now: reading it records nothing.
				const unrecorded =
					standing !== null &&
					standing !== parentMetadata?.baseModuleID &&
					this.____slothlet.handlers.ownership.getCurrentOwner(`${this.____slothletInternal.apiPath}.${key}`) === null;
				if (this.____slothletInternal.adoptOwner) {
					// An in-flight ___setImpl named the module these children belong to (#525).
					childModuleId = this.____slothletInternal.adoptOwner;
				} else if (standing !== null) {
					childModuleId = standing;
				} else if (parentMetadata?.baseModuleID) {
					// The raw base id, stored verbatim — read directly rather than recovered from the composite
					// metadata tag. The composite joins the id and apiPath with the reserved MODULE_ID_SEPARATOR
					// specifically so an id may contain any character (a user `vine:abc` convention, an internal
					// `versionDispatcher:<path>` id) without being truncated on recovery (#303).
					childModuleId = parentMetadata.baseModuleID;
				} else if (this.____slothletInternal.moduleID && typeof value === "function") {
					// A node built at runtime whose metadata no lifecycle event has tagged (a member the root holds
					// in place of what a module assigned or defined on it, #2281): the module the node's own record
					// carries is who the members read off it belong to (#2541) — the placement built this node for
					// the module, whoever calls what it holds. Code members only: a data member stamped with the
					// module reads as the module's own to the reload's capture walk ("the module's, which the
					// reload builds again from its file"), and a write the module made into its own placed value is
					// dropped at the reload instead of kept (#2541's own rows, root-placement-reload-writer-records
					// and write-same-value-unloaded).
					childModuleId = this.____slothletInternal.moduleID;
				}

				const childSourceFolder = childExistingMetadata?.sourceFolder || parentMetadata?.sourceFolder || null;

				// The child's module origin (#484). A child read from the parent's own file is located the same
				// way the parent was: the parent's composed-key map first (a flattened namespace records where
				// each key came from), then the child value's identity in that file's export index, then — for a
				// member of an exported object — the parent's own exportPath extended by the key. A child from a
				// different file (a folder namespace's per-file children) is located by identity in its own file.
				// Last, for a child of a namespace that is not itself an export: the export of the child's file
				// with that name, confirmed by value — the only route for a primitive such a namespace gathered
				// from one of several files, which has no identity and no recorded per-key map.
				const parentInternal = this.____slothletInternal;
				const originIndex = this.____slothlet.handlers?.ownership;
				const sameFileAsParent = Boolean(childFilePath) && childFilePath === parentInternal.filePath;
				const keyName = typeof key === "symbol" ? null : key;
				let childExportPath = null;
				if (childFilePath && keyName !== null) {
					// The map is a plain object: only a key it holds as its own is a recorded member, never one it inherits
					// (`hasOwnProperty`, `toString`, …), which is no export path (#630).
					const memberExportPaths = sameFileAsParent ? parentInternal.memberExportPaths : null;
					const recordedMember = memberExportPaths && hasOwn(memberExportPaths, keyName) ? memberExportPaths[keyName] : undefined;
					// A child under an inline add (#1951) is built under the `synthetic:` sentinel file: its path is the
					// parent's export path extended by the key, the add's top-level named exports starting the chain, as a
					// file's exports do.
					if (typeof childFilePath === "string" && StringMethods.startsWith(childFilePath, "synthetic:")) {
						childExportPath = concatLists(parentInternal.exportPath ?? [], [keyName]);
					} else if (recordedMember) {
						childExportPath = copyList(recordedMember);
					} else if (sameFileAsParent && parentInternal.exportPath) {
						childExportPath = originIndex?.resolveExportPath(childFilePath, value) ?? concatLists(parentInternal.exportPath, [keyName]);
					} else {
						childExportPath =
							originIndex?.resolveExportPath(childFilePath, value) ??
							originIndex?.resolveExportPathByKey(childFilePath, keyName, value) ??
							null;
					}
					// The file a value was first recorded under need not be the one this child was read from: a value two files
					// hold (a re-export, a module instance a reload reused) is an export of the parent's file as well.
					if (childExportPath === null && !sameFileAsParent && typeof value === "function") {
						const fromParent = originIndex?.resolveExportPath(parentInternal.filePath, value) ?? null;
						if (fromParent !== null) {
							childFilePath = parentInternal.filePath;
							childExportPath = fromParent;
						}
					}
				}

				// Mark this value as on the descent path while its subtree is built, then unmark — so the
				// same reference reached again THROUGH this subtree (a cycle) bails, but a sibling reuse does
				// not. `finally` guarantees the unmark even if construction throws (#330).
				if (trackCycle) {
					WeakSetMethods.add(visited, value);
				}
				// An array element's path is where the element sits now, and so is the path of everything below it
				// (#603 review): a rule for `arr.0` applies to whatever is at `arr[0]`, a held reference included.
				// Only a canonical index below 2^32 - 1 is a position; "4294967295" and above are ordinary properties of the array.
				const parentIsArray = Arrays.isArray(this.____slothletInternal.impl) && isPosition(key);
				const position =
					parentIsArray || this.____slothletInternal.followsPosition
						? { parent: this, key, byIndex: parentIsArray, sourceValue: value }
						: null;
				let nestedWrapper;
				try {
					nestedWrapper = new UnifiedWrapper(this.____slothlet, {
						mode: "eager",
						// The one wrapper with an empty apiPath is the root function's leaf (unified-wrapper/root), built with its
						// children deferred; the suite builds no child below it.
						apiPath: this.____slothletInternal.apiPath
							? `${this.____slothletInternal.apiPath}.${typeof key === "symbol" ? String(key) : key}`
							: /* v8 ignore next */ String(key),
						initialImpl: childImpl,
						isCallable: typeof childImpl === "function",
						filePath: childFilePath,
						exportPath: childExportPath,
						moduleID: childModuleId,
						sourceFolder: childSourceFolder,
						// Thread the cycle-guard set so a cycle spanning this parent → descendant is detected (#330).
						__adoptVisited: visited,
						__quiet: this.____slothletInternal.heldNode === true,
						// Propagate lazy adoption down a wrap-on-set subtree so deep grafts never recurse (#329).
						deferChildAdopt,
						// A value the api was handed is data with everything in it: a child of a node that holds one holds it too, by
						// the same record, and a value handed over now brings its own (#1464).
						handed: handed ?? (holdsHanded(this.____slothletInternal) ? this.____slothletInternal.handed : null),
						// A member of a value that is data is data with it (#1464).
						// Not asked for a value handed over now: its record says it is data, and a later reuse of the node asks again.
						belowData: handed === null && (inData ?? holdsData(this.____slothletInternal, this)),
						__position: position,
						// A node standing for what a getter answered is not indexed at its file, nor is any node below it (see
						// answerNode in values).
						__unindexed: this.____slothletInternal.unindexed === true || this.____slothlet.____unindexedBuild > 0,
						// Whether the set building this child creates the member it places: the construction event carries
						// it, so the ownership subscriber registers nothing beside the set path's own created record —
						// one write, one record (#1736). Set by placeAs around a creating write, and by the run's own
						// set sink when no own member stands at the key.
						recordsCreation: this.____slothletInternal.createsMember === true || unrecorded
					});
				} finally {
					if (trackCycle) {
						WeakSetMethods.delete(visited, value);
					}
				}
				// The value the child was built from (before any clone), so a parent array can tell whether the
				// element its cached child fronts is still the one at that index (#602).
				nestedWrapper.____slothletInternal.sourceValue = value;
				nestedWrapper.____slothletInternal.instanceSource = false;
				// A child belongs to the tree of the node it was made below, whenever it is made: one a read inside a run made
				// below a node of the instance's tree (a member the module's code replaced since, a getter's answer) is the
				// instance's node, which a run borrowing the key reads as itself, never forwarding back to it at its path
				// (#1469). One made below a node a reload re-pointed was reached through that node answering as itself, and
				// answers as itself too.
				if (this.____slothletInternal.repointed !== true) {
					nestedWrapper.____slothletInternal.epoch = this.____slothletInternal.epoch;
					nestedWrapper.____slothletInternal.lazyTally = this.____slothletInternal.lazyTally;
				}
				// The node it was made below, which no file index finds it through: a read made through it in another tree finds
				// the node standing for its own object there from it (see ownObjectSite in values).
				if (nestedWrapper.____slothletInternal.unindexed === true) nestedWrapper.____slothletInternal.parentNode = this;
				// A node standing for what a run held before the instance replaced it holds what that was, and so does every node below it.
				if (this.____slothletInternal.heldNode === true) {
					nestedWrapper.____slothletInternal.heldNode = true;
					// It runs from the file the node above it does.
					if (!nestedWrapper.____slothletInternal.filePath)
						nestedWrapper.____slothletInternal.filePath = this.____slothletInternal.filePath;
					if (!nestedWrapper.____slothletInternal.moduleID)
						nestedWrapper.____slothletInternal.moduleID = this.____slothletInternal.moduleID;
				}
				// What an object assigned to the api after it was built holds is data, as the object is (#826).
				if (WeakSetMethods.has(ASSIGNED_DATA, value) || holdsAssignedData(this)) {
					nestedWrapper.____slothletInternal.assignedData = true;
					nestedWrapper.____slothletInternal.dataDepth = dataLevels(this);
				}
				// The module's own object, when the child is built from a copy of it: writes through the node reach it (#746).
				if (childImpl !== value) {
					nestedWrapper.____slothletInternal.moduleObject = moduleObjectFor(nestedWrapper, value, true);
				} else {
					// The child fronts the value itself (a class instance among others, #746): no module object, but the
					// object is still recorded for the cycle checks (#1375), which an instance's self-reference needs.
					recordObjectCycleNode(nestedWrapper, value);
					nestedWrapper.____slothletInternal.moduleObject = null;
				}
				// Return proxy to maintain consistency with external assignments
				// Children are stored as proxies on wrapper, getTrap returns them as-is
				return nestedWrapper.___createProxy();
			}

			/**
			 * Whether a definition on a node leaves the member fixed: read-only and non-configurable once applied, taking what the
			 * definition leaves out from the member as the node holds it.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {object} target - The node's proxy target.
			 * @param {string|symbol} prop - The member.
			 * @param {PropertyDescriptor} descriptor - The definition.
			 * @returns {boolean} True when the member ends up fixed.
			 * @private
			 */
			___definitionFixes(target, prop, descriptor) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/materialize", import.meta.url);
				const wrapper = this;
				const current = Reflect.getOwnPropertyDescriptor(wrapper, prop);
				const shell = target === wrapper ? undefined : Reflect.getOwnPropertyDescriptor(target, prop);
				const known = shell ?? current;
				const configurable = "configurable" in descriptor ? descriptor.configurable : known ? known.configurable : false;
				const writable =
					"writable" in descriptor
						? descriptor.writable
						: known && "value" in known
							? !(wrapper.____slothletInternal.readOnlyKeys ? SetMethods.has(wrapper.____slothletInternal.readOnlyKeys, prop) : false) &&
								(shell ? shell.writable : true)
							: false;
				return !configurable && !writable;
			}
		}
	);
}
