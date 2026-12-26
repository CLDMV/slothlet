/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1552_new_member/routes.mjs
 *	@Date: 2026-12-19T12:39:59-08:00 (1797712799)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:43:20-08:00 (1797713000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The routes the fixture's leaves create a member by, shared by both modules' leaves (#1552). Outside
 * either module's folder, so it is no leaf of its own.
 */

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {*} `"done"` when the step gives nothing, what it gives otherwise, or the error code it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
export function attempt(step) {
	try {
		const result = step();
		return result === undefined ? "done" : result;
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/** Each route of writing `key` on `holder`: what it does, given the holder, the key and the value. */
const ROUTES = {
	assign: (holder, key, value) => {
		holder[key] = value;
	},
	define: (holder, key, value) => {
		Object.defineProperty(holder, key, { value, writable: true, enumerable: true, configurable: true });
	},
	reflectSet: (holder, key, value) => (Reflect.set(holder, key, value) ? undefined : false),
	reflectDefine: (holder, key, value) =>
		Reflect.defineProperty(holder, key, { value, writable: true, enumerable: true, configurable: true }) ? undefined : false,
	assignAll: (holder, key, value) => {
		Object.assign(holder, { [key]: value });
	}
};

/**
 * Write `key` on `holder` by one route.
 * @param {object} holder - What the member is written on.
 * @param {string} route - `"assign"`, `"define"`, `"reflectSet"`, `"reflectDefine"` or `"assignAll"`.
 * @param {string} key - The member written.
 * @param {*} value - The value written.
 * @returns {*} `"done"`, `false` when the route answered false, or the error code it was refused with.
 * @example
 * write(self, "assign", "made", 1); // "done"
 */
export function write(holder, route, key, value) {
	return attempt(() => ROUTES[route](holder, key, value));
}
