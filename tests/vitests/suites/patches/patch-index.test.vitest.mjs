/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/patches/patch-index.test.vitest.mjs
 *	@Date: 2026-11-30T21:14:45-08:00 (1796102085)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:50:32-08:00 (1796104232)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The generated index of `src/lib/patches/`: it lists every declaration file in the folder, in file-name
 * order, each a valid declaration named after its file, and the generator's check passes on the committed index.
 */

import path from "node:path";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect } from "vitest";
import declarations from "#patches/index";

const FOLDER = path.join(process.cwd(), "src", "lib", "patches");

/**
 * The declaration files in the folder, as the generator lists them.
 * @returns {string[]} Their names, without extension, sorted.
 */
function filesInFolder() {
	return readdirSync(FOLDER, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith(".mjs") && entry.name !== "index.mjs")
		.map((entry) => entry.name.slice(0, -".mjs".length))
		.sort();
}

describe("Patches > index", () => {
	it("lists every declaration file in the folder, in file-name order", () => {
		expect(declarations.map((declaration) => declaration.name)).toEqual(filesInFolder());
	});

	it("is frozen, and so is every declaration in it", () => {
		expect(Object.isFrozen(declarations)).toBe(true);
		for (const declaration of declarations) expect(Object.isFrozen(declaration)).toBe(true);
	});

	it("gives every declaration its own order", () => {
		const orders = declarations.map((declaration) => declaration.order);
		expect(new Set(orders).size).toBe(orders.length);
	});

	it("is what the generator writes for the folder", () => {
		const result = spawnSync(process.execPath, [path.join(process.cwd(), "tools", "build", "build-patch-index.mjs"), "--check"], {
			encoding: "utf8"
		});
		expect(result.stderr).toBe("");
		expect(result.status).toBe(0);
	});
});
