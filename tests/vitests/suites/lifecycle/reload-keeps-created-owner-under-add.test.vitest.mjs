/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-keeps-created-owner-under-add.test.vitest.mjs
 *	@Date: 2026-12-21T23:18:05-08:00 (1797923885)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T03:09:17-08:00 (1798024157)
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
 * The carry keeps to the paths the reload kept: a ghost entry a run view's write left on the instance leaves with
 * the replaced records, so the kept write of the member stands over a merge-replace add and its removal as the run
 * without the reload's does, and a lazy stand-in write of a symbol key records nothing, over a reload either (the
 * key is kept as it is, never a String(symbol) path). A created member's record is re-homed only when the member's
 * own node survives the removal: a host write under an add mounted under the base's tree — a primitive or an
 * object, one level down included — goes with the module when it is removed, and a later full reload brings no
 * orphan back. A base entry a write through `api` made inside a run is carried by a full reload, a host write
 * under a replace add keeps its owner over a reload and its listing over the add's removal (#2144), and a module
 * added while a full reload runs takes its created members with it.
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
 *
 * The fourth block pins who holds the node a created member is written into, from the ownership stack (#2014): an
 * add mounted at or above the member's node — still mounted, removed first, or an earlier one at the node itself —
 * leaves the member the module that held the node first, which a full reload carries, and a host write inside an
 * added module's subtree comes back under the module over a merge-replace add that took the member's slot. A
 * module's stand-in write into another module's subtree keeps the holder as its owner over a reload, a stand-in
 * host write made before an add at the same node keeps the holder it was made under, and a module removed while a
 * full reload runs takes its created members with it. A member a node's second add keeps moves to it when the
 * first add — the holder the write was made under — is removed, and the node's last holder's removal takes it.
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
		{ mode, runtime, attribution: null, name: `${mode} / ${runtime} / permissions none` },
		{ mode, runtime, attribution: "off", name: `${mode} / ${runtime} / permissions off` },
		{ mode, runtime, attribution: "disabled", name: `${mode} / ${runtime} / permissions disabled` },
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
 * The permission config a row's attribution asks for: none, the system off or disabled, or on under the attribution
 * named.
 * @param {string|null} attribution - The row's attribution.
 * @returns {object} The config to spread into the load options.
 */
function permissionsOf(attribution) {
	if (attribution === null) return {};
	if (attribution === "off" || attribution === "disabled") return { permissions: { mode: attribution } };
	return { permissions: { policy: "allow", caller: { attribution }, rules: [] } };
}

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
			...permissionsOf(config.attribution)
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

/** The api directory the rows' fixture builds under, removed with the shared test-tmp root when the suite is done. */
let rowRoot = null;

afterAll(() => {
	if (rowRoot !== null) rmSync(rowRoot, { recursive: true, force: true });
	rowRoot = null;
});

/**
 * The fixture the second, third and fourth blocks' rows load from, rebuilt fresh for every row: the rows delete a
 * file and change an export of it, and no row may meet what an earlier one left behind. It lives under the shared
 * test-tmp root, which the suite removes when it is done.
 * @returns {string} The api directory to load from.
 */
function buildRowFixture() {
	rowRoot ??= makeTestTmpDirSync("reload-created-owner-rows");
	const root = path.join(rowRoot, "rows");
	const api = path.join(root, "api");
	rmSync(root, { recursive: true, force: true });
	mkdirSync(path.join(api, "tree"), { recursive: true });
	mkdirSync(path.join(api, "m"), { recursive: true });
	mkdirSync(path.join(api, "n"), { recursive: true });
	mkdirSync(path.join(api, "nb"), { recursive: true });
	writeFileSync(
		path.join(api, "tree", "first.mjs"),
		'export const kind = "first";\nexport const deep = { d: { e: 1 } };\nexport function writeHns(v) {\n\tself.tree.first.hns = v;\n}\n'
	);
	writeFileSync(path.join(api, "tree", "old.mjs"), "export const o = 1;\nexport const keep = { k: 1 };\n");
	writeFileSync(path.join(api, "tree", "second.mjs"), "export const s = 1;\n");
	writeFileSync(path.join(api, "n", "n.mjs"), "export const n = { nn: 1 };\n");
	// The second add's module is a file of its own name in another folder, so a mount of the folder at `ext` puts it
	// at the same node the first add's module stands at, and the node is one both adds hold.
	writeFileSync(path.join(api, "nb", "n.mjs"), "export const nb = { bb: 2 };\n");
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
			...permissionsOf(config.attribution)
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
			...permissionsOf(config.attribution)
		});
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
			...permissionsOf(config.attribution)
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
			...permissionsOf(config.attribution)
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

	it("a ghost entry a run view's write left on the instance leaves with the replaced records", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.tree.first.kind;
			// A write through the run's own view stays in the run; the instance may hold an entry for it (next's own
			// shape), and the reload leaves none of it behind.
			await api.slothlet.context.run.self({}, async (view) => {
				view.tree.first.hw = { x: 1 };
			});
			await api.slothlet.reload();
			await api.slothlet.reload();
			expect(ownersOf(api, "tree.first.hw")).toEqual([]);
			let leaves = (await api.slothlet.api.leaves(".", { details: true })).map((leaf) => leaf.path.join("."));
			expect(leaves).not.toContain("tree.first.hw");
			// With the ghost gone, the kept write of the member stands over a merge-replace add and its removal, as
			// the run without the reload's does.
			api.tree.first.hw = 5;
			await api.slothlet.api.add("tree.first", { exports: { hw: 9 } }, { id: "G", collision: { mode: "merge-replace" } });
			await api.slothlet.api.remove("G");
			expect(api.tree.first.hw).toBe(5);
			// The control runs the same steps with no reload.
			await control.tree.first.kind;
			await control.slothlet.context.run.self({}, async (view) => {
				view.tree.first.hw = { x: 1 };
			});
			control.tree.first.hw = 5;
			await control.slothlet.api.add("tree.first", { exports: { hw: 9 } }, { id: "G", collision: { mode: "merge-replace" } });
			await control.slothlet.api.remove("G");
			expect(control.tree.first.hw).toBe(5);
			leaves = (await api.slothlet.api.leaves(".", { details: true })).map((leaf) => leaf.path.join("."));
			const controlLeaves = (await control.slothlet.api.leaves(".", { details: true })).map((leaf) => leaf.path.join("."));
			expect(leaves.filter((p) => p.includes("hw"))).toEqual(controlLeaves.filter((p) => p.includes("hw")));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a lazy stand-in write of a symbol key records nothing, over a reload either", async () => {
		const base = buildRowFixture();
		await load(base);
		const rv = Symbol("rv");
		// The node has not loaded yet, so the write is made through its stand-in.
		api.tree.first[rv] = { x: 1 };
		await api.tree.first.kind;
		expect(await api.tree.first[rv]).toEqual({ x: 1 });
		// A symbol-keyed member records nothing, as a write through the loaded node leaves none: the key is kept as
		// it is, never a String(symbol) path.
		expect(ownersOf(api, "tree.first.Symbol(rv)")).toEqual([]);
		let leaves = (await api.slothlet.api.leaves(".", { details: true })).map((leaf) => leaf.path.join("."));
		expect(leaves.filter((p) => p.includes("Symbol"))).toEqual([]);
		// The reload keeps neither the value nor any record of it, as the run without the reload's tree answers.
		await api.slothlet.reload();
		expect(await api.tree.first[rv]).toBeUndefined();
		expect(ownersOf(api, "tree.first.Symbol(rv)")).toEqual([]);
		leaves = (await api.slothlet.api.leaves(".", { details: true })).map((leaf) => leaf.path.join("."));
		expect(leaves.filter((p) => p.includes("Symbol"))).toEqual([]);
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
			...permissionsOf(config.attribution)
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
			...permissionsOf(config.attribution)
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
		if (config.attribution === "precise" || config.attribution === "fast") {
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

	it("a host write under an add mounted under the base's tree goes with the module when it is removed", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.slothlet.api.add("tree.extn", path.join(base, "n"), { id: "N" });
		api.tree.extn.n.hp = 5;
		await api.slothlet.api.remove("N");
		// The node the write landed in went with the module: nothing of the write is re-homed onto the base's tree,
		// whose own nodes survive the removal.
		expect(await api.tree.extn).toBeUndefined();
		expect(ownersOf(api, "tree.extn.n.hp")).toEqual([]);
		const fresh = await slothlet({ base, mode: config.mode, runtime: config.runtime, silent: true });
		try {
			expect(await leavesOf(api)).toEqual(await leavesOf(fresh));
		} finally {
			await fresh.slothlet.shutdown();
		}
	});

	it("an object a host write made under an add mounted under the base's tree leaves no orphan over a reload", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.slothlet.api.add("tree.extn", path.join(base, "n"), { id: "N" });
		api.tree.extn.n.ho = { a: 1 };
		await api.slothlet.api.remove("N");
		expect(await api.tree.extn).toBeUndefined();
		// A later full reload brings nothing of the removal back either.
		await api.slothlet.reload();
		expect(await api.tree.extn).toBeUndefined();
		const fresh = await slothlet({ base, mode: config.mode, runtime: config.runtime, silent: true });
		try {
			expect(await leavesOf(api)).toEqual(await leavesOf(fresh));
		} finally {
			await fresh.slothlet.shutdown();
		}
	});

	it("a host write one level under an add mounted under the base's tree goes with the module too", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.tree.first.kind;
		await api.slothlet.api.add("tree.first.sub", { exports: { q: 1 } }, { id: "S" });
		api.tree.first.sub.sp = 5;
		await api.slothlet.api.remove("S");
		expect(await api.tree.first.sub).toBeUndefined();
		expect(ownersOf(api, "tree.first.sub.sp")).toEqual([]);
	});
});

