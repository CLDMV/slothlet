/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-own-run-forwarded.test.vitest.mjs
 *	@Date: 2026-12-10T02:00:00-08:00 (1796896800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T02:00:00-08:00 (1796896800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A nested view's writes act for its own run, and a view acts for its own run whoever uses it (#1277).
 *
 * @description
 * Each row is one body run twice: over plain objects (the twin, one world per run, each starting as a copy of its parent's)
 * and over slothlet runs. The twin's answer is the expected value. H1: a write, definition or deletion through a nested view
 * runs a setter or a module Proxy's trap as that run. H2: code of one run that uses another run's view (an ancestor's, a
 * descendant's, a sibling's) gets that view's run. H3: a symbol-keyed method (`Symbol.toPrimitive`, `Symbol.hasInstance`)
 * runs as the view's run. Four configs, every combination of runs with and without a tree of their own.
 *
 * Fixture: `api_tests/api_test_run_view_r4`, and `api_test_run_write_copies_extra` as the module that gives a run a tree.
 * @module tests/vitests/suites/run/run-view-own-run-forwarded
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_r4/api");
const OLD_BASE = path.resolve("api_tests/api_test_run_view_calls/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const NAMES = ["A", "B", "C"];
const X_NAMES = ["XA", "XB", "XC"];
const XS = [55, 33, 22];

/**
 * Every combination of runs with and without a tree of its own, for `depth` runs.
 * @param {number} depth - How many runs are nested.
 * @returns {Array<{name: string, trees: boolean[], depth: number}>} The combinations.
 */
function treeCombos(depth) {
	const out = [];
	for (let bits = 0; bits < 2 ** depth; bits++) {
		const trees = [];
		for (let index = 0; index < depth; index++) trees.push((bits >> index) % 2 === 1);
		out.push({ name: trees.map((tree, index) => `${NAMES[index]} ${tree ? "treed" : "untreed"}`).join(", "), trees, depth });
	}
	return out;
}

/**
 * The plain-JS twin of the fixture's `data` module over one world.
 * @param {{who: string, obj: {x: number}}} world - The world.
 * @returns {object} The module as plain code over that world.
 */
function twinData(world) {
	return {
		obj: world.obj,
		who: () => world.who,
		readX: () => world.obj.x,
		useView: (view) => [view.data.who(), view.data.obj.x, view.data.readX()],
		setter: {
			set who(value) {
				globalThis.r4log.push([value, world.who, world.obj.x]);
			}
		},
		// A run cannot keep a copy of a module's own Proxy, so a write through its view is refused before the Proxy's
		// traps run (decided, #1394): the twin's outer layer refuses, the asks (has, get) of the inner Proxy still go
		// through and log.
		trapped: new Proxy(
			new Proxy(
				{ k: 1 },
				{
					set(target, key, value) {
						globalThis.r4log.push(["set", String(key), world.who]);
						target[key] = value;
						return true;
					},
					defineProperty(target, key, descriptor) {
						globalThis.r4log.push(["defineProperty", String(key), world.who]);
						return Reflect.defineProperty(target, key, descriptor);
					},
					deleteProperty(target, key) {
						globalThis.r4log.push(["deleteProperty", String(key), world.who]);
						return Reflect.deleteProperty(target, key);
					}
				}
			),
			{
				set() {
					throw refusal();
				},
				defineProperty() {
					throw refusal();
				},
				deleteProperty() {
					throw refusal();
				}
			}
		),
		prim: {
			[Symbol.toPrimitive]() {
				return "P" + world.who;
			}
		},
		Klass: class {
			static [Symbol.hasInstance]() {
				globalThis.r4log.push(world.who);
				return true;
			}
		},
		acc: {
			get viaCapB() {
				const view = globalThis.capB;
				return [view.data.who(), view.data.obj.x, view.data.readX()];
			}
		}
	};
}

/**
 * The refusal a write through a run's view of a module's own Proxy gets, in the twin's own shape: the code the api's
 * SlothletError carries.
 * @returns {TypeError} The refusal.
 */
function refusal() {
	return Object.assign(new TypeError("a run cannot keep a copy of a module's own Proxy"), { code: "RUN_PROXY_WRITE_REFUSED" });
}

/**
 * A world: what a run holds, copied from its parent's as it stands now.
 * @param {string|undefined} who - The run's context.
 * @param {object|null} parent - The world it starts from.
 * @returns {object} The world.
 */
function makeWorld(who, parent) {
	return { who, obj: { x: parent === null ? 7 : parent.obj.x } };
}

/**
 * Open the nested runs, write each run's `x`, and call `body` in the innermost run.
 * @param {object} env - How a run opens.
 * @param {boolean[]} trees - Which runs have a tree of their own.
 * @param {function(object[], object): Promise<*>} body - Gets the views and the host's api.
 * @returns {Promise<*>} What `body` answered.
 */
async function drive(env, trees, body) {
	const views = [];
	const level = async (index) => {
		if (index === trees.length) return body(views, env.host);
		return env.open(index, trees[index], async (view) => {
			views[index] = view;
			view.data.obj.x = XS[index];
			return level(index + 1);
		});
	};
	return level(0);
}

/**
 * The twin's runs.
 * @param {string[]} names - The runs' contexts.
 * @returns {object} The env for {@link drive}.
 */
function twinEnv(names) {
	const instance = makeWorld(undefined, null);
	const stack = [];
	return {
		host: { data: twinData(instance) },
		open: async (index, _tree, fn, sibling = false) => {
			const world = makeWorld(names[index], sibling || stack.length === 0 ? instance : stack[stack.length - 1]);
			if (!sibling) stack.push(world);
			try {
				return await fn({ data: twinData(world) });
			} finally {
				if (!sibling) stack.pop();
			}
		}
	};
}

/**
 * A promise settled from outside.
 * @returns {{promise: Promise<void>, resolve: function(): void}} The latch.
 */
function latch() {
	let resolve;
	const promise = new Promise((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

/**
 * What the module's Proxy was asked on the way (`has`, `get`), reduced to whether every ask ran as `who`.
 * @param {Array<Array<*>>} log - The log.
 * @param {string} who - The run the asks must run as.
 * @returns {{asks: boolean}} The verdict.
 */
function settled(log, who) {
	const asks = log.filter((entry) => entry[0] === "has" || entry[0] === "get");
	return { asks: asks.every((entry) => entry[2] === who) };
}

describe.each(CONFIGS)("a nested view's writes, and a view used by any run ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		delete globalThis.capB;
		delete globalThis.r4log;
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * The slothlet runs.
	 * @param {string[]} names - The runs' contexts.
	 * @param {string} [base] - The fixture.
	 * @returns {Promise<object>} The env for {@link drive}.
	 */
	async function slothletEnv(names, base = BASE) {
		const api = await slothlet({ base, mode, runtime, silent: true });
		opened.push(api);
		await api.data.readX?.();
		return {
			host: api,
			open: (index, tree, fn) =>
				api.slothlet.context.run.self({ who: names[index] }, async (view) => {
					if (tree) await api.slothlet.api.add(`extra1277r4${names[index]}`, EXTRA, { id: `extra1277r4${names[index]}` });
					return fn(view);
				})
		};
	}

	/**
	 * Run `body` on the twin and on slothlet, and expect the same answer.
	 * @param {boolean[]} trees - Which runs have a tree of their own.
	 * @param {function(object[], object): Promise<*>} body - The row.
	 * @returns {Promise<void>}
	 */
	async function same(trees, body) {
		globalThis.r4log = [];
		const expected = await drive(twinEnv(NAMES), trees, body);
		delete globalThis.capB;
		globalThis.r4log = [];
		const actual = await drive(await slothletEnv(NAMES), trees, body);
		expect(actual).toEqual(expected);
	}

	describe.each([2, 3].flatMap((depth) => treeCombos(depth)))("$depth runs, $name", ({ trees, depth }) => {
		const vias = Array.from({ length: depth }, (_unused, index) => index);

		it.each(vias)("H1: a set through the view of run %i runs a setter as that run", (via) =>
			same(trees, async (views) => {
				globalThis.r4log = [];
				views[via].data.setter.who = 2;
				return globalThis.r4log;
			})
		);

		// A module's own Proxy is read as the view's run reads it (its `has` and `get` traps answer for that run); a change
		// through its view is refused before the Proxy's change traps run: a run reads a Proxy's members live and cannot
		// keep a copy of it (decided, #1394).
		it.each(vias)(
			"H1: through the view of run %i a module Proxy's has and get asks run as that run, and a set, define and delete are refused with RUN_PROXY_WRITE_REFUSED without calling the Proxy's set, define or delete traps",
			(via) =>
				same(trees, async (views) => {
					globalThis.r4log = [];
					const data = views[via].data;
					const write = (make) => {
						try {
							make();
							return "accepted";
						} catch (error) {
							return `refused ${error.code ?? error.name}`;
						}
					};
					const refused = [
						write(() => (data.trapped.k = 2)),
						write(() => Object.defineProperty(data.trapped, "d", { value: 1, configurable: true })),
						write(() => delete data.trapped.k)
					];
					return [settled(globalThis.r4log, NAMES[via]).asks, refused];
				})
		);

		it.each(vias)("H1: a define and a delete on a plain object through the view of run %i stay in that run", (via) =>
			same(trees, async (views) => {
				const data = views[via].data;
				Object.defineProperty(data.obj, "y", { value: via + 1, configurable: true, writable: true, enumerable: true });
				const seen = views.map((view) => view.data.obj.y);
				delete data.obj.y;
				return [seen, views.map((view) => view.data.obj.y)];
			})
		);

		it("H2: a method of one run that uses another run's view gets that view's run", () =>
			same(trees, async (views) => {
				const out = [];
				for (const user of views) for (const used of views) out.push(user.data.useView(used));
				return out;
			}));

		it("H2: a getter of the first run reading a captured view of the second gets the second's run", () =>
			same(trees, async (views) => {
				globalThis.capB = views[1];
				return [views[0].data.acc.viaCapB, views[1].data.acc.viaCapB];
			}));

		it("H2: a view used directly by code of any run is that run's", () =>
			same(trees, async (views) => views.flatMap((used) => [used.data.who(), used.data.readX(), used.data.obj.x])));

		it("H3: a symbol-keyed method of a view runs as the view's run, called by any run's code", () =>
			same(trees, async (views) => {
				const out = [];
				for (const view of views) {
					globalThis.r4log = [];
					const text = `${view.data.prim}`;
					const direct = view.data.prim[Symbol.toPrimitive]();
					const instance = {} instanceof view.data.Klass;
					out.push([text, direct, instance, globalThis.r4log]);
				}
				return out;
			}));
	});

	it("H1: with two instances open, a set through a nested view runs as that instance's run", async () => {
		const trees = [false, false];
		const run = async (env, second) =>
			drive(env, trees, async (views) =>
				drive(second, trees, async (inner) => {
					globalThis.r4log = [];
					inner[1].data.setter.who = 9;
					const first = globalThis.r4log;
					globalThis.r4log = [];
					views[1].data.setter.who = 8;
					return [first, globalThis.r4log];
				})
			);
		globalThis.r4log = [];
		const expected = await run(twinEnv(NAMES), twinEnv(X_NAMES));
		globalThis.r4log = [];
		const actual = await run(await slothletEnv(NAMES), await slothletEnv(X_NAMES));
		expect(actual).toEqual(expected);
		expect(actual).toEqual([[[9, "XB", 33]], [[8, "B", 33]]]);
	});

	it("H2: one run using a sibling run's view gets the sibling's run, both directions", async () => {
		const sibling = async (env) => {
			const aReady = latch();
			const bReady = latch();
			const aDone = latch();
			let aView;
			let bView;
			const a = env.open(
				0,
				false,
				async (view) => {
					view.data.obj.x = 55;
					aView = view;
					aReady.resolve();
					await bReady.promise;
					const out = [view.data.useView(bView), bView.data.who(), bView.data.readX(), bView.data.obj.x];
					aDone.resolve();
					return out;
				},
				true
			);
			const b = env.open(
				1,
				false,
				async (view) => {
					await aReady.promise;
					view.data.obj.x = 33;
					bView = view;
					bReady.resolve();
					const out = [view.data.useView(aView), aView.data.who(), aView.data.readX(), aView.data.obj.x];
					await aDone.promise;
					return out;
				},
				true
			);
			return Promise.all([a, b]);
		};
		const expected = await sibling(twinEnv(NAMES));
		const actual = await sibling(await slothletEnv(NAMES));
		expect(actual).toEqual(expected);
		expect(actual).toEqual([
			[["B", 33, 33], "B", 33, 33],
			[["A", 55, 55], "A", 55, 55]
		]);
	});

	// The limit: a view of a run that has ended is not reached for that run (its copy may be torn down), so what runs through
	// it runs as the host (docs/CONTEXT-PROPAGATION.md, "Nested runs").
	it("a generator from a view of a run that ended, stepped later, runs as the host", async () => {
		const env = await slothletEnv(NAMES, OLD_BASE);
		let steps;
		await env.open(0, false, async (view) => {
			view.data.obj.x = 55;
			steps = view.data.gen();
		});
		expect([...steps]).toEqual([7, undefined]);
	});
});
