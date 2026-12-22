/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/eventemitter-context.mjs
 *	@Date: 2026-01-29T11:42:31-08:00 (1769715751)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:27-08:00 (1798825347)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview EventEmitter context propagation via AsyncResource wrapping
 *
 * @description
 * Node.js EventEmitter does NOT automatically propagate AsyncLocalStorage context
 * to event listeners. This module patches EventEmitter.prototype methods to wrap
 * all listeners with AsyncResource, preserving the context where they were registered.
 *
 * Additionally tracks, weakly, the EventEmitters that get a listener inside a slothlet API context,
 * so the wrappers on them can be released at the last shutdown.
 *
 * @module @cldmv/slothlet/helpers/eventemitter-context
 * @internal
 */
// Node-only: this module patches EventEmitter.prototype to propagate ALS context to listeners —
// meaningless in a browser. Gated so node:events/node:async_hooks stay out of the browser static
// graph (#123); the exported patching entry points no-op when EventEmitter is null.
import { EventEmitter, AsyncResource } from "#helpers/platform";
import { anyAsyncInstance } from "#helpers/flow-stores";
import { holdForCurrentFlow, pinToCurrentCaller, recordRegisteredOwner, recordRegistering, registrarOf } from "#helpers/caller-pinning";
import { releaseWhenCollected } from "#helpers/flow-stores";
import { openLayer, closeLayer, holdsValue, markLayer, matchShape } from "#helpers/boundary-patch-layers";
import { internals as sharedValuesInternals } from "../handlers/shared-values.mjs";
import {
	ArrayMethods,
	Arrays,
	FinalizationRegistry,
	FinalizationRegistryMethods,
	FunctionMethods,
	listPush,
	listSplice,
	Map,
	mapEntries,
	MapMethods,
	mapValues,
	Objects,
	Set,
	SetMethods,
	setValues,
	WeakMap,
	WeakMapMethods,
	WeakRef,
	WeakRefMethods
} from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
import { internals as trustedRootInternals } from "#handlers/trusted-root";
const { recordSharedExports } = sharedValuesInternals("lib/helpers/eventemitter-context");
const { TRUSTED_ROOT, HOST_PIN } = trustedRootInternals("lib/helpers/eventemitter-context");

/**
 * Callback to check if we're currently in a slothlet API context
 * Set by the runtime (async or live) during initialization
 * @type {Function|null}
 * @private
 */
let isInApiContext = null;

/**
 * Set the context checker callback
 * Called by the runtime to register a way to detect API context
 * @param {Function} checker - Function that returns true if in API context
 * @public
 */
function setApiContextChecker(checker) {
	isInApiContext = checker;
}

/**
 * How a listener keeps the flow it was registered in, set by the async runtime: `capture()` answers, as a listener is
 * registered, the store the registering code acts in (a flow for the flow's own code, the host's or a call's; a store
 * outside the flow for a module's code that entered the flow by itself), and undefined outside every flow; `run(flow,
 * fn, thisArg, args)` runs the listener entered in that store. Null where no runtime needs it: the listener runs in the
 * scope of the `AsyncResource` it was registered with, and is told by its frames there.
 * @type {{capture: function(): *, run: function(*, Function, *, Array<*>): *}|null}
 * @private
 */
let listenerFlow = null;

/**
 * Register how a listener keeps the flow it was registered in (see {@link listenerFlow}).
 * @param {{capture: function(): *, run: function(*, Function, *, Array<*>): *}|null} strategy - The strategy, or null.
 * @returns {void}
 * @internal
 */
function setListenerFlow(strategy) {
	listenerFlow = strategy;
}
/**
 * The patched EventEmitter methods: each patch, and its layer (which records the method it replaced).
 * @type {Map<string, {layer: {active: boolean, below: Function}, patch: Function}>}
 * @private
 */
const originalMethods = new Map();

/**
 * Install a patch over one `EventEmitter.prototype` method, as a layer shared with any other copy of
 * slothlet in the realm (see boundary-patch-layers).
 *
 * @param {string} name - Method name.
 * @param {{active: boolean, below: Function}} layer - The patch's layer, from `openLayer`.
 * @param {Function} patch - The patch.
 * @returns {void}
 * @private
 */
function runtime_installPatch(name, layer, patch) {
	// Looks like the method it replaces: its `name` and `length` (see matchShape).
	matchShape(patch, layer.below);
	markLayer(patch, layer);
	// The patch is slothlet's own, made by no module: `EventEmitter` handed on by a module stays the class itself (#597).
	recordSharedExports(patch);
	// The patch registers a listener on the emitter it is called on, and so does the method below it; a registration
	// made through one of them belongs to the module that made the call, not to the emitter's own (see registrarOf).
	recordRegistering(patch, layer.below);
	EventEmitter.prototype[name] = patch;
	MapMethods.set(originalMethods, name, { layer, patch });
}

/**
 * Storage for wrapped listeners per emitter.
 *
 * Shape: `WeakMap<emitter, Map<event, Map<originalListener, wrappedListener[]>>>`
 *
 * The innermost value is an ARRAY of wrappers per (emitter, event, originalListener)
 * triple — not a single wrapper. Node's `EventEmitter` allows the same listener
 * reference to be added multiple times to the same event via repeated `on()` calls;
 * each registration must be removed by a corresponding `removeListener()` call.
 *
 * Pre-fix this map stored a single wrapper per triple, so a second `on(event, fn)`
 * call would overwrite the tracking entry for the first one — leaking the first
 * wrapper onto the emitter (un-removable through the patched `removeListener` since
 * tracking no longer knew about it). That was the source of the
 * `MaxListenersExceededWarning` symptom in long-lived connection-pool clients
 * (node-redis, smithy HTTP handler) that re-register error handlers across
 * connection-recovery cycles.
 *
 * Keyed WEAKLY by emitter (#335). The patch wraps listeners on EVERY EventEmitter in the process —
 * including Node-internal, short-lived ones (`http.IncomingMessage`/`ServerResponse`, sockets,
 * streams) that are never explicitly `removeListener`'d; they just ride the object into GC, which is
 * normal, intended EventEmitter usage. A strong `Map` key pinned each such emitter (and everything
 * reachable from it — headers, buffers, sockets) for the life of the process, a steady RSS leak
 * (~11.5 KB/request in a Fastify service). A `WeakMap` lets an emitter with no other referrers be
 * collected, listeners and all, exactly like unpatched Node. Every access is a single-emitter
 * `get`/`set`/`delete` (never an enumeration), so weak keys cost nothing here; the
 * emitters the shutdown sweep visits are tracked separately (weakly too, #611) in `trackedEmitters`.
 *
 * @type {WeakMap<EventEmitter, Map<string, Map<Function, Function[]>>>}
 * @private
 */
