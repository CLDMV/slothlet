/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/lazy-standin-brand.test.vitest.mjs
 *	@Date: 2026-11-30T23:56:35-08:00 (1796111795)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:08:34-08:00 (1796112514)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A brand call on a lazy node that hasn't loaded yet: refused as on any Proxy, and the load starts, so a
 * call once it has loaded answers. A classifier on it runs no code, starts no load and is refused nothing; once the
 * node has loaded it answers the kind the node holds.
 *
 * @description
 * Plain JS has no unloaded state, so the honest answer before the load is the language's refusal plus the load (a
 * member read on the stand-in starts it the same way). The registry's wrappers are installed for the suite
 * (`acquire()`), as they are while an instance is up.
 * @module tests/vitests/suites/builtins/lazy-standin-brand
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", `lazy-standin-brand-${process.pid}`);
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");
const LOADS = Symbol.for("lazy-standin-brand.loads");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

let token;
beforeAll(() => {
	token = globalThis[REGISTRY].acquire();
	rmSync(ROOT, { recursive: true, force: true });
	write("api/base/base.mjs", ["export function ping() {", '\treturn "pong";', "}"]);
	// The data lives one folder down, so mounting the module loads none of it.
	write("owner/inner/inner.mjs", [
		`globalThis[Symbol.for("lazy-standin-brand.loads")] = (globalThis[Symbol.for("lazy-standin-brand.loads")] ?? 0) + 1;`,
		'export const store = new Map([["k", "v"]]);',
		"export const bytes = new Uint8Array([1, 2, 3]);"
	]);
});

afterAll(() => {
	globalThis[REGISTRY].release(token);
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Load a lazy instance with the owner module mounted and not loaded yet.
 * @returns {Promise<object>} The api.
 */
async function lazyApi() {
	globalThis[LOADS] = 0;
	const api = await slothlet({ base: path.join(ROOT, "api"), mode: "lazy", silent: true });
	await api.slothlet.api.add("owner", path.join(ROOT, "owner"), { id: "owner" });
	return api;
}

/**
 * Wait until the owner file has been evaluated and its node has settled.
 * @returns {Promise<void>}
 */
async function loaded() {
	for (let tries = 0; tries < 200 && globalThis[LOADS] === 0; tries++) await new Promise((resolve) => setTimeout(resolve, 5));
	await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("builtins > lazy stand-in brand calls", () => {
	it("refuses before the load, starts it, and answers once loaded", async () => {
		const api = await lazyApi();
		try {
			const standIn = api.owner.inner.store;
			expect(globalThis[LOADS]).toBe(0);
			expect(() => Map.prototype.get.call(standIn, "k")).toThrow(TypeError);
			await loaded();
			expect(globalThis[LOADS]).toBe(1);
			expect(Map.prototype.get.call(standIn, "k")).toBe("v");
			expect(Map.prototype.get.call(api.owner.inner.store, "k")).toBe("v");
		} finally {
			await api.shutdown();
		}
	});

	it("answers classifiers without loading before the load, and with the kind once loaded", async () => {
		const api = await lazyApi();
		try {
			const bytes = api.owner.inner.bytes;
			const store = api.owner.inner.store;
			const before = {
				isView: ArrayBuffer.isView(bytes),
				storeTag: Object.prototype.toString.call(store)
			};
			expect(before.isView).toBe(false);
			expect(before.storeTag).not.toBe("[object Map]");
			expect(globalThis[LOADS], "a classifier starts no load").toBe(0);
			// A member read of a stand-in starts the load; its classifiers then answer the kind the node holds.
			void api.owner.inner.ping;
			await loaded();
			expect(ArrayBuffer.isView(bytes)).toBe(true);
			expect(Object.prototype.toString.call(store)).toBe("[object Map]");
		} finally {
			await api.shutdown();
		}
	});
});
