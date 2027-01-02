/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_accessor_refuse/lib/steps.mjs
 *	@Date: 2026-12-21T13:51:42-08:00 (1797889902)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T17:27:48-08:00 (1798853268)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The steps the accessor rows run on a node and on its plain-JS twin: the definitions, the routes
 * that make them, and what each member reports afterwards. The host side and the modules run the same code, so a
 * row compares answers, never a stored expectation.
 */

const SEEN = "__accessorRefuseSeen";

/** The getter the definitions supply. @returns {string} Always `"got"`. */
export function G() {
	return "got";
}

/** A second getter, for redefinitions of a member that has one. @returns {string} Always `"got2"`. */
export function G2() {
	return "got2";
}

/**
 * The setter the definitions supply.
 * @param {*} value - What was written.
 * @returns {void}
 */
export function S(value) {
	globalThis[SEEN] = value;
}

/** @returns {*} What the last supplied setter was given. */
export function seen() {
	return globalThis[SEEN];
}

/** Forget what the supplied setter was given. @returns {void} */
export function forget() {
	delete globalThis[SEEN];
}

/** The nodes of the fixture, one per kind. */
export const NODES = ["obj", "fn", "cls", "inst", "arr", "ns"];

/** The definitions that supply a getter or a setter and fix the member. */
export const REFUSED_SPECS = ["get+fix", "set+fix", "both+fix", "get+fix+hidden", "get+undefined-set+fix"];

/** The definitions that supply a function and leave `configurable` out, which the language takes as `false` for a member that is new. */
export const MISSING_SPECS = ["get+missing", "set+missing", "both+missing"];

/** The partial definitions of an accessor a node holds. */
export const PARTIAL_SPECS = ["fix", "fix+hidden", "enumerable", "empty", "set-undefined+fix"];

/** The definitions that leave the member working while permissions are on. */
export const ALLOWED_SPECS = ["fix", "set-undefined+fix", "undefined+fix", "get", "both", "fix+hidden"];

/**
 * A definition by name.
 * @param {string} name - One of the names above.
 * @returns {object} A fresh descriptor.
 */
export function specOf(name) {
	switch (name) {
		case "get+fix":
			return { get: G, configurable: false };
		case "set+fix":
			return { set: S, configurable: false };
		case "both+fix":
			return { get: G, set: S, enumerable: true, configurable: false };
		case "get+fix+hidden":
			return { get: G, enumerable: false, configurable: false };
		case "get+undefined-set+fix":
			return { get: G, set: undefined, configurable: false };
		case "get+missing":
			return { get: G };
		case "set+missing":
			return { set: S };
		case "both+missing":
			return { get: G, set: S, enumerable: true };
		case "both+config":
			return { get: G, set: S, configurable: true };
		case "get2":
			return { get: G2 };
		case "data+fix":
			return { value: 1, writable: true, enumerable: true, configurable: false };
		case "fix":
			return { configurable: false };
		case "hide":
			return { enumerable: false };
		case "fix+hidden":
			return { enumerable: false, configurable: false };
		case "set-undefined+fix":
			return { set: undefined, configurable: false };
		case "undefined+fix":
			return { get: undefined, set: undefined, configurable: false };
		case "enumerable":
			return { enumerable: true };
		case "empty":
			return {};
		case "get":
			return { get: G };
		case "both":
			return { get: G, set: S, enumerable: true, configurable: true };
		default:
			throw new Error(`unknown definition ${name}`);
	}
}

/**
 * A key by name: a string, or a symbol for a name starting `@@`.
 * @param {string} name - The name.
 * @returns {string|symbol} The key.
 */
export function keyOf(name) {
	return name.startsWith("@@") ? Symbol.for(`accessor-refuse-${name.slice(2)}`) : name;
}

/**
 * Make a definition by one of the routes.
 * @param {object} node - The node, or the plain twin.
 * @param {string|symbol} key - The member.
 * @param {object} descriptor - The definition.
 * @param {"defineProperty"|"defineProperties"|"reflect"} how - The route.
 * @returns {*} What the route answered, or `{ threw, typeError }`.
 */
export function make(node, key, descriptor, how) {
	try {
		if (how === "defineProperties") return Object.defineProperties(node, { [key]: descriptor }) === node;
		if (how === "reflect") return Reflect.defineProperty(node, key, descriptor);
		return Object.defineProperty(node, key, descriptor) === node;
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw", typeError: error instanceof TypeError };
	}
}

/**
 * What a function is, by identity against the supplied ones.
 * @param {*} fn - The function or `undefined`.
 * @returns {string} `undefined`, `G`, `S` or `other`.
 */
function fnKind(fn) {
	return fn === undefined ? "undefined" : fn === G ? "G" : fn === S ? "S" : "other";
}

/**
 * What a member holds, as its description says.
 * @param {object} node - The node, or the plain twin.
 * @param {string|symbol} key - The member.
 * @returns {object|null} The description, or `null` when the member is not there.
 */
