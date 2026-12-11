/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-self-named-folder-object-run.test.vitest.mjs
 *	@Date: 2026-12-10T06:10:00-08:00 (1796911800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T09:36:59-08:00 (1796924219)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A self-named folder's object default reads as eager builds it, and an await through a run's view settles with the view (#1282, #1289).
 *
 * @description
 * Two shapes of the lazy self-named folder, each read as eager reads it:
 *
 * - A file whose object default is also a named export (`export default o; export { o as obj }`) composes in eager mode as the
 *   node with `obj` its own reference, so `api.ns.o.obj === api.ns.o` and `Object.keys()` lists `x`, `f`, `extra`, `obj`. The
 *   lazy folder gave the module's own object for `obj` and listed only what the object held, because the node did not find the
 *   module object the file exported behind the value the folder composed. A class default with a named alias already read as eager.
 * - Awaiting a node through a run's view (`context.run.self`) settles with the view's node, as the same read after the await does,
 *   for a folder, a callable and a nested self-named folder, loaded or not. A node still to load settled with the instance's own
 *   node, so a write through the awaited value reached the instance instead of staying in the run.
 *
 * Expected values are eager's: the host's reads are asserted outright, and the reads through a run's view are compared with the
 * same reads of an eager twin of the same configuration.
 *
 * Fixtures:
 * ```
 * api_test_self_named_folder_run/ns/o/o.mjs      → object default, `obj` alias of it, `extra`
 * api_test_self_named_folder_run/ns/c/c.mjs      → class default, `klass` alias of it, `extra`
 * api_test_self_named_folder_run/ns/k/k.mjs      → function default, `extra`
 * api_test_self_named_folder_run/ns/f/{a,b}.mjs  → a plain folder of two files
 * api_test_self_named_folder_run/ns/p/q/q.mjs    → a self-named folder below a folder, beside p/sib.mjs
 * ```
 *
 * @module tests/vitests/suites/lazy/lazy-self-named-folder-object-run
 */

import util from "node:util";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

/**
 * The node at a dotted path below a root.
 * @param {object} root - The root.
 * @param {string} path - The dotted path.
 * @returns {*} The node.
 */
const at = (root, path) => path.split(".").reduce((node, key) => node[key], root);

/**
 * A node's keys, sorted: the order a file's exports are listed in is the loader's, so the set is what is compared.
 * @param {object} node - The node.
 * @returns {string[]} The keys.
 */
const keysOf = (node) => Object.keys(node).sort();

/** The keys of the object-default node: the object's own members and the file's two named exports. */
const OBJECT_KEYS = ["extra", "f", "obj", "x"];

describe.each(getMatrixConfigs())(
	"a self-named folder's object default and an await through a run's view (#1282, #1289) > $name",
	({ config }) => {
		const opened = [];

		afterEach(async () => {
			while (opened.length > 0) await opened.pop().shutdown();
		});

		/**
		 * Load the fixture.
		 * @param {object} [extra] - Options beside the matrix's.
		 * @param {string} [mode] - The mode, when not the matrix's.
		 * @returns {Promise<object>} The api.
		 */
		async function load(extra = {}, mode = config.mode) {
			const api = await slothlet({ ...config, mode, base: TEST_DIRS.API_TEST_SELF_NAMED_FOLDER_RUN, silent: true, ...extra });
			opened.push(api);
			return api;
		}

		describe("the object default that is also a named export", () => {
			it("reads `obj` as the node itself once loaded", async () => {
				const api = await load();
				await api.ns.o;
				const node = api.ns.o;
				expect(node.obj).toBe(node);
				expect(keysOf(node)).toEqual(OBJECT_KEYS);
				expect(node.f()).toBe("f");
				expect(node.obj.obj).toBe(node);
			});

			it("reads as eager's inspect does", async () => {
				const api = await load();
				await api.ns.o;
				// The members' order is the loader's, so each is checked on its own: the circular `obj` is what the listing was missing.
				const shown = util.inspect(api.ns.o);
				expect(shown).toMatch(/^<ref \*1> \{/);
				for (const part of ["x: 1", "f: [Function: f]", "extra: 2", "obj: [Circular *1]"]) expect(shown).toContain(part);
			});

			it("a reference read before the load settles to the same node", async () => {
				const api = await load();
				const ref = api.ns.o;
				const awaited = await ref;
				expect(awaited).toBe(api.ns.o);
				expect(awaited.obj).toBe(awaited);
				expect(keysOf(awaited)).toEqual(OBJECT_KEYS);
			});

			it("the class default's alias is the node, as it is in eager", async () => {
				const api = await load();
				const node = await api.ns.c;
				expect(node.klass).toBe(node);
				expect(node.Klass).toBe(node);
				expect(keysOf(node)).toEqual(["Klass", "extra", "klass"].sort());
			});
		});

		describe("awaiting through a run's view", () => {
			/**
			 * What an await through the view settles with, as the view reads the same path after it.
			 * @param {object} api - The api.
			 * @param {string} path - The node's path below `ns`.
			 * @param {boolean} preload - Whether the node loads before the run.
			 * @returns {Promise<{isView: boolean, isHost: boolean, again: boolean}>} The comparison.
			 */
			async function awaitInRun(api, path, preload) {
				if (preload) await at(api.ns, path);
				return api.slothlet.context.run.self({}, async (view) => {
					const awaited = await at(view.ns, path);
					const again = await at(view.ns, path);
					return { isView: awaited === at(view.ns, path), isHost: awaited === at(api.ns, path), again: again === at(view.ns, path) };
				});
			}

			describe.each([false, true])("loaded before the run: %s", (preload) => {
				it.each(["f", "o", "c", "k", "p", "p.q"])("the await of `ns.%s` settles with the view's node", async (path) => {
					const api = await load({ scope: { isolation: "full" } });
					const twin = await load({ scope: { isolation: "full" } }, "eager");
					const seen = await awaitInRun(api, path, preload);
					expect(seen).toEqual({ isView: true, isHost: false, again: true });
					expect(seen).toEqual(await awaitInRun(twin, path, preload));
				});

				it("a write through the awaited nested self-named folder stays in the run", async () => {
					const api = await load({ scope: { isolation: "full" } });
					if (preload) await api.ns.p.q;
					const inRun = await api.slothlet.context.run.self({}, async (view) => {
						const awaited = await view.ns.p.q;
						awaited.marker = 1;
						return view.ns.p.q.marker;
					});
					expect(inRun).toBe(1);
					expect(api.ns.p.q.marker).toBeUndefined();
				});
			});

			it.each([false, true])(
				"the object default reads through the view as eager's twin reads it (loaded before the run: %s)",
				async (preload) => {
					const api = await load({ scope: { isolation: "full" } });
					const twin = await load({ scope: { isolation: "full" } }, "eager");
					/**
					 * What the view reads of the node.
					 * @param {object} target - The api.
					 * @returns {Promise<object>} The reads.
					 */
					const read = async (target) => {
						if (preload) await target.ns.o;
						return target.slothlet.context.run.self({}, async (view) => {
							const node = await view.ns.o;
							return {
								keys: keysOf(node),
								objIsNode: node.obj === node,
								objIsRead: node.obj === view.ns.o.obj,
								f: node.f(),
								extra: node.extra
							};
						});
					};
					const seen = await read(api);
					expect(seen.keys).toEqual(OBJECT_KEYS);
					expect(seen.extra).toBe(2);
					expect(seen).toEqual(await read(twin));
				}
			);
		});
	}
);
