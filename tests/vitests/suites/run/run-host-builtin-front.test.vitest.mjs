/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-builtin-front.test.vitest.mjs
 *	@Date: 2026-12-01T11:22:22-08:00 (1796152942)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T01:16:55-08:00 (1796289415)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview In a run that has a tree of its own, the host reads a built-in through `api` as a front over the run's
 * copy, while the run's view and module code's `self` keep writing the run's copy alone (#981).
 * @description
 * A file exports a `Map`, a `Set`, a `Date`, a `Uint8Array`, a `RegExp` and a `DataView`, and another a `Set` as its
 * default export. Once a run mounts a module with `api.slothlet.api.add()` (so the run has a tree of its own):
 *
 * - under full isolation, writes through the run's view (`run.self()`) stay in the run: method calls, brand calls and
 *   element writes (`bytes[0] = 5`, `pattern.lastIndex = 3`) answer as on plain values, read back in the run, and the
 *   instance is as it was; under partial isolation the host's view is the shared `self`, `api` itself, so the same
 *   writes read back in the run and reach the instance;
 * - module code's element writes through `self` stay in the run under either mode;
 * - the host's element writes through `api` reach the instance, as its method and brand writes do;
 * - the host's `api.data.map` is a Proxy (`util.types.isProxy`) that is not the view's `view.data.map`, answers
 *   `instanceof` and brand calls, and `structuredClone` of it is a plain copy holding the run's content. Before the run
 *   has a tree of its own, and outside runs, it is no Proxy.
 *
 * Eager and lazy, async and live, permissions off and on, full and partial isolation.
 *
 * Fixture: `api_tests/api_test_run_host_builtin_front` (`lib/elements.mjs` holds the element writes; the method and
 * brand writes are `api_test_run_host_builtin_writes`'s), and `api_test_run_write_copies_extra` as the module the run
 * mounts.
 * @module tests/vitests/suites/run/run-host-builtin-front
 */

import path from "node:path";
import util from "node:util";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { DEFAULT_WRITES, makeData, makeDefault, stateOfData } from "../../../../api_tests/api_test_run_host_builtin_writes/lib/rows.mjs";
import { ALL_WRITES, ELEMENT_WRITES, readAny, writeAny } from "../../../../api_tests/api_test_run_host_builtin_front/lib/elements.mjs";

const BASE = path.resolve("api_tests/api_test_run_host_builtin_front/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const RULES = [
	{ caller: "writer.**", target: "data.**:write", effect: "allow" },
	{ caller: "writer.**", target: "data:write", effect: "allow" }
];

const PERMISSIONS = [
	["permissions off", {}],
	["permissions on", { permissions: { policy: "allow", rules: RULES } }]
];

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		PERMISSIONS.flatMap(([label, options]) => ["full", "partial"].map((isolation) => ({ mode, runtime, label, options, isolation })))
	)
);

/** Whether a write is to the `tags` file's default export rather than to a value the `data` file exports. */
const isDefault = (name) => Object.hasOwn(DEFAULT_WRITES, name);

/**
 * The same write on plain values: what it answers and reads back, and what the values hold after.
 * @param {string} name - A write's name.
 * @param {string} how - How the write is made.
 * @returns {{inside: object, after: object, state: object|null}} The answers.
 */
function twinOf(name, how) {
	const data = isDefault(name) ? makeDefault() : makeData();
	const inside = writeAny(data, name, how);
	return { inside, after: readAny(data, name), state: isDefault(name) ? null : stateOfData(data) };
}

/**
 * Plain values no write reached: what they read and hold.
 * @param {string} name - A write's name.
 * @returns {{after: object, state: object|null}} The answers.
 */
function untouched(name) {
	const data = isDefault(name) ? makeDefault() : makeData();
	return { after: readAny(data, name), state: isDefault(name) ? null : stateOfData(data) };
}

const ELEMENTS = Object.keys(ELEMENT_WRITES);

