/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-lazy-row-g-tenrun.test.vitest.mjs
 *	@Date: 2026-12-28T20:02:29-08:00 (1798516949)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T20:21:26-08:00 (1798518086)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Row G of the #2196 lazy-cause table ("did not reproduce"): a's main at h.x, then an
 * accessor module merged at h; reload("h.x") by path, reload("a") by id, remove("b") — h.x.main
 * answers a's newest code. The row failed once in the lazy-cause runs and never again; the design's
 * protocol is ten runs without a trace on next and on the PR — a repeat failure gets its own cause
 * before the merge, otherwise the row stays recorded as non-reproducing.
 * @module tests/vitests/suites/ownership/ownership-lazy-row-g-tenrun
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "2196-row-g-tenrun");
let seq = 0;

/** The files of each module shape, for a module name and a version. */
const SHAPES = {
	main: (name, version) => ({ "main.mjs": `export const main = () => "${name}-main${version}";\n` }),
	acc: (name, version) => ({
		"shared/box.mjs": `const box = { plain: "${name}${version}", get same() { return "same-${name}${version}"; } };\nexport default box;\n`
	})
};

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each([["eager"], ["lazy"]])("row G of the lazy-cause table (%s)", (mode) => {
	let api;
	let dir;
	let restoreDebugOutput;

	const write = (name, shape, version) => {
		for (const [file, body] of Object.entries(SHAPES[shape](name, version))) {
			const target = path.join(dir, name, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, body);
		}
	};
	const add = (apiPath, name, collision) =>
		api.slothlet.api.add(apiPath, path.join(dir, name), { id: name, ...(collision ? { collision: { mode: collision } } : {}) });
	const read = async (apiPath) => {
		let value = api;
		for (const key of apiPath.split(".")) value = await value?.[key];
		return value;
	};

	beforeEach(async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `${mode}-${++seq}`);
		mkdirSync(path.join(dir, "base", "core"), { recursive: true });
		writeFileSync(path.join(dir, "base", "core", "alpha.mjs"), 'export const alpha = () => "base";\n');
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime: "async", silent: true, api: { collision: { override: true } } });
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
	});

	it("a main reloaded by path and by id, with an accessor module removed after, answers its newest code", async () => {
		write("a", "main", 1);
		write("b", "acc", 1);
		await add("h.x", "a");
		await add("h", "b", "merge");
		write("a", "main", 2);
		await api.slothlet.api.reload("h.x");
		write("a", "main", 3);
		await api.slothlet.api.reload("a");
		await api.slothlet.api.remove("b");

		expect(await (await read("h.x.main"))()).toBe("a-main3");
	});
});
