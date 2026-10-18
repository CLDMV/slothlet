/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/agent/early.mjs
 *	@Date: 2026-10-17T21:22:49-07:00 (1792297369)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T00:59:30-07:00 (1792310370)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf that loads before the leaf it imports (`agent` sorts before `callee`), so the import is
 * served before the api has built its target (#626).
 * @module api_test_raw_leaf_import.agent.early
 */
import { useSecret } from "../callee/ops.mjs";
import * as tricky from "../zzz/tricky.mjs";

/**
 * Call the raw import directly.
 * @returns {Promise<string>} The secret.
 */
export async function direct() {
	return await useSecret();
}

/**
 * Call the functions of a leaf whose source misleads a naive scan, imported before the api loaded it.
 * @returns {Promise<Array<string>>} Each call's value, or the code it was refused with.
 */
export async function trickyCalls() {
	const out = [];
	for (const name of ["hidden1", "hidden2"]) {
		try {
			out.push(await tricky[name]());
		} catch (error) {
			out.push(error?.code ?? error?.name ?? String(error));
		}
	}
	return out;
}