const wrappedListeners = new WeakMap();

/**
 * The EventEmitters that got a listener registered inside an api context, so the last shutdown can
 * release the wrappers on them (#605). Held WEAKLY (#611): the emitters are the application's — sockets,
 * undici `Fetch` objects, streams, clients — and tracking them must not keep them alive. A strong `Set`
 * pinned every emitter a module ever touched, with everything reachable from it, for the life of the
 * process (20-45 KB per `fetch()` from a module; a long-running server ran out of heap).
 *
 * The shutdown sweep needs to enumerate them, which a `WeakSet` cannot do, so this is a `Set` of
 * `WeakRef`s; `trackedEmitterRefs` maps an emitter to its ref so it is added once, and
 * `trackedEmitterFinalizer` drops the ref once its emitter has been collected.
 * @type {Set<WeakRef<EventEmitter>>}
 * @private
 */
const trackedEmitters = new Set();

/**
 * Each tracked emitter's `WeakRef` in `trackedEmitters`. Keyed weakly, so it retains nothing either.
 * @type {WeakMap<EventEmitter, WeakRef<EventEmitter>>}
 * @private
 */
const trackedEmitterRefs = new WeakMap();

/**
 * Drops a collected emitter's `WeakRef` from `trackedEmitters`. The ref is also the unregister token.
 * @type {FinalizationRegistry<WeakRef<EventEmitter>>}
 * @private
 */
const trackedEmitterFinalizer = new FinalizationRegistry((ref) => SetMethods.delete(trackedEmitters, ref));

/**
 * Advanced when the last instance shuts down (#605). A wrapper made in an earlier epoch has no instance
 * left to restore, so it calls the listener it wraps directly, as plain code.
 * @type {number}
 * @private
 */
let releaseEpoch = 0;

/**
 * Whether EventEmitter patching is currently enabled
 * @type {boolean}
 * @private
 */
let isPatchingEnabled = false;

/**
 * Wrap an event listener to preserve AsyncLocalStorage context.
 * The key insight: We don't need to pass contextManager/instanceID explicitly.
 * AsyncResource.runInAsyncScope() automatically restores the ALS context that
 * was active when the AsyncResource was created.
 *
 * @param {Function} listener - Original listener function
 * @returns {Function} Wrapped listener that preserves context
 * @private
 */
