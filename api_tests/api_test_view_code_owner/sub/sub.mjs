/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_view_code_owner/sub/sub.mjs
 *	@Date: 2026-12-28T03:19:03-08:00 (1798456743)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:32:51-08:00 (1798464771)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module mounted at `top.sub`.
 */

import { self } from "@cldmv/slothlet/runtime";
export const eltIn = { arr: [{ toJSON: () => self.vault.forOwner }] };
