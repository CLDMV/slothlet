/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/getter.mjs
 *	@Date: 2026-12-18T05:48:00-08:00 (1797601680)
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
 * The thenable whose `then` is a getter: reading `then` records "read-then" and hands back the setter.
 * @param {Array<string>} [order] - When given, the read and the call are recorded in it.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.getter.thenable(order);
 */
export function thenable(order) {
	return {
		get then() {
			if (order) order.push("read-then");
			return (resolve) => {
				if (order) order.push("then");
				resolve(1);
			};
		}
	};
}

/**
 * The thenable whose `then` getter throws: the engine's read of `then` fails before any reaction runs, and
 * the call's rejected reaction decides what the caller's await settles with.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.getter.throws(); // undefined under hook.errors "suppress" — the rejected reaction's return recovers
 */
export function throws() {
	return {
		get then() {
			throw new Error("then getter threw");
		}
	};
}
