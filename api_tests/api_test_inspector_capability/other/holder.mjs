/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inspector_capability/other/holder.mjs
 *	@Date: 2026-12-19T23:06:48-08:00 (1797750408)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:21:02-08:00 (1797751262)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module holding a value of its own that no leaf hands out: only its length is answered.
 *
 * @module api_tests/api_test_inspector_capability/other/holder
 */

const hidden = "other-hidden";

/**
 * The length of the held value.
 * @returns {number} Its length.
 * @public
 * @example
 * api.other.holder.peek(); // 12
 */
export function peek() {
	return hidden.length;
}
