/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_stored_node/api/klass/klass.mjs
 *	@Date: 2026-12-21T20:56:47-08:00 (1797915407)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T00:20:02-08:00 (1797409202)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting a class, whose prototype a run can store under a key of its own.
 */

/**
 * A class the api holds: its prototype is handed to a run as a view of it, not as a node.
 */
export class Klass {
	constructor() {
		this.tag = "fresh";
	}
}
