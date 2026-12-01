/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/front-records.test.vitest.mjs
 *	@Date: 2026-11-30T22:25:00-08:00 (1796106300)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:30:44-08:00 (1796106644)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview brand-record: the records slothlet's fronts are enrolled with, over a registry of the test's own.
 * @description
 * `recordKit(registry, access)` makes fronts the way every construction site does (`enrollFront`, `delegateFront`),
 * over a registry made from the registry suites' family table and installed for the file. Rows: a front with no
 * registry is a plain Proxy; an object route runs the snapshot's member on the object with the route's gate, barrier
 * and holding; a member of another kind gets the language's refusal; a delegating front answers through the front it
 * stands for (a receiver passed as argument 0 included) and declines for anything else; `answer` takes a whole call;
 * `registryKind` tells kinds by their slots.
 * @module tests/vitests/suites/builtins/front-records
 */

import util from "node:util";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { accessClasses, createBuiltinsRegistry } from "#helpers/builtins-registry";
import { objectRoute, recordKit, registryKind } from "#handlers/unified-wrapper/brand-record";
import { FAMILIES } from "./registry-families.mjs";

let registry;
let token;
let kit;

beforeAll(() => {
	registry = createBuiltinsRegistry(FAMILIES);
	token = registry.acquire();
	kit = recordKit(registry, accessClasses(FAMILIES));
});

afterAll(() => {
	registry.release(token);
});

/**
 * Run a call and report its answer or what it threw.
 * @param {Function} fn - The call.
 * @returns {{value?: *, error?: string}} What it gave.
 */
function outcome(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { error: error?.constructor?.name };
	}
}

describe("brand-record > no registry", () => {
	it("makes a plain Proxy with no record", () => {
		const plain = recordKit(null, {});
		const front = plain.enrollFront(new Map([["k", 1]]), {}, () => {
			throw new Error("a route is never made without a registry");
		});
		expect(util.types.isProxy(front)).toBe(true);
		expect(plain.recordOf(front)).toBeUndefined();
		expect(outcome(() => Map.prototype.get.call(front, "k"))).toEqual({ error: "TypeError" });
	});
});

describe("brand-record > object route", () => {
	it("runs the language's member on the object with the route's gate, barrier and holding", () => {
		const map = new Map([["k", { n: 1 }]]);
		const log = [];
		const front = kit.enrollFront({}, {}, () =>
			objectRoute({
				raw: () => map,
				gate: (prop, access) => log.push(["gate", prop, access]),
				barrier: (prop, access) => log.push(["barrier", prop, access]),
				hold: (value) => (value !== null && typeof value === "object" ? { held: value } : value)
			})
		);
		expect(Map.prototype.get.call(front, "k")).toEqual({ held: map.get("k") });
		expect(Object.getOwnPropertyDescriptor(Map.prototype, "size").get.call(front)).toBe(1);
		Map.prototype.set.call(front, "j", 2);
		expect(map.get("j")).toBe(2);
		expect(log).toEqual([
			["gate", "get", "read"],
			["barrier", "get", "read"],
			["gate", "size", "read"],
			["gate", "set", "write"],
			["barrier", "set", "write"]
		]);
	});

	it("runs the member as the registry captured it, not what a module put on the prototype since", () => {
		const map = new Map([["k", 1]]);
		const front = kit.enrollFront({}, {}, objectRoute({ raw: () => map }));
		const installed = Object.getOwnPropertyDescriptor(Map.prototype, "has");
		const seen = [];
		Object.defineProperty(Map.prototype, "has", {
			...installed,
			value(key) {
				seen.push(this);
				return Reflect.apply(installed.value, this, [key]);
			}
		});
		try {
			expect(Map.prototype.has.call(front, "k")).toBe(true);
		} finally {
			Object.defineProperty(Map.prototype, "has", installed);
		}
		expect(seen).toEqual([front]);
	});

	it("gives the language's refusal for a member of another kind, and for an object that is no built-in", () => {
		const front = kit.enrollFront({}, {}, objectRoute({ raw: () => new Map() }));
		expect(outcome(() => Date.prototype.getTime.call(front))).toEqual({ error: "TypeError" });
		const plain = kit.enrollFront({}, {}, objectRoute({ raw: () => ({}) }));
		expect(outcome(() => Map.prototype.get.call(plain, "k"))).toEqual({ error: "TypeError" });
	});

	it("reports the kind of what the route stands for now", () => {
		let raw = new Map();
		const front = kit.enrollFront({}, {}, objectRoute({ raw: () => raw }));
		expect(kit.recordOf(front).kind()).toBe("Map");
		raw = new Date(0);
		expect(kit.recordOf(front).kind()).toBe("Date");
		expect(Date.prototype.getTime.call(front)).toBe(0);
	});
});

