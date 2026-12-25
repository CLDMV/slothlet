/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_cycle/reader/reader.mjs
 *	@Date: 2026-12-21T15:57:14-08:00 (1797897434)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:24:05-08:00 (1797956645)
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
 * What the node's `toJSON` gives, read as a plain object: a member the rules leave out, `in`, the keys, the JSON text
 * and the text through a replacer naming the member.
 * @param {string} path - The path.
 * @returns {object} The answers, or the throw.
 */
export function shape(path) {
	return answer(() => {
		const out = at(path).toJSON();
		return {
			read: out.hidden,
			has: "hidden" in out,
			keys: Object.keys(out),
			json: JSON.stringify(out),
			replaced: JSON.stringify(out, ["a", "hidden"])
		};
	});
}

/**
 * What a class instance's `#private` getter and method answer through what the node's `toJSON` gives.
 * @param {string} path - The path.
 * @returns {object} The answers, or the throw.
 */
export function boxed(path) {
	return answer(() => {
		const out = at(path).toJSON();
		const n = out.n;
		const bumped = out.bump();
		return { n, bumped, after: out.n, read: out.hidden, keys: Object.keys(out) };
	});
}

/**
 * What a `Map` inside what the node's `toJSON` gives answers: the member the rules leave out read through `get`, and
 * whether `get` hands back the object that holds the `Map`.
 * @param {string} path - The path.
 * @returns {object} The answers, or the throw.
 */
export function mapGet(path) {
	return answer(() => {
		const out = at(path).toJSON();
		const entry = out.m.get("k");
		return { read: out.hidden, entryRead: entry.hidden, closes: entry === out };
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
 * Changes what the node's `toJSON` gives, as a module that does not own the data: defines a member, defines one that
 * cannot be changed, gives it a prototype, and freezes it.
 * @param {string} path - The path.
 * @returns {object} What each change answered.
 */
export function exercise(path) {
	const out = at(path).toJSON();
	return {
		define: answer(() => Object.defineProperty(out, "z", { value: 1, enumerable: true, configurable: true }) && out.z),
		defineFixed: answer(() => Object.defineProperty(out, "z2", { value: 2 }) && out.z2),
		proto: answer(() => Reflect.setPrototypeOf(out, { injected: 1 }) && out.injected),
		freeze: answer(() => Object.freeze(out) && Object.isFrozen(out))
	};
}

/**
 * Call the function the node's `toJSON` gives as a member.
 * @param {string} path - The path.
 * @returns {*} What it answered, or `{ threw }`.
 */
export function callFn(path) {
	return answer(() => at(path).toJSON().fn());
}

/**
 * What the node's `toJSON` gives has a `Map` entry read by key.
 * @param {string} path - The path.
 * @returns {object} What each read answered.
 */
export function entries(path) {
	return answer(() => {
		const out = at(path).toJSON();
		return {
			hidden: out.m.get("hidden"),
			pub: out.m.get("pub"),
			closes: out.m.get("k") === out,
			entryHidden: out.m.get("k").hidden,
			brand: Map.prototype.get.call(out.m, "k") === out,
			brandHidden: Map.prototype.get.call(out.m, "hidden")
		};
	});
}

/**
 * Clone what the node's `toJSON` gives, or the data of the node itself.
 * @param {string} path - The path.
 * @param {boolean} [called=true] - Whether to clone what `toJSON` gives.
 * @returns {*} The clone, or `{ threw }`.
 */
export function clone(path, called = true) {
	return answer(() => structuredClone(called ? at(path).toJSON() : at(path)));
}
