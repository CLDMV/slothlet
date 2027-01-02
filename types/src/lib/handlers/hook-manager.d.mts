/**
 * React to a thenable the way `await` does, for a thenable that may be hand-written.
 *
 * @param {object} thenable - A thenable that is not a native Promise.
 * @param {function(*): *} onFulfilled - Maps its value; a throw rejects the result.
 * @param {function(*): *} onRejected - Handles its rejection; returning recovers, a throw rejects the result.
 * @param {function(*): *} [then] - The thenable's `then`, read where the call's thenability was decided (#1341).
 *   Handed in by the apply trap, so a `then` getter runs once per await, as plain JS runs it; when omitted, the
 *   thenable's `then` is read here, as every caller without it always did.
 * @returns {object} What its `then` returned when that is a thenable (of its own kind, for one that returns its
 *   kind), otherwise a native Promise settled with the reactions' outcome.
 * @public
 *
 * @description
 * Its `then` is called once, with two functions, as `await` calls it — with the thenable as `this`, handed in or
 * read here. The first call of either settles it; a later call, or a throw from `then` after it, is ignored. A
 * throw from `then` before either is called is handled as a rejection. Neither function throws back into its
 * `then`: a hand-written `then` may call one later from its own code, such as a timer, where a throw would
 * surface as an uncaught exception. Each returns the reaction's value, or the rejected result when the reaction
 * threw, so a `then` that builds on the return value still sees the outcome.
 */
export function settleThenable(thenable: object, onFulfilled: (arg0: any) => any, onRejected: (arg0: any) => any, then?: (arg0: any) => any): object;
/**
 * Whether an object is shaped like a thenable, without reading its `then`: a `then` that is a getter runs
 * when it is read, and plain JS reads it at the `await`, so a leaf's result is classified without running
 * it (#1369). An own or inherited data `then` decides exactly; an accessor `then` might be one — the
 * deferred hand-out settles with the object itself when its `then` turns out not to be callable. A Proxy
 * is classified by what its descriptors answer, so one whose `get` alone makes a `then` appear is handed
 * back as it is, and the caller's `await` reads it there, as plain JS does.
 * @param {*} value - Any value.
 * @returns {boolean} True when the value may be a thenable.
 * @public
 */
export function isThenableShape(value: any): boolean;
/**
 * What a synchronous call hands back for a hand-written thenable its target returned (#1369): a view of the
 * thenable whose members are the thenable's own — its methods run on it, so private fields still resolve and
 * a method that returns it chains on the view — and whose `then` is the thenable's own, called on it with the
 * call's reactions put in front of the caller's callbacks. The view's `then` is built from the `then` each
 * read answers with, so a member the object changes after the hand-out is read live, and the reactions fire
 * once per hand-out: the first settlement runs them, and every later one settles with what the thenable's
 * own `then` gives, as plain JS's second `await` does.
 *
 * The view is a Proxy, so a `then` that is a getter is read when it is asked for — as plain JS reads `then`
 * at the `await`, and one job before it calls it. The view's `then` returns what the object's `then` returns,
 * as plain JS's `obj.then(cb)` does — a reaction's throw goes to the caller's rejection callback, and a `then`
 * that throws before it settles rejects the await, once. A `then` the object fixes after the hand-out (a
 * freeze, a read-only member) is answered by the one function the view built from it; one that is fixed
 * already cannot be deferred: `onUnviewable` is called and undefined returned, and the caller reacts to the
 * thenable as it is.
 *
 * @param {object} thenable - A thenable that is not a Promise of any kind.
 * @param {function(*): *} onFulfilled - The call's fulfilled reaction; its return settles the await, a throw
 *   rejects it. Runs once, at the first settlement.
 * @param {function(*): *} onRejected - The call's rejected reaction; its return recovers, a throw rejects.
 *   Runs once, at the first settlement.
 * @param {function(): void} onUnviewable - Called when the `then` is fixed already and no view is made.
 * @returns {object|undefined} The view, or undefined when `onUnviewable` was called.
 * @public
 */
export function deferThenableHandout(thenable: object, onFulfilled: (arg0: any) => any, onRejected: (arg0: any) => any, onUnviewable: () => void): object | undefined;
/**
 * Extract the original error from a SlothletError wrapper if present.
 * @param {*} error - What was thrown.
 * @returns {*} The SlothletError's cause, otherwise the value itself.
 * @public
 */
