/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1952_json_second_path/api/reader/reader.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T14:58:50-08:00 (1798671530)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1952): the reader the deny rule names. One leaf reads the denied member
 * through the second path directly; the other serializes the node holding it.
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read the denied member through the second path.
 * @returns {string} The value, or the code of the error the read met.
 */
export function read() {
	try {
		return String(self.data.box.p.a);
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Serialize the node that holds the denied member at the second path.
 * @returns {string} What `JSON.stringify` answers for `self.data.box`.
 */
export function json() {
	return JSON.stringify(self.data.box);
}

/**
 * Serialize the node the denied member belongs to, at its own path.
 * @returns {string} What `JSON.stringify` answers for `self.data.plain`.
 */
export function jsonPlain() {
	return JSON.stringify(self.data.plain);
}
