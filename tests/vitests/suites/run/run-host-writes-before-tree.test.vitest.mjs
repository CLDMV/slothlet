/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-writes-before-tree.test.vitest.mjs
 *	@Date: 2026-11-30T21:33:42-08:00 (1796103222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:06:22-08:00 (1796108782)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host's writes through `api` in a run, made before the run has a tree of its own, read back once it
 * has one (#1129).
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
 * Fixture: `api_tests/api_test_run_host_writes_before_tree`, and `api_test_run_write_copies_extra` as the module a run
 * mounts.
 * @module tests/vitests/suites/run/run-host-writes-before-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeValues } from "../../../../api_tests/api_test_run_host_writes_before_tree/lib/values.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const BASE = path.join(FIXTURES, "api_test_run_host_writes_before_tree", "api");
const EXTRA = path.join(FIXTURES, "api_test_run_write_copies_extra", "api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["full", "partial"].map((isolation) => ({ mode, runtime, isolation })))
);

// What gives a run a tree of its own, run in the run. `reload(path)` of a path of the base module reads the base again,
// in or out of a run: its answers are the instance's for the same steps outside any run (see instanceRead).
const TRIGGERS = {
	"api.add": [(api) => api.slothlet.api.add("extra", EXTRA, { id: "extra" }), false],
	"api.remove": [(api) => api.slothlet.api.remove("other"), false],
	"api.reload(path)": [(api) => api.slothlet.api.reload("other"), true]
};

const define = (target, name, value) =>
	`Object.defineProperty(${target}, '${name}', { value: ${value}, writable: true, enumerable: true, configurable: true })`;

// name → [the host's write through `api`, the read of what it wrote, a write made before the run (optional)]. A Map or
// Set node is replaced as a member of its module; a member written on the Map or Set itself (`map.label = …`,
// `map.set(…)`) is a write on the object the node hands out, not through the api, and is not covered here.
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
	setNodeReplace: ["self.data.set = new Set([2])", "[...self.data.set]"]
};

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
			api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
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
		 * What the instance reads after `before`, `write` and `own`, all made outside any run, on an instance of its own.
		 * @param {string|undefined} before - The write made first.
		 * @param {string} write - The write.
		 * @param {function(object): Promise<*>} own - The change to the tree.
		 * @param {string} read - The read.
		 * @returns {Promise<*>} The read.
		 */
		async function instanceRead(before, write, own, read) {
			const other = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
			try {
				await other.writer.warm();
				if (before) evaluate(other, before);
				evaluate(other, write);
				await own(other);
				await other.data.ready();
				return evaluate(other, read);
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
					const inTree = rereads ? await instanceRead(before, write, own, read) : expected;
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

			describe.each(Object.entries(TRIGGERS))("the run's tree made by %s", (_trigger, [own]) => {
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
