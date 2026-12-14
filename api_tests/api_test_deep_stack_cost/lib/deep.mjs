/**
 * @fileoverview Host-side recursion for the deep-stack benchmark: it makes the access `n` frames below the module's own.
 * @module api_tests/api_test_deep_stack/lib/deep
 */

/**
 * Read a member of a node after recursing.
 * @param {number} n - The depth.
 * @param {object} node - The node.
 * @returns {*} The member.
 */
export function read(n, node) {
	if (n === 0) return node.secret;
	const result = read(n - 1, node);
	return result;
}
