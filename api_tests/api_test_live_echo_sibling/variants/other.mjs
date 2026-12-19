/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/variants/other.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:29:35-08:00 (1797719375)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { Box } from "../lib/instance.mjs";

// A class instance default beside a named export that is a different instance of the same class.
export default new Box();
export const alt = new Box();
