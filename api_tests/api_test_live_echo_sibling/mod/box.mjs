/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/mod/box.mjs
 *	@Date: 2026-12-16T04:02:30-08:00 (1797422550)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T04:19:25-08:00 (1797423565)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { box } from "../lib/instance.mjs";

// One instance, two exports (#1579): the default export and a named one are each their own node of it.
export default box;
export const twin = box;
