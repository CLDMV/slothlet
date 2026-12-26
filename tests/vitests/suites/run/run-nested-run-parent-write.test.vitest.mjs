/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-nested-run-parent-write.test.vitest.mjs
 *	@Date: 2026-12-03T00:00:00-08:00 (1796284800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T11:37:34+00:00 (1796297854)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run()'s module-code write stays out of the instance when a run() opens in it, on both runtimes.
 *
 * @description
 * A run() under full isolation keeps a module's write through `self` out of the instance (`#1133`): while the run reads
 * the tree it started on, the write is kept by the run, and once the run has a tree of its own, the write goes into that
 * tree, which the run alone holds. Opening a run() in the run must not change that: after both runs end, the instance
 * holds the value it started with. Partial isolation is the control: module code's writes reach the instance there, and
 * a run() opened in the run does not change that either.
 *
 * Fixture (written to tmp/): `data` exports `cfg` with `n = 1`; `writer` sets and reads `data.cfg.n` through its own
 * `self`, so the write is module code's, not the host's. A last variant writes the top-level path itself
 * (`self.data = { top: 9 }`), the one the run layer's root guard answers for; it runs last because under partial
 * isolation its write reaches the instance and replaces the `data` module.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-nested-run-parent-write");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/data/data.mjs", ["export const cfg = { n: 1 };", "export function ready() {", "\treturn true;", "}"]);
	write("api/extra/extra.mjs", ["export function here() {", "\treturn true;", "}"]);
	write("api/other/other.mjs", ["export function here() {", "\treturn true;", "}"]);
	write("api/writer/writer.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export async function warm() {",
		"\treturn self.data.ready();",
		"}",
		"export async function n() {",
		"\tawait self.data.ready();",
		"\treturn self.data.cfg.n;",
		"}",
		"export async function setN(value) {",
		"\tawait self.data.ready();",
		"\tself.data.cfg.n = value;",
		"\treturn self.data.cfg.n;",
		"}",
		"export async function setData() {",
		"\tawait self.data.ready();",
		"\tself.data = { top: 9 };",
		"\treturn self.data.top;",
		"}",
		"export async function readTop() {",
		"\treturn self.data.top;",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["live", "async"].flatMap((runtime) => ["full", "partial"].map((isolation) => ({ mode, runtime, isolation })))
);

