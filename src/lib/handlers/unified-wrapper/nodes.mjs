/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/nodes.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T04:33:25-08:00 (1798893205)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Nodes layer of the wrapper: node identity, versions and reports, module objects and what a module made, instance-class nodes and prototype handles.
 *
 * Upward services (from layers above this one, reached through the method table): FRAMEWORK_WRITES (rules),
 *  HOST_READER (views), PROTOTYPE_HANDLE_READER (views), PROTOTYPE_PATHS (views), SELF_MEMBER_VIEWS (views),
 *  SELF_VIEW_NODES (views), SELF_VIEW_READERS (views), STAND_INS (views), capturedViewChildren (views),
 *  capturedViewTargets (views), defineAdoptedAccessor (materialize), emitterOwnPrototype (views),
 *  enforceNodeReportRead (rules), frameworkWrite (rules), guardOn (membrane), hasOwn (views), holderFilePath
 *  (views), implDefault (rules), knownPrototype (membrane), memberHoldsCode (rules), recordedPrototype (run),
 *  resolveRestartTarget (rules), retireChanges (waiting), searchBudget (membrane), searchDepth (membrane),
 *  selfMemberView (views), selfModuleReader (views), selfView (views), standInNode (waiting).
 * @module @cldmv/slothlet/handlers/unified-wrapper/nodes
 * @internal
 */

