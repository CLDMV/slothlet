/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-keeps-later-changes.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:00:00-08:00 (1796198400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a reload keeps when the tree changed after the last reload (#1136).
 *
 * @description
 * Writes made through unloaded lazy nodes land before the reload that rebuilds them, however they were made: a method
 * called through a stand-in runs on the node at the path, so the writes it makes are kept; a set after a queued
 * deletion lands, as the plain object's own final state; and a later write wins over what an earlier reload kept,
 * with no load of the node between the reloads. A member the runtime changed back to the value the node was built
 * with is not a change to keep — the file's new value wins — and a note about a member is gone once it is, so a node
 * used as a map with churning keys keeps none of them.
 *
 * Fixture: `api_tests/api_test_run_host_writes_before_tree`, with `other` as another folder of the same root module.
 * The stand-in cases leave the `data` module unloaded, as a read of it through the api then loads it. The file-edited
 * cases build a fixture of their own, under the repo's `tmp/`, and edit the data file on disk before the reload.
 * @module tests/vitests/suites/lifecycle/reload-keeps-later-changes
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const BASE = path.join(FIXTURES, "api_test_run_host_writes_before_tree", "api");
const EXTRA = path.join(FIXTURES, "api_test_run_write_copies_extra", "api");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TMP = path.resolve(HERE, "..", "..", "..", "..", "tmp", "agents", "reload-later-changes");

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["full", "partial"].map((isolation) => ({ mode, runtime, isolation, name: `${mode} / ${runtime} / ${isolation}` }))
	)
);

const lazyConfigs = configs.filter(({ mode }) => mode === "lazy");

/**
 * A definition with the attributes an assignment gives, through `Object.defineProperty`.
 * @param {object} target - The object to define on.
 * @param {string} key - The member.
 * @param {*} value - The value.
 * @returns {void}
 */
const define = (target, key, value) => Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });

describe.each(configs)("a reload keeps the tree's later changes > $name", ({ mode, runtime, isolation }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the fixture, the `data` module left to lazy loads where the mode does.
	 * @param {object} [extra] - Extra options for the instance.
	 * @returns {Promise<object>} The api.
	 */
	async function load(extra = {}) {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation }, ...extra });
		await api.writer.warm();
		return api;
	}

	/**
	 * Load what a lazy run's tree has not loaded yet, so a read after it reads the module's values.
	 * @returns {Promise<void>}
	 */
	async function loaded() {
		await api.data.ready();
	}

	it("a module's own write in a run is kept by the run's reload with another run open, over and over", { timeout: 300_000 }, async () => {
		await load();
		let lost = 0;
		for (let round = 0; round < 20; round++) {
			const [own, quiet] = await Promise.all([
				api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add(`extra${round}`, EXTRA, { id: `extra${round}` });
					await api.writer.setN(2);
					await new Promise((resolve) => setTimeout(resolve, 2));
					await api.slothlet.api.reload("other");
					await loaded();
					return [await api.writer.n(), api.data.cfg.n];
				}),
				api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add(`quiet${round}`, EXTRA, { id: `quiet${round}` });
					await new Promise((resolve) => setTimeout(resolve, 12));
					return api.writer.n();
				})
			]);
			if (own[0] !== 2 || own[1] !== 2) lost++;
			expect(quiet).toBe(1);
		}
		expect(lost).toBe(0);
	});
});

