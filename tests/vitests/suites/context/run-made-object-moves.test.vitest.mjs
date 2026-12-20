/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-made-object-moves.test.vitest.mjs
 *	@Date: 2026-12-19T19:25:02-08:00 (1797737102)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:25:02-08:00 (1797737102)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object a run made keeps its members, and the changes the run made to a node it holds, wherever the
 * run moves the object (#1577): once the run replaces the object above it, two and three levels deep, with and without
 * the run removing the node at its own path, and when the run reaches a node through a key that stores the root view.
 * Each row runs in a run and in a run opened inside a run, with permissions off and on, against a plain-JS twin.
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
 * What a member reads as plain data: an object's own keys and values, so a view and a plain object compare alike.
 * @param {*} value - The value.
 * @returns {*} The plain form.
 */
function shape(value) {
	if (value === null || typeof value !== "object") return value;
	const out = {};
	for (const key of Object.keys(value)) out[key] = shape(value[key]);
	return out;
}

describe.each(CONFIGS)(
	"an object the run made keeps what it holds wherever the run moves it — $mode / $runtime / permissions $permissions",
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
			const extra = permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {};
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...extra });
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
		 * Run the steps in a run, in a run opened inside a run, and on the plain-JS twin, then check that each run answers as
		 * the twin, the twin answers as expected, and the instance is as it started.
		 * @param {function(object): *} steps - The steps.
		 * @param {*} expected - The twin's answer.
		 * @returns {Promise<void>}
		 */
		async function same(steps, expected) {
			await load();
			const full = await api.slothlet.context.run.self({}, steps);
			const nested = await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, steps));
			const twin = steps(plain());
			expect(twin).toEqual(expected);
			expect(full).toEqual(twin);
			expect(nested).toEqual(twin);
			await unchanged();
		}

		describe("an object the run made, stored under a key", () => {
			it("keeps its members once the run replaces the object that held it", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = {};
						v.ns.p.q = 1;
						v.z = v.ns.p;
						const one = v.z === v.ns.p;
						v.ns = {};
						return [one, v.z.q, Object.keys(v.z), Object.keys(v.ns)];
					},
					[true, 1, ["q"], []]
				);
			});

			it("keeps its members three levels deep once the run replaces the object at the top", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = {};
						v.ns.p.r = {};
						v.ns.p.r.q = 1;
						v.z = v.ns.p;
						v.w = v.ns.p.r;
						v.ns = {};
						v.z.r.q2 = 2;
						return [v.z.r.q, v.w.q2, v.z.r === v.w, Object.keys(v.w), Object.keys(v.ns)];
					},
					[1, 2, true, ["q", "q2"], []]
				);
			});

			it("takes a write made after the move, and the object the run put in its place holds none of it", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = {};
						v.z = v.ns.p;
						v.ns = {};
						v.z.q = 3;
						v.ns.p = {};
						return [v.z.q, shape(v.ns), shape(v.z)];
					},
					[3, { p: {} }, { q: 3 }]
				);
			});
		});

		describe("a node an object the run made holds, two and three levels deep", () => {
			it("keeps the node's changes once the run removes the node at its path and replaces the object above", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = {};
						v.ns.p.y = v.data.box;
						v.ns.p.y.top = 1;
						delete v.data.box;
						v.z = v.ns.p;
						v.ns = {};
						v.z.y.top2 = 2;
						return [v.z.y.top, v.z.y.top2, Object.keys(v.z.y), "box" in v.data, Object.keys(v.ns)];
					},
					[1, 2, ["inner", "top", "top2"], false, []]
				);
			});

			it("is the node at its own path once the run replaces the object above, while the node stays there", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = {};
						v.ns.p.y = v.data.box;
						v.ns.p.y.top = 1;
						v.z = v.ns.p;
						v.ns = {};
						v.z.y.top2 = 2;
						return [v.z.y.top, v.z.y === v.data.box, v.data.box.top2, Object.keys(v.data.box)];
					},
					[1, true, 2, ["inner", "top", "top2"]]
				);
			});

			it("keeps the node's changes three levels deep once the run removes the node at its path", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = {};
						v.ns.p.r = {};
						v.ns.p.r.y = v.data.box;
						v.ns.p.r.y.inner.n = 5;
						delete v.data.box;
						v.z = v.ns.p;
						v.ns = {};
						return [v.z.r.y.inner.n, shape(v.z.r.y), "box" in v.data];
					},
					[5, { inner: { n: 5 } }, false]
				);
			});

			it("is the node at its own path three levels deep once the run replaces the object above", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = {};
						v.ns.p.r = {};
						v.ns.p.r.y = v.data.box;
						v.ns.p.r.y.inner.n = 5;
						v.z = v.ns.p;
						v.ns = {};
						return [v.z.r.y.inner.n, v.z.r.y === v.data.box, v.data.box.inner.n];
					},
					[5, true, 5]
				);
			});

			it("keeps the node's changes once the run replaces the node at its path", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.p = {};
						v.ns.p.y = v.data.box;
						v.ns.p.y.top = 1;
						v.data.box = { a: 1 };
						v.z = v.ns.p;
						v.ns = {};
						return [v.z.y.top, Object.keys(v.z.y), shape(v.data.box)];
					},
					[1, ["inner", "top"], { a: 1 }]
				);
			});
		});

		describe("a node reached through a key that stores the root view", () => {
			it("is the node a key below it holds once the run replaces the node above it", async () => {
				await same(
					(v) => {
						v.r = v;
						v.k = v.r.data;
						v.x = v.k.box;
						v.data = {};
						v.x.inner.n = 6;
						return [v.k.box.inner.n, v.r.k.box.inner.n, v.r.x.inner.n, v.k.box === v.x];
					},
					[6, 6, 6, true]
				);
			});

			it("keeps a write made through the root view's key once the run replaces the node above it there", async () => {
				await same(
					(v) => {
						v.r = v;
						v.k = v.r.data;
						v.x = v.r.k.box;
						v.r.data = {};
						v.r.x.inner.n = 7;
						return [v.r.k.box.inner.n, v.k.box.inner.n, Object.keys(v.r.data)];
					},
					[7, 7, []]
				);
			});
		});

		describe('a member named "" below the root', () => {
			it("is a member of its own, apart from the node that holds it", async () => {
				await same(
					(v) => {
						v.data[""] = { a: 1 };
						v.data[""].b = 2;
						v.data.box.inner.n = 3;
						v.z = v.data[""];
						v.data = {};
						return [shape(v.z), Object.keys(v.data), "" in v.data];
					},
					[{ a: 1, b: 2 }, [], false]
				);
			});
		});
	}
);
