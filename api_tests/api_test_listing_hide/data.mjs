/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_listing_hide/data.mjs
 *	@Date: 2026-12-26T10:14:47-08:00 (1798308887)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:42-08:00 (1798825062)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One member of every data kind, so a deny-each run pins which kinds hide from enumeration (`Object.keys`, `JSON.stringify`) and which keep listing (#2454).
 * @module api_test_listing_hide/data
 */

export const plain = { a: 1, b: 2, secret: "plain-secret" };
export const arr = [1, 2, 3];
export const map = new Map([
	["k", "v"],
	["secret", "map-secret"]
]);
export const set = new Set([1, 2, 3]);
export const wmap = new WeakMap();
export const wset = new WeakSet();
export const date = new Date(0);
export const re = /abc/gu;
export const u8 = new Uint8Array([9, 8, 7]);
export const fn = () => "fn-result";

class Box {
	constructor() {
		this.v = "box";
	}
}
export const inst = new Box();
export const nested = {
	plain: { x: 1 },
	arr: [4, 5],
	open: "visible",
	secret: "nested-secret",
	map: new Map([["k", 1]]),
	set: new Set([1]),
	date: new Date(0),
	u8: new Uint8Array([1])
};
