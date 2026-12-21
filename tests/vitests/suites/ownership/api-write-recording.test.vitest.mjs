/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/api-write-recording.test.vitest.mjs
 *	@Date: 2026-12-20T12:30:00-08:00 (1797798600)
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
 * @fileoverview What is recorded as a write layer, and on which value: only what code changed, made on the value the node
 * is, keeping one layer per writer and value.
 * @module tests/vitests/suites/ownership/api-write-recording.test.vitest
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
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
	work = makeTestTmpDirSync("write-recording");
	put("run", "inRun.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export function inRun() {",
		'\treturn self.slothlet.context.scope({ context: {}, isolation: "full", fn: () => {',
		"\t\tdelete self.core.alpha.x;",
		"\t\tself.core.alpha.x = 2;",
		"\t\treturn self.core.alpha.x;",
		"\t} });",
		"}"
	]);
	put("del", "delPing.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export function delPing() {",
		"\tdelete self.core.alpha.ping;",
		"}"
	]);
	put("w", "k/w.mjs", ["export function w() {", "\treturn 1;", "}"]);
	put("v", "k/zz.mjs", ["export function zz() {", "\treturn 2;", "}"]);
	put("r", "rep.mjs", ["export function rep() {", "\treturn 3;", "}"]);
});

afterAll(() => {
	if (work) rmSync(work, { recursive: true, force: true });
});

/**
 * The write layers recorded at one key.
 * @param {object} ownership - The instance's ownership manager.
 * @param {string|string[]} container - The node's api path, or its segments.
 * @param {string|symbol} key - The key.
 * @returns {object[]} The write layers, oldest first.
 */
function writesAt(ownership, container, key) {
	return ownership.layersAt(container, key).filter((layer) => layer.write === true);
}

/**
 * Every write layer recorded, in all.
 * @param {object} ownership - The instance's ownership manager.
 * @returns {number} The count.
 */
function countWrites(ownership) {
	let count = 0;
	for (const keys of ownership.writes.values()) for (const list of keys.values()) count += list.length;
	return count;
}

