/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-held-code-cjs-collected.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Held code is told the same once the collector has taken what the reloads replaced.
 *
 * @description
 * Closures of two functions of one file (returned, and stored by the module) are held across three reloads, with the
 * collector run after each, so the nodes of the generation that made them are gone. A rule denying one of the two
 * refuses its closures and lets the other's answer: in the root folder, in a mounted folder, and in each of two
 * instances of one folder.
 * @module tests/vitests/suites/core/reload-held-code-cjs-collected
 */

import path from "node:path";
import v8 from "node:v8";
import vm from "node:vm";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-held-code-cjs-collected");

v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc");

/**
 * Run the collector until what nothing holds is gone.
 * @returns {Promise<void>} Resolves when done.
 */
async function collect() {
	for (let index = 0; index < 4; index++) {
		await new Promise((resolve) => setImmediate(resolve));
		gc();
	}
}

/**
 * A fixture module of functions `a` and `b`, each handing out a closure and storing another.
 * @param {string} ext - `cjs` or `mjs`.
 * @param {number} version - Written on the first line, so no position of the rest moves with it.
 * @returns {string} The text.
 */
function moduleText(ext, version) {
	const head =
		ext === "mjs"
			? `import { self } from "@cldmv/slothlet/runtime"; // v${version}\n`
			: `const { self } = require("@cldmv/slothlet/runtime"); // v${version}\n`;
	const exported = (name) =>
		(ext === "mjs" ? `export function ${name}() {\n` : `exports.${name} = function ${name}() {\n`) +
		`\tglobalThis.__heldCollected.${name} = () => self.calls.copyOf();\n` +
		"\treturn { f: () => self.calls.copyOf() };\n" +
		(ext === "mjs" ? "}\n" : "};\n");
	return head + exported("a") + exported("b");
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

let fixtures = 0;

/**
 * Hold both functions' closures, reload three times with a collection after each, and call them.
 * @param {object} cell - What to run.
 * @param {string} cell.ext - `cjs` or `mjs`.
 * @param {string} cell.deny - The function denied `calls`, `a` or `b`.
 * @param {string} [cell.mode="eager"] - `eager` or `lazy`.
 * @param {string} [cell.runtime="async"] - `async` or `live`.
 * @param {string} [cell.attribution="precise"] - `precise` or `fast`.
 * @param {string} [cell.reload="full"] - `full`, `path` (by api path) or `id` (by module ID, mounted only).
 * @param {boolean} [cell.mount=false] - Put the file in a folder added at `ext` instead of the base folder.
 * @param {number} [cell.instances=1] - Instances of the one folder; the first is reloaded.
 * @returns {Promise<Array<object>>} What each instance's closures answered.
 */
async function held({
	ext,
	deny,
	mode = "eager",
	runtime = "async",
	attribution = "precise",
	reload = "full",
	mount = false,
	instances = 1
}) {
	const dir = path.join(ROOT, `c${fixtures++}`);
	const base = path.join(dir, "base");
	const folder = mount ? path.join(dir, "mounted") : base;
	mkdirSync(path.join(base, "calls"), { recursive: true });
	mkdirSync(folder, { recursive: true });
	writeFileSync(path.join(base, "calls", "calls.mjs"), "export function copyOf() {\n\treturn 1;\n}\n");
	const file = path.join(folder, `m.${ext}`);
	writeFileSync(file, moduleText(ext, 0));
	const prefix = mount ? "ext.m" : "m";
	const apis = [];
	try {
		for (let index = 0; index < instances; index++) {
			const api = await slothlet({
				base,
				runtime,
				mode,
				silent: true,
				permissions: {
					mode: "on",
					policy: "allow",
					caller: { attribution },
					rules: [{ caller: `${prefix}.${deny}`, target: "calls.**", effect: "deny" }]
				}
			});
			apis.push(api);
			if (mount) await api.slothlet.api.add("ext", folder, { id: "x" });
		}
		const closures = [];
		for (const api of apis) {
			globalThis.__heldCollected = {};
			const own = {};
			for (const name of ["a", "b"]) {
				const made = await (mount ? api.ext.m : api.m)[name]();
				own[name] = { returned: made.f, stored: globalThis.__heldCollected[name] };
			}
			closures.push(own);
		}
		for (let version = 1; version <= 3; version++) {
			writeFileSync(file, moduleText(ext, version));
			if (reload === "full") await apis[0].slothlet.reload();
			else if (reload === "path") await apis[0].slothlet.api.reload(mount ? "ext" : "m");
			else await apis[0].slothlet.api.reload("x");
			await collect();
		}
		const answers = [];
		for (const own of closures) {
			const answer = {};
			for (const name of ["a", "b"])
				for (const shape of ["returned", "stored"]) answer[`${name}.${shape}`] = await attempt(own[name][shape]);
			answers.push(answer);
		}
		return answers;
	} finally {
		for (const api of apis) await api.slothlet.shutdown();
	}
}

/**
 * The answers of one instance under a rule denying one function.
 * @param {string} deny - `a` or `b`.
 * @returns {object} The answers.
 */
function expected(deny) {
	const answer = {};
	for (const name of ["a", "b"])
		for (const shape of ["returned", "stored"]) answer[`${name}.${shape}`] = name === deny ? "PERMISSION_DENIED" : 1;
	return answer;
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(ROOT, { recursive: true });
});
afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis.__heldCollected;
});

describe.each([["cjs"], ["mjs"]])("closures a %s file handed out, held across reloads with a collection after each", (ext) => {
	describe.each([["a"], ["b"]])("a rule denying m.%s", (deny) => {
		describe.each([["eager"], ["lazy"]])("%s mode", (mode) => {
			describe.each([["async"], ["live"]])("%s runtime", (runtime) => {
				it.each([["precise"], ["fast"]])("answer by the function that made them, attribution %s", async (attribution) => {
					expect(await held({ ext, deny, mode, runtime, attribution })).toEqual([expected(deny)]);
				});
			});
		});
		it.each([["full"], ["path"], ["id"]])("answer by the function that made them in a mounted folder, reload %s", async (reload) => {
			expect(await held({ ext, deny, reload, mount: true })).toEqual([expected(deny)]);
		});
		it.each([["full"], ["path"]])("answer by the function that made them in each of two instances, reload %s", async (reload) => {
			expect(await held({ ext, deny, reload, instances: 2 })).toEqual([expected(deny), expected(deny)]);
		});
	});
});
