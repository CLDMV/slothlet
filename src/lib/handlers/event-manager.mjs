/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/event-manager.mjs
 *	@Date: 2026-09-20T15:33:32+00:00 (1789918412)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T22:07:32-08:00 (1797833252)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Instance-wide, permission-gated event system (#407)
 * @module @cldmv/slothlet/handlers/event-manager
 * @internal
 * @description
 * Named pub/sub scoped to one composed api instance — the third member of the family alongside
 * `hook` (call interception) and `lifecycle` (framework events): arbitrary app/domain events.
 * Each subscriber's DELIVERY LEVEL is resolved from the permission model's event-rule pool
 * (deny / notify / allow) against the subscriber's own identity, so a boundary-agnostic instance
 * enforces per-subscriber policy locally:
 *
 * - deny   → subscription refused; the listener is never registered and never fires.
 * - notify → subscribed, but the listener receives only a safe trigger envelope
 *            `{ event, at, instance }` (no domain payload). This is the default.
 * - allow  → subscribed with the full domain payload.
 *
 * Listeners are called `(payload, meta)`: at `allow`, `payload` is the emitted value; at `notify`,
 * `payload` is `undefined` and `meta` (the trigger envelope) is always present. A subscriber learns
 * its granted level from the `{ level, off }` returned by `on`/`once`, so it never silently assumes
 * `allow` and receives nothing.
 *
 * Delivery is async, fire-and-forget, with per-listener error isolation (one throwing listener never
 * breaks the others or the emitter). Each listener runs pinned to its registering module's identity
 * (captured at subscribe) so `self.*` inside a listener is attributed correctly — the same discipline
 * the hook manager uses. `emit` is NOT gated (emitting must not break); only subscription/delivery is.
 *
 * Delivery can be taken over by the host (#497): `strategy(fn)` installs a function called per emit
 * with the event's envelope, the recipients' listener ids, and a `defaultDeliver` that delivers now.
 * A strategy that does not call `defaultDeliver` defers the event; the host later delivers it one
 * listener at a time with `deliver(envelope, listenerId)`, which enforces the event rules at that
 * moment and runs inside the context captured at emit time. Listener ids —
 * `<owner moduleID>:<event>:<n or key>` — are resolved against the live registrations on every
 * `deliver`, so an envelope stays deliverable across a reload once the listener re-registers.
 */

import { assertOptionKeys } from "#helpers/config-schema";
import { ComponentBase } from "#factories/component-base";
import { MODULE_ID_SEPARATOR } from "#handlers/metadata";
import { identityCeilings } from "#handlers/trusted-root";
import { internals as unifiedWrapperInternals } from "#handlers/unified-wrapper";
import { segmentsOf } from "#helpers/segments";
import { FORK, writeTarget } from "#helpers/flow-stores";
import {
	ArrayMethods,
	filterList,
	listPush,
	Map,
	mapEntries,
	mapEntriesToArray,
	mapFrom,
	mapList,
	MapMethods,
	Number,
	Numbers,
	Objects,
	PrototypeFunctions,
	Reflect,
	SafePromise,
	Set,
	SetMethods,
	setToArray,
	setValues,
	splitText,
	String,
	WeakMap,
	WeakMapMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
const { eventPayloadFor } = unifiedWrapperInternals("lib/handlers/event-manager");

/** The functions the dispatcher uses, taken when slothlet loaded. */
const promiseThen = PrototypeFunctions.Promise.then;
const reflectApply = Reflect.apply;

/**
 * Run a listener and settle what it returns while still inside its call: a `then` it carries (a getter, a
 * thenable's method, a promise's own `then`) is read and called here, so it runs as the listener. The promise
 * made here settles to `undefined` whatever the listener's result resolves to, so the dispatcher never holds,
 * and never reads, any value of the listener's.
 * @param {Function} listener - The subscribed function.
 * @param {Array} args - `[payload, meta]`.
 * @returns {Promise<void>|undefined} A native promise that settles when the listener's result does, or `undefined` when it returned no thenable.
 * @private
 */
function runAndSettle(listener, args) {
	const result = reflectApply(listener, undefined, args);
	if (result === null || (typeof result !== "object" && typeof result !== "function")) return undefined;
	const then = result.then;
	if (typeof then !== "function") return undefined;
	return new SafePromise((resolve, reject) => reflectApply(then, result, [() => resolve(), reject]));
}

/**
 * Envelope → its private delivery record `{ slothlet, meta, flow, subs }`. Module-level (not per
 * EventManager) so an envelope kept by the host stays deliverable after a full reload, which replaces
 * the instance's EventManager; the record names the owning Slothlet instance so another instance
 * refuses it. A WeakMap, so a discarded (rolled-back) envelope is collected with its record.
 * @type {WeakMap<object, object>}
 * @private
 */
const ENVELOPES = new WeakMap();

/**
 * Machine-readable `reason` codes of an undelivered `deliver()` result (#497). Stable tokens a host
 * branches on — not display text, so not translated.
 * @type {Readonly<{ LISTENER_GONE: "listener-gone", DENIED: "denied" }>}
 * @internal
 */
export const DELIVERY_REASONS = Objects.freeze({ LISTENER_GONE: "listener-gone", DENIED: "denied" });

/**
 * The owner segment of a listener id: the registering module's base moduleID, or `""` for a host
 * subscription. `""` can never be a real moduleID (an empty `moduleID` option falls back to the
 * generated default), so a host id never collides with a module's.
 * @param {object|null} wrapper - The registering (or emitting) module's wrapper, or null for the host.
 * @returns {string} The owner id.
 * @private
 */
function ownerIdOf(wrapper) {
	if (!wrapper) return "";
	return splitText(String(wrapper.____slothletInternal.moduleID), MODULE_ID_SEPARATOR)[0];
}

/**
 * Delivery levels by how much they deliver, so two can be compared (#597).
 * @type {Readonly<Record<string, number>>}
 * @private
 */
const EVENT_LEVEL_RANK = Objects.freeze({ deny: 0, notify: 1, allow: 2 });

/**
 * Instance-wide event manager (#407).
 * @extends ComponentBase
 * @public
 */
/**
 * The manager {@link EventManager#[FORK]} is copying, read once by the constructor it calls; null otherwise.
 * @type {EventManager|null}
 * @private
 */
let forkingFrom = null;

export class EventManager extends ComponentBase {
	/**
	 * Where this component mounts on the Slothlet instance (`slothlet.handlers.eventManager`).
	 * @type {string}
	 */
	static slothletProperty = "eventManager";

	/**
	 * Event name → Set of subscription records. Each record:
	 * `{ listener, once, subscriberPath, ceilingPaths, ownerWrapper, ownerCeiling, ownerID, id, level, levelEpoch }`.
	 * @type {Map<string, Set<object>>}
	 * @private
	 */
	#subscribers = new Map();

	/**
	 * Owner id → (event → next keyless listener ordinal). The `<n>` of a listener id is the ordinal of
	 * its registration among its owner's registrations for that event, so the same registration order
	 * reproduces the same ids after a reload. Reset for an owner whose module is reloaded or removed.
	 * @type {Map<string, Map<string, number>>}
	 * @private
	 */
	#ordinals = new Map();

	/**
	 * The host's delivery strategy (#497), or null for immediate delivery.
	 * @type {Function|null}
	 * @private
	 */
	#strategy = null;

	/**
	 * The module that installed {@link EventManager#strategy}'s current strategy, by base id, or null for the host.
	 * @type {string|null}
	 * @private
	 */
	#strategyOwner = null;

	/**
	 * @param {object} slothlet - Slothlet instance.
	 */
	constructor(slothlet) {
		super(slothlet);
		this.#subscribers = new Map();
		this.#ordinals = new Map();
		this.#strategy = null;
		const from = forkingFrom;
		if (from !== null) {
			forkingFrom = null;
			this.#copyFrom(from);
		}
	}

	/**
	 * A copy of this manager for a `run()` / `scope()` (see `FORK` in `helpers/flow-stores`): its subscriptions, the
	 * listener ordinals and the delivery strategy, which later changes to either leave the other as it is. Each
	 * subscription record is copied with its cached level dropped.
	 * @returns {EventManager} The copy.
	 * @internal
	 */
	[FORK]() {
		forkingFrom = this;
		return new EventManager(this.slothlet);
	}

	/**
	 * Fill a new manager from the one it is a copy of (see {@link EventManager#[FORK]}).
	 * @param {EventManager} from - The manager copied.
	 * @returns {void}
	 * @private
	 */
	#copyFrom(from) {
		for (const ofEntry of mapEntries(from.#subscribers)) {
			const set = new Set();
			for (const sub of setValues(ofEntry[1])) SetMethods.add(set, { ...sub, level: null, levelEpoch: -1 });
			MapMethods.set(this.#subscribers, ofEntry[0], set);
		}
		for (const ofEntry of mapEntries(from.#ordinals)) MapMethods.set(this.#ordinals, ofEntry[0], mapFrom(mapEntriesToArray(ofEntry[1])));
		this.#strategy = from.#strategy;
		this.#strategyOwner = from.#strategyOwner;
	}

	/**
	 * The permission manager for this instance, or null if unavailable.
	 * @returns {object|null} PermissionManager.
	 * @private
	 */
	get #permissions() {
		return this.slothlet.handlers?.permissionManager ?? null;
	}

	/**
	 * Subscribe a listener to an event. The subscriber's granted delivery level is resolved from the
	 * event-rule pool against its own identity and returned so the caller knows whether it will
	 * receive payloads.
	 *
	 * @param {string} event - Event name to subscribe to.
	 * @param {Function} listener - Listener, called `(payload, meta)` on emit. At `notify`, `payload`
	 *   is `undefined`; `meta` is `{ event, at, instance }`.
	 * @param {object} [options={}] - Options.
	 * @param {boolean} [options.once=false] - Remove the subscription after its first delivery.
	 * @param {string|number} [options.key] - Replaces the ordinal `<n>` in the listener id, for a listener
	 *   that is registered conditionally (so its position among its module's listeners is not stable).
	 * @returns {{ level: "deny"|"notify"|"allow", off: Function, id: string }} The granted level, an
	 *   unsubscribe function, and the listener id (`<owner moduleID>:<event>:<n or key>`, owner `""` for
	 *   the host). At `deny` the listener is not registered and `off` is a no-op.
	 * @throws {SlothletError} INVALID_ARGUMENT for a non-string event, a non-function listener, an empty
	 *   or non-string/number `key`, or an id already held by another registered listener.
	 * @public
	 */
	on(event, listener, options = {}) {
		const written = writeTarget(this);
		if (written !== this) return written.on(event, listener, options);
		if (typeof event !== "string" || !event) {
			throw new this.SlothletError("INVALID_ARGUMENT", { argument: "event", expected: "a non-empty string", received: typeof event });
		}
		if (typeof listener !== "function") {
			throw new this.SlothletError("INVALID_ARGUMENT", { argument: "listener", expected: "a function", received: typeof listener });
		}
		assertOptionKeys(options, "slothlet.event.on");
		const key = options.key;
		if (key !== undefined && !((typeof key === "string" && key !== "") || (typeof key === "number" && Numbers.isFinite(key)))) {
			throw new this.SlothletError("INVALID_ARGUMENT", {
				argument: "options.key",
				expected: "a non-empty string or a finite number",
				received: key === "" ? "empty string" : typeof key
			});
		}

		// Capture the SUBSCRIBER's identity at registration — the module that called on(). Null for the
		// host (no module caller). Mirrors HookManager: the caller-supplied identity is never trusted.
		// Scoped to THIS instance: AsyncLocalStorage is a shared singleton across instances and
		// propagates across `await`/`queueMicrotask`, so a subscription registered while a DIFFERENT
		// instance's flow is active (e.g. a same-process transport delivering a frame — @cldmv/slothlet-vine's
		// serving side subscribing to forward an event) would otherwise capture that foreign instance's
		// caller and pin every delivery to it, denying the host-only re-resolution at emit. Passing the
		// instance id reports no caller (host) for a foreign flow while still capturing the real module
		// for this instance's own — the same instance-scoping the read-gate (#290) already uses.
		const ownerIdentity = this.slothlet.contextManager?.getCallerIdentity?.(this.instanceID);
		// An identity the live runtime cannot attribute is no one's, and not the host either: a
		// subscription whose subscriber cannot be told apart is refused rather than delivered as the
		// host's (see resolveEnforcedCaller's unresolved verdict). The state can occur when a
		// registration runs with an identity the runtime cannot attribute — two api paths of one module
		// suspended while the code registering runs in a file they both import (#512), code no suspended
		// call accounts for with no node a module kept to answer for it (#661), or code of a module
		// still being built — and is guarded so it fails closed rather than recording the subscription
		// as the host's; it is not reproducible in the suite (#633). Under permissions mode "disabled" it steps aside: nothing is checked there.
		/* v8 ignore next 3 */
		if (this.slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && ownerIdentity?.unresolved) {
			throw new this.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf(event) });
		}
		const ownerWrapper = ownerIdentity?.currentWrapper ?? null;
		// A subscription made by code supplied to another call delivers under that call as its ceiling (#597).
		const ownerCeiling = ownerWrapper ? (ownerIdentity.ceiling ?? null) : null;
		const subscriberPath = ownerWrapper?.____slothletInternal?.apiPath ?? null;
		// Its level is the strictest of the subscriber's and those of every call of its ceiling (#597).
		const ceilingPaths = filterList(
			mapList(identityCeilings(ownerIdentity), (call) => call.____slothletInternal?.apiPath ?? null),
			(path) => path !== null
		);
		const ownerID = ownerIdOf(ownerWrapper);
		const id = `${ownerID}:${event}:${key === undefined ? this.#nextOrdinal(ownerID, event) : String(key)}`;
		for (const existing of setValues(MapMethods.get(this.#subscribers, event))) {
			if (existing.id === id) {
				throw new this.SlothletError("INVALID_ARGUMENT", {
					argument: "options.key",
					expected: "a listener id not already registered for this event",
					received: id
				});
			}
		}

		const sub = {
			listener,
			once: options.once === true,
			subscriberPath,
			ceilingPaths,
			ownerWrapper,
			ownerCeiling,
			ownerID,
			id,
			level: null,
			levelEpoch: -1
		};

		const level = this.#levelFor(sub, event);
		// deny → subscription refused; do not register, hand back a no-op unsubscribe. The ordinal is
		// still consumed, so a later rule change cannot shift the ids of this module's other listeners.
		if (level === "deny") {
			return { level, off: () => {}, id };
		}

		if (!MapMethods.has(this.#subscribers, event)) MapMethods.set(this.#subscribers, event, new Set());
		SetMethods.add(MapMethods.get(this.#subscribers, event), sub);

		return { level, off: () => this.#removeSub(event, sub), id };
	}

	/**
	 * Take the next keyless-listener ordinal for an owner and event.
	 * @param {string} ownerID - Owner id (`""` for the host).
	 * @param {string} event - Event name.
	 * @returns {number} The ordinal.
	 * @private
	 */
	#nextOrdinal(ownerID, event) {
		let perEvent = MapMethods.get(this.#ordinals, ownerID);
		if (!perEvent) {
			perEvent = new Map();
			MapMethods.set(this.#ordinals, ownerID, perEvent);
		}
		const n = MapMethods.get(perEvent, event) ?? 0;
		MapMethods.set(perEvent, event, n + 1);
		return n;
	}

	/**
	 * Subscribe for a single delivery, then auto-unsubscribe. Shorthand for `on(event, listener, { once: true })`.
	 * @param {string} event - Event name.
	 * @param {Function} listener - Listener.
	 * @param {object} [options={}] - Options (merged with `once: true`).
	 * @returns {{ level: "deny"|"notify"|"allow", off: Function, id: string }} The granted level, unsubscribe, and listener id.
	 * @public
	 */
	once(event, listener, options = {}) {
		return this.on(event, listener, { ...options, once: true });
	}

	/**
	 * Remove a specific listener from an event.
	 * @param {string} event - Event name.
	 * @param {Function} listener - The listener reference passed to `on`/`once`.
	 * @returns {boolean} True if a matching subscription was removed.
	 * @public
	 */
	off(event, listener) {
		const written = writeTarget(this);
		if (written !== this) return written.off(event, listener);
		const set = MapMethods.get(this.#subscribers, event);
		if (!set) return false;
		for (const sub of setValues(set)) {
			if (sub.listener === listener) {
				this.#removeSub(event, sub);
				return true;
			}
		}
		return false;
	}

	/**
	 * Emit an event to its subscribers. NOT gated — any caller may emit; the three-level policy is
	 * enforced per subscriber at delivery. Async, fire-and-forget, per-listener error isolation:
	 * a throwing listener surfaces a `SlothletWarning` and never affects the others or the emitter.
	 *
	 * With a host {@link strategy} installed, the event is handed to it instead of being delivered:
	 * `emit` resolves once the strategy has ACCEPTED it (its return value has settled), plus — when the
	 * strategy called `defaultDeliver` by then — once that delivery has settled too. A strategy that
	 * returns without calling `defaultDeliver` has deferred the event; a strategy that throws or rejects
	 * rejects `emit` with that error.
	 *
	 * @param {string} event - Event name.
	 * @param {*} [payload] - Domain payload, delivered only to `allow`-level subscribers.
	 * @returns {Promise<void>} Resolves once all listeners (including async) have settled, or — under a
	 *   deferring strategy — once the strategy has accepted the event.
	 * @throws {SlothletError} INVALID_ARGUMENT for a non-string event.
	 * @public
	 */
	async emit(event, payload) {
		if (typeof event !== "string" || !event) {
			throw new this.SlothletError("INVALID_ARGUMENT", { argument: "event", expected: "a non-empty string", received: typeof event });
		}
		const set = MapMethods.get(this.#subscribers, event);
		const strategy = this.#strategy;
		if (strategy) {
			await this.#emitThroughStrategy(strategy, event, payload, set ? setToArray(set) : []);
			return;
		}
		if (!set || SetMethods.size(set) === 0) return;

		const meta = { event, at: this.clock.now(), instance: this.instanceID };
		const emitter = this.slothlet.contextManager?.getCallerIdentity?.(this.instanceID)?.currentWrapper ?? null;
		// Snapshot: allow listeners to off()/subscribe during dispatch, and support `once` removal.
		await this.#dispatch(event, payload, meta, setToArray(set), emitter);
	}

	/**
	 * Deliver an event to a snapshot of its subscribers now — the immediate path, shared by a plain
	 * `emit` and a strategy's `defaultDeliver`.
	 * @param {string} event - Event name.
	 * @param {*} payload - Domain payload.
	 * @param {object} meta - Trigger envelope `{ event, at, instance }` handed to every listener.
	 * @param {Array<object>} subs - Subscription records to deliver to.
	 * @param {object|null} [emitter=null] - The wrapper of the module that emitted, or null for the host.
	 * @returns {Promise<void>} Resolves once every listener has settled.
	 * @private
	 */
	async #dispatch(event, payload, meta, subs, emitter = null) {
		const cm = this.slothlet.contextManager;
		const promises = [];

		for (let ofIndex = 0, ofList = subs; ofIndex < ofList.length; ofIndex++) {
			const sub = ofList[ofIndex];
			// A removed module's listener hears nothing more (#625), however it outlived the module's removal.
			if (sub.ownerWrapper && this.slothlet.handlers?.apiManager?.isRemovedCaller(sub.ownerWrapper)) {
				this.#removeSub(event, sub);
				continue;
			}
			const level = this.#levelFor(sub, event);
			// A (gated) rule change may have downgraded this subscriber to deny → drop it.
			if (level === "deny") {
				this.#removeSub(event, sub);
				continue;
			}
			const callArgs = level === "allow" ? [this.#payloadFor(payload, sub, emitter), meta] : [undefined, meta];
			if (sub.once) this.#removeSub(event, sub);

			try {
				// Run pinned to the subscriber's identity/context so self.* resolves as that module.
				// rawErrors:true surfaces the listener's own error so we can isolate + warn on it.
				const settled = this.#invoke(sub, callArgs, cm);
				if (settled) listPush(promises, reflectApply(promiseThen, settled, [undefined, (error) => this.#warnListener(event, error)]));
			} catch (error) {
				this.#warnListener(event, error);
			}
		}

		if (promises.length > 0) {
			// Wait for every listener without Promise.all, which reads the global Promise: each promise here is the
			// dispatcher's own and never rejects.
			let pending = promises.length;
			await new SafePromise((resolve) => {
				for (let ofIndex = 0, ofList = promises; ofIndex < ofList.length; ofIndex++) {
					const settled = ofList[ofIndex];
					reflectApply(promiseThen, settled, [() => --pending === 0 && resolve()]);
				}
			});
		}
	}

	/**
	 * The payload as a subscription's listener is handed it (#667): it crosses from the emitting module to the module
	 * that registered the listener, as a value handed between modules does.
	 * @param {*} payload - Domain payload.
	 * @param {object} sub - Subscription record.
	 * @param {object|null} emitter - The wrapper of the module that emitted, or null for the host.
	 * @returns {*} What the listener is handed.
	 * @private
	 */
	#payloadFor(payload, sub, emitter) {
		return eventPayloadFor(payload, sub.ownerWrapper, emitter, this.slothlet);
	}

	/**
	 * Call a subscription's listener, pinned to its registering module's identity when it has one.
	 * @param {object} sub - Subscription record.
	 * @param {Array} callArgs - `[payload, meta]`.
	 * @param {object} cm - Context manager.
	 * @returns {Promise<void>|undefined} A native promise that settles when the listener's result does, or `undefined` when it returned no thenable.
	 * @private
	 */
	#invoke(sub, callArgs, cm) {
		const { listener } = sub;
		const settle = (...args) => runAndSettle(listener, args);
		return sub.ownerWrapper && cm?.runInContext
			? cm.runInContext(this.instanceID, settle, undefined, callArgs, sub.ownerWrapper, true, false, sub.ownerCeiling ?? null)
			: Reflect.apply(settle, undefined, callArgs);
	}

	/**
	 * Hand an emit to the host's strategy (#497). Builds the envelope — event, payload, emitter
	 * identity, and the emit-time level of each recipient — records its private delivery state
	 * (the captured flow, the trigger meta), and calls `strategy(envelope, listeners, defaultDeliver)`.
	 * @param {Function} strategy - The host strategy.
	 * @param {string} event - Event name.
	 * @param {*} payload - Domain payload.
	 * @param {Array<object>} subs - Snapshot of the event's subscription records.
	 * @returns {Promise<void>} Resolves on acceptance, and after any `defaultDeliver` it triggered.
	 * @private
	 */
	async #emitThroughStrategy(strategy, event, payload, subs) {
		const meta = { event, at: this.clock.now(), instance: this.instanceID };
		const cm = this.slothlet.contextManager;
		// The emitter's flow — its user context, caller identity and trust — so a deferred delivery runs
		// in it, exactly as the immediate one would have. Also the emitter identity for the envelope.
		const flow = cm?.snapshotFlow?.(this.instanceID) ?? null;
		const emitterWrapper = flow?.currentWrapper ?? null;

		const listeners = [];
		const levels = {};
		// The mount each recipient's module was at emit (#625): a held event goes to that module's listener only, which
		// a reload of the module keeps, never to another module given the same id since.
		const recipients = new Map();
		for (let ofIndex = 0, ofList = subs; ofIndex < ofList.length; ofIndex++) {
			const sub = ofList[ofIndex];
			// Informational only: rules are enforced again when each listener is actually delivered.
			// A listener denied at emit time is not a recipient.
			const level = this.#levelFor(sub, event);
			if (level === "deny") continue;
			listPush(listeners, sub.id);
			levels[sub.id] = level;
			MapMethods.set(recipients, sub.id, sub.ownerWrapper?.____slothletInternal?.incarnation ?? null);
		}
		Objects.freeze(listeners);

		const envelope = Objects.freeze({
			event,
			payload,
			at: meta.at,
			instance: this.instanceID,
			emitter: emitterWrapper
				? Objects.freeze({
						module: ownerIdOf(emitterWrapper),
						path: Objects.freeze(segmentsOf(emitterWrapper.____slothletInternal.apiPath))
					})
				: null,
			levels: Objects.freeze(levels),
			listeners
		});
		WeakMapMethods.set(ENVELOPES, envelope, { slothlet: this.slothlet, meta, flow, recipients });

		let delivery = null;
		const defaultDeliver = () => {
			// Idempotent: a second call returns the first delivery rather than delivering twice.
			if (!delivery) delivery = this.#dispatch(event, payload, meta, subs, emitterWrapper);
			return delivery;
		};

		await strategy(envelope, listeners, defaultDeliver);
		if (delivery) await delivery;
	}

	/**
	 * Install (or clear) the host's delivery strategy (#497). Host-only — gated like `rules.*` by the
	 * built-in `slothlet.event.**` deny. The strategy is called per emit as
	 * `strategy(envelope, listeners, defaultDeliver)`:
	 *
	 * - `envelope` — frozen `{ event, payload, at, instance, emitter, levels, listeners }`: `emitter` is
	 *   `{ module, path }` of the emitting module (null for the host); `levels` maps each recipient's
	 *   listener id to its level resolved at emit time (informational — levels are enforced at delivery).
	 * - `listeners` — the recipients' listener ids (the same array as `envelope.listeners`).
	 * - `defaultDeliver()` — delivers now, exactly as without a strategy; returns a promise that settles
	 *   when the listeners have. Idempotent.
	 *
	 * Returning without calling `defaultDeliver` defers the event: `emit` resolves once the strategy's
	 * return value settles, and the host delivers later with {@link deliver}. The strategy survives a
	 * reload.
	 *
	 * @param {Function|null} fn - The strategy, or null to restore immediate delivery.
	 * @returns {void}
	 * @throws {SlothletError} INVALID_ARGUMENT when `fn` is neither a function nor null.
	 * @public
	 */
	strategy(fn) {
		const written = writeTarget(this);
		if (written !== this) return written.strategy(fn);
		if (fn !== null && typeof fn !== "function") {
			throw new this.SlothletError("INVALID_ARGUMENT", { argument: "fn", expected: "a function or null", received: typeof fn });
		}
		// A strategy module code installs (a host grant lets it, or the permission system is off) runs as that module,
		// whoever emits (#625): its own writes are held to the module, as its listeners' are. Once the module is gone it
		// does nothing, and delivery is immediate again.
		const installerIdentity = this.slothlet.contextManager?.getCallerIdentity?.(this.instanceID);
		// An identity the live runtime cannot attribute is no one's, and not the host either: a
		// strategy installed by code that cannot be told apart is refused rather than installed as the
		// host's (see resolveEnforcedCaller's unresolved verdict). The state can occur when a
		// registration runs with an identity the runtime cannot attribute — two api paths of one module
		// suspended while the code registering runs in a file they both import (#512), code no suspended
		// call accounts for with no node a module kept to answer for it (#661), or code of a module
		// still being built — and is guarded so it fails closed rather than installing the strategy
		// with no owner; it is not reproducible in the suite (#633). Under permissions mode "disabled" it steps aside: nothing is checked there.
		/* v8 ignore next 3 */
		if (this.slothlet.handlers?.permissionManager?.mode?.() !== "disabled" && installerIdentity?.unresolved) {
			throw new this.SlothletError("PERMISSION_DENIED", { caller: null, target: segmentsOf("slothlet.event.strategy") });
		}
		const installer = installerIdentity?.currentWrapper ?? null;
		if (fn === null || installer === null) {
			this.#strategy = fn;
			this.#strategyOwner = null;
			return;
		}
		const slothlet = this.slothlet;
		this.#strategy = function slothlet_moduleStrategy(envelope, listeners, defaultDeliver) {
			if (slothlet.handlers.apiManager.isRemovedCaller(installer)) return defaultDeliver();
			return slothlet.contextManager.runInContext(slothlet.instanceID, fn, null, [envelope, listeners, defaultDeliver], installer, true);
		};
		this.#strategyOwner = ownerIdOf(installer);
	}

	/**
	 * The installed strategy, so a full reload can carry it into the rebuilt EventManager.
	 * @returns {Function|null} The strategy, or null.
	 * @internal
	 */
	exportStrategy() {
		return this.#strategy;
	}

	/**
	 * Deliver a strategy-held envelope to ONE listener (#497), so a per-listener retry never re-runs
	 * listeners that already succeeded. Host-only — gated like `rules.*` by the built-in
	 * `slothlet.event.**` deny.
	 *
	 * The listener id is resolved against the CURRENT registrations, so after a full or scoped reload
	 * it reaches the re-registered listener with that id. The delivery runs inside the flow captured at
	 * `emit()` — the emitter's user context and caller identity — and the listener's level is resolved
	 * now, against the current rules, in that flow; a listener runs pinned to its module, as on the
	 * immediate path. A `once` listener is consumed by its first delivery.
	 *
	 * @param {object} envelope - An envelope this instance passed to its strategy.
	 * @param {string} listenerId - One of `envelope.listeners`.
	 * @returns {Promise<{ delivered: true, level: "notify"|"allow" }|{ delivered: false, reason: "listener-gone"|"denied" }>}
	 *   `delivered: true` with the level it was delivered at; `listener-gone` when no listener holds that
	 *   id any more (its module was removed, or a reload dropped it and it has not re-registered);
	 *   `denied` when the current rules deny that listener the event (the subscription is dropped, as on
	 *   the immediate path). The listener's return value is discarded, as on the immediate path.
	 * @throws {SlothletError} INVALID_ARGUMENT (as a rejection) for an envelope this instance did not
	 *   produce or a listener id not on it. A listener that throws or rejects rejects with its own error.
	 * @public
	 */
	async deliver(envelope, listenerId) {
		const record = envelope !== null && typeof envelope === "object" ? WeakMapMethods.get(ENVELOPES, envelope) : undefined;
		if (!record || record.slothlet !== this.slothlet) {
			throw new this.SlothletError("INVALID_ARGUMENT", {
				argument: "envelope",
				expected: "an envelope this instance passed to its event strategy",
				received: envelope === null ? "null" : typeof envelope
			});
		}
		if (
			typeof listenerId !== "string" ||
			// The envelope is the frozen one this instance built: its `listeners` is always a frozen array.
			!ArrayMethods.includes(envelope.listeners, listenerId)
		) {
			throw new this.SlothletError("INVALID_ARGUMENT", {
				argument: "listenerId",
				expected: "a listener id listed on the envelope",
				received: typeof listenerId === "string" ? listenerId : typeof listenerId
			});
		}
		const cm = this.slothlet.contextManager;
		const run = () => this.#deliverOne(envelope, record, listenerId, cm);
		return record.flow && cm?.runInSnapshotFlow ? cm.runInSnapshotFlow(this.instanceID, record.flow, run) : run();
	}

	/**
	 * Resolve one listener id against the current registrations and deliver the envelope to it.
	 * Runs inside the captured flow (see {@link deliver}).
	 * @param {object} envelope - The envelope.
	 * @param {object} record - Its private delivery record.
	 * @param {string} listenerId - Listener id.
	 * @param {object} cm - Context manager.
	 * @returns {Promise<object>} The delivery result.
	 * @private
	 */
	async #deliverOne(envelope, record, listenerId, cm) {
		const { event } = envelope;
		let sub = null;
		for (const candidate of setValues(MapMethods.get(this.#subscribers, event))) {
			if (candidate.id === listenerId) {
				sub = candidate;
				break;
			}
		}
		// A listener under the id now that belongs to another module than the one the event was held for is not it.
		if (!sub || (sub.ownerWrapper?.____slothletInternal?.incarnation ?? null) !== MapMethods.get(record.recipients, listenerId)) {
			return { delivered: false, reason: DELIVERY_REASONS.LISTENER_GONE };
		}

		const level = this.#levelFor(sub, event);
		if (level === "deny") {
			this.#removeSub(event, sub);
			return { delivered: false, reason: DELIVERY_REASONS.DENIED };
		}
		if (sub.once) this.#removeSub(event, sub);
		const callArgs =
			level === "allow"
				? [this.#payloadFor(envelope.payload, sub, record.flow?.currentWrapper ?? null), record.meta]
				: [undefined, record.meta];
		await this.#invoke(sub, callArgs, cm);
		return { delivered: true, level };
	}

	/**
	 * Drop every subscription a module registered and reset its listener ordinals. Called when the
	 * module is removed: its listeners are closures over code that is gone.
	 * @param {string} moduleID - The removed module's id.
	 * @returns {void}
	 * @internal
	 */
	onModuleRemoved(moduleID) {
		this.#dropOwner(moduleID);
		// A strategy the module installed goes with it, as its listeners do (#625).
		if (this.#strategyOwner !== null && this.#strategyOwner === splitText(String(moduleID), MODULE_ID_SEPARATOR)[0]) {
			this.#strategy = null;
			this.#strategyOwner = null;
		}
	}

	/**
	 * Drop every subscription a module registered and reset its listener ordinals, BEFORE the module is
	 * rebuilt by a scoped reload. The old listeners are closures over the pre-reload module; the
	 * reloaded module registers its listeners again and, in the same order, gets the same ids — which
	 * is what lets a strategy-held envelope reach them.
	 * @param {string} moduleID - The reloaded module's id.
	 * @param {Set<string>|null} [files=null] - The files a reload of a path runs again (#1449): only the subscriptions made
	 *   by code of those files are dropped, since the module's other files do not run again to register them. Null drops
	 *   every one of the module's.
	 * @returns {void}
	 * @internal
	 */
	onModuleReloaded(moduleID, files = null) {
		this.#dropOwner(moduleID, files);
	}

	/**
	 * Remove an owner's subscriptions and ordinals.
	 * @param {string} moduleID - Module id (plain or composite).
	 * @returns {void}
	 * @private
	 */
	#dropOwner(moduleID, files = null) {
		const ownerID = splitText(String(moduleID), MODULE_ID_SEPARATOR)[0];
		for (let ofIndex = 0, ofList = mapEntriesToArray(this.#subscribers); ofIndex < ofList.length; ofIndex++) {
			const ofEntry = ofList[ofIndex],
				event = ofEntry[0],
				set = ofEntry[1];
			for (let ofIndex = 0, ofList = setToArray(set); ofIndex < ofList.length; ofIndex++) {
				const sub = ofList[ofIndex];
				if (sub.ownerID !== ownerID) continue;
				if (files !== null && !SetMethods.has(files, sub.ownerWrapper?.____slothletInternal?.filePath)) continue;
				this.#removeSub(event, sub);
			}
		}
		if (files === null) {
			MapMethods.delete(this.#ordinals, ownerID);
			return;
		}
		// What stays keeps its ids: the next listener the owner registers for an event takes the number after the highest
		// one still held, so the ones the files register again never take an id a kept listener holds.
		const perEvent = MapMethods.get(this.#ordinals, ownerID);
		if (!perEvent) return;
		for (let ofIndex = 0, ofList = mapEntriesToArray(perEvent); ofIndex < ofList.length; ofIndex++) {
			const event = ofList[ofIndex][0];
			let next = 0;
			for (const sub of setValues(MapMethods.get(this.#subscribers, event) ?? new Set())) {
				if (sub.ownerID !== ownerID) continue;
				const parts = splitText(sub.id, ":");
				const tail = parts[parts.length - 1];
				if (String(Number(tail)) === tail && Number(tail) + 1 > next) next = Number(tail) + 1;
			}
			if (next === 0) MapMethods.delete(perEvent, event);
			else MapMethods.set(perEvent, event, next);
		}
	}

	/**
	 * Resolve the delivery level a given subscriber identity WOULD be granted for an event, WITHOUT
	 * subscribing. Host-only (gated like `rules.*` by the built-in `slothlet.event.**` deny), because
	 * it is answered for a caller-SUPPLIED identity — the inverse of {@link on}, which derives the
	 * subscriber from the live caller and never trusts a supplied one. Here the caller is the trusted
	 * host, resolving on behalf of someone else.
	 *
	 * The motivating consumer is a cross-boundary forwarding layer such as `@cldmv/slothlet-vine`:
	 * to carry an instance's events to a subscriber in another instance, the trusted (serving) side
	 * resolves that remote subscriber's level here and strips the payload BEFORE it crosses, so a
	 * `notify`-level far subscriber's domain payload never leaves this instance. Enforcement stays on
	 * the trusted side; the boundary layer never re-implements the policy.
	 *
	 * Pure and side-effect-free: it registers nothing and mutates no state. Conditional event rules
	 * resolve against the current runtime context, exactly as an emit-time resolution would.
	 *
	 * @param {string|null} subscriberPath - The subscriber's api path to resolve for. `null` denotes a
	 *   host subscription and always resolves `allow`.
	 * @param {string} event - Event name.
	 * @returns {"deny"|"notify"|"allow"} The level that identity would be granted for this event under
	 *   the current rule set and runtime context.
	 * @throws {SlothletError} INVALID_ARGUMENT for a non-string/empty event, or a `subscriberPath` that
	 *   is neither a string nor `null`.
	 * @public
	 */
	resolveLevel(subscriberPath, event) {
		if (typeof event !== "string" || !event) {
			throw new this.SlothletError("INVALID_ARGUMENT", { argument: "event", expected: "a non-empty string", received: typeof event });
		}
		if (subscriberPath !== null && typeof subscriberPath !== "string") {
			throw new this.SlothletError(
				"INVALID_ARGUMENT",
				{ argument: "subscriberPath", expected: "a string or null", received: typeof subscriberPath },
				{ hint: "HINT_INVALID_ARGUMENT_PATH" }
			);
		}
		const pm = this.#permissions;
		// No permission manager → ungated (full payload), matching #levelFor and on().
		if (!pm) return "allow";
		// The USER context (`context.run()`'s), not the whole async-context store — event-rule conditions
		// see the same `ctx` as call-rule conditions (#511).
		const runtimeContext = this.slothlet.contextManager?.tryGetContext?.()?.context ?? null;
		return pm.resolveEventLevel(subscriberPath, event, runtimeContext);
	}

	/**
	 * Resolve (and cache) a subscription's delivery level. Cached against the permission manager's
	 * event-rules epoch so repeated emits do not re-run rule matching; the cache is bypassed when any
	 * event rule is conditional (the level can then vary with the per-request context).
	 *
	 * @param {object} sub - Subscription record.
	 * @param {string} event - Event name.
	 * @returns {"deny"|"notify"|"allow"} The resolved level.
	 * @private
	 */
	#levelFor(sub, event) {
		const pm = this.#permissions;
		// No permission manager → ungated (full payload).
		if (!pm) return "allow";

		const conditional = pm.hasConditionalEventRules;
		const epoch = pm.eventRulesEpoch;
		if (!conditional && sub.level != null && sub.levelEpoch === epoch) {
			return sub.level;
		}

		// The emitter's USER context, as in resolveLevel (#511).
		const runtimeContext = this.slothlet.contextManager?.tryGetContext?.()?.context ?? null;
		let level = pm.resolveEventLevel(sub.subscriberPath, event, runtimeContext);
		// A subscription made under another module's call as its ceiling is delivered at no more than that call
		// would be (#597).
		for (let i = 0, ceilingPaths = sub.ceilingPaths; i < ceilingPaths.length; i++) {
			const ceilingPath = ceilingPaths[i];
			const ceilingLevel = pm.resolveEventLevel(ceilingPath, event, runtimeContext);
			if (EVENT_LEVEL_RANK[ceilingLevel] < EVENT_LEVEL_RANK[level]) level = ceilingLevel;
		}
		// Only memoize the stable (non-conditional) case; conditional levels are recomputed each emit.
		sub.level = conditional ? null : level;
		sub.levelEpoch = epoch;
		return level;
	}

	/**
	 * Remove a subscription record from an event, pruning the empty event bucket.
	 * @param {string} event - Event name.
	 * @param {object} sub - Subscription record.
	 * @returns {void}
	 * @private
	 */
	#removeSub(event, sub) {
		const written = writeTarget(this);
		if (written !== this) return written.#removeSub(event, sub);
		const set = MapMethods.get(this.#subscribers, event);
		if (!set) return;
		// A record from another copy of this manager (an `off` handed out before a run forked) is found by its id and
		// listener: the copy of that subscription.
		if (!SetMethods.delete(set, sub)) {
			for (const own of setValues(set)) {
				if (own.id === sub.id && own.listener === sub.listener) {
					SetMethods.delete(set, own);
					break;
				}
			}
		}
		if (SetMethods.size(set) === 0) MapMethods.delete(this.#subscribers, event);
	}

	/**
	 * Surface a listener error as a non-fatal warning.
	 * @param {string} event - Event name.
	 * @param {Error} error - The error a listener threw or rejected with.
	 * @returns {void}
	 * @private
	 */
	#warnListener(event, error) {
		new this.SlothletWarning("WARNING_EVENT_HANDLER_ERROR", { event }, { cause: error });
	}

	/**
	 * Tear down all subscriptions. Called from `Slothlet.shutdown()`.
	 * @returns {void}
	 * @public
	 */
	shutdown() {
		// The instance's teardown of its own handler: the copies that hold it keep theirs.
		writeTarget(this, true);
		MapMethods.clear(this.#subscribers);
		MapMethods.clear(this.#ordinals);
		this.#strategy = null;
	}
}
