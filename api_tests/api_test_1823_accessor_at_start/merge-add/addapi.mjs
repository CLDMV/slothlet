/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/merge-add/addapi.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:47-08:00 (1798824827)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module added onto a node, with an accessor `me`.
 */
import { make, change } from "../lib/make.mjs";

const obj = make("one");

/**
 * A call into the file that changes nothing.
 * @returns {number} One.
 */
obj.none = () => 1;

/**
 * A change the file makes to its own object.
 * @param {"drop"|"replace"|"data"|"lock"} kind - The change.
 * @returns {void}
 */
obj.change = (kind) => change("one", kind);

export default obj;
