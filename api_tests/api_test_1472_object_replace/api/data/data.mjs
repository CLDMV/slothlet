/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1472_object_replace/api/data/data.mjs
 *	@Date: 2026-12-18T01:07:57-08:00 (1797584877)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T01:22:13-08:00 (1797585733)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object a file exports by name, with a data member and a string-keyed accessor.
 * @module api_test_1472_object_replace.api.data.data
 */

export const named = {
	y: 2,
	get sy() {
		return 2;
	},
	set sy(value) {}
};
