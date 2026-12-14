/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/live-returned-code.test.vitest.mjs
 *	@Date: 2026-12-12T10:22:00-08:00 (1797099720)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:22:00-08:00 (1797099720)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code in an object a module returned runs as that module, whoever touches the object and whatever else is going on.
 *
 * @description
 * A module returns a plain object with a getter, a `toJSON`, a custom `util.inspect` method or a `then` getter on it, and the
 * host reads that member (`o.x`, `JSON.stringify(o)`, `util.inspect(o)`, or an async leaf of another module returning the
 * object). The code that runs is the module's: what it reads, calls or writes through `self` gets the answer an ordinary
 * call of that module gets in the same place, with the same caller name in `metadata.caller()`. That holds on the live and
 * the async runtime, eager and lazy (the target leaf loaded or not yet loaded), with no hook, a sync hook and an async
 * before, after or around hook on the returning leaf, with another module's call still waiting or not, and outside any
 * run, in a `run()`, in a partial and in a full `scope()`. The async runtime is the reference for what is expected.
 *
 * Each cell runs the shape and, in the same place, an ordinary call of the same leaf that runs the same code; the two
 * have to give the same outcome, and the outcome has to be what the module's permission says: a refused module gets
 * `PERMISSION_DENIED` for a call or a read and a refusal for a write, a permitted module goes through and is named as
 * itself, and the host's own code in a run is always allowed.
 */

import path from "node:path";
import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self as hostSelf } from "@cldmv/slothlet/runtime";

const ROOT = path.join(process.cwd(), "tmp", "live-returned-code");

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

// The returning module's file. `attempt` is the code under test: what a module's code does with `self` while the host
// runs it. Every outcome is pushed on `globalThis.__lr` as one line, so a refusal and a result read the same way.
const ACT = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"const log = (line) => globalThis.__lr.push(line);",
	"const done = (op) => (value) => log(op + ' ok ' + value);",
	"const fail = (op) => (error) => log(op + ' refused ' + (error?.code ?? String(error)));",
	"function attempt(op) {",
	"\ttry {",
	'\t\tif (op === "call") {',
	// A call made right there.
	'\t\t\tPromise.resolve(self.v.vault.secret("chosen")).then(done(op), fail(op));',
	'\t\t} else if (op === "ref") {',
	// The function passed on by itself: the promise job calls it.
	"\t\t\tconst ref = self.v.vault.secret;",
	'\t\t\tPromise.resolve("chosen").then(ref).then(done(op), fail(op));',
	'\t\t} else if (op === "arrow") {',
	// The function called in an arrow of the module's own.
	"\t\t\tconst ref = self.v.vault.secret;",
	'\t\t\tPromise.resolve().then(() => ref("chosen")).then(done(op), fail(op));',
	'\t\t} else if (op === "read") {',
	"\t\t\tPromise.resolve(self.v.vault.token).then(done(op), fail(op));",
	'\t\t} else if (op === "write") {',
	'\t\t\tself.v.vault.token = "written";',
	'\t\t\tlog("write ok");',
	"\t\t}",
	"\t} catch (error) {",
	"\t\tfail(op)(error);",
	"\t}",
	"}",
	"const SHAPES = {",
	"\tgetter: (op) => ({",
	"\t\tget x() {",
	"\t\t\tattempt(op);",
	"\t\t\treturn 1;",
	"\t\t}",
	"\t}),",
	"\ttoJSON: (op) => ({",
	"\t\ttoJSON() {",
	"\t\t\tattempt(op);",
	"\t\t\treturn 1;",
	"\t\t}",
	"\t}),",
	"\tinspect: (op) => ({",
	'\t\t[Symbol.for("nodejs.util.inspect.custom")]() {',
	"\t\t\tattempt(op);",
	'\t\t\treturn "inspected";',
	"\t\t}",
	"\t}),",
	"\tthen: (op) => ({",
	"\t\tget then() {",
	"\t\t\tattempt(op);",
	"\t\t\treturn undefined;",
	"\t\t}",
	"\t})",
	"};",
	"// `direct` runs the same code in an ordinary call of this leaf; `none` only loads the file.",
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
		"// Another call that is still waiting while the host reads.",
		"export async function slow() {",
		"\tawait new Promise((resolve) => setTimeout(resolve, 30));",
		"\treturn 1;",
		"}"
	]);
	write("e/act.mjs", ACT);
	write("c/act.mjs", ACT);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis.__lr;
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

const PLACES = {
	"no run": (api, fn) => fn(),
	run: (api, fn) => api.slothlet.context.run({}, fn),
	"scope partial": (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn }),
	"scope full": (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn })
};

