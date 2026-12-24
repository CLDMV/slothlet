/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_cycle/reader/reader.mjs
 *	@Date: 2026-12-21T15:57:14-08:00 (1797897434)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:09:50-08:00 (1798074590)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Serializes another module's self-holding data through `self`, with a replacer, by calling the node's
 * `toJSON`, and by holding what it gives, now and from a timer through a node it kept.
 * @module api_test_serialize_cycle/reader
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a check, answering what it returned, or the name of what it threw.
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
 * `JSON.stringify` of the node at a path through a replacer that records the keys it is handed, and — when `cut`
 * names a key — answers a marker instead of the value at it, so the walk cannot follow it round the cycle.
 * @param {string} path - The path.
 * @param {string} [cut] - The key to cut.
 * @returns {{keys: string[], text?: string, threw?: string}} The keys, and the text or the throw.
 */
export function replacer(path, cut) {
	const keys = [];
	try {
		const text = JSON.stringify(at(path), (key, value) => {
			keys.push(key);
			return cut !== undefined && key === cut ? `<${cut}>` : value;
		});
		return { keys, text };
	} catch (error) {
		return { keys, threw: error?.code ?? error?.name ?? "threw" };
	}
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
 * What the node's `toJSON` gives, held: whether it holds itself again, directly or through the array of its own, and
 * whether the member the rules leave out is still on it or one step round the cycle.
 * @param {string} path - The path.
 * @returns {{self?: boolean, listSelf?: boolean|null, hidden?: boolean, meHidden?: boolean|null, listHidden?: boolean|null, threw?: string}} The answers, or the throw.
 */
export function held(path) {
	return answer(() => {
		const out = at(path).toJSON();
		return {
			self: out.me === out,
			listSelf: out.list == null ? null : out.list[0] === out,
			hidden: "hidden" in out,
			meHidden: out.me == null ? null : "hidden" in out.me,
			listHidden: out.list == null ? null : "hidden" in out.list[0]
		};
	});
}

/**
 * What reading the member the rules leave out gives, on what the node's `toJSON` gives and one step round its cycle.
 * @param {string} path - The path.
 * @returns {{hidden: *, meHidden: *}} The answers, `null` where a member is gone.
 */
export function reads(path) {
	const out = at(path).toJSON();
	return { hidden: out.hidden ?? null, meHidden: out.me?.hidden ?? null };
}

/**
 * What the node's `toJSON` gives on two calls: whether both give the same object, what a `#private` getter on the
 * class prototype reads, and what the second call sees of a write to the first.
 * @param {string} path - The path.
 * @returns {{same: boolean, n: *, written: *, threw?: string}} The answers, or the throw.
 */
export function raw(path) {
	return answer(() => {
		const first = at(path).toJSON();
		const second = at(path).toJSON();
		const n = answer(() => first.n);
		first.pub = 42;
		return { same: first === second, n, written: second.pub };
	});
}

/**
 * What the node's `toJSON` gives, of the untouched sibling it holds: whether two calls hand the same object, what a
 * `#private` getter on the sibling's class reads, and what the second call sees of a write to the first.
 * @param {string} path - The path.
 * @returns {{same: boolean, n: *, written: *, threw?: string}} The answers, or the throw.
 */
export function sib(path) {
	return answer(() => {
		const first = at(path).toJSON();
		const second = at(path).toJSON();
		const n = answer(() => first.x.n);
		first.x.pub = 42;
		return { same: first.x === second.x, n, written: second.x.pub };
	});
}

/**
 * `JSON.stringify` of the node at a path through a replacer that reads the sibling it is handed at `key`: what a
 * `#private` getter on its class reads, and the member a write of its own leaves it with.
 * @param {string} path - The path.
 * @param {string} key - The member the replacer checks.
 * @returns {{text: string|{threw: string}, n: *, pub: *}} The answers.
 */
export function replacee(path, key) {
	let n;
	let pub;
	const text = answer(() =>
		JSON.stringify(at(path), (k, v) => {
			if (k === key && v !== null && typeof v === "object") {
				n = answer(() => v.n);
				pub = v.pub;
				v.pub = 42;
			}
			return v;
		})
	);
	return { text, n, pub };
}

/**
 * What the node's `toJSON` gives, of the object it holds at two keys: whether both keys hand the same object, and
 * whether the member the rules leave out is on the result.
 * @param {string} path - The path.
 * @returns {{same: boolean, hidden: boolean, threw?: string}} The answers, or the throw.
 */
export function shared(path) {
	return answer(() => {
		const out = at(path).toJSON();
		return { same: out.a === out.b, hidden: "hidden" in out };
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
