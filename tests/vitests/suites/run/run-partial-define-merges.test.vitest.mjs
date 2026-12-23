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
 * after the run started does not reach it. An array node's member completes as any other. A run opened in another keeps what it answers on `next`
 * until #2149 completes it there, so its rows hold it to the plain-JS answer as `it.fails`.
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
		// A run opened in another keeps next's answer: its definition is kept as it was given, which here is what the
		// member completing from nothing answers too. What a nested run's defines reach there is #2149's.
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
		// A run opened in another keeps next's answer, with a tree of its own as without one: its definition is kept
		// as it was given, which here is what the member completing from nothing answers too (#2149).
		expect(seen).toEqual(twinSteps(steps));
	});

	// The rows below hold a nested run to what a plain object answers. A run opened in another answers as next does until
	// #2149 gives it the same completion, so each is `it.fails` against the plain-JS twin and names the issue.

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

	it.fails("a fixing partial a nested run made is answered as on a plain object at a node (#2149)", async () => {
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

	it.fails("a fixing partial over an accessor a nested run made is answered as on a plain object at a node (#2149)", async () => {
		await load();
		const seen = await inNestedRun(async (inner) => accessorLog(await holderAt(inner, "node")));
		expect(seen).toEqual(accessorLog({}));
	});

	// In lazy mode the node a run with a tree of its own reads is the instance's, not the run's copy, so the definition is
	// made there and answers as a definition outside a run does: as a plain object. Eager answers as next does (#2149).
	const itNestedTree = config.mode === "lazy" ? it : it.fails;
	itNestedTree(
		"a fixing partial over an accessor a nested run with a tree of its own made is answered as on a plain object at a node (#2149)",
		async () => {
			await load();
			const seen = await inNestedTreeRun(async (inner) => accessorLog(await holderAt(inner, "node")));
			expect(seen).toEqual(accessorLog({}));
		}
	);

	it.fails("after a nested run's fixing partial, the run outside it holds nothing of the member (#2149)", async () => {
		await load();
		const seen = await outerAfterNested((node) => {
			Reflect.defineProperty(node, "ax", { value: 1, writable: true, enumerable: true, configurable: true });
			Reflect.defineProperty(node, "ax", { configurable: false });
		});
		expect(seen).toEqual({ described: undefined, has: false });
	});

	it.fails("a fixing partial a nested run made at the root is accepted, as on a plain object (#2149)", async () => {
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

	it.fails("after a nested run's full fixing definition, the run outside it holds nothing of the member (#2149)", async () => {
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

	it.fails("a write keeps the member's enumerable in a nested run (#2149)", async () => {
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

	it.fails("a delete of a member the run fixed is refused, as on a plain object (#2124)", async () => {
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

		it.fails(
			"a write to a member a nested run defined read-only on a value the host stored is refused, as on a plain object (#2149)",
			async () => {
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
			}
		);

		it("a write to a member a nested run defined read-only on a value the run outside it stored is answered as next answers (#2149)", async () => {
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
			// A run opened in another keeps next's answer: the write there is refused and the member keeps the value
			// the definition made, as the same steps on a plain object answer. What a nested run's writes reach is
			// #2149's.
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
	"a definition a run opened in another makes keeps next's answer for its own member alone — $mode / $runtime / $attribution attribution",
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

	it.fails.each(shapes.slice(1))(
		"a definition of %s through the held node reads as on a plain object and leaves the instance alone (#2284)",
		async (_name, first, second) => {
			const seen = await heldAcrossMount(first, second);
			expect(seen.read).toBe(plainTwin(first, second).read);
			expect(seen.instance).toBe(undefined);
		}
	);
});

describe.each(DENY_CONFIGS)(
	"a write a run makes to a member it fixed is refused as on a plain object, by the rules first — $mode / $runtime / $attribution attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load the fixture with every write allowed and, when asked, a deny on the member a module writes.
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

		const FIXED = { value: 1, writable: false, configurable: false };
		const settle = (fn) => {
			try {
				return fn();
			} catch (error) {
				return error instanceof TypeError ? "TypeError" : "threw";
			}
		};

		/**
		 * The steps on a plain object: the member fixed, then a write.
		 * @returns {{write: boolean, read: *}} What the write answers and the member reads.
		 */
		const plain = () => {
			const holder = {};
			Object.defineProperty(holder, "k", FIXED);
			return { write: Reflect.set(holder, "k", 42), read: holder.k };
		};

		/**
		 * Hold an object the run made, fix `k` on it before or after the run mounts a module, and write to it.
		 * @param {"before"|"after"} when - Whether the member is fixed before the run gets its tree, or after.
		 * @param {"direct"|"module"} writer - Whether the run's own code writes, or a module assigns.
		 * @returns {Promise<*>} What the write answered and what the member reads.
		 */
		const heldMade = (when, writer) =>
			api.slothlet.context.run.self({}, async (view) => {
				const data = await view.data;
				data.made = {};
				const held = data.made;
				if (when === "before") Object.defineProperty(held, "k", FIXED);
				await api.slothlet.api.add("extra2057", EXTRA, { id: "extra2057" });
				if (when === "after") Object.defineProperty(held, "k", FIXED);
				if (writer === "module") return { answer: await api.writer.assign("made", "k", 42), read: settle(() => held.k) };
				return { write: settle(() => Reflect.set(held, "k", 42)), read: settle(() => held.k) };
			});

		it.each(["before", "after"])("a write to a member fixed %s the run got its tree is refused on a held run-made object", async (when) => {
			await load(null);
			expect(await heldMade(when, "direct")).toEqual(plain());
		});

		it.each(["before", "after"])(
			"a module's write the rules allow to a member fixed %s the run got its tree is a TypeError on a held run-made object",
			async (when) => {
				await load(null);
				expect(await heldMade(when, "module")).toEqual({ answer: "TypeError", read: 1 });
			}
		);

		it.each(["before", "after"])(
			"a module's write the rules deny to a member fixed %s the run got its tree is PERMISSION_DENIED on a held run-made object",
			async (when) => {
				await load("data.made.k");
				expect(await heldMade(when, "module")).toEqual({ answer: "PERMISSION_DENIED", read: 1 });
			}
		);

		/**
		 * In a run nested in another, fix `k` on a node and write to it.
		 * @param {"direct"|"module"} writer - Whether the nested run's own code writes, or a module assigns.
		 * @returns {Promise<*>} What the write answered and what the member reads.
		 */
		const nestedNode = (writer) =>
			api.slothlet.context.run.self({}, () =>
				api.slothlet.context.run.self({}, async (inner) => {
					const node = (await inner.data).obj;
					settle(() => Reflect.defineProperty(node, "k", FIXED));
					if (writer === "module") return { answer: await api.writer.assign("node", "k", 42), read: settle(() => node.k) };
					return { write: settle(() => Reflect.set(node, "k", 42)), read: settle(() => node.k) };
				})
			);

		it("a write to a member fixed in a nested run is refused", async () => {
			await load(null);
			expect(await nestedNode("direct")).toEqual(plain());
		});

		it("a module's write the rules allow to a member fixed in a nested run is a TypeError", async () => {
			await load(null);
			expect(await nestedNode("module")).toEqual({ answer: "TypeError", read: 1 });
		});

		it("a module's write the rules deny to a member fixed in a nested run is PERMISSION_DENIED", async () => {
			await load("data.obj.k");
			expect(await nestedNode("module")).toEqual({ answer: "PERMISSION_DENIED", read: 1 });
		});

		/**
		 * On a namespace only the run wrote, make `k` read-only and write to it.
		 * @param {"direct"|"module"} writer - Whether the run's own code writes, or a module assigns.
		 * @returns {Promise<*>} What the write answered and what the member reads.
		 */
		const deepNamespace = (writer) =>
			api.slothlet.context.run.self({}, async (view) => {
				view["deep.z"] = 1;
				Object.defineProperty(view.deep, "k", { value: 5, writable: false, configurable: true });
				if (writer === "module") return { answer: await api.writer.assign("deep", "k", 42), read: settle(() => view.deep.k) };
				return { write: settle(() => Reflect.set(view.deep, "k", 42)), read: settle(() => view.deep.k) };
			});

		it("a write to a read-only member of a namespace only the run wrote is refused", async () => {
			await load(null);
			const holder = {};
			Object.defineProperty(holder, "k", { value: 5, writable: false, configurable: true });
			expect(await deepNamespace("direct")).toEqual({ write: Reflect.set(holder, "k", 42), read: 5 });
		});

		it("a module's write the rules allow to a read-only member of a namespace only the run wrote is a TypeError", async () => {
			await load(null);
			expect(await deepNamespace("module")).toEqual({ answer: "TypeError", read: 5 });
		});

		it("a module's write the rules deny to a read-only member of a namespace only the run wrote is PERMISSION_DENIED", async () => {
			await load("deep.k");
			expect(await deepNamespace("module")).toEqual({ answer: "PERMISSION_DENIED", read: 5 });
		});

		/**
		 * The outer run defines `ax` on an object it stored; a run nested in it defines it again with a partial definition.
		 * @param {object} first - The outer run's definition.
		 * @param {object} partial - The nested run's definition.
		 * @param {"stored"|"node"} place - Whether the member stands on an object the outer run stored, or on a node.
		 * @returns {Promise<*>} What the nested run's definition answered, the member reads and its descriptor.
		 */
		const nestedDefine = (first, partial, place) =>
			api.slothlet.context.run.self({}, async (outer) => {
				const outerHolder = place === "node" ? (await outer.data).obj : (outer.cfg = {});
				Object.defineProperty(outerHolder, "ax", first);
				return api.slothlet.context.run.self({}, async (inner) => {
					const holder = place === "node" ? (await inner.data).obj : inner.cfg;
					const answer = settle(() => Reflect.defineProperty(holder, "ax", partial));
					const d = settle(() => Object.getOwnPropertyDescriptor(holder, "ax"));
					return {
						answer,
						read: settle(() => holder.ax),
						value: d?.value,
						writable: d?.writable,
						get: typeof d?.get,
						enumerable: d?.enumerable,
						configurable: d?.configurable
					};
				});
			});

		const plainDefine = (first, partial) => {
			const holder = {};
			Object.defineProperty(holder, "ax", first);
			const answer = Reflect.defineProperty(holder, "ax", partial);
			const d = Object.getOwnPropertyDescriptor(holder, "ax");
			return {
				answer,
				read: holder.ax,
				value: d?.value,
				writable: d?.writable,
				get: typeof d?.get,
				enumerable: d?.enumerable,
				configurable: d?.configurable
			};
		};

		it.each(["stored", "node"])(
			"a nested run's definition over a data member the outer run defined completes from what the nested run holds (%s)",
			async (place) => {
				await load(null);
				const first = { value: 1, writable: true, enumerable: true, configurable: true };
				const partial = { writable: false, configurable: false };
				expect(await nestedDefine(first, partial, place)).toEqual(plainDefine(first, partial));
			}
		);

		it.each(["stored", "node"])(
			"a nested run's definition over an accessor the outer run defined completes from what the nested run holds (%s)",
			async (place) => {
				await load(null);
				const first = { get: GETTER, configurable: true };
				const partial = { get: undefined, configurable: false };
				expect(await nestedDefine(first, partial, place)).toEqual(plainDefine(first, partial));
			}
		);
	}
);
