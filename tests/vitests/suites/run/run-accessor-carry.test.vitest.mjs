/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-accessor-carry.test.vitest.mjs
 *	@Date: 2026-12-12T10:50:42-08:00 (1797101442)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:50:42-08:00 (1797101442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run's copy of a node keeps accessor members, as plain JavaScript does (#1354, #1345).
 *
 * @description
 * Two shapes, each crossed over eager/lazy, the async and live runtime, full and partial isolation, and three write
 * surfaces — the run's own view (`run.self`), a module's `self` (module code called inside the run), and a node the
 * module captured before the run:
 *
 * - **#1354** — an accessor the run itself defines on a node (a module's object) keeps working: assigning to it runs
 *   the setter and the member stays an accessor. Under full isolation the assignment used to replace the accessor
 *   with a plain data member.
 * - **#1345** — a write to a node that has its own accessors, then something that gives the run a tree of its own
 *   (a module mounted in the run): the run's copy of the node keeps the accessors — the getter answers and the setter
 *   runs, as plain JS keeps them. Under full isolation the copy used to lose them.
 *
 * Every row asserts literal expected values (the plain-JS answer), so a throw on either side fails the row. A partial
 * run is opened with `scope({ isolation: "partial", self: true })`, which gives the view `run.self` gives and keeps the run's
 * writes on the instance.
 * @module tests/vitests/suites/run/run-accessor-carry
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_accessor_carry/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const ISOLATIONS = ["full", "partial"];

/**
 * How each row reaches the run's tree: the run's own view, module code's `self`, or the node the module captured
 * before the run. Each surface takes the run's view (for the mount that gives the run its tree) and the api.
 * @type {Record<string, {defineAndAssign: Function, writeAccessor: Function, readGetter: Function, writeSetter: Function}>}
 */
const THROUGH = {
	view: {
		defineAndAssign: async (view) => {
			Object.defineProperty(view.data.obj, "l", {
				get() {
					return this.x;
				},
				set(v) {
					this.x = v;
				},
				enumerable: true,
				configurable: true
			});
			view.data.obj.l = 50;
			return { x: view.data.obj.x, set: typeof Object.getOwnPropertyDescriptor(view.data.obj, "l")?.set };
		},
		writeAccessor: async (view) => {
			view.data.acc.sx = 30;
			return view.data.acc.x;
		},
		readGetter: async (view) => view.data.acc.gx,
		writeSetter: async (view) => {
			view.data.acc.sx = 5;
			return view.data.acc.x;
		}
	},
	self: {
		defineAndAssign: async (view, api) => api.ops.defineAndAssign("self"),
		writeAccessor: async (view, api) => api.ops.writeAccessor("self"),
		readGetter: async (view, api) => api.ops.readGetter("self"),
		writeSetter: async (view, api) => api.ops.writeSetter("self")
	},
	captured: {
		defineAndAssign: async (view, api) => api.ops.defineAndAssign("captured"),
		writeAccessor: async (view, api) => api.ops.writeAccessor("captured"),
		readGetter: async (view, api) => api.ops.readGetter("captured"),
		writeSetter: async (view, api) => api.ops.writeSetter("captured")
	}
};

describe("as plain JavaScript does", () => {
	it("an accessor defined on a plain object keeps working when it is assigned to", () => {
		const obj = { x: 1 };
		Object.defineProperty(obj, "l", {
			get() {
				return this.x;
			},
			set(v) {
				this.x = v;
			},
			enumerable: true,
			configurable: true
		});
		obj.l = 50;
		expect(obj.x).toBe(50);
		expect(typeof Object.getOwnPropertyDescriptor(obj, "l").set).toBe("function");
	});

	it("a plain object's own accessors keep working across unrelated changes", () => {
		const acc = { x: 1 };
		Object.defineProperty(acc, "gx", {
			get() {
				return this.x + 1;
			},
			enumerable: true,
			configurable: true
		});
		Object.defineProperty(acc, "sx", {
			set(v) {
				this.x = v;
			},
			enumerable: true,
			configurable: true
		});
		acc.sx = 30;
		expect(acc.gx).toBe(31);
		acc.sx = 5;
		expect(acc.x).toBe(5);
	});
});

describe.each(CONFIGS)("a run's copy of a node keeps its accessors — $mode/$runtime", ({ mode, runtime }) => {
	/** The instance under test. @type {object|null} */
	let api = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown();
		api = null;
	});

	/**
	 * Open a full run (`run.self`) or a partial scope that hands over the same view, and call `fn` in it.
	 * @param {object} instance - The instance.
	 * @param {string} isolation - `"full"` or `"partial"`.
	 * @param {function(object): Promise<*>} fn - Gets the view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	const openRun = (instance, isolation, fn) =>
		isolation === "partial"
			? instance.slothlet.context.scope({ context: {}, isolation, self: true, fn })
			: instance.slothlet.context.run.self({}, fn);

	const load = async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.data.obj;
		await api.data.acc;
		await api.ops.capture();
		return api;
	};

	describe.each(ISOLATIONS)("isolation %s", (isolation) => {
		for (const [name, through] of Object.entries(THROUGH)) {
			describe(`through ${name}`, () => {
				it("an accessor the run defines keeps working when it is assigned to (#1354)", async () => {
					const instance = await load();
					const seen = await openRun(instance, isolation, (view) => through.defineAndAssign(view, instance));
					// Plain JS: the setter ran, so x is 50, and the member is still an accessor.
					expect(seen.x, `seen=${JSON.stringify(seen)}`).toBe(50);
					expect(seen.set, `seen=${JSON.stringify(seen)}`).toBe("function");
					// Full isolation keeps the run's writes; partial isolation keeps them on the instance. Either way the
					// instance's object is what it was before the run (1) plus, under partial, the run's own assign.
					const after = instance.data.obj.x;
					if (isolation === "partial") expect(after, "partial keeps the write on the instance").toBe(50);
					else expect(after, "full keeps the run's write in the run").toBe(1);
					expect(typeof Object.getOwnPropertyDescriptor(instance.data.obj, "l")?.set).toBe(
						isolation === "partial" ? "function" : "undefined"
					);
				});

				// Red on this base, through module code and a kept node, in a partial run (#1345).
				const carryOwner = isolation === "partial" && name !== "view" ? "#1345" : null;
				(carryOwner === null ? it : it.fails)("a written node keeps its accessors once the run gets a tree of its own (#1345)", async () => {
					const instance = await load();
					const seen = await openRun(instance, isolation, async (view) => {
						const written = await through.writeAccessor(view, instance);
						// The mount gives the run a tree of its own (the reported shape's trigger).
						await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
						const got = await through.readGetter(view, instance);
						const after = await through.writeSetter(view, instance);
						return { written, got, after };
					});
					// Plain JS: the setter ran before the mount (x is 30), the getter answers after it (31), and the
					// setter still runs after it (x is 5).
					expect(seen.written, `seen=${JSON.stringify(seen)}`).toBe(30);
					expect(seen.got, `seen=${JSON.stringify(seen)}`).toBe(31);
					expect(seen.after, `seen=${JSON.stringify(seen)}`).toBe(5);
					// The instance's object: full isolation keeps the run's writes; partial keeps them on the instance.
					// Under full isolation the instance's node is as it was; the instance's accessors are as the module
					// made them (a full run's copy takes no accessor away from the instance's node).
					expect(instance.data.acc.x).toBe(isolation === "partial" ? 5 : 1);
					expect(typeof Object.getOwnPropertyDescriptor(instance.data.acc, "gx").get).toBe("function");
					expect(typeof Object.getOwnPropertyDescriptor(instance.data.acc, "sx").set).toBe("function");
				});
			});
		}
	});
});
