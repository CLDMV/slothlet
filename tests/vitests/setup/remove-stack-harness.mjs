/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/remove-stack-harness.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The harness the rows about removing adds from a stack at one member share: the fixture folders, the
 * configurations, the steps a row is made of, and the comparison with a plain twin.
 *
 * @description
 * A row makes a list of steps (adds at `tree.first`, writes the host makes on `tree.first.cns`, writes a module's code
 * makes there, a delete, a reload), removes adds in the order the row names, and after each removal compares the api with
 * a twin: a second instance that makes only the steps the removal leaves standing, with no reload. A step goes with the
 * module it belongs to: the add, what the module's code wrote, and a write the host made on a node the module's `replace`
 * or `merge-replace` add put in place of the one standing.
 *
 * Fixture (written at run time): `api/tree/first/cns/cns.mjs` (a default function answering "cns" and a named export `y`),
 * `api/tree/first/deep.mjs`, the folders `n1`..`n3` (a `cns` folder with a member `e<n>` and no function of its own), `f1`..`f3`
 * (a `cns/cns.mjs` answering "f<n>" with `y` answering "f<n>y", and `s`, `deep` and `t<n>` beside it), and the folders `a1`..`a3` (`first/cns/cns.mjs` answering "m<n>" with `y<n>`), `h1`..`h3` (the
 * same, with a `shared` function answering "h<n>"), and `c1`, `c2` (a `cns/cns.mjs` answering "c<n>" and a writer `wr<n>`
 * whose function defines the accessor `acc` and the member `k<n>` on `self.tree.first.cns`).
 *
 * @module tests/vitests/setup/remove-stack-harness
 */

import { it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "./test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 120000 });

let root = null;
let base = null;

/** Counts the getters the rows define that ran. */
const GETTER_RUNS = Symbol.for("remove-stack-host-members.getter-runs");

/**
 * Write the fixture folders before the rows run, and remove them after.
 * @param {string} label - The name of the temporary folder.
 * @returns {void}
 */
export function useFixtures(label) {
	beforeAll(() => {
		root = makeTestTmpDirSync(label);
		base = path.join(root, "api");
		mkdirSync(path.join(base, "tree", "first", "cns"), { recursive: true });
		writeFileSync(
			path.join(base, "tree", "first", "cns", "cns.mjs"),
			'export default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n'
		);
		writeFileSync(path.join(base, "tree", "first", "deep.mjs"), 'export function deep() {\n\treturn "deep";\n}\n');
		for (const n of ["1", "2", "3"]) {
			for (const family of ["a", "h"]) {
				const folder = path.join(root, `${family}${n}`, "first", "cns");
				mkdirSync(folder, { recursive: true });
				writeFileSync(
					path.join(folder, "cns.mjs"),
					`export default function () {\n\treturn "m${n}";\n}\nexport function y${n}() {\n\treturn "y${n}";\n}\n` +
						(family === "h" ? `export function shared() {\n\treturn "h${n}";\n}\n` : "")
				);
			}
		}
		for (const n of ["1", "2", "3"]) {
			const names = path.join(root, `n${n}`, "first", "cns");
			mkdirSync(names, { recursive: true });
			writeFileSync(path.join(names, `e${n}.mjs`), `export function e${n}() {\n\treturn "e${n}";\n}\n`);
			const full = path.join(root, `f${n}`, "first");
			mkdirSync(path.join(full, "cns"), { recursive: true });
			writeFileSync(
				path.join(full, "cns", "cns.mjs"),
				`export default function () {\n\treturn "f${n}";\n}\nexport function y() {\n\treturn "f${n}y";\n}\n`
			);
			writeFileSync(path.join(full, "s.mjs"), `export function s() {\n\treturn "s${n}";\n}\n`);
			writeFileSync(path.join(full, "deep.mjs"), `export function deep() {\n\treturn "d${n}";\n}\n`);
			writeFileSync(path.join(full, `t${n}.mjs`), `export function t${n}() {\n\treturn "t${n}";\n}\n`);
		}
		for (const n of ["1", "2"]) {
			const folder = path.join(root, `c${n}`, "first");
			mkdirSync(path.join(folder, "cns"), { recursive: true });
			writeFileSync(path.join(folder, "cns", "cns.mjs"), `export default function () {\n\treturn "c${n}";\n}\n`);
			writeFileSync(
				path.join(folder, `wr${n}.mjs`),
				[
					'import { self } from "@cldmv/slothlet/runtime";',
					`export function wr${n}() {`,
					"\tconst node = self.tree.first.cns;",
					`\tnode.k${n} = 1;`,
					'\tObject.defineProperty(node, "acc", { get() { return "g"; }, enumerable: true, configurable: true });',
					'\treturn "written";',
					"}",
					""
				].join("\n")
			);
		}
	});

	afterAll(() => {
		if (root) rmSync(root, { recursive: true, force: true });
	});
}

/** The configurations every row runs under. */
const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of ["off", "allow", "deny"])
			CONFIGS.push({
				name: `${mode}/${runtime}/permissions ${permissions === "off" ? "off" : `on (${permissions})`}`,
				config: {
					mode,
					runtime,
					...(permissions === "allow" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {}),
					...(permissions === "deny"
						? {
								permissions: {
									mode: "on",
									policy: "deny",
									owner: true,
									rules: [{ caller: "tree.**", target: "tree.**", effect: "allow" }]
								}
							}
						: {})
				}
			});

