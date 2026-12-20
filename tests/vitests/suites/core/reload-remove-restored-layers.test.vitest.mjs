/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-remove-restored-layers.test.vitest.mjs
 *	@Date: 2026-12-19T18:37:03-08:00 (1797734223)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:46:14-08:00 (1797738374)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A removal puts back the node that stood before the removed module's add, with what code wrote on it,
 * and a reload after the removal keeps that answer (#1446, #1449, #1527, #1693).
 *
 * @description
 * Each row compares the api after the steps with a twin: the same node read at the point the steps return to. Removing
 * a module undoes its add, so after `remove("m2")` the node reads as it read just before `m2` was added: the function it
 * answered, the members of the layers it merged, and each member code wrote on it with its own descriptor (a writable
 * member that does not list, a read-only one, an accessor). A reload after the removal reads the same, in eager and lazy
 * mode alike, once every node on the path is awaited.
 *
 * - Merged layers: `m1` merges a function into the base node (the base's function stays), code writes on the node, and
 *   `m2` replaces it. Removing `m2` gives back the base's function, its member `y` and the writes.
 * - Descriptors: `m1` replaces the base node and code defines members on `m1`'s node; `m2` replaces that node and is
 *   removed. A member removed with only a merged share taken off (`m2` merges a namespace into the node) keeps its
 *   descriptor too.
 * - Order: `m1` replaces the base node, code writes on it, `m2` replaces it, and both are removed. The base node comes
 *   back without the writes, whichever module goes first: the writes were made on `m1`'s node, which its removal takes off.
 * - Concurrent adds: two `merge-replace` adds under one module ID, at `tree.first` and `tree.second`, both held while they
 *   load their files, record what each did at its own members only.
 * - Reload: after removing the modules that replaced a node, a reload (full, keeping the instance ID, or by path) gives
 *   the base node back with its function, in lazy mode as in eager mode.
 *
 * Fixture (written at run time): `api/tree/first/cns/cns.mjs` (a default function answering "cns" and a named export
 * `y`), `api/tree/first/deep.mjs`, `api/tree/second/cns.mjs` (a default function answering "s"), and the folders
 * `held/a` and `held/b`: each a `cns.mjs` whose file reports that it began loading and waits for the row to let it finish
 * (a default function answering "a" or "b"), and another file beside it.
 *
 * @module tests/vitests/suites/core/reload-remove-restored-layers
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

let root = null;
let base = null;
let held = null;

/** The global the held fixture files report their arrival on and wait on while they load. */
const GATE = "__slothletReloadRemoveLayersGates";

beforeAll(() => {
	root = makeTestTmpDirSync("reload-remove-restored-layers");
	base = path.join(root, "api");
	mkdirSync(path.join(base, "tree", "first", "cns"), { recursive: true });
	mkdirSync(path.join(base, "tree", "second"), { recursive: true });
	writeFileSync(
		path.join(base, "tree", "first", "cns", "cns.mjs"),
		'export default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n'
	);
	writeFileSync(path.join(base, "tree", "first", "deep.mjs"), 'export function deep() {\n\treturn "deep";\n}\n');
	writeFileSync(path.join(base, "tree", "second", "cns.mjs"), 'export default function () {\n\treturn "s";\n}\n');
	held = path.join(root, "held");
	for (const name of ["a", "b"]) {
		mkdirSync(path.join(held, name), { recursive: true });
		writeFileSync(
			path.join(held, name, "cns.mjs"),
			`globalThis.${GATE}.${name}.arrived();\nawait globalThis.${GATE}.${name}.open;\nexport default function () {\n\treturn "${name}";\n}\n`
		);
		writeFileSync(path.join(held, name, `other${name}.mjs`), `export default function () {\n\treturn "other${name}";\n}\n`);
	}
});

afterAll(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

/** The configurations every row runs under: eager and lazy, async and live, permissions off and on. */
const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of ["off", "on"])
			CONFIGS.push({
				name: `${mode}/${runtime}/permissions ${permissions}`,
				config: {
					mode,
					runtime,
					...(permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
				}
			});

/**
 * The reloads the rows make after a removal.
 * @type {Array<[string, (api: object) => Promise<unknown>]>}
 */
const RELOADS = [
	["a full reload", (api) => api.slothlet.reload()],
	["a full reload that keeps the instance ID", (api) => api.slothlet.reload({ instance: "keep" })],
	["a reload by path", (api) => api.slothlet.api.reload("tree.first")]
];

/**
 * The full reloads among {@link RELOADS}.
 * @type {Array<[string, (api: object) => Promise<unknown>]>}
 */
const FULL_RELOADS = RELOADS.slice(0, 2);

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
 * Write onto `tree.first.cns` as code would: an assigned `x`, a writable member that does not list (`ne`), a read-only
 * one (`ro`) and an accessor (`acc`).
 * @param {object} api - The api.
 * @returns {void}
 */
function write(api) {
	const node = api.tree.first.cns;
	node.x = 1;
	Object.defineProperty(node, "ne", { value: "n", writable: true, enumerable: false, configurable: true });
	Object.defineProperty(node, "ro", { value: "r", writable: false, enumerable: true, configurable: true });
	Object.defineProperty(node, "acc", {
		get() {
			return "g";
		},
		enumerable: true,
		configurable: true
	});
}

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

	describe(`a removal over a node a merging module shares with the base (#1446) - ${name}`, () => {
		for (const m2Mode of ["merge-replace", "replace"]) {
			/**
			 * `m1` merges a function into the base node, code writes on it, and `m2` replaces it.
			 * @returns {Promise<{api: object, before: object}>} The api and the node as it read before `m2`.
			 */
			async function build() {
				const api = await make();
				await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: "merge" } });
				await settle(api);
				write(api);
				const before = await read(api);
				await api.slothlet.api.add("tree.first", { exports: { cns: () => "f2" } }, { id: "m2", collision: { mode: m2Mode } });
				return { api, before };
			}

			it(`gives back the base's function, its member and the writes when an m2 added with ${m2Mode} is removed`, async () => {
				const { api, before } = await build();
				try {
					expect(before.call).toBe("cns");
					await api.slothlet.api.remove("m2");
					expect(await read(api)).toEqual(before);
				} finally {
					await api.slothlet.shutdown();
				}
			});

			// A reload by path is left out here: it builds m1's merged function over the base's, removal or not.
			for (const [label, reload] of FULL_RELOADS) {
				it(`reads the same after ${label} once an m2 added with ${m2Mode} is removed`, async () => {
					const { api, before } = await build();
					try {
						await api.slothlet.api.remove("m2");
						await reload(api);
						expect(await read(api)).toEqual(before);
					} finally {
						await api.slothlet.shutdown();
					}
				});
			}
		}
	});

	describe(`a removal gives back each member code defined with its own descriptor (#1446) - ${name}`, () => {
		for (const m1Mode of ["merge-replace", "replace"])
			for (const m2Mode of ["merge-replace", "replace"]) {
				/**
				 * `m1` replaces the base node, code defines members on `m1`'s node, and `m2` replaces it.
				 * @returns {Promise<{api: object, before: object}>} The api and the node as it read before `m2`.
				 */
				async function build() {
					const api = await make();
					await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: m1Mode } });
					await settle(api);
					write(api);
					const before = await read(api);
					await api.slothlet.api.add("tree.first", { exports: { cns: () => "f2" } }, { id: "m2", collision: { mode: m2Mode } });
					return { api, before };
				}

				it(`keeps each descriptor when m1 (${m1Mode}) comes back from under m2 (${m2Mode})`, async () => {
					const { api, before } = await build();
					try {
						expect(before.members.ne).toEqual({ value: "n", writable: true, enumerable: false });
						await api.slothlet.api.remove("m2");
						expect(await read(api)).toEqual(before);
					} finally {
						await api.slothlet.shutdown();
					}
				});

				it(`keeps each descriptor through a full reload when m1 (${m1Mode}) comes back from under m2 (${m2Mode})`, async () => {
					const { api, before } = await build();
					try {
						await api.slothlet.api.remove("m2");
						await api.slothlet.reload();
						expect(await read(api)).toEqual(before);
					} finally {
						await api.slothlet.shutdown();
					}
				});
			}

		for (const [label, reload] of RELOADS) {
			it(`keeps each descriptor through ${label} with no module removed`, async () => {
				const api = await make();
				try {
					write(api);
					const before = await read(api);
					await reload(api);
					expect(await read(api)).toEqual(before);
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}

		it("keeps each descriptor when a removal takes off only a share merged into the node", async () => {
			const api = await make();
			try {
				await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: "merge-replace" } });
				await settle(api);
				write(api);
				const before = await read(api);
				await api.slothlet.api.add("tree.first", { exports: { cns: { extra: () => "e" } } }, { id: "m2", collision: { mode: "merge" } });
				await api.slothlet.api.remove("m2");
				expect(await read(api)).toEqual(before);
			} finally {
				await api.slothlet.shutdown();
			}
		});
	});

	describe(`removing both modules gives the base node back whichever goes first (#1446) - ${name}`, () => {
		for (const m2Mode of ["merge-replace", "replace"])
			for (const order of [
				["m2", "m1"],
				["m1", "m2"]
			]) {
				/**
				 * `m1` replaces the base node, code writes on `m1`'s node, `m2` replaces it, and both are removed.
				 * @returns {Promise<{api: object, base: object}>} The api and the node as it read before `m1`.
				 */
				async function build() {
					const api = await make();
					const baseReading = await read(api);
					await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: "merge-replace" } });
					await settle(api);
					write(api);
					await api.slothlet.api.add("tree.first", { exports: { cns: () => "f2" } }, { id: "m2", collision: { mode: m2Mode } });
					await api.slothlet.api.remove(order[0]);
					await api.slothlet.api.remove(order[1]);
					return { api, base: baseReading };
				}

				it(`leaves no write of m1's node with m2 added with ${m2Mode}, removing ${order.join(" then ")}`, async () => {
					const { api, base: baseReading } = await build();
					try {
						expect(await read(api)).toEqual(baseReading);
					} finally {
						await api.slothlet.shutdown();
					}
				});

				it(`leaves no write of m1's node through a full reload with m2 added with ${m2Mode}, removing ${order.join(" then ")}`, async () => {
					const { api, base: baseReading } = await build();
					try {
						await api.slothlet.reload();
						expect(await read(api)).toEqual(baseReading);
					} finally {
						await api.slothlet.shutdown();
					}
				});
			}
	});

	describe(`two merge-replace adds under one module ID at once (#1446) - ${name}`, () => {
		it("records what each add did at its own members only", async () => {
			const api = await make();
			/**
			 * A gate a held file reports its arrival on, and waits on until the row opens it.
			 * @returns {{arrival: Promise<void>, arrived: Function, open: Promise<void>, release: Function}} The gate.
			 */
			const gate = () => {
				const made = {};
				made.arrival = new Promise((resolve) => {
					made.arrived = resolve;
				});
				made.open = new Promise((resolve) => {
					made.release = resolve;
				});
				return made;
			};
			globalThis[GATE] = { a: gate(), b: gate() };
			try {
				await api.tree.second;
				await api.tree.second.cns;
				const first = api.slothlet.api.add("tree.first", path.join(held, "a"), { id: "mc", collision: { mode: "merge-replace" } });
				const second = api.slothlet.api.add("tree.second", path.join(held, "b"), { id: "mc", collision: { mode: "merge-replace" } });
				// Both adds are under way, each loading its file, before either finishes.
				await globalThis[GATE].a.arrival;
				await globalThis[GATE].b.arrival;
				globalThis[GATE].a.release();
				await first;
				globalThis[GATE].b.release();
				await second;
				const history = resolveWrapper(api.tree).____slothlet.handlers.apiManager.state.operationHistory;
				const adds = history.filter((operation) => operation.type === "add" && operation.moduleID === "mc");
				const byPath = Object.fromEntries(
					adds.map((operation) => [
						operation.apiPath,
						operation.brought ? [...operation.brought].map(([member, record]) => [member, record.replaced]).sort() : null
					])
				);
				expect(byPath).toEqual({
					"tree.first": [
						["tree.first.cns", true],
						["tree.first.othera", true]
					],
					"tree.second": [
						["tree.second.cns", true],
						["tree.second.otherb", true]
					]
				});
				await settle(api);
				expect(api.tree.first.cns()).toBe("a");
				expect(api.tree.second.cns()).toBe("b");
			} finally {
				globalThis[GATE].a.release();
				globalThis[GATE].b.release();
				delete globalThis[GATE];
				await api.slothlet.shutdown();
			}
		});
	});

	describe(`a reload after removing the modules that replaced a node (#1449) - ${name}`, () => {
		for (const [label, reload] of RELOADS)
			for (const m1Mode of ["merge-replace", "replace"]) {
				it(`gives the base node back with its function through ${label} after removing an m1 added with ${m1Mode}`, async () => {
					const api = await make();
					try {
						const baseReading = await read(api);
						await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: m1Mode } });
						await settle(api);
						await api.slothlet.api.remove("m1");
						await reload(api);
						expect(await read(api)).toEqual(baseReading);
					} finally {
						await api.slothlet.shutdown();
					}
				});

				for (const m2Mode of ["merge-replace", "replace"])
					for (const order of [
						["m2", "m1"],
						["m1", "m2"]
					]) {
						it(`gives the base node back with its function through ${label} after removing m1 (${m1Mode}) and m2 (${m2Mode}), ${order.join(" then ")}`, async () => {
							const api = await make();
							try {
								const baseReading = await read(api);
								await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: m1Mode } });
								await settle(api);
								await api.slothlet.api.add("tree.first", { exports: { cns: () => "f2" } }, { id: "m2", collision: { mode: m2Mode } });
								await settle(api);
								await api.slothlet.api.remove(order[0]);
								await api.slothlet.api.remove(order[1]);
								await reload(api);
								expect(await read(api)).toEqual(baseReading);
							} finally {
								await api.slothlet.shutdown();
							}
						});
					}
			}
	});
}
