/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-stack-settle.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A removal of a module by its ID over a base node that has not loaded yet (#1446, #1449).
 *
 * @description
 * - A removal loads the nodes at and under the module's paths that have not loaded, to know what they hold. When one of
 *   those loads throws, the removal throws and leaves everything as it was: the values, the keys, who owns each path;
 *   the module is still there. The expected reading is the eager twin's: an instance that made the same add and no removal.
 * - A replacing add over a base node that has not loaded, then its removal, gives the base node back, and a reload by path
 *   after it reads the same.
 *
 * Fixture (written at run time): `api/tree/first/cns/cns.mjs`, a default function answering "cns" with a named export `y`,
 * which throws when it loads while `globalThis.__removeStackSettleBoom` is set.
 *
 * @module tests/vitests/suites/core/remove-stack-settle
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const BOOM = "__removeStackSettleBoom";
let root = null;
let base = null;

beforeAll(() => {
	root = makeTestTmpDirSync("remove-stack-settle");
	base = path.join(root, "api");
	mkdirSync(path.join(base, "tree", "first", "cns"), { recursive: true });
	writeFileSync(
		path.join(base, "tree", "first", "cns", "cns.mjs"),
		`if (globalThis.${BOOM}) throw new Error("boom");\nexport default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n`
	);
});

afterAll(() => {
	delete globalThis[BOOM];
	if (root) rmSync(root, { recursive: true, force: true });
});

/**
 * What `tree.first` lists and what `tree.first.cns` answers and holds, read by descriptor.
 * @param {object} api - The api.
 * @returns {object} The reading.
 */
function reading(api) {
	const node = api.tree.first.cns;
	const members = {};
	for (const key of Reflect.ownKeys(node)) {
		if (typeof key !== "string" || key === "length" || key === "name" || key === "prototype") continue;
		const descriptor = Object.getOwnPropertyDescriptor(node, key);
		members[key] =
			"value" in descriptor
				? { value: typeof descriptor.value === "function" ? `fn:${descriptor.value()}` : descriptor.value }
				: { accessor: true };
	}
	return { first: Object.keys(api.tree.first), call: node(), members };
}

/**
 * Who owns `tree.first.cns` and what the ownership record lists for it.
 * @param {object} api - The api.
 * @returns {object} The answers.
 */
function ownership(api) {
	const record = resolveWrapper(api.tree).____slothlet.handlers.ownership;
	return {
		current: record.getCurrentOwner("tree.first.cns")?.moduleID ?? null,
		stack: (record.pathToModule.get("tree.first.cns") ?? []).map((entry) => entry.moduleID),
		paths: [...(record.moduleToPath.get("m1") ?? [])].sort()
	};
}

/**
 * An instance whose `tree.first` has loaded and `tree.first.cns` has not (lazy), or has (eager).
 * @param {string} mode - `"lazy"` or `"eager"`.
 * @returns {Promise<object>} The api.
 */
async function make(mode) {
	const api = await slothlet({ mode, base, silent: true, api: { collision: { override: true } } });
	await api.tree;
	await api.tree.first;
	return api;
}

describe("a removal whose load throws leaves the api as it was", () => {
	// A merging add reads the base node as it lands, which loads it: only a replacing add leaves it unloaded for the removal.
	it("reads, lists and answers ownership as before a failed removal of an m1 added with replace", async () => {
		const twin = await make("eager");
		await twin.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: "replace" } });
		const expected = reading(twin);
		await twin.slothlet.shutdown();

		globalThis[BOOM] = true;
		const api = await make("lazy");
		try {
			await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: "replace" } });
			expect(reading(api)).toEqual(expected);
			const owned = ownership(api);
			expect(owned.current).toBe("m1");
			await expect(api.slothlet.api.remove("m1")).rejects.toThrow();
			expect(reading(api)).toEqual(expected);
			expect(ownership(api)).toEqual(owned);
		} finally {
			delete globalThis[BOOM];
			await api.slothlet.shutdown();
		}
	});
});

describe("a replacing add over a base node that has not loaded, removed", () => {
	for (const m1Mode of ["replace", "merge-replace"]) {
		it(`gives the base node back after an m1 added with ${m1Mode}`, async () => {
			const plain = await make("eager");
			const expected = reading(plain);
			await plain.slothlet.shutdown();

			const api = await make("lazy");
			try {
				await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: m1Mode } });
				await api.slothlet.api.remove("m1");
				await api.tree.first.cns;
				expect(reading(api)).toEqual(expected);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it(`gives the base node back through a reload by path after an m1 added with ${m1Mode}`, async () => {
			const plain = await make("eager");
			const expected = reading(plain);
			await plain.slothlet.shutdown();

			const api = await make("lazy");
			try {
				await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: m1Mode } });
				await api.slothlet.api.remove("m1");
				await api.slothlet.api.reload("tree.first");
				await api.tree;
				await api.tree.first;
				await api.tree.first.cns;
				expect(reading(api)).toEqual(expected);
			} finally {
				await api.slothlet.shutdown();
			}
		});
	}
});