/**
 * Await every node on the path to `tree.first.cns`.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
export async function settle(api) {
	await api.tree;
	await api.tree.first;
	await api.tree.first.cns;
}

/**
 * What calling a function answers, or what it throws.
 * @param {Function} fn - The function.
 * @returns {unknown} The answer.
 */
function answer(fn) {
	try {
		return fn();
	} catch (error) {
		return `throws ${error?.code ?? error?.message}`;
	}
}

/**
 * What a node reads as, by descriptors alone (no getter runs): what calling it answers, the members it lists in its own
 * order (leaving out a function's own `length`, `name` and `prototype`), a data member by its value (a function by what
 * it answers) and attributes, an accessor by the source of its functions and its attributes.
 * @param {Function|object|undefined} node - The node.
 * @returns {object} The reading.
 */
function readNode(node) {
	if (typeof node !== "function" && (node === null || typeof node !== "object")) return { value: node };
	const keys = [];
	const members = {};
	for (const key of Reflect.ownKeys(node)) {
		if (typeof key !== "string" || key === "length" || key === "name" || key === "prototype") continue;
		keys.push(key);
		const descriptor = Object.getOwnPropertyDescriptor(node, key);
		if ("value" in descriptor) {
			const value = typeof descriptor.value === "function" ? `fn:${answer(descriptor.value)}` : descriptor.value;
			members[key] = { value, writable: descriptor.writable, enumerable: descriptor.enumerable };
		} else
			members[key] = {
				get: descriptor.get === undefined ? undefined : String(descriptor.get),
				set: descriptor.set === undefined ? undefined : String(descriptor.set),
				enumerable: descriptor.enumerable
			};
	}
	return { call: typeof node === "function" ? answer(node) : undefined, keys, members };
}

/**
 * What `tree.first` lists, in its order, with what `tree.first.cns` reads as.
 * @param {object} api - The api.
 * @returns {Promise<object>} The reading.
 */
async function readAll(api) {
	await settle(api);
	return { first: Object.keys(api.tree.first), cns: readNode(api.tree.first.cns) };
}

/**
 * A step that adds a fixture folder at `tree.first`.
 * @param {string} id - The module ID.
 * @param {string} folder - The fixture folder, such as `a1`.
 * @param {string} mode - The collision mode.
 * @returns {object} The step.
 */
export const add = (id, folder, mode) => ({
	of: id,
	adds: id,
	run: async (api) => {
		await api.slothlet.api.add("tree.first", path.join(root, folder, "first"), { id, collision: { mode } });
		await settle(api);
	}
});

