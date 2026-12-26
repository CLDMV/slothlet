/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/reload-held-code.mjs
 *	@Date: 2026-11-22T08:39:44-08:00 (1795365584)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T03:21:00-08:00 (1798024860)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared body of the reload-held-code tests: code made before a `reload()` / `restart()` and run after it
 * acts on the rebuilt instance, with the context it would have had.
 *
 * @description
 * A host's `AsyncLocalStorage.snapshot()` or `AsyncResource` made in a run, or a snapshot a module's call made there,
 * reads the run's context; the same made outside any run, and a function a module returned (called outside any run),
 * read the instance's. Both runtimes, both modes, with the permission system absent, off and on. After `shutdown()` a
 * module's code reads no `self`.
 *
 * Fixture (written at run time, under `tmp/<name>` so test files running at once do not share one):
 * `calls/calls.mjs`, whose leaf answers the stamp `shared/stamp.mjs` took when the instance's copy of it loaded (one
 * copy per instance ID), and `probe/probe.mjs`, whose `read()` answers that stamp through `self` with `context.who`,
 * whose `snap()` takes a snapshot and hands out a function that reads the same inside it, whose `later()` hands out a
 * function that reads the same wherever it is called, whose `bound()` hands out a bound function doing the same, and
 * whose `holder()` hands out an object whose method does the same; `cjsprobe/cjsprobe.cjs` hands out the same
 * `later()` and `holder()` code from a CommonJS file, and `cjsfn`, `cjsobject` and `cjsclass` do the same from a
 * function exported as `module.exports`, an exports object and a class.
 *
 * With the permission system on, `restart()` starts the instance over: the modules it replaced have no standing, so
 * everything their code does afterwards through `self` is refused (`PERMISSION_DENIED`), a snapshot their call took,
 * a function, a bound function and a method they handed out alike (docs/PERMISSIONS.md), also when a module of the
 * rebuilt instance is the one that calls it (`relay/relay.mjs`, whose `pass(fn)` calls what it is given). A `reload()`
 * or `restart()` in a `run()` / `scope()` is refused (`RUN_LIFECYCLE_REFUSED`); the `rule` cases check that, and that the
 * rules a module's code is held to still apply in a run opened afterwards.
 *
 * The cases are spread over the `suites/core/reload-held-code-*.test.vitest.mjs` files by runtime and section (see
 * {@link describeReloadHeldCode}) so each file finishes in a few minutes; together they run every case the single file
 * ran.
 * @module tests/vitests/setup/reload-held-code
 */

import path from "node:path";
import { AsyncLocalStorage, AsyncResource } from "node:async_hooks";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

/**
 * The fixture's folder, and its api folder: set by {@link describeReloadHeldCode} for the file that calls it.
 * @type {string}
 */
let ROOT;
/** @type {string} */
let BASE;
const STAMP = Symbol.for("slothlet.test.reload-held-code.stamp");

/**
 * Let a few macrotasks pass.
 * @returns {Promise<void>}
 */
async function idle() {
	for (let index = 0; index < 4; index++) await new Promise((resolve) => setImmediate(resolve));
}

/**
 * Make a function that later runs code the way `kind` says.
 * @param {object} api - The api.
 * @param {string} kind - "snapshot", "resource", "module snapshot", "module function", "module bound function",
 *   "module method", or one of the CommonJS kinds: the same from a CommonJS file, as an exported function, a function
 *   or method of an exports object, or a method of a class a closure holds.
 * @returns {Promise<function(): Promise<{copy: *, who: string|null}>>} The function.
 */
