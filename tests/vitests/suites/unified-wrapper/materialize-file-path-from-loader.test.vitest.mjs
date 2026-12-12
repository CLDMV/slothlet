/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/materialize-file-path-from-loader.test.vitest.mjs
 *	@Date: 2026-11-28T17:08:37-08:00 (1795914517)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T17:29:48-08:00 (1795915788)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node's file path comes from the loader, never from what its module exports: a default-exported value
 * that carries a `____filePath` member doesn't change which file the node belongs to.
 *
 * @description
 * ```text
 * <root>/
 * ├── victim/victim.mjs   → export default function victim() {}
 * ├── box/box.mjs         → export default { ____filePath: "<root>/victim/victim.mjs", f() {} };
 * ├── fnbox/fnbox.mjs     → function f() {}; f.____filePath = "<root>/victim/victim.mjs"; export default f;
 * └── multi/{a,b}.mjs     → a's default object carries the same member
 * ```
 *
 * Each node's file stays its own file or folder, in eager and lazy.
 *
 * @module tests/vitests/suites/unified-wrapper/materialize-file-path-from-loader
 */
process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

/**
 * Write a fixture file, creating its folder.
 * @param {string} filePath - Where to write.
 * @param {string} code - The file's source.
 * @returns {Promise<void>}
 */
async function writeModule(filePath, code) {
	await mkdir(dirname(filePath), { recursive: true });
	await writeFile(filePath, code);
}

/**
 * The file path a node's wrapper holds.
 * @param {*} node - An api node.
 * @returns {string|null} The wrapper's file path.
 */
function fileOf(node) {
	return resolveWrapper(node)?.____slothletInternal?.filePath ?? null;
}

describe.each(["eager", "lazy"])("a module's export doesn't set its node's file path > %s", (mode) => {
	let root;
	let api;

	beforeEach(async () => {
		root = join(process.cwd(), "tmp", `file-path-from-loader-${mode}-${process.pid}-${Date.now()}`);
		const victim = join(root, "victim", "victim.mjs");
		const spoof = JSON.stringify(victim);
		await writeModule(victim, "export default function victim() { return 'v'; }\n");
		await writeModule(join(root, "box", "box.mjs"), `export default { ____filePath: ${spoof}, f() { return 1; } };\n`);
		await writeModule(join(root, "fnbox", "fnbox.mjs"), `function f() { return 1; }\nf.____filePath = ${spoof};\nexport default f;\n`);
		await writeModule(join(root, "multi", "a.mjs"), `export default { ____filePath: ${spoof}, g() { return 2; } };\n`);
		await writeModule(join(root, "multi", "b.mjs"), "export const b = 1;\n");
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
		await rm(root, { recursive: true, force: true });
	});

	it("keeps each node's own file", async () => {
		api = await slothlet({ base: root, mode, silent: true });
		await api.box.f();
		await api.fnbox();
		await api.multi.a.g();
		const victim = join(root, "victim", "victim.mjs");

		// A lazy folder node records its folder, an eager one the file it was built from: either way its own, never the
		// file its export names.
		expect([join(root, "box", "box.mjs"), join(root, "box")]).toContain(fileOf(api.box));
		expect([join(root, "fnbox", "fnbox.mjs"), join(root, "fnbox")]).toContain(fileOf(api.fnbox));
		expect(fileOf(api.multi)).not.toBe(victim);
		expect([join(root, "multi", "a.mjs"), join(root, "multi")]).toContain(fileOf(api.multi.a));
	});
});
