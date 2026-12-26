/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/eventtarget-context.mjs
 *	@Date: 2026-07-30T12:00:00-07:00 (1785438000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:23:32-08:00 (1796124212)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Carries the registering module's context across `EventTarget` listeners.
 * @module @cldmv/slothlet/helpers/eventtarget-context
 * @internal
 *
 * @description
 * `EventTarget` is the event boundary a browser actually uses, and the `EventEmitter` patch says
 * nothing about it. A listener runs after the call that registered it has returned, which costs both
 * runtimes something different:
 *
 * - **async** — the AsyncLocalStorage store is gone, so `self` inside a listener throws
 *   `CONTEXT_NOT_ACTIVE_SELF`. Capturing an `AsyncResource` at registration restores it, the
 *   same fix `EventEmitter` already gets.
 * - **live** — the caller field has unwound, and enforcement reads an absent caller as host-initiated
 *   and exempt. So a module reached denied targets from inside a listener the host dispatched.
 *
 * Both come from the same root cause and both are fixed by capturing at registration, which is the
 * only point where the information exists.
 *
 * Wrapping a listener has a cost the patch has to pay back: the DOM identifies a listener by its
 * callback reference, so `removeEventListener(type, original)` has to keep working, and a repeated
 * `addEventListener` with the same `(type, callback, capture)` triple has to stay the no-op the spec
 * promises. Both are handled by tracking the wrapper per triple and reusing it.
 *
 * This closes the boundary for cooperative code. It is not a sandbox — a module can reach an
 * unpatched `addEventListener` through another realm (an iframe's `contentWindow`). See
 * `docs/PERMISSIONS.md` on what the live runtime does and does not bound.
 */

import { AsyncResource } from "#helpers/platform";
import { anyAsyncInstance } from "#helpers/flow-stores";
import { holdForCurrentFlow, pinToCurrentCaller } from "#helpers/caller-pinning";
import { releaseWhenCollected } from "#helpers/flow-stores";
import { openLayer, closeLayer, holdsValue, markLayer, matchShape } from "#helpers/boundary-patch-layers";
import {
	Boolean,
	EventTarget,
	FinalizationRegistry,
	FinalizationRegistryMethods,
	FunctionMethods,
	Map,
	mapEntries,
	MapMethods,
	String,
	WeakMap,
	WeakMapMethods
} from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * Wrappers in use, per target.
 *
 * Shape: `WeakMap<target, Map<"type capture", Map<listener, wrapper>>>`. One wrapper per
 * `(type, callback, capture)` triple, which is exactly how the DOM identifies a listener — so a
 * repeated `addEventListener` finds the existing wrapper and the DOM discards the duplicate, and
 * `removeEventListener` can resolve the original back to what was actually attached. Weak on the
 * target so tracking never keeps a detached node alive.
 *
 * @type {WeakMap<object, Map<string, Map<object, Function>>>}
 * @private
 */
const wrappers = new WeakMap();

/**
 * The original methods and the patches installed over them, so {@link disableEventTargetPatching}
 * can put back only what it actually replaced.
 * @type {Map<string, {layer: {active: boolean, below: Function}, patch: Function}>}
 * @private
 */
const originalMethods = new Map();

/**
 * The `removeEventListener` patch {@link disableEventTargetPatching} left in place, because listeners it wrapped were
 * still attached: code that took one on removes it by the listener it passed, so the patch stays until the last of them
 * is gone, and then puts back what it wrapped (see {@link runtime_forgetWrapper}). Null when there is none.
 * @type {{layer: {active: boolean, below: Function}, patch: Function}|null}
 * @private
 */
let lingeringRemove = null;

/**
 * What to tell once {@link lingeringRemove} has put back what it wrapped: the patch manager's `settled` for this
 * patch (see `helpers/patch-system`), handed to {@link disableEventTargetPatching}. Null when nothing waits on it.
 * @type {?function(): void}
 * @private
 */
let lingeringSettled = null;

/**
 * How many wrapped listeners are attached now: each is counted from the registration that made its wrapper until it
 * is removed, runs as a `once` listener, is taken off by its `signal`, or is collected with its target.
 * @type {number}
 * @private
 */
let attachedWrappers = 0;

/**
 * Counts a wrapper as gone when its target is collected with it still attached: nothing can remove it then.
 * @type {FinalizationRegistry|null}
 * @private
 */
// slothlet's intrinsics take FinalizationRegistry as they load, so slothlet does not load where it is missing; the null
// arm guards a copy of this file loaded on its own.
const COLLECTED_WRAPPERS =
	typeof FinalizationRegistry === "function" ? new FinalizationRegistry(() => runtime_wrapperGone()) : /* v8 ignore next */ null;

/**
 * How many wrapped listeners are attached now (see {@link attachedWrappers}): while any is, a `removeEventListener`
 * patch stays in place after the patching is turned off (#1076).
 * @returns {number} The count.
 * @private
 */
function eventTargetPending() {
	return attachedWrappers;
}

/**
 * Count a wrapper as attached (see {@link attachedWrappers}).
 * @param {Function} wrapper - The wrapper, just made.
 * @returns {void}
 * @private
 */
function runtime_countWrapper(wrapper) {
	attachedWrappers++;
	// Null only without FinalizationRegistry (see COLLECTED_WRAPPERS).
	/* v8 ignore else */
	if (COLLECTED_WRAPPERS !== null) FinalizationRegistryMethods.register(COLLECTED_WRAPPERS, wrapper, undefined, wrapper);
}

/**
 * One wrapped listener fewer is attached: once none is left, a `removeEventListener` patch left in place after the
 * patching was turned off puts back what it wrapped (see {@link disableEventTargetPatching}).
 * @returns {void}
 * @private
 */
function runtime_wrapperGone() {
	attachedWrappers--;
	if (attachedWrappers === 0 && lingeringRemove !== null) {
		const { layer, patch } = lingeringRemove;
		lingeringRemove = null;
		const restore = closeLayer(layer);
		if (holdsValue(EventTarget.prototype, "removeEventListener", patch)) EventTarget.prototype.removeEventListener = restore;
		const settled = lingeringSettled;
		lingeringSettled = null;
		if (settled !== null) settled();
	}
}

/**
 * Take a wrapper off the tracking when it is no longer attached, if it is still the one tracked for its listener.
 * @param {Map<*, Function>} byListener - The wrappers registered for the listener's type and capture on its target.
 * @param {Function|object} listener - The listener.
 * @param {Function} wrapper - Its wrapper.
 * @returns {void}
 * @private
 */
function runtime_forgetWrapper(byListener, listener, wrapper) {
	if (MapMethods.get(byListener, listener) !== wrapper) return;
	MapMethods.delete(byListener, listener);
	if (COLLECTED_WRAPPERS !== null) FinalizationRegistryMethods.unregister(COLLECTED_WRAPPERS, wrapper);
	runtime_wrapperGone();
}

/**
 * `removeEventListener` as it is under this copy's patch, also while that patch lingers (see {@link lingeringRemove}).
 * @returns {Function|undefined} The method.
 * @private
 */
function runtime_removeBelow() {
	return (MapMethods.get(originalMethods, "removeEventListener") ?? lingeringRemove)?.layer.below;
}

/**
 * The `signal` option of the registration the platform is making right now, if any (see {@link runtime_patchAdd}).
 * @type {*}
 * @private
 */
let registeringSignal = undefined;

/**
 * How many `on<event>` property assignments are being made right now (see {@link asPlatformRegistration}).
 * @type {number}
 * @private
 */
let platformRegistrations = 0;

/**
 * Make an `on<event>` property assignment through the platform's own setter. A platform that implements the property
 * with a listener of its own (Node registers one through `addEventListener`) registers it as it is: the handler the
 * property holds is carried and counted by the property's patch (see `helpers/eventtarget-property-context`), and the
 * platform's listener, which serves whichever handler the property holds at the time, is no one's work.
 * @param {Function} set - The platform's setter.
 * @param {object} target - The target.
 * @param {*} value - The value assigned.
 * @returns {*} What the setter returns.
 * @internal
 */
export function asPlatformRegistration(set, target, value) {
	platformRegistrations++;
	try {
		return FunctionMethods.call(set, target, value);
	} finally {
		platformRegistrations--;
	}
}

/**
 * Whether `EventTarget.prototype` is currently patched.
 * @type {boolean}
 * @private
 */
let isPatchingEnabled = false;

/**
 * Build the tracking key for a listener triple.
 *
 * The third `addEventListener` argument is either a boolean capture flag or an options object, and
 * the capture flag is part of a listener's identity — the same callback registered with and without
 * capture is two listeners.
 *
 * @param {string} type - Event type.
 * @param {boolean|object} [options] - Capture flag or listener options.
 * @returns {string} Key combining type and capture.
 * @private
 */
function runtime_trackingKey(type, options) {
	const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
	return `${String(type)}\u0000${capture ? "1" : "0"}`;
}

/**
 * Wrap a listener so it runs in the context that registered it.
 *
 * Handles both listener forms the DOM accepts. The object form's `handleEvent` is looked up at
 * dispatch time rather than captured, matching the spec — consumers do swap it between events.
 *
 * @param {Function|object} listener - Listener being registered.
 * @returns {Function} Wrapper to attach in its place.
 * @private
 */
function runtime_wrapListener(listener) {
	// Restores the AsyncLocalStorage store active right now when the listener later runs. Null in a
	// browser, where `async_hooks` does not exist — there the pinning below is the whole mechanism.
	// Browser arm: without `async_hooks` there is nothing to capture, and the pinning below is the whole
	// mechanism. Not takeable from a Node run for the same reason as the EventEmitter helper.
	// Made only while an instance on the async runtime is up, the one runtime with a store to carry: none on the live
	// runtime alone, which carries the caller by pinning below.
	const resource = AsyncResource && anyAsyncInstance() ? new AsyncResource("slothlet-event-target-listener") : null;

	// Bind to whoever is registering, for the runtime the AsyncResource capture does not serve. Done
	// here because this is when the registering module is the executing one.
	const invoke =
		typeof listener === "function"
			? pinToCurrentCaller(listener)
			: pinToCurrentCaller(function (event) {
					return listener.handleEvent(event);
				});

	// Registered in a run() / scope(), the listener is the run's work until it is removed (or, registered `once`, has
	// run): counted here on the live runtime, and through its resource on the async runtime.
	let release = holdForCurrentFlow();
	let destroyable = resource;

	const runtime_wrappedListener = function (event) {
		try {
			/* v8 ignore if -- the no-AsyncResource (browser) path; see the capture above. */
			if (!resource) return FunctionMethods.call(invoke, this, event);
			return resource.runInAsyncScope(() => FunctionMethods.call(invoke, this, event), this);
		} finally {
			if (runtime_wrappedListener.____slothletOnce) runtime_wrappedListener.____slothletDone();
		}
	};

	runtime_wrappedListener.____slothletOriginal = listener;
	runtime_wrappedListener.____slothletOnce = false;
	runtime_wrappedListener.____slothletDone = () => {
		if (release !== null) {
			const held = release;
			release = null;
			held();
		}
		if (destroyable !== null) {
			const own = destroyable;
			destroyable = null;
			own.emitDestroy();
		}
	};
	// A target collected with the listener still on it can never call it: the work it was for the run is done then.
	releaseWhenCollected(runtime_wrappedListener, release);
	return runtime_wrappedListener;
}

/**
 * Whether this listener needs wrapping at all.
 *
 * @param {*} listener - Value passed as the listener.
 * @returns {boolean} True when it is a listener worth wrapping.
 * @private
 */
function runtime_shouldWrap(listener) {
	// `null` is legal and ignored by the DOM; anything else non-listener-shaped is the host's problem
	// to reject, and passing it through unchanged keeps that error identical to the unpatched one.
	if (typeof listener === "function") return !listener.____slothletOriginal;
	if (listener && typeof listener.handleEvent === "function") return true;
	return false;
}

/**
 * End a wrapped listener's work when the `signal` it was registered with aborts: the platform takes the listener off
 * then (or never adds it, when the signal has aborted already). Each registration with a signal listens to it, since
 * any of them takes the listener off. The listener this adds to the signal is added with the method below this patch,
 * and taken off the signal again once the wrapper's work has ended some other way.
 *
 * @param {*} signal - The `signal` option.
 * @param {Map<*, Function>} byListener - The wrappers registered for the listener's type and capture on its target.
 * @param {Function|object} listener - The listener.
 * @param {Function} wrapper - Its wrapper.
 * @param {boolean} fresh - Whether this call made the wrapper (no registration of the listener was in place).
 * @param {Function} add - `addEventListener` below this patch.
 * @returns {void}
 * @private
 */
function runtime_endOnAbort(signal, byListener, listener, wrapper, fresh, add) {
	if (signal === null || typeof signal !== "object" || typeof wrapper.____slothletDone !== "function") return;
	const end = () => {
		runtime_forgetWrapper(byListener, listener, wrapper);
		wrapper.____slothletDone();
	};
	if (signal.aborted === true) {
		// Refused: a registration of the listener already in place stays, a new one was never made.
		if (fresh) end();
		return;
	}
	const onAbort = () => end();
	FunctionMethods.call(add, signal, "abort", onAbort, { __proto__: null, once: true });
	const done = wrapper.____slothletDone;
	wrapper.____slothletDone = () => {
		wrapper.____slothletDone = done;
		const remove = runtime_removeBelow();
		if (typeof remove === "function") FunctionMethods.call(remove, signal, "abort", onAbort);
		done();
	};
}

/**
 * Patch `addEventListener` to attach a context-restoring wrapper.
 * @returns {void}
 * @private
 */
function runtime_patchAdd() {
	// Shared with any other copy of slothlet in the realm (see boundary-patch-layers).
	const layer = openLayer(EventTarget.prototype.addEventListener);
	const original = layer.below;

	const patch = function (type, listener, options) {
		// Disabled under another copy's patch: register as given. So is the listener the platform puts on a `signal` while
		// it registers a listener with that signal (Node does so through this method): it only takes that listener off,
		// and is no work of the code registering it.
		if (
			!layer.active ||
			!runtime_shouldWrap(listener) ||
			platformRegistrations !== 0 ||
			(this === registeringSignal && this !== undefined && type === "abort")
		)
			return FunctionMethods.call(original, this, type, listener, options);

		const key = runtime_trackingKey(type, options);
		let byKey = WeakMapMethods.get(wrappers, this);
		if (!byKey) {
			byKey = new Map();
			WeakMapMethods.set(wrappers, this, byKey);
		}
		let byListener = MapMethods.get(byKey, key);
		if (!byListener) {
			byListener = new Map();
			MapMethods.set(byKey, key, byListener);
		}

		// Reuse the existing wrapper for a repeated registration. A fresh one would be a different
		// reference, so the DOM would treat it as a second listener and the callback would run twice
		// where the spec says the duplicate is ignored.
		let wrapper = MapMethods.get(byListener, listener);
		const fresh = !wrapper;
		if (fresh) {
			wrapper = runtime_wrapListener(listener);
			// A `once` listener the target drops after it runs: the work it was for a run ends then, and a later
			// registration makes a fresh wrapper.
			if (typeof options === "object" && options !== null && options.once) {
				wrapper.____slothletOnce = true;
				const own = wrapper;
				const done = own.____slothletDone;
				own.____slothletDone = () => {
					runtime_forgetWrapper(byListener, listener, own);
					done();
				};
			}
			MapMethods.set(byListener, listener, wrapper);
			runtime_countWrapper(wrapper);
		}

		const signal = typeof options === "object" && options !== null ? options.signal : undefined;
		const outer = registeringSignal;
		registeringSignal = signal;
		let result;
		try {
			result = FunctionMethods.call(original, this, type, wrapper, options);
		} finally {
			registeringSignal = outer;
		}
		// A `signal` takes the listener off when it aborts, without a removeEventListener() call slothlet sees in every
		// host: the work it was for a run ends then too.
		if (signal !== undefined) runtime_endOnAbort(signal, byListener, listener, wrapper, fresh, original);
		return result;
	};

	matchShape(patch, original);
	markLayer(patch, layer);
	EventTarget.prototype.addEventListener = patch;
	MapMethods.set(originalMethods, "addEventListener", { layer, patch });
}

/**
 * Patch `removeEventListener` to resolve the original listener back to its wrapper.
 * @returns {void}
 * @private
 */
function runtime_patchRemove() {
	const layer = openLayer(EventTarget.prototype.removeEventListener);
	const original = layer.below;

	// Not gated on the layer: a listener this copy wrapped while active must still resolve back to its
	// wrapper after the copy disabled, or it could never be removed.
	const patch = function (type, listener, options) {
		const byKey = WeakMapMethods.get(wrappers, this);
		const byListener = byKey == null ? undefined : MapMethods.get(byKey, runtime_trackingKey(type, options));
		const wrapper = byListener == null ? undefined : MapMethods.get(byListener, listener);
		if (!wrapper) return FunctionMethods.call(original, this, type, listener, options);

		runtime_forgetWrapper(byListener, listener, wrapper);
		const result = FunctionMethods.call(original, this, type, wrapper, options);
		wrapper.____slothletDone?.();
		return result;
	};

	matchShape(patch, original);
	markLayer(patch, layer);
	EventTarget.prototype.removeEventListener = patch;
	MapMethods.set(originalMethods, "removeEventListener", { layer, patch });
}

/**
 * Enable context propagation through `EventTarget` listeners.
 *
 * Called once globally when the first instance is created; later calls are ignored, matching how
 * EventEmitter patching behaves.
 *
 * @returns {void}
 * @public
 */
function enableEventTargetPatching() {
	// A host without a global `EventTarget` has no boundary to patch. Both Node and every browser
	// provide one, so this is purely a guard against an exotic embedder.
	/* v8 ignore if */
	if (typeof EventTarget !== "function") return;
	if (isPatchingEnabled) return;

	runtime_patchAdd();
	// The patch left in place for listeners still attached since the patching was last on serves again: a second one
	// over it would only pass their removal down to it.
	if (lingeringRemove !== null) {
		MapMethods.set(originalMethods, "removeEventListener", lingeringRemove);
		lingeringRemove = null;
		lingeringSettled = null;
	} else runtime_patchRemove();

	isPatchingEnabled = true;
}

/**
 * Restore the original `EventTarget` methods.
 *
 * What is in flight is let finish: while listeners added under the patch are still attached (a `fetch` in flight puts
 * one on its signal, and takes it off when it finishes), the `removeEventListener` patch stays, so they are still
 * removed by the listener code passed. It puts back what it wrapped once the last of them is gone (#1076).
 *
 * Restores a method only when the patch installed here is still in place, so anything that replaced
 * it afterwards keeps ownership of its own restore. A patch left in place passes through from then
 * on, and a restore puts back what is under every such patch (see boundary-patch-layers).
 *
 * @param {{settled?: function(): void}} [context] - From the patch manager: `settled` is called once a
 *   `removeEventListener` patch left in place has put back what it wrapped.
 * @returns {void}
 * @public
 */
function disableEventTargetPatching(context) {
	if (!isPatchingEnabled) return;

	for (const ofEntry of mapEntries(originalMethods)) {
		const name = ofEntry[0];
		const { layer, patch } = ofEntry[1];
		// The layer stays active: a patch another copy put over this one still hands it the removals it resolves.
		if (name === "removeEventListener" && attachedWrappers !== 0) {
			lingeringRemove = ofEntry[1];
			lingeringSettled = typeof context?.settled === "function" ? context.settled : null;
			continue;
		}
		const restore = closeLayer(layer);
		if (holdsValue(EventTarget.prototype, name, patch)) EventTarget.prototype[name] = restore;
	}

	MapMethods.clear(originalMethods);
	isPatchingEnabled = false;
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["slothlet", "lib/patches/event-target"]))
		throw ownBindingsRefusal("lib/helpers/eventtarget-context", import.meta.url);
	if (consumer === "lib/patches/event-target") return { disableEventTargetPatching, enableEventTargetPatching, eventTargetPending };
	return { disableEventTargetPatching, enableEventTargetPatching };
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
/** @type {typeof enableEventTargetPatching} */
const guarded_enableEventTargetPatching = guardInternal(enableEventTargetPatching, "enableEventTargetPatching", import.meta.url);
/** @type {typeof disableEventTargetPatching} */
const guarded_disableEventTargetPatching = guardInternal(disableEventTargetPatching, "disableEventTargetPatching", import.meta.url);
export { guarded_enableEventTargetPatching as enableEventTargetPatching, guarded_disableEventTargetPatching as disableEventTargetPatching };
