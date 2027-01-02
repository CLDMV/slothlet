/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/lib/helper.cjs
 *	@Date: 2027-01-02T01:48:57-08:00 (1798883337)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T01:50:20-08:00 (1798883420)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#2762): a CommonJS helper file, which uses a guarded built-in as it loads.
 * @module api_test_1954_handoff.lib.helper_cjs
 */
const vm = require("node:vm");

const tell = (call) => {
	try {
		return "ran:" + call();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};

/** The built-in called as the helper loads: `"ran:2"`, or the code it was refused with. */
exports.atTop = tell(() => vm.runInThisContext("1+1"));

/** The built-in bound as the helper loads. */
exports.handed = vm.runInThisContext.bind(vm, "1+1");
