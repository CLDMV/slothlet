/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_frozen_permissions/loop.mjs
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
 * @fileoverview Fixture (#1950): an array the only element of which is the array itself.
 * @module api_test_frozen_permissions.loop
 */

/** @type {unknown[]} An array that holds itself. */
export const loop = [];
loop.push(loop);
