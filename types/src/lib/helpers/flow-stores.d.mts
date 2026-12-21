/**
 * The record of the run whose view is answering now for an instance, while one of that view's traps runs (the instance's
 * `_viewRun`, set by `viewTraps` in `handlers/unified-wrapper/run`), or null. A view acts for the run it belongs to,
 * whichever run's code uses it, so what a node answers under a view's trap is answered for that run's tree, not the running
 * code's (#1277). Held per instance: another instance's views neither set it nor lose it.
 * @param {object} slothlet - The instance object.
 * @returns {object|null} The record.
 * @internal
 */
export function viewRunRecord(slothlet: object): object | null;
/**
 * Be told when runs start and stop needing their work counted (see {@link runWatchers}).
 * @param {function(boolean): void} watcher - Called with true and false in turn.
 * @returns {void}
 * @internal
 */
export function watchRuns(watcher: (arg0: boolean) => void): void;
/**
 * Count an instance on the async runtime in or out, so a boundary that carries the AsyncLocalStorage store with an
 * `AsyncResource` of its own (an observer's callback) makes one only while there is a store to carry: a process whose
 * instances all use the live runtime makes none.
 * @param {number} delta - +1 or -1.
 * @returns {void}
 * @internal
 */
export function countAsyncInstance(delta: number): void;
/**
 * Whether any instance on the async runtime is up (see {@link countAsyncInstance}).
 * @returns {boolean} True while one is.
 * @internal
 */
export function anyAsyncInstance(): boolean;
/**
 * Run `fn`, slothlet's own code, with nothing it makes counted as a run's work: a resource it makes and is done with
 * within the call (a synchronous job the platform only reports destroyed once its object is collected) would otherwise
 * keep the run's copy until then.
 * @template T
 * @param {function(): T} fn - What to run.
 * @returns {T} What it returned.
 * @internal
 */
export function asNoRunWork<T>(fn: () => T): T;
/**
 * Count one more piece of work tied to a run: begun in the run, not finished yet. Work begun by the run's last piece of
 * work while it still runs (an interval's callback that clears the interval and sets a timer) counts too, until the
 * copy is torn down. A record whose copy is torn down takes no more: what still runs in its store then (code reached
 * through the runtime `context` export) does not keep it.
 * @param {object|null|undefined} record - The run's record.
 * @returns {boolean} True when it was counted, and must be released once with {@link releaseRunWork}.
 * @internal
 */
export function holdRunWork(record: object | null | undefined): boolean;
/**
 * Run `fn` on a later macrotask, once the work running now and every microtask it queued have run: with the host's
 * own `setImmediate` (or `setTimeout` where it has none) as they were when slothlet loaded, so a host faking timers
 * does not hold it back, and unref'd, so it never keeps a process alive. The macrotask is no run's work.
 * @param {Function} fn - What to run.
 * @returns {void}
 * @internal
 */
export function whenIdle(fn: Function): void;
/**
 * Run `fn` on a microtask, once the code running now has returned: with the host's own `queueMicrotask` as it was when
 * slothlet loaded. The microtask is no run's work.
 * @param {Function} fn - What to run.
 * @returns {void}
 * @internal
 */
export function afterCurrentWork(fn: Function): void;
/**
 * Uncount one piece of a run's work (see {@link holdRunWork}), or the run's callback once it has settled. The last
 * one makes the record `done` and tells the instance, which tears the copy down once it is idle.
 * @param {object} record - The run's record.
 * @returns {void}
 * @internal
 */
export function releaseRunWork(record: object): void;
/**
 * Mark a run record `done` and tell its instance (see {@link releaseRunWork}); `shutdown()` ends every record still
 * live this way.
 * @param {object} record - The record.
 * @returns {void}
 * @internal
 */
