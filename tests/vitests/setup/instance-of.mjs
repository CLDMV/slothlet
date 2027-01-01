/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/instance-of.mjs
 *	@Date: 2026-12-29T13:34:49-08:00 (1798580089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:07-08:00 (1798825387)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Reach a member's internal instance, for suites that assert on the wrapper itself.
 * @module tests/vitests/setup/instance-of
 */

import { resolveWrapper } from "#handlers/unified-wrapper";
import { TEST_DIRS } from "./vitest-helper.mjs";

/**
 * The internal instance behind a member of the api.
 * @param {object} api - The api.
 * @param {string} [prop] - The member, "math" by default.
 * @returns {object} The internal instance.
 */
export function instanceOf(api, prop = "math") {
	const wrapper = resolveWrapper(api[prop]);
	if (!wrapper) throw new Error(`resolveWrapper(api.${prop}) returned null`);
	return wrapper.____slothlet;
}

/**
 * The internal instance behind a member of the api, without the missing-wrapper refusal.
 * @param {object} api - The api.
 * @param {string} [key="math"] - The member, "math" by default.
 * @returns {object|undefined} The internal instance, or undefined when the member carries none.
 */
export function getSlothlet(api, key = "math") {
	return resolveWrapper(api[key]).____slothlet;
}

/**
 * The math add function an instance answers, by source directory.
 * @param {object} api - Slothlet API proxy.
 * @param {string} dir - The source directory the instance was built from.
 * @returns {Function|undefined} The add function.
 */
export function getMathAdd(api, dir) {
	return dir === TEST_DIRS.API_TEST_MIXED ? api.mathEsm?.add : api.math?.add;
}
