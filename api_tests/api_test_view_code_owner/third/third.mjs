/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_view_code_owner/third/third.mjs
 *	@Date: 2026-12-28T03:19:03-08:00 (1798456743)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:28-08:00 (1798825288)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A third module that hands the owner a function.
 */

import { self } from "@cldmv/slothlet/runtime";
export const give = () => self.ow.keep({ toJSON: () => self.vault.forOwner });
export const giveDeep = () => self.ow.keep({ d: { toJSON: () => self.vault.forOwner } });
