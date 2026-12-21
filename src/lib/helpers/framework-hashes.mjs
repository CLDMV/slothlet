/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/framework-hashes.mjs
 *	@Date: 2026-12-21T11:28:46-08:00 (1797881326)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T11:56:48-08:00 (1797883008)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The SHA-256 hashes of the source of every file of slothlet's own, by path: what frame placement compares a
 * frame's script with to tell the code of slothlet's files from code compiled under one of their names (#1756).
 * @module @cldmv/slothlet/helpers/framework-hashes
 * @internal
 *
 * @description
 * Here, in the source tree used in development, the list is read from `src/` when this file is evaluated. The build
 * writes the same list into `dist/lib/helpers/framework-hashes.mjs` as data, from the bytes Node loads, so a built
 * package reads nothing from disk to know it.
 *
 * The default export maps a path (relative to the folder holding `lib/`, with `/`) to the hashes a script compiled from
 * that file hashes to: the raw bytes, the text decoded as UTF-8, and the text without a byte-order mark.
 */

import {
	Map,
	MapMethods,
	Processes,
	PrototypeFunctions,
	Reflect,
	Set,
	setToArray,
	SetMethods,
	StringMethods,
	TextDecoder,
	URL
} from "#helpers/intrinsics";

const NODE_FS = Processes.getBuiltinModule("node:fs");
const NODE_CRYPTO = Processes.getBuiltinModule("node:crypto");
const READ_DIR = NODE_FS.readdirSync;
const READ_FILE = NODE_FS.readFileSync;
const CREATE_HASH = NODE_CRYPTO.createHash;
const TEXT_DECODE = PrototypeFunctions.TextDecoder.decode;
const ROOT = new URL("../../", import.meta.url);

/**
 * The SHA-256 of some data.
 * @param {Uint8Array|string} data - The data.
 * @returns {string} The hash in hex.
 * @private
 */
function sha256(data) {
	const hash = Reflect.apply(CREATE_HASH, NODE_CRYPTO, ["sha256"]);
	hash.update(data);
	return hash.digest("hex");
}

/**
 * The hashes a script compiled from a file's bytes hashes to.
 * @param {Uint8Array} bytes - The file's bytes.
 * @returns {Array<string>} The distinct hashes.
 * @private
 */
function hashesOf(bytes) {
	const found = new Set();
	SetMethods.add(found, sha256(bytes));
	SetMethods.add(found, sha256(Reflect.apply(TEXT_DECODE, new TextDecoder(), [bytes])));
	if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) SetMethods.add(found, sha256(bytes.subarray(3)));
	return setToArray(found);
}

/**
 * Read the list from a folder, its subfolders included, `.mjs` files only and this file left out.
 * @param {URL} folder - The folder.
 * @param {string} prefix - The path of the folder from the root.
 * @param {Map<string, Array<string>>} list - The list being made.
 * @returns {void}
 * @private
 */
function readFolder(folder, prefix, list) {
	const entries = Reflect.apply(READ_DIR, NODE_FS, [folder, { withFileTypes: true }]);
	for (let index = 0; index < entries.length; index++) {
		const entry = entries[index];
		const path = `${prefix}${entry.name}`;
		if (entry.isDirectory()) readFolder(new URL(`${entry.name}/`, folder), `${path}/`, list);
		else if (entry.isFile() && StringMethods.endsWith(entry.name, ".mjs") && path !== "lib/helpers/framework-hashes.mjs") {
			MapMethods.set(list, path, hashesOf(Reflect.apply(READ_FILE, NODE_FS, [new URL(entry.name, folder)])));
		}
	}
}

const list = new Map();
readFolder(ROOT, "", list);

export default list;
