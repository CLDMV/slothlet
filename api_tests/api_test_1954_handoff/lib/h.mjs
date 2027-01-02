/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/lib/h.mjs
 *	@Date: 2027-01-02T05:20:03-08:00 (1798896003)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T05:20:22-08:00 (1798896022)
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

/** The built-in called as this copy loads. */
export const atTop = tellIt(() => vm.runInThisContext("1+1"));

/** The built-in called later through this copy. */
export const call = () => tellIt(() => vm.runInThisContext("1+1"));
