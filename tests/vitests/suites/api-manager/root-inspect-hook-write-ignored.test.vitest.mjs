/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/root-inspect-hook-write-ignored.test.vitest.mjs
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
 * @fileoverview A hook written on the api root decides util.inspect's output, as a defined one does (#1381).
 *
 * @description
 * The issue's repro: `api[util.inspect.custom] = fn` lands — `api[sym]()` answers — but util.inspect prints the
 * whole api, and a define after the write is ignored the same way. The rows run the four orders of write, define
 * and delete against a plain object's rule (the last write decides, a delete puts the print back) on an object
 * root and a function root.
 * @module tests/vitests/suites/api-manager/root-inspect-hook-write-ignored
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
			base = await writeBase(path.join("tmp", "root-inspect-hook-write-ignored", `${mode}-${runtime}-${process.pid}-${Date.now()}`));
			api = await slothlet({ base, mode, runtime, silent: true });
		});

		afterEach(async () => {
			await api?.shutdown?.();
			api = undefined;
			if (base !== undefined) await rm(base, { recursive: true, force: true });
			base = undefined;
		});

		it("a written hook decides the print", async () => {
			api[util.inspect.custom] = () => "Z";
			expect(api[util.inspect.custom]()).toBe("Z");
			expect(util.inspect(api)).toBe("Z");
		});

		it("a defined hook decides the print", async () => {
			Object.defineProperty(api, util.inspect.custom, { value: () => "Y", writable: true, configurable: true });
			expect(util.inspect(api)).toBe("Y");
		});

		it("a define after a write takes over the print", async () => {
			api[util.inspect.custom] = () => "Z";
			Object.defineProperty(api, util.inspect.custom, { value: () => "Y", writable: true, configurable: true });
			expect(util.inspect(api)).toBe("Y");
		});

		it("a write after a define takes over the print", async () => {
			Object.defineProperty(api, util.inspect.custom, { value: () => "Y", writable: true, configurable: true });
			api[util.inspect.custom] = () => "Z";
			expect(util.inspect(api)).toBe("Z");
		});

		it("deleting a written hook puts the print back", async () => {
			const before = util.inspect(api);
			api[util.inspect.custom] = () => "Z";
			expect(delete api[util.inspect.custom]).toBe(true);
			expect(util.inspect(api)).toBe(before);
		});

		it("deleting a defined hook puts the print back", async () => {
			const before = util.inspect(api);
			Object.defineProperty(api, util.inspect.custom, { value: () => "Y", writable: true, configurable: true });
			expect(delete api[util.inspect.custom]).toBe(true);
			expect(util.inspect(api)).toBe(before);
		});

		it("an enumerable hook decides the print", async () => {
			Object.defineProperty(api, util.inspect.custom, { value: () => "Y", enumerable: true, writable: true, configurable: true });
			expect(util.inspect(api)).toBe("Y");
		});
	});
}

runRows(writeObjBase, "a hook written on an object root (#1381) > $name");
runRows(writeFnBase, "a hook written on a function root (#1381) > $name");
