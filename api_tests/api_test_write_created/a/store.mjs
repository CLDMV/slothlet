/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created/a/store.mjs
 *	@Date: 2026-11-17T11:57:13-08:00 (1794945433)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T14:05:51-08:00 (1798236351)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The first module mounted at `p`: data the second module writes beneath, and a node it creates
 * members on.
 */

/**
 * An object member of the first module's data.
 * @type {{x: number, nested: {y: number}}}
 */
export const data = { x: 1, nested: { y: 2 } };

/**
 * Another object member of the first module's data, which no rule names.
 * @type {{z: number}}
 */
export const plain = { z: 1 };

/**
 * A primitive member of the first module's, for rows that write over it.
 * @type {string}
 */
export const tag = "a-tag";

/**
 * A function member of the first module's, for rows that write over it.
 * @returns {string} What it answers.
 */
export const label = () => "a-label";

/**
 * A nested member of the first module's data, for rows that keep a created member of the second module's beneath
 * it while the removal of the first module prunes its own members at each level (#1741).
 * @type {{side: string, b: {side: string, c: {side: string}}}}
 */
export const a = { side: "a1", b: { side: "a2", c: { side: "a3" } } };
