/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/hook-manager.mjs
 *	@Date: 2026-01-29T22:04:09-08:00 (1769753049)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T10:30:19-08:00 (1798223419)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Hook manager for intercepting API function calls
 * @module @cldmv/slothlet/handlers/hook-manager
 * @internal
 */

import { segmentsOf } from "#helpers/segments";
import { joinClass, ownAwaitable, ownDerive, ownReaction, ownThen, rejectsWith } from "#helpers/promise-context";
import { util, inheritsFrom } from "#helpers/platform";
import { ComponentBase } from "#factories/component-base";
import { compilePattern, unsafeSegmentOf } from "#helpers/pattern-matcher";
import { translate } from "#i18n";
import { normalizeHookConfig } from "#helpers/config";
import { FORK, afterCurrentWork, writeTarget } from "#helpers/flow-stores";
import { internals as unifiedWrapperInternals } from "#handlers/unified-wrapper";
import { identityCeilings } from "#handlers/trusted-root";
import { internals as frameworkInternalsInternals } from "#handlers/framework-internals";
import {
	appendList,
	ArrayMethods,
	Arrays,
	Boolean,
	filterList,
	FunctionMethods,
	listPush,
	listSplice,
	Map,
	mapEntriesToArray,
	mapFrom,
	mapList,
	MapMethods,
	mapValues,
	mapValuesToArray,
	NativeProxy,
	Objects,
	Promise,
	Reflect,
	RegExpMethods,
	Set,
	setFrom,
	SetMethods,
	setToArray,
	setValues,
	String,
	StringMethods,
	Symbol,
	WeakMap,
	WeakMapMethods,
	WeakSet,
	WeakSetMethods
} from "#helpers/intrinsics";
import { internals as callerPinningInternals } from "#helpers/caller-pinning";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const { selfHookHandler } = unifiedWrapperInternals("lib/handlers/hook-manager");
const { markCallerLocked, isCallerLocked } = callerPinningInternals("lib/handlers/hook-manager");
const { markFrameworkInternal, markSlothletProxy } = frameworkInternalsInternals("lib/handlers/hook-manager");

/**
 * The ordered hook execution subsets. `#validSubsets`, the default-subset fallback, and every
 * subset-iteration loop in this file all derive from this one constant — previously each was an
 * independently hand-typed `["before", "primary", "after"]` (or bare `"primary"`) literal.
 * @type {ReadonlyArray<"before"|"primary"|"after">}
 */
const HOOK_SUBSETS = Objects.freeze(["before", "primary", "after"]);

/** The subset a hook runs under when it doesn't specify one explicitly. */
const DEFAULT_HOOK_SUBSET = "primary";

/**
 * Result returned by hook execution methods.
 * @typedef {Object} HookExecutionResult
 * @property {boolean} modified - Whether any hook modified the result value.
 * @property {*} [result] - The final (possibly hook-modified) return value.
 */

/**
 * Receives a failure raised inside an around pipeline together with where it came from, so the
 * pipeline can report the right source once the error escapes the around chain.
 * @callback HookErrorSink
 * @param {*} error - The thrown value.
 * @param {object} source - Error origin details (`type`, `subset`, `hook`, `at`, `stack`).
 * @returns {void}
 */

/**
 * The innermost stage of an around pipeline: before hooks, the target function and after hooks.
 * @callback HookAroundCore
 * @param {Array} args - Arguments the innermost around hook forwarded through `next()`.
 * @returns {*} The call's result (a Promise in the asynchronous pipeline).
 */

/**
 * Runs a callback with the slothlet caller identity that was active when the call entered the
 * pipeline, so a pinned around hook's `next()` does not leak the hook owner's identity into the
 * target.
 * @callback HookFlowRunner
 * @param {function(): *} fn - Callback to run.
 * @returns {*} The callback's return value.
 */

/**
 * Options for {@link HookManager#executeAroundChain}.
 * @typedef {Object} AroundChainOptions
 * @property {HookAroundCore} core - Innermost stage invoked by the last around hook's `next()`.
 * @property {boolean} isAsync - Whether the call runs the asynchronous pipeline.
 * @property {{path: string[], module: string|null, metadata: object, version: {tag: string, default: boolean, metadata: object}|null}|null} caller - The calling leaf (its path segments, module id, user metadata and version record), or null for an entry call.
 * @property {boolean} entry - True when the call has no module caller.
 * @property {HookErrorSink} errorSink - Records where each failure originated.
 * @property {HookFlowRunner|null} runInCallerFlow - Restores the call's own identity inside a pinned hook's `next()`.
 * @property {function(object): void} onUnobserved - Names the stage to report a rejection nothing recorded as: one
 *   whose thenable could not be given a recording view (see {@link HookManager#observeThenable}). Called for each
 *   such stage, inner first, so the last call names the outermost.
 */

/**
 * Whether a value is a thenable: an object or function with a callable `then`.
 * @param {*} value - Any value.
 * @returns {boolean} True for a thenable.
 * @private
 */
const isThenable = (value) =>
	Boolean(value) && (typeof value === "object" || typeof value === "function") && typeof value.then === "function";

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
export function settleThenable(thenable, onFulfilled, onRejected, then) {
	let settled = false;
	let settle;
	const adopted = new Promise((resolve, reject) => (settle = { resolve, reject }));
	// Handled up front: it can reject before anything that is handed it attaches a handler. ownThen, not the
	// patch: this reaction only suppresses that early rejection — no user code, no self/context/caller read;
	// a hook's body runs later, under its own entry.
	ownThen(adopted, undefined, () => {});
	// slothlet's own promise: handed back to a `then` that reads what its callbacks return, it is the promise itself,
	// never a second promise made for whoever wrote that `then`, whose rejection nothing would handle.
	markFrameworkInternal(adopted);
	const react = (reaction, input) => {
		if (settled) return adopted;
		settled = true;
		try {
			const output = reaction(input);
			settle.resolve(output);
			return output;
		} catch (error) {
			settle.reject(error);
			return adopted;
		}
	};
	let observed;
	try {
		// The handed-in `then` is the one the thenability check read (#1341): calling it here keeps the read count at
		// plain JS's one per await. Without one, the thenable's `then` is read here, as always.
		observed = FunctionMethods.call(
			then ?? thenable.then,
			thenable,
			(value) => react(onFulfilled, value),
			(error) => react(onRejected, error)
		);
	} catch (error) {
		react(onRejected, error);
		return adopted;
	}
	return isThenable(observed) ? observed : adopted;
}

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
export function isThenableShape(value) {
	if (value === null || typeof value !== "object") return false;
	for (let at = value; at !== null && at !== undefined; at = Reflect.getPrototypeOf(at)) {
		const descriptor = Reflect.getOwnPropertyDescriptor(at, "then");
		if (descriptor === undefined) continue;
		if ("value" in descriptor) return typeof descriptor.value === "function";
		return true;
	}
	return false;
}

/**
 * The view a pipeline hands back for a thenable whose settlement a stage acts on: the thenable itself, with
 * its methods run on it (a method that returns it chains on the view, as plain JS chains on the object),
 * and its `then` answered by what `onThen` builds from the `then` the read ran — the hook that runs at
 * whoever settles on it.
 *
 * The view's Proxy target is a stand-in, not the thenable, so the engine's invariant for a fixed property (a read of
 * a non-writable, non-configurable own property must answer its value) binds the stand-in and never the object's
 * `then`. Every trap answers from the thenable. What the thenable fixes — a freeze, a seal, a read-only member, a
 * closed object — is mirrored onto the stand-in as it is met, and a key the thenable deletes afterwards leaves the
 * stand-in when the view is next asked about its keys, so the view reports the thenable's integrity and its keys.
 * The view's `then` is one function for each `then` the object answers with: two reads answer the same function.
 *
 * A caller that wants no view of a thenable whose `then` is already fixed passes `onUnviewable`: it is called and
 * undefined returned, and the caller falls back to reacting to the thenable as it is.
 * @param {object} thenable - The thenable, kept as is: its kind, prototype and members.
 * @param {function(): void|undefined} onUnviewable - Called instead when `then` is already fixed; absent, a view is made.
 * @param {function(*, object, boolean): *} onThen - Builds what a read of `then` answers with, from the
 *   `then` the read answered with — or, when the read threw, from the error it threw — the thenable, and
 *   whether the read threw.
 * @param {function(function, object, string|symbol, object): function} [onMember] - Builds what a read of a
 *   function member answers with, from the member, the thenable, its name and the view; absent, the member
 *   is bound to the thenable, once each, so a method read twice is the same function.
 * @param {(function(): void)|null} [onRead] - Called at each read of a `then` that is a function, before the read answers.
 * @returns {object|undefined} The view, or undefined when `onUnviewable` was called.
 * @private
 */
function thenableView(thenable, onUnviewable, onThen, onMember, onRead = null) {
	const descriptor = Reflect.getOwnPropertyDescriptor(thenable, "then");
	if (
		onUnviewable !== undefined &&
		descriptor !== undefined &&
		!descriptor.configurable &&
		(!("value" in descriptor) || !descriptor.writable)
	) {
		onUnviewable();
		return undefined;
	}
	const bound = new Map();
	const memberOf =
		onMember ??
		((value, target, key) => {
			if (!MapMethods.has(bound, key)) MapMethods.set(bound, key, FunctionMethods.bind(value, target));
			return MapMethods.get(bound, key);
		});
	// The view's `then` is built once for each `then` function the object answers with, and kept by this view only:
	// what it is built from is the same on every read, and who awaits is worked out when it is called. A `then` that
	// is not callable, and a read of `then` that threw, are answered anew at each read.
	const thens = new WeakMap();
	const thenOf = (value) => {
		if (typeof value !== "function") return onThen(value, thenable, false);
		if (!WeakMapMethods.has(thens, value)) WeakMapMethods.set(thens, value, onThen(value, thenable, false));
		return WeakMapMethods.get(thens, value);
	};
	const stand = Arrays.isArray(thenable) ? [] : {};
	// `util.inspect` looks past a Proxy at its target, so the stand-in answers with the thenable's own output.
	Reflect.setPrototypeOf(stand, {
		__proto__: null,
		[util.inspect.custom]: (___depth, options, inspect) => inspect(thenable, options)
	});
	const frozenData = (own) => own !== undefined && !own.configurable && "value" in own && !own.writable;
	// Mirrors one own property of the thenable onto the stand-in when the thenable fixes it (or, with `all`, whatever
	// it holds), and answers the thenable's own descriptor. A fixed `then` is held as the function built from it.
	const mirror = (key, all) => {
		const own = Reflect.getOwnPropertyDescriptor(thenable, key);
		if (own === undefined || (own.configurable && !all)) return own;
		const held = Reflect.getOwnPropertyDescriptor(stand, key);
		if (held !== undefined && held.configurable === own.configurable && held.writable === own.writable) return own;
		const copy = Objects.assign({ __proto__: null }, own);
		if (key === "then" && frozenData(own) && typeof own.value === "function") copy.value = thenOf(own.value);
		Reflect.defineProperty(stand, key, copy);
		return own;
	};
	// A closed thenable closes the stand-in, with the keys and the prototype the thenable has.
	const close = () => {
		if (!Reflect.isExtensible(stand) || Reflect.isExtensible(thenable)) return;
		const keys = Reflect.ownKeys(thenable);
		for (let at = 0; at < keys.length; at++) mirror(keys[at], true);
		Reflect.setPrototypeOf(stand, Reflect.getPrototypeOf(thenable));
		Reflect.preventExtensions(stand);
	};
	// The one place the stand-in is brought in line with the thenable before the view answers for its keys (`in`,
	// the key list, a descriptor): a thenable closed to new keys closes the stand-in, and a key the thenable has
	// since deleted leaves it, so what the engine holds the view to is what the thenable has now.
	const sync = () => {
		close();
		const keys = Reflect.ownKeys(stand);
		for (let at = 0; at < keys.length; at++) {
			if (Reflect.getOwnPropertyDescriptor(thenable, keys[at]) === undefined) Reflect.deleteProperty(stand, keys[at]);
		}
	};
	// The view is what a member's read answers with once it exists, so the trap reads it at call time — the
	// member builder that chains on the view needs it, and the proxy does not exist until it is made.
	const view = markSlothletProxy(
		new NativeProxy(stand, {
			get(_stand, key, receiver) {
				const own = mirror(key);
				if (key === "then") {
					// A fixed `then` is the one the stand-in holds; one that is not callable is answered as it is.
					if (frozenData(own)) {
						if (typeof own.value !== "function") return thenOf(own.value);
						if (onRead !== null) onRead();
						return Reflect.getOwnPropertyDescriptor(stand, key).value;
					}
					let value;
					try {
						value = Reflect.get(thenable, key, thenable);
					} catch (error) {
						return onThen(error, thenable, true);
					}
					if (onRead !== null && typeof value === "function") onRead();
					return thenOf(value);
				}
				const value = Reflect.get(thenable, key, receiver === view ? thenable : receiver);
				if (typeof value !== "function" || frozenData(own)) return value;
				return memberOf(value, thenable, key, view);
			},
			set: (_stand, key, value, receiver) => Reflect.set(thenable, key, value, receiver === view ? thenable : receiver),
			has: (_stand, key) => {
				sync();
				return Reflect.has(thenable, key);
			},
			ownKeys: () => {
				sync();
				return Reflect.ownKeys(thenable);
			},
			getOwnPropertyDescriptor: (_stand, key) => {
				sync();
				const own = mirror(key);
				if (own === undefined || own.configurable) return own;
				const held = Reflect.getOwnPropertyDescriptor(stand, key);
				return "value" in held && held.writable ? Objects.assign({ __proto__: null }, held, { value: own.value }) : held;
			},
			defineProperty: (_stand, key, desc) => {
				if (!Reflect.defineProperty(thenable, key, desc)) return false;
				close();
				mirror(key);
				return true;
			},
			deleteProperty: (_stand, key) => {
				if (!Reflect.deleteProperty(thenable, key)) return false;
				sync();
				return true;
			},
			preventExtensions: () => {
				if (!Reflect.preventExtensions(thenable)) return false;
				close();
				return true;
			},
			isExtensible: () => {
				close();
				return Reflect.isExtensible(thenable);
			},
			getPrototypeOf: () => Reflect.getPrototypeOf(thenable),
			setPrototypeOf: (_stand, proto) => Reflect.setPrototypeOf(thenable, proto)
		})
	);
	return view;
}

