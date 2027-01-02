/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-accessor-carry.test.vitest.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:00:00-08:00 (1797062400)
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
 *   the setter and the member stays an accessor. Reported broken under full isolation, where the assignment replaces
 *   the accessor with a plain data member; partial isolation is right.
 * - **#1345** — a write to a node that has its own accessors, then something that gives the run a tree of its own
 *   (a module mounted in the run): the run's copy of the node keeps the accessors — the getter answers and the setter
 *   runs, as plain JS keeps them. Reported broken under full isolation.
 *
 * Every row asserts literal expected values (the plain-JS answer), so a throw on either side fails the row. These are
 * the failing rows only: the fix is written elsewhere, nothing in src/ changes here.
 * @module tests/vitests/suites/run/run-accessor-carry
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.join(ROOT, "tmp", "run-accessor-carry-base");
const EXTRA = path.join(BASE, "extra");

const STAMP = "2026-12-12T00:00:00-08:00 (1797062400)";

const HEADER = (name) =>
	[
		"/**",
		" *",
		" *\t@Project: @cldmv/slothlet",
		` *\t@Filename: tmp/run-accessor-carry-base/${name}`,
		` *\t@Date: ${STAMP}`,
		" *\t@Author: Nate Corcoran <CLDMV>",
		" *\t@Email: <Shinrai@users.noreply.github.com>",
		" *\t-----",
		" *\t@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)",
		` *\t@Last modified time: ${STAMP}`,
		" *\t-----",
		" *\t@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.",
		" *",
		" */",
		""
	].join("\n");

beforeAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "obj.mjs"),
		[
			HEADER("data/obj.mjs"),
			"/** A module's plain object: the run defines an accessor on it (#1354). */",
			"export default { x: 1 };",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "data", "acc.mjs"),
		[
			HEADER("data/acc.mjs"),
			"/** A module's object that carries its own accessors (#1345). */",
			"const acc = { x: 1 };",
			"",
			'Object.defineProperty(acc, "gx", { get() { return this.x + 1; }, enumerable: true, configurable: true });',
			'Object.defineProperty(acc, "sx", { set(v) { this.x = v; }, enumerable: true, configurable: true });',
			"",
			"export default acc;",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(BASE, "ops.mjs"),
		[
			HEADER("ops.mjs"),
			"/** Module-code surfaces for the rows: `self` inside the run, and a node captured before it. */",
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"const captured = { obj: null, acc: null };",
			"",
			"export function capture() {",
			"\tcaptured.obj = self.data.obj;",
			"\tcaptured.acc = self.data.acc;",
			"}",
			"",
			"export function defineAndAssign(where) {",
			'\tconst on = where === "captured" ? captured.obj : self.data.obj;',
			'\tObject.defineProperty(on, "l", {',
			"\t\tget() { return this.x; },",
			"\t\tset(v) { this.x = v; },",
			"\t\tenumerable: true,",
			"\t\tconfigurable: true",
			"\t});",
			"\ton.l = 50;",
			'\treturn { x: on.x, set: typeof Object.getOwnPropertyDescriptor(on, "l")?.set };',
			"}",
			"",
			"export function writeAccessor(where) {",
			'\tconst on = where === "captured" ? captured.acc : self.data.acc;',
			"\ton.sx = 30;",
			"\treturn on.x;",
			"}",
			"",
			"export function readGetter(where) {",
			'\tconst on = where === "captured" ? captured.acc : self.data.acc;',
			"\treturn on.gx;",
			"}",
			"",
			"export function writeSetter(where) {",
			'\tconst on = where === "captured" ? captured.acc : self.data.acc;',
			"\ton.sx = 2;",
			"\treturn on.x;",
			"}",
			""
		].join("\n")
	);
	writeFileSync(
		path.join(EXTRA, "x.mjs"),
		[
			HEADER("extra/x.mjs"),
			"/** The module the run mounts, which gives the run a tree of its own (#1345). */",
			'export const tag = "extra";',
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(BASE, { recursive: true, force: true });
});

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
			view.data.acc.sx = 2;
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
		acc.sx = 1;
		expect(acc.x).toBe(1);
	});
});

describe.each(CONFIGS)("a run's copy of a node keeps its accessors — $mode/$runtime", ({ mode, runtime }) => {
	/** The instance under test. @type {object|null} */
	let api = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown();
		api = null;
	});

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
					const seen = await instance.slothlet.context.scope({ context: {}, isolation, self: true, fn: async (view) => {
						const made = await through.defineAndAssign(view, instance);
						// The mount gives the run a tree of its own mid-run, as #1345's shape does; the accessor is used
						// before it, so this row isolates the define-and-assign shape on its own.
						return made;
					} });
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

				it("a written node keeps its accessors once the run gets a tree of its own (#1345)", async () => {
					const instance = await load();
					const seen = await instance.slothlet.context.scope({ context: {}, isolation, self: true, fn: async (view) => {
						const written = await through.writeAccessor(view, instance);
						// The mount gives the run a tree of its own (the reported shape's trigger).
						await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
						const got = await through.readGetter(view, instance);
						const after = await through.writeSetter(view, instance);
						return { written, got, after };
					} });
					// Plain JS: the setter ran before the mount (x is 30), the getter answers after it (31), and the
					// setter still runs after it (x is 1).
					expect(seen.written, `seen=${JSON.stringify(seen)}`).toBe(30);
					expect(seen.got, `seen=${JSON.stringify(seen)}`).toBe(31);
					expect(seen.after, `seen=${JSON.stringify(seen)}`).toBe(2);
					// The instance's object: full isolation keeps the run's writes; partial keeps them on the instance.
					// Either way the final value the run left is 1, and the instance's accessors are as the module made
					// them (a full run's copy takes no accessor away from the instance's node).
					expect(instance.data.acc.x).toBe(isolation === "partial" ? 2 : 1);
					expect(typeof Object.getOwnPropertyDescriptor(instance.data.acc, "gx").get).toBe("function");
					expect(typeof Object.getOwnPropertyDescriptor(instance.data.acc, "sx").set).toBe("function");
				});
			});
		}
	});
});
