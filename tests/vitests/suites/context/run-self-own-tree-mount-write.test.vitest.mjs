/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-self-own-tree-mount-write.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T10:24:01-08:00 (1797963841)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write, a definition or a deletion a `run.self` view makes once the run has a tree of its own stays
 * in the run (CONTEXT-PROPAGATION.md, "run.self"), also at a member a merge-replace add took the slot of. The copy the
 * run's tree holds at such a member must carry write state of its own: a composition layer the instance's node holds
 * is mutable state the copy must not share, or the run's write reaches the instance (#2017).
 *
 * The rows take the issue's shape at the mount (the add at the written member's own path), one level down (the add at
 * the member's parent), and with an object instead of a function as the add's export. Each row first writes through a
 * node the host held, from a run without a tree of its own, which reaches the instance — next's own answer for a held
 * node — so the value the instance holds when the run starts is the row's own, and then reads, writes, defines and
 * deletes through the run's view: the run reads its own change inside, and after the run the instance answers what it
 * answered before — once the run has a tree of its own, its change lands there under either isolation.
 *
 * Fixture (written at run time): `api/tree/first/a.mjs` builds `api.tree.first`; `other/leaf.mjs` is the folder a run
 * adds to get a tree of its own.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-self-mount-write");
const BASE = path.join(ROOT, "api");
const OTHER = path.join(ROOT, "other");

/**
 * Write a fixture file.
 * @param {string} file - Path under ROOT.
 * @param {string[]} lines - Its lines.
 * @returns {void}
 */
function write(file, lines) {
	writeFileSync(path.join(ROOT, file), lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "tree", "first"), { recursive: true });
	mkdirSync(OTHER, { recursive: true });
	write("api/tree/first/a.mjs", ["export const a = 1;"]);
	write("other/leaf.mjs", ["export const leaf = () => 1;"]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const PERMISSIONS = {
	off: null,
	precise: { policy: "allow" },
	fast: { policy: "allow", caller: { attribution: "fast" } }
};

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of Object.keys(PERMISSIONS))
			for (const isolation of ["full", "partial"]) CONFIGS.push({ mode, runtime, permissions, isolation });

/**
 * Build the instance the shape's rows run on: merge-replace is the api add's collision mode, the host writes an
 * object onto `tree.first.hns`, and the add takes the slot where the shape says.
 * @param {{mode: string, runtime: string, permissions: string, isolation: string}} cfg - The row's config.
 * @param {"mount"|"down"|"object"} shape - Where the add mounts and what it brings.
 * @returns {Promise<object>} The instance, with the add mounted.
 */
async function make(cfg, shape) {
	const api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {}),
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1 };
	if (shape === "mount") await api.slothlet.api.add("tree.first.hns", { default: fn() }, { id: "F" });
	else if (shape === "down") await api.slothlet.api.add("tree.first", { exports: { hns: fn() } }, { id: "F" });
	else await api.slothlet.api.add("tree.first.hns", { default: { y: 2 } }, { id: "F" });
	return api;
}

/**
 * A fresh function per row, the way a module's export is a fresh function per load.
 * @returns {Function} The function.
 */
function fn() {
	return function incoming() {
		return "fn";
	};
}

for (const shape of ["mount", "down", "object"]) {
	describe(`a run's own tree holds the merge-replace mount with write state of its own (${shape})`, () => {
		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: a write through the view stays in the run, and the run reads it inside",
			async (cfg) => {
				const api = await make(cfg, shape);
				// A run without a tree of its own writes through the node the host held: the instance answers it.
				const node = api.tree.first.hns;
				await api.slothlet.context.run({}, async () => {
					node.x = 5;
				});
				expect(api.tree.first.hns.x).toBe(5);
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("runOwn", OTHER);
					expect(view.tree.first.hns.x).toBe(5);
					view.tree.first.hns.x = 9;
					expect(view.tree.first.hns.x).toBe(9);
				});
				// Once the run has a tree of its own, its change lands there under either isolation.
				expect(api.tree.first.hns.x).toBe(5);
			}
		);

		it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation: a definition through the view stays in the run", async (cfg) => {
			const api = await make(cfg, shape);
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				Object.defineProperty(view.tree.first.hns, "made", { value: 7, writable: true, enumerable: true, configurable: true });
				expect(view.tree.first.hns.made).toBe(7);
			});
			expect(api.tree.first.hns.made).toBeUndefined();
		});

		it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation: a deletion through the view stays in the run", async (cfg) => {
			const api = await make(cfg, shape);
			const node = api.tree.first.hns;
			await api.slothlet.context.run({}, async () => {
				node.x = 5;
			});
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				delete view.tree.first.hns.x;
				expect(view.tree.first.hns.x).toBeUndefined();
			});
			expect(api.tree.first.hns.x).toBe(5);
		});
	});
}