export function endRun(record: object): void;
/**
 * A releaser for one piece of a run's work that ends once, whichever way it ends first (a timer that fires or is
 * cleared, a listener removed): the first call releases it, later calls do nothing.
 * @param {object|null|undefined} record - The run's record.
 * @returns {Function|null} The releaser, or null when nothing was counted.
 * @internal
 */
export function holdRunWorkOnce(record: object | null | undefined): Function | null;
/**
 * Release a piece of a run's work once `target`, the object the work lives on, has been collected: a promise nobody
 * can settle any more, a listener whose emitter is garbage, an observer nobody holds. Nothing can run that work's code
 * then, so it no longer keeps the run's record. `release` must release at most once (as a {@link holdRunWorkOnce}
 * releaser does), so the work ending the usual way first makes the later call a no-op, and must not reach `target`.
 * @param {object} target - The object the work lives on.
 * @param {Function|null} release - What releases the work; null when nothing was counted.
 * @param {object} [token] - For work that ends while `target` lives on (a handler replaced on its target, an observer
 *   disconnected): {@link stopReleaseWhenCollected} with it then, so a long-lived target does not gather entries.
 * @returns {void}
 * @internal
 */
export function releaseWhenCollected(target: object, release: Function | null, token?: object): void;
/**
 * Drop what {@link releaseWhenCollected} registered under `token`: the work ended the usual way.
 * @param {object} token - The token.
 * @returns {void}
 * @internal
 */
export function stopReleaseWhenCollected(token: object): void;
/**
 * Count a copy an instance holds apart from what it has now, or uncount one.
 * @param {number} delta - +1 or -1.
 * @returns {void}
 * @internal
 */
export function countHeldCopy(delta: number): void;
/**
 * Count records waiting for their instance to tear their copies down, or uncount them.
 * @param {number} delta - How many more (or, negative, fewer).
 * @returns {void}
 * @internal
 */
export function countRetiring(delta: number): void;
/**
 * How many records of runs whose work is done are waiting for their instance to tear their copies down, across every
 * instance: for the suite.
 * @returns {number} The count.
 * @internal
 */
export function retiringRunCount(): number;
/**
 * Count an instance whose copy fields became accessors, or plain fields again.
 * @param {number} delta - +1 or -1.
 * @returns {void}
 * @internal
 */
export function countReadThrough(delta: number): void;
/**
 * How many run records are live, how many copies are held, and how many instances read their fields through a copy,
 * across every instance: for the suite.
 * @returns {{runs: number, held: number, readThrough: number}} The counts.
 * @internal
 */
export function runCopyCounts(): {
    runs: number;
    held: number;
    readThrough: number;
};
/**
 * The copy record for a new `run()` / `scope()` store: an object of its own, never shared with another run. It reads
 * through to the copy its parent run reads (a nested run), else to the copy the instance has now. A nested run whose
 * parent holds a fork starts with a copy of the parent's handlers namespace, so the parent's later writes and its own
 * stay apart.
 * @param {object|null|undefined} slothlet - The instance object.
 * @param {object|null|undefined} parentStore - The store the run is opened in.
 * @returns {{from: {values: object|null}, parent: object|null, ns: object|null, values: object|null, work: number, done: boolean}|null} The
 *   record, or null when the instance hands out no copy token.
 * @internal
 */
export function copyForRun(slothlet: object | null | undefined, parentStore: object | null | undefined): {
    from: {
        values: object | null;
    };
    parent: object | null;
    ns: object | null;
    values: object | null;
    work: number;
    done: boolean;
} | null;
/**
 * A new run record (see {@link RUN_COPY}): its callback counted as its first piece of work, and the copy token it
 * reads through to counting it among its users.
 * @param {{values: object|null, users?: number}} from - The copy token.
 * @param {object|null} parent - The record of the run it was opened in.
 * @param {object|null} ns - Its own handlers namespace, or null.
 * @param {object|null} owner - The instance object.
 * @returns {object} The record.
 * @internal
 */
