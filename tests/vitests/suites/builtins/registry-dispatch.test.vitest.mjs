/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/registry-dispatch.test.vitest.mjs
 *	@Date: 2026-11-30T21:16:29-08:00 (1796102189)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T15:20:52-08:00 (1796167252)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview builtins-registry: `front()` and records, mark-first dispatch through every wrapper shape (receiver
 * methods and getters, arg0 statics, classifiers, constructors) and the wrappers' likeness to the natives.
 * @module tests/vitests/suites/builtins/registry-dispatch
 */

import util from "node:util";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createBuiltinsRegistry } from "#helpers/builtins-registry";
import { FAMILIES } from "./registry-families.mjs";

const NATIVE = {
	Map,
	Date,
	DataView,
	Uint8Array,
	Int8Array,
	mapGet: Map.prototype.get,
	toString: Object.prototype.toString,
	isView: ArrayBuffer.isView,
	load: Atomics.load
};

let registry;
let token;
beforeAll(() => {
	registry = createBuiltinsRegistry(FAMILIES);
	token = registry.acquire();
});
afterAll(() => {
	registry.release(token);
});

/**
 * A front over `target` whose record answers from `raw` with the native members, counting calls.
 * @param {object} raw - The object the record acts on.
 * @param {string|undefined} kind - What the record reports.
 * @returns {{front: object, log: Array<Array<*>>}} The front and its call log.
 */
function frontOver(raw, kind) {
	const log = [];
	const record = {
		call(key, args) {
			log.push(["call", key, args.length]);
			const [host, name] = key === "Map.prototype.get" ? [Map.prototype, "get"] : [null, null];
			if (key === "Map.prototype.get") return registry.original(host, name).value.apply(raw, args);
			if (key === "Map.prototype.size") return registry.original(Map.prototype, "size").get.call(raw);
			if (key === "Date.prototype.getTime") return registry.original(Date.prototype, "getTime").value.call(raw);
			if (key === "Atomics.load") return registry.original(Atomics, "load").value(raw, args[1]);
			return registry.UNHANDLED;
		},
		construct(name, args, newTarget) {
			log.push(["construct", name, newTarget]);
			const Native = registry.original(globalThis, name).value;
			return Reflect.construct(Native, [raw, ...Array.prototype.slice.call(args, 1)], newTarget);
		},
		kind() {
			log.push(["kind"]);
			return kind;
		}
	};
	return { front: registry.front({}, {}, record), log };
}

describe("builtins-registry > front", () => {
	it("returns a Proxy answered by its record", () => {
		const raw = new NATIVE.Map([["k", 1]]);
		const { front, log } = frontOver(raw, "Map");
		expect(util.types.isProxy(front)).toBe(true);
		expect(Map.prototype.get.call(front, "k")).toBe(1);
		expect(Object.getOwnPropertyDescriptor(Map.prototype, "size").get.call(front)).toBe(1);
		expect(log.filter((entry) => entry[0] === "call").map((entry) => entry[1])).toEqual(["Map.prototype.get", "Map.prototype.size"]);
	});

	it("falls back to the native refusal for a key the record declines", () => {
		const { front } = frontOver(new NATIVE.Map(), "Map");
		expect(() => Map.prototype.has.call(front, "k")).toThrow(TypeError);
	});

	it("never answers for an object it did not make", () => {
		const { front } = frontOver(new NATIVE.Map([["k", 1]]), "Map");
		const plain = new Proxy(new NATIVE.Map([["k", 1]]), {});
		expect(() => Map.prototype.get.call(plain, "k")).toThrow(TypeError);
		expect(Map.prototype.get.call(new NATIVE.Map([["k", 2]]), "k")).toBe(2);
		expect(() => Map.prototype.get.call({}, "k")).toThrow(TypeError);
		expect(Object.prototype.toString.call(front)).toBe("[object Map]");
		expect(NATIVE.toString.call(front)).toBe("[object Object]");
		expect(Object.prototype.toString.call({})).toBe("[object Object]");
		expect(Object.prototype.toString.call(new Proxy(new NATIVE.Date(), {}))).toBe("[object Object]");
	});

	it("validates the record once and reads nothing off it during a brand call", () => {
		let reads = 0;
		const record = {
			get call() {
				reads++;
				return () => 7;
			}
		};
		const front = registry.front({}, {}, record);
		expect(reads).toBe(1);
		expect(Map.prototype.get.call(front, "x")).toBe(7);
		expect(Map.prototype.get.call(front, "y")).toBe(7);
		expect(reads).toBe(1);
		expect(() => registry.front({}, {}, { call: 1 })).toThrow(TypeError);
		expect(() => registry.front({}, {}, null)).toThrow(TypeError);
		expect(() => registry.front(1, {}, {})).toThrow(TypeError);
	});

	it("runs no trap of the front during a brand call", () => {
		const trapped = [];
		const handler = new Proxy(
			{},
			{
				get(_, trap) {
					trapped.push(trap);
					return undefined;
				}
			}
		);
		const front = registry.front({}, handler, { call: () => 1, kind: () => "Date" });
		trapped.length = 0;
		expect(Date.prototype.getTime.call(front)).toBe(1);
		expect(Object.prototype.toString.call(front)).toBe("[object Date]");
		expect(trapped).toEqual([]);
	});

	it("never runs a getter on Object.prototype during a brand call", () => {
		const symbol = Symbol("planted");
		let ran = 0;
		Object.defineProperty(Object.prototype, symbol, {
			configurable: true,
			get() {
				ran++;
				return 1;
			}
		});
		try {
			const front = registry.front({}, {}, { call: () => 2, kind: () => "Map" });
			expect(Map.prototype.get.call(front, "k")).toBe(2);
			expect(Object.prototype.toString.call(front)).toBe("[object Map]");
			expect(ran).toBe(0);
		} finally {
			delete Object.prototype[symbol];
		}
	});
});

