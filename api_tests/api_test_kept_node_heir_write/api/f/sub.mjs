/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_kept_node_heir_write/api/f/sub.mjs
 *	@Date: 2026-12-12T01:30:00-08:00 (1797067800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T01:30:00-08:00 (1797067800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object a module keeps a reference to, with a data member and a setter.
 * @module api_test_kept_node_heir_write/f/sub
 */

// Marks that the file has loaded: the rows read it right before each write.
globalThis.__keptNodeLoaded = true;

export default {
	v: 1,
	set sn(value) {
		this.sv = value;
	},
	set [Symbol.for("slothlet.test.kept.sym")](value) {
		this.sv = value;
	}
};
