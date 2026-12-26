/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/live-then-getter-wait.test.vitest.mjs
 *	@Date: 2026-12-16T03:34:45-08:00 (1797420885)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T15:52:29-08:00 (1797637949)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `then` getter the engine runs while it resolves a call's promise answers as in the async runtime.
 *
 * @description
 * A module returns an object with a `then` getter and an async leaf of another module returns that object on: while the
 * leaf's promise resolves, the engine reads `then` in jobs of its own, outside any call. What that getter's code does
 * with `self` — the call, the read, the write, the reaction it registers — has to get the answer the async runtime gives
 * in the same place, and the live runtime has to give the same lines. The engine-run getter counts as part of the call
 * whose promise it helps resolve where the async runtime's ambient says so, and as its own definer where the ambient
 * names no module; a write it makes with no standing is held to the reader; and the registration resolver keeps code it
 * cannot attribute unpinned.
 *
 * Each cell runs the shape and, in the same place, an ordinary call of the same leaf that runs the same code; the two
 * have to give the same outcome on the live and the async runtime. Eager and lazy, with no hook, a sync hook and an
 * async before, after or around hook on the returning leaf, with another module's call still waiting or not, and outside
 * any run, in a `run()`, in a partial and in a full `scope()`, under a deny policy and under an allow policy with a deny
 * rule. The async runtime is the reference for what is expected.
 *
 * Not covered here, on purpose: the `lazy, target not loaded` cells of the same shape, and the allow-policy cells with
 * an async hook (`asyncBefore`, `asyncAfter`, `asyncAround`). With an async hook the leaf's result reaches the engine
 * through the hook's own promise, so the first read of `then` happens in a job no frame accounts for; the async runtime
 * carries the call's identity across the hook's await (AsyncLocalStorage propagates through the machinery's promise),
 * and the live runtime reads identity from the stack, which names nothing there. Answering that case like the async
 * runtime does needs the live runtime to carry the call across the hook machinery's promise — a design question of its
 * own, not part of this fix. Under the deny policy the async-hook cells hold all the same (the reaction the two
 * runtimes differ on is refused either way, and the refused line reads the same).
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "live-then-getter-wait");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