describe("builtins-registry > classifiers", () => {
	it("answers from the kind table, and ignores a kind outside it", () => {
		const u8 = registry.front({}, {}, { kind: () => "Uint8Array" });
		const err = registry.front({}, {}, { kind: () => "Error" });
		const odd = registry.front({}, {}, { kind: () => "Nonsense" });
		expect(ArrayBuffer.isView(u8)).toBe(true);
		expect(ArrayBuffer.isView(err)).toBe(false);
		expect(ArrayBuffer.isView(odd)).toBe(false);
		expect(Object.prototype.toString.call(u8)).toBe("[object Uint8Array]");
		expect(Object.prototype.toString.call(err)).toBe("[object Error]");
		expect(Object.prototype.toString.call(odd)).toBe("[object Object]");
		const tag = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), Symbol.toStringTag).get;
		expect(tag.call(u8)).toBe("Uint8Array");
		expect(tag.call(err)).toBe(undefined);
		expect(tag.call(new NATIVE.Uint8Array(1))).toBe("Uint8Array");
		if (typeof Error.isError === "function") {
			expect(Error.isError(err)).toBe(true);
			expect(Error.isError(u8)).toBe(false);
		}
		expect(ArrayBuffer.isView(new NATIVE.DataView(new ArrayBuffer(1)))).toBe(true);
		expect(Object.prototype.toString.call(null)).toBe("[object Null]");
	});

	it("dispatches an arg0 static on its first argument", () => {
		const raw = new Int32Array(new SharedArrayBuffer(8));
		raw[1] = 9;
		const { front } = frontOver(raw, "Int32Array");
		expect(Atomics.load(front, 1)).toBe(9);
		expect(Atomics.load(raw, 1)).toBe(9);
		expect(() => NATIVE.load(front, 1)).toThrow(TypeError);
	});
});

