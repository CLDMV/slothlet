/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-stored-node-mounted-tree.test.vitest.mjs
 *	@Date: 2026-12-22T04:01:00-08:00 (1797940860)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T04:01:00-08:00 (1797940860)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a run stores under a key reads and writes as the node does in plain JS in every shape of run:
 * with no tree, with a tree mounted before or after the key is stored, in a run opened inside a run, and in a run
 * opened inside a run that has a tree. Each scenario runs on the run's view and on a plain-JS twin of the instance's
 * values, and the two answer alike (#1567, #1577, #1580).
 *
 * Fixture: `api_tests/api_test_run_stored_node_reference`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_stored_node_reference/lib/values.mjs";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");
const START = stateOf(makeValues());

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of [false, true]) CONFIGS.push({ mode, runtime, permissions });
	}
}

/**
 * Define a data property on an object, as a module would.
 * @param {object} target - The object.
 * @param {string} key - The key.
 * @param {*} value - The value.
 * @returns {void}
 */
function define(target, key, value) {
	Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
}

/**
 * The scenarios: each stores a node under a key and mounts at a point of its own, then reads and writes through the key and
 * the node's path. `mount` is a no-op on the plain twin and where the run already has its tree.
 */
const SCENARIOS = {
	"a node stored under the run's own key, then a mount": async (v, mount, same) => {
		v.cfg = v.data.box;
		await mount(v);
		const read = JSON.stringify(v.cfg);
		v.cfg.inner.n = 5;
		return [read, v.cfg.inner.n, v.data.box.inner.n, same(v.cfg, v.data.box)];
	},
	"a node stored under a key of a node, then a mount": async (v, mount, same) => {
		v.data.h = v.data.box;
		await mount(v);
		const read = JSON.stringify(v.data.h);
		v.data.h.inner.n = 5;
		return [read, v.data.h.inner.n, v.data.box.inner.n, same(v.data.h, v.data.box)];
	},
	"a write below the node's own path reads through a key stored before a mount": async (v, mount, same) => {
		v.x = v.data.box;
		await mount(v);
		v.data.box.inner.n = 6;
		return [v.x.inner.n, same(v.x, v.data.box)];
	},
	"a node stored under a key of a node is the node, and a write through either reads through both": async (v, mount, same) => {
		await mount(v);
		v.data.holder = v.data.box;
		v.data.holder.inner.n = 5;
		const first = [v.data.box.inner.n, same(v.data.holder, v.data.box)];
		v.data.box.inner.n = 6;
		return [first, v.data.holder.inner.n];
	},
	"a node stored under the run's own key is the node, and a write through either reads through both": async (v, mount, same) => {
		await mount(v);
		v.x = v.data.box;
		v.x.inner.n = 5;
		const first = [v.data.box.inner.n, same(v.x, v.data.box)];
		v.data.box.inner.n = 6;
		return [first, v.x.inner.n];
	},
	"a member deleted and defined through the stored key reads through the node's path": async (v, mount) => {
		await mount(v);
		v.x = v.data.box;
		delete v.x.inner.n;
		define(v.x.inner, "q", 7);
		return ["n" in v.data.box.inner, v.data.box.inner.q, "n" in v.x.inner, v.x.inner.q];
	},
	"a node stored under a key of an object the run made is the node": async (v, mount, same) => {
		await mount(v);
		v.ns = {};
		v.ns.y = v.data.box;
		v.ns.y.inner.n = 5;
		return [v.data.box.inner.n, same(v.ns.y, v.data.box), v.ns.y.inner.n];
	},
	"a parent stored below its own child is the parent": async (v, mount, same) => {
		await mount(v);
		v.data.box.up = v.data;
		v.data.box.up.box.inner.n = 5;
		return [v.data.box.inner.n, same(v.data.box.up, v.data), same(v.data.box.up.box, v.data.box)];
	},
	"a node stored at two keys is one node": async (v, mount, same) => {
		await mount(v);
		v.a = v.data.box;
		v.b = v.data.box;
		v.a.inner.n = 4;
		return [v.a.inner.n, v.b.inner.n, same(v.a, v.b)];
	},
	"a node stored under one of its own members is the node": async (v, mount, same) => {
		await mount(v);
		v.data.box.me = v.data.box;
		v.data.box.me.inner.n = 5;
		return [v.data.box.inner.n, same(v.data.box.me, v.data.box), same(v.data.box.me.me, v.data.box)];
	},
	"a node stored under one of its own members through the run's key is the node": async (v, mount, same) => {
		await mount(v);
		v.x = v.data.box;
		v.x.me = v.x;
		v.x.me.inner.n = 5;
		return [v.data.box.inner.n, v.x.me.me.inner.n, same(v.x.me, v.x), "me" in v.data.box];
	},
	"a module handed a node stored under one of its own members writes through it": async (v, mount) => {
		await mount(v);
		v.data.box.me = v.data.box;
		const wrote = await v.writer.put(v.data.box.me);
		return [wrote, v.data.box.inner.n, v.data.box.me.inner.n];
	},
	"a module handed the stored key writes through it": async (v, mount) => {
		await mount(v);
		v.data.holder = v.data.box;
		const wrote = await v.writer.put(v.data.holder);
		return [wrote, v.data.holder.inner.n, v.data.box.inner.n];
	}
};

