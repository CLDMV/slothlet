/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/framework-hashes.mjs
 *	@Date: 2026-12-21T11:28:46-08:00 (1797881326)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T02:59:14-08:00 (1798023554)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `#helpers/framework-hashes` under the `node` condition: in the source tree used in development, the
 * list is read from `src/` when this file is evaluated, and handed to the host the condition's files share (#2020).
 * The build writes the built copy's list as data from the bytes Node loads, so a built package reads nothing from disk
 * to know it (#1756).
 * @module @cldmv/slothlet/helpers/framework-hashes
 * @internal
 */

import {
	checkFrameworkScript,
	checkHostFrameworkScript,
	frameworkHashCopies,
	useFrameworkHashDiskReader,
	useFrameworkHashes
} from "./framework-hashes-host.mjs";

export * from "./framework-hashes-host.mjs";

// The members of Node's modules the walk reads the tree with, taken when this file loads: the walk runs at this
// file's load for the list, and again for the list on disk whenever a late file of slothlet's own misses the list the
// process loaded — after slothlet loaded, where module code can have replaced a member, so the walk calls these
// copies and none of the live ones.
const loadLanguage = frameworkHashCopies();
const loadProcesses = loadLanguage.processes;
// What the realm holds is asked for once: a realm with no `process`, or one whose `process` has no `getBuiltinModule`
// (a Node before it, a host that is not Node), has no built-ins to read the tree with. The member is called with the
// process as its receiver, through the language's own call taken at load.
const loadBuiltin = loadProcesses === null || loadProcesses === undefined ? null : loadProcesses.getBuiltinModule;
const loadFs = typeof loadBuiltin === "function" ? loadLanguage.functionCall(loadBuiltin, loadProcesses, "node:fs") : null;
const loadCrypto = typeof loadBuiltin === "function" ? loadLanguage.functionCall(loadBuiltin, loadProcesses, "node:crypto") : null;
const createHash = loadCrypto === null || loadCrypto === undefined ? null : loadCrypto.createHash;
const readdirSync = loadFs === null || loadFs === undefined ? null : loadFs.readdirSync;
const readFileSync = loadFs === null || loadFs === undefined ? null : loadFs.readFileSync;

/**
 * Read the hashes of the `.mjs` files of the folder this file's copy holds, its subfolders included and this split's
 * own list file left out, the way the build writes the list into the built copy (#1756). Development only: the built
 * copy's list is data the build wrote from the bytes Node loads, and this is never called there. The built-ins are
 * the copies taken when this file loaded (see the top of this file).
 * @returns {Map<string, Array<string>>} The hashes, by path from the folder holding `lib/`, with `/`.
 * @internal
 *
 * @example
 * frameworkHashesFromSrc(); // the list read from the source tree
 */
function frameworkHashesFromSrc() {
	if (
		createHash === null ||
		createHash === undefined ||
		readdirSync === null ||
		readdirSync === undefined ||
		readFileSync === null ||
		readFileSync === undefined
	)
		return new loadLanguage.Map();
	const language = loadLanguage;
	const sha256 = (data) => createHash("sha256").update(data).digest("hex");
	const hashesOf = (bytes) => {
		const found = [sha256(bytes)];
		const keep = (hash) => {
			if (!language.arrayIncludes(found, hash)) found[found.length] = hash;
		};
		keep(sha256(language.textDecoderDecode(new language.TextDecoder(), bytes)));
		if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) keep(sha256(bytes.subarray(3)));
		return found;
	};
	// The walk is a queue of the folders left to read, not a recursion: a function that calls itself is one the
	// loader's record cannot hold as run where the file loads.
	const hashes = new language.Map();
	const folders = [[new language.URL("../../", import.meta.url), ""]];
	for (let at = 0; at < folders.length; at++) {
		const folder = folders[at][0];
		const prefix = folders[at][1];
		const entries = readdirSync(folder, { withFileTypes: true });
		for (let index = 0; index < entries.length; index++) {
			const entry = entries[index];
			const path = `${prefix}${entry.name}`;
			if (entry.isDirectory()) folders[folders.length] = [new language.URL(`${entry.name}/`, folder), `${path}/`];
			else if (
				entry.isFile() &&
				language.stringEndsWith(language.String(entry.name), ".mjs") &&
				path !== "lib/helpers/framework-hashes.mjs"
			) {
				language.mapSet(hashes, path, hashesOf(readFileSync(new language.URL(entry.name, folder))));
			}
		}
	}
	return hashes;
}

useFrameworkHashes(frameworkHashesFromSrc());

// The list on disk, for the load-time check's upgrade refusal (#1756, #2111): the walk again, over the tree as it is
// on the disk now, read when a late file of slothlet's own misses the list the process loaded, and never on a call
// path. In development the list is not a file the disk holds but the tree itself, so the read is this walk.
const diskLanguage = frameworkHashCopies();
useFrameworkHashDiskReader((path) => diskLanguage.mapGet(frameworkHashesFromSrc(), path));

// The files of the split run the check of their own loads once the list is supplied (#1756): this file's own — the
// list's file, which no list holds and whose check therefore says nothing — and the host file's, whose body ran
// before this one supplied and whose check would have said nothing there. The checks run while the decision is
// open, so a loader that transformed either file stands the comparison down as any other file's does.
checkFrameworkScript();
checkHostFrameworkScript();
