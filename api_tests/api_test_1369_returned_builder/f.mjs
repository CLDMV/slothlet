/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/f.mjs
 *	@Date: 2026-12-20T08:20:26-08:00 (1797783626)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T14:31:29-08:00 (1797892289)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module `f` for the call-returned-thenable tests (#1369): the caller module. Its leaves await
 * the `nested` hand-out inside their own call, and — for the handed-out thenable's flow rows — make the call
 * whose hand-out they await, hand a hand-out on, call the hand-out's own `then`, and run a thenable and a
 * leaf function handed in. Under the rows' deny policies `f` may call `nested` and `c` but may not read the
 * vault `v`, so what the handed-out code's reads give tells the caller's flow from the leaf's alone.
 *
 * @module api_tests/api_test_1369_returned_builder/f
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Await the `nested` hand-out inside this module's own call.
 * @param {Array<string>} [order] - Handed on to the thenable, which records its runs in it.
 * @returns {Promise<string>} What the nested thenable settles with.
 * @public
 * @example
 * await api.f.callNested(order); // "inner"
 */
export async function callNested(order) {
	return await self.nested.deep(order);
}

/**
 * Await the hand-out of a call this module's own code made.
 * @param {Array<string>} [order] - Handed on to the thenable, which records the read's outcome in it.
 * @returns {Promise<number>} What the hand-out settles with.
 * @public
 * @example
 * await api.f.aw(order); // 1
 */
export async function aw(order) {
	return await self.c.mk(order);
}

/**
 * Await the hand-out of a call this module's own code made, whose `then` is a getter.
 * @param {Array<string>} [order] - Handed on to the thenable, which records the read's outcome in it.
 * @returns {Promise<number>} What the hand-out settles with.
 * @public
 * @example
 * await api.f.awGetter(order); // 1
 */
export async function awGetter(order) {
	return await self.c.mkGetter(order);
}

/**
 * Hand on the hand-out of a call this module's own code made, without awaiting it.
 * @param {Array<string>} [order] - Handed on to the thenable, which records the read's outcome in it.
 * @returns {object} The hand-out.
 * @public
 * @example
 * await api.f.hand(order); // the hand-out, whose then runs at whoever awaits it
 */
export function hand(order) {
	return self.c.mk(order);
}

/**
 * Hand on the plain-closure twin a call of this module's own made, without calling it.
 * @param {Array<string>} [order] - Handed to the closure, which records the read's outcome in it.
 * @returns {function(Array<string>): number} The closure.
 * @public
 * @example
 * await api.f.handFn(order)(); // 1
 */
export function handFn(order) {
	return self.c.mkFn(order);
}

/**
 * Hand on the object-method twin a call of this module's own made, without calling it.
 * @param {Array<string>} [order] - Handed to the object, which records the read's outcome in it.
 * @returns {{run: function(Array<string>): number}} The object.
 * @public
 * @example
 * await api.f.handObj(order).run(); // 1
 */
export function handObj(order) {
	return self.c.mkObj(order);
}

/**
 * Call the hand-out's own `then` with a callback of this module's own. The `then` the hand-out gives is the
 * object's own, so the expression returns what that `then` returns — as plain JS `obj.then(cb)` does.
 * @param {Array<string>} [order] - Handed on to the thenable, which records the read's outcome in it.
 * @returns {*} What the object's own `then` returns.
 * @public
 * @example
 * await api.f.thenIt(order); // undefined
 */
export function thenIt(order) {
	return self.c.mk(order).then((value) => value);
}

/**
 * Await a thenable the caller handed this module's call.
 * @param {object} made - The thenable to await.
 * @returns {Promise<*>} What it settles with.
 * @public
 * @example
 * await api.f.runIt(made); // what the thenable settles with
 */
export async function runIt(made) {
	return await made;
}

/**
 * Call a leaf function the caller handed in, and await what it returns.
 * @param {Function} leaf - The leaf function to call.
 * @param {Array<string>} [order] - Handed on to the leaf, which hands it to the thenable.
 * @returns {Promise<*>} What the leaf's call settles with.
 * @public
 * @example
 * await api.f.callGiven(api.c.mk, order); // 1
 */
export async function callGiven(leaf, order) {
	return await leaf(order);
}
