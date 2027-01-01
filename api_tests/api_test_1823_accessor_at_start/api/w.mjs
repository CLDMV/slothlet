/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/api/w.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:45-08:00 (1798824825)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object with an accessor, which its own file changes and writes.
 */
import { self } from "@cldmv/slothlet/runtime";
import { make, change } from "../lib/make.mjs";

const obj = make("w");

/**
 * A call into the file that changes nothing.
 * @returns {number} One.
 */
obj.ping = () => 1;

/**
 * A change the file makes to its own object.
 * @param {"drop"|"replace"|"data"|"lock"} kind - The change.
 * @returns {void}
 */
obj.change = (kind) => change("w", kind);

/**
 * A write the module makes to its accessor through `self`.
 * @returns {string} What the member reads afterwards.
 */
obj.put = () => {
	self.w.me = 5;
	return self.w.me;
};

export default obj;
