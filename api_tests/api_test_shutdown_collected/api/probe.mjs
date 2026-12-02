/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected/api/probe.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:00:00-08:00 (1796198400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf that starts a dynamic `import()` of the file it is handed, so a probe can check what a load a
 * leaf started keeps of the instance after shutdown (#1138, review 12 finding A).
 * @module api_test_shutdown_collected.probe
 */

/**
 * Loads the file the URL names and answers its `v` export.
 * @param {string} url - The file to import.
 * @returns {Promise<string>} The file's `v` export.
 */
export async function imp(url) {
	const m = await import(url);
	return m.v;
}
