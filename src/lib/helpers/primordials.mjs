/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/helpers/primordials.mjs
 *	@Date: 2026-10-18T02:10:01-07:00 (1792314601)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:03:30-07:00 (1792339410)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Built-ins captured once, when slothlet loads, for code that must not trust the live globals (#626).
 * @module @cldmv/slothlet/helpers/primordials
 * @internal
 *
 * @description
 * The leaf-import gate and the loader hooks that decide what a module of an instance is served run while the
 * instance's own modules run too, and a module can replace any global — `Reflect.get`, `Function.prototype.call`,
 * `String.prototype.startsWith`, a `Map`'s methods — to observe or redirect what slothlet does with it. Those
 * paths call the copies captured here instead: plain functions, the prototype methods uncurried (`this` passed
 * as the first argument), taken before any module of an instance has run.
 */

const { bind, call } = Function.prototype;

/**
 * Turn a prototype method into a plain function taking its `this` first.
 * @type {(fn: Function) => Function}
 * @private
 */
const uncurryThis = bind.bind(call);

export const ReflectApply = Reflect.apply;
export const ReflectConstruct = Reflect.construct;
export const ReflectGet = Reflect.get;
export const ReflectGetOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
export const ReflectOwnKeys = Reflect.ownKeys;
export const ReflectHas = Reflect.has;
export const ReflectSet = Reflect.set;
export const ReflectDefineProperty = Reflect.defineProperty;
export const ReflectDeleteProperty = Reflect.deleteProperty;
export const ReflectGetPrototypeOf = Reflect.getPrototypeOf;
export const ReflectIsExtensible = Reflect.isExtensible;

export const ObjectHasOwn = Object.hasOwn;
export const ObjectKeys = Object.keys;
export const ObjectFreeze = Object.freeze;
export const ObjectDefineProperty = Object.defineProperty;
export const ObjectCreate = Object.create;
export const ArrayIsArray = Array.isArray;
export const ProxyConstructor = Proxy;
export const SafeWeakMap = WeakMap;
export const SafeWeakSet = WeakSet;
export const SafeMap = Map;
export const SafeSet = Set;
export const SafeURLSearchParams = URLSearchParams;
export const SafeURL = URL;
export const SafePromise = Promise;
export const JSONStringify = JSON.stringify;
export const decodeURIComponentSafe = decodeURIComponent;
export const encodeURIComponentSafe = encodeURIComponent;
export const StringConstructor = String;

export const FunctionPrototypeBind = uncurryThis(Function.prototype.bind);
export const FunctionPrototypeToString = uncurryThis(Function.prototype.toString);
export const FunctionPrototypeSymbolHasInstance = uncurryThis(Function.prototype[Symbol.hasInstance]);
export const SymbolPrototypeToString = uncurryThis(Symbol.prototype.toString);

export const WeakMapPrototypeGet = uncurryThis(WeakMap.prototype.get);
export const WeakMapPrototypeSet = uncurryThis(WeakMap.prototype.set);
export const WeakMapPrototypeHas = uncurryThis(WeakMap.prototype.has);
export const WeakSetPrototypeAdd = uncurryThis(WeakSet.prototype.add);
export const WeakSetPrototypeHas = uncurryThis(WeakSet.prototype.has);
export const MapPrototypeGet = uncurryThis(Map.prototype.get);
export const MapPrototypeSet = uncurryThis(Map.prototype.set);
export const MapPrototypeHas = uncurryThis(Map.prototype.has);
export const MapPrototypeDelete = uncurryThis(Map.prototype.delete);
export const MapPrototypeForEach = uncurryThis(Map.prototype.forEach);
export const MapPrototypeGetSize = uncurryThis(Object.getOwnPropertyDescriptor(Map.prototype, "size").get);
export const SetPrototypeAdd = uncurryThis(Set.prototype.add);
export const SetPrototypeHas = uncurryThis(Set.prototype.has);
export const SetPrototypeForEach = uncurryThis(Set.prototype.forEach);
export const SetPrototypeDelete = uncurryThis(Set.prototype.delete);
export const SetPrototypeGetSize = uncurryThis(Object.getOwnPropertyDescriptor(Set.prototype, "size").get);

export const ArrayPrototypePush = uncurryThis(Array.prototype.push);
export const ArrayPrototypeSlice = uncurryThis(Array.prototype.slice);
export const ArrayPrototypeJoin = uncurryThis(Array.prototype.join);
export const ArrayPrototypeIndexOf = uncurryThis(Array.prototype.indexOf);

export const StringPrototypeStartsWith = uncurryThis(String.prototype.startsWith);
export const StringPrototypeEndsWith = uncurryThis(String.prototype.endsWith);
export const StringPrototypeSlice = uncurryThis(String.prototype.slice);
export const StringPrototypeIndexOf = uncurryThis(String.prototype.indexOf);
export const StringPrototypeLastIndexOf = uncurryThis(String.prototype.lastIndexOf);
export const StringPrototypeIncludes = uncurryThis(String.prototype.includes);
export const StringPrototypeReplace = uncurryThis(String.prototype.replace);
export const StringPrototypeReplaceAll = uncurryThis(String.prototype.replaceAll);
export const StringPrototypeSearch = uncurryThis(String.prototype.search);
export const StringPrototypeSplit = uncurryThis(String.prototype.split);
export const RegExpPrototypeExec = uncurryThis(RegExp.prototype.exec);

/**
 * Whether a regular expression matches, through the captured `exec` (`RegExp.prototype.test` reads `exec` off the
 * expression at call time). The expression must not be one a module can reach.
 * @param {RegExp} re - The expression.
 * @param {string} input - The input.
 * @returns {boolean} True on a match.
 */
export const RegExpPrototypeTest = (re, input) => RegExpPrototypeExec(re, input) !== null;

export const URLSearchParamsPrototypeGet = uncurryThis(URLSearchParams.prototype.get);
export const URLSearchParamsPrototypeHas = uncurryThis(URLSearchParams.prototype.has);
export const URLSearchParamsPrototypeSet = uncurryThis(URLSearchParams.prototype.set);
export const URLSearchParamsPrototypeDelete = uncurryThis(URLSearchParams.prototype.delete);
export const URLSearchParamsPrototypeToString = uncurryThis(URLSearchParams.prototype.toString);
export const URLPrototypeGetHref = uncurryThis(Object.getOwnPropertyDescriptor(URL.prototype, "href").get);

export const PromisePrototypeThen = uncurryThis(Promise.prototype.then);

/**
 * The functions and prototypes the engine and Node provide, collected when slothlet loads by walking the standard
 * built-ins: a method found here is no module's code, wherever it is reached from.
 * @private
 */
const INTRINSIC_FUNCTIONS = new WeakSet();
const INTRINSIC_PROTOTYPES = new WeakSet();
const weakSetAdd = uncurryThis(WeakSet.prototype.add);
const weakSetHas = uncurryThis(WeakSet.prototype.has);

/**
 * Record one built-in object: its own function-valued members, accessors included, and — for a constructor — its
 * prototype.
 * @param {*} root - A constructor, prototype or namespace object.
 * @param {number} depth - Namespace levels already descended.
 * @returns {void}
 * @private
 */
function collectIntrinsics(root, depth = 0) {
	if (root === null || (typeof root !== "object" && typeof root !== "function") || weakSetHas(INTRINSIC_PROTOTYPES, root)) return;
	if (typeof root === "function") weakSetAdd(INTRINSIC_FUNCTIONS, root);
	weakSetAdd(INTRINSIC_PROTOTYPES, root);
	const keys = Reflect.ownKeys(root);
	for (let i = 0; i < keys.length; i++) {
		let descriptor;
		try {
			descriptor = Reflect.getOwnPropertyDescriptor(root, keys[i]);
		} catch {
			continue;
		}
		if (!descriptor) continue;
		for (const fn of [descriptor.value, descriptor.get, descriptor.set]) {
			if (typeof fn === "function") weakSetAdd(INTRINSIC_FUNCTIONS, fn);
		}
		if (keys[i] === "prototype" && descriptor.value !== null && typeof descriptor.value === "object")
			collectIntrinsics(descriptor.value, depth);
		// Namespace objects (Math, JSON, Reflect, Intl, …) hold further constructors and functions.
		if (
			depth < 2 &&
			typeof root === "object" &&
			descriptor.value !== null &&
			typeof descriptor.value === "object" &&
			keys[i] !== "prototype"
		) {
			collectIntrinsics(descriptor.value, depth + 1);
		}
	}
	collectIntrinsics(Reflect.getPrototypeOf(root), depth);
}

{
	const names = [
		"Object",
		"Function",
		"Array",
		"Number",
		"Boolean",
		"String",
		"Symbol",
		"BigInt",
		"Date",
		"RegExp",
		"Error",
		"AggregateError",
		"EvalError",
		"RangeError",
		"ReferenceError",
		"SyntaxError",
		"TypeError",
		"URIError",
		"Map",
		"Set",
		"WeakMap",
		"WeakSet",
		"WeakRef",
		"FinalizationRegistry",
		"Promise",
		"Proxy",
		"Reflect",
		"JSON",
		"Math",
		"Atomics",
		"ArrayBuffer",
		"SharedArrayBuffer",
		"DataView",
		"Int8Array",
		"Uint8Array",
		"Uint8ClampedArray",
		"Int16Array",
		"Uint16Array",
		"Int32Array",
		"Uint32Array",
		"Float16Array",
		"Float32Array",
		"Float64Array",
		"BigInt64Array",
		"BigUint64Array",
		"Intl",
		"Iterator",
		"URL",
		"URLSearchParams",
		"TextEncoder",
		"TextDecoder",
		"AbortController",
		"AbortSignal",
		"EventTarget",
		"Event",
		"Blob",
		"Headers",
		"Request",
		"Response",
		"FormData",
		"Buffer",
		"ReadableStream",
		"WritableStream",
		"TransformStream",
		"MessageChannel",
		"MessagePort",
		"BroadcastChannel"
	];
	for (const name of names) {
		const value = globalThis[name];
		if (value !== undefined) collectIntrinsics(value);
	}
	// The intrinsics no global names: iterator, generator and async prototypes.
	const hidden = [
		Object.getPrototypeOf(Int8Array),
		Object.getPrototypeOf([][Symbol.iterator]()),
		Object.getPrototypeOf(new Map()[Symbol.iterator]()),
		Object.getPrototypeOf(new Set()[Symbol.iterator]()),
		Object.getPrototypeOf(""[Symbol.iterator]()),
		Object.getPrototypeOf(/x/[Symbol.matchAll](""))
	];
	const generator = function* () {};
	const asyncFunction = async function () {};
	const asyncGenerator = async function* () {};
	hidden.push(Object.getPrototypeOf(generator), Object.getPrototypeOf(generator.prototype), Object.getPrototypeOf(asyncFunction));
	hidden.push(Object.getPrototypeOf(asyncGenerator), Object.getPrototypeOf(asyncGenerator.prototype));
	for (const value of hidden) collectIntrinsics(value);
}

/**
 * Whether a function is one the engine or Node provides, by identity — never by what its source text says.
 * @param {*} fn - The function.
 * @returns {boolean} True for a built-in.
 */
export const isIntrinsicFunction = (fn) => typeof fn === "function" && weakSetHas(INTRINSIC_FUNCTIONS, fn);

/**
 * Whether an object is a built-in prototype (or other built-in object), by identity.
 * @param {*} value - The object.
 * @returns {boolean} True for a built-in.
 */
export const isIntrinsicObject = (value) =>
	value !== null && (typeof value === "object" || typeof value === "function") && weakSetHas(INTRINSIC_PROTOTYPES, value);

/**
 * Whether a value is a native promise, by its internal slot rather than anything the value or its prototype says.
 * @type {(value: *) => boolean}
 */
export const isPromise = globalThis.process?.getBuiltinModule?.("node:util")?.types?.isPromise ?? ((value) => value instanceof SafePromise);
