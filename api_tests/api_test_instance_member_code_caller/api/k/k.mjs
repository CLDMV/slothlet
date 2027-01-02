/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_code_caller/api/k/k.mjs
 *	@Date: 2026-12-28T05:02:24-08:00 (1798462944)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:02:24-08:00 (1798462944)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A class instance holding what sits below its own members: an object a getter returns, classes, a getter on a data
 * object, a `Proxy` over an object and an array.
 * @module api_test_instance_member_code_caller.api.k.k
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The class of the default instance.
 */
class K {
	constructor() {
		this.data = {
			get dg() {
				return self.hop?.who?.();
			}
		};
		this.po = new Proxy(
			{
				f() {
					return self.hop.who();
				}
			},
			{}
		);
		this.Made = class {
			constructor() {
				this.at = self.hop.who();
			}
		};
		this.Held = class {
			m() {
				return self.hop.who();
			}
			static stat() {
				return self.hop.who();
			}
		};
	}
	get gf() {
		return {
			f() {
				return self.hop.who();
			}
		};
	}
}

export default new K();