describe("the plain twin of an element write", () => {
	it("changes what it reads", () => {
		for (const name of ELEMENTS) expect(twinOf(name, "element").after).not.toEqual(untouched(name).after);
		expect(twinOf("bytesIndex", "element").state.bytes).toEqual([5, 1, 4, 2]);
		expect(twinOf("patternLastIndex", "element").inside.result).toEqual({ value: 3 });
	});
});

describe.each(CONFIGS)(
	"writes through the run's view and self in a run with a tree of its own ($mode, $runtime, $label, $isolation isolation)",
	({ mode, runtime, options, isolation }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Load the fixture, with its files loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation }, ...options });
			opened.push(api);
			await api.data.state();
			await api.writer.read("mapSet");
			return api;
		}

		/**
		 * What the instance holds after a run, read through `api`, through `self` and by the file on its own values.
		 * @param {object} api - The api.
		 * @param {string} name - A write's name.
		 * @returns {Promise<object>} The reads.
		 */
		async function afterRun(api, name) {
			const holder = isDefault(name) ? api : api.data;
			return { after: readAny(holder, name), viaSelf: await api.writer.read(name), state: isDefault(name) ? null : await api.data.state() };
		}

		describe.each(ALL_WRITES)("%s through the %s path", (name, how) => {
			/**
			 * Make the write through the host's `run.self()` view once the run has a tree of its own.
			 * @param {object} api - The api.
			 * @returns {Promise<{written: object, read: object, isApi: boolean}>} What it answered and read back, and whether
			 *   the view is `api` itself.
			 */
			function throughView(api) {
				return api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
					const holder = () => (isDefault(name) ? view : view.data);
					const written = writeAny(holder(), name, how);
					return { written, read: readAny(holder(), name), isApi: view === api };
				});
			}

			it.runIf(isolation === "full")("the run's view reads its own write in the run, and the instance is as it was", async () => {
				const api = await load();
				const inside = await throughView(api);
				const twin = twinOf(name, how);
				const plain = untouched(name);
				expect(inside.isApi).toBe(false);
				expect(inside.written).toEqual(twin.inside);
				expect(inside.read).toEqual(twin.after);
				const seen = await afterRun(api, name);
				expect(seen.after).toEqual(plain.after);
				expect(seen.viaSelf).toEqual(plain.after);
				expect(seen.state).toEqual(plain.state);
			});

			// Under partial isolation the host's view is the shared `self`, which for the host is `api`: a write through it
			// reaches the instance, as the host's write through `api` does.
			it.runIf(isolation === "partial")(
				"the run's view is api, reads its own write in the run, and the write reaches the instance",
				async () => {
					const api = await load();
					const inside = await throughView(api);
					const twin = twinOf(name, how);
					expect(inside.isApi).toBe(true);
					expect(inside.written).toEqual(twin.inside);
					expect(inside.read).toEqual(twin.after);
					const seen = await afterRun(api, name);
					expect(seen.after).toEqual(twin.after);
					expect(seen.viaSelf).toEqual(twin.after);
					expect(seen.state).toEqual(twin.state);
				}
			);
		});

		describe.each(ELEMENTS)("%s", (name) => {
			it("module code's element write through self reads back in the run and stays there", async () => {
				const api = await load();
				const inside = await api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
					const written = await api.writer.write(name, "element");
					return { written, read: await api.writer.read(name) };
				});
				const twin = twinOf(name, "element");
				const plain = untouched(name);
				expect(inside.written).toEqual(twin.inside);
				expect(inside.read).toEqual(twin.after);
				const seen = await afterRun(api, name);
				expect(seen.after).toEqual(plain.after);
				expect(seen.viaSelf).toEqual(plain.after);
				expect(seen.state).toEqual(plain.state);
			});

			it("the host's element write through api reads back in the run and reaches the instance", async () => {
				const api = await load();
				const inside = await api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
					const written = writeAny(api.data, name, "element");
					return { written, read: readAny(api.data, name) };
				});
				const twin = twinOf(name, "element");
				expect(inside.written).toEqual(twin.inside);
				expect(inside.read).toEqual(twin.after);
				const seen = await afterRun(api, name);
				expect(seen.after).toEqual(twin.after);
				expect(seen.viaSelf).toEqual(twin.after);
				expect(seen.state).toEqual(twin.state);
			});
		});
	}
);