function runtime_wrapEventListener(listener) {
	// Create AsyncResource to capture the CURRENT ALS context at registration time.
	// Null in a browser, where `async_hooks` — and so AsyncResource — is unavailable.
	// The null arm is the browser: no `async_hooks`, so no AsyncResource to capture with, and pinning
	// carries identity instead. A Node run cannot take it — the import is a live binding, not a value
	// this suite can swap — so it is exercised only where the platform lacks the module.
	// Made only while an instance on the async runtime is up, the one runtime with a store to carry: none on the live
	// runtime alone, which carries the caller by pinning below.
	let resource = AsyncResource && anyAsyncInstance() ? new AsyncResource("slothlet-event-listener") : null;

	// Bind the listener to whoever registered it, for the runtimes the AsyncResource capture does
	// not serve. Done here, at registration, because that is when the registering module is the
	// executing one; by the time the event fires it is long gone.
	let bound = pinToCurrentCaller(listener);
	// The store the registering code acts in: a listener the host or a call of a run registers keeps the run when Node
	// emits, whoever wrote the listener, as a function the run calls itself does; one a module's code registers from a
	// flow it entered by itself runs outside that flow, as that code did.
	let flow = listenerFlow !== null ? listenerFlow.capture() : undefined;

	// A registration made through an emitter node's own registering method (`self.bus.on(...)`): the flow the
	// registering code acts in carries that call as its executing one, so left as captured the listener would run as
	// the node the method belongs to (#700). The flow is corrected once, here, to the module that made the call,
	// under the ceiling that call ran under — or, when no module made the call, to the host: the store is left with
	// no module on it and marked as the host's own is (see `TRUSTED_ROOT` and `HOST_PIN` in `handlers/trusted-root`),
	// so the listener runs as the host with no rules applied, and the dispatch runs it with no per-dispatch
	// resolution, the way a registration made on a module's own emitter does. The module that made the call is the
	// one the flow's caller names, unless the code that called the node's method is the host's own, which the frames
	// tell: the host's registration through the node stays the host's even where a module's call runs it (#1588).
	if (flow !== undefined && flow !== null && typeof flow === "object") {
		const registrar = listenerFlow.makerOf ? listenerFlow.makerOf(flow) : registrarOf(flow.currentWrapper, flow.callerWrapper);
		if (registrar !== flow.currentWrapper)
			flow =
				registrar !== null && registrar !== undefined
					? { ...flow, currentWrapper: registrar, currentCeiling: flow.callerCeiling ?? null, record: null }
					: Objects.defineProperty(
							Objects.defineProperty(
								{ ...flow, currentWrapper: null, callerWrapper: null, callerCeiling: null, currentCeiling: null, record: null },
								TRUSTED_ROOT,
								{ __proto__: null, value: true, configurable: true }
							),
							HOST_PIN,
							{ __proto__: null, value: true, configurable: true }
						);
	}
	// What the listener runs for (#700): the store the registering code acts in carries the module whose call is
	// registering it, recorded on the function the code registered, which is what every table entry answers through
	// (a wrapped listener's `____slothletOriginal`, a once wrapper's alike), so what the emitter's `listeners()` and
	// `rawListeners()` hand back is held to the rules of the module that registered each listener. The live runtime
	// has no store to read; its pinner (see `pinManyFor` in `handlers/context-live`) has recorded the registering
	// module on the function during the pin above. A flow corrected above carries the module that made the call as
	// its executing one, so the record reads that module off it directly.
	recordRegisteredOwner(
		listener,
		flow !== undefined && flow !== null && typeof flow === "object" ? (registrarOf(flow.currentWrapper, flow.callerWrapper) ?? null) : null
	);
	// Registered in a run() / scope(), the listener is the run's work until it is taken off its emitter: counted here on
	// the live runtime, and through its resource on the async runtime (see runtime_listenerDone).
	let release = holdForCurrentFlow();
	let destroyable = resource;

	const epoch = releaseEpoch;
	// Create wrapped listener that executes within captured context
	const runtime_wrappedListener = function (...args) {
		// Released at the last shutdown (#605): no instance is left to run it in, so it runs as registered.
		if (epoch !== releaseEpoch) return FunctionMethods.apply(listener, this, args);
		// AsyncResource.runInAsyncScope() automatically restores the ALS context
		// that was active when the resource was created, no need for explicit contextManager!
		/* v8 ignore if -- the no-AsyncResource (browser) path; see the capture above. */
		if (!resource) return FunctionMethods.apply(bound, this, args);
		return resource.runInAsyncScope(() => {
			if (flow !== undefined && listenerFlow !== null) return listenerFlow.run(flow, bound, this, args);
			return FunctionMethods.apply(bound, this, args);
		}, this);
	};

	// Attach metadata for cleanup and identification
	runtime_wrappedListener.____slothletOriginal = listener;
	// Node reports a listener through `.listener` when the function in its table stands in for it (its own once wrapper
	// does): `listeners()`, `listenerCount(event, listener)` and the `newListener` / `removeListener` events then give the
	// function the code registered, as they do without slothlet, and `removeListener(event, listener)` finds it.
	runtime_wrappedListener.listener = listener;
	runtime_wrappedListener.____slothletResource = resource;
	// Drops the captured context at the last shutdown (#605 review), whether or not the wrapper can be
	// taken off its emitter: a released wrapper calls its listener directly and needs neither capture.
	runtime_wrappedListener.____slothletRelease = () => {
		runtime_wrappedListener.____slothletDone?.();
		resource = null;
		bound = null;
		flow = undefined;
		runtime_wrappedListener.____slothletResource = null;
	};
	// The listener is off its emitter: the work it was for a run is done, once.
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
	// An emitter collected with the listener still on it can never call it: the work it was for the run is done then.
	releaseWhenCollected(runtime_wrappedListener, release);

	return runtime_wrappedListener;
}

/**
 * Get or create listener tracking structure for an emitter.
 *
 * The innermost map value is an ARRAY of wrappers per (event, originalListener),
 * not a single wrapper. Node's `EventEmitter` allows the same listener to be
 * registered multiple times via repeated `on()`; each registration gets its
 * own wrapper entry. See the `wrappedListeners` JSDoc for the rationale.
 *
 * @param {EventEmitter} emitter - EventEmitter instance
 * @returns {Map<string, Map<Function, Function[]>>} Tracking structure
 * @private
 */
function runtime_getListenerTracking(emitter) {
	let emitterTracking = WeakMapMethods.get(wrappedListeners, emitter);
	if (!emitterTracking) {
		emitterTracking = new Map();
		WeakMapMethods.set(wrappedListeners, emitter, emitterTracking);
	}
	return emitterTracking;
}

/**
 * Track a wrapped listener for cleanup. Appends to the per-(emitter, event, original)
 * wrapper array — preserves Node's "same listener registered N times → N entries"
 * semantic so that N `removeListener` calls can each remove one wrapper.
 * @param {EventEmitter} emitter - EventEmitter instance
 * @param {string} event - Event name
 * @param {Function} originalListener - Original listener function
 * @param {Function} wrappedListener - Wrapped listener function
 * @private
 */
function runtime_trackListener(emitter, event, originalListener, wrappedListener) {
	const emitterTracking = runtime_getListenerTracking(emitter);

	let eventTracking = MapMethods.get(emitterTracking, event);
	if (!eventTracking) {
		eventTracking = new Map();
		MapMethods.set(emitterTracking, event, eventTracking);
	}

	let wrappers = MapMethods.get(eventTracking, originalListener);
	if (!wrappers) {
		wrappers = [];
		MapMethods.set(eventTracking, originalListener, wrappers);
	}
	listPush(wrappers, wrappedListener);
}

/**
 * Get the most-recently-tracked wrapped listener for an original. Returns the
 * LAST entry in the wrappers array so removal matches Node's `removeListener`
 * behavior (which iterates backwards from the end of the listener list).
 * @param {EventEmitter} emitter - EventEmitter instance
 * @param {string} event - Event name
 * @param {Function} originalListener - Original listener function
 * @returns {Function|undefined} Wrapped listener or undefined
 * @private
 */
function runtime_getWrappedListener(emitter, event, originalListener) {
	const emitterTracking = WeakMapMethods.get(wrappedListeners, emitter);
	if (!emitterTracking) return undefined;

	const eventTracking = MapMethods.get(emitterTracking, event);
	if (!eventTracking) return undefined;

	const wrappers = MapMethods.get(eventTracking, originalListener);
	// `wrappers.length === 0` is unreachable: runtime_untrackListener (below)
	// deletes the originalListener key atomically when the list empties, so
	// a subsequent get() returns undefined and the `!wrappers` arm fires first.
	if (!wrappers || wrappers.length === 0) return undefined;
	return wrappers[wrappers.length - 1];
}

