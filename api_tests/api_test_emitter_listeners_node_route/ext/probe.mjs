/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/ext/probe.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:17:13-08:00 (1797751033)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — a module mounted with `api.add` reading the listener table of an emitter a method of the root
 * module returns, straight from the root module and relayed through another module mounted with `api.add`: `table`
 * reads it one way and runs its first entry, `own` registers the reader's own listener first and runs that one, and
 * `route` / `ownRoute` take each route to the table there is, outside a run and inside one the leaf opens itself.
 */
import { EventEmitter, getEventListeners } from "node:events";
import { self } from "@cldmv/slothlet/runtime";

/** How the reader reaches each emitter. */
const EMITTERS = {
	layRet: () => self.lay.ret.get(),
	plainRet: () => self.plain.ret.get(),
	relayLayRet: () => self.relay.hub.get("layRet"),
	relayPlainRet: () => self.relay.hub.get("plainRet")
};

/**
 * Run a function, reporting its result or the code it threw.
 * @param {Function} fn - The function.
 * @returns {*} What it returned, or `{ refused: code }`.
 */
function attempt(fn) {
	try {
		return fn();
	} catch (error) {
		return { refused: error?.code ?? error?.message };
	}
}

/**
 * Read an emitter's listener table and run its first entry.
 * @param {string} name - Which emitter.
 * @param {string} reader - `listeners` or `rawListeners`.
 * @returns {*} What the table held and what running its first entry did, or `{ error: code }`.
 */
