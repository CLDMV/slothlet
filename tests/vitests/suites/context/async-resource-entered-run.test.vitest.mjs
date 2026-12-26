/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-resource-entered-run.test.vitest.mjs
 *	@Date: 2026-12-18T06:03:27-08:00 (1797602607)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:02:21-08:00 (1797750141)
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
 * the resource's pinned run. A run the host opened never carries in, as the flow-self contract pins (the live runtime
 * still answers the host's run there, tracked in #1755). Code that put itself in a run it is not part of (through a
 * snapshot of the host's run) reads nothing of that run in a scope it enters. The run carries on after an `await` in
 * the scope and into a timer or promise chain the scope's code starts. Before #1524 the async runtime read nothing for
 * these entries (`context.user` undefined): the code was pushed outside every run. The expected values are the pinned
 * answers: the carries from live-resource-entry-after-run's live rows and the refusals from the flow-self suites. A
 * resource made outside every run (by the host at its top level, or by a module's call outside every run) carries the
 * run around the entry in the same way, on both runtimes, and so does a resource of the live runtime's class entered by
 * an instance on the async runtime while both run in one process. A run-less entry of a resource whose earlier entry's
 * run is still open reads nothing too: the ambient a run carries in is the entering entry's own, not the resource's
 * last one, and the entry that opened the run keeps it across its own `await` — while the maker's own code keeps the
 * resource's pinned run instead. The async runtime's wrapper over `runInAsyncScope()` answers `name` and `length` as
 * Node's own method, and is gone, Node's own method back in place, once the last async instance shuts down; a method
 * put over it later does not change what a resource of the live runtime's class reads on the async runtime.
 *
 * A resource made inside an entered scope holds that entry's run: the maker's own code keeps it there, while the run is
 * open and after it has returned, and so does a host that enters it and then calls a leaf, while another module's code,
 * with no run around its entry and no store at all, reads nothing of it, as on live. The maker is the file whose code
 * made the resource, as everywhere a resource's code is told: one another module's call made inside a module's run,
 * inside an entered scope or with none entered, keeps the run for the code of that call's file alone, open or returned,
 * while the code of the module whose run it is, a call of another file of the maker's folder, and a host that enters it
 * and then calls a leaf read nothing of it, on both runtimes and with permissions off or on.
 * A reload after the run has returned changes none of that. A resource a module's own code made in a run it opened
 * itself keeps the run for a host that enters it and then calls a leaf, also when another module called the module with
 * no run around the call; when that call was made inside the other module's own run, the host reads nothing of it.
 * The host's own code counts as the host's in whatever store it runs: a host that enters such a resource while the run
 * is open, and a timer or a listener the host starts in the scope, call a leaf that reads the run, while the module's
 * own code in the scope is still held to its rules. A resource a module's run returns as its value keeps the run for a
 * host that enters it and for the maker's own call, and reaches the host as the resource itself, on both runtimes. A
 * resource the module's own callback makes inside another module's call is the module's: its file made it, so the host
 * and the module's own call keep its run, and the other module's call reads nothing of it.
 *
 * Who code in the scope runs as is read off three leaves the rules deny some callers (`probe.vault` to `guest`, `other`
 * and `job`, `probe.gv` to `guest`, `probe.ov` to `other`): the host's own code reads `ok,ok,ok` there, with the run's
 * context where the host keeps the run and none where it does not, and so does what it starts in the scope (a timer,
 * an immediate, a promise reaction, a listener), on both runtimes, eager or lazy, permissions off or on, while the run
 * is open and after it has returned, whoever made the resource: `guest`'s own code, `guest`'s callback or class inside
 * `other`'s call, a package `guest`'s callback calls, a module's run returning it as its value, or another module's call
 * inside `guest`'s run. Host code a module's subclass calls from its overridden `runInAsyncScope()` or `bind()` is the
 * host's too, and another module's function the host runs in the scope acts as that module (`D,ok,D`). A host read of
 * the context does not change what the next call reads. Where slothlet reads stacks from the global `Error` and a
 * module fixes the stack settings in place inside its call, a resource that call makes is the call's, as its store
 * names, and the run keeps its context.
 *
 * Fixture (written to tmp/): `guest.enter(res)` opens `run({ user: "visitor" })` around the entry, and
 * `guest.enter.await`, `guest.enter.timer` and `guest.enter.chain` read after an `await`, in a timer and in a promise
 * chain of the scope; `guest.nested(res)` opens a visitor run and an inner run around it; `guest.spawn()` makes a
 * resource inside its own run and returns it after the run has returned; `guest.hold(res, gate, opened)` opens a
 * visitor run around the entry, makes a second resource inside the scope and holds the run open across an `await`;
 * `guest.enter.snapshot(take, res)` enters through a snapshot; `third.hold(res, gate)` opens a `held` run around the
 * entry and holds it across an `await` until the host resolves the gate, telling the host once the entry is open;
 * `other.enter(res)`, `other.enter.await(res)` and `third.enter(res)` enter without a run, `third.visit(res)` inside
 * its own run; `guest.give()`, `other.give()` and `other.later()` hand out a function that enters a resource;
 * `other.make()` and `job.make()` make a resource in the flow the call runs in, and `other.use(res)` enters one from
 * the file that made it; `guest.held.other(res, gate, opened)` enters a resource inside a visitor run and has
 * `other.make()` make a second one in the scope, `guest.held.made(gate, opened)` has `other.make()` make one inside a
 * visitor run, and `guest.held.own(gate, opened)` makes one with its own code inside a visitor run, each holding the run
 * open across an `await`; `third.relay(gate, opened)` calls `guest.held.own()` with no run around the call, and
 * `third.relay.run(gate, opened)` calls it inside a run of its own; `guest.denied()` hands out a function that enters a
 * resource and calls `job.use()`, `other.peek()` one that reads the context where it runs, which the rules deny `guest`; `guest.viaOther()` has `other.callback()` run a callback
 * of `guest`'s own that makes a resource inside a visitor run, and returns it after the run has returned;
 * `job.makePlain()` returns a resource made inside a `jobrun` run as the run's value. `guest.maker.<name>(gate, opened)`
 * makes a resource inside a visitor run and holds the run open until the host resolves `gate`: with its own code
 * (`own`), through `other.callback()` (`callback`), by `other.construct()` constructing a class of its own (`klass`),
 * through a package its callback calls (`pkg`), by `other.make()` (`made`), or from a subclass of its own that
 * overrides `runInAsyncScope()` and `bind()` (`sub`); `other.probe()` hands out a function that calls the three probe
 * leaves and reads the context where it runs. `stack/` holds a child process that loads slothlet with no `vm` realm of
 * its own and has `other.fix()` fix the stack settings in place before it makes a resource inside `guest.made()`'s run.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AsyncLocalStorage, AsyncResource } from "node:async_hooks";
import { EventEmitter } from "node:events";
import { types } from "node:util";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-resource-entered-run");

/**
 * Node's own `AsyncResource` class and its `runInAsyncScope()`, read before any instance starts.
 * @type {typeof AsyncResource}
 */
const NodeAsyncResource = AsyncResource;
const NODE_RUN_IN_ASYNC_SCOPE = AsyncResource.prototype.runInAsyncScope;

/**
 * The `AsyncResource` class `node:async_hooks` holds now: the live runtime's while a live instance runs.
 * @returns {typeof AsyncResource} The class.
 */
const currentAsyncResource = () => process.getBuiltinModule("node:async_hooks").AsyncResource;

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
		" * Enter a resource inside the module's own run and answer what its scope read, with `metadata.self()`'s path.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read and the self path.",
		" */",
		"export function trace(res) {",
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
		"export async function spawn() {",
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
		"export function relay(fn, res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () => fn(res));',
		"}",
		"/**",
		" * Enter a resource inside the module's own run and make a second resource inside the scope, handing it to",
		" * `opened`, then hold the run open across an `await` until the host resolves `gate`.",
		" * @param {*} res - The resource.",
		" * @param {Promise<void>} gate - The promise the host resolves to let the scope resume.",
		" * @param {Function} opened - Called inside the entry with the second resource, before the `await`.",
		" * @returns {Promise<*>} What the scope read after the await.",
		" */",
		"export function hold(res, gate, opened) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(async () => {",
		'\t\t\topened(new AsyncResource("inner"));',
		"\t\t\tawait gate;",
		"\t\t\treturn context.user ?? null;",
		"\t\t})",
		"\t);",
		"}",
		"/**",
		" * A function of the module's own, handed out, which enters a resource.",
		" * @returns {Function} The function.",
		" */",
		"export function give() {",
		"\treturn (res) => res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * A function of the module's own, handed out, which enters a resource and calls a leaf the rules deny it.",
		" * @returns {Function} The function.",
		" */",
		"export function denied() {",
		"\treturn (res) => res.runInAsyncScope(() => self.job.use(res));",
		"}",
		"/**",
		" * Have another module's call run a callback of the module's own, which makes a resource, inside the module's own",
		" * run, answering after the run has returned.",
		" * @returns {Promise<{res: *}>} The resource.",
		" */",
		"export async function viaOther() {",
		"\tlet res;",
		'\tawait self.slothlet.context.run({ user: "visitor" }, () => {',
		'\t\tres = self.other.callback(() => new AsyncResource("job"));',
		"\t});",
		"\treturn { res };",
		"}"
	]);
	write("api/guest/held/other.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run and have another module's call make a second resource inside the",
		" * scope, handing it to `opened`, then hold the run open across an `await` until the host resolves `gate`.",
		" * @param {*} res - The resource.",
		" * @param {Promise<void>} gate - The promise the host resolves to let the scope resume.",
		" * @param {Function} opened - Called inside the entry with the second resource, before the `await`.",
		" * @returns {Promise<*>} What the scope read after the await.",
		" */",
		"export default function other(res, gate, opened) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\topened(self.other.make());",
		"\t\t\tawait gate;",
		"\t\t\treturn context.user ?? null;",
		"\t\t})",
		"\t);",
		"}"
	]);
	write("api/guest/held/made.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Have another module's call make a resource inside the module's own run, handing it to `opened`, then hold the",
		" * run open across an `await` until the host resolves `gate`.",
		" * @param {Promise<void>} gate - The promise the host resolves to let the run resume.",
		" * @param {Function} opened - Called inside the run with the resource, before the `await`.",
		" * @returns {Promise<*>} What the run read after the await.",
		" */",
		"export default function made(gate, opened) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, async () => {',
		"\t\topened(self.other.make());",
		"\t\tawait gate;",
		"\t\treturn context.user ?? null;",
		"\t});",
		"}"
	]);
	write("api/guest/held/own.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Make a resource with the module's own code inside its own run, handing it to `opened`, then hold the run open",
		" * across an `await` until the host resolves `gate`.",
		" * @param {Promise<void>} gate - The promise the host resolves to let the run resume.",
		" * @param {Function} opened - Called inside the run with the resource, before the `await`.",
		" * @returns {Promise<*>} What the run read after the await.",
		" */",
		"export default function own(gate, opened) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, async () => {',
		'\t\topened(new AsyncResource("job"));',
		"\t\tawait gate;",
		"\t\treturn context.user ?? null;",
		"\t});",
		"}"
	]);
	write("api/guest/enter/enter.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run and answer what its scope read.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export default function enter(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () => res.runInAsyncScope(() => context.user ?? null));',
		"}"
	]);
	write("api/guest/enter/await.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run and answer what its scope read after an `await`.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export default function (res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\tawait null;",
		"\t\t\treturn context.user ?? null;",
		"\t\t})",
		"\t);",
		"}"
	]);
	write("api/guest/enter/timer.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run and answer what a timer started in its scope read.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the timer read.",
		" */",
		"export default function timer(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(() => new Promise((resolve) => setTimeout(() => resolve(context.user ?? null), 0)))",
		"\t);",
		"}"
	]);
	write("api/guest/enter/chain.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource inside the module's own run and answer what a promise chain started in its scope read.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the chain read.",
		" */",
		"export default function chain(res) {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, () =>',
		"\t\tres.runInAsyncScope(() =>",
		"\t\t\tPromise.resolve()",
		"\t\t\t\t.then(() => null)",
		"\t\t\t\t.then(() => context.user ?? null)",
		"\t\t)",
		"\t);",
		"}"
	]);
	write("api/guest/enter/snapshot.mjs", [
		'import { context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Run code of the module's own through a snapshot another flow made, entering a resource there.",
		" * @param {Function} take - The snapshot.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export default function snapshot(take, res) {",
		"\treturn take(() => res.runInAsyncScope(() => context.user ?? null));",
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
		" * A function another module can hand in, which enters a resource.",
		" * @returns {Function} The function.",
		" */",
		"export function give() {",
		"\treturn (res) => res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * A function another module can hand in, which enters a resource and reads after an `await` inside the scope.",
		" * @returns {Function} The function.",
		" */",
		"export function later() {",
		"\treturn (res) =>",
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\tawait null;",
		"\t\t\treturn context.user ?? null;",
		"\t\t});",
		"}",
		"/**",
		" * The maker's own code entering its resource afterwards, from the file that made it.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function use(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}",
		"/**",
		" * A plain read, for a leaf called inside a scope the host entered.",
		" * @returns {*} The context user.",
		" */",
		"export function read() {",
		"\treturn context.user ?? null;",
		"}",
		"/**",
		" * Run a callback another module hands in, answering what it returns.",
		" * @param {Function} fn - The callback.",
		" * @returns {*} What it returned.",
		" */",
		"export function callback(fn) {",
		"\treturn fn();",
		"}",
		"/**",
		" * A function of the module's own, handed out, which reads the context where it runs.",
		" * @returns {Function} The function.",
		" */",
		"export function peek() {",
		"\treturn () => context.user ?? null;",
		"}"
	]);
	write("api/other/enter/enter.mjs", [
		'import { context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource without a run around the entry.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export default function enter(res) {",
		"\treturn res.runInAsyncScope(() => context.user ?? null);",
		"}"
	]);
	write("api/other/enter/await.mjs", [
		'import { context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource without a run around the entry, read after an `await` inside the scope.",
		" * @param {*} res - The resource.",
		" * @returns {Promise<*>} What the scope read.",
		" */",
		"export default function (res) {",
		"\treturn res.runInAsyncScope(async () => {",
		"\t\tawait null;",
		"\t\treturn context.user ?? null;",
		"\t});",
		"}"
	]);
	write("api/third/third.mjs", [
		'import { AsyncLocalStorage } from "node:async_hooks";',
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * A snapshot made inside the module's own run.",
		" * @returns {Promise<Function>} The snapshot.",
		" */",
		"export function snap() {",
		'\treturn self.slothlet.context.run({ user: "third" }, () => AsyncLocalStorage.snapshot());',
		"}",
		"/**",
		" * Enter a resource inside the module's own run.",
		" * @param {*} res - The resource.",
		" * @returns {*} What the scope read.",
		" */",
		"export function visit(res) {",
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
		" * @param {Function} opened - Called inside the entry, before the `await`.",
		" * @returns {Promise<*>} What the scope read after the await.",
		" */",
		"export function hold(res, gate, opened) {",
		'\treturn self.slothlet.context.run({ user: "held" }, () =>',
		"\t\tres.runInAsyncScope(async () => {",
		"\t\t\topened();",
		"\t\t\tawait gate;",
		"\t\t\treturn context.user ?? null;",
		"\t\t})",
		"\t);",
		"}"
	]);
	write("api/third/relay/relay.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Call `guest.held.own()` with no run around the call.",
		" * @param {Promise<void>} gate - Handed on.",
		" * @param {Function} opened - Handed on.",
		" * @returns {Promise<*>} What `guest.held.own()` answered.",
		" */",
		"export default function relay(gate, opened) {",
		"\treturn self.guest.held.own(gate, opened);",
		"}"
	]);
	write("api/third/relay/run.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Call `guest.held.own()` inside the module's own run.",
		" * @param {Promise<void>} gate - Handed on.",
		" * @param {Function} opened - Handed on.",
		" * @returns {Promise<*>} What `guest.held.own()` answered.",
		" */",
		"export default function run(gate, opened) {",
		'\treturn self.slothlet.context.run({ user: "third" }, () => self.guest.held.own(gate, opened));',
		"}"
	]);
	write("api/job/job.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		'import { self, context } from "@cldmv/slothlet/runtime";',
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
		"}",
		"/**",
		" * Make a resource inside the module's own run and return it as the run's return value.",
		" * @returns {Promise<*>} The resource.",
		" */",
		"export function makePlain() {",
		'\treturn self.slothlet.context.run({ user: "jobrun" }, () => new AsyncResource("job"));',
		"}"
	]);
	for (const name of ["vault", "gv", "ov"])
		write(`api/probe/${name}.mjs`, [
			"/**",
			` * A leaf the rules deny some callers (\`${name}\`), answering "ok" to anyone they let through.`,
			' * @returns {string} "ok".',
			" */",
			`export default function ${name}() {`,
			'\treturn "ok";',
			"}"
		]);
	write("api/other/probe.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Call a leaf and say how it went: `ok`, `D` when the rules refused the call, `E` for anything else.",
		" * @param {Function} call - The call.",
		" * @returns {string} The answer.",
		" */",
		"function attempt(call) {",
		"\ttry {",
		'\t\treturn call() === "ok" ? "ok" : "?";',
		"\t} catch (error) {",
		'\t\treturn error?.code === "PERMISSION_DENIED" ? "D" : "E";',
		"\t}",
		"}",
		"/**",
		" * A function of the module's own, handed out, which calls the three probe leaves and reads the context where it runs.",
		" * @returns {Function} The function.",
		" */",
		"export default function probe() {",
		"\treturn () => [",
		'\t\t[() => self.probe.vault(), () => self.probe.gv(), () => self.probe.ov()].map(attempt).join(","),',
		"\t\tcontext.user ?? null",
		"\t];",
		"}"
	]);
	write("api/other/construct.mjs", [
		"/**",
		" * Construct a class another module hands in.",
		" * @param {Function} Made - The class.",
		" * @returns {null} Nothing.",
		" */",
		"export default function construct(Made) {",
		"\tnew Made();",
		"\treturn null;",
		"}"
	]);
	write("node_modules/slothlet-probe-maker/package.json", [
		JSON.stringify({ name: "slothlet-probe-maker", version: "1.0.0", type: "module", exports: "./index.mjs" })
	]);
	write("node_modules/slothlet-probe-maker/index.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		"/**",
		" * Make a resource for whoever calls.",
		" * @returns {AsyncResource} The resource.",
		" */",
		"export function makeResource() {",
		'\treturn new AsyncResource("pkg");',
		"}"
	]);
	/**
	 * A maker of `guest`'s: makes a resource inside a visitor run with `body`, hands it to `opened`, then holds the run
	 * open across an `await` until the host resolves `gate`.
	 * @param {string} file - The file below `api/guest/maker/`.
	 * @param {string[]} head - Import lines.
	 * @param {string[]} body - Lines that set `res` inside the run.
	 * @returns {void}
	 */
	const maker = (file, head, body) =>
		write(`api/guest/maker/${file}.mjs`, [
			...head,
			'import { self, context } from "@cldmv/slothlet/runtime";',
			"/**",
			" * Make a resource inside the module's own run, hand it to `opened`, and hold the run open until `gate` resolves.",
			" * @param {Promise<void>} gate - The promise the host resolves to let the run resume.",
			" * @param {Function} opened - Called inside the run with the resource, before the `await`.",
			" * @returns {Promise<*>} What the run read after the await.",
			" */",
			"export default function (gate, opened) {",
			'\treturn self.slothlet.context.run({ user: "visitor" }, async () => {',
			"\t\tlet res;",
			...body.map((line) => `\t\t${line}`),
			"\t\topened(res);",
			"\t\tawait gate;",
			"\t\treturn context.user ?? null;",
			"\t});",
			"}"
		]);
	maker("own", ['import { AsyncResource } from "node:async_hooks";'], ['res = new AsyncResource("job");']);
	maker("callback", ['import { AsyncResource } from "node:async_hooks";'], ['res = self.other.callback(() => new AsyncResource("job"));']);
	maker(
		"klass",
		['import { AsyncResource } from "node:async_hooks";'],
		["self.other.construct(", "\tclass Made {", "\t\tconstructor() {", '\t\t\tres = new AsyncResource("job");', "\t\t}", "\t}", ");"]
	);
	maker("pkg", ['import { makeResource } from "slothlet-probe-maker";'], ["res = self.other.callback(() => makeResource());"]);
	maker("made", [], ["res = self.other.make();"]);
	maker(
		"sub",
		['import { AsyncResource } from "node:async_hooks";'],
		[
			"res = new (class Job extends AsyncResource {",
			"\trunInAsyncScope(fn, thisArg, ...args) {",
			"\t\treturn super.runInAsyncScope(fn, thisArg, ...args);",
			"\t}",
			"\tbind(fn, thisArg) {",
			"\t\treturn super.bind(fn, thisArg);",
			"\t}",
			'})("job");'
		]
	);
	write("stack/api/other/other.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		"/**",
		" * Fix the stack settings in place so no stack can be read any more, then make a resource.",
		" * @returns {AsyncResource} The resource.",
		" */",
		"export function fix() {",
		'\tObject.defineProperty(Error, "stackTraceLimit", { configurable: false, writable: false, value: 0 });',
		'\treturn new AsyncResource("job");',
		"}"
	]);
	write("stack/api/guest/guest.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Have `other.fix()` make a resource inside the module's own run, and answer what the run reads after it.",
		" * @returns {Promise<{made: boolean, user: *}>} Whether a resource came back, and the run's context user.",
		" */",
		"export function made() {",
		'\treturn self.slothlet.context.run({ user: "visitor" }, async () => {',
		"\t\tconst res = self.other.fix();",
		"\t\tawait null;",
		'\t\treturn { made: typeof res?.runInAsyncScope === "function", user: context.user ?? null };',
		"\t});",
		"}"
	]);
	write("stack/child.mjs", [
		"// Slothlet reads stacks from the global `Error` here: the `vm` it loads with has no option for a realm of its own.",
		"const real = process.getBuiltinModule;",
		'const vm = { ...real("node:vm"), constants: {} };',
		'process.getBuiltinModule = (id) => (id === "node:vm" || id === "vm" ? vm : real(id));',
		'const { default: slothlet } = await import("@cldmv/slothlet");',
		"process.getBuiltinModule = real;",
		"const [mode, permissions] = process.argv.slice(2);",
		"const api = await slothlet({",
		'\tbase: new URL("./api", import.meta.url).pathname,',
		'\truntime: "async",',
		"\tmode,",
		"\tsilent: true,",
		'\t...(permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})',
		"});",
		"await api.guest;",
		"await api.other;",
		"let answer;",
		"try {",
		"\tanswer = await api.guest.made();",
		"} catch (error) {",
		"\tanswer = { threw: error?.code ?? String(error?.message ?? error) };",
		"}",
		"process.stdout.write(`RESULT ${JSON.stringify(answer)}\\n`);",
		"process.exit(0);"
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
		// A lazy folder's first touch hands back the load; load them here so a call made below is the leaf's own,
		// made at once, not the load.
		await api.job;
		await api.third;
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
		expect(await api.guest.trace(res)).toBe("visitor|guest.trace");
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
		const { res } = await api.guest.spawn();
		expect(await api.third.visit(res)).toBe("third");
	});

	it("a run the caller opened around the entry carries in for a handed function", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
		});
		const fn = await api.other.give();
		expect(await api.guest.relay(fn, res)).toBe("visitor");
	});

	it("a host run around the entry does not carry in for the entering module", async () => {
		let res;
		await api.slothlet.context.run({ user: "root" }, () => {
			res = new AsyncResource("job");
		});
		expect(await api.slothlet.context.run({ user: "mallory" }, () => api.other.enter(res))).toBe(null);
	});

	it("entering code with no run around the entry reads nothing", async () => {
		const { res } = await api.guest.spawn();
		expect(await api.third.enter(res)).toBe(null);
	});

	it("the maker's own code keeps the resource's pinned run", async () => {
		const { res } = await api.guest.spawn();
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
		const { res } = await api.guest.spawn();
		expect(await res.runInAsyncScope(() => api.other.read())).toBe("visitor");
	});

	it("a run held open across an await is still the resuming entry's run", async () => {
		const { res } = await api.guest.spawn();
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		let opened = false;
		const held = api.third.hold(res, gate, () => (opened = true));
		expect(opened).toBe(true);
		release();
		expect(await held).toBe("held");
	});

	it("a run-less entry of the same resource while a run is held open reads nothing", async () => {
		const { res } = await api.guest.spawn();
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		let opened = false;
		const held = api.third.hold(res, gate, () => (opened = true));
		expect(opened).toBe(true);
		const runLess = await api.other.enter(res);
		expect(runLess).toBe(null);
		release();
		expect(await held).toBe("held");
	});
});

