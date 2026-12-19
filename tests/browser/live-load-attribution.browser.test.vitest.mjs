/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/live-load-attribution.browser.test.vitest.mjs
 *	@Date: 2026-12-12T06:51:24-08:00 (1797087084)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T14:53:24+00:00 (1797260004)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's async function that resumes after an `await` while a lazy folder is loading is that
 * module's code, in a real browser.
 *
 * @description
 * Fixture `api_test_live_load_attribution_browser`: module `x` waits, then reads the vault; module `y` is a folder
 * whose load takes 150 ms. The host reads `y` (the load starts), and `x.late` resumes while it is in flight. The
 * answers are the ones the same call gives with no load in flight: `x` is refused the vault when its rules deny it,
 * and allowed when its rules permit it.
 *
 * @module tests/browser/live-load-attribution.browser
 */

import { describe, it, expect } from "vitest";
import { env } from "./helpers/browser-env.mjs";

const FIXTURE = "api_tests/api_test_live_load_attribution_browser";
const FILES = ["vault/vault.mjs", "x/x.mjs", "y/y.mjs"];

const SETS = {
	denied: { policy: "allow", rules: [{ caller: "x.**", target: "vault.**", effect: "deny" }] },
	permitted: {
		policy: "deny",
		rules: ["vault", "vault.**", "y", "y.**"].map((target) => ({ caller: "x.**", target, effect: "allow" }))
	}
};
const EXPECTED = {
	denied: { identity: "x.late", denied: "PERMISSION_DENIED(x.late)" },
	permitted: { identity: "x.late", denied: "allowed" }
};

/**
 * Compose the fixture, lazy and live, and use `x` once so nothing of it is loading.
 * @param {string} set - A key of SETS.
 * @returns {Promise<object>} The api.
 */
async function boot(set) {
	const api = await env.compose({
		fixture: FIXTURE,
		root: "api",
		files: FILES,
		options: { mode: "lazy", runtime: "live", permissions: SETS[set] }
	});
	await api.vault;
	await api.x.late();
	return api;
}

describe("browser: a module's resumed call while a lazy folder loads", () => {
	describe.each(["denied", "permitted"])("%s", (set) => {
		it.each([
			["no load in flight", false],
			["the host started the load", true]
		])("%s", async (title, hostStarts) => {
			const api = await boot(set);
			try {
				if (hostStarts) void api.y.value;
				const out = await api.x.late();
				expect({ identity: out.identity.split(":").pop(), denied: out.denied }).toEqual(EXPECTED[set]);
			} finally {
				await api.shutdown();
			}
		});
	});

	it("the host's own call meanwhile runs as the host", async () => {
		const api = await boot("denied");
		try {
			const load = api.y.value;
			await new Promise((resolve) => setTimeout(resolve, 20));
			expect(await api.vault.get()).toBe("s");
			expect(await load).toBe("loaded");
		} finally {
			await api.shutdown();
		}
	});
});
