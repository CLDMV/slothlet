/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_accessor_refuse/m/probe.mjs
 *	@Date: 2026-12-21T13:51:42-08:00 (1797889902)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T11:42:06-08:00 (1797968526)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The owning module's steps on its own nodes, through `self`.
 */
import { self } from "@cldmv/slothlet/runtime";
import { make, specOf, keyOf, shape, looseShape, after, handedOut, again, DATA_DESCRIPTORS } from "../lib/steps.mjs";

/**
 * Define a member as the owning module.
 * @param {string} nodeName - The node of `self.m`.
 * @param {string} key - The member's name (`@@` for a symbol).
 * @param {string} spec - The definition's name.
 * @param {string} how - The route.
 * @returns {*} The route's answer.
 */
export function define(nodeName, key, spec, how) {
	return make(self.m[nodeName], keyOf(key), specOf(spec), how);
}

/**
 * Describe a member as the owning module holds it.
 * @param {string} nodeName - The node of `self.m`.
 * @param {string} key - The member.
 * @returns {object|null} The description, functions by kind.
 */
export function described(nodeName, key) {
	return looseShape(self.m[nodeName], keyOf(key));
}

/**
 * The same, with the supplied functions told apart by identity (the module defined them with its own copy).
 * @param {string} nodeName - The node.
 * @param {string} key - The member.
 * @returns {object|null} The description.
 */
export function identified(nodeName, key) {
	return shape(self.m[nodeName], keyOf(key));
}

/**
 * What the node does with the member after a definition.
 * @param {string} nodeName - The node.
 * @param {string} key - The member.
 * @returns {object} Each step's answer.
 */
export function afterward(nodeName, key) {
	return after(self.m[nodeName], keyOf(key));
}

/**
 * Hand out the member's description to the caller's own steps.
 * @param {string} nodeName - The node.
 * @param {string} key - The member.
 * @returns {object} What was got and what each half answered.
 */
export function handed(nodeName, key) {
	return handedOut(self.m[nodeName], keyOf(key));
}

/**
 * Define a member with one of the value or `writable` definitions.
 * @param {string} nodeName - The node.
 * @param {string} key - The member.
 * @param {number} index - The definition's place in the list.
 * @returns {*} The route's answer.
 */
export function defineData(nodeName, key, index) {
	return make(self.m[nodeName], keyOf(key), { ...DATA_DESCRIPTORS[index] }, "defineProperty");
}

/**
 * Define a member again from what the node describes it as holding.
 * @param {string} nodeName - The node.
 * @param {string} key - The member.
 * @param {string} what - What to repeat.
 * @returns {*} The answer.
 */
export function repeat(nodeName, key, what) {
	return again(self.m[nodeName], keyOf(key), what);
}

/**
 * Define a member from a run the module opens itself, through the run's view of `self`.
 * @param {string} nodeName - The node.
 * @param {string} key - The member.
 * @param {string} spec - The definition's name.
 * @returns {Promise<*>} The route's answer, and what the member holds in the run afterwards.
 */
export async function defineInRun(nodeName, key, spec) {
	return await self.slothlet.context.run.self({}, (view) => ({
		defined: make(view.m[nodeName], keyOf(key), specOf(spec), "defineProperty"),
		held: looseShape(view.m[nodeName], keyOf(key))
	}));
}
