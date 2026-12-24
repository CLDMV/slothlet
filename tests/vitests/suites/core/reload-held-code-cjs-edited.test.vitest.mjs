/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-held-code-cjs-edited.test.vitest.mjs
 *	@Date: 2026-12-23T06:30:14-08:00 (1798036214)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T07:23:23-08:00 (1798039403)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code a CommonJS file handed out before the file was edited and reloaded is still told by the text it ran.
 *
 * @description
 * Two functions of one file are held, the file is rewritten with them swapped, and the instance reloads. The held code's
 * frames are positions in the text it ran, so a rule denying the first function still refuses the first function's
 * closure and lets the second's answer, whichever order the file has now, whether or not the closures ran before the
 * reload, in both runtimes, both modes and both caller attributions.
 * @module tests/vitests/suites/core/reload-held-code-cjs-edited
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-held-code-cjs-edited");
const STAMP = Symbol.for("slothlet.test.reload-held-code-cjs-edited.stamp");

/**
 * One exported function of the fixture file: it hands out a closure reading `calls.copyOf` through `self`.
 * @param {string} name - The export's name.
 * @returns {string} The text.
 */
function exported(name) {
	return `exports.${name} = function ${name}() {\n\treturn () => self.calls.copyOf();\n};\n`;
}

/**
 * Run a closure and give what it answered, or the code it threw.
 * @param {function(): *} fn - The closure.
 * @returns {Promise<*>} The answer or the error code.
 */
async function attempt(fn) {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error);
	}
}

describe("code a CommonJS file handed out, held across an edit of the file and a reload", () => {
	beforeAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(ROOT, { recursive: true });
	});
	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		delete globalThis[STAMP];
	});

	describe.each([["live"], ["async"]])("%s runtime", (runtime) => {
		describe.each([["eager"], ["lazy"]])("%s mode", (mode) => {
			describe.each([["precise"], ["fast"]])("attribution %s", (attribution) => {
				describe.each([["a"], ["b"]])("a rule denying m.%s", (denied) => {
					it.each([
						["not called before the reload", false],
						["called before the reload", true]
					])("the closure of the denied function is refused and the other answers, %s", async (_title, warm) => {
						const name = `${runtime}-${mode}-${attribution}-${denied}-${warm ? "warm" : "cold"}`;
						const base = path.join(ROOT, name);
						mkdirSync(path.join(base, "calls"), { recursive: true });
						mkdirSync(path.join(base, "m"), { recursive: true });
						writeFileSync(
							path.join(base, "calls", "calls.mjs"),
							`export function copyOf() {\n\treturn globalThis[Symbol.for("${STAMP.description}")];\n}\n`
						);
						const head = 'const { self } = require("@cldmv/slothlet/runtime");\n';
						const file = path.join(base, "m", "m.cjs");
						writeFileSync(file, head + exported("a") + exported("b"));
						globalThis[STAMP] = 1;
						const api = await slothlet({
							base,
							runtime,
							mode,
							silent: true,
							permissions: { mode: "on", caller: { attribution }, rules: [{ caller: `m.${denied}`, target: "calls.**", effect: "deny" }] }
						});
						try {
							await api.calls.copyOf();
							const held = { a: await api.m.a(), b: await api.m.b() };
							if (warm) {
								await attempt(held.a);
								await attempt(held.b);
							}
							writeFileSync(file, head + exported("b") + exported("a"));
							globalThis[STAMP] = 2;
							await api.slothlet.reload();
							await api.calls.copyOf();
							await attempt(() => api.m.a());
							const answers = { a: await attempt(held.a), b: await attempt(held.b) };
							const other = denied === "a" ? "b" : "a";
							expect(answers).toEqual({ [denied]: "PERMISSION_DENIED", [other]: 2 });
						} finally {
							await api.slothlet.shutdown();
						}
					});
				});
			});
		});
	});
});
