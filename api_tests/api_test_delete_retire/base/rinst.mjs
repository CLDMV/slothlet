/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_delete_retire/base/rinst.mjs
 *	@Date: 2026-12-23T12:00:00-08:00 (1798056000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:00:00-08:00 (1798056000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance for the delete and remove rows at the root.
 * @module api_tests/api_test_delete_retire/base/rinst
 */

class Instance {
	constructor() {
		this.v = 1;
	}

	/**
	 * Answer a constant.
	 * @returns {number} 2.
	 */
	m() {
		return 2;
	}
}

export default new Instance();
