/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_unloaded_write/co/c1/k/v.mjs
 *	@Date: 2026-11-04T07:41:09-08:00 (1793806869)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:57-08:00 (1798825017)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The member only the first of two modules mounted together at one path provides (#653). It exports a
 * member with a getter only, so a change queued for it is refused.
 */

/**
 * An export with a getter and no setter: assigning the member is refused.
 * @type {{g: number}}
 */
export const getterOnly = {
	get g() {
		return 1;
	}
};
