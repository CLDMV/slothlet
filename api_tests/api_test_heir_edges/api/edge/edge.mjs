/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_edges/api/edge/edge.mjs
 *	@Date: 2026-12-12T00:50:00-08:00 (1797065400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:50:00-08:00 (1797065400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that keeps the node and writes through objects inheriting from it, through the kept node or `self`.
 * @module api_test_heir_edges.api.edge.edge
 */

import { self } from "@cldmv/slothlet/runtime";
import { defineRo, describeRo, heirWrite } from "../../lib/ops.mjs";
import { held } from "../../lib/state.mjs";

let kept = null;
let fresh = null;
let heir = null;
let symbolHeld = null;

const HOLD = Symbol.for("slothlet.test.heir.edges.hold");

const node = (via) => (via === "kept" ? kept : via === "fresh" ? fresh : self.data.obj);

/** Keep `self.data.obj` now. */
export function keep() {
	kept = self.data.obj;
}

/**
 * Keep the node a mount of the run holds, which the instance has no node for.
 * @param {string} name - The mount.
 */
export function keepFresh(name) {
	fresh = self[name].obj;
}

/**
 * Make an object inheriting from the node.
 * @param {string} via - `kept`, `fresh` or `self`.
 */
export function makeHeir(via) {
	heir = Object.create(node(via));
}

/**
 * Define `ro` read-only on the node.
 * @param {string} via - `kept`, `fresh` or `self`.
 */
export function define(via) {
	defineRo(node(via));
}

/**
 * What the node reports for `ro` now, and what the write through an heir answers (the one made before, or a new one).
 * @param {string} via - `kept`, `fresh` or `self`.
 * @param {boolean} [earlier] - Write through the heir made before.
 * @returns {{read: *, write: Array<*>}} The report.
 */
export function probe(via, earlier = false) {
	const at = node(via);
	// A node the run deleted reads as gone, through `self`, and a write through an object inheriting from nothing is the same.
	if (at === undefined || at === null) return { read: { threw: "GONE" }, write: ["GONE", false] };
	const read = describeRo(at);
	return { read, write: heirWrite(earlier ? heir : Object.create(at)) };
}

/** Keep the object `self.data.hold` holds under a symbol key. */
export function keepSymbol() {
	symbolHeld = self.data.hold[HOLD];
}

/**
 * Write a member through an object inheriting from the object kept under a symbol key.
 * @param {string} key - `x` or `sx`.
 * @returns {Array<*>} Whether the heir holds the member of its own, its value, and the state the setter changed.
 */
export function writeSymbol(key) {
	const inheriting = Object.create(symbolHeld);
	inheriting[key] = 1;
	// A setter is not read back: a read goes through the kept reference, which the run's tree may hold no node for.
	const own = Object.hasOwn(inheriting, key);
	return [own, own ? inheriting[key] : undefined, held.state];
}

/** @returns {string} The state the object's setter changed. */
export function state() {
	return held.state;
}