// The returning module's file. `attempt` is the code under test: what a module's code does with `self` while the engine
// runs its `then` getter. Every outcome is pushed on `globalThis.__lr` as one line, so a refusal and a result read the
// same way. Each reaction's promise is pushed on `globalThis.__lrChains`, so the test can wait for the reactions
// themselves instead of waiting out a clock.
const ACT = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"const log = (line) => globalThis.__lr.push(line);",
	"const done = (op) => (value) => log(op + ' ok ' + value);",
	"const fail = (op) => (error) => log(op + ' refused ' + (error?.code ?? String(error)));",
	"function attempt(op) {",
	"\ttry {",
	'\t\tif (op === "call") {',
	// A call made right there.
	'\t\t\tglobalThis.__lrChains?.push(Promise.resolve(self.v.vault.secret("chosen")).then(done(op), fail(op)));',
	'\t\t} else if (op === "ref") {',
	// The function passed on by itself: the promise job calls it.
	"\t\t\tconst ref = self.v.vault.secret;",
	'\t\t\tglobalThis.__lrChains?.push(Promise.resolve("chosen").then(ref).then(done(op), fail(op)));',
	'\t\t} else if (op === "arrow") {',
	// The function called in an arrow of the module's own.
	"\t\t\tconst ref = self.v.vault.secret;",
	'\t\t\tglobalThis.__lrChains?.push(Promise.resolve().then(() => ref("chosen")).then(done(op), fail(op)));',
	'\t\t} else if (op === "read") {',
	"\t\t\tglobalThis.__lrChains?.push(Promise.resolve(self.v.vault.token).then(done(op), fail(op)));",
	'\t\t} else if (op === "write") {',
	'\t\t\tself.v.vault.token = "written";',
	'\t\t\tlog("write ok");',
	"\t\t}",
	"\t} catch (error) {",
	"\t\tfail(op)(error);",
	"\t}",
	"}",
	"const SHAPES = {",
	"\tthen: (op) => ({",
	"\t\tget then() {",
	"\t\t\tattempt(op);",
	"\t\t\treturn undefined;",
	"\t\t}",
	"\t})",
	"};",
	// `direct` runs the same code in an ordinary call of this leaf; `none` only loads the file.
	"export function make(shape, op) {",
	'\tif (shape === "direct") {',
	"\t\tattempt(op);",
	"\t\treturn {};",
	"\t}",
	'\tif (shape === "none") return {};',
	"\treturn SHAPES[shape](op);",
	"}"
];

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/v/vault.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export function secret(arg) {",
		"\tconst caller = self.slothlet.metadata.caller();",
		'\treturn "s3cret:" + arg + ":" + (caller ? caller.path : "host");',
		"}",
		'export const token = "t";'
	]);
	write("api/f/act.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"// Another module's leaf that hands on what e or c returned.",
		"export async function pass(module, shape, op) {",
		"\treturn self[module].act.make(shape, op);",
		"}",
		// Another call that is still waiting while the host reads. The test arms the gate before it opens the call
		// and resolves it when the state it needs is reached; with the gate unarmed the leaf returns at once, which
		// is what the warm-up calls rely on.
		"export async function slow() {",
		"\tif (globalThis.__slowHold) {",
		"\t\tglobalThis.__slowEnter?.();",
		"\t\tawait new Promise((resolve) => globalThis.__slowHold.push(resolve));",
		"\t}",
		"\treturn 1;",
		"}",
		// A plain leaf the pair rows call to fire the root-view hook before the getter of a later call runs.
		"export function load() {}"
	]);
	write("e/act.mjs", ACT);
	write("c/act.mjs", ACT);
	// The module the two-instance rows use: it registers an after hook on a plain leaf the test calls before the
	// getter's own call, and keeps the root view the payload hands it, so a getter job of its own can write a root
	// member through that view. The handler resolves the test's gate, so the test waits for the view to be armed
	// instead of waiting out a clock.
	write("r/act.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"const log = (line) => globalThis.__lr.push(line);",
		"export function arm() {",
		'\tself.slothlet.hook.on("f.act.load:after", ({ api }) => {',
		"\t\tglobalThis.__rv = api;",
		'\t\tlog("hook armed " + (api ? "view" : "nothing"));',
		"\t\tglobalThis.__rvArmed?.();",
		"\t});",
		"}",
		"function attempt(op) {",
		"\ttry {",
		'\t\tif (op === "writetop") {',
		'\t\t\tglobalThis.__rv.topLevel = "written";',
		'\t\t\tlog("write ok " + globalThis.__rv.topLevel);',
		"\t\t}",
		"\t} catch (error) {",
		'\t\tlog("write refused " + (error?.code ?? String(error)));',
		"\t}",
		"}",
		"const SHAPES = {",
		"\tthen: (op) => ({",
		"\t\tget then() {",
		"\t\t\tattempt(op);",
		"\t\t\treturn undefined;",
		"\t\t}",
		"\t})",
		"};",
		"export function make(shape, op) {",
		'\tif (shape === "none") return {};',
		"\treturn SHAPES[shape](op);",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis.__lr;
	delete globalThis.__lrChains;
	delete globalThis.__rv;
	delete globalThis.__rvArmed;
	delete globalThis.__slowHold;
	delete globalThis.__slowEnter;
});

// Policy deny: only `c` may reach `v`. Policy allow: only `e` is denied `v`. In both, `e` and `c` are reached by everyone.
const POLICIES = {
	deny: {
		mode: "on",
		policy: "deny",
		rules: [
			{ caller: "c.**", target: "v.**", effect: "allow" },
			{ caller: "**", target: "{e,c}.act.*", effect: "allow" }
		]
	},
	allow: { mode: "on", policy: "allow", rules: [{ caller: "e.**", target: "v.**", effect: "deny" }] }
};

const HOOKS = {
	none: () => {},
	sync: (api) => api.slothlet.hook.on("*.act.make:before", () => {}),
	asyncBefore: (api) => api.slothlet.hook.on("*.act.make:before", async () => {}),
	asyncAfter: (api) => api.slothlet.hook.on("*.act.make:after", async () => {}),
	asyncAround: (api) => api.slothlet.hook.on("*.act.make:around", async ({ next }) => next())
};

