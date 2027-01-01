/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/built-in-data-handout-2367.test.vitest.mjs
 *	@Date: 2026-12-28T09:15:40-08:00 (1798478140)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:30-08:00 (1798825530)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What reading built-in data off the api hands out in a module's call, held to the write decision of its
 * path (#2367): a reader the write rule holds gets the read-only view `self` gives, so its brand calls, indexed and
 * member writes, and what it holds come back as the plain write of the path answers; the host and a reader who may
 * write get the object itself, native code takes a copy first, and a value the host keeps from a call stays the host's
 * to write.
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
const DENY_CALLER = [{ caller: "a.**", target: "data.**:write", effect: "deny" }];

describe.each(CONFIGS)("what reading built-in data off the api hands out — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture with one rule set, adding the caller module.
	 * @param {Array<object>|null} rules - The rules, or null for none.
	 * @param {boolean} [permissions=true] - Whether permissions are configured at all.
	 * @returns {Promise<void>}
	 */
	async function load(rules, permissions = true) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			...(permissions ? { permissions: { mode: "on", policy: "allow", rules: rules ?? [] } } : {})
		});
		await api.slothlet.api.add("a", ADDED, { id: "a" });
		// A lazy run hands out built-in data only once its nodes have loaded; every row runs against a
		// loaded tree, so the rows' reads and writes see the same shapes in both modes.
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

	it("a partial run, a full run, a nested run and run() answer alike: the reader decides", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.partial = await code(() =>
					api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => api.a.caller.go(() => api.data.store.map.set("p", 2)) })
				);
				seen.full = await code(() =>
					api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.a.caller.go(() => api.data.store.map.set("f", 2)) })
				);
				seen.nested = await code(() =>
					api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: () =>
							api.slothlet.context.scope({
								context: {},
								isolation: "partial",
								fn: () => api.a.caller.go(() => api.data.store.map.set("n", 2))
							})
					})
				);
				seen.run = await code(() => api.slothlet.context.run({}, () => api.a.caller.go(() => api.data.store.map.set("r", 2))));
			})();
		});
		await run;
		expect(seen.partial).toBe("PERMISSION_DENIED");
		expect(seen.full).toBe("PERMISSION_DENIED");
		expect(seen.nested).toBe("PERMISSION_DENIED");
		expect(seen.run).toBe("PERMISSION_DENIED");
		expect([...api.data.store.map]).toEqual([["a", 1]]);
	});

	it("the member's descriptor hands the held value out as the read does", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				const descriptor = Reflect.getOwnPropertyDescriptor(api.data.store, "map");
				seen.size = descriptor.value.size;
				seen.set = await code(() => descriptor.value.set("b", 2));
			})();
		});
		await run;
		expect(seen.size).toBe(1);
		expect(seen.set).toBe("PERMISSION_DENIED");
		expect(api.data.store.map.has("b")).toBe(false);
	});

	it("a file whose default export is the value answers the same by member and by prototype call", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.byMember = await code(() => api.data.dmap.set("z", 9));
				seen.byPrototype = await code(() => Map.prototype.set.call(api.data.dmap, "y", 8));
			})();
		});
		await run;
		expect(seen.byMember).toBe("PERMISSION_DENIED");
		expect(seen.byPrototype).toBe("PERMISSION_DENIED");
	});

	it("what the value holds comes back held: a nested object, the map's own callbacks and its iterators", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.dmapGet = await code(() => (api.data.dmap.get("o").n = 5));
				seen.kitGet = await code(() => (api.data.kit.map.get("o").n = 5));
				seen.forEach = await code(() => api.data.dmap.forEach((v, k, m) => m.set("w", 7)));
				seen.iterator = await code(() => {
					for (const [key, v] of api.data.dmap) if (key === "o") v.n = 5;
				});
			})();
		});
		await run;
		expect(seen.dmapGet).toBe("PERMISSION_DENIED");
		expect(seen.kitGet).toBe("PERMISSION_DENIED");
		expect(seen.forEach).toBe("PERMISSION_DENIED");
		expect(seen.iterator).toBe("PERMISSION_DENIED");
		expect(api.data.dmap.get("o").n).toBe(2);
		expect(api.data.kit.map.get("o").n).toBe(2);
		expect(api.data.dmap.has("w")).toBe(false);
	});

	it("native code refuses the view; a copy works", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.raw = await code(() => new TextDecoder().decode(api.data.kit.nums));
				seen.copy = await Promise.resolve().then(() => {
					try {
						return new TextDecoder().decode(api.data.kit.nums.slice());
					} catch (error) {
						return error?.code ?? error?.name ?? String(error);
					}
				});
			})();
		});
		await run;
		expect(seen.raw).toBe("ERR_INVALID_ARG_TYPE");
		expect(seen.copy).toBe("hi");
	});

	it("the view is not the object to the engine's eyes", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.view = api.data.kit.map;
			})();
		});
		await run;
		// The host's own read hands the object itself, so the two are not the same value.
		expect(seen.view === api.data.kit.map).toBe(false);
		expect(util.types.isMap(seen.view)).toBe(false);
		expect(util.inspect(seen.view).startsWith("Map(")).toBe(false);
		expect(util.types.isMap(api.data.kit.map)).toBe(true);
	});

	it("with the deny, the module's own code changes what it holds and what it is handed", async () => {
		await load(DENY);
		expect(await api.data.kit.mine()).toBe("ok");
		expect(await api.data.kit.ownHeld()).toBe(3);
		expect(await api.data.peer.change()).toBe("ok");
		expect(api.data.kit.map.has("own")).toBe(true);
		expect(api.data.kit.sview.has("p")).toBe(true);
	});

	it("with no rules, a value a module hands another changes as plain JavaScript", async () => {
		await load(null);
		// The host reads the array itself and passes it on; the map the module hands over comes back through
		// the call boundary, so the write through it is judged as the caller's.
		const ta = api.data.kit.nums;
		let raw = null;
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				raw = api.data.kit.hand();
				await api.a.filler.setIt(raw, "b", 2);
				await api.a.filler.fill(ta);
			})();
		});
		await run;
		expect(raw.get("b")).toBe(2);
		expect(ta[0]).toBe(9);
	});

	it("a value the host keeps from before or during a call stays the host's to write", async () => {
		await load(DENY);
		const kept = api.data.kit.map;
		let cache = null;
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				cache ??= api.data.kit.map;
			})();
		});
		await run;
		expect(await code(() => kept.set("h", 9))).toBe(null);
		expect(await code(() => cache.set("d", 4))).toBe(null);
		expect(api.data.kit.map.get("h")).toBe(9);
		expect(api.data.kit.map.get("d")).toBe(4);
	});

	it("a view handed to the owner is the owner's to write where its rules allow", async () => {
		await load(DENY_CALLER);
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				await api.data.kit.writeVia(api.data.kit.map);
			})();
		});
		await run;
		expect(api.data.kit.map.has("own-via")).toBe(true);
	});

	it("a view handed on to a third module stays a view and answers for whoever runs", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.handed = await api.data.peer.writeMap(api.data.kit.map);
			})();
		});
		await run;
		// The third module still holds the view (isProxy true) and its write is judged for it, as the plain
		// write of the path is — the view does not turn into the raw object in another module's hands.
		expect(seen.handed).toBe("true/PERMISSION_DENIED");
		expect(api.data.kit.map.has("peer")).toBe(false);
	});

	it("a value the host keeps survives the module's removal", async () => {
		await load(DENY);
		const kept = api.data.kit.map;
		await api.slothlet.api.remove("data");
		expect(await code(() => kept.set("h", 9))).toBe(null);
		expect(kept.get("h")).toBe(9);
	});

	it("a member of a frozen holder is handed out held", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.set = await code(() => api.data.kit.frozen.map.set("z", 9));
			})();
		});
		await run;
		expect(seen.set).toBe("PERMISSION_DENIED");
	});

	it("a Promise, WeakRef, boxed value and error member answer as self does", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.promised = await api.data.kit.promise;
				seen.isPromise = util.types.isPromise(api.data.kit.promise);
				seen.deref = api.data.kit.weak.deref()?.size;
				seen.boxed = api.data.kit.boxed.valueOf();
				seen.errMessage = api.data.kit.error.message;
			})();
		});
		await run;
		expect(seen.promised).toBe(41);
		expect(seen.isPromise).toBe(false);
		expect(seen.deref).toBe(2);
		expect(seen.boxed).toBe(42);
		expect(seen.errMessage).toBe("e");
	});

	it("an await or a timer inside the call answers as the plain write does", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.plainBefore = await code(() => (api.data.store.n = 5));
				await Promise.resolve();
				seen.mapAfter = await code(() => api.data.store.map.set("a2", 2));
				seen.plainAfter = await code(() => (api.data.store.n = 6));
				await new Promise((resolve) => setTimeout(resolve, 0));
				seen.mapTimer = await code(() => api.data.store.map.set("a3", 2));
				seen.plainTimer = await code(() => (api.data.store.n = 7));
			})();
		});
		await run;
		expect(seen.plainBefore).toBe("PERMISSION_DENIED");
		expect(seen.mapAfter).toBe(seen.plainAfter);
		expect(seen.mapTimer).toBe(seen.plainTimer);
	});

	it("a symbol key is no path segment: the value crosses as on next, rules on and off", async () => {
		await load(DENY);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.api = api.data.kit.symBox[Symbol.for("kit.map")]?.size;
			})();
		});
		await run;
		expect(seen.api).toBe(1);
		expect(await api.a.symbolReader.readSym()).toBe(1);
		await load(null, false);
		expect(await api.a.symbolReader.readSym()).toBe(1);
		expect(await api.a.symbolReader.readSymApi(api)).toBe(1);
	});

	it("with rules off the value crosses as itself and nothing is resolved", async () => {
		await load(null, false);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.map = api.data.kit.map;
			})();
		});
		await run;
		expect(seen.map instanceof Map).toBe(true);
		expect(util.types.isProxy(seen.map)).toBe(false);
	});

	it("the owner's callback run in a call that may not write is refused as the plain write is", async () => {
		await load(DENY_CALLER);
		const seen = {};
		let run;
		await api.a.caller.go(() => {
			run = (async () => {
				seen.plain = await code(() => (api.data.store.n = 5));
				// The owner's own callback, handed over by its module and run inside the call that may not write:
				// judged as the plain write of the path is, for the call it acts for too.
				seen.owned = await code(() => api.data.kit.handoff()(api));
			})();
		});
		await run;
		expect(seen.plain).toBe("PERMISSION_DENIED");
		expect(seen.owned).toBe("PERMISSION_DENIED");
	});
});
