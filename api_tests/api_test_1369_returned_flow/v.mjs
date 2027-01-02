/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_flow/v.mjs
 *	@Date: 2026-12-25T11:04:40-08:00 (1798225480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:04:40-08:00 (1798225480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** @returns {string} The secret. */
export function secret() {
	return "s3cret";
}

/** @returns {string|null} The api path of the module that called. */
export function whoami() {
	return self.slothlet.metadata.caller()?.path?.join(".") ?? null;
}