/**
 * Untrack and cleanup ONE wrapped listener for an original (LIFO — matches
 * `runtime_getWrappedListener`'s pick). Used by `removeListener` after the
 * underlying `original.removeListener(event, wrapped)` succeeded.
 *
 * @param {EventEmitter} emitter - EventEmitter instance
 * @param {string} event - Event name
 * @param {Function} originalListener - Original listener function
 * @private
 */
function runtime_untrackListener(emitter, event, originalListener) {
	const emitterTracking = WeakMapMethods.get(wrappedListeners, emitter);
	// Defensive: emitter is always registered before untrack is called.
	// A missing emitter entry would require untracking a listener that was never tracked.
	/* v8 ignore if */
	if (!emitterTracking) return;

	// Defensive: `eventTracking` and a non-empty `wrappers` list are guaranteed
	// by the runtime contract — the cleanup logic below atomically deletes
	// keys/maps when emptied, and untrack is only called paired with a
	// preceding track. The early-return arms are kept for safety but are
	// unreachable in normal flow.
	const eventTracking = MapMethods.get(emitterTracking, event);
	/* v8 ignore if */
	if (!eventTracking) return;

	const wrappers = MapMethods.get(eventTracking, originalListener);
	/* v8 ignore if */
	if (!wrappers || wrappers.length === 0) return;

	const wrappedListener = ArrayMethods.pop(wrappers);
	// Cleanup AsyncResource reference (____slothletResource is always set by runtime_wrapEventListener)
	wrappedListener.____slothletResource = null;
	wrappedListener.____slothletDone?.();

	if (wrappers.length === 0) {
		MapMethods.delete(eventTracking, originalListener);
	}

	// Cleanup empty maps
	if (MapMethods.size(eventTracking) === 0) {
		MapMethods.delete(emitterTracking, event);
	}
	if (MapMethods.size(emitterTracking) === 0) {
		WeakMapMethods.delete(wrappedListeners, emitter);
	}
}

/**
 * Untrack a SPECIFIC wrapper by identity (not by original-listener LIFO). Used
 * by the auto-cleanup inside `runtime_onceWrapper` — the once-wrapper has a
 * closure-captured reference to itself and must remove exactly that wrapper
 * from tracking, not just any wrapper for the same original (which would be
 * wrong when both `on(event, fn)` and `once(event, fn)` share an original
 * listener).
 *
 * @param {EventEmitter} emitter - EventEmitter instance
 * @param {string} event - Event name
 * @param {Function} originalListener - Original listener function (key into the wrappers array)
 * @param {Function} wrappedListener - The exact wrapper reference to remove
 * @private
 */
function runtime_untrackSpecificWrapper(emitter, event, originalListener, wrappedListener) {
	const emitterTracking = WeakMapMethods.get(wrappedListeners, emitter);
	// Defensive: the once-wrapper that calls this always tracked its emitter first, so an
	// untracked emitter never reaches here — same unreachable-by-construction reasoning as the
	// two sibling guards below (272, 276), which are already ignored.
	/* v8 ignore if */
	if (!emitterTracking) return;

	// Defensive early-returns: cleanup downstream atomically deletes empty
	// entries, so by the time this function is called these maps either still
	// contain the wrapper or the entry has already been removed (returning
	// undefined from .get(), hitting the `!eventTracking` / `!wrappers` arms
	// of the OR). The `length === 0` arms are unreachable for the same reason. The suite has no order of
	// removal that empties the entry before the once-wrapper runs, so both early returns stay hinted.
	const eventTracking = MapMethods.get(emitterTracking, event);
	/* v8 ignore if */
	if (!eventTracking) return;

	const wrappers = MapMethods.get(eventTracking, originalListener);
	/* v8 ignore if */
	if (!wrappers || wrappers.length === 0) return;

	const idx = ArrayMethods.indexOf(wrappers, wrappedListener);
	// Unreachable: the once-wrapper holds a closure-captured reference to its
	// exact wrapped function — by the time it calls untrack, the wrapper is
	// guaranteed to be in the array (or the whole entry has been cleaned up
	// already, hitting the !wrappers arm above).
	/* v8 ignore if */
	if (idx === -1) return;

	listSplice(wrappers, idx, 1);
	wrappedListener.____slothletResource = null;
	wrappedListener.____slothletDone?.();

	if (wrappers.length === 0) {
		MapMethods.delete(eventTracking, originalListener);
	}
	if (MapMethods.size(eventTracking) === 0) {
		MapMethods.delete(emitterTracking, event);
	}
	if (MapMethods.size(emitterTracking) === 0) {
		WeakMapMethods.delete(wrappedListeners, emitter);
	}
}

/**
 * The entry Node's `removeListener(event, listener)` takes off: the last one in the emitter's table that is `listener`
 * or reports it through `.listener`.
 * @param {EventEmitter} emitter - EventEmitter instance
 * @param {string|symbol} event - Event name
 * @param {Function} listener - The function handed to `removeListener`
 * @returns {Function|undefined} The entry, or undefined when the table has none.
 * @private
 */
function runtime_lastEntryFor(emitter, event, listener) {
	const events = emitter._events;
	if (events === null || typeof events !== "object") return undefined;
	const entry = events[event];
	if (typeof entry === "function") return entry === listener || entry.listener === listener ? entry : undefined;
	if (!Arrays.isArray(entry)) return undefined;
	for (let index = entry.length - 1; index >= 0; index--) {
		const candidate = entry[index];
		if (candidate === listener || candidate.listener === listener) return candidate;
	}
	return undefined;
}

/**
 * Whether `candidate` is one of the wrappers this copy tracks for `listener` on the emitter's event.
 * @param {EventEmitter} emitter - EventEmitter instance
 * @param {string|symbol} event - Event name
 * @param {Function} listener - The registered function
 * @param {Function} candidate - The entry
 * @returns {boolean} True when it is.
 * @private
 */
function runtime_isTrackedWrapper(emitter, event, listener, candidate) {
	const wrappers = MapMethods.get(MapMethods.get(WeakMapMethods.get(wrappedListeners, emitter), event), listener);
	return ArrayMethods.indexOf(wrappers, candidate) !== -1;
}

