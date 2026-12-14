/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-node-count-lost-name.test.vitest.mjs
 *	@Date: 2026-12-13T18:00:00-08:00 (1797213600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T18:00:00-08:00 (1797213600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload of a folder whose fresh build no longer scans one of its members (#1302) stops counting the
 * pending nodes of the dropped member toward the lazy materialization total: nothing of a subtree the reload drops
 * will ever load, so the count the wait resolves on must not keep it.
 * @module tests/vitests/suites/lazy/reload-kept-node-count-lost-name
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-node-count-lost-name");
const BASE = path.join(ROOT, "api");

/** The files: `ns/gone` is deleted before the reload, and holds pending nodes at three depths. */
const TREE = {
	"ns/x.mjs": 'export function f() {\n\treturn "x1";\n}\n',
	"ns/gone/p.mjs": 'export function f() {\n\treturn "p1";\n}\n',
	"ns/gone/q/r.mjs": 'export function f() {\n\treturn "r1";\n}\n',
	"ns/gone/q/s/t.mjs": 'export function f() {\n\treturn "t1";\n}\n'
};

/**
 * Write the tree of files.
 * @returns {void}
 */
function writeTree() {
	for (const [name, content] of Object.entries(TREE)) {
		mkdirSync(path.dirname(path.join(BASE, name)), { recursive: true });
		writeFileSync(path.join(BASE, name), content);
	}
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	writeTree();
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Whether a promise settles within a time.
 * @param {Promise<*>} promise - The promise.
 * @param {number} ms - The time.
 * @returns {Promise<boolean>} True when it settled in time.
 */
async function settlesWithin(promise, ms) {
	let timer;
	const timeout = new Promise((resolve) => {
		timer = setTimeout(() => resolve(false), ms);
	});
	const settled = await Promise.race([promise.then(() => true), timeout]);
	clearTimeout(timer);
	return settled;
}

describe.each([
	{ runtime: "async", name: "lazy async" },
	{ runtime: "live", name: "lazy live" }
])("a reload that drops a member leaves the lazy count whole (#1302) > $name", ({ runtime }) => {
	/** @type {object|undefined} The api under test. */
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		rmSync(BASE, { recursive: true, force: true });
		writeTree();
	});

	for (const target of ["ns", null]) {
		it(`after a reload of ${target ?? "everything"} that no longer scans a folder of pending nodes, nothing remains once the rest loads`, async () => {
			api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
			await api.ns.x;
			// Its folder loads, so the folders below it stand as pending nodes of their own, counted until they load.
			await api.ns.gone.p;
			rmSync(path.join(BASE, "ns/gone"), { recursive: true, force: true });
			if (target === null) await api.slothlet.reload();
			else await api.slothlet.api.reload(target);
			await api.ns.x;
			expect(await settlesWithin(api.slothlet.materialize.wait(), 3000)).toBe(true);
			expect(api.slothlet.materialize.get().remaining).toBe(0);
		});
	}
});
