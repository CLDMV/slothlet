/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/api-record-changes.test.vitest.mjs
 *	@Date: 2026-12-20T15:38:16-08:00 (1797809896)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T15:46:08-08:00 (1797810368)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the record keeps of a change to a member's attributes, of a write on a node a write made, of a write
 * that waits on a lazy node, of data assigned on a node, of the place a second mount gives its files, and of an inline add at
 * the root.
 * @module tests/vitests/suites/ownership/api-record-changes.test.vitest
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const BASE = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_force_overwrite_ownership", "base");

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
	work = makeTestTmpDirSync("record-changes");
	put("w", "k/w.mjs", ["export function w() {", "\treturn 1;", "}"]);
	put("ld", "deep/a/b/leaf.mjs", ["export const x = 0;", "export const list = [1, 2, 3];", "export function fn() {", "\treturn 1;", "}"]);
	put("ld2", "a/extra.mjs", ["export const e = 1;"]);
	put("ld2", "a/b/other.mjs", ["export const o = 2;"]);
});

afterAll(() => {
	if (work) rmSync(work, { recursive: true, force: true });
});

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

describe.each(getMatrixConfigs())("a define that changes only attributes is recorded ($name)", ({ config }) => {
	it("a member made not enumerable is recorded with enumerable false", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			Object.defineProperty(leaf, "x", { enumerable: false });
			await leaf.list;
			const layers = writesAt(ownership, "ld.deep.a.b.leaf", "x");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor.enumerable).toBe(false);
		} finally {
			await api.shutdown();
		}
	});

	it("a member made not writable is recorded with writable false", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			Object.defineProperty(leaf, "x", { writable: false });
			await leaf.list;
			const layers = writesAt(ownership, "ld.deep.a.b.leaf", "x");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor.writable).toBe(false);
		} finally {
			await api.shutdown();
		}
	});

	it("a function an add brought, hidden from enumeration, is recorded", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			Object.defineProperty(leaf, "fn", { enumerable: false });
			await leaf.list;
			const layers = writesAt(ownership, "ld.deep.a.b.leaf", "fn");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor.enumerable).toBe(false);
		} finally {
			await api.shutdown();
		}
	});

	it("a member at the root made not enumerable is recorded", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("", { rk: 1 }, { id: "RK" });
			Object.defineProperty(api, "rk", { enumerable: false });
			const layers = writesAt(ownership, "", "rk");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor.enumerable).toBe(false);
		} finally {
			await api.shutdown();
		}
	});

	it("freezing a node records no layer for its members", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("t2", dirs.w, { id: "W" });
			try {
				Object.freeze(api.t2.k);
			} catch {
				// A lazy node refuses to be frozen before it loads.
			}
			expect(writesAt(ownership, "t2.k", "w")).toEqual([]);
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(getMatrixConfigs())("a write on a node a write made is on the write that made it ($name)", ({ config }) => {
	it("below a key the host wrote", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("t2", dirs.w, { id: "W" });
			api.t2.k.zz = { a: 1 };
			api.t2.k.zz.b = 2;
			const made = writesAt(ownership, "t2.k", "zz");
			expect(made).toHaveLength(1);
			expect(writesAt(ownership, "t2.k.zz", "b")[0].on).toBe(made[0].seq);
			expect(ownership.holderOfNode(resolveWrapper(api.t2.k.zz))).toBe(made[0]);
		} finally {
			await api.shutdown();
		}
	});

	it("below a key the host wrote at the root", async () => {
		const { api, ownership } = await boot(config);
		try {
			api.rootMade = { a: 1 };
			api.rootMade.b = 2;
			const made = writesAt(ownership, "", "rootMade");
			expect(made).toHaveLength(1);
			expect(writesAt(ownership, "rootMade", "b")[0].on).toBe(made[0].seq);
			expect(ownership.holderOfNode(resolveWrapper(api.rootMade))).toBe(made[0]);
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(getMatrixConfigs())("data assigned on an assigned node is recorded as data ($name)", ({ config }) => {
	it("each assignment records the value assigned", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("t2", dirs.w, { id: "W" });
			api.t2.k.zz = { a: 1 };
			api.t2.k.zz.b = 2;
			let layers = writesAt(ownership, "t2.k.zz", "b");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor).toMatchObject({ value: 2, writable: true, enumerable: true });
			expect("get" in layers[0].descriptor).toBe(false);
			api.t2.k.zz.b = 3;
			layers = writesAt(ownership, "t2.k.zz", "b");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor.value).toBe(3);
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(getMatrixConfigs())("a file only a second mount brings takes that mount's place ($name)", ({ config }) => {
	it("a module added at three places gives each file the place of the add that built it", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			await api.slothlet.api.add("t2", dirs.w, { id: "W" });
			await api.slothlet.api.add("ld.deep", dirs.ld2, { id: "LD" });
			await api.ld.deep.a.extra.e;
			const marks = ownership.moduleAdds.get("LD");
			const first = marks.get("ld").seq;
			const second = marks.get("ld.deep").seq;
			expect(second).toBeGreaterThan(first);
			const seqOf = (apiPath) => ownership.pathToModule.get(apiPath).find((entry) => entry.moduleID === "LD").seq;
			expect(seqOf("ld.deep.a.extra")).toBe(second);
			expect(seqOf("ld.deep.a.b.leaf.x")).toBe(first);
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(getMatrixConfigs())("an inline add at the root ($name)", ({ config }) => {
	it("takes its members off when it is removed", async () => {
		const { api } = await boot(config);
		try {
			await api.slothlet.api.add("", { rk2: () => 1, rp: 1, rn: null }, { id: "ir" });
			expect(api.rk2()).toBe(1);
			expect(api.rp).toBe(1);
			await api.slothlet.api.remove("ir");
			expect(api.rk2).toBeUndefined();
			expect(api.rp).toBeUndefined();
			expect("rn" in api).toBe(false);
		} finally {
			await api.shutdown();
		}
	});

	it("leaves no entry under the sentinel's name", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("", { rk3: () => 1, rp3: 1 }, { id: "ir3" });
			expect([...ownership.pathToModule.keys()].filter((key) => key.startsWith("synthetic."))).toEqual([]);
			expect(ownership.pathToModule.get("rk3").some((entry) => entry.moduleID === "ir3")).toBe(true);
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(getMatrixConfigs())("a write on a key two modules bring ($name)", ({ config }) => {
	it("removing the replacing module and then the first leaves no delete on record", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("t2.k", { zz: 1 }, { id: "V" });
			api.t2.k.zz = 5;
			await api.slothlet.api.add("t2.k", { zz: 2 }, { id: "V2", collision: { mode: "merge-replace" } });
			await api.slothlet.api.remove("V2");
			await api.slothlet.api.remove("V");
			expect(ownership.layersAt("t2.k", "zz").filter((layer) => layer.write === true && layer.descriptor === null)).toEqual([]);
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(getMatrixConfigs().filter(({ name }) => name === "LAZY"))("a write that waits on a lazy node ($name)", ({ config }) => {
	it("a remove while it waits leaves nothing recorded", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			api.ld.deep.a.b.leaf.x = { n: 1 };
			await api.slothlet.api.remove("LD");
			expect(writesAt(ownership, "ld.deep.a.b.leaf", "x")).toEqual([]);
		} finally {
			await api.shutdown();
		}
	});

	it("a reload while it waits keeps one layer for the member", async () => {
		const { api } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			leaf.x = 1;
			leaf.x = { n: 2 };
			await api.slothlet.reload();
			const now = resolveWrapper(api.core).____slothlet.handlers.ownership;
			await api.ld.deep.a.b.leaf.list;
			const layers = writesAt(now, "ld.deep.a.b.leaf", "x");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor.value.n).toBe(2);
			expect(api.ld.deep.a.b.leaf.x.n).toBe(2);
		} finally {
			await api.shutdown();
		}
	});

	it("two writes waiting on the node leave one visible layer, and one layer in the table once the node loads", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const leaf = api.ld.deep.a.b.leaf;
			leaf.x = 1;
			leaf.x = { n: 2 };
			const table = () => ownership.writes.get("ld.deep.a.b.leaf")?.get("x") ?? [];
			expect(table()).toHaveLength(2);
			const [older, newer] = table();
			expect(newer.pending).toBe(true);
			expect(older.replacedBy).toBe(newer);
			expect(older.shadowedBy).toBeUndefined();
			expect(writesAt(ownership, "ld.deep.a.b.leaf", "x")).toEqual([newer]);
			await api.ld.deep.a.b.leaf.list;
			expect(table()).toEqual([newer]);
			expect(newer.pending).toBe(false);
			expect(newer.replacedBy).toBeUndefined();
			expect(newer.descriptor.value.n).toBe(2);
		} finally {
			await api.shutdown();
		}
	});

	it("a write made at once by the writer of a waiting write takes its place and leaves the waiting one as it was", async () => {
		const { api, ownership } = await boot(config);
		try {
			await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
			const base = { container: "ld.deep.a.b.leaf", key: "y", writer: null, on: 1 };
			const waiting = ownership.recordWrite({
				...base,
				descriptor: { value: 1, writable: true, enumerable: true, configurable: true },
				pending: true
			});
			const direct = ownership.recordWrite({ ...base, descriptor: { value: 2, writable: true, enumerable: true, configurable: true } });
			expect(direct).not.toBe(waiting);
			expect(waiting.descriptor.value).toBe(1);
			expect(waiting.gone).toBe(true);
			expect(ownership.landWrite("ld.deep.a.b.leaf", "y", waiting)).toBe(false);
			expect(writesAt(ownership, "ld.deep.a.b.leaf", "y").map((layer) => layer.descriptor.value)).toEqual([2]);
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(getMatrixConfigs().filter(({ name }) => name === "EAGER"))(
	"a host delete and the holders worked out ($name)",
	({ config }) => {
		it("a delete of a primitive member a module brought keeps the holders already worked out", async () => {
			const { api, ownership } = await boot(config);
			try {
				await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
				const leaf = api.ld.deep.a.b.leaf;
				expect(ownership.holderOf("ld.deep.a.b.leaf")).not.toBeNull();
				const held = ownership._holders.size;
				expect(held).toBeGreaterThan(0);
				delete leaf.x;
				expect(leaf.x).toBeUndefined();
				expect(ownership._holders.size).toBe(held);
			} finally {
				await api.shutdown();
			}
		});

		it("a delete of a member holding a node forgets the holders", async () => {
			const { api, ownership } = await boot(config);
			try {
				await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
				const leaf = api.ld.deep.a.b.leaf;
				leaf.o = { a: 1 };
				expect(ownership.holderOf("ld.deep.a.b.leaf.o")).not.toBeNull();
				expect(ownership._holders.size).toBeGreaterThan(0);
				delete leaf.o;
				expect(leaf.o).toBeUndefined();
				expect(ownership._holders.size).toBe(0);
			} finally {
				await api.shutdown();
			}
		});

		it("a delete that takes away the host's own write of a primitive leaves the holder as a fresh one reads it", async () => {
			const { api, ownership } = await boot(config);
			try {
				await api.slothlet.api.add("ld", dirs.ld, { id: "LD" });
				const leaf = api.ld.deep.a.b.leaf;
				leaf.p = 5;
				expect(ownership.holderOf("ld.deep.a.b.leaf.p")).not.toBeNull();
				delete leaf.p;
				const cached = ownership.holderOf("ld.deep.a.b.leaf.p");
				ownership._touch();
				expect(cached).toEqual(ownership.holderOf("ld.deep.a.b.leaf.p"));
			} finally {
				await api.shutdown();
			}
		});
	}
);
