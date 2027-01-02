/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/lib/keeper.mjs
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
 * @fileoverview Fixture (#2762): an ES module helper file that leaves a function of its own on the global object, so the
 * host can call it after the instance has reloaded.
 * @module api_test_1954_handoff.lib.keeper
 */
import vm from "node:vm";

const tell = (call) => {
	try {
		return "ran:" + call();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};

globalThis.__I2762_KEPT?.push(() => tell(() => vm.runInThisContext("1+1")));

/** Something for the importing file to use. */
export const loaded = true;
