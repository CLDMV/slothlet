/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/trusted-root.mjs
 *	@Date: 2026-07-10T00:00:00-07:00 (1783666800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T03:18:21-08:00 (1798888701)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Trusted-root markers and genuine-wrapper registry for permission hardening.
 * @module @cldmv/slothlet/handlers/trusted-root
 * @internal
 *
 * @description
 * Shared, module-private symbols/registries used by permission enforcement to distinguish
 * genuinely host-initiated calls from calls made inside an active context.
 *
 * - `TRUSTED_ROOT` marks the base context store created when a slothlet instance is set up. When a
 *   call/read occurs with **no active context** and the instance's base store carries this marker,
 *   the call is treated as host-initiated (allowed). This lets enforcement fail closed on a
 *   missing/forged caller inside a context while keeping ordinary external host calls working.
 * - `genuineWrappers` is a `WeakSet` of every real `UnifiedWrapper` instance. A caller identity
 *   (`ctx.currentWrapper`) that is not in this set is a forged object and is denied.
 * - `PROTECT_SENTINEL` marks owner-locked ("protected") context keys (used by owner-locked keys,
 *   H5): a key whose owner is this sentinel is write-once/unowned and can never be written by
 *   module-land code.
 *
 * These are reachable only via the package-internal `#handlers/trusted-root` specifier — never a
 * public export — so module-land code can neither read the markers nor spoof registry membership.
 */

import { segmentsOf } from "#helpers/segments";
import { util } from "#helpers/platform";
import { SlothletError } from "#errors";
import { internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import {
	ArrayMethods,
	Arrays,
	concatLists,
	Dates,
	filterList,
	listPush,
	Map,
	mapKeys,
	mapKeysToArray,
	mapList,
	MapMethods,
	Math,
	NativeProxy,
	NumberMethods,
	Objects,
	Reflect,
	Set,
	SetMethods,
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
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { RUN_COPY, trackFlowStore } from "#helpers/flow-stores";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const { markSlothletProxy } = frameworkInternalsInternals("lib/handlers/trusted-root");

/**
 * Marker set on a slothlet instance's base context store to identify host-initiated calls.
 * @type {symbol}
 * @internal
 */
const TRUSTED_ROOT = Symbol("slothlet.trustedRoot");

/**
 * Marks a store slothlet pinned to the host on purpose (a callback the host pinned, a delivery of the host's own flow):
 * the code in it is the host's even where a module's call set it off, so it is not told by its frames (#477, #497).
 * Non-enumerable, as {@link TRUSTED_ROOT} is, so a module's call made from it never carries it.
 * @type {symbol}
 * @private
 */
const HOST_PIN = Symbol("slothlet.hostPin");

/**
 * The module's code a view was entered by while no call ran, as `{ wrapper, ceiling }` on the store of the view's run
 * (#2565). The gates that tell by its frames who makes a call no call names take it from here (see `hostRunDefiner`):
 * further in than the view's entry, the frames read no longer reach that code. Non-enumerable, as {@link TRUSTED_ROOT}
 * is, so a module's call made from the store never carries it.
 * @type {symbol}
 * @private
 */
const TOLD_CALLER = Symbol("slothlet.toldCaller");

/**
 * Marker on a `run()` / `scope()` store the live runtime has put back among the instances while work the run left
 * behind runs after the run has returned. Such work keeps the run's context, never the run's standing: who runs it is
 * decided as for code running in the instance's own store, so a store marked {@link TRUSTED_ROOT} that carries this
 * marker is no flow the host has open.
 * @type {symbol}
 * @internal
 */
const REOPENED_FLOW = Symbol("slothlet.reopenedFlow");

/**
 * Marker on a store the live runtime opens over an instance's own store to carry one of slothlet's marks (a reload's,
 * a restart's or a run copy's build, the ID a lazy load runs under). The store stands for the instance's own store: it
 * carries that store's trust, and like it is no flow the host has open, so code running in it with no module call (a
 * module's top level or a Proxy's traps while the build loads it) gets no host standing from it.
 * @type {symbol}
 * @internal
 */
const INSTANCE_FLOW = Symbol("slothlet.instanceFlow");

/**
 * Registry of every genuine `UnifiedWrapper` instance. A caller identity absent from this set is a
 * forged object and is denied by permission enforcement.
 * @type {WeakSet<object>}
 * @internal
 */
const genuineWrappers = new WeakSet();

/**
 * Each leaf function slothlet wraps, to the wrapper it is the function of (#597): a leaf's function handed to another
 * call as a value — imported raw from its file rather than read from `self` — is recognised as that api node. Read it
 * through {@link implWrapperOf}: a wrapper that belongs to an instance is held here weakly (a reference in
 * {@link IMPL_REFS}) and pinned to its instance in {@link implKeysOf}. The functions are a module's own, which Node keeps
 * for as long as the process runs: an entry that held the wrapper would hold its instance, and an instance dropped
 * without shutting down would never be collected.
 * @type {WeakMap<Function, object>}
 * @internal
 */
const implWrappers = new WeakMap();

/**
 * The references {@link implWrappers} holds in place of a wrapper.
 * @type {WeakSet<object>}
 * @private
 */
const IMPL_REFS = new WeakSet();

/**
 * Each leaf function's wrapper in each instance that recorded one (#1791), held as {@link implWrappers} holds one. Two
 * instances whose modules share a function (a module-level object both export) each find their own node for it, so
 * each instance's rules hold for its own code whatever the other read, and after the other shuts down.
 * @type {WeakMap<Function, WeakMap<object, object>>}
 * @private
 */
const implWrappersByInstance = new WeakMap();

/**
 * The wrapper an instance recorded for a leaf function (see {@link implWrappersByInstance}).
 * @param {*} impl - The function.
 * @param {object} slothlet - The instance.
 * @returns {object|undefined} The wrapper, or undefined when the instance recorded none, it is gone, or the instance shut down.
 * @private
 */
function instanceImplWrapper(impl, slothlet) {
	if (WeakSetMethods.has(RELEASED, slothlet)) return undefined;
	const byInstance = WeakMapMethods.get(implWrappersByInstance, impl);
	const entry = byInstance === undefined ? undefined : WeakMapMethods.get(byInstance, slothlet);
	const wrapper = entry === undefined ? undefined : WeakRefMethods.deref(entry);
	// A node whose module is gone decides no more (#1469): removed, or invalidated, its record is no record.
	if (wrapper === undefined || recordWithoutStanding(wrapper)) return undefined;
	return wrapper;
}

/**
 * Whether a node recorded as a function's has no standing left (#1469): its module was removed, or the node was
 * invalidated. A node standing for what a getter answered is unindexed and hangs off the node the getter belongs to
 * (see `parentNode`), so the walk goes up it: the answer has no standing of its own once that node has none. Such a
 * record answers for the function no more, so the module that answers it now decides instead.
 * @param {object} wrapper - The recorded node.
 * @returns {boolean} True when it has no standing.
 * @private
 */
function recordWithoutStanding(wrapper) {
	for (let current = wrapper, depth = 0; current !== undefined && current !== null && depth < 64; depth++) {
		const internal = current.____slothletInternal;
		if (internal === undefined || internal === null) return false;
		if (internal.invalid === true || internal.removed === true) return true;
		if (internal.unindexed !== true) return false;
		// A node standing for what a getter answered decides no more once the getter is gone from the node it answered
		// for (#1469): a reload without the member drops it while the answer hangs off the node unindexed, so the walk
		// asks the parent for the member before it climbs. It decides no more after the module's code is another's
		// either (#1606): a reload keeps the node and replaces the code, and the answer the getter holds now is
		// another's — the generation the answer was noted in is the one it stands for.
		const parent = internal.parentNode;
		const answered = internal.answerOf;
		if (parent !== undefined && parent !== null && typeof answered === "string") {
			const descriptor = Objects.getOwnPropertyDescriptor(parent, answered);
			const parentImpl = parent.____slothletInternal?.impl;
			// The getter the parent answers with: its own member, or one the object it fronts holds along its prototype
			// (a class instance's accessor) — the same walk the unread getters themselves are listed by.
			let fromImpl =
				parentImpl !== null && typeof parentImpl === "object" ? Objects.getOwnPropertyDescriptor(parentImpl, answered) : undefined;
			for (
				let holder = fromImpl === undefined || typeof fromImpl.get !== "function" ? parentImpl : null;
				holder !== null &&
				typeof holder === "object" &&
				!util.types.isProxy(holder) &&
				(fromImpl === undefined || typeof fromImpl.get !== "function");
				holder = Objects.getPrototypeOf(holder)
			)
				fromImpl = Objects.getOwnPropertyDescriptor(holder, answered);
			if (
				(descriptor === undefined || typeof descriptor.get !== "function") &&
				(fromImpl === undefined || typeof fromImpl.get !== "function")
			)
				return true;
			const permissionManager = current.____slothlet?.handlers?.permissionManager;
			if (
				permissionManager?.unreadModuleGeneration !== undefined &&
				typeof internal.unreadGeneration === "number" &&
				typeof parent.____slothletInternal?.moduleID === "string" &&
				permissionManager.unreadModuleGeneration(parent.____slothletInternal.moduleID) !== internal.unreadGeneration
			)
				return true;
		}
		current = parent;
	}
	return false;
}

/**
 * The function each stand-in made of a module's function stands for. A stand-in is made once and kept, while the function
 * may be recorded as a node's later, when a getter that answers it is first read (#1469): the record is looked up through
 * here each time, so a stand-in handed out before that read is the node's function from then on.
 * @type {WeakMap<Function, Function>}
 * @private
 */
const STAND_IN_FUNCTIONS = new WeakMap();

/**
 * Note the function a stand-in stands for (see {@link STAND_IN_FUNCTIONS}).
 * @param {*} standIn - The stand-in.
 * @param {*} original - What it stands for.
 * @returns {void}
 * @internal
 */
function recordStandInFunction(standIn, original) {
	if (typeof standIn === "function" && typeof original === "function") WeakMapMethods.set(STAND_IN_FUNCTIONS, standIn, original);
}

/**
 * The wrapper a leaf function is the function of (see {@link implWrappers}). Given an instance, the wrapper that
 * instance recorded first, on the function itself and along the whole chain of the stand-ins made of it (see
 * {@link STAND_IN_FUNCTIONS}): another instance's record never stands in for the asking instance's own, and a stand-in
 * recorded under another instance's node when it was made (see `membrane`) must not answer for this one before its own
 * record on the function it stands for does. Only when no record of the asking instance's is found anywhere on the
 * chain does the wrapper recorded last answer, the asking function's own first and then the chain.
 * @param {*} impl - The function.
 * @param {object|null} [slothlet] - The instance asking.
 * @returns {object|undefined} The wrapper, or undefined when none is recorded or its instance is gone.
 * @internal
 */
function implWrapperOf(impl, slothlet) {
	const asking = slothlet !== undefined && slothlet !== null && (typeof slothlet === "object" || typeof slothlet === "function");
	if (asking) {
		for (let current = impl; current !== undefined; current = WeakMapMethods.get(STAND_IN_FUNCTIONS, current)) {
			const own = instanceImplWrapper(current, slothlet);
			if (own !== undefined) return own;
		}
	}
	for (let current = impl; current !== undefined; current = WeakMapMethods.get(STAND_IN_FUNCTIONS, current)) {
		const entry = WeakMapMethods.get(implWrappers, current);
		let wrapper = entry;
		if (entry !== undefined && WeakSetMethods.has(IMPL_REFS, entry)) {
			wrapper = WeakRefMethods.deref(entry);
			// A node standing for what a getter answered is not taken out as its instance shuts down (see recordImplWrapper): it
			// has no standing after it. A node whose module is gone decides no more either (#1469).
			if (
				wrapper !== undefined &&
				((WeakSetMethods.has(ANSWER_REFS, entry) && WeakSetMethods.has(RELEASED, wrapper.____slothlet)) || recordWithoutStanding(wrapper))
			)
				wrapper = undefined;
		}
		if (wrapper !== undefined) return wrapper;
	}
	return undefined;
}

/**
 * The references {@link implWrappers} holds for a node standing for what a getter answered (see {@link recordImplWrapper}).
 * @type {WeakSet<object>}
 * @private
 */
const ANSWER_REFS = new WeakSet();

/**
 * The instances whose leaf functions {@link releaseImplWrappers} took out as they shut down.
 * @type {WeakSet<object>}
 * @private
 */
const RELEASED = new WeakSet();

/**
 * Whether a leaf function has a wrapper recorded (see {@link implWrappers}), in the instance given when one is.
 * @param {*} impl - The function.
 * @param {object|null} [slothlet] - The instance asking.
 * @returns {boolean} True when it has one.
 * @internal
 */
function hasImplWrapper(impl, slothlet) {
	return implWrapperOf(impl, slothlet) !== undefined;
}

/**
 * The functions each instance recorded in {@link implWrappers}, with their wrappers: the wrappers live as long as the
 * instance does, and its shutdown takes the functions out again (#1080).
 * @type {WeakMap<object, Map<Function, object>>}
 * @private
 */
const implKeysOf = new WeakMap();

/**
 * Hold a wrapper's reference for a leaf function under the wrapper's instance (see {@link implWrappersByInstance}).
 * @param {Function} impl - The function.
 * @param {object} owner - The wrapper's instance.
 * @param {WeakRef<object>} ref - The reference to the wrapper.
 * @returns {void}
 * @private
 */
function recordForInstance(impl, owner, ref) {
	let byInstance = WeakMapMethods.get(implWrappersByInstance, impl);
	if (byInstance === undefined) {
		byInstance = new WeakMap();
		WeakMapMethods.set(implWrappersByInstance, impl, byInstance);
	}
	WeakMapMethods.set(byInstance, owner, ref);
}

/**
 * Record a leaf function as the function of a wrapper (see {@link implWrappers}), under the wrapper's instance.
 * @param {Function} impl - The function.
 * @param {object} wrapper - The wrapper it is the function of.
 * @returns {void}
 * @internal
 */
function recordImplWrapper(impl, wrapper) {
	const owner = wrapper?.____slothlet;
	if (owner === null || (typeof owner !== "object" && typeof owner !== "function")) {
		WeakMapMethods.set(implWrappers, impl, wrapper);
		return;
	}
	// A node standing for what a getter answered (#1469) records a function once per instance, while no live node of that
	// instance stands for it: a getter answering the same function again answers the node made for it, and the function's
	// own node (its export's) stays the one recorded. Each instance keeps its own record (see implWrappersByInstance), so a
	// function two instances read is gated in each by that instance's node, whichever read it last. Its instance does not
	// list it (see implKeysOf): a getter answering a new function on each read would otherwise hold every one of them for
	// the instance's whole life.
	if (wrapper.____slothletInternal?.unindexed === true) {
		if (instanceImplWrapper(impl, owner) !== undefined) return;
		const ref = new WeakRef(wrapper);
		WeakSetMethods.add(IMPL_REFS, ref);
		WeakSetMethods.add(ANSWER_REFS, ref);
		recordForInstance(impl, owner, ref);
		if (implWrapperOf(impl)?.____slothlet !== owner) WeakMapMethods.set(implWrappers, impl, ref);
		return;
	}
	const ref = new WeakRef(wrapper);
	WeakSetMethods.add(IMPL_REFS, ref);
	recordForInstance(impl, owner, ref);
	WeakMapMethods.set(implWrappers, impl, ref);
	let keys = WeakMapMethods.get(implKeysOf, owner);
	if (keys === undefined) {
		keys = new Map();
		WeakMapMethods.set(implKeysOf, owner, keys);
	}
	// The reference, not the wrapper: the map's own keys are the functions, which Node keeps for as long as the process
	// runs, so a value holding the wrapper would hold every node a reload replaced for the instance's whole life
	// (#1041). Only the keys are read back (see releaseImplWrappers).
	MapMethods.set(keys, impl, ref);
}

/**
 * Take an instance's leaf functions out of {@link implWrappers} as it shuts down (#1080): its wrappers have no standing
 * after it.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @internal
 */
function releaseImplWrappers(slothlet) {
	WeakSetMethods.add(RELEASED, slothlet);
	const keys = WeakMapMethods.get(implKeysOf, slothlet);
	if (keys === undefined) return;
	WeakMapMethods.delete(implKeysOf, slothlet);
	for (const impl of mapKeys(keys)) {
		if (implWrapperOf(impl)?.____slothlet === slothlet) WeakMapMethods.delete(implWrappers, impl);
		const byInstance = WeakMapMethods.get(implWrappersByInstance, impl);
		if (byInstance !== undefined) WeakMapMethods.delete(byInstance, slothlet);
	}
}

/**
 * Let go of the records a released wrapper holds under one function key (#1041): the key is a function Node's ESM
 * loader keeps for as long as the process runs, so an entry left under it — and the WeakRef it holds — stays for the
 * instance's whole life. The entry goes when it is the released wrapper's own, or when its reference is dead; an
 * entry another live wrapper still answers keeps.
 * @param {object} slothlet - The instance the released wrapper belongs to.
 * @param {Function} fn - The function key.
 * @param {object} wrapper - The released wrapper (the raw node, as `resolveWrapper` hands it).
 * @returns {void}
 * @internal
 *
 * @example
 * releaseImplRecords(slothlet, impl, releasedWrapper);
 */
function releaseImplRecords(slothlet, fn, wrapper) {
	const keys = WeakMapMethods.get(implKeysOf, slothlet);
	if (keys !== undefined) {
		const held = MapMethods.get(keys, fn);
		if (held !== undefined) {
			const target = WeakRefMethods.deref(held);
			if (target === undefined || target === wrapper) MapMethods.delete(keys, fn);
		}
	}
	const byInstance = WeakMapMethods.get(implWrappersByInstance, fn);
	const own = byInstance === undefined ? undefined : WeakMapMethods.get(byInstance, slothlet);
	if (own !== undefined) {
		const target = WeakRefMethods.deref(own);
		if (target === undefined || target === wrapper) WeakMapMethods.delete(byInstance, slothlet);
	}
	const held = WeakMapMethods.get(implWrappers, fn);
	if (held !== undefined) {
		const target = WeakRefMethods.deref(held);
		if (target === undefined || target === wrapper) WeakMapMethods.delete(implWrappers, fn);
	}
}

/**
 * Every ceiling chain {@link combineCeilings} built: a frozen list of the calls code supplied to another call
 * runs under (#597), told apart from a single call's wrapper by membership here.
 * @type {WeakSet<ReadonlyArray<object>>}
 * @private
 */
const CEILING_CHAINS = new WeakSet();

/**
 * A number for each call that has been part of a ceiling, so a chain's members can be put in one order.
 * @type {WeakMap<object, number>}
 * @private
 */
const CEILING_ORDER = new WeakMap();

/**
 * The next number {@link CEILING_ORDER} hands out.
 * @type {number}
 * @private
 */
let nextCeilingOrder = 0;

/**
 * The chains already built, as a trie over their members in {@link CEILING_ORDER} order, so one set of calls
 * is always the same chain: a chain is a cache key (a per-reader view, a captured function).
 * @type {{next: WeakMap<object, object>, chain: ReadonlyArray<object>|null}}
 * @private
 */
const CEILING_TRIE = { next: new WeakMap(), held: new WeakMap(), chain: null };
const HELD_MEMBERS = Symbol("slothlet.heldMembers");

/**
 * No ceiling.
 * @type {ReadonlyArray<object>}
 * @private
 */
const NO_CEILING = Objects.freeze([]);

/**
 * The calls a ceiling names: none, the one call it is, or every call of a chain (#597).
 *
 * @param {object|ReadonlyArray<object>|null|undefined} ceiling - A ceiling.
 * @returns {ReadonlyArray<object>} Its calls.
 * @internal
 *
 * @example
 * ceilingMembers(null); // []
 * ceilingMembers(wrapper); // [wrapper]
 */
export function ceilingMembers(ceiling) {
	if (!ceiling) return NO_CEILING;
	return WeakSetMethods.has(CEILING_CHAINS, ceiling) ? ceiling : [ceiling];
}

/**
 * One ceiling holding every call of the ceilings given (#597). Ceilings only accumulate: code supplied to a
 * call keeps the call it runs inside, every call that call ran inside, and any ceiling those already carried.
 *
 * The answer is `null` for no call, the call itself for one, and otherwise a frozen chain that is the same
 * object for the same set of calls in whatever order they are given.
 *
 * @param {...(object|ReadonlyArray<object>|null|undefined)} parts - Calls and ceilings.
 * @returns {object|ReadonlyArray<object>|null} The combined ceiling.
 * @internal
 *
 * @example
 * combineCeilings(leaf, null, record.ceiling); // leaf, or a chain of leaf and record.ceiling's calls
 */
export function combineCeilings(...parts) {
	return buildCeiling(parts, null, false);
}

/**
 * One ceiling holding every call of the ceilings given but one: the ceiling an identity runs under, without the
 * identity's own call (#597). Where a ceiling was taken apart into its members and rebuilt, the hold's mark on
 * its members was lost (see {@link heldCeiling}); going through the builder keeps it.
 *
 * @param {object|null|undefined} wrapper - The call to leave out.
 * @param {Array<(object|ReadonlyArray<object>|null|undefined)>} parts - Calls and ceilings.
 * @returns {object|ReadonlyArray<object>|null} The combined ceiling.
 * @internal
 *
 * @example
 * ceilingWithout(reader, [readerCeiling, live?.currentWrapper]); // every call but the reader's own
 */
export function ceilingWithout(wrapper, parts) {
	return buildCeiling(parts, wrapper, false);
}

/**
 * A ceiling marking every call given as one the live runtime's hold added (#2744): work no call waits for is held
 * to every loaded node of the instance, and the hold's nodes are asked as modules their rules name — but only the
 * ones the hold itself added. A member that got there as code that ran as well loses the mark: a ceiling member is
 * marked, never a call that ran. The mark sits on the frozen chain itself.
 *
 * @param {ReadonlyArray<object>} wrappers - The calls the hold adds.
 * @returns {object|ReadonlyArray<object>|null} The marked ceiling.
 * @internal
 */
export function heldCeiling(wrappers) {
	return buildCeiling(wrappers, null, true);
}

/**
 * Whether a ceiling's member is one the hold added: only the hold's own nodes are asked as modules their rules
 * name, and only they can be told so (#2744).
 *
 * @param {object|ReadonlyArray<object>|null} ceiling - The ceiling the member was asked from.
 * @param {object} member - The call.
 * @returns {boolean} True when the hold added it.
 * @internal
 */
export function isHeldMember(ceiling, member) {
	return (
		WeakSetMethods.has(CEILING_CHAINS, ceiling) &&
		ceiling[HELD_MEMBERS] !== null &&
		ceiling[HELD_MEMBERS] !== undefined &&
		SetMethods.has(ceiling[HELD_MEMBERS], member)
	);
}

/**
 * The one builder every ceiling goes through: deduplicates the members of the parts given, leaves `without` out,
 * marks the members of a hold's ceiling when `hold` is set, and answers the one call, or a frozen chain cached in
 * the trie — a held chain and its unmarked twin cache apart.
 *
 * @param {Array<(object|ReadonlyArray<object>|null|undefined)>} parts - Calls and ceilings.
 * @param {object|null} without - The call to leave out, when the caller asked for the ceiling without one of its own.
 * @param {boolean} hold - Whether the parts are the hold's own nodes (they are marked, and only they are).
 * @returns {object|ReadonlyArray<object>|null} The combined ceiling.
 * @private
 */
function buildCeiling(parts, without, hold) {
	let single = null;
	let members = null;
	let held = null;
	for (let index = 0; index < parts.length; index++) {
		const part = parts[index];
		const partMembers = ceilingMembers(part);
		for (let memberIndex = 0; memberIndex < partMembers.length; memberIndex++) {
			const member = partMembers[memberIndex];
			if (member === without) continue;
			const isHeld = hold === true || isHeldMember(part, member);
			if (member === single || (members !== null && ArrayMethods.includes(members, member))) {
				// A member that got here as code that ran as well is no hold's node: the mark is lost.
				if (!isHeld && held !== null) SetMethods.delete(held, member);
				continue;
			}
			if (isHeld) SetMethods.add((held ??= new Set()), member);
			if (single === null && members === null) single = member;
			else listPush((members ??= [single]), member);
		}
	}
	if (held !== null && SetMethods.size(held) === 0) held = null;
	if (members === null) {
		if (held === null) return single;
		members = [single];
	}
	for (let index = 0; index < members.length; index++) {
		const member = members[index];
		if (!WeakMapMethods.has(CEILING_ORDER, member)) WeakMapMethods.set(CEILING_ORDER, member, nextCeilingOrder++);
	}
	ArrayMethods.sort(members, (a, b) => WeakMapMethods.get(CEILING_ORDER, a) - WeakMapMethods.get(CEILING_ORDER, b));
	let node = CEILING_TRIE;
	for (let index = 0; index < members.length; index++) {
		const member = members[index];
		const next = held !== null && SetMethods.has(held, member) ? node.held : node.next;
		let child = WeakMapMethods.get(next, member);
		if (!child) {
			child = { next: new WeakMap(), held: new WeakMap(), chain: null };
			WeakMapMethods.set(next, member, child);
		}
		node = child;
	}
	if (!node.chain) {
		Objects.defineProperty(members, HELD_MEMBERS, { __proto__: null, value: held });
		node.chain = Objects.freeze(members);
		WeakSetMethods.add(CEILING_CHAINS, node.chain);
	}
	return node.chain;
}

/**
 * The ceiling an identity runs under, without the identity's own call: the calls that have to allow what its
 * `currentWrapper` does as well (#597). Empty for the host and for an identity with no ceiling.
 *
 * @param {{currentWrapper?: object|null, ceiling?: object|ReadonlyArray<object>|null}|null|undefined} identity - A caller identity.
 * @returns {ReadonlyArray<object>} The other calls.
 * @internal
 *
 * @example
 * for (const call of identityCeilings(identity)) enforce(call);
 */
export function identityCeilings(identity) {
	if (!identity?.currentWrapper || !identity.ceiling) return NO_CEILING;
	const members = ceilingMembers(identity.ceiling);
	return ArrayMethods.includes(members, identity.currentWrapper)
		? filterList(members, (member) => member !== identity.currentWrapper)
		: members;
}

/**
 * Sentinel owner for write-once/unowned ("protected") context keys.
 * @type {symbol}
 * @internal
 */
const PROTECT_SENTINEL = Symbol("slothlet.protect");

/**
 * Enforce owner-locking on a top-level runtime `context` set-trap write. If `prop` is an owner-locked
 * key on the active store, the write is allowed only when the writing caller matches the declared
 * owner: a `PROTECT_SENTINEL` owner is write-once/unowned (never writable via the set trap), and a
 * named owner (a caller apiPath) permits only the caller whose current identity equals that name.
 *
 * @param {object} ctx - The active context store (carries `__contextOwners` and `currentWrapper`).
 * @param {string|symbol} prop - The context key being written.
 * @returns {void}
 * @throws {SlothletError} CONTEXT_KEY_PROTECTED when the write is not permitted by the key's owner.
 * @internal
 */
function enforceContextKeyWrite(ctx, prop) {
	// A top-level write: the key that owns the write and the path reported in the error are the same.
	enforceOwnedContextWrite(ctx, prop, String(prop));
}

/**
 * Core owner-lock check shared by top-level context writes and nested protected-view writes (#207).
 * Ownership is resolved from `ownerKey` (always a top-level context key); `pathKey` is the display
 * path reported in the error — the key itself for a top-level write (`auth`), or the full dotted path
 * for a nested write (`auth.userId`).
 *
 * The claim (`__contextOwners`) and the writer come from two stores that are usually — but not
 * always — the same object. A nested protected view outlives the single proxy-trap call it was
 * created in (it is cached, and it can be handed across module calls), while the writer identity is
 * a property of whichever store is active at WRITE time: in the async runtime every module call
 * runs in its own derived store carrying that call's `currentWrapper`. So the view passes the
 * call-time store as `writerCtx` while ownership stays bound to the wrap-time claim (PR #208
 * review) — otherwise a view created under one identity would keep enforcing AS that identity for
 * every later writer (a host-primed view denying the rightful owner; a module-created view leaking
 * its authority to the host it returned the value to).
 *
 * @param {object} ctx - The store whose `__contextOwners` claim governs this write.
 * @param {string|symbol} ownerKey - The top-level context key whose owner governs this write.
 * @param {string} pathKey - Full path of the property being written, reported in the error message.
 * @param {object} [writerCtx=ctx] - The store the writer identity is resolved from (the active
 *   call-time store for nested view writes; defaults to `ctx` for top-level set-trap writes).
 * @returns {void}
 * @throws {SlothletError} CONTEXT_KEY_PROTECTED when the write is not permitted by the key's owner.
 * @internal
 */
function enforceOwnedContextWrite(ctx, ownerKey, pathKey, writerCtx = ctx) {
	const owners = ctx?.__contextOwners;
	// `owners` is a null-prototype map (see `buildContextOwners` in api_builder.mjs), but the lookup
	// still goes through an own-member check (`Object.hasOwn` as slothlet loaded it, which module code replacing
	// `Object.prototype.hasOwnProperty` does not reach) rather than a bare `owners[ownerKey]` as a second, independent
	// guard: a caller-supplied key like "__proto__" or "constructor" must never be resolved as an
	// inherited property (of the map itself, or of whatever `owners` turns out to be) and mistaken
	// for an existing claim.
	if (!owners || !Objects.hasOwn(owners, ownerKey)) return;
	const owner = owners[ownerKey];
	// The writers are who is executing — resolved the way the call gate resolves its caller — and, for code a caller
	// supplied to another module's call, every call of the ceiling it runs under (#597): each of them has to own the
	// key, so supplied code can write a key only where both it and the leaf it runs inside could. Host writes have no
	// writer.
	const writers = mapList(writersOf(writerCtx), (wrapper) => wrapper?.____slothletInternal?.apiPath ?? null);
	const writer = writers[0] ?? null;
	if (owner === PROTECT_SENTINEL) {
		throw new SlothletError("CONTEXT_KEY_PROTECTED", { key: pathKey, owner: "protected", writer: writer ?? "host" });
	}
	// A writer identity is an executing module's full leaf apiPath (e.g. `callers.dataReader.write`).
	// An owner name matches that leaf exactly OR as a module prefix (`callers.dataReader` owns every
	// leaf under it), so a module can own a key without naming each of its functions.
	const refused = writers.length
		? ArrayMethods.find(writers, (path) => !(path !== null && (path === owner || StringMethods.startsWith(path, owner + "."))))
		: null;
	if (!writers.length || refused !== undefined) {
		throw new SlothletError("CONTEXT_KEY_PROTECTED", {
			key: pathKey,
			owner: String(owner),
			writer: (writers.length ? refused : null) ?? "host"
		});
	}
}

/**
 * Who writes from a store: the identity executing in it, as the context manager resolves it, followed by every call
 * of the ceiling it runs under (#597). Empty for the host. A store with no instance to ask (a view used after its
 * scope ended) answers from its own fields.
 *
 * @param {object} store - The store the write is made from.
 * @returns {Array<object>} The writing wrappers, the executing one first.
 * @throws {SlothletError} PERMISSION_DENIED when who is executing cannot be told.
 * @internal
 */
function writersOf(store) {
	const slothlet = store?.slothlet;
	const identity = slothlet?.contextManager?.getCallerIdentity?.(slothlet.instanceID) ?? {
		currentWrapper: store?.currentWrapper ?? null,
		ceiling: store?.currentCeiling ?? null
	};
	// A writer that cannot be told apart is no one's, and not the host either.
	if (identity.unresolved) throw new SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("self") });
	if (!identity.currentWrapper) return [];
	return concatLists([identity.currentWrapper], identityCeilings(identity));
}

/**
 * Per-store cache of protected-view proxies: a `Map` keyed by owner key, holding a `WeakMap` keyed
 * by the raw context value. The per-owner-key level matters (PR #208 review): one object aliased
 * under two differently-owned keys must get two views — each enforcing its own key's owner and
 * reporting its own path — where a value-only cache would reuse whichever key's view was created
 * first and enforce the wrong owner depending on read order. Within a key, the WeakMap guarantees a
 * stable identity for repeated reads (`context.auth === context.auth`) and avoids re-wrapping.
 * Lives on the active store, so it is discarded with the scope.
 * @type {symbol}
 * @internal
 */
const PROTECTED_VIEW_CACHE = Symbol("slothlet.protectedViewCache");

/**
 * Whether a context value should be wrapped in a protected view. Only plain objects and arrays are
 * wrapped: their nested writes route through the proxy set-trap and get enforced. "Plain" includes
 * null-prototype objects (the same definition builder.mjs's `isPlainObject` uses) — treating them
 * as non-plain would hand a protected `Object.create(null)` value back raw and let nested writes
 * bypass the lock (PR #208 review). Primitives, `null`, and non-plain objects (Date/Map/Set/class
 * instances) are returned raw — wrapping the latter would break their methods (a wrong `this`
 * receiver) without actually guarding them (they mutate through methods, not property writes), so
 * they remain a documented depth caveat.
 *
 * @param {*} value - The context value.
 * @returns {boolean} True for a plain object (including null-prototype) or array.
 * @internal
 */
function isWrappableContextValue(value) {
	if (value === null || typeof value !== "object") return false;
	if (Arrays.isArray(value)) return true;
	const proto = Objects.getPrototypeOf(value);
	return proto === Objects.prototype || proto === null;
}

/**
 * Wrap an owner-locked context value in a recursive "protected view" so writes to its nested fields
 * are enforced against the owning key exactly like a top-level write (#207). Reads pass through
 * (nested plain objects/arrays are wrapped on the way out); `set` / `defineProperty` / `deleteProperty`
 * at any depth run the owner check with the full path and throw CONTEXT_KEY_PROTECTED when the caller
 * does not own the key. Non-wrappable values are returned raw. Views are memoized per store and per
 * owner key, so a value's view keeps a stable identity across reads within a key.
 *
 * Enforcement splits its two inputs deliberately (PR #208 review): the ownership claim stays bound
 * to the wrap-time store (`ctx`), while the WRITER is resolved from the runtime's active store at
 * write time (`getContext() ?? ctx` — the fallback covers a view used after its scope ended, which
 * stays locked rather than failing open). A view outlives the trap call that created it, so a
 * wrap-time writer snapshot would enforce as whoever first touched the value.
 *
 * Display-path caveat (deliberate): when one nested object is reachable through several paths under
 * the SAME key (`context.auth.a === context.auth.b`), the memoized view keeps the first-read path,
 * so an error for a write via the other alias reports the sibling path (`auth.a.x` for a write via
 * `auth.b.x`). The enforcement verdict is identical either way — both aliases resolve the same
 * `ownerKey`, and only `pathKey` (a diagnostic label) differs. Keying views by path instead would
 * fix the label but break `view === view` across aliases of one object — trading a real, observable
 * identity property for a cosmetic one. The label stays best-effort; the alias identity stays exact.
 *
 * @param {object} ctx - The context store whose claim this view enforces.
 * @param {function(): object|null} getContext - The runtime's active-store resolver (call-time writer identity).
 * @param {string|symbol} ownerKey - The top-level owner-locked key this value belongs to. Typed to
 *   match `readProtectedContextValue`'s `prop` (a proxy-trap key, hence `string|symbol`); in practice
 *   always a string, since the `hasOwnProperty(owners, prop)` guard only reaches here for keys that
 *   exist in the null-proto owners map, whose keys come from the string-validated `protect`/`owners`.
 * @param {*} value - The value to wrap (raw).
 * @param {string} path - Display path of `value` from the context root (e.g. `auth`, `auth.profile`).
 * @returns {*} A protected-view proxy for a plain object/array, otherwise `value` unchanged.
 * @internal
 */
function makeProtectedContextView(ctx, getContext, ownerKey, value, path) {
	if (!isWrappableContextValue(value)) return value;
	// Scope the lookup by ownerKey BEFORE the per-value WeakMap — see PROTECTED_VIEW_CACHE: a view
	// is bound to the owner it enforces, so an object aliased under two differently-owned keys must
	// never share one view across them.
	let caches = ctx[PROTECTED_VIEW_CACHE];
	if (!caches) caches = ctx[PROTECTED_VIEW_CACHE] = new Map();
	let cache = MapMethods.get(caches, ownerKey);
	if (!cache) MapMethods.set(caches, ownerKey, (cache = new WeakMap()));
	const cached = WeakMapMethods.get(cache, value);
	if (cached) return cached;
	const view = markSlothletProxy(
		new NativeProxy(value, {
			get(target, prop, receiver) {
				// Recurse so deeper plain objects/arrays are guarded too; primitives/functions fall through raw.
				return makeProtectedContextView(ctx, getContext, ownerKey, Reflect.get(target, prop, receiver), `${path}.${String(prop)}`);
			},
			set(target, prop, newValue, receiver) {
				enforceOwnedContextWrite(ctx, ownerKey, `${path}.${String(prop)}`, getContext() ?? ctx);
				// Forward `receiver` (the view), matching the get-trap, so an accessor setter runs with
				// `this` = the view and its internal writes stay routed through these traps. Not a security
				// requirement — enforcement is keyed on the top-level owner, who owns every nested path, so
				// the write that triggers a setter is already gated — but it keeps proxy semantics correct.
				return Reflect.set(target, prop, newValue, receiver);
			},
			defineProperty(target, prop, descriptor) {
				enforceOwnedContextWrite(ctx, ownerKey, `${path}.${String(prop)}`, getContext() ?? ctx);
				return Reflect.defineProperty(target, prop, descriptor);
			},
			deleteProperty(target, prop) {
				enforceOwnedContextWrite(ctx, ownerKey, `${path}.${String(prop)}`, getContext() ?? ctx);
				return Reflect.deleteProperty(target, prop);
			}
		})
	);
	WeakMapMethods.set(cache, value, view);
	return view;
}

/**
 * Resolve a runtime `context` get-trap read. For an owner-locked key (declared via
 * `scope({ protect, owners })`) whose value is a plain object or array, returns a recursive protected
 * view so nested writes stay enforced (#207); for every other key it returns the raw value, leaving
 * unprotected context reads (and non-wrappable protected values) exactly as before.
 *
 * @param {object} ctx - The active context store.
 * @param {string|symbol} prop - The context key being read.
 * @param {function(): object|null} getContext - The runtime's active-store resolver, threaded into
 *   the view so nested writes resolve the writer at write time (see makeProtectedContextView).
 * @returns {*} The raw value, or a protected view when the key is owner-locked and wrappable.
 * @internal
 */
function readProtectedContextValue(ctx, prop, getContext) {
	const owners = ctx.__contextOwners;
	if (owners && Objects.hasOwn(owners, prop)) {
		return makeProtectedContextView(ctx, getContext, prop, ctx.context[prop], String(prop));
	}
	return ctx.context[prop];
}

/**
 * Build the context store a {@link snapshotFlow}-snapshotted flow is replayed in (#497), shared by the
 * async and live context managers. The store is a `run()`/`scope()`-style child of the instance's
 * CURRENT base store — fresh `self` / `config` / `slothlet` references, so a snapshot taken before a
 * reload runs against the reloaded instance — carrying the snapshot's user context, caller identity,
 * owner-locked keys and host trust. The deliverer's own ambient context is deliberately not merged
 * in: the flow is the emitter's, not whoever replays it.
 *
 * @param {Map<string, object>} instances - The context manager's instance-store registry.
 * @param {string} instanceID - The instance to replay against.
 * @param {object} captured - The snapshot (`{ context, currentWrapper, callerWrapper, ceiling, callerCeiling, contextOwners, trusted }`).
 * @returns {object} The child store (not yet registered).
 * @throws {SlothletError} CONTEXT_NOT_FOUND when the instance has no base store.
 * @internal
 */
function buildCapturedFlowStore(instances, instanceID, captured) {
	const baseStore = MapMethods.get(instances, instanceID);
	if (!baseStore) {
		throw new SlothletError("CONTEXT_NOT_FOUND", {
			instance: instanceID,
			instances: ArrayMethods.join(mapKeysToArray(instances), ", ") || "none"
		});
	}
	const childStore = {
		instanceID: `${instanceID}__run_${Dates.now()}_${StringMethods.slice(NumberMethods.toString(Math.random(), 36), 2, 9)}`,
		context: captured.context,
		self: baseStore.self,
		config: baseStore.config,
		createdAt: baseStore.createdAt,
		parentInstanceID: instanceID,
		currentWrapper: captured.currentWrapper,
		callerWrapper: captured.callerWrapper,
		// A supplier's identity keeps the call it ran inside as its ceiling when replayed (#597).
		currentCeiling: captured.ceiling ?? null,
		callerCeiling: captured.callerCeiling ?? null,
		slothlet: baseStore.slothlet,
		__contextOwners: captured.contextOwners,
		// The copy of the instance the snapshotted flow ran on, if it ran in a run() / scope(): its calls keep it.
		[RUN_COPY]: captured.copy ?? null
	};
	if (captured.trusted) {
		Objects.defineProperty(childStore, TRUSTED_ROOT, { __proto__: null, value: true, configurable: true });
		if (!captured.currentWrapper) Objects.defineProperty(childStore, HOST_PIN, { __proto__: null, value: true, configurable: true });
	}
	// Work the flow leaves behind can outlive it and a reload: the reload moves the store to the new ID.
	trackFlowStore(childStore.slothlet, childStore);
	return childStore;
}

/**
 * The modules a function handed over between modules is running for, innermost last: a function of the engine's own,
 * a bound built-in among them (`Object.assign.bind(null, target, values)`), runs no code of the module that handed it
 * over, so a write it makes has no frame of that module's, and has to be that module's to make as well as the executing
 * module's. Pushed while one runs through its crossing view, and again while a callback it registered runs: the live
 * runtime carries it with the callbacks it pins, the async runtime with the jobs its async hook sees made.
 * @type {object[]}
 * @private
 */
const ACTING_FOR = [];

/**
 * Run a function with modules pushed onto {@link ACTING_FOR} for its run.
 * @param {ReadonlyArray<object>|null} actors - The modules, or null for none.
 * @param {Function} fn - The function.
 * @param {*} [thisArg] - Its receiver.
 * @param {ArrayLike<*>} [args=[]] - Its arguments.
 * @returns {*} What it returned.
 * @private
 */
function runActingFor(actors, fn, thisArg = undefined, args = []) {
	// Its caller only wraps a callback when actingForNow() named modules; the empty case guards a direct caller.
	/* v8 ignore if */
	if (actors === null || actors.length === 0) return Reflect.apply(fn, thisArg, args);
	const base = ACTING_FOR.length;
	for (let i = 0; i < actors.length; i++) listPush(ACTING_FOR, actors[i]);
	try {
		return Reflect.apply(fn, thisArg, args);
	} finally {
		while (ACTING_FOR.length > base) ArrayMethods.pop(ACTING_FOR);
	}
}

/**
 * {@link ACTING_FOR} as it is now, to carry to a callback registered now: null when it is empty.
 * @returns {ReadonlyArray<object>|null} A frozen copy, or null.
 * @private
 */
function actingForNow() {
	return ACTING_FOR.length === 0 ? null : Objects.freeze(concatLists([], ACTING_FOR));
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (
		!mayTakeInternals(consumer, [
			"lib/builders/api_builder",
			"lib/handlers/context-async",
			"lib/handlers/context-live",
			"lib/handlers/frame-placement",
			"lib/handlers/unified-wrapper",
			"lib/runtime/runtime-livebindings",
			"slothlet"
		])
	)
		throw ownBindingsRefusal("lib/handlers/trusted-root", import.meta.url);
	return {
		get PROTECT_SENTINEL() {
			return PROTECT_SENTINEL;
		},
		get HOST_PIN() {
			return HOST_PIN;
		},
		get TRUSTED_ROOT() {
			return TRUSTED_ROOT;
		},
		get TOLD_CALLER() {
			return TOLD_CALLER;
		},
		get REOPENED_FLOW() {
			return REOPENED_FLOW;
		},
		get INSTANCE_FLOW() {
			return INSTANCE_FLOW;
		},
		get ACTING_FOR() {
			return ACTING_FOR;
		},
		actingForNow,
		runActingFor,
		buildCapturedFlowStore,
		enforceContextKeyWrite,
		get genuineWrappers() {
			return genuineWrappers;
		},
		get implWrappers() {
			return implWrappers;
		},
		implWrapperOf,
		hasImplWrapper,
		recordImplWrapper,
		recordStandInFunction,
		releaseImplWrappers,
		releaseImplRecords,
		readProtectedContextValue,
		writersOf
	};
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}). A `var` with no initializer, so a
 * file can take them before this file's top level has run (a cycle of slothlet's own files), and that run does not reset
 * what was taken.
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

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

