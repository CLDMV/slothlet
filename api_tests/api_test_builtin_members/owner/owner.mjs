/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_members/owner/owner.mjs
 *	@Date: 2026-11-30T12:09:56-08:00 (1796069396)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T12:55:33-08:00 (1796072133)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export const store = new Map([["a", 1]]);
export const bytes = new Uint8Array([1, 2, 3, 4]);
export const boxes = new Map([["b", { n: 1 }]]);
class Cache extends Map {
	label() {
		return "cache";
	}
}
const cache = new Cache([["a", 1]]);
export function isStore(value) {
	return value === store || value === cache;
}
export function isBytes(value) {
	return value === bytes || value === bytes.buffer;
}
export function peek() {
	return [store.get("a"), bytes[0]];
}
export function peekBox() {
	return boxes.get("b").n;
}
export function give() {
	return store;
}
export function giveCache() {
	return cache;
}
