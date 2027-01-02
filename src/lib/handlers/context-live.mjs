/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/context-live.mjs
 *	@Date: 2026-01-20T20:25:54-08:00 (1768969554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T01:43:17-08:00 (1798278197)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Live bindings context manager (no AsyncLocalStorage)
 * @module @cldmv/slothlet/handlers/context-live
 * @internal
 */
import { SlothletError } from "#errors";
import { DEFAULT_CLOCK } from "#helpers/clock";
import { hasFormatterHook } from "#helpers/stack-read";
import { internals as eventemitterContextInternals } from "#helpers/eventemitter-context";
import { pinToCurrentCaller, internals as callerPinningInternals } from "#helpers/caller-pinning";
import { internals as schedulerContextInternals } from "#helpers/scheduler-context";
import { combineCeilings, internals as trustedRootInternals } from "#handlers/trusted-root";
import {
	forgetInstanceWeakly,
	GENERATION_RECORD,
	HOST_RUN_STORE,
	holdInstanceWeakly,
	holdRunWorkOnce,
	hostKeepsMadeIn,
	hostKeepsRunOf,
	releaseWhenCollected,
	RUN_COPY,
	runCopyCounts,
	stopReleaseWhenCollected,
	trackFlowStore,
	watchRuns
} from "#helpers/flow-stores";
import { overridesNoted } from "#helpers/async-resource-context";
import { nativeThen, ownDerive, SINK_SETTLED } from "#helpers/promise-context";
import { util, inheritsFrom } from "#helpers/platform";
import { runtime_isClassInstance, internals as classInstanceWrapperInternals } from "#helpers/class-instance-wrapper";
import {
	isFrameworkPath,
	callerHeldCode,
	carriesCallerCode,
	handsOutAsModule,
	attributesResults,
	isForeignScript,
	isUnverifiedCode,
	isHandedOut,
	isHostPrototype,
	isRunnerFrame,
	parseStackFrame,
	resolvesSupplier,
	runtime_namedAmong,
	bareList,
	toComparablePath,
	internals as framePlacementInternals
} from "#handlers/frame-placement";
import {
	appendList,
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	filterList,
	FinalizationRegistry,
	FinalizationRegistryMethods,
	FunctionMethods,
	listPush,
	listSteps,
	Map,
	mapKeysToArray,
	mapList,
	MapMethods,
	mapValuesToArray,
	Math,
	Objects,
	Processes,
	queueMicrotask,
	Reflect,
	RegExpMethods,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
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
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const { setApiContextChecker } = eventemitterContextInternals("lib/handlers/context-live");
const { setApiCallerPinner, recordRegisteredOwner } = callerPinningInternals("lib/handlers/context-live");
const { reinstateSchedulerPatching } = schedulerContextInternals("lib/handlers/context-live");
const trustedRootOwn = trustedRootInternals("lib/handlers/context-live");
const { buildCapturedFlowStore, INSTANCE_FLOW, REOPENED_FLOW } = trustedRootOwn;
const { runtime_unwrapClassInstance, runtime_wrapClassInstance } = classInstanceWrapperInternals("lib/handlers/context-live");
const {
	attributeResult,
	enterCall,
	createFramePlacer,
	describeCall,
	handedCallArguments,
	hostCodeRunning,
	readNearStack,
	resolveSupplier,
	loadOnStack,
	makingLeaf,
	ownReceiver,
	runningOutsideFlow,
	runtime_captureFrames,
	runtime_orphanDefiner,
	runtime_frameInstanceTag,
	runtime_captureBudget,
	runtime_windowHoldsOnlyOwn,
	runtime_ownFramePast,
	hostStartedInRun,
	runtime_promiseMaker,
	runtime_instanceCodeRunning,
	runtime_instanceLeaves,
	stackHoldsInstanceCode,
	supplierChainCeiling
} = framePlacementInternals("lib/handlers/context-live");

// Re-exported for the callers that reach them through this module.
export { parseStackFrame, toComparablePath };

/**
 * Stack resolution found a frame naming more than one suspended call, so which of them is
 * executing cannot be determined. Distinct from "no frame matched", which merely means the caller
 * is not one of the suspended calls — see {@link LiveContextManager#getCallerIdentity}.
 * @type {symbol}
 * @private
 */
const AMBIGUOUS = Symbol("slothlet.callerIdentity.ambiguous");

/**
 * What a walk of the stack answers when none of the frames it read could be placed and the stack went on past them:
 * the code making the access was not reached.
 * @type {symbol}
 * @private
 */
const CUT_OFF = Symbol("slothlet.callerIdentity.cutOff");

/**
 * The frames read when fifty place nothing and the stack goes on.
 * @type {number}
 * @private
 */
const FAR_FRAMES = 1024;

/**
 * The frame budget the walk's first stage reads at (see {@link LiveContextManager#resolveSuspendedFromStack}'s
 * `capture`).
 * @type {number}
 * @private
 */
const STAGE_FRAMES = 25;

/**
 * The frame budget the walk's own capture is taken at: the deeper of the two budgets its stages read at,
 * so one capture serves both (see {@link LiveContextManager#resolveSuspendedFromStack}'s `capture`).
 * @type {number}
 * @private
 */
const WALK_FRAMES = 50;

/**
 * Stack resolution found the running code placed in an instance's files while no suspended call accounts for any
 * of it — a module's callback from a boundary slothlet does not patch, run while another call is suspended. Refused
 * like {@link AMBIGUOUS}; reported apart from it so a node a module kept can still answer for its own reader (#661).
 * @type {symbol}
 * @private
 */
const UNACCOUNTED = Symbol("slothlet.callerIdentity.unaccounted");

/**
 * What has to agree for enforcement: the api path within one instance. Across instances the same api path is a
 * different call, so the instance is part of it.
 * @param {{family?: string|null, apiPath: string}} entry - A suspended call.
 * @returns {string} Its key.
 * @private
 */
const callKey = (entry) => `${entry.family ?? ""}\u0000${entry.apiPath}`;

/**
 * Lists of suspended calls already found to be one call or several, by the list.
 * @type {WeakMap<Array<object>, boolean>}
 * @private
 */
const ONE_CALL = new WeakMap();

/**
 * Whether every call of a list is the same call for enforcement (see {@link callKey}). A list read again (a placement's
 * matches, shared between reads of the same suspended calls) answers by a lookup.
 * @param {ArrayLike<object>} list - Suspended calls, at least one. The list is not changed afterwards.
 * @returns {boolean} True when they all share one key.
 * @private
 */
function oneCall(list) {
	let one = WeakMapMethods.get(ONE_CALL, list);
	if (one === undefined) {
		const first = list[0];
		let key = null;
		one = true;
		for (let i = 1; i < list.length && one; i++) {
			const entry = list[i];
			// The calls of one function carry the same family and api path: only others are keyed.
			if (entry.family === first.family && entry.apiPath === first.apiPath) continue;
			key ??= callKey(first);
			one = callKey(entry) === key;
		}
		WeakMapMethods.set(ONE_CALL, list, one);
	}
	return one;
}

/**
 * Sets of the entries of a list, by the list.
 * @type {WeakMap<Array<object>, Set<object>>}
 * @private
 */
const LIST_SETS = new WeakMap();

/**
 * The entries of a list kept in another as well, in the first list's order. Lists compared again (shared between reads
 * of the same suspended calls) are looked up in a set made once.
 * @param {Array<object>} list - The entries to keep from.
 * @param {Array<object>} among - The entries to keep. The list is not changed afterwards.
 * @returns {Array<object>} The entries of `list` that are in `among`.
 * @private
 */
function keptAmong(list, among) {
	if (list === among) return list;
	let members = WeakMapMethods.get(LIST_SETS, among);
	if (!members) WeakMapMethods.set(LIST_SETS, among, (members = setFrom(among)));
	return filterList(list, (entry) => SetMethods.has(members, entry));
}

/**
 * Marks a call pinned to the host (`runInContext(..., asHost)`, from `pin.caller()` when the
 * pinned caller is the host) on the running-call stack. Unlike a context-only entry, which is looked
 * through, it answers "no module caller": the pinned callback runs as the host even when a module
 * invoked it synchronously.
 */
const HOST_ENTRY = Symbol("slothlet.callerIdentity.host");

/**
 * The entry of a callback the host registered while calls were in flight (a listener, a resource's scope): the host's,
 * as {@link HOST_ENTRY} is, rather than whichever call is suspended when it runs. Who set it off is kept with it: code
 * runs as the host only where the host started it, so host code a module's call runs through it (its own `emit()`, a
 * host's resource it enters) runs as far as that call may (#1524).
 * @private
 */
class HostCallback {
	/**
	 * @param {object|null} by - The record of the module call running when the callback was run, or null for none.
	 */
	constructor(by) {
		this.by = by;
	}
}

/**
 * Whether an entry is the host's (see {@link HOST_ENTRY} and {@link HostCallback}).
 * @param {*} entry - An entry of a store's synchronously entered stack.
 * @returns {boolean} True for the host's.
 * @private
 */
function isHostEntry(entry) {
	return entry === HOST_ENTRY || inheritsFrom(entry, HostCallback);
}

/**
 * The record of the module call that set a host callback off, when a module's call did (see {@link HostCallback}).
 * @param {*} entry - An entry of a store's synchronously entered stack.
 * @returns {object|null} The record, or null for any other entry and for a callback the host itself set off.
 * @private
 */
function startedBy(entry) {
	return inheritsFrom(entry, HostCallback) && entry.by ? entry.by : null;
}

/**
 * Marks code running as no module (see {@link LiveContextManager#runUnattributed}): a module's call is not executing
 * and the host is not either, so who is calling cannot be told and a permission check fails closed (#597).
 */
const UNATTRIBUTED_ENTRY = Symbol("slothlet.callerIdentity.unattributed");

/**
 * Marks the base store a full reload left behind while calls made before the swap still wait in it (see
 * {@link LiveContextManager#retire}): cleaned up once the last of them settles.
 */
const RETIRE_WHEN_IDLE = Symbol("slothlet.context.retireWhenIdle");

/**
 * A class whose constructor hands back the object it is given, so a subclass can put a private field on an object it did
 * not make (see {@link promiseFlowStamp}).
 * @private
 */
class Adopt {
	/**
	 * @param {object} target - The object.
	 */
	constructor(target) {
		return target;
	}
}

/**
 * A promise's record of the flow it was made in: the store id the active-instance field named, and with permissions on
 * the call it was created in, while it ran synchronously or in a flow such a promise's reaction ran: the flow's starter.
 * A promise made in a `run()` / `scope()` flow also holds that flow's store, so its jobs run in the flow after the
 * `run()` has returned, for as long as the promise lives (see {@link LiveContextManager#reopenFlowStore}). A promise
 * made in a flow the host started carries `hostStarted` (see {@link LiveContextManager#runningFlowHostStarted}), and
 * one made in a run the host opened names the modules whose code was running when it was made (`makers`, with
 * `hostStarted`), or holds the flow to every module when instance code nobody could name made it (`loose`), decided
 * from the stack for that promise alone (see {@link LiveContextManager#runningFlowMakers}).
 * @typedef {string|null|{flow: string|null, starter: object|null, store?: object, generation?: object, hostStarted?: boolean, makers?: Array<object>, loose?: boolean}} PromiseFlowRecord
 * @private
 */

/**
 * The stamp one manager puts on the promises the engine makes while its hooks are installed (see
 * {@link LiveContextManager#holdFlowHooks}). The record is kept in a private field slothlet puts on the promise as the
 * engine makes it: no code but this class's can read or change it, and putting it there costs a promise far less than
 * an entry in a weak map would.
 *
 * Each manager makes its own class, so each has its own private field. Every manager with a live instance installs its
 * own promise hooks, and the engine runs each of them for every promise: with one field shared by all managers, the
 * second manager's stamp on a promise the first had already stamped threw ("Cannot initialize #record twice on the same
 * object") out of the engine's init hook, and a manager would have read flow ids another manager recorded.
 * @returns {Readonly<{stamp: function(Promise<*>, PromiseFlowRecord): void, of: function(Promise<*>): (PromiseFlowRecord|undefined)}>}
 *   Puts a record on a promise, and reads it back (undefined when the promise has none).
 * @private
 */
function promiseFlowStamp() {
	class PromiseFlow extends Adopt {
		/** @type {PromiseFlowRecord} */
		#record;

		/**
		 * Record a promise's flow.
		 * @param {Promise<*>} promise - The promise, as the engine makes it.
		 * @param {PromiseFlowRecord} record - Its flow, or its flow with its starter and, for a `run()` / `scope()`
		 *   flow, its store, or its flow marked as one the host started.
		 */
		constructor(promise, record) {
			super(promise);
			this.#record = record;
		}

		/**
		 * A promise's recorded flow. The record is a private field of the promise object itself (see {@link Adopt}), so
		 * this checks the object for the field: it reads nothing of what the promise settles with and never waits for it.
		 * @param {object} target - The promise object the engine made, as an object carrying the field or not.
		 * @returns {PromiseFlowRecord|undefined} The record; undefined when it has none.
		 */
		static of(target) {
			return #record in target ? target.#record : undefined;
		}

		/**
		 * A settled promise's record, reduced the way a settle reduces it — except that a promise counted toward a load's
		 * generation keeps that generation: its reactions still start work of it, and the job that runs one reads it
		 * from here (see `before`) once the store and starter the record carried are gone (#1041). Everything else the
		 * record carried goes, as any settle lets go.
		 *
		 * Defensive depth: on the engines observed, every reaction job runs on a promise the init hook stamped at
		 * registration — the `then`-derived promise, the implicit promise of an `await` — so no job ever reads the
		 * reduced record of a settled parent. The generation-keeping branch fires on every counted promise's settle,
		 * and nothing reads its effect: it is kept for an engine or a job path that resumes a reaction from the settled
		 * promise itself, where the generation would otherwise be lost and the work the reaction starts would count
		 * toward nothing.
		 * @param {object} target - The promise the engine settled, as an object carrying the field or not.
		 * @returns {void}
		 */
		static settle(target) {
			if (!(#record in target)) return;
			const record = target.#record;
			if (record === null || typeof record !== "object") return;
			if (record.generation !== null && record.generation !== undefined)
				target.#record = { flow: record.flow, starter: null, store: undefined, generation: record.generation };
			else target.#record = record.flow;
		}
	}
	return Objects.freeze({
		stamp: (promise, record) => {
			new PromiseFlow(promise, record);
		},
		of: (promise) => PromiseFlow.of(promise),
		settle: (promise) => PromiseFlow.settle(promise)
	});
}

/**
 * Each instance's `run()` / `scope()` stores the manager has stamped onto promises (see {@link promiseFlowStamp}),
 * weakly, so the instance's shutdown can let go of what a promise that has not settled keeps of them: a promise's own
 * settled hook reduces its record once it settles, but one that never settles — or settles after the shutdown — would
 * otherwise carry the store, and with it the instance, past the shutdown (#1080, #1138).
 * @type {WeakMap<object, Set<WeakRef<object>>>}
 * @private
 */
const STAMPED_STORES = new WeakMap();

/**
 * The stores already recorded in {@link STAMPED_STORES}, so a store stamped on many promises is carried once.
 * @type {WeakSet<object>}
 * @private
 */
const STAMPED_TRACKED = new WeakSet();

/**
 * Drops a collected store's reference from its instance's set (see {@link STAMPED_STORES}).
 * @type {FinalizationRegistry<{set: Set<WeakRef<object>>, ref: WeakRef<object>}>|null}
 * @private
 */
const STAMPED_COLLECTED =
	typeof FinalizationRegistry === "function" && typeof WeakRef === "function"
		? new FinalizationRegistry(({ set, ref }) => SetMethods.delete(set, ref))
		: null;

/**
 * Record a `run()` / `scope()` store the manager stamped onto a promise, so the instance's shutdown can release what an
 * outliving promise keeps of it (see {@link LiveContextManager#releaseModuleLoadStores}).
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
	if (STAMPED_COLLECTED !== null) FinalizationRegistryMethods.register(STAMPED_COLLECTED, store, { set: stores, ref }, store);
}

/**
 * The identity of code running as no module: none, and not the host's either, so enforcement fails closed (#597).
 * @type {Readonly<{currentWrapper: null, callerWrapper: null, unresolved: true}>}
 * @private
 */
const UNATTRIBUTED_IDENTITY = Objects.freeze({ currentWrapper: null, callerWrapper: null, unresolved: true });

/**
 * How many settle hooks slothlet has installed on the engine (see {@link PROMISE_HOOKS}) and not yet stopped.
 * @type {number}
 * @private
 */
let settleHooks = 0;

/**
 * How many settle hooks slothlet has installed on the engine to follow promises and not yet stopped, for a test that
 * checks a followed promise is let go.
 * @returns {number} The count.
 * @internal
 * @example
 * settleHookCount(); // 0 while no promise is followed
 */
export function settleHookCount() {
	return settleHooks;
}

/**
 * The functions of the engine's promise hooks slothlet calls, as they were when slothlet loaded.
 * @typedef {object} CapturedPromiseHooks
 * @property {function(function(Promise): void): function(): void} onSettled - Installs a hook run when any promise settles; returns what stops it.
 * @property {function(object): function(): void} [createHook] - Installs a set of promise hooks; returns what stops them. Absent where the engine has none.
 * @private
 */

/**
 * The engine's promise hooks, where the platform has them (Node), for following a promise without reacting to it.
 * @type {CapturedPromiseHooks|null}
 * @private
 */
const PROMISE_HOOKS = (() => {
	try {
		const hooks = Processes.getBuiltinModule?.("node:v8")?.promiseHooks;
		if (!hooks) return null;
		// Its functions taken now: `promiseHooks` is an object of Node's that code can change later.
		const onSettled = hooks.onSettled;
		const createHook = hooks.createHook;
		return Objects.freeze({
			createHook: typeof createHook === "function" ? (callbacks) => createHook(callbacks) : undefined,
			onSettled: (hook) => {
				const stop = onSettled(hook);
				settleHooks++;
				let stopped = false;
				return () => {
					if (!stopped) settleHooks--;
					stopped = true;
					stop();
				};
			}
		});
	} catch {
		// A platform without the builtin follows promises by reacting to them instead.
		return null;
	}
})();

/**
 * The `createHook` of {@link PROMISE_HOOKS}, read once at load: what records which call a flow was started in once that
 * call has returned (see {@link LiveContextManager#runningFlowStarter}). Null where there is none (a browser).
 * @type {Function|null}
 * @private
 */
const CREATE_PROMISE_HOOK = typeof PROMISE_HOOKS?.createHook === "function" ? PROMISE_HOOKS.createHook : null;

/**
 * The promises being followed (see {@link runtime_followSettled}), with what to run once each settles and the instance
 * each follow is for. Held weakly: a promise nothing else holds can never settle, and is let go with what it would run.
 * @type {WeakMap<Promise<unknown>, Array<{family: string|null, onSettled: function(): void}> & {ref: WeakRef<Promise<unknown>>|null, families: Set<string>}>}
 * @private
 */
const FOLLOWED = new WeakMap();

/**
 * How many promises are being followed: the settle hook is installed while any is.
 * @type {number}
 * @private
 */
let followedCount = 0;

/**
 * The promises followed for each instance, so its follows are dropped when it shuts down.
 * @type {Map<string, Set<WeakRef<Promise<unknown>>>>}
 * @private
 */
const FOLLOWED_BY_FAMILY = new Map();

/**
 * A followed promise collected before it settled: it never will, so it stops counting, and what was to run once it
 * settled runs now (#597). Code that held the promise can no longer react to it, so the call it completes is over: a
 * suspended call's entry is released within a collection, never left pending for the life of the instance. This bounds
 * a promise followed as pending only because its state could not be read without running code of its own (see
 * {@link runtime_promiseState}), though it had settled already.
 * @type {FinalizationRegistry<{families: Set<string>, ref: WeakRef<Promise<unknown>>|null, follows: Array<{family: string|null, onSettled: function(): void}>}>|null}
 * @private
 */
const FOLLOWED_COLLECTED =
	typeof FinalizationRegistry === "function"
		? new FinalizationRegistry(({ families, ref, follows }) => {
				runtime_forgetRef(families, ref);
				runtime_unfollowed();
				// Pinned as the scheduler patch pins it: this runs on the host's queueMicrotask as it was when slothlet loaded.
				for (let ofIndex = 0, ofList = follows; ofIndex < ofList.length; ofIndex++) {
					const { onSettled } = ofList[ofIndex];
					queueMicrotask(pinToCurrentCaller(onSettled));
				}
			})
		: null;

/**
 * Stops the settle hook; installed only while a promise is followed.
 * @type {?function(): void}
 * @private
 */
let stopFollowing = null;

/**
 * Count one followed promise as no longer followed, stopping the settle hook once none is.
 * @returns {void}
 * @private
 */
function runtime_unfollowed() {
	followedCount = Math.max(0, followedCount - 1);
	if (followedCount === 0 && stopFollowing) {
		const stop = stopFollowing;
		stopFollowing = null;
		stop();
	}
}

/**
 * Stop following promises for an instance that shut down: what they would run belongs to it, and a promise that never
 * settles would otherwise keep the settle hook installed, and the instance's stores alive, for the life of the process.
 * @param {string} family - The instance.
 * @returns {void}
 * @private
 */
function runtime_unfollowInstance(family) {
	const refs = MapMethods.get(FOLLOWED_BY_FAMILY, family);
	if (!refs) return;
	MapMethods.delete(FOLLOWED_BY_FAMILY, family);
	for (const ref of setValues(refs)) {
		const promise = WeakRefMethods.deref(ref);
		const follows = promise && WeakMapMethods.get(FOLLOWED, promise);
		if (!follows) continue;
		SetMethods.delete(follows.families, family);
		const kept = filterList(follows, (follow) => follow.family !== family);
		if (kept.length) {
			Reflect.apply(ArrayMethods.splice, undefined, concatLists([follows], concatLists([0, follows.length], kept)));
			continue;
		}
		WeakMapMethods.delete(FOLLOWED, promise);
		runtime_forgetRef(follows.families, follows.ref);
		FOLLOWED_COLLECTED == null ? undefined : FinalizationRegistryMethods.unregister(FOLLOWED_COLLECTED, follows);
		runtime_unfollowed();
	}
}

/**
 * Whether the inspector reads a function's name and runs `instanceof` against it without running code of anyone's: not a
 * Proxy, its name a plain value, its `prototype` its own plain value, and `instanceof` answered by the realm's own
 * `Function.prototype[Symbol.hasInstance]`.
 * @param {Function} fn - A constructor a promise's prototype chain names.
 * @param {object} realmFunctionPrototype - The promise's realm's `Function.prototype`.
 * @returns {boolean} True when it does.
 * @private
 */
function runtime_inertConstructor(fn, realmFunctionPrototype) {
	const prototype = Objects.getOwnPropertyDescriptor(fn, "prototype");
	if (!prototype || !("value" in prototype)) return false;
	let nameSeen = false;
	for (let link = fn; link !== null; link = Objects.getPrototypeOf(link)) {
		if (util.types.isProxy(link)) return false;
		const name = nameSeen ? undefined : Objects.getOwnPropertyDescriptor(link, "name");
		if (name) {
			if (!("value" in name) || (typeof name.value === "string" && RegExpMethods.exec(/[{<]/, name.value) !== null)) return false;
			nameSeen = true;
		}
		const hasInstance = Objects.getOwnPropertyDescriptor(link, Symbol.hasInstance);
		if (hasInstance) return link === realmFunctionPrototype && "value" in hasInstance;
	}
	return true;
}

/**
 * Whether the inspector can print a promise without running code of anyone's (#597): no Proxy along its prototype chain,
 * no accessor of its own and only primitive values of its own, every `constructor` and `Symbol.toStringTag` along the
 * chain a plain value, and every constructor named {@link runtime_inertConstructor inert}. A subclass's promise, or
 * one of another realm, passes as a native one does.
 * @param {Promise<unknown>} promise - A native promise.
 * @returns {boolean} True when it can.
 * @private
 */
function runtime_inspectablePromise(promise) {
	for (let ofIndex = 0, ofList = Reflect.ownKeys(promise); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		const own = Objects.getOwnPropertyDescriptor(promise, key);
		if (!("value" in own)) return false;
		if ((typeof own.value === "object" && own.value !== null) || typeof own.value === "function") return false;
	}
	const chain = [];
	for (let link = promise; link !== null; link = Objects.getPrototypeOf(link)) {
		if (util.types.isProxy(link)) return false;
		listPush(chain, link);
	}
	// The realm's `Object.prototype` ends the chain; its constructor's prototype is the realm's `Function.prototype`.
	const realmObject = Objects.getOwnPropertyDescriptor(chain[chain.length - 1], "constructor");
	if (!realmObject || typeof realmObject.value !== "function" || util.types.isProxy(realmObject.value)) return false;
	const realmFunctionPrototype = Objects.getPrototypeOf(realmObject.value);
	for (let ofIndex = 0, ofList = chain; ofIndex < ofList.length; ofIndex++) {
		const link = ofList[ofIndex];
		const tag = Objects.getOwnPropertyDescriptor(link, Symbol.toStringTag);
		if (tag && (!("value" in tag) || (typeof tag.value === "string" && RegExpMethods.exec(/[{<]/, tag.value) !== null))) return false;
		const constructor = Objects.getOwnPropertyDescriptor(link, "constructor");
		if (!constructor) continue;
		if (!("value" in constructor)) return false;
		if (typeof constructor.value === "function" && !runtime_inertConstructor(constructor.value, realmFunctionPrototype)) return false;
	}
	return true;
}

/**
 * A promise's state, read without reacting to it and without running code of anyone's: `"unknown"` for one whose state
 * cannot be read that way (see {@link runtime_inspectablePromise}). Its constructor's name and tag hold no brace, so the
 * first brace the inspector prints opens its state.
 * @param {Promise<unknown>} promise - A native promise.
 * @returns {"pending"|"settled"|"unknown"} Its state.
 * @private
 */
function runtime_promiseState(promise) {
	try {
		if (!runtime_inspectablePromise(promise)) return "unknown";
		const text = util.inspect(promise, { depth: 0, customInspect: false, showProxy: false, getters: false });
		const brace = typeof text === "string" ? StringMethods.indexOf(text, "{") : ArrayMethods.indexOf(text, "{");
		if (brace === -1) return "unknown";
		return RegExpMethods.exec(
			/^\{\s*<pending>\s*(?:,|\})/,
			typeof text === "string" ? StringMethods.slice(text, brace) : copyList(text, brace)
		) !== null
			? "pending"
			: "settled";
	} catch {
		// An inspector that cannot read it says nothing of its state.
		return "unknown";
	}
}

/**
 * Run `onSettled` once a promise settles, without reacting to it (#597): a reaction would mark a rejection handled
 * that the code returning the promise left unhandled, or derive a promise of slothlet's that rejects unobserved where
 * the code handled its own. Uses the engine's promise hooks, installed only while something is followed.
 * @param {Promise<unknown>} promise - The promise.
 * @param {function(): void} onSettled - Runs in a microtask after it settles.
 * @param {string|null} [family=null] - The instance the follow is for: dropped when it shuts down.
 * A promise whose state cannot be read without running code of someone else's is followed as pending: reacting to it
 * instead would derive a promise that rejects unobserved. Were it settled already, `onSettled` runs once the promise is
 * collected (see {@link FOLLOWED_COLLECTED}), or when the instance shuts down, whichever comes first.
 * @returns {boolean} False where the platform cannot follow a promise without reacting to it.
 * @private
 */
function runtime_followSettled(promise, onSettled, family = null) {
	if (typeof PROMISE_HOOKS?.onSettled !== "function") return false;
	if (runtime_promiseState(promise) === "settled") {
		// Pinned as the scheduler patch pins it: this runs on the host's queueMicrotask as it was when slothlet loaded.
		queueMicrotask(pinToCurrentCaller(onSettled));
		return true;
	}
	let follows = WeakMapMethods.get(FOLLOWED, promise);
	if (!follows) {
		const ref = typeof WeakRef === "function" ? new WeakRef(promise) : null;
		follows = Objects.assign([], { ref, families: new Set() });
		WeakMapMethods.set(FOLLOWED, promise, follows);
		followedCount++;
		FOLLOWED_COLLECTED == null
			? undefined
			: FinalizationRegistryMethods.register(FOLLOWED_COLLECTED, promise, { families: follows.families, ref, follows }, follows);
	}
	listPush(follows, { family, onSettled });
	if (follows.ref && family !== null && !SetMethods.has(follows.families, family)) {
		SetMethods.add(follows.families, family);
		let refs = MapMethods.get(FOLLOWED_BY_FAMILY, family);
		if (!refs) MapMethods.set(FOLLOWED_BY_FAMILY, family, (refs = new Set()));
		SetMethods.add(refs, follows.ref);
	}
	stopFollowing ??= PROMISE_HOOKS.onSettled((settled) => {
		const done = WeakMapMethods.get(FOLLOWED, settled);
		if (!done) return;
		WeakMapMethods.delete(FOLLOWED, settled);
		FOLLOWED_COLLECTED == null ? undefined : FinalizationRegistryMethods.unregister(FOLLOWED_COLLECTED, done);
		runtime_forgetRef(done.families, done.ref);
		runtime_unfollowed();
		// Pinned as the scheduler patch pins it: this runs on the host's queueMicrotask as it was when slothlet loaded.
		for (let i = 0; i < done.length; i++) queueMicrotask(pinToCurrentCaller(done[i].onSettled));
	});
	return true;
}

/**
 * Drop a followed promise's reference from the instances it was followed for.
 * @param {Set<string>} families - The instances.
 * @param {WeakRef<Promise<unknown>>|null} ref - The reference.
 * @returns {void}
 * @private
 */
function runtime_forgetRef(families, ref) {
	if (!ref) return;
	for (const family of setValues(families)) {
		const refs = MapMethods.get(FOLLOWED_BY_FAMILY, family);
		if (!refs) continue;
		SetMethods.delete(refs, ref);
		if (!SetMethods.size(refs)) MapMethods.delete(FOLLOWED_BY_FAMILY, family);
	}
}

/**
 * How a suspended call with no wrapper (one pinned to the host) is described: no file, so no frame
 * can be placed on it.
 * @type {Readonly<object>}
 * @private
 */
const NO_CALL = Objects.freeze({
	filePath: null,
	comparablePath: "",
	realComparablePath: null,
	locations: null,
	moduleID: null,
	apiPath: "",
	fnName: "",
	fnNames: []
});

/**
 * The live manager that most recently registered the EventEmitter hooks.
 *
 * The helper's hooks are module-level, matching the existing context-checker registration, so a
 * pinned listener resolves the manager through this rather than capturing `this` — the listener can
 * outlive the call that registered it.
 * @type {LiveContextManager|null}
 * @private
 */
let liveContextManagerRef = null;

/**
 * Live bindings context manager (direct global state)
 * Uses direct instance tracking without AsyncLocalStorage overhead.
 *
 * Concurrency: the active instance is tracked in a single field ({@link LiveContextManager#currentInstanceID}),
 * carried into every callback registered through a boundary slothlet patches (see `carryFlow` in
 * {@link LiveContextManager#registerEventEmitterContextChecker}) and, in Node, across every promise job by V8's
 * promise hooks (see {@link LiveContextManager#holdFlowHooks}), so interleaved `run()` / `scope()` flows each see their
 * own store. No `node:async_hooks` is used. Without promise hooks (a browser) the code after a bare `await` is not
 * carried while flows interleave. See docs/CONTEXT-PROPAGATION.md.
 * @public
 */

/**
 * A walk of frames, lean where the capture offers it, that reads nothing module code can replace: an array's elements by
 * the array iterator's `next` taken at load, and a capture's through the walk it hands out (frame placement's captures
 * step their generator with the functions taken at load).
 * @param {Iterable<object>} frames - An array of frames, or a capture.
 * @returns {Iterable<object>} The frames.
 * @private
 */
function framesOf(frames) {
	if (Arrays.isArray(frames)) return listSteps(frames);
	return typeof frames.lean === "function" ? frames.lean() : frames[Symbol.iterator]();
}

/**
 * Run a `run()` / `scope()` callback, waiting for what it returns (see {@link LiveContextManager#runFlowBody}). Its frame,
 * synchronous or an `await` further out, marks code that runs as part of a `run()` / `scope()` callback.
 * @param {Function} fn - The callback.
 * @param {Array<*>} args - Its arguments.
 * @returns {Promise<*>} What it returned.
 * @private
 */
async function slothlet_liveRunBody(fn, args) {
	return await Reflect.apply(fn, undefined, args);
}

/**
 * The fields of a store that name the call running on it and its caller, which a flow apart from every call has none of
 * (see {@link LiveContextManager#runLoadApart}).
 * @type {ReadonlyArray<string>}
 */
const IDENTITY_FIELDS = Objects.freeze(["currentWrapper", "callerWrapper", "currentCeiling", "callerCeiling", "record"]);

/**
 * What a resource scope's callback hands the pin it runs in instead of a promise the pin is not to hold its state for
 * (see {@link LiveContextManager#runScope}): the scope's entry takes the callback's result from the manager.
 * @type {symbol}
 */
const SCOPE_RESULT = Symbol("slothlet.resourceScope.result");

/**
 * How many frames are read to find a `run()` / `scope()` callback the code running now is part of.
 * @type {number}
 */
const RUN_BODY_FRAMES = 200;

/**
 * What releases each counted promise as its run's work, until it settles (see {@link countPromise}).
 * @type {WeakMap<Promise<unknown>, Function>}
 * @private
 */
const COUNTED_PROMISES = new WeakMap();

/**
 * Count a promise made in a `run()` / `scope()` flow as the run's work until it settles, or until it is collected
 * unsettled: nothing can settle it then, so nothing it would run can run.
 * @param {Promise<unknown>} promise - The promise.
 * @param {object|null|undefined} record - The run's record.
 * @returns {void}
 * @private
 */
function countPromise(promise, record) {
	const release = holdRunWorkOnce(record);
	if (release === null) return;
	WeakMapMethods.set(COUNTED_PROMISES, promise, release);
	// The release is the registration's token too, so settling unregisters it (see promiseSettled).
	releaseWhenCollected(promise, release, release);
}

/**
 * A promise settled: when it was counted, its run's count goes down.
 * @param {Promise<unknown>} promise - The promise.
 * @returns {void}
 * @private
 */
function promiseSettled(promise) {
	const release = WeakMapMethods.get(COUNTED_PROMISES, promise);
	if (release === undefined) return;
	WeakMapMethods.delete(COUNTED_PROMISES, promise);
	// What waits for the promise to be collected goes now: it would stay until a macrotask, which code awaiting runs back
	// to back never lets pass.
	stopReleaseWhenCollected(release);
	release();
}

export class LiveContextManager {
	/**
	 * Runtime identity, checked instead of the class name (a minified bundle renames classes).
	 * @type {"live"}
	 */
	kind = "live";

	/**
	 * The active-instance field as last written. Calls restore it in settle order, not entry order, so
	 * once calls overlap it can name an instance none of whose calls is running; readers go through
	 * {@link LiveContextManager#currentInstanceID}, which resolves past that.
	 * @type {string|null}
	 */
	#activeID = null;

	/**
	 * How many calls are executing synchronously right now, across every instance. While any is, the
	 * field is exact: it was set by the innermost entry, and a settle — the only out-of-order write —
	 * runs in a later job, never in the middle of synchronous code.
	 * @type {number}
	 */
	#syncDepth = 0;

	/**
	 * Stores with at least one suspended call, across every instance.
	 * @type {Set<object>}
	 */
	#busyStores = new Set();

	/**
	 * The flow stores of the loads apart (see {@link LiveContextManager#runLoadApart}) running now, each with the module
	 * whose files its load is loading. Membership is the mark itself: a store in here is a load apart's flow, and its
	 * code reads as its `definer` under no caller (see {@link LiveContextManager#loadApartEntry}). The manager's own
	 * state, not a field on the store — a store is the framework's record of a flow, and no framework name belongs on
	 * the surface a consumer can reach. A load that settles takes its store out (see {@link LiveContextManager#runLoadApart});
	 * one that never settles is collected with its store.
	 * @type {WeakMap<object, {definer: object|null}>}
	 */
	#loadAparts = new WeakMap();

	/**
	 * Counts every change to any store's suspended calls, so the candidates read from a set of them are made again only
	 * after it changed (see {@link LiveContextManager#candidatesOf}).
	 * @type {number}
	 */
	#suspendedVersion = 0;

	/**
	 * The candidates last made from each set of suspended calls, with the version they were made at.
	 * @type {WeakMap<Set<object>, {version: number, candidates: ArrayLike<object>, unattributed: boolean}>}
	 */
	#candidateLists = new WeakMap();

	/**
	 * The promises a leaf's call handed back (see runInContext's `attribute`), with the store it ran on and the caller
	 * identity resolved when it was entered: reactions registered on one are pinned to that caller (see `forResult` in
	 * registerEventEmitterContextChecker), and one no reaction needs is handed on as it is (see {@link LiveContextManager#ownsResult}).
	 * @type {WeakMap<Promise<unknown>, {store: object, identity: object|null}>}
	 */
	#callResults = new WeakMap();

	/**
	 * The resource scopes running now, innermost last (see {@link LiveContextManager#pinScope}).
	 * @type {Array<object>}
	 */
	#scopes = [];

	/**
	 * The state a resource scope was entered from, handed from the scope's entry to the code the pin runs inside it.
	 * @type {object|null}
	 */
	#pendingScope = null;

	/**
	 * Whether a resource scope is being told right now, so the frame reading it does is not told again.
	 * @type {boolean}
	 */
	#tellingScope = false;

	/**
	 * What a resource scope's callback returned, handed past the pin it ran in (see {@link SCOPE_RESULT}).
	 * @type {*}
	 */
	#scopeResult = undefined;

	/**
	 * While {@link LiveContextManager#pinScope} pins a callback: what it was pinned to (false until a pin is made).
	 * Null otherwise.
	 * @type {object|false|null}
	 */
	#pinSource = null;

	/**
	 * The live instances with permissions on: while there are any, the promise hooks also record who started a flow.
	 * @type {number}
	 */
	#flowStarterInstances = 0;

	/**
	 * The live instances: while there are any, the promise hooks that carry each flow across its promise jobs are
	 * installed (see {@link LiveContextManager#holdFlowHooks}).
	 * @type {number}
	 */
	#flowHookInstances = 0;

	/**
	 * Removes the promise hooks, while they are installed.
	 * @type {Function|null}
	 */
	#stopFlowHooks = null;

	/**
	 * The stamp this manager's promise hooks put on promises, its own so another manager's hooks never meet it.
	 * @type {ReturnType<typeof promiseFlowStamp>}
	 */
	#promiseFlow = promiseFlowStamp();

	/**
	 * The starter of the flow whose promise reaction is running.
	 * @type {object|null}
	 */
	#runningStarter = null;

	/**
	 * Whether the flow whose promise reaction is running is one the host started: a promise made inside a call
	 * slothlet entered as the host carries the mark, and so does every promise made in a reaction of one, so the
	 * mark travels down the flow's await chain. Code of the instance picking up in such a flow stays the host's
	 * (see {@link LiveContextManager#runningFlowHostStarted}): the hooks carry the answer the stack cannot, for a
	 * reaction that runs with no awaiting frame below it.
	 * @type {boolean}
	 */
	#runningHostFlow = false;

	/**
	 * The modules whose code was running when the promise whose reaction is running was made, together with the
	 * makers the reaction's own record named (#1979): the promise hooks carry the answer past the awaits, where the
	 * stack cannot, so a promise made in the reaction is held to them as well (see
	 * {@link LiveContextManager#runningFlowMakers}). Read per promise, from the stack alone: no answer is shared by
	 * the promises of a run.
	 * @type {Array<object>|null}
	 */
	#runningMakers = null;
	// Whether the job running is a callback Node runs that instance code registered (see the
	// pinner's registration): it opens no run of the host's (#1979). Carried across the job's own
	// `await`s through its promise records, as `makers` and `loose` are.
	#runningHanded = false;

	/**
	 * Whether the flow whose promise reaction is running is one instance code nobody can name started (a load's or
	 * helper's top level, evaluated or foreign code, #1979): what it makes stays held to every module of the
	 * instance, carried from job to job, whatever the stack names later — no promise of a host-opened run shares
	 * another's answer, and none of them is held by the run's marker alone.
	 * @type {boolean}
	 */
	#runningLoose = false;

	/**
	 * The load's generation whose counted promise a reaction of it runs in, for the promises the reaction makes (see
	 * `countPromise`): set from the stamp the reaction's promise carries, and put back when the job ends.
	 * @type {object|null}
	 */
	#countingGeneration = null;

	/**
	 * The active-instance field as it was when each running promise job began, put back when the job ends.
	 * @type {Array<string|null>}
	 */
	#jobOuter = [];

	/**
	 * How many promise jobs are running inside one another (at most one: the engine runs them from an empty stack).
	 * @type {number}
	 */
	#jobDepth = 0;

	/**
	 * For each running promise job, the `run()` / `scope()` store it put back among the instances for its run (see
	 * {@link LiveContextManager#reopenFlowStore}), or null.
	 * @type {Array<object|null>}
	 */
	#jobReopened = [];

	/**
	 * For each running promise job, the counted generation its reaction inherited (see {@link #countingGeneration}),
	 * put back when the job ends.
	 * @type {Array<object|null>}
	 */
	#jobGeneration = [];

	/**
	 * For each running promise job, the stores the host's standing was pushed onto for it (see
	 * {@link LiveContextManager#enterHost}), or null: the job carries on code the host's own code ran in a resource's
	 * scope with the host's standing (see {@link LiveContextManager#settleScope}), so it runs as the host as well.
	 * @type {Array<object[]|null>}
	 */
	#jobHost = [];

	/**
	 * Whether the promise job running now carries on the host's own code from a resource's scope (see
	 * {@link LiveContextManager#jobHost}): a promise it makes carries that on in turn.
	 * @type {boolean}
	 */
	#runningHost = false;

	/**
	 * The instance whose host standing the promise job running now carries on (see
	 * {@link LiveContextManager#runningHost}), or null.
	 * @type {string|null}
	 */
	#runningHostFamily = null;

	/**
	 * Whether the promises a `run()` / `scope()` makes are counted as its work (see `watchRuns` in
	 * `helpers/flow-stores`): while any run is live and the promise hooks are installed.
	 * @type {boolean}
	 */
	#countingWork = false;

	/**
	 * What stops the promise hook that tells when a counted promise settles, while {@link LiveContextManager#countingWork}.
	 * @type {Function|null}
	 */
	#stopSettledHook = null;

	/**
	 * Whether the manager watches runs (see `watchRuns` in `helpers/flow-stores`).
	 * @type {boolean}
	 */
	#watchingRuns = false;

	/**
	 * The marks {@link LiveContextManager#runMarked} has carried, so a store's are found (see
	 * {@link LiveContextManager#carryMarks}).
	 * @type {Set<symbol>}
	 * @private
	 */
	#markKeys = new Set();

	/**
	 * How many flows {@link LiveContextManager#runMarked} has opened, which names each one's store.
	 * @type {number}
	 * @private
	 */
	#markFlows = 0;

	constructor() {
		this.instances = new Map(); // instanceID → context data
	}

	/**
	 * Whether a flow a call starts carries that call however long it runs: not here. Once the call that started an
	 * async function has returned, nothing says which call that was when the function picks up again (see
	 * frameDefiner in frame-placement).
	 * @type {boolean}
	 * @internal
	 */
	get carriesFlowCaller() {
		return false;
	}

	/**
	 * Whether each flow is carried across its promise jobs (the code after an `await`, a reaction) by the engine's
	 * promise hooks: in Node while a live instance exists. Then the active-instance field names the flow the code running
	 * now is part of, and slothlet puts it back as soon as the synchronous code that set it returns. Without promise hooks
	 * (a browser) the field keeps naming the last `run()` / `scope()` entered until it returns, so that its own code after
	 * a bare `await` can find it.
	 * @type {boolean}
	 * @private
	 */
	get #carriesAwaits() {
		return this.#stopFlowHooks !== null;
	}

	/**
	 * The call that started the flow running now, once that call has returned: the module call the promise whose
	 * reaction is running was created in, directly or in a flow it started. Null for a flow the host started, and where
	 * Node's promise hooks are not available (a browser), or no live instance has permissions on.
	 * @returns {{wrapper: object, ceiling?: object|ReadonlyArray<object>|null}|null} The starting call's record.
	 * @internal
	 */
	runningFlowStarter() {
		return this.#runningStarter;
	}

	/**
	 * Whether the flow whose promise reaction is running is one the host started: its own call into the api, awaited
	 * in its own code, or a reaction of such a call. The promise hooks carry the answer past the awaits, where the
	 * stack cannot — a reaction that resumes with no awaiting frame below it (docs/PERMISSIONS.md, "A flow no call
	 * waits for": a flow the host started itself stays the host's). True only where the hooks stamp the mark, so a
	 * flow whose starter was never told stays as it was.
	 * @returns {boolean} True when the running reaction is the host's own flow's.
	 * @internal
	 */
	runningFlowHostStarted() {
		return this.#runningHostFlow;
	}

	/**
	 * The modules whose code was running when the promise whose reaction is running was made, together with the
	 * makers the reaction's own record named (see the `#runningMakers` field): the flow the promise carries is held
	 * to them as well, past the awaits, where the stack cannot name them (#1979). Read per promise, from the stack
	 * alone: no answer is shared by the promises of a run.
	 * @returns {Array<object>|null} The makers, or null when the promise was made by the host's own code.
	 * @internal
	 */
	runningFlowMakers() {
		return this.#runningMakers;
	}

	/**
	 * Count a live instance, installing the engine's promise hooks for the first (Node; a browser has none). Each promise
	 * records the flow it was made in, the store the active-instance field names then, and each of its jobs runs in that
	 * flow: a `run()` / `scope()` waiting at an `await` picks up in its own store whichever flow was entered last, and
	 * code outside every flow never sees one. With permissions on (see {@link LiveContextManager#holdFlowStarters}) the
	 * record also names the call that started the flow.
	 * @returns {void}
	 * @private
	 */
	#holdFlowHooks() {
		this.#flowHookInstances++;
		if (this.#stopFlowHooks || !CREATE_PROMISE_HOOK) return;
		if (!this.#watchingRuns) {
			this.#watchingRuns = true;
			watchRuns((live) => this.#countRunWork(live));
		}
		const manager = this;
		const promiseFlow = this.#promiseFlow;
		this.#stopFlowHooks = Reflect.apply(CREATE_PROMISE_HOOK, PROMISE_HOOKS, [
			{
				// The flow the promise is made in. With permissions on, a promise made while a module's call runs
				// synchronously is also that call's; one made in a reaction of a flow a call started is that flow's.
				// Anything else (the host's own, with no call running) records no starter.
				init(promise) {
					// The record a promise is stamped with carries whether the job it is made in was handed on by
					// instance code (see the pinner's registration): what that job opens is no run of the host's,
					// and its own `await`s carry the mark the way they carry `makers` and `loose` (#1979).
					const stampHeld = (stamped, record) => {
						// Cloned, never mutated in place: some records are cached per store (a load's `__promiseRecord`),
						// and a mark left on a cached record would outlive the job that carried it.
						if (record !== null && typeof record === "object" && manager.#runningHanded && record.handed !== true)
							record = { ...record, handed: true };
						promiseFlow.stamp(stamped, record);
					};
					// Inside a resource scope whose code has read nothing yet, the scope is told now, as a read would tell it
					// (see settleScope): the maker's own code keeps the pin, so its promise carries the maker's flow past an
					// `await`; anyone else's code takes the pin back out, and its promise carries the flow the resource was
					// used in. A scope that cannot be told from here holds no pin across the `await`.
					const scopes = manager.#scopes;
					const scope = scopes.length === 0 ? null : scopes[scopes.length - 1];
					let flow = manager.#activeID;
					if (scope !== null && !scope.own && !scope.swapped) {
						if (!manager.#tellingScope) manager.#settleScope();
						if (!scope.own && !scope.swapped && manager.#tellingScope) flow = scope.before;
						else flow = manager.#activeID;
					}
					// The host's own code, run in a resource's scope with the host's standing, or a job that carries it on: what
					// runs after its `await` carries that standing on, unless a module's call is running synchronously now.
					const hostScope = scope !== null && scope.host !== null;
					let host = hostScope || manager.#runningHost;
					if (host && manager.#syncDepth > 0 && flow !== null) {
						const entered = MapMethods.get(manager.instances, flow)?.__enteredCalls;
						const top = entered?.[entered.length - 1];
						if (top !== undefined && (!isHostEntry(top) || startedBy(top) !== null)) host = false;
					}
					const hostFamily = hostScope ? scope.family : manager.#runningHostFamily;
					// A run() / scope() flow's promise holds the flow's store, so a job of it can still run there once the
					// run() has returned and its store has left the instances (see reopenFlowStore).
					const flowStore = flow === null ? undefined : MapMethods.get(manager.instances, flow);
					const held = flowStore !== undefined && flowStore.parentInstanceID ? flowStore : undefined;
					// A promise of the run's flow keeps the run's store for as long as the promise lives; Node's module-load
					// cache keeps some of those promises for the life of the process, so the store is tracked for the
					// instance's shutdown to release (see releaseModuleLoadStores).
					if (held !== undefined) trackStampedStore(held);
					// Until it settles, the promise is work of the run it was made in (see holdRunWork). A promise the load's
					// top level made, outside every run, is work of the load's generation until it settles, and so is one made
					// in a reaction of such a promise (#1041): the async runtime counts both through the load's store, so live
					// answers the same. The load's record is read from the stack while the load runs, and from the stamp a
					// counted promise carries once it does not (a reaction that outlives its load, a top-level await).
					let counted = null;
					if (held !== undefined) {
						if (manager.#countingWork) countPromise(promise, held[RUN_COPY] ?? held[GENERATION_RECORD]);
					} else {
						const inherited = manager.#countingGeneration;
						const generation =
							inherited !== null && inherited !== undefined
								? inherited
								: manager.#countingWork && SetMethods.size(manager.#loads) !== 0
									? (loadOnStack(manager.#loads)?.[GENERATION_RECORD] ?? null)
									: null;
						if (generation !== null && manager.#countingWork) {
							countPromise(promise, generation);
							counted = generation;
						}
					}
					if (manager.#flowStarterInstances === 0 && !(held !== undefined && held[HOST_RUN_STORE] === true)) {
						// One record per store, shared by its promises: it never changes. A promise counted toward a load's
						// generation carries the record, so a reaction of it counts toward the same generation (see before).
						// A store of a run the host opened is left out: its promises are answered per promise below, never
						// from the store's marker — a promise a module's code made in the run would otherwise share the
						// host's standing (#1979). The record here says so for no store: a run a module opened is not the
						// host's, and the hold to every module keeps applying to what its promises start.
						stampHeld(
							promise,
							held !== undefined
								? (held.__promiseRecord ??= { flow, starter: null, store: held, hostStarted: false })
								: counted !== null
									? { flow, starter: null, store: undefined, generation: counted }
									: flow
						);
						return;
					}
					// Only a promise the host's own code makes carries the standing on: the code of a module's that called the
					// host's code, and goes on in the scope once it has returned, runs as that module after its `await`.
					if (host && manager.#hostCodeNow(hostFamily)) {
						stampHeld(promise, { flow, starter: null, store: held, generation: counted, host: true, family: hostFamily });
						return;
					}
					let starter = manager.#runningStarter;
					// A promise made inside a call slothlet entered as the host is one of the host's own flow, and so is
					// one made in a reaction of such a promise: the mark travels down the flow's await chain, and code
					// picking up in the flow stays the host's (see runningFlowHostStarted). A promise a module's call
					// made synchronously inside it is that call's, and its starter wins.
					let hostStarted = manager.#runningHostFlow;
					// Whether code runs as no module here (an unattributed entry): what it makes is held to every module
					// in a run the host opened too (#1979).
					let entryLoose = false;
					if (manager.#syncDepth > 0) {
						const entered = MapMethods.get(manager.instances, flow)?.__enteredCalls;
						const top = entered?.[entered.length - 1];
						const by = startedBy(top);
						if (by !== null) {
							// A callback a module's call set off: the module's flow, not one the host started.
							starter = by.wrapper ? by : null;
							hostStarted = false;
						} else if (isHostEntry(top)) {
							starter = null;
							hostStarted = true;
						} else if (top === UNATTRIBUTED_ENTRY) {
							// Code runs as no module here (a build, or a load-pinned listener whose owner is not known
							// yet): what it makes is its own work, not the host's flow it inherited, so the hold to every
							// module keeps applying to what its promises start.
							starter = null;
							hostStarted = false;
							entryLoose = true;
						} else if (top === null) {
							// An identity unresolved where the flow was captured (runInFlow): the entry is a looked-through
							// one, never the host's, and the inherited mark does not travel into it.
							hostStarted = false;
						} else if (top?.wrapper) starter = top;
					}
					if (starter) {
						const record = { flow, starter, store: held, generation: counted };
						stampHeld(promise, record);
						// The record's starter is the call's record, whose wrapper leads back to the instance. The promise's
						// own settled hook reduces the record to the flow once the promise settles, so a promise the engine
						// keeps after that — the one a module was loaded with, in Node's load cache — carries the flow only.
					} else if (hostStarted && held === undefined && counted === null) {
						// The host's own flow, told apart from one code runs as no module in (a load's), whose work stays
						// held to every module of the instance. A reaction of a promise whose record named makers keeps
						// them: its flow is held to them past the run's end too, where no store carries it (#1979).
						stampHeld(
							promise,
							manager.#runningMakers === null
								? { flow, starter: null, hostStarted: true }
								: { flow, starter: null, hostStarted: true, makers: copyList(manager.#runningMakers, 0) }
						);
					} else if (held !== undefined && held[HOST_RUN_STORE] === true) {
						// A promise made in a run the host opened is held to whoever made it, decided from the stack for
						// that promise alone (#1979): the modules whose code was running when it was made, together with
						// those of the job it is made in. Instance code nobody can name — the top level of a load the
						// host's `api.add` runs inside the run, a helper's, evaluated or foreign code — is held to every
						// module, and so is everything its promises start, carried from job to job. The host's own code
						// keeps the flow the host's, as it does outside a run. No record is shared by the run's promises,
						// and none of them is stamped from the run's marker alone.
						if (entryLoose || manager.#runningLoose) {
							stampHeld(promise, { flow, starter: null, store: held, loose: true });
						} else {
							let made;
							try {
								made = runtime_promiseMaker(held.parentInstanceID, manager.#loads);
							} catch {
								// A stack that cannot be read names nobody: the promise is held to every module, as code
								// nobody can name's is, rather than the stamping refusing the access that made it (#1979).
								made = { loose: true };
							}
							if (made !== null && made.loose === true) {
								stampHeld(promise, { flow, starter: null, store: held, loose: true });
							} else {
								let makers = made === null ? null : made.makers;
								if (makers === null) makers = manager.#runningMakers === null ? null : copyList(manager.#runningMakers, 0);
								else if (manager.#runningMakers !== null) {
									const running = manager.#runningMakers;
									for (let index = 0; index < running.length; index++) {
										const maker = running[index];
										if (!ArrayMethods.includes(makers, maker)) listPush(makers, maker);
									}
								}
								// The host started it only where the run's own body is on the stack, or where the job running is one of
								// a flow it started. With neither (whatever a timer or the microtask queue runs, the host's functions
								// included), or with a stack that was cut off, or not read (permissions off then: they can be turned on
								// while the flow runs), nothing says who did, and the flow stays held to every module as well as its
								// makers.
								const byHost = made !== null && made.cut !== true && (made.host === true || manager.#runningHostFlow);
								stampHeld(
									promise,
									makers === null
										? { flow, starter: null, store: held, hostStarted: byHost }
										: { flow, starter: null, store: held, hostStarted: byHost, makers }
								);
							}
						}
					} else
						stampHeld(
							promise,
							held !== undefined
								? (held.__promiseRecord ??= { flow, starter: null, store: held, hostStarted: held[HOST_RUN_STORE] === true })
								: counted !== null
									? { flow, starter: null, store: undefined, generation: counted }
									: manager.#runningHanded
										? // The job running is a callback Node runs that instance code registered (see the pinner's
											// registration): the mark goes with the flow across the callback's own `await`s, as `makers`
											// and `loose` do, and a bare flow carries no fields — the reaction's record does.
											{ flow, starter: null, handed: true }
										: flow
						);
				},
				// Reactions run one at a time from the microtask queue, never inside one another.
				before(promise) {
					manager.#jobReopened[manager.#jobDepth] = null;
					manager.#jobHost[manager.#jobDepth] = null;
					manager.#jobOuter[manager.#jobDepth++] = manager.#activeID;
					// The generation the job's reaction inherited goes back when the job ends (see after).
					manager.#jobGeneration[manager.#jobDepth - 1] = manager.#countingGeneration;
					const record = promiseFlow.of(promise);
					// A promise made before the hooks were installed carries no flow: the field is left as it is.
					if (record === undefined) {
						manager.#runningStarter = null;
						manager.#runningHostFlow = false;
						manager.#runningMakers = null;
						manager.#runningLoose = false;
						manager.#runningHanded = false;
						manager.#countingGeneration = null;
						return;
					}
					if (record !== null && typeof record === "object") {
						// The run() / scope() the promise was made in has returned: its store is back for this job.
						if (record.store !== undefined && manager.#reopenFlowStore(record.store))
							manager.#jobReopened[manager.#jobDepth - 1] = record.store;
						manager.#activeID = manager.#flowIfOpen(record.flow);
						manager.#runningStarter = record.starter;
						// A reaction of a promise a handed-on job made is one of that job's: what it opens is no run
						// of the host's, past the callback's own `await`s too (#1979).
						manager.#runningHanded = record.handed === true;
						// Code the host's own code ran in a resource's scope, carried on: the host's standing goes with it.
						if (record.host === true) {
							manager.#jobHost[manager.#jobDepth - 1] = manager.#enterHost();
							manager.#runningHost = true;
							manager.#runningHostFamily = record.family;
						}
						// A reaction of a promise made in a flow the host started is one of the host's own (see init).
						manager.#runningHostFlow = record.hostStarted === true;
						// The modules the promise's record names are the job's makers, and what it starts is held to them
						// together with whoever the stack names now (see init). A flow instance code nobody could name
						// started stays held to every module, carried from job to job (#1979).
						manager.#runningMakers = record.makers ?? null;
						manager.#runningLoose = record.loose === true;
						// A reaction of a promise counted toward a load's generation counts toward the same generation (see init).
						manager.#countingGeneration = record.generation ?? null;
					} else {
						manager.#activeID = manager.#flowIfOpen(record);
						manager.#runningStarter = null;
						manager.#runningHostFlow = false;
						manager.#runningMakers = null;
						manager.#runningLoose = false;
						manager.#runningHanded = false;
						manager.#countingGeneration = null;
					}
				},
				after() {
					manager.#runningStarter = null;
					manager.#runningHost = false;
					manager.#runningHostFamily = null;
					manager.#runningHostFlow = false;
					manager.#runningMakers = null;
					manager.#runningLoose = false;
					manager.#runningHanded = false;
					if (manager.#jobDepth > 0) {
						const host = manager.#jobHost[manager.#jobDepth - 1];
						if (host !== null && host !== undefined) {
							manager.#jobHost[manager.#jobDepth - 1] = null;
							manager.#leaveHost(host);
						}
						// The flow the job ran inside may have been an instance that shut down while the job ran: what the job
						// returns to then has no store, as on the async runtime.
						manager.#activeID = manager.#flowIfOpen(manager.#jobOuter[--manager.#jobDepth]);
						// The generation the job's reaction inherited is back to what the job began with.
						manager.#countingGeneration = manager.#jobGeneration[manager.#jobDepth];
						const reopened = manager.#jobReopened[manager.#jobDepth];
						if (reopened !== null && reopened !== undefined) {
							manager.#jobReopened[manager.#jobDepth] = null;
							manager.#closeFlowStore(reopened);
						}
					}
				},
				// The promise has settled: the job that reads its record has run (it is the one that settled the promise),
				// so the starter and the store the record carried are read by nothing any more. Reducing it to the flow
				// lets go of them: a promise the engine keeps for the life of the process — the one a module was loaded
				// with, in Node's load cache — would otherwise hold them, and with them the instance, for just as long.
				settled(promise) {
					// A promise counted toward a load's generation keeps that generation past the settle: its reactions still
					// start work of it — a timer, a listener, a promise chain — and `before` reads it from the record once the
					// store and starter are gone (#1041). Defensive depth: the engines observed resume every reaction from a
					// promise stamped at registration, so no job reads the reduced record — kept for one that does.
					promiseFlow.settle(promise);
				}
			}
		]);
		if (runCopyCounts().runs !== 0) this.#countRunWork(true);
	}

	/**
	 * Uncount a live instance, removing the promise hooks after the last.
	 * @returns {void}
	 * @private
	 */
	#releaseFlowHooks() {
		if (--this.#flowHookInstances > 0 || !this.#stopFlowHooks) return;
		const stop = this.#stopFlowHooks;
		this.#stopFlowHooks = null;
		this.#countRunWork(false);
		this.#runningStarter = null;
		this.#runningHostFlow = false;
		// The last job's `before` may have left a counted generation inherited: it is no one's once the hooks are gone.
		this.#countingGeneration = null;
		// Released from inside a promise job: that job's `after` no longer runs, so nothing is left counted for it.
		this.#jobDepth = 0;
		this.#jobOuter.length = 0;
		this.#jobGeneration.length = 0;
		this.#jobReopened.length = 0;
		this.#jobHost.length = 0;
		this.#runningHost = false;
		this.#runningHostFamily = null;
		stop();
	}

	/**
	 * Start counting the promises runs make as their work while any run is live, and stop once none is (see
	 * `watchRuns` in `helpers/flow-stores`): a promise made in a run's flow counts until it settles. Only
	 * while the promise hooks are installed (Node).
	 * @param {boolean} live - Whether a run is live.
	 * @returns {void}
	 * @private
	 */
	#countRunWork(live) {
		if (!live || this.#stopFlowHooks === null) {
			if (!this.#countingWork) return;
			this.#countingWork = false;
			const stop = this.#stopSettledHook;
			this.#stopSettledHook = null;
			stop();
			return;
		}
		if (this.#countingWork) return;
		this.#countingWork = true;
		this.#stopSettledHook = Reflect.apply(CREATE_PROMISE_HOOK, PROMISE_HOOKS, [{ settled: promiseSettled }]);
	}

	/**
	 * Count a live instance with permissions on: while there are any, the promise hooks record who started each flow
	 * (see {@link LiveContextManager#runningFlowStarter}).
	 * @returns {void}
	 * @private
	 */
	#holdFlowStarters() {
		this.#flowStarterInstances++;
	}

	/**
	 * Uncount a live instance with permissions on.
	 * @returns {void}
	 * @private
	 */
	#releaseFlowStarters() {
		this.#flowStarterInstances = Math.max(0, this.#flowStarterInstances - 1);
		if (this.#flowStarterInstances === 0) {
			this.#runningStarter = null;
			this.#runningHostFlow = false;
			this.#runningMakers = null;
			this.#runningLoose = false;
		}
	}

	/**
	 * How many stores have a call suspended right now, across every instance.
	 * @type {number}
	 * @internal
	 */
	get suspendedStoreCount() {
		return SetMethods.size(this.#busyStores);
	}

	/**
	 * How many calls are suspended right now, across every instance.
	 * @type {number}
	 * @internal
	 */
	get suspendedCallCount() {
		let count = 0;
		for (const store of setValues(this.#busyStores)) count += SetMethods.size(this.#suspendedFor(store));
		return count;
	}

	/**
	 * The instance whose flow is executing right now.
	 *
	 * The field behind it is one value shared by every instance and restored in settle order, so with
	 * two instances in flight it can be left naming the other one — and every reader that takes no
	 * instance id (the `self` and `context` bindings, the boundary pinner) would then resolve against
	 * the wrong instance (#592). It is trusted while code is executing synchronously inside a call, and
	 * while the only suspended calls belong to the instance it names. Otherwise the suspended calls of
	 * every instance are told apart from the call stack, the same way {@link LiveContextManager#getCallerIdentity}
	 * tells apart the calls of one; a stack that names none of them leaves the field's answer standing.
	 *
	 * Assigning sets the field directly.
	 *
	 * @type {string|null}
	 * @public
	 */
	get currentInstanceID() {
		return this.#resolveActiveID();
	}

	set currentInstanceID(value) {
		this.#activeID = value;
	}

	/**
	 * The base instance a store id belongs to: its own id, or the instance a `run()` / `scope()` /
	 * replayed-flow store was derived from.
	 * @param {string} instanceID - A store's id.
	 * @returns {string} The owning instance's id.
	 * @private
	 */
	#familyOf(instanceID) {
		return MapMethods.get(this.instances, instanceID)?.parentInstanceID ?? instanceID;
	}

	/**
	 * The store a value of the active-instance field stands for. Flows restore the field in the order they settle, so
	 * once `run()` / `scope()` flows interleave it can be left naming the store of a flow that has already returned and
	 * been removed (#763): no flow of it runs any more, so the field stands for the instance's own store, as nothing
	 * opened over it is active. A `run()` / `scope()` store's id is its instance's id followed by `__run_`.
	 * @param {string|null} id - The field's value.
	 * @returns {string|null} The id, or its instance's when it names a removed `run()` / `scope()` store of a live instance.
	 * @private
	 */
	#removedRunBase(id) {
		if (id === null || MapMethods.has(this.instances, id)) return id;
		const cut = StringMethods.lastIndexOf(id, "__run_");
		if (cut <= 0) return id;
		const base = StringMethods.slice(id, 0, cut);
		return MapMethods.has(this.instances, base) ? base : id;
	}

	/**
	 * The flow a promise job or a carried callback runs in, when the store it was made in is still open: its own, or for a
	 * removed `run()` / `scope()` store, its live instance's (see removedRunBase). Work that outlives its instance runs with
	 * no store, as any callback that outlives its instance; naming the removed store would leave the active-instance field
	 * pointing at a store that is gone.
	 * @param {string|null} id - The flow the work was made in.
	 * @returns {string|null} The id, or null when its instance has shut down.
	 * @private
	 */
	#flowIfOpen(id) {
		if (id === null || MapMethods.has(this.instances, id)) return id;
		return this.#removedRunBase(id) === id ? null : id;
	}

	/**
	 * Put a `run()` / `scope()` store back among the instances while work tied to it runs after the `run()` has returned.
	 *
	 * A `run()` removes its store when its callback settles, but what the callback scheduled can run later: a timer, an
	 * interval, a listener, a promise's jobs. That work keeps the store itself (a carried callback's closure, a promise's
	 * record), so it runs in the run's context as on the async runtime, and the store lives exactly as long as that work
	 * can still run: once the timers have fired, the listeners are removed and the promises are gone, nothing holds it.
	 * The store is in the instances only while such work runs synchronously, so no other flow and no host code outside
	 * every flow ever sees it; the caller removes it again with {@link LiveContextManager#closeFlowStore}.
	 *
	 * The work keeps the run's context, not the run's standing. While the store is back it carries the
	 * `REOPENED_FLOW` marker: who runs the work is decided on the instance's own store and from the stack, as it is for
	 * any code running there (see {@link LiveContextManager#identityFor}), and a store the host opened gives the work none
	 * of the host's trust.
	 * @param {object} store - The `run()` / `scope()` store.
	 * @returns {boolean} True when the store was put back (and must be closed after); false when it is still open, or
	 *   the instance it was opened on has shut down.
	 * @private
	 */
	#reopenFlowStore(store) {
		const id = store.instanceID;
		if (MapMethods.has(this.instances, id)) return false;
		if (!MapMethods.has(this.instances, store.parentInstanceID)) {
			// A reload or restart since gave the instance a new ID. The stores it moves are the ones whose run's copy is still
			// kept (see trackFlowStore): a store of a run torn down before it still names the old ID, and belongs to the
			// instance it holds as `slothlet`, under the ID that instance has now, as on the async runtime.
			const owner = store.slothlet;
			const current = owner !== null && typeof owner === "object" ? owner.instanceID : undefined;
			// The instance has shut down: the work runs with no store, as any callback that outlives its instance.
			if (typeof current !== "string" || !MapMethods.has(this.instances, current)) return false;
			store.parentInstanceID = current;
		}
		Objects.defineProperty(store, REOPENED_FLOW, { __proto__: null, value: true, configurable: true });
		MapMethods.set(this.instances, id, store);
		return true;
	}

	/**
	 * Remove a store {@link LiveContextManager#reopenFlowStore} put back, once the work it was put back for returns.
	 * @param {object} store - The store.
	 * @returns {void}
	 * @private
	 */
	#closeFlowStore(store) {
		MapMethods.delete(this.instances, store.instanceID);
		delete store[REOPENED_FLOW];
	}

	/**
	 * Resolve the executing instance — see {@link LiveContextManager#currentInstanceID}.
	 * @returns {string|null} The executing instance's store id, or the field when nothing better is known.
	 * @private
	 */
	#resolveActiveID() {
		if (this.#scopes.length !== 0) this.#settleScope();
		const raw = this.#removedRunBase(this.#activeID);
		if (this.#syncDepth > 0 || SetMethods.size(this.#busyStores) === 0) return raw;
		const rawFamily = raw === null ? null : this.#familyOf(raw);
		const families = new Set();
		for (const store of setValues(this.#busyStores)) SetMethods.add(families, store.parentInstanceID ?? store.instanceID);
		if (SetMethods.size(families) === 1 && SetMethods.has(families, rawFamily)) return raw;

		const candidates = new Set();
		for (const store of setValues(this.#busyStores))
			for (const entry of setValues(this.#suspendedFor(store))) SetMethods.add(candidates, entry);
		let resolved = this.#resolveSuspendedFromStack(candidates);
		// One of several calls, the stack not saying which: calls waiting on one store name it; calls of several are
		// as code several instances account for.
		if (resolved?.tied)
			resolved = SetMethods.size(setFrom(mapList(resolved.tied, (entry) => entry.store))) === 1 ? resolved.tied[0] : AMBIGUOUS;
		// Code several instances' calls account for could be any of them: the field would pick one of them at
		// random, so no instance is active and the access is refused. A job of the engine's own that no call accounts
		// for (a then getter the engine runs while it resolves one, #1455) answers with its definer and no store: no
		// instance is active for it either, so it is refused the same way rather than read as whichever store the
		// field names.
		if (resolved === AMBIGUOUS || resolved === UNACCOUNTED || resolved?.orphan) return SetMethods.size(families) > 1 ? null : raw;
		if (!resolved) return raw;
		// The field names a run()/scope() store of the resolved instance: that flow's own store wins.
		if (resolved.family === rawFamily && raw !== rawFamily) return raw;
		const id = resolved.store.instanceID;
		// The store can be gone already — a scope that exited while its call was still suspended.
		return MapMethods.has(this.instances, id) ? id : raw;
	}

	/**
	 * Calls that have suspended at an `await` and not yet settled, for one instance.
	 *
	 * `currentWrapper` is one mutable field per store, so it can only name one call, and it is
	 * restored call by call as each settles — in settle order, not entry order — so once calls
	 * overlap it can name a call that is not running, or one that has already finished. The set of
	 * calls actually in flight is what {@link LiveContextManager#getCallerIdentity} reasons from
	 * instead: one suspended call is necessarily the caller of anything that is not a synchronous
	 * entry; two or more are told apart from the call stack.
	 *
	 * Tracked on the store rather than the manager because the manager is a singleton shared by
	 * every instance: a set held there would treat two instances running concurrently as ambiguous
	 * with each other, even though each has its own `currentWrapper` and neither can overwrite the
	 * other's. A Set rather than a counter because the resolver needs the candidates themselves.
	 *
	 * @param {object} store - Instance context store.
	 * @returns {Set<object>} That instance's suspended-call set.
	 * @private
	 */
	#suspendedFor(store) {
		if (!store.__suspendedCalls) store.__suspendedCalls = new Set();
		return store.__suspendedCalls;
	}

	/**
	 * Module calls whose function body is executing synchronously right now, innermost last.
	 *
	 * A wrapper is pushed immediately before its function is applied and popped as soon as that
	 * application returns — for an async function, at its first `await`. While a wrapper is on this
	 * stack its code (or code it called synchronously) is what is running: an `await` continuation
	 * only ever resumes on an empty JavaScript stack, so no other flow can be executing underneath
	 * it. The top entry is therefore the caller, with no ambiguity to resolve — which is what makes a
	 * synchronously entered module (a nested leaf, or a `pin`-pinned callback) attributable
	 * even while other calls are suspended and their async frames sit further down the stack (#512).
	 *
	 * @param {object} store - Instance context store.
	 * @returns {Array<object|symbol|null>} That store's synchronously-entered wrappers (`null` for a context-only entry, `HOST_ENTRY` for a host pin).
	 * @private
	 */
	#enteredFor(store) {
		if (!store.__enteredCalls) store.__enteredCalls = [];
		return store.__enteredCalls;
	}

	/**
	 * The identity a store carries when no module call is in flight on it.
	 *
	 * For an instance's base store that is no caller at all (host-initiated). For a `run()`/`scope()`
	 * store it is the caller inherited from the store it was derived from, so a module-initiated scope
	 * stays attributed to that module. Captured the first time the store is seen — before any call can
	 * have changed `currentWrapper` — because afterwards the field can be left naming a finished call.
	 *
	 * @param {object} store - Instance context store.
	 * @returns {object|null} The store's resting caller.
	 * @private
	 */
	#baselineFor(store) {
		if (!Objects.hasOwn(store, "__baselineWrapper")) {
			store.__baselineWrapper = store.currentWrapper ?? null;
			// A replayed or scoped flow whose identity was code supplied from higher up keeps its ceiling (#597).
			store.__baselineCeiling = store.currentCeiling ?? null;
		}
		return store.__baselineWrapper;
	}

	/**
	 * Resolve the caller identity for the call that is executing right now.
	 *
	 * Enforcement asks for identity through here rather than reading `store.currentWrapper`
	 * directly, because that field can only name one call and is restored out of order once calls
	 * overlap. In order:
	 *
	 * - **A synchronously entered call** — the top of the entered stack is executing now and is the
	 *   answer outright, however many other calls are suspended (see {@link LiveContextManager#enteredFor}).
	 * - **No call in flight** — the store's baseline: the host for an instance store, the inherited
	 *   caller for a `run()`/`scope()` store.
	 * - **One call suspended** — nothing else is in flight, so that call is the caller. The field is
	 *   not consulted: a call that settled after the synchronous caller that started it had returned
	 *   restores the field to that caller, which is then neither running nor suspended.
	 * - **Two or more suspended** — the true caller is taken from the call stack. The gated access
	 *   happens synchronously inside the resumed call's code, so a frame of it is on the stack;
	 *   interleaving can scramble a shared field, but not the stack, since each flow has its own.
	 *
	 * Only the suspended calls are candidates, so when the stack names none of them the caller is not
	 * one of the ambiguous calls and the baseline applies; when it names several it cannot tell apart,
	 * identity is reported as unresolved so enforcement fails closed rather than guessing.
	 *
	 * Live runtime only. The async manager scopes identity per flow with AsyncLocalStorage and has
	 * no such ambiguity.
	 *
	 * @param {string} [instanceID] - When provided, resolve identity from THIS instance's own store
	 *   rather than from whichever instance is globally active. The manager is a singleton shared by
	 *   every instance, so the global `currentInstanceID` can point at a different `slothlet()` at the
	 *   moment this instance's access is enforced — either an outer leaf mid-boot of this nested
	 *   instance (its base store has no caller → treated as uncalled) or a concurrent sibling that
	 *   transiently overwrote the global while this instance's own call is parked at an `await` (its
	 *   store still holds the in-flight caller → resolved and enforced). Scoping the store keeps both
	 *   correct; a bare `currentInstanceID` read conflates them (#290). Omit for the legacy behavior.
	 * @returns {{currentWrapper: object|null, callerWrapper: object, unresolved?: boolean, unaccounted?: boolean}|undefined}
	 *   Identity for the executing call, or undefined when there is no active context.
	 * @public
	 */
	getCallerIdentity(instanceID) {
		const store = this.tryGetContext(instanceID);
		/* v8 ignore if -- callers reach this only with an active instance. */
		if (!store) return undefined;
		return this.#identityFor(store);
	}

	/**
	 * Resolve the caller identity for the call executing right now on one store — the resolution
	 * behind {@link LiveContextManager#getCallerIdentity}, for a store already in hand.
	 *
	 * @param {object} store - Instance context store.
	 * @returns {{currentWrapper: object|null, callerWrapper: object, unresolved?: boolean, unaccounted?: boolean}} Identity for the executing call.
	 * @private
	 */
	#identityFor(store) {
		// Work of a flow whose maker nobody can name (a load's or helper's top level in a run the host opened, and
		// everything its promises start, #1979) is held to every module of the instance for as long as it runs: the
		// run's own standing is not the host's to hand it, and no call accounts for it. The hold is read where no call
		// is entered or suspended on the store — where one is, the resolution below answers as it does, and the work,
		// being no call's either, is refused there (see the unaccounted answer).
		if (
			this.#runningLoose &&
			store.instanceID === this.#activeID &&
			!store.__authoritativeWrapper &&
			this.#enteredFor(store).length === 0 &&
			SetMethods.size(this.#suspendedFor(store)) === 0
		)
			return this.#looseIdentity(store);
		// Work a finished run() / scope() left behind runs in the run's store, put back for it, with the run's context but
		// not the run's standing (see reopenFlowStore): while nothing of the work's own is entered or suspended there, who
		// runs it is decided on the instance's own store, as for any code running there.
		if (store[REOPENED_FLOW] === true) {
			const base = MapMethods.get(this.instances, store.parentInstanceID);
			if (
				base !== undefined &&
				!store.__authoritativeWrapper &&
				this.#enteredFor(store).length === 0 &&
				SetMethods.size(this.#suspendedFor(store)) === 0
			)
				return this.#identityFor(base);
		}
		// An identity captured at a moment when it was known to be reliable wins outright. The lazy
		// waiting-proxy path resolves the caller synchronously, inside that caller's own frame, and
		// then defers the actual invocation to a later turn — by which point the caller's frame has
		// been released and the stack can no longer name it. Honouring the earlier capture keeps the
		// answer from degrading just because enforcement runs late. Its ceiling travels with it (#597).
		// Code another module made, run by slothlet itself inside that window (a thenable's `then` it settles, #726), is
		// that module's: the capture speaks only for the code its frames do not name.
		if (store.__authoritativeWrapper) return this.#authoritativeIdentity(store, store.callerWrapper, store.callerCeiling);
		// Innermost synchronous entry that names a module. An entry without a wrapper (a context-only
		// `runInContext`) does not change who is calling, so it is looked through. A host pin does:
		// the callback runs as the host, even when a module invoked it synchronously (#477).
		const entered = this.#enteredFor(store);
		for (let index = entered.length - 1; index >= 0; index--) {
			if (entered[index] === HOST_ENTRY) return { currentWrapper: null, callerWrapper: null, pinnedToHost: true };
			if (isHostEntry(entered[index])) {
				const by = entered[index].by;
				return by === null
					? { currentWrapper: null, callerWrapper: null }
					: this.#recordIdentity(by, store.callerWrapper, store.callerCeiling);
			}
			if (entered[index] === UNATTRIBUTED_ENTRY) return UNATTRIBUTED_IDENTITY;
			if (entered[index]) return this.#recordIdentity(entered[index], store.callerWrapper, store.callerCeiling);
		}

		const suspended = this.#suspendedFor(store);
		if (SetMethods.size(suspended) === 0) return this.#restingIdentity(store);
		// A suspended call's own caller is the one recorded when it entered: the store's caller field is
		// restored in settle order too, so once calls overlap it can name another call's caller.
		//
		// A lone suspended call is not assumed to be what is executing. Host code can run while it is
		// suspended — after the host's own `await`, or in a callback the host registered while nothing
		// was in flight, which nothing pinned — so it is resolved from the stack like any other (#601).
		// A host-pinned entry has no frame to match and keeps its own answer. Code running as no module is told from the
		// host's by the stack below.
		if (SetMethods.size(suspended) === 1) {
			const only = setToArray(suspended)[0];
			if (!only.filePath && !only.unattributed) return this.#entryIdentity(only);
		}

		// The capture that placed the call is the stack at this same point: the call's own reading of whose code runs
		// starts from it instead of capturing the stack again.
		const read = { capture: null };
		const resolved = this.#resolveSuspendedFromStack(suspended, read);
		// The running code is one of several suspended calls and the stack does not say which: the access is held to
		// all of them.
		if (resolved?.tied) return this.#tiedIdentity(store, resolved.tied);
		// The stack could not tell which of several suspended calls is executing: a frame named more
		// than one of them (the same module suspended twice under different api paths, resuming in a
		// file they share), and no frame further out pinned a single one. Deny rather than pick: report
		// no caller AND mark it unresolved, so enforcement does not fall through to the host-initiated
		// exemption and hand it that privilege.
		if (resolved === AMBIGUOUS) {
			return { currentWrapper: null, callerWrapper: store.callerWrapper, unresolved: true };
		}
		// Code no suspended call accounts for is refused the same way, and says so: a node a module kept, which knows
		// that module, answers for it (#661), where a tie between calls stays refused.
		if (resolved === UNACCOUNTED || resolved?.orphan) {
			// The store's resting flow can be a module's own: a call a run() or scope() it opened made, still suspended, leaves
			// the next call the same code running, and that code is the flow's, not unaccounted (#1633).
			// The definer answer for code no suspended call accounts for (#1455) is asked after this: a run a call opened
			// rests as that call, so code that call was handed and that picks up in the run is held to it, and the record
			// it carries keeps the chain a callback handed further down is told by (#1646).
			if (this.#runsAsBaseline(store)) return this.#baselineIdentity(store);
			if (resolved === UNACCOUNTED)
				return { currentWrapper: null, callerWrapper: store.callerWrapper, unresolved: true, unaccounted: true };
		}
		if (resolved) {
			// The frame that names the call can be its module's override of a resource's method, which the host's own code
			// called: the host started that chain, so a host function the override calls is the host's (#1524).
			if (overridesNoted() && this.#hostCodeNow(store.parentInstanceID ?? store.instanceID)) return this.#baselineIdentity(store);
			return this.#entryIdentity(resolved, read.capture);
		}

		// No suspended call is on the stack, so the caller is not one of them, and nothing entered
		// synchronously. What is running is the store's own resting flow — the host, or the scope's
		// inherited caller — never whichever call the field happens to name. While code that runs as no module is
		// in flight (a module being built at a module's request), a stack holding the instance's code may be that code:
		// who is calling cannot be told. A stack holding none of it is the host's.
		if (this.#unattributedOnStack(suspended)) return UNATTRIBUTED_IDENTITY;
		// The walk read the stack to its end and no suspended call placed or named: the answer is the
		// resting flow. With calls in flight that is the host's only where the stack can say so — a
		// resumed frame an engine reports with no name and no place (an anonymous continuation, which
		// the fileless code of a leaf the host added can be) leaves it open, and the code may be a
		// suspended call's own. The host answer stands for who calls in (#601); the marker says the
		// calls are in flight, so a read of `self` under this identity is refused rather than handed
		// the host's exemption (#726).
		return { ...this.#restingIdentity(store), callsInFlight: true };
	}

	/**
	 * The identity of work of a flow whose maker nobody can name (see the loose stamp in the init hook): it is held to
	 * every module of the instance, so the access is checked against each of them, and refused where any one of them
	 * would be refused (#1979). The first leaf stands as the caller and the rest as its ceiling; where the instance has
	 * no leaf, the access is refused outright, as code nobody can name's is.
	 * @param {object} store - The store the work runs in.
	 * @returns {{currentWrapper: object, callerWrapper: null, ceiling: object|undefined, everyModule: boolean}|{currentWrapper: null, callerWrapper: null, unresolved: boolean}} The identity.
	 * @private
	 */
	#looseIdentity(store) {
		const leaves = runtime_instanceLeaves(store.slothlet);
		const held = [];
		for (let index = 0; index < leaves.length; index++) {
			const leaf = leaves[index];
			// Only leaves the rules can name: a genuine wrapper of this instance whose api path is set. A stand-in
			// or an unnamed leaf in the ceiling would refuse everything the hold covers, not just what a module
			// denies (#1979).
			if (!leaf || leaf.____slothlet !== store.slothlet) continue;
			if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, leaf)) continue;
			if (!leaf.____slothletInternal?.apiPath) continue;
			listPush(held, leaf);
		}
		if (held.length === 0) return UNATTRIBUTED_IDENTITY;
		return { currentWrapper: held[0], callerWrapper: null, ceiling: Reflect.apply(combineCeilings, undefined, held), everyModule: true };
	}

	/**
	 * The identity of the code running in a store's resting flow (see {@link LiveContextManager#baselineIdentity}), held
	 * to the module call that started the promise job running now (see {@link LiveContextManager#runningFlowStarter})
	 * where the resting flow is the host's: code a module's call ran that picks up after its own `await` once the call
	 * has returned (a host async function the call awaited, #1782) is still that call's, as the async runtime's store
	 * carries it. A host function a module's code calls runs only as far as both are allowed (#726), after its `await`s
	 * as before them.
	 * @param {object} store - Instance context store.
	 * @returns {{currentWrapper: object|null, callerWrapper: object, ceiling?: object, callerCeiling?: object, unresolved?: boolean}} The identity.
	 * @private
	 */
	#restingIdentity(store) {
		const baseline = this.#baselineIdentity(store);
		if (baseline.currentWrapper || baseline.unresolved) return baseline;
		if (store[trustedRootOwn.HOST_PIN] === true) return { ...baseline, pinnedToHost: true };
		const starter = this.#runningStarter;
		const wrapper = starter?.wrapper;
		if (!wrapper || !WeakSetMethods.has(trustedRootOwn.genuineWrappers, wrapper) || wrapper.____slothlet !== store.slothlet)
			return baseline;
		// Only the host's own code is held so: an import the call made runs other code in the same job (a loader in
		// JavaScript evaluating the file, a file's code no leaf stands for), which is told as before.
		if (!this.#hostCodeNow(store.parentInstanceID ?? store.instanceID)) return baseline;
		// Code the call cannot account for (a file no record names, resumed in the call's flow) is told as before too.
		const started = this.#recordIdentity(starter, store.callerWrapper, store.callerCeiling);
		return started.unresolved ? baseline : started;
	}

	/**
	 * The identity an authoritative capture gives (see {@link LiveContextManager#identityFor}): the captured caller, read
	 * as the call it stands for, so code of another module running inside it — a thenable's `then` slothlet settles while
	 * the capture is published — is told by its frames and runs as its definer under the captured caller (#726).
	 * @param {object} store - Instance context store.
	 * @param {object|null} callerWrapper - Who called it.
	 * @param {object|null|undefined} callerCeiling - Its caller's ceiling.
	 * @returns {{currentWrapper: object|null, callerWrapper: object|null, ceiling?: object, callerCeiling?: object, unresolved?: boolean}} The identity.
	 * @private
	 */
	#authoritativeIdentity(store, callerWrapper, callerCeiling) {
		const record = { wrapper: store.__authoritativeWrapper, parent: null, flagged: false, ceiling: store.__authoritativeCeiling ?? null };
		const identity = this.#recordIdentity(record, callerWrapper, callerCeiling);
		// The capture is no call record of its own: it is reported as before.
		delete identity.record;
		return identity;
	}

	/**
	 * Whether code that runs as no module is suspended on a store (see {@link LiveContextManager#runUnattributed}).
	 * @param {Set<object>} suspended - The store's suspended calls.
	 * @returns {boolean} True when one is.
	 * @private
	 */
	#hasUnattributed(suspended) {
		return this.#suspendedState(suspended).unattributed;
	}

	/**
	 * Whether code that runs as no module may be what is executing: such code is suspended on a store, and the stack
	 * holds code of its instance's own — a frame of a module, or of a folder being built (see
	 * {@link LiveContextManager#runUnattributed}). Code the stack shows to be none of the instance's is the host's.
	 * @param {Set<object>} suspended - The store's suspended calls.
	 * @returns {boolean} True when it may be.
	 * @private
	 */
	#unattributedOnStack(suspended) {
		if (!this.#hasUnattributed(suspended)) return false;
		const sources = new Map();
		for (const entry of setValues(suspended)) {
			if (!entry.unattributed) continue;
			const source = MapMethods.get(sources, entry.family) ?? { family: entry.family, slothlet: entry.slothlet ?? null, roots: [] };
			source.slothlet ??= entry.slothlet ?? null;
			appendList(source.roots, entry.roots ?? []);
			MapMethods.set(sources, entry.family, source);
		}
		return stackHoldsInstanceCode(mapValuesToArray(sources));
	}

	/**
	 * Whether the code running now is the code of a module that is the store's resting flow: a `run()` / `scope()` a module
	 * call opened rests as that call, and its callback is that call's own code while other calls it made are suspended. The
	 * stack is read the way a suspended call's is, against that call alone, so code that is no one's stays refused (#1633).
	 * @param {object} store - Instance context store.
	 * @returns {boolean} True when the stack places the running code on the resting module's own file.
	 * @private
	 */
	#runsAsBaseline(store) {
		const baseline = this.#baselineFor(store);
		if (!baseline) return false;
		let own = store.__baselineCall;
		if (!own || own.wrapper !== baseline) {
			own = {
				wrapper: baseline,
				calls: setFrom([
					{
						...describeCall(baseline),
						store,
						family: store.parentInstanceID ?? store.instanceID,
						builtUnder: baseline.____slothletInternal?.builtUnder ?? null,
						currentWrapper: baseline,
						// A run opened inside a call that was handed code keeps that call's record, so code resumed in the run
						// is held to what it was handed, as a suspended call's is (#917).
						record: store.record?.wrapper === baseline ? store.record : null,
						callerWrapper: store.callerWrapper,
						callerCeiling: null
					}
				])
			};
			store.__baselineCall = own;
		}
		const resolved = this.#resolveSuspendedFromStack(own.calls);
		return !!resolved && typeof resolved === "object" && !resolved.tied;
	}

	/**
	 * The identity of a store's resting flow — see {@link LiveContextManager#baselineFor}.
	 * @param {object} store - Instance context store.
	 * @returns {{currentWrapper: object|null, callerWrapper: object, ceiling?: object, callerCeiling?: object}} The identity.
	 * @private
	 */
	#baselineIdentity(store) {
		// A store put back for work its run left behind rests as the instance's own store does (see reopenFlowStore).
		if (store[REOPENED_FLOW] === true) {
			const base = MapMethods.get(this.instances, store.parentInstanceID);
			if (base !== undefined) return this.#baselineIdentity(base);
		}
		// A `run()` / `scope()` opened inside a module call keeps that call's record: code running inside the scope is
		// told apart from the call's own by its definer (#597) — code another module handed out through a global or a
		// return included (#1639). The record's answer is held to the seed's ceiling as well, never instead of it: the
		// ceiling the scope was seeded with is what the resumed call was held to, its starter and callers included, and
		// answering from the record alone re-derives it away (#1639).
		const record = store.record;
		if (record && resolvesSupplier(record) && record.wrapper === this.#baselineFor(store)) {
			const identity = this.#recordIdentity(record, store.callerWrapper, store.callerCeiling);
			return {
				...identity,
				ceiling: Reflect.apply(combineCeilings, undefined, [identity.ceiling ?? null, store.__baselineCeiling ?? null]) ?? undefined
			};
		}
		return {
			currentWrapper: this.#baselineFor(store),
			callerWrapper: store.callerWrapper,
			ceiling: store.__baselineCeiling ?? undefined,
			callerCeiling: store.callerCeiling ?? undefined
		};
	}

	/**
	 * The identity of code that is one of several suspended calls, when the stack does not say which (#756): one that
	 * every one of those calls has to allow. Each call is read as it would be were it the one running — its leaf, or the
	 * code it was handed or another module's function it runs, told by the frames — and the answer is the first call's
	 * with every other call's added to its ceiling, along with the calls that handed code down to any of them. An
	 * access is then checked against all of them and refused when any one refuses, so it is never given more than the
	 * call really running may do. A call among them that cannot answer for the code (one pinned to the host, code
	 * running as no module, or code a call cannot account for) leaves the whole unanswered, and refused.
	 *
	 * The caller reported (`metadata.caller()`, `pin`) is the first call's, in the order the calls started
	 * waiting; which call's it really is is not known.
	 *
	 * @param {object} store - Instance context store.
	 * @param {Array<object>} entries - The suspended calls the running code is one of.
	 * @returns {{currentWrapper: object|null, callerWrapper: object|null, ceiling?: object|ReadonlyArray<object>, callerCeiling?: object, tied?: boolean, tiedCalls?: Array<{wrapper: object, ceiling?: object|null, record?: object}>, unresolved?: boolean}} The identity,
	 *   with `tied` set, so a reader that has to pin one call of the tie knows the answer is the first candidate's only
	 *   because the order the calls started waiting put it there (#756, #1639), and with `tiedCalls`, the waiting calls
	 *   each as the identity it answers as, for a reader that seeds a `run()` / `scope()` with the one call of the tie
	 *   the frames place (see runtime_resumedCall).
	 * @private
	 */
	#tiedIdentity(store, entries) {
		let first = null;
		const others = [];
		const calls = [];
		for (let ofIndex = 0, ofList = entries; ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			const identity = this.#entryIdentity(entry);
			if (identity.unresolved || !identity.currentWrapper)
				return { currentWrapper: null, callerWrapper: store.callerWrapper, unresolved: true };
			if (!first) first = identity;
			else listPush(others, identity.currentWrapper, identity.ceiling ?? null);
			listPush(others, supplierChainCeiling(identity.record));
			listPush(calls, { wrapper: identity.currentWrapper, ceiling: identity.ceiling ?? null, record: identity.record ?? null });
		}
		return {
			currentWrapper: first.currentWrapper,
			callerWrapper: first.callerWrapper,
			ceiling: Reflect.apply(combineCeilings, undefined, concatLists([first.ceiling ?? null], others)) ?? undefined,
			callerCeiling: first.callerCeiling,
			tied: true,
			tiedCalls: calls
		};
	}

	/**
	 * The identity of a suspended call that is executing again.
	 * @param {object} entry - The suspended call.
	 * @param {Iterable<object>|null} [capture=null] - The capture that placed it, taken at this same point (see resolveSupplier).
	 * @returns {{currentWrapper: object|null, callerWrapper: object|null, ceiling?: object, callerCeiling?: object, record?: object}} The identity.
	 * @private
	 */
	#entryIdentity(entry, capture = null) {
		// Code running as no module: who is calling cannot be told (#597).
		if (entry.unattributed) return UNATTRIBUTED_IDENTITY;
		// A host-pinned call carries no record: it runs as the host.
		if (!entry.record) return { currentWrapper: entry.currentWrapper, callerWrapper: entry.callerWrapper };
		return this.#heldToStarter(this.#recordIdentity(entry.record, entry.callerWrapper, entry.callerCeiling, capture), entry.record);
	}

	/**
	 * A suspended call's identity, held as well to the call that started the flow running now when that is another
	 * call (see {@link LiveContextManager#runningFlowStarter}): a flow a module started and let go of, which another
	 * module's waiting call awaits, stays the starting module's, as the async runtime's store has it.
	 * @param {object} identity - The suspended call's identity.
	 * @param {object} record - The suspended call's record.
	 * @returns {object} The identity, with the starter among its ceiling when it is held to it.
	 * @private
	 */
	#heldToStarter(identity, record) {
		const starter = this.#runningStarter;
		if (!starter || !identity.currentWrapper || identity.unresolved) return identity;
		const wrapper = starter.wrapper;
		if (wrapper === identity.currentWrapper || wrapper?.____slothlet !== identity.currentWrapper.____slothlet) return identity;
		if (!WeakSetMethods.has(trustedRootOwn.genuineWrappers, wrapper)) return identity;
		// The starter is the call itself or a call it runs under: already held to.
		for (let current = record, depth = 0; current && depth < 64; current = current.parent, depth++)
			if (current === starter || current.wrapper === wrapper) return identity;
		return { ...identity, ceiling: combineCeilings(identity.ceiling ?? null, wrapper, starter.ceiling ?? null) };
	}

	/**
	 * The identity of the module call a record describes: its leaf, or — when the call was handed code
	 * and that code is what is running — the call above it that supplied the code, with the leaf as its
	 * ceiling (#597). A pinned record carries its own ceiling.
	 *
	 * @param {{wrapper: object, parent: object|null, flagged: boolean, ceiling?: object|null}} record - The call.
	 * @param {object|null} callerWrapper - Who called it.
	 * @param {object|null|undefined} callerCeiling - Its caller's ceiling.
	 * @param {Iterable<object>|null} [capture=null] - A capture of the stack taken at this same point (see resolveSupplier).
	 * @returns {{currentWrapper: object, callerWrapper: object|null, ceiling?: object, callerCeiling?: object, record: object}} The identity.
	 * @private
	 */
	#recordIdentity(record, callerWrapper, callerCeiling, capture = null) {
		const supplier = resolveSupplier(record, capture);
		// Code that is accounted for and refused (a leaf's own function entered by a caller that may not call it).
		if (supplier?.refused) return { currentWrapper: null, callerWrapper, unresolved: true };
		// Code no one is named for, run inside a module's call: the call's leaf comes with it, so code a gone module (one
		// removed, or replaced by a restart) made is refused as that module's code is (see runtime_refuseUnknownCaller).
		if (supplier?.unaccounted)
			return { currentWrapper: null, callerWrapper, unresolved: true, unaccounted: true, inCallOf: record.wrapper };
		return {
			currentWrapper: supplier ? supplier.wrapper : record.wrapper,
			callerWrapper,
			ceiling: supplier ? supplier.ceiling : (record.ceiling ?? undefined),
			callerCeiling: callerCeiling ?? undefined,
			record
		};
	}

	/**
	 * Who registered a deferred callback right now: the context it is pinned to.
	 *
	 * Stricter than {@link LiveContextManager#identityFor}. With calls suspended and nothing executing
	 * synchronously, that resolver takes a lone suspended call to be the caller — a guess, and for code
	 * the host runs between its own awaits a wrong one, which a pin would then make permanent (#595).
	 * Here a module is the answer only when the registration can be attributed to it: a call executing
	 * synchronously, or a suspended call whose code is on the stack. Anything else is the host.
	 *
	 * A stack that names several suspended calls it cannot tell apart is neither: the registration is
	 * module code, but of which call is unknown, and the host's standing is not handed to it. Such a
	 * callback is left unpinned, as before.
	 *
	 * @param {object} store - Instance context store.
	 * @returns {{wrapper: object|null, inFlight: boolean, ambiguous?: boolean}} The module to pin to (null
	 *   for the host), whether any call of the store is in flight — with none, a host registration needs
	 *   no pin — and whether the registration could not be attributed.
	 * @private
	 */
	#registrationIdentity(store) {
		const suspended = this.#suspendedFor(store);
		const entered = this.#enteredFor(store);
		const inFlight = SetMethods.size(suspended) > 0 || entered.length > 0;
		if (store.__authoritativeWrapper) {
			const identity = this.#authoritativeIdentity(store, null, null);
			if (identity.unresolved) return { wrapper: null, inFlight, ambiguous: true };
			return { wrapper: identity.currentWrapper, ceiling: identity.ceiling ?? null, inFlight };
		}
		for (let index = entered.length - 1; index >= 0; index--) {
			// A host callback a module's call set off registers as that call: what its code starts runs as far as the call may.
			const by = startedBy(entered[index]);
			if (by === null && isHostEntry(entered[index])) return { wrapper: null, inFlight };
			if (entered[index] === UNATTRIBUTED_ENTRY) return { wrapper: null, inFlight, ambiguous: true };
			if (by !== null) {
				const identity = this.#recordIdentity(by, null, null);
				if (identity.unresolved) return { wrapper: null, inFlight, ambiguous: true };
				return { wrapper: by.wrapper, ceiling: identity.ceiling ?? null, inFlight };
			}
			if (entered[index]) {
				// Code a caller handed the entered call registers as that caller, under the call's ceiling (#597): the call
				// executing is what the registration belongs to, whoever wrote the code that registers — a then getter the
				// engine runs while it resolves the call's promise registers for the call it resolves (#1455).
				const identity = this.#recordIdentity(entered[index], null, null);
				if (identity.unresolved) return { wrapper: null, inFlight, ambiguous: true };
				// The file's own code in a flow its load started registers for that load again, as the async runtime's store
				// for the load carries on (see runModuleLoad).
				const loading = entered[index].topLevel && identity.currentWrapper === entered[index].wrapper ? entered[index].loading : null;
				return { wrapper: entered[index].wrapper, ceiling: identity.ceiling ?? null, inFlight, loading };
			}
		}
		if (SetMethods.size(suspended) === 0) {
			// The host's own code a module's call started registers as that call (after an `await`, as before it).
			const identity = this.#restingIdentity(store);
			if (identity.unresolved) return { wrapper: null, inFlight, ambiguous: true };
			return { wrapper: identity.currentWrapper ?? null, ceiling: identity.ceiling ?? null, inFlight };
		}
		const resolved = this.#resolveSuspendedFromStack(suspended);
		// One of several calls, the stack not saying which, is no one call to pin to: left unpinned too.
		if (resolved === AMBIGUOUS || resolved === UNACCOUNTED || resolved?.tied || resolved?.orphan)
			return { wrapper: null, inFlight, ambiguous: true };
		// Code running as no module registers as no one, never as the host (#597).
		if (!resolved) {
			if (this.#unattributedOnStack(suspended)) return { wrapper: null, inFlight, ambiguous: true };
			// No call in flight names the code: the host's own code a module's call started registers as that call.
			const resting = this.#restingIdentity(store);
			return resting.currentWrapper && !resting.unresolved
				? { wrapper: resting.currentWrapper, ceiling: resting.ceiling ?? null, inFlight }
				: { wrapper: null, inFlight };
		}
		if (resolved.unattributed) return { wrapper: null, inFlight, ambiguous: true };
		const identity = this.#entryIdentity(resolved);
		if (identity.unresolved) return { wrapper: null, inFlight, ambiguous: true };
		return { wrapper: identity.currentWrapper ?? null, ceiling: identity.ceiling ?? null, inFlight };
	}

	/**
	 * The suspended calls of a set that can be placed on a stack — a host-pinned call (`pin.caller()` with no module
	 * caller) is tracked with no file, and has no module frame to match. Made again only once the suspended calls changed,
	 * so reads between changes hand the placer the same list (see createFramePlacer).
	 * @param {Set<object>} suspended - Suspended calls.
	 * @returns {ArrayLike<object>} Those with a file, in the set's order (a bare list, see bareList). The list is only read.
	 * @private
	 */
	#candidatesOf(suspended) {
		return this.#suspendedState(suspended).candidates;
	}

	/**
	 * What reads of a set of suspended calls need from the calls alone, made again only once they changed: the calls that
	 * can be placed (see {@link LiveContextManager#candidatesOf}), and whether code that runs as no module is among them.
	 * @param {Set<object>} suspended - Suspended calls.
	 * @returns {{version: number, candidates: ArrayLike<object>, unattributed: boolean}} The state.
	 * @private
	 */
	#suspendedState(suspended) {
		let state = WeakMapMethods.get(this.#candidateLists, suspended);
		if (state && state.version === this.#suspendedVersion) return state;
		const candidates = bareList();
		let unattributed = false;
		SetMethods.forEach(suspended, (entry) => {
			if (entry.filePath) candidates[candidates.length] = entry;
			if (entry.unattributed) unattributed = true;
		});
		state = { version: this.#suspendedVersion, candidates, unattributed };
		WeakMapMethods.set(this.#candidateLists, suspended, state);
		return state;
	}

	/**
	 * Pick which suspended call the current stack belongs to.
	 *
	 * Each frame is placed by its location (never by its function name alone, see {@link parseStackFrame}):
	 *
	 * - **a suspended call's file** — the file it entered through, or a URL the browser loader imported that
	 *   file from (a resolver's `blob:` / `data:` URL need not end in the manifest path);
	 * - **instance code** — a frame carrying an instance's import tag, or in one of its CommonJS copies, is
	 *   that instance's code, and belongs to the suspended calls of the instance whose leaves import its file
	 *   (the import graph the instance's resolve hook records). Instance code that no suspended call imports
	 *   is an orphan: some module is running that no suspended call accounts for;
	 * - **a module's folder** — an untagged frame (a browser leaf's own imports carry no tag) in a module's
	 *   root folder belongs to that module's suspended calls (#512); the deepest root wins, so a module
	 *   mounted inside another's folder owns its files.
	 *
	 * The code that is running is the job's: the outermost synchronous frame placed in any of these ways, the
	 * callback or resumed function the job started in. Frames inside it are helpers it called, so a module
	 * calling another module's helper stays itself. The `at async` frames past the synchronous part are the
	 * flows awaiting it; they only narrow a job placed among several calls, or place a job whose own frames
	 * are all unplaced. An orphan job is refused (AMBIGUOUS) rather than given another module's identity.
	 *
	 * Enforcement keys on the api path, so a frame settles the answer only when its matches share one. A
	 * frame in a suspended call's file can also pin one of several by the function name before its location.
	 * Narrowing that ends with several left is ambiguous and fails closed. Only when no frame on the stack is
	 * placed at all does a frame naming a suspended call's entry function place it: a package a leaf
	 * re-exports from, or code a browser leaf imports, runs inside that function or code it awaits.
	 *
	 * @param {Set<{currentWrapper: object, filePath: string|null, comparablePath: string, locations: Set<string>|null, moduleID: string|null, apiPath: string, fnName: string}>} suspended - Candidate calls.
	 * @param {{capture: Iterable<object>|null}|null} [read=null] - Receives, as `capture`, the last capture of the stack read.
	 * @returns {object|symbol|null} The matching entry, {@link AMBIGUOUS} when the stack cannot tell
	 *   several candidates apart or the running code is no suspended call's, or null when no frame names any
	 *   candidate.
	 * @private
	 */
	#resolveSuspendedFromStack(suspended, read = null) {
		// Host-pinned calls (`pin.caller()` with no module caller) are tracked with no filePath:
		// they have no module frame to match. When only those are suspended, no candidate can match.
		const candidates = this.#candidatesOf(suspended);
		if (!candidates.length) return null;
		// Each frame is placed by the shared placer (see createFramePlacer). The same candidates list is handed in for as
		// long as the suspended calls stay the same, so what they alone decide is looked up rather than worked out again.
		const { place } = createFramePlacer(candidates);

		// Enforcement keys on the api path within one instance (see callKey).
		const settle = (matches) => (oneCall(matches) ? matches[0] : AMBIGUOUS);

		// Returns the answer, or undefined when the frames read ran out before one could be given. The last read
		// (`final`) answers from the frames it has.
		const walk = (frames, final) => {
			const truncated = frames.truncated && !final;
			// Placed frames of the job's synchronous part, and of the flows awaiting it.
			const running = [];
			const awaiting = [];
			let syncEnded = false;
			let byName = null;
			// The synchronous frames below the outermost placed one: what started the job.
			let below = [];
			// The load apart (see {@link LiveContextManager#runLoadApart}) whose code is running, when one is. While it
			// runs, its own `await`s reinstate nothing to place (a browser has no promise hooks), so the frames of the
			// code running for it place on nothing — the load is identified by its flow: the flow the active field names,
			// and, where the field alone is not trusted, by a frame in a file the load is loading, tagged with the
			// load's instance, that placed on nothing. A call of a module that resumes while a load is in flight is that
			// module's own code: the load being in flight says nothing of it, whoever started the load. The walk answers
			// one store's stack, and the suspended calls it places are all that store's family's, so only a load of that
			// family is taken: another instance's load apart that happens to be active now (its build, or a compile
			// inside it, runs while this store's stack is read) names its own family's node as its definer, which is not
			// this store's code and would read it as this store's.
			// The candidates come from one store's suspended set (see #candidatesOf, and #resolveSuspendedFromStack's
			// callers hand in a single set), so they all carry that store's family — the family one walk answers for.
			// The agreement check is the guarantee, not the assumption: if a set ever held a call of another family,
			// taking the first's family would read that family's load apart as this store's, so the walk takes the
			// family only when every candidate agrees, and answers none otherwise.
			let family = candidates[0].family ?? null;
			for (let i = 1; i < candidates.length; i++) {
				if ((candidates[i].family ?? null) !== family) {
					family = null;
					break;
				}
			}
			const loadFlow = this.#loadApartFlow(family);
			const loadFamily = loadFlow === null ? null : (loadFlow.parentInstanceID ?? loadFlow.instanceID);
			let loadTagged = false;
			// Slothlet's own frames are passed over by their path and the script they run in, so they are read no
			// further than that; code compiled under a file name of slothlet's own is read as the evaluated code it
			// is, and places on nothing (#1756).
			for (const frame of framesOf(frames)) {
				if (isFrameworkPath(frame.path) && !frame.evaluated) continue;
				// Code compiled under another module's location runs in a script of its own: it places on nothing (#597).
				if (isForeignScript(frame)) continue;
				if (frame.async) syncEnded = true;
				const placement = place(frame);
				// So is code placed by its plain path that does not run the file's own source (#691).
				if (isUnverifiedCode(frame, placement)) continue;
				if (!syncEnded && !(placement && !(placement.byModule && !placement.matches.length))) listPush(below, frame);
				if (!placement) {
					if (!byName) {
						const named = runtime_namedAmong(candidates, frame.head);
						if (named.length) byName = named;
					}
					if (loadFamily !== null && runtime_frameInstanceTag(frame.line) === loadFamily) loadTagged = true;
					continue;
				}
				// A module's folder holding nothing suspended says nothing about which call is running.
				if (placement.byModule && !placement.matches.length) continue;
				if (syncEnded) listPush(awaiting, { frame, ...placement });
				else {
					listPush(running, { frame, ...placement });
					below = [];
				}
			}
			if (!syncEnded && truncated) return undefined;
			if (!running.length && !awaiting.length) {
				if (byName) return settle(byName);
				// The load's own code: it reads as its definer under no caller, as an eager tree's build does (#776). The
				// field names the load's flow only while the load's own code runs (each flow is carried across its promise
				// jobs) — but a callback the host registered into that flow runs with the field naming it too, so the
				// field alone is taken only where nothing reinstates it per job (a browser); a frame of the load's own
				// files that placed on nothing says the load's code either way.
				if (loadFlow !== null && (this.#carriesAwaits || loadTagged)) {
					const apart = this.#loadApartEntry(loadFlow);
					if (apart) return apart;
				}
				if (truncated) return undefined;
				// Cut off with the stack going on and nothing placed — inside slothlet's and Node's own frames, or inside
				// a package's or the host's own recursion: nothing read says whose code is running, so it is not taken to
				// be the host's.
				return frames.truncated && !syncEnded ? CUT_OFF : null;
			}

			// The load's own code running with the chains of the calls that asked for it beneath it: the load is no
			// call's, so none of them accounts for the code running — it answers as its definer under no caller (#776).
			if (!running.length) {
				if (loadFlow !== null && (this.#carriesAwaits || loadTagged)) {
					const apart = this.#loadApartEntry(loadFlow);
					if (apart) return apart;
				}
				if (!awaiting[0].matches.length) return AMBIGUOUS;
				return this.#narrow(awaiting, null, truncated);
			}
			// A suspended call that resumed runs its own function: the outermost frame is that function, in the call's
			// own file. Whatever it calls — another module's handler or a function another call returned — runs as
			// that call, as the async runtime attributes it.
			// Only a function with nothing but the microtask runner below it is resuming: one a boundary or another
			// module calls has their frames below it.
			const outermost = running[running.length - 1];
			// Only a function with nothing but the microtask runner below it is picking up after an `await`.
			const resuming = ArrayMethods.every(below, isRunnerFrame);
			// The waiting calls of the file the job picked up in, when no name says which of them it is.
			let fileCalls = null;
			if (outermost.byFile && resuming) {
				const resumed = runtime_namedAmong(outermost.matches, outermost.frame.head);
				if (resumed.length && oneCall(resumed)) return resumed[0];
				// The job started in the file of one waiting call alone, in a function nested in its export or a promise
				// callback it made: that call is what picked up again. Code it has called since (another module's function
				// it was handed) runs inside it, and whose code that is is told when the access is checked, by its frames,
				// as it is in the async runtime.
				if (outermost.matches.length && oneCall(outermost.matches)) return outermost.matches[0];
				// Several calls of that file are waiting: the job is one of them. When nothing below settles which, the
				// access is held to every one of them (see tiedIdentity).
				if (outermost.matches.length) fileCalls = outermost.matches;
			}
			const settled = this.#agree(running, awaiting, truncated, resuming ? suspended : null);
			return fileCalls && (settled === AMBIGUOUS || settled === UNACCOUNTED) ? { tied: fileCalls } : settled;
		};

		// The capture is paid on every identity read while a call is suspended, so it starts small: the frames
		// that decide sit near the top of the stack. On the structured path (V8's call-site hook) one capture
		// serves both stages of the walk: the capture is taken at the deeper of the two budgets, and the first
		// stage reads it at the smaller one — a trace cut off at 25 sites is exactly the trace a fresh capture
		// at 25 holds, so the first stage decides on the same frames as before, and the second reads the same
		// sites rather than capturing them once more. On the text path (an engine without the hook) the frames
		// are parsed from text that drops a builtin's and an unparseable line, and such an engine may ignore
		// the stack limit outright, so a view of a deeper capture is not what a fresh capture at the smaller
		// budget holds: every budget there captures its own. Only a trace cut off at that budget that settled
		// nothing is read again, further out, from a capture of its own: a far capture decides whether the walk
		// was cut off, and a capture taken at another read's depth reports that a frame or two differently, so
		// it stays its own. The capture is kept out of a leaf's reach; see runtime_captureFrames.
		const capture = (limit) => {
			// The walk's two stage budgets read the one capture, at their own budgets, when the engine hands
			// structured call sites: the deeper capture is taken once, up front, and the first stage reads it
			// at the smaller budget. On the text path each stage captures its own — a capture at another
			// read's depth reports a frame or two differently — so the first stage reads one capture of its
			// own budget, as before. Any other read — the far one — captures its own, as the comment above
			// has it.
			let frames;
			if (limit === STAGE_FRAMES || limit === WALK_FRAMES) {
				if (base === null) base = hasFormatterHook() ? runtime_captureFrames(WALK_FRAMES) : false;
				if (base) frames = limit === WALK_FRAMES ? base : runtime_captureBudget(base, limit);
				else frames = runtime_captureFrames(limit);
			} else frames = runtime_captureFrames(limit);
			if (read) read.capture = frames;
			return frames;
		};
		let far = false;
		let base = null;
		let answer = walk(capture(STAGE_FRAMES), false);
		if (answer === undefined) answer = walk(capture(50), true);
		// Code recursing — Node's own (`util.inspect` deep in a value, say), a package's or the host's — can put more
		// frames than that between an access and the code that started it. The stack is read further out, and when
		// that still reaches the end of nothing the access is refused.
		if (answer === CUT_OFF) {
			far = true;
			// The window is cut off with the stack going on. When it holds only slothlet's and Node's own frames — a
			// pass over its raw call sites tells, before any frame is converted (see
			// runtime_windowHoldsOnlyOwn) — the record's frame is past it and nothing of anyone's is in it, so the
			// walk reads on to the whole stack, where the frame is (#2051). When the window holds a frame of
			// someone's or of no one's (a package recursing past it, say), the window's own reading stands, and the
			// read is refused, not taken to be a suspended call's.
			const farFrames = capture(FAR_FRAMES);
			if (farFrames.truncated && runtime_windowHoldsOnlyOwn(farFrames, FAR_FRAMES)) {
				// Only a suspended call's own code settles it there: none found is not the host's either.
				const past = runtime_ownFramePast((frame) => {
					const placement = place(frame);
					return placement?.matches.length > 0 && !isUnverifiedCode(frame, placement);
				});
				if (past && read) read.capture = past;
				answer = (past && walk(past, true)) ?? AMBIGUOUS;
			} else answer = walk(farFrames, true);
		}
		// A text stack an engine cuts short of the budget it was given does not report itself as cut: Firefox stops
		// its own capture a few frames before the budget on a stack that resumes across `await`s, so fewer frames
		// arrive than were asked for and `truncated` reads false. Such a trace places nothing not because the host
		// is running but because the module's frame was never read; the capture that placed the call is the stack at
		// this same point, so it is read to its end before the host is concluded (#690). A trace that filled the
		// budget it was given, or one already read to its end, has said all the stack says: the host answers. The
		// re-read is a text-path concern — a structured capture that is not truncated was read to the stack's end,
		// so reading further out there would see the same sites.
		if (answer === null && read !== null && !far && !hasFormatterHook() && !read.capture.truncated)
			answer = walk(capture(FAR_FRAMES), true);
		return answer === CUT_OFF ? AMBIGUOUS : answer;
	}

	/**
	 * Settle a job by the placed frames of its synchronous part: every one of them is code taking part in the access —
	 * the job's own, and the helpers it called or handed to a boundary — so all of them have to agree on the caller.
	 *
	 * Code no suspended call accounts for is refused ({@link UNACCOUNTED}), with one exception: a function that picked
	 * up after an `await` (`waiting` given) and that a suspended call is awaiting. That is another module's async
	 * function a call ran, or a helper's a leaf handed out, resuming inside a call whose file does not import it. Which
	 * call ran it the stack does not say (the call awaiting a promise need not be the call that started it), so it is
	 * held to every suspended call there is (see {@link LiveContextManager#tiedIdentity}), and whose code it is is told
	 * when the access is checked, by its frames, as in the async runtime. Such a function with no awaiting frame placed
	 * (a call that returned its promise without awaiting it) is held the same way to the suspended calls that were handed
	 * a function, when there are any (#917).
	 *
	 * @param {Array<{frame: object, matches: Array<object>, byFile: boolean}>} running - Placed frames of the synchronous
	 *   part, innermost first.
	 * @param {Array<{frame: object, matches: Array<object>, byFile: boolean}>} awaiting - Placed frames of the flows
	 *   awaiting it, innermost first.
	 * @param {boolean} truncated - Whether frames further out were cut off.
	 * @param {Set<object>|null} waiting - Every suspended call, when the job is a function picking up after an `await`.
	 * @returns {object|{tied: Array<object>}|symbol|undefined} The entry, the calls the access is held to, AMBIGUOUS,
	 *   UNACCOUNTED, or undefined when more frames could still settle it.
	 * @private
	 */
	#agree(running, awaiting, truncated, waiting) {
		let agreed = null;
		for (let ofIndex = 0, ofList = running; ofIndex < ofList.length; ofIndex++) {
			const { matches } = ofList[ofIndex];
			agreed = agreed ? keptAmong(agreed, matches) : matches;
			if (agreed.length) continue;
			if (!ArrayMethods.every(running, (placed) => !placed.matches.length)) return AMBIGUOUS;
			if (!waiting) return UNACCOUNTED;
			if (ArrayMethods.some(awaiting, (placed) => placed.matches.length))
				return SetMethods.size(waiting) === 1 ? setToArray(waiting)[0] : { tied: setToArray(waiting) };
			// The flows awaiting it may lie past the frames read.
			if (truncated) return undefined;
			// No frame of a waiting call is below it, but waiting calls were handed functions to run: a function passed into
			// a call that returned its promise without awaiting it picks up there with nothing of the call on the stack
			// (#917). It is held to every such call, and whose code it is is told by its frames when the access is checked,
			// as the async runtime's store has it. With no waiting call handed a function, it is code no call accounts for.
			const handed = filterList(setToArray(waiting), (entry) => entry.record?.handed === true);
			if (handed.length) return handed.length === 1 ? handed[0] : { tied: handed };
			// Code of the instance no call accounts for, picking up in a job of its own (a then getter the engine runs
			// while it resolves a call's promise, #1455): its definer answers, under no caller — the leaf its file was
			// built for, or a helper file's importing modules, as the code's frames tell it (#597's author answer). The
			// async runtime's ambient for such a job names no module, and the code is held to its definer alone; the
			// registration resolver keeps it unattributable (see #registrationIdentity, which reads the same stack
			// without a waiting set). The definer answers for the job's own code: the outermost frame placed, the
			// function the job started in — the frames inside it are helpers it called, and their definers stay in the
			// answer's ceiling (#597). The answer reads frames, and frame-read answers are a provenance concern (#597's
			// author answers live under provenance): with the permission system off, or provenance off, code no call
			// accounts for is refused, as it is without this answer.
			const orphanEntry = setToArray(waiting)[0] ?? null;
			const orphanRecord = orphanEntry?.record ?? null;
			if (
				orphanRecord?.wrapper &&
				orphanEntry.store?.slothlet?.handlers?.permissionManager?.isEnabled?.() &&
				orphanEntry.store?.slothlet?.config?.permissions?.caller?.provenance !== false
			) {
				let first = null;
				let ceiling = null;
				let told = true;
				for (let ofIndex = running.length - 1; ofIndex >= 0; ofIndex--) {
					const answer = runtime_orphanDefiner({ wrapper: orphanRecord.wrapper }, running[ofIndex].frame);
					if (!answer) {
						told = false;
						break;
					}
					if (first === null) {
						first = answer.wrapper;
						ceiling = answer.ceiling ?? null;
					} else ceiling = Reflect.apply(combineCeilings, undefined, concatLists([ceiling], [answer.wrapper, answer.ceiling ?? null]));
				}
				if (told && first !== null)
					return {
						currentWrapper: first,
						callerWrapper: null,
						record: { wrapper: first, parent: null, flagged: false, ceiling, orphanJob: true },
						orphan: true
					};
			}
			return UNACCOUNTED;
		}
		if (oneCall(agreed)) return agreed[0];
		// Different functions of one file: a frame in a candidate's own file names the function as well.
		for (let ofIndex = 0, ofList = running; ofIndex < ofList.length; ofIndex++) {
			const { frame, byFile } = ofList[ofIndex];
			if (!byFile) continue;
			const pinned = runtime_namedAmong(agreed, frame.head);
			if (pinned.length && oneCall(pinned)) return pinned[0];
		}
		return this.#narrow(awaiting, agreed, truncated);
	}

	/**
	 * Settle a job's placement, narrowing it by the frames further out when it names several calls.
	 * @param {Array<{frame: object, matches: Array<object>, byFile: boolean}>} placed - Placed frames to narrow by,
	 *   innermost first.
	 * @param {Array<object>|null} narrowed - The calls the job is already narrowed to, or null.
	 * @param {boolean} truncated - Whether frames further out were cut off.
	 * @returns {object|symbol|undefined} The entry, AMBIGUOUS, or undefined when more frames could still settle it.
	 * @private
	 */
	#narrow(placed, narrowed, truncated) {
		for (let ofIndex = 0, ofList = placed; ofIndex < ofList.length; ofIndex++) {
			const { frame, matches, byFile } = ofList[ofIndex];
			// Frames further out that are no suspended call's are flows awaiting this one: they cannot narrow.
			if (!matches.length) continue;
			let matched = narrowed ? keptAmong(matches, narrowed) : matches;
			if (!matched.length) return AMBIGUOUS;
			if (oneCall(matched)) return matched[0];
			// Different functions of one file: the frame names the function as well as the file. Only the text
			// before the location is searched, so a name inside the path cannot match by accident. Not tried for
			// a frame placed by module or import — the function there is the helper's, not the candidate's.
			if (byFile) {
				const pinned = runtime_namedAmong(matched, frame.head);
				if (pinned.length && oneCall(pinned)) return pinned[0];
			}
			narrowed = matched;
		}
		return truncated ? undefined : AMBIGUOUS;
	}

	/**
	 * Whether the currently-active flow belongs to the given instance — its base store, a
	 * `run()`/`scope()` child of it (`<id>__run_*`), or an instance whose `parentInstanceID` is it.
	 *
	 * Enforcement resolves a caller/store scoped to the instance doing the enforcing rather than to
	 * whichever instance happens to be globally active, so a nested instance's own boot is never
	 * enforced against an outer instance's ambient caller (#290). The manager is a singleton shared
	 * by every instance, so without this a leaf that boots a second `slothlet()` leaks its identity
	 * into the second instance's construction. Mirrors the child-context test in {@link LiveContextManager#runInContext}.
	 *
	 * @param {string|null} currentID - The globally-active instance id (`this.currentInstanceID`).
	 * @param {string} instanceID - The instance to test membership against.
	 * @returns {boolean} True when the active flow is that instance or a child scope of it.
	 * @private
	 */
	#flowBelongsToInstance(currentID, instanceID) {
		if (!currentID) return false;
		if (currentID === instanceID) return true;
		if (StringMethods.startsWith(currentID, instanceID + "__run_")) return true;
		const store = MapMethods.get(this.instances, currentID);
		const parent = store?.parentInstanceID;
		if (!parent) return false;
		if (parent === instanceID) return true;
		// A flow of this instance under the ID a full reload is moving it from: the reload switches the instance to its new
		// ID before its new copy loads, and moves the instance's run() / scope() stores over only once that copy is built.
		// In between, a call a run makes is still the run's, not one on the instance's own new store.
		const own = MapMethods.get(this.instances, instanceID);
		if (own === undefined || own.parentInstanceID) return false;
		const owner = own.slothlet;
		return owner !== null && typeof owner === "object" && store.slothlet === owner;
	}

	/**
	 * Register the EventEmitter context checker
	 * Must be called AFTER EventEmitter patching is enabled
	 * @public
	 */
	registerEventEmitterContextChecker() {
		setApiContextChecker(() => {
			// The raw field: whether any instance is live is all this asks, and it is asked per emit.
			return this.#activeID !== null;
		});
		// The AsyncResource capture in the EventEmitter helper restores an AsyncLocalStorage context,
		// which this manager does not use — and in a browser AsyncResource does not exist at all. A
		// listener registered by a module therefore had no captured identity of its own; it worked only
		// because this manager's active-instance field outlives every call, so `self` resolved for
		// whatever happened to be running. Pinning the registering module here gives that propagation a
		// real implementation, and attributes the listener to the module rather than to the host.
		/**
		 * Pin several callbacks registered at the same moment (a `then`'s two reactions) to one resolution
		 * of who registered them, so the registration is read once, not once per callback.
		 * @param {Function[]} listeners - Callbacks being registered.
		 * @returns {Function[]} Each callback, pinned where there is a caller to pin it to.
		 */
		const pinMany = (listeners) => {
			const pinned = pinManyFor(listeners);
			// Registered while a function another module handed over runs for that module (see `ACTING_FOR` in
			// `handlers/trusted-root`): each callback runs for that module too, whenever it is called back.
			const acting = trustedRootOwn.actingForNow();
			if (acting === null) return pinned;
			return mapList(pinned, (listener) =>
				typeof listener === "function"
					? function slothlet_actingForListener(...args) {
							return trustedRootOwn.runActingFor(acting, listener, this, args);
						}
					: listener
			);
		};
		/**
		 * {@link pinMany} for the identity alone.
		 * @param {Function[]} listeners - Callbacks being registered.
		 * @returns {Function[]} Each callback, pinned where there is a caller to pin it to.
		 */
		const pinManyFor = (listeners) => {
			// The store of the instance actually executing (#592) — of the run() / scope() flow the registering code is part
			// of, never one a sibling flow left in the active field — and who on it registered the callbacks.
			const active = this.tryGetContext();
			const store = active ? this.#flowStoreOf(active) : active;
			const registration = store ? this.#registrationIdentity(store) : null;
			// Registered by a file's own top level while slothlet loads it (#726): pinned to the load, so what the file
			// starts runs as the file's module, as the async runtime's store for the load has it.
			if (!registration?.wrapper && SetMethods.size(this.#loads)) {
				const loading = loadOnStack(this.#loads);
				// False: the registering code is a loading instance's, and no pending load could be told to own it —
				// several loads of the instance are pending and the import graph cannot say which one evaluated the
				// file. Refused, never guessed (#1175): an unattributable registration would run as whoever emits.
				if (loading === false) throw new SlothletError("REGISTRATION_OWNER_UNRESOLVED", {});
				if (loading)
					return mapList(listeners, (listener) => {
						if (typeof listener !== "function") return listener;
						recordRegisteredOwner(listener, loading.record()?.wrapper ?? null);
						return pinLoad(listener, loading);
					});
			}
			if (!store) return listeners;
			const { wrapper, ceiling, inFlight, ambiguous, loading } = registration;
			if (loading)
				return mapList(listeners, (listener) => {
					if (typeof listener !== "function") return listener;
					recordRegisteredOwner(listener, loading.record()?.wrapper ?? null);
					return pinLoad(listener, loading);
				});
			// Registered by the host with nothing in flight: no identity to pin. Unattributable module code: not handed the
			// host's standing either. Either way the callback still runs in the flow it was registered in, so it never
			// sees the context of a run() / scope() flow open when it fires.
			if (ambiguous || (!wrapper && !inFlight)) {
				// A callback Node runs that instance code registered opens no run of the host's (#1979): the
				// stack says whose the registering code is while it is still running, and the mark travels with
				// the job through its promise records. The host's own registrations read as none of the
				// instance's and keep opening runs of the host's. Nothing is named and nobody's rules are
				// carried: who the callback runs as stays as it was (#1809, #2309).
				// A callback set by one Node already runs for instance code is that code's too: the stack of the job
				// shows only the host's function then.
				const handed = !ambiguous && (this.#runningHanded || runtime_instanceCodeRunning(store.instanceID));
				return mapList(listeners, (listener) => {
					if (typeof listener !== "function") return listener;
					const inner = ambiguous ? listener : setOffListener(listener, store.instanceID);
					if (!handed) return carryFlow(inner, store, !ambiguous);
					return carryFlow(
						function slothlet_handedListener(...args) {
							const jobManager = liveContextManagerRef;
							const previous = jobManager.#runningHanded;
							jobManager.#runningHanded = true;
							try {
								return FunctionMethods.apply(inner, this, args);
							} finally {
								jobManager.#runningHanded = previous;
							}
						},
						store,
						!ambiguous
					);
				});
			}
			// A call one module's code made into another inside a run: what it pins is that call's alone, and the host's code
			// does not keep it (#1524; see scopeSource).
			const callOfAnother = !!store.parentInstanceID && store.currentWrapper === wrapper && !hostKeepsMadeIn(store);
			// A resource made there by the code of another file than the call's (a callback the caller handed it) is that
			// file's: its scope is kept for that file's code, and for the host's as the host keeps the run the code runs in
			// (#1524; see makerOfResource).
			const maker = callOfAnother && this.#pinSource !== null ? this.#makerOfResource(store) : null;
			return mapList(listeners, (listener) => {
				if (typeof listener !== "function") return listener;
				// What the listener runs for is recorded on the function the code registered, so what the emitter's
				// `listeners()` hands back is held to the rules of the module that registered each listener (#700).
				recordRegisteredOwner(listener, wrapper);
				const pinnedListener = carryFlow(pinListener(listener, store.instanceID, wrapper, ceiling ?? null), store, !wrapper);
				if (callOfAnother && this.#pinSource !== null && this.#pinSource !== false) {
					this.#pinSource.hostKeeps = maker !== null ? maker.hostKeeps : false;
					if (maker !== null) this.#pinSource.maker = maker;
				}
				return pinnedListener;
			});
		};
		/**
		 * The replacement for one callback that runs it in the flow it was registered in: the store's id is the active
		 * one for its synchronous run, and what was active is put back after. The callback holds the store, so one a
		 * `run()` / `scope()` registered still runs in that run's context after the run has returned (see
		 * reopenFlowStore), for as long as the callback itself is kept.
		 * @param {Function} listener - The callback, pinned or not.
		 * @param {object} flowStore - The store it was registered in.
		 * @param {boolean} [ofHost=false] - Whether the host registered it: who sets it off is then told, the resource
		 *   scope it is run from first (see {@link HostCallback}).
		 * @returns {Function} The callback, run in that flow.
		 */
		const carryFlow = (listener, flowStore, ofHost = false) => {
			const flowID = flowStore.instanceID;
			// A resource made in this flow keeps the store itself, so its scope can still tell the flow's family once the
			// run has returned and the store has left the instances (see scopeSource).
			if (this.#pinSource === false) this.#pinSource = { instanceID: flowID, wrapper: null, ceiling: null, loading: null, flowStore };
			else if (this.#pinSource !== null && this.#pinSource.instanceID === flowID) this.#pinSource.flowStore = flowStore;
			const ofRun = !!flowStore.parentInstanceID;
			return function slothlet_flowCarriedListener(...args) {
				const manager = liveContextManagerRef;
				if (ofHost && manager.#scopes.length !== 0) manager.#settleScope();
				const previous = manager.#activeID;
				const calledIn = manager.#calledIn;
				const reopened = ofRun && manager.#reopenFlowStore(flowStore);
				manager.#calledIn = previous;
				manager.#activeID = manager.#flowIfOpen(flowID);
				try {
					return FunctionMethods.apply(listener, this, args);
				} finally {
					manager.#activeID = previous;
					manager.#calledIn = calledIn;
					if (reopened) manager.#closeFlowStore(flowStore);
				}
			};
		};
		/**
		 * The replacement for a callback the host registered with nothing in flight: run as it is, except where a module's
		 * call running in another flow sets it off (a timer of the module's running a host emitter's `emit()`), which the
		 * flow the callback is carried into does not name: it runs as far as that call may then (see {@link HostCallback}).
		 * @param {Function} listener - The callback.
		 * @param {string} instanceID - Instance it was registered on.
		 * @returns {Function} The callback.
		 */
		const setOffListener = (listener, instanceID) =>
			function slothlet_hostListener(...args) {
				const manager = liveContextManagerRef;
				const by = manager.#callRunning(instanceID);
				return by === null
					? FunctionMethods.apply(listener, this, args)
					: manager.runRegisteredAsHost(instanceID, listener, this, args, new HostCallback(by));
			};
		/**
		 * The pinned replacement for one callback.
		 * @param {Function} listener - The callback.
		 * @param {string} instanceID - Instance it was registered on.
		 * @param {object|null} wrapper - The module that registered it, or null for the host.
		 * @param {object|null} ceiling - The call the registering code ran inside, when that call was not its own (#597).
		 * @returns {Function} The pinned callback.
		 */
		const pinListener = (listener, instanceID, wrapper, ceiling) => {
			if (this.#pinSource !== null) this.#pinSource = { instanceID, wrapper, ceiling, loading: null };
			return function slothlet_pinnedEventListener(...args) {
				// The instance can be gone by the time a deferred callback runs: a listener registered
				// before shutdown, or a timer already scheduled, still fires afterwards. Re-entering a
				// context that no longer exists throws CONTEXT_NOT_FOUND, and from a listener or timer
				// there is nobody to catch it — it surfaces as an uncaught exception and takes the
				// process down. Run the callback unpinned instead: with no context its `self` refuses,
				// which is the same fail-closed answer any unattributed deferred work gets.
				if (!MapMethods.has(liveContextManagerRef.instances, instanceID)) return FunctionMethods.apply(listener, this, args);
				// rawErrors: a listener's own throw must reach its emitter unchanged. Without it
				// runInContext would re-wrap anything that is not a SlothletError as
				// CONTEXT_EXECUTION_FAILED, rewriting errors an `error` handler is meant to receive.
				// Same reason the pinned-hook and pin call sites pass it.
				// A host registration made while calls were in flight runs as the host (#595): left unpinned
				// it would be attributed, when it runs, to whichever call is then the only one suspended.
				if (!wrapper)
					return liveContextManagerRef.runRegisteredAsHost(
						instanceID,
						listener,
						this,
						args,
						new HostCallback(liveContextManagerRef.#callRunning(instanceID))
					);
				// A promise the callback returns is the callback's own, handed back as it is (#597): followed to settle the
				// call, never reacted to, so a rejection its code leaves unhandled is reported and one it handles is not.
				return liveContextManagerRef.runInContext(
					instanceID,
					listener,
					this,
					args,
					wrapper,
					true,
					false,
					ceiling,
					null,
					false,
					false,
					false
				);
			};
		};
		/**
		 * The pinned replacement for a callback a file registered while it loaded: run as the file's module, found when
		 * the callback runs. With no module to run as (the file's node is gone, or which load registered it could not be
		 * told) it runs as no one, and is refused.
		 * @param {Function} listener - The callback.
		 * @param {object|false} loading - The load (see createModuleLoad), or false when it could not be told.
		 * @returns {Function} The pinned callback.
		 */
		const pinLoad = (listener, loading) => {
			if (this.#pinSource !== null) this.#pinSource = { instanceID: null, wrapper: null, ceiling: null, loading };
			return function slothlet_pinnedLoadListener(...args) {
				const manager = liveContextManagerRef;
				const instanceID = loading ? loading.instanceID() : null;
				// The instance is gone: unpinned, as any callback that outlives its instance.
				if (loading && (instanceID === null || !MapMethods.has(manager.instances, instanceID)))
					return FunctionMethods.apply(listener, this, args);
				const record = loading ? loading.record() : null;
				// The load-pinned owner the registration recorded is the load's module, found when it can be (#1175):
				// record() is null while the file loads, so the pin re-reads it whenever it runs and holds it once it
				// resolves — what the emitter's listeners() hand back is then held to the module the load evaluated.
				if (record) recordRegisteredOwner(listener, record.wrapper);
				if (!record) return manager.#runAsNoOne(instanceID, listener, this, args);
				return manager.runInContext(
					instanceID,
					listener,
					this,
					args,
					record.wrapper,
					true,
					false,
					null,
					null,
					false,
					false,
					false,
					record,
					loading
				);
			};
		};
		/**
		 * Pin the reactions registered on the promise a leaf's call returned to that call's caller, as resolved when it was
		 * entered (see #callResults), instead of resolving who registered them from the stack: the code registering them
		 * is the caller's, which the call's entry already resolved. Only where that answer is the one a registration would
		 * give without reading the stack; anything else (null) is pinned as pinMany pins it.
		 * @param {Promise<unknown>} result - The promise the call returned.
		 * @param {Function[]} listeners - The reactions.
		 * @returns {Function[]|null} Each reaction pinned, or null.
		 */
		const forResult = (result, listeners) => {
			const call = WeakMapMethods.get(this.#callResults, result);
			const identity = call?.identity;
			// A caller that could not be told, a loading file, an authoritative entry: resolved as any registration is.
			if (!identity || identity.unresolved || SetMethods.size(this.#loads) || call.store.__authoritativeWrapper) return null;
			// A module caller is pinned with the record it ran under; one without (a caller several calls account for, or
			// inherited from a scope) is resolved as any registration is.
			if (identity.currentWrapper && !identity.record) return null;
			// The registration's store is the flow the registering code is part of (see flowStoreOf): the call's own store
			// when that is the active one and is no `run()` / `scope()` store, or the code is part of its flow without a
			// look at the stack.
			const store = call.store;
			if (this.tryGetContext() !== store) return null;
			const family = store.parentInstanceID;
			if (
				family &&
				family !== store.instanceID &&
				!this.#carriesAwaits &&
				!ArrayMethods.some(this.#enteredFor(store), (entry) => entry !== null)
			)
				return null;
			const wrapper = identity.currentWrapper ?? null;
			const ceiling = wrapper ? (identity.ceiling ?? null) : null;
			// The call is in flight, so a host caller is pinned as the host (#595).
			return mapList(listeners, (listener) =>
				typeof listener === "function" ? carryFlow(pinListener(listener, store.instanceID, wrapper, ceiling), store, !wrapper) : listener
			);
		};
		const pinOne = (listener) => pinMany([listener])[0];
		// A callback deferred in a run() / scope() is the run's work until it has run, been cleared or been removed (see
		// holdForCurrentFlow in helpers/caller-pinning).
		pinOne.hold = () => {
			if (this.#nothingToPin()) return null;
			const active = this.tryGetContext();
			const store = active ? this.#flowStoreOf(active) : active;
			// Work in a run's store is the run's (see RUN_COPY); a file's top level registers with no store of its own
			// while its load runs, and its work is that load's generation's (see GENERATION_RECORD) — a reload that
			// replaces the load drains it once nothing of its generation holds on (#1041).
			if (store) {
				if (store[RUN_COPY] !== undefined) return holdRunWorkOnce(store[RUN_COPY]);
				if (store[GENERATION_RECORD] !== undefined) return holdRunWorkOnce(store[GENERATION_RECORD]);
				// A callback the load pinned (see pinLoad) runs as its file's module: the work it starts is the load's
				// generation's, told from the entered call that runs it (#1041). An entry that names a module of its own
				// without a load answers for no generation here, as without the fallback.
				const entered = this.#enteredFor(store);
				for (let index = entered.length - 1; index >= 0; index--) {
					const entry = entered[index];
					if (entry === null || entry === undefined) continue;
					if (entry.loading !== undefined && entry.loading !== null) {
						const loadingGeneration = entry.loading[GENERATION_RECORD];
						if (loadingGeneration !== undefined && loadingGeneration !== null) return holdRunWorkOnce(loadingGeneration);
					}
					break;
				}
			}
			const loading = SetMethods.size(this.#loads) === 0 ? null : loadOnStack(this.#loads);
			const generation = loading === null ? null : loading[GENERATION_RECORD];
			if (generation !== null && generation !== undefined) return holdRunWorkOnce(generation);
			// A reaction of a counted promise that outlived its load and every store: the work it starts is its
			// generation's, which the reaction's job carries (see before) (#1041).
			const inherited = this.#countingGeneration;
			return inherited === null || inherited === undefined ? null : holdRunWorkOnce(inherited);
		};
		// The run record of the run() / scope() running now, for work that starts later than it is registered (an
		// observer counts from its first observe(), see holdForCurrentFlow in helpers/caller-pinning).
		pinOne.record = () => {
			if (this.#nothingToPin()) return null;
			const active = this.tryGetContext();
			const store = active ? this.#flowStoreOf(active) : active;
			if (store) {
				if (store[RUN_COPY] !== undefined) return store[RUN_COPY];
				if (store[GENERATION_RECORD] !== undefined) return store[GENERATION_RECORD];
				// A callback the load pinned (see pinLoad) runs as its file's module: the work it starts later is the
				// load's generation's, told from the entered call that runs it (#1041).
				const entered = this.#enteredFor(store);
				for (let index = entered.length - 1; index >= 0; index--) {
					const entry = entered[index];
					if (entry === null || entry === undefined) continue;
					if (entry.loading !== undefined && entry.loading !== null) {
						const loadingGeneration = entry.loading[GENERATION_RECORD];
						if (loadingGeneration !== undefined && loadingGeneration !== null) return loadingGeneration;
					}
					break;
				}
			}
			const loading = SetMethods.size(this.#loads) === 0 ? null : loadOnStack(this.#loads);
			if (loading !== null && loading[GENERATION_RECORD] !== undefined) return loading[GENERATION_RECORD];
			// A reaction of a counted promise that outlived its load and every store counts its later work toward the
			// generation its job carries (see before) (#1041).
			const inherited = this.#countingGeneration;
			return inherited === null || inherited === undefined ? null : inherited;
		};
		pinOne.many = pinMany;
		pinOne.forResult = forResult;
		pinOne.idle = () => this.#nothingToPin();
		pinOne.scope = (listener) => this.#pinScope(pinOne, listener);
		setApiCallerPinner(pinOne);
		liveContextManagerRef = this;
	}

	/**
	 * Whether a callback registered now would run exactly as it does unpinned: no `run()` / `scope()` flow is active, no
	 * module call is executing, waiting or started the flow running now, no file is loading and no resource scope is
	 * open. The active-instance field then names an instance's own store, as it will when a callback the event loop
	 * calls from an empty stack runs. A few field reads, so a boundary that sees many calls outside every flow (see
	 * `helpers/node-callback-context`) pays nothing more.
	 * @returns {boolean} True when there is nothing to pin.
	 * @private
	 */
	#nothingToPin() {
		if (this.#syncDepth !== 0 || this.#runningStarter !== null || this.#scopes.length !== 0 || this.#pendingScope !== null) return false;
		if (SetMethods.size(this.#busyStores) !== 0 || SetMethods.size(this.#loads) !== 0) return false;
		const id = this.#activeID;
		if (id === null) return true;
		const store = MapMethods.get(this.instances, id);
		// A removed run() / scope() store stands for its instance's own (see removedRunBase).
		if (store === undefined) return this.#removedRunBase(id) !== id;
		return !store.parentInstanceID && !store.__authoritativeWrapper && !(store.__enteredCalls?.length > 0);
	}

	/**
	 * Pin a callback that runs code in a resource's scope: what an `AsyncResource`, a function
	 * `AsyncLocalStorage.snapshot()` made or one `AsyncLocalStorage.bind()` bound runs later (see
	 * `helpers/async-resource-context`). Whoever holds the resource chooses the code it runs, so the pin is entered as it
	 * would be for any callback, and the frames tell whose code it is once the code reads anything: the code of the
	 * module (or the load, or the host) that made the resource keeps it, as does code that code calls; anyone else's code
	 * runs as whatever was running where the resource was used, as though nothing had been pinned (see
	 * {@link LiveContextManager#settleScope}). This is the async runtime's rule for code that enters another flow by
	 * itself (see `runningOutsideFlow` in `handlers/frame-placement`).
	 * @param {Function} pinOne - The pinner (see {@link LiveContextManager#registerEventEmitterContextChecker}).
	 * @param {Function} listener - The callback.
	 * @returns {Function} The pinned callback; the callback itself when there is nothing to pin it to.
	 * @private
	 */
	#pinScope(pinOne, listener) {
		const manager = this;
		/**
		 * The callback, run inside the pin.
		 * @param {...*} args - Its arguments.
		 * @returns {*} What it returned.
		 */
		const entered = function slothlet_resourceScopeEntered(...args) {
			return manager.#runScope(listener, this, args);
		};
		this.#pinSource = false;
		let pinned;
		let source;
		try {
			pinned = pinOne(entered);
		} finally {
			source = this.#pinSource;
			this.#pinSource = null;
		}
		if (pinned === entered) return listener;
		return function slothlet_resourceScope(...args) {
			const outer = manager.#pendingScope;
			manager.#pendingScope = { state: manager.#scopeState(), ...manager.#scopeSource(source) };
			let result;
			try {
				result = FunctionMethods.apply(pinned, this, args);
			} finally {
				manager.#pendingScope = outer;
			}
			if (result !== SCOPE_RESULT) return result;
			result = manager.#scopeResult;
			manager.#scopeResult = undefined;
			return result;
		};
	}

	/**
	 * Whose code a resource scope is about to run in, and whether the code using the resource is that code: the module
	 * of the call or load the scope is pinned to (with the call that code ran inside, when it was handed it), or the
	 * host's for a pin to the host. Code of the scope's own, or the host's, putting the scope in place keeps it, as in the
	 * async runtime (see `runningOutsideFlow` in `handlers/frame-placement`): nothing in the scope is told then.
	 * @param {object|false|null} source - What the scope was pinned to (see {@link LiveContextManager#pinSource}).
	 * @returns {{owners: Array<object>, family: string|null, kept: boolean, hostKeeps?: boolean, tellsHost?: boolean}} The
	 *   scope's code; `tellsHost` when the host's own code in the scope is told apart even where the scope is kept.
	 * @private
	 */
	#scopeSource(source) {
		const owners = [];
		let instanceID = null;
		if (source) {
			if (source.loading) {
				const loading = source.loading;
				instanceID = loading.instanceID();
				const record = loading.record();
				if (record?.wrapper) listPush(owners, record.wrapper);
				// The loaded file itself, which a module's node need not name: its code is the load's.
				if (typeof loading.filePath === "string")
					listPush(
						owners,
						Objects.freeze({
							__proto__: null,
							slothlet: loading.slothlet,
							____slothletInternal: Objects.freeze({ __proto__: null, filePath: loading.filePath, apiPath: "", moduleID: loading.moduleID })
						})
					);
			} else {
				instanceID = source.instanceID;
				if (source.wrapper) listPush(owners, source.wrapper);
				const ceiling = source.ceiling;
				if (Arrays.isArray(ceiling)) appendList(owners, ceiling);
				else if (ceiling) listPush(owners, ceiling);
			}
		}
		const store = instanceID === null ? undefined : MapMethods.get(this.instances, instanceID);
		let family = store ? (store.parentInstanceID ?? store.instanceID) : null;
		if (family === null) {
			// The store is gone because its `run()` / `scope()` has returned (a run removes its store when its callback
			// settles): the resource keeps the store it was made in, so the flow's family is still resolvable, and the
			// scope is told by the frames exactly as while the run was open — the maker's own code keeps the pin, anyone
			// else's runs as whatever was running where the resource was used (see returnedFlowFamily).
			family = source?.flowStore ? this.#returnedFlowFamily(instanceID, source.flowStore) : null;
			if (family === null) return { owners, family, kept: true };
		}
		// A resource another file's code made inside a module's call is that file's (see makerOfResource): its code keeps
		// the pin, not the call's.
		if (source?.maker) {
			owners.length = 0;
			appendList(owners, source.maker.owners);
		}
		// The host's code keeps the pin unless the resource was made by a call one module's code made into another inside
		// a run, which is that call's alone (#1524).
		const hostKeeps = source?.hostKeeps !== false;
		let answer;
		this.#tellingScope = true;
		try {
			answer = runningOutsideFlow(family, owners, false, hostKeeps);
		} catch {
			// The stack could not be read (the global `Error` was changed): the code is not taken for the scope's.
			answer = { outside: true };
		} finally {
			this.#tellingScope = false;
		}
		// Code that keeps the scope puts the pin in place as it is; where the host keeps the run, the host's own code in the
		// scope is still told apart once it reads anything, the maker's own code calling it included (see settleScope).
		return { owners, family, hostKeeps, tellsHost: hostKeeps, kept: answer === null || !answer.outside };
	}

	/**
	 * Who makes a resource in the store of a call one module's code made into another inside a run, when the code making
	 * it is a leaf of another file than the call's (a callback the caller handed the call): that leaf, and whether the
	 * host's code keeps the run the leaf's code runs in, as it keeps the run when the leaf's file opened it (see
	 * `hostKeepsMadeIn` in `helpers/flow-stores`). The maker is the file whose code made the resource (#1524). Null when
	 * the code is the call's own, or its frames name no leaf.
	 * @param {object} store - The call's store.
	 * @returns {?{owners: Array<object>, hostKeeps: boolean}} The maker.
	 * @private
	 */
	#makerOfResource(store) {
		let maker;
		try {
			maker = makingLeaf(store.parentInstanceID ?? store.instanceID);
			/* v8 ignore start */
		} catch {
			// Defensive: a stack that cannot be read can occur, but the pin read the stack a moment before in the same step
			// to place the call the resource is made in, with no code running between, and refused there first, so the suite
			// cannot reproduce it here. The resource is then the call's, as its store names.
			return null;
		}
		/* v8 ignore stop */
		const file = maker?.____slothletInternal?.filePath;
		if (!maker || maker === store.currentWrapper || file === store.currentWrapper?.____slothletInternal?.filePath) return null;
		const hostKeeps = hostKeepsRunOf(MapMethods.get(this.instances, store.instanceID), file) ?? false;
		return Objects.freeze({ __proto__: null, owners: Objects.freeze([maker]), hostKeeps });
	}

	/**
	 * The family a resource's pin belongs to when the `run()` / `scope()` store the resource was made in has left the
	 * instances because that run has returned: the instance the store belongs to, resolved as reopenFlowStore resolves
	 * it for the work the run left behind. Null when the instance is gone — the pin then stands, as for any callback
	 * that outlives its instance.
	 * @param {string} instanceID - The store id the pin names.
	 * @param {object} flowStore - The store the resource was made in (see {@link LiveContextManager#scopeSource}).
	 * @returns {string|null} The family, or null.
	 * @private
	 */
	#returnedFlowFamily(instanceID, flowStore) {
		const parent = flowStore.parentInstanceID;
		if (parent && MapMethods.has(this.instances, parent)) return parent;
		// A reload or restart since gave the instance a new ID; the store names the instance it holds as its `slothlet`,
		// under the ID that instance has now (see reopenFlowStore).
		const owner = flowStore.slothlet;
		const current = owner !== null && typeof owner === "object" ? owner.instanceID : undefined;
		if (typeof current === "string" && MapMethods.has(this.instances, current)) return current;
		// A removed `run()` / `scope()` store of a live instance whose base the store's own fields do not name (see
		// removedRunBase).
		const base = this.#removedRunBase(instanceID);
		if (base !== instanceID && MapMethods.has(this.instances, base)) return base;
		return null;
	}

	/**
	 * Run a resource scope's callback inside the pin it was entered through, remembering what the pin changed so the scope
	 * can be told (see {@link LiveContextManager#settleScope}).
	 * @param {Function} listener - The callback.
	 * @param {*} thisArg - Its receiver.
	 * @param {Array<*>} args - Its arguments.
	 * @returns {*} What it returned.
	 * @private
	 */
	#runScope(listener, thisArg, args) {
		const pending = this.#pendingScope;
		this.#pendingScope = null;
		// Put in place by the scope's own code, or not told at all: the pin stands, as for any callback. Where the host keeps
		// the run, the host's own code in it is still told apart (see settleScope).
		if (pending === null || (pending.kept && !pending.tellsHost)) return FunctionMethods.apply(listener, thisArg, args);
		const scope = this.#scopeOf(pending.state, this.#scopeState(), pending);
		// Nothing was entered (the instance the pin was made for is gone): the callback runs as it is.
		if (scope === null) return FunctionMethods.apply(listener, thisArg, args);
		scope.kept = pending.kept;
		listPush(this.#scopes, scope);
		let result;
		try {
			result = FunctionMethods.apply(listener, thisArg, args);
		} finally {
			ArrayMethods.pop(this.#scopes);
			// The host's standing the host's code was given in the scope goes before the pin's own exit (see settleScope).
			if (scope.host !== null) this.#leaveHost(scope.host);
			// Put the pin back in place for its own exit, which restores what it replaced.
			if (scope.swapped) this.#applyScopeState(scope, "after");
		}
		// The pin holds its state until a promise the callback returns settles, for the code after the callback's
		// `await`s. It is not held for code that was told to be someone else's, nor for an async callback that read
		// nothing before its first `await`: nothing said whose code that is, and what runs after the `await` is told from
		// the stack, as any code no pin holds. The pin's exit then restores its state at once. Nor is it held for the
		// host's own code, which ran with the host's standing (see settleScope): what runs after its `await`s carries the
		// flow its promises were made in, as the host. A scope kept by the code that put it in place holds as before.
		if (scope.swapped || ((scope.host !== null || (!scope.own && !scope.kept)) && util.types.isPromise(result))) {
			this.#scopeResult = result;
			return SCOPE_RESULT;
		}
		return result;
	}

	/**
	 * What a pin changes: the active-instance field, and each store's entered calls and caller fields.
	 * @returns {{activeID: string|null, stores: Array<{store: object, entered: Array<*>, fields: Array<*>}>}} The state.
	 * @private
	 */
	#scopeState() {
		const stores = [];
		for (let ofIndex = 0, ofList = mapValuesToArray(this.instances); ofIndex < ofList.length; ofIndex++) {
			const store = ofList[ofIndex];
			listPush(stores, {
				store,
				entered: copyList(this.#enteredFor(store)),
				fields: [store.currentWrapper, store.callerWrapper, store.callerCeiling, store.__authoritativeWrapper, store.__authoritativeCeiling]
			});
		}
		return { activeID: this.#activeID, stores };
	}

	/**
	 * A resource scope: what its pin changed, and the code that keeps it (see {@link LiveContextManager#scopeSource}).
	 * Null when the pin entered nothing.
	 * @param {object} before - The state before the pin (see {@link LiveContextManager#scopeState}).
	 * @param {object} after - The state inside it.
	 * @param {{owners: Array<object>, family: string}} source - The code that keeps it.
	 * @returns {{before: string|null, after: string|null, touched: Array<object>, owners: Array<object>, family: string, hostKeeps: boolean, kept: boolean, host: object[]|null, swapped: boolean, own: boolean}|null}
	 *   The scope: `kept` when the code that put it in place keeps it (only the host's own code in it is told then), and
	 *   `host` the stores the host's standing was pushed onto once the host's own code in it was told (see settleScope).
	 * @private
	 */
	#scopeOf(before, after, source) {
		const store = MapMethods.get(this.instances, after.activeID);
		if (!store) return null;
		const touched = [];
		for (let ofIndex = 0, ofList = after.stores; ofIndex < ofList.length; ofIndex++) {
			const now = ofList[ofIndex];
			const was = ArrayMethods.find(before.stores, (state) => state.store === now.store);
			if (!was) continue;
			let changed = was.entered.length !== now.entered.length;
			for (let i = 0; !changed && i < now.fields.length; i++) changed = was.fields[i] !== now.fields[i];
			if (changed) listPush(touched, { store: now.store, before: was, after: now });
		}
		if (!touched.length && before.activeID === after.activeID) return null;
		return {
			before: before.activeID,
			after: after.activeID,
			touched,
			owners: source.owners,
			family: source.family,
			hostKeeps: source.hostKeeps !== false,
			kept: false,
			host: null,
			swapped: false,
			own: false
		};
	}

	/**
	 * Put the stores a resource scope's pin changed back as they were before it, or as the pin left them.
	 * @param {object} scope - The scope (see {@link LiveContextManager#scopeOf}).
	 * @param {"before"|"after"} which - Which state.
	 * @returns {void}
	 * @private
	 */
	#applyScopeState(scope, which) {
		this.#activeID = scope[which];
		for (let ofIndex = 0, ofList = scope.touched; ofIndex < ofList.length; ofIndex++) {
			const touched = ofList[ofIndex];
			const { entered, fields } = touched[which];
			const now = this.#enteredFor(touched.store);
			now.length = 0;
			appendList(now, entered);
			touched.store.currentWrapper = fields[0];
			touched.store.callerWrapper = fields[1];
			touched.store.callerCeiling = fields[2];
			touched.store.__authoritativeWrapper = fields[3];
			touched.store.__authoritativeCeiling = fields[4];
		}
	}

	/**
	 * The record of the module call that was running synchronously where a resource's scope was entered, below the pin the
	 * scope put in place (see {@link LiveContextManager#scopeOf}): the call whose pinned timer or listener runs the scope.
	 * Null where the host runs it (or nothing does).
	 * @param {object} scope - The scope.
	 * @returns {object|null} The record.
	 * @private
	 */
	#callBelowScope(scope) {
		for (let at = 0; at < scope.touched.length; at++) {
			const touched = scope.touched[at];
			if (touched.store.instanceID !== scope.family) continue;
			const entered = touched.before.entered;
			for (let index = entered.length - 1; index >= 0; index--) {
				const entry = entered[index];
				if (!entry) continue;
				if (entry === HOST_ENTRY || entry === UNATTRIBUTED_ENTRY) return null;
				return inheritsFrom(entry, HostCallback) ? entry.by : entry;
			}
		}
		return null;
	}

	/**
	 * Tell the innermost resource scope by the code running in it, once that code reads anything (see
	 * {@link LiveContextManager#pinScope}): code of anyone but the module the scope was pinned to takes the pin back
	 * out, so it and the rest of the scope's synchronous code run as whatever was running where the resource was used.
	 * Only code running directly in the scope is told: a call it entered since was entered as whatever the scope was
	 * when that call began.
	 * @returns {void}
	 * @private
	 */
	#settleScope() {
		const scope = this.#scopes[this.#scopes.length - 1];
		if (scope.swapped || scope.host !== null || this.#tellingScope) return;
		for (let ofIndex = 0, ofList = scope.touched; ofIndex < ofList.length; ofIndex++) {
			const touched = ofList[ofIndex];
			if (this.#enteredFor(touched.store).length !== touched.after.entered.length) return;
		}
		this.#tellingScope = true;
		let answer;
		let host = false;
		try {
			// The host's own code, where the host keeps the run: it counts as the host's in whatever store it runs (#1524),
			// so it keeps the run's context with the host's standing. Code runs as the host only where the host started it:
			// host code a module's code called is not the host's own here.
			const stack = readNearStack();
			if (scope.hostKeeps !== false) host = hostCodeRunning(scope.family, stack);
			answer = host || scope.kept ? null : runningOutsideFlow(scope.family, scope.owners, false, scope.hostKeeps !== false, stack);
		} catch {
			// The stack could not be read (the global `Error` was changed): the code is not taken for the scope's.
			answer = { outside: true };
		} finally {
			this.#tellingScope = false;
		}
		if (host) {
			scope.own = true;
			// A module's pinned timer or listener the resource's scope runs inside started this code: it keeps that call's
			// identity, as a host listener a module's call set off does (see {@link HostCallback}).
			const by = this.#callBelowScope(scope);
			scope.host = this.#enterHost(by === null ? HOST_ENTRY : new HostCallback(by));
			return;
		}
		// Put in place by the scope's own code: the pin stands for everything else, as for any callback.
		if (scope.kept) return;
		if (answer === null || !answer.outside) {
			if (answer !== null) scope.own = true;
			return;
		}
		scope.swapped = true;
		this.#applyScopeState(scope, "before");
	}

	/**
	 * Whether the code running now is the host's own (see `hostCodeRunning` in `handlers/frame-placement`), for the
	 * instance a scope or a promise job carries the host's standing for: a promise only that code makes carries the
	 * standing on (see {@link LiveContextManager#holdFlowHooks}). False when the stack cannot be read in full.
	 * @param {string|null} family - The instance (null when the scope names none: then false).
	 * @returns {boolean} True for the host's own code.
	 * @private
	 */
	#hostCodeNow(family) {
		const telling = this.#tellingScope;
		this.#tellingScope = true;
		try {
			return hostCodeRunning(family);
		} finally {
			this.#tellingScope = telling;
		}
	}

	/**
	 * Push a host entry onto the entered stack of every store, so the host is the answer whichever
	 * instance the code running next calls into — not only the store the pin was taken against (#601).
	 *
	 * @param {symbol|HostCallback} [entry=HOST_ENTRY] - The entry.
	 * @returns {object[]} The stores pushed onto, for {@link LiveContextManager#leaveHost}.
	 * @private
	 */
	#enterHost(entry = HOST_ENTRY) {
		const stores = mapValuesToArray(this.instances);
		for (let ofIndex = 0, ofList = stores; ofIndex < ofList.length; ofIndex++) {
			const store = ofList[ofIndex];
			listPush(this.#enteredFor(store), entry);
		}
		return stores;
	}

	/**
	 * Pop the host entries {@link LiveContextManager#enterHost} pushed. Entries are strictly nested —
	 * synchronous code pushes and pops in order — so each store's top entry is the one pushed there.
	 *
	 * @param {object[]} stores - The stores returned by `#enterHost`.
	 * @returns {void}
	 * @private
	 */
	#leaveHost(stores) {
		for (let ofIndex = 0, ofList = stores; ofIndex < ofList.length; ofIndex++) {
			const store = ofList[ofIndex];
			ArrayMethods.pop(this.#enteredFor(store));
		}
	}

	/**
	 * The flow the callback being carried into its own flow was run from (see `carryFlow` in
	 * {@link LiveContextManager#registerEventEmitterContextChecker}), or null.
	 * @type {string|null}
	 * @private
	 */
	#calledIn = null;

	/**
	 * The record of the module call running synchronously where a callback is run: the innermost entry that names one, on
	 * the flow the callback was run from, or on the instance's own store. Null where the host runs it.
	 * @param {string} instanceID - The instance the callback was registered on.
	 * @returns {object|null} The record.
	 * @private
	 */
	#callRunning(instanceID) {
		if (this.#syncDepth === 0) return null;
		const from = this.#calledIn === null ? undefined : MapMethods.get(this.instances, this.#calledIn);
		const stores = [from, MapMethods.get(this.instances, instanceID)];
		for (let at = 0; at < stores.length; at++) {
			if (stores[at] === undefined) continue;
			const entered = this.#enteredFor(stores[at]);
			for (let index = entered.length - 1; index >= 0; index--) {
				const entry = entered[index];
				if (!entry) continue;
				if (entry === HOST_ENTRY || entry === UNATTRIBUTED_ENTRY) return null;
				return inheritsFrom(entry, HostCallback) ? entry.by : entry;
			}
		}
		return null;
	}

	/**
	 * Run a host-registered deferred callback as the host.
	 *
	 * The synchronous body runs with a host entry on every instance's stack, so any identity read inside
	 * it — on whichever instance it calls into — is the host's rather than whichever call happens to be
	 * suspended there. Unlike `runInContext(…, asHost)` the store's fields are left untouched: the host
	 * registered it, so there is no module identity to keep alive.
	 *
	 * A callback that returns a promise (an async callback) resumes between its own awaits with nothing
	 * entered. It needs nothing more: a suspended call is told apart from the stack, and code the stack
	 * attributes to none of them, such as the resumed callback, runs as the host.
	 *
	 * @param {string} instanceID - Instance the callback was registered against.
	 * @param {Function} fn - The callback.
	 * @param {*} thisArg - `this` for the callback.
	 * @param {Array} args - Arguments for the callback.
	 * @param {symbol|HostCallback} [entry=HOST_ENTRY] - The host's entry it runs under.
	 * @returns {*} The callback's return value; its own errors propagate unchanged.
	 * @public
	 */
	runRegisteredAsHost(instanceID, fn, thisArg, args, entry = HOST_ENTRY) {
		// The instance shut down after the registration: nothing left to attribute to.
		if (!MapMethods.has(this.instances, instanceID)) return FunctionMethods.apply(fn, thisArg, args);
		const previousInstanceID = this.#activeID;
		this.#activeID = instanceID;
		const stores = this.#enterHost(entry);
		this.#syncDepth++;
		let result;
		try {
			result = FunctionMethods.apply(fn, thisArg, args);
		} finally {
			this.#syncDepth--;
			this.#leaveHost(stores);
			this.#activeID = previousInstanceID;
		}
		return result;
	}

	/**
	 * The loads of module files in progress (see {@link LiveContextManager#runModuleLoad}).
	 * @type {Set<object>}
	 * @private
	 */
	#loads = new Set();

	/**
	 * Run the load of a module file, remembered as in progress until it settles (#726): what the file's top level
	 * registers meanwhile (a timer, a listener, a reaction) is pinned to the load, and runs later as the file's module.
	 * The async manager carries the same identity in a store.
	 *
	 * @param {object} loading - The load (see createModuleLoad).
	 * @param {function(): *} fn - What loads the file.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runModuleLoad(loading, fn) {
		SetMethods.add(this.#loads, loading);
		// The load's evaluation and everything its code starts is the load generation's work: the promise hooks run from
		// here, so the first promise of it is counted (the run-watcher keeps them on while the record holds work, and
		// the record's own end stops them again) (#1041).
		this.#countRunWork(true);
		let result;
		try {
			result = fn();
		} catch (error) {
			SetMethods.delete(this.#loads, loading);
			throw error;
		}
		if (!util.types.isPromise(result)) {
			SetMethods.delete(this.#loads, loading);
			return result;
		}
		const done = () => SetMethods.delete(this.#loads, loading);
		nativeThen(result, done, done);
		return result;
	}

	/**
	 * Whether nothing slothlet entered is executing on an instance's store: no call, no pin to the host, no code run as
	 * no module. Code running then was started by nothing slothlet entered, so only its frames can say whose it is.
	 * @param {string} instanceID - The instance.
	 * @returns {boolean} True when nothing is entered.
	 * @internal
	 */
	isAmbient(instanceID) {
		const store = this.tryGetContext(instanceID);
		if (!store) return true;
		if (store.__authoritativeWrapper) return false;
		return ArrayMethods.every(this.#enteredFor(store), (entry) => entry === null);
	}

	/**
	 * The instance whose flow is running: the one slothlet entered synchronously (a call, a pinned callback, a `run()`
	 * or `scope()` callback) or whose waiting call the stack shows to have picked up, or null when nothing names one.
	 * The active-instance field alone does not: it keeps naming the last instance used while no flow of any runs. Code
	 * of a file that carries no instance tag (a CommonJS file two instances load) is that instance's while its flow
	 * runs.
	 * @returns {string|null} The instance's id.
	 * @internal
	 * @example
	 * contextManager.runningInstanceID(); // "slothlet_abc" inside one of its calls, null in the host's own flow
	 */
	runningInstanceID() {
		const id = this.currentInstanceID;
		if (id === null || id === undefined) return null;
		const family = this.#familyOf(id);
		// Naming an instance's own store while nothing of any instance is entered or waiting, the field is only the
		// last instance used. A `run()` / `scope()` store is active only while its callback runs.
		if (id === family && this.#syncDepth === 0 && SetMethods.size(this.#busyStores) === 0) return null;
		return family;
	}

	/**
	 * Run a callback as no module and not as the host, for as long as its synchronous body runs: a permission check made
	 * from it fails closed.
	 * @param {string|null} instanceID - The instance, or null to hold every instance's store.
	 * @param {Function} fn - The callback.
	 * @param {*} thisArg - `this` for it.
	 * @param {Array} args - Its arguments.
	 * @returns {*} What it returned.
	 * @private
	 */
	#runAsNoOne(instanceID, fn, thisArg, args) {
		const stores =
			instanceID !== null && MapMethods.has(this.instances, instanceID)
				? [MapMethods.get(this.instances, instanceID)]
				: mapValuesToArray(this.instances);
		for (let ofIndex = 0, ofList = stores; ofIndex < ofList.length; ofIndex++) {
			const store = ofList[ofIndex];
			listPush(this.#enteredFor(store), UNATTRIBUTED_ENTRY);
		}
		this.#syncDepth++;
		try {
			return FunctionMethods.apply(fn, thisArg, args);
		} finally {
			this.#syncDepth--;
			for (let ofIndex = 0, ofList = stores; ofIndex < ofList.length; ofIndex++) {
				const store = ofList[ofIndex];
				ArrayMethods.pop(this.#enteredFor(store));
			}
		}
	}

	/**
	 * Whether a `run()` / `scope()` opened now, with no module's call opening it, is the host's (see HOST_RUN_STORE in
	 * `helpers/flow-stores`). One opened outside every run is. One opened inside a run is where the host started the code
	 * opening it there, told as it is for a promise of that run: a host function a module handed to a timer opens no run
	 * of the host's (#1979).
	 * @param {object} parent - The store it is opened in.
	 * @returns {boolean} True for a run of the host's.
	 * @internal
	 */
	hostOpensRun(parent) {
		// A run opened outside every run is the host's, unless the job opening it is a callback Node runs that
		// instance code registered (see the pinner's registration): a host function a module handed to a timer
		// opens no run of the host's (#1979).
		if (!parent.parentInstanceID || parent[INSTANCE_FLOW] === true) return !this.#runningHanded;
		return parent[HOST_RUN_STORE] === true && (this.#runningHostFlow || hostStartedInRun(this.hostOpensRun));
	}

	/**
	 * Run a `run()` / `scope()` callback in its store, marked on the stack as one (see {@link slothlet_liveRunBody}).
	 * Where each flow is carried across its promise jobs (see {@link LiveContextManager#holdFlowHooks}) the store is the
	 * active one only while the callback runs synchronously, and its own promise jobs pick up in it; code after the
	 * `run()` call goes on in the flow it was in. Without promise hooks (a browser) the store stays active until the
	 * callback's promise settles, so the callback's own code after a bare `await` finds it.
	 * @param {string} flowID - The `run()` / `scope()` store's id.
	 * @param {Function} fn - The callback.
	 * @param {Array<*>} args - Its arguments.
	 * @returns {Promise<*>} What it returned.
	 * @internal
	 */
	runFlowBody(flowID, fn, args) {
		// What the flow schedules is carried only through the patched schedulers (see runInContext).
		reinstateSchedulerPatching();
		if (this.#carriesAwaits) {
			const previous = this.#activeID;
			this.#activeID = flowID;
			try {
				return slothlet_liveRunBody(fn, args);
			} finally {
				this.#activeID = previous;
			}
		}
		const previous = this.currentInstanceID;
		this.#activeID = flowID;
		const manager = this;
		return (async function slothlet_liveRunFlow() {
			try {
				return await slothlet_liveRunBody(fn, args);
			} finally {
				manager.#activeID = previous;
			}
		})();
	}

	/**
	 * Run `fn` in a flow of its own that carries `value` as the mark `key` (slothlet's marks of a reload's, a restart's
	 * or a run's copy's build, and of the ID a lazy load runs under), as the async runtime carries them in an
	 * `AsyncLocalStorage`. The flow is a store over the one the running code is part of (see
	 * {@link LiveContextManager#runParent}): the same instance, context, `self`, caller and run, with the mark added,
	 * carried as every flow of this manager is (its promise jobs, the patched schedulers, pinned listeners), so a mark
	 * reaches exactly as far as a `run()`'s context does. The store leaves the instances once `fn` has settled; work it
	 * left behind runs in it, as work a `run()` left behind runs in the run's (see reopenFlowStore).
	 * @param {string} instanceID - The instance.
	 * @param {symbol} key - The mark.
	 * @param {*} value - Its value.
	 * @param {function(): *} fn - What runs in the flow.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runMarked(instanceID, key, value, fn) {
		const parent = this.runParent(instanceID);
		// The instance has no store (it is not loaded): there is no flow of it to carry the mark in.
		if (parent === undefined) return fn();
		SetMethods.add(this.#markKeys, key);
		const store = this.#markStoreOver(parent, parent);
		store[key] = value;
		return this.#runInMarkStore(store, fn, false);
	}

	/**
	 * The flow store of the load apart (see {@link LiveContextManager#runLoadApart}) that the active field names, when
	 * one does. The field names the load's flow for as long as the load's own code runs: Node's promise hooks reinstate
	 * it for each of the load's own jobs, and a browser leaves it naming the flow until the load settles. A load that
	 * never settles leaves the store registered — but no job of its runs again, so the field can only be left naming it
	 * where nothing reinstates the field per job (a browser), where the stack is read as well (see
	 * {@link LiveContextManager#resolveSuspendedFromStack}).
	 * @param {string} family - The family the walk resolves for: the suspended calls it places are all one store's
	 *   family's, and a load apart of another family that happens to be active (its build, or a compile inside it,
	 *   runs while this store's stack is read) is not this store's load, and its definer is that other instance's node
	 *   — answering with it would read that node's code as this store's.
	 * @returns {object|null} The load's flow store, or null when the field names no load apart's flow of the family.
	 * @private
	 */
	#loadApartFlow(family) {
		const flow = this.#activeID;
		if (flow === null) return null;
		const store = MapMethods.get(this.instances, flow);
		if (store === undefined || !WeakMapMethods.has(this.#loadAparts, store)) return null;
		if ((store.parentInstanceID ?? store.instanceID) !== family) return null;
		return store;
	}

	/**
	 * The walk's answer for the load apart's own code: it runs as its definer under no caller, as an eager tree's build
	 * does — the identity's reader is the module whose files the load is loading (see
	 * {@link LiveContextManager#runLoadApart}), and no caller stands over it. Without that module (no definer was
	 * carried for the load) the code is not positively the load's, and null is returned for the walk to answer as it
	 * would without a load.
	 * @param {object} flowStore - The load's flow store.
	 * @returns {object|null} The entry over the load's flow store, or null.
	 * @private
	 */
	#loadApartEntry(flowStore) {
		const apart = WeakMapMethods.get(this.#loadAparts, flowStore);
		const definer = apart === undefined ? null : (apart.definer ?? null);
		if (definer === null) return null;
		return {
			...NO_CALL,
			store: flowStore,
			family: flowStore.parentInstanceID ?? flowStore.instanceID,
			// The load's own code reads as the module whose files it is loading, under no caller — as an eager tree's
			// build reads its own exports' getters and traps: the definer is the reader the checks hold the read to
			// (docs/PERMISSIONS.md, "A lazy node's first load"). Not the unresolved identity (that refusal is for code
			// whose definer the stack cannot tell), and never the host baseline.
			currentWrapper: definer,
			record: null,
			callerWrapper: null,
			callerCeiling: null,
			unattributed: false,
			slothlet: flowStore.slothlet ?? null,
			roots: []
		};
	}

	/**
	 * Run a lazy node's load apart from every flow (see `runtime_loadApart` in unified-wrapper), keeping the marks the
	 * flow asking for it carries (see {@link LiveContextManager#runMarked}): a load into a run's tree runs as that
	 * tree's build, with no caller, in a flow of its own over the instance's own store, as an eager tree's build does.
	 * The flow is the load's own whether the asking flow carries marks or not: a load that ran bare would leave its
	 * continuations on the asking call's store — the browser leaves the active field naming the flow until its promise
	 * settles (see {@link LiveContextManager#runInMarkStore}) — where a call suspended on that store, the read that
	 * asked for the load, is then read off the stack as the one running the load (#776). The flow is built over the
	 * instance the loaded node belongs to (`instanceID`), not over the flow that asked: a node of another instance read
	 * from inside this one's flow joins that node's own instance, and the marks the asking flow carries reach the load
	 * only when that flow belongs to the same instance, since a flow of another instance is not the tree the load
	 * builds into. The load's own code reads as the module whose files it is loading, under no caller (see
	 * {@link LiveContextManager#loadApartEntry}): `definer` is that module, the node being materialized, carried on the
	 * load's flow for the walk to answer with.
	 * @param {function(): *} fn - The load.
	 * @param {string} [instanceID] - The instance the loaded node belongs to.
	 * @param {object} [definer] - The node being materialized, whose module the load's own code reads as.
	 * @returns {*} What it returned.
	 * @internal
	 */
	runLoadApart(fn, instanceID, definer) {
		const node = instanceID === undefined ? undefined : MapMethods.get(this.instances, instanceID);
		const nodeFamily = node === undefined ? undefined : (node.parentInstanceID ?? node.instanceID);
		const id = this.#activeID;
		const from = id === null ? undefined : MapMethods.get(this.instances, id);
		let base;
		let marks;
		if (nodeFamily !== undefined) {
			base = MapMethods.get(this.instances, nodeFamily);
			// The marks the asking flow carries reach the load only when the flow belongs to the node's instance.
			if (base !== undefined && from !== undefined && (from.parentInstanceID ?? from.instanceID) === nodeFamily) marks = from;
		} else {
			// No loaded node's instance was given: the asking flow's own family, marks kept as they were.
			let marked = false;
			if (from !== undefined) for (const key of setValues(this.#markKeys)) if (Objects.hasOwn(from, key)) marked = true;
			base = marked ? MapMethods.get(this.instances, from.parentInstanceID ?? from.instanceID) : undefined;
			marks = from;
		}
		if (base === undefined) return this.runDetached(fn, undefined, []);
		const store = this.#markStoreOver(base, marks === undefined ? base : marks);
		// No call's identity: the load is no call's.
		for (let ofIndex = 0, ofList = IDENTITY_FIELDS; ofIndex < ofList.length; ofIndex++) delete store[ofList[ofIndex]];
		// The load's own flow, by which the walk knows its code (see #loadApartFlow). It goes with the store: the store
		// is taken out of the instances once the load settles, and a reload moves it to the new id with the flow's mark
		// still on it. The mark is the manager's own WeakMap (see #loadAparts) — no framework field on the store itself.
		// The module whose files the load is loading rides with it (see #loadApartEntry).
		WeakMapMethods.set(this.#loadAparts, store, { definer: definer === undefined ? null : definer });
		return this.#runInMarkStore(store, fn, true);
	}

	/**
	 * A store for a flow of its own over `parent` (see {@link LiveContextManager#runMarked}), with the marks `from`
	 * carries, registered among the instances.
	 * @param {object} parent - The store the flow is over: its instance, context, `self`, caller and run.
	 * @param {object} from - The store whose marks the flow carries.
	 * @returns {object} The store.
	 * @private
	 */
	#markStoreOver(parent, from) {
		const family = parent.parentInstanceID ?? parent.instanceID;
		const store = {};
		for (let ofIndex = 0, ofList = Reflect.ownKeys(parent); ofIndex < ofList.length; ofIndex++) {
			const field = ofList[ofIndex];
			// What this manager keeps per store (calls entered and suspended on it, its resting caller, the hooks it holds) is
			// the parent's own; the context-key records are the flow's.
			if (typeof field === "string" && StringMethods.startsWith(field, "__") && field !== "__contextOwners" && field !== "__ownKeys")
				continue;
			Objects.defineProperty(store, field, Reflect.getOwnPropertyDescriptor(parent, field));
		}
		this.carryMarks(from, store);
		// Over the instance's own store, the flow stands for that store: no flow the host opened (see INSTANCE_FLOW). A
		// flow over one that does is copied with its marker above.
		if (!parent.parentInstanceID) Objects.defineProperty(store, INSTANCE_FLOW, { __proto__: null, value: true, configurable: true });
		this.#markFlows++;
		store.instanceID = `${family}__run_mark_${this.#markFlows}`;
		store.parentInstanceID = family;
		MapMethods.set(this.instances, store.instanceID, store);
		// Work the flow leaves behind can outlive it and a reload: the reload moves the store to the new ID.
		trackFlowStore(store.slothlet, store);
		return store;
	}

	/**
	 * Run `fn` with a store {@link LiveContextManager#markStoreOver} made active, as a `run()`'s callback runs in its
	 * store, and take the store out of the instances once `fn` has settled.
	 * @param {object} store - The store.
	 * @param {function(): *} fn - What runs.
	 * @param {boolean} held - Whether the synchronous part is held synchronous (see {@link LiveContextManager#runDetached}).
	 * @returns {*} What `fn` returned.
	 * @private
	 */
	#runInMarkStore(store, fn, held) {
		const id = store.instanceID;
		const leave = () => {
			if (MapMethods.get(this.instances, id) === store) {
				MapMethods.delete(this.instances, id);
				// A load apart's flow is no longer a load's once it has left the instances.
				if (WeakMapMethods.has(this.#loadAparts, store)) WeakMapMethods.delete(this.#loadAparts, store);
			}
		};
		// What the flow schedules is carried only through the patched schedulers (see runInContext).
		reinstateSchedulerPatching();
		const previous = this.#activeID;
		this.#activeID = id;
		if (held) this.#syncDepth++;
		let result;
		try {
			result = fn();
		} catch (error) {
			this.#activeID = previous;
			leave();
			throw error;
		} finally {
			if (held) this.#syncDepth--;
		}
		if (!util.types.isPromise(result)) {
			this.#activeID = previous;
			leave();
			return result;
		}
		// With each flow carried across its promise jobs, the field is put back once the synchronous part returns; without
		// (a browser) it names the flow until its promise settles, as a `run()`'s does (see runFlowBody). A load apart
		// that carries no mark puts it back at once either way: nothing reads a mark off the field during the load's own
		// `await`s, and a field left naming the load's store would show the instance's other code — the module that
		// asked for the load, the host, every call of the instance — a store with no call and no run on it for as long
		// as the load lasts, so a module would lose what its rules allow it and a run its context (#1393). A flow with a
		// mark keeps the field, for `markOf` reads it during the flow's own `await`s.
		const carried = this.#carriesAwaits || (held && !this.#carriesMark(store));
		if (carried) this.#activeID = previous;
		const done = () => {
			if (!carried && this.#activeID === id) this.#activeID = previous;
			leave();
		};
		nativeThen(result, done, done);
		return result;
	}

	/**
	 * Whether a flow's store carries any mark (see {@link LiveContextManager#runMarked}).
	 * @param {object} store - The flow's store.
	 * @returns {boolean} True when the store holds a mark's key.
	 * @private
	 */
	#carriesMark(store) {
		for (const key of setValues(this.#markKeys)) if (Objects.hasOwn(store, key)) return true;
		return false;
	}

	/**
	 * The mark `key` the flow of an instance's code running now carries (see {@link LiveContextManager#runMarked}).
	 * @param {string} instanceID - The instance.
	 * @param {symbol} key - The mark.
	 * @returns {*} Its value, or undefined.
	 * @internal
	 */
	markOf(instanceID, key) {
		if (!SetMethods.has(this.#markKeys, key)) return undefined;
		// The field as it stands, not as the stack tells it: telling it can read the instance's fields, which ask for the
		// mark again. With each flow carried across its promise jobs it names the code's own flow; without, the last flow
		// entered, as for a run()'s context (see runFlowBody).
		const id = this.#activeID;
		const store = id === null ? undefined : MapMethods.get(this.instances, id);
		if (store === undefined || !Objects.hasOwn(store, key)) return undefined;
		// A flow of this instance, also under an ID a reload has moved it from.
		if (store.parentInstanceID !== instanceID) {
			const own = MapMethods.get(this.instances, instanceID);
			if (own === undefined || own.slothlet === undefined || own.slothlet !== store.slothlet) return undefined;
		}
		return store[key];
	}

	/**
	 * Give a store opened in a flow (a `run()` / `scope()`) the marks that flow carries (see
	 * {@link LiveContextManager#runMarked}), as an `AsyncLocalStorage` value reaches a run opened in its flow.
	 * @param {object} from - The store of the flow.
	 * @param {object} to - The new store.
	 * @returns {void}
	 * @internal
	 */
	carryMarks(from, to) {
		for (const key of setValues(this.#markKeys)) if (Objects.hasOwn(from, key)) to[key] = from[key];
	}

	/**
	 * The store a new `run()` / `scope()` of an instance takes its context and caller from. The active-instance field
	 * names the store of the last `run()` / `scope()` entered until it returns, so a `run()` that is still waiting at an
	 * `await` would hand its context to a sibling `run()` opened meanwhile from elsewhere. That store is the parent only
	 * when the code opening the new one is part of its flow: a call of the instance is executing on it, a call waiting on
	 * it is the code that picked up, or a `run()` / `scope()` callback is on the stack (synchronously or at an `await`
	 * further out). Otherwise the instance's own store is the parent. Where each flow is carried across its promise jobs
	 * (Node) the field names the code's own flow, and is taken as it is.
	 * @param {string} instanceID - The instance.
	 * @returns {object|undefined} The store; undefined when the instance has none.
	 * @internal
	 */
	runParent(instanceID) {
		const base = MapMethods.get(this.instances, instanceID);
		const activeID = this.currentInstanceID;
		const store = activeID && this.#flowBelongsToInstance(activeID, instanceID) ? MapMethods.get(this.instances, activeID) : undefined;
		if (!store || store === base) return base;
		// With each flow carried across its promise jobs, the field names the code's own flow.
		if (this.#carriesAwaits) return store;
		return this.#partOfFlow(store) ? store : base;
	}

	/**
	 * The store of the flow the code running now is part of, given the store the active field resolves to: that store
	 * when it is an instance's own or the code is part of its `run()` / `scope()` flow (see
	 * {@link LiveContextManager#runParent}), otherwise its instance's own store.
	 * @param {object} store - The active store.
	 * @returns {object} The store of the code's flow.
	 * @private
	 */
	#flowStoreOf(store) {
		const family = store.parentInstanceID;
		// With each flow carried across its promise jobs, the field names the code's own flow.
		if (!family || family === store.instanceID || this.#carriesAwaits) return store;
		const base = MapMethods.get(this.instances, family);
		if (!base || this.#partOfFlow(store)) return store;
		return base;
	}

	/**
	 * Whether the code running now is part of a `run()` / `scope()` store's flow: a call of the instance is executing on
	 * it, a call waiting on it is the code that picked up, a `run()` / `scope()` callback is on the stack, or the store is
	 * back for work its finished run left behind (see {@link LiveContextManager#reopenFlowStore}).
	 * @param {object} store - The store.
	 * @returns {boolean} True when it is.
	 * @private
	 */
	#partOfFlow(store) {
		// A store put back for work its finished run left behind is among the instances only while that work runs (see
		// reopenFlowStore): the code running now is that work, so what it schedules, and a run() it opens, are the run's.
		if (store[REOPENED_FLOW] === true) return true;
		if (store.__authoritativeWrapper || ArrayMethods.some(this.#enteredFor(store), (entry) => entry !== null)) return true;
		const suspended = this.#suspendedFor(store);
		if (SetMethods.size(suspended)) {
			const resolved = this.#resolveSuspendedFromStack(suspended);
			if (resolved && typeof resolved === "object" && !resolved.tied) return true;
		}
		return this.#runBodyOnStack();
	}

	/**
	 * Whether the code running now is part of a `run()` / `scope()` callback: the callback's frame of slothlet's own (see
	 * {@link slothlet_liveRunBody}) is on the stack, synchronously or at an `await` further out.
	 * @returns {boolean} True when it is.
	 * @private
	 */
	#runBodyOnStack() {
		let frames;
		try {
			frames = runtime_captureFrames(RUN_BODY_FRAMES);
		} catch {
			// The stack could not be read (the global `Error` was changed): the code is not taken for a callback's.
			return false;
		}
		// Every frame described in full (not the lean walk): the frame is found by its function's name.
		const walk = Arrays.isArray(frames) ? listSteps(frames) : frames[Symbol.iterator]();
		for (let step = walk.next(); !step.done; step = walk.next()) {
			const frame = step.value;
			// Code compiled under a file name of slothlet's own is read as the evaluated code it is, and names no run
			// body of slothlet's (#1756).
			if (!isFrameworkPath(frame.path) || frame.evaluated) continue;
			if (StringMethods.includes(frame.head ?? "", "slothlet_liveRunBody")) return true;
		}
		return false;
	}

	/**
	 * Run `fn` outside every instance (#597), as the async manager does: no instance is active while its synchronous
	 * body runs, so code an instance that has shut down made reaches no instance's api through the active one.
	 * @param {Function} fn - What to run.
	 * @param {*} thisArg - `this` for it.
	 * @param {Array} args - Its arguments.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runDetached(fn, thisArg, args) {
		const previousInstanceID = this.#activeID;
		this.#activeID = null;
		// Held synchronous, so no call suspended meanwhile is read off the stack as the one running.
		this.#syncDepth++;
		try {
			return Reflect.apply(fn, thisArg, args);
		} finally {
			this.#syncDepth--;
			this.#activeID = previousInstanceID;
		}
	}

	/**
	 * Run `fn` attributed to no module (#597), as the async manager does: inside a module's call, neither the call nor
	 * the host is executing while `fn` runs — nor, for a promise `fn` returns, until it settles — so a permission check
	 * made from it fails closed instead of reading the store's emptied fields as the host. Tracked as suspended like a
	 * host-pinned call, so a module call resuming meanwhile is resolved from its own stack. Outside any module's call
	 * `fn` runs as it is.
	 *
	 * While it is suspended, code it runs is told from the host's by the stack: a stack holding the instance's code — a
	 * frame of one of its modules, or of a folder being built — fails closed, and one holding none of it is the host's.
	 *
	 * @param {string} instanceID - Instance to run against.
	 * @param {function(): *} fn - What to run.
	 * @param {{slothlet?: object, roots?: Array<string>}} [building] - The instance, and the folders being built for it.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runUnattributed(instanceID, fn, building = {}) {
		const currentID = this.currentInstanceID;
		const targetInstanceID = this.#flowBelongsToInstance(currentID, instanceID) ? currentID : instanceID;
		const store = MapMethods.get(this.instances, targetInstanceID);
		if (!store) return fn();
		const identity = this.#identityFor(store);
		if (!identity.currentWrapper && !identity.unresolved) return fn();

		this.#baselineFor(store);
		const previousInstanceID = this.#activeID;
		const previousWrapper = store.currentWrapper;
		const previousCallerWrapper = store.callerWrapper;
		const previousCallerCeiling = store.callerCeiling;
		const previousAuthoritative = store.__authoritativeWrapper;
		const previousAuthoritativeCeiling = store.__authoritativeCeiling;
		this.#activeID = targetInstanceID;
		store.currentWrapper = null;
		store.callerWrapper = null;
		store.callerCeiling = null;
		store.__authoritativeWrapper = null;
		store.__authoritativeCeiling = null;
		let restored = false;
		// Put back once the synchronous part returns when the flow is carried across promise jobs (see runInContext).
		const carriesAwaits = this.#carriesAwaits;
		const restore = () => {
			if (restored) return;
			restored = true;
			if (!carriesAwaits) this.#activeID = previousInstanceID;
			store.currentWrapper = previousWrapper;
			store.callerWrapper = previousCallerWrapper;
			store.callerCeiling = previousCallerCeiling;
		};
		const entered = this.#enteredFor(store);
		listPush(entered, UNATTRIBUTED_ENTRY);
		let result;
		this.#syncDepth++;
		try {
			result = fn();
		} catch (error) {
			restore();
			throw error;
		} finally {
			this.#syncDepth--;
			if (carriesAwaits) this.#activeID = previousInstanceID;
			ArrayMethods.pop(entered);
			store.__authoritativeWrapper = previousAuthoritative;
			store.__authoritativeCeiling = previousAuthoritativeCeiling;
		}
		if (!util.types.isPromise(result)) {
			restore();
			return result;
		}
		const entry = {
			...NO_CALL,
			store,
			family: store.parentInstanceID ?? store.instanceID,
			currentWrapper: null,
			record: null,
			callerWrapper: null,
			callerCeiling: null,
			unattributed: true,
			// What its code is told apart from the host's by.
			slothlet: building.slothlet ?? null,
			roots: mapList(
				filterList(building.roots ?? [], (root) => typeof root === "string" && root),
				toComparablePath
			)
		};
		SetMethods.add(this.#suspendedFor(store), entry);
		this.#suspendedVersion++;
		SetMethods.add(this.#busyStores, store);
		const settle = () => {
			const suspended = this.#suspendedFor(store);
			if (SetMethods.delete(suspended, entry)) this.#suspendedVersion++;
			if (SetMethods.size(suspended) === 0) SetMethods.delete(this.#busyStores, store);
			restore();
			this.#retireIfIdle(store);
		};
		return nativeThen(
			result,
			(value) => {
				settle();
				return value;
			},
			(error) => {
				settle();
				throw error;
			}
		);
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
		// Every flow is carried across its promise jobs for as long as the instance lives (see holdFlowHooks).
		store.__holdsFlowHooks = true;
		this.#holdFlowHooks();
		// With permissions on, who started a flow is recorded for as long as the instance lives (see runningFlowStarter).
		const permissions = config?.permissions;
		if (
			permissions &&
			(permissions.mode === undefined || permissions.mode === true || permissions.mode === "on" || permissions.mode === "strict")
		) {
			this.countPermissions(instanceID);
		}

		// In live mode, automatically set as current if it's the first/only instance
		if (!this.#activeID) {
			this.#activeID = instanceID;
		}

		return store;
	}

	/**
	 * Count an instance as one with permissions on (see {@link LiveContextManager#holdFlowStarters}): at its start with them
	 * on, and when they are switched on later. Counted once; a later switch off does not count it down (a run's copy or a
	 * later switch back may still need it, and the cost of leaving it counted is a slower path), only its shutdown does.
	 * @param {string} instanceID - The instance.
	 * @returns {void}
	 * @internal
	 */
	countPermissions(instanceID) {
		const store = MapMethods.get(this.instances, instanceID);
		if (store === undefined || store.__recordsFlowStarters === true) return;
		store.__recordsFlowStarters = true;
		this.#holdFlowStarters();
	}

	/**
	 * Whether a promise is one a leaf's call handed back through {@link LiveContextManager#runInContext}: slothlet made it,
	 * with the `Promise` taken at load, and settles it with the leaf's own result, so a caller with no reaction to add
	 * can be handed it as it is.
	 * @param {*} value - The value a call returned.
	 * @returns {boolean} True for such a promise.
	 * @public
	 */
	ownsResult(value) {
		return WeakMapMethods.has(this.#callResults, value);
	}

	/**
	 * Run function with instance context active (live mode)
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
	 * @param {boolean} [follow=true] - When `false`, a promise `fn` returns is handed back as it is and followed without
	 *   a reaction (a pinned callback's, whose rejections are reported as the callback leaves them, #597).
	 * @param {object|null} [load=null] - The record of a file's load (see createModuleLoad), when `fn` is a callback the
	 *   file registered while it loaded (#726).
	 * @param {object|null} [loading=null] - The load itself, with `load`: what the file's own code registers in the
	 *   callback is pinned to it again.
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
		follow = true,
		load = null,
		loading = null,
		resultSink = null
	) {
		// A host that wrote back a scheduler it read before the patch (vitest's `process.nextTick`) took the patch out.
		reinstateSchedulerPatching();
		// CHILD INSTANCE APPROACH: Check if current is this instance OR a child of this instance
		const currentID = this.currentInstanceID;
		const isAlreadyInContext = this.#flowBelongsToInstance(currentID, instanceID);

		// If already in correct context (base or child), just use current
		const targetInstanceID = isAlreadyInContext ? currentID : instanceID;

		const store = MapMethods.get(this.instances, targetInstanceID);
		if (!store) {
			throw new SlothletError("CONTEXT_NOT_FOUND", {
				instance: targetInstanceID,
				instances: mapKeysToArray(this.instances)
			});
		}

		// Pin the store's resting identity before anything below can change the field it is read from.
		this.#baselineFor(store);

		// Set current instance (synchronous). The raw field is saved and restored, never the resolved one.
		const previousInstanceID = this.#activeID;
		const previousWrapper = store.currentWrapper;
		const previousCallerWrapper = store.callerWrapper;
		const previousCallerCeiling = store.callerCeiling;

		// The caller of this call is whoever is executing at the moment it is entered — the identity
		// enforcement resolves, read before this call is pushed. Not `previousWrapper`: that is the
		// shared field, restored in settle order, so code that resumed after an overlapping call settled
		// out of order finds it naming a finished call, or none (#591). Only a call that names a module
		// records a caller; the restore below still puts back the saved field values.
		const entryIdentity =
			currentWrapper && !asHost ? (resolved?.identity && resolved.store === store ? resolved.identity : this.#identityFor(store)) : null;
		const entryCaller = entryIdentity?.currentWrapper ?? null;
		// The call record (#597): who runs, the call that made it, and whether it was handed anything that can
		// run its caller's code. The parent is the call executing at entry, whose own code may be the caller's.
		const record = entryIdentity
			? {
					wrapper: currentWrapper,
					parent:
						entryIdentity.record ??
						(entryCaller ? { wrapper: entryCaller, parent: null, flagged: false, ceiling: entryIdentity.ceiling ?? null } : null),
					flagged: madeCode || carriesCallerCode(thisArg, args, currentWrapper.____slothlet),
					// Handed a function to run, which may pick up after an `await` with nothing of the call on the stack (#917).
					handed: Arrays.isArray(args) && ArrayMethods.some(args, (arg) => typeof arg === "function"),
					ceiling,
					// Entered by code no call accounts for (a node a module kept, used from a timer): code it runs that
					// cannot be placed is that code's, and refused (#661).
					unaccountedCaller: entryIdentity.unresolved === true,
					made: madeCode
				}
			: null;
		// A callback a file registered while it loaded (#726): the load's own record, so its code is read as the file's
		// module with the code doing the access told by its frames.
		if (record && load?.topLevel && load.wrapper === currentWrapper) {
			record.topLevel = true;
			record.file = load.file;
			record.moduleID = load.moduleID;
			record.parent = null;
			record.loading = loading;
		}

		this.#activeID = targetInstanceID;
		if (asHost) {
			// Pinned to "no module caller": the call runs as the host, not as whichever module is ambient.
			store.callerWrapper = null;
			store.currentWrapper = null;
		}
		// currentWrapper is optional; context-live-branches drives both arms.
		if (currentWrapper) {
			store.callerWrapper = entryCaller;
			store.callerCeiling = entryIdentity?.ceiling ?? null;
			store.currentWrapper = currentWrapper;
		}

		// Restore previous state. Idempotent: the sync and settle paths must never both apply it,
		// or a nested call's saved state would be restored twice.
		let restored = false;
		// With the flow carried across promise jobs, the field is put back as soon as the synchronous part returns: the
		// call's own code after an `await` picks up in the flow its promises were made in, and the caller's code goes on
		// in its own (see holdFlowHooks).
		const carriesAwaits = this.#carriesAwaits;
		const restore = () => {
			// Idempotence guard. The sync and settle paths are mutually exclusive by construction, so the
			// second call this protects against does not occur — but restoring twice would roll a nested
			// call's saved state back over the live one, which is worth guarding regardless.
			/* v8 ignore if */
			if (restored) return;
			restored = true;
			if (!carriesAwaits) this.#activeID = previousInstanceID;
			store.currentWrapper = previousWrapper;
			store.callerWrapper = previousCallerWrapper;
			store.callerCeiling = previousCallerCeiling;
		};

		// Mark this call as executing synchronously for exactly as long as `fn` is on the stack — for an
		// async function, up to its first `await`. Pushed unconditionally (a wrapper-less entry pushes
		// null, which the resolver skips) so the pop below always removes what was pushed here.
		//
		// A call pinned to the host is the host on every instance it calls into, not only this one's store
		// (#601), the same as a host-registered callback (see runRegisteredAsHost).
		const entered = this.#enteredFor(store);
		const hostStores = asHost ? this.#enterHost() : null;
		if (!hostStores) listPush(entered, record);
		// An identity published as authoritative (the lazy waiting-proxy path) speaks for the target's
		// apply trap, up to the moment the target is entered here. Once a call that names a module (or
		// the host) is on the stack, that call is what is executing — so it is withdrawn for the body and
		// put back afterwards, or a leaf the body enters would be attributed to the publisher's caller.
		const previousAuthoritative = store.__authoritativeWrapper;
		const previousAuthoritativeCeiling = store.__authoritativeCeiling;
		const withdrawAuthoritative = Boolean(previousAuthoritative) && Boolean(currentWrapper || asHost);
		if (withdrawAuthoritative) {
			store.__authoritativeWrapper = null;
			store.__authoritativeCeiling = null;
		}

		// A leaf's own call hands back what its module made as that module's (#597), and a class instance runs its
		// methods in this instance's context, as the async manager does.
		const creator = asHost ? null : (currentWrapper ?? null);
		// Who receives what the call returns: the host when the call was entered with no module executing (#667).
		const callerIsHost = Boolean(entryIdentity) && !entryIdentity.unresolved && !entryCaller;
		// The call whose own code receives what this call returns, when that call was handed code (ID-D6).
		const receiver = ownReceiver(entryIdentity?.record, entryIdentity);
		// The code a module caller handed this call, as it holds it: what of it comes back is its own value (#1026).
		const held =
			record?.flagged && entryCaller && !callerIsHost && attribute && currentWrapper && !asHost && attributesResults(currentWrapper)
				? callerHeldCode(args, currentWrapper.____slothlet)
				: null;
		const attributed =
			attribute && currentWrapper && !asHost && attributesResults(currentWrapper)
				? (value) =>
						this.#wrapClassInstanceResult(
							attributeResult(currentWrapper, value, callerIsHost, entryCaller, receiver, held),
							targetInstanceID,
							creator,
							callerIsHost,
							held,
							args
						)
				: (value) => this.#wrapClassInstanceResult(value, targetInstanceID, creator, callerIsHost, held, args);

		try {
			let result;
			this.#syncDepth++;
			try {
				result = currentWrapper && !asHost ? enterCall(currentWrapper, fn, thisArg, args) : FunctionMethods.apply(fn, thisArg, args);
			} finally {
				this.#syncDepth--;
				if (carriesAwaits) this.#activeID = previousInstanceID;
				if (hostStores) this.#leaveHost(hostStores);
				else ArrayMethods.pop(entered);
				if (withdrawAuthoritative) {
					store.__authoritativeWrapper = previousAuthoritative;
					store.__authoritativeCeiling = previousAuthoritativeCeiling;
				}
			}
			// An async module function returns at its first `await`, long before its body is done.
			// Restoring here would drop the caller identity for the rest of that body — and an absent
			// caller reads as host-initiated, so every permission-gated read or call after an `await`
			// would be allowed outright regardless of policy. Awaiting is mandatory for lazy access,
			// so that is the normal path, not an edge case. Hold the identity until the call settles,
			// and record the call as suspended so an overlapping sibling can be told apart from it.
			//
			// Native promises only. A lazy wrapper's waiting proxy is also thenable, but it is a
			// pending *value*, not the call's completion — adopting it here would consume the
			// thenable and hand back a plain promise in its place. Those reads carry their own
			// caller snapshot taken when the proxy was created, so they stay attributed anyway.
			if (util.types.isPromise(result)) {
				// A host-pinned call (`asHost`) has no wrapper, so it is tracked with an empty api path and
				// no filePath (see #resolveSuspendedFromStack).
				// A host-pinned call (`asHost`) has no wrapper, so it is tracked with an empty api path and no
				// filePath (see #resolveSuspendedFromStack). How a frame recognises the call is described once per
				// wrapper (see describeCall).
				const description = currentWrapper ? describeCall(currentWrapper) : NO_CALL;
				const entry = {
					...description,
					// The store the call runs on and the instance it belongs to, so the calls of every
					// instance can be told apart when resolving which one is executing.
					store,
					family: store.parentInstanceID ?? store.instanceID,
					// The ID the node was built under, which the frames of its file carry: a node a full reload is replacing
					// was built under the ID the instance had before (see frameFamilyOf in frame-placement).
					builtUnder: currentWrapper?.____slothletInternal?.builtUnder ?? null,
					currentWrapper,
					// The call's record, so code it was handed can be told from its own while it is suspended (#597).
					record,
					// Who called it, as resolved at entry; reported for it while it is suspended.
					callerWrapper: asHost ? null : entryCaller,
					callerCeiling: asHost ? null : (entryIdentity?.ceiling ?? null)
				};
				// Only a call with a module caller is tracked as suspended — a host-initiated call has no
				// identity to disambiguate later, so there is nothing to record. Every promise-returning call
				// reaching here carries the wrapper being invoked, so the skip arm guards a caller-less entry
				// this path is not handed.
				//
				// A call pinned to the host (`asHost`) is the exception: it deliberately holds the shared
				// field at null for its whole async lifetime. Were it untracked, a single suspended module
				// call resuming meanwhile would trust that null field and be treated as the host — failing
				// open. Tracking it keeps the count honest, so that module is resolved from its stack instead.
				/* v8 ignore else */
				if (currentWrapper || asHost) {
					SetMethods.add(this.#suspendedFor(store), entry);
					this.#suspendedVersion++;
					SetMethods.add(this.#busyStores, store);
				}
				const settle = () => {
					const suspended = this.#suspendedFor(store);
					if (SetMethods.delete(suspended, entry)) this.#suspendedVersion++;
					if (SetMethods.size(suspended) === 0) SetMethods.delete(this.#busyStores, store);
					restore();
					this.#retireIfIdle(store);
				};
				// A pinned callback's promise is its own: followed to settle the call, never reacted to (#597).
				if (!follow && runtime_followSettled(result, settle, store.parentInstanceID ?? store.instanceID)) return result;
				// Unpinned: settling restores the shared fields, which a pinned reaction would put back.
				try {
					const sink = resultSink;
					// A deferred call's settlement rides this derive when the call ran under this context: the chain end's
					// trap took the hand at entry and threads it through `runInContext` (no hooks of the call's own to
					// react through), and the derive settles the queued promise with the value itself, fulfilling with a
					// symbol the engine resolves without a read (#1254). Threading beats a slot: the trap takes the hand
					// before this derive runs, so a slot read here would always be empty.
					// The promise handed on counts as handled whenever the file's own does (#745, see ownDerive).
					const settled = ownDerive(
						result,
						(value) => {
							settle();
							if (sink !== null) {
								sink(attributed(value));
								return SINK_SETTLED;
							}
							return attributed(value);
						},
						(error) => {
							settle();
							throw error;
						}
					);
					// A leaf's call: the promise is slothlet's own, and who made the call is known (see #callResults).
					if (attribute) WeakMapMethods.set(this.#callResults, settled, { store, identity: entryIdentity });
					return settled;
					// Not a promise after all: an object only tagged "Promise", which the browser's tag check
					// cannot tell apart. It is returned as the value it is, as before (see platform.mjs). Node's
					// util.types.isPromise is a brand check, so only the browser host can reach this.
					/* v8 ignore start */
				} catch {
					settle();
					return result;
				}
				/* v8 ignore stop */
			}
			restore();
			return attributed(result);
		} catch (error) {
			restore();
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
	}

	/**
	 * Wrap a value in a context-preserving proxy when it is a class instance, else return it as-is, as the async
	 * manager does: a class instance a module made runs as that module (#597).
	 * @private
	 * @param {*} value - Resolved return value of the call.
	 * @param {string} instanceID - Instance whose context the value belongs to.
	 * @param {Object|null} currentWrapper - Wrapper of the creating module.
	 * @param {boolean} [callerIsHost=false] - Whether the host made the call (see {@link attributeResult}).
	 * @param {WeakSet<object>|null} [held=null] - What the caller handed the call, as it holds it (#1026); null when the
	 *   permission system did not compute it for the call.
	 * @param {ArrayLike<*>|null} [args=null] - The call's arguments, from which the caller-held set is read when `held`
	 *   is null (see {@link callerHeldCode}).
	 * @returns {*} The value as the caller gets it.
	 */
	#wrapClassInstanceResult(value, instanceID, currentWrapper, callerIsHost = false, held = null, args = null) {
		if (value === null || typeof value !== "object") return value;
		// A prototype of a module's class the host is handed is the object itself (#667): its handle included, which is
		// otherwise handed on as it is.
		if (currentWrapper && callerIsHost && isHostPrototype(currentWrapper, value))
			return attributeResult(currentWrapper, value, callerIsHost);
		if (isHandedOut(value) || !runtime_isClassInstance(value)) return value;
		if (currentWrapper && handsOutAsModule(currentWrapper)) return attributeResult(currentWrapper, value, callerIsHost);
		// Otherwise a module's instance comes back raw in the live runtime: its methods are told by their frames (#726).
		if (currentWrapper) return value;
		// What the caller handed the call and gets back is its value as it handed it (#1026): the caller already holds it,
		// so handing back a second wrapper of it would break plain JavaScript's identity (#1121). Only a call made as the
		// host reaches here (a module's call comes back raw above), and the host-held set is read from the call's
		// arguments, once, on the path that would otherwise wrap. Defensive: no live route is known to reach this branch
		// for a call's return today — a module call comes back raw above, and the waiting path reinstates a caller — so no
		// failing-first test pins it; the identity suite covers this branch as still passing, and it keeps the answer the
		// async runtime gives (#1121) should the branch ever be reached.
		const callers = held ?? callerHeldCode(args, null);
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
		return runtime_wrapClassInstance(value, this, instanceID, new WeakMap(), undefined);
	}

	/**
	 * Capture the caller identity of the executing flow so it can be re-entered later.
	 *
	 * Used by around hooks: a pinned around handler runs as the module that registered it, but the
	 * rest of the pipeline its `next()` runs belongs to the intercepted call, whose target must see
	 * that call's own caller.
	 *
	 * @param {string} instanceID - Instance whose flow to capture.
	 * @returns {{instanceID: string|null, store: object, currentWrapper: object|null, callerWrapper: object|null, unresolved: boolean}|null}
	 *   Snapshot for {@link LiveContextManager#runInFlow}, or null when the instance has no store.
	 * @public
	 */
	captureFlow(instanceID) {
		const store = this.tryGetContext(instanceID);
		/* v8 ignore if -- a live instance always has a store while its api is callable; guards a torn-down instance. */
		if (!store) return null;
		// The identity resolved for the executing call, not the store's shared fields: those are restored
		// in settle order, so once calls overlap they can name a call that has already finished (#591).
		const identity = this.#identityFor(store);
		return {
			instanceID: this.currentInstanceID,
			store,
			currentWrapper: identity.currentWrapper,
			callerWrapper: identity.callerWrapper,
			// A supplier's identity travels with the call it ran inside (#597), so re-entering cannot shed it.
			ceiling: identity.ceiling ?? null,
			callerCeiling: identity.callerCeiling ?? null,
			unresolved: identity.unresolved === true
		};
	}

	/**
	 * Run a callback with a flow captured by {@link LiveContextManager#captureFlow} active, then put
	 * back whatever was active before. Only the synchronous portion runs under the captured identity;
	 * a call started inside it holds its own identity until it settles, as every live call does.
	 *
	 * @param {{instanceID: string|null, store: object, currentWrapper: object|null, callerWrapper: object|null, ceiling?: object|null, callerCeiling?: object|null, unresolved?: boolean}} flow - Captured flow.
	 * @param {function(): *} fn - Callback to run.
	 * @returns {*} The callback's return value.
	 * @public
	 */
	runInFlow(flow, fn) {
		const { store } = flow;
		// A flow captured in a run() / scope() that has returned since runs in that run's store (see reopenFlowStore).
		const reopened = store.parentInstanceID && store.instanceID === flow.instanceID ? this.#reopenFlowStore(store) : false;
		const previousInstanceID = this.#activeID;
		const previousWrapper = store.currentWrapper;
		const previousCallerWrapper = store.callerWrapper;
		const previousCallerCeiling = store.callerCeiling;
		this.#activeID = flow.instanceID;
		store.currentWrapper = flow.currentWrapper;
		store.callerWrapper = flow.callerWrapper;
		store.callerCeiling = flow.callerCeiling ?? null;
		// The captured flow is what is executing for the synchronous part: entered on the stack so the
		// identity resolver answers with it — the module it names, or the host — rather than with the
		// call that invoked this (a pinned around handler, which has its own entry further down). An
		// identity that was unresolved at capture stays a looked-through entry, never the host's.
		const entered = this.#enteredFor(store);
		// A captured module is entered as a record already resolved: it was handed nothing here.
		listPush(
			entered,
			flow.unresolved
				? null
				: flow.currentWrapper
					? { wrapper: flow.currentWrapper, parent: null, flagged: false, ceiling: flow.ceiling ?? null }
					: HOST_ENTRY
		);
		this.#syncDepth++;
		try {
			return fn();
		} finally {
			this.#syncDepth--;
			ArrayMethods.pop(entered);
			this.#activeID = previousInstanceID;
			store.currentWrapper = previousWrapper;
			store.callerWrapper = previousCallerWrapper;
			store.callerCeiling = previousCallerCeiling;
			if (reopened) this.#closeFlowStore(store);
		}
	}

	/**
	 * Run `fn` as a given module identity, unmarked (#597): the identity a slothlet function was read under, which it
	 * keeps whoever ends up calling it. Its synchronous part runs under that identity, as {@link LiveContextManager#runInFlow}
	 * runs a captured flow, on the store executing now (or the instance's base store).
	 *
	 * @param {string} instanceID - Instance to run against.
	 * @param {{currentWrapper: object, ceiling?: object|ReadonlyArray<object>|null, callerWrapper?: object|null, callerCeiling?: object|ReadonlyArray<object>|null}} identity - Who runs.
	 * @param {function(): *} fn - What to run.
	 * @returns {*} What `fn` returned.
	 * @throws {SlothletError} CONTEXT_NOT_FOUND when the instance has no store.
	 * @internal
	 */
	runAsIdentity(instanceID, identity, fn) {
		const currentID = this.currentInstanceID;
		const targetID = this.#flowBelongsToInstance(currentID, instanceID) ? currentID : instanceID;
		const store = MapMethods.get(this.instances, targetID);
		if (!store) {
			throw new SlothletError("CONTEXT_NOT_FOUND", { instance: targetID, instances: mapKeysToArray(this.instances) });
		}
		return this.runInFlow(
			{
				instanceID: targetID,
				store,
				currentWrapper: identity.currentWrapper,
				callerWrapper: identity.callerWrapper ?? null,
				ceiling: identity.ceiling ?? null,
				callerCeiling: identity.callerCeiling ?? null,
				unresolved: false
			},
			fn
		);
	}

	/**
	 * Run `fn` in a run's store: its `self`, context and run, with the identity of the code making the call (#1277). A
	 * view of a run answers for that run, whichever run's code uses it, and the code it calls runs in the run's flow; what
	 * the caller is allowed to do is still the caller's, so the caller's identity stays. A run that is over runs `fn` as it is.
	 *
	 * @param {string} instanceID - Instance to run against.
	 * @param {object} runStore - The run's store.
	 * @param {function(): *} fn - What to run.
	 * @returns {*} What `fn` returned.
	 * @internal
	 */
	runInRunStore(instanceID, runStore, fn) {
		const flow = this.captureFlow(instanceID);
		if (!flow || flow.store === runStore || MapMethods.get(this.instances, runStore.instanceID) !== runStore) return fn();
		return this.runInFlow({ ...flow, instanceID: runStore.instanceID, store: runStore }, fn);
	}

	/**
	 * Get current active context
	 * @returns {Object} Current context store
	 * @throws {SlothletError} If no active context
	 * @public
	 */
	getContext() {
		const activeID = this.currentInstanceID;
		if (!activeID) {
			throw new SlothletError("CONTEXT_NOT_ACTIVE_LIVE", {});
		}

		const store = MapMethods.get(this.instances, activeID);
		if (!store) {
			throw new SlothletError("CONTEXT_NOT_FOUND", {
				instance: activeID,
				instances: ArrayMethods.join(mapKeysToArray(this.instances), ", ") || "none"
			});
		}

		return store;
	}

	/**
	 * Try to get context (returns undefined instead of throwing)
	 *
	 * @param {string} [instanceID] - When provided, resolve the store scoped to this instance rather
	 *   than to the globally-active one. If the active flow belongs to this instance (base or a
	 *   `run()`/`scope()` child) its store is returned; otherwise the instance has no active flow and
	 *   its own base store is returned, so host-level checks (e.g. the `TRUSTED_ROOT` read-gate
	 *   exemption) evaluate against the right instance instead of an unrelated ambient caller (#290).
	 *   Omit for the legacy "globally-active store" behavior.
	 * @returns {Object|undefined} Current context store or undefined
	 * @public
	 */
	tryGetContext(instanceID) {
		const activeID = this.currentInstanceID;
		if (instanceID === undefined) {
			if (!activeID) {
				return undefined;
			}
			return MapMethods.get(this.instances, activeID);
		}
		if (this.#flowBelongsToInstance(activeID, instanceID)) {
			return MapMethods.get(this.instances, activeID);
		}
		const own = MapMethods.get(this.instances, instanceID);
		// A full reload moves the instance to a new ID while its new copy builds, and the store of the ID it leaves stays
		// until the swap: code of the copy being replaced (a call made before the reload, a timer or listener it set) runs
		// in that store, and is answered there, as the module it is, not as the new store's resting host.
		if (activeID && own?.slothlet) {
			const active = MapMethods.get(this.instances, activeID);
			const base = active ? MapMethods.get(this.instances, active.parentInstanceID ?? activeID) : undefined;
			if (base !== undefined && base !== own && base.slothlet === own.slothlet) return active;
		}
		return own;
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
	 * The replayed store is made the active instance for the duration of `fn` — including its async
	 * tail — exactly as `run()`/`scope()` do in the live runtime. The deliverer's own ambient context
	 * is not merged in: the snapshot's context replaces it.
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
		const previousInstanceID = this.#activeID;
		if (this.#carriesAwaits) {
			// The flow is carried across `fn`'s promise jobs: the field names it only while `fn` runs synchronously.
			try {
				let pending;
				this.#activeID = childStore.instanceID;
				try {
					pending = fn();
				} finally {
					this.#activeID = previousInstanceID;
				}
				return await pending;
			} finally {
				MapMethods.delete(this.instances, childStore.instanceID);
			}
		}
		try {
			this.#activeID = childStore.instanceID;
			return await fn();
		} finally {
			this.#activeID = previousInstanceID;
			MapMethods.delete(this.instances, childStore.instanceID);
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
		const previousInstanceID = this.#activeID;
		try {
			this.#activeID = childStore.instanceID;
			return fn();
		} finally {
			this.#activeID = previousInstanceID;
			MapMethods.delete(this.instances, childStore.instanceID);
		}
	}

	/**
	 * Retire the base store a full reload leaves behind when it moves the instance to a new ID. A call made before the
	 * swap that is still waiting (a module's function awaiting the instance's own `reload()`) goes on in this store once
	 * its `await` resumes, as the module it is, with `self` the instance's api: the store stays until the last such call
	 * has settled, and is cleaned up then. With no module's call waiting it is cleaned up at once.
	 * @param {string} instanceID - The ID the instance left.
	 * @returns {void}
	 * @public
	 */
	retire(instanceID) {
		const store = MapMethods.get(this.instances, instanceID);
		if (store !== undefined && this.#moduleCallWaits(store)) {
			Objects.defineProperty(store, RETIRE_WHEN_IDLE, { __proto__: null, value: true, configurable: true });
			return;
		}
		this.cleanup(instanceID);
	}

	/**
	 * Clean up a store {@link LiveContextManager#retire} kept for the calls waiting in it, once none is left.
	 * @param {object} store - The store a call settled on.
	 * @returns {void}
	 * @private
	 */
	#retireIfIdle(store) {
		if (store[RETIRE_WHEN_IDLE] !== true || this.#moduleCallWaits(store)) return;
		if (MapMethods.get(this.instances, store.instanceID) === store) this.cleanup(store.instanceID);
	}

	/**
	 * Whether a call of a module waits on a store: a call pinned to the host (the reload itself) or code running as no
	 * module is no such call.
	 * @param {object} store - The store.
	 * @returns {boolean} True when one does.
	 * @private
	 */
	#moduleCallWaits(store) {
		for (const entry of setValues(this.#suspendedFor(store))) if (entry.currentWrapper) return true;
		return false;
	}

	/**
	 * Cleanup instance context
	 * @param {string} instanceID - Instance to cleanup
	 * @param {{keepFlows?: boolean}} [options] - `keepFlows`: leave the instance's run() / scope() stores in place (a
	 *   reload that keeps the instance's ID makes a new base store under the same ID).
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

		// Clear the store data
		store.self = {};
		store.context = {};

		// Remove from instances map
		MapMethods.delete(this.instances, instanceID);
		forgetInstanceWeakly(store);
		// A store an earlier full reload of the instance left for calls still waiting in it (see retire) goes with it.
		const owner = store.slothlet;
		if (!keepFlows && owner !== null && typeof owner === "object") {
			for (let ofIndex = 0, ofList = mapValuesToArray(this.instances); ofIndex < ofList.length; ofIndex++) {
				const retired = ofList[ofIndex];
				if (
					retired[RETIRE_WHEN_IDLE] === true &&
					retired.slothlet === owner &&
					MapMethods.get(this.instances, retired.instanceID) === retired
				)
					this.cleanup(retired.instanceID);
			}
		}
		// Its run() / scope() stores go too, including one put back for work a finished run left behind that is running
		// now (see reopenFlowStore): the shutdown can come from that work, and when it releases the last instance the
		// promise hooks are gone before the job's `after` would have taken the store out again.
		let activeRemoved = this.#activeID === instanceID;
		for (let ofIndex = 0, ofList = keepFlows ? [] : mapValuesToArray(this.instances); ofIndex < ofList.length; ofIndex++) {
			const child = ofList[ofIndex];
			if (child.parentInstanceID !== instanceID) continue;
			MapMethods.delete(this.instances, child.instanceID);
			if (this.#activeID === child.instanceID) activeRemoved = true;
		}
		for (let index = 0; index < this.#jobReopened.length; index++) {
			const reopened = this.#jobReopened[index];
			if (reopened && (reopened === store || (!keepFlows && reopened.parentInstanceID === instanceID))) this.#jobReopened[index] = null;
		}
		if (store.__recordsFlowStarters) {
			store.__recordsFlowStarters = false;
			this.#releaseFlowStarters();
		}
		if (store.__holdsFlowHooks) {
			store.__holdsFlowHooks = false;
			this.#releaseFlowHooks();
		}
		// A promise followed for one of its callbacks that never settles would keep the settle hook installed (#597).
		runtime_unfollowInstance(store.parentInstanceID ?? instanceID);
		// A call still suspended when its instance shut down never settles here: its store would otherwise
		// stay among the busy ones for the life of the process, and every later identity read would pay a
		// stack read for it (#601 review). Its run()/scope() stores go with it.
		for (const busy of setValues(this.#busyStores)) {
			if (busy === store || busy.parentInstanceID === instanceID) SetMethods.delete(this.#busyStores, busy);
		}

		// Clear current instance if it was this one or one of its run() / scope() stores
		if (activeRemoved) {
			this.#activeID = null;
		}
	}

	/**
	 * Empty the stores the instance's module loads kept, as it shuts down (#1080, #1138): a promise made in one of the
	 * instance's `run()` / `scope()` flows carries the flow's store for as long as the promise lives (see
	 * {@link promiseFlowStamp}). The promise's own settled hook reduces its record once the promise settles, so a
	 * settling promise lets the store go by itself; one that has not settled — Node keeps the promise a module was
	 * loaded with, in its module-load cache, for as long as the process runs, and a load that never finished never
	 * settles — would keep the store, and with it the instance, past the shutdown. What each store holds of the
	 * instance goes now, and the record such a promise carries drops the store, so the promise holds an inert record
	 * and the store itself goes with it. No flow of the instance can be reopened any more (its own store is gone from
	 * the instances), so nothing reads what went.
	 * @param {object} slothlet - The instance object.
	 * @returns {void}
	 * @internal
	 */
	releaseModuleLoadStores(slothlet) {
		const stores = WeakMapMethods.get(STAMPED_STORES, slothlet);
		if (stores === undefined) return;
		WeakMapMethods.delete(STAMPED_STORES, slothlet);
		for (const ref of setValues(stores)) {
			SetMethods.delete(stores, ref);
			const store = WeakRefMethods.deref(ref);
			/* v8 ignore if -- the store was collected before its finalization callback pruned this set: nothing of it
			 * is left to release, and that timing is not reproducible in the suite. */
			if (store === undefined) continue;
			if (STAMPED_COLLECTED !== null) FinalizationRegistryMethods.unregister(STAMPED_COLLECTED, store);
			WeakSetMethods.delete(STAMPED_TRACKED, store);
			/* v8 ignore if -- a store still among the instances is a flow running now, whose own teardown handles it:
			 * release runs after cleanup(), which has already taken every store of the instance out of the instances. */
			if (MapMethods.has(this.instances, store.instanceID)) continue;
			// The record a promise carries drops the store first, so the promise holds an inert record; the store's own
			// fields go too, read by no code of the instance any more.
			const record = store.__promiseRecord;
			if (record !== null && typeof record === "object") record.store = undefined;
			for (let ofIndex = 0, ofList = Reflect.ownKeys(store); ofIndex < ofList.length; ofIndex++) {
				const key = ofList[ofIndex];
				const descriptor = Reflect.getOwnPropertyDescriptor(store, key);
				if (descriptor.configurable) Reflect.deleteProperty(store, key);
				/* v8 ignore else -- every field of a store is configurable (the copies of the instance's own and the
				 * markers alike), so nothing is ever left only writable. */
				else if (descriptor.writable) store[key] = undefined;
			}
		}
	}

	/**
	 * Diagnostics for one instance (#837): what this manager holds for that instance only, never the other instances
	 * the process-wide manager also serves.
	 * @param {string} instanceID - The instance.
	 * @returns {{ type: "live", running: boolean, at: number|null, context: object|null, self: string[], current: { context: object, nested: boolean }|null }}
	 *   The runtime word, whether code of the instance (a call, a `run()` / `scope()` callback, a load) is running now,
	 *   when its record was made, its context data, the top-level names its `self` shows, and the running flow's context
	 *   (and whether it is a nested run/scope).
	 * @public
	 */
	getInstanceDiagnostics(instanceID) {
		const store = MapMethods.get(this.instances, instanceID) ?? null;
		// The active-instance field keeps naming the last instance used after its flow ends; runningInstanceID() answers
		// only while one of the instance's flows (a call, a run()/scope() callback, a load) is executing.
		const running = this.runningInstanceID() === instanceID;
		const active = running ? this.tryGetContext(instanceID) : null;
		return {
			type: "live",
			running,
			at: store?.createdAt ?? null,
			context: store?.context ?? null,
			self: store ? Objects.keys(store.self) : [],
			current: active ? { context: active.context, nested: !!active.parentContext } : null
		};
	}
}

/**
 * Singleton live context manager
 * @public
 */
const liveContextManager = new LiveContextManager();

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["lib/factories/context"])) throw ownBindingsRefusal("lib/handlers/context-live", import.meta.url);
	return {
		get liveContextManager() {
			return liveContextManager;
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
/** @type {typeof liveContextManager} */
const guarded_liveContextManager = guardInternal(liveContextManager, "liveContextManager", import.meta.url);
export { guarded_liveContextManager as liveContextManager };
