/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_front_values/api/writer.mjs
 *	@Date: 2026-12-01T15:03:49-08:00 (1796166229)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T13:19:53-08:00 (1796246393)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that writes and reads the `data` file's values through `self`, or a value it is handed.
 * @module api_tests/api_test_run_host_front_values/api/writer
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * A read that answers the error's constructor name instead of throwing, so a Proxy-invariant `TypeError` is seen
 * rather than swallowed.
 * @param {function(): *} read - The read.
 * @returns {*} What it read, or the error's constructor name.
 */
function attempt(read) {
	try {
		return read();
	} catch (error) {
		return "THREW " + error.constructor.name;
	}
}

/**
 * What a value reads as: extensibility and the closings, own keys, a member's descriptor, the member and whether it is
 * held. A read that throws answers the error's constructor name.
 * @param {object} object - The value.
 * @param {string|symbol} key - The member read.
 * @returns {object} The reads.
 */
function look(object, key = "x") {
	return {
		isExtensible: attempt(() => Object.isExtensible(object)),
		isFrozen: attempt(() => Object.isFrozen(object)),
		isSealed: attempt(() => Object.isSealed(object)),
		keys: attempt(() => Reflect.ownKeys(object).map(String)),
		descriptor: attempt(() => JSON.stringify(Object.getOwnPropertyDescriptor(object, key)) ?? "undefined"),
		read: attempt(() => object[key]),
		has: attempt(() => key in object)
	};
}

/**
 * Add a key to the `Map` at `data.<name>` through `self`.
 * @param {string} name - The member of `data`.
 * @param {string} key - The key.
 * @returns {boolean} True.
 */
export function write(name, key) {
	self.data[name].set(key, 1);
	return true;
}

/**
 * Add a key to the `Map` the `data` file's `outer` holds at `"inner"`, through `self`.
 * @param {string} key - The key.
 * @returns {boolean} True.
 */
export function writeInner(key) {
	self.data.outer.get("inner").set(key, 1);
	return true;
}

/**
 * The keys of the `Map` at `data.<name>` as `self` reads it.
 * @param {string} [name="map"] - The member of `data`.
 * @returns {Array<*>} The keys.
 */
export function keys(name = "map") {
	return [...self.data[name].keys()];
}

/**
 * Add a key to a `Map` the caller hands over.
 * @param {Map} map - The map.
 * @param {string} key - The key.
 * @returns {boolean} True.
 */
export function put(map, key) {
	map.set(key, 1);
	return true;
}

let kept = null;

/**
 * Keep a value the caller hands over, for {@link useKept}.
 * @param {*} value - The value.
 * @returns {boolean} True.
 */
export function keep(value) {
	kept = value;
	return true;
}

/**
 * Add a key to the `Map` {@link keep} kept, and read its keys.
 * @param {string} key - The key.
 * @returns {Array<*>} The keys.
 */
export function useKept(key) {
	kept.set(key, 1);
	return [...kept.keys()];
}

/**
 * Write a new `Map` holding `key` at `data.fresh` through `self`.
 * @param {string} key - The key.
 * @returns {boolean} True.
 */
export function writeFresh(key) {
	self.data.fresh = new Map([[key, 1]]);
	return true;
}

/**
 * Close the plain object the `data` file's `holder` holds at `"o"`, as this file's own view of it reads it: the run's
 * view of the object, as `self` hands it to this file in a run. Answers what the closing answered, or the error's
 * constructor name when it threw.
 * @param {string} how - The closing: `"preventExtensions"`, `"seal"` or `"freeze"`.
 * @returns {string} What it answered.
 */
