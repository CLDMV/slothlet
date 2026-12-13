/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-structures/api-members-are-nodes-part-16.test.vitest.mjs
 *	@Date: 2026-12-12T05:10:00-08:00 (1797081000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:10:00-08:00 (1797081000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every member of the fixtures is a node and a reader with no rights is refused each, for part 1 of 6 of the
 * api_tests folders.
 *
 * @description
 * The cases live in `tests/vitests/setup/api-members-are-nodes.mjs`; this file runs its part of the sorted fixture folders.
 * @module tests/vitests/suites/api-structures/api-members-are-nodes-part-16
 */

import { describeMembersAreNodes } from "../../setup/api-members-are-nodes.mjs";

describeMembersAreNodes(16);
