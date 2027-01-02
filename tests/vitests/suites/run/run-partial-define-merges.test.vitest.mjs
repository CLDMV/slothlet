/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-partial-define-merges.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T02:50:02-08:00 (1798023002)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition a run makes that names only some of a member's fields completes from what the member
 * held, as the language's ValidateAndApplyPropertyDescriptor completes one (#2057): fixing an accessor the run made
 * (`{ configurable: false }`) keeps its getter, tightening a data member (`{ writable: false }`) keeps its value, an
 * enumerable-only definition keeps the member's kind whole, and a definition that names data fields over an accessor
 * member takes the definition's kind, as the language converts one. A member the run deleted completes from nothing,
 * a write keeps the member's shape, and the completion reads what the run reads — a write or a delete the host made
 * after the run started does not reach it. An array node's member completes as any other, and so does a member a run
 * opened in another defines.
 *
 * @description
 * Every row defines a member in a run, then makes a second, partial definition of it, and compares what the member
 * reads and the descriptor it reports with the plain object the same steps ran on. The shapes are an accessor, a data
 * member, an enumerable-only definition, data fields over an accessor member, a get-only partial and a set-only
 * partial; the places are the run's root, a node's key and an object the run made. The runs are a full-isolation run's
 * own view (`run.self` — a run with no tree of its own) and a run on the instance (`context.run`, whose code works
 * through the instance's `api`). The scenario rows take the other shapes: a run with a tree of its own (a module the
 * run mounted), a nested run (with a tree of its own too), a run under partial isolation, a member the run deleted, a
 * write or a delete the host made after the run started, the steps after the fix (writes, deletes, a later definition
 * over the fixed member), and the instance the run leaves behind.
 *
 * Fixture: `api_tests/api_test_2057_run_partial_define`, whose `data/obj` holds nothing, so a member a run defines
 * on it is the run's own; `api_tests/api_test_run_write_copies_extra` is the module a run mounts to get a tree of its
 * own.
 * @module tests/vitests/suites/run/run-partial-define-merges
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_2057_run_partial_define/api");
const EXTRA = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_write_copies_extra/api");

const GETTER = () => 8;
const GETTER2 = () => 9;
const SETTER = () => {};
const SETTER2 = () => {};

/** The permission modes the rows run: no permissions key, the system off, on allowing every write, disabled. */
const PERMISSION_MODES = [
	["none", null],
	["off", { mode: "off" }],
	["on", { policy: "allow", caller: { attribution: "precise" }, rules: [] }],
	["disabled", { mode: "disabled" }]
];

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		PERMISSION_MODES.map(([permission, settings]) => ({
			mode,
			runtime,
			settings,
			name: `${mode} / ${runtime} / permissions ${permission}`
		}))
	)
);

