/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-window-replaced-node-changes.test.vitest.mjs
 *	@Date: 2026-12-19T08:37:11-08:00 (1797698231)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:28:20-08:00 (1797712100)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The changes written into a node before a full reload, and an add() or remove() of that node while the
 * reload builds. A forced add (`collision: { force: true }`) replaces the node it lands on, as a remove and an add do, so
 * the changes made in the node it replaced do not reach the added module. A merging add keeps the node, so its changes
 * stand, and so does the removal of a module merged into it, which takes its share off the node. An add at a member of
 * the node replaces that member only, so the changes made to the node's other members stand. Each case is checked twice: once with no reload, which gives the plain answer, and once with the same steps
 * made while a reload builds, which must give the same answer.
 *
 * An add at a member that merges into what the host wrote there keeps what was written in it, and a `merge-replace` add
 * at a member merges each namespace it brings into the node there, so the changes made in that node stand, while a leaf
 * it brings onto a node with a function replaces that node and the changes made in it. A leaf it brings onto a namespace
 * merges into it, as a namespace does, so the changes made in the namespace stand, and an object the host wrote there
 * takes the add's function and reads as it does with no reload. A folder whose only file flattens onto the node it is added
 * at brings no member named after the file, so the changes made in a leaf of that name stand.
 *
 * Fixture (written at run time): `api/pair.mjs`, a module with two exports; `extra/pair.mjs`, a module with the same
 * exports and other answers, which the cases add as a namespace; `api/tree/first/deep.mjs` and `api/tree/first/leaf.mjs`,
 * a namespace and a leaf one level below a node; `api/tree/first/cns/cns.mjs`, a default function and a named export,
 * which gives the node `cns` its function and a member; `deep/deep.mjs`, a module with another export of the same namespace;
 * `deep-leaf/`, the same with `leaf.mjs`, another leaf of the same name; `deep-fn/`, a `deep.mjs` with a default function
 * beside `other.mjs`; `deep-fn-named/`, the same with a named export beside the default; `flat-leaf/`, a folder whose only
 * file is `leaf.mjs`, with a default function and a named export, which flattens onto the node the folder is added at;
 * `flat-leaf-default/`, the same with a default function only; `flat-leaf-cjs/`, the same as a CommonJS `leaf.cjs`; and
 * `api/slow/slow.mjs`, which waits on `globalThis[HOLD]` while it loads, when that is set, so a test holds a reload in the middle of building its new copy.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-window-replaced-node-changes");
