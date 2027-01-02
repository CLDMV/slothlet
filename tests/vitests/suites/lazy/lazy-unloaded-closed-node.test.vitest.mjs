/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-unloaded-closed-node.test.vitest.mjs
 *	@Date: 2026-12-11T21:05:00-08:00 (1797051900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:05:00-08:00 (1797051900)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a lazy node refuses once it has been closed before it loaded (#1256).
 *
 * @description
 * A node closed with `preventExtensions` or `seal` before it loads refuses what a closed loaded node refuses, and lists
 * what a loaded one lists. Expected values are literal (plain JavaScript's answers), so a mode that accepts a write cannot
 * agree with the other by accident:
 * - `preventExtensions(n); n.length = 4` and `n.name = 4` throw a TypeError;
 * - a sealed folder reached through a node refuses a new member;
 * - `Reflect.ownKeys` of a sealed node lists the files and nothing else.
 *
 * Fixture: `api_tests/api_test_lazy_unloaded_write` (`holder/deep` is the unloaded node).
 *
 * @module tests/vitests/suites/lazy/lazy-unloaded-closed-node
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_lazy_unloaded_write");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a node closed before it loads ($mode, $runtime)", ({ mode, runtime }) => {
	/** @type {object|null} The instance under test. */
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with the holder mounted.
	 * @returns {Promise<void>}
	 */
	async function load() {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
	}

	it.each(["length", "name"])("refuses to add %s after preventExtensions", async (key) => {
		await load();
		const node = api.holder.deep;
		Object.preventExtensions(node);
		expect(() => {
			node[key] = 4;
		}).toThrow(TypeError);
		expect((await api.holder.deep)[key]).not.toBe(4);
	});

	it("refuses a new member on a sealed folder", async () => {
		await load();
		const sub = api.holder.deep.inner;
		Object.seal(sub);
		expect(() => {
			sub.n = 1;
		}).toThrow(TypeError);
		expect(Object.hasOwn(await api.holder.deep.inner, "n")).toBe(false);
	});

	it("lists only the files of a sealed node, before and after the load", async () => {
		await load();
		const node = api.holder.deep;
		Object.seal(node);
		expect(Reflect.ownKeys(node)).toEqual(["cfg", "ctx", "inner"]);
		await api.holder.deep;
		expect(Reflect.ownKeys(node)).toEqual(["cfg", "ctx", "inner"]);
	});
});