describe.each(configs)("a run's partial definition completes from what the member held > $name", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the fixture with the config's mode and runtime, and the permission system on where the config has it.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			...(config.settings ? { permissions: config.settings } : {})
		});
		return api;
	}

	/**
	 * Run `fn` on a full-isolation run's own view — a run with no tree of its own (`run.self`).
	 * @param {function(object): *} fn - What runs on the view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	const inSelfRun = (fn) => api.slothlet.context.run.self({}, (view) => fn(view));

	/**
	 * Run `fn` in a run on the instance (`context.run`), whose code works through the instance's `api`.
	 * @param {function(object): *} fn - What runs on the api.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	const inHostRun = (fn) => api.slothlet.context.run({}, () => fn(api));

	/**
	 * Run `fn` under partial isolation, on the shared `self` the run's view is.
	 * @param {function(object): *} fn - What runs on the shared view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	const inPartialRun = (fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", self: true, fn: (view) => fn(view) });

	/**
	 * Run `fn` on a full-isolation run's own view after the run mounted a module, so it has a tree of its own.
	 * @param {function(object): *} fn - What runs on the view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	const inTreeRun = async (fn) =>
		api.slothlet.context.run.self({}, async (view) => {
			await api.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
			return fn(view);
		});

	/**
	 * Run `fn` on a run opened inside a full-isolation run — the nested run's own view.
	 * @param {function(object): *} fn - What runs on the nested view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	const inNestedRun = (fn) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (inner) => fn(inner)));

	/**
	 * Run `fn` on a nested run's own view after the nested run mounted a module, so it has a tree of its own.
	 * @param {function(object): *} fn - What runs on the nested view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	const inNestedTreeRun = (fn) =>
		api.slothlet.context.run.self({}, () =>
			api.slothlet.context.run.self({}, async (inner) => {
				await api.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
				return fn(inner);
			})
		);

	/**
	 * What the member answers and reports after the two definitions, as a row's twin answers it too.
	 * @param {object} holder - The object to define on.
	 * @param {object} first - The first definition.
	 * @param {object} partial - The second, partial definition.
	 * @returns {object} The read before, the read after and the descriptor's fields.
	 */
	const observed = (holder, first, partial) => {
		Object.defineProperty(holder, "ax", first);
		const before = holder.ax;
		Object.defineProperty(holder, "ax", partial);
		const after = holder.ax;
		const d = Object.getOwnPropertyDescriptor(holder, "ax");
		return {
			before,
			after,
			value: d?.value,
			writable: d?.writable,
			get: typeof d?.get,
			set: typeof d?.set,
			enumerable: d?.enumerable,
			configurable: d?.configurable
		};
	};

	/**
	 * The plain-JS twin of a row: the same two definitions on a plain object.
	 * @param {object} first - The first definition.
	 * @param {object} partial - The second, partial definition.
	 * @returns {object} What the twin answers.
	 */
	const twin = (first, partial) => observed({}, first, partial);

	/**
	 * Play the steps on a holder and report the member's descriptor and presence after, as a row's twin answers it
	 * too.
	 * @param {object} holder - The object to play the steps on.
	 * @param {function(object): *}[] steps - What to do, in order.
	 * @returns {object} The descriptor's fields and whether the member is there.
	 */
	const played = (holder, steps) => {
		for (const step of steps) step(holder);
		const d = Object.getOwnPropertyDescriptor(holder, "ax");
		return {
			value: d?.value,
			writable: d?.writable,
			get: typeof d?.get,
			set: typeof d?.set,
			enumerable: d?.enumerable,
			configurable: d?.configurable,
			has: "ax" in holder
		};
	};

	/**
	 * The plain-JS twin of a played row: the same steps on a plain object.
	 * @param {function(object): *}[] steps - What to do, in order.
	 * @returns {object} What the twin answers.
	 */
	const twinSteps = (steps) => played({}, steps);

	/**
	 * The member's holder at a place of the run's view: the root, a node's key, an array node's key, or an object the run made.
	 * @param {object} view - The run's view (a `run.self` view, or the instance's api inside a run).
	 * @param {string} place - Where the member stands.
	 * @returns {Promise<object>} The holder.
	 */
	const holderAt = async (view, place) => {
		if (place === "root") return view;
		const data = await view.data;
		if (place === "node") return data.obj;
		if (place === "array") return data.arr;
		data.made = {};
		return data.made;
	};

	const shapes = [
		{
			name: "fixing an accessor the run made keeps its getter",
			first: { get: GETTER, configurable: true },
			partial: { configurable: false },
			places: ["root", "node", "made"]
		},
		{
			name: "tightening a data member keeps its value",
			first: { value: 1, writable: true, configurable: true },
			partial: { writable: false },
			places: ["root", "node", "made"]
		},
		{
			name: "an enumerable-only definition keeps the member's kind whole",
			first: { value: 1, configurable: true, enumerable: false },
			partial: { enumerable: true },
			places: ["root", "node", "made"]
		},
		{
			name: "a definition with data fields over an accessor member takes the definition's kind",
			first: { get: GETTER, configurable: true },
			partial: { value: 5, configurable: false },
			places: ["node", "made"]
		},
		{
			name: "a writable-only definition over an accessor member takes the definition's kind",
			first: { get: GETTER, configurable: true },
			partial: { writable: false, configurable: false },
			places: ["node", "made"]
		},
		{
			name: "a get-only definition over an accessor keeps its setter",
			first: { get: GETTER, set: SETTER, configurable: true },
			partial: { get: GETTER2 },
			places: ["node", "made"]
		},
		{
			name: "a set-only definition over an accessor keeps its getter",
			first: { get: GETTER, set: SETTER, configurable: true },
			partial: { set: SETTER2 },
			places: ["node", "made"]
		}
	];

	for (const shape of shapes) {
		for (const place of shape.places) {
			it(`${shape.name} on a run's own view (${place})`, async () => {
				await load();
				const seen = await inSelfRun(async (view) => observed(await holderAt(view, place), shape.first, shape.partial));
				expect(seen).toEqual(twin(shape.first, shape.partial));
			});

			it(`${shape.name} in a run on the instance (${place})`, async () => {
				await load();
				const seen = await inHostRun(async (instance) => observed(await holderAt(instance, place), shape.first, shape.partial));
				expect(seen).toEqual(twin(shape.first, shape.partial));
			});
		}
	}

	it("fixing an accessor the run made on an array node keeps its getter, as on a plain array", async () => {
		await load();
		const shape = { get: GETTER, configurable: true };
		const seen = await inSelfRun(async (view) => observed(await holderAt(view, "array"), shape, { configurable: false }));
		const hostRun = await inHostRun(async (instance) => observed(await holderAt(instance, "array"), shape, { configurable: false }));
		expect(seen).toEqual(observed([], shape, { configurable: false }));
		expect(hostRun).toEqual(observed([], shape, { configurable: false }));
	});

	it("a definition with data fields over an accessor member takes the definition's kind outside runs", async () => {
		await load();
		const node = (await api.data).obj;
		const seen = observed(node, { get: GETTER, configurable: true }, { value: 5, configurable: false });
		expect(seen).toEqual(twin({ get: GETTER, configurable: true }, { value: 5, configurable: false }));
	});

	it("a definition with data fields over an accessor member takes the definition's kind in a run under partial isolation", async () => {
		await load();
		const seen = await inPartialRun(async (view) =>
			observed(await holderAt(view, "node"), { get: GETTER, configurable: true }, { value: 5, configurable: false })
		);
		expect(seen).toEqual(twin({ get: GETTER, configurable: true }, { value: 5, configurable: false }));
	});

	it("a definition with data fields over an accessor member takes the definition's kind in a run with a tree of its own", async () => {
		await load();
		const seen = await inTreeRun(async (view) =>
			observed(await holderAt(view, "node"), { get: GETTER, configurable: true }, { value: 5, configurable: false })
		);
		expect(seen).toEqual(twin({ get: GETTER, configurable: true }, { value: 5, configurable: false }));
	});

	it("a member the run deleted completes from nothing", async () => {
		await load();
		const steps = [
			(holder) => Object.defineProperty(holder, "ax", { value: 1, configurable: true }),
			(holder) => {
				delete holder.ax;
			},
			(holder) => Object.defineProperty(holder, "ax", { configurable: false })
		];
		const seen = await inSelfRun(async (view) => played(await holderAt(view, "node"), steps));
		expect(seen).toEqual(twinSteps(steps));
	});

	it("a member a nested run deleted completes from nothing", async () => {
		await load();
		const steps = [
			(holder) => Object.defineProperty(holder, "ax", { value: 1, configurable: true }),
			(holder) => {
				delete holder.ax;
			},
			(holder) => Object.defineProperty(holder, "ax", { configurable: false })
		];
		const seen = await inNestedRun(async (inner) => played(await holderAt(inner, "node"), steps));
		expect(seen).toEqual(twinSteps(steps));
	});

	it("a member a nested run with a tree of its own deleted completes from nothing", async () => {
		await load();
		const steps = [
			(holder) => Object.defineProperty(holder, "ax", { value: 1, configurable: true }),
			(holder) => {
				delete holder.ax;
			},
			(holder) => Object.defineProperty(holder, "ax", { configurable: false })
		];
		const seen = await inNestedTreeRun(async (inner) => played(await holderAt(inner, "node"), steps));
		expect(seen).toEqual(twinSteps(steps));
	});

	// The rows below hold a run opened in another to what a plain object answers.

	/**
	 * Define a member, fix it with a partial, write it and read it back, logging every answer.
	 * @param {object} node - The object to play on.
	 * @returns {object} The answers.
	 */
	const fixingLog = (node) => {
		const log = {};
		log.first = Reflect.defineProperty(node, "ax", { value: 1, writable: true, enumerable: true, configurable: true });
		log.fixing = Reflect.defineProperty(node, "ax", { configurable: false });
		log.write = Reflect.set(node, "ax", 42);
		log.read = node.ax;
		log.described = played(node, []);
		return log;
	};

	/**
	 * What the holder an outer run sees answers after the run opened in it made its definitions: the member's descriptor
	 * and whether the outer holder has it.
	 * @param {function(object): *} define - What the nested run does on its holder.
	 * @returns {Promise<{described: *, has: *}>} The outer holder's answers.
	 */
	const outerAfterNested = (define) =>
		api.slothlet.context.run.self({}, async (outer) => {
			const outerNode = await holderAt(outer, "node");
			await api.slothlet.context.run.self({}, async (inner) => define(await holderAt(inner, "node")));
			const described = Object.getOwnPropertyDescriptor(outerNode, "ax");
			let has;
			try {
				has = "ax" in outerNode;
			} catch (error) {
				has = error instanceof TypeError ? "threw" : `threw ${typeof error}`;
			}
			return { described, has };
		});

	it("a fixing partial a nested run made is answered as on a plain object at a node (#2149)", async () => {
		await load();
		const seen = await inNestedRun(async (inner) => fixingLog(await holderAt(inner, "node")));
		expect(seen).toEqual(fixingLog({}));
	});

	/**
	 * Define an accessor, fix it with a partial, and read it back, logging every answer.
	 * @param {object} node - The object to play on.
	 * @returns {object} The answers.
	 */
	const accessorLog = (node) => {
		const log = {};
		log.first = Reflect.defineProperty(node, "ax", { get: GETTER, configurable: true });
		log.fixing = Reflect.defineProperty(node, "ax", { configurable: false });
		log.read = node.ax;
		log.described = played(node, []);
		return log;
	};

	it("a fixing partial over an accessor a nested run made is answered as on a plain object at a node (#2149)", async () => {
		await load();
		const seen = await inNestedRun(async (inner) => accessorLog(await holderAt(inner, "node")));
		expect(seen).toEqual(accessorLog({}));
	});

	it("a fixing partial over an accessor a nested run with a tree of its own made is answered as on a plain object at a node (#2149)", async () => {
		await load();
		const seen = await inNestedTreeRun(async (inner) => accessorLog(await holderAt(inner, "node")));
		expect(seen).toEqual(accessorLog({}));
	});

	it("after a nested run's fixing partial, the run outside it holds nothing of the member (#2149)", async () => {
		await load();
		const seen = await outerAfterNested((node) => {
			Reflect.defineProperty(node, "ax", { value: 1, writable: true, enumerable: true, configurable: true });
			Reflect.defineProperty(node, "ax", { configurable: false });
		});
		expect(seen).toEqual({ described: undefined, has: false });
	});

	it("a fixing partial a nested run made at the root is accepted, as on a plain object (#2149)", async () => {
		await load();
		const answered = (holder) => {
			Reflect.defineProperty(holder, "ax", { value: 1, writable: true, enumerable: true, configurable: true });
			try {
				Reflect.defineProperty(holder, "ax", { configurable: false });
				return "accepted";
			} catch (error) {
				return error instanceof TypeError ? "threw" : `threw ${typeof error}`;
			}
		};
		const seen = await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (inner) => answered(inner)));
		expect(seen).toBe(answered({}));
	});

	it("after a nested run's full fixing definition, the run outside it holds nothing of the member (#2149)", async () => {
		await load();
		const seen = await outerAfterNested((node) => {
			Reflect.defineProperty(node, "ax", { value: 1, writable: true, enumerable: true, configurable: false });
		});
		expect(seen).toEqual({ described: undefined, has: false });
	});

	it("a write the host made after the run started does not reach a fixing definition", async () => {
		await load();
		const hostNode = (await api.data).obj;
		hostNode.ax = 0;
		let release;
		const gate = new Promise((resolve) => {
			release = resolve;
		});
		const done = api.slothlet.context.run.self({}, async (view) => {
			const node = await holderAt(view, "node");
			await gate;
			Object.defineProperty(node, "ax", { configurable: false });
			return played(node, []);
		});
		hostNode.ax = 99;
		release();
		const d = await done;
		expect(d).toEqual(twinSteps([(holder) => (holder.ax = 0), (holder) => Object.defineProperty(holder, "ax", { configurable: false })]));
	});

	it("a delete the host made after the run started does not reach a fixing definition", async () => {
		await load();
		const hostNode = (await api.data).obj;
		hostNode.ax = 0;
		let release;
		const gate = new Promise((resolve) => {
			release = resolve;
		});
		const done = api.slothlet.context.run.self({}, async (view) => {
			const node = await holderAt(view, "node");
			await gate;
			Object.defineProperty(node, "ax", { configurable: false });
			return played(node, []);
		});
		delete hostNode.ax;
		release();
		const d = await done;
		expect(d).toEqual(twinSteps([(holder) => (holder.ax = 0), (holder) => Object.defineProperty(holder, "ax", { configurable: false })]));
	});

	it("a write keeps the member's enumerable", async () => {
		await load();
		const steps = [
			(holder) => Object.defineProperty(holder, "ax", { value: 1, writable: true, configurable: true, enumerable: false }),
			(holder) => {
				holder.ax = 3;
			},
			(holder) => Object.defineProperty(holder, "ax", { configurable: false })
		];
		const seen = await inSelfRun(async (view) => played(await holderAt(view, "node"), steps));
		expect(seen).toEqual(twinSteps(steps));
	});

	it("a write keeps the member's enumerable in a nested run (#2149)", async () => {
		await load();
		const steps = [
			(holder) => Object.defineProperty(holder, "ax", { value: 1, writable: true, configurable: true, enumerable: false }),
			(holder) => {
				holder.ax = 3;
			},
			(holder) => Object.defineProperty(holder, "ax", { configurable: false })
		];
		const seen = await inNestedRun(async (inner) => played(await holderAt(inner, "node"), steps));
		expect(seen).toEqual(twinSteps(steps));
	});

	it("an explicit get: undefined clears the getter, and a later definition over the fixed member is refused", async () => {
		await load();
		const steps = [
			(holder) => Object.defineProperty(holder, "ax", { get: GETTER, set: SETTER, configurable: true }),
			(holder) => Object.defineProperty(holder, "ax", { get: undefined, configurable: false })
		];
		const seen = await inSelfRun((view) => {
			const playedSteps = [...steps];
			let later;
			playedSteps.push((holder) => {
				later = Reflect.defineProperty(holder, "ax", { get: GETTER2 });
			});
			const described = played(view, playedSteps);
			return { described, later };
		});
		let twinLater;
		const twinSeen = (() => {
			const playedSteps = [...steps];
			playedSteps.push((holder) => {
				twinLater = Reflect.defineProperty(holder, "ax", { get: GETTER2 });
			});
			return played({}, playedSteps);
		})();
		expect(seen.described).toEqual(twinSeen);
		expect(seen.later).toBe(twinLater);
	});

	it("writes and descriptors after the fix answer as on a plain object", async () => {
		await load();
		const steps = [
			(holder) => Object.defineProperty(holder, "ax", { value: 1, writable: true, configurable: true }),
			(holder) => Object.defineProperty(holder, "ax", { configurable: false }),
			(holder) => {
				holder.ax = 5;
			}
		];
		const seen = await inSelfRun(async (view) => played(await holderAt(view, "node"), steps));
		expect(seen).toEqual(twinSteps(steps));
	});

	it("a delete of a member the run fixed is refused, as on a plain object (#2124)", async () => {
		await load();
		const deleted = (holder) => {
			Object.defineProperty(holder, "ax", { value: 1, writable: true, configurable: true });
			Object.defineProperty(holder, "ax", { configurable: false });
			try {
				return Reflect.deleteProperty(holder, "ax");
			} catch (error) {
				return error instanceof TypeError ? "threw" : `threw ${typeof error}`;
			}
		};
		const seen = await inSelfRun(async (view) => deleted(await holderAt(view, "node")));
		expect(seen).toBe(deleted({}));
	});

	it("the instance holds nothing of a full-isolation run's definitions after the run", async () => {
		await load();
		const view = await inSelfRun(async (runView) => {
			const node = await holderAt(runView, "node");
			Object.defineProperty(node, "ax", { value: 1, writable: true, configurable: true });
			Object.defineProperty(node, "ax", { configurable: false });
			return runView;
		});
		const hostNode = (await api.data).obj;
		expect(hostNode.ax).toBe(undefined);
		expect(Object.getOwnPropertyDescriptor(hostNode, "ax")).toBe(undefined);
		// What the run wrote, the view it kept keeps answering.
		const keptNode = (await view.data).obj;
		expect(keptNode.ax).toBe(1);
		expect(Object.getOwnPropertyDescriptor(keptNode, "ax")?.configurable).toBe(false);
	});

	it("the instance holds what a run under partial isolation defined, completed as the run completed it", async () => {
		await load();
		await inPartialRun(async (view) => {
			const node = await holderAt(view, "node");
			Object.defineProperty(node, "ax", { value: 1, writable: true, configurable: true });
			Object.defineProperty(node, "ax", { configurable: false });
		});
		const hostNode = (await api.data).obj;
		const twinHolder = {};
		Object.defineProperty(twinHolder, "ax", { value: 1, writable: true, configurable: true });
		Object.defineProperty(twinHolder, "ax", { configurable: false });
		expect(Object.getOwnPropertyDescriptor(hostNode, "ax")).toEqual(Object.getOwnPropertyDescriptor(twinHolder, "ax"));
	});

	/** Where the member of the array is first written: in the run with the tree, or in the run opened in it. */
	const writers = [
		["the outer run wrote", "outer"],
		["the nested run wrote", "inner"]
	];

	it.each(writers)(
		"a member of an array %s, fixed by a nested run without a tree of its own, keeps its enumerability",
		async (_name, writer) => {
			await load();
			await api.slothlet.api.add("data.fr", { arr: [1, 2] }, { id: "frozen2057" });
			const definitions = [{ value: 2, configurable: false, writable: false }, { enumerable: false }];
			const attempt = (target) =>
				definitions.map((definition) => {
					let answer = "defined";
					try {
						Object.defineProperty(target, "m", definition);
					} catch (error) {
						answer = error instanceof TypeError ? "TypeError" : "threw";
					}
					return { answer, descriptor: Object.getOwnPropertyDescriptor(target, "m") };
				});
			const plain = [1, 2];
			plain.m = 1;
			const expected = attempt(plain);
			const seen = await inTreeRun(async (view) => {
				if (writer === "outer") view.data.fr.arr.m = 1;
				return api.slothlet.context.run.self({}, (inner) => {
					if (writer === "inner") inner.data.fr.arr.m = 1;
					return attempt(inner.data.fr.arr);
				});
			});
			expect(seen).toEqual(expected);
			expect(Object.getOwnPropertyDescriptor((await api.data).fr.arr, "m")).toBe(undefined);
		}
	);

	/** The values a definition that names only the value may hand a node: a function, a class and an api node. */
	const values = [
		["a function", () => () => 3],
		[
			"a class",
			() =>
				class Made {
					static n = 1;
				}
		],
		["an api node", (view) => view.writer]
	];

	/** The definitions that fix the member as they make it, one naming only the value. */
	const fixing = [
		["naming only the value", (value) => ({ value })],
		["naming configurable: false", (value) => ({ value, configurable: false })]
	];

	// With the permission system on, a member fixed in one step holding a function or a class is refused, on the instance and
	// in a run alike.
	const guarded = config.name.endsWith("permissions on");

	describe.each(fixing)("a member a run without a tree of its own defines on a node, %s", (_how, shape) => {
		it.each(values)("holds %s as on a plain object", async (name, make) => {
			await load();
			await inSelfRun(async (view) => {
				const node = (await view.data).obj;
				const value = make(view);
				if (guarded && name !== "an api node") {
					const host = (await api.data).obj;
					expect(() => Object.defineProperty(host, "pn", shape(value))).toThrow(/PERMISSION_MEMBER_FIXED_OBJECT/);
					expect(() => Object.defineProperty(node, "pn", shape(value))).toThrow(/PERMISSION_MEMBER_FIXED_OBJECT/);
					expect(Object.getOwnPropertyDescriptor(node, "pn")).toBe(undefined);
					return;
				}
				const plain = Object.defineProperty({}, "pn", shape(value));
				Object.defineProperty(node, "pn", shape(value));
				const expected = Object.getOwnPropertyDescriptor(plain, "pn");
				const described = Object.getOwnPropertyDescriptor(node, "pn");
				expect(node.pn === value).toBe(true);
				expect(described.value === value).toBe(true);
				expect([described.writable, described.enumerable, described.configurable]).toEqual([
					expected.writable,
					expected.enumerable,
					expected.configurable
				]);
				expect(Object.keys(node)).toEqual(Object.keys(plain));
			});
		});
	});

	it("a member holding a function read-only takes { configurable: false } alone, on the instance and in a run", async () => {
		await load();
		const held = { value: () => 3, writable: false, enumerable: true, configurable: true };
		const host = (await api.data).obj;
		Object.defineProperty(host, "ph", held);
		expect(Reflect.defineProperty(host, "ph", { configurable: false })).toBe(true);
		// The node holds a function defined on it as a node of its own, so what it answers is what it answers outside a run.
		const outside = host.ph === held.value;
		await inSelfRun(async (view) => {
			const node = (await view.data).obj;
			Object.defineProperty(node, "pr", held);
			expect(Reflect.defineProperty(node, "pr", { configurable: false })).toBe(true);
			expect(node.pr === held.value).toBe(outside);
			expect(node.pr()).toBe(3);
			expect(Object.getOwnPropertyDescriptor(node, "pr")).toMatchObject({ writable: false, configurable: false });
		});
	});
});

