/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-window-replaced-node-changes.test.vitest.mjs
 *	@Date: 2026-12-19T08:37:11-08:00 (1797698231)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T08:47:00-08:00 (1797698820)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The changes written into a node before a full reload, and an add() or remove() of that node while the
 * reload builds. A forced add (`collision: { force: true }`) replaces the node it lands on, as a remove and an add do, so
 * the changes made in the node it replaced do not reach the added module. A merging add keeps the node, so its changes
 * stand. Each case is checked twice: once with no reload, which gives the plain answer, and once with the same steps
 * made while a reload builds, which must give the same answer.
 *
 * Fixture (written at run time): `api/pair.mjs`, a module with two exports; `extra/pair.mjs`, a module with the same
 * exports and other answers, which the cases add as a namespace; and `api/slow/slow.mjs`, which waits on
 * `globalThis[HOLD]` while it loads, when that is set, so a test holds a reload in the middle of building its new copy.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-window-replaced-node-changes");
const BASE = path.join(ROOT, "api");
const EXTRA = path.join(ROOT, "extra");
const HOLD = Symbol.for("slothlet.test.reload-window-replaced-node-changes.hold");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "slow"), { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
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
 * The cases: the steps made at `pair` after `api.pair.note = "written"` and `delete api.pair.second`, what `note` and
 * `second` read after them with no reload, and any more config the instance needs.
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
	 * Write `note` into `pair` and delete its `second`.
	 * @param {object} api - The instance's api.
	 * @returns {Promise<void>}
	 */
	async function change(api) {
		await api.pair;
		api.pair.note = "written";
		delete api.pair.second;
	}

	for (let index = 0; index < CASES.length; index++) {
		const testCase = CASES[index];

		it(`${testCase.name} with no reload`, async () => {
			const api = await make(testCase.config);
			try {
				await change(api);
				await testCase.steps(api);
				expect(api.pair.note).toBe(testCase.note);
				expect(readSecond(api)).toBe(testCase.second);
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
				expect(api.pair.note).toBe(testCase.note);
				expect(readSecond(api)).toBe(testCase.second);
			} finally {
				hold?.release();
				await hold?.reloading.catch(() => {});
				await api.slothlet.shutdown();
			}
		});
	}
});
