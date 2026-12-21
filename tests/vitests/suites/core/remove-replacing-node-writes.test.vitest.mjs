/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-replacing-node-writes.test.vitest.mjs
 *	@Date: 2026-12-19T20:30:05-08:00 (1797741005)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T09:01:48-08:00 (1797786108)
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
 * - Removing an add gives back the function and members the remaining adds leave below a member: a merging add's
 *   function never takes the slot of one already there, and a write goes with the node it was made on.
 * - Members a module's code created go with the module, whichever add is removed first, an accessor it defined too.
 * - A reload keeps a write below a replacing add's node with that node, and each member's descriptor and place; a
 *   removal gives members back in the places they had.
 * - A write the host made on the base node stays through a replacing add made while a full reload builds, held by a
 *   gate on the fixture's root file, and that add's removal; the host's change in a run open across a full reload
 *   reaches the instance.
 * - In a plain process, a write the host made in a held run stays through an add made while the run is open and the
 *   add's removal.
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
 * export `y` of its own (answering "hy" or "iy"), the folders `w1/first` and `w2/first` (a `cns.mjs` answering "w1" or
 * "w2", and a writer `wr1`/`wr2` named with "1" or "2"), `n1/first` (a namespace folder `cns/` and the writer `wr1`), and
 * a copy of the base in `gated/` with a root file that waits on a gate the test sets.
 *
 * @module tests/vitests/suites/core/remove-replacing-node-writes
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

let root = null;
let base = null;
let gatedBase = null;

/** The global the gated fixture's root file waits on, while a test sets it. */
const GATE = Symbol.for("remove-replacing-node-writes.gate");

/**
 * The script a child process runs: the host writes h1 on the base node in a run it holds open, an inline add lands on
 * the node while the run is open, and the add is removed after the run ends. It prints what the node holds then.
 */
const CHILD_SOURCE = [
	'import slothlet from "@cldmv/slothlet";',
	"const [base, mode, collision, runtime, permissions] = process.argv.slice(2);",
	"const settle = async (api) => {",
	"\tawait api.tree;",
	"\tawait api.tree.first;",
	"\tawait api.tree.first.cns;",
	"};",
	'const rules = [{ caller: "tree.**", target: "tree.**", effect: "allow" }];',
	"const permissionsConfig =",
	'\tpermissions === "allow" ? { mode: "on", policy: "allow", rules: [] } : permissions === "deny" ? { mode: "on", policy: "deny", owner: true, rules } : undefined;',
	"const api = await slothlet({ mode, runtime, base, silent: true, api: { collision: { override: true } }, ...(permissionsConfig ? { permissions: permissionsConfig } : {}) });",
	"await settle(api);",
	"let open;",
	"const gate = new Promise((resolve) => (open = resolve));",
	"const ran = api.slothlet.context.run.self({}, () => {",
	"\tapi.tree.first.cns.h1 = 1;",
	"\treturn gate;",
	"});",
	'const added = api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: collision } });',
	"open();",
	"await ran;",
	"await added;",
	"await settle(api);",
	'await api.slothlet.api.remove("m1");',
	"process.stdout.write(JSON.stringify({ h1: api.tree.first.cns.h1 ?? null, call: api.tree.first.cns() }));",
	"await api.slothlet.shutdown();",
	""
].join("\n");

/**
 * The script a child process runs with a garbage collector it can call: cycles of adding m1 under `replace`, a reload
 * and m1's removal, first with nothing written on m1's node, then with a blob of about 1 MB written on it each cycle. It
 * prints the heap in use after each cycle of each phase, once collected.
 */