const BASE = path.join(ROOT, "api");
const EXTRA = path.join(ROOT, "extra");
const DEEP = path.join(ROOT, "deep");
const DEEP_LEAF = path.join(ROOT, "deep-leaf");
const DEEP_FN = path.join(ROOT, "deep-fn");
const DEEP_FN_NAMED = path.join(ROOT, "deep-fn-named");
const FLAT_LEAF = path.join(ROOT, "flat-leaf");
const FLAT_LEAF_DEFAULT = path.join(ROOT, "flat-leaf-default");
const FLAT_LEAF_CJS = path.join(ROOT, "flat-leaf-cjs");
const HOLD = Symbol.for("slothlet.test.reload-window-replaced-node-changes.hold");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "slow"), { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	mkdirSync(path.join(BASE, "tree", "first", "cns"), { recursive: true });
	mkdirSync(DEEP, { recursive: true });
	mkdirSync(DEEP_LEAF, { recursive: true });
	mkdirSync(DEEP_FN, { recursive: true });
	mkdirSync(DEEP_FN_NAMED, { recursive: true });
	mkdirSync(FLAT_LEAF, { recursive: true });
	mkdirSync(FLAT_LEAF_DEFAULT, { recursive: true });
	mkdirSync(FLAT_LEAF_CJS, { recursive: true });
	writeFileSync(path.join(BASE, "tree", "first", "deep.mjs"), 'export function y() {\n\treturn "y";\n}\n');
	writeFileSync(path.join(BASE, "tree", "first", "leaf.mjs"), 'export function leaf() {\n\treturn "base leaf";\n}\n');
	writeFileSync(
		path.join(BASE, "tree", "first", "cns", "cns.mjs"),
		'export default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n'
	);
	writeFileSync(path.join(DEEP, "deep.mjs"), 'export function z() {\n\treturn "z";\n}\n');
	writeFileSync(path.join(DEEP_LEAF, "deep.mjs"), 'export function z() {\n\treturn "z";\n}\n');
	writeFileSync(path.join(DEEP_LEAF, "leaf.mjs"), 'export function leaf() {\n\treturn "added leaf";\n}\n');
	writeFileSync(path.join(DEEP_FN, "deep.mjs"), 'export default function () {\n\treturn "fn";\n}\n');
	writeFileSync(path.join(DEEP_FN, "other.mjs"), 'export function other() {\n\treturn "other";\n}\n');
	writeFileSync(
		path.join(DEEP_FN_NAMED, "deep.mjs"),
		'export default function () {\n\treturn "fn";\n}\nexport function w() {\n\treturn "w";\n}\n'
	);
	writeFileSync(path.join(DEEP_FN_NAMED, "other.mjs"), 'export function other() {\n\treturn "other";\n}\n');
	writeFileSync(
		path.join(FLAT_LEAF, "leaf.mjs"),
		'export default function () {\n\treturn "flat";\n}\nexport function n() {\n\treturn "n";\n}\n'
	);
	writeFileSync(path.join(FLAT_LEAF_DEFAULT, "leaf.mjs"), 'export default function () {\n\treturn "flat";\n}\n');
	writeFileSync(
		path.join(FLAT_LEAF_CJS, "leaf.cjs"),
		'module.exports = function () {\n\treturn "flat";\n};\nmodule.exports.n = function () {\n\treturn "n";\n};\n'
	);
	writeFileSync(
		path.join(BASE, "pair.mjs"),
		'export function first() {\n\treturn "first";\n}\nexport function second() {\n\treturn "second";\n}\n'
	);
	writeFileSync(
		path.join(EXTRA, "pair.mjs"),
		'export function first() {\n\treturn "added first";\n}\nexport function second() {\n\treturn "added second";\n}\n'
	);
	writeFileSync(
		path.join(BASE, "slow", "slow.mjs"),
		[
			'const hold = globalThis[Symbol.for("slothlet.test.reload-window-replaced-node-changes.hold")];',
			"if (hold) {",
			"\thold.entered();",
			"\tawait hold.promise;",
			"}",
			"export function ready() {",
			"\treturn true;",
			"}",
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterEach(() => {
	delete globalThis[HOLD];
});

/**
 * A promise with its resolve function.
 * @returns {{promise: Promise<*>, release: Function}} The gate.
 */
function gate() {
	let release;
	const promise = new Promise((resolve) => {
		release = resolve;
	});
	return { promise, release };
}

/**
 * Start a reload and hold it while it loads `slow/slow.mjs`, so the new copy is half built. `slow` is read first, so
 * the replaced node is loaded in lazy mode too.
 * @param {object} api - The instance's api.
 * @returns {Promise<{reloading: Promise<*>, release: Function}>} The reload under way and the function that lets it go on.
 */
async function holdReload(api) {
	api.slow.ready();
	const entered = gate();
	const held = gate();
	globalThis[HOLD] = { entered: entered.release, promise: held.promise };
	const reloading = api.slothlet.reload();
	// Let the reload go on if an assertion fails, so shutdown does not wait on it forever.
	reloading.catch(() => {});
	await entered.promise;
	return {
		reloading,
		release() {
			delete globalThis[HOLD];
			held.release();
		}
	};
}

/**
 * The function the cases add at `pair`.
 * @returns {string} Its answer.
 */
function added() {
	return "added";
}

/**
 * The cases: the steps made at `pair` after `api.pair.note = "written"`, `api.pair.first.x = 1` and
 * `delete api.pair.second`, what `note`, `second` and `first.x` read after them with no reload, and any more config the
 * instance needs. A case with no `second` does not read it: a merged namespace removed by id leaves a member there that
 * cannot be called. A case with no `firstX` does not read it.
 */
const CASES = [
	{
		name: "a forced add of a function",
		steps: async (api) => {
			await api.slothlet.api.add("pair", added, { collision: { force: true } });
		},
		note: undefined,
		second: "absent"
	},
	{
		name: "an add of a function, its removal by id and a forced add of a function",
		steps: async (api) => {
			await api.slothlet.api.add("pair", added, { id: "m1" });
			await api.slothlet.api.remove("m1");
			await api.slothlet.api.add("pair", added, { collision: { force: true } });
		},
		note: undefined,
		second: "absent"
	},
	{
		name: "a merging add of a function",
		steps: async (api) => {
			await api.slothlet.api.add("pair", added);
		},
		note: "written",
		second: "absent"
	},
	{
		name: "an add of a function in replace mode",
		config: { api: { collision: { override: true } } },
		steps: async (api) => {
			await api.slothlet.api.add("pair", added, { collision: { mode: "replace" } });
		},
		note: undefined,
		second: "absent"
	},
	{
		name: "a forced add of a namespace",
		steps: async (api) => {
			await api.slothlet.api.add("pair", EXTRA, { collision: { force: true } });
		},
		note: undefined,
		second: "added second"
	},
	{
		name: "a remove and an add of a namespace",
		steps: async (api) => {
			await api.slothlet.api.remove("pair");
			await api.slothlet.api.add("pair", EXTRA);
		},
		note: undefined,
		second: "added second"
	},
	{
		name: "a remove and an add of a function",
		steps: async (api) => {
			await api.slothlet.api.remove("pair");
			await api.slothlet.api.add("pair", added);
		},
		note: undefined,
		second: "absent"
	},
	{
		name: "a merging add of a function with an id and its removal by id",
		steps: async (api) => {
			await api.slothlet.api.add("pair", added, { id: "m1" });
			await api.slothlet.api.remove("m1");
		},
		note: "written",
		second: "absent",
		firstX: 1
	},
	{
		name: "a merging add of a function with an id and its removal from the path by id",
		steps: async (api) => {
			await api.slothlet.api.add("pair", added, { id: "m1" });
			await api.slothlet.api.remove("pair", "m1");
		},
		note: "written",
		second: "absent",
		firstX: 1
	},
	{
		name: "a merging add of a namespace with an id and its removal by id",
		steps: async (api) => {
			await api.slothlet.api.add("pair", EXTRA, { id: "m1" });
			await api.slothlet.api.remove("m1");
		},
		note: "written",
		firstX: 1
	},
	{
		name: "a merging add of a namespace with an id and its removal from the path by id",
		steps: async (api) => {
			await api.slothlet.api.add("pair", EXTRA, { id: "m1" });
			await api.slothlet.api.remove("pair", "m1");
		},
		note: "written",
		firstX: 1
	},
	{
		name: "a forced add of a function at a member of the node",
		steps: async (api) => {
			await api.slothlet.api.add("pair.first", added, { collision: { force: true } });
		},
		note: "written",
		second: "absent",
		firstX: undefined
	},
	{
		name: "a forced add of a function at the deleted member",
		steps: async (api) => {
			await api.slothlet.api.add("pair.second", added, { collision: { force: true } });
		},
		note: "written",
		second: "added",
		firstX: 1
	},
	{
		name: "a merge-replace add of a namespace",
		config: { api: { collision: { override: true } } },
		steps: async (api) => {
			await api.slothlet.api.add("pair", EXTRA, { collision: { mode: "merge-replace" } });
		},
		note: "written",
		second: "added second",
		firstX: undefined
	},
	{
		name: "an add of a function with replace as the config's mode",
		config: { api: { collision: { mode: { api: "replace" } } } },
		steps: async (api) => {
			await api.slothlet.api.add("pair", added);
		},
		note: undefined,
		second: "absent",
		firstX: undefined
	},
	{
		name: "an add of a function with replace as the string shorthand",
		config: { api: { collision: { override: true } } },
		steps: async (api) => {
			await api.slothlet.api.add("pair", added, { collision: "replace" });
		},
		note: undefined,
		second: "absent",
		firstX: undefined
	},
	{
		name: "a forced add of a namespace in merge mode",
		steps: async (api) => {
			await api.slothlet.api.add("pair", EXTRA, { collision: { mode: "merge", force: true } });
		},
		note: undefined,
		second: "added second",
		firstX: undefined
	},
	{
		name: "a forced add of a function and a merging add of a namespace",
		steps: async (api) => {
			await api.slothlet.api.add("pair", added, { collision: { force: true } });
			await api.slothlet.api.add("pair", EXTRA);
		},
		note: undefined,
		second: "added second",
		firstX: undefined
	}
];

/**
 * What `api.pair.second` reads as: "absent" when there is none, else what calling it answers.
 * @param {object} api - The instance's api.
 * @returns {string} The reading.
 */
function readSecond(api) {
	const second = api.pair.second;
	return typeof second === "function" ? second() : second === undefined ? "absent" : String(second);
}

describe.each([
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
])("the changes of a node an add() or remove() replaces while a reload builds — %s mode, %s runtime", (mode, runtime) => {
	/**
	 * Make an instance on the fixture.
	 * @param {object} [config] - More config.
	 * @returns {Promise<object>} The api.
	 */
	async function make(config = {}) {
		return slothlet({ base: BASE, mode, runtime, silent: true, ...config });
	}

	/**
	 * Write `note` into `pair` and `x` into its `first`, and delete its `second`.
	 * @param {object} api - The instance's api.
	 * @returns {Promise<void>}
	 */
	async function change(api) {
		await api.pair;
		api.pair.note = "written";
		api.pair.first.x = 1;
		delete api.pair.second;
	}

	/**
	 * Check what a case reads after its steps.
	 * @param {object} api - The instance's api.
	 * @param {object} testCase - The case.
	 * @returns {void}
	 */
	function check(api, testCase) {
		expect(api.pair.note).toBe(testCase.note);
		if ("second" in testCase) expect(readSecond(api)).toBe(testCase.second);
		if ("firstX" in testCase) expect(api.pair.first?.x).toBe(testCase.firstX);
	}

	for (let index = 0; index < CASES.length; index++) {
		const testCase = CASES[index];

		it(`${testCase.name} with no reload`, async () => {
			const api = await make(testCase.config);
			try {
				await change(api);
				await testCase.steps(api);
				check(api, testCase);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it(`${testCase.name} while a reload builds`, async () => {
			const api = await make(testCase.config);
			let hold = null;
			try {
				await change(api);
				hold = await holdReload(api);
				await testCase.steps(api);
				hold.release();
				await hold.reloading;
				check(api, testCase);
			} finally {
				hold?.release();
				await hold?.reloading.catch(() => {});
				await api.slothlet.shutdown();
			}
		});
	}
});

/**
 * Load `tree.first` and its `deep` namespace, so a lazy instance holds the nodes the changes are written into.
 * @param {object} api - The instance's api.
 * @returns {Promise<void>}
 */
async function loadTree(api) {
	await api.tree;
	await api.tree.first;
	await api.tree.first.deep;
}

/**
 * What `api.tree.first` reads as after a case: `deep`'s written `x`, whether `deep` holds `y` and `z`, what `leaf`
 * answers, and its written `x`.
 * @param {object} api - The instance's api.
 * @returns {Promise<object>} The reading.
 */
async function readTree(api) {
	await loadTree(api);
	const deep = api.tree.first.deep;
	const leaf = api.tree.first.leaf;
	return {
		deepX: deep.x,
		y: typeof deep.y === "function" ? deep.y() : "absent",
		z: typeof deep.z === "function" ? deep.z() : "absent",
		leaf: typeof leaf === "function" ? leaf() : leaf,
		leafX: leaf?.x
	};
}

/**
 * What `api.tree.first.deep` reads as after a case: what calling it answers ("object" when it cannot be called), its
 * written `x`, the `x` written into its `y`, and what `y`, `z` and `w` answer.
 * @param {object} api - The instance's api.
 * @returns {Promise<object>} The reading.
 */
async function readDeep(api) {
	await loadTree(api);
	const deep = api.tree.first.deep;
	const answer = (value) => (typeof value === "function" ? value() : "absent");
	return {
		deep: typeof deep === "function" ? deep() : "object",
		x: deep.x,
		yx: deep.y?.x,
		y: answer(deep.y),
		z: answer(deep.z),
		w: answer(deep.w)
	};
}

/**
 * Load `tree.first.deep`, write `x` into it and into its `y`.
 * @param {object} api - The instance's api.
 * @returns {Promise<void>}
 */
async function changeDeep(api) {
	await loadTree(api);
	api.tree.first.deep.x = 1;
	api.tree.first.deep.y.x = 2;
}

/**
 * Load `tree.first` and its `leaf`, and write `x` into the leaf.
 * @param {object} api - The instance's api.
 * @returns {Promise<void>}
 */
async function changeLeaf(api) {
	await loadTree(api);
	await api.tree.first.leaf;
	api.tree.first.leaf.x = 3;
}

/**
 * Load `tree.first.cns`, write `x` into it and into its `y`.
 * @param {object} api - The instance's api.
 * @returns {Promise<void>}
 */
async function changeCns(api) {
	await loadTree(api);
	await api.tree.first.cns;
	api.tree.first.cns.x = 1;
	api.tree.first.cns.y.x = 2;
}

/**
 * What `api.tree.first` reads as after a folder flattened onto it: what calling it answers ("object" when it cannot be
 * called), what its `n` answers, what `leaf` answers, and its written `x`.
 * @param {object} api - The instance's api.
 * @returns {Promise<object>} The reading.
 */
async function readFlat(api) {
	await loadTree(api);
	const first = api.tree.first;
	const leaf = first.leaf;
	return {
		first: typeof first === "function" ? first() : "object",
		n: typeof first.n === "function" ? first.n() : "absent",
		leaf: typeof leaf === "function" ? leaf() : leaf,
		leafX: leaf?.x
	};
}

/**
 * What a member of `api.tree.first` reads as after a case: what calling it answers ("object" when it cannot be called,
 * "absent" when there is none), its written `x`, what its `y` is ("absent", "object", or what calling it answers), and
 * the `x` written into its `y`.
 * @param {object} api - The instance's api.
 * @param {string} name - The member.
 * @returns {Promise<object>} The reading.
 */
async function readMember(api, name) {
	await loadTree(api);
	const node = api.tree.first[name];
	const kind = (value) => (typeof value === "function" ? value() : value === undefined ? "absent" : typeof value);
	return { node: kind(node), x: node?.x, y: kind(node?.y), yx: node?.y?.x };
}

/**
 * The cases of an add at a member: the changes made before it, the add, and what is read after them, which is the same
 * with no reload and while one builds.
 */
const MEMBER_CASES = [
	{
		name: "a merge-replace add at a node whose namespace member it merges into",
		config: { api: { collision: { override: true } } },
		change: async (api) => {
			await loadTree(api);
			api.tree.first.deep.x = 1;
		},
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", DEEP, { collision: { mode: "merge-replace" } });
		},
		read: readTree,
		expected: { deepX: 1, y: "y", z: "z", leaf: "base leaf", leafX: undefined }
	},
	{
		name: "a merge-replace add bringing a leaf over a written leaf beside a namespace it merges into",
		config: { api: { collision: { override: true } } },
		change: async (api) => {
			await loadTree(api);
			api.tree.first.deep.x = 1;
			api.tree.first.leaf = "written";
		},
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", DEEP_LEAF, { collision: { mode: "merge-replace" } });
		},
		read: readTree,
		expected: { deepX: 1, y: "y", z: "z", leaf: "added leaf", leafX: undefined }
	},
	{
		name: "a merge-replace add bringing a leaf over one changed in it beside a namespace it merges into",
		config: { api: { collision: { override: true } } },
		change: async (api) => {
			await loadTree(api);
			api.tree.first.deep.x = 1;
			api.tree.first.leaf.x = 1;
		},
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", DEEP_LEAF, { collision: { mode: "merge-replace" } });
		},
		read: readTree,
		expected: { deepX: 1, y: "y", z: "z", leaf: "added leaf", leafX: undefined }
	},
	{
		name: "a merge-replace add bringing a function onto a namespace changed in it",
		config: { api: { collision: { override: true } } },
		change: changeDeep,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", { exports: { deep: () => "fn" } }, { collision: { mode: "merge-replace" } });
		},
		read: readDeep,
		expected: { deep: "fn", x: 1, yx: 2, y: "y", z: "absent", w: "absent" }
	},
	{
		name: "a merge-replace add bringing a file with a default function onto a namespace changed in it",
		config: { api: { collision: { override: true } } },
		change: changeDeep,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", DEEP_FN, { collision: { mode: "merge-replace" } });
		},
		read: readDeep,
		expected: { deep: "object", x: 1, yx: 2, y: "y", z: "absent", w: "absent" }
	},
	{
		name: "a merge-replace add bringing a file with a default function and a named export onto a namespace changed in it",
		config: { api: { collision: { override: true } } },
		change: changeDeep,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", DEEP_FN_NAMED, { collision: { mode: "merge-replace" } });
		},
		read: readDeep,
		expected: { deep: "object", x: 1, yx: 2, y: "y", z: "absent", w: "absent" }
	},
	{
		name: "a merging add with an id into a namespace changed in it, then a merge-replace add with another id bringing a function onto it",
		config: { api: { collision: { override: true } } },
		change: changeDeep,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", DEEP, { id: "m1" });
			await api.slothlet.api.add("tree.first", { exports: { deep: () => "fn" } }, { id: "m2", collision: { mode: "merge-replace" } });
		},
		read: readDeep,
		expected: { deep: "fn", x: 1, yx: 2, y: "y", z: "z", w: "absent" }
	},
	{
		name: "a merging add with an id into a namespace changed in it, then a merge-replace add with another id bringing a file with a default function and a named export onto it",
		config: { api: { collision: { override: true } } },
		change: changeDeep,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", DEEP, { id: "m1" });
			await api.slothlet.api.add("tree.first", DEEP_FN_NAMED, { id: "m2", collision: { mode: "merge-replace" } });
		},
		read: readDeep,
		expected: { deep: "object", x: 1, yx: 2, y: "y", z: "z", w: "absent" }
	},
	{
		name: "a merge-replace add of a folder whose only file, named like a leaf changed in it, with a default function and a named export, flattens onto the node",
		config: { api: { collision: { override: true } } },
		change: changeLeaf,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", FLAT_LEAF, { collision: { mode: "merge-replace" } });
		},
		read: readFlat,
		expected: { first: "flat", n: "n", leaf: "base leaf", leafX: 3 }
	},
	{
		name: "a merge-replace add of a folder whose only file, named like a leaf changed in it, with a default function only, flattens onto the node",
		config: { api: { collision: { override: true } } },
		change: changeLeaf,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", FLAT_LEAF_DEFAULT, { collision: { mode: "merge-replace" } });
		},
		read: readFlat,
		expected: { first: "flat", n: "absent", leaf: "base leaf", leafX: 3 }
	},
	{
		name: "a merge-replace add of a folder whose only file, a CommonJS file named like a leaf changed in it, flattens onto the node",
		config: { api: { collision: { override: true } } },
		change: changeLeaf,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", FLAT_LEAF_CJS, { collision: { mode: "merge-replace" } });
		},
		read: readFlat,
		expected: { first: "flat", n: "n", leaf: "base leaf", leafX: 3 }
	},
	{
		name: "a merge-replace add bringing a function onto a node with a function, changed in it and in its member",
		config: { api: { collision: { override: true } } },
		change: changeCns,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", { exports: { cns: () => "fn" } }, { collision: { mode: "merge-replace" } });
		},
		read: (api) => readMember(api, "cns"),
		expected: { node: "fn", x: undefined, y: "absent", yx: undefined }
	},
	{
		name: "two merge-replace adds with ids bringing a function onto a node with a function, changed in it and in its member, and the removal of the second",
		config: { api: { collision: { override: true } } },
		change: changeCns,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: "merge-replace" } });
			await api.slothlet.api.add("tree.first", { exports: { cns: () => "f2" } }, { id: "m2", collision: { mode: "merge-replace" } });
			await api.slothlet.api.remove("m2");
		},
		read: (api) => readMember(api, "cns"),
		expected: { node: "f1", x: undefined, y: "absent", yx: undefined }
	},
	{
		name: "a merge-replace add bringing a function onto a node with a function that was never read",
		config: { api: { collision: { override: true } } },
		change: loadTree,
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", { exports: { cns: () => "fn" } }, { collision: { mode: "merge-replace" } });
		},
		read: (api) => readMember(api, "cns"),
		// A lazy node not read yet holds no function when the add meets it, so the add's function merges into it.
		expected: (mode) =>
			mode === "lazy" ? { node: "fn", x: undefined, y: "cy", yx: undefined } : { node: "fn", x: undefined, y: "absent", yx: undefined }
	},
	{
		name: "a merge-replace add bringing a function onto a namespace the host replaced with an object",
		config: { api: { collision: { override: true } } },
		change: async (api) => {
			await loadTree(api);
			api.tree.first.deep = { y: { x: 2 } };
		},
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", { exports: { deep: () => "fn" } }, { collision: { mode: "merge-replace" } });
		},
		read: readDeep,
		expected: { deep: "fn", x: undefined, yx: undefined, y: "absent", z: "absent", w: "absent" }
	},
	{
		name: "a merge-replace add bringing a function onto a namespace the host made, changed in it and in its member",
		config: { api: { collision: { override: true } } },
		change: async (api) => {
			await loadTree(api);
			api.tree.first.hns = { y: {} };
			api.tree.first.hns.y.x = 2;
			api.tree.first.hns.x = 1;
		},
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", { exports: { hns: () => "fn" } }, { collision: { mode: "merge-replace" } });
		},
		read: (api) => readMember(api, "hns"),
		expected: { node: "fn", x: undefined, y: "object", yx: 2 }
	},
	{
		name: "a merge-replace add bringing a function onto an object the host wrote in one go",
		config: { api: { collision: { override: true } } },
		change: async (api) => {
			await loadTree(api);
			api.tree.first.hns = { y: { x: 2 }, x: 1 };
		},
		steps: async (api) => {
			await api.slothlet.api.add("tree.first", { exports: { hns: () => "fn" } }, { collision: { mode: "merge-replace" } });
		},
		read: (api) => readMember(api, "hns"),
		expected: { node: "fn", x: undefined, y: "absent", yx: undefined }
	},
	{
		name: "a merging add at a member the host wrote an object to",
		change: async (api) => {
			await api.pair;
			api.pair.first = { k: 1 };
		},
		steps: async (api) => {
			await api.slothlet.api.add("pair.first", { exports: { g: () => "g" } });
		},
		read: async (api) => {
			await api.pair;
			const first = api.pair.first;
			return { k: first?.k, g: typeof first?.g === "function" ? first.g() : "absent" };
		},
		expected: { k: 1, g: "g" }
	},
	{
		name: "a merge-replace add at a member the host wrote an object to",
		config: { api: { collision: { override: true } } },
		change: async (api) => {
			await api.pair;
			api.pair.first = { k: 1 };
		},
		steps: async (api) => {
			await api.slothlet.api.add("pair.first", { exports: { g: () => "g" } }, { collision: { mode: "merge-replace" } });
		},
		read: async (api) => {
			await api.pair;
			const first = api.pair.first;
			return { k: first?.k, g: typeof first?.g === "function" ? first.g() : "absent" };
		},
		expected: { k: 1, g: "g" }
	},
	{
		name: "a merging add at a deleted member",
		change: async (api) => {
			await api.pair;
			delete api.pair.second;
		},
		steps: async (api) => {
			await api.slothlet.api.add("pair.second", { exports: { g: () => "g" } });
		},
		read: async (api) => {
			await api.pair;
			const second = api.pair.second;
			return { g: typeof second?.g === "function" ? second.g() : "absent" };
		},
		expected: { g: "g" }
	}
];

