/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-holder-check.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:59-08:00 (1798825619)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Whether a node holds data is a question about that node, asked once for the pass that makes its members,
 * not once a member: the answer lists the node's keys, so asking it per member makes an add, a read or a reload cost the
 * square of the member count (#1464). The rows count the checks, not the time.
 *
 * Each row writes its own module, a default object of the given size, to a temporary directory.
 * @module tests/vitests/suites/proxies/api-structure-close-holder-check
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const asked = vi.hoisted(() => ({ paths: [] }));

vi.mock("#helpers/structure-close", async (importOriginal) => {
	const actual = await importOriginal();
	return {
		...actual,
		holdsData: (internal, wrapper) => {
			asked.paths.push(internal.apiPath);
			return actual.holdsData(internal, wrapper);
		}
	};
});

import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_structure_close/api");
const MEMBERS = {
	strings: (i) => `"v${i}"`,
	functions: (i) => `function f${i}() {}`,
	objects: (i) => `{ p: ${i} }`
};

describe.each(["eager", "lazy"])("a node is asked whether it holds data once a pass (%s)", (mode) => {
	let api;
	let dir;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (dir) rmSync(dir, { recursive: true, force: true });
		dir = null;
	});

	/**
	 * Count the checks made of the node at `q` while a module of `count` members is added, read and reloaded.
	 * @param {function(number): string} member - The source of one member.
	 * @param {number} count - How many members.
	 * @returns {Promise<{add: number, reload: number}>} The checks made of `q`.
	 */
	const checks = async (member, count) => {
		dir = mkdtempSync(join(tmpdir(), "slothlet-1464-holder-"));
		const members = Array.from({ length: count }, (_, i) => `k${i}: ${member(i)}`);
		writeFileSync(join(dir, "q.mjs"), `export default { ${members.join(", ")} };\n`);
		api = await slothlet({ base: BASE, mode, silent: true });
		const taken = () => asked.paths.splice(0).filter((path) => path === "q").length;
		taken();
		await api.slothlet.api.add("q", dir, { id: "q" });
		expect(await api.q.k0).toBeDefined();
		const add = taken();
		await api.slothlet.api.reload("q");
		expect(await api.q.k0).toBeDefined();
		const reload = taken();
		await api.slothlet.shutdown();
		api = null;
		rmSync(dir, { recursive: true, force: true });
		dir = null;
		return { add, reload };
	};

	it.each(Object.keys(MEMBERS))("for %s, as many checks at 200 members as at 10", async (kind) => {
		const few = await checks(MEMBERS[kind], 10);
		const many = await checks(MEMBERS[kind], 200);
		expect(many).toEqual(few);
		expect(many.add).toBeLessThanOrEqual(3);
		expect(many.reload).toBeLessThanOrEqual(3);
	});

	/**
	 * Add a default object holding one data member and `grow()`, which gives the object `count` more.
	 * @param {number} count - How many members `grow()` adds.
	 * @returns {Promise<function(): number>} The checks made of `q` since the last call.
	 */
	const growing = async (count) => {
		dir = mkdtempSync(join(tmpdir(), "slothlet-1464-holder-"));
		writeFileSync(
			join(dir, "q.mjs"),
			`const held = { k0: "v0", grow() { for (let i = 0; i < ${count}; i++) held["g" + i] = { i }; } };\nexport default held;\n`
		);
		api = await slothlet({ base: BASE, mode, silent: true });
		await api.slothlet.api.add("q", dir, { id: "q" });
		expect(await api.q.k0).toBe("v0");
		return () => asked.paths.splice(0).filter((path) => path === "q").length;
	};

	it("no check for a value written to it", async () => {
		const taken = await growing(0);
		taken();
		for (let i = 0; i < 50; i++) api.q[`w${i}`] = { i };
		expect(api.q.w49.i).toBe(49);
		expect(taken()).toBe(0);
	});

	it("one check for the members its module added since", async () => {
		const taken = await growing(50);
		await api.q.grow();
		taken();
		expect(Object.keys(api.q)).toContain("g49");
		expect(api.q.g49.i).toBe(49);
		expect(taken()).toBeLessThanOrEqual(1);
	});
});