const HEAP_SOURCE = [
	'import slothlet from "@cldmv/slothlet";',
	"const [base, mode, runtime, permissions, reloadKind] = process.argv.slice(2);",
	'const rules = [{ caller: "tree.**", target: "tree.**", effect: "allow" }];',
	"const permissionsConfig =",
	'\tpermissions === "allow" ? { mode: "on", policy: "allow", rules: [] } : permissions === "deny" ? { mode: "on", policy: "deny", owner: true, rules } : undefined;',
	"const settle = async (api) => {",
	"\tawait api.tree;",
	"\tawait api.tree.first;",
	"\tawait api.tree.first.cns;",
	"};",
	"const api = await slothlet({ mode, runtime, base, silent: true, api: { collision: { override: true } }, ...(permissionsConfig ? { permissions: permissionsConfig } : {}) });",
	"await settle(api);",
	"const phases = {};",
	'for (const phase of ["none", "write"]) {',
	"\tconst heap = (phases[phase] = []);",
	"\tfor (let cycle = 0; cycle < 12; cycle++) {",
	'\t\tawait api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: "replace" } });',
	"\t\tawait settle(api);",
	'\t\tif (phase === "write") api.tree.first.cns.blob = "x".repeat(1 << 20) + cycle;',
	'\t\tawait api.slothlet.reload(reloadKind === "keep" ? { instance: "keep" } : undefined);',
	"\t\tawait settle(api);",
	'\t\tawait api.slothlet.api.remove("m1");',
	"\t\tawait settle(api);",
	"\t\tfor (let pass = 0; pass < 4; pass++) {",
	"\t\t\tglobalThis.gc();",
	"\t\t\tawait new Promise((resolve) => setImmediate(resolve));",
	"\t\t}",
	"\t\theap.push(process.memoryUsage().heapUsed);",
	"\t}",
	"}",
	"process.stdout.write(JSON.stringify({ ...phases, blob: api.tree.first.cns.blob === undefined }));",
	"await api.slothlet.shutdown();",
	""
].join("\n");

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
	for (const tag of ["1", "2"]) {
		const folder = path.join(root, `w${tag}`, "first");
		mkdirSync(folder, { recursive: true });
		writeFileSync(path.join(folder, "cns.mjs"), `export default function () {\n\treturn "w${tag}";\n}\n`);
		writeFileSync(path.join(folder, `wr${tag}.mjs`), writerSource(tag));
	}
	const namespaceFolder = path.join(root, "n1", "first");
	mkdirSync(path.join(namespaceFolder, "cns"), { recursive: true });
	writeFileSync(path.join(namespaceFolder, "cns", "extra1.mjs"), 'export function extra1() {\n\treturn "e1";\n}\n');
	writeFileSync(path.join(namespaceFolder, "wr1.mjs"), writerSource("1", "wr1"));
	writeFileSync(path.join(namespaceFolder, "pad1.mjs"), 'export function pad1() {\n\treturn "p";\n}\n');
	gatedBase = path.join(root, "gated");
	mkdirSync(path.join(gatedBase, "tree", "first", "cns"), { recursive: true });
	writeFileSync(
		path.join(gatedBase, "tree", "first", "cns", "cns.mjs"),
		'export default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n'
	);
	writeFileSync(path.join(gatedBase, "tree", "first", "deep.mjs"), 'export function deep() {\n\treturn "deep";\n}\n');
	// A root file that holds a build of the tree while the test keeps a gate on it: a reload reads it again.
	writeFileSync(
		path.join(gatedBase, "gate.mjs"),
		'const wait = globalThis[Symbol.for("remove-replacing-node-writes.gate")];\nif (wait) await wait();\nexport function gate() {\n\treturn "gate";\n}\n'
	);
	writeFileSync(path.join(root, "child.mjs"), CHILD_SOURCE);
	writeFileSync(path.join(root, "heap.mjs"), HEAP_SOURCE);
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
 * What a node reads as: what calling it answers, the members it lists in its own order (leaving out a function's own
 * `length`, `name` and `prototype`), and each of them by its descriptor, as {@link read} reads `tree.first.cns`.
 * @param {Function} node - The node.
 * @returns {{call: unknown, keys: string[], members: object}} The reading.
 */
function readNode(node) {
	let call;
	try {
		call = node();
	} catch (error) {
		call = `throws ${error?.code ?? error?.message}`;
	}
	const keys = [];
	const members = {};
	for (const key of Reflect.ownKeys(node)) {
		if (typeof key !== "string" || key === "length" || key === "name" || key === "prototype") continue;
		keys.push(key);
		const descriptor = Object.getOwnPropertyDescriptor(node, key);
		if ("value" in descriptor) {
			const value = typeof descriptor.value === "function" ? `fn:${descriptor.value()}` : descriptor.value;
			members[key] = { value, writable: descriptor.writable, enumerable: descriptor.enumerable };
		} else members[key] = { get: node[key], set: typeof descriptor.set, enumerable: descriptor.enumerable };
	}
	return { call, keys, members };
}

/**
 * What `tree.first` lists, in its order, with what `tree.first.cns` and its `y` read as, members in their order.
 * @param {object} api - The api.
 * @returns {Promise<object>} The reading.
 */
