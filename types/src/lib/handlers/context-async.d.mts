/**
 * How many async hooks telling jobs apart slothlet has installed and not yet removed.
 * @returns {number} The count.
 * @internal
 */
export function jobHookCount(): number;
/**
 * Answer the install-time probe as a Node that runs every async hook for a promise's job does (`false`), so a promise's
 * job of a flow is told by walking the stack, or go back to the probe's own answer (`null`). For the suite, which runs
 * on a Node that leaves promises out. Only the slower of the two checks can be put in place: anything but `false`
 * restores the probe's answer.
 * @param {false|null} answer - The answer.
 * @returns {void}
 * @internal
 */
export function answerPromiseProbe(answer: false | null): void;
/**
 * What the install-time probe last found: whether the Node running leaves the second async hook out of a promise's job
 * (`true`), runs it there (`false`), or null before any probe's job has run. For the suite, which checks the probe's own
 * answer against the Node it runs on.
 * @returns {boolean|null} The answer.
 * @internal
 */
export function promiseProbeResult(): boolean | null;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
export class AsyncContextManager {
    kind: string;
    store: SealedStorage | null;
    dormant: DormantStore | null;
    instances: any;
    /**
     * How many instances with permissions on this manager holds.
     * @returns {number} The count.
     * @internal
     */
    get permissionInstances(): number;
    /**
     * Open the record of a scope being entered (see {@link wrapScopeEntry}): the jobs made in its extent are told by the
     * code that entered it, which is known here with no stack read. A scope the host's own code enters inside one a module's
     * call entered is that call's too.
     * @param {object} resource - The resource entered.
     * @param {object|undefined} ambient - The store the entering code acts in, undefined for none.
     * @returns {{resource: object, ambient: object|undefined, view: object|null}} The entry, to close with {@link AsyncContextManager#popScopeEntry}.
     * @internal
     */
    pushScopeEntry(resource: object, ambient: object | undefined): {
        resource: object;
        ambient: object | undefined;
        view: object | null;
    };
    /**
     * Close the record a scope's entry opened.
     * @param {{resource: object, ambient: object|undefined, view: object|null}} entry - The entry.
     * @returns {void}
     * @internal
     */
    popScopeEntry(entry: {
        resource: object;
        ambient: object | undefined;
        view: object | null;
    }): void;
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
    activeStore(): object | undefined;
    /**
     * Count an instance, installing the async hook that tells jobs apart for the first: a job (a promise's reaction, a
     * timer, an immediate, a microtask, an `AsyncResource`'s scope) made by code that entered a flow by itself runs
     * outside that flow, even when that code never touched slothlet there, and one the flow's own code made keeps the
     * flow. A `run()` / `scope()` is isolated in every permission mode, so every instance counts. Outside every flow `init`
     * returns at once, and `before` / `after` only keep the stack of running callbacks.
     * @returns {void}
     * @internal
     */
    holdJobHook(): void;
    /**
     * Uncount an instance, removing the async hook after the last.
     * @returns {void}
     * @internal
     */
    releaseJobHook(): void;
    /**
     * The code that opened the run a store is part of, while the run is open: the run's own caller identity for the
     * run's store (the one registered under its id), the caller of the call for a call's store (a copy), the run the
     * call was made inside. Null for a run the host opened.
     * @param {object} store - A `run()` / `scope()` store or a call's store inside one.
     * @returns {?object} The opener's wrapper, or null.
     * @internal
     */
    runOpener(store: object): object | null;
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
    outsideView(store: object, instanceID: string, reader: object | null, scoped?: boolean | object, called?: boolean): object | undefined;
    /**
     * The manager's `AsyncLocalStorage` (sealed, see {@link SealedStorage}): the store once it has been made, a stand-in before that which answers that no
     * store is active and makes the store when one is run (see {@link AsyncContextManager#openStore}). Null in a browser.
     * @type {SealedStorage|DormantStore|null}
     * @public
     */
    public get als(): SealedStorage | DormantStore | null;
    /**
     * Make the manager's `AsyncLocalStorage`, once: called when an instance selects the async runtime, before any of its
     * files load. The scripts of Node's own that run a store's callback are sampled first (see `sampleStoreScripts` in
     * `handlers/frame-placement`), so they are known before slothlet's store runs anything.
     * @returns {SealedStorage|null} The store; null in a browser.
     * @internal
     */
    openStore(): SealedStorage | null;
    /**
     * Whether a flow a call starts carries that call however long it runs: an async function a module started and let
     * go of runs in the store of the call that started it.
     * @type {boolean}
     * @internal
     */
    get carriesFlowCaller(): boolean;
    /**
     * Register the EventEmitter context checker
     * Must be called AFTER EventEmitter patching is enabled
     * @public
     */
    public registerEventEmitterContextChecker(): void;
    /**
     * Initialize context for a new instance
     * @param {string} instanceID - Unique instance identifier
     * @param {Object} config - Instance configuration
     * @param {import("#helpers/clock").Clock} [clock] - The instance's clock, which stamps the store.
     * @returns {Object} Created context store
     * @public
     */
    public initialize(instanceID: string, config?: Object, clock?: import("#helpers/clock").Clock): Object;
    /**
     * Count an instance as one with permissions on (see {@link AsyncContextManager#markScopeJob}): at its start with them
     * on, and when they are switched on later. Counted once; a later switch off does not count it down (a run's copy or a
     * later switch back may still need it, and the cost of leaving it counted is a slower path), only its shutdown does.
     * @param {string} instanceID - The instance.
     * @returns {void}
     * @internal
     */
    countPermissions(instanceID: string): void;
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
    public runInContext(instanceID: string, fn: Function, thisArg: any, args: any[], currentWrapper?: Object, rawErrors?: boolean, asHost?: boolean, ceiling?: object | null, resolved?: {
        store: object | null;
        identity: object;
    } | null, attribute?: boolean, madeCode?: boolean, ___follow?: boolean, load?: null, loading?: null): any;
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
    public captureFlow(): {
        store: object | undefined;
    };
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
    public runInFlow(flow: {
        store: object | undefined;
    }, fn: () => any): any;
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
    runAsIdentity(instanceID: string, identity: {
        currentWrapper: object;
        ceiling?: object | ReadonlyArray<object> | null;
        callerWrapper?: object | null;
        callerCeiling?: object | ReadonlyArray<object> | null;
    }, fn: () => any): any;
    /**
     * Run `fn` in a run's store: its `self`, context and run, with the identity of the code making the call (#1277). A
     * view of a run answers for that run, whichever run's code uses it, and the code it calls runs in the run's flow; what
     * the caller is allowed to do is still the caller's, so the caller's identity stays.
     *
     * @param {string} instanceID - Instance to run against.
     * @param {object} runStore - The run's store.
     * @param {function(): *} fn - What to run.
     * @param {function(): {wrapper: object, ceiling: object|null}|null} [told=null] - Which module's code the frames name,
     *   read before the run is entered and only outside any flow (#2565). It is kept on the run's store for the gates that
     *   ask who makes a call no call names, so through the view that code gets the answer it gets through the api. Null
     *   for the host's own code.
     * @returns {*} What `fn` returned.
     * @internal
     */
    runInRunStore(instanceID: string, runStore: object, fn: () => any, told?: () => {
        wrapper: object;
        ceiling: object | null;
    } | null): any;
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
    runUnattributed(instanceID: string, fn: () => any): any;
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
    runModuleLoad(loading: {
        instanceID: () => (string | null);
        wrapper: () => (object | null);
        record: () => (object | null);
    }, fn: () => any): any;
    /**
     * How many module-file loads are pending now. It exists so the suite can wait until several loads are pending
     * together without polling; nothing else reads it.
     * It is on an internal handler that no package export reaches, and leaf code is refused when it calls into it, which
     * is what keeps it private.
     * @returns {number} The count.
     * @internal
     */
    get pendingLoads(): number;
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
    whenPendingLoads(count: number): Promise<number>;
    /**
     * How many times {@link AsyncContextManager#loadPin} read the stack (see #stackReads). It exists so the suite can
     * check that the other-load gate holds; nothing else reads it.
     * It is on an internal handler that no package export reaches, and leaf code is refused when it calls into it, which
     * is what keeps it private.
     * @returns {number} The count.
     * @internal
     */
    get stackReads(): number;
    /**
     * How many jobs the load pin has made in a load other than the flow they were made in (see #pinnedJobs). It
     * exists so the suite can check the pin ran; nothing else reads it.
     * It is on an internal handler that no package export reaches, and leaf code is refused when it calls into it, which
     * is what keeps it private.
     * @returns {number} The count.
     * @internal
     */
    get pinnedJobs(): number;
    /**
     * The load pin (#2043): the store of the pending load whose evaluation is running in another load's flow now:
     * a file that waited on a module with a top-level `await` another file's load started is evaluated in that load's
     * flow, and what it makes there is its own load's. Read from the stack only while a load of the instance other than
     * the flow's own is pending, with permissions on and `caller.provenance` off.
     * @param {object} store - The store Node answers.
     * @returns {object|undefined} The pending load's store, or undefined.
     * @internal
     */
    loadPin(store: object): object | undefined;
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
    releaseModuleLoadStores(slothlet: object): void;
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
    releaseModuleLoadStoresFor(slothlet: object, generation: object): void;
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
    releaseHeldStore(store: object): void;
    /**
     * Hold a store recorded after the instance has shut down: the flow it belongs to — a `run()` / `scope()` or a
     * delivery that was open at the shutdown and still returns — was held at the shutdown, so no shutdown will
     * release this store; the flow's own end does (see {@link AsyncContextManager#releaseHeldStore}). The call's
     * stores made inside the flow copy its ID, so the store is held under the ID the flow ends under.
     * @param {object} store - The store an `import()` of the still-open flow started in.
     * @returns {void}
     * @internal
     */
    holdStoreOfEndedInstance(store: object): void;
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
    reattachReleasedStores(slothlet: object): void;
    /**
     * Whether no flow of an instance is active: no store at all, or another instance's. Code running then was started
     * by nothing slothlet entered, so only its frames can say whose it is.
     * @param {string} instanceID - The instance.
     * @returns {boolean} True when no store of the instance is active.
     * @internal
     */
    isAmbient(instanceID: string): boolean;
    /**
     * The instance whose flow is running: the one the active store belongs to (a call, a hook, a `run()` or `scope()`
     * callback, a file's load), or null when no store is active. Code of a file that carries no instance tag (a
     * CommonJS file two instances load) is that instance's while its flow runs.
     * @returns {string|null} The instance's id.
     * @internal
     * @example
     * contextManager.runningInstanceID(); // "slothlet_abc" inside one of its calls, null in the host's own flow
     */
    runningInstanceID(): string | null;
    /**
     * Run `fn` outside every instance (#597): no store is active while it runs, nor in what it schedules, so code an
     * instance that has shut down made reaches no instance's api and no module's identity.
     * @param {Function} fn - What to run.
     * @param {*} thisArg - `this` for it.
     * @param {Array} args - Its arguments.
     * @returns {*} What `fn` returned.
     * @internal
     */
    runDetached(fn: Function, thisArg: any, args: any[]): any;
    /**
     * Get current active context
     * @returns {Object} Current context store
     * @throws {SlothletError} If no active context
     * @public
     */
    public getContext(): Object;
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
    public tryGetContext(instanceID?: string): Object | undefined;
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
    public getCallerIdentity(instanceID?: string): {
        currentWrapper: object;
        callerWrapper: object;
        made: boolean;
    } | undefined;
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
    public snapshotFlow(instanceID: string): object | null;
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
    public runInSnapshotFlow(instanceID: string, captured: object, fn: Function): Promise<any>;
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
    runInSnapshotFlowSync(instanceID: string, captured: object, fn: () => any): any;
    /**
     * Cleanup instance context
     * @param {string} instanceID - Instance to cleanup
     * @param {{keepFlows?: boolean}} [options] - `keepFlows`: the instance comes back on the flows it has (a restart),
     *   so they stay its.
     * @public
     */
    public cleanup(instanceID: string, { keepFlows }?: {
        keepFlows?: boolean;
    }): void;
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
    public getInstanceDiagnostics(instanceID: string): {
        type: "async";
        running: boolean;
        at: number | null;
        context: object | null;
        self: string[];
        current: {
            context: object;
            nested: boolean;
        } | null;
    };
    #private;
}
export { guarded_asyncContextManager as asyncContextManager };
/**
 * Slothlet's `AsyncLocalStorage`, as {@link AsyncContextManager#als} hands it out: it takes and gives the stores
 * themselves, and holds a token for each in Node's storage (see {@link sealStore}). The Node storage carries the methods
 * taken as slothlet loaded as its own, so Node's code calling `this.getStore()` or `this.enterWith()` inside them runs
 * those, never what a module put on the prototype since.
 * @private
 */
