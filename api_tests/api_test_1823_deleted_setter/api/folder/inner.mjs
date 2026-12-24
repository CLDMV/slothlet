/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_deleted_setter/api/folder/inner.mjs
 *	@Date: 2026-12-22T19:31:52-08:00 (1797996712)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T22:16:59-08:00 (1798006619)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module under a plain folder node: `folder` holds it, so `folder` is a folder node and not a module
 * namespace one, which the runtime-define rows copy an accessor onto (#1823).
 */

/** A value the folder holds, read once by the rows that need the folder loaded. */
export const marker = "inner";
