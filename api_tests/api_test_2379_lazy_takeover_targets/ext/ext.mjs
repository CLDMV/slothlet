/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2379_lazy_takeover_targets/ext/ext.mjs
 *	@Date: 2026-12-27T10:11:40-08:00 (1798395100)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T14:33:47-08:00 (1798410827)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The mounted module that deletes its own unloaded folder.
 * @module api_tests/api_test_2379_lazy_takeover_targets/ext/ext
 */

import { self } from "@cldmv/slothlet/runtime";

export const delOwnBox = () => {
	delete self.ext.box;
};
