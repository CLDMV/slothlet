/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-node-count-remove-mount.test.vitest.mjs
 *	@Date: 2026-12-13T17:00:00-08:00 (1797210000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T17:00:00-08:00 (1797210000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload that re-points the nodes a kept reference holds (#1302) leaves the lazy materialization count
 * whole, answers `api.remove` after it as eager mode's does, and re-points the nodes of a module mounted with `api.add`
 * the way it re-points a base module's.
 * @module tests/vitests/suites/lazy/reload-kept-node-count-remove-mount
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-node-count-remove-mount");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mount");

/** The base module's files; the mount's are the same files under `MOUNT`. */
const TREE = {
	"ns/x.mjs": 'export function f() {\n\treturn "x1";\n}\n',
	"ns/sub/y.mjs": 'export function f() {\n\treturn "y1";\n}\n',
	"ns/sub/deep/z.mjs": 'export function f() {\n\treturn "z1";\n}\n'
};

/** The mount's files: a folder in a folder in a folder, a leaf at the bottom. */
const MOUNT_TREE = {
	"d1/d2/leaf.mjs": 'export function f() {\n\treturn "v1";\n}\n'
};

/**
 * Write a tree of files under a root.
 * @param {string} root - The root.
 * @param {Record<string, string>} files - Each file by its path.
 * @returns {void}
 */
function writeTree(root, files) {
	for (const [name, content] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		writeFileSync(path.join(root, name), content);
	}
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	writeTree(BASE, TREE);
	writeTree(path.join(BASE, "m"), MOUNT_TREE);
	writeTree(MOUNT, MOUNT_TREE);
	mkdirSync(path.join(ROOT, "empty"), { recursive: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Run an async step and report its outcome.
 * @param {function(): Promise<*>} step - The step.
 * @returns {Promise<*>} What it answered, or the error's constructor name.
 */
async function attempt(step) {
	try {
		return await step();
	} catch (error) {
		return error?.constructor?.name ?? String(error);
	}
}

/**
 * Whether a promise settles within a time.
 * @param {Promise<*>} promise - The promise.
 * @param {number} ms - The time.
 * @returns {Promise<boolean>} True when it settled in time.
 */
async function settlesWithin(promise, ms) {
	let timer;
	const timeout = new Promise((resolve) => {
		timer = setTimeout(() => resolve(false), ms);
	});
	const settled = await Promise.race([promise.then(() => true), timeout]);
	clearTimeout(timer);
	return settled;
}

const CONFIGS = [
	{ mode: "eager", runtime: "async", name: "eager async" },
	{ mode: "eager", runtime: "live", name: "eager live" },
	{ mode: "lazy", runtime: "async", name: "lazy async" },
	{ mode: "lazy", runtime: "live", name: "lazy live" }
];

describe.each(CONFIGS)("a reload keeps the count, remove and mounts whole (#1302) > $name", ({ mode, runtime }) => {
	/** @type {object|undefined} The api under test. */
	let api;
	/** @type {object|undefined} The eager twin the answers compare against. */
	let twin;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		await twin?.slothlet.shutdown();
		api = null;
		twin = null;
		writeTree(path.join(BASE, "m"), MOUNT_TREE);
		writeTree(MOUNT, MOUNT_TREE);
		writeTree(BASE, TREE);
	});

	/**
	 * Load the api under test.
	 * @param {string} [base] - The directory to load.
	 * @returns {Promise<object>} The api.
	 */
	async function load(base = BASE) {
		api = await slothlet({ base, mode, runtime, silent: true });
		return api;
	}

	if (mode === "lazy") {
		it("a reload of a folder whose members were kept leaves the count whole: nothing remains once everything loads", async () => {
			await load();
			await api.ns.x;
			await api.slothlet.api.reload("ns");
			await api.ns.x;
			await api.ns.sub.y;
			await api.ns.sub.deep.z;
			await api.m.d1.d2.leaf;
			expect(await settlesWithin(api.slothlet.materialize.wait(), 3000)).toBe(true);
			expect(api.slothlet.materialize.get().remaining).toBe(0);
		});

		it("a pending node below a re-pointed one leaves the count too", async () => {
			await load();
			await api.ns.sub.y;
			await api.slothlet.api.reload("ns");
			await api.ns.x;
			await api.ns.sub.y;
			await api.ns.sub.deep.z;
			await api.m.d1.d2.leaf;
			expect(await settlesWithin(api.slothlet.materialize.wait(), 3000)).toBe(true);
			expect(api.slothlet.materialize.get().remaining).toBe(0);
		});
	}

	for (const target of ["ns.x", "ns"]) {
		it(`a kept node answers api.remove of its path after a reload of ${target} as eager's does`, async () => {
			await load();
			twin = await slothlet({ base: BASE, mode: "eager", runtime, silent: true });
			const node = await api.ns.x;
			const twinNode = await twin.ns.x;
			await api.slothlet.api.reload(target);
			await twin.slothlet.api.reload(target);
			const removed = await attempt(() => api.slothlet.api.remove("ns.x"));
			const twinRemoved = await attempt(() => twin.slothlet.api.remove("ns.x"));
			expect(removed).toEqual(twinRemoved);
			expect(await attempt(async () => node.f())).toEqual(await attempt(async () => twinNode.f()));
			expect(await attempt(async () => api.ns?.x)).toEqual(await attempt(async () => twin.ns?.x));
		});
	}

	for (const level of ["m", "m.d1", "m.d1.d2", "m.d1.d2.leaf"]) {
		it(`a module mounted with api.add: a reload of ${level} runs the new code on a kept node and keeps its writes, as the base module does`, async () => {
			await load(path.join(ROOT, "empty"));
			await api.slothlet.api.add("m", MOUNT);
			twin = await slothlet({ base: BASE, mode, runtime, silent: true });
			const refs = {};
			const twinRefs = {};
			for (const [name, root] of [
				["mod", (a) => a.m],
				["d1", (a) => a.m.d1],
				["d2", (a) => a.m.d1.d2],
				["leaf", (a) => a.m.d1.d2.leaf]
			]) {
				refs[name] = await root(api);
				twinRefs[name] = await root(twin);
				await refs[name];
				await twinRefs[name];
			}
			refs.leaf.extra = "w";
			twinRefs.leaf.extra = "w";
			writeFileSync(path.join(MOUNT, "d1/d2/leaf.mjs"), 'export function f() {\n\treturn "v2";\n}\n');
			writeFileSync(path.join(BASE, "m/d1/d2/leaf.mjs"), 'export function f() {\n\treturn "v2";\n}\n');
			await api.slothlet.api.reload(level);
			await twin.slothlet.api.reload(level);
			for (const name of ["leaf"]) {
				const answered = { call: await attempt(async () => refs[name].f()), extra: refs[name].extra };
				const twinAnswered = { call: await attempt(async () => twinRefs[name].f()), extra: twinRefs[name].extra };
				expect(twinAnswered.call).toBe("v2");
				expect(answered).toEqual(twinAnswered);
			}
			expect(await api.m.d1.d2.leaf.f()).toBe("v2");
			expect(await attempt(async () => refs.d2.leaf.f())).toBe("v2");
			expect(await attempt(async () => refs.d1.d2.leaf.f())).toBe("v2");
			expect(await attempt(async () => refs.mod.d1.d2.leaf.f())).toBe("v2");
		});
	}
});
