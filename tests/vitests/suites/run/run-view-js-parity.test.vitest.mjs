/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-js-parity.test.vitest.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T02:04:56-08:00 (1796551496)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Answers a run's views give that plain JS gives otherwise (#974): an instance made through a
 * run's view of a class held on a class's prototype is `instanceof` that view; the run's view of a prototype the
 * instance closed reads not extensible; and a definition or deletion on the run's view of the framework's namespace is
 * refused with `SLOTHLET_NAMESPACE_READ_ONLY`, on the view as it stands and on one a run kept once it has a tree of its
 * own.
 * @description
 * The class on the class's prototype (`self.k.K.prototype.Inner`) is no node of the api: a run reads it through the
 * framework's value view of it, whose `construct` trap makes the instance with the view as its new target, so the
 * class's `prototype` read through the view is the one the instance inherits and `instanceof` holds. The prototype's
 * run view reads the value's own extensibility, so a prototype the instance closed before the run answers
 * `Object.isExtensible` as the value does. The namespace is read-only: a definition or deletion on a run's view of it
 * is refused, and the run keeps nothing.
 *
 * The permission system is `disabled`, and the namespace is read-only in that mode too: the refusal comes from the
 * namespace itself, in every permissions mode.
 *
 * Every case is compared with the same steps on plain values, eager and lazy, async and live.
 *
 * Fixture: `api_tests/api_test_run_view_js_parity`, and `api_test_run_write_copies_extra` as the module the run
 * mounts to get a tree of its own.
 * @module tests/vitests/suites/run/run-view-js-parity
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_js_parity/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe("the plain answers each case reads", () => {
	it("answers as plain JS does", () => {
		class K {}
		class Inner {
			constructor(name) {
				this.name = name;
			}
			greet() {
				return "hi " + this.name;
			}
		}
		K.prototype.Inner = Inner;
		const made = new K.prototype.Inner("plain");
		expect(made instanceof K.prototype.Inner).toBe(true);
		expect(made.name).toBe("plain");
		expect(made.greet()).toBe("hi plain");
		made.extra = 1;
		expect(made.extra).toBe(1);
		expect(Object.isExtensible(Object.preventExtensions(K.prototype))).toBe(false);
		expect(typeof K.prototype.Inner).toBe("function");

		const namespace = {};
		const returned = Object.defineProperty(namespace, "x", { value: 1, configurable: false });
		expect(returned).toBe(namespace);
		expect(namespace.x).toBe(1);
		expect(Reflect.defineProperty(namespace, "y", { value: 2, configurable: false })).toBe(true);
		expect(namespace.y).toBe(2);
	});
});

describe.each(CONFIGS)("a run's views answer as plain JS does ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture, with the permission system disabled so module code may change the framework's namespace, and
	 * with the instance's class prototype closed, as the host closes it.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: "disabled" });
		opened.push(api);
		Object.preventExtensions(api.k.K.prototype);
		return api;
	}

	/**
	 * Run `fn` after the host mounts a module, so the run has a tree of its own.
	 * @param {object} api - The api.
	 * @param {function(): Promise<*>} fn - What runs after the mount.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	async function inOwnTree(api, fn) {
		return api.slothlet.context.run({}, async () => {
			await api.slothlet.api.add("extra974", EXTRA, { id: "extra974" });
			return fn();
		});
	}

	it("an instance made through the view of the class on the prototype is instanceof that view", async () => {
		const api = await load();
		const expected = { instanceof: true, greet: "hi run", name: "run", ownMember: 1 };
		expect(await api.slothlet.context.run({}, () => api.reader.constructInner("run"))).toEqual(expected);
		expect(await inOwnTree(api, () => api.reader.constructInner("run"))).toEqual(expected);
	});

	it("the view of a prototype the instance closed reads not extensible", async () => {
		const api = await load();
		const expected = { isExtensible: false, inner: "function" };
		expect(await api.slothlet.context.run({}, () => api.reader.prototypeReads())).toEqual(expected);
		expect(await inOwnTree(api, () => api.reader.prototypeReads())).toEqual(expected);
	});

	it("the views of built-ins the instance closed answer their brand calls as the plain values do", async () => {
		const api = await load();
		// The instance closes what its class's prototype holds, as the host closes it, before the run.
		Object.freeze(api.k.K.prototype.list);
		Object.freeze(api.k.K.prototype.map);
		Object.freeze(api.k.K.prototype.date);
		// The closings read first, as any `Object.isFrozen` read does, then the brand calls answer as on the plain
		// values: a closing of the value behind the view is no closing of the view itself.
		const expected = {
			join: "1-2-3",
			toString: "[object Array]",
			get: 1,
			time: 1764931200000
		};
		const plain = { list: Object.freeze([1, 2, 3]), map: Object.freeze(new Map([["a", 1]])), date: Object.freeze(new Date(1764931200000)) };
		expect({
			join: Array.prototype.join.call(plain.list, "-"),
			toString: Object.prototype.toString.call(plain.list),
			get: Map.prototype.get.call(plain.map, "a"),
			time: plain.date.getTime()
		}).toEqual(expected);
		expect(await api.slothlet.context.run({}, () => api.reader.brandReads())).toEqual(expected);
		expect(await inOwnTree(api, () => api.reader.brandReads())).toEqual(expected);
	});

	it("a definition on the view of the namespace is refused", async () => {
		const api = await load();
		const expected = { objectDefine: { threw: "SLOTHLET_NAMESPACE_READ_ONLY" }, reflectDefine: { threw: "SLOTHLET_NAMESPACE_READ_ONLY" } };
		// The run keeps nothing: the member is not there once the same run has a tree of its own, and a definition made
		// then is refused the same.
		expect(
			await api.slothlet.context.run({}, async () => {
				const first = await api.reader.defineNamespace("A");
				await api.slothlet.api.add("extra974", EXTRA, { id: "extra974" });
				return { first, carried: await api.reader.readNamespace("xA") };
			})
		).toEqual({ first: expected, carried: undefined });
		expect(await inOwnTree(api, () => api.reader.defineNamespace("B"))).toEqual(expected);
	});

	it("a definition on the view of the namespace a run kept is refused once the run has a tree of its own", async () => {
		const api = await load();
		const kept = await api.slothlet.context.run({}, async () => {
			const namespace = await api.reader.keepNamespace();
			await api.slothlet.api.add("extra974", EXTRA, { id: "extra974" });
			return namespace;
		});
		const expected = { objectDefine: { threw: "SLOTHLET_NAMESPACE_READ_ONLY" }, reflectDefine: { threw: "SLOTHLET_NAMESPACE_READ_ONLY" } };
		expect(await api.slothlet.context.run({}, () => api.reader.defineOnKept(kept, "C"))).toEqual(expected);
		// Nothing was defined, so there is nothing to delete, and a delete on the namespace is refused too.
		expect(await api.slothlet.context.run({}, () => api.reader.deleteOnKept(kept, "C"))).toEqual({
			deleted: { threw: "SLOTHLET_NAMESPACE_READ_ONLY" },
			read: undefined
		});
	});
});