/** The write rows' configs: every mode and runtime under each of the four permission modes. */
const WRITE_CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => PERMISSION_MODES.map(([permission, settings]) => ({ mode, runtime, permission, settings })))
);

describe.each(WRITE_CONFIGS)(
	"a write to a member the run holds as read-only data is refused (#2146) — $mode / $runtime / permissions $permission",
	({ mode, runtime, settings }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load the fixture with the config's mode and runtime, and the permission system where the config has it.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(settings ? { permissions: settings } : {}) });
			return api;
		}

		/**
		 * Play the steps on a holder and report the member's descriptor and presence after.
		 * @param {object} holder - The object to play the steps on.
		 * @param {function(object): *}[] steps - What to do, in order.
		 * @returns {object} What the steps left, as the descriptor's fields tell it.
		 */
		const played = (holder, steps) => {
			for (const step of steps) step(holder);
			const d = Object.getOwnPropertyDescriptor(holder, "k");
			return {
				value: d?.value,
				writable: d?.writable,
				get: typeof d?.get,
				set: typeof d?.set,
				enumerable: d?.enumerable,
				configurable: d?.configurable,
				has: "k" in holder
			};
		};

		/**
		 * The plain-JS twin of a played row: the same steps on a plain object.
		 * @param {function(object): *}[] steps - What to do, in order.
		 * @returns {object} What the twin answers.
		 */
		const twinSteps = (steps) => played({}, steps);

		it("a write to a member the run defined read-only is refused at a node, as on a plain object", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run.self({}, async (view) => played(await (await view.data).obj, steps));
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a write to a member the run defined read-only is refused at the root, as on a plain object", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run.self({}, (view) => played(view, steps));
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a write to a member the run defined read-only is refused at a node in a run on the instance, as on a plain object", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run({}, async () => played(await (await api.data).obj, steps));
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a write to a member the run defined read-only is refused at the root in a run on the instance, as on a plain object", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run({}, () => played(api, steps));
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a member a definition that names no writable made is read-only", async () => {
			await load();
			const steps = [(holder) => Object.defineProperty(holder, "k", { configurable: true }), (holder) => Reflect.set(holder, "k", 42)];
			const seen = await api.slothlet.context.run.self({}, async (view) => played(await (await view.data).obj, steps));
			// The member is made with no writable, so it is read-only as a fresh one on a plain object is. A definition
			// that omits `configurable` too reports it configurable (#1497's ruling), so the row names it.
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a member an enumerable-only definition made is read-only", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { enumerable: true, configurable: true }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run.self({}, async (view) => played(await (await view.data).obj, steps));
			// The member is made with no writable, so it is read-only as a fresh one on a plain object is; the row
			// names `configurable` for the reason the row above gives.
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a member an accessor converted to data with writable false made is read-only", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { get: () => 7, configurable: true }),
				(holder) => Object.defineProperty(holder, "k", { value: 5, writable: false }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run.self({}, async (view) => played(await (await view.data).obj, steps));
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a member a deleted one redefined with a partial made is read-only", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { value: 1, configurable: true }),
				(holder) => {
					delete holder.k;
				},
				(holder) => Object.defineProperty(holder, "k", { configurable: true }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run.self({}, async (view) => played(await (await view.data).obj, steps));
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a member re-enabled as writable keeps its enumerable through a write at a node", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true }),
				(holder) => Object.defineProperty(holder, "k", { writable: true }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run.self({}, async (view) => played(await (await view.data).obj, steps));
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a member re-enabled as writable keeps its enumerable through a write at the root", async () => {
			await load();
			const steps = [
				(holder) => Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true }),
				(holder) => Object.defineProperty(holder, "k", { writable: true }),
				(holder) => Reflect.set(holder, "k", 42)
			];
			const seen = await api.slothlet.context.run.self({}, (view) => played(view, steps));
			expect(seen).toEqual(twinSteps(steps));
		});

		it("a strict-mode assignment to a member the run defined read-only throws a TypeError at a node, as on a plain object", async () => {
			await load();
			const assign = (holder) => {
				Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true });
				try {
					holder.k = 42;
					return "wrote";
				} catch (error) {
					return error instanceof TypeError ? "TypeError" : `threw ${typeof error}`;
				}
			};
			const seen = await api.slothlet.context.run.self({}, async (view) => assign(await (await view.data).obj));
			expect(seen).toBe(assign({}));
			expect(seen).toBe("TypeError");
		});

		it("a strict-mode assignment to a member the run defined read-only throws a TypeError at the root, as on a plain object", async () => {
			await load();
			const assign = (holder) => {
				Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true });
				try {
					holder.k = 42;
					return "wrote";
				} catch (error) {
					return error instanceof TypeError ? "TypeError" : `threw ${typeof error}`;
				}
			};
			const seen = await api.slothlet.context.run.self({}, (view) => assign(view));
			expect(seen).toBe(assign({}));
		});

		it("a strict-mode assignment in a run on the instance throws a TypeError, as on a plain object", async () => {
			await load();
			const assign = (holder) => {
				Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true });
				try {
					holder.k = 42;
					return "wrote";
				} catch (error) {
					return error instanceof TypeError ? "TypeError" : `threw ${typeof error}`;
				}
			};
			const seen = await api.slothlet.context.run({}, async () => assign(await (await api.data).obj));
			expect(seen).toBe(assign({}));
		});

		it("a write to a member a nested run defined read-only on a value the host stored is refused, as on a plain object (#2149)", async () => {
			await load();
			api.cfg = { a: 1 };
			const steps = (cfg) => {
				const log = {};
				log.define = Reflect.defineProperty(cfg, "a", { value: 5, writable: false });
				log.write = Reflect.set(cfg, "a", 9);
				log.read = cfg.a;
				log.desc = Object.getOwnPropertyDescriptor(cfg, "a");
				return log;
			};
			const seen = await api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (inner) => steps(inner.cfg)));
			expect(seen).toEqual(steps({ a: 1 }));
		});

		it("a write to a member a nested run defined read-only on a value the run outside it stored is refused, as on a plain object (#2149)", async () => {
			await load();
			const seen = await api.slothlet.context.run.self({}, (outer) => {
				outer.cfg = { a: 1 };
				return api.slothlet.context.run.self({}, (inner) => {
					const log = {};
					log.define = Reflect.defineProperty(inner.cfg, "a", { value: 5, writable: false });
					log.write = Reflect.set(inner.cfg, "a", 9);
					log.read = inner.cfg.a;
					return log;
				});
			});
			// The write in the nested run is refused and the member keeps the value the definition made, as the same
			// steps on a plain object answer.
			const twin = { cfg: { a: 1 } };
			Reflect.defineProperty(twin.cfg, "a", { value: 5, writable: false });
			const twinWrite = Reflect.set(twin.cfg, "a", 9);
			expect(seen).toEqual({ define: true, write: twinWrite, read: twin.cfg.a });
		});
	}
);

