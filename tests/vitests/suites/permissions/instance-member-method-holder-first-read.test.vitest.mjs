/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/instance-member-method-holder-first-read.test.vitest.mjs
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
 * @fileoverview An object member holding a method (`hoc`) of a class instance a folder is built from, read first on a fresh api, answers as the eager
 * api answers it, and where it answers, as the plain-JS twin answers it.
 *
 * @description
 * The rows are defined in `tests/vitests/setup/instance-member-first-read.mjs`: both layouts (the self-named instance
 * and the module's own Proxy over one), every rule shape the instance member rows run, outside a run and in a partial
 * and a full run the host or the module opens; eager and lazy, async and live.
 * @module tests/vitests/suites/permissions/instance-member-method-holder-first-read
 */

import { firstReadRows } from "../../setup/instance-member-first-read.mjs";

firstReadRows("hoc");
