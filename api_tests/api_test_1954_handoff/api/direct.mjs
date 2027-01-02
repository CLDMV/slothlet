/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/direct.mjs
 *	@Date: 2027-01-02T03:48:41-08:00 (1798890521)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T03:48:56-08:00 (1798890536)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import vm from "node:vm";

const tellIt = (call) => {
	try {
		return "ran:" + call();
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/** The built-in called as this file loads. */
export const atTop = tellIt(() => vm.runInThisContext("1+1"));

/** The built-in called later through this file. */
export const call = () => tellIt(() => vm.runInThisContext("1+1"));
