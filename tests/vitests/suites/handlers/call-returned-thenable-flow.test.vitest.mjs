/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/call-returned-thenable-flow.test.vitest.mjs
 *	@Date: 2026-12-25T11:04:40-08:00 (1798225480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:04:40-08:00 (1798225480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Where a handed-back thenable's own `then` runs, and as whom (#1369): the flow of whoever awaits it, as in
 * plain JavaScript, with the module that wrote `then` as the caller of what it reads.
 *
 * @module tests/vitests/suites/handlers/call-returned-thenable-flow
 */

import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1369_returned_flow");

// docs/PERMISSIONS.md, `caller.provenance`: a module's function running inside another module's call runs as that
// module with the call as its ceiling, so both have to be allowed. Only `whoami` is open to both.
const RULES = [
	{ caller: "a.**", target: "o.**", effect: "allow" },
	{ caller: "e.**", target: "o.**", effect: "allow" },
	{ caller: "a.**", target: "v.secret", effect: "allow" },
	{ caller: "**", target: "v.whoami", effect: "allow" }
];

/** No hooks, hooks on with none registered, and each kind of hook that reacts. */
const HOOKS = [
	["hooks disabled", false, () => {}],
	["no hook", true, () => {}],
	["an around hook", true, (api) => api.slothlet.hook.on("o.*:around", ({ next }) => next(), { id: "around" })],
	["an after hook", true, (api) => api.slothlet.hook.on("o.*:after", () => {}, { id: "after" })]
];

describe.each(getMatrixConfigs({}))("call-returned thenable flow (#1369): Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	describe.each(HOOKS)("with %s", (_name, enabled, hook) => {
		/**
		 * Load the fixture api.
		 * @param {object} [extra] - Config to add.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load(extra) {
			api = await slothlet({ ...config, ...extra, hook: { enabled }, base: FIXTURE, silent: true });
			await api.o.ping();
			hook(api);
			return api;
		}

		const guarded = () => load({ permissions: { policy: "deny", rules: RULES } });

		it("then sees the run it is awaited in, as plain JavaScript's does", async () => {
			const store = new AsyncLocalStorage();
			const plain = () => ({
				then(resolve) {
					resolve(store.getStore() ?? null);
				}
			});
			let twin;
			store.run("call", () => {
				twin = plain();
			});
			await load();
			let made;
			await api.slothlet.context.run({ user: "call" }, () => {
				made = api.o.user();
			});

			expect(await made).toBe(await twin);
			expect(await api.slothlet.context.run({ user: "later" }, async () => await made)).toBe(
				await store.run("later", async () => await twin)
			);
		});

		// docs/PERMISSIONS.md, "Code a module hands out runs as its definer": the definer is the nearest leaf on the stack.
		it("then reads self as the module that wrote it, not as the one awaiting", async () => {
			await guarded();
			await api.a.hold("peek");

			expect(await api.a.release()).toBe("PERMISSION_DENIED");
			await api.a.hold("who");
			expect(await api.a.release()).toBe("o.who");
		});

		it("a queued callback of then runs as the module that wrote it", async () => {
			await guarded();
			await api.a.hold("later");

			expect(await api.a.release()).toBe("o.later");
			await api.a.hold("later");
			api.slothlet.permissions.rules.add({ caller: "o.**", target: "v.whoami", effect: "deny" });
			expect(await api.a.release()).toBe("PERMISSION_DENIED");
		});

		it("then answers while no rule denies it", async () => {
			await guarded();
			await api.a.hold("who");

			expect(await api.a.release()).toBe("o.who");
		});

		it("a rule added before the await holds for what then reads", async () => {
			await guarded();
			await api.a.hold("who");
			api.slothlet.permissions.rules.add({ caller: "o.**", target: "v.whoami", effect: "deny" });

			expect(await api.a.release()).toBe("PERMISSION_DENIED");
		});

		it("two modules awaiting the same object keep their own limits", async () => {
			await guarded();

			expect(await api.a.read()).toEqual(["shared", "s3cret"]);
			expect(await api.e.read()).toEqual(["shared", "PERMISSION_DENIED"]);
		});
	});
});
