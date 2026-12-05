/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/registry-lifetime.test.vitest.mjs
 *	@Date: 2026-11-30T21:15:46-08:00 (1796102146)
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
 * @fileoverview builtins-registry: tokens, the install/uninstall state machine, re-entry, the per-unit journal and
 * what uninstall restores (only keys it changed and that still hold its wrapper).
 * @module tests/vitests/suites/builtins/registry-lifetime
 */

import v8 from "node:v8";
import vm from "node:vm";
import { describe, it, expect, afterEach } from "vitest";
import { createBuiltinsRegistry } from "#helpers/builtins-registry";
import { FAMILIES, MAP_ONLY } from "./registry-families.mjs";

const live = [];
afterEach(() => {
	while (live.length) {
		const [registry, token] = live.pop();
		registry.release(token);
	}
});

/**
 * Every own descriptor of the hosts the fixture families touch, keyed by host label and key.
 * @returns {Map<string, PropertyDescriptor>} The descriptors.
 */
function snapshotHosts() {
	const TypedArray = Object.getPrototypeOf(Uint8Array);
	const hosts = {
		"Map.prototype": Map.prototype,
		"Set.prototype": Set.prototype,
		"Date.prototype": Date.prototype,
		"ArrayBuffer.prototype": ArrayBuffer.prototype,
		"%TypedArray%.prototype": TypedArray.prototype,
		"DataView.prototype": DataView.prototype,
		ArrayBuffer,
		Error,
		"Object.prototype": Object.prototype,
		Atomics,
		"Uint8Array.prototype": Uint8Array.prototype,
		"Date": Date
	};
	const out = new Map();
	// the global's bindings the constructor units swap (other code adds unrelated keys to the global at any time)
	for (const name of ["Date", "DataView", "Uint8Array", "Int8Array", "Uint8ClampedArray", "Int16Array", "Float64Array", "BigInt64Array"])
		out.set(`globalThis|${name}`, Object.getOwnPropertyDescriptor(globalThis, name));
	for (const [label, host] of Object.entries(hosts)) {
		for (const key of Reflect.ownKeys(host)) out.set(`${label}|${String(key)}`, Object.getOwnPropertyDescriptor(host, key));
	}
	return out;
}

describe("builtins-registry > tokens", () => {
	it("releases a live token once and nothing else", () => {
		const registry = createBuiltinsRegistry(MAP_ONLY);
		const token = registry.acquire();
		expect(Object.isFrozen(token)).toBe(true);
		expect(Object.getPrototypeOf(token)).toBe(null);
		expect(registry.release({})).toBe(false);
		expect(registry.release(Object.freeze({ __proto__: null }))).toBe(false);
		expect(registry.release(undefined)).toBe(false);
		expect(registry.release(null)).toBe(false);
		expect(registry.status().installed).toBe(true);
		expect(registry.release(token)).toBe(true);
		expect(registry.release(token)).toBe(false);
		expect(registry.status().installed).toBe(false);
	});

	it("stays installed until the last token is released, in any order", () => {
		const registry = createBuiltinsRegistry(MAP_ONLY);
		const native = Map.prototype.get;
		const a = registry.acquire();
		const b = registry.acquire({});
		const c = registry.acquire();
		expect(registry.status().cycle).toBe(1);
		registry.release(b);
		registry.release(a);
		expect(Map.prototype.get).not.toBe(native);
		registry.release(c);
		expect(Map.prototype.get).toBe(native);
		const d = registry.acquire();
		expect(registry.status().cycle).toBe(2);
		registry.release(d);
	});

	it("a token from one registry does nothing in another", () => {
		const one = createBuiltinsRegistry(MAP_ONLY);
		const two = createBuiltinsRegistry([]);
		const token = one.acquire();
		expect(two.release(token)).toBe(false);
		expect(one.release(token)).toBe(true);
	});
});

