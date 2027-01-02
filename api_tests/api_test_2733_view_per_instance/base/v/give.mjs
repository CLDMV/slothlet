/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2733_view_per_instance/base/v/give.mjs
 *	@Date: 2027-01-01T23:29:49-08:00 (1798874989)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:36:08-08:00 (1798878968)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Hands a shared value out by name, so a row can take one the module exports do not hold (an unexported class's
 * instance, the class itself). Reads `globalThis.__s`, which the test sets per round.
 * @module api_test_2733_view_per_instance/base/v/give
 */
export const take = (k) => globalThis.__s[k];
export const keep = () => 1;