/**
 * Check if a listener should be wrapped
 * @param {Function} listener - Listener function to check
 * @returns {boolean} True if listener should be wrapped
 * @private
 */
function runtime_shouldWrapListener(listener) {
	// Don't wrap if not a function
	if (typeof listener !== "function") return false;

	// Don't double-wrap
	if (listener.____slothletOriginal) return false;

	return true;
}

/**
 * Track an EventEmitter if it was created within slothlet API context
 * @param {EventEmitter} emitter - EventEmitter instance to potentially track
 * @private
 */
function runtime_maybeTrackEmitter(emitter) {
	// Only track if context checker is registered and returns true
	if (isInApiContext && isInApiContext() && !WeakMapMethods.has(trackedEmitterRefs, emitter)) {
		// Weakly (#611): the emitter stays collectable once the code that owns it lets go.
		const ref = new WeakRef(emitter);
		WeakMapMethods.set(trackedEmitterRefs, emitter, ref);
		SetMethods.add(trackedEmitters, ref);
		FinalizationRegistryMethods.register(trackedEmitterFinalizer, emitter, ref, ref);
	}
}

/**
 * Patch EventEmitter.prototype.on and addListener
 * @private
 */
function runtime_patchOn() {
	const layer = openLayer(EventEmitter.prototype.on);
	const original = layer.below;

	const patch = function (event, listener) {
		// Disabled under another copy's patch: attach as given.
		if (!layer.active) return FunctionMethods.call(original, this, event, listener);

		// Track this emitter if created in slothlet context
		runtime_maybeTrackEmitter(this);

		if (!runtime_shouldWrapListener(listener)) {
			return FunctionMethods.call(original, this, event, listener);
		}

		const wrapped = runtime_wrapEventListener(listener);
		runtime_trackListener(this, event, listener, wrapped);
		return FunctionMethods.call(original, this, event, wrapped);
	};
	runtime_installPatch("on", layer, patch);

	// Alias: addListener = on
	EventEmitter.prototype.addListener = EventEmitter.prototype.on;
}

/**
 * Patch EventEmitter.prototype.once
 *
 * We do NOT delegate to native `EventEmitter.prototype.once` here. Native
 * `once` internally calls `this.on(event, _onceWrap(...))`, and `this.on`
 * routes through the PATCHED prototype `on` — which sees the fresh
 * `_onceWrap_output` (no `____slothletOriginal` marker), wraps it AGAIN as a
 * second listener (call it `L2`), and attaches `L2` to the listener array.
 * The tracking map ends up with `userFn → runtime_onceWrapper` (from this
 * patch) but the listener array holds `L2`, so a subsequent
 * `removeListener(event, userFn)` resolves to `runtime_onceWrapper`, tells
 * native `removeListener` to remove THAT, and the ref-equality scan misses
 * `L2`. Removal silently no-ops; the wrapper stays attached.
 *
 * Field symptom: `@redis/client`'s socket layer does
 * `socket.once('timeout', fn) + socket.removeListener('timeout', fn)` to
 * install a transient connect-timeout listener. Under the buggy delegation
 * the remove no-ops, the lingering wrapper stays armed, and the TCP idle
 * timer fires ~5s after handshake → `socket.destroy` → reconnect loop
 * every 5–8s.
 *
 * Fix: implement once semantics directly and set `.listener = userFn` on
 * the wrapper to mirror Node's contract for libraries that introspect
 * `rawListeners()[i].listener`.
 *
 * Attach and detach exactly as native `once` does — through `this.on` and
 * `this.removeListener`, NOT the saved base-prototype methods (#503). A
 * subclass may override `on`/`removeListener` with side effects the event
 * depends on: `Readable.prototype.on("data")` calls `resume()` to start the
 * flow, and `Readable.prototype.on("readable")` arms `readableListening`.
 * Calling the base `EventEmitter.prototype.on` directly attached the
 * listener but skipped `resume()`, so `socket.once("data")` never fired.
 * Dispatching through `this.on` is safe from the double-wrap above because
 * `runtime_onceWrapper` carries `____slothletOriginal`: the patched `on` and
 * `removeListener` see the marker and pass it straight to the original
 * without wrapping or tracking it again.
 *
 * @private
 */
function runtime_patchOnce() {
	const layer = openLayer(EventEmitter.prototype.once);
	const original = layer.below;

	const patch = function (event, listener) {
		// Disabled under another copy's patch: attach as given.
		if (!layer.active) return FunctionMethods.call(original, this, event, listener);

		// Track this emitter if created in slothlet context
		runtime_maybeTrackEmitter(this);

		if (!runtime_shouldWrapListener(listener)) {
			return FunctionMethods.call(original, this, event, listener);
		}

		const wrapped = runtime_wrapEventListener(listener);
		const self = this;

		// Once-wrapper: detach through the emitter's own removeListener (as
		// native once does, so subclass overrides run), then drop our tracking
		// entry, then call the user's wrapped fn. Identity-based untrack
		// matches mixed on+once.
		// One-shot even when called directly (a wrapper read back with rawListeners()), as Node's is.
		let fired = false;
		const runtime_onceWrapper = function (...args) {
			if (fired) return undefined;
			self.removeListener(event, runtime_onceWrapper);
			fired = true;
			runtime_untrackSpecificWrapper(self, event, listener, runtime_onceWrapper);
			return FunctionMethods.apply(wrapped, this, args);
		};

		// Metadata for slothlet tracking + Node's introspection contract.
		runtime_onceWrapper.____slothletOriginal = listener;
		runtime_onceWrapper.____slothletResource = wrapped.____slothletResource;
		runtime_onceWrapper.____slothletRelease = () => {
			wrapped.____slothletRelease();
			runtime_onceWrapper.____slothletResource = null;
		};
		runtime_onceWrapper.____slothletDone = wrapped.____slothletDone;
		runtime_onceWrapper.____slothletOnce = true;
		runtime_onceWrapper.listener = listener;

		runtime_trackListener(this, event, listener, runtime_onceWrapper);
		// Attach through the emitter's own `on` so subclass overrides run (#503);
		// the `____slothletOriginal` marker stops the patched `on` from re-wrapping.
		return this.on(event, runtime_onceWrapper);
	};
	runtime_installPatch("once", layer, patch);
}

