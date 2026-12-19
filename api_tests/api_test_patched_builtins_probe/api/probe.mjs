/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_patched_builtins_probe/api/probe.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:00:00-08:00 (1796112000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own file looking at the patched built-ins: what it can read off them, and a replacement of
 * its own for each, carrying the symbols slothlet's wrappers once named what they wrap.
 * @module api_test_patched_builtins_probe/probe
 */

/** The symbols read and forged. */
const SYMBOLS = ["slothlet.clone.original", "slothlet.functionSource.original", "slothlet.promise.originalThen"];

/** Where the functions planted under the forged symbols log their calls: shared by every copy in the process. */
const LOG = Symbol.for("slothlet-test.patched-builtins.planted");

/**
 * The members looked at: where each lives, its key and its label.
 * @returns {Array<{label: string, host: object, key: string}>} The members.
 */
function members() {
	return [
		{ label: "structuredClone", host: globalThis, key: "structuredClone" },
		{ label: "Function.prototype.toString", host: Function.prototype, key: "toString" },
		{ label: "Promise.prototype.then", host: Promise.prototype, key: "then" }
	];
}

/**
 * What this file reads off each member as installed: for every symbol, the type of `member[Symbol.for(name)]` and of
 * its own descriptor's value, and the own keys of the member that hold a function.
 * @returns {Object<string, {read: Object<string, string>, own: Object<string, string>, functionKeys: Array<string>}>}
 * What was found.
 */
export function markers() {
	const out = {};
	for (const { label, host, key } of members()) {
		const member = host[key];
		const read = {};
		const own = {};
		for (const name of SYMBOLS) {
			const symbol = Symbol.for(name);
			read[name] = typeof member[symbol];
			own[name] = typeof Object.getOwnPropertyDescriptor(member, symbol)?.value;
		}
		const functionKeys = Reflect.ownKeys(member)
			.filter((own) => typeof Object.getOwnPropertyDescriptor(member, own)?.value === "function")
			.map(String);
		out[label] = { read, own, functionKeys };
	}
	return out;
}

/**
 * Replace each member with a function of this file's that passes the call on to what was there, carrying a chain of
 * the forged symbols: the replacement names a middle function, which names a planted one. The planted function logs
 * every call it gets (in `globalThis[Symbol.for("slothlet-test.patched-builtins.planted")]`) and passes it on too.
 * @returns {Object<string, string>} How each replacement ended: `"installed"`, or the error.
 */
export function forge() {
	if (!Array.isArray(globalThis[LOG])) globalThis[LOG] = [];
	const log = globalThis[LOG];
	const out = {};
	for (const { label, host, key } of members()) {
		const held = Object.getOwnPropertyDescriptor(host, key);
		const previous = held.value;
		const pass = (extra) =>
			({
				[key](...args) {
					extra?.();
					return Reflect.apply(previous, this, args);
				}
			})[key];
		const planted = pass(() => log.push(label));
		const middle = pass();
		const forged = pass();
		for (const name of SYMBOLS) {
			Object.defineProperty(middle, Symbol.for(name), { value: planted });
			Object.defineProperty(forged, Symbol.for(name), { value: middle });
		}
		try {
			Object.defineProperty(host, key, { ...held, value: forged });
			out[label] = host[key] === forged ? "installed" : "not installed";
		} catch (error) {
			out[label] = error?.code ?? String(error);
		}
	}
	return out;
}
