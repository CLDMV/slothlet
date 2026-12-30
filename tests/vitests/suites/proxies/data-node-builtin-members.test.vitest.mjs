/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/data-node-builtin-members.test.vitest.mjs
 *	@Date: 2026-11-30T12:09:56-08:00 (1796069396)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:51-08:00 (1798581171)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A built-in member a module changes on the language's prototypes answers for another module's data node
 * as the language's own member does.
 *
 * @description
 * Fixture `api_test_builtin_members`: `owner` exports a `Map` (`store`) and a `Uint8Array` (`bytes`), `reader` reads
 * them through `self` with no write rule for them, each mounted with `api.add`. The reader changes `Map.prototype.get`,
 * the `size` getter, the typed-array `length` getter, a map iterator's `next` or `return`, or `Uint8Array[Symbol.species]` for the length of one read: the
 * read answers as the language's own member does, the reader's member never runs on the owner's object or buffer, and
 * the owner's values stay as they were. The same holds for the map and the instance of its own `Map` subclass the owner hands out from a call: a member the reader changed never runs on the owner's own object, so the reader never holds the object a view keeps its prototype from it on.
 * @module tests/vitests/suites/proxies/data-node-builtin-members
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.join(TEST_DIRS.API_TEST, "..", "api_test_builtin_members");

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

describe.each(configs)("built-in members of another module's data node > $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Build the instance: owner and reader each mounted with api.add, permissions on.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, permissions: { policy: "allow" } });
		await api.slothlet.api.add("owner", path.join(FIXTURE, "owner"));
		await api.slothlet.api.add("reader", path.join(FIXTURE, "reader"));
		return api;
	}

	/**
	 * Whether any of the values a stand-in ran on is the owner's own object or buffer.
	 * @param {Array<*>} seen - What the stand-in ran on.
	 * @returns {Promise<boolean>} Whether one is.
	 */
	async function reachedOwner(seen) {
		for (const value of seen) if ((await api.owner.isStore(value)) || (await api.owner.isBytes(value))) return true;
		return false;
	}

	it("refuses the reader's own write to the owner's map", async () => {
		await load();
		expect(await api.reader.writeStore()).toBe("LOOSE_SET_NOT_OWNED");
	});

	it("answers a changed method as the language's own", async () => {
		await load();
		const { answer, seen } = await api.reader.method();
		expect(answer).toBe(1);
		expect(await reachedOwner(seen)).toBe(false);
		expect(await api.owner.peek()).toEqual([1, 1]);
	});

	it("answers a changed getter as the language's own", async () => {
		await load();
		const { answer, seen } = await api.reader.getter();
		expect(answer).toBe(1);
		expect(await reachedOwner(seen)).toBe(false);
	});

	it("answers a changed typed-array getter as the language's own", async () => {
		await load();
		const { answer, seen } = await api.reader.length();
		expect(answer).toBe(4);
		expect(await reachedOwner(seen)).toBe(false);
	});

	it.each(["next", "return"])("steps a map's iterator as the language's own, with an iterator's %s changed", async (key) => {
		await load();
		expect(await api.reader.iterator(key)).toBe("stepped");
		expect(await api.owner.peekBox()).toBe(1);
	});

	it("refuses the reader a change to the prototype of a map the owner hands out", async () => {
		await load();
		expect(await api.reader.reshapeHanded()).toBe("LOOSE_SET_NOT_OWNED");
	});

	it.each([
		["forEach", undefined],
		["get", 1],
		["has", true],
		["size", 1],
		["cacheGet", 1],
		["cacheSize", 1]
	])("answers a changed %s on a value the owner hands out as the language's own", async (name, expected) => {
		await load();
		const { answer, seen } = await api.reader.handed(name);
		expect(answer).toBe(expected);
		expect(await reachedOwner(seen)).toBe(false);
	});

	it("builds a part of a typed array with the language's own constructor", async () => {
		await load();
		const { answer, seen, wrote } = await api.reader.species();
		expect(answer).toEqual([2, 3]);
		expect(await reachedOwner(seen)).toBe(false);
		expect(wrote).not.toBe("written");
		expect(await api.owner.peek()).toEqual([1, 1]);
	});
});