export function closeRawView(how) {
	const object = self.data.holder.get("o");
	try {
		Object[how](object);
		return "ok";
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * What this file's view of the object the `data` file's `holder` holds at `"o"` reads: its own keys, whether it is
 * frozen, sealed or extensible, the descriptor of `x`, and whether `x` reads. A read that throws answers the error's
 * constructor name, so a Proxy-invariant `TypeError` is seen rather than swallowed.
 * @returns {object} The reads.
 */
export function rawViewState() {
	const object = self.data.holder.get("o");
	const attempt = (read) => {
		try {
			return read();
		} catch (error) {
			return "THREW " + error.constructor.name;
		}
	};
	return {
		keys: attempt(() => Reflect.ownKeys(object).map(String)),
		isFrozen: attempt(() => Object.isFrozen(object)),
		isSealed: attempt(() => Object.isSealed(object)),
		isExtensible: attempt(() => Object.isExtensible(object)),
		descriptor: attempt(() => Object.getOwnPropertyDescriptor(object, "x")?.configurable),
		read: attempt(() => object.x)
	};
}

/**
 * Close what the `data` file's `holder` holds at `key` as this file's own view of it reads it, with a write and a
 * further closing between: `close`, then a write of `prop`, then a `freeze`, then the reads. Each step's answer, and a
 * read that throws answers the error's constructor name, so a Proxy-invariant `TypeError` is seen rather than
 * swallowed.
 * @param {string} key - The member of `holder`.
 * @param {string} how - The first closing: `"preventExtensions"` or `"seal"`.
 * @param {string|symbol} [prop="x"] - The member written between the closings.
 * @param {*} [value=2] - The value written.
 * @returns {object} The steps and the reads at the end.
 */
export function closeWriteFreeze(key, how, prop = "x", value = 2) {
	const object = self.data.holder.get(key);
	const steps = { __proto__: null };
	steps.close = attempt(() => {
		Object[how](object);
		return "ok";
	});
	steps.write = attempt(() => {
		object[prop] = value;
		return object[prop];
	});
	steps.freeze = attempt(() => {
		Object.freeze(object);
		return "ok";
	});
	steps.look = look(object, prop);
	return steps;
}

/**
 * Write `value` to `prop` of what the `data` file's `holder` holds at `key`, through `self`: in a run this is the
 * module's own view of it, outside every run the instance's object.
 * @param {string} key - The member of `holder`.
 * @param {string|symbol} prop - The member written.
 * @param {*} value - The value written.
 * @returns {*} What the write left, or the error's constructor name.
 */
export function writeMember(key, prop, value) {
	const object = self.data.holder.get(key);
	return attempt(() => {
		object[prop] = value;
		return object[prop];
	});
}

/**
 * Delete `prop` of what the `data` file's `holder` holds at `key`, through `self`: outside every run this is the
 * instance's object.
 * @param {string} key - The member of `holder`.
 * @param {string|symbol} prop - The member deleted.
 * @returns {boolean} What the deletion answered, or the error's constructor name.
 */
export function deleteMember(key, prop) {
	const object = self.data.holder.get(key);
	return attempt(() => Reflect.deleteProperty(object, prop));
}

/**
 * Whether the built-in at `data.<name>` reads closed, as `self` holds its own copy of it in a run.
 * @param {string} [name="map"] - The member of `data`.
 * @returns {object} The reads.
 */
export function builtinLook(name = "map") {
	return look(self.data[name], "length");
}

let closed = null;

/**
 * Close what the `data` file's `holder` holds at `key` as this file's own view of it reads it, and keep the view, for
 * {@link readClosed}: a closing a module's own view takes, read once the run is over.
 * @param {string} key - The member of `holder`.
 * @param {string} how - The closing: `"preventExtensions"`, `"seal"` or `"freeze"`.
 * @param {boolean} [addProp=false] - Whether a member `y` is added before the closing.
 * @param {string|symbol} [prop="x"] - The member the reads answer.
 * @returns {object} The closing's answer and the reads.
 */
export function closeAndKeep(key, how, addProp = false, prop = "x") {
	const object = self.data.holder.get(key);
	if (addProp) object.y = 7;
	const answer = attempt(() => {
		Object[how](object);
		return "ok";
	});
	closed = object;
	return { close: answer, look: look(object, prop) };
}

/**
 * What the view {@link closeAndKeep} kept reads now.
 * @param {string|symbol} [prop="x"] - The member read.
 * @returns {object} The reads.
 */
export function readClosed(prop = "x") {
	return look(closed, prop);
}

/**
 * Close what the `data` file's `holder` holds at `key`, outside any run, as the instance holds it: `Object[how]` on
 * the object itself, the way the host's own read of it would. Answers what the closing answered, or the error's
 * constructor name when it threw.
 * @param {string} key - The member of `holder`.
 * @param {string} how - The closing: `"preventExtensions"`, `"seal"` or `"freeze"`.
 * @returns {string} What it answered.
 */
export function closeOnInstance(key, how) {
	const object = self.data.holder.get(key);
	try {
		Object[how](object);
		return "ok";
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * Redefine `prop` of what the `data` file's `holder` holds at `key` with `desc`, through `self`: outside every run
 * this is the instance's object. A member module code redefines on it while a front's own target is closed — the
 * front takes a configurable member's redefinition whole (docs/CONTEXT-PROPAGATION.md, Limits).
 * @param {string} key - The member of `holder`.
 * @param {string|symbol} prop - The member redefined.
 * @param {object} desc - The descriptor `Object.defineProperty` is given.
 * @returns {string} What the definition answered, or the error's constructor name.
 */
export function redefineMember(key, prop, desc) {
	const object = self.data.holder.get(key);
	return attempt(() => {
		Object.defineProperty(object, prop, desc);
		return "ok";
	});
}

/**
 * Redefine `prop` of the `data` file's own `list` with `desc`, through `self`: outside every run this is the
 * instance's array.
 * @param {string|symbol} prop - The element redefined.
 * @param {object} desc - The descriptor `Object.defineProperty` is given.
 * @returns {string} What the definition answered, or the error's constructor name.
 */
export function redefineListElement(prop, desc) {
	const object = self.data.list;
	return attempt(() => {
		Object.defineProperty(object, prop, desc);
		return "ok";
	});
}
