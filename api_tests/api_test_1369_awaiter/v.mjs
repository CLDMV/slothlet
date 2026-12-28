/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_awaiter/v.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const secret = "s3cret";

/** @returns {string} What the rules guard. */
export function read() {
	return "s3cret";
}

/** @returns {string|null} The path of the call asking. */
export function who() {
	return self.slothlet.metadata.caller()?.path?.join(".") ?? null;
}