/**
 * Patch EventEmitter.prototype.prependListener
 * @private
 */
function runtime_patchPrependListener() {
	const layer = openLayer(EventEmitter.prototype.prependListener);
	const original = layer.below;

	const patch = function (event, listener) {
		// Disabled under another copy's patch: attach as given.
		if (!layer.active) return FunctionMethods.call(original, this, event, listener);

		// Track this emitter if created in slothlet context
		runtime_maybeTrackEmitter(this);

		if (!runtime_shouldWrapListener(listener)) {
			return FunctionMethods.call(original, this, event, listener);
		}

		const wrapped = runtime_wrapEventListener(listener);
		runtime_trackListener(this, event, listener, wrapped);
		return FunctionMethods.call(original, this, event, wrapped);
	};
	runtime_installPatch("prependListener", layer, patch);
}

/**
 * Patch EventEmitter.prototype.prependOnceListener
 *
 * Same delegation pitfall as `runtime_patchOnce` — native
 * `prependOnceListener` internally calls `this.prependListener(...)` which
 * routes through the patched prototype and double-wraps. Same fix shape:
 * attach through `this.prependListener`, auto-cleanup through
 * `this.removeListener` (both see the `____slothletOriginal` marker and pass the
 * wrapper through unwrapped), set `.listener = userFn`.
 *
 * @private
 */
function runtime_patchPrependOnceListener() {
	const layer = openLayer(EventEmitter.prototype.prependOnceListener);
	const original = layer.below;

	const patch = function (event, listener) {
		// Disabled under another copy's patch: attach as given.
		if (!layer.active) return FunctionMethods.call(original, this, event, listener);

		// Track this emitter if created in slothlet context
		runtime_maybeTrackEmitter(this);

		if (!runtime_shouldWrapListener(listener)) {
			return FunctionMethods.call(original, this, event, listener);
		}

		const wrapped = runtime_wrapEventListener(listener);
		const self = this;

		// One-shot even when called directly (a wrapper read back with rawListeners()), as Node's is.
		let fired = false;
		const runtime_onceWrapper = function (...args) {
			if (fired) return undefined;
			self.removeListener(event, runtime_onceWrapper);
			fired = true;
			runtime_untrackSpecificWrapper(self, event, listener, runtime_onceWrapper);
			return FunctionMethods.apply(wrapped, this, args);
		};

		runtime_onceWrapper.____slothletOriginal = listener;
		runtime_onceWrapper.____slothletResource = wrapped.____slothletResource;
		runtime_onceWrapper.____slothletRelease = () => {
			wrapped.____slothletRelease();
			runtime_onceWrapper.____slothletResource = null;
		};
		runtime_onceWrapper.____slothletDone = wrapped.____slothletDone;
		runtime_onceWrapper.____slothletOnce = true;
		runtime_onceWrapper.listener = listener;

		runtime_trackListener(this, event, listener, runtime_onceWrapper);
		// Attach through the emitter's own `prependListener`, as native does (#503).
		return this.prependListener(event, runtime_onceWrapper);
	};
	runtime_installPatch("prependOnceListener", layer, patch);
}

/**
 * Patch EventEmitter.prototype.removeListener and off
 * @private
 */
function runtime_patchRemoveListener() {
	const layer = openLayer(EventEmitter.prototype.removeListener);
	const original = layer.below;

	// Not gated on the layer: a listener this copy wrapped while active must still resolve back to its
	// wrapper after the copy disabled, or it could never be removed.
	const patch = function (event, listener) {
		// Look up the wrapped listener
		const wrapped = runtime_getWrappedListener(this, event, listener);
		if (wrapped) {
			// Node takes off the last entry that is `listener` or reports it through `.listener` (as every wrapper here
			// does), and tells `removeListener` handlers the function it was handed. Handed the registered function, it
			// does both as without slothlet; the tracking follows the entry it took.
			const taken = runtime_lastEntryFor(this, event, listener);
			if (taken !== undefined) {
				// Read before Node runs any `removeListener` handler, which can change the tracking.
				const ours = runtime_isTrackedWrapper(this, event, listener, taken);
				const result = FunctionMethods.call(original, this, event, listener);
				if (ours) runtime_untrackSpecificWrapper(this, event, listener, taken);
				return result;
			}
			// Not in the emitter's table as Node keeps it (a table edited by hand): the tracked wrapper is taken off.
			const result = FunctionMethods.call(original, this, event, wrapped);
			// Cleanup tracking
			runtime_untrackListener(this, event, listener);
			return result;
		}
		// Not wrapped, remove as-is
		return FunctionMethods.call(original, this, event, listener);
	};
	runtime_installPatch("removeListener", layer, patch);

	// off is an alias for removeListener
	EventEmitter.prototype.off = EventEmitter.prototype.removeListener;
}

/**
 * Patch EventEmitter.prototype.rawListeners
 *
 * Node's `rawListeners()` returns the function the code registered for an `on` listener (and its own once wrapper for a
 * `once` one). A listener of slothlet's own wrapping stands in for the registered function in the emitter's table, so
 * it is reported as that function here; a once wrapper is returned as it is, as Node's is, because calling it is how the
 * one-shot listener fires and it reports the registered function through `.listener`.
 * @private
 */
