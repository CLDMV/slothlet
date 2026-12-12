/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-member-accessor-assign-eager-async.test.vitest.mjs
 *	@Date: 2026-12-12T14:38:21-08:00 (1797115101)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:38:21-08:00 (1797115101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An accessor a run defined keeps working when it is assigned to (#1354), on the eager async config.
 * @description
 * The rows are in `tests/vitests/setup/run-member-accessor-assign-rows.mjs`, spread over one file per mode and runtime so each file
 * finishes in a few minutes; together the four files run every row.
 *
 * Fixture: `api_tests/api_test_run_member_definitions`, and `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/suites/run/run-member-accessor-assign-eager-async
 */

import { CONFIGS, describeScenarios } from "../../setup/run-member-definitions.mjs";
import { TITLE, SCENARIOS, describePermissionRows } from "../../setup/run-member-accessor-assign-rows.mjs";

const configs = CONFIGS.filter((config) => config.mode === "eager" && config.runtime === "async");

describeScenarios(TITLE, SCENARIOS, configs);
describePermissionRows(configs);
