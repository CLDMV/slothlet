/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_accessor_refuse/m/inst.mjs
 *	@Date: 2026-12-21T13:51:42-08:00 (1797889902)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T11:42:06-08:00 (1797968526)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** An exported class instance holding an accessor `ax` of its own over its own `x`. */
class Holder {
	constructor() {
		this.x = 7;
		Object.defineProperty(this, "ax", {
			get() {
				return this.x;
			},
			set(value) {
				this.x = value;
			},
			enumerable: true,
			configurable: true
		});
		for (let i = 0; i < 40; i++) {
			Object.defineProperty(this, `p${i}`, {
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
	}
}
export default new Holder();