export function newRecord(from: {
    values: object | null;
    users?: number;
}, parent: object | null, ns: object | null, owner: object | null): object;
/**
 * The object a forkable handler's write goes to: the handler itself, or, for a write made by code in a `run()` /
 * `scope()`, the run's own fork of it (made on the run's first write). A write from outside any run goes to the
 * instance's handler, after every copy that still shares it got a fork of its own.
 * @template T
 * @param {T} component - The handler being written.
 * @param {boolean} [instanceOnly=false] - True for teardown the instance does to its own handler (`shutdown()`): it
 *   never forks for a run, it only keeps the copies that share the handler as they are.
 * @returns {T} The handler to write.
 * @internal
 */
export function writeTarget<T>(component: T, instanceOnly?: boolean): T;
/**
 * Ready the api tree for a change the calling code is about to make (`api.slothlet.api.add()` / `remove()` /
 * `reload()`, a module mount): code in a `run()` / `scope()` changes a tree of its own, which the run gets on its first
 * change, and a copy that still reads the tree being changed (a run that started on it) gets one of its own first.
 * Resolves at once for an instance that keeps no copies.
 * @param {object|null|undefined} slothlet - The instance.
 * @returns {Promise<void>|undefined} Settles once the tree may be changed.
 * @internal
 */
export function treeWrite(slothlet: object | null | undefined): Promise<void> | undefined;
/**
 * Record an operation (an add, a removal, a rule change) in the history the calling code's copy of the api tree
 * replays on a reload: the instance's, or the run's own.
 * @param {object} slothlet - The instance.
 * @param {object} operation - The operation.
 * @returns {void}
 * @internal
 */
export function recordOperation(slothlet: object, operation: object): void;
/**
 * Let go of the stores a run's record holds for a reload to move (see {@link trackFlowStore}): its copy is torn down.
 * @param {object} record - The record.
 * @returns {void}
 * @internal
 */
export function untrackRunStores(record: object): void;
/**
 * Whether the host's code keeps the run a resource was made in, in the resource's scope (#1524): it does unless the
 * resource was made by a call one module's code made into another inside a run, which is that call's alone. A run's own
 * store answers what was recorded as it opened (see {@link recordRunStore}), so a run a module opens in a call another
 * module made outside every run is still the module's own; a call's store answers by its own caller and callee.
 * @param {object} store - The store the resource was made in.
 * @returns {boolean} False for a store of a call one module made into another inside a run, or of a run opened in one.
 * @internal
 */
export function hostKeepsMadeIn(store: object): boolean;
/**
 * Whether the host's code keeps a run in the scope of a resource the code of the run's opening file made in it (#1524):
 * as recorded when the run opened (see {@link recordRunStore}), whatever call the run's store names now. Undefined when
 * the store is no run's own, or `file` is not the file of the call that opened it.
 * @param {*} store - The run's store.
 * @param {string|undefined} file - The file of the code that made the resource.
 * @returns {boolean|undefined} What was recorded, or undefined.
 * @internal
 */
export function hostKeepsRunOf(store: any, file: string | undefined): boolean | undefined;
/**
 * Record a `run()` / `scope()` store as it opens, with whether the host's code keeps its run in the scope of a
 * resource made in it (see {@link hostKeepsMadeIn}): as the store the run was opened in answers.
 * @param {object} store - The run's store.
 * @param {object} opener - The store the run was opened in.
 * @returns {void}
 * @internal
 */
export function recordRunStore(store: object, opener: object): void;
/**
 * Record a `run()` / `scope()` store against the instance object that opened it, so a reload can move it to the
 * instance's new ID (see {@link reparentFlowStores}): on its run's record while the run's copy is not torn down (the
 * work the run left behind keeps it so), else weakly.
 * @param {object|null|undefined} slothlet - The instance object (the store's `slothlet`).
 * @param {object} store - The store.
 * @returns {void}
 * @internal
 */
