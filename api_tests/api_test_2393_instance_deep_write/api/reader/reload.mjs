/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2393_instance_deep_write/api/reader/reload.mjs
 *	@Date: 2026-12-28T01:36:34-08:00 (1798450594)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T01:36:34-08:00 (1798450594)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Reload the module `M`, from this module.
 * @returns {Promise<void>} Resolves once reloaded.
 */
export const reload = async () => {
	await self.slothlet.api.reload("M");
};