export function unwrapThrown(error: any): any;
/**
 * @typedef {object} FailureRecord
 * @property {function(): *} originalError - The unwrapped error.
 * @property {function(): *} stack - The unwrapped error's stack.
 * @property {function(*): string} typeOf - The class name of the error given (the thrown or the unwrapped one).
 * @private
 */
/**
 * A record of a failure that reads it only as the code that made it, and only when something asks (#599).
 *
 * Unwrapping an error reads its `name`, formatting its stack reads `name` and `message`, and the error hooks'
 * `class` reads `constructor` and the class's `name`. Each can be an accessor or a Proxy trap of the module that
 * threw it, so each is read through `runAs` — as that module — and at most once. Nothing is read until it is needed,
 * so a failure no hook looks at runs no more of the error's code than plain JavaScript would.
 *
 * @param {*} error - What was thrown or rejected with.
 * @param {function(Function, *): *} runAs - Runs a reader on a value as the code the failure belongs to.
 * @returns {FailureRecord} The record.
 * @public
 */
export function failureRecord(error: any, runAs: (arg0: Function, arg1: any) => any): FailureRecord;
/**
 * Remember whose code a failure is (see {@link failureRecord}). The first record kept for an error stands: the
 * innermost code it was thrown from.
 * @param {*} error - What was thrown or rejected with.
 * @param {FailureRecord} record - Its record.
 * @returns {FailureRecord} The record that stands for it.
 * @public
 */
export function rememberFailure(error: any, record: FailureRecord): FailureRecord;
/**
 * The record kept for a failure (see {@link rememberFailure}).
 * @param {*} error - The error, as thrown or unwrapped.
 * @returns {FailureRecord|undefined} Its record, or undefined when none was kept.
 * @public
 */
export function rememberedFailure(error: any): FailureRecord | undefined;
/**
 * Give an error hook's `source` a `stack` read from a failure's record on first access (#599), so the stack is formatted
 * only when a hook reads it, and then as the code the failure belongs to.
 * @param {object} fields - The source's other fields.
 * @param {FailureRecord} record - The failure's record.
 * @returns {object} The source.
 * @public
 */
export function failureSource(fields: object, record: FailureRecord): object;
/**
 * Whether error hooks have already run for an error.
 * @param {*} error - The error.
 * @returns {boolean} True when it was reported.
 * @public
 */
