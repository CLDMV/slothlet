/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2393_instance_deep_write/api/reader/write.mjs
 *	@Date: 2026-12-27T20:26:06-08:00 (1798431966)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:26:06-08:00 (1798431966)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Write a member of the instance mounted at `tree.first.fr.inst`: `n`, the member `a` of `o`, or an element of `list`.
 * @param {"n"|"o"|"list"} member - Which.
 * @returns {Promise<void>} Resolves once written.
 */
export const write = async (member) => {
	await self.tree.first.fr;
	const inst = await self.tree.first.fr.inst;
	if (member === "n") inst.n = 9;
	else if (member === "o") inst.o.a = 9;
	else inst.list.push(9);
};