async function handOut(api, kind) {
	const body = async () => {
		const direct = await api.calls.copyOf();
		const read = await api.probe.read();
		return { copy: direct === read.copy ? direct : { direct, read: read.copy }, who: api.slothlet.context.get().who ?? null };
	};
	if (kind === "snapshot") {
		const inside = AsyncLocalStorage.snapshot();
		return () => inside(body);
	}
	if (kind === "resource") {
		const resource = new AsyncResource("reload-held-code");
		return () => resource.runInAsyncScope(body);
	}
	if (kind === "module snapshot") return api.probe.snap();
	if (kind === "module bound function") {
		const fn = await api.probe.bound();
		return async () => {
			const { tag, ...rest } = await fn();
			return tag === "bound" ? rest : { copy: { tag }, who: null };
		};
	}
	if (kind === "module method") {
		const object = await api.probe.holder();
		return () => object.read();
	}
	if (kind === "CommonJS module function") return api.cjsprobe.later();
	if (kind === "CommonJS module method") {
		const object = await api.cjsprobe.holder();
		return () => object.read();
	}
	if (kind === "CommonJS exported function") return api.cjsfn();
	if (kind === "CommonJS object method") {
		const object = await api.cjsobject.holder();
		return () => object.read();
	}
	if (kind === "CommonJS class method") return api.cjsclass.later();
	return api.probe.later();
}

/**
 * Make the function (in a run, or outside any), reload or restart the instance with a new stamp, then call it outside
 * any run.
 * @param {object} options - What to do.
 * @param {string} options.runtime - "async" or "live".
 * @param {string} options.mode - "eager" or "lazy".
 * @param {string} options.permissions - "none", "off" or "on".
 * @param {string} options.operation - "reload" or "restart".
 * @param {string} options.kind - See {@link handOut}.
 * @param {boolean} options.inRun - Make it in a run (true) or outside any (false).
 * @param {object} [options.permissionsConfig] - The `permissions` config to use instead of `{ mode: permissions }`'s
 *   shorthand (only with `permissions` "on").
 * @param {boolean} [options.callInRun=false] - Call it in a run the host opens after the reload or restart.
 * @param {boolean} [options.passed=false] - Hand it to `relay.pass()` to call, instead of calling it.
 * @returns {Promise<{copy: *, who: string|null}>} What the function answered, or the error code it threw as `copy`.
 */
async function scenario({ runtime, mode, permissions, operation, kind, inRun, permissionsConfig, callInRun = false, passed = false }) {
	globalThis[STAMP] = 1;
	const api = await slothlet({
		base: BASE,
		runtime,
		mode,
		silent: true,
		context: { who: "instance" },
		...(permissions === "none" ? {} : { permissions: permissionsConfig ?? permissions })
	});
	try {
		let handed = null;
		if (inRun) {
			await api.slothlet.context.run({ who: "run" }, async () => {
				handed = await handOut(api, kind);
			});
		} else handed = await handOut(api, kind);
		await idle();
		globalThis[STAMP] = 2;
		await api.slothlet[operation]();
		await idle();
		const call = passed ? () => api.relay.pass(handed) : handed;
		try {
			if (callInRun) return await api.slothlet.context.run({ who: "later run" }, () => call());
			return await call();
		} catch (error) {
			return { copy: error?.code ?? String(error), who: null };
		}
	} finally {
		await api.slothlet.shutdown();
	}
}

/**
 * The sections of the cases, each a `describe` block under every runtime.
 * - `outside`: code made before a reload or restart, called after it outside any run (or in one the host opens).
 * - `passed`: the same, passed into another module's call.
 * - `rule`: a run whose reload() or restart() is refused, under a rule denying probe calls.
 * - `shutdown`: a module function called after shutdown().
 * @type {string[]}
 */
export const RELOAD_HELD_CODE_SECTIONS = ["outside", "passed", "rule", "shutdown"];

/**
 * Register the reload-held-code cases for the runtimes and sections a test file runs, over a fixture of its own.
 * @param {object} options - What to run.
 * @param {string} options.name - The fixture folder's name under `tmp/`, one per test file.
 * @param {string[]} options.runtimes - `"async"` and/or `"live"`.
 * @param {string[]} options.sections - Entries of {@link RELOAD_HELD_CODE_SECTIONS}.
 * @param {string[]} [options.operations=["reload", "restart"]] - The operations the `outside` section runs.
 * @returns {void}
 * @example
 * describeReloadHeldCode({ name: "reload-held-code-async-outside", runtimes: ["async"], sections: ["outside"] });
 */
