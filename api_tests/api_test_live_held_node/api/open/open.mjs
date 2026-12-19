/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_held_node/api/open/open.mjs
 *	@Date: 2026-11-29T09:28:56-08:00 (1795973336)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T09:44:43-08:00 (1795974283)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module no rule names for `own.value`, handed the `own` node and calling it after a bare `await`: with
 * no rule naming it, the call answers as before.
 * @module api_test_live_held_node.open
 */

const later = () => new Promise((resolve) => setTimeout(resolve, 0));
const results = {};

/**
 * What the call answered.
 * @returns {object} The answer.
 */
export function read() {
	return { ...results };
}

/**
 * Call the node after a bare `await`.
 * @param {object} node - The `own` node the host handed in.
 * @returns {boolean} true.
 */
export function arm(node) {
	(async () => {
		await later();
		try {
			results.afterAwait = `ALLOW:${node.value()}`;
		} catch (error) {
			results.afterAwait = `DENY:${error.code ?? error.message}`;
		}
	})();
	return true;
}
