/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2393_instance_deep_write/api/reader/see.mjs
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
 * Read `o.a` of the instance mounted at `tree.first.fr.inst`, and its JSON, as this module is answered them.
 * @returns {Promise<Array<string>>} The member or "DENIED", and the JSON or "DENIED".
 */
export const see = async () => {
	await self.tree.first.fr;
	const inst = await self.tree.first.fr.inst;
	const answer = (read) => {
		try {
			return String(read());
		} catch (error) {
			return error.code === "PERMISSION_DENIED" ? "DENIED" : error.name;
		}
	};
	return [answer(() => inst.o.a), answer(() => JSON.stringify(inst))];
};
