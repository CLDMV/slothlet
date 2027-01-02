/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-stored-value-own-tree.test.vitest.mjs
 *	@Date: 2026-12-20T02:31:21-08:00 (1797762681)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T03:02:18-08:00 (1797764538)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A value a run stores is the value itself in every kind of run (#1577, #1567, #1580): in a run, in a run
 * that has a tree of its own (it mounted a module, `api.slothlet.api.add()`), in a run opened inside one, with or without a
 * tree of its own, and in one opened inside a run that has a tree. An object or array the run stores at the root, on a node
 * or on an object the run made is a live view of the object: a change made to the object later reads through the key, a
 * write through the key reaches it, the same object stored twice is one object, a cycle, a literal and a root object holding
 * a node read as plain JavaScript reads them, a class instance keeps its prototype, a `Map`'s methods work through it, and a
 * frozen, sealed or non-extensible value stays closed. Closing the value through the key closes the value itself. A node an
 * array or object literal holds keeps what was written to it once the run replaces or removes it at its own path. Each row
 * runs in all six kinds of run, with permissions off and on, against a plain-JS twin, and the instance is unchanged after.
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
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const permissions of ["off", "on"]) CONFIGS.push({ mode, runtime, permissions });

/**
 * A class whose instances the rows store.
 */
class Counter {
	/**
	 * The count the instance holds.
	 * @returns {number} The count.
	 */
	count() {
		return this.k;
	}
}

/**
 * A plain-JS twin of the fixture's values, laid out as the api holds them: the answer a run's view has to give.
 * @returns {object} The twin.
 */
function plain() {
	const made = makeValues();
	return { data: { box: made.box }, twin: { a: made.a }, writer: {} };
}

/**
 * Run a step and report whether it threw a `TypeError`, so a refusal reads as data.
 * @param {function(): *} step - The step.
 * @returns {*} What it answered, or `"TypeError"`.
 */
function refused(step) {
	try {
		return step();
	} catch (error) {
		return error instanceof TypeError ? "TypeError" : `threw ${error?.code ?? error}`;
	}
}

