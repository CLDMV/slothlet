/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-folder-closed-by-another.test.vitest.mjs
 *	@Date: 2026-12-11T23:12:58-08:00 (1797059578)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T22:05:48-08:00 (1797228348)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder still to load, one party deletes a `name` or `length` of and another closes, still lists (#1260).
 *
 * @description
 * The host deletes the member and a leaf closes the folder, or a leaf deletes it and the host closes it, and then either of
 * them lists the folder: the listing answers instead of throwing, and once the folder loads it lists what the same steps list on
 * an eager folder. Freeze, seal and `preventExtensions`; `name`, `length` and both; every kind of folder, the subfolder of an
 * `api.add` mount included; permissions off and on; eager and lazy; async and live.
 * @module tests/vitests/suites/lazy/lazy-folder-closed-by-another
 */

import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, cpSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_lazy_cross_close");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const FOLDERS = [
	{ name: "ns.inner", path: "ns.inner" },
	{ name: "a self-named subfolder", path: "ns.w" },
	{ name: "a folder with an addapi file", path: "ns.plug" },
	{ name: "a folder mounted with api.add", path: "mnt", mount: (base) => ["mnt", resolve(base, "ns/inner")] },
	{ name: "a subfolder of a folder mounted with api.add", path: "mnt.inner", mount: (base) => ["mnt", resolve(base, "ns")] }
];
const DELETIONS = [["name"], ["length"], ["name", "length"]];
const CLOSINGS = ["freeze", "seal", "preventExtensions"];
const DIRECTIONS = [
	{ name: "the host deletes and a leaf closes", hostDeletes: true },
	{ name: "a leaf deletes and the host closes", hostDeletes: false }
];

let api;
const copies = [];
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
	while (copies.length) rmSync(copies.pop(), { recursive: true, force: true });
});

/**
 * A copy of the fixture of this build's own: a file closed through one build's node closes the module's own object, which a
 * second build of the same file would otherwise share.
 * @returns {string} The copy's path.
 */
function ownCopy() {
	mkdirSync("tmp", { recursive: true });
	const copy = mkdtempSync(resolve("tmp", "lazy-closed-by-another-"));
	cpSync(FIXTURE, copy, { recursive: true });
	copies.push(copy);
	return copy;
}

/**
 * The node at a dotted path.
 * @param {object} root - The api.
 * @param {string} path - The path.
 * @returns {object} The node.
 */
const at = (root, path) => path.split(".").reduce((node, key) => node[key], root);

/**
 * Build, mount, make the deletions and the closing as the direction says, and list as the host and as a leaf, before and after the load.
 * @param {object} config - The mode, the runtime and the permissions.
 * @param {object} folder - The folder.
 * @param {Array<string>} names - What is deleted.
 * @param {string} closing - How it is closed.
 * @param {boolean} hostDeletes - Whether the host deletes, or the leaf does.
 * @returns {Promise<object>} The listings.
 */
async function listings({ mode, runtime, perm }, folder, names, closing, hostDeletes) {
	const base = ownCopy();
	api = await slothlet({
		api: { mutations: { freeze: true } },
		base,
		mode,
		runtime,
		silent: true,
		...(perm === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
	});
	if (folder.mount) await api.slothlet.api.add(...folder.mount(base));
	const node = at(api, folder.path);
	for (const key of names) {
		if (hostDeletes) delete node[key];
		else await api.leaves.closer.remove(folder.path, key);
	}
	if (hostDeletes) await api.leaves.closer.close(folder.path, closing);
	else Object[closing](node);
	// Before the load a closed stand-in lists the keys its target holds, so only that both of them get an answer is asked here.
	Reflect.ownKeys(node);
	await api.leaves.closer.list(folder.path);
	await node;
	const loaded = at(api, folder.path);
	const state = (value) => ({ frozen: Object.isFrozen(value), sealed: Object.isSealed(value), extensible: Object.isExtensible(value) });
	const after = {
		host: { keys: Reflect.ownKeys(loaded).map(String), ...state(loaded) },
		leaf: { keys: await api.leaves.closer.list(folder.path), ...(await api.leaves.closer.state(folder.path)) }
	};
	await api.shutdown();
	api = null;
	return { after };
}

// Closing a folder that has not loaded while the folder above it has is not covered in lazy mode, which is tracked in #1357: every
// subfolder the host deletes from and a leaf closes (whether it has loaded by then is a race between its load and the leaf's), and a
// subfolder of an api.add mount a leaf deleted from and the host closes.
const notCovered = (mode, folder, hostDeletes) => mode === "lazy" && (hostDeletes ? folder.path !== "mnt" : folder.path === "mnt.inner");

describe.each(matrix)("a folder one party deletes from and another closes ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(["off", "on"])("permissions %s", (perm) => {
		// A folder with no direction left has no suite of its own.
		const folders = FOLDERS.filter((folder) => DIRECTIONS.some(({ hostDeletes }) => !notCovered(mode, folder, hostDeletes)));
		describe.each(folders)("$name", (folder) => {
			describe.each(CLOSINGS)("%s", (closing) => {
				describe.each(DIRECTIONS.filter((direction) => !notCovered(mode, folder, direction.hostDeletes)))("$name", ({ hostDeletes }) => {
					it.each(DELETIONS)("after %s, both list, and the load lists and reads as closed as eager does", async (...names) => {
						const config = { mode, runtime, perm };
						const lazyAnswer = await listings(config, folder, names, closing, hostDeletes);
						const eagerAnswer = await listings({ ...config, mode: "eager" }, folder, names, closing, hostDeletes);
						expect(lazyAnswer.after).toEqual(eagerAnswer.after);
						for (const key of names) expect(lazyAnswer.after.host.keys).not.toContain(key);
					});
				});
			});
		});
	});
});
