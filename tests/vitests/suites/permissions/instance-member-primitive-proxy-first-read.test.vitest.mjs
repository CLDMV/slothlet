/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-primitive-proxy-first-read.test.vitest.mjs
 *	@Date: 2026-12-19T11:51:02-08:00 (1797709862)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:00:00-08:00 (1797714000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A primitive member (`str`) of a class instance a folder is built from, taken first on a fresh api by
 * each route that hands a member out, answers what the rules promise.
 *
 * @description
 * The node is the module's own Proxy over an instance (`proxied`). The rows are defined in `tests/vitests/setup/instance-member-first-read.mjs`: every
 * rule shape there, outside a run, in a partial and a full run the host or the module opens, and in a full run the
 * module opens inside one the host opens; the read, the description and the listings; eager and lazy, async and live.
 * @module tests/vitests/suites/permissions/instance-member-primitive-proxy-first-read
 */

import { firstReadRows } from "../../setup/instance-member-first-read.mjs";

firstReadRows("str", "proxied");