const SHAPE_NAMES = ["getter", "toJSON", "inspect", "then"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A running instance with the two returning modules mounted, the hook registered and the files the cells need loaded.
 * @param {object} options - What to build.
 * @param {string} options.runtime - `"live"` or `"async"`.
 * @param {string} options.mode - `"eager"` or `"lazy"`.
 * @param {string} options.hook - A key of HOOKS.
 * @param {string} options.policy - A key of POLICIES.
 * @param {boolean} options.cold - Leave `v.vault` unloaded (lazy only).
 * @returns {Promise<object>} The api.
 */
async function build({ runtime, mode, hook, policy, cold }) {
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
	if (!cold) await api.v.vault.secret("warm");
	return api;
}

/**
 * Wait for the first outcome line, then a moment for any later one.
 * @returns {Promise<void>}
 */
async function settle() {
	const end = Date.now() + 500;
	while (globalThis.__lr.length === 0 && Date.now() < end) await sleep(5);
	await sleep(5);
}

/**
 * What the host does with the object a module returned.
 * @param {string} shape - A key of the module's shapes.
 * @param {object} object - The returned object.
 * @returns {void}
 */
function touch(shape, object) {
	try {
		if (shape === "getter") void object.x;
		else if (shape === "toJSON") JSON.stringify(object);
		else util.inspect(object);
	} catch (error) {
		globalThis.__lr.push("host read threw " + (error?.code ?? String(error)));
	}
}

/**
 * One cell: the shape (or an ordinary call of the same leaf, `shape: "direct"`) for one module and one operation, in one place,
 * with another call waiting or not. Returns the outcome lines, with the caller named by its module only.
 * @param {object} api - The api.
 * @param {object} cell - The cell.
 * @param {string} cell.module - `"e"` or `"c"`.
 * @param {string} cell.shape - A shape, or `"direct"`.
 * @param {string} cell.op - What the code does.
 * @param {string} cell.place - A key of PLACES.
 * @param {boolean} cell.wait - Another module's call is waiting while the host reads.
 * @returns {Promise<string[]>} The outcome lines.
 */
async function drive(api, { module, shape, op, place, wait }) {
	globalThis.__lr = [];
	const body = async () => {
		let pending;
		if (shape === "then") {
			if (wait) pending = api.f.act.slow();
			await api.f.act.pass(module, shape, op);
		} else if (shape === "direct") {
			if (wait) pending = api.f.act.slow();
			await api[module].act.make(shape, op);
		} else {
			const object = await api[module].act.make(shape, op);
			if (wait) pending = api.f.act.slow();
			touch(shape, object);
		}
		await pending;
	};
	await PLACES[place](api, body);
	await settle();
	// The code may run more than once for one read (the framework reads a returned object's members itself), so each
	// distinct outcome counts once. The caller is named by its module only (`caller.path` is a list), and a refused write
	// by the fact that it was refused (outside any call the code is held to the module that read the node).
	const lines = globalThis.__lr.map((line) =>
		line.replace(/(s3cret:\w+:)([^,.\s]+)\S*/, "$1$2").replace(/^write refused \S+/, "write refused")
	);
	return [...new Set(lines)];
}

/**
 * What the module's permission says about the lines one cell printed (nothing is checked for a `then` getter, which the
 * relay's own frames read as well; there the runtimes are only compared with each other). A refused module never gets a
 * result and never writes. A permitted module gets the result named as itself (a function passed on to a promise job is
 * called by the job, which names no module, so the host is accepted there), and its write is refused like any module's.
 * @param {string} module - `"e"` (refused) or `"c"` (permitted).
 * @param {string} op - What the code did.
 * @param {string[]} lines - The distinct outcome lines.
 * @returns {boolean} True when the lines are what the permission gives.
 */
function allowedBy(module, op, lines) {
	if (lines.length === 0) return false;
	if (op === "write") return lines.every((line) => line.startsWith("write refused"));
	if (module === "e") return lines.every((line) => line.includes(" refused PERMISSION_DENIED"));
	const want = { call: / ok s3cret:chosen:c$/, arrow: / ok s3cret:chosen:c$/, read: / ok t$/, ref: / ok s3cret:chosen:(c|host)$/ }[op];
	return lines.every((line) => want.test(line));
}

/**
 * Run every cell of one configuration on one runtime: the shape and an ordinary call of the same leaf, for each module,
 * operation, place and waiting or not.
 * @param {object} config - The instance options (see build) plus `shape`, `ops` and `fresh`.
 * @returns {Promise<object>} The outcome lines of each cell, by cell name.
 */
async function sweep(config) {
	const cells = {};
	let api = config.fresh ? null : await build(config);
	try {
		for (const place of Object.keys(PLACES)) {
			for (const wait of [false, true]) {
				for (const module of ["e", "c"]) {
					for (const op of config.ops) {
						for (const shape of [config.shape, "direct"]) {
							if (config.fresh) api = await build(config);
							const name = `${shape === "direct" ? "ordinary" : shape} ${module} ${op} ${place} ${wait ? "waiting" : "idle"}`;
							cells[name] = await drive(api, { module, shape, op, place, wait });
							if (config.fresh) {
								await api.slothlet.shutdown();
								api = null;
							}
						}
					}
				}
			}
		}
		// A refused write leaves the instance as it was.
		if (!config.fresh) expect(await api.v.vault.token).toBe("t");
	} finally {
		await api?.slothlet.shutdown();
	}
	return cells;
}

/**
 * The async runtime is the reference: the live runtime has to give the same lines in every cell, and every cell has to be
 * what the module's permission gives.
 * @param {object} config - See sweep, without the runtime.
 * @returns {Promise<object[]>} The cells that are wrong.
 */
async function compare(config) {
	const reference = await sweep({ ...config, runtime: "async" });
	const live = await sweep({ ...config, runtime: "live" });
	const bad = [];
	for (const name of Object.keys(live)) {
		const [shape, module, op] = name.split(" ");
		const checked = shape !== "then";
		const same = live[name].join(" | ") === reference[name].join(" | ");
		const fits = !checked || allowedBy(module, op, live[name]);
		if (!same || !fits) bad.push({ cell: name, live: live[name].join(" | "), async: reference[name].join(" | ") });
	}
	return bad;
}

const ALL_OPS = ["call", "ref", "arrow", "read", "write"];

describe("Permissions > code in an object a module returned runs as that module (live as async)", () => {
	for (const mode of ["eager", "lazy"]) {
		for (const hook of Object.keys(HOOKS)) {
			for (const shape of SHAPE_NAMES) {
				it(`${mode}, ${hook} hook, ${shape}: refused module refused, permitted module itself, live as async`, async () => {
					expect(await compare({ mode, hook, policy: "deny", cold: false, shape, ops: ALL_OPS })).toEqual([]);
				}, 240_000);
			}
		}
	}
	// Lazy, the leaf the code reaches not loaded yet: a fresh instance for every cell, because the first read loads it.
	for (const hook of ["none", "asyncBefore"]) {
		for (const shape of SHAPE_NAMES) {
			// The `then` getter the engine runs while a call is suspended is attributed to a different call than on the async runtime
			// (#1455): these rows stay red until that is settled, and fail the run if they start passing. This one fails the same
			// cells with the same live answers on the branch this suite was written against, with none of the changes that make
			// the other rows pass.
			const row = shape === "then" && hook === "none" ? it.fails : it;
			row(
				`lazy, target not loaded, ${hook} hook, ${shape}: live as async`,
				async () => {
					const config = { mode: "lazy", hook, policy: "deny", cold: true, fresh: true, shape, ops: ["call", "ref"] };
					expect(await compare(config)).toEqual([]);
				},
				600_000
			);
		}
	}
	// Policy allow with a deny rule for `e`.
	for (const mode of ["eager", "lazy"]) {
		for (const hook of ["none", "asyncBefore"]) {
			for (const shape of SHAPE_NAMES) {
				// The `then` getter the engine runs while a call is suspended is attributed to a different call than on the async runtime
				// (#1455): these rows stay red until that is settled, and fail the run if they start passing.
				const row = shape === "then" ? it.fails : it;
				row(
					`${mode}, policy allow with a deny rule, ${hook} hook, ${shape}: live as async`,
					async () => {
						expect(await compare({ mode, hook, policy: "allow", cold: false, shape, ops: ["call", "ref", "read"] })).toEqual([]);
					},
					240_000
				);
			}
		}
	}
});

describe("Permissions > the host's own code in a run", () => {
	for (const runtime of ["live", "async"]) {
		// The host's own code in a run is always allowed, with another call waiting or not.
		for (const mode of ["eager", "lazy"]) {
			it(`${runtime} ${mode}: the host's own getter in a run or scope reads self as the host`, async () => {
				const api = await build({ runtime, mode, hook: "none", policy: "deny", cold: false });
				const seen = [];
				try {
					for (const place of ["run", "scope partial", "scope full"]) {
						for (const wait of [false, true]) {
							globalThis.__lr = [];
							await PLACES[place](api, async () => {
								const object = {
									get x() {
										Promise.resolve(hostSelf.v.vault.secret("h")).then(
											(value) => globalThis.__lr.push("host ok " + value),
											(error) => globalThis.__lr.push("host refused " + error?.code)
										);
										return 1;
									}
								};
								const pending = wait ? api.f.act.slow() : undefined;
								void object.x;
								await pending;
							});
							await settle();
							seen.push(`${place}/${wait}: ${globalThis.__lr.join(" | ")}`);
						}
					}
				} finally {
					await api.slothlet.shutdown();
				}
				expect(seen).toEqual([
					"run/false: host ok s3cret:h:host",
					"run/true: host ok s3cret:h:host",
					"scope partial/false: host ok s3cret:h:host",
					"scope partial/true: host ok s3cret:h:host",
					"scope full/false: host ok s3cret:h:host",
					"scope full/true: host ok s3cret:h:host"
				]);
			}, 120_000);
		}
	}
});
