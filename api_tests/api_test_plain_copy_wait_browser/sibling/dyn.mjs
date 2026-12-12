/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_plain_copy_wait_browser/sibling/dyn.mjs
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
 * @fileoverview A sibling api file that imports the gate leaf's file with a dynamic `import()` whose specifier is a
 * string literal. The import is one the manifest scan resolves, so the copy it evaluates is a recorded import of the
 * file, and its code is never the waiting leaf's call.
 *
 * @module api_tests/api_test_plain_copy_wait_browser/sibling/dyn
 */

/**
 * Run the gate file's `gated` as this file's dynamic import loaded it, with the gate the host hands in.
 * @param {Promise<void>} gate - The gate the host holds.
 * @returns {Promise<string|null>} The caller the vault saw.
 * @public
 * @example
 * api.sibling.dyn.runCopy(gate); // waits, then the caller the vault saw
 */
export async function runCopy(gate) {
	const hold = await import("../gate/hold.mjs");
	return hold.gated(gate);
}
