/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-fronted-no-tree.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write a full-isolation run makes through a stored node stays in the run with no tree of its own
 * (#1394 round 5).
 *
 * @description
 * A full-isolation run that adds no module of its own has no tree, so the node it stores under its own key fronts the
 * instance's node. A change made through the stored node — the run's own member writes, a module's calls that store
 * and write in separate calls, and a run opened inside — must land in the run's record of it, never on the instance:
 * after the run the module's object is exactly as it was, the run's key is gone from the instance, and the object is as
 * extensible and as prototyped as it started.
 *
 * A write to a member OF the stored node (the stored object's own member, not the node's) stays in the run too, once
 * the member read routes through the run's record of the node the stored one fronts (round 6; the round-5 review's
 * LOW 6, #1567). Every other change through the stored node stays in the run.
 *
 * Fixture: `api_tests/api_test_run_view_r5` — `data.box` the plain object (nested `inner` included) whose raw
 * reference the test reads back, and `mod` whose functions store `data.box` under the run's key and write through it.
 * @module tests/vitests/suites/run/run-view-fronted-no-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_r5/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The object as the module holds it before any row wrote it. */
const cleanBox = JSON.stringify({ n: 0, inner: { n: 0 } });

describe.each(CONFIGS)(
	"a write a full run makes through a stored node stays in the run with no tree ($mode, $runtime)",
	({ mode, runtime }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Boot the api and run one full-isolation run with no module added in it, then read the module's object back.
		 * @param {function(object): (void|Promise<void>)} body - What the run does.
		 * @returns {Promise<object>} The api, after the run is over.
		 */
		async function bootAndRun(body) {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true });
			opened.push(api);
			await api.data.box;
			await api.slothlet.context.run.self({ who: "r" }, (view) => body(view, api));
			return api;
		}

		/**
		 * What the module's object holds after the run, as the test reads it raw.
		 * @returns {string} Its JSON.
		 */
		function rawBox() {
			return JSON.stringify(globalThis.RV5BOX.box);
		}

		it("a set through the stored node stays in the run", async () => {
			const api = await bootAndRun((view) => {
				view.x = view.data.box;
				view.x.n = 5;
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		// A write through a member of the stored node reaches the member the run's record holds: the member read
		// routes through the run's view of the node the stored one fronts (round 6), so the write lands there too
		// (the round-5 review's LOW 6, #1567).
		it("a set through a member of the stored node stays in the run", async () => {
			const api = await bootAndRun((view) => {
				view.x = view.data.box;
				view.x.inner.n = 5;
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		it("a definition through the stored node stays in the run", async () => {
			const api = await bootAndRun((view) => {
				view.x = view.data.box;
				Object.defineProperty(view.x, "dn", { value: 5, writable: true, enumerable: true, configurable: true });
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		it("a removal through the stored node stays in the run", async () => {
			const api = await bootAndRun((view) => {
				view.x = view.data.box;
				delete view.x.n;
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		// The write reaches the instance through the stored node's own member, with the node stored or not, on next
		// too (the round-5 review's LOW 6): pinned as failing until its own fix.
		// #1567
		it("a removal through a member of the stored node stays in the run", async () => {
			const api = await bootAndRun((view) => {
				view.x = view.data.box;
				delete view.x.inner.n;
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		it("a prototype set through the stored node stays in the run", async () => {
			const api = await bootAndRun((view) => {
				view.x = view.data.box;
				Object.setPrototypeOf(view.x, { p: 1 });
			});
			expect(rawBox()).toBe(cleanBox);
			expect(Object.getPrototypeOf(globalThis.RV5BOX.box)).toBe(Object.prototype);
			expect(api.x).toBeUndefined();
		});

		it("closing the stored node stays in the run", async () => {
			const api = await bootAndRun((view) => {
				view.x = view.data.box;
				Object.preventExtensions(view.x);
			});
			expect(rawBox()).toBe(cleanBox);
			expect(Object.isExtensible(globalThis.RV5BOX.box)).toBe(true);
			expect(api.x).toBeUndefined();
		});

		it("a module call that stores and writes in one call stays in the run", async () => {
			const api = await bootAndRun(async (view) => {
				await view.mod.all();
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		it("a module call that stores and a later one that writes stay in the run", async () => {
			const api = await bootAndRun(async (view) => {
				await view.mod.store();
				await view.mod.write();
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		// The write reaches the instance through the stored node's own member, with the node stored or not, on next
		// too (the round-5 review's LOW 6): pinned as failing until its own fix.
		// #1567
		it("a module call that stores and a later one that writes a member stay in the run", async () => {
			const api = await bootAndRun(async (view) => {
				await view.mod.store();
				await view.mod.writeInner();
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		it("a module call that stores and a later one that defines stay in the run", async () => {
			const api = await bootAndRun(async (view) => {
				await view.mod.store();
				await view.mod.define();
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		it("a module call that stores and a later one that removes stay in the run", async () => {
			const api = await bootAndRun(async (view) => {
				await view.mod.store();
				await view.mod.del();
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		it("a nested run writing through the stored node stays in the run", async () => {
			const api = await bootAndRun(async (view, instance) => {
				view.x = view.data.box;
				await instance.slothlet.context.run.self({}, (inner) => {
					inner.x.n = 5;
				});
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		// The write reaches the instance through the stored node's own member, with the node stored or not, on next
		// too (the round-5 review's LOW 6): pinned as failing until its own fix.
		// #1567
		it("a nested run storing and writing stays in the run", async () => {
			const api = await bootAndRun(async (view, instance) => {
				await instance.slothlet.context.run.self({}, (inner) => {
					inner.x = inner.data.box;
					inner.x.n = 5;
					inner.x.inner.n = 5;
				});
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});

		it("a nested run driving the module stays in the run", async () => {
			const api = await bootAndRun(async (view, instance) => {
				await instance.slothlet.context.run.self({}, async (inner) => {
					await inner.mod.store();
					await inner.mod.write();
				});
			});
			expect(rawBox()).toBe(cleanBox);
			expect(api.x).toBeUndefined();
		});
	}
);
