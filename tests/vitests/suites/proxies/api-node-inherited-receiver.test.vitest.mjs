/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-inherited-receiver.test.vitest.mjs
 *	@Date: 2026-12-11T05:30:30+00:00 (1796967030)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T23:24:42-08:00 (1796973882)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object that inherits from a node reads and writes with the receiver the language gives it (#1278),
 * as the same reads and writes of a plain object answer.
 * @description
 * Plain JS gives every member read and write a receiver: a getter found on a prototype runs with the object the read
 * was made on as `this`, and a write that finds a writable member on the prototype defines the member on the object
 * the write was made on. An api node answers a member read and write of an object that inherits from it the same way:
 * a getter an object inheriting from the node reads runs with that object as `this`, and a write through it lands on
 * that object, never on the node. The rows' expected values are taken from a plain object given the same prototype.
 * @module tests/vitests/suites/proxies/api-node-inherited-receiver
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_inherited_receiver/api");

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const matrix = MODES.flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime })));

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Build the instance, eager or lazy, and remember it for the teardown.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} The api.
 */
async function build(mode, runtime) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	instances.push(api);
	return api;
}

describe("Proxies > an object that inherits from a node reads and writes with its receiver (#1278)", () => {
	it("answers as a plain object given the same prototype does", () => {
		const plain = {
			x: 7,
			get gx() {
				return this.x;
			}
		};
		const heir = Object.create(plain);
		heir.x = 71;
		expect(heir.gx).toBe(71);
		const other = Object.create(plain);
		other.x = 5;
		expect([Object.hasOwn(other, "x"), plain.x]).toEqual([true, 7]);
	});

	it.each(matrix)(
		"a getter an object inheriting from the node reads runs with that object as this ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			// A lazy tree answers once its node is loaded: the rows read the node's own member first, as a consumer
			// materializes a lazy tree, so every mode's rows test the loaded node's receiver. Eager answers at once.
			expect(await api.data.obj.x).toBe(7);
			const heir = Object.create(api.data.obj);
			// The heir's own member is defined directly, so the getter's receiver is the only thing under test here.
			Object.defineProperty(heir, "x", { __proto__: null, value: 71, writable: true, enumerable: true, configurable: true });
			expect(heir.gx).toBe(71);
			expect(api.data.obj.x).toBe(7);
		}
	);

	it.each(matrix)("a write through an object inheriting from the node lands on that object ($mode/$runtime)", async ({ mode, runtime }) => {
		const api = await build(mode, runtime);
		expect(await api.data.obj.x).toBe(7);
		const heir = Object.create(api.data.obj);
		heir.x = 5;
		expect([Object.hasOwn(heir, "x"), api.data.obj.x]).toEqual([true, 7]);
	});

	it.each(matrix)("a write handed a receiver of its own defines the member on the receiver ($mode/$runtime)", async ({ mode, runtime }) => {
		const api = await build(mode, runtime);
		expect(await api.data.obj.x).toBe(7);
		const receiver = {};
		const landed = Reflect.set(api.data.obj, "x", 6, receiver);
		expect([landed, receiver.x, api.data.obj.x]).toEqual([true, 6, 7]);
	});

	it.each(matrix)(
		"inside a run, a getter an object inheriting from a view reads runs with that object as this ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				expect(await view.data.obj.x).toBe(7);
				const heir = Object.create(view.data.obj);
				heir.x = 71;
				return heir.gx;
			});
			expect(inside).toBe(71);
			expect(api.data.obj.x).toBe(7);
		}
	);
});
