/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: index.mjs
 *	@Date: 2026-12-23T20:00:08-08:00 (1798084808)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:04-08:00 (1798824844)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A package the api's code runs: its `eq` compares two values with Node's own deep equality, so the reads its
 * comparison makes are this package's frames (#2051).
 */
import { isDeepStrictEqual } from "node:util";

/**
 * Compare two values with Node's own deep equality.
 * @param {*} a - The left value.
 * @param {*} b - The right value.
 * @returns {boolean} What the comparison gave.
 */
export const eq = (a, b) => isDeepStrictEqual(a, b);