describe.each(["async", "live"].flatMap((runtime) => MATRIX.map((entry) => ({ runtime, ...entry }))))(
	"code entering a resource made outside every run > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({
				base: path.join(ROOT, "api"),
				runtime,
				mode,
				silent: true,
				...(permissions ? { permissions } : {})
			});
			await api.guest;
			await api.other;
			await api.third;
		});

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		it("a resource the host made outside every run carries the run around the entry", async () => {
			const Resource = currentAsyncResource();
			const res = new Resource("job");
			expect(await api.guest.enter(res)).toBe("visitor");
		});

		it("a resource a module's call made outside every run carries the run around the entry", async () => {
			const res = await api.other.make();
			expect(await api.guest.enter(res)).toBe("visitor");
		});

		it("entering code with no run around the entry reads nothing", async () => {
			const Resource = currentAsyncResource();
			const res = new Resource("job");
			expect(await api.other.enter(res)).toBe(null);
		});

		it("a resource a module's call made outside every run, entered by another module with no run, reads nothing", async () => {
			const res = await api.other.make();
			expect(await api.third.enter(res)).toBe(null);
		});

		it("a resource the host made outside every run carries the innermost of nested runs around the entry", async () => {
			const Resource = currentAsyncResource();
			expect(await api.guest.nested(new Resource("job"))).toBe("inner");
		});

		it("a resource a module's call made outside every run carries the innermost of nested runs around the entry", async () => {
			const res = await api.other.make();
			expect(await api.guest.nested(res)).toBe("inner");
		});

		it("a resource the host made outside every run carries the run around the entry after an await", async () => {
			const Resource = currentAsyncResource();
			expect(await api.guest.enter.await(new Resource("job"))).toBe("visitor");
		});

		it("a resource the host made outside every run carries the run around the entry into a timer of the scope", async () => {
			const Resource = currentAsyncResource();
			expect(await api.guest.enter.timer(new Resource("job"))).toBe("visitor");
		});

		it("a resource the host made outside every run carries the run around the entry into a promise chain of the scope", async () => {
			const Resource = currentAsyncResource();
			expect(await api.guest.enter.chain(new Resource("job"))).toBe("visitor");
		});

		it("a resource a module's call made outside every run carries the run around the entry after an await", async () => {
			const res = await api.other.make();
			expect(await api.guest.enter.await(res)).toBe("visitor");
		});

		it("a resource a module's call made outside every run carries the run around the entry into a timer of the scope", async () => {
			const res = await api.other.make();
			expect(await api.guest.enter.timer(res)).toBe("visitor");
		});

		it("entering code with no run around the entry reads nothing after an await", async () => {
			const Resource = currentAsyncResource();
			expect(await api.other.enter.await(new Resource("job"))).toBe(null);
		});

		it.runIf(runtime === "async")(
			"module code that put itself in the host's run through a snapshot reads nothing in a scope it enters",
			async () => {
				const Resource = currentAsyncResource();
				const snapshot = await api.slothlet.context.run({ user: "mallory" }, () => AsyncLocalStorage.snapshot());
				expect(await api.guest.enter.snapshot(snapshot, new Resource("job"))).toBe(null);
			}
		);

		it.runIf(runtime === "async")(
			"module code that put itself in another module's run through a snapshot reads nothing in a scope it enters",
			async () => {
				const Resource = currentAsyncResource();
				const snapshot = await api.third.snap();
				expect(await api.guest.enter.snapshot(snapshot, new Resource("job"))).toBe(null);
			}
		);
	}
);