/**
 * What a synchronous call hands back for a hand-written thenable its target returned (#1369): a view of the
 * thenable whose members are the thenable's own — its methods run on it, so private fields still resolve and
 * a method that returns it chains on the view — and whose `then` is the thenable's own, called on it with the
 * call's reactions put in front of the caller's callbacks. The view's `then` is built from the `then` each
 * read answers with, so a member the object changes after the hand-out is read live, and the reactions fire
 * once per hand-out: the first settlement runs them. When they changed the outcome, every later settlement
 * answers the changed one; otherwise it settles with what the thenable's own `then` gives, as plain JS's
 * second `await` does.
 *
 * The view is a Proxy, so a `then` that is a getter is read when it is asked for — as plain JS reads `then`
 * at the `await`, and one job before it calls it. The view's `then` returns what the object's `then` returns,
 * as plain JS's `obj.then(cb)` does — a reaction's throw goes to the caller's rejection callback, and a `then`
 * that throws before it settles rejects the await, once. A `then` the object fixes after the hand-out (a
 * freeze, a read-only member) is answered by the one function the view built from it. An object whose `then`
 * is already fixed when the call returns gets no view: `reactNow` reacts to it during the call.
 *
 * @param {object} thenable - A thenable that is not a Promise of any kind.
 * @param {function(*): *} onFulfilled - The call's fulfilled reaction; its return settles the await, a throw
 *   rejects it. Runs once, at the first settlement.
 * @param {function(*): *} onRejected - The call's rejected reaction; its return recovers, a throw rejects.
 *   Runs once, at the first settlement.
 * @param {function(function): *} reactNow - Reacts to the thenable during the call when no view is made; it is
 *   handed the thenable's `then`, read once.
 * @param {function(function): *} asConsumer - Runs a function in the flow of whoever made the call, and returns what it
 *   returns: the call's reactions run there at the `await`, as they do when a call settles its thenable. The object's own
 *   `then` does not: it runs in the flow of whoever awaits it.
 * @param {{read: function(): (function(): boolean), run: function(function, function(): boolean): *}|null} [reader] - Where
 *   the runtime cannot name who awaits once `then` is called: takes it as `then` is read, and runs a `then` for it.
 * @returns {*} The view, or what `reactNow` returned.
 * @public
 */
export function deferThenableHandout(thenable, onFulfilled, onRejected, reactNow, asConsumer, reader = null) {
	// The call's reactions run once per hand-out: the first settlement of the view — the await that made it,
	// or a contract of it — carries them, and every later one passes through. An object whose `then` turns
	// out not to be callable has no `then` to run them at, so the read that answers the real value runs the
	// fulfilled one instead, once.
	let reactionsFired = false;
	// What the reactions changed the call's outcome to, when they did.
	let changed = null;
	// The one place a settlement of the hand-out is decided. The first runs the call's reaction on it; every later one
	// answers what the reactions changed the outcome to, so a value a hook replaced or refused is never handed out as it
	// was, and otherwise what the object settled with this time. `threw` marks a settlement that is a rejection.
	const outcome = (reaction, input, threw) => {
		if (reactionsFired) {
			if (changed === null) {
				if (threw) throw input;
				return input;
			}
			if (changed.threw) throw changed.value;
			return changed.value;
		}
		reactionsFired = true;
		try {
			const value = asConsumer(() => reaction(input));
			if (threw || !Objects.is(value, input)) changed = { threw: false, value };
			return value;
		} catch (error) {
			if (!threw || !Objects.is(error, input)) changed = { threw: true, value: error };
			throw error;
		}
	};
	// A `then` of slothlet's own that settles with that outcome, for a read of the object's `then` that has no function
	// of the object's to call.
	const settleWith = (reaction, input, threw) => (resolve, reject) => {
		let value;
		try {
			value = outcome(reaction, input, threw);
		} catch (error) {
			reject(error);
			return;
		}
		resolve(value);
	};
	// The members handed back running on the object, kept with the function each was built from.
	const bound = new Map();
	// Who awaits, for the job that calls `then` (see `reader`). The engine queues that job as soon as it has read `then`,
	// so a microtask queued by the read runs right before it, and every read answers for its own job alone.
	let awaiter = null;

	const view = thenableView(
		thenable,
		() => {},
		(value, target, threw) => {
			if (threw) {
				// The thenable's own `then` getter threw: the rejected reaction decides what the await settles with — its
				// return recovers, and only its own throw rejects, as the then-throws path below does.
				return settleWith(onRejected, value, true);
			}
			if (typeof value !== "function") {
				// A `then` that is not callable settles the caller's await with the object itself, as plain JS
				// does — the engine answers the read with the real value and resolves with the view. The call's
				// fulfilled reaction runs once, here at the read, before that resolution: the after and always
				// hooks it runs fire once, with the object. When they replaced it, the read answers a `then` that
				// settles with the replacement.
				if (!reactionsFired) outcome(onFulfilled, target, false);
				return changed === null ? value : settleWith(onFulfilled, target, false);
			}
			// The view's `then` is the object's own, called on it with the call's reactions put in front of the
			// caller's callbacks; it returns what the object's `then` returns, as plain JS does.
			return (thenFulfilled, thenRejected) => {
				const pass = (callback, settledWith) => (typeof callback === "function" ? callback(settledWith) : settledWith);
				const fail = (error) => {
					if (typeof thenRejected === "function") return thenRejected(error);
					throw error;
				};
				// Whether this call of the object's `then` has reached one of the two callbacks.
				let calledBack = false;
				const settle = (reaction, input, threw) => {
					calledBack = true;
					let value;
					try {
						value = outcome(reaction, input, threw);
					} catch (error) {
						return fail(error);
					}
					return pass(thenFulfilled, value);
				};
				const call = () =>
					FunctionMethods.call(
						value,
						target,
						(resolved) => settle(onFulfilled, resolved, false),
						(error) => settle(onRejected, error, true)
					);
				try {
					if (reader === null) return call();
					// Called by the code that read it, its frames say whose it is.
					const ofHost = awaiter ?? (() => false);
					awaiter = null;
					return reader.run(call, ofHost);
				} catch (error) {
					// A `then` that throws before it settled throws from the caller's `then` call, as plain JS's does,
					// and rejects the await it was called for. It is a rejection of the call like any other: what comes
					// of it is what the call throws, or what recovers the settlement.
					if (calledBack) throw error;
					return pass(thenFulfilled, outcome(onRejected, error, true));
				}
			};
		},
		(value, target, key, view) => {
			// The constructor is handed on as it is: a view of it is not constructible, where plain
			// JavaScript constructs the class. So is a class, whose `prototype` is read-only; a `function`'s is not, so a
			// prototype method written as a `function` runs on the object, while `new` on it still constructs through the view.
			if (key === "constructor") return value;
			const proto = Reflect.getOwnPropertyDescriptor(value, "prototype");
			if (proto !== undefined && !proto.writable) return value;
			// A method is handed back as a view of it whose `apply` calls it on the object — its own
			// properties, its `name` and its `length` answer as plain JavaScript reads them on the method, and
			// private fields still resolve — and a method that returns the object itself chains on the view,
			// as plain JavaScript chains on the object. The view is kept with the function it was built from:
			// an object that replaces one of its methods between the hand-out's reads is answered with the
			// replacement.
			const cached = MapMethods.get(bound, key);
			if (cached && cached.raw === value) return cached.wrapped;
			const wrapped = markSlothletProxy(
				new NativeProxy(value, {
					apply(method, ___thisArg, args) {
						const out = Reflect.apply(method, target, args);
						return out === target ? view : out;
					}
				})
			);
			MapMethods.set(bound, key, { raw: value, wrapped });
			return wrapped;
		},
		reader === null
			? null
			: () => {
					const ofHost = reader.read();
					afterCurrentWork(() => {
						awaiter = ofHost;
						// A read no job follows (`typeof made.then`) leaves nothing behind.
						afterCurrentWork(() => {
							if (awaiter === ofHost) awaiter = null;
						});
					});
				}
	);
	// The one read of `then` on this path (#1341) is the one `reactNow` is handed.
	return view ?? reactNow(thenable.then);
}

/**
 * Errors the error hooks have already been run for, so an outer hooked call does not report them again.
 *
 * Kept here only, never on the error: a mark written onto the error, or read back from it, runs whatever the module
 * that threw it put there (a setter or getter on the mark, a Proxy's traps) in the caller's flow, and a module that
 * could set the mark itself could stop its own failures from reaching the error hooks (#599). Membership in a WeakSet
 * runs no code of the error's.
 * @type {WeakSet<object>}
 * @private
 */
const HOOK_PROCESSED = new WeakSet();

/**
 * Failures with a record of whose code they are (see {@link failureRecord}), keyed by both what was thrown and the error
 * unwrapped from it.
 * @type {WeakMap<object, FailureRecord>}
 * @private
 */
const TARGET_FAILURES = new WeakMap();

/**
 * Whether a value can key a WeakMap or WeakSet.
 * @param {*} value - The value.
 * @returns {boolean} True for an object or function.
 * @private
 */
const isObjectLike = (value) => value !== null && (typeof value === "object" || typeof value === "function");

/**
 * Extract the original error from a SlothletError wrapper if present.
 * @param {*} error - What was thrown.
 * @returns {*} The SlothletError's cause, otherwise the value itself.
 * @public
 */
export function unwrapThrown(error) {
	if (error && error.name === "SlothletError" && error.cause) {
		return error.cause;
	}
	return error;
}

/**
 * Read an error's stack.
 * @param {*} error - The error.
 * @returns {*} Its stack.
 * @private
 */
const stackOf = (error) => error?.stack;

/**
 * The class name the error hooks report for an error.
 * @param {*} error - The error.
 * @returns {string} Its constructor's name, or "Error".
 * @private
 */
const typeNameOf = (error) => error?.constructor?.name || "Error";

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
export function failureRecord(error, runAs) {
	const values = new Map();
	const once = (key, read) => {
		if (!MapMethods.has(values, key)) MapMethods.set(values, key, read());
		return MapMethods.get(values, key);
	};
	const types = new Map();
	const record = {
		originalError: () =>
			once("originalError", () => {
				const original = isObjectLike(error) ? runAs(unwrapThrown, error) : error;
				if (isObjectLike(original) && !WeakMapMethods.has(TARGET_FAILURES, original)) WeakMapMethods.set(TARGET_FAILURES, original, record);
				return original;
			}),
		stack: () =>
			once("stack", () => {
				const original = record.originalError();
				return isObjectLike(original) ? runAs(stackOf, original) : undefined;
			}),
		typeOf: (value) => {
			if (!isObjectLike(value)) return typeNameOf(value);
			if (!MapMethods.has(types, value)) MapMethods.set(types, value, runAs(typeNameOf, value));
			return MapMethods.get(types, value);
		}
	};
	return record;
}

