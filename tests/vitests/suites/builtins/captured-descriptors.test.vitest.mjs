/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/captured-descriptors.test.vitest.mjs
 *	@Date: 2026-11-30T22:15:03-08:00 (1796105703)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:32:27-08:00 (1796106747)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What slothlet captures at load, taken through the registry: a brand-family member is the language's own
 * even when a copy loads while the registry's wrappers are installed; any other member is read as it is, Part A entry
 * points included. `Function.prototype.toString` answers a registry wrapper with the text of the function it wraps.
 *
 * @description
 * The registry is the realm's, created from slothlet's own family table when the worker first loads slothlet; its
 * wrappers are installed here, and a second evaluation of `helpers/intrinsics` is loaded while they are. The natives are
 * taken when this file loads, before the wrappers go up.
 * @module tests/vitests/suites/builtins/captured-descriptors
 */

import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { REGISTRY_KEY } from "#helpers/builtins-registry";
import { internalLibPath } from "../../setup/internal-resolve.mjs";

/** The natives, taken before the registry exists. */
const NATIVE = {
	mapGet: Map.prototype.get,
	dateGetTime: Date.prototype.getTime,
	dateNow: Date.now,
	Date,
	Uint8Array,
	DataView,
	toString: Function.prototype.toString
};
const TEXT = {
	mapGet: NATIVE.toString.call(Map.prototype.get),
	sizeGetter: NATIVE.toString.call(Object.getOwnPropertyDescriptor(Map.prototype, "size").get),
	Uint8Array: NATIVE.toString.call(Uint8Array),
	Date: NATIVE.toString.call(Date),
	isView: NATIVE.toString.call(ArrayBuffer.isView)
};

let registry;
let token;
let intrinsics;
let functionSource;

beforeAll(async () => {
	intrinsics = await import("#helpers/intrinsics");
	registry = intrinsics.builtinsRegistry;
	token = registry.acquire();
	functionSource = await import("#helpers/function-source-context");
});

afterAll(() => {
	functionSource?.disableFunctionSourcePatching();
	registry?.release(token);
});

describe("captured descriptors > the registry", () => {
	it("is the one on the global, shared with intrinsics", () => {
		expect(globalThis[REGISTRY_KEY]).toBe(registry);
		expect(intrinsics.builtinsRegistry).toBe(registry);
		expect(registry.status().installed).toBe(true);
		expect(Map.prototype.get).not.toBe(NATIVE.mapGet);
		expect(globalThis.Date).not.toBe(NATIVE.Date);
	});
});

describe("captured descriptors > capturedDescriptor", () => {
	it("answers a brand-family key with the language's own descriptor while wrappers are installed", () => {
		expect(intrinsics.capturedDescriptor(Map.prototype, "get").value).toBe(NATIVE.mapGet);
		expect(intrinsics.capturedDescriptor(Date.prototype, "getTime").value).toBe(NATIVE.dateGetTime);
		expect(intrinsics.capturedDescriptor(globalThis, "Date").value).toBe(NATIVE.Date);
		// the host may be the installed constructor wrapper
		expect(intrinsics.capturedDescriptor(globalThis.Date, "now").value).toBe(NATIVE.dateNow);
	});

	it("reads any other key as it is, Part A entry points included", () => {
		const standIn = {
			toString() {
				return "stand-in";
			}
		}.toString;
		const held = Object.getOwnPropertyDescriptor(Function.prototype, "toString");
		Object.defineProperty(Function.prototype, "toString", { ...held, value: standIn });
		try {
			expect(intrinsics.capturedDescriptor(Function.prototype, "toString").value).toBe(standIn);
		} finally {
			Object.defineProperty(Function.prototype, "toString", held);
		}
		expect(intrinsics.capturedDescriptor(Array.prototype, "includes").value).toBe(Array.prototype.includes);
		expect(intrinsics.capturedDescriptor(globalThis, "structuredClone").value).toBe(globalThis.structuredClone);
		expect(intrinsics.capturedDescriptor(Map.prototype, "noSuchMember")).toBe(undefined);
	});
});

describe("captured descriptors > a copy loaded while the wrappers are installed", () => {
	it("captures the language's own members and constructors", async () => {
		const copies = [await import(`${pathToFileURL(internalLibPath("helpers/intrinsics.mjs")).href}?copy=installed`)];
		for (const copy of copies) {
			expect(copy.PrototypeFunctions.Map.get).toBe(NATIVE.mapGet);
			expect(copy.PrototypeFunctions.Date.getTime).toBe(NATIVE.dateGetTime);
			expect(copy.Date).toBe(NATIVE.Date);
			expect(copy.Uint8Array).toBe(NATIVE.Uint8Array);
			expect(copy.DataView).toBe(NATIVE.DataView);
			expect(copy.Dates.now).toBe(NATIVE.dateNow);
			expect(copy.MapMethods.get(new Map([[1, 2]]), 1)).toBe(2);
		}
	});
});

describe("captured descriptors > function source of the registry's wrappers", () => {
	it("answers the text of the function a registry wrapper wraps while the patch is installed", () => {
		functionSource.enableFunctionSourcePatching();
		expect(registry.isWrapper(Map.prototype.get)).toBe(true);
		expect(Function.prototype.toString.call(Map.prototype.get)).toBe(TEXT.mapGet);
		expect(Function.prototype.toString.call(Object.getOwnPropertyDescriptor(Map.prototype, "size").get)).toBe(TEXT.sizeGetter);
		expect(Function.prototype.toString.call(ArrayBuffer.isView)).toBe(TEXT.isView);
		expect(String(Uint8Array)).toBe(TEXT.Uint8Array);
		expect(`${Date}`).toBe(TEXT.Date);
	});

	it("leaves every other function's text as the language gives it", () => {
		functionSource.enableFunctionSourcePatching();
		function sample() {
			return 1;
		}
		expect(Function.prototype.toString.call(sample)).toBe(NATIVE.toString.call(sample));
		expect(Function.prototype.toString.call(Math.max)).toBe(NATIVE.toString.call(Math.max));
	});
});
