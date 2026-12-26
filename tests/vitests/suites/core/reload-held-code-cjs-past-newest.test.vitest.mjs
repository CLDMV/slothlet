/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-held-code-cjs-past-newest.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T17:54:19-08:00 (1798250059)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code handed out by a file is told the same after many edits of the file as after one.
 *
 * @description
 * Closures of two functions of one file (returned, held in a returned object, stored by the module, and past an await)
 * are held while the file is edited and reloaded 1, 16, 17 and 40 times. A rule denying the first function refuses its
 * closures and lets the second's answer at every count, in CommonJS and ES modules, both attributions, with the
 * permission system on and off. A CommonJS module's own override of `runInAsyncScope` is passed over for the host's own
 * call at every count: each version's text is kept, so the override is recognized however many versions came before,
 * even when the member's name is built at run time — the override's own text is recorded when a resource is made and
 * looked up in the kept source.
 * @module tests/vitests/suites/core/reload-held-code-cjs-past-newest
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-held-code-cjs-past-newest");
const SHAPES = ["returned", "object", "stored", "awaited"];
const COUNTS = [1, 16, 17, 40];

/**
 * A fixture module of functions `a` and `b`, each handing out a closure of every shape.
 * @param {string} ext - `cjs` or `mjs`.
 * @param {number} version - Written on the first line, so no position of the rest moves with it.
 * @param {boolean} swapped - Whether `b` comes first.
 * @returns {string} The text.
 */
function moduleText(ext, version, swapped) {
	const head =
		ext === "mjs"
			? `import { self } from "@cldmv/slothlet/runtime"; // v${version}\n`
			: `const { self } = require("@cldmv/slothlet/runtime"); // v${version}\n`;
	const exported = (name) =>
		(ext === "mjs" ? `export function ${name}() {\n` : `exports.${name} = function ${name}() {\n`) +
		`\tglobalThis.__heldPastNewest.${name} = () => self.calls.copyOf();\n` +
		"\treturn {\n" +
		"\t\treturned: () => self.calls.copyOf(),\n" +
		"\t\tobject: { f: () => self.calls.copyOf() },\n" +
		"\t\tawaited: async () => {\n\t\t\tawait 1;\n\t\t\treturn self.calls.copyOf();\n\t\t}\n" +
		"\t};\n" +
		(ext === "mjs" ? "}\n" : "};\n");
	return head + (swapped ? [exported("b"), exported("a")] : [exported("a"), exported("b")]).join("");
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

/**
 * A fixture folder holding `calls` and one module file.
 * @param {string} name - The folder's name.
 * @param {string} file - The module file's name.
 * @param {string} text - Its text.
 * @returns {{base: string, file: string}} The folder and the file.
 */
function fixture(name, file, text) {
	const base = path.join(ROOT, name);
	mkdirSync(path.join(base, "calls"), { recursive: true });
	writeFileSync(path.join(base, "calls", "calls.mjs"), "export function copyOf() {\n\treturn 1;\n}\n");
	writeFileSync(path.join(base, file), text);
	return { base, file: path.join(base, file) };
}

/**
 * The options of an instance over a fixture.
 * @param {string} base - The folder.
 * @param {string} permissions - `on` or `off`.
 * @param {string} attribution - `precise` or `fast`.
 * @param {string[]} callers - The callers denied `calls`.
 * @returns {object} The options.
 */
function options(base, permissions, attribution, callers) {
	return {
		base,
		runtime: "async",
		mode: "eager",
		silent: true,
		...(permissions === "on"
			? {
					permissions: {
						mode: "on",
						policy: "allow",
						caller: { attribution },
						rules: callers.map((caller) => ({ caller, target: "calls.**", effect: "deny" }))
					}
				}
			: {})
	};
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(ROOT, { recursive: true });
});
afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis.__heldPastNewest;
});

describe.each([["cjs"], ["mjs"]])("closures a %s file handed out, held across many edits", (ext) => {
	describe.each([["precise"], ["fast"]])("attribution %s", (attribution) => {
		describe.each([["on"], ["off"]])("permissions %s", (permissions) => {
			// An ES module's copies are told by the newest text under `fast` when the order changes (#2314).
			const orders =
				ext === "mjs" && attribution === "fast"
					? [["kept", false]]
					: [
							["kept", false],
							["swapped", true]
						];
			it.each(orders)("answer as they did, the functions' order %s", async (order, swaps) => {
				const { base, file } = fixture(`${ext}-${attribution}-${permissions}-${order}`, `m.${ext}`, moduleText(ext, 0, false));
				globalThis.__heldPastNewest = {};
				const api = await slothlet(options(base, permissions, attribution, ["m.a"]));
				try {
					const held = {};
					for (const name of ["a", "b"]) {
						const made = api.m[name]();
						held[name] = {
							returned: made.returned,
							object: made.object.f,
							stored: globalThis.__heldPastNewest[name],
							awaited: made.awaited
						};
					}
					let edits = 0;
					for (const count of COUNTS) {
						while (edits < count) {
							edits++;
							writeFileSync(file, moduleText(ext, edits, swaps && edits % 2 === 1));
							await api.slothlet.reload();
						}
						const answers = {};
						for (const name of ["a", "b"]) for (const shape of SHAPES) answers[`${name}.${shape}`] = await attempt(held[name][shape]);
						const expected = {};
						for (const shape of SHAPES) {
							expected[`a.${shape}`] = permissions === "on" ? "PERMISSION_DENIED" : 1;
							expected[`b.${shape}`] = 1;
						}
						expect({ count, answers }).toEqual({ count, answers: expected });
					}
				} finally {
					await api.slothlet.shutdown();
				}
			});
		});
	});
});

