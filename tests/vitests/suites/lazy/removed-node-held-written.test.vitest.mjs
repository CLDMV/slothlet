/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/removed-node-held-written.test.vitest.mjs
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
 * @fileoverview A node the runtime wrote, held across a reload and a remove, dies with the folder (#1452, #1528).
 *
 * @description
 * A value the runtime wrote below a folder, held by the caller, is removed with the folder and dies with it: delete
 * follows remove() everywhere, plain data too (#1528, decided on #1795). A call through the held reference throws a
 * TypeError and a data read answers undefined, in lazy mode as in eager mode. It never forwards to whatever is written
 * at its path afterwards: the old reference never reads the new value, and the new value never reads what was written
 * through the old reference. The answers of lazy mode are compared with an eager twin that makes the same steps.
 *
 * @module tests/vitests/suites/lazy/removed-node-held-written
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} ${runtime}` })));
const LEAF = (value) => `export function f() {\n\treturn "${value}";\n}\n`;

/** What a nested value is made of, and how it is read, for each shape. */
const SHAPES = {
	deep: { make: (tag) => ({ q: () => `q${tag}`, inner: { r: () => `r${tag}` } }), read: (ref) => ref.r() },
	array: { make: (tag) => ({ q: () => `q${tag}`, inner: [`a${tag}`] }), read: (ref) => ref[0] },
	fn: {
		make: (tag) => ({
			q: () => `q${tag}`,
			inner: Object.assign(function () {
				return `f${tag}`;
			}, {})
		}),
		read: (ref) => ref()
	}
};

describe.each(CONFIGS)("a node the runtime wrote, held across a reload and a remove (#1452, #1528) > $name", ({ mode, runtime }) => {
	let opened = [];
	const roots = [];

	afterEach(async () => {
		for (const instance of opened) await instance.slothlet.shutdown();
		opened = [];
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	});

	/**
	 * Build `d1/d2/leaf.mjs`, `d1/d2/d3/deep.mjs` and a v2 `d2/leaf.mjs`.
	 * @param {string} m - The instance mode.
	 * @param {boolean} permissions - Whether permissions are on.
	 * @returns {Promise<{api: object, v2: string}>} The instance and the v2 folder.
	 */
	async function open(m, permissions) {
		const root = makeTestTmpDirSync("removed-node-held-written");
		roots.push(root);
		const base = path.join(root, "base");
		const v2 = path.join(root, "v2");
		mkdirSync(path.join(base, "d1", "d2", "d3"), { recursive: true });
		mkdirSync(path.join(v2, "d2"), { recursive: true });
		writeFileSync(path.join(base, "d1", "d2", "leaf.mjs"), LEAF("v1"));
		writeFileSync(path.join(base, "d1", "d2", "d3", "deep.mjs"), LEAF("deep"));
		writeFileSync(path.join(v2, "d2", "leaf.mjs"), LEAF("v2"));
		const api = await slothlet({
			base,
			mode: m,
			runtime,
			silent: true,
			api: { mutations: { add: true, remove: true, reload: true } },
			...(permissions ? { permissions: { mode: "on" } } : {})
		});
		opened.push(api);
		return { api, v2 };
	}

	/**
	 * Report what a call answers, or the name of what it threw.
	 * @param {Function} step - The call.
	 * @returns {Promise<*>} The answer.
	 */
	async function attempt(step) {
		try {
			return await step();
		} catch (error) {
			return `ERR:${error?.code ?? error?.constructor?.name}`;
		}
	}

	/**
	 * The steps of the reload-remove-write case: write a value, hold it, reload, remove the folder, add it again, write a new
	 * value at the same path and read through both references.
	 * @param {string} m - The instance mode.
	 * @param {string} shape - The shape.
	 * @param {string} reloaded - The path that is reloaded.
	 * @returns {Promise<Array<*>>} The old reference's read, the new value's read of the old write, the old reference's read of the new write.
	 */
	async function forwarding(m, shape, reloaded) {
		const { api, v2 } = await open(m, false);
		await api.d1.d2.leaf.f();
		await api.d1.d2.d3.deep.f();
		const { make, read } = SHAPES[shape];
		api.d1.d2.d3.w3 = make("");
		const inner = api.d1.d2.d3.w3.inner;
		await api.slothlet.api.reload(reloaded);
		await api.slothlet.api.remove("d1");
		await api.slothlet.api.add("d1", v2);
		api.d1.d2.d3 = { w3: make("2") };
		const fresh = api.d1.d2.d3.w3.inner;
		const before = await attempt(() => read(inner));
		const marks = [];
		try {
			inner.old = 1;
		} catch {
			// A removed node may refuse the write: what it refuses is not seen through the new value either way.
		}
		try {
			fresh.nu = 2;
		} catch {
			// The new value takes writes as any value does.
		}
		marks.push(fresh.old, inner.nu);
		return [before, ...marks];
	}

	for (const shape of Object.keys(SHAPES)) {
		for (const reloaded of ["d1.d2", "d1"]) {
			it(`the old reference never reads the new value and the new value never reads its writes: ${shape}, reload ${reloaded}`, async () => {
				const answer = await forwarding(mode, shape, reloaded);
				const eager = await forwarding("eager", shape, reloaded);
				expect(answer).toEqual(eager);
				expect(answer[1]).toBeUndefined();
				expect(answer[2]).toBeUndefined();
			});
		}
	}

	for (const permissions of [false, true]) {
		it(`a node written under a folder that is reloaded and removed dies with it: permissions ${permissions ? "on" : "off"}`, async () => {
			const { api } = await open(mode, permissions);
			await api.d1.d2.leaf.f();
			api.d1.d2.d3.w3 = { q: () => "q" };
			const w3 = api.d1.d2.d3.w3;
			await api.slothlet.api.reload("d1.d2");
			await api.slothlet.api.remove("d1");
			expect(await attempt(() => w3.q())).toBe("ERR:TypeError");
		});

		it(`a node written after a reload of d1 dies once d1 is removed: permissions ${permissions ? "on" : "off"}`, async () => {
			const { api } = await open(mode, permissions);
			await api.d1.d2.leaf.f();
			await api.slothlet.api.reload("d1");
			api.d1.post = { p: () => "p" };
			const post = api.d1.post;
			await api.slothlet.api.remove("d1");
			expect(await attempt(() => post.p())).toBe("ERR:TypeError");
		});
	}
});