/** The deny rows' configs: every mode and runtime under each attribution the rules are checked with. */
const DENY_CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);

describe.each(DENY_CONFIGS)(
	"a write the rules refuse to a member the run holds read-only is refused by the rules (#2146) — $mode / $runtime / $attribution attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load the fixture with every write allowed and, when asked, a deny on the member.
		 * @param {string|null} deny - The path of the member to deny writes to, or null for no deny.
		 * @returns {Promise<object>} The api.
		 */
		async function load(deny) {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: {
					policy: "allow",
					caller: { attribution },
					rules: [
						{ caller: "**", target: "**:write", effect: "allow" },
						...(deny === null ? [] : [{ caller: "writer.**", target: `${deny}:write`, effect: "deny" }])
					]
				}
			});
			return api;
		}

		/**
		 * Define `k` read-only in a run, have the module assign it, and report the answer and what the run reads after.
		 * @param {"root"|"node"} place - Where the member stands.
		 * @returns {Promise<{answer: string, read: *}>} How the module's write went, and the member's value after.
		 */
		const writtenInRun = (place) =>
			api.slothlet.context.run.self({}, async (view) => {
				const holder = place === "root" ? view : (await view.data).obj;
				Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true });
				const answer = await api.writer.assign(place, "k", 42);
				return { answer, read: holder.k };
			});

		it.each([
			["node", "data.obj.k"],
			["root", "k"]
		])("a deny on the member gives PERMISSION_DENIED at the %s", async (place, member) => {
			await load(member);
			expect(await writtenInRun(place)).toEqual({ answer: "PERMISSION_DENIED", read: 5 });
		});

		it.each(["node", "root"])("a write the rules allow is refused with a TypeError at the %s", async (place) => {
			await load(null);
			expect(await writtenInRun(place)).toEqual({ answer: "TypeError", read: 5 });
		});

		/**
		 * Define `k` fixed read-only (`configurable: false`) in a run, have the module assign it, and report the answer and what the
		 * run reads after.
		 * @param {"root"|"node"} place - Where the member stands.
		 * @returns {Promise<{answer: string, read: *}>} How the module's write went, and the member's value after.
		 */
		const writtenFixedInRun = (place) =>
			api.slothlet.context.run.self({}, async (view) => {
				const holder = place === "root" ? view : (await view.data).obj;
				Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: false });
				const answer = await api.writer.assign(place, "k", 42);
				return { answer, read: holder.k };
			});

		it.each([
			["node", "data.obj.k"],
			["root", "k"]
		])("a deny on a member the run fixed read-only gives PERMISSION_DENIED at the %s", async (place, member) => {
			await load(member);
			expect(await writtenFixedInRun(place)).toEqual({ answer: "PERMISSION_DENIED", read: 5 });
		});

		it.each(["node", "root"])(
			"a write the rules allow to a member the run fixed read-only is refused with a TypeError at the %s",
			async (place) => {
				await load(null);
				expect(await writtenFixedInRun(place)).toEqual({ answer: "TypeError", read: 5 });
			}
		);
	}
);

