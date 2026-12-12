/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/waiting.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:20:00-08:00 (1797052800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Waiting layer of the wrapper: the waiting proxy of a lazy node and the queue of changes made through its stand-ins.
 *
 * Upward services: none; this layer reads only layers below it and the table's own entries.
 * @module @cldmv/slothlet/handlers/unified-wrapper/waiting
 * @internal
 */

import { segmentsOf } from "#helpers/segments";

import {
	handBack,
	isCallPromise,
	joinClass,
	joinedRejects,
	ownBoxed,
	ownReaction,
	ownThen,
	rejectsWith,
	SINK_SETTLED
} from "#helpers/promise-context";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { util, EventEmitter, scheduleMacrotask } from "#helpers/platform";
import { isCompositionLayer, layerMethodOriginal } from "#helpers/composition";
import { isFrameworkName, isFrameworkReservedKey } from "#helpers/reserved-keys";
import { combineCeilings, identityCeilings } from "#handlers/trusted-root";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	filterList,
	FunctionMethods,
	functionToString,
	listPush,
	listSplice,
	Map,
	mapList,
	MapMethods,
	NativeObject,
	NativeProxy,
	Objects,
	Promise,
	PromiseMethods,
	PrototypeFunctions,
	queueMicrotask,
	Reflect,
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
	WeakSetMethods
} from "#helpers/intrinsics";
import { pinToCurrentCaller } from "#helpers/caller-pinning";
import { anyRunOpen, builtinCopy, builtinKind, handOutRaw, tickOf } from "#helpers/run-snapshot";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { absorbsFrameworkName } from "#handlers/framework-internals";

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { registryKind, enrollFront, objectRoute, standsForData } = brandRecordInternals("lib/handlers/unified-wrapper/waiting");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let trustedRootOwn,
	hasOwn,
	unwrapSelfView,
	assertOwnedWriteAt,
	takeRunWrite,
	runningRecord,
	asFrameworkOp,
	inRunTree,
	changeDomain,
	checkpointHandout,
	STAND_INS,
	viewsShared,
	takeCapturedAccess,
	withKeptAccessorRead,
	enforceRead,
	isTerminalData,
	readOnBehalf,
	enforceCodeMember,
	PINNED_CODE_MEMBERS,
	onImpl,
	makerOf,
	hostRunDefiner,
	nodeInCycle,
	capturedView,
	createNamedProxyTarget,
	isAwaitableThen,
	liveThis,
	WAITING_CHAINS,
	isFixedOnTarget,
	canDefine,
	definitionBindsTarget,
	isFixedReadOnly,
	STAND_IN_UNLOADED,
	NOT_QUEUED,
	reportsWritable,
	STAND_IN_OWN_READS,
	withRestartForwarding,
	inspectSafe,
	resolveWrapper,
	nodeBehind,
	registerProxy,
	isWrapper,
	isClassInstance,
	inherits,
	noteRuntimeChange;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/** Marks the `invoke` a construct's application is made with: its chain end is constructed, and takes no settlement. */
const AS_CONSTRUCT = Symbol("slothlet.constructInvoke");
/** The invocation settled the queued promise itself; the body's own settlement is a no-op. */
const QUEUED_SETTLED = Symbol("slothlet.queuedSettled");
/**
 * The settlement a deferred call hands its chain end's own trap, and the node whose trap it is: set inside the
 * invocation thunk, around the synchronous `Reflect.apply` alone, so the trap entered during it is the only one that
 * can take it. Taken once, by the first apply trap the invocation reaches, whether or not it is the node's — one a
 * construct's is never set at all, and a stale one is dropped before any code of the leaf's runs (see
 * {@link WaitingLayer.___takeResultSink}).
 * @type {{wrapper: object, settle: function(*): void}|null}
 * @private
 */
let ___resultSink = null;

/**
 * The changes queued through stand-ins that their loaded node refused, per instance (#653): each fails the next await
 * or call made through a stand-in at or below the node it was made on, once, while that node is the one the change was
 * made on. `holders` are the nodes the change was queued on, from the first to the one that refused it, each with its
 * change generation when its load started: the refusal stands while every one of them is still that node. A reload, a
 * removal, or a shutdown drops the refusals of the nodes it replaces (see {@link dropRefusedChanges}).
 * @type {WeakMap<object, Array<{path: string, error: Error, holders: Array<{owner: object, generation: number}>}>>}
 * @private
 */
const REFUSED_CHANGES = new WeakMap();

/**
 * The wrappers of each instance holding changes queued through stand-ins (#653), so a reload can make or drop them.
 * @type {WeakMap<object, Set<object>>}
 * @private
 */
const PENDING_CHANGES = new WeakMap();

/**
 * The calls made through stand-ins of unloaded lazy nodes that have not applied yet, per instance (#1132): `tail` is
 * the entry of the outermost call made last, and `depth` counts the applications whose code is running. Each entry
 * holds `done`, the promise the call settles once its application is done, `settled`, whether it has, and `deferred`,
 * the changes queued through stand-ins while the call was waiting, which apply when it does (#1132). Each call waits
 * for the one made before it, so the calls apply in the order they were made, whichever node's load finishes first; a
 * call made from inside another call's application waits for none, as it runs within it.
 * @type {WeakMap<object, {tail: {done: Promise<void>, settled: boolean, deferred: Array<{holder: object, change: object}>}|null, depth: number, pending: number}>}
 * @private
 */
const PENDING_CALLS = new WeakMap();

/**
 * A load a caller waits on settles with the instance's shutdown instead of hanging past a teardown that will never
 * finish it (#1132): the wait is registered with the instance, and the shutdown rejects the waits still registered
 * (a restart keeps them, since the load they wait for carries to the new copy). The registration is dropped once the
 * wait settles, so a call that finished waiting holds nothing of the instance, and the shutdown's rejections reach
 * only waits that are still waiting.
 * @param {object} slothlet - The instance the load belongs to.
 * @param {Promise<*>} promise - The load to wait for.
 * @returns {Promise<*>} The load, settling with the instance's shutdown too.
 * @private
 */
function ___awaitEndedLoad(slothlet, promise) {
	let ___reject = null;
	const ___waited = new Promise((resolve, reject) => {
		___reject = reject;
		// ownThen, not the patch: these reactions only bridge the load into ___waited — no user code, no
		// self/context/caller read; the call awaiting ___waited keeps its own pinned reactions.
		ownThen(promise, resolve, reject);
	});
	const ___unregister = slothlet.___registerEndedWaiter({ promise: ___waited, reject: ___reject });
	ownReaction(PrototypeFunctions.Promise.then, ___waited, ___unregister, ___unregister);
	return ___waited;
}

/**
 * Apply the changes a settled call held back (#1132): the ones queued through stand-ins while that call was waiting,
 * in the order they were queued, each as the code that made it. One already taken off its holder's queue (a write of
 * the same member landed at once, see `___dropQueuedChange`) is skipped, and a holder whose queue empties leaves the
 * instance's pending set.
 * @param {{deferred: Array<{holder: object, change: object}>}} entry - The call entry that settled.
 * @returns {void}
 * @private
 */
function flushDeferredChanges(deferred) {
	for (let ofIndex = 0, ofList = deferred; ofIndex < ofList.length; ofIndex++) {
		const { holder, change } = ofList[ofIndex];
		const pending = holder.____slothletInternal.pendingChanges;
		if (!pending) continue;
		const index = ArrayMethods.indexOf(pending, change);
		if (index === -1) continue;
		listSplice(pending, index, 1);
		if (pending.length === 0) {
			holder.____slothletInternal.pendingChanges = null;
			const holders = WeakMapMethods.get(PENDING_CHANGES, holder.____slothlet);
			if (holders != null) SetMethods.delete(holders, holder);
		}
		holder.___makeQueuedChange(change, holder.____slothletInternal.changeGeneration);
	}
}

/**
 * The api path of the node a stand-in stands for: its wrapper's path and the chain read below it.
 * @param {object} wrapper - The wrapper the stand-in waits for.
 * @param {Array<string|symbol>} chain - The members read below it.
 * @returns {string} The dotted path.
 * @private
 */
function standInPath(wrapper, chain) {
	return ArrayMethods.join(filterList(concatLists([wrapper.____slothletInternal.apiPath], mapList(chain, String)), Boolean), ".");
}

/**
 * Who made a change through a stand-in, as {@link captureChange} records it and a stand-in's `in` compares it
 * (#653): the module, for module code (any of its functions); the host; or, for code no call accounts for, a value of
 * its own that matches nothing, so such code and the host never see each other's queued members.
 * @param {object|null} identity - The caller identity.
 * @returns {object|string} The author.
 * @private
 */
function changeAuthor(identity) {
	if (identity?.unresolved) return {};
	return identity?.currentWrapper ? makerOf(identity.currentWrapper) : "host";
}

/**
 * The node a queued definition's object or function value reads through before the load (#1256 round 6): a node of
 * its own, as a value assigned to the node is held (see `definedValueNode` in traps) — made once and kept on the
 * change, so every read of the member before the load hands out the same node. `null` for a value held as it is (a
 * built-in data object, a value that is a node already).
 * @param {object} wrapper - The node's wrapper, still unloaded.
 * @param {string|symbol} prop - The member the definition names.
 * @param {*} value - The value the queue leaves the member holding.
 * @returns {object|null} The node to hold, or `null`.
 * @private
 */
function holdQueuedValue(wrapper, prop, value) {
	if (util.types.isProxy(value) || resolveWrapper(value) !== null) return null;
	const wrapped = wrapper.___createChildWrapper(prop, value, null, true);
	const wrappedInternal = wrapped === null || wrapped === undefined ? null : resolveWrapper(wrapped);
	if (!wrappedInternal) return null;
	wrappedInternal.____slothletInternal.userAssigned = true;
	return wrapped;
}

/**
 * The nodes the change being replayed was queued on, while it is handed to the stand-in of a node further down that has
 * not loaded (#653): the change that stand-in queues keeps them (see {@link REFUSED_CHANGES}). Only for that hand-over,
 * which runs no code of a module: a change a getter or setter makes is its own.
 * @type {Array<{owner: object, generation: number}>|null}
 * @private
 */
let replayHolders = null;

/**
 * Keep only the refusals whose nodes are all still the nodes the change was queued on (#653).
 * @param {Array<{path: string, error: Error, holders: Array<{owner: object, generation: number}>}>} refused - The
 *   instance's refusals, pruned in place.
 * @param {object|null} [dropped] - A node whose refusals go too, as it is given another value.
 * @returns {void}
 * @private
 */
function pruneRefusedChanges(refused, dropped = null) {
	const current = filterList(refused, (entry) =>
		ArrayMethods.every(
			entry.holders,
			({ owner, generation }) =>
				owner !== dropped && !owner.____slothletInternal.invalid && owner.____slothletInternal.changeGeneration === generation
		)
	);
	Reflect.apply(ArrayMethods.splice, undefined, concatLists([refused], concatLists([0, refused.length], current)));
}

/**
 * Drop the refusals of changes made on a node (#653), when it is reloaded or removed, and the ones of nodes already
 * replaced: an await of the node that takes its place has nothing to do with them. A refusal another module's node
 * holds below it stays while that node does, as when modules share a mount and one of them reloads.
 * @param {object} wrapper - The node's wrapper.
 * @returns {void}
 * @private
 */
function dropRefusedChanges(wrapper) {
	const refused = WeakMapMethods.get(REFUSED_CHANGES, wrapper.____slothlet);
	if (!refused?.length) return;
	pruneRefusedChanges(refused, wrapper);
}

/**
 * Take the refusal of a queued change made on a node at or above `path`, still current (#653).
 * @param {object} slothlet - The instance.
 * @param {string} path - The api path an await or call goes through.
 * @returns {Error|null} The `LAZY_WRITE_REFUSED` error, or null.
 * @private
 */
function takeRefusalAt(slothlet, path) {
	const refused = WeakMapMethods.get(REFUSED_CHANGES, slothlet);
	if (!refused?.length) return null;
	// A refusal made on a node since replaced (reloaded or removed) is not this node's.
	pruneRefusedChanges(refused);
	const index = ArrayMethods.findIndex(refused, (entry) => path === entry.path || StringMethods.startsWith(path, `${entry.path}.`));
	return index === -1 ? null : listSplice(refused, index, 1)[0].error;
}

/**
 * Take the refusal of a queued change made on a node a stand-in's chain goes through, if there is one (#653).
 * @param {object} wrapper - The wrapper the stand-in waits for.
 * @param {Array<string|symbol>} chain - The stand-in's chain.
 * @returns {Error|null} The `LAZY_WRITE_REFUSED` error, or null.
 * @private
 */
function takeRefusedChange(wrapper, chain) {
	return takeRefusalAt(wrapper.____slothlet, standInPath(wrapper, chain));
}

/**
 * A stand-in for a value a closed object holds fixed, every use of which (a read, call, listing or change made through
 * it) runs a check first, for whoever makes it: what {@link pinnedCodeMember} holds for a closed node's code, and
 * what a closed prototype's handle holds for a private member (see {@link selfMemberView}). The stand-in can be
 * described to anyone; the value behind it is reached only by code the check lets through.
 * @param {Function} check - Throws when the code making the access may not have the value.
 * @param {object|Function} value - The value.
 * @returns {object|Function} The stand-in.
 * @private
 *
 * @example
 * const standIn = checkedStandIn(() => refusePrivate("_hidden"), proto._hidden);
 */