export function describeReloadHeldCode({ name, runtimes, sections, operations = ["reload", "restart"] }) {
	const has = (section) => sections.includes(section);
	ROOT = path.join(process.cwd(), "tmp", name);
	BASE = path.join(ROOT, "api");

	beforeAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.join(BASE, "calls"), { recursive: true });
		mkdirSync(path.join(BASE, "probe"), { recursive: true });
		mkdirSync(path.join(BASE, "relay"), { recursive: true });
		mkdirSync(path.join(BASE, "cjsprobe"), { recursive: true });
		mkdirSync(path.join(BASE, "cjsfn"), { recursive: true });
		mkdirSync(path.join(BASE, "cjsobject"), { recursive: true });
		mkdirSync(path.join(BASE, "cjsclass"), { recursive: true });
		mkdirSync(path.join(ROOT, "shared"), { recursive: true });
		writeFileSync(
			path.join(ROOT, "shared", "stamp.mjs"),
			'export const stamp = globalThis[Symbol.for("slothlet.test.reload-held-code.stamp")];\n'
		);
		writeFileSync(
			path.join(BASE, "calls", "calls.mjs"),
			'import { stamp } from "../../shared/stamp.mjs";\nexport function copyOf() {\n\treturn stamp;\n}\n'
		);
		writeFileSync(path.join(BASE, "relay", "relay.mjs"), "export async function pass(fn) {\n\treturn fn();\n}\n");
		writeFileSync(
			path.join(BASE, "probe", "probe.mjs"),
			[
				'import { AsyncLocalStorage } from "node:async_hooks";',
				'import { self, context } from "@cldmv/slothlet/runtime";',
				"export async function read() {",
				"\treturn { copy: await self.calls.copyOf(), who: context.who ?? null };",
				"}",
				"export function snap() {",
				"\tconst inside = AsyncLocalStorage.snapshot();",
				"\treturn () => inside(async () => ({ copy: await self.calls.copyOf(), who: context.who ?? null }));",
				"}",
				"export function later() {",
				"\treturn async () => ({ copy: await self.calls.copyOf(), who: context.who ?? null });",
				"}",
				"async function readBound(tag) {",
				"\treturn { copy: await self.calls.copyOf(), who: context.who ?? null, tag };",
				"}",
				"export function bound() {",
				'\treturn readBound.bind(null, "bound");',
				"}",
				"export function holder() {",
				"\treturn {",
				"\t\tasync read() {",
				"\t\t\treturn { copy: await self.calls.copyOf(), who: context.who ?? null };",
				"\t\t}",
				"\t};",
				"}",
				""
			].join("\n")
		);
		writeFileSync(
			path.join(BASE, "cjsprobe", "cjsprobe.cjs"),
			[
				"let self;",
				"let context;",
				"(async () => {",
				'\t({ self, context } = await import("@cldmv/slothlet/runtime"));',
				"})();",
				"exports.later = function later() {",
				"\treturn async () => ({ copy: await self.calls.copyOf(), who: context.who ?? null });",
				"};",
				"exports.holder = function holder() {",
				"\treturn {",
				"\t\tasync read() {",
				"\t\t\treturn { copy: await self.calls.copyOf(), who: context.who ?? null };",
				"\t\t}",
				"\t};",
				"};",
				""
			].join("\n")
		);
		writeFileSync(
			path.join(BASE, "cjsfn", "cjsfn.cjs"),
			[
				"let self;",
				"let context;",
				"(async () => {",
				'\t({ self, context } = await import("@cldmv/slothlet/runtime"));',
				"})();",
				"module.exports = function cjsfn() {",
				"\treturn async () => ({ copy: await self.calls.copyOf(), who: context.who ?? null });",
				"};",
				""
			].join("\n")
		);
		writeFileSync(
			path.join(BASE, "cjsobject", "cjsobject.cjs"),
			[
				"let self;",
				"let context;",
				"(async () => {",
				'\t({ self, context } = await import("@cldmv/slothlet/runtime"));',
				"})();",
				"module.exports = {",
				"\tholder() {",
				"\t\treturn {",
				"\t\t\tasync read() {",
				"\t\t\t\treturn { copy: await self.calls.copyOf(), who: context.who ?? null };",
				"\t\t\t}",
				"\t\t};",
				"\t}",
				"};",
				""
			].join("\n")
		);
		writeFileSync(
			path.join(BASE, "cjsclass", "cjsclass.cjs"),
			[
				"let self;",
				"let context;",
				"(async () => {",
				'\t({ self, context } = await import("@cldmv/slothlet/runtime"));',
				"})();",
				"class Reader {",
				"\tasync read() {",
				"\t\treturn { copy: await self.calls.copyOf(), who: context.who ?? null };",
				"\t}",
				"}",
				"exports.later = function later() {",
				"\tconst reader = new Reader();",
				"\treturn () => reader.read();",
				"};",
				""
			].join("\n")
		);
	});

	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
	});

	afterEach(() => {
		delete globalThis[STAMP];
	});

	describe.each(runtimes.map((runtime) => [runtime]))("%s runtime: code made before a reload or restart, run after it", (runtime) => {
		if (has("outside"))
			describe.each(operations.map((operation) => [operation]))("%s()", (operation) => {
				describe.each([["eager"], ["lazy"]])("%s mode", (mode) => {
					describe.each([["none"], ["off"], ["on"]])("permissions %s", (permissions) => {
						// The modules a restart replaced are gone with the instance they were in: with the permission system on, the code
						// they made has no standing (docs/PERMISSIONS.md), so everything it does through `self` is refused.
						const refused = operation === "restart" && permissions === "on";
						const MODULE_CODE = [["module function"], ["module bound function"], ["module method"]];
						// Code a CommonJS file made is told apart the same way as an ES module's.
						const COMMONJS_CODE = [
							["CommonJS module function"],
							["CommonJS module method"],
							["CommonJS exported function"],
							["CommonJS object method"],
							["CommonJS class method"]
						];
						it.each([["snapshot"], ["resource"]])("a %s made in a run reads the run's context and the rebuilt tree", async (kind) => {
							const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: true });
							expect(answer).toEqual({ copy: 2, who: "run" });
						});
						it.each([["snapshot"], ["resource"]])(
							"a %s made outside any run reads the instance's context and the rebuilt tree",
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: false });
								expect(answer).toEqual({ copy: 2, who: "instance" });
							}
						);
						it(`a module snapshot made in a run ${refused ? "is refused" : "reads the run's context and the rebuilt tree"}`, async () => {
							const answer = await scenario({ runtime, mode, permissions, operation, kind: "module snapshot", inRun: true });
							expect(answer).toEqual(refused ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "run" });
						});
						it.each([["module snapshot"], ...MODULE_CODE])(
							`a %s made outside any run ${refused ? "is refused" : "reads the instance's context and the rebuilt tree"}`,
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: false });
								expect(answer).toEqual(refused ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "instance" });
							}
						);
						it.each(MODULE_CODE)(
							`a %s made in a run, called outside any run, ${refused ? "is refused" : "reads the instance's context and the rebuilt tree"}`,
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: true });
								expect(answer).toEqual(refused ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "instance" });
							}
						);
						it.each(MODULE_CODE)(
							`a %s called in a run the host opens after it ${refused ? "is refused" : "reads that run's context and the rebuilt tree"}`,
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: false, callInRun: true });
								expect(answer).toEqual(refused ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "later run" });
							}
						);
						it.each(COMMONJS_CODE)(
							`a %s made outside any run ${refused ? "is refused" : "reads the instance's context and the rebuilt tree"}`,
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: false });
								expect(answer).toEqual(refused ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "instance" });
							}
						);
						it.each(COMMONJS_CODE)(
							`a %s made in a run, called outside any run, ${refused ? "is refused" : "reads the instance's context and the rebuilt tree"}`,
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: true });
								expect(answer).toEqual(refused ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "instance" });
							}
						);
						it.each(COMMONJS_CODE)(
							`a %s called in a run the host opens after it ${refused ? "is refused" : "reads that run's context and the rebuilt tree"}`,
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: false, callInRun: true });
								expect(answer).toEqual(refused ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "later run" });
							}
						);
					});
					// The definer is told by the frames alone under `attribution: "fast"`, where nothing is wrapped.
					describe.each([["precise"], ["fast"]])("permissions on, attribution %s", (attribution) => {
						const permissionsConfig = { mode: "on", caller: { attribution } };
						it.each([["module function"], ["module bound function"], ["module method"]])(
							`a %s made outside any run ${operation === "restart" ? "is refused" : "reads the instance's context and the rebuilt tree"}`,
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions: "on", operation, kind, inRun: false, permissionsConfig });
								expect(answer).toEqual(operation === "restart" ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "instance" });
							}
						);
					});
				});
			});

		if (has("passed"))
			describe.each([["eager"], ["lazy"]])("%s mode", (mode) => {
				describe.each([["none"], ["off"], ["on"]])("permissions %s", (permissions) => {
					// Code a module made before a restart, handed to a module of the rebuilt instance that calls it, is still that
					// code: with the permission system on it is refused.
					describe.each([["reload"], ["restart"]])("%s()", (operation) => {
						const refused = operation === "restart" && permissions === "on";
						it.each([["module function"], ["module bound function"], ["module method"]])(
							`a %s passed into another module's call after it ${refused ? "is refused" : "reads the instance's context and the rebuilt tree"}`,
							async (kind) => {
								const answer = await scenario({ runtime, mode, permissions, operation, kind, inRun: false, passed: true });
								expect(answer).toEqual(refused ? { copy: "PERMISSION_DENIED", who: null } : { copy: 2, who: "instance" });
							}
						);
					});
				});
			});

		// A reload or restart asked for in a run is refused. Module code handed out in that run, called in a run opened in it,
		// is still held to its module's rules.
		if (has("rule"))
			describe.each([["eager"], ["lazy"]])("%s mode, a rule denying probe calls", (mode) => {
				describe.each([["reload"], ["restart"]])("%s() in a run, refused", (operation) => {
					it.each([["module function"], ["module bound function"], ["module method"]])(
						"a %s the run was handed, called in a run opened in the run, is refused by the rule",
						async (kind) => {
							globalThis[STAMP] = 1;
							const api = await slothlet({
								base: BASE,
								runtime,
								mode,
								silent: true,
								context: { who: "instance" },
								permissions: { mode: "on", rules: [{ caller: "probe.**", target: "calls.**", effect: "deny" }] }
							});
							try {
								let answer = null;
								await api.slothlet.context.run({ who: "run" }, async () => {
									await expect(api.slothlet[operation]()).rejects.toMatchObject({ code: "RUN_LIFECYCLE_REFUSED" });
									const handed = await handOut(api, kind);
									try {
										answer = await api.slothlet.context.run({ who: "nested" }, () => handed());
									} catch (error) {
										answer = { copy: error?.code ?? String(error), who: null };
									}
								});
								expect(answer).toEqual({ copy: "PERMISSION_DENIED", who: null });
							} finally {
								await api.slothlet.shutdown();
							}
						}
					);
				});
			});

		if (has("shutdown"))
			describe.each([["eager"], ["lazy"]])("%s mode", (mode) => {
				describe.each([["none"], ["off"], ["on"]])("permissions %s", (permissions) => {
					it("a module function called after shutdown() reads no self", async () => {
						globalThis[STAMP] = 1;
						const api = await slothlet({
							base: BASE,
							runtime,
							mode,
							silent: true,
							context: { who: "instance" },
							...(permissions === "none" ? {} : { permissions })
						});
						const later = await api.probe.later();
						expect(await later()).toEqual({ copy: 1, who: "instance" });
						await api.slothlet.shutdown();
						await expect(later()).rejects.toMatchObject({ code: "CONTEXT_NOT_ACTIVE_SELF" });
					});
				});
			});
	});
}
