/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/brand-write-queue-2367.test.vitest.mjs
 *	@Date: 2026-12-26T17:44:02-08:00 (1798335842)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T17:55:32-08:00 (1798336532)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A queued access on the stand-in of a node that has not loaded is decided by the access
 * class the loaded gate would answer it by: a write-only deny on the node refuses a queued write of a
 * member that changes it (`re.lastIndex = 3`) and a queued brand write of a member of its data (`set`)
 * before the module loads, so the write never lands; the host's own queued writes land, and a module's
 * own queued write under no rules is refused as the plain write of the path is (#2367).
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
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

const RE_DENY = [{ caller: "**", target: "data.re:write", effect: "deny" }];
const DMAP_DENY = [{ caller: "**", target: "data.dmap:write", effect: "deny" }];

describe.each(CONFIGS)("a queued access on an unloaded stand-in is decided by its access class — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture with one rule set, adding the caller module, loading nothing: the rows run against
	 * the stand-ins of nodes that have not loaded.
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
	}

	/**
	 * The code a write answers, or null when it was accepted. A write through the stand-in of a node that
	 * has not loaded is a queued call: its answer is a promise that carries the refusal, so one is awaited.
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

	it("a queued write is answered as the loaded gate answers it, and nothing lands under a deny that names the node", async () => {
		await load(RE_DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.lastIndex = await code(() => (api.data.re.lastIndex = 3));
				seen.dmapSet = await code(() => api.data.dmap.set("z", 9));
			})();
		});
		await run;
		await api.data.ready();
		// Both answer as they do once the nodes have loaded: a member write of a node the module does not own
		// is refused by ownership, and the queued brand call is decided by the write rules the loaded gate
		// answers it by — the bridge on the node's own path — which this deny does not name.
		expect(seen.lastIndex).toBe("LOOSE_SET_NOT_OWNED");
		expect(seen.dmapSet).toBe("LOOSE_SET_NOT_OWNED");
		// Nothing landed while the nodes were unloaded, and nothing lands when they load.
		expect(api.data.re.lastIndex).toBe(0);
		expect([...api.data.dmap]).toEqual([
			["x", 1],
			["o", { n: 2 }]
		]);
	});

	it("a write deny on one node refuses its queued brand writes; every other queued write answers as after load", async () => {
		await load(DMAP_DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.reLastIndex = await code(() => (api.data.re.lastIndex = 3));
				seen.dmapSet = await code(() => api.data.dmap.set("z", 9));
			})();
		});
		await run;
		await api.data.ready();
		// The queued brand call is decided by the write rules the loaded gate answers it by — the bridge on the
		// node's own path — and this deny names it. The member write of the other node is refused by ownership,
		// as the loaded gate refuses it.
		expect(seen.reLastIndex).toBe("LOOSE_SET_NOT_OWNED");
		expect(seen.dmapSet).toBe("PERMISSION_DENIED");
		expect(api.data.re.lastIndex).toBe(0);
		expect([...api.data.dmap]).toEqual([
			["x", 1],
			["o", { n: 2 }]
		]);
	});

	it("the host calling the function itself queues writes that land", async () => {
		await load(RE_DENY);
		const fn = () => {
			api.data.re.lastIndex = 3;
			api.data.dmap.set("z", 9);
		};
		expect(await code(fn)).toBe(null);
		await api.data.ready();
		expect(api.data.re.lastIndex).toBe(3);
		expect([...api.data.dmap]).toEqual([
			["x", 1],
			["o", { n: 2 }],
			["z", 9]
		]);
	});

	it("with no rules, the module's own queued write is refused as the plain write of the path is", async () => {
		await load(null);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.plain = await code(() => (api.data.re.lastIndex = 3));
				seen.mapSet = await code(() => api.data.dmap.set("z", 9));
			})();
		});
		await run;
		await api.data.ready();
		expect(seen.plain).toBe("LOOSE_SET_NOT_OWNED");
		expect(seen.mapSet).toBe("LOOSE_SET_NOT_OWNED");
		expect(api.data.re.lastIndex).toBe(0);
		expect([...api.data.dmap]).toEqual([
			["x", 1],
			["o", { n: 2 }]
		]);
	});
});
