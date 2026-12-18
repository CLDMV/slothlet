/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-resource-entered-run.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T06:40:13-08:00 (1797604813)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that enters an `AsyncResource` of a run runs in the run that was ambient around the entry,
 * on the async runtime (#1524).
 *
 * @description
 * The contract (#1477, #1524) is that code which is not the resource maker's runs as its own call in a run a module
 * opened around the entry — its own run, or the one the caller's call was made inside — and the maker's own code keeps
 * the resource's pinned run. A run the host opened never carries in, and work the scope's code hands Node later runs
 * outside it, as the flow-self contract pins. On the async runtime the same entries read nothing instead
 * (`context.user` undefined): the code was pushed outside every run. The expected values are the pinned answers: the
 * carries from live-resource-entry-after-run's live rows, the refusals from the flow-self suites, and a resource made
 * outside every run keeps the instance's own context for whoever enters it. A run-less entry of a resource whose
 * earlier entry's run is still open reads nothing too: the ambient a run carries in is the entering entry's own, not
 * the resource's last one, and the entry that opened the run keeps it across its own `await` — while the maker's own
 * code keeps the resource's pinned run instead.
 *
 * Fixture (written to tmp/): `guest.enter(res)` opens `run({ user: "visitor" })` around the entry;
 * `guest.nested(res)` opens a visitor run and an inner run around it; `guest.makeInRun()` makes a resource inside its
 * own run and returns it after the run has returned; `third.hold(res, gate)` opens a `held` run around the entry and
 * holds it across an `await` until the host resolves the gate; `other.enter(res)` and `third.enter(res)` enter without
 * a run, `third.enterInRun(res)` inside its own run; `job.make()` makes a resource outside every run.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AsyncResource } from "node:async_hooks";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-resource-entered-run");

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
		'import { AsyncResource } from "node:async_hooks";',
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
		" * The same, with what `metadata.self()` names for code inside the scope.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read and the self path.",
		" */",
		"export function enterWithSelf(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		'\t\tres.runInAsyncScope(() => `${context.user ?? null}|${self.slothlet.metadata.self().path.join(".")}`)',
		"\t);",
		"}",
		"/**",
		" * Enter a resource inside a nested run and answer what its scope read.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function nested(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		'\t\tself.slothlet.context.run({ user: "inner" }, () => res.runInAsyncScope(() => context.user ?? null))',
		"\t);",
		"}",
		"/**",
		" * Make a resource inside the module's own run, answering after the run has returned.",
		" * @returns {Promise<{res: *}>} The resource.",
		" */",
		"export async function makeInRun() {",
		"\tlet res;",
		'\tawait self.slothlet.context.run({ user: "visitor" }, () => {',
		'\t\tres = new AsyncResource("job");',
		"\t});",
		"\treturn { res };",
		"}",
		"/**",
		" * The maker's own code entering its resource afterwards.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export function reenter(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * Run a function another module handed in inside the module's own run.",
		" * @param {Function} fn - The handed function.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the handed function's scope read.",
		" */",
		"export function runHanded(fn, res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () => fn(res));',
		"}"
	]);
	write("api/other/other.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Make a resource outside every run.",
		" * @returns {*} The resource.",
		" */",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}",
		"/**",
		" * Enter a resource without a run around the entry.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function enter(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * A function another module can hand in, which enters a resource.",
		" * @returns {Function} The function.",
		" */",
		"export function giveFn() {",
		"\treturn (res) => res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * A plain read, for a leaf called inside a scope the host entered.",
		" * @returns {*} The context user.",
		" */",
		"export function readNow() {",
		"\treturn context.user ?? null;",
		"}"
	]);
	write("api/third/third.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function enterInRun(res) {",
		'\treturn self.slothlet.context.run({ user: "third" }, () => res.runInAsyncScope(() => context.user ?? null));',
		"}",
		"/**",
		" * Enter a resource without a run around the entry.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function enter(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * Enter a resource inside the module's own run and hold the run open across an `await`, until the host resolves",
		" * `gate`, then answer what the scope read after it. The host can enter the same resource without a run meanwhile.",
		" * @param {*} res - The resource.",
		" * @param {Promise<void>} gate - The promise the host resolves to let the scope resume.",
		" * @returns {Promise<*>} What the scope read after the await.",
		" */",
		"export function hold(res, gate) {",
		'\treturn self.slothlet.context.run({ user: "held" }, () =>',
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\tawait gate;",
		"\t\t\treturn context.user ?? null;",
		"\t\t})",
		"\t);",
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
	["permissions on", { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "job.**", effect: "deny" }] }]
];
const MATRIX = MODES.flatMap((mode) => PERMISSIONS.map(([name, permissions]) => ({ mode, name, permissions })));

