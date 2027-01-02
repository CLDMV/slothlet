/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/gated.mjs
 *	@Date: 2026-12-22T04:35:00-08:00 (1797942900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:01-08:00 (1798824841)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Cyclic exports whose `secret` member the rules deny a caller module: serializing one for that
 * caller rebuilds it with the denied member left out, and the member must stay out of what the cycle point
 * holds too (#2050). Each shape carries `open`, which the caller may read, beside `secret`.
 * @module api_test_2050_json_cycle.api.gated
 */
import { Loop, Money } from "../lib/classes.mjs";

export const cyc = { open: "ok", secret: "S3CR3T" };
cyc.self = cyc;

const peer = { open: "ok", secret: "S3CR3T" };
const ring = { open: "ok", secret: "S3CR3T" };
peer.peer = ring;
ring.peer = peer;
export const ring0 = peer;

export const deep = { open: "ok", secret: "S3CR3T" };
deep.a = { b: { root: deep } };

export const fnHold = { open: "ok", secret: "S3CR3T" };
fnHold.fn = function hold() {
	return "fn";
};
fnHold.fn.owner = fnHold;

/** One object at two keys of what the export's own `toJSON` gives: the rules deny `hidden` at `b` only. */
export const tj = {
	toJSON() {
		const held = { open: "ok", hidden: "H" };
		return { a: held, b: held };
	}
};

/** The same, held by what a getter returns. */
export const get = {
	get g() {
		const held = { open: "ok", hidden: "H" };
		return { a: held, b: held };
	}
};

/** A private-field instance beside a member the rules deny. */
export const plainmoney = { hidden: "H", total: new Money(8) };

/** A private-field instance in a getter's answer, beside an array, with nothing denied. */
export const cleanmoney = {
	list: [1, 2],
	get total() {
		return { m: new Money(7) };
	}
};

/** An instance that refers to itself and has nothing denied, beside a member the rules deny. */
export const loopbox = { hidden: "H", box: new Loop() };

/** A reference back to the export that comes before the member the rules deny. */
export const late = { open: "ok" };
late.b = { back: late };
late.hidden = "H";
