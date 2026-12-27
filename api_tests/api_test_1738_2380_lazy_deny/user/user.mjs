/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/user/user.mjs
 *	@Date: 2026-12-26T22:02:26-08:00 (1798351346)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:02:26-08:00 (1798351346)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that calls the denied method of the instance `alone` exports, in the shapes #2380 names:
 * a plain call, one through `.call()` and one through `.apply()`, the same two on the method the host handed it, and
 * the call of the method the rules allow, which loads the folder for the loaded controls.
 * @module api_tests/api_test_1738_2380_lazy_deny/user/user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Calls the denied method plainly, as the issue writes it: a plain sync arrow.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const plainSync = () => self.alone.klass.m();

/**
 * Reads the denied method and calls it through `.call()`, as the issue writes it: a sync arrow.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const callSync = () => self.alone.klass.m.call(null);

/**
 * Reads the denied method and calls it through `.apply()`, as the issue writes it: a sync arrow.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const applySync = () => self.alone.klass.m.apply(null, []);

/**
 * Calls the method the rules do not deny, which loads the folder without touching the denied member.
 * @returns {string} The method's answer.
 */
export const warm = () => self.alone.klass.ok();

/**
 * Calls the method the host read off the api and handed over, through `.call()`.
 * @param {Function} method - The method the host read off the api.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const handedCall = (method) => method.call(null);

/**
 * Calls the method the host read off the api and handed over, through `.apply()`.
 * @param {Function} method - The method the host read off the api.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const handedApply = (method) => method.apply(null, []);

/**
 * Calls another method through `.call()` of the method's `.apply`.
 * @returns {string} The method's answer.
 */
export const applyThroughCall = () => self.alone.klass.args.apply.call(self.alone.klass.args, null, ["x", "y"]);

/**
 * Calls the denied method through `.call()` of another method's `.call`.
 * @returns {string} The method's answer, or throws the refusal.
 */
export const callThroughCall = () => self.alone.klass.args.call.call(self.alone.klass.m, null, 1);

/**
 * Calls another method through `.apply()` of its `.call`.
 * @returns {string} The method's answer.
 */
export const callThroughApply = () => self.alone.klass.args.call.apply(self.alone.klass.args, [null, "x"]);

/**
 * Binds another method's `.call` to the denied method, then calls what that gave.
 * @returns {Promise<string>} The method's answer, or rejects with the refusal.
 */
export const callThroughBind = async () => {
	const bound = await self.alone.klass.args.call.bind(self.alone.klass.m);
	return bound(null, 7);
};

/**
 * Binds the denied method, then calls what that gave.
 * @returns {Promise<string>} The method's answer, or rejects with the refusal.
 */
export const bound = async () => {
	const method = await self.alone.klass.m.bind(null);
	return method();
};

/** Each value `engine` reads a method of, the method, its arguments, and a receiver of the same kind. */
const SHAPES = {
	array: [() => self.held.list, "slice", [1], () => [4, 5, 6]],
	map: [() => self.held.table, "get", ["a"], () => new Map([["a", 2]])],
	set: [() => self.held.bag, "has", ["x"], () => new Set()],
	date: [() => self.held.when, "getUTCFullYear", [], () => new Date(Date.UTC(2000, 0, 1))],
	instanceHas: [() => self.alone.klass, "hasOwnProperty", ["q"], () => ({ q: 1 })],
	instanceText: [() => self.alone.klass, "toString", [], () => []],
	plainHas: [() => self.held.plain, "hasOwnProperty", ["a"], () => ({})],
	plainText: [() => self.held.plain, "toString", [], () => []],
	own: [() => self.alone.klass, "m", [], () => null],
	mapNamed: [() => self.held.mapNamed, "get", ["a"], () => new Map([["a", 1]])],
	instanceNamed: [() => self.held.instanceNamed, "m", [], () => null],
	proxyObject: [() => self.held.proxyObject, "m", [], () => null],
	proxyInstance: [() => self.held.proxyInstance, "m", [], () => null],
	sameMap: [() => self.held.table, "get", ["a"], () => new Map([["a", 1]])],
	sameSet: [() => self.held.bag, "has", ["x"], () => new Set(["x"])],
	sameDate: [() => self.held.when, "getUTCFullYear", [], () => new Date(0)],
	sameList: [() => self.held.sub, "indexOf", [2], () => [1, 2]]
};