describe.each(MATRIX)("code entering a resource of a run on the async runtime > $mode / $name", ({ mode, permissions }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({
			base: path.join(ROOT, "api"),
			runtime: "async",
			mode,
			silent: true,
			...(permissions ? { permissions } : {})
		});
		// A lazy folder's first touch hands back the load; load it here so a call made inside a run below is the
		// leaf's own return, not the load.
		await api.job;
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

	it("entering code a resource of a returned run runs in its own run", async () => {
		const res = await makeResource(false);
		expect(await api.guest.enter(res)).toBe("visitor");
	});

	it("entering code a resource of a returned run is told as its own leaf", async () => {
		const res = await makeResource(false);
		expect(await api.guest.enterWithSelf(res)).toBe("visitor|guest.enterWithSelf");
	});

	it("entering code a resource of a returned run runs in the innermost run around the entry", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
		});
		expect(await api.guest.nested(res)).toBe("inner");
	});

	it("entering code a resource of an open run runs in its own run", async () => {
		let res;
		let answer;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
			answer = api.guest.enter(res);
		});
		expect(await answer).toBe("visitor");
	});

	it("a run another module opened around the entry carries in", async () => {
		const { res } = await api.guest.makeInRun();
		expect(await api.third.enterInRun(res)).toBe("third");
	});

	it("a run the caller opened around the entry carries in for a handed function", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
		});
		const fn = await api.other.giveFn();
		expect(await api.guest.runHanded(fn, res)).toBe("visitor");
	});

	it("a host run around the entry does not carry in for the entering module", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
		});
		expect(await api.slothlet.context.run({ user: "mallory" }, () => api.other.enter(res))).toBe(null);
	});

	it("a resource made outside every run keeps the instance's own context", async () => {
		const res = await api.other.make();
		expect(await api.guest.enter(res)).toBe(null);
	});

	it("entering code with no run around the entry reads nothing", async () => {
		const { res } = await api.guest.makeInRun();
		expect(await api.third.enter(res)).toBe(null);
	});

	it("the maker's own code keeps the resource's pinned run", async () => {
		const { res } = await api.guest.makeInRun();
		expect(await api.guest.reenter(res)).toBe("visitor");
	});

	it("the maker module's own code keeps the resource's pinned run", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = api.job.make();
		});
		expect(await api.job.use(res)).toBe("root");
	});

	it("a host that enters and then calls a leaf reads the resource's own context", async () => {
		const { res } = await api.guest.makeInRun();
		expect(await res.runInAsyncScope(() => api.other.readNow())).toBe("visitor");
	});

	it("a run held open across an await is still the resuming entry's run", async () => {
		const { res } = await api.guest.makeInRun();
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		const held = api.third.hold(res, gate);
		await new Promise((resolve) => setTimeout(resolve, 10));
		release();
		expect(await held).toBe("held");
	});

	it("a run-less entry of the same resource while a run is held open reads nothing", async () => {
		const { res } = await api.guest.makeInRun();
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		const held = api.third.hold(res, gate);
		await new Promise((resolve) => setTimeout(resolve, 10));
		const runLess = await api.other.enter(res);
		expect(runLess).toBe(null);
		release();
		expect(await held).toBe("held");
	});
});
