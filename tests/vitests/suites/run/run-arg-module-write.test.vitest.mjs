/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-arg-module-write.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:26:17-08:00 (1798406777)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module's write to an object the host passed in through `api` inside a run does to the host's
 * object (#1368).
 * @description
 * The usual request shape: the host passes an object to one module, a second module reads it back and writes to it.
 * The object is not one of the api's values — it is the host's own variable — so it is one live object: a write made
 * through it inside a run reaches the host's object, and a write the host makes while the run is open shows in the
 * run, as plain JS does. The api's own values, tree leaves and module state, stay the run's own copy, also when one
 * of them is handed back to a call.
 *
 * Fixture: `api_tests/api_test_1368_run_arg_write`.
 * @module tests/vitests/suites/run/run-arg-module-write
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_1368_run_arg_write/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a module's write to an object the host passed in through api ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture api.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		return api;
	}

	it("shows on the instance after the run", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});

	it("shows on the host's object while the run is open", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			await api.user.change();
			expect(req.n).toBe(5);
		});
	});

	it("a hand-in inside a nested run shows on the instance after both runs", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.context.run({}, async () => {
				await api.data.keep(req);
			});
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});

	it("the module reads the handed object back as itself", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			expect(await api.user.same(req)).toBe(true);
		});
	});

	it("an object kept before the run is one live object the run writes through", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.data.keep(req);
		await api.slothlet.context.run({}, async () => {
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});

	it("the nested run reads the handed object back as itself while it is open", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.context.run({}, async () => {
				await api.data.keep(req);
				expect(await api.user.same(req)).toBe(true);
			});
		});
	});

	it("a later sibling run reads an earlier run's handed object as itself", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
		});
		await api.slothlet.context.run({}, async () => {
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});

	it("the host reads the handed object back as itself through the api during the run", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			expect(await api.data.getKept()).toBe(req);
		});
	});

	it("the host's write to a handed object shows in the run after the run's own write", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run({}, async () => {
			await api.data.keep(req);
			await api.user.set(7);
			expect(req.n).toBe(7);
			req.n = 9;
			expect(await api.user.get()).toBe(9);
		});
	});

	it("a plain call outside a run writes through (control)", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.data.keep(req);
		await api.user.change();
		expect(req.n).toBe(5);
	});

	it("passing the object through the run's own view writes through (control)", async () => {
		const api = await load();
		const req = { n: 1 };
		await api.slothlet.context.run.self({}, async (view) => {
			await view.data.keep(req);
			await api.user.change();
		});
		expect(req.n).toBe(5);
	});
});

/**
 * A promise and the function that resolves it.
 * @returns {{promise: Promise<void>, resolve: function(): void}} The gate.
 */
const gate = () => Promise.withResolvers();

const PERMISSIONS = [
	{ label: "off", permissions: undefined },
	{
		label: "on",
		permissions: { policy: "allow", rules: [{ caller: "user.**", target: "data.cfg.secret", effect: "deny" }] }
	}
];

const MATRIX = CONFIGS.flatMap((config) => PERMISSIONS.map((entry) => ({ ...config, ...entry })));

