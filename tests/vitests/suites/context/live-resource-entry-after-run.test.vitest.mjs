/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-resource-entry-after-run.test.vitest.mjs
 *	@Date: 2026-12-17T00:00:00-08:00 (1797494400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T12:51:45-08:00 (1797627105)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code that enters an `AsyncResource` of a `run()` that has returned runs as its own call in its own run,
 * on the live runtime (#1477).
 *
 * @description
 * A resource made inside `context.run({ user: "root" }, …)` is later used by module code, inside its own
 * `context.run({ user: "visitor" }, …)`, to run a function of its own (`resource.runInAsyncScope(fn)`). While the root
 * run is still open that code runs as its own call and reads its own run's context, as docs/CONTEXT-PROPAGATION.md
 * says. Once the root run has returned, the live runtime read the root run's context instead, and a timer the code
 * started in the scope counted for the root run. The expected values are CONTEXT-PROPAGATION.md's rule for code that
 * enters another flow by itself ("Anyone else's code runs as the code that used the resource … as if nothing had been
 * pinned"): the entering code is the visitor run's, whatever state the run that made the resource is in.
 *
 * The async runtime is the reference: its `AsyncResource` keeps the resource's own async context, so code entering it
 * by itself runs outside every `run()` with the instance's own context (`user` undefined on both runtimes' every row),
 * and the maker's own code keeps the resource's pinned run ("root") on both.
 *
 * When a module's call made the resource, the entering code was also told as the maker's leaf (`metadata.self()`
 * gave `job.make`); the entering module's own leaf is expected, as the open-run rows on origin/next name the entering
 * module (asserted on live only — the async runtime answers code outside every export with the file's module).
 *
 * Fixture (written to tmp/): `guest.enter(res)` opens `run({ user: "visitor" })` and answers what the resource's scope
 * read (`context.user`), directly, after an `await`, from a timer of the entering call, and with a timer the scope
 * starts; `guest.selfPath(res)` answers `metadata.self()` from inside the scope; `job.make()` returns a fresh
 * `AsyncResource` (the module-made resource) and `job.use(res)` is the maker's own code entering it.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AsyncResource } from "node:async_hooks";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "live-resource-entry-after-run");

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

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/guest/guest.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run and answer what its scope read.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function enter(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () => res.runInAsyncScope(() => context.user ?? null));',
		"}",
		"/**",
		" * The same, after an `await` in the entering call.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export async function enterAfterAwait(res) {",
		"\tawait Promise.resolve();",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () => res.runInAsyncScope(() => context.user ?? null));',
		"}",
		"/**",
		" * The same, from a timer of the entering call.",
		" * @param {*} res - The resource.",
		" * @param {function(*): void} done - Settled with what the scope read.",
		" * @returns {void}",
		" */",
		"export function enterFromTimer(res, done) {",
		"\tsetTimeout(() => {",
		'\t\tdone(self.slothlet.context.run({ user: "visitor" }, () => res.runInAsyncScope(() => context.user ?? null)));',
		"\t}, 5);",
		"}",
		"/**",
		" * Enter a resource and start a timer inside its scope, answering what the timer read once it fired.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the timer read.",
		" */",
		"export function enterWithTimer(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(",
		"\t\t\t() => new Promise((resolve) => setTimeout(() => resolve(context.user ?? null), 5))",
		"\t\t)",
		"\t);",
		"}",
		"/**",
		" * Answer what `metadata.self()` names for code inside the resource's scope.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} The self path.",
		" */",
		"export function selfPath(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		'\t\tres.runInAsyncScope(() => self.slothlet.metadata.self().path.join("."))',
		"\t);",
		"}",
		"/**",
		" * Enter a resource and read a guarded value inside its scope, answering the value or the refusal code.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} The value, or the code of the refusal.",
		" */",
		"export function enterDenied(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\ttry {",
		"\t\t\t\treturn await self.vault.read();",
		"\t\t\t} catch (error) {",
		"\t\t\t\treturn error?.code ?? String(error);",
		"\t\t\t}",
		"\t\t})",
		"\t);",
		"}"
	]);
	write("api/vault/vault.mjs", [
		"/**",
		" * A guarded read, for the deny-rule rows.",
		" * @returns {string} The secret.",
		" */",
		"export function read() {",
		'\treturn "SECRET";',
		"}"
	]);
	write("api/job/job.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Make a resource in the run the call runs in.",
		" * @returns {*} The resource.",
		" */",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}",
		"/**",
		" * The maker's own code entering its resource afterwards.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function use(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const MODES = ["eager", "lazy"];
