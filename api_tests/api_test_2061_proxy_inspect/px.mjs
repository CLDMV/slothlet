/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2061_proxy_inspect/px.mjs
 *	@Date: 2026-12-22T03:37:36-08:00 (1797939456)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:06-08:00 (1798824846)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const seen = [];

export const log = seen;

export default new Proxy(
	{ a: 1 },
	{
		get(t, k, r) {
			seen.push(`get:${String(k)}`);
			return Reflect.get(t, k, r);
		},
		has(t, k) {
			seen.push(`has:${String(k)}`);
			return Reflect.has(t, k);
		},
		ownKeys() {
			seen.push("ownKeys");
			return Reflect.ownKeys({ a: 1 });
		},
		getOwnPropertyDescriptor(t, k) {
			seen.push(`gopd:${String(k)}`);
			return Reflect.getOwnPropertyDescriptor(t, k);
		}
	}
);
