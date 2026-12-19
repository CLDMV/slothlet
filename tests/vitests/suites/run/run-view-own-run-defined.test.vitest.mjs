/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-own-run-defined.test.vitest.mjs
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
 * @fileoverview A definition made through a nested view asks a module's Proxy as that view's run (#1379).
 * @description
 * Defining a member on a module's Proxy through the view of a run opened inside others, then defining it again with `{ writable: true }`
 * and fixing it with `{ configurable: false }`, asks the Proxy's `has` and `get` traps as the run the view belongs to, as the same steps
 * over plain objects do, one world per run. Four configs, every combination of runs with and without a tree of their own.
 *
 * Fixture: `api_tests/api_test_run_view_r4`, and `api_test_run_write_copies_extra` as the module that gives a run a tree.
 * @module tests/vitests/suites/run/run-view-own-run-defined
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_r4/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const NAMES = ["A", "B", "C"];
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
		trapped: new Proxy(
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
 * What the module's Proxy was asked on the way (`has`, `get`), reduced to whether every ask ran as `who`.
 * @param {Array<Array<*>>} log - The log.
 * @param {string} who - The run the asks must run as.
 * @returns {{asks: boolean}} The verdict.
 */
function settled(log, who) {
	const asks = log.filter((entry) => entry[0] === "has" || entry[0] === "get");
	return { asks: asks.every((entry) => entry[2] === who) };
}

describe.each(CONFIGS)(
	"a definition through a nested view asks a module's Proxy as the view's run ($mode, $runtime)",
	({ mode, runtime }) => {
		const opened = [];

		afterEach(async () => {
			delete globalThis.capB;
			delete globalThis.r4log;
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * The slothlet runs.
		 * @param {string[]} names - The runs' contexts.
		 * @returns {Promise<object>} The env for {@link drive}.
		 */
		async function slothletEnv(names) {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true });
			opened.push(api);
			await api.data.readX?.();
			return {
				host: api,
				open: (index, tree, fn) =>
					api.slothlet.context.run.self({ who: names[index] }, async (view) => {
						if (tree) await api.slothlet.api.add(`extra1277d${names[index]}`, EXTRA, { id: `extra1277d${names[index]}` });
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
			globalThis.r4log = [];
			const actual = await drive(await slothletEnv(NAMES), trees, body);
			expect(actual).toEqual(expected);
		}

		describe.each([2, 3].flatMap((depth) => treeCombos(depth)))("$depth runs, $name", ({ trees, depth }) => {
			const vias = Array.from({ length: depth }, (_unused, index) => index);

			it.each(vias)(
				"a define, a { writable: true } and a { configurable: false } through the view of run %i ask the Proxy as that run",
				(via) =>
					same(trees, async (views) => {
						globalThis.r4log = [];
						const data = views[via].data;
						Reflect.defineProperty(data.trapped, "d", { value: 1, configurable: true });
						Reflect.defineProperty(data.trapped, "d", { writable: true });
						Reflect.defineProperty(data.trapped, "d", { configurable: false });
						return settled(globalThis.r4log, NAMES[via]).asks;
					})
			);
		});
	}
);
