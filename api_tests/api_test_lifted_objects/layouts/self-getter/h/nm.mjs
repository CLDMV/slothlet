/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/self-getter/h/nm.mjs
 *	@Date: 2026-12-12T17:02:12-08:00 (1797123732)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T17:51:30-08:00 (1797126690)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file without a default whose named export is a getter that reads self.
 * @module api_test_lifted_objects/layouts/self-getter/h/nm
 */

import { self } from "@cldmv/slothlet/runtime";

export const lone = {
	get w() {
		return self.util.g.word;
	}
};
