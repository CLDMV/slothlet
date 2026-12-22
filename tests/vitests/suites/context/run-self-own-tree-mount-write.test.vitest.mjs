/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-self-own-tree-mount-write.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T12:22:31-08:00 (1797970951)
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
 * The copy's node takes the members the instance's node reports as its own, so what the add's value holds — a member
 * of the function's own, an object a named export puts there — is the copy's to write as well, at the mount under
 * every collision mode. Reads of members the add added, replaced or removed answer as the instance's, a run opened in
 * the run writes there as the run does, and a reload inside the run, an instance reload and an instance add while the
 * run is open leave the run's writes in the run.
 *
 * Fixture (written at run time): `api/tree/first/a.mjs` builds `api.tree.first`; `other/leaf.mjs` is the folder a run
 * adds to get a tree of its own.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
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

const COLLISIONS = ["merge", "replace", "merge-replace"];

/**
 * Build the instance the shape's rows run on: the host writes an object onto `tree.first.hns`, and the add takes the
 * slot where the shape says, with the row's collision mode.
 * @param {{mode: string, runtime: string, permissions: string, isolation: string}} cfg - The row's config.
 * @param {"mount"|"down"|"object"} shape - Where the add mounts and what it brings.
 * @param {string} [collision="merge-replace"] - The collision mode the add mounts with.
 * @returns {Promise<object>} The instance, with the add mounted.
 */
async function make(cfg, shape, collision = "merge-replace") {
	const api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {}),
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1 };
	if (shape === "mount") await api.slothlet.api.add("tree.first.hns", { default: fn() }, { id: "F", collision: { mode: collision } });
	else if (shape === "down")
		await api.slothlet.api.add("tree.first", { exports: { hns: fn() } }, { id: "F", collision: { mode: collision } });
	else await api.slothlet.api.add("tree.first.hns", { default: { y: 2 } }, { id: "F", collision: { mode: collision } });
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

/**
 * Build the instance the member rows run on: the host writes an object onto `tree.first.hns`, and the add takes the
 * slot with the row's collision mode, its function holding a member of its own and bringing an object and members of
 * its own beside it.
 * @param {{mode: string, runtime: string, permissions: string, isolation: string}} cfg - The row's config.
 * @param {string} collision - The collision mode the add mounts with.
 * @returns {Promise<object>} The instance, with the add mounted.
 */
async function makeMember(cfg, collision) {
	const api = await slothlet({
		base: BASE,
		mode: cfg.mode,
		runtime: cfg.runtime,
		silent: true,
		scope: { isolation: cfg.isolation },
		...(PERMISSIONS[cfg.permissions] ? { permissions: PERMISSIONS[cfg.permissions] } : {}),
		api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
	});
	await api.tree.first;
	api.tree.first.hns = { x: 1, dup: 1 };
	const held = fn();
	held.own = 1;
	await api.slothlet.api.add(
		"tree.first.hns",
		{ default: held, cfg: { a: 1 }, extra: 2, dup: 2 },
		{ id: "F2", collision: { mode: collision } }
	);
	return api;
}

let api;

afterEach(async () => {
	await api?.slothlet.shutdown();
	api = null;
});

for (const shape of ["mount", "down", "object"]) {
	describe(`a run's own tree holds the merge-replace mount with write state of its own (${shape})`, () => {
		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: a write through the view stays in the run, and the run reads it inside",
			async (cfg) => {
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
				// Once the run has a tree of its own, its change lands in the run's tree under full isolation. Under
				// partial isolation the view is the shared `self`, so a change the run's tree's node takes reaches the
				// instance as well — but at the mount the member is the copy's layer's own, which takes the write
				// before any route to the instance, so the instance is unchanged there under either isolation.
				expect(api.tree.first.hns.x).toBe(shape === "mount" || cfg.isolation === "full" ? 5 : 9);
			}
		);

		it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation: a definition through the view stays in the run", async (cfg) => {
			api = await make(cfg, shape);
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				Object.defineProperty(view.tree.first.hns, "made", { value: 7, writable: true, enumerable: true, configurable: true });
				expect(view.tree.first.hns.made).toBe(7);
			});
			expect(api.tree.first.hns.made).toBe(shape === "mount" || cfg.isolation === "full" ? undefined : 7);
		});

		it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation: a deletion through the view stays in the run", async (cfg) => {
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
			expect(api.tree.first.hns.x).toBe(shape === "mount" || cfg.isolation === "full" ? 5 : undefined);
		});
	});
}

