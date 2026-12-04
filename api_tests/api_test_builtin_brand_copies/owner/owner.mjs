/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_copies/owner/owner.mjs
 *	@Date: 2026-11-30T21:15:03-08:00 (1796102103)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:27-08:00 (1796103207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Owner module of the copies fixture: built-in data a reader reads through `self`.
 * @module api_test_builtin_brand_copies/owner/owner
 */

/** A map with one entry. */
export const map = new Map([["a", 1]]);

/** Four bytes. */
export const bytes = new Uint8Array([1, 2, 3, 4]);

/** The epoch. */
export const date = new Date(0);

/**
 * What the owner's own objects hold.
 * @returns {{a: number, size: number, b0: number, t: number}} The owner's view of its data.
 */
export function peek() {
	return { a: map.get("a"), size: map.size, b0: bytes[0], t: date.getTime() };
}

/**
 * Hand the map to the caller.
 * @returns {Map} The map.
 */
export function hand() {
	return map;
}

/**
 * Read a key of a map the caller passes, with the language's own `Map.prototype.get`.
 * @param {Map} given - The map.
 * @param {*} key - The key.
 * @returns {*} The value.
 */
export function getFrom(given, key) {
	return Map.prototype.get.call(given, key);
}
