/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/getters/gn.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:46-08:00 (1798824826)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter and no setter on a nested object, which the module writes itself.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeGetter } from "../lib/make.mjs";

export default {
	inner: makeGetter("gn"),
	put() {
		self.gn.inner.me = 5;
	}
};