for (const collision of COLLISIONS) {
	describe(`a member the add's value holds is the run's copy's to write (${collision})`, () => {
		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: a write, a definition and a deletion of what the add's function holds stay in the run",
			async (cfg) => {
				api = await makeMember(cfg, collision);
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

		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: a write, a definition and a deletion of what the add's object member holds stay in the run",
			async (cfg) => {
				api = await makeMember(cfg, collision);
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("runOwn", OTHER);
					view.tree.first.hns.cfg.a = 9;
					expect(view.tree.first.hns.cfg.a).toBe(9);
					Object.defineProperty(view.tree.first.hns.cfg, "a", { value: 8, writable: true, enumerable: true, configurable: true });
					expect(view.tree.first.hns.cfg.a).toBe(8);
					delete view.tree.first.hns.cfg.a;
					expect(view.tree.first.hns.cfg.a).toBeUndefined();
				});
				expect(api.tree.first.hns.cfg.a).toBe(1);
			}
		);

		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: reads of members the add added, replaced and removed answer as the instance's",
			async (cfg) => {
				api = await makeMember(cfg, collision);
				const before = { extra: api.tree.first.hns.extra, dup: api.tree.first.hns.dup, x: api.tree.first.hns.x };
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("runOwn", OTHER);
					expect(view.tree.first.hns.extra).toBe(before.extra);
					expect(view.tree.first.hns.dup).toBe(before.dup);
					expect(view.tree.first.hns.x).toBe(before.x);
					// A write to a member the add added is the run's copy's too.
					view.tree.first.hns.extra = 9;
					expect(view.tree.first.hns.extra).toBe(9);
				});
				expect(api.tree.first.hns.extra).toBe(before.extra);
			}
		);

		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: a run opened in the run writes what the add's value holds as the run does",
			async (cfg) => {
				api = await makeMember(cfg, collision);
				await api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("runOwn", OTHER);
					await api.slothlet.context.run.self({}, async (inner) => {
						inner.tree.first.hns.own = 9;
						inner.tree.first.hns.cfg.a = 9;
						expect(inner.tree.first.hns.own).toBe(9);
						expect(inner.tree.first.hns.cfg.a).toBe(9);
					});
					// Under full isolation the inner run writes the tree it reads, the outer's, and reads the write
					// back; under partial isolation its view is the shared `self`, so the write reaches the instance
					// and the outer run reads what it held before.
					expect(view.tree.first.hns.own).toBe(cfg.isolation === "full" ? 9 : 1);
					expect(view.tree.first.hns.cfg.a).toBe(cfg.isolation === "full" ? 9 : 1);
				});
				expect(api.tree.first.hns.own).toBe(cfg.isolation === "full" ? 1 : 9);
				expect(api.tree.first.hns.cfg.a).toBe(cfg.isolation === "full" ? 1 : 9);
			}
		);

		it.each(CONFIGS)("$mode/$runtime/$permissions/$isolation: a reload inside the run keeps the run's writes in the run", async (cfg) => {
			api = await makeMember(cfg, collision);
			await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("runOwn", OTHER);
				view.tree.first.hns.own = 9;
				await view.slothlet.reload();
				expect(view.tree.first.hns.own).toBe(9);
			});
			expect(api.tree.first.hns.own).toBe(1);
		});

		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: an instance reload while the run is open leaves the run's writes in the run",
			async (cfg) => {
				api = await makeMember(cfg, collision);
				let open;
				const opened = new Promise((resolve) => (open = resolve));
				let go;
				const gate = new Promise((resolve) => (go = resolve));
				const run = api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("runOwn", OTHER);
					open();
					await gate;
					view.tree.first.hns.own = 9;
					expect(view.tree.first.hns.own).toBe(9);
				});
				await opened;
				await api.slothlet.reload();
				go();
				await run;
				expect(api.tree.first.hns.own).toBe(1);
			}
		);

		it.each(CONFIGS)(
			"$mode/$runtime/$permissions/$isolation: an instance add while the run is open leaves the run's writes in the run",
			async (cfg) => {
				api = await makeMember(cfg, collision);
				let open;
				const opened = new Promise((resolve) => (open = resolve));
				let go;
				const gate = new Promise((resolve) => (go = resolve));
				const run = api.slothlet.context.run.self({}, async (view) => {
					await view.slothlet.api.add("runOwn", OTHER);
					open();
					await gate;
					view.tree.first.hns.own = 9;
					expect(view.tree.first.hns.own).toBe(9);
				});
				await opened;
				await api.slothlet.api.add("during", { default: { late: 1 } }, { id: "L" });
				go();
				await run;
				expect(api.tree.first.hns.own).toBe(1);
				expect(api.during.late).toBe(1);
			}
		);
	});
}