describe.each(MATRIX)("outside variables and the api's values ($mode, $runtime, permissions $label)", (config) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture api.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const { mode, runtime, permissions } = config;
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		opened.push(api);
		return api;
	}

	const ISOLATIONS = {
		full: (api, fn) => api.slothlet.context.run({}, fn),
		partial: (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn })
	};

	it.each(Object.keys(ISOLATIONS))("a variable outside the api is live on both sides (%s isolation)", async (isolation) => {
		const api = await load();
		const req = { n: 1 };
		await api.data.keep(req);
		const wrote = gate();
		const outside = gate();
		const seen = [];
		const run = ISOLATIONS[isolation](api, async () => {
			seen.push([req.n, await api.user.get()]);
			await api.user.set(7);
			seen.push([req.n, await api.user.get()]);
			wrote.resolve();
			await outside.promise;
			seen.push([req.n, await api.user.get()]);
		});
		await wrote.promise;
		req.n = 9;
		outside.resolve();
		await run;
		seen.push([req.n, await api.user.get()]);
		expect(seen).toEqual([
			[1, 1],
			[7, 7],
			[9, 9],
			[9, 9]
		]);
	});

	it("leaf data stays the run's own copy", async () => {
		const api = await load();
		const wrote = gate();
		const outside = gate();
		const seen = [];
		const run = api.slothlet.context.run({}, async () => {
			seen.push(await api.data.getX());
			await api.data.setX(7);
			seen.push(await api.data.getX());
			wrote.resolve();
			await outside.promise;
			seen.push(await api.data.getX());
		});
		await wrote.promise;
		seen.push(api.data.x);
		api.data.x = 9;
		outside.resolve();
		await run;
		seen.push(api.data.x);
		expect(seen).toEqual([2, 7, 2, 7, 9]);
	});

	/**
	 * Run the leaf-data steps on an object a leaf returns: what the run and the instance read at each.
	 * @param {object} api - The api.
	 * @param {object} object - How the object is read and written.
	 * @param {function(): Promise<number>} object.read - Read it from module code.
	 * @param {function(number): Promise<void>} object.write - Write it from module code.
	 * @param {function(): Promise<void>} [object.first] - What the run does before anything else.
	 * @returns {Promise<number[]>} Run at the start, run after its write, instance, run after the outside write, instance.
	 */
	async function steps(api, { read, write, first }) {
		const wrote = gate();
		const outside = gate();
		const seen = [];
		const run = api.slothlet.context.run({}, async () => {
			if (first) await first();
			seen.push(await read());
			await write(7);
			seen.push(await read());
			wrote.resolve();
			await outside.promise;
			seen.push(await read());
		});
		await wrote.promise;
		seen.push(await read());
		await write(9);
		outside.resolve();
		await run;
		seen.push(await read());
		return seen;
	}

	describe.each(["cfg", "list", "table", "tags", "box"])("an object the api holds, handed to a call: %s", (name) => {
		/**
		 * The steps on the named object.
		 * @param {object} api - The api.
		 * @param {function(): Promise<void>} [first] - What the run does before anything else.
		 * @returns {Promise<number[]>} What was read.
		 */
		const named = (api, first) => steps(api, { read: () => api.user.read(name), write: (v) => api.user.write(name, v), first });

		/**
		 * Hand the named object to a call.
		 * @param {object} api - The api.
		 * @returns {Promise<string>} The call's answer.
		 */
		const hand = async (api) => (name === "box" ? api.data.handBox() : api.math.take(await api.data.raw(name)));

		it("handed before the run", async () => {
			const api = await load();
			await hand(api);
			expect(await named(api)).toEqual([2, 7, 2, 7, 9]);
		});

		it("first handed during the run", async () => {
			const api = await load();
			expect(await named(api, () => hand(api))).toEqual([2, 7, 2, 7, 9]);
		});

		it("handed twice, and nested in another argument", async () => {
			const api = await load();
			await hand(api);
			await hand(api);
			await api.math.take({ inner: name === "box" ? api.data.box : await api.data.raw(name) });
			await api.math.take([name === "box" ? api.data.box : await api.data.raw(name)]);
			expect(await named(api, () => hand(api))).toEqual([2, 7, 2, 7, 9]);
		});

		it("returned again by the call it was handed to", async () => {
			const api = await load();
			if (name === "box") await api.data.keepBox();
			else await api.data.keep(await api.data.raw(name));
			await api.data.getKept();
			expect(await named(api)).toEqual([2, 7, 2, 7, 9]);
		});
	});

	it.each([
		["an element of an api array", "element", async (api) => api.math.take((await api.data.raw("rows"))[0])],
		["a value of an api Map", "mapValue", async (api) => api.math.take((await api.data.raw("mapped")).get("k"))],
		["a module's private object a call returned", "priv", async (api) => api.math.take(await api.data.getPriv())],
		["a module's private object an async call returned", "priv", async (api) => api.math.take(await api.data.getPrivAsync())],
		["a module's private object its module handed to a leaf", "priv", async (api) => api.data.give()],
		["a new object a module made and keeps", "kept", async (api) => api.data.giveKeep()],
		["a host object a module put in an exported Map", "entry", async (api) => api.data.put({ x: 2 })]
	])("%s stays the run's own copy", async (_label, at, setup) => {
		const api = await load();
		await setup(api);
		expect(await steps(api, { read: () => api.user.readAt(at), write: (v) => api.user.writeAt(at, v) })).toEqual([2, 7, 2, 7, 9]);
	});

	it("a Map read off the api and passed to a call stays the run's own copy", async () => {
		const api = await load();
		await api.data.getX();
		expect(api.data.table).toBeInstanceOf(Map);
		await api.math.take(api.data.table);
		const seen = await steps(api, { read: () => api.user.read("table"), write: (v) => api.user.write("table", v) });
		expect(seen).toEqual([2, 7, 2, 7, 9]);
	});

	it("a Map the api no longer holds is the host's own", async () => {
		const api = await load();
		await api.data.getX();
		const old = api.data.table;
		api.data.table = new Map([["x", 3]]);
		await api.math.keep(old);
		const seen = await steps(api, { read: () => api.user.readDetached(), write: (v) => api.user.writeDetached(v) });
		expect(seen).toEqual([2, 7, 7, 9, 9]);
	});

	/**
	 * A run writes 7 through a kept object while the instance reads the api itself.
	 * @param {object} api - The api.
	 * @param {string} at - Where module code finds the kept object.
	 * @param {function(): Promise<number>} direct - Read the api's own object, from the host.
	 * @returns {Promise<number[]>} Run at the start, run after its write, the api read during the run, run again, the api after.
	 */
	async function against(api, at, direct) {
		const wrote = gate();
		const outside = gate();
		const seen = [];
		const run = api.slothlet.context.run({}, async () => {
			seen.push(await api.user.readAt(at));
			await api.user.writeAt(at, 7);
			seen.push(await api.user.readAt(at));
			wrote.resolve();
			await outside.promise;
			seen.push(await api.user.readAt(at));
		});
		await wrote.promise;
		seen.push(await direct());
		outside.resolve();
		await run;
		seen.push(await direct());
		return seen;
	}

	it.each([
		[
			"an element of an api array",
			"kept",
			async (api) => api.data.keep((await api.data.raw("rows"))[0]),
			async (api) => (await api.data.raw("rows"))[0].x
		],
		[
			"an api object inside an object of the host's own",
			"boxed",
			async (api) => api.data.keep({ inner: await api.data.raw("cfg") }),
			async (api) => (await api.data.raw("cfg")).x
		],
		[
			"an element taken from a copy of an api array",
			"kept",
			async (api) => api.data.keep((await api.data.firstRows())[0]),
			async (api) => (await api.data.raw("rows"))[0].x
		],
		[
			"an element added to an api array after the start",
			"kept",
			async (api) => {
				await api.data.addRow();
				await api.data.keep((await api.data.raw("rows"))[1]);
			},
			async (api) => (await api.data.raw("rows"))[1].x
		],
		[
			"a value of an exported Map read off the api",
			"kept",
			async (api) => {
				await api.data.getX();
				await api.data.keep(api.data.mapped.get("k"));
			},
			async (api) => api.data.mapped.get("k").x
		]
	])("a run's write through %s does not reach the api", async (_label, at, setup, direct) => {
		const api = await load();
		await setup(api);
		expect(await against(api, at, () => direct(api))).toEqual([2, 7, 2, 7, 2]);
	});

	it.each([
		[
			"before a module kept it",
			async (api, mine) => {
				api.data.late = mine;
				await api.data.keep(mine);
			}
		],
		[
			"after a module kept it",
			async (api, mine) => {
				await api.data.keep(mine);
				api.data.late = mine;
			}
		]
	])("a host object put on the api %s stays the run's own copy", async (_label, setup) => {
		const api = await load();
		await api.data.getX();
		await setup(api, { x: 2 });
		expect(await steps(api, { read: () => api.user.readAt("kept"), write: (v) => api.user.writeAt("kept", v) })).toEqual([2, 7, 2, 7, 9]);
	});

	it.each([
		["a node", (api, map) => (api.data.late = map)],
		["the root", (api, map) => (api.late = map)]
	])("a host Map put on %s of the api stays the run's own copy", async (_label, put) => {
		const api = await load();
		await api.data.getX();
		const map = new Map([["x", 2]]);
		await api.math.keep(map);
		put(api, map);
		expect(await steps(api, { read: () => api.user.readDetached(), write: (v) => api.user.writeDetached(v) })).toEqual([2, 7, 2, 7, 9]);
	});

	it.each([
		["a node's new member", (api, mine) => (api.data.late = mine)],
		["a member of an api object", (api, mine) => (api.data.cfg.inner = mine)],
		["an element of an api array", (api, mine) => api.data.rows.push(mine)]
	])("an object put on the api as %s while a run is open counts at once", async (_label, put) => {
		const api = await load();
		await api.data.getX();
		const mine = { x: 2 };
		const asked = gate();
		const done = gate();
		let inRun;
		const run = api.slothlet.context.run({}, async () => {
			// An object of the host's own is asked about first, so the api has been walked before the put.
			await api.data.keep({ x: 1 });
			await api.user.readAt("kept");
			asked.resolve();
			await done.promise;
			await api.data.keep(mine);
			await api.user.writeAt("kept", 7);
			inRun = await api.user.readAt("kept");
		});
		await asked.promise;
		put(api, mine);
		done.resolve();
		await run;
		expect([inRun, mine.x]).toEqual([7, 2]);
	});

	it("a host Map put on the root of the api while a run is open counts at once", async () => {
		const api = await load();
		await api.data.getX();
		const map = new Map([["x", 2]]);
		const asked = gate();
		const done = gate();
		let inRun;
		const run = api.slothlet.context.run({}, async () => {
			// An object of the host's own is asked about first, so the api has been walked before the put.
			await api.data.keep({ x: 1 });
			await api.user.readAt("kept");
			asked.resolve();
			await done.promise;
			await api.math.keep(map);
			await api.user.writeDetached(7);
			inRun = await api.user.readDetached();
		});
		await asked.promise;
		api.late = map;
		done.resolve();
		await run;
		expect([inRun, map.get("x")]).toEqual([7, 2]);
	});

	it("a plain object assigned to the root is copied onto the api, so the host's stays its own", async () => {
		const api = await load();
		const mine = { x: 2 };
		api.late = mine;
		await api.data.keep(mine);
		await api.slothlet.context.run({}, async () => {
			await api.user.writeAt("kept", 7);
		});
		expect([mine.x, await api.late.x]).toEqual([7, 2]);
	});

	it("a Map from before a full reload is the host's own", async () => {
		const api = await load();
		await api.data.getX();
		const old = api.data.table;
		await api.slothlet.reload();
		await api.data.getX();
		await api.math.keep(old);
		const seen = await steps(api, { read: () => api.user.readDetached(), write: (v) => api.user.writeDetached(v) });
		expect(seen).toEqual([2, 7, 7, 9, 9]);
	});

	it("an element of a list the module does not export is the host's own once handed back", async () => {
		const api = await load();
		await api.data.keep((await api.data.getList())[0]);
		expect(await steps(api, { read: () => api.user.readAt("kept"), write: (v) => api.user.writeAt("kept", v) })).toEqual([2, 7, 7, 9, 9]);
	});

	it("an object the api holds that a module keeps is each run's own copy", async () => {
		const api = await load();
		await api.data.keep(await api.data.raw("cfg"));
		const seen = [];
		await api.slothlet.context.run({}, async () => {
			await api.user.writeKept(7);
			seen.push(await api.user.readKept());
		});
		seen.push(await api.user.readKept());
		await api.slothlet.context.run({}, async () => {
			seen.push(await api.user.readKept());
		});
		expect(seen).toEqual([7, 2, 2]);
	});

	it("a module's private object the api handed out first stays the run's own copy", async () => {
		const api = await load();
		await api.slothlet.context.run({}, async () => {
			await api.data.getPriv();
			await api.user.handPriv();
			await api.math.take(await api.data.getPriv());
			await api.user.writePriv(5);
			expect(await api.user.readPriv()).toBe(5);
		});
		expect((await api.data.getPriv()).x).toBe(2);
	});

	it("a member denied to a module does not come out through an object handed in", async () => {
		const api = await load();
		await api.math.take(await api.data.raw("cfg"));
		await api.slothlet.context.run({}, async () => {
			await api.math.take(await api.data.raw("cfg"));
			if (config.permissions) await expect(async () => api.user.secret()).rejects.toThrow(/PERMISSION_DENIED/);
			else expect(await api.user.secret()).toBe("s3");
		});
	});
});
