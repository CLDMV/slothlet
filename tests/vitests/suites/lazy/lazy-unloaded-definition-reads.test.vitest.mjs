/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-unloaded-definition-reads.test.vitest.mjs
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
 * @fileoverview What a lazy node answers for a member defined on it before it loaded (#1256).
 *
 * @description
 * Definitions made on `holder.deep` before it loads are read and described at once as the loaded node reads and
 * describes them, with plain JavaScript's answers as the expected ones:
 * - a definition of `length`, which the node's function form already holds, fixed and hidden;
 * - a definition of `prototype`, a name a node otherwise answers itself;
 * - a member written beside a definition, which stays writable;
 * - a member an object inheriting from the node reads or writes: a getter runs on that object, and a write lands there.
 *
 * Fixture: `api_tests/api_test_lazy_unloaded_write` (`holder/deep` is the unloaded node).
 *
 * @module tests/vitests/suites/lazy/lazy-unloaded-definition-reads
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_lazy_unloaded_write");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/**
 * The names a `for…in` over a value visits.
 * @param {object} value - The value.
 * @returns {Array<string>} The names.
 */
function visited(value) {
	const names = [];
	for (const name in value) names.push(name);
	return names;
}

describe.each(CONFIGS)("a member defined on a node before it loads ($mode, $runtime)", ({ mode, runtime }) => {
	/** @type {object|null} The instance under test. */
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with the holder mounted.
	 * @returns {Promise<object>} `holder.deep`, not loaded yet in lazy mode.
	 */
	async function deep() {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		return { node: api.holder.deep };
	}

	it.each([
		{ name: "defined", before: () => {} },
		{ name: "removed, then defined", before: (node) => delete node.length }
	])("lists and describes a fixed, hidden length: $name", async ({ before }) => {
		const { node } = await deep();
		before(node);
		Object.defineProperty(node, "length", { value: 5, enumerable: false, configurable: true });
		expect(Object.keys(node)).toEqual(["cfg", "ctx", "inner"]);
		expect(visited(node)).toEqual(["cfg", "ctx", "inner"]);
		expect(Object.getOwnPropertyDescriptor(node, "length")).toMatchObject({ value: 5, writable: false, enumerable: false, configurable: true });
		expect(node.length).toBe(5);
		expect((await api.holder.deep).length).toBe(5);
	});

	it("reads a defined prototype", async () => {
		const { node } = await deep();
		Object.defineProperty(node, "prototype", { value: 5, writable: true, enumerable: true, configurable: true });
		expect(node.prototype).toBe(5);
		expect((await api.holder.deep).prototype).toBe(5);
	});

	it("describes a written member as writable beside a definition", async () => {
		const { node } = await deep();
		node.b = 1;
		Object.defineProperty(node, "c", { value: 2, enumerable: true, configurable: true });
		expect(Object.getOwnPropertyDescriptor(node, "b")).toEqual({ value: 1, writable: true, enumerable: true, configurable: true });
		expect(Object.getOwnPropertyDescriptor(node, "c").writable).toBe(false);
	});

	it("runs a getter on the object that inherits it", async () => {
		const { node } = await deep();
		Object.defineProperty(node, "who", {
			get() {
				return this.tag ?? "the node";
			},
			enumerable: true,
			configurable: true
		});
		const heir = Object.create(node, { tag: { value: "the heir" } });
		expect(heir.who).toBe("the heir");
		expect(node.who).toBe("the node");
	});

	it("runs a getter on the object that inherits it, after the node has loaded", async () => {
		const { node } = await deep();
		Object.defineProperty(node, "who", {
			get() {
				return this.tag ?? "the node";
			},
			enumerable: true,
			configurable: true
		});
		const heir = Object.create(node, { tag: { value: "the heir" } });
		await api.holder.deep;
		expect(heir.who).toBe("the heir");
		expect(node.who).toBe("the node");
	});

	it("runs a setter on the object that inherits it", async () => {
		const { node } = await deep();
		Object.defineProperty(node, "slot", {
			get() {
				return this.kept;
			},
			set(value) {
				this.kept = value;
			},
			enumerable: true,
			configurable: true
		});
		const heir = Object.create(node);
		heir.slot = 7;
		expect([heir.slot, Object.hasOwn(heir, "kept"), node.slot, Object.hasOwn(node, "kept")]).toEqual([7, true, undefined, false]);
	});

	it("refuses a write through an inheriting object to a read-only member (plain JavaScript's answer)", async () => {
		const { node } = await deep();
		Object.defineProperty(node, "fixed", { value: 1, writable: false, enumerable: true, configurable: true });
		const heir = Object.create(node);
		expect(() => {
			heir.fixed = 2;
		}).toThrow(TypeError);
		expect([heir.fixed, Object.hasOwn(heir, "fixed")]).toEqual([1, false]);
	});

	it("leaves a write through an inheriting object on that object", async () => {
		const { node } = await deep();
		Object.defineProperty(node, "open", { value: 1, writable: true, enumerable: true, configurable: true });
		const heir = Object.create(node);
		heir.open = 2;
		expect([heir.open, Object.hasOwn(heir, "open")]).toEqual([2, true]);
		expect((await api.holder.deep).open).toBe(1);
	});
});
