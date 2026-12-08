/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_json/hidden/hidden.mjs
 *	@Date: 2026-11-30T09:08:47-08:00 (1796058527)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T09:15:23-08:00 (1796058923)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * An object with a non-enumerable member, and an array with a hole.
 * @module api_test_self_json.hidden
 */
export const item = Object.defineProperty({ shown: 1 }, "hidden", { value: 2, enumerable: false });
export const holes = [1, undefined, () => 3];
