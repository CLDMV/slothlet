/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/thief.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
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
 * @fileoverview Module `thief` for the identity rows (#1369): leaves that hand back thenables the way
 * plain JS hands an object back — `getThen` and `getShared` return one cached object, so two leaves hand
 * back the same object and each call's reactions stay its own, and `chain` returns one whose `where`
 * chains on the object itself.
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
 * const r = api.thief.getThen();
 * await r; // "thief"
 * api.thief.getThen() !== r; // each call hands out its own view
 */
export function getThen() {
	return shared;
}

/**
 * A second leaf that hands back the same cached thenable, so two leaves hand back one object and each
 * call's reactions stay its own (#1369).
 * @returns {{marker: string, then: function(Function): void}} The cached thenable.
 * @public
 * @example
 * const r = api.thief.getThen();
 * const s = api.thief.getShared();
 * r !== s; // two leaves that return one object still hand out their own views
 * (await r) === (await s); // true — one settled value, "thief"
 */
export function getShared() {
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