describe("builtins-registry > install and uninstall", () => {
	it("installs one wrapper per distinct original, recognised by isWrapper and engineOf", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		const native = {
			get: Map.prototype.get,
			entries: Map.prototype.entries,
			size: Object.getOwnPropertyDescriptor(Map.prototype, "size").get
		};
		live.push([registry, registry.acquire()]);
		expect(registry.isWrapper(Map.prototype.get)).toBe(true);
		expect(registry.engineOf(Map.prototype.get)).toBe(native.get);
		expect(Map.prototype[Symbol.iterator]).toBe(Map.prototype.entries);
		expect(registry.engineOf(Map.prototype.entries)).toBe(native.entries);
		const size = Object.getOwnPropertyDescriptor(Map.prototype, "size").get;
		expect(registry.isWrapper(size)).toBe(true);
		expect(registry.engineOf(size)).toBe(native.size);
		expect(registry.isWrapper(native.get)).toBe(false);
		expect(registry.engineOf(native.get)).toBe(native.get);
		expect(registry.engineOf(42)).toBe(42);
		// generic and data members stay as they are
		expect(registry.isWrapper(Date.prototype.toJSON)).toBe(false);
		expect(Object.getOwnPropertyDescriptor(Map.prototype, Symbol.toStringTag).value).toBe("Map");
		// plain code keeps working through the wrappers
		const map = new Map([[1, "a"]]);
		expect(map.get(1)).toBe("a");
		expect([...map]).toEqual([[1, "a"]]);
		expect(map.size).toBe(1);
	});

	it("restores every descriptor it changed and writes no other key", () => {
		const before = snapshotHosts();
		const registry = createBuiltinsRegistry(FAMILIES);
		const token = registry.acquire();
		expect(registry.status().installed).toBe(true);
		registry.release(token);
		const after = snapshotHosts();
		expect([...after.keys()]).toEqual([...before.keys()]);
		for (const [key, descriptor] of before) {
			const now = after.get(key);
			for (const field of ["value", "get", "set", "writable", "enumerable", "configurable"])
				expect(Object.is(now[field], descriptor[field]), `${key} ${field}`).toBe(true);
		}
	});

	it("leaves a key a third party replaced while installed, and restores the rest", () => {
		const registry = createBuiltinsRegistry(MAP_ONLY);
		const native = { get: Map.prototype.get, has: Map.prototype.has };
		const token = registry.acquire();
		const replacement = function get(key) {
			return native.get.call(this, key);
		};
		Map.prototype.get = replacement;
		registry.release(token);
		expect(Map.prototype.get).toBe(replacement);
		expect(Map.prototype.has).toBe(native.has);
		// the next cycle leaves the foreign key alone and names it
		live.push([registry, registry.acquire()]);
		expect(Map.prototype.get).toBe(replacement);
		expect(registry.status().unavailable).toContain("Map.prototype.get");
		expect(registry.isWrapper(Map.prototype.has)).toBe(true);
		registry.release(live.pop()[1]);
		Map.prototype.get = native.get;
	});

	it("adopts its own wrapper put back after count 0 and restores the native at that cycle's end", () => {
		const registry = createBuiltinsRegistry(MAP_ONLY);
		const native = Map.prototype.get;
		const token = registry.acquire();
		const wrapper = Map.prototype.get;
		registry.release(token);
		expect(Map.prototype.get).toBe(native);
		Map.prototype.get = wrapper; // someone captured it and wrote it back
		const next = registry.acquire();
		expect(Map.prototype.get).toBe(wrapper);
		expect(registry.status().unavailable).not.toContain("Map.prototype.get");
		registry.release(next);
		expect(Map.prototype.get).toBe(native);
	});

	it("keeps the same wrappers across cycles", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		let token = registry.acquire();
		const first = { get: Map.prototype.get, Date: globalThis.Date, Uint8Array: globalThis.Uint8Array };
		registry.release(token);
		token = registry.acquire();
		expect(Map.prototype.get).toBe(first.get);
		expect(globalThis.Date).toBe(first.Date);
		expect(globalThis.Uint8Array).toBe(first.Uint8Array);
		registry.release(token);
	});

	it("swaps a constructor's global binding and prototype.constructor as one unit", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		const NativeU8 = Uint8Array;
		const token = registry.acquire();
		expect(globalThis.Uint8Array).not.toBe(NativeU8);
		expect(NativeU8.prototype.constructor).toBe(globalThis.Uint8Array);
		expect(registry.engineOf(globalThis.Uint8Array)).toBe(NativeU8);
		expect(registry.isWrapper(globalThis.Uint8Array)).toBe(true);
		registry.release(token);
		expect(globalThis.Uint8Array).toBe(NativeU8);
		expect(NativeU8.prototype.constructor).toBe(NativeU8);
	});

	it("leaves both keys of a constructor unit when either holds something foreign", () => {
		const registry = createBuiltinsRegistry(FAMILIES);
		const NativeDate = Date;
		const fake = function Date() {};
		globalThis.Date = fake;
		try {
			const token = registry.acquire();
			expect(globalThis.Date).toBe(fake);
			expect(NativeDate.prototype.constructor).toBe(NativeDate);
			expect(registry.status().unavailable).toContain("globalThis.Date");
			expect(registry.isWrapper(globalThis.Uint8Array)).toBe(true);
			registry.release(token);
			expect(globalThis.Date).toBe(fake);
		} finally {
			globalThis.Date = NativeDate;
		}
	});

	it("releases a token whose holder is collected", async () => {
		v8.setFlagsFromString("--expose-gc");
		const gc = vm.runInNewContext("gc");
		const registry = createBuiltinsRegistry(MAP_ONLY);
		(() => {
			registry.acquire({ instance: true });
		})();
		expect(registry.status().installed).toBe(true);
		for (let i = 0; i < 20 && registry.status().installed; i++) {
			gc();
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(registry.status().installed).toBe(false);
	});
});

