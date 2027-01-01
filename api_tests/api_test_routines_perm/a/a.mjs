/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_routines_perm/a/a.mjs
 *	@Date: 2026-09-15T21:35:50-07:00 (1789533350)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:35-08:00 (1798825175)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Routine contributor A (self.a.initialize). Reaches the gated target through ambient
 * `self.secret.read()`. The policy ALLOWS caller `a` → `secret`, so this succeeds — but only if the
 * routine runs it under A's OWN identity (#393).
 * @module api_test_routines_perm.a
 * @memberof module:api_test_routines_perm
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * @function initialize
 * @memberof module:api_test_routines_perm
 * @returns {string} The value read from the coordinator.
 */
export function initialize() {
	const value = self.secret.read();
	(globalThis.__slothletPermLog ??= []).push("a:ok");
	return value;
}
