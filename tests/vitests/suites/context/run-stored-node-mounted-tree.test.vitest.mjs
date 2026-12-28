/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-stored-node-mounted-tree.test.vitest.mjs
 *	@Date: 2026-12-22T04:01:00-08:00 (1797940860)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T18:47:26-08:00 (1797994046)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a run stores under a key reads and writes as the node does in plain JS in every shape of run:
 * with no tree, with a tree mounted before the key is stored, in a run opened inside a run, and in a run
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
	"a node stored under a key of a node is the node, and a write through either reads through both": async (
		v,
		mount,
		same,
		mounted,
		shape
	) => {
		await mount(v);
		v.data.holder = v.data.box;
		v.data.holder.inner.n = 5;
		// Once the run has built a tree, the key and the path hold two views of one node (#2083): reads and writes agree, identity does not.
		const first = [v.data.box.inner.n, mounted || twoViews(shape) || same(v.data.holder, v.data.box)];
		v.data.box.inner.n = 6;
		return [first, v.data.holder.inner.n];
	},
	"a node stored under the run's own key is the node, and a write through either reads through both": async (
		v,
		mount,
		same,
		mounted,
		shape
	) => {
		await mount(v);
		v.x = v.data.box;
		v.x.inner.n = 5;
		const first = [v.data.box.inner.n, twoViews(shape) || oneNode(v, shape, same, v.x, v.data.box)];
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
	"a node stored under a key of an object the run made is the node": async (v, mount, same, mounted, shape) => {
		await mount(v);
		v.ns = {};
		v.ns.y = v.data.box;
		v.ns.y.inner.n = 5;
		// Identity differs once the run has built a tree (#2083).
		return [v.data.box.inner.n, mounted || twoViews(shape) || same(v.ns.y, v.data.box), v.ns.y.inner.n];
	},
	"a parent stored below its own child is the parent": async (v, mount, same, mounted, shape) => {
		await mount(v);
		v.data.box.up = v.data;
		v.data.box.up.box.inner.n = 5;
		// The key and the path are two views wherever the shape mounts nothing (#2083): next answers false there too, so
		// the identity is compared only in the shapes that mount.
		const skipped = shape === undefined || !/mounts/.test(shape);
		return [v.data.box.inner.n, skipped || same(v.data.box.up, v.data), skipped || same(v.data.box.up.box, v.data.box)];
	},
	"a node stored at two keys is one node": async (v, mount, same, mounted, shape) => {
		await mount(v);
		v.a = v.data.box;
		v.b = v.data.box;
		v.a.inner.n = 4;
		return [v.a.inner.n, v.b.inner.n, oneNode(v, shape, same, v.a, v.b)];
	},
	"a node stored under one of its own members is the node": async (v, mount, same, mounted, shape) => {
		await mount(v);
		v.data.box.me = v.data.box;
		v.data.box.me.inner.n = 5;
		return [v.data.box.inner.n, twoViews(shape) || same(v.data.box.me, v.data.box), twoViews(shape) || same(v.data.box.me.me, v.data.box)];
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
 * object, and the tree a run gets is built from what the run wrote to the api, so the members go with it only there. The
 * scenarios that store a node and mount afterwards (#2099) are left to runs that mount nothing.
 */
const UNMOUNTED = {
	"a node stored under a key of a node, and read and written through that key": async (v, mount, same, mounted, shape) => {
		v.data.h = v.data.box;
		await mount(v);
		const read = JSON.stringify(v.data.h);
		v.data.h.inner.n = 5;
		return [read, v.data.h.inner.n, v.data.box.inner.n, twoViews(shape) || same(v.data.h, v.data.box)];
	},
	"a write below the node's own path reads through a key stored before it": async (v, mount, same, mounted, shape) => {
		v.x = v.data.box;
		await mount(v);
		v.data.box.inner.n = 6;
		return [v.x.inner.n, twoViews(shape) || oneNode(v, shape, same, v.x, v.data.box)];
	},
	"a node stored under a key of an object the run made": async (v, mount, same, mounted, shape) => {
		v.ns = {};
		v.ns.y = v.data.box;
		await mount(v);
		const read = JSON.stringify(v.ns.y);
		v.ns.y.inner.n = 5;
		return [read, v.ns.y.inner.n, v.data.box.inner.n, twoViews(shape) || same(v.ns.y, v.data.box)];
	}
};

/**
 * Scenarios that mount after the node is stored, so they run only in the shapes that mount. The key and the path read one
 * node's members; identity differs once the run has built a tree (#2083).
 */
const MOUNTING = {
	"a node stored under the run's own key, then a mount": async (v, mount, same, mounted) => {
		v.cfg = v.data.box;
		await mount(v);
		const read = JSON.stringify(v.cfg);
		v.cfg.inner.n = 5;
		const written = [v.cfg.inner.n, v.data.box.inner.n, mounted || same(v.cfg, v.data.box)];
		v.data.box.inner.n = 6;
		return [read, written, v.cfg.inner.n];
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

/**
 * Whether the shape holds the stored key and the node's path as two views, so their identity is not compared (#2083):
 * a run opened inside a run, or one opened inside a run that has a tree, that mounts nothing — next answers false
 * there too. The plain twin, which holds one object, compares as it does.
 * @param {string|undefined} shape - The shape's name; undefined for the plain twin.
 * @returns {boolean} True when the identity is not compared.
 */
function twoViews(shape) {
	return shape !== undefined && /inside a run/.test(shape) && !/mounts/.test(shape);
}

/**
 * Whether two names of a stored node answer as one node. In a run with no tree, and in a nested run that mounts nothing,
 * a stored key answers through a view of its own, so `===` is false there, and `self.slothlet.same` says they are one node.
 * @param {object} v - The run's view, or the plain twin.
 * @param {string|undefined} shape - The shape's name; undefined for the plain twin.
 * @param {Function} same - The identity comparison.
 * @param {*} first - What the key answers.
 * @param {*} second - What the path answers.
 * @returns {boolean} True when they are one.
 */
function oneNode(v, shape, same, first, second) {
	const ownViews = shape === "a run with no tree" || twoViews(shape);
	return ownViews ? !same(first, second) && v.slothlet.same(first, second) : same(first, second);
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

		const same = (first, second) => first === second;

		const SHAPES = {
			"a run with no tree": (steps) => api.slothlet.context.run.self({}, (v) => steps(v, noMount, same, undefined, "a run with no tree")),
			"a run that mounts a module where the scenario says": (steps) =>
				api.slothlet.context.run.self({}, (v) => steps(v, mountIn, same, true, "a run that mounts a module where the scenario says")),
			"a run opened inside a run": (steps) =>
				api.slothlet.context.run.self({}, async () =>
					api.slothlet.context.run.self({}, (v) => steps(v, noMount, same, undefined, "a run opened inside a run"))
				),
			"a run opened inside a run, which mounts where the scenario says": (steps) =>
				api.slothlet.context.run.self({}, async () =>
					api.slothlet.context.run.self({}, (v) =>
						steps(v, mountHost, same, true, "a run opened inside a run, which mounts where the scenario says")
					)
				),
			"a run opened inside a run that has a tree": (steps) =>
				api.slothlet.context.run.self({}, async (outer) => {
					await mountIn(outer);
					return api.slothlet.context.run.self({}, (v) => steps(v, noMount, same, undefined, "a run opened inside a run that has a tree"));
				}),
			"a run opened inside a run that has a tree, and mounts too": (steps) =>
				api.slothlet.context.run.self({}, async (outer) => {
					await mountIn(outer);
					return api.slothlet.context.run.self({}, (v) =>
						steps(v, mountHost, same, true, "a run opened inside a run that has a tree, and mounts too")
					);
				})
		};

		for (const [shape, inShape] of Object.entries(SHAPES)) {
			describe(shape, () => {
				for (const [name, steps] of Object.entries(/mounts/.test(shape) ? { ...SCENARIOS, ...MOUNTING } : { ...SCENARIOS, ...UNMOUNTED })) {
					it(name, async () => {
						await load(true);
						const expected = await steps(makeTwin(), noMount, same);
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
			});
		}
	}
);
