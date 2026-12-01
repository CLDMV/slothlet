/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_function_keys/api/kinds.mjs
 *	@Date: 2026-12-01T08:12:36-08:00 (1796141556)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:26:50-08:00 (1796142410)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Classes extending `Map`, `Set`, `WeakMap` and `WeakSet` (and a `Map` with `#private` fields), made by
 * the fixture's plain table.
 * @module api_test_brand_function_keys.kinds
 */
import { makeClasses } from "../lib/steps.mjs";

const classes = makeClasses();

export const Box = classes.Box;
export const SecretBox = classes.SecretBox;
export const Bag = classes.Bag;
export const WeakBox = classes.WeakBox;
export const WeakBag = classes.WeakBag;

/**
 * Load the file.
 * @returns {boolean} Done.
 */
export function ready() {
	return true;
}
