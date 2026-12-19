/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_echo_identity/mod/pair.mjs
 *	@Date: 2026-12-15T23:52:17-08:00 (1797407537)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T00:17:52-08:00 (1797409072)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { box } from "../lib/instance.mjs";

// Two exports of one instance (#1448): each export is its own node of it, and each one's own echo
// answers that node, not the other's.
export const a = box;
export const b = box;
