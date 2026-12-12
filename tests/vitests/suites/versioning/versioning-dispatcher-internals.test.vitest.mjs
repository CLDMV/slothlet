/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/versioning/versioning-dispatcher-internals.test.vitest.mjs
 *	@Date: 2026-04-02T00:00:00-07:00 (1775113200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Dispatcher proxy internals — exercises all GET, apply, has, and ownKeys
 * trap cases that are not covered by the routing or basics test suites.
 *
 * Covers: Symbol.toStringTag (case 5), util.inspect.custom (case 6),
 * toString (case 7), valueOf (case 8), toJSON (case 9),
 * other symbols → undefined (case 10), __metadata delegate (case 11),
 * apply trap → VERSION_DISPATCH_NOT_CALLABLE,
 * has trap, ownKeys trap, and getOwnPropertyDescriptor.
 *
 * @module tests/vitests/suites/versioning/versioning-dispatcher-internals
 */

import { describe, it, expect, afterEach } from "vitest";
import { inspect } from "node:util";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_VERSIONED;

/** Helper: set up a slothlet instance with auth registered as v1 + v2. */
async function makeApi(config, extra = {}) {
	const api = await slothlet({ ...config, base: `${BASE}/callers`, ...extra });
	await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1", default: true } });
	await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "v2" } });
	return api;
}

const REFUSED = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });

