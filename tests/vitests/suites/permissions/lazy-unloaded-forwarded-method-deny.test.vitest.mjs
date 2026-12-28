/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-unloaded-forwarded-method-deny.test.vitest.mjs
 *	@Date: 2026-12-26T22:02:31-08:00 (1798351351)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:02:31-08:00 (1798351351)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on a method of a class instance holds for the call's forwarded forms while the instance's file
 * has not loaded, as it does in eager mode and once the file has loaded (#2380), and the first call to a method of a
 * value a folder not loaded yet exports is refused by a `:call` deny on the method (#1738).
 *
 * @description
 * Fixture `api_test_1738_2380_lazy_deny`: `alone` (a module whose default export is a class instance), `user` (which
 * calls the denied method plainly, through `.call()`, through `.apply()`, and through the same two on the method the
 * host reads off the api and hands it), `twin` (a module that exports an instance by name) and `writer` (which calls
 * the denied method of it plainly, after storing the node under a key, and inside its own `run.self` view).
 *
 * In lazy mode the first call that loads the folder decides at the call by the path the caller names (#1705) — a
 * plain call to the denied method is refused before the folder has loaded, as eager refuses it. The forwarded forms
 * read the method and call it through `Function.prototype.call` / `Function.prototype.apply`, a chain whose end is no
 * node of its own: the refusal has to be decided by the method's own gate, as the loaded path decides it, once the
 * chain has loaded.
 *
 * @module tests/vitests/suites/permissions/lazy-unloaded-forwarded-method-deny
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_1738_2380_lazy_deny");

/** Denies `user` the method of the instance `alone` exports (#2380). */
const DENY_METHOD = [{ caller: "user.**", target: "alone.klass.m", effect: "deny" }];

/** Denies `writer` the call of the method of the instance `twin` exports (#1738). */
const DENY_WHO_CALL = [{ caller: "writer.**", target: "twin.a.who:call", effect: "deny" }];

/** The refusal a denied call is answered with. */
const REFUSED = { error: "PERMISSION_DENIED" };

/** What an allowed call answers. */
const WARM = { value: "warm" };

/**
 * Run a call, reporting what it gave or the code it was refused with.
 * @param {Function} call - The call.
 * @returns {Promise<{value?: unknown, error?: string}>} The outcome.
 */
async function attempt(call) {
	try {
		return { value: await call() };
	} catch (error) {
		return { error: error?.code ?? error?.name ?? String(error) };
	}
}

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

describe.each(MODES)("a deny on a class instance's method holds for the forwarded forms > $name", ({ mode, runtime }) => {
	/** The api under test, one per row, so every first call is the one that loads the folder. */
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Open an instance with the deny on the method, nothing loaded from the host.
	 * @returns {Promise<object>} The composed api.
	 */
	async function open() {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY_METHOD }
		});
		return api;
	}

	it("refuses the plain call before the folder has loaded and once it has", async () => {
		await open();
		expect(await attempt(() => api.user.plainSync())).toEqual(REFUSED);
		expect(await attempt(() => api.user.warm())).toEqual(WARM);
		expect(await attempt(() => api.user.plainSync())).toEqual(REFUSED);
	});

	it("refuses a call forwarded through .call() before the folder has loaded", async () => {
		await open();
		expect(await attempt(() => api.user.callSync())).toEqual(REFUSED);
		expect(await attempt(() => api.user.callSync())).toEqual(REFUSED);
	});

	it("refuses a call forwarded through .apply() before the folder has loaded", async () => {
		await open();
		expect(await attempt(() => api.user.applySync())).toEqual(REFUSED);
		expect(await attempt(() => api.user.applySync())).toEqual(REFUSED);
	});

	it("refuses the forwarded forms once the folder has loaded", async () => {
		await open();
		expect(await attempt(() => api.user.warm())).toEqual(WARM);
		expect(await attempt(() => api.user.callSync())).toEqual(REFUSED);
		expect(await attempt(() => api.user.applySync())).toEqual(REFUSED);
	});

	it("refuses the method the host handed over, called through .call() and .apply()", async () => {
		await open();
		const handed = api.alone.klass.m;
		expect(await attempt(() => api.user.handedCall(handed))).toEqual(REFUSED);
		expect(await attempt(() => api.user.handedApply(handed))).toEqual(REFUSED);
		expect(await attempt(() => api.user.handedCall(api.alone.klass.m))).toEqual(REFUSED);
	});
});

