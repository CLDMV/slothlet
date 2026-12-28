/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/brand-write-deny-2367.test.vitest.mjs
 *	@Date: 2026-12-26T09:05:00-08:00 (1798304700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T09:56:56-08:00 (1798307816)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write deny holds the brand calls of the built-in data the api hands out: a Map, Set, Date or typed
 * array a module's caller changes is decided the way the plain write of its path is, and a module's own code is held to
 * the plain write's rule for them too (#2367).
 *
 * Fixture: `api_tests/api_test_brand_write_deny_2367`.
 */
import path from "node:path";
import util from "node:util";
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

describe.each(CONFIGS)("a write deny holds the brand calls of handed-out built-in data — $mode / $runtime", ({ mode, runtime }) => {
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
		// loaded tree, so the rows' brand calls and state reads see the same shapes in both modes.
		await api.data.ready();
	}

	/**
	 * The code a write answers, or null when it was accepted. A write through the stand-in of a node that has not
	 * loaded is a queued call: its answer is a promise that carries the refusal, so one is awaited.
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

	it("the deny refuses the plain write in a module's call and holds every brand call to the same", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.plain = await code(() => (api.data.store.n = 5));
				seen.mapSet = await code(() => api.data.store.map.set("b", 2));
				seen.setAdd = await code(() => api.data.store.set.add(3));
				seen.dateSetTime = await code(() => api.data.store.date.setTime(1000));
				seen.taFill = await code(() => api.data.store.ta.fill(9));
				seen.dmapSet = await code(() => api.data.dmap.set("z", 9));
				seen.mapGet = await api.data.store.map.get("a");
			})();
		});
		await run;
		expect(seen.plain).toBe("PERMISSION_DENIED");
		expect(seen.mapSet).toBe("PERMISSION_DENIED");
		expect(seen.setAdd).toBe("PERMISSION_DENIED");
		expect(seen.dateSetTime).toBe("PERMISSION_DENIED");
		expect(seen.taFill).toBe("PERMISSION_DENIED");
		expect(seen.dmapSet).toBe("PERMISSION_DENIED");
		// Reads are decided at the member read, as they were: the deny names writes only.
		expect(seen.mapGet).toBe(1);
	});

	it("with the deny, the host calling the function itself changes everything", async () => {
		await load(DENY);
		const fn = () => {
			api.data.store.n = 5;
			api.data.store.map.set("b", 2);
			api.data.store.set.add(3);
			api.data.store.date.setTime(1000);
			api.data.store.ta.fill(9);
			api.data.dmap.set("z", 9);
		};
		expect(await code(fn)).toBe(null);
		expect(api.data.store.n).toBe(5);
		expect([...api.data.store.map]).toEqual([
			["a", 1],
			["b", 2]
		]);
		expect([...api.data.store.set]).toEqual([1, 3]);
		expect(api.data.store.date.getTime()).toBe(1000);
		expect([...api.data.store.ta]).toEqual([9, 9, 9]);
		expect([...api.data.dmap]).toEqual([
			["x", 1],
			["o", { n: 2 }],
			["z", 9]
		]);
	});

	it("with no rules, the module's own code is held to the plain write's rule for the brand calls too", async () => {
		await load(null);
		const seen = {};
		seen.plain = await code(() => api.a.writer.plainWrite(api));
		seen.mapSet = await code(() => api.a.writer.mapSet(api));
		seen.dmapSet = await code(() => api.a.writer.dmapSet(api));
		expect(seen.plain).toBe("LOOSE_SET_NOT_OWNED");
		expect(seen.mapSet).toBe("LOOSE_SET_NOT_OWNED");
		expect(seen.dmapSet).toBe("LOOSE_SET_NOT_OWNED");
	});

	it("with no rules, the module's own code through self is refused everywhere", async () => {
		await load(null);
		const seen = {};
		seen.plain = await code(() => api.a.writer.selfPlainWrite());
		seen.mapSet = await code(() => api.a.writer.selfMapSet());
		seen.dmapSet = await code(() => api.a.writer.selfDmapSet());
		expect(seen.plain).toBe("LOOSE_SET_NOT_OWNED");
		expect(seen.mapSet).toBe("LOOSE_SET_NOT_OWNED");
		expect(seen.dmapSet).toBe("LOOSE_SET_NOT_OWNED");
	});

	it("the handed-out built-in data member is still the raw value", async () => {
		await load(null);
		expect(util.types.isProxy(api.data.store.map)).toBe(false);
		expect(api.data.store.map instanceof Map).toBe(true);
		expect(api.data.dmap instanceof Map).toBe(true);
	});
});
