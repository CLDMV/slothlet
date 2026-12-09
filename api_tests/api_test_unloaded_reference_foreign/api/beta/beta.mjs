/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_foreign/api/beta/beta.mjs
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
 * A module no rule restricts; it awaits, takes and reads what it is handed.
 * @module api_test_unloaded_reference_foreign.beta
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Await what is handed.
 * @param {*} x - Anything.
 * @returns {Promise<*>} The awaited value.
 */
export const whatever = async (x) => await x;

/**
 * Read a path off a reference and return it without awaiting.
 * @param {*} ref - The reference.
 * @param {...string} path - Member names.
 * @returns {*} The member.
 */
export const take = (ref, ...path) => {
	let v = ref;
	for (const key of path) v = v[key];
	return v;
};

/**
 * Read a path off a reference and await it.
 * @param {*} ref - The reference.
 * @param {...string} path - Member names.
 * @returns {Promise<*>} The value.
 */
export const read = async (ref, ...path) => {
	let v = ref;
	for (const key of path) v = v[key];
	return await v;
};

/**
 * Take a path off a reference and hold it for a later call of this module.
 * @param {*} ref - The reference.
 * @param {...string} path - Member names.
 * @returns {Function} The closure that awaits it.
 */
export const later = (ref, ...path) => {
	let v = ref;
	for (const key of path) v = v[key];
	return async () => await v;
};

/**
 * Call a function.
 * @param {Function} fn - The function.
 * @returns {Promise<*>} The result.
 */
export const use = async (fn) => await fn();

/**
 * Call a function found at a path off a reference.
 * @param {*} ref - The reference.
 * @param {...string} path - Member names.
 * @returns {Promise<*>} The result.
 */
export const call = async (ref, ...path) => {
	let v = ref;
	for (const key of path) v = v[key];
	return await v();
};

/**
 * Take a path off a reference and hold it in an object, so the result of this call is not awaited into a value.
 * @param {*} ref - The reference.
 * @param {...string} path - Member names.
 * @returns {{v: *}} The member in an object.
 */
export const box = (ref, ...path) => {
	let v = ref;
	for (const key of path) v = v[key];
	return { v };
};

/**
 * Take a function off a reference now and hand back a closure that calls it later.
 * @param {*} ref - The reference.
 * @param {...string} path - Member names.
 * @returns {Function} The closure.
 */
export const laterCall = (ref, ...path) => {
	let v = ref;
	for (const key of path) v = v[key];
	return async () => await v();
};

/**
 * The node report of a reference, as this module reads it.
 * @param {*} x - The reference.
 * @returns {string} The type and the path.
 */
export const nodeOf = (x) => {
	const report = self.slothlet.node(x);
	return JSON.stringify({ type: report.type, path: report.path });
};

/**
 * The metadata of a reference, as this module reads it.
 * @param {*} x - The reference.
 * @returns {string} The metadata.
 */
export const metaOf = (x) => JSON.stringify(self.slothlet.metadata.get(x));
