/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/queued-brand-write-2367.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T00:56:33-08:00 (1798707393)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A queued brand call on a built-in data member reached through the stand-in of a node that
 * has not loaded is decided the way the loaded gate decides it (#2367): a write deny holds the brand calls
 * of the member (`map.set`, `set.add`, `date.setTime`, `ta.fill`) as it holds the plain write, nothing lands
 * under the deny, and a member the deny does not name is refused by ownership for a module that does not own
 * it, as the loaded gate refuses it. Reads through the same walk answer as after load, and the host's own
 * queued brand calls land.
 *
 * Fixture: `api_tests/api_test_brand_write_deny_2367` (`data.store` holds a `Map`, a `Set`, a `Date` and a
 * `Uint8Array` as data members; `data.kit.map` and `data.dmap` are the same shapes on other paths).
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

const DENY = [{ caller: "**", target: "data.**:write", effect: "deny" }];
const KIT_MAP_DENY = [{ caller: "**", target: "data.kit.map:write", effect: "deny" }];
const GRANT = [{ caller: "a.**", target: "data.**:write", effect: "allow" }];

describe.each(CONFIGS)(
	"a queued brand call on built-in data is decided as the loaded gate decides it — $mode / $runtime",
	({ mode, runtime }) => {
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

		it("a write deny holds the queued brand calls of built-in data members as it holds the plain write", async () => {
			await load(DENY);
			const seen = {};
			let run;
			await api.a.caller.go(() => {
				run = (async () => {
					seen.mapSet = await code(() => api.data.store.map.set("b", 2));
					seen.setAdd = await code(() => api.data.store.set.add(3));
					seen.dateSetTime = await code(() => api.data.store.date.setTime(1000));
					seen.taFill = await code(() => api.data.store.ta.fill(9));
					seen.kitMapSet = await code(() => api.data.kit.map.set("b", 2));
					seen.dmapSet = await code(() => api.data.dmap.set("z", 9));
					seen.mapGet = await api.data.store.map.get("a");
				})();
			});
			await run;
			await api.data.ready();
			expect(seen.mapSet).toBe("PERMISSION_DENIED");
			expect(seen.setAdd).toBe("PERMISSION_DENIED");
			expect(seen.dateSetTime).toBe("PERMISSION_DENIED");
			expect(seen.taFill).toBe("PERMISSION_DENIED");
			expect(seen.kitMapSet).toBe("PERMISSION_DENIED");
			expect(seen.dmapSet).toBe("PERMISSION_DENIED");
			// Reads are decided at the member read, as they were: the deny names writes only.
			expect(seen.mapGet).toBe(1);
			// Nothing landed.
			expect(api.data.store.n).toBe(1);
			expect([...api.data.store.map]).toEqual([["a", 1]]);
			expect([...api.data.store.set]).toEqual([1]);
			expect(api.data.store.date.getTime()).toBe(0);
			expect([...api.data.store.ta]).toEqual([1, 2, 3]);
			expect([...api.data.kit.map]).toEqual([
				["a", 1],
				["o", { n: 2 }]
			]);
			expect([...api.data.dmap]).toEqual([
				["x", 1],
				["o", { n: 2 }]
			]);
		});

		it("a write deny on one member refuses its queued brand calls; every other queued brand call answers as after load", async () => {
			await load(KIT_MAP_DENY);
			const seen = {};
			let run;
			await api.a.caller.go(() => {
				run = (async () => {
					seen.kitMapSet = await code(() => api.data.kit.map.set("b", 2));
					seen.mapSet = await code(() => api.data.store.map.set("b", 2));
					seen.dmapSet = await code(() => api.data.dmap.set("z", 9));
				})();
			});
			await run;
			await api.data.ready();
			// The deny names the member's own path; the brand calls of the others are refused by ownership, as
			// the loaded gate refuses a write of a node the module does not own.
			expect(seen.kitMapSet).toBe("PERMISSION_DENIED");
			expect(seen.mapSet).toBe("LOOSE_SET_NOT_OWNED");
			expect(seen.dmapSet).toBe("LOOSE_SET_NOT_OWNED");
			expect([...api.data.kit.map]).toEqual([
				["a", 1],
				["o", { n: 2 }]
			]);
			expect([...api.data.store.map]).toEqual([["a", 1]]);
			expect([...api.data.dmap]).toEqual([
				["x", 1],
				["o", { n: 2 }]
			]);
		});

		it("with no rules, the module's queued brand calls are refused as the plain write of the path is", async () => {
			await load(null);
			const seen = {};
			let run;
			await api.a.caller.go(() => {
				run = (async () => {
					seen.mapSet = await code(() => api.data.store.map.set("b", 2));
					seen.setAdd = await code(() => api.data.store.set.add(3));
					seen.dateSetTime = await code(() => api.data.store.date.setTime(1000));
					seen.taFill = await code(() => api.data.store.ta.fill(9));
				})();
			});
			await run;
			await api.data.ready();
			expect(seen.mapSet).toBe("LOOSE_SET_NOT_OWNED");
			expect(seen.setAdd).toBe("LOOSE_SET_NOT_OWNED");
			expect(seen.dateSetTime).toBe("LOOSE_SET_NOT_OWNED");
			expect(seen.taFill).toBe("LOOSE_SET_NOT_OWNED");
			expect([...api.data.store.map]).toEqual([["a", 1]]);
			expect([...api.data.store.set]).toEqual([1]);
			expect(api.data.store.date.getTime()).toBe(0);
			expect([...api.data.store.ta]).toEqual([1, 2, 3]);
		});

		it("a caller the rules let write queues brand calls that land", async () => {
			await load(GRANT);
			const seen = {};
			let run;
			await api.a.caller.go(() => {
				run = (async () => {
					seen.mapSet = await code(() => api.data.store.map.set("b", 2));
					seen.setAdd = await code(() => api.data.store.set.add(3));
					seen.dateSetTime = await code(() => api.data.store.date.setTime(1000));
					seen.taFill = await code(() => api.data.store.ta.fill(9));
					seen.kitMapSet = await code(() => api.data.kit.map.set("q", 1));
					seen.dmapSet = await code(() => api.data.dmap.set("z", 9));
				})();
			});
			await run;
			await api.data.ready();
			expect(seen.mapSet).toBe(null);
			expect(seen.setAdd).toBe(null);
			expect(seen.dateSetTime).toBe(null);
			expect(seen.taFill).toBe(null);
			expect(seen.kitMapSet).toBe(null);
			expect(seen.dmapSet).toBe(null);
			expect([...api.data.store.map]).toEqual([
				["a", 1],
				["b", 2]
			]);
			expect([...api.data.store.set]).toEqual([1, 3]);
			expect(api.data.store.date.getTime()).toBe(1000);
			expect([...api.data.store.ta]).toEqual([9, 9, 9]);
			expect([...api.data.kit.map]).toEqual([
				["a", 1],
				["o", { n: 2 }],
				["q", 1]
			]);
			expect([...api.data.dmap]).toEqual([
				["x", 1],
				["o", { n: 2 }],
				["z", 9]
			]);
		});

		it("a queued brand call answers as the same loaded call does", async () => {
			await load(DENY);
			const seen = {};
			let run;
			await api.a.caller.go(() => {
				run = (async () => {
					seen.queued = await code(() => api.data.store.map.set("b", 2));
				})();
			});
			await run;
			await api.data.ready();
			// The queued call is refused; the identical call through the loaded node is refused the same way, and
			// neither lands. The loaded call is made by the module's caller: the host's own write is the host's.
			expect(seen.queued).toBe("PERMISSION_DENIED");
			let loaded = null;
			await api.a.caller.go(() => {
				loaded = code(() => api.data.store.map.set("b", 2));
			});
			expect(await loaded).toBe("PERMISSION_DENIED");
			expect([...api.data.store.map]).toEqual([["a", 1]]);
		});

		it("a queued brand call a caller the rules let write make answers as the same loaded call does", async () => {
			await load(GRANT);
			const seen = {};
			let run;
			await api.a.caller.go(() => {
				run = (async () => {
					seen.queued = await code(() => api.data.store.map.set("b", 2));
				})();
			});
			await run;
			await api.data.ready();
			// The queued call lands; the identical call through the loaded node lands as well, made by the
			// module's caller as the queued one was.
			expect(seen.queued).toBe(null);
			let loaded = null;
			await api.a.caller.go(() => {
				loaded = code(() => api.data.store.map.set("c", 3));
			});
			expect(await loaded).toBe(null);
			expect([...api.data.store.map]).toEqual([
				["a", 1],
				["b", 2],
				["c", 3]
			]);
		});

		it("the host calling the function itself queues brand calls that land", async () => {
			await load(DENY);
			const fn = () => {
				api.data.store.map.set("b", 2);
				api.data.store.set.add(3);
				api.data.store.date.setTime(1000);
				api.data.store.ta.fill(9);
				api.data.kit.map.set("q", 1);
				api.data.dmap.set("z", 9);
			};
			expect(await code(fn)).toBe(null);
			await api.data.ready();
			expect(api.data.store.n).toBe(1);
			expect([...api.data.store.map]).toEqual([
				["a", 1],
				["b", 2]
			]);
			expect([...api.data.store.set]).toEqual([1, 3]);
			expect(api.data.store.date.getTime()).toBe(1000);
			expect([...api.data.store.ta]).toEqual([9, 9, 9]);
			expect([...api.data.kit.map]).toEqual([
				["a", 1],
				["o", { n: 2 }],
				["q", 1]
			]);
			expect([...api.data.dmap]).toEqual([
				["x", 1],
				["o", { n: 2 }],
				["z", 9]
			]);
		});
	}
);
