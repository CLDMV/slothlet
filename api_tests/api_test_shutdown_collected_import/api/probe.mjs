/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_import/api/probe.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:00:00-08:00 (1796198400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaves a probe calls through: one that starts a dynamic `import()` of the file it is handed, one that
 * reads the flow's context, and one that reads the flow's `self` — what a continuation of the flow sees after the
 * instance has shut down (#1139).
 * @module api_test_shutdown_collected_import.probe
 */
import { context, self } from "@cldmv/slothlet/runtime";

/**
 * Loads the file the URL names and answers its `v` export.
 * @param {string} url - The file to import.
 * @returns {Promise<string>} The file's `v` export.
 */
export async function imp(url) {
	const m = await import(url);
	return m.v;
}

/**
 * Answers the flow's context as JSON.
 * @returns {string} The context.
 */
export function ctx() {
	try {
		return JSON.stringify({ ...context });
	} catch (error) {
		return "THREW " + (error.code ?? error.constructor.name);
	}
}

/**
 * Answers whether the flow's `self` carries the probe.
 * @returns {string} The answer.
 */
export function hasSelf() {
	try {
		return typeof self.probe?.ctx;
	} catch (error) {
		return "THREW " + (error.code ?? error.constructor.name);
	}
}