declare class SealedStorage {
    /**
     * @returns {object|undefined} The active store.
     */
    getStore(): object | undefined;
    /**
     * Whether the store Node's storage answers now was written onto the running async resource by code (see
     * {@link MadeWith}) rather than copied there by Node as the resource was made, entered by a `run()` running now, or
     * put there by slothlet. Only while Node keeps a storage's value on async resources; never otherwise.
     * @returns {{made: object|undefined}|undefined} Undefined when what Node answers is genuine; otherwise the store the
     *   code really runs in: the store of the `run()` running now, or the store the resource was made in.
     */
    writtenOver(): {
        made: object | undefined;
    } | undefined;
    /**
     * The store the code running now really runs in: what Node's storage answers, or, where code wrote a store onto the
     * running resource, the one Node would have answered without it (see {@link SealedStorage#writtenOver}).
     * @returns {object|undefined} The store.
     */
    genuineStore(): object | undefined;
    /**
     * Stamp an async resource being made with the token Node copies onto it: the token of the store running where it is
     * made, as {@link SealedStorage#genuineStore} answers it (a token code wrote onto the resource making it is not copied
     * as genuine). Run from the job hook's `init`, while the code making the resource is the running one.
     * @param {object} resource - The resource being made.
     * @returns {void}
     */
    stamp(resource: object): void;
    /**
     * @param {*} store - The store.
     * @param {Function} fn - The callback.
     * @param {...*} args - Its arguments.
     * @returns {*} What it returned.
     */
    run(store: any, fn: Function, ...args: any[]): any;
    /**
     * The store the innermost `run()` running now entered, {@link NO_STORE} inside `exit()`, or undefined outside both.
     * @returns {object|undefined} The store.
     */
    entered(): object | undefined;
    /**
     * @param {*} store - The store.
     * @returns {void}
     */
    enterWith(store: any): void;
    /**
     * Enter a store for the rest of the code running now, as `enterWith()` does, and say how to take it back off the async
     * resource it was put on. While `AsyncContextFrame` is off Node keeps the store on the resource running now, which can
     * be one its owner runs again later (an `AsyncResource`, an interval's timer); with frames on, the scope Node opened
     * for the code ends where the code does, and nothing is left to take back.
     * @param {object} store - The store.
     * @returns {?function(): void} Puts back what the resource held, unless something has entered another store on
     *   it since; null when nothing has to.
     */
    enterAdopted(store: object): (() => void) | null;
    /**
     * @param {Function} fn - The callback.
     * @param {...*} args - Its arguments.
     * @returns {*} What it returned.
     */
    exit(fn: Function, ...args: any[]): any;
    /**
     * @returns {void}
     */
    disable(): void;
    #private;
}
/**
 * What {@link AsyncContextManager#als} answers before the manager has made its store: no store is active, a callback
 * run outside every store runs as it is, and running a store (`run`, `enterWith`) makes the real one first. Reading the
 * manager on the live runtime (the runtime dispatcher asks it whether a store is active) therefore makes no store: on
 * a Node whose `AsyncContextFrame` is off one that has run switches async hooks on for the whole process.
 * @private
 */
declare class DormantStore {
    /**
     * @param {AsyncContextManager} manager - The manager it stands in for.
     */
    constructor(manager: AsyncContextManager);
    manager: AsyncContextManager;
    /**
     * @returns {undefined} No store is active before one has been made.
     */
    getStore(): undefined;
    /**
     * @param {*} store - The store.
     * @param {Function} fn - The callback.
     * @param {...*} args - Its arguments.
     * @returns {*} What it returned.
     */
    run(store: any, fn: Function, ...args: any[]): any;
    /**
     * @param {*} store - The store.
     * @returns {void}
     */
    enterWith(store: any): void;
    /**
     * @param {Function} fn - The callback.
     * @param {...*} args - Its arguments.
     * @returns {*} What it returned: no store is active, so it runs as it is.
     */
    exit(fn: Function, ...args: any[]): any;
    /**
     * Nothing to switch off before a store has been made.
     * @returns {void}
     */
    disable(): void;
}
/** @type {typeof asyncContextManager} */
declare const guarded_asyncContextManager: typeof asyncContextManager;
/**
 * Singleton async context manager
 * @public
 */
declare const asyncContextManager: AsyncContextManager;
//# sourceMappingURL=context-async.d.mts.map