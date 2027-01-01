/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/merge-base/other.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:48-08:00 (1798824828)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file that changes the objects of other files.
 */
import { change as apply } from "../lib/make.mjs";

/**
 * A call into this file that changes nothing.
 * @returns {void}
 */
export function noop() {}

/**
 * A change this file makes to another file's object.
 * @param {string} name - The registered object.
 * @param {"drop"|"replace"|"data"|"lock"} kind - The change.
 * @returns {void}
 */
export function change(name, kind) {
	apply(name, kind);
}
