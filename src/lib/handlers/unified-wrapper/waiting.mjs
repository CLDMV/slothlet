/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/waiting.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T03:51:39-08:00 (1797940299)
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
	foreignReactionSeen,
	handBack,
	isCallPromise,
	joinClass,
	joinedRejects,
	onDerivedReaction,
	ownAwaitable,
	ownBoxed,
	ownQuiet,
	ownReaction,
	ownThen,
	rejectsWith,
	SINK_SETTLED
} from "#helpers/promise-context";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { util, EventEmitter, scheduleMacrotask } from "#helpers/platform";
import { isCompositionLayer, layerMethodOriginal } from "#helpers/composition";
import { isFrameworkReservedKey } from "#helpers/reserved-keys";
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
	Promises,
	PrototypeFunctions,
	queueMicrotask,
	Reflect,
	Set,
	setFrom,
	SetMethods,
	setToArray,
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
import { anyRunOpen, builtinCopy, builtinKind, handOutRaw } from "#helpers/run-snapshot";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { WALK_FLOW_MARK } from "#helpers/flow-stores";
import { absorbsFrameworkName } from "#handlers/framework-internals";
import { nodeExpression } from "#handlers/unified-wrapper/rules";
import { checkFrameworkScript } from "#helpers/framework-hashes";
import { internals as framePlacementInternals } from "#handlers/frame-placement";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #handlers/frame-placement's internal bindings (taken once, as it loads): the frame
// capture the walk window reads to tell the calls its walk made from the calls anything else made (#1705).
const { runtime_captureFrames, framesOf } = framePlacementInternals("lib/handlers/unified-wrapper/waiting");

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
	checkpointHandout,
	STAND_INS,
	viewsShared,
	takeCapturedAccess,
	withKeptAccessorRead,
	enforceRead,
	isTerminalData,
	readOnBehalf,
	enforceCodeMember,
	enforceUnloadedCall,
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
	STAND_IN_OWN_READS,
	withRestartForwarding,
	inspectSafe,
	inspectShown,
	registerInspectHook,
	nodeAtPath,
	resolveWrapper,
	nodeBehind,
	registerProxy,
	reportWalkActive,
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
 * The windows a work's walk on an instance has open while it runs (#1705): a walk that reads the tree — an
 * `api.add`'s walk to the mount it places — runs the code of the members it reads through, and that code's outbound
 * calls queue behind their targets' materialization here, where eager's inline run of the same call would settle
 * with the walk. Each window is a stack entry, so a walk nested in another's collects into its own.
 * @type {WeakMap<object, Array<Array<{queued: Promise<*>}>>>}
 * @private
 */
const WALK_CALLS = new WeakMap();

/**
 * The walk windows open on an instance, whoever's stack they sit on (#1724): the work that opened each is still
 * running, so a call whose own window cannot be told from its flow or its frames — one made while an application
 * of a walk-queued entry runs outside every window's flow — fails closed against this register (see the queue
 * site): collected into the one walk running, and, when more than one is, a refusal for every one of them rather
 * than a guess. A window here is taken off when its close settles it.
 * @type {WeakMap<object, Array<Array<{queued: Promise<*>}>>>}
 * @private
 */
const WALK_OPEN = new WeakMap();

/**
 * The queued walk calls whose derivations the close follows, by the promise (#1724): a maker's own reaction on a
 * queued call is read once, before the close waits, and the promises the reaction derived are followed to see
 * whether the refusal reaches one nobody reacted to — then the refusal is the walk's own, and one whose every
 * branch the maker handled leaves it the maker's. The registration patch and the engine's promise hook (see
 * promise-context) hand each derivation to its entry through this map, which holds nothing strongly that outlives
 * the close: the close clears what it collected.
 * @type {WeakMap<object, {queued: Promise<*>}>}
 * @private
 */
const TRACKED_CALLS = new WeakMap();

// Registered once, when this copy of the waiting layer loads: every foreign `then` reaction in the realm is told
// here with the promise it was registered on and the promise it derived — by the `then` patch where it is
// installed, by the engine's promise hook everywhere else — and one on a queued walk call, or on a promise
// derived from one, is followed by the entry the call belongs to.
onDerivedReaction((promise, derived) => {
	const entry = WeakMapMethods.get(TRACKED_CALLS, promise);
	if (entry === undefined || entry === null) return;
	if (ArrayMethods.includes(entry.derived, derived)) return;
	listPush(entry.derived, derived);
	WeakMapMethods.set(TRACKED_CALLS, derived, entry);
});

/**
 * The walk-queued entry an application is applying, while the application's own code runs (#1724): the calls the
 * application's code makes queue into the window the entry was queued under, found here when the flow the entry
 * belongs to is not the one running — an application's continuations and its entered calls can run outside it. Set
 * around the synchronous execution of an application only, so a call the entry's own code makes after an await of
 * its own — no longer the application running — collects as its caller's, as eager's does.
 * @type {{window: Array<{queued: Promise<*>}>|undefined}|null}
 * @private
 */
let ___applyingEntry = null;

/**
 * How deep a frame capture reads to tell the mount machinery's frames from a queued call's own: the add's walk and
 * its post-mount bookkeeping run below many of the framework's own walk, load and identity frames, and the capture
 * must reach past them all.
 * @type {number}
 */
