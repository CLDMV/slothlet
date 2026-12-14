/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/handed-reference-closure.test.vitest.mjs
 *	@Date: 2026-12-13T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closure of a module that uses a reference the host handed it is refused the same in every mode (#1476).
 *
 * @description
 * The host reads `api.vault` or `api.vault.get`, before or after `vault` has loaded, and hands it to module `alpha`, which
 * wraps it in a closure and leaves the closure on a global. A rule denying `alpha` the vault refuses the closure whoever runs
 * it: a node's own function is a call of that node however it is reached, and a read through a node the host handed in is
 * checked against the module that reads it. Eager and lazy, async and live give the same answer; with no rule the value is
 * read in every mode.
 *
 * @module tests/vitests/suites/permissions/handed-reference-closure
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} ${runtime}` })));

const FILES = {
	"alpha/alpha.mjs":
		"export function give(ref) {\n\tglobalThis.__handedProbe = () => ref();\n}\nexport function giveRead(ref) {\n\tglobalThis.__handedProbe = () => ref.setting;\n}\n",
	"vault/vault.mjs": 'export function get() {\n\treturn "SECRET";\n}\nexport const setting = "VAL";\n'
};

/**
 * What the closure answers: the value, or the code of what it threw.
 * @returns {Promise<string>} The answer.
 */
async function probe() {
	try {
		return await globalThis.__handedProbe();
	} catch (error) {
		return `threw ${error?.code ?? error?.constructor?.name}`;
	}
}

describe.each(CONFIGS)("a closure over a reference the host handed in (#1476) - $name", ({ mode, runtime }) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		delete globalThis.__handedProbe;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Build the instance, with the deny rule on or no rule.
	 * @param {boolean} rule - Whether alpha is denied the vault.
	 * @returns {Promise<object>} The instance.
	 */
	async function build(rule) {
		root = makeTestTmpDirSync("handed-reference-closure");
		for (const [rel, text] of Object.entries(FILES)) {
			mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
			writeFileSync(path.join(root, rel), text);
		}
		const permissions = rule
			? { policy: "allow", rules: [{ caller: "alpha.**", target: "vault.**", effect: "deny" }] }
			: { policy: "allow" };
		api = await slothlet({ mode, runtime, base: root, silent: true, permissions });
		return api;
	}

	for (const loaded of [false, true]) {
		const when = loaded ? "after vault loaded" : "before vault loaded";

		it(`${when}: the host hands api.vault, alpha's closure reads it, and is refused`, async () => {
			await build(true);
			await api.alpha.give(() => 1);
			if (loaded) await api.vault.get();
			await api.alpha.giveRead(api.vault);
			expect(await probe()).toBe("threw PERMISSION_DENIED");
		});

		it(`${when}: the host hands api.vault.get, alpha's closure calls it, and is refused`, async () => {
			await build(true);
			await api.alpha.give(() => 1);
			if (loaded) await api.vault.get();
			await api.alpha.give(api.vault.get);
			expect(await probe()).toBe("threw PERMISSION_DENIED");
		});

		it(`${when}: with no rule the closure reads and calls in every mode`, async () => {
			await build(false);
			await api.alpha.give(() => 1);
			if (loaded) await api.vault.get();
			await api.alpha.giveRead(api.vault);
			expect(await probe()).toBe("VAL");
			await api.alpha.give(api.vault.get);
			expect(await probe()).toBe("SECRET");
		});
	}
});
