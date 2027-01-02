/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/g.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:02:23-08:00 (1798225343)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module `g` for the handed-out thenable's flow rows (#1369): the module the hand-out is handed
 * on through. It awaits what `f`'s leaf hands back, and hands a hand-out of its own — and the leaf function
 * itself — on to `f`, so the rows can pin whose flow the handed-out code runs under however it arrives.
 *
 * @module api_tests/api_test_1369_returned_builder/g
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Await what `f`'s leaf hands back: the hand-out of the call `f` made.
 * @param {Array<string>} [order] - Handed on to the thenable, which records the read's outcome in it.
 * @returns {Promise<number>} What the hand-out settles with.
 * @public
 * @example
 * await api.g.throughF(order); // 1
 */
export async function throughF(order) {
	return await self.f.hand(order);
}

/**
 * Call the plain-closure twin `f` handed on, and await what it returns.
 * @param {Array<string>} [order] - Handed to the maker, which hands it to the closure; the closure records the read's outcome in it.
 * @returns {Promise<number>} What the closure returns.
 * @public
 * @example
 * await api.g.throughFFn(order); // 1
 */
export async function throughFFn(order) {
	return await self.f.handFn(order)();
}

/**
 * Call the object-method twin `f` handed on, and await what its method returns.
 * @param {Array<string>} [order] - Handed to the maker, which hands it to the object; the method records the read's outcome in it.
 * @returns {Promise<number>} What the method returns.
 * @public
 * @example
 * await api.g.throughFObj(order); // 1
 */
export async function throughFObj(order) {
	return await self.f.handObj(order).run();
}

/**
 * Make the thenable in this module's own call and await it there: the hand-out's code runs as its definer
 * under this module alone.
 * @param {Array<string>} [order] - Handed on to the thenable, which records the read's outcome in it.
 * @returns {Promise<number>} What the hand-out settles with.
 * @public
 * @example
 * await api.g.own(order); // 1
 */
export async function own(order) {
	return await self.c.mk(order);
}

/**
 * Hand the thenable a call returned to another module's leaf, and await what it settles with there.
 * @param {Array<string>} [order] - Handed on to the thenable, which records the read's outcome in it.
 * @returns {Promise<number>} What the hand-out settles with.
 * @public
 * @example
 * await api.g.give(order); // 1
 */
export async function give(order) {
	return await self.f.runIt(self.c.mk(order));
}

/**
 * Hand the leaf function itself to another module's leaf, and await what that call settles with.
 * @param {Array<string>} [order] - Handed on to the thenable, which records the read's outcome in it.
 * @returns {Promise<number>} What the hand-out settles with.
 * @public
 * @example
 * await api.g.giveLeaf(order); // 1
 */
export async function giveLeaf(order) {
	return await self.f.callGiven(self.c.mk, order);
}
