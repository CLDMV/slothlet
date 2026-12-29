/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_cycle/modb/modb.mjs
 *	@Date: 2026-12-21T16:27:12-08:00 (1797899232)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T10:46:54-08:00 (1797965214)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Reads what another module's `toJSON` gives, and passes it to the other module, hands it back, holds it and
 * reads it from a timer: the module a view was made for and the module reading it are not always the same.
 * @module api_test_serialize_cycle/modb
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a check, answering what it returned, or the code of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

const held = {};

/**
 * The node at a dotted path below `self`.
 * @param {string} path - The path.
 * @returns {*} The node.
 */
const at = (path) => path.split(".").reduce((node, key) => node[key], self);

/**
 * What the node at a path serializes to, read here.
 * @param {string} path - The path.
 * @returns {string|{threw: string}} The JSON text, or the code of what it threw.
 */
export function json(path) {
	return answer(() => JSON.stringify(at(path)));
}

/**
 * What the node's `toJSON` gives, made here.
 * @param {string} [name="split"] - The export's name.
 * @returns {object} The value (a view, while the permission system is on).
 */
export function make(name = "split") {
	return self.owner[name].toJSON();
}

/**
 * What a value shows this reader: its members, whether the other module's `in` finds its own, the keys and the JSON text.
 * @param {object} view - The value.
 * @returns {object} The answers, or the throw.
 */
export function look(view) {
	return answer(() => ({
		read: { a: view.a, aOnly: view.aOnly, bOnly: view.bOnly, hidden: view.hidden, deep: view.deep?.hidden },
		has: { aOnly: "aOnly" in view, bOnly: "bOnly" in view },
		keys: Object.keys(view),
		json: JSON.stringify(view)
	}));
}

/**
 * Pass what the node's `toJSON` gives, made here, to another module as an argument.
 * @param {string} to - The other module.
 * @param {string} [name="split"] - The export's name.
 * @returns {object} What the other module sees.
 */
export function pass(to, name = "split") {
	return self[to].look(make(name));
}

/**
 * Take what another module's function returns, made there.
 * @param {string} from - The other module.
 * @param {string} [name="split"] - The export's name.
 * @returns {object} What this module sees.
 */
export function take(from, name = "split") {
	return look(self[from].make(name));
}

/**
 * Hold a value for later.
 * @param {object} view - The value.
 * @returns {boolean} `true`.
 */
export function hold(view) {
	held.view = view;
	return true;
}

/**
 * Hold what the node's `toJSON` gives, made here.
 * @returns {boolean} `true`.
 */
export function holdOwn() {
	held.view = make();
	return true;
}

/**
 * What the held value shows now.
 * @returns {object} The answers.
 */
export function heldLook() {
	return look(held.view);
}

/**
 * What a value shows this reader, from a timer.
 * @param {object} view - The value.
 * @returns {Promise<object>} The answers.
 */
export function later(view) {
	return new Promise((done) => setTimeout(() => done(look(view)), 0));
}

/**
 * The node's `toJSON` function, read here.
 * @param {string} [name="snap"] - The export's name.
 * @returns {function(): object} The function.
 */
export function fnOf(name = "snap") {
	return self.owner[name].toJSON;
}

/**
 * What a `toJSON` function another module read shows this reader, called here.
 * @param {function(): object} fn - The function.
 * @returns {object} The answers, or the throw.
 */
export function callFn(fn) {
	return look(fn());
}

/**
 * Clone what the node's `toJSON` gives, made here.
 * @param {string} name - The export's name.
 * @returns {*} The clone, or `{ threw }`.
 */
export function clone(name) {
	return answer(() => structuredClone(self.owner[name].toJSON()));
}

/**
 * What the other module's held value shows it.
 * @returns {object} The answers.
 */
export function askHeld() {
	return self.moda.heldLook();
}

/**
 * Register a hook with the owner's data, and stringify the data while it is set: what the hook reads while the
 * serialization's own walk runs it answers for.
 * @param {string} [name="hooked"] - The export to serialize.
 * @returns {object} What the hook read, and the JSON text.
 */
export function hookRead(name = "hooked") {
	let seen;
	self.owner.setHook(() => {
		seen = self.owner.hooked.hidden;
	});
	const json = JSON.stringify(self.owner[name]);
	return { seen, json };
}

/**
 * What calling the node's `toJSON` with a key, a holder and a results map of the caller's own gives, and how much the
 * map was filled: the walk's results are never a caller's to fill.
 * @param {string} [name="split"] - The export's name.
 * @returns {object} The value and the map's size.
 */
export function third(name = "split") {
	const map = new Map();
	const value = self.owner[name].toJSON("", {}, map);
	return { value, size: map.size };
}

/**
 * How often the counted getter has run, read through the owner's own counter.
 * @returns {number} The count.
 */
export function count() {
	return self.owner.countedRunsOf();
}

/**
 * What the node at a path serializes to, read here, with the code and target of what it threw.
 * @param {string} path - The path.
 * @returns {string|{threw: string, target: *}} The JSON text, or what the throw names.
 */
export function jsonFull(path) {
	try {
		return JSON.stringify(at(path));
	} catch (error) {
		return { threw: error?.code, message: error?.message, target: error?.details?.target ?? error?.target ?? null };
	}
}
