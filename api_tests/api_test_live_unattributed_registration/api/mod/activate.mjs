/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_unattributed_registration/api/mod/activate.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module's first api path (`mod.activate`). Its `sibling` scenario hands back a
 * promise created in the shared sibling file, so this file's frame is gone by the time that work
 * resumes — and by then the module's second api path is suspended too, so who is running in the
 * shared file cannot be told (#512).
 * @module api_test_live_unattributed_registration.mod.activate
 */
import { self } from "@cldmv/slothlet/runtime";
import { afterGate, attributedRegistrations } from "../../lib/mod/resume.mjs";

/**
 * Run one scenario.
 * @param {string} scenario - Which scenario to perform.
 * @param {Promise<void>} [gate] - Gate to wait on before acting (`sibling`).
 * @returns {Promise<*>} The scenario's result.
 */
export function activate(scenario, gate, handler) {
	if (scenario === "sibling") return afterGate(gate);
	if (scenario === "control") return attributedRegistrations();
	// Register one hook on the module's own leaf, while attributed — the registration the
	// module-registered-hook repro drives.
	if (scenario === "registerHook") return self.slothlet.hook.on("mod.leaf.ping:before", handler);
	return "unknown-scenario";
}
