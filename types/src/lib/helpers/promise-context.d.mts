/**
 * Record that a Proxy of slothlet's own stands for a promise: deriving from the view joins the promise's class, and
 * slothlet's own adoption of the view is a reaction of slothlet's (see {@link nativeThen}).
 * @param {object} view - The Proxy.
 * @param {Promise<*>} target - The promise it is over.
 * @returns {object} The view.
 * @internal
 */
export function markPromiseView(view: object, target: Promise<any>): object;
/**
 * Derive the promise slothlet hands on to a caller from a call's promise (or a member of its class), as one of slothlet's
 * own reactions, and make it a member of that promise's class.
 * @param {*} source - The promise, or one of slothlet's views over one.
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction; rethrows when absent.
 * @param {function(*, Function, Function): Promise<*>} [derive=nativeThen] - Registers the reactions and returns the
 *   derived promise: {@link nativeThen}, {@link pinnedThen}, {@link pinnedResultThen}, or a call of a subclass
 *   promise's own `then`.
 * @returns {Promise<*>} The derived promise, a member of the class.
 * @internal
 * @example
 * const handed = ownDerive(result, (value) => attributed(value));
 */
export function ownDerive(source: any, onFulfilled?: Function, onRejected?: Function, derive?: (arg0: any, arg1: Function, arg2: Function) => Promise<any>): Promise<any>;
/**
 * Hand a call's promise (or a member of its class) on into a promise slothlet made another way and already handed out
 * (`new Promise(…)` an executor resolves with the call's result): one of slothlet's own reactions settles it, where
 * `resolve(source)` would have the engine react in a job of its own, which reads as a handler of the caller's.
 * `outer` is joined to the class lazily, when it is known.
 * @param {*} source - The call's result: a promise, one of slothlet's views over one, or anything else (resolved as
 *   it is).
 * @param {function(): (Promise<*>|undefined)} outerOf - Gives the promise `resolve` and `reject` settle.
 * @param {Function} resolve - Settles it.
 * @param {Function} reject - Rejects it.
 * @returns {void}
 * @internal
 * @example
 * handOn(runInContext(…), () => cell.outer, resolve, reject);
 */
export function handOn(source: any, outerOf: () => (Promise<any> | undefined), resolve: Function, reject: Function): void;
/**
 * What `async` code of slothlet's own returns in place of a call's promise (`return handBack(result, …)` for
 * `return result`): a promise slothlet derives as its own reaction, so the engine adopts a promise of slothlet's only.
 * The `async` code's own promise, `outerOf()`, is joined to the call's class (lazily, once it is known), and, when the
 * call's promise rejects with the class's rejection, quieted before it rejects with it unless it is the class's
 * reporter.
 * @param {*} source - The call's result. Anything but a promise or one of slothlet's views over one is handed back as
 *   it is.
 * @param {function(): (Promise<*>|undefined)} outerOf - Gives the `async` code's own promise.
 * @returns {*} What to return.
 * @internal
 * @example
 * return handBack(contextManager.runInContext(…), () => cell.outer);
 */
export function handBack(source: any, outerOf: () => (Promise<any> | undefined)): any;
/**
 * Join a promise slothlet made with `async` code of its own (a hook pipeline) to the class of a promise it awaits (the
 * call's, or what an around hook returned), and hand back what to `await` in its place: a promise slothlet derives as
 * its own reaction, so the `await` reacts to a promise of slothlet's only. The `async` code tells {@link rejectsWith}
 * what it rejects with.
 * @param {*} source - The promise awaited. Anything but a promise or one of slothlet's views over one is handed back as
 *   it is, to be awaited as before.
 * @param {Promise<*>|undefined|function(): (Promise<*>|undefined)} outer - The promise the `async` code makes, or a
 *   function giving it once it is known (the `async` code awaits before its caller has its promise); joined as soon as
 *   it is known, and at the latest when `source` rejects.
 * @param {function(*): *} [then] - The source's `then`, read where the call's result was checked (#1341). For a
 *   thenable that is not a promise, the settle goes through it here instead of the `await` reading it again; when
 *   omitted, a non-promise source is handed back to be awaited as before.
 * @returns {*} What to await.
 * @internal
 * @example
 * settled = await ownAwaitable(raw, () => cell.outer);
 */
export function ownAwaitable(source: any, outer: Promise<any> | undefined | (() => (Promise<any> | undefined)), then?: (arg0: any) => any): any;
/**
 * Whether a value is a promise of a call's, or one of slothlet's views over one: the class {@link runtime_classOf}
 * knows marks it, and it is what the boxed reaction to a deferred call's result reacts to (see {@link ownBoxed}).
 * @param {*} value - The value.
 * @returns {boolean} Whether it is such a promise.
 * @internal
 */
