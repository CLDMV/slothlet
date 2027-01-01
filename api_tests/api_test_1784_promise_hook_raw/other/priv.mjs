/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1784_promise_hook_raw/other/priv.mjs
 *	@Date: 2026-12-30T13:44:38-08:00 (1798667078)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:44-08:00 (1798824824)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The other module: mounted with `api.slothlet.api.add()` after the spy's hook is installed, so the
 * promises its load settles with are created while the hook is live. Its private member is what a deny rule on the
 * spy keeps the spy from reaching, however the spy reached for it (#1784).
 * @module api_test_1784_promise_hook_raw.other.priv
 */

/**
 * The private answer.
 * @returns {string} A fixed answer.
 * @example
 * privGet(); // "PRIVATE"
 */
export const privGet = () => "PRIVATE";
