/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_answer_twin/user/user.mjs
 *	@Date: 2026-12-19T19:09:56-08:00 (1797736196)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T01:31:19-08:00 (1797759079)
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

/**
 * Keep the node of the swinging getter's answer and of the data member `dswing`, and read through both.
 * @param {string} [at="ns"] - The module holding the twins.
 * @returns {{n: {value?: *, error?: string}, d: {value?: *, error?: string}}} What each read answered.
 */
export const keepBoth = (at = "ns") => {
	state.keptN = self[at].swing;
	state.keptD = self[at].dswing;
	return { n: attempt(() => state.keptN.s), d: attempt(() => state.keptD.s) };
};

/**
 * Give both twins a new object: the swinging getter answers one, and the module's own code puts one in `dswing`.
 * @param {string} [at="ns"] - The module holding the twins.
 * @returns {void}
 */
export const moveBoth = (at = "ns") => {
	state.swing = { s: "next" };
	self[at].moveData();
};

/**
 * Read through the nodes {@link keepBoth} kept.
 * @returns {{n: {value?: *, error?: string}, d: {value?: *, error?: string}}} What each read answered.
 */
export const readKeptBoth = () => ({ n: attempt(() => state.keptN.s), d: attempt(() => state.keptD.s) });

/**
 * Read both twins afresh through the api.
 * @param {string} [at="ns"] - The module holding the twins.
 * @returns {{n: {value?: *, error?: string}, d: {value?: *, error?: string}}} What each read answered.
 */
export const readFreshBoth = (at = "ns") => ({ n: attempt(() => self[at].swing.s), d: attempt(() => self[at].dswing.s) });

/**
 * Keep the module's own node, to read both twins through it later.
 * @returns {void}
 */
export const keepModule = () => {
	state.keptModule = self.ns;
};

/**
 * Read both twins through the module's node {@link keepModule} kept.
 * @returns {{n: {value?: *, error?: string}, d: {value?: *, error?: string}}} What each read answered.
 */
export const readThroughKeptModule = () => ({
	n: attempt(() => state.keptModule.swing.s),
	d: attempt(() => state.keptModule.dswing.s)
});

/**
 * Read the object of a shared twin, so this instance has made its node.
 * @param {string} key - The twin: "d" for the data member `dsh`, "n" for the getter `nsh`.
 * @returns {{value?: *, error?: string}} Whether the read answered an object.
 */
export const touchShared = (key) => attempt(() => typeof self.ns[`${key}sh`]);

/**
 * Call the function a shared twin holds in three ways, as {@link callTwinFunction} does.
 * @param {string} key - The twin: "d" for the data member `dsh`, "n" for the getter `nsh`.
 * @returns {Record<string, {value?: *, error?: string}>} What each answered.
 */
export const callShared = (key) => ({
	raw: attempt(() => self.ns.handShared(key)()),
	callback: attempt(() => self.ns.invoke(self.ns.handShared(key))),
	api: attempt(() => self.ns[`${key}sh`].fn())
});

/**
 * Read through the getter answers the module reads most: the stable answer, a member below it, and the node kept by
 * {@link keepBoth}.
 * @returns {Record<string, {value?: *, error?: string}>} What each read answered.
 */
export const readStable = () => ({
	member: attempt(() => self.ns.stable.s),
	deep: attempt(() => self.ns.stable.inner.t),
	counted: attempt(() => self.ns.counted.s)
});

/**
 * Write a member below what a getter of an object assigned through the api answers, or below the data member of one holding
 * the same object: a member of an object it holds, or of an element of an array it holds.
 * @param {string} key - The twin: "d" for the data member, "n" for the getter.
 * @param {string} shape - "deep" for `inner.x`, "element" for `list[0].x`.
 * @returns {{through: *, target: *}} What the write left, read back through the api and on the object itself.
 */
export const writeThroughAssigned = (key, shape) => {
	const target = { inner: { x: 0 }, list: [{ x: 0 }] };
	self.user.slot =
		key === "d"
			? { g: target }
			: {
					get g() {
						return target;
					}
				};
	if (shape === "deep") {
		self.user.slot.g.inner.x = 5;
		return { through: self.user.slot.g.inner.x, target: target.inner.x };
	}
	self.user.slot.g.list[0].x = 5;
	return { through: self.user.slot.g.list[0].x, target: target.list[0].x };
};

/**
 * The traps the module's Proxy array runs for each read of an element and of a member of one: the first read of each
 * element and a repeated one.
 * @returns {Record<string, {traps: Record<string, number>, value: *}>} Per read, the traps run and what it answered.
 */
export const proxyElementTraps = () => {
	const out = {};
	const measure = (name, operation) => {
		state.traps = {};
		const value = attempt(operation);
		out[name] = { traps: { ...state.traps }, value };
	};
	const arr = self.ns.parr;
	measure("first element", () => typeof arr[0]);
	measure("repeated element", () => typeof arr[0]);
	measure("first member", () => arr[1].a);
	measure("repeated member", () => arr[1].a);
	measure("member of a read element", () => arr[0].a);
	return out;
};

/**
 * Read an element and a member of one through a twin array: `parr`, the module's Proxy over an array, or `darr`, the
 * array itself.
 * @param {string} key - "parr" or "darr".
 * @returns {Record<string, {value?: *, error?: string}>} What each read answered.
 */
export const readElements = (key) => ({
	element: attempt(() => typeof self.ns[key][2]),
	member: attempt(() => self.ns[key][2].a),
	length: attempt(() => self.ns[key].length),
	keys: attempt(() => Object.keys(self.ns[key][3]))
});

/**
 * Push an object onto `darr` as it is, then read it through the api.
 * @returns {{element: {value?: *, error?: string}, member: {value?: *, error?: string}, same: {value?: *, error?: string}}} What each read answered.
 */
export const readPushed = () => {
	const index = self.ns.pushRaw() - 1;
	return {
		element: attempt(() => typeof self.ns.darr[index]),
		member: attempt(() => self.ns.darr[index].a),
		same: attempt(() => self.ns.darr[index] === self.ns.darr[index])
	};
};