describe("brand-record > delegating fronts", () => {
	it("answers through the front it stands for, with that front as argument 0", () => {
		const map = new Map([["k", 1]]);
		const target = kit.enrollFront({}, {}, objectRoute({ raw: () => map }));
		const delegate = kit.delegateFront({}, {}, () => target);
		expect(Map.prototype.get.call(delegate, "k")).toBe(1);
		expect(kit.recordOf(delegate).kind()).toBe("Map");
		const bytes = new Int32Array([5]);
		const seen = [];
		const bytesFront = kit.enrollFront(
			{},
			{},
			{
				kind: () => "Int32Array",
				static: (entry, args) => {
					seen.push(args[0]);
					return Reflect.apply(entry.fn, undefined, [bytes, ...Array.prototype.slice.call(args, 1)]);
				}
			}
		);
		const bytesDelegate = kit.delegateFront({}, {}, () => bytesFront);
		expect(Atomics.load(bytesDelegate, 0)).toBe(5);
		expect(seen).toEqual([bytesFront]);
	});

	it("declines for a value no front of the kit stands for, and for itself", () => {
		let to = new Map([["k", 1]]);
		const delegate = kit.delegateFront({}, {}, () => to);
		expect(outcome(() => Map.prototype.get.call(delegate, "k"))).toEqual({ error: "TypeError" });
		to = undefined;
		expect(outcome(() => Map.prototype.get.call(delegate, "k"))).toEqual({ error: "TypeError" });
		expect(kit.recordOf(delegate).kind()).toBeUndefined();
		const self = kit.delegateFront({}, {}, () => self);
		expect(outcome(() => Map.prototype.get.call(self, "k"))).toEqual({ error: "TypeError" });
	});

	it("forwards a route's whole call through answer", () => {
		const seen = [];
		const front = kit.enrollFront(
			{},
			{},
			{
				kind: () => "Map",
				answer: (key, args) => {
					seen.push([key, ...Array.from(args)]);
					return "answered";
				}
			}
		);
		expect(Map.prototype.get.call(front, "k")).toBe("answered");
		expect(seen).toEqual([["Map.prototype.get", "k"]]);
	});
});

describe("brand-record > registryKind", () => {
	it.each([
		[new Map(), "Map"],
		[new Set(), "Set"],
		[new WeakMap(), "WeakMap"],
		[new WeakSet(), "WeakSet"],
		[new WeakRef({}), "WeakRef"],
		[new Date(0), "Date"],
		[/x/, "RegExp"],
		[new RangeError("x"), "Error"],
		[new ArrayBuffer(1), "ArrayBuffer"],
		[new SharedArrayBuffer(1), "SharedArrayBuffer"],
		[new DataView(new ArrayBuffer(1)), "DataView"],
		[new Uint8Array(1), "Uint8Array"],
		[new BigInt64Array(1), "BigInt64Array"],
		[Object(1), "Number"],
		[Object("s"), "String"],
		[Object(true), "Boolean"],
		[Object(Symbol("s")), "Symbol"],
		[Object(1n), "BigInt"]
	])("tells %o as %s", (value, kind) => {
		expect(registryKind(value)).toBe(kind);
	});

	it("answers undefined for a Proxy, a look-alike and a primitive", () => {
		expect(registryKind(new Proxy(new Map(), {}))).toBeUndefined();
		expect(registryKind({ [Symbol.toStringTag]: "Map" })).toBeUndefined();
		expect(registryKind(Object.create(Map.prototype))).toBeUndefined();
		expect(registryKind(1)).toBeUndefined();
		expect(registryKind(null)).toBeUndefined();
	});
});
