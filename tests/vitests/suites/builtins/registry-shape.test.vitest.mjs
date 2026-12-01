/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/registry-shape.test.vitest.mjs
 *	@Date: 2026-11-30T21:14:51-08:00 (1796102091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:34:58-08:00 (1796103298)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview builtins-registry: the registry object, how a copy joins it, and the two snapshot tiers: `original()`
 * answers only brand-family keys, `isOriginal()` answers both tiers and never hands a function out.
 * @module tests/vitests/suites/builtins/registry-shape
 */

import { describe, it, expect, afterEach } from "vitest";
import {
	createBuiltinsRegistry,
	joinBuiltinsRegistry,
	REGISTRY_KEY,
	TIER2_KEYS,
	KINDS,
	canonicalKey,
	accessClasses
} from "#helpers/builtins-registry";
import { FAMILIES, MAP_ONLY } from "./registry-families.mjs";

const MEMBERS = ["original", "isOriginal", "engineOf", "isWrapper", "front", "acquire", "release", "status"];

const tokens = [];
afterEach(() => {
	while (tokens.length) {
		const [registry, token] = tokens.pop();
		registry.release(token);
	}
});

describe("builtins-registry > shape", () => {
	it("is a frozen null-prototype object with the shape-1 members", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		expect(Object.getPrototypeOf(registry)).toBe(null);
		expect(Object.isFrozen(registry)).toBe(true);
		expect(registry.shape).toBe(1);
		for (const name of MEMBERS) expect(typeof registry[name]).toBe("function");
		expect(Object.isFrozen(registry.UNHANDLED)).toBe(true);
		expect(Object.getPrototypeOf(registry.UNHANDLED)).toBe(null);
		expect(registry.kinds).toEqual(KINDS);
	});

	it("names its own file", () => {
		const registry = createBuiltinsRegistry(MAP_ONLY);
		expect(registry.file).toMatch(/\/src\/lib\/helpers\/builtins-registry\.mjs$/);
	});

	it("has members that are not constructible and ignore this", () => {
		const registry = createBuiltinsRegistry(MAP_ONLY);
		for (const name of MEMBERS) {
			expect(() => new registry[name]()).toThrow(TypeError);
			expect(Object.hasOwn(registry[name], "prototype")).toBe(false);
		}
		const status = registry.status;
		expect(status.call({})).toEqual(registry.status());
	});

	it("refuses define, delete and assign", () => {
		const registry = createBuiltinsRegistry(MAP_ONLY);
		expect(Reflect.defineProperty(registry, "original", { value: () => 1 })).toBe(false);
		expect(Reflect.deleteProperty(registry, "front")).toBe(false);
		expect(Reflect.set(registry, "shape", 2)).toBe(false);
	});

	it("is published once on the global, own and locked, and later joins take it", () => {
		const first = joinBuiltinsRegistry(FAMILIES);
		const descriptor = Object.getOwnPropertyDescriptor(globalThis, REGISTRY_KEY);
		expect(REGISTRY_KEY).toBe(Symbol.for("cldmv.slothlet.builtins"));
		expect(descriptor.value).toBe(first);
		expect(descriptor.writable).toBe(false);
		expect(descriptor.enumerable).toBe(false);
		expect(descriptor.configurable).toBe(false);
		expect(joinBuiltinsRegistry(MAP_ONLY)).toBe(first);
	});

	it("reports canonical keys and access classes as the family files give them", () => {
		expect(canonicalKey("Map.prototype", "get")).toBe("Map.prototype.get");
		expect(canonicalKey("Map.prototype", Symbol.iterator)).toBe("Map.prototype[Symbol.iterator]");
		expect(canonicalKey("TypedArray.prototype", "at")).toBe("%TypedArray%.prototype.at");
		const classes = accessClasses(FAMILIES);
		expect(Object.getPrototypeOf(classes)).toBe(null);
		expect(classes["Map.prototype.get"]).toBe("read");
		expect(classes["Map.prototype.size"]).toBe("read");
		expect(classes["Map.prototype[Symbol.iterator]"]).toBe("read");
		expect(classes["Atomics.store"]).toBe("arg0-write");
		expect(classes["Object.prototype.toString"]).toBe("classifier");
	});

	it("rejects a family entry with an unknown access class or constructor", () => {
		expect(() => createBuiltinsRegistry([[{ host: "Map.prototype", wrap: { get: "peek" } }]])).toThrow(TypeError);
		expect(() => createBuiltinsRegistry([[{ constructor: "Map" }]])).toThrow(TypeError);
	});
});

