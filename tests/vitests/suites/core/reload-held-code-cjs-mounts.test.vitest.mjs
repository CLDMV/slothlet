/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-held-code-cjs-mounts.test.vitest.mjs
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
 * @fileoverview Code of CommonJS files mounted and loaded more than once is told by the mount and the instance it ran in.
 *
 * @description
 * One CommonJS folder mounted many times answers on every mount, held code included; one file mounted twice is held to
 * the rules of the mount a closure came from; two instances over one folder, with a helper file's closure, each answer
 * with their own copy and their own rules.
 * @module tests/vitests/suites/core/reload-held-code-cjs-mounts
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-held-code-cjs-mounts");
const STAMP = Symbol.for("slothlet.test.reload-held-code-cjs-mounts.stamp");
const HEAD = 'const { self } = require("@cldmv/slothlet/runtime");\n';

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

/**
 * Write a file, with its folders.
 * @param {string} rel - The path under the fixture root.
 * @param {string} text - The text.
 * @returns {void}
 */
function put(rel, text) {
	mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true });
	writeFileSync(path.join(ROOT, rel), text);
}

describe("held code of CommonJS files loaded more than once", () => {
	beforeAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		const calls = `const stamp = globalThis[Symbol.for("${STAMP.description}")];\nexport function copyOf() {\n\treturn stamp;\n}\n`;
		put("calls/calls/calls.mjs", calls);
		put(
			"mounted/leaf.cjs",
			HEAD +
				"exports.make = function make() {\n\treturn async () => self.calls.copyOf();\n};\n" +
				"exports.direct = async function direct() {\n\treturn self.calls.copyOf();\n};\n" +
				"exports.after = async function after() {\n\tawait new Promise((resolve) => setTimeout(resolve, 5));\n\treturn self.calls.copyOf();\n};\n"
		);
		put("twins/calls/calls.mjs", calls);
		put(
			"twins/c/c.cjs",
			HEAD +
				'const h = require("../../lib/h.cjs");\nexports.make = function make() {\n\treturn async () => self.calls.copyOf();\n};\nexports.viaHelper = function viaHelper() {\n\treturn h.make();\n};\n'
		);
		put("lib/h.cjs", HEAD + "exports.make = function make() {\n\treturn async () => self.calls.copyOf();\n};\n");
	});
	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		delete globalThis[STAMP];
	});

	describe.each([["live"], ["async"]])("%s runtime", (runtime) => {
		describe.each([["eager"], ["lazy"]])("%s mode", (mode) => {
			it.each([[2], [16], [17], [20]])("one folder mounted %i times answers on every mount, held code included", async (count) => {
				globalThis[STAMP] = 1;
				const api = await slothlet({ base: path.join(ROOT, "calls"), runtime, mode, silent: true, permissions: "on" });
				try {
					const held = [];
					for (let index = 0; index < count; index++) {
						await api.slothlet.api.add(`m${index}`, path.join(ROOT, "mounted"));
						held.push(await api[`m${index}`].leaf.make());
					}
					const answers = { held: [], direct: [], after: [] };
					for (let index = 0; index < count; index++) {
						answers.held.push(await attempt(held[index]));
						answers.direct.push(await attempt(() => api[`m${index}`].leaf.direct()));
						answers.after.push(await attempt(() => api[`m${index}`].leaf.after()));
					}
					const all = new Array(count).fill(1);
					expect(answers).toEqual({ held: all, direct: all, after: all });
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it("one file mounted twice is held to the rules of the mount a closure came from", async () => {
				globalThis[STAMP] = 1;
				const api = await slothlet({
					base: path.join(ROOT, "calls"),
					runtime,
					mode,
					silent: true,
					permissions: { mode: "on", rules: [{ caller: "two.**", target: "calls.**", effect: "deny" }] }
				});
				try {
					for (const name of ["one", "two"]) await api.slothlet.api.add(name, path.join(ROOT, "mounted"));
					const held = { one: await api.one.leaf.make(), two: await api.two.leaf.make() };
					expect({ one: await attempt(held.one), two: await attempt(held.two) }).toEqual({ one: 1, two: "PERMISSION_DENIED" });
					globalThis[STAMP] = 2;
					await api.slothlet.reload();
					expect({ one: await attempt(held.one), two: await attempt(held.two) }).toEqual({ one: 2, two: "PERMISSION_DENIED" });
				} finally {
					await api.slothlet.shutdown();
				}
			});

			describe.each([
				["off", ["off", "off"], "A"],
				[
					"on, a deny in the first instance",
					[{ mode: "on", rules: [{ caller: "c.**", target: "calls.**", effect: "deny" }] }, "on"],
					"PERMISSION_DENIED"
				]
			])("two instances over one folder, permissions %s", (_title, permissions, firstAnswer) => {
				it("a closure of the file and of its helper answers with its own instance's copy and rules", async () => {
					const boot = async (stamp, own) => {
						globalThis[STAMP] = stamp;
						const api = await slothlet({ base: path.join(ROOT, "twins"), runtime, mode, silent: true, permissions: own });
						await api.calls.copyOf();
						return api;
					};
					const first = await boot("A", permissions[0]);
					const second = await boot("B", permissions[1]);
					try {
						const own = [await first.c.make(), await second.c.make()];
						const helper = [await first.c.viaHelper(), await second.c.viaHelper()];
						const answers = (list) => Promise.all(list.map((fn) => attempt(fn)));
						expect(await answers(own)).toEqual([firstAnswer, "B"]);
						expect(await answers(helper)).toEqual([firstAnswer, "B"]);
					} finally {
						await second.slothlet.shutdown();
						await first.slothlet.shutdown();
					}
				});
			});
		});
	});
});