const WALK_FRAME_BUDGET = 96;

/**
 * The files the mount machinery runs in: an add's walk, its assignment's own data walk and its post-mount drain are
 * all functions of api-manager's, and the loads the add's own mount and drain start run their materialization tasks
 * in unified-wrapper/materialize's — while any stage of the add's own work executes, one of their frames is on the
 * stack below the code making the call (#1724).
 * @type {Array<string>}
 */
const WALK_MACHINE_FILES = ["handlers/api-manager.mjs", "unified-wrapper/materialize.mjs"];

/**
 * Whether the call being queued now was made in the add's own work: a frame of the mount machinery is on the stack
 * below the code making the call, as it is while the walk's read that ran that code — or the assignment's data
 * walk, the drain's collect pass, or a materialization task the add started — is still executing. A call made while
 * the add is suspended at one of its own awaits — the host's, another flow's — has no frame of the mount machinery's
 * on the stack, and is not collected (#1705). The flow a call runs in decides first (see {@link flowWindowsOf}); a
 * stack the cut fell inside, or one that cannot be read with the instance's own reader, collects: the window must
 * not drop the walk's own calls for want of the answer.
 * @returns {boolean} Whether the call is the add's own.
 * @private
 */
function walkQueuesTheCall() {
	try {
		const frames = runtime_captureFrames(WALK_FRAME_BUDGET);
		if (frames.truncated) return true;
		for (const frameOnStack of framesOf(frames)) {
			for (let ofIndex = 0; ofIndex < WALK_MACHINE_FILES.length; ofIndex++) {
				if (StringMethods.endsWith(frameOnStack.path, WALK_MACHINE_FILES[ofIndex])) return true;
			}
		}
	} catch {
		// Unreadable: collect, rather than drop the walk's own call.
		return true;
	}
	return false;
}

/**
 * The walk-window stacks of the flow running now on an instance (#1724): the array the build flow the code making a
 * call belongs to carries its walk windows on. The async runtime answers with the store it holds active — the build
 * flow's own, exactly; the live one with the mark its active-instance field names (see `markOf`), the field as it
 * stands, not as the stack resolves it, which a call suspended on another flow can move. A flow with no mark — a
 * reload's replay, module code, the host — answers undefined, and its calls use the instance's own stack (see
 * {@link beginWalkCalls}).
 * @param {object} slothlet - The instance the walk runs on.
 * @returns {Array<Array<{queued: Promise<*>}>>|undefined} The flow's window stacks, or undefined.
 * @private
 */
function flowWindowsOf(slothlet) {
	const contextManager = slothlet?.contextManager;
	if (contextManager === undefined || contextManager === null) return undefined;
	// The live runtime's mark: the build flow's own, as the active field names it. The field, not the stack's
	// resolution of it — a call suspended on another flow moves the resolved one, and this flow's windows are the
	// field's (see markOf in the live context manager).
	if (typeof contextManager.markOf === "function") return contextManager.markOf(slothlet.instanceID, WALK_FLOW_MARK);
	// The async runtime's flow store, held active while the build runs.
	const store = typeof contextManager.tryGetContext === "function" ? contextManager.tryGetContext() : undefined;
	return store !== undefined && store !== null ? store[WALK_FLOW_MARK] : undefined;
}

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
 * Open a walk's window on an instance (#1705): the calls the walk queues behind their targets' loads while it runs
 * are collected into it, for the work that opened the window to settle before it does, the way eager's inline run of
 * the same calls settles with it. Windows nest: a walk a walk's own work runs — an add of several folders — collects
 * into the innermost one, and each closes its own. The window goes on the stack of the flow the walk runs in (#1724):
 * a build flow's own (the mark the build's store carries), so a call the flow queues behind a load collects into the
 * flow's window and not into another build's; a flow with no mark — a reload's replay — the instance's own stack.
 * @param {object} slothlet - The instance the walk runs on.
 * @returns {Array<{queued: Promise<*>}>} The window opened, the token its close takes.
 * @private
 *
 * @example
 * const walk = beginWalkCalls(slothlet);
 * try {
 * 	...the walk's reads, which run module code...
 * } finally {
 * 	await endWalkCalls(slothlet, walk);
 * }
 */
function beginWalkCalls(slothlet) {
	let windows = flowWindowsOf(slothlet);
	if (windows === undefined) {
		windows = WeakMapMethods.get(WALK_CALLS, slothlet);
		if (windows === undefined) {
			windows = [];
			WeakMapMethods.set(WALK_CALLS, slothlet, windows);
		}
	}
	const window = [];
	listPush(windows, window);
	// The register of windows still open (#1724): the fail-closed queue site reads it when neither the flow nor the
	// frames tell a call's window, and the close takes the window off it.
	let openWindows = WeakMapMethods.get(WALK_OPEN, slothlet);
	if (openWindows === undefined) {
		openWindows = [];
		WeakMapMethods.set(WALK_OPEN, slothlet, openWindows);
	}
	listPush(openWindows, window);
	// The stack the window was pushed on: its close takes it off the same one, so a close never touches another
	// flow's stack (#1724).
	Objects.defineProperty(window, "stack", { __proto__: null, value: windows, configurable: true });
	return window;
}