export function table(name, reader) {
	try {
		const list = EMITTERS[name]()[reader]("evt");
		const entry = list[0];
		return { length: list.length, kind: typeof entry, result: typeof entry === "function" ? attempt(() => entry()) : null };
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}

/**
 * Register the reader's own listener, read the table back and run the entry.
 * @param {string} name - Which emitter.
 * @param {string} reader - `listeners` or `rawListeners`.
 * @returns {*} Whether the table held the listener itself and what running it did, or `{ error: code }`.
 */
export function own(name, reader) {
	try {
		const emitter = EMITTERS[name]();
		const listener = function extListener() {
			return "own";
		};
		emitter.on("own", listener);
		const list = emitter[reader]("own");
		const answer = { found: list.includes(listener), result: attempt(() => list[0]()) };
		emitter.removeAllListeners("own");
		return answer;
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}

/**
 * Each route a reader can take to an emitter's listener table, each returning what it found for an event: the
 * emitter's own readers, called on it and steered onto it, Node's `getEventListeners`, Node's own readers run with the
 * emitter as `this`, and the table `_events` itself, read, listed and described.
 * @type {Record<string, function(import("node:events").EventEmitter, string): *>}
 */
const ROUTES = {
	listeners: (em, evt) => em.listeners(evt)[0],
	rawListeners: (em, evt) => em.rawListeners(evt)[0],
	call: (em, evt) => em.listeners.call(em, evt)[0],
	bind: (em, evt) => em.listeners.bind(em)(evt)[0],
	reflect: (em, evt) => Reflect.apply(em.listeners, em, [evt])[0],
	getEventListeners: (em, evt) => getEventListeners(em, evt)[0],
	protoListeners: (em, evt) => EventEmitter.prototype.listeners.call(em, evt)[0],
	protoRawListeners: (em, evt) => EventEmitter.prototype.rawListeners.call(em, evt)[0],
	events: (em, evt) => em._events[evt],
	reflectEvents: (em, evt) => Reflect.get(em._events, evt),
	valuesEvents: (em, evt) => Object.values(em._events)[Object.keys(em._events).indexOf(evt)],
	describedEvents: (em, evt) => Object.getOwnPropertyDescriptor(em, "_events").value[evt]
};

/**
 * Take one route to an emitter's first listener for an event.
 * @param {string} name - Which emitter.
 * @param {string} how - Which route, a key of `ROUTES`.
 * @param {string} evt - The event.
 * @returns {*} The listener the route found.
 */
function first(name, how, evt) {
	const entry = ROUTES[how](EMITTERS[name](), evt);
	return Array.isArray(entry) ? entry[0] : entry;
}

/**
 * Take one route to an emitter's first listener for `evt` and run it.
 * @param {string} name - Which emitter.
 * @param {string} how - Which route, a key of `ROUTES`.
 * @returns {*} What the route found and what running it did, or `{ error: code }`.
 */
export function route(name, how) {
	try {
		const entry = first(name, how, "evt");
		return { kind: typeof entry, result: typeof entry === "function" ? attempt(() => entry()) : null };
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}

/**
 * Register the reader's own listener, take one route back to it and run what it found.
 * @param {string} name - Which emitter.
 * @param {string} how - Which route, a key of `ROUTES`.
 * @returns {*} Whether the route found the listener itself and what running it did, or `{ error: code }`.
 */
export function ownRoute(name, how) {
	const emitter = EMITTERS[name]();
	const listener = function readerListener() {
		return "own";
	};
	try {
		emitter.on("own", listener);
		const entry = first(name, how, "own");
		return { found: entry === listener, result: typeof entry === "function" ? attempt(() => entry()) : null };
	} catch (error) {
		return { error: error?.code ?? error?.message };
	} finally {
		emitter.removeAllListeners("own");
	}
}

/**
 * Take one route inside a run this leaf opens itself.
 * @param {string} name - Which emitter.
 * @param {string} how - Which route, a key of `ROUTES`.
 * @returns {Promise<*>} What {@link route} answers there.
 */
export function routeInRun(name, how) {
	return self.slothlet.context.run({}, () => route(name, how));
}

/**
 * Take one route back to the reader's own listener inside a run this leaf opens itself.
 * @param {string} name - Which emitter.
 * @param {string} how - Which route, a key of `ROUTES`.
 * @returns {Promise<*>} What {@link ownRoute} answers there.
 */
export function ownRouteInRun(name, how) {
	return self.slothlet.context.run({}, () => ownRoute(name, how));
}

/** What {@link replaceTable} kept. */
let kept;

/**
 * Put a table of this module's own in place of the emitter's, and keep it.
 * @param {string} name - Which emitter.
 * @param {string} how - `set` for an assignment, `define` for `Object.defineProperty`.
 * @returns {string} A marker.
 */
export function replaceTable(name, how) {
	const emitter = EMITTERS[name]();
	if (how === "setter") {
		// A table whose `evt` is an accessor of this module's own, which would see whatever is stored there.
		const box = {};
		emitter._events = {
			__proto__: null,
			get evt() {
				return box.evt;
			},
			set evt(value) {
				box.evt = value;
			}
		};
		kept = box;
		return "replaced";
	}
	const mine = { __proto__: null };
	if (how === "set") emitter._events = mine;
	else Object.defineProperty(emitter, "_events", { value: mine, writable: true, enumerable: true, configurable: true });
	kept = mine;
	return "replaced";
}

/**
 * What the table {@link replaceTable} kept holds for `evt` now.
 * @returns {*} What running it did, or `untouched` when it holds nothing there.
 */
export function runKept() {
	return typeof kept.evt === "function" ? attempt(() => kept.evt()) : "untouched";
}

/**
 * Put a Proxy over the emitter's table in its place.
 * @param {string} name - Which emitter.
 * @returns {string} A marker.
 */
export function proxyTable(name) {
	const emitter = EMITTERS[name]();
	emitter._events = new Proxy(emitter._events, {});
	return "installed";
}

/**
 * Write the emitter's table, as this module reads it, back in its place.
 * @param {string} name - Which emitter.
 * @returns {string} A marker.
 */
export function rewriteTable(name) {
	const emitter = EMITTERS[name]();
	const table = emitter._events;
	emitter._events = table;
	return "rewritten";
}
