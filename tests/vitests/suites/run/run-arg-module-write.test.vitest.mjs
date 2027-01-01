/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-arg-module-write.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:09-08:00 (1798825629)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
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

	/** Each kind of object: the fixture's on the api, and one of the host's own. */
	const KINDS = {
		"a Map": ["table", () => new Map([["x", 2]]), (o) => o.get("x")],
		"a Set": ["tags", () => new Set([2]), (o) => Math.max(...o)],
		"a Date": ["when", () => new Date(2), (o) => o.getTime()],
		"a typed array": ["bytes", () => new Uint8Array([2]), (o) => o[0]],
		"a class instance": [
			"box",
			() =>
				new (class Own {
					x = 2;
				})(),
			(o) => o.x
		],
		"an array": ["list", () => [2], (o) => o[0]],
		"a plain object": ["cfg", () => ({ x: 2 }), (o) => o.x]
	};

	/** How the host passes the object in: what it does with the api to have it written from a run. */
	const PASSED = {
		"by the run through its view": (api, o, use) =>
			api.slothlet.context.run.self({}, async (view) => {
				await view.data.keep(o);
				await use(view);
			}),
		"by the run through api": (api, o, use) =>
			api.slothlet.context.run({}, async () => {
				await api.data.keep(o);
				await use(api);
			}),
		"before the run": async (api, o, use) => {
			await api.data.keep(o);
			await api.slothlet.context.run({}, () => use(api));
		}
	};

	it.each(Object.keys(KINDS))("%s the host passed in is one live object, on the api or not", async (kind) => {
		const [name, make, valueOf] = KINDS[kind];
		const sources = {
			own: async () => make(),
			"on the api": async (api) => (await api.data.held(name))[0],
			...(["table", "tags", "when", "bytes"].includes(name)
				? {
						"read off the api": async (api) => {
							await api.data.getX();
							return api.data[name];
						}
					}
				: {})
		};
		for (const [source, get] of Object.entries(sources)) {
			for (const [passed, run] of Object.entries(PASSED)) {
				const api = await load();
				const o = await get(api);
				const seen = [];
				await run(api, o, async (at) => {
					await at.user.pokeKept(7);
					seen.push(await at.user.peekKept(), valueOf(o), await at.user.same(o));
				});
				seen.push(valueOf(o));
				if (source !== "own") seen.push(valueOf((await api.data.held(name))[0]));
				// Whether a module finds it the same object is what a module finds outside a run.
				const plain = await api.user.same(o);
				if (kind !== "a class instance") expect(plain).toBe(true);
				expect(seen, `${source}, passed ${passed}`).toEqual([7, 7, plain, 7, ...(source === "own" ? [] : [7])]);
			}
		}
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

	/**
	 * The object that sits at `api.data.rows[0]`, as the host is handed it through a new array.
	 * @param {object} api - The api.
	 * @returns {Promise<object>} The object.
	 */
	const rowOf = async (api) => (await api.data.pick())[0];

	it("an object on the api that the host handed to a call before the run is one live object", async () => {
		const api = await load();
		const o = await rowOf(api);
		await api.data.keep(o);
		const seen = [];
		await api.slothlet.context.run({}, async () => {
			await api.user.writeKept(7);
			seen.push(await api.user.readKept(), await api.user.readRow());
		});
		expect(seen).toEqual([7, 7]);
		expect([o.x, api.data.rows[0].x]).toEqual([7, 7]);
	});

	it("an object on the api that the host handed to a call shows the host's write during the run", async () => {
		const api = await load();
		const o = await rowOf(api);
		await api.data.keep(o);
		const seen = [];
		await api.slothlet.context.run({}, async () => {
			await api.user.writeKept(7);
			o.x = 9;
			seen.push(await api.user.readKept(), await api.user.readRow());
		});
		expect(seen).toEqual([9, 9]);
		expect([o.x, api.data.rows[0].x]).toEqual([9, 9]);
	});

	it("an object on the api passed straight to a call during the run is one live object", async () => {
		const api = await load();
		const o = await rowOf(api);
		const seen = [];
		await api.slothlet.context.run({}, async () => {
			seen.push(await api.user.take(o, 7), await api.user.readRow());
		});
		expect(seen).toEqual([7, 7]);
		expect([o.x, api.data.rows[0].x]).toEqual([7, 7]);
	});

	it("a write through self with nothing passed in stays in the run", async () => {
		const api = await load();
		const seen = [];
		await api.slothlet.context.run({}, async () => {
			await api.user.writeRow(7);
			seen.push(await api.user.readRow());
		});
		expect(seen).toEqual([7]);
		expect((await rowOf(api)).x).toBe(2);
	});

	it("a module the rules keep from a member, or that does not own it, is refused it through self after it was handed in", async () => {
		if (!config.permissions) return;
		for (const [who, target, read, refused] of [
			["user", "data.rows.**", "PERMISSION_DENIED", "PERMISSION_DENIED"],
			["user", "data.rows.**:write", 2, "PERMISSION_DENIED"],
			["ext", undefined, 2, "LOOSE_SET_NOT_OWNED"]
		]) {
			const rules = target ? [{ caller: "user.**", target, effect: "deny" }] : [];
			const api = await slothlet({
				base: BASE,
				mode: config.mode,
				runtime: config.runtime,
				silent: true,
				permissions: { policy: "allow", rules }
			});
			opened.push(api);
			await api.slothlet.api.add("ext", path.join(BASE, "../ext"));
			await api.data.keep(await rowOf(api));
			await api.slothlet.context.run({}, async () => {
				const answer = await api[who].readRow().catch((error) => error.code);
				expect(answer).toBe(read);
				await expect(async () => api[who].writeRow(7)).rejects.toMatchObject({ code: refused });
			});
			expect(api.data.rows[0].x).toBe(2);
		}
	});

	it("an object on the api that the host handed to a call is reached through it as the module holding it reaches it", async () => {
		if (!config.permissions) return;
		const deny = (target) => [{ caller: "user.**", target, effect: "deny" }];
		for (const [who, rules] of [
			["user", []],
			["user", deny("data.rows.**")],
			["user", deny("data.rows.**:write")],
			["ext", []]
		]) {
			for (const [route, keep] of [
				["Kept", "before"],
				["Kept", "at use"],
				["First", "before"],
				["arg", "never"]
			]) {
				for (const inRun of [false, true]) {
					const api = await slothlet({
						base: BASE,
						mode: config.mode,
						runtime: config.runtime,
						silent: true,
						permissions: { policy: "allow", rules }
					});
					opened.push(api);
					await api.slothlet.api.add("ext", path.join(BASE, "../ext"));
					const o = await rowOf(api);
					if (keep === "before") await api.data.keep(o);
					const use = async () => {
						if (keep === "at use") await api.data.keep(o);
						if (route === "arg") {
							expect(await api[who].take(o, 7)).toBe(7);
							return;
						}
						expect(await api[who][`read${route}`]()).toBe(2);
						await api[who][`write${route}`](7);
						expect(await api[who][`read${route}`]()).toBe(7);
					};
					if (inRun) await api.slothlet.context.run({}, use);
					else await use();
					expect([o.x, (await rowOf(api)).x]).toEqual([7, 7]);
				}
			}
		}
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