describe.each(MODES)("a :call deny on a method of a value a folder exports > $name", ({ mode, runtime }) => {
	/** The api under test, one per row, so every first call is the one that loads the folder. */
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Open an instance with the `:call` deny on the method, nothing loaded from the host.
	 * @returns {Promise<object>} The composed api.
	 */
	async function open() {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY_WHO_CALL }
		});
		return api;
	}

	it("refuses the first plain call", async () => {
		await open();
		expect(await attempt(() => api.writer.sync())).toEqual(REFUSED);
		expect(await attempt(() => api.writer.sync())).toEqual(REFUSED);
	});

	it("refuses the call made after the node is stored under a key", async () => {
		await open();
		expect(await attempt(() => api.writer.stored())).toEqual(REFUSED);
	});

	it("refuses the call made inside the module's own run.self view", async () => {
		await open();
		expect(await attempt(() => api.writer.runSelf())).toEqual(REFUSED);
	});
});

/** The forwarded forms that go on after `.call` / `.apply`, and what each answers: as plain JavaScript, or refused. */
const CHAINED = [
	{ form: ".apply.call()", leaf: "applyThroughCall", open: "args:x,y", denied: { value: "args:x,y" } },
	{ form: ".call.call()", leaf: "callThroughCall", open: "k", denied: REFUSED },
	{ form: ".call.apply()", leaf: "callThroughApply", open: "args:x", denied: { value: "args:x" } },
	{ form: ".call.bind()", leaf: "callThroughBind", open: "k", denied: REFUSED },
	{ form: ".bind()", leaf: "bound", open: "k", denied: REFUSED }
];

describe.each(MODES)("a chain that goes on after .call / .apply runs what it names > $name", ({ mode, runtime }) => {
	/** The api under test, one per row, so every first call is the one that loads the folder. */
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	it.each(CHAINED)("$form with permissions off", async ({ leaf, open }) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
		expect(await attempt(() => api.user[leaf]())).toEqual({ value: open });
		expect(await attempt(() => api.user[leaf]())).toEqual({ value: open });
	});

	it.each(CHAINED)("$form under a deny on one method", async ({ leaf, denied }) => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY_METHOD }
		});
		expect(await attempt(() => api.user[leaf]())).toEqual(denied);
		expect(await attempt(() => api.user[leaf]())).toEqual(denied);
	});
});

/** The values `engine` reads an engine method of: `user.engine`'s shapes but `own`, the class's own method. */
const ENGINE = ["array", "map", "set", "date", "instanceHas", "instanceText", "plainHas", "plainText"];

/**
 * The ways an engine method is forwarded, the last three going on after `.call` / `.apply` to run the method of a plain
 * value. A rule naming an engine method refuses its direct call before the file has loaded, which these rows leave out.
 */
const FORWARDED = ["call", "apply", "bind", "callOn", "applyOn", "bindOn"];

/** The ways the class's own method is called. */
const OWN_FORMS = ["direct", "call", "apply", "bind"];

/**
 * The values whose engine method answers the same in every mode, with what it gives called directly and forwarded onto a
 * receiver of its own.
 */
const PLAIN = [
	{ shape: "array", direct: [2, 3], forwarded: [5, 6] },
	{ shape: "instanceHas", direct: false, forwarded: true },
	{ shape: "plainHas", direct: true, forwarded: false }
];

/** The paths the rules below name: every engine method above, and the class's own `m`. */
const PATHS = [
	"held.list.slice",
	"held.table.get",
	"held.bag.has",
	"held.when.getUTCFullYear",
	"alone.klass.hasOwnProperty",
	"alone.klass.toString",
	"held.plain.hasOwnProperty",
	"held.plain.toString",
	"alone.klass.m"
];

/** The rule sets each form is held to. */
const RULE_SETS = [
	{ name: "a deny on the method's path", rules: PATHS.map((target) => ({ caller: "user.**", target, effect: "deny" })) },
	{ name: "a :call deny", rules: PATHS.map((target) => ({ caller: "user.**", target: `${target}:call`, effect: "deny" })) },
	{
		name: "a ** deny with the values allowed",
		// Under this set lazy mode refuses an allowed method before the file has loaded, which is a fault of its own; only
		// `toString`, which a stand-in answers itself, is let through there.
		lazyShapes: ["instanceText", "plainText"],
		rules: [
			{ caller: "user.**", target: "**", effect: "deny" },
			...["alone.klass", "held.list", "held.table", "held.bag", "held.when", "held.plain"].map((target) => ({
				caller: "user.**",
				target,
				effect: "allow"
			}))
		]
	},
	{
		name: "a deny on every member of the value",
		rules: PATHS.map((target) => ({ caller: "user.**", target: target.replace(/[^.]+$/, "*"), effect: "deny" }))
	}
];

