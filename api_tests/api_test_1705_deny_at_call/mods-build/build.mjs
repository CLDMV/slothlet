/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_deny_at_call/mods-build/build.mjs
 *	@Date: 2026-12-22T03:15:11-08:00 (1797938111)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T03:15:53-08:00 (1797938153)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose evaluation calls the denied module while an add builds it.
 */
import { self } from "@cldmv/slothlet/runtime";
void self.secret.peek();
export function hello() {
	return "hello";
}
