/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/api-write-layers.test.vitest.mjs
 *	@Date: 2026-12-20T11:21:48-08:00 (1797794508)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:21:49-08:00 (1797794509)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The write layers: what code assigns, defines and deletes on the api is recorded in the ownership stack, one
 * layer per write, by the writer and on the value the node held, whichever route the write took.
 * @module tests/vitests/suites/ownership/api-write-layers.test.vitest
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
const SCOPE = path.resolve("api_tests/api_test_scope_function_writes");

let work = null;
let writerDir = null;

beforeAll(() => {
	work = makeTestTmpDirSync("write-layers");
	writerDir = path.join(work, "writer");
	mkdirSync(writerDir, { recursive: true });
	writeFileSync(
		path.join(writerDir, "put.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"export function put() {",
			"\tself.core.alpha.fromModule = 2;",
			'\tObject.defineProperty(self.core.alpha, "defined", { value: 3, enumerable: true, configurable: true, writable: true });',
			"\treturn 1;",
			"}",
			""
		].join("\n")
	);
});

afterAll(() => {
	if (work) rmSync(work, { recursive: true, force: true });
});

/**
 * The write layers recorded at one key.
 * @param {object} ownership - The instance's ownership manager.
 * @param {string} container - The node's api path.
 * @param {string|symbol} key - The key.
 * @returns {object[]} The write layers, oldest first.
 */
function writesAt(ownership, container, key) {
	return ownership.layersAt(container, key).filter((layer) => layer.write === true);
}

describe.each(getMatrixConfigs().filter(({ name }) => name === "EAGER" || name === "LAZY"))("write layers > $name", ({ config }) => {
	let api;
	let ownership;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	/**
	 * Start an instance on the base fixture.
	 * @returns {Promise<void>}
	 */
	async function boot() {
		api = await slothlet({ ...config, base: BASE, silent: true });
		ownership = resolveWrapper(api.core).____slothlet.handlers.ownership;
	}

	it("records nothing for what the build and an add place", async () => {
		await boot();
		await api.slothlet.api.add("ext", writerDir, { id: "writer" });
		expect(ownership.writes.size).toBe(0);
	});

	it("records an assignment by the host: its writer null, on the base's value, the descriptor as stored", async () => {
		await boot();
		api.core.alpha.x = 1;
		const layers = writesAt(ownership, "core.alpha", "x");
		expect(layers).toHaveLength(1);
		expect(layers[0]).toMatchObject({
			writer: null,
			on: 0,
			descriptor: { value: 1, writable: true, enumerable: true, configurable: true }
		});
	});

	it("records a definition, and an accessor's getter is never run", async () => {
		await boot();
		let runs = 0;
		Object.defineProperty(api.core.alpha, "acc", {
			get() {
				runs++;
				return 1;
			},
			enumerable: true,
			configurable: true
		});
		const layer = writesAt(ownership, "core.alpha", "acc")[0];
		expect(typeof layer.descriptor.get).toBe("function");
		expect(runs).toBe(0);
	});

	it("records Reflect.set, Reflect.defineProperty, Object.assign and a delete, one layer per key", async () => {
		await boot();
		Reflect.set(api.core.alpha, "a", 1);
		Reflect.defineProperty(api.core.alpha, "b", { value: 2, enumerable: true, configurable: true, writable: true });
		Object.assign(api.core.alpha, { c: 3, d: 4 });
		for (const key of ["a", "b", "c", "d"]) expect(writesAt(ownership, "core.alpha", key)).toHaveLength(1);
		expect(writesAt(ownership, "core.alpha", "c")[0].descriptor.value).toBe(3);
		delete api.core.alpha.a;
		const layers = writesAt(ownership, "core.alpha", "a");
		expect(layers).toHaveLength(1);
		expect(layers[0].descriptor).toBeNull();
	});

	it("records a write through a held reference to the node as the node's own", async () => {
		await boot();
		const held = api.core.alpha;
		held.viaHeld = 7;
		expect(writesAt(ownership, "core.alpha", "viaHeld")).toHaveLength(1);
	});

	it("records a symbol key and a key holding a dot under the container, not as one joined path", async () => {
		await boot();
		const sym = Symbol("k");
		api.core.alpha[sym] = 1;
		api.core.alpha["dot.key"] = 2;
		expect(writesAt(ownership, "core.alpha", sym)).toHaveLength(1);
		expect(writesAt(ownership, "core.alpha", "dot.key")).toHaveLength(1);
		expect(writesAt(ownership, "core.alpha.dot", "key")).toHaveLength(0);
	});

	it("a key holds one write per writer and value, however often it is written", async () => {
		await boot();
		for (let i = 0; i < 20; i++) api.core.alpha.again = i;
		const layers = writesAt(ownership, "core.alpha", "again");
		expect(layers).toHaveLength(1);
		expect(layers[0].descriptor.value).toBe(19);
	});

	it("records what a module's code writes through self, with the module as the writer", async () => {
		await boot();
		await api.slothlet.api.add("ext", writerDir, { id: "writer" });
		await api.ext.put();
		const assigned = writesAt(ownership, "core.alpha", "fromModule");
		expect(assigned).toHaveLength(1);
		expect(assigned[0].writer).toBe("writer");
		expect(writesAt(ownership, "core.alpha", "defined")[0].writer).toBe("writer");
	});

	it("records a write on the api root, made on the base's value", async () => {
		await boot();
		const sym = Symbol("root");
		api.rootKey = 5;
		api[sym] = 6;
		expect(writesAt(ownership, "", "rootKey")[0]).toMatchObject({ writer: null, on: 0, descriptor: { value: 5 } });
		expect(writesAt(ownership, "", sym)).toHaveLength(1);
		delete api.rootKey;
		expect(writesAt(ownership, "", "rootKey")[0].descriptor).toBeNull();
	});

	it("records a write made on a node that has not loaded when it is made, and once", async () => {
		await boot();
		api.core.alpha.queued = 5;
		expect(writesAt(ownership, "core.alpha", "queued")).toHaveLength(1);
		const [layer] = writesAt(ownership, "core.alpha", "queued");
		expect(await api.core.alpha.ping()).toBeDefined();
		expect(api.core.alpha.queued).toBe(5);
		expect(writesAt(ownership, "core.alpha", "queued")).toEqual([layer]);
	});

	it("records no array position and no length", async () => {
		await boot();
		await api.slothlet.api.add("arr", { list: [1, 2, 3] }, { id: "arr" });
		api.arr.list[0] = 9;
		api.arr.list.length = 2;
		api.arr.list.push(4);
		expect(ownership.writes.has("arr.list")).toBe(false);
	});

	it("records nothing for a write the node refuses", async () => {
		await boot();
		await api.core.alpha.ping();
		Object.preventExtensions(api.core.alpha);
		expect(Reflect.set(api.core.alpha, "late", 1)).toBe(false);
		expect(writesAt(ownership, "core.alpha", "late")).toHaveLength(0);
		expect(ownership.writes.size).toBe(0);
	});

	it("records nothing for a scope with a tree of its own, or with none", async () => {
		api = await slothlet({ ...config, base: path.join(SCOPE, "host"), silent: true });
		await api.slothlet.api.add("victim", path.join(SCOPE, "victim"), { id: "victim" });
		await api.victim.v.Account;
		ownership = resolveWrapper(api.probe).____slothlet.handlers.ownership;
		const before = ownership.writes.size;
		await api.probe.plain();
		await api.probe.forked(path.join(SCOPE, "extra"));
		expect(ownership.writes.size).toBe(before);
	});

	it("a node put back where it was deleted takes the delete off, and records no write", async () => {
		await boot();
		const kept = api.core.alpha;
		delete api.core.alpha;
		expect(writesAt(ownership, "core", "alpha")).toHaveLength(1);
		api.core.alpha = kept;
		expect(writesAt(ownership, "core", "alpha")).toHaveLength(0);
	});
});
