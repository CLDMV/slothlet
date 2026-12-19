/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1554_proxy_member_json/api/pd.mjs
 *	@Date: 2026-12-18T06:42:15-08:00 (1797604935)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T18:42:37-08:00 (1797648157)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The #1554 fixture: a module whose export holds Proxy members over module-private targets — one whose delete trap
 * counts and answers as the target answers, one that refuses every delete, one whose has trap hides a member and
 * counts the asks — and controls the tests call to re-add a member on a target from the module's side, to count the
 * deletes the module's own Proxy has seen, to count the has asks it has seen, and to peek whether a target still
 * holds a member (outside the api).
 */
let t = { a: 1, o: { k: 1 } };
let d = { x: 1 };
let f = { ____filePath: { v: 1 } };
let r = { x: 1 };
let h = { vis: 1 };
let dTraps = 0;
let hHas = 0;

export default {
	deep: {
		l2: new Proxy(t, {}),
		l2d: new Proxy(d, {
			deleteProperty(target, key) {
				dTraps++;
				return Reflect.deleteProperty(target, key);
			}
		}),
		l2f: new Proxy(f, {}),
		l2r: new Proxy(r, {
			deleteProperty() {
				return false;
			}
		}),
		l2h: new Proxy(h, {
			has(target, key) {
				hHas++;
				return key === "vis" ? false : Reflect.has(target, key);
			},
			deleteProperty(target, key) {
				return Reflect.deleteProperty(target, key);
			}
		})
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
		},
		heldVis() {
			return Object.hasOwn(h, "vis");
		},
		hasCount() {
			return hHas;
		}
	}
};
