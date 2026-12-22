/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-keeps-created-owner-under-add.test.vitest.mjs
 *	@Date: 2026-12-21T23:18:05-08:00 (1797923885)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T09:20:56-08:00 (1797960056)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a full reload keeps of the members a host or a module created at runtime when a merge-replace
 * add has since taken the member's slot over (#2014): the created member's ownership entry carries across the
 * reload below the module that took the slot, so removing the module puts the created member back, and it stays
 * back through a path reload and a second full reload. Only a write made at runtime carries: a file's own members
 * — a deleted file's, an export a changed file dropped — come back from no record, so the carry reads the write's
 * own mark (`created`) alone. A remove the history holds from before the write that re-created the member keeps
 * the carried record below the module that took the slot, so the stack and the owner a reload leaves are the ones
 * the run without the reload left.
 *
 * @description
 * The host writes a member no module exports, a merge-replace add takes the slot it stands in, and a full reload
 * rebuilds the tree. The reload keeps the add — its history replays — but the created member's entry used to be
 * dropped with the replaced tree's records, so removing the module left the slot empty. The add takes the slot one
 * level below its mount, as the issue's add does, or at the member's own path, and the write that created the
 * member is the host's or a module's. Every row runs the eager / lazy modes against the async / live runtimes,
 * with the permission system off and on under both caller attributions.
 *
 * The second block pins what the carry must not do: a file deleted or an export dropped before the reload must
 * come back from nothing (its members' load-time records stay out of the carry), a remove replayed from before
 * the write that re-created the member must leave the stack in the order the run without the reload left, and a
 * kept write stands over a file that changed the same member after the add took the slot. Those rows build their
 * own fixture under the shared test-tmp root, since they change the files the instance loads from.
 *
 * The third block pins where a write records a creation at all: a host write inside an added module's subtree
 * stands in that module's own standing, so it is the node's adoption that decides and the module's removal takes
 * the member with it — a merge-replace add over the member and its removal included, and a full reload leaves the
 * module the owner the run without the reload left. A module's write through a stand-in into another module's
 * subtree records nothing there, so removing the module keeps the data, as a write through the loaded node does.
 * A replayed removal runs none of the host's lifecycle listeners, so no code of a caller runs inside the window
 * the replay guard stays open for.
 *
 * Fixture: `api_tests/api_test_2014_full_reload_host_entry`, whose `tree/first` module does not export `hns`, so a
 * write of it at runtime is a created member, and whose `writeHns` makes the same write from the module.
 * @module tests/vitests/suites/lifecycle/reload-keeps-created-owner-under-add
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_2014_full_reload_host_entry/api");

const OBJECT_F = { z: 9 };
const FUNCTION_F = function moduleF() {};

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [
		{ mode, runtime, attribution: null, name: `${mode} / ${runtime} / permissions off` },
		...["precise", "fast"].map((attribution) => ({ mode, runtime, attribution, name: `${mode} / ${runtime} / ${attribution}` }))
	])
);

/**
 * The modules standing in a member's ownership stack, in the order the stack holds them.
 * @param {object} instance - The api.
 * @param {string} apiPath - The path to read.
 * @returns {string[]} The module ids.
 */
const ownersOf = (instance, apiPath) => [...(instance.slothlet.owner.get(apiPath) ?? [])];

/**
 * Every leaf the base module owns, as a dotted path, whatever kind each is: what the tree answers is what a fresh
 * load of the same files answers, so a member nothing holds any more is one no listing shows.
 * @param {object} instance - The api.
 * @returns {Promise<string[]>} The leaf paths.
 */
const leavesOf = async (instance) => (await instance.slothlet.api.leaves(".", { details: true })).map((leaf) => leaf.path.join("."));

