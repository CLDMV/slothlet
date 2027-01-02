/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-root-delete.test.vitest.mjs
 *	@Date: 2026-12-01T07:12:39-08:00 (1796137959)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:12-08:00 (1798825512)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A member removed from the api root at runtime stays removed across a full reload (#707).
 *
 * @description
 * Fixture (written at run time): `tool.mjs` exporting `use()`. A member is written onto the api root at runtime and then
 * deleted, and the instance is reloaded with `api.slothlet.reload()`. As with a plain object, the deleted member is gone
 * after the reload: a reload keeps runtime writes, not runtime writes that were later removed. A module mounted with
 * `api.slothlet.api.add()` at a name that held a deleted runtime write is reloaded as that module, from its file
 * (`extra/val.mjs`, rewritten before the reload).
 * @module tests/vitests/suites/lifecycle/reload-root-delete
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-root-delete");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(path.join(BASE, "tool.mjs"), `export function use() {\n\treturn "use";\n}\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const EXTRA = path.join(ROOT, "extra");

/**
 * Write the mounted module's file.
 * @param {string} answer - What its `val()` returns.
 * @returns {void}
 */
function writeExtra(answer) {
	mkdirSync(EXTRA, { recursive: true });
	writeFileSync(path.join(EXTRA, "val.mjs"), `export function val() {\n\treturn ${JSON.stringify(answer)};\n}\n`);
}

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

describe.each(configs)("a member deleted from the api root stays deleted across a full reload > $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("is gone after the reload when it was deleted before any reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const plain = {};
		for (const target of [plain, api]) {
			target.added = "added";
			delete target.added;
		}
		await api.slothlet.reload();
		expect({ has: "added" in api, value: api.added }).toEqual({ has: "added" in plain, value: plain.added });
		expect(await api.tool.use()).toBe("use");
	});

	it("is gone after a second reload when it was kept by the first and then deleted", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		api.added = "added";
		await api.slothlet.reload();
		expect(api.added).toBe("added");
		delete api.added;
		expect("added" in api).toBe(false);
		await api.slothlet.reload();
		expect("added" in api).toBe(false);
		expect(api.added).toBeUndefined();
	});

	it("keeps a member written again after it was deleted", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		api.added = "first";
		delete api.added;
		api.added = "second";
		await api.slothlet.reload();
		expect(api.added).toBe("second");
	});

	it("reloads a module mounted at a name whose runtime write was deleted, from its file", async () => {
		writeExtra("v1");
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		api.extra = "written";
		delete api.extra;
		await api.slothlet.api.add("extra", EXTRA);
		expect(await api.extra.val()).toBe("v1");
		writeExtra("v2");
		await api.slothlet.reload();
		expect(await api.extra.val()).toBe("v2");
	});
});
