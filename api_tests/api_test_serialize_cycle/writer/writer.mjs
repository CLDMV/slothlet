/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_cycle/writer/writer.mjs
 *	@Date: 2026-12-21T16:27:12-08:00 (1797899232)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:24:06-08:00 (1797956646)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Serializes another module's data through `self`, by calling a node's `toJSON` and holding what it
 * gives, now and from a timer through a node it kept.
 * @module api_test_serialize_cycle/writer
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a check, answering what it returned, or the code of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * The node at a dotted path below `self`.
 * @param {string} path - The path.
 * @returns {*} The node.
 */
const at = (path) => path.split(".").reduce((node, key) => node[key], self);

const kept = {};

/**
 * `JSON.stringify` of the node at a path.
 * @param {string} path - The path.
 * @returns {string|{threw: string}} The JSON text.
 */
export function json(path) {
	return answer(() => JSON.stringify(at(path)));
}

/**
 * `JSON.stringify` of what calling the node's `toJSON` gives.
 * @param {string} path - The path.
 * @returns {string|{threw: string}} The JSON text.
 */
export function called(path) {
	return answer(() => JSON.stringify(at(path).toJSON()));
}

/**
 * What the node's `toJSON` gives, read as itself: what a `#private` getter on the class prototype reads, and what a
 * write to a member leaves.
 * @param {string} path - The path.
 * @returns {{n: *, wrote: *, threw?: string}} The answers, or the throw.
 */
export function raw(path) {
	return answer(() => {
		const out = at(path).toJSON();
		return {
			n: answer(() => out.n),
			wrote: answer(() => {
				out.pub = 42;
				return out.pub;
			})
		};
	});
}

/**
 * Keep the node at a path.
 * @param {string} path - The path.
 * @returns {boolean} `true`.
 */
export function keep(path) {
	kept[path] = at(path);
	return true;
}

/**
 * `JSON.stringify` of a node kept earlier, from a timer.
 * @param {string} path - The path it was kept from.
 * @returns {Promise<string|{threw: string}>} The JSON text.
 */
export function later(path) {
	return new Promise((done) => setTimeout(() => done(answer(() => JSON.stringify(kept[path]))), 0));
}

/**
 * Call the function the node's `toJSON` gives as a member.
 * @param {string} path - The path.
 * @returns {*} What it answered, or `{ threw }`.
 */
export function callFn(path) {
	return answer(() => at(path).toJSON().fn());
}
