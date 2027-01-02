/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_arr/box.mjs
 *	@Date: 2026-12-23T05:01:28-08:00 (1798030888)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:07-08:00 (1798824847)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A class instance whose array holds the instance (see array-self-reference suites, #2072). */
export class Box {
	constructor() {
		this.list = [1, 2];
		this.list.push(this);
	}
}

export const box = new Box();
