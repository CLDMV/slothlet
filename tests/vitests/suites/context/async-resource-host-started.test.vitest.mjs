/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-resource-host-started.test.vitest.mjs
 *	@Date: 2026-12-20T02:35:09-08:00 (1797762909)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:43:35-08:00 (1797785015)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code runs as the host only where the host started it, in a resource's scope as outside it, on the async
 * and live runtimes (#1524).
 *
 * @description
 * The host's own code counts as the host's in whatever store it runs, and code runs as the host only when the host
 * started it. A function handed around runs only as far as both its definer and the caller running it are allowed:
 * module code the host calls runs as the module, and a host function a module's code starts (calls, hands a timer or a
 * promise, fires as a listener with its own `emit()`) runs as far as that module may. The answers do not depend on
 * being inside a resource's scope, nor on who made the resource.
 *
 * Who code runs as is read off three leaves the rules deny some callers (`probe.vault` to `guest` and `other`,
 * `probe.gv` to `guest`, `probe.ov` to `other`): `guest` reads `D,D,ok`, the host `ok,ok,ok`. With permissions off
 * every answer is `ok,ok,ok`.
 *
 * Each row runs with no resource; in `guest`'s own resource, its subclass resource (overriding `runInAsyncScope()` and
 * `bind()`), and a resource `other.make()` made in `guest`'s run, each while the run is open and after it returns; in a
 * resource the host made; and in a resource the host made while an unrelated run of `guest`'s is open.
 *
 * - `guest`'s functions the host calls through a host object (named `run`, `bind`, `runInAsyncScope`, also as own
 *   properties of an unrelated `AsyncResource`) run as `guest`.
 * - A host function `guest`'s code hands `setTimeout()`, `setImmediate()`, `queueMicrotask()` or a promise's `then()`,
 *   and a host listener `guest`'s code fires with `emit()` (straight away, or from a timer running `emit.bind()`), run as
 *   far as `guest` may.
 * - The host's own pre-made function the host hands a timer or a promise in the scope runs as the host.
 * - A resource or a snapshot host code makes while `guest`'s code called it, entered later by the host itself, runs the
 *   host's code as the host.
 * - A subclass override of `guest`'s, called by the host, that calls another host function it was handed (after
 *   `super.runInAsyncScope()`, before `super.bind()`) runs that function as the host: the host started the chain.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { AsyncLocalStorage, AsyncResource } from "node:async_hooks";
