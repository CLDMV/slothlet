/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/k/made.mjs
 *	@Date: 2026-12-25T18:21:38-08:00 (1798251698)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T18:21:38-08:00 (1798251698)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module another test module adds over a created member: its value names the load that made it, so
 * a row can tell the freshly loaded node from one kept from before a reload.
 */

/**
 * Which load of this file this is.
 * @type {number}
 */
const load = (globalThis.__createdCrossKLoads = (globalThis.__createdCrossKLoads ?? 0) + 1);

/**
 * A value naming the load.
 * @type {string}
 */
export const v = `K-v-load${load}`;
