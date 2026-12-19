/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_vitest_runner_compile_no_plugin_reload/api/d1/m/compile.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf that compiles a string under a name its caller gives.
 * @module api_test_vitest_runner_compile_no_plugin_reload.d1.m.compile
 */
import vm from "node:vm";

/**
 * Compiles and runs `7` under a name.
 * @param {string} name - The name to compile under.
 * @returns {{ok: boolean, value?: number, code?: string}} What the compile gave.
 */
export function compile(name) {
	try {
		return { ok: true, value: vm.runInThisContext("7", { filename: name }) };
	} catch (error) {
		return { ok: false, code: error?.code ?? error?.name };
	}
}
