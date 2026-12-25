/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created/a/kit.mjs
 *	@Date: 2026-12-25T12:12:03-08:00 (1798229523)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T14:05:50-08:00 (1798236350)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Helpers the first module mounted at `p` runs on its own node: an accessor member of its own, for
 * rows that write over a member of each kind.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Define an accessor member `acc` on the first module's node, whose getter answers a string: an accessor member
 * the first module holds, with its own record, for rows that write over it.
 * @returns {string} `"ok"`.
 * @example
 * defineOwnAccessor();
 */
export const defineOwnAccessor = () => {
	Object.defineProperty(self.p.store, "acc", { get: () => "a-acc", configurable: true, enumerable: true });
	return "ok";
};