describe.each(lazyConfigs)("a reload keeps what a stand-in wrote > $name", ({ mode, runtime, isolation }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/**
	 * Load the fixture with the `data` module left unloaded, so a write through the api queues on it.
	 * @returns {Promise<object>} The api.
	 */
	async function loadUnwarmed() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
		return api;
	}

	/**
	 * Load what a lazy run's tree has not loaded yet, so a read after it reads the module's values.
	 * @returns {Promise<void>}
	 */
	async function loaded() {
		await api.data.ready();
	}

	it("a set after a queued deletion of the member lands", async () => {
		await loadUnwarmed();
		delete api.data.cfg;
		api.data.cfg = 5;
		await loaded();
		expect(api.data.cfg).toBe(5);
	});

	it("a push through a stand-in is kept by a reload of its module's own path", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("data");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push through a stand-in is kept by a reload of another path of its module", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push through a stand-in is kept when the node loaded between the push and the reload", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await loaded();
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push through a stand-in is kept by a second reload", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("other");
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("pushes through a stand-in over two reloads leave no hole", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("other");
		api.data.list.push(4);
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3, 4]);
		expect(api.data.list.length).toBe(4);
	});

	it("a pop through a stand-in is kept by a reload", async () => {
		await loadUnwarmed();
		api.data.list.push(3);
		await api.slothlet.api.reload("other");
		api.data.list.pop();
		await api.slothlet.api.reload("other");
		await loaded();
		expect([...api.data.list]).toEqual([1, 2]);
	});

	it("a push through a stand-in in a run is kept by a reload, and the instance reads it after", async () => {
		await loadUnwarmed();
		await api.slothlet.context.run({}, async () => {
			api.data.list.push(3);
			await api.slothlet.api.reload("other");
			await loaded();
			expect([...api.data.list]).toEqual([1, 2, 3]);
		});
		await loaded();
		expect([...api.data.list]).toEqual([1, 2, 3]);
	});

	it("a push through a stand-in in a run with a tree of its own is kept by a reload", async () => {
		await loadUnwarmed();
		await api.slothlet.context.run({}, async () => {
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.list.push(3);
			await api.slothlet.api.reload("other");
			await loaded();
			expect([...api.data.list]).toEqual([1, 2, 3]);
		});
		await loaded();
	});

	it("a later change wins over an earlier reload's kept one, with no load between the reloads", async () => {
		await loadUnwarmed();
		api.data.cfg.n = 2;
		await api.slothlet.api.reload("other");
		api.data.cfg.n = 7;
		await api.slothlet.api.reload("other");
		await loaded();
		expect(api.data.cfg.n).toBe(7);
	});

	it("a later deletion wins over an earlier reload's kept one, with no load between the reloads", async () => {
		await loadUnwarmed();
		define(api.data.cfg, "e", 3);
		await api.slothlet.api.reload("other");
		delete api.data.cfg.e;
		await api.slothlet.api.reload("other");
		await loaded();
		expect("e" in api.data.cfg).toBe(false);
	});
});

