/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-data-twin-class.test.vitest.mjs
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
 * @fileoverview A getter answering a class is held to the rules as the same value stored as a data member is: for every
 * rule set, mode, runtime and run, the getter twin `ns.nClass` answers what the data twin `ns.dClass` answers (see
 * `tests/vitests/setup/getter-data-twin.mjs`).
 * @module tests/vitests/suites/permissions/getter-data-twin-class
 */

import { describeGetterDataTwin } from "../../setup/getter-data-twin.mjs";

describeGetterDataTwin("a class", "Class", [["its prototype", (key) => `ns.${key}.prototype`]]);
