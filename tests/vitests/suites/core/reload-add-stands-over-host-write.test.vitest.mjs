/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-add-stands-over-host-write.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T06:27:54-08:00 (1797776874)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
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