const ROWS = {
	"a value stored at the root reads a change made to it later, and a write through the key reaches it": (v) => {
		const o = { a: 1 };
		v.x = o;
		o.a = 2;
		const seen = v.x.a;
		v.x.a = 3;
		return [seen, o.a];
	},
	"a value stored on a node reads a change made to it later, and a write through the key reaches it": (v) => {
		const o = { a: 1 };
		v.data.x = o;
		o.a = 2;
		const seen = v.data.x.a;
		v.data.x.a = 3;
		return [seen, o.a];
	},
	"a value stored on an object the run made reads a change made to it later, and a write through the key reaches it": (v) => {
		const o = { a: 1 };
		v.ns = {};
		v.ns.x = o;
		o.a = 2;
		const seen = v.ns.x.a;
		v.ns.x.a = 3;
		return [seen, o.a];
	},
	"a value stored twice at the root is one object": (v) => {
		const o = { a: 1 };
		v.p = o;
		v.q = o;
		v.p.a = 4;
		return [v.p === v.q, v.q.a, o.a];
	},
	"a value stored twice on a node is one object": (v) => {
		const o = { a: 1 };
		v.data.p = o;
		v.data.q = o;
		v.data.p.a = 4;
		return [v.data.p === v.data.q, v.data.q.a, o.a];
	},
	"a value stored twice on an object the run made is one object": (v) => {
		const o = { a: 1 };
		v.ns = {};
		v.ns.p = o;
		v.ns.q = o;
		v.ns.p.a = 4;
		return [v.ns.p === v.ns.q, v.ns.q.a, o.a];
	},
	"a value stored on an object the run made and then at the root is one object": (v) => {
		const o = { a: 1 };
		v.ns = {};
		v.ns.h = o;
		v.y = o;
		v.y.a = 4;
		return [v.y === v.ns.h, v.ns.h.a, o.a];
	},
	"an array stored at the root reads a change made to it later, and a write to an element reaches it": (v) => {
		const o = [{ a: 1 }];
		v.x = o;
		o.push(2);
		const length = v.x.length;
		v.x[0].a = 5;
		return [length, o[0].a, Array.isArray(v.x)];
	},
	"an object with no prototype stored at the root is the object": (v) => {
		const o = Object.create(null);
		o.a = 1;
		v.x = o;
		o.a = 2;
		const seen = v.x.a;
		v.x.a = 3;
		return [seen, o.a];
	},
	"a cycle stored at the root reads back as the cycle": (v) => {
		const o = {};
		o.me = o;
		v.x = o;
		v.x.me.me.a = 1;
		return [v.x.me === v.x, o.a];
	},
	"a deep literal stored at the root keeps one object at each depth": (v) => {
		v.x = { p: { q: { r: 1 } } };
		const p = v.x.p;
		v.x.p.q.r = 2;
		return [p.q.r, p === v.x.p];
	},
	"an object stored at the root that holds a node holds the node": (v) => {
		v.x = { box: v.data.box };
		return [v.x.box === v.data.box];
	},
	"a frozen value stored at the root refuses a write and reads frozen": (v) => {
		v.x = Object.freeze({ a: 1 });
		return [refused(() => (v.x.a = 2)), Object.isFrozen(v.x), v.x.a];
	},
	"a frozen value stored on a node refuses a write and reads frozen": (v) => {
		v.data.x = Object.freeze({ a: 1 });
		return [refused(() => (v.data.x.a = 2)), Object.isFrozen(v.data.x), v.data.x.a];
	},
	"a frozen value stored on an object the run made refuses a write and reads frozen": (v) => {
		v.ns = {};
		v.ns.x = Object.freeze({ a: 1 });
		return [refused(() => (v.ns.x.a = 2)), Object.isFrozen(v.ns.x), v.ns.x.a];
	},
	"a write to a member a sealed value stored at the root holds reaches the value": (v) => {
		const s = Object.seal({ m: { a: 1 } });
		v.x = s;
		v.x.m.a = 2;
		return [s.m.a, refused(() => delete v.x.m), Object.isSealed(v.x)];
	},
	"a write to a member a sealed value stored on a node holds reaches the value": (v) => {
		const s = Object.seal({ m: { a: 1 } });
		v.data.x = s;
		v.data.x.m.a = 2;
		return [s.m.a, refused(() => delete v.data.x.m)];
	},
	"a member of a non-extensible value stored on an object the run made is removed, and a new one refused": (v) => {
		const e = Object.preventExtensions({ a: 1 });
		v.ns = {};
		v.ns.e = e;
		return [refused(() => delete v.ns.e.a), e.a, refused(() => (v.ns.e.b = 1))];
	},
	"a non-extensible value stored at the root refuses a new member and reads non-extensible": (v) => {
		v.x = Object.preventExtensions({ a: 1 });
		return [refused(() => (v.x.b = 1)), Object.isExtensible(v.x)];
	},
	"a class instance stored at the root keeps its prototype, reads a change made to it later, and a write through the key reaches it": (
		v
	) => {
		const c = new Counter();
		c.k = 1;
		v.x = c;
		c.k = 2;
		const seen = v.x.count();
		v.x.k = 3;
		v.x.extra = { n: 1 };
		v.x.extra.n = 2;
		return [seen, c.k, c.extra?.n, v.x instanceof Counter, Object.getPrototypeOf(v.x) === Counter.prototype];
	},
	"a class instance stored twice at the root is one object": (v) => {
		const c = new Counter();
		c.k = 1;
		v.p = c;
		v.q = c;
		v.p.k = 4;
		return [v.p === v.q, v.q.count(), c.k];
	},
	"a Map stored at the root works through the key, and its changes reach the Map": (v) => {
		const m = new Map();
		v.x = m;
		m.set(1, 2);
		v.x.set(3, 4);
		v.y = m;
		return [v.x.get(1), m.get(3), v.x.size, v.x === v.y, v.x instanceof Map];
	},
	"freezing a value through a key at the root freezes the value": (v) => {
		const o = { a: 1 };
		v.x = o;
		Object.freeze(v.x);
		return [Object.isFrozen(o), refused(() => (o.a = 2))];
	},
	"sealing a value through a key of an object the run made seals the value": (v) => {
		const o = { a: 1 };
		v.ns = {};
		v.ns.x = o;
		Object.seal(v.ns.x);
		return [Object.isSealed(o)];
	},
	"preventing extensions of a value through a key of a node closes the value": (v) => {
		const o = { a: 1 };
		v.data.x = o;
		Object.preventExtensions(v.data.x);
		return [Object.isExtensible(o)];
	},
	"a node an array literal holds keeps what was written to it once the run replaces it at its own path": (v) => {
		v.k = [{ b: v.data.box }];
		v.k[0].b.inner.n = 5;
		v.data.box = { inner: { n: 0 } };
		return [v.k[0].b.inner.n, v.data.box.inner.n];
	},
	"a node an array in an object the run made holds keeps what was written to it once the run replaces it": (v) => {
		v.ns = { arr: [v.data.box] };
		v.ns.arr[0].inner.n = 3;
		v.data.box = { inner: { n: 0 } };
		return [v.ns.arr[0].inner.n, v.ns.arr[0] !== v.data.box];
	},
	"a node a nested array literal holds keeps what was written to it once the run removes it at its own path": (v) => {
		v.k = [[v.data.box]];
		v.k[0][0].inner.n = 6;
		delete v.data.box;
		return [v.k[0][0].inner.n, "box" in v.data];
	},
	"a node a literal holds keeps the last of several writes once the run replaces it": (v) => {
		v.k = [{ b: v.data.box }];
		v.k[0].b.inner.n = 2;
		v.k[0].b.inner.n = 5;
		v.data.box = { inner: { n: 0 } };
		return [v.k[0].b.inner.n, v.data.box.inner.n];
	},
	"a node stored at the root keeps what was written to it once the run replaces it at its own path": (v) => {
		v.x = v.data.box;
		v.x.inner.n = 5;
		v.data.box = { inner: { n: 0 } };
		return [v.x.inner.n, v.data.box.inner.n];
	},
	"a node stored at the root keeps what was written to it once the run removes it at its own path": (v) => {
		v.x = v.data.box;
		v.x.inner.n = 6;
		delete v.data.box;
		return [v.x.inner.n, "box" in v.data];
	}
};

