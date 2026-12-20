/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-data-twin-instance-accessors.test.vitest.mjs
 *	@Date: 2026-12-19T15:27:44-08:00 (1797722864)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:10:32-08:00 (1797729032)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The accessors of a class instance a module exports are held to the rules as its data members are: an
 * accessor of the instance's own and one of its class's prototype answer, under a rule naming them, what the data member
 * of the same shape answers under the same rule naming it (see `tests/vitests/setup/getter-data-twin.mjs`).
 * @module tests/vitests/suites/permissions/getter-data-twin-instance-accessors
 */

import { describeInstanceAccessorTwins } from "../../setup/getter-data-twin.mjs";

describeInstanceAccessorTwins();
