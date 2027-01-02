/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-data-twin-function.test.vitest.mjs
 *	@Date: 2026-12-19T15:27:44-08:00 (1797722864)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:42-08:00 (1798825542)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter answering a function with members is held to the rules as the same value stored as a data member is: for every
 * rule set, mode, runtime and run, the getter twin `ns.nFunc` answers what the data twin `ns.dFunc` answers (see
 * `tests/vitests/setup/getter-data-twin.mjs`).
 * @module tests/vitests/suites/permissions/getter-data-twin-function
 */

import { describeGetterDataTwin } from "../../setup/getter-data-twin.mjs";

describeGetterDataTwin("a function with members", "Func", [["its prototype", (key) => `ns.${key}.prototype`]]);
