/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/frozen-kept-folder-held-to-module.test.vitest.mjs
 *	@Date: 2026-12-30T08:00:00-08:00 (1798646400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T10:04:07-08:00 (1798653847)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder a module keeps from `self` is checked against that module, also after the host freezes the
 * api (#1364). A module's hook stashes a folder read off `self`; a function the host calls later reads, writes and
 * calls through it. Every one of those is held to the module's own rules — refused with `PERMISSION_DENIED` for a
 * module the rules deny — whether the folder was kept before the freeze or taken from `self` after it, and whether the
 * read is made before or after the freeze.
 *
 * @description
 * The bug (#1364, seen on bafb107b3): after the host froze the api, a folder taken from `self` after the freeze was
 * checked against the host instead of the module, so a host-called function reading through it got the member a deny
 * rule withheld. Each row keeps the folder at both points and reads, writes and calls through it on both sides of the
 * freeze, expecting the module's rules to decide every one.
 *
 * @module tests/vitests/suites/permissions/frozen-kept-folder-held-to-module
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

/** The caller module is denied the vault folder outright. */
const DENY_VAULT = [{ caller: "kp.**", target: "vault.**", effect: "deny" }];

/**
 * The module's files: a data module under the vault folder, and the module whose hook keeps the folder.
 * @param {string} v - A marker the files answer with, so a wrong read cannot be mistaken for the right one.
 * @returns {Record<string, string>} The files, keyed by their path under the api base.
 */
const FILES = (v) => ({
	"api/vault/data.mjs": `export const secret = "${v}";\nexport function open() {\n\treturn "${v}";\n}\n`,
	"api/kp.mjs": `import { self } from "@cldmv/slothlet/runtime";
export function init() {
	self.slothlet.hook.on("kp.ping:before", () => {
		const vault = self.vault;
		const stash = (globalThis.__keptFolder1364 ??= { n: 0 });
		stash.n++;
		stash["kept" + stash.n] = {
			read: () => vault.data.secret,
			call: () => vault.data.open(),
			write: () => {
				vault.data.extra = 1;
				return "written";
			}
		};
	});
}
export function ping() {}
`
});

/**
 * A read, write or call through a kept folder, or the code that names what it threw.
 * @param {Function} step - The operation.
 * @returns {Promise<string|*>} The answer, or `PERMISSION_DENIED`-style code prefixed `ERR:`.
 */
async function answer(step) {
	try {
		return await step();
	} catch (error) {
		return `ERR:${error?.code ?? error?.constructor?.name}`;
	}
}

describe.each(["async", "live"])("a kept folder is held to its module after the host freezes the api (#1364) > %s", (runtime) => {
	let opened = [];
	let roots = [];
	let stashKey;

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
		if (stashKey !== undefined) delete globalThis[stashKey];
	});

	/**
	 * Build the instance and run the module's hook twice around the freeze, collecting the module-supplied functions
	 * it stashed each time (each closure reads, writes and calls through the folder it kept).
	 * @returns {Promise<{before: object, after: object}>} The stashed closures from before the freeze and after it.
	 */
	async function keptBeforeAndAfter() {
		const root = makeTestTmpDirSync("frozen-kept-folder");
		roots.push(root);
		for (const [file, source] of Object.entries(FILES("v1"))) {
			mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			writeFileSync(path.join(root, file), source);
		}
		const api = await slothlet({
			base: path.join(root, "api"),
			runtime,
			hook: true,
			permissions: { rules: DENY_VAULT },
			silent: true,
			api: { mutations: { freeze: true } }
		});
		opened.push(api);
		stashKey = "__keptFolder1364";
		globalThis[stashKey] = { n: 0 };
		await api.kp.init();
		await api.kp.ping();
		const before = globalThis[stashKey].kept1;
		Object.freeze(api);
		await api.kp.ping();
		const after = globalThis[stashKey].kept2;
		expect(before).toBeTruthy();
		expect(after).toBeTruthy();
		return { before, after };
	}

	it("reads, writes and calls a module left behind are held to the module, before and after the freeze", async () => {
		const { before, after } = await keptBeforeAndAfter();
		// Before the freeze, the kept folder already answers to the module.
		expect(await answer(before.read)).toBe("ERR:PERMISSION_DENIED");
		expect(await answer(before.call)).toBe("ERR:PERMISSION_DENIED");
		expect(await answer(before.write)).toBe("ERR:PERMISSION_DENIED");
		// After the freeze, the function the module left behind before it stays held to the module.
		expect(await answer(before.read)).toBe("ERR:PERMISSION_DENIED");
		expect(await answer(before.call)).toBe("ERR:PERMISSION_DENIED");
		expect(await answer(before.write)).toBe("ERR:PERMISSION_DENIED");
		// The folder the module keeps from `self` after the freeze is held the same way — the #1364 bug answered the
		// function left behind with it as the host's.
		expect(await answer(after.read)).toBe("ERR:PERMISSION_DENIED");
		expect(await answer(after.call)).toBe("ERR:PERMISSION_DENIED");
		expect(await answer(after.write)).toBe("ERR:PERMISSION_DENIED");
	});
});
