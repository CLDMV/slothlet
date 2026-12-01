/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/promise-context.mjs
 *	@Date: 2026-10-09T18:00:00-07:00 (1791594000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:28:17-08:00 (1796110097)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Carries the registering module's caller identity across promise reactions.
 * @module @cldmv/slothlet/helpers/promise-context
 * @internal
 *
 * @description
 * `fetch(url).then((r) => self.cache.put(r))` is ordinary module code, and when nothing awaits the
 * chain the reaction runs after the call that registered it has returned. Under the async runtime
 * AsyncLocalStorage carries the store into the reaction. The live runtime keeps identity in a field
 * that unwinds with the call, so a reaction ran with whatever identity happened to be ambient — with
 * one other call suspended, that call's (#595).
 *
 * The patch pins both reaction callbacks of `Promise.prototype.then` to the caller active when the
 * reaction is registered, which is the only moment the information exists. `catch` and `finally`
 * register their reactions through `then` (the spec has them invoke the promise's own `then`), so they
 * are covered by the same patch. `await` is not affected: on a native promise it reacts through the
 * engine's internal operation, not through the `then` property, so an awaiting call keeps its own
 * identity the way it always has.
 *
 * Slothlet's own reactions that maintain identity bookkeeping (restoring the shared fields when a call
 * settles) must not run inside a pinned context, so they go through {@link nativeThen} instead.
 *
 * Like the other boundary patches this keeps cooperative code correctly attributed; it is not a
 * sandbox. See `docs/PERMISSIONS.md` on what the live runtime does and does not bound.
 */

import { pinManyForResult, pinManyToCurrentCaller } from "#helpers/caller-pinning";
import { inheritsFrom, util } from "#helpers/platform";
import { openLayer, closeLayer, holdsValue, markLayer } from "#helpers/boundary-patch-layers";
import {
	FunctionMethods,
	Objects,
	Processes,
	Promise,
	Promises,
	PrototypeFunctions,
	queueMicrotask,
	Reflect,
	Symbol,
	Symbols,
	TypeError,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods,
	listPush
} from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";

/**
 * Where a patched `then` keeps the function it replaced. Registered globally so a second copy of
 * slothlet in the same realm still finds the engine's own `then` underneath the first copy's patch.
 * @type {symbol}
 * @private
 */
const ORIGINAL_THEN = Symbols.for("slothlet.promise.originalThen");

/**
 * Follow patched `then` functions down to the one they replaced.
 * @param {Function} then - A `then` implementation.
 * @returns {Function} The innermost, unpatched implementation.
 * @private
 */
function runtime_unwrapThen(then) {
	let current = then;
	while (typeof current?.[ORIGINAL_THEN] === "function") current = current[ORIGINAL_THEN];
	return current;
}

/**
 * The engine's `Promise.prototype.then`, captured at load.
 * @type {Function}
 * @private
 */
const NATIVE_THEN = runtime_unwrapThen(PrototypeFunctions.Promise.then);

/**
 * Register reactions on a promise through a `then` of the engine's (or this copy's wrapper of it), and hand back a
 * promise of slothlet's own that settles as the one `then` returns would. The engine's `then` builds the promise it
 * returns from the receiver's `constructor` and that constructor's `Symbol.species`, both of which module code can
 * replace on `Promise.prototype` and `Promise`; the promise handed back here is made with the `Promise` taken at load
 * and settled by the reactions themselves, so what the caller receives and what it settles with are never steered by
 * them. A receiver of a `Promise` subclass gets a derived promise of that subclass, as the engine's `then` gives it, made
 * with the receiver's prototype and no code of the subclass run. The one `then` makes is left unused.
 * @param {Function} then - The `then` to call: the engine's, or this copy's wrapper of it.
 * @param {Promise<*>} promise - The receiver.
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction.
 * @param {function(Function[]): Function[]} [pin] - Pins the two reactions `then` is handed, when `then` does not.
 * @returns {Promise<*>} The derived promise.
 * @private
 */
function runtime_derive(then, promise, onFulfilled, onRejected, pin) {
	// Slothlet's own reaction: not one that makes the promise handled for whoever it came from (see runtime_sawReaction).
	OWN_REACTIONS++;
	try {
		return runtime_deriveOwn(then, promise, onFulfilled, onRejected, pin);
	} finally {
		OWN_REACTIONS--;
	}
}

/**
 * {@link runtime_derive}'s work, run while slothlet's own reactions are counted.
 * @param {Function} then - The `then` to call.
 * @param {Promise<*>} promise - The receiver.
 * @param {Function} [onFulfilled] - Fulfillment reaction.
 * @param {Function} [onRejected] - Rejection reaction.
 * @param {function(Function[]): Function[]} [pin] - Pins the two reactions.
 * @returns {Promise<*>} The derived promise.
 * @private
 */
function runtime_deriveOwn(then, promise, onFulfilled, onRejected, pin) {
	if (runtime_derivesPromise(promise)) {
		const reactions = pin ? pin([onFulfilled, onRejected]) : [onFulfilled, onRejected];
		return FunctionMethods.call(then, promise, reactions[0], reactions[1]);
	}
	let resolve;
	let reject;
	// The reactions run as jobs, never during `then`, so the promise they settle is made once `then` has accepted the
	// receiver (below).
	let fulfilled =
		typeof onFulfilled === "function"
			? (value) => {
					try {
						resolve(onFulfilled(value));
					} catch (error) {
						reject(error);
					}
				}
			: (value) => resolve(value);
	let rejected =
		typeof onRejected === "function"
			? (error) => {
					try {
						resolve(onRejected(error));
					} catch (thrown) {
						reject(thrown);
					}
				}
			: (error) => reject(error);
	if (pin) {
		const pinned = pin([fulfilled, rejected]);
		fulfilled = pinned[0];
		rejected = pinned[1];
	}
	// A receiver `then` refuses, or a species constructor that throws, throws here as `then` itself would.
	FunctionMethods.call(then, promise, fulfilled, rejected);
	const executor = (settleValue, settleError) => {
		resolve = settleValue;
		reject = settleError;
	};
	// `then` accepted the receiver, so it is a genuine promise and reading its prototype runs no trap. A promise of a
	// module's `Promise` subclass derives one of that subclass, as the engine's `then` would, made with the receiver's
	// own prototype: no `constructor`, `Symbol.species` or constructor body of the module's runs.
	const proto = Reflect.getPrototypeOf(promise);
	if (proto === Promise.prototype || proto === null) return new Promise(executor);
	DERIVED_TARGET.prototype = proto;
	try {
		return Reflect.construct(Promise, [executor], DERIVED_TARGET);
	} finally {
		DERIVED_TARGET.prototype = null;
	}
}

/**
 * Node's brand check of a promise, taken at load: false for a Proxy, whose traps it never runs.
 * @type {function(*): boolean}
 * @private
 */
const IS_PROMISE = util.types.isPromise;

/**
 * The getter `Promise[Symbol.species]` had at load.
 * @type {Function|undefined}
 * @private
 */
const SPECIES_GETTER = Reflect.getOwnPropertyDescriptor(Promise, Symbol.species)?.get;

/**
 * Whether the engine's `then` on `promise` makes a promise of the `Promise` taken at load and runs no code but the
 * engine's: a genuine promise of `Promise.prototype` with no `constructor` of its own, while `Promise.prototype.constructor`
 * and `Promise[Symbol.species]` are as they were at load. The promise `then` makes is then handed back as it is, as the
 * engine's `then` hands it back. Read through descriptors, so no getter or trap runs.
 * @param {*} promise - The receiver.
 * @returns {boolean} True when the engine's own promise can be handed back.
 * @private
 */
function runtime_derivesPromise(promise) {
	if (typeof IS_PROMISE !== "function" || !IS_PROMISE(promise)) return false;
	if (Reflect.getPrototypeOf(promise) !== Promise.prototype) return false;
	if (Reflect.getOwnPropertyDescriptor(promise, "constructor") !== undefined) return false;
	const constructor = Objects.getOwnPropertyDescriptor(Promise.prototype, "constructor");
	if (constructor === undefined || constructor.value !== Promise) return false;
	const species = Reflect.getOwnPropertyDescriptor(Promise, Symbol.species);
	return species !== undefined && species.get === SPECIES_GETTER;
}

/**
 * The `new.target` {@link runtime_derive} constructs a subclass's derived promise through, its `prototype` set to the
 * receiver's for that one construction.
 * @type {Function}
 * @private
 */
// Only ever a `new.target`: Reflect.construct reads its `prototype` and never calls it.
const DERIVED_TARGET = /* v8 ignore next */ function () {};

/*
 * Handled call promises (#745).
 *
 * In plain JavaScript the file that makes a promise, every caller it reaches and every layer in between hold one
 * promise: a handler any of them attaches makes it handled, and a rejection nobody handles is reported once. A call
 * through slothlet hands back promises of slothlet's own, derived from the file's (the context manager's, the hook
 * pipeline's, a run's, a crossing's). All the promises slothlet derives from one promise, directly or through each
 * other, are one class, which stands for the one promise plain JavaScript would have:
 *
 * - A reaction on any member that slothlet did not register itself (the file's `p.catch`, a caller's `q.then`, an
 *   `await` of either) makes the class handled.
 * - Of a class nobody handles, exactly one member is left to report its rejection: the reporter, the outermost promise
 *   the first call handed out. Every other member that rejects with the class's rejection gets a reaction of
 *   slothlet's own that does nothing, and so does the reporter once the class is handled.
 *
 * Reactions are told apart where they are registered: in Node by the engine's promise hook, which sees every reaction
 * (`then`, `await`, the combinators, adoption) of a promise of the language's own `Promise`; in a browser by the
 * `then` patch, which sees every reaction made through `then` (not `await`). A reaction slothlet registers itself is
 * registered while {@link OWN_REACTIONS} is raised. See docs/CONTEXT-PROPAGATION.md, "A call's promise".
 */

/**
 * How many of slothlet's own reactions are being registered right now. Raised only while a `then` registers, never
 * while a reaction runs, so module code running inside slothlet's reactions is still seen.
 * @type {number}
 * @private
 */
let OWN_REACTIONS = 0;

/**
 * A class whose constructor hands back the object it is given, so a subclass can put a private field on an object it did
 * not make.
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
 * The stamp on a promise something other than slothlet has reacted to, at some point. A private field: it adds no key,
 * runs no code of the promise's, and works on promises of another realm and on frozen ones.
 * @private
 */
class ForeignReaction extends Adopt {
	/** @type {boolean} */
	#seen = true;

	/**
	 * Whether a promise carries the stamp.
	 * @param {object} promise - The promise.
	 * @returns {boolean} True once something other than slothlet reacted to it.
	 */
	static seen(promise) {
		return #seen in promise;
	}

	/**
	 * Stamp a promise, once.
	 * @param {object} promise - The promise.
	 * @returns {void}
	 */
	static stamp(promise) {
		if (!(#seen in promise)) new ForeignReaction(promise);
	}
}

/**
 * A class member's state, kept on the promise in a private field.
 * @typedef {object} PromiseClassState
 * @property {PromiseClassRecord} record - The class.
 * @property {boolean} root - The promise the class was made for (the file's own).
 * @property {boolean} rejected - Whether slothlet saw it reject (members only).
 * @property {boolean} fromClass - Whether that rejection is the class's own, handed on (members only).
 * @property {*} classReason - The class's rejection as it reached a promise slothlet made with `async` code, to tell
 *   what it rejects with apart (see {@link rejectsWith}).
 * @private
 */

/**
 * A class of promises.
 * @typedef {object} PromiseClassRecord
 * @property {boolean} handled - Something other than slothlet reacted to a member. Never goes back.
 * @property {Promise<*>|null} reporter - The one member left to report, while the class is unhandled and unsettled.
 * @property {boolean} done - The root fulfilled: no member rejects with the class's rejection.
 * @property {PromiseClassRecord} [forward] - The class this one was merged into (see {@link runtime_join}).
 * @property {Array<{promise: Promise<*>, group: PassedOnGroup}>|null} [passedOn] - Promises handed to hooks in place of
 *   a member (see {@link passOn}), quieted when the class is handled, while it is unhandled and unsettled.
 * @private
 */

/**
 * The state of a class member, kept on the promise in a private field.
 * @private
 */
class PromiseClassMember extends Adopt {
	/** @type {PromiseClassState} */
	#state;

	/**
	 * @param {object} promise - The promise.
	 * @param {PromiseClassState} state - Its state.
	 */
	constructor(promise, state) {
		super(promise);
		this.#state = state;
	}

	/**
	 * A promise's state.
	 * @param {object} promise - The promise.
	 * @returns {PromiseClassState|undefined} Its state; undefined for a promise of no class.
	 */
	static of(promise) {
		return #state in promise ? promise.#state : undefined;
	}
}

/**
 * Slothlet's own views over a promise (a promoted call's guard, a crossing view), by the promise each is over, so the
 * class a view is handed around for is the promise's (see {@link markPromiseView}).
 * @type {WeakMap<object, Promise<*>>}
 * @private
 */
const PROMISE_VIEW_TARGETS = new WeakMap();

/**
 * Record that a Proxy of slothlet's own stands for a promise: deriving from the view joins the promise's class, and
 * slothlet's own adoption of the view is a reaction of slothlet's (see {@link nativeThen}).
 * @param {object} view - The Proxy.
 * @param {Promise<*>} target - The promise it is over.
 * @returns {object} The view.
 * @internal
 */
export function markPromiseView(view, target) {
	WeakMapMethods.set(PROMISE_VIEW_TARGETS, view, target);
	return view;
}

/**
 * The promise a value slothlet hands around stands for: a promise itself, or the promise one of slothlet's views is
 * over. Null for anything else (a hand-written thenable, a module's own Proxy).
 * @param {*} value - The value.
 * @returns {Promise<*>|null} The promise.
 * @private
 */
function runtime_classOf(value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return null;
	const target = WeakMapMethods.get(PROMISE_VIEW_TARGETS, value);
	if (target !== undefined) return target;
	return typeof IS_PROMISE === "function" && IS_PROMISE(value) ? value : null;
}

/**
 * Read a promise's class state without throwing (a stamp that cannot be put on or read back leaves the promise
 * classless: a spurious report, never a silenced one).
 * @param {object} promise - The promise.
 * @returns {PromiseClassState|undefined} Its state.
 * @private
 */
function runtime_stateOf(promise) {
	try {
		return PromiseClassMember.of(promise);
	} catch {
		/* v8 ignore next -- defensive: a promise is always an object, and reading a private field of one never throws */
		return undefined;
	}
}

/**
 * The class a member's state names, following merges (see {@link runtime_join}).
 * @param {PromiseClassState} state - The state.
 * @returns {PromiseClassRecord} The class.
 * @private
 */
function runtime_record(state) {
	let record = state.record;
	while (record.forward !== undefined) record = record.forward;
	state.record = record;
	return record;
}

/**
 * The class state of a promise, making the promise the root of a new class when it has none.
 * @param {Promise<*>} promise - The promise.
 * @returns {PromiseClassState|undefined} Its state; undefined when no stamp could be put on it.
 * @private
 */
function runtime_classStateOf(promise) {
	let state = runtime_stateOf(promise);
	if (state !== undefined) return state;
	let handled;
	try {
		handled = ForeignReaction.seen(promise);
	} catch {
		/* v8 ignore next -- defensive: see runtime_stateOf */
		handled = false;
	}
	state = {
		record: { handled, reporter: null, done: false },
		root: true,
		rejected: false,
		fromClass: false,
		classReason: undefined
	};
	try {
		new PromiseClassMember(promise, state);
	} catch {
		/* v8 ignore next 2 -- defensive: an engine that refuses a private field on a non-extensible object */
		return undefined;
	}
	return state;
}

/**
 * Make `member` a promise of `source`'s class, settling as `source` does. The reporter's role moves to it when
 * `source` held it (`source` now carries slothlet's reaction, so it can no longer report), or when nothing holds it
 * yet; otherwise it is one more member, which never reports.
 * @param {Promise<*>} source - A promise, or one of slothlet's views over one.
 * @param {Promise<*>} member - The promise slothlet hands on.
 * @returns {PromiseClassState|undefined} The member's state; undefined when either is not a promise that can be
 *   stamped.
 * @private
 */
function runtime_join(source, member) {
	const from = runtime_classOf(source);
	if (from === null || member === null || typeof member !== "object") return undefined;
	const existing = runtime_stateOf(member);
	if (existing !== undefined && !existing.root) return existing;
	const sourceState = runtime_classStateOf(from);
	if (sourceState === undefined) return existing;
	const record = runtime_record(sourceState);
	// Slothlet derived from the promise before it knew where it comes from (a caller's view of a hook pipeline's promise,
	// made while the pipeline still waits for the call): the promise and what was derived from it join the source's class.
	if (existing !== undefined) {
		const own = runtime_record(existing);
		if (own === record) return existing;
		own.forward = record;
		existing.root = false;
		if (!record.handled && !record.done && (record.reporter === null || record.reporter === from)) record.reporter = own.reporter ?? member;
		const moved = own.passedOn;
		own.passedOn = null;
		if (moved) for (let i = 0; i < moved.length; i++) runtime_passOnTo(record, moved[i]);
		if (own.handled) runtime_classHandled(record, null);
		return existing;
	}
	const state = { record, root: false, rejected: false, fromClass: false, classReason: undefined };
	try {
		new PromiseClassMember(member, state);
	} catch {
		/* v8 ignore next 2 -- defensive: see runtime_classStateOf */
		return undefined;
	}
	if (!record.handled && !record.done && (record.reporter === null || record.reporter === from)) record.reporter = member;
	// A caller that reacted to the member before slothlet joined it (a lazy call's promise, handed out before the call
	// reached the leaf) handled the class.
	let foreign;
	try {
		foreign = ForeignReaction.seen(member);
	} catch {
		/* v8 ignore next -- defensive: see runtime_stateOf */
		foreign = false;
	}
	if (foreign) runtime_classHandled(record, member);
	return state;
}

/**
 * Attach slothlet's own reaction that does nothing to a member, so its rejection is not reported again.
 * @param {Promise<*>} member - The member.
 * @returns {void}
 * @private
 */
function runtime_quiet(member) {
	try {
		runtime_derive(NATIVE_THEN, member, undefined, NOOP_REACTION);
	} catch {
		// A member whose subclass refuses a reaction (a throwing species constructor) reports as it did.
	}
}

/**
 * The reaction {@link runtime_quiet} attaches.
 * @returns {void}
 * @private
 */
function NOOP_REACTION() {}

/**
 * A class became handled: a reaction other than slothlet's was registered on `parent`, one of its members. The reporter
 * (unless it is `parent`, which now has that reaction) gets slothlet's no-op reaction if it has already rejected with
 * the class's rejection, from a microtask of its own (never inside the engine's promise hook, where a subclass's code
 * could run): still before the host is told of unhandled rejections, and, for a reporter already reported, at the point
 * plain JavaScript fires `rejectionHandled`. A reporter that rejects later is quieted then (see {@link runtime_memberRejects}).
 * @param {PromiseClassRecord} record - The class.
 * @param {Promise<*>} parent - The member reacted to.
 * @returns {void}
 * @private
 */
function runtime_classHandled(record, parent) {
	if (record.handled) return;
	record.handled = true;
	const reporter = record.reporter;
	record.reporter = null;
	const passed = record.passedOn;
	record.passedOn = null;
	if (passed) queueMicrotask(() => runtime_quietPassedOn(passed));
	if (reporter === null || reporter === parent) return;
	const state = runtime_stateOf(reporter);
	if (state !== undefined && state.rejected && state.fromClass) queueMicrotask(() => runtime_quiet(reporter));
}

/**
 * A reaction other than one of slothlet's own was registered on `promise`: stamp it, and when it is a class member,
 * the class is handled. Run by the engine's promise hook and by the `then` patch; never throws.
 * @param {*} promise - The promise reacted to.
 * @returns {void}
 * @private
 */
function runtime_sawReaction(promise) {
	if (promise === null || (typeof promise !== "object" && typeof promise !== "function")) return;
	try {
		ForeignReaction.stamp(promise);
		const state = PromiseClassMember.of(promise);
		if (state !== undefined) runtime_classHandled(runtime_record(state), promise);
	} catch {
		// A promise no stamp can be put on stays unhandled: a spurious report, never a silenced one.
	}
}

/**
 * A member is about to reject. With the class's rejection, it is quieted unless it is the reporter of a class nobody
 * handled; with a rejection of its own (an after hook that threw), it reports as any promise does.
 * @param {Promise<*>} member - The member.
 * @param {boolean} fromClass - Whether it rejects with the class's rejection.
 * @returns {void}
 * @private
 */
function runtime_memberRejects(member, fromClass) {
	const state = runtime_stateOf(member);
	if (state === undefined || state.root) return;
	state.rejected = true;
	state.fromClass = fromClass;
	if (!fromClass) return;
	const record = runtime_record(state);
	if (record.handled || record.reporter !== member) runtime_quiet(member);
}

/**
 * Whether a rejection slothlet saw on `source` is its class's own: the root's rejection, or a member's that handed the
 * class's rejection on.
 * @param {*} source - The promise (or view) that rejected.
 * @param {*} reason - What it rejected with.
 * @returns {boolean} True for the class's rejection.
 * @private
 */
function runtime_rejectedFromClass(source, reason) {
	const from = runtime_classOf(source);
	const state = from === null ? undefined : runtime_stateOf(from);
	if (state === undefined) return false;
	if (state.root) return true;
	if (state.rejected) return state.fromClass;
	return state.classReason !== undefined && Objects.is(state.classReason.reason, reason);
}

/**
 * `source` fulfilled: when it is a class's root, the class is done, and its reporter is let go.
 * @param {*} source - The promise (or view) that fulfilled.
 * @returns {void}
 * @private
 */
function runtime_sourceFulfilled(source) {
	const from = runtime_classOf(source);
	const state = from === null ? undefined : runtime_stateOf(from);
	if (state === undefined || !state.root) return;
	const record = runtime_record(state);
	record.done = true;
	record.reporter = null;
	record.passedOn = null;
}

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
export function ownDerive(source, onFulfilled, onRejected, derive = nativeThen) {
	let member = null;
	const fulfilled = (value) => {
		runtime_sourceFulfilled(source);
		return typeof onFulfilled === "function" ? onFulfilled(value) : value;
	};
	const rejected = (reason) => {
		const fromClass = runtime_rejectedFromClass(source, reason);
		if (typeof onRejected !== "function") {
			if (member !== null) runtime_memberRejects(member, fromClass);
			throw reason;
		}
		try {
			return onRejected(reason);
		} catch (error) {
			// What the reaction throws in place of the class's rejection (a crossed copy of it, the same error after the
			// error hooks ran) hands that rejection on.
			if (member !== null) runtime_memberRejects(member, fromClass);
			throw error;
		}
	};
	OWN_REACTIONS++;
	try {
		member = derive(source, fulfilled, rejected);
	} finally {
		OWN_REACTIONS--;
	}
	if (typeof IS_PROMISE === "function" && IS_PROMISE(member)) runtime_join(source, member);
	return member;
}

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
export function handOn(source, outerOf, resolve, reject) {
	if (runtime_classOf(source) === null) {
		resolve(source);
		return;
	}
	const join = () => {
		const outer = outerOf();
		return outer === undefined ? undefined : runtime_join(source, outer);
	};
	join();
	try {
		runtime_derive(
			NATIVE_THEN,
			runtime_adoptable(source),
			(value) => {
				runtime_sourceFulfilled(source);
				resolve(value);
			},
			(reason) => {
				const fromClass = runtime_rejectedFromClass(source, reason);
				const outer = outerOf();
				if (outer !== undefined && join() !== undefined) runtime_memberRejects(outer, fromClass);
				reject(reason);
			}
		);
	} catch {
		// Not a promise after all (an object only tagged "Promise", which the browser's tag check cannot tell apart).
		resolve(source);
	}
}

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
export function handBack(source, outerOf) {
	if (runtime_classOf(source) === null) return source;
	const join = () => {
		const outer = outerOf();
		return outer === undefined ? undefined : runtime_join(source, outer);
	};
	join();
	try {
		return runtime_derive(
			NATIVE_THEN,
			runtime_adoptable(source),
			(value) => {
				runtime_sourceFulfilled(source);
				return value;
			},
			(reason) => {
				const fromClass = runtime_rejectedFromClass(source, reason);
				const outer = outerOf();
				if (outer !== undefined && join() !== undefined) runtime_memberRejects(outer, fromClass);
				throw reason;
			}
		);
	} catch {
		/* v8 ignore next 2 -- defensive: runtime_classOf found a promise, which the engine's then always takes */
		return source;
	}
}

/**
 * Join a promise slothlet made with `async` code of its own (a hook pipeline) to the class of a call's promise it
 * awaits, and hand back what to `await` in its place: a promise slothlet derives as its own reaction, so the `await`
 * reacts to a promise of slothlet's only. The `async` code tells {@link rejectsWith} what it rejects with.
 * @param {*} source - The call's result. Anything but a promise or one of slothlet's views over one is handed back as
 *   it is, to be awaited as before.
 * @param {Promise<*>|undefined} outer - The promise the `async` code makes, or undefined while not yet known.
 * @returns {*} What to await.
 * @internal
 * @example
 * settled = await ownAwaitable(raw, cell.outer);
 */
export function ownAwaitable(source, outer) {
	if (runtime_classOf(source) === null) return source;
	const state = outer === undefined ? undefined : runtime_join(source, outer);
	try {
		return runtime_derive(
			NATIVE_THEN,
			runtime_adoptable(source),
			(value) => {
				runtime_sourceFulfilled(source);
				return value;
			},
			(reason) => {
				if (state !== undefined && runtime_rejectedFromClass(source, reason)) state.classReason = { reason };
				throw reason;
			}
		);
	} catch {
		/* v8 ignore next 2 -- defensive: runtime_classOf found a promise, which the engine's then always takes */
		return source;
	}
}

/**
 * A promise slothlet made with `async` code of its own, joined by {@link ownAwaitable}, is about to reject with
 * `error`: quieted when that is the class's rejection the `await` gave it (unless it is the reporter of a class nobody
 * handled), reported as any promise when it is a failure of its own.
 * @param {Promise<*>|undefined} outer - The promise.
 * @param {*} error - What it rejects with.
 * @returns {void}
 * @internal
 */
export function rejectsWith(outer, error) {
	if (outer === undefined) return;
	const state = runtime_stateOf(outer);
	if (state === undefined || state.root) return;
	runtime_memberRejects(outer, state.classReason !== undefined && Objects.is(state.classReason.reason, error));
}

/*
 * Promises handed to hooks in place of a call's promise (#745).
 *
 * An around hook's `next()` hands it a promise standing for the call's own: in plain JavaScript it would be the file's
 * promise itself. On the asynchronous pipeline it is a promise of slothlet's `async` code, made before the call has
 * returned its promise, so it cannot be a member when it is handed out. What the hook does with it is the hook's own
 * code, and a reaction of the hook's to it does not make the class handled (a hook that awaits it and lets the
 * rejection through hands the rejection on to the caller, who then holds the call's promise). The promise follows the
 * class the other way: while nobody has handled the class it reports as any promise does when the hook drops it, and
 * once the class is handled it is quieted, so a hook that drops it reports only what plain JavaScript reports for the
 * file's promise dropped there.
 */

/**
 * The promises handed to hooks for one call, and the call's promise once it is known.
 * @typedef {object} PassedOnGroup
 * @property {PromiseClassRecord|null} record - The class of the call's promise, once linked.
 * @property {boolean} linked - Whether {@link linkPassedOn} ran.
 * @property {{reason: *}|undefined} reason - The class's rejection as it reached slothlet's code, once it did.
 * @property {Array<Promise<*>>} pending - Promises handed out before the group was linked.
 * @private
 */

/**
 * The group a promise handed to a hook belongs to.
 * @type {WeakMap<Promise<*>, PassedOnGroup>}
 * @private
 */
const PASSED_ON = new WeakMap();

/**
 * A new group for one call's promises handed to hooks.
 * @returns {PassedOnGroup} The group.
 * @internal
 */
export function passedOnGroup() {
	return { record: null, linked: false, reason: undefined, pending: [] };
}

/**
 * Record a promise handed to a hook in place of the call's promise (what `next()` returns).
 * @param {PassedOnGroup} group - The call's group.
 * @param {*} promise - What was handed out; anything but a promise is left alone.
 * @returns {void}
 * @internal
 */
export function passOn(group, promise) {
	if (typeof IS_PROMISE !== "function" || !IS_PROMISE(promise)) return;
	WeakMapMethods.set(PASSED_ON, promise, group);
	if (!group.linked) {
		listPush(group.pending, promise);
		return;
	}
	if (group.record !== null) runtime_passOnTo(runtime_followRecord(group.record), { promise, group });
}

/**
 * The call's promise is known: the promises its hooks were handed follow its class.
 * @param {PassedOnGroup} group - The call's group.
 * @param {*} source - The call's result.
 * @returns {void}
 * @internal
 */
export function linkPassedOn(group, source) {
	if (group.linked) return;
	group.linked = true;
	const from = runtime_classOf(source);
	const state = from === null ? undefined : runtime_classStateOf(from);
	const pending = group.pending;
	group.pending = [];
	if (state === undefined) return;
	group.record = runtime_record(state);
	for (let i = 0; i < pending.length; i++) runtime_passOnTo(group.record, { promise: pending[i], group });
}

/**
 * The call's promise rejected, and slothlet's code is about to hand that rejection on: the promises its hooks were
 * handed that reject with it reject with the class's rejection.
 * @param {PassedOnGroup} group - The call's group.
 * @param {*} reason - The rejection.
 * @returns {void}
 * @internal
 */
export function passedOnRejects(group, reason) {
	if (group.reason === undefined) group.reason = { reason };
}

/**
 * A promise handed to a hook derived from `source` (a hook handler's view of what `next()` returned), as one of
 * slothlet's own reactions. It takes `source`'s place: a member's role in its class (see {@link ownDerive}), or a place
 * in the group of the promises handed to hooks. Anything else is derived as one of slothlet's own reactions and quieted:
 * it reports nothing `source` would not.
 * @param {*} source - The promise (a promise of the engine's own, or one inheriting from it).
 * @param {Function} onFulfilled - Fulfillment reaction.
 * @returns {Promise<*>} The derived promise.
 * @internal
 * @example
 * const view = derivePassedOn(value, (settled) => toView(settled));
 */
export function derivePassedOn(source, onFulfilled) {
	// Through the promise's own `then`, read once, as before: only now as one of slothlet's own reactions.
	const then = source.then;
	const derive = (promise, fulfilled, rejected) => ownReaction(then, promise, fulfilled, rejected);
	const from = runtime_classOf(source);
	const state = from === null ? undefined : runtime_stateOf(from);
	if (state !== undefined) return ownDerive(source, onFulfilled, undefined, derive);
	const group = WeakMapMethods.get(PASSED_ON, source);
	const derived = derive(source, onFulfilled);
	if (group !== undefined) passOn(group, derived);
	else runtime_quiet(derived);
	return derived;
}

/**
 * The class a record was merged into, if it was.
 * @param {PromiseClassRecord} record - The record.
 * @returns {PromiseClassRecord} The class.
 * @private
 */
function runtime_followRecord(record) {
	while (record.forward !== undefined) record = record.forward;
	return record;
}

/**
 * Put a promise handed to a hook under its class: nothing once the class fulfilled, quieted once it is handled,
 * otherwise kept to be quieted when it is.
 * @param {PromiseClassRecord} record - The class.
 * @param {{promise: Promise<*>, group: PassedOnGroup}} entry - The promise and its group.
 * @returns {void}
 * @private
 */
function runtime_passOnTo(record, entry) {
	if (record.done) return;
	if (record.handled) {
		runtime_quietPassedOn([entry]);
		return;
	}
	if (record.passedOn == null) record.passedOn = [];
	listPush(record.passedOn, entry);
}

/**
 * Quiet promises handed to hooks: slothlet's own reaction takes the class's rejection. Any other rejection (a hook's own
 * failure, a promise only derived from the call's) is left as it was: handed on to a promise that reports it once when
 * nothing else reacted to the promise, as it would have reported.
 * @param {Array<{promise: Promise<*>, group: PassedOnGroup}>} entries - The promises.
 * @returns {void}
 * @private
 */
function runtime_quietPassedOn(entries) {
	for (let i = 0; i < entries.length; i++) {
		const { promise, group } = entries[i];
		try {
			runtime_derive(NATIVE_THEN, promise, undefined, (reason) => {
				if (group.reason !== undefined && Objects.is(group.reason.reason, reason)) return;
				let reacted;
				try {
					reacted = ForeignReaction.seen(promise);
				} catch {
					/* v8 ignore next -- defensive: see runtime_stateOf */
					reacted = false;
				}
				if (!reacted) throw reason;
			});
		} catch {
			/* v8 ignore next -- defensive: a promise handed to a hook is always one of the engine's own */
		}
	}
}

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
export function ownReaction(then, promise, onFulfilled, onRejected) {
	OWN_REACTIONS++;
	try {
		return FunctionMethods.call(then, promise, onFulfilled, onRejected);
	} finally {
		OWN_REACTIONS--;
	}
}

/**
 * A promise slothlet can react to with the engine's `then` as its own: the value itself, or, for one of slothlet's
 * views, a promise adopting it through the view's own `then`, called now as slothlet's reaction (a job of the
 * engine's would read as the caller's).
 * @param {*} value - A promise or one of slothlet's views over one.
 * @returns {Promise<*>} The promise.
 * @private
 */
function runtime_adoptable(value) {
	if (typeof IS_PROMISE === "function" && IS_PROMISE(value)) return value;
	if (!WeakMapMethods.has(PROMISE_VIEW_TARGETS, value)) return value;
	let settle;
	let fail;
	const adopted = new Promise((resolve, reject) => {
		settle = resolve;
		fail = reject;
	});
	OWN_REACTIONS++;
	try {
		value.then(settle, fail);
	} catch (error) {
		fail(error);
	} finally {
		OWN_REACTIONS--;
	}
	return adopted;
}

/**
 * The engine's promise hooks, captured at load where the platform has them (Node).
 * @type {{createHook: Function}|null}
 * @private
 */
const ENGINE_PROMISE_HOOKS = (() => {
	try {
		const hooks = Processes.getBuiltinModule?.("node:v8")?.promiseHooks;
		const createHook = hooks?.createHook;
		return typeof createHook === "function" ? { createHook: (callbacks) => FunctionMethods.call(createHook, hooks, callbacks) } : null;
	} catch {
		/* v8 ignore next 2 -- a platform without the builtin (a browser) has no hook; the then patch tells reactions there */
		return null;
	}
})();

/**
 * How many instances hold the reaction hook, and what stops it while one does.
 * @type {{holders: number, stop: Function|null}}
 * @private
 */
const reactionHook = { holders: 0, stop: null };

/**
 * Count an instance, installing the engine's promise hook that tells reactions apart for the first. Installed before
 * any of the instance's files is evaluated, so a handler a file attaches at its top level is seen. Where the engine has
 * no promise hook (a browser) the `then` patch tells reactions instead.
 * @returns {void}
 * @private
 */
function holdHandledPromises() {
	reactionHook.holders++;
	if (reactionHook.stop !== null || ENGINE_PROMISE_HOOKS === null) return;
	try {
		reactionHook.stop = ENGINE_PROMISE_HOOKS.createHook({
			init(promise, parent) {
				// Not a reaction (a promise made by `new Promise`, `async` code, a combinator), or one of slothlet's own.
				if (parent === undefined || OWN_REACTIONS !== 0) return;
				runtime_sawReaction(parent);
			}
		});
	} catch {
		/* v8 ignore next 2 -- defensive: Node's createHook does not throw for a valid set of callbacks */
		reactionHook.stop = null;
	}
}

/**
 * Release an instance's share of the reaction hook, stopping it with the last.
 * @returns {void}
 * @private
 */
function releaseHandledPromises() {
	if (reactionHook.holders === 0) return;
	reactionHook.holders--;
	if (reactionHook.holders !== 0 || reactionHook.stop === null) return;
	const stop = reactionHook.stop;
	reactionHook.stop = null;
	stop();
}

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
export function nativeThen(promise, onFulfilled, onRejected) {
	try {
		return runtime_derive(NATIVE_THEN, promise, onFulfilled, onRejected);
	} catch (error) {
		// A Proxy around a promise (a wrapped return value) passes `instanceof Promise` but has no
		// promise internals, so the engine's `then` refuses it as a receiver. Adopt it into a genuine
		// promise — which reads its `then` through the proxy — and react to that one instead. Anything
		// else the engine refused is not a promise (a plain object only tagged "Promise", which the
		// browser's tag check cannot tell apart), so the refusal stands and the caller keeps the value.
		if (!inheritsFrom(error, TypeError) || !inheritsFrom(promise, Promise)) throw error;
		// One of slothlet's own views is adopted through its `then`, called now as slothlet's own reaction; a job of the
		// engine's would read as a handler of whoever holds the promise under it (see runtime_adoptable).
		const adopted = WeakMapMethods.has(PROMISE_VIEW_TARGETS, promise) ? runtime_adoptable(promise) : Promises.resolve(promise);
		return runtime_derive(NATIVE_THEN, adopted, onFulfilled, onRejected);
	}
}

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
export function pinnedThen(promise, onFulfilled, onRejected) {
	return runtime_derive(installed === null ? NATIVE_THEN : installed.wrapper, promise, onFulfilled, onRejected);
}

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
export function pinnedResultThen(promise, onFulfilled, onRejected) {
	// Disabled under another copy's wrapper, the wrapper passes reactions through unpinned: so does pinnedThen.
	if (installed === null || !installed.layer.active) return pinnedThen(promise, onFulfilled, onRejected);
	return runtime_derive(installed.original, promise, onFulfilled, onRejected, (reactions) => pinManyForResult(promise, reactions));
}

/**
 * The `then` wrappers this copy installed, so a `then` read off a promise can be told to be the engine's own under
 * the patch rather than code of a module's.
 * @type {WeakSet<Function>}
 * @private
 */
const THEN_WRAPPERS = new WeakSet();

/**
 * The engine's `Promise.prototype.then` a function stands for: the engine's itself, or a wrapper of this copy's
 * installed over it (see {@link enablePromisePatching}). Anything else, a module's own `then` among them, is null.
 * @param {*} fn - A function read as a promise's `then`.
 * @returns {Function|null} The engine's `then`, or null.
 * @internal
 * @example
 * engineThenOf(Promise.prototype.then) === engineThenOf(Promise.resolve().then); // true
 */
export function engineThenOf(fn) {
	if (fn === NATIVE_THEN) return NATIVE_THEN;
	return WeakSetMethods.has(THEN_WRAPPERS, fn) ? NATIVE_THEN : null;
}

/**
 * The patch currently installed, with what {@link disablePromisePatching} needs to restore.
 * @type {{layer: {active: boolean, below: PropertyDescriptor}, wrapper: Function}|null}
 * @private
 */
let installed = null;

/**
 * Identify a `then` descriptor's layer by its function.
 * @param {PropertyDescriptor|undefined} descriptor - A `then` descriptor.
 * @returns {*} Its value.
 * @private
 */
const runtime_descriptorValue = (descriptor) => descriptor?.value;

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
function enablePromisePatching() {
	if (installed) return;
	const descriptor = Objects.getOwnPropertyDescriptor(Promise.prototype, "then");
	// A host that froze or replaced `then` with something exotic keeps it as it is: this patch is
	// best-effort like the others, not a requirement.
	if (!descriptor || typeof descriptor.value !== "function" || !descriptor.configurable) return;
	// Shared with any other copy of slothlet in the realm: wraps what is live, looking through a copy's
	// wrapper that has been disabled but could not be removed.
	const layer = openLayer(descriptor, runtime_descriptorValue);
	const original = layer.below.value;

	// Method syntax gives the wrapper the name `then` and no `prototype`, like the built-in.
	const wrapper = {
		then(onFulfilled, onRejected) {
			// Disabled while another copy's wrapper sat on top of this one: a plain pass-through.
			if (OWN_REACTIONS === 0) runtime_sawReaction(this);
			if (!layer.active) return FunctionMethods.call(original, this, onFulfilled, onRejected);
			// Both reactions were registered by the same caller: resolved once for the pair.
			const unpacked1 = pinManyToCurrentCaller([onFulfilled, onRejected]),
				fulfilled = unpacked1[0],
				rejected = unpacked1[1];
			return FunctionMethods.call(original, this, fulfilled, rejected);
		}
	}.then;
	Objects.defineProperty(wrapper, ORIGINAL_THEN, { __proto__: null, value: original });
	WeakSetMethods.add(THEN_WRAPPERS, wrapper);
	markLayer(wrapper, layer);

	Objects.defineProperty(Promise.prototype, "then", { __proto__: null, ...descriptor, value: wrapper });
	installed = { layer, wrapper, original };
}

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
function disablePromisePatching() {
	if (!installed) return;
	const restore = closeLayer(installed.layer, runtime_descriptorValue);
	if (holdsValue(Promise.prototype, "then", installed.wrapper)) Objects.defineProperty(Promise.prototype, "then", restore);
	installed = null;
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["slothlet"])) throw ownBindingsRefusal("lib/helpers/promise-context", import.meta.url);
	return { disablePromisePatching, enablePromisePatching, holdHandledPromises, releaseHandledPromises };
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
/** @type {typeof enablePromisePatching} */
const guarded_enablePromisePatching = guardInternal(enablePromisePatching, "enablePromisePatching", import.meta.url);
/** @type {typeof disablePromisePatching} */
const guarded_disablePromisePatching = guardInternal(disablePromisePatching, "disablePromisePatching", import.meta.url);
export { guarded_enablePromisePatching as enablePromisePatching, guarded_disablePromisePatching as disablePromisePatching };
