/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/ap/addapi.mjs
 *	@Date: 2026-12-12T04:10:00-08:00 (1797077400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T04:10:00-08:00 (1797077400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An addapi file: its object default is merged onto the folder, member by member.
 * @module api_test_lifted_objects/ap/addapi
 */

import { SHAPES } from "../lib/shapes.mjs";

export default { secret: SHAPES.plain() };