/** The ways `engine` calls the method, each reading it off the api anew. */
const FORMS = {
	direct: (node, method, args) => node()[method](...args),
	call: (node, method, args, receiver) => node()[method].call(receiver(), ...args),
	apply: (node, method, args, receiver) => node()[method].apply(receiver(), args),
	bind: async (node, method, args, receiver) => (await node()[method].bind(receiver()))(...args),
	callOn: (node, method, args, receiver) => node()[method].call.call(receiver()[method], receiver(), ...args),
	applyOn: (node, method, args, receiver) => node()[method].apply.call(receiver()[method], receiver(), args),
	bindOn: async (node, method, args, receiver) => (await node()[method].call.bind(receiver()[method]))(receiver(), ...args),
	callItself: (node, method, args, receiver) => node()[method].call.call(node()[method], receiver(), ...args)
};

/**
 * Calls a method of a value another module exports, in one of the forms.
 * @param {string} shape - The value and method, a key of `SHAPES`.
 * @param {string} form - The way it is called, a key of `FORMS`.
 * @returns {unknown} What the call gave, or throws the refusal.
 */
export const engine = (shape, form) => FORMS[form](...SHAPES[shape]);

/**
 * Calls a method after its folder has loaded, so what `engine` then gives is what the loaded node gives.
 * @param {string} shape - The value and method, a key of `SHAPES`.
 * @param {string} form - The way it is called, a key of `FORMS`.
 * @returns {Promise<unknown>} What the call gave, or rejects with the refusal.
 */
export const engineLoaded = async (shape, form) => {
	await self.held.list.slice(1);
	await self.alone.klass.ok();
	return FORMS[form](...SHAPES[shape]);
};

/**
 * Takes a method before its folder has loaded and calls it once it has.
 * @param {string} shape - The value and method, a key of `SHAPES`.
 * @returns {Promise<unknown>} What the call gave, or rejects with the refusal.
 */
export const engineKept = async (shape) => {
	const [node, method, args, receiver] = SHAPES[shape];
	const kept = node()[method];
	await self.held.list.slice(1);
	await self.alone.klass.ok();
	return Reflect.apply(kept, receiver(), args);
};

/** Calls whose chain reads a getter, or finds a primitive or nothing on the way. */
const CHAINS = {
	got: () => self.held.getters.f(),
	gotCall: () => self.held.getters.f.call(null),
	gotApply: () => self.held.getters.f.apply(null, []),
	gotBind: async () => (await self.held.getters.f.bind(null))(),
	deep: () => self.held.getters.g.m(),
	deepCall: () => self.held.getters.g.m.call(null),
	deepApply: () => self.held.getters.g.m.apply(null, []),
	deepBind: async () => (await self.held.getters.g.m.bind(null))(),
	number: () => self.held.getters.number.m(),
	numberCall: () => self.held.getters.number.m.call(null),
	nothing: () => self.held.getters.nothing.m()
};

/** The methods {@link chainKept} takes before the folder has loaded. */
const KEPT = {
	got: () => self.held.getters.f,
	deep: () => self.held.getters.g.m,
	number: () => self.held.getters.number.m,
	nothing: () => self.held.getters.nothing.m
};

/**
 * Makes one of the chain calls, the folder loaded first when asked, counting the getter runs the call itself makes.
 * @param {string} name - A key of `CHAINS`.
 * @param {boolean} loaded - Whether the folder is loaded before the count starts.
 * @returns {Promise<number>} The runs, once the call has given its answer; rejects as the call does.
 */
export const chainRuns = async (name, loaded) => {
	if (loaded) await self.held.list.slice(1);
	globalThis.__slothletGetterRuns = 0;
	await CHAINS[name]();
	return globalThis.__slothletGetterRuns;
};

/**
 * Takes a method before the folder has loaded and calls it once it has, counting the getter runs of both.
 * @param {string} name - A key of `KEPT`.
 * @returns {Promise<number>} The runs, once the call has given its answer; rejects as the call does.
 */
export const chainKept = async (name) => {
	globalThis.__slothletGetterRuns = 0;
	const kept = KEPT[name]();
	await self.held.list.slice(1);
	await kept();
	return globalThis.__slothletGetterRuns;
};