describe.each(
	["eager", "lazy"].flatMap((mode) =>
		["async", "live"].flatMap((runtime) => PERMISSIONS.map(([label, options]) => ({ mode, runtime, label, options })))
	)
)(
	"what the host reads of a built-in through api in a run with a tree of its own ($mode, $runtime, $label)",
	({ mode, runtime, options }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Load the fixture, with its files loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options });
			opened.push(api);
			await api.data.state();
			await api.writer.read("mapSet");
			return api;
		}

		/**
		 * Run `fn` with the run's view, after the host mounts a module so the run has a tree of its own.
		 * @param {object} api - The api.
		 * @param {function(object): *} fn - What runs after the mount, given the run's view.
		 * @returns {Promise<*>} What `fn` answered.
		 */
		function inOwnTree(api, fn) {
			return api.slothlet.context.run.self({}, async (view) => {
				await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				return fn(view);
			});
		}

		it("is no Proxy outside runs, and in a run before it has a tree of its own it is the front that follows the run's tree (#1142)", async () => {
			const api = await load();
			expect(util.types.isProxy(api.data.map)).toBe(false);
			const inRun = await api.slothlet.context.run({}, () => util.types.isProxy(api.data.map));
			expect(inRun).toBe(true);
			await inOwnTree(api, () => null);
			expect(util.types.isProxy(api.data.map)).toBe(false);
		});

		it("is a Proxy once the run has a tree of its own, not the run's view's, and the same each read", async () => {
			const api = await load();
			const seen = await inOwnTree(api, (view) => ({
				proxy: util.types.isProxy(api.data.map),
				notView: api.data.map !== view.data.map,
				same: api.data.map === api.data.map,
				kinds: [
					api.data.map instanceof Map,
					api.data.set instanceof Set,
					api.data.date instanceof Date,
					api.data.bytes instanceof Uint8Array,
					api.data.pattern instanceof RegExp,
					api.data.view instanceof DataView,
					api.tags instanceof Set
				]
			}));
			expect(seen).toEqual({ proxy: true, notView: true, same: true, kinds: [true, true, true, true, true, true, true] });
		});

		it("answers brand calls as the member path does", async () => {
			const api = await load();
			const seen = await inOwnTree(api, () => {
				const map = api.data.map;
				const bytes = api.data.bytes;
				return [
					Map.prototype.get.call(map, "a"),
					map.get("a"),
					Map.prototype.has.call(map, "b"),
					Object.getOwnPropertyDescriptor(Map.prototype, "size").get.call(map),
					map.size,
					Date.prototype.getTime.call(api.data.date),
					api.data.date.getTime(),
					Object.getPrototypeOf(Uint8Array).prototype.join.call(bytes, ","),
					bytes.join(","),
					RegExp.prototype.test.call(api.data.pattern, "xa"),
					Set.prototype.has.call(api.tags, "a")
				];
			});
			expect(seen).toEqual([1, 1, false, 1, 1, 0, 0, "3,1,4,2", "3,1,4,2", true, true]);
		});

		it("structuredClone gives a plain copy holding the run's content", async () => {
			const api = await load();
			const seen = await inOwnTree(api, () => {
				api.data.map.set("k", 2);
				api.data.date.setTime(42);
				api.data.bytes[0] = 7;
				const map = structuredClone(api.data.map);
				const date = structuredClone(api.data.date);
				const bytes = structuredClone(api.data.bytes);
				const tags = structuredClone(api.tags);
				return {
					proxies: [map, date, bytes, tags].map((value) => util.types.isProxy(value)),
					map: map instanceof Map ? [...map] : null,
					date: date instanceof Date ? date.getTime() : null,
					bytes: bytes instanceof Uint8Array ? [...bytes] : null,
					tags: tags instanceof Set ? [...tags] : null
				};
			});
			expect(seen).toEqual({
				proxies: [false, false, false, false],
				map: [
					["a", 1],
					["k", 2]
				],
				date: 42,
				bytes: [7, 1, 4, 2],
				tags: ["a"]
			});
		});
	}
);