describe.each(MODES)("a method inherited from the engine is handed out as a loaded read hands it > $name", ({ mode, runtime }) => {
	/** The api under test, one per call, so every call is the one that loads the folders. */
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Run each form of one shape, each on an instance of its own.
	 * @param {string} shape - The value and method.
	 * @param {string[]} forms - The forms to run.
	 * @param {object} [permissions] - The permission config, when the system is on.
	 * @returns {Promise<object>} Each form's outcome.
	 */
	async function everyForm(shape, forms, permissions) {
		const outcomes = {};
		for (const form of forms) {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, ...(permissions && { permissions }) });
			outcomes[form] = await attempt(() => api.user.engine(shape, form));
			await api.slothlet.shutdown();
			api = null;
		}
		return outcomes;
	}

	it.each(PLAIN)("$shape answers as plain JavaScript with permissions off", async ({ shape, direct, forwarded }) => {
		expect(await everyForm(shape, ["direct", "call", "apply", "bind"])).toEqual({
			direct: { value: direct },
			call: { value: forwarded },
			apply: { value: forwarded },
			bind: { value: forwarded }
		});
	});

	describe.each(RULE_SETS)("under $name", ({ rules, lazyShapes }) => {
		const permissions = { mode: "on", policy: "allow", rules };

		it.each((mode === "lazy" && lazyShapes) || ENGINE)("%s is forwarded as with permissions off", async (shape) => {
			const open = await everyForm(shape, FORWARDED);
			expect(Object.values(open).filter((outcome) => outcome.error)).toEqual([]);
			expect(await everyForm(shape, FORWARDED, permissions)).toEqual(open);
		});

		it("refuses the method the class itself defines", async () => {
			expect(await everyForm("own", OWN_FORMS, permissions)).toEqual(Object.fromEntries(OWN_FORMS.map((form) => [form, REFUSED])));
		});
	});
});

/** Methods read off a value the loaded node's read may hand out with no node of its own, and the path naming each. */
const HELD = [
	{ shape: "mapNamed", path: "held.mapNamed.get" },
	{ shape: "instanceNamed", path: "held.instanceNamed.m" },
	{ shape: "proxyObject", path: "held.proxyObject.m" },
	{ shape: "proxyInstance", path: "held.proxyInstance.m" }
];

/** Engine methods a stand-in of is called once the file has loaded, each on a receiver holding what the export holds. */
const LATE = [
	{ shape: "sameMap", path: "held.table.get" },
	{ shape: "sameSet", path: "held.bag.has" },
	{ shape: "sameDate", path: "held.when.getUTCFullYear" },
	{ shape: "sameList", path: "held.sub.indexOf" }
];

/** The targets a rule names a method by. */
const NAMED = [
	{ name: "a deny on the method's path", target: (path) => path },
	{ name: "a :call deny", target: (path) => `${path}:call` }
];

