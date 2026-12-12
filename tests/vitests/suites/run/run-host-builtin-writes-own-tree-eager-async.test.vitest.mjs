/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-builtin-writes-own-tree-eager-async.test.vitest.mjs
 *	@Date: 2026-12-04T14:00:00-08:00 (1796421600)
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
 * @fileoverview The host's write-class built-in method call through `api`, in a run that has a tree of its own, is
 * written through to the instance and made in the run's tree too (#981), over the eager / async part of the matrix.
 * @description
 * A file exports a `Map`, a `Set`, a `Date`, a `Uint8Array`, a `RegExp` and a `DataView`, and another a `Set` as its
 * default export. In a run that first mounts a module with `api.slothlet.api.add()` (so the run has a tree of its own), the host calls a member the family table
 * classes as a write on one of them through `api`: once through the member path (`api.data.map.set(k, v)`) and once as
 * a brand call (`Map.prototype.set.call(api.data.map, k, v)`), each on a fresh instance. No module code runs, so it is
 * a host write: it answers what the same call answers on plain values (the twin), the host reads it back through `api`
 * in the run both ways, and after the run the instance holds it, read through `api`, through `self` and by the file on
 * its own values (the default export is read through `api` and `self`).
 *
 * Module code making the same writes through `self` keeps to the isolation mode: under full isolation the run keeps
 * them and the instance is as it was; under partial isolation `self` writes the run's tree once the run has one.
 *
 * Eager and lazy, async and live, permissions off and on, full and partial isolation.
 *
 * Fixture: `api_tests/api_test_run_host_builtin_writes` (`lib/rows.mjs` holds the writes), and
 * `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/suites/run/run-host-builtin-writes-own-tree-eager-async
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import {
	DATA_WRITES,
	DEFAULT_WRITES,
	makeData,
	makeDefault,
	readData,
	stateOfData,
	writeData
} from "../../../../api_tests/api_test_run_host_builtin_writes/lib/rows.mjs";

const BASE = path.resolve("api_tests/api_test_run_host_builtin_writes/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const RULES = [
	{ caller: "writer.**", target: "data.**:write", effect: "allow" },
	{ caller: "writer.**", target: "data:write", effect: "allow" }
];

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			["permissions on", { permissions: { policy: "allow", rules: RULES } }]
		].flatMap(([label, options]) => ["full", "partial"].map((isolation) => ({ mode, runtime, label, options, isolation })))
	)
);

/** Whether a write is to the `tags` file's default export rather than to a value the `data` file exports. */
const isDefault = (name) => Object.hasOwn(DEFAULT_WRITES, name);

/**
 * What the plain values hold, for the `data` file's values (the default export has no report of its own).
 * @param {string} name - A write's name.
 * @param {object} data - The values.
 * @returns {object|null} Their state.
 */
const stateFor = (name, data) => (isDefault(name) ? null : stateOfData(data));

/**
 * The same write on plain values: what it answers and reads back, and what the values hold after.
 * @param {string} name - A `DATA_WRITES` or `DEFAULT_WRITES` key.
 * @param {"member"|"brand"} how - How the write is made.
 * @returns {{inside: object, after: object, state: object|null}} The answers.
 */
function twinOf(name, how) {
	const data = isDefault(name) ? makeDefault() : makeData();
	const inside = writeData(data, name, how);
	return { inside, after: readData(data, name), state: stateFor(name, data) };
}

/**
 * Plain values no write reached: what they read and hold.
 * @param {string} name - A `DATA_WRITES` or `DEFAULT_WRITES` key.
 * @returns {{after: object, state: object|null}} The answers.
 */
function untouched(name) {
	const data = isDefault(name) ? makeDefault() : makeData();
	return { after: readData(data, name), state: stateFor(name, data) };
}

const WRITES = [...Object.keys(DATA_WRITES), ...Object.keys(DEFAULT_WRITES)];

describe.each(CONFIGS.filter(({ mode, runtime }) => mode === "eager" && runtime === "async"))(
	"the host's built-in writes through api in a run with a tree of its own ($mode, $runtime, $label, $isolation isolation)",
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
		 * Run `write` in a run that mounts a module first, so it has a tree of its own, and read back with `readBack`.
		 * @param {object} api - The api.
		 * @param {function(): *} write - The write.
		 * @param {function(): *} readBack - The read.
		 * @returns {Promise<{written: *, read: *}>} What each answered.
		 */
		function inOwnTree(api, write, readBack) {
			return api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				const written = await write();
				return { written, read: await readBack() };
			});
		}

		/**
		 * Make one write in a run with a tree of its own, and read what the instance holds after the run.
		 * @param {string} name - A `DATA_WRITES` or `DEFAULT_WRITES` key.
		 * @param {"member"|"brand"} how - How the write is made.
		 * @param {"host"|"module"} by - Whether the host writes through `api` or module code through `self`.
		 * @returns {Promise<object>} What the write answered and read in the run, and what the instance holds after.
		 */
		async function writeOnce(name, how, by) {
			const api = await load();
			const holder = () => (isDefault(name) ? api : api.data);
			const inside =
				by === "host"
					? await inOwnTree(
							api,
							() => writeData(holder(), name, how),
							() => readData(holder(), name)
						)
					: await inOwnTree(
							api,
							() => api.writer.write(name, how),
							() => api.writer.read(name)
						);
			const state = isDefault(name) ? null : await api.data.state();
			return { inside, after: readData(holder(), name), viaSelf: await api.writer.read(name), state };
		}

		describe.each(WRITES)("%s", (name) => {
			describe.each(["member", "brand"])("through the %s path", (how) => {
				it("the host's write answers as on plain values, reads back in the run and is kept after it", async () => {
					const seen = await writeOnce(name, how, "host");
					const twin = twinOf(name, how);
					expect(seen.inside.written).toEqual(twin.inside);
					expect(seen.inside.read).toEqual(twin.after);
					expect(seen.after).toEqual(twin.after);
					expect(seen.viaSelf).toEqual(twin.after);
					expect(seen.state).toEqual(twin.state);
				});

				it("module code's write through self keeps to the isolation mode", async () => {
					const seen = await writeOnce(name, how, "module");
					const twin = twinOf(name, how);
					const plain = untouched(name);
					// The module reads its own write in the run, as on plain values.
					expect(seen.inside.written).toEqual(twin.inside);
					expect(seen.inside.read).toEqual(twin.after);
					// Neither mode carries it to the instance once the run has a tree of its own.
					expect(seen.after).toEqual(plain.after);
					expect(seen.viaSelf).toEqual(plain.after);
					expect(seen.state).toEqual(plain.state);
				});
			});
		});
	}
);