describe.each(configs)("a full reload keeps a created member's entry under the add that took its slot > $name", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the fixture with the config's mode and runtime, the collision override the rows' adds need for their
	 * per-call merge-replace mode, and the permission system on under the config's attribution where it is.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			api: { collision: { override: true } },
			...(config.attribution ? { permissions: { policy: "allow", caller: { attribution: config.attribution }, rules: [] } } : {})
		});
		return api;
	}

	/**
	 * Mount a module under merge-replace, as the issue's add does, whose export takes the slot the host or the module
	 * wrote: one level below the mount, or at the mount itself when the mount is the written member's own path.
	 * @param {string} at - The path to mount at.
	 * @param {string} key - The export's key, the slot it takes.
	 * @param {*} f - The export.
	 * @returns {Promise<void>}
	 */
	async function mountF(at, key, f) {
		await api.slothlet.api.add(at, { exports: { [key]: f } }, { id: "F", collision: { mode: "merge-replace" } });
	}

	it("the host write comes back when the add that took its slot is removed after a full reload", async () => {
		await load();
		api.tree.first.hns = { x: 1 };
		await mountF("tree.first", "hns", OBJECT_F);
		expect(api.tree.first.hns?.z).toBe(9);
		await api.slothlet.reload();
		expect(api.tree.first.hns?.z).toBe(9);
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
	});

	it("the same holds with a function as the add's export", async () => {
		await load();
		api.tree.first.hns = { x: 1 };
		await mountF("tree.first", "hns", FUNCTION_F);
		expect(typeof api.tree.first.hns).toBe("function");
		await api.slothlet.reload();
		expect(typeof api.tree.first.hns).toBe("function");
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
	});

	it("an add mounted at the host write's own path gives the slot back on removal after a full reload", async () => {
		await load();
		api.tree.first.hns = { x: 1 };
		await mountF("tree.first.hns", "y", OBJECT_F);
		expect(api.tree.first.hns?.y?.z).toBe(9);
		await api.slothlet.reload();
		expect(api.tree.first.hns?.y?.z).toBe(9);
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
	});

	it("an add mounted at the host write's own path gives the slot back with a function as its export", async () => {
		await load();
		api.tree.first.hns = { x: 1 };
		await mountF("tree.first.hns", "y", FUNCTION_F);
		expect(typeof api.tree.first.hns?.y).toBe("function");
		await api.slothlet.reload();
		expect(typeof api.tree.first.hns?.y).toBe("function");
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
	});

	it("a module's write comes back the same way the host's does", async () => {
		await load();
		await api.tree.first.writeHns({ x: 1 });
		await mountF("tree.first", "hns", OBJECT_F);
		expect(api.tree.first.hns?.z).toBe(9);
		await api.slothlet.reload();
		expect(api.tree.first.hns?.z).toBe(9);
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
	});

	it("a module's write comes back when the add is mounted at the written member's own path", async () => {
		await load();
		await api.tree.first.writeHns({ x: 1 });
		await mountF("tree.first.hns", "y", FUNCTION_F);
		expect(typeof api.tree.first.hns?.y).toBe("function");
		await api.slothlet.reload();
		expect(typeof api.tree.first.hns?.y).toBe("function");
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
	});

	it("a second full reload keeps the entry the first one carried", async () => {
		await load();
		api.tree.first.hns = { x: 1 };
		await mountF("tree.first", "hns", OBJECT_F);
		await api.slothlet.reload();
		await api.slothlet.reload();
		expect(api.tree.first.hns?.z).toBe(9);
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
	});

	it("a path reload between the full reload and the removal keeps the entry", async () => {
		await load();
		api.tree.first.hns = { x: 1 };
		await mountF("tree.first", "hns", OBJECT_F);
		await api.slothlet.reload();
		await api.slothlet.api.reload("tree.first");
		expect(api.tree.first.hns?.z).toBe(9);
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
	});

	it("the restored member stands through a path reload of its mount", async () => {
		await load();
		api.tree.first.hns = { x: 1 };
		await mountF("tree.first", "hns", OBJECT_F);
		await api.slothlet.reload();
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns?.x).toBe(1);
		await api.slothlet.api.reload("tree.first");
		// Lazy: the path reload leaves the mount an unloaded node again, so the read awaits the load.
		expect(await api.tree.first.hns?.x).toBe(1);
	});
});

/**
 * The fixture the second and third blocks' rows load from, rebuilt fresh for every row: the rows delete a file and
 * change an export of it, and no row may meet what an earlier one left behind. It lives under the shared test-tmp
 * root, which the suite removes when it is done.
 * @returns {string} The api directory to load from.
 */
let rowRoot = null;

afterAll(() => {
	if (rowRoot !== null) rmSync(rowRoot, { recursive: true, force: true });
	rowRoot = null;
});

