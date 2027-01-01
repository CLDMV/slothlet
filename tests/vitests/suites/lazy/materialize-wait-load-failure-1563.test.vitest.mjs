/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/materialize-wait-load-failure-1563.test.vitest.mjs
 *	@Date: 2026-12-31T21:40:44-08:00 (1798782044)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T21:49:02-08:00 (1798782542)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A background lazy load that fails settles its place in the materialization count and surfaces the error
 * (#1563).
 *
 * @description
 * With `loader: { materialize: true }` and a lazy folder whose file fails to import, the failed load left its wrapper
 * counted for good: `materialize.wait()` never settled, `materialized:complete` never fired, the `loader.materialize`
 * callback never ran, and the error surfaced nowhere (not even as a warning). The rows expect the settled contract: the
 * wait completes, the failure is reported as a warning, completion is announced with the callback run, and the failed
 * node itself still refuses its call with the import error. A folder that loads cleanly pins the contract the failure
 * path must not disturb.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { rmSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { makeFileWriter } from "../../setup/file-writer.mjs";
import { settles } from "../../setup/flow.mjs";

const ROOT = path.join(process.cwd(), "tmp", "materialize-wait-load-failure-1563");
const BASE = path.join(ROOT, "api");

const write = makeFileWriter(ROOT);

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/ok/a.mjs", ["export const a = 1;"]);
	write("api/broken/b.mjs", ['import "does-not-exist-xyz";', "export const b = 1;"]);
	write("ok-only/api/ok/a.mjs", ["export const a = 1;"]);
	write("removed/api/broken/b.mjs", ['import "does-not-exist-xyz";', "export const b = 1;"]);
	write("removed/api/ok/a.mjs", ["export const a = 1;"]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * What a step answers, as an error's code or its message.
 * @param {Function} step - The step.
 * @returns {Promise<string>} The answer.
 */
const answered = async (step) => {
	try {
		return await step();
	} catch (error) {
		return `ERR:${error?.code ?? error?.message}`;
	}
};

describe("a failed background load settles the materialization count (#1563)", () => {
	it("the wait completes with the failure reported as a warning", async () => {
		const api = await slothlet({ base: BASE, mode: "lazy", silent: true, loader: { materialize: true } });
		expect(await settles(api)).toBe(true);
		const warnings = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_LOAD_FAILED");
		expect(warnings).toHaveLength(1);
		await api.slothlet.shutdown();
	});

	it("completion is announced and the materialize callback runs", async () => {
		let completed = 0;
		let callbackRan = 0;
		const api = await slothlet({
			base: BASE,
			mode: "lazy",
			silent: true,
			loader: {
				materialize: () => {
					callbackRan++;
				}
			}
		});
		api.slothlet.lifecycle.on("materialized:complete", () => {
			completed++;
		});
		expect(await settles(api)).toBe(true);
		expect(completed).toBe(1);
		expect(callbackRan).toBe(1);
		await api.slothlet.shutdown();
	});

	it("the failed node still refuses its call with the import error", async () => {
		const api = await slothlet({ base: BASE, mode: "lazy", silent: true, loader: { materialize: true } });
		expect(await settles(api)).toBe(true);
		expect(await answered(() => api.broken.b)).toBe("ERR:MODULE_IMPORT_FAILED");
		await api.slothlet.shutdown();
	});

	it("a second failed attempt warns again and moves no count", async () => {
		const api = await slothlet({ base: BASE, mode: "lazy", silent: true, loader: { materialize: true } });
		expect(await settles(api)).toBe(true);
		const before = api.slothlet.materialize.get();
		expect(await answered(() => api.broken.b)).toBe("ERR:MODULE_IMPORT_FAILED");
		const warnings = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_LOAD_FAILED");
		expect(warnings).toHaveLength(2);
		const after = api.slothlet.materialize.get();
		expect(after.total).toBe(before.total);
		expect(after.materialized).toBe(before.materialized);
		expect(after.remaining).toBe(before.remaining);
		await api.slothlet.shutdown();
	});

	it("a failed node removed from the api gives up its place in the total", async () => {
		const api = await slothlet({
			base: path.join(path.dirname(BASE), "removed", "api"),
			mode: "lazy",
			silent: true,
			loader: { materialize: true },
			api: { mutations: { add: true, remove: true, reload: true } }
		});
		expect(await settles(api)).toBe(true);
		const before = api.slothlet.materialize.get();
		expect(before.total).toBe(2);
		await api.slothlet.api.remove("broken");
		const after = api.slothlet.materialize.get();
		expect(after.total).toBe(1);
		expect(after.remaining).toBe(0);
		await api.slothlet.shutdown();
	});
});

describe("a clean background load keeps its contract (#1563)", () => {
	it("the wait completes, completion is announced and the callback runs", async () => {
		let completed = 0;
		let callbackRan = 0;
		const api = await slothlet({
			base: path.join(path.dirname(BASE), "ok-only"),
			mode: "lazy",
			silent: true,
			loader: {
				materialize: () => {
					callbackRan++;
				}
			}
		});
		api.slothlet.lifecycle.on("materialized:complete", () => {
			completed++;
		});
		expect(await settles(api)).toBe(true);
		expect(completed).toBe(1);
		expect(callbackRan).toBe(1);
		await api.slothlet.shutdown();
	});
});
