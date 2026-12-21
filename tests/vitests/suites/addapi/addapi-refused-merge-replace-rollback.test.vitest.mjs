/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-refused-merge-replace-rollback.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T23:26:08-08:00 (1797837968)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A merge-replace `api.add` that is refused leaves the tree exactly as it was.
 *
 * @description
 * A merge-replace add copies the incoming module's members into the surviving nodes member by
 * member. A copy that reads an accessor runs the module's own getter, and a getter run during the
 * add is refused with permissions on (`PERMISSION_DENIED`) — after the members copied before the
 * read were already written. The refused add must roll those members back, so nothing is
 * half-applied and the removal that follows is a no-op that reads the first module's value.
 * With permissions off the same add is not refused: it composes, and the removal takes the second
 * module's contribution back.
 *
 * Runs across eager/lazy × async/live × permissions on/off.
 *
 * @module tests/vitests/suites/addapi/addapi-refused-merge-replace-rollback
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

// Instance creation plus an add and a remove can exceed the default hook/test timeout on a loaded machine.
vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fixture folders, created next to this test file and removed after the run. Both modules hold the
// same tree `h/{d1,d2,box.mjs}`; the two box files differ only in the value `make` receives.
const testDir = path.join(__dirname, "temp-1602-refused-merge-replace");
const baseDir = path.join(testDir, "base");
const otherDir = path.join(testDir, "other");

/**
 * The box file one module carries: an accessor plus a nested getter over the value it was made with.
 * @param {string} v - The value the box holds.
 * @returns {string} The file's source.
 */
const boxSource = (v) =>
	[
		"export const make = (v) => ({",
		"\t_v: v,",
		"\tdata: v,",
		"\tget v() { return this._v; },",
		"\tget nested() { return { deep: this._v }; }",
		"});",
		`export default make(${JSON.stringify(v)});`,
		""
	].join("\n");

/**
 * Write the two modules the suite mounts.
 * @returns {Promise<void>}
 */
async function setupFixtures() {
	await fs.rm(testDir, { recursive: true, force: true });
	for (const [root, value] of [
		[baseDir, "a"],
		[otherDir, "b"]
	]) {
		await fs.mkdir(path.join(root, "h"), { recursive: true });
		await fs.writeFile(path.join(root, "h", "d1.mjs"), 'export const d1 = () => "d1";\n');
		await fs.writeFile(path.join(root, "h", "d2.mjs"), 'export const d2 = () => "d2";\n');
		await fs.writeFile(path.join(root, "h", "box.mjs"), boxSource(value));
	}
}

beforeAll(setupFixtures);
afterAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["on", "off"].map((perm) => ({ mode, runtime, perm })))
);

describe.each(CONFIGS)(
	"a refused merge-replace add leaves nothing half-applied > $mode / $runtime / permissions $perm",
	({ mode, runtime, perm }) => {
		it("the members the refused add copied are put back, and the removal reads the first module's value", async () => {
			const api = await slothlet({
				base: baseDir,
				mode,
				runtime,
				silent: true,
				...(perm === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {}),
				api: { collision: { mode: { initial: "merge", api: "merge-replace" } }, mutations: { add: true, remove: true } }
			});
			try {
				await api.h;
				let refused = null;
				try {
					await api.slothlet.api.add([], otherDir, { id: "x" });
				} catch (error) {
					refused = error?.code ?? error?.name ?? "threw";
				}
				if (perm === "on") {
					expect(refused).toBe("PERMISSION_DENIED");
					// The refused add rolled the members it copied back: the box is the first module's.
					expect(api.h.box.data).toBe("a");
				} else {
					// With permissions off the same add is not refused: the second module's member wins.
					expect(refused).toBeNull();
					expect(api.h.box.data).toBe("b");
				}
				await api.slothlet.api.remove("x");
				expect(api.h.box.data).toBe("a");
			} finally {
				await api.shutdown();
			}
		});
	}
);
