/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-reload-lazy-loaded-node.test.vitest.mjs
 *	@Date: 2026-12-19T05:30:19-08:00 (1797687019)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T05:39:00-08:00 (1797687540)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `reload()` inside a `run()` reads every file again for the run, also the files of a module mounted
 * with `api.add()` whose lazy node the instance loaded before the run: inside the run the node answers from the file as
 * the reload read it, as in eager mode and as a node never loaded before. The instance outside the run keeps the file
 * as it loaded it. A load of the node still going across the run's reload does not keep the old file in the run either.
 *
 * Fixture (written at run time, one folder per case): a base folder with `root.mjs`, and `mnt/q/w.mjs` (with a sibling
 * `mnt/q/z.mjs`) mounted at `mnt` with `api.add()`; `w.mjs`'s `v()` answers `"v1"` until the case rewrites it to
 * answer `"v2"`.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-reload-lazy-loaded-node");
const ENTERED = Symbol.for("slothlet.test.run-reload-lazy-loaded-node.entered");
const GATE = Symbol.for("slothlet.test.run-reload-lazy-loaded-node.gate");
const V1 = 'export function v() {\n\treturn "v1";\n}\n';
const V2 = 'export function v() {\n\treturn "v2";\n}\n';
const V1_HELD = [
	'globalThis[Symbol.for("slothlet.test.run-reload-lazy-loaded-node.entered")]();',
	'await globalThis[Symbol.for("slothlet.test.run-reload-lazy-loaded-node.gate")];',
	V1
].join("\n");

let caseCount = 0;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	delete globalThis[ENTERED];
	delete globalThis[GATE];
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
 * Write a fresh fixture folder for one case and load an instance on it, with `mnt` mounted.
 * @param {"lazy"|"eager"} mode - The instance's mode.
 * @param {"async"|"live"} runtime - The instance's runtime.
 * @param {string} [first=V1] - What `w.mjs` holds when the instance loads.
 * @returns {Promise<{api: object, file: string}>} The instance's api and the path of `w.mjs`.
 */
async function setup(mode, runtime, first = V1) {
	const dir = path.join(ROOT, `case-${++caseCount}`);
	mkdirSync(path.join(dir, "api"), { recursive: true });
	mkdirSync(path.join(dir, "mnt", "q"), { recursive: true });
	writeFileSync(path.join(dir, "api", "root.mjs"), 'export function hi() {\n\treturn "hi";\n}\n');
	const file = path.join(dir, "mnt", "q", "w.mjs");
	writeFileSync(file, first);
	writeFileSync(path.join(dir, "mnt", "q", "z.mjs"), 'export function v() {\n\treturn "z";\n}\n');
	const api = await slothlet({ base: path.join(dir, "api"), mode, runtime, silent: true });
	await api.slothlet.api.add("mnt", path.join(dir, "mnt"));
	return { api, file };
}

/**
 * In a run: rewrite `w.mjs` to answer `"v2"`, reload, and read `v()`.
 * @param {object} api - The instance's api.
 * @param {string} file - The path of `w.mjs`.
 * @returns {Promise<string>} What `v()` answers in the run after its reload.
 */
function reloadInRun(api, file) {
	return api.slothlet.context.run({}, async () => {
		writeFileSync(file, V2);
		await api.slothlet.reload();
		return await api.mnt.q.w.v();
	});
}

describe.each(["async", "live"])("a run's reload() rereads a mounted file a lazy node loaded before the run (%s)", (runtime) => {
	it("eager: the run answers from the file the reload read, the instance from the file it loaded", async () => {
		const { api, file } = await setup("eager", runtime);
		try {
			expect(await api.mnt.q.w.v()).toBe("v1");
			expect(await reloadInRun(api, file)).toBe("v2");
			expect(await api.mnt.q.w.v()).toBe("v1");
		} finally {
			await api.shutdown();
		}
	});

	it("lazy, the node loaded before the run: the run answers from the file the reload read", async () => {
		const { api, file } = await setup("lazy", runtime);
		try {
			await api.mnt.q.w;
			expect(await api.mnt.q.w.v()).toBe("v1");
			expect(await reloadInRun(api, file)).toBe("v2");
		} finally {
			await api.shutdown();
		}
	});

	it("lazy, the node loaded before the run: the instance outside the run still answers from the file it loaded", async () => {
		const { api, file } = await setup("lazy", runtime);
		try {
			await api.mnt.q.w;
			await reloadInRun(api, file);
			expect(await api.mnt.q.w.v()).toBe("v1");
		} finally {
			await api.shutdown();
		}
	});

	it("lazy, only the folder holding the node loaded before the run: the run answers from the file the reload read", async () => {
		const { api, file } = await setup("lazy", runtime);
		try {
			await api.mnt.q;
			expect(await reloadInRun(api, file)).toBe("v2");
			expect(await api.mnt.q.w.v()).toBe("v1");
		} finally {
			await api.shutdown();
		}
	});

	it("lazy, a sibling loaded before the run: the run answers from the file the reload read", async () => {
		const { api, file } = await setup("lazy", runtime);
		try {
			await api.mnt.q.z;
			expect(await reloadInRun(api, file)).toBe("v2");
		} finally {
			await api.shutdown();
		}
	});

	it("lazy, the node never loaded: the run answers from the file the reload read", async () => {
		const { api, file } = await setup("lazy", runtime);
		try {
			expect(await reloadInRun(api, file)).toBe("v2");
		} finally {
			await api.shutdown();
		}
	});

	it("lazy, the node's load started before the run and still going across its reload: the run answers from the file the reload read", async () => {
		const entered = gate();
		const held = gate();
		globalThis[ENTERED] = entered.release;
		globalThis[GATE] = held.promise;
		const { api, file } = await setup("lazy", runtime, V1_HELD);
		try {
			const pending = api.mnt.q.w.v();
			await entered.promise;
			const inRun = await api.slothlet.context.run({}, async () => {
				writeFileSync(file, V2);
				await api.slothlet.reload();
				const read = api.mnt.q.w.v();
				held.release();
				return await read;
			});
			expect(inRun).toBe("v2");
			expect(await pending).toBe("v1");
			expect(await api.mnt.q.w.v()).toBe("v1");
		} finally {
			held.release();
			await api.shutdown();
		}
	});

	it("lazy, the node's load started in the run before its reload and still going across it: the run answers from the file the reload read", async () => {
		const entered = gate();
		const held = gate();
		globalThis[ENTERED] = entered.release;
		globalThis[GATE] = held.promise;
		const { api, file } = await setup("lazy", runtime, V1_HELD);
		try {
			let pending;
			const inRun = await api.slothlet.context.run({}, async () => {
				pending = api.mnt.q.w.v();
				await entered.promise;
				writeFileSync(file, V2);
				await api.slothlet.reload();
				const read = api.mnt.q.w.v();
				held.release();
				return await read;
			});
			expect(inRun).toBe("v2");
			await pending;
			expect(await api.mnt.q.w.v()).toBe("v1");
		} finally {
			held.release();
			await api.shutdown();
		}
	});
});
