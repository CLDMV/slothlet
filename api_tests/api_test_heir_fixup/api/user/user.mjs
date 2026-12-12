/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_fixup/api/user/user.mjs
 *	@Date: 2026-12-12T03:20:00-08:00 (1797074400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:20:00-08:00 (1797074400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that keeps the nodes and writes through objects inheriting from them, through the kept node or `self`.
 * @module api_test_heir_fixup.api.user.user
 */

import { self } from "@cldmv/slothlet/runtime";
import { held, heirWrite, makeProto, SYMBOL } from "../../lib/ops.mjs";

let kept = null;
const KEYS = {
	idx: "0",
	sx: "sx",
	sy: SYMBOL,
	gonly: "gonly",
	go: Symbol.for("slothlet.test.heir.fixup.go"),
	cx: "cx",
	fz: "fz",
	late: "late",
	x: "x"
};
const nodes = () => ({ gate: self.data.gate, inst: self.data.inst, list: self.data.list });
const at = (via, name) => (via === "kept" ? kept : nodes())[name];

/** Keep the nodes. */
export function keep() {
	kept = nodes();
}

/**
 * Delete a member of the gate.
 * @param {string} via - `kept` or `self`.
 * @param {string} key - A key of KEYS.
 * @returns {boolean} Whether it was deleted.
 */
export function remove(via, key) {
	return delete at(via, "gate")[KEYS[key]];
}

/**
 * Give the instance a prototype of the run's own.
 * @param {string} via - `kept` or `self`.
 */
export function givePrototype(via) {
	Object.setPrototypeOf(at(via, "inst"), makeProto());
}

/**
 * Write a member through an object inheriting from a node.
 * @param {string} via - `kept` or `self`.
 * @param {string} name - `gate` or `inst`.
 * @param {string} key - A key of KEYS.
 * @returns {object} The report of `heirWrite`.
 */
export function write(via, name, key) {
	return heirWrite(at(via, name), KEYS[key]);
}

/**
 * Close a node, through `self`.
 * @param {string} name - `gate` or `list`.
 */
export function freeze(name) {
	Object.freeze(self.data[name]);
}

/**
 * Take the class's setter off its prototype.
 * @param {string} via - `kept` or `self`.
 * @returns {boolean} Whether it was deleted.
 */
export function removeClassSetter(via) {
	return delete Object.getPrototypeOf(at(via, "inst")).cx;
}

/** @returns {string} The state the setters changed. */
export function state() {
	return held.state;
}
