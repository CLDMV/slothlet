/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_outer/box.mjs
 *	@Date: 2026-12-23T10:35:00-08:00 (1798050900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:09-08:00 (1798824849)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A class whose instances hold a member `in.back` leading back to the instance, beside its own member `s`. */
class Box {
	constructor() {
		this.in = {};
		this.in.back = this;
		this.s = 1;
	}
}

export const box = new Box();