async function readAll(api) {
	await settle(api);
	const cns = api.tree.first.cns;
	return { first: Object.keys(api.tree.first), cns: readNode(cns), y: typeof cns.y === "function" ? readNode(cns.y) : cns.y };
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

	/**
	 * Read the twin of a row by {@link readAll}: a fresh instance that makes only the given steps.
	 * @param {(api: object) => Promise<void>} [steps] - The steps.
	 * @returns {Promise<object>} The reading.
	 */
	async function twinAll(steps) {
		const api = await make();
		try {
			if (steps) await steps(api);
			return await readAll(api);
		} finally {
			await api.slothlet.shutdown();
		}
	}

	/**
	 * Run the steps on a fresh instance and read it by {@link readAll}.
	 * @param {(api: object) => Promise<void>} steps - The steps.
	 * @returns {Promise<object>} The reading.
	 */
	async function stepsAll(steps) {
		const api = await make();
		try {
			await steps(api);
			return await readAll(api);
		} finally {
			await api.slothlet.shutdown();
		}
	}

	/**
	 * Add a module at `tree.first` under a collision mode and wait for `tree.first.cns`.
	 * @param {object} api - The api.
	 * @param {string} id - The module ID.
	 * @param {string|object} source - The folder, or an inline module.
	 * @param {string|object} collision - The mode, or the collision options.
	 * @returns {Promise<void>}
	 */
	async function addAt(api, id, source, collision) {
		await api.slothlet.api.add("tree.first", source, { id, collision: typeof collision === "string" ? { mode: collision } : collision });
		await settle(api);
	}

	/**
	 * Assign `y.<key>` on `tree.first.cns` as the host.
	 * @param {object} api - The api.
	 * @param {string} key - The member.
	 * @returns {void}
	 */
	const writeY = (api, key) => {
		api.tree.first.cns.y[key] = 1;
	};

	describe(`removing an add brings back the function and members the remaining adds leave below a member (#1446) - ${name}`, () => {
		const ROWS = [
			[
				"merge-replace m1 and m2, removing m1 then m2",
				async (api) => writeY(api, "w0"),
				async (api) => {
					writeY(api, "w0");
					await addAt(api, "m1", ADDS.file("mh"), "merge-replace");
					writeY(api, "w1");
					await addAt(api, "m2", ADDS.file("mi"), "merge-replace");
					writeY(api, "w2");
					await api.slothlet.api.remove("m1");
					await api.slothlet.api.remove("m2");
				}
			],
			[
				"merge-replace m1 and m2, removing m2 then m1",
				async (api) => writeY(api, "w0"),
				async (api) => {
					writeY(api, "w0");
					await addAt(api, "m1", ADDS.file("mh"), "merge-replace");
					writeY(api, "w1");
					await addAt(api, "m2", ADDS.file("mi"), "merge-replace");
					writeY(api, "w2");
					await api.slothlet.api.remove("m2");
					await api.slothlet.api.remove("m1");
				}
			],
			[
				"merge-replace m1, merge m2, removing m1",
				async (api) => {
					writeY(api, "w0");
					await addAt(api, "m2", ADDS.file("mi"), "merge");
				},
				async (api) => {
					writeY(api, "w0");
					await addAt(api, "m1", ADDS.file("mh"), "merge-replace");
					writeY(api, "w1");
					await addAt(api, "m2", ADDS.file("mi"), "merge");
					writeY(api, "w2");
					await api.slothlet.api.remove("m1");
				}
			],
			[
				"merge m1, merge-replace m2, removing m2",
				async (api) => {
					writeY(api, "w0");
					await addAt(api, "m1", ADDS.file("mh"), "merge");
					writeY(api, "w1");
				},
				async (api) => {
					writeY(api, "w0");
					await addAt(api, "m1", ADDS.file("mh"), "merge");
					writeY(api, "w1");
					await addAt(api, "m2", ADDS.file("mi"), "merge-replace");
					writeY(api, "w2");
					await api.slothlet.api.remove("m2");
				}
			],
			[
				"replace m1, merge-replace m2, removing m1",
				async (api) => {
					writeY(api, "w0");
					await addAt(api, "m2", ADDS.file("mi"), "merge-replace");
					writeY(api, "w2");
				},
				async (api) => {
					writeY(api, "w0");
					await addAt(api, "m1", ADDS.file("mh"), "replace");
					writeY(api, "w1");
					await addAt(api, "m2", ADDS.file("mi"), "merge-replace");
					writeY(api, "w2");
					await api.slothlet.api.remove("m1");
				}
			]
		];
		for (const [label, twinSteps, steps] of ROWS) {
			it(`reads y as the twin does: ${label}`, async () => {
				expect(await stepsAll(steps)).toEqual(await twinAll(twinSteps));
			});
		}
	});

	describe(`removing a replacing add over a namespace merged into the base node gives the base node back (#1446) - ${name}`, () => {
		/**
		 * The base node written on by the host and the base module's code, a merge-replace add merging a namespace `cns`
		 * into it, written on by the host and the add's code.
		 * @param {object} api - The api.
		 * @returns {Promise<void>}
		 */
		const mergedBase = async (api) => {
			hostWrite(api, "0");
			expect(await api.bw()).toBe("written");
			await addAt(api, "m1", ADDS.file("n1"), "merge-replace");
			hostWrite(api, "1");
			expect(await api.tree.first.wr1()).toBe("written");
		};
		const replaceOver = async (api) => {
			await addAt(api, "m2", ADDS.file("w2"), "replace");
			hostWrite(api, "2");
			expect(await api.tree.first.wr2()).toBe("written");
		};
		// m1's code created k_1, kne_1, kro_1 and the accessor kacc_1, which go with it.
		const baseOnly = async (api) => {
			hostWrite(api, "0");
			expect(await api.bw()).toBe("written");
			hostWrite(api, "1");
		};
		for (const [label, order, twinSteps] of [
			["removing m2", ["m2"], mergedBase],
			["removing m1 then m2", ["m1", "m2"], baseOnly],
			["removing m2 then m1", ["m2", "m1"], baseOnly]
		]) {
			it(`reads as the twin does: ${label}`, async () => {
				const actual = await stepsAll(async (api) => {
					await mergedBase(api);
					await replaceOver(api);
					for (const moduleID of order) await api.slothlet.api.remove(moduleID);
				});
				expect(actual).toEqual(await twinAll(twinSteps));
			});
		}
	});

	describe(`a write made on the base node stays through a replacing add made while a full reload builds, and that add's removal (#1446) - ${name}`, () => {
		/**
		 * An instance on the gated fixture with `tree.first.cns` loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function makeGated() {
			const api = await slothlet({ ...config, base: gatedBase, silent: true, api: { collision: { override: true } } });
			await settle(api);
			return api;
		}

		const runWrite = (api) =>
			api.slothlet.context.run.self({}, () => {
				api.tree.first.cns.h1 = 1;
			});

		for (const reloadFirst of [true, false])
			for (const addWhen of ["while the reload builds", "before the reload starts"]) {
				it(`keeps h1 written in a held run, the add made ${addWhen}, the reload awaited ${reloadFirst ? "before" : "after"} the run ends`, async () => {
					const twinApi = await makeGated();
					let expected;
					try {
						await runWrite(twinApi);
						expected = await readAll(twinApi);
					} finally {
						await twinApi.slothlet.shutdown();
					}
					expect(expected.cns.members.h1).toEqual({ value: 1, writable: true, enumerable: true });
					const api = await makeGated();
					try {
						let openRun;
						const runGate = new Promise((resolve) => (openRun = resolve));
						const ran = api.slothlet.context.run.self({}, () => {
							api.tree.first.cns.h1 = 1;
							return runGate;
						});
						let openBuild;
						const buildGate = new Promise((resolve) => (openBuild = resolve));
						let entered;
						const inBuild = new Promise((resolve) => (entered = resolve));
						globalThis[GATE] = () => {
							entered();
							return buildGate;
						};
						const addM1 = () => api.slothlet.api.add("tree.first", ADDS.inline("f1"), { id: "m1", collision: { mode: "replace" } });
						let added = addWhen === "before the reload starts" ? addM1() : null;
						const reloaded = api.slothlet.reload();
						await inBuild;
						if (added === null) added = addM1();
						await added;
						delete globalThis[GATE];
						openBuild();
						if (reloadFirst) {
							await reloaded;
							openRun();
							await ran;
						} else {
							openRun();
							await ran;
							await reloaded;
						}
						await settle(api);
						await api.slothlet.api.remove("m1");
						expect(await readAll(api)).toEqual(expected);
					} finally {
						delete globalThis[GATE];
						await api.slothlet.shutdown();
					}
				});
			}
	});

	describe(`a write made on the node a replacing add takes the place of while a full reload builds stays through the add's removal (#1446) - ${name}`, () => {
		/**
		 * Write on `tree.first` as the host: an assigned member, a read-only one and one that does not list.
		 * @param {object} api - The api.
		 * @returns {void}
		 */
		const writeFirst = (api) => {
			const node = api.tree.first;
			node.wd = 1;
			Object.defineProperty(node, "wro", { value: "r", writable: false, enumerable: true, configurable: true });
			Object.defineProperty(node, "wne", { value: "n", writable: true, enumerable: false, configurable: true });
		};

		it("keeps the writes on tree.first made while the reload builds after the replacing add made then is removed", async () => {
			const makeGated = async () => {
				const api = await slothlet({ ...config, base: gatedBase, silent: true, api: { collision: { override: true } } });
				await settle(api);
				return api;
			};
			const twinApi = await makeGated();
			let expected;
			try {
				writeFirst(twinApi);
				expected = { first: readNode(twinApi.tree.first), all: await readAll(twinApi) };
			} finally {
				await twinApi.slothlet.shutdown();
			}
			expect(expected.first.members.wro).toEqual({ value: "r", writable: false, enumerable: true });
			const api = await makeGated();
			try {
				let openBuild;
				const buildGate = new Promise((resolve) => (openBuild = resolve));
				let entered;
				const inBuild = new Promise((resolve) => (entered = resolve));
				globalThis[GATE] = () => {
					entered();
					return buildGate;
				};
				const reloaded = api.slothlet.reload();
				await inBuild;
				writeFirst(api);
				await api.slothlet.api.add("tree.first", ADDS.inline("f1"), { id: "m1", collision: { mode: "replace" } });
				delete globalThis[GATE];
				openBuild();
				await reloaded;
				await settle(api);
				await api.slothlet.api.remove("m1");
				expect({ first: readNode(api.tree.first), all: await readAll(api) }).toEqual(expected);
			} finally {
				delete globalThis[GATE];
				await api.slothlet.shutdown();
			}
		});
	});

	describe(`a write made on the node a replacing add takes over goes off the api with it and comes back (#1446) - ${name}`, () => {
		/**
		 * Write on `tree.first` as the host: an assigned member, a read-only one and one that does not list.
		 * @param {object} api - The api.
		 * @param {string} tag - The letter the members are named with.
		 * @returns {void}
		 */
		const writeNode = (api, tag) => {
			const node = api.tree.first;
			node[`wd${tag}`] = 1;
			Object.defineProperty(node, `wro${tag}`, { value: "r", writable: false, enumerable: true, configurable: true });
			Object.defineProperty(node, `wne${tag}`, { value: "n", writable: true, enumerable: false, configurable: true });
		};
		/**
		 * What `tree.first` reads as after the steps.
		 * @param {(api: object) => Promise<void>} steps - The steps.
		 * @returns {Promise<object>} The reading.
		 */
		const reading = async (steps) => {
			const api = await slothlet({ ...config, base, silent: true, api: { collision: { override: true } } });
			try {
				await settle(api);
				await steps(api);
				await api.tree.first;
				return readNode(api.tree.first);
			} finally {
				await api.slothlet.shutdown();
			}
		};
		const add = (api, id) => api.slothlet.api.add("tree.first", ADDS.inline(`f${id}`), { id, collision: { mode: "replace" } });
		const RELOAD_STEPS = [
			["no reload", async () => {}],
			["a reload by path", (api) => api.slothlet.api.reload("tree.first")],
			["a full reload", (api) => api.slothlet.reload()],
			["a full reload that keeps the instance ID", (api) => api.slothlet.reload({ instance: "keep" })]
		];
		for (const [label, reload] of RELOAD_STEPS) {
			it(`takes the writes off with the node and gives them back with it: one add, ${label}`, async () => {
				const onlyAdd = await reading((api) => add(api, "m1"));
				const onlyWrites = await reading(async (api) => writeNode(api, "0"));
				let standing;
				const after = await reading(async (api) => {
					writeNode(api, "0");
					await add(api, "m1");
					await reload(api);
					await api.tree.first;
					standing = readNode(api.tree.first);
					await api.slothlet.api.remove("m1");
				});
				expect({ standing, after }).toEqual({ standing: onlyAdd, after: onlyWrites });
			});

			it(`gives the writes back when the add is removed by its path and ID: one add, ${label}`, async () => {
				const onlyWrites = await reading(async (api) => writeNode(api, "0"));
				const after = await reading(async (api) => {
					writeNode(api, "0");
					await add(api, "m1");
					writeNode(api, "1");
					await reload(api);
					await api.tree.first;
					await api.slothlet.api.remove("tree.first", "m1");
				});
				expect(after).toEqual(onlyWrites);
			});

			for (const order of [
				["m1", "m2"],
				["m2", "m1"]
			]) {
				it(`gives each write back with the node it was made on: two adds, ${label}, removing ${order.join(" then ")}`, async () => {
					const other = order[1];
					const expectedFirst = await reading(async (api) => {
						writeNode(api, "0");
						await add(api, other);
						writeNode(api, other.slice(1));
					});
					const expectedLast = await reading(async (api) => writeNode(api, "0"));
					let first;
					const last = await reading(async (api) => {
						writeNode(api, "0");
						await add(api, "m1");
						writeNode(api, "1");
						await add(api, "m2");
						writeNode(api, "2");
						await reload(api);
						await api.tree.first;
						await api.slothlet.api.remove(order[0]);
						await api.tree.first;
						first = readNode(api.tree.first);
						await api.slothlet.api.remove(other);
					});
					expect({ first, last }).toEqual({ first: expectedFirst, last: expectedLast });
				});
			}
		}
	});

	describe(`a full reload keeps what was written below a replacing add's node with that node (#1446) - ${name}`, () => {
		for (const [label, reload] of RELOADS.slice(0, 2)) {
			it(`gives m1's y back without m2's write after replace m1, replace m2, ${label} and m2's removal`, async () => {
				const addM1 = async (api) => {
					await addAt(api, "m1", ADDS.file("mh"), "replace");
					writeY(api, "w1");
				};
				const actual = await stepsAll(async (api) => {
					await addM1(api);
					await addAt(api, "m2", ADDS.file("mi"), "replace");
					writeY(api, "w2");
					await reload(api);
					await settle(api);
					await api.slothlet.api.remove("m2");
				});
				expect(actual).toEqual(await twinAll(addM1));
			});

			it(`gives the base y back without m1's writes after replace m1, merge m2, ${label} and m1's removal`, async () => {
				const actual = await stepsAll(async (api) => {
					writeY(api, "w0");
					await addAt(api, "m1", ADDS.file("mh"), "replace");
					writeY(api, "w1");
					await addAt(api, "m2", ADDS.file("mi"), "merge");
					writeY(api, "w2");
					await reload(api);
					await settle(api);
					await api.slothlet.api.remove("m1");
				});
				expect(actual).toEqual(
					await twinAll(async (api) => {
						writeY(api, "w0");
						await addAt(api, "m2", ADDS.file("mi"), "merge");
					})
				);
			});
		}
	});

	describe(`an accessor a module's code defines on a node is that module's own, as a value it creates is (#1446) - ${name}`, () => {
		it("takes the accessor off when its path is removed, and leaves the node it was on", async () => {
			const api = await slothlet({ ...config, base, silent: true, api: { collision: { override: true } } });
			try {
				await settle(api);
				await addAt(api, "m1", ADDS.file("w1"), "merge");
				expect(await api.tree.first.wr1()).toBe("written");
				await api.slothlet.api.remove("tree.first.cns.kacc_1");
				const node = api.tree.first.cns;
				expect({ accessor: "kacc_1" in node, value: node.k_1, call: node(), y: node.y() }).toEqual({
					accessor: false,
					value: 1,
					call: "cns",
					y: "cy"
				});
			} finally {
				await api.slothlet.shutdown();
			}
		});

		for (const [label, reload] of [["no reload", async () => {}], ...RELOADS.slice(0, 2)]) {
			it(`records the module as the owner of both, with ${label}`, async () => {
				const api = await slothlet({ ...config, base, silent: true, api: { collision: { override: true } }, diagnostics: true });
				try {
					await settle(api);
					await addAt(api, "m1", ADDS.file("w1"), "merge");
					expect(await api.tree.first.wr1()).toBe("written");
					await reload(api);
					await settle(api);
					const ownersOf = (member) => [...(api.slothlet.diag.owner.get(`tree.first.cns.${member}`) ?? [])];
					expect({ value: ownersOf("k_1"), accessor: ownersOf("kacc_1") }).toEqual({ value: ["m1"], accessor: ["m1"] });
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}
	});

	describe(`what a module's code created on a node goes with the module, whichever is removed first (#1446) - ${name}`, () => {
		const addW1 = async (api, mode) => {
			await addAt(api, "m1", ADDS.file("w1"), mode);
			expect(await api.tree.first.wr1()).toBe("written");
		};
		const addW2 = async (api, mode, written = true) => {
			await addAt(api, "m2", ADDS.file("w2"), mode);
			if (written) expect(await api.tree.first.wr2()).toBe("written");
		};
		// What each removal leaves: the remaining adds with what their code wrote on a node that stands. What a removed
		// module's code created goes with it, an accessor it defined too.
		const TWINS = {
			"merge/merge": {
				m1: async (api) => addW2(api, "merge"),
				m2: async (api) => addW1(api, "merge"),
				both: undefined
			},
			"merge/replace": {
				m1: async (api) => addW2(api, "replace"),
				m2: async (api) => addW1(api, "merge"),
				both: undefined
			},
			"merge-replace/merge": {
				m1: async (api) => addW2(api, "merge", false),
				m2: async (api) => addW1(api, "merge-replace"),
				both: undefined
			}
		};
		for (const [modes, twins] of Object.entries(TWINS)) {
			const [m1Mode, m2Mode] = modes.split("/");
			for (const order of [["m1"], ["m2"], ["m1", "m2"], ["m2", "m1"]]) {
				it(`reads as the twin does under ${modes}, removing ${order.join(" then ")}`, async () => {
					const actual = await stepsAll(async (api) => {
						await addW1(api, m1Mode);
						await addW2(api, m2Mode);
						for (const moduleID of order) await api.slothlet.api.remove(moduleID);
					});
					expect(actual).toEqual(await twinAll(order.length === 2 ? twins.both : twins[order[0]]));
				});
			}
		}
	});

	describe(`each member keeps its descriptor and place through a reload by path and a removal under a replacing add (#1446) - ${name}`, () => {
		it("keeps the read-only members and accessors of the base node and a merge-replace add's node through a reload by path", async () => {
			const steps = async (api) => {
				hostWrite(api, "0");
				await addAt(api, "m1", ADDS.file("mh"), "merge-replace");
				hostWrite(api, "1");
			};
			const actual = await stepsAll(async (api) => {
				await steps(api);
				await api.slothlet.api.reload("tree.first");
			});
			expect(actual).toEqual(await twinAll(steps));
		});

		const replaceM2 = async (api) => {
			await addAt(api, "m2", ADDS.file("w2"), "replace");
			hostWrite(api, "2");
			expect(await api.tree.first.wr2()).toBe("written");
		};

		it("leaves m2's node as written after removing a merge-replace m1 under it", async () => {
			const actual = await stepsAll(async (api) => {
				await addAt(api, "m1", ADDS.file("w1"), "merge-replace");
				expect(await api.tree.first.wr1()).toBe("written");
				await replaceM2(api);
				await api.slothlet.api.remove("m1");
			});
			expect(actual).toEqual(await twinAll(replaceM2));
		});

		it("gives the base node back with the host's members after merge m1, replace m2, removing m2 then m1", async () => {
			const actual = await stepsAll(async (api) => {
				hostWrite(api, "0");
				await addAt(api, "m1", ADDS.file("w1"), "merge");
				expect(await api.tree.first.wr1()).toBe("written");
				await replaceM2(api);
				await api.slothlet.api.remove("m2");
				await api.slothlet.api.remove("m1");
			});
			expect(actual).toEqual(
				await twinAll(async (api) => {
					hostWrite(api, "0");
				})
			);
		});
	});

	describe(`members come back in the places they had (#1446) - ${name}`, () => {
		/**
		 * Define and assign members on `tree.first.cns` in turn.
		 * @param {object} api - The api.
		 * @returns {void}
		 */
		const interleaved = (api) => {
			const node = api.tree.first.cns;
			Object.defineProperty(node, "d_a", { value: 1, writable: true, enumerable: true, configurable: true });
			node.s_b = 2;
			Object.defineProperty(node, "d_c", { value: 3, writable: false, enumerable: true, configurable: true });
			node.s_d = 4;
		};

		it("lists tree.first as the twin does after a forced add there is removed", async () => {
			const actual = await stepsAll(async (api) => {
				await addAt(api, "m1", ADDS.inline("f1"), { force: true });
				await api.slothlet.api.remove("m1");
			});
			const expected = await twinAll();
			expect(expected.first).toEqual(["deep", "cns"]);
			expect(actual).toEqual(expected);
		});

		for (const [label, reload] of RELOADS) {
			it(`keeps members defined and assigned in turn in their order through ${label}`, async () => {
				const actual = await stepsAll(async (api) => {
					interleaved(api);
					await reload(api);
				});
				const expected = await twinAll(async (api) => interleaved(api));
				expect(expected.cns.keys).toEqual(["y", "d_a", "s_b", "d_c", "s_d"]);
				expect(actual).toEqual(expected);
			});
		}

		/**
		 * Assign members on `tree.first.cns` under names around the largest array index, in turn with others.
		 * @param {object} api - The api.
		 * @returns {void}
		 */
		const largeNames = (api) => {
			const node = api.tree.first.cns;
			node.a = 1;
			node["4294967295"] = 2;
			node.b = 3;
			node["4294967296"] = 4;
			node["7"] = 5;
		};

		it("keeps members named 4294967295 and 4294967296 in their places after a replacing add is removed", async () => {
			const actual = await stepsAll(async (api) => {
				largeNames(api);
				await addAt(api, "m1", ADDS.inline("f1"), "replace");
				await api.slothlet.api.remove("m1");
			});
			const expected = await twinAll(async (api) => largeNames(api));
			expect(expected.cns.keys).toEqual(["7", "y", "a", "4294967295", "b", "4294967296"]);
			expect(actual).toEqual(expected);
		});

		for (const mode of ["merge", "merge-replace", "replace"]) {
			it(`keeps a member named 4294967295 in its place when a removed ${mode} add's node gives back members of two modules`, async () => {
				// A module's member stands between the host's writes, so giving the node back has members to put in their places.
				const mixed = async (api) => {
					api.tree.first.cns.a = 1;
					api.tree.first.cns["4294967295"] = 2;
					await api.slothlet.api.add("tree.first.cns", { z: () => "z" }, { id: "mz", collision: { mode: "merge" } });
					await settle(api);
					api.tree.first.cns.b = 3;
				};
				const actual = await stepsAll(async (api) => {
					await mixed(api);
					await api.slothlet.api.add("tree.first.cns", { f2: () => "f2" }, { id: "m1", collision: { mode } });
					await settle(api);
					await api.slothlet.api.remove("m1");
				});
				const expected = await twinAll(mixed);
				expect(expected.cns.keys).toEqual(["y", "a", "4294967295", "z", "b"]);
				expect(actual).toEqual(expected);
			});
		}

		for (const [label, reload] of RELOADS) {
			it(`keeps members named 4294967295 and 4294967296 in their places through ${label}`, async () => {
				const actual = await stepsAll(async (api) => {
					largeNames(api);
					await reload(api);
				});
				expect(actual).toEqual(await twinAll(async (api) => largeNames(api)));
			});
		}
	});

	describe(`the host's change in a run open across a full reload reaches the instance (#1446) - ${name}`, () => {
		for (const [label, reload] of RELOADS.slice(0, 2)) {
			it(`keeps h1 written in a run after ${label} that started while the run was open`, async () => {
				const actual = await stepsAll(async (api) => {
					let openRun;
					const runGate = new Promise((resolve) => (openRun = resolve));
					const ran = api.slothlet.context.run.self({}, async () => {
						await runGate;
						api.tree.first.cns.h1 = 1;
					});
					await reload(api);
					openRun();
					await ran;
				});
				expect(actual).toEqual(
					await twinAll(async (api) => {
						api.tree.first.cns.h1 = 1;
					})
				);
			});

			it(`keeps h written in a run that made an add first, after ${label} that started while the run was open`, async () => {
				let inRun;
				const actual = await stepsAll(async (api) => {
					let openRun;
					const runGate = new Promise((resolve) => (openRun = resolve));
					const ran = api.slothlet.context.run.self({}, async () => {
						await api.slothlet.api.add("extra", { exports: { e: () => "e" } }, { id: "mx" });
						await runGate;
						api.tree.first.cns.h = 1;
						await settle(api);
						inRun = api.tree.first.cns.h;
					});
					await reload(api);
					openRun();
					await ran;
				});
				expect({ inRun, h: actual.cns.members.h ?? null }).toEqual({ inRun: 1, h: { value: 1, writable: true, enumerable: true } });
			});
		}
	});
}

describe("an add made while a held run is open, then removed, keeps the host's write in the run (#1446) - in a plain process", () => {
	for (const mode of ["eager", "lazy"])
		for (const runtime of ["async", "live"])
			for (const permissions of ["off", "allow", "deny"])
				for (const collision of ["replace", "merge-replace"]) {
					const configName = `${mode}/${runtime}/permissions ${permissions === "off" ? "off" : `on (${permissions})`}`;
					it(`keeps h1 written in the run, ${configName}, ${collision}`, () => {
						const args = ["--conditions=slothlet-dev", path.join(root, "child.mjs"), base, mode, collision, runtime, permissions];
						const result = spawnSync(process.execPath, args, {
							cwd: process.cwd(),
							env: process.env,
							encoding: "utf8",
							timeout: 120000
						});
						expect(result.status, result.stderr).toBe(0);
						expect(JSON.parse(result.stdout)).toEqual({ h1: 1, call: "cns" });
					});
				}
});

describe("cycles of adding, writing on the add's node, reloading and removing the add keep nothing written (#1446) - in a plain process", () => {
	for (const mode of ["eager", "lazy"])
		for (const runtime of ["async", "live"])
			for (const permissions of ["off", "allow", "deny"])
				for (const reloadKind of ["full", "keep"]) {
					const configName = `${mode}/${runtime}/permissions ${permissions === "off" ? "off" : `on (${permissions})`}`;
					it(`holds the heap steady, ${configName}, ${reloadKind === "keep" ? "a reload that keeps the instance ID" : "a full reload"}`, () => {
						const args = [
							"--expose-gc",
							"--conditions=slothlet-dev",
							path.join(root, "heap.mjs"),
							base,
							mode,
							runtime,
							permissions,
							reloadKind
						];
						const result = spawnSync(process.execPath, args, { cwd: process.cwd(), env: process.env, encoding: "utf8", timeout: 240000 });
						expect(result.status, result.stderr).toBe(0);
						const { none, write, blob } = JSON.parse(result.stdout);
						expect(blob).toBe(true);
						// Each phase from its fourth cycle on, once warmed up: a blob a cycle kept adds a megabyte a cycle to what the
						// cycles with nothing written keep.
						const grown = (heap) => heap[heap.length - 1] - heap[3];
						expect(grown(write) - grown(none), JSON.stringify({ none, write })).toBeLessThan(1024 * 1024);
					});
				}
});
