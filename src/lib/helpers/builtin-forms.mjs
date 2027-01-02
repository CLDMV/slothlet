/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/builtin-forms.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T21:28:57-08:00 (1796880537)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the language itself gives a value, read without running any of its code: the form `util.inspect` gives a function, whether a member is inherited from the language's own prototypes, and the `name` / `length` every function has.
 * @module @cldmv/slothlet/helpers/builtin-forms
 * @internal
 */
import { EventEmitter, util } from "#helpers/platform";
import { Buffer, functionSource, Map, Reflect, RegExpMethods, Set, setFrom, SetMethods, Symbol } from "#helpers/intrinsics";

/**
 * The language's own prototypes an object or function inherits from.
 * @type {Set<object>}
 */
// The functions are made only to read their prototypes; none is ever called.
const BUILTIN_PROTOTYPES = setFrom([
	Reflect.getPrototypeOf({}),
	Reflect.getPrototypeOf(/* v8 ignore next */ function () {}),
	Reflect.getPrototypeOf(/* v8 ignore next */ async function () {}),
	Reflect.getPrototypeOf(/* v8 ignore next */ function* () {}),
	Reflect.getPrototypeOf(/* v8 ignore next */ async function* () {})
]);

/**
 * The prototypes the language and the platform give every realm: each global constructor's `prototype` (the ones
 * under a global namespace object such as `Intl` too), the prototypes of functions, generators and iterators, Node's
 * `Buffer` and `EventEmitter`, and every prototype above those. Read once, as this file loads; a member is read only when it is a data member, so no
 * getter runs. Code anywhere reaches these from `globalThis` already, so handing one out as it is gives no one more
 * than it has.
 * @type {Set<object>}
 */
const LANGUAGE_PROTOTYPES = (() => {
	const found = setFrom([]);
	const addChain = (prototype) => {
		for (let at = prototype; at !== null && (typeof at === "object" || typeof at === "function"); at = Reflect.getPrototypeOf(at)) {
			if (SetMethods.has(found, at)) return;
			SetMethods.add(found, at);
		}
	};
	const addConstructors = (holder, depth) => {
		const keys = Reflect.ownKeys(holder);
		for (let index = 0; index < keys.length; index++) {
			const held = Reflect.getOwnPropertyDescriptor(holder, keys[index]);
			if (held === undefined || !("value" in held)) continue;
			const value = held.value;
			if (typeof value === "function") {
				const prototype = Reflect.getOwnPropertyDescriptor(value, "prototype");
				if (prototype !== undefined && "value" in prototype && prototype.value !== null && typeof prototype.value === "object")
					addChain(prototype.value);
				addChain(Reflect.getPrototypeOf(value));
			} else if (depth === 0 && value !== null && typeof value === "object" && value !== globalThis) addConstructors(value, 1);
		}
	};
	addConstructors(globalThis, 0);
	// The functions are made only to read the prototypes of what they make; none of their bodies does anything.
	const samples = [
		/* v8 ignore next */ function () {},
		/* v8 ignore next */ async function () {},
		/* v8 ignore next */ function* () {},
		/* v8 ignore next */ async function* () {}
	];
	for (let index = 0; index < samples.length; index++) addChain(Reflect.getPrototypeOf(samples[index]));
	addChain(Reflect.getPrototypeOf(samples[2]()));
	addChain(Reflect.getPrototypeOf(samples[3]()));
	addChain(Reflect.getPrototypeOf([][Symbol.iterator]()));
	addChain(Reflect.getPrototypeOf(new Map().entries()));
	addChain(Reflect.getPrototypeOf(new Set().values()));
	addChain(Reflect.getPrototypeOf(""[Symbol.iterator]()));
	addChain(Reflect.getPrototypeOf(/a/[Symbol.matchAll]("")));
	// The platform's classes a global getter or a builtin module gives (Node's `Buffer`, `EventEmitter`), as slothlet took them.
	for (let index = 0, list = [Buffer, EventEmitter]; index < list.length; index++) {
		const prototype = typeof list[index] === "function" ? Reflect.getOwnPropertyDescriptor(list[index], "prototype") : undefined;
		if (prototype !== undefined && "value" in prototype) addChain(prototype.value);
	}
	return found;
})();

