/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-held-code-cjs-many-released.test.vitest.mjs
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
 * @fileoverview Code a CommonJS file handed out still answers after more than a thousand of its scripts were released.
 *
 * @description
 * An instance of many small CommonJS files holds one function, then reloads twice. Each reload releases every script
 * the instance's scope loaded, so well over a thousand are released by the second; the held function is told by the
 * copy it ran in all the same, and answers on the rebuilt instance with the permission system on or off.
 * @module tests/vitests/suites/core/reload-held-code-cjs-many-released
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-held-code-cjs-many-released");
const STAMP = Symbol.for("slothlet.test.reload-held-code-cjs-many-released.stamp");
const FILES = 600;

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

describe("code held while more than a thousand CommonJS scripts are released", () => {
	beforeAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.join(ROOT, "calls"), { recursive: true });
		mkdirSync(path.join(ROOT, "f"), { recursive: true });
		writeFileSync(
			path.join(ROOT, "calls", "calls.mjs"),
			`export function copyOf() {\n\treturn globalThis[Symbol.for("${STAMP.description}")];\n}\n`
		);
		for (let index = 0; index < FILES; index++) {
			writeFileSync(
				path.join(ROOT, "f", `c${index}.cjs`),
				'const { self } = require("@cldmv/slothlet/runtime");\nexports.make = function make() {\n\treturn async () => self.calls.copyOf();\n};\n'
			);
		}
	});
	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		delete globalThis[STAMP];
	});

	describe.each([["live"], ["async"]])("%s runtime", (runtime) => {
		it.each([["on"], ["off"]])("a function of the first file answers after two reloads, permissions %s", async (permissions) => {
			globalThis[STAMP] = 1;
			const api = await slothlet({ base: ROOT, runtime, mode: "eager", silent: true, permissions });
			try {
				const held = await api.f.c0.make();
				const answers = [await attempt(held)];
				for (const stamp of [2, 3]) {
					globalThis[STAMP] = stamp;
					await api.slothlet.reload();
					answers.push(await attempt(held));
				}
				expect(answers).toEqual([1, 2, 3]);
			} finally {
				await api.slothlet.shutdown();
			}
		});
	});
});