describe.each(DENY_CONFIGS)(
	"a definition a run opened in another makes leaves another instance's accessor whole — $mode / $runtime / $attribution attribution",
	({ mode, runtime, attribution }) => {
		let api;
		let other;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			await other?.slothlet?.shutdown?.();
			api = null;
			other = null;
		});

		/**
		 * Make a nested definition on one instance whose permission condition, once, fixes an accessor on a node of another
		 * instance (the host's definition, or one made in a run the other instance has open), and report what that accessor
		 * holds after.
		 * @param {boolean} inRun - Whether the other instance has a run open for the definition the condition makes.
		 * @returns {Promise<{get: string, set: string, configurable: boolean, answer: string}>} The accessor's descriptor and how the nested definition went.
		 */
		const fixedFromCondition = async (inRun) => {
			let armed = false;
			let fix = () => {};
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: {
					policy: "allow",
					caller: { attribution },
					rules: [
						{
							caller: "writer.**",
							target: "**:write",
							effect: "allow",
							condition: () => {
								if (armed) {
									armed = false;
									fix();
								}
								return true;
							}
						}
					]
				}
			});
			other = await slothlet({ base: BASE, mode, runtime, silent: true });
			const body = async () => {
				const node = (await other.data).obj;
				Object.defineProperty(node, "ax", { get: GETTER, set: SETTER, configurable: true });
				fix = () => Object.defineProperty(node, "ax", { configurable: false });
				armed = true;
				const answer = await api.slothlet.context.run.self({}, () =>
					api.slothlet.context.run.self({}, () => api.writer.define("node", "made", { value: 1, configurable: true }))
				);
				const d = Object.getOwnPropertyDescriptor(node, "ax");
				return { get: typeof d?.get, set: typeof d?.set, configurable: d?.configurable, answer };
			};
			return inRun ? other.slothlet.context.run({}, body) : body();
		};

		it.each([
			["the host", false],
			["a run the other instance has open", true]
		])(
			"a condition that fixes an accessor on another instance during a nested definition keeps its getter and setter (%s)",
			async (_name, inRun) => {
				const plain = {};
				Object.defineProperty(plain, "ax", { get: GETTER, set: SETTER, configurable: true });
				Object.defineProperty(plain, "ax", { configurable: false });
				const d = Object.getOwnPropertyDescriptor(plain, "ax");
				expect(await fixedFromCondition(inRun)).toEqual({ get: typeof d.get, set: typeof d.set, configurable: false, answer: "defined" });
			}
		);
	}
);

