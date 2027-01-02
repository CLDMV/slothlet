/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/brand-write-deny-2367-indexed.test.vitest.mjs
 *	@Date: 2026-12-26T17:35:21-08:00 (1798335321)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T17:35:21-08:00 (1798335321)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An indexed write on the built-in data the api hands out is held to the write decision of the member's
 * path: a deny on the member's write holds `ta[0] = 7` the way it holds `ta.fill(...)`, a read like `ta[0]` stays
 * allowed under a write-only deny, the host calling the function itself writes as it may, and a module's own code is
 * held to the plain write's rule for it too (#2367, gap 2).
 *
 * Fixture: `api_tests/api_test_brand_write_deny_2367`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_brand_write_deny_2367");
const BASE = path.join(FIXTURE, "base");
const ADDED = path.join(FIXTURE, "added-a");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const DENY = [{ caller: "**", target: "data.**:write", effect: "deny" }];

describe.each(CONFIGS)(
	"an indexed write on handed-out built-in data is held to the member's write — $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Boot the fixture with one rule set, adding the caller module.
		 * @param {Array<object>|null} rules - The rules, or null for none.
		 * @returns {Promise<void>}
		 */
		async function load(rules) {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: rules ?? [] }
			});
			await api.slothlet.api.add("a", ADDED, { id: "a" });
			// A lazy run hands out built-in data only once its nodes have loaded; every row runs against a
			// loaded tree, so the rows' writes and reads see the same shapes in both modes.
			await api.data.ready();
		}

		/**
		 * The code a write answers, or null when it was accepted.
		 * @param {Function} write - The write to attempt.
		 * @returns {Promise<string|null>} The error's code, or null.
		 */
		async function code(write) {
			try {
				const answered = write();
				if (answered instanceof Promise) await answered;
				return null;
			} catch (error) {
				return error?.code ?? error?.name ?? String(error);
			}
		}

		it("the deny holds the indexed write the way it holds a brand call, and the read stays allowed", async () => {
			await load(DENY);
			const seen = {};
			let run;
			await api.a.caller.go(() => {
				run = (async () => {
					seen.indexed = await code(() => (api.data.store.ta[0] = 7));
					seen.fill = await code(() => api.data.store.ta.fill(9));
					seen.read = await api.data.store.ta[0];
				})();
			});
			await run;
			expect(seen.indexed).toBe("PERMISSION_DENIED");
			expect(seen.fill).toBe("PERMISSION_DENIED");
			expect(seen.read).toBe(1);
			expect([...api.data.store.ta]).toEqual([1, 2, 3]);
		});

		it("with the deny, the host calling the function itself writes the element", async () => {
			await load(DENY);
			const fn = () => {
				api.data.store.ta[0] = 7;
			};
			expect(await code(fn)).toBe(null);
			expect([...api.data.store.ta]).toEqual([7, 2, 3]);
		});

		it("with no rules, the module's own code is held to the plain write's rule for the indexed write", async () => {
			await load(null);
			const seen = {};
			seen.apiIndexed = await code(() => api.a.indexedWriter.apiIndexedWrite(api));
			seen.selfIndexed = await code(() => api.a.indexedWriter.selfIndexedWrite());
			expect(seen.apiIndexed).toBe("LOOSE_SET_NOT_OWNED");
			expect(seen.selfIndexed).toBe("LOOSE_SET_NOT_OWNED");
			expect([...api.data.store.ta]).toEqual([1, 2, 3]);
		});
	}
);