/**
 * A step that adds an inline module at `tree.first`: a `cns` function answering `text`.
 * @param {string} id - The module ID.
 * @param {string} mode - The collision mode.
 * @param {string} text - What `cns` answers.
 * @returns {object} The step.
 */
export const addInline = (id, mode, text) => ({
	of: id,
	run: async (api) => {
		await api.slothlet.api.add("tree.first", { exports: { cns: () => text } }, { id, collision: { mode } });
		await settle(api);
	}
});

/**
 * A step in which the host sets a member of `tree.first.cns`.
 * @param {string} key - The member.
 * @param {unknown} content - The value.
 * @param {string} [of] - The module whose node the write is made on.
 * @returns {object} The step.
 */
export const setMember = (key, content, of) => ({
	of,
	run: (api) => {
		api.tree.first.cns[key] = content;
	}
});

/**
 * A step in which the host sets `tree.first.cns` itself.
 * @param {unknown} content - The value.
 * @param {string} [of] - The module whose node the write is made on.
 * @returns {object} The step.
 */
export const assignCns = (content, of) => ({
	of,
	run: (api) => {
		api.tree.first.cns = content;
	}
});

/**
 * A step that makes module code write on `tree.first.cns`: it calls the writer leaf of the module's folder.
 * @param {string} id - The module whose code writes.
 * @param {string} leaf - The writer leaf, such as `wr1`.
 * @returns {object} The step.
 */
export const writer = (id, leaf) => ({
	of: id,
	run: async (api) => {
		expect(await api.tree.first[leaf]()).toBe("written");
	}
});

/**
 * A step in which the host defines an accessor on `tree.first.cns`.
 * @param {string} key - The member name.
 * @param {object} [options] - `of`: the module whose node the write is made on, `throws`: the getter throws, `enumerable`.
 * @returns {object} The step.
 */
export const accessor = (key, { of, throws = false, enumerable = true } = {}) => ({
	of,
	run: (api) => {
		Object.defineProperty(api.tree.first.cns, key, {
			get() {
				globalThis[GETTER_RUNS] = (globalThis[GETTER_RUNS] ?? 0) + 1;
				if (throws) throw new Error(`getter ${key}`);
				return "g";
			},
			enumerable,
			configurable: true
		});
	}
});

/**
 * A step in which the host writes a value on `tree.first.cns`.
 * @param {string} key - The member name.
 * @param {unknown} content - The value.
 * @param {string} [of] - The module whose node the write is made on.
 * @returns {object} The step.
 */
export const value = (key, content, of) => ({
	of,
	run: (api) => {
		Object.defineProperty(api.tree.first.cns, key, { value: content, writable: true, enumerable: true, configurable: true });
	}
});

/**
 * A step in which the host makes the four members it writes: an assigned one, one that does not list, a read-only one and
 * an accessor, named with `tag`.
 * @param {string} tag - The letter the members are named with.
 * @param {string} [of] - The module whose node the write is made on.
 * @returns {object} The step.
 */
export const hostWrite = (tag, of) => ({
	of,
	run: (api) => {
		const node = api.tree.first.cns;
		node[`x${tag}`] = 1;
		Object.defineProperty(node, `ne${tag}`, { value: "n", writable: true, enumerable: false, configurable: true });
		Object.defineProperty(node, `ro${tag}`, { value: "r", writable: false, enumerable: true, configurable: true });
		Object.defineProperty(node, `acc${tag}`, {
			get() {
				globalThis[GETTER_RUNS] = (globalThis[GETTER_RUNS] ?? 0) + 1;
				return "g";
			},
			enumerable: true,
			configurable: true
		});
	}
});

/**
 * A step that reloads. A reload is no step of the twin, which never reloads.
 * @param {(api: object) => Promise<unknown>} run - The reload.
 * @returns {object} The step.
 */
export const reload = (run) => ({ reloads: true, run });

/**
 * Define rows under each configuration.
 * @param {(each: {name: string, row: Function}) => void} define - Called once per configuration with its name and `row`.
 * @returns {void}
 */
