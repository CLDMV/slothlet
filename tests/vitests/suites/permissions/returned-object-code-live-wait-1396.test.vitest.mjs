/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/returned-object-code-live-wait-1396.test.vitest.mjs
 *	@Date: 2026-12-30T12:21:50-08:00 (1798662110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T12:30:50-08:00 (1798662650)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code in an object a module returned is the module's on the live runtime too, also while another
 * module call is still waiting (#1396): a deny on the module's caller against the vault holds the vault call the
 * object's getter makes through `self`.
 *
 * Fixture: `api_tests/api_test_1396_returned_object_live` — `e/act.mjs` returns an object whose `val` getter makes
 * the vault call through `self` and records what it answered in `seen`; `o/act.mjs` a call that waits; `v/vault`
 * the vault the rule denies.
 * @module tests/vitestests/suites/permissions/returned-object-code-live-wait-1396
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_1396_returned_object_live");

const DENY = [{ caller: "e.**", target: "v.vault.**", effect: "deny" }];

describe.each(["live", "async"])("code in an object a module returned is the module's on %s (#1396)", (runtime) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture with the deny, read the returned object's getter inside a run while another module call
	 * waits or not, and answer what the vault call the getter's code makes recorded.
	 * @param {boolean} waiting - Whether a module call is started and left waiting before the read.
	 * @returns {Promise<string>} What `seen.vault` holds: `"ran"` when the vault call went through, otherwise
	 *   the refusal's code.
	 */
	async function vaultCallAnswer(waiting) {
		api = await slothlet({
			base: BASE,
			mode: "eager",
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY }
		});
		await api.slothlet.context.run({}, async () => {
			const x = await api.e.act.viaGetter();
			const hold = waiting ? api.o.act.slow() : null;
			x.val;
			if (hold) await hold;
		});
		return api.e.act.seen.vault;
	}

	it("the getter's vault call is refused while another call waits", async () => {
		expect(await vaultCallAnswer(true)).toBe("PERMISSION_DENIED");
	});

	it("the getter's vault call is refused with nothing waiting", async () => {
		expect(await vaultCallAnswer(false)).toBe("PERMISSION_DENIED");
	});

	it("the getter's vault call is refused outside a run on a lazy target, with another call waiting", async () => {
		api = await slothlet({
			base: BASE,
			mode: "lazy",
			runtime: "live",
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY }
		});
		const x = await api.e.act.viaGetter();
		const waiting = api.o.act.slow();
		x.val;
		await waiting;
		expect(api.e.act.seen.vault).toBe("PERMISSION_DENIED");
	});
});
