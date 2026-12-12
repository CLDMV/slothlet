/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-builtin-front.test.vitest.mjs
 *	@Date: 2026-12-01T11:30:09-08:00 (1796153409)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-04T18:24:29-08:00 (1796437469)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The plain twin of an element write, and what the host reads of a built-in through `api` in a run that
 * has a tree of its own, where the host reads a front over the run's copy while the run's view and module code's
 * `self` keep writing the run's copy alone (#981).
 * @description
 * A file exports a `Map`, a `Set`, a `Date`, a `Uint8Array`, a `RegExp` and a `DataView`, and another a `Set` as its
 * default export. The plain-twin check runs each element write on plain values and reads what it changes. Once a run
 * mounts a module with `api.slothlet.api.add()` (so the run has a tree of its own), the host's `api.data.map` is a
 * Proxy (`util.types.isProxy`) that is not the view's `view.data.map`, answers `instanceof` and brand calls, and
 * `structuredClone` of it is a plain copy holding the run's content. Before the run has a tree of its own, and
 * outside runs, it is no Proxy.
 *
 * Eager and lazy, async and live, permissions off and on.
 *
 * Fixture: `api_tests/api_test_run_host_builtin_front` (`lib/elements.mjs` holds the element writes), and
 * `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/suites/run/run-host-builtin-front
 */

import path from "node:path";
import util from "node:util";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { DEFAULT_WRITES, makeData, makeDefault, stateOfData } from "../../../../api_tests/api_test_run_host_builtin_writes/lib/rows.mjs";
import { ELEMENT_WRITES, readAny, writeAny } from "../../../../api_tests/api_test_run_host_builtin_front/lib/elements.mjs";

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