function buildRowFixture() {
	rowRoot ??= makeTestTmpDirSync("reload-created-owner-rows");
	const root = path.join(rowRoot, "rows");
	const api = path.join(root, "api");
	rmSync(root, { recursive: true, force: true });
	mkdirSync(path.join(api, "tree"), { recursive: true });
	mkdirSync(path.join(api, "m"), { recursive: true });
	mkdirSync(path.join(api, "n"), { recursive: true });
	writeFileSync(
		path.join(api, "tree", "first.mjs"),
		'export const kind = "first";\nexport const deep = { d: { e: 1 } };\nexport function writeHns(v) {\n\tself.tree.first.hns = v;\n}\n'
	);
	writeFileSync(path.join(api, "tree", "old.mjs"), "export const o = 1;\nexport const keep = { k: 1 };\n");
	writeFileSync(path.join(api, "tree", "second.mjs"), "export const s = 1;\n");
	writeFileSync(path.join(api, "n", "n.mjs"), "export const n = { nn: 1 };\n");
	// Module `m` is `m`'s own file (self-named), so a mount of the folder at `tree.first` puts the module there;
	// an added module imports `self` from the runtime, as one the build loads has it injected.
	writeFileSync(
		path.join(api, "m", "m.mjs"),
		'import { self } from "@cldmv/slothlet/runtime";\n\nexport function writeUnder(v) {\n\tself.tree.first.under = v;\n}\n\nexport function writeFar(v) {\n\tself.tree.second.far = v;\n}\n'
	);
	return api;
}

