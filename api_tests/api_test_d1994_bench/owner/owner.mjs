/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_d1994_bench/owner/owner.mjs
 *	@Date: 2026-12-22T09:00:00-08:00 (1797958800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T09:00:00-08:00 (1797958800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A 50-member object the bench serializes: numbers, a getter, a module's `Proxy` and a nested node.
 * @module api_test_d1994_bench/owner
 */

/** The object the bench serializes. */
const big = {};
for (let i = 0; i < 46; i++) big[`m${i}`] = i;
big.hidden = "H";
big.nested = { deep: { x: 1 } };
big.getter = {
	hidden: "H",
	get g() {
		return 1;
	}
};
big.modproxy = new Proxy(
	{ p: 1, secret() {} },
	{
		get(target, key, receiver) {
			return key === "secret" ? "SECRET" : Reflect.get(target, key, receiver);
		}
	}
);

export { big };
