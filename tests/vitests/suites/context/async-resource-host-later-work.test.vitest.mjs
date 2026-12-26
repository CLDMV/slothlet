/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-resource-host-later-work.test.vitest.mjs
 *	@Date: 2026-12-20T09:30:00-08:00 (1797787800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:18:19-08:00 (1797794299)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Later work of a host function a module's code started, and a module's own resource that carries a host
 * function, run as far as that module may on the async and live runtimes (#1524).
 *
 * @description
 * Who code runs as is read off three leaves the rules deny some callers (`probe.vault` to `guest` and `other`,
 * `probe.gv` to `guest`, `probe.ov` to `other`): `guest` reads `D,D,ok`, the host `ok,ok,ok`, and `other` `D,ok,D`. With
 * permissions off every answer is `ok,ok,ok`.
 *
 * - A host listener `guest`'s code fires runs as far as `guest` may in its own work, and in what that work hands Node
 *   (`setTimeout()`, `Promise.then()`) or runs after an `await`; the listener was added while a call was in flight or
 *   with none, and fired straight away, from a timer of `guest`'s, or by the host itself (which runs as the host).
 * - A host function `guest`'s own `AsyncResource` binds, of any type string (`"Microtask"`, `"Timeout"`, `"PROMISE"`
 *   included), runs as far as `guest` may when a timer runs it or the host fires the listener it was added as.
 * - A host function `other` hands `guest`, which calls it from a file-level helper of its own, runs as far as `guest`
 *   may, never as `other`.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { AsyncResource } from "node:async_hooks";
import { EventEmitter } from "node:events";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-resource-host-later-work");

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
	write("api/guest/host.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		"/**",
		" * Hold a call in flight until `gate` resolves.",
		" * @param {Promise<void>} gate - The promise the host resolves.",
		" * @returns {Promise<null>} Null once it resolved.",
		" */",
		"export async function hold(gate) {",
		"\tawait gate;",
		"\treturn null;",
		"}",
		"/**",
		' * Fire the host\'s "fire" event straight away, or from a timer running `emit.bind()`.',
		" * @param {object} emitter - The host's emitter.",
		" * @param {boolean} later - Whether to fire it from a timer.",
		" * @returns {null} Nothing.",
		" */",
		"export function fire(emitter, later) {",
		'\tif (later) setTimeout(emitter.emit.bind(emitter, "fire"));',
		'\telse emitter.emit("fire");',
		"\treturn null;",
		"}",
		"/**",
		" * Make a resource of the module's own with a type string, enter it once, and hand a host function to a timer through",
		" * its `bind()`.",
		" * @param {string} type - The resource's type string.",
		" * @param {Function} fn - The host function.",
		" * @returns {null} Nothing.",
		" */",
		"export function timer(type, fn) {",
		"\tconst resource = new AsyncResource(type);",
		"\tresource.runInAsyncScope(() => {});",
		"\tsetTimeout(resource.bind(fn));",
		"\treturn null;",
		"}",
		"/**",
		" * Add a host function to the host's emitter as a listener bound to a resource of the module's own.",
		" * @param {object} emitter - The host's emitter.",
		" * @param {Function} fn - The host function.",
		" * @param {string} type - The resource's type string.",
		" * @param {boolean} subclass - Whether the resource is of a subclass of the module's own overriding `runInAsyncScope()`.",
		" * @returns {null} Nothing.",
		" */",
		"export function listen(emitter, fn, type, subclass) {",
		"\tconst resource = subclass",
		"\t\t? new (class Job extends AsyncResource {",
		"\t\t\t\trunInAsyncScope(call, thisArg, ...args) {",
		"\t\t\t\t\treturn super.runInAsyncScope(call, thisArg, ...args);",
		"\t\t\t\t}",
		"\t\t\t})(type)",
		"\t\t: new AsyncResource(type);",
		'\temitter.on("fire", resource.bind(fn));',
		"\treturn null;",
		"}"
	]);
	write("api/guest/pair.mjs", [
		"/**",
		" * A helper that is not exported, called by both exports.",
		" * @param {Function} fn - The host function.",
		" * @returns {*} What it answered.",
		" */",
		"function help(fn) {",
		"\treturn fn();",
		"}",
		"/**",
		" * Call a function through the file's helper.",
		" * @param {Function} fn - The function.",
		" * @returns {*} What it answered.",
		" */",
		"export function first(fn) {",
		"\treturn help(fn);",
		"}",
		"/**",
		" * Call a function through the file's helper, a second export.",
		" * @param {Function} fn - The function.",
		" * @returns {*} What it answered.",
		" */",
		"export function second(fn) {",
		"\treturn help(fn);",
		"}"
	]);
	write("api/other/other.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"/**",
		" * Call a leaf of `guest`'s through the api, inside a resource's scope when there is one.",
		" * @param {*} res - The resource, or null.",
		" * @param {Function} fn - The function handed on.",
		" * @returns {*} What it answered.",
		" */",
		"export function via(res, fn) {",
		"\tconst call = () => self.guest.pair.first(fn);",
		"\treturn res ? res.runInAsyncScope(call) : call();",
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

describe.each(MATRIX)("later work of a host function a module started > $runtime / $mode / $name", ({ runtime, mode, permissions }) => {
	let api;
	const HOST = "ok,ok,ok";
	const GUEST = permissions ? "D,D,ok" : "ok,ok,ok";

	beforeAll(async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true, ...(permissions ? { permissions } : {}) });
		await api.guest;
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
	 * A promise of the answer a row's work settles, and the function that settles it.
	 * @returns {{answer: Promise<string>, settle: function(string): void}} The pair.
	 */
	const answerOf = () => {
		let settle;
		const answer = new Promise((resolve) => (settle = resolve));
		return { answer, settle };
	};

	describe.each([
		["a call in flight", true],
		["no call in flight", false]
	])("a host listener added with %s", (_, inFlight) => {
		/**
		 * Run `use` with the host's listener registered, while a call of `guest`'s is held open or with none.
		 * @param {function(): void} work - What the listener does when it runs (`done` is called from it).
		 * @param {function(EventEmitter): Promise<*>} use - Fires the event.
		 * @returns {Promise<void>} Nothing.
		 */
		async function withListener(work, use) {
			const emitter = new EventEmitter();
			emitter.on("fire", work);
			let release;
			const held = inFlight ? api.guest.host.hold(new Promise((resolve) => (release = resolve))) : null;
			try {
				await use(emitter);
			} finally {
				release?.();
				await held;
			}
		}

		describe.each([
			["its own work", (settle) => () => settle(hostProbe())],
			[
				"its work after an await",
				(settle) => async () => {
					await null;
					settle(hostProbe());
				}
			],
			["a timer it hands Node", (settle) => () => setTimeout(() => settle(hostProbe()))],
			["a promise reaction it hands Node", (settle) => () => void Promise.resolve().then(() => settle(hostProbe()))]
		])("%s", (_, make) => {
			it.each([
				["straight away", false],
				["from a timer of guest's running emit.bind()", true]
			])("fired by guest's code %s runs as far as guest may", async (_, later) => {
				const { answer, settle } = answerOf();
				await withListener(make(settle), async (emitter) => {
					api.guest.host.fire(emitter, later);
					expect(await answer).toBe(GUEST);
				});
			});

			it("fired by the host itself runs as the host", async () => {
				const { answer, settle } = answerOf();
				await withListener(make(settle), async (emitter) => {
					emitter.emit("fire");
					expect(await answer).toBe(HOST);
				});
			});
		});
	});

	describe.each(["job", "Microtask", "Timeout", "PROMISE", "TickObject", "Immediate"])("guest's own resource of type %s", (type) => {
		it("a host function it binds for a timer runs as far as guest may", async () => {
			const { answer, settle } = answerOf();
			api.guest.host.timer(type, () => settle(hostProbe()));
			expect(await answer).toBe(GUEST);
		});

		for (const [shape, subclass] of [
			["a plain resource", false],
			["a subclass overriding runInAsyncScope()", true]
		]) {
			it(`a host function it binds as a listener the host fires runs as far as guest may (${shape})`, async () => {
				const emitter = new EventEmitter();
				const { answer, settle } = answerOf();
				api.guest.host.listen(emitter, () => settle(hostProbe()), type, subclass);
				emitter.emit("fire");
				expect(await answer).toBe(GUEST);
			});
		}
	});

	describe.each([
		["with no resource", false],
		["in a resource's scope", true]
	])("other calling a guest leaf through the api %s", (_, scoped) => {
		it("a host function handed on to a file-level helper of guest's runs as far as guest may, never as other", async () => {
			const answer = api.other.via(scoped ? new AsyncResource("host") : null, hostProbe);
			expect(permissions ? ["D,D,ok", "D,D,D"] : ["ok,ok,ok"]).toContain(answer);
		});
	});
});
