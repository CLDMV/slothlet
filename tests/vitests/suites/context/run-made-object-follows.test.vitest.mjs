/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-made-object-follows.test.vitest.mjs
 *	@Date: 2026-12-19T20:28:20-08:00 (1797740900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:53:45-08:00 (1797756825)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object a run made is one object wherever the run holds it (#1577): an element of an array the run
 * made follows its object when an array method moves it, an object nothing holds any more keeps its members and its
 * identity, a node of the instance an object the run made holds keeps its changes once the run removes or replaces it
 * at its own path, a plain value stored in several places is one object, an object keeps its members once a member
 * that held it is removed or replaced, the run's root view stored in an object the run made is the root, a spread is
 * shallow, and a change a run opened inside a run makes to an object the outer run made stays in the inner run. Each
 * row runs in a run and in runs opened two and three deep, with permissions off and on, against a plain-JS twin, and
 * the instance is unchanged after.
 *
 * Fixture: `api_tests/api_test_run_stored_node_reference`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_stored_node_reference/lib/values.mjs";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference");
const BASE = path.join(FIXTURE, "api");
const START = stateOf(makeValues());

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const permissions of ["off", "on"]) CONFIGS.push({ mode, runtime, permissions });

/**
 * A plain-JS twin of the fixture's values, laid out as the api holds them: the answer a run's view has to give.
 * @returns {object} The twin.
 */
function plain() {
	const made = makeValues();
	return { data: { box: made.box }, twin: { a: made.a }, writer: {} };
}

/**
 * What a member reads as plain data: an object's or an array's own members, so a view and a plain value compare alike.
 * @param {*} value - The value.
 * @returns {*} The plain form.
 */
function shape(value) {
	if (value === null || typeof value !== "object") return value;
	if (Array.isArray(value)) return Array.from(value, shape);
	const out = {};
	for (const key of Object.keys(value)) out[key] = shape(value[key]);
	return out;
}

/**
 * Run a step and report its outcome, so a refusal reads as data.
 * @param {function(): *} step - The step.
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 */
async function attempt(step) {
	try {
		return { ok: true, value: await step() };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error) };
	}
}

