/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/build/build-framework-hashes.mjs
 *	@Date: 2026-12-21T11:17:41-08:00 (1797880661)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T12:03:35-08:00 (1797883415)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Writes `dist/lib/helpers/framework-hashes.mjs`: the SHA-256 hashes of every `.mjs` file of the built package, by path,
 * as the data frame placement compares a frame's script with (#1756). It runs as the last step of the build, after
 * minifying and after every rewrite of `dist/`, so each hash is of the bytes Node loads. The file lists every other
 * `.mjs` file under `dist/` and not itself, and the build fails when one is missing from the list.
 *
 * Usage:
 *   node tools/build/build-framework-hashes.mjs [distFolder]
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dist = path.resolve(process.argv[2] ?? path.join(root, "dist"));
const target = path.join(dist, "lib", "helpers", "framework-hashes.mjs");
const own = "lib/helpers/framework-hashes.mjs";

/**
 * The hashes a script compiled from a file's bytes hashes to: the raw bytes, the text decoded as UTF-8, and the text
 * without a byte-order mark.
 * @param {Buffer} bytes - The file's bytes.
 * @returns {Array<string>} The distinct hashes.
 */
function hashesOf(bytes) {
	const hash = (data) => createHash("sha256").update(data).digest("hex");
	const found = new Set([hash(bytes), hash(new TextDecoder().decode(bytes))]);
	if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) found.add(hash(bytes.subarray(3)));
	return [...found];
}

/**
 * List every `.mjs` file under a folder, as paths from the dist folder with `/`.
 * @param {string} folder - The folder.
 * @param {string} prefix - The folder's path from dist.
 * @param {Array<string>} out - The list being made.
 * @returns {Array<string>} The list.
 */
function listFiles(folder, prefix, out) {
	for (const entry of readdirSync(folder, { withFileTypes: true })) {
		const at = `${prefix}${entry.name}`;
		if (entry.isDirectory()) listFiles(path.join(folder, entry.name), `${at}/`, out);
		else if (entry.isFile() && entry.name.endsWith(".mjs")) out.push(at);
	}
	return out;
}

if (!existsSync(dist)) {
	console.error(`❌ build:framework-hashes: ${dist} does not exist`);
	process.exit(1);
}
const files = listFiles(dist, "", [])
	.filter((file) => file !== own)
	.sort();
const lines = [];
for (const file of files) lines.push(`\t[${JSON.stringify(file)}, ${JSON.stringify(hashesOf(readFileSync(path.join(dist, file))))}]`);
const text = `/**
 * @fileoverview The SHA-256 hashes of every file of slothlet's own, by path, written by the build from the bytes the files
 * hold (#1756). Frame placement compares a frame's script with them.
 * @module @cldmv/slothlet/helpers/framework-hashes
 * @internal
 */
export default new Map([
${lines.join(",\n")}
]);
`;
writeFileSync(target, text);

// The list must name every file it stands for: read it back against the folder.
const written = readFileSync(target, "utf8");
const missing = files.filter((file) => !written.includes(`[${JSON.stringify(file)},`));
if (missing.length > 0) {
	console.error(`❌ build:framework-hashes: missing from the list: ${missing.join(", ")}`);
	process.exit(1);
}
console.log(`✅ build:framework-hashes: ${files.length} files`);
