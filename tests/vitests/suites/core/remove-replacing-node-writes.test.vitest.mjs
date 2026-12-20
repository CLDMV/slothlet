/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-replacing-node-writes.test.vitest.mjs
 *	@Date: 2026-12-19T20:30:05-08:00 (1797741005)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:45:25-08:00 (1797741925)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What code wrote on a module's node goes with that node when the module is removed, before or after a
 * reload, and a reload keeps a member deleted at runtime and each member's own descriptor (#1446, #1449, #1527, #1693,
 * #1744).
 *
 * @description
 * Each row compares the api after the steps with a plain twin of docs/RELOAD.md: a second instance, on the same files,
 * that makes only the steps the removal leaves standing, or the same node read at the point the steps return to.
 *
 * - A write made on a module's own node (a node its add put in place of the one standing there: a `replace` add, or a
 *   `merge-replace` add that brings a function onto a node with one) goes when that module is removed: the node reads as
 *   the remaining adds leave it, with no write of the removed node's. That holds for a write the host makes (an assigned
 *   member, one that does not list, a read-only one, an accessor) and one the module's own code makes, with a later
 *   merging add standing or removed in either order, after the module is added again, and through a reload made before
 *   or after the removal.
 * - A write made while the base node stands stays when a module merged into it is removed, each member with its own
 *   descriptor: a read-only member stays read-only, whether the host or the base module's code defined it.
 * - A member of the base file deleted at runtime stays deleted through a full reload, one that keeps the instance ID,
 *   and a reload by path.
 *
 * Every row runs in eager and lazy mode, on the async and live runtimes, with permissions off, on with the allow
 * policy, and on with the deny policy and the owner grant (with rules that let the fixture's code reach the tree).
 *
 * Fixture (written at run time): `api/tree/first/cns/cns.mjs` (a default function answering "cns" and a named export
 * `y`), `api/tree/first/deep.mjs`, `api/bw.mjs` (a writer of the base module, exported as `bw`, its members named with "b"), and
 * the folders `mf/first` and `mg/first`: a `cns.mjs` whose default function
 * answers "mf" or "mg", and a `writer.mjs` whose default function writes on `self.tree.first.cns` as module code (an
 * assigned member, one that does not list, a read-only one and an accessor, each named with the folder's letter).
 *
 * @module tests/vitests/suites/core/remove-replacing-node-writes
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

let root = null;
let base = null;

/**
 * The source of a writer file: its function writes on `self.tree.first.cns` as module code.
 * @param {string} tag - The letter its members are named with.
 * @param {string} [name] - The name the function is exported under, named like its file; the default export without one.
 * @returns {string} The source.
 */
function writerSource(tag, name) {
	return [
		'import { self } from "@cldmv/slothlet/runtime";',
		name ? `export function ${name}() {` : "export default function () {",
		"\tconst node = self.tree.first.cns;",
		`\tnode.k_${tag} = 1;`,
		`\tObject.defineProperty(node, "kne_${tag}", { value: "n", writable: true, enumerable: false, configurable: true });`,
		`\tObject.defineProperty(node, "kro_${tag}", { value: "r", writable: false, enumerable: true, configurable: true });`,
		`\tObject.defineProperty(node, "kacc_${tag}", { get() { return "g"; }, enumerable: true, configurable: true });`,
		'\treturn "written";',
		"}",
		""
	].join("\n");
}

beforeAll(() => {
	root = makeTestTmpDirSync("remove-replacing-node-writes");
	base = path.join(root, "api");
	mkdirSync(path.join(base, "tree", "first", "cns"), { recursive: true });
	writeFileSync(
		path.join(base, "tree", "first", "cns", "cns.mjs"),
		'export default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n'
	);
	writeFileSync(path.join(base, "tree", "first", "deep.mjs"), 'export function deep() {\n\treturn "deep";\n}\n');
	writeFileSync(path.join(base, "bw.mjs"), writerSource("b", "bw"));
	for (const name of ["mf", "mg"]) {
		const folder = path.join(root, name, "first");
		mkdirSync(folder, { recursive: true });
		writeFileSync(path.join(folder, "cns.mjs"), `export default function () {\n\treturn "${name}";\n}\n`);
		writeFileSync(path.join(folder, "writer.mjs"), writerSource(name));
	}
});

afterAll(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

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
									rules: [
										{ caller: "tree.**", target: "tree.**", effect: "allow" },
										{ caller: "bw", target: "tree.**", effect: "allow" }
									]
								}
							}
						: {})
				}
			});

/**
 * The reloads the rows make.
 * @type {Array<[string, (api: object) => Promise<unknown>]>}
 */
