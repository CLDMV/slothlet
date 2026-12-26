/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-remove-merged-accessor.test.vitest.mjs
 *	@Date: 2026-12-22T13:02:12-08:00 (1797973332)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T18:21:35-08:00 (1798251695)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Removing a module whose members merged onto another module's node takes the module's
 * accessors back as it takes its data members back (#2132).
 *
 * @description
 * A module adds a file whose default export merges onto an existing node (`h.box`): its data members
 * and an accessor member of its own. Removing the module must leave nothing it contributed — the
 * accessor reads as no member, is listed by no key, owns no path in the ownership records, and is in
 * no leaf the module reports, exactly as a data member it contributed is — and an accessor the base
 * also holds comes back as the base's, as a data member the base also holds does. Seen in every
 * collision mode, eager and lazy.
 *
 * Runs across mode (eager/lazy) × runtime (async/live) × collision (merge, replace, merge-replace).
 *
 * @module tests/vitests/suites/addapi/addapi-remove-merged-accessor
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from "vitest";
import path from "node:path";
import fs from "node:fs/promises";
import { ArrayMethods, mapList } from "#helpers/intrinsics";
import slothlet from "@cldmv/slothlet";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

// Fixture folders, created next to this test file and removed after the run. `base` stays empty —
// the modules are mounted onto the api with add(), as the issue's repro does.
const testDir = path.join(import.meta.dirname, "temp-2132-merged-accessor");
const baseDir = path.join(testDir, "base");

/**
 * The added module's leaf: data members, a member over the base's `sub`, and an accessor of its own.
 */
const X_DIR = "x";

/**
 * The added module's leaf for the rows where the base holds an accessor of the same name.
 */
const X_MINE_DIR = "x-mine";

/**
 * Create the fixture folders the suite mounts.
 * @returns {Promise<void>}
 */
async function setupFixtures() {
	await fs.rm(testDir, { recursive: true, force: true });
	await fs.mkdir(path.join(baseDir, "h"), { recursive: true });
	await fs.mkdir(path.join(testDir, X_DIR), { recursive: true });
	await fs.mkdir(path.join(testDir, X_MINE_DIR), { recursive: true });
	await fs.writeFile(path.join(baseDir, "h", "box.mjs"), "export default { plain: 1, sub: { s: 1 } };\n");
	await fs.writeFile(path.join(baseDir, "h", "mine.mjs"), 'export default { plain: 1, get mine() { return "base"; } };\n');
	// The base holds an accessor keyed by a symbol, and one whose key holds a dot.
	await fs.writeFile(path.join(baseDir, "h", "symkey.mjs"), 'export default { plain: 1, get [Symbol("rvq")]() { return "base-sym"; } };\n');
	await fs.writeFile(path.join(baseDir, "h", "dotkey.mjs"), 'export default { plain: 1, get "a.b"() { return "base-dot"; } };\n');
	await fs.writeFile(
		path.join(testDir, X_DIR, "box.mjs"),
		'export default { plain: 2, sub: "add-sub", get me() { return this.plain; } };\n'
	);
	// The added module holds a member keyed by the symbol's text, and a nested member under a name the
	// base's dotted key reads as.
	await fs.writeFile(path.join(testDir, X_DIR, "symkey.mjs"), 'export default { "Symbol(rvq)": "x" };\n');
	await fs.writeFile(path.join(testDir, X_DIR, "dotkey.mjs"), "export default { a: { b: 2 } };\n");
	await fs.writeFile(path.join(testDir, X_MINE_DIR, "mine.mjs"), 'export default { plain: 2, get mine() { return "x"; } };\n');
}

beforeAll(setupFixtures);
afterAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
});

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const collision of ["merge", "replace", "merge-replace"]) CONFIGS.push({ mode, runtime, collision });

