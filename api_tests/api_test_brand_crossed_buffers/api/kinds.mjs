/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_crossed_buffers/api/kinds.mjs
 *	@Date: 2026-12-01T08:13:51-08:00 (1796141631)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:50-08:00 (1798824890)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Classes extending `Int32Array`, `ArrayBuffer` and `SharedArrayBuffer`, made by the fixture's plain table.
 * @module api_test_brand_crossed_buffers.kinds
 */
import { makeClasses } from "../lib/steps.mjs";

const classes = makeClasses();

export const Ints = classes.Ints;
export const Buf = classes.Buf;
export const Shared = classes.Shared;

/**
 * Load the file.
 * @returns {boolean} Done.
 */
export function ready() {
	return true;
}
