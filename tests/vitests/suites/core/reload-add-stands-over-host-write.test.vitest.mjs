/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-add-stands-over-host-write.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:44:25-08:00 (1798825465)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload keeps an add standing over a member the host wrote over or deleted (#1733).
 *
 * @description
 * The host writes over a module's member (or deletes it) and an add then brings its own member to that path. The add
 * stands on its own: what it brought is what reads, and the module's original member stays out of its way. A full
 * reload rebuilds the module's members from its files and replays the add — the replay must decide as the add did,
 * against what stood there when it ran, so the answer after the reload is the answer before it, in eager and lazy
 * mode, with the add placed under `merge` (a per-call mode the instance locks) and under `merge-replace`.
 *
 * The add stands over the rebuilt member only where it took one code had written or deleted. A member that was never
 * there, or that nobody touched, is merged by the collision mode, so a file the base gains after the add is treated as
 * that mode treats it.
 *
 * The shapes are the issue's: a member written over and a member deleted, each followed by a `merge-replace` add at
 * the namespace that holds the member, and a deleted member followed by a `merge` add at the member's own path.
 *
 * Fixture (written at run time): `api/tree/first/deep.mjs`, a member of `tree.first` holding `y`, and
 * `api/pair/second.mjs`, the member `pair.second`.
 *
 * @module tests/vitests/suites/core/reload-add-stands-over-host-write
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

let root = null;
let base = null;

beforeAll(() => {
	root = makeTestTmpDirSync("reload-add-stands-over-host-write");
	base = path.join(root, "api");
	mkdirSync(path.join(base, "tree", "first"), { recursive: true });
	mkdirSync(path.join(base, "pair"), { recursive: true });
	writeFileSync(path.join(base, "tree", "first", "deep.mjs"), 'export function y() {\n\treturn "y";\n}\n');
	writeFileSync(path.join(base, "pair", "second.mjs"), 'export function second() {\n\treturn "second";\n}\n');
});

afterAll(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

/**
 * What reads at the member the add stands over, for a row to compare before a reload with after.
 * @param {object} api - Slothlet API proxy.
 * @param {string[]} path - The member's path segments below the api root.
 * @returns {Promise<object>} The member's shape: whether it is callable, what a call answers, and its members' keys.
 */
async function shapeOf(api, path) {
	let node = api;
	for (const segment of path) node = node?.[segment];
	const shape = { typeof: typeof node, keys: node && (typeof node === "object" || typeof node === "function") ? Object.keys(node) : null };
	if (typeof node === "function") shape.call = await node();
	return shape;
}

/**
 * A base folder of its own for a row that edits files or needs members the shared fixture doesn't have.
 * @param {Record<string, string>} files - Source by path relative to the folder.
 * @returns {string} The folder.
 */
function freshBase(files) {
	const dir = path.join(root, `own-${++freshCount}`);
	for (const [file, source] of Object.entries(files)) writeFile(dir, file, source);
	return dir;
}

/**
 * Write one file below a folder.
 * @param {string} dir - The folder.
 * @param {string} file - Path relative to it.
 * @param {string} source - The file's source.
 */
function writeFile(dir, file, source) {
	mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
	writeFileSync(path.join(dir, file), source);
}

/**
 * Arm one gate for the next reload: a file or routine that finds it calls `arrive()` and waits for `open`.
 * @returns {object} The gate, also set as `globalThis.__reloadGate`.
 */
function armGate() {
	const gate = { newcomer: null };
	gate.reached = new Promise((resolve) => (gate.arrive = resolve));
	gate.open = new Promise((resolve) => (gate.release = resolve));
	globalThis.__reloadGate = gate;
	return gate;
}

/** A file that holds its own load while a gate is armed, as source. */
const gated = (source) => `const gate = globalThis.__reloadGate;\nif (gate) {\n\tgate.arrive();\n\tawait gate.open;\n}\n${source}`;

/** A routine whose module code adds a second member set at the path once the gate is reached, as source. */
const NEWCOMER = `import { self } from "@cldmv/slothlet/runtime";
export function initialize() {
	const gate = globalThis.__reloadGate;
	if (gate) gate.newcomer = gate.reached.then(() => (gate.act ? gate.act(self) : self.slothlet.api.add("tree.first.deep", { late: () => "late" }, { id: "late" }))).finally(gate.release);
}
`;

let freshCount = 0;

/** A function returning a fixed string, as source. */
const answering = (name, answer) => `export function ${name}() {\n\treturn "${answer}";\n}\n`;

/**
 * The per-call collision options the issue's adds pass. Under an instance whose api collision mode is `merge` the
 * instance locks it, so the add runs as a `merge` add; under `merge-replace` it is honored.
 * @type {object}
 */
const MERGE_REPLACE_CALL = { collision: { mode: "merge-replace" } };

for (const apiMode of ["merge", "merge-replace"]) {
	for (const { config, name } of getMatrixConfigs()) {
		describe(`a reload keeps an add standing over a member the host wrote over or deleted (#1733) - api ${apiMode} - ${name}`, () => {
			let api = null;

			afterEach(async () => {
				delete globalThis.__reloadGate;
				if (api?.shutdown) await api.shutdown();
				api = null;
			});

			/**
			 * Create an instance whose api collision mode is `apiMode`, with the mutations the rows make enabled.
			 * @param {string} [dir] - The base folder.
			 * @param {object} [more] - Further options.
			 * @returns {Promise<object>} Slothlet API proxy.
			 */
			function createInstance(dir = base, more = {}) {
				return slothlet({
					...config,
					...more,
					base: dir,
					silent: true,
					api: {
						...config.api,
						collision: { mode: { initial: "merge", api: apiMode } },
						mutations: { add: true, remove: true, reload: true }
					}
				});
			}

			/**
			 * An instance with `tree.first.deep` from the base, and the routine that makes the second add.
			 * @param {boolean} remove - Delete the base's member before the adds.
			 * @param {object} [more] - Further instance options.
			 * @returns {Promise<object>} Slothlet API proxy.
			 */
			async function withNewcomer(remove, more = {}) {
				const dir = freshBase({ "tree/first/deep.mjs": answering("y", "y"), "initialize.mjs": NEWCOMER });
				const made = await createInstance(dir, { routines: { auto: true }, ...more });
				await made.tree.first;
				await made.tree.first.deep;
				if (remove) delete made.tree.first.deep;
				return made;
			}

			/** The member names at `tree.first.deep`, sorted. */
			async function deepKeys() {
				await api.tree.first;
				await api.tree.first.deep;
				return Object.keys(api.tree.first.deep).sort();
			}

			for (const remove of [true, false]) {
				const expected = remove ? ["late", "v"] : ["late", "v", "y"];
				const state = remove ? "deleted" : "untouched";

				it(`an add made while the reload builds a replayed add keeps its member (${state} member)`, async () => {
					api = await withNewcomer(remove);
					const plug = freshBase({ "deep.mjs": gated(answering("v", "v")) });
					await api.slothlet.api.add("tree.first", plug, { id: "m1" });

					const gate = armGate();
					await api.slothlet.reload();
					await gate.newcomer;

					expect(await deepKeys()).toEqual(expected);
				});

				it(`an add made while the reload replays an earlier add keeps its member (${state} member)`, async () => {
					api = await withNewcomer(remove);
					const other = freshBase({ "slow.mjs": gated(answering("slow", "slow")) });
					await api.slothlet.api.add("other", other, { id: "m0" });
					await api.slothlet.api.add("tree.first", { exports: { deep: { v: () => "v" } } }, { id: "m1" });

					const gate = armGate();
					await api.slothlet.reload();
					await gate.newcomer;

					if (remove) expect(await deepKeys()).toEqual(expect.arrayContaining(expected));
					else expect(await deepKeys()).toEqual(expected);
				});

				it.runIf(config.mode === "eager")(
					`an add made after a replayed add placed its member leaves it standing (${state} member)`,
					async () => {
						let armed = false;
						let newcomer = null;
						const seen = [];
						const onCreated = (event) => {
							if (!armed) return;
							const created = Array.isArray(event.path) ? event.path.join(".") : String(event.path ?? event.apiPath);
							seen.push(created);
							if (newcomer === null && created === "tree.first.deep" && seen.includes("tree.first.aa")) {
								newcomer = api.slothlet.api.add("tree.first.deep", { late: () => "late" }, { id: "late" });
							}
						};
						api = await withNewcomer(remove, { lifecycle: { "impl:created": onCreated } });
						const plug = freshBase({ "aa.mjs": answering("aa", "aa"), "deep.mjs": answering("v", "v") });
						await api.slothlet.api.add("tree.first", plug, { id: "m1" });
						armed = true;

						await api.slothlet.reload();
						expect(newcomer).not.toBeNull();
						await newcomer;

						expect(await deepKeys()).toEqual(expected);
					}
				);
			}

			it("an add made and removed again while the reload replays an earlier add doesn't bring the deleted member back", async () => {
				api = await withNewcomer(true);
				const other = freshBase({ "slow.mjs": gated(answering("slow", "slow")) });
				await api.slothlet.api.add("other", other, { id: "m0" });
				await api.slothlet.api.add("tree.first", { exports: { deep: { v: () => "v" } } }, { id: "m1" });

				const gate = armGate();
				gate.act = async (self) => {
					// Read before the first await, which the live runtime's `self` doesn't carry across.
					const mounts = self.slothlet.api;
					await mounts.add("tree.first.deep", { late: () => "late" }, { id: "gone" });
					await mounts.remove("gone");
				};
				await api.slothlet.reload();
				await gate.newcomer;

				expect(await deepKeys()).toEqual(["v"]);
			});

			it("a deleted member whose name holds a dot leaves the member its name spells out alone, after a reload", async () => {
				const dir = freshBase({
					"mod.mjs": 'const f = () => "dotted";\nexport { f as "x.y" };\nexport const x = { y: () => "plain", k: () => "k" };\n'
				});
				api = await createInstance(dir);
				await api.mod.x.k();
				delete api.mod["x.y"];
				await api.slothlet.api.add("mod", { exports: { "x.y": { v: () => "v" } } }, { id: "m1" });

				await api.slothlet.reload();

				expect(await api.mod.x.y()).toBe("plain");
				expect(await api.mod["x.y"].v()).toBe("v");
				expect(typeof api.mod["x.y"]).toBe("object");
			});

			it("a deleted member below a name that holds a dot leaves the member its path spells out alone, after a reload", async () => {
				const dir = freshBase({
					"mod.mjs":
						'const dotted = { z: () => "dotted", w: () => "w" };\nexport { dotted as "a.b" };\nexport const a = { b: { z: () => "plain" } };\n'
				});
				api = await createInstance(dir);
				await api.mod.a.b.z();
				delete api.mod["a.b"].z;
				await api.slothlet.api.add("mod", { exports: { "a.b": { z: () => "added" } } }, { id: "m1" });

				await api.slothlet.reload();

				expect(await api.mod.a.b.z()).toBe("plain");
				expect(await api.mod["a.b"].z()).toBe("added");
			});

			it("a member the host wrote over stays written over through a merge-replace add and a reload", async () => {
				api = await createInstance();
				await api.tree.first;
				api.tree.first.deep = 5;
				await api.slothlet.api.add("tree.first", { exports: { deep: () => "fn" } }, MERGE_REPLACE_CALL);
				const before = await shapeOf(api, ["tree", "first", "deep"]);

				await api.slothlet.reload();

				const after = await shapeOf(api, ["tree", "first", "deep"]);
				expect(after).toEqual(before);
			});

			it("a member the host deleted stays deleted through a merge-replace add and a reload", async () => {
				api = await createInstance();
				await api.tree.first;
				delete api.tree.first.deep;
				await api.slothlet.api.add("tree.first", { exports: { deep: () => "fn" } }, MERGE_REPLACE_CALL);
				const before = await shapeOf(api, ["tree", "first", "deep"]);

				await api.slothlet.reload();

				const after = await shapeOf(api, ["tree", "first", "deep"]);
				expect(after).toEqual(before);
			});

			it("a member the host deleted stays deleted through a merge add at its own path and a reload", async () => {
				api = await createInstance();
				await api.pair;
				delete api.pair.second;
				await api.slothlet.api.add("pair.second", { v: () => "added" }, { id: "m1" });
				const before = await shapeOf(api, ["pair", "second"]);

				await api.slothlet.reload();

				const after = await shapeOf(api, ["pair", "second"]);
				expect(after).toEqual(before);
				// The add's own member is what stands there, not the module's original member.
				expect(await api.pair.second.v()).toBe("added");
				expect(api.pair.second.second).toBeUndefined();
			});

			it.runIf(apiMode === "merge")("a file the base gains is kept over a member a merge add brought, after a reload", async () => {
				const dir = freshBase({ "tree/first/deep.mjs": answering("y", "y") });
				api = await createInstance(dir);
				await api.slothlet.api.add("tree", { exports: { extra: () => "add" } }, { id: "m1" });
				writeFile(dir, "tree/extra.mjs", 'export default function extra() {\n\treturn "base";\n}\n');

				await api.slothlet.reload();

				expect(await api.tree.extra()).toBe("base");
			});

			it("a folder the base gains where an add is mounted shows beside the add, after a reload and a remove", async () => {
				const dir = freshBase({ "tree/first/deep.mjs": answering("y", "y") });
				api = await createInstance(dir);
				await api.slothlet.api.add("plug", { mine: () => "add" }, { id: "m1" });
				writeFile(dir, "plug/other.mjs", 'export default function other() {\n\treturn "base";\n}\n');

				await api.slothlet.reload();

				expect(await api.plug()).toBe("base");
				expect(await api.plug.mine()).toBe("add");
				await api.slothlet.api.remove("m1");
				expect(await api.plug()).toBe("base");
			});

			it.runIf(config.mode === "lazy")("a folder the base gains under an add's member loads, and materialize.wait() settles", async () => {
				const dir = freshBase({ "tree/first/deep.mjs": answering("y", "y") });
				api = await createInstance(dir, { loader: { materialize: false } });
				await api.slothlet.api.add("tree", { exports: { sub: { v: () => "v" } } }, { id: "m1" });
				writeFile(dir, "tree/sub/b.mjs", answering("g", "g"));

				await api.slothlet.reload();

				expect(await api.tree.first.deep.y()).toBe("y");
				expect(await api.tree.sub.v()).toBe("v");
				expect(await api.tree.sub.b.g()).toBe("g");
				expect(api.slothlet.materialize.get().remaining).toBe(0);
				await api.slothlet.materialize.wait();
			});

			it("materialize.wait() settles after a reload replays an add over a deleted folder that never loaded", async () => {
				const dir = freshBase({
					"tree/first/deep.mjs": answering("y", "y"),
					"tree/first/sub/a/a1.mjs": answering("f", "f"),
					"tree/first/sub/b.mjs": answering("g", "g")
				});
				api = await createInstance(dir, { loader: { materialize: false } });
				await api.tree.first;
				await api.tree.first.deep.y();
				delete api.tree.first.sub;
				await api.slothlet.api.add("tree.first", { exports: { sub: { v: () => "v" } } }, { id: "m1" });

				await api.slothlet.reload();

				expect(await api.tree.first.deep.y()).toBe("y");
				expect(await api.tree.first.sub.v()).toBe("v");
				expect(api.slothlet.materialize.get().remaining).toBe(0);
				await api.slothlet.materialize.wait();
			});

			// Under merge-replace the add overwrites the module's function, which is another matter than the one here.
			it.runIf(apiMode === "merge")("a root module's own function still answers after a reload and the add's remove", async () => {
				const dir = freshBase({ "tool.mjs": answering("y", "ty") + answering("z", "tz") });
				api = await createInstance(dir);
				await api.tool.y();
				api.tool = { w: 2 };
				await api.slothlet.api.add("tool", { y: () => "addY" }, { id: "m1" });

				await api.slothlet.reload();
				await api.slothlet.api.remove("m1");

				expect(await api.tool.y()).toBe("ty");
			});

			it("a function the host wrote over a member keeps the module's members out, after a merge-replace add and a reload", async () => {
				api = await createInstance();
				await api.tree.first;
				await api.tree.first.deep;
				api.tree.first.deep = () => "host";
				await api.slothlet.api.add("tree.first", { exports: { deep: () => "fn" } }, MERGE_REPLACE_CALL);
				const before = await shapeOf(api, ["tree", "first", "deep"]);

				await api.slothlet.reload();

				expect(await shapeOf(api, ["tree", "first", "deep"])).toEqual(before);
				expect(api.tree.first.deep.y).toBeUndefined();
			});

			it("a root member the host deleted stays deleted through a merge add at its own path and a reload", async () => {
				const dir = freshBase({ "tool.mjs": answering("y", "ty") + answering("z", "tz") });
				api = await createInstance(dir);
				await api.tool.y();
				delete api.tool;
				await api.slothlet.api.add("tool", { v: () => "added" }, { id: "m1" });

				await api.slothlet.reload();

				expect(await api.tool.v()).toBe("added");
				expect(api.tool.y).toBeUndefined();
			});
		});
	}
}
