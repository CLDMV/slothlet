/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-microtask-resource-maker.test.vitest.mjs
 *	@Date: 2026-12-20T10:46:34-08:00 (1797792394)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T10:46:35-08:00 (1797792395)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A resource a module makes with the type string `"Microtask"` is the module's, wherever it makes it, and
 * only the one Node makes for a `queueMicrotask()` callback is Node's (#1524).
 *
 * @description
 * `guest` makes a resource of that type of its own, enters it once and hands a host function to a timer through its
 * `bind()`: straight away, after an `await`, and in a `queueMicrotask()` or `process.nextTick()` callback. The host
 * function runs as far as `guest` may (`D,D,ok` on the leaves the rules deny some callers), on the async and the live
 * runtime. Host work in a host `queueMicrotask()` callback runs as the host.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-microtask-resource-maker");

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
	write("api/guest/micro.mjs", [
		'import { AsyncResource } from "node:async_hooks";',
		"/**",
		' * Make a resource of the type `"Microtask"`, enter it once, and hand a function to a timer through its `bind()`.',
		" * @param {Function} fn - The function.",
		" * @returns {null} Nothing.",
		" */",
		"function work(fn) {",
		'\tconst resource = new AsyncResource("Microtask");',
		"\tresource.runInAsyncScope(() => {});",
		"\tsetTimeout(resource.bind(fn));",
		"\treturn null;",
		"}",
		"/**",
		" * Do the work straight away, after an await, or in a `queueMicrotask()` or `process.nextTick()` callback.",
		' * @param {"now"|"await"|"microtask"|"tick"} how - Where the work is done.',
		" * @param {Function} fn - The function handed to the timer.",
		" * @returns {Promise<null>} Nothing, once the work is done.",
		" */",
		"export async function make(how, fn) {",
		'\tif (how === "now") return work(fn);',
		'\tif (how === "await") {',
		"\t\tawait null;",
		"\t\treturn work(fn);",
		"\t}",
		"\treturn new Promise((resolve) => {",
		"\t\tconst run = () => resolve(work(fn));",
		'\t\tif (how === "microtask") queueMicrotask(run);',
		"\t\telse process.nextTick(run);",
		"\t});",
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

describe.each(MATRIX)("a resource of the type Microtask > $runtime / $mode", ({ runtime, mode, permissions }) => {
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

	it.each(["now", "await", "microtask", "tick"])(
		"guest makes it %s and a host function bound to it runs as far as guest may",
		async (how) => {
			let settle;
			const answer = new Promise((resolve) => (settle = resolve));
			await api.guest.micro.make(how, () => settle(hostProbe()));
			expect(await answer).toBe("D,D,ok");
		}
	);

	it("host work in a host queueMicrotask() callback runs as the host", async () => {
		const answer = await new Promise((resolve) => queueMicrotask(() => setTimeout(() => resolve(hostProbe()))));
		expect(answer).toBe("ok,ok,ok");
	});
});
