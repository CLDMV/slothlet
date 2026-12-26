/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/api/importer.mjs
 *	@Date: 2026-12-22T07:18:29-08:00 (1797952709)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T07:53:59-08:00 (1797954839)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The leaf the `upgraded` scenario calls after the release was swapped in: a module's import of a late feature of
 * slothlet's own is refused as it was, before any file of slothlet's loads, so the upgrade refusal is not module
 * code's to reach (#1756, #2111).
 */

/**
 * Import a late feature of slothlet's own, and answer what came back.
 * @returns {Promise<object>} What the import answered: the value, or the code it was refused with.
 */
export async function trySanitize() {
	try {
		const sanitize = await import("@cldmv/slothlet/sanitize");
		return { ok: true, keys: Object.keys(sanitize).length };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error?.message ?? error) };
	}
}
