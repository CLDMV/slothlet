/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/json-walk-reads.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:04:52-08:00 (1797818692)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A count of the members the JSON walk of a run's view has answered for, for tests to compare before and
 * after a serialization: a node the run changed nothing at answers from the node's own serializer and reads none, and
 * one it wrote at is answered once per member. Internal: not reachable from any export of the package.
 * @module @cldmv/slothlet/helpers/json-walk-reads
 * @internal
 */

import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
let reads = 0;

/**
 * Count one member the walk answers for.
 * @returns {void}
 * @internal
 */
export function ____noteJsonWalkRead() {
	reads++;
}

/**
 * The members the walk has answered for since slothlet loaded.
 * @returns {number} The count.
 * @internal
 * @example
 * const before = ____jsonWalkReads();
 * JSON.stringify(node);
 * ____jsonWalkReads() - before; // the members the walk answered for
 */
export function ____jsonWalkReads() {
	return reads;
}
