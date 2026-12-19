/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-concurrent-refusals.test.vitest.mjs
 *	@Date: 2026-12-18T22:14:35-08:00 (1797660875)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:33:41-08:00 (1797662021)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Compiling code from a string stays refused after two reloads of one path run at once, as after one reload
 * (#1565).
 *
 * @description
 * The one-compile allowance a load is given for the file being loaded is that load's own: it can't be used again or
 * borrowed. With the permission system on and the policy deny, a leaf's top-level `new Function`, a later call of the
 * leaf running `new Function`, and a compile under another name than the one the load was compiled under are all
 * refused after the reloads, with the same outcome as after a single reload. Fixture (written to tmp/): `d1/d2/leaf.mjs`.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-concurrent-refusals");
const API = path.join(ROOT, "api");
const REFUSED = { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" };

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });

/**
 * What the leaf's file recorded when it loaded, and what the leaf's calls answer now.
 * @param {object} api - The instance.
 * @returns {Promise<object>} The outcomes.
 */
async function outcomes(api) {
	return {
		top: await api.d1.d2.leaf.topResult(),
		topRenamed: await api.d1.d2.leaf.renamedResult(),
		later: await api.d1.d2.leaf.later(),
		laterRenamed: await api.d1.d2.leaf.laterRenamed()
	};
}

const SOURCE = [
	`import vm from "node:vm";`,
	`const attempt = (run) => {`,
	`\ttry {`,
	`\t\treturn { ok: true, value: run() };`,
	`\t} catch (error) {`,
	`\t\treturn { ok: false, code: error?.code ?? error?.name };`,
	`\t}`,
	`};`,
	`const renamed = () => import.meta.url + (import.meta.url.includes("?") ? "&" : "?") + "renamed=1";`,
	`const loadedTop = attempt(() => new Function("return 7")());`,
	`const loadedRenamed = attempt(() => vm.runInThisContext("7", { filename: renamed() }));`,
	`export const topResult = () => loadedTop;`,
	`export const renamedResult = () => loadedRenamed;`,
	`export const later = () => attempt(() => new Function("return 7")());`,
	`export const laterRenamed = () => attempt(() => vm.runInThisContext("7", { filename: renamed() }));`,
	``
].join("\n");

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(CONFIGS)("an allowance can't be reused or borrowed after concurrent reloads ($mode, $runtime)", ({ mode, runtime }) => {
	it("refuses a top-level and a later compile as after one reload", async () => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.join(API, "d1", "d2"), { recursive: true });
		writeFileSync(path.join(API, "d1", "d2", "leaf.mjs"), SOURCE);
		const api = await slothlet({ base: API, mode, runtime, silent: true, permissions: { mode: "on", policy: "deny", rules: [] } });
		try {
			await api.slothlet.api.reload("d1.d2");
			const single = await outcomes(api);
			expect(single.later).toMatchObject(REFUSED);
			expect(single.laterRenamed).toMatchObject(REFUSED);
			expect(single.top).toMatchObject(REFUSED);
			expect(single.topRenamed).toMatchObject(REFUSED);
			for (let round = 0; round < 5; round++) {
				await Promise.all([api.slothlet.api.reload("d1.d2"), api.slothlet.api.reload("d1.d2")]);
				expect(await outcomes(api)).toEqual(single);
			}
		} finally {
			await api.shutdown();
			rmSync(ROOT, { recursive: true, force: true });
		}
	});
});
