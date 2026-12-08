/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_stack_read_once/math/math.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T05:54:44-08:00 (1796738084)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A plain leaf the host calls while another module's call is suspended.
 *
 * @module api_test_stack_read_once.math
 */

/**
 * Add two numbers. Nothing of its own to attribute: the call is the host's while it runs.
 * @param {number} a - The first addend.
 * @param {number} b - The second addend.
 * @returns {number} The sum.
 */
export const add = (a, b) => a + b;