describe("builtins-registry > snapshot tiers", () => {
	it("answers a brand-family key with a frozen copy of the native descriptor", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		const descriptor = registry.original(Map.prototype, "get");
		expect(descriptor.value).toBe(Object.getOwnPropertyDescriptor(Map.prototype, "get").value);
		expect(Object.isFrozen(descriptor)).toBe(true);
		expect(Object.getPrototypeOf(descriptor)).toBe(null);
		expect(registry.original(Map.prototype, "size").get).toBe(Object.getOwnPropertyDescriptor(Map.prototype, "size").get);
		expect(registry.original(globalThis, "Uint8Array").value).toBe(Uint8Array);
		expect(registry.original(Date, "now").value).toBe(Date.now);
		expect(registry.original(Map, "groupBy").value).toBe(Map.groupBy);
		const iteratorProto = Object.getPrototypeOf(new Map().entries());
		expect(registry.original(iteratorProto, "next").value).toBe(iteratorProto.next);
	});

	it("keeps answering the native while its wrappers are installed", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		const nativeGet = Map.prototype.get;
		const NativeDate = Date;
		tokens.push([registry, registry.acquire()]);
		expect(Map.prototype.get).not.toBe(nativeGet);
		expect(registry.original(Map.prototype, "get").value).toBe(nativeGet);
		expect(registry.original(globalThis, "Date").value).toBe(NativeDate);
		// a constructor wrapper names its native's members
		expect(registry.original(Date, "now").value).toBe(NativeDate.now);
	});

	it("never answers a key outside the brand families", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		expect(registry.original(Function.prototype, "toString")).toBe(undefined);
		expect(registry.original(globalThis, "Function")).toBe(undefined);
		expect(registry.original(globalThis, "eval")).toBe(undefined);
		expect(registry.original(Promise.prototype, "then")).toBe(undefined);
		expect(registry.original(globalThis, "structuredClone")).toBe(undefined);
		expect(registry.original(Object.prototype, "hasOwnProperty")).toBe(undefined);
		expect(registry.original(Error, "captureStackTrace")).toBe(undefined);
		expect(registry.original({}, "x")).toBe(undefined);
		expect(registry.original(null, "x")).toBe(undefined);
	});

	it("never hands out a Part A entry point, by any key of the tier-2 list", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		const resolved = registry.status().tier2;
		expect(resolved).toBeGreaterThan(20);
		for (const [host, key] of TIER2_KEYS) {
			expect(typeof host).toBe("string");
			expect(typeof key).toBe("string");
		}
		const vm = process.getBuiltinModule("node:vm");
		for (const [host, key, value] of [
			[Function.prototype, "toString", Function.prototype.toString],
			[globalThis, "Function", Function],
			[globalThis, "eval", eval],
			[vm, "runInThisContext", vm.runInThisContext],
			[Promise.prototype, "then", Promise.prototype.then],
			[globalThis, "structuredClone", structuredClone],
			[globalThis, "queueMicrotask", queueMicrotask],
			[globalThis, "setTimeout", setTimeout]
		]) {
			expect(registry.original(host, key)).toBe(undefined);
			expect(registry.isOriginal(host, key, value)).toBe(true);
			expect(registry.isOriginal(host, key, function () {})).toBe(false);
			expect(registry.engineOf(value)).toBe(value);
		}
	});

	it("answers isOriginal for brand keys too, and only for the native", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		expect(registry.isOriginal(Map.prototype, "get", Map.prototype.get)).toBe(true);
		expect(registry.isOriginal(Map.prototype, "size", Object.getOwnPropertyDescriptor(Map.prototype, "size").get)).toBe(true);
		expect(registry.isOriginal(Map.prototype, "get", Map.prototype.set)).toBe(false);
		expect(registry.isOriginal({}, "get", Map.prototype.get)).toBe(false);
	});

	it("is a pure-data reader of the family table: the table may be changed afterwards", () => {
		const table = [[{ host: "Map.prototype", wrap: { get: "read" } }]];
		const registry = createBuiltinsRegistry(table);
		table[0][0].wrap.get = "write";
		table[0][0].host = "Set.prototype";
		tokens.push([registry, registry.acquire()]);
		expect(registry.isWrapper(Map.prototype.get)).toBe(true);
		expect(registry.isWrapper(Set.prototype.has)).toBe(false);
	});
});
