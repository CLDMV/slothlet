/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_foreign/api/alpha/alpha.mjs
 *	@Date: 2026-12-09T07:24:33-08:00 (1796829873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T08:24:50-08:00 (1796833490)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module whose closures the host runs and whose own calls read through `self` and through a handed api.
 * @module api_test_unloaded_reference_foreign.alpha
 */
import { self } from "@cldmv/slothlet/runtime";

const KEY = "__foreignRows_alpha";

/**
 * Read a dotted path off a value.
 * @param {*} value - The start.
 * @param {string} path - Dotted path.
 * @returns {*} The member.
 */
const walk = (value, path) => {
	let v = value;
	for (const key of path.split(".")) v = v[key];
	return v;
};

/**
 * What a closure does with the reference it holds.
 * @type {Record<string, function(*, ...*): *>}
 */
const OPS = {
	call: (ref) => ref(),
	read: (ref) => ref.setting,
	await: async (ref) => await ref,
	then: (ref) => Promise.resolve().then(() => ref),
	plus: (ref) => ref + 0,
	string: (ref) => String(ref),
	get: (ref) => ref.get,
	at: (ref, path) => walk(ref, path),
	atawait: async (ref, path) => await walk(ref, path),
	attypeof: (ref, path) => typeof walk(ref, path),
	atthen: (ref, path) => Promise.resolve().then(() => walk(ref, path)),
	atplus: (ref, path) => walk(ref, path) + 0,
	atcall: (ref, path) => walk(ref, path)(),
	atbox: (ref, path) => ({ v: walk(ref, path) }),
	cmp: (ref, path, other) => walk(ref, path) === other,
	cmptwice: (ref, path) => walk(ref, path) === walk(ref, path),
	atkeys: (ref, path) => Object.keys(walk(ref, path)),
	reflectat: (ref, path, key) => Promise.resolve(key).then(Reflect.get.bind(null, walk(ref, path))),
	applyat: (ref, path) => Promise.resolve().then(Reflect.apply.bind(null, walk(ref, path), null, []))
};

/**
 * A closure that runs `op` on `ref`; whoever runs it, this module's code is running.
 * @param {string} op - The operation.
 * @param {*} ref - The reference.
 * @param {...*} rest - More arguments.
 * @returns {Function} The closure.
 */
export const make =
	(op, ref, ...rest) =>
	() =>
		OPS[op](ref, ...rest);

/**
 * Leave a closure on a global for the host to run.
 * @param {string} op - The operation.
 * @param {*} ref - The reference.
 * @param {...*} rest - More arguments.
 * @returns {string} "ok".
 */
export const stash = (op, ref, ...rest) => {
	globalThis[KEY] = () => OPS[op](ref, ...rest);
	return "ok";
};

/**
 * Run `op` on `ref` inside this module's own call.
 * @param {string} op - The operation.
 * @param {*} ref - The reference.
 * @param {...*} rest - More arguments.
 * @returns {Promise<*>} The result.
 */
export const own = async (op, ref, ...rest) => await OPS[op](ref, ...rest);

/**
 * Await a path read through `self` inside this module's own call.
 * @param {string} path - Dotted path.
 * @returns {Promise<*>} The value.
 */
export const selfread = async (path) => {
	let v = self;
	for (const key of path.split(".")) v = v[key];
	return await v;
};

/**
 * Await a path read through a handed api inside this module's own call.
 * @param {object} api - The host's api.
 * @param {string} path - Dotted path.
 * @returns {Promise<*>} The value.
 */
export const rootread = async (api, path) => {
	let v = api;
	for (const key of path.split(".")) v = v[key];
	return await v;
};

/**
 * Return a path read through a handed api, without awaiting it.
 * @param {object} api - The host's api.
 * @param {string} path - Dotted path.
 * @returns {*} The member.
 */
export const top = (api, path) => {
	let v = api;
	for (const key of path.split(".")) v = v[key];
	return v;
};

/**
 * Return a path read through `self`, in an object.
 * @param {string} path - Dotted path.
 * @returns {{ref: *}} The reference in an object.
 */
export const hold = (path) => {
	let v = self;
	for (const key of path.split(".")) v = v[key];
	return { ref: v };
};

/**
 * Hand a reference to another module's generic helper and return what it gives back.
 * @param {*} ref - The reference.
 * @returns {Promise<*>} The result.
 */
export const hand = async (ref) => await self.beta.whatever(ref);

/**
 * A listing of the handed api's own values, the entry at `index`.
 * @param {object} api - The host's api.
 * @param {"values"|"entries"|"spread"} how - The listing.
 * @param {string} name - The member.
 * @returns {*} The member as listed.
 */
export const listed = (api, how, name) => {
	if (how === "values") return Object.values(api)[Object.keys(api).indexOf(name)];
	if (how === "entries") return Object.entries(api).find(([key]) => key === name)?.[1];
	return { ...api }[name];
};

/**
 * A closure over a path this module reads through `self` now.
 * @param {string} op - The operation.
 * @param {string} path - Dotted path read through `self`.
 * @returns {Function} The closure.
 */
export const selfmake = (op, path) => {
	const ref = walk(self, path);
	return () => OPS[op](ref);
};

/**
 * Hand a path this module reads through `self` to another module's generic helper.
 * @param {string} path - Dotted path read through `self`.
 * @returns {Promise<*>} The result.
 */
export const handself = async (path) => await self.beta.whatever(walk(self, path));

/**
 * The value of a root member's descriptor on a handed api.
 * @param {object} api - The host's api.
 * @param {string} name - The member.
 * @returns {*} The descriptor's value.
 */
export const descof = (api, name) => Object.getOwnPropertyDescriptor(api, name).value;