const RELOADS = [
	["a full reload", (api) => api.slothlet.reload()],
	["a full reload that keeps the instance ID", (api) => api.slothlet.reload({ instance: "keep" })],
	["a reload by path", (api) => api.slothlet.api.reload("tree.first")]
];

/**
 * Await every node on the path to `tree.first.cns`.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
async function settle(api) {
	await api.tree;
	await api.tree.first;
	await api.tree.first.cns;
}

/**
 * What `tree.first.cns` reads as: what calling it answers, and each member other than the function's own `length`,
 * `name` and `prototype`, by its descriptor (a data member's value and attributes, an accessor's answer and
 * attributes; a member that is a function by what it answers).
 * @param {object} api - The api.
 * @returns {Promise<object>} The reading.
 */
async function read(api) {
	await settle(api);
	const node = api.tree.first.cns;
	let call;
	try {
		call = node();
	} catch (error) {
		call = `throws ${error?.code ?? error?.message}`;
	}
	const members = {};
	for (const key of Reflect.ownKeys(node)) {
		if (typeof key !== "string" || key === "length" || key === "name" || key === "prototype") continue;
		const descriptor = Object.getOwnPropertyDescriptor(node, key);
		if ("value" in descriptor) {
			const value = typeof descriptor.value === "function" ? `fn:${descriptor.value()}` : descriptor.value;
			members[key] = { value, writable: descriptor.writable, enumerable: descriptor.enumerable };
		} else members[key] = { get: node[key], set: typeof descriptor.set, enumerable: descriptor.enumerable };
	}
	return { call, members };
}

/**
 * Write onto `tree.first.cns` as the host: an assigned member, a writable one that does not list, a read-only one and
 * an accessor, each named with `tag`.
 * @param {object} api - The api.
 * @param {string} [tag="h"] - The letter the members are named with.
 * @returns {void}
 */
function hostWrite(api, tag = "h") {
	const node = api.tree.first.cns;
	node[`x_${tag}`] = 1;
	Object.defineProperty(node, `ne_${tag}`, { value: "n", writable: true, enumerable: false, configurable: true });
	Object.defineProperty(node, `ro_${tag}`, { value: "r", writable: false, enumerable: true, configurable: true });
	Object.defineProperty(node, `acc_${tag}`, {
		get() {
			return "g";
		},
		enumerable: true,
		configurable: true
	});
}

/**
 * The adds a row makes, by name: `m1` and `m2` inline (a function onto `cns`, or a namespace merged into it), and the
 * file modules `mf` and `mg` whose `writer` leaf writes on `cns` as module code.
 */
