/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-unloaded.test.vitest.mjs
 *	@Date: 2026-12-12T05:40:42-08:00 (1797082842)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T01:25:58-08:00 (1797672358)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Closing a folder that has not loaded yet is refused with `API_STRUCTURE_CLOSE_REFUSED`, in eager and lazy
 * mode alike, whoever deletes `name` or `length` and whoever closes; the folder stays open and lists, describes and takes
 * writes as an open folder does, before and after it loads (#1357). The rows here close the unloaded folder itself, which
 * the stand-in refuses; a close of a path below it is the load's to judge and is not pinned here (#1357).
 * @module tests/vitests/suites/proxies/api-structure-close-unloaded
 */

import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, cpSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_unloaded");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const FOLDERS = [
	{ name: "a top-level folder", path: "ns" },
	{ name: "a folder mounted with api.add", path: "mnt", mount: (base) => ["mnt", resolve(base, "ns/inner")] }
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
	await api?.slothlet?.shutdown?.();
	api = null;
	while (copies.length) rmSync(copies.pop(), { recursive: true, force: true });
});

/**
 * A copy of the fixture of this row's own: a file closed through one build's node would otherwise close the module's own
 * object, which a second build of the same file shares.
 * @returns {string} The copy's path.
 */
function ownCopy() {
	mkdirSync("tmp", { recursive: true });
	const copy = mkdtempSync(resolve("tmp", "structure-close-unloaded-"));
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
 * What a node reads as, closed or not.
 * @param {object} value - The node.
 * @returns {{frozen: boolean, sealed: boolean, extensible: boolean}} Its state.
 */
const stateOf = (value) => ({ frozen: Object.isFrozen(value), sealed: Object.isSealed(value), extensible: Object.isExtensible(value) });

const OPEN = { frozen: false, sealed: false, extensible: true };

describe.each(CONFIGS)("closing a folder that has not loaded ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each([
		["off", undefined],
		["on", { mode: "on", policy: "allow", rules: [] }]
	])("permissions %s", (_label, permissions) => {
		const load = async (base) => (api = await slothlet({ base, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) }));

		describe.each(FOLDERS)("$name", (folder) => {
			describe.each(CLOSINGS)("%s", (closing) => {
				describe.each(DIRECTIONS)("$name", ({ hostDeletes }) => {
					it.each(DELETIONS)(
						"after deleting %s the closing is refused, and the folder reads as an open one before and after the load",
						async (...names) => {
							const base = ownCopy();
							await load(base);
							if (folder.mount) await api.slothlet.api.add(...folder.mount(base));
							const node = at(api, folder.path);
							for (const key of names) {
								if (hostDeletes) expect(delete node[key]).toBe(true);
								else expect(await api.leaves.closer.remove(folder.path, key)).toBe(true);
							}
							let refused;
							try {
								if (hostDeletes) await api.leaves.closer.close(folder.path, closing);
								else Object[closing](node);
							} catch (error) {
								refused = error.code;
							}
							// The node this suite closes is the unloaded one itself: its own stand-in refuses the closing at the
							// call, in lazy mode as in eager mode. A close of a path below an unloaded folder is the load's to
							// judge — it stays queued and the load takes it where it lands (#1357) — and no row here closes one.
							expect(refused).toBe("API_STRUCTURE_CLOSE_REFUSED");
							expect(stateOf(node)).toEqual(OPEN);
							await node;
							const loaded = at(api, folder.path);
							expect(stateOf(loaded)).toEqual(OPEN);
							expect(await api.leaves.closer.state(folder.path)).toEqual(OPEN);
							loaded.mine = 1;
							expect(delete loaded.mine).toBe(true);
						}
					);
				});
			});
		});

		describe("the issue's snippets", () => {
			it.each(["length", "name"])(
				"preventExtensions of a folder, then a write of `%s`, is refused and then accepted as on an open folder",
				async (key) => {
					await load(ownCopy());
					expect(() => Object.preventExtensions(api.ns)).toThrow(expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" }));
					api.ns[key] = 4;
					await api.ns;
					expect(api.ns[key]).toBe(4);
				}
			);

			it("sealing a folder, then listing it, lists the open folder's keys before and after the load", async () => {
				await load(ownCopy());
				expect(() => Object.seal(api.ns)).toThrow(expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" }));
				const before = Reflect.ownKeys(api.ns).map(String);
				await api.ns;
				const after = Reflect.ownKeys(api.ns).map(String);
				for (const keys of [before, after])
					expect(keys.filter((key) => ["length", "name"].includes(key) || key.startsWith("Symbol("))).toEqual([]);
			});
		});
	});
});