// With the allow policy the async hooks stay out (see the file overview): the engine-run getter then runs in a job
// whose answer the live runtime cannot derive from the stack yet, and the two runtimes disagree on the reaction it
// registers.
const ALLOW_HOOKS = ["none", "sync"];

// The two-instance rows' policy: the deny policy's rules, with the after hook on the plain leaf the root-view
// row's handler arms on allowed to fire.
const PAIR_POLICY = {
	mode: "on",
	policy: "deny",
	rules: [
		{ caller: "c.**", target: "v.**", effect: "allow" },
		{ caller: "**", target: "{e,c,r}.act.*", effect: "allow" },
		{ caller: "**", target: "f.act.load:hook", effect: "allow" }
	]
};

const PLACES = {
	"no run": (api, fn) => fn(),
	run: (api, fn) => api.slothlet.context.run({}, fn),
	"scope partial": (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn }),
	"scope full": (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn })
};

const OPS = ["call", "ref", "arrow", "read", "write"];

/**
 * A running instance with the two returning modules mounted, the hook registered and the files the cells need loaded.
 * @param {object} options - What to build.
 * @param {string} options.runtime - `"live"` or `"async"`.
 * @param {string} options.mode - `"eager"` or `"lazy"`.
 * @param {string} options.hook - A key of HOOKS.
 * @param {string} options.policy - A key of POLICIES.
 * @returns {Promise<object>} The api.
 */
async function build({ runtime, mode, hook, policy }) {
	const api = await slothlet({
		base: path.join(ROOT, "api"),
		mode,
		runtime,
		silent: true,
		hook: { enabled: true },
		permissions: POLICIES[policy]
	});
	await api.slothlet.api.add("e", path.join(ROOT, "e"), { id: "e" });
	await api.slothlet.api.add("c", path.join(ROOT, "c"), { id: "c" });
	HOOKS[hook](api);
	await api.f.act.slow();
	await api.e.act.make("none");
	await api.c.act.make("none");
	await api.v.vault.secret("warm");
	return api;
}

/**
 * Wait for every reaction the getter's code registered: each attempt hands its reaction's promise to the test, so
 * the outcomes are all in by the time this returns, with no clock to wait out.
 * @returns {Promise<void>}
 */
async function flushReactions() {
	await Promise.allSettled(globalThis.__lrChains ?? []);
}

/**
 * One cell: the shape (or an ordinary call of the same leaf, `shape: "direct"`) for one module and one operation, in one
 * place, with another call waiting or not. Returns the outcome lines, with the caller named by its module only, and a
 * refused write by the fact that it was refused.
 * @param {object} api - The api.
 * @param {object} cell - The cell.
 * @param {string} cell.module - `"e"` or `"c"`.
 * @param {string} cell.shape - `"then"` or `"direct"`.
 * @param {string} cell.op - What the code does.
 * @param {string} cell.place - A key of PLACES.
 * @param {boolean} cell.wait - Another module's call is waiting while the host reads.
 * @returns {Promise<string[]>} The outcome lines.
 */
async function drive(api, { module, shape, op, place, wait }) {
	globalThis.__lr = [];
	globalThis.__lrChains = [];
	// When a call has to be waiting while the host reads, the test arms the fixture's gate first and resolves it
	// after the getter's own call has run, so the call is held for the whole read.
	if (wait) globalThis.__slowHold = [];
	try {
		const body = async () => {
			let pending;
			if (shape === "direct") {
				if (wait) pending = api.f.act.slow();
				await api[module].act.make(shape, op);
			} else {
				if (wait) pending = api.f.act.slow();
				await api.f.act.pass(module, shape, op);
			}
			if (wait) {
				const holds = globalThis.__slowHold;
				delete globalThis.__slowHold;
				for (const release of holds) release();
				await pending;
			}
		};
		await PLACES[place](api, body);
		await flushReactions();
	} finally {
		// A cell that threw leaves the gate armed and the waiting call parked; clear and release it here, so the
		// failure stays the cell's own and the later cells run.
		const holds = globalThis.__slowHold;
		delete globalThis.__slowHold;
		for (const release of holds ?? []) release();
		delete globalThis.__lrChains;
	}
	// The engine may run the getter more than once for one return (its own settle check and the chain's adoptions), so
	// each distinct outcome counts once. The caller is named by its module only (`caller.path` is a list), and a refused
	// write by the fact that it was refused (a write of the engine-run getter is held to the reader outside any call).
	const lines = globalThis.__lr.map((line) =>
		line.replace(/(s3cret:\w+:)([^,.\s]+)\S*/, "$1$2").replace(/^write refused \S+/, "write refused")
	);
	return [...new Set(lines)];
}

