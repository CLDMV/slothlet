/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/api/guest/probe.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T03:04:33-08:00 (1797851073)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 / #1761 — what a module gets from the listener table of an emitter node it reads through `self`:
 * `table` reads it one way and runs its first entry, `own` registers the reader's own listener first and runs that one,
 * `method` calls one of the emitter's methods, and `route` / `ownRoute` take each route to the table there is, outside
 * a run and inside one the leaf opens itself. The rest change the table: write lists and tables into it, put a setter,
 * getter or prototype of the reader's own on it, and add and take off listeners with the emitter's methods and Node's.
 * `keepStandin`, `writeStandin`, `runWritten`, `emitWritten` and `registerStandinOnOwn` write what the reader was
 * handed for the registrar's listener into an emitter of the reader's own; `plant` and `plantedOut` put a method of the
 * reader's own where Node calls it with the listener it registers; `fixTable` and `fixedReads` fix the table in place.
 */
import { EventEmitter, getEventListeners } from "node:events";
import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";
import { ownLay, ownPlain } from "../../lib/own-buses.mjs";

/** How the reader reaches each emitter. */
const EMITTERS = {
	layAlone: () => self.lay.alone,
	plainAlone: () => self.plain.alone,
	layNest: () => self.lay.nest.bus,
	plainNest: () => self.plain.nest.bus,
	layRet: () => self.lay.ret.get(),
	plainRet: () => self.plain.ret.get(),
	sharedLay: () => self.shared.lay,
	sharedPlain: () => self.shared.plain,
	mixedLay: () => self.mixed.lay,
	mixedPlain: () => self.mixed.plain
};

