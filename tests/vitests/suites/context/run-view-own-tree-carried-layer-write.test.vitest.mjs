/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-view-own-tree-carried-layer-write.test.vitest.mjs
 *	@Date: 2026-12-31T00:00:00-08:00 (1798704000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T15:10:29-08:00 (1798758629)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write, a definition or a deletion a `run.self` view makes once the run has a tree of its own stays
 * in the run, also at a member a merge-replace add took the slot of (#2017). The copy the run's tree holds at such a
 * member carries write state of its own: a composition layer the instance's node holds is mutable state the copy must
 * not share, or the run's write reaches the instance.
 *
 * The rows take the issue's shape at the mount (the add at the written member's own path), one level down (the add at
 * the member's parent, the add's function bringing the member as a named export), and with an object instead of a
 * function as the add's export. Each row first writes through a node the host held, from a run without a tree of its
 * own, which reaches the instance — next's own answer for a held node — so the value the instance holds when the run
 * starts is the row's own; then it reads, writes, defines and deletes through the run's view: the run reads its own
 * change inside, and after the run the instance answers what it answered before, once the run has a tree of its own,
 * under either isolation.
 *
 * The member rows take what the add's function holds of its own (`held.own`): the run's copy holds it as its own
 * member, so a write, a definition and a deletion of it through the view stay in the run the same way.
 *
 * The last rows write through the view from a run nested in the one that owns it: the view acts for the run it belongs
 * to, whoever uses it, so the write lands in that run's tree — a nested run with a tree of its own included — and the
 * instance answers what it answered before. A run whose owner has no tree of its own yet writes through the view as
 * before the tree: to the instance under `"partial"` isolation, into the run under `"full"` one, from a nested run
 * with a tree of its own included.
 *
 * Fixture (written at run time): `api/tree/first/a.mjs` builds `api.tree.first`; `other/leaf.mjs` is the folder a run
 * adds to get a tree of its own.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-view-carried-layer-write");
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

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const isolation of ["full", "partial"]) CONFIGS.push({ mode, runtime, isolation });

/**
 * Build the instance the shape's rows run on: the host writes an object onto `tree.first.hns`, and the add takes the
 * slot where the shape says, at a merge-replace mount.
 * @param {{mode: string, runtime: string, isolation: string}} cfg - The row's config.
 * @param {"mount"|"down"|"object"} shape - Where the add mounts and what it brings.
 * @returns {Promise<object>} The instance, with the add mounted.
 */
async function make(cfg, shape) {
	const api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1 };
	if (shape === "mount") await api.slothlet.api.add("tree.first.hns", { default: fn() }, { id: "F", collision: { mode: "merge-replace" } });
	else if (shape === "down")
		await api.slothlet.api.add("tree.first", { exports: { hns: fn() } }, { id: "F", collision: { mode: "merge-replace" } });
	else await api.slothlet.api.add("tree.first.hns", { default: { y: 2 } }, { id: "F", collision: { mode: "merge-replace" } });
	return api;
}

/**
 * Build the instance the member rows run on: the host writes an object onto `tree.first.hns`, and the add takes the
 * slot at a merge-replace mount, its function holding a member of its own.
 * @param {{mode: string, runtime: string, isolation: string}} cfg - The row's config.
 * @returns {Promise<object>} The instance, with the add mounted.
 */
async function makeMember(cfg) {
	const api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1, dup: 1 };
	const held = fn();
	held.own = 1;
	await api.slothlet.api.add(
		"tree.first.hns",
		{ default: held, cfg: { a: 1 }, extra: 2, dup: 2 },
		{ id: "F2", collision: { mode: "merge-replace" } }
	);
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

let api;

afterEach(async () => {
	await api?.slothlet.shutdown();
	api = null;
});

for (const shape of ["mount", "down", "object"]) {
	describe(`a run's own tree holds the merge-replace mount with write state of its own (${shape})`, () => {
		it.each(CONFIGS)("$mode/$runtime/$isolation: a write through the view stays in the run, and the run reads it inside", async (cfg) => {
			api = await make(cfg, shape);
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
			// Once the run has a tree of its own, its change lands there, under either isolation.
			expect(api.tree.first.hns.x).toBe(5);
		});

		it.each(CONFIGS)("$mode/$runtime/$isolation: a definition through the view stays in the run", async (cfg) => {
			api = await make(cfg, shape);
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				Object.defineProperty(view.tree.first.hns, "made", { value: 7, writable: true, enumerable: true, configurable: true });
				expect(view.tree.first.hns.made).toBe(7);
			});
			expect(api.tree.first.hns.made).toBe(undefined);
		});

		it.each(CONFIGS)("$mode/$runtime/$isolation: a deletion through the view stays in the run", async (cfg) => {
			api = await make(cfg, shape);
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

describe("a member the add's function holds is the run's copy's to write (merge-replace)", () => {
	it.each(CONFIGS)(
		"$mode/$runtime/$isolation: a write, a definition and a deletion of what the add's function holds stay in the run",
		async (cfg) => {
			api = await makeMember(cfg);
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				view.tree.first.hns.own = 9;
				expect(view.tree.first.hns.own).toBe(9);
				Object.defineProperty(view.tree.first.hns, "own", { value: 8, writable: true, enumerable: true, configurable: true });
				expect(view.tree.first.hns.own).toBe(8);
				delete view.tree.first.hns.own;
				expect(view.tree.first.hns.own).toBeUndefined();
			});
			expect(api.tree.first.hns.own).toBe(1);
		}
	);
});

describe("a write through the view from a run nested in the one that owns it lands in that run's tree", () => {
	it.each(CONFIGS)(
		"$mode/$runtime/$isolation: a nested run with a tree of its own writing through the view writes into the run's tree",
		async (cfg) => {
			api = await make(cfg, "mount");
			const node = api.tree.first.hns;
			await api.slothlet.context.run({}, async () => {
				node.x = 5;
			});
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				await view.slothlet.context.run.self({}, async (inner) => {
					await inner.slothlet.api.add("runInner", OTHER);
					view.tree.first.hns.x = 77;
					expect(view.tree.first.hns.x).toBe(77);
				});
				expect(view.tree.first.hns.x).toBe(77);
			});
			expect(api.tree.first.hns.x).toBe(5);
		}
	);

	it.each(CONFIGS)(
		"$mode/$runtime/$isolation: a nested run without a tree of its own writing through the view writes into the run's tree",
		async (cfg) => {
			api = await make(cfg, "mount");
			const node = api.tree.first.hns;
			await api.slothlet.context.run({}, async () => {
				node.x = 5;
			});
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				await view.slothlet.context.run.self({}, async () => {
					view.tree.first.hns.x = 77;
					expect(view.tree.first.hns.x).toBe(77);
				});
				expect(view.tree.first.hns.x).toBe(77);
			});
			expect(api.tree.first.hns.x).toBe(5);
		}
	);

	it.each(CONFIGS)(
		"$mode/$runtime/$isolation: a run with no tree of its own writing through the view from a nested run with one",
		async (cfg) => {
			api = await make(cfg, "mount");
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.context.run.self({}, async (inner) => {
					await inner.slothlet.api.add("runInner", OTHER);
					view.tree.first.hns.x = 77;
				});
				expect(view.tree.first.hns.x).toBe(77);
			});
			// The run has no tree of its own yet: under `"partial"` isolation the view is the shared `self`, and the
			// write reaches the instance, as before the tree; under `"full"` isolation the view is the run's own `self`,
			// and the write stays in the run, as full isolation keeps it.
			expect(api.tree.first.hns.x).toBe(cfg.isolation === "partial" ? 77 : 1);
		}
	);
});