describe.each(CONFIGS)(
	"a value a run stores is the value itself in every kind of run — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture, with every folder loaded, so a lazy instance answers as an eager one does.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			await api.data.raw();
			await api.twin.raw();
			await api.writer.ready();
			return api;
		}

		let mounts = 0;
		/**
		 * Give the run the code runs in a tree of its own, by mounting a module in it.
		 * @returns {Promise<void>}
		 */
		async function ownTree() {
			await api.slothlet.api.add(`ext${++mounts}`, EXT);
		}

		/**
		 * Run the steps in each kind of run: a run, one with a tree of its own, one opened inside a run, one opened inside a run
		 * with a tree of its own, one with a tree of its own opened inside a run, and one with a tree of its own opened inside a
		 * run that has one.
		 * @param {function(object): *} steps - The steps, handed the innermost run's view.
		 * @returns {Promise<object>} What each kind answered, by kind.
		 */
		async function kinds(steps) {
			const run = (callback) => api.slothlet.context.run.self({}, callback);
			const withTree = (callback) =>
				run(async (v) => {
					await ownTree();
					return callback(v);
				});
			return {
				run: await run(steps),
				tree: await withTree(steps),
				nested: await run(() => run(steps)),
				inTree: await withTree(() => run(steps)),
				nestedTree: await run(() => withTree(steps)),
				bothTree: await withTree(() => withTree(steps))
			};
		}

		it.each(Object.keys(ROWS))("%s", async (name) => {
			await load();
			const steps = ROWS[name];
			const twin = steps(plain());
			const answers = await kinds(steps);
			expect(answers).toEqual({ run: twin, tree: twin, nested: twin, inTree: twin, nestedTree: twin, bothTree: twin });
			expect(await api.data.raw()).toBe(START.box);
			expect(await api.twin.raw()).toBe(START.a);
		});

		describe("a run opened inside a run keeps its changes to what the outer run stored", () => {
			const WHERE = ["root", "node", "made"];
			const SHAPES = [];
			for (const outerTree of [false, true]) for (const innerTree of [false, true]) SHAPES.push({ outerTree, innerTree });

			/**
			 * The holder of the key at `where` in a view: the root, a node, or an object the run made (made first when asked).
			 * @param {object} v - The view.
			 * @param {string} where - Where.
			 * @param {boolean} make - Whether to make the object first.
			 * @returns {object} The holder.
			 */
			function holderOf(v, where, make) {
				if (where === "root") return v;
				if (where === "node") return v.data;
				if (make) v.ns = {};
				return v.ns;
			}

			it.each(SHAPES)(
				"a write the inner run makes through the outer run's key stays in the inner run — outer tree $outerTree, inner tree $innerTree",
				async ({ outerTree, innerTree }) => {
					await load();
					const run = (callback) => api.slothlet.context.run.self({}, callback);
					const answers = {};
					for (const where of WHERE) {
						answers[where] = await run(async (v) => {
							if (outerTree) await ownTree();
							const o = { a: 1 };
							const holder = holderOf(v, where, true);
							holder.h = o;
							holder.h.a = 2;
							const inner = await run(async (w) => {
								if (innerTree) await ownTree();
								const at = holderOf(w, where, false);
								at.h.a = 3;
								return at.h.a;
							});
							return [inner, holder.h.a, o.a];
						});
					}
					expect(answers).toEqual({ root: [3, 2, 2], node: [3, 2, 2], made: [3, 2, 2] });
					expect(await api.data.raw()).toBe(START.box);
				}
			);

			it.each(SHAPES)(
				"a value the inner run stores that the outer run holds is the outer run's object, and the inner run's write stays in it — outer tree $outerTree, inner tree $innerTree",
				async ({ outerTree, innerTree }) => {
					await load();
					const run = (callback) => api.slothlet.context.run.self({}, callback);
					const answer = await run(async (v) => {
						if (outerTree) await ownTree();
						const o = { a: 1 };
						v.ns = {};
						v.ns.h = o;
						const inner = await run(async (w) => {
							if (innerTree) await ownTree();
							w.y = o;
							w.y.a = 7;
							return [w.y === w.ns.h, w.ns.h.a];
						});
						return [inner, v.ns.h.a, o.a, "y" in v];
					});
					expect(answer).toEqual([[true, 7], 1, 1, false]);
					expect(await api.data.raw()).toBe(START.box);
				}
			);

			it("a value the run stored before it has a tree of its own is the same live object after", async () => {
				await load();
				const answers = {};
				for (const where of WHERE) {
					answers[where] = await api.slothlet.context.run.self({}, async (v) => {
						const o = { a: 1 };
						holderOf(v, where, true).x = o;
						const before = holderOf(v, where, false).x;
						await ownTree();
						const holder = holderOf(v, where, false);
						o.a = 2;
						const seen = holder.x.a;
						before.a = 3;
						const written = o.a;
						holder.y = o;
						holder.y.a = 4;
						return [seen, written, holder.x === holder.y, holder.x.a, o.a];
					});
				}
				const want = [2, 3, true, 4, 4];
				expect(answers).toEqual({ root: want, node: want, made: want });
				expect(await api.data.raw()).toBe(START.box);
			});

			it.each([{ tree: false }, { tree: true }])(
				"a value the instance holds that a run stores again keeps the run's write in the run — own tree $tree",
				async ({ tree }) => {
					await load();
					const atRoot = { a: 1, below: { b: 1 } };
					const onNode = { a: 1 };
					const added = { c: 1 };
					api.hosted = atRoot;
					api.hosted.added = added;
					api.data.hosted = onNode;
					expect(api.hosted.below.b).toBe(1);
					const inner = await api.slothlet.context.run.self({}, async (v) => {
						if (tree) await ownTree();
						v.p = atRoot;
						v.p.a = 7;
						v.q = onNode;
						v.q.a = 8;
						v.r = atRoot.below;
						v.r.b = 9;
						v.s = added;
						v.s.c = 10;
						return [v.p.a, v.q.a, v.r.b, v.s.c];
					});
					expect(inner).toEqual([7, 8, 9, 10]);
					expect([api.hosted.a, api.data.hosted.a, api.hosted.below.b, api.hosted.added.c]).toEqual([1, 1, 1, 1]);
					expect([atRoot.a, onNode.a, atRoot.below.b, added.c]).toEqual([1, 1, 1, 1]);
				}
			);

			it.each([{ when: "without a tree" }, { when: "before the mount" }, { when: "after the mount" }])(
				"a change the host makes through the api from outside an open run does not reach the run — $when",
				async ({ when }) => {
					await load();
					const make = () => ({ a: 1, m: { b: 1 }, l: [1] });
					const raw = { root: make(), node: make() };
					api.hosted = raw.root;
					api.data.hosted = raw.node;
					let ask;
					const asked = new Promise((resolve) => (ask = resolve));
					// Set up outside the run, so the change is the instance's own.
					const changed = asked.then(() => {
						for (const at of [api.hosted, api.data.hosted]) {
							at.a = 5;
							at.m.b = 6;
							at.l.push(2);
							at.added = 1;
						}
					});
					const read = (at) => [at.a, at.m.b, at.l.length, "added" in at];
					const inRun = await api.slothlet.context.run.self({}, async (v) => {
						if (when === "after the mount") await ownTree();
						ask();
						await changed;
						if (when === "before the mount") await ownTree();
						const seen = [read(v.hosted), read(v.data.hosted)];
						v.hosted.m.b = 9;
						v.data.hosted.m.b = 9;
						return [...seen, v.hosted.m.b, v.data.hosted.m.b];
					});
					expect(inRun).toEqual([[1, 1, 1, false], [1, 1, 1, false], 9, 9]);
					expect([read(api.hosted), read(api.data.hosted)]).toEqual([
						[5, 6, 2, true],
						[5, 6, 2, true]
					]);
					expect([raw.root.m.b, raw.node.m.b]).toEqual([6, 6]);
				}
			);

			it.each([{ when: "without a tree" }, { when: "before the mount" }, { when: "after the mount" }])(
				"a value the host freezes from outside an open run stays open in the run — $when",
				async ({ when }) => {
					await load();
					api.hosted = { a: 1 };
					api.data.hosted = { a: 1 };
					let ask;
					const asked = new Promise((resolve) => (ask = resolve));
					const frozen = asked.then(() => {
						Object.freeze(api.hosted);
						Object.freeze(api.data.hosted);
					});
					const inRun = await api.slothlet.context.run.self({}, async (v) => {
						if (when === "after the mount") await ownTree();
						ask();
						await frozen;
						if (when === "before the mount") await ownTree();
						v.hosted.a = 3;
						v.data.hosted.a = 3;
						return [v.hosted.a, v.data.hosted.a];
					});
					expect(inRun).toEqual([3, 3]);
					expect([api.hosted, api.data.hosted].map((at) => [Object.isFrozen(at), at.a])).toEqual([
						[true, 1],
						[true, 1]
					]);
				}
			);

			/**
			 * Open a run with a tree of its own and keep it open: `view` is its view, `inside` runs a step in it.
			 * @returns {Promise<{view: object, inside: function(function(object): *): Promise<*>, close: function(): Promise<void>}>}
			 *   The run.
			 */
			async function openRun() {
				const steps = [];
				let wake;
				let woken = new Promise((resolve) => (wake = resolve));
				let opened;
				const ready = new Promise((resolve) => (opened = resolve));
				let closing = false;
				const running = api.slothlet.context.run.self({}, async (v) => {
					await ownTree();
					opened(v);
					while (!closing || steps.length !== 0) {
						if (steps.length === 0) await woken;
						woken = new Promise((resolve) => (wake = resolve));
						while (steps.length !== 0) {
							const { step, resolve, reject } = steps.shift();
							try {
								resolve(await step(v));
							} catch (error) {
								reject(error);
							}
						}
					}
				});
				const view = await Promise.race([ready, running]);
				return {
					view,
					inside: (step) =>
						new Promise((resolve, reject) => {
							steps.push({ step, resolve, reject });
							wake();
						}),
					close: async () => {
						closing = true;
						wake();
						await running;
					}
				};
			}

			it("an object held in two places reads as of the start through both once the host changed it before any read", async () => {
				await load();
				const shared = { n: 1, deep: { d: 1 }, list: [1] };
				for (const holder of [api, api.data]) holder.hosted = { p: { m: shared }, q: { m: shared } };
				const run = await openRun();
				for (const holder of [api, api.data]) {
					holder.hosted.p.m.n = 2;
					holder.hosted.q.m.deep.d = 2;
					holder.hosted.q.m.list.push(2);
				}
				const read = (h) => [
					h.q.m.n,
					h.p.m.n,
					h.p.m.deep.d,
					h.q.m.list.length,
					h.p.m === h.q.m,
					h.p.m === h.p.m,
					h.q.m.deep === h.p.m.deep
				];
				const seen = await run.inside((v) => [read(v.hosted), read(v.data.hosted)]);
				const written = await run.inside((v) => {
					v.hosted.q.m.n = 9;
					return [v.hosted.p.m.n, v.hosted.q.m.n];
				});
				await run.close();
				const want = [1, 1, 1, 1, true, true, true];
				expect(seen).toEqual([want, want]);
				expect(written).toEqual([9, 9]);
				expect([shared.n, shared.deep.d, shared.list.length]).toEqual([2, 2, 3]);
			});

			it("a second host change before the first read still leaves the run its start value", async () => {
				await load();
				api.hosted = { m: { n: 1, kept: 1 } };
				api.data.hosted = { m: { n: 1, kept: 1 } };
				const run = await openRun();
				for (const n of [2, 3]) {
					for (const holder of [api, api.data]) {
						holder.hosted.m.n = n;
						holder.hosted.m[`added${n}`] = n;
						delete holder.hosted.m.kept;
					}
					// A run opened between the two changes starts a new window for the second.
					await api.slothlet.context.run.self({}, () => {});
				}
				const seen = await run.inside((v) => [{ ...v.hosted.m }, { ...v.data.hosted.m }]);
				await run.close();
				expect(seen).toEqual([
					{ n: 1, kept: 1 },
					{ n: 1, kept: 1 }
				]);
				expect([api.hosted.m.n, api.data.hosted.m.n]).toEqual([3, 3]);
			});

			it("an object two open runs hold keeps each run's changes in it", async () => {
				await load();
				const make = () => ({ top: 1, m: { n: 1, gone: 1, list: [1] } });
				api.hosted = make();
				api.data.hosted = make();
				const one = await openRun();
				const two = await openRun();
				for (const holder of [api, api.data]) {
					holder.hosted.top = 2;
					holder.hosted.m.n = 2;
					holder.hosted.m.list.push(2);
				}
				const read = (h) => [h.top, h.m.n, "gone" in h.m, h.m.list.length, "extra" in h.m, Object.isFrozen(h.m)];
				const inOne = await one.inside((v) =>
					[v.hosted, v.data.hosted].map((h) => {
						h.top = 7;
						h.m.n = 7;
						delete h.m.gone;
						h.m.list.push(7, 7);
						h.m.extra = 7;
						Object.freeze(h.m);
						return read(h);
					})
				);
				const inTwo = await two.inside((v) => [read(v.hosted), read(v.data.hosted)]);
				await one.close();
				await two.close();
				expect(inOne).toEqual([
					[7, 7, false, 3, true, true],
					[7, 7, false, 3, true, true]
				]);
				expect(inTwo).toEqual([
					[1, 1, true, 1, false, false],
					[1, 1, true, 1, false, false]
				]);
				expect([read(api.hosted), read(api.data.hosted)]).toEqual([
					[2, 2, true, 2, false, false],
					[2, 2, true, 2, false, false]
				]);
			});

			it("a cycle the host assigned reads back as the cycle, as of the start", async () => {
				await load();
				const make = () => {
					const o = { n: 1, m: { n: 1 } };
					o.me = o;
					o.m.up = o;
					return o;
				};
				api.hosted = make();
				api.data.hosted = make();
				const run = await openRun();
				for (const holder of [api, api.data]) {
					holder.hosted.m.n = 2;
					holder.hosted.n = 2;
				}
				const read = (h) => [h.m.up.m.n, h.me.me.n, h.me === h, h.m.up === h, h.m.up.m === h.m];
				const seen = await run.inside((v) => [read(v.hosted), read(v.data.hosted)]);
				await run.close();
				const want = [1, 1, true, true, true];
				expect(seen).toEqual([want, want]);
			});

			it("a nested object the run never read is the object it holds when the run stores it, after the host changed it", async () => {
				await load();
				const deep = { n: 1 };
				api.hosted = { m: { deep } };
				const run = await openRun();
				api.hosted.m.deep.n = 2;
				const seen = await run.inside((v) => {
					v.again = deep;
					const same = v.again === v.hosted.m.deep;
					const start = v.again.n;
					v.again.n = 8;
					return [same, start, v.hosted.m.deep.n];
				});
				await run.close();
				expect(seen).toEqual([true, 1, 8]);
				expect([deep.n, api.hosted.m.deep.n]).toEqual([2, 2]);
			});

			it("a nested object read first through the run's view from outside the run reads as of the start", async () => {
				await load();
				api.hosted = { early: { n: 1 }, late: { n: 1 } };
				const run = await openRun();
				const early = run.view.hosted.early.n;
				api.hosted.early.n = 2;
				api.hosted.late.n = 2;
				const seen = [early, run.view.hosted.early.n, run.view.hosted.late.n];
				const inside = await run.inside((v) => [v.hosted.early.n, v.hosted.late.n]);
				await run.close();
				expect(seen).toEqual([1, 1, 1]);
				expect(inside).toEqual([1, 1]);
			});

			it("a very deep object the host assigned is carried into the run's tree", async () => {
				await load();
				const top = {};
				let at = top;
				for (let depth = 0; depth < 20000; depth++) at = at.next = {};
				at.end = 1;
				api.hosted = top;
				const run = await openRun();
				const seen = await run.inside((v) => [typeof v.hosted.next.next, "end" in v.hosted]);
				await run.close();
				expect(seen).toEqual(["object", false]);
			});
		});
	}
);
