/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-second-step-starter.test.vitest.mjs
 *	@Date: 2026-12-20T11:09:23-08:00 (1797793763)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:09:23-08:00 (1797793763)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Work two steps down from a host function a module's code started keeps that module's limits on the async
 * and live runtimes (#1524).
 *
 * @description
 * A host function runs because `guest`'s code started it: it fired the host's listener, straight away or from a timer of
 * its own, or handed the function to a timer through a resource of its own. What that function does in a second step (a
 * timer in a timer, after one or two awaits, a promise reaction that sets a timer, a tick, a microtask or an immediate
 * that sets a timer) runs as far as `guest` may (`D,D,ok` on the leaves the rules deny some callers). When the host fires
 * the listener itself, every step is the host's (`ok,ok,ok`).
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-second-step-starter");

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
	write("api/guest/start.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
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
		" * Hand a host function to a timer through a resource of the module's own.",
		" * @param {Function} fn - The host function.",
		" * @returns {null} Nothing.",
		" */",
		"export function bound(fn) {",
		'\tconst resource = new AsyncResource("job");',
		"\tresource.runInAsyncScope(() => {});",
		"\tsetTimeout(resource.bind(fn));",
		"\treturn null;",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RULES = [
	{ caller: "guest.**", target: "probe.vault", effect: "deny" },
	{ caller: "guest.**", target: "probe.gv", effect: "deny" }
];
const MATRIX = ["async", "live"].flatMap((runtime) =>
	["eager", "lazy"].map((mode) => ({ runtime, mode, permissions: { mode: "on", policy: "allow", rules: RULES } }))
);

describe.each(MATRIX)("work two steps down > $runtime / $mode", ({ runtime, mode, permissions }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true, permissions });
		await api.guest;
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

	const WORKS = [
		["a timer in a timer", (settle) => () => setTimeout(() => setTimeout(() => settle(hostProbe())))],
		[
			"an await, then a timer",
			(settle) => async () => {
				await null;
				setTimeout(() => settle(hostProbe()));
			}
		],
		[
			"two awaits",
			(settle) => async () => {
				await null;
				await null;
				settle(hostProbe());
			}
		],
		["a promise reaction that sets a timer", (settle) => () => void Promise.resolve().then(() => setTimeout(() => settle(hostProbe())))],
		["a tick that sets a timer", (settle) => () => process.nextTick(() => setTimeout(() => settle(hostProbe())))],
		["a microtask that sets a timer", (settle) => () => queueMicrotask(() => setTimeout(() => settle(hostProbe())))],
		["an immediate that sets a timer", (settle) => () => setImmediate(() => setTimeout(() => settle(hostProbe())))]
	];
	const STARTERS = [
		["fires the listener straight away", (emitter) => api.guest.start.fire(emitter, false)],
		["fires the listener from a timer of its own", (emitter) => api.guest.start.fire(emitter, true)],
		["hands the function to a timer through a resource of its own", (emitter, work) => api.guest.start.bound(work)]
	];

	describe.each(WORKS)("%s", (_, make) => {
		it.each(STARTERS)("when guest %s it runs as far as guest may", async (_, start) => {
			let settle;
			const answer = new Promise((resolve) => (settle = resolve));
			const work = make(settle);
			const emitter = new EventEmitter();
			emitter.on("fire", work);
			start(emitter, work);
			expect(await answer).toBe("D,D,ok");
		});

		it("when the host fires the listener itself it runs as the host", async () => {
			let settle;
			const answer = new Promise((resolve) => (settle = resolve));
			const emitter = new EventEmitter();
			emitter.on("fire", make(settle));
			emitter.emit("fire");
			expect(await answer).toBe("ok,ok,ok");
		});
	});
});
