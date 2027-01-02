/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/gated.mjs
 *	@Date: 2026-12-22T04:35:00-08:00 (1797942900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T17:37:36-08:00 (1798249056)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Cyclic exports whose `secret` member the rules deny a caller module: serializing one for that
 * caller rebuilds it with the denied member left out, and the member must stay out of what the cycle point
 * holds too (#2050). Each shape carries `open`, which the caller may read, beside `secret`.
 * @module api_test_2050_json_cycle.api.gated
 */
export const cyc = { open: "ok", secret: "S3CR3T" };
cyc.self = cyc;

const peer = { open: "ok", secret: "S3CR3T" };
const ring = { open: "ok", secret: "S3CR3T" };
peer.peer = ring;
ring.peer = peer;
export const ring0 = peer;

export const deep = { open: "ok", secret: "S3CR3T" };
deep.a = { b: { root: deep } };

/**
 * One object held at two keys of what the export's own `toJSON` gives: the rules deny `hidden` at `b` only.
 */
export const tj = {
	toJSON() {
		const held = { open: "ok", hidden: "H" };
		return { a: held, b: held };
	}
};

/**
 * The same, held by what a getter returns.
 */
export const gsh = {
	get g() {
		const held = { open: "ok", hidden: "H" };
		return { a: held, b: held };
	}
};

/**
 * A function member beside an array, which makes the serialization copy the export for a gated reader.
 */
export const withFn = {
	open: "ok",
	secret: "S3CR3T",
	list: [1],
	fn() {
		return 1;
	}
};

class Kept {
	#value = "kept";
	read() {
		return this.#value;
	}
}

/**
 * A member nothing is denied under, holding a private field, beside an array.
 */
export const kept = { list: [1], box: new Kept() };