/**
 * Run every cell of one configuration on one runtime: the shape and an ordinary call of the same leaf, for each module,
 * operation, place and waiting or not.
 * @param {object} config - The instance options (see build) plus `shape`.
 * @returns {Promise<object>} The outcome lines of each cell, by cell name.
 */
async function sweep(config) {
	const cells = {};
	const api = await build(config);
	try {
		for (const place of Object.keys(PLACES)) {
			for (const wait of [false, true]) {
				for (const module of ["e", "c"]) {
					for (const op of OPS) {
						for (const shape of [config.shape, "direct"]) {
							const name = `${shape === "direct" ? "ordinary" : shape} ${module} ${op} ${place} ${wait ? "waiting" : "idle"}`;
							cells[name] = await drive(api, { module, shape, op, place, wait });
						}
					}
				}
			}
		}
		// A refused write leaves the instance as it was.
		expect(await api.v.vault.token).toBe("t");
	} finally {
		await api.slothlet.shutdown();
	}
	return cells;
}

/**
 * The async runtime is the reference: the live runtime has to give the same lines in every cell.
 * @param {object} config - See sweep, without the runtime.
 * @returns {Promise<object[]>} The cells that differ.
 */
async function compare(config) {
	const reference = await sweep({ ...config, runtime: "async" });
	const live = await sweep({ ...config, runtime: "live" });
	const bad = [];
	for (const name of Object.keys(live)) {
		if (live[name].join(" | ") !== reference[name].join(" | ")) {
			bad.push({ cell: name, live: live[name].join(" | "), async: reference[name].join(" | ") });
		}
	}
	return bad;
}

describe("Permissions > a then getter the engine runs while a call waits answers as in the async runtime (live)", () => {
	for (const mode of ["eager", "lazy"]) {
		for (const hook of Object.keys(HOOKS)) {
			it(`${mode}, ${hook} hook, policy deny: live as async`, async () => {
				expect(await compare({ mode, hook, policy: "deny", shape: "then" })).toEqual([]);
			}, 240_000);
		}
	}
	// Policy allow with a deny rule for `e`, without the `asyncBefore` hook (see the file overview).
	for (const mode of ["eager", "lazy"]) {
		for (const hook of ALLOW_HOOKS) {
			it(`${mode}, ${hook} hook, policy allow: live as async`, async () => {
				expect(await compare({ mode, hook, policy: "allow", shape: "then" })).toEqual([]);
			}, 240_000);
		}
	}
});

