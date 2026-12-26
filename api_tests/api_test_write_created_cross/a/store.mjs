/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/a/store.mjs
 *	@Date: 2026-12-19T13:39:12-08:00 (1797716352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T17:53:15-08:00 (1798249995)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The first module, mounted at `p`: a node another module, mounted elsewhere, creates members on.
 */

/**
 * A data member of the node.
 * @type {number}
 */
export const x = 1;

/**
 * A plain data object the node holds: a key another module adds to it is part of this module's value.
 * @type {{x: number}}
 */
export const data = { x: 1 };

/**
 * An array the node holds: an element another module adds to it is part of this module's value.
 * @type {number[]}
 */
export const list = [1];

/**
 * A primitive member whose name an object another module creates on the node holds too.
 * @type {string}
 */
export const v = "A-v";
