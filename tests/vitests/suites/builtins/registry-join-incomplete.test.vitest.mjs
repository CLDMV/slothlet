/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/registry-join-incomplete.test.vitest.mjs
 *	@Date: 2026-11-30T23:43:21-08:00 (1796111001)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:54:24-08:00 (1796111664)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview builtins-registry: a copy whose family table is empty or misses a family never creates or publishes the
 * realm's registry; it joins a valid registry it finds, and otherwise runs uncovered. A copy with the full table that
 * loads later creates the registry, and its brand calls are answered.
 *
 * @description
 * The creator's table is final for the process, so a copy that publishes from a partial table would fix the process at
 * partial coverage. Each row runs in a fresh Node process, so the global holds no registry when it starts.
 * @module tests/vitests/suites/builtins/registry-join-incomplete
 */

import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
// This copy joins (and, first in the worker, publishes) the realm's registry with its full family table.
import "#helpers/intrinsics";
import { createBuiltinsRegistry, joinBuiltinsRegistry, REGISTRY_KEY } from "#helpers/builtins-registry";
import { MAP_ONLY } from "./registry-families.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const REGISTRY_FILE = pathToFileURL(path.join(ROOT, "src/lib/helpers/builtins-registry.mjs")).href;
const INDEX_FILE = pathToFileURL(path.join(ROOT, "src/lib/patches/builtins/index.mjs")).href;
const MAP_ONLY_FILE = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), "registry-families.mjs")).href;

/**
 * Run a module script in a fresh Node process and parse the JSON it prints.
 * @param {string} body - The script, with `join`, `FULL`, `MAP_ONLY` and `KEY` in scope.
 * @returns {*} What it printed.
 */
function fresh(body) {
	const code = `
		import { joinBuiltinsRegistry as join } from ${JSON.stringify(REGISTRY_FILE)};
		import FULL from ${JSON.stringify(INDEX_FILE)};
		import { MAP_ONLY } from ${JSON.stringify(MAP_ONLY_FILE)};
		const KEY = Symbol.for("cldmv.slothlet.builtins");
		const notes = [];
		const debug = (line) => notes.push(line);
		const out = await (async () => { ${body} })();
		process.stdout.write(JSON.stringify(out));
	`;
	return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" }));
}

describe("builtins-registry > join with an incomplete family table", () => {
	it("an empty table, first in the process: nothing is created or published", () => {
		const out = fresh(`
			const joined = join([], { debug });
			return { joined: joined === null, published: Object.getOwnPropertyDescriptor(globalThis, KEY) !== undefined, notes };
		`);
		expect(out.joined).toBe(true);
		expect(out.published).toBe(false);
		expect(out.notes.length).toBe(1);
	});

	it("a partial table, first in the process: nothing is created or published", () => {
		const out = fresh(`
			const joined = join(MAP_ONLY, { debug });
			return { joined: joined === null, published: Object.getOwnPropertyDescriptor(globalThis, KEY) !== undefined };
		`);
		expect(out).toEqual({ joined: true, published: false });
	});

	it("an empty table first, the full table second: the second creates the registry and its brand calls are answered", () => {
		const out = fresh(`
			const first = join([]);
			const second = join(FULL);
			const published = Object.getOwnPropertyDescriptor(globalThis, KEY)?.value === second;
			const token = second.acquire();
			const front = second.front(new Map(), {}, { call: (key) => (key === "Map.prototype.get" ? "answered" : second.UNHANDLED), kind: () => "Map" });
			let answer;
			try {
				answer = Map.prototype.get.call(front, "k");
			} finally {
				second.release(token);
			}
			const third = join([]);
			return { first: first === null, published, answer, third: third === second };
		`);
		expect(out).toEqual({ first: true, published: true, answer: "answered", third: true });
	});

	it("an empty or partial table with a valid registry on the global joins it", () => {
		const existing = globalThis[REGISTRY_KEY];
		expect(existing, "this copy's own load published the realm's registry").toBeTypeOf("object");
		expect(joinBuiltinsRegistry([])).toBe(existing);
		expect(joinBuiltinsRegistry(MAP_ONLY)).toBe(existing);
	});

	it("createBuiltinsRegistry still makes an unpublished registry from any table", () => {
		const before = Object.getOwnPropertyDescriptor(globalThis, REGISTRY_KEY);
		const registry = createBuiltinsRegistry([]);
		expect(registry.shape).toBe(1);
		expect(Object.getOwnPropertyDescriptor(globalThis, REGISTRY_KEY)).toEqual(before);
	});
});