describe.each(CONFIGS)(
	"an object the run made is one object wherever the run holds it — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture, with every folder loaded, so a lazy instance answers as an eager one does.
		 * @param {object} [given] - Permissions to load with, over the configuration's.
		 * @returns {Promise<object>} The api.
		 */
		async function load(given) {
			const chosen = given ?? (permissions === "on" ? { mode: "on", policy: "allow", rules: [] } : undefined);
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(chosen ? { permissions: chosen } : {}) });
			await api.data.raw();
			await api.twin.raw();
			await api.writer.ready();
			return api;
		}

		/**
		 * Check that the instance is as it started.
		 * @returns {Promise<void>}
		 */
		async function unchanged() {
			expect(await api.data.raw()).toBe(START.box);
			expect(await api.twin.raw()).toBe(START.a);
		}

		/**
		 * Run a callback in a run, and in runs opened two and three deep.
		 * @param {function(object): *} steps - The callback, handed the innermost run's view.
		 * @returns {Promise<Array<*>>} What each answered.
		 */
		async function depths(steps) {
			const run = (callback) => api.slothlet.context.run.self({}, callback);
			return [await run(steps), await run(() => run(steps)), await run(() => run(() => run(steps)))];
		}

		/**
		 * Run the steps in a run, in runs opened two and three deep, and on the plain-JS twin, then check that each run answers
		 * as the twin, the twin answers as expected, and the instance is as it started.
		 * @param {function(object): *} steps - The steps.
		 * @param {*} expected - The twin's answer.
		 * @returns {Promise<void>}
		 */
		async function same(steps, expected) {
			await load();
			const answers = await depths(steps);
			const twin = steps(plain());
			expect(twin).toEqual(expected);
			expect(answers).toEqual([twin, twin, twin]);
			await unchanged();
		}

		describe("an element of an array the run made follows its object when an array method moves it", () => {
			it("takes a write through a variable after a splice moved it, and is the element at its new index", async () => {
				await same(
					(v) => {
						v.arr = [{ a: 1 }, { b: 2 }, { c: 3 }];
						const x = v.arr[1];
						v.arr.splice(0, 1);
						x.b = 5;
						return [shape(v.arr), v.arr[0] === x, x.b];
					},
					[[{ b: 5 }, { c: 3 }], true, 5]
				);
			});

			it("takes a write through a variable after a reverse moved it", async () => {
				await same(
					(v) => {
						v.arr = [{ a: 1 }, { b: 2 }, { c: 3 }];
						const x = v.arr[0];
						v.arr.reverse();
						x.a = 5;
						return [shape(v.arr), v.arr[2] === x];
					},
					[[{ c: 3 }, { b: 2 }, { a: 5 }], true]
				);
			});

			it("takes a write through a variable after a sort moved it", async () => {
				await same(
					(v) => {
						v.arr = [{ k: 3 }, { k: 1 }, { k: 2 }];
						const x = v.arr[0];
						v.arr.sort((p, q) => p.k - q.k);
						x.m = 1;
						return [shape(v.arr), v.arr[2] === x];
					},
					[[{ k: 1 }, { k: 2 }, { k: 3, m: 1 }], true]
				);
			});

			it("keeps what was written to it before and after it moved twice", async () => {
				await same(
					(v) => {
						v.arr = [{ a: 1 }, { b: 2 }, { c: 3 }];
						const x = v.arr[1];
						x.y = 1;
						v.arr.splice(0, 1);
						x.b = 5;
						v.arr.unshift({ z: 0 });
						return [shape(v.arr), v.arr[1] === x, v.arr.indexOf(x)];
					},
					[[{ z: 0 }, { b: 5, y: 1 }, { c: 3 }], true, 1]
				);
			});

			it("is the node of the instance it holds, and a write through it is kept at the node's own path", async () => {
				await same(
					(v) => {
						v.arr = [v.data.box];
						v.arr[0].inner.n = 3;
						return [v.data.box.inner.n, v.arr[0] === v.data.box];
					},
					[3, true]
				);
			});
		});

		describe("an object the run made that nothing the run reaches holds any more", () => {
			it("keeps its identity and its members once the key holding it is replaced", async () => {
				await same(
					(v) => {
						v.a = {};
						v.a.self = v.a;
						v.a.x = 1;
						const hold = v.a;
						v.a = null;
						return [hold.self === hold, hold.x, hold.self.x, v.a];
					},
					[true, 1, 1, null]
				);
			});

			it("takes a write once the array that held it is replaced", async () => {
				await same(
					(v) => {
						v.arr = [{ a: 1 }];
						const x = v.arr[0];
						v.arr = null;
						x.b = 2;
						return [shape(x)];
					},
					[{ a: 1, b: 2 }]
				);
			});

			it("takes a write once the object literal that held it is replaced, and serializes with it", async () => {
				await same(
					(v) => {
						v.k = { p: { q: 1 } };
						const x = v.k.p;
						v.k = null;
						x.q = 2;
						return [x.q, shape(x), Object.keys(x), JSON.stringify(x)];
					},
					[2, { q: 2 }, ["q"], '{"q":2}']
				);
			});
		});

		describe("an object the run made keeps its members once a member that held it is removed or replaced", () => {
			it("keeps them under a key once the run removes the member of the object that held it", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = { q: 1 };
						v.z = v.ns.p;
						delete v.ns.p;
						v.z.q = 2;
						return [v.z.q, shape(v.z), "p" in v.ns];
					},
					[2, { q: 2 }, false]
				);
			});

			it("keeps them under a member of another object once the run removes the member that held it first", async () => {
				await same(
					(v) => {
						v.a = {};
						v.b = {};
						v.a.x = { q: 1 };
						v.b.x = v.a.x;
						delete v.a.x;
						v.b.x.q = 2;
						return [shape(v.b), shape(v.a)];
					},
					[{ x: { q: 2 } }, {}]
				);
			});

			it("keeps them once the run removes the member and then replaces the object that held it", async () => {
				await same(
					(v) => {
						v.a = {};
						v.b = {};
						v.a.x = { q: 1 };
						v.b.x = v.a.x;
						delete v.a.x;
						v.a = 5;
						v.b.x.q = 2;
						return [shape(v.b), v.a];
					},
					[{ x: { q: 2 } }, 5]
				);
			});

			it("keeps them once the run replaces the member that held it first", async () => {
				await same(
					(v) => {
						v.a = {};
						v.b = {};
						v.a.x = { q: 1 };
						v.b.x = v.a.x;
						v.a.x = 5;
						v.b.x.q = 2;
						return [shape(v.b), v.a.x];
					},
					[{ x: { q: 2 } }, 5]
				);
			});
		});

		describe("the run's root view stored in an object the run made is the root", () => {
			it("takes a write below a node through it in the run, and reads as the root", async () => {
				await same(
					(v) => {
						v.k = {};
						v.k.root = v;
						v.k.root.data.box.inner.n = 2;
						return [v.data.box.inner.n, v.k.root === v, v.k.root.k === v.k];
					},
					[2, true, true]
				);
			});

			it("takes a write of a member of the root through it in the run", async () => {
				await same(
					(v) => {
						v.k = {};
						v.k.root = v;
						v.k.root.q = 1;
						return [v.q, v.k.root.q];
					},
					[1, 1]
				);
			});

			it("is the root two objects deep", async () => {
				await same(
					(v) => {
						v.k = {};
						v.k.m = {};
						v.k.m.root = v;
						v.k.m.root.data.box.inner.n = 4;
						v.k.m.root.q = 1;
						return [v.data.box.inner.n, v.q, v.k.m.root === v];
					},
					[4, 1, true]
				);
			});

			it("is the root when an object written whole holds it", async () => {
				await same(
					(v) => {
						v.k = { root: v };
						v.k.root.q = 1;
						return [v.q, v.k.root === v];
					},
					[1, true]
				);
			});

			it("is the root as an element of an array the run made, after the element moved", async () => {
				await same(
					(v) => {
						v.arr = [];
						v.arr.push(v);
						v.arr[0].q = 1;
						v.arr.unshift(0);
						return [v.q, v.arr[1] === v, v.arr[0]];
					},
					[1, true, 0]
				);
			});

			it("is gone from a member the run replaced or removed since", async () => {
				await same(
					(v) => {
						v.k = {};
						v.k.root = v;
						v.k.root = 5;
						v.k.r2 = v;
						delete v.k.r2;
						return [v.k.root, "r2" in v.k, Object.keys(v.k)];
					},
					[5, false, ["root"]]
				);
			});
		});

		describe("a spread is shallow", () => {
			it("holds the node of the instance a member held, so a write through it is kept at the node's own path", async () => {
				await same(
					(v) => {
						v.z = { ...v.data.box };
						v.z.inner.n = 7;
						return [v.data.box.inner.n, v.z.inner === v.data.box.inner, shape(v.z)];
					},
					[7, true, { inner: { n: 7 } }]
				);
			});

			it("holds the object the run made that a member held", async () => {
				await same(
					(v) => {
						v.a = { p: { q: 1 } };
						v.b = { ...v.a };
						v.b.p.q = 2;
						return [v.a.p.q, v.b.p === v.a.p];
					},
					[2, true]
				);
			});
		});

		describe("a node of the instance an object the run made holds keeps its changes once the run removes it at its own path", () => {
			it("reads them through a member of an object literal", async () => {
				await same(
					(v) => {
						v.c = { b: v.data.box };
						v.data.box.inner.n = 5;
						delete v.data.box;
						return [v.c.b.inner.n, "box" in v.data];
					},
					[5, false]
				);
			});

			it("reads them through a member of an object literal after the run moved the literal", async () => {
				await same(
					(v) => {
						v.c = { b: v.data.box };
						v.data.box.inner.n = 5;
						delete v.data.box;
						v.d = v.c;
						return [v.d.b.inner.n, v.d === v.c];
					},
					[5, true]
				);
			});

			it("reads them through a member of a spread", async () => {
				await same(
					(v) => {
						v.c = { ...v.data };
						v.data.box.inner.n = 5;
						delete v.data.box;
						return [v.c.box.inner.n];
					},
					[5]
				);
			});

			it("reads them through a member of a spread after the run moved the spread", async () => {
				await same(
					(v) => {
						v.c = { ...v.data };
						v.data.box.inner.n = 5;
						delete v.data.box;
						v.d = v.c;
						return [v.d.box.inner.n];
					},
					[5]
				);
			});

			it("reads them through an element of an array", async () => {
				await same(
					(v) => {
						v.c = [v.data.box];
						v.data.box.inner.n = 5;
						delete v.data.box;
						return [v.c[0].inner.n, v.c.length];
					},
					[5, 1]
				);
			});

			it("keeps them when the run writes through the member after removing the node", async () => {
				await same(
					(v) => {
						v.c = { b: v.data.box };
						v.data.box.inner.n = 5;
						delete v.data.box;
						v.c.b.top = 2;
						return [v.c.b.inner.n, v.c.b.top, shape(v.c.b)];
					},
					[5, 2, { inner: { n: 5 }, top: 2 }]
				);
			});

			it("keeps them once the run replaces the node at its own path", async () => {
				await same(
					(v) => {
						v.c = { b: v.data.box };
						v.data.box.inner.n = 5;
						v.data.box = { other: 1 };
						return [v.c.b.inner.n, shape(v.data.box)];
					},
					[5, { other: 1 }]
				);
			});

			it("reads them through a literal inside a literal", async () => {
				await same(
					(v) => {
						v.c = { x: { b: v.data.box }, y: [v.data.box] };
						v.data.box.inner.n = 5;
						delete v.data.box;
						return [v.c.x.b.inner.n, v.c.y[0].inner.n, v.c.x.b === v.c.y[0]];
					},
					[5, 5, true]
				);
			});

			it("reads them through a literal the run wrote into an object it made", async () => {
				await same(
					(v) => {
						v.c = {};
						v.c.k = { b: v.data.box };
						v.data.box.inner.n = 5;
						delete v.data.box;
						return [v.c.k.b.inner.n];
					},
					[5]
				);
			});
		});

		describe("a plain value the run stores in several places is one object", () => {
			it("is one object in each slot an array's fill wrote it to", async () => {
				await same(
					(v) => {
						const o = { f: 1 };
						v.arr = [1, 2, 3];
						v.arr.fill(o);
						v.arr[0].f = 2;
						return [v.arr[1].f, v.arr[0] === v.arr[2], shape(v.arr)];
					},
					[2, true, [{ f: 2 }, { f: 2 }, { f: 2 }]]
				);
			});

			it("is one object under two keys written apart", async () => {
				await same(
					(v) => {
						const o = { f: 1 };
						v.a = o;
						v.b = o;
						v.a.f = 2;
						return [v.b.f, v.a === v.b];
					},
					[2, true]
				);
			});

			it("is one object twice in an array literal", async () => {
				await same(
					(v) => {
						const o = { f: 1 };
						v.arr = [o, o];
						v.arr[0].f = 2;
						return [v.arr[1].f, v.arr[0] === v.arr[1]];
					},
					[2, true]
				);
			});

			it("is one object twice in an object literal", async () => {
				await same(
					(v) => {
						const o = { f: 1 };
						v.k = { p: o, q: o };
						v.k.p.f = 2;
						return [v.k.q.f, v.k.p === v.k.q];
					},
					[2, true]
				);
			});

			it("is one object in a literal and under a key written after it", async () => {
				await same(
					(v) => {
						const o = { f: 1 };
						v.k = { p: o };
						v.a = o;
						v.a.f = 2;
						return [v.k.p.f, v.k.p === v.a];
					},
					[2, true]
				);
			});

			it("is one object under two members of an object the run made", async () => {
				await same(
					(v) => {
						const o = { f: 1 };
						v.c = {};
						v.c.x = o;
						v.c.y = o;
						v.c.y.f = 2;
						return [v.c.x.f, v.c.x === v.c.y];
					},
					[2, true]
				);
			});

			it("keeps what was written to it once the key that held it first is replaced", async () => {
				await same(
					(v) => {
						const o = { f: 1 };
						v.a = o;
						v.a.f = 2;
						v.a = null;
						v.b = o;
						return [v.b.f, v.a];
					},
					[2, null]
				);
			});
		});

		describe("a node of the instance a literal in an array holds keeps its changes once the run removes it at its own path", () => {
			it("reads them through a literal held in an array", async () => {
				await same(
					(v) => {
						v.c = [{ b: v.data.box }];
						v.data.box.inner.n = 5;
						delete v.data.box;
						return [v.c[0].b.inner.n, v.c[0].b === v.c[0].b, "box" in v.data];
					},
					[5, true, false]
				);
			});

			it("reads them through a literal in an array in a literal the run wrote into an object it made", async () => {
				await same(
					(v) => {
						v.m = {};
						v.m.c = { d: [{ b: v.data.box }] };
						v.data.box.inner.n = 5;
						delete v.data.box;
						return [v.m.c.d[0].b.inner.n, shape(v.m.c)];
					},
					[5, { d: [{ b: { inner: { n: 5 } } }] }]
				);
			});

			it("reads them through a literal many levels deep", async () => {
				await same(
					(v) => {
						let deep = { box: v.data.box };
						for (let level = 0; level < 60; level++) deep = { c: deep };
						v.z = deep;
						v.data.box.inner.n = 5;
						delete v.data.box;
						let at = v.z;
						for (let level = 0; level < 60; level++) at = at.c;
						return [at.box.inner.n];
					},
					[5]
				);
			});
		});

		describe("an object the run writes to one member again and again", () => {
			it("is the last object written, with nothing of the ones before it", async () => {
				await same(
					(v) => {
						v.m = {};
						for (let index = 0; index < 300; index++) v.m.p = { q: index };
						return [v.m.p.q, Object.keys(v.m), shape(v.m)];
					},
					[299, ["p"], { p: { q: 299 } }]
				);
			});

			it("is the last object written below a member of an object written whole", async () => {
				await same(
					(v) => {
						v.n = { a: {} };
						for (let index = 0; index < 300; index++) v.n.a.q = { index };
						return [v.n.a.q.index, shape(v.n)];
					},
					[299, { a: { q: { index: 299 } } }]
				);
			});

			it("keeps a node of the instance each one held, read through the last", async () => {
				await same(
					(v) => {
						v.m = {};
						for (let index = 0; index < 100; index++) v.m.p = { q: index, b: v.data.box };
						v.data.box.inner.n = 5;
						delete v.data.box;
						return [v.m.p.q, v.m.p.b.inner.n];
					},
					[99, 5]
				);
			});
		});

		describe("an object that holds itself and a node of the instance", () => {
			it("is itself through the member that holds it", async () => {
				await same(
					(v) => {
						const o = {};
						o.self = o;
						o.box = v.data.box;
						v.a = o;
						return [v.a.self === v.a, v.a.self.self === v.a, v.a.box === v.data.box];
					},
					[true, true, true]
				);
			});

			it("takes a write below the node through the member that holds it, kept at the node's own path", async () => {
				await same(
					(v) => {
						const o = {};
						o.self = o;
						o.box = v.data.box;
						v.a = o;
						v.a.self.box.inner.n = 3;
						return [v.data.box.inner.n, v.a.box.inner.n];
					},
					[3, 3]
				);
			});
		});

		describe("a plain value the run stores is the value itself", () => {
			it("reads a change made to the value after it was stored, and is one object stored again", async () => {
				await same(
					(v) => {
						const o = { a: 1 };
						v.x = o;
						o.a = 2;
						v.y = o;
						return [v.x === v.y, v.x.a, v.y.a];
					},
					[true, 2, 2]
				);
			});

			it("reads a member added to the value after it was stored", async () => {
				await same(
					(v) => {
						const o = { a: { b: 1 } };
						v.x = o;
						o.c = 3;
						o.a.b = 2;
						return [v.x.c, v.x.a.b, Object.keys(v.x)];
					},
					[3, 2, ["a", "c"]]
				);
			});

			it("passes a write through the key on to the value", async () => {
				await same(
					(v) => {
						const o = { a: { b: 1 } };
						v.x = o;
						v.x.a.b = 2;
						v.x.c = 3;
						return [o.a.b, o.c];
					},
					[2, 3]
				);
			});

			it("reads as a view of the value, not the value itself, as a value stored on a node does", async () => {
				await load();
				const answers = await depths((v) => {
					const o = { a: 1 };
					v.x = o;
					v.data.q = o;
					return [v.x === o, v.data.q === o, v.x === v.data.q, v.x.a];
				});
				expect(answers).toEqual([
					[false, false, true, 1],
					[false, false, true, 1],
					[false, false, true, 1]
				]);
				await unchanged();
			});
		});

		describe("a frozen, sealed or non-extensible value the run stores", () => {
			const places = {
				"a key of the run": (v, o) => {
					v.x = o;
					return () => v.x;
				},
				"a member of a node": (v, o) => {
					v.data.q = o;
					return () => v.data.q;
				},
				"a member of an object the run made": (v, o) => {
					v.m = {};
					v.m.q = o;
					return () => v.m.q;
				},
				"a member of a literal": (v, o) => {
					v.k = { q: o };
					return () => v.k.q;
				}
			};
			/**
			 * What the writes to a stored value give: a write in strict code (an outcome of true is a TypeError), the same write
			 * through Reflect.set, as sloppy code makes it, then the value's members and closing.
			 * @param {function(): object} read - Reads the stored value.
			 * @returns {Array<*>} The outcomes.
			 */
			const tried = (read) => {
				const strict = (step) => {
					try {
						step();
						return "made";
					} catch (error) {
						return error instanceof TypeError;
					}
				};
				return [
					strict(() => {
						read().a = 2;
					}),
					strict(() => {
						read().b = 2;
					}),
					Reflect.set(read(), "a", 3),
					Reflect.set(read(), "c", 3),
					read().a,
					"b" in read(),
					"c" in read(),
					Object.isFrozen(read()),
					Object.isSealed(read()),
					Object.isExtensible(read())
				];
			};
			for (const [place, store] of Object.entries(places)) {
				it(`refuses every write to a frozen value under ${place}`, async () => {
					await same((v) => tried(store(v, Object.freeze({ a: 1 }))), [true, true, false, false, 1, false, false, true, true, false]);
				});

				it(`refuses a new member of a sealed value under ${place}, and takes a write of a member it holds`, async () => {
					await same((v) => tried(store(v, Object.seal({ a: 1 }))), ["made", true, true, false, 3, false, false, false, true, false]);
				});

				it(`refuses a new member of a non-extensible value under ${place}, and takes a write of a member it holds`, async () => {
					await same(
						(v) => tried(store(v, Object.preventExtensions({ a: 1 }))),
						["made", true, true, false, 3, false, false, false, false, false]
					);
				});
			}
		});

		describe("a plain value a run stores again in a run opened inside it", () => {
			it("is the object the outer run stored, and a change through either stays in the inner run", async () => {
				await load();
				const answers = await depths(async (v) => {
					const n = { a: 1 };
					v.x = n;
					v.x.a = 2;
					const inner = await api.slothlet.context.run.self({}, (w) => {
						w.y = n;
						const one = w.y === w.x;
						w.y.a = 3;
						return [one, w.x.a, w.y.a];
					});
					return [inner, v.x.a, n.a];
				});
				const expected = [[true, 3, 3], 2, 2];
				expect(answers).toEqual([expected, expected, expected]);
				await unchanged();
			});

			it("is the object the outer run stored, stored through the key the outer run stored it under", async () => {
				await load();
				const answers = await depths(async (v) => {
					v.x = { a: 1 };
					return api.slothlet.context.run.self({}, (w) => {
						w.y = w.x;
						w.m = {};
						w.m.z = w.x;
						return [w.y === w.x, w.m.z === w.x];
					});
				});
				expect(answers).toEqual([
					[true, true],
					[true, true],
					[true, true]
				]);
				await unchanged();
			});
		});

		describe("a change a run opened inside a run makes to a member the outer run wrote", () => {
			const places = {
				"an object under a key of the run": (v) => {
					v.x = { a: 1 };
					return (w) => w.x;
				},
				"an object under a member of a node": (v) => {
					v.data.p = { a: 1 };
					return (w) => w.data.p;
				},
				"an object under a member of an object the run made": (v) => {
					v.ns = {};
					v.ns.p = { a: 1 };
					return (w) => w.ns.p;
				}
			};
			for (const [place, store] of Object.entries(places)) {
				it(`stays in the inner run for ${place}`, async () => {
					await load();
					const answers = await depths(async (v) => {
						const read = store(v);
						read(v).a = 2;
						const inner = await api.slothlet.context.run.self({}, (w) => {
							read(w).a = 3;
							return read(w).a;
						});
						return [inner, read(v).a];
					});
					expect(answers).toEqual([
						[3, 2],
						[3, 2],
						[3, 2]
					]);
					await unchanged();
				});
			}
		});

		describe("a change a run opened inside a run makes to an object the outer run made", () => {
			it("stays in the inner run once it ends", async () => {
				await load();
				const answers = await depths(async (v) => {
					v.ns = {};
					v.ns.p = { q: 1 };
					v.z = v.ns.p;
					const inner = await api.slothlet.context.run.self({}, (w) => {
						w.ns = {};
						w.z.q = 9;
						return [w.z.q, "p" in w.ns];
					});
					return [inner, v.z.q, v.ns.p.q, v.z === v.ns.p];
				});
				const expected = [[9, false], 1, 1, true];
				expect(answers).toEqual([expected, expected, expected]);
				await unchanged();
			});
		});
	}
);

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
])("a member a spread holds is judged at the node's own path — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with a deny for the writer module, if one is given.
	 * @param {Array<object>} rules - The permission rules.
	 * @returns {Promise<void>}
	 */
	async function load(rules) {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.data.raw();
		await api.writer.ready();
	}

	it("refuses a module a write below the node through a spread copy, as at the node", async () => {
		await load([{ caller: "writer.**", target: "data.**:write", effect: "deny" }]);
		const seen = await api.slothlet.context.run.self({}, async (v) => {
			v.z = { ...v.data.box };
			return [await attempt(() => api.writer.put(v.z)), v.data.box.inner.n];
		});
		expect(seen).toEqual([{ ok: false, code: "PERMISSION_DENIED" }, 1]);
		expect(await api.data.raw()).toBe(START.box);
	});

	it("lets a module the rules allow write below the node through a spread copy, and the write stays in the run", async () => {
		await load([]);
		const seen = await api.slothlet.context.run.self({}, async (v) => {
			v.z = { ...v.data.box };
			return [await attempt(() => api.writer.put(v.z)), v.data.box.inner.n];
		});
		expect(seen).toEqual([{ ok: true, value: 5 }, 5]);
		expect(await api.data.raw()).toBe(START.box);
	});
});
