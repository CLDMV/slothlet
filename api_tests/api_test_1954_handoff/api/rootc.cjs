/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/rootc.cjs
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
 * @fileoverview Fixture (#2762): a CommonJS file directly in the base folder, with a CommonJS helper of its own. Its
 * location carries no instance tag, so whose copy runs is told by the scope that loaded it.
 * @module api_test_1954_handoff.rootc
 */
const vm = require("node:vm");
const helper = require("../lib/helper.cjs");

const tell = (call) => {
	try {
		return "ran:" + call();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};

// The host's own function, called while the file loads.
globalThis.__I2762_DURING?.();

module.exports = {
	/** The built-in called as the file loads: `"ran:2"`, or the code it was refused with. */
	atTop: tell(() => vm.runInThisContext("1+1")),
	/** The built-in bound as the file loads. */
	handed: vm.runInThisContext.bind(vm, "1+1"),
	/** What the helper's own call gave as it loaded. */
	helperAtTop: helper.atTop,
	/** The built-in the helper bound as it loaded. */
	helperHanded: helper.handed
};
