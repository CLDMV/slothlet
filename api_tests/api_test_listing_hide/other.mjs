/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_listing_hide/other.mjs
 *	@Date: 2026-12-26T10:14:48-08:00 (1798308888)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:42-08:00 (1798825062)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that lists through a call of `reader` (#2454).
 * @module api_test_listing_hide/other
 */

import { self } from "@cldmv/slothlet/runtime";

export const via = (path, name, names) => self.reader.op(path, name, names);
