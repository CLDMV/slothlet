/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_held_node/api/other/other.mjs
 *	@Date: 2026-11-29T09:28:51-08:00 (1795973331)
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
 * @fileoverview A module a rule names for `own.value` that is handed the `own` node and calls it in every shape: at once, after
 * a bare `await` (a timer's promise, and `await null`), in a promise reaction, a microtask and a timer.
 * @module api_test_live_held_node.other
 */
import { self } from "@cldmv/slothlet/runtime";

const later = () => new Promise((resolve) => setTimeout(resolve, 0));
const tryIt = (fn) => {
	try {
		return `ALLOW:${fn()}`;
	} catch (error) {
		return `DENY:${error.code ?? error.message}`;
	}
};
const results = {};

/**
 * What the calls answered.
 * @returns {object} One entry per shape.
 */
export function read() {
	return { ...results };
}

/**
 * Call the node in every shape; the async ones are started and not awaited.
 * @param {object} node - The `own` node the host handed in.
 * @returns {boolean} true.
 */
export function arm(node) {
	results.sync = tryIt(() => node.value());
	(async () => {
		await later();
		results.afterAwait = tryIt(() => node.value());
		results.afterAwaitSelf = tryIt(() => self.own.value());
	})();
	(async () => {
		await null;
		results.afterAwaitNull = tryIt(() => node.value());
	})();
	Promise.resolve().then(() => {
		results.reaction = tryIt(() => node.value());
	});
	queueMicrotask(() => {
		results.microtask = tryIt(() => node.value());
	});
	setTimeout(() => {
		results.timer = tryIt(() => node.value());
	}, 0);
	return true;
}