describe.each(getMatrixConfigs().filter(({ name }) => name === "EAGER" || name === "LAZY"))("write recording > $name", ({ config }) => {
	let api;
	let ownership;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	/**
	 * Start an instance on the base fixture.
	 * @param {object} [extra] - More config.
	 * @returns {Promise<void>}
	 */
	async function boot(extra = {}) {
		api = await slothlet({ ...config, base: BASE, silent: true, ...extra });
		ownership = resolveWrapper(api.core).____slothlet.handlers.ownership;
	}

	describe("what the framework writes is no write of code's", () => {
		it("a removal that takes away a member a merge brought leaves the host's write of that key as it was", async () => {
			await boot({ api: { collision: { override: true } } });
			await api.slothlet.api.add("t2", dirs.w, { id: "W" });
			api.t2.k.zz = 5;
			const [before] = writesAt(ownership, "t2.k", "zz");
			expect(before).toMatchObject({ writer: null, descriptor: { value: 5 } });
			await api.slothlet.api.add("t2", dirs.v, { id: "V" });
			await api.slothlet.api.remove("V");
			const layers = writesAt(ownership, "t2.k", "zz");
			expect(layers).toHaveLength(1);
			expect(layers[0]).toBe(before);
			expect(layers[0].descriptor).not.toBeNull();
		});

		it("a reload by path puts a written key back without recording it again", async () => {
			await boot();
			await api.core.alpha.ping();
			api.core.alpha.kept = 1;
			const [before] = writesAt(ownership, "core.alpha", "kept");
			await api.slothlet.api.reload("core.alpha");
			const layers = writesAt(ownership, "core.alpha", "kept");
			expect(layers).toHaveLength(1);
			expect(layers[0].seq).toBe(before.seq);
		});

		it("a write kept in a full-isolation run leaves a key the host wrote before as the host wrote it", async () => {
			await boot();
			await api.slothlet.api.add("ext", dirs.run, { id: "runner" });
			await api.core.alpha.ping();
			api.core.alpha.x = 1;
			const [before] = writesAt(ownership, "core.alpha", "x");
			expect(await api.ext.inRun()).toBe(2);
			expect(api.core.alpha.x).toBe(1);
			const layers = writesAt(ownership, "core.alpha", "x");
			expect(layers).toHaveLength(1);
			expect(layers[0]).toBe(before);
			expect(layers[0]).toMatchObject({ writer: null, descriptor: { value: 1 } });
		});
	});

	describe("a change that changes no member is no write", () => {
		it("closing a node, writing a node over itself and writing an equal value leave the count as it was", async () => {
			await boot();
			await api.core.alpha.ping();
			api.core.alpha.eq = 1;
			const count = countWrites(ownership);
			api.core.alpha.eq = 1;
			const same = api.core.alpha.ping;
			api.core.alpha.ping = same;
			Object.freeze(api.core.alpha);
			expect(countWrites(ownership)).toBe(count);
		});

		it("a node written over itself on the root records nothing", async () => {
			await boot();
			const node = api.core;
			api.core = node;
			expect(writesAt(ownership, "", "core")).toHaveLength(0);
			api.rootEq = 3;
			const [before] = writesAt(ownership, "", "rootEq");
			api.rootEq = 3;
			expect(writesAt(ownership, "", "rootEq")).toEqual([before]);
		});

		it("an assignment that runs a setter records no write, and leaves the accessor's own layer as it was", async () => {
			await boot();
			await api.core.alpha.ping();
			let seen = null;
			Object.defineProperty(api.core.alpha, "acc", {
				get: () => seen,
				set: (value) => {
					seen = value;
				},
				enumerable: true,
				configurable: true
			});
			const [before] = writesAt(ownership, "core.alpha", "acc");
			expect(typeof before.descriptor.set).toBe("function");
			api.core.alpha.acc = 5;
			expect(seen).toBe(5);
			expect(writesAt(ownership, "core.alpha", "acc")).toEqual([before]);
		});
	});

	describe("a write is made on the value the node is", () => {
		it("a write through a reference to a node the key no longer holds is made on that node's layer", async () => {
			await boot();
			await api.core.alpha.ping();
			const held = api.core.alpha;
			api.core.alpha = { n: 1 };
			const [replacement] = writesAt(ownership, "core", "alpha");
			held.late = 1;
			const [late] = writesAt(ownership, "core.alpha", "late");
			expect(late.on).toBe(0);
			expect(late.on).not.toBe(replacement.seq);
			api.core.alpha.fresh = 2;
			expect(writesAt(ownership, "core.alpha", "fresh")[0].on).toBe(replacement.seq);
		});

		it("an older node written back after its replacement was deleted is a write, not a put-back", async () => {
			await boot();
			await api.core.alpha.ping();
			const old = api.core.alpha;
			api.core.alpha = { n: 1 };
			delete api.core.alpha;
			expect(writesAt(ownership, "core", "alpha")).toHaveLength(1);
			api.core.alpha = old;
			const layers = writesAt(ownership, "core", "alpha");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor).not.toBeNull();
			expect(resolveWrapper(layers[0].descriptor.value)).toBe(resolveWrapper(old));
		});

		it("the holder of a container follows the layers added, replaced and removed", async () => {
			await boot();
			expect(ownership.holderOf("core.alpha").seq).toBe(0);
			await api.slothlet.api.add("fresh", dirs.r, { id: "rep" });
			const added = ownership.holderOf("fresh");
			expect(added.seq).toBeGreaterThan(0);
			api.fresh.cached = 1;
			expect(writesAt(ownership, "fresh", "cached")[0].on).toBe(added.seq);
			await api.slothlet.api.remove("rep");
			expect(ownership.holderOf("fresh")).toBeNull();
			api.zz = { a: 1 };
			const first = ownership.holderOf("zz");
			api.zz = { a: 2 };
			expect(ownership.holderOf("zz").seq).toBeGreaterThan(first.seq);
			delete api.zz;
			expect(ownership.holderOf("zz")).toBeNull();
		});
	});

	describe("a delete", () => {
		it("of a member nothing is recorded under leaves no layer", async () => {
			await boot();
			await api.core.alpha.ping();
			delete api.core.alpha.never;
			delete api.never;
			expect(ownership.writes.size).toBe(0);
		});

		it("of a member the same writer wrote just takes that write away", async () => {
			await boot();
			api.core.alpha.once = 1;
			expect(writesAt(ownership, "core.alpha", "once")).toHaveLength(1);
			delete api.core.alpha.once;
			expect(writesAt(ownership, "core.alpha", "once")).toHaveLength(0);
			// A write that waits for its node to load leaves the layers it replaces in the table until it lands.
			await api.core.alpha.ping();
			expect(ownership.writes.has("core.alpha")).toBe(false);
		});

		it("of a member an add brought is one delete layer, however often it is deleted and written", async () => {
			await boot();
			await api.core.alpha.ping();
			delete api.core.alpha.ping;
			const layers = writesAt(ownership, "core.alpha", "ping");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor).toBeNull();
		});
	});

	describe("a node written back where it was taken off", () => {
		it("takes the delete off, and an assignment in between is not a second change to undo", async () => {
			await boot();
			await api.core.alpha.ping();
			const kept = api.core.alpha;
			delete api.core.alpha;
			api.core.alpha = 5;
			expect(writesAt(ownership, "core", "alpha")).toHaveLength(1);
			api.core.alpha = kept;
			expect(writesAt(ownership, "core", "alpha")).toHaveLength(0);
		});

		it("is a write of its own when it comes back hidden and read-only", async () => {
			await boot();
			await api.core.alpha.ping();
			const kept = api.core.alpha;
			delete api.core.alpha;
			Object.defineProperty(api.core, "alpha", { value: kept, enumerable: false, writable: false, configurable: true });
			const layers = writesAt(ownership, "core", "alpha");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor).toMatchObject({ enumerable: false, writable: false });
		});

		it("never takes off a delete another writer made", async () => {
			await boot();
			await api.slothlet.api.add("ext", dirs.del, { id: "deleter" });
			await api.core.alpha.ping();
			const kept = api.core.alpha.ping;
			await api.ext.delPing();
			expect(writesAt(ownership, "core.alpha", "ping")).toMatchObject([{ writer: "deleter", descriptor: null }]);
			api.core.alpha.ping = kept;
			const layers = writesAt(ownership, "core.alpha", "ping");
			expect(layers.map((layer) => layer.writer)).toEqual(["deleter", null]);
			expect(layers[0].descriptor).toBeNull();
		});
	});

	describe("the container of a write is its path's segments", () => {
		it("a key holding a dot on the api and a nested key under it are two containers", async () => {
			await boot();
			api["box.h"] = { a: 1 };
			api["box.h"].z = 1;
			api.box = { h: { a: 2 } };
			api.box.h.z = 2;
			const dotted = writesAt(ownership, ["box.h"], "z");
			const nested = writesAt(ownership, ["box", "h"], "z");
			expect(dotted.map((layer) => layer.descriptor.value)).toEqual([1]);
			expect(nested.map((layer) => layer.descriptor.value)).toEqual([2]);
			expect(writesAt(ownership, "box.h", "z")).toEqual(nested);
		});
	});

	describe("an array node", () => {
		it("records a member defined read-only as read-only", async () => {
			await boot();
			await api.slothlet.api.add("arr", { list: [1, 2, 3] }, { id: "arr" });
			Object.defineProperty(api.arr.list, "tag", { value: 1, writable: false, enumerable: true, configurable: true });
			const layers = writesAt(ownership, "arr.list", "tag");
			expect(layers).toHaveLength(1);
			expect(layers[0].descriptor.writable).toBe(false);
		});
	});
});
