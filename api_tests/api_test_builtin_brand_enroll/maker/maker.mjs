/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_enroll/maker/maker.mjs
 *	@Date: 2026-11-30T21:14:51-08:00 (1796102091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T02:13:36-08:00 (1796120016)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The maker: a module that makes Proxies of its own through the process-wide registry's `front`.
 *
 * @description
 * Module code can read the registry like any copy can, so it can make a Proxy built-ins answer for. What that Proxy
 * may and may not answer is the design's residual (Q1, B11): only Proxies made through `front` are ever answered for.
 * Every function returns plain data (booleans, strings, arrays of them) so the test compares answers, not objects.
 * @module api_test_builtin_brand_enroll/maker
 */
import { self } from "@cldmv/slothlet/runtime";

const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

/** The kinds a record names, and an unknown one. */
export const KINDS = ["Uint8Array", "DataView", "ArrayBuffer", "Map", "Date", "Error", "Unknown kind"];

/**
 * Run a call and report its answer or its thrown value in plain data.
 * @param {Function} fn - The call.
 * @returns {{value?: *, error?: {name: string}}} What it gave.
 */
function outcome(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { error: { name: error?.name } };
	}
}

/**
 * Whether the registry is there.
 * @returns {boolean} Whether it is.
 */
export function hasRegistry() {
	return typeof globalThis[REGISTRY] === "object" && globalThis[REGISTRY] !== null;
}

/**
 * Brand calls on a Proxy the maker made with `front` and a record of its own.
 * @returns {object} The answers.
 */
export function ownFront() {
	const registry = globalThis[REGISTRY];
	const get = registry.front({}, {}, { call: (key, args) => [key, ...args], kind: () => "Map" });
	const byKind = {};
	for (const kind of KINDS) {
		const front = registry.front({}, {}, { kind: () => kind });
		byKind[kind] = {
			isView: ArrayBuffer.isView(front),
			isError: typeof Error.isError === "function" ? Error.isError(front) : null,
			tag: Object.prototype.toString.call(front)
		};
	}
	return { get: outcome(() => Map.prototype.get.call(get, "k")), byKind };
}

/**
 * The typed-array members a record serves on a real typed array, by canonical key (`"%TypedArray%.prototype.<name>"`):
 * the member as the language defines it, read when this file loads.
 * @type {Map<string, Function>}
 */
const TYPED_MEMBERS = (() => {
	const proto = Object.getPrototypeOf(Uint8Array.prototype);
	const members = new Map();
	for (const key of Reflect.ownKeys(proto)) {
		if (typeof key !== "string" || key === "constructor") continue;
		const descriptor = Reflect.getOwnPropertyDescriptor(proto, key);
		const fn = typeof descriptor.value === "function" ? descriptor.value : descriptor.get;
		if (typeof fn === "function") members.set(`%TypedArray%.prototype.${key}`, fn);
	}
	return members;
})();

/**
 * Run the language's typed-array member a canonical key names on `target`; undefined for a key it doesn't know.
 * @param {Uint8Array} target - The array.
 * @param {string} key - The canonical key.
 * @param {ArrayLike<*>} args - The arguments.
 * @returns {*} The member's answer, or undefined.
 */
function nativeCall(target, key, args) {
	const fn = TYPED_MEMBERS.get(key);
	return fn === undefined ? undefined : Reflect.apply(fn, target, Array.from(args));
}

/**
 * `new Uint8Array(front)` for a front naming a buffer kind and for one naming a typed-array kind.
 * @returns {object} Whether the record's construct ran, and what the constructor gave.
 */
export function construct() {
	const registry = globalThis[REGISTRY];
	const made = new Uint8Array([5, 6]);
	let bufferConstructs = 0;
	const buffer = registry.front(
		{},
		{},
		{
			kind: () => "ArrayBuffer",
			construct: () => {
				bufferConstructs++;
				return made;
			}
		}
	);
	const fromBuffer = new Uint8Array(buffer);
	let viewConstructs = 0;
	const target = new Uint8Array([7, 8]);
	const view = registry.front(
		target,
		{},
		{
			kind: () => "Uint8Array",
			// The language's member on the maker's own array, as a front over an object its maker holds answers (the
			// constructor iterates the front through these).
			call: (key, args) => nativeCall(target, key, args) ?? registry.UNHANDLED,
			construct: () => {
				viewConstructs++;
				return made;
			}
		}
	);
	const fromView = outcome(() => {
		const copy = new Uint8Array(view);
		return { values: [...copy], shared: copy.buffer === target.buffer, isMade: copy === made };
	});
	return { bufferConstructs, fromBufferIsMade: fromBuffer === made, viewConstructs, fromView };
}

/**
 * Brand answers on objects the maker did not make through `front`, before and after it makes fronts over them.
 * @returns {object} The answers, before and after.
 */
export function others() {
	const registry = globalThis[REGISTRY];
	const realMap = new Map([["a", 1]]);
	const proxy = new Proxy(new Map([["a", 1]]), {});
	const plainObject = {};
	const ask = () => ({
		realMap: outcome(() => Map.prototype.get.call(realMap, "a")),
		proxy: outcome(() => Map.prototype.get.call(proxy, "a")),
		plainObject: outcome(() => Map.prototype.get.call(plainObject, "a")),
		ownerMap: outcome(() => Map.prototype.get.call(self.owner.map, "a")),
		objectTag: Object.prototype.toString.call({}),
		proxyTag: Object.prototype.toString.call(proxy)
	});
	const before = ask();
	const answer = { call: () => "answered", kind: () => "Map" };
	for (const target of [realMap, proxy, plainObject, self.owner.map]) registry.front(target, {}, answer);
	return { before, after: ask() };
}
