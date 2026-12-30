/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-reload-keeps-writes.test.vitest.mjs
 *	@Date: 2026-11-30T11:27:36-08:00 (1796066856)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T23:36:22-08:00 (1796974582)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload keeps what was written onto a module's nodes at runtime, in lazy mode as in eager mode (#707).
 *
 * @description
 * Fixture (written at run time): `holder/deep/inner.mjs` exporting `x` and `read()`, and `holder/holder.mjs` exporting
 * `top()`. Values are written onto `api.holder` and `api.holder.deep.inner`, then the module is reloaded, by path
 * (`api.slothlet.api.reload("holder")`) and in full (`api.slothlet.reload()`). The written members are there after the
 * reload in both modes; in lazy mode they are back once the node has loaded again. `restart()` throws them away.
 * @module tests/vitests/suites/lazy/lazy-reload-keeps-writes
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const ROOT = path.join(process.cwd(), "tmp", "lazy-reload-keeps-writes");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "holder", "deep"), { recursive: true });
	writeFileSync(path.join(BASE, "holder", "holder.mjs"), `export function top() {\n\treturn "top";\n}\n`);
	writeFileSync(path.join(BASE, "holder", "deep", "inner.mjs"), `export const x = 1;\nexport function read() {\n\treturn "read";\n}\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

const reloads = [
	{ name: "api.reload(path)", run: (api) => api.slothlet.api.reload("holder") },
	{ name: "slothlet.reload()", run: (api) => api.slothlet.reload() }
];

/**
 * Write the members the tests look for after a reload.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
async function plant(api) {
	await api.holder.deep.inner;
	api.holder.planted = "on-holder";
	api.holder.deep.inner.planted = 1;
	api.holder.deep.inner.obj = { a: 1 };
	api.holder.deep.inner.fn = () => "fn";
}

describe.each(configs)("a reload keeps runtime writes > $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	describe.each(reloads)("$name", ({ run }) => {
		it("keeps members written onto the module's nodes", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await plant(api);
			await run(api);
			await api.holder.deep.inner;
			expect(api.holder.planted).toBe("on-holder");
			expect(api.holder.deep.inner.planted).toBe(1);
			expect(api.holder.deep.inner.obj).toEqual({ a: 1 });
			expect(api.holder.deep.inner.fn()).toBe("fn");
		});

		it("keeps the module's own members next to them", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await plant(api);
			await run(api);
			expect(await api.holder.deep.inner.read()).toBe("read");
			expect(api.holder.deep.inner.x).toBe(1);
			expect(await api.holder.top()).toBe("top");
		});

		it("lists the written members with the module's own", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await plant(api);
			await run(api);
			await api.holder.deep.inner;
			expect(Object.keys(api.holder.deep.inner).sort()).toEqual(["fn", "obj", "planted", "read", "x"]);
		});

		it("keeps members written onto the api's root", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			api.myProp = "custom";
			api.myObj = { a: 1 };
			api.myFn = () => "mine";
			await run(api);
			expect(api.myProp).toBe("custom");
			expect(api.myObj).toEqual({ a: 1 });
			expect(api.myFn()).toBe("mine");
			expect(await api.holder.top()).toBe("top");
		});

		it("keeps a value written over one of the module's own members", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await api.holder.deep.inner;
			api.holder.deep.inner.x = 5;
			await run(api);
			await api.holder.deep.inner;
			expect(api.holder.deep.inner.x).toBe(5);
			expect(await api.holder.deep.inner.read()).toBe("read");
		});

		it("keeps a write queued on a node that had not loaded", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			api.holder.deep.inner.queued = "q";
			await run(api);
			await api.holder.deep.inner;
			expect(api.holder.deep.inner.queued).toBe("q");
		});

		it("keeps them across a second reload", async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await plant(api);
			await run(api);
			await run(api);
			await api.holder.deep.inner;
			expect(api.holder.deep.inner.planted).toBe(1);
			expect(api.holder.planted).toBe("on-holder");
		});
	});

	it("keeps a member defined at runtime across both reloads (#1291)", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.holder.deep.inner;
		Object.defineProperty(api.holder.deep.inner, "defined", { value: 1, writable: true, enumerable: true, configurable: true });
		await api.slothlet.api.reload("holder");
		await api.holder.deep.inner;
		expect("defined" in api.holder.deep.inner).toBe(true);
		await api.slothlet.reload();
		await api.holder.deep.inner;
		expect("defined" in api.holder.deep.inner).toBe(true);
	});

	it("drops them on restart()", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await plant(api);
		await api.slothlet.restart();
		await api.holder.deep.inner;
		expect(api.holder.planted).toBeUndefined();
		expect(api.holder.deep.inner.planted).toBeUndefined();
	});
});