describe.each(configs)("a node a run held from before it got a tree of its own is defined on as a plain object is — $name", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * The member's two definitions on a node read before the run mounts a module, and what each answered.
	 * @param {object} first - The first definition, made before the mount.
	 * @param {object} second - The second, made after it.
	 * @returns {Promise<{answer: string, read: *, instance: (PropertyDescriptor|undefined)}>} How the second definition went, what the held node reads, and what the instance holds.
	 */
	const heldAcrossMount = async (first, second) => {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			...(config.settings ? { permissions: config.settings } : {})
		});
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			const node = (await view.data).obj;
			Object.defineProperty(node, "ax", first);
			await api.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
			let answer = "defined";
			try {
				Object.defineProperty(node, "ax", second);
			} catch (error) {
				answer = error instanceof TypeError ? "TypeError" : "threw";
			}
			let read;
			try {
				read = node.ax;
			} catch {
				read = "threw";
			}
			return { answer, read };
		});
		return { ...seen, instance: Object.getOwnPropertyDescriptor((await api.data).obj, "ax") };
	};

	/**
	 * The same two definitions on a plain object.
	 * @param {object} first - The first definition.
	 * @param {object} second - The second definition.
	 * @returns {{answer: string, read: *}} How the second went and what the object reads.
	 */
	const plainTwin = (first, second) => {
		const holder = {};
		Object.defineProperty(holder, "ax", first);
		let answer = "defined";
		try {
			Object.defineProperty(holder, "ax", second);
		} catch (error) {
			answer = error instanceof TypeError ? "TypeError" : "threw";
		}
		return { answer, read: holder.ax };
	};

	const shapes = [
		["an accessor made data and fixed", { get: GETTER, configurable: true }, { writable: false, configurable: false }],
		["a data member fixed", { value: 1, writable: true, enumerable: true, configurable: true }, { configurable: false }],
		[
			"a data member fixed read-only",
			{ value: 1, writable: true, enumerable: true, configurable: true },
			{ writable: false, configurable: false }
		],
		["a read-only member fixed", { value: 1, writable: false, enumerable: true, configurable: true }, { configurable: false }],
		[
			"a writable member fixed non-enumerable",
			{ value: 1, writable: true, enumerable: true, configurable: true },
			{ enumerable: false, configurable: false }
		]
	];

	it.each(shapes)("a definition of %s is accepted as on a plain object", async (_name, first, second) => {
		const seen = await heldAcrossMount(first, second);
		expect(seen.answer).toBe(plainTwin(first, second).answer);
	});

	it.each(shapes.slice(1))(
		"a definition of %s through the held node reads as on a plain object and leaves the instance alone (#2284)",
		async (_name, first, second) => {
			const seen = await heldAcrossMount(first, second);
			expect(seen.read).toBe(plainTwin(first, second).read);
			expect(seen.instance).toBe(undefined);
		}
	);
});

