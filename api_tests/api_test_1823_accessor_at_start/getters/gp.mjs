/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/getters/gp.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:47-08:00 (1798824827)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object with a getter and no setter, which the module writes itself.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeGetter } from "../lib/make.mjs";

const obj = makeGetter("gp");

/**
 * The module's own write.
 * @returns {void}
 */
obj.put = () => {
	self.gp.me = 5;
};

export default obj;