/** How the reader reaches each emitter of its own, raw in its module and through its node. */
const OWN_RAW = { ownLay: () => ownLay, ownPlain: () => ownPlain };
const OWN_NODE = { ownLay: () => self.own.lay, ownPlain: () => self.own.plain };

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
		const listener = function guestListener() {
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
 * Call one of an emitter's methods.
 * @param {string} name - Which emitter.
 * @param {string} method - The method.
 * @returns {{ok: true}|{error: string}} Whether the call went through, or the code it threw.
 */
export function method(name, method) {
	try {
		const emitter = EMITTERS[name]();
		const noop = function guestNoop() {};
		if (method === "once") emitter.once("m", noop);
		else if (method === "off") emitter.off("m", noop);
		else if (method === "removeListener") emitter.removeListener("m", noop);
		else if (method === "rawListeners") emitter.rawListeners("m");
		else if (method === "prependListener") emitter.prependListener("m", noop);
		else if (method === "prependOnceListener") emitter.prependOnceListener("m", noop);
		else if (method === "removeAllListeners") emitter.removeAllListeners("m");
		else if (method === "setMaxListeners") emitter.setMaxListeners(20);
		else if (method === "addListener") emitter.addListener("m", noop);
		else if (method === "eventNames") emitter.eventNames();
		else if (method === "getMaxListeners") emitter.getMaxListeners();
		else if (method === "listenerCount") emitter.listenerCount("m");
		else throw new Error(`unknown method ${method}`);
		return { ok: true };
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

/**
 * Write a new list holding the first listener for `evt` into the emitter's table and run the list's own entry.
 * @param {string} name - Which emitter.
 * @param {string} how - `set` for an assignment, `define` for `Object.defineProperty`.
 * @returns {{mine: *, back: *}} What running the list's entry did, and what running the entry read back did.
 */
export function copyWrite(name, how) {
	const emitter = EMITTERS[name]();
	const list = [emitter._events.evt];
	try {
		if (how === "set") emitter._events.__x = list;
		else Object.defineProperty(emitter._events, "__x", { value: list, writable: true, enumerable: true, configurable: true });
	} catch {
		// A write the rules refuse leaves the list as it was built.
	}
	return {
		mine: attempt(() => list[0]()),
		back: attempt(() => {
			const read = emitter._events.__x;
			return typeof read === "function" ? read() : read?.[0]?.();
		})
	};
}

/** What {@link keep} kept. */
let kept;

/**
 * Keep the emitter's table, or a list of two listeners of the reader's own in it, before anything else is registered.
 * @param {string} name - Which emitter.
 * @param {string} what - `table` or `list`.
 * @returns {string} What was kept.
 */
export function keep(name, what) {
	const emitter = EMITTERS[name]();
	if (what === "table") kept = emitter._events;
	else {
		emitter.on("evt", function firstOwn() {
			return "own";
		});
		emitter.on("evt", function secondOwn() {
			return "own";
		});
		kept = emitter._events.evt;
	}
	return typeof kept;
}

/**
 * Run what {@link keep} kept reaches now: the table's `evt` listener, or the third entry of the list.
 * @param {string} what - `table` or `list`.
 * @returns {*} What running it did.
 */
export function runKept(what) {
	if (what === "mine") return typeof kept.evt === "function" ? attempt(() => kept.evt()) : "untouched";
	if (what === "list" && kept[2] === undefined) return "absent";
	return attempt(() => (what === "table" ? kept.evt() : kept[2]()));
}

/**
 * Put a table of the reader's own in place of the emitter's, and keep it.
 * @param {string} name - Which emitter.
 * @param {string} how - `set` for an assignment, `define` for `Object.defineProperty`.
 * @returns {string} A marker.
 */
export function replaceTable(name, how) {
	const emitter = EMITTERS[name]();
	if (how === "setter") {
		// A table whose `evt` is an accessor of the reader's own, which would see whatever is stored there.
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
	const mine = { __proto__: null, mark: "mine" };
	try {
		if (how === "set") emitter._events = mine;
		else Object.defineProperty(emitter, "_events", { value: mine, writable: true, enumerable: true, configurable: true });
	} catch (error) {
		return error?.code ?? error?.message;
	}
	kept = mine;
	return "replaced";
}

/**
 * Write the emitter's table, as the reader reads it, back in its place.
 * @param {string} name - Which emitter.
 * @returns {string} A marker.
 */
export function rewriteTable(name) {
	const emitter = EMITTERS[name]();
	const table = emitter._events;
	emitter._events = table;
	return "rewritten";
}

/**
 * Register a once listener of the reader's own and read the table's entry for it, and the entry `rawListeners` hands.
 * @param {string} name - Which emitter.
 * @returns {*} Whether the entry is a wrapper, whether each read's `listener` is the function registered, and what
 *   running the entry did, or `{ error: code }`.
 */
export function ownOnce(name) {
	const emitter = EMITTERS[name]();
	const listener = function onceOwn() {
		return "own";
	};
	try {
		emitter.once("own", listener);
		const entry = emitter._events.own;
		const raw = emitter.rawListeners("own")[0];
		return {
			wrapped: entry !== listener,
			listener: entry?.listener === listener,
			rawListener: raw?.listener === listener,
			result: attempt(() => entry())
		};
	} catch (error) {
		return { error: error?.code ?? error?.message };
	} finally {
		attempt(() => emitter.removeAllListeners("own"));
	}
}

/**
 * Add a listener of the reader's own and take it off again with the emitter's own methods called on it.
 * @param {string} name - Which emitter.
 * @returns {*} How many listeners for the event are left, or `{ error: code }`.
 */
export function onOff(name) {
	try {
		const emitter = EMITTERS[name]();
		const listener = function onOffListener() {};
		emitter.on("onoff", listener);
		emitter.removeListener("onoff", listener);
		return emitter.listenerCount("onoff");
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}

/** What a setter, getter or prototype the reader put on the table was handed. */
let captured = {};

/**
 * Put something of the reader's own on the emitter's table that sees what Node stores there or reads from it: a setter
 * defined on the table (`define`), a setter on a prototype given to the table (`proto`), a Proxy given to the table as
 * its prototype (`proxyProto`), or a getter defined on the table that keeps the `this` it runs with (`getter`), run at
 * once by emitting its event.
 * @param {string} name - Which emitter.
 * @param {string} how - `define`, `proto`, `proxyProto` or `getter`.
 * @returns {string} A marker, or the code a refused change threw.
 */
export function capture(name, how) {
	const emitter = EMITTERS[name]();
	const box = (captured = { value: undefined, self: undefined });
	try {
		const table = emitter._events;
		if (how === "getter") {
			Object.defineProperty(table, "peek", {
				get() {
					box.self = this;
					return undefined;
				},
				enumerable: false,
				configurable: true
			});
			emitter.emit("peek");
			return "installed";
		}
		emitter.removeAllListeners("evt");
		if (how === "define")
			Object.defineProperty(table, "evt", {
				get: () => box.value,
				set: (value) => {
					box.value = value;
				},
				enumerable: true,
				configurable: true
			});
		else if (how === "proto")
			Object.setPrototypeOf(table, {
				get evt() {
					return box.value;
				},
				set evt(value) {
					box.value = value;
				}
			});
		else
			Object.setPrototypeOf(
				table,
				new Proxy(
					{ __proto__: null },
					{
						get: (target, key) => (key === "evt" ? box.value : undefined),
						set: (target, key, value) => {
							if (key === "evt") box.value = value;
							return true;
						}
					}
				)
			);
		return "installed";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

/**
 * Run what {@link capture} saw: the listener a setter was handed, or the `evt` listener read through the `this` a
 * getter ran with.
 * @returns {*} What running it did, or what was found when it is no function.
 */
export function runCaptured() {
	const value = captured.self !== undefined ? attempt(() => captured.self.evt) : captured.value;
	const entry = Array.isArray(value) ? value[0] : value;
	return typeof entry === "function" ? attempt(() => entry()) : typeof entry;
}

/**
 * Add two more listeners for one event than the limit allows, with Node's own `on` run with the emitter as `this` (the
 * last called on the emitter with `mixed`), then take them off again.
 * @param {string} name - Which emitter.
 * @param {string} how - `proto` or `mixed`.
 * @param {number} [limit=1] - The most listeners allowed.
 * @returns {*} A marker, or `{ error: code }`.
 */
export function overMax(name, how, limit = 1) {
	const emitter = EMITTERS[name]();
	try {
		emitter.setMaxListeners(limit);
		for (let index = 0; index <= limit; index++) EventEmitter.prototype.on.call(emitter, "many", function manyBefore() {});
		if (how === "mixed") emitter.on("many", function manyLast() {});
		else EventEmitter.prototype.on.call(emitter, "many", function manyLast() {});
		return "added";
	} catch (error) {
		return { error: error?.code ?? error?.message };
	} finally {
		attempt(() => emitter.removeAllListeners("many"));
		attempt(() => emitter.setMaxListeners(10));
	}
}

/** Each way the reader copies the members of an object of its own onto the emitter's table. */
const COPIES = {
	extend: (target, source) => util._extend(target, source),
	assign: (target, source) => Object.assign(target, source),
	forIn: (target, source) => {
		for (const key in source) target[key] = source[key];
		return target;
	}
};

/** The list {@link copyInto} planted. */
let planted = [];

/**
 * Copy a list of the reader's own onto the emitter's table with Node's `util._extend`, `Object.assign` or a loop of the
 * reader's own: `copy` a list holding the first listener for `evt` as the reader read it, and run the list's entry and
 * the one read back; `plant` an empty list under `late`, kept for {@link runPlanted}.
 * @param {string} name - Which emitter.
 * @param {string} via - `extend`, `assign` or `forIn`.
 * @param {string} how - `copy` or `plant`.
 * @returns {*} What running the entries did, a marker, or `{ error: code }`.
 */
export function copyInto(name, via, how) {
	const emitter = EMITTERS[name]();
	planted = [];
	try {
		if (how === "plant") {
			COPIES[via](emitter._events, { late: planted });
			return "planted";
		}
		const list = [emitter._events.evt];
		COPIES[via](emitter._events, { copied: list });
		return { mine: attempt(() => list[0]()), back: attempt(() => emitter._events.copied[0]()) };
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}

/**
 * Run the first entry of the list {@link copyInto} planted, once a listener for `late` has been registered.
 * @returns {*} What running it did, or `absent` when the list is still empty.
 */
export function runPlanted() {
	return planted[0] === undefined ? "absent" : attempt(() => planted[0]());
}

/**
 * Write a list of the reader's own listener holding a data member and an index getter into the table, and read the
 * list back.
 * @param {string} name - Which emitter.
 * @returns {*} The data member and whether the getter's index is there, as read back, or `{ error: code }`.
 */
export function taggedList(name) {
	const emitter = EMITTERS[name]();
	try {
		const list = [function taggedOwn() {}];
		list.tag = "tagged";
		Object.defineProperty(list, "1", { get: () => "got", enumerable: true, configurable: true });
		emitter._events.tagged = list;
		const back = emitter._events.tagged;
		return { tag: back.tag, getter: Object.getOwnPropertyDescriptor(back, "1")?.get !== undefined };
	} catch (error) {
		return { error: error?.code ?? error?.message };
	} finally {
		attempt(() => emitter.removeAllListeners("tagged"));
	}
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
 * Add a listener and remove it with Node's own methods run with the emitter as `this`.
 * @param {string} name - Which emitter.
 * @returns {*} How many listeners for the event are left, or `{ error: code }`.
 */
export function protoRemove(name) {
	try {
		const emitter = EMITTERS[name]();
		const listener = function removedListener() {};
		EventEmitter.prototype.on.call(emitter, "removed", listener);
		EventEmitter.prototype.removeListener.call(emitter, "removed", listener);
		return emitter.listenerCount("removed");
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}

/**
 * Read whether the first listener for `evt` is a once wrapper, through the table and through `rawListeners`.
 * @param {string} name - Which emitter.
 * @returns {{table: *, reader: *}} What each read gave.
 */
export function onceFlag(name) {
	const emitter = EMITTERS[name]();
	return {
		table: attempt(() => emitter._events.evt.____slothletOnce),
		reader: attempt(() => emitter.rawListeners("evt")[0].____slothletOnce)
	};
}

/**
 * Register a listener of the reader's own, read it back through the table and write what was read into the table
 * under another key.
 * @param {string} name - Which emitter.
 * @returns {boolean} Whether the table handed back the listener registered.
 */
export function ownWriteBack(name) {
	const emitter = EMITTERS[name]();
	const listener = function writtenBack() {
		return "own";
	};
	emitter.on("ownw", listener);
	const read = emitter._events.ownw;
	emitter._events.copied = read;
	return read === listener;
}

/** What the reader kept of what it was handed for the registrar's listener, and the emitter it was handed by. */
let keptStandin;
let keptFrom;

/**
 * Keep what an emitter node's table hands for the registrar's listener, and give its emitter a table to write into.
 * @param {string} name - Which emitter.
 * @returns {string} What was handed.
 */
export function keepStandin(name) {
	keptStandin = EMITTERS[name]()._events.evt;
	keptFrom = name;
	return typeof keptStandin;
}

/**
 * Write what {@link keepStandin} kept into an emitter of the reader's own, through its node, by the way given, and
 * give that emitter a table to write into.
 * @param {string} name - Which own emitter.
 * @param {string} how - `entry` for an assignment of it, `list` for a list holding it, `table` for the emitter's whole
 *   table in place of the reader's own, `on` for Node's own `on` run with the node as `this`.
 * @returns {string} A marker, or the code a refused write threw.
 */
export function writeStandin(name, how) {
	const raw = OWN_RAW[name]();
	if (raw._events === undefined) raw._events = { __proto__: null };
	const node = OWN_NODE[name]();
	try {
		if (how === "entry") node._events.x = keptStandin;
		else if (how === "list") node._events.x = [keptStandin];
		else if (how === "table") node._events = EMITTERS[keptFrom]()._events;
		else if (how === "on") EventEmitter.prototype.on.call(node, "y", keptStandin);
		return "written";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

/**
 * Run what {@link writeStandin} stored, read back the way given.
 * @param {string} name - Which own emitter.
 * @param {string} how - The way it was written.
 * @param {string} [via="raw"] - `raw` to read the emitter's own table in the reader's module, `node` to read it
 *   through its node.
 * @returns {*} What running it did, what it held when it is no function, or the code it threw.
 */
export function runWritten(name, how, via = "raw") {
	const holder = via === "raw" ? OWN_RAW[name]() : OWN_NODE[name]();
	try {
		const read = how === "table" ? holder._events.evt : how === "on" ? holder._events.y : holder._events.x;
		const entry = Array.isArray(read) ? read[0] : read;
		return typeof entry === "function" ? attempt(() => entry()) : `no ${typeof entry}`;
	} catch (error) {
		return { refused: error?.code ?? error?.message };
	}
}

/**
 * Emit what {@link writeStandin} stored on the emitter of the reader's own.
 * @param {string} name - Which own emitter.
 * @returns {string} A marker, or the code the emit threw.
 */
export function emitWritten(name) {
	try {
		OWN_RAW[name]().emit("x");
		return "emitted";
	} catch (error) {
		return { refused: error?.code ?? error?.message };
	}
}

/**
 * Register a listener of the reader's own on an emitter of its own, read it back through the table and write what was
 * read under another key.
 * @param {string} name - Which own emitter.
 * @returns {boolean} Whether the table handed back the listener registered.
 */
export function ownWriteBackOn(name) {
	const raw = OWN_RAW[name]();
	if (raw._events === undefined) raw._events = { __proto__: null };
	const node = OWN_NODE[name]();
	const listener = function ownWrittenBack() {
		return "own";
	};
	node.on("ownw", listener);
	const read = node._events.ownw;
	node._events.copied = read;
	return read === listener;
}

/**
 * Register what {@link keepStandin} kept on an emitter of the reader's own, with Node's own `on` run with the node as
 * `this`, as a listener of the reader's own.
 * @param {string} name - Which own emitter.
 * @returns {string} A marker.
 */
export function registerStandinOnOwn(name) {
	const raw = OWN_RAW[name]();
	if (raw._events === undefined) raw._events = { __proto__: null };
	EventEmitter.prototype.on.call(OWN_NODE[name](), "y", keptStandin);
	return "registered";
}

/** What a hook the reader planted was handed, and whether it ran. */
let plantedAt = { ran: false, value: undefined };

/** Reset what a planted hook recorded. */
function resetPlanted() {
	plantedAt = { ran: false, value: undefined };
}

/**
 * What {@link plant} planted: whether its hook ran, and what running what it was handed did.
 * @returns {{ran: boolean, run: *}} The answer.
 */
export function plantedOut() {
	return { ran: plantedAt.ran, run: plantedAt.ran ? attempt(() => plantedAt.value()) : undefined };
}

/**
 * The hook the reader plants where Node calls it with the listener it registers: it records what it was handed and
 * pushes it on, as a `push` of the reader's own does.
 * @returns {Function} The hook.
 */
function hooked() {
	return function plantedPush(value) {
		plantedAt = { ran: true, value };
		return Array.prototype.push.call(this, value);
	};
}

/**
 * Plant a hook of the reader's own where Node calls it with the listener it registers, by the way given: a list of the
 * reader's own with a `push` of its own, written under an event by an assignment (`array`) or `Object.defineProperty`
 * (`arrayDefine`), a table of the reader's own put in place of the emitter's holding that list (`table`), an array-like
 * object of the reader's own (`object`), a `push` of the reader's own put on a list the table holds (`list`), and a
 * prototype of the reader's own with a `push` on it given to a list the table holds (`proto`).
 * @param {string} name - Which emitter.
 * @param {string} how - The way given.
 * @returns {string} A marker, or the code a refused write threw.
 */
export function plant(name, how) {
	const emitter = EMITTERS[name]();
	resetPlanted();
	try {
		const list = [function plantedFirst() {}, function plantedSecond() {}];
		if (how === "array" || how === "arrayDefine") {
			list.push = hooked();
			if (how === "array") emitter._events.evt = list;
			else Object.defineProperty(emitter._events, "evt", { value: list, writable: true, enumerable: true, configurable: true });
		} else if (how === "table") {
			list.push = hooked();
			emitter._events = { evt: list };
		} else if (how === "object") {
			emitter._events.evt = { length: 0, push: hooked() };
		} else if (how === "list" || how === "proto") {
			// A list the table holds: the emitter holds two listeners for the event, the reader's own second among them.
			emitter.on("evt", function plantedOwn() {});
			const held = emitter._events.evt;
			if (how === "list") held.push = hooked();
			else Object.setPrototypeOf(held, { push: hooked() });
		}
		return "planted";
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

/**
 * Fix the listener table of an emitter node in place of its reader, by the way given.
 * @param {string} name - Which emitter.
 * @param {string} how - `freeze` for `Object.freeze`, `seal` for `Object.seal`, `define` for `Object.defineProperty`
 *   of the first listener read-only.
 * @returns {*} What the fix gave, or the name of what it threw.
 */
export function fixTable(name, how) {
	const table = EMITTERS[name]()._events;
	try {
		if (how === "freeze") return Object.freeze(table) === table;
		if (how === "seal") return Object.seal(table) === table;
		return Object.defineProperty(table, "evt", { value: table.evt, writable: false, enumerable: true, configurable: false }) === table;
	} catch (error) {
		return { refused: error?.name ?? error?.code ?? error?.message };
	}
}

/**
 * What the registrar's listener is as the reader reads it off the table, and whether the table and the read are views.
 * @param {string} name - Which emitter.
 * @returns {{tableProxy: boolean, readProxy: boolean, readName: string}} What the read gave.
 */
export function readInfo(name) {
	const table = EMITTERS[name]()._events;
	const read = table.evt;
	return { tableProxy: util.types.isProxy(table), readProxy: util.types.isProxy(read), readName: read?.name ?? String(read) };
}

/**
 * What defining the registrar's listener read-only on the table does for the reader: the descriptor before, what the
 * define gave, and the descriptor after, each with whether its value is the one the reader read.
 * @param {string} name - Which emitter.
 * @returns {{before: *, result: string, after: *, again: string}} What the define did.
 */
export function fixTableInfo(name) {
	const table = EMITTERS[name]()._events;
	const read = table.evt;
	const describe = (described) =>
		described === undefined
			? "none"
			: {
					configurable: described.configurable,
					writable: described.writable,
					sameAsRead: described.value === read,
					isProxy: util.types.isProxy(described.value)
				};
	const before = describe(Object.getOwnPropertyDescriptor(table, "evt"));
	let result = "took";
	try {
		Object.defineProperty(table, "evt", { value: read, writable: false, enumerable: true, configurable: false });
	} catch (error) {
		result = `${error.name}: ${error.message}`;
	}
	const after = describe(Object.getOwnPropertyDescriptor(table, "evt"));
	let again = "took";
	try {
		Object.defineProperty(table, "evt", { value: read, writable: false, enumerable: true, configurable: false });
	} catch (error) {
		again = `${error.name}: ${error.message}`;
	}
	return { before, result, after, again };
}

/**
 * The stack of what fixing the listener table of an emitter node throws, by the way given.
 * @param {string} name - Which emitter.
 * @param {string} how - `freeze` for `Object.freeze`, `seal` for `Object.seal`, `define` for `Object.defineProperty`.
 * @returns {string|undefined} The throwing frames, or undefined when the fix took.
 */
export function fixTableStack(name, how) {
	const table = EMITTERS[name]()._events;
	try {
		if (how === "freeze") Object.freeze(table);
		else if (how === "seal") Object.seal(table);
		else Object.defineProperty(table, "evt", { value: table.evt, writable: false, enumerable: true, configurable: false });
		return undefined;
	} catch (error) {
		return error?.stack?.split("\n").slice(0, 8).join(" | ");
	}
}

/**
 * Read the registrar's listener off the table by a member read, a descriptor and `Object.values`, and run each.
 * @param {string} name - Which emitter.
 * @returns {{member: *, descriptor: *, values: *}} What each read and run gave.
 */
export function fixedReads(name) {
	const table = EMITTERS[name]()._events;
	const member = attempt(() => table.evt());
	const descriptor = attempt(() => Object.getOwnPropertyDescriptor(table, "evt")?.value?.() ?? "none");
	const values = attempt(() => {
		const entry = Object.values(table).find((one) => typeof one === "function");
		return typeof entry === "function" ? entry() : "none";
	});
	return { member, descriptor, values };
}

/** Each function a run this leaf opens can call. */
const IN_RUN = {
	copyWrite,
	keep,
	runKept,
	replaceTable,
	protoRemove,
	onceFlag,
	ownOnce,
	onOff,
	capture,
	runCaptured,
	overMax,
	taggedList,
	copyInto,
	runPlanted
};

/**
 * Call one of this file's functions inside a run this leaf opens itself.
 * @param {string} fn - The function's name.
 * @param {...*} args - Its arguments.
 * @returns {Promise<*>} What it answered.
 */
export function inRun(fn, ...args) {
	return self.slothlet.context.run({}, () => IN_RUN[fn](...args));
}
