/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/lib/instance.mjs
 *	@Date: 2026-12-16T04:02:28-08:00 (1797422548)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T04:19:25-08:00 (1797423565)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class instance the fixture's module exports twice, with the members the echo rows read.
 */
class Box {
	constructor() {
		this.store = 1;
	}
	get me() {
		return this;
	}
}

export const box = new Box();
