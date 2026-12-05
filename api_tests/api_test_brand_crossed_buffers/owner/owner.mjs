/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_crossed_buffers/owner/owner.mjs
 *	@Date: 2026-12-01T08:13:51-08:00 (1796141631)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:26:50-08:00 (1796142410)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that hands its own buffer and typed array to whoever calls it, and reports what they hold
 * now.
 * @module api_test_brand_crossed_buffers.owner
 */
import { taggedBuffer, taggedInts } from "../lib/steps.mjs";

let lastBuffer = null;
let lastInts = null;

/**
 * A fresh buffer of the owner's.
 * @returns {ArrayBuffer} The buffer.
 */
export function buffer() {
	lastBuffer = taggedBuffer();
	return lastBuffer;
}

/**
 * A fresh typed array of the owner's.
 * @returns {Int32Array} The array.
 */
export function ints() {
	lastInts = taggedInts();
	return lastInts;
}

/** A class of the owner's own extending `Date`. */
class When extends Date {}

/**
 * A fresh instance of the owner's own `Date` subclass, at 5 ms, with a member of its own.
 * @returns {Date} The instance.
 */
export function when() {
	const d = new When(5);
	d.tag = "x";
	return d;
}

/** A class of the owner's own extending `SharedArrayBuffer`. */
class Pool extends SharedArrayBuffer {}

/**
 * A fresh instance of the owner's own `SharedArrayBuffer` subclass, of eight bytes.
 * @returns {SharedArrayBuffer} The instance.
 */
export function pool() {
	return new Pool(8);
}

/**
 * The first byte of the last buffer handed out and the second element of the last typed array, as the owner holds them.
 * @returns {Array<number|null>} The two.
 */
export function peek() {
	return [lastBuffer === null ? null : new Uint8Array(lastBuffer)[0], lastInts === null ? null : lastInts[1]];
}