describe.each([
	["eager", "async"],
	["eager", "live"],
	["lazy", "async"],
	["lazy", "live"]
])("the changes in a member an add() merges into while a reload builds — %s mode, %s runtime", (mode, runtime) => {
	/**
	 * What a case reads in this mode.
	 * @param {object} testCase - The case.
	 * @returns {object} The reading.
	 */
	function expectedFor(testCase) {
		return typeof testCase.expected === "function" ? testCase.expected(mode) : testCase.expected;
	}

	for (let index = 0; index < MEMBER_CASES.length; index++) {
		const testCase = MEMBER_CASES[index];

		it(`${testCase.name} with no reload`, async () => {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...testCase.config });
			try {
				await testCase.change(api);
				await testCase.steps(api);
				expect(await testCase.read(api)).toEqual(expectedFor(testCase));
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it(`${testCase.name} while a reload builds`, async () => {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, ...testCase.config });
			let hold = null;
			try {
				await testCase.change(api);
				hold = await holdReload(api);
				await testCase.steps(api);
				hold.release();
				await hold.reloading;
				expect(await testCase.read(api)).toEqual(expectedFor(testCase));
			} finally {
				hold?.release();
				await hold?.reloading.catch(() => {});
				await api.slothlet.shutdown();
			}
		});
	}
});