export function isCallPromise(value: any): boolean;
/**
 * {@link ownAwaitable} for code that settles another promise with the value itself: the derived promise fulfils with
 * the value boxed, so it is resolved with an object of slothlet's own and the value's `then` is not read for it. The
 * derived promise is not joined to the class, so a reaction to it does not handle the class — the reason
 * {@link ownAwaitable} exists (#745); the caller rejects its own promise with the error instead (see
 * {@link rejectsWith}).
 * @param {*} source - The call's promise (or one of slothlet's views over one): {@link isCallPromise} holds for it.
 * @param {Promise<*>|undefined|function(): (Promise<*>|undefined)} outer - As for {@link ownAwaitable}.
 * @returns {Promise<{value: *}>} What to react to.
 * @internal
 */
export function ownBoxed(source: any, outer: Promise<any> | undefined | (() => (Promise<any> | undefined))): Promise<{
    value: any;
}>;
/**
 * Make a promise slothlet made stand for another: `member` joins the class of `source` (made a class of its own when it
 * has none), as {@link ownAwaitable} joins it once it knows `member`. For `async` code of slothlet's whose own promise
 * is known only once the code has started awaiting `source`.
 * @param {*} source - A promise, or one of slothlet's views over one; anything else is left alone.
 * @param {*} member - The promise that stands for it.
 * @returns {void}
 * @internal
 * @example
 * joinClass(cell.source, promise);
 */
export function joinClass(source: any, member: any): void;
/**
 * A member {@link joinClass} joined to `source`'s class rejects with what `source` rejected with: quieted when the
 * class is handled or another member of it is the reporter, left to report when it is the reporter of a class nobody
 * handled, and reported as any promise when the rejection is its own. Told by whoever settles the member with
 * `source`'s settlement through the member's own `reject` — told before it rejects, so a member the class holds quiet
 * never reports (see {@link runtime_memberRejects}).
 * @param {*} source - The promise (or one of slothlet's views over one) whose class the member joined.
 * @param {Promise<*>} member - The member.
 * @param {*} reason - What it rejects with.
 * @returns {void}
 * @internal
 * @example
 * joinedRejects(cell.outer, queued, reason);
 */
export function joinedRejects(source: any, member: Promise<any>, reason: any): void;
/**
 * A promise slothlet made with `async` code of its own, joined by {@link ownAwaitable}, is about to reject with
 * `error`: quieted when that is the class's rejection the `await` gave it (unless it is the reporter of a class nobody
 * handled), reported as any promise when it is a failure of its own.
 * @param {Promise<*>|undefined} outer - The promise.
 * @param {*} error - What it rejects with.
 * @returns {void}
 * @internal
 */
export function rejectsWith(outer: Promise<any> | undefined, error: any): void;
/**
 * Register reactions on a promise as one of slothlet's own, with any `then` (the engine's captured one, a reader of a
 * slot): the engine is told the reaction is slothlet's, so it does not make the promise handled for whoever it came
 * from.
 * @param {Function} then - The `then` to call.
 * @param {*} promise - Its receiver.
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction.
 * @returns {*} What `then` returns.
 * @internal
 */
export function ownReaction(then: Function, promise: any, onFulfilled?: Function, onRejected?: Function): any;
/**
 * Subscribe reactions on a promise of slothlet's own through the engine's `then` as it was when slothlet loaded
 * (see {@link NATIVE_THEN}), applied directly on the receiver.
 *
 * Never the registration patch (see {@link enablePromisePatching}): a `then` or `catch` read off `Promise.prototype`
 * finds the wrapper while it is installed, and the framework's own reactions would be pinned as a caller's
 * registration — refused when #1175 cannot say whose they are (see `pinManyFor` in `handlers/context-live`). For the
 * framework's own subscriptions on its materialize and load promises, and their suppression catches. Captured before
 * any patch installs, so it works with the patch off or not yet installed too. Unlike {@link nativeThen} the promise
 * handed back is the one the engine's `then` returns, not one of slothlet's own.
 *
 * @param {Promise<*>} promise - A promise of the engine's own (a materialize or load promise), not a thenable of a module's.
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction.
 * @returns {Promise<*>} What the engine's `then` returns.
 * @internal
 * @example
 * ownThen(valueWrapper.___materialize(), undefined, () => {});
 */
export function ownThen(promise: Promise<any>, onFulfilled?: Function, onRejected?: Function): Promise<any>;
/**
 * Register reactions on a promise without pinning them to the current caller.
 *
 * For framework reactions that restore or inspect identity state themselves. A pinned reaction runs
 * inside a re-entered context, which would put back the state it was trying to change.
 *
 * @param {Promise<*>} promise - A promise, or a Proxy around one.
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction.
 * @returns {Promise<*>} The derived promise, as `then` returns it, made by slothlet (see {@link runtime_derive}).
 * @internal
 */
