/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-merge-replace-add-and-remove.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T15:42:06-08:00 (1797896526)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A merge-replace `api.add` over a module with accessors composes with permissions on or off, and its removal restores the first module.
 *
 * @description
 * A merge-replace add copies the incoming module's members into the surviving nodes by descriptor, so no getter of either module runs
 * during the add and permissions on do not refuse it. The second module's members win while it is mounted, and the removal that follows
 * reads the first module's value again, with the owner of each member in step with its value.
 *
 * Runs across eager/lazy × async/live × permissions on/off.
 *
 * @module tests/vitests/suites/addapi/addapi-merge-replace-add-and-remove
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fixture folders, created next to this test file and removed after the run. Both modules hold the
// same tree `h/{d1,d2,box.mjs}`; the two box files differ only in the value `make` receives.
const testDir = path.join(__dirname, "temp-1602-merge-replace");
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
	"a merge-replace add composes and its removal restores the first module > $mode / $runtime / permissions $perm",
	({ mode, runtime, perm }) => {
		it("the add composes, and the removal reads the first module's value", async () => {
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
				// No getter runs during the add, so permissions on do not refuse it: it composes as it does with them off.
				expect(refused).toBeNull();
				expect(api.h.box.data).toBe("b");
				await api.slothlet.api.remove("x");
				expect(api.h.box.data).toBe("a");
			} finally {
				await api.shutdown();
			}
		});
	}
);

// The second suite: the same two modules with a member only the incoming one has (`extra`) ahead of the accessor.
const stateDir = path.join(__dirname, "temp-1602-merge-state");
const stateBase = path.join(stateDir, "base");
const stateOther = path.join(stateDir, "other");

/**
 * The box one module carries in the second suite.
 * @param {string} v - The value the box holds.
 * @param {boolean} extra - Whether the box also holds the member only the incoming module has.
 * @returns {string} The file's source.
 */
const stateBox = (v, extra) =>
	[
		"export default {",
		...(extra ? [`\textra: ${JSON.stringify(`${v}x`)},`] : []),
		`\t_v: ${JSON.stringify(v)},`,
		`\tdata: ${JSON.stringify(v)},`,
		"\tget v() { return this._v; },",
		"\tget nested() { return { deep: this._v }; }",
		"};",
		""
	].join("\n");

describe.each(CONFIGS.filter(({ perm }) => perm === "on"))(
	"an add in each in-place arm leaves value and owner in step, and the removal restores both > $mode / $runtime",
	({ mode, runtime }) => {
		beforeAll(async () => {
			await fs.rm(stateDir, { recursive: true, force: true });
			for (const [root, value, extra] of [
				[stateBase, "a", false],
				[stateOther, "b", true]
			]) {
				await fs.mkdir(path.join(root, "h"), { recursive: true });
				await fs.writeFile(path.join(root, "h", "d1.mjs"), 'export const d1 = () => "d1";\n');
				await fs.writeFile(path.join(root, "h", "box.mjs"), stateBox(value, extra));
			}
		});
		afterAll(async () => {
			await fs.rm(stateDir, { recursive: true, force: true });
		});

		it.each(["merge-replace", "merge"])("%s", async (arm) => {
			const api = await slothlet({
				base: stateBase,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [] },
				api: { collision: { mode: { initial: "merge", api: arm } }, mutations: { add: true, remove: true } }
			});
			try {
				await api.h;
				// The host's own view of the tree: reads are not checked for it, and the owner of a member comes from the stack.
				const ownership = resolveWrapper(api.h).____slothlet.handlers.ownership;
				const owner = (member) => ownership?.getCurrentOwner(`h.box.${member}`)?.moduleID ?? null;
				const base = { _v: owner("_v"), data: owner("data") };
				// No getter runs during the add, so permissions on do not refuse it, in either arm: a refusal would end the row here.
				await api.slothlet.api.add([], stateOther, { id: "x" });
				// Written out per arm: merge-replace takes the second module's value, merge keeps the first's. The second module
				// owns a member exactly when it holds its value.
				const data = arm === "merge-replace" ? "b" : "a";
				const owned = arm === "merge-replace" ? "x" : base.data;
				expect(api.h.box.data).toBe(data);
				expect(owner("data")).toBe(owned);
				expect(owner("_v")).toBe(arm === "merge-replace" ? "x" : base._v);
				expect(api.h.box.extra).toBe("bx");
				expect(owner("extra")).toBe("x");
				await api.slothlet.api.remove("x");
				expect(api.h.box.data).toBe("a");
				expect(owner("_v")).toBe(base._v);
				expect(owner("data")).toBe(base.data);
				expect(api.h.box.extra).toBeUndefined();
				expect(owner("extra")).toBeNull();
			} finally {
				await api.shutdown();
			}
		});
	}
);
