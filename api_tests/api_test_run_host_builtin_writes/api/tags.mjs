/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_builtin_writes/api/tags.mjs
 *	@Date: 2026-12-01T08:14:07-08:00 (1796141647)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:22:04-08:00 (1796142124)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A built-in data value (a `Set`) as a file's default export: the file's node fronts it.
 * @module api_test_run_host_builtin_writes.tags
 */
import { makeDefault } from "../lib/rows.mjs";

export default makeDefault().tags;
