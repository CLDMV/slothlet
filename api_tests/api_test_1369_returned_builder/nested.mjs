/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/nested.mjs
 *	@Date: 2026-12-20T08:20:15-08:00 (1797783615)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:27:46-08:00 (1797784066)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module `nested` for the call-returned-thenable tests (#1369): an outer thenable whose own
 * `then` resolves with an inner thenable whose `then` is a getter. The outer `then` is the code the leaf
 * handed back and runs as the leaf's module (#599); the inner getter's read is the engine's read at the
 * resolution of the caller's promise and runs in the caller's flow (#1455), so what that read does with
 * `self` is governed by the caller — the rows read the vault `v` through it, which the caller module `f`
 * may not, to tell the two flows apart.
 *
 * @module api_tests/api_test_1369_returned_builder/nested
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The identity the context manager answers the running code with, as one word: the leaf's api path when the
 * code runs inside a call's flow, "host" when no module identity is active (`self()` throws there).
 * @returns {string} The recorded identity.
 * @private
 */
function who() {
	try {
		return "leaf:" + self.slothlet.metadata.self().path.join(".");
	} catch {
		return "host";
	}
}

/**
 * An outer thenable whose `then` resolves with an inner thenable whose `then` is a getter: the inner
 * getter's read happens at the resolution, inside the resolve, before the outer `then` returns. The read
 * touches `self.v.token`, so under a permission policy it is allowed or refused by the flow it runs in.
 * @param {Array<string>} [order] - When given, the outer run and the inner read are recorded in it.
 * @returns {{then: function}} The outer thenable.
 * @public
 * @example
 * await api.nested.deep(order); // "inner"
 */
export function deep(order) {
	const inner = {
		get then() {
			if (order) {
				try {
					order.push("inner ok " + self.v.token);
				} catch (error) {
					order.push("inner refused " + (error?.code ?? String(error)));
				}
			}
			return (resolve) => {
				if (order) order.push("inner-then");
				resolve("inner");
			};
		}
	};
	return {
		then(resolve) {
			if (order) order.push("outer " + who());
			resolve(inner);
		}
	};
}
