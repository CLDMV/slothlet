/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_member_definitions/api/data.mjs
 *	@Date: 2026-12-12T10:50:42-08:00 (1797101442)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:50:42-08:00 (1797101442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values a run defines, assigns to and describes members of (#1403, #1354, #1404, #1378).
 * @module api_tests/api_test_run_member_definitions/api/data
 */

import { makeShapes } from "../lib/shapes.mjs";

const shapes = makeShapes();

export const obj = shapes.obj;
export const inst = shapes.inst;
export const fn = shapes.fn;
export const list = shapes.list;