/**
 * Remember whose code a failure is (see {@link failureRecord}). The first record kept for an error stands: the
 * innermost code it was thrown from.
 * @param {*} error - What was thrown or rejected with.
 * @param {FailureRecord} record - Its record.
 * @returns {FailureRecord} The record that stands for it.
 * @public
 */
export function rememberFailure(error, record) {
	if (!isObjectLike(error)) return record;
	const kept = WeakMapMethods.get(TARGET_FAILURES, error);
	if (kept) return kept;
	WeakMapMethods.set(TARGET_FAILURES, error, record);
	return record;
}

/**
 * The record kept for a failure (see {@link rememberFailure}).
 * @param {*} error - The error, as thrown or unwrapped.
 * @returns {FailureRecord|undefined} Its record, or undefined when none was kept.
 * @public
 */
export function rememberedFailure(error) {
	return isObjectLike(error) ? WeakMapMethods.get(TARGET_FAILURES, error) : undefined;
}

/**
 * Give an error hook's `source` a `stack` read from a failure's record on first access (#599), so the stack is formatted
 * only when a hook reads it, and then as the code the failure belongs to.
 * @param {object} fields - The source's other fields.
 * @param {FailureRecord} record - The failure's record.
 * @returns {object} The source.
 * @public
 */
export function failureSource(fields, record) {
	let read = false;
	let stack;
	return Objects.defineProperty(fields, "stack", {
		__proto__: null,
		get() {
			if (!read) {
				stack = record.stack();
				read = true;
			}
			return stack;
		},
		enumerable: true,
		configurable: true
	});
}

/**
 * Call a hook's handler with its payload as a plain function, with no receiver (#625). Called as a method of the
 * hook's record, a handler would get the record itself as `this` and could change its own registration.
 *
 * @param {object} hook - The hook's record.
 * @param {object} payload - What the handler is handed.
 * @returns {*} What the handler returns.
 * @private
 */
function runtime_callHookHandler(hook, payload) {
	return Reflect.apply(hook.handler, undefined, [payload]);
}

/**
 * Record that error hooks have run for an error, so an outer hooked call does not report it again.
 * @param {*} error - The error.
 * @returns {void}
 * @private
 */
function markHookProcessed(error) {
	if (isObjectLike(error)) WeakSetMethods.add(HOOK_PROCESSED, error);
}

/**
 * Whether error hooks have already run for an error.
 * @param {*} error - The error.
 * @returns {boolean} True when it was reported.
 * @public
 */
export function isHookProcessed(error) {
	return isObjectLike(error) && WeakSetMethods.has(HOOK_PROCESSED, error);
}

/**
 * Module-private channel used by reload replay ({@link HookManager#importHooks}) to restore a hook's
 * original owner identity. A plain `Symbol()` (NOT `Symbol.for`) so external callers can't reference
 * or forge it: the public `on()` derives owner identity from the pinned wrapper and never honors a
 * caller-supplied `ownerPath`/`ownerFilePath`, which would otherwise let a module masquerade as the
 * trusted host and skip the permission gate (#138 review).
 * @private
 */
const REPLAY_IDENTITY = Symbol("@cldmv/slothlet/hook-replay-identity");

/**
 * Module-private options channel carrying a version-dispatched registration's binding
 * (`{ groupId, version }`) into the delegated per-version `on()` call — external callers cannot
 * reference it, so a public option can never forge a version stamp.
 * @type {symbol}
 * @internal
 */
const VERSION_BINDING = Symbol("@cldmv/slothlet/hook-version-binding");

/**
 * Manages hooks for API function interception.
 * Supports before/after/always/error/around hooks with pattern matching and priority ordering.
 *
 * @class HookManager
 * @extends ComponentBase
 */
/**
 * An empty hook index: type → subset → pattern → hooks. Every level has no prototype, so a pattern is only ever an own
 * key: one named like an `Object.prototype` member (`constructor`, `toString`, `__proto__`) finds no inherited value and
 * gets its own slot like any other pattern.
 * @returns {Record<string, Record<string, Record<string, object[]>>>} The index.
 * @private
 */
function emptyHookIndex() {
	const subsets = () => ({ __proto__: null, before: { __proto__: null }, primary: { __proto__: null }, after: { __proto__: null } });
	return { __proto__: null, before: subsets(), after: subsets(), always: subsets(), error: subsets(), around: subsets() };
}

/**
 * The manager {@link HookManager#[FORK]} is copying, read once by the constructor it calls; null otherwise.
 * @type {HookManager|null}
 * @private
 */
let forkingFrom = null;

export class HookManager extends ComponentBase {
	/**
	 * Property name for auto-discovery
	 * @type {string}
	 * @static
	 */
	static slothletProperty = "hookManager";

	/**
	 * Hook storage organized by type → subset → pattern
	 * @type {object}
	 * @private
	 */
	#hooks = emptyHookIndex();

	/**
	 * Hook lookup by ID
	 * @type {Map<string, object>}
	 * @private
	 */
	#byId = new Map();

	/**
	 * Counter for auto-generated IDs
	 * @type {number}
	 * @private
	 */
	#idCounter = 0;

	/**
	 * Valid hook types
	 * @type {Set<string>}
	 * @private
	 */
	#validTypes = setFrom(["before", "after", "always", "error", "around"]);

	/**
	 * Valid subset phases
	 * @type {Set<string>}
	 * @private
	 */
	#validSubsets = setFrom(HOOK_SUBSETS);

	/**
	 * Creates a new HookManager instance.
	 * @param {object} slothlet - Parent slothlet instance
	 */
	constructor(slothlet) {
		super(slothlet);
		const from = forkingFrom;
		if (from !== null) {
			forkingFrom = null;
			this.#copyFrom(from);
			return;
		}

		// Read hook configuration from slothlet.config.hook. The HookManager is constructed
		// during _initializeComponents — BEFORE transformConfig runs — so slothlet.config.hook
		// is still the RAW user value (a boolean/string/object), not the normalized object.
		// Normalize it here from the same source of truth so the boolean and string `hook`
		// forms work, not just the object form (#125).
		const hookConfig = normalizeHookConfig(slothlet.config?.hook);

		this.enabled = hookConfig.enabled;
		this.defaultPattern = hookConfig.pattern || "**";
		// The configured path filter is a hook pattern too, so it meets the same refusal.
		this.#assertPathablePattern(this.defaultPattern);
		this.suppressErrors = hookConfig.errors === "suppress";

		// Pin-enforcement policy. When true (default) a per-registration `pin: false` on a
		// MODULE hook is ignored (force-pinned) — an unpinned module hook runs without an enforced
		// caller identity and is a permission-bypass vector. Disable via `hook: { pin: false }` or the
		// host-only runtime switch `api.slothlet.hook.pin.disable()`.
		this.pinEnforced = hookConfig.pin;

		// Global path filter: when active, a hook fires only if the called API path matches
		// at least one enabled pattern. `hook.pattern` (config) seeds it; a catch-all "**"
		// means "no restriction", so the filter stays inactive and every path runs hooks.
		this.enabledPatterns = new Set(); // Path patterns hook execution is restricted to
		this.patternFilterActive = false; // Whether the global path filter is in effect
		if (this.defaultPattern !== "**") {
			SetMethods.add(this.enabledPatterns, this.defaultPattern);
			this.patternFilterActive = true;
		}

		this.hooks = new Map(); // Map<name, {type, handler, priority, pattern, compiledPattern, subset}>
		this.registrationOrder = 0; // Counter for maintaining registration order
		this.reportedErrors = new WeakSet(); // Track errors that have been reported to prevent duplicate error hook calls
	}

	/**
	 * Compiled-matcher cache for the global path filter, keyed by pattern string.
	 * Avoids recompiling `enabledPatterns` on every {@link getHooksForPath} call.
	 * @type {Map<string, function>}
	 * @private
	 */
	#globalFilterCache = new Map();

	/**
	 * Registry epoch: bumped by every mutation that can change which hooks match a path or their
	 * async-ness (register, remove, enable/disable, pattern-filter changes). The per-path dispatch
	 * strategy is cached against it, so the cache can never serve a stale strategy — the failure
	 * mode that makes pattern-matched registration dangerous to cache (a `svc.**` registration
	 * affects paths that never individually saw it).
	 * @type {number}
	 */
	#registryEpoch = 0;

	/**
	 * Per-path dispatch strategy cache: path → { epoch, strategy }. Valid only while the entry's
	 * epoch equals {@link #registryEpoch}; per-call cost on the hot path is one integer compare.
	 * @type {Map<string, {epoch: number, strategy: {asyncBefore: boolean, asyncAfter: boolean, asyncAround: boolean, hasAround: boolean}}>}
	 */
	#strategyCache = new Map();

	/**
	 * Per-path answer of {@link HookManager#mayMatch}, dropped with the strategy cache whenever the registry changes.
	 * @type {Map<string, boolean>}
	 * @private
	 */
	#mayMatchCache = new Map();

