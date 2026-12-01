/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand/owner/owner.mjs
 *	@Date: 2026-11-30T21:16:09-08:00 (1796102169)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:26-08:00 (1796103206)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The owner: one value of every covered built-in kind, by name, plus calls that reset and read them in
 * place (its own objects, so these run as the owner) and hand them to a caller.
 * @module api_tests/api_test_builtin_brand/owner/owner
 */

import { MAKE, RAW_MARK, resetInPlace, shape } from "../lib/brand-rows.mjs";

export const map = MAKE.map();
export const registry = MAKE.registry();
export const set = MAKE.set();
export const weakMap = MAKE.weakMap();
export const weakSet = MAKE.weakSet();
export const weakRef = MAKE.weakRef();
export const date = MAKE.date();
export const ab = MAKE.ab();
export const sab = MAKE.sab();
export const u8 = MAKE.u8();
export const dv = MAKE.dv();
export const re = MAKE.re();
export const bool = MAKE.bool();
export const num = MAKE.num();
export const str = MAKE.str();
export const sym = MAKE.sym();
export const big = MAKE.big();
export const err = MAKE.err();
export const i32 = MAKE.i32();

const VALUES = { map, registry, set, weakMap, weakSet, weakRef, date, ab, sab, u8, dv, re, bool, num, str, sym, big, err, i32 };
/** Every value again, as members of a frozen object: a reader reaches them through stand-ins a closed object holds. */
export const frozen = Object.freeze({ ...VALUES });

/**
 * Mark a raw object of the owner's, so a function that receives it can tell.
 * @param {object} value - The object.
 * @returns {object} The object.
 */
function mark(value) {
	Object.defineProperty(value, RAW_MARK, { value: true });
	return value;
}
for (const value of [...Object.values(VALUES), u8.buffer, dv.buffer, i32.buffer]) mark(value);

/**
 * Put one value back into its starting state.
 * @param {string} kind - The kind.
 * @returns {boolean} Done.
 */
export function reset(kind) {
	resetInPlace(kind, VALUES[kind]);
	return true;
}

/**
 * The state of one value, read by the owner on its own object.
 * @param {string} kind - The kind.
 * @returns {*} Plain data.
 */
export function state(kind) {
	return shape(VALUES[kind]);
}

/**
 * Hand one value to the caller.
 * @param {string} kind - The kind.
 * @returns {object} The value.
 */
export function hand(kind) {
	return VALUES[kind];
}

/**
 * A fresh value of one kind each call, kept so the owner can tell it later.
 * @param {string} kind - The kind.
 * @returns {object} The value.
 */
export function fresh(kind) {
	return mark(MAKE[kind]());
}

/**
 * The constructors, handed to a caller.
 * @returns {object} Global constructors and one read off a value.
 */
export function constructors() {
	return { Uint8Array, DataView, Date, fromValue: u8.constructor };
}

/**
 * The owner writes one byte of its own buffer-like value.
 * @param {string} kind - `"ab"`, `"sab"` or `"u8"`.
 * @param {number} index - The byte.
 * @param {number} byte - The value.
 * @returns {boolean} Done.
 */
export function poke(kind, index, byte) {
	const value = VALUES[kind];
	(ArrayBuffer.isView(value) ? value : new Uint8Array(value))[index] = byte;
	return true;
}
