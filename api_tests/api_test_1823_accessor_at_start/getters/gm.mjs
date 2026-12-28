/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/getters/gm.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T21:40:13-08:00 (1798436413)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The file's side of a merged node whose sides each hold a getter and no setter.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeGetter } from "../lib/make.mjs";

const obj = makeGetter("gmFile");

/**
 * The module's own write.
 * @returns {void}
 */
obj.put = () => {
	self.gm.me = 5;
};

export default obj;
