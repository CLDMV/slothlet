/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-replacing-node-writes.test.vitest.mjs
 *	@Date: 2026-12-19T20:30:05-08:00 (1797741005)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T21:53:27-08:00 (1797746007)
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
 * - A reload made while a replacing add stands keeps what was written on the node beneath it, so removing the add after
 *   the reload gives that node back with its writes (the base node, or the node of a lower replacing add).
 * - Removing the lower of two replacing adds leaves the upper one's node standing over the base node: the members the
 *   upper add's node does not bring stay off the api.
 * - Removing an add gives back what was written below a member it replaced, and a write the host made on the base node
 *   inside a run.
 *
 * Every row runs in eager and lazy mode, on the async and live runtimes, with permissions off, on with the allow
 * policy, and on with the deny policy and the owner grant (with rules that let the fixture's code reach the tree).
 *
 * Fixture (written at run time): `api/tree/first/cns/cns.mjs` (a default function answering "cns" and a named export
 * `y`), `api/tree/first/deep.mjs`, `api/bw.mjs` (a writer of the base module, exported as `bw`, its members named with "b"), and
 * the folders `mf/first` and `mg/first`: a `cns.mjs` whose default function
 * answers "mf" or "mg", and a `writer.mjs` whose default function writes on `self.tree.first.cns` as module code (an
 * assigned member, one that does not list, a read-only one and an accessor, each named with the folder's letter), and
 * the folders `mh/first` and `mi/first`, whose `cns/cns.mjs` has a default function answering "mh" or "mi" and a named
 * export `y` of its own (answering "hy" or "iy").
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
	for (const name of ["mh", "mi"]) {
		const folder = path.join(root, name, "first", "cns");
		mkdirSync(folder, { recursive: true });
		writeFileSync(
			path.join(folder, "cns.mjs"),
			`export default function () {\n\treturn "${name}";\n}\nexport function y() {\n\treturn "${name[1]}y";\n}\n`
		);
	}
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

	describe(`a reload keeps what was written on the node beneath a replacing add (#1446) - ${name}`, () => {
		for (const mode of ["replace", "merge-replace"])
			for (const [label, reload] of RELOADS) {
				it(`gives the base node back with its writes after m1 (${mode}) was written on, ${label} and m1's removal`, async () => {
					const baseWrites = async (api) => {
						api.tree.first.cns.x = 0;
						api.tree.first.cns.y0 = 1;
					};
					const expected = await twin(baseWrites);
					const api = await make();
					try {
						await baseWrites(api);
						await api.slothlet.api.add("tree.first", ADDS.inline("f1"), { id: "m1", collision: { mode } });
						await settle(api);
						api.tree.first.cns.x = 1;
						api.tree.first.cns.a1 = 1;
						await reload(api);
						await settle(api);
						await api.slothlet.api.remove("m1");
						expect(await read(api)).toEqual(expected);
					} finally {
						await api.slothlet.shutdown();
					}
				});

				it(`gives m1's node (${mode}) back with its writes after m2 (${mode}) was written on, ${label} and m2's removal`, async () => {
					const addM1 = async (api) => {
						await api.slothlet.api.add("tree.first", ADDS.inline("f1"), { id: "m1", collision: { mode } });
						await settle(api);
						api.tree.first.cns.x = 1;
						api.tree.first.cns.a1 = 1;
					};
					const expected = await twin(addM1);
					const api = await make();
					try {
						await addM1(api);
						await api.slothlet.api.add("tree.first", ADDS.inline("f2"), { id: "m2", collision: { mode } });
						await settle(api);
						api.tree.first.cns.x = 2;
						api.tree.first.cns.a2 = 1;
						await reload(api);
						await settle(api);
						await api.slothlet.api.remove("m2");
						expect(await read(api)).toEqual(expected);
					} finally {
						await api.slothlet.shutdown();
					}
				});
			}
	});

	describe(`removing the lower of two replacing adds keeps the upper one's node over the base node (#1446) - ${name}`, () => {
		/**
		 * What `tree.first` lists, with what `tree.first.cns` reads as.
		 * @param {object} api - The api.
		 * @returns {Promise<object>} The reading.
		 */
		async function readFirst(api) {
			const cns = await read(api);
			return { first: Object.keys(api.tree.first), ...cns };
		}

		/**
		 * Read the twin of a removal of the lower add: a fresh instance that makes only the upper add.
		 * @param {(api: object) => Promise<void>} upper - The upper add, with what is written on its node.
		 * @returns {Promise<object>} The reading.
		 */
		async function upperTwin(upper) {
			const api = await make();
			try {
				await upper(api);
				return await readFirst(api);
			} finally {
				await api.slothlet.shutdown();
			}
		}

		for (const written of [false, true]) {
			it(`leaves the base members off the api after removing m1 under m2, both replace${written ? ", each written on" : ""}`, async () => {
				const addM2 = async (api) => {
					await api.slothlet.api.add("tree.first", ADDS.inline("f2"), { id: "m2", collision: { mode: "replace" } });
					await settle(api);
					if (written) hostWrite(api, "i");
				};
				const expected = await upperTwin(addM2);
				expect(expected.first).toEqual(["cns"]);
				const api = await make();
				try {
					await api.slothlet.api.add("tree.first", ADDS.inline("f1"), { id: "m1", collision: { mode: "replace" } });
					await settle(api);
					if (written) hostWrite(api, "h");
					await addM2(api);
					await api.slothlet.api.remove("m1");
					expect(await readFirst(api)).toEqual(expected);
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}

		it("leaves the base members off the api after removing mf under mg, both replace, each written on by its own code", async () => {
			const addMg = async (api) => {
				await api.slothlet.api.add("tree.first", ADDS.file("mg"), { id: "m2", collision: { mode: "replace" } });
				await settle(api);
				expect(await api.tree.first.writer()).toBe("written");
			};
			const expected = await upperTwin(addMg);
			expect(expected.first).toEqual(["cns", "writer"]);
			const api = await make();
			try {
				await api.slothlet.api.add("tree.first", ADDS.file("mf"), { id: "m1", collision: { mode: "replace" } });
				await settle(api);
				expect(await api.tree.first.writer()).toBe("written");
				await addMg(api);
				await api.slothlet.api.remove("m1");
				expect(await readFirst(api)).toEqual(expected);
			} finally {
				await api.slothlet.shutdown();
			}
		});
	});

	describe(`removing an add gives back what was written below a member it replaced (#1446) - ${name}`, () => {
		for (const mode of ["replace", "merge-replace"]) {
			it(`keeps y.z written on the base node after mh (${mode}, a function cns with its own y) is removed`, async () => {
				const readZ = async (api) => ({ z: api.tree.first.cns.y.z, ...(await read(api)) });
				const twinApi = await make();
				let expected;
				try {
					twinApi.tree.first.cns.y.z = 1;
					expected = await readZ(twinApi);
				} finally {
					await twinApi.slothlet.shutdown();
				}
				expect(expected.z).toBe(1);
				const api = await make();
				try {
					api.tree.first.cns.y.z = 1;
					await api.slothlet.api.add("tree.first", ADDS.file("mh"), { id: "m1", collision: { mode } });
					await settle(api);
					expect(api.tree.first.cns.y()).toBe("hy");
					await api.slothlet.api.remove("m1");
					expect(await readZ(api)).toEqual(expected);
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	});

	describe(`removing an add keeps what the host wrote on the base node inside a run (#1446) - ${name}`, () => {
		for (const mode of ["replace", "merge-replace"]) {
			it(`keeps h1 written in a run after m1 (${mode}) is added and removed`, async () => {
				const runWrite = (api) =>
					api.slothlet.context.run.self({}, () => {
						api.tree.first.cns.h1 = 1;
					});
				const expected = await twin(runWrite);
				expect(expected.members.h1).toEqual({ value: 1, writable: true, enumerable: true });
				const api = await make();
				try {
					await runWrite(api);
					await api.slothlet.api.add("tree.first", ADDS.inline("f1"), { id: "m1", collision: { mode } });
					await settle(api);
					await api.slothlet.api.remove("m1");
					expect(await read(api)).toEqual(expected);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it(`keeps h1 written in a run that ends while m1 (${mode}) is being added, after m1's removal`, async () => {
				/**
				 * Write h1 in a run that stays open until the returned gate is opened.
				 * @param {object} api - The api.
				 * @returns {{ran: Promise<unknown>, open: Function}} The run, and the gate's opener.
				 */
				const heldRun = (api) => {
					let open;
					const gate = new Promise((resolve) => {
						open = resolve;
					});
					const ran = api.slothlet.context.run.self({}, () => {
						api.tree.first.cns.h1 = 1;
						return gate;
					});
					return { ran, open };
				};
				const expected = await twin(async (api) => {
					const { ran, open } = heldRun(api);
					open();
					await ran;
				});
				expect(expected.members.h1).toEqual({ value: 1, writable: true, enumerable: true });
				const api = await make();
				try {
					const { ran, open } = heldRun(api);
					const added = api.slothlet.api.add("tree.first", ADDS.inline("f1"), { id: "m1", collision: { mode } });
					open();
					await ran;
					await added;
					await settle(api);
					await api.slothlet.api.remove("m1");
					expect(await read(api)).toEqual(expected);
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	});

	describe(`a removal under or over another replacing add gives back what the remaining adds leave (#1446) - ${name}`, () => {
		/**
		 * What `tree.first` lists, with what `tree.first.cns` reads as.
		 * @param {object} api - The api.
		 * @returns {Promise<object>} The reading.
		 */
		async function readFirst(api) {
			const cns = await read(api);
			return { first: Object.keys(api.tree.first), ...cns };
		}

		/**
		 * Read the twin: a fresh instance that makes only the given steps, by what `tree.first` lists and `cns` reads as.
		 * @param {(api: object) => Promise<void>} steps - The steps.
		 * @returns {Promise<object>} The reading.
		 */
		async function firstTwin(steps) {
			const api = await make();
			try {
				await steps(api);
				return await readFirst(api);
			} finally {
				await api.slothlet.shutdown();
			}
		}

		const addInline = (api, id, exports) => api.slothlet.api.add("tree.first", { exports }, { id, collision: { mode: "replace" } });

		it("gives back the members m1's node hid from m0's after removing m1, m0 added first (both replace)", async () => {
			const addM0 = (api) => addInline(api, "m0", { cns: () => "f0", e0: () => "e0" });
			const expected = await firstTwin(addM0);
			expect(expected.first).toEqual(["cns", "e0"]);
			const api = await make();
			try {
				await addM0(api);
				await addInline(api, "m1", { cns: () => "f1" });
				await api.slothlet.api.remove("m1");
				expect(await readFirst(api)).toEqual(expected);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("leaves the members m1's node hid off the api after removing m1 under m2, m2 hiding m1's own member too (both replace)", async () => {
			const addM2 = (api) => addInline(api, "m2", { cns: () => "f2" });
			const expected = await firstTwin(addM2);
			expect(expected.first).toEqual(["cns"]);
			const api = await make();
			try {
				await addInline(api, "m1", { cns: () => "f1", e1: () => "e1" });
				await addM2(api);
				await api.slothlet.api.remove("m1");
				expect(await readFirst(api)).toEqual(expected);
			} finally {
				await api.slothlet.shutdown();
			}
		});
	});

	describe(`removing one of two merge-replace adds over a member gives back what the remaining adds leave (#1446) - ${name}`, () => {
		/**
		 * What `tree.first.cns.y` answers and holds, with what `tree.first.cns` reads as.
		 * @param {object} api - The api.
		 * @returns {Promise<object>} The reading.
		 */
		async function readY(api) {
			const cns = await read(api);
			const y = api.tree.first.cns.y;
			return { y: y(), z: y.z, h: y.h, i: y.i, ...cns };
		}

		/**
		 * Read the twin: a fresh instance that makes only the given steps, by what `y` and `cns` read as.
		 * @param {(api: object) => Promise<void>} steps - The steps.
		 * @returns {Promise<object>} The reading.
		 */
		async function yTwin(steps) {
			const api = await make();
			try {
				await steps(api);
				return await readY(api);
			} finally {
				await api.slothlet.shutdown();
			}
		}

		const addFile = async (api, id, folder) => {
			await api.slothlet.api.add("tree.first", ADDS.file(folder), { id, collision: { mode: "merge-replace" } });
			await settle(api);
		};
		const baseWrite = async (api) => {
			api.tree.first.cns.y.z = 1;
		};
		const addMh = async (api) => {
			await addFile(api, "m1", "mh");
			api.tree.first.cns.y.h = 1;
		};
		const addMi = async (api) => {
			await addFile(api, "m2", "mi");
			api.tree.first.cns.y.i = 1;
		};

		it("keeps m2's y over the base y after removing m1 under it", async () => {
			const expected = await yTwin(async (api) => {
				await baseWrite(api);
				await addMi(api);
			});
			expect(expected).toMatchObject({ y: "iy", i: 1 });
			const api = await make();
			try {
				await baseWrite(api);
				await addMh(api);
				await addMi(api);
				await api.slothlet.api.remove("m1");
				expect(await readY(api)).toEqual(expected);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("gives m1's y back with what was written on it after removing m2 over it", async () => {
			const expected = await yTwin(async (api) => {
				await baseWrite(api);
				await addMh(api);
			});
			expect(expected).toMatchObject({ y: "hy", h: 1 });
			const api = await make();
			try {
				await baseWrite(api);
				await addMh(api);
				await addMi(api);
				await api.slothlet.api.remove("m2");
				expect(await readY(api)).toEqual(expected);
			} finally {
				await api.slothlet.shutdown();
			}
		});
	});

	describe(`a reload drops what was written on a node beneath a replacing add whose file is gone (#1446) - ${name}`, () => {
		for (const [index, [label, reload]] of RELOADS.slice(0, 2).entries()) {
			it(`leaves no cns after the base file is deleted, ${label} and m1's removal`, async () => {
				const goneBase = path.join(root, "gone", name.replace(/[^a-z]+/gi, "-"), String(index));
				mkdirSync(path.join(goneBase, "tree", "first", "cns"), { recursive: true });
				writeFileSync(path.join(goneBase, "tree", "first", "cns", "cns.mjs"), 'export default function () {\n\treturn "cns";\n}\n');
				writeFileSync(path.join(goneBase, "tree", "first", "deep.mjs"), 'export function deep() {\n\treturn "deep";\n}\n');
				const api = await slothlet({ ...config, base: goneBase, silent: true, api: { collision: { override: true } } });
				try {
					await settle(api);
					api.tree.first.cns.x = 0;
					await api.slothlet.api.add("tree.first", ADDS.inline("f1"), { id: "m1", collision: { mode: "replace" } });
					await settle(api);
					api.tree.first.cns.x = 1;
					rmSync(path.join(goneBase, "tree", "first", "cns"), { recursive: true, force: true });
					await reload(api);
					await settle(api);
					expect(api.tree.first.cns()).toBe("f1");
					expect(api.tree.first.cns.x).toBe(1);
					await api.slothlet.api.remove("m1");
					await api.tree;
					await api.tree.first;
					const twinApi = await slothlet({ ...config, base: goneBase, silent: true });
					let expected;
					try {
						await twinApi.tree;
						await twinApi.tree.first;
						expected = Object.keys(twinApi.tree.first);
					} finally {
						await twinApi.slothlet.shutdown();
					}
					expect(expected).toEqual(["deep"]);
					expect(Object.keys(api.tree.first)).toEqual(expected);
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	});
}
