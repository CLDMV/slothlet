/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk/api/data/data.mjs
 *	@Date: 2026-12-14T00:00:00-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-0800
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
