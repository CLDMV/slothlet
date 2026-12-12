/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_refused_write_module_object/mounted/cfg.mjs
 *	@Date: 2026-12-12T11:58:08-08:00 (1797105488)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:58:08-08:00 (1797105488)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module a test mounts with `api.slothlet.api.add()` and reloads: a plain object with a nested one, and
 * a function that reads the object back as the module holds it.
 */

/**
 * The object a test writes through the node.
 * @type {{p: number, free: number, inner: {q: number}}}
 */
export const plain = { p: 1, free: 1, inner: { q: 1 } };

/**
 * Read the module's own object.
 * @returns {{p: number, free: number, q: number, keys: string[], innerKeys: string[]}} What the object holds.
 * @example
 * peek().p; // 1
 */
export function peek() {
	return { p: plain.p, free: plain.free, q: plain.inner.q, keys: Object.keys(plain), innerKeys: Object.keys(plain.inner) };
}
