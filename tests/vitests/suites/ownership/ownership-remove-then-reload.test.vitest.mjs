/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-remove-then-reload.test.vitest.mjs
 *	@Date: 2026-12-25T18:00:00-08:00 (1798250400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T20:21:27-08:00 (1798518087)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A removal and a reload around modules that share a path (#2139): each answer is what a fresh instance
 * making the same adds and removals with the final files gives, value and owner both.
 * @module tests/vitests/suites/ownership/ownership-remove-then-reload
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "2139-remove-then-reload");
let seq = 0;

/** The files of each module shape, for a module name and a version. */
const SHAPES = {
	leaf: (name, version) => ({
		"shared/box.mjs": `export const plain = "${name}${version}";\n`,
		"x.mjs": `export const x = () => "${name}-x${version}";\n`,
		[`only${name}.mjs`]: `export const only${name} = () => "${name}${version}";\n`
	}),
	callable: (name, version) => ({
		"main.mjs": `export default () => "${name}-fn${version}";\nexport const two = () => "${name}-two${version}";\n`,
		"shared/box.mjs": `export const plain = "${name}${version}";\n`
	}),
	main: (name, version) => ({ "main.mjs": `export const main = () => "${name}-main${version}";\n` })
};

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each([["eager"], ["lazy"]])("a removal and a reload around a shared path (%s)", (mode) => {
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
	const add = (name, apiPath, collision) =>
		api.slothlet.api.add(apiPath, path.join(dir, name), { id: name, ...(collision ? { collision: { mode: collision } } : {}) });
	const ownerOf = (apiPath) => resolveWrapper(api.core).____slothlet.handlers.ownership.getCurrentOwner(apiPath)?.moduleID ?? null;
	// Reads one member at a time, so a lazy folder on the way is loaded as a caller's read loads it.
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

	it.each([
		["b", "a1"],
		["h", "a2"]
	])("after reload(%s), removing the module that replaced a callable folder brings its subfolder back", async (reloaded, expected) => {
		write("a", "callable", 1);
		write("b", "leaf", 1);
		await add("a", "h");
		await add("b", "h", "replace");
		write("b", "leaf", 2);
		if (reloaded === "h") write("a", "callable", 2);
		await api.slothlet.api.reload(reloaded);
		await api.slothlet.api.remove("b");

		expect(await read("h.shared.box.plain")).toBe(expected);
		expect(ownerOf("h.shared.box")).toBe("a");
		expect(ownerOf("h.shared.box.plain")).toBe("a");
	});

	it.each([["skip"], ["warn"]])("a module added with %s owns nothing after a reload of the one that stands", async (collision) => {
		for (const name of ["a", "b", "c"]) write(name, "leaf", 1);
		await add("a", "h");
		await add("b", "h", collision);
		await add("c", "h", collision);
		write("a", "leaf", 2);
		await api.slothlet.api.reload("a");

		expect(await read("h.shared.box.plain")).toBe("a2");
		expect(ownerOf("h.shared.box")).toBe("a");
		expect(ownerOf("h.shared.box.plain")).toBe("a");
	});

	it("a reload of the path keeps the module a removal brought back, with its new code", async () => {
		for (const name of ["a", "b", "c"]) write(name, "leaf", 1);
		await add("a", "h");
		await add("b", "h", "merge");
		await add("c", "h", "merge");
		await api.slothlet.api.remove("a");
		for (const name of ["b", "c"]) write(name, "leaf", 2);
		await api.slothlet.api.reload("h");

		// The removal frees the paths a, b and c lost on; the first in the chain takes the freed path —
		// the ruling of 12-26 ("The first in the chain. So if B was added first it takes the slot."),
		// applied to this row (#2196): b was added before c, so b stands with its new code.
		expect(await (await read("h.x"))()).toBe("b-x2");
		expect(await read("h.shared.box.plain")).toBe("b2");
		expect(ownerOf("h.x")).toBe("b");
		expect(ownerOf("h.shared.box.plain")).toBe("b");
	});

	it("a full reload keeps a module removed whose mount path another module's function holds", async () => {
		write("a", "main", 1);
		write("b", "leaf", 1);
		await add("b", "h");
		await add("a", "h.x", "merge-replace");
		await api.slothlet.api.remove("a");
		await api.slothlet.reload();

		expect(await (await read("h.x"))()).toBe("b-x1");
		expect(ownerOf("h.x")).toBe("b");
		expect(ownerOf("h.x.main")).toBe(null);
	});

	// Finding F (#2196): a module mounted twice under one id — a reload by id rebuilds one mount's cache,
	// and the mount it did not rebuild must still answer the edited files' value, not the import Node's
	// cache held from before the edit. RED on this tree and on next's tip (characterization; the fix is
	// design-level — reload-scope-vs-mount semantics — and is not part of the step-3 commit).
	it("a module mounted twice answers its edited files at the mount a reload by id did not rebuild", async () => {
		write("a", "leaf", 1);
		write("b", "leaf", 1);
		await add("a", "g");
		await add("b", "g", "replace");
		await add("b", "h", "replace");
		await api.slothlet.api.remove("a");
		write("b", "leaf", 2);
		await api.slothlet.api.reload("b");

		expect(await read("g.shared.box.plain")).toBe("b2");
		expect(await read("h.shared.box.plain")).toBe("b2");
	});
});
