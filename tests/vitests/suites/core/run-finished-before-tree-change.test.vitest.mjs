/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/run-finished-before-tree-change.test.vitest.mjs
 *	@Date: 2027-01-01T21:51:31-08:00 (1798869091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T21:51:31-08:00 (1798869091)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A tree change called straight after a finished run keeps every member the tree held. A run's copy is
 * torn down on a later macrotask, so a reload, an add or a remove called right after the run still finds the copy in
 * use and first builds it a tree of its own; the teardown then lands in the middle of that build and the instance ends
 * up on the tree that was being built for the finished run, which holds none of the members placed on the api root.
 * Every row here runs the run and the tree change back to back, with no wait between them: a wait lets the teardown
 * finish first and hides the fault. What the members sit on matters: a member a module placed through the handed `api`
 * or through `self`, on the api root, and a node the host held before the run, must all still be what the api answers
 * after the change — while what a `remove()` of the placing module takes stays taken.
 *
 * Fixture (written at run time): `base/v.mjs` at the instance root, module `b` with a leaf that places a class
 * instance, an object and a function on the api root through the handed `api`, and one that places the same through
 * `self`, plus modules `c` and `d` for the add rows.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { runCopyCounts } from "#helpers/flow-stores";
import { idle } from "../../setup/idle.mjs";

const ROOT = path.join(process.cwd(), "tmp", "run-finished-before-tree-change");
const BASE = path.join(ROOT, "base");
const B = path.join(ROOT, "b");
const C = path.join(ROOT, "c");
const D = path.join(ROOT, "d");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(B, { recursive: true });
	mkdirSync(C, { recursive: true });
	mkdirSync(D, { recursive: true });
	writeFileSync(path.join(BASE, "v.mjs"), `export const cfg = { n: 1 };\nexport const mine = () => 1;\n`);
	writeFileSync(
		path.join(B, "ops.mjs"),
		[
			"class Job {",
			"\tplain() {",
			"\t\treturn 1;",
			"\t}",
			"}",
			"export const go = () => 1;",
			"export const place = (api) => {",
			"\tapi.two = new Job();",
			"\tapi.obj = { a: 1 };",
			"\tapi.fn = () => 1;",
			"};"
		].join("\n") + "\n"
	);
	writeFileSync(
		path.join(B, "sp.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"class Job {",
			"\tplain() {",
			"\t\treturn 2;",
			"\t}",
			"}",
			"export const go = () => 2;",
			"export const place = () => {",
			"\tself.three = new Job();",
			"\tself.q = { b: 2 };",
			"\tself.gf = () => 2;",
			"};"
		].join("\n") + "\n"
	);
	writeFileSync(path.join(C, "m.mjs"), `export const one = () => 1;\n`);
	writeFileSync(path.join(D, "m.mjs"), `export const one = () => 1;\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * What the counts look like with no run live and no copy held: readThrough at 0 also proves no tree is being built,
 * since the copy fields would not have settled otherwise.
 * @type {{runs: number, held: number, readThrough: number}}
 */
const BASELINE = { runs: 0, held: 0, readThrough: 0 };

describe.each([["async"], ["live"]])("a tree change straight after a finished run keeps what the tree held — %s runtime", (runtime) => {
	describe.each([["eager"], ["lazy"]])("mode %s", (mode) => {
		describe.each([["partial"], ["full"]])("isolation %s", (isolation) => {
			/**
			 * Make an instance.
			 * @returns {Promise<object>} The api.
			 */
			async function make() {
				return slothlet({ base: BASE, mode, runtime, silent: true });
			}

			/**
			 * Mount module b, materialize it, and place the members on the api root through the handed `api`.
			 * @param {object} api - The api.
			 * @returns {Promise<void>} Resolved once the members are placed.
			 */
			async function placeMembers(api) {
				const ops = api.b.ops ?? api.b;
				await ops.go();
				await ops.place(api);
			}

			/**
			 * Mount module b, materialize it, and place the members on the api root through `self`.
			 * @param {object} api - The api.
			 * @returns {Promise<void>} Resolved once the members are placed.
			 */
			async function placeSelfMembers(api) {
				const sp = api.b.sp ?? api.b;
				await sp.go();
				await sp.place();
			}

			/**
			 * Run an empty run: the run holds a copy while it is being torn down, but nothing else.
			 * @param {object} api - The api.
			 * @returns {Promise<*>} The run's result.
			 */
			function emptyRun(api) {
				return api.slothlet.context.scope({ context: {}, isolation, fn: () => 1 });
			}

			/**
			 * Let the teardown drain and check the counts are back at the baseline.
			 * @returns {Promise<void>} Resolved once the baseline holds.
			 */
			async function expectBaseline() {
				await idle();
				expect(runCopyCounts()).toEqual(BASELINE);
			}

			it("a reload of the module right after an empty run keeps members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await emptyRun(api);
					await api.slothlet.api.reload("b");
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("a reload of the root right after an empty run keeps members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await emptyRun(api);
					await api.slothlet.api.reload(".");
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("an add of another module right after an empty run keeps members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await emptyRun(api);
					await api.slothlet.api.add("c", C, { id: "c" });
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("an add that fails right after an empty run keeps members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await emptyRun(api);
					await expect(api.slothlet.api.add("bad", path.join(ROOT, "nope"))).rejects.toMatchObject({ code: "FOLDER_INVALID" });
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("a reload of the module right after an empty run keeps members placed through self", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeSelfMembers(api);
					const three = api.three;
					const q = api.q;
					const gf = api.gf;
					await emptyRun(api);
					await api.slothlet.api.reload("b");
					expect(api.three).toBe(three);
					expect(api.q).toBe(q);
					expect(api.q).toStrictEqual({ b: 2 });
					expect(api.gf).toBe(gf);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("an add right after an empty run still answers with the nodes the host held before the run", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					await api.v.mine();
					const v = api.v;
					const b = api.b;
					await emptyRun(api);
					await api.slothlet.api.add("c", C, { id: "c" });
					expect(api.v).toBe(v);
					expect(api.b).toBe(b);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("two runs back to back, then a reload of the module, keeps members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await emptyRun(api);
					await emptyRun(api);
					await api.slothlet.api.reload("b");
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("two adds at once after an empty run keep members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await emptyRun(api);
					await Promise.all([api.slothlet.api.add("c", C, { id: "c" }), api.slothlet.api.add("d", D, { id: "d" })]);
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("the same steps with no run keep members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await api.slothlet.api.reload("b");
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("a full reload after an empty run keeps members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await emptyRun(api);
					await api.slothlet.reload();
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("a reload of the module after an empty run keeps members the host placed itself", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					api.host = { h: 1 };
					const host = api.host;
					await emptyRun(api);
					await api.slothlet.api.reload("b");
					expect(api.host).toBe(host);
					expect(api.host).toStrictEqual({ h: 1 });
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("a remove of the module after an empty run keeps members placed through the handed api", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeMembers(api);
					const two = api.two;
					const obj = api.obj;
					const fn = api.fn;
					await emptyRun(api);
					await api.slothlet.api.remove("b");
					expect(api.b).toBeUndefined();
					expect(api.two).toBe(two);
					expect(api.obj).toBe(obj);
					expect(api.obj).toStrictEqual({ a: 1 });
					expect(api.fn).toBe(fn);
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("a remove of the module after an empty run still takes members placed through self", async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("b", B, { id: "b" });
					await placeSelfMembers(api);
					await emptyRun(api);
					await api.slothlet.api.remove("b");
					expect(api.three).toBeUndefined();
					expect(api.q).toBeUndefined();
					expect(api.gf).toBeUndefined();
					await expectBaseline();
				} finally {
					await api.slothlet.shutdown();
				}
			});
		});
	});
});