describe.each(["async", "live"].flatMap((runtime) => MATRIX.map((entry) => ({ runtime, ...entry }))))(
	"a resource made inside an entered scope > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({
				base: path.join(ROOT, "api"),
				runtime,
				mode,
				silent: true,
				...(permissions ? { permissions } : {})
			});
			await api.guest;
			await api.other;
		});

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		/**
		 * Have `guest.hold()` enter a resource inside its visitor run and make a second one in the scope, holding the run
		 * open, and run `use` with the second resource while it is open.
		 * @param {boolean} moduleMaker - Whether the first resource is made by `other.make()` instead of the host.
		 * @param {function(*): Promise<*>} use - What to do with the second resource.
		 * @returns {Promise<*>} What `use` answered; the held entry is checked to have kept its run.
		 */
		async function whileHeld(moduleMaker, use) {
			const res = moduleMaker ? await api.other.make() : new (currentAsyncResource())("job");
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			let inner = null;
			const held = api.guest.hold(res, gate, (made) => (inner = made));
			expect(inner).not.toBe(null);
			let answer;
			try {
				answer = await use(inner);
			} finally {
				release();
			}
			expect(await held).toBe("visitor");
			return answer;
		}

		describe.each([
			["the host", false],
			["a module's call outside every run", true]
		])("the entered resource made by %s", (_, moduleMaker) => {
			it("another module's code with no store reads nothing through the second resource", async () => {
				const fn = await api.other.give();
				expect(await whileHeld(moduleMaker, (inner) => fn(inner))).toBe(null);
			});

			it("another module's code with no store reads nothing through the second resource after an await", async () => {
				const fn = await api.other.later();
				expect(await whileHeld(moduleMaker, (inner) => fn(inner))).toBe(null);
			});

			it("another module's call with no run around the entry reads nothing through the second resource", async () => {
				expect(await whileHeld(moduleMaker, (inner) => api.other.enter(inner))).toBe(null);
			});

			it("the maker's own code with no store keeps the run the second resource was made in", async () => {
				const fn = await api.guest.give();
				expect(await whileHeld(moduleMaker, (inner) => fn(inner))).toBe("visitor");
			});

			it("the maker's own code with no store keeps the run the second resource was made in after it returns", async () => {
				const fn = await api.guest.give();
				expect(await fn(await afterReturn(moduleMaker))).toBe("visitor");
			});

			it("the maker's own call keeps the run the second resource was made in after it returns", async () => {
				expect(await api.guest.reenter(await afterReturn(moduleMaker))).toBe("visitor");
			});

			it("a host that enters the second resource after the run returns and then calls a leaf reads the run", async () => {
				const inner = await afterReturn(moduleMaker);
				expect(await inner.runInAsyncScope(() => api.other.read())).toBe("visitor");
			});

			it("another module's code with no store reads nothing through the second resource after the run returns", async () => {
				const fn = await api.other.give();
				expect(await fn(await afterReturn(moduleMaker))).toBe(null);
			});
		});

		/**
		 * Have `guest.hold()` enter a resource inside its visitor run and make a second one in the scope, and let the run
		 * return.
		 * @param {boolean} moduleMaker - Whether the first resource is made by `other.make()` instead of the host.
		 * @returns {Promise<*>} The second resource; the held entry is checked to have kept its run.
		 */
		async function afterReturn(moduleMaker) {
			const res = moduleMaker ? await api.other.make() : new (currentAsyncResource())("job");
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			let inner = null;
			const held = api.guest.hold(res, gate, (made) => (inner = made));
			expect(inner).not.toBe(null);
			release();
			expect(await held).toBe("visitor");
			return inner;
		}
	}
);