export function trackFlowStore(slothlet: object | null | undefined, store: object): void;
/**
 * Move every recorded store of an instance whose `parentInstanceID` is one of `fromIDs` to `toID`.
 * @param {object} slothlet - The instance object.
 * @param {ReadonlyArray<string|null|undefined>} fromIDs - The IDs the instance had before.
 * @param {string} toID - Its ID now.
 * @returns {void}
 * @internal
 */
export function reparentFlowStores(slothlet: object, fromIDs: ReadonlyArray<string | null | undefined>, toID: string): void;
/**
 * Forget every recorded store of an instance object that has shut down.
 * @param {object} slothlet - The instance object.
 * @returns {void}
 * @internal
 */
export function forgetFlowStores(slothlet: object): void;
/**
 * Count work a tree copy's build did for an instance (see {@link treeCopyCounts}). Reload replays count as well.
 * @param {object} slothlet - The instance object.
 * @param {number} replayedOps - How many recorded operations the build replayed.
 * @returns {void}
 * @internal
 */
export function countTreeCopy(slothlet: object, replayedOps: number): void;
/**
 * How many operations the tree copies of an instance's runs have replayed since the instance started, for the suite.
 * The count is the instance's, so a test reads it before and after the change it measures.
 * @param {object} api - The instance's api.
 * @returns {{replayedOps: number}} The count.
 * @internal
 *
 * @example
 * const before = treeCopyCounts(api).replayedOps;
 */
export function treeCopyCounts(api: object): {
    replayedOps: number;
};
/**
 * How many sets hold keys borrowed from another tree, and how many lenders the instance's registry holds (#936), for the
 * suite. Zero for both while the internal switch is off, since nothing borrows then. Reads through the instance a run
 * copy has counted (see {@link treeCopyCounts}).
 * @param {object} api - The instance's api.
 * @returns {{borrowers: number, lenders: number}} The counts.
 * @internal
 *
 * @example
 * expect(treeBorrowCounts(api)).toEqual({ borrowers: 0, lenders: 0 });
 */
export function treeBorrowCounts(api: object): {
    borrowers: number;
    lenders: number;
};
/**
 * Make an instance's own context store (the one a context manager keeps for the instance's ID, for the life of the
 * process) hold the instance (`slothlet`) and its api (`self`) weakly: the context managers are the process's, and an
 * instance dropped without `shutdown()` must be collected. Both read and write as before; `self` stays as long as the
 * instance does, pinned to it, so it never goes while the instance is up. Once the instance is collected, `release`
 * runs (it takes the store out of its manager), unless {@link forgetInstanceWeakly} ran first. On a platform with no
 * `FinalizationRegistry` or no `WeakRef` the store is returned as it is. Stores made from this one
 * by spreading it hold what they read, as before: they are the flows' own and last only as long as those.
 *
 * The store handed back is a new object with the given store's own properties, in the same order, `slothlet` and
 * `self` read and written through the instance's weak hold. Every held store shares the same two accessors, which read
 * the hold from the store's own {@link HELD_HOLD} property (so a store made by copying this one's properties, accessors
 * and all, reads and writes the same hold, as it did when each store had accessors of its own), and each store is built
 * a property at a time: V8 keeps such stores in one fast shape. Turning a property that already exists into an accessor, or giving
 * each store accessors of its own, leaves the store in V8's slow dictionary form instead, and every call from the host
 * spreads this store into its own, which then costs several times as much (#981).
 * @param {object} fields - The store's properties, as a plain object nothing else holds.
 * @param {function(): void} release - What takes the store out once its instance is collected.
 * @returns {object} The store to keep.
 * @internal
 */
export function holdInstanceWeakly(fields: object, release: () => void): object;
/**
 * Stop watching for a store's instance to be collected (see {@link holdInstanceWeakly}): the store has been taken out.
 * @param {object} store - The store.
 * @returns {void}
 * @internal
 */
