/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-writes-before-tree-eager-async.test.vitest.mjs
 *	@Date: 2026-11-30T21:33:42-08:00 (1796103222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:11:29-08:00 (1796152289)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host's writes through `api` in a run, made before the run has a tree of its own, read back once it
 * has one (#1129): eager mode under the async runtime, both isolations.
 * @description
 * The cases live in `tests/vitests/setup/run-host-writes-before-tree.mjs`.
 * @module tests/vitests/suites/run/run-host-writes-before-tree-eager-async
 */

import { describeRunHostWritesBeforeTree } from "../../setup/run-host-writes-before-tree.mjs";

describeRunHostWritesBeforeTree({ mode: "eager", runtime: "async" });