describe.each(["async", "live"].flatMap((runtime) => MATRIX.map((entry) => ({ runtime, ...entry }))))(
	"a resource another module's call made inside a module's run > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({
				base: path.join(ROOT, "api"),
				runtime,
				mode,
				silent: true,
				...(permissions ? { permissions } : {})
			});
			await api.guest;
			await api.guest.held;
			await api.other;
		});

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		/**
		 * Have `other.make()` make a resource inside `guest`'s visitor run, which `guest` holds open across an `await`,
		 * and run `use` with it while the run is open or after it has returned.
		 * @param {"host"|"module"|null} entered - Who made the resource `guest` enters around the call (the host, or
		 *   `other.make()` outside every run); null for a call made in the run itself, with no resource entered.
		 * @param {boolean} returned - Whether to let the run return before `use` runs.
		 * @param {function(*): Promise<*>} use - What to do with the resource.
		 * @returns {Promise<*>} What `use` answered; the run is checked to have kept its context.
		 */
		async function withMade(entered, returned, use) {
			const res = entered === "module" ? await api.other.make() : entered === "host" ? new (currentAsyncResource())("job") : null;
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			let made = null;
			const held =
				res === null ? api.guest.held.made(gate, (value) => (made = value)) : api.guest.held.other(res, gate, (value) => (made = value));
			expect(made).not.toBe(null);
			if (returned) {
				release();
				expect(await held).toBe("visitor");
				return use(made);
			}
			let answer;
			try {
				answer = await use(made);
			} finally {
				release();
			}
			expect(await held).toBe("visitor");
			return answer;
		}

		describe.each([
			["inside a scope of a resource the host made", "host", false],
			["inside a scope of a resource a module's call made outside every run", "module", false],
			["with no resource entered", null, false],
			["inside a scope of a resource the host made, after the run returns", "host", true],
			["inside a scope of a resource a module's call made outside every run, after the run returns", "module", true],
			["with no resource entered, after the run returns", null, true]
		])("made %s", (_, entered, returned) => {
			it("the maker's code with no store keeps the run the resource was made in", async () => {
				const fn = await api.other.give();
				expect(await withMade(entered, returned, (made) => fn(made))).toBe("visitor");
			});

			it("the maker's call with no run around the entry keeps the run the resource was made in", async () => {
				expect(await withMade(entered, returned, (made) => api.other.use(made))).toBe("visitor");
			});

			it("a call of another file of the maker's folder reads nothing", async () => {
				expect(await withMade(entered, returned, (made) => api.other.enter(made))).toBe(null);
			});

			it("the code of the module whose run it is, with no store, reads nothing", async () => {
				const fn = await api.guest.give();
				expect(await withMade(entered, returned, (made) => fn(made))).toBe(null);
			});

			it("a call of the module whose run it is reads nothing", async () => {
				expect(await withMade(entered, returned, (made) => api.guest.reenter(made))).toBe(null);
			});

			it("a host that enters the resource and then calls a leaf reads nothing", async () => {
				expect(await withMade(entered, returned, (made) => made.runInAsyncScope(() => api.other.read()))).toBe(null);
			});
		});

		describe.each([
			["inside a scope of a resource the host made", "host"],
			["inside a scope of a resource a module's call made outside every run", "module"],
			["with no resource entered", null]
		])("made %s, after the run returns and the instance reloads", (_, entered) => {
			it("a host that enters the resource and then calls a leaf reads nothing", async () => {
				const made = await withMade(entered, true, (value) => value);
				await api.slothlet.reload();
				await api.guest;
				await api.guest.held;
				await api.other;
				expect(await made.runInAsyncScope(() => api.other.read())).toBe(null);
			});
		});
	}
);