function runtime_patchRawListeners() {
	const layer = openLayer(EventEmitter.prototype.rawListeners);
	const original = layer.below;

	// Not gated on the layer: a listener this copy wrapped while active must keep reporting what was registered.
	const patch = function (event) {
		const raw = FunctionMethods.call(original, this, event);
		for (let ofIndex = 0; ofIndex < raw.length; ofIndex++) {
			const entry = raw[ofIndex];
			if (
				typeof entry === "function" &&
				entry.____slothletOriginal !== undefined &&
				entry.____slothletOnce !== true &&
				entry.listener === entry.____slothletOriginal
			) {
				raw[ofIndex] = entry.____slothletOriginal;
			}
		}
		return raw;
	};
	runtime_installPatch("rawListeners", layer, patch);
}

/**
 * Patch EventEmitter.prototype.removeAllListeners
 * @private
 */
function runtime_patchRemoveAllListeners() {
	const layer = openLayer(EventEmitter.prototype.removeAllListeners);
	const original = layer.below;

	// Not gated on the layer either: dropping the tracking of what this copy wrapped stays correct.
	const patch = function (event) {
		// Node's original discriminates the remove-everything path by `arguments.length === 0`, not by
		// the argument's value: an explicit `undefined` removes listeners for the event NAMED undefined
		// — i.e. nothing. Both the tracking cleanup and the forwarded call key on the same test, so what
		// the maps report removed and what the emitter actually sheds cannot diverge.
		const removeEverything = arguments.length === 0;

		// Cleanup tracking for removed listeners. The innermost map value is
		// now an ARRAY of wrappers per original-listener (see `wrappedListeners`
		// doc above) — iterate each array and null out every entry's AsyncResource.
		const emitterTracking = WeakMapMethods.get(wrappedListeners, this);
		if (emitterTracking) {
			if (removeEverything) {
				// Remove all events
				for (const ofEntry of mapEntries(emitterTracking)) {
					const ____evt = ofEntry[0],
						eventTracking = ofEntry[1];
					for (const wrappers of mapValues(eventTracking)) {
						for (let ofIndex = 0, ofList = wrappers; ofIndex < ofList.length; ofIndex++) {
							const wrappedListener = ofList[ofIndex];
							// ____slothletResource is always set by runtime_wrapEventListener
							wrappedListener.____slothletResource = null;
							wrappedListener.____slothletDone?.();
						}
					}
				}
				WeakMapMethods.delete(wrappedListeners, this);
			} else {
				// Remove specific event
				const eventTracking = MapMethods.get(emitterTracking, event);
				if (eventTracking) {
					for (const wrappers of mapValues(eventTracking)) {
						for (let ofIndex = 0, ofList = wrappers; ofIndex < ofList.length; ofIndex++) {
							const wrappedListener = ofList[ofIndex];
							// ____slothletResource is always set by runtime_wrapEventListener
							wrappedListener.____slothletResource = null;
							wrappedListener.____slothletDone?.();
						}
					}
					MapMethods.delete(emitterTracking, event);
					if (MapMethods.size(emitterTracking) === 0) {
						WeakMapMethods.delete(wrappedListeners, this);
					}
				}
			}
		}

		return removeEverything ? FunctionMethods.call(original, this) : FunctionMethods.call(original, this, event);
	};
	runtime_installPatch("removeAllListeners", layer, patch);
}

/**
 * Enable EventEmitter context propagation by patching EventEmitter.prototype.
 * This should be called ONCE globally when the first slothlet instance is created.
 * Subsequent calls will be ignored (patching is global).
 *
 * @public
 */
function enableEventEmitterPatching() {
	// Browser host: no node:events EventEmitter to patch — exercised by the vitest browser compose.
	if (!EventEmitter) return;
	if (isPatchingEnabled) {
		// Already enabled - this is normal when multiple instances exist
		return;
	}

	// Patch all EventEmitter methods
	runtime_patchOn();
	runtime_patchOnce();
	runtime_patchPrependListener();
	runtime_patchPrependOnceListener();
	runtime_patchRemoveListener();
	runtime_patchRemoveAllListeners();
	runtime_patchRawListeners();

	isPatchingEnabled = true;
}

/**
 * Disable EventEmitter context propagation and restore original methods.
 * This should only be called when ALL slothlet instances have been shut down.
 *
 * @public
 */
function disableEventEmitterPatching() {
	// Browser host: no node:events, nothing was patched — bail early. shutdown() calls this
	// unconditionally, so the vitest browser run exercises this `!EventEmitter` arm.
	if (!EventEmitter) return;
	if (!isPatchingEnabled) {
		return;
	}

	// Restore each method — and its alias — only where this copy's patch is still installed. Another
	// copy of slothlet may have patched over it, and writing the originals back unconditionally would
	// strip that copy's patches while it is still enabled. A patch left in place passes through from
	// now on, and a restore puts back what is under every such patch (see boundary-patch-layers).
	const aliases = { on: "addListener", removeListener: "off" };
	for (const ofEntry of mapEntries(originalMethods)) {
		const methodName = ofEntry[0];
		const { layer, patch } = ofEntry[1];
		const restore = closeLayer(layer);
		if (holdsValue(EventEmitter.prototype, methodName, patch)) EventEmitter.prototype[methodName] = restore;
		const alias = aliases[methodName];
		if (alias && holdsValue(EventEmitter.prototype, alias, patch)) EventEmitter.prototype[alias] = restore;
	}

	MapMethods.clear(originalMethods);
	isPatchingEnabled = false;
}

/**
 * A one-shot listener wrapper with no slothlet state, standing in for a slothlet once wrapper at
 * shutdown (#605): it detaches itself and calls `listener` on first fire only, even when called directly,
 * and reports `listener` through `.listener`, as Node's own once wrapper does.
 * @param {EventEmitter} emitter - The emitter it is attached to.
 * @param {string|symbol} event - The event.
 * @param {Function} listener - The function the code registered.
 * @returns {Function} The wrapper.
 * @private
 */
function runtime_plainOnce(emitter, event, listener) {
	let fired = false;
	const plainOnce = function (...args) {
		if (fired) return undefined;
		emitter.removeListener(event, plainOnce);
		fired = true;
		return FunctionMethods.apply(listener, this, args);
	};
	plainOnce.listener = listener;
	return plainOnce;
}