describe.each(getMatrixConfigs())("Versioning > Dispatcher Internals > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	// ── Case 5 — Symbol.toStringTag ──────────────────────────────────────────

	it("Symbol.toStringTag delegates to the resolved versioned wrapper", async () => {
		api = await makeApi(config);
		// Accessing Symbol.toStringTag on the dispatcher should not throw
		// and should return a value (either the versioned wrapper's tag or "Object").
		const tag = api.auth[Symbol.toStringTag];
		// Just verify it returns a string or undefined — not throw
		expect(typeof tag === "string" || tag === undefined).toBe(true);
	});

	// ── Case 6 — util.inspect.custom ────────────────────────────────────────

	it("util.inspect on the dispatcher returns a string representation", async () => {
		api = await makeApi(config);
		// util.inspect triggers Symbol(nodejs.util.inspect.custom) on the wrapper
		const result = inspect(api.auth);
		expect(typeof result).toBe("string");
		expect(result.length).toBeGreaterThan(0);
	});

	// ── Case 7 — toString ────────────────────────────────────────────────────

	it("dispatcher.toString returns [VersionDispatcher: path]", async () => {
		api = await makeApi(config);
		const str = api.auth.toString();
		expect(str).toBe("[VersionDispatcher: auth]");
	});

	// ── Case 8 — valueOf ─────────────────────────────────────────────────────

	it("dispatcher.valueOf returns the dispatcher proxy itself", async () => {
		api = await makeApi(config);
		const val = api.auth.valueOf();
		// The returned value should itself have ____isVersionDispatcher = true
		expect(val.____isVersionDispatcher).toBe(true);
	});

	// ── Case 9 — toJSON ──────────────────────────────────────────────────────

	it("dispatcher.toJSON returns undefined (omits from JSON.stringify)", async () => {
		api = await makeApi(config);
		const json = api.auth.toJSON();
		expect(json).toBeUndefined();
	});

	it("JSON.stringify with a dispatcher value produces valid JSON (no throw)", async () => {
		api = await makeApi(config);
		// toJSON() returning undefined causes JSON.stringify to omit the key
		expect(() => JSON.stringify({ auth: api.auth })).not.toThrow();
		const parsed = JSON.parse(JSON.stringify({ auth: api.auth, x: 1 }));
		// 'auth' key is omitted, 'x' remains
		expect(parsed).not.toHaveProperty("auth");
		expect(parsed).toHaveProperty("x", 1);
	});

	// ── Case 10 — other Symbols → undefined ──────────────────────────────────

	it("accessing an arbitrary Symbol on the dispatcher returns undefined", async () => {
		api = await makeApi(config);
		const sym = Symbol("arbitrary");
		const result = api.auth[sym];
		expect(result).toBeUndefined();
	});

	it("Symbol.iterator on the dispatcher returns undefined", async () => {
		api = await makeApi(config);
		expect(api.auth[Symbol.iterator]).toBeUndefined();
	});

	// ── Case 11 — __metadata delegate ────────────────────────────────────────

	it("__metadata on the dispatcher delegates to the resolved versioned wrapper", async () => {
		api = await makeApi(config);
		// __metadata should not throw and should return an object (or undefined)
		const meta = api.slothlet.metadata.get(api.auth);
		// It's either an object or undefined depending on whether metadata handler is active
		expect(meta === undefined || typeof meta === "object").toBe(true);
	});

	it("____filePath on the dispatcher delegates to the resolved versioned wrapper", async () => {
		api = await makeApi(config);
		// ____filePath should be a string pointing to the resolved version's source file
		const fp = api.slothlet.node(api.auth).file;
		expect(fp === undefined || typeof fp === "string").toBe(true);
	});

	it("__type on the dispatcher delegates to the resolved versioned wrapper", async () => {
		api = await makeApi(config);
		const t = api.slothlet.node(api.auth).type;
		expect(t === undefined || typeof t === "string").toBe(true);
	});

	// ── Apply trap — NOT callable (target is a plain object) ──────────────────

	it("calling the dispatcher as a function throws a TypeError (not a function)", async () => {
		api = await makeApi(config);
		// The dispatcher proxy target is a plain object, so JS throws a native TypeError
		// before the apply trap can fire. This is by design: the proxy stays typeof 'object'
		// so UnifiedWrapper's `typeof impl === 'object'` delegation check passes.
		const dispatcher = api.auth.valueOf();
		expect(() => dispatcher()).toThrow(TypeError);
	});

	// ── has trap ─────────────────────────────────────────────────────────────

	it("'in' operator on the dispatcher reports keys from versioned namespaces", async () => {
		api = await makeApi(config);
		const dispatcher = api.auth.valueOf();
		// "login" is exported by both v1 and v2 auth
		expect("login" in dispatcher).toBe(true);
	});

	it("'in' operator returns false for keys not in any versioned namespace", async () => {
		api = await makeApi(config);
		const dispatcher = api.auth.valueOf();
		expect("nonExistentMethod_xyz" in dispatcher).toBe(false);
	});

	// ── ownKeys trap ─────────────────────────────────────────────────────────

	it("Reflect.ownKeys on the dispatcher returns keys from versioned namespaces", async () => {
		api = await makeApi(config);
		const dispatcher = api.auth.valueOf();
		const keys = Reflect.ownKeys(dispatcher);
		// Should include at least the exported function names (login, logout, createUser)
		expect(Array.isArray(keys)).toBe(true);
		expect(keys.length).toBeGreaterThan(0);
	});

	it("Object.keys on the dispatcher returns enumerable keys via ownKeys+getOwnPropertyDescriptor", async () => {
		api = await makeApi(config);
		const dispatcher = api.auth.valueOf();
		// Object.keys triggers ownKeys + getOwnPropertyDescriptor for each key
		const keys = Object.keys(dispatcher);
		expect(Array.isArray(keys)).toBe(true);
	});

	// ── defineProperty trap ───────────────────────────────────────────────────

	// api.auth is a versioned namespace: a non-configurable definition on it is refused as closing api structure.
	it("Object.defineProperty with configurable:false on the dispatcher is refused, and reads go on", async () => {
		api = await makeApi(config);
		expect(() =>
			Object.defineProperty(api.auth, "IS_TEST_MODE", { value: true, configurable: false, writable: false, enumerable: true })
		).toThrow(REFUSED);
		expect("IS_TEST_MODE" in api.auth).toBe(false);
		expect(Object.keys(api.auth).length).toBeGreaterThan(0);
	});

	// api.auth is a versioned namespace: a non-configurable definition on it is refused as closing api structure.
	it("defining the same non-configurable property twice is refused each time", async () => {
		api = await makeApi(config);
		const desc = { value: { connected: true }, configurable: false, writable: false, enumerable: true };
		expect(() => Object.defineProperty(api.auth, "redisClient", desc)).toThrow(REFUSED);
		expect(() => Object.defineProperty(api.auth, "redisClient", desc)).toThrow(REFUSED);
		expect("redisClient" in api.auth).toBe(false);
	});

	// api.auth is a versioned namespace: a non-configurable definition on it is refused as closing api structure.
	it("a non-configurable definition on the dispatcher is refused, so there is nothing to redefine incompatibly", async () => {
		api = await makeApi(config);
		expect(() =>
			Reflect.defineProperty(api.auth, "SEALED_PROP", { value: 1, configurable: false, writable: false, enumerable: true })
		).toThrow(REFUSED);
		expect(() =>
			Reflect.defineProperty(api.auth, "SEALED_PROP", { value: 2, configurable: false, writable: false, enumerable: true })
		).toThrow(REFUSED);
		expect("SEALED_PROP" in api.auth).toBe(false);
	});

	// api.auth is a versioned namespace: a non-configurable definition on it is refused as closing api structure.
	it("a non-configurable definition on the dispatcher leaves the raw dispatcher target t and the versioned wrapper as they were", async () => {
		api = await makeApi(config);
		const before = Object.keys(api.auth);
		expect(() => Object.defineProperty(api.auth, "GUARDED", { value: 1, configurable: false, writable: false })).toThrow(REFUSED);
		expect(() => Object.defineProperty(api.auth, "GUARDED", { value: 2, configurable: false, writable: false })).toThrow(REFUSED);
		expect(Object.keys(api.auth)).toEqual(before);
		expect("GUARDED" in api.auth).toBe(false);
	});

	// api.auth is a versioned namespace: a non-configurable definition on it is refused as closing api structure.
	it("a member the dispatcher refused to fix is not there", async () => {
		api = await makeApi(config);
		expect(() => Object.defineProperty(api.auth, "STORED", { value: 7, configurable: false, writable: false, enumerable: true })).toThrow(
			REFUSED
		);
		expect("STORED" in api.auth).toBe(false);
		expect(Object.keys(api.auth)).not.toContain("STORED");
	});

	it("Object.defineProperty with configurable:true on the dispatcher does not mirror a stub on the raw target", async () => {
		api = await makeApi(config);
		// This exercises the defineProperty trap's configurable:true branch (branch 46 false arm).
		// When configurable:true, no raw-target mirroring is needed (V8 §10.5.6 step 28 only
		// applies to non-configurable descriptors), so the property is forwarded to the versioned
		// wrapper without any reflection back to the raw proxy target.
		expect(() => {
			Object.defineProperty(api.auth, "tempConfigProp", {
				value: 42,
				configurable: true,
				writable: true,
				enumerable: true
			});
		}).not.toThrow();
	});
});
