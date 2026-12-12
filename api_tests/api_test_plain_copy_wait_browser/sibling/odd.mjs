/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_plain_copy_wait_browser/sibling/odd.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T23:03:56-08:00 (1796799836)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A sibling api file that imports the gate leaf's file with a dynamic `import()` whose specifier is not a
 * string literal. No scan can say which file such an import loads, so this module's importers are unknown: the
 * gate leaf's own call keeps the refusal an engine that strips the query from a stack location gives it, and the copy
 * this import evaluates is never the waiting leaf's call either.
 *
 * @module api_tests/api_test_plain_copy_wait_browser/sibling/odd
 */

const spec = "../gate/hold.mjs";

/**
 * Run the gate file's `gated` as this file's dynamic import loaded it, with the gate the host hands in.
 * @param {Promise<void>} gate - The gate the host holds.
 * @returns {Promise<string|null>} The caller the vault saw.
 * @public
 * @example
 * api.sibling.odd.runCopy(gate); // waits, then the caller the vault saw
 */
export async function runCopy(gate) {
	const hold = await import(spec);
	return hold.gated(gate);
}
