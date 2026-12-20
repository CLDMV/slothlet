/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_answer_twin/user/user.mjs
 *	@Date: 2026-12-19T19:09:56-08:00 (1797736196)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:06:39-08:00 (1797750399)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that reads `ns`'s getters and data members for the getter-answer-twin rows.
 * @module api_tests/api_test_getter_answer_twin/user/user
 */

import { self } from "@cldmv/slothlet/runtime";
import { state, collect } from "../lib/state.mjs";

/**
 * Run an operation and report what it answered or the code of what it threw.
 * @param {function(): *} operation - The operation.
 * @returns {{value?: *, error?: string}} The outcome.
 */
const attempt = (operation) => {
	try {
		return { value: operation() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * Put the swinging getter back on its first answer and drop what the rows kept.
 * @returns {void}
 */
export const reset = () => {
	state.swing = { s: "value" };
	state.held = null;
	state.ref = null;
};

/**
 * How many times the counted getter runs for each way of reading it once.
 * @returns {Record<string, number>} The calls per read.
 */
export const callCounts = () => {
	const ways = {
		itself: () => self.ns.counted,
		member: () => self.ns.counted.s,
		deep: () => self.ns.counted.inner.t,
		has: () => "s" in self.ns.counted,
		keys: () => Object.keys(self.ns.counted),
		twice: () => [self.ns.counted, self.ns.counted]
	};
	const out = {};
	for (const name of Object.keys(ways)) {
		state.calls = 0;
		ways[name]();
		out[name] = state.calls;
	}
	return out;
};

/**
 * What a read of the throwing getter throws.
 * @returns {{same: boolean, name: string, message: string}|{thrown: false}} The error, and whether it is the getter's own.
 */
export const readBroken = () => {
	try {
		self.ns.broken;
		return { thrown: false };
	} catch (error) {
		return { same: error === state.failure, name: error?.name, message: error?.message };
	}
};

/**
 * What a getter answering a primitive and the data member holding the same primitive hand the module.
 * @returns {{getter: {type: string, value: *}, data: {type: string, value: *}}} Both.
 */
export const readPrimitive = () => ({
	getter: { type: typeof self.ns.prim, value: self.ns.prim },
	data: { type: typeof self.ns.dp, value: self.ns.dp }
});

/**
 * Whether two reads of each member hand the module the same value, as two reads of the same object member do in plain
 * JavaScript, and whether the value is still the object the member answered.
 * @returns {Record<string, {same: boolean, s: *}>} Per member.
 */
export const identities = () => {
	const out = {};
	for (const key of ["d", "stable", "fresh"]) {
		const first = self.ns[key];
		const second = self.ns[key];
		out[key] = { same: first === second, s: first.s, innerT: first.inner.t };
	}
	return out;
};

/**
 * How much the heap holds after a number of reads of a member, against before them, all in one turn.
 * @param {string} key - The member.
 * @param {number} count - How many reads.
 * @returns {number} The growth, in bytes.
 */
export const heapGrowth = (key, count) => {
	let seen;
	for (let index = 0; index < 100; index++) seen = self.ns[key].s;
	collect();
	const before = process.memoryUsage().heapUsed;
	for (let index = 0; index < count; index++) seen = self.ns[key].s;
	collect();
	const after = process.memoryUsage().heapUsed;
	return seen === "value" ? after - before : Number.NaN;
};

/**
 * How much the heap holds after keeping a number of the fresh getter's answers, against before them, all in one turn: what
 * a node made for each answer costs while something holds it, the yardstick the memory rows measure growth against.
 * @param {number} count - How many answers.
 * @returns {number} The growth, in bytes.
 */
export const heldGrowth = (count) => {
	for (let index = 0; index < 100; index++) void self.ns.fresh.s;
	collect();
	const before = process.memoryUsage().heapUsed;
	const kept = [];
	for (let index = 0; index < count; index++) {
		const answer = self.ns.fresh;
		void answer.s;
		kept.push(answer);
	}
	collect();
	const after = process.memoryUsage().heapUsed;
	return kept.length === count ? after - before : Number.NaN;
};

/**
 * Read the swinging getter's answer and keep a weak reference to what the module was handed, then make the getter
 * answer a new object and read that.
 * @returns {*} The old answer's `s`.
 */
export const holdSwing = () => {
	const old = self.ns.swing;
	state.ref = new WeakRef(old);
	state.swing = { s: "next" };
	return [old.s, self.ns.swing.s];
};

/**
 * Whether what the module was handed for the swinging getter's old answer is gone after a collection.
 * @returns {boolean} True once nothing holds it.
 */
export const swingReleased = () => {
	collect();
	return state.ref.deref() === undefined;
};

/**
 * Read the swinging getter's answer and keep it.
 * @returns {*} Its `s`.
 */
export const keepSwing = () => {
	state.held = self.ns.swing;
	return state.held.s;
};

/**
 * Make the swinging getter answer a primitive, and read it.
 * @returns {*} What the getter answers now.
 */
export const swingToPrimitive = () => {
	state.swing = "text";
	return self.ns.swing;
};

/**
 * Read through the answer kept by {@link keepSwing}.
 * @returns {{value?: *, error?: string}} The outcome.
 */
export const readKept = () => attempt(() => state.held.s);

/**
 * Call the function a twin holds in three ways: handed out by `ns` as it is and called, handed out and passed back to
 * `ns` to call, and called through the api.
 * @param {string} key - The twin: "d" for the data member `dh`, "n" for the getter `nh`.
 * @returns {Record<string, {value?: *, error?: string}>} What each answered.
 */
export const callTwinFunction = (key) => {
	const twin = self.ns[`${key}h`];
	return {
		raw: attempt(() => self.ns.handRaw(key)()),
		callback: attempt(() => self.ns.invoke(self.ns.handRaw(key))),
		api: attempt(() => twin.fn())
	};
};
