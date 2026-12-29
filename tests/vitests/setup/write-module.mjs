/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/write-module.mjs
 *	@Date: 2026-12-29T13:34:49-08:00 (1798580089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:06:03-08:00 (1798581963)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A promise-based fixture writer for suites that lay modules down with await.
 * @module tests/vitests/setup/write-module
 */

import { dirname } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";

/**
 * Write a module file, creating its folder.
 * @param {string} filePath - The file's path.
 * @param {string} code - What the file holds.
 * @returns {Promise<void>} Resolved once the file is written.
 */
export async function writeModule(filePath, code) {
	await mkdir(dirname(filePath), { recursive: true });
	await writeFile(filePath, code);
}

import { writeFileSync } from "node:fs";

/**
 * Write a one-function leaf module that answers a fixed value.
 * @param {string} file - The file's path.
 * @param {string} name - The exported function's name.
 * @param {string} value - What the function answers.
 * @returns {void}
 */
export function writeLeaf(file, name, value) {
	writeFileSync(file, `export function ${name}() {\n\treturn "${value}";\n}\n`);
}

import fs from "node:fs";
import path from "node:path";

/**
 * Write a fixture file below one root, creating its folder.
 * @param {string} root - The fixture root.
 * @param {string} rel - Path below the root.
 * @param {string} text - File contents.
 * @returns {void}
 */
export function put(root, rel, text) {
	fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
	fs.writeFileSync(path.join(root, rel), text);
}

/**
 * Write the ns/data.mjs fixture below one directory.
 * @param {string} dir - The fixture root.
 * @returns {Promise<string>} The directory written into.
 */
export async function writeBase(dir) {
	await mkdir(path.join(dir, "ns"), { recursive: true });
	await writeFile(path.join(dir, "ns", "data.mjs"), "export default {\n\tkeep: 1\n};\n", "utf8");
	return dir;
}
