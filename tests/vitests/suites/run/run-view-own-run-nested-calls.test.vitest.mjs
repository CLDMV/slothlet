/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-own-run-nested-calls.test.vitest.mjs
 *	@Date: 2026-12-10T01:18:06-08:00 (1796894286)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T01:35:20-08:00 (1796895320)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A view acts for its own run, whichever run's code uses it, through any depth of nested runs (#1277).
 *
 * @description
 * Every row is written once as a body over "views" and run twice: against plain objects (the twin, one world per run, each
 * world starting as a copy of its parent's as it stood when the run opened) and against slothlet runs. The twin's answer is
 * the expected value. A nested run that has no tree of its own reads through its parent's view, and must still answer for
 * itself; a view of an outer run used in an inner run answers for the outer run, in a call, an accessor, a receiver and a
 * generator's steps. Every combination of runs with and without a tree of their own is tried, on four configs.
 *
 * Fixture: `api_tests/api_test_run_view_calls`, and `api_test_run_write_copies_extra` as the module a run mounts to get a
 * tree of its own.
 * @module tests/vitests/suites/run/run-view-own-run-nested-calls
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_calls/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const WHO = ["A", "B", "C"];
const XS = [55, 33, 22];
const VS = [5, 6, 4];
// What a closure the outer run's view handed out answers when the inner run calls it later: the documented later-callback
// limit (docs/CONTEXT-PROPAGATION.md, "Nested runs"), pinned as it stands.
const LATER = 33;

/**
 * Every combination of runs with and without a tree of its own, for `depth` runs.
 * @param {number} depth - How many runs are nested.
 * @returns {Array<{name: string, trees: boolean[]}>} The combinations.
 */
function treeCombos(depth) {
	const out = [];
	for (let bits = 0; bits < 2 ** depth; bits++) {
		const trees = [];
		for (let index = 0; index < depth; index++) trees.push((bits >> index) % 2 === 1);
		out.push({ name: trees.map((tree, index) => `${WHO[index]} ${tree ? "treed" : "untreed"}`).join(", "), trees });
	}
	return out;
}

/**
 * The plain-JS twin of the fixture's `data` module over one world.
 * @param {{who: string, obj: {x: number}, box2: {v: number}}} world - The world.
 * @returns {object} The `data` module as plain code over that world.
 */
function twinData(world) {
	return {
		obj: world.obj,
		box2: world.box2,
		readX: () => world.obj.x,
		writeX: (value) => {
			world.obj.x = value;
			return world.obj.x;
		},
		who: () => world.who,
		readLater: async () => {
			await 0;
			return world.obj.x;
		},
		makeReader: () => () => world.obj.x,
		acc: {
			get viaCaptured() {
				return globalThis.capturedA.data.readX();
			},
			viaCapturedMethod() {
				return globalThis.capturedA.data.readX();
			},
			get whoNow() {
				return world.who;
			},
			get whoCaptured() {
				return globalThis.capturedA.data.acc.whoNow;
			}
		},
		*gen() {
			yield world.obj.x;
			yield world.who;
		},
		async *agen() {
			yield world.obj.x;
			await 0;
			yield world.who;
		},
		*genCatch() {
			try {
				yield world.obj.x;
			} catch (error) {
				yield [world.who, error];
			}
		},
		*genFinally() {
			try {
				yield world.obj.x;
			} finally {
				yield world.who;
			}
		},
		async *agenCatch() {
			try {
				yield world.obj.x;
			} catch (error) {
				yield [world.who, error];
			}
		},
		async *agenFinally() {
			try {
				yield world.obj.x;
			} finally {
				yield world.who;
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
	const box2 = {
		v: parent === null ? 0 : parent.box2.v,
		getV() {
			return this.v;
		}
	};
	return { who, obj: { x: parent === null ? 7 : parent.obj.x }, box2 };
}

/**
 * Open the nested runs, write each run's values, and call `body` in the innermost run.
 * @param {object} env - How a run opens: `open(index, tree, fn)` calls `fn(view)` in a run, `host` is the host's api.
 * @param {boolean[]} trees - Which runs have a tree of their own.
 * @param {function(object[], object): Promise<*>} body - Gets the views and the host's api.
 * @returns {Promise<{inside: *, after: Array<*>, instance: *}>} The answers.
 */
async function drive(env, trees, body) {
	const views = [];
	const after = [];
	const level = async (index) => {
		if (index === trees.length) return body(views, env.host);
		return env.open(index, trees[index], async (view) => {
			views[index] = view;
			view.data.obj.x = XS[index];
			view.data.box2.v = VS[index];
			const inside = await level(index + 1);
			after[index] = [view.data.readX(), view.data.who(), view.data.box2.v];
			return inside;
		});
	};
	const inside = await level(0);
	return { inside, after, instance: env.host.data.readX() };
}

/**
 * The twin's runs.
 * @returns {object} The env for {@link drive}.
 */
function twinEnv() {
	const instance = makeWorld(undefined, null);
	const stack = [];
	const host = {
		data: twinData(instance),
		caller: {
			whoSelf: () => {
				const world = stack.length === 0 ? instance : stack[stack.length - 1];
				return [world.who, world.who, world.obj.x];
			}
		}
	};
	return {
		host,
		open: async (index, _tree, fn) => {
			const world = makeWorld(WHO[index], stack.length === 0 ? instance : stack[stack.length - 1]);
			stack.push(world);
			try {
				return await fn({ data: twinData(world) });
			} finally {
				stack.pop();
			}
		}
	};
}

describe("the plain answers the twin gives", () => {
	it("a view of an outer world acts on it, whoever uses it", async () => {
		const out = await drive(twinEnv(), [false, false], async (views, host) => [
			views[0].data.readX(),
			views[1].data.readX(),
			views[0].data.who(),
			host.caller.whoSelf()
		]);
		expect(out.inside).toEqual([55, 33, "A", ["B", "B", 33]]);
		expect(out.after).toEqual([
			[55, "A", 5],
			[33, "B", 6]
		]);
		expect(out.instance).toBe(7);
	});
});

describe.each(CONFIGS)("a view acts for its own run in nested runs ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		delete globalThis.capturedA;
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * The slothlet runs.
	 * @returns {Promise<object>} The env for {@link drive}.
	 */
	async function slothletEnv() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.data.readX();
		await api.caller.whoSelf();
		return {
			host: api,
			open: (index, tree, fn) =>
				api.slothlet.context.run.self({ who: WHO[index] }, async (view) => {
					if (tree) await api.slothlet.api.add(`extra1277r3${index}`, EXTRA, { id: `extra1277r3${index}` });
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
		const expected = await drive(twinEnv(), trees, body);
		delete globalThis.capturedA;
		const actual = await drive(await slothletEnv(), trees, body);
		expect(actual.inside).toEqual(expected.inside);
		expect(actual.after).toEqual(expected.after);
		expect(actual.instance).toEqual(expected.instance);
	}

	describe.each([2, 3].flatMap((depth) => treeCombos(depth).map((combo) => ({ ...combo, depth }))))("$depth runs, $name", ({ trees }) => {
		it("F1: a call, and a call through a view, run for the run they belong to", () =>
			same(trees, async (views, host) => {
				const out = [];
				for (const view of views) out.push([view.data.readX(), view.data.who(), await view.data.readLater()]);
				out.push(await host.caller.whoSelf());
				return out;
			}));

		it("F1: a write through each view is that run's, and the others read their own", () =>
			same(trees, async (views) => {
				const wrote = views.map((view, index) => view.data.writeX(100 + index));
				return [wrote, views.map((view) => view.data.obj.x), views.map((view) => view.data.readX()), views.map((view) => view.data.box2.v)];
			}));
	});

	describe.each(treeCombos(2))("F2/F3/F4, $name", ({ trees }) => {
		it("F2: a view used as the receiver reaches the method as given, in both directions", () =>
			same(trees, async ([a, b]) => [
				a.data.box2.getV.call(b.data.box2),
				b.data.box2.getV.call(a.data.box2),
				Reflect.apply(b.data.box2.getV, a.data.box2, []),
				Reflect.apply(a.data.box2.getV, b.data.box2, []),
				a.data.box2.getV(),
				b.data.box2.getV()
			]));

		it("F3: a getter reads a captured view of the outer run as the same body in a method does", () =>
			same(trees, async ([a, b]) => {
				globalThis.capturedA = a;
				return [
					b.data.acc.viaCaptured,
					b.data.acc.viaCapturedMethod(),
					a.data.acc.viaCaptured,
					b.data.acc.whoNow,
					a.data.acc.whoNow,
					b.data.acc.whoCaptured,
					a.data.acc.whoCaptured
				];
			}));

		it("F4: a generator the outer run's view called steps in the outer run, in the inner run's code", () =>
			same(trees, async ([a, b]) => {
				const out = { spread: [...a.data.gen()], spreadInner: [...b.data.gen()] };
				const caught = a.data.genCatch();
				out.caught = [caught.next(), caught.throw("e"), caught.next()];
				const fin = a.data.genFinally();
				out.fin = [fin.next(), fin.return("r"), fin.next()];
				return out;
			}));

		it("F4: an async generator the outer run's view called steps in the outer run", () =>
			same(trees, async ([a, b]) => {
				const out = { agen: [], agenInner: [] };
				for await (const value of a.data.agen()) out.agen.push(value);
				for await (const value of b.data.agen()) out.agenInner.push(value);
				const caught = a.data.agenCatch();
				out.caught = [await caught.next(), await caught.throw("e"), await caught.next()];
				const fin = a.data.agenFinally();
				out.fin = [await fin.next(), await fin.return("r"), await fin.next()];
				return out;
			}));
	});

	// A function the outer run's view handed out, called later in the inner run, runs where it is called: the call that made
	// it was the outer run's, the later one is the inner run's own code (docs/CONTEXT-PROPAGATION.md, "Nested runs").
	it("a closure returned through the outer view and called later in the inner run answers for the run that calls it", async () => {
		const out = await drive(await slothletEnv(), [false, false], async ([a, b]) => [a.data.makeReader()(), b.data.makeReader()()]);
		expect(out.inside).toEqual([LATER, 33]);
	});
});