describe.each(configs)("who holds the node a created member is written into > $name", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the row fixture with the config's mode and runtime, the collision override the rows' adds need for
	 * their per-call modes, and the permission system on under the config's attribution where it is.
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
			...permissionsOf(config.attribution)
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
			...permissionsOf(config.attribution)
		});
	}

	it("an add mounted above the member leaves it the root module's, still mounted", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("tree", { exports: { extra: { e: 1 } } }, { id: "T", collision: { mode: "merge" } });
			await api.tree.first.kind;
			api.tree.first.hw = { x: 1 };
			await api.slothlet.api.add("tree.first", { exports: { hw: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await api.slothlet.reload();
			await api.slothlet.api.remove("G");
			expect(await api.tree.first.hw?.x).toBe(1);
			const reloadedOwners = ownersOf(api, "tree.first.hw");
			// The control runs the same steps with no reload.
			await control.slothlet.api.add("tree", { exports: { extra: { e: 1 } } }, { id: "T", collision: { mode: "merge" } });
			await control.tree.first.kind;
			control.tree.first.hw = { x: 1 };
			await control.slothlet.api.add("tree.first", { exports: { hw: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await control.slothlet.api.remove("G");
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.hw"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("an add mounted above the member leaves it the root module's, removed first", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("tree", { exports: { extra: { e: 1 } } }, { id: "T", collision: { mode: "merge" } });
			await api.slothlet.api.remove("T");
			await api.tree.first.kind;
			api.tree.first.hw = { x: 1 };
			await api.slothlet.api.add("tree.first", { exports: { hw: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await api.slothlet.reload();
			await api.slothlet.api.remove("G");
			expect(await api.tree.first.hw?.x).toBe(1);
			const reloadedOwners = ownersOf(api, "tree.first.hw");
			// The control runs the same steps with no reload.
			await control.slothlet.api.add("tree", { exports: { extra: { e: 1 } } }, { id: "T", collision: { mode: "merge" } });
			await control.slothlet.api.remove("T");
			await control.tree.first.kind;
			control.tree.first.hw = { x: 1 };
			await control.slothlet.api.add("tree.first", { exports: { hw: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await control.slothlet.api.remove("G");
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.hw"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("an earlier merge-replace add at the member's node leaves the member the root module's", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("tree.first", { exports: { other: 1 } }, { id: "F1", collision: { mode: "merge-replace" } });
			await api.tree.first.kind;
			api.tree.first.hw = { x: 1 };
			await api.slothlet.api.add("tree.first", { exports: { hw: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await api.slothlet.reload();
			await api.slothlet.api.remove("G");
			expect(await api.tree.first.hw?.x).toBe(1);
			const reloadedOwners = ownersOf(api, "tree.first.hw");
			// The control runs the same steps with no reload.
			await control.slothlet.api.add("tree.first", { exports: { other: 1 } }, { id: "F1", collision: { mode: "merge-replace" } });
			await control.tree.first.kind;
			control.tree.first.hw = { x: 1 };
			await control.slothlet.api.add("tree.first", { exports: { hw: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await control.slothlet.api.remove("G");
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.hw"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a host write inside an added module's subtree comes back under the module over a merge-replace add", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
			await api.ext.n.nn;
			api.ext.n.hp = { h: 1 };
			await api.slothlet.api.add("ext.n", { exports: { hp: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await api.slothlet.reload();
			await api.slothlet.api.remove("G");
			expect(await api.ext?.n?.hp).toEqual({ h: 1 });
			const reloadedOwners = ownersOf(api, "ext.n.hp");
			// The control runs the same steps with no reload.
			await control.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
			await control.ext.n.nn;
			control.ext.n.hp = { h: 1 };
			await control.slothlet.api.add("ext.n", { exports: { hp: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await control.slothlet.api.remove("G");
			expect(reloadedOwners).toEqual(ownersOf(control, "ext.n.hp"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a module's stand-in write into another module's subtree keeps the holder as its owner over a reload", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("ext", path.join(base, "m"), { id: "M" });
			if (config.attribution === "precise" || config.attribution === "fast") {
				// With the permission system on, the write is refused, as a write through the loaded node is: nothing
				// is recorded, and the reload carries no creation for it.
				let refused;
				try {
					await api.ext.m.writeFar({ q: 1 });
				} catch (error) {
					refused = error;
				}
				expect(refused).not.toBeUndefined();
				await api.slothlet.reload();
				expect(await api.tree?.second?.far).toBeUndefined();
				return;
			}
			await api.ext.m.writeFar({ q: 1 });
			await api.tree.second.s;
			await api.slothlet.reload();
			expect(await api.tree.second.far).toEqual({ q: 1 });
			const reloadedOwners = ownersOf(api, "tree.second.far");
			// The control runs the same steps with no reload.
			await control.slothlet.api.add("ext", path.join(base, "m"), { id: "M" });
			await control.ext.m.writeFar({ q: 1 });
			await control.tree.second.s;
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.second.far"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a host write into a node a merge add shares with the base stays when the add is removed", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("tree.first", { exports: { extra: { e: 1 } } }, { id: "T", collision: { mode: "merge" } });
			await api.tree.first.kind;
			api.tree.first.hw = { x: 1 };
			await api.slothlet.api.remove("T");
			await api.slothlet.reload();
			expect(await api.tree.first.hw?.x).toBe(1);
			const reloadedOwners = ownersOf(api, "tree.first.hw");
			// The control runs the same steps with no reload.
			await control.slothlet.api.add("tree.first", { exports: { extra: { e: 1 } } }, { id: "T", collision: { mode: "merge" } });
			await control.tree.first.kind;
			control.tree.first.hw = { x: 1 };
			await control.slothlet.api.remove("T");
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.hw"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a stand-in host write made before an add at the same node keeps the holder it was made under", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			// The node has not loaded yet, so the write is made through its stand-in, before any add stands at it.
			api.tree.first.hns = { x: 1 };
			await api.slothlet.api.add("tree.first", { exports: { other: { e: 1 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await api.slothlet.reload();
			await api.slothlet.api.remove("G");
			expect(await api.tree.first.hns?.x).toBe(1);
			const reloadedOwners = ownersOf(api, "tree.first.hns");
			// The control runs the same steps with no reload.
			control.tree.first.hns = { x: 1 };
			await control.slothlet.api.add("tree.first", { exports: { other: { e: 1 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await control.slothlet.api.remove("G");
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.hns"));
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a module removed while a full reload runs takes its created members with it", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
			await api.ext.n.nn;
			api.ext.n.hp = 5;
			const reloading = api.slothlet.reload();
			await api.slothlet.api.remove("N");
			await reloading;
			// The module gone, nothing it created is carried: its subtree is as a removal without the reload leaves it.
			expect(await api.ext).toBeUndefined();
			// The control runs the same steps with no reload.
			await control.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
			await control.ext.n.nn;
			control.ext.n.hp = 5;
			await control.slothlet.api.remove("N");
			expect(await control.ext).toBeUndefined();
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a member a node's next holder keeps moves to it when the holder it was made under is removed", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.slothlet.api.add("ext", path.join(base, "n"), { id: "A" });
			await api.ext.n.nn;
			await api.slothlet.api.add("ext", path.join(base, "nb"), { id: "B", collision: { mode: "merge" } });
			api.ext.n.hp = 5;
			// The member is the node holder's, which the first add — the node that existed first — was.
			const madeUnder = ownersOf(api, "ext.n.hp")[0];
			await api.slothlet.api.remove("A");
			// The node stays with B, and the member stays on it, as plain JavaScript keeps it: the object the write
			// landed on is still there. The first add's own member goes with the first add.
			expect(await api.ext?.n?.nn).toBeUndefined();
			expect(await api.ext?.n?.nb?.bb).toBe(2);
			expect(await api.ext?.n?.hp).toBe(5);
			const moved = ownersOf(api, "ext.n.hp");
			expect(moved).toHaveLength(1);
			expect(moved[0]).not.toBe(madeUnder);
			expect(moved[0]).toBe(ownersOf(api, "ext.n")[0]);
			// The node's last holder's removal takes the member with it.
			await api.slothlet.api.remove("B");
			expect(await api.ext).toBeUndefined();
			// The control answers the same while both adds stand: the member is the node holder's, which the first
			// add was.
			await control.slothlet.api.add("ext", path.join(base, "n"), { id: "A" });
			await control.ext.n.nn;
			await control.slothlet.api.add("ext", path.join(base, "nb"), { id: "B", collision: { mode: "merge" } });
			control.ext.n.hp = 5;
			expect(ownersOf(control, "ext.n.hp")).toEqual([ownersOf(control, "ext.n")[0]]);
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a base entry a write through api made inside a run is carried by a full reload", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.tree.first.kind;
			// The host's api inside a run reaches the instance: the first write is what gets the run a tree of its
			// own, the second is made in it, and both reach the instance and are kept after the run.
			await api.slothlet.context.run({}, async () => {
				api.tree.first.hw = { x: 1 };
				api.tree.first.hww = { y: 1 };
			});
			await api.slothlet.api.add("tree.first", { exports: { hw: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await api.slothlet.reload();
			await api.slothlet.api.remove("G");
			expect(await api.tree.first.hw).toEqual({ x: 1 });
			expect(await api.tree.first.hww).toEqual({ y: 1 });
			const reloadedOwners = ownersOf(api, "tree.first.hw");
			// The control runs the same steps with no reload.
			await control.tree.first.kind;
			await control.slothlet.context.run({}, async () => {
				control.tree.first.hw = { x: 1 };
				control.tree.first.hww = { y: 1 };
			});
			await control.slothlet.api.add("tree.first", { exports: { hw: { z: 9 } } }, { id: "G", collision: { mode: "merge-replace" } });
			await control.slothlet.api.remove("G");
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.hw"));
			const leaves = (await api.slothlet.api.leaves(".", { details: true })).map((leaf) => leaf.path.join("."));
			expect(leaves).toContain("tree.first.hw");
			expect(leaves).toContain("tree.first.hww");
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a host write under a replace add keeps its owner over a reload and its listing over the add's removal", async () => {
		const base = buildRowFixture();
		const control = await loadControl(base);
		try {
			await load(base);
			await api.tree.first.kind;
			await api.slothlet.api.add("tree.first", { exports: { r: 1 } }, { id: "RM", collision: { mode: "replace" } });
			api.tree.first.hw = { x: 1 };
			await api.slothlet.reload();
			// The reload leaves the owner the run without the reload's answers: the write landed in the module the
			// replace put at the node.
			const reloadedOwners = ownersOf(api, "tree.first.hw");
			await control.tree.first.kind;
			await control.slothlet.api.add("tree.first", { exports: { r: 1 } }, { id: "RM", collision: { mode: "replace" } });
			control.tree.first.hw = { x: 1 };
			expect(reloadedOwners).toEqual(ownersOf(control, "tree.first.hw"));
			// Removing the add puts the node back, and the member stands on it, listed as it is without the reload.
			await api.slothlet.api.remove("RM");
			await control.slothlet.api.remove("RM");
			expect(ownersOf(api, "tree.first.hw")).toEqual(ownersOf(control, "tree.first.hw"));
			const leaves = (await api.slothlet.api.leaves(".", { details: true })).map((leaf) => leaf.path.join("."));
			expect(leaves).toContain("tree.first.hw");
			expect(leaves).toContain("tree.first.hw.x");
		} finally {
			await control.slothlet.shutdown();
		}
	});

	it("a module added while a full reload runs takes its created members with it", async () => {
		const base = buildRowFixture();
		await load(base);
		await api.tree.first.kind;
		const reloading = api.slothlet.reload();
		// The add is not part of the history the reload read, so the module is not on the fresh tree: nothing it
		// created there is carried onto it.
		await api.slothlet.api.add("ext", path.join(base, "n"), { id: "N" });
		api.ext.n.hp = 5;
		await reloading;
		expect(await api.ext).toBeUndefined();
		expect(ownersOf(api, "ext.n.hp")).toEqual([]);
	});
});
