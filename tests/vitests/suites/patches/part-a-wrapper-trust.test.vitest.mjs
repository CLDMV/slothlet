/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/patches/part-a-wrapper-trust.test.vitest.mjs
 *	@Date: 2026-11-30T22:15:16-08:00 (1796105716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:33:28-08:00 (1796106808)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Part A wrappers carry no marker of their own, and one is taken for the language's function only when
 * what it wrapped at birth is the language's own (the registry's `isOriginal`); one born over anything else is judged as
 * code.
 * @module tests/vitests/suites/patches/part-a-wrapper-trust
 */

import { describe, it, expect, afterEach } from "vitest";
import { enableFunctionSourcePatching, disableFunctionSourcePatching, isFunctionSourcePatch } from "#helpers/function-source-context";
import { enablePromisePatching, disablePromisePatching, engineThenOf } from "#helpers/promise-context";
import { enableClonePatching, disableClonePatching } from "#helpers/clone-context";

const NATIVE = {
	toString: Function.prototype.toString,
	then: Promise.prototype.then,
	structuredClone: globalThis.structuredClone
};

const restores = [];
afterEach(() => {
	disableFunctionSourcePatching();
	disablePromisePatching();
	disableClonePatching();
	while (restores.length) restores.pop()();
});

/**
 * Put a pass-through stand-in in place of a member, restored after the test.
 * @param {object} host - The host.
 * @param {string} key - The member's key.
 * @returns {Function} The stand-in.
 */
function standIn(host, key) {
	const held = Object.getOwnPropertyDescriptor(host, key);
	const below = held.value;
	const fn = {
		[key](...args) {
			return Reflect.apply(below, this, args);
		}
	}[key];
	Object.defineProperty(host, key, { ...held, value: fn });
	restores.push(() => Object.defineProperty(host, key, held));
	return fn;
}

describe("Part A wrappers > no marker", () => {
	it("installs wrappers with no symbol-keyed member of their own", () => {
		enableFunctionSourcePatching();
		enablePromisePatching();
		enableClonePatching();
		for (const [installed, native] of [
			[Function.prototype.toString, NATIVE.toString],
			[Promise.prototype.then, NATIVE.then],
			[globalThis.structuredClone, NATIVE.structuredClone]
		]) {
			expect(installed).not.toBe(native);
			const symbols = (fn) => Reflect.ownKeys(fn).filter((key) => typeof key === "symbol");
			expect(symbols(installed)).toEqual(symbols(native));
		}
		expect(Function.prototype.toString[Symbol.for("slothlet.functionSource.original")]).toBe(undefined);
		expect(Promise.prototype.then[Symbol.for("slothlet.promise.originalThen")]).toBe(undefined);
		expect(globalThis.structuredClone[Symbol.for("slothlet.clone.original")]).toBe(undefined);
	});
});

describe("Part A wrappers > trusted only over the original", () => {
	it("takes a wrapper born over the language's function for that function", () => {
		enableFunctionSourcePatching();
		enablePromisePatching();
		expect(isFunctionSourcePatch(Function.prototype.toString)).toBe(true);
		expect(engineThenOf(Promise.prototype.then)).toBe(NATIVE.then);
	});

	it("judges a wrapper born over anything else as code", () => {
		standIn(Function.prototype, "toString");
		const thenStandIn = standIn(Promise.prototype, "then");
		enableFunctionSourcePatching();
		enablePromisePatching();
		const toStringWrapper = Function.prototype.toString;
		const thenWrapper = Promise.prototype.then;
		expect(thenWrapper).not.toBe(thenStandIn);
		expect(isFunctionSourcePatch(toStringWrapper)).toBe(false);
		expect(engineThenOf(thenWrapper)).toBe(null);
		expect(engineThenOf(thenStandIn)).toBe(null);
		// the wrappers still pass calls through
		function sample() {
			return 1;
		}
		expect(Function.prototype.toString.call(sample)).toBe(NATIVE.toString.call(sample));
	});
});
