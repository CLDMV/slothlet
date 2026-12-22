/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-data-object-first-read.test.vitest.mjs
 *	@Date: 2026-12-19T12:59:10-08:00 (1797713950)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:04:59-08:00 (1797725099)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A data object member (`box`) of a class instance a folder is built from, taken first on a fresh api by
 * each route that hands a member out, answers what the rules promise.
 *
 * @description
 * The node is the self-named instance (`ns/ns.mjs`). The rows are defined in `tests/vitests/setup/instance-member-first-read.mjs`: every
 * rule shape there, outside a run and in a partial run the host or the module opens; the read, the description and the
 * listings; eager and lazy, async and live. Full-isolation runs are not covered here; that case is its own issue
 * (#2157).
 * @module tests/vitests/suites/permissions/instance-member-data-object-first-read
 */

import { firstReadRows } from "../../setup/instance-member-first-read.mjs";

firstReadRows("box", "ns", ["outside a run", "in a partial run the host opens", "in a partial run the module opens"]);
