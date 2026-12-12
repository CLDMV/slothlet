/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-inherited-receiver.test.vitest.mjs
 *	@Date: 2026-12-11T05:30:30+00:00 (1796967030)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T02:10:00-08:00 (1796983800)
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

/**
 * The plain-JS twin of the fixture's node: the answers every row expects come from it.
 * @returns {object} A plain object with the node's members.
 */
function plainObj() {
	return {
		x: 7,
		get gx() {
			return this.x;
		},
		set sx(value) {
			this.x = value;
		}
	};
}

/**
 * What plain JS answers for a write, a setter run and a getter read made through an object inheriting from `obj`.
 * @param {object} obj - The object the heir inherits from.
 * @returns {{ write: Array<*>, setter: Array<*>, getter: * }} The answers.
 */
function heirAnswers(obj) {
	const written = Object.create(obj);
	written.x = 5;
	const write = [Object.hasOwn(written, "x"), written.x, obj.x];
	const set = Object.create(obj);
	set.sx = 3;
	const setter = [Object.hasOwn(set, "x"), set.x, obj.x];
	const read = Object.create(obj);
	Object.defineProperty(read, "x", { __proto__: null, value: 71, writable: true, enumerable: true, configurable: true });
	return { write, setter, getter: read.gx };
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
				// The heir's own member is defined directly, so the getter's receiver is the only thing under test here.
				Object.defineProperty(heir, "x", { __proto__: null, value: 71, writable: true, enumerable: true, configurable: true });
				return heir.gx;
			});
			expect(inside).toBe(71);
			expect(api.data.obj.x).toBe(7);
		}
	);

	it("the plain twin answers the rows below expect", () => {
		expect(heirAnswers(plainObj())).toEqual({ write: [true, 5, 7], setter: [true, 3, 7], getter: 71 });
	});

	it.each(matrix)(
		"a setter run through an object inheriting from the node runs with that object as this ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			expect(await api.data.obj.x).toBe(7);
			expect(heirAnswers(api.data.obj)).toEqual(heirAnswers(plainObj()));
			expect(api.data.obj.x).toBe(7);
		}
	);

	it.each(matrix)(
		"inside a run, an object inheriting from a view reads and writes with itself as this ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				expect(await view.data.obj.x).toBe(7);
				return [heirAnswers(view.data.obj), view.data.obj.x];
			});
			expect(inside).toEqual([heirAnswers(plainObj()), 7]);
			expect(api.data.obj.x).toBe(7);
		}
	);

	it.each(matrix)(
		"module code's object inheriting from a node it reads through self uses itself as this ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			expect(await api.data.obj.x).toBe(7);
			const plain = heirAnswers(plainObj());
			expect([await api.heir.write(5), await api.heir.setter(3), await api.heir.getter(71)]).toEqual([
				plain.write,
				plain.setter,
				plain.getter
			]);
			expect(api.data.obj.x).toBe(7);
		}
	);

	it.each(matrix)(
		"inside a run, module code's object inheriting from a node of self uses itself as this ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			expect(await api.data.obj.x).toBe(7);
			const plain = heirAnswers(plainObj());
			const inside = await api.slothlet.context.run({}, async () => [
				await api.heir.write(5),
				await api.heir.setter(3),
				await api.heir.getter(71)
			]);
			expect(inside).toEqual([plain.write, plain.setter, plain.getter]);
			expect(api.data.obj.x).toBe(7);
		}
	);

	it.each(matrix)("an object inheriting from the root view writes onto itself ($mode/$runtime)", async ({ mode, runtime }) => {
		const api = await build(mode, runtime);
		const plainRoot = {};
		const plainHeir = Object.create(plainRoot);
		plainHeir.added = 1;
		const expected = [Object.hasOwn(plainHeir, "added"), "added" in plainRoot];
		const inside = await api.slothlet.context.run.self({}, async (view) => {
			const heir = Object.create(view);
			heir.added = 1;
			return [Object.hasOwn(heir, "added"), "added" in view];
		});
		expect(inside).toEqual(expected);
		expect("added" in api).toBe(false);
	});

	it.each(matrix)(
		"inside a run with a tree of its own, an object inheriting from a view or self uses itself as this ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			expect(await api.data.obj.x).toBe(7);
			const plain = heirAnswers(plainObj());
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				// A module the run mounts gives the run a tree of its own.
				await api.slothlet.api.add("extra", resolve(BASE, "data"));
				expect(await view.data.obj.x).toBe(7);
				return [
					heirAnswers(view.data.obj),
					view.data.obj.x,
					[await api.heir.write(5), await api.heir.setter(3), await api.heir.getter(71)]
				];
			});
			expect(inside).toEqual([plain, 7, [plain.write, plain.setter, plain.getter]]);
			expect(api.data.obj.x).toBe(7);
		}
	);

	it.each(matrix)(
		"an object inheriting from the node sets its own prototype through __proto__ ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			expect(await api.data.obj.x).toBe(7);
			const answer = (obj) => {
				const heir = Object.create(obj);
				const prototype = { q: 1 };
				heir.__proto__ = prototype;
				return [
					Object.getPrototypeOf(heir) === prototype,
					Object.hasOwn(heir, "__proto__"),
					Object.getPrototypeOf(obj) === Object.prototype
				];
			};
			expect(answer(api.data.obj)).toEqual(answer(plainObj()));
		}
	);
});