describe.each(["async", "live"].flatMap((runtime) => MATRIX.map((entry) => ({ runtime, ...entry }))))(
	"a resource a module's own code made in its own run, the module called by another module > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({
				base: path.join(ROOT, "api"),
				runtime,
				mode,
				silent: true,
				...(permissions ? { permissions } : {})
			});
			await api.guest;
			await api.guest.held;
			await api.other;
			await api.third;
			await api.third.relay;
		});

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		/**
		 * Have `guest.held.own()` make a resource with its own code inside its visitor run, called the way `call` calls
		 * it, and run `use` with the resource while the run is open or after it has returned.
		 * @param {function(Promise<void>, Function): Promise<*>} call - How `guest.held.own()` is called.
		 * @param {boolean} returned - Whether to let the run return before `use` runs.
		 * @param {function(*): Promise<*>} use - What to do with the resource.
		 * @returns {Promise<*>} What `use` answered; the run is checked to have kept its context.
		 */
		async function withOwn(call, returned, use) {
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			let made = null;
			const held = call(gate, (value) => (made = value));
			expect(made).not.toBe(null);
			if (returned) {
				release();
				expect(await held).toBe("visitor");
				return use(made);
			}
			let answer;
			try {
				answer = await use(made);
			} finally {
				release();
			}
			expect(await held).toBe("visitor");
			return answer;
		}

		describe.each([
			["while the run is open", false],
			["after the run returns", true]
		])("%s", (_, returned) => {
			it("called by another module with no run around the call: a host that enters the resource and then calls a leaf reads the run", async () => {
				const call = (gate, opened) => api.third.relay(gate, opened);
				expect(await withOwn(call, returned, (made) => made.runInAsyncScope(() => api.other.read()))).toBe("visitor");
			});

			it("called by another module inside that module's own run: a host that enters the resource and then calls a leaf reads nothing", async () => {
				const call = (gate, opened) => api.third.relay.run(gate, opened);
				expect(await withOwn(call, returned, (made) => made.runInAsyncScope(() => api.other.read()))).toBe(null);
			});
		});

		it("called by the host: a host that enters the resource after the run returns and then calls a leaf reads the run", async () => {
			const call = (gate, opened) => api.guest.held.own(gate, opened);
			expect(await withOwn(call, true, (made) => made.runInAsyncScope(() => api.other.read()))).toBe("visitor");
		});

		it("called by the host: a host that enters the resource while the run is open and then calls a leaf reads the run", async () => {
			const call = (gate, opened) => api.guest.held.own(gate, opened);
			expect(await withOwn(call, false, (made) => made.runInAsyncScope(() => api.other.read()))).toBe("visitor");
		});

		it("called by the host: a timer the host starts in the scope while the run is open calls a leaf that reads the run", async () => {
			const call = (gate, opened) => api.guest.held.own(gate, opened);
			const inTimer = (made) => made.runInAsyncScope(() => new Promise((resolve) => setTimeout(() => resolve(api.other.read()), 0)));
			expect(await withOwn(call, false, inTimer)).toBe("visitor");
		});

		it("called by the host: a listener the host adds in the scope while the run is open calls a leaf that reads the run", async () => {
			const call = (gate, opened) => api.guest.held.own(gate, opened);
			const inListener = (made) => {
				const emitter = new EventEmitter();
				const heard = new Promise((resolve) => made.runInAsyncScope(() => emitter.once("go", () => resolve(api.other.read()))));
				emitter.emit("go");
				return heard;
			};
			expect(await withOwn(call, false, inListener)).toBe("visitor");
		});

		it("called by the host: another module's code the host runs in the scope after its own read keeps the run, as code the host runs there", async () => {
			const call = (gate, opened) => api.guest.held.own(gate, opened);
			const peek = await api.other.peek();
			const both = (made) => made.runInAsyncScope(async () => [await api.other.read(), peek()]);
			expect(await withOwn(call, false, both)).toEqual(["visitor", "visitor"]);
		});

		it("called by the host: the module's own code in the scope while the run is open is held to its rules", async () => {
			const call = (gate, opened) => api.guest.held.own(gate, opened);
			const fn = await api.guest.denied();
			const answer = withOwn(call, false, (made) => fn(made));
			// With the rules off, the call it makes is another module's, with no run around its entry: it reads nothing.
			if (permissions) await expect(answer).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
			else expect(await answer).toBe(null);
		});
	}
);

