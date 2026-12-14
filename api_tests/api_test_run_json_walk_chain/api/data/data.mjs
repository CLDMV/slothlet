/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk_chain/api/data/data.mjs
 *	@Date: 2026-12-14T00:00:00-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-0800
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object nested deeper than most data is.
 * @module api_test_run_json_walk_chain/api/data/data
 */

/** An object no row's write touches. */
export const other = { o: 1 };

/**
 * An object `CHAIN_DEPTH` levels deep; the rows build the plain twin to the same depth. A data object deeper than the loader's
 * recursion allows crashes the process (#1513): 200 levels load in a test worker, 1000 do not.
 */
export const chain = (() => {
	let node = { end: 1 };
	for (let level = 0; level < Number(process.env.CHAIN_DEPTH ?? 500); level++) node = { n: node };
	return node;
})();
