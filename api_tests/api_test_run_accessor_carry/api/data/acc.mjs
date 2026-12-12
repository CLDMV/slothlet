/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_accessor_carry/api/data/acc.mjs
 *	@Date: 2026-12-12T10:50:42-08:00 (1797101442)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:50:42-08:00 (1797101442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's object that carries its own accessors (#1345).
 * @module api_tests/api_test_run_accessor_carry/api/data/acc
 */

const acc = { x: 1 };

Object.defineProperty(acc, "gx", {
	get() {
		return this.x + 1;
	},
	enumerable: true,
	configurable: true
});
Object.defineProperty(acc, "sx", {
	set(v) {
		this.x = v;
	},
	enumerable: true,
	configurable: true
});

export default acc;
