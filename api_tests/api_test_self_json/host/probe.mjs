/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_json/host/probe.mjs
 *	@Date: 2026-11-30T09:08:47-08:00 (1796058527)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T09:15:23-08:00 (1796058923)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Writes `self` as JSON, as module code reads it.
 * @module api_test_self_json.probe
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * `JSON.stringify(self)`: the text, or the error thrown.
 * @returns {{text: string}|{error: string, message: string}} The outcome.
 */
export function json() {
	try {
		return { text: JSON.stringify(self) };
	} catch (error) {
		return { error: error.name, message: error.message };
	}
}

/**
 * `self.toJSON()` called with no key, as code may call it directly.
 * @returns {string} The data, as JSON text.
 */
export function direct() {
	return JSON.stringify(self.toJSON());
}