const ADDS = {
	inline: (fn) => ({ exports: { cns: () => fn } }),
	file: (name) => path.join(root, name, "first")
};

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
	 * Read the twin: a fresh instance that makes only the given steps.
	 * @param {(api: object) => Promise<void>} [steps] - The steps.
	 * @returns {Promise<object>} The reading.
	 */
	async function twin(steps) {
		const api = await make();
		try {
			if (steps) await steps(api);
			return await read(api);
		} finally {
			await api.slothlet.shutdown();
		}
	}

	/**
	 * Add `m1` at `tree.first` under `mode`, and write on its node: as the host, or as its own code (`m1` is then the
	 * file module `mf`, whose `writer` leaf writes).
	 * @param {object} api - The api.
	 * @param {string} mode - The collision mode.
	 * @param {"host"|"module"} by - Who writes.
	 * @param {string} [tag="h"] - The letter the host's members are named with.
	 * @returns {Promise<void>}
	 */
	async function addAndWrite(api, mode, by, tag = "h") {
		const source = by === "module" ? ADDS.file("mf") : ADDS.inline("f1");
		await api.slothlet.api.add("tree.first", source, { id: "m1", collision: { mode } });
		await settle(api);
		if (by === "module") expect(await api.tree.first.writer()).toBe("written");
		else hostWrite(api, tag);
	}

	describe(`a removal takes off what was written on the removed module's node (#1446) - ${name}`, () => {
		for (const m1Mode of ["replace", "merge-replace"])
			for (const by of ["host", "module"]) {
				it(`gives the base node back with no write after removing m1 (${m1Mode}), written by the ${by}`, async () => {
					const expected = await twin();
					const api = await make();
					try {
						await addAndWrite(api, m1Mode, by);
						await api.slothlet.api.remove("m1");
						expect(await read(api)).toEqual(expected);
					} finally {
						await api.slothlet.shutdown();
					}
				});

				for (const [label, reload] of RELOADS) {
					it(`reads the base node through ${label} after removing m1 (${m1Mode}), written by the ${by}`, async () => {
						const expected = await twin();
						const api = await make();
						try {
							await addAndWrite(api, m1Mode, by);
							await api.slothlet.api.remove("m1");
							await reload(api);
							expect(await read(api)).toEqual(expected);
						} finally {
							await api.slothlet.shutdown();
						}
					});

					it(`gives the base node back after ${label} made before removing m1 (${m1Mode}), written by the ${by}`, async () => {
						const expected = await twin();
						const api = await make();
						try {
							await addAndWrite(api, m1Mode, by);
							await reload(api);
							await settle(api);
							await api.slothlet.api.remove("m1");
							expect(await read(api)).toEqual(expected);
						} finally {
							await api.slothlet.shutdown();
						}
					});
				}

				for (const [m2Label, m2Source] of [
					["a function", () => ADDS.inline("f2")],
					["a namespace", () => ({ exports: { cns: { extra: () => "e" } } })]
				])
					for (const order of [["m1"], ["m1", "m2"], ["m2", "m1"]]) {
						it(`leaves no write of m1's node (${m1Mode}, written by the ${by}) with m2 merging ${m2Label}, removing ${order.join(" then ")}`, async () => {
							const addM2 = (api) => api.slothlet.api.add("tree.first", m2Source(), { id: "m2", collision: { mode: "merge" } });
							const expected = await twin(order.length === 1 ? addM2 : undefined);
							const api = await make();
							try {
								await addAndWrite(api, m1Mode, by);
								await addM2(api);
								for (const moduleID of order) await api.slothlet.api.remove(moduleID);
								expect(await read(api)).toEqual(expected);
							} finally {
								await api.slothlet.shutdown();
							}
						});
					}

				it(`leaves no write after m1 (${m1Mode}, written by the ${by}) is added again, written on and removed again`, async () => {
					const expected = await twin();
					const api = await make();
					try {
						await addAndWrite(api, m1Mode, by);
						await api.slothlet.api.remove("m1");
						await addAndWrite(api, m1Mode, by, "i");
						await api.slothlet.api.remove("m1");
						expect(await read(api)).toEqual(expected);
					} finally {
						await api.slothlet.shutdown();
					}
				});
			}
	});

	describe(`what a file module's code wrote on its node goes with it, in eager and lazy mode alike (#1446) - ${name}`, () => {
		for (const [label, reload] of RELOADS.slice(0, 2)) {
			it(`leaves no write of mf's code after m2 replaces and is removed, ${label} and mf's removal`, async () => {
				const expected = await twin();
				const api = await make();
				try {
					await api.slothlet.api.add("tree.first", ADDS.file("mf"), { id: "mf", collision: { mode: "merge-replace" } });
					await settle(api);
					expect(await api.tree.first.writer()).toBe("written");
					await api.slothlet.api.add("tree.first", ADDS.inline("f2"), { id: "m2", collision: { mode: "replace" } });
					await api.slothlet.api.remove("m2");
					await reload(api);
					await settle(api);
					await api.slothlet.api.remove("mf");
					expect(await read(api)).toEqual(expected);
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	});

	describe(`a removal keeps each member's own descriptor on the node the base stands on (#1446) - ${name}`, () => {
		for (const [label, source] of [
			["an inline module", () => ADDS.inline("f1")],
			["a file module", () => ADDS.file("mf")]
		]) {
			it(`keeps a read-only member the host and the base module's code defined when ${label} merged into the node is removed`, async () => {
				const api = await make();
				try {
					await api.slothlet.api.add("tree.first", source(), { id: "m1", collision: { mode: "merge" } });
					await settle(api);
					hostWrite(api);
					expect(await api.bw()).toBe("written");
					const before = await read(api);
					expect(before.call).toBe("cns");
					expect(before.members.ro_h).toEqual({ value: "r", writable: false, enumerable: true });
					expect(before.members.kro_b).toEqual({ value: "r", writable: false, enumerable: true });
					await api.slothlet.api.remove("m1");
					expect(await read(api)).toEqual(before);
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	});

	describe(`a member of the file deleted at runtime stays deleted through a reload (#1744) - ${name}`, () => {
		for (const [label, reload] of RELOADS) {
			it(`keeps y deleted through ${label}`, async () => {
				const api = await make();
				try {
					delete api.tree.first.cns.y;
					const before = await read(api);
					expect(before.members.y).toBeUndefined();
					await reload(api);
					expect(await read(api)).toEqual(before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it(`keeps y deleted through ${label} twice`, async () => {
				const api = await make();
				try {
					delete api.tree.first.cns.y;
					const before = await read(api);
					await reload(api);
					await reload(api);
					expect(await read(api)).toEqual(before);
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	});
}
