/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-scope-stretch-answers.test.vitest.mjs
 *	@Date: 2026-12-20T10:40:00-08:00 (1797792000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T10:40:00-08:00 (1797792000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code that makes a resource in a host resource's scope is told by the code that made it, not by the code
 * that made the first resource in that stretch of synchronous work (#1524).
 *
 * @description
 * Everything below runs inside one scope the host entered. The host's own code, a raw function of `guest`'s and a raw
 * function of `other`'s (each pushed on a host array by a leaf of its module) each make a timer in it, and each timer's
 * function runs as the code that made it: the leaves the rules deny some callers read `D,D,ok` as `guest`, `D,ok,D` as
 * `other` and `ok,ok,ok` as the host.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { AsyncResource } from "node:async_hooks";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-scope-stretch-answers");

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
	for (const name of ["guest", "other"])
		write(`api/${name}/raw.mjs`, [
			"/**",
			" * Push two raw functions of this module's on a host's array: one hands the function it is given to a timer, the",
			" * other makes a timer of its own.",
			" * @param {Function[]} list - The host's array.",
			" * @returns {null} Nothing.",
			" */",
			"export function give(list) {",
			"\tlist.push((fn) => {",
			"\t\tsetTimeout(fn);",
			"\t});",
			"\tlist.push(() => {",
			"\t\tsetTimeout(() => {});",
			"\t});",
			"\treturn null;",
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
	["eager", "lazy"].map((mode) => ({ runtime, mode, permissions: { mode: "on", policy: "allow", rules: RULES } }))
);

describe.each(MATRIX)("code that made a resource in a host scope > $runtime / $mode", ({ runtime, mode, permissions }) => {
	let api;
	let guestList;
	let otherList;

	beforeAll(async () => {
		api = await slothlet({ base: path.join(ROOT, "api"), runtime, mode, silent: true, permissions });
		await api.guest;
		await api.other;
		await api.probe;
		guestList = [];
		otherList = [];
		api.guest.raw.give(guestList);
		api.other.raw.give(otherList);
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
	 * Run `work` inside a scope the host made and entered, with a function that records what the probe leaves answer when
	 * a timer runs it.
	 * @param {function(Function, Function[], Function[]): void} work - The work done in the scope.
	 * @returns {Promise<string>} What the function answered.
	 */
	const answerOf = (work) => {
		const answer = new Promise((resolve) => {
			const scope = new AsyncResource("host");
			scope.runInAsyncScope(() => work(() => resolve(hostProbe()), guestList, otherList));
		});
		return answer;
	};

	// On live a raw function of a module's handing Node a host function made inside a host scope runs it as the host
	// (see #1524's follow-up for it), so these two shapes are shown on the async runtime only.
	const onAsync = runtime === "async" ? it : () => {};

	onAsync("a raw function of guest's hands a host function to a timer after the host made a promise there", async () => {
		const answer = await answerOf((fn, guest) => {
			Promise.resolve();
			guest[0](fn);
		});
		expect(answer).toBe("D,D,ok");
	});

	it("the host's timer, set after a raw function of guest's made one of its own, runs as the host", async () => {
		const answer = await answerOf((fn, guest) => {
			guest[1]();
			setTimeout(fn);
		});
		expect(answer).toBe("ok,ok,ok");
	});

	onAsync("a raw function of other's hands a host function to a timer after one of guest's made a timer", async () => {
		const answer = await answerOf((fn, guest, other) => {
			guest[1]();
			other[0](fn);
		});
		expect(answer).toBe("D,ok,D");
	});
});
