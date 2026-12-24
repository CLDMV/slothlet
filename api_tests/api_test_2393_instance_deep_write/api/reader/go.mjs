/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2393_instance_deep_write/api/reader/go.mjs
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
 * Read, and with a value write first, the member `b` of the object `o` of the instance mounted at `tree.first.<place>.s`.
 * @param {string} place - The mount's name below `tree.first`.
 * @param {number} [value] - What to write.
 * @returns {Promise<string>} The member read, "DENIED", or the error's name.
 */
export const go = async (place, value) => {
	await self.tree.first;
	try {
		const o = self.tree.first[place].s.o;
		if (value !== undefined) o.b = value;
		return String(o.b);
	} catch (error) {
		return error.code === "PERMISSION_DENIED" ? "DENIED" : error.name;
	}
};
