/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_brand_gaps/api/kinds.mjs
 *	@Date: 2026-12-01T07:08:47-08:00 (1796137727)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T07:19:59-08:00 (1796138399)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Classes extending built-in data types (`Map`, `Set`, `Date`, `Uint8Array`, `RegExp`, and a `Map` with
 * `#private` fields), made by the fixture's plain table.
 * @module api_test_run_brand_gaps.kinds
 */
import { makeClasses } from "../lib/rows.mjs";

const classes = makeClasses();

export const Box = classes.Box;
export const Bag = classes.Bag;
export const When = classes.When;
export const Bytes = classes.Bytes;
export const Pattern = classes.Pattern;
export const SecretBox = classes.SecretBox;

/**
 * Load the file.
 * @returns {boolean} Done.
 */
export function ready() {
	return true;
}