describe.each(DENY_CONFIGS)(
	"a definition a run makes on a member a module may not read leaves it out of that module's listing — $mode / $runtime / $attribution attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it.each([
			["{ enumerable: false }", { enumerable: false }],
			["{}", {}]
		])("after the host's %s in the run", async (_name, definition) => {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				permissions: { policy: "allow", caller: { attribution }, rules: [] }
			});
			await api.slothlet.api.add("data.fr", { arr: [{ secret: "S3", ok: 1 }] }, { id: "denied2057" });
			api.slothlet.permissions.rules.add({ caller: "writer.**", target: "data.fr.arr.*.secret", effect: "deny" });
			const seen = await api.slothlet.context.run.self({}, async (view) => {
				Object.defineProperty((await view.data).fr.arr[0], "secret", definition);
				return api.writer.listing();
			});
			expect(seen).toEqual({ keys: ["ok"], clone: { ok: 1 } });
		});
	}
);

describe.each(configs)("a run fixing a member of the api root answers as the same call outside a run — $name", (config) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	// With the permission system on, a member fixed in one step holding a function or an object is refused.
	const guarded = config.name.endsWith("permissions on");

	const values = [
		["a function", () => () => 3],
		["an object", () => ({ hidden: "H" })],
		["an array", () => [{ hidden: "H" }]],
		[
			"a class instance",
			() =>
				new (class Held {
					hidden = "H";
				})()
		],
		["a class", () => class Made {}]
	];

	/** What the member holds before, and the definition that fixes it. */
	const shapes = [
		["a new member, naming configurable: false", () => {}, (value) => ({ value, configurable: false })],
		["a new member, naming writable and configurable false", () => {}, (value) => ({ value, writable: false, configurable: false })],
		[
			"an assigned member",
			(holder) => {
				holder.zk = 1;
			},
			(value) => ({ value, writable: false, configurable: false })
		],
		[
			"a member fixed writable, made read-only",
			(holder) => Object.defineProperty(holder, "zk", { value: 1, writable: true, enumerable: true, configurable: false }),
			(value) => ({ value, writable: false })
		]
	];

	const inRun = (fn) => api.slothlet.context.run.self({}, fn);

	const places = [
		["a run", inRun],
		["a run opened in another", (fn) => inRun(() => inRun(fn))],
		[
			"a run with a tree of its own",
			(fn) =>
				inRun(async (view) => {
					await view.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
					return fn(view);
				})
		]
	];

	/**
	 * Fix the member on a holder and report how that went and what the holder then reports of it.
	 * @param {object} holder - The api, or a run's view of it.
	 * @param {function(object): *} prepare - What makes the member before.
	 * @param {PropertyDescriptor} definition - The definition.
	 * @returns {object} The answer and the member's attributes.
	 */
	const fixedOn = (holder, prepare, definition) => {
		prepare(holder);
		let answer = "taken";
		try {
			Object.defineProperty(holder, "zk", definition);
		} catch (error) {
			answer = error.code ?? error.constructor.name;
		}
		const d = Object.getOwnPropertyDescriptor(holder, "zk");
		return { answer, writable: d?.writable, configurable: d?.configurable };
	};

	// A run with a tree of its own throws a proxy TypeError for a fixing definition at the root while nothing refuses it
	// (#2149), so it has rows only where one is refused.
	describe.each(guarded ? places : places.slice(0, 2))("in %s", (place, open) => {
		// There the first of a member fixed writable's two definitions throws that TypeError itself (#2149).
		const rows = place === "a run with a tree of its own" ? shapes.slice(0, 3) : shapes;

		describe.each(rows)("%s", (_shape, prepare, definition) => {
			it.each(values)("holding %s", async (_name, make) => {
				await load();
				const outside = fixedOn(api, prepare, definition(make()));
				if (guarded) expect(outside.answer).toBe("PERMISSION_MEMBER_FIXED_OBJECT");
				await api.slothlet.shutdown();
				await load();
				await open((view) => {
					expect(fixedOn(view, prepare, definition(make()))).toEqual(outside);
				});
			});
		});
	});

	/**
	 * Load the fixture with the config's mode and runtime, and the permission system where the config has it.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			...(config.settings ? { permissions: config.settings } : {})
		});
		return api;
	}
});
