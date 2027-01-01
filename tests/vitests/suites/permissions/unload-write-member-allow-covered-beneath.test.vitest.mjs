/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/unload-write-member-allow-covered-beneath.test.vitest.mjs
 *	@Date: 2026-12-28T20:41:35-08:00 (1798519295)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:48-08:00 (1798825608)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member write to another module's unloaded node that a covering allow answers for (#2379).
 *
 * A member write whose path lies strictly beneath the node the start-up scan stopped at is a member write, not a
 * takeover of the node: when an allow covers the write and reaches beneath it, the allow answers for the write and
 * every read it takes over, so the write is admitted before the node has loaded instead of waiting for it. Whether
 * the member the write lands on turns out to hold a private member of its module is still the file's to answer
 * (#260), so the admitted write is made as a queued change: it is made through the loaded node's own check once the
 * node loads, which gives eager's answer — landing where eager lands, refused with `LAZY_WRITE_REFUSED` where eager
 * refuses. A write to a private member's own path is refused at the write in every state: module privacy is absolute
 * (#260), and what the ownership registry records beneath the node is known before the load.
 *
 * Fixtures: `api_tests/api_test_2379_lazy_takeover_targets` — `mod/` the caller; `api_tests/api_test_2379_lazy_private_member/foreign`
 * — the module `api.add` mounts, whose `pl/a.mjs` holds no private member and whose `selfn/selfn.mjs` brings `cfg`
 * holding the private `__s`, beside `box/inner.mjs` holding the private export `__x`.
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothletInstance from "@cldmv/slothlet";
import { API_TEST_BASE, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682): these cases run this file's own code
 * inside module calls, which vitest's runner transforms, so provenance would refuse it.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

const BASE = resolve(API_TEST_BASE, "api_test_2379_lazy_takeover_targets");
// The module `api.add` mounts is the `foreign/` folder itself: a mount whose root holds one entry composes that
// entry eagerly, and the rows here need the mount's own folders to be nodes that have not loaded.
const FOREIGN = resolve(API_TEST_BASE, "api_test_2379_lazy_private_member", "foreign");
// The covering write allow every row runs under: it covers the write and reaches beneath it, so a member write's
// question the rules answer is answered by it now.
const RULES = [{ caller: "mod.**", target: "foreign.**:write", effect: "allow" }];

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a member write to another module's unloaded node under a covering allow (#2379) — $runtime",
	({ runtime }) => {
		/** The api of the row in flight. @type {object|null} */
		let api = null;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the fixture in the mode asked, with the covering allow, and mount the foreign module.
		 * @param {string} mode - The instance's mode ("eager" or "lazy").
		 * @param {boolean} [diagnostics=false] - Whether warnings are recorded, for the rows that read them.
		 * @returns {Promise<object>} The api.
		 */
		const boot = async (mode, diagnostics = false) => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(diagnostics ? { diagnostics: true } : {}),
				permissions: { mode: "on", policy: "allow", rules: RULES }
			});
			await api.slothlet.api.add("foreign", FOREIGN, { id: "foreign" });
			return api;
		};

		/**
		 * Run one of the caller module's changes, reporting `"done"` or the error code it was refused with.
		 * @param {object} instance - The api.
		 * @param {string} op - The caller module's export to run.
		 * @returns {Promise<string>} The outcome.
		 */
		const outcome = async (instance, op) => {
			try {
				await instance.mod[op]();
				return "done";
			} catch (error) {
				return error?.code ?? String(error);
			}
		};

		/**
		 * The `WARNING_LAZY_WRITE_REFUSED` warnings an instance has recorded, as `path`/`operation` pairs.
		 * @param {object} instance - The api.
		 * @returns {Array<{path: string[], operation: string}>} The warnings.
		 */
		const refusedWarnings = (instance) =>
			instance.slothlet.warnings
				.get()
				.filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")
				.map((warning) => ({ path: warning.details?.path, operation: warning.details?.operation }));

		it("a member beneath another module's unloaded file that the allow answers for is admitted, and lands as eager does", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const eager = await boot("eager");
				expect(await outcome(eager, "addForeignPlANu")).toBe("done");
				expect(eager.foreign.pl.a.nu).toBe(1);

				// Admitted before the node has loaded, where the takeover of the node itself would wait for it.
				const lazy = await boot("lazy");
				expect(await outcome(lazy, "addForeignPlANu")).toBe("done");
				await lazy.foreign.pl.a;
				expect(lazy.foreign.pl.a.nu).toBe(1);
			});
		});

		it("a member write that would take a private member of the file's over is refused once the node has loaded, as eager does", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const eager = await boot("eager");
				expect(await outcome(eager, "putForeignSelfnCfg")).toBe("PERMISSION_DENIED");
				const eagerCfg = JSON.stringify(eager.foreign.selfn.cfg);

				// Admitted before the node has loaded, and made through the loaded node's own check once it has: the
				// file's member stands, the refusal names the write in a warning, and the write made now answers as
				// eager does.
				const lazy = await boot("lazy", true);
				expect(await outcome(lazy, "putForeignSelfnCfg")).toBe("done");
				await lazy.foreign.selfn;
				expect(JSON.stringify(lazy.foreign.selfn.cfg)).toBe(eagerCfg);
				expect(refusedWarnings(lazy)).toEqual([{ path: ["foreign", "selfn"], operation: "set" }]);
				expect(await outcome(lazy, "putForeignSelfnCfg")).toBe("PERMISSION_DENIED");
			});
		});

		it("a member delete that would take a private member of the file's over is refused once the node has loaded, as eager does", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const eager = await boot("eager");
				expect(await outcome(eager, "delForeignSelfnCfg")).toBe("PERMISSION_DENIED");
				const eagerCfg = JSON.stringify(eager.foreign.selfn.cfg);

				const lazy = await boot("lazy", true);
				expect(await outcome(lazy, "delForeignSelfnCfg")).toBe("done");
				await lazy.foreign.selfn;
				expect(JSON.stringify(lazy.foreign.selfn.cfg)).toBe(eagerCfg);
				expect(refusedWarnings(lazy)).toEqual([{ path: ["foreign", "selfn"], operation: "deleteProperty" }]);
				expect(await outcome(lazy, "delForeignSelfnCfg")).toBe("PERMISSION_DENIED");
			});
		});

		it("a write to a private member's own path is refused at the write in every state, as eager does", async () => {
			await withSuppressedSlothletErrorOutput(async () => {
				const eager = await boot("eager");
				expect(await outcome(eager, "delForeignX")).toBe("PERMISSION_DENIED");

				const before = await boot("lazy");
				expect(await outcome(before, "delForeignX")).toBe("PERMISSION_DENIED");

				const loaded = await boot("lazy");
				await loaded.foreign.box;
				expect(await outcome(loaded, "delForeignX")).toBe("PERMISSION_DENIED");
			});
		});
	}
);
