/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2733_view_per_instance/b-plain/ops.mjs
 *	@Date: 2027-01-02T00:00:00-08:00 (1798876800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:36:07-08:00 (1798878967)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module the collection probe runs its read through: one `go`, no `self` import, so the probe holds nothing but
 * the read it makes (#2733).
 * @module api_test_2733_view_per_instance/b-plain/ops
 */

/**
 * Run a host callback of the probe's own: the call runs as the module's, so the read the callback makes is held to
 * the module's rules.
 * @param {function(): *} fn - The callback.
 * @returns {*} What the callback answered.
 */
export const go = (fn) => fn();
