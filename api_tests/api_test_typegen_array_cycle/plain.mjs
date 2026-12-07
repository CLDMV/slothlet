/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_typegen_array_cycle/plain.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An acyclic declared array: the walk descends into it and the export keeps its plain
 * reference — the control that the cycle guard changes nothing for values without a cycle.
 */

export const plain = { list: [1, "x"] };