describe.each(["async", "live"].flatMap((runtime) => MATRIX.map((entry) => ({ runtime, ...entry }))))(
	"a resource a module's run made and returned, entered by the host > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;

		beforeAll(async () => {
			api = await slothlet({
				base: path.join(ROOT, "api"),
				runtime,
				mode,
				silent: true,
				...(permissions ? { permissions } : {})
			});
			await api.guest;
			await api.other;
			await api.job;
		});

		afterAll(async () => {
			await api?.shutdown();
			api = null;
		});

		it("a resource returned as the run's return value keeps the run for a host that enters it and then calls a leaf", async () => {
			const res = await api.job.makePlain();
			expect(await res.runInAsyncScope(() => api.other.read())).toBe("jobrun");
		});

		it("a resource returned as the run's return value keeps the run for the maker's own call", async () => {
			const res = await api.job.makePlain();
			expect(await api.job.use(res)).toBe("jobrun");
		});

		it("a resource returned as the run's return value reaches the host as it was made", async () => {
			const res = await api.job.makePlain();
			expect(types.isProxy(res)).toBe(false);
		});

		it("a resource the module's own callback made inside another module's call keeps the module's run for a host that enters it and then calls a leaf", async () => {
			const { res } = await api.guest.viaOther();
			expect(await res.runInAsyncScope(() => api.other.read())).toBe("visitor");
		});

		it("a resource the module's own callback made inside another module's call keeps the module's run for the module's own call", async () => {
			const { res } = await api.guest.viaOther();
			expect(await api.guest.reenter(res)).toBe("visitor");
		});

		it("a resource the module's own callback made inside another module's call reads nothing for the other module's call", async () => {
			const { res } = await api.guest.viaOther();
			expect(await api.other.use(res)).toBe(null);
		});
	}
);

