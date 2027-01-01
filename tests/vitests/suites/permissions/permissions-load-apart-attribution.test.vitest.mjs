/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-load-apart-attribution.test.vitest.mjs
 *	@Date: 2026-12-08T05:30:00-08:00 (1796736600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:17-08:00 (1798825577)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A call's own attribution while a lazy load runs apart from it.
 *
 * @description
 * Fixture `api_test_load_apart_attribution`. A lazy node's load runs apart from every flow, as an eager tree's build
 * does: its own code is no call's. The load being in flight says nothing about any other code: a call that resumes
 * (`await` first, then a read through `self`) is resolved as its own module by the walk itself — the identity the
 * context manager returns inside the resumed leaf, not only the verdict a refusal names — and code a module compiled
 * from a string that runs while its call is awaiting is not read as the host, whether the load in flight is the same
 * instance's or another instance's. The load's own code reads as its definer under no caller: the load's reads of its
 * own node succeed as the definer while a denied reader waits for it. A load that never settles leaves nothing behind:
 * once its instance shuts down, a fresh instance's resumed call is resolved as its module as any other.
 *
 * The module `m` is denied `vault.**`; `vault` is loaded before the reads so a read of it is checked where it is
 * made — and one row leaves it unloaded, so the resumed call's own read of it is what starts the load it waits on.
 * `keeper` is denied `kept.map`, whose load reads that same member while it builds — and one row runs under a policy
 * that denies everything, where the load's own build read is refused unless it is answered as its definer. The
 * runtime is the live one, with the permission system on.
 *
 * @module tests/vitests/suites/permissions/permissions-load-apart-attribution
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(process.cwd(), "api_tests/api_test_load_apart_attribution");
const PAUSE = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const RULES = [
	{ caller: "m.**", target: "vault.**", effect: "deny" },
	{ caller: "m.**", target: "capability:code", effect: "allow" },
	{ caller: "keeper.**", target: "kept.map", effect: "deny" }
];

/** The refusal a denied read of the vault gets, with the caller the check used. */
const DENIED = "PERMISSION_DENIED(m.direct)";
// Code compiled from a string is told from the file's own source (#691): its frames place on nothing,
// so the read it makes is refused rather than read as anyone. Never the host's.
const DENIED_IN_CODE = "PERMISSION_DENIED(-)";
/** The refusal a denied read of the kept member gets, with the caller the check used. */
const DENIED_KEEPER = "PERMISSION_DENIED(keeper.fresh)";
/** The identity the context manager returns inside a resumed `m.direct` leaf: the leaf itself, not the host's. */
const IDENTITY = "base_slothlet:m.direct";
/** The identity the context manager returns inside a `secret.who` leaf the host called: the leaf's own module. */
const IDENTITY_SECRET = "base_slothlet:secret.who";

/**
 * One instance, lazy, live, with `m` denied the vault, `keeper` denied the kept member, and the vault and secret
 * pre-loaded unless the row asks for the vault left unloaded. A row may ask for another policy and rule set: the
 * definer row runs under a deny-everything policy, where the load's own build read is refused unless it is answered
 * as the definer, whose rules allow it.
 * @param {object} [options] - The row's shape.
 * @param {boolean} [options.preload] - Whether the vault and secret load before the row reads them.
 * @param {string} [options.policy] - The permission policy.
 * @param {Array<object>} [options.rules] - The permission rules.
 * @returns {Promise<object>} The instance.
 */
async function made({ preload = true, policy = "allow", rules = RULES } = {}) {
	const api = await slothlet({
		mode: "lazy",
		runtime: "live",
		base: BASE,
		permissions: { policy, rules }
	});
	if (preload) {
		await api.vault;
		await api.secret;
	}
	return api;
}

describe.each([{ name: "live" }])("Permissions > Attribution While A Load Runs Apart > $name", () => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("a resumed call is resolved as its module while a load of its own instance is in flight", async () => {
		api = await made();
		const read = api.m.direct();
		await api.slow;
		const out = await read;
		// The walk's own answer, taken inside the leaf: the identity the context manager returns is the module's.
		expect(out.identity).toBe(IDENTITY);
		expect(out.denied).toBe(DENIED);
	});

	it("a resumed call that itself starts its target's load is denied as its module, not as the host", async () => {
		// The vault is left unloaded: the call's own read of it is what starts its load, so the call waits on the
		// load's own chain and the read applies once the load delivers. The walk still answers the call's own
		// module — never the host's, which is what the load's flight answered before.
		api = await made({ preload: false });
		await expect(api.m.direct()).resolves.toEqual({ identity: IDENTITY, denied: DENIED });
	});

	it("a resumed call is resolved as its module while another instance's load is in flight", async () => {
		const other = await made();
		api = await made();
		const load = other.slow;
		await PAUSE(10);
		await expect(api.m.direct()).resolves.toEqual({ identity: IDENTITY, denied: DENIED });
		expect(load).toBeTruthy();
		await other.shutdown();
	});

	it("code the module compiled runs as its module while a load is in flight", async () => {
		api = await made();
		const load = api.slow;
		await PAUSE(10);
		await expect(api.m.compiled()).resolves.toEqual({ compiledRead: DENIED_IN_CODE });
		expect(load).toBeTruthy();
	});

	it("code the module compiled from a string with no location runs while its call is awaiting, and is not read as the host", async () => {
		api = await made();
		const load = api.slow;
		await PAUSE(10);
		const out = await api.m.compiledAnon();
		// The compiled code's definer is the module; the read is never admitted as the host's.
		await expect(out.compiledAnonRead).not.toBe("allowed");
		expect(load).toBeTruthy();
	});

	it("a leaf the host calls after its own await is resolved as its module while a load of its own instance is in flight", async () => {
		api = await made();
		const load = api.slow;
		await PAUSE(30);
		// The host resumed from its own `await` and calls the leaf while the load runs: the walk's own answer, taken
		// inside the leaf, is the leaf's module — not the host's, which is what a load apart answered before.
		expect(await api.secret.who()).toBe(IDENTITY_SECRET);
		expect(load).toBeTruthy();
	});

	it("a leaf the host calls after its own await is resolved as its module while another instance's load is in flight", async () => {
		const other = await made();
		api = await made();
		const load = other.slow;
		await PAUSE(30);
		expect(await api.secret.who()).toBe(IDENTITY_SECRET);
		expect(load).toBeTruthy();
		await other.shutdown();
	});

	it("a load's own reads of its node succeed as its definer while a denied reader waits for it", async () => {
		api = await made();
		await expect(api.keeper.take("map")).resolves.toBe(true);
		// The load of `kept` reads its own member while it builds, with `keeper` — denied that member — waiting for
		// the load: the read is the definer's, so the load completes and delivers the member.
		await expect(api.keeper.settle()).resolves.toBe(true);
		await expect([...(await api.kept.map)]).toEqual([
			["k", "v"],
			["n", 2]
		]);
		// The denied reader's own reads of it are refused, naming the caller the check used.
		expect(await api.keeper.ask("map")).toBe("threw:PERMISSION_DENIED(keeper.ask)");
		expect(await api.keeper.fresh()).toBe(DENIED_KEEPER);
	});

	it("a load's own build-time read is held to its definer while a denied reader waits for the load", async () => {
		// The policy denies everything no rule allows. `keeper` may read the `kept` node and wait for its load, but is
		// denied its member; the load's own build read of that member is what the check holds to its definer — the
		// module whose files the load is loading — whose rules allow it. Answered as the host instead, which is what a
		// load running apart under no flow answered before, the build read is refused and the load fails.
		api = await made({
			preload: false,
			policy: "deny",
			rules: [
				{ caller: "kept", target: "kept.**", effect: "allow" },
				{ caller: "kept.**", target: "kept.**", effect: "allow" },
				{ caller: "keeper.**", target: "kept", effect: "allow" }
			]
		});
		await expect(api.keeper.settle()).resolves.toBe(true);
		await expect([...(await api.kept.map)]).toEqual([
			["k", "v"],
			["n", 2]
		]);
		// The denied reader's own read of the member is refused, naming the caller the check used.
		expect(await api.keeper.fresh()).toBe(DENIED_KEEPER);
	});

	it("a load that never settles leaves nothing behind: a fresh instance's resumed call is resolved as its module", async () => {
		api = await made();
		const load = api.never;
		await PAUSE(20);
		await expect(api.m.direct()).resolves.toEqual({ identity: IDENTITY, denied: DENIED });
		await expect(api.m.plain()).resolves.toBe("PERMISSION_DENIED(m.plain)");
		await api.shutdown();
		api = null;
		const fresh = await made();
		try {
			// The record a never-settling load kept goes with its instance: the fresh instance's own leaf, called from
			// the host after its await, is resolved as its module, as any other.
			expect(await fresh.secret.who()).toBe(IDENTITY_SECRET);
		} finally {
			await fresh.shutdown();
		}
		expect(load).toBeTruthy();
	});
});
