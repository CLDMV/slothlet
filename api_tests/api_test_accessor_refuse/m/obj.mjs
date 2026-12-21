/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_accessor_refuse/m/obj.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T13:33:35-08:00 (1797888815)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** An exported object holding an accessor `ax` and accessors `p0` to `p39` over its own `x`. */
const obj = {
	x: 7,
	get ax() {
		return this.x;
	},
	set ax(value) {
		this.x = value;
	}
};
for (let i = 0; i < 40; i++) {
	Object.defineProperty(obj, `p${i}`, {
		get() {
			return this.x;
		},
		set(value) {
			this.x = value;
		},
		enumerable: true,
		configurable: true
	});
}
export default obj;