describe.each(configs)("what a full reload carries of a member a write created > $name", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the row fixture with the config's mode and runtime, the collision override the rows' adds need for
	 * their per-call merge-replace mode, and the permission system on under the config's attribution where it is.
	 * @param {string} base - The api directory to load from.
	 * @returns {Promise<object>} The api.
	 */
	async function load(base) {
		api = await slothlet({
			base,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			api: { collision: { override: true } },
			...(config.attribution ? { permissions: { policy: "allow", caller: { attribution: config.attribution }, rules: [] } } : {})
		});
		return api;
	}

	/**
	 * Mount a module under merge-replace, as the issue's add does.
	 * @param {string} at - The path to mount at.
	 * @param {string} key - The export's key, the slot it takes.
	 * @param {*} f - The export.
	 * @returns {Promise<void>}
	 */
	async function mount(at, id, key, f) {
		await api.slothlet.api.add(at, { exports: { [key]: f } }, { id, collision: { mode: "merge-replace" } });
	}

	it("a file deleted before the reload brings no member back, however the tree is churned after", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.tree.old.o;
		await api.tree.first.kind;
		rmSync(path.join(base, "tree", "old.mjs"));
		await api.slothlet.reload();
		expect(await api.tree.first.kind).toBe("first");
		// What a fresh load of the changed tree answers is the answer: the deleted file's members are in no listing.
		const fresh = await slothlet({ base, mode: config.mode, runtime: config.runtime, silent: true });
		try {
			expect(await leavesOf(api)).toEqual(await leavesOf(fresh));
			// A merge-replace add at the folder and its remove is the churn the carry must not undo the deletion with.
			await mount("tree", "T", "marker", { mark: 1 });
			expect(await api.tree.marker?.mark).toBe(1);
			await api.slothlet.api.remove("T");
			expect(await leavesOf(api)).toEqual(await leavesOf(fresh));
		} finally {
			await fresh.slothlet.shutdown();
		}
	});

	it("an export the file dropped before the reload comes back from no record", async () => {
		const base = buildRowFixture();
		await load(base);
		expect(await api.tree.first.kind).toBe("first");
		expect(await api.tree.first.deep?.d?.e).toBe(1);
		writeFileSync(
			path.join(base, "tree", "first.mjs"),
			'export const kind = "changed";\nexport function writeHns(v) {\n\tself.tree.first.hns = v;\n}\n'
		);
		await api.slothlet.reload();
		expect(await api.tree.first.kind).toBe("changed");
		expect(await api.tree.first.deep).toBeUndefined();
		const fresh = await slothlet({ base, mode: config.mode, runtime: config.runtime, silent: true });
		try {
			expect(await leavesOf(api)).toEqual(await leavesOf(fresh));
			await mount("tree", "T", "marker", { mark: 1 });
			await api.slothlet.api.remove("T");
			expect(await api.tree.first.kind).toBe("changed");
			expect(await api.tree.first.deep).toBeUndefined();
			expect(await leavesOf(api)).toEqual(await leavesOf(fresh));
		} finally {
			await fresh.slothlet.shutdown();
		}
	});

	it("a remove replayed from before the write leaves the carried record under the add that took the slot", async () => {
		const base = buildRowFixture();
		const control = await slothlet({
			base,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			api: { collision: { override: true } },
			...(config.attribution ? { permissions: { policy: "allow", caller: { attribution: config.attribution }, rules: [] } } : {})
		});
		try {
			await load(base);
			api.tree.first.hns = { x: 1 };
			await api.slothlet.api.remove("tree.first.hns");
			api.tree.first.hns = { x: 2 };
			await mount("tree.first", "F", "hns", OBJECT_F);
			await api.slothlet.reload();
			expect(api.tree.first.hns?.z).toBe(9);
			const reloadedOwners = ownersOf(api, "tree.first.hns");
			// The run without the reload, at the same point of its history, is what the stack must answer as.
			control.tree.first.hns = { x: 1 };
			await control.slothlet.api.remove("tree.first.hns");
			control.tree.first.hns = { x: 2 };
			await control.slothlet.api.add("tree.first", { exports: { hns: OBJECT_F } }, { id: "F", collision: { mode: "merge-replace" } });
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.hns"));
			await api.slothlet.api.remove("F");
			expect(api.tree.first.hns).toEqual({ x: 2 });
			await control.slothlet.api.remove("F");
			expect(ownersOf(api, "tree.first.hns")).toEqual(ownersOf(control, "tree.first.hns"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a remove replayed from before the write leaves the module that re-created the member the owner", async () => {
		const base = buildRowFixture();
		const control = await slothlet({
			base,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			api: { collision: { override: true } },
			...(config.attribution ? { permissions: { policy: "allow", caller: { attribution: config.attribution }, rules: [] } } : {})
		});
		try {
			await load(base);
			await api.slothlet.api.add("tree.first", path.join(base, "m"), { id: "M" });
			await api.slothlet.api.remove("M");
			await api.slothlet.api.add("tree.first", path.join(base, "m"), { id: "M" });
			await api.tree.first.m.writeUnder({ x: 1 });
			await mount("tree.first", "G", "under", { z: 9 });
			await api.slothlet.reload();
			expect(await api.tree.first.under?.z).toBe(9);
			const reloadedOwners = ownersOf(api, "tree.first.under");
			await control.slothlet.api.add("tree.first", path.join(base, "m"), { id: "M" });
			await control.slothlet.api.remove("M");
			await control.slothlet.api.add("tree.first", path.join(base, "m"), { id: "M" });
			await control.tree.first.m.writeUnder({ x: 1 });
			await control.slothlet.api.add("tree.first", { exports: { under: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.under"));
			await api.slothlet.api.remove("G");
			expect(await api.tree.first.under).toEqual({ x: 1 });
			await control.slothlet.api.remove("G");
			expect(ownersOf(api, "tree.first.under")).toEqual(ownersOf(control, "tree.first.under"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a kept write stands over a file that changed the member the add had taken", async () => {
		const base = buildRowFixture();
		await load(base);
		api.tree.first.hns = { x: 1 };
		await mount("tree.first", "F", "hns", OBJECT_F);
		expect(api.tree.first.hns?.z).toBe(9);
		writeFileSync(
			path.join(base, "tree", "first.mjs"),
			'export const kind = "first";\nexport const hns = { file: 2 };\nexport function writeHns(v) {\n\tself.tree.first.hns = v;\n}\n'
		);
		await api.slothlet.reload();
		expect(api.tree.first.hns?.z).toBe(9);
		await api.slothlet.api.remove("F");
		expect(api.tree.first.hns).toEqual({ x: 1 });
	});
});

describe.each(configs)("what a write records where a module's own subtree stands > $name", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the row fixture with the config's mode and runtime, the collision override the rows' adds need for
	 * their per-call merge-replace mode, and the permission system on under the config's attribution where it is.
	 * @param {string} base - The api directory to load from.
	 * @returns {Promise<object>} The api.
	 */
	async function load(base) {
		api = await slothlet({
			base,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			api: { collision: { override: true } },
			...(config.attribution ? { permissions: { policy: "allow", caller: { attribution: config.attribution }, rules: [] } } : {})
		});
		return api;
	}

	/**
	 * Load a control instance with the config's options, which runs the same steps with no reload.
	 * @param {string} base - The api directory to load from.
	 * @returns {Promise<object>} The control.
	 */
	async function loadControl(base) {
		return slothlet({
			base,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			api: { collision: { override: true } },
			...(config.attribution ? { permissions: { policy: "allow", caller: { attribution: config.attribution }, rules: [] } } : {})
		});
	}

	it("a host write inside an added module's subtree goes with the module when it is removed", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
		api.ext.n.hp = 5;
		api.ext.n.ho = { a: 1 };
		await api.slothlet.api.remove("N");
		expect(await api.ext).toBeUndefined();
		// Nothing of the write stays behind: no ghost node at ext, and nothing of it in the leaves.
		const fresh = await slothlet({ base, mode: config.mode, runtime: config.runtime, silent: true });
		try {
			expect(await leavesOf(api)).toEqual(await leavesOf(fresh));
		} finally {
			await fresh.slothlet.shutdown();
		}
		// A re-add brings the module's own members back alone.
		await api.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
		expect(await api.ext?.n?.nn).toBe(1);
		expect(await api.ext?.n?.hp).toBeUndefined();
		expect(await api.ext?.n?.ho).toBeUndefined();
	});

	it("a merge-replace add over the member, then removing it and the module, leaves nothing behind", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
		api.ext.n.hp = 5;
		api.ext.n.ho = { a: 1 };
		await api.slothlet.api.add("ext", { exports: { n: { z: 9 } } }, { id: "F", collision: { mode: "merge-replace" } });
		expect(await api.ext?.n?.z).toBe(9);
		await api.slothlet.api.remove("F");
		await api.slothlet.api.remove("N");
		expect(await api.ext).toBeUndefined();
		const fresh = await slothlet({ base, mode: config.mode, runtime: config.runtime, silent: true });
		try {
			expect(await leavesOf(api)).toEqual(await leavesOf(fresh));
		} finally {
			await fresh.slothlet.shutdown();
		}
		await api.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
		expect(await api.ext?.n?.nn).toBe(1);
		expect(await api.ext?.n?.hp).toBeUndefined();
		expect(await api.ext?.n?.ho).toBeUndefined();
	});

	it("a full reload leaves the member a host write made in a module's subtree under the module", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
			api.ext.n.hp = 5;
			await api.slothlet.reload();
			expect(await api.ext?.n?.hp).toBe(5);
			// The stack the reload leaves answers as the run without the reload's does at the same point.
			const reloadedOwners = ownersOf(api, "ext.n.hp");
			await control.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
			control.ext.n.hp = 5;
			expect(reloadedOwners).toEqual(ownersOf(control, "ext.n.hp"));
			await api.slothlet.api.remove("N");
			expect(await api.ext).toBeUndefined();
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a module's stand-in write into another module's subtree records nothing, so removing the module keeps the data", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.slothlet.api.add("ext", path.join(base, "m"), { id: "M" });
		if (config.attribution) {
			// With the permission system on, the write is refused, as a write through the loaded node is: the module may
			// write only under its own path. Nothing is recorded, and the removal takes nothing of the tree's.
			let refused;
			try {
				await api.ext.m.writeFar({ q: 1 });
			} catch (error) {
				refused = error;
			}
			expect(refused).not.toBeUndefined();
			expect(await api.tree?.second?.far).toBeUndefined();
			await api.slothlet.api.remove("M");
			expect(await api.tree?.second?.far).toBeUndefined();
			return;
		}
		await api.ext.m.writeFar({ q: 1 });
		expect(await api.tree?.second?.far).toEqual({ q: 1 });
		// A later write through the loaded node answers the same way, and the removal takes none of it.
		await api.tree?.second?.s;
		await api.ext.m.writeFar({ q: 2 });
		expect(await api.tree?.second?.far).toEqual({ q: 2 });
		await api.slothlet.api.remove("M");
		expect(await api.tree?.second?.far).toEqual({ q: 2 });
		expect(ownersOf(api, "tree.second.far")).not.toContain("M");
	});

	it("no host lifecycle listener runs while a replayed removal is in flight", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.slothlet.api.add("tree.first", path.join(base, "m"), { id: "M" });
		await api.slothlet.api.remove("M");
		const seen = [];
		api.slothlet.lifecycle.on("impl:removed", (payload) => seen.push(payload?.module ?? payload?.path?.join(".") ?? "removed"));
		// The reload replays the history's removal. The replayed removal runs none of the host's listeners, so no
		// code of a caller runs inside the window its guard stays open for (see OwnershipManager#beginReplayRemove):
		// nothing of a caller's can remove anything there, and a removal a timer makes lands outside the window.
		await api.slothlet.reload();
		expect(seen).toEqual([]);
	});
});
