/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1368_run_arg_write/api/user/user.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T16:13:25-08:00 (1798416805)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Adds to the object the data module keeps, through the module's own read of it.
 * @module api_test_1368_run_arg_write.user
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read the value an object of one of the fixture's kinds holds.
 * @param {string} name - The kind.
 * @param {object} o - The object.
 * @returns {number} The value.
 */
function valueOf(name, o) {
	if (name === "list") return o[0];
	if (name === "table") return o.get("x");
	if (name === "tags") return Math.max(...o);
	return o.x;
}

/**
 * The object of one of the fixture's kinds, as module code gets it: the class instance read off the tree, the others
 * from a call that returns them.
 * @param {string} name - The kind.
 * @returns {Promise<object>} The object.
 */
async function objectOf(name) {
	return name === "box" ? self.data.box : self.data.raw(name);
}

export async function read(name) {
	return valueOf(name, await objectOf(name));
}

export async function write(name, v) {
	const o = await objectOf(name);
	if (name === "list") o[0] = v;
	else if (name === "table") o.set("x", v);
	else if (name === "tags") o.add(v);
	else o.x = v;
}

/**
 * An object where module code finds it: an element of an api array, a value of an api `Map`, an entry of a `Map` the
 * module fills, the module's private object, the object the data module or the math module keeps.
 * @param {string} at - Where.
 * @returns {Promise<object>} The object.
 */
async function found(at) {
	if (at === "element") return (await self.data.raw("rows"))[0];
	if (at === "mapValue") return (await self.data.raw("mapped")).get("k");
	if (at === "entry") return (await self.data.raw("reqs")).get("k");
	if (at === "priv") return self.data.getPriv();
	return self.data.getKept();
}

export async function readAt(at) {
	return (await found(at)).x;
}

export async function writeAt(at, v) {
	(await found(at)).x = v;
}

export async function readDetached() {
	return (await self.math.getKept()).get("x");
}

export async function writeDetached(v) {
	(await self.math.getKept()).set("x", v);
}

export async function readKept() {
	return (await self.data.getKept()).x;
}

export async function writeKept(v) {
	(await self.data.getKept()).x = v;
}

export async function readPriv() {
	return (await self.data.getPriv()).x;
}

export async function writePriv(v) {
	(await self.data.getPriv()).x = v;
}

export async function handPriv() {
	await self.math.take(await self.data.getPriv());
}

export async function secret() {
	return self.data.cfg.secret;
}

export async function set(v) {
	(await self.data.getKept()).n = v;
}

export async function get() {
	return (await self.data.getKept()).n;
}

export async function change() {
	const k = await self.data.getKept();
	k.n = 5;
}

export async function same(v) {
	const k = await self.data.getKept();
	return k === v;
}

export async function readRow() {
	return self.data.rows[0].x;
}

export async function writeRow(v) {
	self.data.rows[0].x = v;
}

export function take(o, v) {
	o.x = v;
	return o.x;
}

export async function readFirst() {
	return (await self.data.first()).x;
}

export async function writeFirst(v) {
	(await self.data.first()).x = v;
}

/**
 * The value an object of any kind holds.
 * @param {object} o - The object.
 * @returns {number} The value.
 */
function held(o) {
	if (o instanceof Map) return o.get("x");
	if (o instanceof Set) return Math.max(...o);
	if (o instanceof Date) return o.getTime();
	if (ArrayBuffer.isView(o) || Array.isArray(o)) return o[0];
	return o.x;
}

export async function peekKept() {
	return held(await self.data.getKept());
}

/**
 * Write a value into an object of any kind.
 * @param {object} o - The object.
 * @param {number} v - The value.
 * @returns {void}
 */
function put(o, v) {
	if (o instanceof Map) o.set("x", v);
	else if (o instanceof Set) o.add(v);
	else if (o instanceof Date) o.setTime(v);
	else if (ArrayBuffer.isView(o) || Array.isArray(o)) o[0] = v;
	else o.x = v;
}

export async function pokeKept(v) {
	put(await self.data.getKept(), v);
}

/** A write through `self`, nothing passed in: of the tree's member, or of what a call returns. */
export async function selfWrite(name, viaCall) {
	const o = viaCall ? await self.data.raw(name) : self.data[name];
	put(o, 7);
	return held(o);
}