describe("builtins-registry > re-entry", () => {
	it("converges on the final count when the debug sink acquires and releases during an install", () => {
		let registry;
		let calls = 0;
		const debug = () => {
			calls++;
			registry.release(registry.acquire());
		};
		// a host with a key holding something foreign: the install writes one debug line
		const host = { get: Map.prototype.get, has: Map.prototype.has };
		const root = { Map: { prototype: host } };
		registry = createBuiltinsRegistry([[{ host: "Map.prototype", wrap: { get: "read", has: "read" } }]], { root, debug });
		host.has = function has() {};
		const outer = registry.acquire();
		expect(calls).toBeGreaterThan(0);
		expect(registry.status().installed).toBe(true);
		expect(registry.isWrapper(host.get)).toBe(true);
		expect(registry.release(outer)).toBe(true);
		expect(registry.status().installed).toBe(false);
		expect(host.get).toBe(Map.prototype.get);
	});

	it("re-installs when the debug sink acquires during an uninstall", () => {
		let registry;
		let late = null;
		const debug = (message) => {
			if (late === null && /uninstall/.test(message)) late = registry.acquire();
		};
		const host = { get: Map.prototype.get, has: Map.prototype.has };
		const root = { Map: { prototype: host } };
		registry = createBuiltinsRegistry([[{ host: "Map.prototype", wrap: { get: "read", has: "read" } }]], { root, debug });
		const token = registry.acquire();
		const foreign = function has() {};
		host.has = foreign; // uninstall leaves it and says so
		registry.release(token);
		expect(late).not.toBe(null);
		expect(registry.status().installed).toBe(true);
		expect(registry.isWrapper(host.get)).toBe(true);
		expect(host.has).toBe(foreign);
		registry.release(late);
		expect(registry.status().installed).toBe(false);
		expect(host.get).toBe(Map.prototype.get);
	});

	it("a throw from the debug sink never escapes acquire or release", () => {
		const host = { get: Map.prototype.get, has: Map.prototype.has };
		const root = { Map: { prototype: host } };
		const registry = createBuiltinsRegistry([[{ host: "Map.prototype", wrap: { get: "read", has: "read" } }]], {
			root,
			debug: () => {
				throw new Error("sink");
			}
		});
		host.has = function has() {};
		let token;
		expect(() => (token = registry.acquire())).not.toThrow();
		expect(registry.status().installed).toBe(true);
		expect(() => registry.release(token)).not.toThrow();
		expect(registry.status().installed).toBe(false);
		expect(host.get).toBe(Map.prototype.get);
	});
});

describe("builtins-registry > preflight and journal", () => {
	it("leaves a frozen host's whole unit alone and installs the others", () => {
		const dateProto = Object.freeze({ getTime: Date.prototype.getTime, setTime: Date.prototype.setTime });
		const mapProto = { get: Map.prototype.get };
		const root = { Map: { prototype: mapProto }, Date: { prototype: dateProto } };
		const registry = createBuiltinsRegistry(
			[[{ host: "Map.prototype", wrap: { get: "read" } }], [{ host: "Date.prototype", wrap: { getTime: "read", setTime: "write" } }]],
			{ root }
		);
		const token = registry.acquire();
		expect(registry.status().unavailable).toContain("Date.prototype");
		expect(dateProto.getTime).toBe(Date.prototype.getTime);
		expect(registry.isWrapper(mapProto.get)).toBe(true);
		registry.release(token);
		expect(mapProto.get).toBe(Map.prototype.get);
	});

	it("undoes a unit's journal when a define fails part way and marks the unit unavailable", () => {
		const target = { get: Map.prototype.get, has: Map.prototype.has, set: Map.prototype.set };
		let defines = 0;
		const host = new Proxy(target, {
			defineProperty(t, key, descriptor) {
				defines++;
				if (key === "set" && defines < 4) return false;
				return Reflect.defineProperty(t, key, descriptor);
			}
		});
		const root = { Map: { prototype: host } };
		const registry = createBuiltinsRegistry([[{ host: "Map.prototype", wrap: { get: "read", has: "read", set: "write" } }]], { root });
		const token = registry.acquire();
		expect(registry.status().unavailable).toContain("Map.prototype");
		expect(target.get).toBe(Map.prototype.get);
		expect(target.has).toBe(Map.prototype.has);
		expect(target.set).toBe(Map.prototype.set);
		registry.release(token);
		expect(target.get).toBe(Map.prototype.get);
	});
});
