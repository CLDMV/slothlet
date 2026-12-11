/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-nested-tree-as-of-start.test.vitest.mjs
 *	@Date: 2026-12-11T02:28:21-08:00 (1796984901)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T02:28:21-08:00 (1796984901)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A nested run's tree is built as of the nested run's start (#1281): a write the parent run makes while
 * the nested run's tree is being built is not copied into it.
 *
 * @description
 * The tree a nested run gets is a copy of the tree the run it was opened in owns — the copy a run opened in a run that
 * holds a fork of the handlers starts from (see `Slothlet#[INHERIT_COPY]`), which is why the outer run here subscribes
 * to an event before it opens the nested run. That copy is built as of the nested run's start, as its reads are: a
 * member the parent writes after the nested run opened — before its tree builds, or while the build is in flight — does
 * not reach it, and a member the parent adds then is not in it. The nested run's own write (kept in the run, full
 * isolation) is still in its tree, and once the nested run has a tree of its own the parent's writes do not reach it at
 * all. A run that never gets a tree of its own (eager mode, nothing mounted) reads through the run it was opened in as
 * of its start, which already holds.
 *
 * Fixture (written at run time): `api/ahold/ahold.mjs` waits 40 ms before it loads, so the build of the nested run's
 * tree is in flight while it imports; `api/zdata/zdata.mjs` exports the object that is read and written; `api/lazy2/lazy2.mjs`
 * is the module whose read gives a run its tree (the outer run first, so it owns the tree the nested run copies).
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-nested-tree-as-of-start");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ahold"), { recursive: true });
	mkdirSync(path.join(BASE, "zdata"), { recursive: true });
	mkdirSync(path.join(BASE, "lazy2"), { recursive: true });
	writeFileSync(
		path.join(BASE, "ahold", "ahold.mjs"),
		["await new Promise((resolve) => setTimeout(resolve, 40));", "export const thing = 1;"].join("\n") + "\n"
	);
	writeFileSync(path.join(BASE, "zdata", "zdata.mjs"), ["export const obj = { x: 1 };"].join("\n") + "\n");
	writeFileSync(path.join(BASE, "lazy2", "lazy2.mjs"), ["export const thing = 1;"].join("\n") + "\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A gate the test opens.
 * @returns {{wait: Promise<void>, open: function(): void}} The gate.
 */
const gate = () => {
	let open;
	const wait = new Promise((resolve) => {
		open = resolve;
	});
	return { wait, open };
};

describe.each([
	{ mode: "lazy", runtime: "async", permissions: "off" },
	{ mode: "lazy", runtime: "async", permissions: "on" },
	{ mode: "lazy", runtime: "live", permissions: "off" },
	{ mode: "lazy", runtime: "live", permissions: "on" }
])("a nested run's tree is built as of its start — $mode / $runtime / permissions $permissions", ({ mode, runtime, permissions }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture, nothing read yet (lazy mode loads nothing until it is read).
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			...(permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
		});
		return api;
	}

	it("a write the parent makes before the nested run's tree builds does not reach it", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.lazy2.thing; // the outer run gets a tree of its own
			view.slothlet.event.on("tick", () => {}); // the outer run holds a fork of the handlers
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await sleep(20);
				await nested.lazy2.thing; // the nested run's tree is built from the outer run's
				const data = await nested.zdata;
				return data.obj.x;
			});
			view.zdata.obj.x = 9; // after the nested run opened, before its tree builds
			expect(await inner).toBe(1);
		});
		expect(api.zdata.obj.x).toBe(1); // the parent run's write stays in the parent run
	});

	it("a write the parent makes while the nested run's tree is being built does not reach it", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.lazy2.thing;
			view.slothlet.event.on("tick", () => {});
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await nested.lazy2.thing; // the build holds while ahold imports
				const data = await nested.zdata;
				return data.obj.x;
			});
			await sleep(15);
			view.zdata.obj.x = 9; // while the nested build is in flight
			expect(await inner).toBe(1);
		});
		expect(api.zdata.obj.x).toBe(1); // the parent run's write stays in the parent run
	});

	it("a member the parent adds while the nested run's tree is being built is not in it", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.lazy2.thing;
			view.slothlet.event.on("tick", () => {});
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await nested.lazy2.thing;
				const data = await nested.zdata;
				return [data.obj.x, "added" in data.obj];
			});
			await sleep(15);
			view.zdata.obj.x = 9;
			view.zdata.obj.added = 7;
			expect(await inner).toEqual([1, false]);
		});
		expect(api.zdata.obj.added).toBe(undefined);
	});

	it("without a parent write the nested run reads the value as it was", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.lazy2.thing;
			view.slothlet.event.on("tick", () => {});
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await nested.lazy2.thing;
				const data = await nested.zdata;
				return data.obj.x;
			});
			expect(await inner).toBe(1);
		});
	});

	it("the nested run's own write survives the copy", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.lazy2.thing;
			view.slothlet.event.on("tick", () => {});
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				nested.zdata.obj.y = 5; // the nested run's own write, kept in the run
				await nested.lazy2.thing;
				const data = await nested.zdata;
				return [data.obj.x, data.obj.y];
			});
			await sleep(15);
			view.zdata.obj.x = 9;
			expect(await inner).toEqual([1, 5]);
		});
		expect(api.zdata.obj.x).toBe(1); // the parent run's write stays in the parent run
		expect(api.zdata.obj.y).toBe(undefined);
	});

	it("once the nested run has a tree of its own the parent's writes do not reach it", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.lazy2.thing;
			view.slothlet.event.on("tick", () => {});
			const built = gate();
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await nested.lazy2.thing;
				const data = await nested.zdata;
				const before = data.obj.x;
				built.open();
				await sleep(20);
				return [before, data.obj.x];
			});
			await built.wait;
			view.zdata.obj.x = 9; // after the nested tree built, while the nested run is still open
			expect(await inner).toEqual([1, 1]);
		});
		expect(api.zdata.obj.x).toBe(1); // the parent run's write stays in the parent run
	});
});

describe("a nested run that never gets a tree of its own reads as of its start — eager control", () => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("a parent write after the nested run opened reads as of the nested run's start", async () => {
		api = await slothlet({ base: BASE, mode: "eager", runtime: "async", silent: true });
		await api.slothlet.context.run.self({}, async (view) => {
			await view.lazy2.thing;
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await sleep(15);
				const data = await nested.zdata;
				return data.obj.x;
			});
			view.zdata.obj.x = 9;
			expect(await inner).toBe(1);
		});
		expect(api.zdata.obj.x).toBe(1); // the parent run's write stays in the parent run
	});
});