describe("builtins-registry > constructors", () => {
	it("builds over a buffer front through the record, and copies over anything else", () => {
		const ab = new ArrayBuffer(4);
		new NATIVE.Uint8Array(ab)[0] = 5;
		const { front, log } = frontOver(ab, "ArrayBuffer");
		const view = new Uint8Array(front);
		expect(view[0]).toBe(5);
		expect(log.some((entry) => entry[0] === "construct" && entry[1] === "Uint8Array")).toBe(true);
		const dv = new DataView(front);
		expect(dv.getUint8(0)).toBe(5);
		const typed = frontOver(new NATIVE.Uint8Array([1, 2]), "Uint8Array");
		expect(() => new Uint8Array(typed.front)).not.toThrow();
		expect(typed.log.some((entry) => entry[0] === "construct")).toBe(false);
	});

	it("builds a real Date from the time a Date front reports", () => {
		const raw = new NATIVE.Date(1234567);
		const { front } = frontOver(raw, "Date");
		const copy = new Date(front);
		expect(copy).toBeInstanceOf(NATIVE.Date);
		expect(NATIVE.Date.prototype.getTime.call(copy)).toBe(1234567);
	});

	it("behaves as the native for plain arguments", () => {
		expect(new Uint8Array(3).length).toBe(3);
		expect(new Uint8Array([1, 2, 3])[2]).toBe(3);
		expect(new Uint8Array(new ArrayBuffer(8), 2, 3).length).toBe(3);
		expect(new Uint8Array(new ArrayBuffer(8), 2).length).toBe(6);
		expect(new Uint8Array()).toBeInstanceOf(NATIVE.Uint8Array);
		expect(Object.getPrototypeOf(new Uint8Array(1))).toBe(NATIVE.Uint8Array.prototype);
		expect(new Uint8Array(1)).toBeInstanceOf(Uint8Array);
		expect(() => Uint8Array(1)).toThrow(TypeError);
		expect(typeof Date()).toBe("string");
		expect(new Date(2020, 1, 2, 3, 4, 5, 6).getMilliseconds()).toBe(6);
		expect(Number.isNaN(new Date(undefined).getTime())).toBe(true);
		expect(Math.abs(new Date().getTime() - NATIVE.Date.now())).toBeLessThan(1000);
		const u8 = new Uint8Array([1, 2, 3, 4]);
		expect(Object.getPrototypeOf(u8.slice(1))).toBe(NATIVE.Uint8Array.prototype);
		expect(Object.getPrototypeOf(u8.subarray(1))).toBe(NATIVE.Uint8Array.prototype);
		expect(Uint8Array.from([1, 2])).toBeInstanceOf(NATIVE.Uint8Array);
		expect(Uint8Array.of(1, 2).length).toBe(2);
	});

	it("supports subclasses made before, during and after a cycle", () => {
		class During extends Uint8Array {}
		const d = new During(2);
		expect(d).toBeInstanceOf(During);
		expect(d).toBeInstanceOf(NATIVE.Uint8Array);
		expect(d.slice(0)).toBeInstanceOf(During);
		class Before extends NATIVE.Uint8Array {}
		expect(new Before(1)).toBeInstanceOf(Uint8Array);
	});

	it("matches the native's shape", () => {
		for (const name of ["Date", "DataView", "Uint8Array", "Int8Array"]) {
			const W = globalThis[name];
			const N = NATIVE[name];
			expect(W).not.toBe(N);
			expect(W.name).toBe(N.name);
			expect(W.length).toBe(N.length);
			expect(Reflect.ownKeys(W)).toEqual(Reflect.ownKeys(N));
			expect(Object.getPrototypeOf(W)).toBe(Object.getPrototypeOf(N));
			const proto = Object.getOwnPropertyDescriptor(W, "prototype");
			const nativeProto = Object.getOwnPropertyDescriptor(N, "prototype");
			expect(proto.value).toBe(nativeProto.value);
			expect([proto.writable, proto.enumerable, proto.configurable]).toEqual([
				nativeProto.writable,
				nativeProto.enumerable,
				nativeProto.configurable
			]);
			expect(util.types.isProxy(W)).toBe(false);
		}
		expect(Uint8Array.BYTES_PER_ELEMENT).toBe(1);
		expect(typeof Date.now()).toBe("number");
		expect(Date.UTC(1970, 0, 1)).toBe(0);
	});

	it("copies statics as data properties, and keeps an assignment through the wrapper on the wrapper", () => {
		const descriptor = Object.getOwnPropertyDescriptor(Date, "now");
		expect(descriptor).toEqual(Object.getOwnPropertyDescriptor(NATIVE.Date, "now"));
		const original = NATIVE.Date.now;
		Date.now = () => 42;
		try {
			expect(Date.now()).toBe(42);
			expect(NATIVE.Date.now).toBe(original);
		} finally {
			Date.now = original;
		}
		expect(Date.now).toBe(original);
	});
});

describe("builtins-registry > wrapper fidelity", () => {
	it("gives every wrapped method and getter the native's name, length and own keys, and no constructibility", () => {
		const hosts = [Map.prototype, Set.prototype, Date.prototype, DataView.prototype, ArrayBuffer, Atomics];
		let seen = 0;
		for (const host of hosts) {
			for (const key of Reflect.ownKeys(host)) {
				if (key === "constructor") continue;
				const descriptor = Object.getOwnPropertyDescriptor(host, key);
				for (const slot of ["value", "get"]) {
					const fn = descriptor[slot];
					if (typeof fn !== "function" || !registry.isWrapper(fn)) continue;
					seen++;
					const native = registry.engineOf(fn);
					expect(fn.name, String(key)).toBe(native.name);
					expect(fn.length, String(key)).toBe(native.length);
					expect(Reflect.ownKeys(fn)).toEqual(Reflect.ownKeys(native));
					expect(Object.getPrototypeOf(fn)).toBe(Function.prototype);
					expect(() => new fn()).toThrow(TypeError);
				}
			}
		}
		expect(seen).toBeGreaterThan(20);
		expect(registry.engineOf(NATIVE.mapGet)).toBe(NATIVE.mapGet);
	});

	it("keeps the descriptor flags each key had", () => {
		const wrapped = Object.getOwnPropertyDescriptor(Map.prototype, "get");
		const native = registry.original(Map.prototype, "get");
		expect([wrapped.writable, wrapped.enumerable, wrapped.configurable]).toEqual([native.writable, native.enumerable, native.configurable]);
	});
});
