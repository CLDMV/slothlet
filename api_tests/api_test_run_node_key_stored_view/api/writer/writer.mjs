/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_node_key_stored_view/api/writer/writer.mjs
 *	@Date: 2026-12-21T20:56:47-08:00 (1797915407)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T20:56:47-08:00 (1797915407)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that writes a member of a node it is handed, as the code making the write does.
 */

/**
 * Write a member of the node handed over, and read it back through the same node.
 * @param {object} node - The node handed over.
 * @returns {number} What the member reads after the write.
 */
export function put(node) {
	node.inner.n = 5;
	return node.inner.n;
}

/**
 * Define a member on the node handed over, and read it back through the same node.
 * @param {object} node - The node handed over.
 * @returns {number} What the member reads after the definition.
 */
export function define(node) {
	Object.defineProperty(node.inner, "added", { value: 7, enumerable: true, configurable: true, writable: true });
	return node.inner.added;
}
