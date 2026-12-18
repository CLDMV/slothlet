/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1554_proxy_member_json/api/pd.mjs
 *	@Date: 2026-12-18T06:42:15-08:00 (1797604935)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T08:20:16-08:00 (1797610816)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The #1554 fixture: a module whose export holds Proxy members over module-private targets, and controls the
 * tests call to re-add a member on a target from the module's side, to count the deletes the module's own
 * Proxy has seen, and to peek whether a target still holds a member (outside the api).
 */
let t = { a: 1, o: { k: 1 } };
let d = { x: 1 };
let f = { ____filePath: { v: 1 } };
let dTraps = 0;

export default {
	deep: {
		l2: new Proxy(t, {}),
		l2d: new Proxy(d, {
			deleteProperty(target, key) {
				dTraps++;
				return Reflect.deleteProperty(target, key);
			}
		}),
		l2f: new Proxy(f, {})
	},
	ctl: {
		readd(k, v) {
			t[k] = v;
		},
		traps() {
			return dTraps;
		},
		held() {
			return Object.hasOwn(f, "____filePath");
		}
	}
};
