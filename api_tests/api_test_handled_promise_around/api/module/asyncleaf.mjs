/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_around/api/module/asyncleaf.mjs
 *	@Date: 2026-11-30T23:02:58-08:00 (1796108578)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:25:38-08:00 (1796109938)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Leaves declared `async`, wrapped by the plain around hooks the install file registers on them (see ../../lib/forms.mjs).
 * @module api_test_handled_promise_around/module/asyncleaf
 */
import { asyncLeavesOf } from "../../lib/forms.mjs";

const leaves = asyncLeavesOf("module.asyncleaf");

export const handled = leaves.handled;
export const unhandled = leaves.unhandled;
export const late = leaves.late;