export function nativeThen(promise: Promise<any>, onFulfilled?: Function, onRejected?: Function): Promise<any>;
/**
 * Register reactions on a promise of the engine's own as its `then` would while this copy's patch is installed: through
 * this copy's wrapper, which pins them to the current caller (see {@link enablePromisePatching}), or the engine's `then`
 * when no patch is installed. Neither is read off the promise or `Promise.prototype`, so a `then` module code put there
 * is never called, and the promise handed back is slothlet's own, so a `constructor` or `Symbol.species` module code
 * put on `Promise.prototype` or `Promise` does not decide what it is or what it settles with (see {@link runtime_derive}).
 *
 * @param {Promise<*>} promise - A promise of the engine's own (not a Proxy).
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction.
 * @returns {Promise<*>} The derived promise.
 * @internal
 * @example
 * pinnedThen(promise, (value) => value, (error) => { throw error; });
 */
export function pinnedThen(promise: Promise<any>, onFulfilled?: Function, onRejected?: Function): Promise<any>;
/**
 * Register reactions on the promise a call returned, as {@link pinnedThen} does, pinned to who made the call rather
 * than to whoever the stack says is registering them: the runtime that ran the call already knows its caller (see
 * `pinManyForResult` in `helpers/caller-pinning`). A promise the runtime does not know is pinned as `pinnedThen` pins.
 *
 * @param {Promise<*>} promise - The promise a call returned, of the engine's own (not a Proxy).
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction.
 * @returns {Promise<*>} The derived promise.
 * @internal
 * @example
 * pinnedResultThen(result, (value) => value, (error) => { throw error; });
 */
export function pinnedResultThen(promise: Promise<any>, onFulfilled?: Function, onRejected?: Function): Promise<any>;
/**
 * The engine's `Promise.prototype.then` a function stands for: the engine's itself, or a wrapper of this copy's
 * installed over it (see {@link enablePromisePatching}). Anything else, a module's own `then` among them, is null.
 * @param {*} fn - A function read as a promise's `then`.
 * @returns {Function|null} The engine's `then`, or null.
 * @internal
 * @example
 * engineThenOf(Promise.prototype.then) === engineThenOf(Promise.resolve().then); // true
 */
export function engineThenOf(fn: any): Function | null;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/**
 * What a derive fulfils with when its settlement hand settled the call's queued promise instead (see
 * {@link ownBoxed}): the engine resolves the derive's promise with the symbol, and a symbol is not a thenable, so
 * resolving it reads no `then` of the call's value (#1254). The waiting layer's boxed reaction sees it and leaves the
 * queued promise the derive settled.
 * @type {symbol}
 */
export const SINK_SETTLED: symbol;
/**
 * A class member's state, kept on the promise in a private field.
 */
export type PromiseClassState = {
    /**
     * - The class.
     */
    record: PromiseClassRecord;
    /**
     * - The promise the class was made for (the file's own).
     */
    root: boolean;
    /**
     * - Whether slothlet saw it reject (members only).
     */
    rejected: boolean;
    /**
     * - Whether that rejection is the class's own, handed on (members only).
     */
    fromClass: boolean;
    /**
     * - The class's rejection as it reached a promise slothlet made with `async` code, to tell
     * what it rejects with apart (see {@link rejectsWith}).
     */
    classReason: any;
};
/**
 * A class of promises.
 */
export type PromiseClassRecord = {
    /**
     * - Something other than slothlet reacted to a member. Never goes back.
     */
    handled: boolean;
    /**
     * - The one member left to report, while the class is unhandled and unsettled.
     */
    reporter: Promise<any> | null;
    /**
     * - The root fulfilled: no member rejects with the class's rejection.
     */
    done: boolean;
    /**
     * - The class this one was merged into (see {@link runtime_join}).
     */
    forward?: PromiseClassRecord | undefined;
};
/** @type {typeof enablePromisePatching} */
declare const guarded_enablePromisePatching: typeof enablePromisePatching;
/** @type {typeof disablePromisePatching} */
declare const guarded_disablePromisePatching: typeof disablePromisePatching;
/**
 * Pin promise reactions to the module that registers them.
 *
 * Called once globally when the first instance is created; later calls are ignored, matching the other
 * boundary patches. Costs one check per registration when no runtime registered a pinning strategy —
 * the reactions are handed straight through.
 *
 * @returns {void}
 * @public
 */
declare function enablePromisePatching(): void;
/**
 * Restore the original `Promise.prototype.then`.
 *
 * Restores it only when the wrapper installed here is still in place, so anything that replaced it
 * afterwards keeps ownership of its own restore. Otherwise the wrapper is left where it is, passing
 * through. A restore puts back what is underneath every such wrapper, so copies of slothlet that
 * unpatch out of order still end with the engine's `then` installed.
 *
 * @returns {void}
 * @public
 */
declare function disablePromisePatching(): void;
export { guarded_enablePromisePatching as enablePromisePatching, guarded_disablePromisePatching as disablePromisePatching };
//# sourceMappingURL=promise-context.d.mts.map