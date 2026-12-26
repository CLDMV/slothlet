/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-scope-entry-marks.test.vitest.mjs
 *	@Date: 2026-12-20T11:29:56-08:00 (1797794996)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:29:56-08:00 (1797794996)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code that runs because a module entered a resource's scope was started by that module, and a promise the
 * host makes in a scope it entered itself is the host's with no stack read (#1524).
 *
 * @description
 * `guest` enters resources the host made. What it hands on a host function from there (a promise reaction, a function
 * after an `await`, a timer) runs as far as `guest` may (`D,D,ok` on the leaves the rules deny some callers). A scope the
 * host's own function enters inside one `guest` entered is `guest`'s too. A scope entered by a function that throws leaves
 * nothing behind: host work in a scope the host enters next is the host's. Promises the host makes in a scope the host
 * entered read no stack.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { AsyncResource } from "node:async_hooks";
import slothlet from "@cldmv/slothlet";
import { stackReadCount } from "#helpers/stack-read";

const ROOT = path.join(process.cwd(), "tmp", "async-scope-entry-marks");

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
	write("api/guest/scope.mjs", [
		"/**",
		" * Enter a resource the host made and hand a host function on from there.",
		" * @param {object} resource - The host's resource.",
		' * @param {"promise"|"await"|"timer"} how - How the function is handed on.',
		" * @param {Function} fn - The host function.",
		" * @returns {null} Nothing.",
		" */",
		"export function enter(resource, how, fn) {",
		"\tresource.runInAsyncScope(() => {",
		'\t\tif (how === "promise") Promise.resolve().then(fn);',
		'\t\telse if (how === "await") (async () => { await null; fn(); })();',
		"\t\telse setTimeout(fn);",
		"\t});",
		"\treturn null;",
		"}",
		"/**",
		" * Enter a resource the host made and run a host function in it, which enters a scope of its own.",
		" * @param {object} resource - The host's resource.",
		" * @param {Function} fn - The host function.",
		" * @returns {null} Nothing.",
		" */",
		"export function through(resource, fn) {",
		"\tresource.runInAsyncScope(fn);",
		"\treturn null;",
		"}",
		"/**",
		" * Enter a resource the host made with a function that throws, and carry on.",
		" * @param {object} resource - The host's resource.",
		" * @returns {null} Nothing.",
		" */",
		"export function thrown(resource) {",
		"\ttry {",
		"\t\tresource.runInAsyncScope(() => {",
		'\t\t\tthrow new Error("thrown");',
		"\t\t});",
		"\t} catch {",
		"\t\t// Carried on.",
		"\t}",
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

describe.each(MATRIX)("a scope a module entered > $runtime / $mode", ({ runtime, mode, permissions }) => {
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

	it.each(["promise", "await", "timer"])(
		"guest enters a host scope and hands a host function on by a %s: it runs as far as guest may",
		async (how) => {
			const answer = await new Promise((resolve) => api.guest.scope.enter(new AsyncResource("host"), how, () => resolve(hostProbe())));
			expect(answer).toBe("D,D,ok");
		}
	);

	it("a scope the host's function enters inside one guest entered is guest's too", async () => {
		const answer = await new Promise((resolve) =>
			api.guest.scope.through(new AsyncResource("outer"), () => {
				new AsyncResource("inner").runInAsyncScope(() => {
					Promise.resolve().then(() => resolve(hostProbe()));
				});
			})
		);
		expect(answer).toBe("D,D,ok");
	});

	it("host work in a scope the host enters after one guest entered with a function that threw is the host's", async () => {
		api.guest.scope.thrown(new AsyncResource("host"));
		const answer = await new Promise((resolve) =>
			new AsyncResource("host").runInAsyncScope(() => Promise.resolve().then(() => resolve(hostProbe())))
		);
		expect(answer).toBe("ok,ok,ok");
		const timer = await new Promise((resolve) => new AsyncResource("host").runInAsyncScope(() => setTimeout(() => resolve(hostProbe()))));
		expect(timer).toBe("ok,ok,ok");
	});

	if (runtime === "async")
		it("promises the host makes in a scope the host entered read no stack", () => {
			const scope = new AsyncResource("host");
			const before = stackReadCount();
			scope.runInAsyncScope(() => {
				for (let index = 0; index < 20; index++) Promise.resolve();
			});
			expect(stackReadCount() - before).toBe(0);
		});
});
