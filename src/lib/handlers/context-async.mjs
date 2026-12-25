/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/context-async.mjs
 *	@Date: 2026-01-20T20:25:54-08:00 (1768969554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T03:09:30-08:00 (1798196970)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview AsyncLocalStorage-based context manager
 * @module @cldmv/slothlet/handlers/context-async
 * @internal
 */
// Node-only ALS resolved in the platform module so node:async_hooks stays out of the browser
// static graph (#123). Browser uses the live context manager, so this manager never runs there.
import {
	AsyncLocalStorage,
	AsyncResource,
	createHook,
	executionAsyncId,
	executionAsyncResource,
	inheritsFrom,
	registerHooks,
	util
} from "#helpers/platform";
import { nativeThen, ownDerive, setReactionObserver } from "#helpers/promise-context";
import { resourceStoreHolder, resourceStoreKnown } from "#helpers/async-store-slot";
import { SlothletError } from "#errors";
import { DEFAULT_CLOCK } from "#helpers/clock";
import { runtime_isClassInstance, internals as classInstanceWrapperInternals } from "#helpers/class-instance-wrapper";
import { internals as eventemitterContextInternals } from "#helpers/eventemitter-context";
import { ceilingMembers, combineCeilings, internals as trustedRootInternals } from "#handlers/trusted-root";
import {
	countAsyncInstance,
	forgetInstanceWeakly,
	holdInstanceWeakly,
	holdRunWork,
	hostKeepsMadeIn,
	hostKeepsRunOf,
	releaseRunWork,
	GENERATION_RECORD,
	RUN_COPY,
	runCopyCounts,
	UNCOUNTED_RESOURCE,
	watchRuns,
	whenIdle
} from "#helpers/flow-stores";
import {
	callerHeldCode,
	carriesCallerCode,
	handsOutAsModule,
	attributesResults,
	isHandedOut,
	isHostPrototype,
	resolvesSupplier,
	toComparablePath,
	internals as framePlacementInternals
} from "#handlers/frame-placement";
import {
	ArrayMethods,
	concatLists,
	FinalizationRegistry,
	FinalizationRegistryMethods,
	FunctionMethods,
	Map,
	mapEntries,
	mapEntriesToArray,
	mapKeysToArray,
	MapMethods,
	Objects,
	Promise,
	Promises,
	PrototypeFunctions,
	Reflect,
	Set,
	SetMethods,
	setValues,
	StringMethods,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods,
	WeakSet,
	WeakSetMethods,
	listPush,
	listSplice
} from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { closeLayer, holdsValue, markLayer, matchShape, openLayer } from "#helpers/boundary-patch-layers";
import { internals as asyncResourceInternals, noteScopeOverrides } from "#helpers/async-resource-context";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

const { runtime_unwrapClassInstance, runtime_wrapClassInstance } = classInstanceWrapperInternals("lib/handlers/context-async");
const { setApiContextChecker, setListenerFlow } = eventemitterContextInternals("lib/handlers/context-async");
const { resourceBehind, setScopeEntryRunner } = asyncResourceInternals("lib/handlers/context-async");
const trustedRootOwn = trustedRootInternals("lib/handlers/context-async");

/**
 * The calls each wrapper has in flight on the async runtime, by the call's wrapper: entered when the context
 * manager runs a call of its, left when the call returns or the promise it returned settles. A store a finished
 * call left behind — the context an async continuation it started carries past the call's return (a detached
 * hand-off's, `void f()`) — must not hold the code resuming in it to that call: the write (or read) the resumed
 * code makes is asked of its own definer's rules and ownership alone, as the live runtime asks a ceiling writer
 * whose await the write resumed past (#2195, #1810). A call still in flight keeps its ceiling: the code resuming
 * in its store is carried in on it (#726). A returned promise that never settles keeps its call counted, and a
 * synchronous leaf that returns a promise it did not make keeps its count until that promise settles: a call is
 * counted while what it handed back is unsettled, so one hung call keeps every later detached hand-off's ceiling
 * for that wrapper — the conservative side of the question, the ceiling kept.
 * @type {WeakMap<object, number>}
 * @private
 */
const CALLS_IN_FLIGHT = new WeakMap();

/**
 * How many calls are in flight across every wrapper (see {@link CALLS_IN_FLIGHT}): the O(1) gate the
 * reaction observer reads. The WeakMap cannot be counted cheaply, and the observer runs at every
 * external reaction, so it asks this first — no call in flight, no ancestor's ceiling can travel
 * through a kept promise, and the observer's frame walk never runs.
 * @type {number}
 * @private
 */
let CALLS_IN_FLIGHT_COUNT = 0;

/**
 * Count a call of `wrapper` as in flight (see {@link CALLS_IN_FLIGHT}).
 * @param {object} wrapper - The call's wrapper.
 * @returns {void}
 * @private
 */
function callTakesFlight(wrapper) {
	if (!wrapper) return;
	WeakMapMethods.set(CALLS_IN_FLIGHT, wrapper, (WeakMapMethods.get(CALLS_IN_FLIGHT, wrapper) ?? 0) + 1);
	CALLS_IN_FLIGHT_COUNT++;
}

/**
 * Count a call of `wrapper` as having left flight: its synchronous return, or its returned promise's settle. The
 * count never falls below zero.
 * @param {object} wrapper - The call's wrapper.
 * @returns {void}
 * @private
 */
function callLands(wrapper) {
	if (!wrapper) return;
	const count = WeakMapMethods.get(CALLS_IN_FLIGHT, wrapper) ?? 0;
	WeakMapMethods.set(CALLS_IN_FLIGHT, wrapper, count > 0 ? count - 1 : 0);
	if (CALLS_IN_FLIGHT_COUNT > 0) CALLS_IN_FLIGHT_COUNT--;
}

/**
 * Whether `wrapper` has a call in flight (see {@link CALLS_IN_FLIGHT}).
 * @param {object} wrapper - The call's wrapper.
 * @returns {boolean} True while it does.
 * @private
 */
function callInFlight(wrapper) {
	return wrapper != null && (WeakMapMethods.get(CALLS_IN_FLIGHT, wrapper) ?? 0) !== 0;
}

/**
 * The one-shot lander of a call's flight (see {@link CALLS_IN_FLIGHT}): the first run lands the call, the rest do
 * nothing — the synchronous paths land at the return, the promise paths at the settle, and a throw lands through
 * the catch after a synchronous return already has.
 * @param {object|null} wrapper - The counted wrapper, or null for an entry that took no flight.
 * @returns {function(): void} The lander.
 * @private
 */
function landedOnce(wrapper) {
	let left = false;
	return () => {
		if (!left) {
			left = true;
			callLands(wrapper);
		}
	};
}

/**
 * The modules a job runs for (see `ACTING_FOR` in `handlers/trusted-root`): what a function another module handed over
 * made while it ran for that module (a promise's reaction it registered, a timer), by the job's resource, put back while
 * the job's callback runs.
 * @type {WeakMap<object, ReadonlyArray<object>>}
 * @private
 */
const JOB_ACTING_FOR = new WeakMap();
/**
 * Whether {@link JOB_ACTING_FOR} has ever been given an entry: until then no job runs for a module, and a callback's
 * start skips the lookup.
 * @type {boolean}
 * @private
 */
let jobActingForFilled = false;
/**
 * What {@link currentJobResource} answers when the async resource running now cannot be read.
 * @type {object}
 * @private
 */
const NO_JOB_RESOURCE = Objects.freeze({ __proto__: null });

/**
 * The async resource whose callback is running now, read once per `before` / `after` of the job hook and handed to each
 * step there.
 * @returns {object} The resource, or {@link NO_JOB_RESOURCE} when the platform has no way to read it or reading it threw.
 * @private
 */
function currentJobResource() {
	try {
		return executionAsyncResource === null ? NO_JOB_RESOURCE : executionAsyncResource();
	} catch {
		return NO_JOB_RESOURCE;
	}
}
const { buildCapturedFlowStore } = trustedRootOwn;
const {
	attributeResult,
	enterCall,
	handedCallArguments,
	hostCodeRunning,
	hostCodeStart,
	makingLeaf,
	microtaskMadeByNode,
	onlyHostCode,
	runtime_reactionRegistrar,
	ownReceiver,
	resolveSupplier,
	pendingLoadAtStack,
	runningOutsideFlow,
	sampleStoreScripts,
	scopeEnteredByCode
} = framePlacementInternals("lib/handlers/context-async");

/**
 * The load pin (#2043): the store of a file's load, on the load itself (see
 * {@link AsyncContextManager#runModuleLoad}), so a job the file's evaluation makes in another load's flow is made in it
 * instead (see {@link AsyncContextManager#loadPin}).
 * @type {symbol}
 * @private
 */
const LOAD_STORE = Symbol("slothlet.loadStore");

/**
 * Marks the stand-in store {@link AsyncContextManager} hands code that entered a flow by itself when no single leaf
 * stands for that code: its code is no one's, and its accesses are refused.
 * @type {symbol}
 * @private
 */
const OUTSIDE_FLOW = Symbol("slothlet.outsideFlow");

/**
 * The flow a stand-in store {@link AsyncContextManager#outsideView} made stands outside of: code that entered that flow
 * by itself runs in the stand-in from then on, and so does every job it hands Node (see
 * {@link AsyncContextManager#activeStore}).
 * @type {symbol}
 * @private
 */
const FLOW_OF = Symbol("slothlet.flowOf");

/**
 * Marks a stand-in store {@link AsyncContextManager#outsideView} made for code in a resource's scope that is not the
 * resource maker's: it is told again only against the maker's code, as it was first told (see
 * {@link AsyncContextManager#scopeOwnersOf}), wherever it runs on (#1524). True, or the maker recorded for the resource
 * when it is not the call its flow names (see {@link AsyncContextManager#madeBy}).
 * @type {symbol}
 * @private
 */
const SCOPE_VIEW = Symbol("slothlet.scopeView");

/**
 * Marks the host's stand-in for a module's flow in a resource's scope (see {@link AsyncContextManager#hostView}): the
 * flow it stands for and the code that keeps that flow there, so code running in it later is told again (see
 * {@link AsyncContextManager#inHostView}).
 * @type {symbol}
 * @private
 */
const HOST_VIEW = Symbol("slothlet.hostView");

/**
 * Marks the stand-in put in place around what the host's code hands Node where the host's code is not the flow's (see
 * {@link AsyncContextManager#hostOutside}): code running in it acts in no store, as where nothing of anyone's is in place.
 * @type {symbol}
 * @private
 */
const HOST_OUTSIDE = Symbol("slothlet.hostOutside");

/**
 * Marks the stand-in the host's code acts in where a module's code called it in a resource's scope (see
 * {@link AsyncContextManager#outsideView}): the host's function runs as the leaf whose code called it (#726), and so
 * does what it runs after its own `await`, where nothing of that leaf's is on the stack any more.
 * @type {symbol}
 * @private
 */
const HOST_CALLED = Symbol("slothlet.hostCalled");

/**
 * The async resources made while a stand-in store was in place (see {@link AsyncContextManager#outsideView}) by code
 * that is not the host's own (a module's code outside the flow, or host code such code called), each with that
 * stand-in. Node runs such a resource's callback later in the stand-in with nothing of that code on the stack: the
 * host's function it runs was started by that code, so it stays in the stand-in (see
 * {@link AsyncContextManager#stillOutside}). What the host's own code makes there is not kept: its callback is the
 * host's.
 * @type {WeakMap<object, object>}
 * @private
 */
const VIEW_JOBS = new WeakMap();

/**
 * The resources Node makes for `queueMicrotask()` callbacks: an `AsyncResource` each, entered by Node to run the
 * callback, not a scope code holds.
 * @type {WeakSet<object>}
 * @private
 */
const MICROTASKS = new WeakSet();

/**
 * Whether an async resource is an `AsyncResource` whose scope the code holding it can enter.
 * @param {*} resource - The resource.
 * @returns {boolean} True for one, false for a job Node runs (a timer, a promise, a microtask).
 * @private
 */
function isScopeResource(resource) {
	return AsyncResource !== null && inheritsFrom(resource, AsyncResource) && !WeakSetMethods.has(MICROTASKS, resource);
}

/**
 * The async resources the host's own code made in a module's flow where it acts in a stand-in of its own (see
 * {@link AsyncContextManager#hostInScope} and {@link AsyncContextManager#hostOutside}), each with that stand-in: made
 * before the stand-in went in place, the resource holds the flow, and its callback would otherwise run as the flow's
 * own continuation. It runs as the host's, as the code that made it.
 * @type {WeakMap<object, object>}
 * @private
 */
const HOST_JOBS = new WeakMap();

/**
 * The scope resources the host's own code made where it acted in a stand-in of its own (see {@link HOST_OUTSIDE} and
 * {@link HOST_VIEW}), inside the scope of a resource a module's run made. Only the file that made a resource keeps the run
 * it was made in, and the host made these, so code that enters one later runs in the run around its own entry (see
 * {@link AsyncContextManager#carriedIntoHostMade}).
 * @type {WeakSet<object>}
 * @private
 */
const HOST_MADE = new WeakSet();

/**
 * The async resources code that entered a flow by itself made there (a promise, a timer, an immediate, a microtask, an
 * `AsyncResource`), each with the stand-in store that code acted in (see {@link AsyncContextManager#activeStore}). Node
 * runs such a resource's callback later with nothing of the code on the stack, so what it runs is told by this mark.
 * @type {WeakMap<object, object>}
 * @private
 */
const OUTSIDE_JOBS = new WeakMap();

/**
 * The store each async resource made while a flow ran was made in: Node runs the resource's callback in that store,
 * unless something put another in place (code entering a resource, a snapshot or a timer of another flow). An
 * `AsyncResource` anyone can enter is held under a {@link SCOPE} record instead, so its scope never counts as made in its
 * store. A microtask's resource is Node's own, entered only by Node. A promise is marked by {@link PromiseFlow} instead.
 * @type {WeakMap<object, object>}
 * @private
 */
const MADE_IN = new WeakMap();

/**
 * An empty list for {@link AsyncContextManager#jobStack}: an array with no prototype, so the hook writes its elements
 * directly, without a setter module code put on `Array.prototype` or `Object.prototype` ever running.
 * @returns {Array<object>} The list.
 * @private
 */
function jobStackList() {
	return Objects.setPrototypeOf([], null);
}

/**
 * Hands the object it is constructed with back as the instance, so a subclass's private field is put on that object.
 * @private
 */
class Stamped {
	/**
	 * @param {object} target - The object to stamp.
	 */
	constructor(target) {
		return target;
	}
}

/**
 * The store each promise made while a flow ran was made in (as {@link MADE_IN} for every other resource), held in a
 * private field put on the promise: only this class reads it, no other code can set it, and putting it costs a fraction of
 * a `WeakMap` entry (the async hook runs for every promise a flow makes). The job Node begins for a promise runs only
 * what was fixed when it was made (an `await`'s continuation, the reaction `then()` registered, the thenable it resolves
 * to); one the flow's own code made, unmarked in {@link OUTSIDE_JOBS}, runs that code's continuation in the flow. A
 * promise carries the async id `AsyncResource.prototype.runInAsyncScope()` reads, though, so code holding one can put
 * its scope in place around code of its own: only a job Node began counts (see
 * {@link AsyncContextManager#begunByNode}).
 * @private
 */
class PromiseFlow extends Stamped {
	#store;

	/**
	 * @param {object} promise - The promise.
	 * @param {object} store - The store it is made in.
	 */
	constructor(promise, store) {
		super(promise);
		this.#store = store;
	}

	/**
	 * The store a promise was made in.
	 * @param {*} value - An async resource.
	 * @returns {object|undefined} The store, or undefined when it is no promise marked here.
	 */
	static of(value) {
		return value !== null && typeof value === "object" && #store in value ? value.#store : undefined;
	}
}
Objects.freeze(Stamped.prototype);
Objects.freeze(PromiseFlow.prototype);

/**
 * The callback slot of a timer, an immediate or a `process.nextTick()` job made while a flow ran, with the function in
 * it when it was made: code holding the timer can put another function there later, which is then not what the flow
 * handed Node. A microtask's resource is an `AsyncResource` Node enters once, with the callback it was queued with, and
 * Node begins a tick's job once; `entries` counts how often the scope of either has been entered, so code that got hold
 * of it and enters it again is not taken for that job.
 * @type {WeakMap<object, {slot: string|null, fn: *, entries: number}>}
 * @private
 */
const JOB_CALLBACK = new WeakMap();

/**
 * The callback slot each kind of job Node runs a function it was handed from: a job of any other kind (a socket, a
 * stream) runs whatever its holder adds to it.
 * @type {Map<string, string|null>}
 * @private
 */
const JOB_SLOTS = new Map([
	["Timeout", "_onTimeout"],
	["Immediate", "_onImmediate"],
	["TickObject", "callback"],
	["Microtask", null]
]);

/**
 * Whether a job recorded in {@link JOB_CALLBACK} runs the function it was made with: a timer's, an immediate's or a
 * tick's slot still holds it, read as a data property (an accessor put there could answer Node and this check
 * differently); a microtask's scope is entered for the first time, as Node does once to run it.
 * @param {object} job - The job's async resource.
 * @returns {boolean} Whether it does.
 * @private
 */
function runsMadeCallback(job) {
	const made = WeakMapMethods.get(JOB_CALLBACK, job);
	if (made === undefined) return false;
	if (made.slot === null) return made.entries === 1;
	const slot = Objects.getOwnPropertyDescriptor(job, made.slot);
	return slot !== undefined && "value" in slot && slot.value === made.fn;
}

/**
 * Node's brand check of a promise, taken at load: true for a promise of any realm (a `vm` context's too), false for a
 * Proxy.
 * @type {function(*): boolean}
 * @private
 */
const IS_PROMISE = util.types.isPromise;

/**
 * Marks a {@link MADE_IN} entry of an `AsyncResource` code can enter itself.
 * @type {symbol}
 * @private
 */
const SCOPE = Symbol("slothlet.scope");

/**
 * The store the code that entered an `AsyncResource` acted in when it called `runInAsyncScope()`: the call's own store
 * inside the run that was ambient around the entry. Kept per entry — keyed by the entry's token (see
 * {@link SCOPE_ENTRY_TOKEN_STORE}), not by the resource — for {@link AsyncContextManager#activeStore} to carry into the
 * entered scope for code that is not the resource maker's (#1524), the same answer the live runtime gives by reading
 * its own stack. Only the entry that made a record resolves it: a later entry of the same resource, run-less or not,
 * never reads an earlier entry's run, while a scope that resumes after an `await` inside the entry still reads its own.
 * @type {WeakMap<object, object>}
 * @private
 */
const SCOPE_ENTRY_AMBIENT = new WeakMap();

/**
 * The storage the entry tokens live in: a token is entered inside the resource's scope as the entry starts (see
 * {@link enterEntryToken}), so it is visible to the entry's own extent and to everything its code schedules, and to
 * nothing else — a later entry of the same resource enters the resource's scope without one. Made by
 * {@link wrapScopeEntry} as the first instance on the async runtime starts, so a process that runs only the live
 * runtime makes no `AsyncLocalStorage`. Null until then, and where the platform has no `AsyncLocalStorage`; no platform
 * has `AsyncResource` without it.
 * @type {AsyncLocalStorage|null}
 * @private
 */
let SCOPE_ENTRY_TOKEN_STORE = null;

/**
 * The tokens an entry that recorded no run found in the scope it entered, each kept against the token it stands for (see
 * {@link wrapScopeEntry}). A resource made inside an entry's extent holds that entry's token, so a later entry of it
 * would find the token in place without having opened anything: the stand-in says the token came with the resource, not
 * with the entry. Code there runs in the run the token names only when it is that run's own code (the resource's
 * maker, as the live runtime pins it); anyone else's code acts outside the run (#1524).
 * @type {WeakMap<object, object>}
 * @private
 */
const SCOPE_ENTRY_CAPTURED = new WeakMap();

/**
 * The code that opened the run an entry recorded (see {@link SCOPE_ENTRY_AMBIENT}), read as the entry was made, while
 * the run was open: the module whose call opened it, or the caller of the call the entry was made from; null for a run
 * the host opened. Kept so a resource made inside the entry can be told against the run after it has returned, when
 * the run's store has left the instances and its opener can no longer be read off them (#1524).
 * @type {WeakMap<object, ?object>}
 * @private
 */
const SCOPE_ENTRY_OPENER = new WeakMap();

/**
 * Whether an entry has recorded a run (see {@link SCOPE_ENTRY_AMBIENT}) since the process started: until one has, no
 * resource can hold a token, and an entry that records nothing passes straight through.
 * @type {boolean}
 * @private
 */
let scopeEntryRecorded = false;

/**
 * Whether a store could be the run an entry carries into a scope (see `ambientScopeFlow` in
 * {@link AsyncContextManager}): a `run()` / `scope()` flow that is not a stand-in, opened by a module. The fields read
 * are set when a store is made and not changed after, so a store this answers false for is never carried in, whatever
 * runs later.
 * @param {*} store - The store.
 * @returns {boolean} False when it can never be carried in.
 * @private
 */
function mayCarryIn(store) {
	if (store === undefined || store === null || typeof store !== "object") return false;
	if (store.parentInstanceID === undefined || store[FLOW_OF] !== undefined) return false;
	return !!(store.currentWrapper || store.callerWrapper);
}

/**
 * The run an entry's token names, whether the token is the entry's own or one that came with the resource (see
 * {@link SCOPE_ENTRY_CAPTURED}). Undefined when no token is in place or it names nothing.
 * @param {*} token - The token in place.
 * @returns {object|undefined} The recorded store.
 * @private
 */
function tokenAmbient(token) {
	if (token === undefined || token === null || typeof token !== "object") return undefined;
	const captured = WeakMapMethods.get(SCOPE_ENTRY_CAPTURED, token);
	return WeakMapMethods.get(SCOPE_ENTRY_AMBIENT, captured === undefined ? token : captured);
}

/**
 * The ambient-capture wrapper over `AsyncResource.prototype.runInAsyncScope()` and its layer (see
 * `helpers/boundary-patch-layers`), while it is installed: from the first instance on the async runtime starting until
 * the last one shuts down (see {@link wrapScopeEntry} and {@link unwrapScopeEntry}). Null otherwise.
 * @type {{layer: {active: boolean, below: *}, wrapper: Function}|null}
 * @private
 */
let scopeEntry = null;

/**
 * Enter an entry's token for the rest of the code running now, as `enterWith()` does, and say how to take it back off
 * the async resource it was put on. While `AsyncContextFrame` is off, Node keeps a storage's value on the resource
 * running now (see `helpers/async-store-slot`) — here the resource whose scope was entered — and it would stay there
 * after the entry, where a later entry of the same resource would resolve it; the answer takes it back off once the
 * entry's synchronous extent ends. The entry's own scheduled work keeps the token: it was copied onto what the entry's
 * code made while the token was in place. Null when there is nothing to take back (`AsyncContextFrame` on).
 * @param {object} token - The entry's token.
 * @returns {?function(): void} Puts back what the resource held, unless something has entered another token on it
 *   since; null when nothing has to.
 * @private
 */
function enterEntryToken(token) {
	const storage = SCOPE_ENTRY_TOKEN_STORE;
	const key = storage.kResourceStore;
	const resource = typeof key === "symbol" && executionAsyncResource !== null && resourceStoreKnown() ? executionAsyncResource() : null;
	if (resource === null || (typeof resource !== "object" && typeof resource !== "function")) {
		try {
			storage.enterWith(token);
		} catch {
			// No token entered: the scope is told by its frames alone, as before.
		}
		return null;
	}
	const before = resourceStoreHolder(resource);
	const had = before !== null && Objects.hasOwn(before, key);
	const previous = had ? before[key] : undefined;
	try {
		storage.enterWith(token);
	} catch {
		// Nothing was written: no token, nothing to take back.
		return null;
	}
	return () => {
		const holder = resourceStoreHolder(resource);
		if (holder === null || holder[key] !== token) return;
		if (had) holder[key] = previous;
		else delete holder[key];
	};
}

/**
 * Put the ambient-capture wrapper over `AsyncResource.prototype.runInAsyncScope()` when the first instance on the async
 * runtime starts (see {@link AsyncContextManager#holdJobHook}): an entry with a store around it records that store
 * against a token of its own and enters the token in the entered scope (see {@link SCOPE_ENTRY_AMBIENT}), so only the
 * entry's extent resolves it. An entry with no store around it records nothing, so it never carries an earlier entry's
 * run; where the resource holds a token (it was made inside an entry's extent), the token goes in place as one that
 * came with the resource, which only the run's own code is carried into (see {@link SCOPE_ENTRY_CAPTURED}). Everything
 * else passes through unchanged — the entered callback sees the resource's own async context exactly as Node runs it,
 * so the maker's own code keeps its pin (#1524).
 *
 * The wrapper is a layer of the boundary patches (see `helpers/boundary-patch-layers`): it answers `name` and `length`
 * as the method it covers does, passes straight through once its layer is closed, and {@link unwrapScopeEntry} puts
 * back what it covered when the last instance on the async runtime shuts down. The live runtime's `AsyncResource`
 * calls through it while it is in place (see `helpers/async-resource-context`). Both functions stand for the built-in
 * they wrap: the frame walk passes their frames over as it passes over a built-in's, told by this file and their names
 * (see `runtime_standsForBuiltin` in `handlers/frame-placement`), so telling by frames reads the same stack as with
 * Node's own method.
 * @param {AsyncContextManager} manager - The manager whose store reads the ambient.
 * @returns {void}
 * @private
 */
function wrapScopeEntry(manager) {
	if (scopeEntry !== null || AsyncResource === null || AsyncLocalStorage === null) return;
	const prototype = AsyncResource.prototype;
	const installed = prototype.runInAsyncScope;
	if (typeof installed !== "function") return;
	if (SCOPE_ENTRY_TOKEN_STORE === null) SCOPE_ENTRY_TOKEN_STORE = new AsyncLocalStorage();
	const layer = openLayer(installed);
	const below = layer.below;
	const wrapper = function slothlet_asBuiltin_runInAsyncScope(fn, thisArg, ...args) {
		// A resource a module's call returned reaches its holders behind a layer of slothlet's own (a run's view of it): the
		// scope entered is the resource's own, as Node's method enters it, so the resource is what the scope is told by.
		const resource = layer.active ? resourceBehind(this) : this;
		let token = null;
		// The code that entered the scope, told once: kept with the entry for the jobs made in its extent (see
		// AsyncContextManager#pushScopeEntry). Undefined where the host, or a function no leaf's call entered, did.
		let ambient;
		const tracking = layer.active && manager.permissionInstances > 0;
		if (layer.active && manager.store !== null) {
			try {
				// Telling the entering code reads the stack. It is skipped where no answer it could give is ever carried in:
				// the store in place, the flow a stand-in stands outside of, and the run a token in place names are the only
				// stores it can answer with that are not a stand-in, so when none of them could be carried in, nothing is.
				const raw = manager.store.getStore();
				const pending = SCOPE_ENTRY_TOKEN_STORE.getStore();
				const outsideOf = raw !== undefined && raw !== null && typeof raw === "object" ? raw[FLOW_OF] : undefined;
				const carries = mayCarryIn(raw) || mayCarryIn(outsideOf) || mayCarryIn(tokenAmbient(pending));
				if (carries || (tracking && raw !== undefined && raw !== null && typeof raw === "object")) {
					// The store the entering code acts in, told as any read there is: code that put itself in a flow it is not
					// part of (a snapshot of another's run, say) acts outside it and records no run, while code of the run —
					// the host's included — records the run it is in, as the live runtime reads off its stack.
					ambient = manager.activeStore();
					if (carries && ambient !== undefined && ambient !== null && typeof ambient === "object") {
						token = Objects.freeze(Objects.create(null));
						WeakMapMethods.set(SCOPE_ENTRY_AMBIENT, token, ambient);
						WeakMapMethods.set(SCOPE_ENTRY_OPENER, token, manager.runOpener(ambient));
						scopeEntryRecorded = true;
					}
				}
			} catch {
				// Not recorded: the scope is told by its frames alone, as before.
			}
		}
		const entry = tracking ? manager.pushScopeEntry(resource, ambient) : null;
		try {
			if (token === null) {
				if (!scopeEntryRecorded || typeof fn !== "function") return Reflect.apply(below, resource, concatLists([fn, thisArg], args));
				// An entry that records nothing may enter a resource made inside another entry's extent, which holds that
				// entry's token: the token goes in place as one that came with the resource (see SCOPE_ENTRY_CAPTURED).
				const bare = function slothlet_asBuiltin_enteredScope(...enteredArgs) {
					const held = SCOPE_ENTRY_TOKEN_STORE.getStore();
					if (held === undefined || held === null || typeof held !== "object" || WeakMapMethods.has(SCOPE_ENTRY_CAPTURED, held))
						return Reflect.apply(fn, thisArg, enteredArgs);
					const stand = Objects.freeze(Objects.create(null));
					WeakMapMethods.set(SCOPE_ENTRY_CAPTURED, stand, held);
					const restore = enterEntryToken(stand);
					try {
						return Reflect.apply(fn, thisArg, enteredArgs);
					} finally {
						if (restore !== null) restore();
					}
				};
				return Reflect.apply(below, resource, concatLists([bare, thisArg], args));
			}
			const entered = function slothlet_asBuiltin_enteredScope(...enteredArgs) {
				const restore = enterEntryToken(token);
				try {
					return Reflect.apply(fn, thisArg, enteredArgs);
				} finally {
					if (restore !== null) restore();
				}
			};
			return Reflect.apply(below, resource, concatLists([entered, thisArg], args));
		} finally {
			if (entry !== null) manager.popScopeEntry(entry);
		}
	};
	// `name` and `length` as Node's own method has them: read-only data properties. V8 names the wrapper's frames by its
	// `name`, so the frame walk tells them by this file and that name (see runtime_standsForBuiltin).
	matchShape(wrapper, below);
	markLayer(wrapper, layer);
	try {
		prototype.runInAsyncScope = wrapper;
	} catch {
		// A prototype that refuses the write (a frozen one, or a read-only property: this file is strict, so the write
		// throws) keeps its own method: the scope is told by frames alone.
		layer.active = false;
		return;
	}
	// An accessor whose setter does not put the wrapper there takes the write without throwing: the scope is told by
	// frames alone.
	if (!holdsValue(prototype, "runInAsyncScope", wrapper)) {
		layer.active = false;
		return;
	}
	scopeEntry = { layer, wrapper };
	setScopeEntryRunner(wrapper, below);
}

/**
 * Take the ambient-capture wrapper off `AsyncResource.prototype.runInAsyncScope()` when the last instance on the async
 * runtime shuts down (see {@link AsyncContextManager#releaseJobHook}): its layer is closed, so it passes straight
 * through wherever it still is, and what it covered is put back where it is still the method in place. A wrapper
 * something else has covered since stays under it, passing through.
 * @returns {void}
 * @private
 */
function unwrapScopeEntry() {
	if (scopeEntry === null) return;
	const { layer, wrapper } = scopeEntry;
	scopeEntry = null;
	setScopeEntryRunner(null, null);
	const below = closeLayer(layer);
	const prototype = AsyncResource.prototype;
	if (!holdsValue(prototype, "runInAsyncScope", wrapper)) return;
	try {
		prototype.runInAsyncScope = below;
	} catch {
		// A prototype frozen since keeps the wrapper, which passes through now that its layer is closed.
	}
}

/**
 * The `enable()` and `disable()` of Node's async hooks, taken from the first hook slothlet makes (see
 * {@link AsyncContextManager#holdJobHook}), as the first instance on the async runtime starts, before any of its
 * modules' code runs: code can replace them on the hook's prototype later. Not taken as slothlet loads, since making a
 * hook there would call `createHook()` in a process whose instances all use the live runtime, which uses no async
 * hooks. Undefined until then; null where the platform has no `node:async_hooks` or the hook has no such methods.
 * @type {{enable: Function, disable: Function}|null|undefined}
 * @private
 */
let hookMethods = typeof createHook === "function" ? undefined : null;

/**
 * Read the `enable()` and `disable()` of a hook just made into {@link hookMethods}, once.
 * @param {object} hook - The hook `createHook()` made.
 * @returns {{enable: Function, disable: Function}|null} The methods, or null where the hook has none.
 * @private
 */
function takeHookMethods(hook) {
	if (hookMethods !== undefined) return hookMethods;
	const proto = Objects.getPrototypeOf(hook);
	// Node's hooks always carry both methods; the null arm is for a runtime whose async hooks are a partial stand-in.
	hookMethods =
		typeof proto?.enable === "function" && typeof proto.disable === "function"
			? { enable: proto.enable, disable: proto.disable }
			: /* v8 ignore next */ null;
	return hookMethods;
}

/**
 * How many async hooks telling jobs apart are installed (0 or 1): one while any instance on the async runtime exists,
 * whatever its permission mode (see {@link AsyncContextManager#initialize}).
 * @type {number}
 * @private
 */
let jobHooks = 0;

/**
 * How many async hooks telling jobs apart slothlet has installed and not yet removed.
 * @returns {number} The count.
 * @internal
 */
export function jobHookCount() {
	return jobHooks;
}

/**
 * What the suite puts in place of the install-time probe's answer (see {@link AsyncContextManager#holdScopeHook}):
 * `false` as on a Node that runs every async hook for a promise's job, or null for the probe's own answer.
 * @type {false|null}
 * @private
 */
let promiseProbeAnswer = null;

/**
 * Answer the install-time probe as a Node that runs every async hook for a promise's job does (`false`), so a promise's
 * job of a flow is told by walking the stack, or go back to the probe's own answer (`null`). For the suite, which runs
 * on a Node that leaves promises out. Only the slower of the two checks can be put in place: anything but `false`
 * restores the probe's answer.
 * @param {false|null} answer - The answer.
 * @returns {void}
 * @internal
 */
export function answerPromiseProbe(answer) {
	promiseProbeAnswer = answer === false ? false : null;
}

/**
 * What the install-time probe last found (see {@link AsyncContextManager#holdScopeHook}): whether Node leaves the
 * second async hook out of a promise's job, or null before any probe's job has run.
 * @type {boolean|null}
 * @private
 */
let promiseProbeFound = null;

/**
 * What the install-time probe last found: whether the Node running leaves the second async hook out of a promise's job
 * (`true`), runs it there (`false`), or null before any probe's job has run. For the suite, which checks the probe's own
 * answer against the Node it runs on.
 * @returns {boolean|null} The answer.
 * @internal
 */
export function promiseProbeResult() {
	return promiseProbeFound;
}

/**
 * What {@link SealedStorage} records for a callback run outside every store (`exit()`).
 * @type {object}
 * @private
 */
const NO_STORE = Objects.freeze(Objects.create(null));

/**
 * `AsyncLocalStorage` and the methods its instances inherit, taken as slothlet loads, before any module's code runs:
 * a module may replace them on the prototype later, and slothlet's storage never calls what it put there. Null where
 * the platform has no `node:async_hooks`.
 * @type {{Storage: Function, methods: Array<[string, Function]>}|null}
 * @private
 */
const STORAGE_METHODS = AsyncLocalStorage ? storageMethodsOf(AsyncLocalStorage) : null;

/**
 * Every method an instance of `Storage` inherits, nearest prototype first, by name.
 * @param {Function} Storage - The `AsyncLocalStorage` class.
 * @returns {{Storage: Function, methods: Array<[string, Function]>}} The class and its methods.
 * @private
 */
function storageMethodsOf(Storage) {
	const methods = new Map();
	for (let proto = Storage.prototype; proto && proto !== Objects.prototype; proto = Objects.getPrototypeOf(proto)) {
		for (let ofIndex = 0, ofList = Objects.getOwnPropertyNames(proto); ofIndex < ofList.length; ofIndex++) {
			const name = ofList[ofIndex];
			const descriptor = Objects.getOwnPropertyDescriptor(proto, name);
			if (name === "constructor" || typeof descriptor.value !== "function" || MapMethods.has(methods, name)) continue;
			MapMethods.set(methods, name, descriptor.value);
		}
	}
	return { Storage, methods: mapEntriesToArray(methods) };
}

/**
 * The token slothlet's storage holds for a store. Node keeps what a storage holds where module code can read it: on
 * async resources while `AsyncContextFrame` is off (Node run with `--no-async-context-frame`), under
 * a symbol `async_hooks.executionAsyncResource()`, a promise, or an `AsyncResource` lists; and, with frames on, in the
 * frame a new `AsyncResource` carries, which `Map.prototype.forEach` walks. A store carries the instance, its handlers
 * and the running node's wrapper, so the storage holds a token instead, with the store in a private field only this
 * class reads. One allocation per store run, and nothing for the collector to trace beyond the token itself.
 *
 * The prototype tokens inherit has no prototype and no `constructor`, and is frozen: code holding a token reaches
 * neither this class nor a way to make a token for a store of its own.
 * @private
 */
class StoreToken {
	#store;

	/**
	 * @param {object} store - The store the token stands for.
	 */
	constructor(store) {
		this.#store = store;
	}

	/**
	 * The store a token stands for. Anything else found in Node's storage (code that wrote the resource's slot itself)
	 * stands for no store.
	 * @param {*} token - What the storage holds.
	 * @returns {object|undefined} The store, or undefined.
	 */
	static storeOf(token) {
		return token !== null && typeof token === "object" && #store in token ? token.#store : undefined;
	}
}
Objects.setPrototypeOf(StoreToken.prototype, null);
Reflect.deleteProperty(StoreToken.prototype, "constructor");
Objects.freeze(StoreToken.prototype);

/**
 * The token that stands for `store` in Node's storage.
 * @param {*} store - The store.
 * @returns {*} Its token; `store` itself when it is not an object (no store).
 * @private
 */
function sealStore(store) {
	return store === null || typeof store !== "object" ? store : new StoreToken(store);
}

/**
 * The store a token Node's storage holds stands for (see {@link StoreToken.storeOf}).
 * @private
 */
const unsealStore = StoreToken.storeOf;

/**
 * The token Node's storage held for an async resource as it was made, which Node copied onto it from the code making it,
 * held in a private field put on the resource (see {@link Stamped}). While `AsyncContextFrame` is off Node reads a
 * storage's value from a property of the running resource, and any code holding the resource (a promise it made, the
 * one `then()` hands back, `async_hooks.executionAsyncResource()`) can write there a token it read off another resource:
 * a promise the host's `run()` made, or one another module's call made. What Node's storage answers is therefore taken
 * only when it is the token the resource was made with, one slothlet put there itself, or the store of the `run()`
 * running now (see {@link SealedStorage#writtenOver}).
 * @private
 */
class MadeWith extends Stamped {
	#token;

	/**
	 * @param {object} resource - The async resource.
	 * @param {*} token - The token Node's storage held where it was made.
	 */
	constructor(resource, token) {
		super(resource);
		this.#token = token;
	}

	/**
	 * Whether a resource was stamped.
	 * @param {*} value - An async resource.
	 * @returns {boolean} True when it was.
	 */
	static stamped(value) {
		return value !== null && typeof value === "object" && #token in value;
	}

	/**
	 * The token a resource was made with.
	 * @param {*} value - An async resource.
	 * @returns {*} The token, or undefined.
	 */
	static of(value) {
		return value !== null && typeof value === "object" && #token in value ? value.#token : undefined;
	}
}
Objects.freeze(MadeWith.prototype);

/**
 * Whether what Node's storage answers has to be checked against the running resource (see {@link MadeWith}): true
 * while Node keeps a storage's value on async resources, in a place the probe in `helpers/async-store-slot` recognised.
 * Undefined until first asked.
 * @type {boolean|undefined}
 * @private
 */
let resourceStoreChecked;

/**
 * @returns {boolean} Whether stores are checked against the running resource.
 * @private
 */
function checksResourceStore() {
	if (resourceStoreChecked !== undefined) return resourceStoreChecked;
	// The probe runs a storage and makes a promise, whose `init` asks again: answered false until the probe is done.
	resourceStoreChecked = false;
	resourceStoreChecked = executionAsyncResource !== null && resourceStoreKnown();
	return resourceStoreChecked;
}

/**
 * Slothlet's `AsyncLocalStorage`, as {@link AsyncContextManager#als} hands it out: it takes and gives the stores
 * themselves, and holds a token for each in Node's storage (see {@link sealStore}). The Node storage carries the methods
 * taken as slothlet loaded as its own, so Node's code calling `this.getStore()` or `this.enterWith()` inside them runs
 * those, never what a module put on the prototype since.
 * @private
 */
class SealedStorage {
	#storage;
	// The stores this storage's `run()` entered whose callbacks are running now, innermost last: the code running inside
	// one synchronously was called by the code slothlet ran there.
	#entered = [];
	// The tokens slothlet put on a resource itself, through `enterWith()` (see {@link MadeWith}).
	#placed = new WeakMap();

	constructor() {
		const { Storage, methods } = STORAGE_METHODS;
		const storage = new Storage();
		for (let ofIndex = 0, ofList = methods; ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			Objects.defineProperty(storage, entry[0], { __proto__: null, value: entry[1], writable: true, configurable: true });
		}
		this.#storage = storage;
	}

	/**
	 * @returns {object|undefined} The active store.
	 */
	getStore() {
		return unsealStore(this.#storage.getStore());
	}

	/**
	 * Whether the store Node's storage answers now was written onto the running async resource by code (see
	 * {@link MadeWith}) rather than copied there by Node as the resource was made, entered by a `run()` running now, or
	 * put there by slothlet. Only while Node keeps a storage's value on async resources; never otherwise.
	 * @returns {{made: object|undefined}|undefined} Undefined when what Node answers is genuine; otherwise the store the
	 *   code really runs in: the store of the `run()` running now, or the store the resource was made in.
	 */
	writtenOver() {
		const token = this.#storage.getStore();
		if (token === undefined || !checksResourceStore()) return undefined;
		// Inside a `run()` running now: Node put its store on the resource for the run, and puts back what was there after.
		const entered = this.entered();
		if (entered !== undefined && entered !== NO_STORE && unsealStore(token) === entered) return undefined;
		const resource = executionAsyncResource();
		if (WeakMapMethods.get(this.#placed, resource) === token || MadeWith.of(resource) === token) return undefined;
		if (entered !== undefined) return { made: entered === NO_STORE ? undefined : entered };
		return { made: unsealStore(MadeWith.of(resource)) };
	}

	/**
	 * The store the code running now really runs in: what Node's storage answers, or, where code wrote a store onto the
	 * running resource, the one Node would have answered without it (see {@link SealedStorage#writtenOver}).
	 * @returns {object|undefined} The store.
	 */
	genuineStore() {
		const written = this.writtenOver();
		return written === undefined ? this.getStore() : written.made;
	}

	/**
	 * Stamp an async resource being made with the token Node copies onto it: the token of the store running where it is
	 * made, as {@link SealedStorage#genuineStore} answers it (a token code wrote onto the resource making it is not copied
	 * as genuine). Run from the job hook's `init`, while the code making the resource is the running one.
	 * @param {object} resource - The resource being made.
	 * @returns {void}
	 */
	stamp(resource) {
		if (!checksResourceStore() || resource === null || typeof resource !== "object" || MadeWith.stamped(resource)) return;
		const raw = this.#storage.getStore();
		if (raw === undefined) return;
		const store = this.genuineStore();
		if (store === undefined) return;
		// The token Node copied when it is the genuine one; otherwise a token for the store the making code really runs in.
		try {
			new MadeWith(resource, unsealStore(raw) === store ? raw : sealStore(store));
		} catch {
			// A resource that takes no private field (none Node makes) stays unstamped: a token on it is then not taken.
		}
	}

	/**
	 * Record a token slothlet puts on the running resource itself.
	 * @param {*} token - The token.
	 * @returns {void}
	 * @private
	 */
	#place(token) {
		if (!checksResourceStore()) return;
		const resource = executionAsyncResource();
		if (resource !== null && (typeof resource === "object" || typeof resource === "function"))
			WeakMapMethods.set(this.#placed, resource, token);
	}

	/**
	 * @param {*} store - The store.
	 * @param {Function} fn - The callback.
	 * @param {...*} args - Its arguments.
	 * @returns {*} What it returned.
	 */
	run(store, fn, ...args) {
		listPush(this.#entered, store);
		try {
			if (args.length === 0) return this.#storage.run(sealStore(store), fn);
			return Reflect.apply(this.#storage.run, this.#storage, concatLists([sealStore(store), fn], args));
		} finally {
			ArrayMethods.pop(this.#entered);
		}
	}

	/**
	 * The store the innermost `run()` running now entered, {@link NO_STORE} inside `exit()`, or undefined outside both.
	 * @returns {object|undefined} The store.
	 */
	entered() {
		const entered = this.#entered;
		return entered.length ? entered[entered.length - 1] : undefined;
	}

	/**
	 * @param {*} store - The store.
	 * @returns {void}
	 */
	enterWith(store) {
		const token = sealStore(store);
		this.#place(token);
		return this.#storage.enterWith(token);
	}

	/**
	 * Enter a store for the rest of the code running now, as `enterWith()` does, and say how to take it back off the async
	 * resource it was put on. While `AsyncContextFrame` is off Node keeps the store on the resource running now, which can
	 * be one its owner runs again later (an `AsyncResource`, an interval's timer); with frames on, the scope Node opened
	 * for the code ends where the code does, and nothing is left to take back.
	 * @param {object} store - The store.
	 * @returns {?function(): void} Puts back what the resource held, unless something has entered another store on
	 *   it since; null when nothing has to.
	 */
	enterAdopted(store) {
		const storage = this.#storage;
		const token = sealStore(store);
		const key = storage.kResourceStore;
		const resource = typeof key === "symbol" && executionAsyncResource !== null && resourceStoreKnown() ? executionAsyncResource() : null;
		if (resource === null || (typeof resource !== "object" && typeof resource !== "function")) {
			this.#place(token);
			storage.enterWith(token);
			return null;
		}
		// Where Node keeps the storage's value for this resource depends on the Node (see `helpers/async-store-slot`):
		// on the resource itself, or in an object Node puts on it the first time a storage writes there.
		const before = resourceStoreHolder(resource);
		const had = before !== null && Objects.hasOwn(before, key);
		const previous = had ? before[key] : undefined;
		this.#place(token);
		storage.enterWith(token);
		return () => {
			const holder = resourceStoreHolder(resource);
			if (holder === null || holder[key] !== token) return;
			if (had) holder[key] = previous;
			else delete holder[key];
		};
	}

	/**
	 * @param {Function} fn - The callback.
	 * @param {...*} args - Its arguments.
	 * @returns {*} What it returned.
	 */
	exit(fn, ...args) {
		listPush(this.#entered, NO_STORE);
		try {
			return Reflect.apply(this.#storage.exit, this.#storage, concatLists([fn], args));
		} finally {
			ArrayMethods.pop(this.#entered);
		}
	}

	/**
	 * @returns {void}
	 */
	disable() {
		return this.#storage.disable();
	}
}

/**
 * What {@link AsyncContextManager#als} answers before the manager has made its store: no store is active, a callback
 * run outside every store runs as it is, and running a store (`run`, `enterWith`) makes the real one first. Reading the
 * manager on the live runtime (the runtime dispatcher asks it whether a store is active) therefore makes no store: on
 * a Node whose `AsyncContextFrame` is off one that has run switches async hooks on for the whole process.
 * @private
 */
class DormantStore {
	/**
	 * @param {AsyncContextManager} manager - The manager it stands in for.
	 */
	constructor(manager) {
		this.manager = manager;
	}

	/**
	 * @returns {undefined} No store is active before one has been made.
	 */
	getStore() {
		return undefined;
	}

	/**
	 * @param {*} store - The store.
	 * @param {Function} fn - The callback.
	 * @param {...*} args - Its arguments.
	 * @returns {*} What it returned.
	 */
	run(store, fn, ...args) {
		const storage = this.manager.openStore();
		return Reflect.apply(storage.run, storage, concatLists([store, fn], args));
	}

	/**
	 * @param {*} store - The store.
	 * @returns {void}
	 */
	enterWith(store) {
		return this.manager.openStore().enterWith(store);
	}

	/**
	 * @param {Function} fn - The callback.
	 * @param {...*} args - Its arguments.
	 * @returns {*} What it returned: no store is active, so it runs as it is.
	 */
	exit(fn, ...args) {
		return Reflect.apply(fn, null, args);
	}

	/**
	 * Nothing to switch off before a store has been made.
	 * @returns {void}
	 */
	disable() {}
}

/**
 * Whether a store is one code can enter by itself and act in as someone else: a call's flow, a `run()` / `scope()`
 * flow, or the store of a file's load once the file's module is known (a resource, a snapshot or a timer the file made
 * while it loaded carries it). The instance's own store, and a load whose module is not known yet (whose code is no
 * one's), are not.
 * @param {object} store - The store.
 * @returns {boolean} True for such a store.
 * @private
 */
function isFlow(store) {
	if (store.moduleLoad) return !!store.currentWrapper;
	return !!(store.currentWrapper || store.record || store.parentInstanceID);
}

/**
 * A store code that is not the flow's, as the store its call runs in once it has been told: the same leaf, record and
 * context, and its marks (host trust, or that no single leaf stands for the code), which a spread does not carry, without
 * the link to the flow a stand-in stands outside of, which would have the code told again by frames that no longer say who
 * it is (#1277).
 * @param {object} held - The store the code was told to be in.
 * @returns {object} The store to run in.
 * @private
 */
function pinnedStore(held) {
	const store = Objects.create(Reflect.getPrototypeOf(held));
	for (let index = 0, keys = Reflect.ownKeys(held); index < keys.length; index++) {
		const key = keys[index];
		if (key !== FLOW_OF) Objects.defineProperty(store, key, Reflect.getOwnPropertyDescriptor(held, key));
	}
	return store;
}

/**
 * The ID of the instance a store belongs to, as the instance is now. A store names its instance by ID
 * (`parentInstanceID` for a `run()` / `scope()` store, `instanceID` for the instance's own), and a call's store is a copy
 * of the store it was made in. A full reload gives the instance a new ID, so a store made before it (a call in flight, a
 * finished run's late work, a copy of either) still names the old one: it belongs to the instance it was made for, which
 * it holds as `slothlet`, under the ID that instance has now.
 * @param {object} store - The store.
 * @returns {string|null|undefined} The instance's ID.
 * @private
 */
function storeInstanceID(store) {
	const owner = store.slothlet;
	if (owner !== null && typeof owner === "object" && typeof owner.instanceID === "string") return owner.instanceID;
	return store.parentInstanceID ?? store.instanceID;
}

/**
 * AsyncLocalStorage-based context manager for async runtime
 * Uses ALS for full context isolation across async operations
 * @public
 */
/**
 * What empties each store an instance's files loaded in (see {@link AsyncContextManager#runModuleLoad}), by instance.
 * @type {WeakMap<object, Set<Function>>}
 * @private
 */
const MODULE_LOAD_STORES = new WeakMap();

/**
 * The stores a dynamic `import()` started in, by instance (#1139): a load Node answers from its module-load cache
 * keeps the promise it was loaded with — and with it the store the `import()` ran in, and the store the load's
 * promises were made in — for the life of the process, so an instance whose code imported is kept by its own loads
 * once it has shut down. The load hook below records the importing flow's store when Node loads a module (a cache
 * hit starts no load); the instance's shutdown releases what those stores hold of it (see
 * {@link AsyncContextManager#releaseModuleLoadStores}).
 * @type {WeakMap<object, Set<WeakRef<object>>>}
 * @private
 */
const STAMPED_STORES = new WeakMap();

/**
 * The stores already recorded in {@link STAMPED_STORES}, so a store an import starts in many times (a load that
 * resolves from the cache over and over) is carried once.
 * @type {WeakSet<object>}
 * @private
 */
const STAMPED_TRACKED = new WeakSet();

/**
 * Drops a collected store's reference from its instance's set (see {@link STAMPED_STORES}).
 * @type {FinalizationRegistry<{stores: Set<WeakRef<object>>, ref: WeakRef<object>}>|null}
 * @private
 */
const STAMPED_COLLECTED =
	typeof FinalizationRegistry === "function" && typeof WeakRef === "function"
		? new FinalizationRegistry(({ stores, ref }) => SetMethods.delete(stores, ref))
		: null;

/**
 * What a store the shutdown released held that leads back to the instance, parked by the instance the store belongs
 * to (#1139): the release drops the instance's api (`self`), the call identity (`currentWrapper`, `callerWrapper`),
 * the two ceilings, the call record, the load's record and the run's copy, and keeps only what the flow reads on its
 * own (the context values, the ID). A reload or a restart takes the released flows back and restores what was
 * dropped (see {@link AsyncContextManager#reattachReleasedStores}), so a flow that imported reads what one that did
 * not reads. Keyed by the instance first, so the parked fields are reachable only through the instance and are
 * collected with it; the store is the second key, and the reattach — or the instance's collection — takes the entry.
 * @type {WeakMap<object, Map<object, object>>}
 * @private
 */
const PARKED_STORE_FIELDS = new WeakMap();

/**
 * The stores held at a shutdown because their flow was open then, by the ID of the flow that was open: a `run()` /
 * `scope()`'s child ID, or a delivery's. A call's store made inside that flow copies the ID
 * ({@link AsyncContextManager#runInContext} spreads the flow's store), so every store held under the ID is released
 * together when the flow ends (see {@link AsyncContextManager#releaseHeldStore}) — not the flow's own store alone.
 * @type {Map<string, Set<object>>}
 * @private
 */
const HELD_RUN_STORES = new Map();

/**
 * Record a store a dynamic `import()` starts in, so the instance's shutdown can release what the load's promise keeps
 * of it (see {@link AsyncContextManager#releaseModuleLoadStores}).
 * @param {object} store - The store.
 * @returns {void}
 * @private
 */
function trackStampedStore(store) {
	if (WeakSetMethods.has(STAMPED_TRACKED, store)) return;
	const slothlet = store.slothlet;
	if (slothlet === null || typeof slothlet !== "object") return;
	WeakSetMethods.add(STAMPED_TRACKED, store);
	let stores = WeakMapMethods.get(STAMPED_STORES, slothlet);
	if (stores === undefined) {
		stores = new Set();
		WeakMapMethods.set(STAMPED_STORES, slothlet, stores);
	}
	const ref = new WeakRef(store);
	SetMethods.add(stores, ref);
	// The store is the token: the shutdown unregisters it when it releases the store, so the cell does not outlive it.
	if (STAMPED_COLLECTED !== null) FinalizationRegistryMethods.register(STAMPED_COLLECTED, store, { stores, ref }, store);
}

/**
 * Records the flow a dynamic `import()` starts in, for the instance's shutdown (see {@link STAMPED_STORES}). The
 * load hook runs synchronously inside the importing flow's async context, so the store it reads is the one Node's
 * load-cache promises carry, and it runs only where Node actually loads the module — a cache hit starts no load, so
 * a leaf that imports the same loaded module on every call records nothing new. Runs for every load in the process:
 * without an instance's flow running there is nothing to record, and one entry is carried per load at most.
 * @returns {void}
 * @private
 */
function trackImportingFlow() {
	try {
		const manager = asyncContextManager;
		if (manager.store === null) return;
		const store = manager.store.getStore();
		if (store === undefined || store === null) return;
		// A load's own store goes with the loads instead (see MODULE_LOAD_STORES), and what is no flow of an instance's
		// is nobody's to release.
		if (store.moduleLoad || !isFlow(store)) return;
		if (!MapMethods.has(manager.instances, storeInstanceID(store))) return;
		trackStampedStore(store);
		// A flow that was open at the shutdown and imports now — its run() / scope() or delivery still returns —
		// holds its store for its own end: no shutdown will release it (see
		// {@link AsyncContextManager#holdStoreOfEndedInstance}).
		manager.holdStoreOfEndedInstance?.(store);
	} catch {
		// A load hook that throws fails the load it runs in: recording the flow is best-effort.
	}
}

/**
 * Marks a store the instance's shutdown released (see {@link AsyncContextManager#releaseModuleLoadStores}): the store
 * a promise of the instance's flow kept carries nothing that leads back to the instance any more, and a continuation
 * of its flow is refused as the ended instance's (see `#ofEndedInstance`) by this mark until a reload takes the
 * instance's released flows back (see {@link AsyncContextManager#reattachReleasedStores}).
 * @type {symbol}
 * @private
 */
const RELEASED = Symbol("slothlet.releasedStore");

/**
 * Marks a store whose flow was open at the instance's shutdown, so the shutdown released nothing of it (see
 * {@link AsyncContextManager#releaseModuleLoadStores}): the flow's own end releases it instead (see
 * {@link AsyncContextManager#releaseHeldStore}).
 * @type {symbol}
 * @private
 */
const HELD = Symbol("slothlet.heldStore");

/**
 * The store's own fields a release drops (see {@link AsyncContextManager#releaseModuleLoadStores}) because they lead
 * back to the instance: the instance's api, the call identity, the two ceilings and the call record. Parked by the
 * instance at the release (see {@link PARKED_STORE_FIELDS}) and restored by a reload or a restart (see
 * {@link AsyncContextManager#reattachReleasedStores}); the load's record (`moduleLoad`) and the run's copy
 * (`RUN_COPY`) go with them, restored as they were.
 * @type {string[]}
 * @private
 */
const RELEASE_DROPS = ["self", "currentWrapper", "callerWrapper", "currentCeiling", "callerCeiling", "record", "config"];

/**
 * Whether a store's `slothlet` is an instance object (see {@link AsyncContextManager#runModuleLoad}).
 * @param {*} value - The value.
 * @returns {boolean} True for an object.
 * @private
 */
function isHeldInstance(value) {
	return value !== null && typeof value === "object";
}

export class AsyncContextManager {
	constructor() {
		// Runtime identity, checked instead of the class name (a minified bundle renames classes).
		this.kind = "async";
		// The store is made when an instance on the async runtime is created ({@link AsyncContextManager#openStore}), not
		// here: a module-level singleton makes this manager in every host, also where only the live runtime is used.
		this.store = null;
		// Null in a browser (AsyncLocalStorage gated out), where `als` is null too.
		this.dormant = AsyncLocalStorage ? new DormantStore(this) : null;
		this.instances = new Map(); // instanceID → context data
	}

	/**
	 * Whether the flow's code is being told apart now (see {@link AsyncContextManager#activeStore}): the frame placement
	 * that does it reads the manager too, and gets the store as it is.
	 * @type {boolean}
	 */
	#telling = false;

	/**
	 * A storage of slothlet's own that marks the stretch of synchronous code the flow's code was last told in (see
	 * {@link AsyncContextManager#activeStore}): a value entered there is seen until the stretch ends, by nothing that ran
	 * before it, and by nothing a resource made earlier puts in place.
	 * @type {SealedStorage|null}
	 */
	#witness = null;

	/**
	 * The store the flow's code was last told in, and the mark entered then; cleared once the stretch ends.
	 * @type {{store: object, mark: object}|null}
	 */
	#told = null;

	/**
	 * The stand-in stores handed to code that entered a flow by itself, by the flow's store and the leaf the code is.
	 * @type {WeakMap<object, Map<object|null, object>>}
	 */
	#outsideViews = new WeakMap();

	/**
	 * The stand-in stores handed to code in a resource's scope that is not the resource maker's (see {@link SCOPE_VIEW}),
	 * kept apart from {@link AsyncContextManager#outsideViews} as they are told apart.
	 * @type {WeakMap<object, Map<object|null, object>>}
	 */
	#scopeViews = new WeakMap();

	/**
	 * The stand-in stores handed to code in the scope of a resource whose maker is not the call its flow names (see
	 * {@link AsyncContextManager#madeBy}), keyed by that maker's record: told again against the maker.
	 * @type {WeakMap<object, Map<object|null, object>>}
	 */
	#madeViews = new WeakMap();

	/**
	 * The host's stand-ins for modules' flows (see {@link AsyncContextManager#hostView}), keyed by the flow's store.
	 * @type {WeakMap<object, object>}
	 */
	#hostViews = new WeakMap();

	/**
	 * The stand-ins for no store at all put in place around what the host's code hands Node where it is not the flow's
	 * (see {@link AsyncContextManager#hostOutside}), keyed by the instance's own store.
	 * @type {WeakMap<object, object>}
	 */
	#hostOutsideViews = new WeakMap();

	/**
	 * How many instances live on this runtime: the async hook that tells jobs apart (see
	 * {@link AsyncContextManager#holdJobHook}) is installed while any does, in every permission mode.
	 * @type {number}
	 */
	#jobHookInstances = 0;

	/**
	 * The installed async hook, or null.
	 * @type {object|null}
	 */
	#jobHook = null;

	/**
	 * The async hook that tells when any other resource a run made is destroyed (a timer fired or cleared, an immediate,
	 * a `nextTick`, a microtask or a Node callback run, a listener's resource taken off its emitter). Enabled only while
	 * such a resource is counted: while any destroy hook exists, Node also tracks every promise for collection, which
	 * would cost every promise in the process. Null until first needed.
	 * @type {object|null}
	 */
	#destroyHook = null;

	/**
	 * How many counted resources that are not promises are pending: {@link AsyncContextManager#destroyHook} is enabled
	 * while any is.
	 * @type {number}
	 */
	#pendingResources = 0;

	/**
	 * Whether {@link AsyncContextManager#destroyHook} is enabled.
	 * @type {boolean}
	 */
	#watchingDestroy = false;

	/**
	 * Whether a run's work is counted (see `watchRuns` in `helpers/flow-stores`): the job hook then counts each resource
	 * a run makes, and tells when a promise it made is resolved.
	 * @type {boolean}
	 */
	#countingWork = false;

	/**
	 * Each counted resource's async id, with the record of the run it was made in (see
	 * {@link AsyncContextManager#countWork}).
	 * @type {Map<number, object>}
	 */
	#work = new Map();

	/**
	 * Tells {@link AsyncContextManager#workDone} when a counted promise is collected before it was resolved: nothing can
	 * resolve it then, so nothing it would run can run. Holds the promise's async id; one resolved first has already
	 * left {@link AsyncContextManager#work}, so its collection does nothing.
	 * @type {FinalizationRegistry<number>}
	 */
	#collectedPromises = new FinalizationRegistry((asyncId) => this.#workDone(asyncId));

	/**
	 * Whether the manager watches runs (see `watchRuns` in `helpers/flow-stores`).
	 * @type {boolean}
	 */
	#watchingRuns = false;

	/**
	 * Whether any resource has been marked in {@link OUTSIDE_JOBS} since the hook was installed: until one is, a callback
	 * Node runs looks nothing up.
	 * @type {boolean}
	 */
	#jobsMarked = false;

	/**
	 * The resources whose callbacks are running now, innermost last (see {@link AsyncContextManager#flowJobBelow}).
	 * @type {Array<object>}
	 */
	#jobStack = jobStackList();

	/**
	 * The marked resources whose callbacks are running now, innermost last, each with its stand-in store.
	 * @type {Array<{resource: object, view: object}>}
	 */
	#runningJobs = [];

	/**
	 * Whether the code running is being told as it makes an async resource (see {@link AsyncContextManager#jobMade}).
	 * @type {boolean}
	 */
	#making = false;

	/**
	 * Counts the callbacks Node starts and ends: the stretch of synchronous code running now is the one the last
	 * {@link AsyncContextManager#lastTold} was read in while the count is unchanged.
	 * @type {number}
	 */
	#stretch = 0;

	/**
	 * How many instances with permissions on this manager holds (see {@link AsyncContextManager#markScopeJob}).
	 * @type {number}
	 */
	#permissionInstances = 0;

	/**
	 * The scopes entered through `runInAsyncScope()` that are open now, innermost last: the resource, the store the entering
	 * code acted in (undefined for the host's own code and for a function no leaf's call entered), and the stand-in the
	 * jobs made there are marked with once it is built (see {@link AsyncContextManager#pushScopeEntry}).
	 * @type {Array<{resource: object, ambient: object|undefined, view: object|null}>}
	 */
	#scopeEntries = [];

	/**
	 * How many instances with permissions on this manager holds.
	 * @returns {number} The count.
	 * @internal
	 */
	get permissionInstances() {
		return this.#permissionInstances;
	}

	/**
	 * Open the record of a scope being entered (see {@link wrapScopeEntry}): the jobs made in its extent are told by the
	 * code that entered it, which is known here with no stack read. A scope the host's own code enters inside one a module's
	 * call entered is that call's too.
	 * @param {object} resource - The resource entered.
	 * @param {object|undefined} ambient - The store the entering code acts in, undefined for none.
	 * @returns {{resource: object, ambient: object|undefined, view: object|null}} The entry, to close with {@link AsyncContextManager#popScopeEntry}.
	 * @internal
	 */
	pushScopeEntry(resource, ambient) {
		const entries = this.#scopeEntries;
		const entry = { resource, ambient: ambient ?? (entries.length === 0 ? undefined : entries[entries.length - 1].ambient), view: null };
		listPush(entries, entry);
		return entry;
	}

	/**
	 * Close the record a scope's entry opened.
	 * @param {{resource: object, ambient: object|undefined, view: object|null}} entry - The entry.
	 * @returns {void}
	 * @internal
	 */
	popScopeEntry(entry) {
		const entries = this.#scopeEntries;
		const at = ArrayMethods.lastIndexOf(entries, entry);
		if (at !== -1) listSplice(entries, at, 1);
	}

	/**
	 * What the last stretch told at a resource's making was told: its count, the store running, and the stand-in store
	 * (or the store itself, for the flow's code).
	 * @type {{stretch: number, store: object, active: object|undefined}|null}
	 */
	#lastTold = null;

	/**
	 * The instances that have shut down (see {@link AsyncContextManager#cleanup}).
	 * @type {WeakMap<object, true>}
	 * @private
	 */
	#ended = new WeakMap();

	/**
	 * Whether a store belongs to an instance that has shut down and has no context under its ID now (an instance
	 * reloaded after a shutdown has one again).
	 * @param {object} store - A context store.
	 * @returns {boolean} True when it does.
	 * @private
	 */
	#ofEndedInstance(store) {
		const owner = store.slothlet;
		// A store the instance's shutdown released (see releaseModuleLoadStores) keeps its context and its identity, and
		// nothing that leads back to the instance: its flow is ended unless a context under its ID is there again (an
		// instance reloaded after a shutdown has one again, and takes its released flows back — see
		// reattachReleasedStores, which puts the instance on the store so the branch below answers for it).
		if (owner === null || typeof owner !== "object")
			return store[RELEASED] !== undefined && !MapMethods.has(this.instances, storeInstanceID(store));
		if (!WeakMapMethods.has(this.#ended, owner)) return false;
		return !MapMethods.has(this.instances, storeInstanceID(store));
	}

	/**
	 * The store the code running now acts in. Node's async context gives a flow's store to any code holding an async
	 * resource of that flow (an `AsyncResource`, a function `AsyncLocalStorage.snapshot()` or `bind()` made there, the
	 * context a timer keeps, copied onto a timer of its own), so a module could run its own code in another call's flow,
	 * or in a `run()` / `scope()` the host opened, and act there with that flow's context and identity. Code slothlet runs
	 * inside the store it entered, and anything that code calls, is the flow's. Elsewhere (code that picked up after an
	 * `await`, a timer, a resource's scope) the frames tell whose code it is (see `runningOutsideFlow` in
	 * `handlers/frame-placement`): a module's code that is not the flow's acts outside the flow, as the leaf it is,
	 * with the instance's own context (see {@link AsyncContextManager#outsideView}). The host's code is the flow's
	 * wherever it runs.
	 * @returns {object|undefined} The store.
	 * @internal
	 */
	activeStore() {
		const store = this.als.getStore();
		// Code still running in a flow of an instance that has shut down (a timer, a listener, a promise chain its code
		// left behind) runs in no store, as it does on the live runtime, whose stores go with the instance.
		if (store !== undefined && store !== null && this.#ofEndedInstance(store)) return undefined;
		if (this.#telling || this.store === null) return store;
		// Code that entered the scope of a resource made outside every flow runs in the run that was ambient around the
		// entry, as on the live runtime (#1524).
		if (store === undefined) return this.#carriedIntoScope(null, undefined) ?? this.#withoutStore();
		// A resource the host made in a module's run, entered by code that ran in a run of its own: that run, not the one the
		// resource's scope carries (#1524).
		const carried = this.#carriedIntoHostMade(store);
		if (carried !== undefined) return carried;
		// Work the host's code handed Node where it was not the flow's: no store, as it was told then.
		if (store[HOST_OUTSIDE] === true) return undefined;
		if (this.store.entered() === store) return store;
		// The load pin (#2043): the job of a resource a file's evaluation made in another load's flow runs in the
		// file's own load, the store the resource was made in (see #jobMade).
		if (this.#pinnedJobs !== 0 && executionAsyncResource !== null) {
			const pinned = this.#pinnedOf(executionAsyncResource(), store);
			if (pinned !== undefined) return pinned;
		}
		// The host's code acting in a module's flow, in a resource's scope: told again against that flow.
		const hostOf = store[HOST_VIEW];
		if (hostOf !== undefined) return this.#inHostView(store, hostOf);
		// Code that entered a flow by itself put the rest of its run outside the flow: told again against that flow.
		const outsideOf = store[FLOW_OF];
		if (outsideOf !== undefined) return this.#stillOutside(store, outsideOf);
		// Only a call's flow, a `run()` / `scope()` flow, or the store of a file's load once its module is known carries
		// anything of another's (a resource, a snapshot or a timer someone else can enter).
		if (!isFlow(store)) return this.#carriedIntoScope(storeInstanceID(store), store) ?? store;
		// A callback of a job code that entered a flow by itself handed Node: it is that code's, wherever Node runs it.
		const jobs = this.#runningJobs;
		if (jobs.length !== 0) return this.#inOutsideJob(jobs[jobs.length - 1].view, store);
		// Inside an async resource's scope the flow was put in place by whoever called it: told every time.
		const resource = executionAsyncResource?.();
		// The job of a resource the host's own code made in the flow where it acted in a stand-in of its own: the host's.
		if (resource !== null && typeof resource === "object") {
			const hostJob = WeakMapMethods.get(HOST_JOBS, resource);
			if (hostJob !== undefined) return this.#inHostJob(hostJob);
		}
		const scoped = AsyncResource !== null && inheritsFrom(resource, AsyncResource);
		// The job of a promise, a timer, an immediate, a tick or a microtask the flow's own code made (code it called that
		// awaits, a reaction it registered, a function it handed `setTimeout()`) carries on that code: the flow's, with
		// nothing of the flow's on the stack. Known while the async hook runs. The scope of any other `AsyncResource` is
		// never one (see MADE_IN).
		if (this.#jobHook !== null && this.#ownContinuation(resource, store) && this.#begunByNode(resource)) return store;
		const told = this.#told;
		if (!scoped && told !== null && told.store === store && this.#witness.getStore() === told.mark) return store;
		const instanceID = storeInstanceID(store);
		this.#telling = true;
		let answer;
		try {
			// In a resource's scope only the code of the module that made the resource keeps the flow it was made in, as on
			// the live runtime (#1524): not the calls above it (see AsyncContextManager#scopeOwnersOf).
			answer = scoped
				? runningOutsideFlow(instanceID, this.#scopeOwnersOf(store, resource), this.#making, this.#hostKeepsScope(store, resource))
				: runningOutsideFlow(instanceID, this.#ownersOf(store), this.#making);
		} finally {
			this.#telling = false;
		}
		if (answer === null) return store;
		// The host's own code in the scope of a resource made in a module's flow, which the host keeps: it counts as the
		// host's in whatever store it runs (#1524), so it acts with the flow's context and the host's standing.
		if (scoped && !answer.outside && answer.found) {
			const host = this.#hostInScope(store, instanceID, resource, answer.stack);
			if (host !== undefined) return host;
		}
		// A function bound to a resource of the flow, which the flow's own code handed Node: the flow, as the bind meant.
		if (answer.outside && answer.begun && scoped && this.#jobHook !== null && this.#flowJobBelow(resource, store)) return store;
		// The host's code in the scope of a resource another module's call made inside a module's run: the host, outside
		// every flow, as it is where nothing of anyone's is in place (#1524). Host code a module's code called there runs
		// only as far as that code may (#726): as the leaf whose code called it, as that code runs there.
		let reader = answer.outside ? answer.reader : null;
		let called = false;
		if (answer.outside && answer.host === true) {
			const started = this.#hostStart(instanceID, answer.stack);
			if (started === true) return this.#hostOutside(instanceID);
			reader = started.caller;
			called = true;
		}
		if (answer.outside) {
			// Code that entered a resource's scope runs in the run that was ambient around the entry (#1524): its own
			// run when its module opened one, the caller's when the call was made inside one — the live runtime's
			// answer, read here off the entry's own store. A resource of a call made outside every run carries it as one
			// of a `run()` / `scope()` flow does, and the maker's own code never reaches this branch (its frames say the
			// flow's own).
			if (scoped) {
				const ambient = this.#ambientScopeFlow(instanceID, store);
				if (ambient !== undefined) {
					// The run the entry was made from keeps the scope's own scheduled work in it (a timer, a promise),
					// as the live runtime's pin does for the code that entered: the store goes in place around what the
					// scope's code hands Node, and the frames tell whose it is as anywhere else (#1524).
					this.#adopt(ambient);
					return ambient;
				}
			}
			const view = this.outsideView(store, instanceID, reader, scoped ? (this.#madeBy(store, resource) ?? true) : false, called);
			if (view !== undefined) this.#adopt(view);
			return view;
		}
		// Nothing of anyone's on the stack (a reaction that is an api function or a bound built-in) says nothing about
		// whose job this is. Where the flow's store was written onto the running async resource by code (see `MadeWith`)
		// rather than handed to it, that code entered the flow by itself: the job runs outside it, as the leaf whose
		// store the resource was made in.
		if (!answer.found) {
			const written = this.store.writtenOver();
			if (written !== undefined) return this.#writtenView(store, instanceID, written.made);
		}
		// Every frame of this stretch is the flow's: the rest of the stretch is told by the mark, until it ends. Code queued
		// before now never sees the mark, and the clearing runs before anything queued after it.
		if (answer.clean && !scoped) {
			const mark = Objects.freeze(Objects.create(null));
			this.#witness.enterWith(mark);
			this.#told = { store, mark };
			this.#afterStretch(() => {
				if (this.#told?.mark === mark) this.#told = null;
			});
		}
		return store;
	}

	/**
	 * The store code acts in where a flow's store was written onto the running async resource and no frame tells whose
	 * code runs (see {@link AsyncContextManager#activeStore}): outside that flow, as the leaf whose store the resource
	 * was made in; no one's when that names none.
	 * @param {object} store - The flow written there.
	 * @param {string} instanceID - The flow's instance.
	 * @param {object|undefined} made - The store the code really runs in.
	 * @returns {object|undefined} The store.
	 * @private
	 */
	#writtenView(store, instanceID, made) {
		const reader = made !== undefined && made !== null && storeInstanceID(made) === instanceID ? (made.currentWrapper ?? null) : null;
		const view = this.outsideView(store, instanceID, reader);
		if (view !== undefined) this.#adopt(view);
		return view;
	}

	/**
	 * Whether the job running now is one the flow's own code made in `store` and handed Node: a promise's (see
	 * {@link PromiseFlow}), or a timer, an immediate, a `process.nextTick()` job or a microtask that still runs the
	 * function it was made with (see {@link JOB_CALLBACK}). Such a job runs what the flow chose to have Node run then,
	 * as it would call it itself; one made by code that entered the flow by itself is marked in {@link OUTSIDE_JOBS}.
	 * @param {object|undefined} resource - The async resource running now.
	 * @param {object} store - The flow running now.
	 * @returns {boolean} Whether it is.
	 * @private
	 */
	#ownContinuation(resource, store) {
		if (resource === null || typeof resource !== "object") return false;
		// Its callback is the one running: a resource whose scope was put in place without an async hook's `before` (a
		// promise put on Node's async id stack by hand) runs nothing Node began.
		const stack = this.#jobStack;
		if (stack.length === 0 || stack[stack.length - 1] !== resource) return false;
		const flow = PromiseFlow.of(resource);
		if (flow !== undefined) return flow === store && !WeakMapMethods.has(OUTSIDE_JOBS, resource);
		if (WeakMapMethods.get(MADE_IN, resource) !== store || WeakMapMethods.has(OUTSIDE_JOBS, resource)) return false;
		return runsMadeCallback(resource);
	}

	/**
	 * The stretch {@link AsyncContextManager#begunByNode} last read the stack in, the resource it read it for, and what
	 * it found.
	 * @type {{stretch: number, resource: object|null, byNode: boolean}}
	 */
	#entry = { stretch: -1, resource: null, byNode: false };

	/**
	 * The second async hook (see {@link AsyncContextManager#holdScopeHook}), or null.
	 * @type {object|null}
	 */
	#scopeHook = null;

	/**
	 * Whether Node leaves the second hook out of a promise's job: unknown (null) until the probe promise's job has run.
	 * @type {boolean|null}
	 */
	#promiseJobsLeftOut = null;

	/**
	 * The async id of the callback the second hook last saw begin (see {@link AsyncContextManager#holdScopeHook}): the
	 * probe promise's job compares it with its own.
	 * @type {number}
	 */
	#scopeHookSaw = -1;

	/**
	 * The promise of the flow's whose scope code put in place through `runInAsyncScope()` while no other callback ran
	 * below it, until that scope ends.
	 * @type {object|null}
	 */
	#scriptBegun = null;

	/**
	 * Whether Node itself began the job of `resource` (see {@link AsyncContextManager#ownContinuation}) that is running
	 * now. A promise's or a `process.nextTick()` job's scope can also be put in place by code holding the object, through
	 * `AsyncResource.prototype.runInAsyncScope.call(job, fn)`: its own `fn` would then run as the flow's continuation.
	 * Node begins either job with no other callback running below it (a promise's from the microtask queue, a tick's from
	 * the tick queue). It begins a tick's job once, before anyone can get hold of the tick object inside it. It begins a
	 * promise's job without running async hooks that leave promises out, which `runInAsyncScope()` runs (see
	 * {@link AsyncContextManager#holdScopeHook}); where Node does not leave them out, the stack is walked instead, once
	 * per stretch of synchronous code (see `scopeEnteredByCode` in `handlers/frame-placement`). A timer's, an immediate's
	 * and a microtask's job need none of this: code cannot enter a timer's or an immediate's scope, and only the first
	 * entry of a microtask's counts (see {@link runsMadeCallback}).
	 * @param {object} resource - The job's async resource.
	 * @returns {boolean} Whether Node began it.
	 * @private
	 */
	#begunByNode(resource) {
		const made = WeakMapMethods.get(JOB_CALLBACK, resource);
		if (made !== undefined && made.slot !== "callback") return true;
		if (this.#jobStack.length !== 1) return false;
		if (made !== undefined) return made.entries === 1;
		// The suite's stand-in answer (`false`, see answerPromiseProbe) turns this check off; otherwise the probe's own.
		if (promiseProbeAnswer !== false && this.#promiseJobsLeftOut === true) return this.#scriptBegun !== resource;
		// The probe's job has not run yet (or the suite's stand-in turned the check off): what put the scope in place is on
		// the stack.
		const entry = this.#entry;
		if (entry.stretch === this.#stretch && entry.resource === resource) return entry.byNode;
		let byNode;
		this.#telling = true;
		try {
			byNode = !scopeEnteredByCode();
		} finally {
			this.#telling = false;
		}
		entry.stretch = this.#stretch;
		entry.resource = resource;
		entry.byNode = byNode;
		return byNode;
	}

	/**
	 * Install the second async hook, which Node is asked to leave out of promise jobs (`trackPromises: false`): it then
	 * runs only where a promise's scope is put in place by code, through `runInAsyncScope()` (see
	 * {@link AsyncContextManager#scriptBegins}). Whether Node does leave it out is told by the job of a promise made here,
	 * before which every promise's job is told by its stack (see {@link AsyncContextManager#begunByNode}).
	 * @returns {void}
	 * @private
	 */
	#holdScopeHook() {
		const manager = this;
		const hook = createHook({
			before(asyncId) {
				manager.#scopeHookSaw = asyncId;
				manager.#scriptBegins();
			},
			trackPromises: false
		});
		Reflect.apply(hookMethods.enable, hook, []);
		this.#scopeHook = hook;
		this.#promiseJobsLeftOut = null;
		this.#scopeHookSaw = -1;
		// The reaction runs as the job of the promise the engine's `then` makes (not the one `nativeThen()` hands back):
		// the second hook saw that job begin exactly when its async id is the one running the reaction.
		nativeThen(Promises.resolve(), () => {
			promiseProbeFound = this.#promiseJobsLeftOut = this.#scopeHookSaw !== executionAsyncId();
		});
	}

	/**
	 * The store code acts in inside a callback of a job that code which entered a flow by itself handed Node (see
	 * {@link OUTSIDE_JOBS}): outside the flow running there, as the leaf that code was, unless the frames tell the flow's
	 * own code (see {@link AsyncContextManager#stillOutside}).
	 * @param {object} view - The stand-in store the job was made in.
	 * @param {object} store - The flow running now.
	 * @returns {object|undefined} The store.
	 * @private
	 */
	#inOutsideJob(view, store) {
		if (view[FLOW_OF] === store) return this.#stillOutside(view, store);
		const instanceID = storeInstanceID(store);
		const sameInstance = storeInstanceID(view) === instanceID;
		const other = this.outsideView(store, instanceID, sameInstance ? view.currentWrapper : null);
		return other === undefined ? store : this.#stillOutside(other, store);
	}

	/**
	 * Count an instance, installing the async hook that tells jobs apart for the first: a job (a promise's reaction, a
	 * timer, an immediate, a microtask, an `AsyncResource`'s scope) made by code that entered a flow by itself runs
	 * outside that flow, even when that code never touched slothlet there, and one the flow's own code made keeps the
	 * flow. A `run()` / `scope()` is isolated in every permission mode, so every instance counts. Outside every flow `init`
	 * returns at once, and `before` / `after` only keep the stack of running callbacks.
	 * @returns {void}
	 * @internal
	 */
	holdJobHook() {
		this.#jobHookInstances++;
		countAsyncInstance(1);
		// The first async instance starts the ambient capture for resource entries (#1524).
		wrapScopeEntry(this);
		if (this.#jobHook !== null || hookMethods === null) return;
		const manager = this;
		let hook;
		try {
			hook = createHook({
				init(asyncId, type, triggerAsyncId, resource) {
					manager.store?.stamp?.(resource);
					if (manager.#countingWork) manager.#countWork(asyncId, type, resource);
					if (trustedRootOwn.ACTING_FOR.length !== 0) {
						WeakMapMethods.set(JOB_ACTING_FOR, resource, trustedRootOwn.actingForNow());
						jobActingForFilled = true;
					}
					manager.#jobMade(resource, type);
				},
				before() {
					manager.#stretch++;
					const resource = currentJobResource();
					manager.#jobBegins(resource);
					if (manager.#jobsMarked) manager.#jobStarts(resource);
					manager.#actingJobBegins(resource);
				},
				after() {
					manager.#stretch++;
					const resource =
						manager.#actingJobs.length !== 0 || manager.#runningJobs.length !== 0 || manager.#jobStack.length !== 0
							? currentJobResource()
							: NO_JOB_RESOURCE;
					manager.#actingJobEnds(resource);
					if (manager.#runningJobs.length !== 0) manager.#jobEnds(resource);
					manager.#jobFinishes(resource);
				},
				// Part of this hook rather than one enabled while a run is live: Node's `enable()` and `disable()` add the hook
				// to an array of its own, through any index setter module code has put on `Array.prototype` by then.
				promiseResolve(asyncId) {
					if (manager.#countingWork) manager.#workDone(asyncId);
				}
			});
			/* v8 ignore start */
		} catch {
			// A platform whose async hooks cannot be made (a runtime that ships `createHook` as a stub that throws) tells no
			// jobs apart: code that never touches slothlet there is not told. Node always makes one, so the suite cannot
			// reach this.
			hookMethods = null;
			return;
		}
		/* v8 ignore stop */
		const methods = takeHookMethods(hook);
		// A hook with no `enable` / `disable` (a runtime whose async hooks are a partial stand-in) tells no jobs apart. It
		// can happen outside Node; Node's hooks always have both, so the suite cannot reach this.
		/* v8 ignore if */
		if (methods === null) return;
		Reflect.apply(methods.enable, hook, []);
		this.#jobHook = hook;
		jobHooks++;
		this.#holdScopeHook();
		if (!this.#watchingRuns) {
			this.#watchingRuns = true;
			watchRuns((live) => this.#countRunWork(live));
		} else if (runCopyCounts().runs !== 0) this.#countRunWork(true);
	}

	/**
	 * Start counting the work runs begin, while any run is live, and stop once none is (see `watchRuns` in
	 * `helpers/flow-stores`): every resource made in a run's store is counted until it is destroyed, and every promise
	 * until it is resolved.
	 * @param {boolean} live - Whether a run is live.
	 * @returns {void}
	 * @private
	 */
	#countRunWork(live) {
		if (!live) {
			this.#stopCounting();
			return;
		}
		if (this.#countingWork || this.#jobHook === null) return;
		this.#countingWork = true;
	}

	/**
	 * Stop counting runs' work: no run is live, or the async hooks go.
	 * @returns {void}
	 * @private
	 */
	#stopCounting() {
		if (!this.#countingWork) return;
		this.#countingWork = false;
		MapMethods.clear(this.#work);
		this.#pendingResources = 0;
		if (this.#watchingDestroy) {
			this.#watchingDestroy = false;
			Reflect.apply(hookMethods.disable, this.#destroyHook, []);
		}
	}

	/**
	 * Count a resource made in a `run()` / `scope()` store as work of that run (see `holdRunWork` in
	 * `helpers/flow-stores`).
	 * @param {number} asyncId - The resource's async id.
	 * @param {string} type - The resource's type.
	 * @param {object} resource - The resource.
	 * @returns {void}
	 * @private
	 */
	#countWork(asyncId, type, resource) {
		// A resource that only carries a store into a callback is no one's work (an observer counts from its observe()).
		if (type === UNCOUNTED_RESOURCE) return;
		// An `AsyncResource` someone made (the host, a module, a library, or `AsyncLocalStorage.snapshot()` / `bind()` for
		// them) only carries the run's flow into code run with it later, and is no work of the run, as on the live runtime:
		// the run's copy does not wait for it to be collected. Code run through it later keeps the run's context. The
		// resources slothlet makes for a listener or an observer of the run are its work until they are destroyed.
		if (
			AsyncResource !== null &&
			FunctionMethods.call(PrototypeFunctions.Function.hasInstance, AsyncResource, resource) &&
			!StringMethods.startsWith(type, "slothlet-")
		)
			return;
		const store = this.store?.getStore();
		// Work in a run's store is the run's (see RUN_COPY); work in a load's store, outside any run, is the load's
		// generation's (see GENERATION_RECORD) — a reload that replaces the load drains it once nothing of its
		// generation holds on (#1041). The host's own work (no store, or a store of neither) counts for neither.
		const record = store?.[RUN_COPY] ?? store?.[GENERATION_RECORD];
		if (record === undefined || !holdRunWork(record)) return;
		const promise = type === "PROMISE";
		MapMethods.set(this.#work, asyncId, promise ? record : { record });
		// A promise is done once it is resolved, or once it is collected unresolved. The destroy hook would tell the
		// latter too, but only at the cost of tracking every promise in the process.
		if (promise) FinalizationRegistryMethods.register(this.#collectedPromises, resource, asyncId);
		if (promise || this.#pendingResources++ !== 0 || this.#watchingDestroy) return;
		const manager = this;
		this.#destroyHook ??= createHook({
			destroy(id) {
				manager.#workDone(id);
			}
		});
		Reflect.apply(hookMethods.enable, this.#destroyHook, []);
		this.#watchingDestroy = true;
	}

	/**
	 * A counted resource is done: destroyed, or a promise resolved or collected.
	 * @param {number} asyncId - Its async id.
	 * @returns {void}
	 * @private
	 */
	#workDone(asyncId) {
		const entry = MapMethods.get(this.#work, asyncId);
		if (entry === undefined) return;
		MapMethods.delete(this.#work, asyncId);
		if (entry.record === undefined) {
			releaseRunWork(entry);
			return;
		}
		// The last pending resource that is no promise: the destroy hook goes once nothing more is made meanwhile.
		if (--this.#pendingResources === 0) {
			whenIdle(() => {
				if (this.#pendingResources !== 0 || !this.#watchingDestroy) return;
				this.#watchingDestroy = false;
				Reflect.apply(hookMethods.disable, this.#destroyHook, []);
			});
		}
		releaseRunWork(entry.record);
	}

	/**
	 * Uncount an instance, removing the async hook after the last.
	 * @returns {void}
	 * @internal
	 */
	releaseJobHook() {
		countAsyncInstance(-1);
		if (--this.#jobHookInstances > 0) return;
		// The last async instance takes the ambient capture for resource entries off (#1524).
		unwrapScopeEntry();
		if (this.#jobHook === null) return;
		const hook = this.#jobHook;
		this.#jobHook = null;
		this.#jobsMarked = false;
		this.#runningJobs = [];
		this.#jobStack = jobStackList();
		this.#lastTold = null;
		this.#entry = { stretch: -1, resource: null, byNode: false };
		this.#scriptBegun = null;
		this.#promiseJobsLeftOut = null;
		const scopeHook = this.#scopeHook;
		this.#scopeHook = null;
		this.#stopCounting();
		jobHooks--;
		Reflect.apply(hookMethods.disable, hook, []);
		if (scopeHook !== null) Reflect.apply(hookMethods.disable, scopeHook, []);
	}

	/**
	 * A resource is made: marked when the code making it entered a flow by itself (see {@link OUTSIDE_JOBS}), or runs in
	 * a callback of a job such code made. Anything else (no flow running, slothlet's own code, the flow's code) is left
	 * alone. A hook that throws ends the process, so nothing escapes it.
	 * @param {object} resource - The resource.
	 * @param {string} type - Its type, as Node names it.
	 * @returns {void}
	 * @private
	 */
	#jobMade(resource, type) {
		try {
			if (this.store === null) return;
			// Node's own resource for a `queueMicrotask()` callback, told by what makes it: the type is a string any code can
			// pass. Any other resource of a subclass has its overrides of `runInAsyncScope()` and `bind()` noted, so their
			// frames are told apart from functions that only share the names (see `runtime_isScopeOverride` in
			// `handlers/frame-placement`).
			if (type === "Microtask" && microtaskMadeByNode()) WeakSetMethods.add(MICROTASKS, resource);
			else if (type !== "PROMISE" && isScopeResource(resource)) noteScopeOverrides(resource);
			const store = this.store.getStore();
			// Inside a job such code made, what it makes in the flow it stood outside of (or in its stand-in) is its too;
			// a call slothlet enters there is that call's.
			const jobs = this.#runningJobs;
			if (jobs.length !== 0) {
				const view = jobs[jobs.length - 1].view;
				// A host listener a module's code fires runs with no store: what it hands Node is that module's too.
				if (store === undefined || store === view || store === view[FLOW_OF]) WeakMapMethods.set(OUTSIDE_JOBS, resource, view);
				return;
			}
			if (this.#telling) return;
			if (store === undefined) {
				this.#markScopeJob(resource, type);
				return;
			}
			if (store[FLOW_OF] !== undefined) {
				this.#markViewJob(resource, store);
				return;
			}
			// The host's own code made a scope resource in a stand-in of its own (a resource of a module's run it entered): the
			// resource is the host's, not the run's.
			if ((store[HOST_OUTSIDE] === true || store[HOST_VIEW] !== undefined) && isScopeResource(resource)) {
				let maker;
				this.#telling = true;
				try {
					maker = makingLeaf(storeInstanceID(store[HOST_VIEW]?.flow ?? store));
				} finally {
					this.#telling = false;
				}
				if (maker === null) WeakSetMethods.add(HOST_MADE, resource);
			}
			// A file's load whose module is not known yet is no flow to tell code in, but what its code makes there is the
			// load's own: recorded, so its callback is the load's continuation once the module is known (a lazy node's file
			// loads before its node takes it).
			const flow = isFlow(store);
			if (!flow && !store.moduleLoad) return;
			if (!MapMethods.has(this.instances, storeInstanceID(store))) return;
			// The load pin (#2043): made by a file's evaluation running in another load's flow (a file that waited on
			// a top-level-await module that load started), or inside a job such a pin made: made in the file's own load.
			const pinned = this.#pinnedJobs !== 0 ? this.#pinnedOf(executionAsyncResource(), store) : undefined;
			// A file evaluated inside such a job (a load nested in a load) is that file's own load in turn.
			const base = pinned ?? store;
			const made = this.loadPin(base) ?? base;
			if (made !== base) this.#pinnedJobs++;
			// Recorded for the resource's own callback: the store it is made in, or a scope anyone can enter.
			if (type === "PROMISE") new PromiseFlow(resource, made);
			else {
				const scope = !WeakSetMethods.has(MICROTASKS, resource) && AsyncResource !== null && inheritsFrom(resource, AsyncResource);
				WeakMapMethods.set(MADE_IN, resource, scope ? this.#scopeRecord(made) : made);
				if (MapMethods.has(JOB_SLOTS, type) && (type !== "Microtask" || WeakSetMethods.has(MICROTASKS, resource))) {
					const slot = MapMethods.get(JOB_SLOTS, type);
					WeakMapMethods.set(JOB_CALLBACK, resource, { slot, fn: slot === null ? null : resource[slot], entries: 0 });
				}
			}
			if (made !== store || !flow || this.store.entered() === store) return;
			// The code running now runs in the store its callback was made in: the flow's own continuation (an await, a
			// timer, a reaction). Anything else (a scope entered, a snapshot, a timer given another's context) is told.
			const current = executionAsyncResource();
			if (PromiseFlow.of(current) === store || WeakMapMethods.get(MADE_IN, current) === store) return;
			const last = this.#lastTold;
			let active;
			if (last !== null && last.stretch === this.#stretch && last.store === store) active = last.active;
			else {
				this.#making = true;
				try {
					active = this.activeStore();
				} finally {
					this.#making = false;
				}
				this.#lastTold = { stretch: this.#stretch, store, active };
			}
			if (active !== undefined && active !== store && active[FLOW_OF] !== undefined) {
				WeakMapMethods.set(OUTSIDE_JOBS, resource, active);
				this.#jobsMarked = true;
			} else if (active !== store) {
				// The host's own code, which acts in a stand-in of its own there (put in place as it was told): its job is the
				// host's, not the flow's continuation.
				const now = this.store.getStore();
				if (now !== store && now !== undefined && now !== null && (now[HOST_OUTSIDE] === true || now[HOST_VIEW] !== undefined)) {
					WeakMapMethods.set(HOST_JOBS, resource, now);
					if (isScopeResource(resource)) WeakSetMethods.add(HOST_MADE, resource);
				}
			}
		} catch {
			// The resource is left unmarked: its callback is told as before, by its frames when it touches slothlet.
		}
	}

	/**
	 * The jobs running now that run for modules ({@link JOB_ACTING_FOR}), innermost last, with how long `ACTING_FOR` was
	 * before each began.
	 * @type {Array<{resource: object, base: number}>}
	 */
	#actingJobs = [];

	/**
	 * A resource's callback starts: one made while a function another module handed over ran for that module runs for
	 * it too, until it ends.
	 * @param {object} resource - The resource whose callback starts (see {@link currentJobResource}).
	 * @returns {void}
	 * @private
	 */
	#actingJobBegins(resource) {
		if (!jobActingForFilled || resource === NO_JOB_RESOURCE || resource === undefined || resource === null) return;
		try {
			const acting = WeakMapMethods.get(JOB_ACTING_FOR, resource);
			if (acting === undefined) return;
			const stack = trustedRootOwn.ACTING_FOR;
			listPush(this.#actingJobs, { resource, base: stack.length });
			for (let i = 0; i < acting.length; i++) listPush(stack, acting[i]);
		} catch {
			// Not pushed: what the callback writes is decided for the module executing alone.
		}
	}

	/**
	 * A resource's callback ends: what {@link AsyncContextManager#actingJobBegins} pushed for it is taken off again.
	 * @param {object} resource - The resource whose callback ends (see {@link currentJobResource}).
	 * @returns {void}
	 * @private
	 */
	#actingJobEnds(resource) {
		const jobs = this.#actingJobs;
		if (jobs.length === 0 || jobs[jobs.length - 1].resource !== resource) return;
		const { base } = ArrayMethods.pop(jobs);
		const stack = trustedRootOwn.ACTING_FOR;
		while (stack.length > base) ArrayMethods.pop(stack);
	}

	/**
	 * A resource's callback starts: kept on {@link AsyncContextManager#jobStack} until it ends.
	 * @param {object} resource - The resource whose callback starts (see {@link currentJobResource}).
	 * @returns {void}
	 * @private
	 */
	#jobBegins(resource) {
		if (resource === NO_JOB_RESOURCE) return;
		try {
			const stack = this.#jobStack;
			stack[stack.length] = resource;
			const made = WeakMapMethods.get(JOB_CALLBACK, resource);
			if (made !== undefined && (made.slot === null || made.slot === "callback")) made.entries++;
		} catch {
			// Not kept: a scope it begins is told by its frames alone.
		}
	}

	/**
	 * A resource's callback ends. Node calls `after` for every `before`, so the innermost entry is its own.
	 * @param {object} resource - The resource whose callback ends (see {@link currentJobResource}).
	 * @returns {void}
	 * @private
	 */
	#jobFinishes(resource) {
		const stack = this.#jobStack;
		if (stack.length !== 0 && stack[stack.length - 1] === resource) {
			if (stack[stack.length - 1] === this.#scriptBegun) this.#scriptBegun = null;
			stack.length--;
		}
	}

	/**
	 * A callback that is no promise's job begins (the hook of {@link AsyncContextManager#holdScopeHook}, which Node does
	 * not run for a promise's job): when the resource put in place is a promise the flow's code made, code put it there
	 * through `runInAsyncScope()`.
	 * @returns {void}
	 * @private
	 */
	#scriptBegins() {
		const resource = executionAsyncResource();
		// Kept only for the outermost callback (the async hook that keeps the stack runs first): a scope entered inside it
		// is not taken for a job Node began anyway.
		if (this.#jobStack.length === 1 && this.#jobStack[0] === resource && PromiseFlow.of(resource) !== undefined)
			this.#scriptBegun = resource;
	}

	/**
	 * Whether the async resource scope running now (`resource`, put in place by Node as it began a job: a function bound
	 * to the resource that Node was handed) was handed to Node by the flow's own code in `store`: the job Node began it
	 * from is a promise, a timer, an immediate or a microtask made in that store by the flow's code (unmarked in
	 * {@link OUTSIDE_JOBS}), and still runs the function it was made with. The flow chose to have Node run the bound
	 * function then, as it would call it itself. A module that binds a resource of the flow and hands that to Node from
	 * its own flow, or from inside the flow it entered by itself, makes the job elsewhere or marked.
	 * @param {object} resource - The async resource whose scope is running.
	 * @param {object} store - The flow running now.
	 * @returns {boolean} Whether the flow handed the job to Node.
	 * @private
	 */
	#flowJobBelow(resource, store) {
		const stack = this.#jobStack;
		let index = stack.length - 1;
		if (index >= 0 && stack[index] === resource) index--;
		const job = index >= 0 ? stack[index] : undefined;
		if (job === null || typeof job !== "object" || WeakMapMethods.has(OUTSIDE_JOBS, job)) return false;
		if (PromiseFlow.of(job) === store) return true;
		if (WeakMapMethods.get(MADE_IN, job) !== store) return false;
		return runsMadeCallback(job);
	}

	/**
	 * A resource's callback starts: a marked one runs as the code that made it (see {@link AsyncContextManager#activeStore}).
	 * @param {object} resource - The resource whose callback starts (see {@link currentJobResource}).
	 * @returns {void}
	 * @private
	 */
	#jobStarts(resource) {
		if (resource === NO_JOB_RESOURCE) return;
		try {
			const view = WeakMapMethods.get(OUTSIDE_JOBS, resource);
			if (view !== undefined) listPush(this.#runningJobs, { resource, view });
		} catch {
			// Nothing to track: the callback is told by its frames.
		}
	}

	/**
	 * A resource's callback ends. Node calls `after` for every `before`, also when the callback threw and the error was
	 * handled, so the innermost marked job ends with its own `after`.
	 * @param {object} resource - The resource whose callback ends (see {@link currentJobResource}).
	 * @returns {void}
	 * @private
	 */
	#jobEnds(resource) {
		try {
			const jobs = this.#runningJobs;
			if (jobs[jobs.length - 1].resource === resource) ArrayMethods.pop(jobs);
		} catch {
			// Left as it is: the next `after` of that job takes it off.
		}
	}

	/**
	 * Put the rest of the code running now, and everything it hands Node to run later (a promise's `then()`, a timer, an
	 * `await`), outside the flow it entered by itself: a job it schedules runs with nothing of its own on the stack, the
	 * shape of a job the flow's own code handed Node, so it has to carry the stand-in store from where it was made. While
	 * `AsyncContextFrame` is off the store is put on the async resource running now, and taken back off it once this
	 * stretch of synchronous code ends, so the resource's owner running it again later runs in its own flow.
	 * @param {object} view - The stand-in store (see {@link AsyncContextManager#outsideView}).
	 * @returns {void}
	 * @private
	 */
	#adopt(view) {
		const restore = this.store.enterAdopted(view);
		if (restore !== null) this.#afterStretch(restore);
	}

	/**
	 * Run a function of slothlet's own once this stretch of synchronous code ends, before anything queued after it: as a
	 * promise's reaction. Node runs a `queueMicrotask()` callback through `AsyncResource.prototype.runInAsyncScope()`,
	 * which {@link wrapScopeEntry} covers: telling the entry would queue the next one, and so on without end.
	 * @param {function(): void} fn - The function.
	 * @returns {void}
	 * @private
	 */
	#afterStretch(fn) {
		// The promises made here are slothlet's: no code's job to tell (see {@link AsyncContextManager#jobMade}).
		const telling = this.#telling;
		this.#telling = true;
		try {
			nativeThen(Promises.resolve(), fn);
		} finally {
			this.#telling = telling;
		}
	}

	/**
	 * The run around an entry of a resource the host's own code made in the scope of a resource of a module's run, for code
	 * that entered it from a run a module opened: that run, as for a resource made outside every flow (see
	 * {@link AsyncContextManager#carriedIntoScope}). Only the file that made a resource keeps the run it was made in, and
	 * the host made this one. The host's own code keeps the host's answer. Undefined for any other resource.
	 * @param {object} store - The store in place in the scope.
	 * @returns {object|undefined} The ambient flow's store, or undefined.
	 * @private
	 */
	#carriedIntoHostMade(store) {
		if (this.#jobHook === null) return undefined;
		const resource = executionAsyncResource?.();
		if (resource === undefined || resource === null || typeof resource !== "object" || !WeakSetMethods.has(HOST_MADE, resource))
			return undefined;
		const instanceID = storeInstanceID(store[HOST_VIEW]?.flow ?? store);
		const ambient = this.#ambientScopeFlow(instanceID, undefined);
		if (ambient === undefined || this.#hostStart(instanceID) === true) return undefined;
		this.#adopt(ambient);
		return ambient;
	}

	/**
	 * The run that was ambient around a resource entry, for code in the scope of a resource made outside every flow (no
	 * store, or the instance's own): nothing of anyone's flow is in place there, so the code is no one's to keep, and
	 * it runs in the run its own entry was made from, as on the live runtime (#1524). Put in place as
	 * {@link AsyncContextManager#activeStore} does for a flow's resource, so what the scope's code hands Node stays in
	 * that run, after an `await` and in a timer of the scope's code too. Undefined outside an entry's extent and what
	 * its code schedules, and where no such run was ambient around the entry (see
	 * {@link AsyncContextManager#ambientScopeFlow}).
	 * @param {string|null} instanceID - The instance the store in place belongs to; null where no store is in place.
	 * @param {object|undefined} consulted - The store in place, if any.
	 * @returns {object|undefined} The ambient flow's store, or undefined.
	 * @private
	 */
	#carriedIntoScope(instanceID, consulted) {
		// The entry's token is in place for the entry's own extent and for everything its code schedules (a promise it
		// awaits, a timer it starts), and nowhere else: the scope's code keeps the run after an `await` and in its own
		// timers, as on the live runtime, while a later entry of the resource, or code the token never reached, reads
		// nothing of it.
		if (SCOPE_ENTRY_TOKEN_STORE === null || SCOPE_ENTRY_TOKEN_STORE.getStore() === undefined) return undefined;
		const ambient = this.#ambientScopeFlow(instanceID, consulted);
		if (ambient !== undefined) this.#adopt(ambient);
		return ambient;
	}

	/**
	 * The run that was ambient around a resource entry, for code that entered the resource's scope and is not the
	 * maker's own (see {@link AsyncContextManager#activeStore}): the store the entering code acted in when it called
	 * `runInAsyncScope()` (see {@link SCOPE_ENTRY_AMBIENT}), still a `run()` / `scope()` flow of the instance the
	 * consulted flow belongs to. The record is keyed to the entry's token (see {@link SCOPE_ENTRY_TOKEN_STORE}), so
	 * only the entry that made it — and what its code schedules — resolves it: a later entry of the same resource,
	 * with no run around it, reads nothing even while the earlier entry's run is still open. Undefined when this
	 * extent recorded no such store — no run around the entry, another instance's, or one that has settled since.
	 * @param {string|null} instanceID - The family the consulted flow belongs to; null for any instance's (no store in
	 *   place, see {@link AsyncContextManager#carriedIntoScope}).
	 * @param {object|undefined} consulted - The store in place in the scope, if any.
	 * @returns {object|undefined} The ambient flow's store, or undefined.
	 * @private
	 */
	#ambientScopeFlow(instanceID, consulted) {
		const token = SCOPE_ENTRY_TOKEN_STORE === null ? undefined : SCOPE_ENTRY_TOKEN_STORE.getStore();
		const ambient = tokenAmbient(token);
		if (ambient === undefined || ambient === null || typeof ambient !== "object") return undefined;
		// Only a `run()` / `scope()` flow carries in: the instance's own store does not, and neither does the view of
		// code that acted outside a flow it had put itself in, whatever code entered the resource from there.
		if (ambient.parentInstanceID === undefined || ambient[FLOW_OF] !== undefined) return undefined;
		if (instanceID !== null && storeInstanceID(ambient) !== instanceID) return undefined;
		// Only a run a module opened carries in: a host-opened run never does, whichever code entered the resource from
		// inside it (#1524, the flow-self contract). Read as the entry was made (see SCOPE_ENTRY_OPENER).
		const captured = WeakMapMethods.get(SCOPE_ENTRY_CAPTURED, token);
		const entry = captured === undefined ? token : captured;
		const opener = WeakMapMethods.has(SCOPE_ENTRY_OPENER, entry) ? WeakMapMethods.get(SCOPE_ENTRY_OPENER, entry) : this.runOpener(ambient);
		if (opener === null || opener === undefined) return undefined;
		// A token that came with the resource, not with the entry (see SCOPE_ENTRY_CAPTURED): the run is the one the
		// resource was made in, so the maker's code keeps it, while the run is open and after it has returned, as the
		// maker keeps a resource's pinned run, and anyone else's acts outside it. A resource another module's call made
		// in the scope holds that call's store, which was told already: the run is that call's, not the entry's code's.
		if (captured !== undefined) {
			if (consulted !== undefined && consulted !== ambient && this.#callInRun(consulted, ambient)) return undefined;
			return this.#toldAgainst(ambient);
		}
		// The run has settled since the entry (its store left the instances): the code runs as its own call outside it.
		if (!MapMethods.has(this.instances, ambient.instanceID)) return undefined;
		return ambient;
	}

	/**
	 * The code that opened the run a store is part of, while the run is open: the run's own caller identity for the
	 * run's store (the one registered under its id), the caller of the call for a call's store (a copy), the run the
	 * call was made inside. Null for a run the host opened.
	 * @param {object} store - A `run()` / `scope()` store or a call's store inside one.
	 * @returns {?object} The opener's wrapper, or null.
	 * @internal
	 */
	runOpener(store) {
		if (store === null || typeof store !== "object") return null;
		return (MapMethods.get(this.instances, store.instanceID) === store ? store.currentWrapper : store.callerWrapper) ?? null;
	}

	/**
	 * Whether a store is a module call's store made inside the run another store is part of: a copy of the run's store
	 * under the run's id, for a call of its own.
	 * @param {*} store - The store in place.
	 * @param {object} run - The run's store, or a store of one of its calls.
	 * @returns {boolean} True for such a store.
	 * @private
	 */
	#callInRun(store, run) {
		if (store === null || typeof store !== "object" || store.parentInstanceID === undefined) return false;
		return store.instanceID === run.instanceID && !!store.currentWrapper && store.currentWrapper !== run.currentWrapper;
	}

	/**
	 * The calls whose code keeps the flow a resource was made in, in the resource's scope: the module whose call (or
	 * load, or `run()` / `scope()`) made it, not the calls above it, as the live runtime pins it (#1524). None for a flow
	 * the host opened, whose own code is the host's. A resource the code of a module's leaf made inside another module's
	 * call (a callback the leaf handed the call) is that leaf's: the maker is the file whose code made it (see
	 * {@link AsyncContextManager#scopeRecord}).
	 * @param {object} store - The flow the resource was made in.
	 * @param {*} [resource] - The resource whose scope it is, when known.
	 * @returns {Array<object>} Their wrappers.
	 * @private
	 */
	#scopeOwnersOf(store, resource) {
		const made = this.#madeBy(store, resource);
		if (made !== null) return made.owners;
		return store.currentWrapper ? [store.currentWrapper] : [];
	}

	/**
	 * The store the host's own code acts in inside the scope of a resource made in a module's flow, when the host keeps
	 * that flow there (see {@link AsyncContextManager#hostKeepsScope}): the flow's context, with the host's standing and
	 * no module's call (see {@link AsyncContextManager#hostView}). The host's code counts as the host's in whatever store
	 * it runs (#1524): a resource of a module's run is entered by the host's code as the host, not as the code of the call
	 * the flow names, while the run is open as after it has returned. Undefined when the code running is not the host's
	 * (frames that say a module's code, the maker's included, keep the flow as told), or the flow is no module's.
	 * @param {object} store - The flow the resource was made in.
	 * @param {string} instanceID - The instance.
	 * @param {*} resource - The resource whose scope it is.
	 * @param {Iterable<object>} stack - The stack, as it was told a moment before.
	 * @returns {object|undefined} The host's store, or undefined.
	 * @private
	 */
	#hostInScope(store, instanceID, resource, stack) {
		if (!store.currentWrapper || !this.#hostKeepsScope(store, resource) || this.#hostStart(instanceID, stack) !== true) return undefined;
		// A job a module's code handed Node set the host's code off (a timer of the module's running a host emitter's
		// `emit()`): the module started it, so the flow stays the module's.
		const starter = this.#jobStarter();
		if (starter !== undefined) return starter;
		const view = this.#hostView(store, this.#madeBy(store, resource));
		// What the host's code hands Node in the scope (a timer, a listener's flow) stays the host's in the flow.
		this.#adopt(view);
		return view;
	}

	/**
	 * The store the host's code acts in where it is not the flow's (the scope of a resource another module's call made
	 * inside a module's run, #1524): none, as where nothing of anyone's is in place. A stand-in for that (see
	 * {@link HOST_OUTSIDE}) goes in place around what the host's code hands Node there (a timer, an immediate, a promise
	 * reaction), so that work runs outside every flow too, not in the flow the resource was made in.
	 * @param {string} instanceID - The instance.
	 * @returns {undefined} No store.
	 * @private
	 */
	#hostOutside(instanceID) {
		const base = MapMethods.get(this.instances, instanceID);
		if (base === undefined) return undefined;
		let view = WeakMapMethods.get(this.#hostOutsideViews, base);
		if (view === undefined || view.context !== base.context || view.instanceID !== base.instanceID) {
			view = pinnedStore(base);
			Objects.defineProperty(view, HOST_OUTSIDE, { __proto__: null, value: true });
			WeakMapMethods.set(this.#hostOutsideViews, base, view);
		}
		this.#adopt(view);
		return undefined;
	}

	/**
	 * Who started the code running now (see `hostCodeStart` in `handlers/frame-placement`): `true` for the host's own
	 * code, otherwise the leaf whose code called the host's code (null when none stands for it).
	 * @param {string} instanceID - The instance.
	 * @param {Iterable<object>|null} [stack=null] - The stack, when told a moment before (see `runningOutsideFlow`).
	 * @returns {true|{caller: object|null}} The answer.
	 * @private
	 */
	#hostStart(instanceID, stack = null) {
		this.#telling = true;
		try {
			return hostCodeStart(instanceID, stack);
		} finally {
			this.#telling = false;
		}
	}

	/**
	 * The host's stand-in for a module's flow (see {@link AsyncContextManager#hostInScope}): the flow's store, its
	 * context and keys, with no module's call in it and the host's standing (the trusted-root mark the instance's own
	 * store carries). Made once per flow (and maker, see {@link AsyncContextManager#madeBy}) and context. Code running in
	 * it later is told again against the flow (see {@link AsyncContextManager#inHostView}).
	 * @param {object} store - The module's flow.
	 * @param {?{owners: Array<object>, hostKeeps: boolean}} made - The resource's maker, when it is not the call the flow
	 *   names.
	 * @returns {object} The stand-in.
	 * @private
	 */
	#hostView(store, made) {
		const key = made ?? store;
		let view = WeakMapMethods.get(this.#hostViews, key);
		if (view !== undefined && view.context === store.context && view.instanceID === store.instanceID) return view;
		view = pinnedStore(store);
		view.currentWrapper = null;
		view.callerWrapper = null;
		view.currentCeiling = null;
		view.callerCeiling = null;
		view.record = null;
		if (Objects.hasOwn(view, "__authoritativeWrapper")) view.__authoritativeWrapper = null;
		if (Objects.hasOwn(view, "__authoritativeCeiling")) view.__authoritativeCeiling = null;
		Objects.defineProperty(view, trustedRootOwn.TRUSTED_ROOT, { __proto__: null, value: true, configurable: true });
		Objects.defineProperty(view, HOST_VIEW, {
			__proto__: null,
			value: Objects.freeze({ __proto__: null, flow: store, owners: made !== null ? made.owners : this.#scopeOwnersOf(store) })
		});
		WeakMapMethods.set(this.#hostViews, key, view);
		return view;
	}

	/**
	 * The store code acts in where the host's stand-in for a module's flow is in place (see
	 * {@link AsyncContextManager#hostView}): the stand-in for the host's own code, the flow for other code that keeps it
	 * there (the maker's, and code the host's or the maker's runs), and outside it, as the leaf it is, for anyone else's.
	 * @param {object} view - The stand-in.
	 * @param {{flow: object, owners: Array<object>}} hostOf - The flow and the code that keeps it.
	 * @returns {object|undefined} The store.
	 * @private
	 */
	#inHostView(view, hostOf) {
		const flow = hostOf.flow;
		const instanceID = storeInstanceID(flow);
		this.#telling = true;
		let answer;
		let host = false;
		try {
			// Told as in the resource's scope: the maker's code and the host's keep the flow, and so does code either runs.
			answer = runningOutsideFlow(instanceID, hostOf.owners, this.#making, true);
			// Of that, only the host's own code keeps the host's standing (see hostStart).
			if (answer !== null && !answer.outside) host = hostCodeRunning(instanceID, answer.stack);
		} finally {
			this.#telling = false;
		}
		if (answer === null) return view;
		if (answer.outside) return this.outsideView(flow, instanceID, answer.reader, true);
		if (host) return view;
		return answer.found ? flow : view;
	}

	/**
	 * Who made a resource whose maker is not the call its store names (see {@link AsyncContextManager#scopeRecord}), as
	 * recorded when it was made: the maker's leaf and whether the host's code keeps the run. Null for any other resource,
	 * or when the record is not for this store.
	 * @param {object} store - The flow the resource was made in.
	 * @param {*} resource - The resource.
	 * @returns {?{owners: Array<object>, hostKeeps: boolean}} The record.
	 * @private
	 */
	#madeBy(store, resource) {
		if (resource === undefined || resource === null || (typeof resource !== "object" && typeof resource !== "function")) return null;
		const record = WeakMapMethods.get(MADE_IN, resource);
		if (record === undefined || record === null || typeof record !== "object" || record[SCOPE] !== store) return null;
		return record.maker ?? null;
	}

	/**
	 * The record of an `AsyncResource` made in a flow (see {@link MADE_IN}): the store it was made in and, when the code
	 * that made it is a module's leaf other than the call the store names, that maker. A call one module's code made
	 * into another inside a run names the callee, but a callback the caller handed it runs the caller's code: the
	 * resource that code makes is the caller's file's, as everywhere a resource's code is told (#1524). Its scope is then
	 * kept for the maker's code, and the host's code keeps it as it keeps the run the maker's code runs in. Read off the
	 * frames as the resource is made, only for a store of a call made into another module inside a run.
	 * @param {object} store - The flow the resource is made in.
	 * @returns {object} The record.
	 * @private
	 */
	#scopeRecord(store) {
		const record = { __proto__: null, [SCOPE]: store };
		if (!store.parentInstanceID || !store.currentWrapper || hostKeepsMadeIn(store)) return record;
		let maker;
		this.#telling = true;
		try {
			maker = makingLeaf(storeInstanceID(store));
		} catch {
			// The stack could not be read: the resource is the call's, as its store names.
			maker = null;
		} finally {
			this.#telling = false;
		}
		const file = maker?.____slothletInternal?.filePath;
		if (!maker || maker === store.currentWrapper || file === store.currentWrapper.____slothletInternal?.filePath) return record;
		// The run the maker's code runs in, when its file's call opened it: the host keeps it as it keeps that run (see
		// hostKeepsMadeIn). Otherwise it is the call's, which the host does not keep.
		const hostKeeps = hostKeepsRunOf(MapMethods.get(this.instances, store.instanceID), file) ?? false;
		record.maker = Objects.freeze({ __proto__: null, owners: Objects.freeze([maker]), hostKeeps });
		return record;
	}

	/**
	 * Whether the host's code keeps the flow a resource was made in, in the resource's scope: it does unless the
	 * resource was made by a call one module's code made into another inside a run (#1524), which is that call's alone. A
	 * run a module's own code opened is the module's, whoever called it (see `hostKeepsMadeIn` in `helpers/flow-stores`).
	 * @param {object} store - The flow the resource was made in.
	 * @param {*} [resource] - The resource whose scope it is, when known (see {@link AsyncContextManager#madeBy}).
	 * @returns {boolean} False for a module call's store made by another module's code inside a run.
	 * @private
	 */
	#hostKeepsScope(store, resource) {
		const made = this.#madeBy(store, resource);
		return made !== null ? made.hostKeeps : hostKeepsMadeIn(store);
	}

	/**
	 * The store code acts in inside the scope of a resource that holds a run it was made in (see
	 * {@link AsyncContextManager#ambientScopeFlow}): the run, for the run's own code; outside it, as the leaf it is, for
	 * anyone else's.
	 * @param {object} flow - The run.
	 * @returns {object|undefined} The store.
	 * @private
	 */
	#toldAgainst(flow) {
		const instanceID = storeInstanceID(flow);
		this.#telling = true;
		let answer;
		try {
			answer = runningOutsideFlow(instanceID, this.#scopeOwnersOf(flow), this.#making, this.#hostKeepsScope(flow));
		} finally {
			this.#telling = false;
		}
		if (answer === null || !answer.outside) return flow;
		if (answer.host !== true) return this.outsideView(flow, instanceID, answer.reader, true);
		// The host's own code is the host's; host code a module's code called runs as the leaf whose code called it.
		const started = this.#hostStart(instanceID, answer.stack);
		if (started === true) return this.#hostOutside(instanceID);
		return this.outsideView(flow, instanceID, started.caller, true, true);
	}

	/**
	 * The stand-in for the module whose code handed Node the job running now: the innermost job Node itself began, below
	 * any resource scope entered since (a host listener's, which the job's `emit()` runs). That is the stand-in the job
	 * was made in (see {@link OUTSIDE_JOBS} and {@link VIEW_JOBS}); for a job of a module's flow whose callback entered a
	 * scope, one for the call the flow names. A scope alone names no job: anyone holding the resource can enter it.
	 * Undefined for a job of the host's own, and where no job runs.
	 * @returns {object|undefined} The stand-in, or undefined.
	 * @private
	 */
	#jobStarter() {
		const stack = this.#jobStack;
		let entered = false;
		for (let index = stack.length - 1; index >= 0; index--) {
			const job = stack[index];
			if (job === null || typeof job !== "object") continue;
			if (isScopeResource(job)) {
				entered = true;
				continue;
			}
			if (WeakMapMethods.has(HOST_JOBS, job)) return undefined;
			const view = WeakMapMethods.get(OUTSIDE_JOBS, job) ?? WeakMapMethods.get(VIEW_JOBS, job);
			if (view !== undefined) return view;
			if (!entered) return undefined;
			const made = PromiseFlow.of(job) ?? WeakMapMethods.get(MADE_IN, job);
			if (made === undefined || made === null || typeof made !== "object" || !made.currentWrapper) return undefined;
			const instanceID = storeInstanceID(made);
			const base = MapMethods.get(this.instances, instanceID);
			return base === undefined ? undefined : this.outsideView(base, instanceID, made.currentWrapper, false, true);
		}
		return undefined;
	}

	/**
	 * Mark a resource made while a stand-in store is in place (see {@link VIEW_JOBS}), unless the host's own code made it.
	 * @param {object} resource - The resource.
	 * @param {object} view - The stand-in store.
	 * @returns {void}
	 * @private
	 */
	#markViewJob(resource, view) {
		const flow = view[FLOW_OF];
		if (flow === undefined || flow === null || typeof flow !== "object" || isScopeResource(resource)) return;
		// The host's own code made it: its job is the host's, unless the host's code runs as a leaf's here (host code that leaf's
		// code started, see HOST_CALLED), whose later work that leaf started too.
		if (view[HOST_CALLED] === true || this.#hostStart(storeInstanceID(flow)) !== true) WeakMapMethods.set(VIEW_JOBS, resource, view);
	}

	/**
	 * The store the host's code acts in where no store is in place but the job running is not the host's: a job a module's
	 * code handed Node from the scope of a resource that holds no store (see {@link AsyncContextManager#markScopeJob}), or
	 * such a scope entered from a job of a module's flow (a timer of a module's that runs a host listener's bound
	 * `emit()`). Code runs as the host only where the host started it, so the host's function runs there as far as that
	 * module may, in a stand-in for it. Undefined (no store, as before) for any other code: host code a module's code calls
	 * is told by its frames where its access is checked (see `hostRunDefiner` in `handlers/unified-wrapper/rules`).
	 * @returns {object|undefined} The stand-in, or undefined.
	 * @private
	 */
	#withoutStore() {
		if (this.#jobStack.length === 0) return undefined;
		const view = this.#jobStarter();
		// Only the host's code with nothing of a module's calling it: the job started it.
		return view !== undefined && this.#hostStart(storeInstanceID(view)) === true ? view : undefined;
	}

	/**
	 * Mark a resource made inside the scope of a resource that holds no store (see
	 * {@link AsyncContextManager#withoutStore}) by a module's code, or by host code such code called: its callback runs as
	 * that leaf (see {@link OUTSIDE_JOBS}). Nothing is marked for the host's own code.
	 * @param {object} resource - The resource.
	 * @returns {void}
	 * @private
	 */
	#markScopeJob(resource, type) {
		// Only an instance with permissions on has an identity to refuse a stand-in's code (and the stack reads below cost more
		// than the promise they are for).
		if (this.#permissionInstances === 0) return;
		const scope = executionAsyncResource?.();
		// Node's own resource for a `queueMicrotask()` callback is no scope any code holds.
		if (scope === resource || AsyncResource === null || WeakSetMethods.has(MICROTASKS, scope) || !inheritsFrom(scope, AsyncResource))
			return;
		if (isScopeResource(resource)) return;
		// Code that runs because a module entered a scope was started by that module, whatever it calls: told where the scope
		// was entered, with no stack read (see pushScopeEntry).
		const entries = this.#scopeEntries;
		const entry = entries.length !== 0 && entries[entries.length - 1].resource === scope ? entries[entries.length - 1] : null;
		if (entry !== null) {
			const ambient = entry.ambient;
			if (ambient !== undefined && ambient !== null && typeof ambient === "object") {
				if (ambient.currentWrapper || ambient[OUTSIDE_FLOW] === true) {
					if (entry.view === null) {
						const instanceID = storeInstanceID(ambient);
						const base = MapMethods.get(this.instances, instanceID);
						if (base !== undefined)
							entry.view =
								ambient[HOST_CALLED] === true || ambient[OUTSIDE_FLOW] === true
									? ambient
									: this.outsideView(base, instanceID, ambient.currentWrapper, false, true);
					}
					if (entry.view !== null && entry.view !== undefined) {
						WeakMapMethods.set(OUTSIDE_JOBS, resource, entry.view);
						this.#jobsMarked = true;
						return;
					}
				}
			}
			// The host entered the scope: a promise it makes there is the host's, unless a job a module started runs (told below).
			if (type === "PROMISE" && this.#jobStarter() === undefined) return;
		}
		// Nothing of an instance's or a package's on the stack: the host's own code made it, and its job is the host's.
		if (onlyHostCode(this.#markScopeJob)) {
			// What it hands Node is still a job's the code that started the job it runs in started (a host listener a module's
			// timer fires).
			const starter = this.#jobStack.length === 0 ? undefined : this.#jobStarter();
			if (starter !== undefined) {
				WeakMapMethods.set(OUTSIDE_JOBS, resource, starter);
				this.#jobsMarked = true;
			}
			return;
		}
		this.#telling = true;
		try {
			for (let ofIndex = 0, ofList = mapEntriesToArray(this.instances); ofIndex < ofList.length; ofIndex++) {
				const instanceID = ofList[ofIndex][0];
				const base = ofList[ofIndex][1];
				const leaf = makingLeaf(instanceID);
				let view = null;
				if (leaf !== null) view = this.outsideView(base, instanceID, leaf, false, false);
				else {
					const started = hostCodeStart(instanceID);
					if (started !== true) {
						if (started.caller !== null) view = this.outsideView(base, instanceID, started.caller, false, true);
					} else {
						// The host's own code, in a scope a module's job entered (a host listener a module's timer fires): what it
						// hands Node is that module's too, as the job it runs in is.
						const starter = this.#jobStarter();
						if (starter !== undefined && storeInstanceID(starter) === instanceID) view = starter;
					}
				}
				if (view !== null && view !== undefined) {
					WeakMapMethods.set(OUTSIDE_JOBS, resource, view);
					this.#jobsMarked = true;
					return;
				}
			}
		} finally {
			this.#telling = false;
		}
	}

	/**
	 * The store code acts in inside a job of a resource the host's own code made in a module's flow (see
	 * {@link HOST_JOBS}): no store where the host's code acted outside every flow there, the host's stand-in for the flow
	 * otherwise, told again against the flow (see {@link AsyncContextManager#inHostView}).
	 * @param {object} view - The stand-in the host's code acted in.
	 * @returns {object|undefined} The store.
	 * @private
	 */
	#inHostJob(view) {
		this.#adopt(view);
		if (view[HOST_OUTSIDE] === true) return undefined;
		return this.#inHostView(view, view[HOST_VIEW]);
	}

	/**
	 * The store code acts in where code that entered a flow by itself put a stand-in store (see
	 * {@link AsyncContextManager#activeStore}): told by the frames against the flow it stands outside of. Code of anyone else's
	 * stays outside, as the leaf it is; the flow's own code (the host's code the module's code calls, a resource of the
	 * flow's its owner runs again in the same stretch) acts in the flow; and code with nothing of anyone's on the stack (a
	 * job the module's code handed Node, an api node called by Node) stays in the stand-in.
	 * @param {object} view - The stand-in store.
	 * @param {object} flow - The flow it stands outside of.
	 * @returns {object|undefined} The store.
	 * @private
	 */
	#stillOutside(view, flow) {
		const instanceID = storeInstanceID(flow);
		const told = view[SCOPE_VIEW];
		const scoped = told !== undefined;
		// The maker recorded for the resource the stand-in was made in, when it is not the call the flow names.
		const made = told !== undefined && told !== true ? told : null;
		this.#telling = true;
		let answer;
		try {
			// A stand-in of a resource's scope is told against the maker's code alone, as it was first told (#1524).
			answer = scoped
				? runningOutsideFlow(
						instanceID,
						made !== null ? made.owners : this.#scopeOwnersOf(flow),
						false,
						made !== null ? made.hostKeeps : this.#hostKeepsScope(flow)
					)
				: runningOutsideFlow(instanceID, this.#ownersOf(flow));
		} finally {
			this.#telling = false;
		}
		if (answer === null) return view;
		let reader = answer.outside ? answer.reader : null;
		let called = false;
		if (answer.outside && answer.host === true) {
			// The host's own code is the host's. Host code a module's code called runs as the leaf whose code called it, and
			// so does what it runs after its own `await` in the stand-in it was told in: the frames show the host's code
			// alone there, with nothing of the leaf's any more.
			const started = this.#hostStart(instanceID, answer.stack);
			// A job the code the stand-in stands for handed Node (a timer, an immediate, a microtask, a promise's reaction,
			// an `await` of host code it called) stays in the stand-in: the host's function it runs was started by that
			// code. Anything else of the host's own is the host's: a resource or a snapshot made there that the host's code
			// enters later included.
			if (started === true) {
				const starter = this.#jobStarter();
				if (starter === undefined) return this.#hostOutside(instanceID);
				return starter.currentWrapper === view.currentWrapper ? view : starter;
			}
			reader = started.caller;
			called = true;
		}
		if (answer.outside)
			return reader === view.currentWrapper && (view[HOST_CALLED] === true) === called
				? view
				: this.outsideView(flow, instanceID, reader, scoped ? told : false, called);
		return answer.found ? flow : view;
	}

	/**
	 * The calls a flow belongs to: the call its store names, the calls above it, and the call that made it.
	 * @param {object} store - The flow's store.
	 * @returns {Array<object>} Their wrappers.
	 * @private
	 */
	#ownersOf(store) {
		const owners = [];
		const add = (wrapper) => {
			if (wrapper && !ArrayMethods.includes(owners, wrapper)) listPush(owners, wrapper);
		};
		add(store.currentWrapper);
		add(store.callerWrapper);
		for (let record = store.record, depth = 0; record && depth < 64; record = record.parent, depth++) add(record.wrapper);
		return owners;
	}

	/**
	 * The store code that entered a flow by itself acts in: the instance's own, as the leaf the code is, with no call
	 * above it. Where no single leaf stands for the code, no one's: its accesses are refused.
	 * @param {object} store - The flow's store.
	 * @param {string} instanceID - The instance.
	 * @param {object|null} reader - The leaf.
	 * @param {boolean|object} [scoped=false] - Whether the code was told in a resource's scope (see {@link SCOPE_VIEW}):
	 *   true, or the maker recorded for the resource when it is not the call the flow names (see
	 *   {@link AsyncContextManager#madeBy}), which the stand-in is told against again.
	 * @param {boolean} [called=false] - Whether the code is the host's, which the leaf's code called (see
	 *   {@link HOST_CALLED}).
	 * @returns {object|undefined} The stand-in; undefined when the instance has no store.
	 * @internal
	 */
	outsideView(store, instanceID, reader, scoped = false, called = false) {
		const base = MapMethods.get(this.instances, instanceID);
		if (!base) return undefined;
		const made = scoped !== false && scoped !== true && scoped !== null && typeof scoped === "object" ? scoped : null;
		const cache = made !== null ? this.#madeViews : scoped ? this.#scopeViews : this.#outsideViews;
		const key = made !== null ? made : store;
		let views = WeakMapMethods.get(cache, key);
		if (!views) {
			views = new Map();
			WeakMapMethods.set(cache, key, views);
		}
		// The stand-ins for the host's code a leaf's code called are kept apart from the leaf's own.
		if (called) {
			let calledViews = MapMethods.get(views, HOST_CALLED);
			if (!calledViews) {
				calledViews = new Map();
				MapMethods.set(views, HOST_CALLED, calledViews);
			}
			views = calledViews;
		}
		let view = MapMethods.get(views, reader);
		if (view === undefined || view.instanceID !== base.instanceID || view.context !== base.context) {
			view = {
				...base,
				currentWrapper: reader,
				callerWrapper: null,
				currentCeiling: null,
				callerCeiling: null,
				record: reader ? { wrapper: reader, parent: null, flagged: false, ceiling: null } : null
			};
			if (!reader) Objects.defineProperty(view, OUTSIDE_FLOW, { __proto__: null, value: true });
			Objects.defineProperty(view, FLOW_OF, { __proto__: null, value: store });
			if (scoped) Objects.defineProperty(view, SCOPE_VIEW, { __proto__: null, value: made ?? true });
			if (called) Objects.defineProperty(view, HOST_CALLED, { __proto__: null, value: true });
			MapMethods.set(views, reader, view);
		}
		return view;
	}

	/**
	 * The manager's `AsyncLocalStorage` (sealed, see {@link SealedStorage}): the store once it has been made, a stand-in before that which answers that no
	 * store is active and makes the store when one is run (see {@link AsyncContextManager#openStore}). Null in a browser.
	 * @type {SealedStorage|DormantStore|null}
	 * @public
	 */
	get als() {
		return this.store ?? this.dormant;
	}

	/**
	 * Make the manager's `AsyncLocalStorage`, once: called when an instance selects the async runtime, before any of its
	 * files load. The scripts of Node's own that run a store's callback are sampled first (see `sampleStoreScripts` in
	 * `handlers/frame-placement`), so they are known before slothlet's store runs anything.
	 * @returns {SealedStorage|null} The store; null in a browser.
	 * @internal
	 */
	openStore() {
		if (this.store === null && AsyncLocalStorage) {
			sampleStoreScripts();
			this.store = new SealedStorage();
			this.#witness = new SealedStorage();
			setReactionObserver(this.#reactionObserver());
		}
		return this.store;
	}

	/**
	 * The observer the promise seam (`helpers/promise-context`, `setReactionObserver`) calls on every
	 * external reaction, which marks the executing call's record kept (see
	 * {@link AsyncContextManager#liveCeiling}): a
	 * call whose OWN code kept a promise during its call carries its ceiling past its return, because
	 * the flow it started is carried in on the promise it kept, not on its store alone (#2195).
	 *
	 * Gated first on the O(1) answers — no call in flight anywhere, or no instance with permissions
	 * on this manager holds, means no kept mark can ever be read. Then it reads the executing flow's
	 * call record and asks the frames who registered the reaction (see
	 * {@link runtime_reactionRegistrar}): the first frame past the seam decides — a frame of
	 * slothlet's own is the machinery's (the call's wrapping and derivations, not the call's own
	 * code), a frame of the instance's names the registrar's code, and the host's or a package's is no
	 * one's. Only the call's own code marks the record — code the call handed out reacting inside its
	 * flow is its definer's, so a detached hand-off that registers no reaction of its own (`void
	 * f()`) is not marked, and the IIFE's await that is the started call's code is not the started
	 * call's.
	 * @returns {Function} The observer.
	 * @private
	 */
	#reactionObserver() {
		const manager = this;
		return function observeReaction() {
			if (CALLS_IN_FLIGHT_COUNT === 0 || manager.permissionInstances === 0) return;
			const als = manager.als;
			const store = als === null ? undefined : als.getStore();
			if (!store) return;
			const record = manager.#recordOf(store);
			if (!record || record.kept === true) return;
			const file = record.wrapper?.____slothletInternal?.filePath;
			if (!file) return;
			const registrar = runtime_reactionRegistrar(store.instanceID);
			if (registrar.frameworkPassed || !registrar.definer) return;
			const definerFile = registrar.definer.____slothletInternal?.filePath;
			if (definerFile && toComparablePath(definerFile) === toComparablePath(file)) record.kept = true;
		};
	}

	/**
	 * Whether a flow a call starts carries that call however long it runs: an async function a module started and let
	 * go of runs in the store of the call that started it.
	 * @type {boolean}
	 * @internal
	 */
	get carriesFlowCaller() {
		return true;
	}

	/**
	 * Register the EventEmitter context checker
	 * Must be called AFTER EventEmitter patching is enabled
	 * @public
	 */
	registerEventEmitterContextChecker() {
		setApiContextChecker(() => {
			const store = this.als.getStore();
			return store && store.instanceID ? true : false;
		});
		const manager = this;
		setListenerFlow({
			__proto__: null,
			// The store the registering code acts in, told as any access there is: the flow for the flow's own code, and
			// for a module's code that entered the flow by itself the stand-in it acts in outside the flow, which its
			// listener then runs in too, whoever emits.
			capture() {
				if (manager.store === null) return undefined;
				const store = manager.store.getStore();
				if (store === undefined) return undefined;
				// The load pin (#2043): registered by a file's evaluation running in another load's flow.
				const pin = manager.loadPin(store);
				if (pin !== undefined) return pin;
				// A load's own store, while its file loads (#1175): what the file's top level registers is the load's,
				// the load that is evaluating the file, whoever else's load is pending with it. isFlow answers false
				// here (the file's node does not exist yet), and the registration is the load's all the same.
				if (store.moduleLoad) return manager.activeStore();
				if (store[FLOW_OF] === undefined && !isFlow(store)) return undefined;
				return manager.activeStore();
			},
			// Entered by slothlet, the listener and what it calls are the flow's code (see activeStore). A load's
			// store enters through the load's record, so the listener runs as the file's module the load evaluated
			// it for (#1175), never as whoever emits.
			run(store, fn, thisArg, args) {
				if (store.moduleLoad)
					return manager.runInContext(
						store.instanceID,
						fn,
						thisArg,
						args,
						store.currentWrapper,
						false,
						false,
						null,
						null,
						false,
						false,
						true,
						store.moduleLoad.record(),
						store.moduleLoad
					);
				// Entered through the call's own frame: the frames past it are the code that emitted, not the listener's flow, so the
				// walk that tells who runs stops here instead of reading on into the emitter's callers.
				return store.currentWrapper
					? manager.store.run(store, enterCall, store.currentWrapper, fn, thisArg, args)
					: manager.store.run(store, Reflect.apply, fn, thisArg, args);
			}
		});
	}

	/**
	 * Initialize context for a new instance
	 * @param {string} instanceID - Unique instance identifier
	 * @param {Object} config - Instance configuration
	 * @param {import("#helpers/clock").Clock} [clock] - The instance's clock, which stamps the store.
	 * @returns {Object} Created context store
	 * @public
	 */
	initialize(instanceID, config = {}, clock = DEFAULT_CLOCK) {
		if (MapMethods.has(this.instances, instanceID)) {
			throw new SlothletError("CONTEXT_ALREADY_EXISTS", { instance: instanceID });
		}

		// The manager is the process's: the store holds the instance and its api weakly, and goes once an instance dropped
		// without shutting down is collected (see holdInstanceWeakly).
		const store = holdInstanceWeakly(
			{
				instanceID,
				self: {},
				context: {},
				config: { ...config },
				createdAt: clock.now()
			},
			() => {
				if (MapMethods.get(this.instances, instanceID) === store) this.cleanup(instanceID);
			}
		);
		MapMethods.set(this.instances, instanceID, store);
		// Told apart from instances with permissions off, which have no identity to refuse (see markScopeJob).
		const permissions = config?.permissions;
		if (
			permissions &&
			(permissions.mode === undefined || permissions.mode === true || permissions.mode === "on" || permissions.mode === "strict")
		) {
			this.countPermissions(instanceID);
		}
		// In every permission mode the jobs code that entered a flow by itself makes there are told apart for as long as
		// the instance lives (see holdJobHook): a `run()` / `scope()` is isolated whether permissions are on or not.
		this.holdJobHook();
		return store;
	}

	/**
	 * Count an instance as one with permissions on (see {@link AsyncContextManager#markScopeJob}): at its start with them
	 * on, and when they are switched on later. Counted once; a later switch off does not count it down (a run's copy or a
	 * later switch back may still need it, and the cost of leaving it counted is a slower path), only its shutdown does.
	 * @param {string} instanceID - The instance.
	 * @returns {void}
	 * @internal
	 */
	countPermissions(instanceID) {
		const store = MapMethods.get(this.instances, instanceID);
		if (store === undefined || store.__countsPermissions === true) return;
		store.__countsPermissions = true;
		this.#permissionInstances++;
	}

	/**
	 * Run function with instance context active
	 * @param {string} instanceID - Instance to run in context of
	 * @param {Function} fn - Function to execute
	 * @param {*} thisArg - this binding for function
	 * @param {Array} args - Arguments to pass to function
	 * @param {Object} [currentWrapper] - Current wrapper being executed (for metadata.self())
	 * @param {boolean} [rawErrors=false] - When `true`, let a non-SlothletError thrown by
	 *   `fn` propagate unchanged instead of wrapping it as `CONTEXT_EXECUTION_FAILED`. Used
	 *   for framework callbacks (`pin`, pinned hooks) where the caller expects the
	 *   original error type/code/status.
	 * @param {boolean} [asHost=false] - When `true`, run `fn` with **no module caller**: both
	 *   `currentWrapper` and `callerWrapper` are cleared for the execution, so `fn` runs as the host
	 *   (`metadata.caller()` returns null inside it). `currentWrapper` is ignored. Used by
	 *   `pin.caller()` when the pinned caller is the host.
	 * @param {object|null} [ceiling=null] - For an identity pinned from a caller-supplied-code read (#597): the
	 *   call that code ran inside, which has to allow everything `currentWrapper` does here as well.
	 * @param {{store: object|null, identity: object}|null} [resolved=null] - The caller identity already resolved
	 *   on the store the call enters (by the permission gate), taken as the call's caller instead of reading it
	 *   again. Ignored for another store.
	 * @param {boolean} [attribute=false] - When `true`, a function or iterator `fn` returns (or resolves to) is handed back
	 *   set up to run as `currentWrapper`'s module, whoever runs it (#597). Set for a leaf's own call.
	 * @param {boolean} [madeCode=false] - When `true`, `fn` is code a module made and handed out, run as that module
	 *   (#597): the call is always checked for code another module made running inside it.
	 * @returns {*} Result of function execution
	 * @public
	 */
	runInContext(
		instanceID,
		fn,
		thisArg,
		args,
		currentWrapper,
		rawErrors = false,
		asHost = false,
		ceiling = null,
		resolved = null,
		attribute = false,
		madeCode = false,
		// The live runtime's follow flag, taken for signature parity; the async run always carries the flow.
		___follow = true,
		load = null,
		loading = null
	) {
		// Check if we're already in an active ALS context
		const activeStore = this.activeStore();
		let baseStore;

		// CHILD INSTANCE APPROACH: Check if active store is this instance OR a child of this instance
		const isActiveOurInstance = activeStore && storeInstanceID(activeStore) === instanceID;

		if (isActiveOurInstance) {
			// Already in context for this instance (base or child) - use active store to preserve modifications
			baseStore = activeStore;
		} else {
			// Not in context or different instance - get base store
			baseStore = MapMethods.get(this.instances, instanceID);
			if (!baseStore) {
				throw new SlothletError("CONTEXT_NOT_FOUND", {
					instance: instanceID,
					instances: mapKeysToArray(this.instances)
				});
			}
		}

		// Create a new store with currentWrapper for this execution. The call record (#597) is set explicitly
		// on every path: spreading the base store must never leave a nested call holding its parent's.
		const executionStore = { ...baseStore };
		executionStore.record = this.#recordOf(baseStore);
		// The call whose own code receives what this call returns, when that call was handed code (ID-D6).
		let receiver = null;
		// The code a module caller handed this call, as it holds it: what of it comes back is its own value (#1026).
		let held = null;
		// The wrapper whose call counts as in flight (#2195), taken once: the entry lands exactly what it took
		// flight. A store spread from the base carries the ambient call's wrapper on it, and landing that one
		// would ground a live call's count — the entry took none.
		const flight = currentWrapper && !asHost ? currentWrapper : null;
		if (asHost) {
			// Pinned to "no module caller": the flow runs as the host, not as whichever module is ambient.
			executionStore.callerWrapper = null;
			executionStore.currentWrapper = null;
			executionStore.callerCeiling = null;
			executionStore.currentCeiling = null;
			executionStore.record = null;
			// Running as the host means enforcement must see a host-initiated flow. The marker is
			// non-enumerable (never spread onto a module's execution store), so apply it explicitly — the
			// same marker the instance's base store carries for a genuinely host-initiated call.
			Objects.defineProperty(executionStore, trustedRootOwn.TRUSTED_ROOT, { __proto__: null, value: true, configurable: true });
			Objects.defineProperty(executionStore, trustedRootOwn.HOST_PIN, { __proto__: null, value: true, configurable: true });
		} else if (currentWrapper) {
			const parent = executionStore.record;
			// The caller is the call executing in this flow — or, when that call was handed code and the code is
			// what is calling, the call that supplied it, with the executing call as its ceiling (#597). An
			// unflagged call never reads the stack.
			if (parent && resolvesSupplier(parent)) {
				const identity = resolved?.identity && resolved.store === baseStore ? resolved.identity : this.#identityOf(baseStore);
				executionStore.callerWrapper = identity.currentWrapper;
				executionStore.callerCeiling = identity.ceiling ?? null;
				receiver = ownReceiver(parent, identity);
			} else {
				executionStore.callerWrapper = baseStore.currentWrapper;
				executionStore.callerCeiling = parent ? (parent.ceiling ?? null) : (baseStore.currentCeiling ?? null);
			}
			executionStore.currentWrapper = currentWrapper;
			executionStore.currentCeiling = null;
			executionStore.record = {
				wrapper: currentWrapper,
				parent:
					parent ??
					(baseStore.currentWrapper
						? { wrapper: baseStore.currentWrapper, parent: null, flagged: false, ceiling: baseStore.currentCeiling ?? null }
						: null),
				flagged: madeCode || carriesCallerCode(thisArg, args, currentWrapper.____slothlet),
				ceiling,
				made: madeCode
			};
			if (executionStore.record.flagged && executionStore.callerWrapper && attribute && attributesResults(currentWrapper))
				held = callerHeldCode(args, currentWrapper.____slothlet);
		}
		// A callback a file registered while it loaded (#726): the load's own record, so its code is read as the
		// file's module with the code doing the access told by its frames — as the live runtime's pin enters it (#1175).
		if (load?.topLevel && load.wrapper === currentWrapper) {
			executionStore.record.topLevel = true;
			executionStore.record.file = load.file;
			executionStore.record.moduleID = load.moduleID;
			executionStore.record.parent = null;
			executionStore.record.loading = loading;
		}

		// A leaf's own call hands back what its module made as that module's (#597), to a caller known to be the host
		// or a module (#667).
		const callerIsHost = !executionStore.callerWrapper;
		const attributed =
			attribute && currentWrapper && !asHost && attributesResults(currentWrapper)
				? (value) => attributeResult(currentWrapper, value, callerIsHost, executionStore.callerWrapper ?? null, receiver, held)
				: (value) => value;

		// Only wrap in als.run() if we're not already in the right context
		if (isActiveOurInstance) {
			// Already in correct context - use a child ALS context so currentWrapper/callerWrapper propagate correctly
			return this.als.run(executionStore, () => {
				// The call is in flight from here (#2195) and leaves it at its synchronous return, its returned
				// promise's settle, or the throw it makes.
				const land = landedOnce(flight);
				callTakesFlight(flight);
				try {
					const result =
						currentWrapper && !asHost ? enterCall(currentWrapper, fn, thisArg, args) : FunctionMethods.apply(fn, thisArg, args);
					// Wrap class instances to preserve context. For an async leaf the synchronous
					// return is a pending Promise (Promise is excluded from class-instance detection),
					// so wrap the RESOLVED value instead — otherwise an async leaf that returns a class
					// instance never gets context-preserving method wrapping (#328). The rejection
					// handler lands the call's flight and rethrows the reason, so async rejections
					// propagate untouched here, matching the leaf error contract pinned by
					// sync-leaf-error-propagation (#252).
					if (inheritsFrom(result, Promise) || IS_PROMISE(result)) {
						return ownDerive(
							result,
							(value) => {
								land();
								return this.#wrapClassInstanceResult(
									attributed(value),
									instanceID,
									executionStore.currentWrapper,
									callerIsHost,
									held,
									args,
									attribute
								);
							},
							(reason) => {
								land();
								throw reason;
							}
						);
					}
					land();
					return this.#wrapClassInstanceResult(
						attributed(result),
						instanceID,
						executionStore.currentWrapper,
						callerIsHost,
						held,
						args,
						attribute
					);
				} catch (error) {
					land();
					// Rethrow framework errors directly so they propagate with their original code.
					// rawErrors also opts out non-SlothletError throws so framework callbacks keep
					// their original error type/code/status.
					if (rawErrors || inheritsFrom(error, SlothletError)) throw error;
					throw new SlothletError(
						"CONTEXT_EXECUTION_FAILED",
						{
							instance: instanceID
						},
						{ cause: error }
					);
				}
			});
		}

		// Not in context or switching instance - create new ALS context
		return this.als.run(executionStore, () => {
			// The call is in flight from here (#2195) and leaves it at its synchronous return, its returned
			// promise's settle, or the throw it makes.
			const land = landedOnce(flight);
			callTakesFlight(flight);
			try {
				const result = currentWrapper && !asHost ? enterCall(currentWrapper, fn, thisArg, args) : FunctionMethods.apply(fn, thisArg, args);
				// Wrap class instances to preserve context. For an async leaf the synchronous
				// return is a pending Promise (Promise is excluded from class-instance detection),
				// so wrap the RESOLVED value instead — otherwise an async leaf that returns a class
				// instance never gets context-preserving method wrapping (#328). The rejection
				// handler lands the call's flight and rethrows the reason, so async rejections
				// propagate untouched here, matching the leaf error contract pinned by
				// sync-leaf-error-propagation (#252).
				if (inheritsFrom(result, Promise) || IS_PROMISE(result)) {
					return ownDerive(
						result,
						(value) => {
							land();
							return this.#wrapClassInstanceResult(
								attributed(value),
								instanceID,
								executionStore.currentWrapper,
								callerIsHost,
								held,
								args,
								attribute
							);
						},
						(reason) => {
							land();
							throw reason;
						}
					);
				}
				land();
				return this.#wrapClassInstanceResult(
					attributed(result),
					instanceID,
					executionStore.currentWrapper,
					callerIsHost,
					held,
					args,
					attribute
				);
			} catch (error) {
				land();
				// Rethrow framework errors directly so they propagate with their original code.
				// rawErrors also opts out non-SlothletError throws so framework callbacks keep
				// their original error type/code/status.
				if (rawErrors || inheritsFrom(error, SlothletError)) throw error;
				throw new SlothletError(
					"CONTEXT_EXECUTION_FAILED",
					{
						instance: instanceID
					},
					{ cause: error }
				);
			}
		});
	}

	/**
	 * Wrap a value in a context-preserving proxy when it is a class instance, else return it as-is.
	 * Shared by the synchronous and async (resolved-Promise) return paths of {@link runInContext}.
	 * A fresh per-call cache is correct here — cross-call idempotency is handled by the wrapper's own
	 * `SLOTHLET_CLASS_WRAPPED` sentinel, not this cache.
	 * @private
	 * @param {*} value - Resolved return value of the leaf.
	 * @param {string} instanceID - Instance whose context the value belongs to.
	 * @param {Object} [currentWrapper] - Wrapper of the creating module (caller identity for later self.* calls).
	 * @param {boolean} [callerIsHost=false] - Whether the host made the call (see {@link attributeResult}).
	 * @param {WeakSet<object>|null} [held=null] - What the caller handed the call, as it holds it (#1026); null when the
	 *   permission system did not compute it for the call.
	 * @param {ArrayLike<*>|null} [args=null] - The call's arguments, from which the caller-held set is read when `held`
	 *   is null (see {@link callerHeldCode}).
	 * @param {boolean} [attribute=false] - Whether the call's result is handed out as its module's: true for a leaf's
	 *   own call, whose result is decided above and below instead; false otherwise — a read (a getter's run), whose
	 *   receiver echo (#1448) is answered here, and the framework's callback runs too (the lifecycle-hook cascade in
	 *   routine-manager.mjs, pinned hooks, event subscribers), which arrive with the default.
	 * @returns {*} A context-preserving proxy for a class instance, otherwise `value` unchanged.
	 */
	#wrapClassInstanceResult(value, instanceID, currentWrapper, callerIsHost = false, held = null, args = null, attribute = false) {
		// A prototype of a module's class is no instance (#667): the host is handed the object itself, as the live runtime
		// hands it, its handle included; a module gets it as it was handed on, the object itself or its handle.
		if (currentWrapper && value !== null && typeof value === "object" && isHostPrototype(currentWrapper, value))
			return callerIsHost ? attributeResult(currentWrapper, value, callerIsHost) : value;
		if (isHandedOut(value)) return value;
		if (runtime_isClassInstance(value)) {
			// A class instance a module made runs as that module, as everything else it hands out does; one handed to
			// the module comes back as itself (#597).
			if (currentWrapper && handsOutAsModule(currentWrapper)) return attributeResult(currentWrapper, value, callerIsHost);
			// What the caller handed the call and gets back is its value as it handed it (#1026): the caller already holds
			// it, so handing back a second wrapper of it would break plain JavaScript's identity (#1121). The caller-held
			// set is known when the permission system computed it for the call; with the system off the call's arguments
			// are the caller's own values, so they are read here, once, on the path that would otherwise wrap.
			const callers = held ?? callerHeldCode(args, currentWrapper?.____slothlet ?? null);
			if (callers !== null) {
				if (WeakSetMethods.has(callers, value)) return value;
				// A context wrapper (#328) the caller handed in reaches the class's own module as the instance behind it (see
				// `___ownInstances`), so what the call returns of that instance is the wrapper the caller holds, as handing
				// the wrapper over and getting it back would (#1121).
				const asHanded = args === null || typeof args !== "object" ? null : handedCallArguments(args);
				if (asHanded !== null) {
					for (let index = 0, count = asHanded.length ?? 0; index < count; index++) {
						const form = asHanded[index];
						if (form === null || typeof form !== "object") continue;
						const behind = runtime_unwrapClassInstance(form);
						if (behind !== form && behind === value) return form;
					}
				}
			}
			// A class instance a node holds, handed back by its own getter as its receiver (#625): it comes back as the
			// node, whose own rules decide every access through it, so the reader's identity with the node holds as it
			// does in the live runtime and as plain JavaScript answers it (#1448). A method's result is no read's: the
			// live runtime hands it back as the instance itself with the permission system off, so its private fields
			// survive (#597, #625), and the async runtime hands it as it handed it before (#328). An instance the module
			// made is its own to hand out (#328) and is wrapped below.
			if (currentWrapper && !attribute) {
				// No `callerIsHost` here: this is a read's handback, and a read answers its receiver — the node read on
				// the node, the run's view read through a run's `self` — so the echo's run gate takes no answer from it.
				const echoed = currentWrapper.___instanceEchoNode(value);
				if (echoed !== undefined) return echoed;
			}
			// Otherwise 3.23.0's context wrapper (#328): each method runs as its creator, under the caller running it as its
			// ceiling, so it grants nothing (#726).
			const instanceCache = new WeakMap();
			return runtime_wrapClassInstance(value, this, instanceID, instanceCache, currentWrapper);
		}
		return value;
	}

	/**
	 * Capture the executing async flow's slothlet store so it can be re-entered later.
	 *
	 * Used by around hooks: a pinned around handler runs as the module that registered it, but the
	 * rest of the pipeline its `next()` runs belongs to the intercepted call, whose target must see
	 * that call's own caller.
	 *
	 * @returns {{store: object|undefined}} Snapshot for {@link AsyncContextManager#runInFlow}.
	 * @public
	 */
	captureFlow() {
		const store = this.activeStore();
		const record = store ? this.#recordOf(store) : null;
		if (!record?.flagged) return { store };
		// Resolved now, while the code that is running is on the stack: re-entered later from another stack,
		// the supplier of the code (#597) could no longer be told apart, so the flow keeps the answer.
		const identity = this.#identityOf(store);
		const ceiling = identity.ceiling ?? null;
		return {
			store: {
				...store,
				currentWrapper: identity.currentWrapper,
				currentCeiling: ceiling,
				record: { wrapper: identity.currentWrapper, parent: record.parent, flagged: false, ceiling }
			}
		};
	}

	/**
	 * Run a callback with a flow captured by {@link AsyncContextManager#captureFlow} active. Only
	 * slothlet's own AsyncLocalStorage is switched — any other async context (an application's own
	 * `AsyncLocalStorage.run()` scope around `next()`) stays exactly as it is.
	 *
	 * @param {{store: object|undefined}} flow - Captured flow.
	 * @param {function(): *} fn - Callback to run.
	 * @returns {*} The callback's return value.
	 * @public
	 */
	runInFlow(flow, fn) {
		return this.als.run(flow.store, fn);
	}

	/**
	 * Run `fn` as a given module identity, unmarked (#597): the identity a slothlet function was read under, which it
	 * keeps whoever ends up calling it. Built on the store executing now (or the instance's base store), so the call
	 * keeps that flow's context; the identity is the one given, with the call it is made from as its parent.
	 *
	 * @param {string} instanceID - Instance to run against.
	 * @param {{currentWrapper: object, ceiling?: object|ReadonlyArray<object>|null, callerWrapper?: object|null, callerCeiling?: object|ReadonlyArray<object>|null}} identity - Who runs.
	 * @param {function(): *} fn - What to run.
	 * @returns {*} What `fn` returned.
	 * @throws {SlothletError} CONTEXT_NOT_FOUND when the instance has no store.
	 * @internal
	 */
	runAsIdentity(instanceID, identity, fn) {
		const active = this.activeStore();
		const base = active && storeInstanceID(active) === instanceID ? active : MapMethods.get(this.instances, instanceID);
		if (!base) {
			throw new SlothletError("CONTEXT_NOT_FOUND", { instance: instanceID, instances: mapKeysToArray(this.instances) });
		}
		const ceiling = identity.ceiling ?? null;
		const parent =
			this.#recordOf(base) ??
			(base.currentWrapper ? { wrapper: base.currentWrapper, parent: null, flagged: false, ceiling: base.currentCeiling ?? null } : null);
		const store = {
			...base,
			currentWrapper: identity.currentWrapper,
			callerWrapper: identity.callerWrapper ?? null,
			currentCeiling: ceiling,
			callerCeiling: identity.callerCeiling ?? null,
			record: { wrapper: identity.currentWrapper, parent, flagged: false, ceiling }
		};
		return this.als.run(store, fn);
	}

	/**
	 * Run `fn` in a run's store: its `self`, context and run, with the identity of the code making the call (#1277). A
	 * view of a run answers for that run, whichever run's code uses it, and the code it calls runs in the run's flow; what
	 * the caller is allowed to do is still the caller's, so the caller's identity stays.
	 *
	 * @param {string} instanceID - Instance to run against.
	 * @param {object} runStore - The run's store.
	 * @param {function(): *} fn - What to run.
	 * @param {function(): {wrapper: object, ceiling: object|null}|null} [told=null] - Who the caller is, read before the
	 *   run is entered and only where it is needed (#1979): the host outside any flow whose code the frames name as a
	 *   module's is that module, seeded as the caller, so a denied module's write or call through a view the run's
	 *   work is still pending in is refused the way it is inside the run. Null makes the caller the host.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runInRunStore(instanceID, runStore, fn, told = null) {
		const held = this.activeStore();
		// Code that entered the flow by itself (a resource it was handed) is told as outside it: nothing of the flow's is its,
		// so the view hands it no run. It stays who it is told to be now, as the leaf it is (or as no single leaf's): told
		// again once it is inside the view's call, its frames no longer say (#1277).
		if (held !== this.als.getStore() || held?.[FLOW_OF] !== undefined)
			return held === undefined ? fn() : this.als.run(pinnedStore(held), fn);
		const active = this.captureFlow().store;
		if (!active) {
			// The host outside any flow (top level, after an await, a timer): the view's run is its, as inside a call, and it
			// stays the host: no caller, trusted as a call made with no store is — unless the frames name the code making
			// this call as a module's, which is that module, read before the run is entered so its own rules hold what it
			// does through the view (#1979). The trust a call made with no store has is the host's alone.
			const seeded = told === null ? null : told();
			const own = {
				...runStore,
				currentWrapper: seeded?.wrapper ?? null,
				callerWrapper: null,
				currentCeiling: seeded?.ceiling ?? null,
				callerCeiling: null,
				record: null
			};
			if (seeded === null) Objects.defineProperty(own, trustedRootOwn.TRUSTED_ROOT, { __proto__: null, value: true, configurable: true });
			return this.als.run(own, fn);
		}
		if (active === runStore || storeInstanceID(active) === undefined) return fn();
		const store = {
			...active,
			...runStore,
			currentWrapper: active.currentWrapper,
			callerWrapper: active.callerWrapper,
			currentCeiling: active.currentCeiling,
			callerCeiling: active.callerCeiling,
			record: active.record
		};
		// The caller's trust is its own: the marker is non-enumerable, so a spread does not carry it.
		if (held?.[trustedRootOwn.TRUSTED_ROOT] === true)
			Objects.defineProperty(store, trustedRootOwn.TRUSTED_ROOT, { __proto__: null, value: true, configurable: true });
		return this.als.run(store, fn);
	}

	/**
	 * Run `fn` attributed to no module (#597): inside a module's call, the flow keeps its context but no module is
	 * executing and it is not the host's, so a permission check made from it fails closed. Outside any module's call
	 * `fn` runs as it is. Used where slothlet runs code that is no caller's — a module being built at a module's
	 * request.
	 *
	 * @param {string} instanceID - Instance to run against.
	 * @param {function(): *} fn - What to run.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runUnattributed(instanceID, fn) {
		const active = this.activeStore();
		if (!active || storeInstanceID(active) !== instanceID) return fn();
		if (!active.currentWrapper && !active.record) return fn();
		const store = {
			...active,
			currentWrapper: null,
			callerWrapper: null,
			currentCeiling: null,
			callerCeiling: null,
			record: null
		};
		return this.als.run(store, fn);
	}

	/**
	 * Run the load of a module file inside a store that names the file's module (#726), so what the file starts while
	 * it loads (a timer, a listener, an async resource, an `AsyncLocalStorage.snapshot()`) carries the module as its
	 * caller when it runs later, instead of running in no store, where it would count as the host's. The module's node
	 * does not exist while the file loads and can change with a reload, so the store's identity is read from the load
	 * whenever it is asked for. While there is none the store has no `self`, and its code is refused as code no one
	 * accounts for.
	 *
	 * @param {{instanceID: function(): (string|null), wrapper: function(): (object|null), record: function(): (object|null)}} loading - The load (see createModuleLoad).
	 * @param {function(): *} fn - What loads the file.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runModuleLoad(loading, fn) {
		const base = MapMethods.get(this.instances, loading.instanceID());
		if (!base || !this.als) return fn();
		// The instance's own store, until the instance shuts down (see releaseModuleLoadStores): Node keeps the store a
		// file's load ran in with the file's module for as long as the process runs, so it lets go of the instance then.
		let held = base;
		const current = () => (held === null ? null : (MapMethods.get(this.instances, loading.instanceID()) ?? null));
		const store = { ...base, callerWrapper: null, callerCeiling: null, currentCeiling: null };
		const live = (name, read) => Objects.defineProperty(store, name, { __proto__: null, get: read, enumerable: true, configurable: true });
		live("instanceID", () => current()?.instanceID ?? held?.instanceID);
		live("currentWrapper", () => loading.wrapper());
		live("record", () => loading.record());
		// The instance's api and context as they are when read: neither is built yet while the first files load.
		live("self", () => (loading.wrapper() ? current()?.self : undefined));
		live("context", () => current()?.context ?? held?.context);
		// The instance as the spread found it, weakly: Node keeps this store for as long as the process runs, and an instance
		// dropped without shutting down must be collected (see holdInstanceWeakly).
		const instanceRef = isHeldInstance(store.slothlet) ? new WeakRef(store.slothlet) : null;
		live("slothlet", () => (held === null || instanceRef === null ? undefined : WeakRefMethods.deref(instanceRef)));
		// The load's own instance: the base store gets it only once the instance's first files have loaded.
		const owner = loading.slothlet ?? base.slothlet;
		if (owner !== null && typeof owner === "object") {
			let releases = WeakMapMethods.get(MODULE_LOAD_STORES, owner);
			if (releases === undefined) {
				releases = new Map();
				WeakMapMethods.set(MODULE_LOAD_STORES, owner, releases);
			}
			const generation = loading[GENERATION_RECORD];
			let bucket = MapMethods.get(releases, generation);
			if (bucket === undefined) MapMethods.set(releases, generation, (bucket = new Set()));
			SetMethods.add(bucket, () => {
				held = null;
				// What the store copied from the instance's own goes too: it is read by no code of the instance any more.
				for (let ofIndex = 0, ofList = Reflect.ownKeys(store); ofIndex < ofList.length; ofIndex++) {
					const key = ofList[ofIndex];
					const descriptor = Reflect.getOwnPropertyDescriptor(store, key);
					if (descriptor.configurable) Reflect.deleteProperty(store, key);
					else if (descriptor.writable) store[key] = undefined;
				}
			});
		}
		// The load's own record, on the store its generation's code runs in: work made there counts toward it
		// (see #countWork), and a reload that replaces the load drains it once nothing of its generation holds on
		// (#1041). Enumerable, so the call stores made from it carry it; a run's store carries `RUN_COPY` beside
		// it, which the count reads first — a run's work is the run's, never the load's.
		Objects.defineProperty(store, GENERATION_RECORD, {
			__proto__: null,
			value: loading[GENERATION_RECORD],
			enumerable: true,
			writable: false,
			configurable: true
		});
		// Not spread onto the stores of the calls made from it: only this store is the load's.
		Objects.defineProperty(store, "moduleLoad", { __proto__: null, value: loading, enumerable: false });
		// The load's evaluation and everything its code starts is the load generation's work: the count runs from here,
		// so the first piece of it is counted (the run-watcher keeps it on while the record holds work, and the
		// record's own end stops it again) (#1041).
		this.#countRunWork(true);
		// The load pin (#2043): pending until the load settles, with its store.
		Objects.defineProperty(loading, LOAD_STORE, { __proto__: null, value: store, configurable: true });
		SetMethods.add(this.#loads, loading);
		this.#loadsChanged();
		// The load's evaluation is a call in flight (#2195): the ceiling memberships it carries hold while its
		// evaluation runs, and stop when it settles. A load is not a detached hand-off — its store is the
		// canonical one a resumed flow is carried in on (#726) — and a load whose evaluation has settled carries
		// nothing any more, so its code's later work is asked of its frames and makers alone.
		let flight = null;
		const land = () => {
			if (flight === null) return;
			callLands(flight);
			flight = null;
		};
		const load = () => {
			// The module's node does not exist while the file loads. The wrapper the load names does not either
			// on a first load — nothing can name it while nothing has seen it — so the flight below engages on
			// a reload or a re-add only, where a wrapper exists to name; on a first load the load's code is
			// no call's ceiling to carry, which is the same answer the rule reaches. When the wrapper does
			// exist, it is the one the load's record puts above the calls its code makes.
			const own = loading.wrapper();
			if (own != null && flight === null) {
				flight = own;
				callTakesFlight(own);
			}
			return fn();
		};
		const done = () => {
			land();
			SetMethods.delete(this.#loads, loading);
		};
		const outside = this.als.getStore();
		let result;
		try {
			result = this.als.run(store, load);
		} catch (error) {
			done();
			throw error;
		}
		if (result !== null && typeof result === "object" && typeof result.then === "function") nativeThen(result, done, done);
		else done();
		// A lazy load runs detached, with no store ({@link runDetached}). Where `AsyncLocalStorage` rests on async hooks
		// (`AsyncContextFrame` off), `exit()` switches the storage off and a `run()` inside it switches it back on, so what follows
		// the load would see the store of the call that triggered it. The flow is left as it was found: detached.
		if (outside === undefined && this.als.getStore() !== undefined) this.als.disable();
		return result;
	}

	/**
	 * The load pin (#2043): the loads of module files in progress, as the live manager keeps them.
	 * @type {Set<object>}
	 * @private
	 */
	#loads = new Set();

	/**
	 * Callers of {@link AsyncContextManager#whenPendingLoads} still waiting, each with the count it waits for.
	 * @type {Array<{count: number, resolve: Function}>}
	 * @private
	 */
	#loadWaiters = [];

	/**
	 * Settle the waiters whose count the pending loads have reached.
	 * @returns {void}
	 * @private
	 */
	#loadsChanged() {
		if (this.#loadWaiters.length === 0) return;
		const size = SetMethods.size(this.#loads);
		const waiting = [];
		for (let at = 0; at < this.#loadWaiters.length; at++) {
			const waiter = this.#loadWaiters[at];
			if (size >= waiter.count) waiter.resolve(size);
			else waiting[waiting.length] = waiter;
		}
		this.#loadWaiters = waiting;
	}

	/**
	 * How many module-file loads are pending now. It exists so the suite can wait until several loads are pending
	 * together without polling; nothing else reads it.
	 * It is on an internal handler that no package export reaches, and leaf code is refused when it calls into it, which
	 * is what keeps it private.
	 * @returns {number} The count.
	 * @internal
	 */
	get pendingLoads() {
		return SetMethods.size(this.#loads);
	}

	/**
	 * A promise that settles once at least `count` module-file loads are pending together (at once when they already
	 * are). It exists so the suite can wait on the load machinery itself instead of a timer; nothing else uses it.
	 *
	 * It is on an internal handler that no package export reaches, and leaf code is refused when it calls into it, which
	 * is what keeps it private. A waiter whose count is never reached stays queued for the life of the process (only the
	 * suite calls this).
	 * @param {number} count - The number of pending loads to wait for.
	 * @returns {Promise<number>} The pending count when it was reached.
	 * @internal
	 */
	whenPendingLoads(count) {
		if (SetMethods.size(this.#loads) >= count) return Promises.resolve(SetMethods.size(this.#loads));
		return new Promise((resolve) => {
			this.#loadWaiters[this.#loadWaiters.length] = { count, resolve };
		});
	}

	/**
	 * The load pin (#2043): how many jobs were made in a load other than the flow they were made in. While none
	 * were, nothing reads for them.
	 *
	 * It is not reset when `#loads` empties: a job the pin made keeps running after its load has settled — a timer a
	 * file started while it waited, say — and its callback is told the load's store through the made-in record every
	 * time it is entered (`activeStore`, #pinnedOf). Resetting the count would stop that lookup for every job of the
	 * pin still pending. No new pin can happen once no load is pending (`loadPin` answers undefined then), so the
	 * count stays where the pins that were made left it. Once it is above zero every job hook and every `activeStore` entry
	 * pays the `#pinnedOf` lookup (about 0.05 µs).
	 * @type {number}
	 * @private
	 */
	#pinnedJobs = 0;

	/**
	 * The load pin (#2043): how many times {@link AsyncContextManager#loadPin} read the stack. The read happens only
	 * once the other-load gate has passed — while a load of the instance other than the asking flow's own is pending,
	 * with permissions on and `caller.provenance` off — so the count is what the gate saves when only the flow's own
	 * load is pending.
	 * @type {number}
	 * @private
	 */
	#stackReads = 0;

	/**
	 * How many times {@link AsyncContextManager#loadPin} read the stack (see #stackReads). It exists so the suite can
	 * check that the other-load gate holds; nothing else reads it.
	 * It is on an internal handler that no package export reaches, and leaf code is refused when it calls into it, which
	 * is what keeps it private.
	 * @returns {number} The count.
	 * @internal
	 */
	get stackReads() {
		return this.#stackReads;
	}

	/**
	 * How many jobs the load pin has made in a load other than the flow they were made in (see #pinnedJobs). It
	 * exists so the suite can check the pin ran; nothing else reads it.
	 * It is on an internal handler that no package export reaches, and leaf code is refused when it calls into it, which
	 * is what keeps it private.
	 * @returns {number} The count.
	 * @internal
	 */
	get pinnedJobs() {
		return this.#pinnedJobs;
	}

	/**
	 * The load pin (#2043): the load a resource was made in (see {@link AsyncContextManager#loadPin}), when the
	 * flow Node runs it in is another load's.
	 * @param {*} resource - The running async resource.
	 * @param {object} store - The store Node answers.
	 * @returns {object|undefined} The pinned load's store.
	 * @private
	 */
	#pinnedOf(resource, store) {
		if (resource === null || (typeof resource !== "object" && typeof resource !== "function")) return undefined;
		let made = PromiseFlow.of(resource) ?? WeakMapMethods.get(MADE_IN, resource);
		if (made !== undefined && made !== null && made[SCOPE] !== undefined) made = made[SCOPE];
		if (made === undefined || made === null || made === store || made.moduleLoad === undefined) return undefined;
		return made[GENERATION_RECORD] !== store?.[GENERATION_RECORD] ? made : undefined;
	}

	/**
	 * The load pin (#2043): the store of the pending load whose evaluation is running in another load's flow now:
	 * a file that waited on a module with a top-level `await` another file's load started is evaluated in that load's
	 * flow, and what it makes there is its own load's. Read from the stack only while a load of the instance other than
	 * the flow's own is pending, with permissions on and `caller.provenance` off.
	 * @param {object} store - The store Node answers.
	 * @returns {object|undefined} The pending load's store, or undefined.
	 * @internal
	 */
	loadPin(store) {
		if (SetMethods.size(this.#loads) === 0 || store === undefined || store === null) return undefined;
		const generation = store[GENERATION_RECORD];
		if (generation === undefined) return undefined;
		const slothlet = store.moduleLoad?.slothlet ?? store.slothlet;
		let other = false;
		for (const loading of setValues(this.#loads))
			if (loading[GENERATION_RECORD] !== generation && loading.slothlet === slothlet) {
				other = true;
				break;
			}
		if (!other) return undefined;
		if (slothlet?.handlers?.permissionManager?.isEnabled?.() !== true || slothlet.config?.permissions?.caller?.provenance !== false)
			return undefined;
		if (this.#telling) return undefined;
		this.#stackReads++;
		const loading = pendingLoadAtStack(this.#loads);
		const pinned = loading?.[LOAD_STORE];
		return pinned !== undefined && pinned[GENERATION_RECORD] !== generation ? pinned : undefined;
	}

	/**
	 * Empty the stores the instance's files loaded in, as it shuts down (#1080), and the stores a dynamic `import()`
	 * started in (#1139). Node keeps each load's store with its file's module, and the promise a module was loaded with
	 * carries the store its `import()` ran in, for as long as the process runs — the module-load cache keeps the promise
	 * — and the instance is collected only once none of them holds it. What a store holds that leads back to the
	 * instance goes (the instance object, its wrappers and the API references, the run record — parked by the instance,
	 * see {@link PARKED_STORE_FIELDS}), and the promise is left a store that keeps the flow's own context values and
	 * identity: a continuation of the flow reads those — and nothing else — until a reload takes the released flows
	 * back (see {@link AsyncContextManager#reattachReleasedStores}), when it reads again what it read while the
	 * instance was up. A store whose ID is still among the instances is a flow running now (a `run()` / `scope()` or a
	 * delivery that was open at the shutdown), and so is every call's store made inside it, which copies the flow's ID:
	 * they are held together for the flow's own end (see {@link AsyncContextManager#releaseHeldStore}).
	 * @param {object} slothlet - The instance.
	 * @returns {void}
	 * @internal
	 */
	releaseModuleLoadStores(slothlet) {
		const releases = WeakMapMethods.get(MODULE_LOAD_STORES, slothlet);
		if (releases !== undefined) {
			WeakMapMethods.delete(MODULE_LOAD_STORES, slothlet);
			for (const ofEntry of mapEntries(releases)) for (const release of setValues(ofEntry[1])) release();
		}
		const stores = WeakMapMethods.get(STAMPED_STORES, slothlet);
		if (stores === undefined) return;
		// The entry stays: a reload brings the instance back and takes its released flows again (see
		// reattachReleasedStores). It dies with the instance where none comes, and a collected store's cell
		// (STAMPED_COLLECTED) drops its reference as it goes.
		for (const ref of setValues(stores)) {
			const store = WeakRefMethods.deref(ref);
			if (store === undefined) {
				SetMethods.delete(stores, ref);
				continue;
			}
			// A store whose own ID is still among the instances is a flow running now: a `run()` / `scope()` or a
			// delivery that was open at the shutdown. A call's store in flight at the shutdown is not one (its
			// instanceID is the base ID this cleanup has just removed), and it is released here, mid-call: nothing reads
			// what went before the flow ends, and its continuation runs in no store, as on base.
			if (MapMethods.has(this.instances, store.instanceID)) {
				Objects.defineProperty(store, HELD, { __proto__: null, value: true, enumerable: false, configurable: true });
				// The flow's ID names the run() / scope() or delivery the store belongs to; a call's store made inside it
				// copies the ID, so every store held under it is released when the flow ends (see releaseHeldStore).
				let heldStores = MapMethods.get(HELD_RUN_STORES, store.instanceID);
				if (heldStores === undefined) {
					heldStores = new Set();
					MapMethods.set(HELD_RUN_STORES, store.instanceID, heldStores);
				}
				SetMethods.add(heldStores, store);
				continue;
			}
			this.#releaseStore(store);
		}
	}

	/**
	 * Drain one load's generation (see `GENERATION_RECORD` in `helpers/flow-stores`): its release closures go, and with
	 * them the store's own fields, the way the shutdown releases a load store — what leads back to the instance goes,
	 * and reads after answer the clear refusal (#1041). A reload that replaced the load drains it once its record's
	 * count reaches zero — at the reload's end, or through the record's own end when work was still running.
	 * @param {object} slothlet - The instance.
	 * @param {object} generation - The load's record.
	 * @returns {void}
	 * @internal
	 *
	 * @example
	 * releaseModuleLoadStoresFor(slothlet, record);
	 */
	releaseModuleLoadStoresFor(slothlet, generation) {
		const releases = WeakMapMethods.get(MODULE_LOAD_STORES, slothlet);
		if (releases === undefined) return;
		const bucket = MapMethods.get(releases, generation);
		if (bucket === undefined) return;
		MapMethods.delete(releases, generation);
		for (const release of setValues(bucket)) release();
	}

	/**
	 * Release one store of an instance that has shut down: what leads back to the instance goes, and the flow's own
	 * context values and identity stay (see {@link AsyncContextManager#releaseModuleLoadStores}). What goes is parked
	 * by the instance (see {@link PARKED_STORE_FIELDS}), so a reload can restore it.
	 * @param {object} store - The store.
	 * @returns {void}
	 * @private
	 */
	#releaseStore(store) {
		// A continuation of the flow still refuses as the ended instance's (see #ofEndedInstance) until a reload takes
		// the instance's released flows back.
		Objects.defineProperty(store, RELEASED, { __proto__: null, value: true, enumerable: false, configurable: true });
		// Park what the release drops, keyed by the instance: the parked fields are reachable only through the
		// instance, so they are collected with it, and a reload or a restart puts them back (see
		// reattachReleasedStores). Only the fields the store carries go on the record: a store that never had one
		// stays without it.
		const slothlet = store.slothlet;
		if (slothlet !== null && typeof slothlet === "object") {
			const parked = { __proto__: null };
			for (let index = 0; index < RELEASE_DROPS.length; index++) {
				const key = RELEASE_DROPS[index];
				if (key in store) parked[key] = store[key];
			}
			if ("moduleLoad" in store) parked.moduleLoad = store.moduleLoad;
			if (Reflect.has(store, RUN_COPY)) parked.runCopy = store[RUN_COPY];
			let parkedStores = WeakMapMethods.get(PARKED_STORE_FIELDS, slothlet);
			if (parkedStores === undefined) {
				parkedStores = new Map();
				WeakMapMethods.set(PARKED_STORE_FIELDS, slothlet, parkedStores);
			}
			MapMethods.set(parkedStores, store, parked);
		}
		// The instance object, its wrappers and the API references on the store, and the run record (which holds the
		// instance): all of it leads back to the instance. The context values, the owners and own keys, the timestamps
		// and the ID stay; the config goes with the dropped fields (see RELEASE_DROPS).
		delete store.slothlet;
		delete store.self;
		delete store.currentWrapper;
		delete store.callerWrapper;
		delete store.currentCeiling;
		delete store.callerCeiling;
		delete store.record;
		delete store.moduleLoad;
		Reflect.deleteProperty(store, RUN_COPY);
		if (STAMPED_COLLECTED !== null) FinalizationRegistryMethods.unregister(STAMPED_COLLECTED, store);
		WeakSetMethods.delete(STAMPED_TRACKED, store);
	}

	/**
	 * Release what the shutdown held back for a flow that was open then, once the flow has ended (a `run()` /
	 * `scope()` callback's `finally`, a delivery's): the instance has ended and nothing of the flow runs any more, so
	 * what its store holds of the instance goes (see {@link AsyncContextManager#releaseModuleLoadStores}). Every
	 * store held under the flow's ID goes with it — the flow's own store and the call stores made inside it, which
	 * copy its ID (#1139). While the instance is live again (a reload took it), the stores are left as they are: the
	 * flow is the live instance's.
	 * @param {object} store - The store the flow ran in.
	 * @returns {void}
	 * @internal
	 */
	releaseHeldStore(store) {
		const runID = store === null || typeof store !== "object" ? undefined : store.instanceID;
		const heldStores = runID === undefined ? undefined : MapMethods.get(HELD_RUN_STORES, runID);
		if (heldStores !== undefined) {
			MapMethods.delete(HELD_RUN_STORES, runID);
			for (const heldStore of setValues(heldStores)) {
				Reflect.deleteProperty(heldStore, HELD);
				if (this.#ofEndedInstance(heldStore)) this.#releaseStore(heldStore);
			}
			return;
		}
		if (store === null || typeof store !== "object" || store[HELD] === undefined) return;
		Reflect.deleteProperty(store, HELD);
		if (!this.#ofEndedInstance(store)) return;
		this.#releaseStore(store);
	}

	/**
	 * Hold a store recorded after the instance has shut down: the flow it belongs to — a `run()` / `scope()` or a
	 * delivery that was open at the shutdown and still returns — was held at the shutdown, so no shutdown will
	 * release this store; the flow's own end does (see {@link AsyncContextManager#releaseHeldStore}). The call's
	 * stores made inside the flow copy its ID, so the store is held under the ID the flow ends under.
	 * @param {object} store - The store an `import()` of the still-open flow started in.
	 * @returns {void}
	 * @internal
	 */
	holdStoreOfEndedInstance(store) {
		const owner = store.slothlet;
		if (owner === null || typeof owner !== "object" || !WeakMapMethods.has(this.#ended, owner)) return;
		if (store[HELD] !== undefined) return;
		Objects.defineProperty(store, HELD, { __proto__: null, value: true, enumerable: false, configurable: true });
		let heldStores = MapMethods.get(HELD_RUN_STORES, store.instanceID);
		if (heldStores === undefined) {
			heldStores = new Set();
			MapMethods.set(HELD_RUN_STORES, store.instanceID, heldStores);
		}
		SetMethods.add(heldStores, store);
	}

	/**
	 * Take the instance's released flows back, as a reload or a restart brings it: the shutdown released what a
	 * module-load promise of the instance kept (see {@link AsyncContextManager#releaseModuleLoadStores}), and the
	 * instance is back now under the ID it has, so its flows are its again. Everything the release dropped goes back
	 * on (see {@link PARKED_STORE_FIELDS}) — the instance's api (`self`) included — so a flow that imported reads
	 * again what it read while the instance was up, `self` included, as a flow that was never released does. The
	 * context values the release kept were never gone.
	 * @param {object} slothlet - The instance.
	 * @returns {void}
	 * @internal
	 */
	reattachReleasedStores(slothlet) {
		const stores = WeakMapMethods.get(STAMPED_STORES, slothlet);
		if (stores === undefined) return;
		const parkedStores = WeakMapMethods.get(PARKED_STORE_FIELDS, slothlet);
		for (const ref of setValues(stores)) {
			const store = WeakRefMethods.deref(ref);
			if (store === undefined) {
				SetMethods.delete(stores, ref);
				continue;
			}
			if (store[RELEASED] === undefined) continue;
			Reflect.deleteProperty(store, RELEASED);
			// What the release kept (the context values, the ID) stays; what it dropped goes back on: the fields the
			// store carried at the release, as they were there (an absent one stays absent). The parked entry is
			// taken: the release that follows a later shutdown parks the fields again.
			store.slothlet = slothlet;
			if (parkedStores !== undefined) {
				const parked = MapMethods.get(parkedStores, store);
				if (parked !== undefined) {
					MapMethods.delete(parkedStores, store);
					for (let index = 0; index < RELEASE_DROPS.length; index++) {
						const key = RELEASE_DROPS[index];
						if (key in parked) store[key] = parked[key];
					}
					if ("moduleLoad" in parked)
						Objects.defineProperty(store, "moduleLoad", {
							__proto__: null,
							value: parked.moduleLoad,
							enumerable: false,
							configurable: true
						});
					if (Reflect.has(parked, "runCopy")) store[RUN_COPY] = parked.runCopy;
				}
			}
		}
	}

	/**
	 * Whether no flow of an instance is active: no store at all, or another instance's. Code running then was started
	 * by nothing slothlet entered, so only its frames can say whose it is.
	 * @param {string} instanceID - The instance.
	 * @returns {boolean} True when no store of the instance is active.
	 * @internal
	 */
	isAmbient(instanceID) {
		const store = this.als?.getStore();
		return !store || storeInstanceID(store) !== instanceID;
	}

	/**
	 * The instance whose flow is running: the one the active store belongs to (a call, a hook, a `run()` or `scope()`
	 * callback, a file's load), or null when no store is active. Code of a file that carries no instance tag (a
	 * CommonJS file two instances load) is that instance's while its flow runs.
	 * @returns {string|null} The instance's id.
	 * @internal
	 * @example
	 * contextManager.runningInstanceID(); // "slothlet_abc" inside one of its calls, null in the host's own flow
	 */
	runningInstanceID() {
		const store = this.als?.getStore();
		return store ? (storeInstanceID(store) ?? null) : null;
	}

	/**
	 * Run `fn` outside every instance (#597): no store is active while it runs, nor in what it schedules, so code an
	 * instance that has shut down made reaches no instance's api and no module's identity.
	 * @param {Function} fn - What to run.
	 * @param {*} thisArg - `this` for it.
	 * @param {Array} args - Its arguments.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runDetached(fn, thisArg, args) {
		return this.als.exit(() => Reflect.apply(fn, thisArg, args));
	}

	/**
	 * Get current active context
	 * @returns {Object} Current context store
	 * @throws {SlothletError} If no active context
	 * @public
	 */
	getContext() {
		const store = this.activeStore();
		if (!store) {
			throw new SlothletError("CONTEXT_NOT_ACTIVE_ASYNC", {});
		}
		return store;
	}

	/**
	 * Try to get context (returns undefined instead of throwing)
	 *
	 * @param {string} [instanceID] - When provided, resolve the store scoped to this instance rather
	 *   than to the active async flow. The active ALS store is used only when it belongs to this
	 *   instance (its own store or a child scope of it); otherwise this instance has no active flow
	 *   and its own base store is returned, so host-level checks (e.g. the `TRUSTED_ROOT` read-gate
	 *   exemption) evaluate against the right instance. AsyncLocalStorage propagates across `await`,
	 *   so a leaf that boots a second `slothlet()` would otherwise carry its own store into the
	 *   nested instance's construction (#290). Omit for the legacy "active flow store" behavior.
	 * @returns {Object|undefined} Current context store or undefined
	 * @public
	 */
	tryGetContext(instanceID) {
		// `als` is null in a browser (AsyncLocalStorage gated out, #123). The runtime dispatcher
		// (getCurrentRuntime) probes this even in live mode, so honour the documented
		// "returns undefined instead of throwing" contract instead of dereferencing a null ALS.
		// The browser run reaches this `!als` arm through that live-mode self-dispatch path.
		if (!this.als) return undefined;
		const store = this.activeStore();
		if (instanceID === undefined) return store;
		if (store && storeInstanceID(store) === instanceID) {
			return store;
		}
		return MapMethods.get(this.instances, instanceID);
	}

	/**
	 * Resolve the caller identity for the executing async flow.
	 *
	 * Counterpart to the live manager's accessor of the same name, so enforcement can ask for
	 * identity without knowing which runtime it is on. No disambiguation is needed here:
	 * `runInContext` publishes a fresh execution store into AsyncLocalStorage, so the store this
	 * returns already belongs to the calling flow and cannot be another call's.
	 *
	 * @param {string} [instanceID] - When provided, resolve identity from THIS instance's own store
	 *   rather than from the active async flow. AsyncLocalStorage propagates across `await`, so an
	 *   outer leaf booting this nested instance would otherwise be seen as its caller; scoping to the
	 *   instance's own store reports no caller for that nested boot (base store has none) while still
	 *   returning the real caller when this instance's own flow is active (#290). Omit for the legacy
	 *   "active flow caller" behavior.
	 * @returns {{currentWrapper: object, callerWrapper: object, made: boolean}|undefined} Identity (`made` when the call
	 *   runs code a module made and handed out), or undefined
	 *   when there is no active context.
	 * @public
	 */
	getCallerIdentity(instanceID) {
		const store = this.tryGetContext(instanceID);
		if (!store) return undefined;
		const identity = this.#identityOf(store);
		// Code no call accounts for (#597): no caller, unresolved, as the live manager answers it.
		if (identity.unaccounted) return { currentWrapper: null, callerWrapper: store.callerWrapper, unresolved: true, unaccounted: true };
		// Code a file started while it loaded whose module cannot be found: no caller, and not the host.
		if (identity.unresolved) return { currentWrapper: null, callerWrapper: null, unresolved: true };
		const record = this.#recordOf(store);
		return {
			currentWrapper: identity.currentWrapper,
			callerWrapper: store.callerWrapper,
			ceiling: identity.ceiling,
			callerCeiling: store.callerCeiling ?? undefined,
			made: record?.made === true,
			record: record ?? undefined,
			pinnedToHost: !identity.currentWrapper && store[trustedRootOwn.HOST_PIN] === true
		};
	}

	/**
	 * The call record a store's flow is executing, when it is the call the store names.
	 * @param {object} store - A context store.
	 * @returns {object|null} The record, or null.
	 * @private
	 */
	#recordOf(store) {
		const record = store.record;
		return record && record.wrapper === store.currentWrapper ? record : null;
	}

	/**
	 * Who is executing in a store's flow: the call it names, or — when that call was handed code by a call
	 * above it and that code is what is running — the supplier, with the call as its ceiling (#597).
	 *
	 * @param {object} store - A context store.
	 * @returns {{currentWrapper: object|undefined, ceiling: object|undefined}} The identity.
	 * @private
	 */
	#identityOf(store) {
		const record = this.#recordOf(store);
		if (!record) {
			// The store of a file's load (#726) while the file's module cannot be found: its code is no one's.
			if (store.moduleLoad && !store.currentWrapper) return { currentWrapper: null, unresolved: true };
			// Code that entered a flow by itself, which no single leaf stands for: no one's either.
			if (store[OUTSIDE_FLOW] === true) return { currentWrapper: null, unresolved: true, unaccounted: true };
			return { currentWrapper: store.currentWrapper, ceiling: store.currentCeiling ?? undefined };
		}
		// The host's code a module's code started (the stand-in {@link HOST_CALLED} marks): the frames were read when the stand-in
		// was told, and the code runs as far as that leaf may, whatever the stack says now (a job of the leaf's, with no
		// frame of the leaf's below it).
		if (store[HOST_CALLED] === true) return { currentWrapper: record.wrapper, ceiling: record.ceiling ?? undefined };
		const supplier = resolveSupplier(record);
		// Code no call accounts for: no caller, and unresolved, so only a node a module kept can settle it, as that
		// module (#597, #661), as the live manager answers it.
		// Code that is accounted for and refused (a leaf's own function entered by a caller that may not call it).
		if (supplier?.refused) return { currentWrapper: null, unresolved: true };
		if (supplier?.unaccounted) return { currentWrapper: null, unresolved: true, unaccounted: true };
		if (supplier) return { currentWrapper: supplier.wrapper, ceiling: this.#liveCeiling(supplier.ceiling, record) };
		return { currentWrapper: record.wrapper, ceiling: record.ceiling ?? undefined };
	}

	/**
	 * The ceiling a resumed flow is held to: the calls of it that are still in flight, and the chain
	 * ancestors the ceiling-travel rule keeps. A ceiling member whose call has left flight (its synchronous
	 * return, or its returned promise's settle) is a detached hand-off's parent: the continuation it started
	 * runs in the store that call left behind, but the call is not carrying it any more, so the resumed code
	 * is asked of its own definer's rules and ownership alone (#2195, #1810). A call still in flight keeps
	 * its ceiling member: the code resuming in its store is carried in on it (#726). A finished call whose
	 * record qualifies still carries its ceiling too — the parent's ceiling travels only through a promise
	 * the parent made:
	 *
	 * - its record is a load's top level (`topLevel: true`): a load is not a detached hand-off — its store is
	 *   the canonical one a resumed flow is carried in on (#726), so the job a module's file waited on runs in
	 *   the load that started it, and the load's whole ceiling — the chain that started it, the runner's
	 *   included (#2043) — stays;
	 * - its own code kept a promise during its call (`kept: true`, marked by the reaction observer, see
	 *   {@link AsyncContextManager#reactionObserver}): the flow it started is carried in on the promise it
	 *   kept, so it is not the ruled detached hand-off (`void f()`, no promise kept).
	 *
	 * A member with no record on the chain keeps today's answer: in flight or dropped — the rule only
	 * un-drops members that are chain ancestors, so a scope's seeded one and a snapshot replay's keep their
	 * point-in-time captures as they are (#597): a replay holds what the flow it reproduces was held to,
	 * whoever has settled since.
	 *
	 * The filter reaches the supplier's answer — the identity a resumed flow is read through. The permission
	 * system of the instance the ceiling's calls belong to decides whether the question is asked at all — with
	 * it off nothing is checked, and the identity answers as it did; the chain is one instance's calls, and its
	 * first member carries the instance (#597).
	 * @param {object|ReadonlyArray<object>|null|undefined} ceiling - The ceiling the supplier answer carries.
	 * @param {object|null} [record=null] - The executing flow's call record, whose chain the rule reads.
	 * @returns {object|ReadonlyArray<object>|null|undefined} The ceiling with the finished calls taken out.
	 * @private
	 */
	#liveCeiling(ceiling, record = null) {
		if (ceiling == null) return ceiling;
		const members = ceilingMembers(ceiling);
		// The instance's own permission system, read off the calls themselves — the manager runs several
		// instances, and one's mode must not decide another's identity.
		const slothlet = members[0]?.____slothlet;
		if (slothlet?.handlers?.permissionManager?.isEnabled?.() !== true) return ceiling;
		let dropped = false;
		for (let index = 0; index < members.length; index++) {
			if (!callInFlight(members[index])) {
				dropped = true;
				break;
			}
		}
		if (!dropped) return ceiling;
		// A load's record on the chain keeps the whole ceiling: the load is not a detached hand-off — its
		// store is the canonical one a resumed flow is carried in on (#726), and the ceiling it carries is
		// the chain that started it, the runner's included (#2043) — so the job a module's file waited on,
		// and a listener a file registered while it loaded, are held to the loader chain still.
		for (let node = record, depth = 0; node && depth < 64; node = node.parent, depth++) {
			if (node.topLevel === true) return ceiling;
		}
		const kept = [];
		for (let index = 0; index < members.length; index++) {
			const member = members[index];
			if (callInFlight(member) || this.#chainRecordKept(record, member)) listPush(kept, member);
		}
		if (kept.length === 0) return undefined;
		if (kept.length === 1) return kept[0];
		return Reflect.apply(combineCeilings, undefined, kept);
	}

	/**
	 * Whether a ceiling member is a chain ancestor whose own code kept a promise during its call (see
	 * {@link AsyncContextManager#liveCeiling}): the record on the executing flow's chain that names the
	 * member's wrapper is marked kept by the reaction observer. The same wrapper can sit on the chain more
	 * than once (a re-entered call): any of its records marked keeps the member. A member no record on the
	 * chain names does not qualify — today's answer holds for it.
	 * @param {object|null} record - The executing flow's call record.
	 * @param {object} member - The ceiling member's wrapper.
	 * @returns {boolean} Whether the member qualifies.
	 * @private
	 */
	#chainRecordKept(record, member) {
		if (!record) return false;
		for (let node = record, depth = 0; node && depth < 64; node = node.parent, depth++) {
			if (node.wrapper === member && node.kept === true) return true;
		}
		return false;
	}

	/**
	 * Capture the parts of this instance's executing flow that a later, out-of-band run must
	 * reproduce: the user context (`context.run()`'s), the caller identity, the owner-locked context
	 * keys and whether the flow is host-trusted. Used by the event system (#497) so a deferred
	 * delivery runs exactly as an immediate one would have. Holds references only — nothing is cloned
	 * or serialized.
	 *
	 * @param {string} instanceID - Instance whose flow to capture.
	 * @returns {object|null} An opaque flow snapshot for {@link runInSnapshotFlow}, or null when the
	 *   instance has no context store.
	 * @public
	 */
	snapshotFlow(instanceID) {
		const store = this.tryGetContext(instanceID);
		if (!store) return null;
		const identity = this.getCallerIdentity(instanceID);
		return {
			context: store.context,
			currentWrapper: identity.currentWrapper ?? null,
			callerWrapper: identity.callerWrapper ?? null,
			ceiling: identity.ceiling ?? null,
			callerCeiling: identity.callerCeiling ?? null,
			contextOwners: store.__contextOwners ?? null,
			copy: store[RUN_COPY] ?? null,
			trusted: store[trustedRootOwn.TRUSTED_ROOT] === true
		};
	}

	/**
	 * Run `fn` inside a flow rebuilt from a {@link snapshotFlow} snapshot, on top of the instance's
	 * CURRENT base store (so a snapshot taken before a reload runs against the reloaded instance).
	 * The deliverer's own ambient context is not merged in: the snapshot's context replaces it.
	 *
	 * @param {string} instanceID - Instance to run against.
	 * @param {object} captured - Snapshot from {@link snapshotFlow}.
	 * @param {Function} fn - Function to run (may be async).
	 * @returns {Promise<*>} Resolves/rejects with `fn`'s outcome.
	 * @throws {SlothletError} CONTEXT_NOT_FOUND when the instance has no base store.
	 * @public
	 */
	async runInSnapshotFlow(instanceID, captured, fn) {
		const childStore = buildCapturedFlowStore(this.instances, instanceID, captured);
		MapMethods.set(this.instances, childStore.instanceID, childStore);
		try {
			return await this.als.run(childStore, fn);
		} finally {
			MapMethods.delete(this.instances, childStore.instanceID);
			// A delivery that was open at the shutdown holds its store (see releaseModuleLoadStores): released here.
			this.releaseHeldStore(childStore);
		}
	}

	/**
	 * Run `fn` synchronously inside a flow rebuilt from a {@link snapshotFlow} snapshot (#653), as
	 * {@link runInSnapshotFlow} does for a delivery that may be async: a change made through a lazy stand-in and
	 * replayed when its node loads runs in the context it was made in, and only for as long as `fn` runs.
	 *
	 * @param {string} instanceID - Instance to run against.
	 * @param {object} captured - Snapshot from {@link snapshotFlow}.
	 * @param {function(): *} fn - Synchronous function to run.
	 * @returns {*} What `fn` returned.
	 * @throws {SlothletError} CONTEXT_NOT_FOUND when the instance has no base store.
	 * @internal
	 */
	runInSnapshotFlowSync(instanceID, captured, fn) {
		const childStore = buildCapturedFlowStore(this.instances, instanceID, captured);
		MapMethods.set(this.instances, childStore.instanceID, childStore);
		try {
			return this.als.run(childStore, fn);
		} finally {
			MapMethods.delete(this.instances, childStore.instanceID);
			// A delivery that was open at the shutdown holds its store (see releaseModuleLoadStores): released here.
			this.releaseHeldStore(childStore);
		}
	}

	/**
	 * Cleanup instance context
	 * @param {string} instanceID - Instance to cleanup
	 * @param {{keepFlows?: boolean}} [options] - `keepFlows`: the instance comes back on the flows it has (a restart),
	 *   so they stay its.
	 * @public
	 */
	cleanup(instanceID, { keepFlows = false } = {}) {
		const store = MapMethods.get(this.instances, instanceID);
		if (!store) {
			throw new SlothletError("CONTEXT_NOT_FOUND", {
				instance: instanceID,
				instances: ArrayMethods.join(mapKeysToArray(this.instances), ", ") || "none"
			});
		}
		// The instance shuts down on the ID it holds (a reload leaves an old ID, a restart keeps the flows open across it):
		// the flows its code left behind are no longer its (see activeStore).
		const owner = store.slothlet;
		if (!keepFlows && owner !== null && typeof owner === "object" && owner.instanceID === instanceID)
			WeakMapMethods.set(this.#ended, owner, true);

		// Clear the store data
		store.self = {};
		store.context = {};

		if (store.__countsPermissions === true) {
			store.__countsPermissions = false;
			this.#permissionInstances--;
		}
		// Remove from instances map
		MapMethods.delete(this.instances, instanceID);
		forgetInstanceWeakly(store);
		this.releaseJobHook();
	}

	/**
	 * Diagnostics for one instance (#837): what this manager holds for that instance only, never the other instances
	 * the process-wide manager also serves.
	 * @param {string} instanceID - The instance.
	 * @returns {{ type: "async", running: boolean, at: number|null, context: object|null, self: string[], current: { context: object, nested: boolean }|null }}
	 *   The runtime word, whether code of the instance (a call, a `run()` / `scope()` callback, a load) is running now,
	 *   when its record was made, its context data, the top-level names its `self` shows, and the running flow's context
	 *   (and whether it is a nested run/scope).
	 * @public
	 */
	getInstanceDiagnostics(instanceID) {
		const store = MapMethods.get(this.instances, instanceID) ?? null;
		const active = this.als.getStore();
		// A `run()` / `scope()` store is a child of the instance's: its code, and a call made inside it, is the instance's.
		const running = active !== undefined && storeInstanceID(active) === instanceID;
		return {
			type: "async",
			running,
			at: store?.createdAt ?? null,
			context: store?.context ?? null,
			self: store ? Objects.keys(store.self) : [],
			current: running ? { context: active.context, nested: !!active.parentContext } : null
		};
	}
}

/**
 * Singleton async context manager
 * @public
 */
const asyncContextManager = new AsyncContextManager();

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["lib/factories/context"])) throw ownBindingsRefusal("lib/handlers/context-async", import.meta.url);
	return {
		get asyncContextManager() {
			return asyncContextManager;
		}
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
/** @type {typeof asyncContextManager} */
const guarded_asyncContextManager = guardInternal(asyncContextManager, "asyncContextManager", import.meta.url);
export { guarded_asyncContextManager as asyncContextManager };

// Registered once per process, as this file loads and before any instance's code can run: the load hook that
// records the flow a dynamic `import()` loads a module in (#1139, see trackImportingFlow). It chains to whatever
// loads before and after it (`nextLoad`), so a loader hook of the host's, of the test runner's or of a module's
// composes unchanged, and it changes no answer. There is nothing to take off it: it costs one store read per module
// load in the process (a cache hit starts no load), and records only where an instance's flow loads one.
if (typeof registerHooks === "function") {
	registerHooks({
		load: (url, context, nextLoad) => {
			trackImportingFlow();
			return nextLoad(url, context);
		}
	});
}
