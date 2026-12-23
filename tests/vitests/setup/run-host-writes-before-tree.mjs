/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/run-host-writes-before-tree.mjs
 *	@Date: 2026-11-30T21:33:42-08:00 (1796103222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T02:15:49-08:00 (1797675349)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared body of the host's writes through `api` in a run, made before the run has a tree of its own, read
 * back once it has one (#1129).
 * @description
 * Inside a run, a write the host makes through `api` before the run has a tree of its own goes to the instance. Once the
 * run gets a tree of its own (an `api.slothlet.api.add()`, `remove()` or `reload(path)` in the run), reads through `api`
 * answer from that tree, which holds the instance as of the run's start for what nobody in the run changed. What the
 * run changed on the instance before that, the host's writes and (with partial isolation) module code's writes through
 * `self`, is in the run's tree too, in the order made, so reads in the run give back what was written, as plain JS does.
 * A module's own writes through `self` that a full-isolation run kept are kept as well, and stay out of the instance.
 *
 * Every write runs once through `api` and once on a plain-JS twin of the module's values (`lib/values.mjs`); the
 * twin's answers are the expected ones. Eager and lazy, async and live, full and partial isolation.
 *
 * The cases are spread over the `suites/run/run-host-writes-before-tree-*.test.vitest.mjs` files by mode and runtime (see
 * {@link describeRunHostWritesBeforeTree}) so each file finishes in a few minutes; together they run every case the
 * single file ran.
 *
 * Fixture: `api_tests/api_test_run_host_writes_before_tree`, and `api_test_run_write_copies_extra` as the module a run
 * mounts.
 * @module tests/vitests/setup/run-host-writes-before-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "./vitest-helper.mjs";
import { makeValues } from "../../../api_tests/api_test_run_host_writes_before_tree/lib/values.mjs";
import { READ } from "../../../api_tests/api_test_run_host_writes_before_tree/lib/closings.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const BASE = path.join(FIXTURES, "api_test_run_host_writes_before_tree", "api");
const EXTRA = path.join(FIXTURES, "api_test_run_write_copies_extra", "api");
// A module of its own that closes and reads `data.cfg.nested` through its `self` (mounted before the run).
const LOOKER = path.join(FIXTURES, "api_test_run_host_writes_before_tree", "looker");

const ISOLATIONS = ["full", "partial"];

// What gives a run a tree of its own, run in the run. `reload(path)` of a path of the base module reads the base again:
// its answers are those of a run that already had a tree of its own when the change was made (see forkedRead).
const TRIGGERS = {
	"api.add": [(api) => api.slothlet.api.add("extra", EXTRA, { id: "extra" }), false],
	"api.remove": [(api) => api.slothlet.api.remove("other"), false],
	"api.reload(path)": [(api) => api.slothlet.api.reload("other"), true]
};

const define = (target, name, value) =>
	`Object.defineProperty(${target}, '${name}', { value: ${value}, writable: true, enumerable: true, configurable: true })`;

// name → [the host's write through `api`, the read of what it wrote, a write made before the run (optional)]: members,
// prototypes and closings at the root, on a module's node and below it, and changes made on a built-in object a node
// hands out (a `Map`, a `Set`, a `Date`, a typed array), through its own methods or on the object itself.
const WRITES = {
	rootSet: ["self.hostRoot = { a: 1 }", "self.hostRoot.a"],
	rootDeep: ["(self.hostRoot = { a: { b: 1 } }, self.hostRoot.a.b = 2)", "self.hostRoot.a.b"],
	rootDefine: [define("self", "hostDefined", 2), "self.hostDefined"],
	rootDelete: ["delete self.hostOld", "'hostOld' in self", "self.hostOld = 1"],
	rootReplace: ["self.hostOld = 2", "self.hostOld", "self.hostOld = 1"],
	setMember: ["self.data.cfg.n = 2", "self.data.cfg.n"],
	setNested: ["self.data.cfg.nested.a = 2", "self.data.cfg.nested.a"],
	define: [define("self.data.cfg", "d", 3), "self.data.cfg.d"],
	deleteMember: ["delete self.data.cfg.n", "['n' in self.data.cfg, self.data.cfg.n]"],
	deleteNested: ["delete self.data.cfg.nested.a", "'a' in self.data.cfg.nested"],
	newObject: ["self.data.cfg.fresh = { k: { d: 1 } }", "self.data.cfg.fresh.k.d"],
	deepIntoNew: ["(self.data.cfg.fresh = { k: 1 }, self.data.cfg.fresh.k = 2)", "self.data.cfg.fresh.k"],
	replaceObject: ["self.data.cfg = { n: 5 }", "[self.data.cfg.n, 'nested' in self.data.cfg]"],
	twice: ["(self.data.cfg.n = 2, self.data.cfg.n = 3)", "self.data.cfg.n"],
	arrayPush: ["self.data.list.push(3)", "[...self.data.list]"],
	arrayIndex: ["self.data.list[0] = 9", "[...self.data.list]"],
	arrayDelete: ["delete self.data.list[0]", "[0 in self.data.list, self.data.list.length]"],
	arrayReplace: ["self.data.list = [7]", "[...self.data.list]"],
	arrayDefine: [define("self.data.list", "tag", 4), "self.data.list.tag"],
	mapReplace: ["self.data.map = new Map([['k', 2]])", "self.data.map.get('k')"],
	setNodeReplace: ["self.data.set = new Set([2])", "[...self.data.set]"],
	protoRoot: ["Object.setPrototypeOf(self, { inherited: 1 })", "self.inherited"],
	protoModule: ["Object.setPrototypeOf(self.data, { inherited: 1 })", "self.data.inherited"],
	protoObject: ["Object.setPrototypeOf(self.data.cfg, { inherited: 1 })", "self.data.cfg.inherited"],
	protoArray: ["Object.setPrototypeOf(self.data.list, { inherited: 1 })", "self.data.list.inherited"],
	closeModule: ["Object.preventExtensions(self.data)", "Object.isExtensible(self.data)"],
	closeObject: ["Object.preventExtensions(self.data.cfg.nested)", "Object.isExtensible(self.data.cfg.nested)"],
	sealObject: ["Object.seal(self.data.cfg.nested)", "[Object.isSealed(self.data.cfg.nested), Object.isFrozen(self.data.cfg.nested)]"],
	freezeObject: ["Object.freeze(self.data.cfg.nested)", "Object.isFrozen(self.data.cfg.nested)"],
	freezeArray: ["Object.freeze(self.data.list)", "Object.isFrozen(self.data.list)"],
	mapSet: ["self.data.map.set('k', 3)", "[...self.data.map]"],
	mapDeleteEntry: ["self.data.map.delete('k')", "[...self.data.map]"],
	mapClear: ["self.data.map.clear()", "self.data.map.size"],
	mapLabel: ["self.data.map.label = 'x'", "self.data.map.label"],
	mapDefine: [define("self.data.map", "tag", 4), "self.data.map.tag"],
	mapDeleteMember: ["delete self.data.map.tag0", "'tag0' in self.data.map"],
	setAdd: ["self.data.set.add(3)", "[...self.data.set]"],
	setDeleteEntry: ["self.data.set.delete(1)", "[...self.data.set]"],
	setLabel: ["self.data.set.label = 'x'", "self.data.set.label"],
	setDefine: [define("self.data.set", "tag", 4), "self.data.set.tag"],
	dateSet: ["self.data.date.setTime(5)", "self.data.date.getTime()"],
	bytesIndex: ["self.data.bytes[0] = 9", "[...self.data.bytes]"],
	bytesFill: ["self.data.bytes.fill(4)", "[...self.data.bytes]"]
};

// Changes module code makes through `self` (`writer.change(name)`), name → what `writer.look(name)` then reads, as
// plain JS reads it, and as it read before the change. A full-isolation run keeps them, and reads them back as plain JS
// does while the instance's node stays as it was (#1133); partial isolation lets them reach the instance. The `…Write`
// rows read whether a write to the closed node throws as it does in strict code, and what the node holds after it.
const SELF_CHANGES = {
	proto: [1, undefined],
	preventExtensions: [false, true],
	seal: [true, false],
	freeze: [true, false],
	preventExtensionsWrite: [
		[true, false],
		[false, true]
	],
	sealWrite: [
		[true, true],
		[false, false]
	],
	freezeWrite: [
		[true, 1],
		[false, 9]
	],
	mapSet: [3, 1],
	mapLabel: ["m", undefined],
	setAdd: [true, false],
	date: [5, 0],
	bytes: [9, 1]
};

// The closings `lib/closings.mjs` makes, name → what is read after it, as plain JS reads it, and as it read before it.
const CLOSINGS = Object.fromEntries(
	["preventExtensions", "seal", "freeze", "preventExtensionsWrite", "sealWrite", "freezeWrite"].map((name) => [name, SELF_CHANGES[name]])
);

/**
 * Run `src` with `self` bound to `root`.
 * @param {object} root - The api, or the plain-JS twin.
 * @param {string} src - The expression.
 * @returns {*} Its value.
 */
function evaluate(root, src) {
	return new Function("self", `return (${src});`)(root);
}

/**
 * What the plain-JS twin reads after `before` and `write`, in a run and after it.
 * @param {string|undefined} before - The write made before the run.
 * @param {string} write - The write.
 * @param {string} read - The read.
 * @returns {*} The read.
 */
function plainRead(before, write, read) {
	const root = { data: makeValues() };
	if (before) evaluate(root, before);
	evaluate(root, write);
	return evaluate(root, read);
}

/**
 * The host's writes before a run has a tree of its own, for one mode and runtime over both isolations.
 * @param {object} subset - The mode and runtime to run.
 * @param {string} subset.mode - The instance mode (`eager` or `lazy`).
 * @param {string} subset.runtime - The runtime (`async` or `live`).
 * @returns {void} Registers the tests.
 */
export function describeRunHostWritesBeforeTree({ mode, runtime }) {
	const CONFIGS = ISOLATIONS.map((isolation) => ({ mode, runtime, isolation }));

	describe.each(CONFIGS)(
		"the host's writes before a run has a tree of its own ($mode, $runtime, $isolation)",
		({ mode, runtime, isolation }) => {
			let api;

			afterEach(async () => {
				await api?.slothlet?.shutdown?.();
				api = null;
			});

			/**
			 * Load the fixture, the `data` module loaded.
			 * @returns {Promise<object>} The api.
			 */
			async function load() {
				api = await slothlet({ api: { mutations: { freeze: true } }, base: BASE, mode, runtime, silent: true, scope: { isolation } });
				await api.writer.warm();
				return api;
			}

			/**
			 * Load what a lazy run's tree has not loaded yet, so a read after it reads the module's values.
			 * @returns {Promise<void>}
			 */
			async function loaded() {
				await api.data.ready();
			}

			/**
			 * What a run reads after `write` and `own` when the run already had a tree of its own before `write` (an
			 * `api.slothlet.api.add()` first), on an instance of its own: the answer for a trigger that reads the base again.
			 * @param {string|undefined} before - The write made before the run.
			 * @param {string} write - The write.
			 * @param {function(object): Promise<*>} own - The change to the tree.
			 * @param {string} read - The read.
			 * @returns {Promise<*>} The read.
			 */
			async function forkedRead(before, write, own, read) {
				const other = await slothlet({
					api: { mutations: { freeze: true } },
					base: BASE,
					mode,
					runtime,
					silent: true,
					scope: { isolation }
				});
				try {
					await other.writer.warm();
					if (before) evaluate(other, before);
					return await other.slothlet.context.run({}, async () => {
						await other.slothlet.api.add("extra", EXTRA, { id: "extra" });
						evaluate(other, write);
						await own(other);
						await other.data.ready();
						return evaluate(other, read);
					});
				} finally {
					await other.slothlet.shutdown();
				}
			}

			/**
			 * What module code reads through `self` after `writer.change(name)` and `own` in a run that already had a tree of
			 * its own before the change, on an instance of its own (see {@link forkedRead}).
			 * @param {string} name - The change.
			 * @param {function(object): Promise<*>} own - The change to the tree.
			 * @returns {Promise<*>} The read.
			 */
			async function forkedSelfRead(name, own) {
				const other = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
				try {
					await other.writer.warm();
					return await other.slothlet.context.run({}, async () => {
						await other.slothlet.api.add("extra", EXTRA, { id: "extra" });
						await other.writer.change(name);
						await own(other);
						return other.writer.look(name);
					});
				} finally {
					await other.slothlet.shutdown();
				}
			}

			describe.each(Object.entries(TRIGGERS))("the run's tree made by %s", (_trigger, [own, rereads]) => {
				describe.each(Object.entries(WRITES))("%s", (_name, [write, read, before]) => {
					it("reads back as plain JS in the run once the run has its own tree, and the instance holds it after the run", async () => {
						await load();
						if (before) evaluate(api, before);
						const expected = plainRead(before, write, read);
						const inTree = rereads ? await forkedRead(before, write, own, read) : expected;
						const seen = await api.slothlet.context.run({}, async () => {
							evaluate(api, write);
							const first = evaluate(api, read);
							await own(api);
							await loaded();
							return [first, evaluate(api, read)];
						});
						expect(seen).toEqual([expected, inTree]);
						expect(evaluate(api, read)).toEqual(expected);
					});
				});

				it("keeps the instance as of the run's start for a member the host did not write", async () => {
					await load();
					let release;
					const gate = new Promise((resolve) => (release = resolve));
					let started;
					const opened = new Promise((resolve) => (started = resolve));
					const ran = api.slothlet.context.run({}, async () => {
						api.data.cfg.n = 2;
						started();
						await gate;
						await own(api);
						await loaded();
						return [api.data.cfg.n, api.data.cfg.m];
					});
					await opened;
					api.data.cfg.m = 7;
					release();
					expect(await ran).toEqual([2, 1]);
					expect([api.data.cfg.n, api.data.cfg.m]).toEqual([2, 7]);
				});
			});

			describe("module code's writes through self", () => {
				// order → [what the run reads once it has its own tree, what the instance holds after the run]
				const ORDERS = {
					"host, then module": [
						async () => {
							api.data.cfg.n = 2;
							await api.writer.setN(5);
						},
						5,
						isolation === "full" ? 2 : 5
					],
					"module, then host": [
						async () => {
							await api.writer.setN(5);
							api.data.cfg.n = 2;
						},
						2,
						2
					]
				};

				describe.each(Object.entries(TRIGGERS))("the run's tree made by %s", (_trigger, [own, rereads]) => {
					it.each(Object.entries(ORDERS))(
						"%s: the run reads the later write, through api and self",
						async (_order, [writes, inRun, after]) => {
							await load();
							const seen = await api.slothlet.context.run({}, async () => {
								await writes();
								await own(api);
								await loaded();
								return [api.data.cfg.n, await api.writer.n()];
							});
							expect(seen).toEqual([inRun, inRun]);
							expect(api.data.cfg.n).toBe(after);
							expect(await api.writer.n()).toBe(after);
						}
					);

					it.each(Object.entries(SELF_CHANGES))(
						"%s through self reads back through self once the run has its own tree",
						async (name, [changed, unchanged]) => {
							await load();
							const inTree = rereads ? await forkedSelfRead(name, own) : changed;
							const seen = await api.slothlet.context.run({}, async () => {
								await api.writer.change(name);
								const first = await api.writer.look(name);
								await own(api);
								return [first, await api.writer.look(name)];
							});
							expect(seen).toEqual([changed, inTree]);
							expect(await api.writer.look(name)).toEqual(isolation === "full" ? unchanged : changed);
						}
					);

					it.each(Object.entries(CLOSINGS))(
						"%s through self once the run has its own tree reads back for the same file, another file, another module and the host",
						async (name, [changed, unchanged]) => {
							await load();
							await api.slothlet.api.add("looker", LOOKER, { id: "looker" });
							const seen = await api.slothlet.context.run({}, async () => {
								await own(api);
								await loaded();
								await api.reader.close(name);
								return [await api.reader.read(name), await api.writer.read(name), await api.looker.read(name), READ[name](api)];
							});
							expect(seen).toEqual([changed, changed, changed, changed]);
							// The closing is made on the run's tree, which module code from the run writes into instead of the
							// instance in both modes: the instance's node stays open.
							expect(await api.reader.read(name)).toEqual(unchanged);
						}
					);

					it("a built-in module code read through self and the host then changed reads the host's change, through api and self", async () => {
						await load();
						const seen = await api.slothlet.context.run({}, async () => {
							await api.writer.look("mapSet");
							api.data.map.set("k", 7);
							api.data.map.label = "h";
							await own(api);
							await loaded();
							return [api.data.map.get("k"), api.data.map.label, await api.writer.look("mapSet"), await api.writer.look("mapLabel")];
						});
						expect(seen).toEqual([7, "h", 7, "h"]);
						expect([api.data.map.get("k"), api.data.map.label]).toEqual([7, "h"]);
					});

					it("a built-in the host held from before the run and changed in it reads the change, through api and self", async () => {
						await load();
						const held = api.data.map;
						const seen = await api.slothlet.context.run({}, async () => {
							held.set("k", 8);
							await own(api);
							await loaded();
							return [api.data.map.get("k"), await api.writer.look("mapSet")];
						});
						expect(seen).toEqual([8, 8]);
						expect(api.data.map.get("k")).toBe(8);
					});

					it("a module's write alone reads back in the run, and reaches the instance only with partial isolation", async () => {
						await load();
						const seen = await api.slothlet.context.run({}, async () => {
							await api.writer.setN(5);
							await own(api);
							await loaded();
							return [api.data.cfg.n, await api.writer.n()];
						});
						expect(seen).toEqual([5, 5]);
						expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 5);
					});
				});
			});
		}
	);
}