	/**
	 * Invalidates every cached per-path dispatch strategy.
	 * @returns {void}
	 */
	#bumpEpoch() {
		this.#registryEpoch++;
		MapMethods.clear(this.#strategyCache);
		MapMethods.clear(this.#mayMatchCache);
	}

	/**
	 * Test an API path against the active global path filter.
	 *
	 * @param {string} apiPath - The API path being called (e.g. "math.add").
	 * @returns {boolean} `true` if the path passes the filter (or no filter is active).
	 * @private
	 */
	#pathMatchesGlobalFilter(apiPath) {
		if (!this.patternFilterActive) {
			return true;
		}
		for (const pattern of setValues(this.enabledPatterns)) {
			let matcher = MapMethods.get(this.#globalFilterCache, pattern);
			if (!matcher) {
				matcher = this.#compilePattern(pattern);
				MapMethods.set(this.#globalFilterCache, pattern, matcher);
			}
			if (matcher(apiPath)) {
				return true;
			}
		}
		return false;
	}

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
	on(typePattern, handler, options = {}) {
		const written = writeTarget(this);
		if (written !== this) return written.on(typePattern, handler, options);
		// Parse typePattern (format: "type:pattern")
		let { type, pattern } = this.#parseTypePattern(typePattern);

		// Allow options.pattern to override parsed pattern
		if (options.pattern !== undefined) {
			pattern = options.pattern;
		}

		// (Type is already validated by #parseTypePattern, which returns only a known hook type.)

		// Validate handler
		if (typeof handler !== "function") {
			throw new this.slothlet.SlothletError("HOOK_HANDLER_INVALID", {
				received: typeof handler
			});
		}

		// Get or generate ID
		const id = options.id || this.#generateId();

		// Check for duplicate ID. A version-dispatched registration's GROUP id counts: it is the
		// public handle `remove({ id })` resolves, but it is never itself a `#byId` key (its members
		// are stored as `id::tag`), so without the second arm a later plain hook could claim the same
		// id, shadow the group on remove()'s fast path, and strand its members unremovable.
		if (MapMethods.has(this.#byId, id) || this.#isGroupId(id)) {
			throw new this.slothlet.SlothletError("HOOK_ID_IN_USE", { id });
		}

		// Get subset (default: primary)
		const subset = options.subset ?? DEFAULT_HOOK_SUBSET;
		if (!SetMethods.has(this.#validSubsets, subset)) {
			throw new this.slothlet.SlothletError("HOOK_SUBSET_INVALID", {
				subset,
				expected: setToArray(this.#validSubsets)
			});
		}

		// Validate pattern by compiling it (throws on errors like max nesting)
		this.#compilePattern(pattern);
		this.#assertPathablePattern(pattern);

		// Identity of the registering module (null when registered outside a module — i.e. by the
		// host). Used for the permission gate and pinned onto the hook for fire-time re-checks. Owner
		// identity is derived from the pinned wrapper and is NOT read from the public `options` — a
		// module could otherwise pass `ownerPath: null` to masquerade as the trusted host and skip the
		// gate. Reload replay (importHooks) restores the original identity through the module-private
		// REPLAY_IDENTITY channel, which external callers can't reference (#138 review).
		// Per-flow identity: this owner decides what the hook may do, so reading the live runtime's
		// shared field could pin a concurrently-suspended module as the owner instead.
		const ownerIdentity = this.slothlet.contextManager?.getCallerIdentity?.();
		// An identity the live runtime cannot attribute is no one's, and not the host either: a hook
		// whose registering code cannot be told apart is refused, the way a call from that code is
		// (see resolveEnforcedCaller's unresolved verdict). The state can occur when a registration
		// runs with an identity the runtime cannot attribute — two api paths of one module suspended
		// while the code registering runs in a file they both import (#512), code no suspended call
		// accounts for with no node a module kept to answer for it (#661), or code of a module still
		// being built — and is guarded
		// so it fails closed rather than recording the hook as the host's; it is not reproducible in
		// the suite (#633). Under permissions mode "disabled" it steps aside: nothing is checked there.
		/* v8 ignore next 3 */
		if (this.slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && ownerIdentity?.unresolved) {
			throw new this.slothlet.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf(`${pattern}:${type}`) });
		}
		const ownerWrapper = ownerIdentity?.currentWrapper ?? null;
		const replayIdentity = options[REPLAY_IDENTITY] ?? null;
		const ownerPath = replayIdentity ? replayIdentity.ownerPath : (ownerWrapper?.____slothletInternal?.apiPath ?? null);
		const ownerFilePath = replayIdentity ? replayIdentity.ownerFilePath : (ownerWrapper?.____slothletInternal?.filePath ?? null);
		// The registering module's code itself (#625): once that module is removed the hook no longer fires.
		const ownerModule = replayIdentity ? (replayIdentity.ownerModule ?? null) : ownerWrapper;
		// A hook registered by code supplied to another module's call keeps that call as its ceiling (#597): the
		// hook may intercept only what both the owner and that call may, at registration and every time it fires.
		// Every call of the ceiling, as `{ path, filePath }` (#597).
		const ownerCeilings = replayIdentity
			? replayIdentity.ownerCeilings
			: mapList(identityCeilings(ownerIdentity), (call) => ({
					path: call.____slothletInternal?.apiPath ?? null,
					filePath: call.____slothletInternal?.filePath ?? null
				}));

		// Version-dispatch seam (#250): hook registration resolves through the same dispatcher a call
		// on the pattern's path would, so hooks and calls can never disagree about which mounted
		// version a logical path means. `{ versioning: { enabled: true } }` uses the instance's configured
		// dispatcher; a per-registration `versioning.dispatcher(allVersions, caller)` overrides it and
		// may select SEVERAL tags; returning nothing falls back to the same default-version
		// resolution calls use. One registration per selected tag is delegated below with the
		// physical (`tag.pattern`) target — each re-entry runs the ordinary permission gate for its
		// concrete pattern — and the shared group id lets one remove({ id }) unhook them all.
		const versionBinding = options[VERSION_BINDING] ?? null;
		const versioning = options.versioning ?? null;
		const dispatcher = versioning !== null && typeof versioning === "object" ? versioning.dispatcher : undefined;
		const versioned = versioning !== null && typeof versioning === "object" && versioning.enabled === true;
		if ((versioned || typeof dispatcher === "function") && !versionBinding) {
			const versionManager = this.slothlet.handlers?.versionManager;
			const logicalPath = versionManager?.findLogicalPathFor?.(pattern) ?? null;
			const registered = logicalPath ? versionManager.list(logicalPath) : undefined;
			if (!registered) {
				throw new this.SlothletError("HOOK_VERSION_UNRESOLVED", { pattern });
			}
			const allVersions = versionManager.buildAllVersionsArg(logicalPath);
			const callerArg = versionManager.buildCallerArg(ownerWrapper);
			let selected;
			if (typeof dispatcher === "function") {
				try {
					selected = dispatcher(allVersions, callerArg);
				} catch {
					selected = null;
				}
			} else {
				selected = versionManager.resolveForPath(logicalPath, allVersions, callerArg);
			}
			// Copy an array the dispatcher returned rather than aliasing it: the empty-selection
			// fallback below pushes the default tag, which would otherwise mutate the caller's own
			// array as a side effect of registering. De-duplicated at the same time — a dispatcher
			// naming the same tag twice means one registration for that tag, not a HOOK_ID_IN_USE
			// failure on a member id the caller never chose.
			const tags = selected == null ? [] : Arrays.isArray(selected) ? setToArray(setFrom(selected)) : [selected];
			if (tags.length === 0) {
				// Nothing selected — the same default-version fallback a call takes. A listed path
				// always yields a default (unregister deletes exhausted registry entries, so list()
				// never returns an empty versions map); the guard covers a future registry shape
				// change, not a reachable state.
				const defaultTag = versionManager.getDefaultVersion(logicalPath);
				/* v8 ignore if */
				if (defaultTag == null) {
					throw new this.SlothletError("HOOK_VERSION_UNRESOLVED", { pattern });
				}
				listPush(tags, defaultTag);
			}
			for (let ofIndex = 0, ofList = tags; ofIndex < ofList.length; ofIndex++) {
				const tag = ofList[ofIndex];
				// Own-property check, not a plain index: `versions` is an object literal, so a tag like
				// "toString" or "constructor" would resolve up the prototype chain to a truthy value and
				// register a hook against a physical path that was never mounted.
				if (typeof tag !== "string" || !Objects.hasOwn(registered.versions, tag)) {
					throw new this.SlothletError("HOOK_VERSION_UNKNOWN_TAG", { pattern, version: String(tag) });
				}
			}
			const groupId = id;
			const memberIds = [];
			try {
				for (let ofIndex = 0, ofList = tags; ofIndex < ofList.length; ofIndex++) {
					const tag = ofList[ofIndex];
					listPush(
						memberIds,
						this.on(`${tag}.${pattern}:${type}`, handler, {
							...options,
							pattern: undefined,
							versioning: undefined,
							id: `${groupId}::${tag}`,
							[VERSION_BINDING]: { groupId, version: tag }
						})
					);
				}
			} catch (err) {
				// All-or-nothing. Each member re-entry runs its own permission gate for its concrete
				// `tag.pattern`, so a rule that grants one version and not another fails partway
				// through — and on the throw path the caller never receives the group id, so any
				// members already registered would be live and unremovable. Undo them, then rethrow.
				for (let ofIndex = 0, ofList = memberIds; ofIndex < ofList.length; ofIndex++) {
					const memberId = ofList[ofIndex];
					this.remove({ id: memberId });
				}
				throw err;
			}
			return groupId;
		}

		// Permission gate (registration): a concrete-target hook is checked now for fail-fast feedback.
		// Glob-target hooks register unconditionally and are gated per concrete path at fire time
		// (see getHooksForPath). Host-registered hooks (no owner identity) are trusted and never gated.
		// A concrete target passes the source file recorded for its leaf, so a hook on a leaf in the owner's
		// own file takes the same-source-file self-bypass a call to it would (#995). Each ceiling is checked
		// against that file with its own file, as a call's ceilings are.
		// A reload replays a hook before a lazy tree has loaded its leaves, so a hook that was registered on a leaf
		// in its owner's own file finds no record for the path yet and would lose the bypass it was admitted with.
		// Its registration check is left to the fire-time check, which runs on every fire with the record of the
		// path as it is then; every other replayed hook is checked here as before.
		const exactPattern = !this.#isGlobPattern(pattern);
		const deferToFire =
			exactPattern && replayIdentity?.ownFile === true && this.slothlet.handlers?.ownership?.getCurrentOwner(pattern) == null;
		let ownFile = deferToFire;
		const permissionManager = this.slothlet.handlers?.permissionManager;
		if (permissionManager?.isEnabled?.() && ownerPath && exactPattern && !deferToFire) {
			const runtimeContext = this.slothlet.contextManager?.tryGetContext?.()?.context ?? null;
			const targetFilePath = this.#recordedFilePath(pattern);
			ownFile = targetFilePath !== null && targetFilePath === ownerFilePath;
			if (!permissionManager.enforceHookAccess(ownerPath, pattern, type, ownerFilePath, targetFilePath, runtimeContext)) {
				throw new this.slothlet.SlothletError("PERMISSION_DENIED", {
					caller: ownerPath,
					target: segmentsOf(`${pattern}:${type}`)
				});
			}
			for (let i = 0; i < ownerCeilings.length; i++) {
				const ceiling = ownerCeilings[i];
				if (
					ceiling.path !== null &&
					!permissionManager.enforceHookAccess(ceiling.path, pattern, type, ceiling.filePath, targetFilePath, runtimeContext)
				) {
					throw new this.slothlet.SlothletError("PERMISSION_DENIED", {
						caller: ceiling.path,
						target: segmentsOf(`${pattern}:${type}`)
					});
				}
			}
		}

		// Caller-identity pinning (opt-out, default on): attribute the handler's
		// self.*/permission checks to the module that registered the hook rather than
		// to whichever caller's API call triggered it. #pinHandler is a no-op when the
		// hook is registered outside a module or the handler is already locked.
		let lockCaller = options.pin !== false;
		// Force-pin module hooks while pin enforcement is on (the default): an unpinned module hook
		// runs with no enforced caller identity and could reach denied paths through the bound `api`.
		// Host hooks (no owner) are unaffected — #pinHandler is already a no-op without a caller.
		if (!lockCaller && ownerWrapper && this.pinEnforced) {
			lockCaller = true;
			new this.SlothletWarning("WARNING_HOOK_UNPINNED_IGNORED", { pattern });
		}
		// Async-ness is a property of the AUTHOR'S function, so it is read off the original before
		// pinning wraps it in a plain function (a pre-locked handler exposes its original the same
		// way). `options.async` is the declaration escape hatch for the detection blind spots — a
		// plain function returning a Promise, a bound async function, an async function wrapped in a
		// plain one — where the native brand check reads sync. The check has zero false positives, so
		// the conservative direction is: undeclared and undetected means the sync pipeline, which now
		// fails loudly rather than corrupting (HOOK_AFTER_RETURNED_PROMISE).
		const handlerIsAsync =
			options.async === true || util.types.isAsyncFunction(isCallerLocked(handler) ? handler.____slothletOriginal : handler);
		let effectiveHandler = lockCaller ? this.#pinHandler(handler) : handler;
		// A handler a module registered is handed its payload as that module reads the api through `self`,
		// pinned or not (#633): its own views of the call's nodes and a root view as `api`, never the values
		// themselves (#625). The pin decides whose identity the handler's own calls carry; the views decide
		// what the payload lets it reach, and opting out of the pin does not hand a module the raw payload.
		// `ownerModule` (not `ownerWrapper`) keeps the views through a reload replay, which re-registers
		// outside any caller context; a replayed handler is already viewed and passes through.
		if (ownerModule) effectiveHandler = selfHookHandler(effectiveHandler, this.slothlet, ownerModule);

		// Create hook object
		const hook = {
			id,
			type,
			pattern,
			// Registered on one exact path (no glob): the only hooks the self-hook bypass applies to (#995).
			exactPattern,
			// Registered on a leaf recorded in the owner's own file, so a reload replay can defer its check (#995).
			ownFile,
			handler: effectiveHandler,
			lockCaller,
			// Owner identity for the fire-time permission re-check (null = host-registered/trusted).
			ownerPath,
			ownerFilePath,
			ownerModule,
			// The calls the registering code ran inside, when they were other modules' (#597); empty otherwise.
			ownerCeilings,
			priority: options.priority || 0,
			subset,
			enabled: true,
			// Drives per-call dispatch-strategy derivation — see getDispatchStrategy().
			handlerIsAsync,
			// Version-dispatched registrations carry which mounted version this entry serves (fired
			// into the handler context) and the shared group id remove({ id }) resolves.
			version: versionBinding?.version,
			groupId: versionBinding?.groupId,
			_compiled: null // Lazy compile pattern on first use
		};

		// Store in type → subset → pattern group
		const typeIndex = this.#hooks[type];
		const subsetIndex = typeIndex[subset];

		if (!subsetIndex[pattern]) {
			subsetIndex[pattern] = [];
		}
		listPush(subsetIndex[pattern], hook);

		// Add to ID index
		MapMethods.set(this.#byId, id, hook);

		// A new registration can change any matching path's dispatch strategy.
		this.#bumpEpoch();

		return id;
	}

	/**
	 * Pin the registering module's caller identity onto a hook handler.
	 *
	 * Mirrors `self.slothlet.pin()`: captures the `currentWrapper` active at
	 * registration time and, on every invocation, runs the handler with that caller
	 * identity restored — so the handler's `self.*` calls and permission checks are
	 * attributed to the module that registered the hook, not to whichever caller
	 * triggered the intercepted API path.
	 *
	 * No-op passthrough when there is nothing to pin: the hook was registered outside
	 * a module (no `currentWrapper`), or `handler` is already a `pin`-wrapped
	 * function (it carries `____slothletOriginal`) — in which case the existing lock is
	 * respected rather than double-wrapped. This also makes re-registration after a
	 * full reload (via {@link exportHooks}/{@link importHooks}) idempotent.
	 *
	 * @internal
	 * @private
	 * @param {function} handler - The hook handler to pin.
	 * @returns {function} The pinned handler, or `handler` unchanged when there is
	 *   nothing to pin.
	 */
	#pinHandler(handler) {
		// Already locked (manual pin, or a re-registered hook) — respect it. Known by the framework's own
		// record, never by a property: a module can put `____slothletOriginal` on any function (#625).
		if (isCallerLocked(handler)) return handler;

		// `slothlet` is the long-lived instance object; a full reload() swaps both
		// `contextManager` and `instanceID` on it (and carries this pinned handler
		// into the new HookManager via exportHooks/importHooks). Capture the stable
		// object and resolve those two live on each call so the handler always
		// targets the current instance, never a torn-down one.
		const slothlet = this.slothlet;
		// Per-flow identity: the pin must name *this* module, not whichever entered last.
		const capturedIdentity = slothlet.contextManager?.getCallerIdentity?.();
		// Defense in depth with the registration guard above (#633): a handler pinned for an identity
		// the live runtime cannot attribute would run as no one's, and the unpinned fall-through below
		// would leave it with whatever ambient standing it fires in. The state can occur when a
		// registration runs with an identity the runtime cannot attribute — two api paths of one module
		// suspended while the code registering runs in a file they both import (#512), code no suspended
		// call accounts for with no node a module kept to answer for it (#661), or code of a module
		// still being built — and is guarded so it fails closed rather than pinning to nothing; it is
		// not reproducible in the suite (#633). Under permissions mode "disabled" it steps aside: nothing is checked there.
		/* v8 ignore next 3 */
		if (slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && capturedIdentity?.unresolved) {
			throw new slothlet.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("slothlet.hook.on") });
		}
		const capturedWrapper = capturedIdentity?.currentWrapper ?? null;
		// Registered outside a module — no caller identity to capture.
		if (!capturedWrapper) return handler;
		// Registered by code supplied to another call: that call stays its ceiling (#597).
		const capturedCeiling = capturedIdentity.ceiling ?? null;

		const pinned = function slothlet_pinnedHook(...args) {
			// rawErrors: a hook handler must surface its own errors unchanged so the
			// error-hook pipeline sees the original type/code, not CONTEXT_EXECUTION_FAILED.
			return slothlet.contextManager.runInContext(slothlet.instanceID, handler, this, args, capturedWrapper, true, false, capturedCeiling);
		};
		// Parity with pin / the EventEmitter patch metadata.
		pinned.____slothletOriginal = handler;
		return markCallerLocked(pinned);
	}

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
	remove(filter = {}) {
		const written = writeTarget(this);
		if (written !== this) return written.remove(filter);
		let removed = 0;
		if (!filter.id) this.#assertPathablePattern(filter.pattern);

		// Filter by ID (fast path)
		if (filter.id) {
			const hook = MapMethods.get(this.#byId, filter.id);
			if (hook) {
				this.#removeHook(hook);
				removed = 1;
				return removed;
			}
			// A version-dispatched registration's public id is the GROUP id — its members are stored
			// as `id::tag`. Removing by the group id unhooks every selected version at once (#250).
			for (let ofIndex = 0, ofList = mapValuesToArray(this.#byId); ofIndex < ofList.length; ofIndex++) {
				const candidate = ofList[ofIndex];
				if (candidate.groupId === filter.id) {
					this.#removeHook(candidate);
					removed++;
				}
			}
			return removed;
		}

		// Filter by type and/or pattern
		const types = filter.type ? [filter.type] : setToArray(this.#validTypes);

		for (let ofIndex = 0, ofList = types; ofIndex < ofList.length; ofIndex++) {
			const type = ofList[ofIndex];
			const typeIndex = this.#hooks[type];

			for (let ofIndex = 0, ofList = HOOK_SUBSETS; ofIndex < ofList.length; ofIndex++) {
				const subset = ofList[ofIndex];
				const subsetIndex = typeIndex[subset];

				// If pattern filter provided, only check that pattern
				if (filter.pattern) {
					const patternHooks = subsetIndex[filter.pattern];
					if (patternHooks) {
						removed += patternHooks.length;
						ArrayMethods.forEach(patternHooks, (hook) => MapMethods.delete(this.#byId, hook.id));
						delete subsetIndex[filter.pattern];
					}
				} else {
					// Remove all patterns in this subset
					for (const pattern in subsetIndex) {
						const patternHooks = subsetIndex[pattern];
						removed += patternHooks.length;
						ArrayMethods.forEach(patternHooks, (hook) => MapMethods.delete(this.#byId, hook.id));
						delete subsetIndex[pattern];
					}
				}
			}
		}

		// This bulk branch deletes from the indexes directly rather than going through #removeHook
		// (which is what bumps for the by-id fast path above), so it does its own invalidation here.
		// Only when something actually went away: a filter that matched nothing leaves every matching
		// set exactly as it was, so clearing the strategy cache would make a defensive no-op remove()
		// pay for a full recompute on the next call through every path.
		if (removed > 0) this.#bumpEpoch();
		return removed;
	}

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
	enable(filter = {}) {
		const written = writeTarget(this);
		if (written !== this) return written.enable(filter);
		// Support string pattern shorthand
		if (typeof filter === "string") {
			filter = { pattern: filter };
		}

		// Always enable globally when enabling any hooks
		this.enabled = true;

		return this.#setEnabledState(filter, true);
	}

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
	disable(filter = {}) {
		const written = writeTarget(this);
		if (written !== this) return written.disable(filter);
		// Support string pattern shorthand
		if (typeof filter === "string") {
			filter = { pattern: filter };
		}

		// If no filter provided, disable globally
		if (Objects.keys(filter).length === 0) {
			this.enabled = false;
		}
		return this.#setEnabledState(filter, false);
	}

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
	enablePattern(pattern) {
		const written = writeTarget(this);
		if (written !== this) return written.enablePattern(pattern);
		// Validate by compiling (throws on malformed patterns, consistent with on()).
		this.#compilePattern(pattern);
		this.#assertPathablePattern(pattern);
		if (!SetMethods.has(this.enabledPatterns, pattern)) {
			SetMethods.add(this.enabledPatterns, pattern);
			this.patternFilterActive = true;
			// The global filter gates which paths run hooks at all — strategies derived under the
			// old filter are stale. An already-enabled pattern changes nothing, so a defensive
			// re-enable leaves the cache warm.
			this.#bumpEpoch();
		}
		return SetMethods.size(this.enabledPatterns);
	}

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
	disablePattern(pattern) {
		const written = writeTarget(this);
		if (written !== this) return written.disablePattern(pattern);
		this.#assertPathablePattern(pattern);
		const removed = SetMethods.delete(this.enabledPatterns, pattern);
		MapMethods.delete(this.#globalFilterCache, pattern);
		if (SetMethods.size(this.enabledPatterns) === 0) {
			this.patternFilterActive = false;
		}
		// Removing a pattern that was never enabled leaves the filter — and therefore every
		// derived strategy — exactly as it was.
		if (removed) {
			this.#bumpEpoch();
		}
		return SetMethods.size(this.enabledPatterns);
	}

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
	resetPatternFilter() {
		const written = writeTarget(this);
		if (written !== this) return written.resetPatternFilter();
		SetMethods.clear(this.enabledPatterns);
		MapMethods.clear(this.#globalFilterCache);
		this.patternFilterActive = false;
		if (this.defaultPattern !== "**") {
			SetMethods.add(this.enabledPatterns, this.defaultPattern);
			this.patternFilterActive = true;
		}
		this.#bumpEpoch();
	}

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
	setPinEnforced(value) {
		const written = writeTarget(this);
		if (written !== this) return written.setPinEnforced(value);
		this.pinEnforced = value === true;
		return this.pinEnforced;
	}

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
	list(filter = {}) {
		// Support string shorthand for type or pattern
		if (typeof filter === "string") {
			// Check if it's a valid type
			if (SetMethods.has(this.#validTypes, filter)) {
				filter = { type: filter };
			} else {
				// Treat as pattern
				filter = { pattern: filter };
			}
		}

		const hooks = [];
		if (!filter.id) this.#assertPathablePattern(filter.pattern);

		// Filter by ID (fast path)
		if (filter.id) {
			const hook = MapMethods.get(this.#byId, filter.id);
			if (hook && (filter.enabled === undefined || hook.enabled === filter.enabled)) {
				listPush(hooks, this.#serializeHook(hook));
			}
			return { registeredHooks: hooks };
		}

		// Filter by type and/or pattern
		const types = filter.type ? [filter.type] : setToArray(this.#validTypes);

		// Compile pattern matcher if pattern filter provided
		let patternMatcher = null;
		if (filter.pattern) {
			patternMatcher = this.#compilePattern(filter.pattern);
		}

		for (let ofIndex = 0, ofList = types; ofIndex < ofList.length; ofIndex++) {
			const type = ofList[ofIndex];
			const typeIndex = this.#hooks[type];

			for (let ofIndex = 0, ofList = HOOK_SUBSETS; ofIndex < ofList.length; ofIndex++) {
				const subset = ofList[ofIndex];
				const subsetIndex = typeIndex[subset];

				// Get all patterns in this subset
				for (const pattern in subsetIndex) {
					const patternHooks = subsetIndex[pattern];
					for (let i = 0; i < patternHooks.length; i++) {
						const hook = patternHooks[i];
						// Check enabled filter
						if (filter.enabled !== undefined && hook.enabled !== filter.enabled) {
							continue;
						}

						// Check pattern filter using compiled matcher
						if (patternMatcher && !patternMatcher(hook.pattern)) {
							continue;
						}

						listPush(hooks, this.#serializeHook(hook));
					}
				}
			}
		}

		return { registeredHooks: hooks };
	}

	/**
	 * Get hooks for a specific API path and type.
	 * Used internally by UnifiedWrapper.
	 *
	 * @param {string} type - Hook type (before/after/always/error/around)
	 * @param {string} apiPath - API path (e.g., "math.add")
	 * @returns {Array<object>} Sorted array of matching hooks
	 * @public
	 */
	getHooksForPath(type, apiPath) {
		// A removed module's hook fires no more, permissions on or off, whoever is mounted at its old path or under
		// its old id since (#625).
		const apiManager = this.slothlet.handlers?.apiManager;
		const hooks = filterList(
			this.#matchHooksForPath(type, apiPath),
			(hook) => hook.ownerModule === null || !apiManager?.isRemovedCaller(hook.ownerModule)
		);

		// Fire-time permission filter: when permissions are enabled, a hook fires only if its owner is
		// allowed to hook `apiPath` for this type. Host-registered hooks (ownerPath null) are always
		// allowed; disabled permissions skip the filter entirely (no overhead on the common path).
		// A hook registered on exactly `apiPath` is checked with the source file recorded for the leaf there
		// now, so a self-hook admitted at on()-time keeps firing, and stops taking the bypass once the path
		// is another file's (#995). A pattern hook gets no target file: the rules decide every path it matches.
		const permissionManager = this.slothlet.handlers?.permissionManager;
		if (permissionManager?.isEnabled?.() && hooks.length > 0) {
			const runtimeContext = this.slothlet.contextManager?.tryGetContext?.()?.context ?? null;
			let recorded;
			const targetFileFor = (hook) => {
				if (!hook.exactPattern || hook.pattern !== apiPath) return null;
				if (recorded === undefined) recorded = this.#recordedFilePath(apiPath);
				return recorded;
			};
			return filterList(hooks, (hook) => {
				const targetFilePath = targetFileFor(hook);
				return (
					permissionManager.checkHookAccess(hook.ownerPath, apiPath, type, hook.ownerFilePath, targetFilePath, runtimeContext) &&
					// A hook registered under other modules' calls as its ceiling fires only where each of them may (#597).
					ArrayMethods.every(
						hook.ownerCeilings,
						(ceiling) =>
							ceiling.path === null ||
							permissionManager.checkHookAccess(ceiling.path, apiPath, type, ceiling.filePath, targetFilePath, runtimeContext)
					)
				);
			});
		}

		return hooks;
	}

	/**
	 * Match enabled hooks for a path WITHOUT the fire-time permission filter.
	 *
	 * @param {string} type - Hook type
	 * @param {string} apiPath - API path being called
	 * @returns {Array} Matching enabled hooks in execution order
	 * @private
	 *
	 * @description
	 * The registration-level match set. {@link getHooksForPath} layers the caller-dependent
	 * permission filter on top; {@link getDispatchStrategy} derives from THIS set, because the
	 * dispatch strategy must be deterministic per registry epoch — a strategy that varied with the
	 * caller's permissions would be cached under a key that cannot distinguish callers.
	 */
	#matchHooksForPath(type, apiPath) {
		// Fast path: globally disabled (check live enabled state)
		if (this.enabled === false) {
			return [];
		}

		// Global path filter: when active, only paths matching an enabled pattern run hooks.
		if (!this.#pathMatchesGlobalFilter(apiPath)) {
			return [];
		}

		const typeIndex = this.#hooks[type];
		if (!typeIndex) {
			return [];
		}

		const hooks = [];

		// Process subsets in order: before → primary → after
		for (let ofIndex = 0, ofList = HOOK_SUBSETS; ofIndex < ofList.length; ofIndex++) {
			const subset = ofList[ofIndex];
			const subsetIndex = typeIndex[subset];
			const subsetHooks = [];

			// Check each pattern group in this subset
			for (const pattern in subsetIndex) {
				const patternHooks = subsetIndex[pattern];

				// Try exact match first (no compilation needed)
				if (pattern === apiPath) {
					appendList(
						subsetHooks,
						filterList(patternHooks, (h) => h.enabled)
					);
					continue;
				}

				// Check if pattern matches with cached compilation
				for (let i = 0; i < patternHooks.length; i++) {
					const hook = patternHooks[i];
					if (!hook.enabled) continue;

					if (!hook._compiled) {
						hook._compiled = this.#compilePattern(hook.pattern);
					}

					if (hook._compiled(apiPath)) {
						listPush(subsetHooks, hook);
					}
				}
			}

			// Sort hooks within this subset by priority (highest first)
			ArrayMethods.sort(subsetHooks, (a, b) => b.priority - a.priority);

			// Add sorted subset hooks to final list
			appendList(hooks, subsetHooks);
		}

		return hooks;
	}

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
	mayMatch(path) {
		if (this.enabled === false) return false;
		let matches = MapMethods.get(this.#mayMatchCache, path);
		if (matches === undefined) {
			matches = false;
			for (const type in this.#hooks) {
				if (this.#matchHooksForPath(type, path).length > 0) {
					matches = true;
					break;
				}
			}
			MapMethods.set(this.#mayMatchCache, path, matches);
		}
		return matches;
	}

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
	getDispatchStrategy(path) {
		const cached = MapMethods.get(this.#strategyCache, path);
		if (cached && cached.epoch === this.#registryEpoch) {
			return cached.strategy;
		}
		const arounds = this.#matchHooksForPath("around", path);
		const strategy = {
			asyncBefore: ArrayMethods.some(this.#matchHooksForPath("before", path), (hook) => hook.handlerIsAsync),
			asyncAfter: ArrayMethods.some(this.#matchHooksForPath("after", path), (hook) => hook.handlerIsAsync),
			// Around hooks are transforming too (they can replace args and the result, or skip the
			// call outright), so an async one promotes exactly as an async before/after does.
			asyncAround: ArrayMethods.some(arounds, (hook) => hook.handlerIsAsync),
			// Whether any around hook is registered for the path at all. The wrapper keys its
			// around-pipeline branch off this one flag, so a path with no around hooks never pays
			// for the extra fire-time lookup.
			hasAround: arounds.length > 0
		};
		MapMethods.set(this.#strategyCache, path, { epoch: this.#registryEpoch, strategy });
		return strategy;
	}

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
	executeBeforeHooks(path, args, api, ctx, errorSink) {
		const hooks = this.getHooksForPath("before", path);

		for (let ofIndex = 0, ofList = hooks; ofIndex < ofList.length; ofIndex++) {
			const hook = ofList[ofIndex];
			try {
				// `version` is the structured which-version-fired-me signal for version-dispatched
				// registrations (#250); ordinary hooks see undefined.
				const result = runtime_callHookHandler(hook, { path, args, api, ctx, version: hook.version });

				// Before hooks must be synchronous - reject Promises
				if (result && typeof result === "object" && typeof result.then === "function") {
					throw new this.SlothletError("HOOK_BEFORE_RETURNED_PROMISE", { id: hook.id, path });
				}

				// Check for short-circuit (hook returns value directly)
				if (result !== undefined && !Arrays.isArray(result)) {
					return { args, shortCircuit: true, value: result };
				}

				// Hook can modify args by returning array
				if (Arrays.isArray(result)) {
					args = result;
				}
			} catch (error) {
				// Execute error hooks for before hook failure
				const sourceInfo = failureSource(
					{ type: "before", subset: hook.subset, hook: hook.id, at: this.clock.now() },
					this.failureOf(error)
				);
				// Inside an around pipeline the observers sit OUTSIDE the around chain: the failure is
				// handed to the pipeline (which remembers where it came from) and propagates through
				// next() so an around hook can catch it. Error hooks and suppression apply only to what
				// finally escapes to the caller.
				if (errorSink) {
					errorSink(error, sourceInfo);
					throw error;
				}
				this.executeErrorHooks(path, error, sourceInfo, args, api, ctx);
				// Only throw if suppressErrors is false
				if (!this.suppressErrors) {
					throw error;
				}
				// Error suppressed - short-circuit with undefined
				return { args, shortCircuit: true, value: undefined };
			}
		}

		return { args, shortCircuit: false };
	}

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
	executeAfterHooks(path, result, args, api, ctx, errorSink) {
		const hooks = this.getHooksForPath("after", path);
		const originalResult = result;
		let currentResult = result;

		for (let ofIndex = 0, ofList = hooks; ofIndex < ofList.length; ofIndex++) {
			const hook = ofList[ofIndex];
			try {
				const hookContext = {
					path,
					args,
					result: currentResult,
					api,
					ctx,
					version: hook.version
				};
				const transformed = runtime_callHookHandler(hook, hookContext);

				// A thenable from a sync-pipeline after hook is the silent-corruption cell (#251): the
				// pending Promise would replace the result and surface as NaN far from the cause. It can
				// only happen for a handler the async detection cannot see (a plain function returning a
				// Promise) — fail loudly and name the fix instead of leaking.
				//
				// OBJECT-ONLY ON PURPOSE. Promise/A+ also counts a FUNCTION carrying `.then`, but here
				// that shape is load-bearing: an unmaterialized lazy CALLABLE wrapper answers `.then`
				// deliberately (awaiting one means "load now"), so widening this test to functions makes
				// every callable result look like a promise. Tried and measured — it breaks caller
				// attribution across the permission suites. Every `.then` test on a value path in this
				// codebase is object-only for the same reason; don't "fix" them.
				if (transformed && typeof transformed === "object" && typeof transformed.then === "function") {
					throw new this.SlothletError("HOOK_AFTER_RETURNED_PROMISE", { id: hook.id, path });
				}

				// Hook can transform result by returning a value
				if (transformed !== undefined) {
					currentResult = transformed;
				}
			} catch (error) {
				// Execute error hooks for after hook failure
				const sourceInfo = failureSource(
					{ type: "after", subset: hook.subset, hook: hook.id, at: this.clock.now() },
					this.failureOf(error)
				);
				// Inside an around pipeline the observers sit OUTSIDE the around chain: the failure is
				// handed to the pipeline (which remembers where it came from) and propagates through
				// next() so an around hook can catch it. Error hooks and suppression apply only to what
				// finally escapes to the caller.
				if (errorSink) {
					errorSink(error, sourceInfo);
					throw error;
				}
				this.executeErrorHooks(path, error, sourceInfo, args, api, ctx);
				// Only throw if suppressErrors is false
				if (!this.suppressErrors) {
					throw error;
				}
			}
		}

		// Return protocol object indicating modification status
		if (currentResult === originalResult) {
			return { modified: false };
		} else {
			return { modified: true, result: currentResult };
		}
	}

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
	async executeBeforeHooksAsync(path, args, api, ctx, errorSink) {
		const hooks = this.getHooksForPath("before", path);

		for (let ofIndex = 0, ofList = hooks; ofIndex < ofList.length; ofIndex++) {
			const hook = ofList[ofIndex];
			try {
				const raw = runtime_callHookHandler(hook, { path, args, api, ctx, version: hook.version });
				const result = raw && typeof raw === "object" && typeof raw.then === "function" ? await raw : raw;

				// Check for short-circuit (hook returns value directly)
				if (result !== undefined && !Arrays.isArray(result)) {
					return { args, shortCircuit: true, value: result };
				}

				// Hook can modify args by returning array
				if (Arrays.isArray(result)) {
					args = result;
				}
			} catch (error) {
				// Execute error hooks for before hook failure
				const sourceInfo = failureSource(
					{ type: "before", subset: hook.subset, hook: hook.id, at: this.clock.now() },
					this.failureOf(error)
				);
				// Inside an around pipeline the observers sit OUTSIDE the around chain: the failure is
				// handed to the pipeline (which remembers where it came from) and propagates through
				// next() so an around hook can catch it. Error hooks and suppression apply only to what
				// finally escapes to the caller.
				if (errorSink) {
					errorSink(error, sourceInfo);
					throw error;
				}
				this.executeErrorHooks(path, error, sourceInfo, args, api, ctx);
				// Only throw if suppressErrors is false
				if (!this.suppressErrors) {
					throw error;
				}
				// Error suppressed - short-circuit with undefined
				return { args, shortCircuit: true, value: undefined };
			}
		}

		return { args, shortCircuit: false };
	}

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
	async executeAfterHooksAsync(path, result, args, api, ctx, errorSink) {
		const hooks = this.getHooksForPath("after", path);
		const originalResult = result;
		let currentResult = result;

		for (let ofIndex = 0, ofList = hooks; ofIndex < ofList.length; ofIndex++) {
			const hook = ofList[ofIndex];
			try {
				const raw = runtime_callHookHandler(hook, { path, args, result: currentResult, api, ctx, version: hook.version });
				const transformed = raw && typeof raw === "object" && typeof raw.then === "function" ? await raw : raw;

				// Hook can transform result by returning a value
				if (transformed !== undefined) {
					currentResult = transformed;
				}
			} catch (error) {
				// Execute error hooks for after hook failure
				const sourceInfo = failureSource(
					{ type: "after", subset: hook.subset, hook: hook.id, at: this.clock.now() },
					this.failureOf(error)
				);
				// Inside an around pipeline the observers sit OUTSIDE the around chain: the failure is
				// handed to the pipeline (which remembers where it came from) and propagates through
				// next() so an around hook can catch it. Error hooks and suppression apply only to what
				// finally escapes to the caller.
				if (errorSink) {
					errorSink(error, sourceInfo);
					throw error;
				}
				this.executeErrorHooks(path, error, sourceInfo, args, api, ctx);
				// Only throw if suppressErrors is false
				if (!this.suppressErrors) {
					throw error;
				}
			}
		}

		// Return protocol object indicating modification status
		if (currentResult === originalResult) {
			return { modified: false };
		} else {
			return { modified: true, result: currentResult };
		}
	}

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
	observeThenable(thenable, onFulfilled, record, onUnviewable, then) {
		const fail = (error) => {
			record(error);
			throw error;
		};
		// A promise (a hook handler's, or one standing for the call's) is reacted to through its own `then`, once, as one
		// of slothlet's own reactions: what is handed on stands for it (#745).
		if (util.types.isPromise(thenable)) {
			const then = thenable.then;
			return ownDerive(thenable, onFulfilled, fail, (source, fulfilled, rejected) => ownReaction(then, source, fulfilled, rejected));
		}
		// The handed-in `then` is the one the call's result was checked with (#1341): reacting through it keeps the
		// read count at one, with the thenable as the receiver, as always.
		const observed = settleThenable(thenable, onFulfilled, fail, then);
		if (inheritsFrom(observed, Promise)) return observed.then(undefined, fail);
		return this.recordRejections(observed, record, onUnviewable);
	}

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
	recordRejections(thenable, record, onUnviewable) {
		const view = thenableView(thenable, onUnviewable, (value, target, threw) => {
			// A read of `then` that threw is rethrown, as every read of the view's members is.
			if (threw) throw value;
			if (typeof value !== "function") return value;
			return (onFulfilled, onRejected) =>
				Reflect.apply(value, target, [
					onFulfilled,
					(error) => {
						record(error);
						if (typeof onRejected === "function") return onRejected(error);
						throw error;
					}
				]);
		});
		return view === undefined ? thenable : view;
	}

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
	executeAroundChain(hooks, path, args, api, ctx, options) {
		const { core, isAsync, caller, entry, errorSink, runInCallerFlow, onUnobserved } = options;
		const count = hooks.length;

		// The stack is read from the failure's record, as the code it belongs to (#599).
		const sinkAround = (hook, error) =>
			errorSink(error, failureSource({ type: "around", subset: hook.subset, hook: hook.id, at: this.clock.now() }, this.failureOf(error)));

		// Any thenable a handler returns other than next()'s own (`next().then(check)`, or another): a rejection
		// of it is this hook's failure unless the target or an inner hook already reported it, which keeps its
		// source. It is reacted to as `await` would (see settleThenable): the caller gets what its `then` returns
		// (a thenable of the handler's own kind for one that returns its kind), or a native Promise settled by
		// its callbacks when it returns nothing to await.
		const observeReturnedThenable = (hook, result) =>
			this.observeThenable(
				result,
				(value) => value,
				(error) => sinkAround(hook, error),
				() =>
					onUnobserved({
						type: "around",
						subset: hook.subset,
						hook: hook.id,
						at: this.clock.now(),
						stack: undefined
					})
			);

		// Builds the single-use `next` for one hook invocation. `state.returned` records what `next`
		// handed back so the synchronous pipeline can tell whether `next()` returned a thenable.
		const makeNext = (hook, index, currentArgs, state, invoke) => (nextArgs) => {
			if (state.called) {
				throw new this.SlothletError("HOOK_AROUND_NEXT_CALLED_TWICE", { id: hook.id, path });
			}
			if (nextArgs !== undefined && !Arrays.isArray(nextArgs)) {
				throw new this.SlothletError("HOOK_AROUND_NEXT_INVALID_ARGS", { id: hook.id, path, received: typeof nextArgs });
			}
			state.called = true;
			const forwarded = nextArgs === undefined ? currentArgs : nextArgs;
			const rest = () => invoke(index + 1, forwarded);
			// A pinned handler runs as the module that registered it. The rest of the pipeline belongs
			// to the call being intercepted, so the target must see the call's own caller again.
			state.returned = runInCallerFlow && isCallerLocked(hook.handler) ? runInCallerFlow(rest) : rest();
			return state.returned;
		};

		if (isAsync) {
			// Each stage's promise stands for what it awaits, as a plain wrapper function's would (#745): the promise core
			// makes for the file's promise, and a hook's stage for what the hook returned. A hook that returns what
			// `next()` gave it as it is leaves its stage standing for the call's promise; one that returns anything else
			// (an `async` hook's own promise, a promise derived from `next()`'s) makes its stage, and the caller's
			// promise above it, stand for that promise instead. What a hook does with `next()`'s promise is its own
			// code: a reaction to it handles the call's promise, as a reaction to the file's own would.
			const invokeAsync = (index, currentArgs) => {
				const cell = { outer: undefined, source: undefined };
				const promise = index === count ? core(currentArgs, cell) : invokeHookAsync(index, currentArgs, cell);
				cell.outer = promise;
				if (cell.source !== undefined) joinClass(cell.source, promise);
				return promise;
			};
			const invokeHookAsync = async (index, currentArgs, cell) => {
				const hook = hooks[index];
				const state = { called: false, returned: undefined };
				const next = makeNext(hook, index, currentArgs, state, invokeAsync);
				try {
					const raw = runtime_callHookHandler(hook, { path, args: currentArgs, next, caller, entry, api, ctx, version: hook.version });
					if (!(raw && typeof raw === "object" && typeof raw.then === "function")) return raw;
					// A promise of a module's `Promise` subclass is awaited through its own `then`, as before, and stands for
					// nothing: the caller's promise is its stage's own.
					if (util.types.isPromise(raw) && Reflect.getPrototypeOf(raw) !== Promise.prototype) return await raw;
					cell.source = raw;
					return await ownAwaitable(raw, () => cell.outer);
				} catch (error) {
					sinkAround(hook, error);
					rejectsWith(cell.outer, error);
					throw error;
				}
			};
			return invokeAsync(0, args);
		}

		const invokeSync = (index, currentArgs) => {
			if (index === count) return core(currentArgs);
			const hook = hooks[index];
			const state = { called: false, returned: undefined };
			const next = makeNext(hook, index, currentArgs, state, invokeSync);
			try {
				const result = runtime_callHookHandler(hook, { path, args: currentArgs, next, caller, entry, api, ctx, version: hook.version });
				const returned = state.returned;
				// What `next()` handed back is passed through as it is, without a read of its `then`: a `then` that is a
				// getter runs when it is read, and plain JS reads it once, at the await (#1369).
				if (state.called && Objects.is(result, returned)) return result;
				// Object-only thenable test, as everywhere else on a value path: a lazy callable wrapper
				// answers `.then` on purpose (see executeAfterHooks).
				if (!(result && typeof result === "object" && typeof result.then === "function")) return result;
				// A thenable is accepted only when next() was called and itself returned one: the caller already
				// gets a thenable then, so whatever thenable the handler returns adds no asynchrony the target did not.
				if (!(state.called && returned && typeof returned === "object" && typeof returned.then === "function")) {
					throw new this.SlothletError("HOOK_AROUND_RETURNED_PROMISE", { id: hook.id, path });
				}
				return observeReturnedThenable(hook, result);
			} catch (error) {
				sinkAround(hook, error);
				throw error;
			}
		};
		return invokeSync(0, args);
	}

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
	executeAlwaysHooks(path, args, resultOrError, hasError = false, errors = [], api, ctx) {
		const hooks = this.getHooksForPath("always", path);

		for (let ofIndex = 0, ofList = hooks; ofIndex < ofList.length; ofIndex++) {
			const hook = ofList[ofIndex];
			try {
				runtime_callHookHandler(hook, {
					path,
					args,
					result: hasError ? undefined : resultOrError,
					errors: errors,
					api,
					ctx,
					version: hook.version
				});
			} catch (error) {
				// Execute error hooks for always hook failure
				const sourceInfo = failureSource(
					{ type: "always", subset: hook.subset, hook: hook.id, at: this.clock.now() },
					this.failureOf(error)
				);
				this.executeErrorHooks(path, error, sourceInfo, args, api, ctx);
			}
		}
	}

	/**
	 * The record of a failure (#599): the one kept for it, or — for a failure no record was kept for, such as one a
	 * hook's own code threw — a new one that reads it outside every instance, so code the error carries runs as no
	 * module and never as whoever is calling.
	 * @param {*} error - What was thrown or rejected with.
	 * @returns {FailureRecord} Its record.
	 * @public
	 */
	failureOf(error) {
		const kept = rememberedFailure(error);
		if (kept) return kept;
		const contextManager = this.slothlet.contextManager;
		const runAs = contextManager?.runDetached
			? (read, value) => contextManager.runDetached(read, undefined, [value])
			: (read, value) => read(value);
		return rememberFailure(error, failureRecord(error, runAs));
	}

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
	executeErrorHooks(path, error, source, args, api, ctx) {
		// Mark error as processed to prevent double-handling
		markHookProcessed(error);

		const hooks = this.getHooksForPath("error", path);
		// Read from the failure's record, as the code it belongs to, and only when a hook will receive it (#599).
		const errorType = hooks.length ? this.failureOf(error).typeOf(error) : "Error";

		for (let ofIndex = 0, ofList = hooks; ofIndex < ofList.length; ofIndex++) {
			const hook = ofList[ofIndex];
			try {
				runtime_callHookHandler(hook, {
					path,
					args,
					error,
					class: errorType,
					origin: source,
					at: this.clock.now(),
					api,
					ctx,
					version: hook.version
				});
			} catch (hookError) {
				// Error hooks errors are logged but don't propagate
				this.slothlet.debug("hooks", `Error hook failed for ${path}:`, hookError);
			}
		}
	}

	/**
	 * Parse a hook type/pattern string into its type and path pattern.
	 *
	 * The canonical form is `pattern:type` (path first), where `type` is the trailing token and
	 * one of the valid hook types (before/after/always/error/around) — e.g. `"math.*:before"`, `"**:error"`.
	 * This matches the suffix form used by permission rule targets, so a hook and the permission
	 * that gates it read identically.
	 *
	 * A type-first string (`"before:math.*"`) names no hook type at its end and is refused like any
	 * other string without one.
	 *
	 * @param {string} typePattern - Combined path pattern and type (e.g. "math.*:before").
	 * @returns {{ type: string, pattern: string }} Parsed hook type and path pattern.
	 * @private
	 */
	#parseTypePattern(typePattern) {
		if (typeof typePattern !== "string") {
			throw new this.slothlet.SlothletError("HOOK_PATTERN_INVALID", {
				received: typePattern,
				expected: "expected a string in the form 'pattern:type' (e.g. 'math.*:before')"
			});
		}

		const firstColon = StringMethods.indexOf(typePattern, ":");
		if (firstColon === -1) {
			throw new this.slothlet.SlothletError("HOOK_PATTERN_INVALID", {
				received: typePattern,
				expected: "missing ':' — use 'pattern:type' (e.g. 'math.*:before')"
			});
		}

		const lastColon = StringMethods.lastIndexOf(typePattern, ":");

		// Canonical suffix form: pattern:type — the trailing token is a known hook type.
		const trailing = StringMethods.substring(typePattern, lastColon + 1);
		if (SetMethods.has(this.#validTypes, trailing)) {
			const pattern = StringMethods.substring(typePattern, 0, lastColon);
			if (!pattern) {
				throw new this.slothlet.SlothletError("HOOK_PATTERN_INVALID", {
					received: typePattern,
					expected: "empty path pattern — use 'pattern:type' (e.g. 'math.*:before')"
				});
			}
			return { type: trailing, pattern };
		}

		// The string does not end with a hook type.
		throw new this.slothlet.SlothletError("HOOK_PATTERN_INVALID", {
			received: typePattern,
			expected: `no hook type found — end with one of: ${ArrayMethods.join(setToArray(this.#validTypes), ", ")} (e.g. 'math.*:before')`
		});
	}

	/**
	 * Compile a glob pattern into a matcher function.
	 * Delegates to the shared pattern-matcher utility.
	 *
	 * @param {string} pattern - Glob pattern to compile
	 * @returns {function} Matcher function that takes a path and returns boolean
	 * @private
	 */
	#compilePattern(pattern) {
		return compilePattern(pattern, {
			onMaxDepth: (maxDepth) => {
				throw new this.SlothletError("HOOK_BRACE_EXPANSION_MAX_DEPTH", { depth: maxDepth });
			}
		});
	}

	/**
	 * The source file slothlet recorded for the leaf at an exact api path: the ownership registry's entry
	 * for the path's current owner, so it follows reload, remove and re-add (#995).
	 *
	 * @param {string} apiPath - Exact API path.
	 * @returns {string|null} The recorded file, or null when the path has no owner or its owner no file
	 *   (an in-memory leaf, a path not loaded yet). Null means no self-hook bypass.
	 * @private
	 */
	#recordedFilePath(apiPath) {
		return this.slothlet.handlers?.ownership?.getCurrentOwner(apiPath)?.filePath ?? null;
	}

	/**
	 * Refuse a path pattern naming a segment no api path can hold (`__proto__`, `constructor`, `prototype`), the same
	 * set a mount path refuses. Every entry point that takes a pattern calls it, so a hook can never be keyed by one.
	 * @param {*} pattern - The pattern as given; anything that is not a string is left to the caller's own checks.
	 * @returns {void}
	 * @throws {SlothletError} API_PATH_INVALID naming the segment and its index.
	 * @private
	 */
	#assertPathablePattern(pattern) {
		const found = unsafeSegmentOf(pattern);
		if (found === null) return;
		throw new this.slothlet.SlothletError("API_PATH_INVALID", {
			path: segmentsOf(pattern),
			reason: translate("HOOK_PATTERN_REASON_UNPATHABLE_SEGMENT"),
			index: found.index,
			segment: found.segment
		});
	}

	/**
	 * Whether a hook path pattern contains glob/negation metacharacters (so it can match more than
	 * one concrete path). Concrete patterns are permission-checked at registration (fail-fast); glob
	 * patterns defer entirely to the per-path fire-time check in {@link getHooksForPath}.
	 *
	 * @param {string} pattern - Hook path pattern.
	 * @returns {boolean} True if the pattern contains `*`, `?`, `{`, or `!`.
	 * @private
	 */
	#isGlobPattern(pattern) {
		return RegExpMethods.exec(/[*?{!]/, pattern) !== null;
	}

	/**
	 * Get the pattern compilation function for diagnostic purposes.
	 * Only exposed when diagnostics mode is enabled.
	 *
	 * @returns {function} The pattern compilation function
	 * @internal
	 */
	getCompilePatternForDiagnostics() {
		return FunctionMethods.bind(this.#compilePattern, this);
	}

	/**
	 * Generate a unique hook ID: one no hook or version group holds. A reload carries hooks into a new manager under
	 * the ids they had, and a caller may pick an id of the generated form, so the counter alone does not ensure that.
	 *
	 * @returns {string} Generated ID
	 * @private
	 */
	#generateId() {
		let id;
		do id = `hook-${++this.#idCounter}`;
		while (MapMethods.has(this.#byId, id) || this.#isGroupId(id));
		return id;
	}

	/**
	 * Whether an id is already claimed as a version-dispatch GROUP id.
	 *
	 * A group id names a registration but is not a hook, so it never appears in the `#byId`
	 * index — only its `id::tag` members do, each carrying `groupId`. The duplicate-id check
	 * consults this so a group id cannot later be reused by an ordinary hook.
	 *
	 * @param {string} id - Candidate hook id.
	 * @returns {boolean} True when some registered hook belongs to a group of that id.
	 * @private
	 */
	#isGroupId(id) {
		for (const hook of mapValues(this.#byId)) {
			if (hook.groupId === id) return true;
		}
		return false;
	}

	/**
	 * Remove a specific hook from storage.
	 *
	 * @param {object} hook - Hook object to remove
	 * @private
	 */
	#removeHook(hook) {
		const typeIndex = this.#hooks[hook.type];
		const subsetIndex = typeIndex[hook.subset];
		const patternHooks = subsetIndex[hook.pattern];

		// Invariant: patternHooks must always exist — on() writes to both #byId and
		// #hooks[type][subset][pattern] atomically. A missing key means #byId and
		// #hooks are desynced, which indicates a bug in this class.
		// unreachable via tests (2026-03-04): #private fields prevent external
		// mutation; on() creates the array before writing to #byId so no public
		// path can produce a missing patternHooks key.
		/* v8 ignore if */
		if (!patternHooks) {
			throw new this.slothlet.SlothletError("INTERNAL_HOOK_STATE_CORRUPT", {
				id: hook.id,
				type: hook.type,
				subset: hook.subset,
				pattern: hook.pattern,
				detail: "patternHooks array missing from subsetIndex — #byId and #hooks are desynced"
			});
		}

		const index = ArrayMethods.indexOf(patternHooks, hook);

		// Invariant: hook object must be in patternHooks — on() pushes the exact object
		// reference that it stores in #byId. If not found, internal state is corrupt.
		// unreachable via tests (2026-03-04): on() pushes the identical object
		// reference; no public path splices the array without clearing #byId,
		// so indexOf always finds the hook and index === -1 is never true.
		/* v8 ignore if */
		if (index === -1) {
			throw new this.slothlet.SlothletError("INTERNAL_HOOK_STATE_CORRUPT", {
				id: hook.id,
				type: hook.type,
				subset: hook.subset,
				pattern: hook.pattern,
				detail: "hook object not found in patternHooks array — #byId and #hooks are desynced"
			});
		}

		listSplice(patternHooks, index, 1);

		// Clean up empty pattern arrays
		if (patternHooks.length === 0) {
			delete subsetIndex[hook.pattern];
		}

		MapMethods.delete(this.#byId, hook.id);

		// Removal can change any matching path's dispatch strategy.
		this.#bumpEpoch();
	}

	/**
	 * Set enabled state for hooks matching filter.
	 *
	 * @param {object} filter - Filter criteria
	 * @param {boolean} enabled - New enabled state
	 * @returns {number} Number of hooks affected
	 * @private
	 */
	#setEnabledState(filter, enabled) {
		let affected = 0;
		let flipped = 0;
		if (!filter.id) this.#assertPathablePattern(filter.pattern);

		// Filter by ID (fast path)
		if (filter.id) {
			const hook = MapMethods.get(this.#byId, filter.id);
			if (hook) {
				// Enabled-state is part of what #matchHooksForPath selects on, so a cached dispatch
				// strategy is stale the moment it flips. Without this, disable({ id }) on the only
				// async hook left the path promoted — the call kept returning a Promise for a target
				// whose async hook no longer fires. `affected` still counts what MATCHED, so the
				// return value is unchanged; only the invalidation keys off a real flip.
				if (hook.enabled !== enabled) {
					hook.enabled = enabled;
					this.#bumpEpoch();
				}
				affected = 1;
			}
			return affected;
		}

		// Filter by type and/or pattern
		const types = filter.type ? [filter.type] : setToArray(this.#validTypes);

		for (let ofIndex = 0, ofList = types; ofIndex < ofList.length; ofIndex++) {
			const type = ofList[ofIndex];
			const typeIndex = this.#hooks[type];

			for (let ofIndex = 0, ofList = HOOK_SUBSETS; ofIndex < ofList.length; ofIndex++) {
				const subset = ofList[ofIndex];
				const subsetIndex = typeIndex[subset];

				// If pattern filter provided, only affect that pattern
				if (filter.pattern) {
					const patternHooks = subsetIndex[filter.pattern] || [];
					for (let i = 0; i < patternHooks.length; i++) {
						const hook = patternHooks[i];
						if (hook.enabled !== enabled) {
							hook.enabled = enabled;
							flipped++;
						}
						affected++;
					}
				} else {
					// Affect all patterns in this subset
					for (const pattern in subsetIndex) {
						const patternHooks = subsetIndex[pattern];
						for (let i = 0; i < patternHooks.length; i++) {
							const hook = patternHooks[i];
							if (hook.enabled !== enabled) {
								hook.enabled = enabled;
								flipped++;
							}
							affected++;
						}
					}
				}
			}
		}

		// Enable/disable changes which hooks match, so cached strategies are stale — but only when
		// something actually flipped. A filter that matched nothing — or matched only hooks already
		// in the requested state — leaves every matching set as it was, and a recompute there would
		// penalise defensive enable/disable calls. `affected` still counts matches for the return
		// value; invalidation keys off real flips, exactly as the by-id fast path above does.
		if (flipped > 0) this.#bumpEpoch();
		return affected;
	}

	/**
	 * Serialize a hook object for external consumption.
	 * Removes internal fields and makes it safe to return.
	 *
	 * @param {object} hook - Internal hook object
	 * @returns {object} Serialized hook object
	 * @private
	 */
	#serializeHook(hook) {
		return {
			id: hook.id,
			type: hook.type,
			pattern: hook.pattern,
			priority: hook.priority,
			subset: hook.subset,
			enabled: hook.enabled,
			lockCaller: hook.lockCaller
			// Don't expose: handler, _compiled
		};
	}

	/**
	 * Export all registered hooks (including handler closures) so they can be
	 * re-registered on a fresh HookManager instance after a full reload.
	 *
	 * @returns {Array<object>} Snapshot of all current hook registrations.
	 * @public
	 */
	exportHooks() {
		const registrations = [];
		for (const hook of mapValues(this.#byId)) {
			listPush(registrations, {
				// Emit the canonical suffix form so reload replay (importHooks → on()) does not trip
				// the prefix-form deprecation warning on slothlet's own re-registered hooks.
				typePattern: `${hook.pattern}:${hook.type}`,
				handler: hook.handler,
				options: {
					id: hook.id,
					priority: hook.priority,
					subset: hook.subset,
					// Preserve an explicit opt-out across reload. The exported handler is
					// already in final form (pinned handlers carry ____slothletOriginal, so
					// re-registration is idempotent), so this only keeps the hook object's
					// lockCaller flag accurate for introspection.
					pin: hook.lockCaller,
					// Preserve async-ness across reload: a handler declared `{ async: true }` for a
					// detection blind spot must not silently demote to the sync pipeline at replay —
					// exactly the stale-strategy class the epoch cache exists to prevent.
					async: hook.handlerIsAsync
				},
				// Owner identity travels OUTSIDE `options` so importHooks can restore it through the
				// private REPLAY_IDENTITY channel — on() never reads identity from public options. This
				// preserves the original module attribution across reload (the ALS context is gone at
				// replay) without exposing a spoofable public knob (#138 review).
				ownerPath: hook.ownerPath,
				ownerModule: hook.ownerModule,
				// Version-dispatched entries replay literally (the stored pattern is already the
				// physical `tag.pattern`); the binding travels outside options for the same
				// non-spoofable reason and is re-stamped through the private channel (#250).
				version: hook.version,
				groupId: hook.groupId,
				ownerFilePath: hook.ownerFilePath,
				// A registration's ceiling (#597) travels with its owner, through the same private channel.
				ownerCeilings: hook.ownerCeilings,
				// Whether it was registered on a leaf in its owner's own file (#995), through the same private channel.
				ownFile: hook.ownFile === true,
				enabled: hook.enabled
			});
		}
		return registrations;
	}

	/**
	 * Re-register hooks exported by {@link exportHooks} into this (new) instance.
	 * Called after a full `api.slothlet.reload()` to restore user-registered hooks.
	 *
	 * @param {Array<object>} registrations - Snapshot returned by exportHooks().
	 * @returns {void}
	 * @public
	 */
	importHooks(registrations) {
		const written = writeTarget(this);
		if (written !== this) return written.importHooks(registrations);
		if (!Arrays.isArray(registrations)) return;
		for (let ofIndex = 0, ofList = registrations; ofIndex < ofList.length; ofIndex++) {
			const reg = ofList[ofIndex];
			// Restore the original owner identity through the private channel (public options can't set it).
			this.on(reg.typePattern, reg.handler, {
				...reg.options,
				[REPLAY_IDENTITY]: {
					ownerPath: reg.ownerPath ?? null,
					ownerFilePath: reg.ownerFilePath ?? null,
					ownerModule: reg.ownerModule ?? null,
					ownerCeilings: reg.ownerCeilings ?? [],
					ownFile: reg.ownFile === true
				},
				// Re-stamp a version-dispatched member's binding so remove-by-group and the
				// fire-time version signal survive reload (#250).
				...(reg.version != null ? { [VERSION_BINDING]: { groupId: reg.groupId, version: reg.version } } : {})
			});
			if (!reg.enabled) {
				this.disable({ id: reg.options.id });
			}
		}
	}

	/**
	 * A copy of this manager for a `run()` / `scope()` (see `FORK` in `helpers/flow-stores`): its hooks, their enabled
	 * states, the path filter and the pin switch, which later changes to either leave the other as it is. Each hook
	 * record is copied (enable / disable change a record); the per-path strategies are worked out again.
	 * @returns {HookManager} The copy.
	 * @internal
	 */
	[FORK]() {
		forkingFrom = this;
		return new HookManager(this.slothlet);
	}

	/**
	 * Fill a new manager from the one it is a copy of (see {@link HookManager#[FORK]}).
	 * @param {HookManager} from - The manager copied.
	 * @returns {void}
	 * @private
	 */
	#copyFrom(from) {
		this.enabled = from.enabled;
		this.defaultPattern = from.defaultPattern;
		this.suppressErrors = from.suppressErrors;
		this.pinEnforced = from.pinEnforced;
		this.enabledPatterns = setFrom(setToArray(from.enabledPatterns));
		this.patternFilterActive = from.patternFilterActive;
		this.hooks = mapFrom(mapEntriesToArray(from.hooks));
		this.registrationOrder = from.registrationOrder;
		// What was reported is reported once, whichever copy reports it.
		this.reportedErrors = from.reportedErrors;
		this.#idCounter = from.#idCounter;
		for (let typeIndex = 0, types = Objects.keys(from.#hooks); typeIndex < types.length; typeIndex++) {
			const type = types[typeIndex];
			for (let subsetIndex = 0, subsets = Objects.keys(from.#hooks[type]); subsetIndex < subsets.length; subsetIndex++) {
				const subset = subsets[subsetIndex];
				const source = from.#hooks[type][subset];
				const copy = this.#hooks[type][subset];
				for (let patternIndex = 0, patterns = Objects.keys(source); patternIndex < patterns.length; patternIndex++) {
					const pattern = patterns[patternIndex];
					copy[pattern] = mapList(source[pattern], (hook) => {
						const own = { ...hook };
						MapMethods.set(this.#byId, own.id, own);
						return own;
					});
				}
			}
		}
	}

	/**
	 * Cleanup hook manager on shutdown.
	 * @public
	 */
	async shutdown() {
		// The instance's teardown of its own handler: the copies that hold it keep theirs.
		writeTarget(this, true);
		// Clear all hooks
		this.#hooks = emptyHookIndex();
		MapMethods.clear(this.#byId);
		MapMethods.clear(this.#mayMatchCache);
		this.#idCounter = 0;
	}
}