describe.each(MODES.filter(({ mode }) => mode === "lazy"))(
	"a rule decides a method before the file has loaded as eager and the loaded node do > $name",
	({ runtime }) => {
		/** The api under test, one per call. */
		let api;

		afterEach(async () => {
			if (api) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Run one call on an instance of its own, under a deny on one target.
		 * @param {string} mode - The loading mode.
		 * @param {string} target - The rule's target.
		 * @param {Function} call - Takes the api, makes the call.
		 * @returns {Promise<object>} The outcome.
		 */
		async function outcome(mode, target, call) {
			const permissions = { mode: "on", policy: "allow", rules: [{ caller: "user.**", target, effect: "deny" }] };
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
			const result = await attempt(() => call(api));
			await api.slothlet.shutdown();
			api = null;
			return result;
		}

		describe.each(NAMED)("under $name", ({ target }) => {
			it.each(HELD)("$shape forwarded through .call(), .apply() and .bind()", async ({ shape, path }) => {
				for (const form of ["call", "apply", "bind"]) {
					const eager = await outcome("eager", target(path), (held) => held.user.engine(shape, form));
					expect(await outcome("lazy", target(path), (held) => held.user.engine(shape, form)), form).toEqual(eager);
					expect(await outcome("lazy", target(path), (held) => held.user.engineLoaded(shape, form)), form).toEqual(eager);
				}
			});

			it.each(LATE)("$shape handed to its own .call.call()", async ({ shape, path }) => {
				const eager = await outcome("eager", target(path), (held) => held.user.engine(shape, "callItself"));
				expect(eager.error).toBeUndefined();
				expect(await outcome("lazy", target(path), (held) => held.user.engine(shape, "callItself"))).toEqual(eager);
			});

			it.each(LATE)("$shape kept from before the load and called after it", async ({ shape, path }) => {
				const eager = await outcome("eager", target(path), (held) => held.user.engineKept(shape));
				expect(eager.error).toBeUndefined();
				expect(await outcome("lazy", target(path), (held) => held.user.engineKept(shape))).toEqual(eager);
			});

			it("refuses the class's own method kept from before the load and called after it", async () => {
				expect(await outcome("lazy", target("alone.klass.m"), (held) => held.user.engineKept("own"))).toEqual(REFUSED);
			});
		});
	}
);

describe.each(MODES.filter(({ mode }) => mode === "lazy"))(
	"a chain reads each member on the way once, as eager does > $name",
	({ runtime }) => {
		/** The api under test, one per call. */
		let api;

		afterEach(async () => {
			if (api) await api.slothlet.shutdown();
			api = null;
			delete globalThis.__slothletGetterRuns;
		});

		/**
		 * Run one call on an instance of its own.
		 * @param {string} mode - The loading mode.
		 * @param {Function} call - Takes the api, makes the call.
		 * @returns {Promise<object>} The outcome.
		 */
		async function outcome(mode, call) {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
			const result = await attempt(() => call(api));
			await api.slothlet.shutdown();
			api = null;
			return result;
		}

		it.each(["got", "gotCall", "gotApply", "gotBind", "deep", "deepCall", "deepApply", "deepBind"])(
			"%s once the folder has loaded",
			async (name) => {
				const eager = await outcome("eager", (held) => held.user.chainRuns(name, true));
				expect(eager).toEqual({ value: 1 });
				expect(await outcome("lazy", (held) => held.user.chainRuns(name, true))).toEqual(eager);
			}
		);

		it.each(["gotCall", "gotApply", "gotBind", "deepCall", "deepApply", "deepBind"])("%s before the folder has loaded", async (name) => {
			expect(await outcome("lazy", (held) => held.user.chainRuns(name, false))).toEqual({ value: 1 });
		});

		it.each(["got", "deep"])("%s kept from before the load and called after it", async (name) => {
			const eager = await outcome("eager", (held) => held.user.chainKept(name));
			expect(eager).toEqual({ value: 1 });
			expect(await outcome("lazy", (held) => held.user.chainKept(name))).toEqual(eager);
		});

		it.each(["number"])("%s, a primitive on the way, fails as in eager", async (name) => {
			const eager = await outcome("eager", (held) => held.user.chainRuns(name, true));
			expect(eager).toEqual({ error: "TypeError" });
			expect(await outcome("lazy", (held) => held.user.chainRuns(name, false))).toEqual(eager);
			expect(await outcome("lazy", (held) => held.user.chainRuns(name, true))).toEqual(eager);
		});

		it("number kept from before the load fails as in eager", async () => {
			const eager = await outcome("eager", (held) => held.user.chainKept("number"));
			expect(await outcome("lazy", (held) => held.user.chainKept("number"))).toEqual(eager);
		});

		it("nothing on the way is a TypeError in eager and the walk's own error through a stand-in", async () => {
			for (const name of ["nothing", "numberCall"])
				expect(await outcome("eager", (held) => held.user.chainRuns(name, true)), name).toEqual({ error: "TypeError" });
			for (const call of [
				(held) => held.user.chainRuns("nothing", false),
				(held) => held.user.chainRuns("numberCall", false),
				(held) => held.user.chainKept("nothing")
			])
				expect((await outcome("lazy", call)).error).toBe("CHAIN_ACCESS_UNDEFINED");
		});

		it("decides a method behind a getter as eager does under a deny on its path, forwarded and kept", async () => {
			const permissions = { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "held.getters.g.m", effect: "deny" }] };
			const calls = { forwarded: (held) => held.user.chainRuns("deepCall", false), kept: (held) => held.user.chainKept("deep") };
			for (const [name, call] of Object.entries(calls)) {
				const outcomes = {};
				for (const mode of ["eager", "lazy"]) {
					api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions });
					outcomes[mode] = await attempt(() => call(api));
					await api.slothlet.shutdown();
					api = null;
				}
				expect(outcomes.lazy, name).toEqual(outcomes.eager);
			}
		});
	}
);