export function shape(node, key) {
	const d = Object.getOwnPropertyDescriptor(node, key);
	if (d === undefined) return null;
	const out = { enumerable: d.enumerable, configurable: d.configurable };
	if ("value" in d) {
		out.writable = d.writable;
		out.value = typeof d.value === "object" || typeof d.value === "function" ? typeof d.value : d.value;
	} else {
		out.get = fnKind(d.get);
		out.set = fnKind(d.set);
	}
	return out;
}

/**
 * The same shape without the identity of the functions, for a member another side defined.
 * @param {object} node - The node.
 * @param {string|symbol} key - The member.
 * @returns {object|null} The description.
 */
export function looseShape(node, key) {
	const out = shape(node, key);
	if (out === null || !("get" in out)) return out;
	return { ...out, get: out.get === "undefined" ? "undefined" : "fn", set: out.set === "undefined" ? "undefined" : "fn" };
}

/**
 * Run a step and answer what it returned or what it threw.
 * @param {function(): *} step - The step.
 * @returns {*} The answer, or `{ threw }`.
 */
export function attempt(step) {
	try {
		return step();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw", typeError: error instanceof TypeError };
	}
}

/**
 * What the node does with the member after a definition: read, write, list, describe, delete.
 * @param {object} node - The node, or the plain twin.
 * @param {string|symbol} key - The member.
 * @returns {object} Each step's answer.
 */
export function after(node, key) {
	forget();
	const out = {};
	out.read = attempt(() => node[key]);
	out.write = attempt(() => {
		node[key] = 11;
		return [seen(), typeof node[key]];
	});
	out.listed = Object.keys(node).includes(typeof key === "string" ? key : "");
	out.shape = attempt(() => shape(node, key));
	out.deleted = attempt(() => delete node[key]);
	return out;
}

/**
 * The plain twin of a node kind, with the same members the fixture has.
 * @param {string} kind - One of `NODES`.
 * @returns {object} A fresh object.
 */
export function twinOf(kind) {
	const accessor = {
		get() {
			return this.x;
		},
		set(value) {
			this.x = value;
		},
		enumerable: true,
		configurable: true
	};
	const many = (target) => {
		for (let i = 0; i < 40; i++) Object.defineProperty(target, `p${i}`, accessor);
		return target;
	};
	switch (kind) {
		case "obj":
			return many({
				x: 7,
				get ax() {
					return this.x;
				},
				set ax(value) {
					this.x = value;
				}
			});
		case "fn": {
			const fn = function fn() {
				return "fn";
			};
			fn.x = 7;
			Object.defineProperty(fn, "ax", accessor);
			return many(fn);
		}
		case "cls":
			return many(
				class Holder {
					static x = 7;
					static get ax() {
						return this.x;
					}
					static set ax(value) {
						this.x = value;
					}
				}
			);
		case "inst": {
			const inst = new (class Holder {})();
			inst.x = 7;
			Object.defineProperty(inst, "ax", accessor);
			return many(inst);
		}
		case "arr": {
			const list = ["a", "b"];
			list.x = 7;
			Object.defineProperty(list, "ax", accessor);
			return many(list);
		}
		case "ns":
			return { a: { x: 7 }, b: { x: 8 } };
		default:
			throw new Error(`unknown node ${kind}`);
	}
}

/**
 * A denied reader's handling of a member's description: what it gets, and what calling the halves answers.
 * @param {object} node - The node as the reader holds it.
 * @param {string|symbol} key - The member.
 * @returns {object} What the reader got and what each half answered.
 */
export function handedOut(node, key) {
	forget();
	const out = {};
	const d = attempt(() => Object.getOwnPropertyDescriptor(node, key));
	out.described = d === undefined ? "none" : d !== null && d.threw !== undefined ? d : "descriptor";
	if (out.described !== "descriptor") return out;
	out.get = d.get === undefined ? "none" : attempt(() => d.get.call(node));
	out.set = d.set === undefined ? "none" : attempt(() => (d.set.call(node, "zz"), seen()));
	return out;
}

/** The definitions that name a value or `writable` over a member that is an accessor: 30 combinations. */
export const DATA_DESCRIPTORS = (() => {
	const out = [];
	for (const value of [undefined, 5]) {
		for (const writable of [undefined, true, false]) {
			if (value === undefined && writable === undefined) continue;
			for (const enumerable of [undefined, true, false]) {
				for (const configurable of [undefined, false]) {
					const d = {};
					if (value !== undefined) d.value = value;
					if (writable !== undefined) d.writable = writable;
					if (enumerable !== undefined) d.enumerable = enumerable;
					if (configurable !== undefined) d.configurable = configurable;
					out.push(d);
				}
			}
		}
	}
	return out;
})();

/**
 * Define a member again from what the node describes it as holding: the described getter, getter and setter, the
 * whole description, or `{ configurable: false }`.
 * @param {object} node - The node, or the plain twin.
 * @param {string|symbol} key - The member.
 * @param {"fix"|"get"|"both"|"whole"} what - What to repeat.
 * @returns {*} What the definition answered, or `{ threw }`.
 */
export function again(node, key, what) {
	const d = Object.getOwnPropertyDescriptor(node, key);
	const spec =
		what === "get" ? { get: d.get } : what === "both" ? { get: d.get, set: d.set } : what === "whole" ? { ...d } : { configurable: false };
	return make(node, key, spec, "defineProperty");
}
