/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1752_return_this/alone.mjs
 *	@Date: 2026-12-22T15:00:46-08:00 (1797980446)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T17:16:55-08:00 (1797988615)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class instance the issue's shape asks about: a default export whose methods hand `this` and the
 * captured instance back, read by the host and by a module through `self`, plus a deeper member (`child`) whose own
 * method hands `this` back through a view.
 */
class Box {
	self() {
		return this;
	}

	async selfAsync() {
		return this;
	}

	captured() {
		return box;
	}
}

class Child {
	self() {
		return this;
	}
}

const box = new Box();
box.child = new Child();
export default box;
