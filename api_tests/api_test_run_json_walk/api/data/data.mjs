/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk/api/data/data.mjs
 *	@Date: 2026-12-13T20:11:54-08:00 (1797221514)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T05:06:45-08:00 (1797772005)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A class whose instances serialize through the prototype's own `toJSON`. */
class Box {
	v = 1;
	toJSON() {
		return { box: 1 };
	}
}

/** The object the rows write and serialize. */
export const obj = { x: 7, deep: { a: 1 }, secret: "s" };

/** An object holding a class instance with a prototype `toJSON`. */
export const mix = { n: 1, i: new Box() };

/** An object of a thousand members. */
export const big = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`k${index}`, index]));

/** An object no row's write touches. */
export const other = { o: 1 };

/** A node two readers write and serialize, one of them denied one of its members. */
export const shared = { x: 7, secret: "s" };

/** A node holding a Proxy whose only key exists in its traps alone. */
export const trapped = {
	p: new Proxy(
		{},
		{
			ownKeys: () => ["g"],
			getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
			get: () => 5
		}
	)
};

/** A node with an own `__proto__` key, as JSON.parse makes one. */
export const proto = JSON.parse('{"__proto__":{"x":1},"a":1}');
