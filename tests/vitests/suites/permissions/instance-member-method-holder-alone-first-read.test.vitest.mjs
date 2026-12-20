/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-method-holder-alone-first-read.test.vitest.mjs
 *	@Date: 2026-12-19T12:59:10-08:00 (1797713950)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:17:55-08:00 (1797715075)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object member holding a method (`hoc`) of a class instance a folder is built from, taken first on a fresh api by
 * each route that hands a member out, answers what the rules promise.
 *
 * @description
 * The node is the instance a file exports alone (`alone/other.mjs`). The rows are defined in `tests/vitests/setup/instance-member-first-read.mjs`: every
 * rule shape there, outside a run, in a partial and a full run the host or the module opens, and in a full run the
 * module opens inside one the host opens; the read, the description and the listings; eager and lazy, async and live.
 * @module tests/vitests/suites/permissions/instance-member-method-holder-alone-first-read
 */

import { firstReadRows } from "../../setup/instance-member-first-read.mjs";

firstReadRows("hoc", "alone");
