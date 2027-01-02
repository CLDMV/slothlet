/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/topc/topc.cjs
 *	@Date: 2027-01-02T00:00:00-08:00 (1798876800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:23:52-08:00 (1798878232)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1954, #2762): the same top-level binds in a CommonJS file, whose load carries no instance
 * tag — the code's own top level is told by whose load is running, not by a tag.
 * @module api_test_1954_handoff.topc
 */

const vm = require("node:vm");

const run = vm.runInThisContext.bind(vm, "1+1");

const tell = (call) => {
	try {
		return "ran:" + call();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};

/**
 * The built-in called directly at the file's top level, while the file loads: the answer the load's own call got.
 * @example
 * await api.topc.atTop; // "ran:2"
 */
const atTop = tell(() => vm.runInThisContext("1+1"));

/**
 * The bound built-in handed to the caller as it is.
 * @example
 * api.topc.handed(); // 2
 */
const handed = run;

/**
 * A later call of the built-in from the file's own code.
 * @example
 * api.topc.direct(); // "ran:2"
 */
const direct = () => tell(() => vm.runInThisContext("1+1"));

module.exports = { atTop, handed, direct };
