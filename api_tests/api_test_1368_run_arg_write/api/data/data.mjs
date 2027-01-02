/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1368_run_arg_write/api/data/data.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:01-08:00 (1798824781)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Stores the object the host passed in, and hands it back.
 * @module api_test_1368_run_arg_write.data
 */

import { self } from "@cldmv/slothlet/runtime";

export const x = 2;

/** A class whose instance is one of the api's values. */
class Box {
	x = 2;
}

export const cfg = { x: 2, secret: "s3" };
export const list = [2];
export const table = new Map([["x", 2]]);
export const tags = new Set([2]);
export const box = new Box();
export const when = new Date(2);
export const bytes = new Uint8Array([2]);
export const rows = [{ x: 2 }];
export const mapped = new Map([["k", { x: 2 }]]);
export const reqs = new Map();

let priv = { x: 2 };
let kept;

export function keep(v) {
	kept = v;
}

export function getKept() {
	return kept;
}

export function readN() {
	return kept.n;
}

/** A new array holding the very objects the api's own array holds. */
export function pick() {
	return rows.slice();
}

/** A new array holding the very object of one kind, which no call has returned by itself. */
export function held(name) {
	return [raw(name)];
}

export function first() {
	return rows[0];
}

export function raw(name) {
	return { cfg, list, table, tags, when, bytes, box, rows, mapped, reqs }[name];
}

// The class instance is handed on by its own module: the instance itself, not what a call returns it as.
export function handBox() {
	return self.math.take(box);
}

export function keepBox() {
	return self.data.keep(box);
}

export function getPriv() {
	return priv;
}

export async function getPrivAsync() {
	return priv;
}

export function give() {
	return self.math.take(priv);
}

export function giveKeep() {
	return self.data.keep({ x: 2 });
}

export function put(v) {
	reqs.set("k", v);
}

export function setX(v) {
	self.data.x = v;
}

export function getX() {
	return self.data.x;
}