import { EventEmitter } from "node:events";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-resource-host-started");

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
	/**
	 * A maker of `guest`'s: makes a resource inside a visitor run with `body`, hands it to `opened`, then holds the run
	 * open across an `await` until the host resolves `gate`.
	 * @param {string} file - The file below `api/guest/maker/`.
	 * @param {string[]} body - Lines that set `res` inside the run (`extra` is the host function handed in).
	 * @returns {void}
	 */
	const maker = (file, body) =>
		write(`api/guest/maker/${file}.mjs`, [
			'import { AsyncResource } from "node:async_hooks";',
			'import { self, context } from "@cldmv/slothlet/runtime";',
			"/**",
			" * Make a resource inside the module's own run, hand it to `opened`, and hold the run open until `gate` resolves.",
			" * @param {Promise<void>} gate - The promise the host resolves to let the run resume.",
			" * @param {Function} opened - Called inside the run with the resource, before the `await`.",
			" * @param {Function} [extra] - A host function the resource's methods call.",
			" * @returns {Promise<*>} What the run read after the await.",
			" */",
			"export default function (gate, opened, extra) {",
			'\treturn self.slothlet.context.run({ user: "visitor" }, async () => {',
			"\t\tlet res;",
			...body.map((line) => `\t\t${line}`),
			"\t\topened(res);",
			"\t\tawait gate;",
			"\t\treturn context.user ?? null;",
			"\t});",
			"}"
		]);
	maker("own", ['res = new AsyncResource("job");']);
	maker("made", ["res = self.other.make();"]);
	maker("sub", [
		"res = new (class Job extends AsyncResource {",
		"\trunInAsyncScope(fn, thisArg, ...args) {",
		"\t\treturn super.runInAsyncScope(fn, thisArg, ...args);",
		"\t}",
		"\tbind(fn, thisArg) {",
		"\t\treturn super.bind(fn, thisArg);",
		"\t}",
		'})("job");'
	]);
	maker("relay", [
		"res = new (class Job extends AsyncResource {",
		"\trunInAsyncScope(fn, thisArg, ...args) {",
		"\t\tconst answer = super.runInAsyncScope(fn, thisArg, ...args);",
		"\t\textra();",
		"\t\treturn answer;",
		"\t}",
		"\tbind(fn, thisArg) {",
		"\t\textra();",
		"\t\treturn super.bind(fn, thisArg);",
		"\t}",
		'})("job");'
	]);
	write("api/other/other.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		"/**",
		" * Make a resource in the flow the call runs in.",
		" * @returns {AsyncResource} The resource.",
		" */",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}"
	]);
	write("api/guest/host.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Enter a resource's scope with `fn`, or call `fn` straight away when there is no resource.",
		" * @param {*} res - The resource, or null.",
		" * @param {Function} fn - The function.",
		" * @returns {*} What `fn` returned.",
		" */",
		"const enter = (res, fn) => (res ? res.runInAsyncScope(fn) : fn());",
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
		" * The module's own calls to the three probe leaves.",
		" * @returns {string} The three answers joined.",
		" */",
		'const own = () => [() => self.probe.vault(), () => self.probe.gv(), () => self.probe.ov()].map(attempt).join(",");',
		"/** @param {*} res - The resource. @param {Function} fn - A host function. @returns {*} Its answer. */",
		"export function direct(res, fn) {",
		"\treturn enter(res, () => fn());",
		"}",
		"/**",
		" * Put functions of the module's own on a host object, under names a resource's methods have.",
		" * @param {object} holder - The host's object.",
		" * @returns {null} Nothing.",
		" */",
		"export function place(holder) {",
		"\tholder.run = function run() {",
		"\t\treturn own();",
		"\t};",
		"\tholder.bind = function bind() {",
		"\t\treturn own();",
		"\t};",
		"\tholder.runInAsyncScope = function runInAsyncScope() {",
		"\t\treturn own();",
		"\t};",
		"\treturn null;",
		"}",
		"/**",
		" * Put functions of the module's own that call a host function on a host object, under names a resource's methods",
		" * have.",
		" * @param {object} holder - The host's object.",
		" * @param {Function} fn - The host function they call.",
		" * @returns {null} Nothing.",
		" */",
		"export function relay(holder, fn) {",
		"\tholder.run = function run() {",
		"\t\treturn fn();",
		"\t};",
		"\tholder.bind = function bind() {",
		"\t\treturn fn();",
		"\t};",
		"\tholder.runInAsyncScope = function runInAsyncScope() {",
		"\t\treturn fn();",
		"\t};",
		"\treturn null;",
		"}",
		"/**",
		" * Hand a host function to Node in a resource's scope.",
		" * @param {*} res - The resource, or null.",
		' * @param {string} kind - "timeout", "immediate", "microtask" or "then".',
		" * @param {Function} fn - The host function.",
		" * @returns {null} Nothing.",
		" */",
		"export function schedule(res, kind, fn) {",
		"\treturn enter(res, () => {",
		'\t\tif (kind === "timeout") setTimeout(fn);',
		'\t\telse if (kind === "immediate") setImmediate(fn);',
		'\t\telse if (kind === "microtask") queueMicrotask(fn);',
		"\t\telse Promise.resolve().then(fn);",
		"\t\treturn null;",
		"\t});",
		"}",
		"/**",
		" * Fire an event of the host's emitter in a resource's scope, straight away or from a timer running `emit.bind()`.",
		" * @param {*} res - The resource, or null.",
		" * @param {object} emitter - The host's emitter.",
		" * @param {boolean} later - Whether to fire it from a timer.",
		" * @returns {null} Nothing.",
		" */",
		"export function emit(res, emitter, later) {",
		"\treturn enter(res, () => {",
		'\t\tif (later) setTimeout(emitter.emit.bind(emitter, "fire"));',
		'\t\telse emitter.emit("fire");',
		"\t\treturn null;",
		"\t});",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULES = [
	{ caller: "guest.**", target: "probe.vault", effect: "deny" },
	{ caller: "other.**", target: "probe.vault", effect: "deny" },
	{ caller: "guest.**", target: "probe.gv", effect: "deny" },
	{ caller: "other.**", target: "probe.ov", effect: "deny" }
];
const MATRIX = ["async", "live"].flatMap((runtime) =>
	["eager", "lazy"].flatMap((mode) =>
		[
			["permissions off", undefined],
			["permissions on", { mode: "on", policy: "allow", rules: RULES }]
		].map(([name, permissions]) => ({ runtime, mode, name, permissions }))
	)
);

describe.each(MATRIX)(
	"code runs as the host only where the host started it > $runtime / $mode / $name",
	({ runtime, mode, permissions }) => {
		let api;
		const HOST = "ok,ok,ok";
		const GUEST = permissions ? "D,D,ok" : "ok,ok,ok";

		beforeAll(async () => {
			api = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true, ...(permissions ? { permissions } : {}) });
			await api.guest;
			await api.guest.maker;
			await api.other;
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
		 * The host's own calls to the three probe leaves.
		 * @returns {string} The three answers joined.
		 */
		const hostProbe = () => [() => api.probe.vault(), () => api.probe.gv(), () => api.probe.ov()].map(attempt).join(",");

		/**
		 * Where the answer of the host's pre-made job function goes (set per row).
		 * @type {function(string): void}
		 */
		let settle = () => {};

		/**
		 * A host function made once, before any row: it reads the probes and settles the row's answer.
		 * @returns {void}
		 */
		function hostJob() {
			settle(hostProbe());
		}

		/**
		 * A promise of the next answer `hostJob` settles.
		 * @returns {Promise<string>} The answer.
		 */
		const nextJob = () => new Promise((resolve) => (settle = resolve));

		/**
		 * Run `use` with a resource: none, one of `guest`'s makers made inside its visitor run (held open across an `await`,
		 * used while the run is open or after it has returned), or one the host made (optionally while an unrelated run of
		 * `guest`'s is open).
		 * @param {string|null} file - The maker below `guest.maker`, `"host"` for a host-made resource, or null for none.
		 * @param {boolean} returned - Whether to let the run return before `use` runs (for `"host"`: whether no run of
		 *   `guest`'s is open meanwhile).
		 * @param {function(*): Promise<*>} use - What to do with the resource.
		 * @param {Function} [extra] - A host function handed to the maker.
		 * @returns {Promise<*>} What `use` answered; the run is checked to have kept its context.
		 */
		async function withHeld(file, returned, use, extra) {
			if (file === null) return use(null);
			if (file === "host" && returned) return use(new AsyncResource("host"));
			let release;
			const gate = new Promise((resolve) => (release = resolve));
			let made = null;
			const held = api.guest.maker[file === "host" ? "own" : file](gate, (value) => (made = value), extra);
			expect(made).not.toBe(null);
			if (file === "host") made = new AsyncResource("host");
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

		/**
		 * Enter a resource's scope with `fn`, or call `fn` straight away when there is no resource.
		 * @param {*} res - The resource, or null.
		 * @param {Function} fn - The function.
		 * @returns {*} What `fn` returned.
		 */
		const enter = (res, fn) => (res ? res.runInAsyncScope(fn) : fn());

		describe.each([
			["with no resource", null, false],
			["in guest's own resource while its run is open", "own", false],
			["in guest's own resource after its run returns", "own", true],
			["in guest's own subclass resource while its run is open", "sub", false],
			["in guest's own subclass resource after its run returns", "sub", true],
			["in a resource another module's call made in guest's run while the run is open", "made", false],
			["in a resource another module's call made in guest's run after the run returns", "made", true],
			["in a resource the host made", "host", true],
			["in a resource the host made while a run of guest's is open", "host", false]
		])("%s", (_, file, returned) => {
			const via = (use) => withHeld(file, returned, use);

			it("a host function guest's code calls runs as far as guest may", async () => {
				expect(await via((res) => api.guest.host.direct(res, hostProbe))).toBe(GUEST);
			});

			it.each(["run", "bind", "runInAsyncScope"])(
				"guest's function %s the host calls through a host object runs as guest",
				async (name) => {
					const holder = {};
					await api.guest.host.place(holder);
					expect(await via((res) => enter(res, () => holder[name]()))).toBe(GUEST);
				}
			);

			it.each(["bind", "runInAsyncScope"])(
				"guest's function %s the host calls on an unrelated resource it was put on runs as guest",
				async (name) => {
					const holder = new AsyncResource("decoy");
					await api.guest.host.place(holder);
					expect(await via((res) => enter(res, () => holder[name]()))).toBe(GUEST);
				}
			);

			it.each(["run", "bind", "runInAsyncScope"])(
				"a host function guest's function %s calls, called by the host through a host object, runs as far as guest may",
				async (name) => {
					const holder = {};
					await api.guest.host.relay(holder, hostProbe);
					expect(await via((res) => enter(res, () => holder[name]()))).toBe(GUEST);
				}
			);

			it.each(["bind", "runInAsyncScope"])(
				"a host function guest's function %s calls, called by the host on an unrelated resource it was put on, runs as far as guest may",
				async (name) => {
					const holder = new AsyncResource("decoy");
					await api.guest.host.relay(holder, hostProbe);
					expect(await via((res) => enter(res, () => holder[name]()))).toBe(GUEST);
				}
			);

			it.each(["timeout", "immediate", "microtask", "then"])(
				"a host function guest's code hands Node (%s) runs as far as guest may",
				async (kind) => {
					expect(
						await via(async (res) => {
							const answer = nextJob();
							await api.guest.host.schedule(res, kind, hostJob);
							return answer;
						})
					).toBe(GUEST);
				}
			);

			it.each([
				["straight away", false],
				["from a timer running emit.bind()", true]
			])("a host listener guest's code fires %s runs as far as guest may", async (_, later) => {
				const emitter = new EventEmitter();
				emitter.on("fire", hostJob);
				expect(
					await via(async (res) => {
						const answer = nextJob();
						await api.guest.host.emit(res, emitter, later);
						return answer;
					})
				).toBe(GUEST);
			});

			it.each(["timeout", "immediate", "microtask", "then"])(
				"the host's own function the host hands Node (%s) in the scope runs as the host",
				async (kind) => {
					expect(
						await via((res) => {
							const answer = nextJob();
							enter(res, () => {
								if (kind === "timeout") setTimeout(hostJob);
								else if (kind === "immediate") setImmediate(hostJob);
								else if (kind === "microtask") queueMicrotask(hostJob);
								else Promise.resolve().then(hostJob);
							});
							return answer;
						})
					).toBe(HOST);
				}
			);

			it("a resource host code made while guest's code called it runs the host's code as the host when the host enters it", async () => {
				let kept = null;
				await via((res) =>
					api.guest.host.direct(res, () => {
						kept = new AsyncResource("kept");
						return null;
					})
				);
				expect(kept).not.toBe(null);
				expect(kept.runInAsyncScope(hostProbe)).toBe(HOST);
				await null;
				expect(kept.runInAsyncScope(hostProbe)).toBe(HOST);
			});

			it("a snapshot host code took while guest's code called it runs the host's code as the host when the host runs it", async () => {
				let kept = null;
				await via((res) =>
					api.guest.host.direct(res, () => {
						kept = AsyncLocalStorage.snapshot();
						return null;
					})
				);
				expect(kept).not.toBe(null);
				expect(kept(hostProbe)).toBe(HOST);
				await null;
				expect(kept(hostProbe)).toBe(HOST);
			});
		});

		describe.each([
			["while its run is open", false],
			["after its run returns", true]
		])("the host calling guest's subclass override that calls another host function %s", (_, returned) => {
			it("the host function the override's runInAsyncScope() calls after super's runs as the host", async () => {
				let seen = null;
				const extra = () => {
					seen = hostProbe();
				};
				await withHeld("relay", returned, (res) => res.runInAsyncScope(hostProbe), extra);
				expect(seen).toBe(HOST);
			});

			it("the host function the override's bind() calls before super's runs as the host", async () => {
				let seen = null;
				const extra = () => {
					seen = hostProbe();
				};
				await withHeld("relay", returned, (res) => res.bind(hostProbe)(), extra);
				expect(seen).toBe(HOST);
			});
		});
	}
);
