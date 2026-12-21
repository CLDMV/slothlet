/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-keeps-changed-back.test.vitest.mjs
 *	@Date: 2026-12-04T14:00:00-08:00 (1796421600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:09-08:00 (1798825509)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a reload keeps when the tree changed after the last reload (#1136): a member the runtime changed
 * back to the value the node was built with is not a change to keep — the file's new value wins.
 *
 * @description
 * The file-edited cases build a fixture of their own, under the repo's `tmp/`, and edit the data file on disk before
 * the reload. A member the runtime wrote keeps its written standing even once it is back at the value the node was
 * built with (#707); a member added and deleted takes the file's new value; and the same answers hold in a run with
 * a tree of its own, which leaves the instance as it is.
 * @module tests/vitests/suites/lifecycle/reload-keeps-changed-back
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const FIXTURES = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..");
const EXTRA = path.join(FIXTURES, "api_test_run_write_copies_extra", "api");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TMP = path.resolve(HERE, "..", "..", "..", "..", "tmp", "agents", "reload-later-changes");

const lazyConfigs = ["eager", "lazy"]
	.flatMap((mode) =>
		["async", "live"].flatMap((runtime) =>
			["full", "partial"].map((isolation) => ({ mode, runtime, isolation, name: `${mode} / ${runtime} / ${isolation}` }))
		)
	)
	.filter(({ mode }) => mode === "lazy");

describe.each(lazyConfigs)("a reload keeps what the tree changed back > $name", ({ mode, runtime, isolation }) => {
	let api;
	const sources = [];
	let seq = 0;

	afterEach(async () => {
		api = await shutdownTestApi(api);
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
		await api.slothlet.api.reload(".");
		await api.data.ready();
		return [api.data.cfg.n, api.data.cfg.z, [...api.data.list]];
	}

	it("the file's new value wins when nothing changed", async () => {
		const dir = await loadEdited(source(1, undefined, [1, 2]));
		fs.writeFileSync(path.join(dir, "data", "data.mjs"), edited());
		await api.slothlet.api.reload(".");
		await api.data.ready();
		expect([api.data.cfg.n, api.data.cfg.z, [...api.data.list]]).toEqual([5, 9, [7, 8]]);
	});

	it("the runtime's change is kept", async () => {
		await loadEdited(source(1, undefined, [1, 2]));
		expect(await changedBack((a) => (a.data.cfg.n = 2))).toEqual([2, 9, [7, 8]]);
	});

	it("a reload of another path leaves the data node and what was written on it as they are", async () => {
		const dir = await loadEdited(source(1, undefined, [1, 2]));
		const cfg = api.data.cfg;
		api.data.cfg.n = 2;
		fs.writeFileSync(path.join(dir, "data", "data.mjs"), edited());
		await api.slothlet.api.reload("other");
		await api.data.ready();
		expect(api.data.cfg).toBe(cfg);
		expect([api.data.cfg.n, api.data.cfg.z, [...api.data.list]]).toEqual([2, undefined, [1, 2]]);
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

	it("a member set to the value it holds takes the file's new value", async () => {
		// Writing a member the value it holds changes nothing, so the reload reads the file (#2536).
		await loadEdited(source(1, undefined, [1, 2]));
		expect(await changedBack((a) => (a.data.cfg.n = 1))).toEqual([5, 9, [7, 8]]);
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
			await api.slothlet.api.reload(".");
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
