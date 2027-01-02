/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_frozen_permissions/arrays.mjs
 *	@Date: 2026-12-23T18:37:23-08:00 (1798079843)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T18:37:23-08:00 (1798079843)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1950): the array shapes a serialization decides element by element.
 * @module api_test_frozen_permissions.arrays
 */

/** @type {number[][]} An array an array holds, which plain JavaScript reads element by element. */
export const nest = [
	[1, 2],
	[3, 4]
];

/** @type {unknown[]} An array with no elements at all. */
export const empty = [];

/** @type {{v: string, hidden: string}} One object held at two positions of an array. */
const shared = { v: "SHARED", hidden: "H" };

/** @type {object[]} An array holding the same object twice, one position of which loses a member of it. */
export const twice = [shared, shared];

/** @type {object[]} An array holding the same object twice, one position of which is refused whole. */
export const pair = [shared, shared];
