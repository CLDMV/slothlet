/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_flow/e.mjs
 *	@Date: 2026-12-25T11:04:40-08:00 (1798225480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:04:40-08:00 (1798225480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

let held = null;

/**
 * Call a leaf of `o` and keep what it returned, unawaited.
 * @param {string} leaf - The leaf.
 * @returns {void}
 */
export function hold(leaf) {
	held = { made: self.o[leaf]() };
}

/** @returns {Promise<*>} What awaiting the kept object gives. */
export async function release() {
	return await held.made;
}

/**
 * Await the shared object, then read the secret.
 * @returns {Promise<string[]>} What the object gave, and the secret or the refusal.
 */
export async function read() {
	const first = await self.o.shared();
	try {
		return [first, self.v.secret()];
	} catch (error) {
		return [first, error.code];
	}
}
