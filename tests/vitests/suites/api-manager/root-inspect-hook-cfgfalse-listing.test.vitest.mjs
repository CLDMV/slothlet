/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/root-inspect-hook-cfgfalse-listing.test.vitest.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:00:00-08:00 (1797062400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Listing the api root after a hook defined with configurable: false lists the keys, the hook
 * included, as a plain object does (#1382).
 *
 * @description
 * The issue's repro: `Object.defineProperty(api, util.inspect.custom, { value, configurable: false })` and then
 * `Reflect.ownKeys(api)` throws — the proxy's ownKeys trap result does not include the hook the target holds — and
 * `Object.keys` and `Object.getOwnPropertyDescriptors` throw the same way. Plain JS lists the keys, the hook
 * included. The rows capture the listing before the define and compare after it: the keys gain exactly the hook,
 * nothing else changes, and a non-configurable symbol that is not the hook lists fine.
 * @module tests/vitests/suites/api-manager/root-inspect-hook-cfgfalse-listing
 */
import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/**
 * An object-root base: a folder with one member file.
 * @param {string} dir - The base directory to write.
 * @returns {Promise<string>} The base path.
 */
async function writeObjBase(dir) {
	await mkdir(path.join(dir, "ns"), { recursive: true });
	await writeFile(path.join(dir, "ns", "one.mjs"), "export const one = 1;\n", "utf8");
	return dir;
}

/**
 * A function-root base: the default root function and one member file.
 * @param {string} dir - The base directory to write.
 * @returns {Promise<string>} The base path.
 */
async function writeFnBase(dir) {
	await mkdir(dir, { recursive: true });
	await writeFile(path.join(dir, "root.mjs"), "export default function root() { return 1; }\n", "utf8");
	await writeFile(path.join(dir, "one.mjs"), "export const one = 1;\n", "utf8");
	return dir;
}

/**
 * The rows, per root shape.
 * @param {(dir: string) => Promise<string>} writeBase - Writes the instance base.
 * @param {string} title - The describe title.
 * @returns {void}
 */
function runRows(writeBase, title) {
	describe.each(getMatrixConfigs({}))(title, ({ mode, runtime }) => {
		/** @type {string|undefined} The instance base this test wrote. */
		let base;
		/** @type {object|undefined} The instance. */
		let api;

		beforeEach(async () => {
			base = await writeBase(path.join("tmp", "root-inspect-hook-cfgfalse-listing", `${mode}-${runtime}-${process.pid}-${Date.now()}`));
			api = await slothlet({ base, mode, runtime, silent: true });
		});

		afterEach(async () => {
			await api?.shutdown?.();
			api = undefined;
			if (base !== undefined) await rm(base, { recursive: true, force: true });
			base = undefined;
		});

		it("ownKeys after a non-configurable hook lists the keys, the hook included", async () => {
			const plainKeys = Reflect.ownKeys(api);
			const plainStringKeys = Object.keys(api);
			Object.defineProperty(api, util.inspect.custom, { value: () => "Y", configurable: false });
			const keys = Reflect.ownKeys(api);
			expect(keys.length).toBe(plainKeys.length + 1);
			expect(keys).toContain(util.inspect.custom);
			for (const key of plainKeys) expect(keys).toContain(key);
			expect(Object.keys(api)).toEqual(plainStringKeys);
		});

		it("getOwnPropertyDescriptors after a non-configurable hook lists it as defined", async () => {
			// The baseline is the descriptors form: on a function root the descriptors list the function's own
			// non-configurable `length`/`name`/`prototype`, which `Object.keys` on the api does not — the plain
			// function lists them too.
			const plainDescriptors = Object.getOwnPropertyDescriptors(api);
			Object.defineProperty(api, util.inspect.custom, { value: () => "Y", configurable: false });
			const descriptors = Object.getOwnPropertyDescriptors(api);
			expect(descriptors[util.inspect.custom]?.configurable).toBe(false);
			expect(Object.keys(descriptors)).toEqual(Object.keys(plainDescriptors));
		});

		it("a non-configurable symbol that is not the hook lists fine", async () => {
			const other = Symbol("other");
			const plainKeys = Reflect.ownKeys(api);
			Object.defineProperty(api, other, { value: () => "S", configurable: false });
			const keys = Reflect.ownKeys(api);
			expect(keys.length).toBe(plainKeys.length + 1);
			expect(keys).toContain(other);
		});

		it("util.inspect after a hook defined with configurable: false prints as it did before the define", async () => {
			const before = util.inspect(api);
			Object.defineProperty(api, util.inspect.custom, { configurable: false });
			expect(util.inspect(api)).toBe(before);
		});
	});
}

runRows(writeObjBase, "listing the root after a non-configurable hook (#1382) > $name");
runRows(writeFnBase, "listing a function root after a non-configurable hook (#1382) > $name");
