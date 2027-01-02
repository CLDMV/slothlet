/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2061_proxy_inspect/pxhook.mjs
 *	@Date: 2026-12-22T19:28:18-08:00 (1797996498)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T19:38:40-08:00 (1797997120)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";

const seen = [];

export const log = seen;

export default new Proxy(
	{
		a: 1,
		[util.inspect.custom]() {
			seen.push("hook");
			return "HOOKED";
		}
	},
	{
		get(t, k, r) {
			seen.push(`get:${String(k)}`);
			return Reflect.get(t, k, r);
		},
		has(t, k) {
			seen.push(`has:${String(k)}`);
			return Reflect.has(t, k);
		},
		ownKeys(t) {
			seen.push("ownKeys");
			return Reflect.ownKeys(t);
		},
		getOwnPropertyDescriptor(t, k) {
			seen.push(`gopd:${String(k)}`);
			return Reflect.getOwnPropertyDescriptor(t, k);
		},
		getPrototypeOf(t) {
			seen.push("getPrototypeOf");
			return Reflect.getPrototypeOf(t);
		}
	}
);