describe.each(lazyConfigs)("a reload keeps what the tree changed back > $name", ({ mode, runtime, isolation }) => {
	let api;
	const sources = [];
	let seq = 0;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	afterAll(() => {
		for (const dir of sources.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
	});

	/**
	 * Build a fixture of the shared shape, with the data file as given, and load it. The fixture is removed when the
	 * suite is done.
	 * @param {string} dataFile - The data module's source.
	 * @returns {Promise<object>} The api.
	 */
	async function loadEdited(dataFile) {
		const dir = path.join(TMP, `m${++seq}-${mode}-${runtime}-${isolation}`);
		sources.push(dir);
		fs.mkdirSync(path.join(dir, "data"), { recursive: true });
		fs.mkdirSync(path.join(dir, "other"), { recursive: true });
		fs.writeFileSync(path.join(dir, "data", "data.mjs"), dataFile);
		fs.writeFileSync(path.join(dir, "other", "other.mjs"), 'export function hello() { return "other"; }\n');
		api = await slothlet({ base: dir, mode, runtime, silent: true, scope: { isolation } });
		await api.data.ready();
		return dir;
	}

	const source = (n, z, list) =>
		`export const cfg = { n: ${n}, m: 1${z === undefined ? "" : `, z: ${z}`}, nested: { a: 1 } };\n` +
		`export const list = ${JSON.stringify(list)};\n` +
		"export function ready() { return true; }\n";
	const edited = () => source(5, 9, [7, 8]);

	/**
	 * Write, edit the file on disk, reload, and read `n`, `z` and the list back.
	 * @param {function(object): void} write - What the runtime changes.
	 * @returns {Promise<Array<*>>} What the reloaded tree answers.
	 */
	async function changedBack(write) {
		const dir = sources[sources.length - 1];
		write(api);
		fs.writeFileSync(path.join(dir, "data", "data.mjs"), edited());
		await api.slothlet.api.reload("other");
		await api.data.ready();
		return [api.data.cfg.n, api.data.cfg.z, [...api.data.list]];
	}

	it("the file's new value wins when nothing changed", async () => {
		const dir = await loadEdited(source(1, undefined, [1, 2]));
		fs.writeFileSync(path.join(dir, "data", "data.mjs"), edited());
		await api.slothlet.api.reload("other");
		await api.data.ready();
		expect([api.data.cfg.n, api.data.cfg.z, [...api.data.list]]).toEqual([5, 9, [7, 8]]);
	});

	it("the runtime's change is kept", async () => {
		await loadEdited(source(1, undefined, [1, 2]));
		expect(await changedBack((a) => (a.data.cfg.n = 2))).toEqual([2, 9, [7, 8]]);
	});

	it("a member set back to its built value keeps the written standing", async () => {
		// A member the runtime wrote keeps its standing at the reload even once it is back at the value the node was
		// built with (#707): the file's new value would win on a plain reading of the member's net state.
		await loadEdited(source(1, undefined, [1, 2]));
		expect(
			await changedBack((a) => {
				a.data.cfg.n = 2;
				a.data.cfg.n = 1;
			})
		).toEqual([1, 9, [7, 8]]);
	});

	it("a member deleted and set back to its built value keeps the written standing", async () => {
		// The older standing of a member the runtime wrote (#707), as above.
		await loadEdited(source(1, undefined, [1, 2]));
		expect(
			await changedBack((a) => {
				delete a.data.cfg.n;
				a.data.cfg.n = 1;
			})
		).toEqual([1, 9, [7, 8]]);
	});

	it("a member added and deleted takes the file's new value", async () => {
		await loadEdited(source(1, undefined, [1, 2]));
		expect(
			await changedBack((a) => {
				a.data.cfg.z = 1;
				delete a.data.cfg.z;
			})
		).toEqual([5, 9, [7, 8]]);
	});

	it("a member set to the value it was built with keeps the written standing", async () => {
		// The older standing of a member the runtime wrote (#707), as above.
		await loadEdited(source(1, undefined, [1, 2]));
		expect(await changedBack((a) => (a.data.cfg.n = 1))).toEqual([1, 9, [7, 8]]);
	});

	it("an array element pushed and popped takes the file's new contents", async () => {
		await loadEdited(source(1, undefined, [1, 2]));
		expect(
			await changedBack((a) => {
				a.data.list.push(3);
				a.data.list.pop();
			})
		).toEqual([5, 9, [7, 8]]);
	});

	it("the same answers in a run with a tree of its own", async () => {
		const dir = await loadEdited(source(1, undefined, [1, 2]));
		const seen = await api.slothlet.context.run({}, async () => {
			await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
			api.data.cfg.z = 1;
			delete api.data.cfg.z;
			fs.writeFileSync(path.join(dir, "data", "data.mjs"), edited());
			await api.slothlet.api.reload("other");
			await api.data.ready();
			return [api.data.cfg.n, api.data.cfg.z, [...api.data.list]];
		});
		expect(seen).toEqual([5, 9, [7, 8]]);
		// The run's reload leaves the instance as it is: the instance keeps the state its own tree read, and the file's
		// new values reach it at the instance's own reload.
		await api.data.ready();
		expect([api.data.cfg.n, api.data.cfg.z, [...api.data.list]]).toEqual([1, undefined, [1, 2]]);
	});
});
