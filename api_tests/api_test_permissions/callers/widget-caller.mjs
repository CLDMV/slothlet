/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_permissions/callers/widget-caller.mjs
 *	@Date: 2026-07-10T00:00:00-07:00 (1783666800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:41-08:00 (1798825121)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Constructs a `widgets.Widget` from inside a module boundary so the `construct`
 * trap's permission enforcement is exercised. Awaited so lazy mode (which returns a
 * Promise from the construct trap) and eager mode both resolve to the raw instance.
 * @param {string} label - Label forwarded to the Widget constructor.
 * @returns {Promise<object>} The constructed Widget instance.
 */
export const construct = async (label) => await new self.widgets.Widget(label);