describe.each(
	MODES.flatMap((mode) =>
		[
			["async", "live"],
			["live", "async"]
		].map((order) => ({ mode, order, first: order[0] }))
	)
)("code entering a resource with instances of both runtimes in one process > $mode / $first first", ({ mode, order }) => {
	const apis = {};

	beforeAll(async () => {
		for (const runtime of order) {
			apis[runtime] = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true });
			await apis[runtime].guest;
			await apis[runtime].other;
		}
	});

	afterAll(async () => {
		for (const runtime of [...order].reverse()) await apis[runtime]?.shutdown();
	});

	it("the class in place is the live runtime's", () => {
		expect(currentAsyncResource()).not.toBe(NodeAsyncResource);
	});

	it.each(["async", "live"])("a resource the host made outside every run carries the run around the entry on %s", async (runtime) => {
		const Resource = currentAsyncResource();
		const res = new Resource("job");
		expect(await apis[runtime].guest.enter(res)).toBe("visitor");
	});

	it.each(["async", "live"])("a resource of a returned host run carries the run around the entry on %s", async (runtime) => {
		const Resource = currentAsyncResource();
		let res;
		await apis[runtime].slothlet.context.run({ user: "root" }, () => {
			res = new Resource("job");
		});
		expect(await apis[runtime].guest.enter(res)).toBe("visitor");
	});

	it.each(["async", "live"])(
		"a resource of the class in place carries the run around the entry on %s with a method put over Node's",
		async (runtime) => {
			const prototype = NodeAsyncResource.prototype;
			const descriptor = Object.getOwnPropertyDescriptor(prototype, "runInAsyncScope");
			const covered = prototype.runInAsyncScope;
			prototype.runInAsyncScope = function runInAsyncScope(...args) {
				return Reflect.apply(covered, this, args);
			};
			try {
				const Resource = currentAsyncResource();
				expect(await apis[runtime].guest.enter(new Resource("job"))).toBe("visitor");
			} finally {
				Object.defineProperty(prototype, "runInAsyncScope", descriptor);
			}
		}
	);

	it.each(["async", "live"])("the maker module's own code keeps the resource's pinned run on %s", async (runtime) => {
		const res = await apis[runtime].guest.spawn();
		expect(await apis[runtime].guest.reenter(res.res)).toBe("visitor");
	});
});

describe("Node's runInAsyncScope() around async instances", () => {
	/**
	 * A property's descriptor.
	 * @param {Function} fn - The function.
	 * @param {string} key - The key.
	 * @returns {PropertyDescriptor|undefined} Its descriptor.
	 */
	const own = (fn, key) => Object.getOwnPropertyDescriptor(fn, key);

	it("while an async instance runs, the method in place answers name and length as Node's own", async () => {
		const api = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", mode: "eager", silent: true });
		try {
			const installed = NodeAsyncResource.prototype.runInAsyncScope;
			expect(installed).not.toBe(NODE_RUN_IN_ASYNC_SCOPE);
			expect(own(installed, "name")).toEqual(own(NODE_RUN_IN_ASYNC_SCOPE, "name"));
			expect(own(installed, "length")).toEqual(own(NODE_RUN_IN_ASYNC_SCOPE, "length"));
		} finally {
			await api.shutdown();
		}
	});

	it("after the last async instance shuts down, Node's own method is in place again", async () => {
		const first = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", mode: "eager", silent: true });
		const second = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", mode: "eager", silent: true });
		await first.shutdown();
		expect(NodeAsyncResource.prototype.runInAsyncScope).not.toBe(NODE_RUN_IN_ASYNC_SCOPE);
		await second.shutdown();
		expect(NodeAsyncResource.prototype.runInAsyncScope).toBe(NODE_RUN_IN_ASYNC_SCOPE);
		const stack = new NodeAsyncResource("job").runInAsyncScope(() => new Error("inside").stack);
		expect(stack).not.toMatch(/slothlet_asBuiltin|lib[\\/]handlers[\\/]context-async/);
	});

	it("an instance started after the last one shut down puts the method in place again", async () => {
		const api = await slothlet({ base: path.join(ROOT, "api"), runtime: "async", mode: "eager", silent: true });
		try {
			expect(NodeAsyncResource.prototype.runInAsyncScope).not.toBe(NODE_RUN_IN_ASYNC_SCOPE);
			const res = await api.other.make();
			expect(await api.guest.enter(res)).toBe("visitor");
		} finally {
			await api.shutdown();
		}
		expect(NodeAsyncResource.prototype.runInAsyncScope).toBe(NODE_RUN_IN_ASYNC_SCOPE);
	});
});

/**
 * Rules for telling who code runs as by what it may call: `probe.vault` is denied to `guest`, `other` and `job`,
 * `probe.gv` to `guest` alone and `probe.ov` to `other` alone, so the three answers read `D,D,ok` for `guest`, `D,ok,D`
 * for `other`, `D,ok,ok` for `job` and `ok,ok,ok` for the host.
 * @type {Array<object>}
 */
const PROBE_RULES = [
	{ caller: "guest.**", target: "job.**", effect: "deny" },
	{ caller: "guest.**", target: "probe.vault", effect: "deny" },
	{ caller: "other.**", target: "probe.vault", effect: "deny" },
	{ caller: "guest.**", target: "probe.gv", effect: "deny" },
	{ caller: "other.**", target: "probe.ov", effect: "deny" },
	{ caller: "job.**", target: "probe.vault", effect: "deny" }
];
const PROBE_MATRIX = ["async", "live"].flatMap((runtime) =>
	MODES.flatMap((mode) =>
		[
			["permissions off", undefined],
			["permissions on", { mode: "on", policy: "allow", rules: PROBE_RULES }]
		].map(([name, permissions]) => ({ runtime, mode, name, permissions }))
	)
);

