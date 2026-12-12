/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_readonly_through_heir/api/data/obj.mjs
 *	@Date: 2026-12-11T21:15:42-08:00 (1797052542)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:15:42-08:00 (1797052542)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The node the read-only rows write through: a data member, an accessor for it and a member the module
 * itself fixed read-only.
 * @module api_test_readonly_through_heir.api.data.obj
 */

import { makeObj } from "../../lib/writes.mjs";

const obj = makeObj();

export default obj;
