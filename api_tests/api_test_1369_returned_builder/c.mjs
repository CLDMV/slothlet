/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/c.mjs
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
 * @fileoverview Module `c` for the handed-out thenable's flow rows (#1369): a leaf whose thenable reads the
 * vault `v` in its own `then`, the code the leaf handed back. Under the rows' deny policy the leaf's module
 * may read the vault and the caller module `f` may not, so what the read gives tells the caller's flow from
 * the leaf's alone: allowed for the leaf's module alone, refused once the caller is held to as well.
 *
 * @module api_tests/api_test_1369_returned_builder/c
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * A thenable whose own `then` reads the vault `v` before it settles, recording what the read gave: the token
 * when the read was allowed, the refusal code when it was refused.
 * @param {Array<string>} [order] - When given, the read's outcome is recorded in it.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.f.aw(order); // 1 — the read ran, allowed or refused as the flow it ran in decides
 */
export function mk(order) {
	return {
		then(resolve) {
			try {
				if (order) order.push("leaf ok " + self.v.token);
			} catch (error) {
				if (order) order.push("leaf refused " + (error?.code ?? String(error)));
			}
			resolve(1);
		}
	};
}

/**
 * The same thenable with its `then` a getter: the read of `then` is the code the leaf handed back, so under
 * the rows' deny policy it is allowed or refused by the flow it runs in, exactly as the data `then`'s run is.
 * @param {Array<string>} [order] - When given, the read's outcome is recorded in it.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.f.awGetter(order); // 1 — the read ran, allowed or refused as the flow it ran in decides
 */
export function mkGetter(order) {
	return {
		get then() {
			try {
				if (order) order.push("leaf ok " + self.v.token);
			} catch (error) {
				if (order) order.push("leaf refused " + (error?.code ?? String(error)));
			}
			return (resolve) => resolve(1);
		}
	};
}

/**
 * The plain-closure twin of the leaf's thenable: a closure whose own code reads the vault `v` before it
 * returns, recording what the read gave, exactly as `mk`'s `then` does. The rows hold the thenable to what
 * a closure the same call handed back does.
 * @param {Array<string>} [order] - When given, the read's outcome is recorded in it.
 * @returns {function(): number} The closure.
 * @public
 * @example
 * await api.f.handFn(order)(); // 1 — the read ran, allowed or refused as the flow it ran in decides
 */
export function mkFn(order) {
	return async () => {
		try {
			if (order) order.push("leaf ok " + self.v.token);
		} catch (error) {
			if (order) order.push("leaf refused " + (error?.code ?? String(error)));
		}
		return 1;
	};
}

/**
 * The object-method twin of the leaf's thenable: an object whose `run` method reads the vault `v` before it
 * returns, recording what the read gave, exactly as `mk`'s `then` does.
 * @param {Array<string>} [order] - When given, the read's outcome is recorded in it.
 * @returns {{run: function(): number}} The object.
 * @public
 * @example
 * await api.f.handObj(order).run(); // 1 — the read ran, allowed or refused as the flow it ran in decides
 */
export function mkObj(order) {
	return {
		run: async () => {
			try {
				if (order) order.push("leaf ok " + self.v.token);
			} catch (error) {
				if (order) order.push("leaf refused " + (error?.code ?? String(error)));
			}
			return 1;
		}
	};
}
