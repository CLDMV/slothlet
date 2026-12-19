/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/thief.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:37:29-08:00 (1797662249)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module `thief` for the identity rows (#1369): leaves that hand back thenables the way
 * plain JS hands an object back — `getThen` returns one cached object, so two calls hand back the same
 * object, and `chain` returns one whose `where` chains on the object itself.
 *
 * @module api_tests/api_test_1369_returned_builder/thief
 */

/**
 * The thenable `thief.getThen` hands back, created once so every call returns the same object.
 * @type {{marker: string, then: function(Function): void}}
 * @private
 */
const shared = {
	marker: "thief",
	then(resolve) {
		resolve("thief");
	}
};

/**
 * A leaf that hands back the cached thenable, so two calls hand back the same object.
 * @returns {{marker: string, then: function(Function): void}} The cached thenable.
 * @public
 * @example
 * api.thief.getThen() === api.thief.getThen(); // true, as plain JS
 */
export function getThen() {
	return shared;
}

/**
 * A leaf that builds a thenable whose `where` chains on the object itself, as the builder does.
 * @param {Array<string>} [order] - When given, `then` records its run in it.
 * @returns {{where: function(): object, then: function}} The thenable.
 * @public
 * @example
 * await api.thief.chain().where(); // "chained"
 */
export function chain(order) {
	const handed = {
		where() {
			return handed;
		},
		then(resolve) {
			if (order) order.push("chain");
			resolve("chained");
		}
	};
	return handed;
}
