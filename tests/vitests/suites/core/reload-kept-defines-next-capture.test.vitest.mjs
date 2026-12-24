/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-kept-defines-next-capture.test.vitest.mjs
 *	@Date: 2026-12-23T15:06:46-08:00 (1798067206)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T15:55:03-08:00 (1798070103)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member the record keeps is findable by the next capture, however many reloads follow (#1132).
 * @description
 * A member a reload keeps is put back on the node the record outlives — a lazy node the next reload replaces — and
 * the capture of the reload after that must find it again, in exactly one way: against the built state the record
 * carries for it, or as an assigned key. The rows define or assign a host accessor and a data member the module does
 * not hold, on a folder node and on a leaf, then run a path reload, a full reload and three reloads in a row, each
 * with the member touched and untouched in between, eager and lazy, both runtimes, permissions off and on. Beside
 * them the #1132 case: a member written over one the module holds and put back to what the module has is no change,
 * and the file's value wins after the same reloads.
 *
 * Fixture (written at run time): `holder/holder.mjs` exporting `top()`, `holder/deep/inner.mjs` whose default export
 * holds the file's accessor `g` and the data member `n`, and `leaf/leaf.mjs` whose default export holds `a` and `b`.
 *
 * @module tests/vitests/suites/core/reload-kept-defines-next-capture
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-defines-next-capture");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "holder", "deep"), { recursive: true });
	mkdirSync(path.join(BASE, "leaf"), { recursive: true });
	writeFileSync(path.join(BASE, "holder", "holder.mjs"), `export function top() {\n\treturn "top";\n}\n`);
	writeFileSync(path.join(BASE, "holder", "deep", "inner.mjs"), `export default {\n\tget g() {\n\t\treturn 1;\n\t},\n\tn: 2\n};\n`);
	writeFileSync(path.join(BASE, "leaf", "leaf.mjs"), `export default {\n\ta: 1,\n\tb: 2\n};\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));
const PERMS = [
	{ name: "on", options: {} },
	{ name: "off", options: { permissions: { mode: "disabled" } } }
];

/**
 * The node shapes the rows define on: a folder node with a file below it, and a leaf whose value is the file's own
 * data. `reload` is the path a path reload names, `putBackMember`/`putBackValue` the module-held member the #1132
 * rows write over and put back.
 * @type {Array<{name: string, segments: Array<string>, reload: string, putBackMember: string, putBackValue: number}>}
 */
const NODES = [
	{ name: "folder node", segments: ["holder", "deep"], reload: "holder", putBackMember: "n", putBackValue: 2 },
	{ name: "leaf node", segments: ["leaf"], reload: "leaf", putBackMember: "a", putBackValue: 1 }
];

/**
 * The accessor descriptor the rows define, from fresh get/set functions each row owns.
 * @returns {{get: () => unknown, set: (v: unknown) => void}} The descriptor's accessors.
 */
function accessors() {
	const get = function () {
		return this._v;
	};
	const set = function (v) {
		this._v = v;
	};
	return { get, set };
}

/**
 * The node at `segments`, reached member by member.
 * @param {object} api - The api.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The node.
 */
async function nodeAt(api, segments) {
	let node = api;
	for (const segment of segments) node = await node[segment];
	return node;
}

/**
 * The reload plans: a path reload, a full reload, and three reloads in a row — path, full, path — so a member one
 * reload places is captured again by the one after it.
 * @type {Array<{name: string, steps: Array<function(object, object): Promise<void>>}>}
 */
const PLANS = [
	{
		name: "a path reload",
		steps: [
			async (api, nodeShape) => {
				await api.slothlet.api.reload(nodeShape.reload);
			}
		]
	},
	{
		name: "a full reload",
		steps: [
			async (api) => {
				await api.slothlet.reload();
			}
		]
	},
	{
		name: "three reloads in a row",
		steps: [
			async (api, nodeShape) => {
				await api.slothlet.api.reload(nodeShape.reload);
			},
			async (api) => {
				await api.slothlet.reload();
			},
			async (api, nodeShape) => {
				await api.slothlet.api.reload(nodeShape.reload);
			}
		]
	}
];

/**
 * The touch states between reloads: the member read once, or nothing read at all.
 * @type {Array<{name: string, touch: boolean}>}
 */
const TOUCHES = [
	{ name: "touched in between", touch: true },
	{ name: "untouched in between", touch: false }
];

/**
 * The defines: a host accessor (armed with a write through its setter, as the accessor's answer lives in what the
 * setter wrote), a data member defined with a descriptor, and a data member assigned.
 * @type {Array<{name: string, key: string, define: (node: object, accessors: object) => void, arm?: (node: object) => void, read: (node: object) => *, value: *, assert: (node: object, key: string, held: object, value: *) => void}>}
 */
const DEFINES = [
	{
		name: "an accessor defined",
		key: "acc",
		define: (node, fns) => Object.defineProperty(node, "acc", { get: fns.get, set: fns.set, enumerable: true, configurable: true }),
		arm: (node) => {
			node.acc = 5;
		},
		read: (node) => node.acc,
		value: 5,
		assert: (node, key, held, value) => {
			const descriptor = Object.getOwnPropertyDescriptor(node, key);
			expect(descriptor).toBeDefined();
			expect(descriptor.get).toBe(held.get);
			expect(descriptor.set).toBe(held.set);
			expect(descriptor.enumerable).toBe(true);
			expect(descriptor.configurable).toBe(true);
			expect(node[key]).toBe(value);
		}
	},
	{
		name: "a data member defined",
		key: "val",
		define: (node) => Object.defineProperty(node, "val", { value: 7, writable: true, enumerable: true, configurable: true }),
		read: (node) => node.val,
		value: 7,
		assert: (node, key, _held, value) => {
			const descriptor = Object.getOwnPropertyDescriptor(node, key);
			expect(descriptor).toBeDefined();
			expect(descriptor.value).toBe(value);
			expect(descriptor.enumerable).toBe(true);
			expect(descriptor.configurable).toBe(true);
			expect(node[key]).toBe(value);
		}
	},
	{
		name: "a data member assigned",
		key: "val",
		define: (node) => {
			node.val = 7;
		},
		read: (node) => node.val,
		value: 7,
		assert: (node, key, _held, value) => {
			const descriptor = Object.getOwnPropertyDescriptor(node, key);
			expect(descriptor).toBeDefined();
			expect(descriptor.value).toBe(value);
			expect(descriptor.enumerable).toBe(true);
			expect(node[key]).toBe(value);
		}
	}
];

describe.each(configs)("a member the host defines is kept by the next capture — $name", ({ mode, runtime }) => {
	describe.each(PERMS)("permissions $name", (perms) => {
		describe.each(NODES)("$name", (nodeShape) => {
			let api;

			afterEach(async () => {
				if (api?.shutdown) await api.shutdown();
				api = null;
				await new Promise((r) => setTimeout(r, 30));
			});

			/**
			 * Boot, reach the node, define the member, and answer what it held at definition.
			 * @param {object} kind - The define.
			 * @returns {Promise<{node: object, held: object}>} The node and the descriptor as the node held it.
			 */
			async function defined(kind) {
				api = await slothlet({ base: BASE, mode, runtime, silent: true, ...perms.options });
				const node = await nodeAt(api, nodeShape.segments);
				const fns = accessors();
				kind.define(node, fns);
				if (kind.arm !== undefined) kind.arm(node);
				const held = Object.getOwnPropertyDescriptor(node, kind.key);
				expect(held).toBeDefined();
				expect(await kind.read(node)).toBe(kind.value);
				return { node, held };
			}

			const cases = DEFINES.flatMap((kind) => PLANS.flatMap((plan) => TOUCHES.map((state) => ({ kind, plan, state }))));

			it.each(cases)("$kind.name, $plan.name, $state.name", async ({ kind, plan, state }) => {
				const { held } = await defined(kind);
				for (const step of plan.steps) {
					await step(api, nodeShape);
					if (state.touch) {
						const node = await nodeAt(api, nodeShape.segments);
						expect(await kind.read(node)).toBe(kind.value);
					}
				}
				const node = await nodeAt(api, nodeShape.segments);
				kind.assert(node, kind.key, held, kind.value);
			});

			const putBackCases = PLANS.flatMap((plan) => TOUCHES.map((state) => ({ plan, state })));

			it.each(putBackCases)("a member put back to what the module has is no change, $plan.name, $state.name", async ({ plan, state }) => {
				api = await slothlet({ base: BASE, mode, runtime, silent: true, ...perms.options });
				let node = await nodeAt(api, nodeShape.segments);
				const member = nodeShape.putBackMember;
				node[member] = 5;
				expect(node[member]).toBe(5);
				node[member] = nodeShape.putBackValue;
				for (const step of plan.steps) {
					await step(api, nodeShape);
					if (state.touch) {
						node = await nodeAt(api, nodeShape.segments);
						expect(node[member]).toBe(nodeShape.putBackValue);
					}
				}
				node = await nodeAt(api, nodeShape.segments);
				expect(node[member]).toBe(nodeShape.putBackValue);
				const descriptor = Object.getOwnPropertyDescriptor(node, member);
				expect(descriptor?.value).toBe(nodeShape.putBackValue);
			});
		});
	});
});

describe.each(configs.filter((config) => config.mode === "lazy"))(
	"a change made through an unloaded folder's stand-in is kept after its load — $name",
	({ runtime }) => {
		describe.each(PERMS)("permissions $name", (perms) => {
			let api;

			afterEach(async () => {
				if (api?.shutdown) await api.shutdown();
				api = null;
				await new Promise((r) => setTimeout(r, 30));
			});

			/**
			 * The stand-in changes: a write, a define and a delete, over a member the module holds and beside one —
			 * made on the folder's stand-in before it loads, as the same change on the loaded node is made.
			 * @type {Array<{name: string, make: (node: object) => void, held: (node: object) => void, gone: (node: object) => void}>}
			 */
			const STANDIN_CASES = [
				{
					name: "a write over a member the module holds",
					make: (node) => {
						node.n = 5;
					},
					held: (node) => expect(node.n).toBe(5),
					gone: (node) => expect(node.n).toBeUndefined()
				},
				{
					name: "a write beside the module's members",
					make: (node) => {
						node.val = 7;
					},
					held: (node) => expect(node.val).toBe(7),
					gone: (node) => expect(node.val).toBeUndefined()
				},
				{
					name: "a define over a member the module holds",
					make: (node) => Object.defineProperty(node, "n", { value: 5, writable: true, enumerable: true, configurable: true }),
					held: (node) => expect(node.n).toBe(5),
					gone: (node) => expect(node.n).toBeUndefined()
				},
				{
					name: "a define beside the module's members",
					make: (node) => Object.defineProperty(node, "val", { value: 7, writable: true, enumerable: true, configurable: true }),
					held: (node) => expect(node.val).toBe(7),
					gone: (node) => expect(node.val).toBeUndefined()
				},
				{
					name: "a delete of a member the module holds",
					make: (node) => {
						delete node.n;
					},
					held: (node) => expect(node.n).toBeUndefined(),
					gone: (node) => expect(node.n).toBeUndefined()
				},
				{
					name: "a delete of a member the stand-in defined",
					make: (node) => {
						node.val = 7;
						delete node.val;
					},
					held: (node) => expect(node.val).toBeUndefined(),
					gone: (node) => expect(node.val).toBeUndefined()
				}
			];

			it.each(STANDIN_CASES)("$name is kept by the reloads after the load", async (kind) => {
				api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, ...perms.options });
				const unloaded = api.holder.deep;
				kind.make(unloaded);
				const loaded = await unloaded;
				kind.held(loaded);
				await api.slothlet.api.reload("holder");
				let node = await api.holder.deep;
				kind.held(node);
				await api.slothlet.reload();
				node = await api.holder.deep;
				kind.held(node);
				await api.slothlet.api.reload("holder");
				node = await api.holder.deep;
				kind.held(node);
			});
		});
	}
);

describe.each(configs)("a write through a placed member keeps it — $name", ({ mode, runtime }) => {
	describe.each(PERMS)("permissions $name", (perms) => {
		describe.each(NODES)("$name", (nodeShape) => {
			let api;

			afterEach(async () => {
				if (api?.shutdown) await api.shutdown();
				api = null;
				await new Promise((r) => setTimeout(r, 30));
			});

			/**
			 * Boot, reach the node, define the accessor on it, and answer the descriptor as the node holds it.
			 * @returns {Promise<{node: object, held: PropertyDescriptor}>} The node and the accessor's descriptor.
			 */
			async function accessorDefined() {
				api = await slothlet({ base: BASE, mode, runtime, silent: true, ...perms.options });
				const node = await nodeAt(api, nodeShape.segments);
				const fns = accessors();
				Object.defineProperty(node, "acc", { get: fns.get, set: fns.set, enumerable: true, configurable: true });
				node.acc = 5;
				const held = Object.getOwnPropertyDescriptor(node, "acc");
				expect(held).toBeDefined();
				return { node, held };
			}

			/**
			 * Hold the accessor as the node holds it: the same functions, the same flags, answering `expected`.
			 * @param {object} node - The node.
			 * @param {PropertyDescriptor} held - The descriptor as the node held it.
			 * @param {number} expected - What the getter should answer.
			 * @returns {void} The assertions run.
			 */
			function expectAccessor(node, held, expected) {
				const descriptor = Object.getOwnPropertyDescriptor(node, "acc");
				expect(descriptor).toBeDefined();
				expect(descriptor.get).toBe(held.get);
				expect(descriptor.set).toBe(held.set);
				expect(descriptor.enumerable).toBe(true);
				expect(descriptor.configurable).toBe(true);
				expect(node.acc).toBe(expected);
			}

			it("an accessor written through after a path reload is kept by the full reload", async () => {
				const { held } = await accessorDefined();
				await api.slothlet.api.reload(nodeShape.reload);
				const placed = await nodeAt(api, nodeShape.segments);
				placed.acc = 9;
				await api.slothlet.reload();
				expectAccessor(await nodeAt(api, nodeShape.segments), held, 9);
			});

			it("an accessor written through after a full reload is kept by the path reload", async () => {
				const { held } = await accessorDefined();
				await api.slothlet.reload();
				const placed = await nodeAt(api, nodeShape.segments);
				placed.acc = 9;
				await api.slothlet.api.reload(nodeShape.reload);
				expectAccessor(await nodeAt(api, nodeShape.segments), held, 9);
			});

			it("two writes with a reload between keep the accessor", async () => {
				const { held } = await accessorDefined();
				await api.slothlet.api.reload(nodeShape.reload);
				let placed = await nodeAt(api, nodeShape.segments);
				placed.acc = 9;
				await api.slothlet.reload();
				placed = await nodeAt(api, nodeShape.segments);
				expect(placed.acc).toBe(9);
				placed.acc = 11;
				await api.slothlet.api.reload(nodeShape.reload);
				expectAccessor(await nodeAt(api, nodeShape.segments), held, 11);
			});

			it("a data member assigned the same value twice is kept", async () => {
				api = await slothlet({ base: BASE, mode, runtime, silent: true, ...perms.options });
				let node = await nodeAt(api, nodeShape.segments);
				node.val = 5;
				await api.slothlet.api.reload(nodeShape.reload);
				node = await nodeAt(api, nodeShape.segments);
				expect(node.val).toBe(5);
				node.val = 5;
				await api.slothlet.reload();
				node = await nodeAt(api, nodeShape.segments);
				expect(node.val).toBe(5);
				const descriptor = Object.getOwnPropertyDescriptor(node, "val");
				expect(descriptor?.value).toBe(5);
			});

			it("a member put back to what the module has answers the file's new value after the file changes", async () => {
				// A folder whose only file's default export is an object shows the file's node as its member, not the
				// file's members (docs/API-RULES.md): the put-back member lies at the inner file's node, and only the
				// leaf's member is the node's own.
				const memberSegments = nodeShape.segments.length === 1 ? nodeShape.segments : [...nodeShape.segments, "inner"];
				const file =
					nodeShape.segments.length === 1
						? path.join(BASE, ...nodeShape.segments, `${nodeShape.segments[0]}.mjs`)
						: path.join(BASE, ...nodeShape.segments, "inner.mjs");
				const original = `export default {\n\tget g() {\n\t\treturn 1;\n\t},\n\tn: 2\n};\n`;
				const moduleHoldsOne = `export default {\n\tget g() {\n\t\treturn 1;\n\t},\n\tn: 1\n};\n`;
				const moduleHoldsTwo = `export default {\n\tget g() {\n\t\treturn 1;\n\t},\n\tn: 2\n};\n`;
				const isLeaf = nodeShape.segments.length === 1;
				const leafOriginal = `export default {\n\ta: 1,\n\tb: 2\n};\n`;
				const leafHoldsOne = leafOriginal;
				const leafHoldsTwo = `export default {\n\ta: 2,\n\tb: 2\n};\n`;
				const member = isLeaf ? "a" : "n";
				const sourceOne = isLeaf ? leafHoldsOne : moduleHoldsOne;
				const sourceTwo = isLeaf ? leafHoldsTwo : moduleHoldsTwo;
				const sourceReset = isLeaf ? leafOriginal : original;
				writeFileSync(file, sourceOne);
				try {
					api = await slothlet({ base: BASE, mode, runtime, silent: true, ...perms.options });
					let node = await nodeAt(api, memberSegments);
					expect(node[member]).toBe(1);
					node[member] = 5;
					await api.slothlet.api.reload(nodeShape.reload);
					node = await nodeAt(api, memberSegments);
					expect(node[member]).toBe(5);
					node[member] = 1;
					writeFileSync(file, sourceTwo);
					await api.slothlet.reload();
					node = await nodeAt(api, memberSegments);
					expect(node[member]).toBe(2);
				} finally {
					writeFileSync(file, sourceReset);
				}
			});

			it("a placed member the host deletes after the reload stays gone", async () => {
				api = await slothlet({ base: BASE, mode, runtime, silent: true, ...perms.options });
				let node = await nodeAt(api, nodeShape.segments);
				node.val = 7;
				await api.slothlet.api.reload(nodeShape.reload);
				node = await nodeAt(api, nodeShape.segments);
				expect(node.val).toBe(7);
				delete node.val;
				await api.slothlet.reload();
				node = await nodeAt(api, nodeShape.segments);
				expect(node.val).toBeUndefined();
				expect(Object.getOwnPropertyDescriptor(node, "val")).toBeUndefined();
			});
		});
	});
});