/**
 * Release the EventEmitter state slothlet holds, when the last instance shuts down (#605).
 *
 * No listener is removed: an emitter a module created can outlive slothlet (undici keeps a `fetch`
 * socket in its keep-alive pool and later destroys it with an error), and the listeners on it belong to
 * the code that registered them. Every listener wrapper is released, so one firing later calls its
 * listener directly, with no instance context. On each tracked emitter, a wrapper registered with
 * `on` / `prependListener` is swapped in place for the function the code registered, and a `once` /
 * `prependOnceListener` wrapper for a plain one-shot wrapper with no slothlet state, which reports its
 * listener through `.listener` as Node's own does. The emitter then holds what it would without
 * slothlet. The swap edits the listener table directly, so no `removeListener` / `newListener` event
 * fires; a table the emitter keeps read-only is left as it is, its wrappers released. Every wrapper
 * drops its captured context (its AsyncResource and pinned caller) first, so one left on such a table
 * keeps no instance alive.
 *
 * @public
 */
function cleanupEventEmitterResources() {
	// Browser host: no node:events, nothing was tracked — bail early. shutdown() calls this
	// unconditionally, so the vitest browser run exercises this `!EventEmitter` arm.
	if (!EventEmitter) return;
	releaseEpoch++;
	for (const ref of setValues(trackedEmitters)) {
		// Stop tracking it either way; the finalizer has nothing left to drop.
		FinalizationRegistryMethods.unregister(trackedEmitterFinalizer, ref);
		const emitter = WeakRefMethods.deref(ref);
		// Collected, with its listeners and their wrappers: nothing of it is left to release. The finalizer
		// that drops such a ref runs some time after the collection, so the sweep can still meet one.
		if (emitter === undefined) continue;
		WeakMapMethods.delete(trackedEmitterRefs, emitter);
		const emitterTracking = WeakMapMethods.get(wrappedListeners, emitter);
		// Every wrapper drops its captured context first, so one the listener table keeps (a table that
		// cannot be written) holds no instance state either (#605 review).
		if (emitterTracking) {
			for (const byOriginal of mapValues(emitterTracking)) {
				for (const wrappers of mapValues(byOriginal)) {
					for (let ofIndex = 0, ofList = wrappers; ofIndex < ofList.length; ofIndex++) {
						const wrapper = ofList[ofIndex];
						wrapper.____slothletRelease();
					}
				}
			}
		}
		const events = emitter._events;
		if (emitterTracking && events) {
			try {
				for (const ofEntry of mapEntries(emitterTracking)) {
					const event = ofEntry[0],
						byOriginal = ofEntry[1];
					const restore = new Map();
					for (const ofEntry of mapEntries(byOriginal)) {
						const original = ofEntry[0],
							wrappers = ofEntry[1];
						for (let ofIndex = 0, ofList = wrappers; ofIndex < ofList.length; ofIndex++) {
							const wrapper = ofList[ofIndex];
							// A once wrapper is replaced by a plain one-shot wrapper that holds nothing of slothlet's (no
							// captured resource, no pinned caller), so one that never fires keeps no instance alive; it
							// reports the listener as Node's own once wrapper does.
							MapMethods.set(restore, wrapper, wrapper.____slothletOnce === true ? runtime_plainOnce(emitter, event, original) : original);
						}
					}
					const entry = events[event];
					if (typeof entry === "function") {
						if (MapMethods.has(restore, entry)) events[event] = MapMethods.get(restore, entry);
					} else if (Arrays.isArray(entry)) {
						for (let index = 0; index < entry.length; index++) {
							if (MapMethods.has(restore, entry[index])) entry[index] = MapMethods.get(restore, entry[index]);
						}
					}
				}
			} catch (____error) {
				// A listener table the emitter keeps read-only cannot be edited; its wrappers stay, released and
				// holding no captured context, so they run their listeners as plain code. The other emitters are
				// still released.
			}
		}
		// Drop this emitter's tracking entry, so a tracked emitter still referenced after shutdown does not
		// keep the wrappers alive through the WeakMap value (#335 review).
		WeakMapMethods.delete(wrappedListeners, emitter);
	}

	// Drop the refs to the tracked emitters. `wrappedListeners` (a WeakMap) needs no clear: every tracked
	// entry was just deleted above, and any remaining entry is an ephemeral non-tracked emitter the
	// WeakMap lets GC reclaim on its own once it's unreferenced.
	SetMethods.clear(trackedEmitters);
}

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, ["lib/handlers/context-async", "lib/handlers/context-live", "slothlet", "lib/patches/event-emitter"]))
		throw ownBindingsRefusal("lib/helpers/eventemitter-context", import.meta.url);
	if (consumer === "lib/patches/event-emitter")
		return { cleanupEventEmitterResources, disableEventEmitterPatching, enableEventEmitterPatching };
	return { cleanupEventEmitterResources, disableEventEmitterPatching, enableEventEmitterPatching, setApiContextChecker, setListenerFlow };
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
/** @type {typeof setApiContextChecker} */
const guarded_setApiContextChecker = guardInternal(setApiContextChecker, "setApiContextChecker", import.meta.url);
/** @type {typeof enableEventEmitterPatching} */
const guarded_enableEventEmitterPatching = guardInternal(enableEventEmitterPatching, "enableEventEmitterPatching", import.meta.url);
/** @type {typeof disableEventEmitterPatching} */
const guarded_disableEventEmitterPatching = guardInternal(disableEventEmitterPatching, "disableEventEmitterPatching", import.meta.url);
/** @type {typeof cleanupEventEmitterResources} */
const guarded_cleanupEventEmitterResources = guardInternal(cleanupEventEmitterResources, "cleanupEventEmitterResources", import.meta.url);
export {
	guarded_setApiContextChecker as setApiContextChecker,
	guarded_enableEventEmitterPatching as enableEventEmitterPatching,
	guarded_disableEventEmitterPatching as disableEventEmitterPatching,
	guarded_cleanupEventEmitterResources as cleanupEventEmitterResources
};
