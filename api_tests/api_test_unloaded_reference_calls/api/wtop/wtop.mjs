/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_calls/api/wtop/wtop.mjs
 *	@Date: 2026-12-09T07:21:34-08:00 (1796829694)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:48:34-08:00 (1796831314)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module whose file-level code calls a gated path from a timer the file starts.
 * @module api_test_unloaded_reference_calls.wtop
 */
import { self } from "@cldmv/slothlet/runtime";

let result = "pending";
setTimeout(async () => {
	try {
		result = await self.vault.get();
	} catch (error) {
		result = error?.code ?? String(error?.message ?? error);
	}
}, 0);

/**
 * The outcome of the file-level call.
 * @returns {Promise<string>} The result or the error code.
 */
export const probe = () => new Promise((resolve) => setTimeout(() => resolve(result), 100));