/**
 * Close a walk's window and settle the calls it collected, oldest first (#1705). Each call is waited on only until
 * it has been APPLIED — allowed, or refused, or thrown at the call itself — not for what its body returns
 * afterwards: that is the caller's own, the way eager's inline run of the same call neither waits for it nor
 * refuses on it, and a rejection of it reports unhandled, as it does on next. A call the rules refuse, or one that
 * throws synchronously, refuses the walk — the way eager's inline run of it throws into the walk — and so does a
 * refusal of it that reaches a promise nobody reacted to: the maker's own reactions are followed, and one whose
 * every branch the maker handled (a catch attached at once, an await of its own) leaves the refusal the maker's,
 * the add mounting. A maker's own reaction is read once, before the close waits: a catch attached later does not
 * keep the call from refusing the walk. A window already closed — by the same work, on a path that settled its
 * calls before its close — takes nothing: the close is idempotent, so the work's error path and its finally can
 * both hold one.
 * @param {object} slothlet - The instance the walk ran on.
 * @param {Array<{queued: Promise<*>}>} window - The window {@link beginWalkCalls} answered.
 * @returns {Promise<*>} The first refusal the close takes, or undefined when they all answered — a call whose
 *   refusal the maker's own reactions handled is left to its maker, so a window whose only refusals are maker-held
 *   takes none.
 * @private
 */
