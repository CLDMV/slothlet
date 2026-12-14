/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/json-walk-reads.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A count of the members the JSON walk of a run's view has read through that view, for tests to compare before
 * and after a serialization: a node the run changed nothing at or below answers from the node's own serializer and reads none.
 * Internal: not reachable from any export of the package.
 * @module @cldmv/slothlet/helpers/json-walk-reads
 * @internal
 */

let reads = 0;

/**
 * Count one member read by the walk.
 * @returns {void}
 * @internal
 */
export function ____noteJsonWalkRead() {
	reads++;
}

/**
 * The members the walk has read since slothlet loaded.
 * @returns {number} The count.
 * @internal
 * @example
 * const before = ____jsonWalkReads();
 * JSON.stringify(node);
 * ____jsonWalkReads() - before; // the members read through the run's view
 */
export function ____jsonWalkReads() {
	return reads;
}
