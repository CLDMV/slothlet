/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_nonenumerable_read/reader.mjs
 *	@Date: 2026-12-17T21:49:45-08:00 (1797572985)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T21:59:26-08:00 (1797573566)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read a member of the api root by name.
 * @param {string} name - The member's key.
 * @returns {*} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * api.reader.read("plain"); // "PLAIN"
 */
export function read(name) {
	try {
		return self[name];
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * List the api root's keys.
 * @returns {string[]|string} The keys sorted, or `"threw:<code>"` when the listing was refused.
 * @example
 * api.reader.keys(); // ["plain"]
 */
export function keys() {
	try {
		return Object.keys(self).sort();
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Read a member of a node below the api root by path and name.
 * @param {string} node - The node's key on the api root.
 * @param {string} name - The member's key on the node.
 * @returns {*} What the read answered, or `"threw:<code>"` when it was refused.
 * @example
 * api.reader.readPath("nested", "leaf"); // the leaf function
 */
export function readPath(node, name) {
	try {
		return self[node][name];
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}