async function endWalkCalls(slothlet, window) {
	if (window === undefined) return undefined;
	const windows = window.stack ?? WeakMapMethods.get(WALK_CALLS, slothlet);
	if (windows === undefined) return undefined;
	const index = ArrayMethods.indexOf(windows, window);
	if (index === -1) return undefined;
	// The window stays on its stack while its calls are applied: an application of one of them runs the code it
	// answers with — a read applying runs the member's traps — and a call that code makes queues into the same
	// window, which the loop below waits on with the rest, so nothing of the walk's own applications reports
	// unhandled (#1724). The close takes the window off its stack once the calls are done; the index is read
	// again, a concurrent close of a sibling window may have moved it.
	//
	// A call whose maker attached its own reaction is the maker's to settle (#1724): a foreign reaction on the
	// queued promise — stamped the moment a handler other than slothlet's own was attached to it — says the maker
	// holds the call, the way eager's caller holds an inline one. A refusal of it is the maker's to record, unless
	// the maker's own reactions left it unhandled (see below). Checked before the close waits on the call: only a
	// reaction already attached to it counts, and the close's own are slothlet's own, so nothing the close does
	// reads as a maker's.
	let refusal;
	for (let ofIndex = 0, ofList = window; ofIndex < ofList.length; ofIndex++) {
		const entry = ofList[ofIndex];
		const makerHeld = foreignReactionSeen(entry.queued);
		// The wait settles with the instance's shutdown, as a load a caller waits on does (#1132): the wait is
		// registered, and a shutdown that never applies the call rejects it instead of leaving the close hanging.
		// Applied is the entry's own word for it, not the wait's: an application that failed before its invoke
		// ran — the walk's own enforcement refusing the call, a load that never came — settles the entry through
		// its forwarding without the invoke wrapper ever running, and the wait then succeeds with `applied` still
		// false. The queued promise settles with what the application ended with either way (#1724).
		try {
			await ___awaitEndedLoad(slothlet, entry.done);
		} catch {
			/* The instance shut the wait down; the queued read below takes the shutdown's rejection. */
		}
		const applied = entry.applied === true;
		let cause;
		if (applied && entry.thrown !== undefined) {
			// The application threw — the call's own refusal, or a synchronous throw — and the queued promise
			// rejects with it a turn after the application ended; the close takes it here, the way eager's inline
			// run of the call throws into the walk.
			try {
				await ownAwaitable(entry.queued, entry.outer);
			} catch (error) {
				cause = error;
			}
			cause = cause ?? entry.thrown;
		} else if (!applied) {
			// The call was never applied — the body failed before it ran, the walk's own enforcement refused it,
			// or the instance shut the wait down. The queued promise settled with that failure; the close takes it
			// here, the way eager's inline run of the call would have thrown into the walk.
			try {
				await ownAwaitable(entry.queued, entry.outer);
			} catch (error) {
				cause = error;
			}
		}
		if (cause !== undefined) {
			if (!makerHeld) {
				refusal = refusal ?? cause;
			} else {
				// The maker holds the call, and its reactions were read before the close waited: the promises they
				// derived are followed, and a refusal of one nobody reacted to is the walk's own (#1724) — a chain
				// of `then`s with no catch at the end of it leaves the rejection reporting unhandled, so the walk
				// refuses with the refusal instead of letting it report. A promise the maker reacted to is skipped:
				// a `catch` the maker attached fulfils its own promise, and an `await` of the maker's own throws
				// into the maker's code — either way the maker records the refusal, and the add mounts.
				let taken = false;
				for (let ofIndex2 = 0, ofList2 = entry.derived; ofIndex2 < ofList2.length; ofIndex2++) {
					const derived = ofList2[ofIndex2];
					if (foreignReactionSeen(derived)) continue;
					// The follow waits the way a load waits: the wait is registered with the instance, so a
					// shutdown settles it — and the add with it — instead of a chain the maker never finished
					// holding the add past the instance's end (#1724). The bridge is the native `then`, as
					// slothlet's own: a reaction the waiting layer's own registry does not follow, so following
					// a promise it tracks does not hand it the promise this wait itself derives (#1724).
					let ___followResolve = null;
					let ___followReject = null;
					const ___followed = new Promise((resolve, reject) => {
						___followResolve = resolve;
						___followReject = reject;
					});
					// The bridge is attached before the wait registers with the instance, so a bridge that
					// cannot attach leaves no waiter behind for a shutdown to settle (#1724).
					ownReaction(PrototypeFunctions.Promise.then, derived, ___followResolve, ___followReject);
					const ___unregister = slothlet.___registerEndedWaiter({ promise: ___followed, reject: ___followReject });
					ownReaction(PrototypeFunctions.Promise.then, ___followed, ___unregister, ___unregister);
					try {
						await ___followed;
					} catch (error) {
						// The instance shut the wait down: nothing of the maker's chain is the walk's to take.
						if (error?.code === "INSTANCE_SHUT_DOWN") break;
						if (Objects.is(error, cause)) taken = true;
						// A rejection that is not the call's refusal is not the close's to absorb: plain
						// JavaScript would report the maker's own chain unhandled, so the follow hands it back
						// to the engine unobserved rather than hiding it (#1724).
						else void Promises.reject(error);
					}
				}
				if (taken) refusal = refusal ?? cause;
			}
		}
	}
	// A window that closes with a refusal is a refused walk's (#1705): nothing the walk queued applies after the
	// rollback that takes its mount back. Every entry still in it that was never applied is neutralized here, a
	// maker-held call included (#1724): its application throws the refusal instead of running (see the queued
	// call's own invoke), the way eager's inline run of it would have thrown into the walk, and the maker's own
	// reaction records it. An applied entry has run already; nothing is taken back from it here.
	if (refusal !== undefined) {
		for (let ofIndex = 0, ofList = window; ofIndex < ofList.length; ofIndex++) {
			const entry = ofList[ofIndex];
			if (entry !== null && typeof entry === "object" && entry.applied !== true && entry.refused === undefined) {
				entry.refused = refusal;
				// The queued promise rejects with the refusal when the application throws it, and the close quiets
				// it here: the refusal is the add's own answer, so a maker that never reacted reports nothing.
				ownQuiet(entry.queued);
			}
		}
	}
	// The follow registers are cleared: what the close collected is gone, and the promises the maker holds die
	// with the maker's own holds, taking the map's entries with them (#1724).
	for (let ofIndex = 0, ofList = window; ofIndex < ofList.length; ofIndex++) {
		const entry = ofList[ofIndex];
		if (entry === null || typeof entry !== "object") continue;
		entry.derived.length = 0;
		WeakMapMethods.delete(TRACKED_CALLS, entry.queued);
	}
	// The window is closed: the queue site reads the marker off it, and a call queued into a closed window while
	// its walk refused is neutralized the same way, rather than applied after the walk's rollback (#1724).
	Objects.defineProperty(window, "___closed", { __proto__: null, value: true, configurable: true });
	if (refusal !== undefined) Objects.defineProperty(window, "___refusal", { __proto__: null, value: refusal, configurable: true });
	const finalIndex = ArrayMethods.indexOf(windows, window);
	if (finalIndex !== -1) listSplice(windows, finalIndex, 1);
	// Only the instance's own stack is the WeakMap's: a flow's stack dies with its flow's store, and the close
	// takes the instance's own off once it is empty (#1724).
	if (windows.length === 0 && WeakMapMethods.get(WALK_CALLS, slothlet) === windows) WeakMapMethods.delete(WALK_CALLS, slothlet);
	// Off the register of open windows (#1724): the fail-closed queue site counts these.
	const openWindows = WeakMapMethods.get(WALK_OPEN, slothlet);
	if (openWindows !== undefined) {
		const openAt = ArrayMethods.indexOf(openWindows, window);
		if (openAt !== -1) listSplice(openWindows, openAt, 1);
		if (openWindows.length === 0) WeakMapMethods.delete(WALK_OPEN, slothlet);
	}
	return refusal;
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
			nodeWrapper.___queueStandInChange({ chain: [], op, prop, payload, after: change.after });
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
			// An accessor stands or falls by its get and set: a set through one changes no member (it runs the setter),
			// and a definition that keeps the same functions changes nothing to note (#1385).
			if (!("value" in before)) return before.get !== after.get || before.set !== after.set;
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
					dropRefusedChanges,
					checkedStandIn,
					RESTART_FORWARD_TRAPS,
					setResyncStaleTargets,
					takeRefusedChange,
					beginWalkCalls,
					endWalkCalls
				});
				Base.define("stand", { inPath: standInPath, inNode: standInNode, inMember: standInMember });
				Base.linkLayer(this, (methods, registered) => {
					realClass = registered;
					definitionBindsTarget = methods.values.definitionBindsTarget;
					inspectSafe = methods.inspect.safe;
					inspectShown = methods.inspect.shown;
					registerInspectHook = methods.values.registerInspectHook;
					nodeAtPath = methods.node.atPath;
					isFixedOnTarget = methods.is.fixedOnTarget;
					isFixedReadOnly = methods.is.fixedReadOnly;
					isTerminalData = methods.is.terminalData;
					nodeInCycle = methods.node.inCycle;
					liveThis = methods.nodes.liveThis;
					makerOf = methods.nodes.makerOf;
					nodeBehind = methods.node.behind;
					reportWalkActive = methods.node.reportWalkActive;
					STAND_IN_UNLOADED = methods.nodes.STAND_IN_UNLOADED;
					WAITING_CHAINS = methods.nodes.WAITING_CHAINS;
					withKeptAccessorRead = methods.rules.withKeptAccessorRead;
					assertOwnedWriteAt = methods.rules.assertOwnedWriteAt;
					canDefine = methods.rules.canDefine;
					enforceCodeMember = methods.rules.enforceCodeMember;
					enforceUnloadedCall = methods.rules.enforceUnloadedCall;
					enforceRead = methods.rules.enforceRead;
					hostRunDefiner = methods.rules.hostRunDefiner;
					onImpl = methods.rules.onImpl;
					readOnBehalf = methods.read.onBehalf;
					takeCapturedAccess = methods.rules.takeCapturedAccess;
					withRestartForwarding = methods.rules.withRestartForwarding;
					checkpointHandout = methods.checkpoint.handout;
					runningRecord = methods.run.runningRecord;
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
				// `util.inspect` reads a proxy's hook off its target, so the target carries the showing: once the node the
				// stand-in stands for has loaded, the print is the node's own, as a read of the same path answers it (#1400);
				// before that, the print is the empty waiting form, as it was.
				Reflect.defineProperty(waitingTarget, util.inspect.custom, {
					__proto__: null,
					value: registerInspectHook(function (...args) {
						const internal = wrapper.____slothletInternal;
						if (internal.state.materialized && !internal.state.inFlight && internal.impl) {
							let current = internal.proxy;
							for (let ofIndex = 0, ofList = propChain; ofIndex < ofList.length; ofIndex++) {
								const chainProp = ofList[ofIndex];
								if (current === null || current === undefined) return {};
								current = current[chainProp];
							}
							const shown = resolveWrapper(current);
							if (shown !== null) return inspectShown(shown, args);
						}
						// A stand-in whose own wrapper has not loaded stands for the node at its path, which its reads
						// answer once that node has loaded: so does its print (#1400). Still waiting, it shows the empty
						// form, as it did.
						const at = nodeAtPath(wrapper.____slothlet, standInPath(wrapper, propChain));
						const atWrapper = at === null ? null : resolveWrapper(at);
						if (atWrapper !== null && atWrapper !== wrapper && atWrapper.____slothletInternal.state?.materialized) {
							return inspectShown(atWrapper, args);
						}
						return {};
					}),
					writable: false,
					enumerable: false,
					configurable: true
				});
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
					let member = null;
					let deleted = false;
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
						deleted = false;
						written = false;
						if (change.op === "set") {
							member = { __proto__: null, value: change.payload, writable: true, enumerable: true, configurable: true };
							written = true;
							moved = sawDelete;
						} else if (change.op === "defineProperty") {
							const { get, set, value, writable, enumerable } = change.payload;
							member =
								"get" in change.payload || "set" in change.payload
									? { __proto__: null, get, set, enumerable: enumerable === true, configurable: true }
									: { __proto__: null, value, writable: writable === true, enumerable: enumerable === true, configurable: true };
							written = true;
							moved = sawDelete;
						} else if (change.op === "deleteProperty") {
							member = null;
							deleted = true;
							sawDelete = true;
						}
					}
					return found ? { __proto__: null, member, deleted, written, moved } : null;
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
					// A removed node's own scan answers nothing (#1539): it stands in for a load that can never
					// happen, and no invalidated wrapper holds a member, as eager's removed node — its impl gone
					// — lists and holds none. The entries under it keep standing: the children of a removed node
					// are not invalidated, and eager's retained-impl children keep listing their members.
					if (propChain.length === 0) {
						return {
							names: internal.invalid ? null : internal.memberNames,
							sole: internal.soleEntry,
							self: internal.selfFile,
							folders
						};
					}
					return MapMethods.get(folders, propChain[propChain.length - 1]) ?? null;
				};
				// A definition completed the way defineProperty completes one (#1249 review): the fields it
				// names stand, the rest come from the member as it is, and a member that was not there is
				// completed anew — value undefined, writable false, enumerable false, configurable false. The
				// definition's kind decides: accessor fields and data fields are never mixed.
				const completeDescriptor = (base, descriptor) => {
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
				};
				// The member as the reader sees it through the stand-in (#1249 review): the one the scan holds,
				// with the changes the reader queued for it folded in the way defineProperty folds them — a
				// write replaces it, a definition changes the fields it names, a removal takes it away.
				// Undefined when the member is not there: not scanned, and nothing queued but a removal. The
				// stand-in's own `length`, `name` and `prototype` are never the member.
				const memberAsSeen = (prop) => {
					const entry = standInEntry();
					let seen =
						entry !== null && entry.names != null && entry.sole !== prop && SetMethods.has(entry.names, prop)
							? {
									__proto__: null,
									value: wrapper.___createWaitingProxy(concatLists(propChain, [prop])),
									writable: true,
									enumerable: true,
									configurable: true
								}
							: undefined;
					const pending = wrapper.____slothletInternal.pendingChanges;
					if (pending) {
						const reader = changeAuthor(wrapper.____slothlet.contextManager.getCallerIdentity(wrapper.____slothlet.instanceID));
						for (let i = 0; i < pending.length; i++) {
							const change = pending[i];
							if (change.prop !== prop || change.by !== reader) continue;
							if (change.chain.length !== propChain.length || ArrayMethods.some(change.chain, (key, index) => key !== propChain[index]))
								continue;
							if (change.op === "set")
								seen = { __proto__: null, value: change.payload, writable: true, enumerable: true, configurable: true };
							else if (change.op === "defineProperty") seen = completeDescriptor(seen, change.payload);
							else if (change.op === "deleteProperty") seen = undefined;
						}
					}
					return seen;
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
						// loaded folder's will — the stand-in's own `length` and `name` included (#1260), as `in` and
						// the listing answer them. One the target holds fixed is described, as the invariants require.
						if (queued !== null) {
							if (queued.deleted) {
								const own = Reflect.getOwnPropertyDescriptor(target, prop);
								return own !== undefined && !own.configurable ? own : undefined;
							}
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
						// What is the target's own (`length`, `name`) is not listed once the reader deleted it (#1260); one
						// the target holds fixed stays, as the invariants require.
						// A closed target lists every own member it holds (proxy invariant): the deletions of the code listing leave the
						// list only while the target is open.
						const uw_targetKeys = filterList(
							Reflect.ownKeys(target),
							(key) => !extensible || !Reflect.getOwnPropertyDescriptor(target, key).configurable || queuedMember(key)?.deleted !== true
						);
						if (entry === null || entry.names == null) return uw_targetKeys;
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
								filterList(queuedWrittenNames(), (name) => !SetMethods.has(entry.names, name) || queuedMember(name)?.moved),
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
						if (seen !== undefined && (seen.configurable === false || !("value" in seen) || seen.writable === false)) {
							if ("get" in seen || "set" in seen) return seen.get ? FunctionMethods.call(seen.get, receiver) : undefined;
							return seen.value;
						}
						if (prop === "then") {
							// Make waiting proxies thenable so `await lg[0]` resolves after materialization
							// This enables seamless consumer access to custom proxy properties (e.g., array indices)
							// without requiring manual ___materialize() calls or setTimeout hacks
							return (onFulfilled, onRejected) => {
								// The window the read queues under, read while the read is made (#1724): the code awaiting
								// runs in the walk's own execution — its flow and its frames are the read's — so a window
								// open there is the read's own, and the calls the read's application makes collect into it.
								// A read an application of a walk-queued entry makes is that application's own: its window is
								// the entry's. One the engine asks for after the code that awaited has moved on — the
								// resolution of a promise the proxy was handed to — finds neither, and its application's
								// calls fail closed at the queue site instead (see ___applyingEntry there). The read's own
								// settlement stays the awaiting code's, as it always was: a read rejection it handles is
								// handled, and none of it is a refusal of the walk's.
								const ___readWindows =
									___applyingEntry !== null && ___applyingEntry.window !== undefined
										? ___applyingEntry.window
										: (() => {
												const ___windows = flowWindowsOf(wrapper.____slothlet) ?? WeakMapMethods.get(WALK_CALLS, wrapper.____slothlet);
												return ___windows !== undefined && ___windows.length > 0 && walkQueuesTheCall()
													? ___windows[___windows.length - 1]
													: undefined;
											})();
								const ___readEntry = { window: ___readWindows };
								// The reads the resolution runs are the read's own application (#1724): the calls their
								// code makes collect into the read's window, found at the queue site through this.
								const ___readApplying = (run) => {
									const ___previousApplying = ___applyingEntry;
									___applyingEntry = ___readEntry;
									try {
										return run();
									} finally {
										___applyingEntry = ___previousApplying;
									}
								};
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
											let result = readOnBehalf(__readGateCaller ?? null, () =>
												___readApplying(() => {
													const read = current.___readImplMember(chainProp);
													enforceCodeMember(current, layerMethodOriginal(read) ?? read);
													return read;
												})
											);
											// What the Proxy hands back is still the member the reader read at the node's path, so the
											// read gate eager applies to the same read (a view's handOut) applies here: a member the
											// rules deny is refused once the folder the read loads has loaded (#1494). The chain's
											// remaining hops run as plain reads of what the Proxy handed back, as eager's do.
											enforceRead(current, chainProp, result, __readGateCaller);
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
											const child = readOnBehalf(__readGateCaller ?? null, () => ___readApplying(() => current[chainProp]));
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
											? readOnBehalf(__readGateCaller ?? null, () => ___readApplying(() => current.____slothletInternal.impl[chainProp]))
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
											readOnBehalf(__readGateCaller ?? null, () => ___readApplying(() => enforceCodeMember(current, implValue)));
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
						// This ensures lazy wrappers start loading when accessed — never inside a `slothlet.node()` path
						// resolution: its reads start no load (#1533), and a path of three or more segments reaches this
						// trigger through the waiting proxy an unmaterialized parent's get trap handed the walk back.
						if (
							wrapper.____slothletInternal.mode === "lazy" &&
							!wrapper.____slothletInternal.state.materialized &&
							!wrapper.____slothletInternal.state.inFlight &&
							!reportWalkActive(wrapper.____slothlet)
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
								// A stand-in shows what the node it stands for shows (#1400): its print is the node's own, as a
								// read of the same path answers it — never the empty target the stand-in wraps, which a print
								// of the stand-in itself would show. The node's own showing answers to whoever is reading.
								const shown = resolveWrapper(current);
								if (shown !== null)
									return function (...args) {
										return inspectShown(shown, args);
									};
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
						// Without this, folder properties remain as waiting proxies instead of being accessible —
						// but never inside a `slothlet.node()` path resolution: its reads start no load (#1533), and
						// the merge-replace build sets `needsImmediateChildAdoption` without triggering the load
						// itself, so this trigger is the one a report walk of such a folder would meet.
						if (
							wrapper.____slothletInternal.needsImmediateChildAdoption &&
							wrapper.____slothletInternal.materializeFunc &&
							!wrapper.____slothletInternal.state.materialized &&
							!wrapper.____slothletInternal.state.inFlight &&
							!reportWalkActive(wrapper.____slothlet)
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
									apiPath: wrapper.____slothletInternal.apiPath,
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
						// A call the rules refuse by the path it names throws here, whether or not the node has loaded.
						// The checks that need the loaded node (private names, handed leaf functions, removed callers, crossed arguments) follow the load.
						if (propChain.length !== 0 && wrapper.____slothletInternal.mode === "lazy" && !wrapper.____slothletInternal.state.materialized)
							enforceUnloadedCall(wrapper, standInPath(wrapper, propChain), args);
						const ___cell = { outer: undefined };
						// A call whose node has not loaded applies once it has; the continuation its application awaits can run
						// behind another call's, so the calls would land out of the order they were made. Each one waits for the
						// call made before it (#1132). One made from inside another's application runs within it and waits for
						// none, or the two would wait on each other.
						let ___entry = null;
						let ___walked = null;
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
								// What the close follows of this call (#1724): the promises the maker's own reactions
								// derived from the queued promise, whether the call was applied, and what its
								// application threw. The close clears the derivations it followed.
								derived: [],
								applied: false,
								thrown: undefined,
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
							// A walk with a window open collects the call the walk's own execution made (#1705): the
							// walk's read that ran the code making it queues it here, and the work holding the window
							// learns its settlement before it settles. The windows are the calling code's flow's own
							// (#1724): a call the build the walk belongs to queues behind a load collects into that
							// build's window — a load its mount started runs in a flow that carries the same mark, and
							// the mark reaches the code the flow runs under an entered call — and never into another
							// build's, whose calls are elsewhere. A call made while the walk is suspended at one of its
							// own awaits — the host's, another flow's, a reload's — runs in a flow with no window of
							// this one's on it, and stays its caller's. So does one an application of a walk-queued
							// entry makes from outside that entry's flow: it collects into the window the entry was
							// queued under (#1724, the entry the application is applying), and only into the flow's own
							// window when the frames say the walk's machinery itself made the call.
							const ___windows = flowWindowsOf(wrapper.____slothlet) ?? WeakMapMethods.get(WALK_CALLS, wrapper.____slothlet);
							if (___windows !== undefined && ___windows.length > 0 && walkQueuesTheCall()) {
								___walked = ___windows[___windows.length - 1];
							} else if (___applyingEntry !== null) {
								// An application of a walk-queued entry is running: its own code's calls are the walk's
								// own work, collected into the window the entry was queued under (#1724), whoever's flow
								// the application runs in now. An entry queued outside any window — a call a timer the
								// module set fired, one fired after the walk closed — carries none, and its application's
								// calls stay its caller's when no walk is running, as eager's are (#1724).
								if (___applyingEntry.window !== undefined) {
									___walked = ___applyingEntry.window;
								} else {
									// The entry's window cannot be told and a walk is running: fail closed, as the read
									// gate fails closed when it cannot place its caller (#1718) — the call is collected
									// into the one walk running. More than one is running: no window can be picked, so
									// every one of them refuses, rather than one of them taking the call's denial for
									// its own (#1724).
									const openWindows = WeakMapMethods.get(WALK_OPEN, wrapper.____slothlet);
									if (openWindows !== undefined && openWindows.length === 1) {
										___walked = openWindows[0];
									} else if (openWindows !== undefined && openWindows.length > 1) {
										const ___ambiguous = new wrapper.____SlothletError("WALK_WINDOW_AMBIGUOUS", {
											instance: wrapper.____slothlet.instanceID,
											walks: openWindows.length
										});
										for (let ofIndex = 0, ofList = openWindows; ofIndex < ofList.length; ofIndex++) {
											const refused = Promises.reject(___ambiguous);
											// Quieted as one of slothlet's own (#1724): the refusal is the walks', and their
											// closes must take it — the promise must not read as reacted to by a maker.
											ownQuiet(refused);
											// The entry carries the fields the close reads of every entry it holds: no
											// derivation was followed for it, and it was never applied.
											listPush(ofList[ofIndex], { queued: refused, derived: [], applied: false });
										}
										___entry.refused = ___ambiguous;
									}
								}
							}
							if (___walked !== null) {
								// The entry keeps the window it was queued under (#1724): its application's calls collect
								// into it, and a close that refused neutralizes the entries it holds (see endWalkCalls).
								// A window that closed with a refusal takes nothing more: the entry is neutralized here,
								// its application throwing the refusal instead of running, so nothing the refused walk
								// queued applies after the rollback that took its mount back.
								if (___walked.___closed === true && ___walked.___refusal !== undefined) ___entry.refused = ___walked.___refusal;
								else {
									___entry.window = ___walked;
									listPush(___walked, ___entry);
								}
							}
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
								___forwarded = ownReaction(
									PrototypeFunctions.Promise.then,
									___cell.outer,
									(value) => {
										// The body failed before the call was ever applied — a load that never came, a walk
										// that could not place the chain — and the application's own promise fulfilled with
										// nothing: the call is over either way, so the entry settles here, and the close
										// waiting on the application learns it without waiting for a settlement that will
										// not come (#1724). Its own deferred changes are left alone: the call never ran,
										// and nothing of its own applies after.
										if (___entry.applied !== true) ___entry.settle(true);
										resolve(value);
									},
									(reason) => {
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
										// The body failed before the call was ever applied, and the queued promise rejects with
										// the failure: the entry settles here, and the close waiting on the application learns
										// it without waiting for a settlement that will not come (#1724).
										if (___entry.applied !== true) ___entry.settle(true);
										reject(mapped);
									}
								);
							});
							joinClass(___cell.outer, ___queued);
							// The promise the call settles with, and the application's own it joins, for a walk's
							// window to await (#1705).
							___entry.queued = ___queued;
							___entry.outer = ___cell.outer;
							// A call a walk's window collected is followed from the moment it is queued (#1724): the
							// promises the maker's own reactions derive from it are followed by the close, to tell a
							// refusal the maker records from one the maker's reactions left unhandled — that one is
							// the walk's own. The close is slothlet's own here, so the promise does not read as
							// reacted to by the maker: the close reads the maker's reactions once, before it waits.
							if (___walked !== null) WeakMapMethods.set(TRACKED_CALLS, ___queued, ___entry);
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
						// A construction's application is made with the AS_CONSTRUCT-marked invoke (see `construct`): read
						// here, before the queued call's own wrapper replaces `invoke` and would drop the marker.
						const ___asConstructCall = invoke[AS_CONSTRUCT] === true;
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
									// The entry is the application running now (#1724): the calls its chain end's own code
									// makes while it runs are collected into the window the entry was queued under, found
									// at the queue site through this — the application can run outside the flow the entry
									// belongs to, and the frames it runs behind name no walk of their own. Set only around
									// the synchronous execution: the chain end's own code resuming after an await of its
									// own is no longer this application running, and its calls collect as their caller's,
									// as eager's do. An entry a refused window neutralized (see the queue site and
									// endWalkCalls) throws here instead of running: nothing the refused walk queued applies
									// after the rollback that took its mount back, and the queued promise settles with the
									// refusal the way an eager refusal throws into the caller.
									const ___previousApplying = ___applyingEntry;
									___applyingEntry = ___entry;
									try {
										if (___entry.refused !== undefined) throw ___entry.refused;
										return ___outerInvoke(fn, self);
									} catch (error) {
										// What the application threw — a refusal of the call's own, or a synchronous throw
										// — is the walk's to learn at the close, without waiting for what the body returns
										// afterwards (#1724): the close reads it off the entry once the call has been applied.
										___entry.thrown = error;
										throw error;
									} finally {
										___applyingEntry = ___previousApplying;
										___calls === undefined ? undefined : ___calls.depth--;
										// The call has been applied — allowed, refused, or thrown at the call itself (#1724):
										// the close's wait is over here, whatever the body returns afterwards.
										___entry.applied = true;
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
								// Published on the store of the flow the call was made in — a `run()` / `scope()` store when it came from
								// inside one, which is the store the target's gate reads — when that flow is still open (#1628).
								const ___identityStore = ___capturedCallerWrapper
									? wrapper.____slothlet.contextManager?.instances instanceof Map
										? (MapMethods.get(wrapper.____slothlet.contextManager.instances, ___invocationStoreID) ??
											MapMethods.get(wrapper.____slothlet.contextManager.instances, wrapper.____instanceID))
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

							// A chain whose end is not callable after the load — the member does not exist, or it is not a
							// function — answers what eager answers for the same call: the engine's TypeError, named for the
							// chain's path as the restart-forward answer is (#1303, #1333). A construction of the chain end
							// names a constructor's absence, as eager's `new` does.
							throwForwardNotCallable(() => nodeExpression(wrapper, propChain), ___asConstructCall);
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
						() => wrapper.___applyStandInChange(change, true, holders),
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
					// A loaded node below is a data member of the wrapper; an accessor adopted from the module is not run to see (#1469).
					const held = Reflect.getOwnPropertyDescriptor(wrapper, key);
					const child = held !== undefined && "value" in held ? resolveWrapper(held.value) : null;
					if (child) child.___retireChanges(seen);
				}
			}
		}
	);
}