/**
 * Whether `prototype` is one the language or the platform gives every realm (see `LANGUAGE_PROTOTYPES`): `Object.prototype`,
 * `Array.prototype`, `Function.prototype`, a generator's or an iterator's prototype, a global class's `prototype`.
 * @param {*} prototype - The prototype.
 * @returns {boolean} True for one of them.
 * @example
 * isLanguagePrototype(Array.prototype); // true
 * isLanguagePrototype(class {}.prototype); // false
 */
export function isLanguagePrototype(prototype) {
	return SetMethods.has(LANGUAGE_PROTOTYPES, prototype);
}

/**
 * Whether a name an object does not hold itself is one it inherits from the language's own prototypes, not from one
 * placed between them.
 * @param {object|Function} target - The object.
 * @param {string} prop - The name.
 * @returns {boolean} True when the nearest holder of `prop` is one of the language's own prototypes.
 */
export function inheritsBuiltin(target, prop) {
	let holder = Reflect.getPrototypeOf(target);
	while (holder !== null && !Reflect.getOwnPropertyDescriptor(holder, prop)) holder = Reflect.getPrototypeOf(holder);
	return holder !== null && SetMethods.has(BUILTIN_PROTOTYPES, holder);
}

/**
 * Whether `descriptor` is the `name` or `length` the language gives every function: a string or number value, not
 * writable and not enumerable. A `name` getter, or an enumerable one the module assigned, is the module's own.
 * @param {PropertyKey} prop - The member's key.
 * @param {PropertyDescriptor|undefined} descriptor - The function's own descriptor for it.
 * @returns {boolean} True when the language gave it.
 *
 * @example
 * isLanguageNameDescriptor("length", Reflect.getOwnPropertyDescriptor(function add(a, b) {}, "length")); // true
 */
export function isLanguageNameDescriptor(prop, descriptor) {
	if (prop !== "name" && prop !== "length") return false;
	if (!descriptor || !("value" in descriptor) || descriptor.writable || descriptor.enumerable) return false;
	return typeof descriptor.value === (prop === "name" ? "string" : "number");
}

/**
 * The form `util.inspect` gives a function (`[Function: name]`, `[class Name]`, `[AsyncFunction: name]`, …), made
 * without running any of it: its source is read by the language's own `toString`, and its name only from a data
 * descriptor of a function that is not a Proxy.
 * @param {Function} fn - The function.
 * @returns {string} Its form.
 */
export function codeLabel(fn) {
	const isProxy = util.types.isProxy(fn);
	const name = isProxy ? "" : dataName(fn);
	const named = name === "" ? " (anonymous)" : null;
	if (!isProxy && RegExpMethods.exec(/^class[\s{]/, functionSource(fn)) !== null) {
		// As util.inspect gives it: the class it extends, by that class's own name.
		const parent = Reflect.getPrototypeOf(fn);
		const parentName = typeof parent === "function" && !util.types.isProxy(parent) ? dataName(parent) : "";
		return `[class${named ?? ` ${name}`}${parentName ? ` extends ${parentName}` : ""}]`;
	}
	const async = util.types.isAsyncFunction(fn);
	const kind = util.types.isGeneratorFunction(fn)
		? async
			? "AsyncGeneratorFunction"
			: "GeneratorFunction"
		: async
			? "AsyncFunction"
			: "Function";
	return `[${kind}${named ?? `: ${name}`}]`;
}

/**
 * A function's own `name` when it is a data property holding a string, read by its descriptor so no getter runs.
 * @param {Function} fn - A function that is not a Proxy.
 * @returns {string} The name, empty when there is none.
 */
export function dataName(fn) {
	const descriptor = Reflect.getOwnPropertyDescriptor(fn, "name");
	return typeof descriptor?.value === "string" ? descriptor.value : "";
}