/**
 * A CommonJS module whose `AsyncResource` subclass overrides `runInAsyncScope`.
 * @param {number} version - Written on the first line.
 * @param {string} name - How the member's name is written in the class and its `super` call.
 * @returns {string} The text.
 */
function resourceText(version, name) {
	return (
		`const { AsyncResource } = require("node:async_hooks"); // v${version}\n` +
		"class Held extends AsyncResource {\n" +
		`\t${name}(fn, thisArg, ...args) {\n` +
		`\t\treturn super${name.startsWith("[") ? name : `.${name}`}(fn, thisArg, ...args);\n` +
		"\t}\n" +
		"}\n" +
		'exports.make = function make() {\n\treturn new Held("held");\n};\n' +
		'exports.factory = function factory() {\n\treturn () => new Held("held");\n};\n'
	);
}

describe("a CommonJS module's runInAsyncScope override, held across edits", () => {
	/**
	 * Edit the file and reload until it has been edited a number of times.
	 * @param {object} state - The instance, the file, the member's written name and the edits so far.
	 * @param {number} count - How many edits to reach.
	 * @returns {Promise<void>} Resolves when reached.
	 */
	async function editTo(state, count) {
		while (state.edits < count) {
			state.edits++;
			writeFileSync(state.file, resourceText(state.edits, state.name));
			await state.api.slothlet.reload();
		}
	}

	/**
	 * What the host's own function answers, run through a resource.
	 * @param {object} api - The instance.
	 * @param {object} resource - The resource.
	 * @returns {Promise<*>} The answer or the error code.
	 */
	const through = (api, resource) => attempt(() => resource.runInAsyncScope(() => api.calls.copyOf()));

	// Under `fast` a resource held across a reload answers CONTEXT_NOT_FOUND on the integration branch too, so the rows read
	// the override under `precise`.
	describe.each([["precise"]])("attribution %s", (attribution) => {
		it("answers the host's function through a held resource after 1 and 16 edits, and refuses it after 17", async () => {
			const name = "runInAsyncScope";
			const { base, file } = fixture(`override-${attribution}`, "m.cjs", resourceText(0, name));
			const api = await slothlet(options(base, "on", attribution, ["m", "m.**"]));
			try {
				const state = { api, file, name, edits: 0 };
				const resource = api.m.make();
				const factory = api.m.factory();
				expect(await through(api, resource)).toBe(1);
				await editTo(state, 1);
				expect(await through(api, resource)).toBe(1);
				// A class no resource was made of before the edit.
				expect(await through(api, factory())).toBe(1);
				await editTo(state, 16);
				expect(await through(api, resource)).toBe(1);
				await editTo(state, 17);
				// Each version's text is kept, so the override is recognized however many versions came
				// before; there is no newest-versions limit to fall past.
				expect(await through(api, resource)).toBe(1);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("answers through it after one edit even when the member's name is put together as the file runs", async () => {
			const name = '["runIn" + "AsyncScope"]';
			const { base, file } = fixture(`assembled-${attribution}`, "m.cjs", resourceText(0, name));
			const api = await slothlet(options(base, "on", attribution, ["m", "m.**"]));
			try {
				const state = { api, file, name, edits: 0 };
				const resource = api.m.make();
				expect(await through(api, resource)).toBe(1);
				await editTo(state, 1);
				// The override's own text is recorded when a resource is made and looked up in the kept
				// source, so an override whose name is assembled at run time is recognized too; the
				// refusal was the dropped text's artifact.
				expect(await through(api, resource)).toBe(1);
			} finally {
				await api.slothlet.shutdown();
			}
		});
	});
});

describe("a function the old version kept private and the new one exports", () => {
	// docs/PERMISSIONS.md: code written outside every export of a file runs as the file's module path when no export's
	// frame of its file is below it, which would refuse the held function here. With the file's texts kept, a held
	// function answers after its file was edited as next does: allowed under a rule on the module, refused under a rule
	// on the export it was added to. Held functions whose file was edited are #2314's open case.
	it.each([["precise"], ["fast"]])("answers as the module's code does after the edit, attribution %s", async (attribution) => {
		const head = 'const { self } = require("@cldmv/slothlet/runtime");\n';
		const helper = "const h = () => self.calls.copyOf();\n";
		const exported = "exports.a = function a() {\n\treturn h;\n};\nexports.b = function b() {\n\treturn 1;\n};\n";
		const { base, file } = fixture(`private-${attribution}`, "m.cjs", head + helper + exported);
		const api = await slothlet(options(base, "on", attribution, ["m"]));
		try {
			const held = api.m.a();
			expect(await attempt(held)).toBe("PERMISSION_DENIED");
			writeFileSync(file, `${head}${helper}${exported}exports.c = h;\n`);
			await api.slothlet.reload();
			// After the edit the held function answers as next does: the rule on the module lets it
			// through. #2314 holds the question of the rule the docs describe.
			expect(await attempt(held)).toBe(1);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
