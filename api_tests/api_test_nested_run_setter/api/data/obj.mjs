/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_nested_run_setter/api/data/obj.mjs
 *	@Date: 2026-12-12T00:10:00-08:00 (1797063000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:10:00-08:00 (1797063000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object with a value and accessors over it, by string and by symbol key.
 * @module api_test_nested_run_setter/data/obj
 */

const S = Symbol.for("receiver.x");
const obj = {
	x: 7,
	get gx() {
		return this.x;
	},
	set sx(v) {
		this.x = v;
	},
	get [S]() {
		return this.x;
	},
	set [S](v) {
		this.x = v;
	}
};
export default obj;