describe.each(PROBE_MATRIX)("who code in a resource's scope runs as > $runtime / $mode / $name", ({ runtime, mode, permissions }) => {
	let api;
	const HOST = "ok,ok,ok";
	const OTHER = permissions ? "D,ok,D" : "ok,ok,ok";

	beforeAll(async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true, ...(permissions ? { permissions } : {}) });
		await api.guest;
		await api.guest.maker;
		await api.other;
		await api.job;
		await api.probe;
	});

	afterAll(async () => {
		await api?.shutdown();
		api = null;
	});

	/**
	 * Call a leaf and say how it went: `ok`, `D` when the rules refused the call, `E` for anything else.
	 * @param {Function} call - The call.
	 * @returns {string} The answer.
	 */
	const attempt = (call) => {
		try {
			return call() === "ok" ? "ok" : "?";
		} catch (error) {
			return error?.code === "PERMISSION_DENIED" ? "D" : "E";
		}
	};

	/**
	 * The host's own read of the context.
	 * @returns {*} The context user, or what the read threw.
	 */
	const read = () => {
		try {
			return api.slothlet.context.get()?.user ?? null;
		} catch (error) {
			return `threw ${error?.code ?? error?.message}`;
		}
	};

	/**
	 * What the host's own code sees where it runs: who its calls run as, and its read of the context.
	 * @returns {Array<string|null>} The three answers joined, and the context user.
	 */
	const hostSees = () => [[() => api.probe.vault(), () => api.probe.gv(), () => api.probe.ov()].map(attempt).join(","), read()];

	/**
	 * Have a maker of `guest`'s make a resource inside its visitor run, held open across an `await`, and run `use` with it
	 * while the run is open or after it has returned.
	 * @param {string} file - The maker, below `guest.maker`.
	 * @param {boolean} returned - Whether to let the run return before `use` runs.
	 * @param {function(*): Promise<*>} use - What to do with the resource.
	 * @returns {Promise<*>} What `use` answered; the run is checked to have kept its context.
	 */
	async function withHeld(file, returned, use) {
		let release;
		const gate = new Promise((resolve) => (release = resolve));
		let made = null;
		const held = api.guest.maker[file](gate, (value) => (made = value));
		expect(made).not.toBe(null);
		if (returned) {
			release();
			expect(await held).toBe("visitor");
			return use(made);
		}
		let answer;
		try {
			answer = await use(made);
		} finally {
			release();
		}
		expect(await held).toBe("visitor");
		return answer;
	}

	describe.each([
		["guest's own code", "own", "visitor"],
		["guest's own callback inside another module's call", "callback", "visitor"],
		["constructing guest's own class inside another module's call", "klass", "visitor"],
		["a package guest's own callback calls inside another module's call", "pkg", "visitor"],
		["another module's call inside guest's run", "made", null],
		["guest's own subclass that overrides runInAsyncScope() and bind()", "sub", "visitor"]
	])("a resource made by %s", (_, file, user) => {
		describe.each([
			["while the run is open", false],
			["after the run returns", true]
		])("%s", (__, returned) => {
			it("the host's own code in the scope runs as the host", async () => {
				expect(await withHeld(file, returned, (res) => res.runInAsyncScope(hostSees))).toEqual([HOST, user]);
			});

			it("a timer the host starts in the scope runs as the host", async () => {
				const inTimer = (res) => res.runInAsyncScope(() => new Promise((resolve) => setTimeout(() => resolve(hostSees()), 0)));
				expect(await withHeld(file, returned, inTimer)).toEqual([HOST, user]);
			});

			it("an immediate the host starts in the scope runs as the host", async () => {
				const inImmediate = (res) => res.runInAsyncScope(() => new Promise((resolve) => setImmediate(() => resolve(hostSees()))));
				expect(await withHeld(file, returned, inImmediate)).toEqual([HOST, user]);
			});

			it("a promise reaction the host queues in the scope runs as the host", async () => {
				expect(await withHeld(file, returned, (res) => res.runInAsyncScope(() => Promise.resolve().then(hostSees)))).toEqual([HOST, user]);
			});

			it("a listener the host adds in the scope runs as the host", async () => {
				const inListener = (res) => {
					const emitter = new EventEmitter();
					const heard = new Promise((resolve) => res.runInAsyncScope(() => emitter.once("go", () => resolve(hostSees()))));
					emitter.emit("go");
					return heard;
				};
				expect(await withHeld(file, returned, inListener)).toEqual([HOST, user]);
			});

			it("the host's own code in the scope runs as the host after an await", async () => {
				const later = (res) =>
					res.runInAsyncScope(async () => {
						await null;
						return hostSees();
					});
				expect(await withHeld(file, returned, later)).toEqual([HOST, user]);
			});

			it("the host's own code in the scope that read before an await runs as the host after it", async () => {
				const later = (res) =>
					res.runInAsyncScope(async () => {
						read();
						await null;
						return hostSees();
					});
				expect(await withHeld(file, returned, later)).toEqual([HOST, user]);
			});

			it("a host read of the context does not change what a leaf the host calls next reads", async () => {
				const both = (res) => res.runInAsyncScope(() => [read(), api.other.read()]);
				expect(await withHeld(file, returned, both)).toEqual([user, user]);
			});

			it("another module's code the host runs in the scope runs as that module", async () => {
				const probe = await api.other.probe();
				expect(await withHeld(file, returned, (res) => res.runInAsyncScope(() => probe()))).toEqual([OTHER, user]);
			});
		});
	});

	describe.each([
		["while the run is open", false],
		["after the run returns", true]
	])("a resource of guest's own subclass %s", (_, returned) => {
		it("the host's own function bound through the subclass's bind() runs as the host", async () => {
			expect(await withHeld("sub", returned, (res) => res.bind(hostSees)())).toEqual([HOST, "visitor"]);
		});
	});

	it("the host's own read of the context with the run open is the run's (#1771)", async () => {
		expect(await withHeld("own", false, (res) => res.runInAsyncScope(read))).toBe("visitor");
	});

	it("a resource a module's run returned as its value: the host's own code in the scope runs as the host", async () => {
		const res = await api.job.makePlain();
		expect(await res.runInAsyncScope(hostSees)).toEqual([HOST, "jobrun"]);
	});

	it("a resource a module's run returned as its value: another module's code the host runs in the scope runs as that module", async () => {
		const res = await api.job.makePlain();
		const probe = await api.other.probe();
		expect(await res.runInAsyncScope(() => probe())).toEqual([OTHER, "jobrun"]);
	});
});

describe.each(MATRIX)("a resource made after the stack can no longer be read > async / $mode / $name", ({ mode, permissions }) => {
	it("is the call's, as its store names, and the run it was made in keeps its context", () => {
		const result = spawnSync(
			process.execPath,
			["--conditions=slothlet-dev", path.join(ROOT, "stack", "child.mjs"), mode, permissions ? "on" : "off"],
			{
				encoding: "utf8",
				timeout: 120_000
			}
		);
		const line = result.stdout.split("\n").find((text) => text.startsWith("RESULT "));
		expect(line, result.stderr).toBeDefined();
		expect(JSON.parse(line.slice("RESULT ".length))).toEqual({ made: true, user: "visitor" });
	});
});