export function forgetInstanceWeakly(store: object): void;
/**
 * The key a `run()` / `scope()` store records its copy of the instance under. Every run gets a record of its own (see
 * {@link copyForRun}): `from` is the token of the copy that was current when the run started, shared with every run
 * that started on that copy, `parent` is the record of the run it was opened in (null for a run opened outside any),
 * and `ns` is the run's own handlers namespace once it holds a fork (null until then). `stores` lists the run's stores
 * a reload moves to the instance's new ID until the copy is torn down (see {@link trackFlowStore}). The stores of the run's calls
 * and of work it left behind carry the run's record with the rest of the store.
 *
 * A record lives while its run's work does (see {@link holdRunWork}): `work` counts the run's callback until it has
 * settled and every piece of work begun in the run that has not finished yet (a timer, an interval, a microtask, a
 * promise that has not settled, a listener still on its emitter, a Node callback still to come). When it reaches zero
 * the record is `done`, and the instance tears its copy down once it is idle. What code keeps through the runtime
 * `context` export does not count.
 *
 * While the instance has not changed since the token was handed out, the token's `values` is null and the instance's
 * own fields answer. The first change after that, a reload's swap or a write to one of the forkable handlers (see
 * {@link FORK}) from outside any run, makes the token keep what the instance had: `values` then holds that copy. A
 * write from code in a run forks the written handler into the run's `ns` (see `Slothlet#writeTarget`), which the run
 * then reads first. A nested run starts with its own copy of its parent's `ns`. A run that changes its api tree holds a
 * whole set of its own in `values` (its tree and the handlers that go with it, see `Slothlet#ownTree`), which it reads
 * before anything else; a nested run opened in it reads that tree until either one changes it. `restart` tells of the
 * run's last `restart()` (null when it made none): `epoch` is the epoch of the tree it built, which the nodes of every
 * tree the run read before it are above (see `ApiManager#isRestartReplaced`), and `stamps` the reload stamps the files
 * of the trees built for the run since were imported under, which code of those earlier trees does not carry. A nested
 * run starts with a copy of its parent's.
 * @type {symbol}
 * @internal
 */
export const RUN_COPY: symbol;
/**
 * The key of the instance's method that hands out the token of the copy it has now (see {@link RUN_COPY}).
 * @type {symbol}
 * @internal
 */
export const CURRENT_COPY: symbol;
/**
 * The key of the instance's method that makes the record of a run opened in a run that holds a fork: the new run
 * starts with a copy of its parent's handlers namespace (see {@link copyForRun}).
 * @type {symbol}
 * @internal
 */
export const INHERIT_COPY: symbol;
/**
 * The key of the instance's method that says which object a forkable handler's write goes to (see {@link writeTarget}).
 * @type {symbol}
 * @internal
 */
export const WRITE_TARGET: symbol;
/**
 * The key of the instance's method that reads one of its own copy fields (`api`, `config`, a component namespace), as
 * the instance has it, whichever copy the calling code answers from.
 * @type {symbol}
 * @internal
 */
export const INSTANCE_FIELD: symbol;
/**
 * The key of a forkable handler's method that makes a copy of it: a new handler of the same class holding a copy of
 * its state (rules, hooks, metadata, principals, subscriptions, mode and seal, as the class keeps them), which later
 * changes to either leave the other as it is. Caches start empty in the copy.
 * @type {symbol}
 * @internal
 */
export const FORK: symbol;
/**
 * The key of the instance's method that is told when a run's record is `done` (see {@link releaseRunWork}): the
 * instance tears the run's copy down once it is idle.
 * @type {symbol}
 * @internal
 */
export const RUN_DONE: symbol;
/**
 * The key a module load's record is held under on the load's own objects: the loading object `createModuleLoad`
 * makes and the store the async runtime builds for the load. Work made in the load's store counts toward it (see
 * `holdRunWork`), and a reload that replaces the load drains it once nothing of its generation holds on (#1041).
 * @type {symbol}
 * @internal
 */
