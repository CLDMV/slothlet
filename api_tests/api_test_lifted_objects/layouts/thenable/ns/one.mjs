/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/thenable/ns/one.mjs
 *	@Date: 2026-12-12T10:00:00-08:00 (1797098400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:00:00-08:00 (1797098400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A named export with a `then` member, in a file with no default.
 * @module api_test_lifted_objects/layouts/thenable/ns/one
 */

export const box = {
	then() {
		return "t";
	}
};
