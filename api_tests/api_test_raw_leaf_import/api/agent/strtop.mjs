/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/agent/strtop.mjs
 *	@Date: 2026-10-18T07:58:59-07:00 (1792335539)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:00:12-07:00 (1792339212)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf turning another leaf's object into a string while it loads, before the api can call it (#626).
 * @module api_test_raw_leaf_import.agent.strtop
 */
import { named } from "../zstr/str.mjs";

let atLoad;
try {
	atLoad = `${named}`;
} catch (error) {
	atLoad = error?.code ?? error?.name;
}

/**
 * What turning the object into a string gave while this file loaded.
 * @returns {string} The string, or the code it was refused with.
 */
export function loaded() {
	return atLoad;
}

/**
 * Turn the object into a string now.
 * @returns {string} The string.
 */
export function now() {
	return `${named}`;
}
