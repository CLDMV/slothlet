/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-nested-tree-as-of-start.test.vitest.mjs
 *	@Date: 2026-12-11T02:28:21-08:00 (1796984901)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T18:09:14-08:00 (1797041354)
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
 * to an event before it opens the nested run. Both runs get a tree of their own with an `add()` (a run forks on its
 * first change to the tree, and a lazy node's load is not one). That copy is built as of the nested run's start, as its
 * reads are: a member the parent writes after the nested run opened — before its tree builds, or while the build is in
 * flight — does not reach it, and a member the parent adds then is not in it. The nested run's own write (kept in the
 * run, full isolation) is still in its tree, and once the nested run has a tree of its own the parent's writes do not
 * reach it at all. A run that never gets a tree of its own reads through the run it was opened in as of its start,
 * which already holds.
 *
 * Fixture (written at run time): `api/ahold/ahold.mjs` waits 40 ms before it loads, so the build of the nested run's
 * tree is in flight while it imports; `api/zdata/zdata.mjs` exports the object that is read and written; `extra/` and
 * `extra2/` are the modules the outer run and the nested run mount to get trees of their own.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-nested-tree-as-of-start");
const BASE = path.join(ROOT, "api");
const EXTRA = path.join(ROOT, "extra");
const EXTRA2 = path.join(ROOT, "extra2");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ahold"), { recursive: true });
	mkdirSync(path.join(BASE, "zdata"), { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	mkdirSync(EXTRA2, { recursive: true });
	writeFileSync(
		path.join(BASE, "ahold", "ahold.mjs"),
		["await new Promise((resolve) => setTimeout(resolve, 40));", "export const thing = 1;"].join("\n") + "\n"
	);
	writeFileSync(path.join(BASE, "zdata", "zdata.mjs"), ["export const obj = { x: 1 };"].join("\n") + "\n");
	writeFileSync(path.join(EXTRA, "greet.mjs"), ["export function hi() {", '\treturn "hi";', "}"].join("\n") + "\n");
	writeFileSync(path.join(EXTRA2, "wave.mjs"), ["export function hi() {", '\treturn "wave";', "}"].join("\n") + "\n");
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
			await view.slothlet.api.add("extra", EXTRA); // the outer run gets a tree of its own
			view.slothlet.event.on("tick", () => {}); // the outer run holds a fork of the handlers
			await view.zdata; // the node materialized on the outer run's tree, so its writes land on it
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await sleep(20);
				await nested.slothlet.api.add("extra2", EXTRA2); // the nested run's tree is built from the outer run's
				const data = await nested.zdata;
				return data.obj.x;
			});
			view.zdata.obj.x = 9; // after the nested run opened, before its tree builds
			expect(await inner).toBe(1);
			expect(view.zdata.obj.x).toBe(9); // the parent run reads its own write back
		});
	});

	it("a write the parent makes while the nested run's tree is being built does not reach it", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("extra", EXTRA);
			view.slothlet.event.on("tick", () => {});
			await view.zdata;
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await nested.slothlet.api.add("extra2", EXTRA2); // the build holds while ahold imports
				const data = await nested.zdata;
				return data.obj.x;
			});
			await sleep(15);
			view.zdata.obj.x = 9; // while the nested build is in flight
			expect(await inner).toBe(1);
			expect(view.zdata.obj.x).toBe(9);
		});
	});

	it("a member the parent adds while the nested run's tree is being built is not in it", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("extra", EXTRA);
			view.slothlet.event.on("tick", () => {});
			await view.zdata;
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await nested.slothlet.api.add("extra2", EXTRA2);
				const data = await nested.zdata;
				return [data.obj.x, "late" in data];
			});
			await sleep(15);
			view.zdata.obj.x = 9;
			view.zdata.late = 3;
			expect(await inner).toEqual([1, false]);
			expect(view.zdata.late).toBe(3);
		});
	});

	it("without a parent write the nested run reads the value as it was", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("extra", EXTRA);
			view.slothlet.event.on("tick", () => {});
			await view.zdata;
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await nested.slothlet.api.add("extra2", EXTRA2);
				const data = await nested.zdata;
				return data.obj.x;
			});
			expect(await inner).toBe(1);
		});
	});

	it("the nested run's own write survives the copy", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("extra", EXTRA);
			view.slothlet.event.on("tick", () => {});
			await view.zdata;
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				nested.zdata.obj.y = 5; // the nested run's own write, kept in the run
				await nested.slothlet.api.add("extra2", EXTRA2);
				const data = await nested.zdata;
				return [data.obj.x, data.obj.y];
			});
			expect(await inner).toEqual([1, 5]);
		});
	});

	it("what the host changed through api in the nested run before its tree built is in it", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("extra", EXTRA);
			view.slothlet.event.on("tick", () => {});
			await view.zdata;
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await api.zdata;
				delete api.zdata.obj; // the host's own changes in the nested run, before it has a tree of its own
				api.zdata.made = 4;
				api.topMade = 6;
				await nested.slothlet.api.add("extra2", EXTRA2);
				return ["obj" in api.zdata, api.zdata.made, api.topMade];
			});
			expect(await inner).toEqual([false, 4, 6]);
		});
	});

	it("once the nested run has a tree of its own the parent's writes do not reach it", async () => {
		await load();
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("extra", EXTRA);
			view.slothlet.event.on("tick", () => {});
			await view.zdata;
			const built = gate();
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await nested.slothlet.api.add("extra2", EXTRA2);
				const data = await nested.zdata;
				const before = [data.obj.x, "late" in data];
				built.open();
				await sleep(20);
				return [...before, data.obj.x, "late" in data];
			});
			await built.wait;
			view.zdata.late = 3; // a node-level write after the nested tree built, while the nested run is still open
			expect(view.zdata.late).toBe(3);
			expect(await inner).toEqual([1, false, 1, false]);
		});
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
			await view.slothlet.api.add("extra", EXTRA); // the outer run gets a tree of its own
			await view.zdata;
			const inner = api.slothlet.context.run.self({}, async (nested) => {
				await sleep(15); // the nested run mounts nothing, so it never gets a tree of its own
				const data = await nested.zdata;
				return data.obj.x;
			});
			view.zdata.obj.x = 9;
			expect(await inner).toBe(1);
		});
	});
});
