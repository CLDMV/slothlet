/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_listing_hide/other.mjs
 *	@Date: 2026-12-26T10:14:48-08:00 (1798308888)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T10:34:50-08:00 (1798310090)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that lists through a call of `reader` (#2454).
 * @module api_test_listing_hide/other
 */

import { self } from "@cldmv/slothlet/runtime";

export const via = (path, name, names) => self.reader.op(path, name, names);
