/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_builtin_run_view/addon/ops.mjs
 *	@Date: 2026-12-27T13:42:26-08:00 (1798407746)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:49:25-08:00 (1798408165)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module added at runtime: it reads a `Map` subclass the tree holds through the run's copy of it.
 * @module api_tests/api_test_run_builtin_run_view/addon/ops
 */
import { self } from "@cldmv/slothlet/runtime";

/** Calls a `Map` subclass's method that writes an entry. */
export const put = () => self.reg.put();
