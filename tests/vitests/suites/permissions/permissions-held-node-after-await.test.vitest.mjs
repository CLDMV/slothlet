/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-held-node-after-await.test.vitest.mjs
 *	@Date: 2026-11-29T09:28:51-08:00 (1795973331)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:21-08:00 (1798581141)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A node a module was handed, called by that module's code after a bare `await` with no call waiting for
 * it, is checked as that module's code on both runtimes. On the live runtime no frame below such code names a call,
 * and the code is held to its definer and to every module of the instance (docs/PERMISSIONS.md, "A flow no call
 * waits for"), as `self` already is. The patched boundaries (a promise reaction, a microtask, a timer) carry the
 * caller and are checked too.
 *
 * ```
 * api_tests/api_test_live_held_node/api/
 * ├── own/own.mjs     → value()            (rule: other.** → own.value)
 * ├── other/other.mjs → arm(node), read()   (calls node.value() in every shape)
 * └── open/open.mjs   → arm(node), read()   (no rule names it)
 * ```
 * @module tests/vitests/suites/permissions/permissions-held-node-after-await
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_live_held_node/api");
const OTHER_RULE = [{ caller: "other.**", target: "own.value", effect: "deny" }];
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

const CONFIGS = [];
for (const runtime of ["async", "live"]) for (const mode of ["eager", "lazy"]) CONFIGS.push({ runtime, mode });

for (const { runtime, mode } of CONFIGS) {
	describe(`a held node called after a bare await (${runtime}, ${mode})`, () => {
		/** @type {any} */
		let api = null;
		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		const load = (rules) => slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", policy: "allow", rules } });

		it("answers as the module a rule names, in every shape", async () => {
			api = await load(OTHER_RULE);
			await api.own.value();
			await api.other.arm(api.own);
			await settle();
			expect(await api.other.read()).toEqual({
				sync: "DENY:PERMISSION_DENIED",
				afterAwait: "DENY:PERMISSION_DENIED",
				afterAwaitSelf: "DENY:PERMISSION_DENIED",
				afterAwaitNull: "DENY:PERMISSION_DENIED",
				reaction: "DENY:PERMISSION_DENIED",
				microtask: "DENY:PERMISSION_DENIED",
				timer: "DENY:PERMISSION_DENIED"
			});
		});

		it("answers as before when no rule names anything", async () => {
			api = await load([]);
			await api.own.value();
			await api.open.arm(api.own);
			await settle();
			expect(await api.open.read()).toEqual({ afterAwait: "ALLOW:value" });
		});

		it("answers the host.s own code after its own await", async () => {
			api = await load(OTHER_RULE);
			await api.own.value();
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(await api.own.value()).toBe("value");
		});
	});
}
