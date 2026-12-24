/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2393_instance_deep_write/api/reader/keep.mjs
 *	@Date: 2026-12-23T21:37:48-08:00 (1798090668)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T23:25:24-08:00 (1798097124)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Keep a member two objects down from the instance mounted at `tree.first.<place>.s`, read the one above it again, and
 * after a collection write the kept one.
 * @param {string} place - The mount's name below `tree.first`.
 * @param {function(): Promise<void>} collect - Collects garbage.
 * @returns {Promise<number>} The member as read after the write.
 */
export const keep = async (place, collect) => {
	await self.tree.first;
	const d = self.tree.first[place].s.o.d;
	void self.tree.first[place].s.o;
	await collect();
	d.e = 5;
	return self.tree.first[place].s.o.d.e;
};
