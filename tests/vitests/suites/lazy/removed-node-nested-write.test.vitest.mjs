/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/removed-node-nested-write.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T22:34:14-08:00 (1798266854)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A nested object the runtime wrote below a parked folder dies with the folder the top remove takes off (#1452).
 *
 * @description
 * The runtime writes an object with a nested object (`api.d1.d2.d3.w3 = { q, inner: { r } }`) below a folder, a reload
 * parks the folder, and the top folder is removed (and added again, or not). Delete follows remove() everywhere, plain
 * data too (#1528, decided on #1795): the nested node a reference was kept to dies with the folder — a member read
 * answers undefined and a call throws a TypeError — and it is marked removed with the folder. A written object that
 * contains itself dies too, and what a written member holds from outside the folder stays.
 *
 * @module tests/vitests/suites/lazy/removed-node-nested-write
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "../../../../src/lib/handlers/unified-wrapper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const CONFIGS = ["async", "live"].map((runtime) => ({ mode: "lazy", runtime, name: `lazy ${runtime}` }));
const ALL = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} ${runtime}` })));
const LEAF = (value) => `export function f() {\n\treturn "${value}";\n}\n`;

describe.each(CONFIGS)("a nested object the runtime wrote below a parked folder (#1452) > $name", ({ mode, runtime }) => {
	let opened = [];
	const roots = [];

	afterEach(async () => {
		for (const instance of opened) await instance.slothlet.shutdown();
		opened = [];
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	});

	/**
	 * What a call through a kept reference answers, or the name of what it threw.
	 * @param {Function} step - The call.
	 * @returns {Promise<string>} The answer.
	 */
	async function attempt(step) {
		try {
			return await step();
		} catch (error) {
			return `ERR:${error?.code ?? error?.constructor?.name}`;
		}
	}

	for (const reloaded of ["d1.d2", "d1"]) {
		for (const readd of [false, true]) {
			it(`dies with the folder: reload ${reloaded}, remove d1${readd ? ", add it again" : ""}`, async () => {
				const root = makeTestTmpDirSync("removed-node-nested-write");
				roots.push(root);
				const base = path.join(root, "base");
				const v2 = path.join(root, "v2");
				mkdirSync(path.join(base, "d1", "d2", "d3"), { recursive: true });
				mkdirSync(path.join(v2, "d2"), { recursive: true });
				writeFileSync(path.join(base, "d1", "d2", "leaf.mjs"), LEAF("v1"));
				writeFileSync(path.join(base, "d1", "d2", "d3", "deep.mjs"), LEAF("deep"));
				writeFileSync(path.join(v2, "d2", "leaf.mjs"), LEAF("v2"));
				const api = await slothlet({ base, mode, runtime, silent: true, api: { mutations: { add: true, remove: true, reload: true } } });
				opened.push(api);
				expect(await api.d1.d2.leaf.f()).toBe("v1");
				expect(await api.d1.d2.d3.deep.f()).toBe("deep");
				api.d1.d2.d3.w3 = { q: () => "q", inner: { r: () => "r" } };
				const inner = api.d1.d2.d3.w3.inner;
				await api.slothlet.api.reload(reloaded);
				await api.slothlet.api.remove("d1");
				if (readd) await api.slothlet.api.add("d1", v2);
				const state = resolveWrapper(inner)?.____slothletInternal;
				expect(state?.removed).toBe(true);
				// The held node dies with the folder (#1528, decided on #1795): a member read answers undefined and a call throws.
				expect(inner.r).toBeUndefined();
				expect(await attempt(() => inner.r())).toBe("ERR:TypeError");
			});
		}
	}
});

describe.each(CONFIGS)("a written object that contains itself, below a parked folder (#1452) > $name", ({ mode, runtime }) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it("dies with the folder", async () => {
		root = makeTestTmpDirSync("removed-node-nested-write");
		mkdirSync(path.join(root, "d1", "d2", "d3"), { recursive: true });
		writeFileSync(path.join(root, "d1", "d2", "d3", "deep.mjs"), LEAF("deep"));
		api = await slothlet({ base: root, mode, runtime, silent: true, api: { mutations: { add: true, remove: true, reload: true } } });
		expect(await api.d1.d2.d3.deep.f()).toBe("deep");
		const written = { inner: { r: () => "r" } };
		written.self = written;
		written.inner.back = written;
		api.d1.d2.d3.w3 = written;
		const { inner, self } = api.d1.d2.d3.w3;
		const { inner: again } = self;
		await api.slothlet.api.reload("d1.d2");
		await api.slothlet.api.remove("d1");
		expect([inner.r, again.r]).toEqual([undefined, undefined]);
	});
});

describe.each(ALL)("what a written member holds from outside the removed folder stays (#625) > $name", ({ mode, runtime }) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Load a base holding `d1.d2.d3` and a second folder, `other`, outside it.
	 * @returns {Promise<object>} The instance.
	 */
	async function open() {
		root = makeTestTmpDirSync("removed-node-nested-write");
		mkdirSync(path.join(root, "d1", "d2", "d3"), { recursive: true });
		mkdirSync(path.join(root, "other"), { recursive: true });
		writeFileSync(path.join(root, "d1", "d2", "d3", "deep.mjs"), LEAF("deep"));
		writeFileSync(path.join(root, "other", "tool.mjs"), `export const box = { s: () => "s" };\n`);
		api = await slothlet({ base: root, mode, runtime, silent: true, api: { mutations: { add: true, remove: true, reload: true } } });
		expect(await api.d1.d2.d3.deep.f()).toBe("deep");
		expect(await api.other.tool.box.s()).toBe("s");
		return api;
	}

	it("another folder's node, written as a member and inside a written object", async () => {
		await open();
		const box = api.other.tool.box;
		api.d1.d2.d3.w4 = box;
		api.d1.d2.d3.w3 = { ref: box };
		await api.slothlet.api.reload("d1.d2");
		await api.slothlet.api.remove("d1");
		expect([await box.s(), await api.other.tool.box.s()]).toEqual(["s", "s"]);
	});

	it("an object written below the removed folder and outside it too", async () => {
		await open();
		const shared = { inner: { r: () => "r" } };
		api.d1.d2.d3.w3 = shared;
		api.kept = shared;
		const { inner } = api.kept;
		await api.slothlet.api.reload("d1.d2");
		await api.slothlet.api.remove("d1");
		expect([await inner.r(), await api.kept.inner.r()]).toEqual(["r", "r"]);
	});
});