function checkedStandIn(check, value) {
	const checked =
		(trap) =>
		(...args) => {
			check();
			return Reflect.apply(Reflect[trap], undefined, args);
		};
	const handler = {};
	for (
		let ofIndex = 0,
			ofList = [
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
		ofIndex < ofList.length;
		ofIndex++
	) {
		const trap = ofList[ofIndex];
		handler[trap] = checked(trap);
	}
	// A brand call on the stand-in runs the language's member on the value, after the same check every use runs.
	const standIn = !standsForData(value)
		? new NativeProxy(value, handler)
		: enrollFront(value, handler, () => objectRoute({ raw: () => value, gate: () => check() }));
	WeakMapMethods.set(PINNED_CODE_MEMBERS, standIn, value);
	return standIn;
}

/**
 * Whether the traps of {@link RESTART_FORWARD_TRAPS} bring a sealed target back in step with the node they forward to
 * before answering its own keys and descriptors: set by {@link withRestartForwarding} for a node of a tree a torn copy
 * left behind (#1141), never for one a restart replaced, whose sealed target holds the shape it was left with (#504).
 * @type {boolean}
 * @private
 */
let RESYNC_STALE_TARGETS = false;

/**
 * Set whether the forwarding traps resync a sealed target (see {@link RESYNC_STALE_TARGETS}).
 * @param {boolean} on - Whether they do.
 * @returns {void}
 * @internal
 */
export function setResyncStaleTargets(on) {
	RESYNC_STALE_TARGETS = on;
}

/**
 * Bring a sealed target back in step with the node it forwards to, before a read answers its own keys or descriptors
 * (#1141): what the node lost since, the target loses too (a configurable member — a non-configurable one it can never
 * take back), what its writable members now hold, they hold, and what the node made of a member the target still holds
 * configurable — a seal or a freeze of it, a member made non-configurable or non-writable, one turned accessor, one
 * made writable again — the target takes as a whole, since a configurable member can take any redefinition, even on a
 * non-extensible target. A non-configurable member is tightened only: what it holds when the node's member is writable
 * no more, and the value while it is still writable. The answers then follow the node as far as the proxy invariants
 * allow, as a front's closed target follows the object it stands for.
 * @param {*} live - The node forwarded to.
 * @param {object} target - The proxy's target.
 * @returns {void}
 * @private
 */
function resyncStaleTarget(live, target) {
	if (live === null || typeof live !== "object" || target === live || Reflect.isExtensible(target)) return;
	const keys = Reflect.ownKeys(target);
	for (let ofIndex = 0; ofIndex < keys.length; ofIndex++) {
		const key = keys[ofIndex];
		let described;
		try {
			described = Reflect.getOwnPropertyDescriptor(NativeObject(live), key);
		} catch {
			// A member of the node's that cannot be described is left as the target holds it, as the read that answers
			// it would refuse whoever made it too.
			continue;
		}
		if (described === undefined) {
			if (Reflect.getOwnPropertyDescriptor(target, key)?.configurable) Reflect.deleteProperty(target, key);
			continue;
		}
		const current = Reflect.getOwnPropertyDescriptor(target, key);
		if (current === undefined) continue;
		if (current.configurable) {
			Reflect.defineProperty(target, key, { __proto__: null, ...described });
			continue;
		}
		// A non-configurable member is tightened only: what it holds when the node's member is writable no more, and
		// the value while it is still writable.
		if ("value" in current && "value" in described) {
			if (current.writable && described.writable === false) {
				Reflect.defineProperty(target, key, { __proto__: null, writable: false, value: described.value });
			} else if (current.writable) Reflect.set(target, key, described.value, target);
		}
	}
}

/**
 * What a forwarded call or construction answers when the node it reaches is not callable (#1303): the engine's
 * TypeError eager's node answers for the same operation (`api.ns()`, `new api.ns()`), with eager's message for the
 * node's path and no code. Lazy answers what eager answers once loaded; the reference keeps the stand-in's callable
 * form only because a proxy's target cannot change, so the language's raw message from applying a non-function
 * (`Function.prototype.apply was called on #<Object>`) never leaks out of the forwarding.
 * @param {Function} nameOf - Returns the node's expression from the api root (`"api.ns"`).
 * @param {boolean} construct - Whether the operation is a construction.
 * @returns {never} Nothing: it always throws.
 * @throws {TypeError} `<expression> is not a function` or `<expression> is not a constructor`.
 * @private
 */
function throwForwardNotCallable(nameOf, construct) {
	throw new TypeError(nameOf() + (construct ? " is not a constructor" : " is not a function"));
}

/**
 * Proxy traps used once a wrapper's tree has been replaced by restart() (#504), and the ones an old proxy's handler
 * is re-pointed with when a lazy node settles or a namespace is upgraded to callable (#533): each forwards the
 * operation to the node at the same path in the live tree, staying within the proxy invariants of the
 * original target (a function target's non-configurable `prototype`, a non-extensible target).
 * @type {Record<string, Function>}
 * @private
 */
const RESTART_FORWARD_TRAPS = {
	get: (live, target, prop) => live[prop],
	set: (live, target, prop, value) => Reflect.set(NativeObject(live), prop, value),
	has: (live, target, prop) => prop in NativeObject(live) || isFixedOnTarget(target, prop),
	deleteProperty: (live, target, prop) => (isFixedOnTarget(target, prop) ? false : Reflect.deleteProperty(NativeObject(live), prop)),
	defineProperty: (live, target, prop, descriptor) => {
		const bindsTarget = definitionBindsTarget(target, NativeObject(live), prop, descriptor);
		// A sealed stale target holds the old shape: a key it holds that the live node does not would carry
		// that shape onto the live node, so it is refused.
		if (!Reflect.isExtensible(target) && Reflect.getOwnPropertyDescriptor(NativeObject(live), prop) === undefined) return false;
		// Both are checked before either changes, and the live node defines first: its own traps may still
		// refuse or throw (a callable `then`, a sealed callable node's accessor), and the stale target then
		// stays as it was. A target that passed the check takes the definition.
		if ((bindsTarget && !canDefine(target, prop, descriptor)) || !canDefine(NativeObject(live), prop, descriptor)) return false;
		if (!Reflect.defineProperty(NativeObject(live), prop, descriptor)) return false;
		if (bindsTarget) Reflect.defineProperty(target, prop, descriptor);
		return true;
	},
	ownKeys: (live, target) => {
		if (!Reflect.isExtensible(target)) {
			if (RESYNC_STALE_TARGETS) resyncStaleTarget(live, target);
			return Reflect.ownKeys(target);
		}
		const keys = setFrom(Reflect.ownKeys(NativeObject(live)));
		for (let ofIndex = 0, ofList = Reflect.ownKeys(target); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			if (isFixedOnTarget(target, key)) SetMethods.add(keys, key);
		}
		return setToArray(keys);
	},
	getOwnPropertyDescriptor: (live, target, prop) => {
		if (isFixedOnTarget(target, prop) || !Reflect.isExtensible(target)) {
			if (!RESYNC_STALE_TARGETS) return Reflect.getOwnPropertyDescriptor(target, prop);
			resyncStaleTarget(live, target);
			const fixed = Reflect.getOwnPropertyDescriptor(target, prop);
			if (fixed === undefined) return undefined;
			// A non-configurable writable member (an array's `length`) is not pinned: its value answers the node, as
			// reading the member does.
			if ("value" in fixed && fixed.writable) {
				const described = Reflect.getOwnPropertyDescriptor(NativeObject(live), prop);
				if (described !== undefined && "value" in described) return { __proto__: null, ...fixed, value: described.value };
			}
			return fixed;
		}
		const descriptor = Reflect.getOwnPropertyDescriptor(NativeObject(live), prop);
		return descriptor ? { __proto__: null, ...descriptor, configurable: true } : undefined;
	},
	// A call or a construction the reference makes of a node that is not callable (#1303) answers what eager's node
	// answers for it: the engine's TypeError, named for the node's path. The caller hands the node's name in where the
	// proxy passes nothing (`apply` and `construct` take three arguments).
	apply: (live, target, thisArg, args, nameOf) =>
		typeof live === "function" ? Reflect.apply(live, liveThis(thisArg), args) : throwForwardNotCallable(nameOf, false),
	construct: (live, target, args, newTarget, nameOf) =>
		typeof live === "function" ? Reflect.construct(live, args, liveThis(newTarget)) : throwForwardNotCallable(nameOf, true),
	getPrototypeOf: (live, target) =>
		Reflect.isExtensible(target) ? Reflect.getPrototypeOf(NativeObject(live)) : Reflect.getPrototypeOf(target),
	// A sealed stale target keeps the prototype it reports (proxy invariant); otherwise the live node takes it.
	setPrototypeOf: (live, target, proto) =>
		Reflect.isExtensible(target) ? Reflect.setPrototypeOf(NativeObject(live), proto) : Reflect.getPrototypeOf(target) === proto,
	// Sealing the stale node seals its own target; reflection then answers from that target.
	preventExtensions: (live, target) => Reflect.preventExtensions(target),
	isExtensible: (live, target) => Reflect.isExtensible(target)
};

/**
 * What a stand-in for a chain below a lazy node stands for, once the node has loaded: the chain read off the node now,
 * through each node's own traps, so the read is the one a read of the same path makes (the same reader, the same gates).
 * @param {UnifiedWrapper} wrapper - The lazy node the chain starts at.
 * @param {Array<string>} propChain - The chain below it.
 * @returns {*} What the chain reads as, or {@link STAND_IN_UNLOADED} while the node has not loaded.
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not read what the chain reaches.
 * @private
 */
function standInNode(wrapper, propChain) {
	const internal = wrapper.____slothletInternal;
	if (internal.invalid || !internal.state.materialized) return STAND_IN_UNLOADED;
	let node = wrapper.___createProxy();
	for (let ofIndex = 0, ofList = propChain; ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (node === null || node === undefined) return undefined;
		node = node[key];
	}
	return node;
}

/**
 * The registry kind of what a stand-in stands for (see {@link registryKind}), read through the wrappers' own state:
 * the child each key names (an own data member of the wrapper), never a proxy, a trap or a gate, so a classifier
 * (`ArrayBuffer.isView`, `Error.isError`) runs no code of anyone's, starts no load and is refused nothing.
 * Undefined when the chain can't be followed that way (a node not loaded yet, an accessor, a value no wrapper holds
 * partway).
 * @param {object} wrapper - The wrapper the stand-in waits for.
 * @param {Array<string|symbol>} propChain - The keys read from it.
 * @returns {string|undefined} The kind.
 * @private
 */
function standInKind(wrapper, propChain) {
	let current = wrapper;
	for (let index = 0; ; index++) {
		const internal = current.____slothletInternal;
		if (internal.invalid || !internal.state.materialized) return undefined;
		if (index === propChain.length) return registryKind(internal.impl);
		let descriptor;
		try {
			descriptor = Reflect.getOwnPropertyDescriptor(current, propChain[index]);
		} catch {
			return undefined;
		}
		if (descriptor === undefined || !("value" in descriptor)) return undefined;
		const child = resolveWrapper(descriptor.value);
		if (child === null) return index === propChain.length - 1 ? registryKind(descriptor.value) : undefined;
		current = child;
	}
}

/**
 * A member of what a loaded stand-in stands for, as a read of the member there gives it. A primitive's method is handed
 * out run on the primitive, since the stand-in it is called on cannot be one.
 * @param {*} node - What the stand-in stands for (see {@link standInNode}).
 * @param {string|symbol} prop - The member's key.
 * @returns {*} The member.
 * @private
 */
function standInMember(node, prop, receiver) {
	// The receiver the read was made on rides along (#1278): an object that inherits from a stand-in reading a
	// member of it runs the accessor with itself as `this`, as plain JS does. The node's own read keeps the
	// receiver it would have had. A primitive node answers as it answers itself: a read of its member is its own,
	// and the stand-in it is called on cannot be one (see the method below).
	const value =
		(typeof node !== "object" && typeof node !== "function") || receiver === undefined || receiver === node
			? node[prop]
			: Reflect.get(node, prop, receiver);
	if (typeof value !== "function" || node === null || typeof node === "object" || typeof node === "function") return value;
	return function standIn_primitiveMethod(...args) {
		return Reflect.apply(value, node, args);
	};
}

/** Whether {@link WaitingLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * The key a node's whole-queue shadow is kept under in its shadow cache: the judgments a write, definition or
 * removal makes fold every reader's changes, whoever queued them (#1256 review).
 * @type {symbol}
 * @private
 */
const QUEUED_SHADOW_ALL = Symbol("slothlet.queuedShadowAll");

/**
 * The members the waiting proxy answers itself before anything else, whatever stands behind it (see the get trap's
 * fast paths): the stand-in's own identity and serialization, never a member of the node it stands for. The queue's
 * answers for a member of the node skip them; the node's answers once it has loaded do not.
 * @type {Set<string>}
 * @private
 */
const WAITING_OWN_READS = setFrom(["length", "name", "toString", "valueOf", "toJSON"]);

/**
 * Close a node the way a stand-in for it was closed (#653): frozen when the stand-in's target reads as frozen, sealed
 * when it reads as sealed, and closed to extension otherwise. The target's own members are fixed so that only a
 * freeze reads as one (see ___createWaitingProxy). The node closes through its own traps, as a node closed directly.
 * @param {object} node - The node.
 * @param {Function} target - The stand-in's target, closed.
 * @returns {void}
 * @throws {TypeError} When the node refuses to close.
 * @private
 */
function lockAsStandIn(node, target) {
	if (Objects.isFrozen(target)) Objects.freeze(node);
	else if (Objects.isSealed(target)) Objects.seal(node);
	else Objects.preventExtensions(node);
}

/**
 * Make a change through a stand-in on the node it stands for (see {@link applyStandInChange}).
 * @param {object} wrapper - The wrapper the stand-in waits for, loaded.
 * @param {{chain: Array<string|symbol>, op: string, prop: string|symbol|null, payload: *}} change - The change.
 * @param {boolean} replayed - Whether the change is replayed after the node loaded.
 * @param {Array<{owner: object, generation: number}>|null} holders - The nodes a replayed change was queued on.
 * @returns {boolean} Whether the node took the change.
 * @throws {TypeError} When the chain does not reach an object (as in eager mode), or a replayed change is refused.
 * @private
 */
function makeStandInChange(wrapper, change, replayed, holders) {
	let node = wrapper.___createProxy();
	for (let ofIndex = 0, ofList = change.chain; ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		node = node[key];
	}
	// The node itself, as a module's change through `self` reaches it, rather than the view the walk hands the module
	// reading: the node's own traps judge the change as the module making it (#625).
	node = nodeBehind(node);
	const { op, prop, payload } = change;
	// A node further down that has not loaded either takes the change once it has: made on it now, the module's own
	// members it adopts as it loads would replace what was written (#653).
	const standIn = WeakSetMethods.has(STAND_INS, node);
	const nodeWrapper = standIn ? null : resolveWrapper(node);
	if (nodeWrapper && nodeWrapper.____slothletInternal.mode === "lazy" && !nodeWrapper.____slothletInternal.state.materialized) {
		replayHolders = holders;
		try {
			// The change keeps its place in the order it was made in (#1132): what it waits for goes with it, so a change
			// that was waiting for a call still does at the node it lands on. One made now, not off the queue, carries no
			// `after` and is placed by the queue it lands on.
			nodeWrapper.___queueStandInChange({ chain: [], op, prop, payload, after: change.after, tick: change.tick });
			// A write or definition a queued removal of the member came before lists the member where it put it —
			// after the scan's members — as the replay of the queue leaves it on the loaded folder (#1249 review),
			// where the node's own traps note it for one that lands at once (see the set and define traps).
			if (
				(op === "set" || op === "defineProperty") &&
				ArrayMethods.some(
					nodeWrapper.____slothletInternal.pendingChanges ?? [],
					(queued) => queued.prop === prop && queued.chain.length === 0 && queued.op === "deleteProperty"
				)
			) {
				SetMethods.add((nodeWrapper.____slothletInternal.writtenAfterDelete ??= new Set()), prop);
			}
		} finally {
			replayHolders = null;
		}
		// ownThen, not the patch: the reaction only suppresses the load's rejection — no user code, no
		// self/context/caller read.
		if (!nodeWrapper.____slothletInternal.state.inFlight) ownThen(nodeWrapper.___materialize(), undefined, () => {});
		return true;
	}
	// Handed to a stand-in, the change is queued, or made at once through applyStandInChange if its node loaded
	// since: either keeps the holders. Made on the node, it runs the node's code, which hands nothing on.
	if (standIn) replayHolders = holders;
	if (op === "lock") {
		lockAsStandIn(node, payload);
		return true;
	}
	if (replayed) {
		// A change replayed while a build is under way (its node loaded during a rebuild) lands on the node but takes no
		// note of itself, since the node's traps do not note inside a build, and the rebuild is about to reset the node:
		// the change is noted here, as the tree's own change, so the rebuild keeps it (#1136). One that left the member's
		// value or presence as it was is not noted. Read off the descriptors, never through the members.
		const holder = resolveWrapper(node);
		const memberState = () => {
			try {
				return Reflect.getOwnPropertyDescriptor(node, prop) ?? null;
			} catch {
				return null;
			}
		};
		const behind = (value) => {
			const held = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
			return held !== null ? (held.____impl ?? value) : value;
		};
		const changed = (before, after) => {
			if (before === null || after === null) return before !== after;
			if ("value" in before !== "value" in after) return true;
			if (!("value" in before)) return true;
			return !Objects.is(behind(before.value), behind(after.value));
		};
		const noted =
			holder !== null &&
			holder.____slothletInternal.invalid !== true &&
			prop !== null &&
			prop !== undefined &&
			!isFrameworkReservedKey(prop);
		const before = noted ? memberState() : null;
		if (op === "set") node[prop] = payload;
		else if (op === "defineProperty") Objects.defineProperty(node, prop, payload);
		else if (op === "deleteProperty") delete node[prop];
		else Objects.setPrototypeOf(node, payload);
		// The change is noted with the state the node was built with, read before it lands (#1132).
		if (noted && changed(before, memberState())) noteRuntimeChange(holder, prop, before ?? undefined);
		return true;
	}
	if (op === "set") return Reflect.set(node, prop, payload);
	if (op === "defineProperty") return Reflect.defineProperty(node, prop, payload);
	if (op === "deleteProperty") return Reflect.deleteProperty(node, prop);
	return Reflect.setPrototypeOf(node, payload);
}

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function WaitingLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
	built = true;
	return Base.layer(
		class Waiting extends Base {
			static {
				Base.define("waiting", {
					REFUSED_CHANGES,
					PENDING_CHANGES,
					PENDING_CALLS,
					changeAuthor,
					dropRefusedChanges,
					checkedStandIn,
					RESTART_FORWARD_TRAPS,
					setResyncStaleTargets,
					takeRefusedChange
				});
				Base.define("stand", { inPath: standInPath, inNode: standInNode, inMember: standInMember });
				Base.linkLayer(this, (methods, registered) => {
					realClass = registered;
					definitionBindsTarget = methods.values.definitionBindsTarget;
					inspectSafe = methods.inspect.safe;
					isFixedOnTarget = methods.is.fixedOnTarget;
					isFixedReadOnly = methods.is.fixedReadOnly;
					isTerminalData = methods.is.terminalData;
					nodeInCycle = methods.node.inCycle;
					liveThis = methods.nodes.liveThis;
					makerOf = methods.nodes.makerOf;
					nodeBehind = methods.node.behind;
					STAND_IN_UNLOADED = methods.nodes.STAND_IN_UNLOADED;
					NOT_QUEUED = methods.nodes.NOT_QUEUED;
					reportsWritable = methods.nodes.reportsWritable;
					WAITING_CHAINS = methods.nodes.WAITING_CHAINS;
					withKeptAccessorRead = methods.rules.withKeptAccessorRead;
					assertOwnedWriteAt = methods.rules.assertOwnedWriteAt;
					canDefine = methods.rules.canDefine;
					enforceCodeMember = methods.rules.enforceCodeMember;
					enforceRead = methods.rules.enforceRead;
					hostRunDefiner = methods.rules.hostRunDefiner;
					onImpl = methods.rules.onImpl;
					readOnBehalf = methods.read.onBehalf;
					takeCapturedAccess = methods.rules.takeCapturedAccess;
					withRestartForwarding = methods.rules.withRestartForwarding;
					checkpointHandout = methods.checkpoint.handout;
					runningRecord = methods.run.runningRecord;
					asFrameworkOp = methods.run.asFrameworkOp;
					inRunTree = methods.run.inRunTree;
					changeDomain = methods.run.changeDomain;
					takeRunWrite = methods.run.takeRunWrite;
					hasOwn = methods.has.own;
					PINNED_CODE_MEMBERS = methods.views.PINNED_CODE_MEMBERS;
					capturedView = methods.captured.view;
					unwrapSelfView = methods.views.unwrapSelfView;
					STAND_INS = methods.views.STAND_INS;
					viewsShared = methods.views.viewsShared;
					createNamedProxyTarget = methods.uw.createNamedProxyTarget;
					isAwaitableThen = methods.is.awaitableThen;
					resolveWrapper = methods.uw.resolveWrapper;
					STAND_IN_OWN_READS = methods.uw.STAND_IN_OWN_READS;
					trustedRootOwn = methods.uw.trustedRootOwn;
					registerProxy = methods.values.registerProxy;
					isWrapper = methods.brand.isWrapper;
					isClassInstance = methods.is.classInstance;
					inherits = methods.values.inherits;
					noteRuntimeChange = methods.traps.noteRuntimeChange;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				super(slothlet);
			}

			/**
			 * Create recursive waiting proxy for deep lazy loading
			 * Builds property chain (e.g., ["advanced", "calc", "power"]) and waits for all parent
			 * wrappers to materialize before accessing the final property.
			 *
			 * Waiting proxies are ONLY created when not materialized or in-flight.
			 * Once materialized, we return actual cached values, not waiting proxies.
			 * Therefore, waiting proxies always represent in-flight/unmaterialized state.
			 *
			 * CRITICAL: Caches waiting proxies by propChain key to ensure subsequent accesses
			 * return the SAME proxy object, which can then delegate once materialization completes.
			 * This matches v2's propertyProxyCache behavior.
			 *
			 * @private
			 * @param {Array<string|symbol>} [propChain=[]] - Property chain to resolve.
			 * @returns {Proxy} Proxy that waits for materialization before applying calls.
			 */
			___createWaitingProxy(propChain = []) {
				const wrapper = this;

				// Capture the caller context at creation time for read-level permission gating.
				// Chain traversal (e.g. `self.db.secrets.token`) is synchronous inside the calling
				// module's body, so the live store reflects the actual reader here. After the
				// chain returns a waiting proxy, the caller `await`s it from arbitrary code where
				// the caller context may no longer be set, so the live store is unreliable at
				// resolution time. The caller identity and request context are snapshotted into
				// a fresh object: in live runtime the context store is mutated as the stack
				// unwinds, so the store reference itself cannot be held. Null when created
				// outside a module.
				const __readGateStore = wrapper.____slothlet.contextManager?.tryGetContext?.();
				const __liveReadIdentity = __readGateStore ? wrapper.____slothlet.contextManager?.getCallerIdentity?.() : null;
				// A held view reading through this node reads for its reader as well as for whoever is reading (see
				// heldStandInRead): the reader is who the read is made as, and a module reading through it a call the reader's
				// standing has to fit within. A read no one could be found making stays no one's.
				const __heldRead =
					viewsShared.heldStandInRead?.wrapper === wrapper && !__liveReadIdentity?.unresolved && !__liveReadIdentity?.unaccounted
						? viewsShared.heldStandInRead
						: null;
				// Snapshot the reader's caller identity AND its trusted-root status. The store reference itself
				// can't be held (it unwinds after the async boundary), so carry the marker forward on the
				// snapshot — otherwise a host read (whose store is the trusted base store) would be seen by the
				// read gate as an anonymous, untrusted caller and fail closed.
				// Ask the context manager who is reading rather than taking the store's `currentWrapper`. Under the
				// live runtime that field is one slot shared by every in-flight call, so with two calls open at
				// once it can name the other one — and this snapshot is what attributes the read (and, for a
				// reference captured here and invoked later, the call). The manager disambiguates; the raw field
				// does not.
				// A reader that is code supplied to another call keeps that call as its ceiling (#597).
				const __liveReader = __liveReadIdentity?.currentWrapper ?? null;
				const __readGateIdentity = __heldRead
					? {
							currentWrapper: __heldRead.reader,
							ceiling: combineCeilings(
								__heldRead.ceiling,
								__liveReader === __heldRead.reader ? null : __liveReader,
								__liveReader ? (__liveReadIdentity.ceiling ?? null) : null
							)
						}
					: __liveReadIdentity;
				const __readGateCaller =
					__readGateStore || __heldRead
						? {
								currentWrapper: __readGateIdentity?.currentWrapper ?? null,
								ceiling: __readGateIdentity?.ceiling ?? null,
								context: __readGateStore?.context ?? null,
								[trustedRootOwn.TRUSTED_ROOT]: !__heldRead && __readGateStore?.[trustedRootOwn.TRUSTED_ROOT] === true
							}
						: null;

				// Cache key includes the caller's API path so two different modules touching the
				// same unmaterialized path before materialization completes don't share one cached
				// proxy — sharing would pin enforcement (and audit attribution) to whoever read
				// first. External readers (no caller) share a single "::" prefix since the read
				// gate exempts them anyway.
				// A ceiling (#597) is part of who is reading, so a proxy read under one is never shared with one read without.
				const __ceilingKey = ArrayMethods.join(
					mapList(identityCeilings(__readGateCaller), (call) => call.____slothletInternal?.apiPath),
					"^"
				);
				const __callerKey =
					(__readGateCaller?.currentWrapper?.____slothletInternal?.apiPath ?? "") + (__ceilingKey ? `^${__ceilingKey}` : "");
				const cacheKey = `${__callerKey}::${ArrayMethods.join(propChain, ".")}`;

				// Request-context bucketing on top of the cache key: conditional rules
				// (e.g. `condition: { scope: "restricted" }`) evaluate against the snapshotted
				// `context` object. If the same caller touches the same path under two
				// different `context.run({...}, …)` scopes, each scope must get its own
				// proxy — otherwise the second `await` would re-use the first context's
				// snapshot and conditional rules would fire against the wrong context
				// (potential bypass). Buckets keyed by context object via WeakMap so
				// per-request entries are GC'd when the request ends; no-context reads
				// fall through to a plain Map.
				const __readGateContextRef = __readGateStore?.context ?? null;
				const useContextBucket = __readGateContextRef && typeof __readGateContextRef === "object";
				let cache;
				if (useContextBucket) {
					cache = WeakMapMethods.get(wrapper.____slothletInternal.waitingProxyCacheByContext, __readGateContextRef);
					if (!cache) {
						cache = new Map();
						WeakMapMethods.set(wrapper.____slothletInternal.waitingProxyCacheByContext, __readGateContextRef, cache);
					}
				} else {
					cache = wrapper.____slothletInternal.waitingProxyCache;
				}

				// Return cached waiting proxy if it exists in the selected bucket
				if (MapMethods.has(cache, cacheKey)) {
					return MapMethods.get(cache, cacheKey);
				}

				// Waiting proxies always use function target since they represent unknown/in-flight values
				// Native typeof will always return "function" - use slothlet.node(target).type for actual state
				const waitingTarget = createNamedProxyTarget(`${wrapper.____slothletInternal.apiPath}_waitingProxy`, "waitingProxyTarget");
				// Its `name` is writable, as a bound function's `length` and `name` are not, so that only a freeze makes the target
				// read as frozen: a seal or a preventExtensions leaves it as it was (#653, see lockAsStandIn).
				Reflect.defineProperty(waitingTarget, "name", { __proto__: null, writable: true });
				// Note: wrapper lookup is via the proxy registry (registerProxy below) - do NOT attach ____slothletInternal
				// as an own property on waitingTarget; that was the attack vector we closed in step 2.

				// A change through the stand-in is a change at the path it stands for (#625, #653): judged at once, by the rule a
				// loaded node applies, then made on the node through its own traps — at once when it has loaded, and as it loads,
				// as whoever made it, when it has not (see replayStandInChanges).
				const nodePath = () => standInPath(wrapper, propChain);
				const assertChange = (prop) => {
					const parts = filterList(splitText(nodePath(), "."), Boolean);
					if (typeof prop === "string") listPush(parts, prop);
					assertOwnedWriteAt(wrapper, parts);
				};
				// What the code reading now (its module, or the host) last did to `prop` through a stand-in for this node while it
				// has not loaded: the member it assigned or defined, as a descriptor, or that it deleted — the last change it made
				// wins, so a removal after a write leaves the member gone to this reader. Only its own changes: another module's
				// queued value is that module's, read through the node's gates once it loads. Null when it made none.
				const queuedMember = (prop) => {
					const pending = wrapper.____slothletInternal.pendingChanges;
					if (!pending) return null;
					const reader = changeAuthor(wrapper.____slothlet.contextManager.getCallerIdentity(wrapper.____slothlet.instanceID));
					let written = false;
					let moved = false;
					let sawDelete = false;
					let found = false;
					for (let i = 0; i < pending.length; i++) {
						const change = pending[i];
						if (change.prop !== prop || change.by !== reader) continue;
						if (change.chain.length !== propChain.length || ArrayMethods.some(change.chain, (key, index) => key !== propChain[index]))
							continue;
						found = true;
						written = false;
						if (change.op === "set") {
							written = true;
							moved = sawDelete;
						} else if (change.op === "defineProperty") {
							written = true;
							moved = sawDelete;
						} else if (change.op === "deleteProperty") {
							sawDelete = true;
						}
					}
					if (!found) return null;
					// The member as the shadow of the queue's operations holds it (#1256 round 7): what plain
					// JavaScript leaves — a definition completed over the member as it stands, a write made, an
					// accessor kept the accessor it was. A member the shadow leaves non-configurable that the
					// stand-in's target does not hold is reported configurable, as the invariants require (see the
					// descriptor trap's virtualizing); one the target holds is answered as the target holds it.
					const member = memberAsSeen(prop);
					return {
						__proto__: null,
						member:
							member !== undefined && member.configurable === false && !hasOwn(waitingTarget, prop)
								? { __proto__: null, ...member, configurable: true }
								: member,
						deleted: member === undefined,
						written,
						moved
					};
				};
				// The members the code reading now wrote or defined through the stand-in and has not deleted
				// since, in the order the writes queued them — where the loaded folder lists them once it takes
				// the changes (#653): a member written again keeps the first write's place, one deleted and
				// written again moves to where the new write put it. Which of them the listing needs — only
				// the ones the scan does not already list, plus the ones a deletion came before the latest
				// write of (#1249 review) — is the listing's own question.
				const queuedWrittenNames = () => {
					const pending = wrapper.____slothletInternal.pendingChanges;
					if (!pending) return [];
					const reader = changeAuthor(wrapper.____slothlet.contextManager.getCallerIdentity(wrapper.____slothlet.instanceID));
					const written = setFrom([]);
					for (let i = 0; i < pending.length; i++) {
						const change = pending[i];
						if (change.by !== reader) continue;
						if (change.chain.length !== propChain.length || ArrayMethods.some(change.chain, (key, index) => key !== propChain[index]))
							continue;
						if (change.op === "set" || change.op === "defineProperty") SetMethods.add(written, change.prop);
						else if (change.op === "deleteProperty") SetMethods.delete(written, change.prop);
					}
					return setToArray(written);
				};
				const changeThroughStandIn = (op, prop, payload) => {
					assertChange(prop);
					// A full-isolation run's `self` changing a node that has not loaded yet (see runWrite): checked as above,
					// and kept in the run's own record instead of being made on the node as it loads.
					const runSink = takeRunWrite(wrapper, op === "setPrototypeOf" ? null : prop);
					if (runSink !== null) {
						if (op === "set") return runSink({ op: "set", value: unwrapSelfView(payload) });
						if (op === "defineProperty") return runSink({ op: "define", descriptor: payload });
						if (op === "deleteProperty") return runSink({ op: "delete" });
						return runSink({ op: "prototype", prototype: payload });
					}
					// An object written through the stand-in is data, as one written to the loaded node is (#826).
					if (op === "set") wrapper.___markAssignedData(unwrapSelfView(payload));
					else if (op === "defineProperty" && "value" in payload) wrapper.___markAssignedData(unwrapSelfView(payload.value));
					const change = { chain: copyList(propChain), op, prop, payload };
					if (wrapper.____slothletInternal.state.materialized) return wrapper.___applyStandInChange(change, false, replayHolders);
					wrapper.___queueStandInChange(change);
					return true;
				};
				// The folder the chain names below a wrapper that has not loaded yet (#1248), from the entry
				// record the build handed the wrapper: the member names the stood-for folder will hold, and
				// its own folder entries the same way, so listing the stand-in is the listing eager gives the
				// node. Null when the wrapper has loaded (the node it stands for answers), when the chain
				// leaves the scanned folders — a file's exports are its module's, known only once the module
				// loads — or when a key names no folder entry.
				const standInEntry = () => {
					const internal = wrapper.____slothletInternal;
					if (internal.state.materialized) return null;
					let folders = internal.entryFolders;
					if (!folders) return null;
					for (let index = 0; index < propChain.length - 1; index++) {
						const entry = MapMethods.get(folders, propChain[index]);
						if (!entry) return null;
						folders = entry.folders;
					}
					if (propChain.length === 0) return { names: internal.memberNames, sole: internal.soleEntry, self: internal.selfFile, folders };
					return MapMethods.get(folders, propChain[propChain.length - 1]) ?? null;
				};
				// A definition completed the way defineProperty completes one (#1249 review): the fields it
				// names stand, the rest come from the member as it is, and a member that was not there is
				// completed anew — value undefined, writable false, enumerable false, configurable false. The
				// definition's kind decides: accessor fields and data fields are never mixed. Shared with the
				// node's own traps through {@link WaitingLayer.___completeDescriptor}.
				const completeDescriptor = (base, descriptor) => wrapper.___completeDescriptor(base, descriptor);
				// The member as the reader sees it through the stand-in (#1249 review): the one the scan holds,
				// with the changes the reader queued for it folded in the way defineProperty folds them — a
				// write replaces it, a definition changes the fields it names, a removal takes it away.
				// Undefined when the member is not there: not scanned, and nothing queued but a removal. The
				// stand-in's own `length`, `name` and `prototype` are never the member.
				const memberAsSeen = (prop) => {
					const entry = standInEntry();
					// A member of a file the chain names — a file's exports are known only once it loads (#1248) —
					// stands as the scan's stand-in for it: whether the load provides the member, and with which
					// attributes, is unknown, so nothing is refused against a member guessed at here, and the
					// load's own completion judges what was queued (#1256 round 6). One the scan names stands the
					// same way; one a known folder does not hold is not there, and completes anew. A symbol names
					// no scanned member and no file's export the scan could know, so it is not there (#1256 round
					// 6) — the stand-in for it answers as the folder's own does.
					const memberThere = entry !== null && entry.names != null && entry.sole !== prop && SetMethods.has(entry.names, prop);
					// The changes the reader queued for this member at this chain, in the order made: only these
					// say the member is theirs — a member of a file that nothing queued for is not there to the
					// reader, whatever the load will provide, and answers as it did without a queue (#1256 round 7).
					const pending = wrapper.____slothletInternal.pendingChanges;
					const changes = [];
					if (pending) {
						const reader = changeAuthor(wrapper.____slothlet.contextManager.getCallerIdentity(wrapper.____slothlet.instanceID));
						// The member reads as the whole queue leaves it when the load decides what it holds: one the
						// scan holds, or one of a file whose exports are not known until the file loads — the last
						// write wins, as plain JavaScript reads the object the load leaves (#1256 round 7, the borrow
						// seam). On the run's own tree — a copy the run built, its epoch below the instance's — the
						// queue is the tree's state, so every change made on it folds the same way. On the instance's
						// nodes a run before its fork reads the instance as of its start, so only the reader's own
						// changes fold: a change the host queues after the start is the run's to receive when it
						// forks, not one it reads now. A member the scan rules out — a folder the scan names that
						// holds no such member — reads as its reader's own alone: another reader's new member waits
						// for the load, read through the node's gates once it loads (#625).
						const othersFold = (!(entry !== null && entry.names != null) || memberThere) && wrapper.____slothletInternal.epoch < 0;
						for (let i = 0; i < pending.length; i++) {
							const change = pending[i];
							if (change.prop !== prop) continue;
							if (!othersFold && change.by !== reader) continue;
							if (change.chain.length !== propChain.length || ArrayMethods.some(change.chain, (key, index) => key !== propChain[index]))
								continue;
							listPush(changes, change);
						}
					}
					// The member as a plain object the queue's operations are made on (#1256 round 7): what plain
					// JavaScript leaves is what the load leaves — a write replaces the member, a definition changes
					// the fields it names, a removal takes it away, and a write to an accessor with a setter runs
					// the setter here, the member staying the accessor it was.
					const shadow = { __proto__: null };
					if (memberThere || (!(entry !== null && entry.names != null) && typeof prop === "string" && changes.length !== 0)) {
						Reflect.defineProperty(shadow, prop, {
							__proto__: null,
							value: wrapper.___createWaitingProxy(concatLists(propChain, [prop])),
							writable: true,
							enumerable: true,
							configurable: true
						});
					}
					for (let i = 0; i < changes.length; i++) {
						const change = changes[i];
						if (change.op === "set") Reflect.set(shadow, prop, change.payload, shadow);
						else if (change.op === "defineProperty") Reflect.defineProperty(shadow, prop, change.payload);
						else if (change.op === "deleteProperty") Reflect.deleteProperty(shadow, prop);
					}
					return Reflect.getOwnPropertyDescriptor(shadow, prop);
				};
				// Whether a definition may apply to a member the queue leaves fixed, by the spec's own
				// ValidateAndApplyPropertyDescriptor rules (#1249 review): nothing makes a fixed member
				// configurable again or changes its enumerability; an accessor member keeps its kind and its
				// get and set; a data member that is still writable keeps taking definitions (a definition may
				// tighten it to read-only), while one already read-only keeps its value and takes no write.
				// The member the reader's queue leaves is what the check judges, not what the target landed: a
				// definition that fixed nothing on the target still fixed the member to its reader.
				const definitionApplies = (current, descriptor) => {
					const given = (field) => field in descriptor;
					if (given("configurable") && descriptor.configurable) return false;
					if (given("enumerable") && descriptor.enumerable !== current.enumerable) return false;
					if ("get" in current || "set" in current) {
						if (given("value") || given("writable")) return false;
						if (given("get") && descriptor.get !== current.get) return false;
						if (given("set") && descriptor.set !== current.set) return false;
						return true;
					}
					if (given("get") || given("set")) return false;
					if (!current.writable) {
						if (given("value") && !Objects.is(descriptor.value, current.value)) return false;
						if (given("writable") && descriptor.writable) return false;
					}
					return true;
				};
				const waitingHandler = {
					set(target, prop, value) {
						// A stand-in frozen (below) takes no write, as a frozen object takes none: the node will be frozen too.
						if (Objects.isFrozen(target)) return false;
						// A callable `then` would make the node awaitable (#571): refused at once, as a loaded node refuses it.
						if (prop === "then" && isAwaitableThen({ value })) {
							throw new wrapper.____SlothletError("API_MEMBER_THEN_RESERVED", { path: segmentsOf(nodePath()) });
						}
						// A member defined fixed through the stand-in (below) takes no write, on the stand-in or the node.
						if (isFixedReadOnly(target, prop)) {
							assertChange(prop);
							return false;
						}
						// A member the stand-in holds non-configurably — one a definition fixed on it — takes a write
						// only where the definition left it a writable data member, as plain JS does (#936): the value
						// lands on the target too, so the proxy invariants hold and the member reads and is described
						// as written. A read-only or accessor member is refused, as the node's is (#1249 review).
						const heldFixed = Reflect.getOwnPropertyDescriptor(target, prop);
						if (heldFixed?.configurable === false) {
							assertChange(prop);
							if (!("value" in heldFixed) || !heldFixed.writable) return false;
							if (!Reflect.defineProperty(target, prop, { __proto__: null, value })) return false;
						}
						// A member the reader's queue leaves not writable takes no write, and a fixed accessor with
						// no setter takes none, as the node's does (#1249 review): a definition queued for the
						// member made it so, landed on the target or not, and a write would change what the queue
						// answers. Nothing is queued, so the queue's member stays what the definition left.
						const seen = memberAsSeen(prop);
						if (seen !== undefined) {
							if ("get" in seen || "set" in seen) {
								if (!seen.set) {
									assertChange(prop);
									return false;
								}
							} else if (!seen.writable) {
								assertChange(prop);
								return false;
							}
						}
						return changeThroughStandIn("set", prop, value);
					},
					defineProperty(target, prop, descriptor) {
						// A name with the framework's prefix is absorbed as the node's own definition absorbs it (see absorbsFrameworkName).
						const absorbed = absorbsFrameworkName(target, prop, descriptor);
						if (absorbed !== undefined) return absorbed;
						// A callable `then` would make the node awaitable (#571): refused at once and first, as a loaded node refuses it.
						if (prop === "then" && isAwaitableThen(descriptor)) {
							throw new wrapper.____SlothletError("API_MEMBER_THEN_RESERVED", { path: segmentsOf(nodePath()) });
						}
						// A definition is checked against the member as the reader's queue leaves it (#1249 review):
						// a member the queue leaves fixed takes only a definition the spec allows against it — one
						// that would change its value, writability, enumerability or kind is refused before
						// anything is queued or landed, as the loaded folder's fixed member refuses it.
						const seen = memberAsSeen(prop);
						if (seen !== undefined && seen.configurable === false && !definitionApplies(seen, descriptor)) {
							assertChange(prop);
							return false;
						}
						if (!Reflect.isExtensible(target)) {
							// Freezing or sealing the stand-in fixes the members its target holds (its own `name` and `length`) once it
							// is closed. Those are the stand-in's, not the node's, which is closed the same way when it loads.
							if (hasOwn(target, prop)) return Reflect.defineProperty(target, prop, descriptor);
							// A stand-in closed to extension may not report a member it does not hold.
							return false;
						}
						// A member defined fixed is fixed on the stand-in too, which may not report one its target does not hold; one
						// already fixed there refuses a definition it cannot take, before anything is queued. A definition that fixes
						// the member lands the member as the reader sees it with the definition's fields over it, completed the way
						// defineProperty completes one (#1249 review): a partial definition changes nothing else, as on the loaded
						// folder, and a compatible redefinition of a fixed member succeeds and updates the target.
						if (descriptor.configurable === false || Reflect.getOwnPropertyDescriptor(target, prop)?.configurable === false) {
							assertChange(prop);
							if (!Reflect.defineProperty(target, prop, completeDescriptor(memberAsSeen(prop), descriptor))) return false;
						}
						return changeThroughStandIn("defineProperty", prop, { ...descriptor });
					},
					deleteProperty(target, prop) {
						// What the stand-in holds fixed it keeps, as the proxy invariants require; the node keeps it too.
						if (Reflect.getOwnPropertyDescriptor(target, prop)?.configurable === false) {
							assertChange(prop);
							return false;
						}
						return changeThroughStandIn("deleteProperty", prop);
					},
					setPrototypeOf(target, proto) {
						// A stand-in closed to extension keeps the prototype it reports, as a closed object does.
						if (!Reflect.isExtensible(target)) return Reflect.setPrototypeOf(target, proto);
						return changeThroughStandIn("setPrototypeOf", null, proto);
					},
					preventExtensions(target) {
						assertChange(null);
						// Freeze, seal, and preventExtensions all reach a proxy as this one operation, then define its members. The
						// stand-in is closed as the engine closes it, and the node is closed the same way after the changes made
						// before it: what the stand-in's target reads as once the operation is done (see lockAsStandIn).
						if (Reflect.isExtensible(target)) {
							const change = { chain: copyList(propChain), op: "lock", prop: null, payload: target };
							if (wrapper.____slothletInternal.state.materialized) {
								const queued = wrapper.___captureChange(change);
								const generation = wrapper.____slothletInternal.changeGeneration;
								// Pinned as the scheduler patch pins it: this runs on the host's queueMicrotask as it was when slothlet loaded.
								queueMicrotask(pinToCurrentCaller(() => wrapper.___makeQueuedChange(queued, generation)));
							} else wrapper.___queueStandInChange(change);
						}
						// The stand-in reports no prototype; closed, its target must hold the one it reports (proxy invariant).
						Reflect.setPrototypeOf(target, null);
						return Reflect.preventExtensions(target);
					},
					// A member the stand-in's reader assigned or defined through it, and has not deleted since, is there to that
					// reader as it would be on the node (#653). What the module will export is not known until it loads.
					// Once the node has loaded, what the stand-in stands for answers, within what the stand-in's own target fixes.
					has(target, prop) {
						const extensible = Reflect.isExtensible(target);
						const node = extensible ? standInNode(wrapper, propChain) : STAND_IN_UNLOADED;
						if (node !== STAND_IN_UNLOADED && node !== null && node !== undefined) return RESTART_FORWARD_TRAPS.has(node, target, prop);
						const entry = extensible ? standInEntry() : null;
						// A member the reader deleted through the stand-in is gone to them, scanned name or not (#1248):
						// the removal is queued for the load, and `in` answers as the loaded folder's will.
						const queued = queuedMember(prop);
						if (queued !== null) return !queued.deleted;
						return (
							(entry !== null && entry.names != null && entry.sole !== prop && SetMethods.has(entry.names, prop)) ||
							Reflect.has(target, prop)
						);
					},
					getOwnPropertyDescriptor(target, prop) {
						const extensible = Reflect.isExtensible(target);
						const node = extensible ? standInNode(wrapper, propChain) : STAND_IN_UNLOADED;
						if (node !== STAND_IN_UNLOADED && node !== null && node !== undefined) {
							return RESTART_FORWARD_TRAPS.getOwnPropertyDescriptor(node, target, prop);
						}
						const queued = extensible ? queuedMember(prop) : null;
						// A member the reader deleted through the stand-in is described as gone, scanned name or
						// not (#1248): the removal is queued for the load, and the descriptor answers as the
						// loaded folder's will. A member the stand-in's own target holds (`length`, `name`) is
						// answered with what the target holds: what remains under that name is the stand-in's
						// own — the stand-in's `length` and `name` (LIFECYCLE.md) — not the member's, so a gone
						// member hands the member's stand-in out to no one.
						if (queued !== null) {
							if (queued.deleted) return hasOwn(target, prop) ? Reflect.getOwnPropertyDescriptor(target, prop) : undefined;
							if (!hasOwn(target, prop)) return queued.member;
							// A member the reader wrote or defined stands over the stand-in's own (`length`, `name`):
							// what they wrote is described, as the loaded folder's member is (#1249 review). A member
							// the stand-in holds non-configurably — one a definition fixed on it — is answered as the
							// target holds it: the definition landed there with the member's own attributes, so that
							// descriptor is what the node will hold, and the proxy invariants require the report to
							// match it.
							const held = Reflect.getOwnPropertyDescriptor(target, prop);
							if (held !== undefined && !held.configurable) return held;
							return queued.member;
						}
						// A member the stood-for folder's scan names is described (#1248), holding what reading it
						// hands out — the stand-in one level down the chain reads as. The stand-in is closed only
						// what its target holds, so this answers for an open stand-in alone.
						const entry = extensible ? standInEntry() : null;
						if (entry !== null && entry.names != null && entry.sole !== prop && SetMethods.has(entry.names, prop)) {
							return {
								__proto__: null,
								value: wrapper.___createWaitingProxy(concatLists(propChain, [prop])),
								writable: true,
								enumerable: true,
								configurable: true
							};
						}
						return Reflect.getOwnPropertyDescriptor(target, prop);
					},
					ownKeys(target) {
						const extensible = Reflect.isExtensible(target);
						const node = extensible ? standInNode(wrapper, propChain) : STAND_IN_UNLOADED;
						if (node !== STAND_IN_UNLOADED && node !== null && node !== undefined) return RESTART_FORWARD_TRAPS.ownKeys(node, target);
						// A closed stand-in lists exactly what its target holds (proxy invariant), as it did.
						const entry = extensible ? standInEntry() : null;
						if (entry === null || entry.names == null) {
							// A closed stand-in's members are the target's alone: its descriptor trap answers what
							// the target holds once it is closed, so a member the reader made through it may not
							// be listed any more (#1256 round 7).
							if (!extensible) return Reflect.ownKeys(target);
							// A stand-in for a member the stood-for file holds: what the file exports is not known
							// until it loads, so nothing of the file's is listed — but a member the reader made
							// through the stand-in is theirs, listed as they made it (#1256 round 7).
							const keys = setFrom(concatLists(queuedWrittenNames(), Reflect.ownKeys(target)));
							return setToArray(keys);
						}
						// The scan's names come first, in the scan's order, as the loaded folder lists them; the
						// target's own keys — a function's `length` and `name`, and anything held on it — come
						// after, in their place when the scan names them too (#1248). A member the reader deleted
						// through the stand-in is not listed: the removal is queued for the load, and the listing
						// answers as the loaded folder's will. A member the reader wrote or defined through it
						// keeps the scan's place, as a write to a member the folder already has moves nothing —
						// only a deletion moves a member (#1249 review); one a deletion came before the latest
						// write of lists where the write put it — after the scan's names — and so does one beside
						// the scan's names (#653, #1248). Nor is the file the stood-for folder composes as its own
						// module (Rule 8, F05), whose exports are known only once it loads. When the scan knows a
						// member of the stood-for folder — a name of its own that is not the file it composes as
						// its module — and the folder holds no self-named or `addapi` file, the folder's loaded
						// form is the namespace of its members, never a function, so the target's own `length`
						// and `name` — the bound function's own, which the loaded folder never lists — leave the
						// listing (#1293). The target is open here (a closed one listed exactly above), and a
						// change made through an open stand-in is queued, never landed on its target, but for a
						// definition that fixes the member: the target holds a configurable `length` or `name`
						// only as the stand-in's own, which may be left out without breaking an invariant. The
						// reader's own member under either name lists from its queue as any written member does,
						// and one it deleted is gone, as on the loaded folder; a fixed one stays, as the
						// invariants require.
						const uw_names = setToArray(entry.names);
						let uw_scanHoldsMember = false;
						for (let ofIndex = 0; ofIndex < uw_names.length; ofIndex++) {
							if (uw_names[ofIndex] !== entry.sole) {
								uw_scanHoldsMember = true;
								break;
							}
						}
						const uw_targetKeys = Reflect.ownKeys(target);
						const uw_targetListed =
							!uw_scanHoldsMember || entry.self === true
								? uw_targetKeys
								: filterList(
										uw_targetKeys,
										(key) => (key !== "length" && key !== "name") || !Reflect.getOwnPropertyDescriptor(target, key).configurable
									);
						const keys = setFrom(
							concatLists(
								filterList(uw_names, (name) => {
									const queued = queuedMember(name);
									return (queued === null || (!queued.deleted && !(queued.written && queued.moved))) && entry.sole !== name;
								}),
								// A member the reader wrote or defined through the stand-in lists as they made it: one
								// the scan holds keeps the scan's place (the set keeps the first add), one a removal
								// came before lists where the write put it, and one the folder composes as its own
								// module (the sole entry) lists because the reader made it theirs (#1256 round 7).
								queuedWrittenNames(),
								uw_targetListed
							)
						);
						return setToArray(keys);
					},
					get(___target, prop, receiver) {
						// A stand-in is no node of its own: a kept node's access offered to it is dropped, before any code its
						// read runs (a getter of the node it stands for) could take it (#661). A kept node reading through it says
						// who it reads for to the one check of running a getter of the node it stands for (see runAccessor).
						takeCapturedAccess(wrapper);
						const kept = viewsShared.standInKeptRead?.standIn === wrapper ? viewsShared.standInKeptRead : null;
						viewsShared.standInKeptRead = null;
						// A member defined fixed through the stand-in reads as defined (proxy invariant), as it does
						// on the node — the definition landed on the stand-in's target, and the read answers it,
						// writable or not (#1249 review): a write to a fixed member is refused, so the definition
						// is the member's state, before the load as after it. A fixed accessor answers through its
						// getter with the read's receiver, or as undefined when it has none — the target holds the
						// accessor, and the engine requires the read to answer through it. A member the reader's
						// queue leaves not writable — or an accessor, with its getter or none — answers from the
						// queue's member the same way (#1249 review): a definition queued for the member made it
						// so, whether that definition landed on the target or not, and a write to it is refused,
						// so the queue's member is the member's state to its reader, before the load as after it.
						const fixed = Reflect.getOwnPropertyDescriptor(waitingTarget, prop);
						if (fixed && !fixed.configurable) {
							if ("get" in fixed || "set" in fixed) return fixed.get ? FunctionMethods.call(fixed.get, receiver) : undefined;
							if ("value" in fixed) return fixed.value;
						}
						const seen = memberAsSeen(prop);
						// A member only the reader's queue holds — the stood-for file's exports are not known yet, so
						// the member is theirs alone: it answers as the plain object the queue leaves, before the
						// load as after it (#1256 round 7). The stand-in's own reads keep their own answers: `then`
						// is the await's contract, and the framework's names are no member of anyone's.
						const uw_entry = standInEntry();
						const uw_scanned =
							uw_entry !== null && uw_entry.names != null && uw_entry.sole !== prop && SetMethods.has(uw_entry.names, prop);
						if (
							seen !== undefined &&
							!SetMethods.has(STAND_IN_OWN_READS, prop) &&
							!SetMethods.has(WAITING_OWN_READS, prop) &&
							!isFrameworkName(prop) &&
							!uw_scanned
						) {
							if ("get" in seen || "set" in seen) return seen.get ? FunctionMethods.call(seen.get, receiver) : undefined;
							return seen.value;
						}
						if (seen !== undefined && (seen.configurable === false || !("value" in seen) || seen.writable === false)) {
							if ("get" in seen || "set" in seen) return seen.get ? FunctionMethods.call(seen.get, receiver) : undefined;
							return seen.value;
						}
						if (prop === "then") {
							// Make waiting proxies thenable so `await lg[0]` resolves after materialization
							// This enables seamless consumer access to custom proxy properties (e.g., array indices)
							// without requiring manual ___materialize() calls or setTimeout hacks
							return (onFulfilled, onRejected) => {
								// Read for a run: what the read settles with is handed to it as the run is handed a value it reads
								// (see helpers/run-snapshot), not as the instance holds it now.
								const runSnap = anyRunOpen() ? (runningRecord(wrapper.____slothlet)?.snap ?? null) : null;
								// A load this await waits on settles with the instance's shutdown instead of hanging past a teardown
								// that will never finish it (#1132), as a call's load does (see ___applyLoaded's ___awaitLoad).
								const ___awaitLoad = (promise) => ___awaitEndedLoad(wrapper.____slothlet, promise);
								const waitingProxy_thenResolve = async () => {
									// Ensure materialization completes
									if (!wrapper.____slothletInternal.state.materialized) {
										await ___awaitLoad(wrapper.___materialize());
									}

									// Walk propChain through wrapper/impl to resolve the value
									let current = wrapper;
									// Tracks the last parent/prop traversed into a child wrapper, so the
									// post-loop return of that wrapper's impl can be read-gated correctly.
									let __gateParent = null;
									let __gateProp = null;
									// Resolve the remaining chain below a value that has no wrapper to route through — an
									// adopted non-wrapper child, or an impl member that was never adopted. Plain property
									// access hop by hop; segments beyond a nullish hop resolve to undefined, exactly as raw
									// member access would. A function node's members that are not adopted — its own
									// `prototype`, a static method, a member defined non-enumerable on it — are such hops
									// (`await fn.prototype.method`, #632).
									const __descendRest = (startValue, nextIndex) => {
										let descended = startValue;
										for (let __di = nextIndex; __di < propChain.length; __di++) {
											if (descended === null || descended === undefined) return undefined;
											descended = descended[propChain[__di]];
										}
										return descended;
									};
									for (let __chainIndex = 0; __chainIndex < propChain.length; __chainIndex++) {
										const chainProp = propChain[__chainIndex];
										// `current` is always the raw wrapper initially and only reassigned to `_childW` when truthy; it can never become falsy during the loop.
										/* v8 ignore if */
										if (!current) return undefined;

										// If current wrapper's ____impl is a custom proxy, delegate remaining chain
										if (
											current.____slothletInternal.impl &&
											typeof current.____slothletInternal.impl === "object" &&
											util.types.isProxy(current.____slothletInternal.impl)
										) {
											// Delegate this chainProp and all remaining to custom proxy. The first read runs the module's
											// trap, read for the reader the chain was read by as a call of the node, as getTrap reads it (#632).
											let result = readOnBehalf(__readGateCaller ?? null, () => {
												const read = current.___readImplMember(chainProp);
												enforceCodeMember(current, layerMethodOriginal(read) ?? read);
												return read;
											});
											for (let i = __chainIndex + 1; i < propChain.length; i++) {
												if (result === null || result === undefined) return undefined;
												result = result[propChain[i]];
											}
											return result;
										}

										// Check wrapper children first
										const isInternal = isFrameworkReservedKey(chainProp);
										if (!isInternal && hasOwn(current, chainProp)) {
											// A getter the node holds runs for the reader the chain was read by (#597).
											const child = readOnBehalf(__readGateCaller ?? null, () => current[chainProp]);
											const _childW = resolveWrapper(child);
											if (_childW) {
												__gateParent = current;
												__gateProp = chainProp;
												current = _childW;
												// Ensure child is materialized too
												if (current.____slothletInternal.mode === "lazy" && !current.____slothletInternal.state.materialized) {
													await ___awaitLoad(current.___materialize());
												}
												continue;
											}
											// A chain continuing below a non-wrapper child must descend, not return the member. Every
											// enumerable member is adopted as a wrapper, so the suite builds no non-wrapper child to drive this arm.
											/* v8 ignore start */
											if (__chainIndex < propChain.length - 1) {
												const descendedChild = __descendRest(child, __chainIndex + 1);
												if (descendedChild !== undefined) {
													enforceRead(current, ArrayMethods.join(copyList(propChain, __chainIndex), "."), descendedChild, __readGateCaller);
												}
												return descendedChild;
											}
											/* v8 ignore stop */
											// Lazy read-level permission gating — parity with getTrap.
											enforceRead(current, chainProp, child, __readGateCaller);
											return child;
										}

										// Check ____impl properties
										const implValue = current.____slothletInternal.impl
											? readOnBehalf(__readGateCaller ?? null, () => current.____slothletInternal.impl[chainProp])
											: undefined;
										// A function member that is this node's own function or an ancestor's is that node, as the get
										// trap reads it: the chain goes on from there.
										const __cycleNode = nodeInCycle(current, implValue);
										if (__cycleNode !== null) {
											__gateParent = current;
											__gateProp = chainProp;
											current = __cycleNode;
											continue;
										}
										if (implValue !== undefined) {
											// An impl member holding the module's code — a static method, a function's `prototype` — is
											// read for the reader the chain was read by as a call of the node, as getTrap reads it (#632).
											// Checked before descending, so nothing reached through it escapes the check.
											readOnBehalf(__readGateCaller ?? null, () => enforceCodeMember(current, implValue));
											// Same chain-consumption rule as the child arm above: an impl member mid-chain is a
											// waypoint, not the destination. A function's own `prototype`, or a member the module
											// defined on its function, is one (`await fn.prototype.method`).
											if (__chainIndex < propChain.length - 1) {
												const descendedImpl = __descendRest(implValue, __chainIndex + 1);
												if (descendedImpl !== undefined) {
													enforceRead(current, ArrayMethods.join(copyList(propChain, __chainIndex), "."), descendedImpl, __readGateCaller);
												}
												return descendedImpl;
											}
											// Lazy read-level permission gating — this path reads impl directly,
											// bypassing getTrap, so the gate must be applied explicitly here.
											enforceRead(current, chainProp, implValue, __readGateCaller);
											return implValue;
										}

										return undefined;
									}

									// If we get here with no propChain consumed, return the impl itself — to the host. A module gets the
									// node, as it does once the node has loaded: the Proxy's traps are its module's code, which a read
									// through the node checks as a call of the node, and a read of the Proxy itself would not (#632).
									// A composition layer is not the module's own Proxy: it is the node's own composed value, which
									// the reader never holds — the node answers for it below (#1282, #1289).
									if (
										current.____slothletInternal.impl &&
										typeof current.____slothletInternal.impl === "object" &&
										util.types.isProxy(current.____slothletInternal.impl) &&
										!isCompositionLayer(current.____slothletInternal.impl) &&
										!(__readGateCaller?.currentWrapper && wrapper.____slothlet.handlers?.permissionManager?.isEnabled())
									) {
										return current.____slothletInternal.impl;
									}
									// The propChain resolved entirely through child wrappers — the final
									// wrapper's impl is the terminal value. Gate it against the last
									// parent/prop traversed (a primitive-backed child wrapper lands here).
									// __gateParent is always set here: reaching this point means the loop
									// traversed at least one child wrapper. The guard covers only the
									// structurally-unreachable empty-propChain case.
									/* v8 ignore else */
									if (__gateParent) {
										enforceRead(__gateParent, __gateProp, current.____slothletInternal.impl, __readGateCaller);
									}
									const finalImpl = current.____slothletInternal.impl;
									// A chain ending on a namespace or plain-object node must NOT resolve to the impl:
									// materialization adopts its members onto the wrapper and deletes them from `____impl`, so the
									// impl here is the depleted leftover and every first await of such a chain read as a
									// permanently-empty object (#255). Resolve to the wrapper's live proxy instead — the same
									// object eager hands back and later lazy accesses return — so members, read gating, and
									// identity stay attached. Terminal data (primitives and the built-ins the read gate
									// classifies), arrays (transparent data leaves, never depleted), and callables keep
									// resolving to the value itself.
									// The same argument applies to a CALLABLE node that carries members its impl does not.
									// A file+directory collision merges the losing folder's members onto the surviving
									// WRAPPER (api-assignment.mjs mergeOffSlotCollisionFolder), and adoption moves children
									// there too, so resolving such a chain to the bare callable drops every one of them:
									// `await api.pair.dlog` came back with `Object.keys()` empty and `dlog.only` undefined,
									// while the same node reached stepwise — or under eager — carried both. A plain callable
									// leaf has no such members and still resolves to the function itself, so identity is
									// unchanged for everything except the shape that was losing data.
									const callableCarriesWrapperMembers =
										typeof finalImpl === "function" &&
										ArrayMethods.some(Objects.keys(current), (key) => !isFrameworkReservedKey(key) && !Objects.hasOwn(finalImpl, key));
									// A module awaiting a callable node gets the node, as it does once the node has loaded, and never the
									// function behind it: that function carries no gate, so calling it would skip the node's call check
									// (#632). The host, which no rule gates, still gets the function itself.
									const __permissionManager = wrapper.____slothlet.handlers?.permissionManager;
									const callableReadByModule =
										typeof finalImpl === "function" &&
										Boolean(__readGateCaller?.currentWrapper) &&
										__permissionManager?.isEnabled() === true;
									// The walk ending on the node's own composed value (a composition layer) resolves to the node,
									// as eager's await does and every later lazy read gives: the layer is the node's own
									// construction, never a value a reader holds — its members answer through the node, and a raw
									// layer lists the framework's own bookkeeping keys beside them (#1282, #1289). A callable impl
									// that is no layer keeps the value itself: its members sit on it, not on the wrapper, and the
									// plain callable leaf resolves as it always has.
									if (
										callableCarriesWrapperMembers ||
										callableReadByModule ||
										isCompositionLayer(finalImpl) ||
										(finalImpl !== null && typeof finalImpl === "object" && !Arrays.isArray(finalImpl) && !isTerminalData(finalImpl))
									) {
										const resolvedProxy = current.____slothletInternal.proxy;
										// A module's captured floor has to survive the resolution: the snapshot taken when the
										// chain was read is the only record of who is holding this reference, and without the
										// per-reader view a later read through it would arrive caller-less and be treated as
										// host-initiated — the borrowed-authority hole capture binding exists to close. Same
										// gates as bindCapturedIdentity: nothing to enforce without a permission
										// manager, and the capture escape hatch is honoured.
										const __capturedReader = __readGateCaller?.currentWrapper ?? null;
										const __pm = wrapper.____slothlet.handlers?.permissionManager;
										if (__capturedReader && __pm && __pm.isEnabled() && __pm.isCaptureEnabled?.() !== false) {
											return capturedView(resolvedProxy, __capturedReader, true, __readGateCaller.ceiling ?? null);
										}
										return resolvedProxy;
									}
									return finalImpl;
								};

								// A change queued through a stand-in that the node it reached refused fails this await (#653).
								// The chain is handed back, so a `then` called with one callback leaves the rejection to the promise it
								// returns, as a promise's own `then` does, instead of losing it.
								return PromiseMethods.then(
									PromiseMethods.then(waitingProxy_thenResolve(), (value) => {
										const refused = takeRefusedChange(wrapper, propChain);
										if (refused) throw refused;
										return runSnap === null || resolveWrapper(value) !== null ? value : handOutRaw(runSnap, value);
									}),
									onFulfilled,
									onRejected
								);
							};
						}
						if (prop === "____slothletInternal") return undefined; // blocked: do not expose internal state through waiting proxy
						if (prop === "___materialize") return FunctionMethods.bind(wrapper.___materialize, wrapper);
						// Note: ____impl is NOT exposed through the waiting proxy - use resolveWrapper(proxy).____impl internally.

						// Once the node has loaded, a stand-in kept from before answers as what it stands for answers a read of its
						// path now: a default-export Map's methods, an object's members, a string's characters.
						if (!SetMethods.has(STAND_IN_OWN_READS, prop)) {
							const node = standInNode(wrapper, propChain);
							if (node !== STAND_IN_UNLOADED && node !== null && node !== undefined) {
								const end = kept ? resolveWrapper(node) : null;
								if (!end) return standInMember(node, prop, receiver);
								// A kept stand-in reads for the module that kept it: the read of the node says so to the node's own
								// check, as a kept node's read does, so code the read runs (a getter) cannot make it anyone else's (#661).
								return end.___accessAsKept(kept.reader, () => standInMember(node, prop, receiver));
							}
						}

						// Trigger materialization if needed (fire-and-forget)
						// This ensures lazy wrappers start loading when accessed
						if (
							wrapper.____slothletInternal.mode === "lazy" &&
							!wrapper.____slothletInternal.state.materialized &&
							!wrapper.____slothletInternal.state.inFlight
						) {
							// Silently catch errors — callers that explicitly await ___materialize() will
							// observe the rejection; this fire-and-forget path must never produce an
							// unhandled rejection (e.g. collision mode "error" during background trigger).
							// Rejection handler is intentionally empty — errors are surfaced via the explicit-await path.
							/* v8 ignore next */
							ownThen(wrapper.___materialize(), undefined, () => {});
						}

						if (prop === util.inspect.custom) {
							// Custom inspect for console.log
							// If in flight, return waiting proxy target
							if (wrapper.____slothletInternal.state.inFlight) {
								return waitingTarget;
							}
							// If unmaterialized, return waiting proxy target
							if (!wrapper.____slothletInternal.state.materialized) {
								return waitingTarget;
							}
							// Check if property exists after materialization
							// impl is always non-null when state.materialized is true; missing-impl is a structurally impossible state.
							/* v8 ignore else */
							if (wrapper.____slothletInternal.impl) {
								// The chain is read through the node, as each of its reads is gated, and what it resolves to is shown as
								// the node's hook shows a value: never as the module's runnable code to a module (#632).
								let current = wrapper.____slothletInternal.proxy;
								for (let ofIndex = 0, ofList = propChain; ofIndex < ofList.length; ofIndex++) {
									const chainProp = ofList[ofIndex];
									if (current === null || current === undefined) return undefined;
									current = current[chainProp];
								}
								return inspectSafe(current, [], wrapper.___inspectReaderIsModule(), wrapper.____slothlet);
							}
							// `impl` is always non-null when `state.materialized` is true; `materialized=true && !impl` is a structurally impossible state.
							/* v8 ignore next */
							return waitingTarget;
						}
						if (typeof prop === "symbol") return undefined;
						if (prop === "length") {
							// For waiting proxies in lazy mode, we can't know the length until materialized
							// Return 0 as a placeholder - the actual length will be available after materialization
							return 0;
						}
						// waitingTarget.name is always the non-empty api-path based string; the || fallback is unreachable.
						if (prop === "name") return /* v8 ignore next */ waitingTarget.name || "waitingProxyTarget";
						if (prop === "toString") {
							// For waiting proxies, we can't access impl yet, so use target
							return FunctionMethods.bind(functionToString, waitingTarget);
						}
						if (prop === "valueOf") {
							// For waiting proxies, we can't access impl yet, so use target
							return FunctionMethods.bind(PrototypeFunctions.Object.valueOf, waitingTarget);
						}
						if (prop === "toJSON") {
							// Called by JSON.stringify / util.inspect / pretty-format to serialize objects.
							// Waiting proxies don't have an impl yet, so return undefined (treated as non-serializable).
							return () => undefined;
						}
						// CRITICAL: Check if wrapper.____slothletInternal.impl is already set
						// This allows property access once ____impl is populated (matches v2 behavior)
						// Lifecycle events, metadata, and ownership may still be in progress
						// This handles custom proxy behavior like array access on devices proxy
						// Custom proxies return plain objects/values that should NOT be wrapped
						if (
							wrapper.____slothletInternal.impl !== null &&
							wrapper.____slothletInternal.impl !== undefined &&
							typeof wrapper.____slothletInternal.impl === "object" &&
							util.types.isProxy(wrapper.____slothletInternal.impl)
						) {
							// Direct delegation to custom proxy
							// Traverse propChain through the custom proxy first
							let result = wrapper.____slothletInternal.impl;
							for (let ofIndex = 0, ofList = propChain; ofIndex < ofList.length; ofIndex++) {
								const chainProp = ofList[ofIndex];
								result = result[chainProp];
							}
							// Then access the requested prop on the result
							return result[prop];
						}

						// CRITICAL: After materialization OR if ____impl is set, resolve through property chain
						// Check ____impl FIRST (not just _state.materialized) to match v2 behavior where
						// once state.materialized variable was set, values were returned synchronously
						// This allows waiting proxies to resolve immediately once ____impl is available,
						// even if _state.inFlight is still true (materialization finishing up)
						if (wrapper.____slothletInternal.impl !== null && wrapper.____slothletInternal.impl !== undefined) {
							// Start from the parent wrapper and traverse using wrapper properties
							let current = wrapper;
							let remainingChain = copyList(propChain);

							// Traverse propChain through wrapper properties until we hit a custom proxy
							for (let i = 0; i < propChain.length; i++) {
								const chainProp = propChain[i];

								// If current wrapper has a custom proxy, delegate remaining chain to it
								if (
									current.____slothletInternal.impl &&
									typeof current.____slothletInternal.impl === "object" &&
									util.types.isProxy(current.____slothletInternal.impl)
								) {
									// Traverse remaining propChain through the custom proxy, as the module it belongs to (#597)
									return onImpl(current, (impl) => {
										let proxyResult = impl;
										for (let ofIndex = 0, ofList = remainingChain; ofIndex < ofList.length; ofIndex++) {
											const remainingProp = ofList[ofIndex];
											proxyResult = proxyResult[remainingProp];
										}

										// Now access the final prop on the result
										return proxyResult[prop];
									});
								}

								const isInternal = isFrameworkReservedKey(chainProp);
								// Own members only, like every other chain-walk site: `current` is a raw wrapper, so
								// `in` would keep walking into the framework's prototype. A prototype hit here was
								// only ever saved by resolveWrapper() returning null below — rely on the same
								// own-only rule instead of that mitigation.
								if (!isInternal && current && hasOwn(current, chainProp)) {
									const cached = current[chainProp];

									// Get the wrapper from cached proxy
									const _cachedW2 = resolveWrapper(cached);
									// Cached chain items are always wrappers; the non-wrapper else path is unreachable.
									/* v8 ignore start */
									if (_cachedW2) {
										current = _cachedW2;
										ArrayMethods.shift(remainingChain); // Remove this prop from remaining chain
									} else {
										// Cached value is not a wrapper (primitive or unwrapped object)
										return undefined;
									}
									/* v8 ignore stop */
								} else {
									// Property doesn't exist in property chain
									return undefined;
								}
							}

							// CRITICAL: If current wrapper's ____impl is a custom proxy, delegate property access to it
							// Custom proxies handle their own property access (array indices, computed properties, etc.)
							if (
								current &&
								current.____slothletInternal.impl &&
								typeof current.____slothletInternal.impl === "object" &&
								util.types.isProxy(current.____slothletInternal.impl)
							) {
								// A module's own Proxy answers as that module (#597).
								return current.___readImplMember(prop);
							}

							// Now check if the final prop exists in the resolved wrapper.
							// Exact reserved names, not an underscore prefix — a module's own `_x` export resolves
							// here like any member. Own members only: `current` is structurally a raw wrapper (it
							// starts as `wrapper` and the walk only ever reassigns it to a truthy resolveWrapper()
							// result — the non-wrapper arm returns undefined above), and a wrapper's prototype is
							// the framework's, which `in` would wrongly reach into.
							// The member is read through the node, as a read of its path answers once the folder has loaded: the raw
							// wrapper's own slot holds a primitive member's child node, not the primitive.
							const isFinalInternal = isFrameworkReservedKey(prop);
							if (!isFinalInternal && hasOwn(current, prop)) {
								const node = current.____slothletInternal.proxy;
								if (!kept) return node[prop];
								return withKeptAccessorRead({ wrapper: current, reader: kept.reader }, () => node[prop]);
							}

							// Property doesn't exist
							return undefined;
						}

						// CRITICAL FIX: Before materialization, check if prop exists in wrapper
						// This handles collision-merged file properties that are added to wrapper BEFORE materialization
						// For lazy folders in merge mode, file properties are attached to wrapper during collision handling
						// These properties should be accessible immediately without waiting for full materialization
						const isInternal = isFrameworkReservedKey(prop);
						if (!isInternal && hasOwn(wrapper, prop)) {
							wrapper.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_WAITING_GET_PREMATURE",
								apiPath: wrapper.____slothletInternal.apiPath,
								prop
							});
							return wrapper[prop];
						}

						// CRITICAL FIX #2: For collision-merged lazy folders, trigger materialization immediately
						// This ensures folder children are available on wrapper before returning
						// Without this, folder properties remain as waiting proxies instead of being accessible
						if (
							wrapper.____slothletInternal.needsImmediateChildAdoption &&
							wrapper.____slothletInternal.materializeFunc &&
							!wrapper.____slothletInternal.state.materialized &&
							!wrapper.____slothletInternal.state.inFlight
						) {
							wrapper.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_WAITING_GET_IMMEDIATE_MAT",
								apiPath: wrapper.____slothletInternal.apiPath,
								prop
							});
							// Trigger materialization NOW (async but we'll check after)
							// ownThen, not the patch: the reaction only logs the materialization failure — no user code,
							// no self/context/caller read.
							ownThen(wrapper.___materialize(), undefined, (err) => {
								wrapper.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_WAITING_GET_IMMEDIATE_MAT_ERROR",
									apiPath: wrapper.apiPath,
									error: err.message
								});
							});
							// Now check if prop is in wrapper after materialization started
							// ___adoptImplChildren runs synchronously within ___materialize before any awaits
							const isInternal = isFrameworkReservedKey(prop);
							if (!isInternal && hasOwn(wrapper, prop)) {
								wrapper.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_WAITING_GET_IMMEDIATE_MAT_SUCCESS",
									apiPath: wrapper.____slothletInternal.apiPath,
									prop
								});
								return wrapper[prop];
							}
						}

						// If materialization is in flight but not complete, return waiting proxy
						if (wrapper.____slothletInternal.state.inFlight) {
							// Materialization started but not complete yet
							// Return waiting proxy to allow chaining, but slothlet.node(target).type reports IN_FLIGHT
							return wrapper.___createWaitingProxy(concatLists(propChain, [prop]));
						}

						// Not yet materialized and not in flight - create waiting proxy that will trigger materialization
						return wrapper.___createWaitingProxy(concatLists(propChain, [prop]));
					},

					// `invoke` runs the chain's end once it has loaded: a call, or `new` from the construct trap below (#685).
					// The call's promise is handed back through `handBack`, never returned from the `async` body as it is: the job the
					// engine runs to adopt it would read as the caller handling it (#745). The body's promise joins the call's class.
					apply(___target, ___thisArg, args, invoke) {
						const ___cell = { outer: undefined };
						// A call whose node has not loaded applies once it has; the continuation its application awaits can run
						// behind another call's, so the calls would land out of the order they were made. Each one waits for the
						// call made before it (#1132). One made from inside another's application runs within it and waits for
						// none, or the two would wait on each other.
						let ___entry = null;
						if (wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized) {
							let ___calls = WeakMapMethods.get(PENDING_CALLS, wrapper.____slothlet);
							if (___calls === undefined) {
								___calls = { tail: null, depth: 0, pending: 0 };
								WeakMapMethods.set(PENDING_CALLS, wrapper.____slothlet, ___calls);
							}
							let ___settled = false;
							let ___settle;
							const ___done = new Promise((resolve) => {
								___settle = resolve;
							});
							___calls.pending++;
							___entry = {
								prev: ___calls.depth > 0 ? null : ___calls.tail,
								done: ___done,
								settled: false,
								deferred: [],
								settle: (___skipFlush) => {
									if (___settled) return;
									___settled = true;
									___entry.settled = true;
									___calls.pending--;
									// The changes queued through stand-ins while this call was waiting apply now, after it and before
									// whatever waits for it (#1132): the next call's application awaits `done`, which resolves below.
									// A shutdown takes the entry without them: the instance is going away, and its nodes with it.
									const ___waiting = ___entry.deferred;
									___entry.deferred = [];
									if (___skipFlush !== true) flushDeferredChanges(___waiting);
									___settle();
								}
							};
							// A call made inside another's application settles before the one it is within does, so the tail stays
							// the outermost call's: waiting for it waits for every call made before it as well.
							if (___calls.depth === 0) ___calls.tail = ___entry;
						}
						___cell.outer = waitingHandler.___applyLoaded(___cell, ___target, ___thisArg, args, invoke, ___entry);
						if (___entry !== null) {
							// A queued call the instance never applies rejects with `INSTANCE_SHUT_DOWN` at shutdown instead of
							// hanging past the teardown (#1132): the call waits on its application and on the instance's end
							// through a registration the shutdown settles, and the application it beat settles on its own or
							// keeps no one waiting. While the application is suspended, the forwarding is the application's
							// own promise's only reaction, and the caller's await is the queued promise's only one: the
							// engine reads a suspended application's caller off the promise chain, promise by promise, and
							// a second reaction on either one stops that read before it reaches the caller. Once the
							// application has settled, the class may quiet the application's promise with a no-op reaction
							// of its own when the queued promise took the reporter role and the class is still unhandled
							// (see joinedRejects) — it can only land at or after the application's rejection, so no read of
							// a suspended caller is left for it to stop. The registration is released by a reaction on the
							// forwarding's own promise — settled when the application's is, and on no chain the engine reads
							// a caller off — so a call still waiting keeps its registration and one that settled holds
							// nothing of the instance.
							let ___queuedReject = null;
							let ___forwarded = null;
							const ___queued = new Promise((resolve, reject) => {
								___queuedReject = reject;
								// The body settles the queued promise with the call's value itself, under the caller the call was
								// made by (#1254); this resolve is the hand it takes. The forwarding below still fulfils it the way
								// it did, and does so as a no-op once the body has settled it.
								___cell.resolveQueued = resolve;
								___forwarded = ownReaction(PrototypeFunctions.Promise.then, ___cell.outer, resolve, (reason) => {
									// The queued promise joins the application's promise's class (see promise-context,
									// "Handled call promises"): the class's reporter role and the quieting of its members
									// are what decide whether the rejection the caller holds reports, as the one promise
									// plain JavaScript would report on (#745). The class is told here, before the queued
									// promise rejects, so its members are quieted with the class's own reaction rather
									// than one reported unhandled. The rejection is still handed on through the queued
									// promise's own `reject` — the engine reads a suspended application's caller along
									// the resolution, and a wrapper in `resolve`'s place stops that read (#1163).
									joinedRejects(___cell.outer, ___queued, reason);
									// What the caller sees crosses between the modules the views mapped (#667), as the view's own
									// derive crossed it before; run under the call's caller, as the view's pinned reaction did. A
									// mapping that throws rejects with the thrown error, as the view's derive did before it — the
									// promise settles either way (#1254).
									___cell.settling = true;
									let mapped = reason;
									if (___cell.mapReason) {
										// Crossed for a reader: run under the caller the call was made by, as the view's pinned
										// reaction did (#1254). The body's synchronous part set `underCaller` before this promise
										// existed, so a refusal or a failed load maps under the same caller.
										try {
											mapped = ___cell.underCaller(() => ___cell.mapReason(reason));
										} catch (crossingError) {
											/* v8 ignore next -- crossTo views a value it cannot describe instead of throwing; this guards an engine failure (a stack overflow) the suite cannot drive, so the call settles instead of hanging. */
											mapped = crossingError;
										}
									}
									reject(mapped);
								});
							});
							joinClass(___cell.outer, ___queued);
							// The views the call went through map their value onto the settlement itself (#1254): they find the
							// cell by the promise, claim by the reader the view call recorded, and compose in the order they
							// claimed, the same values eager hands the reader.
							WeakMapMethods.set(viewsShared.queuedCells, ___queued, ___cell);
							const ___unregister = wrapper.____slothlet.___registerEndedWaiter({
								promise: ___queued,
								// The shutdown's reason crosses the same way the view's derive crossed it, mapped under the
								// caller the call was made by (#1254).
								reject: (error) => {
									___cell.settling = true;
									// A mapping that throws rejects with the thrown error, as the view's derive did before it — the
									// wait settles either way, and the shutdown goes on to the waiters after this one (#1254).
									let mapped = error;
									if (___cell.mapReason) {
										// The crossing runs under the call's caller, as the view's reaction did.
										try {
											mapped = ___cell.underCaller(() => ___cell.mapReason(error));
										} catch (mappingError) {
											/* v8 ignore next -- crossTo views a value it cannot describe instead of throwing; this guards an engine failure (a stack overflow) the suite cannot drive, so the call settles instead of hanging. */
											mapped = mappingError;
										}
									}
									___queuedReject(mapped);
								}
							});
							ownReaction(PrototypeFunctions.Promise.then, ___forwarded, ___unregister, ___unregister);
							return ___queued;
						}
						return ___cell.outer;
					},
					/**
					 * The call, once the chain has loaded (see `apply`).
					 * @param {{outer: Promise<*>|undefined}} ___cell - Holds the promise `apply` returns.
					 * @param {Function} ___target - The proxy's target.
					 * @param {*} ___thisArg - The call's receiver.
					 * @param {Array<*>} args - The call's arguments.
					 * @param {function(Function, *): *} [invoke] - Runs the chain's end.
					 * @returns {Promise<*>} What the call returns.
					 */
					async ___applyLoaded(
						___cell,
						___target,
						___thisArg,
						args,
						invoke = (fn, self) => Reflect.apply(fn, self, args),
						___entry = null
					) {
						try {
							const ___handBack = (value) => handBack(value, () => ___cell.outer);
							// The calls made before this one through stand-ins of unloaded nodes apply first, in the order they were
							// made (#1132): each application waits for the previous entry's, whoever's node loads first. One made from
							// inside another's application has no entry to wait for, as it runs within that application.
							const ___outerInvoke = invoke;
							if (___entry !== null) {
								invoke = (fn, self) => {
									const ___calls = WeakMapMethods.get(PENDING_CALLS, wrapper.____slothlet);
									___calls === undefined ? undefined : ___calls.depth++;
									try {
										return ___outerInvoke(fn, self);
									} finally {
										___calls === undefined ? undefined : ___calls.depth--;
										___entry.settle();
									}
								};
							}
							// As get: a kept node's access offered to a stand-in is dropped first (#661).
							takeCapturedAccess(wrapper);
							// The reader of a view of `self` the call was made through, checked once the chain has loaded (#1006).
							const ___viewCall = viewsShared.standInViewCall?.standIn === waitingProxy ? viewsShared.standInViewCall : null;
							viewsShared.standInViewCall = null;
							// Called from a run: a built-in the chain ends on is the run's own copy of it (see helpers/run-snapshot).
							const ___runSnap = anyRunOpen() ? (runningRecord(wrapper.____slothlet)?.snap ?? null) : null;
							// Capture caller context synchronously before any await.
							// In LAZY_LIVE mode, the outer runInContext's finally block restores
							// context before this Promise settles, losing caller identity.
							// Capturing here (synchronous part of async fn) preserves it for
							// permission enforcement in the target's applyTrap.
							// Falls back to the reader snapshotted when this proxy was created. The capture above runs at
							// invocation, which is enough when a module calls the chain itself, but a reference read into
							// a variable can be invoked later from a boundary that carries no caller at all — a scheduler
							// slothlet did not patch, or one in another realm. The creation-time reader is the identity of
							// whoever took the reference, and it is the only thing left to attribute the call to. The
							// proxy cache is keyed by that reader, so a snapshot is never shared across modules.
							// Scoped to this instance, as every other identity read is (#592): with another instance in flight
							// an unscoped read could answer for that one.
							const ___liveIdentity = wrapper.____slothlet.contextManager?.getCallerIdentity?.(wrapper.____instanceID);
							const ___liveCallerWrapper = ___liveIdentity?.currentWrapper ?? null;
							// The call the invoking code ran inside, when that code was supplied to it (#597); travels with the
							// identity reinstated below so it is enforced there too.
							const ___liveCeiling = ___liveCallerWrapper ? (___liveIdentity?.ceiling ?? null) : null;
							// The store the call was made in — a `run()` / `scope()` store of this instance when the call
							// came from inside one — so a deferred host invocation keeps that flow's context.
							const ___invocationStoreID =
								wrapper.____slothlet.contextManager?.tryGetContext?.(wrapper.____instanceID)?.instanceID ?? wrapper.____instanceID;
							const ___capture = wrapper.____slothlet.handlers?.permissionManager?.isCaptureEnabled() !== false;
							const ___creationCallerWrapper = ___capture ? (__readGateCaller?.currentWrapper ?? null) : null;
							const ___creationCeiling = ___creationCallerWrapper ? (__readGateCaller?.ceiling ?? null) : null;
							// Code a module handed out, run while no call runs or no call accounts for it, makes the call as its definer,
							// told by its frames, as its `self` read was (#726). With `references.capture` off only the live caller counts.
							const ___definerRead = {};
							const ___capturedCallerWrapper =
								___liveCallerWrapper ??
								___creationCallerWrapper ??
								(___capture ? hostRunDefiner(wrapper.____slothlet, true, ___definerRead) : null);
							// The reader a view of `self` made this call for, when it did (the `standInViewCall` token its
							// application took, this body's synchronous part): the views handing the result back claim their
							// mapping onto the queued promise's settlement by it, and only a view whose reader it names may
							// (#1254). A call the host made on its own has no reader to name, and claims nothing.
							___cell.caller = ___viewCall !== null ? ___viewCall.reader : ___capturedCallerWrapper;
							// LAZY_LIVE context restoration: after the async boundary the live
							// context stack has already unwound (runInContext.finally restored state).
							// Use the captured caller + runInContext (with the explicit instanceID)
							// to re-establish context properly. This is multi-instance safe because
							// runInContext looks up the store by instanceID, not currentInstanceID.
							// The invocation and the settlement of a queued call's promise both run under the caller the call was made
							// by, re-established as below (#1254): the settlement is what reads the value's `then`, and the caller it
							// must see is the invocation's — settling from the body's own frame leaves the read no caller, for the
							// resolving function's call has cut the engine's walk by then.
							const ___underCaller = (thunk) => {
								if (___capturedCallerWrapper && wrapper.____slothlet.contextManager) {
									const ___instanceStore =
										wrapper.____slothlet.contextManager.instances instanceof Map
											? MapMethods.get(wrapper.____slothlet.contextManager.instances, wrapper.____instanceID)
											: undefined;
									// False path (store missing or currentWrapper already set) only occurs in re-entrant reads.
									if (___instanceStore && !___instanceStore.currentWrapper) {
										// rawErrors: a leaf's own throw is application data — it must reach the caller
										// unchanged (an async leaf's rejection already does; #252).
										return wrapper.____slothlet.contextManager.runInContext(
											wrapper.____instanceID,
											thunk,
											null,
											[],
											___capturedCallerWrapper,
											true,
											false,
											___capturedCeiling
										);
									}
								}
								// Context could not be re-established (the slot is occupied by another in-flight
								// call), but the caller captured above was resolved while its own frame was still
								// on the stack — which it will not be by the time the target's applyTrap runs.
								// Publish it as authoritative for the duration of that synchronous invocation so
								// enforcement uses the reliable answer instead of re-deriving a degraded one.
								// The host made the call (nothing was captured at invocation). Under the live runtime the
								// deferred invocation runs as the host, rather than leaving the target's apply trap to
								// guess — with one call suspended meanwhile, it would be attributed to that call (#595).
								// An identity that was unresolved at invocation is not the host's, and is not handed its standing.
								if (
									!___capturedCallerWrapper &&
									!___liveIdentity?.unresolved &&
									typeof wrapper.____slothlet.contextManager?.runRegisteredAsHost === "function"
								) {
									return wrapper.____slothlet.contextManager.runRegisteredAsHost(___invocationStoreID, thunk, null, []);
								}
								const ___identityStore = ___capturedCallerWrapper
									? wrapper.____slothlet.contextManager?.instances instanceof Map
										? MapMethods.get(wrapper.____slothlet.contextManager.instances, wrapper.____instanceID)
										: undefined
									: null;
								if (!___identityStore) return thunk();
								const ___previousAuthoritative = ___identityStore.__authoritativeWrapper;
								const ___previousAuthoritativeCeiling = ___identityStore.__authoritativeCeiling;
								___identityStore.__authoritativeWrapper = ___capturedCallerWrapper;
								___identityStore.__authoritativeCeiling = ___capturedCeiling;
								try {
									return thunk();
								} finally {
									___identityStore.__authoritativeWrapper = ___previousAuthoritative;
									___identityStore.__authoritativeCeiling = ___previousAuthoritativeCeiling;
								}
							};
							// A node read by such code and called later by it: the code making the call is read now, while its frames are
							// on the stack, as the gate reads them when the call is made at once (eager mode, or a loaded node). The
							// modules further out on the stack, and every other module importing a helper whose code it is, are held to
							// as well; deciding after the load, with those frames gone, would drop them (#691).
							// The forwarding's and the shutdown's rejections map under the caller the captures above resolved
							// (#1254). This runs in the body's synchronous part, before `apply` makes the queued promise, so no
							// rejection can reach the cell before it is set.
							___cell.underCaller = (thunk) => ___underCaller(thunk);
							const ___callingCode =
								!___liveCallerWrapper && ___creationCallerWrapper && ___capture
									? hostRunDefiner(wrapper.____slothlet, true, ___definerRead)
									: null;
							const ___capturedCeiling = ___liveCallerWrapper
								? ___liveCeiling
								: ___creationCallerWrapper
									? combineCeilings(
											___creationCeiling,
											___definerRead.ceiling ?? null,
											___callingCode && ___callingCode !== ___creationCallerWrapper ? ___callingCode : null
										)
									: (___definerRead.ceiling ?? null);
							// A caller the live runtime cannot determine is refused now, as the node's own gate refuses it (#726): calls
							// in flight it cannot tell apart, or code it cannot place. Only code no call accounts for, settled by the
							// node's reader or the code's definer, goes on. Run after the load instead, the call would be gated on
							// whoever the runtime finds then, the host once the other calls have settled.
							if (
								___liveIdentity?.unresolved &&
								(!___liveIdentity.unaccounted || !___capturedCallerWrapper) &&
								wrapper.____slothlet.handlers?.permissionManager?.isEnabled?.()
							) {
								const ___deniedPath = ArrayMethods.join(
									filterList(concatLists([wrapper.____slothletInternal.apiPath], mapList(propChain, String)), Boolean),
									"."
								);
								throw new wrapper.____slothlet.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf(___deniedPath) });
							}

							wrapper.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_WAITING_APPLY_ENTRY",
								apiPath: wrapper.____slothletInternal.apiPath,
								propChain: ArrayMethods.join(propChain, ","),
								// The count only: joining would convert each argument, running the caller's own
								// toString / Symbol.toPrimitive before the leaf sees it, and throws for a Symbol.
								argCount: args.length
							});
							const chain = mapList(propChain, (prop) => String(prop));
							const chainPath = wrapper.____slothletInternal.apiPath ? splitText(wrapper.____slothletInternal.apiPath, ".") : [];

							// The calls made before this one through stand-ins of unloaded nodes apply first, in the order they were
							// made (#1132): this application waits for the previous entry's, whoever's node loads first. Waited on
							// after the caller's frames were read, so the wait cannot lose who made the call.
							if (___entry !== null && ___entry.prev !== null) await ___entry.prev.done;

							// A load this call waits on settles with the instance's shutdown instead of hanging past a teardown that
							// will never finish it (#1132): the wait is registered with the instance, and a load it beat settles or
							// rejects on its own, which the reactions here keep from reporting unhandled.
							const ___awaitLoad = (promise) => ___awaitEndedLoad(wrapper.____slothlet, promise);
							if (
								wrapper.____slothletInternal.mode === "lazy" &&
								!wrapper.____slothletInternal.state.materialized &&
								!wrapper.____slothletInternal.state.inFlight
							) {
								wrapper.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_WAITING_APPLY_MATERIALIZE",
									apiPath: wrapper.____slothletInternal.apiPath
								});
								await ___awaitLoad(wrapper.___materialize());
								wrapper.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_WAITING_APPLY_MATERIALIZED",
									apiPath: wrapper.____slothletInternal.apiPath
								});
							} else if (
								wrapper.____slothletInternal.mode === "lazy" &&
								!wrapper.____slothletInternal.state.materialized &&
								wrapper.____slothletInternal.state.inFlight
							) {
								// Materialization already in-flight (triggered by the get trap).
								// We MUST await the existing materialization promise before walking the chain.
								// materializationPromise is always set when inFlight=true; the else branch is an unreachable defensive fallback.
								if (wrapper.____slothletInternal.materializationPromise) {
									await ___awaitLoad(wrapper.____slothletInternal.materializationPromise);
									// materializationPromise is always present when inFlight=true; the else path is an unreachable defensive fallback.
									/* v8 ignore start */
								} else {
									// No promise but inFlight - spin until materialized or error
									await ___awaitLoad(wrapper.___materialize());
								}
								/* v8 ignore stop */
							}

							wrapper.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_WAITING_APPLY_START_WALK",
								apiPath: wrapper.____slothletInternal.apiPath,
								propChain: ArrayMethods.join(propChain, ",")
							});
							let current = wrapper.___createProxy();
							let lastWrapper = wrapper;
							let lastObject = null; // Track the parent object for `this` binding
							// The node a member was read off its value of, when it was: its writes are the node's own, which its
							// traps take, so the member runs on the node rather than on the value behind it (#1132).
							let lastImplNode = null;

							for (let ofIndex = 0, ofList = propChain; ofIndex < ofList.length; ofIndex++) {
								const prop = ofList[ofIndex];
								wrapper.____slothlet.debug("wrapper", {
									key: "DEBUG_MODE_WAITING_APPLY_WALK",
									prop: String(prop),
									typeOf: typeof current,
									constructorName: current?.constructor?.name
								});
								if (!current) {
									// PRIORITY 1: If the chain involves ANY symbol access (like util.inspect.custom), silently return undefined
									// Check the entire propChain, not just what we've iterated so far
									// This prevents errors during Node.js inspection operations, regardless of wrapper state
									// ___createWaitingProxy joins propChain with "," so Symbol props can never be passed in; this if is unreachable via the API.
									/* v8 ignore start */
									if (ArrayMethods.some(propChain, (p) => typeof p === "symbol")) {
										return undefined;
									}
									/* v8 ignore stop */
									// PRIORITY 2: Check if root wrapper or last tracked wrapper was invalidated/deleted during async materialization
									// This happens when api.remove() is called while lazy wrappers are still materializing
									// Requires a concurrent api.remove() to fire during propChain walk (race condition); not reproducible in tests.
									/* v8 ignore start */
									if (
										wrapper.____slothletInternal.invalid ||
										wrapper.____slothletInternal.impl === null ||
										(lastWrapper && (lastWrapper.____invalid || lastWrapper.____impl === null))
									) {
										return undefined;
									}
									/* v8 ignore stop */
									// PRIORITY 3: If we're trying to access hasAttribute, toJSON, or other inspect/serialization
									// properties on undefined, return undefined instead of throwing - this happens when
									// Node.js util.inspect, JSON.stringify, or Vitest's pretty-format probes every object property.
									const finalProp = propChain[propChain.length - 1];
									if (
										finalProp === "hasAttribute" ||
										finalProp === "toJSON" ||
										finalProp === Symbol.toStringTag ||
										finalProp === "constructor" ||
										typeof finalProp === "symbol" ||
										typeof prop === "symbol"
									) {
										return undefined;
									}
									throw new wrapper.____slothlet.SlothletError("CHAIN_ACCESS_UNDEFINED", {
										path: chainPath,
										chain,
										prop: String(prop)
									});
								}

								const currentWrapper = resolveWrapper(current);
								// currentWrapper is always truthy when current resolved from a valid wrapper; the falsy-wrapper else path is unreachable.
								/* v8 ignore else */
								if (currentWrapper) {
									const state = currentWrapper.____slothletInternal.state;
									if (!state.materialized) {
										// ___materialize() is always callable and inFlight is always false here; the else path is dead.
										/* v8 ignore else */
										if (!state.inFlight && typeof current.___materialize === "function") {
											await ___awaitLoad(current.___materialize());
										}
										// While body only runs if ___materialize() doesn't synchronously set materialized;
										// in all tests it completes before the while condition re-evaluates.
										/* v8 ignore start */
										while (!currentWrapper.____slothletInternal.state.materialized) {
											const nextState = currentWrapper.____slothletInternal.state;
											if (!nextState.inFlight && !nextState.materialized) {
												throw new wrapper.____slothlet.SlothletError("CHAIN_MATERIALIZE_FAILED", {
													path: chainPath,
													chain,
													prop: String(prop)
												});
											}
											await ___awaitLoad(new Promise((resolve) => scheduleMacrotask(resolve, undefined, wrapper.____clock)));
										}
										/* v8 ignore stop */
									}
								}

								// current and currentWrapper are always truthy at this point; the false branch is dead.
								/* v8 ignore else */
								if (currentWrapper) {
									lastWrapper = currentWrapper; // Track the wrapper we're accessing
									const isInternal = isFrameworkReservedKey(prop);
									// Own members only — see the type-walk note: `in` would reach the wrapper prototype's
									// private methods, which the exact reserved set deliberately does not name.
									if (!isInternal && hasOwn(currentWrapper, prop)) {
										lastObject = current; // Track parent before moving to next property
										lastImplNode = null;
										current = currentWrapper[prop];
										continue;
									}
									// Check if ____impl is an object before using 'in' operator
									if (
										currentWrapper.____slothletInternal.impl &&
										typeof currentWrapper.____slothletInternal.impl === "object" &&
										currentWrapper.____slothletInternal.impl !== null &&
										onImpl(currentWrapper, (impl) => prop in impl)
									) {
										lastObject = currentWrapper.____slothletInternal.impl; // Track parent object
										lastImplNode = currentWrapper;
										// A built-in whose method the chain is about to call on it as itself is saved first for the runs open, as
										// one handed out as itself is (see helpers/run-snapshot).
										if (anyRunOpen() && typeof lastObject === "object" && builtinKind(lastObject) !== null)
											checkpointHandout(wrapper.____slothlet, lastObject);
										// An accessor or a Proxy of the module's runs as that module (#597).
										current = currentWrapper.___readImplMember(prop);
										// A built-in handed out as itself is saved first for the runs open (see helpers/run-snapshot).
										if (anyRunOpen() && current !== null && typeof current === "object" && builtinKind(current) !== null)
											checkpointHandout(wrapper.____slothlet, current);
										continue;
									}
								}

								lastObject = current; // Track parent before moving to next property
								lastImplNode = null;
								current = current[prop];
							}

							// A change queued through a stand-in that the node it reached refused fails this call (#653).
							const refusedChange = takeRefusedChange(wrapper, propChain);
							if (refusedChange) throw refusedChange;

							wrapper.____slothlet.debug("wrapper", {
								key: "DEBUG_MODE_WAITING_APPLY",
								apiPath: wrapper.____slothletInternal.apiPath,
								propChain: ArrayMethods.join(propChain, ","),
								typeOf: typeof current,
								currentName: current?.name,
								isFunction: typeof current === "function"
							});

							// A method of a built-in called from a run runs on the run's own copy of the built-in, as it would through the run's
							// view of the node.
							if (
								___runSnap !== null &&
								!___runSnap.closed &&
								lastObject !== null &&
								typeof lastObject === "object" &&
								builtinKind(lastObject) !== null
							)
								lastObject = builtinCopy(___runSnap, lastObject);
							// A member the walk read off a node's value runs on the node, as plain JavaScript calls it on the object at
							// the path (#1132): the writes it makes go through the node's own traps, which note them, so a reload keeps
							// them, as it keeps a write made through the node. A value the node's own call machinery hands itself
							// answers for — a class instance, an EventEmitter-derived value, a live-identity subtree, a built-in data
							// value and a Proxy of the module's — keeps the value as the receiver, as a call of it runs on it (#340,
							// #590), except a node of a run's tree the run holds members on, whose members the run's copy takes.
							const ___thisRunHeld =
								lastImplNode !== null &&
								(lastImplNode.____slothletInternal.runHeldKeys !== undefined ||
									lastImplNode.____slothletInternal.runHiddenKeys !== undefined);
							const ___thisIsLiveIdentity =
								lastObject !== null &&
								typeof lastObject === "object" &&
								((EventEmitter && inherits(lastObject, EventEmitter)) ||
									isClassInstance(lastObject) ||
									(lastImplNode !== null && lastImplNode.____slothletInternal.deferChildAdopt === true));
							const ___receiver =
								lastImplNode !== null &&
								lastObject !== null &&
								!util.types.isProxy(lastObject) &&
								!(typeof lastObject === "object" && builtinKind(lastObject) !== null) &&
								(!___thisIsLiveIdentity || ___thisRunHeld)
									? (lastImplNode.____slothletInternal.proxy ?? lastWrapper)
									: lastObject;
							// The view's reader, checked against what the chain reached now that it has loaded, as the view checks a call of
							// a loaded node before it runs. Checked whatever the chain reached, so a reader denied it learns nothing of it.
							if (___viewCall) {
								const ___viewPath =
									resolveWrapper(current)?.____slothletInternal?.apiPath ??
									ArrayMethods.join(filterList(concatLists([wrapper.____slothletInternal.apiPath], chain), Boolean), ".");
								const ___viewGate = wrapper.___enforceCapturedPair(___viewCall.reader, ___viewCall.ceiling, ___viewPath, args, true);
								if (___viewGate) await ___viewGate;
							}
							if (typeof current === "function") {
								// A function the walk reached as a member of a node rather than as a node of its own — a static method, a
								// method of a function's `prototype` — carries no gate of its own: running it is a call of the last node
								// the walk passed through, checked as the call runs, under the caller the call is made for (#632).
								const ___memberOf = resolveWrapper(current) === null ? lastWrapper : null;
								// The settlement a deferred call hands its chain end's own trap (see ___takeResultSink): set around the
								// synchronous invocation alone, so the trap entered during it is the only one that can take it, and a
								// construct's chain end takes none — the constructor may call its own node, whose traps find nothing.
								const ___sinkInvoke =
									___cell.resolveQueued !== undefined && invoke[AS_CONSTRUCT] !== true
										? (fn, self) => {
												const ___sinkNode = resolveWrapper(current);
												if (___sinkNode !== null) {
													___resultSink = {
														wrapper: ___sinkNode,
														settle: (value) => {
															// Under the caller, like the body's own settlements: the trap's derive job that hands the
															// value here is pinned as the host, and a read its settlement makes must not answer as an
															// unaccounted flow the gate then refuses (#1254, D1(a)).
															___cell.underCaller(() => {
																___cell.settling = true;
																___cell.resolveQueued(___cell.mapValue ? ___cell.mapValue(value) : value);
															});
														}
													};
												}
												try {
													return invoke(fn, self);
												} finally {
													___resultSink = null;
												}
											}
										: invoke;
								const ___invokeChainEnd = ___memberOf
									? (fn, self) => {
											enforceCodeMember(___memberOf, fn);
											return ___sinkInvoke(fn, self);
										}
									: ___sinkInvoke;
								// Both the module that captured this chain and the one invoking it have to pass. The live
								// caller is enforced by the resolved leaf's own applyTrap below; the capturer is enforced
								// here, because by then it is no longer anywhere in the flow. Without this a module could
								// have work it is denied carried out for it by a permitted module it hands the reference
								// to — and eager composition, where the captured view enforces both, would disagree.
								// A reader that took the chain as code supplied to another call keeps that call as a ceiling (#597),
								// which is enforced here too even when the same module invokes it later on its own account.
								if (
									___creationCallerWrapper &&
									(___creationCallerWrapper !== ___capturedCallerWrapper ||
										(___creationCeiling && ___creationCeiling !== ___capturedCeiling))
								) {
									const ___resolvedInner = resolveWrapper(current);
									// The join fallback covers a resolved chain end that is not itself a wrapper, so it carries no
									// apiPath of its own. A lazy chain resolves to a wrapper in every shape the suite builds.
									/* v8 ignore next 3 */
									const ___targetPath =
										___resolvedInner?.____slothletInternal?.apiPath ??
										ArrayMethods.join(filterList(concatLists([wrapper.____slothletInternal.apiPath], propChain), Boolean), ".");
									// Lazy captured chain: thread the resolved leaf's call args for resource-scoped conditions (#455).
									// This apply is already async, so a stale principal (#459) is simply awaited here.
									const ___principalGate = wrapper.___enforceCapturedPair(
										___creationCallerWrapper,
										___creationCeiling,
										___targetPath,
										args,
										true
									);
									if (___principalGate) await ___principalGate;
								}

								// Call with proper `this` binding - use lastObject as `this` if available
								// This preserves `this` binding for methods called on objects
								// Use Reflect.apply to avoid accessing .apply property on proxy (which triggers another trap)

								// A value that is no call's promise settles the queued promise inside the invocation, under its caller, so the
								// read resolving it is the read the invocation's own frame answers for. A call that was not queued keeps
								// handBack exactly as on next: the same job reads `then` and the same rejection path runs (a call through a
								// waiting proxy that has already materialized).
								let ___handed = ___underCaller(() => {
									const ___result = ___invokeChainEnd(current, ___receiver);
									if (___cell.resolveQueued === undefined || isCallPromise(___result)) return ___result;
									___cell.settling = true;
									___cell.resolveQueued(___cell.mapValue ? ___cell.mapValue(___result) : ___result);
									return QUEUED_SETTLED;
								});
								if (___handed === QUEUED_SETTLED) return undefined;
								if (___cell.resolveQueued === undefined) return ___handBack(___handed);
								// The queued promise settles once, with the call's value, under the caller: the body fulfils the application's
								// promise with nothing, which reads nothing, and the forwarding's later resolve on the already-resolved promise
								// is a no-op.
								const ___settleQueued = (value) => {
									___cell.settling = true;
									___underCaller(() => ___cell.resolveQueued(___cell.mapValue ? ___cell.mapValue(value) : value));
								};
								// A call's promise is reacted to boxed, as slothlet's own reaction (#745): the job the engine runs to adopt it
								// reads as slothlet's, and the value it fulfils with is boxed, so resolving the queued promise with it reads
								// no `then` of the value's. The apply trap's own derive has usually settled the queued promise already,
								// through the hand the invocation gave it, and fulfilled with SINK_SETTLED. The reaction is handed back, not
								// awaited: an `await` here would leave this body suspended on a call's promise, and the live runtime reads
								// the code running meanwhile as this stand-in's (#1254).
								// The thunk above settled anything that is no call's promise, so what is left here always is one.
								return ownReaction(
									PrototypeFunctions.Promise.then,
									ownBoxed(___handed, () => ___cell.outer),
									(box) => {
										if (box.value !== SINK_SETTLED) ___settleQueued(box.value);
										return undefined;
									},
									(error) => {
										rejectsWith(___cell.outer, error);
										throw error;
									}
								);
							}

							// Handle serialization/inspection sentinel properties on non-function chain ends.
							// util.inspect, JSON.stringify, and Vitest's pretty-format call these on every object;
							// returning undefined rather than throwing avoids unhandled rejections when wrappers
							// don't implement these methods (e.g., lazy interop subdirectory after reload).
							const _finalChainProp = propChain[propChain.length - 1];
							if (_finalChainProp === "hasAttribute" || _finalChainProp === "toJSON") {
								return undefined;
							}

							// If current is undefined/null after traversing the chain, throw an error
							// The property doesn't exist after materialization
							if (current === undefined || current === null) {
								throw new wrapper.____slothlet.SlothletError("CHAIN_NOT_CALLABLE", {
									path: chainPath,
									chain
								});
							}

							throw new wrapper.____slothlet.SlothletError("CHAIN_NOT_CALLABLE", {
								path: chainPath,
								chain
							});
						} finally {
							// A body that comes back without running the chain's end (a chain that reaches no callable, a refused
							// caller) settles its entry here; one that ran it was settled by its invoke. The registration with
							// the instance's end is kept until the call itself settles (see `apply`): a call whose chain end is
							// still waiting keeps its registration, and one that settled holds nothing of the instance.
							if (___entry !== null) ___entry.settle();
						}
					},
					// `new` before the chain loads: an instance of what it stands for, once loaded, as a lazy node's own construction
					// in flight answers (#685). The engine's default would read `prototype` through the stand-in.
					construct(target, args, newTarget) {
						// A subclass's `super()` has to finish now, which nothing not yet loaded can.
						if (newTarget !== waitingProxy) {
							const apiPath = ArrayMethods.join(
								filterList(concatLists([wrapper.____slothletInternal.apiPath], mapList(propChain, String)), Boolean),
								"."
							);
							throw new wrapper.____SlothletError("LAZY_SUBCLASS_BEFORE_LOAD", { path: segmentsOf(apiPath) });
						}
						const ___asConstruct = (fn) => Reflect.construct(fn, args, fn);
						___asConstruct[AS_CONSTRUCT] = true;
						return waitingHandler.apply(target, undefined, args, ___asConstruct);
					},
					getPrototypeOf(target) {
						const node = Reflect.isExtensible(target) ? standInNode(wrapper, propChain) : STAND_IN_UNLOADED;
						if (node !== STAND_IN_UNLOADED && node !== null && node !== undefined)
							return RESTART_FORWARD_TRAPS.getPrototypeOf(node, target);
						return null;
					}
				};
				// Once a restart() replaces this wrapper's tree, the waiting proxy forwards to the live tree too (#504).
				// A brand call on the stand-in goes to what it stands for once the node has loaded, read as a read of the same
				// path reads it. Before that it gets the language's refusal, as on any Proxy (a brand call answers now, and a
				// load does not), and starts the load as a member read of the stand-in does, so the next call answers. A
				// classifier reads the kind through the wrappers' own state: it runs no code, loads nothing and is refused
				// nothing (standInKind).
				// A chain that ends on data handed out as it is (a built-in no node fronts) is answered on that object, as the
				// stand-in's own member read runs on it: the read of the chain already gated it.
				const resolvedData = () => {
					const node = standInNode(wrapper, propChain);
					return node === STAND_IN_UNLOADED ? undefined : node;
				};
				const waitingProxy = enrollFront(waitingTarget, withRestartForwarding(waitingHandler, wrapper, propChain), () => ({
					...objectRoute({ raw: resolvedData }),
					forward: () => {
						const node = standInNode(wrapper, propChain);
						if (node === STAND_IN_UNLOADED) {
							const internal = wrapper.____slothletInternal;
							/* v8 ignore next -- the load's error reaches whoever awaits the node; this start must never be unhandled. */
							if (internal.mode === "lazy" && !internal.state.materialized && !internal.state.inFlight)
								ownThen(wrapper.___materialize(), undefined, () => {});
							return undefined;
						}
						// Raw data answers here (null); a front answers through its own record.
						return registryKind(node) !== undefined ? null : node;
					},
					kind: () => standInKind(wrapper, propChain)
				}));

				// Register waiting proxy in the global registry so resolveWrapper() can find the
				// root wrapper from it - mirrors the old .____slothletInternal.wrapper path that
				// worked on waiting proxies before step 2 blocked the property on regular proxies.
				registerProxy(waitingProxy, wrapper);
				WeakMapMethods.set(WAITING_CHAINS, waitingProxy, propChain);
				WeakSetMethods.add(STAND_INS, waitingProxy);

				// Cache the waiting proxy so subsequent accesses return the same proxy object
				MapMethods.set(cache, cacheKey, waitingProxy);

				return waitingProxy;
			}

			/**
			 * Take the settlement a deferred call's invocation hands its chain end's own trap (see
			 * `___resultSink`): the settle closure when the invocation's node is this one, else null. The slot
			 * is cleared either way, so a call's hand is taken once, by the first apply trap its invocation
			 * reaches — before hooks and before the leaf runs, so a nested call of the same node made from
			 * either cannot take it — and a hand a construct's invocation never made is not there to take.
			 * @param {object} forWrapper - The wrapper whose trap is asking.
			 * @returns {function(*): void|null} The settle closure, or null.
			 * @internal
			 */
			___takeResultSink(forWrapper) {
				const settle = ___resultSink !== null && ___resultSink.wrapper === forWrapper ? ___resultSink.settle : null;
				___resultSink = null;
				return settle;
			}
			/**
			 * Make a change through a stand-in on the node it stands for, through the node's own traps, as the same change made on
			 * the node itself would be (#653). The chain is read from the wrapper the stand-in waits for, so a node further down
			 * that has not loaded either hands out its own stand-in, which queues the change in turn.
			 *
			 * Made as it is asked for, the change answers as a trap does (`false` when the node refuses it). Replayed once the node
			 * has loaded, nothing is left to answer to, so a refusal throws, as the same change does in strict-mode code.
			 * @param {object} wrapper - The wrapper the stand-in waits for, loaded.
			 * @param {{chain: Array<string|symbol>, op: string, prop: string|symbol|null, payload: *}} change - The change.
			 * @param {boolean} replayed - Whether the change is replayed after the node loaded.
			 * @returns {boolean} Whether the node took the change.
			 * @throws {TypeError} When the chain does not reach an object (as in eager mode), or a replayed change is refused.
			 * @private
			 */
			___applyStandInChange(change, replayed, holders = null) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const wrapper = this;

				// No code the walk or the change runs (a getter, a setter, a trap of the module's) hands a change on as this one.
				const outer = replayHolders;
				replayHolders = null;
				try {
					return makeStandInChange(wrapper, change, replayed, holders);
				} finally {
					replayHolders = outer;
				}
			}

			/**
			 * A change made through a stand-in, with who made it: it is made as them later, whoever's access leads to it (#653).
			 * Code no call accounts for is made as the host, which hands it no module's standing: what it writes counts as handed
			 * to the node's module (#597).
			 * @param {object} wrapper - The wrapper the stand-in waits for.
			 * @param {{chain: Array<string|symbol>, op: string, prop: string|symbol|null, payload: *}} change - The change.
			 * @returns {object} The change, with its writer and the writer's ceiling.
			 * @private
			 */
			___captureChange(change) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const wrapper = this;
				const { contextManager, instanceID } = wrapper.____slothlet;
				const identity = contextManager.getCallerIdentity(instanceID);
				const writer = identity?.unresolved ? null : (identity?.currentWrapper ?? null);
				// The flow it was made in goes with it, so a setter it runs reads that flow's context, not the loader's.
				const flow = contextManager.snapshotFlow(instanceID);
				return { ...change, writer, ceiling: writer ? (identity.ceiling ?? null) : null, flow, by: changeAuthor(identity) };
			}

			/**
			 * A definition completed the way defineProperty completes one (#1249 review): the fields it names stand, the
			 * rest come from the member as it is, and a member that was not there is completed anew — value undefined,
			 * writable false, enumerable false, configurable false. The definition's kind decides: accessor fields and
			 * data fields are never mixed.
			 * @param {object|undefined|null} base - The member's descriptor as it stands, or nothing for a member that
			 *   was not there.
			 * @param {object} descriptor - The definition.
			 * @returns {object} The completed descriptor.
			 * @private
			 *
			 * @example
			 * wrapper.___completeDescriptor({ value: 1, writable: true, enumerable: true, configurable: true }, { enumerable: false });
			 */
			___completeDescriptor(base, descriptor) {
				const given = (field) => field in descriptor;
				const takesAccessor = given("get") || given("set");
				const takesData = given("value") || given("writable");
				const baseAccessor = base !== undefined && base !== null && ("get" in base || "set" in base);
				const fromBase = (field, fallback) =>
					given(field) ? descriptor[field] : base !== undefined && base !== null && field in base ? base[field] : fallback;
				if (takesAccessor || (!takesData && baseAccessor)) {
					return {
						__proto__: null,
						get: fromBase("get", undefined),
						set: fromBase("set", undefined),
						enumerable: fromBase("enumerable", false) === true,
						configurable: fromBase("configurable", false) === true
					};
				}
				return {
					__proto__: null,
					value: fromBase("value", undefined),
					writable: fromBase("writable", false) === true,
					enumerable: fromBase("enumerable", false) === true,
					configurable: fromBase("configurable", false) === true
				};
			}

			/**
			 * The shadow of this node — still unloaded, with a queue — that every pre-load answer reads from (#1256
			 * round 7): a plain object built from the scan (each scanned member as its stand-in value, in scan order,
			 * with a member the wrapper holds — one a write or a fixed definition landed on it before the load — as
			 * its own), then every queued change at the node's own path applied to it with the real Reflect operation,
			 * in the order the queue holds them. What the shadow answers is what plain JavaScript answers for the
			 * object the load will leave: a write replaces the member, a definition changes the fields it names, a
			 * removal takes it away, an accessor's setter runs, and a change the shadow refuses is no change at all.
			 * Built once per reader — the changes of the reader asked for, or every reader's for a judgment — and
			 * kept until the queue changes, so a read costs no rebuild and an object- or function-valued member reads
			 * through one node as long as the queue stands.
			 * @param {object|string|null} reader - The reader whose changes the shadow folds; `null` folds every
			 *   reader's, for the judgments a write or definition makes.
			 * @param {boolean} [unresolved=false] - Whether the reader's identity resolved to no one, whose shadow is
			 *   never kept (it matches no queued change).
			 * @returns {{shadow: object, touched: Set, held: Map}|null} The shadow, the members the reader's changes
			 *   touched (so a trap answers only those from it, as before the shadow), and per member the change whose
			 *   payload the member's value came from — `null` when nothing is queued, so the traps answer as they
			 *   would without a queue.
			 * @private
			 */
			___queuedShadowView(reader, unresolved = false) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				const pending = internal.pendingChanges;
				// Nothing queued at all: no shadow to build, and no member for one to answer — the trap answers as
				// it would without a queue (#1256 review).
				if (!pending || internal.state.materialized) return null;
				const cache = (internal.queuedShadows ??= new Map());
				const cacheKey = reader === null ? QUEUED_SHADOW_ALL : reader;
				const cached = !unresolved ? MapMethods.get(cache, cacheKey) : undefined;
				if (cached !== undefined && cached.queue === pending && cached.length === pending.length) return cached;
				const shadow = { __proto__: null };
				// The scan's members stand as the stand-ins for them, the file the folder composes as its own module
				// answering nothing until it loads (#571). They are the members the load creates first, and they keep
				// the places the module gives them (#1256 round 7): everything the reader made before the load follows,
				// in the order it was made.
				if (internal.memberNames != null) {
					for (const name of setValues(internal.memberNames)) {
						if (internal.soleEntry === name) continue;
						Reflect.defineProperty(shadow, name, {
							__proto__: null,
							value: wrapper.___createWaitingProxy([name]),
							writable: true,
							enumerable: true,
							configurable: true
						});
					}
				}
				const touched = new Set();
				const held = new Map();
				const holdsValue = (value) => value !== null && (typeof value === "object" || typeof value === "function");
				const known = setFrom(Reflect.ownKeys(shadow));
				// One change at a time, with the real operation: what it leaves on the shadow is what the replay
				// leaves on the node (#1256 round 7). A change the shadow refuses was never queued — the trap that
				// judged it refused it first — so an operation reaching here always applies. A setter the write runs
				// on the shadow may make members of its own: they are the shadow's, as the replay's are the node's,
				// and read from it the same way.
				const applyChange = (change) => {
					const { op, prop, payload } = change;
					if (op === "set") Reflect.set(shadow, prop, payload, shadow);
					else if (op === "defineProperty") Reflect.defineProperty(shadow, prop, payload);
					else if (op === "deleteProperty") Reflect.deleteProperty(shadow, prop);
					else if (op === "lock") {
						if (Objects.isFrozen(payload)) Objects.freeze(shadow);
						else if (Objects.isSealed(payload)) Objects.seal(shadow);
						else Objects.preventExtensions(shadow);
					}
					const after = Reflect.ownKeys(shadow);
					for (let index = 0; index < after.length; index++) {
						const made = after[index];
						if (!SetMethods.has(known, made)) {
							SetMethods.add(known, made);
							SetMethods.add(touched, made);
						}
					}
					// The change the member's value came from, when that value is an object or a function: the node a
					// read of the member answers through is made for it once and kept on the change (#543). An
					// accessor keeps no value of the queue's — its getter answers, and a write through it ran its
					// setter on the shadow (#1256 round 7).
					const descriptor = Reflect.getOwnPropertyDescriptor(shadow, prop);
					if (descriptor === undefined || "get" in descriptor || "set" in descriptor) MapMethods.delete(held, prop);
					else if (holdsValue(descriptor.value))
						MapMethods.set(held, prop, op === "defineProperty" && !("value" in payload) ? (MapMethods.get(held, prop) ?? null) : change);
					else MapMethods.delete(held, prop);
					SetMethods.add(touched, prop);
				};
				// The writes and definitions that landed on the wrapper before the load, and the queued changes, in
				// the order they were made (#1256 round 7): one sequence per node — each landed key carries the seq of
				// the op that created it (see ___noteLandedKey), each queued change the one taken when it was queued
				// (see ___queueStandInChange). A key the scan holds too is the member that write or definition
				// changed: it keeps its place in the scan, as the load keeps it; anything else is made where its op
				// puts it, as plain JavaScript makes it.
				const events = [];
				const keySeq = internal.keySeq;
				if (keySeq != null) {
					for (let index = 0, keys = Reflect.ownKeys(wrapper); index < keys.length; index++) {
						const key = keys[index];
						if (isFrameworkReservedKey(key)) continue;
						const descriptor = Objects.getOwnPropertyDescriptor(wrapper, key);
						if (descriptor === undefined) continue;
						// The wrapper's store keeps a member read-only whether or not the node takes a write for it: the shadow
						// holds it as the node reports it.
						if ("value" in descriptor && descriptor.configurable) descriptor.writable = reportsWritable(wrapper, key);
						listPush(events, { seq: MapMethods.get(keySeq, key) ?? -1, landed: true, key, descriptor });
					}
				}
				for (let index = 0; index < pending.length; index++) {
					const change = pending[index];
					if ((change.chain ?? []).length !== 0) continue;
					// The member reads as the whole queue leaves it when the load decides what it holds: one the
					// scan holds, or one of a node whose members are not known until it loads — the last write
					// wins, as plain JavaScript reads the object the load leaves (#1256 round 7, the borrow seam).
					// On the run's own tree — a copy the run built, its epoch below the instance's — the queue is
					// the tree's state, so every change made on it folds the same way; on the instance's nodes a
					// run before its fork reads the instance as of its start, so only the reader's own changes
					// fold. A member the scan rules out reads as its reader's own alone: another reader's new
					// member waits for the load, read through the node's gates once it loads (#625).
					const scanned =
						internal.memberNames != null && internal.soleEntry !== change.prop && SetMethods.has(internal.memberNames, change.prop);
					if (reader !== null && change.by !== reader && !(internal.epoch < 0 && (internal.memberNames == null || scanned))) continue;
					listPush(events, { seq: change.seq ?? -1, landed: false, change });
				}
				// Both records were made in seq order, so a stable sort keeps the order they were made in within one.
				ArrayMethods.sort(events, (first, second) => first.seq - second.seq);
				for (let index = 0; index < events.length; index++) {
					const event = events[index];
					if (event.landed) applyChange({ op: "defineProperty", prop: event.key, payload: event.descriptor });
					else applyChange(event.change);
				}
				const view = { __proto__: null, queue: pending, length: pending.length, shadow, touched, held };
				if (!unresolved) MapMethods.set(cache, cacheKey, view);
				return view;
			}

			/**
			 * The member of this node — still unloaded — as a queue leaves it (#1249 review): what the shadow
			 * (see {@link WaitingLayer.___queuedShadowView}) holds for it. The node's own traps answer a read of
			 * the member from this, so a definition made before the load answers as the loaded node's does, and a
			 * write the queue leaves refused is refused at once, as eager mode refuses it (#1256). A reader's own
			 * queue is folded for the reads a reader makes; the whole queue is folded for a judgment, which asks
			 * what the load will leave, as eager mode answers at once whatever reader queued the change (#1256
			 * review).
			 * @param {string|symbol} prop - The member.
			 * @param {{all?: boolean, held?: boolean, touched?: boolean}} [options] - `all` folds every reader's changes,
			 *   not the calling reader's own; `held` hands an object- or function-valued member out as a node of its own,
			 *   made once for the change that holds it (#543); `touched` answers only a member a change touched, not one
			 *   the scan alone holds.
			 * @returns {*} The member's descriptor as the queue leaves it — `undefined` when the queue leaves it gone,
			 *   and `NOT_QUEUED` when the reader queued nothing for it, so the trap answers as it would without a queue.
			 * @private
			 *
			 * @example
			 * wrapper.___queuedMemberView("alpha"); // the queued definition's descriptor
			 */
			___queuedMemberView(prop, options = {}) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				if (internal.state.materialized) return NOT_QUEUED;
				if (!internal.pendingChanges) return NOT_QUEUED;
				const identity = wrapper.____slothlet.contextManager.getCallerIdentity(wrapper.____slothlet.instanceID);
				const reader = options.all ? null : changeAuthor(identity);
				const view = wrapper.___queuedShadowView(reader, Boolean(!options.all && identity?.unresolved));
				if (view === null) return NOT_QUEUED;
				// A member the shadow neither holds nor had a change of its reader's touch is none of the queue's,
				// as before the shadow: the trap answers it below, as it would without a queue (#1256 review).
				if (!Objects.hasOwn(view.shadow, prop) && !SetMethods.has(view.touched, prop)) return NOT_QUEUED;
				if (options.touched && !SetMethods.has(view.touched, prop)) return NOT_QUEUED;
				const seen = Reflect.getOwnPropertyDescriptor(view.shadow, prop);
				if (seen === undefined) return undefined;
				if (options.held && MapMethods.get(view.held, prop)) {
					// An object- or function-valued member the queue leaves the node holding reads through a node of its
					// own, as the loaded node's member does (#543): the node is made once for the change whose value it
					// is, and every read before the load hands out the same one. Only a read asks for it — a judgment
					// folds the queue for the member as the load will leave it, and needs no node (#1256 review).
					const valueChange = MapMethods.get(view.held, prop);
					const heldNode = valueChange.heldNode ?? holdQueuedValue(wrapper, prop, seen.value);
					if (heldNode !== null && heldNode !== undefined) valueChange.heldNode = heldNode;
					if (valueChange.heldNode != null) return { __proto__: null, ...seen, value: valueChange.heldNode };
				}
				return seen;
			}

			/**
			 * Make a change captured through a stand-in, on its node, as the code that made it (#653). One the node refuses is
			 * reported twice, so that it is never lost: a warning names it at once (unless the instance is silent), and the next
			 * await or call through that node rejects with `LAZY_WRITE_REFUSED` (see {@link takeRefusedChange}).
			 * @param {object} wrapper - The wrapper the stand-in waits for, loaded.
			 * @param {object} change - The change, as {@link captureChange} returned it.
			 * @param {number} generation - The node's change generation when the load making the change started.
			 * @returns {void}
			 * @private
			 */
			___makeQueuedChange(change, generation) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const wrapper = this;
				const { contextManager, instanceID } = wrapper.____slothlet;
				// A change moved down from a node above keeps the nodes it was queued on before: one replaced while it loaded
				// makes the refusal no longer anyone's.
				const holders = concatLists(change.holders ?? [], [{ owner: wrapper, generation }]);
				const make = () =>
					contextManager.runInContext(
						instanceID,
						// A change a node of a run's tree queued is the run's own, and replays onto the run's own node: it is
						// made as the framework's own operation, so the node's traps keep it in the run's tree — never classed
						// as the host's change through `api`, which reaches the instance and is made in the run's tree too (see
						// hostChange). Counted in the flow the change applies in, the one its classification reads.
						inRunTree(wrapper)
							? () => asFrameworkOp(wrapper.____slothlet, () => wrapper.___applyStandInChange(change, true, holders))
							: () => wrapper.___applyStandInChange(change, true, holders),
						null,
						[],
						change.writer,
						true,
						change.writer === null,
						change.ceiling
					);
				try {
					if (change.flow) contextManager.runInSnapshotFlowSync(instanceID, change.flow, make);
					else make();
				} catch (error) {
					const apiPath = standInPath(wrapper, change.chain);
					const operation = change.op === "lock" ? "preventExtensions" : change.op;
					new wrapper.____SlothletWarning("WARNING_LAZY_WRITE_REFUSED", { path: segmentsOf(apiPath), operation }, { cause: error });
					const refused = new wrapper.____SlothletError("LAZY_WRITE_REFUSED", { path: segmentsOf(apiPath), operation }, { cause: error });
					if (!WeakMapMethods.has(REFUSED_CHANGES, wrapper.____slothlet)) WeakMapMethods.set(REFUSED_CHANGES, wrapper.____slothlet, []);
					// Recorded for the nodes the loads were for: one replaced while it loaded (reloaded, or rebuilt away) does not
					// hand the refusal to the node that took its place.
					listPush(WeakMapMethods.get(REFUSED_CHANGES, wrapper.____slothlet), { path: apiPath, error: refused, holders });
				}
			}

			/**
			 * Queue a change made through a stand-in whose node has not loaded, with who made it: it is made as them once the node
			 * loads (see {@link replayStandInChanges}), whoever loads it (#653). Code no call accounts for is made as the
			 * host, which hands it no module's standing: what it writes counts as handed to the node's module (#597).
			 * @param {object} wrapper - The wrapper the stand-in waits for.
			 * @param {{chain: Array<string|symbol>, op: string, prop: string|symbol|null, payload: *}} change - The change.
			 * @returns {void}
			 * @private
			 */
			___queueStandInChange(change) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const wrapper = this;
				if (!wrapper.____slothletInternal.pendingChanges) wrapper.____slothletInternal.pendingChanges = [];
				const captured = wrapper.___captureChange(change);
				// The order the change was made in, in one sequence per node beside the writes and definitions that
				// landed on the wrapper before the load (#1256 round 7): the shadow's seed order and the load's
				// adoption order merge the two records by it.
				const seq = wrapper.____slothletInternal.changeSeq ?? 0;
				wrapper.____slothletInternal.changeSeq = seq + 1;
				captured.seq = seq;
				// The runs that start from here on read the change, and the ones started before it do not, whenever the load
				// makes it: one moving down from another queue keeps the tick it was made at.
				captured.tick = change.tick ?? tickOf(changeDomain(wrapper));
				// A replayed change that moves down to a node further down keeps the nodes it was queued on before.
				if (replayHolders) captured.holders = replayHolders;
				// A change made while calls through stand-ins of unloaded nodes are still waiting applies once they have
				// (#1132): the calls made before it are the ones still pending, and the last of them settles last, so it
				// waits for the tail. One moving down from another queue keeps the call it was waiting for. A call that has
				// settled takes no new waiters — its changes were flushed when it did.
				if (change.after !== undefined) captured.after = change.after;
				else {
					const calls = WeakMapMethods.get(PENDING_CALLS, wrapper.____slothlet);
					captured.after = calls != null && calls.pending > 0 && calls.tail != null && !calls.tail.settled ? calls.tail : null;
				}
				if (captured.after != null && !captured.after.settled) listPush(captured.after.deferred, { holder: wrapper, change: captured });
				listPush(wrapper.____slothletInternal.pendingChanges, captured);
				if (!WeakMapMethods.has(PENDING_CHANGES, wrapper.____slothlet))
					WeakMapMethods.set(PENDING_CHANGES, wrapper.____slothlet, new Set());
				SetMethods.add(WeakMapMethods.get(PENDING_CHANGES, wrapper.____slothlet), wrapper);
			}

			/**
			 * Note a write or definition that landed on this node's wrapper while it had not loaded yet (#1256 round 7):
			 * the key carries the order it was made in, the same one-per-node sequence the queued changes take (see
			 * {@link WaitingLayer.___queueStandInChange}) — the seq of the op that created it. A write to a key the
			 * wrapper holds does not move it, as in plain JavaScript: only the op that created the key stamps it. A
			 * removal queued for the load that this op lands behind (see the set and define traps) takes the key off
			 * first, so the op that puts it back stamps the new order.
			 * @param {string|symbol} prop - The member that landed.
			 * @param {boolean} [again=false] - Whether the op created the key, or re-created one the wrapper held
			 *   (a removal queued for the load landed behind it): the key takes this op's order. `false` for a write
			 *   to a key the wrapper held, which moves nothing.
			 * @returns {void}
			 * @private
			 */
			___noteLandedKey(prop, again = false) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const internal = this.____slothletInternal;
				if (internal.mode !== "lazy" || internal.state.materialized) return;
				if (!again && hasOwn(this, prop)) return;
				const seq = internal.changeSeq ?? 0;
				internal.changeSeq = seq + 1;
				if (internal.keySeq === null || internal.keySeq === undefined) internal.keySeq = new Map();
				MapMethods.set(internal.keySeq, prop, seq);
				(internal.keyTicks ??= [])[seq] = tickOf(changeDomain(this));
			}

			/**
			 * Take the changes of one kind to one member of this node off the queue: a write of the same member that lands
			 * at once (a set or a definition through the node, which do not queue) is behind them in the order made, so the
			 * member ends as the written one, as on the plain object (#653). Changes to a path below the node are another
			 * member's, and stay.
			 * @param {string} op - The kind of change to drop, as a queue entry's `op` names it.
			 * @param {string|symbol} prop - The member.
			 * @returns {void}
			 * @private
			 */
			___dropQueuedChange(op, prop) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const wrapper = this;
				const pending = wrapper.____slothletInternal.pendingChanges;
				if (!pending) return;
				const kept = filterList(pending, (change) => !(change.op === op && change.prop === prop && (change.chain ?? []).length === 0));
				if (kept.length === pending.length) return;
				if (kept.length > 0) wrapper.____slothletInternal.pendingChanges = kept;
				else {
					wrapper.____slothletInternal.pendingChanges = null;
					const holders = WeakMapMethods.get(PENDING_CHANGES, wrapper.____slothlet);
					if (holders != null) SetMethods.delete(holders, wrapper);
				}
			}

			/**
			 * Retire the refusals of a node a reload rebuilt away, and of the loaded nodes below it (#653): the node built in
			 * its place is another, so a refusal a load of the old one records later is not its own.
			 * @param {object} wrapper - The replaced node's wrapper.
			 * @param {Set<object>} [seen] - Wrappers already retired.
			 * @returns {void}
			 * @private
			 */
			___retireChanges(seen = new Set()) {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/waiting", import.meta.url);
				const wrapper = this;
				if (SetMethods.has(seen, wrapper)) return;
				SetMethods.add(seen, wrapper);
				wrapper.____slothletInternal.changeGeneration++;
				dropRefusedChanges(wrapper);
				for (let ofIndex = 0, ofList = Objects.keys(wrapper); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					const child = resolveWrapper(wrapper[key]);
					if (child) child.___retireChanges(seen);
				}
			}
		}
	);
}
