/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/api-add-record.test.vitest.mjs
 *	@Date: 2026-12-20T14:00:00-08:00 (1797804000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T14:00:00-08:00 (1797804000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the record holds for each add: the layer of every kind of member, the place and mode an add keeps when
 * it is abandoned, the writes a lazy node queues, and the writes a full reload carries.
 * @module tests/vitests/suites/ownership/api-add-record.test.vitest
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { OwnershipManager } from "#handlers/ownership";
import { decide, foldLayers } from "#helpers/api-layers";
import { SlothletError, SlothletWarning } from "@cldmv/slothlet/errors";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const FIXTURES = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_force_overwrite_ownership");
const BASE = path.join(FIXTURES, "base");

let work = null;
const dirs = {};

/**
 * Write a module file under a fixture folder.
 * @param {string} folder - The fixture folder, under the work area.
 * @param {string} file - The file name.
 * @param {string[]} lines - The file's lines.
 * @returns {void}
 */
function put(folder, file, lines) {
	const dir = path.join(work, folder);
	mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
	writeFileSync(path.join(dir, file), `${lines.join("\n")}\n`);
	dirs[folder] = dir;
}

beforeAll(() => {
	work = makeTestTmpDirSync("add-record");
	put("w", "k/w.mjs", ["export function w() {", "\treturn 1;", "}"]);
	put("ok", "ok.mjs", ["export const ok = 1;"]);
	put("ok", "zz-bad.mjs", ["throw new Error('bad');"]);
	put("badw", "k/w.mjs", ["export function w() {", "\treturn 2;", "}"]);
	put("badw", "zz-bad.mjs", ["throw new Error('bad');"]);
	put("ld", "deep/a/b/leaf.mjs", [
		"export const x = 0;",
		"export const list = [1, 2, 3];",
		"export function fn() {",
		"\treturn 1;",
		"}",
		"export const frozen = Object.freeze({ k: 1 });",
		"export const sealed = Object.seal({ a: 1 });"
	]);
});

afterAll(() => {
	if (work) rmSync(work, { recursive: true, force: true });
});

/**
 * A minimal slothlet the ownership manager can run on.
 * @returns {object} The stand-in.
 */
function makeMock() {
	return { config: {}, debug: () => {}, SlothletError, SlothletWarning, baseModuleID: null };
}

/**
 * One add layer.
 * @param {number} seq - Place in the order.
 * @param {string} mode - The mode.
 * @param {string} kind - What it brings.
 * @param {object} [extra] - Further fields.
 * @returns {object} The layer.
 */
function add(seq, mode, kind, extra = {}) {
	return { seq, mode, kind, ...extra };
}

/**
 * Boot an instance on the base folder.
 * @param {object} config - The matrix config.
 * @returns {Promise<{api: object, ownership: object}>} The instance and its ownership manager.
 */
async function boot(config) {
	const api = await slothlet({ ...config, base: BASE, silent: true, api: { collision: { override: true } } });
	return { api, ownership: resolveWrapper(api.core).____slothlet.handlers.ownership };
}

/**
 * The write layers recorded at one key.
 * @param {object} ownership - The ownership manager.
 * @param {string|string[]} container - The node's api path.
 * @param {string|symbol} key - The key.
 * @returns {object[]} The write layers.
 */
function writesAt(ownership, container, key) {
	return ownership.layersAt(container, key).filter((layer) => layer.write === true);
}

describe("finding 10: decide follows what an add does", () => {
	it("null held keeps its place against a merge, and a function merged onto a primitive takes it", () => {
		expect(decide("null", { kind: "namespace", mode: "merge" }).takes).toBe(false);
		expect(decide("null", { kind: "primitive", mode: "merge" }).takes).toBe(false);
		expect(decide("primitive", { kind: "function", mode: "merge" })).toEqual({
			takes: true,
			joins: false,
			replaces: false,
			call: "incoming"
		});
	});
});

describe("finding 11: the mount flag is worked out for each layer, and the key's place stays with what placed it", () => {
	it("one key can be a mount for one add and an inner member of another", () => {
		const held = add(1, "merge", "function", { atMount: false });
		const members = add(2, "merge-replace", "function", { members: false, atMount: true });
		expect(foldLayers([held, members]).standing).toEqual([1, 2]);
		expect(foldLayers([held, { ...members, atMount: false }]).standing).toEqual([2]);
	});

	it("an entry says whether its add mounted at the key", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.beginAdd("m", "tree", "merge-replace");
		ownership.register({ moduleID: "m", apiPath: "tree", value: () => 1, collisionMode: "merge-replace" });
		ownership.register({ moduleID: "m", apiPath: "tree.inner", value: () => 1, collisionMode: "merge-replace" });
		expect(ownership.layersAt("", "tree")[0].atMount).toBe(true);
		expect(ownership.layersAt("tree", "inner")[0].atMount).toBe(false);
	});

	it("a layer that only joins leaves the key where the first layer placed it, and a delete is what placed it after one", () => {
		const first = add(1, "merge", "namespace");
		const fold = foldLayers([first, add(2, "merge", "namespace")]);
		expect([fold.placed, fold.placedBy]).toEqual([1, first]);
		const del = { seq: 3, write: true, writer: null, on: 1, descriptor: null };
		const folded = foldLayers([first, del]);
		expect([folded.placed, folded.placedBy]).toEqual([3, del]);
	});
});

describe("finding 6: an abandoned add gives back what it moved", () => {
	it("a replacing add that is abandoned leaves the place, mode and mount of the entries it replaced as they were", () => {
		const ownership = new OwnershipManager(makeMock());
		const first = ownership.beginAdd("m", "t", "merge");
		const entry = ownership.register({ moduleID: "m", apiPath: "t.x", value: 1, collisionMode: "merge" });
		ownership.endAdd(first.mark);
		const before = [entry.seq, entry.mode, entry.mount];
		const marks = JSON.stringify([...ownership.moduleAdds.get("m")]);
		const prior = ownership.snapshotModuleEntries("m");
		const { previous } = ownership.beginAdd("m", "t", "replace");
		ownership.register({ moduleID: "m", apiPath: "t.x", value: 2, collisionMode: "replace" });
		expect([entry.seq, entry.mode, entry.mount]).not.toEqual(before);
		ownership.revertSpeculativeState("m", prior);
		ownership.restoreAdd("m", "t", previous);
		expect([entry.seq, entry.mode, entry.mount]).toEqual(before);
		expect(JSON.stringify([...ownership.moduleAdds.get("m")])).toBe(marks);
	});

	it("an add with nothing to give back to takes its mark and the entries it registered with it", () => {
		const ownership = new OwnershipManager(makeMock());
		const { mark, previous } = ownership.beginAdd("m", "t", "merge");
		ownership.register({ moduleID: "m", apiPath: "t.x", value: 1, collisionMode: "merge" });
		ownership.restoreAdd("m", "t", previous);
		expect(previous).toBeNull();
		expect(mark.seq).toBeGreaterThan(0);
		expect(ownership.moduleAdds.has("m")).toBe(false);
		expect(ownership.pathToModule.has("t.x")).toBe(false);
	});
});

describe.each(getMatrixConfigs().filter(({ name }) => /^(EAGER|LAZY)$/.test(name)))("the add record ($name)", ({ config }) => {
	it("finding 7: members of an inline root add are registered, whatever they are", async () => {
		const { api, ownership } = await boot(config);
		try {
			const fn = () => 1;
			await api.slothlet.api.add("", { rk: fn, rp: 5, rn: null, ro: { a: 1 } }, { id: "R" });
			for (const key of ["rk", "rp", "rn", "ro", "ro.a"]) {
				expect(
					ownership.layersAt(key.includes(".") ? key.slice(0, key.lastIndexOf(".")) : "", key.slice(key.lastIndexOf(".") + 1))
				).toHaveLength(1);
			}
			expect(ownership.layersAt("", "rp")[0].kind).toBe("primitive");
			expect(ownership.layersAt("", "rn")[0].kind).toBe("null");
		} finally {
			await api.shutdown();
		}
	});

	it("each kind of entry answers the kind of what it brought", async () => {
		const { api, ownership } = await boot(config);
		try {
			const fn = () => 1;
			await api.slothlet.api.add("kinds", { f: fn, o: { a: 1 }, p: 5, n: null }, { id: "K" });
			expect(ownership.layersAt("kinds", "f")[0].kind).toBe("function");
			expect(ownership.layersAt("kinds", "o")[0].kind).toBe("namespace");
			expect(ownership.layersAt("kinds", "p")[0].kind).toBe("primitive");
			expect(ownership.layersAt("kinds", "n")[0].kind).toBe("null");
		} finally {
			await api.shutdown();
		}
	});

	it("finding 7: a function at its own mount carries its members as entries, and the entry holds its node", async () => {
		const { api, ownership } = await boot(config);
		try {
			const fn = () => 1;
			fn.sub = 3;
			await api.slothlet.api.add("fm", fn, { id: "F" });
			expect(ownership.layersAt("fm", "sub")).toHaveLength(1);
			const entry = ownership.pathToModule.get("fm").find((candidate) => candidate.moduleID === "F");
			expect(entry.node).toBe(resolveWrapper(api.fm));
			expect(ownership.holderOfNode(entry.node)).toBe(entry);
			expect(entry.n).toBeGreaterThan(0);
		} finally {
			await api.shutdown();
		}
	});

	it("finding 6: an add that fails leaves no place, no mark and no entry behind", async () => {
		const { api, ownership } = await boot(config);
		try {
			await expect(api.slothlet.api.add("t6b", dirs.ok, { id: "B6" })).rejects.toBeDefined();
			expect(ownership.moduleAdds.has("B6")).toBe(false);
			expect(ownership.getModulePaths("B6")).toEqual([]);
		} finally {
			await api.shutdown();
		}
	});

	it("finding 13: a second mount by the same module keeps the first add's place for what the first brought", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			await api.slothlet.api.add("ld.deep", path.join(dirs.ld, "deep"), { id: "LD" });
			await api.ld.deep.a.b.leaf.fn;
			const first = ownership.moduleAdds.get("LD").get("ld").seq;
			expect(ownership.pathToModule.get("ld.deep.a.b.leaf.x").find((entry) => entry.moduleID === "LD").seq).toBe(first);
			expect(ownership.pathToModule.get("ld.deep.a").find((entry) => entry.moduleID === "LD").seq).toBe(first);
		} finally {
			await api.shutdown();
		}
	});

	it("finding 12: a member a module creates at the root from a mount takes no place of its own at the root", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ext", dirs.w, { id: "M" });
			ownership.register({ moduleID: "M", apiPath: "made", value: 1, source: "created", collisionMode: "merge" });
			expect(ownership.moduleAdds.get("M").has("")).toBe(false);
			expect(ownership.layersAt("", "made")).toEqual([]);
			await api.slothlet.api.add("", { later: 1 }, { id: "M" });
			const mark = ownership.moduleAdds.get("M").get("");
			expect(ownership.pathToModule.get("later").find((entry) => entry.moduleID === "M").seq).toBe(mark.seq);
			expect(mark.seq).toBeGreaterThan(ownership.moduleAdds.get("M").get("ext").seq);
		} finally {
			await api.shutdown();
		}
	});

	it("finding 4: a write that lands on an array position or on length leaves no layer", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			leaf.list[0] = 9;
			leaf.list.length = 2;
			await leaf.fn;
			expect(writesAt(ownership, "ld.deep.a.b.leaf.list", "0")).toEqual([]);
			expect(writesAt(ownership, "ld.deep.a.b.leaf.list", "length")).toEqual([]);
		} finally {
			await api.shutdown();
		}
	});

	it("finding 15: a queued write the node refuses on landing gives back the write it replaced", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			leaf.sealed.a = 2;
			try {
				delete leaf.sealed.a;
			} catch {
				// An eager node refuses at once.
			}
			await Promise.resolve(leaf.fn).catch(() => {});
			expect(leaf.sealed.a).toBe(2);
			const layers = writesAt(ownership, "ld.deep.a.b.leaf.sealed", "a");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor).toMatchObject({ value: 2, writable: true, enumerable: true });
		} finally {
			await api.shutdown();
		}
	});

	it("finding 15: a queued write the node refuses on landing leaves no layer", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			try {
				leaf.frozen.q = 5;
			} catch {
				// An eager node refuses at once.
			}
			await Promise.resolve(leaf.fn).catch(() => {});
			expect(writesAt(ownership, "ld.deep.a.b.leaf.frozen", "q")).toEqual([]);
		} finally {
			await api.shutdown();
		}
	});

	it("finding 17: the writes stay on record through a full reload, on the add they were made on", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("t17", dirs.w, { id: "W17" });
			api.t17.k.zz = 5;
			api.core.alpha.hostMade = 1;
			await api.slothlet.reload();
			const now = resolveWrapper(api.core).____slothlet.handlers.ownership;
			const zz = writesAt(now, "t17.k", "zz");
			expect(zz).toHaveLength(1);
			expect(zz[0].on).toBe(now.moduleAdds.get("W17").get("t17").seq);
			expect(writesAt(now, "core.alpha", "hostMade")[0].on).toBe(0);
			const seqs = [...now.pathToModule.values()].flatMap((stack) => stack.map((entry) => entry.seq));
			expect(zz[0].seq).toBeGreaterThan(Math.max(...seqs));
			expect(ownership).toBeDefined();
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(getMatrixConfigs().filter(({ name }) => name === "LAZY"))("what a lazy node queues ($name)", ({ config }) => {
	it("finding 4: a write made on a node that has not loaded keeps its place when the node loads, and records the member whole", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			leaf.x = 1;
			Object.defineProperty(leaf, "fn", { enumerable: false });
			const queued = [writesAt(ownership, "ld.deep.a.b.leaf", "x")[0]?.seq, writesAt(ownership, "ld.deep.a.b.leaf", "fn")[0]?.seq];
			expect(queued.every((seq) => typeof seq === "number")).toBe(true);
			await leaf.list;
			expect(writesAt(ownership, "ld.deep.a.b.leaf", "x").map((layer) => layer.seq)).toEqual([queued[0]]);
			const fn = writesAt(ownership, "ld.deep.a.b.leaf", "fn");
			expect(fn.map((layer) => layer.seq)).toEqual([queued[1]]);
			expect(Object.keys(fn[0].descriptor).sort()).toEqual(["configurable", "enumerable", "value", "writable"]);
			expect(fn[0].descriptor.enumerable).toBe(false);
		} finally {
			await api.shutdown();
		}
	});

	it("finding 4: a write queued for a node that is taken off before it loads leaves no layer", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			api.ld.deep.a.b.leaf.x = 1;
			await api.slothlet.api.remove("LD");
			expect(writesAt(ownership, "ld.deep.a.b.leaf", "x")).toEqual([]);
		} finally {
			await api.shutdown();
		}
	});
});

describe("finding 18: an exported copy shares no list with the record", () => {
	it("a write and an entry recorded after the copy show up only in the record", () => {
		const ownership = new OwnershipManager(makeMock());
		ownership.beginAdd("m", "", "merge");
		const entry = ownership.register({ moduleID: "m", apiPath: "x", value: 1, collisionMode: "merge" });
		ownership.recordWrite({
			container: "",
			key: "x",
			on: entry.seq,
			descriptor: { value: 2, writable: true, enumerable: true, configurable: true }
		});
		const copy = ownership.exportState();
		ownership.recordWrite({
			container: "",
			key: "x",
			on: entry.seq,
			writer: "other",
			descriptor: { value: 3, writable: true, enumerable: true, configurable: true }
		});
		ownership.register({ moduleID: "n", apiPath: "x", value: 4, collisionMode: "merge" });
		const copied = new Map(copy.writes.map(([container, keys]) => [container, new Map(keys)]));
		expect(copied.get("").get("x")).toHaveLength(1);
		expect(copy.pathToModule.find(([apiPath]) => apiPath === "x")[1]).toHaveLength(1);
		expect(ownership.pathToModule.get("x")).toHaveLength(2);
	});
});
