/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/capability-instance-copy-2762.test.vitest.mjs
 *	@Date: 2027-01-02T01:48:57-08:00 (1798883337)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T01:50:21-08:00 (1798883421)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A guarded built-in is judged by the instance whose copy of the file calls it.
 *
 * @description
 * Several instances can load one folder, each with its own copy of every file. An ES module file's location names the
 * instance that loaded it; a CommonJS file's does not, so its copy is told by the scope that loaded the script. Fixture
 * `api_test_1954_handoff`: `topc/topc.cjs` and `rootc.cjs` use `vm.runInThisContext` as they load and bind it, `rootc.cjs`
 * through a CommonJS helper too. A strict instance refuses its own copy's use whether it is the only instance, the first
 * or the second, and no other instance's.
 *
 * @module tests/vitests/suites/permissions/capability-instance-copy-2762
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/** The folder every instance loads. */
const BASE = path.resolve(process.cwd(), "api_tests/api_test_1954_handoff/api");

/** What a refused call answers with. */
const REFUSED = "PERMISSION_CAPABILITY_REFUSED";

/** Permissions on, with no rule opening a capability. */
const STRICT = Object.freeze({ policy: "allow", rules: [] });

/** Permissions on, with the capability opened for the two CommonJS files. */
const OPENED = Object.freeze({
	policy: "allow",
	rules: [
		{ caller: "rootc.**", target: "capability:code", effect: "allow" },
		{ caller: "topc.**", target: "capability:code", effect: "allow" }
	]
});

/** What every use in the two files gives when it is refused, and when it runs. */
const ALL = (answer) => ({ rootc: answer, rootcBound: answer, helper: answer, helperBound: answer, topc: answer, topcBound: answer });

/** One configuration per mode and runtime of the shared matrix. */
const CONFIGS = [];
for (const entry of getMatrixConfigs()) {
	const { mode, runtime } = entry.config;
	if (!CONFIGS.some((c) => c.mode === mode && c.runtime === runtime)) CONFIGS.push({ mode, runtime });
}

/**
 * What calling something gave.
 * @param {function(): *} call - The call to make.
 * @returns {string} `ran:<value>`, or the error's code.
 */
const attempt = (call) => {
	try {
		return `ran:${call()}`;
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};

/**
 * What each use in the two CommonJS files gave: as the file loaded, and bound then and called by the host now.
 * @param {object} api - The api.
 * @returns {Promise<object>} The answers.
 */
async function uses(api) {
	return {
		rootc: await api.rootc.atTop,
		rootcBound: attempt(await api.rootc.handed),
		helper: await api.rootc.helperAtTop,
		helperBound: attempt(await api.rootc.helperHanded),
		topc: await api.topc.atTop,
		topcBound: attempt(await api.topc.handed)
	};
}

describe.each(CONFIGS)(
	"Permissions > a guarded built-in is judged by the instance whose copy calls it > $mode/$runtime",
	({ mode, runtime }) => {
		const started = [];

		afterEach(async () => {
			delete globalThis.__I2762_KEPT;
			delete globalThis.__I2762_DURING;
			for (const api of started.splice(0)) await shutdownTestApi(api);
		});

		/**
		 * Start an instance of the folder.
		 * @param {object} [permissions] - Its permissions.
		 * @returns {Promise<object>} The api.
		 */
		async function start(permissions) {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
			started.push(api);
			return api;
		}

		it("the only instance, strict: a CommonJS file's own use as it loads is refused", async () => {
			expect(await uses(await start(STRICT))).toEqual(ALL(REFUSED));
		});

		it("a second strict instance is refused as the first is", async () => {
			const first = await uses(await start(STRICT));
			expect([first, await uses(await start(STRICT))]).toEqual([ALL(REFUSED), ALL(REFUSED)]);
		});

		it("an instance with no permissions runs beside one strict instance, started before or after it", async () => {
			const before = await uses(await start());
			const strict = await uses(await start(STRICT));
			const after = await uses(await start());
			expect([before, strict, after]).toEqual([ALL("ran:2"), ALL(REFUSED), ALL("ran:2")]);
		});

		it("an instance with no permissions runs while only a strict one is up", async () => {
			await uses(await start(STRICT));
			expect(await uses(await start())).toEqual(ALL("ran:2"));
		});

		it("an instance whose rules open the capability runs while only a strict one is up", async () => {
			await uses(await start(STRICT));
			expect(await uses(await start(OPENED))).toEqual(ALL("ran:2"));
		});

		it("a strict instance and one with no permissions started together each keep their own answer", async () => {
			const [strict, open] = await Promise.all([start(STRICT), start()]);
			expect(await Promise.all([uses(strict), uses(open)])).toEqual([ALL(REFUSED), ALL("ran:2")]);
		});

		it("a strict instance's function the host calls while another instance's file loads stays refused", async () => {
			globalThis.__I2762_KEPT = [];
			const strict = await start(STRICT);
			await strict.saved.ready();
			const [kept] = globalThis.__I2762_KEPT;
			const answers = [];
			globalThis.__I2762_DURING = () => answers.push(kept());
			const open = await start();
			await open.rootc.atTop;
			expect(answers).toEqual([REFUSED]);
		});

		it.each([
			["alone", false],
			["beside an instance with no permissions", true]
		])("a function of the copy a full reload replaced stays refused while the new copy loads, %s", async (_where, beside) => {
			globalThis.__I2762_KEPT = [];
			const strict = await start(STRICT);
			await strict.saved.ready();
			const [kept] = globalThis.__I2762_KEPT;
			if (beside) await uses(await start());
			const answers = [];
			globalThis.__I2762_DURING = () => answers.push(kept());
			await strict.slothlet.reload();
			await strict.rootc.atTop;
			expect(answers).toEqual([REFUSED]);
		});
	}
);