export const GENERATION_RECORD: symbol;
/**
 * The key of the instance's method that is told when a load's record is `done` (see {@link releaseRunWork}): the
 * instance drains the load's closures and store — the generation the reload replaced — once nothing of it holds
 * on (#1041). A load's record carries `generation`, and {@link endRun} tells this key for it, `RUN_DONE` for a
 * run's.
 * @type {symbol}
 * @internal
 */
export const GENERATION_DONE: symbol;
/**
 * The key of the instance's method that is told which loads a reload replaced, for the drain decision at the
 * reload's end (see {@link GENERATION_DONE}): the records of the module a module reload re-imported, or every
 * record for a full reload (#1041).
 * @type {symbol}
 * @internal
 */
export const GENERATION_REPLACED: symbol;
/**
 * The key of the instance's field that counts its reloads: each reload bumps it, and a load's record carries the
 * count the load was created under, so the reload that replaced the load is told from the loads that came after it
 * (#1041).
 * @type {symbol}
 * @internal
 */
export const GENERATION_EPOCH: symbol;
/**
 * The key of the instance's method that is told of each new run record, so `shutdown()` can tear down the copies of
 * runs still holding work.
 * @type {symbol}
 * @internal
 */
export const RUN_OPENED: symbol;
/**
 * The key of the instance's method that readies the api tree for a change the calling code is about to make (see
 * {@link treeWrite}): a run that changes its tree first gets a tree of its own, and every other copy that still reads
 * the tree being changed gets one before it changes.
 * @type {symbol}
 * @internal
 */
export const TREE_WRITE: symbol;
/**
 * The key a run record holds its full-isolation `self` under (see `makeRunSelf` in `handlers/unified-wrapper/run`): what that
 * `self` wrote before the run had a tree of its own is written into the tree the run is given, once it has one.
 * @type {symbol}
 * @internal
 */
export const RUN_SELF: symbol;
/**
 * The key of the instance's method that records an operation in the history the calling code's copy replays (see
 * {@link recordOperation}).
 * @type {symbol}
 * @internal
 */
export const RECORD_OPERATION: symbol;
/**
 * The key of the instance's method that says whether the calling code is building a copy of an api tree for a run
 * (see `Slothlet#buildCopy`): such a build announces nothing to lifecycle subscribers, as nothing new is loaded.
 * @type {symbol}
 * @internal
 */
export const SILENT_BUILD: symbol;
/**
 * The key of the instance's method that says whether the calling code is one of the instance's own builds (a load, a
 * reload, a copy of a tree for a run, a lazy node's load): what a build reads and writes is the framework's, never the
 * host's, whichever run it builds for.
 * @type {symbol}
 * @internal
 */
export const IN_BUILD: symbol;
/**
 * The key of the instance's method that says whether the calling code is outside the builds of a full reload that is
 * under way: a change it makes is the host's, though a build is running.
 * @type {symbol}
 * @internal
 */
export const HOST_IN_RELOAD: symbol;
/**
 * The key of the instance's method that hands a copy build the URL the copied tree imported a file from, so the copy
 * uses the very module the tree it copies uses.
 * @type {symbol}
 * @internal
 */
export const COPY_SOURCE_URL: symbol;
/**
 * The key of the instance's method that hands a run's own build the seal its CommonJS leaves' scripts are sealed for:
 * one per `restart()` of the run, shared by the reloads in the run after it (see `SEALED_BUILDS` in
 * helpers/instance-imports).
 * @type {symbol}
 * @internal
 */
export const RUN_BUILD_SEAL: symbol;
/**
 * The type of an `AsyncResource` slothlet makes only to carry the store active where it is made into a callback that
 * runs later (an observer's), which is no run's work by itself: the async runtime does not count it (see `#countWork` in
 * `handlers/context-async`). The work it stands for is counted some other way (an observer from its first `observe()`).
 * @type {string}
 * @internal
 */
export const UNCOUNTED_RESOURCE: string;
//# sourceMappingURL=flow-stores.d.mts.map