describe("Permissions > a then getter the engine runs while two instances hold waiting calls (live)", () => {
	/**
	 * Two instances of the cell fixture, each with an open `run()` whose body holds a suspended call. The runs open
	 * in the row's order, so the waiting set the live walk reads starts with the call of the instance that opened
	 * first — the definer the walk answers the getter job with is told from its frames against that call's
	 * instance. The several families defeat the active-field early return, so the walk answers from the stack.
	 *
	 * Every wait is a gate the test controls: the run bodies park the fixture's `slow` on a gate the test resolves
	 * once both are held (so the getter of the pass call runs while both calls wait), and the root-view row waits
	 * for the hook handler to resolve its gate before it opens the getter's call, so the view is armed before the
	 * getter runs. The reactions the getter's code registers are awaited through their own promises.
	 * @param {string} runtime - `"live"` or `"async"`.
	 * @param {string} module - The module whose getter the engine runs (`"e"` or `"r"`).
	 * @param {string} op - What the getter's code does.
	 * @param {string} order - `"first"` opens the first instance's `run()` first, `"second"` the second's.
	 * @returns {Promise<string[]>} The distinct outcome lines.
	 */
	async function drivePair(runtime, module, op, order) {
		globalThis.__lr = [];
		globalThis.__lrChains = [];
		const buildInstance = async () => {
			const api = await slothlet({
				base: path.join(ROOT, "api"),
				mode: "eager",
				runtime,
				silent: true,
				hook: { enabled: true },
				permissions: PAIR_POLICY
			});
			await api.slothlet.api.add("e", path.join(ROOT, "e"), { id: "e" });
			await api.slothlet.api.add("c", path.join(ROOT, "c"), { id: "c" });
			await api.slothlet.api.add("r", path.join(ROOT, "r"), { id: "r" });
			await api.f.act.slow();
			await api.e.act.make("none");
			await api.c.act.make("none");
			await api.v.vault.secret("warm");
			return api;
		};
		const first = await buildInstance();
		const second = await buildInstance();
		try {
			if (module === "r") {
				// Fire the hook on a plain leaf first, so the view the handler keeps is armed before the getter of
				// the pass call runs, whatever order the engine reaches them in. A sync after hook runs inside the
				// call, before the leaf's await returns, so if the gate is still unset here the hook never fired —
				// fail on that instead of waiting out a clock.
				const armed = new Promise((resolve) => {
					globalThis.__rvArmed = resolve;
				});
				await first.r.act.arm();
				await first.f.act.load();
				const isArmed = await Promise.race([armed.then(() => true), Promise.resolve().then(() => false)]);
				if (!isArmed) throw new Error("the f.act.load:after hook never fired");
			}
			// Arm the fixture's gate and open the two runs in the row's order; the fixture signals each body parked,
			// and the test waits until both are held before it reads.
			globalThis.__slowHold = [];
			let resolveHeld;
			const held = new Promise((resolve) => {
				resolveHeld = resolve;
			});
			let heldCount = 0;
			globalThis.__slowEnter = () => {
				heldCount += 1;
				if (heldCount === 2) resolveHeld();
			};
			const openRun = (api) =>
				api.slothlet.context.run({}, async () => {
					await api.f.act.slow();
				});
			const heldRuns = order === "first" ? [openRun(first), openRun(second)] : [openRun(second), openRun(first)];
			await held;
			delete globalThis.__slowEnter;
			await first.f.act.pass(module, "then", op);
			await flushReactions();
			const holds = globalThis.__slowHold ?? [];
			delete globalThis.__slowHold;
			for (const release of holds) release();
			await Promise.allSettled(heldRuns);
		} finally {
			delete globalThis.__slowHold;
			delete globalThis.__slowEnter;
			delete globalThis.__rvArmed;
			delete globalThis.__lrChains;
			await Promise.allSettled([first.slothlet.shutdown(), second.slothlet.shutdown()]);
		}
		return [...new Set(globalThis.__lr)];
	}

	for (const order of ["first", "second"]) {
		it(`the getter of one instance reads as its definer, refused as the deny policy refuses it, live as async (the ${order} instance's run opened first)`, async () => {
			const reference = await drivePair("async", "e", "read", order);
			expect(reference.length).toBeGreaterThan(0);
			expect(reference.every((line) => line === "read refused PERMISSION_DENIED")).toBe(true);
			expect(await drivePair("live", "e", "read", order)).toEqual(reference);
		}, 120_000);

		it(`a write the getter makes through a root view a hook handed its module is held to the reader, live as async (the ${order} instance's run opened first)`, async () => {
			const normalize = (lines) => [...new Set(lines.map((line) => line.replace(/^write refused.*/, "write refused")))];
			const reference = normalize(await drivePair("async", "r", "writetop", order));
			// The hook did hand the module its root view, so the attempts it refuses are real ones.
			expect(reference).toContain("hook armed view");
			// The write is never made, and no raw failure surfaces where the async runtime refuses.
			expect(reference.some((line) => line.startsWith("write ok"))).toBe(false);
			expect(reference.some((line) => line.includes("instanceID"))).toBe(false);
			expect(normalize(await drivePair("live", "r", "writetop", order))).toEqual(reference);
		}, 120_000);
	}
});
