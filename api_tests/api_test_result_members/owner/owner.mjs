/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_result_members/owner/owner.mjs
 *	@Date: 2026-12-25T23:27:51-08:00 (1798270071)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:21-08:00 (1798825161)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const both = [{ v: "a" }, { v: "b" }];
class Inner {
	list = both;
	deep = [[{ v: "d" }]];
}
class Holder {
	pub = 1;
	items = [{ v: "a" }, { v: "b" }];
	grid = [[1, { v: "g" }], [2]];
	inner = new Inner();
	map = new Map([["m", [{ v: "m" }]]]);
	set = new Set([[{ v: "s" }]]);
}
export const instance = new Holder();
class Two {
	list = both;
	inner = { list: both };
}
export const two = new Two();
export const plain = { list: [{ v: "a" }, { v: "b" }], o: { grid: [[{ v: "g" }]] }, m: new Map([["m", [{ v: "m" }]]]), s: new Set([[1]]) };
export const array = [{ v: "a" }, [2, [{ v: "n" }]], new Inner()];
export const url = { u: new URL("http://example.com/x"), pub: 1 };
export const held = { a: 1, hidden: "H", list: ["a", "S"], o: { x: 1 } };
export const result = { toJSON: () => held };
export const tail = { toJSON: () => ({ list: ["a", "S"] }) };
export const getter = {
	pub: 1,
	get g() {
		return "G";
	}
};
export function own() {
	return "own";
}
export const awaited = { toJSON: () => ({ prom: Promise.resolve(7), run: own }) };
export const proxied = { a: 1, p: new Proxy({ b: 2 }, {}) };
export const made = {
	toJSON: () => ({
		pub: 1,
		get g() {
			return "G";
		}
	})
};