export function isHookProcessed(error: any): boolean;
export class HookManager extends ComponentBase {
    [x: number]: () => HookManager;
    /**
     * Property name for auto-discovery
     * @type {string}
     * @static
     */
    static slothletProperty: string;
    /**
     * Creates a new HookManager instance.
     * @param {object} slothlet - Parent slothlet instance
     */
    constructor(slothlet: object);
    enabled: boolean | undefined;
    defaultPattern: string | undefined;
    suppressErrors: boolean | undefined;
    pinEnforced: boolean | undefined;
    enabledPatterns: any;
    patternFilterActive: boolean | undefined;
    hooks: any;
    registrationOrder: number | undefined;
    reportedErrors: any;
    /**
     * Register a hook for API functions.
     *
     * @param {string} typePattern - Path pattern then hook type, `"pattern:type"` (e.g. `"math.*:before"`).
     * @param {function} handler - Hook handler function
     * @param {object} [options={}] - Hook options
     * @param {string} [options.id] - Unique identifier (auto-generated if not provided)
     * @param {string} [options.pattern] - Path pattern; overrides the pattern parsed from `typePattern` when supplied
     * @param {number} [options.priority=0] - Higher = earlier execution
     * @param {string} [options.subset=DEFAULT_HOOK_SUBSET] - Phase: "before", "primary", or "after" ({@link HOOK_SUBSETS})
     * @param {boolean} [options.pin=true] - Pin the registering module's caller
     *   identity onto the handler so its `self.*` calls and permission checks are
     *   attributed to the module that registered the hook, not the caller whose API
     *   call triggered it. On by default; pass `false` to opt out — the handler then
     *   runs un-pinned, with whatever async context is ambient when it fires (for a
     *   `before` hook, typically none, so a `self.*` call inside it has no context).
     *   The opt-out changes whose identity the handler's own calls carry, not what the
     *   payload hands it: a module's handler gets its registering module's views of the
     *   payload either way (#633). No effect when the hook is registered outside a
     *   module (no caller identity to capture) or when `handler` is already a
     *   `pin`-wrapped function.
     * @param {boolean} [options.async] - Declare the handler asynchronous when its async-ness cannot be detected (a plain function returning a Promise)
     * @param {object} [options.versioning] - Version dispatch for the hook's pattern.
     * @param {boolean} [options.versioning.enabled=false] - Resolve `pattern` (written against the logical path) through the instance's configured
     *   `versioning.dispatcher`, registering against the physical path of each selected version. The returned id is a group id that removes every version's hook.
     * @param {function(object, object): (string|string[]|null|undefined)} [options.versioning.dispatcher] - Per-registration dispatcher, `(allVersions, caller) => tag | tag[] | null`,
     *   overriding the instance's. Implies versioned registration. Returning nothing takes the default-version resolution a call would.
     * @returns {string} Hook ID
     * @public
     *
     * @example
     * hookManager.on("math.*:before", ({ args }) => {
     *   console.log("Args:", args);
     *   return args;
     * }, { priority: 100 });
     */
    public on(typePattern: string, handler: Function, options?: {
        id?: string | undefined;
        pattern?: string | undefined;
        priority?: number | undefined;
        subset?: string | undefined;
        pin?: boolean | undefined;
        async?: boolean | undefined;
        versioning?: {
            enabled?: boolean | undefined;
            dispatcher?: ((arg0: object, arg1: object) => (string | string[] | null | undefined)) | undefined;
        } | undefined;
    }): string;
    /**
     * Remove hooks matching filter criteria.
     *
     * @param {object} [filter={}] - Filter criteria
     * @param {string} [filter.id] - Remove hook by ID
     * @param {string} [filter.type] - Remove hooks by type
     * @param {string} [filter.pattern] - Remove hooks matching pattern
     * @returns {number} Number of hooks removed
     * @public
     */
    public remove(filter?: {
        id?: string | undefined;
        type?: string | undefined;
        pattern?: string | undefined;
    }): number;
    /**
     * Enable hooks matching filter criteria.
     *
     * @param {object|string} [filter={}] - Filter criteria (empty = enable all, string = pattern)
     * @param {string} [filter.id] - Enable hook by ID
     * @param {string} [filter.type] - Enable hooks by type
     * @param {string} [filter.pattern] - Enable hooks matching pattern
     * @returns {number} Number of hooks enabled
     * @public
     */
    public enable(filter?: object | string): number;
    /**
     * Disable hooks matching filter criteria.
     *
     * @param {object|string} [filter={}] - Filter criteria (empty = disable all, string = pattern)
     * @param {string} [filter.id] - Disable hook by ID
     * @param {string} [filter.type] - Disable hooks by type
     * @param {string} [filter.pattern] - Disable hooks matching pattern
     * @returns {number} Number of hooks disabled
     * @public
     */
    public disable(filter?: object | string): number;
    /**
     * Restrict hook execution to a path pattern at runtime (the global path filter).
     *
     * Distinct from {@link enable}/{@link disable}, which toggle the `enabled` flag of
     * individual registered hooks by their registration pattern. This narrows *which API
     * paths* the hook system applies to at all — the runtime counterpart of the `hook.pattern`
     * config. Once any pattern is enabled the filter is active, and a hook fires only when the
     * called path matches at least one enabled pattern. Adding `"**"` matches every path.
     *
     * @param {string} pattern - Glob path pattern to restrict execution to (e.g. "math.*").
     * @returns {number} The number of patterns now in the active filter.
     * @public
     *
     * @example
     * api.slothlet.hook.pattern.enable("database.*"); // only intercept database.* paths
     */
    public enablePattern(pattern: string): number;
    /**
     * Remove a path pattern from the runtime global path filter.
     *
     * When the last enabled pattern is removed the filter deactivates, so hooks once again
     * apply to every path (an unrestricted state, matching a `"**"` default).
     *
     * @param {string} pattern - The previously-enabled path pattern to remove.
     * @returns {number} The number of patterns remaining in the filter.
     * @public
     *
     * @example
     * api.slothlet.hook.pattern.disable("database.*"); // stop restricting to database.*
     */
    public disablePattern(pattern: string): number;
    /**
     * Reset the runtime global path filter back to the configured `hook.pattern` default.
     *
     * Clears any runtime {@link enablePattern}/{@link disablePattern} changes. If the configured
     * default is the catch-all `"**"` the filter ends up inactive (unrestricted); otherwise it is
     * re-seeded with the configured pattern.
     *
     * @returns {void}
     * @public
     */
    public resetPatternFilter(): void;
    /**
     * Set the pin-enforcement policy at runtime (backs `api.slothlet.hook.pin.enable`/`disable`).
     * When true (the default) module hooks are force-pinned to their owner; false permits a
     * per-registration `pin: false`. The public wrapper is host-only when permissions are
     * enabled — `slothlet.hook.pin.*` falls under the `slothlet.hook.**` deny baseline.
     *
     * @param {boolean} value - True to enforce pinning (force-pin module hooks), false to permit unpinned.
     * @returns {boolean} The policy value now in effect.
     * @public
     */
    public setPinEnforced(value: boolean): boolean;
    /**
     * List registered hooks matching filter criteria.
     *
     * @param {object|string} [filter={}] - Filter criteria (empty = list all), type string, or pattern string
     * @param {string} [filter.id] - List hook by ID
     * @param {string} [filter.type] - List hooks by type
     * @param {string} [filter.pattern] - List hooks matching pattern
     * @param {boolean} [filter.enabled] - Filter by enabled state
     * @returns {object} Object with registeredHooks array property
     * @public
     */
    public list(filter?: object | string): object;
    /**
     * Get hooks for a specific API path and type.
     * Used internally by UnifiedWrapper.
     *
     * @param {string} type - Hook type (before/after/always/error/around)
     * @param {string} apiPath - API path (e.g., "math.add")
     * @returns {Array<object>} Sorted array of matching hooks
     * @public
     */
    public getHooksForPath(type: string, apiPath: string): Array<object>;
    /**
     * Whether a hook of any type may run for a call of a path: one is registered and enabled for it. A hook is told who the
     * caller is, so a call it may fire for has to know. Answered from the registrations alone (not the fire-time permission
     * filter), kept per path until the registry changes.
     *
     * @param {string} path - API path about to be called.
     * @returns {boolean} True when a hook may run for the path.
     * @internal
     *
     * @example
     * hookManager.mayMatch("math.add"); // false with no hook registered
     */
    mayMatch(path: string): boolean;
    /**
     * Derive the dispatch strategy for a path from the current hook set.
     *
     * @param {string} path - API path about to be called
     * @returns {{asyncBefore: boolean, asyncAfter: boolean, asyncAround: boolean, hasAround: boolean}}
     *   Whether any matching transforming hook is asynchronous, and whether the path has around hooks.
     * @public
     *
     * @description
     * The strategy is a property of the CALL, derived per invocation from the registration state —
     * never baked onto the leaf, so removing an async hook returns the path to synchronous
     * dispatch. Only TRANSFORMING hooks (before/after/around) are consulted: `always` and `error` are
     * observers whose return values are never consumed, so they never force promotion. Cached per
     * path behind the registry epoch; the hot-path cost is one integer compare.
     */
    public getDispatchStrategy(path: string): {
        asyncBefore: boolean;
        asyncAfter: boolean;
        asyncAround: boolean;
        hasAround: boolean;
    };
    /**
     * Execute before hooks for an API path.
     *
     * @param {string} path - API path being called
     * @param {Array} args - Function arguments
     * @param {object} api - Bound API object
     * @param {object} ctx - User context object
     * @param {HookErrorSink} [errorSink] - Around-pipeline error sink. When given, a failing hook is
     *   reported to it and rethrown instead of running the error hooks and honouring suppressErrors.
     * @returns {object} Result object: { args, shortCircuit, value }
     * @public
     */
    public executeBeforeHooks(path: string, args: any[], api: object, ctx: object, errorSink?: HookErrorSink): object;
    /**
     * Execute after hooks for an API path.
     *
     * @param {string} path - API path being called
     * @param {*} result - Function return value
     * @param {Array} args - Original function arguments
     * @param {object} api - Bound API object
     * @param {object} ctx - User context object
     * @param {HookErrorSink} [errorSink] - Around-pipeline error sink. When given, a failing hook is
     *   reported to it and rethrown instead of running the error hooks and honouring suppressErrors.
     * @returns {HookExecutionResult} Object indicating if result was modified and the final result
     * @public
     */
    public executeAfterHooks(path: string, result: any, args: any[], api: object, ctx: object, errorSink?: HookErrorSink): HookExecutionResult;
    /**
     * Execute before hooks asynchronously — the promoted-pipeline twin of
     * {@link executeBeforeHooks}.
     *
     * @param {string} path - API path being called
     * @param {Array} args - Function arguments
     * @param {object} api - Bound API object
     * @param {object} ctx - User context object
     * @param {HookErrorSink} [errorSink] - Around-pipeline error sink. When given, a failing hook is
     *   reported to it and rethrown instead of running the error hooks and honouring suppressErrors.
     * @returns {Promise<object>} Result object: { args, shortCircuit, value }
     * @public
     *
     * @description
     * Same protocol and strict registration order as the sync variant, with one difference: a
     * handler's thenable return is AWAITED rather than refused — the caller of a promoted path
     * already receives a Promise, so awaiting the chain changes nothing observable. A synchronous
     * handler's return is used as-is (no microtask tick is inserted for it).
     */
    public executeBeforeHooksAsync(path: string, args: any[], api: object, ctx: object, errorSink?: HookErrorSink): Promise<object>;
    /**
     * Execute after hooks asynchronously — the promoted-pipeline twin of
     * {@link executeAfterHooks}.
     *
     * @param {string} path - API path being called
     * @param {*} result - Function return value (already settled)
     * @param {Array} args - Original function arguments
     * @param {object} api - Bound API object
     * @param {object} ctx - User context object
     * @param {HookErrorSink} [errorSink] - Around-pipeline error sink. When given, a failing hook is
     *   reported to it and rethrown instead of running the error hooks and honouring suppressErrors.
     * @returns {Promise<HookExecutionResult>} Object indicating if result was modified and the final result
     * @public
     *
     * @description
     * Same protocol and ordering as the sync variant; a thenable transform is awaited (that is the
     * cell this pipeline exists for) and a synchronous transform costs no microtask tick.
     */
    public executeAfterHooksAsync(path: string, result: any, args: any[], api: object, ctx: object, errorSink?: HookErrorSink): Promise<HookExecutionResult>;
    /**
     * Observe a non-native thenable a pipeline stage hands back: react to it as `await` does, and record any
     * rejection of it as that stage's.
     *
     * @param {object} thenable - The thenable, not a native Promise.
     * @param {function(*): *} onFulfilled - Maps its value; a throw rejects the result (it records its own failure).
     * @param {function(*): void} record - Records a rejection as this stage's.
     * @param {function(): void} onUnviewable - Called when the result's rejections cannot be recorded on their way out.
     * @param {function(*): *} [then] - The thenable's `then`, read where the call's result was checked (#1341);
     *   handed in by the hooked pipeline so the getter runs once. When omitted, the thenable's `then` is read here,
     *   as every caller without it always did.
     * @returns {object} The result, as {@link settleThenable} gives it, with its rejections recorded.
     * @public
     *
     * @description
     * {@link settleThenable} records what its rejection callback sees. Its `then` may also hand back something
     * that rejects without calling that callback: a native Promise (a `then` that takes only onFulfilled) has
     * its rejection recorded on the way out, and one of its own kind is handed on as a recording view (see
     * {@link HookManager#recordRejections}).
     */
    public observeThenable(thenable: object, onFulfilled: (arg0: any) => any, record: (arg0: any) => void, onUnviewable: () => void, then?: (arg0: any) => any): object;
    /**
     * Present a non-native thenable a pipeline stage hands back so that a rejection reaching whoever settles on
     * it is recorded as that stage's first.
     *
     * @param {object} thenable - The thenable, kept as is: its kind, prototype and methods.
     * @param {function(*): void} record - Records a rejection; called before the settling code's own callback.
     * @param {function(): void} onUnviewable - Called instead when no view can replace its `then`.
     * @returns {object} A view of the thenable whose `then` passes a recording rejection callback through, or the
     *   thenable itself when its own `then` cannot be replaced.
     * @public
     *
     * @description
     * A hand-written `then` can reject the thenable it returns without calling the rejection callback it was
     * given, so the stage that called it cannot see that rejection. Whoever later settles on the thenable — an
     * outer hook, the wrapper, the caller's `await` — calls its `then` once, as it would without slothlet; the
     * view adds the record to that call. Its other members are the thenable's own, methods bound to it (once
     * each, so a method read twice is the same function) so private fields still resolve. Built on
     * {@link thenableView}, the view maker {@link deferThenableHandout} shares.
     *
     * A Proxy must answer a read of a non-writable, non-configurable own property (a frozen object's) with its
     * own value. Such a member is handed out as it is; when it is `then`, no view is made at all, the thenable is
     * returned as it is, and `onUnviewable` lets the caller fall back to naming the stage for a rejection
     * nothing recorded.
     */
    public recordRejections(thenable: object, record: (arg0: any) => void, onUnviewable: () => void): object;
    /**
     * Run a call through its around hooks, highest priority outermost.
     *
     * @param {Array<object>} hooks - Around hooks for the path, in execution order (from {@link getHooksForPath}).
     * @param {string} path - API path being called
     * @param {Array} args - Arguments the caller passed
     * @param {object} api - Bound API object
     * @param {object} ctx - User context object
     * @param {AroundChainOptions} options - Pipeline wiring supplied by the wrapper.
     * @returns {*} The outermost around hook's return value — the call's result. A Promise when
     *   `options.isAsync` is set; on the synchronous pipeline, a thenable when a handler returned one
     *   after `next()` returned one.
     * @public
     *
     * @description
     * Each hook receives `next(args?)`, which runs the rest of the pipeline — the remaining around
     * hooks, then `options.core` (before hooks, the function, after hooks) — and returns its result or
     * throws its error. `next()` with no argument forwards the args the hook itself received. A hook
     * that never calls `next` short-circuits: whatever it returns is the result. `next` is single-use
     * per hook invocation; a second call throws `HOOK_AROUND_NEXT_CALLED_TWICE`.
     *
     * `next()` starts the rest of the pipeline synchronously in both modes, so a hook that wraps it in
     * an `AsyncLocalStorage.run()` (or any other synchronous scope) has that scope active while the
     * target runs — including after an `await` inside the target, since async context follows the
     * target's own continuation.
     *
     * In the synchronous pipeline a handler may return a thenable only when it called `next()` and
     * `next()` returned a thenable — the target's own Promise (a plain function returning one), or an
     * inner hook's. The caller receives a thenable then either way, so the handler may return that one,
     * one derived from it (`next().then(check)`) or any other thenable. A thenable is refused with
     * `HOOK_AROUND_RETURNED_PROMISE` (the handler was not detected as asynchronous and did not declare
     * `{ async: true }`) when it would introduce asynchrony into a synchronous call: a short-circuit, or
     * a thenable when `next()` returned a plain value. A rejection of a thenable other than `next()`'s own
     * that nothing reported yet — a throw from the handler's own continuation — is reported as this hook's
     * `around` failure. In the asynchronous pipeline thenables are awaited.
     *
     * Failures are reported to `options.errorSink` with an `around` source and rethrown; error hooks
     * and suppression are the caller's concern, since they observe only what escapes the whole chain.
     */
    public executeAroundChain(hooks: Array<object>, path: string, args: any[], api: object, ctx: object, options: AroundChainOptions): any;
    /**
     * Execute always hooks for an API path.
     *
     * @param {string} path - API path being called
     * @param {Array} args - Function arguments
     * @param {*} resultOrError - Function result or error
     * @param {boolean} hasError - Whether an error occurred
     * @param {Array<Error>} errors - Array of errors that occurred
     * @param {object} api - Bound API object
     * @param {object} ctx - User context object
     * @public
     */
    public executeAlwaysHooks(path: string, args: any[], resultOrError: any, hasError: boolean | undefined, errors: Array<Error> | undefined, api: object, ctx: object): void;
    /**
     * The record of a failure (#599): the one kept for it, or — for a failure no record was kept for, such as one a
     * hook's own code threw — a new one that reads it outside every instance, so code the error carries runs as no
     * module and never as whoever is calling.
     * @param {*} error - What was thrown or rejected with.
     * @returns {FailureRecord} Its record.
     * @public
     */
    public failureOf(error: any): FailureRecord;
    /**
     * Execute error hooks for an API path.
     *
     * @param {string} path - API path being called
     * @param {Error} error - The error that occurred
     * @param {object} source - Error origin: `type`, `subset`, `hook` (the hook id), `at` (a clock time) and `stack`
     * @param {Array} args - Function arguments
     * @param {object} api - Bound API object
     * @param {object} ctx - User context object
     * @public
     */
    public executeErrorHooks(path: string, error: Error, source: object, args: any[], api: object, ctx: object): void;
    /**
     * Get the pattern compilation function for diagnostic purposes.
     * Only exposed when diagnostics mode is enabled.
     *
     * @returns {function} The pattern compilation function
     * @internal
     */
    getCompilePatternForDiagnostics(): Function;
    /**
     * Export all registered hooks (including handler closures) so they can be
     * re-registered on a fresh HookManager instance after a full reload.
     *
     * @returns {Array<object>} Snapshot of all current hook registrations.
     * @public
     */
    public exportHooks(): Array<object>;
    /**
     * Re-register hooks exported by {@link exportHooks} into this (new) instance.
     * Called after a full `api.slothlet.reload()` to restore user-registered hooks.
     *
     * @param {Array<object>} registrations - Snapshot returned by exportHooks().
     * @returns {void}
     * @public
     */
    public importHooks(registrations: Array<object>): void;
    /**
     * Cleanup hook manager on shutdown.
     * @public
     */
    public shutdown(): Promise<void>;
    #private;
}
export type FailureRecord = {
    /**
     * - The unwrapped error.
     */
    originalError: () => any;
    /**
     * - The unwrapped error's stack.
     */
    stack: () => any;
    /**
     * - The class name of the error given (the thrown or the unwrapped one).
     */
    typeOf: (arg0: any) => string;
};
/**
 * Result returned by hook execution methods.
 */
