/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_permissions/api/user.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:54:46-08:00 (1796201686)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code the host hands a front to, and whose use of it the permission rules decide.
 * @module api_tests/api_test_run_front_permissions/api/user
 */

/**
 * Whether a `Map` the caller handed over holds `key`. A refusal answers the error's code, so a permission refusal is
 * seen as one.
 * @param {Map} map - The map.
 * @param {string} key - The key.
 * @returns {string} `"true"`, `"false"`, or the error's code.
 */
export function useHanded(map, key) {
	try {
		return String(map.has(key));
	} catch (error) {
		return "THREW " + (error.code ?? error.constructor.name);
	}
}

/**
 * Set `key` on a `Map` the caller handed over, the same way a refusal answers.
 * @param {Map} map - The map.
 * @param {string} key - The key.
 * @returns {string} `"ok"`, or the error's code.
 */
export function setHanded(map, key) {
	try {
		map.set(key, 1);
		return "ok";
	} catch (error) {
		return "THREW " + (error.code ?? error.constructor.name);
	}
}