// The exports below answer slothlet's own files and the host only (see `guardInternal` in `helpers/instance-imports`).
/** @type {typeof genuineWrappers} */
const guarded_genuineWrappers = guardInternal(genuineWrappers, "genuineWrappers", import.meta.url);
/** @type {typeof implWrappers} */
const guarded_implWrappers = guardInternal(implWrappers, "implWrappers", import.meta.url);
/** @type {typeof enforceContextKeyWrite} */
const guarded_enforceContextKeyWrite = guardInternal(enforceContextKeyWrite, "enforceContextKeyWrite", import.meta.url);
/** @type {typeof writersOf} */
const guarded_writersOf = guardInternal(writersOf, "writersOf", import.meta.url);
/** @type {typeof readProtectedContextValue} */
const guarded_readProtectedContextValue = guardInternal(readProtectedContextValue, "readProtectedContextValue", import.meta.url);
/** @type {typeof buildCapturedFlowStore} */
const guarded_buildCapturedFlowStore = guardInternal(buildCapturedFlowStore, "buildCapturedFlowStore", import.meta.url);
export {
	guarded_genuineWrappers as genuineWrappers,
	guarded_implWrappers as implWrappers,
	guarded_enforceContextKeyWrite as enforceContextKeyWrite,
	guarded_writersOf as writersOf,
	guarded_readProtectedContextValue as readProtectedContextValue,
	guarded_buildCapturedFlowStore as buildCapturedFlowStore
};
