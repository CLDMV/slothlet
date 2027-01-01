/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_nested/inner/maker.mjs
 *	@Date: 2026-11-11T14:13:00-08:00 (1794435180)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:05-08:00 (1798825085)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Hands out a closure that reads `self`.
 * @module api_test_load_nested/inner/maker
 */

import { self } from "@cldmv/slothlet/runtime";

export const closure = () => () => self.other.ping();