import { holdsData } from "#helpers/structure-close";
import { util, EventEmitter } from "#helpers/platform";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import { copySourceOf, isCompositionLayer, layerHeldKeys, layerMethodOriginal, layerUnderlying } from "#helpers/composition";
import { isFrameworkReservedKey } from "#helpers/reserved-keys";
import { CURRENT, versionAt } from "#helpers/run-snapshot";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	filterList,
	generatorSteps,
	listPush,
	Map,
	mapEntries,
	mapList,
	MapMethods,
	Objects,
	PrototypeFunctions,
	Reflect,
	Set,
	setFrom,
	SetMethods,
	setValues,
	setToArray,
	splitText,
	String,
	StringMethods,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { engineOf } = builtinsJoinInternals("lib/handlers/unified-wrapper/nodes");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let trustedRootOwn,
	dropLeafFileRefs,
	hasOwn,
	FRAMEWORK_WRITES,
	frameworkWrite,
	SELF_VIEW_NODES,
	SELF_VIEW_READERS,
	HOST_READER,
	PROTOTYPE_HANDLE_READER,
	selfModuleReader,
	SELF_MEMBER_VIEWS,
	isIntrinsic,
	inherits,
	NODE_VALUE_OFS,
	selfMemberView,
	holderFilePath,
	selfView,
	unwrapSelfView,
	STAND_INS,
	enforceNodeReportRead,
	defineAdoptedAccessor,
	ownsPrototype,
	INTRINSICS,
	isSharedValue,
	isModuleProxy,
	isBuiltinFunction,
	memberHoldsCode,
	searchDepth,
	searchBudget,
	PROTOTYPE_PATHS,
	knownPrototype,
	guardOn,
	emitterOwnPrototype,
	isHeldPrimitive,
	implDefault,
	capturedViewChildren,
	capturedViewTargets,
	isRestartStale,
	standInNode,
	isClassInstance,
	moduleProxyRoute,
	resolveWrapper,
	registeredWrapper,
	isWrapper,
	inRunTree;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * The `valueOf` a callable node answers (#630): `Object.prototype.valueOf` on whatever it is called on, as a function's
 * own `valueOf()` answers the function, and the node when it is called detached.
 * @param {Function} node - The node's proxy.
 * @returns {Function} The method.
 * @private
 */
function valueOfFor(node) {
	let method = WeakMapMethods.get(NODE_VALUE_OF_BY_NODE, node);
	if (method) return method;
	method = function valueOf() {
		return this === undefined || this === null ? node : Reflect.apply(PrototypeFunctions.Object.valueOf, this, []);
	};
	WeakSetMethods.add(NODE_VALUE_OFS, method);
	WeakMapMethods.set(NODE_VALUE_OF_BY_NODE, node, method);
	return method;
}

/** The method {@link valueOfFor} made for each node, made once per node. @type {WeakMap<Function, Function>} @private */
const NODE_VALUE_OF_BY_NODE = new WeakMap();

/**
 * The module's own accessor a node holds for a member (one it adopted from the module's object), for a full-isolation
 * run's view to run with the view as `this`: what the getter reads and the setter writes is then what the run reads
 * and writes (see `makeRunSelf` in `handlers/unified-wrapper/run`). A class instance's accessor the node adopted
 * nothing of — it lives on the class's prototype (#589) — is found there the same way, so the instance's accessor
 * halves run as the run's too (#1394). Null for any other member, a forward the node keeps to a live value among them.
 * @param {*} node - The node, as the view reads through it.
 * @param {string|symbol} prop - The member.
 * @returns {{wrapper: object, get: (Function|undefined), set: (Function|undefined)}|null} The accessor.
 * @internal
 */
function viewAccessor(node, prop) {
	const wrapper = nodeWrapperOf(node);
	if (wrapper === null || isFrameworkReservedKey(prop)) return null;
	// A module's own Proxy — or a stand-in for one, behind a composition layer or not — answers every member with its
	// traps (see ___implAccessor): nothing of the class's is the run's to run, and the node routes through the Proxy,
	// its reads and writes alike (#1394). A member a layer holds itself is the node's own (see moduleProxyRoute),
	// so the layer answers its accessor itself and a read of it never enters the Proxy (#1394).
	const impl = wrapper.____slothletInternal?.impl;
	if (moduleProxyRoute(impl, prop) !== null) return null;
	const held = Reflect.getOwnPropertyDescriptor(wrapper, prop);
	if (held !== undefined) {
		if ("value" in held) return null;
		// A checking half a copy put here is the node's own too, although it stands for itself: the run runs it with its
		// view as `this`, like any other (see ownHalf).
		if (!ownHalf(held.get) && !ownHalf(held.set)) return null;
		const original = originalAccessor(held);
		return { wrapper, get: original.get, set: original.set };
	}
	// A class instance's own accessor is its class's: the halves the run runs are the class's own code, with the view
	// as `this`, so what the setter writes stays in the run and what the getter reads is what the run wrote. An own
	// member the instance holds that the store holds nothing of — a raw write the module made on the instance, a
	// constructor or a captured `this` reaching it — is what plain JavaScript answers instead: the member, not the
	// class's accessor over the same name. One the store holds is answered above.
	if (!isClassInstance(impl)) return null;
	// The store-held question is asked the way holdsOwnMember asks it (see holds.ownMember): never by a descriptor
	// read on a userland Proxy standing for the impl — its own, or one a layer stands in front of — a trap of the
	// proxy's would run for a question the store's members answer. The check reads the value under a layer, so the
	// refusal follows it there.
	const under = layerUnderlying(impl);
	if (util.types.isProxy(under) && !isCompositionLayer(under)) return null;
	if (hasOwn(under, prop)) return null;
	const inherited = inheritedClassAccessor(impl, prop);
	return inherited === undefined ? null : { wrapper, get: inherited.get, set: inherited.set };
}

/**
 * The accessor a holder holds at `prop`, by descriptors alone so nothing of the holder's runs to find it.
 * @param {object|Function} holder - The object to describe.
 * @param {string|symbol} prop - The member's key.
 * @returns {{descriptor: PropertyDescriptor}|null} The accessor, or null for a data member or no member.
 * @private
 */
function accessorHeld(holder, prop) {
	const held = Reflect.getOwnPropertyDescriptor(holder, prop);
	if (held === undefined) return null;
	return typeof held.get === "function" || typeof held.set === "function" ? { descriptor: held } : null;
}

/**
 * The accessor the module's own object holds at `prop` now, found by descriptors alone so nothing of the module's runs
 * to find it (#1823): `{ descriptor }` when it holds one where the node adopted its own from, and null when it holds
 * none there anymore (the accessor is gone, or a data member stands there now), as on the object the accessor was taken
 * from. `{ proxy: true }` for an impl whose own Proxy answers the key, which no descriptor can be asked of: the node
 * routes reads and writes through the Proxy itself (#1394), so the places that decide a write by this answer treat it
 * as no accessor to decide by, the way a deleted one is. A guard: a host write and a run's write to a member whose
 * Proxy reports an accessor are both handed to the Proxy's own traps before a node's accessor is asked, in eager and
 * lazy, async and live.
 *
 * The module's own object is asked first: a node built from a copy of it (see `moduleObjectOf`) adopted its accessors
 * from the copy, and it is the object the module's own code deletes or replaces one on. A node whose impl is the
 * module's value itself takes its accessor from there, and a composition layer holds the accessors adopted from it
 * itself, so each answers by its own descriptors — only the places an adoption took an accessor from are asked. Only
 * the accessors the build took from the module's own members reach here (see `MODULE_ADOPTED_ACCESSORS`): one defined
 * at runtime is the node's own, and is never answered by the module's object. An accessor the object inherits is never
 * adopted onto the node, so its writes never reach the node's own traps to be decided by one.
 *
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member's key.
 * @returns {{descriptor: PropertyDescriptor}|{proxy: boolean}|null} What the module's object holds at `prop`.
 * @internal
 *
 * @example
 * // the node adopted `gone` from `obj`; the module's file has since deleted it
 * implAccessorAt(wrapper, "gone"); // null
 */
function implAccessorAt(wrapper, prop) {
	// An accessor a merge brought onto this node from another module's object is asked of the object it came from.
	const record = adoptedRecordOf(wrapper, prop);
	if (record !== undefined && record.holder !== undefined) return accessorAtHolder(record.holder, prop);
	const moduleObject = moduleObjectOf(wrapper);

	if (moduleObject !== null) return accessorHeld(moduleObject, prop);
	const impl = wrapper.____slothletInternal.impl;
	// A node a merge gave another value (an added function) keeps the accessors it took from the one before.
	if (record !== undefined && record.from !== impl) return accessorAtHolder(objectBehind(record.from), prop);
	return accessorAtHolder(impl, prop);
}

/**
 * The object the build's copies of a value were made from (see `copySourceOf`), or the value itself.
 * @param {*} value - The value a node was built from.
 * @returns {*} The object behind it.
 * @private
 */
function objectBehind(value) {
	let root = value;
	for (let depth = 0; depth < 8; depth++) {
		const source =
			root !== null && typeof root === "object" ? (WeakMapMethods.get(RECONSTRUCTED_FROM, root) ?? copySourceOf(root)) : undefined;
		if (source === undefined) break;
		root = source;
	}
	return root;
}

/**
 * What the object each recorded accessor of a wrapper was taken from holds now, by key: the answer
 * {@link implAccessorAt} gives for each, so a run saves what decides a write at the accessors as of its start (#1823).
 * Symbol keys are included. Nothing of the module runs: only descriptors are read.
 * @param {object} wrapper - The wrapper.
 * @returns {Map<string|symbol, {descriptor: PropertyDescriptor}|{proxy: boolean}|null>|undefined} The answers, or
 *   undefined when the wrapper has no recorded accessor.
 * @internal
 *
 * @example
 * heldAccessors(wrapper).get("gone"); // null once the module's object has deleted it
 */
function heldAccessors(wrapper) {
	const records = WeakMapMethods.get(MODULE_ADOPTED_ACCESSORS, wrapper);
	if (records === undefined || MapMethods.size(records) === 0) return undefined;
	const answers = new Map();
	for (const entry of mapEntries(records)) MapMethods.set(answers, entry[0], implAccessorAt(wrapper, entry[0]));
	return answers;
}

/**
 * What an object an accessor was taken from holds at `prop` now (see {@link implAccessorAt}).
 * @param {*} holder - The object, a composition layer over it, or its Proxy.
 * @param {string|symbol} prop - The member's key.
 * @returns {{descriptor: PropertyDescriptor}|{proxy: boolean}|null} What it holds.
 * @private
 */
function accessorAtHolder(holder, prop) {
	if (holder === null || (typeof holder !== "object" && typeof holder !== "function")) return null;
	if (isCompositionLayer(holder)) {
		// A layer answers the keys it holds by descriptors; what it forwards is the value's under it, a function's own
		// accessor included, so that value is asked.
		if (!ArrayMethods.includes(layerHeldKeys(holder), prop)) return accessorAtHolder(layerUnderlying(holder), prop);
		return accessorHeld(holder, prop);
	}
	if (util.types.isProxy(holder)) return { proxy: true };
	return accessorHeld(holder, prop);
}

/**
 * The wrappers of each instance that hold a recorded accessor: what a run's window saves the answers of (#1823). Held
 * weakly, so a node removed from the instance is not kept by the list.
 * @type {WeakMap<object, Set<WeakRef<object>>>}
 * @private
 */
const ACCESSOR_NODES = new WeakMap();

/**
 * Put a wrapper on its instance's list of wrappers that hold a recorded accessor.
 * @param {object} wrapper - The wrapper.
 * @returns {void}
 * @internal
 */
function noteAccessorNode(wrapper) {
	let nodes = WeakMapMethods.get(ACCESSOR_NODES, wrapper.____slothlet);
	if (nodes === undefined) WeakMapMethods.set(ACCESSOR_NODES, wrapper.____slothlet, (nodes = new Set()));
	SetMethods.add(nodes, new WeakRef(wrapper));
}

/**
 * An instance's list of wrappers, also the subject a window's save of their answers is kept under.
 * @param {object} instance - The instance.
 * @returns {Set<WeakRef<object>>|undefined} The list.
 * @internal
 */
function accessorList(instance) {
	return WeakMapMethods.get(ACCESSOR_NODES, instance);
}

/**
 * {@link heldAccessors} for every wrapper on an instance's list, saved before the instance's code runs outside every run so
 * that a run open then keeps the accessors it started with. Only {@link accessorAtStart} reads it.
 * @param {object} instance - The instance.
 * @returns {Map<object, Map<string|symbol, *>>} The answers, by wrapper.
 * @internal
 */
function instanceAccessors(instance) {
	const saved = new Map();
	const nodes = WeakMapMethods.get(ACCESSOR_NODES, instance);
	for (const reference of setValues(nodes)) {
		const wrapper = WeakRefMethods.deref(reference);
		if (wrapper === undefined) SetMethods.delete(nodes, reference);
		else if (!wrapper.____slothletInternal.invalid) {
			const answers = heldAccessors(wrapper);
			if (answers !== undefined) MapMethods.set(saved, wrapper, answers);
		}
	}
	return saved;
}

/**
 * What the object an accessor was taken from held at `prop` when a run started: the only answer to that question
 * (#1823). The instance's save of its recorded accessors is asked first, then the node's saved version, whose own member
 * stands for one it has no answer for.
 * @param {object} wrapper - The wrapper.
 * @param {string|symbol} prop - The member's key.
 * @param {object|null|undefined} snap - The run's snapshot.
 * @param {object|null} [version=null] - The node's saved version for the run.
 * @returns {{answer: ({descriptor: PropertyDescriptor}|{proxy: boolean}|null)}|null} The answer, or null when nothing
 *   was saved, so the object is asked as it is now.
 * @internal
 */
function accessorAtStart(wrapper, prop, snap, version = null) {
	if (snap === null || snap === undefined || snap.closed) return null;
	const nodes = WeakMapMethods.get(ACCESSOR_NODES, wrapper.____slothlet);
	const saved = nodes === undefined ? CURRENT : versionAt(snap.instance, nodes, snap.base);
	const own = saved === CURRENT ? undefined : MapMethods.get(saved, wrapper);
	if (own !== undefined) return { answer: MapMethods.get(own, prop) ?? null };
	if (version === null || version === undefined) return null;
	if (version.accessors !== undefined && MapMethods.has(version.accessors, prop))
		return { answer: MapMethods.get(version.accessors, prop) };
	const member = MapMethods.get(version.members, prop);
	if (member === undefined || member.accessor === undefined) return { answer: null };
	return { answer: { descriptor: originalAccessor(member.accessor) } };
}

/**
 * Whether a wrapper holds a recorded accessor at a key.
 * @param {object} wrapper - The wrapper.
 * @param {string|symbol} key - The member's key.
 * @returns {boolean} True when it does.
 * @internal
 */
function moduleAdopts(wrapper, key) {
	return adoptedRecordOf(wrapper, key) !== undefined;
}

/**
 * What a write to an accessor the build took from a module's object is made with: the accessor that object holds, or a
 * plain data write when it holds none (#1823).
 * @param {object} wrapper - The wrapper holding the accessor.
 * @param {string|symbol} key - The member's key.
 * @param {{get?: Function, set?: Function}} descriptor - The accessor the node holds.
 * @param {{answer: *}|null} [atStart=null] - What a run started with (see {@link accessorAtStart}); null asks the object
 *   as it is now.
 * @returns {{data: true}|{get?: Function, set?: Function, replaced: boolean}|null} The decision, or null for an accessor
 *   that is the node's own.
 * @internal
 */
function moduleWriteDecision(wrapper, key, descriptor, atStart = null) {
	if (!isModuleAdoptedAccessor(wrapper, key, descriptor)) return null;
	const held = atStart !== null ? atStart.answer : implAccessorAt(wrapper, key);
	if (held === null || held.proxy === true) return { data: true };
	const own = originalAccessor(descriptor);
	return {
		get: held.descriptor.get,
		set: held.descriptor.set,
		replaced: held.descriptor.get !== own.get || held.descriptor.set !== own.set
	};
}
/**
 * The record the build made for the accessor a wrapper adopted at a key (see `MODULE_ADOPTED_ACCESSORS`).
 * @param {object} wrapper - The wrapper.
 * @param {string|symbol} key - The member's key.
 * @returns {{adopted: object, raw: object, holder?: object}|undefined} The record, or undefined.
 * @private
 */
function adoptedRecordOf(wrapper, key) {
	const records = WeakMapMethods.get(MODULE_ADOPTED_ACCESSORS, wrapper);
	return records === undefined ? undefined : MapMethods.get(records, key);
}

/**
 * Drop the record of the accessor a wrapper adopted at a key, once the node's member was deleted or defined anew: what
 * stands there after is the node's own, and the object the accessor came from decides nothing for it.
 * @param {object} wrapper - The wrapper.
 * @param {string|symbol} key - The member's key.
 * @returns {void}
 * @internal
 *
 * @example
 * dropAdoptedRecord(wrapper, "total");
 */
function dropAdoptedRecord(wrapper, key) {
	const records = WeakMapMethods.get(MODULE_ADOPTED_ACCESSORS, wrapper);
	if (records !== undefined) MapMethods.delete(records, key);
}

/**
 * The accessor that stands now where a node took one from an object it doesn't front (a merge brought it), when the
 * module replaced it there: a read then runs the getter the object holds now, as a write runs its setter (#1823).
 * @param {object} wrapper - The node's wrapper.
 * @param {string|symbol} prop - The member's key.
 * @param {PropertyDescriptor|undefined} own - The node's own descriptor there.
 * @returns {PropertyDescriptor|null} The accessor, or null when the node's own still answers.
 * @internal
 *
 * @example
 * replacedAccessor(wrapper, "total", Object.getOwnPropertyDescriptor(wrapper, "total"));
 */
function replacedAccessor(wrapper, prop, own) {
	if (own === undefined || "value" in own) return null;
	const record = adoptedRecordOf(wrapper, prop);
	if (record === undefined || (record.holder === undefined && record.from === wrapper.____slothletInternal.impl)) return null;
	if (!isModuleAdoptedAccessor(wrapper, prop, own)) return null;
	const live = implAccessorAt(wrapper, prop);
	return live === null || live.proxy === true || live.descriptor.get === originalAccessor(own).get ? null : live.descriptor;
}

/**
 * The object an accessor a wrapper holds at a key was taken from, for a copy of the member onto another node to
 * carry along (see {@link implAccessorAt}): the object a merge took it from, or else the module's own object the node
 * fronts, or the value the node holds.
 * @param {object} wrapper - The wrapper holding the accessor.
 * @param {string|symbol} key - The member's key.
 * @param {boolean} [fromImpl=false] - True when the accessor is read off the node's value rather than off the node,
 *   so no record of the node's own is needed.
 * @returns {object|undefined} The holder, or undefined when the node holds no recorded accessor there.
 * @internal
 *
 * @example
 * accessorHolderOf(fileWrapper, "total"); // the object `total` was taken from
 */
function accessorHolderOf(wrapper, key, fromImpl = false) {
	const record = adoptedRecordOf(wrapper, key);
	if (record === undefined && !fromImpl) return undefined;
	if (record !== undefined && record.holder !== undefined) return record.holder;
	const moduleObject = moduleObjectOf(wrapper);
	if (moduleObject !== null) return moduleObject;
	const impl = wrapper.____slothletInternal.impl;
	return impl !== null && (typeof impl === "object" || typeof impl === "function") ? impl : undefined;
}

/**
 * The accessor a class instance inherits for a member from its class's prototypes: the first descriptor on the chain
 * that holds a get or a set, before a language prototype is reached. Undefined when none is there — the chain holds
 * the member as data, or it ends first.
 * @param {object} impl - The instance.
 * @param {string} prop - The member.
 * @returns {PropertyDescriptor|undefined} The accessor descriptor, or undefined.
 * @private
 */
function inheritedClassAccessor(impl, prop) {
	if (prop === "__proto__") return undefined;
	let at = Reflect.getPrototypeOf(impl);
	while (at !== null && !WeakSetMethods.has(INTRINSICS, engineOf(at))) {
		const held = Reflect.getOwnPropertyDescriptor(at, prop);
		if (held !== undefined) return "value" in held ? undefined : held;
		at = Reflect.getPrototypeOf(at);
	}
	return undefined;
}

/**
 * The wrapper behind a node as a reader is handed it (see {@link isApiNode}), or null.
 * @param {*} value - The node.
 * @returns {object|null} The wrapper.
 * @internal
 */
function nodeWrapperOf(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return null;
	const node = WeakMapMethods.get(SELF_VIEW_NODES, value) ?? value;
	return resolveWrapper(node) ?? WeakMapMethods.get(capturedViewChildren, node) ?? null;
}

/**
 * Each node's proxy target, by its wrapper: what tells whether the node was closed, read without running its traps.
 * @type {WeakMap<object, object>}
 * @private
 */
const NODE_TARGETS = new WeakMap();

/**
 * The instances a `slothlet.node()` path resolution is walking on, with the walk's depth: the reads the walk makes
 * answer what slothlet already knows and start no load (#1533).
 * @type {WeakMap<object, number>}
 * @private
 */
const REPORT_WALKS = new WeakMap();

/**
 * Whether a `slothlet.node()` path resolution is walking on the instance now: the reads it makes must start no load
 * (#1533). Read without running any trap.
 * @param {object} slothlet - The instance.
 * @returns {boolean} True inside such a walk.
 * @internal
 */
function inReportWalk(slothlet) {
	return slothlet !== null && slothlet !== undefined && WeakMapMethods.has(REPORT_WALKS, slothlet);
}

/**
 * Open or close a `slothlet.node()` path resolution on the instance, around the walk (#1533).
 * @param {object} slothlet - The instance.
 * @param {number} delta - +1 to open the walk, -1 to close it.
 * @returns {void}
 * @internal
 */
function stepReportWalk(slothlet, delta) {
	const held = (WeakMapMethods.get(REPORT_WALKS, slothlet) ?? 0) + delta;
	if (held > 0) WeakMapMethods.set(REPORT_WALKS, slothlet, held);
	else WeakMapMethods.delete(REPORT_WALKS, slothlet);
}

/**
 * Whether a node takes new members now: its proxy target is open. Read without running any trap.
 * @param {*} node - The node's wrapper, or the node as read.
 * @returns {boolean} True while it does (or when it cannot be told).
 * @internal
 */
function nodeOpen(node) {
	let target = WeakMapMethods.get(NODE_TARGETS, node);
	if (target === undefined) {
		const wrapper = nodeWrapperOf(node);
		target = wrapper === null ? undefined : WeakMapMethods.get(NODE_TARGETS, wrapper);
	}
	return target === undefined || Reflect.isExtensible(target);
}

/**
 * Whether two lookups (see {@link inheritedLookup}) answer the same: the same member found, or the same end.
 * @param {{from: (object|null), described: (object|undefined)}} a - One.
 * @param {{from: (object|null), described: (object|undefined)}|undefined} b - The other.
 * @returns {boolean} True when they do.
 * @private
 */
function sameLookup(a, b) {
	if (b === undefined) return false;
	if (a.described === undefined || b.described === undefined) return a.described === b.described && a.from === b.from;
	const x = a.described;
	const y = b.described;
	return Objects.is(x.value, y.value) && x.get === y.get && x.set === y.set && "value" in x === "value" in y;
}

/**
 * The node a value read out of the api stands for: through any per-reader view (`self`'s or a captured one) to the
 * node itself, and from a node a restart replaced to the live one at its path.
 * @param {*} value - A value read out of the api.
 * @returns {*} The node, or the value itself when it is none.
 * @private
 * @example
 * reportedNode(self.math); // the api.math proxy behind the view
 */
function reportedNode(value) {
	let current = value;
	for (let guard = 0; guard < 16 && current !== null && (typeof current === "object" || typeof current === "function"); guard++) {
		const next = WeakMapMethods.get(SELF_VIEW_NODES, current) ?? WeakMapMethods.get(capturedViewTargets, current);
		if (next === undefined || next === current) break;
		// A node's own proxy is the node: a view mapping that leads off it (to the value it holds) is not followed.
		if (resolveWrapper(current) !== null && resolveWrapper(next) === null) break;
		current = next;
	}
	return liveThis(current);
}

/**
 * The node a metadata call on a value means (#918): for a stand-in a lazy node handed out for a member it had not loaded,
 * the node the stand-in reaches once that node has loaded, or while it has not, the node's wrapper with the chain below
 * it, so the call keys the metadata where the loaded node keeps it. Any other value is its own wrapper.
 * @param {*} value - A function or node, as the metadata api is handed it.
 * @returns {{wrapper: UnifiedWrapper, chain: string[]|null}|null} The wrapper, with the chain below it for a stand-in
 *   that reaches no loaded node, or null when the value is no node.
 * @internal
 *
 * @example
 * metadataNodeOf(api.calls.ping); // { wrapper: <calls>, chain: ["ping"] } before calls has loaded
 */
function metadataNodeOf(value) {
	const wrapper = resolveWrapper(value);
	if (wrapper === null) return null;
	const chain = WeakMapMethods.get(WAITING_CHAINS, value) ?? WeakMapMethods.get(WAITING_CHAINS, reportedNode(value));
	if (!chain || chain.length === 0) return { wrapper, chain: null };
	let reached;
	try {
		reached = standInNode(wrapper, chain);
	} catch {
		// A reader the rules deny what the chain reaches: the path names the node all the same.
		reached = STAND_IN_UNLOADED;
	}
	if (reached !== STAND_IN_UNLOADED && reached !== null && (typeof reached === "object" || typeof reached === "function")) {
		const reachedNode = reportedNode(reached);
		const reachedWrapper = resolveWrapper(reachedNode);
		if (reachedWrapper !== null && !WeakSetMethods.has(STAND_INS, reachedNode) && !WeakMapMethods.has(WAITING_CHAINS, reachedNode))
			return { wrapper: reachedWrapper, chain: null };
	}
	return { wrapper, chain: mapList(chain, String) };
}

/**
 * The api path the node a stand-in stands for really sits at: the wrapper it was read from and the
 * chain read below it — `victim.v` for a stand-in a module kept of `api.victim.v` before its folder
 * loaded. Null when `value` is not a stand-in (a real node resolves through its own wrapper).
 * @param {*} value - What a member holds: a stand-in, a node, or anything else.
 * @returns {string|null} The real api path, or null.
 * @private
 *
 * @example
 * standInApiPath(api.guest.x.ref); // "victim.v" while victim.v's folder is still unloaded
 */
function standInApiPath(value) {
	if (!value || (typeof value !== "object" && typeof value !== "function")) return null;
	const wrapper = resolveWrapper(value);
	if (wrapper === null) return null;
	const chain = WeakMapMethods.get(WAITING_CHAINS, value) ?? WeakMapMethods.get(WAITING_CHAINS, reportedNode(value));
	if (!chain || chain.length === 0) return null;
	return viewNodePath(value, wrapper);
}

/**
 * The api path of the node a view of `self` stands over: the node's own, or for a stand-in kept from before its folder
 * loaded, its node's path and the chain read off it.
 * @param {object} child - The view's child: a node or a stand-in.
 * @param {object} inner - The child's wrapper.
 * @returns {string} The api path.
 * @private
 *
 * @example
 * viewNodePath(standIn, wrapper); // "d.fn"
 */
function viewNodePath(child, inner) {
	const chain = WeakMapMethods.get(WAITING_CHAINS, child);
	const base = inner.____slothletInternal.apiPath;
	if (!chain || chain.length === 0) return base;
	const tail = ArrayMethods.join(mapList(chain, String), ".");
	return base ? base + "." + tail : tail;
}

/**
 * `slothlet.node(target)`: one frozen report of what slothlet knows about an api node.
 *
 * @description
 * `target` is a node (as read from the api, `self`, or a module's held reference) or its api path (a dotted string or a
 * segment array). The caller must be allowed to reach the target: the report is decided as a read of the node's own
 * path (with permissions on and read gating on), so a caller the rules deny the node is refused it.
 *
 * Reports `{ callable, file, folder, loading, materialized, mode, module, path, type }`, plus `logical` on a versioned
 * node read through its logical path and `manifest` on a node of a package mount. `type` is
 * `slothlet.types.UNMATERIALIZED` / `IN_FLIGHT` until a lazy node has loaded, then `"function"`, `"data"` or
 * `"namespace"`. `path` and `logical` are segment arrays.
 *
 * @param {object} slothlet - Slothlet instance.
 * @param {*} target - Node, dotted api path, or segment array.
 * @returns {object|undefined} The frozen report, or undefined when `target` is no api node.
 * @throws {SlothletError} PERMISSION_DENIED when the caller may not reach the target.
 * @internal
 * @example
 * nodeReport(slothlet, api.math.add).path; // ["math", "add"]
 */
function nodeReport(slothlet, target) {
	// A segment array names a path; an array-backed node (its proxy is an array too) is a node.
	if (typeof target === "string" || (Arrays.isArray(target) && resolveWrapper(reportedNode(target)) === null)) {
		const segments = typeof target === "string" ? (target === "" ? [] : splitText(target, ".")) : target;
		if (!ArrayMethods.every(segments, (segment) => typeof segment === "string" && segment !== "")) return undefined;
		if (segments.length === 0) return undefined;
		let current = slothlet.api;
		let parent = null;
		// The walk reads the live api; the reads it makes start no load (#1533): a node report describes what
		// slothlet already knows, so nothing it walks through materializes under it.
		stepReportWalk(slothlet, 1);
		try {
			for (let i = 0; i < segments.length; i++) {
				if (current === null || current === undefined || (typeof current !== "object" && typeof current !== "function")) return undefined;
				parent = current;
				current = current[segments[i]];
			}
		} finally {
			stepReportWalk(slothlet, -1);
		}
		if (current === undefined) return undefined;
		// A path that reaches plain data is reported as data of the node holding it.
		const holder = resolveWrapper(reportedNode(current));
		if (holder === null && !slothlet.handlers?.versionManager?.dispatcherOf?.(reportedNode(current))) {
			const parentWrapper = resolveWrapper(reportedNode(parent));
			if (parentWrapper === null) return undefined;
			return Objects.freeze(parentWrapper.___wrapperReport(mapList(segments, String), { value: current }));
		}
		target = current;
	}

	const node = reportedNode(target);
	const wrapper = resolveWrapper(node);
	if (wrapper === null) {
		// A version dispatcher mounted as the logical path's node itself.
		const dispatcher = slothlet.handlers?.versionManager?.dispatcherOf?.(node);
		if (!dispatcher) return undefined;
		const resolved = dispatcher.resolve();
		const resolvedWrapper = resolved ? resolveWrapper(reportedNode(resolved)) : null;
		if (!resolvedWrapper) return undefined;
		enforceNodeReportRead(resolvedWrapper, String(resolvedWrapper.____slothletInternal.apiPath ?? ""), undefined);
		const report = resolvedWrapper.___wrapperReport();
		report.logical = Objects.freeze(splitText(dispatcher.logicalPath, "."));
		return Objects.freeze(report);
	}

	const chain = WeakMapMethods.get(WAITING_CHAINS, node);
	if (chain && chain.length > 0) {
		// A stand-in for a chain below a lazy node: once the node has loaded, the report of what the chain reads as.
		const viewPath = viewNodePath(node, wrapper);
		enforceNodeReportRead(wrapper, viewPath, undefined);
		const reached = standInNode(wrapper, chain);
		if (reached !== STAND_IN_UNLOADED) {
			if (reached === undefined) return undefined;
			const reachedNode = reportedNode(reached);
			if (resolveWrapper(reachedNode) !== null && !WeakSetMethods.has(STAND_INS, reachedNode)) return nodeReport(slothlet, reachedNode);
			const base = slothlet.handlers?.versionManager?.pathSegments?.(String(wrapper.____slothletInternal.apiPath ?? "")) ?? [];
			return Objects.freeze(wrapper.___wrapperReport(concatLists(base, mapList(chain, String)), { value: reached }));
		}
		const base = slothlet.handlers?.versionManager?.pathSegments?.(String(wrapper.____slothletInternal.apiPath ?? "")) ?? [];
		return Objects.freeze(wrapper.___wrapperReport(concatLists(base, mapList(chain, String))));
	}

	enforceNodeReportRead(wrapper, String(wrapper.____slothletInternal.apiPath ?? ""), undefined);

	// A version dispatcher reports the version it resolves to for this caller, with the logical path it was read at.
	const dispatcher = slothlet.handlers?.versionManager?.dispatcherOf?.(wrapper.____slothletInternal.impl);
	if (dispatcher) {
		const logical = Objects.freeze(splitText(dispatcher.logicalPath, "."));
		const resolved = dispatcher.resolve();
		const resolvedWrapper = resolved ? resolveWrapper(reportedNode(resolved)) : null;
		if (resolvedWrapper) enforceNodeReportRead(resolvedWrapper, String(resolvedWrapper.____slothletInternal.apiPath ?? ""), undefined);
		const report = resolvedWrapper ? resolvedWrapper.___wrapperReport() : wrapper.___wrapperReport();
		report.logical = logical;
		return Objects.freeze(report);
	}
	return Objects.freeze(wrapper.___wrapperReport());
}

/**
 * The module's own getter or setter behind each half of an accessor adoption puts on a wrapper, so a
 * copy of the member onto another node runs it on the node it lands on (#585 review).
 * @type {WeakMap<Function, Function>}
 */
const ADOPTED_ACCESSORS = new WeakMap();

/**
 * The accessors the build placed on a wrapper from the module's own members (see `defineAdoptedAccessor`), by wrapper
 * and then by key: the module's own object decides a write for these (#1823) — one it deleted, or replaced with
 * another, no longer decides. Each record holds both pairs the places that decide a write hold (see
 * {@link isModuleAdoptedAccessor}): the adopted pair the node's own descriptor answers by, and the module's own pair a
 * run's view holds. An accessor defined at runtime is recorded nowhere: it is the node's own, and decides as it did.
 * @type {WeakMap<object, Map<string|symbol, {adopted: {get?: Function, set?: Function}, raw: {get?: Function, set?: Function}}>>}
 */
const MODULE_ADOPTED_ACCESSORS = new WeakMap();

/**
 * The nodes holding an accessor a merge took from another module's object, by instance: the file that object belongs to
 * does not list them (see `fileNodes`), and its code changes what they answer by. `answers` keeps which of them each
 * file's code can change (see {@link nodesMergedFrom}), until a node is noted or a noted node takes a new record.
 * @type {WeakMap<object, {nodes: Set<WeakRef<object>>, noted: WeakSet<object>, answers: Map<string, Array<WeakRef<object>>>}>}
 * @private
 */
const MERGED_ACCESSOR_NODES = new WeakMap();

/**
 * Note a node as holding an accessor taken from another module's object (see {@link MERGED_ACCESSOR_NODES}).
 * @param {object} wrapper - The node's wrapper.
 * @returns {void}
 * @internal
 *
 * @example
 * noteMergedAccessorNode(wrapper);
 */
function noteMergedAccessorNode(wrapper) {
	const instance = wrapper.____slothlet;
	let merged = WeakMapMethods.get(MERGED_ACCESSOR_NODES, instance);
	if (merged === undefined) {
		merged = { nodes: new Set(), noted: new WeakSet(), answers: new Map() };
		WeakMapMethods.set(MERGED_ACCESSOR_NODES, instance, merged);
	}
	if (!WeakSetMethods.has(merged.noted, wrapper)) {
		WeakSetMethods.add(merged.noted, wrapper);
		SetMethods.add(merged.nodes, new WeakRef(wrapper));
	}
	MapMethods.clear(merged.answers);
}

/**
 * Drop the answers kept per file when a noted node takes a new accessor record, or a new module object.
 * @param {object} wrapper - The node's wrapper.
 * @returns {void}
 * @internal
 *
 * @example
 * forgetMergedAnswers(wrapper);
 */
function forgetMergedAnswers(wrapper) {
	const merged = WeakMapMethods.get(MERGED_ACCESSOR_NODES, wrapper.____slothlet);
	if (merged !== undefined && WeakSetMethods.has(merged.noted, wrapper)) MapMethods.clear(merged.answers);
}

/**
 * The nodes of an instance holding an accessor a merge took from an object a file exports. The answer is kept per file,
 * so a later call into a file costs one lookup.
 * @param {object} instance - The instance.
 * @param {string} filePath - The file.
 * @returns {object[]} The nodes' wrappers.
 * @internal
 *
 * @example
 * nodesMergedFrom(slothlet, "/abs/api/config.mjs");
 */
function nodesMergedFrom(instance, filePath) {
	const found = [];
	const merged = WeakMapMethods.get(MERGED_ACCESSOR_NODES, instance);
	const ownership = instance.handlers?.ownership;
	if (merged === undefined || !ownership) return found;
	const kept = MapMethods.get(merged.answers, filePath);
	if (kept !== undefined) {
		for (let index = 0; index < kept.length; index++) {
			const wrapper = WeakRefMethods.deref(kept[index]);
			if (wrapper !== undefined) listPush(found, wrapper);
		}
		return found;
	}
	const answer = [];
	for (const reference of setValues(merged.nodes)) {
		const wrapper = WeakRefMethods.deref(reference);
		if (wrapper === undefined) {
			SetMethods.delete(merged.nodes, reference);
			continue;
		}
		const records = WeakMapMethods.get(MODULE_ADOPTED_ACCESSORS, wrapper);
		if (records === undefined) continue;
		for (const entry of mapEntries(records)) {
			const holder = entry[1].holder ?? wrapper.____slothletInternal.moduleObject ?? undefined;
			if (holder === undefined) continue;
			if (!ownership.resolveExportPath(filePath, holder) && !ownership.resolveMemberExportPaths(filePath, holder)) continue;
			listPush(found, wrapper);
			listPush(answer, reference);
			break;
		}
	}
	MapMethods.set(merged.answers, filePath, answer);
	return found;
}

/**
 * Whether the module's own object decides a write for a wrapper's accessor at a key (#1823): the build recorded an
 * accessor for the wrapper and key, and the descriptor in question answers by one of the pairs it recorded — the
 * adopted pair the node's own descriptor holds, or the module's own pair a run's view holds. A descriptor the build
 * wrote nothing for — one defined at runtime, on the node or copied onto it, or one a reload re-pointed — matches
 * nothing: the accessor is the node's own, and the module's object does not decide for it.
 * @param {object} wrapper - The wrapper the descriptor was read from.
 * @param {string|symbol} key - The member's key.
 * @param {{get?: Function, set?: Function}} descriptor - The accessor descriptor in question, by its halves.
 * @returns {boolean} Whether the module's own object decides a write for it.
 * @internal
 *
 * @example
 * // the node adopted `gone` from the module's object; the descriptor read off the node answers by it
 * isModuleAdoptedAccessor(wrapper, "gone", Object.getOwnPropertyDescriptor(wrapper, "gone")); // true
 */
function isModuleAdoptedAccessor(wrapper, key, descriptor) {
	const records = WeakMapMethods.get(MODULE_ADOPTED_ACCESSORS, wrapper);
	if (records === undefined) return false;
	const record = MapMethods.get(records, key);
	if (record === undefined) return false;
	return (
		(record.adopted.get === descriptor.get && record.adopted.set === descriptor.set) ||
		(record.raw.get === descriptor.get && record.raw.set === descriptor.set)
	);
}

/**
 * Whether a half is one of the node's own: a half an adoption put on a wrapper, or a checking half one of its
 * descriptions handed out, which stands for itself (see {@link checkedAccessorHalf} in materialize). A half in its
 * `self` view is taken out of the view first — a module's half is handed out as a member view, and the view comes
 * off only in the trap (#1470).
 * @param {Function} half - The half.
 * @returns {boolean} Whether it is the node's own.
 * @private
 *
 * @example
 * ownHalf(descriptor.get);
 */
function ownHalf(half) {
	return typeof half === "function" && WeakMapMethods.has(ADOPTED_ACCESSORS, unwrapSelfView(half));
}

/**
 * Whether a node has the prototype it was given through the node (`Object.setPrototypeOf(node, …)`), rather than the
 * one its value came with (see {@link ownsPrototype}).
 * @param {object} wrapper - The node's wrapper.
 * @returns {boolean} Whether it was given one.
 * @private
 */
function prototypeGiven(wrapper) {
	if (!ownsPrototype(wrapper)) return false;
	wrapper.___recordedPrototype();
	return wrapper.____slothletInternal.prototypeGiven;
}

/**
 * The module's own object a node fronts, when the node was built from a copy of it (#746): a plain object a module
 * exports, or one held inside such an object. Adoption works on a copy (see copyForComposition), so the module's object
 * stays whole, and a write made through the node is made to that object too, as a write to the object itself is. Null
 * for a node whose impl is the module's value itself (a class instance, an emitter, an array, a wrap-on-set value),
 * which takes its writes directly, and for a namespace slothlet composed (a file's module node, a folder), which is no
 * object of a module's.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {PropertyKey} [prop] - A member about to be written: null is answered for one the object does not hold
 *   because the build put a named export of the file there.
 * @param {boolean} [binding=false] - With `prop`: null is answered for a member the object has never held either, one the node
 *   alone holds (a named export the file has beside an object default), which a read of what the node held must still list.
 * @param {boolean} [replacing=false] - With `prop`: the member is being defined or deleted, so an accessor a merge brought
 *   to it no longer keeps the member from this object.
 * @returns {object|null} The module's object, or null.
 * @private
 *
 * @example
 * moduleObjectOf(resolveWrapper(api.m.config)); // the `config` object m.mjs exports
 */
function moduleObjectOf(wrapper, prop = undefined, binding = false, replacing = false) {
	const internal = wrapper.____slothletInternal;
	const object = internal.moduleObject;
	if (object === null || object === undefined || object === internal.impl) return null;
	const impl = internal.impl;
	if (impl === null || typeof impl !== "object" || Arrays.isArray(impl) || util.types.isProxy(impl)) return null;
	// A named export the build put beside an object default's members is the file's binding, not a member of the
	// default: the node holds it, and the module's object never does.
	if (prop !== undefined) {
		// An accessor a merge took from another module's object is not this object's member either, whatever it holds there.
		// A definition or a delete ends that accessor on the node, so it reaches this object as before the merge.
		const holder = replacing ? undefined : adoptedRecordOf(wrapper, prop)?.holder;
		if (holder !== undefined && holder !== object) return null;
		const origin = internal.memberExportPaths?.[prop];
		if (Arrays.isArray(origin) && origin[0] !== "default" && !hasOwn(object, prop)) return null;
		if (binding && !hasOwn(object, prop) && !SetMethods.has(moduleObjectKeys(object), prop)) return null;
	}
	return object;
}

/**
 * The plain object each reconstruction of a node's value stands for ({@link UnifiedWrapper._extractFullImpl}): the
 * module's object the node fronts, so a node rebuilt from the reconstruction (a reload reusing it) still finds it.
 * @type {WeakMap<object, object>}
 * @private
 */
const RECONSTRUCTED_FROM = new WeakMap();

/**
 * The node each module object was last built into (#1061), so a member that refers back to the object is that node,
 * also while a build is adopting the members below it and the node is not in the api yet. Kept per instance: a module
 * object lives as long as the process (Node never unloads an ES module), so a map keyed by it alone would hold every
 * instance that ever built a node from it, shut down or not (#1120). Keyed by the instance first, an entry goes when
 * its instance does.
 * @type {WeakMap<object, WeakMap<object, object>>}
 * @private
 */
const MODULE_OBJECT_NODES = new WeakMap();

/**
 * The nodes each object a node fronts was built into (#1375), module object or not — a class instance included,
 * whose node {@link moduleObjectFor} never recorded, so a member of the instance cycling back to it found no owner
 * and the build made a new node for the instance at every level, never finishing. Kept per instance, like
 * {@link MODULE_OBJECT_NODES}; a record is given up where the module-object records are (see
 * {@link releaseModuleObjectNodes}), and holds the node only while the object lives. One object can be fronted by
 * several nodes — the same instance two files or mounts share — and a member read under one of their paths must
 * answer the node at the path it was read under, so the record holds a set of the nodes and the check picks the
 * nearest ancestor of the path asked (see {@link objectNodeInCycle}).
 * @type {WeakMap<object, WeakMap<object, Set<object>>>}
 * @private
 */
const OBJECT_CYCLE_NODES = new WeakMap();

/**
 * The object whose cycle record a wrapper filled, so the record can be given up when the wrapper fronts something
 * else or is replaced (see {@link releaseModuleObjectNodes}).
 * @type {WeakMap<object, object>}
 * @private
 */
const CYCLE_OBJECT_OF = new WeakMap();

/**
 * The map of objects fronted by nodes to their nodes for one instance, made on first use when `create` is set.
 * @param {object} instance - The instance the nodes belong to.
 * @param {boolean} create - Make the map when the instance has none.
 * @returns {WeakMap<object, Set<object>>|undefined} The instance's map, or undefined.
 * @private
 */
function objectCycleNodesOf(instance, create) {
	let nodes = WeakMapMethods.get(OBJECT_CYCLE_NODES, instance);
	if (nodes === undefined && create) {
		nodes = new WeakMap();
		WeakMapMethods.set(OBJECT_CYCLE_NODES, instance, nodes);
	}
	return nodes;
}

/**
 * The map of module objects to nodes for one instance, made on first use when `create` is set.
 * @param {object} instance - The instance the nodes belong to.
 * @param {boolean} create - Make the map when the instance has none.
 * @returns {WeakMap<object, object>|undefined} The instance's map, or undefined.
 * @private
 */
function moduleObjectNodesOf(instance, create) {
	let nodes = WeakMapMethods.get(MODULE_OBJECT_NODES, instance);
	if (nodes === undefined && create) {
		nodes = new WeakMap();
		WeakMapMethods.set(MODULE_OBJECT_NODES, instance, nodes);
	}
	return nodes;
}

/**
 * The module's own object behind the value a node is built from (#746): the value itself, or what the build's copies
 * of it were copied from (see copySourceOf), when that is a plain object the node's file exports, or (`asMember`) one
 * held inside such an object. A namespace the build composed from a file's exports is no module's object, and neither
 * is a Proxy, an array, a class instance or a node.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {*} value - The value the node is built from.
 * @param {boolean} asMember - True when the value was read off the value of the node's parent.
 * @param {string|undefined} [filePath] - The file the value was exported by, when that is not the node's own `filePath`: a lazy
 *   folder is built with the folder as its path, and its one file is known only once it loads (#1282).
 * @returns {object|null} The module's object, or null.
 * @private
 */
function moduleObjectFor(wrapper, value, asMember, filePath = wrapper.____slothletInternal.filePath) {
	// The node fronts one module object at a time: whatever it registered under before goes here, so a reload that
	// gives the node a new value does not leave its record under the old module's object — which the ESM loader keeps
	// for as long as the process runs — holding the node, and the tree it holds, reachable (#1041).
	releaseModuleObjectNodes(wrapper);
	let root = value;
	for (let depth = 0; depth < 8; depth++) {
		const source =
			root !== null && typeof root === "object" ? (WeakMapMethods.get(RECONSTRUCTED_FROM, root) ?? copySourceOf(root)) : undefined;
		if (source === undefined) break;
		root = source;
	}
	if (root === null || typeof root !== "object" || util.types.isProxy(root)) return null;
	// The cycle record for the object no module owns — an instance of a class (#1375), or the array a node fronts
	// (#2072); a plain object's node answers the cycle checks without one (see {@link recordObjectCycleNode}), the
	// way it did before the record existed.
	recordObjectCycleNode(wrapper, root);
	// An array is no module's object: the record feeds the cycle checks only (#2072), and says nothing about writes.
	if (Arrays.isArray(root)) return null;
	const prototype = Reflect.getPrototypeOf(root);
	if (prototype !== null && prototype !== Objects.prototype) return null;
	const ownership = wrapper.____slothlet?.handlers?.ownership;
	if (!ownership || !filePath) return null;
	// An inline add (`api.add(path, { exports })`) is built under the `synthetic:` sentinel: what the host passed is no
	// file's export, under a name or as the default one (#1951), so only a member read off its parent is a module's
	// object. An object the node is built from directly is recorded for the cycle checks alone, which say nothing about
	// writes, so a reference back to it is its node and what a run reads of the node is taken from the node.
	const inline = typeof filePath === "string" && StringMethods.startsWith(filePath, "synthetic:");
	const own = inline
		? asMember
		: ownership.resolveExportPath(filePath, root) || (asMember && !ownership.resolveMemberExportPaths(filePath, root));
	if (own) {
		registerModuleObject(wrapper, root);
		return root;
	}
	if (inline) recordObjectCycleNode(wrapper, root, true);
	return null;
}

/**
 * Let go of the cycle record `wrapper` filled (#1375): only the wrapper the object's entry still holds gives it up,
 * so a node that stopped fronting the object — a new value, a reload, a remove, a shutdown — leaves the object's
 * answer to whichever node fronts it now. The record is keyed by the object, which the ESM loader keeps for as long
 * as the process runs, so a record left behind holds the node — and the tree it still holds — reachable.
 * @param {UnifiedWrapper} wrapper - The wrapper whose record goes.
 * @returns {void}
 * @private
 *
 * @example
 * releaseCycleNodeRecord(wrapper);
 */
function releaseCycleNodeRecord(wrapper) {
	const cycleNodes = objectCycleNodesOf(wrapper.____slothlet, false);
	const cycleObject = WeakMapMethods.get(CYCLE_OBJECT_OF, wrapper);
	if (cycleNodes !== undefined && cycleObject !== undefined) {
		const holders = WeakMapMethods.get(cycleNodes, cycleObject);
		if (holders !== undefined) {
			SetMethods.delete(holders, wrapper);
			// The object's entry goes with its last node: an empty set held nothing but the set itself.
			if (SetMethods.size(holders) === 0) WeakMapMethods.delete(cycleNodes, cycleObject);
		}
	}
	WeakMapMethods.delete(CYCLE_OBJECT_OF, wrapper);
}

/**
 * Record the object `value` is — or the one a copy of it was made from (see `copySourceOf`) — as an object `wrapper`
 * fronts, for the cycle checks (#1375): a node built from a class instance is no module's object (#746), so without
 * this record a member of the instance cycling back to it found no owner and the build made a new node for the
 * instance at every level, never finishing. An array a node fronts joins it (#2072): the array is never copied, so a
 * member of it that is the array itself is the node, and without the record the build made a new node for the array
 * at every level too. Answered by {@link objectNodeInCycle} under the same guards the module-object records answer
 * under. The object is recorded whether or not it is a module's own object: the record feeds the cycle checks only,
 * and says nothing about writes (#746).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {*} value - The value the node is built from.
 * @param {boolean} [plain=false] - Record a plain object too: one the host passed to an inline add, which no
 *   module-object record answers for (#1951).
 * @returns {object|null} The object recorded, or null when `value` is no object a node can front.
 * @private
 *
 * @example
 * const root = recordObjectCycleNode(wrapper, value);
 */
function recordObjectCycleNode(wrapper, value, plain = false) {
	// The node fronts one object at a time: whatever it recorded before goes here, so a reload that gives the node a
	// new value does not leave its record under the old object — which the ESM loader keeps for as long as the
	// process runs — holding the node (#1375, the way {@link moduleObjectFor} releases #1041's records).
	releaseCycleNodeRecord(wrapper);
	let root = value;
	for (let depth = 0; depth < 8; depth++) {
		const source =
			root !== null && typeof root === "object" ? (WeakMapMethods.get(RECONSTRUCTED_FROM, root) ?? copySourceOf(root)) : undefined;
		if (source === undefined) break;
		root = source;
	}
	if (root === null || typeof root !== "object" || util.types.isProxy(root)) return null;
	// An instance of a class (#1375), or the array a node fronts (#2072): the record answers the cycle checks for the
	// object no module owns, which an instance's self-reference and an array's need. A plain object's node answers
	// the way it did before the record existed — the module-object records and the walk decide for it, and a member
	// that refers back to the object the node above fronts reads as that node (#2266) — so a plain object keeps no
	// record.
	if (!plain && !isClassInstance(root) && !Arrays.isArray(root)) return null;
	// The record holds a set of the nodes the object was built into (see {@link OBJECT_CYCLE_NODES}): the same
	// instance two files or mounts share is fronted by one node each, and a read under one of their paths answers
	// that one (#1375).
	const holders = objectCycleNodesOf(wrapper.____slothlet, true);
	let holderSet = WeakMapMethods.get(holders, root);
	if (holderSet === undefined) {
		holderSet = new Set();
		WeakMapMethods.set(holders, root, holderSet);
	}
	SetMethods.add(holderSet, wrapper);
	WeakMapMethods.set(CYCLE_OBJECT_OF, wrapper, root);
	return root;
}

/**
 * Record that `wrapper` fronts the module's own object `object` (#746): the members the object has held since
 * slothlet first built a node from it (see {@link MODULE_OBJECT_KEYS} and {@link MODULE_OBJECT_SEEN}), and the node
 * itself, found from the object (see {@link MODULE_OBJECT_NODES}).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object} object - The module's object.
 * @returns {void}
 * @private
 */
function registerModuleObject(wrapper, object) {
	moduleObjectKeys(object);
	WeakMapMethods.set(MODULE_OBJECT_SEEN, wrapper, { object, members: moduleObjectMembers(object) });
	forgetMergedAnswers(wrapper);
	const nodes = moduleObjectNodesOf(wrapper.____slothlet, true);
	// An object two files export is fronted by a node of each: a call into either file changes what both answer by.
	const other = WeakMapMethods.get(nodes, object);
	if (other !== undefined && other !== wrapper) {
		noteMergedAccessorNode(other);
		noteMergedAccessorNode(wrapper);
	}
	WeakMapMethods.set(nodes, object, wrapper);
}

/**
 * Let go of the module-object records a replaced wrapper filled (#1041): its node entry is keyed by the module's own
 * object, which the ESM loader keeps for as long as the process runs, and its seen-members record is keyed by the
 * wrapper itself, so a reload that leaves them keeps the replaced node — and the tree it still holds — reachable for
 * the instance's whole life. The records are only ever read back through the wrapper that filled them or for a node
 * still at its path (see {@link objectNodeInCycle}), so a wrapper the reload replaced loses nothing it still answers.
 * @param {UnifiedWrapper} wrapper - The wrapper the reload replaced.
 * @param {boolean} [keepSeen] - Keep the seen-members record: a run still reading the replaced tree follows the
 *   module's object against what the node last saw, and dropping the record there makes the next read rebuild it from
 *   the object as it stands and answer the value the node was built with. A full reload keeps it for that; what
 *   #1041 must drop (the node entry and the cycle record) still goes.
 * @returns {void}
 * @internal
 *
 * @example
 * releaseModuleObjectNodes(wrapper);
 */
function releaseModuleObjectNodes(wrapper, keepSeen = false) {
	const nodes = moduleObjectNodesOf(wrapper.____slothlet, false);
	const moduleObject = wrapper.____slothletInternal?.moduleObject;
	// Only the wrapper the object's entry still holds gives it up: a reuse or a re-registration may have given the
	// object's slot to another node since, and that node's record is its own.
	if (nodes !== undefined && moduleObject !== null && moduleObject !== undefined && WeakMapMethods.get(nodes, moduleObject) === wrapper) {
		WeakMapMethods.delete(nodes, moduleObject);
	}
	// The cycle record goes with them, the same way (#1375).
	releaseCycleNodeRecord(wrapper);
	// The seen-members record goes with it, unless it is kept: a run still reading the replaced tree follows the
	// module's object against what the node last saw, and dropping the record there makes the next read rebuild it
	// from the object as it stands and answer the value the node was built with (a later change then differs from the
	// new record). A member the module changes on its object between this release and the record's next read is not
	// followed as a change where the record goes (the retained record would have compared it against what the node
	// last saw): a node a reload replaced answers nothing of its own, and where the node keeps answering (a value
	// change, which releases here and registers again just below) the record is rebuilt at once;
	// {@link objectNodeInCycle} still finds the object itself through the node's own record and walks up.
	if (!keepSeen) WeakMapMethods.delete(MODULE_OBJECT_SEEN, wrapper);
}

/**
 * Release the module-object records of every wrapper of a subtree a reload let go of, except the ones `kept` still
 * holds (see {@link releaseModuleObjectNodes}): a record is keyed by the module's own object, which the ESM loader
 * keeps for as long as the process runs, so a reload that leaves them keeps the replaced nodes — and every tree they
 * still hold — reachable for the instance's whole life (#1041).
 * @param {object} root - The replaced subtree's top, raw wrapper or proxy.
 * @param {Set<object>|null} [kept] - The wrappers the tree the reload built still holds, or null when none does.
 * @returns {void}
 * @internal
 *
 * @example
 * releaseReplacedSubtree(oldChild, keptWrappers);
 */
function releaseReplacedSubtree(root, kept = null) {
	const seen = new Set();
	const rootPath = String(resolveWrapper(root)?.____slothletInternal?.apiPath ?? "");
	const walk = (node, isChild) => {
		const wrapper = resolveWrapper(node);
		if (wrapper === null || SetMethods.has(seen, wrapper)) return;
		SetMethods.add(seen, wrapper);
		if (kept !== null && SetMethods.has(kept, wrapper)) return;
		// Only the subtree's own nodes: a node stored under the path from elsewhere (an alias, another path's live
		// node) is not the subtree's (#625) — the walk stops at it, so the records of what that node holds stay
		// (#1795): a module's change to its own object is still seen through it.
		if (isChild && !subtreeChildUnder(wrapper, rootPath)) return;
		releaseModuleObjectNodes(wrapper);
		releaseFunctionRecords(wrapper);
		for (let ofIndex = 0, ofList = Reflect.ownKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (isFrameworkReservedKey(key)) continue;
			const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
			if (descriptor !== undefined && "value" in descriptor) walk(descriptor.value, true);
		}
	};
	walk(root, false);
}

/**
 * Whether a child of a subtree walk is the subtree's own: its own api path is under the root's. The test both subtree
 * walks make (#625): a node stored under the path from elsewhere — an alias, another path's live node — is not the
 * subtree's, so the walks stop at it (see {@link releaseReplacedSubtree}); the alias stays whole, and the live node
 * keeps its records.
 * @param {object|null} child - The child wrapper, resolved.
 * @param {string} root - The subtree root's api path.
 * @returns {boolean} Whether the child's own api path is under the root's.
 * @internal
 *
 * @example
 * if (subtreeChildUnder(childWrapper, rootPath)) walkInto(childWrapper);
 */
export function subtreeChildUnder(child, root) {
	return Boolean(child && StringMethods.startsWith(String(child.____slothletInternal?.apiPath ?? ""), `${root}.`));
}

/**
 * Take the file-index references of every wrapper of a subtree the reload built but did not place out of the index
 * (see the frame-placement layer's `dropLeafFileReferences`, #1236): a rebuild's tree is indexed at its files as it
 * materializes, and a reload that keeps the nodes it finds hands its rebuilt wrappers' places to them — the rebuilt
 * wrappers' references are then duplicates of the live nodes' in every file entry they share, and left indexed they
 * grow the pass a query at the file makes by the reload. The wrappers `kept` holds keep their references.
 * @param {object} root - The discarded subtree's top, raw wrapper or proxy.
 * @param {Set<object>|null} [kept] - The wrappers the tree the reload built still holds, or null when none does.
 * @returns {void}
 * @internal
 *
 * @example
 * dropLeafFileRefsSubtree(rebuiltWrapper, keptWrappers);
 */
function dropLeafFileRefsSubtree(root, kept = null) {
	const seen = new Set();
	const walk = (node) => {
		const wrapper = resolveWrapper(node);
		if (wrapper === null || SetMethods.has(seen, wrapper)) return;
		SetMethods.add(seen, wrapper);
		if (kept !== null && SetMethods.has(kept, wrapper)) return;
		dropLeafFileRefs(wrapper);
		for (let ofIndex = 0, ofList = Reflect.ownKeys(wrapper); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (isFrameworkReservedKey(key)) continue;
			const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
			if (descriptor !== undefined && "value" in descriptor) walk(descriptor.value);
		}
	};
	walk(root);
}

/**
 * The function keys one impl registers its records under (#1041): the impl itself when it is a function, with the
 * layer's underlying function beside it for a composition layer, or an object impl's `default`.
 * @param {*} impl - The impl.
 * @returns {Set<Function>} The keys, possibly empty.
 * @private
 */
function functionRecordKeys(impl) {
	const keys = new Set();
	if (typeof impl === "function") {
		SetMethods.add(keys, impl);
		if (isCompositionLayer(impl)) SetMethods.add(keys, layerUnderlying(impl));
	} else {
		const fallback = implDefault(impl);
		if (typeof fallback === "function") SetMethods.add(keys, fallback);
	}
	return keys;
}

/**
 * Let go of the function-keyed records one wrapper holds under a set of function keys (#1041): the keys are functions
 * Node's ESM loader keeps for as long as the process runs, so a record left under them — the WeakRef and the table
 * slot it takes — stays for the instance's whole life. The wrapper's own entries go, and dead entries under the same
 * keys; an entry another live node still answers keeps.
 * @param {object} slothlet - The instance the records belong to.
 * @param {Set<Function>} keys - The function keys.
 * @param {object|undefined} proxy - The wrapper's proxy, whose references in the node tables go.
 * @param {object} wrapper - The wrapper, whose references in the impl records go.
 * @returns {void}
 * @private
 *
 * @example
 * dropFunctionRecords(slothlet, keys, proxy, wrapper);
 */
function dropFunctionRecords(slothlet, keys, proxy, wrapper) {
	for (const fn of setValues(keys)) {
		// The node tables: the wrapper's own reference goes, and a dead one; a reference another live node answers stays.
		const tables = [FUNCTION_NODES, LAYER_FRONTS];
		for (let tableIndex = 0; tableIndex < tables.length; tableIndex++) {
			const byFunction = WeakMapMethods.get(tables[tableIndex], slothlet);
			if (byFunction === undefined) continue;
			const held = MapMethods.get(byFunction, fn);
			if (held === undefined) continue;
			const target = WeakRefMethods.deref(held);
			if (target === undefined || target === proxy) MapMethods.delete(byFunction, fn);
		}
		const everyFunction = WeakMapMethods.get(FUNCTION_NODE_SETS, slothlet);
		if (everyFunction !== undefined) {
			const held = MapMethods.get(everyFunction, fn);
			if (held !== undefined) {
				const live = filterList(held, (ref) => {
					const target = WeakRefMethods.deref(ref);
					return target !== undefined && target !== proxy;
				});
				if (live.length === 0) {
					MapMethods.delete(everyFunction, fn);
					// The class-instance record goes with the last node that fronted the function: its key is a function
					// Node's loader keeps, and its value is a reference of the live instance, so no collection would
					// take it (#1041).
					const instanceRef = WeakMapMethods.get(CLASS_INSTANCES, fn);
					if (instanceRef !== undefined && WeakRefMethods.deref(instanceRef) === slothlet) {
						WeakMapMethods.delete(CLASS_INSTANCES, fn);
						(globalThis.__s1041ci ??= { writes: 0, deletes: 0 }).deletes++;
					}
				} else MapMethods.set(everyFunction, fn, live);
			}
		}
		trustedRootOwn.releaseImplRecords(slothlet, fn, wrapper);
	}
}

/**
 * Let go of the function-keyed records a released wrapper filled (#1041): its impl, the layer's underlying function
 * and an object impl's `default` are keys Node's ESM loader keeps for as long as the process runs, so a record left
 * under them — the WeakRef and the table slot it takes — stays for the instance's whole life. The wrapper's own
 * entries go, and dead entries under the same keys; an entry another live node still answers keeps. Never run for a
 * wrapper that still answers: a node taking a new value re-registers under the same keys, and its records are its
 * own until the release walk lets go of it.
 * @param {object} wrapper - The wrapper the reload released.
 * @returns {void}
 * @private
 *
 * @example
 * releaseFunctionRecords(releasedWrapper);
 */
function releaseFunctionRecords(wrapper) {
	const internal = wrapper?.____slothletInternal;
	const slothlet = wrapper?.____slothlet;
	if (internal === undefined || internal === null || !slothlet) return;
	dropFunctionRecords(slothlet, functionRecordKeys(internal.impl), internal.proxy, wrapper);
}

/**
 * Let go of the records a wrapper holds under the impl it registered before, as it registers under another (#1041):
 * called from the registration funnel, where the impl it replaces is known. The old impl is a function Node's ESM
 * loader keeps for as long as the process runs, so its entries — the WeakRef and the table slot — would stay for the
 * instance's whole life. The wrapper still answers: under the impl it takes now, which registers just after; entries
 * another live node answers are kept.
 * @param {object} wrapper - The wrapper registering under a new impl.
 * @param {*} replacedImpl - The impl the wrapper registered under before.
 * @returns {void}
 * @private
 *
 * @example
 * releaseReplacedImplRecords(wrapper, previousImpl);
 */
function releaseReplacedImplRecords(wrapper, replacedImpl) {
	const internal = wrapper?.____slothletInternal;
	const slothlet = wrapper?.____slothlet;
	if (internal === undefined || internal === null || !slothlet) return;
	dropFunctionRecords(slothlet, functionRecordKeys(replacedImpl), internal.proxy, wrapper);
}

/**
 * Drop every dead entry the instance's function-keyed node tables hold (see {@link FUNCTION_NODES},
 * {@link LAYER_FRONTS} and {@link FUNCTION_NODE_SETS}): the keys are functions Node's ESM loader keeps for as long as
 * the process runs, so an entry whose reference is dead — a node a reload replaced, whose release no walk saw — stays
 * for the instance's whole life (#1041). The tables are Maps keyed by those functions, so the sweep walks them;
 * entries another live node answers keep.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 *
 * @example
 * pruneDeadFunctionNodes(slothlet);
 */
function pruneDeadFunctionNodes(slothlet) {
	const tables = [FUNCTION_NODES, LAYER_FRONTS];
	for (let tableIndex = 0; tableIndex < tables.length; tableIndex++) {
		const byFunction = WeakMapMethods.get(tables[tableIndex], slothlet);
		if (byFunction === undefined) continue;
		for (const ofEntry of mapEntries(byFunction)) {
			if (WeakRefMethods.deref(ofEntry[1]) === undefined) MapMethods.delete(byFunction, ofEntry[0]);
		}
	}
	const everyFunction = WeakMapMethods.get(FUNCTION_NODE_SETS, slothlet);
	if (everyFunction === undefined) return;
	for (const ofEntry of mapEntries(everyFunction)) {
		const live = filterList(ofEntry[1], (ref) => WeakRefMethods.deref(ref) !== undefined);
		if (live.length === 0) {
			MapMethods.delete(everyFunction, ofEntry[0]);
			// The class-instance record of a function no live node fronts goes with the entry: its key is a function
			// Node's loader keeps, and its value is a reference of the live instance, so no collection would take it
			// (#1041).
			const instanceRef = WeakMapMethods.get(CLASS_INSTANCES, ofEntry[0]);
			if (instanceRef !== undefined && WeakRefMethods.deref(instanceRef) === slothlet) {
				WeakMapMethods.delete(CLASS_INSTANCES, ofEntry[0]);
				(globalThis.__s1041ci ??= { writes: 0, deletes: 0 }).deletes++;
			}
		} else if (live.length !== ofEntry[1].length) MapMethods.set(everyFunction, ofEntry[0], live);
	}
}

/**
 * The members each module object a node fronts has held since slothlet first built a node from it (#757), so a member
 * the module deletes from its object later is told from one the node alone holds.
 * @type {WeakMap<object, Set<string>>}
 * @private
 */
const MODULE_OBJECT_KEYS = new WeakMap();

/**
 * Whether a call on a node may have left a module's own exported object changed (#757), by the node: a node whose path
 * holds one fronting a module object is, and the answer is made once per node, whose path and module object do not
 * change (see {@link UnifiedWrapper.___frontsDirty}).
 * @type {WeakMap<object, boolean>}
 * @private
 */
const FRONTS_DIRTY = new WeakMap();

/**
 * The enumerable own members of a module's object, string-keyed and symbol-keyed.
 * @param {object} object - The module's object.
 * @returns {Array<string|symbol>} Their keys.
 * @private
 */
function listedKeys(object) {
	return filterList(Reflect.ownKeys(object), (key) => Reflect.getOwnPropertyDescriptor(object, key)?.enumerable === true);
}

/**
 * The members a module's object has held since slothlet first built a node from it (see {@link MODULE_OBJECT_KEYS}).
 * @param {object} object - The module's object.
 * @returns {Set<string|symbol>} Its keys, recorded on first sight.
 * @private
 */
function moduleObjectKeys(object) {
	let keys = WeakMapMethods.get(MODULE_OBJECT_KEYS, object);
	if (keys === undefined) {
		keys = setFrom(listedKeys(object));
		WeakMapMethods.set(MODULE_OBJECT_KEYS, object, keys);
	}
	return keys;
}

/**
 * What the module's object each node fronts held when the node was built from it, and at each member the node has
 * followed since (#757). The build decides what a node holds under a key (a collision's winner, a named export beside
 * an object default's member, a co-owner's value after a removal), so a node follows a member only when the module
 * has changed it on its object since: a member the object still holds as the build saw it is left as the build put it.
 * @type {WeakMap<UnifiedWrapper, {object: object, members: Map<string|symbol, PropertyDescriptor>}>}
 * @private
 */
const MODULE_OBJECT_SEEN = new WeakMap();

/**
 * The enumerable-or-not own members of a module's object as they are now, for {@link MODULE_OBJECT_SEEN}.
 * @param {object} object - The module's object.
 * @returns {Map<string|symbol, PropertyDescriptor>} Each member's descriptor.
 * @private
 */
function moduleObjectMembers(object) {
	const members = new Map();
	for (let ofIndex = 0, ofList = Reflect.ownKeys(object); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		MapMethods.set(members, key, Reflect.getOwnPropertyDescriptor(object, key));
	}
	return members;
}

/**
 * What {@link nodePrimitive} answers for a node holding no primitive.
 * @type {symbol}
 * @private
 */
const NO_NODE_PRIMITIVE = Symbol("slothlet.noNodePrimitive");

/**
 * The primitive a loaded node holds as its impl: a number, a string, a boolean, a bigint or a symbol. A parent hands
 * out such a value in the node's place, so only a node kept from before it loaded (a lazy folder whose only file,
 * named like it, exports a primitive by default) is still read as one (#797).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @returns {*} The primitive, or {@link NO_NODE_PRIMITIVE}.
 * @private
 */
function nodePrimitive(wrapper) {
	const internal = wrapper.____slothletInternal;
	if (internal.mode === "lazy" && !internal.state.materialized) return NO_NODE_PRIMITIVE;
	const impl = internal.impl;
	return isHeldPrimitive(impl) ? impl : NO_NODE_PRIMITIVE;
}

/**
 * Bring a node in step with the module's own object it fronts (#757), before a read, a description, a key check or a
 * listing answers from the node: one member (`prop`), or every member and the object's extensibility (`prop`
 * undefined). A node fronting no module object, the framework's own reads, and a closed node (whose members are fixed
 * on its shell, as the object's are) are left as they are.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object} target - The proxy's target.
 * @param {PropertyKey} [prop] - The member read, or undefined for all.
 * @param {boolean} [integrity=true] - With every member, whether the object's extensibility is followed too.
 * @returns {void}
 * @private
 */
function followModuleObject(wrapper, target, prop, integrity = true) {
	const internal = wrapper.____slothletInternal;
	if (internal.moduleObject === null || internal.moduleObject === undefined) return;
	// A node of a run's tree holds what the run reads: the tree as of the run's start and what the run wrote since.
	if (inRunTree(wrapper)) return;
	if (
		internal.followingModule ||
		internal.integritySyncing ||
		wrapper.____slothlet.____buildDepth > 0 ||
		MapMethods.has(FRAMEWORK_WRITES, wrapper)
	)
		return;
	if (!Reflect.isExtensible(target)) return;
	const object = moduleObjectOf(wrapper);
	if (object === null) return;
	internal.followingModule = true;
	try {
		const seen = moduleObjectKeys(object);
		// Whether the members adopted here are members of data: a question about the node, asked once for the pass.
		let inData = null;
		const holderData = () => (inData ??= holdsData(internal, wrapper));
		if (prop !== undefined) {
			wrapper.___followModuleMember(object, seen, prop, holderData);
			return;
		}
		for (let ofIndex = 0, ofList = listedKeys(object); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			wrapper.___followModuleMember(object, seen, key, holderData);
		}
		for (let ofIndex = 0, ofList = setToArray(seen); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (!hasOwn(object, key)) wrapper.___followModuleMember(object, seen, key, holderData);
		}
	} finally {
		internal.followingModule = false;
	}
	if (prop === undefined && integrity) wrapper.___followModuleIntegrity(target);
}

/**
 * Whether a data member a node reports takes a write (#749): as the module's object holds it where the node fronts
 * one, or as the node's live value holds it; a member only the node holds is written through the node, so it is
 * writable unless it was defined read-only through the node.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {PropertyKey} prop - The member's key.
 * @returns {boolean} What the member's description reports as `writable`.
 * @private
 */
function reportsWritable(wrapper, prop) {
	if (wrapper.____slothletInternal.readOnlyKeys && SetMethods.has(wrapper.____slothletInternal.readOnlyKeys, prop)) return false;
	const impl = wrapper.____slothletInternal.impl;
	const live = impl !== null && (typeof impl === "object" || typeof impl === "function") && !util.types.isProxy(impl) ? impl : null;
	const holder = moduleObjectOf(wrapper) ?? live;
	const held = holder === null ? undefined : Reflect.getOwnPropertyDescriptor(holder, prop);
	return held !== undefined && "value" in held ? held.writable === true : true;
}

/**
 * The module's own getter and setter behind an accessor descriptor, undoing an adoption's rebinding.
 * @param {PropertyDescriptor} descriptor - An accessor descriptor.
 * @returns {{get: Function|undefined, set: Function|undefined}} The original halves.
 * @private
 *
 * @example
 * originalAccessor(Object.getOwnPropertyDescriptor(wrapper, "total"));
 */
function originalAccessor(descriptor) {
	return {
		get: (descriptor.get && WeakMapMethods.get(ADOPTED_ACCESSORS, unwrapSelfView(descriptor.get))) ?? descriptor.get,
		set: (descriptor.set && WeakMapMethods.get(ADOPTED_ACCESSORS, unwrapSelfView(descriptor.set))) ?? descriptor.set
	};
}

/**
 * Each module's record of the code it made and the values handed to it (#597), by slothlet instance and then by
 * module: `{ owner, made, handedIn, exposed }`. `owner` is the first wrapper of the module seen, `made` maps each
 * value the module handed out to the stand-in it is handed out as, `handedIn` holds the values other code handed the
 * module, which are never the module's own, and `exposed` the prototypes of the classes it exports, handed out as
 * they are (see exposePrototype).
 * @type {WeakMap<object, {byID: Map<string, object>, byWrapper: WeakMap<object, object>}>}
 * @private
 */
const MAKERS = new WeakMap();

/**
 * The node whose prototype slothlet itself is reading, unchecked (see {@link heldPrototypeOf}).
 * @type {object|null}
 * @private
 */
const nodesShared = {
	__proto__: null,
	heldPrototypeRead: null
};

/**
 * The record of the module a wrapper belongs to (see {@link MAKERS}): one per module of an instance, so the same
 * value a module hands out from any of its functions is the same stand-in.
 * @param {object} wrapper - A wrapper of the module.
 * @returns {{owner: object, made: WeakMap<object, object>, madeBy: WeakMap<object, WeakMap<object, object>>|null, handedIn: WeakSet<object>, exposed: WeakSet<object>}} The module's record.
 * @private
 */
function makerOf(wrapper) {
	const slothlet = wrapper.____slothlet;
	let makers = WeakMapMethods.get(MAKERS, slothlet);
	if (!makers) WeakMapMethods.set(MAKERS, slothlet, (makers = { byID: new Map(), byWrapper: new WeakMap() }));
	const moduleID = wrapper.____slothletInternal?.moduleID;
	let maker = moduleID ? MapMethods.get(makers.byID, moduleID) : WeakMapMethods.get(makers.byWrapper, wrapper);
	// A module removed and added again under the same id is a new module: what the old one made is not its.
	if (maker && maker.owner.____slothletInternal?.invalid && maker.owner !== wrapper && !wrapper.____slothletInternal?.invalid) maker = null;
	if (!maker) {
		maker = { owner: wrapper, made: new WeakMap(), madeBy: null, handedIn: new WeakSet(), exposed: new WeakSet() };
		if (moduleID) {
			// Records of modules whose every node is gone are dropped as a new one is made, so none outlives its module.
			for (const ofEntry of mapEntries(makers.byID)) {
				const id = ofEntry[0],
					other = ofEntry[1];
				if (other.owner.____slothletInternal?.invalid) MapMethods.delete(makers.byID, id);
			}
			MapMethods.set(makers.byID, moduleID, maker);
		} else WeakMapMethods.set(makers.byWrapper, wrapper, maker);
	}
	return maker;
}

/**
 * The context a module's code runs in as its maker: the instance's (#597). A reload switches the instance to its new
 * ID only once that ID's context is set up, so the instance's ID always names a context while it runs.
 * @param {object} slothlet - The instance.
 * @returns {string|null} The context's ID, or null when the instance has none.
 * @private
 */
function makerInstanceID(slothlet) {
	const current = slothlet.instanceID;
	return current && MapMethods.has(slothlet.contextManager.instances, current) ? current : null;
}

/**
 * What stands at an api path of an instance, walked from its root through the nodes' own members, so no trap of a node
 * or of a module's Proxy runs and nothing loads. The api root alone is read through a Proxy, which it is when a root
 * file's default function makes the api callable. Past any other Proxy nothing can be read: the path is the instance's,
 * with no node to offer.
 * @param {object} slothlet - The instance.
 * @param {string} apiPath - The path.
 * @param {boolean} intoData - Whether to walk on past the last node, through an accessor and through the data of a node
 *   that has made no node for a member yet. Without it the walk ends at the first of them.
 * @returns {object|null|undefined} The node's wrapper; null when a member stands at the path with no node to offer;
 *   undefined when the instance holds nothing there.
 * @private
 */
function walkApiPath(slothlet, apiPath, intoData) {
	let current = slothlet?.api;
	// Whether the walk read through the root as a Proxy: the api is one when a root file's default function makes it
	// callable. The root is the instance's own, so it alone is read through a Proxy, and the node found that way has
	// to record the path asked for.
	let throughRoot = false;
	let inData = false;
	try {
		for (let ofIndex = 0, ofList = splitText(String(apiPath), "."); ofIndex < ofList.length; ofIndex++) {
			const segment = ofList[ofIndex];
			const holder = resolveWrapper(current) ?? current;
			if (holder === null || (typeof holder !== "object" && typeof holder !== "function")) return undefined;
			if (util.types.isProxy(holder)) {
				if (current !== slothlet.api) return null;
				throughRoot = true;
			}
			let descriptor = Reflect.getOwnPropertyDescriptor(holder, segment);
			if (descriptor === undefined) {
				if (!intoData) return undefined;
				// A member of the node's own data stands below it before the node has made a wrapper for it.
				const impl = holder.____slothletInternal?.impl;
				if (util.types.isProxy(impl)) return null;
				if (impl !== null && (typeof impl === "object" || typeof impl === "function"))
					descriptor = Reflect.getOwnPropertyDescriptor(impl, segment);
				if (descriptor === undefined) return undefined;
				inData = true;
			}
			if (!("value" in descriptor)) return null;
			current = descriptor.value;
		}
	} catch {
		// A tree that refuses to be read has nothing to offer.
		return undefined;
	}
	if (inData) return null;
	const node = resolveWrapper(current);
	if (throughRoot && node !== null && String(node.____slothletInternal.apiPath ?? "") !== String(apiPath)) return null;
	return node;
}

/**
 * The node at an api path of an instance (see {@link walkApiPath}): how the file's module node of a lazy tree, built
 * with no file of its own, is found (#726).
 * @param {object} slothlet - The instance.
 * @param {string} apiPath - The path.
 * @returns {object|null} The node's wrapper, or null when no node is there.
 * @private
 */
function nodeAtPath(slothlet, apiPath) {
	return walkApiPath(slothlet, apiPath, false) ?? null;
}

/**
 * Whether the instance's api holds a member at the path at all: a node, a value, an accessor or a member of a node's
 * data, as any read of the path resolves (see {@link walkApiPath}).
 * @param {object} slothlet - The instance.
 * @param {string} apiPath - The path.
 * @returns {boolean} Whether it is.
 * @private
 */
function holdsMemberAt(slothlet, apiPath) {
	return walkApiPath(slothlet, apiPath, true) !== undefined;
}

const FUNCTION_NODES = new WeakMap();

/**
 * The node a function stands for in one instance, from a table of {@link FUNCTION_NODES} or `LAYER_FRONTS`: the
 * instance's map of function → reference to its node, read with the functions taken at load.
 * @param {WeakMap<object, WeakMap<Function, WeakRef<object>>>} table - The table.
 * @param {object} slothlet - The instance.
 * @param {Function} fn - The function.
 * @returns {object|undefined} The node, or undefined when none is held.
 * @private
 */
function nodeRefOf(table, slothlet, fn) {
	const byFunction = WeakMapMethods.get(table, slothlet);
	const reference = byFunction === undefined ? undefined : MapMethods.get(byFunction, fn);
	return reference === undefined ? undefined : WeakRefMethods.deref(reference);
}

/**
 * The node fronting each function slothlet laid a layer over (a folder's or a mount's default function, see
 * {@link recordFunctionNode}), per instance, held weakly as {@link FUNCTION_NODES} is.
 * @type {WeakMap<object, WeakMap<Function, WeakRef<Function>>>}
 * @private
 */
const LAYER_FRONTS = new WeakMap();

/**
 * Every node fronting each function of a module's, per instance (#667): a class exported under two names
 * (`export { Foo, Foo as Alias }`) has a node at each. Held weakly, as {@link FUNCTION_NODES} is.
 * @type {WeakMap<object, WeakMap<Function, Array<WeakRef<Function>>>>}
 * @private
 */
const FUNCTION_NODE_SETS = new WeakMap();

/**
 * The site of the `prototype` of every node fronting the class whose own prototype `prototype` is (#667), found by
 * descriptors alone as {@link prototypeClassNode} finds the first: one per name the class is exported as. Empty
 * for any other prototype.
 * @param {object} slothlet - The instance.
 * @param {*} prototype - The prototype.
 * @returns {Array<{parts: string[], key: string, prop: string|null}>} The sites.
 * @private
 */
function classPrototypeSites(slothlet, prototype) {
	if (prototypeClassNode(slothlet, prototype) === undefined) return [];
	const owner = Reflect.getOwnPropertyDescriptor(prototype, "constructor").value;
	const sites = [];
	for (
		let ofIndex = 0,
			ofList =
				(WeakMapMethods.get(FUNCTION_NODE_SETS, slothlet) == null
					? undefined
					: MapMethods.get(WeakMapMethods.get(FUNCTION_NODE_SETS, slothlet), owner)) ?? [];
		ofIndex < ofList.length;
		ofIndex++
	) {
		const ref = ofList[ofIndex];
		const node = WeakRefMethods.deref(ref);
		if (node === undefined) continue;
		const site = prototypeSiteOf(resolveWrapper(node), "prototype");
		if (!ArrayMethods.some(sites, (known) => known.key === site.key)) listPush(sites, site);
	}
	return sites;
}

/**
 * The node fronting the class whose own prototype `prototype` is (#667), found by descriptors alone so none of the
 * module's code runs to find it: the prototype's own `constructor` is a class a node of the instance fronts, and that
 * class's own `prototype` is this prototype. `undefined` for any other prototype.
 * @param {object} slothlet - The instance.
 * @param {*} prototype - The prototype.
 * @returns {Function|undefined} The class's node.
 * @private
 */
function prototypeClassNode(slothlet, prototype) {
	if (prototype === null || typeof prototype !== "object" || util.types.isProxy(prototype)) return undefined;
	const owner = Reflect.getOwnPropertyDescriptor(prototype, "constructor")?.value;
	if (typeof owner !== "function" || util.types.isProxy(owner)) return undefined;
	if (Reflect.getOwnPropertyDescriptor(owner, "prototype")?.value !== prototype) return undefined;
	return nodeRefOf(FUNCTION_NODES, slothlet, owner);
}

/**
 * A class's prototype, or an instance's, as a node hands it to whoever reads it (#667): its handle at the node's path
 * ({@link prototypeHandle}), the same to every module and to the host, so each read and change through it is
 * decided at that path for whoever makes it, and each prototype further up its chain is its own class's handle. The path
 * is recorded, so a holder handing the object on hands it as reading it there would ({@link prototypeHandedTo}).
 * @param {UnifiedWrapper} wrapper - The node it is read through: the class's, or the instance's.
 * @param {*} prototype - The prototype.
 * @param {string|null} prop - The key it is read under (`"prototype"`), or null for an instance's own prototype.
 * @returns {*} What the reader is handed.
 * @private
 */
function prototypeForReader(wrapper, prototype, prop) {
	if (prototype === null || typeof prototype !== "object") return prototype;
	const slothlet = wrapper.____slothlet;
	// The site is kept per node, so recording it costs no path built per read, with the permission system on or off.
	const site = prototypeSiteOf(wrapper, prop);
	recordPrototypePath(slothlet, prototype, site);
	// Code nothing could refuse an access through it holds the object itself, as plain JS hands it.
	if (readerHoldsPrototype(slothlet, selfModuleReader(slothlet), prototype, site.parts)) return prototype;
	return prototypeHandleAt(slothlet, prototype, site);
}

/**
 * The handle of a class's prototype, or an instance's, at the path it is reached at: one object per prototype and path,
 * handed to every module and to the host alike, as a node is. It reads, lists and calls as the prototype does, and each
 * access is decided for whoever makes it at the time ({@link PROTOTYPE_HANDLE_READER}): a private member the prototype
 * holds is the owning module's, read and created by that module's code alone, and a change through the handle is held to
 * the ownership and write rules at its path. A class exported under two names has a handle at each, each decided at its
 * own path. A prototype no module made (`Object.prototype`, Node's own) and one that is itself a Proxy are handed out as
 * they are.
 * @param {object|null} slothlet - The instance.
 * @param {*} prototype - The prototype, as the module holds it.
 * @param {{parts: string[], key: string, prop: string|null}|null} site - The site it is reached at; null for one handed
 *   on with no path of its own (see {@link prototypeHandleFor}).
 * @returns {*} The handle, or the prototype itself.
 * @private
 */
function prototypeHandleAt(slothlet, prototype, site) {
	if (!slothlet || prototype === null || typeof prototype !== "object") return prototype;
	if (util.types.isProxy(prototype) || WeakSetMethods.has(INTRINSICS, engineOf(prototype)) || isSharedValue(prototype)) return prototype;
	// A prototype no class a node exports owns and holding none of a module's code (an object the host gave a node as
	// its prototype) is data, and is handed out as it is.
	if (
		classPrototypeSites(slothlet, prototype).length === 0 &&
		!memberHoldsCode(prototype, searchDepth(slothlet) + 1, searchBudget(slothlet))
	)
		return prototype;
	if (site === null) return selfMemberView(prototype, PROTOTYPE_HANDLE_READER, slothlet, null);
	return selfMemberView(prototype, PROTOTYPE_HANDLE_READER, slothlet, site.parts);
}

/**
 * Whether a reader is handed a prototype of a module's as the object itself rather than its handle (#667): code nothing
 * could refuse an access through it. That is the host, every reader while the permission system is off or disabled, and
 * the module the prototype belongs to (the module owning the path the class, or the instance, is exported at, whose
 * private members module privacy lets it reach) while no write rule could refuse it a write at the prototype's path or
 * beneath it. Any other reader gets the
 * handle, which decides each access for whoever makes it.
 * @param {object|null} slothlet - The instance.
 * @param {object|null|undefined} reader - Who reads: a module's wrapper, the host (`null` or {@link HOST_READER}), or a
 *   reader standing for no module.
 * @param {object} prototype - The prototype, as the module holds it.
 * @param {string[]|null} [parts=null] - The path it is read at, when it is read at one.
 * @returns {boolean} True when the reader gets the object itself.
 * @private
 */
function readerHoldsPrototype(slothlet, reader, prototype, parts = null) {
	if (!slothlet || !guardOn(slothlet)) return true;
	if (reader === null || reader === undefined || reader === HOST_READER) return true;
	const readerFile = reader?.____slothletInternal?.filePath ?? null;
	if (!readerFile) return false;
	// The module a prototype belongs to is the one exporting its class, or, for a class no node exports, the one holding
	// the instance whose prototype it is.
	let sites = prototype !== null && typeof prototype === "object" ? classPrototypeSites(slothlet, prototype) : [];
	if (sites.length === 0 && parts !== null && parts.length > 0) sites = [{ parts }];
	if (sites.length === 0 && prototype !== null && typeof prototype === "object") sites = knownPrototype(slothlet, prototype)?.sites ?? [];
	if (sites.length === 0) return false;
	// The module owning each site, as the ownership rule decides a write there, whose code module privacy lets reach the
	// private members held there, and no write rule for which could refuse a write at the site or beneath it (a deny on
	// its own prototype's member, say): the object itself would take no check of its own.
	const permissionManager = slothlet.handlers.permissionManager;
	const apiManager = slothlet.handlers.apiManager;
	const readerPath = String(reader.____slothletInternal.apiPath ?? "");
	// Held as itself, the prototype hands its `constructor` out with no node's checks around it: not while the rules could
	// refuse the reader a read of that function's members (a deny on the class's own member, say).
	if (prototype !== null && typeof prototype === "object" && constructorReadMayRefuse(slothlet, readerPath, prototype)) return false;
	return ArrayMethods.every(sites, (site) => {
		const sitePath = ArrayMethods.join(site.parts, ".");
		if (!apiManager.ownsPath(site.parts, reader)) return false;
		if (!permissionManager.mayReachPrivate(readerPath, sitePath, readerFile, holderFilePath(slothlet, site.parts))) return false;
		return permissionManager.writeSubtree(readerPath, sitePath) !== "deny";
	});
}

/**
 * A prototype's handle as a reader is handed it (#667): the object behind it to a reader that holds it so
 * ({@link readerHoldsPrototype}), and the handle to any other. Anything that is no handle is returned as is.
 * @param {object|null} slothlet - The instance.
 * @param {object|null|undefined} reader - Who reads.
 * @param {*} shown - What would be handed out.
 * @returns {*} What the reader gets.
 * @private
 */
function prototypeForHolder(slothlet, reader, shown) {
	if (shown === null || (typeof shown !== "object" && typeof shown !== "function")) return shown;
	const record = WeakMapMethods.get(SELF_MEMBER_VIEWS, shown);
	if (record?.reader !== PROTOTYPE_HANDLE_READER) return shown;
	const instance = slothlet ?? record.slothlet;
	// A class no node stands for, shared as its prototype's handle is, stands for that prototype.
	const prototype = typeof record.value === "function" ? Reflect.getOwnPropertyDescriptor(record.value, "prototype")?.value : record.value;
	const parts = record.parts.length > 0 ? record.parts : null;
	return readerHoldsPrototype(instance, reader, prototype, parts) ? record.value : shown;
}

/**
 * The handle a prototype of a module's reaches a holder as when it is handed on with no path of its own (a module
 * holding the object itself hands it on, an instance reports it): the handle at the one path it is known at, the
 * `prototype` of its class when the class is exported under one name; for a class exported under several names, a
 * handle deciding each change at every one of them, as reading it at each would.
 * @param {object} slothlet - The instance.
 * @param {object} prototype - The prototype.
 * @param {Array<{parts: string[], key: string, prop: string|null}>} sites - Where it is known to be read.
 * @returns {*} The handle.
 * @private
 */
function prototypeHandleFor(slothlet, prototype, sites) {
	const classSites = classPrototypeSites(slothlet, prototype);
	if (classSites.length === 1) return prototypeHandleAt(slothlet, prototype, classSites[0]);
	if (classSites.length === 0 && sites.length === 1) return prototypeHandleAt(slothlet, prototype, sites[0]);
	return prototypeHandleAt(slothlet, prototype, null);
}

/**
 * The site of a class's `prototype` an instance's prototype is reported at: of the names the class is exported as, the
 * one that is the class's own `name`, else the first. A class exported under one name has that one.
 * @param {object} slothlet - The instance.
 * @param {object} prototype - The class's prototype.
 * @returns {{parts: string[], key: string, prop: string|null}|undefined} The site, or `undefined` for no class a node exports.
 * @private
 */
function classSiteOf(slothlet, prototype) {
	const sites = classPrototypeSites(slothlet, prototype);
	if (sites.length < 2) return sites[0];
	const name = Reflect.getOwnPropertyDescriptor(Reflect.getOwnPropertyDescriptor(prototype, "constructor").value, "name")?.value;
	return ArrayMethods.find(sites, (site) => site.parts[site.parts.length - 2] === name) ?? sites[0];
}

/**
 * The site a node reports a prototype at, per node and key: its path's segments, with the key appended when there is
 * one, and that path as a string. Kept while the node keeps its path.
 * @type {WeakMap<UnifiedWrapper, {apiPath: string, byProp: Map<string|null, {parts: string[], key: string, prop: string|null}>}>}
 * @private
 */
const PROTOTYPE_SITES = new WeakMap();

/**
 * The site a node reports a prototype at under `prop` (see {@link PROTOTYPE_SITES}).
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {string|null} prop - The key (`"prototype"`), or null for an instance's own prototype.
 * @returns {{parts: string[], key: string, prop: string|null}} The site. Its `parts` are shared: never change them.
 * @private
 */
function prototypeSiteOf(wrapper, prop) {
	const apiPath = String(wrapper.____slothletInternal.apiPath ?? "");
	let sites = WeakMapMethods.get(PROTOTYPE_SITES, wrapper);
	if (sites === undefined || sites.apiPath !== apiPath)
		WeakMapMethods.set(PROTOTYPE_SITES, wrapper, (sites = { apiPath, byProp: new Map() }));
	let site = MapMethods.get(sites.byProp, prop);
	if (site === undefined) {
		const parts = filterList(splitText(apiPath, "."), Boolean);
		if (prop !== null) listPush(parts, prop);
		site = { parts, key: ArrayMethods.join(parts, "."), prop };
		MapMethods.set(sites.byProp, prop, site);
	}
	return site;
}

/**
 * An instance's own record of a prototype of a module's (see {@link PROTOTYPE_PATHS}), or `undefined` when it has none.
 * With no instance given, the record of the instance that recorded the prototype first.
 * @param {object|null|undefined} slothlet - The instance.
 * @param {object} prototype - The prototype.
 * @returns {{slothlet: object, sites: Map<string, {parts: string[], key: string, prop: string|null}>, others: WeakMap<object, object>|null}|undefined} The record.
 * @private
 */
function prototypeRecordOf(slothlet, prototype) {
	const first = WeakMapMethods.get(PROTOTYPE_PATHS, prototype);
	if (first === undefined || !slothlet || first.slothlet === slothlet) return first;
	return first.others === null ? undefined : WeakMapMethods.get(first.others, slothlet);
}

/**
 * Record a path a prototype of a module's is read at (see {@link PROTOTYPE_PATHS}).
 * @param {object} slothlet - The instance.
 * @param {object} prototype - The prototype.
 * @param {{parts: string[], key: string, prop: string|null}} site - The site it is read at.
 * @returns {void}
 * @private
 */
function recordPrototypePath(slothlet, prototype, site) {
	if (!slothlet || prototype === null || typeof prototype !== "object") return;
	let record = prototypeRecordOf(slothlet, prototype);
	if (record == null ? undefined : MapMethods.has(record.sites, site.key)) return;
	if (WeakSetMethods.has(INTRINSICS, engineOf(prototype)) || isSharedValue(prototype)) return;
	if (record === undefined) {
		record = { slothlet, sites: new Map(), others: null };
		const first = WeakMapMethods.get(PROTOTYPE_PATHS, prototype);
		if (first === undefined) WeakMapMethods.set(PROTOTYPE_PATHS, prototype, record);
		else WeakMapMethods.set((first.others ??= new WeakMap()), slothlet, record);
	}
	MapMethods.set(record.sites, site.key, site);
}

/**
 * The handle of a prototype of a module's reached with no path of its own (an instance's prototype, one handed on): see
 * {@link prototypeHandleFor}. Anything not known as a prototype of a module's is returned as it is.
 * @param {object|null} slothlet - The instance, when known.
 * @param {*} value - The value.
 * @returns {*} The handle, or the value.
 * @private
 */
function prototypeHandleOf(slothlet, value) {
	const known = knownPrototype(slothlet, value);
	if (known === undefined || known.sites.length === 0) return value;
	return prototypeHandleFor(known.slothlet, value, known.sites);
}

/**
 * A prototype of a module's as it reaches a module when a module holding the object itself hands it on (#667): as a
 * return value, an argument, an event, a thrown error, or inside any of them. While the permission system is on it is
 * its handle ({@link prototypeHandleOf}), whoever it reaches, so each access is decided for whoever makes it.
 * Anything else, and everything while the system is off, passes as it is.
 * @param {*} value - The value handed on.
 * @param {object|null} reader - Who it reaches.
 * @param {object|null} [slothlet] - The instance it crossed in, when known.
 * @returns {*} What the reader gets.
 * @private
 */
function prototypeHandedTo(value, reader, slothlet = null) {
	if (slothlet && !guardOn(slothlet)) return value;
	const known = knownPrototype(slothlet, value);
	if (known === undefined || known.sites.length === 0) return value;
	if (!guardOn(known.slothlet)) return value;
	// The host, and the module the prototype belongs to, hold it as it is, as plain JS hands it on.
	if (readerHoldsPrototype(known.slothlet, reader, value)) return value;
	return prototypeHandleFor(known.slothlet, value, known.sites);
}

/**
 * Each class of a module's a node fronts, with the instance it belongs to (#667): a prototype handed on before anything
 * read it is told by its class, wherever it turns up.
 * @type {WeakMap<Function, WeakRef<object>>}
 * @private
 */
const CLASS_INSTANCES = new WeakMap();

/**
 * The wrapper of the api node a value is, or is a per-reader view of (a view `self` or a captured reference hands a
 * module), or null for any other value. Only the registries are read, so none of the value's traps run.
 * @param {*} value - The value.
 * @returns {UnifiedWrapper|null} The node's wrapper.
 * @private
 */
function viewedNodeWrapper(value) {
	let current = value;
	for (let depth = 0; depth < 4 && current !== null && (typeof current === "object" || typeof current === "function"); depth++) {
		const wrapper = registeredWrapper(current);
		if (wrapper) return wrapper;
		current = WeakMapMethods.get(capturedViewNodes, current) ?? WeakMapMethods.get(SELF_VIEW_NODES, current);
	}
	return null;
}

/**
 * Who a wrapper's module is, for the guard: its module id, or the wrapper itself when it has none.
 * @param {object|null} wrapper - A wrapper.
 * @returns {string|object|null} The key.
 * @private
 */
function moduleKey(wrapper) {
	if (!wrapper?.____slothletInternal) return null;
	return wrapper.____slothletInternal.moduleID ?? wrapper;
}

/**
 * Whether a prototype's own `constructor` is a function an api node stands for (the api root's function, or one a node
 * fronts) whose members the rules could refuse the reader a read of: held as itself, the prototype would hand the
 * function out with no node's checks around it. Found by descriptors alone, so none of the module's code runs.
 * @param {object} slothlet - The instance.
 * @param {string} readerPath - The reader's api path.
 * @param {object} prototype - The prototype.
 * @returns {boolean} True when a read could be refused.
 * @private
 */
function constructorReadMayRefuse(slothlet, readerPath, prototype) {
	const constructor = Reflect.getOwnPropertyDescriptor(prototype, "constructor")?.value;
	if (typeof constructor !== "function") return false;
	const root = slothlet.api;
	let path;
	if (typeof root === "function" && (root === constructor || layerUnderlying(root) === constructor)) path = "";
	else {
		const node = nodeRefOf(FUNCTION_NODES, slothlet, constructor) ?? nodeRefOf(LAYER_FRONTS, slothlet, constructor);
		if (node === undefined) return false;
		path = String(resolveWrapper(node)?.____slothletInternal.apiPath ?? "");
	}
	return slothlet.handlers.permissionManager.readMayRefuseBeneath(readerPath, path);
}

/**
 * The prototype site each node holding a class instance found, with what it was found for (see
 * {@link instancePrototypeSite}).
 * @type {WeakMap<UnifiedWrapper, {impl: object, current: object|null|undefined, apiPath: string, found: object|undefined}>}
 * @private
 */
const INSTANCE_PROTOTYPE_SITES = new WeakMap();

/**
 * The stand-in for a prototype withheld from a reader, per node: see {@link withheldPrototype}.
 * @type {WeakMap<UnifiedWrapper, {nearest: object, standIn: object}>}
 * @private
 */
const WITHHELD_PROTOTYPES = new WeakMap();

/**
 * The member nodes an instance's node built for the class its instance was made by, keyed by that node's wrapper
 * (see {@link instanceClassNode}).
 * @type {WeakMap<UnifiedWrapper, {fn: Function, node: Function}>}
 * @private
 */
const INSTANCE_CLASS_NODES = new WeakMap();

/**
 * The class of the instance a node fronts, as a member node of that node, when the class is the module's code and no
 * node of the instance fronts it (#667): an instance whose module keeps its class to itself answers `constructor` with
 * it, as the plain instance does. Built once per node and class, so `inst.constructor === inst.constructor` holds.
 * Null for a node fronting no instance held as the module holds it, or one whose class is not the module's.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {Function|null} [instanceClass] - The class, when the instance answered it itself (a `constructor` accessor
 *   of its prototype's, run as the module); found by descriptors otherwise.
 * @returns {Function|null} The class's member node, or null.
 * @private
 */
function instanceClassNode(wrapper, instanceClass = wrapper.___heldInstanceClass()) {
	if (instanceClass === null) return null;
	if (isIntrinsic(instanceClass) || isBuiltinFunction(instanceClass) || isSharedValue(instanceClass)) return null;
	const held = WeakMapMethods.get(INSTANCE_CLASS_NODES, wrapper);
	if (held?.fn === instanceClass) return held.node;
	const node = wrapper.___createChildWrapper("constructor", instanceClass);
	if (typeof node !== "function") return null;
	// Its node sits at the instance's `constructor`, but answers the class's own name, as the class does; a `name` the
	// class computes (a static getter) is its code, and the node keeps the name its path gives.
	const name = Reflect.getOwnPropertyDescriptor(instanceClass, "name");
	if (name && "value" in name && typeof name.value === "string") resolveWrapper(node).____slothletInternal.className = name.value;
	WeakMapMethods.set(INSTANCE_CLASS_NODES, wrapper, { fn: instanceClass, node });
	return node;
}

/**
 * The object and each prototype above it, once each. A proxy's `getPrototypeOf` may legally return an object
 * already visited (itself, or an earlier link), which a plain walk would follow forever.
 *
 * @param {object} start - The object whose chain is walked.
 * @returns {Generator<object>} The chain, nearest first.
 * @private
 *
 * @example
 * [...prototypeChain([])]; // [[], Array.prototype, Object.prototype]
 */
function* prototypeChain(start) {
	const seen = new Set();
	for (
		let holder = start;
		holder !== null && holder !== undefined && !SetMethods.has(seen, holder);
		holder = Reflect.getPrototypeOf(holder)
	) {
		SetMethods.add(seen, holder);
		yield holder;
	}
}

/**
 * The path a node answers a cycle from: its own, when the node is live, belongs to the instance, and stands at the
 * path asked or above it.
 * @param {object|undefined} node - The node's wrapper.
 * @param {object} instance - The instance asking.
 * @param {string} path - The path asked.
 * @returns {string|null} The node's path, or null when the node does not answer for `path`.
 * @private
 *
 * @example
 * const at = pathAtOrAbove(owner, wrapper.____slothlet, "syn.x.peer");
 */
function pathAtOrAbove(node, instance, path) {
	if (node === undefined || node.____slothlet !== instance || node.____slothletInternal.invalid) return null;
	const at = String(node.____slothletInternal.apiPath ?? "");
	return at === path || (at !== "" && StringMethods.startsWith(path, `${at}.`)) ? at : null;
}

/**
 * The node an object member of a node stands for when the object is the module's object behind the node or behind an
 * ancestor (#1061): in plain JS `o.loop === o`, so `api.thing.loop` is `api.thing`, and a member referring further up
 * (`tree.child.up = tree`) is the node further up, as {@link nodeInCycle} does for a function. An array member that is
 * the array the node fronts answers the node the same way (#2072). Only the node's own path and the paths above it
 * count, so an object two files share is never taken for a cycle.
 * @param {object} wrapper - The node holding the member.
 * @param {object} member - The member's value.
 * @param {boolean} walkUp - Look at the nodes the api holds above the node.
 * @returns {object|null} The node's wrapper, or null.
 * @private
 */
function objectNodeInCycle(wrapper, member, walkUp) {
	if (wrapper.____slothletInternal.moduleObject === member) return wrapper;
	const path = String(wrapper.____slothletInternal.apiPath ?? "");
	const nodes = moduleObjectNodesOf(wrapper.____slothlet, false);
	let owner = nodes === undefined ? undefined : WeakMapMethods.get(nodes, member);
	// The object no module owns — an instance of a class (#1375), or an object an inline add was given (#1951): the
	// nodes it fronts are the ones the cycle record holds, and the answer is the node at the path asked — the same
	// path, or the nearest ancestor's, since the same object two files or mounts share is fronted by one node each and
	// a read under one of their paths answers that one. No other plain object has a cycle record: its node answers
	// through the module-object records above, the way it did before the record existed, and a member read of it stays
	// a view held to the path it was read at, so a write through it is checked at that path. An array joins the
	// instance (#2072): the array a node fronts is never copied, so a member of it that is the array itself is the
	// node — a new node below would open another level on every read, and no read, print or copy of the array would
	// finish.
	// A module-object record a reload left behind can hold the object's slot at a path that is neither the
	// member's own nor above it — the ring of #2005 leaves the slot with the other mount's node — and the record
	// then hides the cycle record's answer, which the nodes of the walk filled as each was built (a node records
	// itself before its subtree is walked, while its module-object record is written only once the walk under it
	// is done). The check asks the cycle record whenever the slot does not answer, so a rebuild answers the
	// member with the node its own walk placed above it, as the add's walk does.
	if (pathAtOrAbove(owner, wrapper.____slothlet, path) === null && member !== null && typeof member === "object") {
		const internal = wrapper.____slothletInternal;
		if ((isClassInstance(member) || Arrays.isArray(member)) && (member === internal.impl || member === layerUnderlying(internal.impl)))
			return wrapper;
		let key = member;
		for (let depth = 0; depth < 8; depth++) {
			const source =
				key !== null && typeof key === "object" ? (WeakMapMethods.get(RECONSTRUCTED_FROM, key) ?? copySourceOf(key)) : undefined;
			if (source === undefined) break;
			key = source;
		}
		const cycleNodes = objectCycleNodesOf(wrapper.____slothlet, false);
		const holders = cycleNodes === undefined ? undefined : WeakMapMethods.get(cycleNodes, key);
		if (holders !== undefined) {
			let atLength = -1;
			for (const holder of setValues(holders)) {
				const at = pathAtOrAbove(holder, wrapper.____slothlet, path);
				if (at === null) continue;
				if (at === path) return wrapper;
				if (at.length >= atLength) {
					owner = holder;
					atLength = at.length;
				}
			}
		}
	}
	const at = pathAtOrAbove(owner, wrapper.____slothlet, path);
	if (at !== null) return at === path ? wrapper : owner;
	if (!walkUp) return null;
	const segments = splitText(path, ".");
	for (let depth = segments.length - 1; depth > 0; depth--) {
		const node = nodeAtPath(wrapper.____slothlet, ArrayMethods.join(copyList(segments, 0, depth), "."));
		if (node === null) continue;
		if (node.____slothletInternal.moduleObject === member) return node;
		// The node an ancestor path holds fronts the member's value itself: an instance's node has no module object
		// for the walk to find it by (#1375), so the same own-answer the top of the check gives is what the walk
		// asks of each ancestor — an instance, or the array a node fronts (#2072), and a plain object the host
		// wrote (#2266): its back-link reads and prints as the node it belongs to, gated as that node is.
		if (member === node.____slothletInternal.impl || member === layerUnderlying(node.____slothletInternal.impl)) return node;
	}
	return null;
}

/**
 * The node a function member of a node stands for when the function is the node's own or an ancestor's: in plain JS
 * `fn.me === fn`, so `api.x.me` is `api.x`, and a member referring further up is the node further up, never a new node
 * below that would open another level on every read. A node's own function is its implementation, or the module's
 * function under it when the implementation is a composition layer (a callable folder with siblings). A function a
 * collision merged into the node is the one its leaf function was recorded for at the node's own path (see
 * {@link registerLeafFunction}). Further up, a node recorded for the function on the node's path is the one;
 * walking up, the nodes the api holds on the node's path are looked at as well.
 * @param {object} wrapper - The node holding the member.
 * @param {*} member - The member's value.
 * @param {boolean} [walkUp=true] - Look at the nodes the api holds above the node. A build passes false: the nodes it
 *   is building are not in the api yet, and only the recorded node can answer there.
 * @returns {object|null} The node's wrapper, or null when the value is no function of the node or an ancestor.
 * @private
 */
function nodeInCycle(wrapper, member, walkUp = true) {
	if (member !== null && typeof member === "object") return objectNodeInCycle(wrapper, member, walkUp);
	if (typeof member !== "function") return null;
	// A layer hands a function of the value under it out bound to that value: the function it stands for is the member.
	const value = layerMethodOriginal(member) ?? member;
	const ownFunction = (node) => {
		const impl = node.____slothletInternal.impl;
		return impl === value || (typeof impl === "function" && layerUnderlying(impl) === value);
	};
	if (ownFunction(wrapper)) return wrapper;
	const path = String(wrapper.____slothletInternal.apiPath ?? "");
	let owner = trustedRootOwn.implWrapperOf(value, wrapper.____slothlet);
	// A node whose implementation is an object recorded the object's `default` as its leaf function (see
	// registerLeafFunction), the function a call of the node runs. In plain JS that function is a member of
	// the object, `obj.default !== obj`: the node stands for the object, so the function is no reference back to it.
	if (owner !== undefined && implDefault(owner.____slothletInternal.impl) === value) owner = undefined;
	if (owner !== undefined && owner.____slothlet === wrapper.____slothlet && !owner.____slothletInternal.invalid) {
		const at = String(owner.____slothletInternal.apiPath ?? "");
		if (at === path) return wrapper;
		if (!walkUp && at !== "" && StringMethods.startsWith(path, `${at}.`)) return owner;
	}
	if (!walkUp) return null;
	const segments = splitText(path, ".");
	for (let depth = segments.length - 1; depth > 0; depth--) {
		const node = nodeAtPath(wrapper.____slothlet, ArrayMethods.join(copyList(segments, 0, depth), "."));
		if (node !== null && (ownFunction(node) || (owner !== undefined && node === owner))) return node;
	}
	return null;
}

/**
 * The api node each per-reader view is over, so what a view's node holds can be told (#597).
 * @type {WeakMap<object, object>}
 * @private
 */
const capturedViewNodes = new WeakMap();

/**
 * Whether an api node holds code that the paths running a module's code as that module do not reach (#597): an
 * accessor its impl holds that adoption did not put on the node, or a function under a symbol on the node or its
 * impl — an iterator a spread runs returns a generator whose body resumes as whoever iterates it — or an impl that is a
 * module's own Proxy, whose traps run on every operation on the node. A node holding
 * any of these, handed to a call, counts as able to carry its holder's code, so the call is checked for supplied code.
 * Decided from descriptors alone; nothing of the node's runs.
 * @param {*} value - An api value.
 * @returns {boolean} True when it holds such code.
 * @private
 */
function nodeHarborsCode(value) {
	const wrapper = registeredWrapper(WeakMapMethods.get(capturedViewNodes, value) ?? value);
	if (!wrapper) return false;
	const holdsSymbolFunction = (holder) => {
		for (let ofIndex = 0, ofList = Objects.getOwnPropertySymbols(holder); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(holder, key);
			if (descriptor && typeof descriptor.value === "function" && !isFrameworkReservedKey(key)) return true;
		}
		return false;
	};
	try {
		if (holdsSymbolFunction(wrapper)) return true;
		const impl = wrapper.____slothletInternal?.impl;
		if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return false;
		// A module's own Proxy runs its traps on every operation on the node (#597).
		if (util.types.isProxy(impl)) return isModuleProxy(impl);
		for (let ofIndex = 0, ofList = Reflect.ownKeys(impl); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			const descriptor = Reflect.getOwnPropertyDescriptor(impl, key);
			if (!descriptor) continue;
			if (
				(typeof descriptor.get === "function" && !ownHalf(descriptor.get)) ||
				(typeof descriptor.set === "function" && !ownHalf(descriptor.set))
			)
				return true;
			if (typeof key === "symbol" && typeof descriptor.value === "function" && !isFrameworkReservedKey(key)) return true;
		}
		return false;
	} catch {
		// A node that refuses to be described cannot be told to hold nothing.
		return true;
	}
}

/**
 * Map a `this` argument that is itself a stale (restart-replaced) proxy to its live counterpart, so
 * a method reached through a held reference runs against the live node rather than the old one.
 *
 * @param {unknown} value - The `this` argument (or `new.target`).
 * @returns {unknown} The live node when `value` is a stale wrapper proxy, the same reader's view of it when
 *   `value` is a view of one, otherwise `value`.
 * @private
 *
 * @example
 * Reflect.apply(live, liveThis(thisArg), args);
 */
function liveThis(value) {
	// A view `self` handed out stays a view, of the live node, for the same reader (#625): the method
	// never gets the node itself.
	if (WeakMapMethods.has(SELF_VIEW_NODES, value)) {
		const node = WeakMapMethods.get(SELF_VIEW_NODES, value);
		const live = liveThis(node);
		return live === node ? value : selfView(live, WeakMapMethods.get(SELF_VIEW_READERS, value));
	}
	const wrapper = registeredWrapper(value);
	// A stand-in for a chain below the wrapper resolves to the chain's live end (`new.target` of a construction
	// through one, #685).
	if (wrapper && isRestartStale(wrapper)) return wrapper.___resolveRestartTarget(WeakMapMethods.get(WAITING_CHAINS, value));
	return value;
}

/**
 * The property chain each waiting proxy stands for below its wrapper, for {@link liveThis}.
 * @type {WeakMap<object, Array<string|symbol>>}
 * @private
 */
const WAITING_CHAINS = new WeakMap();

/**
 * The value an array holds at an index as a plain value, read from its descriptor so no getter runs.
 * @param {Array} array - The array.
 * @param {string} index - The index.
 * @returns {unknown} The value, or `undefined` for a hole or an accessor.
 * @private
 *
 * @example
 * elementAt(["a"], "0"); // "a"
 */
function elementAt(array, index) {
	const descriptor = elementDescriptor(array, index);
	return descriptor && "value" in descriptor ? descriptor.value : undefined;
}

/**
 * The descriptor of an array's element, from the array's own descriptors and then those of its prototypes:
 * an element the array inherits is still its element. No getter runs.
 * @param {Array} array - The array.
 * @param {string} index - The index.
 * @returns {PropertyDescriptor|undefined} The first descriptor found along the chain.
 * @private
 *
 * @example
 * elementDescriptor(["a"], "0"); // { value: "a", ... }
 */
function elementDescriptor(array, index) {
	for (const holder of generatorSteps(prototypeChain(array))) {
		const descriptor = Reflect.getOwnPropertyDescriptor(holder, index);
		if (descriptor) return descriptor;
	}
	return undefined;
}

/**
 * What a stand-in answers while the node it stands for has not loaded (see {@link standInNode}).
 * @type {symbol}
 * @private
 */
const STAND_IN_UNLOADED = Symbol("slothlet.standInUnloaded");

/**
 * The node behind a value read out of the api: a per-reader view a read under a module's identity hands back stands
 * for the node it was built over; anything else is the value itself (#625).
 * @param {*} value - A value read out of the api.
 * @returns {*} The node behind it.
 * @internal
 *
 * @example
 * nodeBehind(heldReference) === api.victim.v; // true for a view of victim.v
 */
function nodeBehind(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	return WeakMapMethods.get(capturedViewTargets, value) ?? value;
}

/** Whether {@link NodesLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Whether what a node holds under a key is what the module's object holds there now (#757): the same primitive or
 * built-in value, a child node built from the same object, or an adoption of the same accessor.
 * @param {PropertyDescriptor} mine - The node's own member.
 * @param {PropertyDescriptor} held - The module's object's member.
 * @returns {boolean} True when the node is in step with the object for this member.
 * @private
 */
function holdsModuleMember(mine, held) {
	if (!("value" in held)) {
		if ("value" in mine) return false;
		const original = originalAccessor(mine);
		return original.get === held.get && original.set === held.set;
	}
	if (!("value" in mine)) return false;
	if (Objects.is(mine.value, held.value)) return true;
	const child = resolveWrapper(mine.value);
	if (child === null) return false;
	// A child node that keeps no record of what it was built from is not one this follows.
	const internal = child.____slothletInternal;
	if (!hasOwn(internal, "sourceValue")) return true;
	// A child a reload reused fronts the reloaded value through its impl or its module object, not what it was built from.
	return (
		internal.sourceValue === held.value ||
		internal.moduleObject === held.value ||
		internal.impl === held.value ||
		(internal.impl !== null && typeof internal.impl === "object" && layerUnderlying(internal.impl) === held.value)
	);
}

/**
 * Whether the module has changed a member of its object since the node last saw it (see {@link MODULE_OBJECT_SEEN}),
 * recording what the object holds now.
 * @param {UnifiedWrapper} wrapper - The node's wrapper.
 * @param {object} object - The module's object.
 * @param {string} key - The member's key.
 * @param {PropertyDescriptor|undefined} held - The object's member now.
 * @returns {boolean} True when the member was added, replaced, redefined or deleted.
 * @private
 */
function moduleMemberChanged(wrapper, object, key, held) {
	let seen = WeakMapMethods.get(MODULE_OBJECT_SEEN, wrapper);
	if (seen === undefined || seen.object !== object) {
		// A node handed another node's object (a reload reusing it) was just built from that object as it is.
		seen = { object, members: moduleObjectMembers(object) };
		WeakMapMethods.set(MODULE_OBJECT_SEEN, wrapper, seen);
		return false;
	}
	const before = MapMethods.get(seen.members, key);
	if (held === undefined) {
		if (before === undefined) return false;
		MapMethods.delete(seen.members, key);
		return true;
	}
	if (
		before !== undefined &&
		before.enumerable === held.enumerable &&
		"value" in before === "value" in held &&
		("value" in held ? Objects.is(before.value, held.value) : before.get === held.get && before.set === held.set)
	) {
		return false;
	}
	MapMethods.set(seen.members, key, held);
	return true;
}

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function NodesLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
	built = true;
	return Base.layer(
		class Nodes extends Base {
			static {
				Base.define("nodes", {
					valueOfFor,
					implAccessorAt,
					noteAccessorNode,
					accessorList,
					instanceAccessors,
					accessorAtStart,
					moduleAdopts,
					moduleWriteDecision,
					dropAdoptedRecord,
					replacedAccessor,
					accessorHolderOf,
					heldAccessors,
					noteMergedAccessorNode,
					forgetMergedAnswers,
					nodesMergedFrom,
					viewAccessor,
					standInApiPath,
					NODE_TARGETS,
					sameLookup,
					metadataNodeOf,
					ADOPTED_ACCESSORS,
					MODULE_ADOPTED_ACCESSORS,
					isModuleAdoptedAccessor,
					ownHalf,
					RECONSTRUCTED_FROM,
					NO_NODE_PRIMITIVE,
					followModuleObject,
					reportsWritable,
					originalAccessor,
					MAKERS,
					nodesShared,
					makerOf,
					makerInstanceID,
					FUNCTION_NODES,
					LAYER_FRONTS,
					classPrototypeSites,
					readerHoldsPrototype,
					classSiteOf,
					viewedNodeWrapper,
					liveThis,
					WAITING_CHAINS,
					STAND_IN_UNLOADED,
					constructorReadMayRefuse,
					CLASS_INSTANCES,
					prototypeRecordOf,
					FUNCTION_NODE_SETS,
					recordPrototypePath,
					WITHHELD_PROTOTYPES,
					elementAt,
					elementDescriptor
				});
				Base.define("node", {
					wrapperOf: nodeWrapperOf,
					open: nodeOpen,
					report: nodeReport,
					primitive: nodePrimitive,
					atPath: nodeAtPath,
					holdsAt: holdsMemberAt,
					reportWalkActive: inReportWalk,
					reportWalkStep: stepReportWalk,
					refOf: nodeRefOf,
					inCycle: nodeInCycle,
					harborsCode: nodeHarborsCode,
					behind: nodeBehind
				});
				Base.define("module", {
					objectOf: moduleObjectOf,
					objectFor: moduleObjectFor,
					recordCycleNode: recordObjectCycleNode,
					objectKeys: moduleObjectKeys,
					key: moduleKey,
					releaseModuleObjectNodes,
					releaseReplacedSubtree,
					subtreeChildUnder,
					releaseFunctionRecords,
					dropLeafFileRefsSubtree,
					releaseReplacedImplRecords,
					pruneDeadFunctionNodes,
					registerModuleObject
				});
				Base.define("prototype", {
					given: prototypeGiven,
					classNode: prototypeClassNode,
					forReader: prototypeForReader,
					handleAt: prototypeHandleAt,
					forHolder: prototypeForHolder,
					siteOf: prototypeSiteOf,
					handleOf: prototypeHandleOf,
					handedTo: prototypeHandedTo,
					chain: prototypeChain
				});
				Base.define("instance", { classNode: instanceClassNode });
				Base.define("captured", { viewNodes: capturedViewNodes });
				Base.linkLayer(this, (methods, registered) => {
					inRunTree = methods.run.inRunTree;
					realClass = registered;
					INTRINSICS = methods.values.INTRINSICS;
					NODE_VALUE_OFS = methods.values.NODE_VALUE_OFS;
					inherits = methods.values.inherits;
					isBuiltinFunction = methods.is.builtinFunction;
					isHeldPrimitive = methods.is.heldPrimitive;
					isIntrinsic = methods.is.intrinsic;
					isModuleProxy = methods.is.moduleProxy;
					isRestartStale = methods.is.restartStale;
					isSharedValue = methods.is.sharedValue;
					ownsPrototype = methods.values.ownsPrototype;
					FRAMEWORK_WRITES = methods.rules.FRAMEWORK_WRITES;
					enforceNodeReportRead = methods.rules.enforceNodeReportRead;
					frameworkWrite = methods.framework.write;
					implDefault = methods.impl.default;
					memberHoldsCode = methods.rules.memberHoldsCode;
					capturedViewChildren = methods.captured.viewChildren;
					capturedViewTargets = methods.captured.viewTargets;
					hasOwn = methods.has.own;
					HOST_READER = methods.views.HOST_READER;
					PROTOTYPE_HANDLE_READER = methods.views.PROTOTYPE_HANDLE_READER;
					PROTOTYPE_PATHS = methods.views.PROTOTYPE_PATHS;
					emitterOwnPrototype = methods.views.emitterOwnPrototype;
					holderFilePath = methods.views.holderFilePath;
					selfMemberView = methods.self.memberView;
					selfModuleReader = methods.self.moduleReader;
					selfView = methods.self.view;
					SELF_MEMBER_VIEWS = methods.views.SELF_MEMBER_VIEWS;
					unwrapSelfView = methods.views.unwrapSelfView;
					SELF_VIEW_NODES = methods.views.SELF_VIEW_NODES;
					SELF_VIEW_READERS = methods.views.SELF_VIEW_READERS;
					STAND_INS = methods.views.STAND_INS;
					guardOn = methods.membrane.guardOn;
					knownPrototype = methods.membrane.knownPrototype;
					searchBudget = methods.membrane.searchBudget;
					searchDepth = methods.membrane.searchDepth;
					standInNode = methods.stand.inNode;
					defineAdoptedAccessor = methods.materialize.defineAdoptedAccessor;
					isClassInstance = methods.is.classInstance;
					moduleProxyRoute = methods.is.moduleProxyRoute;
					resolveWrapper = methods.uw.resolveWrapper;
					dropLeafFileRefs = methods.uw.dropLeafFileReferences;
					trustedRootOwn = methods.uw.trustedRootOwn;
					registeredWrapper = methods.values.registeredWrapper;
					isWrapper = methods.brand.isWrapper;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				super(slothlet);
			}

			/**
			 * {@link classPrototypeOf}, by the node's wrapper.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @returns {object|null} The prototype.
			 * @private
			 */
			___wrapperClassPrototype() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const impl = wrapper.____slothletInternal.impl;
				if (typeof impl !== "function") return null;
				const described = Reflect.getOwnPropertyDescriptor(layerUnderlying(impl), "prototype");
				const value = described !== undefined && "value" in described ? described.value : null;
				return value !== null && typeof value === "object" ? value : null;
			}

			/**
			 * The prototype a member reaches a node fronting a module's own object from, when the object inherits it from a
			 * prototype set on it (#757) and the node's own copy of the object holds no member by that key: null otherwise, and
			 * for a member of `Object.prototype`, which the node's copy inherits too.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {PropertyKey} prop - The member's key.
			 * @returns {object|null} The prototype to read it from, or null.
			 * @private
			 */
			___moduleInheritance(prop) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				if (internal.moduleObject === null || internal.moduleObject === undefined) return null;
				const impl = internal.impl;
				if (impl === null || typeof impl !== "object" || Reflect.has(impl, prop)) return null;
				const object = moduleObjectOf(wrapper);
				if (object === null) return null;
				const prototype = Reflect.getPrototypeOf(object);
				return prototype !== null && prototype !== Objects.prototype && Reflect.has(prototype, prop) ? prototype : null;
			}

			/**
			 * A member of a function node's function, as the node reads it: one the function does not hold itself comes from the
			 * prototype on the node's record (see {@link ownsPrototype}), read on the function.
			 * @param {object} wrapper - The node's wrapper.
			 * @param {Function} fn - The function.
			 * @param {PropertyKey} prop - The member's key.
			 * @returns {*} The member.
			 * @private
			 */
			___functionMember(fn, prop) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				// While the node's prototype is its function's own, the function answers for what it inherits.
				if (fn !== wrapper.____slothletInternal.impl || !prototypeGiven(wrapper)) return fn[prop];
				const prototype = wrapper.___nodeInherits(prop);
				if (prototype === undefined) return fn[prop];
				return prototype === null ? undefined : Reflect.get(prototype, prop, fn);
			}

			/**
			 * Whether a call that is settling on this node may have left a module's own exported object changed (#757): a
			 * node on this node's path fronts one, and the module's own code may mutate it where slothlet sees it only when
			 * the node is next read. The host's fronts cache what they stand for by the structure version (see `pathPlace`
			 * in run), so a caller that ran such a call bumps it when the call settles.
			 * @returns {boolean} True when the structure version is to be bumped.
			 * @private
			 */
			___frontsDirty() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const known = WeakMapMethods.get(FRONTS_DIRTY, wrapper);
				if (known !== undefined) return known;
				const slothlet = wrapper.____slothlet;
				const path = String(wrapper.____slothletInternal.apiPath ?? "");
				let answer = false;
				// Whether the walk found the nodes on the path: a node still being built is not in the api yet, and the
				// answer is not made until it is, so nothing is kept for it.
				let found = false;
				const segments = splitText(path, ".");
				for (let depth = segments.length; depth > 0 && !answer; depth--) {
					const node = nodeAtPath(slothlet, ArrayMethods.join(copyList(segments, 0, depth), "."));
					if (node === null || node === undefined) continue;
					found = true;
					if (moduleObjectOf(node) !== null) answer = true;
				}
				if (found) WeakMapMethods.set(FRONTS_DIRTY, wrapper, answer);
				return answer;
			}

			/**
			 * Bring one member a node fronts in step with the module's own object (#757): the module may change its object
			 * itself after the node was built (`config.port = 90` in its own code), and a read through the node gives what the
			 * object holds, as a read of the object does. A member the module replaced is adopted again, as the build adopts
			 * one; one it added is adopted; one it deleted is taken off the node. Only the node is changed, as the framework's
			 * own write: the module made the change.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {object} object - The module's object.
			 * @param {Set<string|symbol>} seen - The members the object has held (see {@link moduleObjectKeys}).
			 * @param {string|symbol} key - The member's key.
			 * @param {function(): boolean} holderData - `holdsData` of this node, asked once for the pass.
			 * @returns {void}
			 * @private
			 */
			___followModuleMember(object, seen, key, holderData) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;

				if (isFrameworkReservedKey(key)) return;
				const internal = wrapper.____slothletInternal;
				// A member the other side of a collision won, and a named export beside an object default's members, is the node's.
				if (
					(internal.collisionMergedKeys ? SetMethods.has(internal.collisionMergedKeys, key) : false) ||
					moduleObjectOf(wrapper, key) === null
				)
					return;
				const held = Reflect.getOwnPropertyDescriptor(object, key);
				if (!moduleMemberChanged(wrapper, object, key, held)) return;
				const mine = Reflect.getOwnPropertyDescriptor(wrapper, key);
				if (mine !== undefined && !mine.configurable) return;
				if (held === undefined) {
					if (mine === undefined || !SetMethods.has(seen, key)) return;
					SetMethods.delete(seen, key);
					const displaced = "value" in mine ? resolveWrapper(mine.value) : null;
					if (displaced) displaced.___retireChanges();
					// A member the node answered by is gone from the module's own object: the host's fronts cache what they
					// stand for by the tree and the structure version (see `pathPlace` in run).
					wrapper.____slothlet._bumpFrontEpoch();
					Reflect.deleteProperty(wrapper, key);
					if (internal.readOnlyKeys) SetMethods.delete(internal.readOnlyKeys, key);
					return;
				}
				// The build adopts an object's enumerable members only.
				if (!held.enumerable) return;
				SetMethods.add(seen, key);
				if (mine !== undefined && holdsModuleMember(mine, held)) return;
				if (!("value" in held)) {
					// A member the node answers by took the module's own object's: the host's fronts cache what they stand
					// for by the tree and the structure version (see `pathPlace` in run).
					wrapper.____slothlet._bumpFrontEpoch();
					defineAdoptedAccessor(wrapper, key, held);
					return;
				}
				const value = held.value;
				let stored = value;
				// A member the node answers by took the module's own object's: the host's fronts cache what they stand for
				// by the tree and the structure version (see `pathPlace` in run).
				wrapper.____slothlet._bumpFrontEpoch();
				if (
					value !== null &&
					(typeof value === "object" || typeof value === "function") &&
					!util.types.isProxy(value) &&
					resolveWrapper(value) === null
				) {
					const displaced = mine !== undefined && "value" in mine ? resolveWrapper(mine.value) : null;
					if (displaced) displaced.___retireChanges();
					const wrapped = wrapper.___createChildWrapper(key, value, null, internal.deferChildAdopt, null, holderData());
					if (wrapped !== null && wrapped !== undefined) stored = wrapped;
				}
				Objects.defineProperty(wrapper, key, { __proto__: null, value: stored, writable: false, enumerable: true, configurable: true });
			}

			/**
			 * Close a node when the module closed its own object itself (#757), as the build closes a node over a closed object:
			 * its members are brought in step first, then it is frozen, sealed or made non-extensible as the object is.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @param {object} target - The proxy's target.
			 * @returns {void}
			 * @private
			 */
			___followModuleIntegrity(target) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				if (internal.moduleObject === null || internal.moduleObject === undefined || inRunTree(wrapper)) return;
				if (
					internal.followingModule ||
					internal.integritySyncing ||
					wrapper.____slothlet.____buildDepth > 0 ||
					MapMethods.has(FRAMEWORK_WRITES, wrapper)
				)
					return;
				if (!Reflect.isExtensible(target)) return;
				const object = moduleObjectOf(wrapper);
				if (object === null || Reflect.isExtensible(object)) return;
				followModuleObject(wrapper, target, undefined, false);
				const { proxy } = internal;
				const syncing = internal.integritySyncing;
				internal.integritySyncing = true;
				try {
					frameworkWrite(wrapper, () => {
						if (Objects.isFrozen(object)) Objects.freeze(proxy);
						else if (Objects.isSealed(object)) Objects.seal(proxy);
						else Objects.preventExtensions(proxy);
					});
				} finally {
					internal.integritySyncing = syncing;
				}
			}

			/**
			 * Record a prototype of a class a module exports as one handed out as it is (#597): `api.x.Class.prototype` reads
			 * the class's own, so an instance of the class reports that very object as its prototype. Its members are still the
			 * module's when read through an instance.
			 * @param {object} wrapper - The class's node.
			 * @param {*} prototype - The prototype.
			 * @returns {*} The prototype.
			 * @private
			 */
			___exposePrototype(prototype) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				if (prototype === null || typeof prototype !== "object") return prototype;
				if (!wrapper?.____slothlet?.instanceID || !wrapper.____slothlet.contextManager?.runInContext) return prototype;
				WeakSetMethods.add(makerOf(wrapper).exposed, prototype);
				return prototype;
			}

			/**
			 * The class a node's instance was made by (#667): the node holds an object built by a class (not a plain object, not
			 * an array) as the module holds it, so it is the value itself rather than a copy the framework built from it, and the
			 * class's own `prototype` is the instance's prototype. Found by descriptors alone, so none of the module's code runs to
			 * find it: an instance with a `constructor` of its own, one whose prototype holds `constructor` as an accessor, and a
			 * Proxy anywhere on the way answer null, as does any other node.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @returns {Function|null} The class, or null.
			 * @private
			 */
			___heldInstanceClass() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				const impl = internal.impl;
				if (impl === null || typeof impl !== "object" || util.types.isProxy(impl)) return null;
				if (!isClassInstance(impl) || !hasOwn(internal, "sourceValue") || internal.sourceValue !== impl || hasOwn(impl, "constructor"))
					return null;
				const prototype = Reflect.getPrototypeOf(impl);
				if (util.types.isProxy(prototype)) return null;
				const instanceClass = Reflect.getOwnPropertyDescriptor(prototype, "constructor")?.value;
				if (typeof instanceClass !== "function" || util.types.isProxy(instanceClass)) return null;
				return Reflect.getOwnPropertyDescriptor(instanceClass, "prototype")?.value === prototype ? instanceClass : null;
			}

			/**
			 * An emitter's own prototype as a node hands it to whoever may call the node (#667): its handle at the node's path, or
			 * at its class's `prototype` when a node exports the class, the same to every reader, which reads and calls as the
			 * prototype does and decides each change made through it for whoever makes it. A prototype made by no module is no
			 * one's to hold back, and is handed out as it is.
			 * @param {UnifiedWrapper} wrapper - The emitter's node's wrapper.
			 * @param {object} prototype - The emitter's own prototype.
			 * @returns {object} What the reader is handed.
			 * @private
			 */
			___emitterPrototypeHandle(prototype) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const slothlet = wrapper.____slothlet;
				const site = prototypeSiteOf(wrapper, null);
				recordPrototypePath(slothlet, prototype, site);
				return prototypeHandleOf(slothlet, prototype);
			}

			/**
			 * Where a node holding an instance of a class of the module's finds the instance's prototype (#725): its class's
			 * `prototype`, at the path of the node standing for the class, or for an instance whose class cannot be told from
			 * descriptors its own prototype at the instance's path. `undefined` for any other node, an emitter among them. Kept per
			 * node for as long as it holds the same instance with the same prototype.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @returns {{prototype: object, checked: UnifiedWrapper, site: {parts: string[], key: string, prop: string|null}}|undefined}
			 *   The prototype, the node reaching it is checked against, and the site it is read at.
			 * @private
			 */
			___instancePrototypeSite() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const impl = wrapper.____slothletInternal.impl;
				if (impl === null || typeof impl !== "object") return undefined;
				const held = WeakMapMethods.get(INSTANCE_PROTOTYPE_SITES, wrapper);
				const current = util.types.isProxy(impl) ? undefined : Reflect.getPrototypeOf(impl);
				if (held !== undefined && held.impl === impl && held.current === current && held.apiPath === wrapper.____slothletInternal.apiPath)
					return held.found;
				let found;
				if (emitterOwnPrototype(wrapper) === undefined) {
					const classNode = wrapper.___instanceClassFront();
					if (classNode) {
						const checked = resolveWrapper(classNode);
						found = { prototype: Reflect.getPrototypeOf(impl), checked, site: prototypeSiteOf(checked, "prototype") };
					} else {
						const unclassed = wrapper.___unclassedInstancePrototype();
						if (unclassed !== undefined) found = { prototype: unclassed, checked: wrapper, site: prototypeSiteOf(wrapper, null) };
					}
				}
				WeakMapMethods.set(INSTANCE_PROTOTYPE_SITES, wrapper, { impl, current, apiPath: wrapper.____slothletInternal.apiPath, found });
				return found;
			}

			/**
			 * The node reaching a closed node's prototype is checked against (#725): a class instance's prototype is checked as a
			 * call of its class's node, as on an open node, and any other as a call of the node itself.
			 * @param {UnifiedWrapper} wrapper - The closed node's wrapper.
			 * @param {*} prototype - The prototype it reports, as the module holds it.
			 * @returns {UnifiedWrapper} The node to check.
			 * @private
			 */
			___prototypeCheckedBy(prototype) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const site = wrapper.___instancePrototypeSite();
				return site !== undefined && site.prototype === prototype ? site.checked : wrapper;
			}

			/**
			 * The prototype of an instance a node holds as its module holds it, when the class that made it cannot be told from
			 * descriptors (see {@link heldInstanceClass}): its prototype's `constructor` is an accessor, the instance has a
			 * `constructor` of its own, the prototype has none, or the prototype is a Proxy. The node reports it as the instance
			 * does, by `Object.getPrototypeOf` and through `__proto__` alike (#667); no class node stands for it, so reaching it is
			 * checked as a call of the instance's own node. Read from the instance's own `[[Prototype]]`, so none of the module's
			 * code runs to find it. `undefined` for any other node, an emitter or a live grafted object among them, which answer
			 * their own prototype.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @returns {object|undefined} The prototype, or `undefined`.
			 * @private
			 */
			___unclassedInstancePrototype() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				const impl = internal.impl;
				if (impl === null || typeof impl !== "object" || util.types.isProxy(impl)) return undefined;
				if (!isClassInstance(impl) || !hasOwn(internal, "sourceValue") || internal.sourceValue !== impl) return undefined;
				if (internal.deferChildAdopt || (EventEmitter && inherits(impl, EventEmitter))) return undefined;
				if (wrapper.___heldInstanceClass() !== null) return undefined;
				return Reflect.getPrototypeOf(impl);
			}

			/**
			 * The class of the instance a node fronts, when a node of the instance fronts that class too (#667). Such a node
			 * answers its class and prototype as the instance does, through the class's node. An instance of a class no node
			 * fronts answers null here: the class would reach the reader with no node around it.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @returns {Function|null} The class, or null.
			 * @private
			 */
			___exportedInstanceClass() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const instanceClass = wrapper.___heldInstanceClass();
				if (instanceClass === null) return null;
				return nodeRefOf(FUNCTION_NODES, wrapper.____slothlet, instanceClass) !== undefined ? instanceClass : null;
			}

			/**
			 * The node standing for the class of the instance a node fronts (#667): the node fronting the class when its module
			 * exports it, or else the class's member node at the instance's `constructor` (see instanceClassNode), so an
			 * instance of a class its module keeps to itself answers its prototype as one of an exported class does. Null for a
			 * node fronting no such instance, and for an emitter or a live grafted object, which answer their own prototype.
			 * @param {UnifiedWrapper} wrapper - The node's wrapper.
			 * @returns {Function|null} The class's node, or null.
			 * @private
			 */
			___instanceClassFront() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				const exported = wrapper.___exportedInstanceClass();
				if (exported !== null)
					return WeakRefMethods.deref(MapMethods.get(WeakMapMethods.get(FUNCTION_NODES, wrapper.____slothlet), exported));
				if (internal.deferChildAdopt || (EventEmitter && inherits(internal.impl, EventEmitter))) return null;
				return instanceClassNode(wrapper);
			}

			/**
			 * Whether a lazy node loaded as a namespace: its impl is a plain object, not a function, an array or a callable. Its
			 * proxy's function target stood in while it loaded, and its own `length` and `name` are no members of the node.
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {boolean} True for such a node.
			 * @private
			 */
			___loadedAsNamespace() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/nodes", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				if (internal.mode !== "lazy" || !internal.state.materialized) return false;
				const impl = internal.impl;
				return (
					impl !== null &&
					typeof impl === "object" &&
					!Arrays.isArray(impl) &&
					resolveWrapper(impl)?.____slothletInternal.isCallable !== true
				);
			}
		}
	);
}
