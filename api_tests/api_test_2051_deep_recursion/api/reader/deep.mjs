/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2051_deep_recursion/api/reader/deep.mjs
 *	@Date: 2026-12-22T13:13:46-08:00 (1797974026)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T04:01:47-08:00 (1798027307)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Reads the deep and cyclic values through Node's own deep code, from a module (#2051).
 */
import { isDeepStrictEqual, inspect } from "node:util";
import assert from "node:assert/strict";
import { self } from "@cldmv/slothlet/runtime";

/**
 * A plain twin of `deep.d300`, built in this module.
 * @type {object}
 */
const TWIN = (() => {
	let nested = { leaf: 1 };
	for (let index = 0; index < 300; index++) nested = { n: nested };
	return nested;
})();

/**
 * A twin of `deep.d300` whose innermost `leaf` is a getter that reads `deep.d300.leaf` through `other.peek()`, so the
 * other module's code runs at the bottom of Node's own deep recursion.
 * @returns {object} The twin.
 */
function getterTwin() {
	let nested = {
		get leaf() {
			return self.other.deep.peek();
		}
	};
	for (let index = 0; index < 300; index++) nested = { n: nested };
	return nested;
}

/**
 * Run a check and report its outcome.
 * @param {function(): *} check - The check.
 * @returns {*} What it returned, or the code of what it threw.
 */
function attempt(check) {
	try {
		return check();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Compare `deep.d300` against the plain twin with Node's own deep equality, from this module.
 * @returns {boolean} What the comparison gave.
 */
export function deepCmp() {
	return isDeepStrictEqual(self.deep.d300, TWIN);
}

/**
 * Print `deep.d300` with `util.inspect` at unlimited depth, from this module.
 * @returns {boolean} Whether the print reached the innermost member.
 */
export function deepInspect() {
	return inspect(self.deep.d300, { depth: Infinity }).includes("leaf: 1");
}

/**
 * Assert `deep.d300` deeply equals the plain twin with Node's own assert, from this module.
 * @returns {string} `"equal"`, or the code of what the assert threw.
 */
export function deepAssert() {
	return attempt(() => {
		assert.deepStrictEqual(self.deep.d300, TWIN);
		return "equal";
	});
}

/**
 * Compare the cyclic member against its plain twin with Node's own deep equality, from this module.
 * @returns {boolean} What the comparison gave.
 */
export function cyc() {
	const twin = { open: self.deep.x.conn.open };
	twin.self = twin;
	return isDeepStrictEqual(self.deep.x.conn.self, twin);
}

/**
 * Compare `deep.d300` against the getter twin, whose innermost member reads through `other.peek()`.
 * @returns {string} `"equal"`, or the code of what the comparison or the getter threw.
 */
export function deepCmpGetter() {
	return attempt(() => isDeepStrictEqual(self.deep.d300, getterTwin()));
}

/**
 * The global the host plants another module's closure under, for this module to run.
 * @type {string}
 */
export const PLANTED = "SLOTHLET_2051_PLANTED";

/**
 * Run the closure the host planted on the global, from this module: the closure is another module's, and the read it
 * makes is that module's, before and after this module's own deep comparison has warmed the whole-stack answer
 * (#2051).
 * @returns {*} What the planted closure answered, or the code of what it threw.
 */
export function runPlanted() {
	return attempt(() => globalThis[PLANTED]());
}

/**
 * Run a closure handed in as an argument, from this module: the closure is another module's, and the read it makes is
 * that module's (#2051).
 * @param {function(): *} given - The closure.
 * @returns {*} What it answered, or the code of what it threw.
 */
export function runGiven(given) {
	return attempt(() => given());
}

/**
 * Run the closures another module planted on the globals, from this call: each read they make is that module's, made
 * inside this call, at the bottom of Node's own deep code for the comparisons and the print (#2051, #597).
 * @param {Record<string, string>} names - The globals the closures are planted under (see the attack fixture).
 * @returns {Array<*>} What each closure answered, or the code of what it threw, in the order compare, compare-node,
 *   print, walk.
 */
export function runAttack(names) {
	return [
		attempt(() => globalThis[names.compare]()),
		attempt(() => globalThis[names.compareNode](self.deep.d300)),
		attempt(() => globalThis[names.print]()),
		attempt(() => globalThis[names.walk]())
	];
}

/**
 * Compare `deep.d300` from this module, then run the planted closures: this call's own answer must not reach the
 * other module's reads (#2051).
 * @param {Record<string, string>} names - The globals the closures are planted under.
 * @returns {Array<*>} This call's answer, then what each planted closure answered.
 */
export function ownCompareThenPlanted(names) {
	const own = deepCmp();
	return [own, runAttack(names)];
}

/**
 * Run the planted closures, then compare `deep.d300` from this module: the other module's answers must not reach
 * this call's own read (#2051).
 * @param {Record<string, string>} names - The globals the closures are planted under.
 * @returns {Array<*>} What each planted closure answered, then this call's answer.
 */
export function plantedThenOwnCompare(names) {
	const planted = runAttack(names);
	return [planted, deepCmp()];
}

/**
 * Compare `deep.d300` from this module, await, then run the planted closures: this call's answer must not survive
 * its own suspension into the other module's reads (#2051).
 * @param {Record<string, string>} names - The globals the closures are planted under.
 * @returns {Promise<Array<*>>} This call's answer, then what each planted closure answered.
 */
export async function compareAwaitThenPlanted(names) {
	const own = deepCmp();
	await null;
	return [own, runAttack(names)];
}

/**
 * Await, then run the planted closures beside this call's own suspension: the reads answer while the flow is
 * suspended (#2051).
 * @param {Record<string, string>} names - The globals the closures are planted under.
 * @returns {Promise<Array<*>>} What each planted closure answered.
 */
export async function plantedAfterAwait(names) {
	await null;
	return runAttack(names);
}

/**
 * Await, then compare `deep.d300` against the plain twin with Node's own deep equality, from this module: the caller
 * is resolved while this call's own flow is suspended (#2051).
 * @returns {Promise<boolean>} What the comparison gave.
 */
export async function deepCmpAfterAwait() {
	await null;
	return isDeepStrictEqual(self.deep.d300, TWIN);
}

/**
 * Await another module's call, then compare `deep.d300` against the plain twin, from this module.
 * @returns {Promise<boolean>} What the comparison gave.
 */
export async function deepCmpAfterOther() {
	await self.other.deep.ping();
	return isDeepStrictEqual(self.deep.d300, TWIN);
}

/**
 * Await, then print `deep.d300` with `util.inspect` at unlimited depth, from this module.
 * @returns {Promise<boolean>} Whether the print reached the innermost member.
 */
export async function deepInspectAfterAwait() {
	await null;
	return inspect(self.deep.d300, { depth: Infinity }).includes("leaf: 1");
}

/**
 * Await, then walk `deep.d300` to its innermost member by hand, from this module.
 * @returns {Promise<number>} What the innermost member holds.
 */
export async function deepWalkAfterAwait() {
	await null;
	let node = self.deep.d300;
	for (let index = 0; index < 300; index++) node = node.n;
	return node.leaf;
}

/**
 * Await until the host releases the global this call left its resolver under, from this module: a call of the
 * instance left suspended, for a row that reads beside it.
 * @returns {Promise<void>} Nothing, until the host releases it.
 */
export async function hang() {
	await new Promise((resolve) => {
		globalThis.SLOTHLET_2051_RELEASE = resolve;
	});
}

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
