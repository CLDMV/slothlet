/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_browser_inspect/reader.mjs
 *	@Date: 2026-12-23T21:20:53-08:00 (1798089653)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:56-08:00 (1798824896)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Browser-mode test fixture: calls a node's inspect hook as module code does.
 * @module api_test_browser_inspect.reader
 */

import { self } from "@cldmv/slothlet/runtime";

/** The key `util.inspect` reads a hook from. */
const INSPECT = Symbol.for("nodejs.util.inspect.custom");

/**
 * What the module is handed by the hook of `vault.<name>`.
 * @param {string} name - The node's name.
 * @returns {{kind: string, text: string}} The answer's type and its string form.
 */
export function ask(name) {
	const answer = self.vault[name][INSPECT](2, {});
	return { kind: typeof answer, text: String(answer) };
}
