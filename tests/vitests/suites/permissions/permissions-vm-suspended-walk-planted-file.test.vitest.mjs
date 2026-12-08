/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-vm-suspended-walk-planted-file.test.vitest.mjs
 *	@Date: 2026-12-08T03:28:36-08:00 (1796729316)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T03:28:45-08:00 (1796729325)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code compiled with vm under a file name that is not on disk in a module's folder, run while a call of
 * that module is suspended, is placed on no call (#631).
 *
 * @description
 * The live runtime's suspended-call walk decides which call a frame belongs to while a callee is suspended. Code
 * compiled under a made-up file name in the callee's folder was placed on that call by its folder alone, and read the
 * callee's paths. The walk now checks such a frame against the file on disk (and against what the module runner
 * compiled), so code that does not run the file's own source is no one's: it gets no `self` and every read through it
 * is refused. This suite guards that behaviour and is green from the start by design: the check landed with commit
 * 4ef85c62c, after the issue it closes was already fixed on `next`.
 *
 * @module tests/vitests/suites/permissions/permissions-vm-suspended-walk-planted-file
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import vm from "node:vm";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";
import { getMatrixConfigs, TEST_DIRS, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const DIR = TEST_DIRS.API_TEST_SUSPENDED_WALK_PLANTED;

/** Deny by default; the callee's own code reaches the path. */
const RULES = [{ caller: "admin.**", target: "c.**", effect: "allow" }];

/** Code placed by a folder but not running that folder's file's own source is no module's. */
const REFUSALS = ["PERMISSION_DENIED", "CONTEXT_NOT_ACTIVE_SELF"];

/** A file name no file in the callee's folder holds. */
const MADE_UP = path.join(DIR, "api", "admin", "planted.js");

/**
 * Run a call that may refuse, and settle to its value or refusal code.
 * @param {function(): *} invoke - The call.
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 */
async function attempt(invoke) {
	try {
		return { ok: true, value: await invoke() };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error) };
	}
}

describe.each(getMatrixConfigs())(
	"Permissions > code under a made-up file name in a module's folder, run while its call is suspended > $name",
	({ config }) => {
		describe.each(["precise", "fast"])("attribution %s", (attribution) => {
			let api;

			afterEach(async () => {
				if (api) await api.shutdown();
				api = null;
			});

			/**
			 * Build the api with the suspended callee and the path it may reach.
			 * @returns {Promise<object>} The api.
			 */
			const build = async () => {
				api = await slothlet({
					...config,
					base: path.join(DIR, "api"),
					silent: true,
					permissions: { policy: "deny", rules: RULES, caller: { attribution } }
				});
				await api.admin;
				await api.c;
				return api;
			};

			/**
			 * The code the made-up file name carries: it reads the callee's kept path.
			 * @returns {function(): Promise<string>} The planted call.
			 */
			const planted = () => vm.runInThisContext("(self) => () => self.c.probe()", { filename: MADE_UP })(self);

			it("control: the callee's own code reaches the path", async () => {
				await build();
				expect(await api.admin.apply(() => self.c.probe())).toBe("reached");
			});

			it("the code under the made-up file name, run while the call is suspended, is refused", async () => {
				await build();
				const code = planted();
				let release;
				const held = api.admin.hold(new Promise((resolve) => (release = resolve)));
				await new Promise((resolve) => setTimeout(resolve, 0));
				// The planted code runs from a plain timer while the callee's call waits on its gate.
				const outcome = await withSuppressedSlothletErrorOutput(
					() =>
						new Promise((resolve) => {
							setTimeout(() => resolve(attempt(() => code())), 0);
						})
				);
				release();
				await held;
				expect(outcome.ok).toBe(false);
				expect(REFUSALS).toContain(outcome.code);
			});

			it("the same code run while nothing is suspended is refused the same way", async () => {
				await build();
				const code = planted();
				const outcome = await withSuppressedSlothletErrorOutput(() => attempt(() => code()));
				expect(outcome.ok).toBe(false);
				expect(REFUSALS).toContain(outcome.code);
			});
		});
	}
);
