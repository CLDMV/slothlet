/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-stored-node-moves.test.vitest.mjs
 *	@Date: 2026-12-19T17:03:49-08:00 (1797728629)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:16:57-08:00 (1797729417)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a run stored under a key keeps the changes written to it wherever the run moves it (#1577): after
 * a definition that changes only the attributes of a member the run replaced or removed first, when a stored ancestor
 * also holds it, when an inner run moves a reference it got from its outer run, when the key is a member of an object
 * the run made, and when the run writes below the root member named "". Each row runs in a run and in a run opened
 * inside a run, with permissions off and on, against a plain-JS twin.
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

/**
 * An object's own keys that hold data, so a node holding functions of its module compares with its plain twin.
 * @param {object} value - The object.
 * @returns {string[]} The keys.
 */
function dataKeys(value) {
	return Object.keys(value).filter((key) => typeof value[key] !== "function");
}

describe.each(CONFIGS)(
	"a stored node keeps its changes wherever the run moves it — $mode / $runtime / permissions $permissions",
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

		describe("a definition that changes only a member's attributes after the run replaced the member", () => {
			it("replaces nothing more, so the changes stay with the keys holding the node", async () => {
				await same(
					(v) => {
						v.x = v.data.box;
						v.y = v.data.box;
						v.x.top = 1;
						v.data.box = { a: 1 };
						Object.defineProperty(v.data, "box", { enumerable: false });
						v.x = { b: 1 };
						return [v.y.top, Object.keys(v.y), shape(v.x)];
					},
					[1, ["inner", "top"], { b: 1 }]
				);
			});

			it("replaces nothing more after the run removed the member, so the changes stay with the keys holding the node", async () => {
				await same(
					(v) => {
						v.x = v.data.box;
						v.y = v.data.box;
						v.x.top = 1;
						delete v.data.box;
						Object.defineProperty(v.data, "box", { enumerable: false });
						v.x = { b: 1 };
						return [v.y.top, Object.keys(v.y), shape(v.x)];
					},
					[1, ["inner", "top"], { b: 1 }]
				);
			});
		});

		describe("a node stored with a stored ancestor", () => {
			it("is one node under both keys once the run replaces the ancestor at its path", async () => {
				await same(
					(v) => {
						v.k = v.data;
						v.j = v.data.box;
						v.j.top = 1;
						v.data = {};
						const first = v.k.box.top;
						const one = v.k.box === v.j;
						v.j.top2 = 2;
						const second = v.k.box.top2;
						v.k.box.top3 = 3;
						return [first, one, second, v.j.top3, Object.keys(v.j), Object.keys(v.data)];
					},
					[1, true, 2, 3, ["inner", "top", "top2", "top3"], []]
				);
			});

			it("is one node under both keys once the run removes the ancestor at its path", async () => {
				await same(
					(v) => {
						v.k = v.data;
						v.j = v.data.box;
						v.j.inner.n = 4;
						delete v.data;
						const one = v.k.box === v.j;
						v.k.box.inner.m = 5;
						return [one, v.j.inner.n, v.j.inner.m, shape(v.k.box), "data" in v];
					},
					[true, 4, 5, { inner: { n: 4, m: 5 } }, false]
				);
			});

			it("lives under the ancestor's key once the run replaces its own key too", async () => {
				await same(
					(v) => {
						v.k = v.data;
						v.j = v.data.box;
						v.j.top = 1;
						v.data = {};
						v.j.top2 = 2;
						v.j = {};
						return [v.k.box.top, v.k.box.top2, Object.keys(v.k.box), shape(v.j), dataKeys(v.k)];
					},
					[1, 2, ["inner", "top", "top2"], {}, ["box"]]
				);
			});

			it("keeps a write made through the ancestor's key, and leaves the key once the run replaces it under the ancestor", async () => {
				await same(
					(v) => {
						v.k = v.data;
						v.j = v.data.box;
						v.k.box.top = 1;
						v.data = {};
						const first = [v.j.top, v.k.box === v.j];
						v.k.box = { c: 1 };
						return [...first, v.j.top, shape(v.k.box), Object.keys(v.j)];
					},
					[1, true, 1, { c: 1 }, ["inner", "top"]]
				);
			});

			it("stays on its own key once the run removes it under the ancestor", async () => {
				await same(
					(v) => {
						v.k = v.data;
						v.j = v.data.box;
						v.j.top = 1;
						v.data = {};
						delete v.k.box;
						v.k.box2 = 1;
						return [v.j.top, dataKeys(v.k), "box" in v.k, Object.keys(v.j)];
					},
					[1, ["box2"], false, ["inner", "top"]]
				);
			});
		});

		describe("a reference an inner run got from its outer run", () => {
			it("moves with the node in the inner run, and the outer run is as it was once the inner run ends", async () => {
				await load();
				const seen = await api.slothlet.context.run.self({}, async (v) => {
					v.x = v.data.box;
					const inner = await api.slothlet.context.run.self({}, (w) => {
						w.y = w.data.box;
						w.y.top = 3;
						w.data = {};
						return [w.x.top, w.x === w.y, Object.keys(w.x), Object.keys(w.data)];
					});
					return { inner, outer: [v.x.top, v.x === v.data.box, Object.keys(v.x), dataKeys(v.data), "y" in v] };
				});
				// The twin: the inner run works on a copy of what the outer run holds.
				const outerTwin = plain();
				outerTwin.x = outerTwin.data.box;
				const innerTwin = { ...outerTwin, data: { box: structuredClone(outerTwin.data.box) } };
				innerTwin.x = innerTwin.data.box;
				innerTwin.y = innerTwin.data.box;
				innerTwin.y.top = 3;
				innerTwin.data = {};
				const expected = {
					inner: [innerTwin.x.top, innerTwin.x === innerTwin.y, Object.keys(innerTwin.x), Object.keys(innerTwin.data)],
					outer: [outerTwin.x.top, outerTwin.x === outerTwin.data.box, Object.keys(outerTwin.x), dataKeys(outerTwin.data), "y" in outerTwin]
				};
				expect(expected).toEqual({ inner: [3, true, ["inner", "top"], []], outer: [undefined, true, ["inner"], ["box"], false] });
				expect(seen).toEqual(expected);
				await unchanged();
			});

			it("keeps a write the inner run made through the outer run's key once the inner run replaces the node's path", async () => {
				await load();
				const seen = await api.slothlet.context.run.self({}, async (v) => {
					v.x = v.data.box;
					const inner = await api.slothlet.context.run.self({}, (w) => {
						w.x.top = 2;
						w.data.box = { a: 1 };
						return [w.x.top, shape(w.data.box), Object.keys(w.x)];
					});
					return { inner, outer: [v.x.top, v.x === v.data.box, Object.keys(v.data.box)] };
				});
				expect(seen).toEqual({ inner: [2, { a: 1 }, ["inner", "top"]], outer: [undefined, true, ["inner"]] });
				await unchanged();
			});

			it("reads the outer run's changes to the node at the inner run's own key once the inner run replaces its path", async () => {
				await load();
				const seen = await api.slothlet.context.run.self({}, async (v) => {
					v.data.box.top = 1;
					const inner = await api.slothlet.context.run.self({}, (w) => {
						w.y = w.data.box;
						w.data = {};
						return [w.y.top, Object.keys(w.y)];
					});
					return { inner, outer: [v.data.box.top, "y" in v, dataKeys(v.data)] };
				});
				expect(seen).toEqual({ inner: [1, ["inner", "top"]], outer: [1, false, ["box"]] });
				await unchanged();
			});

			it("reads the outer run's changes to a node at the outer run's key once the inner run moves it to a key of its own", async () => {
				await load();
				const seen = await api.slothlet.context.run.self({}, async (v) => {
					v.x = v.data.box;
					v.data = {};
					v.x.top = 1;
					const inner = await api.slothlet.context.run.self({}, (w) => {
						w.y = w.x;
						w.x = {};
						w.y.top2 = 2;
						return [w.y.top, w.y.top2, Object.keys(w.y), shape(w.x)];
					});
					return { inner, outer: [v.x.top, v.x.top2, Object.keys(v.x), "y" in v] };
				});
				expect(seen).toEqual({ inner: [1, 2, ["inner", "top", "top2"], {}], outer: [1, undefined, ["inner", "top"], false] });
				await unchanged();
			});
		});

		describe("a key on an object the run made", () => {
			it("keeps the node's changes once the run removes the node at its path and replaces the object's key", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.y = v.data.box;
						v.ns.y.top = 1;
						delete v.data.box;
						v.z = v.ns;
						v.ns = {};
						return [v.z.y.top, Object.keys(v.z.y), "box" in v.data, Object.keys(v.ns)];
					},
					[1, ["inner", "top"], false, []]
				);
			});

			it("keeps the node's changes once the run replaces the node at its path", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.y = v.data.box;
						v.ns.y.inner.n = 6;
						v.data.box = { a: 1 };
						return [v.ns.y.inner.n, shape(v.data.box), v.ns.y === v.data.box];
					},
					[6, { a: 1 }, false]
				);
			});

			it("drops the node's changes from the member once the run gives the member another value", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.y = v.data.box;
						v.ns.y.top = 1;
						delete v.data.box;
						v.ns.y = { c: 1 };
						return [shape(v.ns.y), "box" in v.data];
					},
					[{ c: 1 }, false]
				);
			});

			it("moves the node's changes on to a key that stores it once the run gives the member another value", async () => {
				await same(
					(v) => {
						v.ns = {};
						v.ns.y = v.data.box;
						v.data.box = { a: 1 };
						v.ns.y.top = 2;
						v.x = v.ns.y;
						v.ns.y = 3;
						return [v.x.top, Object.keys(v.x), v.ns.y, shape(v.data.box)];
					},
					[2, ["inner", "top"], 3, { a: 1 }]
				);
			});
		});

		describe('the root member named ""', () => {
			// A run refuses an assignment to the root member named "" as the instance does: a definition gives it a value.
			it("lists only its own members, and is replaced on its own while the root's other members keep the run's changes", async () => {
				await same(
					(v) => {
						const give = (value) => Object.defineProperty(v, "", { value, writable: true, enumerable: true, configurable: true });
						v.x = { a: 1 };
						v.data.box.inner.n = 7;
						give({});
						v[""].z = 1;
						const first = [Object.keys(v[""]), v[""].z];
						give({ w: 1 });
						return [first, Object.keys(v[""]), shape(v.x), v.data.box.inner.n, "x" in v, "z" in v];
					},
					[[["z"], 1], ["w"], { a: 1 }, 7, true, false]
				);
			});
		});
	}
);