/**
 * Scenarios that keep to runs which build no tree of their own: what a run writes below an object it made is held by that
 * object, and the tree a run gets is built from what the run wrote to the api, so the members go with it only there.
 */
const UNMOUNTED = {
	"a node stored under a key of an object the run made": async (v, mount, same) => {
		v.ns = {};
		v.ns.y = v.data.box;
		await mount(v);
		const read = JSON.stringify(v.ns.y);
		v.ns.y.inner.n = 5;
		return [read, v.ns.y.inner.n, v.data.box.inner.n, same(v.ns.y, v.data.box)];
	}
};

/**
 * The plain twin of the instance's values, with the module call a scenario makes.
 * @returns {object} The twin.
 */
function makeTwin() {
	return {
		data: makeValues(),
		writer: {
			put(node) {
				node.inner.n = 5;
				return node.inner.n;
			}
		}
	};
}

describe.each(CONFIGS)(
	"a node stored in a run reads and writes as the node does — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture.
		 * @param {boolean} loaded - Whether every folder is loaded before the run starts.
		 * @returns {Promise<object>} The api.
		 */
		async function load(loaded) {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(permissions ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			if (loaded) {
				await api.data.raw();
				await api.twin.raw();
				await api.writer.ready();
			}
			return api;
		}

		/**
		 * Check that the instance is as it started.
		 * @returns {Promise<void>}
		 */
		async function unchanged() {
			expect(await api.data.raw()).toBe(START.box);
		}

		/**
		 * Mount a module in a run.
		 * @param {object} view - The run's view.
		 * @returns {Promise<void>} Resolves once mounted.
		 */
		async function mountIn(view) {
			await view.slothlet.api.add("ext1", EXT);
		}

		/**
		 * Mount nothing.
		 * @returns {Promise<void>} Resolves at once.
		 */
		async function noMount() {}

		/**
		 * Mount a module in a run opened inside another, through the host's api.
		 * @returns {Promise<void>} Resolves once mounted.
		 */
		async function mountHost() {
			await api.slothlet.api.add("ext1", EXT);
		}

		/**
		 * Whether two values are the same one. Once the run has built a tree of its own at the scenario's mount, a node a key
		 * holds is read as the tree reads it, which hands the key and the path two views of one node: only reads and writes
		 * are compared there.
		 * @param {boolean} mounts - Whether the scenario's run builds its own tree.
		 * @returns {function(*, *): boolean} The comparison.
		 */
		const sameWhen = (mounts) => (first, second) => mounts || first === second;

		const SHAPES = {
			"a run with no tree": (steps) => api.slothlet.context.run.self({}, (v) => steps(v, noMount, sameWhen(false))),
			"a run that mounts a module where the scenario says": (steps) =>
				api.slothlet.context.run.self({}, (v) => steps(v, mountIn, sameWhen(true))),
			"a run opened inside a run": (steps) =>
				api.slothlet.context.run.self({}, async () => api.slothlet.context.run.self({}, (v) => steps(v, noMount, sameWhen(false)))),
			"a run opened inside a run, which mounts where the scenario says": (steps) =>
				api.slothlet.context.run.self({}, async () => api.slothlet.context.run.self({}, (v) => steps(v, mountHost, sameWhen(true)))),
			"a run opened inside a run that has a tree": (steps) =>
				api.slothlet.context.run.self({}, async (outer) => {
					await mountIn(outer);
					return api.slothlet.context.run.self({}, (v) => steps(v, noMount, sameWhen(false)));
				}),
			"a run opened inside a run that has a tree, and mounts too": (steps) =>
				api.slothlet.context.run.self({}, async (outer) => {
					await mountIn(outer);
					return api.slothlet.context.run.self({}, (v) => steps(v, mountHost, sameWhen(true)));
				})
		};

		for (const [shape, inShape] of Object.entries(SHAPES)) {
			describe(shape, () => {
				for (const [name, steps] of Object.entries(/mounts/.test(shape) ? SCENARIOS : { ...SCENARIOS, ...UNMOUNTED })) {
					it(name, async () => {
						await load(true);
						const expected = await steps(makeTwin(), noMount, sameWhen(false));
						const seen = await inShape(steps);
						expect(seen).toEqual(expected);
						await unchanged();
					});
				}
			});
		}

		if (mode === "lazy") {
			describe("a folder that has not loaded yet", () => {
				it("a write below a node stored under the run's own key reads through the node's path", async () => {
					await load(false);
					const seen = await api.slothlet.context.run.self({}, async (v) => {
						v.x = v.data.box;
						v.x.inner.n = 5;
						return [await v.data.box.inner.n, await v.x.inner.n];
					});
					expect(seen).toEqual([5, 5]);
					await unchanged();
				});

				it("a write below a node stored under a key of a node reads through the node's path", async () => {
					await load(false);
					const seen = await api.slothlet.context.run.self({}, async (v) => {
						v.data.holder = v.data.box;
						v.data.holder.inner.n = 5;
						return [await v.data.box.inner.n, await v.data.holder.inner.n];
					});
					expect(seen).toEqual([5, 5]);
					await unchanged();
				});

				it("a write through the node's path reads through a key stored before it", async () => {
					await load(false);
					const seen = await api.slothlet.context.run.self({}, async (v) => {
						v.x = v.data.box;
						v.data.box.inner.n = 6;
						return [await v.x.inner.n, await v.data.box.inner.n];
					});
					expect(seen).toEqual([6, 6]);
					await unchanged();
				});

				it("a node stored under the run's own key, then a mount, is read and written as the node", async () => {
					await load(false);
					const seen = await api.slothlet.context.run.self({}, async (v) => {
						v.x = v.data.box;
						await mountIn(v);
						v.x.inner.n = 5;
						return [JSON.stringify(await v.x), await v.x.inner.n, await v.data.box.inner.n];
					});
					expect(seen).toEqual([JSON.stringify({ inner: { n: 5 } }), 5, 5]);
					await unchanged();
				});
			});
		}

		describe("a key an outer run stored is read by an inner run that mounts", () => {
			it("the inner run reads and writes the node as the outer run holds it", async () => {
				await load(true);
				const seen = await api.slothlet.context.run.self({}, (outer) => {
					outer.cfg = outer.data.box;
					return api.slothlet.context.run.self({}, async (inner) => {
						await mountHost();
						const read = JSON.stringify(inner.cfg);
						inner.cfg.inner.n = 5;
						return [read, inner.cfg.inner.n, inner.data.box.inner.n];
					});
				});
				expect(seen).toEqual([JSON.stringify({ inner: { n: 1 } }), 5, 5]);
				await unchanged();
			});
		});

		describe("a getter on a stored node's path", () => {
			it("runs once at most for a number of reads made through the key", async () => {
				await load(true);
				const seen = await api.slothlet.context.run.self({}, (v) => {
					v.x = v.data.box;
					const held = v.data;
					let calls = 0;
					Object.defineProperty(v, "data", {
						get() {
							calls++;
							return held;
						},
						enumerable: true,
						configurable: true
					});
					for (let index = 0; index < 20; index++) void v.x.inner.n;
					return calls <= 1;
				});
				expect(seen).toBe(true);
				await unchanged();
			});
		});
	}
);
