/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_clone_held_views/owner/owner.mjs
 *	@Date: 2026-11-30T06:10:12-08:00 (1796047812)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T06:21:32-08:00 (1796048492)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Values another module reads through `self`: a date and a function.
 * @module api_test_clone_held_views.owner
 */
export const when = new Date(0);

/**
 * A function, which the platform's cloning functions refuse.
 * @returns {string} A marker.
 */
export function act() {
	return "acted";
}

/**
 * Make a function and hand it to the caller.
 * @returns {function(): number} The function made.
 */
export function make() {
	return () => 1;
}