for (const { mode, runtime, collision } of CONFIGS) {
	describe(`a removal takes a merged accessor back as it takes a data member back (${mode}/${runtime}/${collision})`, () => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/**
		 * Create an instance with this suite's matrix config and every mutation enabled.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createInstance() {
			return slothlet({
				base: baseDir,
				mode,
				runtime,
				silent: true,
				api: { collision: { mode: { initial: "merge", api: collision } }, mutations: { add: true, remove: true } }
			});
		}

		it("the accessor is gone from the keys, the reads and the ownership records after the removal", async () => {
			api = await createInstance();
			await api.h.box;
			await api.slothlet.api.add("h.box", path.join(testDir, X_DIR, "box.mjs"), { id: "x", collision: { mode: collision } });
			// The merge is live: the module's members answer, its accessor among them.
			expect(Object.keys(api.h.box)).toContain("me");
			expect(api.h.box.me).toBe(collision === "merge" ? 1 : 2);
			const owners = await api.slothlet.owner.get("h.box.me");
			expect(owners === null ? [] : [...owners]).toContain("x");
			// An accessor is listed as a member of its own, not as a callable leaf: the default list names
			// the callable paths alone, as it names no data member, and the details list the accessor's
			// kind as the data kind, as any member that answers through the node's is.
			expect(mapList(await api.slothlet.api.leaves("x"), (leaf) => leaf.join("."))).not.toContain("h.box.me");
			const detailed = await api.slothlet.api.leaves("x", { details: true });
			const meLeaf = ArrayMethods.find(detailed, (leaf) => leaf.path.join(".") === "h.box.me");
			expect(meLeaf?.kind).toBe("data");

			await api.slothlet.api.remove("x");

			// Nothing x contributed is left: the accessor reads as no member, is listed by no key, and
			// the ownership records name no owner for its path — exactly as a data member it
			// contributed is, whose reads answer the base's values again.
			expect([...Object.keys(api.h.box)].sort()).toEqual(["plain", "sub"]);
			expect(api.h.box.me).toBeUndefined();
			expect(api.h.box.plain).toBe(1);
			expect(api.h.box.sub).toEqual({ s: 1 });
			expect(await api.slothlet.owner.get("h.box.me")).toBeNull();
			await expect(api.slothlet.api.leaves("x")).rejects.toThrow();
		});

		it("an accessor the base also holds comes back as the base's after the removal", async () => {
			api = await createInstance();
			await api.h.mine;
			await api.slothlet.api.add("h.mine", path.join(testDir, X_MINE_DIR, "mine.mjs"), {
				id: "x",
				collision: { mode: collision }
			});
			expect(Object.keys(api.h.mine)).toContain("mine");
			expect(api.h.mine.mine).toBe(collision === "merge" ? "base" : "x");

			await api.slothlet.api.remove("x");

			// What x's accessor covered comes back as the base's does, as a data member the base also
			// holds comes back with its own value.
			expect([...Object.keys(api.h.mine)].sort()).toEqual(["mine", "plain"]);
			expect(api.h.mine.mine).toBe("base");
			expect(api.h.mine.plain).toBe(1);
		});

		it("a member the module keyed by a symbol's text or under a dotted name is taken back like its others", async () => {
			api = await createInstance();
			await api.h.symkey;
			await api.slothlet.api.add("h.symkey", path.join(testDir, X_DIR, "symkey.mjs"), { id: "x", collision: { mode: collision } });
			// The member x keyed by the symbol's text is a member of its own, beside the base's symbol
			// member: it comes off with x's others, no string member of that name is left, and the base's
			// symbol member still answers.
			await api.slothlet.api.remove("x");
			expect([...Object.keys(api.h.symkey)].sort()).toEqual(["plain"]);
			const S = Object.getOwnPropertySymbols(api.h.symkey).find((v) => String(v) === "Symbol(rvq)");
			expect(S).toBeDefined();
			expect(api.h.symkey[S]).toBe("base-sym");

			await api.h.dotkey;
			await api.slothlet.api.add("h.dotkey", path.join(testDir, X_DIR, "dotkey.mjs"), { id: "x", collision: { mode: collision } });
			// The base's member keyed "a.b" is one member, not the nested path x adds: x's `a` comes off
			// with x's others, and the base's member still answers.
			await api.slothlet.api.remove("x");
			expect([...Object.keys(api.h.dotkey)].sort()).toEqual(["a.b", "plain"]);
			expect(api.h.dotkey.a).toBeUndefined();
			expect(api.h.dotkey["a.b"]).toBe("base-dot");
		});
	});
}