describe.each(CONFIGS)("a run()'s module write with a run() opened in it ($mode, $runtime, $isolation)", ({ mode, runtime, isolation }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({
			base: path.join(ROOT, "api"),
			mode,
			runtime,
			silent: true,
			scope: { isolation }
		});
	});

	afterAll(async () => {
		await api?.shutdown();
		api = null;
	});

	/**
	 * Load the `data` module, so a read after the runs answers its values.
	 * @returns {Promise<void>}
	 */
	async function loaded() {
		await api.data.ready();
	}

	it("the write stays out of the instance once both runs end", async () => {
		await api.writer.warm();
		const run = await api.slothlet.context.run({}, async () => {
			await api.writer.setN(2);
			return api.slothlet.context.run({}, async () => {
				await wait(5);
				return api.writer.n();
			});
		});
		await loaded();
		expect(await run).toEqual(2);
		expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 2);
		expect(await api.writer.n()).toBe(isolation === "full" ? 1 : 2);
	});

	it("the write stays out of the instance when the run() opens after a tree change", async () => {
		await api.writer.warm();
		const run = await api.slothlet.context.run({}, async () => {
			await api.writer.setN(2);
			await api.slothlet.api.add("extra", path.join(ROOT, "api", "extra"), { id: "extra" });
			return api.slothlet.context.run({}, async () => {
				await wait(5);
				return api.writer.n();
			});
		});
		await loaded();
		expect(await run).toEqual(2);
		expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 2);
		expect(await api.writer.n()).toBe(isolation === "full" ? 1 : 2);
	});

	it("the write stays out of the instance when the run() opened in it makes a tree change too", async () => {
		await api.writer.warm();
		const run = await api.slothlet.context.run({}, async () => {
			await api.writer.setN(2);
			await api.slothlet.api.add("extra", path.join(ROOT, "api", "extra"), { id: "extra" });
			return api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra2", path.join(ROOT, "api", "extra"), { id: "extra2" });
				await wait(5);
				return api.writer.n();
			});
		});
		await loaded();
		expect(await run).toEqual(2);
		expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 2);
		expect(await api.writer.n()).toBe(isolation === "full" ? 1 : 2);
	});

	it("the write stays out of the instance when the run() opened in it opens during a reload", async () => {
		await api.writer.warm();
		await api.slothlet.context.run({}, async () => {
			await api.writer.setN(2);
			await api.slothlet.api.add("extra", path.join(ROOT, "api", "extra"), { id: "extra" });
			const reloaded = api.slothlet.api.reload("other");
			await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra2", path.join(ROOT, "api", "extra"), { id: "extra2" });
				await wait(5);
				return api.data.ready();
			});
			await reloaded;
			await loaded();
		});
		await loaded();
		expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 2);
		expect(await api.writer.n()).toBe(isolation === "full" ? 1 : 2);
	});

	it("the write stays out of the instance when the run() opened in it opens before a reload", async () => {
		await api.writer.warm();
		await api.slothlet.context.run({}, async () => {
			await api.writer.setN(2);
			await api.slothlet.api.add("extra", path.join(ROOT, "api", "extra"), { id: "extra" });
			await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra2", path.join(ROOT, "api", "extra"), { id: "extra2" });
				await wait(5);
				return api.data.ready();
			});
			await api.slothlet.api.reload("other");
			await loaded();
		});
		await loaded();
		expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 2);
		expect(await api.writer.n()).toBe(isolation === "full" ? 1 : 2);
	});

	it("a run() with no write of its own keeps the outer run()'s write out of the instance", async () => {
		await api.writer.warm();
		const run = await api.slothlet.context.run({}, async () => {
			await api.writer.setN(7);
			return api.slothlet.context.run({}, () => api.data.ready());
		});
		await loaded();
		expect(await run).toBe(true);
		expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 7);
		expect(await api.writer.n()).toBe(isolation === "full" ? 1 : 7);
	});

	it("a write of the run() opened in it stays out of the instance, and so does the outer run()'s", async () => {
		await api.writer.warm();
		const run = await api.slothlet.context.run({}, async () => {
			await api.writer.setN(2);
			return api.slothlet.context.run({}, async () => {
				await api.writer.setN(7);
				return api.writer.n();
			});
		});
		await loaded();
		expect(await run).toEqual(7);
		expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 7);
		expect(await api.writer.n()).toBe(isolation === "full" ? 1 : 7);
	});

	it("without a run() opened in it, the write stays out of the instance", async () => {
		await api.writer.warm();
		const run = await api.slothlet.context.run({}, async () => {
			await api.writer.setN(2);
			return api.writer.n();
		});
		await loaded();
		expect(await run).toEqual(2);
		expect(api.data.cfg.n).toBe(isolation === "full" ? 1 : 2);
		expect(await api.writer.n()).toBe(isolation === "full" ? 1 : 2);
	});

	it("the parent's top-level write stays out of the instance once both runs end", async () => {
		await api.writer.warm();
		await loaded();
		await api.slothlet.context.run({}, async () => {
			await api.writer.setData();
			await api.slothlet.api.add("extra", path.join(ROOT, "api", "extra"), { id: "extra" });
			return api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra2", path.join(ROOT, "api", "extra"), { id: "extra2" });
				await wait(5);
				return api.writer.readTop();
			});
		});
		expect(api.data?.top).toBe(isolation === "full" ? undefined : 9);
		expect(api.data?.cfg?.n).toBe(isolation === "full" ? 1 : undefined);
	});
});
