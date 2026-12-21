/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-delete-missing.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T00:00:00-08:00 (1797840000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A delete of a key the api root does not hold is recorded as a deletion, and a reload keeps the key
 * deleted (#1717): `delete api.ghost` on an api with no `ghost`, then a `ghost.mjs` that appears and a reload, leaves
 * `ghost` absent, as a delete of a member the api held does. Eager and lazy, async and live.
 *
 * @module tests/vitests/suites/root-placement/root-placement-delete-missing
 */
import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const MATRIX = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(MATRIX)("a delete of a key the api root does not hold survives a reload — $mode / $runtime", ({ mode, runtime }) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it("the key stays absent after a file for it appears and the api reloads", async () => {
		root = makeTestTmpDirSync("root-placement-delete-missing");
		mkdirSync(root, { recursive: true });
		writeFileSync(path.join(root, "present.mjs"), "export const v = 1;\n");
		api = await slothlet({ base: root, mode, runtime, silent: true });
		const plain = { present: 1 };
		expect(delete api.ghost).toBe(true);
		expect(delete plain.ghost).toBe(true);
		writeFileSync(path.join(root, "ghost.mjs"), "export const v = 2;\n");
		await api.slothlet.api.reload();
		expect(Object.hasOwn(api, "ghost")).toBe(false);
		expect(api.ghost).toBeUndefined();
		expect(Object.hasOwn(plain, "ghost")).toBe(false);
	});
});
