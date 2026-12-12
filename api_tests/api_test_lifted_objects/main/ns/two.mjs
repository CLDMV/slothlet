/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/main/ns/two.mjs
 *	@Date: 2026-12-12T04:00:00-08:00 (1797076800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T04:00:00-08:00 (1797076800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A second file with no default that exports a name `one` also exports.
 * @module api_test_lifted_objects/main/ns/two
 */

import { SHAPES } from "../../lib/shapes.mjs";

export const secret = SHAPES.plain();
export const twice = SHAPES.plain();
