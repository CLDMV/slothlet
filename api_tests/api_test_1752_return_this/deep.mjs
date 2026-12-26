/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1752_return_this/deep.mjs
 *	@Date: 2026-12-22T16:07:21-08:00 (1797984441)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T16:07:21-08:00 (1797984441)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A two-level chain of class instances (`deep` holding `inner`) so a view member reached deeper than one
 * step (`view.deep.inner.self()`) has a method handing `this` back to answer against.
 */
class Deep {
	self() {
		return this;
	}
}

class Inner {
	self() {
		return this;
	}
}

const deep = new Deep();
deep.inner = new Inner();
export default deep;