export type HookExecutionResult = {
    /**
     * - Whether any hook modified the result value.
     */
    modified: boolean;
    /**
     * - The final (possibly hook-modified) return value.
     */
    result?: any;
};
/**
 * Receives a failure raised inside an around pipeline together with where it came from, so the
 * pipeline can report the right source once the error escapes the around chain.
 */
export type HookErrorSink = (error: any, source: object) => void;
/**
 * The innermost stage of an around pipeline: before hooks, the target function and after hooks.
 */
export type HookAroundCore = (args: any[]) => any;
/**
 * Runs a callback with the slothlet caller identity that was active when the call entered the
 * pipeline, so a pinned around hook's `next()` does not leak the hook owner's identity into the
 * target.
 */
export type HookFlowRunner = (fn: () => any) => any;
/**
 * Options for {@link HookManager#executeAroundChain}.
 */
export type AroundChainOptions = {
    /**
     * - Innermost stage invoked by the last around hook's `next()`.
     */
    core: HookAroundCore;
    /**
     * - Whether the call runs the asynchronous pipeline.
     */
    isAsync: boolean;
    /**
     * - The calling leaf (its path segments, module id, user metadata and version record), or null for an entry call.
     */
    caller: {
        path: string[];
        module: string | null;
        metadata: object;
        version: {
            tag: string;
            default: boolean;
            metadata: object;
        } | null;
    } | null;
    /**
     * - True when the call has no module caller.
     */
    entry: boolean;
    /**
     * - Records where each failure originated.
     */
    errorSink: HookErrorSink;
    /**
     * - Restores the call's own identity inside a pinned hook's `next()`.
     */
    runInCallerFlow: HookFlowRunner | null;
    /**
     * - Names the stage to report a rejection nothing recorded as: one
     * whose thenable could not be given a recording view (see {@link HookManager#observeThenable}). Called for each
     * such stage, inner first, so the last call names the outermost.
     */
    onUnobserved: (arg0: object) => void;
};
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=hook-manager.d.mts.map