const PERMISSIONS = [
	["permissions off", undefined],
	["permissions on", { mode: "on", rules: [{ caller: "guest.**", target: "vault.**", effect: "deny" }] }]
];
const MATRIX = ["async", "live"].flatMap((runtime) =>
	MODES.flatMap((mode) => PERMISSIONS.map(([name, permissions]) => ({ runtime, mode, name, permissions })))
);

/**
 * What the entering code reads on each runtime: its own run's context on live, the instance's own (no `user`) on
 * async, where code that enters another flow by itself runs outside every run.
 * @param {string} runtime - The runtime.
 * @returns {string|null} The expected answer.
 */
const entered = (runtime) => (runtime === "live" ? "visitor" : null);

describe.each(MATRIX)("code entering a resource of a run > $runtime / $mode / $name", ({ runtime, mode, permissions }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({
			base: path.join(ROOT, "api"),
			runtime,
			mode,
			silent: true,
			...(permissions ? { permissions } : {})
		});
	});

	afterAll(async () => {
		await api?.shutdown();
		api = null;
	});

	/**
	 * Make a resource inside `run({ user: "root" })` and wait for the run to return.
	 * @param {boolean} moduleMaker - Whether the resource is made by `job.make()` instead of the host.
	 * @returns {Promise<*>} The resource.
	 */
	async function makeResource(moduleMaker) {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = moduleMaker ? api.job.make() : new AsyncResource("job");
		});
		return res;
	}

	it("entering code a host-made resource of a returned run runs in its own run", async () => {
		const res = await makeResource(false);
		expect(await api.guest.enter(res)).toBe(entered(runtime));
	});

	it("entering code a host-made resource of a returned run runs in its own run after an await", async () => {
		const res = await makeResource(false);
		expect(await api.guest.enterAfterAwait(res)).toBe(entered(runtime));
	});

	it("entering code a host-made resource of a returned run runs in its own run from a timer", async () => {
		const res = await makeResource(false);
		const answer = await new Promise((resolve) => api.guest.enterFromTimer(res, resolve));
		expect(await answer).toBe(entered(runtime));
	});

	it("entering code a module-made resource of a returned run runs in its own run", async () => {
		const res = await makeResource(true);
		expect(await api.guest.enter(res)).toBe(entered(runtime));
	});

	it("entering code a host-made resource of an open run runs in its own run", async () => {
		let res;
		let answer;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
			answer = api.guest.enter(res);
		});
		expect(await answer).toBe(entered(runtime));
	});

	it("a timer the entering code starts in the scope counts for its own run", async () => {
		const res = await makeResource(false);
		expect(await api.guest.enterWithTimer(res)).toBe(entered(runtime));
	});

	it("the maker's own code keeps the resource's pinned run", async () => {
		const res = await makeResource(false);
		const host = await res.runInAsyncScope(() => api.slothlet.context.get().user ?? null);
		expect(host).toBe("root");
	});

	it("the maker module's own code keeps the resource's pinned run", async () => {
		const res = await makeResource(true);
		expect(await api.job.use(res)).toBe("root");
	});

	// The async runtime answers code outside every export with the file's module, so the row holds on live only.
	it.skipIf(runtime !== "live")("entering code is told as its own module, not the maker's", async () => {
		const res = await makeResource(true);
		expect(await api.guest.selfPath(res)).toBe("guest.selfPath");
	});

	it("a guarded read inside the scope answers for the entering module", async () => {
		const res = await makeResource(false);
		// The deny rule on `guest.**` holds wherever the entering code runs, and with the permission system off the
		// read answers: either way the entering call's own promise settles with what it read, nothing unhandled.
		expect(await api.guest.enterDenied(res)).toBe(permissions ? "PERMISSION_DENIED" : "SECRET");
	});
});