export function forEachConfig(define) {
	for (const { name, config } of CONFIGS) {
		/**
		 * An instance on the fixture with `tree.first.cns` loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function make() {
			const api = await slothlet({ ...config, base, silent: true, api: { collision: { override: true } } });
			await settle(api);
			return api;
		}

		/**
		 * Make the steps in order.
		 * @param {object} api - The api.
		 * @param {object[]} steps - The steps.
		 * @returns {Promise<void>}
		 */
		async function play(api, steps) {
			for (const step of steps) await step.run(api);
		}

		/**
		 * The steps made when the row is set up: all but the ones that wait for a removal (`before`).
		 * @param {object[]} steps - The steps.
		 * @returns {object[]} The steps to make first.
		 */
		const upFront = (steps) => steps.filter((step) => step.before === undefined);

		/**
		 * Read the twin: a fresh instance that makes the steps the removed modules leave standing, with no reload.
		 * @param {object[]} steps - The steps of the row.
		 * @param {string[]} removed - The modules removed.
		 * @returns {Promise<object>} The reading.
		 */
		async function twin(steps, removed, twinSteps) {
			const api = await make();
			try {
				// A step with `before` is made only once the removal it waits for has come.
				const standing = (list) =>
					list.filter(
						(step) => !step.reloads && !removed.includes(step.of) && (step.before === undefined || removed.includes(step.before))
					);
				await play(api, standing(twinSteps ?? steps));
				return await readAll(api);
			} finally {
				await api.slothlet.shutdown();
			}
		}

		/**
		 * One row: make the steps, then remove the modules in order, and after each removal compare with the twin.
		 * @param {string} title - The row's title.
		 * @param {object[]} steps - The steps.
		 * @param {string[]} order - The modules to remove, in order; an ID ending in `*` is removed by the path and the ID.
		 * @param {{finalOnly?: boolean, sortFirst?: boolean}} [options] - `finalOnly`: compare after the last removal only;
		 *   `sortFirst`: compare what `tree.first` lists without its order; `sortKeys`: compare the members of `cns` without their order; `twinSteps`: the steps the twin makes instead. `lazy`: `"skip"` runs the row in eager mode only, `"only"` in lazy mode only.
		 * @returns {void}
		 */
		function row(title, steps, order, { finalOnly = false, sortFirst = false, sortKeys = false, lazy = "both", twinSteps } = {}) {
			// A row that is not for this configuration stays in the suite as skipped, so a group of such rows is not an empty suite.
			if ((lazy === "skip" && name.startsWith("lazy")) || (lazy === "only" && !name.startsWith("lazy"))) {
				it.skip(`${title}, removing ${order.join(" then ")}`, () => {});
				return;
			}
			const shape = (reading) => {
				let out = sortFirst ? { ...reading, first: [...reading.first].sort() } : reading;
				if (sortKeys && out.cns?.keys) out = { ...out, cns: { ...out.cns, keys: [...out.cns.keys].sort() } };
				return out;
			};
			it(`${title}, removing ${order.join(" then ")}`, async () => {
				const api = await make();
				globalThis[GETTER_RUNS] = 0;
				try {
					await play(api, upFront(steps));
					const removed = [];
					for (const id of order) {
						// A step with `before` is made when the removal of that module is next.
						await play(
							api,
							steps.filter((step) => step.before === id.replace(/\*$/, ""))
						);
						const before = globalThis[GETTER_RUNS];
						// "m2*" removes the module by its path and ID: `remove("tree.first", "m2")`.
						const byPath = id.endsWith("*");
						const moduleID = byPath ? id.slice(0, -1) : id;
						await (byPath ? api.slothlet.api.remove("tree.first", moduleID) : api.slothlet.api.remove(moduleID));
						expect(globalThis[GETTER_RUNS]).toBe(before);
						removed.push(moduleID);
						if (finalOnly && removed.length < order.length) continue;
						expect({ after: [...removed], reading: shape(await readAll(api)) }).toEqual({
							after: [...removed],
							reading: shape(await twin(steps, removed, twinSteps))
						});
					}
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
		define({ name, row });
	}
}
