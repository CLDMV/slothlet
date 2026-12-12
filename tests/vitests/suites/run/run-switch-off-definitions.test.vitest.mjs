/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-switch-off-definitions.test.vitest.mjs
 *	@Date: 2026-12-09T16:10:00-08:00 (1796861400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T20:19:31-08:00 (1796876371)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Two answers that hold with the internal borrow switch off (#936, stage 1a): a member defined fixed and
 * writable on an instance's node describes the value a write left, and the browser's generator detection takes an object
 * for a generator only when the engine's own steps run it.
 * @module tests/vitests/suites/run/run-switch-off-definitions
 */

import path from "node:path";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { isGeneratorLike } from "#helpers/platform-host";

const BASE = path.resolve("api_tests", "api_test_936_borrow", "api");

describe("a member fixed writable on the instance describes the value a write left (#936)", () => {
	for (const mode of ["eager"]) {
		for (const runtime of ["async", "live"]) {
			it(`${mode}/${runtime}: the description and a read agree after a write`, async () => {
				const api = await slothlet({ base: BASE, mode, runtime, silent: true });
				try {
					const node = api.data.obj;
					Object.defineProperty(node, "x", { value: 1, configurable: false, writable: true, enumerable: true });
					expect(Reflect.set(node, "x", 2)).toBe(true);
					const described = Object.getOwnPropertyDescriptor(node, "x");
					expect(described.configurable).toBe(false);
					expect([node.x, described.value]).toEqual([2, 2]);
				} finally {
					await api.shutdown();
				}
			}, 60000);
		}
	}
});

describe("a member defined fixed and writable takes a write on a plain object, and is refused on a folder, in eager mode at once and in lazy mode by the load (#936)", () => {
	const ORDER = path.resolve("api_tests", "api_test_lazy_folder_order");
	const answer = (target) => {
		Object.defineProperty(target, "name", { value: "x", configurable: false, writable: true });
		let threw = false;
		try {
			target.name = 8;
		} catch {
			threw = true;
		}
		return { threw, value: target.name, descriptor: Object.getOwnPropertyDescriptor(target, "name") };
	};
	for (const runtime of ["async", "live"]) {
		for (const mode of ["eager", "lazy"]) {
			it(`${mode}/${runtime}: a plain object takes it and reads 8; a folder refuses the definition`, async () => {
				const api = await slothlet({ base: ORDER, mode, runtime, silent: true });
				try {
					const plain = answer({});
					expect(plain).toEqual({
						threw: false,
						value: 8,
						descriptor: { value: 8, writable: true, enumerable: false, configurable: false }
					});
					// A folder is api structure: a definition that fixes a member of it is refused, and the folder stays open.
					let seen = "queued";
					try {
						Object.defineProperty(api.ns.sub, "name", { value: "x", configurable: false, writable: true });
					} catch (error) {
						seen = error.code;
					}
					if (seen === "queued") await expect(Promise.resolve(api.ns.sub)).rejects.toMatchObject({ code: "LAZY_WRITE_REFUSED" });
					else expect(seen).toBe("API_STRUCTURE_CLOSE_REFUSED");
					expect(Object.isExtensible(api.ns.sub)).toBe(true);
				} finally {
					await api.shutdown();
				}
			}, 60000);
		}
	}
});

describe("the browser's generator detection takes only an object the engine's steps run (#936)", () => {
	const generatorPrototype = Object.getPrototypeOf(function* () {}).prototype;
	const asyncGeneratorPrototype = Object.getPrototypeOf(async function* () {}).prototype;
	const protos = [generatorPrototype, asyncGeneratorPrototype];

	it("answers true for a generator and an async generator", () => {
		expect(isGeneratorLike((function* () {})(), protos)).toBe(true);
		expect(isGeneratorLike((async function* () {})(), protos)).toBe(true);
	});
	it("answers false for what is not an object", () => {
		for (const value of [null, undefined, 1, "g", () => {}]) expect(isGeneratorLike(value, protos)).toBe(false);
	});
	it("answers false for an object inheriting a generator prototype with its own steps", () => {
		const own = Object.create(generatorPrototype, { next: { value: () => ({ done: true, value: 1 }) } });
		expect(isGeneratorLike(own, protos)).toBe(false);
		const viaChain = Object.create(Object.create(generatorPrototype, { return: { value: () => ({ done: true }) } }));
		expect(isGeneratorLike(viaChain, protos)).toBe(false);
		const getter = Object.create(generatorPrototype, { throw: { get: () => () => 1 } });
		expect(isGeneratorLike(getter, protos)).toBe(false);
	});
	it("does not run a getter of the value", () => {
		let ran = false;
		const probe = Object.create(generatorPrototype, {
			next: {
				get() {
					ran = true;
					return () => 1;
				}
			}
		});
		expect(isGeneratorLike(probe, protos)).toBe(false);
		expect(ran).toBe(false);
	});
});

describe("a value the browser's check takes for a generator on its prototypes alone steps as the raw value does (#936)", () => {
	// On Node the engine's brand check tells a real generator from an object that only inherits a generator function's
	// prototype, so this one is handed out as an ordinary object; the stand-in a browser makes for it must throw the same error.
	function* genFn() {}
	const stepError = (value) => {
		try {
			value.next();
		} catch (error) {
			return [error.constructor.name, error.message];
		}
		return null;
	};
	it("throws the TypeError the raw value throws", async () => {
		const raw = Object.create(genFn.prototype);
		const expected = stepError(raw);
		expect(expected?.[0]).toBe("TypeError");
		const api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true });
		try {
			const handed = await api.slothlet.context.run({}, async () => Object.create(genFn.prototype));
			expect(stepError(handed)).toEqual(expected);
		} finally {
			await api.shutdown();
		}
	}, 60000);
});
