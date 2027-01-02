/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-lazy-unloaded-node-change.test.vitest.mjs
 *	@Date: 2026-12-26T21:26:17-08:00 (1798349177)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:14-08:00 (1798825574)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's change to a node it may not read beneath is refused before the node has loaded (#2379).
 *
 * Deleting or replacing a node takes over every member beneath it, so it is held to the read of each (`docs/PERMISSIONS.md`:
 * "there is no write without the read"). In eager mode, and in lazy mode once the node has loaded, that walk refuses a
 * module a node whose member it may not read. In lazy mode with the node not loaded yet the same change was accepted: the
 * members beneath it were nothing the write check could see, so the deny rule naming one of them never ran.
 *
 * Fixture: `api_tests/api_test_2379_lazy_unloaded_node_write` — `ns/deep/` holding `inner.mjs` and `aside.mjs`, `mod/` the
 * caller module. The rule denies `mod` the read of `ns.deep.inner.label`.
 */
import { describe, it, expect, afterEach } from "vitest";
import slothletInstance from "@cldmv/slothlet";

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682). These cases run this file's own code
 * inside module calls; under vitest vite transforms it, so it cannot be verified as the host's own source and
 * provenance would refuse it. Host code inside module calls with provenance on is covered under Node's own loader by
 * provenance-host-code.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);
import { API_TEST_BASE, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { resolve } from "node:path";

const BASE = resolve(API_TEST_BASE, "api_test_2379_lazy_unloaded_node_write");
const RULES = [{ caller: "mod.**", target: "ns.deep.inner.label", effect: "deny" }];

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a node's change held to the members beneath it, before it has loaded (#2379) — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the fixture with the issue's deny rule and load `ns.deep` first when asked.
		 * @param {string} mode - The instance's mode.
		 * @param {boolean} loadFirst - Whether the node is loaded before the module's change.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (mode, loadFirst) => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: RULES } });
			if (loadFirst) await api.ns.deep;
			return api;
		};

		/**
		 * Run one of the caller module's changes, reporting `"done"` or the error code it was refused with. A call
		 * through a module that has not loaded yet is applied once it has, so the call is awaited: what it answers is
		 * the change's own outcome, and a refusal the module's code met is the rejection the await reports.
		 * @param {function(): *} change - The change.
		 * @returns {Promise<string>} The outcome.
		 */
		const outcome = async (change) => {
			try {
				await change();
				return "done";
			} catch (error) {
				return error?.code ?? String(error);
			}
		};

		it.each([
			["eager", "eager", false],
			["lazy, the node loaded", "lazy", true],
			["lazy, nothing loaded yet", "lazy", false]
		])("refuses deleting the node — %s", async (_label, mode, loadFirst) => {
			await withSuppressedSlothletErrorOutput(async () => {
				const instance = await boot(mode, loadFirst);
				expect(await outcome(() => instance.mod.del())).toBe("PERMISSION_DENIED");
				// The refusal leaves the node as it was: the deletion is not queued behind the load either.
				expect(await instance.ns.deep).toBeDefined();
				expect((await instance.ns.deep.inner).label).toBe("file");
			});
		});

		it.each([
			["eager", "eager", false],
			["lazy, the node loaded", "lazy", true],
			["lazy, nothing loaded yet", "lazy", false]
		])("refuses replacing the node — %s", async (_label, mode, loadFirst) => {
			await withSuppressedSlothletErrorOutput(async () => {
				const instance = await boot(mode, loadFirst);
				expect(await outcome(() => instance.mod.replace())).toBe("PERMISSION_DENIED");
				expect(await instance.ns.deep).toBeDefined();
				expect((await instance.ns.deep.inner).label).toBe("file");
			});
		});

		it.each([
			["eager", "eager", false],
			["lazy, nothing loaded yet", "lazy", false]
		])("holds the member beneath the node to its own rule in every state (control) — %s", async (_label, mode, loadFirst) => {
			await withSuppressedSlothletErrorOutput(async () => {
				const instance = await boot(mode, loadFirst);
				expect(await outcome(() => instance.mod.writeLabel())).toBe("PERMISSION_DENIED");
				expect(await outcome(() => instance.mod.deleteLabel())).toBe("PERMISSION_DENIED");
				expect((await instance.ns.deep.inner).label).toBe("file");
			});
		});

		it("lets a change no rule beneath the node refuses through (control)", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const instance = await slothlet({
					base: BASE,
					mode: "lazy",
					runtime,
					silent: true,
					permissions: { mode: "on", policy: "allow", rules: [] }
				});
				expect(await outcome(() => instance.mod.del())).toBe("done");
				// The deletion the rules permit takes effect once the node loads (#653).
				expect(await instance.ns.deep).toBeUndefined();
				await instance.slothlet.shutdown();
			});
		});
	}
);
